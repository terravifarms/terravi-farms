'use client';
import { useEffect } from 'react';

/** Installs the service worker (public/sw.js) in production only, so development always shows fresh code. */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        /* the app still works without it */
      });
    }
  }, []);
  return null;
}
