import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/action-form';
import { InstallHelp } from '@/components/install';
import { NewBackupCodes } from '@/components/new-backup-codes';
import { Field, Head } from '@/components/ui';
import { changeMyLogin } from '@/lib/actions';
import { ROLE_NAME, getMe, isBoss } from '@/lib/auth';
import { turnOffCode } from '@/lib/sign-in';
import { createClient } from '@/lib/supabase/server';

export default async function Account({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const me = await getMe();
  if (!me) redirect('/login');
  const { data: factors } = await (await createClient()).auth.mfa.listFactors();
  const hasCode = !!factors?.totp.some((f) => f.status === 'verified');
  const removed = (await searchParams).code === 'removed';
  return (
    <>
      <Head title="My account" />
      {me.must_change_password && (
        <p className="warnline">
          <b>Choose your own password before you start.</b> The admin set a temporary one for you.
        </p>
      )}
      <section className="card">
        <h2>{me.full_name}</h2>
        <p className="empty">{ROLE_NAME[me.role]}. Everything you add or change is saved with your name.</p>
        <ActionForm action={changeMyLogin} button="Save my login" reset={false}>
          <div className="cols">
            <Field label="Full name">
              <input name="full_name" defaultValue={me.full_name} required />
            </Field>
            <Field label="Username" hint="What you type to sign in">
              <input name="username" defaultValue={me.username} autoCapitalize="none" required />
            </Field>
          </div>
          <div className="cols">
            <Field
              label="New password"
              hint={me.must_change_password ? 'At least 8 characters' : 'Leave empty to keep your password'}
            >
              <input
                name="new_password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required={me.must_change_password}
              />
            </Field>
            <Field label="New password again">
              <input name="confirm_password" type="password" autoComplete="new-password" />
            </Field>
            <Field label="Current password" hint="Needed for any change">
              <input name="current_password" type="password" autoComplete="current-password" required />
            </Field>
          </div>
        </ActionForm>
      </section>
      <section className="card">
        <h2>Code from my phone</h2>
        {removed && (
          <p className="warnline" role="status">
            You signed in with a backup code, so the old phone code was taken off. Turn it on again with your phone.
          </p>
        )}
        <p>
          {hasCode ? <span className="tag ok">On</span> : <span className="tag wait">Off</span>}{' '}
          {isBoss(me)
            ? 'Admins always type a 6-digit code from Google Authenticator after the password.'
            : hasCode
              ? 'You type a 6-digit code from your phone after the password.'
              : 'You sign in with your password alone. You can also ask for a code from your phone each time.'}
        </p>
        {hasCode ? (
          <>
            <NewBackupCodes />
            {!isBoss(me) && (
              <ActionForm
                action={turnOffCode}
                button="Turn the code off"
                tone="quiet"
                confirm="Sign in with the password alone from now on?"
              />
            )}
          </>
        ) : (
          !isBoss(me) && (
            <Link className="btn" href="/login/code?setup">
              Turn on the code
            </Link>
          )
        )}
      </section>
      <section className="card">
        <h2>Use it as an app</h2>
        <InstallHelp />
      </section>
    </>
  );
}
