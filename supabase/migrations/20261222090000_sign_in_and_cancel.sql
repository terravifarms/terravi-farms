-- SRS 1.2: the sign-in code, signing out after 1 hour, a new password before anything else,
-- the lock after 5 wrong passwords, sign-ins in Who did what, and cancelling any record with a reason.
-- FR-USR-10 to FR-USR-14, FR-USR-16 and FR-ACT-07.

-- ---------------------------------------------------------------- how long a device may sit unused
create table public.session_use (
  session_id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  last_used_at timestamptz not null default now()
);
alter table public.session_use enable row level security;
revoke all on public.session_use from anon, authenticated;

-- True when this device's login has not been used for the given minutes. The screens sign out at 60; the
-- database itself refuses at 65, so a figure sent in the last minute before the screen signs out is not lost.
create function public.session_idle(p_minutes int) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.session_use u
    where u.session_id = nullif((select auth.jwt()) ->> 'session_id', '')::uuid
      and u.last_used_at < now() - make_interval(mins => p_minutes))
$$;

-- What a signed-in person may do now. Everything the app shows or saves goes through this, so the rules
-- hold even for someone who skips the screens:
--   switched on, has chosen their own password, has not left the device unused for an hour,
--   and has typed the code from their phone if they are an admin or have turned the code on.
create or replace function public.app_role() returns public.user_role
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p
  where p.id = (select auth.uid()) and p.active and not p.must_change_password
    and (coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2'
      or (p.role = 'staff' and not exists (
        select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified')))
    and not public.session_idle(65)
$$;

-- Called by the app on every screen (p_touch false) and when the person taps or types (p_touch true).
-- Says what the person must do next: 'idle' (signed out), 'setup-code', 'code', 'new-password' or 'ok'.
create function public.session_state(p_touch boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare sid uuid := nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
        p public.profiles; has_code boolean;
begin
  if auth.uid() is null then return 'signed-out'; end if;
  if sid is not null then
    if public.session_idle(60) then
      delete from public.session_use where session_id = sid;
      insert into public.audit_log (table_name, record_id, action, new_values, changed_by)
        values ('sign_ins', auth.uid()::text, 'signed out after 1 hour', '{}'::jsonb, auth.uid());
      return 'idle';
    end if;
    insert into public.session_use (session_id, user_id) values (sid, auth.uid())
      on conflict (session_id) do update set last_used_at = now() where p_touch;
    if random() < 0.01 then delete from public.session_use where last_used_at < now() - interval '7 days'; end if;
  end if;
  select * into p from public.profiles where id = auth.uid();
  select exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified') into has_code;
  if p.role = 'admin' and not has_code then return 'setup-code'; end if;
  if has_code and coalesce((select auth.jwt()) ->> 'aal', 'aal1') <> 'aal2' then return 'code'; end if;
  if p.must_change_password then return 'new-password'; end if;
  return 'ok';
end $$;

-- ---------------------------------------------------------------- sign-ins and the lock after 5 wrong passwords
-- Sign-ins are written into the same log as every other change, so Who did what lists them.
create table public.login_locks (
  username text primary key,
  failures int not null default 0,
  locked_until timestamptz,
  last_failed_at timestamptz
);
alter table public.login_locks enable row level security;
revoke all on public.login_locks from anon, authenticated;

-- Until when this username is locked, or null.
create function public.login_locked(p_username text) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select locked_until from public.login_locks where username = lower(p_username) and locked_until > now()
$$;

-- A wrong password or code. The 5th in a row locks the login for 15 minutes. Returns the lock time, if any.
create function public.login_failed(p_username text, p_device text, p_what text default 'wrong password')
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare l public.login_locks; who uuid;
begin
  select id into who from public.profiles where username = lower(p_username);
  insert into public.login_locks as k (username, failures, last_failed_at) values (lower(p_username), 1, now())
    on conflict (username) do update set
      failures = case when k.locked_until is not null and k.locked_until <= now() then 1 else k.failures + 1 end,
      locked_until = case when k.locked_until is not null and k.locked_until <= now() then null else k.locked_until end,
      last_failed_at = now()
    returning * into l;
  if l.failures >= 5 then
    update public.login_locks set locked_until = now() + interval '15 minutes', failures = 0
      where username = l.username returning * into l;
  end if;
  insert into public.audit_log (table_name, record_id, action, new_values, changed_by)
    values ('sign_ins', coalesce(who::text, lower(p_username)),
      case when l.locked_until > now() then p_what || ', locked for 15 minutes' else p_what end,
      jsonb_build_object('username', lower(p_username), 'device', left(p_device, 120)), who);
  return case when l.locked_until > now() then l.locked_until end;
end $$;

-- A sign-in, sign-out or code event for a known person. p_by is who did it when that is someone else (a reset).
create function public.log_sign_in(p_user uuid, p_event text, p_device text, p_by uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_event like 'signed in%' or p_event like 'password right%' then
    delete from public.login_locks where username = (select username from public.profiles where id = p_user);
  end if;
  insert into public.audit_log (table_name, record_id, action, new_values, changed_by)
    values ('sign_ins', p_user::text, p_event,
      jsonb_build_object('device', left(p_device, 120), 'for', (select full_name from public.profiles where id = p_user)),
      coalesce(p_by, p_user));
end $$;

-- ---------------------------------------------------------------- backup codes for a lost phone
-- Only their fingerprints are kept, so even the admin cannot read them.
create table public.backup_codes (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  code_hash text not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.backup_codes (user_id);
alter table public.backup_codes enable row level security;
revoke all on public.backup_codes from anon, authenticated;

-- Who has the phone code turned on, for the admin's list of logins.
create function public.login_codes() returns table (user_id uuid, has_code boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified')
  from public.profiles p where public.has_role('admin')
$$;

-- ---------------------------------------------------------------- cancel with a reason (FR-USR-16)
-- A cancelled record moves here with all its figures, so it no longer counts in any total or stock,
-- but it is never lost: the list and Who did what show it with the reason, the person and the time.
create table public.cancelled_records (
  id bigint generated always as identity primary key,
  table_name text not null,
  record_id bigint not null,
  record_date date,
  record jsonb not null,
  reason text not null,
  recorded_by uuid references public.profiles (id),
  cancelled_by uuid references public.profiles (id),
  cancelled_at timestamptz not null default now(),
  unique (table_name, record_id)
);
create index on public.cancelled_records (cancelled_at desc);
alter table public.cancelled_records enable row level security;
revoke all on public.cancelled_records from anon, authenticated;
grant select on public.cancelled_records to authenticated;
grant all on public.cancelled_records to service_role;
create policy "staff read" on public.cancelled_records for select to authenticated
  using ((select public.has_role('admin','staff')));

-- Staff may cancel what they could correct: their own entry, on the same day. The admin may cancel anything.
create function public.cancel_record(p_table text, p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare r jsonb; d date; owner uuid; room int; flock int; item int; eggs0 bigint := public.eggs_in_stock();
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

-- ---------------------------------------------------------------- who did what: sign-ins and cancels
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
      when 'flocks' then 'Rooms and flocks' when 'rooms' then 'Rooms and flocks' when 'sales' then 'Sales' when 'sale_items' then 'Sales'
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
revoke execute on function public.session_idle(int), public.login_locked(text), public.login_failed(text, text, text),
  public.log_sign_in(uuid, text, text, uuid), public.session_state(boolean), public.login_codes(), public.cancel_record(text, bigint, text)
  from public, anon, authenticated;
grant execute on function public.session_state(boolean), public.login_codes(), public.cancel_record(text, bigint, text) to authenticated;
-- Only the server, before anyone is signed in, checks and counts wrong passwords.
grant execute on function public.login_locked(text), public.login_failed(text, text, text),
  public.log_sign_in(uuid, text, text, uuid), public.session_state(boolean) to service_role;
grant all on public.session_use, public.login_locks, public.backup_codes to service_role;
