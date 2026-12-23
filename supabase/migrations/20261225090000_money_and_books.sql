-- Phase 3 (SRS 1.3, sections 5.16 to 5.21): money and accounts like Tally.
-- Expenses and suppliers (FR-EXP), money accounts (FR-BNK), the books (FR-ACC), farm costs (FR-CST),
-- payroll (FR-PRL) and tax (FR-TAX).
--
-- How it works: nobody types a balance or a book entry. Every money record (sale, payment, expense, supplier
-- payment, transfer, pay run, birds sold, stock used) makes its own double-entry lines in ledger_lines below.
-- Balances, the day book, profit and loss, the balance sheet, cash flow and the Tally file all read those lines.

-- ---------------------------------------------------------------- settings
alter table public.settings
  add column books_start date not null default public.farm_today(),   -- opening balances are as at this day
  add column ssnit_worker_pct numeric(5,2) not null default 5.5 check (ssnit_worker_pct between 0 and 50),
  add column ssnit_farm_pct numeric(5,2) not null default 13 check (ssnit_farm_pct between 0 and 50),
  add column payroll_rates_confirmed boolean not null default false,  -- set once the accountant confirms (Q17)
  add column vat_on boolean not null default false,
  add column vat_rate numeric(5,2) not null default 0 check (vat_rate between 0 and 50),
  add column tin text;

-- ---------------------------------------------------------------- money accounts (FR-BNK-01)
create type public.account_kind as enum ('cash', 'momo', 'bank');
create table public.money_accounts (
  id int generated always as identity primary key,
  name text not null unique,
  kind public.account_kind not null,
  opening_balance numeric(12,2) not null default 0,
  number text,                                  -- MoMo number or bank account number
  active boolean not null default true,
  sort int not null default 0
);
insert into public.money_accounts (name, kind, sort) values ('Cash box', 'cash', 1), ('MoMo wallet', 'momo', 2), ('Bank account', 'bank', 3);

-- The account a payment goes into: the first open account of its kind. Cheques go to the bank.
create function public.default_account(p_kind public.account_kind) returns int
language sql stable security definer set search_path = '' as $$
  select id from public.money_accounts where kind = p_kind and active order by sort, id limit 1
$$;

alter table public.payments add column account_id int references public.money_accounts (id);
create function public.fill_payment_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.account_id is null then
    new.account_id := public.default_account(case new.method when 'cash' then 'cash' when 'momo' then 'momo' else 'bank' end::public.account_kind);
  end if;
  return new;
end $$;
create trigger fill_account before insert on public.payments for each row execute function public.fill_payment_account();
update public.payments set account_id = public.default_account(case method when 'cash' then 'cash' when 'momo' then 'momo' else 'bank' end::public.account_kind);

-- Birds sold for money go into the cash box (FR-BRD-10).
alter table public.bird_changes add column account_id int references public.money_accounts (id);
create function public.fill_bird_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'sold' and coalesce(new.amount, 0) > 0 and new.account_id is null then new.account_id := public.default_account('cash'); end if;
  return new;
end $$;
create trigger fill_account before insert on public.bird_changes for each row execute function public.fill_bird_account();
update public.bird_changes set account_id = public.default_account('cash') where kind = 'sold' and coalesce(amount, 0) > 0;

-- A cancelled sale keeps the day it left the store, so the books can show it as cancelled (FR-ACC-01).
alter table public.sales add column was_released_on date,
  add column tax_rate numeric(5,2) not null default 0,
  add column tax_amount numeric(12,2) not null default 0;
create function public.sale_books() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    -- FR-TAX-02: when tax is on, it is added to the amount to pay of a sale or a loan
    select case when s.vat_on and new.purpose in ('sale','loan') then s.vat_rate else 0 end into new.tax_rate from public.settings s;
    return new;
  end if;
  if old.released_on is not null and new.released_on is null then new.was_released_on := old.released_on; end if;
  return new;
end $$;
create trigger books_insert before insert on public.sales for each row execute function public.sale_books();
create trigger books_update before update on public.sales for each row execute function public.sale_books();
-- Every function that sets the amount sets it from the lines, before tax. Tax is added here, once.
create function public.sale_tax() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.total_amount is null or new.tax_rate = 0 then new.tax_amount := 0; return new; end if;
  new.tax_amount := round(new.total_amount * new.tax_rate / 100, 2);
  new.total_amount := new.total_amount + new.tax_amount;
  return new;
end $$;
create trigger tax before update of total_amount on public.sales for each row execute function public.sale_tax();

-- ---------------------------------------------------------------- suppliers and expenses (FR-EXP)
create table public.suppliers (
  id int generated always as identity primary key,
  name text not null unique,
  phone text,
  supplies text,                                 -- what they sell, e.g. "Layer feed"
  opening_owed numeric(12,2) not null default 0,  -- what the farm owed them on the books start day
  active boolean not null default true,
  created_by uuid references public.profiles (id)
);
create type public.expense_category as enum ('feed', 'medicine', 'wages', 'fuel', 'repairs', 'utilities', 'packaging',
  'birds', 'other', 'advance', 'ssnit', 'paye', 'vat');
create function public.expense_label(c public.expense_category) returns text
language sql immutable set search_path = '' as $$
  select case c when 'feed' then 'Feed' when 'medicine' then 'Medicine and vaccines' when 'wages' then 'Wages'
    when 'fuel' then 'Fuel and transport' when 'repairs' then 'Repairs' when 'utilities' then 'Electricity and water'
    when 'packaging' then 'Packaging' when 'birds' then 'Birds bought' when 'other' then 'Other spending'
    when 'advance' then 'Staff advances' when 'ssnit' then 'SSNIT paid' when 'paye' then 'PAYE paid' else 'VAT paid to GRA' end
$$;

-- ---------------------------------------------------------------- payroll (FR-PRL)
create table public.staff_pay (
  id int generated always as identity primary key,
  name text not null,
  job text,
  monthly_pay numeric(12,2) not null check (monthly_pay >= 0),
  pays_ssnit boolean not null default true,
  ssnit_number text,
  profile_id uuid references public.profiles (id),
  active boolean not null default true
);

create table public.expenses (
  id bigint generated always as identity primary key,
  expense_date date not null,
  category public.expense_category not null,
  amount numeric(12,2) not null check (amount > 0),
  account_id int references public.money_accounts (id),   -- null: not paid yet, the farm owes the supplier
  supplier_id int references public.suppliers (id),
  payee text,                                              -- who was paid, when not a saved supplier
  details text,
  item_id int references public.items (id),                -- FR-EXP-02: goes onto this stock card
  quantity numeric(12,2) check (quantity > 0),
  staff_id int references public.staff_pay (id),           -- an advance: to whom
  recorded_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles (id),
  cancel_reason text,
  check (account_id is not null or supplier_id is not null),
  check ((item_id is null) = (quantity is null)),
  check (category <> 'advance' or staff_id is not null)
);
create index on public.expenses (expense_date);
alter table public.item_movements add column expense_id bigint references public.expenses (id);

create table public.supplier_payments (
  id bigint generated always as identity primary key,
  supplier_id int not null references public.suppliers (id),
  pay_date date not null,
  account_id int not null references public.money_accounts (id),
  amount numeric(12,2) not null check (amount > 0),
  note text,
  recorded_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  cancelled_at timestamptz, cancelled_by uuid references public.profiles (id), cancel_reason text
);
create table public.transfers (
  id bigint generated always as identity primary key,
  transfer_date date not null,
  from_account int not null references public.money_accounts (id),
  to_account int not null references public.money_accounts (id),
  amount numeric(12,2) not null check (amount > 0),
  note text,
  recorded_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  cancelled_at timestamptz, cancelled_by uuid references public.profiles (id), cancel_reason text,
  check (from_account <> to_account)
);
create table public.reconciliations (
  id bigint generated always as identity primary key,
  account_id int not null references public.money_accounts (id),
  check_date date not null,
  statement_balance numeric(12,2) not null,
  system_balance numeric(12,2) not null,
  difference numeric(12,2) generated always as (statement_balance - system_balance) stored,
  note text,
  recorded_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create table public.pay_runs (
  id bigint generated always as identity primary key,
  month date not null check (extract(day from month) = 1),
  paid_on date not null,
  account_id int not null references public.money_accounts (id),
  ssnit_worker_pct numeric(5,2) not null,
  ssnit_farm_pct numeric(5,2) not null,
  recorded_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  cancelled_at timestamptz, cancelled_by uuid references public.profiles (id), cancel_reason text
);
create unique index pay_runs_one_month on public.pay_runs (month) where cancelled_at is null;
create table public.pay_lines (
  id bigint generated always as identity primary key,
  run_id bigint not null references public.pay_runs (id),
  staff_id int not null references public.staff_pay (id),
  name text not null,
  job text,
  gross numeric(12,2) not null,
  ssnit_worker numeric(12,2) not null,
  ssnit_farm numeric(12,2) not null,
  paye numeric(12,2) not null default 0,
  advance numeric(12,2) not null default 0,
  net numeric(12,2) not null,
  check (net = gross - ssnit_worker - paye - advance and net >= 0)
);

-- Buildings, cages and vehicles, losing value in equal parts each year (FR-ACC-03, Q22)
create table public.fixed_assets (
  id int generated always as identity primary key,
  name text not null,
  bought_on date not null,
  cost numeric(12,2) not null check (cost >= 0),
  life_years numeric(5,1) not null check (life_years > 0),
  note text,
  active boolean not null default true
);
create function public.asset_value(a public.fixed_assets, p_date date) returns numeric
language sql immutable set search_path = '' as $$
  select round(greatest(a.cost * (1 - greatest(p_date - a.bought_on, 0) / (365.25 * a.life_years)), 0), 2)
$$;

-- ---------------------------------------------------------------- the books: double-entry lines (FR-ACC-01)
-- Groups: money, debtors, creditors, income, expense, stock, advances, duties, capital.
-- Each line has either a debit or a credit. A cancelled record keeps its lines, marked cancelled, and they are
-- left out of every total.
create view public.ledger_lines as
with s as (select books_start from public.settings),
raw as (
  -- opening balances, as at the books start day
  select 'OPEN-A'||a.id vno, 'Opening' vtype, s.books_start d, 'acc:'||a.id lkey, a.name ledger, 'money' grp,
    a.opening_balance dr, 0::numeric cr, null::text party, 'Opening balance' narration, false cancelled, 'money_accounts' src, a.id::bigint src_id, null::uuid by_user
    from public.money_accounts a, s where a.opening_balance <> 0
  union all select 'OPEN-A'||a.id, 'Opening', s.books_start, 'cap', 'Opening balances', 'capital', 0, a.opening_balance, null, 'Opening balance', false, 'money_accounts', a.id, null
    from public.money_accounts a, s where a.opening_balance <> 0
  union all select 'OPEN-C'||c.id, 'Opening', s.books_start, 'cust:'||c.id, c.name, 'debtors', c.opening_balance, 0, c.name, 'Owed before the system', false, 'customers', c.id, null
    from public.customers c, s where c.opening_balance <> 0
  union all select 'OPEN-C'||c.id, 'Opening', s.books_start, 'cap', 'Opening balances', 'capital', 0, c.opening_balance, c.name, 'Owed before the system', false, 'customers', c.id, null
    from public.customers c, s where c.opening_balance <> 0
  union all select 'OPEN-S'||x.id, 'Opening', s.books_start, 'cap', 'Opening balances', 'capital', x.opening_owed, 0, x.name, 'Owed before the system', false, 'suppliers', x.id, null
    from public.suppliers x, s where x.opening_owed <> 0
  union all select 'OPEN-S'||x.id, 'Opening', s.books_start, 'sup:'||x.id, x.name, 'creditors', 0, x.opening_owed, x.name, 'Owed before the system', false, 'suppliers', x.id, null
    from public.suppliers x, s where x.opening_owed <> 0

  -- egg sales: when the eggs leave the store
  union all select 'SAL-'||v.id, 'Sales', coalesce(v.released_on, v.was_released_on),
    coalesce('cust:'||v.customer_id, 'walkin'), coalesce(c.name, 'Walk-in buyers'), 'debtors', v.total_amount, 0,
    coalesce(c.name, v.buyer_name), 'Eggs to '||coalesce(c.name, v.buyer_name, 'a buyer'), v.status = 'void', 'sales', v.id, v.recorded_by
    from public.sales v left join public.customers c on c.id = v.customer_id
    where coalesce(v.released_on, v.was_released_on) is not null and v.total_amount is not null and v.purpose in ('sale','loan')
  union all select 'SAL-'||v.id, 'Sales', coalesce(v.released_on, v.was_released_on), 'inc:eggs', 'Egg sales', 'income', 0, v.total_amount - v.tax_amount,
    coalesce(c.name, v.buyer_name), 'Eggs to '||coalesce(c.name, v.buyer_name, 'a buyer'), v.status = 'void', 'sales', v.id, v.recorded_by
    from public.sales v left join public.customers c on c.id = v.customer_id
    where coalesce(v.released_on, v.was_released_on) is not null and v.total_amount is not null and v.purpose in ('sale','loan')
  union all select 'SAL-'||v.id, 'Sales', coalesce(v.released_on, v.was_released_on), 'duty:vat', 'VAT owed', 'duties', 0, v.tax_amount,
    coalesce(c.name, v.buyer_name), 'Tax on the sale', v.status = 'void', 'sales', v.id, v.recorded_by
    from public.sales v left join public.customers c on c.id = v.customer_id
    where coalesce(v.released_on, v.was_released_on) is not null and v.tax_amount > 0 and v.purpose in ('sale','loan')

  -- money received: cash at once, MoMo and bank once confirmed (FR-BNK-02)
  union all select 'RCT-'||p.id, 'Receipt', p.paid_on, 'acc:'||p.account_id, a.name, 'money', p.amount, 0,
    coalesce(c.name, y.buyer_name), 'Paid by '||coalesce(c.name, y.buyer_name, 'a buyer')||coalesce(', ID '||p.reference, ''),
    p.status = 'rejected' or y.status = 'void', 'payments', p.id, p.reported_by
    from public.payments p left join public.sales y on y.id = p.sale_id
    left join public.customers c on c.id = coalesce(p.customer_id, y.customer_id) join public.money_accounts a on a.id = p.account_id
    where public.counts_as_paid(p) or p.status = 'rejected'
  union all select 'RCT-'||p.id, 'Receipt', p.paid_on, coalesce('cust:'||coalesce(p.customer_id, y.customer_id), 'walkin'),
    coalesce(c.name, 'Walk-in buyers'), 'debtors', 0, p.amount,
    coalesce(c.name, y.buyer_name), 'Paid by '||coalesce(c.name, y.buyer_name, 'a buyer')||coalesce(', ID '||p.reference, ''),
    p.status = 'rejected' or y.status = 'void', 'payments', p.id, p.reported_by
    from public.payments p left join public.sales y on y.id = p.sale_id
    left join public.customers c on c.id = coalesce(p.customer_id, y.customer_id)
    where (public.counts_as_paid(p) or p.status = 'rejected') and p.account_id is not null

  -- birds sold (and those cancelled, which cancel_record moved to cancelled_records)
  union all select 'BRD-'||b.id, 'Receipt', b.change_date, 'acc:'||b.account_id, a.name, 'money', b.amount, 0, b.buyer,
    b.birds||' birds sold'||coalesce(' to '||b.buyer, ''), b.cancelled, 'bird_changes', b.id, b.recorded_by
    from (select id, change_date, account_id, amount, buyer, birds, recorded_by, false cancelled from public.bird_changes where kind = 'sold' and amount > 0
          union all select (record->>'id')::bigint, (record->>'change_date')::date, (record->>'account_id')::int, (record->>'amount')::numeric,
            record->>'buyer', (record->>'birds')::int, (record->>'recorded_by')::uuid, true
          from public.cancelled_records where table_name = 'bird_changes' and record->>'kind' = 'sold' and (record->>'amount')::numeric > 0
            and record->>'account_id' is not null) b
    join public.money_accounts a on a.id = b.account_id
  union all select 'BRD-'||(r.record->>'id'), 'Receipt', (r.record->>'change_date')::date, 'inc:birds', 'Bird sales', 'income', 0, (r.record->>'amount')::numeric,
    r.record->>'buyer', (r.record->>'birds')||' birds sold', true, 'bird_changes', (r.record->>'id')::bigint, (r.record->>'recorded_by')::uuid
    from public.cancelled_records r where r.table_name = 'bird_changes' and r.record->>'kind' = 'sold' and (r.record->>'amount')::numeric > 0
      and r.record->>'account_id' is not null
  union all select 'BRD-'||b.id, 'Receipt', b.change_date, 'inc:birds', 'Bird sales', 'income', 0, b.amount, b.buyer,
    b.birds||' birds sold'||coalesce(' to '||b.buyer, ''), false, 'bird_changes', b.id, b.recorded_by
    from public.bird_changes b where b.kind = 'sold' and b.amount > 0 and b.account_id is not null

  -- expenses and purchases: paid now (Payment) or owed to the supplier (Purchase)
  union all select 'EXP-'||e.id, case when e.account_id is null then 'Purchase' else 'Payment' end, e.expense_date,
    case when e.item_id is not null then 'stock' when e.category = 'advance' then 'adv' when e.category in ('ssnit','paye','vat') then 'duty:'||e.category else 'exp:'||e.category end,
    case when e.item_id is not null then 'Stock in store' when e.category = 'advance' then 'Staff advances'
         when e.category = 'ssnit' then 'SSNIT owed' when e.category = 'paye' then 'PAYE owed' when e.category = 'vat' then 'VAT owed'
         else public.expense_label(e.category) end,
    case when e.item_id is not null then 'stock' when e.category = 'advance' then 'advances' when e.category in ('ssnit','paye','vat') then 'duties' else 'expense' end,
    e.amount, 0, coalesce(x.name, e.payee, st.name),
    public.expense_label(e.category)||coalesce(' for '||st.name, '')||coalesce(': '||e.details, '')||coalesce(' ('||trim_scale(e.quantity)||' '||i.unit||' '||i.name||')', ''),
    e.cancelled_at is not null, 'expenses', e.id, e.recorded_by
    from public.expenses e left join public.suppliers x on x.id = e.supplier_id left join public.items i on i.id = e.item_id
    left join public.staff_pay st on st.id = e.staff_id
  union all select 'EXP-'||e.id, case when e.account_id is null then 'Purchase' else 'Payment' end, e.expense_date,
    case when e.account_id is null then 'sup:'||e.supplier_id else 'acc:'||e.account_id end,
    case when e.account_id is null then x.name else a.name end,
    case when e.account_id is null then 'creditors' else 'money' end,
    0, e.amount, coalesce(x.name, e.payee, st.name),
    public.expense_label(e.category)||coalesce(' for '||st.name, '')||coalesce(': '||e.details, ''), e.cancelled_at is not null, 'expenses', e.id, e.recorded_by
    from public.expenses e left join public.suppliers x on x.id = e.supplier_id left join public.money_accounts a on a.id = e.account_id
    left join public.staff_pay st on st.id = e.staff_id

  -- supplier payments
  union all select 'SPY-'||p.id, 'Payment', p.pay_date, 'sup:'||p.supplier_id, x.name, 'creditors', p.amount, 0, x.name,
    'Paid to '||x.name||coalesce(': '||p.note, ''), p.cancelled_at is not null, 'supplier_payments', p.id, p.recorded_by
    from public.supplier_payments p join public.suppliers x on x.id = p.supplier_id
  union all select 'SPY-'||p.id, 'Payment', p.pay_date, 'acc:'||p.account_id, a.name, 'money', 0, p.amount, x.name,
    'Paid to '||x.name||coalesce(': '||p.note, ''), p.cancelled_at is not null, 'supplier_payments', p.id, p.recorded_by
    from public.supplier_payments p join public.suppliers x on x.id = p.supplier_id join public.money_accounts a on a.id = p.account_id

  -- money moved between accounts (Contra)
  union all select 'TRF-'||t.id, 'Contra', t.transfer_date, 'acc:'||t.to_account, a.name, 'money', t.amount, 0, null,
    'From '||f.name||' to '||a.name||coalesce(': '||t.note, ''), t.cancelled_at is not null, 'transfers', t.id, t.recorded_by
    from public.transfers t join public.money_accounts a on a.id = t.to_account join public.money_accounts f on f.id = t.from_account
  union all select 'TRF-'||t.id, 'Contra', t.transfer_date, 'acc:'||t.from_account, f.name, 'money', 0, t.amount, null,
    'From '||f.name||' to '||a.name||coalesce(': '||t.note, ''), t.cancelled_at is not null, 'transfers', t.id, t.recorded_by
    from public.transfers t join public.money_accounts a on a.id = t.to_account join public.money_accounts f on f.id = t.from_account

  -- pay runs: wages and the farm's SSNIT are spending; take-home pay leaves the account; SSNIT and PAYE are owed
  union all select 'PAY-'||r.id, 'Payroll', r.paid_on, l.lkey, l.ledger, l.grp, l.dr, l.cr, null,
    'Wages for '||to_char(r.month, 'FMMonth YYYY'), r.cancelled_at is not null, 'pay_runs', r.id, r.recorded_by
    from public.pay_runs r
    join lateral (select sum(gross) g, sum(ssnit_worker) w, sum(ssnit_farm) f, sum(paye) t, sum(advance) a, sum(net) n
                  from public.pay_lines where run_id = r.id) x on true
    join public.money_accounts acc on acc.id = r.account_id
    cross join lateral (values ('exp:wages', 'Wages', 'expense', x.g, 0::numeric), ('exp:ssnit_farm', 'SSNIT (farm share)', 'expense', x.f, 0),
      ('acc:'||r.account_id, acc.name, 'money', 0, x.n), ('duty:ssnit', 'SSNIT owed', 'duties', 0, x.w + x.f),
      ('duty:paye', 'PAYE owed', 'duties', 0, x.t), ('adv', 'Staff advances', 'advances', 0, x.a)) l(lkey, ledger, grp, dr, cr)

  -- stock received that was not bought through an expense (opening stock, gifts)
  union all select 'STK-'||m.id, 'Journal', m.move_date, 'stock', 'Stock in store', 'stock', m.quantity * coalesce(m.unit_cost, i.cost_price, 0), 0, m.supplier,
    'Stock received: '||trim_scale(m.quantity)||' '||i.unit||' '||i.name, false, 'item_movements', m.id, m.recorded_by
    from public.item_movements m join public.items i on i.id = m.item_id where m.direction = 'in' and m.expense_id is null
  union all select 'STK-'||m.id, 'Journal', m.move_date, 'cap', 'Opening balances', 'capital', 0, m.quantity * coalesce(m.unit_cost, i.cost_price, 0), m.supplier,
    'Stock received: '||trim_scale(m.quantity)||' '||i.unit||' '||i.name, false, 'item_movements', m.id, m.recorded_by
    from public.item_movements m join public.items i on i.id = m.item_id where m.direction = 'in' and m.expense_id is null

  -- supplies used, at their cost, one entry a day (BR-16). Count corrections go to "Stock count differences".
  union all select 'USE-'||to_char(u.move_date, 'YYYYMMDD'), 'Journal', u.move_date, u.lkey, u.ledger, 'expense', sum(u.v), 0, null,
    'Supplies used', false, 'item_movements', null, null
    from (select m.move_date, m.quantity * coalesce(m.unit_cost, i.cost_price, 0) * case when m.direction = 'out' then 1 else -1 end v,
            case when m.direction = 'adjust' then 'exp:stockdiff' when i.category = 'feed' then 'exp:feed' when i.category in ('medicine','vaccine','vitamin') then 'exp:medicine'
                 when i.category = 'packaging' then 'exp:packaging' else 'exp:other' end lkey,
            case when m.direction = 'adjust' then 'Stock count differences' when i.category = 'feed' then 'Feed' when i.category in ('medicine','vaccine','vitamin') then 'Medicine and vaccines'
                 when i.category = 'packaging' then 'Packaging' else 'Other spending' end ledger
          from public.item_movements m join public.items i on i.id = m.item_id where m.direction in ('out','adjust')) u
    group by u.move_date, u.lkey, u.ledger
  union all select 'USE-'||to_char(m.move_date, 'YYYYMMDD'), 'Journal', m.move_date, 'stock', 'Stock in store', 'stock', 0,
    sum(m.quantity * coalesce(m.unit_cost, i.cost_price, 0) * case when m.direction = 'out' then 1 else -1 end), null,
    'Supplies used', false, 'item_movements', null, null
    from public.item_movements m join public.items i on i.id = m.item_id where m.direction in ('out','adjust') group by m.move_date
)
select vno as voucher_no, vtype as voucher_type, d as entry_date, lkey as ledger_key, ledger, grp as ledger_group,
  round(greatest(dr, 0) + greatest(-cr, 0), 2) as debit, round(greatest(cr, 0) + greatest(-dr, 0), 2) as credit,
  party, narration, cancelled, src as source_table, src_id as source_id, by_user as recorded_by
from raw where round(dr, 2) <> 0 or round(cr, 2) <> 0;
revoke all on public.ledger_lines from public, anon, authenticated;
grant select on public.ledger_lines to service_role;

-- What the admin reads. Staff get no rows (FR-BNK, FR-ACC: main admin only).
create view public.v_ledger as select * from public.ledger_lines where (select public.has_role('admin'));
grant select on public.v_ledger to authenticated, service_role;

-- BR-15: balance = opening + in - out. Cancelled entries do not count.
create function public.money_balance(p_account int, p_date date default 'infinity') returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(debit - credit), 0) from public.ledger_lines
  where ledger_key = 'acc:'||p_account and not cancelled and entry_date <= p_date
$$;
create view public.v_money_accounts as
  select a.*, coalesce((select sum(l.debit - l.credit) from public.ledger_lines l where l.ledger_key = 'acc:'||a.id and not l.cancelled), 0) as balance
  from public.money_accounts a where (select public.has_role('admin'));
grant select on public.v_money_accounts to authenticated;

create view public.v_supplier_balances as
  select x.*, coalesce((select sum(credit - debit) from public.ledger_lines l where l.ledger_key = 'sup:'||x.id and not l.cancelled), 0) as owed
  from public.suppliers x where (select public.app_role()) is not null;
grant select on public.v_supplier_balances to authenticated;

-- Advances still to be taken off pay, by person
create view public.v_staff_pay as
  select s.*, coalesce((select sum(amount) from public.expenses where staff_id = s.id and category = 'advance' and cancelled_at is null), 0)
    - coalesce((select sum(l.advance) from public.pay_lines l join public.pay_runs r on r.id = l.run_id where l.staff_id = s.id and r.cancelled_at is null), 0) as advance_owed
  from public.staff_pay s where (select public.has_role('admin'));
grant select on public.v_staff_pay to authenticated;

-- ---------------------------------------------------------------- access (FR-EXP-04)
do $$ declare t text; begin
  foreach t in array array['money_accounts','suppliers','expenses','supplier_payments','transfers','reconciliations','staff_pay',
    'pay_runs','pay_lines','fixed_assets'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function public.write_audit()', t);
  end loop; end $$;
grant select on public.money_accounts, public.suppliers, public.expenses, public.supplier_payments, public.transfers,
  public.reconciliations, public.staff_pay, public.pay_runs, public.pay_lines, public.fixed_assets to authenticated;
grant insert, update on public.money_accounts, public.staff_pay, public.fixed_assets to authenticated;
grant insert on public.suppliers to authenticated;
grant update on public.suppliers to authenticated;
-- the admin sees everything; staff see suppliers and their own expenses
-- staff see the cash box by name, to record cash expenses; balances are in v_money_accounts, for the admin only
create policy "read" on public.money_accounts for select to authenticated
  using ((select public.has_role('admin')) or (kind = 'cash' and active and (select public.has_role('staff'))));
create policy "admin adds" on public.money_accounts for insert to authenticated with check ((select public.has_role('admin')));
create policy "admin edits" on public.money_accounts for update to authenticated using ((select public.has_role('admin')));
create policy "staff read" on public.suppliers for select to authenticated using ((select public.app_role()) is not null);
create policy "staff add" on public.suppliers for insert to authenticated with check ((select public.has_role('admin','staff')));
create policy "admin edits" on public.suppliers for update to authenticated using ((select public.has_role('admin')));
create policy "read" on public.expenses for select to authenticated
  using ((select public.has_role('admin')) or recorded_by = (select auth.uid()));
do $$ declare t text; begin
  foreach t in array array['supplier_payments','transfers','reconciliations','pay_runs','pay_lines'] loop
    execute format('create policy "admin reads" on public.%I for select to authenticated using ((select public.has_role(''admin'')))', t);
  end loop;
  foreach t in array array['staff_pay','fixed_assets'] loop
    execute format('create policy "admin reads" on public.%I for select to authenticated using ((select public.has_role(''admin'')))', t);
    execute format('create policy "admin adds" on public.%I for insert to authenticated with check ((select public.has_role(''admin'')))', t);
    execute format('create policy "admin edits" on public.%I for update to authenticated using ((select public.has_role(''admin'')))', t);
  end loop; end $$;

-- ---------------------------------------------------------------- saving money records
create function public.need_money(p_account int, p_amount numeric) returns void
language plpgsql stable security definer set search_path = '' as $$
declare have numeric := public.money_balance(p_account); n text;
begin
  -- FR-EXP-05: no payment larger than the money in the account
  if p_amount > have then
    select name into n from public.money_accounts where id = p_account;
    raise exception 'Only GH₵ % in the %. Move money into it first, or pay from another account.', trim_scale(round(have, 2)), n;
  end if;
end $$;

-- FR-EXP-01, 02, 04
create function public.record_expense(p_date date, p_category public.expense_category, p_amount numeric,
  p_account int default null, p_supplier int default null, p_payee text default null, p_details text default null,
  p_item int default null, p_quantity numeric default null, p_staff int default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare a public.money_accounts; it public.items; v_id bigint; boss boolean := public.has_role('admin');
begin
  if not public.has_role('admin','staff') then raise exception 'You are not allowed to record expenses.'; end if;
  perform public.check_entry_date(p_date, false, null, null);
  if p_amount is null or p_amount <= 0 then raise exception 'Type the amount.'; end if;
  if p_account is not null then
    select * into a from public.money_accounts where id = p_account and active;
    if a.id is null then raise exception 'Choose the account the money came from.'; end if;
    if not boss and a.kind <> 'cash' then raise exception 'Only the admin pays from MoMo or the bank. Pay from the cash box, or record it as not paid yet.'; end if;
    perform public.need_money(p_account, p_amount);
  elsif p_supplier is null then
    raise exception 'Not paid yet: choose the supplier the farm owes.';
  end if;
  if not boss and p_category in ('advance','ssnit','paye','vat') then raise exception 'Only the admin records advances and SSNIT or tax payments.'; end if;
  if p_category = 'advance' and p_staff is null then raise exception 'Choose who the advance is for.'; end if;
  if p_category in ('ssnit','paye','vat') and p_account is null then raise exception 'Choose the account it is paid from.'; end if;
  if p_item is not null then
    select * into it from public.items where id = p_item;
    if p_quantity is null or p_quantity <= 0 then raise exception 'Type how many % were bought.', it.unit; end if;
  end if;
  insert into public.expenses (expense_date, category, amount, account_id, supplier_id, payee, details, item_id, quantity, staff_id, recorded_by)
    values (p_date, p_category, p_amount, p_account, p_supplier, nullif(trim(p_payee), ''), nullif(trim(p_details), ''),
            p_item, case when p_item is not null then p_quantity end, case when p_category = 'advance' then p_staff end, auth.uid())
    returning id into v_id;
  if p_item is not null then
    -- FR-EXP-02: onto the stock card at its cost for each unit, which becomes the item's cost
    insert into public.item_movements (item_id, move_date, direction, quantity, particulars, supplier, unit_cost, recorded_by, expense_id)
      values (p_item, p_date, 'in', p_quantity, coalesce(nullif(trim(p_details), ''), 'Bought'),
              (select name from public.suppliers where id = p_supplier), round(p_amount / p_quantity, 2), auth.uid(), v_id);
    update public.items set cost_price = round(p_amount / p_quantity, 2) where id = p_item;
  end if;
  return v_id;
end $$;

-- Supplies leaving the store keep the cost they had that day, so the books do not change later.
create function public.stamp_unit_cost() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.unit_cost is null then select cost_price into new.unit_cost from public.items where id = new.item_id; end if;
  return new;
end $$;
create trigger unit_cost before insert on public.item_movements for each row execute function public.stamp_unit_cost();
update public.item_movements m set unit_cost = i.cost_price from public.items i where i.id = m.item_id and m.unit_cost is null and i.cost_price is not null;

create function public.pay_supplier(p_supplier int, p_account int, p_date date, p_amount numeric, p_note text default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare owed numeric; v_id bigint;
begin
  if not public.has_role('admin') then raise exception 'Only the admin pays suppliers.'; end if;
  perform public.check_entry_date(p_date, false, null, null);
  if p_amount is null or p_amount <= 0 then raise exception 'Type the amount.'; end if;
  select v.owed into owed from public.v_supplier_balances v where v.id = p_supplier;
  if p_amount > owed then raise exception 'The farm owes this supplier only GH₵ %.', trim_scale(owed); end if;
  perform public.need_money(p_account, p_amount);
  insert into public.supplier_payments (supplier_id, pay_date, account_id, amount, note, recorded_by)
    values (p_supplier, p_date, p_account, p_amount, nullif(trim(p_note), ''), auth.uid()) returning id into v_id;
  return v_id;
end $$;

-- FR-BNK-04
create function public.transfer_money(p_from int, p_to int, p_date date, p_amount numeric, p_note text default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  if not public.has_role('admin') then raise exception 'Only the admin moves money between accounts.'; end if;
  perform public.check_entry_date(p_date, false, null, null);
  if p_from = p_to then raise exception 'Choose two different accounts.'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Type the amount.'; end if;
  perform public.need_money(p_from, p_amount);
  insert into public.transfers (transfer_date, from_account, to_account, amount, note, recorded_by)
    values (p_date, p_from, p_to, p_amount, nullif(trim(p_note), ''), auth.uid()) returning id into v_id;
  return v_id;
end $$;

-- FR-BNK-05: the balance on the statement or the cash count, against the system's balance on that day
create function public.check_account(p_account int, p_date date, p_statement numeric, p_note text default null) returns numeric
language plpgsql security definer set search_path = '' as $$
declare sys numeric;
begin
  if not public.has_role('admin') then raise exception 'Only the admin checks the accounts.'; end if;
  if p_statement is null then raise exception 'Type the balance shown on the statement or the amount counted.'; end if;
  sys := public.money_balance(p_account, p_date);
  insert into public.reconciliations (account_id, check_date, statement_balance, system_balance, note, recorded_by)
    values (p_account, p_date, p_statement, sys, nullif(trim(p_note), ''), auth.uid());
  return p_statement - sys;
end $$;

-- FR-PRL-02: one month's pay in one step. p_lines: [{"staff_id": 1, "advance": 200, "paye": 0}, ...]
create function public.run_payroll(p_month date, p_account int, p_paid_on date, p_lines jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare s public.settings; r_id bigint; l jsonb; st record; adv numeric; tax numeric; w numeric; f numeric; total numeric := 0;
begin
  if not public.has_role('admin') then raise exception 'Only the admin pays wages.'; end if;
  perform public.check_entry_date(p_paid_on, false, null, null);
  select * into s from public.settings;
  if exists (select 1 from public.pay_runs where month = date_trunc('month', p_month)::date and cancelled_at is null) then
    raise exception 'Wages for % are already paid.', to_char(p_month, 'FMMonth YYYY'); end if;
  if p_lines is null or jsonb_array_length(p_lines) = 0 then raise exception 'Choose who is paid.'; end if;
  insert into public.pay_runs (month, paid_on, account_id, ssnit_worker_pct, ssnit_farm_pct, recorded_by)
    values (date_trunc('month', p_month)::date, p_paid_on, p_account, s.ssnit_worker_pct, s.ssnit_farm_pct, auth.uid()) returning id into r_id;
  for l in select * from jsonb_array_elements(p_lines) loop
    select * into st from public.v_staff_pay where id = (l->>'staff_id')::int;
    if st.id is null or not st.active then raise exception 'That person is not on the payroll.'; end if;
    adv := coalesce((l->>'advance')::numeric, 0); tax := coalesce((l->>'paye')::numeric, 0);
    if adv < 0 or tax < 0 then raise exception 'Advances and PAYE cannot be below 0.'; end if;
    if adv > st.advance_owed then raise exception '% has only GH₵ % of advances to take off.', st.name, trim_scale(st.advance_owed); end if;
    w := case when st.pays_ssnit then round(st.monthly_pay * s.ssnit_worker_pct / 100, 2) else 0 end;
    f := case when st.pays_ssnit then round(st.monthly_pay * s.ssnit_farm_pct / 100, 2) else 0 end;
    if st.monthly_pay - w - tax - adv < 0 then raise exception '%: the deductions are more than the pay.', st.name; end if;
    -- BR-17: take-home pay = monthly pay - SSNIT worker share - PAYE - advance
    insert into public.pay_lines (run_id, staff_id, name, job, gross, ssnit_worker, ssnit_farm, paye, advance, net)
      values (r_id, st.id, st.name, st.job, st.monthly_pay, w, f, tax, adv, st.monthly_pay - w - tax - adv);
    total := total + st.monthly_pay - w - tax - adv;
  end loop;
  perform public.need_money(p_account, total);
  return r_id;
end $$;

-- Cancel a money record with a reason. It stays in the books, marked cancelled (FR-ACC-01).
-- Staff may cancel their own expense on the day they made it; everything else is the admin's.
create function public.cancel_money(p_table text, p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.expenses; acc int; acc2 int; item int;
begin
  if coalesce(trim(p_reason), '') = '' then raise exception 'Give a reason for cancelling.'; end if;
  if p_table = 'expenses' then
    select * into e from public.expenses where id = p_id for update;
    if e.id is null or e.cancelled_at is not null then raise exception 'This entry is already cancelled.'; end if;
    if not (public.has_role('admin') or (e.recorded_by = auth.uid() and e.created_at::date = public.farm_today())) then
      raise exception 'You can cancel only your own entries on the day you made them. Ask the admin.'; end if;
    update public.expenses set cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = trim(p_reason) where id = p_id;
    select item_id into item from public.item_movements where expense_id = p_id;
    delete from public.item_movements where expense_id = p_id;
    if item is not null and public.item_balance(item) < 0 then
      raise exception 'Some of this stock is already used. Correct the stock card first.'; end if;
  elsif not public.has_role('admin') then
    raise exception 'Only the admin can cancel this.';
  elsif p_table = 'supplier_payments' then
    update public.supplier_payments set cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = trim(p_reason)
      where id = p_id and cancelled_at is null;
    if not found then raise exception 'This entry is already cancelled.'; end if;
  elsif p_table = 'transfers' then
    update public.transfers set cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = trim(p_reason)
      where id = p_id and cancelled_at is null returning to_account into acc;
    if not found then raise exception 'This entry is already cancelled.'; end if;
    if public.money_balance(acc) < 0 then raise exception 'That money has already been spent from the account it went to.'; end if;
  elsif p_table = 'pay_runs' then
    update public.pay_runs set cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = trim(p_reason)
      where id = p_id and cancelled_at is null;
    if not found then raise exception 'This entry is already cancelled.'; end if;
  else
    raise exception 'This kind of record cannot be cancelled here.';
  end if;
  update public.audit_log set action = 'cancel'
    where id = (select max(id) from public.audit_log where table_name = p_table and record_id = p_id::text and action = 'update');
end $$;

-- ---------------------------------------------------------------- reports
-- FR-ACC-02: income against spending, by ledger. Assets losing value are spending too.
create function public.profit_loss(p_from date, p_to date)
returns table (ledger_group text, ledger text, amount numeric)
language sql stable security definer set search_path = '' as $$
  select l.ledger_group, l.ledger, sum(case when l.ledger_group = 'income' then l.credit - l.debit else l.debit - l.credit end)
  from public.ledger_lines l
  where (select public.has_role('admin')) and not l.cancelled and l.entry_date between p_from and p_to and l.ledger_group in ('income','expense')
  group by 1, 2
  union all
  select 'expense', 'Loss of value: buildings, cages, vehicles', sum(public.asset_value(a, p_from - 1) - public.asset_value(a, p_to))
  from public.fixed_assets a where (select public.has_role('admin')) and a.active and a.bought_on <= p_to
  having sum(public.asset_value(a, p_from - 1) - public.asset_value(a, p_to)) > 0
  order by 1 desc, 3 desc
$$;

-- FR-CST-01 to 03: what one crate costs, and costs and income for each flock, shared by the birds.
create function public.farm_costs(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with used as (
    select i.category, i.name, i.unit, sum(m.quantity) qty, sum(m.quantity * coalesce(m.unit_cost, i.cost_price, 0)) value,
      bool_or(coalesce(m.unit_cost, i.cost_price) is null) no_cost
    from public.item_movements m join public.items i on i.id = m.item_id
    where m.direction = 'out' and m.move_date between p_from and p_to group by 1, 2, 3),
  wages as (
    -- each month's pay and farm SSNIT, shared by the days of the month inside the period
    select coalesce(sum((l.gross + l.ssnit_farm) *
      greatest(least(p_to, (r.month + interval '1 month - 1 day')::date) - greatest(p_from, r.month) + 1, 0)::numeric
      / extract(day from r.month + interval '1 month - 1 day')), 0) v
    from public.pay_lines l join public.pay_runs r on r.id = l.run_id where r.cancelled_at is null),
  other as (
    select e.category, sum(e.amount) v from public.expenses e
    where e.cancelled_at is null and e.item_id is null and e.expense_date between p_from and p_to
      and e.category not in ('wages','advance','ssnit','paye','vat','birds') group by 1),
  birds_bought as (select coalesce(sum(amount), 0) v from public.expenses where cancelled_at is null and category = 'birds' and expense_date between p_from and p_to),
  days as (select g::date d from generate_series(p_from, least(p_to, public.farm_today()), interval '1 day') g),
  fl as (
    select f.id, f.batch_code, f.stage, r.code room, b.code block,
      (select coalesce(sum(public.birds_at(f.id, days.d + 1)), 0) from days where f.count_date <= days.d and (f.closed_on is null or f.closed_on >= days.d)) bird_days,
      (select coalesce(sum(c.good_eggs), 0) from public.v_collections c where c.flock_id = f.id and c.collect_date between p_from and p_to) eggs
    from public.flocks f join public.rooms r on r.id = f.room_id join public.blocks b on b.id = r.block_id
    where f.count_date <= p_to and (f.closed_on is null or f.closed_on >= p_from)),
  sales as (
    select coalesce(sum(v.total_amount - y.tax_amount), 0) value, coalesce(sum(v.crates), 0) crates
    from public.v_sales v join public.sales y on y.id = v.id
    where v.status = 'released' and v.purpose in ('sale','loan') and v.total_amount is not null and v.released_on between p_from and p_to),
  feed as (select coalesce(sum(feed_kg), 0) kg from public.daily_bird_records where record_date between p_from and p_to),
  t as (select (select coalesce(sum(value), 0) from used) used, (select v from wages) wages, (select coalesce(sum(v), 0) from other) other,
          (select sum(eggs) from fl) eggs, (select sum(bird_days) from fl) bird_days, (select crate_size from public.settings) crate)
  select jsonb_build_object(
    'from', p_from, 'to', p_to,
    'used', (select coalesce(jsonb_agg(jsonb_build_object('category', category, 'name', name, 'unit', unit, 'qty', qty, 'value', round(value, 2), 'no_cost', no_cost) order by value desc), '[]') from used),
    'used_total', round(t.used, 2), 'wages', round(t.wages, 2),
    'other', (select coalesce(jsonb_agg(jsonb_build_object('category', public.expense_label(category), 'value', v) order by v desc), '[]') from other),
    'other_total', t.other, 'birds_bought', (select v from birds_bought),
    'total', round(t.used + t.wages + t.other, 2),
    'eggs', t.eggs, 'crates', round(t.eggs::numeric / t.crate, 1),
    'per_crate', case when t.eggs > 0 then round((t.used + t.wages + t.other) / (t.eggs::numeric / t.crate), 2) end,
    'sold_value', (select value from sales), 'sold_crates', (select crates from sales),
    'price_per_crate', (select case when crates > 0 then round(value / crates, 2) end from sales),
    'feed_kg', (select kg from feed),
    'feed_g_per_bird', case when t.bird_days > 0 then round((select kg from feed) * 1000 / t.bird_days, 1) end,
    'flocks', (select coalesce(jsonb_agg(jsonb_build_object('flock_id', id, 'batch', batch_code, 'stage', stage, 'room', room, 'block', block,
        'bird_days', bird_days, 'eggs', eggs,
        'cost', case when t.bird_days > 0 then round((t.used + t.wages + t.other) * bird_days / t.bird_days, 2) else 0 end,
        'income', case when t.eggs > 0 then round((select value from sales) * eggs / t.eggs, 2) else 0 end) order by block, room), '[]') from fl)
  )
  from t where (select public.has_role('admin'))
$$;

-- FR-ACC-03: what the farm has and what it owes on a day. The owner's share is what is left.
create function public.balance_sheet(p_date date)
returns table (side text, ledger_group text, ledger text, amount numeric)
language sql stable security definer set search_path = '' as $$
  with b as (
    select l.ledger_group, l.ledger_key, min(l.ledger) ledger, sum(l.debit - l.credit) bal
    from public.ledger_lines l where not l.cancelled and l.entry_date <= p_date and l.ledger_group in ('money','debtors','stock','advances','creditors','duties')
    group by 1, 2),
  egg as (select closing eggs from public.egg_day(p_date)),
  cost as (select (public.farm_costs(p_date - 29, p_date)->>'per_crate')::numeric per_crate, (select crate_size from public.settings) crate),
  rows as (
    select 'has' side, ledger_group, ledger, bal amount from b where ledger_group in ('money','stock','advances') and bal <> 0
    union all select 'has', 'debtors', 'Customers owe', sum(bal) from b where ledger_group = 'debtors' having sum(bal) <> 0
    union all select 'has', 'stock', 'Eggs in the store, at cost', round(egg.eggs * cost.per_crate / cost.crate, 2) from egg, cost where egg.eggs > 0 and cost.per_crate is not null
    union all select 'has', 'fixed', a.name, public.asset_value(a, p_date) from public.fixed_assets a where a.active and a.bought_on <= p_date and public.asset_value(a, p_date) > 0
    union all select 'owes', 'creditors', 'Suppliers', -sum(bal) from b where ledger_group = 'creditors' having sum(bal) <> 0
    union all select 'owes', 'duties', ledger, -bal from b where ledger_group = 'duties' and bal <> 0)
  select * from rows where (select public.has_role('admin'))
  union all
  select 'owner', 'capital', 'Owner''s share (what the farm has, less what it owes)',
    coalesce(sum(case when side = 'has' then amount else -amount end), 0) from rows where (select public.has_role('admin'))
$$;

-- FR-ACC-04: start, in, out and end for each money account
create function public.cash_flow(p_from date, p_to date)
returns table (account_id int, account text, kind public.account_kind, start_balance numeric, money_in numeric, money_out numeric, end_balance numeric)
language sql stable security definer set search_path = '' as $$
  -- the opening balance is the start, not money in, even when the books start inside the period
  select a.id, a.name, a.kind,
    public.money_balance(a.id, p_from - 1) + coalesce((select sum(debit - credit) from public.ledger_lines where ledger_key = 'acc:'||a.id
      and voucher_type = 'Opening' and entry_date between p_from and p_to), 0),
    coalesce((select sum(debit) from public.ledger_lines where ledger_key = 'acc:'||a.id and not cancelled and voucher_type <> 'Opening' and entry_date between p_from and p_to), 0),
    coalesce((select sum(credit) from public.ledger_lines where ledger_key = 'acc:'||a.id and not cancelled and voucher_type <> 'Opening' and entry_date between p_from and p_to), 0),
    public.money_balance(a.id, p_to)
  from public.money_accounts a where (select public.has_role('admin')) order by a.sort, a.id
$$;

-- FR-TAX-03: the month's tax
create function public.tax_report(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'sales_before_tax', coalesce(sum(total_amount - tax_amount), 0),
    'tax_charged', coalesce(sum(tax_amount), 0),
    'sales_with_tax', count(*) filter (where tax_amount > 0),
    'tax_paid', (select coalesce(sum(amount), 0) from public.expenses where category = 'vat' and cancelled_at is null and expense_date between p_from and p_to),
    'tax_owed_now', (select coalesce(sum(credit - debit), 0) from public.ledger_lines where ledger_key = 'duty:vat' and not cancelled))
  from public.sales
  where (select public.has_role('admin')) and status = 'released' and purpose in ('sale','loan') and released_on between p_from and p_to
$$;

-- ---------------------------------------------------------------- who may call what
revoke execute on function public.default_account(public.account_kind), public.money_balance(int, date), public.need_money(int, numeric),
  public.record_expense(date, public.expense_category, numeric, int, int, text, text, int, numeric, int),
  public.pay_supplier(int, int, date, numeric, text), public.transfer_money(int, int, date, numeric, text),
  public.check_account(int, date, numeric, text), public.run_payroll(date, int, date, jsonb), public.cancel_money(text, bigint, text),
  public.profit_loss(date, date), public.farm_costs(date, date), public.balance_sheet(date), public.cash_flow(date, date),
  public.tax_report(date, date) from public, anon;
grant execute on function public.record_expense(date, public.expense_category, numeric, int, int, text, text, int, numeric, int),
  public.pay_supplier(int, int, date, numeric, text), public.transfer_money(int, int, date, numeric, text),
  public.check_account(int, date, numeric, text), public.run_payroll(date, int, date, jsonb), public.cancel_money(text, bigint, text),
  public.profit_loss(date, date), public.farm_costs(date, date), public.balance_sheet(date), public.cash_flow(date, date),
  public.tax_report(date, date) to authenticated, service_role;
grant execute on function public.default_account(public.account_kind), public.money_balance(int, date), public.need_money(int, numeric) to service_role;
