import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import type { Database } from './lib/database';
import { CODE_PAGE, mustGo } from './lib/next-step';

// Runs before every screen. Keeps the login fresh, sends signed-out visitors to the login page, and makes sure
// nothing else opens until the person has done what is asked of them (SRS FR-USR-10, 11, 13):
//   the code from the phone, setting the code up (admins), or choosing their own password.
// A device left unused for an hour is signed out here too, even if its screen was closed or asleep.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(list, headers) {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
        },
      },
    },
  );
  const path = request.nextUrl.pathname;
  const go = (to: string) => {
    const r = NextResponse.redirect(new URL(to, request.url));
    response.cookies.getAll().forEach((c) => r.cookies.set(c));
    return r;
  };

  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return path === '/login' ? response : go('/login');

  const { data: state } = await supabase.rpc('session_state', { p_touch: false });
  if (state === 'idle') {
    await supabase.auth.signOut({ scope: 'local' });
    return go('/login?why=idle');
  }
  const must = mustGo(state);
  if (must && path !== must && !(must === CODE_PAGE && path === '/login')) return go(must);
  if (!must && path === CODE_PAGE && !request.nextUrl.searchParams.has('setup')) return go('/');
  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|icons/|manifest.webmanifest|sw.js|offline.html).*)',
  ],
};
