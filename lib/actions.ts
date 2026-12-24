'use server';

import { revalidatePath } from 'next/cache';
import { createClient as createPlainClient } from '@supabase/supabase-js';
import { createAdminClient, createClient } from './supabase/server';
import { getMe, isBoss } from './auth';
import { Constants, type Enum } from './database';
import type { TablesInsert } from './database.types';
import { today } from './format';
import { badName, toEmail } from './usernames';

export type State = { ok: boolean; message: string } | null;

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim() || null;
const number = (f: FormData, k: string) => {
  const v = text(f, k);
  return v == null || Number.isNaN(Number(v)) ? null : Number(v);
};
const int = (f: FormData, k: string) => {
  const v = number(f, k);
  return v == null ? 0 : Math.trunc(v);
};
/** Text the form always sends. If it is missing, the database refuses the blank with its own message. */
const need = (f: FormData, k: string) => text(f, k) ?? '';
/** A date field. The forms always send one; today is the safe fallback. */
const date = (f: FormData, k = 'date') => text(f, k) ?? today();
/** For a change: a blank field leaves the saved value as it is. */
const keep = (f: FormData, k: string) => text(f, k) ?? undefined;
/** One of the database's fixed lists, such as the payment methods. Anything else gives null. */
const pick = <E extends keyof typeof Constants.public.Enums>(f: FormData, k: string, list: E) => {
  const v = text(f, k);
  return (Constants.public.Enums[list] as readonly string[]).includes(v ?? '') ? (v as Enum<E>) : null;
};

function result(error: { message: string; code?: string } | null, done: string): State {
  if (error) {
    const friendly: Record<string, string> = {
      '23505': 'That already exists.',
      '42501': 'You are not allowed to do that.',
      '23514': 'Some details are missing or not possible. Check the numbers.',
    };
    return { ok: false, message: (error.code && friendly[error.code]) || error.message };
  }
  revalidatePath('/', 'layout');
  return { ok: true, message: done };
}

// ---------------------------------------------------------------- birds
// Egg counts, daily bird records, tank readings and new sales are not here. They are saved through the
// offline queue (lib/offline/), so they can be typed without network and sent later.
export async function addTreatment(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const item_id = number(f, 'item_id');
  let product_name = text(f, 'product_name');
  if (item_id && !product_name)
    product_name = (await db.from('items').select('name').eq('id', item_id).single()).data?.name ?? null;
  if (!product_name) return { ok: false, message: 'Choose or type the product.' };
  const kind = pick(f, 'kind', 'treatment_kind');
  if (!kind) return { ok: false, message: 'Choose the kind of treatment.' };
  return result(
    (
      await db.from('treatments').insert({
        flock_id: int(f, 'flock_id'),
        treatment_date: date(f),
        kind,
        item_id,
        product_name,
        dose: text(f, 'dose'),
        route: text(f, 'route'),
        note: text(f, 'note'),
      })
    ).error,
    'Treatment recorded',
  );
}
export async function moveBirds(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  return result(
    (
      await db.rpc('move_birds', {
        p_from: int(f, 'from'),
        p_to: int(f, 'to'),
        p_date: date(f),
        p_birds: int(f, 'birds'),
        p_note: text(f, 'note'),
      })
    ).error,
    'Birds moved',
  );
}

/** New birds placed, birds sold, birds moved or a recount (FR-BRD-10, 11). The database checks every rule. */
export async function recordBirdChange(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const kind = pick(f, 'kind', 'bird_change_kind');
  if (!kind) return { ok: false, message: 'Choose what happened.' };
  if (!text(f, 'birds')) return { ok: false, message: 'Type how many birds.' };
  const { error } = await db.rpc('record_bird_change', {
    p_flock: int(f, 'flock_id'),
    p_kind: kind,
    p_date: date(f),
    p_birds: int(f, 'birds'),
    p_to: kind === 'moved' ? int(f, 'to') : undefined,
    p_buyer: text(f, 'buyer') ?? undefined,
    p_amount: number(f, 'amount') ?? undefined,
    p_note: text(f, 'note') ?? undefined,
    p_reason: text(f, 'reason') ?? undefined,
  });
  const done = {
    placed: 'New birds added to the room.',
    sold: 'Birds sold. They are off the room.',
    moved: 'Birds moved. Both rooms are updated.',
    recount: 'Count saved. The room now has the number you counted.',
  }[kind];
  return result(error, done);
}

/** A line on the vaccination timetable, by the age of the birds (FR-BRD-07). Admin only, by the access rules. */
export async function saveVaccinePlan(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const id = number(f, 'id');
  const name = text(f, 'name');
  const kind = pick(f, 'kind', 'treatment_kind') ?? 'vaccine';
  const weeks = number(f, 'age_weeks');
  const days = number(f, 'age_days');
  if (!name) return { ok: false, message: 'Give the name of the vaccine or medicine.' };
  if (weeks == null && days == null) return { ok: false, message: 'Give the age of the birds, in days or weeks.' };
  const row = {
    name,
    kind,
    age_days: Math.round((weeks ?? 0) * 7 + (days ?? 0)),
    route: text(f, 'route'),
    item_id: number(f, 'item_id'),
    note: text(f, 'note'),
    active: f.get('active') !== 'no',
  };
  const { error } = id
    ? await db.from('vaccine_plan').update(row).eq('id', id)
    : await db.from('vaccine_plan').insert(row);
  if (error?.code === '42501') return { ok: false, message: 'Only the admin can change the timetable.' };
  return result(error, id ? 'Timetable saved' : `${name} added to the timetable`);
}
/** Mark a dose on the timetable as given. It is saved as a treatment, so it shows on the room's card too. */
export async function giveDose(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const plan = int(f, 'plan_id');
  const { data: p } = await db.from('vaccine_plan').select('*, items(name)').eq('id', plan).maybeSingle();
  if (!p) return { ok: false, message: 'That dose is no longer on the timetable.' };
  // One or more rooms: rooms of the same age get the dose together.
  const flocks = [
    ...new Set(
      f
        .getAll('flock_id')
        .map(Number)
        .filter((n) => Number.isInteger(n) && n > 0),
    ),
  ];
  if (!flocks.length) return { ok: false, message: 'Tick the rooms that had the dose.' };
  const { error } = await db.from('treatments').insert(
    flocks.map((flock_id) => ({
      flock_id,
      treatment_date: date(f),
      kind: p.kind,
      item_id: p.item_id,
      product_name: (p.items as { name: string } | null)?.name ?? p.name,
      route: p.route,
      note: text(f, 'note'),
      plan_id: plan,
    })),
  );
  if (error?.code === '23505')
    return { ok: false, message: 'One of these rooms already has that dose marked as given. Reload the page.' };
  return result(error, `${p.name} marked as given in ${flocks.length} room${flocks.length === 1 ? '' : 's'}`);
}

// ---------------------------------------------------------------- egg stock
export async function gradeEggs(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const size = int(f, 'crate_size') || 30;
  return result(
    (
      await db.from('egg_gradings').insert({
        graded_on: date(f),
        size_id: int(f, 'size_id'),
        eggs: int(f, 'crates') * size + int(f, 'loose'),
      })
    ).error,
    'Sorted eggs recorded',
  );
}
export async function adjustEggs(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const eggs =
    (int(f, 'crates') * (int(f, 'crate_size') || 30) + int(f, 'loose')) * (f.get('direction') === 'out' ? -1 : 1);
  const reason = pick(f, 'reason', 'adjust_reason');
  if (!reason) return { ok: false, message: 'Choose the reason for the change.' };
  return result(
    (
      await db.from('egg_adjustments').insert({
        adjust_date: date(f),
        eggs,
        reason,
        note: text(f, 'note') ?? '',
        size_id: number(f, 'size_id'),
      })
    ).error,
    'Stock adjusted',
  );
}
export async function closeDay(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const counted = int(f, 'crates') * (int(f, 'crate_size') || 30) + int(f, 'loose');
  return result(
    (await db.rpc('close_day', { p_date: text(f, 'date'), p_counted: counted, p_note: text(f, 'note') })).error,
    'Day closed',
  );
}

// ---------------------------------------------------------------- sales and payments
export async function releaseSale(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  return result(
    (await db.rpc('release_sale', { p_sale: int(f, 'id'), p_override: text(f, 'reason') })).error,
    'Eggs released',
  );
}
export async function voidSale(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  return result(
    (await db.rpc('void_sale', { p_sale: int(f, 'id'), p_reason: text(f, 'reason') })).error,
    'Sale cancelled',
  );
}
/** Cancels a wrong entry with a reason (FR-USR-16). It stops counting, and stays in Who did what. */
export async function cancelRecord(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const reason = text(f, 'reason') ?? (f.get('why') === 'other' ? null : text(f, 'why'));
  return result(
    (await db.rpc('cancel_record', { p_table: need(f, 'table'), p_id: int(f, 'id'), p_reason: reason ?? '' })).error,
    'Cancelled. It no longer counts, and Who did what keeps it with the reason.',
  );
}
export async function priceItem(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  return result(
    (await db.rpc('price_sale_item', { p_item: int(f, 'id'), p_price: number(f, 'price') })).error,
    'Price saved',
  );
}
export async function recordPayment(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  return result(
    (
      await db.rpc('record_payment', {
        p_customer: number(f, 'customer_id'),
        p_sale: number(f, 'sale_id'),
        p_amount: number(f, 'amount'),
        p_method: pick(f, 'method', 'pay_method'),
        p_reference: text(f, 'reference'),
      })
    ).error,
    'Payment recorded',
  );
}
export async function confirmPayment(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const ok = f.get('ok') === 'yes';
  return result(
    (await db.rpc('confirm_payment', { p_payment: int(f, 'id'), p_ok: ok, p_reason: text(f, 'reason') })).error,
    ok ? 'Payment confirmed' : 'Payment rejected',
  );
}
export async function saveCustomer(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const me = await getMe();
  const id = number(f, 'id');
  if (!text(f, 'name')) return { ok: false, message: "Enter the customer's name." };
  const row: TablesInsert<'customers'> = {
    name: need(f, 'name'),
    phone: text(f, 'phone'),
    type: text(f, 'type') ?? 'retailer',
    note: text(f, 'note'),
  };
  if (me && isBoss(me))
    Object.assign(row, {
      credit_allowed: f.get('credit_allowed') === 'on',
      credit_limit: number(f, 'credit_limit'),
      opening_balance: number(f, 'opening_balance') ?? 0,
    });
  return result(
    (id ? await db.from('customers').update(row).eq('id', id) : await db.from('customers').insert(row)).error,
    'Customer saved',
  );
}

// ---------------------------------------------------------------- supplies and water
export async function moveItem(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const direction = pick(f, 'direction', 'move_direction');
  if (!direction) return { ok: false, message: 'Choose in, out or count correction.' };
  return result(
    (
      await db.from('item_movements').insert({
        item_id: int(f, 'item_id'),
        move_date: date(f),
        direction,
        quantity: number(f, 'quantity') ?? 0,
        particulars: text(f, 'particulars'),
        room_id: number(f, 'room_id'),
        supplier: text(f, 'supplier'),
        unit_cost: number(f, 'unit_cost'),
        batch_no: text(f, 'batch_no'),
        expiry_date: text(f, 'expiry_date'),
        remarks: text(f, 'remarks'),
      })
    ).error,
    'Stock card updated',
  );
}
export async function saveItem(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const id = number(f, 'id');
  const category = pick(f, 'category', 'item_category');
  if (!category) return { ok: false, message: 'Choose what kind of item it is.' };
  if (!text(f, 'name')) return { ok: false, message: "Enter the item's name." };
  const row = {
    name: need(f, 'name'),
    category,
    unit: text(f, 'unit') ?? 'unit',
    cost_price: number(f, 'cost_price'),
    min_level: number(f, 'min_level') ?? 0,
    egg_withdrawal_days: int(f, 'egg_withdrawal_days'),
  };
  return result(
    (id ? await db.from('items').update(row).eq('id', id) : await db.from('items').insert(row)).error,
    'Item saved',
  );
}
export async function saveTank(_: State, f: FormData): Promise<State> {
  if (!text(f, 'name')) return { ok: false, message: "Enter the tank's name." };
  const db = await createClient();
  return result(
    (
      await db.from('water_tanks').insert({
        name: need(f, 'name'),
        capacity_litres: int(f, 'capacity_litres'),
        low_pct: int(f, 'low_pct') || 25,
        serves: text(f, 'serves'),
      })
    ).error,
    'Tank added',
  );
}

// ---------------------------------------------------------------- alerts and settings
export async function ackAlert(f: FormData) {
  const me = await getMe();
  const db = await createClient();
  if (me) await db.from('alert_acks').insert({ alert_key: need(f, 'key'), acked_by: me.id });
  revalidatePath('/dashboard');
}
export async function saveSettings(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  return result(
    (
      await db
        .from('settings')
        .update({
          bird_capacity: int(f, 'bird_capacity'),
          broken_in_total: f.get('broken_in_total') === 'yes',
          bonus_pct: number(f, 'bonus_pct') ?? 0,
          bonus_min_crates: int(f, 'bonus_min_crates'),
          mortality_alert_pct: number(f, 'mortality_alert_pct') ?? 0.5,
          production_drop_points: number(f, 'production_drop_points') ?? 10,
          late_entry_days: int(f, 'late_entry_days'),
          unpaid_alert_days: int(f, 'unpaid_alert_days'),
          water_litres_per_1000: number(f, 'water_litres_per_1000') ?? 250,
          water_drop_pct: number(f, 'water_drop_pct') ?? 30,
          updated_at: new Date().toISOString(),
        })
        .eq('id', true)
    ).error,
    'Settings saved',
  );
}
/** Where summaries are sent and what receipts show (FR-SUM-10, FR-SAL-10). */
export async function saveContacts(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const phone = text(f, 'summary_whatsapp')?.replace(/[^\d+]/g, '') ?? null;
  if (phone && !/^\+?\d{9,15}$/.test(phone))
    return { ok: false, message: 'Write the WhatsApp number with the country code, such as +233 24 123 4567.' };
  const email = text(f, 'summary_email');
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, message: 'Check the email address.' };
  return result(
    (
      await db
        .from('settings')
        .update({
          farm_name: text(f, 'farm_name') ?? 'Terravi Farms',
          farm_phone: text(f, 'farm_phone'),
          summary_whatsapp: phone,
          summary_email: email,
          updated_at: new Date().toISOString(),
        })
        .eq('id', true)
    ).error,
    'Saved',
  );
}
/** Add or change a collection time (FR-EGG-02). Times in use are switched off, never removed. */
export async function saveSlot(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const id = number(f, 'id');
  const label = text(f, 'label');
  const time = text(f, 'slot_time');
  if (!label || !time || !/^\d{2}:\d{2}/.test(time)) return { ok: false, message: 'Give the name and the time.' };
  const row = { label, slot_time: time, active: f.get('active') !== 'no' };
  const { error } = id
    ? await db.from('collection_slots').update(row).eq('id', id)
    : await db.from('collection_slots').insert(row);
  if (error?.code === '23505') return { ok: false, message: `There is already a collection called ${label}.` };
  return result(error, id ? 'Collection time saved' : `${label} added to the egg book`);
}
export async function savePrice(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  return result(
    (
      await db.from('egg_prices').upsert(
        {
          size_id: int(f, 'size_id'),
          low_price: number(f, 'low_price') ?? 0,
          high_price: number(f, 'high_price') ?? 0,
          effective_from: today(),
        },
        { onConflict: 'size_id,effective_from' },
      )
    ).error,
    'New price starts today',
  );
}
export async function addRoom(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const code = (text(f, 'code') ?? '').toUpperCase();
  const m = /^([A-Z]+)(\d+)$/.exec(code);
  if (!m) return { ok: false, message: 'Write the room like A4 or B5.' };
  let { data: block } = await db.from('blocks').select('id').eq('code', m[1]).maybeSingle();
  if (!block)
    block = (
      await db
        .from('blocks')
        .insert({ code: m[1], name: `Block ${m[1]}` })
        .select('id')
        .single()
    ).data;
  if (!block) return { ok: false, message: 'You are not allowed to do that.' };
  return result(
    (await db.from('rooms').insert({ block_id: block.id, code, capacity: number(f, 'capacity'), sort: Number(m[2]) }))
      .error,
    `Room ${code} added`,
  );
}
/** A new block, such as E, for a new house (FR-SET-08). */
export async function addBlock(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const code = (text(f, 'code') ?? '').toUpperCase();
  if (!/^[A-Z]{1,3}$/.test(code)) return { ok: false, message: 'Name the block with a letter, such as E.' };
  const { error } = await db.from('blocks').insert({ code, name: text(f, 'name') ?? `Block ${code}` });
  if (error?.code === '23505') return { ok: false, message: `Block ${code} is already there.` };
  return result(error, `Block ${code} added. Add its rooms below.`);
}
/** A new room saved with its birds in one step (FR-SET-09). */
export async function addRoomWithBirds(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const stage = pick(f, 'stage', 'flock_stage');
  if (!stage) return { ok: false, message: 'Choose laying, growing or brooding.' };
  if (!text(f, 'birds')) return { ok: false, message: 'Type the number of birds. Type 0 if they will be moved in.' };
  const code = (text(f, 'code') ?? '').toUpperCase();
  const { error } = await db.rpc('add_room', {
    p_block: int(f, 'block_id'),
    p_code: code,
    p_capacity: number(f, 'capacity') as number, // blank is saved as "not set"
    p_birds: int(f, 'birds'),
    p_stage: stage,
    p_date: date(f, 'date_placed'),
    p_age_days: Math.round((number(f, 'age_weeks') ?? 0) * 7),
    p_breed: text(f, 'breed') ?? undefined,
    p_source: text(f, 'source') ?? undefined,
    p_batch: text(f, 'batch_code') ?? undefined,
  });
  return result(error, `Room ${code} added with its birds. It is now in the egg book and the bird record.`);
}
/** A growing flock starts laying: it gets rows in the egg book (FR-SET-10). */
export async function startLaying(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const { data, error } = await db
    .from('flocks')
    .update({ stage: 'laying' })
    .eq('id', int(f, 'id'))
    .select('id')
    .maybeSingle();
  if (!error && !data) return { ok: false, message: 'You are not allowed to do that.' };
  return result(error, 'Marked as laying. The room now has rows in the egg book.');
}
export async function placeFlock(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const room_id = int(f, 'room_id');
  const placed = date(f, 'date_placed');
  const stage = pick(f, 'stage', 'flock_stage');
  if (!stage) return { ok: false, message: 'Choose the stage: brooding, growing or laying.' };
  if (!text(f, 'batch_code')) return { ok: false, message: 'Enter the batch code.' };
  const { error } = await db.from('flocks').insert({
    room_id,
    batch_code: need(f, 'batch_code'),
    breed: text(f, 'breed'),
    source: text(f, 'source'),
    date_placed: placed,
    count_date: placed,
    age_days_at_placement: int(f, 'age_days'),
    stage,
    starting_birds: int(f, 'birds'),
  });
  if (!error) await db.from('rooms').update({ status: 'occupied' }).eq('id', room_id);
  return result(error, 'Flock placed');
}
export async function updateFlock(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const id = int(f, 'id');
  if (f.get('close') === 'yes') {
    const { data, error } = await db
      .from('flocks')
      .update({ closed_on: today() })
      .eq('id', id)
      .select('room_id')
      .maybeSingle();
    if (data) await db.from('rooms').update({ status: 'cleaning' }).eq('id', data.room_id);
    return result(error, 'Flock closed');
  }
  return result(
    (
      await db
        .from('flocks')
        .update({
          batch_code: keep(f, 'batch_code'),
          breed: text(f, 'breed'),
          source: text(f, 'source'),
          stage: pick(f, 'stage', 'flock_stage') ?? undefined,
        })
        .eq('id', id)
    ).error,
    'Flock updated',
  );
}
// ---------------------------------------------------------------- logins

/** The admin adds a person. They must choose their own password the first time they sign in. */
export async function addUser(_: State, f: FormData): Promise<State> {
  const me = await getMe();
  if (!me?.active || !isBoss(me)) return { ok: false, message: 'You are not allowed to do that.' };
  const username = (text(f, 'username') ?? '').toLowerCase();
  const password = String(f.get('password') ?? '');
  const bad = badName(username);
  if (bad) return { ok: false, message: bad };
  if (password.length < 8) return { ok: false, message: 'The first password needs at least 8 characters.' };
  const { data, error } = await createAdminClient().auth.admin.createUser({
    email: toEmail(username),
    password,
    email_confirm: true,
    user_metadata: { full_name: text(f, 'full_name') },
  });
  if (error)
    return { ok: false, message: /registered|exists/i.test(error.message) ? 'That username is taken.' : error.message };
  const db = await createClient(); // as the signed-in admin, so the database rules still apply
  return result(
    (
      await db
        .from('profiles')
        .update({
          role: pick(f, 'role', 'user_role') ?? 'staff',
          phone: text(f, 'phone'),
          active: true,
          must_change_password: true,
          can_confirm_payments: f.get('can_confirm_payments') === 'on',
        })
        .eq('id', data.user.id)
    ).error,
    `${username} can now sign in, and will be asked to choose a new password`,
  );
}

/** The admin changes someone else's name, username, job, access or password. */
export async function updateUser(_: State, f: FormData): Promise<State> {
  const me = await getMe();
  if (!me?.active || !isBoss(me)) return { ok: false, message: 'You are not allowed to do that.' };
  const db = await createClient();
  const id = text(f, 'id') ?? '';
  if (id === me.id) return { ok: false, message: 'Change your own login on the My account page.' };
  const { data: target } = await db.from('profiles').select('username').eq('id', id).maybeSingle();
  if (!target) return { ok: false, message: 'Person not found.' };
  const username = (text(f, 'username') ?? target.username ?? '').toLowerCase();
  const password = String(f.get('password') ?? '');
  const bad = badName(username);
  if (bad) return { ok: false, message: bad };
  if (password && password.length < 8) return { ok: false, message: 'The new password needs at least 8 characters.' };
  if (username !== target.username || password) {
    const { error } = await createAdminClient().auth.admin.updateUserById(id, {
      ...(username !== target.username ? { email: toEmail(username), email_confirm: true } : {}),
      ...(password ? { password } : {}),
    });
    if (error)
      return {
        ok: false,
        message: /registered|exists/i.test(error.message) ? 'That username is taken.' : error.message,
      };
  }
  const { error } = await db
    .from('profiles')
    .update({
      full_name: keep(f, 'full_name'),
      username,
      role: pick(f, 'role', 'user_role') ?? undefined,
      active: f.get('active') === 'on',
      can_confirm_payments: f.get('can_confirm_payments') === 'on',
      ...(password ? { must_change_password: true } : {}),
    })
    .eq('id', id);
  return result(error, password ? 'Saved. They will choose their own password at next sign-in.' : 'Saved');
}

/** Anyone changes their own name, username or password. The current password is checked first. */
export async function changeMyLogin(_: State, f: FormData): Promise<State> {
  const me = await getMe();
  if (!me?.active) return { ok: false, message: 'You are not allowed to do that.' };
  const current = String(f.get('current_password') ?? '');
  const next = String(f.get('new_password') ?? '');
  const again = String(f.get('confirm_password') ?? '');
  const username = (text(f, 'username') ?? me.username).toLowerCase();
  const bad = badName(username);
  if (bad) return { ok: false, message: bad };
  if (me.must_change_password && !next) return { ok: false, message: 'Choose a new password before you start.' };
  if (next && next.length < 8) return { ok: false, message: 'The new password needs at least 8 characters.' };
  if (next !== again) return { ok: false, message: 'The two new passwords are not the same.' };
  if (next && next === current) return { ok: false, message: 'The new password must be different from the old one.' };
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  const check = createPlainClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { error: wrong } = await check.auth.signInWithPassword({
    email: String(data?.claims.email ?? ''),
    password: current,
  });
  if (wrong) return { ok: false, message: 'Your current password is not right.' };
  const admin = createAdminClient();
  if (username !== me.username || next) {
    const { error } = await admin.auth.admin.updateUserById(me.id, {
      ...(username !== me.username ? { email: toEmail(username), email_confirm: true } : {}),
      ...(next ? { password: next } : {}),
    });
    if (error)
      return {
        ok: false,
        message: /registered|exists/i.test(error.message) ? 'That username is taken.' : error.message,
      };
  }
  // Changing the login can end the current session, so sign in again at once with the new details.
  if (username !== me.username || next)
    await db.auth.signInWithPassword({ email: toEmail(username), password: next || current });
  const { error } = await admin
    .from('profiles')
    .update({
      full_name: text(f, 'full_name') ?? me.full_name,
      username,
      ...(next ? { must_change_password: false } : {}),
    })
    .eq('id', me.id);
  return result(error, next ? 'Saved. Use your new password next time you sign in.' : 'Saved');
}

// ---------------------------------------------------------------- money and accounts (phase 3)
// Balances and book entries are never typed: these only save the records. The database makes the entries.
const CATEGORY_OK = (v: string | null) =>
  (Constants.public.Enums.expense_category as readonly string[]).includes(v ?? '');

/** FR-EXP-01, 02, 04: an expense or purchase, paid from an account or owed to a supplier. */
export async function recordExpense(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const category = text(f, 'category');
  if (!CATEGORY_OK(category)) return { ok: false, message: 'Choose what the money was for.' };
  const from = text(f, 'paid_from');
  const { error } = await db.rpc('record_expense', {
    p_date: date(f),
    p_category: category as Enum<'expense_category'>,
    p_amount: number(f, 'amount') as number,
    p_account: from && from !== 'owed' ? Number(from) : undefined,
    p_supplier: number(f, 'supplier_id') ?? undefined,
    p_payee: text(f, 'payee') ?? undefined,
    p_details: text(f, 'details') ?? undefined,
    p_item: number(f, 'item_id') ?? undefined,
    p_quantity: number(f, 'quantity') ?? undefined,
    p_staff: number(f, 'staff_id') ?? undefined,
  });
  return result(error, from === 'owed' ? 'Saved. The farm owes the supplier this amount.' : 'Expense saved');
}
export async function addSupplier(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const name = text(f, 'name');
  if (!name) return { ok: false, message: 'Give the supplier’s name.' };
  const row = {
    name,
    phone: text(f, 'phone'),
    supplies: text(f, 'supplies'),
    opening_owed: number(f, 'opening_owed') ?? 0,
  };
  const id = number(f, 'id');
  const { error } = id
    ? await db.from('suppliers').update(row).eq('id', id)
    : await db.from('suppliers').insert({ ...row, created_by: (await getMe())?.id });
  if (error?.code === '23505') return { ok: false, message: `There is already a supplier called ${name}.` };
  return result(error, id ? 'Supplier saved' : `${name} added`);
}
export async function paySupplier(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const { error } = await db.rpc('pay_supplier', {
    p_supplier: int(f, 'supplier_id'),
    p_account: int(f, 'account_id'),
    p_date: date(f),
    p_amount: number(f, 'amount') as number,
    p_note: text(f, 'note') ?? undefined,
  });
  return result(error, 'Payment saved');
}
export async function transferMoney(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const { error } = await db.rpc('transfer_money', {
    p_from: int(f, 'from'),
    p_to: int(f, 'to'),
    p_date: date(f),
    p_amount: number(f, 'amount') as number,
    p_note: text(f, 'note') ?? undefined,
  });
  return result(error, 'Money moved');
}
/** FR-BNK-05: the balance on the statement or the cash count, against the system's. */
export async function checkAccount(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const { data, error } = await db.rpc('check_account', {
    p_account: int(f, 'account_id'),
    p_date: date(f),
    p_statement: number(f, 'statement') as number,
    p_note: text(f, 'note') ?? undefined,
  });
  if (error) return result(error, '');
  const d = Number(data);
  return result(
    null,
    d === 0
      ? 'It matches.'
      : `Difference: GH₵ ${Math.abs(d).toLocaleString('en-GB', { minimumFractionDigits: 2 })} ${d < 0 ? 'less' : 'more'} than the system shows. Look for an entry that is missing or wrong.`,
  );
}
export async function saveAccount(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const kind = pick(f, 'kind', 'account_kind');
  const name = text(f, 'name');
  if (!name || !kind) return { ok: false, message: 'Give the account a name and choose its kind.' };
  const row = {
    name,
    kind,
    number: text(f, 'number'),
    opening_balance: number(f, 'opening_balance') ?? 0,
    active: f.get('active') !== 'no',
  };
  const id = number(f, 'id');
  const { error } = id
    ? await db.from('money_accounts').update(row).eq('id', id)
    : await db.from('money_accounts').insert({ ...row, sort: 10 });
  if (error?.code === '23505') return { ok: false, message: `There is already an account called ${name}.` };
  return result(error, id ? 'Account saved' : `${name} added`);
}
export async function saveBooksStart(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  return result(
    (
      await db
        .from('settings')
        .update({ books_start: date(f, 'books_start') })
        .eq('id', true)
    ).error,
    'Saved. Opening balances are as at this day.',
  );
}
export async function cancelMoney(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const reason = text(f, 'reason') ?? text(f, 'why');
  return result(
    (await db.rpc('cancel_money', { p_table: need(f, 'table'), p_id: int(f, 'id'), p_reason: reason ?? '' })).error,
    'Cancelled. It stays in the day book, marked cancelled, and no longer counts.',
  );
}
export async function saveAsset(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const name = text(f, 'name');
  if (!name) return { ok: false, message: 'Give the name, such as “Pen house B” or “Pick-up”.' };
  const row = {
    name,
    bought_on: date(f, 'bought_on'),
    cost: number(f, 'cost') ?? 0,
    life_years: number(f, 'life_years') ?? 10,
    note: text(f, 'note'),
    active: f.get('active') !== 'no',
  };
  const id = number(f, 'id');
  const { error } = id
    ? await db.from('fixed_assets').update(row).eq('id', id)
    : await db.from('fixed_assets').insert(row);
  return result(error, id ? 'Saved' : `${name} added`);
}

// ---------------------------------------------------------------- payroll and tax
export async function saveStaffPay(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const name = text(f, 'name');
  const pay = number(f, 'monthly_pay');
  if (!name || pay == null) return { ok: false, message: 'Give the name and the monthly pay.' };
  const row = {
    name,
    job: text(f, 'job'),
    monthly_pay: pay,
    pays_ssnit: f.get('pays_ssnit') !== 'no',
    ssnit_number: text(f, 'ssnit_number'),
    active: f.get('active') !== 'no',
  };
  const id = number(f, 'id');
  const { error } = id ? await db.from('staff_pay').update(row).eq('id', id) : await db.from('staff_pay').insert(row);
  return result(error, id ? 'Saved' : `${name} added to the payroll`);
}
/** FR-PRL-02: the whole month in one step. Advance and PAYE come per person as advance_<id>, paye_<id>. */
export async function runPayroll(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const month = text(f, 'month');
  if (!month || !/^\d{4}-\d{2}$/.test(month)) return { ok: false, message: 'Choose the month.' };
  const ids = f.getAll('staff').map(Number).filter(Number.isInteger);
  const lines = ids.map((id) => ({
    staff_id: id,
    advance: number(f, `advance_${id}`) ?? 0,
    paye: number(f, `paye_${id}`) ?? 0,
  }));
  const { error } = await db.rpc('run_payroll', {
    p_month: `${month}-01`,
    p_account: int(f, 'account_id'),
    p_paid_on: date(f),
    p_lines: lines,
  });
  return result(error, 'Wages paid. The payslips are ready below.');
}
export async function saveRates(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  return result(
    (
      await db
        .from('settings')
        .update({
          ssnit_worker_pct: number(f, 'ssnit_worker_pct') ?? 5.5,
          ssnit_farm_pct: number(f, 'ssnit_farm_pct') ?? 13,
          payroll_rates_confirmed: f.get('confirmed') === 'yes',
        })
        .eq('id', true)
    ).error,
    'Rates saved',
  );
}
/** FR-TAX-01: off at the start. Set with the accountant. */
export async function saveTax(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const on = f.get('vat_on') === 'yes';
  const rate = number(f, 'vat_rate') ?? 0;
  if (on && rate <= 0) return { ok: false, message: 'Give the total tax rate on sales, as the accountant sets it.' };
  return result(
    (
      await db
        .from('settings')
        .update({ vat_on: on, vat_rate: rate, tin: text(f, 'tin') })
        .eq('id', true)
    ).error,
    on ? `Tax is on: ${rate}% is added to each sale from now on.` : 'Tax is off.',
  );
}
