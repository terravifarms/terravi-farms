'use server';

// Signing in and out, the 6-digit code from the phone, backup codes, and the lock after 5 wrong tries.
// FR-USR-10 to FR-USR-14 and FR-ACT-07. The database checks the same rules again (app_role, session_state).
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import type { State } from './actions';
import { getMe, isBoss } from './auth';
import { hashCode, makeBackupCodes, tidyCode } from './backup-codes';
import { deviceName } from './device';
import { createAdminClient, createClient } from './supabase/server';
import { mustGo } from './next-step';
import { toEmail } from './usernames';

const NO_LINE = 'Could not sign in. Check the connection and try again.';
const where = async () => deviceName((await headers()).get('user-agent'));
const field = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

function lockedText(until: string) {
  const m = Math.max(1, Math.ceil((Date.parse(until) - Date.now()) / 60000));
  return `This login is locked after 5 wrong tries. Try again in ${m} minute${m === 1 ? '' : 's'}, or ask the admin.`;
}

/** The signed-in person's id and username, read from the login itself (works before the code is typed). */
async function whoIsSigningIn() {
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  const id = data?.claims.sub;
  if (!id) return null;
  const { data: p } = await createAdminClient().from('profiles').select('username, role').eq('id', id).maybeSingle();
  return { db, id, username: p?.username ?? '', role: p?.role ?? 'staff' };
}

// ---------------------------------------------------------------- password
export async function login(_: State, f: FormData): Promise<State> {
  const username = field(f, 'username').toLowerCase().slice(0, 60);
  const password = String(f.get('password') ?? '');
  if (!username || !password) return { ok: false, message: 'Type your username and password.' };
  const admin = createAdminClient();
  const { data: until, error: down } = await admin.rpc('login_locked', { p_username: username });
  if (down) return { ok: false, message: NO_LINE };
  if (until) return { ok: false, message: lockedText(until) };

  const db = await createClient();
  const device = await where();
  const { data, error } = await db.auth.signInWithPassword({ email: toEmail(username), password });
  if (error) {
    if (error.status !== 400) return { ok: false, message: NO_LINE };
    const { data: locked } = await admin.rpc('login_failed', { p_username: username, p_device: device });
    return { ok: false, message: locked ? lockedText(locked) : 'Wrong username or password.' };
  }
  const { data: level } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
  await admin.rpc('log_sign_in', {
    p_user: data.user.id,
    p_event: level?.nextLevel === 'aal2' ? 'password right, phone code asked' : 'signed in',
    p_device: device,
  });
  return goOn(db);
}

/** After a step of signing in: on to the code, the code set-up, a new password, or the person's first screen. */
async function goOn(db: Awaited<ReturnType<typeof createClient>>): Promise<never> {
  const { data: state } = await db.rpc('session_state', { p_touch: true });
  redirect(mustGo(state) ?? '/');
}

export async function logout() {
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  if (data?.claims.sub)
    await createAdminClient().rpc('log_sign_in', {
      p_user: data.claims.sub,
      p_event: 'signed out',
      p_device: await where(),
    });
  await db.auth.signOut();
  redirect('/login');
}

/** The device was not used for an hour (FR-USR-10). Called by the screen; the database also checks by itself. */
export async function idleSignOut() {
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  if (data?.claims.sub)
    await createAdminClient().rpc('log_sign_in', {
      p_user: data.claims.sub,
      p_event: 'signed out after 1 hour',
      p_device: await where(),
    });
  await db.auth.signOut({ scope: 'local' });
  redirect('/login?why=idle');
}

// ---------------------------------------------------------------- the code from the phone
async function verifiedFactor(db: Awaited<ReturnType<typeof createClient>>) {
  const { data } = await db.auth.mfa.listFactors();
  return data?.totp.find((x) => x.status === 'verified') ?? null;
}

async function countWrong(username: string, what: string): Promise<State> {
  const { data: locked } = await createAdminClient().rpc('login_failed', {
    p_username: username,
    p_device: await where(),
    p_what: what,
  });
  if (locked) {
    await (await createClient()).auth.signOut({ scope: 'local' });
    return { ok: false, message: lockedText(locked) };
  }
  return null;
}

/** AT-21: after the right password, the code from Google Authenticator. */
export async function verifyCode(_: State, f: FormData): Promise<State> {
  const me = await whoIsSigningIn();
  if (!me) redirect('/login');
  const { data: until } = await createAdminClient().rpc('login_locked', { p_username: me.username });
  if (until) return { ok: false, message: lockedText(until) };
  const code = field(f, 'code').replace(/\s/g, '');
  if (!/^\d{6}$/.test(code)) return { ok: false, message: 'Type the 6 numbers the app shows.' };
  const factor = await verifiedFactor(me.db);
  if (!factor) redirect('/');
  const { error } = await me.db.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
  if (error) {
    const locked = await countWrong(me.username, 'wrong phone code');
    if (locked) return locked;
    return {
      ok: false,
      message: /expired|invalid|incorrect/i.test(error.message)
        ? 'That code is not right. Type the one the app shows now. If it keeps failing, check the phone’s clock.'
        : NO_LINE,
    };
  }
  await createAdminClient().rpc('log_sign_in', {
    p_user: me.id,
    p_event: 'signed in with phone code',
    p_device: await where(),
  });
  redirect('/');
}

/** Lost phone: a backup code lets the person in once and removes the old code, so a new one must be set up. */
export async function useBackupCode(_: State, f: FormData): Promise<State> {
  const me = await whoIsSigningIn();
  if (!me) redirect('/login');
  const admin = createAdminClient();
  const { data: until } = await admin.rpc('login_locked', { p_username: me.username });
  if (until) return { ok: false, message: lockedText(until) };
  const typed = field(f, 'backup');
  if (tidyCode(typed).length !== 8)
    return { ok: false, message: 'A backup code has 8 letters and numbers, like 4KQ7-82MD.' };
  const { data: hit } = await admin
    .from('backup_codes')
    .select('id')
    .eq('user_id', me.id)
    .eq('code_hash', hashCode(typed))
    .is('used_at', null)
    .maybeSingle();
  if (!hit) {
    const locked = await countWrong(me.username, 'wrong backup code');
    return locked ?? { ok: false, message: 'That backup code is not right, or it was used before.' };
  }
  await admin.from('backup_codes').update({ used_at: new Date().toISOString() }).eq('id', hit.id);
  const removed = await removeCode(me.id);
  if (removed) return { ok: false, message: removed };
  await admin.rpc('log_sign_in', {
    p_user: me.id,
    p_event: 'signed in with a backup code, phone code removed',
    p_device: await where(),
  });
  // The session is still the one from the password; with no code left, it may go on.
  await me.db.auth.refreshSession();
  redirect(me.role === 'admin' ? '/login/code' : '/account?code=removed');
}

/** Takes the code and the backup codes off a login. */
async function removeCode(userId: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.mfa.listFactors({ userId });
  if (error) return error.message;
  for (const x of data.factors) {
    const { error: e } = await admin.auth.admin.mfa.deleteFactor({ id: x.id, userId });
    if (e) return e.message;
  }
  await admin.from('backup_codes').delete().eq('user_id', userId);
  return null;
}

export type Setup = { factorId: string; qr: string; secret: string } | { error: string };

/** Step 1 of setting up the code: a new secret for the phone, shown as a QR code. */
export async function startCodeSetup(): Promise<Setup> {
  const me = await whoIsSigningIn();
  if (!me) return { error: 'Sign in first.' };
  if (await verifiedFactor(me.db)) return { error: 'The code is already set up for this login.' };
  const { data: all } = await me.db.auth.mfa.listFactors();
  for (const x of all?.all ?? []) if (x.status !== 'verified') await me.db.auth.mfa.unenroll({ factorId: x.id });
  const { data, error } = await me.db.auth.mfa.enroll({
    factorType: 'totp',
    issuer: 'Terravi Farms',
    friendlyName: `Phone ${new Date().toISOString().slice(0, 16)}`,
  });
  if (error || !data) return { error: error?.message ?? NO_LINE };
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

export type SetupDone = { ok: true; codes: string[] } | { ok: false; message: string } | null;

/** Step 2: the first code from the phone proves it works. Then the backup codes are made and shown once. */
export async function finishCodeSetup(_: SetupDone, f: FormData): Promise<SetupDone> {
  const me = await whoIsSigningIn();
  if (!me) return { ok: false, message: 'Sign in first.' };
  const code = field(f, 'code').replace(/\s/g, '');
  if (!/^\d{6}$/.test(code)) return { ok: false, message: 'Type the 6 numbers the app shows.' };
  const { error } = await me.db.auth.mfa.challengeAndVerify({ factorId: field(f, 'factor'), code });
  if (error)
    return {
      ok: false,
      message:
        'That code is not right. Type the one the app shows now, for Terravi Farms. Check the phone’s clock if it keeps failing.',
    };
  const codes = await saveBackupCodes(me.id);
  await createAdminClient().rpc('log_sign_in', {
    p_user: me.id,
    p_event: 'turned on the phone code',
    p_device: await where(),
  });
  return { ok: true, codes };
}

async function saveBackupCodes(userId: string) {
  const admin = createAdminClient();
  const codes = makeBackupCodes();
  await admin.from('backup_codes').delete().eq('user_id', userId);
  await admin.from('backup_codes').insert(codes.map((c) => ({ user_id: userId, code_hash: hashCode(c) })));
  return codes;
}

/** New backup codes for a login that already has the code. The old ones stop working. */
export async function newBackupCodes(_: SetupDone): Promise<SetupDone> {
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  if (!data?.claims.sub || data.claims.aal !== 'aal2') return { ok: false, message: 'Type your phone code first.' };
  const codes = await saveBackupCodes(data.claims.sub);
  await createAdminClient().rpc('log_sign_in', {
    p_user: data.claims.sub,
    p_event: 'made new backup codes',
    p_device: await where(),
  });
  return { ok: true, codes };
}

/** Staff may turn their own code off again. Admins always keep it. */
export async function turnOffCode(): Promise<State> {
  const me = await getMe();
  if (!me) redirect('/login');
  if (isBoss(me)) return { ok: false, message: 'Admins always need the code.' };
  const removed = await removeCode(me.id);
  if (removed) return { ok: false, message: removed };
  await createAdminClient().rpc('log_sign_in', {
    p_user: me.id,
    p_event: 'turned off the phone code',
    p_device: await where(),
  });
  revalidatePath('/', 'layout');
  return { ok: true, message: 'The phone code is off. You sign in with your password alone.' };
}

/** FR-USR-12: the admin resets a staff member's code, for a lost or changed phone. */
export async function resetCode(_: State, f: FormData): Promise<State> {
  const me = await getMe();
  if (!me?.active || !isBoss(me)) return { ok: false, message: 'You are not allowed to do that.' };
  const id = field(f, 'id');
  const { data: target } = await createAdminClient()
    .from('profiles')
    .select('role, full_name')
    .eq('id', id)
    .maybeSingle();
  if (!target) return { ok: false, message: 'Person not found.' };
  if (target.role === 'admin')
    return {
      ok: false,
      message: 'An admin’s code can only be reset by the developer. Use a backup code if you have one.',
    };
  const removed = await removeCode(id);
  if (removed) return { ok: false, message: removed };
  await createAdminClient().rpc('log_sign_in', {
    p_user: id,
    p_event: 'phone code reset by the admin',
    p_device: await where(),
    p_by: me.id,
  });
  revalidatePath('/settings');
  return {
    ok: true,
    message: `${target.full_name} now signs in with the password alone, and can set up the code again.`,
  };
}
