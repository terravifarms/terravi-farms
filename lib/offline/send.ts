// How each kind of queued record is sent to the database.
// These run in the browser with the person's own login, so the database's access rules and farm rules apply
// exactly as they do for a form saved online. They are written so that sending the same record twice is safe:
// the answer to the first try can be lost when the network drops, and the queue then tries again.
import { createClient } from '@/lib/supabase/client';
import type { BirdEntry, EggEntry, SaleEntry, TankReading } from './entries';
import { classify, type Job, type Outcome } from './queue';

type DbError = { message: string; code?: string } | null;

const FRIENDLY: Record<string, string> = {
  '42501': 'You are not allowed to do that.',
  '23514': 'Some details are missing or not possible. Check the numbers.',
};

function failed(error: DbError): Outcome {
  const s = classify(error, navigator.onLine);
  if (s === 'refused') return { status: 'refused', error: (error?.code && FRIENDLY[error.code]) || error!.message };
  return s === 'sent' ? { status: 'sent' } : { status: s };
}
const NOT_ALLOWED: Outcome = { status: 'refused', error: 'You are not allowed to change this entry.' };

async function sendEggs(p: EggEntry): Promise<Outcome> {
  const db = createClient();
  const row = { eggs: p.eggs, broken: p.broken, change_reason: p.reason || null };
  if (p.id) {
    const { data, error } = await db.from('egg_collections').update(row).eq('id', p.id).select('id');
    if (error) return failed(error);
    return data?.length ? { status: 'sent' } : NOT_ALLOWED;
  }
  const { error } = await db
    .from('egg_collections')
    .insert({ room_id: p.room_id, slot_id: p.slot_id, collect_date: p.date, ...row });
  if (error?.code !== '23505') return error ? failed(error) : { status: 'sent' };
  // Already there. If the figures match, this is our own entry sent a second time.
  const { data: old, error: e2 } = await db
    .from('egg_collections')
    .select('eggs, broken')
    .eq('room_id', p.room_id)
    .eq('slot_id', p.slot_id)
    .eq('collect_date', p.date)
    .maybeSingle();
  if (e2) return failed(e2);
  if (old && old.eggs === p.eggs && old.broken === p.broken) return { status: 'sent' };
  return {
    status: 'refused',
    error: `Someone already entered ${old?.eggs ?? 'a figure'} for this. Check the figure, then remove this one.`,
  };
}

async function sendBirds(p: BirdEntry): Promise<Outcome> {
  const db = createClient();
  const row = {
    mortality: p.mortality,
    culls: p.culls,
    feed_kg: p.feed_kg,
    mortality_cause: p.mortality_cause,
    change_reason: p.change_reason,
  };
  for (let tries = 0; tries < 2; tries++) {
    const { data: old, error } = await db
      .from('daily_bird_records')
      .select('id, mortality, culls, feed_kg, mortality_cause')
      .eq('flock_id', p.flock_id)
      .eq('record_date', p.date)
      .maybeSingle();
    if (error) return failed(error);
    if (!old) {
      const { error: e } = await db
        .from('daily_bird_records')
        .insert({ flock_id: p.flock_id, record_date: p.date, ...row });
      if (e?.code === '23505') continue; // saved by another tab or an earlier try: compare with it
      return e ? failed(e) : { status: 'sent' };
    }
    const same =
      old.mortality === p.mortality &&
      old.culls === p.culls &&
      (old.feed_kg == null ? null : Number(old.feed_kg)) === p.feed_kg &&
      (old.mortality_cause ?? null) === p.mortality_cause;
    if (same) return { status: 'sent' };
    const { data, error: e } = await db.from('daily_bird_records').update(row).eq('id', old.id).select('id');
    if (e) return failed(e);
    return data?.length ? { status: 'sent' } : NOT_ALLOWED;
  }
  return { status: 'offline' };
}

async function sendReading(p: TankReading): Promise<Outcome> {
  const { error } = await createClient().from('tank_readings').insert(p);
  // One reading per tank per moment: if it is already there, it is this one.
  return error && error.code !== '23505' ? failed(error) : { status: 'sent' };
}

async function sendSale(s: SaleEntry): Promise<Outcome> {
  const db = createClient();
  const { data: id, error } = await db.rpc('create_sale', {
    p_customer: s.customer,
    p_buyer: s.buyer,
    p_collected_by: s.collectedBy,
    p_purpose: s.purpose,
    p_purpose_note: s.purposeNote,
    p_note: s.note,
    p_items: s.items,
    p_paid: s.paid,
    p_method: s.paid ? s.method : null,
    p_reference: s.reference,
    p_client_ref: s.client_ref,
    p_sale_date: s.sale_date,
  });
  if (error) return failed(error);
  const { data: sale } = await db.from('sales').select('status').eq('id', id).single();
  return {
    status: 'sent',
    message:
      sale?.status === 'released'
        ? `Sale ${id} saved. The eggs can go.`
        : `Sale ${id} saved. Do NOT release the eggs yet: payment is not confirmed.`,
  };
}

/** Sends one queued record. The queue calls this for each record that is waiting. */
export function send(job: Job): Promise<Outcome> {
  switch (job.kind) {
    case 'eggs':
      return sendEggs(job.payload as EggEntry);
    case 'birds':
      return sendBirds(job.payload as BirdEntry);
    case 'water':
      return sendReading(job.payload as TankReading);
    case 'sale':
      return sendSale(job.payload as SaleEntry);
  }
}
