import Link from 'next/link';
import { Day, Empty, Head } from '@/components/ui';
import { CustomerForm } from '@/components/customer-form';
import { isBoss, pageFor } from '@/lib/auth';
import { cedis, num } from '@/lib/format';

export default async function Customers() {
  const { db, me } = await pageFor('/customers');
  const { data } = await db
    .from('v_customer_balances')
    .select('*')
    .eq('active', true)
    .order('balance', { ascending: false });
  return (
    <>
      <Head title="Customers" />
      <section className="card scroll">
        {data?.length ? (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Phone</th>
                <th>Type</th>
                <th className="n">Crates taken</th>
                <th>Last sale</th>
                <th className="n">Owes</th>
              </tr>
            </thead>
            <tbody>
              {data.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link href={`/customers/${c.id}`}>{c.name}</Link>{' '}
                    {c.credit_allowed && <span className="tag">credit</span>}
                  </td>
                  <td>{c.phone}</td>
                  <td>{c.type}</td>
                  <td className="n">{num(c.crates_taken)}</td>
                  <td>
                    <Day d={c.last_sale} />
                  </td>
                  <td className="n">
                    {cedis(c.balance)}
                    {c.unpriced_sales > 0 && (
                      <>
                        <br />
                        <span className="bad">+ {c.unpriced_sales} without price</span>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>Add the regular buyers first. Walk-in buyers do not need a record.</Empty>
        )}
      </section>
      {true && (
        <section className="card">
          <h2>Add a customer</h2>
          <CustomerForm boss={isBoss(me)} />
        </section>
      )}
    </>
  );
}
