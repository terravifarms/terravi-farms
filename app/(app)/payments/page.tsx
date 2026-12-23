import { ActionForm } from '@/components/action-form';
import { DateBar, Empty, Field, Head, Stat } from '@/components/ui';
import { confirmPayment } from '@/lib/actions';
import { isBoss, pageFor } from '@/lib/auth';
import { cedis, clock, day, pickDate, stamp, today } from '@/lib/format';

const HOW: Record<string, string> = { cash: 'Cash', momo: 'Mobile Money', bank: 'Bank transfer', cheque: 'Cheque' };
export default async function Payments({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { db, me } = await pageFor('/payments');
  const date = pickDate((await searchParams).date);
  const can = me.can_confirm_payments || isBoss(me);
  // FR-PAY-07: the cash each person took in on the day, which they hand over at the end of it
  let cashQ = db
    .from('payments')
    .select('id, amount, reported_by, created_at, sale_id, customers(name), sales(buyer_name)')
    .eq('method', 'cash')
    .eq('paid_on', date)
    .neq('status', 'rejected')
    .order('created_at');
  if (!isBoss(me)) cashQ = cashQ.eq('reported_by', me.id);
  const [{ data }, { data: people }, { data: cash }] = await Promise.all([
    db.from('payments').select('*, customers(name), sales(buyer_name)').order('id', { ascending: false }).limit(200),
    db.from('profiles').select('id, full_name'),
    cashQ,
  ]);
  const name = new Map<string | null, string>(people?.map((p) => [p.id, p.full_name]));
  const wait = (data ?? []).filter((p) => p.status === 'reported');
  const who = (p: { customers: unknown; sales: unknown }) =>
    (p.customers as { name: string } | null)?.name ?? (p.sales as { buyer_name: string } | null)?.buyer_name ?? 'Buyer';
  return (
    <>
      <Head title="Payments">
        <DateBar date={date} />
      </Head>
      <section className="card">
        <h2>
          Cash to hand over{date === today() ? ' today' : `, ${day(date)}`}
          {!isBoss(me) && ' (yours)'}
        </h2>
        {cash?.length ? (
          <>
            <div className="stats">
              {[...new Set(cash.map((c) => c.reported_by))].map((who) => {
                const mine = cash.filter((c) => c.reported_by === who);
                return (
                  <Stat key={who ?? ''} label={name.get(who) ?? 'Not known'} note={`${mine.length} cash payment(s)`}>
                    {cedis(mine.reduce((t, c) => t + Number(c.amount), 0))}
                  </Stat>
                );
              })}
            </div>
            <details>
              <summary>Show each payment</summary>
              <table>
                <tbody>
                  {cash.map((c) => (
                    <tr key={c.id}>
                      <td>{clock(c.created_at)}</td>
                      <td>
                        {who(c)}
                        {c.sale_id && <span className="empty"> sale {c.sale_id}</span>}
                      </td>
                      {isBoss(me) && <td className="empty">{name.get(c.reported_by)}</td>}
                      <td className="n">{cedis(Number(c.amount))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
            <p className="empty">
              Count the cash with the person before they leave. If it is short, check the sales and payments of the day
              here.
            </p>
          </>
        ) : (
          <Empty>No cash was taken{date === today() ? ' today' : ' that day'}.</Empty>
        )}
      </section>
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
