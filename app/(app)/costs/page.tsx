import { Fragment } from 'react';
import { PeriodBar } from '@/components/money';
import { Empty, Head, Stat } from '@/components/ui';
import { pageFor } from '@/lib/auth';
import { cedis, day, num, today } from '@/lib/format';
import { period } from '@/lib/money';

type Costs = {
  used: { category: string; name: string; unit: string; qty: number; value: number; no_cost: boolean }[];
  used_total: number;
  wages: number;
  other: { category: string; value: number }[];
  other_total: number;
  birds_bought: number;
  total: number;
  eggs: number;
  crates: number;
  per_crate: number | null;
  sold_value: number;
  sold_crates: number;
  price_per_crate: number | null;
  feed_kg: number;
  feed_g_per_bird: number | null;
  flocks: {
    flock_id: number;
    batch: string;
    stage: string;
    room: string;
    block: string;
    bird_days: number;
    eggs: number;
    cost: number;
    income: number;
  }[];
};

/** Farm costs (SRS 5.19): what one crate costs and earns (BR-16). */
export default async function FarmCosts({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { db } = await pageFor('/costs');
  const p = period(await searchParams, today());
  const { data } = await db.rpc('farm_costs', { p_from: p.from, p_to: p.to });
  const c = data as unknown as Costs | null;
  const span = p.from === p.to ? day(p.from) : `${day(p.from)} to ${day(p.to)}`;
  const earned = c?.price_per_crate != null && c.per_crate != null ? c.price_per_crate - c.per_crate : null;
  const blocks = new Map<string, { cost: number; income: number; eggs: number }>();
  for (const f of c?.flocks ?? []) {
    const b = blocks.get(f.block) ?? { cost: 0, income: 0, eggs: 0 };
    blocks.set(f.block, { cost: b.cost + f.cost, income: b.income + f.income, eggs: b.eggs + f.eggs });
  }
  return (
    <>
      <Head title="Farm costs" />
      <PeriodBar kind={p.kind} at={p.at} />
      {!c ? (
        <Empty>No figures for this period.</Empty>
      ) : (
        <>
          <div className="stats">
            <Stat label="Cost of one crate" note={span}>
              {c.per_crate == null ? '–' : cedis(c.per_crate)}
            </Stat>
            <Stat label="Selling price per crate" note={`${num(c.sold_crates)} crates sold`}>
              {c.price_per_crate == null ? '–' : cedis(c.price_per_crate)}
            </Stat>
            <Stat label="Money earned per crate" tone={earned != null && earned < 0 ? 'bad' : undefined}>
              {earned == null ? '–' : cedis(earned)}
            </Stat>
            <Stat label="Feed per bird a day" note={`${num(Number(c.feed_kg))} kg in all`}>
              {c.feed_g_per_bird == null ? '–' : `${c.feed_g_per_bird} g`}
            </Stat>
          </div>
          <section className="card scroll">
            <h2>What the eggs cost, {span}</h2>
            <table>
              <tbody>
                {c.used.map((u) => (
                  <tr key={u.name}>
                    <td>
                      {u.name}{' '}
                      <small className="empty">
                        {num(Number(u.qty))} {u.unit} used
                      </small>
                      {u.no_cost && <span className="tag wait">No cost yet</span>}
                    </td>
                    <td className="n">{cedis(u.value)}</td>
                  </tr>
                ))}
                <tr className="total">
                  <td>Supplies used, at their cost</td>
                  <td className="n">{cedis(c.used_total)}</td>
                </tr>
                <tr>
                  <td>Share of wages and the farm&apos;s SSNIT</td>
                  <td className="n">{cedis(c.wages)}</td>
                </tr>
                {c.other.map((o) => (
                  <tr key={o.category}>
                    <td>{o.category}</td>
                    <td className="n">{cedis(o.value)}</td>
                  </tr>
                ))}
                <tr className="total">
                  <td>Total cost</td>
                  <td className="n">{cedis(c.total)}</td>
                </tr>
                <tr>
                  <td>Crates collected</td>
                  <td className="n">{num(Number(c.crates))}</td>
                </tr>
                <tr className="total">
                  <td>Cost of one crate (total ÷ crates)</td>
                  <td className="n">{c.per_crate == null ? '–' : cedis(c.per_crate)}</td>
                </tr>
              </tbody>
            </table>
            <p className="empty">
              Supplies count when they leave the store, at their last cost. Add the cost on the stock card, or buy them
              through Expenses, so none shows “No cost yet”.
              {Number(c.birds_bought) > 0 &&
                ` Birds bought (${cedis(c.birds_bought)}) are kept apart, not in the crate cost.`}
            </p>
          </section>
          <section className="card scroll">
            <h2>Each block and flock</h2>
            <p className="empty">Costs are shared by the number of birds each day; egg money by the eggs collected.</p>
            <table>
              <thead>
                <tr>
                  <th>Block / room</th>
                  <th className="n">Crates</th>
                  <th className="n">Cost</th>
                  <th className="n">Egg money</th>
                  <th className="n">Earned</th>
                </tr>
              </thead>
              <tbody>
                {[...blocks.entries()].map(([b, t]) => (
                  <Fragment key={b}>
                    <tr className="total">
                      <td>Block {b}</td>
                      <td className="n">{num(Math.floor(t.eggs / 30))}</td>
                      <td className="n">{cedis(t.cost)}</td>
                      <td className="n">{cedis(t.income)}</td>
                      <td className="n">{cedis(t.income - t.cost)}</td>
                    </tr>
                    {c.flocks
                      .filter((f) => f.block === b)
                      .map((f) => (
                        <tr key={f.flock_id}>
                          <td>
                            {f.room}
                            {f.stage !== 'laying' && <span className="tag">Growing: cost kept until laying</span>}
                          </td>
                          <td className="n">{num(Math.floor(f.eggs / 30))}</td>
                          <td className="n">{cedis(f.cost)}</td>
                          <td className="n">{cedis(f.income)}</td>
                          <td className="n">{cedis(f.income - f.cost)}</td>
                        </tr>
                      ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </>
  );
}
