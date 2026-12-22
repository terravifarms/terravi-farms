'use client';
import { useActionState } from 'react';
import { newBackupCodes, type SetupDone } from '@/lib/sign-in';
import { BackupCodes } from './code-setup';

export function NewBackupCodes() {
  const [result, run, busy] = useActionState(newBackupCodes, null as SetupDone);
  if (result?.ok) return <BackupCodes codes={result.codes} />;
  return (
    <form action={run} className="send">
      <button className="btn quiet" disabled={busy}>
        {busy ? 'Making…' : 'Make new backup codes'}
      </button>
      <span role="status" className="bad">
        {result && !result.ok ? result.message : ''}
      </span>
    </form>
  );
}
