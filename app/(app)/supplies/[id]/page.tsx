import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/action-form';
import { CancelList } from '@/components/cancel-entry';
import { PrintButton } from '@/components/live';
import { Day, Empty, Field, Head, Stat } from '@/components/ui';
import { moveItem, saveItem } from '@/lib/actions';
import { isBoss, pageFor } from '@/lib/auth';
import { clock, day, num, today } from '@/lib/format';

/** The yellow stock card: Date, Particulars, In, Out, Balance, Remarks. */
export default async function StockCard({ params }: { params: Promise<{ id: string }> }) {
  const { db, me } = await pageFor('/supplies');
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [{ data: i }, { data: moves }, { data: rooms }, { data: people }] = await Promise.all([
    db.from('v_item_stock').select('*').eq('id', id).maybeSingle(),
    db.from('item_movements').select('*, rooms(code)').eq('item_id', id).order('move_date').order('id'),
    db.from('rooms').select('id, code').order('block_id').order('sort'),
    db.from('profiles').select('id, full_name'),
  ]);
  if (!i) notFound();
  let bal = 0;
  const name = new Map<string | null, string>(people?.map((p) => [p.id, p.full_name]));
  const cancellable = (moves ?? [])
    .filter((m) => isBoss(me) || (m.recorded_by === me.id && m.move_date === today()))
    .reverse()
    .map((m) => ({
      table: 'item_movements',
      id: m.id,
      what: `${day(m.move_date)}: ${m.direction} ${num(Number(m.quantity))} ${i.unit}${m.particulars ? `, ${m.particulars}` : ''}`,
      who: name.get(m.recorded_by) ?? '',
      at: clock(m.created_at),
    }));
  return (
    <>
      <Head title={`Stock card: ${i.name}`}>
        <PrintButton />
      </Head>
      <div className="stats">
        <Stat label="Balance">
          {num(Number(i.balance))} {i.unit}
        </Stat>
        <Stat label="Minimum stock">{num(Number(i.min_level))}</Stat>
        <Stat label="Cost price">{i.cost_price ?? '–'}</Stat>
      </div>
      <section className="card scroll">
        {moves?.length ? (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Particulars</th>
                <th className="n">In</th>
                <th className="n">Out</th>
                <th className="n">Balance</th>
                <th>Remarks</th>
                <th>By</th>
              </tr>
            </thead>
            <tbody>
              {moves.map((m) => {
                const q = Number(m.quantity);
                bal += m.direction === 'out' ? -q : q;
                return (
                  <tr key={m.id}>
                    <td>
                      <Day d={m.move_date} />
                    </td>
                    <td>
                      {m.particulars}
                      {m.rooms && ` Room ${(m.rooms as { code: string }).code}`}
                      {m.supplier && ` From ${m.supplier}`}
                    </td>
                    <td className="n">{m.direction === 'in' || (m.direction === 'adjust' && q > 0) ? num(q) : ''}</td>
                    <td className="n">
                      {m.direction === 'out' ? num(q) : m.direction === 'adjust' && q < 0 ? num(-q) : ''}
                    </td>
                    <td className="n">
                      <b>{num(bal)}</b>
                    </td>
                    <td>
                      {m.remarks}
                      {m.batch_no && ` Batch ${m.batch_no}`}
                      {m.expiry_date && (
                        <>
                          {' '}
                          Expires <Day d={m.expiry_date} />
                        </>
                      )}
                    </td>
                    <td>{name.get(m.recorded_by)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <Empty>No movements yet. Start by recording what is in the store as &quot;In&quot;.</Empty>
        )}
      </section>
      <CancelList
        rows={cancellable}
        admin={isBoss(me)}
        tables={['item_movements']}
        match={{ item_id: id }}
        describe={(_, r) =>
          `${day(String(r.move_date))}: ${r.direction} ${num(Number(r.quantity))} ${i.unit}${r.particulars ? `, ${r.particulars}` : ''}`
        }
      />
      {true && (
        <div className="two no-print">
          <section className="card">
            <h2>Record a movement</h2>
            <ActionForm action={moveItem} button="Save movement">
              <input type="hidden" name="item_id" value={id} />
              <div className="cols">
                <Field label="Date">
                  <input type="date" name="date" defaultValue={today()} max={today()} />
                </Field>
                <Field label="In or out">
                  <select name="direction">
                    <option value="out">Out</option>
                    <option value="in">In</option>
                    {isBoss(me) && <option value="adjust">Adjust (use − to remove)</option>}
                  </select>
                </Field>
                <Field label={`Quantity (${i.unit})`}>
                  <input name="quantity" inputMode="decimal" required />
                </Field>
                <Field label="Used in room">
                  <select name="room_id">
                    <option value="">Not for one room</option>
                    {rooms?.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.code}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Particulars">
                  <input name="particulars" />
                </Field>
                <Field label="Supplier">
                  <input name="supplier" />
                </Field>
                <Field label="Batch number">
                  <input name="batch_no" />
                </Field>
                <Field label="Expiry date">
                  <input type="date" name="expiry_date" />
                </Field>
                <Field label="Remarks">
                  <input name="remarks" />
                </Field>
              </div>
            </ActionForm>
          </section>
          {isBoss(me) && (
            <section className="card">
              <h2>Item details</h2>
              <ActionForm action={saveItem} button="Save item" reset={false}>
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="category" value={i.category} />
                <div className="cols">
                  <Field label="Name">
                    <input name="name" defaultValue={i.name} required />
                  </Field>
                  <Field label="Counted in">
                    <input name="unit" defaultValue={i.unit} />
                  </Field>
                  <Field label="Cost price (GH₵)">
                    <input name="cost_price" inputMode="decimal" defaultValue={i.cost_price ?? ''} />
                  </Field>
                  <Field label="Warn me at">
                    <input name="min_level" inputMode="decimal" defaultValue={i.min_level} />
                  </Field>
                  <Field label="Days eggs must not be sold" hint="From the label or the vet">
                    <input name="egg_withdrawal_days" inputMode="numeric" defaultValue={i.egg_withdrawal_days} />
                  </Field>
                </div>
              </ActionForm>
            </section>
          )}
        </div>
      )}
    </>
  );
}
