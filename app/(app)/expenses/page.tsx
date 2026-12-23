import { ActionForm } from '@/components/action-form';
import { CancelMoney } from '@/components/money';
import { DateBar, Empty, Field, Head, PastNote, Stat } from '@/components/ui';
import { addSupplier, paySupplier, recordExpense } from '@/lib/actions';
import { isBoss, pageFor } from '@/lib/auth';
import { cedis, clock, day, pickDate, today } from '@/lib/format';
import { ADMIN_CATEGORIES, CATEGORIES, categoryLabel } from '@/lib/money';

/** Expenses and suppliers (SRS 5.16). Staff record cash or credit spending; the admin pays suppliers. */
export default async function Expenses({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { db, me } = await pageFor('/expenses');
  const boss = isBoss(me);
  const date = pickDate((await searchParams).date);
  const [{ data: list }, { data: accounts }, { data: suppliers }, { data: items }, { data: staff }, { data: people }] =
    await Promise.all([
      db
        .from('expenses')
        .select('*, suppliers(name), items(name, unit), money_accounts(name), staff_pay(name)')
        .eq('expense_date', date)
        .order('id'),
      db.from('money_accounts').select('id, name, kind').eq('active', true).order('sort').order('id'),
      db.from('v_supplier_balances').select('*').eq('active', true).order('name'),
      db.from('items').select('id, name, unit, category').eq('active', true).order('name'),
      boss ? db.from('staff_pay').select('id, name').eq('active', true).order('name') : Promise.resolve({ data: [] }),
      db.from('profiles').select('id, full_name'),
    ]);
  const name = new Map<string | null, string>(people?.map((p) => [p.id, p.full_name]));
  const live = (list ?? []).filter((e) => !e.cancelled_at);
  const spent = live.reduce((t, e) => t + Number(e.amount), 0);
  const owed = (suppliers ?? []).reduce((t, s) => t + Number(s.owed ?? 0), 0);
  const unpaid = live.filter((e) => !e.account_id).reduce((t, e) => t + Number(e.amount), 0);
  const cats = boss ? [...CATEGORIES, ...ADMIN_CATEGORIES] : CATEGORIES;
  const payFrom = (accounts ?? []).filter((a) => boss || a.kind === 'cash');
  return (
    <>
      <Head title={date < today() ? `Expenses, ${day(date)}` : 'Expenses'}>
        <DateBar date={date} />
      </Head>
      <PastNote date={date} admin={boss} />
      <div className="stats">
        <Stat
          label={date < today() ? 'Spent that day' : 'Spent today'}
          note={`${live.length} ${live.length === 1 ? 'entry' : 'entries'}`}
        >
          {cedis(spent)}
        </Stat>
        <Stat label="Bought on credit" note="the farm owes the supplier">
          {cedis(unpaid)}
        </Stat>
        <Stat label="The farm owes suppliers" tone={owed > 0 ? 'warn' : undefined}>
          {cedis(owed)}
        </Stat>
      </div>
      <div className="two">
        <section className="card">
          <h2>Record an expense or purchase</h2>
          <ActionForm action={recordExpense} button="Save expense">
            <input type="hidden" name="date" value={date} />
            <div className="cols">
              <Field label="What for">
                <select name="category" required defaultValue="">
                  <option value="" disabled>
                    Choose…
                  </option>
                  {cats.map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Amount (GH₵)">
                <input name="amount" type="number" min="0.01" step="0.01" inputMode="decimal" required />
              </Field>
            </div>
            <Field
              label="Paid from"
              hint={boss ? undefined : 'Paid from MoMo or the bank? Ask the admin to record it.'}
            >
              <select name="paid_from" required defaultValue={payFrom[0]?.id ?? 'owed'}>
                {payFrom.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
                <option value="owed">Not paid yet (bought on credit)</option>
              </select>
            </Field>
            <div className="cols">
              <Field label="Supplier" hint="Needed when not paid yet">
                <select name="supplier_id" defaultValue="">
                  <option value="">None</option>
                  {(suppliers ?? []).map((s) => (
                    <option key={s.id!} value={s.id!}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Or who was paid">
                <input name="payee" maxLength={80} placeholder="e.g. taxi driver" />
              </Field>
            </div>
            <Field label="Details">
              <input name="details" maxLength={200} placeholder="e.g. 20 bags of layer mash" />
            </Field>
            <details>
              <summary>It goes into the store (feed, medicine, crates)</summary>
              <p className="empty">
                It is added to the supply&apos;s stock card, and its cost for each unit is kept. It counts as spending
                when it leaves the store.
              </p>
              <div className="cols">
                <Field label="Supply">
                  <select name="item_id" defaultValue="">
                    <option value="">Not a supply</option>
                    {(items ?? []).map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.unit})
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="How many">
                  <input name="quantity" type="number" min="0.01" step="0.01" inputMode="decimal" />
                </Field>
              </div>
            </details>
            {boss && !!staff?.length && (
              <Field label="Advance for" hint="Only for a staff advance">
                <select name="staff_id" defaultValue="">
                  <option value="">Choose…</option>
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </ActionForm>
        </section>
        <section className="card scroll">
          <h2>Entries on {day(date)}</h2>
          {list?.length ? (
            <table>
              <thead>
                <tr>
                  <th>What for</th>
                  <th>Paid from</th>
                  <th className="n">Amount</th>
                </tr>
              </thead>
              <tbody>
                {list.map((e) => {
                  const it = e.items as { name: string; unit: string } | null;
                  const who =
                    (e.suppliers as { name: string } | null)?.name ??
                    e.payee ??
                    (e.staff_pay as { name: string } | null)?.name;
                  const what = `${categoryLabel(e.category)}${who ? `, ${who}` : ''}`;
                  return (
                    <tr key={e.id} className={e.cancelled_at ? 'empty' : ''}>
                      <td>
                        <b>{categoryLabel(e.category)}</b>
                        {who && <> · {who}</>}
                        <small className="empty" style={{ display: 'block' }}>
                          {[e.details, it ? `${Number(e.quantity)} ${it.unit} ${it.name} into the store` : null]
                            .filter(Boolean)
                            .join(' · ')}
                          {' · '}
                          {name.get(e.recorded_by) ?? ''} {clock(e.created_at)}
                        </small>
                        {e.cancelled_at ? (
                          <span className="tag no">Cancelled: {e.cancel_reason}</span>
                        ) : (
                          (boss || (e.recorded_by === me.id && e.created_at.slice(0, 10) === today())) && (
                            <CancelMoney table="expenses" id={e.id} what={what} />
                          )
                        )}
                      </td>
                      <td>
                        {(e.money_accounts as { name: string } | null)?.name ?? <span className="tag wait">Owed</span>}
                      </td>
                      <td className="n">{cedis(Number(e.amount))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <Empty>Nothing spent on this day.</Empty>
          )}
        </section>
      </div>
      <section className="card scroll">
        <h2>Suppliers</h2>
        {suppliers?.length ? (
          <table>
            <thead>
              <tr>
                <th>Supplier</th>
                <th>Phone</th>
                <th className="n">The farm owes</th>
                {boss && <th />}
              </tr>
            </thead>
            <tbody>
              {suppliers.map((s) => (
                <tr key={s.id!}>
                  <td>
                    <b>{s.name}</b>
                    {s.supplies && <small className="empty"> {s.supplies}</small>}
                  </td>
                  <td>{s.phone ? <a href={`tel:${s.phone}`}>{s.phone}</a> : ''}</td>
                  <td className="n">{Number(s.owed) > 0 ? <b>{cedis(s.owed)}</b> : cedis(0)}</td>
                  {boss && (
                    <td>
                      {Number(s.owed) > 0 && (
                        <details className="cancel edit">
                          <summary>Pay…</summary>
                          <ActionForm action={paySupplier} button={`Pay ${s.name}`}>
                            <input type="hidden" name="supplier_id" value={s.id!} />
                            <input type="hidden" name="date" value={date} />
                            <div className="cols">
                              <Field label="Amount (GH₵)" hint={`In full: ${cedis(s.owed)}`}>
                                <input
                                  name="amount"
                                  type="number"
                                  min="0.01"
                                  step="0.01"
                                  max={Number(s.owed)}
                                  defaultValue={Number(s.owed)}
                                  required
                                />
                              </Field>
                              <Field label="From">
                                <select name="account_id" required>
                                  {(accounts ?? []).map((a) => (
                                    <option key={a.id} value={a.id}>
                                      {a.name}
                                    </option>
                                  ))}
                                </select>
                              </Field>
                            </div>
                            <Field label="Note">
                              <input name="note" maxLength={120} placeholder="e.g. cheque no. or MoMo ID" />
                            </Field>
                          </ActionForm>
                        </details>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>No suppliers yet. Add the ones the farm buys from, to keep what it owes them.</Empty>
        )}
        <details>
          <summary>Add a supplier</summary>
          <ActionForm action={addSupplier} button="Add supplier">
            <div className="cols">
              <Field label="Name">
                <input name="name" required maxLength={80} />
              </Field>
              <Field label="Phone">
                <input name="phone" type="tel" maxLength={20} />
              </Field>
              <Field label="Sells">
                <input name="supplies" maxLength={80} placeholder="e.g. layer feed" />
              </Field>
              {boss && (
                <Field label="Owed before the system (GH₵)">
                  <input name="opening_owed" type="number" min="0" step="0.01" />
                </Field>
              )}
            </div>
          </ActionForm>
        </details>
      </section>
    </>
  );
}
