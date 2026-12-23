-- The rest of phase 2 (SRS 1.3): vaccination timetable (FR-BRD-07), sudden water drop (FR-WTR-06), and where the
-- summaries are sent (FR-SUM-10). Receipts, cash hand-over, charts and collection times use what is already here.

-- ---------------------------------------------------------------- settings
alter table public.settings
  add column water_drop_pct numeric(5,2) not null default 30 check (water_drop_pct > 0 and water_drop_pct < 100),
  add column summary_whatsapp text,            -- the manager's WhatsApp number, for "Send by WhatsApp"
  add column summary_email text,               -- where "Send by email" goes
  add column farm_phone text;                  -- printed on receipts

-- ---------------------------------------------------------------- vaccination timetable (FR-BRD-07)
-- One timetable for the farm, by the age of the birds, as the vet gives it. Each open flock gets each dose on
-- (date placed - age when placed + age on the timetable). Only doses due on or after the day the flock came into
-- the system, and on or after the day the dose was added, are shown, so old doses given on paper do not show as late.
create table public.vaccine_plan (
  id int generated always as identity primary key,
  name text not null,                                    -- e.g. Newcastle (Lasota)
  kind public.treatment_kind not null default 'vaccine',
  age_days int not null check (age_days >= 0 and age_days <= 1000),
  item_id int references public.items (id),
  route text,                                            -- e.g. drinking water, eye drop, injection
  note text,
  active boolean not null default true,
  created_on date not null default public.farm_today()
);
alter table public.vaccine_plan enable row level security;
revoke all on public.vaccine_plan from anon, authenticated;
grant select, insert, update on public.vaccine_plan to authenticated;
grant all on public.vaccine_plan to service_role;
create policy "staff read" on public.vaccine_plan for select to authenticated using ((select public.app_role()) is not null);
create policy "admin adds" on public.vaccine_plan for insert to authenticated with check ((select public.has_role('admin')));
create policy "admin edits" on public.vaccine_plan for update to authenticated using ((select public.has_role('admin')));
create trigger audit after insert or update or delete on public.vaccine_plan for each row execute function public.write_audit();

-- A dose given is a treatment that names its line on the timetable. Cancelling it (cancel_record) makes it due again.
alter table public.treatments add column plan_id int references public.vaccine_plan (id);
create unique index treatments_one_dose on public.treatments (flock_id, plan_id) where plan_id is not null;

-- Every dose of every open flock, from p_date back (late or given) to p_date + p_days ahead.
create function public.vaccines_due(p_date date, p_days int default 14)
returns table (flock_id int, room_code text, block_code text, plan_id int, name text, kind public.treatment_kind,
  route text, item_id int, due_date date, given_on date, given_by uuid, treatment_id bigint, status text)
language sql stable set search_path = '' as $$
  select f.id, r.code, b.code, p.id, p.name, p.kind, p.route, p.item_id, x.due, t.treatment_date, t.recorded_by, t.id,
    case when t.id is not null then 'given' when x.due < p_date then 'overdue' when x.due = p_date then 'today'
         when x.due <= p_date + p_days then 'soon' else 'later' end
  from public.flocks f
  join public.rooms r on r.id = f.room_id join public.blocks b on b.id = r.block_id
  cross join public.vaccine_plan p
  cross join lateral (select f.date_placed - f.age_days_at_placement + p.age_days as due) x
  left join public.treatments t on t.flock_id = f.id and t.plan_id = p.id
  where f.closed_on is null and p.active and f.date_placed is not null
    and x.due >= greatest(f.count_date, p.created_on)
    and (t.id is not null or x.due <= p_date + p_days)
  order by x.due, r.code
$$;

-- ---------------------------------------------------------------- sudden water drop (FR-WTR-06)
-- The last full day (the day before p_date) against the average of the 7 days before it, for each tank. Needs at
-- least 3 days with readings, so a new tank does not warn.
create function public.water_drops(p_date date)
returns table (tank_id int, tank text, d date, used numeric, usual numeric)
language sql stable set search_path = '' as $$
  with daily as (select u.tank_id, u.tank, u.read_on, sum(u.used_litres) used from public.v_tank_use u
                 where u.read_on between p_date - 8 and p_date - 1 and u.used_litres is not null group by 1, 2, 3),
  last as (select * from daily where read_on = p_date - 1),
  before as (select tank_id, avg(used) usual, count(*) n from daily where read_on < p_date - 1 and used > 0 group by 1)
  select l.tank_id, l.tank, l.read_on, l.used, b.usual from last l join before b using (tank_id), public.settings s
  where b.n >= 3 and l.used < b.usual * (1 - s.water_drop_pct / 100)
$$;

-- ---------------------------------------------------------------- Needs attention gets the two new warnings
create or replace function public.current_alerts(p_date date)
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
      from public.day_closings where difference <> 0 and close_date > p_date - 7 and close_date <= p_date
    -- FR-BRD-07: a dose on the timetable that is late, or due within 2 days
    union all select 'vac:'||v.flock_id||':'||v.plan_id, case when v.status = 'overdue' then 'high' else 'medium' end,
      v.room_code||': '||v.name||case when v.status = 'overdue' then ' was due on ' else ' is due on ' end||to_char(v.due_date,'DD/MM/YYYY'),
      '/vaccines'
      from public.vaccines_due(p_date, 2) v where v.status in ('overdue','today','soon')
    -- FR-WTR-06: a tank's water use on the last full day far below its usual day
    union all select 'wdrop:'||w.tank_id||':'||w.d, 'high',
      w.tank||': '||trim_scale(round(w.used))||' L used on '||to_char(w.d,'DD/MM/YYYY')||', usually about '||trim_scale(round(w.usual))
        ||' L. Check the water lines and the birds', '/water?date='||w.d
      from public.water_drops(p_date) w)
  select k, sev, m, l from a where not exists (select 1 from public.alert_acks x where x.alert_key = a.k)
  order by sev, m
$$;

-- ---------------------------------------------------------------- who may call what
revoke execute on function public.vaccines_due(date, int), public.water_drops(date) from public, anon;
grant execute on function public.vaccines_due(date, int), public.water_drops(date) to authenticated, service_role;
