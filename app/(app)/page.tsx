import { redirect } from 'next/navigation';
import { getMe, navFor } from '@/lib/auth';
import { mustGo } from '@/lib/next-step';
import { createClient } from '@/lib/supabase/server';

// Each person lands on the screen they use most.
export default async function Home() {
  const me = await getMe();
  if (!me) {
    const { data: state } = await (await createClient()).rpc('session_state', { p_touch: false });
    redirect(mustGo(state) ?? '/login');
  }
  if (me.active) redirect(me.must_change_password ? '/account' : navFor(me)[0].href);
  return null;
}
