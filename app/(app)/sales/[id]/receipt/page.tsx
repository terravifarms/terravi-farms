import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PrintButton } from '@/components/live';
import { Head } from '@/components/ui';
import { pageFor } from '@/lib/auth';
import { cedis, day, num } from '@/lib/format';
import { whatsappLink } from '@/lib/share';

const HOW: Record<string, string> = { cash: 'Cash', momo: 'Mobile Money', bank: 'Bank transfer', cheque: 'Cheque' };
const WHY: Record<string, string> = {
  sale: 'Sale',
  loan: 'Loan (pays later)',
  farm_expense: 'Used to pay for farm work',
  gift: 'Given free',
};

/** A receipt for one sale, to print or send by WhatsApp (FR-SAL-10). */
export default async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  const { db } = await pageFor('/sales');
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [{ data: s }, { data: tx }, { data: items }, { data: pays }, { data: set }] = await Promise.all([
    db.from('v_sales').select('*, customers(phone)').eq('id', id).maybeSingle(),
    db.from('sales').select('tax_rate, tax_amount').eq('id', id).maybeSingle(),
    db.from('sale_items').select('*, egg_sizes(name)').eq('sale_id', id).order('id'),
    db.from('payments').select('amount, method, reference, status, paid_on').eq('sale_id', id).order('id'),
    db.from('settings').select('farm_name, farm_phone, crate_size, tin').single(),
  ]);
  if (!s) notFound();
  const { data: clerk } = s.recorded_by
    ? await db.from('profiles').select('full_name').eq('id', s.recorded_by).maybeSingle()
    : { data: null };
  const farm = set?.farm_name ?? 'Terravi Farms';
  const lines = (items ?? []).map((i) => ({
    size: (i.egg_sizes as { name: string } | null)?.name ?? 'Unsorted',
    crates: i.crates,
    loose: i.loose_eggs,
    plus: i.bonus_crates,
    price: i.price_per_crate,
    total: i.line_total,
  }));
  const counted = (pays ?? []).filter((p) => p.status !== 'rejected');
  const waiting = counted.filter((p) => p.status === 'reported' && p.method !== 'cash');
  const qty = (l: (typeof lines)[number]) =>
    `${num(l.crates)} crate${l.crates === 1 ? '' : 's'}${l.loose ? ` + ${num(l.loose)} eggs` : ''}${l.plus ? `, plus ${num(l.plus)} free` : ''}`;
  const text = [
    `${farm}: receipt no. ${s.id}`,
    `Date: ${day(s.sale_date)}`,
    `To: ${s.buyer ?? ''}`,
    ...lines.map((l) => `${l.size}: ${qty(l)}${l.price != null ? ` × GH₵ ${l.price}` : ''} = ${cedis(l.total)}`),
    ...(Number(tx?.tax_amount) > 0 ? [`Tax ${Number(tx!.tax_rate)}%: ${cedis(tx!.tax_amount)}`] : []),
    `Amount to pay: ${s.total_amount == null ? 'price to be set' : cedis(s.total_amount)}`,
    `Paid: ${cedis(s.paid)}${waiting.length ? ` (${cedis(s.waiting_confirmation)} waiting for confirmation)` : ''}`,
    ...(Number(s.owing) > 0 ? [`Still owed: ${cedis(s.owing)}`] : []),
    'Thank you.',
  ].join('\n');
  const phone = (s.customers as { phone: string | null } | null)?.phone;
  return (
    <>
      <Head title={`Receipt no. ${s.id}`}>
        <PrintButton />
        <a className="btn quiet" href={whatsappLink(text, phone)} target="_blank" rel="noreferrer">
          Send by WhatsApp{phone ? ` to ${s.buyer}` : ''}
        </a>
        <Link className="btn quiet" href="/sales">
          All sales
        </Link>
      </Head>
      {s.status === 'void' && <p className="pastnote">This sale was cancelled. Reason: {s.void_reason}</p>}
      <section className="card receipt">
        <header>
          <h2>{farm}</h2>
          {set?.farm_phone && <p>Tel. {set.farm_phone}</p>}
          {Number(tx?.tax_amount) > 0 && set?.tin && <p>TIN {set.tin}</p>}
          <p>
            Receipt no. <b>{s.id}</b> · {day(s.sale_date)}
          </p>
        </header>
        <p>
          To: <b>{s.buyer}</b>
          {s.collected_by && <> · collected by {s.collected_by}</>}
          {s.purpose !== 'sale' && (
            <>
              {' '}
              · {WHY[s.purpose]}
              {s.purpose_note ? `: ${s.purpose_note}` : ''}
            </>
          )}
        </p>
        <table>
          <thead>
            <tr>
              <th>Eggs</th>
              <th className="n">Quantity</th>
              <th className="n">Price per crate</th>
              <th className="n">Amount</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}>
                <td>{l.size}</td>
                <td className="n">{qty(l)}</td>
                <td className="n">{l.price == null ? 'To be set' : cedis(Number(l.price))}</td>
                <td className="n">{l.total == null ? '–' : cedis(Number(l.total))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {Number(tx?.tax_amount) > 0 && (
              <>
                <tr>
                  <td colSpan={3}>Before tax</td>
                  <td className="n">{cedis(Number(s.total_amount) - Number(tx!.tax_amount))}</td>
                </tr>
                <tr>
                  <td colSpan={3}>Tax ({Number(tx!.tax_rate)}%)</td>
                  <td className="n">{cedis(tx!.tax_amount)}</td>
                </tr>
              </>
            )}
            <tr className="total">
              <td colSpan={3}>Amount to pay</td>
              <td className="n">{s.total_amount == null ? 'Price to be set' : cedis(s.total_amount)}</td>
            </tr>
            {counted.map((p, i) => (
              <tr key={i}>
                <td colSpan={3}>
                  Paid by {HOW[p.method]}
                  {p.reference ? `, ID ${p.reference}` : ''}, {day(p.paid_on)}
                  {p.status === 'reported' && p.method !== 'cash' ? ' (waiting for confirmation)' : ''}
                </td>
                <td className="n">{cedis(Number(p.amount))}</td>
              </tr>
            ))}
            {Number(s.owing) > 0 && (
              <tr className="total">
                <td colSpan={3}>Still owed</td>
                <td className="n">{cedis(s.owing)}</td>
              </tr>
            )}
          </tfoot>
        </table>
        <p className="empty">
          {num(s.eggs_out)} eggs in all ({num(set?.crate_size ?? 30)} to a crate).
          {clerk?.full_name ? ` Served by ${clerk.full_name}.` : ''} Thank you.
        </p>
      </section>
    </>
  );
}
