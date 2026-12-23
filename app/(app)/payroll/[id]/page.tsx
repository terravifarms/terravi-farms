import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PrintButton } from '@/components/live';
import { Head } from '@/components/ui';
import { pageFor } from '@/lib/auth';
import { cedis, day } from '@/lib/format';

/** FR-PRL-04: a payslip for each person, ready to print. */
export default async function Payslips({ params }: { params: Promise<{ id: string }> }) {
  const { db } = await pageFor('/payroll');
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [{ data: run }, { data: set }] = await Promise.all([
    db
      .from('pay_runs')
      .select('*, money_accounts(name), pay_lines(*, staff_pay(ssnit_number))')
      .eq('id', id)
      .maybeSingle(),
    db.from('settings').select('farm_name, farm_phone').single(),
  ]);
  if (!run) notFound();
  const m = new Date(run.month + 'T00:00:00Z').toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const lines = (run.pay_lines ?? []) as {
    id: number;
    name: string;
    job: string | null;
    gross: number;
    ssnit_worker: number;
    ssnit_farm: number;
    paye: number;
    advance: number;
    net: number;
    staff_pay: { ssnit_number: string | null } | null;
  }[];
  return (
    <>
      <Head title={`Payslips, ${m}`}>
        <PrintButton />
        <Link className="btn quiet" href="/payroll">
          Payroll
        </Link>
      </Head>
      {run.cancelled_at && <p className="pastnote">These wages were cancelled. Reason: {run.cancel_reason}</p>}
      {lines.map((l) => (
        <section key={l.id} className="card receipt payslip">
          <header>
            <h2>{set?.farm_name ?? 'Terravi Farms'}</h2>
            {set?.farm_phone && <p>Tel. {set.farm_phone}</p>}
            <p>
              Payslip for <b>{m}</b> · paid {day(run.paid_on)}
            </p>
          </header>
          <p>
            <b>{l.name}</b>
            {l.job && <> · {l.job}</>}
            {l.staff_pay?.ssnit_number && <> · SSNIT no. {l.staff_pay.ssnit_number}</>}
          </p>
          <table>
            <tbody>
              <tr>
                <td>Monthly pay</td>
                <td>{cedis(l.gross)}</td>
              </tr>
              <tr>
                <td>SSNIT, worker share ({Number(run.ssnit_worker_pct)}%)</td>
                <td>− {cedis(l.ssnit_worker)}</td>
              </tr>
              {Number(l.paye) > 0 && (
                <tr>
                  <td>PAYE</td>
                  <td>− {cedis(l.paye)}</td>
                </tr>
              )}
              {Number(l.advance) > 0 && (
                <tr>
                  <td>Advance taken off</td>
                  <td>− {cedis(l.advance)}</td>
                </tr>
              )}
              <tr className="total">
                <td>Take-home pay</td>
                <td>{cedis(l.net)}</td>
              </tr>
            </tbody>
          </table>
          <p className="empty">
            The farm also pays SSNIT of {cedis(l.ssnit_farm)} ({Number(run.ssnit_farm_pct)}%) for you. Paid from{' '}
            {(run.money_accounts as { name: string } | null)?.name}.
          </p>
        </section>
      ))}
    </>
  );
}
