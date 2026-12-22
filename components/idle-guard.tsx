'use client';
import { useEffect, useRef, useState } from 'react';
import { idleSignOut } from '@/lib/sign-in';
import { createClient } from '@/lib/supabase/client';

// FR-USR-10: a device that nobody touches for an hour signs out by itself, so the next person must sign in.
// The last tap is shared by every tab of this login on this device. The database keeps its own clock too
// (session_state), so a device that was switched off or asleep is signed out when it next opens a screen.
const LIMIT = 60 * 60_000;
const WARN = 2 * 60_000;
const TOUCH = 60_000; // tell the database at most once a minute that the device is in use

export function IdleGuard() {
  const [left, setLeft] = useState<number | null>(null);
  const stay = useRef<() => void>(() => {});
  useEffect(() => {
    const db = createClient();
    let key = '';
    let told = 0;
    let leaving = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    const last = () => Number(localStorage.getItem(key)) || Date.now();
    const leave = async () => {
      if (leaving) return;
      leaving = true;
      try {
        await idleSignOut();
      } catch (e) {
        if (e && typeof e === 'object' && 'digest' in e) throw e; // the redirect to the sign-in page
        await db.auth.signOut({ scope: 'local' }).catch(() => {});
        location.replace('/login?why=idle');
      }
    };
    const check = () => {
      const idle = Date.now() - last();
      if (idle >= LIMIT) void leave();
      else setLeft(LIMIT - idle <= WARN ? LIMIT - idle : null);
    };
    const used = () => {
      if (!key || leaving) return;
      const now = Date.now();
      if (now - last() >= LIMIT) return check(); // came back too late: the tap does not count
      localStorage.setItem(key, String(now));
      setLeft(null);
      if (now - told > TOUCH) {
        told = now;
        db.rpc('session_state', { p_touch: true }).then(
          ({ data }) => data === 'idle' && void leave(),
          () => {},
        );
      }
    };
    stay.current = used;
    const events = ['pointerdown', 'keydown', 'touchstart', 'wheel'] as const;
    db.auth.getClaims().then(({ data }) => {
      const sid = data?.claims.session_id;
      if (!sid) return;
      key = `terravi-last-use-${sid}`;
      if (!localStorage.getItem(key)) localStorage.setItem(key, String(Date.now()));
      check();
      events.forEach((e) => addEventListener(e, used, { passive: true }));
      document.addEventListener('visibilitychange', check);
      addEventListener('storage', check);
      timer = setInterval(check, 5_000);
    });
    return () => {
      events.forEach((e) => removeEventListener(e, used));
      document.removeEventListener('visibilitychange', check);
      removeEventListener('storage', check);
      clearInterval(timer);
    };
  }, []);
  if (left == null) return null;
  return (
    <div className="idlewarn" role="alertdialog" aria-labelledby="idle-title">
      <p id="idle-title">
        <b>Still there?</b> This device signs out in {Math.ceil(left / 1000)} seconds because it has not been used.
      </p>
      <button className="btn" onClick={() => stay.current()}>
        Stay signed in
      </button>
    </div>
  );
}
