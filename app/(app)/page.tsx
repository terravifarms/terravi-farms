import { redirect } from 'next/navigation';
import { getMe, navFor } from '@/lib/auth';

// Each person lands on the screen they use most.
export default async function Home() {
  const me = await getMe();
  if (!me) redirect('/login');
  if (me.active) redirect(me.must_change_password ? '/account' : navFor(me)[0].href);
  return null;
}
