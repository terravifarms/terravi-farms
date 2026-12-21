import { ActionForm } from '@/components/action-form';
import { Empty, Field, Head } from '@/components/ui';
import { confirmPayment } from '@/lib/actions';
import { isBoss, pageFor } from '@/lib/auth';
import { cedis, stamp } from '@/lib/format';

const HOW: Record<string, string> = { cash: 'Cash', momo: 'Mobile Money', bank: 'Bank transfer', cheque: 'Cheque' };
export default async function Payments() {
  const { db, me } = await pageFor('/payments');
  const can = me.can_confirm_payments || isBoss(me);
  const [{ data }, { data: people }] = await Promise.all([
    db.from('payments').select('*, customers(name), sales(buyer_name)').order('id', { ascending: false }).limit(200),
    db.from('profiles').select('id, full_name'),
  ]);
  const name = new Map<string | null, string>(people?.map((p) => [p.id, p.full_name]));
  const wait = (data ?? []).filter((p) => p.status === 'reported');
  const who = (p: { customers: unknown; sales: unknown }) =>
    (p.customers as { name: string } | null)?.name ?? (p.sales as { buyer_name: string } | null)?.buyer_name ?? 'Buyer';
  return (
    <>
      <Head title="Payments" />
      <section className="card">
        <h2>Waiting for confirmation ({wait.length})</h2>
        <p className="empty">
          Open your own MoMo or bank messages and check the amount and the transaction ID. Do not rely on a screenshot
          from the buyer.
        </p>
        {wait.length ? (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Buyer</th>
                  <th className="n">Amount</th>
                  <th>Paid by</th>
                  <th>Transaction ID</th>
                  <th>Recorded</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {wait.map((p) => (
                  <tr key={p.id}>
                    <td>
                      {who(p)}
                      {p.sale_id && <span className="empty"> sale {p.sale_id}</span>}
                    </td>
                    <td className="n">
                      <b>{cedis(p.amount)}</b>
                    </td>
                    <td>{HOW[p.method]}</td>
                    <td>{p.reference ?? '–'}</td>
                    <td>
                      {name.get(p.reported_by)}
                      <br />
                      <span className="empty">{stamp(p.created_at)}</span>
                    </td>
                    <td>
                      {can && (
                        <>
                          <ActionForm action={confirmPayment} button="Money received">
                            <input type="hidden" name="id" value={p.id} />
                            <input type="hidden" name="ok" value="yes" />
                          </ActionForm>
                          <details>
                            <summary>Not received</summary>
                            <ActionForm action={confirmPayment} button="Reject" tone="danger">
                              <input type="hidden" name="id" value={p.id} />
                              <Field label="Reason">
                                <input name="reason" required />
                              </Field>
                            </ActionForm>
                          </details>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>No payments are waiting.</Empty>
        )}
      </section>
      <section className="card scroll">
        <h2>Done</h2>
        <table>
          <thead>
            <tr>
              <th>Buyer</th>
              <th className="n">Amount</th>
              <th>Paid by</th>
              <th>Transaction ID</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            {data
              ?.filter((p) => p.status !== 'reported')
              .map((p) => (
                <tr key={p.id}>
                  <td>{who(p)}</td>
                  <td className="n">{cedis(p.amount)}</td>
                  <td>{HOW[p.method]}</td>
                  <td>{p.reference ?? '–'}</td>
                  <td>
                    <span className={`tag ${p.status === 'confirmed' ? 'ok' : 'no'}`}>{p.status}</span>{' '}
                    {name.get(p.confirmed_by)}
                    {p.reject_reason && `: ${p.reject_reason}`}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
