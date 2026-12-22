'use client';
import Link from 'next/link';
import { useActionState, useEffect, useState } from 'react';
import { finishCodeSetup, startCodeSetup, type Setup, type SetupDone } from '@/lib/sign-in';
import { Field } from './ui';

/** Setting up the code: scan the QR code, type the first code, then write down the backup codes. */
export function CodeSetup({ done }: { done: string }) {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [result, finish, busy] = useActionState(finishCodeSetup, null as SetupDone);
  useEffect(() => {
    startCodeSetup().then(setSetup, () => setSetup({ error: 'No connection. Try again.' }));
  }, []);
  if (result?.ok) return <BackupCodes codes={result.codes} next={done} />;
  if (!setup) return <p className="empty">Getting a code ready…</p>;
  if ('error' in setup)
    return (
      <p className="bad" role="alert">
        {setup.error}
      </p>
    );
  return (
    <form action={finish} className="form">
      <ol className="steps">
        <li>
          Install <b>Google Authenticator</b> (free) from the Play Store or App Store. Microsoft Authenticator works
          too.
        </li>
        <li>
          In the app tap <b>+</b>, then <b>Scan a QR code</b>, and point the phone at this square.
          <img
            className="qr"
            src={setup.qr}
            alt="QR code to scan with the authenticator app"
            width={180}
            height={180}
          />
          <details>
            <summary>Cannot scan? Type this key instead</summary>
            <code className="secret">{setup.secret.replace(/(.{4})/g, '$1 ').trim()}</code>
          </details>
        </li>
        <li>Type the 6 numbers the app now shows for Terravi Farms.</li>
      </ol>
      <input type="hidden" name="factor" value={setup.factorId} />
      <Field label="6-digit code from the app">
        <input
          name="code"
          className="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          required
        />
      </Field>
      <div className="send">
        <button className="btn" disabled={busy}>
          {busy ? 'Checking…' : 'Turn on'}
        </button>
        <span role="status" className={result && !result.ok ? 'bad' : ''}>
          {result && !result.ok ? result.message : ''}
        </span>
      </div>
    </form>
  );
}

/** Shown once. Only their fingerprints are kept, so nobody can show them again. */
export function BackupCodes({ codes, next }: { codes: string[]; next?: string }) {
  return (
    <div className="backup" role="status">
      <h2>Backup codes: write these down now</h2>
      <p className="empty">
        If the phone is lost, one of these lets you in instead of the code. Each works once. Keep them somewhere safe,
        away from the phone. They are shown only now.
      </p>
      <ul className="codes">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      {next && (
        <Link className="btn" href={next}>
          I have written them down
        </Link>
      )}
    </div>
  );
}
