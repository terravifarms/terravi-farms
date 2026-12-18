'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FROM_FORM, type FormKind } from '@/lib/offline/entries';
import { SIGNED_OUT_TEXT, WAITING_TEXT, useUnsent } from '@/lib/offline/use-unsent';
import { safeRefresh } from '@/lib/refresh';

/**
 * A form that saves through the offline queue. Looks and behaves like ActionForm, but when there is no network
 * the record is kept on this device and sent later, instead of being lost.
 */
export function QueuedForm({
  user,
  kind,
  label,
  done,
  children,
  button,
  className,
  reset = true,
  tone,
}: {
  user: string;
  kind: FormKind;
  /** Names the record in the "Not yet sent" list, e.g. "Birds, Room B2, 18/12/2026". */
  label: string;
  /** Shown when it reached the database, e.g. "Saved". */
  done: string;
  children?: React.ReactNode;
  button: string;
  className?: string;
  reset?: boolean;
  tone?: 'danger' | 'quiet';
}) {
  const router = useRouter();
  const ref = useRef<HTMLFormElement>(null);
  const { save } = useUnsent(user);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<{ ok: boolean; message: string } | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const payload = FROM_FORM[kind](new FormData(e.currentTarget));
    if (typeof payload === 'string') {
      setState({ ok: false, message: payload });
      return;
    }
    setBusy(true);
    try {
      const r = await save([{ kind, label, payload }], { keepRefused: false });
      if (r.status === 'refused') {
        setState({ ok: false, message: r.errors.join(' ') });
        return;
      }
      setState(
        r.status === 'sent'
          ? { ok: true, message: done }
          : { ok: false, message: r.signedOut ? SIGNED_OUT_TEXT : WAITING_TEXT },
      );
      if (reset) ref.current?.reset();
      if (r.status === 'sent') void safeRefresh(router);
    } catch {
      setState({ ok: false, message: 'This device could not keep the record. Nothing was saved. Try again.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={ref} className={className ?? 'form'} onSubmit={submit}>
      {children}
      <div className="send">
        <button className={`btn ${tone ?? ''}`} disabled={busy}>
          {busy ? 'Saving…' : button}
        </button>
        <span role="status" className={state ? (state.ok ? 'good' : 'bad') : ''}>
          {state?.message}
        </span>
      </div>
    </form>
  );
}
