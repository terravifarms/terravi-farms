-- Terravi Farms Management System: rules, totals and actions

create function public.farm_today() returns date
language sql stable set search_path = '' as
$$ select (now() at time zone 'Africa/Accra')::date $$;

-- Role of the signed-in user, or null when not signed in / not active.
create function public.app_role() returns public.user_role
language sql stable security definer set search_path = '' as
$$ select role from public.profiles where id = (select auth.uid()) and active $$;

create function public.has_role(variadic roles public.user_role[]) returns boolean
language sql stable set search_path = '' as
$$ select coalesce(public.app_role() = any (roles), false) $$;

create function public.can_use_room(p_room int) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.user_blocks where user_id = (select auth.uid()))
      or exists (select 1 from public.user_blocks ub join public.rooms r on r.block_id = ub.block_id
                 where ub.user_id = (select auth.uid()) and r.id = p_room)
$$;

-- New login: the very first one becomes the main admin. Anyone else waits until the admin switches them on.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare is_first boolean;
begin
  select not exists (select 1 from public.profiles) into is_first;
  insert into public.profiles (id, full_name, username, role, active, can_confirm_payments)
  values (new.id,
          coalesce(nullif(new.raw_user_meta_data->>'full_name',''), split_part(new.email,'@',1)),
          split_part(new.email,'@',1),
          case when is_first then 'admin' else 'staff' end::public.user_role, is_first, is_first);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- guards
-- Who may write a dated record: BR-14, BR-15 and FR-AUD-03.
create function public.check_entry_date(p_date date, p_is_update boolean, p_owner uuid, p_reason text)
returns void language plpgsql stable security definer set search_path = '' as $$
declare r public.user_role := public.app_role(); late int; locked date;
begin
  if p_date > public.farm_today() then raise exception 'You cannot record a future date.'; end if;
  if auth.uid() is null then return; end if;            -- SQL editor, migrations, imports
  select late_entry_days into late from public.settings;
  select max(close_date) into locked from public.day_closings;
  if r = 'admin' then
    if p_is_update and p_date < public.farm_today() and coalesce(trim(p_reason),'') = '' then
      raise exception 'Give a reason for changing a past record.';
    end if;
    return;
  end if;
  if locked is not null and p_date <= locked then
    raise exception 'That day is closed. Ask the admin to make the change.'; end if;
  if p_date < public.farm_today() - late then
    raise exception 'Entries are only allowed up to % day(s) back. Ask the admin.', late; end if;
  if p_is_update and (p_date <> public.farm_today() or p_owner is distinct from auth.uid()) then
    raise exception 'Staff can only change their own entries, on the same day. Ask the admin.'; end if;
end $$;

create function public.before_egg_collection() returns trigger
language plpgsql security definer set search_path = '' as $$
declare f public.flocks;
begin
  perform public.check_entry_date(new.collect_date, tg_op = 'UPDATE',
    case when tg_op = 'UPDATE' then old.recorded_by end, new.change_reason);
  if tg_op = 'UPDATE' then
    if (new.room_id, new.collect_date, new.slot_id) is distinct from (old.room_id, old.collect_date, old.slot_id) then
      raise exception 'Room, date and time cannot be changed. Correct the figures instead.'; end if;
    new.recorded_by := old.recorded_by; new.created_at := old.created_at; new.updated_at := now(); new.updated_by := auth.uid();
  else
    new.recorded_by := auth.uid(); new.updated_by := null;
  end if;
  select * into f from public.flocks where room_id = new.room_id and count_date <= new.collect_date
    and (closed_on is null or closed_on >= new.collect_date) order by count_date desc limit 1;
  if f.id is null then raise exception 'This room has no flock on that date.'; end if;
  new.flock_id := f.id;
  if new.eggs + new.broken > 2 * greatest(f.starting_birds, 1) then
    raise exception 'That is far more eggs than birds in the room. Check the number.'; end if;
  return new;
end $$;
create trigger egg_collection_guard before insert or update on public.egg_collections
  for each row execute function public.before_egg_collection();

-- Birds alive at the START of a day = starting count + everything recorded before that day.
-- This is the automatic version of writing yesterday's flock minus deaths on the sheet.
create function public.birds_at(p_flock int, p_date date) returns int
language sql stable set search_path = '' as $$
  select (f.starting_birds + coalesce((
      select sum(d.birds_in + d.count_correction - d.mortality - d.culls - d.birds_sold - d.birds_out)
      from public.daily_bird_records d
      where d.flock_id = f.id and d.record_date >= f.count_date and d.record_date < p_date), 0))::int
  from public.flocks f where f.id = p_flock
$$;

create function public.before_bird_record() returns trigger
language plpgsql security definer set search_path = '' as $$
declare f public.flocks;
begin
  perform public.check_entry_date(new.record_date, tg_op = 'UPDATE',
    case when tg_op = 'UPDATE' then old.recorded_by end, new.change_reason);
  if tg_op = 'UPDATE' then
    new.flock_id := old.flock_id; new.record_date := old.record_date;
    new.recorded_by := old.recorded_by; new.created_at := old.created_at; new.updated_at := now(); new.updated_by := auth.uid();
  else new.recorded_by := auth.uid(); new.updated_by := null; end if;
  select * into f from public.flocks where id = new.flock_id;
  if new.record_date < f.count_date then raise exception 'That date is before the flock''s starting count.'; end if;
  if f.closed_on is not null and new.record_date > f.closed_on then raise exception 'This flock is closed.'; end if;
  return new;
end $$;
create trigger bird_record_guard before insert or update on public.daily_bird_records
  for each row execute function public.before_bird_record();

create function public.after_bird_record() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.birds_at(new.flock_id, 'infinity') < 0 then
    raise exception 'That would leave fewer than 0 birds in the room.'; end if;
  return null;
end $$;
create trigger bird_record_check after insert or update on public.daily_bird_records
  for each row execute function public.after_bird_record();

-- Fills who recorded it and applies the date rule on the simpler tables.
create function public.stamp_dated_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare d date;
begin
  d := case tg_table_name
    when 'treatments' then (to_jsonb(new)->>'treatment_date')::date
    when 'item_movements' then (to_jsonb(new)->>'move_date')::date
    when 'egg_gradings' then (to_jsonb(new)->>'graded_on')::date
    when 'egg_adjustments' then (to_jsonb(new)->>'adjust_date')::date
    when 'tank_readings' then ((to_jsonb(new)->>'read_at')::timestamptz at time zone 'Africa/Accra')::date end;
  perform public.check_entry_date(d, false, null, null);
  new.recorded_by := auth.uid();
  return new;
end $$;
create trigger stamp before insert on public.treatments      for each row execute function public.stamp_dated_row();
create trigger stamp before insert on public.item_movements  for each row execute function public.stamp_dated_row();
create trigger stamp before insert on public.egg_gradings    for each row execute function public.stamp_dated_row();
create trigger stamp before insert on public.egg_adjustments for each row execute function public.stamp_dated_row();
create trigger stamp before insert on public.tank_readings   for each row execute function public.stamp_dated_row();

create function public.fill_treatment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare w int;
begin
  if new.item_id is not null then
    select egg_withdrawal_days into w from public.items where id = new.item_id;
    if w > 0 then new.eggs_safe_from := new.treatment_date + w; end if;
  end if;
  return new;
end $$;
create trigger treatment_fill before insert on public.treatments for each row execute function public.fill_treatment();

create function public.item_balance(p_item int) returns numeric
language sql stable set search_path = '' as $$
  select coalesce(sum(case direction when 'out' then -quantity else quantity end), 0)
  from public.item_movements where item_id = p_item
$$;
create function public.check_item_balance() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.items where id = new.item_id for update;   -- one movement at a time per item
  if public.item_balance(new.item_id) < 0 then
    raise exception 'Not enough in stock. The balance cannot go below zero.'; end if;
  return null;
end $$;
create trigger item_balance_check after insert on public.item_movements
  for each row execute function public.check_item_balance();

create function public.check_tank_level() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.level_litres > (select capacity_litres from public.water_tanks where id = new.tank_id) then
    raise exception 'The level is higher than the tank can hold.'; end if;
  return new;
end $$;
create trigger tank_level_check before insert on public.tank_readings
  for each row execute function public.check_tank_level();

create function public.fill_sale_item() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cs int;
begin
  select crate_size into cs from public.settings;
  new.eggs_out := (new.crates + new.bonus_crates) * cs + new.loose_eggs;
  new.line_total := round(new.price_per_crate * new.crates + new.price_per_crate * new.loose_eggs / cs, 2);
  return new;
end $$;
create trigger sale_item_fill before insert or update on public.sale_items
  for each row execute function public.fill_sale_item();

-- Who last changed a sale or a customer (eggs and birds are stamped in their own guards above).
create function public.stamp_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if tg_table_name = 'customers' then new.created_by := auth.uid(); end if;
  else
    new.updated_by := coalesce(auth.uid(), old.updated_by);
  end if;
  return new;
end $$;
create trigger who_changed before insert or update on public.sales     for each row execute function public.stamp_change();
create trigger who_changed before insert or update on public.customers for each row execute function public.stamp_change();

-- ---------------------------------------------------------------- audit
create function public.write_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
        o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
begin
  if tg_op = 'UPDATE' and n - 'updated_at' = o - 'updated_at' then return null; end if;
  insert into public.audit_log (table_name, record_id, action, old_values, new_values, changed_by)
  values (tg_table_name, coalesce(n->>'id', o->>'id', n->>'close_date'), lower(tg_op), o, n, auth.uid());
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['profiles','settings','rooms','flocks','daily_bird_records','treatments','items','item_movements',
    'egg_collections','egg_prices','egg_gradings','egg_adjustments','customers','sales','sale_items','payments',
    'water_tanks','tank_readings','day_closings'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function public.write_audit()', t);
  end loop; end $$;

-- ---------------------------------------------------------------- totals
-- Eggs that can be sold from one collection row (depends on the broken-egg setting).
create view public.v_collections with (security_invoker = true) as
  select c.*, c.eggs - case when s.broken_in_total then c.broken else 0 end as good_eggs,
         c.eggs + case when s.broken_in_total then 0 else c.broken end as laid_eggs
  from public.egg_collections c cross join public.settings s;

-- "Crates left" for any day: previous + collected + adjustments - taken.
create function public.egg_day(p_date date)
returns table (opening bigint, collected bigint, broken bigint, adjusted bigint, taken bigint, closing bigint)
language sql stable set search_path = '' as $$
  with moves as (
    select collect_date d, good_eggs::bigint q, broken::bigint b, 'c' k from public.v_collections where collect_date <= p_date
    union all select adjust_date, eggs, 0, 'a' from public.egg_adjustments where adjust_date <= p_date
    union all select s.released_on, -i.eggs_out, 0, 's' from public.sales s join public.sale_items i on i.sale_id = s.id
      where s.status = 'released' and s.released_on <= p_date)
  select coalesce(sum(q) filter (where d < p_date),0)::bigint,
         coalesce(sum(q) filter (where d = p_date and k = 'c'),0)::bigint,
         coalesce(sum(b) filter (where d = p_date),0)::bigint,
         coalesce(sum(q) filter (where d = p_date and k = 'a'),0)::bigint,
         coalesce(-sum(q) filter (where d = p_date and k = 's'),0)::bigint,
         coalesce(sum(q),0)::bigint
  from moves
$$;

create function public.eggs_in_stock() returns bigint
language sql stable set search_path = '' as $$ select closing from public.egg_day(public.farm_today()) $$;

-- Stock split by size. If a size is sold before anyone recorded the sorting, those eggs came out of "Unsorted".
create view public.v_stock_by_size with (security_invoker = true) as
  with sized as (
    select z.id, z.name, z.sort, greatest(
      coalesce((select sum(eggs) from public.egg_gradings g where g.size_id = z.id),0)
      + coalesce((select sum(eggs) from public.egg_adjustments a where a.size_id = z.id),0)
      - coalesce((select sum(i.eggs_out) from public.sale_items i join public.sales s on s.id = i.sale_id
                  where i.size_id = z.id and s.status = 'released'),0), 0) as eggs
    from public.egg_sizes z)
  select id, name, sort, eggs::bigint from sized
  union all
  select null, 'Unsorted', 99, (public.eggs_in_stock() - coalesce((select sum(eggs) from sized),0))::bigint;

-- One row per room for a day: the egg book page and the bird sheet side by side.
create function public.room_day(p_date date)
returns table (room_id int, room_code text, block_code text, flock_id int, batch_code text, stage public.flock_stage,
  birds int, mortality int, bird_record boolean, eggs bigint, broken bigint, slots_done bigint, production numeric, avg7 numeric)
language sql stable set search_path = '' as $$
  select r.id, r.code, b.code, f.id, f.batch_code, f.stage, n.birds, coalesce(d.mortality,0), d.id is not null,
    coalesce(e.eggs,0), coalesce(e.broken,0), coalesce(e.slots,0),
    case when e.slots > 0 and n.birds > 0 then round(100.0 * e.laid / n.birds, 1) end,
    a.avg7
  from public.rooms r
  join public.blocks b on b.id = r.block_id
  join public.flocks f on f.room_id = r.id and f.count_date <= p_date and (f.closed_on is null or f.closed_on >= p_date)
  cross join lateral (select public.birds_at(f.id, p_date) as birds) n
  left join public.daily_bird_records d on d.flock_id = f.id and d.record_date = p_date
  left join lateral (select sum(c.good_eggs) eggs, sum(c.broken) broken, sum(c.laid_eggs) laid, count(*) slots
    from public.v_collections c where c.room_id = r.id and c.collect_date = p_date) e on true
  left join lateral (select round(avg(x.p),1) avg7 from (
      select 100.0 * sum(c.laid_eggs) / nullif(public.birds_at(f.id, c.collect_date),0) p
      from public.v_collections c where c.flock_id = f.id and c.collect_date between p_date - 7 and p_date - 1
      group by c.collect_date) x) a on true
  order by b.code, r.sort
$$;

-- The printed "Daily Records for Layers" card, one row per recorded day.
create function public.flock_card(p_flock int)
returns table (day date, week int, total_flock int, mortality int, culls int, medication text,
  eggs bigint, broken bigint, production numeric, feed_kg numeric, note text)
language sql stable set search_path = '' as $$
  with days as (
    select record_date d from public.daily_bird_records where flock_id = p_flock
    union select collect_date from public.egg_collections where flock_id = p_flock
    union select treatment_date from public.treatments where flock_id = p_flock)
  select days.d,
    ((days.d - date_trunc('week', f.date_placed)::date) / 7 + 1)::int,
    public.birds_at(f.id, days.d), r.mortality, r.culls,
    (select string_agg(t.product_name, ', ' order by t.id) from public.treatments t where t.flock_id = f.id and t.treatment_date = days.d),
    e.eggs, e.broken,
    case when e.laid is not null then round(100.0 * e.laid / nullif(public.birds_at(f.id, days.d),0), 1) end,
    r.feed_kg, r.note
  from days join public.flocks f on f.id = p_flock
  left join public.daily_bird_records r on r.flock_id = f.id and r.record_date = days.d
  left join lateral (select sum(good_eggs) eggs, sum(c.broken) broken, sum(laid_eggs) laid
    from public.v_collections c where c.flock_id = f.id and c.collect_date = days.d) e on true
  order by days.d
$$;

create view public.v_item_stock with (security_invoker = true) as
  select i.*, public.item_balance(i.id) as balance,
    (select min(m.expiry_date) from public.item_movements m where m.item_id = i.id and m.direction = 'in'
       and m.expiry_date >= public.farm_today()) as next_expiry
  from public.items i;

-- Money owed. Only confirmed payments (or cash already in hand) reduce what a customer owes.
create function public.counts_as_paid(p public.payments) returns boolean
language sql immutable set search_path = '' as
$$ select p.status = 'confirmed' or (p.method = 'cash' and p.status = 'reported') $$;

create view public.v_sales with (security_invoker = true) as
  select s.*, coalesce(c.name, s.buyer_name) as buyer,
    coalesce(i.crates,0) crates, coalesce(i.bonus,0) bonus_crates, coalesce(i.loose,0) loose_eggs, coalesce(i.eggs,0) eggs_out,
    coalesce(p.paid,0) as paid, coalesce(p.waiting,0) as waiting_confirmation,
    case when s.status = 'void' or s.purpose in ('gift','farm_expense') then 0
         else greatest(s.total_amount - coalesce(p.paid,0), 0) end as owing,
    s.status <> 'void' and s.purpose <> 'gift' and s.total_amount is null as unpriced
  from public.sales s
  left join public.customers c on c.id = s.customer_id
  left join lateral (select sum(crates) crates, sum(bonus_crates) bonus, sum(loose_eggs) loose, sum(eggs_out) eggs
    from public.sale_items where sale_id = s.id) i on true
  left join lateral (select sum(amount) filter (where public.counts_as_paid(x)) paid,
      sum(amount) filter (where x.status = 'reported' and x.method <> 'cash') waiting
    from public.payments x where x.sale_id = s.id) p on true;

create view public.v_customer_balances with (security_invoker = true) as
  select c.*, c.opening_balance + coalesce(s.owed,0) - coalesce(p.paid,0) as balance,
    coalesce(s.unpriced,0) as unpriced_sales, s.last_sale, coalesce(s.crates,0) as crates_taken
  from public.customers c
  left join lateral (select sum(v.total_amount) filter (where v.purpose in ('sale','loan') and v.status = 'released') owed,
      count(*) filter (where v.unpriced) unpriced, max(v.sale_date) last_sale,
      sum(v.crates) filter (where v.status = 'released') crates
    from public.v_sales v where v.customer_id = c.id) s on true
  left join lateral (select sum(x.amount) paid from public.payments x left join public.sales y on y.id = x.sale_id
    where coalesce(x.customer_id, y.customer_id) = c.id and public.counts_as_paid(x) and y.status is distinct from 'void') p on true;

-- Water used between two readings = last level + water added - level now.
create view public.v_tank_use with (security_invoker = true) as
  select r.*, t.name as tank, t.capacity_litres, t.low_pct,
    round(100.0 * r.level_litres / t.capacity_litres)::int as level_pct,
    lag(r.level_litres) over w + r.refill_litres - r.level_litres as used_litres,
    (r.read_at at time zone 'Africa/Accra')::date as read_on
  from public.tank_readings r join public.water_tanks t on t.id = r.tank_id
  window w as (partition by r.tank_id order by r.read_at);

-- ---------------------------------------------------------------- manager dashboard
create function public.dashboard(p_date date) returns jsonb
language sql stable set search_path = '' as $$
  with rd as (select * from public.room_day(p_date)),
  y as (select coalesce(sum(good_eggs),0) eggs from public.v_collections where collect_date = p_date - 1
        and (p_date < public.farm_today() or created_at <= now() - interval '1 day')),
  ed as (select * from public.egg_day(p_date)),
  sl as (select coalesce(sum(crates),0) crates, coalesce(sum(bonus_crates),0) bonus,
           coalesce(sum(total_amount) filter (where purpose <> 'gift'),0) value,
           count(*) n, count(*) filter (where unpriced) unpriced
         from public.v_sales where released_on = p_date and status = 'released')
  select jsonb_build_object(
    'date', p_date, 'capacity', (select bird_capacity from public.settings),
    'birds', (select coalesce(sum(birds),0) from rd), 'rooms', (select count(*) from rd),
    'laying_birds', (select coalesce(sum(birds),0) from rd where slots_done > 0),
    'production', (select round(sum(production*birds)/nullif(sum(birds) filter (where production is not null),0),1) from rd),
    'mortality', (select coalesce(sum(mortality),0) from rd),
    'mortality7', (select coalesce(sum(mortality),0) from public.daily_bird_records where record_date between p_date-6 and p_date),
    'eggs', ed.collected, 'broken', ed.broken, 'eggs_yesterday', y.eggs,
    'opening', ed.opening, 'taken', ed.taken, 'adjusted', ed.adjusted, 'closing', ed.closing,
    'sold_crates', sl.crates, 'bonus_crates', sl.bonus, 'sales_value', sl.value, 'sales_count', sl.n, 'unpriced', sl.unpriced,
    'owed', (select coalesce(sum(balance) filter (where balance > 0),0) from public.v_customer_balances),
    'to_confirm', (select count(*) from public.payments where status = 'reported' and method <> 'cash'),
    'water_used', (select coalesce(sum(used_litres),0) from public.v_tank_use where read_on = p_date))
  from ed, y, sl
$$;

create function public.daily_trend(p_to date, p_days int default 14)
returns table (day date, eggs bigint, broken bigint, sold_eggs bigint, mortality bigint)
language sql stable set search_path = '' as $$
  select g::date, coalesce((select sum(good_eggs) from public.v_collections where collect_date = g::date),0)::bigint,
    coalesce((select sum(broken) from public.egg_collections where collect_date = g::date),0)::bigint,
    coalesce((select sum(eggs_out) from public.v_sales where released_on = g::date and status = 'released'),0)::bigint,
    coalesce((select sum(mortality) from public.daily_bird_records where record_date = g::date),0)::bigint
  from generate_series(p_to - (p_days - 1), p_to, interval '1 day') g
$$;

create view public.v_activity with (security_invoker = true) as
  select * from (
    select c.updated_at as at, c.recorded_by as who, 'eggs' as kind,
      r.code || ', ' || s.label || ': ' || c.eggs || ' eggs' || case when c.broken > 0 then ', ' || c.broken || ' broken' else '' end as what
      from public.egg_collections c join public.rooms r on r.id = c.room_id join public.collection_slots s on s.id = c.slot_id
    union all select d.updated_at, d.recorded_by, 'birds', r.code || ': ' || d.mortality || ' dead' || case when d.culls>0 then ', '||d.culls||' culled' else '' end
      from public.daily_bird_records d join public.flocks f on f.id = d.flock_id join public.rooms r on r.id = f.room_id
    union all select v.updated_at, v.recorded_by, 'sale', v.buyer || ': ' || v.crates || ' crates' ||
        case when v.bonus_crates>0 then ' plus '||v.bonus_crates else '' end ||
        case v.status when 'awaiting_payment' then ' (waiting for payment)' when 'void' then ' (cancelled)' else '' end
      from public.v_sales v
    union all select p.created_at, p.reported_by, 'payment', 'GHS ' || p.amount || ' by ' || p.method || ' (' || p.status || ')' from public.payments p
    union all select m.created_at, m.recorded_by, 'supplies', i.name || ': ' || m.direction || ' ' || m.quantity || ' ' || i.unit
      from public.item_movements m join public.items i on i.id = m.item_id
    union all select t.created_at, t.recorded_by, 'water', t.tank || ': ' || t.level_litres || ' L (' || t.level_pct || '%)' from public.v_tank_use t
  ) a;

create function public.current_alerts(p_date date)
returns table (alert_key text, severity text, message text, link text)
language sql stable set search_path = '' as $$
  with s as (select * from public.settings), rd as (select * from public.room_day(p_date)), a as (
    select 'mort:'||room_code||':'||p_date k, 'high' sev,
      room_code||': '||mortality||' deaths today ('||round(100.0*mortality/nullif(birds,0),1)||'% of the room)' m, '/birds/'||flock_id l
      from rd, s where birds > 0 and 100.0*mortality/birds > s.mortality_alert_pct
    union all select 'prod:'||room_code||':'||p_date, 'high',
      room_code||': production '||production||'%, usually '||avg7||'%', '/birds/'||flock_id
      from rd, s where stage = 'laying' and avg7 - production >= s.production_drop_points
        and slots_done = (select count(*) from public.collection_slots where active)
    union all select 'slot:'||c.id||':'||p_date, 'medium',
      c.label||' collection: '||count(*)||' room(s) not entered', '/eggs?date='||p_date
      from public.collection_slots c, rd
      where c.active and rd.stage = 'laying'
        and (p_date < public.farm_today() or (p_date = public.farm_today() and (now() at time zone 'Africa/Accra')::time > c.slot_time + interval '1 hour'))
        and not exists (select 1 from public.egg_collections e where e.room_id = rd.room_id and e.collect_date = p_date and e.slot_id = c.id)
      group by c.id, c.label
    union all select 'bird:'||p_date, 'medium', count(*)||' room(s) have no bird record', '/birds?date='||p_date
      from rd where not bird_record and (p_date < public.farm_today() or (now() at time zone 'Africa/Accra')::time > '17:00') having count(*) > 0
    union all select 'item:'||id||':'||balance, 'medium', name||' is low: '||trim_scale(balance)||' '||unit||' left', '/supplies/'||id
      from public.v_item_stock where active and min_level > 0 and balance <= min_level
    union all select 'exp:'||id||':'||next_expiry, 'medium', name||' expires on '||to_char(next_expiry,'DD/MM/YYYY'), '/supplies/'||id
      from public.v_item_stock where balance > 0 and next_expiry <= public.farm_today() + 30
    union all select 'tank:'||t.tank_id||':'||t.id, 'high', t.tank||' is low: '||t.level_pct||'% ('||t.level_litres||' L)', '/water'
      from (select distinct on (tank_id) * from public.v_tank_use order by tank_id, read_at desc) t where t.level_pct <= t.low_pct
    union all select 'safe:'||t.id, 'high', r.code||': eggs not for sale until '||to_char(t.eggs_safe_from,'DD/MM/YYYY')||' ('||t.product_name||')', '/birds/'||f.id
      from public.treatments t join public.flocks f on f.id = t.flock_id join public.rooms r on r.id = f.room_id
      where t.treatment_date <= p_date and t.eggs_safe_from > p_date
    union all select 'pay:'||p_date||':'||count(*), 'high', count(*)||' payment(s) waiting for confirmation', '/payments'
      from public.payments where status = 'reported' and method <> 'cash' having count(*) > 0
    union all select 'price:'||p_date||':'||count(*), 'medium', count(*)||' sale(s) have no price', '/sales?show=unpriced'
      from public.v_sales where unpriced having count(*) > 0
    union all select 'debt:'||v.id, 'medium', v.buyer||' still owes GHS '||v.owing||' from '||to_char(v.sale_date,'DD/MM/YYYY'), '/customers/'||v.customer_id
      from public.v_sales v, s where v.status = 'released' and v.owing > 0 and v.sale_date < public.farm_today() - s.unpaid_alert_days and v.customer_id is not null
    union all select 'limit:'||id||':'||balance, 'high', name||' is over the credit limit: GHS '||balance, '/customers/'||id
      from public.v_customer_balances where credit_limit is not null and balance > credit_limit
    union all select 'count:'||close_date, 'high', 'Egg count on '||to_char(close_date,'DD/MM/YYYY')||' was '||difference||' eggs different from the system', '/stock?date='||close_date
      from public.day_closings where difference <> 0 and close_date > p_date - 7 and close_date <= p_date)
  select k, sev, m, l from a where not exists (select 1 from public.alert_acks x where x.alert_key = a.k)
  order by sev, m
$$;

-- ---------------------------------------------------------------- actions
-- Sales and payments are only ever written through these functions.
create function public.sale_is_covered(p_sale bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select s.purpose in ('gift','farm_expense') or coalesce(
    (select sum(p.amount) from public.payments p where p.sale_id = s.id and public.counts_as_paid(p)),0) >= s.total_amount
  from public.sales s where s.id = p_sale
$$;

create function public.release_sale(p_sale bigint, p_override text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.sales; need int; have bigint; boss boolean := public.has_role('admin'); ok boolean; bal numeric; lim numeric; cred boolean;
begin
  if not public.has_role('admin','staff') then raise exception 'You are not allowed to release eggs.'; end if;
  perform pg_advisory_xact_lock(hashtext('egg_stock'));
  select * into s from public.sales where id = p_sale for update;
  if s.id is null then raise exception 'Sale not found.'; end if;
  if s.status <> 'awaiting_payment' then raise exception 'This sale is already %.', replace(s.status::text,'_',' '); end if;
  if s.purpose in ('gift','farm_expense') and not boss then
    raise exception 'The admin must approve eggs given out or used to pay for farm work.'; end if;
  ok := coalesce(public.sale_is_covered(p_sale), false);
  if not ok and s.customer_id is not null then
    select credit_allowed, credit_limit into cred, lim from public.customers where id = s.customer_id;
    select balance into bal from public.v_customer_balances where id = s.customer_id;
    ok := cred and s.total_amount is not null and (lim is null or bal + s.total_amount <= lim);
  end if;
  if not ok and not (boss and coalesce(trim(p_override),'') <> '') then
    raise exception 'Payment is not confirmed. The eggs cannot leave until it is, unless the admin approves with a reason.'; end if;
  select sum(eggs_out) into need from public.sale_items where sale_id = p_sale;
  have := public.eggs_in_stock();
  if need > have and not (boss and coalesce(trim(p_override),'') <> '') then
    raise exception 'Not enough eggs in the store: % needed, % available.', need, have; end if;
  update public.sales set status = 'released', released_on = public.farm_today(), released_by = auth.uid(),
    override_reason = nullif(trim(p_override),''), updated_at = now() where id = p_sale;
end $$;

-- p_items: [{"size_id":1,"crates":10,"loose_eggs":0,"bonus_crates":0,"price":40}, ...]
create function public.create_sale(p_customer int, p_buyer text, p_collected_by text, p_purpose public.sale_purpose,
  p_purpose_note text, p_note text, p_items jsonb, p_paid numeric default null, p_method public.pay_method default null,
  p_reference text default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint; it jsonb; v_low numeric; v_high numeric; v_price numeric;
begin
  if not public.has_role('admin','staff') then raise exception 'You are not allowed to record sales.'; end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'Add at least one line of eggs.'; end if;
  if p_purpose in ('gift','farm_expense') and coalesce(trim(p_purpose_note),'') = '' then
    raise exception 'Say what the eggs were given or used for.'; end if;
  insert into public.sales (sale_date, customer_id, buyer_name, collected_by, purpose, purpose_note, note, recorded_by)
  values (public.farm_today(), p_customer, nullif(trim(p_buyer),''), nullif(trim(p_collected_by),''), p_purpose,
          nullif(trim(p_purpose_note),''), nullif(trim(p_note),''), auth.uid()) returning id into v_id;
  for it in select * from jsonb_array_elements(p_items) loop
    v_price := case when p_purpose = 'gift' then 0 else (it->>'price')::numeric end;
    -- A clerk cannot sell below the price list; the manager can.
    select low_price, high_price into v_low, v_high from public.egg_prices
      where size_id = (it->>'size_id')::int and effective_from <= public.farm_today() order by effective_from desc limit 1;
    if p_purpose = 'sale' and v_price < v_low and not public.has_role('admin') then
      raise exception 'GHS % is below the price list (GHS %). Ask the admin.', v_price, v_low; end if;
    insert into public.sale_items (sale_id, size_id, crates, loose_eggs, bonus_crates, price_per_crate)
    values (v_id, (it->>'size_id')::int, coalesce((it->>'crates')::int,0), coalesce((it->>'loose_eggs')::int,0),
            coalesce((it->>'bonus_crates')::int,0), v_price);
  end loop;
  update public.sales set total_amount = (select case when bool_or(line_total is null) then null else sum(line_total) end
    from public.sale_items where sale_id = v_id) where id = v_id;
  if p_paid > 0 then perform public.record_payment(p_customer, v_id, p_paid, p_method, p_reference); end if;
  -- Cash in hand or an approved credit customer: release at once. MoMo / bank: wait for confirmation.
  begin perform public.release_sale(v_id); exception when raise_exception then null; end;
  return v_id;
end $$;

create function public.price_sale_item(p_item bigint, p_price numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare v_sale bigint;
begin
  if not public.has_role('admin') then raise exception 'Only the admin can set a missing price.'; end if;
  update public.sale_items set price_per_crate = p_price where id = p_item returning sale_id into v_sale;
  update public.sales set updated_at = now(), total_amount = (select case when bool_or(line_total is null) then null else sum(line_total) end
    from public.sale_items where sale_id = v_sale) where id = v_sale;
end $$;

create function public.record_payment(p_customer int, p_sale bigint, p_amount numeric, p_method public.pay_method, p_reference text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  if not public.has_role('admin','staff') then raise exception 'You are not allowed to record payments.'; end if;
  if p_method <> 'cash' and coalesce(trim(p_reference),'') = '' then raise exception 'Enter the transaction ID from the payment message.'; end if;
  insert into public.payments (customer_id, sale_id, amount, method, reference, paid_on, reported_by)
  values (coalesce(p_customer, (select customer_id from public.sales where id = p_sale)), p_sale, p_amount, p_method,
          nullif(trim(p_reference),''), public.farm_today(), auth.uid()) returning id into v_id;
  return v_id;
exception when unique_violation then raise exception 'That transaction ID has already been used for another payment.';
end $$;

create function public.confirm_payment(p_payment bigint, p_ok boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.payments; allowed boolean;
begin
  select coalesce(active and (can_confirm_payments or role = 'admin'), false) into allowed from public.profiles where id = auth.uid();
  if not coalesce(allowed,false) then raise exception 'Only the person who receives the money can confirm it.'; end if;
  select * into p from public.payments where id = p_payment for update;
  if p.status is distinct from 'reported' then raise exception 'This payment was already dealt with.'; end if;
  if p.reported_by = auth.uid() and not public.has_role('admin') then
    raise exception 'You recorded this payment, so someone else must confirm it.'; end if;
  if not p_ok and coalesce(trim(p_reason),'') = '' then raise exception 'Say why the payment is rejected.'; end if;
  update public.payments set status = case when p_ok then 'confirmed' else 'rejected' end::public.pay_status,
    confirmed_by = auth.uid(), confirmed_at = now(), reject_reason = case when p_ok then null else trim(p_reason) end where id = p_payment;
end $$;

create function public.void_sale(p_sale bigint, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.sales;
begin
  select * into s from public.sales where id = p_sale for update;
  if not (public.has_role('admin') or (public.has_role('staff') and s.recorded_by = auth.uid() and s.status = 'awaiting_payment')) then
    raise exception 'Ask the admin to cancel this sale.'; end if;
  if s.status = 'void' then raise exception 'This sale is already cancelled.'; end if;
  if coalesce(trim(p_reason),'') = '' then raise exception 'Give a reason for cancelling.'; end if;
  update public.sales set status = 'void', released_on = null, void_reason = trim(p_reason), updated_at = now() where id = p_sale;
end $$;

create function public.move_birds(p_from int, p_to int, p_date date, p_birds int, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role('admin','staff') then raise exception 'You are not allowed to move birds.'; end if;
  if p_birds <= 0 or p_from = p_to then raise exception 'Choose two different rooms and a number of birds.'; end if;
  insert into public.daily_bird_records as d (flock_id, record_date, birds_out, note) values (p_from, p_date, p_birds, p_note)
    on conflict (flock_id, record_date) do update set birds_out = d.birds_out + excluded.birds_out, change_reason = 'Birds moved';
  insert into public.daily_bird_records as d (flock_id, record_date, birds_in, note) values (p_to, p_date, p_birds, p_note)
    on conflict (flock_id, record_date) do update set birds_in = d.birds_in + excluded.birds_in, change_reason = 'Birds moved';
end $$;

create function public.close_day(p_date date, p_counted int, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare sys bigint;
begin
  if not public.has_role('admin') then raise exception 'Only the admin can close a day.'; end if;
  if p_date > public.farm_today() then raise exception 'You cannot close a future day.'; end if;
  select closing into sys from public.egg_day(p_date);
  if p_counted <> sys and coalesce(trim(p_note),'') = '' then raise exception 'The count differs by % eggs. Add a note to explain it.', p_counted - sys; end if;
  insert into public.day_closings (close_date, system_eggs, counted_eggs, note, closed_by) values (p_date, sys, p_counted, nullif(trim(p_note),''), auth.uid());
exception when unique_violation then raise exception 'That day is already closed.';
end $$;

-- ---------------------------------------------------------------- manager's summaries (day, week, month)
-- One call gives everything the summary page shows for any period. The page calls it twice
-- (this period and the one before) to show what went up or down.
create function public.period_summary(p_from date, p_to date) returns jsonb
language sql stable set search_path = '' as $$
  with
  roomday as (
    select c.collect_date d, c.flock_id, sum(c.good_eggs) good, sum(c.broken) broken, sum(c.laid_eggs) laid,
           public.birds_at(c.flock_id, c.collect_date) birds
    from public.v_collections c where c.collect_date between p_from and p_to group by 1, 2),
  open_start as (select id from public.flocks where count_date <= p_from and (closed_on is null or closed_on >= p_from)),
  open_end   as (select id from public.flocks where count_date <= p_to and (closed_on is null or closed_on >= p_to)),
  released as (select * from public.v_sales where status = 'released' and released_on between p_from and p_to),
  days as (select g::date d from generate_series(p_from, p_to, interval '1 day') g)
  select jsonb_build_object(
    'from', p_from, 'to', p_to, 'days', p_to - p_from + 1,
    'days_recorded', (select count(distinct d) from roomday),
    'eggs', (select coalesce(sum(good),0) from roomday),
    'broken', (select coalesce(sum(broken),0) from roomday),
    'production', (select round(100.0 * sum(laid) / nullif(sum(birds),0), 1) from roomday),
    'best_rooms', (select coalesce(jsonb_agg(x order by x.p desc), '[]') from (
        select r.code room, round(100.0 * sum(rd.laid) / nullif(sum(rd.birds),0), 1) p
        from roomday rd join public.flocks f on f.id = rd.flock_id join public.rooms r on r.id = f.room_id
        group by r.code order by 2 desc nulls last limit 3) x),
    'worst_rooms', (select coalesce(jsonb_agg(x order by x.p), '[]') from (
        select r.code room, round(100.0 * sum(rd.laid) / nullif(sum(rd.birds),0), 1) p
        from roomday rd join public.flocks f on f.id = rd.flock_id join public.rooms r on r.id = f.room_id
        where f.stage = 'laying' group by r.code order by 2 nulls last limit 3) x),
    'stock_start', (select opening from public.egg_day(p_from)),
    'stock_end', (select closing from public.egg_day(p_to)),
    'birds_start', (select coalesce(sum(public.birds_at(id, p_from)),0) from open_start),
    'birds_end', (select coalesce(sum(public.birds_at(id, p_to + 1)),0) from open_end),
    'deaths', (select coalesce(sum(mortality),0) from public.daily_bird_records where record_date between p_from and p_to),
    'culls', (select coalesce(sum(culls),0) from public.daily_bird_records where record_date between p_from and p_to),
    'death_rooms', (select coalesce(jsonb_agg(x), '[]') from (
        select r.code room, sum(d.mortality) deaths from public.daily_bird_records d join public.flocks f on f.id = d.flock_id
        join public.rooms r on r.id = f.room_id where d.record_date between p_from and p_to and d.mortality > 0
        group by r.code order by 2 desc limit 3) x),
    'treatments', (select coalesce(jsonb_agg(distinct product_name), '[]') from public.treatments where treatment_date between p_from and p_to),
    'sales_count', (select count(*) from released where purpose in ('sale','loan')),
    'crates_sold', (select coalesce(sum(crates),0) from released where purpose in ('sale','loan')),
    'plus_crates', (select coalesce(sum(bonus_crates),0) from released),
    'crates_given', (select coalesce(sum(crates),0) from released where purpose in ('gift','farm_expense')),
    'eggs_out', (select coalesce(sum(eggs_out),0) from released),
    'sales_value', (select coalesce(sum(total_amount),0) from released where purpose in ('sale','loan')),
    'avg_price', (select round(sum(total_amount) / nullif(sum(crates),0), 2) from released where purpose in ('sale','loan') and total_amount is not null),
    'unpriced', (select count(*) from released where unpriced),
    'by_size', (select coalesce(jsonb_agg(x order by x.sort), '[]') from (
        select coalesce(z.name,'Unsorted') size, coalesce(z.sort,99) sort, sum(i.crates) crates, sum(i.line_total) value
        from public.sale_items i join released s on s.id = i.sale_id left join public.egg_sizes z on z.id = i.size_id
        where s.purpose in ('sale','loan') group by z.name, z.sort) x),
    'top_buyers', (select coalesce(jsonb_agg(x), '[]') from (
        select buyer, sum(crates) crates, sum(total_amount) value from released where purpose in ('sale','loan')
        group by buyer order by 2 desc limit 5) x),
    'received', (select coalesce(jsonb_object_agg(method, amount), '{}') from (
        select p.method, sum(p.amount) amount from public.payments p
        where p.paid_on between p_from and p_to and public.counts_as_paid(p) group by p.method) x),
    'waiting', (select coalesce(sum(amount),0) from public.payments where status = 'reported' and method <> 'cash' and paid_on between p_from and p_to),
    'supplies_used', (select coalesce(jsonb_agg(x order by x.cost desc nulls last), '[]') from (
        select i.name, i.unit, sum(m.quantity) qty, round(sum(m.quantity * i.cost_price), 2) cost
        from public.item_movements m join public.items i on i.id = m.item_id
        where m.direction = 'out' and m.move_date between p_from and p_to group by i.name, i.unit) x),
    'water_used', (select coalesce(sum(used_litres),0) from public.v_tank_use where read_on between p_from and p_to),
    'daily', (select jsonb_agg(jsonb_build_object('day', days.d,
        'eggs', coalesce((select sum(good) from roomday where d = days.d),0),
        'broken', coalesce((select sum(broken) from roomday where d = days.d),0),
        'sold_eggs', coalesce((select sum(eggs_out) from released where released_on = days.d),0),
        'mortality', coalesce((select sum(mortality) from public.daily_bird_records where record_date = days.d),0),
        'value', coalesce((select sum(total_amount) from released where released_on = days.d and purpose in ('sale','loan')),0)) order by days.d) from days),
    'staff', (select coalesce(jsonb_agg(x order by x.added + x.changed desc), '[]') from (
        select coalesce(p.full_name, 'System') who, count(*) filter (where a.action = 'insert') added,
               count(*) filter (where a.action = 'update') changed
        from public.audit_log a left join public.profiles p on p.id = a.changed_by
        where (a.changed_at at time zone 'Africa/Accra')::date between p_from and p_to
          and a.table_name not in ('sale_items','profiles','settings')
        group by p.full_name) x)
  )
$$;

-- ---------------------------------------------------------------- who did what, in plain words
-- Reads the change log and names the record: "Room B2, 10 am, 29/11/2026" instead of a table and a number.
create view public.v_audit with (security_invoker = true) as
  with a as (
    select a.*, coalesce(a.new_values, a.old_values) v,
      (select coalesce(array_agg(n.key order by n.key), '{}') from jsonb_each(a.new_values) n
        where a.action = 'update' and n.value is distinct from a.old_values -> n.key
          and n.key not in ('updated_at','updated_by','created_at','recorded_by')) changed
    from public.audit_log a)
  select a.id, a.changed_at, a.changed_by, coalesce(p.full_name, 'System') as who, a.table_name, a.action, a.changed,
    a.old_values, a.new_values,
    case a.table_name when 'egg_collections' then 'Eggs' when 'daily_bird_records' then 'Birds' when 'treatments' then 'Birds'
      when 'flocks' then 'Rooms and flocks' when 'rooms' then 'Rooms and flocks' when 'sales' then 'Sales' when 'sale_items' then 'Sales'
      when 'payments' then 'Payments' when 'customers' then 'Customers' when 'items' then 'Supplies' when 'item_movements' then 'Supplies'
      when 'tank_readings' then 'Water' when 'water_tanks' then 'Water' when 'egg_gradings' then 'Egg stock' when 'egg_adjustments' then 'Egg stock'
      when 'day_closings' then 'Egg stock' when 'egg_prices' then 'Prices' when 'profiles' then 'People' else 'Settings' end as area,
    case
      when a.table_name = 'sales' and a.v->>'status' = 'void' and a.old_values->>'status' is distinct from 'void' then 'cancelled'
      when a.table_name = 'sales' and a.v->>'status' = 'released' and a.old_values->>'status' = 'awaiting_payment' then 'released eggs'
      when a.table_name = 'payments' and a.action = 'update' then coalesce(a.v->>'status', 'changed')
      when a.table_name = 'sale_items' and a.action = 'update' then 'set price'
      when a.action = 'insert' then 'added' else 'changed' end as did,
    case a.table_name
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
      when 'profiles' then a.v->>'full_name'
      when 'settings' then 'Farm rules'
      else coalesce(a.v->>'name', a.table_name) end as record,
    coalesce(a.new_values->>'change_reason', a.new_values->>'void_reason', a.new_values->>'reject_reason', a.new_values->>'override_reason') as reason
  from a left join public.profiles p on p.id = a.changed_by
  -- Leave out steps the system does by itself while saving a sale, so each sale shows once.
  where not (a.table_name = 'sale_items' and a.action = 'insert')
    and not (a.table_name = 'sales' and a.action = 'update' and a.changed <@ array['total_amount'])
    and not (a.table_name = 'profiles' and a.action = 'insert');
