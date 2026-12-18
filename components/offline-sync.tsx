'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { moveOldEggEntries, deviceQueue } from '@/lib/offline/queue';
import { SIGNED_OUT_TEXT, sendWaiting, useUnsent } from '@/lib/offline/use-unsent';
import { safeRefresh } from '@/lib/refresh';

/**
 * Sits on every screen behind the login. Sends records kept on this device whenever the network returns,
 * whichever screen is open, and says how many are still waiting.
 */
export function OfflineSync({ user }: { user: string }) {
  const router = useRouter();
  const { jobs } = useUnsent(user);
  const [note, setNote] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const started = useRef(false);

  const run = useCallback(async () => {
    if (!navigator.onLine) return;
    const r = await sendWaiting(user).catch(() => null);
    if (!r) return;
    setSignedOut(r.signedOut);
    if (r.messages.length) setNote(r.messages.join(' '));
    if (r.sent) void safeRefresh(router);
  }, [user, router]);

  useEffect(() => {
    if (!started.current) {
      started.current = true;
      void moveOldEggEntries(deviceQueue(), user).catch(() => undefined);
    }
    void run();
    const visible = () => document.visibilityState === 'visible' && void run();
    window.addEventListener('online', run);
    document.addEventListener('visibilitychange', visible);
    const t = setInterval(run, 20_000);
    return () => {
      window.removeEventListener('online', run);
      document.removeEventListener('visibilitychange', visible);
      clearInterval(t);
    };
  }, [run, user]);

  const waiting = jobs.filter((j) => !j.error).length;
  const refused = jobs.length - waiting;
  if (!waiting && !refused && !note) return null;
  return (
    <div className="syncbar" role="status">
      {waiting > 0 && (
        <span>
          {waiting} {waiting === 1 ? 'record' : 'records'} kept on this device, not yet sent.{' '}
          {signedOut ? SIGNED_OUT_TEXT : 'They go by themselves when the network returns.'}
        </span>
      )}
      {refused > 0 && (
        <span className="bad">
          {refused} not accepted. Open the screen it belongs to, check the figure and remove it.
        </span>
      )}
      {note && (
        <span className="good">
          {note}{' '}
          <button className="link" onClick={() => setNote(null)}>
            OK
          </button>
        </span>
      )}
    </div>
  );
}
