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
create or replace function pg_temp.login(u uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', json_build_object('sub',u,'role','authenticated')::text, true);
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
select public.close_day(public.farm_today(), public.eggs_in_stock()::int, null);
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select pg_temp.fails('closed day is locked for workers', $q$insert into public.egg_collections (room_id, collect_date, slot_id, eggs) select r.id, public.farm_today(), 4, 5 from public.rooms r where code='B1'$q$, 'closed');
reset role;
do $$ begin raise notice 'ALL CHECKS PASSED'; end $$;
rollback;
