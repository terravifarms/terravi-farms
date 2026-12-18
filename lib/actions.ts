'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient as createPlainClient } from '@supabase/supabase-js';
import { createAdminClient, createClient } from './supabase/server';
import { getMe, isBoss } from './auth';
import { today } from './format';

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

// ---------------------------------------------------------------- login
const domain = () => process.env.STAFF_EMAIL_DOMAIN || 'staff.terravi.example';
const toEmail = (u: string) => (u.includes('@') ? u : `${u}@${domain()}`).toLowerCase();

export async function login(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const { error } = await db.auth.signInWithPassword({
    email: toEmail(text(f, 'username') ?? ''),
    password: String(f.get('password') ?? ''),
  });
  if (error)
    return {
      ok: false,
      message:
        error.status === 400 ? 'Wrong username or password.' : 'Could not sign in. Check the connection and try again.',
    };
  redirect('/');
}
export async function logout() {
  const db = await createClient();
  await db.auth.signOut();
  redirect('/login');
}

// ---------------------------------------------------------------- birds
export async function saveBirds(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const flock_id = int(f, 'flock_id');
  const record_date = text(f, 'date') ?? today();
  const row = {
    mortality: int(f, 'mortality'),
    culls: int(f, 'culls'),
    feed_kg: number(f, 'feed_kg'),
    note: text(f, 'note'),
    mortality_cause: text(f, 'mortality_cause'),
    change_reason: text(f, 'change_reason'),
  };
  const { data: old } = await db
    .from('daily_bird_records')
    .select('id')
    .eq('flock_id', flock_id)
    .eq('record_date', record_date)
    .maybeSingle();
  if (!old)
    return result((await db.from('daily_bird_records').insert({ flock_id, record_date, ...row })).error, 'Saved');
  const { data, error } = await db.from('daily_bird_records').update(row).eq('id', old.id).select('id');
  return result(error ?? (data?.length ? null : { message: 'You are not allowed to do that.' }), 'Updated');
}
export async function addTreatment(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const item_id = number(f, 'item_id');
  let product_name = text(f, 'product_name');
  if (item_id && !product_name)
    product_name = (await db.from('items').select('name').eq('id', item_id).single()).data?.name ?? null;
  if (!product_name) return { ok: false, message: 'Choose or type the product.' };
  return result(
    (
      await db.from('treatments').insert({
        flock_id: int(f, 'flock_id'),
        treatment_date: text(f, 'date'),
        kind: text(f, 'kind'),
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
        p_date: text(f, 'date'),
        p_birds: int(f, 'birds'),
        p_note: text(f, 'note'),
      })
    ).error,
    'Birds moved',
  );
}

// ---------------------------------------------------------------- egg stock
export async function gradeEggs(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const size = int(f, 'crate_size') || 30;
  return result(
    (
      await db.from('egg_gradings').insert({
        graded_on: text(f, 'date'),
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
  return result(
    (
      await db.from('egg_adjustments').insert({
        adjust_date: text(f, 'date'),
        eggs,
        reason: text(f, 'reason'),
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
export type SaleInput = {
  customer: number | null;
  buyer: string;
  collectedBy: string;
  purpose: string;
  purposeNote: string;
  note: string;
  items: { size_id: number | null; crates: number; loose_eggs: number; bonus_crates: number; price: number | null }[];
  paid: number | null;
  method: string;
  reference: string;
};
export async function createSale(s: SaleInput): Promise<State> {
  const db = await createClient();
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
  });
  if (error) return result(error, '');
  const { data: sale } = await db.from('sales').select('status').eq('id', id).single();
  return result(
    null,
    sale?.status === 'released'
      ? `Sale ${id} saved. The eggs can go.`
      : `Sale ${id} saved. Do NOT release the eggs yet: payment is not confirmed.`,
  );
}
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
        p_method: text(f, 'method'),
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
  const row: Record<string, unknown> = {
    name: text(f, 'name'),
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
  return result(
    (
      await db.from('item_movements').insert({
        item_id: int(f, 'item_id'),
        move_date: text(f, 'date'),
        direction: text(f, 'direction'),
        quantity: number(f, 'quantity'),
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
  const row = {
    name: text(f, 'name'),
    category: text(f, 'category'),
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
  const db = await createClient();
  return result(
    (
      await db.from('water_tanks').insert({
        name: text(f, 'name'),
        capacity_litres: int(f, 'capacity_litres'),
        low_pct: int(f, 'low_pct') || 25,
        serves: text(f, 'serves'),
      })
    ).error,
    'Tank added',
  );
}
export async function readTank(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  return result(
    (
      await db.from('tank_readings').insert({
        tank_id: int(f, 'tank_id'),
        level_litres: int(f, 'level_litres'),
        refill_litres: int(f, 'refill_litres'),
        note: text(f, 'note'),
      })
    ).error,
    'Reading saved',
  );
}

// ---------------------------------------------------------------- alerts and settings
export async function ackAlert(f: FormData) {
  const me = await getMe();
  const db = await createClient();
  if (me) await db.from('alert_acks').insert({ alert_key: text(f, 'key'), acked_by: me.id });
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
          updated_at: new Date().toISOString(),
        })
        .eq('id', true)
    ).error,
    'Settings saved',
  );
}
export async function savePrice(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  return result(
    (
      await db.from('egg_prices').upsert(
        {
          size_id: int(f, 'size_id'),
          low_price: number(f, 'low_price'),
          high_price: number(f, 'high_price'),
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
export async function placeFlock(_: State, f: FormData): Promise<State> {
  const db = await createClient();
  const room_id = int(f, 'room_id');
  const placed = text(f, 'date_placed') ?? today();
  const { error } = await db.from('flocks').insert({
    room_id,
    batch_code: text(f, 'batch_code'),
    breed: text(f, 'breed'),
    source: text(f, 'source'),
    date_placed: placed,
    count_date: placed,
    age_days_at_placement: int(f, 'age_days'),
    stage: text(f, 'stage'),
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
          batch_code: text(f, 'batch_code'),
          breed: text(f, 'breed'),
          source: text(f, 'source'),
          stage: text(f, 'stage'),
        })
        .eq('id', id)
    ).error,
    'Flock updated',
  );
}
// ---------------------------------------------------------------- logins
const USERNAME = /^[a-z0-9._-]{3,30}$/;
const badName = (u: string) => (USERNAME.test(u) ? null : 'Username: 3 to 30 small letters or numbers, no spaces.');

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
          role: text(f, 'role') ?? 'staff',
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
  const username = (text(f, 'username') ?? target.username).toLowerCase();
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
      full_name: text(f, 'full_name'),
      username,
      role: text(f, 'role'),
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
