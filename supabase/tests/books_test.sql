-- Checks the system's maths against the farm's own books, and checks the access rules.
-- Run after seed.sql and sample_day.sql. Everything is rolled back at the end.
begin;
create or replace function pg_temp.eq(name text, got anyelement, want anyelement) returns void language plpgsql as $$
begin if got is distinct from want then raise exception 'FAIL %: got %, expected %', name, got, want; end if; raise notice 'ok   %', name; end $$;
create or replace function pg_temp.fails(name text, q text, pattern text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm ilike '%'||pattern||'%' then raise notice 'ok   %', name; return; end if;
    raise exception 'FAIL %: wrong error: %', name, sqlerrm; end;
  raise exception 'FAIL %: it was allowed', name;
end $$;
-- Signs in as u on its own device (session u), having typed the phone code (aal2) unless aal says otherwise.
create or replace function pg_temp.login(u uuid, aal text default 'aal2') returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', json_build_object('sub',u,'role','authenticated','aal',aal,'session_id',u)::text, true);
      perform set_config('request.jwt.claim.sub', u::text, true); end $$;

-- 1. The books
do $$ declare r record; begin
  select * into r from public.egg_day('2026-11-29');
  perform pg_temp.eq('29/11 opening 477 crates + 29', r.opening, (477*30+29)::bigint);
  perform pg_temp.eq('29/11 eggs collected', r.collected, 16151::bigint);
  perform pg_temp.eq('29/11 crates taken', r.taken, (519*30)::bigint);
  perform pg_temp.eq('29/11 CRATES LEFT 497 + 10', r.closing, (497*30+10)::bigint);
  perform pg_temp.eq('Block C total 2941 + 2817', (select sum(eggs) from public.room_day('2026-11-29') where block_code='C')::bigint, 5758::bigint);
  perform pg_temp.eq('A5 flock after 25 days', public.birds_at((select id from public.flocks where batch_code='17A'),'2026-08-24'), 1283);
  perform pg_temp.eq('A5 on 04/08/26 (1310 - 8)', public.birds_at((select id from public.flocks where batch_code='17A'),'2026-08-04'), 1302);
  perform pg_temp.eq('A1 production % = (712+1)/908', (select production from public.room_day('2026-11-29') where room_code='A1'), 78.5);
end $$;

-- 2. People
-- a1 = main admin, a2 and a3 = staff, a4 = new login not switched on, a5 = staff who receives MoMo
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1','t.admin@x.test'),('00000000-0000-0000-0000-0000000000a2','t.staff@x.test'),
  ('00000000-0000-0000-0000-0000000000a3','t.staff2@x.test'),('00000000-0000-0000-0000-0000000000a4','t.pending@x.test'),('00000000-0000-0000-0000-0000000000a5','t.money@x.test');
update public.profiles set active = true, role = case username when 't.admin' then 'admin' else 'staff' end::public.user_role
  where username in ('t.admin','t.staff','t.staff2','t.money');
update public.profiles set can_confirm_payments = (username = 't.money') where username like 't.%';
set local role authenticated;

select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select pg_temp.eq('new user sees nothing until activated', (select count(*) from public.egg_collections), 0::bigint);

select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
insert into public.egg_collections (room_id, collect_date, slot_id, eggs, broken) select r.id, public.farm_today(), s.id, 200, 2 from public.rooms r, public.collection_slots s where r.code='B2' and s.label='10 am';
select pg_temp.eq('staff can record eggs', (select recorded_by from public.egg_collections where collect_date = public.farm_today() limit 1), '00000000-0000-0000-0000-0000000000a2'::uuid);
select pg_temp.fails('same room and time cannot be entered twice', $q$insert into public.egg_collections (room_id, collect_date, slot_id, eggs) select room_id, collect_date, slot_id, 5 from public.egg_collections where collect_date = public.farm_today() limit 1$q$, 'duplicate');
select pg_temp.fails('staff cannot change an old record', $q$update public.egg_collections set eggs = 1 where collect_date = '2026-11-29'$q$, 'day(s) back');
select pg_temp.fails('no future dates', $q$insert into public.egg_collections (room_id, collect_date, slot_id, eggs) select id, public.farm_today()+1, 1, 5 from public.rooms where code='B1'$q$, 'future');
select pg_temp.eq('staff cannot read who changed what', (select count(*) from public.audit_log), 0::bigint);
select pg_temp.fails('staff cannot change the farm rules', $q$do $d$ begin update public.settings set crate_size = 12; if not found then raise exception 'not allowed'; end if; end $d$$q$, 'not allowed');
select pg_temp.fails('staff cannot make themselves admin', $q$do $d$ begin update public.profiles set role = 'admin' where id = auth.uid(); if not found then raise exception 'not allowed'; end if; end $d$$q$, 'not allowed');
insert into public.daily_bird_records (flock_id, record_date, mortality) select f.id, public.farm_today(), 8 from public.flocks f join public.rooms r on r.id=f.room_id where r.code='B2';
update public.egg_collections set eggs = 210 where collect_date = public.farm_today();
select pg_temp.eq('own same-day correction is stamped with who changed it', (select updated_by from public.egg_collections where collect_date = public.farm_today()), '00000000-0000-0000-0000-0000000000a2'::uuid);
select pg_temp.eq('8 deaths today lower tomorrow''s flock by 8',
  (select public.birds_at(f.id, public.farm_today()) - public.birds_at(f.id, public.farm_today()+1) from public.flocks f join public.rooms r on r.id=f.room_id where r.code='B2'), 8);

select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
create temp table t as select public.eggs_in_stock() s0, public.create_sale(null,'Lady',null,'sale',null,null,'[{"crates":100,"price":45}]',4500,'momo','TX-1') sid;
select pg_temp.eq('MoMo sale waits', (select status::text from public.sales where id=(select sid from t)), 'awaiting_payment');
select pg_temp.eq('eggs have not left', public.eggs_in_stock(), (select s0 from t));
select pg_temp.fails('staff cannot release unconfirmed', $q$select public.release_sale((select sid from t))$q$, 'not confirmed');
select pg_temp.fails('staff cannot confirm a payment they recorded', $q$select public.confirm_payment((select max(id) from public.payments), true)$q$, 'receives the money');
select pg_temp.fails('same MoMo ID twice', $q$select public.record_payment(null,(select sid from t),10,'momo','tx-1 ')$q$, 'already been used');
select pg_temp.fails('direct insert into sales is blocked', $q$insert into public.sales (sale_date,buyer_name) values (current_date,'x')$q$, 'permission denied');
select pg_temp.fails('below price list', $q$select public.create_sale(null,'Man',null,'sale',null,null,'[{"size_id":1,"crates":1,"price":20}]')$q$, 'below the price list');
select pg_temp.fails('gift needs the admin', $q$select public.release_sale(public.create_sale(null,'Electrician',null,'farm_expense','Transport',null,'[{"crates":1,"price":45}]'))$q$, 'admin must approve');

select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select public.confirm_payment((select max(id) from public.payments), true);
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select public.release_sale((select sid from t));
select pg_temp.eq('100 crates leave the store', (select s0 from t) - public.eggs_in_stock(), 3000::bigint);
create temp table c as select public.create_sale(null,'Man',null,'sale',null,null,'[{"crates":5,"bonus_crates":1,"loose_eggs":15,"price":40}]',220,'cash') sid;
select pg_temp.eq('cash sale is released at once', (select status::text from public.sales where id=(select sid from c)), 'released');
select pg_temp.eq('5.5 crates x 40; bonus is free', (select total_amount from public.sales where id=(select sid from c)), 220.00);
select pg_temp.eq('bonus crate leaves stock too', (select eggs_out from public.v_sales where id=(select sid from c)), 195::bigint);
create temp table o as select public.create_sale(null,'Kofi',null,'sale',null,null,'[{"crates":2,"price":45}]',null,null,null,'0ff11e00-0000-0000-0000-000000000001',public.farm_today()-1) sid;
select pg_temp.eq('a sale sent twice from a device is saved once', public.create_sale(null,'Kofi',null,'sale',null,null,'[{"crates":2,"price":45}]',null,null,null,'0ff11e00-0000-0000-0000-000000000001',public.farm_today()-1), (select sid from o));
select pg_temp.eq('a sale sent late keeps the day it was typed', (select sale_date from public.sales where id=(select sid from o)), public.farm_today()-1);
select pg_temp.fails('a sale cannot be dated in the future', $q$select public.create_sale(null,'Kofi',null,'sale',null,null,'[{"crates":1,"price":45}]',null,null,null,null,public.farm_today()+1)$q$, 'future');
select pg_temp.fails('staff cannot cancel a released sale', $q$select public.void_sale((select sid from c),'x')$q$, 'Ask the admin');

select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select public.void_sale((select sid from t), 'Test');
select pg_temp.eq('voiding puts the eggs back', (select s0 from t) - public.eggs_in_stock(), 195::bigint);
select pg_temp.fails('cannot sell more than the store holds', $q$select public.release_sale(public.create_sale(null,'Big',null,'sale',null,null,'[{"crates":90000,"price":45}]',4050000,'cash'))$q$, 'Not enough eggs');
select pg_temp.fails('admin must give a reason for old changes', $q$update public.egg_collections set eggs = 378 where collect_date='2026-11-29' and eggs=377$q$, 'reason');
update public.egg_collections set eggs = 378, change_reason='Recount' where collect_date='2026-11-29' and eggs=377;
select pg_temp.eq('admin''s change names the room in plain words', (select who || ' ' || did || ' ' || record from public.v_audit where table_name='egg_collections' and did='changed' order by id desc limit 1), 't.admin changed Room A1, 8 am, 29/11/2026');
select pg_temp.eq('the cancelled sale shows once as cancelled', (select count(*) from public.v_audit where table_name='sales' and did='cancelled'), 1::bigint);
select pg_temp.eq('the change is in the audit log', (select (old_values->>'eggs')||' -> '||(new_values->>'eggs')||', '||(new_values->>'change_reason') from public.audit_log where table_name='egg_collections' and action='update' order by id desc limit 1), '377 -> 378, Recount');
select pg_temp.fails('nobody can delete', $q$delete from public.egg_collections$q$, 'permission denied');
select pg_temp.fails('stock card cannot go below zero', $q$insert into public.item_movements (item_id,move_date,direction,quantity) select id, public.farm_today(),'out',31 from public.items where name='Multiamino'$q$, 'below zero');
insert into public.item_movements (item_id,move_date,direction,quantity) select id, public.farm_today(),'out',26 from public.items where name='Multiamino';
insert into public.water_tanks (name,capacity_litres) values ('Test tank',5000);
insert into public.tank_readings (tank_id,read_at,level_litres,refill_litres) select id, now()-interval '9 hours', 5000, 0 from public.water_tanks where name='Test tank';
insert into public.tank_readings (tank_id,read_at,level_litres,refill_litres) select id, now(), 1000, 500 from public.water_tanks where name='Test tank';
select pg_temp.eq('water used = 5000 + 500 - 1000', (select used_litres from public.v_tank_use where tank='Test tank' order by read_at desc limit 1), 4500);
select pg_temp.eq('low item and low tank raise alerts', (select count(*) from public.current_alerts(public.farm_today()) where message like 'Multiamino is low%' or message like 'Test tank is low%'), 2::bigint);
select pg_temp.eq('8 of 848 birds raises a mortality alert', (select count(*) from public.current_alerts(public.farm_today()) where message like 'B2: 8 deaths%'), 1::bigint);
select pg_temp.eq('summary for 29/11 matches the egg book', (select (s->>'eggs') || ' eggs, ' || (s->>'broken') || ' broken, ' || ((s->>'stock_end')::int / 30) || ' crates left' from public.period_summary('2026-11-29','2026-11-29') s), '16152 eggs, 207 broken, 497 crates left'); -- 16,151 plus the 377 -> 378 recount above
select pg_temp.eq('summary for the A5 weeks counts 121 deaths', (select (s->>'deaths')::int from public.period_summary('2026-07-30','2026-08-23') s), 121);
select pg_temp.eq('summary credits each person', (select count(*) from jsonb_array_elements(public.period_summary(public.farm_today(), public.farm_today())->'staff') x where x->>'who' in ('t.admin','t.staff','t.staff2','t.money')), 4::bigint);
-- 5. Signing in (SRS 1.2: FR-USR-10, 11, 13, 14 and FR-ACT-07)
select pg_temp.login('00000000-0000-0000-0000-0000000000a1', 'aal1');
select pg_temp.eq('admin without the phone code sees no farm data', (select count(*) from public.egg_collections), 0::bigint);
select pg_temp.eq('admin without a code is sent to set one up', public.session_state(), 'setup-code');
reset role;
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
  values (gen_random_uuid(), '00000000-0000-0000-0000-0000000000a1', 'test a1', 'totp', 'verified', now(), now());
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000000a1', 'aal1');
select pg_temp.eq('admin with a code is asked to type it', public.session_state(), 'code');
select pg_temp.eq('right password without the code still sees nothing', (select count(*) from public.egg_collections), 0::bigint);
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select pg_temp.eq('with the code the admin sees the books', (select count(*) > 0 from public.egg_collections), true);
select pg_temp.eq('and nothing more is asked', public.session_state(), 'ok');

select pg_temp.login('00000000-0000-0000-0000-0000000000a2', 'aal1');
select pg_temp.eq('staff without a code sign in with the password alone', (select count(*) > 0 from public.egg_collections), true);
reset role;
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
  values (gen_random_uuid(), '00000000-0000-0000-0000-0000000000a3', 'test a3', 'totp', 'verified', now(), now());
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000000a3', 'aal1');
select pg_temp.eq('staff who turned the code on must type it', (select count(*) from public.egg_collections), 0::bigint);
reset role;
delete from auth.mfa_factors where user_id = '00000000-0000-0000-0000-0000000000a3';
update public.profiles set must_change_password = true where username = 't.staff2';
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select pg_temp.eq('a new password comes before any screen', public.session_state(), 'new-password');
select pg_temp.eq('and before any data', (select count(*) from public.egg_collections), 0::bigint);
reset role;
update public.profiles set must_change_password = false where username = 't.staff2';
insert into public.session_use (session_id, user_id) values ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a2')
  on conflict (session_id) do update set last_used_at = now() - interval '66 minutes';
update public.session_use set last_used_at = now() - interval '66 minutes' where session_id = '00000000-0000-0000-0000-0000000000a2';
set local role authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select pg_temp.eq('a device left unused for an hour sees nothing', (select count(*) from public.egg_collections), 0::bigint);
select pg_temp.eq('and is signed out', public.session_state(), 'idle');
select pg_temp.eq('a new sign-in on it works again', public.session_state(true), 'ok');
select pg_temp.fails('nobody signed in can count wrong passwords', $q$select public.login_failed('t.admin', 'x')$q$, 'permission denied');
reset role;
do $$ declare t timestamptz; begin
  for i in 1..4 loop t := public.login_failed('T.Staff', 'Test tablet'); end loop;
  perform pg_temp.eq('4 wrong passwords in a row do not lock', t, null::timestamptz);
  perform public.log_sign_in('00000000-0000-0000-0000-0000000000a2', 'signed in', 'Test tablet');
  for i in 1..4 loop t := public.login_failed('t.staff', 'Test tablet'); end loop;
  perform pg_temp.eq('a right password starts the count again', t, null::timestamptz);
  t := public.login_failed('t.staff', 'Test tablet');
  perform pg_temp.eq('the 5th wrong password locks the login for 15 minutes', t, now() + interval '15 minutes');
  perform pg_temp.eq('the lock holds', public.login_locked('t.staff'), now() + interval '15 minutes');
  update public.login_locks set locked_until = now() - interval '1 second' where username = 't.staff';
  perform pg_temp.eq('after 15 minutes it opens', public.login_locked('t.staff'), null::timestamptz);
  perform pg_temp.eq('Who did what lists sign-ins and wrong passwords',
    (select count(*) from public.v_audit where area = 'Sign-ins' and who = 't.staff' and did like 'wrong password%'), 9::bigint);
  perform pg_temp.eq('and the lock', (select count(*) from public.v_audit where area = 'Sign-ins' and did like '%locked for 15 minutes'), 1::bigint);
  perform pg_temp.eq('and the sign-out after 1 hour', (select count(*) from public.v_audit where did = 'signed out after 1 hour'), 1::bigint);
end $$;
set local role authenticated;

-- 6. Cancel with a reason (FR-USR-16, AT-24)
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
create temp table ce as select id, good_eggs, (select collected from public.egg_day(public.farm_today())) before
  from public.v_collections where collect_date = public.farm_today() and recorded_by = '00000000-0000-0000-0000-0000000000a2' limit 1;
select pg_temp.fails('a cancel needs a reason', $q$select public.cancel_record('egg_collections', (select id from ce), '  ')$q$, 'reason');
select public.cancel_record('egg_collections', (select id from ce), 'Typed in the wrong room');
select pg_temp.eq('a cancelled egg count leaves the totals', (select collected from public.egg_day(public.farm_today())), (select before - good_eggs from ce));
select pg_temp.eq('it is kept with the reason', (select reason from public.cancelled_records where table_name = 'egg_collections' and record_id = (select id from ce)), 'Typed in the wrong room');
select pg_temp.fails('it cannot be cancelled twice', $q$select public.cancel_record('egg_collections', (select id from ce), 'again')$q$, 'not found');
insert into public.egg_collections (room_id, collect_date, slot_id, eggs) select r.id, public.farm_today(), s.id, 205 from public.rooms r, public.collection_slots s where r.code='B2' and s.label='10 am';
select pg_temp.eq('the right figure can then be entered', (select eggs from public.egg_collections e join public.rooms r on r.id = e.room_id where r.code = 'B2' and e.collect_date = public.farm_today()), 205);
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select pg_temp.fails('staff cannot cancel someone else''s entry', $q$select public.cancel_record('daily_bird_records', (select id from public.daily_bird_records where record_date = public.farm_today() and recorded_by = '00000000-0000-0000-0000-0000000000a2' limit 1), 'x')$q$, 'own entries');
select pg_temp.fails('staff cannot cancel an old record', $q$select public.cancel_record('egg_collections', (select id from public.egg_collections where collect_date = '2026-11-29' limit 1), 'x')$q$, 'own entries');
select pg_temp.fails('sales keep their own cancel', $q$select public.cancel_record('sales', 1, 'x')$q$, 'own cancel');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
create temp table cb as select d.id, d.flock_id from public.daily_bird_records d where d.record_date = public.farm_today() and d.recorded_by = '00000000-0000-0000-0000-0000000000a2' limit 1;
select public.cancel_record('daily_bird_records', (select id from cb), 'Counted twice');
select pg_temp.eq('the admin can cancel anyone''s, and the deaths no longer count',
  public.birds_at((select flock_id from cb), public.farm_today()) - public.birds_at((select flock_id from cb), public.farm_today() + 1), 0);
select pg_temp.eq('Who did what shows the cancel and the reason',
  (select did || ': ' || reason || ', ' || record from public.v_audit where table_name = 'daily_bird_records' and action = 'cancel'),
  'cancelled: Counted twice, Room B2, ' || to_char(public.farm_today(), 'DD/MM/YYYY'));
insert into public.item_movements (item_id, move_date, direction, quantity) select id, public.farm_today(), 'in', 10 from public.items where name = 'Glucose';
insert into public.item_movements (item_id, move_date, direction, quantity) select id, public.farm_today(), 'out', 8 from public.items where name = 'Glucose';
select pg_temp.fails('a delivery already used cannot be cancelled', $q$select public.cancel_record('item_movements', (select max(id) - 1 from public.item_movements), 'Wrong item')$q$, 'less than 0');

-- 3. Phase 2: the bird count changes with every entry, new rooms, Old records
create temp table fl as select r.code, f.id from public.flocks f join public.rooms r on r.id = f.room_id where f.closed_on is null;
create or replace function pg_temp.now_in(c text) returns int language sql as $$ select public.birds_at((select id from fl where code = c), public.farm_today() + 1) $$;
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
create temp table b0 as select pg_temp.now_in('B4') b4, pg_temp.now_in('B1') b1, pg_temp.now_in('C1') c1;
select pg_temp.fails('staff cannot write bird changes straight into the table', $q$insert into public.bird_changes (flock_id, change_date, kind, birds) values (1, public.farm_today(), 'placed', 5)$q$, 'permission denied');
select public.record_bird_change((select id from fl where code='B4'), 'placed', public.farm_today(), 50, p_note => 'From the hatchery');
select pg_temp.eq('50 new birds placed in B4 count at once', pg_temp.now_in('B4'), (select b4 from b0) + 50);
select pg_temp.fails('cannot sell more birds than the room has', $q$select public.record_bird_change((select id from fl where code='B4'), 'sold', public.farm_today(), 99999)$q$, 'has only');
create temp table sold as select public.record_bird_change((select id from fl where code='B4'), 'sold', public.farm_today(), 20, p_buyer => 'Market buyer', p_amount => 1600) id;
select pg_temp.eq('20 birds sold come off B4', pg_temp.now_in('B4'), (select b4 from b0) + 30);
select pg_temp.eq('the sale keeps the buyer and amount', (select buyer || ' ' || amount from public.bird_changes where id = (select id from sold)), 'Market buyer 1600.00');
select public.move_birds((select id from fl where code='B1'), (select id from fl where code='B4'), public.farm_today(), 100, null);
select pg_temp.eq('a move takes birds off one room and adds them to the other', array[pg_temp.now_in('B1'), pg_temp.now_in('B4')], array[(select b1 from b0) - 100, (select b4 from b0) + 130]);
select pg_temp.fails('a recount needs a reason', $q$select public.record_bird_change((select id from fl where code='C1'), 'recount', public.farm_today(), 900)$q$, 'why');
select public.record_bird_change((select id from fl where code='C1'), 'recount', public.farm_today(), 900, p_reason => 'Counted again after the storm');
select pg_temp.eq('a recount sets the room to the number counted', pg_temp.now_in('C1'), 900);
select pg_temp.eq('the difference is kept', (select difference from public.bird_changes where kind = 'recount'), 900 - (select c1 from b0));
select pg_temp.fails('the same count again is refused', $q$select public.record_bird_change((select id from fl where code='C1'), 'recount', public.farm_today(), 900, p_reason => 'again')$q$, 'already has');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select pg_temp.fails('staff cannot cancel someone else''s bird change', $q$select public.cancel_record('bird_changes', (select id from sold), 'x')$q$, 'own entries');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select public.cancel_record('bird_changes', (select id from sold), 'Sale fell through');
select pg_temp.eq('a cancelled sale puts the birds back', pg_temp.now_in('B4'), (select b4 from b0) + 150);
select pg_temp.fails('add_room is for the admin only', $q$select public.add_room(1, 'Z9', null, 10, 'laying', public.farm_today())$q$, 'Only the admin');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select pg_temp.eq('Who did what names the bird change',
  (select record from public.v_audit where table_name = 'bird_changes' and action = 'insert' and new_values->>'kind' = 'placed'),
  'Room B4: 50 new birds placed, ' || to_char(public.farm_today(), 'DD/MM/YYYY'));
select pg_temp.eq('Who did what keeps the recount reason',
  (select reason from public.v_audit where table_name = 'bird_changes' and new_values->>'kind' = 'recount'), 'Counted again after the storm');
insert into public.blocks (code, name) values ('E', 'Block E');
select public.add_room((select id from public.blocks where code = 'E'), 'e1', 2000, 1500, 'growing', public.farm_today(), 98, 'Isa Brown', 'Hatchery');
select pg_temp.eq('a new room comes with its birds', (select birds from public.room_day(public.farm_today()) where room_code = 'E1'), 1500);
select pg_temp.eq('its block, stage and age are kept', (select b.code || ' ' || f.stage || ' ' || f.age_days_at_placement from public.flocks f join public.rooms r on r.id = f.room_id join public.blocks b on b.id = r.block_id where r.code = 'E1'), 'E growing 98');
select pg_temp.fails('room names cannot repeat', $q$select public.add_room((select id from public.blocks where code = 'E'), 'E1', null, 5, 'laying', public.farm_today())$q$, 'already a room');
select pg_temp.eq('Old records: 29/11 eggs match the day''s egg book', (select eggs from public.day_totals('2026-11-29', '2026-11-29')), (select collected from public.egg_day('2026-11-29')));
select pg_temp.fails('a sale cannot take more money than the amount to pay',
  $q$select public.create_sale(null, 'Walk-in', null, 'sale', null, null, '[{"size_id": 3, "crates": 2, "price": 60}]'::jsonb, 150, 'cash')$q$, 'more than');
select pg_temp.eq('Old records: one row per day', (select count(*) from public.day_totals('2026-11-01', '2026-11-30')), 30::bigint);
-- 4. Vaccination timetable and sudden water drop
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
create temp table b4f as select f.* from public.flocks f join public.rooms r on r.id = f.room_id where r.code = 'B4' and f.closed_on is null;
insert into public.vaccine_plan (name, age_days, route, created_on)
  select 'Test Newcastle', public.farm_today() - date_placed + age_days_at_placement - 1, 'drinking water', '2026-11-01' from b4f;
insert into public.vaccine_plan (name, age_days, created_on)
  select 'Test Gumboro', public.farm_today() - date_placed + age_days_at_placement + 1, '2026-11-01' from b4f;
select pg_temp.eq('a dose due yesterday is late for B4', (select status from public.vaccines_due(public.farm_today()) where room_code = 'B4' and name = 'Test Newcastle'), 'overdue');
select pg_temp.eq('a dose due tomorrow is coming soon', (select status from public.vaccines_due(public.farm_today()) where room_code = 'B4' and name = 'Test Gumboro'), 'soon');
select pg_temp.eq('Needs attention names the late dose', (select severity || ' ' || message from public.current_alerts(public.farm_today()) where alert_key = 'vac:' || (select id from b4f) || ':' || (select id from public.vaccine_plan where name = 'Test Newcastle')),
  'high B4: Test Newcastle was due on ' || to_char(public.farm_today() - 1, 'DD/MM/YYYY'));
select pg_temp.eq('a flock that came in older does not show doses from before', (select count(*) from public.vaccines_due(public.farm_today()) where room_code = 'A5'), 0::bigint);
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select pg_temp.fails('staff cannot change the timetable', $q$insert into public.vaccine_plan (name, age_days) values ('x', 5)$q$, 'row-level security');
create temp table dose as with i as (insert into public.treatments (flock_id, treatment_date, kind, product_name, plan_id)
  select (select id from b4f), public.farm_today(), 'vaccine', 'Test Newcastle', id from public.vaccine_plan where name = 'Test Newcastle' returning id) select id from i;
select pg_temp.eq('staff mark the dose as given', (select status from public.vaccines_due(public.farm_today()) where room_code = 'B4' and name = 'Test Newcastle'), 'given');
select pg_temp.eq('and the warning goes', (select count(*) from public.current_alerts(public.farm_today()) where message like 'B4: Test Newcastle%'), 0::bigint);
select pg_temp.fails('the same dose cannot be given twice', $q$insert into public.treatments (flock_id, treatment_date, kind, product_name, plan_id)
  select (select id from b4f), public.farm_today(), 'vaccine', 'Test Newcastle', id from public.vaccine_plan where name = 'Test Newcastle'$q$, 'treatments_one_dose');
select public.cancel_record('treatments', (select id from dose), 'Wrong room');
select pg_temp.eq('a cancelled dose is due again', (select status from public.vaccines_due(public.farm_today()) where room_code = 'B4' and name = 'Test Newcastle'), 'overdue');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
insert into public.water_tanks (name, capacity_litres) values ('Drop tank', 10000);
insert into public.tank_readings (tank_id, read_at, level_litres, refill_litres)
  select (select id from public.water_tanks where name = 'Drop tank'), ((public.farm_today() - g) + time '08:00') at time zone 'Africa/Accra', 5000,
    case when g = 1 then 500 else 2000 end
  from generate_series(9, 1, -1) g;
select pg_temp.eq('water used yesterday is 500 L against 2,000 L a day', (select round(used) || '/' || round(usual) from public.water_drops(public.farm_today()) where tank = 'Drop tank'), '500/2000');
select pg_temp.eq('Needs attention warns of the water drop', (select count(*) from public.current_alerts(public.farm_today()) where alert_key like 'wdrop:%' and message like 'Drop tank: 500 L used%'), 1::bigint);
update public.settings set water_drop_pct = 80;
select pg_temp.eq('a smaller drop than the setting does not warn', (select count(*) from public.water_drops(public.farm_today())), 0::bigint);
-- 5. Money and accounts (phase 3)
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
create or replace function pg_temp.bal(n text) returns numeric language sql as $$ select balance from public.v_money_accounts where name = n $$;
update public.money_accounts set opening_balance = case kind when 'cash' then 2350 when 'momo' then 500 else 10000 end;
select pg_temp.eq('opening balances are kept', pg_temp.bal('Cash box') >= 2350 and pg_temp.bal('Bank account') = 10000, true);
create temp table m0 as select pg_temp.bal('Cash box') cash, pg_temp.bal('MoMo wallet') momo, pg_temp.bal('Bank account') bank;
-- AT-33: a cash sale and a confirmed MoMo payment
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select public.create_sale(null, 'Walk-in', null, 'sale', null, null, '[{"size_id": 3, "crates": 2, "price": 60}]'::jsonb, 120, 'cash');
create temp table mm as select public.create_sale(null, 'Kofi', null, 'sale', null, null, '[{"size_id": 3, "crates": 1, "price": 60}]'::jsonb, 60, 'momo', 'TX-77') id;
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select pg_temp.eq('cash sale: the cash box goes up by 120', pg_temp.bal('Cash box') - (select cash from m0), 120::numeric);
select pg_temp.eq('MoMo not yet confirmed: the wallet does not move', pg_temp.bal('MoMo wallet') - (select momo from m0), 0::numeric);
select public.confirm_payment((select id from public.payments where sale_id = (select id from mm)), true);
select pg_temp.eq('confirmed MoMo: the wallet goes up by 60', pg_temp.bal('MoMo wallet') - (select momo from m0), 60::numeric);
-- AT-32: 20 bags of feed on credit, then part paid from the bank
insert into public.suppliers (name, phone) values ('Agrifeed', '0244000000');
create temp table feed0 as select public.item_balance(id) bags from public.items where name = 'Layer feed';
select public.record_expense(public.farm_today(), 'feed', 5000, null, (select id from public.suppliers where name = 'Agrifeed'), null, '20 bags',
  (select id from public.items where name = 'Layer feed'), 20);
select pg_temp.eq('feed stock goes up by 20', (select public.item_balance(id) from public.items where name = 'Layer feed') - (select bags from feed0), 20::numeric);
select pg_temp.eq('the bag cost is kept on the item', (select cost_price from public.items where name = 'Layer feed'), 250.00);
select pg_temp.eq('the farm owes the supplier 5000', (select owed from public.v_supplier_balances where name = 'Agrifeed'), 5000::numeric);
select public.pay_supplier((select id from public.suppliers where name = 'Agrifeed'), (select id from public.money_accounts where name = 'Bank account'), public.farm_today(), 3000);
select pg_temp.eq('supplier owed less after paying part', (select owed from public.v_supplier_balances where name = 'Agrifeed'), 2000::numeric);
select pg_temp.eq('bank down by the payment', pg_temp.bal('Bank account'), 7000::numeric);
select pg_temp.fails('cannot pay a supplier more than is owed', $q$select public.pay_supplier((select id from public.suppliers where name = 'Agrifeed'), 3, public.farm_today(), 2500)$q$, 'owes this supplier only');
-- FR-EXP-04 and 05
select pg_temp.fails('no payment larger than the account', $q$select public.record_expense(public.farm_today(), 'repairs', 99999, 1, null, 'Mason')$q$, 'Only GH₵');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
create temp table fuel as select public.record_expense(public.farm_today(), 'fuel', 150, (select id from public.money_accounts where name = 'Cash box'), null, 'Taxi', 'Vet visit') id;
select pg_temp.fails('staff cannot pay from the bank', $q$select public.record_expense(public.farm_today(), 'fuel', 10, 3, null, 'x')$q$, 'Only the admin pays from');
select pg_temp.fails('staff cannot pay suppliers', $q$select public.pay_supplier(1, 1, public.farm_today(), 10)$q$, 'Only the admin');
select pg_temp.fails('staff cannot move money', $q$select public.transfer_money(1, 3, public.farm_today(), 10)$q$, 'Only the admin');
select pg_temp.eq('staff see no money accounts or books', (select count(*) from public.v_money_accounts) + (select count(*) from public.v_ledger), 0::bigint);
select pg_temp.eq('staff see their own expense', (select count(*) from public.expenses where id = (select id from fuel)), 1::bigint);
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select pg_temp.eq('the cash expense comes out of the cash box', pg_temp.bal('Cash box') - (select cash from m0), (120 - 150)::numeric);
-- FR-BNK-04, transfer and cancel
create temp table trf as select public.transfer_money(1, 3, public.farm_today(), 1000, 'Day''s cash to the bank') id;
select pg_temp.eq('transfer: cash down, bank up', (pg_temp.bal('Cash box') - (select cash from m0), pg_temp.bal('Bank account'))::text, '(-1030.00,8000.00)');
select public.cancel_money('transfers', (select id from trf), 'Bank was closed');
select pg_temp.eq('a cancelled transfer puts the money back', pg_temp.bal('Bank account'), 7000::numeric);
select pg_temp.eq('and it stays in the day book, marked cancelled', (select bool_and(cancelled) from public.v_ledger where voucher_no = 'TRF-' || (select id from trf)), true);
-- AT-34: statement GH₵ 100 lower
select pg_temp.eq('bank statement 100 lower shows a difference of -100', public.check_account(3, public.farm_today(), 6900), -100::numeric);
-- AT-36 and BR-17: 1,200 - 66 - 200 = 934
insert into public.staff_pay (name, job, monthly_pay) values ('Ama', 'Egg collector', 1200);
select public.record_expense(public.farm_today(), 'advance', 200, 1, p_staff => (select id from public.staff_pay where name = 'Ama'));
select pg_temp.eq('the advance is owed back', (select advance_owed from public.v_staff_pay where name = 'Ama'), 200::numeric);
select public.run_payroll(date_trunc('month', public.farm_today())::date, 3, public.farm_today(),
  jsonb_build_array(jsonb_build_object('staff_id', (select id from public.staff_pay where name = 'Ama'), 'advance', 200)));
select pg_temp.eq('take-home pay 934', (select net from public.pay_lines where name = 'Ama'), 934.00);
select pg_temp.eq('SSNIT owed is worker 66 + farm 156', (select sum(credit - debit) from public.v_ledger where ledger_key = 'duty:ssnit' and not cancelled), 222.00);
select pg_temp.eq('the advance is taken off', (select advance_owed from public.v_staff_pay where name = 'Ama'), 0::numeric);
select pg_temp.fails('the same month cannot be paid twice', $q$select public.run_payroll(date_trunc('month', public.farm_today())::date, 3, public.farm_today(), '[{"staff_id": 1}]')$q$, 'already paid');
-- FR-ACC-01: every entry in the day book balances, and so do the books
select pg_temp.eq('every day book entry balances', (select count(*) from (select voucher_no from public.v_ledger group by 1 having sum(debit) <> sum(credit)) x), 0::bigint);
select pg_temp.eq('cash flow: start + in - out = end', (select bool_and(start_balance + money_in - money_out = end_balance) from public.cash_flow(public.farm_today() - 30, public.farm_today())), true);
select pg_temp.eq('profit and loss: today''s egg sales match the sales (and are not 0)', (select amount from public.profit_loss(public.farm_today(), public.farm_today()) where ledger = 'Egg sales'),
  (select nullif(sum(total_amount), 0) from public.sales where released_on = public.farm_today() and purpose in ('sale','loan')));
select pg_temp.eq('profit and loss: the taxi fare is spending', (select amount from public.profit_loss(public.farm_today(), public.farm_today()) where ledger = 'Fuel and transport'), 150::numeric);
select pg_temp.eq('profit and loss: wages and the farm''s SSNIT', (select string_agg(ledger || ' ' || amount, ', ' order by ledger) from public.profit_loss(public.farm_today(), public.farm_today()) where ledger in ('Wages', 'SSNIT (farm share)')),
  'SSNIT (farm share) 156.00, Wages 1200.00');
select pg_temp.eq('balance sheet: the supplier is owed 2000', (select amount from public.balance_sheet(public.farm_today()) where side = 'owes' and ledger = 'Suppliers'), 2000::numeric);
select pg_temp.eq('balance sheet: feed in store at cost', (select amount from public.balance_sheet(public.farm_today()) where ledger = 'Stock in store') >= 5000, true);
select pg_temp.eq('balance sheet: owner''s share = has - owes',
  (select sum(case side when 'has' then amount when 'owes' then -amount else -amount end) from public.balance_sheet(public.farm_today())), 0::numeric);
create temp table used0 as select coalesce((public.farm_costs(public.farm_today(), public.farm_today())->>'used_total')::numeric, 0) v;
insert into public.item_movements (item_id, move_date, direction, quantity, particulars)
  select id, public.farm_today(), 'out', 2, 'To Block A' from public.items where name = 'Layer feed';
select pg_temp.eq('farm costs: 2 bags of feed used count at 250 each', (public.farm_costs(public.farm_today(), public.farm_today())->>'used_total')::numeric - (select v from used0), 500::numeric);
select pg_temp.eq('and they become feed spending in profit and loss', (select amount from public.profit_loss(public.farm_today(), public.farm_today()) where ledger = 'Feed') >= 500, true);
-- FR-TAX: off at the start, then on at 10%
select pg_temp.eq('tax is off at the start', (select vat_on from public.settings), false);
update public.settings set vat_on = true, vat_rate = 10, tin = 'P0012345678';
create temp table tx as select public.create_sale(null, 'Taxed', null, 'sale', null, null, '[{"size_id": 3, "crates": 2, "price": 50}]'::jsonb, 110, 'cash') id;
select pg_temp.eq('tax is added to the amount to pay', (select total_amount::text || ' ' || tax_amount from public.sales where id = (select id from tx)), '110.00 10.00');
select pg_temp.eq('monthly tax report', (public.tax_report(public.farm_today(), public.farm_today())->>'tax_charged')::numeric, 10.00);
select pg_temp.eq('day book entries still balance with tax', (select count(*) from (select voucher_no from public.v_ledger group by 1 having sum(debit) <> sum(credit)) x), 0::bigint);
update public.settings set vat_on = false;
select public.close_day(public.farm_today(), public.eggs_in_stock()::int, null);
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select pg_temp.fails('closed day is locked for workers', $q$insert into public.egg_collections (room_id, collect_date, slot_id, eggs) select r.id, public.farm_today(), 4, 5 from public.rooms r where code='B1'$q$, 'closed');
reset role;
do $$ begin raise notice 'ALL CHECKS PASSED'; end $$;
rollback;
