-- Terravi Farms starting data. Run once, after the migrations.
-- Source: egg collection book pages of 29/11/26, the A5 sheet, and the site discussion.
insert into public.settings (id) values (true) on conflict do nothing;
insert into public.blocks (code, name) values ('A','Block A'),('B','Block B'),('C','Block C'),('D','Block D');

-- Rooms seen in the books. A4 and B5-B7 never appear in the photos: add them in Settings if they exist.
insert into public.rooms (block_id, code, status, sort)
select b.id, b.code || n, 'occupied', n from public.blocks b
cross join lateral unnest(case b.code when 'A' then array[1,2,3,5] when 'B' then array[1,2,3,4,8,9,10]
  when 'C' then array[1,2,3,4,5,6,7,8,9,10] else array[1,2,3,4,5,6,7,8] end) n;

insert into public.collection_slots (label, slot_time) values ('8 am','08:00'),('10 am','10:00'),('1 pm','13:00'),('4 pm','16:00');

-- Bird counts written above each room on 29/11/26. Before go-live, replace with a fresh count.
insert into public.flocks (batch_code, room_id, date_placed, stage, count_date, starting_birds, note)
select 'TO CONFIRM', r.id, '2026-11-29', 'laying', '2026-11-29', v.birds, 'Count from the egg book. Batch, breed and placement date to be confirmed.'
from (values ('A1',908),('A2',842),('A3',898),('B1',904),('B2',848),('B3',871),('B4',920),('B8',965),('B9',970),('B10',958),
  ('C1',911),('C2',986),('C3',1071),('C4',1016),('C5',970),('C6',867),('C7',960),('C8',646),('C9',842),('C10',876),
  ('D1',907),('D2',983),('D3',1072),('D4',1020),('D5',969),('D6',974),('D7',969),('D8',1017)) v(code, birds)
join public.rooms r on r.code = v.code;
insert into public.flocks (batch_code, room_id, date_placed, stage, count_date, starting_birds, note)
select '17A', id, '2026-07-30', 'growing', '2026-07-30', 1404, 'From the Daily Records for Layers sheet, cage A5.' from public.rooms where code = 'A5';

-- Egg sizes and the two prices per crate mentioned on site. Large only had one figure (SRS Q4).
insert into public.egg_sizes (name, sort) values ('Pullet',1),('Small',2),('Medium',3),('Big',4),('Large',5);
insert into public.egg_prices (size_id, low_price, high_price, effective_from)
select z.id, v.lo, v.hi, '2026-11-01' from (values ('Pullet',35,40),('Small',40,45),('Medium',45,50),('Big',50,55),('Large',55,55)) v(n,lo,hi)
join public.egg_sizes z on z.name = v.n;

-- Products readable in the books. Min levels and egg withdrawal days must be set with the vet or the label.
insert into public.items (name, category, unit, min_level) values
 ('Multiamino','vitamin','unit',5),('Glucose','vitamin','unit',0),('Penstrepvit','medicine','unit',0),
 ('Gumboro vaccine','vaccine','dose',0),('HB1 vaccine','vaccine','dose',0),('Dufaprol','medicine','unit',0),
 ('Layer feed','feed','bag',0),('Maize','feed','bag',0),('Empty egg crates','packaging','crate',0);
