'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { safeRefresh } from '@/lib/refresh';
import { createClient } from '@/lib/supabase/client';

/** Redraws the page whenever anyone on the farm saves a record. Also re-checks every 30 seconds in case the live link drops. */
export function Live() {
  const router = useRouter();
  const [live, setLive] = useState(false);
  useEffect(() => {
    const db = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let gone = false;
    let channel: ReturnType<typeof db.channel> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void safeRefresh(router), 400);
    };
    (async () => {
      const { data } = await db.auth.getSession();
      if (gone || !data.session) return;
      await db.realtime.setAuth(data.session.access_token);
      if (gone) return;
      channel = db
        .channel('farm')
        .on('postgres_changes', { event: '*', schema: 'public' }, refresh)
        .subscribe((s) => {
          setLive((was) => {
            if (s === 'SUBSCRIBED' && !was) refresh();
            return s === 'SUBSCRIBED';
          });
        });
    })();
    const seen = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    const poll = setInterval(seen, 30_000);
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('online', refresh);
    return () => {
      gone = true;
      clearTimeout(timer);
      clearInterval(poll);
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener('online', refresh);
      if (channel) db.removeChannel(channel);
    };
  }, [router]);
  return (
    <span className={`live ${live ? 'on' : ''}`} role="status">
      {live ? 'Live' : 'Checking every 30 s'}
    </span>
  );
}
export const PrintButton = () => (
  <button className="btn quiet" onClick={() => window.print()}>
    Print or save as PDF
  </button>
);
