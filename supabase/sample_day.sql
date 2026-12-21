-- OPTIONAL: replays real pages from the farm's books so you can see a full day and check the maths.
-- Run on a test project only. Expected result for 29/11/2026: closing stock 497 crates + 10 eggs.

-- "CRATES LEFT 477 plus 29 eggs" at the end of 28/11/26
insert into public.egg_adjustments (adjust_date, eggs, reason, note) values ('2026-11-28', 477*30+29, 'opening', 'Crates left in the egg book, 28/11/26');

insert into public.egg_collections (room_id, collect_date, slot_id, eggs, broken)
select r.id, '2026-11-29', s.id, v.e[s.n], v.b[s.n]
from (values
 ('A1',array[377,123,134,78],array[1,0,0,0]),('A2',array[265,186,120,49],array[0,0,0,0]),('A3',array[233,209,124,32],array[1,0,0,0]),
 ('B1',array[257,107,118,72],array[9,1,0,0]),('B2',array[195,83,97,66],array[7,0,0,0]),('B3',array[177,90,122,115],array[9,2,0,0]),
 ('B4',array[261,101,83,28],array[12,0,2,0]),('B8',array[106,198,142,43],array[0,0,1,0]),('B9',array[150,213,157,7],array[0,3,0,0]),
 ('B10',array[90,155,177,7],array[0,0,1,0]),('C1',array[214,191,88,41],array[3,4,2,0]),('C2',array[287,195,107,64],array[7,1,0,0]),
 ('C3',array[265,160,128,14],array[6,6,2,0]),('C4',array[225,199,135,34],array[10,0,0,0]),('C5',array[247,200,107,40],array[2,1,0,0]),
 ('C6',array[210,237,120,33],array[2,4,0,1]),('C7',array[210,182,113,22],array[3,1,0,0]),('C8',array[150,193,171,20],array[0,0,3,0]),
 ('C9',array[290,106,119,60],array[2,2,1,0]),('C10',array[191,219,141,30],array[2,7,7,0]),('D1',array[185,210,201,59],array[4,4,4,0]),
 ('D2',array[200,117,220,90],array[0,0,2,0]),('D3',array[216,146,250,68],array[6,0,3,0]),('D4',array[173,99,238,47],array[8,4,3,0]),
 ('D5',array[296,132,220,71],array[0,5,2,1]),('D6',array[287,104,246,115],array[7,2,0,4]),('D7',array[172,116,146,30],array[7,0,7,0]),
 ('D8',array[294,119,115,64],array[4,1,1,0])) v(code,e,b)
join public.rooms r on r.code = v.code
cross join (select id, row_number() over (order by slot_time)::int n from public.collection_slots) s;

-- "CRATES TAKEN 352" and "CRATES TAKEN 167". The egg book gives no buyer or price, so they show as unpriced.
with s as (insert into public.sales (sale_date, buyer_name, status, released_on, note)
  values ('2026-11-29','Not named in egg book (1)','released','2026-11-29','Crates taken'),
         ('2026-11-29','Not named in egg book (2)','released','2026-11-29','Crates taken') returning id, buyer_name)
insert into public.sale_items (sale_id, crates) select id, case when buyer_name like '%(1)' then 352 else 167 end from s;

-- Cage A5, 30/07/26 to 23/08/26, from the paper sheet
insert into public.daily_bird_records (flock_id, record_date, mortality)
select f.id, date '2026-07-30' + (n-1)::int, m from public.flocks f
cross join unnest(array[0,14,41,39,8,1,0,1,0,0,2,1,1,0,1,4,0,4,2,0,0,0,0,2,0]) with ordinality x(m,n) where f.batch_code = '17A';
insert into public.treatments (flock_id, treatment_date, kind, product_name)
select f.id, d::date, k::public.treatment_kind, p from public.flocks f cross join (values
 ('2026-07-30','vitamin','Glucose'),('2026-07-31','vitamin','Glucose'),('2026-08-01','medication','Penstrepvit'),('2026-08-02','medication','Penstrepvit'),
 ('2026-08-03','medication','Penstrepvit'),('2026-08-04','medication','Penstrepvit'),('2026-08-05','medication','Penstrepvit'),('2026-08-06','plain_water','Plain water'),
 ('2026-08-07','vaccine','Gumboro'),('2026-08-08','medication','Dufaprol'),('2026-08-09','medication','Dufaprol'),('2026-08-10','medication','Dufaprol'),
 ('2026-08-11','medication','Penstrepvit'),('2026-08-12','medication','Penstrepvit'),('2026-08-13','plain_water','Plain water'),('2026-08-14','vitamin','Glucose'),
 ('2026-08-15','vaccine','HB1'),('2026-08-19','medication','Penstrepvit'),('2026-08-20','plain_water','Plain water'),('2026-08-21','plain_water','Plain water'),
 ('2026-08-22','vaccine','2nd Gumboro'),('2026-08-23','medication','Penstrepvit')) t(d,k,p) where f.batch_code = '17A';

-- Last line of the Multiamino stock card
insert into public.item_movements (item_id, move_date, direction, quantity, particulars)
select id, '2026-09-19', 'in', 30, 'Forwarded from stock card' from public.items where name = 'Multiamino';
