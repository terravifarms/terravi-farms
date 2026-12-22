import { ActionForm } from '@/components/action-form';
import { CancelList } from '@/components/cancel-entry';
import { Crates, DateBar, Empty, Field, Head } from '@/components/ui';
import { adjustEggs, closeDay, gradeEggs } from '@/lib/actions';
import { isBoss, pageFor } from '@/lib/auth';
import { clock, num, pickDate, today } from '@/lib/format';

export default async function Stock({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { db, me } = await pageFor('/stock');
  const date = pickDate((await searchParams).date);
  const [{ data }, { data: sizes }, { data: out }, { data: closed }, { data: adj }, { data: s }, { data: sorted }] =
    await Promise.all([
      db.rpc('egg_day', { p_date: date }).single(),
      db.from('v_stock_by_size').select('*').order('sort'),
      db
        .from('v_sales')
        .select('id, buyer, crates, bonus_crates, loose_eggs, eggs_out')
        .eq('released_on', date)
        .eq('status', 'released')
        .order('id'),
      db.from('day_closings').select('*').eq('close_date', date).maybeSingle(),
      db.from('egg_adjustments').select('id, eggs, reason, note, recorded_by, created_at').eq('adjust_date', date),
      db.from('settings').select('crate_size').single(),
      db.from('egg_gradings').select('id, eggs, size_id, recorded_by, created_at').eq('graded_on', date),
    ]);
  const sizeName = new Map((sizes ?? []).map((z) => [z.id, z.name]));
  const mayCancel = (by: string | null) => isBoss(me) || (by === me.id && date === today());
  const cancellable = [
    ...(sorted ?? [])
      .filter((g) => mayCancel(g.recorded_by))
      .map((g) => ({
        table: 'egg_gradings',
        id: g.id,
        what: `${num(g.eggs)} eggs sorted as ${sizeName.get(g.size_id) ?? ''}`,
        at: clock(g.created_at),
      })),
    ...(adj ?? [])
      .filter((a) => mayCancel(a.recorded_by))
      .map((a) => ({
        table: 'egg_adjustments',
        id: a.id,
        what: `Stock ${a.reason}: ${num(a.eggs)} eggs, ${a.note}`,
        at: clock(a.created_at),
      })),
  ];
  const d = data as {
    opening: number;
    collected: number;
    broken: number;
    adjusted: number;
    taken: number;
    closing: number;
  };
  const cs = s?.crate_size ?? 30;
  const qty = (
    <>
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="crate_size" value={cs} />
      <Field label="Crates">
        <input name="crates" inputMode="numeric" defaultValue="0" />
      </Field>
      <Field label="Loose eggs">
        <input name="loose" inputMode="numeric" defaultValue="0" />
      </Field>
    </>
  );
  const named = (sizes ?? []).filter((z): z is typeof z & { id: number } => z.id != null);
  return (
    <>
      <Head title="Egg stock">
        <DateBar date={date} />
      </Head>
      <div className="two">
        <section className="card">
          <h2>Crates left</h2>
          <table className="ledger">
            <tbody>
              <tr>
                <td>Previous (left from the day before)</td>
                <td>
                  <Crates eggs={d.opening} />
                </td>
              </tr>
              <tr>
                <td>Collected, all blocks</td>
                <td>
                  <Crates eggs={d.collected} />
                </td>
              </tr>
              {adj?.map((a) => (
                <tr key={a.id}>
                  <td>
                    {a.reason.replace('_', ' ')}: {a.note}
                  </td>
                  <td>
                    <Crates eggs={a.eggs} />
                  </td>
                </tr>
              ))}
              <tr className="total">
                <td>Grand total</td>
                <td>
                  <Crates eggs={d.opening + d.collected + d.adjusted} />
                </td>
              </tr>
              {out?.map((x) => (
                <tr key={x.id}>
                  <td>Taken: {x.buyer}</td>
                  <td>
                    {num(x.crates)}
                    {x.bonus_crates > 0 && ` plus ${x.bonus_crates}`} crates
                    {x.loose_eggs > 0 && ` + ${x.loose_eggs} eggs`}
                  </td>
                </tr>
              ))}
              <tr className="total">
                <td>Crates left</td>
                <td>
                  <Crates eggs={d.closing} big />
                </td>
              </tr>
            </tbody>
          </table>
          <p className="empty">
            {num(d.broken)} broken eggs were recorded on this day. They are kept apart from these figures.
          </p>
        </section>
        <section className="card">
          <h2>In the store now, by size</h2>
          <table>
            <tbody>
              {sizes?.map((z) => (
                <tr key={z.name}>
                  <td>{z.name}</td>
                  <td className="n">
                    <Crates eggs={z.eggs ?? 0} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {true && (
            <>
              <h2 style={{ marginTop: '1rem' }}>Record sorted eggs</h2>
              <ActionForm action={gradeEggs} button="Save sorted eggs">
                <div className="cols">
                  <Field label="Size">
                    <select name="size_id">
                      {named.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {qty}
                </div>
              </ActionForm>
            </>
          )}
        </section>
      </div>
      {isBoss(me) ? (
        <div className="two">
          <section className="card">
            <h2>Count and close the day</h2>
            {closed ? (
              <p>
                Closed. Counted <Crates eggs={closed.counted_eggs} />
                {closed.difference ? (
                  <span className="bad">
                    , {closed.difference > 0 ? '+' : ''}
                    {closed.difference} eggs different
                  </span>
                ) : (
                  ', same as the system'
                )}
                . {closed.note}
              </p>
            ) : (
              <>
                <p className="empty">Count the crates in the store. Closing locks the day for workers.</p>
                <ActionForm
                  action={closeDay}
                  button="Close the day"
                  confirm="Close this day? Workers can no longer change it."
                  reset={false}
                >
                  <div className="cols">
                    {qty}
                    <Field label="Note, if the count differs">
                      <input name="note" />
                    </Field>
                  </div>
                </ActionForm>
              </>
            )}
          </section>
          <section className="card">
            <h2>Adjust the stock</h2>
            <p className="empty">Only for eggs that did not come from a collection or leave in a sale.</p>
            <ActionForm action={adjustEggs} button="Save adjustment">
              <div className="cols">
                <Field label="Add or remove">
                  <select name="direction">
                    <option value="out">Remove</option>
                    <option value="in">Add</option>
                  </select>
                </Field>
                {qty}
                <Field label="Reason">
                  <select name="reason">
                    <option value="damaged">Damaged in the store</option>
                    <option value="own_use">Own use</option>
                    <option value="bought_in">Bought in</option>
                    <option value="count_correction">Count correction</option>
                    <option value="opening">Opening stock</option>
                  </select>
                </Field>
                <Field label="Egg size">
                  <select name="size_id">
                    <option value="">Unsorted</option>
                    {named.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Note">
                  <input name="note" required />
                </Field>
              </div>
            </ActionForm>
          </section>
        </div>
      ) : (
        date > today() && <Empty> </Empty>
      )}
      <CancelList
        rows={cancellable}
        admin={isBoss(me)}
        tables={['egg_gradings', 'egg_adjustments']}
        date={date}
        describe={(t, r) =>
          t === 'egg_gradings'
            ? `${num(Number(r.eggs))} eggs sorted as ${sizeName.get(Number(r.size_id)) ?? ''}`
            : `Stock ${r.reason}: ${num(Number(r.eggs))} eggs, ${r.note}`
        }
      />
    </>
  );
}
