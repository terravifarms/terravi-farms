// Words and dates shared by the money pages (phase 3).
export const CATEGORIES: [string, string][] = [
  ['feed', 'Feed'],
  ['medicine', 'Medicine and vaccines'],
  ['fuel', 'Fuel and transport'],
  ['repairs', 'Repairs'],
  ['utilities', 'Electricity and water'],
  ['packaging', 'Packaging'],
  ['wages', 'Wages (casual workers)'],
  ['birds', 'Birds bought'],
  ['other', 'Other'],
];
/** Only the admin records these: they are paid from an account, not spending on the farm. */
export const ADMIN_CATEGORIES: [string, string][] = [
  ['advance', 'Staff advance (taken off the next pay)'],
  ['ssnit', 'SSNIT paid'],
  ['paye', 'PAYE paid to GRA'],
  ['vat', 'VAT paid to GRA'],
];
export const categoryLabel = (c: string) =>
  [...CATEGORIES, ...ADMIN_CATEGORIES].find(([k]) => k === c)?.[1].replace(/ \(.*\)$/, '') ?? c;
export const KIND_LABEL: Record<string, string> = { cash: 'Cash box', momo: 'MoMo wallet', bank: 'Bank' };

const iso = (d: Date) => d.toISOString().slice(0, 10);
const valid = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
/**
 * The period a report looks at. ?period=day|week|month|year with ?date=, or ?from=&to=. This month by default.
 */
export function period(sp: Record<string, string | string[] | undefined>, today: string) {
  const at = valid(sp.date) ? sp.date : today;
  const d = new Date(at + 'T00:00:00Z');
  const kind = typeof sp.period === 'string' ? sp.period : valid(sp.from) ? 'range' : 'month';
  let from = at;
  let to = at;
  if (kind === 'range' && valid(sp.from)) {
    from = sp.from;
    to = valid(sp.to) && sp.to >= sp.from ? sp.to : today;
  } else if (kind === 'week') {
    const back = (d.getUTCDay() + 6) % 7; // weeks start on Monday
    from = iso(new Date(d.getTime() - back * 864e5));
    to = iso(new Date(d.getTime() + (6 - back) * 864e5));
  } else if (kind === 'month') {
    from = at.slice(0, 8) + '01';
    to = iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
  } else if (kind === 'year') {
    from = at.slice(0, 4) + '-01-01';
    to = at.slice(0, 4) + '-12-31';
  }
  if (to > today) to = today;
  return { kind: ['day', 'week', 'month', 'year', 'range'].includes(kind) ? kind : 'month', at, from, to };
}
