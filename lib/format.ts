export const CRATE = 30;

/** 1445 -> { crates: 48, loose: 5 } */
export function toCrates(eggs: number, size = CRATE) {
  const n = Math.abs(eggs);
  return { crates: Math.floor(n / size), loose: n % size };
}

/** The way the farm writes it: "48 crates + 5 eggs" */
export function cratesText(eggs: number, size = CRATE) {
  const { crates, loose } = toCrates(eggs, size);
  return `${eggs < 0 ? '-' : ''}${num(crates)} crate${crates === 1 ? '' : 's'}${loose ? ` + ${loose} egg${loose === 1 ? '' : 's'}` : ''}`;
}

export const num = (n: number | null | undefined) => (n ?? 0).toLocaleString('en-GB');
export const cedis = (n: number | null | undefined) =>
  n == null
    ? 'No price'
    : `GH₵ ${Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const pct = (n: number | null | undefined) => (n == null ? '–' : `${Number(n).toFixed(1)}%`);

/** '2026-11-29' -> '29/11/2026' */
export const day = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '–');

const accra = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Accra', ...o });
export const clock = (iso: string | null | undefined) =>
  iso ? accra({ hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '–';
export const stamp = (iso: string | null | undefined) =>
  iso
    ? accra({ day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(
        new Date(iso),
      )
    : '–';

/** Today at the farm as YYYY-MM-DD (Ghana is on UTC all year). */
export const today = () => new Date().toISOString().slice(0, 10);

export function pickDate(v: string | string[] | undefined) {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && v <= today()
    ? v
    : today();
}

/** Suggested "plus" crates on a big sale: 1% of 500 = 5. */
export const suggestBonus = (crates: number, percent: number, min: number) =>
  crates >= min ? Math.floor((crates * percent) / 100) : 0;

/** How many whole crates an amount of money buys. GHS 22,500 at 45 = 500. */
export const cratesFor = (amount: number, price: number) => (price > 0 ? Math.floor(amount / price + 1e-9) : 0);
