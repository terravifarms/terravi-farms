'use client';
import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { State } from '@/lib/actions';
import { cedis, cratesFor, num, suggestBonus, today } from '@/lib/format';
import type { Enum } from '@/lib/database';
import type { SaleEntry } from '@/lib/offline/entries';
import { SIGNED_OUT_TEXT, useUnsent } from '@/lib/offline/use-unsent';
import { safeRefresh } from '@/lib/refresh';

export type Size = { id: number; name: string; low: number; high: number };
export type Cust = { id: number; name: string; credit_allowed: boolean };
type Line = { size: string; crates: string; loose: string; bonus: string; price: string; touched: boolean };
const blank: Line = { size: '', crates: '', loose: '', bonus: '', price: '', touched: false };
const PURPOSE = {
  sale: 'Sale',
  loan: 'Loan (pays later)',
  farm_expense: 'Used to pay for farm work',
  gift: 'Given free',
} as const;

export function SaleForm({
  user,
  sizes,
  customers,
  bonusPct,
  bonusMin,
  stock,
  crateSize,
  taxRate = 0,
}: {
  /** The login typing the sale. A sale typed without network waits on this device under this login. */
  user: string;
  sizes: Size[];
  customers: Cust[];
  bonusPct: number;
  bonusMin: number;
  stock: number;
  crateSize: number;
  /** FR-TAX-02: when tax is on, it is added to the amount to pay of a sale or a loan. */
  taxRate?: number;
}) {
  const first = {
    customer: '',
    buyer: '',
    collectedBy: '',
    purpose: 'sale' as keyof typeof PURPOSE,
    purposeNote: '',
    note: '',
    paid: '',
    method: 'cash' as Enum<'pay_method'>,
    reference: '',
  };
  const [f, setF] = useState(first);
  // "Paid now" follows the amount to pay until the clerk types their own figure (FR-SAL-13).
  const [typed, setTyped] = useState(false);
  const [saleNo, setSaleNo] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([{ ...blank }]);
  const [state, setState] = useState<State>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const { save } = useUnsent(user);
  const put = (k: keyof typeof first, v: string) => setF((x) => ({ ...x, [k]: v }));
  const edit = (i: number, p: Partial<Line>) =>
    setLines((all) =>
      all.map((l, j) => {
        if (j !== i) return l;
        const n = { ...l, ...p };
        const z = sizes.find((s) => String(s.id) === n.size);
        // Suggest the lower price for bulk and the higher one for a few crates. The clerk can change it.
        if (!n.touched && (p.size !== undefined || p.crates !== undefined)) {
          n.price = z ? String(Number(n.crates || 0) >= bonusMin ? z.low : z.high) : n.price;
          n.bonus = String(suggestBonus(Number(n.crates || 0), bonusPct, bonusMin) || '');
        }
        return n;
      }),
    );
  const free = f.purpose === 'gift';
  const value = (l: Line) => Number(l.price || 0) * (Number(l.crates || 0) + Number(l.loose || 0) / crateSize);
  const before = free ? 0 : lines.reduce((t, l) => t + value(l), 0);
  const taxed = taxRate > 0 && (f.purpose === 'sale' || f.purpose === 'loan');
  const tax = taxed ? Math.round(before * taxRate) / 100 : 0;
  const total = before + tax;
  const eggs = lines.reduce(
    (t, l) => t + (Number(l.crates || 0) + Number(l.bonus || 0)) * crateSize + Number(l.loose || 0),
    0,
  );
  const cust = customers.find((c) => String(c.id) === f.customer);
  const noPrice = !free && lines.some((l) => (Number(l.crates) || Number(l.loose)) && l.price === '');
  const pays = f.purpose === 'sale' || f.purpose === 'loan';
  const paid = typed ? Number(f.paid || 0) : f.purpose === 'sale' ? Math.round(total * 100) / 100 : 0;
  const shown = typed ? f.paid : paid ? String(paid) : '';
  const over = pays && !noPrice && paid > total + 0.004;
  const owed = Math.max(total - paid, 0);
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (over) {
      setState({ ok: false, message: `GH₵ ${paid} is more than the ${cedis(total)} to pay. Check the amount.` });
      return;
    }
    start(async () => {
      const sale: SaleEntry = {
        ...f,
        client_ref: crypto.randomUUID(), // lets the database save it once, however often it is sent
        sale_date: today(),
        customer: f.customer ? Number(f.customer) : null,
        buyer: f.customer ? '' : f.buyer,
        paid: pays && paid ? paid : null,
        items: lines
          .filter((l) => Number(l.crates) || Number(l.loose) || Number(l.bonus))
          .map((l) => ({
            size_id: l.size ? Number(l.size) : null,
            crates: Number(l.crates || 0),
            loose_eggs: Number(l.loose || 0),
            bonus_crates: Number(l.bonus || 0),
            price: l.price === '' ? null : Number(l.price),
          })),
      };
      const who = cust?.name ?? f.buyer;
      try {
        const r = await save([{ kind: 'sale', label: `Sale to ${who}: ${num(eggs)} eggs`, payload: sale }], {
          keepRefused: false,
        });
        if (r.status === 'refused') {
          setState({ ok: false, message: r.errors.join(' ') });
          return;
        }
        setSaleNo(r.status === 'sent' ? (r.messages.join(' ').match(/Sale (\d+) saved/)?.[1] ?? null) : null);
        setState(
          r.status === 'sent'
            ? { ok: true, message: r.messages.join(' ') }
            : {
                ok: false,
                message: `${r.signedOut ? SIGNED_OUT_TEXT : 'No network. The sale is kept on this device and will be sent when the network returns.'} Do NOT hand over the eggs until it shows in the sales list.`,
              },
        );
        setF(first);
        setTyped(false);
        setLines([{ ...blank }]);
        if (r.status === 'sent') void safeRefresh(router);
      } catch {
        setState({ ok: false, message: 'This device could not keep the sale. Nothing was saved. Try again.' });
      }
    });
  }
  const numIn = (v: string, on: (s: string) => void, label: string, dec = false) => (
    <input
      inputMode={dec ? 'decimal' : 'numeric'}
      value={v}
      aria-label={label}
      onChange={(e) => on(e.target.value.replace(dec ? /[^\d.]/g : /\D/g, ''))}
    />
  );
  return (
    <form className="form" onSubmit={submit}>
      <div className="cols">
        <label className="field">
          <span>Customer</span>
          <select value={f.customer} onChange={(e) => put('customer', e.target.value)}>
            <option value="">Walk-in buyer</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.credit_allowed ? ' (credit)' : ''}
              </option>
            ))}
          </select>
        </label>
        {!f.customer && (
          <label className="field">
            <span>Buyer&apos;s name</span>
            <input
              required
              value={f.buyer}
              onChange={(e) => put('buyer', e.target.value)}
              placeholder="e.g. Sister Afia"
            />
          </label>
        )}
        <label className="field">
          <span>Collected by</span>
          <input
            value={f.collectedBy}
            onChange={(e) => put('collectedBy', e.target.value)}
            placeholder="Driver, if not the buyer"
          />
        </label>
        <label className="field">
          <span>Reason eggs are leaving</span>
          <select value={f.purpose} onChange={(e) => put('purpose', e.target.value)}>
            {Object.entries(PURPOSE).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        {(f.purpose === 'gift' || f.purpose === 'farm_expense') && (
          <label className="field">
            <span>What for?</span>
            <input
              required
              value={f.purposeNote}
              onChange={(e) => put('purposeNote', e.target.value)}
              placeholder="e.g. grinding maize"
            />
          </label>
        )}
      </div>
      <div className="scroll">
        <table className="lines">
          <thead>
            <tr>
              <th>Egg size</th>
              <th>Crates</th>
              <th>Loose eggs</th>
              <th>Plus (free)</th>
              <th>Price per crate</th>
              <th className="n">Amount</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}>
                <td>
                  <select value={l.size} aria-label="Egg size" onChange={(e) => edit(i, { size: e.target.value })}>
                    <option value="">Unsorted</option>
                    {sizes.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td>{numIn(l.crates, (v) => edit(i, { crates: v }), 'Crates')}</td>
                <td>{numIn(l.loose, (v) => edit(i, { loose: v }), 'Loose eggs')}</td>
                <td>{numIn(l.bonus, (v) => edit(i, { bonus: v, touched: true }), 'Plus crates')}</td>
                <td>
                  {free ? 'Free' : numIn(l.price, (v) => edit(i, { price: v, touched: true }), 'Price per crate', true)}
                </td>
                <td className="n">{free ? '–' : cedis(value(l))}</td>
                <td>
                  {lines.length > 1 && (
                    <button type="button" className="link" onClick={() => setLines(lines.filter((_, j) => j !== i))}>
                      Remove
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="btn quiet" onClick={() => setLines([...lines, { ...blank }])}>
        Add another size
      </button>
      {!free && (
        <div className="amountbox" aria-live="polite">
          <span>Amount to pay</span>
          <b>{noPrice ? 'No price yet' : cedis(total)}</b>
          <small className="empty">
            {lines
              .filter((l) => Number(l.crates) && l.price !== '')
              .map((l) => `${num(Number(l.crates))} crates × GH₵ ${l.price}`)
              .join(' + ')}
            {tax > 0 && ` + tax ${taxRate}% (${cedis(tax)})`}
          </small>
        </div>
      )}
      {pays && (
        <div className="cols">
          <label className="field">
            <span>Amount paid now (GH₵)</span>
            {numIn(
              shown,
              (v) => {
                setTyped(true);
                put('paid', v);
              },
              'Amount paid now',
              true,
            )}
            {!typed && paid > 0 && <small>Filled with the amount to pay. Change it if the buyer pays less.</small>}
            {over && <small className="bad">More than the amount to pay.</small>}
            {!over && paid > 0 && owed > 0.004 && <small>Still owed after this: {cedis(owed)}</small>}
            {typed && paid > 0 && Number(lines[0].price) > 0 && (
              <small>
                Buys {num(cratesFor(paid, Number(lines[0].price)))} crates at GH₵ {lines[0].price}
              </small>
            )}
          </label>
          <label className="field">
            <span>Paid by</span>
            <select value={f.method} onChange={(e) => put('method', e.target.value)}>
              <option value="cash">Cash</option>
              <option value="momo">Mobile Money</option>
              <option value="bank">Bank transfer</option>
              <option value="cheque">Cheque</option>
            </select>
          </label>
          {f.method !== 'cash' && (
            <label className="field">
              <span>Transaction ID</span>
              <input required={paid > 0} value={f.reference} onChange={(e) => put('reference', e.target.value)} />
              <small>From the payment message. Each ID works once.</small>
            </label>
          )}
        </div>
      )}
      <p className="sumline">
        {num(eggs)} eggs leave the store ({num(stock)} there now)
        {eggs > stock && <em className="bad"> Not enough eggs.</em>}
        <br />
        {noPrice
          ? 'No price yet: the manager will be told.'
          : paid >= total && paid > 0 && f.method === 'cash'
            ? 'Paid in cash. The eggs can go as soon as you save.'
            : paid > 0 && f.method !== 'cash'
              ? 'The eggs wait until the payment is confirmed.'
              : cust?.credit_allowed
                ? 'Credit customer: the amount is added to what they owe.'
                : total > 0
                  ? 'Not fully paid. The eggs wait.'
                  : ''}
      </p>
      <div className="send">
        <button className="btn" disabled={busy || eggs === 0 || over}>
          {busy ? 'Saving…' : 'Save sale'}
        </button>
        <span role="status" className={state ? (state.ok ? 'good' : 'bad') : ''}>
          {state?.message}
        </span>
        {saleNo && state?.ok && (
          <Link className="btn quiet" href={`/sales/${saleNo}/receipt`}>
            Receipt
          </Link>
        )}
      </div>
    </form>
  );
}
