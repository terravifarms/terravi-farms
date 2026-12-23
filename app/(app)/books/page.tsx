import Link from 'next/link';
import { ActionForm } from '@/components/action-form';
import { PrintButton } from '@/components/live';
import { PeriodBar } from '@/components/money';
import { Empty, Field, Head } from '@/components/ui';
import { saveAsset } from '@/lib/actions';
import { pageFor } from '@/lib/auth';
import { cedis, day, today } from '@/lib/format';
import { period } from '@/lib/money';

const TABS = [
  ['pl', 'Profit and loss'],
  ['bs', 'Balance sheet'],
  ['cf', 'Cash flow'],
  ['day', 'Day book'],
] as const;
type Tab = (typeof TABS)[number][0];
const SIDE: Record<string, string> = { has: 'What the farm has', owes: 'What the farm owes', owner: 'Owner' };

/** The books, made from the farm's own records (SRS 5.18). Nothing here is typed. */
export default async function Books({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { db } = await pageFor('/books');
  const sp = await searchParams;
  const tab: Tab = TABS.some(([k]) => k === sp.tab) ? (sp.tab as Tab) : 'pl';
  const p = period(sp, today());
  const keep = { tab, period: p.kind, date: p.at };
  const link = (t: Tab) => `?${new URLSearchParams({ ...keep, tab: t })}`;
  const span = p.from === p.to ? day(p.from) : `${day(p.from)} to ${day(p.to)}`;
  const q = `from=${p.from}&to=${p.to}`;
  return (
    <>
      <Head title="Books">
        <PrintButton />
        <a className="btn quiet" href={`/api/export?type=daybook&${q}`}>
          Excel file
        </a>
        <a className="btn quiet" href={`/api/export?type=tally&${q}`}>
          Tally file
        </a>
      </Head>
      <nav className="tabs no-print" aria-label="Books">
        {TABS.map(([k, v]) => (
          <Link key={k} href={link(k)} aria-current={tab === k ? 'page' : undefined}>
            {v}
          </Link>
        ))}
      </nav>
      <PeriodBar kind={p.kind} at={p.at} extra={{ tab }} />
      {tab === 'pl' && <ProfitLoss db={db} from={p.from} to={p.to} span={span} />}
      {tab === 'bs' && <BalanceSheet db={db} at={p.to} />}
      {tab === 'cf' && <CashFlow db={db} from={p.from} to={p.to} span={span} />}
      {tab === 'day' && <DayBook db={db} from={p.from} to={p.to} span={span} />}
    </>
  );
}

type Db = Awaited<ReturnType<typeof pageFor>>['db'];

async function ProfitLoss({ db, from, to, span }: { db: Db; from: string; to: string; span: string }) {
  const { data } = await db.rpc('profit_loss', { p_from: from, p_to: to });
  const rows = data ?? [];
  const income = rows.filter((r) => r.ledger_group === 'income');
  const spend = rows.filter((r) => r.ledger_group === 'expense');
  const tin = income.reduce((t, r) => t + Number(r.amount), 0);
  const tout = spend.reduce((t, r) => t + Number(r.amount), 0);
  return (
    <section className="card scroll">
      <h2>Profit and loss, {span}</h2>
      <table>
        <tbody>
          <tr>
            <th colSpan={2}>Money earned</th>
          </tr>
          {income.map((r) => (
            <tr key={r.ledger}>
              <td>{r.ledger}</td>
              <td className="n">{cedis(r.amount)}</td>
            </tr>
          ))}
          <tr className="total">
            <td>Total earned</td>
            <td className="n">{cedis(tin)}</td>
          </tr>
          <tr>
            <th colSpan={2}>Spending</th>
          </tr>
          {spend.map((r) => (
            <tr key={r.ledger}>
              <td>{r.ledger}</td>
              <td className="n">{cedis(r.amount)}</td>
            </tr>
          ))}
          <tr className="total">
            <td>Total spending</td>
            <td className="n">{cedis(tout)}</td>
          </tr>
          <tr className="total">
            <td>{tin - tout >= 0 ? 'Profit' : 'Loss'}</td>
            <td className="n">
              <b className={tin - tout < 0 ? 'bad' : ''}>{cedis(Math.abs(tin - tout))}</b>
            </td>
          </tr>
        </tbody>
      </table>
      <p className="empty">
        Eggs count when they leave the store. Feed and medicine count when they are used, at their cost. Sales with no
        price yet are left out until priced.
      </p>
    </section>
  );
}

async function BalanceSheet({ db, at }: { db: Db; at: string }) {
  const [{ data }, { data: assets }] = await Promise.all([
    db.rpc('balance_sheet', { p_date: at }),
    db.from('fixed_assets').select('*').order('bought_on'),
  ]);
  const rows = data ?? [];
  const sum = (s: string) => rows.filter((r) => r.side === s).reduce((t, r) => t + Number(r.amount), 0);
  return (
    <>
      <section className="card scroll">
        <h2>Balance sheet on {day(at)}</h2>
        <table>
          <tbody>
            {(['has', 'owes', 'owner'] as const).map((s) => (
              <BsSide
                key={s}
                title={SIDE[s]}
                rows={rows.filter((r) => r.side === s)}
                total={s !== 'owner' ? sum(s) : null}
              />
            ))}
          </tbody>
        </table>
        <p className="empty">
          Eggs in the store are valued at the cost of one crate over the last 30 days. Buildings, cages and vehicles
          lose value in equal parts each year.
        </p>
      </section>
      <section className="card scroll no-print">
        <h2>Buildings, cages and vehicles</h2>
        {assets?.length ? (
          <table>
            <thead>
              <tr>
                <th>What</th>
                <th>Bought</th>
                <th className="n">Cost</th>
                <th className="n">Years of use</th>
              </tr>
            </thead>
            <tbody>
              {assets.map((a) => (
                <tr key={a.id} className={a.active ? '' : 'empty'}>
                  <td>{a.name}</td>
                  <td>{day(a.bought_on)}</td>
                  <td className="n">{cedis(a.cost)}</td>
                  <td className="n">{Number(a.life_years)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>None added yet. Add them with the accountant&apos;s values (Q22).</Empty>
        )}
        <details>
          <summary>Add one</summary>
          <ActionForm action={saveAsset} button="Add">
            <div className="cols">
              <Field label="What">
                <input name="name" required placeholder="e.g. Pen house B" />
              </Field>
              <Field label="Bought or built on">
                <input name="bought_on" type="date" required />
              </Field>
              <Field label="Cost (GH₵)">
                <input name="cost" type="number" min="0" step="0.01" required />
              </Field>
              <Field label="Years of use">
                <input name="life_years" type="number" min="1" step="0.5" defaultValue={10} required />
              </Field>
            </div>
          </ActionForm>
        </details>
      </section>
    </>
  );
}
function BsSide({
  title,
  rows,
  total,
}: {
  title: string;
  rows: { ledger: string; amount: number }[];
  total: number | null;
}) {
  return (
    <>
      <tr>
        <th colSpan={2}>{title}</th>
      </tr>
      {rows.map((r) => (
        <tr key={r.ledger} className={total == null ? 'total' : ''}>
          <td>{r.ledger}</td>
          <td className="n">{cedis(r.amount)}</td>
        </tr>
      ))}
      {total != null && (
        <tr className="total">
          <td>Total</td>
          <td className="n">{cedis(total)}</td>
        </tr>
      )}
    </>
  );
}

async function CashFlow({ db, from, to, span }: { db: Db; from: string; to: string; span: string }) {
  const { data } = await db.rpc('cash_flow', { p_from: from, p_to: to });
  const rows = data ?? [];
  const t = (k: 'start_balance' | 'money_in' | 'money_out' | 'end_balance') =>
    rows.reduce((s, r) => s + Number(r[k]), 0);
  return (
    <section className="card scroll">
      <h2>Cash flow, {span}</h2>
      <table>
        <thead>
          <tr>
            <th>Account</th>
            <th className="n">Start</th>
            <th className="n">In</th>
            <th className="n">Out</th>
            <th className="n">End</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.account_id}>
              <td>{r.account}</td>
              <td className="n">{cedis(r.start_balance)}</td>
              <td className="n">{cedis(r.money_in)}</td>
              <td className="n">{cedis(r.money_out)}</td>
              <td className="n">
                <b>{cedis(r.end_balance)}</b>
              </td>
            </tr>
          ))}
          <tr className="total">
            <td>All accounts</td>
            <td className="n">{cedis(t('start_balance'))}</td>
            <td className="n">{cedis(t('money_in'))}</td>
            <td className="n">{cedis(t('money_out'))}</td>
            <td className="n">{cedis(t('end_balance'))}</td>
          </tr>
        </tbody>
      </table>
      <p className="empty">Money moved between accounts counts as in for one and out for the other.</p>
    </section>
  );
}

async function DayBook({ db, from, to, span }: { db: Db; from: string; to: string; span: string }) {
  const { data } = await db
    .from('v_ledger')
    .select('*')
    .gte('entry_date', from)
    .lte('entry_date', to)
    .order('entry_date')
    .order('voucher_no')
    .order('debit', { ascending: false })
    .limit(3000);
  // opening balances first on their day; the rest by number
  const rows = (data ?? []).toSorted(
    (a, b) =>
      a.entry_date!.localeCompare(b.entry_date!) ||
      Number(b.voucher_type === 'Opening') - Number(a.voucher_type === 'Opening'),
  );
  return (
    <section className="card scroll">
      <h2>Day book, {span}</h2>
      {rows.length ? (
        <table className="daybook">
          <thead>
            <tr>
              <th>Date</th>
              <th>No.</th>
              <th>Type</th>
              <th>Account</th>
              <th className="n">Debit</th>
              <th className="n">Credit</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const first = i === 0 || rows[i - 1].voucher_no !== r.voucher_no;
              return (
                <tr key={i} className={`${first ? 'first' : ''} ${r.cancelled ? 'empty' : ''}`}>
                  <td>{first ? day(r.entry_date) : ''}</td>
                  <td>{first ? r.voucher_no : ''}</td>
                  <td>
                    {first ? r.voucher_type : ''}
                    {first && r.cancelled && <span className="tag no">Cancelled</span>}
                  </td>
                  <td>
                    {r.ledger}
                    {first && (
                      <small className="empty" style={{ display: 'block' }}>
                        {r.narration}
                      </small>
                    )}
                  </td>
                  <td className="n">{Number(r.debit) ? cedis(r.debit) : ''}</td>
                  <td className="n">{Number(r.credit) ? cedis(r.credit) : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <Empty>No entries in this period.</Empty>
      )}
      <p className="empty">
        Each sale, receipt, purchase, payment, transfer and pay run makes its own numbered entry. A cancelled entry
        stays, marked cancelled, and does not count.
      </p>
    </section>
  );
}
