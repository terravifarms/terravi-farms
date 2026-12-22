// For the developer only: takes the phone code off a login, for an admin who lost the phone and the backup codes.
// (The admin resets a staff member's code in Settings. An admin's code can only be reset here.)
// Run on a computer that has the project and its .env.local file:
//   node --env-file=.env.local scripts/reset-code.mjs <username>
// The admin then signs in with the password and is asked to set up the code again on the new phone.
import { createClient } from '@supabase/supabase-js';

const [username] = process.argv.slice(2);
if (!username) {
  console.error('Usage: node --env-file=.env.local scripts/reset-code.mjs <username>');
  process.exit(1);
}
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false },
});
const { data: who, error } = await db
  .from('profiles')
  .select('id, full_name')
  .eq('username', username.toLowerCase())
  .maybeSingle();
if (error || !who) {
  console.error(error?.message ?? `No login called "${username}".`);
  process.exit(1);
}
const { data, error: e } = await db.auth.admin.mfa.listFactors({ userId: who.id });
if (e) {
  console.error(e.message);
  process.exit(1);
}
for (const f of data.factors) {
  const { error: d } = await db.auth.admin.mfa.deleteFactor({ id: f.id, userId: who.id });
  if (d) {
    console.error(d.message);
    process.exit(1);
  }
}
await db.from('backup_codes').delete().eq('user_id', who.id);
await db.from('login_locks').delete().eq('username', username.toLowerCase());
await db.rpc('log_sign_in', {
  p_user: who.id,
  p_event: 'phone code reset by the developer',
  p_device: 'reset-code script',
});
console.log(`Done. ${who.full_name} signs in with the password, then sets up the code on the new phone.`);
