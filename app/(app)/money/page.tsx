import { ActionForm } from '@/components/action-form';
import { CancelMoney } from '@/components/money';
import { DateBar, Empty, Field, Head, Stat } from '@/components/ui';
import { checkAccount, saveAccount, saveBooksStart, transferMoney } from '@/lib/actions';
import { pageFor } from '@/lib/auth';
import { cedis, day, pickDate, stamp, today } from '@/lib/format';
import { KIND_LABEL } from '@/lib/money';

// Money that can be cancelled from this page. Sales, payments and expenses are cancelled on their own pages.
const HERE: Record<string, string> = { transfers: 'transfers', supplier_payments: 'supplier_payments' };

/** Money accounts (SRS 5.17): balances are worked out, never typed (BR-15). */
export default async function Money({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { db } = await pageFor('/money');
  const date = pickDate((await searchParams).date);
  const [{ data: accounts }, { data: flow }, { data: lines }, { data: checks }, { data: set }] = await Promise.all([
    db.from('v_money_accounts').select('*').order('sort').order('id'),
    db.rpc('cash_flow', { p_from: date, p_to: date }),
    db
      .from('v_ledger')
      .select('*')
      .eq('ledger_group', 'money')
      .eq('entry_date', date)
      .neq('voucher_type', 'Opening')
      .order('voucher_no'),
    db.from('reconciliations').select('*, money_accounts(name)').order('id', { ascending: false }).limit(8),
    db.from('settings').select('books_start').single(),
  ]);
  const open = (accounts ?? []).filter((a) => a.active);
  const total = open.reduce((t, a) => t + Number(a.balance ?? 0), 0);
  const day1 = new Map((flow ?? []).map((f) => [f.account_id, f]));
  return (
    <>
      <Head title={date < today() ? `Money, ${day(date)}` : 'Money'}>
        <DateBar date={date} />
      </Head>
      <div className="stats">
        <Stat label="Money in hand, all accounts">{cedis(total)}</Stat>
        {open.map((a) => (
          <Stat key={a.id} label={a.name ?? ''} tone={Number(a.balance) < 0 ? 'bad' : undefined}>
            {cedis(a.balance)}
          </Stat>
        ))}
      </div>
      {open.map((a) => {
        const f = day1.get(a.id!);
        const mine = (lines ?? []).filter((l) => l.ledger_key === `acc:${a.id}`);
        return (
          <section key={a.id} className="card scroll">
            <h2>
              {a.name} on {day(date)}
            </h2>
            <p className="empty">
              Start {cedis(f?.start_balance)} · in {cedis(f?.money_in)} · out {cedis(f?.money_out)} · end{' '}
              <b>{cedis(f?.end_balance)}</b>
            </p>
            {mine.length ? (
              <table>
                <thead>
                  <tr>
                    <th>No.</th>
                    <th>Entry</th>
                    <th className="n">In</th>
                    <th className="n">Out</th>
                  </tr>
                </thead>
                <tbody>
                  {mine.map((l, i) => (
                    <tr key={i} className={l.cancelled ? 'empty' : ''}>
                      <td>{l.voucher_no}</td>
                      <td>
                        {l.narration}
                        {l.cancelled && <span className="tag no">Cancelled</span>}
                        {!l.cancelled && l.source_table && HERE[l.source_table] && l.source_id && (
                          <CancelMoney table={HERE[l.source_table]} id={l.source_id} what={l.narration ?? ''} />
                        )}
                      </td>
                      <td className="n">{Number(l.debit) ? cedis(l.debit) : ''}</td>
                      <td className="n">{Number(l.credit) ? cedis(l.credit) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Empty>No money in or out on this day.</Empty>
            )}
          </section>
        );
      })}
      <div className="two">
        <section className="card">
          <h2>Move money between accounts</h2>
          <p className="empty">For example, paying the day&apos;s cash into the bank.</p>
          <ActionForm action={transferMoney} button="Move money">
            <input type="hidden" name="date" value={date} />
            <div className="cols">
              <Field label="From">
                <select name="from" required>
                  {open.map((a) => (
                    <option key={a.id} value={a.id!}>
                      {a.name} ({cedis(a.balance)})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="To">
                <select name="to" required defaultValue={open.find((a) => a.kind === 'bank')?.id ?? undefined}>
                  {open.map((a) => (
                    <option key={a.id} value={a.id!}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Amount (GH₵)">
                <input name="amount" type="number" min="0.01" step="0.01" required />
              </Field>
            </div>
            <Field label="Note">
              <input name="note" maxLength={120} placeholder="e.g. deposit slip no." />
            </Field>
          </ActionForm>
        </section>
        <section className="card scroll">
          <h2>Check against a statement or a cash count</h2>
          <p className="empty">Type the balance on the bank or MoMo statement, or the cash counted, for {day(date)}.</p>
          <ActionForm action={checkAccount} button="Check">
            <input type="hidden" name="date" value={date} />
            <div className="cols">
              <Field label="Account">
                <select name="account_id" required>
                  {open.map((a) => (
                    <option key={a.id} value={a.id!}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Balance shown there (GH₵)">
                <input name="statement" type="number" step="0.01" required />
              </Field>
            </div>
            <Field label="Note">
              <input name="note" maxLength={120} />
            </Field>
          </ActionForm>
          {!!checks?.length && (
            <table>
              <thead>
                <tr>
                  <th>Checked</th>
                  <th className="n">Statement</th>
                  <th className="n">System</th>
                  <th className="n">Difference</th>
                </tr>
              </thead>
              <tbody>
                {checks.map((c) => (
                  <tr key={c.id}>
                    <td>
                      {(c.money_accounts as { name: string } | null)?.name}, {day(c.check_date)}
                      <small className="empty"> {stamp(c.created_at)}</small>
                    </td>
                    <td className="n">{cedis(c.statement_balance)}</td>
                    <td className="n">{cedis(c.system_balance)}</td>
                    <td className="n">
                      {Number(c.difference) === 0 ? (
                        <span className="tag ok">Matches</span>
                      ) : (
                        <b className="bad">{cedis(c.difference)}</b>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
      <section className="card scroll">
        <h2>Accounts</h2>
        <p className="empty">
          The opening balance is what was in the account on the books start day. Money moves by itself after that: cash
          sales, confirmed MoMo and bank payments and birds sold come in; expenses, supplier payments and wages go out.
        </p>
        <table>
          <thead>
            <tr>
              <th>Account</th>
              <th>Number</th>
              <th className="n">Opening balance</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(accounts ?? []).map((a) => (
              <tr key={a.id} className={a.active ? '' : 'empty'}>
                <td>
                  {a.name} <small className="empty">{KIND_LABEL[a.kind!]}</small>
                </td>
                <td>{a.number ?? ''}</td>
                <td className="n">{cedis(a.opening_balance)}</td>
                <td>
                  <details className="cancel edit">
                    <summary>Change…</summary>
                    <ActionForm action={saveAccount} button="Save account" reset={false}>
                      <input type="hidden" name="id" value={a.id!} />
                      <input type="hidden" name="kind" value={a.kind!} />
                      <div className="cols">
                        <Field label="Name">
                          <input name="name" defaultValue={a.name ?? ''} required />
                        </Field>
                        <Field label="MoMo or account number">
                          <input name="number" defaultValue={a.number ?? ''} />
                        </Field>
                        <Field label="Opening balance (GH₵)">
                          <input
                            name="opening_balance"
                            type="number"
                            step="0.01"
                            defaultValue={Number(a.opening_balance)}
                          />
                        </Field>
                        <Field label="In use">
                          <select name="active" defaultValue={a.active ? 'yes' : 'no'}>
                            <option value="yes">Yes</option>
                            <option value="no">No</option>
                          </select>
                        </Field>
                      </div>
                    </ActionForm>
                  </details>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <details>
          <summary>Add an account</summary>
          <ActionForm action={saveAccount} button="Add account">
            <div className="cols">
              <Field label="Name">
                <input name="name" required placeholder="e.g. GCB current account" />
              </Field>
              <Field label="Kind">
                <select name="kind" defaultValue="bank">
                  <option value="cash">Cash box</option>
                  <option value="momo">MoMo wallet</option>
                  <option value="bank">Bank</option>
                </select>
              </Field>
              <Field label="Number">
                <input name="number" />
              </Field>
              <Field label="Opening balance (GH₵)">
                <input name="opening_balance" type="number" step="0.01" />
              </Field>
            </div>
          </ActionForm>
        </details>
        <ActionForm action={saveBooksStart} button="Save start day" className="inline" reset={false}>
          <Field label="Books start day" hint="Opening balances are as at this day">
            <input name="books_start" type="date" defaultValue={set?.books_start ?? today()} required />
          </Field>
        </ActionForm>
      </section>
    </>
  );
}
