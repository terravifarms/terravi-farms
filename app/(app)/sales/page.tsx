import Link from 'next/link';
import { ActionForm } from '@/components/action-form';
import { DateBar, Day, Empty, Field, Head, Stat } from '@/components/ui';
import { priceItem, recordPayment, releaseSale, voidSale } from '@/lib/actions';
import { isBoss, pageFor } from '@/lib/auth';
import { cedis, day, num, today } from '@/lib/format';
import { Unsent } from '@/components/unsent';

const TAG = {
  released: ['ok', 'Released'],
  awaiting_payment: ['wait', 'Waiting for payment'],
  void: ['no', 'Cancelled'],
} as const;
export default async function Sales({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; show?: string; date?: string }>;
}) {
  const { db, me } = await pageFor('/sales');
  const q = await searchParams;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(q.month ?? '') ? q.month! : today().slice(0, 7);
  const all = q.show === 'unpriced' || q.show === 'waiting';
  // One day (FR-RPT-05), or a whole month when no day is chosen
  const one = /^\d{4}-\d{2}-\d{2}$/.test(q.date ?? '') && q.date! <= today() ? q.date! : null;
  const next = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 1)).toISOString().slice(0, 10);
  let sel = db
    .from('v_sales')
    .select('*')
    .order('sale_date', { ascending: false })
    .order('id', { ascending: false })
    .limit(500);
  sel =
    q.show === 'unpriced'
      ? sel.eq('unpriced', true)
      : q.show === 'waiting'
        ? sel.eq('status', 'awaiting_payment')
        : one
          ? sel.eq('sale_date', one)
          : sel.gte('sale_date', `${month}-01`).lt('sale_date', next);
  const [{ data: sales }, { data: people }] = await Promise.all([sel, db.from('profiles').select('id, full_name')]);
  const name = new Map<string | null, string>(people?.map((p) => [p.id, p.full_name]));
  const ids = (sales ?? []).map((s) => s.id);
  const { data: items } = ids.length
    ? await db.from('sale_items').select('*, egg_sizes(name)').in('sale_id', ids)
    : { data: [] };
  const write = true;
  const live = (sales ?? []).filter((s) => s.status !== 'void');
  const sum = (k: 'bonus_crates' | 'crates' | 'total_amount' | 'owing') =>
    live.reduce((t, s) => t + Number(s[k] ?? 0), 0);
  return (
    <>
      <Head title={one ? `Egg sales, ${day(one)}` : 'Egg sales'}>
        {one ? (
          <>
            <DateBar date={one} />
            <Link className="btn quiet" href={`?month=${one.slice(0, 7)}`}>
              Whole month
            </Link>
          </>
        ) : (
          <>
            <form className="datebar">
              <input type="month" name="month" defaultValue={month} aria-label="Month" />
              <button className="btn quiet">Go</button>
            </form>
            <Link className="btn quiet" href={`?date=${today()}`}>
              One day
            </Link>
          </>
        )}
        <Link className="btn quiet" href="?show=waiting">
          Waiting
        </Link>
        <Link className="btn quiet" href="?show=unpriced">
          No price
        </Link>
        {write && (
          <Link className="btn" href="/sales/new">
            New sale
          </Link>
        )}
      </Head>
      <Unsent user={me.id} kinds={['sale']} />
      <div className="stats">
        <Stat
          label={all ? 'Crates in this list' : one ? 'Crates that day' : 'Crates this month'}
          note={sum('bonus_crates') ? `plus ${num(sum('bonus_crates'))} free` : undefined}
        >
          {num(sum('crates'))}
        </Stat>
        <Stat label="Value">{cedis(sum('total_amount'))}</Stat>
        <Stat label="Still owed">{cedis(sum('owing'))}</Stat>
        <Stat label="Without a price" tone={live.some((s) => s.unpriced) ? 'warn' : undefined}>
          {live.filter((s) => s.unpriced).length}
        </Stat>
      </div>
      <section className="card scroll">
        {sales?.length ? (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Client</th>
                <th>Eggs</th>
                <th className="n">Order price</th>
                <th className="n">Paid</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sales.map((s) => {
                const lines = items?.filter((i) => i.sale_id === s.id) ?? [];
                const [cls, label] = TAG[s.status as keyof typeof TAG];
                return (
                  <tr key={s.id}>
                    <td>
                      <Day d={s.sale_date} />
                      <br />
                      <span className="empty">No. {s.id}</span>{' '}
                      <Link className="link" href={`/sales/${s.id}/receipt`}>
                        Receipt
                      </Link>
                      {isBoss(me) && (
                        <span className="by">
                          <br />
                          by {name.get(s.recorded_by) ?? 'System'}
                          {s.updated_by && s.updated_by !== s.recorded_by && <>, changed by {name.get(s.updated_by)}</>}
                        </span>
                      )}
                    </td>
                    <td>
                      {s.customer_id ? <Link href={`/customers/${s.customer_id}`}>{s.buyer}</Link> : s.buyer}
                      {s.collected_by && (
                        <>
                          <br />
                          <span className="empty">Collected by {s.collected_by}</span>
                        </>
                      )}
                      {s.purpose !== 'sale' && (
                        <>
                          <br />
                          <span className="tag">
                            {s.purpose.replace('_', ' ')}
                            {s.purpose_note && `: ${s.purpose_note}`}
                          </span>
                        </>
                      )}
                    </td>
                    <td>
                      {lines.map((l) => (
                        <div key={l.id}>
                          {num(l.crates)}
                          {l.bonus_crates > 0 && ` plus ${l.bonus_crates}`} crates
                          {l.loose_eggs > 0 && ` + ${l.loose_eggs} eggs`}{' '}
                          <span className="empty">
                            {(l.egg_sizes as { name: string } | null)?.name ?? 'unsorted'}
                            {l.price_per_crate != null && ` at ${l.price_per_crate}`}
                          </span>
                        </div>
                      ))}
                    </td>
                    <td className="n">{cedis(s.total_amount)}</td>
                    <td className="n">
                      {cedis(s.paid)}
                      {s.waiting_confirmation > 0 && (
                        <>
                          <br />
                          <span className="empty">{cedis(s.waiting_confirmation)} to confirm</span>
                        </>
                      )}
                    </td>
                    <td>
                      <span className={`tag ${cls}`}>{label}</span>
                      {s.void_reason && (
                        <>
                          <br />
                          {s.void_reason}
                        </>
                      )}
                      {s.override_reason && (
                        <>
                          <br />
                          <span className="empty">Approved: {s.override_reason}</span>
                        </>
                      )}
                    </td>
                    <td>
                      {write && s.status !== 'void' && (
                        <details>
                          <summary>Change</summary>
                          {s.status === 'awaiting_payment' && (
                            <ActionForm action={releaseSale} button="Release the eggs">
                              <input type="hidden" name="id" value={s.id} />
                              {isBoss(me) && (
                                <Field label="Reason, if not paid">
                                  <input name="reason" />
                                </Field>
                              )}
                            </ActionForm>
                          )}
                          {s.unpriced &&
                            isBoss(me) &&
                            lines
                              .filter((l) => l.price_per_crate == null)
                              .map((l) => (
                                <ActionForm key={l.id} action={priceItem} button="Save price">
                                  <input type="hidden" name="id" value={l.id} />
                                  <Field label={`Price per crate, ${num(l.crates)} crates`}>
                                    <input name="price" inputMode="decimal" required />
                                  </Field>
                                </ActionForm>
                              ))}
                          {(s.unpriced || Number(s.owing) > 0) && (
                            <ActionForm action={recordPayment} button="Record payment">
                              <input type="hidden" name="sale_id" value={s.id} />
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
                              <Field label="Transaction ID">
                                <input name="reference" />
                              </Field>
                            </ActionForm>
                          )}
                          <ActionForm
                            action={voidSale}
                            button="Cancel sale"
                            tone="danger"
                            confirm="Cancel this sale? The eggs go back into stock."
                          >
                            <input type="hidden" name="id" value={s.id} />
                            <Field label="Reason for cancelling">
                              <input name="reason" required />
                            </Field>
                          </ActionForm>
                        </details>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <Empty>No sales here yet.</Empty>
        )}
      </section>
    </>
  );
}
