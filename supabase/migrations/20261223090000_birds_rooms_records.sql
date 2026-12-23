-- Phase 2 (SRS 1.3): the bird count changes with every entry (FR-BRD-09 to 13), new rooms and blocks
-- (FR-SET-08 to 10) and day-by-day totals for Old records (FR-RPT-07).

-- ---------------------------------------------------------------- bird changes
-- New birds placed, birds sold, birds moved and recounts. Each is its own row, so a wrong one can be
-- cancelled with a reason (cancel_record) and the count is right again by itself.
create type public.bird_change_kind as enum ('placed', 'sold', 'moved', 'recount');
create table public.bird_changes (
  id bigint generated always as identity primary key,
  flock_id int not null references public.flocks (id),
  to_flock_id int references public.flocks (id),          -- moved: the room the birds went to
  change_date date not null,
  kind public.bird_change_kind not null,
  birds int not null check (birds >= 0),                   -- recount: the number counted; otherwise how many
  difference int not null default 0,                       -- recount: counted minus what the system had
  buyer text,
  amount numeric(12,2) check (amount >= 0),
  note text,
  change_reason text,                                      -- recount: why the count changed
  recorded_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  check ((kind = 'moved') = (to_flock_id is not null)),
  check (kind <> 'recount' or coalesce(trim(change_reason), '') <> ''),
  check (kind = 'recount' or birds > 0)
);
create index on public.bird_changes (flock_id, change_date);
create index on public.bird_changes (to_flock_id, change_date) where to_flock_id is not null;
alter table public.bird_changes enable row level security;
revoke all on public.bird_changes from anon, authenticated;
grant select on public.bird_changes to authenticated;
grant all on public.bird_changes to service_role;
create policy "staff read" on public.bird_changes for select to authenticated using ((select public.app_role()) is not null);
create trigger audit after insert or update or delete on public.bird_changes for each row execute function public.write_audit();
create trigger audit after insert or update or delete on public.blocks for each row execute function public.write_audit();
alter publication supabase_realtime add table public.bird_changes;

-- Birds alive at the START of a day = starting count + every record and change before that day (BR-14).
create or replace function public.birds_at(p_flock int, p_date date) returns int
language sql stable set search_path = '' as $$
  select (f.starting_birds
    + coalesce((select sum(d.birds_in + d.count_correction - d.mortality - d.culls - d.birds_sold - d.birds_out)
        from public.daily_bird_records d
        where d.flock_id = f.id and d.record_date >= f.count_date and d.record_date < p_date), 0)
    + coalesce((select sum(case c.kind when 'placed' then c.birds when 'recount' then c.difference else -c.birds end)
        from public.bird_changes c
        where c.flock_id = f.id and c.change_date >= f.count_date and c.change_date < p_date), 0)
    + coalesce((select sum(c.birds) from public.bird_changes c
        where c.to_flock_id = f.id and c.change_date >= f.count_date and c.change_date < p_date), 0))::int
  from public.flocks f where f.id = p_flock
$$;

-- One door for every bird change. Staff and the admin may use it; the usual date rules apply.
create function public.record_bird_change(p_flock int, p_kind public.bird_change_kind, p_date date, p_birds int,
  p_to int default null, p_buyer text default null, p_amount numeric default null, p_note text default null,
  p_reason text default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare f public.flocks; t public.flocks; v_room text; now_birds int; diff int := 0; new_id bigint;
begin
  if not public.has_role('admin','staff') then raise exception 'You are not allowed to change the bird count.'; end if;
  perform public.check_entry_date(p_date, false, null, null);
  select * into f from public.flocks where id = p_flock;
  if f.id is null or f.count_date > p_date or (f.closed_on is not null and f.closed_on < p_date) then
    raise exception 'That room has no flock on that day.'; end if;
  select r.code into v_room from public.rooms r where r.id = f.room_id;
  if not public.has_role('admin') and not public.can_use_room(f.room_id) then
    raise exception 'You are not allowed to change this room.'; end if;
  if p_birds is null or p_birds < 0 or (p_kind <> 'recount' and p_birds = 0) then
    raise exception 'Type how many birds.'; end if;
  now_birds := public.birds_at(p_flock, p_date + 1);
  if p_kind in ('sold','moved') and p_birds > now_birds then
    raise exception 'Room % has only % birds.', v_room, now_birds; end if;
  if p_kind = 'moved' then
    select * into t from public.flocks where id = p_to;
    if t.id is null or t.count_date > p_date or (t.closed_on is not null and t.closed_on < p_date) then
      raise exception 'The room the birds go to has no flock on that day.'; end if;
    if t.id = f.id then raise exception 'Choose two different rooms.'; end if;
    if not public.has_role('admin') and not public.can_use_room(t.room_id) then
      raise exception 'You are not allowed to change the other room.'; end if;
  end if;
  if p_kind = 'recount' then
    if coalesce(trim(p_reason), '') = '' then raise exception 'Say why the count changed.'; end if;
    diff := p_birds - now_birds;
    if diff = 0 then raise exception 'Room % already has % birds.', v_room, now_birds; end if;
  end if;
  insert into public.bird_changes (flock_id, to_flock_id, change_date, kind, birds, difference, buyer, amount, note, change_reason, recorded_by)
    values (p_flock, case when p_kind = 'moved' then p_to end, p_date, p_kind, p_birds, diff,
      nullif(trim(p_buyer), ''), case when p_kind = 'sold' then p_amount end, nullif(trim(p_note), ''),
      case when p_kind = 'recount' then trim(p_reason) end, auth.uid())
    returning id into new_id;
  if public.birds_at(p_flock, 'infinity') < 0 then
    raise exception 'That would leave fewer than 0 birds in room %. Check the later days.', v_room; end if;
  return new_id;
end $$;

-- Moving birds now goes through the same door, so a wrong move can be cancelled with a reason.
create or replace function public.move_birds(p_from int, p_to int, p_date date, p_birds int, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_from = p_to then raise exception 'Choose two different rooms and a number of birds.'; end if;
  perform public.record_bird_change(p_from, 'moved', p_date, p_birds, p_to, null, null, p_note, null);
end $$;

create or replace function public.cancel_record(p_table text, p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare r jsonb; d date; owner uuid; room int; flock int; flock2 int; item int; eggs0 bigint := public.eggs_in_stock();
begin
  if not public.has_role('admin','staff') then raise exception 'You are not allowed to cancel records.'; end if;
  if coalesce(trim(p_reason),'') = '' then raise exception 'Give a reason for cancelling.'; end if;
  case p_table
    when 'egg_collections' then
      select to_jsonb(t), t.collect_date, t.recorded_by, t.room_id into r, d, owner, room
        from public.egg_collections t where t.id = p_id for update;
    when 'daily_bird_records' then
      select to_jsonb(t), t.record_date, t.recorded_by, t.flock_id into r, d, owner, flock
        from public.daily_bird_records t where t.id = p_id for update;
      if (r->>'birds_in')::int <> 0 or (r->>'birds_out')::int <> 0 then
        raise exception 'This day includes birds moved between rooms. Correct the figures instead.'; end if;
      select room_id into room from public.flocks where id = flock;
    when 'bird_changes' then
      select to_jsonb(t), t.change_date, t.recorded_by, t.flock_id, t.to_flock_id into r, d, owner, flock, flock2
        from public.bird_changes t where t.id = p_id for update;
      select room_id into room from public.flocks where id = flock;
    when 'treatments' then
      select to_jsonb(t), t.treatment_date, t.recorded_by into r, d, owner from public.treatments t where t.id = p_id for update;
    when 'item_movements' then
      select to_jsonb(t), t.move_date, t.recorded_by, t.item_id into r, d, owner, item
        from public.item_movements t where t.id = p_id for update;
      perform 1 from public.items where id = item for update;
    when 'egg_gradings' then
      select to_jsonb(t), t.graded_on, t.recorded_by into r, d, owner from public.egg_gradings t where t.id = p_id for update;
    when 'egg_adjustments' then
      select to_jsonb(t), t.adjust_date, t.recorded_by into r, d, owner from public.egg_adjustments t where t.id = p_id for update;
    when 'tank_readings' then
      select to_jsonb(t), (t.read_at at time zone 'Africa/Accra')::date, t.recorded_by into r, d, owner
        from public.tank_readings t where t.id = p_id for update;
    else raise exception 'This kind of record cannot be cancelled here. Sales and payments have their own cancel.';
  end case;
  if r is null then raise exception 'That record was not found. It may already be cancelled.'; end if;
  if room is not null and not public.has_role('admin') and not public.can_use_room(room) then
    raise exception 'You are not allowed to change this room.'; end if;
  if not public.has_role('admin') and owner is distinct from auth.uid() then
    raise exception 'Staff can only cancel their own entries, on the same day. Ask the admin.'; end if;
  perform public.check_entry_date(d, true, owner, p_reason);

  execute format('delete from public.%I where id = $1', p_table) using p_id;

  if flock is not null and public.birds_at(flock, 'infinity') < 0 then
    raise exception 'Cancelling this would leave fewer than 0 birds in the room.'; end if;
  if flock2 is not null and public.birds_at(flock2, 'infinity') < 0 then
    raise exception 'Those birds are no longer all in the other room. Cancel the later changes first.'; end if;
  if item is not null and public.item_balance(item) < 0 then
    raise exception 'Cancelling this would leave less than 0 in stock. Cancel the later issue first.'; end if;
  if p_table in ('egg_collections','egg_adjustments') and public.eggs_in_stock() < 0 and public.eggs_in_stock() < eggs0 then
    raise exception 'Cancelling this would leave fewer than 0 eggs in stock.'; end if;

  -- The log already has the removed row (from its delete trigger). Mark it as a cancel and add the reason.
  update public.audit_log set action = 'cancel', new_values = r || jsonb_build_object('cancel_reason', trim(p_reason))
    where id = (select max(id) from public.audit_log where table_name = p_table and record_id = p_id::text and action = 'delete');
  insert into public.cancelled_records (table_name, record_id, record_date, record, reason, recorded_by, cancelled_by)
    values (p_table, p_id, d, r, trim(p_reason), owner, auth.uid());
end $$;

-- ---------------------------------------------------------------- sales: no more paid than the amount to pay
create or replace function public.create_sale(p_customer int, p_buyer text, p_collected_by text, p_purpose public.sale_purpose,
  p_purpose_note text, p_note text, p_items jsonb, p_paid numeric default null, p_method public.pay_method default null,
  p_reference text default null, p_client_ref uuid default null, p_sale_date date default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint; it jsonb; v_low numeric; v_high numeric; v_price numeric;
  v_date date := coalesce(p_sale_date, public.farm_today());
begin
  if not public.has_role('admin','staff') then raise exception 'You are not allowed to record sales.'; end if;
  if p_client_ref is not null then
    -- Already saved: the device sent it, but the answer was lost on the way back.
    select id into v_id from public.sales where client_ref = p_client_ref and recorded_by = auth.uid();
    if v_id is not null then return v_id; end if;
  end if;
  perform public.check_entry_date(v_date, false, null, null);
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'Add at least one line of eggs.'; end if;
  if p_purpose in ('gift','farm_expense') and coalesce(trim(p_purpose_note),'') = '' then
    raise exception 'Say what the eggs were given or used for.'; end if;
  insert into public.sales (sale_date, customer_id, buyer_name, collected_by, purpose, purpose_note, note, recorded_by, client_ref)
  values (v_date, p_customer, nullif(trim(p_buyer),''), nullif(trim(p_collected_by),''), p_purpose,
          nullif(trim(p_purpose_note),''), nullif(trim(p_note),''), auth.uid(), p_client_ref) returning id into v_id;
  for it in select * from jsonb_array_elements(p_items) loop
    v_price := case when p_purpose = 'gift' then 0 else (it->>'price')::numeric end;
    -- A clerk cannot sell below the price list of the sale's day; the manager can.
    select low_price, high_price into v_low, v_high from public.egg_prices
      where size_id = (it->>'size_id')::int and effective_from <= v_date order by effective_from desc limit 1;
    if p_purpose = 'sale' and v_price < v_low and not public.has_role('admin') then
      raise exception 'GHS % is below the price list (GHS %). Ask the admin.', v_price, v_low; end if;
    insert into public.sale_items (sale_id, size_id, crates, loose_eggs, bonus_crates, price_per_crate)
    values (v_id, (it->>'size_id')::int, coalesce((it->>'crates')::int,0), coalesce((it->>'loose_eggs')::int,0),
            coalesce((it->>'bonus_crates')::int,0), v_price);
  end loop;
  update public.sales set total_amount = (select case when bool_or(line_total is null) then null else sum(line_total) end
    from public.sale_items where sale_id = v_id) where id = v_id;
  -- The amount to pay is crates x price per crate. More than that cannot be taken for this sale (FR-SAL-13).
  if p_paid > (select total_amount from public.sales where id = v_id) then
    raise exception 'GH₵ % is more than the GH₵ % to pay for this sale.', p_paid, (select total_amount from public.sales where id = v_id); end if;
  if p_paid > 0 then perform public.record_payment(p_customer, v_id, p_paid, p_method, p_reference); end if;
  -- Cash in hand or an approved credit customer: release at once. MoMo / bank: wait for confirmation.
  begin perform public.release_sale(v_id); exception when raise_exception then null; end;
  return v_id;
end $$;

-- ---------------------------------------------------------------- new rooms (FR-SET-09)
-- The room and its flock are saved together, so a new room never stands without its birds.
create function public.add_room(p_block int, p_code text, p_capacity int, p_birds int, p_stage public.flock_stage,
  p_date date, p_age_days int default 0, p_breed text default null, p_source text default null, p_batch text default null)
returns int language plpgsql security definer set search_path = '' as $$
declare v_code text := upper(trim(p_code)); room int;
begin
  if not public.has_role('admin') then raise exception 'Only the admin can add rooms.'; end if;
  if v_code !~ '^[A-Z]{1,3}[0-9]{1,3}$' then raise exception 'Write the room like A4 or E1.'; end if;
  if not exists (select 1 from public.blocks where id = p_block) then raise exception 'Choose the block.'; end if;
  if exists (select 1 from public.rooms r where r.code = v_code) then raise exception 'There is already a room %.', v_code; end if;
  if p_birds is null or p_birds < 0 then raise exception 'Type the number of birds. Type 0 if they will be moved in.'; end if;
  if p_date is null or p_date > public.farm_today() then raise exception 'The birds cannot come in on a future date.'; end if;
  insert into public.rooms (block_id, code, capacity, status, sort)
    values (p_block, v_code, p_capacity, 'occupied', substring(v_code from '[0-9]+')::int) returning id into room;
  insert into public.flocks (room_id, batch_code, breed, source, date_placed, count_date, age_days_at_placement, stage, starting_birds)
    values (room, coalesce(nullif(trim(p_batch), ''), v_code || '-' || to_char(p_date, 'YYMMDD')), nullif(trim(p_breed), ''),
      nullif(trim(p_source), ''), p_date, p_date, greatest(coalesce(p_age_days, 0), 0), p_stage, p_birds);
  return room;
end $$;

-- ---------------------------------------------------------------- Old records: one row per day (FR-RPT-07)
-- Runs with the reader's own access rules. At most about 13 months at a time.
create function public.day_totals(p_from date, p_to date)
returns table (day date, eggs bigint, broken bigint, production numeric, deaths bigint, culled bigint, feed_kg numeric,
  birds_end bigint, crates_sold bigint, sales_value numeric, sales int, water_used bigint)
language sql stable set search_path = '' as $$
  with days as (select g::date d from generate_series(p_from, least(p_to, p_from + 400, public.farm_today()), interval '1 day') g),
  rd as (select c.collect_date d, c.flock_id, sum(c.good_eggs) good, sum(c.broken) broken, sum(c.laid_eggs) laid,
           public.birds_at(c.flock_id, c.collect_date) birds
         from public.v_collections c where c.collect_date between p_from and p_to group by 1, 2),
  eg as (select d, sum(good) good, sum(broken) broken, round(100.0 * sum(laid) / nullif(sum(birds), 0), 1) prod from rd group by 1),
  br as (select record_date d, sum(mortality) dead, sum(culls) culls, sum(feed_kg) feed
         from public.daily_bird_records where record_date between p_from and p_to group by 1),
  sl as (select released_on d, sum(crates) crates, sum(total_amount) filter (where purpose <> 'gift') value, count(*) n
         from public.v_sales where status = 'released' and released_on between p_from and p_to group by 1),
  wt as (select read_on d, sum(used_litres) used from public.v_tank_use where read_on between p_from and p_to group by 1)
  select days.d, coalesce(eg.good, 0)::bigint, coalesce(eg.broken, 0)::bigint, eg.prod,
    coalesce(br.dead, 0)::bigint, coalesce(br.culls, 0)::bigint, br.feed,
    (select coalesce(sum(public.birds_at(f.id, days.d + 1)), 0) from public.flocks f
      where f.count_date <= days.d and (f.closed_on is null or f.closed_on >= days.d))::bigint,
    coalesce(sl.crates, 0)::bigint, coalesce(sl.value, 0), coalesce(sl.n, 0)::int, wt.used::bigint
  from days left join eg on eg.d = days.d left join br on br.d = days.d left join sl on sl.d = days.d left join wt on wt.d = days.d
  order by days.d desc
$$;

-- ---------------------------------------------------------------- Who did what names the new records
create or replace view public.v_audit with (security_invoker = true) as
  with a as (
    select a.*, coalesce(a.new_values, a.old_values) v,
      (select coalesce(array_agg(n.key order by n.key), '{}') from jsonb_each(a.new_values) n
        where a.action = 'update' and n.value is distinct from a.old_values -> n.key
          and n.key not in ('updated_at','updated_by','created_at','recorded_by')) changed
    from public.audit_log a)
  select a.id, a.changed_at, a.changed_by, coalesce(p.full_name, a.v->>'username', 'System') as who, a.table_name, a.action, a.changed,
    a.old_values, a.new_values,
    case a.table_name when 'egg_collections' then 'Eggs' when 'daily_bird_records' then 'Birds' when 'treatments' then 'Birds'
      when 'bird_changes' then 'Birds' when 'blocks' then 'Rooms and flocks' when 'flocks' then 'Rooms and flocks' when 'rooms' then 'Rooms and flocks' when 'sales' then 'Sales' when 'sale_items' then 'Sales'
      when 'payments' then 'Payments' when 'customers' then 'Customers' when 'items' then 'Supplies' when 'item_movements' then 'Supplies'
      when 'tank_readings' then 'Water' when 'water_tanks' then 'Water' when 'egg_gradings' then 'Egg stock' when 'egg_adjustments' then 'Egg stock'
      when 'day_closings' then 'Egg stock' when 'egg_prices' then 'Prices' when 'profiles' then 'People'
      when 'sign_ins' then 'Sign-ins' else 'Settings' end as area,
    case
      when a.table_name = 'sign_ins' then a.action
      when a.action = 'cancel' then 'cancelled'
      when a.table_name = 'sales' and a.v->>'status' = 'void' and a.old_values->>'status' is distinct from 'void' then 'cancelled'
      when a.table_name = 'sales' and a.v->>'status' = 'released' and a.old_values->>'status' = 'awaiting_payment' then 'released eggs'
      when a.table_name = 'payments' and a.action = 'update' then coalesce(a.v->>'status', 'changed')
      when a.table_name = 'sale_items' and a.action = 'update' then 'set price'
      when a.action = 'insert' then 'added' else 'changed' end as did,
    case a.table_name
      when 'sign_ins' then concat_ws(', ', case when a.v->>'for' is distinct from p.full_name then a.v->>'for' end, nullif(a.v->>'device', ''))
      when 'egg_collections' then (select 'Room ' || r.code || ', ' || s.label from public.rooms r, public.collection_slots s
        where r.id = (a.v->>'room_id')::int and s.id = (a.v->>'slot_id')::int) || ', ' || to_char((a.v->>'collect_date')::date, 'DD/MM/YYYY')
      when 'daily_bird_records' then (select 'Room ' || r.code from public.flocks f join public.rooms r on r.id = f.room_id where f.id = (a.v->>'flock_id')::int)
        || ', ' || to_char((a.v->>'record_date')::date, 'DD/MM/YYYY')
      when 'treatments' then (select 'Room ' || r.code from public.flocks f join public.rooms r on r.id = f.room_id where f.id = (a.v->>'flock_id')::int)
        || ': ' || (a.v->>'product_name')
      when 'sales' then 'Sale ' || (a.v->>'id') || coalesce(' to ' || (select name from public.customers where id = (a.v->>'customer_id')::int), ' to ' || (a.v->>'buyer_name'), '')
      when 'sale_items' then 'Sale ' || (a.v->>'sale_id') || ', ' || (a.v->>'crates') || ' crates'
      when 'payments' then 'GH₵ ' || (a.v->>'amount') || ' by ' || (a.v->>'method') || coalesce(' (' || (a.v->>'reference') || ')', '')
      when 'item_movements' then (select name from public.items where id = (a.v->>'item_id')::int) || ': ' || (a.v->>'direction') || ' ' || (a.v->>'quantity')
      when 'tank_readings' then (select name from public.water_tanks where id = (a.v->>'tank_id')::int) || ': ' || (a.v->>'level_litres') || ' L'
      when 'egg_gradings' then (select name from public.egg_sizes where id = (a.v->>'size_id')::int) || ' eggs sorted: ' || (a.v->>'eggs')
      when 'egg_adjustments' then 'Egg stock ' || (a.v->>'reason') || ': ' || (a.v->>'eggs') || ' eggs'
      when 'egg_prices' then (select name from public.egg_sizes where id = (a.v->>'size_id')::int) || ' price ' || (a.v->>'low_price') || ' / ' || (a.v->>'high_price')
      when 'day_closings' then 'Day closed ' || to_char((a.v->>'close_date')::date, 'DD/MM/YYYY')
      when 'flocks' then 'Flock ' || (a.v->>'batch_code') || coalesce(', room ' || (select code from public.rooms where id = (a.v->>'room_id')::int), '')
      when 'rooms' then 'Room ' || (a.v->>'code')
      when 'blocks' then 'Block ' || (a.v->>'code')
      when 'bird_changes' then (select 'Room ' || r.code from public.flocks f join public.rooms r on r.id = f.room_id where f.id = (a.v->>'flock_id')::int)
        || ': ' || case a.v->>'kind'
          when 'placed' then (a.v->>'birds') || ' new birds placed'
          when 'sold' then (a.v->>'birds') || ' birds sold' || coalesce(' to ' || (a.v->>'buyer'), '') || coalesce(' for GH₵ ' || (a.v->>'amount'), '')
          when 'moved' then (a.v->>'birds') || ' birds moved to room '
            || (select r.code from public.flocks f join public.rooms r on r.id = f.room_id where f.id = (a.v->>'to_flock_id')::int)
          else 'counted again, ' || (a.v->>'birds') || ' birds (' || case when (a.v->>'difference')::int > 0 then '+' else '' end || (a.v->>'difference') || ')' end
        || ', ' || to_char((a.v->>'change_date')::date, 'DD/MM/YYYY')
      when 'profiles' then a.v->>'full_name'
      when 'settings' then 'Farm rules'
      else coalesce(a.v->>'name', a.table_name) end as record,
    coalesce(a.new_values->>'cancel_reason', a.new_values->>'change_reason', a.new_values->>'void_reason',
      a.new_values->>'reject_reason', a.new_values->>'override_reason') as reason
  from a left join public.profiles p on p.id = a.changed_by
  -- Leave out steps the system does by itself while saving a sale, so each sale shows once.
  where not (a.table_name = 'sale_items' and a.action = 'insert')
    and not (a.table_name = 'sales' and a.action = 'update' and a.changed <@ array['total_amount'])
    and not (a.table_name = 'profiles' and a.action = 'insert');


-- ---------------------------------------------------------------- who may call what
revoke execute on function public.record_bird_change(int, public.bird_change_kind, date, int, int, text, numeric, text, text),
  public.add_room(int, text, int, int, public.flock_stage, date, int, text, text, text), public.day_totals(date, date)
  from public, anon;
grant execute on function public.record_bird_change(int, public.bird_change_kind, date, int, int, text, numeric, text, text),
  public.add_room(int, text, int, int, public.flock_stage, date, int, text, text, text), public.day_totals(date, date)
  to authenticated, service_role;
