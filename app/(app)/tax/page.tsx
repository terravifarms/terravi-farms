import { ActionForm } from '@/components/action-form';
import { PrintButton } from '@/components/live';
import { PeriodBar } from '@/components/money';
import { Field, Head, Stat } from '@/components/ui';
import { saveTax } from '@/lib/actions';
import { pageFor } from '@/lib/auth';
import { cedis, day, today } from '@/lib/format';
import { period } from '@/lib/money';

type Report = {
  sales_before_tax: number;
  tax_charged: number;
  sales_with_tax: number;
  tax_paid: number;
  tax_owed_now: number;
};

/** Tax (SRS 5.21). Off at the start; set with the accountant (Q17). */
export default async function Tax({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { db } = await pageFor('/tax');
  const sp = await searchParams;
  const p = period({ period: 'month', ...sp }, today());
  const [{ data: set }, { data }] = await Promise.all([
    db.from('settings').select('farm_name, vat_on, vat_rate, tin').single(),
    db.rpc('tax_report', { p_from: p.from, p_to: p.to }),
  ]);
  const r = data as unknown as Report | null;
  const span = `${day(p.from)} to ${day(p.to)}`;
  return (
    <>
      <Head title="Tax">
        <PrintButton />
      </Head>
      <section className="card no-print">
        <h2>Tax settings</h2>
        <p className="empty">
          {set?.vat_on
            ? `Tax is on: ${Number(set.vat_rate)}% is added to the amount to pay of each sale and printed on the receipt.`
            : 'Tax is off. Sales have no tax added. Switch it on only when the accountant says the farm is registered.'}
        </p>
        <ActionForm action={saveTax} button="Save tax settings" reset={false}>
          <div className="cols">
            <Field label="Registered for VAT">
              <select name="vat_on" defaultValue={set?.vat_on ? 'yes' : 'no'}>
                <option value="no">No (tax off)</option>
                <option value="yes">Yes (tax on)</option>
              </select>
            </Field>
            <Field label="Total rate on sales (%)" hint="All the taxes together, as the accountant sets it">
              <input
                name="vat_rate"
                type="number"
                min="0"
                max="50"
                step="0.01"
                defaultValue={Number(set?.vat_rate ?? 0) || ''}
              />
            </Field>
            <Field label="Tax number (TIN)">
              <input name="tin" defaultValue={set?.tin ?? ''} maxLength={20} />
            </Field>
          </div>
        </ActionForm>
        <p className="empty">A change counts for new sales only. Sales already saved keep the tax they had.</p>
      </section>
      <PeriodBar kind={p.kind} at={p.at} />
      <section className="card">
        <h2>Tax report, {span}</h2>
        <p>
          {set?.farm_name}
          {set?.tin && <> · TIN {set.tin}</>}
        </p>
        <div className="stats">
          <Stat label="Sales before tax">{cedis(r?.sales_before_tax)}</Stat>
          <Stat label="Tax charged" note={`${r?.sales_with_tax ?? 0} sales with tax`}>
            {cedis(r?.tax_charged)}
          </Stat>
          <Stat label="Paid to GRA in the period">{cedis(r?.tax_paid)}</Stat>
          <Stat
            label="Still to pay to GRA"
            tone={Number(r?.tax_owed_now) > 0 ? 'warn' : undefined}
            note="all periods, today"
          >
            {cedis(r?.tax_owed_now)}
          </Stat>
        </div>
        <p className="empty">Record a payment to GRA under Expenses as “VAT paid to GRA”.</p>
      </section>
    </>
  );
}
