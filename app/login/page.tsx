import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/action-form';
import { Field } from '@/components/ui';
import { login } from '@/lib/actions';
import { getMe } from '@/lib/auth';

export default async function Login() {
  if (await getMe()) redirect('/');
  return (
    <div className="login">
      <div className="card">
        <h1>Terravi Farms</h1>
        <p className="empty">Sign in to record or check the farm&apos;s books.</p>
        <ActionForm action={login} button="Sign in" reset={false}>
          <Field label="Username">
            <input name="username" autoComplete="username" autoCapitalize="none" required />
          </Field>
          <Field label="Password">
            <input name="password" type="password" autoComplete="current-password" required />
          </Field>
        </ActionForm>
      </div>
    </div>
  );
}
