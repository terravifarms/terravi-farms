// Where a signed-in person must go before anything else opens (FR-USR-11, FR-USR-13).
// Used by proxy.ts for every request, and by the sign-in steps themselves: a redirect from a server action is
// drawn in the same request, without passing through proxy.ts again.
export const CODE_PAGE = '/login/code';

export function mustGo(state: string | null | undefined): string | null {
  if (state === 'code' || state === 'setup-code') return CODE_PAGE;
  if (state === 'new-password') return '/account';
  if (state === 'idle') return '/login?why=idle';
  if (state === 'signed-out') return '/login';
  return null;
}
