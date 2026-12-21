/** Redraws the page only when the server can be reached. Without this check, a refresh on a dead network
 *  makes the browser leave the page and show its own "no internet" screen. */
export async function safeRefresh(router: { refresh: () => void }) {
  if (!navigator.onLine) return;
  try {
    if ((await fetch('/icon.svg', { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(8000) })).ok)
      router.refresh();
  } catch {
    /* still offline: keep the page as it is */
  }
}
