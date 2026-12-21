// Use only when nobody can sign in as admin (for example the admin forgot the password).
// Run on a computer that has the project and its .env.local file:
//   node --env-file=.env.local scripts/reset-password.mjs <username> <new password>
// The person signs in with the new password and is asked to choose their own.
import { createClient } from '@supabase/supabase-js';

const [username, password] = process.argv.slice(2);
if (!username || !password || password.length < 8) {
  console.error(
    'Usage: node --env-file=.env.local scripts/reset-password.mjs <username> <new password of 8+ characters>',
  );
  process.exit(1);
}
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false },
});
const { data: who, error } = await db
  .from('profiles')
  .select('id, full_name, active')
  .eq('username', username.toLowerCase())
  .maybeSingle();
if (error || !who) {
  console.error(error?.message ?? `No login called "${username}".`);
  process.exit(1);
}
const { error: e } = await db.auth.admin.updateUserById(who.id, { password });
if (e) {
  console.error(e.message);
  process.exit(1);
}
await db.from('profiles').update({ must_change_password: true, active: true }).eq('id', who.id);
console.log(`Done. ${who.full_name} can sign in as "${username}" with the new password, then choose their own.`);
