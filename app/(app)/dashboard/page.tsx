import Link from 'next/link';
import { Trend, type DayRow } from '@/components/trend';
import { Crates, DateBar, Empty, Head, Stat } from '@/components/ui';
import { ackAlert } from '@/lib/actions';
import { isBoss, pageFor } from '@/lib/auth';
import { cedis, clock, day, num, pct, pickDate, today } from '@/lib/format';

const shade = (p: number | null) => (p == null ? '' : p >= 75 ? 'p4' : p >= 60 ? 'p3' : p >= 45 ? 'p2' : 'p1');

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { db, me } = await pageFor('/dashboard');
  const date = pickDate((await searchParams).date);
  const [
    { data: d, error },
    { data: rooms },
    { data: alerts },
    { data: feed },
    { data: trend },
    { data: people },
    { data: slots },
    { data: done },
    { data: debt },
  ] = await Promise.all([
    db.rpc('dashboard', { p_date: date }),
    db.rpc('room_day', { p_date: date }),
    db.rpc('current_alerts', { p_date: date }),
    db.from('v_activity').select('*').gte('at', `${today()}T00:00:00Z`).order('at', { ascending: false }).limit(8),
    db.rpc('day_totals', { p_from: new Date(Date.parse(date) - 13 * 864e5).toISOString().slice(0, 10), p_to: date }),
    db.from('profiles').select('id, full_name'),
    db.from('collection_slots').select('id, label').eq('active', true).order('slot_time'),
    db.from('egg_collections').select('slot_id').eq('collect_date', date),
    db
      .from('v_customer_balances')
      .select('id, name, balance')
      .gt('balance', 0)
      .order('balance', { ascending: false })
      .limit(5),
  ]);
  if (error) throw new Error(error.message);
  const name = new Map<string | null, string>(people?.map((p) => [p.id, p.full_name]));
  const list = (rooms ?? []) as {
    room_id: number;
    room_code: string;
    block_code: string;
    flock_id: number;
    stage: string;
    birds: number;
    mortality: number;
    production: number | null;
  }[];
  const blocks = [...new Set(list.map((r) => r.block_code))];
  const laying = list.filter((r) => r.stage === 'laying').length;
  const ranked = list.filter((r) => r.production != null).sort((a, b) => b.production! - a.production!);
  const diff = d.eggs - d.eggs_yesterday;
  return (
    <>
      <Head title={date === today() ? 'Today on the farm' : `The farm on ${day(date)}`}>
        <DateBar date={date} />
      </Head>
      <div className="stats">
        <Stat
          label="Eggs collected"
          note={
            d.eggs_yesterday > 0
              ? `${diff >= 0 ? '+' : '−'}${num(Math.abs(diff))} against the day before${date === today() ? ', same time' : ''}`
              : `${num(d.broken)} broken`
          }
        >
          {num(d.eggs)}
        </Stat>
        <Stat label="Crates in the store" note={`${num(d.closing)} eggs`}>
          <Crates eggs={d.closing} />
        </Stat>
        <Stat
          label="Production"
          note={
            ranked.length ? `Best ${ranked[0].room_code}, lowest ${ranked.at(-1)!.room_code}` : 'No eggs entered yet'
          }
        >
          {pct(d.production)}
        </Stat>
        <Stat label="Birds alive" note={`${num(d.rooms)} rooms, farm holds ${num(d.capacity)}`}>
          {num(d.birds)}
        </Stat>
        <Stat label="Deaths" note={`${num(d.mortality7)} in 7 days`}>
          {num(d.mortality)}
        </Stat>
        <Stat
          label="Crates taken"
          note={`${num(d.sales_count)} sales${d.bonus_crates ? `, plus ${num(d.bonus_crates)} free` : ''}`}
        >
          {num(d.sold_crates)}
        </Stat>
        <Stat
          label="Sales value"
          note={d.unpriced ? `${d.unpriced} without a price` : undefined}
          tone={d.unpriced ? 'warn' : undefined}
        >
          {cedis(d.sales_value)}
        </Stat>
        <Stat
          label="Customers owe"
          note={d.to_confirm ? <Link href="/payments">{d.to_confirm} payment(s) to confirm</Link> : undefined}
        >
          {cedis(d.owed)}
        </Stat>
      </div>
      <div className="two">
        <section className="card">
          <h2>Needs attention</h2>
          {alerts?.length ? (
            <ul className="alerts">
              {alerts.map((a: { alert_key: string; severity: string; message: string; link: string }) => (
                <li key={a.alert_key}>
                  <span>
                    <span className={`tag ${a.severity === 'high' ? 'no' : 'wait'}`}>
                      {a.severity === 'high' ? 'Urgent' : 'Check'}
                    </span>{' '}
                    <Link href={a.link}>{a.message}</Link>
                  </span>
                  {isBoss(me) && (
                    <form action={ackAlert}>
                      <input type="hidden" name="key" value={a.alert_key} />
                      <button className="link">Seen</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Nothing needs attention.</Empty>
          )}
        </section>
        <section className="card">
          <h2>Latest entries today</h2>
          {feed?.length ? (
            <ul className="feed">
              {feed.map((f, i) => (
                <li key={i}>
                  <time>{clock(f.at)}</time>
                  {f.what}
                  {f.who && <span className="empty"> by {name.get(f.who)}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No one has recorded anything yet today.</Empty>
          )}
        </section>
      </div>
      <MoneyCard db={db} date={date} />
      <section className="card">
        <h2>Rooms</h2>
        <p className="key">Darker green means more eggs per 100 birds. A red outline means deaths were recorded.</p>
        <div className="board">
          {blocks.map((b) => (
            <div key={b}>
              <h3>{b}</h3>
              <div>
                {list
                  .filter((r) => r.block_code === b)
                  .map((r) => (
                    <Link
                      key={r.room_id}
                      href={`/birds/${r.flock_id}`}
                      className={`cell ${shade(r.production)} ${r.mortality ? 'dead' : ''}`}
                    >
                      <b>{r.room_code}</b>
                      <span>
                        {r.production != null ? pct(r.production) : r.stage === 'laying' ? 'no eggs yet' : r.stage}
                      </span>
                      <span>
                        {num(r.birds)} birds{r.mortality ? `, ${r.mortality} dead` : ''}
                      </span>
                    </Link>
                  ))}
              </div>
            </div>
          ))}
        </div>
        <p className="key">
          Collections entered:{' '}
          {slots?.map((s) => `${s.label} ${done?.filter((x) => x.slot_id === s.id).length ?? 0}/${laying}`).join(' · ')}
        </p>
      </section>
      <div className="two">
        <section className="card">
          <h2>Last 14 days</h2>
          <Trend rows={((trend ?? []) as DayRow[]).toReversed()} />
        </section>
        <section className="card">
          <h2>Who owes the most</h2>
          {debt?.length ? (
            <table>
              <tbody>
                {debt.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link href={`/customers/${c.id}`}>{c.name}</Link>
                    </td>
                    <td className="n">{cedis(c.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>No one owes the farm money in the system.</Empty>
          )}
        </section>
      </div>
    </>
  );
}

type Db = Awaited<ReturnType<typeof pageFor>>['db'];
const DUTY: Record<string, string> = { 'duty:ssnit': 'SSNIT', 'duty:paye': 'PAYE', 'duty:vat': 'VAT' };

/** Money at a glance (phase 3): each account on the day, the month so far, and what the farm owes. */
async function MoneyCard({ db, date }: { db: Db; date: string }) {
  const month = date.slice(0, 8) + '01';
  const [{ data: flow }, { data: pl }, { data: spent }, { data: sup }, { data: duty }] = await Promise.all([
    db.rpc('cash_flow', { p_from: date, p_to: date }),
    db.rpc('profit_loss', { p_from: month, p_to: date }),
    db.from('expenses').select('amount').eq('expense_date', date).is('cancelled_at', null),
    db.from('v_supplier_balances').select('owed').gt('owed', 0),
    db
      .from('v_ledger')
      .select('ledger_key, debit, credit')
      .in('ledger_key', Object.keys(DUTY))
      .eq('cancelled', false)
      .lte('entry_date', date),
  ]);
  const rows = flow ?? [];
  const sum = (k: 'money_in' | 'money_out' | 'end_balance') => rows.reduce((t, r) => t + Number(r[k]), 0);
  const earned = (pl ?? []).filter((r) => r.ledger_group === 'income').reduce((t, r) => t + Number(r.amount), 0);
  const costs = (pl ?? []).filter((r) => r.ledger_group === 'expense').reduce((t, r) => t + Number(r.amount), 0);
  const owedSuppliers = (sup ?? []).reduce((t, r) => t + Number(r.owed), 0);
  const owedDuty = Object.entries(DUTY)
    .map(([k, label]) => ({
      label,
      v: (duty ?? []).filter((l) => l.ledger_key === k).reduce((t, l) => t + Number(l.credit) - Number(l.debit), 0),
    }))
    .filter((d) => Math.abs(d.v) >= 0.005);
  const spentToday = (spent ?? []).reduce((t, e) => t + Number(e.amount), 0);
  const isToday = date === today();
  return (
    <section className="card scroll">
      <h2>
        Money <small className="empty">{isToday ? 'today' : `on ${day(date)}`}</small>
      </h2>
      <div className="two">
        <table>
          <thead>
            <tr>
              <th>Account</th>
              <th className="n">In</th>
              <th className="n">Out</th>
              <th className="n">{isToday ? 'Balance now' : 'Balance that evening'}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.account_id}>
                <td>{r.account}</td>
                <td className="n">{Number(r.money_in) ? cedis(r.money_in) : '–'}</td>
                <td className="n">{Number(r.money_out) ? cedis(r.money_out) : '–'}</td>
                <td className="n">
                  <b className={Number(r.end_balance) < 0 ? 'bad' : ''}>{cedis(r.end_balance)}</b>
                </td>
              </tr>
            ))}
            <tr className="total">
              <td>All accounts</td>
              <td className="n">{cedis(sum('money_in'))}</td>
              <td className="n">{cedis(sum('money_out'))}</td>
              <td className="n">{cedis(sum('end_balance'))}</td>
            </tr>
          </tbody>
        </table>
        <table>
          <tbody>
            <tr>
              <td>Expenses recorded {isToday ? 'today' : 'that day'}</td>
              <td className="n">{cedis(spentToday)}</td>
            </tr>
            <tr>
              <td>Earned this month, to {day(date)}</td>
              <td className="n">{cedis(earned)}</td>
            </tr>
            <tr>
              <td>Spending this month</td>
              <td className="n">{cedis(costs)}</td>
            </tr>
            <tr className="total">
              <td>{earned - costs >= 0 ? 'Profit' : 'Loss'} this month so far</td>
              <td className="n">
                <b className={earned - costs < 0 ? 'bad' : ''}>{cedis(Math.abs(earned - costs))}</b>
              </td>
            </tr>
            <tr>
              <td>The farm owes suppliers (now)</td>
              <td className="n">
                {owedSuppliers > 0 ? <Link href="/expenses">{cedis(owedSuppliers)}</Link> : cedis(0)}
              </td>
            </tr>
            {owedDuty.map((d) => (
              <tr key={d.label}>
                <td>{d.label} owed</td>
                <td className="n">{cedis(d.v)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="key">
        <Link href={`/money${isToday ? '' : `?date=${date}`}`}>Each entry on Money</Link> ·{' '}
        <Link href="/books">Books</Link> · <Link href="/costs">Cost of one crate</Link>
      </p>
    </section>
  );
}
