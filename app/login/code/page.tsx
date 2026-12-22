import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/action-form';
import { CodeSetup } from '@/components/code-setup';
import { Field } from '@/components/ui';
import { logout, useBackupCode, verifyCode } from '@/lib/sign-in';
import { createClient } from '@/lib/supabase/server';

// The second step of signing in (FR-USR-11): the 6-digit code from Google Authenticator or Microsoft Authenticator.
// Admins without a code set it up here before anything else opens. Staff come here from My account to turn it on.
export default async function Code({ searchParams }: { searchParams: Promise<{ setup?: string }> }) {
  const db = await createClient();
  const { data: claims } = await db.auth.getClaims();
  if (!claims?.claims) redirect('/login');
  const { data: state } = await db.rpc('session_state', { p_touch: true });
  const fromAccount = (await searchParams).setup != null;
  // 'ok' also covers the moment the first code is accepted: the page is drawn again while the backup codes show.
  const setup = state === 'setup-code' || state === 'ok';
  if (!setup && state !== 'code') redirect('/');
  return (
    <div className="login">
      <div className="card">
        <p className="kicker">Terravi Farms</p>
        {setup ? (
          <>
            <h1>Set up the code from your phone</h1>
            <p className="empty">
              {!fromAccount
                ? 'Admins type a 6-digit code from their phone each time they sign in. This stops anyone who learns the password from opening the books.'
                : 'With the code on, your password alone is not enough to sign in as you.'}
            </p>
            <CodeSetup done={fromAccount ? '/account' : '/'} />
          </>
        ) : (
          <>
            <h1>Type the code from your phone</h1>
            <p className="empty">
              Open Google Authenticator (or Microsoft Authenticator) and find <b>Terravi Farms</b>. The code changes
              every 30 seconds.
            </p>
            <ActionForm action={verifyCode} button="Sign in" reset={false}>
              <Field label="6-digit code">
                <input
                  name="code"
                  className="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9 ]{6,7}"
                  maxLength={7}
                  required
                  autoFocus
                />
              </Field>
            </ActionForm>
            <details>
              <summary>Lost your phone? Use a backup code</summary>
              <ActionForm action={useBackupCode} button="Use backup code" reset={false}>
                <Field label="Backup code" hint="One of the 8 codes you wrote down. Each works once.">
                  <input name="backup" autoCapitalize="characters" autoComplete="off" required />
                </Field>
              </ActionForm>
            </details>
          </>
        )}
        <form action={logout}>
          <button className="linkish">Sign out</button>
        </form>
      </div>
    </div>
  );
}
