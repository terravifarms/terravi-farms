'use client';
// The React side of the offline queue: what a form calls to save, and the list of what is not yet sent.
import { useCallback, useEffect, useState } from 'react';
import { deviceQueue, type FlushResult, type Job, type Kind } from './queue';
import { send } from './send';

export type Saved =
  /** Every record reached the database. */
  | { status: 'sent'; messages: string[] }
  /** Kept on this device. It goes when the network returns or the person signs in again. */
  | { status: 'waiting'; signedOut: boolean; sent: number; waiting: number }
  /** The database said no. */
  | { status: 'refused'; errors: string[]; sent: number };

export const WAITING_TEXT = 'No network. Saved on this device and will be sent when the network returns.';
export const SIGNED_OUT_TEXT = 'Saved on this device. Sign in again so it can be sent.';

/** Sends whatever this login has waiting. Used by the page-wide sync and after each save. */
export const sendWaiting = (user: string): Promise<FlushResult> => deviceQueue().flush(user, send);

export function useUnsent(user: string, kinds?: Kind[]) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const want = kinds?.join(',');

  useEffect(() => {
    const q = deviceQueue();
    let live = true;
    const load = () =>
      q.list(user).then(
        (all) => live && setJobs(want ? all.filter((j) => want.split(',').includes(j.kind)) : all),
        () => undefined,
      );
    void load();
    const stop = q.subscribe(load);
    return () => {
      live = false;
      stop();
    };
  }, [user, want]);

  /**
   * Keeps the records on this device first, so nothing is lost, then tries to send them.
   * keepRefused: false takes a refused record back off the device. Use it when the form still shows what was
   * typed, so the person can correct it there. The egg book keeps them, as several rooms are saved at once.
   */
  const save = useCallback(
    async (list: Omit<Job, 'user' | 'at'>[], { keepRefused = true } = {}): Promise<Saved> => {
      const q = deviceQueue();
      const ids: number[] = [];
      for (const j of list) ids.push(await q.add({ ...j, user }));
      const r = await sendWaiting(user);
      const mine = ids.map((id) => [id, r.results.get(id)] as const);
      const errors: string[] = [];
      let sent = 0;
      for (const [id, out] of mine) {
        if (out?.status === 'sent') sent++;
        if (out?.status === 'refused') {
          errors.push(out.error);
          if (!keepRefused) await q.remove(id);
        }
      }
      const messages = mine.flatMap(([, out]) => (out?.status === 'sent' && out.message ? [out.message] : []));
      if (errors.length) return { status: 'refused', errors, sent };
      if (sent === ids.length) return { status: 'sent', messages };
      return { status: 'waiting', signedOut: r.signedOut, sent, waiting: ids.length - sent };
    },
    [user],
  );

  const remove = useCallback((id: number) => deviceQueue().remove(id), []);

  return { jobs, save, remove };
}
