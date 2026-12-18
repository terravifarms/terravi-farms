'use client';
import { startTransition, useActionState, useEffect, useRef } from 'react';
import type { State } from '@/lib/actions';

/** A form that shows "saving", then the result, and keeps what was typed if saving fails. */
export function ActionForm({
  action,
  children,
  button,
  className,
  reset = true,
  confirm: ask,
  tone,
}: {
  action: (s: State, f: FormData) => Promise<State>;
  children?: React.ReactNode;
  button: string;
  className?: string;
  reset?: boolean;
  confirm?: string;
  tone?: 'danger' | 'quiet';
}) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, run, busy] = useActionState(async (s: State, f: FormData) => {
    try {
      return await action(s, f);
    } catch (e) {
      if (e && typeof e === 'object' && 'digest' in e && String(e.digest).startsWith('NEXT_REDIRECT')) throw e;
      return { ok: false, message: 'No connection. Nothing was saved. Try again.' };
    }
  }, null);
  useEffect(() => {
    if (state?.ok && reset) ref.current?.reset();
  }, [state, reset]);
  return (
    <form
      ref={ref}
      className={className ?? 'form'}
      onSubmit={(e) => {
        e.preventDefault();
        if (ask && !window.confirm(ask)) return;
        const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => run(data));
      }}
    >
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
