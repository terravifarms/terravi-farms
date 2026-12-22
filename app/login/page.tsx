import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/action-form';
import { Field } from '@/components/ui';
import { getMe } from '@/lib/auth';
import { login } from '@/lib/sign-in';

export default async function Login({ searchParams }: { searchParams: Promise<{ why?: string }> }) {
  if (await getMe()) redirect('/');
  const { why } = await searchParams;
  return (
    <div className="login">
      <div className="card">
        <h1>Terravi Farms</h1>
        {why === 'idle' ? (
          <p className="warnline" role="status">
            <b>You were signed out</b> because this device was not used for 1 hour. Anything not yet sent is kept on
            this device and sends after you sign in.
          </p>
        ) : (
          <p className="empty">Sign in to record or check the farm&apos;s books.</p>
        )}
        <ActionForm action={login} button="Sign in" reset={false}>
          <Field label="Username">
            <input name="username" autoComplete="username" autoCapitalize="none" required />
          </Field>
          <Field label="Password">
            <input name="password" type="password" autoComplete="current-password" required />
          </Field>
        </ActionForm>
        <p className="empty small">
          After 5 wrong passwords in a row the login is locked for 15 minutes. Forgot your password? Ask the admin.
        </p>
      </div>
    </div>
  );
}
