import { redirect } from 'next/navigation';
import { Live } from '@/components/live';
import { InstallButton } from '@/components/install';
import { NavLinks } from '@/components/nav-links';
import { OfflineSync } from '@/components/offline-sync';
import { IdleGuard } from '@/components/idle-guard';
import { logout } from '@/lib/sign-in';
import { ROLE_NAME, getMe, navFor } from '@/lib/auth';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  if (!me) redirect('/login');
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">Terravi Farms</div>
        {me.active && <NavLinks items={navFor(me).map(({ href, label }) => ({ href, label }))} />}
        <div className="who">
          <span>
            {me.full_name}
            <small>{ROLE_NAME[me.role]}</small>
          </span>{' '}
          <InstallButton />
          <form action={logout}>
            <button>Sign out</button>
          </form>
        </div>
      </aside>
      <main>
        <IdleGuard />
        {me.active ? (
          <>
            <Live />
            <OfflineSync user={me.id} />
            {children}
          </>
        ) : (
          <div className="card">
            <h1>Waiting for the admin</h1>
            <p>Your login works, but the admin has not switched on your access yet.</p>
          </div>
        )}
      </main>
    </div>
  );
}
