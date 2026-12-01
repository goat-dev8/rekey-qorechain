// REST-proxy liveness probe: GET /health on the proxy origin and require
// JSON ok:true. A 200 with HTML (SPA fallback) is not ok — the JSON parse
// fails and the block honestly reports unavailable.
//
// R-5 (29 Nov 2026, pass-2 QA): the probe's own fetch was being aborted
// (net::ERR_ABORTED on /health) on most page loads. Two causes, both
// fixed here:
//
//  1. The abort timeout was 30s. A slow or restarting service can
//     still take tens of seconds to answer, so the timeout aborted a
//     healthy-but-slow fetch that would otherwise have succeeded
//     (nightly QA R-2 saw the same abort). The timeout is now 90s,
//     and an aborted/timed-out attempt is retried once after 5s
//     instead of giving up. (The old "free-plan cold sleep" wording
//     here was stale — N-3 round 3, 29 Nov 2026, not N-6;
//     server/render.yaml says starter since 1 Dec 2026, but whether
//     the live service has picked the new plan up is a dashboard-side
//     fact this probe cannot tell, so the comment no longer asserts
//     the live plan — only the timeout behaviour the code controls.)
//  2. The probe fired on mount even though its result is only shown in
//     the proof wall, deep below the fold — so a quick landing → /app
//     navigation aborted a probe nobody was looking at yet. The
//     Landing page now only enables this query once the proof wall is
//     near the viewport (see Landing.tsx).
//
// An abort still lands as null below and shows "unavailable" — no
// status is ever claimed from a probe that did not answer.
import { restBase } from '../config';

/** One probe attempt is abandoned after this long. A slow or
 *  restarting service can take tens of seconds to answer; 90s covers
 *  it without letting a dead proxy hang the query forever. */
export const PROXY_HEALTH_TIMEOUT_MS = 90_000;
/** Wait between the first probe attempt and its one retry. */
export const PROXY_HEALTH_RETRY_DELAY_MS = 5_000;
/** How many probe attempts are made before giving up. */
export const PROXY_HEALTH_MAX_ATTEMPTS = 2;

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export async function fetchProxyHealth(
  fetchFn: typeof fetch = fetch,
  sleep: (ms: number) => Promise<void> = defaultSleep,
): Promise<boolean | null> {
  for (let attempt = 0; attempt < PROXY_HEALTH_MAX_ATTEMPTS; attempt++) {
    try {
      const base = restBase();
      const origin = base.startsWith('http')
        ? new URL(base).origin
        : window.location.origin;
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), PROXY_HEALTH_TIMEOUT_MS);
      let res: Response;
      try {
        // keepalive: this is a background display probe — a navigation
        // away mid-probe must not turn it into an ERR_ABORTED failed
        // request (R-5). keepalive lets it finish after the navigation;
        // the answer is ignored if the component is gone.
        res = await fetchFn(`${origin}/health`, { signal: ctrl.signal, keepalive: true });
      } finally {
        clearTimeout(t);
      }
      if (!res.ok) {
        // A 502/503/504 is the gateway in front of a restarting or
        // redeploying proxy, not the proxy answering — retry it once.
        // Any other non-200 is the proxy's answer, so report it.
        if (
          (res.status === 502 || res.status === 503 || res.status === 504) &&
          attempt < PROXY_HEALTH_MAX_ATTEMPTS - 1
        ) {
          await sleep(PROXY_HEALTH_RETRY_DELAY_MS);
          continue;
        }
        return false;
      }
      const json = (await res.json()) as { ok?: unknown };
      return json.ok === true;
    } catch {
      // Aborted (timeout), network down, or an unparseable body: one
      // retry, then unavailable — never a claimed status.
      if (attempt < PROXY_HEALTH_MAX_ATTEMPTS - 1) {
        await sleep(PROXY_HEALTH_RETRY_DELAY_MS);
        continue;
      }
      return null;
    }
  }
  return null;
}
