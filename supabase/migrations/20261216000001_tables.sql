-- Terravi Farms Management System: tables
-- Each section names the paper book or client discussion it comes from.

-- Two jobs: the main admin (the manager) sees and controls everything; staff do the daily work.
create type public.user_role      as enum ('admin','staff');
create type public.room_status    as enum ('occupied','empty','cleaning');
create type public.flock_stage    as enum ('brooding','growing','laying');
create type public.treatment_kind as enum ('medication','vaccine','vitamin','plain_water');
create type public.sale_purpose   as enum ('sale','loan','gift','farm_expense');
create type public.sale_status    as enum ('awaiting_payment','released','void');
create type public.pay_method     as enum ('cash','momo','bank','cheque');
create type public.pay_status     as enum ('reported','confirmed','rejected');
create type public.adjust_reason  as enum ('opening','bought_in','damaged','own_use','count_correction');
create type public.item_category  as enum ('feed','medicine','vaccine','vitamin','packaging','other');
create type public.move_direction as enum ('in','out','adjust');

-- ---------------------------------------------------------------- people
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  username text unique,
  phone text,
  role public.user_role not null default 'staff',
  can_confirm_payments boolean not null default false,   -- the person who receives the MoMo / cash
  active boolean not null default false,
  must_change_password boolean not null default false,  -- set when the admin creates or resets a login
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- settings (one row)
create table public.settings (
  id boolean primary key default true check (id),
  farm_name text not null default 'Terravi Farms',
  bird_capacity int not null default 100000 check (bird_capacity > 0),
  crate_size int not null default 30 check (crate_size > 0),
  -- false = "No. of eggs" in the book is good eggs only and broken eggs are extra.
  -- true  = "No. of eggs" already includes the broken ones. Confirm with the farm (SRS Q2).
  broken_in_total boolean not null default false,
  bonus_pct numeric(5,2) not null default 1.00,          -- the "plus" crates on big sales (SRS Q3)
  bonus_min_crates int not null default 100,
  mortality_alert_pct numeric(5,2) not null default 0.50,
  production_drop_points numeric(5,2) not null default 10,
  late_entry_days int not null default 2,
  unpaid_alert_days int not null default 7,
  water_litres_per_1000 numeric(8,1) not null default 250, -- planning figure only
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- farm layout
create table public.blocks (
  id int generated always as identity primary key,
  code text not null unique,
  name text
);
create table public.rooms (
  id int generated always as identity primary key,
  block_id int not null references public.blocks (id),
  code text not null unique,
  capacity int check (capacity > 0),
  status public.room_status not null default 'empty',
  sort int not null default 0
);
-- Optional: limit a collector or supervisor to some blocks. No rows = all blocks.
create table public.user_blocks (
  user_id uuid references public.profiles (id) on delete cascade,
  block_id int references public.blocks (id) on delete cascade,
  primary key (user_id, block_id)
);
create table public.flocks (
  id int generated always as identity primary key,
  batch_code text not null,
  room_id int not null references public.rooms (id),
  breed text,
  source text,
  date_placed date not null,
  age_days_at_placement int not null default 0 check (age_days_at_placement >= 0),
  stage public.flock_stage not null default 'laying',
  count_date date not null,                 -- the day starting_birds was counted
  starting_birds int not null check (starting_birds >= 0),
  closed_on date,
  note text
);
create unique index one_open_flock_per_room on public.flocks (room_id) where closed_on is null;

-- ---------------------------------------------------------------- "Daily Records for Layers" sheet
create table public.daily_bird_records (
  id bigint generated always as identity primary key,
  flock_id int not null references public.flocks (id),
  record_date date not null,
  mortality int not null default 0 check (mortality >= 0),
  mortality_cause text,
  culls int not null default 0 check (culls >= 0),
  birds_sold int not null default 0 check (birds_sold >= 0),
  birds_in int not null default 0 check (birds_in >= 0),
  birds_out int not null default 0 check (birds_out >= 0),
  count_correction int not null default 0,
  feed_kg numeric(10,2) check (feed_kg >= 0),
  note text,
  change_reason text,
  recorded_by uuid references public.profiles (id),
  updated_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (flock_id, record_date)
);

-- ---------------------------------------------------------------- supplies (the yellow stock cards)
create table public.items (
  id int generated always as identity primary key,
  name text not null unique,
  category public.item_category not null,
  unit text not null default 'unit',
  cost_price numeric(12,2),
  selling_price numeric(12,2),
  min_level numeric(12,2) not null default 0,
  egg_withdrawal_days int not null default 0 check (egg_withdrawal_days >= 0),
  active boolean not null default true
);
create table public.item_movements (
  id bigint generated always as identity primary key,
  item_id int not null references public.items (id),
  move_date date not null,
  direction public.move_direction not null,
  quantity numeric(12,2) not null check (quantity <> 0),
  particulars text,
  room_id int references public.rooms (id),
  supplier text,
  unit_cost numeric(12,2),
  batch_no text,
  expiry_date date,
  remarks text,
  recorded_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  check (direction = 'adjust' or quantity > 0),
  check (direction <> 'adjust' or coalesce(remarks,'') <> '')
);
create index on public.item_movements (item_id, move_date);

create table public.treatments (
  id bigint generated always as identity primary key,
  flock_id int not null references public.flocks (id),
  treatment_date date not null,
  kind public.treatment_kind not null,
  item_id int references public.items (id),
  product_name text not null,
  dose text,
  route text,
  note text,
  eggs_safe_from date,                       -- filled from items.egg_withdrawal_days
  recorded_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index on public.treatments (flock_id, treatment_date);

-- ---------------------------------------------------------------- egg collection book
create table public.collection_slots (
  id int generated always as identity primary key,
  label text not null unique,
  slot_time time not null,
  active boolean not null default true
);
create table public.egg_collections (
  id bigint generated always as identity primary key,
  room_id int not null references public.rooms (id),
  flock_id int references public.flocks (id),  -- filled by trigger
  collect_date date not null,
  slot_id int not null references public.collection_slots (id),
  eggs int not null check (eggs >= 0),
  broken int not null default 0 check (broken >= 0),
  note text,
  change_reason text,
  recorded_by uuid references public.profiles (id),
  updated_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (room_id, collect_date, slot_id)
);
create index on public.egg_collections (collect_date);

-- ---------------------------------------------------------------- egg sizes and prices (site discussion)
create table public.egg_sizes (
  id int generated always as identity primary key,
  name text not null unique,
  sort int not null default 0,
  active boolean not null default true
);
create table public.egg_prices (
  id int generated always as identity primary key,
  size_id int not null references public.egg_sizes (id),
  low_price numeric(10,2) not null check (low_price > 0),
  high_price numeric(10,2) not null check (high_price >= low_price),
  effective_from date not null,
  unique (size_id, effective_from)
);
create table public.egg_gradings (           -- moves eggs from "unsorted" to a size
  id bigint generated always as identity primary key,
  graded_on date not null,
  size_id int not null references public.egg_sizes (id),
  eggs int not null check (eggs > 0),
  note text,
  recorded_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create table public.egg_adjustments (
  id bigint generated always as identity primary key,
  adjust_date date not null,
  size_id int references public.egg_sizes (id),
  eggs int not null check (eggs <> 0),
  reason public.adjust_reason not null,
  note text not null,
  recorded_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- sales ledger
create table public.customers (
  id int generated always as identity primary key,
  name text not null,
  phone text,
  type text not null default 'retailer' check (type in ('wholesaler','distributor','retailer','household','staff')),
  credit_allowed boolean not null default false,
  credit_limit numeric(12,2),
  opening_balance numeric(12,2) not null default 0,
  note text,
  active boolean not null default true,
  created_by uuid references public.profiles (id),
  updated_by uuid references public.profiles (id)
);
create table public.sales (
  id bigint generated always as identity primary key,
  sale_date date not null,
  customer_id int references public.customers (id),
  buyer_name text,                           -- walk-in: "Man", "Lady", "Brother"
  collected_by text,                         -- driver or person who came for the eggs
  purpose public.sale_purpose not null default 'sale',
  purpose_note text,                         -- e.g. "grinding maize", "engine oil"
  status public.sale_status not null default 'awaiting_payment',
  total_amount numeric(12,2),                -- null = a price is still missing
  released_on date,                          -- eggs leave stock on this date
  released_by uuid references public.profiles (id),
  override_reason text,
  void_reason text,
  note text,
  recorded_by uuid references public.profiles (id),
  updated_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (customer_id is not null or coalesce(buyer_name,'') <> ''),
  check ((status = 'released') = (released_on is not null))
);
create index on public.sales (sale_date);
create index on public.sales (released_on);
create index on public.sales (customer_id);
create table public.sale_items (
  id bigint generated always as identity primary key,
  sale_id bigint not null references public.sales (id) on delete cascade,
  size_id int references public.egg_sizes (id),  -- null = unsorted
  crates int not null default 0 check (crates >= 0),
  loose_eggs int not null default 0 check (loose_eggs >= 0),
  bonus_crates int not null default 0 check (bonus_crates >= 0),
  price_per_crate numeric(10,2) check (price_per_crate >= 0),
  line_total numeric(12,2),
  eggs_out int not null default 0,               -- includes bonus crates
  check (crates + loose_eggs + bonus_crates > 0)
);
create index on public.sale_items (sale_id);
create table public.payments (
  id bigint generated always as identity primary key,
  customer_id int references public.customers (id),
  sale_id bigint references public.sales (id),
  amount numeric(12,2) not null check (amount > 0),
  method public.pay_method not null,
  reference text,
  paid_on date not null,
  status public.pay_status not null default 'reported',
  reported_by uuid references public.profiles (id),
  confirmed_by uuid references public.profiles (id),
  confirmed_at timestamptz,
  reject_reason text,
  created_at timestamptz not null default now(),
  check (customer_id is not null or sale_id is not null),
  check (method = 'cash' or coalesce(reference,'') <> '')
);
create index on public.payments (sale_id);
create index on public.payments (customer_id);
-- The same MoMo or bank transaction ID can never be used twice.
create unique index one_use_per_reference on public.payments (method, upper(trim(reference)))
  where method <> 'cash' and status <> 'rejected';

-- ---------------------------------------------------------------- water
create table public.water_tanks (
  id int generated always as identity primary key,
  name text not null unique,
  capacity_litres int not null check (capacity_litres > 0),
  low_pct int not null default 25 check (low_pct between 1 and 99),
  serves text,
  active boolean not null default true
);
create table public.tank_readings (
  id bigint generated always as identity primary key,
  tank_id int not null references public.water_tanks (id),
  read_at timestamptz not null default now(),
  level_litres int not null check (level_litres >= 0),
  refill_litres int not null default 0 check (refill_litres >= 0), -- added since the last reading
  note text,
  recorded_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (tank_id, read_at)
);

-- ---------------------------------------------------------------- day close, alerts, audit
create table public.day_closings (
  close_date date primary key,
  system_eggs int not null,
  counted_eggs int not null,
  difference int generated always as (counted_eggs - system_eggs) stored,
  note text,
  closed_by uuid references public.profiles (id),
  closed_at timestamptz not null default now()
);
create table public.alert_acks (
  alert_key text primary key,
  acked_by uuid references public.profiles (id),
  acked_at timestamptz not null default now()
);
create table public.audit_log (
  id bigint generated always as identity primary key,
  table_name text not null,
  record_id text,
  action text not null,
  old_values jsonb,
  new_values jsonb,
  changed_by uuid,
  changed_at timestamptz not null default now()
);
create index on public.audit_log (changed_at desc);
