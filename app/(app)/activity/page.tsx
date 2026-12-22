import Link from 'next/link';
import { PrintButton } from '@/components/live';
import { Empty, Head } from '@/components/ui';
import { pageFor } from '@/lib/auth';
import { pickDate, stamp, today } from '@/lib/format';

const FIELD: Record<string, string> = {
  eggs: 'Eggs',
  broken: 'Broken',
  mortality: 'Deaths',
  culls: 'Culled',
  feed_kg: 'Feed kg',
  mortality_cause: 'Cause',
  note: 'Note',
  status: 'Status',
  total_amount: 'Amount',
  price_per_crate: 'Price',
  crates: 'Crates',
  bonus_crates: 'Plus crates',
  loose_eggs: 'Loose eggs',
  amount: 'Amount',
  method: 'Method',
  reference: 'Transaction ID',
  quantity: 'Quantity',
  direction: 'In/out',
  level_litres: 'Level L',
  refill_litres: 'Added L',
  name: 'Name',
  phone: 'Phone',
  credit_allowed: 'Credit',
  credit_limit: 'Credit limit',
  opening_balance: 'Old balance',
  full_name: 'Name',
  username: 'Username',
  role: 'Job',
  active: 'Can sign in',
  can_confirm_payments: 'Confirms payments',
  must_change_password: 'Must change password',
  product_name: 'Product',
  dose: 'Dose',
  batch_code: 'Batch',
  breed: 'Breed',
  stage: 'Stage',
  closed_on: 'Closed',
  low_price: 'Lower price',
  high_price: 'Higher price',
  min_level: 'Minimum',
  cost_price: 'Cost',
  capacity_litres: 'Litres',
  released_on: 'Released',
  buyer_name: 'Buyer',
  collected_by: 'Collected by',
  purpose: 'Reason',
};
const SHOW: Record<string, string[]> = {
  egg_collections: ['eggs', 'broken'],
  daily_bird_records: ['mortality', 'culls', 'feed_kg'],
  treatments: ['dose', 'route'],
  egg_gradings: ['eggs'],
  egg_adjustments: ['note'],
  sales: ['status', 'total_amount'],
  payments: ['status'],
  item_movements: ['remarks'],
  tank_readings: ['refill_litres'],
  customers: ['phone'],
  profiles: ['role'],
  day_closings: ['counted_eggs', 'system_eggs'],
};
type Row = {
  id: number;
  action: string;
  changed_at: string;
  who: string;
  did: string;
  area: string;
  record: string | null;
  reason: string | null;
  table_name: string;
  changed: string[];
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
};
const val = (v: unknown) => {
  if (v == null || v === '') return 'empty';
  if (v === true) return 'yes';
  if (v === false) return 'no';
  const t = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t.split('-').reverse().join('/');
  return t.replaceAll('_', ' ');
};
function details(r: Row) {
  if (r.action === 'cancel')
    return (SHOW[r.table_name] ?? [])
      .filter((k) => r.old_values?.[k] != null)
      .map((k) => `${FIELD[k] ?? k}: ${val(r.old_values![k])}`)
      .join(', ');
  if (r.table_name === 'sign_ins') return '';
  if (r.did !== 'added' && r.old_values && r.new_values)
    return r.changed
      .filter((k) => FIELD[k])
      .map((k) => `${FIELD[k]}: ${val(r.old_values![k])} → ${val(r.new_values![k])}`)
      .join(', ');
  return (SHOW[r.table_name] ?? [])
    .filter((k) => r.new_values?.[k] != null)
    .map((k) => `${FIELD[k] ?? k}: ${val(r.new_values![k])}`)
    .join(', ');
}

/** The admin's record of who added, changed, cancelled or confirmed what, and when, and of every sign-in. */
export default async function Activity({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { db } = await pageFor('/activity');
  const q = await searchParams;
  const to = pickDate(q.to);
  const from = pickDate(q.from ?? new Date(Date.parse(to) - 6 * 864e5).toISOString().slice(0, 10));
  let sel = db
    .from('v_audit')
    .select('*')
    .gte('changed_at', `${from}T00:00:00Z`)
    .lte('changed_at', `${to}T23:59:59.999Z`)
    .order('id', { ascending: false })
    .limit(500);
  if (q.who) sel = sel.eq('changed_by', q.who);
  if (q.area) sel = sel.eq('area', q.area);
  if (q.did === 'changed') sel = sel.neq('did', 'added').neq('area', 'Sign-ins');
  if (q.did === 'added') sel = sel.eq('did', 'added');
  if (q.did === 'cancelled') sel = sel.eq('did', 'cancelled');
  const [{ data }, { data: people }] = await Promise.all([
    sel,
    db.from('profiles').select('id, full_name').order('full_name'),
  ]);
  const rows = (data ?? []) as Row[];
  const AREAS = [
    'Eggs',
    'Birds',
    'Sales',
    'Payments',
    'Customers',
    'Egg stock',
    'Supplies',
    'Water',
    'Rooms and flocks',
    'Prices',
    'People',
    'Sign-ins',
    'Settings',
  ];
  const exportUrl = '/api/export?' + new URLSearchParams({ type: 'activity', from, to });
  return (
    <>
      <Head title="Who did what">
        <PrintButton />
        <a className="btn quiet" href={exportUrl}>
          Download for Excel
        </a>
      </Head>
      <form className="filters card no-print">
        <label className="field">
          <span>From</span>
          <input type="date" name="from" defaultValue={from} max={today()} />
        </label>
        <label className="field">
          <span>To</span>
          <input type="date" name="to" defaultValue={to} max={today()} />
        </label>
        <label className="field">
          <span>Person</span>
          <select name="who" defaultValue={q.who ?? ''}>
            <option value="">Everyone</option>
            {people?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Part</span>
          <select name="area" defaultValue={q.area ?? ''}>
            <option value="">All</option>
            {AREAS.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Action</span>
          <select name="did" defaultValue={q.did ?? ''}>
            <option value="">All</option>
            <option value="added">Added</option>
            <option value="changed">Changed, cancelled or confirmed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </label>
        <button className="btn">Show</button>
        {(q.who || q.area || q.did) && (
          <Link className="btn quiet" href={`?from=${from}&to=${to}`}>
            Clear
          </Link>
        )}
      </form>
      <p className="empty">
        {rows.length === 500
          ? 'Showing the latest 500. Narrow the dates or pick a person to see more.'
          : `${rows.length} entries.`}{' '}
        Changes are highlighted.
      </p>
      <section className="card scroll">
        {rows.length ? (
          <table className="log">
            <thead>
              <tr>
                <th>When</th>
                <th>Who</th>
                <th>Did</th>
                <th>Record</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={r.did === 'added' ? '' : 'changed'}>
                  <td className="n">{stamp(r.changed_at)}</td>
                  <td>
                    <b>{r.who}</b>
                  </td>
                  <td>
                    <span
                      className={`tag ${
                        r.did === 'added' || r.did.startsWith('signed in')
                          ? ''
                          : r.did === 'cancelled' || r.did === 'rejected' || /wrong|locked/.test(r.did)
                            ? 'no'
                            : 'wait'
                      }`}
                    >
                      {r.did}
                    </span>
                  </td>
                  <td>
                    <span className="empty">{r.area}</span>
                    <br />
                    {r.record}
                  </td>
                  <td>
                    {details(r)}
                    {r.reason && (
                      <>
                        <br />
                        <i>Reason: {r.reason}</i>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>Nothing was recorded in these dates.</Empty>
        )}
      </section>
    </>
  );
}
