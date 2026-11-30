const BUILD_RELOAD_PREFIX = 'daros:reloaded-build:';

function currentBuildId(): string | null {
  const fromMeta = document.querySelector('meta[name="daros-build"]')?.getAttribute('content')?.trim();
  if (fromMeta) return fromMeta;
  if (typeof __APP_BUILD_ID__ === 'string' && __APP_BUILD_ID__.trim()) {
    return __APP_BUILD_ID__.trim();
  }
  return null;
}

function parseBuildIdFromHtml(html: string): string | null {
  const metaMatch = html.match(/name="daros-build"\s+content="([^"]+)"/);
  if (metaMatch?.[1]) return metaMatch[1].trim();

  const scriptMatch = html.match(/src="(\/assets\/index-[^"]+\.js)"/);
  return scriptMatch?.[1] ?? null;
}

function currentScriptPath(): string | null {
  const current = document.querySelector('script[type="module"][src*="/assets/index-"]');
  const src = current?.getAttribute('src');
  if (!src) return null;
  return src.startsWith('http') ? new URL(src).pathname : src;
}

/**
 * Production-only: reload once when the deployed shell points at a newer build
 * (stale index.html or CDN edge cache after Vercel deploy).
 */
export async function ensureLatestFrontendBuild(): Promise<void> {
  if (import.meta.env.DEV) return;

  const runCheck = async (): Promise<void> => {
    try {
      const response = await fetch(`/?_daros_build_check=${Date.now()}`, {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { Pragma: 'no-cache' },
      });
      if (!response.ok) return;

      const html = await response.text();
      const latestId = parseBuildIdFromHtml(html);
      if (!latestId) return;

      const currentId = currentBuildId();
      const currentScript = currentScriptPath();
      const scriptFromHtml = html.match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1];

      const buildMismatch = Boolean(currentId && latestId !== currentId);
      const scriptMismatch = Boolean(
        currentScript && scriptFromHtml && currentScript !== scriptFromHtml,
      );

      if (!buildMismatch && !scriptMismatch) return;

      if (sessionStorage.getItem(`${BUILD_RELOAD_PREFIX}${latestId}`)) return;

      sessionStorage.setItem(`${BUILD_RELOAD_PREFIX}${latestId}`, '1');
      window.location.reload();
    } catch {
      // Offline or blocked — keep running the cached bundle.
    }
  };

  await runCheck();

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void runCheck();
    }
  });
}