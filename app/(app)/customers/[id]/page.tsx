import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/action-form';
import { CustomerForm } from '@/components/customer-form';
import { PrintButton } from '@/components/live';
import { Day, Field, Head, Stat } from '@/components/ui';
import { recordPayment } from '@/lib/actions';
import { isBoss, pageFor } from '@/lib/auth';
import { cedis, num } from '@/lib/format';

export default async function Statement({ params }: { params: Promise<{ id: string }> }) {
  const { db, me } = await pageFor('/customers');
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [{ data: c }, { data: sales }, { data: pays }] = await Promise.all([
    db.from('v_customer_balances').select('*').eq('id', id).maybeSingle(),
    db.from('v_sales').select('*').eq('customer_id', id).neq('status', 'void'),
    db.from('payments').select('*').eq('customer_id', id).neq('status', 'rejected'),
  ]);
  if (!c) notFound();
  const lines = [
    ...(sales ?? []).map((s) => ({
      d: s.sale_date,
      t: s.created_at,
      what: `${num(s.crates)}${s.bonus_crates ? ` plus ${s.bonus_crates}` : ''} crates${s.status !== 'released' ? ' (not released yet)' : s.purpose === 'gift' ? ' (gift)' : s.purpose === 'farm_expense' ? ' (farm expense)' : ''}`,
      owe: s.status === 'released' && ['sale', 'loan'].includes(s.purpose) ? s.total_amount : 0,
      paid: 0,
      missing: s.unpriced,
    })),
    ...(pays ?? []).map((p) => ({
      d: p.paid_on,
      t: p.created_at,
      what: `Payment by ${p.method}${p.reference ? ` ${p.reference}` : ''}${p.status === 'reported' && p.method !== 'cash' ? ' (waiting for confirmation, not counted)' : ''}`,
      owe: 0,
      paid: p.status === 'confirmed' || p.method === 'cash' ? Number(p.amount) : 0,
      missing: false,
    })),
  ].sort((a, b) => a.t.localeCompare(b.t));
  let run = Number(c.opening_balance);
  return (
    <>
      <Head title={c.name}>
        <PrintButton />
      </Head>
      <div className="stats">
        <Stat label="Owes now" tone={Number(c.balance) > 0 ? 'warn' : undefined}>
          {cedis(c.balance)}
        </Stat>
        <Stat label="Crates taken">{num(c.crates_taken)}</Stat>
        <Stat label="Sales without a price">{c.unpriced_sales}</Stat>
        <Stat label="Credit" note={c.credit_limit ? `Limit ${cedis(c.credit_limit)}` : undefined}>
          {c.credit_allowed ? 'Allowed' : 'Not allowed'}
        </Stat>
      </div>
      <section className="card scroll">
        <h2>Statement</h2>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Detail</th>
              <th className="n">Amount</th>
              <th className="n">Paid</th>
              <th className="n">Balance</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td />
              <td>Brought forward from the old books</td>
              <td />
              <td />
              <td className="n">{cedis(run)}</td>
            </tr>
            {lines.map((l, i) => {
              run += Number(l.owe ?? 0) - l.paid;
              return (
                <tr key={i}>
                  <td>
                    <Day d={l.d} />
                  </td>
                  <td>{l.what}</td>
                  <td className="n">{l.missing ? <span className="bad">No price</span> : l.owe ? cedis(l.owe) : ''}</td>
                  <td className="n">{l.paid ? cedis(l.paid) : ''}</td>
                  <td className="n">{cedis(run)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      {true && (
        <div className="two no-print">
          <section className="card">
            <h2>Record a payment</h2>
            <ActionForm action={recordPayment} button="Record payment">
              <input type="hidden" name="customer_id" value={id} />
              <div className="cols">
                <Field label="Amount (GH₵)">
                  <input name="amount" inputMode="decimal" required />
                </Field>
                <Field label="Paid by">
                  <select name="method">
                    <option value="momo">Mobile Money</option>
                    <option value="cash">Cash</option>
                    <option value="bank">Bank transfer</option>
                    <option value="cheque">Cheque</option>
                  </select>
                </Field>
                <Field label="Transaction ID" hint="Not needed for cash">
                  <input name="reference" />
                </Field>
              </div>
            </ActionForm>
          </section>
          {isBoss(me) && (
            <section className="card">
              <h2>Details</h2>
              <CustomerForm c={c} boss />
            </section>
          )}
        </div>
      )}
    </>
  );
}
