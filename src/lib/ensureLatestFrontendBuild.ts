/**
 * Production-only guard: if the browser kept an old index.html that points at stale
 * hashed bundles, reload once so users pick up the latest Vercel deploy.
 */
export async function ensureLatestFrontendBuild(): Promise<void> {
  if (import.meta.env.DEV) return;

  try {
    const response = await fetch('/index.html', {
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (!response.ok) return;

    const html = await response.text();
    const match = html.match(/src="(\/assets\/index-[^"]+\.js)"/);
    const latestScriptPath = match?.[1];
    if (!latestScriptPath) return;

    const current = document.querySelector('script[type="module"][src*="/assets/index-"]');
    const currentSrc = current?.getAttribute('src');
    if (!currentSrc) return;

    const normalizedCurrent = currentSrc.startsWith('http')
      ? new URL(currentSrc).pathname
      : currentSrc;

    if (normalizedCurrent === latestScriptPath) return;

    const url = new URL(window.location.href);
    url.searchParams.set('_cb', String(Date.now()));
    window.location.replace(url.toString());
  } catch {
    // Offline or blocked — keep running the cached bundle.
  }
}