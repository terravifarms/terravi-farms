import Link from 'next/link';
import { ActionForm } from '@/components/action-form';
import { CancelMoney } from '@/components/money';
import { Empty, Field, Head, Stat } from '@/components/ui';
import { runPayroll, saveRates, saveStaffPay } from '@/lib/actions';
import { pageFor } from '@/lib/auth';
import { cedis, day, today } from '@/lib/format';

const month = (iso: string) =>
  new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Payroll (SRS 5.20). Rates are set with the farm's accountant before use (Q17). */
export default async function Payroll() {
  const { db } = await pageFor('/payroll');
  const [{ data: staff }, { data: runs }, { data: accounts }, { data: set }, { data: owed }] = await Promise.all([
    db.from('v_staff_pay').select('*').order('active', { ascending: false }).order('name'),
    db.from('pay_runs').select('*, money_accounts(name), pay_lines(*)').order('month', { ascending: false }).limit(24),
    db.from('v_money_accounts').select('id, name, balance').eq('active', true).order('sort'),
    db.from('settings').select('ssnit_worker_pct, ssnit_farm_pct, payroll_rates_confirmed').single(),
    db
      .from('v_ledger')
      .select('ledger_key, debit, credit')
      .in('ledger_key', ['duty:ssnit', 'duty:paye'])
      .eq('cancelled', false),
  ]);
  const on = (staff ?? []).filter((s) => s.active);
  const w = Number(set?.ssnit_worker_pct ?? 5.5);
  const fr = Number(set?.ssnit_farm_pct ?? 13);
  const due = (k: string) =>
    (owed ?? []).filter((l) => l.ledger_key === k).reduce((t, l) => t + Number(l.credit) - Number(l.debit), 0);
  const thisMonth = today().slice(0, 7);
  const paid = new Set((runs ?? []).filter((r) => !r.cancelled_at).map((r) => r.month.slice(0, 7)));
  return (
    <>
      <Head title="Payroll" />
      {!set?.payroll_rates_confirmed && (
        <p className="pastnote" role="note">
          The SSNIT rates below ({w}% from the worker, {fr}% from the farm) are examples. Confirm them, and any PAYE,
          with the farm&apos;s accountant before paying wages.
        </p>
      )}
      <div className="stats">
        <Stat label="Monthly pay, all staff">{cedis(on.reduce((t, s) => t + Number(s.monthly_pay), 0))}</Stat>
        <Stat
          label="SSNIT owed"
          tone={due('duty:ssnit') > 0 ? 'warn' : undefined}
          note="worker and farm shares, until paid"
        >
          {cedis(due('duty:ssnit'))}
        </Stat>
        <Stat label="PAYE owed">{cedis(due('duty:paye'))}</Stat>
        <Stat label="Advances to take off">{cedis(on.reduce((t, s) => t + Number(s.advance_owed ?? 0), 0))}</Stat>
      </div>
      <section className="card scroll">
        <h2>Pay the month</h2>
        {on.length ? (
          <ActionForm action={runPayroll} button="Pay wages">
            <div className="cols">
              <Field label="Month">
                <input name="month" type="month" defaultValue={thisMonth} required />
              </Field>
              <Field label="Paid on">
                <input name="date" type="date" defaultValue={today()} required />
              </Field>
              <Field label="Paid from">
                <select
                  name="account_id"
                  required
                  defaultValue={accounts?.find((a) => /bank/i.test(a.name ?? ''))?.id ?? undefined}
                >
                  {(accounts ?? []).map((a) => (
                    <option key={a.id} value={a.id!}>
                      {a.name} ({cedis(a.balance)})
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {paid.has(thisMonth) && <p className="empty">This month is already paid. Choose another month.</p>}
            <table>
              <thead>
                <tr>
                  <th>Pay</th>
                  <th className="n">Monthly pay</th>
                  <th className="n">SSNIT {w}%</th>
                  <th className="n">Advance to take off</th>
                  <th className="n">PAYE</th>
                </tr>
              </thead>
              <tbody>
                {on.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <label className="check">
                        <input type="checkbox" name="staff" value={s.id!} defaultChecked /> {s.name}
                      </label>
                      <small className="empty">{s.job}</small>
                    </td>
                    <td className="n">{cedis(s.monthly_pay)}</td>
                    <td className="n">{s.pays_ssnit ? cedis(Math.round(Number(s.monthly_pay) * w) / 100) : 'None'}</td>
                    <td className="n">
                      <input
                        name={`advance_${s.id}`}
                        type="number"
                        min="0"
                        max={Number(s.advance_owed)}
                        step="0.01"
                        defaultValue={Number(s.advance_owed) || ''}
                        aria-label={`Advance to take off for ${s.name}`}
                        style={{ maxWidth: '8rem' }}
                      />
                    </td>
                    <td className="n">
                      <input
                        name={`paye_${s.id}`}
                        type="number"
                        min="0"
                        step="0.01"
                        aria-label={`PAYE for ${s.name}`}
                        style={{ maxWidth: '8rem' }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="empty">Take-home pay = monthly pay − SSNIT worker share − PAYE − advance (BR-17).</p>
          </ActionForm>
        ) : (
          <Empty>Add the staff on the payroll below first.</Empty>
        )}
      </section>
      <section className="card scroll">
        <h2>Wages paid</h2>
        {runs?.length ? (
          <table>
            <thead>
              <tr>
                <th>Month</th>
                <th className="n">Pay</th>
                <th className="n">SSNIT</th>
                <th className="n">Take-home</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => {
                const l = r.pay_lines as { gross: number; ssnit_worker: number; ssnit_farm: number; net: number }[];
                const t = (k: keyof (typeof l)[number]) => l.reduce((s, x) => s + Number(x[k]), 0);
                return (
                  <tr key={r.id} className={r.cancelled_at ? 'empty' : ''}>
                    <td>
                      <b>{month(r.month)}</b>
                      <small className="empty">
                        {' '}
                        paid {day(r.paid_on)} from {(r.money_accounts as { name: string } | null)?.name}, {l.length}{' '}
                        people
                      </small>
                      {r.cancelled_at && <span className="tag no">Cancelled: {r.cancel_reason}</span>}
                    </td>
                    <td className="n">{cedis(t('gross'))}</td>
                    <td className="n">{cedis(t('ssnit_worker') + t('ssnit_farm'))}</td>
                    <td className="n">{cedis(t('net'))}</td>
                    <td>
                      <Link className="btn quiet" href={`/payroll/${r.id}`}>
                        Payslips
                      </Link>
                      {!r.cancelled_at && (
                        <CancelMoney table="pay_runs" id={r.id} what={`Wages for ${month(r.month)}`} />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <Empty>No wages paid through the system yet.</Empty>
        )}
        <p className="empty">To pay SSNIT or PAYE, record it under Expenses as “SSNIT paid” or “PAYE paid to GRA”.</p>
      </section>
      <div className="two">
        <section className="card scroll">
          <h2>Staff on the payroll</h2>
          {staff?.length ? (
            <table>
              <tbody>
                {staff.map((s) => (
                  <tr key={s.id} className={s.active ? '' : 'empty'}>
                    <td>
                      <b>{s.name}</b> <small className="empty">{s.job}</small>
                      {!s.active && <span className="tag">Left</span>}
                    </td>
                    <td className="n">{cedis(s.monthly_pay)}</td>
                    <td>
                      <details className="cancel edit">
                        <summary>Change…</summary>
                        <StaffForm s={s} />
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>Nobody yet.</Empty>
          )}
          <details>
            <summary>Add someone</summary>
            <StaffForm />
          </details>
        </section>
        <section className="card">
          <h2>Rates</h2>
          <ActionForm action={saveRates} button="Save rates" reset={false}>
            <div className="cols">
              <Field label="SSNIT from the worker (%)">
                <input name="ssnit_worker_pct" type="number" min="0" max="50" step="0.01" defaultValue={w} required />
              </Field>
              <Field label="SSNIT from the farm (%)">
                <input name="ssnit_farm_pct" type="number" min="0" max="50" step="0.01" defaultValue={fr} required />
              </Field>
            </div>
            <label className="check">
              <input type="checkbox" name="confirmed" value="yes" defaultChecked={!!set?.payroll_rates_confirmed} /> The
              accountant has confirmed these rates
            </label>
          </ActionForm>
          <p className="empty">PAYE is typed for each person when paying, as the accountant works it out.</p>
        </section>
      </div>
    </>
  );
}

function StaffForm({
  s,
}: {
  s?: {
    id: number | null;
    name: string | null;
    job: string | null;
    monthly_pay: number | null;
    pays_ssnit: boolean | null;
    ssnit_number: string | null;
    active: boolean | null;
  };
}) {
  return (
    <ActionForm action={saveStaffPay} button={s ? 'Save' : 'Add to the payroll'} reset={!s}>
      {s && <input type="hidden" name="id" value={s.id!} />}
      <div className="cols">
        <Field label="Name">
          <input name="name" defaultValue={s?.name ?? ''} required maxLength={80} />
        </Field>
        <Field label="Job">
          <input name="job" defaultValue={s?.job ?? ''} maxLength={60} placeholder="e.g. Egg collector" />
        </Field>
        <Field label="Monthly pay (GH₵)">
          <input name="monthly_pay" type="number" min="0" step="0.01" defaultValue={s?.monthly_pay ?? ''} required />
        </Field>
        <Field label="SSNIT number">
          <input name="ssnit_number" defaultValue={s?.ssnit_number ?? ''} maxLength={20} />
        </Field>
        <Field label="Pays SSNIT">
          <select name="pays_ssnit" defaultValue={s?.pays_ssnit === false ? 'no' : 'yes'}>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
        </Field>
        {s && (
          <Field label="Still working here">
            <select name="active" defaultValue={s.active ? 'yes' : 'no'}>
              <option value="yes">Yes</option>
              <option value="no">No, has left</option>
            </select>
          </Field>
        )}
      </div>
    </ActionForm>
  );
}
