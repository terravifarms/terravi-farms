import Link from 'next/link';
import { PrintButton } from '@/components/live';
import { Trend, type DayRow } from '@/components/trend';
import { Crates, Empty, Head } from '@/components/ui';
import { pageFor } from '@/lib/auth';
import { emailLink, whatsappLink } from '@/lib/share';
import { cedis, cratesText, day, num, pct, pickDate, today } from '@/lib/format';
import type { PeriodSummary } from '@/lib/database';

type Mode = 'day' | 'week' | 'month';
type S = PeriodSummary;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => iso(Date.parse(d) + n * 864e5);
/** The period that holds a date: the day, its Monday-to-Sunday week, or its calendar month. */
function period(mode: Mode, d: string) {
  if (mode === 'day') return { from: d, end: d };
  if (mode === 'week') {
    const from = addDays(d, -((new Date(d).getUTCDay() + 6) % 7));
    return { from, end: addDays(from, 6) };
  }
  const from = d.slice(0, 8) + '01';
  const n = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 1));
  return { from, end: iso(n.getTime() - 864e5) };
}
const METHOD: Record<string, string> = { cash: 'Cash', momo: 'Mobile Money', bank: 'Bank', cheque: 'Cheque' };

/** Up or down against the period before, compared per day so a part-finished week is fair. */
function Change({
  now,
  before,
  points,
  goodUp = true,
  label,
}: {
  now: number | null;
  before: number | null;
  points?: boolean;
  goodUp?: boolean;
  label: string;
}) {
  if (now == null || before == null || (!points && before === 0))
    return <span className="note">No figure for the {label} before</span>;
  const d = points ? now - before : ((now - before) / before) * 100;
  if (Math.abs(d) < (points ? 0.5 : 2)) return <span className="note">About the same as the {label} before</span>;
  const good = d > 0 === goodUp;
  return (
    <span className={`note ${good ? 'up' : 'down'}`}>
      {d > 0 ? '▲' : '▼'} {Math.abs(d).toFixed(1)}
      {points ? ' points' : '%'} {d > 0 ? 'higher' : 'lower'} than the {label} before
    </span>
  );
}

export default async function Summary({ searchParams }: { searchParams: Promise<{ p?: string; date?: string }> }) {
  const { db } = await pageFor('/summary');
  const q = await searchParams;
  const mode: Mode = q.p === 'week' || q.p === 'month' ? q.p : 'day';
  const date = pickDate(q.date);
  const cur = period(mode, date);
  const to = cur.end > today() ? today() : cur.end;
  const prev = period(mode, addDays(cur.from, -1));
  const [{ data: a, error }, { data: b }, { data: owed }, { data: low }, { data: set }, { data: days }] =
    await Promise.all([
      db.rpc('period_summary', { p_from: cur.from, p_to: to }),
      db.rpc('period_summary', { p_from: prev.from, p_to: prev.end }),
      db.from('v_customer_balances').select('name, balance').gt('balance', 0).order('balance', { ascending: false }),
      db.from('v_item_stock').select('name, balance, unit, min_level').gt('min_level', 0),
      db.from('settings').select('water_litres_per_1000, farm_name, summary_whatsapp, summary_email').single(),
      db.rpc('day_totals', { p_from: cur.from, p_to: to }),
    ]);
  if (error) throw new Error(error.message);
  const s = a as S,
    p = b as S;
  const per = (x: S, v: number) => (x.days ? v / x.days : 0);
  const word = mode === 'day' ? 'day' : mode === 'week' ? 'week' : 'month';
  const received = Object.values(s.received).reduce((t, v) => t + Number(v), 0);
  const owedNow = (owed ?? []).reduce((t, c) => t + Number(c.balance), 0);
  const mort = s.birds_start ? (100 * s.deaths) / s.birds_start : null,
    mortB = p.birds_start ? (100 * p.deaths) / p.birds_start : null;
  const brokenPct = s.eggs + s.broken ? (100 * s.broken) / (s.eggs + s.broken) : 0;
  const waterPer1000 = s.birds_start && s.water_used ? (s.water_used / s.days / s.birds_start) * 1000 : null;
  const eggsPerDay = per(s, s.eggs);
  const lowItems = (low ?? []).filter((i) => Number(i.balance) <= Number(i.min_level));
  const elapsed = Math.round((Date.parse(to) - Date.parse(s.from)) / 864e5) + 1;

  // Points for the manager's decisions, worked out from the figures. Each one says what to look at.
  const notes: { tone: 'bad' | 'warn' | 'good'; text: string }[] = [];
  if (s.production != null && p.production != null && s.production - p.production <= -3)
    notes.push({
      tone: 'bad',
      text: `Production fell from ${pct(p.production)} to ${pct(s.production)}. Check feed, water and the lowest rooms: ${s.worst_rooms.map((r) => `${r.room} ${pct(r.p)}`).join(', ')}.`,
    });
  if (s.production != null && p.production != null && s.production - p.production >= 3)
    notes.push({ tone: 'good', text: `Production rose from ${pct(p.production)} to ${pct(s.production)}.` });
  if (mort != null && s.deaths >= 5 && (mortB == null || per(s, s.deaths) > 1.5 * per(p, p.deaths)))
    notes.push({
      tone: 'bad',
      text: `${num(s.deaths)} birds died (${mort.toFixed(2)}% of the flock), more per day than the ${word} before. Most in ${s.death_rooms.map((r) => `${r.room} (${r.deaths})`).join(', ')}. Consider calling the vet.`,
    });
  if (brokenPct > 3)
    notes.push({
      tone: 'warn',
      text: `Broken eggs were ${brokenPct.toFixed(1)}% of eggs laid. Check collection, handling and the crates.`,
    });
  if (s.crates_sold && s.plus_crates / s.crates_sold > 0.015)
    notes.push({
      tone: 'warn',
      text: `Plus crates were ${((100 * s.plus_crates) / s.crates_sold).toFixed(1)}% of crates sold, above the 1% rule.`,
    });
  if (s.unpriced)
    notes.push({
      tone: 'warn',
      text: `${s.unpriced} sale(s) have no price, so the sales value is too low. Add the prices on the Sales page.`,
    });
  if (s.avg_price != null && p.avg_price != null && s.avg_price < p.avg_price - 1)
    notes.push({
      tone: 'warn',
      text: `Average price per crate fell from ${cedis(p.avg_price)} to ${cedis(s.avg_price)}.`,
    });
  if (s.crates_given)
    notes.push({
      tone: 'warn',
      text: `${num(s.crates_given)} crates were given free or used to pay for farm work. That is about ${cedis(s.crates_given * (s.avg_price ?? 0))} at this ${word}'s price.`,
    });
  if (eggsPerDay > 0 && s.stock_end / eggsPerDay > 4)
    notes.push({
      tone: 'warn',
      text: `${cratesText(s.stock_end)} are in the store, about ${Math.round(s.stock_end / eggsPerDay)} days of collection. Sell faster so eggs stay fresh.`,
    });
  if (s.waiting)
    notes.push({ tone: 'warn', text: `${cedis(s.waiting)} in MoMo or bank payments still need confirming.` });
  if (owedNow > 0)
    notes.push({
      tone: owedNow > s.sales_value ? 'bad' : 'warn',
      text: `Customers owe ${cedis(owedNow)} in all. The biggest is ${owed![0].name} with ${cedis(owed![0].balance)}.`,
    });
  if (waterPer1000 != null && waterPer1000 < 180)
    notes.push({
      tone: 'warn',
      text: `Water used was about ${Math.round(waterPer1000)} L per 1,000 birds a day, below the usual 180 to 320 L. Check the lines and that readings are taken.`,
    });
  if (!s.water_used && mode !== 'day')
    notes.push({ tone: 'warn', text: 'No water use was recorded. Take tank readings morning and afternoon.' });
  if (s.days_recorded < elapsed)
    notes.push({
      tone: 'bad',
      text: `Egg counts are missing for ${elapsed - s.days_recorded} day(s) in this ${word}.`,
    });
  if (lowItems.length)
    notes.push({
      tone: 'warn',
      text: `Buy soon: ${lowItems.map((i) => `${i.name} (${num(Number(i.balance))} ${i.unit} left)`).join(', ')}.`,
    });

  const nav = (d: string) => `?p=${mode}&date=${d}`;
  const title =
    mode === 'day'
      ? day(s.from)
      : mode === 'week'
        ? `Week of ${day(s.from)}`
        : new Date(s.from).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  // FR-SUM-10: the summary written out, for the manager to send by WhatsApp or email
  const subject = `${set?.farm_name ?? 'Terravi Farms'}: ${word} summary, ${title}`;
  const message = [
    subject,
    `${day(s.from)} to ${day(to)}`,
    `Eggs collected: ${num(s.eggs)} (${cratesText(s.eggs)})`,
    `Laying: ${pct(s.production)}`,
    `Deaths: ${num(s.deaths)}`,
    `Crates sold: ${num(s.crates_sold)}, worth ${cedis(s.sales_value)}`,
    `Money received: ${cedis(received)}`,
    `Customers owe: ${cedis(owedNow)}`,
    `Eggs in the store: ${cratesText(s.stock_end)}`,
    ...(notes.length ? ['', 'To look at:', ...notes.map((n) => `- ${n.text}`)] : []),
  ].join('\n');
  return (
    <>
      <Head title={`Summary: ${title}`}>
        <div className="tabs" role="tablist">
          {(['day', 'week', 'month'] as Mode[]).map((m) => (
            <Link key={m} role="tab" aria-selected={m === mode} className="tab" href={`?p=${m}&date=${date}`}>
              {m === 'day' ? 'Day' : m === 'week' ? 'Week' : 'Month'}
            </Link>
          ))}
        </div>
        <Link className="btn quiet" href={nav(addDays(cur.from, -1))} aria-label={`The ${word} before`}>
          ‹
        </Link>
        {cur.end < today() && (
          <Link className="btn quiet" href={nav(addDays(cur.end, 1))} aria-label={`The ${word} after`}>
            ›
          </Link>
        )}
        <PrintButton />
        <a className="btn quiet" href={whatsappLink(message, set?.summary_whatsapp)} target="_blank" rel="noreferrer">
          Send by WhatsApp
        </a>
        <a className="btn quiet" href={emailLink(set?.summary_email, subject, message)}>
          Send by email
        </a>
      </Head>
      <p className="empty">
        {day(s.from)} to {day(to)}
        {to < cur.end
          ? ` (so far, ${elapsed} of ${Math.round((Date.parse(cur.end) - Date.parse(cur.from)) / 864e5) + 1} days)`
          : ''}
        . Compared with {day(prev.from)}
        {mode !== 'day' && ` to ${day(prev.end)}`}, per day.
      </p>
      <div className="stats">
        <div className="stat">
          <span className="label">Eggs collected</span>
          <div className="value">{num(s.eggs)}</div>
          <span className="note">
            {cratesText(s.eggs)}
            {mode !== 'day' && `, ${num(Math.round(eggsPerDay))} a day`}
          </span>
          <Change now={eggsPerDay} before={per(p, p.eggs)} label={word} />
        </div>
        <div className="stat">
          <span className="label">Production</span>
          <div className="value">{pct(s.production)}</div>
          <Change now={s.production} before={p.production} points label={word} />
        </div>
        <div className="stat">
          <span className="label">Crates sold</span>
          <div className="value">{num(s.crates_sold)}</div>
          <span className="note">
            {num(s.sales_count)} sales{s.plus_crates ? `, plus ${num(s.plus_crates)} free` : ''}
          </span>
          <Change now={per(s, s.crates_sold)} before={per(p, p.crates_sold)} label={word} />
        </div>
        <div className="stat">
          <span className="label">Sales value</span>
          <div className="value">{cedis(s.sales_value)}</div>
          <span className="note">Average {s.avg_price ? cedis(s.avg_price) : '–'} a crate</span>
          <Change now={per(s, s.sales_value)} before={per(p, p.sales_value)} label={word} />
        </div>
        <div className="stat">
          <span className="label">Money received</span>
          <div className="value">{cedis(received)}</div>
          <span className="note">
            {Object.entries(s.received)
              .map(([k, v]) => `${METHOD[k]} ${cedis(v)}`)
              .join(' · ') || 'None confirmed'}
          </span>
        </div>
        <div className="stat">
          <span className="label">Deaths</span>
          <div className="value">{num(s.deaths)}</div>
          <span className="note">
            {mort != null ? `${mort.toFixed(2)}% of ${num(s.birds_start)} birds` : ''}
            {s.culls ? `, ${s.culls} culled` : ''}
          </span>
          <Change now={per(s, s.deaths)} before={per(p, p.deaths)} goodUp={false} label={word} />
        </div>
        <div className="stat">
          <span className="label">Crates in store at the end</span>
          <div className="value">
            <Crates eggs={s.stock_end} />
          </div>
          <span className="note">Started with {cratesText(s.stock_start)}</span>
        </div>
        <div className="stat">
          <span className="label">Water used</span>
          <div className="value">{num(s.water_used)} L</div>
          <span className="note">
            {waterPer1000
              ? `${Math.round(waterPer1000)} L per 1,000 birds a day (planning figure ${num(Number(set?.water_litres_per_1000))})`
              : 'Needs two readings a day'}
          </span>
        </div>
      </div>
      <section className="card">
        <h2>Points for decision</h2>
        {notes.length ? (
          <ul className="notes">
            {notes.map((n, i) => (
              <li key={i} className={n.tone}>
                <span className="tag">{n.tone === 'bad' ? 'Act now' : n.tone === 'warn' ? 'Look at' : 'Good'}</span>{' '}
                {n.text}
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Nothing stands out in this {word}.</Empty>
        )}
      </section>
      {mode !== 'day' && (
        <section className="card">
          <h2>Each day</h2>
          <Trend rows={((days ?? []) as DayRow[]).toReversed()} />
        </section>
      )}
      <div className="two">
        <section className="card">
          <h2>Eggs and birds</h2>
          <table>
            <tbody>
              <tr>
                <td>Broken eggs</td>
                <td className="n">
                  {num(s.broken)} ({brokenPct.toFixed(1)}%)
                </td>
              </tr>
              <tr>
                <td>Best rooms</td>
                <td className="n">{s.best_rooms.map((r) => `${r.room} ${pct(r.p)}`).join(', ') || '–'}</td>
              </tr>
              <tr>
                <td>Lowest laying rooms</td>
                <td className="n">{s.worst_rooms.map((r) => `${r.room} ${pct(r.p)}`).join(', ') || '–'}</td>
              </tr>
              <tr>
                <td>Birds at the start / end</td>
                <td className="n">
                  {num(s.birds_start)} / {num(s.birds_end)}
                </td>
              </tr>
              <tr>
                <td>Most deaths</td>
                <td className="n">{s.death_rooms.map((r) => `${r.room} (${r.deaths})`).join(', ') || 'None'}</td>
              </tr>
              <tr>
                <td>Medicine and vaccines given</td>
                <td className="n">{s.treatments.join(', ') || 'None'}</td>
              </tr>
            </tbody>
          </table>
        </section>
        <section className="card">
          <h2>Sales and money</h2>
          <table>
            <tbody>
              {s.by_size.map((z) => (
                <tr key={z.size}>
                  <td>{z.size}</td>
                  <td className="n">
                    {num(z.crates)} crates · {cedis(z.value)}
                  </td>
                </tr>
              ))}
              <tr>
                <td>Given free or for farm work</td>
                <td className="n">{num(s.crates_given)} crates</td>
              </tr>
              <tr>
                <td>Sales with no price</td>
                <td className="n">{s.unpriced}</td>
              </tr>
              <tr>
                <td>Waiting for confirmation</td>
                <td className="n">{cedis(s.waiting)}</td>
              </tr>
              <tr>
                <td>Customers owe now</td>
                <td className="n">{cedis(owedNow)}</td>
              </tr>
            </tbody>
          </table>
          {s.top_buyers.length > 0 && (
            <>
              <h3 style={{ marginTop: '.8rem' }}>Biggest buyers</h3>
              <table>
                <tbody>
                  {s.top_buyers.map((c) => (
                    <tr key={c.buyer}>
                      <td>{c.buyer}</td>
                      <td className="n">
                        {num(c.crates)} crates · {cedis(c.value)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </section>
      </div>
      <div className="two">
        <section className="card">
          <h2>Supplies used</h2>
          {s.supplies_used.length ? (
            <table>
              <tbody>
                {s.supplies_used.map((i) => (
                  <tr key={i.name}>
                    <td>{i.name}</td>
                    <td className="n">
                      {num(Number(i.qty))} {i.unit}
                      {i.cost != null && ` · ${cedis(i.cost)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>Nothing was taken out of the store.</Empty>
          )}
        </section>
        <section className="card">
          <h2>Work done by each person</h2>
          {s.staff.length ? (
            <table>
              <thead>
                <tr>
                  <th>Person</th>
                  <th className="n">Added</th>
                  <th className="n">Changed</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {s.staff.map((w) => (
                  <tr key={w.who}>
                    <td>{w.who}</td>
                    <td className="n">{num(w.added)}</td>
                    <td className="n">{num(w.changed)}</td>
                    <td className="n no-print">
                      <Link href={`/activity?from=${s.from}&to=${to}`}>See all</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>No one recorded anything.</Empty>
          )}
        </section>
      </div>
    </>
  );
}
