import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from './supabase/server';

/** Two jobs. The main admin (the manager) sees and controls everything. Staff do the daily work. */
export type Role = 'admin' | 'staff';
export type Me = {
  id: string;
  full_name: string;
  username: string;
  role: Role;
  can_confirm_payments: boolean;
  active: boolean;
  must_change_password: boolean;
};

export const ROLE_NAME: Record<Role, string> = { admin: 'Main admin (manager)', staff: 'Staff' };

export const getMe = cache(async (): Promise<Me | null> => {
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  if (!data?.claims) return null;
  const { data: me } = await db
    .from('profiles')
    .select('id, full_name, username, role, can_confirm_payments, active, must_change_password')
    .eq('id', data.claims.sub)
    .maybeSingle();
  return me as Me | null;
});

const BOTH: Role[] = ['admin', 'staff'];
export const NAV: { href: string; label: string; roles: Role[] }[] = [
  { href: '/dashboard', label: 'Dashboard', roles: ['admin'] },
  { href: '/summary', label: 'Summary', roles: ['admin'] },
  { href: '/activity', label: 'Who did what', roles: ['admin'] },
  { href: '/today', label: 'Today', roles: ['staff'] },
  { href: '/eggs', label: 'Egg collection', roles: BOTH },
  { href: '/birds', label: 'Birds', roles: BOTH },
  { href: '/vaccines', label: 'Vaccines', roles: BOTH },
  { href: '/stock', label: 'Egg stock', roles: BOTH },
  { href: '/sales', label: 'Sales', roles: BOTH },
  { href: '/payments', label: 'Payments', roles: BOTH },
  { href: '/customers', label: 'Customers', roles: BOTH },
  { href: '/supplies', label: 'Supplies', roles: BOTH },
  { href: '/expenses', label: 'Expenses', roles: BOTH },
  { href: '/water', label: 'Water', roles: BOTH },
  { href: '/records', label: 'Old records', roles: BOTH },
  { href: '/money', label: 'Money', roles: ['admin'] },
  { href: '/books', label: 'Books', roles: ['admin'] },
  { href: '/costs', label: 'Farm costs', roles: ['admin'] },
  { href: '/payroll', label: 'Payroll', roles: ['admin'] },
  { href: '/tax', label: 'Tax', roles: ['admin'] },
  { href: '/reports', label: 'Reports', roles: ['admin'] },
  { href: '/rooms', label: 'Rooms', roles: ['admin'] },
  { href: '/settings', label: 'Settings', roles: ['admin'] },
  { href: '/account', label: 'My account', roles: BOTH },
];
export const navFor = (me: Me) => NAV.filter((n) => n.roles.includes(me.role));
export const isBoss = (me: Me) => me.role === 'admin';

/** Use at the top of every page. The database enforces the same rules again. */
export async function pageFor(href: string) {
  const me = await getMe();
  if (!me) redirect('/login');
  if (me.must_change_password && href !== '/account') redirect('/account');
  if (!navFor(me).some((n) => n.href === href)) redirect('/');
  return { me, db: await createClient() };
}
