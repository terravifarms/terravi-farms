import Link from 'next/link';
import { Empty, Head, Stat } from '@/components/ui';
import { isBoss, pageFor } from '@/lib/auth';
import { cedis, day, num, today } from '@/lib/format';

type Row = {
  day: string;
  eggs: number;
  broken: number;
  production: number | null;
  deaths: number;
  culled: number;
  feed_kg: number | null;
  birds_end: number;
  crates_sold: number;
  sales_value: number;
  sales: number;
  water_used: number | null;
};
const KIND = {
  all: 'Everything',
  eggs: 'Eggs',
  birds: 'Birds',
  sales: 'Sales',
  water: 'Water',
} as const;
const PAGE = { all: 'summary', eggs: 'eggs', birds: 'birds', sales: 'sales', water: 'water' } as const;

const iso = (d: string | undefined) => (/^\d{4}-\d{2}-\d{2}$/.test(d ?? '') ? d! : null);

/** Old records: any earlier day or range, one row per day, with a link to that day's page (FR-RPT-07). */
export default async function Records({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; kind?: string }>;
}) {
  const { db, me } = await pageFor('/records');
  const q = await searchParams;
  const to = iso(q.to) && q.to! <= today() ? q.to! : today();
  let from = iso(q.from) ?? new Date(Date.parse(to) - 29 * 864e5).toISOString().slice(0, 10);
  if (from > to) from = to;
  // At most about 13 months on one screen
  const earliest = new Date(Date.parse(to) - 400 * 864e5).toISOString().slice(0, 10);
  if (from < earliest) from = earliest;
  const kind = (Object.hasOwn(KIND, q.kind ?? '') ? q.kind : 'all') as keyof typeof KIND;
  const { data, error } = await db.rpc('day_totals', { p_from: from, p_to: to });
  const rows = (data ?? []) as Row[];
  const sum = (k: keyof Row) => rows.reduce((t, r) => t + Number(r[k] ?? 0), 0);
  // The summary page is for the admin. Staff open the egg page for a day instead.
  const pageFor_ = kind === 'all' && !isBoss(me) ? 'eggs' : PAGE[kind];
  const show = (k: keyof typeof KIND) => kind === 'all' || kind === k;
  return (
    <>
      <Head title="Old records" />
      <section className="card">
        <form className="cols">
          <label className="field">
            <span>From</span>
            <input type="date" name="from" defaultValue={from} max={today()} />
          </label>
          <label className="field">
            <span>To</span>
            <input type="date" name="to" defaultValue={to} max={today()} />
          </label>
          <label className="field">
            <span>Show</span>
            <select name="kind" defaultValue={kind}>
              {Object.entries(KIND).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <div className="field">
            <span>&nbsp;</span>
            <button className="btn">Show records</button>
          </div>
        </form>
        <p className="empty">
          Records are kept for good. Choose any dates, then tap a day to open it as it was saved. Days before the system
          started are on the paper books.
        </p>
      </section>
      {error ? (
        <Empty>{error.message}</Empty>
      ) : (
        <>
          <div className="stats">
            <Stat label="Days">{num(rows.length)}</Stat>
            {show('eggs') && <Stat label="Good eggs">{num(sum('eggs'))}</Stat>}
            {show('birds') && <Stat label="Deaths and culls">{num(sum('deaths') + sum('culled'))}</Stat>}
            {show('sales') && (
              <Stat label="Sold" note={cedis(sum('sales_value'))}>
                {num(sum('crates_sold'))} crates
              </Stat>
            )}
            {show('water') && <Stat label="Water used">{num(sum('water_used'))} L</Stat>}
          </div>
          <section className="card scroll">
            <h2>
              {day(from)} to {day(to)}{' '}
              <a className="btn quiet" href={`/api/export?type=days&from=${from}&to=${to}`}>
                Download for Excel
              </a>
            </h2>
            <table>
              <thead>
                <tr>
                  <th>Day</th>
                  {show('eggs') && (
                    <>
                      <th className="n">Good eggs</th>
                      <th className="n">Broken</th>
                      <th className="n">Laying %</th>
                    </>
                  )}
                  {show('birds') && (
                    <>
                      <th className="n">Deaths and culls</th>
                      <th className="n">Feed (kg)</th>
                      <th className="n">Birds at the end</th>
                    </>
                  )}
                  {show('sales') && (
                    <>
                      <th className="n">Crates sold</th>
                      <th className="n">Value</th>
                    </>
                  )}
                  {show('water') && <th className="n">Water (L)</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.day}>
                    <td>
                      <Link className="link" href={`/${pageFor_}?date=${r.day}`}>
                        {day(r.day)}
                      </Link>
                    </td>
                    {show('eggs') && (
                      <>
                        <td className="n">{num(r.eggs)}</td>
                        <td className="n">{num(r.broken)}</td>
                        <td className="n">{r.production == null ? '–' : `${r.production}%`}</td>
                      </>
                    )}
                    {show('birds') && (
                      <>
                        <td className="n">{num(r.deaths + r.culled)}</td>
                        <td className="n">{r.feed_kg == null ? '–' : num(Number(r.feed_kg))}</td>
                        <td className="n">{num(r.birds_end)}</td>
                      </>
                    )}
                    {show('sales') && (
                      <>
                        <td className="n">{num(r.crates_sold)}</td>
                        <td className="n">{cedis(Number(r.sales_value))}</td>
                      </>
                    )}
                    {show('water') && <td className="n">{r.water_used == null ? '–' : num(r.water_used)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </>
  );
}
