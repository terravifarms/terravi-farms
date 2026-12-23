'use client';
import { useState } from 'react';
import { cedis, cratesText, day, num } from '@/lib/format';

/** One row of day_totals: the same figures as Old records. */
export type DayRow = {
  day: string;
  eggs: number;
  broken: number;
  production: number | null;
  deaths: number;
  culled: number;
  crates_sold: number;
  sales_value: number;
};
const SERIES = {
  eggs: { tab: 'Eggs', label: 'Eggs collected per day', get: (r: DayRow) => r.eggs, show: (v: number) => num(v) },
  production: {
    tab: 'Laying %',
    label: 'Laying % per day',
    get: (r: DayRow) => (r.production == null ? 0 : Number(r.production)),
    show: (v: number) => `${v}%`,
  },
  sold: {
    tab: 'Crates sold',
    label: 'Crates sold per day',
    get: (r: DayRow) => r.crates_sold,
    show: (v: number) => num(v),
  },
  deaths: {
    tab: 'Deaths',
    label: 'Deaths and culled birds per day',
    get: (r: DayRow) => r.deaths + r.culled,
    show: (v: number) => num(v),
  },
} as const;
type Key = keyof typeof SERIES;

/** Bars per day for one figure at a time (FR-DSH-06). Hover or tab to read a bar; the table holds the same numbers. */
export function Trend({ rows }: { rows: DayRow[] }) {
  const [at, setAt] = useState<number | null>(null);
  const [k, setK] = useState<Key>('eggs');
  const S = SERIES[k];
  const W = 640,
    H = 170,
    L = 46,
    B = 22;
  const vals = rows.map(S.get);
  const max = Math.max(...vals, 1);
  const step =
    k === 'production'
      ? 25
      : ([1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 20000].find((s) => max / s <= 4) ?? 50000);
  const top = k === 'production' ? 100 : Math.ceil(max / step) * step;
  const bw = (W - L) / Math.max(rows.length, 1);
  const y = (v: number) => 8 + (H - B - 8) * (1 - v / top);
  const r = at == null ? null : rows[at];
  return (
    <div className="trend">
      <div className="tabs" role="tablist" aria-label="Figure to show">
        {(Object.keys(SERIES) as Key[]).map((x) => (
          <button key={x} type="button" role="tab" aria-selected={x === k} className="tab" onClick={() => setK(x)}>
            {SERIES[x].tab}
          </button>
        ))}
      </div>
      <p className="tip" aria-live="polite">
        {r ? (
          <>
            <b>{day(r.day)}</b> {num(r.eggs)} eggs ({cratesText(r.eggs)}),{' '}
            {r.production == null ? 'no laying %' : `${r.production}% laying`}, {num(r.crates_sold)} crates sold (
            {cedis(Number(r.sales_value))}), {num(r.deaths + r.culled)} deaths and culled
          </>
        ) : (
          'Point at a bar to read the day.'
        )}
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={S.label} onMouseLeave={() => setAt(null)}>
        {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map((v) => (
          <g key={v}>
            <line x1={L} x2={W} y1={y(v)} y2={y(v)} className="grid" />
            <text x={L - 6} y={y(v) + 4} textAnchor="end">
              {S.show(v)}
            </text>
          </g>
        ))}
        {rows.map((d, i) => {
          const h = H - B - y(vals[i]);
          const x = L + i * bw + bw * 0.2;
          const w = bw * 0.6;
          const q = Math.min(4, h, w / 2);
          return (
            <g
              key={d.day}
              tabIndex={0}
              onMouseEnter={() => setAt(i)}
              onFocus={() => setAt(i)}
              aria-label={`${day(d.day)}: ${S.show(vals[i])}`}
            >
              <rect x={L + i * bw} y={0} width={bw} height={H} fill="transparent" />
              {h > 0 && (
                <path
                  className={at === i ? 'bar hot' : 'bar'}
                  d={`M${x} ${H - B}v${-(h - q)}q0 ${-q} ${q} ${-q}h${w - 2 * q}q${q} 0 ${q} ${q}v${h - q}z`}
                />
              )}
              {(rows.length <= 16 ? i % 2 === (rows.length - 1) % 2 : i % 5 === (rows.length - 1) % 5) && (
                <text x={L + i * bw + bw / 2} y={H - 6} textAnchor="middle">
                  {d.day.slice(8)}/{d.day.slice(5, 7)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <details>
        <summary>Show as a table</summary>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th className="n">Eggs</th>
                <th className="n">Broken</th>
                <th className="n">Laying %</th>
                <th className="n">Crates sold</th>
                <th className="n">Deaths and culled</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.day}>
                  <td>{day(d.day)}</td>
                  <td className="n">{num(d.eggs)}</td>
                  <td className="n">{num(d.broken)}</td>
                  <td className="n">{d.production == null ? '–' : `${d.production}%`}</td>
                  <td className="n">{num(d.crates_sold)}</td>
                  <td className="n">{num(d.deaths + d.culled)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
