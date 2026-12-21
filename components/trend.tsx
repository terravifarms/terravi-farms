'use client';
import { useState } from 'react';
import { cratesText, day, num } from '@/lib/format';

type Row = { day: string; eggs: number; broken: number; sold_eggs: number; mortality: number };
/** Eggs per day: one series, one colour. Hover or tab to read a bar; the table holds the same numbers. */
export function Trend({ rows }: { rows: Row[] }) {
  const [at, setAt] = useState<number | null>(null);
  const W = 640,
    H = 170,
    L = 46,
    B = 22;
  const max = Math.max(...rows.map((r) => r.eggs), 1);
  const step = [100, 250, 500, 1000, 2500, 5000, 10000, 20000].find((s) => max / s <= 4) ?? 50000;
  const top = Math.ceil(max / step) * step;
  const bw = (W - L) / rows.length;
  const y = (v: number) => 8 + (H - B - 8) * (1 - v / top);
  const r = at == null ? null : rows[at];
  return (
    <div className="trend">
      <p className="tip" aria-live="polite">
        {r ? (
          <>
            <b>{day(r.day)}</b> {num(r.eggs)} eggs ({cratesText(r.eggs)}), {num(r.broken)} broken, {num(r.mortality)}{' '}
            deaths
          </>
        ) : (
          'Point at a bar to read the day.'
        )}
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Eggs collected per day" onMouseLeave={() => setAt(null)}>
        {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map((v) => (
          <g key={v}>
            <line x1={L} x2={W} y1={y(v)} y2={y(v)} className="grid" />
            <text x={L - 6} y={y(v) + 4} textAnchor="end">
              {num(v)}
            </text>
          </g>
        ))}
        {rows.map((d, i) => {
          const h = H - B - y(d.eggs);
          const x = L + i * bw + bw * 0.2;
          const w = bw * 0.6;
          const q = Math.min(4, h);
          return (
            <g
              key={d.day}
              tabIndex={0}
              onMouseEnter={() => setAt(i)}
              onFocus={() => setAt(i)}
              aria-label={`${day(d.day)}: ${num(d.eggs)} eggs`}
            >
              <rect x={L + i * bw} y={0} width={bw} height={H} fill="transparent" />
              {h > 0 && (
                <path
                  className={at === i ? 'bar hot' : 'bar'}
                  d={`M${x} ${H - B}v${-(h - q)}q0 ${-q} ${q} ${-q}h${w - 2 * q}q${q} 0 ${q} ${q}v${h - q}z`}
                />
              )}
              {i % 2 === (rows.length - 1) % 2 && (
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
                <th className="n">Eggs taken</th>
                <th className="n">Deaths</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.day}>
                  <td>{day(d.day)}</td>
                  <td className="n">{num(d.eggs)}</td>
                  <td className="n">{num(d.broken)}</td>
                  <td className="n">{num(d.sold_eggs)}</td>
                  <td className="n">{num(d.mortality)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
