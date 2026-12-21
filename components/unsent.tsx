'use client';
import { stamp } from '@/lib/format';
import type { Kind } from '@/lib/offline/queue';
import { useUnsent } from '@/lib/offline/use-unsent';

/** "Not yet sent": records kept on this device. A refused one shows the reason and can be removed. */
export function Unsent({ user, kinds }: { user: string; kinds?: Kind[] }) {
  const { jobs, remove } = useUnsent(user, kinds);
  if (!jobs.length) return null;
  return (
    <section className="unsent" aria-live="polite">
      <b>Not yet sent ({jobs.length})</b>
      <ul>
        {jobs.map((j) => (
          <li key={j.id}>
            {j.label} <span className="empty">· typed {stamp(j.at)}</span>
            {j.error && (
              <>
                {' '}
                <em>{j.error}</em>{' '}
                <button className="link" onClick={() => void remove(j.id!)}>
                  Remove
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
