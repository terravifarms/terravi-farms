import Link from 'next/link';
import { ActionForm } from '@/components/action-form';
import { Day, Field, Head } from '@/components/ui';
import { saveItem } from '@/lib/actions';
import { isBoss, pageFor } from '@/lib/auth';
import { num } from '@/lib/format';

export default async function Supplies() {
  const { db, me } = await pageFor('/supplies');
  const { data } = await db.from('v_item_stock').select('*').eq('active', true).order('category').order('name');
  return (
    <>
      <Head title="Supplies" />
      <section className="card scroll">
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th>Type</th>
              <th className="n">Balance</th>
              <th className="n">Minimum</th>
              <th>Next expiry</th>
            </tr>
          </thead>
          <tbody>
            {data?.map((i) => (
              <tr key={i.id}>
                <td>
                  <Link href={`/supplies/${i.id}`}>{i.name}</Link>
                </td>
                <td>{i.category}</td>
                <td className="n">
                  {num(Number(i.balance))} {i.unit}{' '}
                  {i.min_level > 0 && Number(i.balance) <= Number(i.min_level) && <span className="tag no">low</span>}
                </td>
                <td className="n">{num(Number(i.min_level))}</td>
                <td>
                  <Day d={i.next_expiry} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {isBoss(me) && (
        <section className="card">
          <h2>Add an item</h2>
          <ActionForm action={saveItem} button="Add item">
            <ItemFields />
          </ActionForm>
        </section>
      )}
    </>
  );
}
function ItemFields() {
  return (
    <div className="cols">
      <Field label="Name">
        <input name="name" required />
      </Field>
      <Field label="Type">
        <select name="category">
          {['feed', 'medicine', 'vaccine', 'vitamin', 'packaging', 'other'].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </Field>
      <Field label="Counted in">
        <input name="unit" placeholder="bag, bottle, dose" required />
      </Field>
      <Field label="Cost price (GH₵)">
        <input name="cost_price" inputMode="decimal" />
      </Field>
      <Field label="Warn me at">
        <input name="min_level" inputMode="decimal" defaultValue="0" />
      </Field>
      <Field label="Days eggs must not be sold" hint="From the label or the vet">
        <input name="egg_withdrawal_days" inputMode="numeric" defaultValue="0" />
      </Field>
    </div>
  );
}
