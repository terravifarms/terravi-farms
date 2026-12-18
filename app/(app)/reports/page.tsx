import { PrintButton } from '@/components/live';
import { Crates, DateBar, Head } from '@/components/ui';
import { pageFor } from '@/lib/auth';
import { cratesText, day, num, pct, pickDate, today } from '@/lib/format';

export default async function Reports({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { db } = await pageFor('/reports');
  const date = pickDate((await searchParams).date);
  const [{ data: rooms }, { data: slots }, { data: entries }, { data }, { data: out }] = await Promise.all([
    db.rpc('room_day', { p_date: date }),
    db.from('collection_slots').select('id, label').order('slot_time'),
    db.from('egg_collections').select('room_id, slot_id, eggs, broken').eq('collect_date', date),
    db.rpc('egg_day', { p_date: date }).single(),
    db.from('v_sales').select('crates, bonus_crates').eq('released_on', date).eq('status', 'released'),
  ]);
  type R = {
    room_id: number;
    room_code: string;
    block_code: string;
    birds: number;
    eggs: number;
    broken: number;
    production: number | null;
    stage: string;
  };
  const list = ((rooms ?? []) as R[]).filter((r) => r.stage === 'laying' || r.eggs > 0);
  const blocks = [...new Set(list.map((r) => r.block_code))];
  const d = data as { opening: number; collected: number; adjusted: number; taken: number; closing: number };
  const cell = (r: number, s: number) => entries?.find((e) => e.room_id === r && e.slot_id === s);
  return (
    <>
      <Head title={`Daily egg report, ${day(date)}`}>
        <DateBar date={date} />
        <PrintButton />
      </Head>
      <section className="card scroll">
        <table>
          <thead>
            <tr>
              <th>Room</th>
              <th className="n">Birds</th>
              {slots?.map((s) => (
                <th className="n" key={s.id}>
                  {s.label}
                </th>
              ))}
              <th className="n">Total</th>
              <th className="n">Broken</th>
              <th className="n">Production</th>
            </tr>
          </thead>
          {blocks.map((b) => {
            const x = list.filter((r) => r.block_code === b);
            const eggs = x.reduce((t, r) => t + r.eggs, 0);
            return (
              <tbody key={b}>
                {x.map((r) => (
                  <tr key={r.room_id}>
                    <td>{r.room_code}</td>
                    <td className="n">{num(r.birds)}</td>
                    {slots?.map((s) => (
                      <td className="n" key={s.id}>
                        {cell(r.room_id, s.id)?.eggs ?? ''}
                      </td>
                    ))}
                    <td className="n">
                      <b>{num(r.eggs)}</b>
                    </td>
                    <td className="n">{r.broken || ''}</td>
                    <td className="n">{pct(r.production)}</td>
                  </tr>
                ))}
                <tr className="total">
                  <td colSpan={2 + (slots?.length ?? 0)}>
                    Block {b}: {cratesText(eggs)}
                  </td>
                  <td className="n">{num(eggs)}</td>
                  <td className="n">{num(x.reduce((t, r) => t + r.broken, 0))}</td>
                  <td />
                </tr>
              </tbody>
            );
          })}
        </table>
      </section>
      <section className="card">
        <h2>Crates</h2>
        <table className="ledger">
          <tbody>
            <tr>
              <td>Previous</td>
              <td>
                <Crates eggs={d.opening} />
              </td>
            </tr>
            <tr>
              <td>Grand total of all blocks + previous</td>
              <td>
                <Crates eggs={d.opening + d.collected + d.adjusted} />
              </td>
            </tr>
            <tr>
              <td>
                Crates taken:{' '}
                {out?.map((o) => `${o.crates}${o.bonus_crates ? ` plus ${o.bonus_crates}` : ''}`).join(', ') || 'none'}
              </td>
              <td>
                <Crates eggs={d.taken} />
              </td>
            </tr>
            <tr className="total">
              <td>Crates left</td>
              <td>
                <Crates eggs={d.closing} big />
              </td>
            </tr>
          </tbody>
        </table>
      </section>
      <section className="card no-print">
        <h2>Download for Excel</h2>
        <form action="/api/export" className="inline">
          <label className="field">
            <span>Report</span>
            <select name="type">
              <option value="sales">Sales</option>
              <option value="eggs">Egg collection</option>
              <option value="birds">Bird records</option>
              <option value="debtors">Who owes money</option>
              <option value="payments">Payments</option>
              <option value="supplies">Supplies movements</option>
              <option value="water">Water readings</option>
              <option value="activity">Who did what</option>
            </select>
          </label>
          <label className="field">
            <span>From</span>
            <input type="date" name="from" defaultValue={`${today().slice(0, 7)}-01`} />
          </label>
          <label className="field">
            <span>To</span>
            <input type="date" name="to" defaultValue={today()} />
          </label>
          <button className="btn">Download</button>
        </form>
      </section>
    </>
  );
}
