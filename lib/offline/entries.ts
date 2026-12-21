// What each queued record holds, and how a form becomes one.
// Kept apart from send.ts so the checks run without a browser (lib/offline/entries.test.ts).
import type { Enum } from '../database';

export type EggEntry = {
  room_id: number;
  slot_id: number;
  date: string;
  eggs: number;
  broken: number;
  /** Set when correcting a count already saved. */
  id?: number;
  reason?: string;
};
export type BirdEntry = {
  flock_id: number;
  date: string;
  mortality: number;
  culls: number;
  feed_kg: number | null;
  mortality_cause: string | null;
  change_reason: string | null;
};
export type TankReading = { tank_id: number; read_at: string; level_litres: number; refill_litres: number };
export type SaleEntry = {
  client_ref: string;
  sale_date: string;
  customer: number | null;
  buyer: string;
  collectedBy: string;
  purpose: Enum<'sale_purpose'>;
  purposeNote: string;
  note: string;
  items: { size_id: number | null; crates: number; loose_eggs: number; bonus_crates: number; price: number | null }[];
  paid: number | null;
  method: Enum<'pay_method'>;
  reference: string;
};

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const whole = (f: FormData, k: string) => {
  const v = text(f, k);
  return v === '' ? 0 : /^\d+$/.test(v) ? Number(v) : NaN;
};

/** The daily bird record for one room. Returns a message instead when something typed is not a number. */
export function birdFromForm(f: FormData): BirdEntry | string {
  const mortality = whole(f, 'mortality');
  const culls = whole(f, 'culls');
  const feed = text(f, 'feed_kg');
  const feed_kg = feed === '' ? null : Number(feed);
  if (text(f, 'mortality') === '') return 'Enter the deaths. Enter 0 when no bird died.';
  if (Number.isNaN(mortality) || Number.isNaN(culls)) return 'Deaths and culled must be whole numbers.';
  if (feed_kg != null && (Number.isNaN(feed_kg) || feed_kg < 0)) return 'Feed must be a number of kilograms.';
  return {
    flock_id: Number(text(f, 'flock_id')),
    date: text(f, 'date'),
    mortality,
    culls,
    feed_kg,
    mortality_cause: text(f, 'mortality_cause') || null,
    change_reason: text(f, 'change_reason') || null,
  };
}

/** A tank reading, timed when it was typed, not when the network let it through. */
export function readingFromForm(f: FormData, now = new Date()): TankReading | string {
  const level_litres = whole(f, 'level_litres');
  const refill_litres = whole(f, 'refill_litres');
  if (text(f, 'level_litres') === '') return 'Enter the litres in the tank now.';
  if (Number.isNaN(level_litres) || Number.isNaN(refill_litres)) return 'Litres must be whole numbers.';
  return { tank_id: Number(text(f, 'tank_id')), read_at: now.toISOString(), level_litres, refill_litres };
}

/** Builds the record for a form, by the kind of form. */
export const FROM_FORM = { birds: birdFromForm, water: readingFromForm } as const;
export type FormKind = keyof typeof FROM_FORM;
