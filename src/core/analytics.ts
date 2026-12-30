/**
 * GOATCOUNTER WEB ANALYTICS & OPTIONAL VISITOR BADGE
 * --------------------------------------------------
 * Connects HexDrop to https://udosat.goatcounter.com/ via `count.js`.
 * Safely no-ops offline, on localhost, or when ad-blockers block third-party scripts.
 */

import { GAME_CONFIG } from '../config/gameConfig';

interface GoatCounterApi {
  count: (vars: {
    path: string;
    title?: string;
    referrer?: string;
    event?: boolean;
  }) => void;
  get_data?: (vars?: Record<string, unknown>) => { p?: string };
}

declare global {
  interface Window {
    goatcounter?: GoatCounterApi;
  }
}

let cachedVisitorCount: string | null = null;

/**
 * Records a custom gameplay milestone event in GoatCounter (`event: true`).
 * Callers pass `isBotActive` so Auto-Play testing never pollutes real player stats.
 */
export function trackGameEvent(
  eventSlug: string,
  title: string,
  isBotActive = false
): void {
  if (!GAME_CONFIG.analytics.trackGameplayEvents || isBotActive) return;
  if (typeof window === 'undefined') return;

  try {
    if (window.goatcounter && typeof window.goatcounter.count === 'function') {
      window.goatcounter.count({
        path: `hexdrop/${eventSlug}`,
        title,
        event: true,
      });
    }
  } catch {
    // Never interrupt gameplay if analytics fails
  }
}

/**
 * Optionally fetches total page visitors from GoatCounter's public JSON counter endpoint.
 * Requires "Allow adding visitor counts on your website" enabled in GoatCounter Settings.
 */
export async function fetchPublicVisitorCount(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const forceViaQuery =
    new URLSearchParams(window.location.search).get('counter') === '1';
  if (!GAME_CONFIG.analytics.showPublicVisitorBadge && !forceViaQuery) {
    return null;
  }
  if (cachedVisitorCount !== null) return cachedVisitorCount;

  try {
    const rawPath =
      window.goatcounter?.get_data?.()?.p || window.location.pathname || '/';
    const normalized = rawPath.endsWith('/') ? rawPath : `${rawPath}/`;
    const url = `${GAME_CONFIG.analytics.goatCounterSite}/counter/${encodeURIComponent(
      normalized
    )}.json`;
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) return null;
    const data = (await res.json()) as { count?: string; count_unique?: string };
    cachedVisitorCount = data.count_unique ?? data.count ?? null;
    return cachedVisitorCount;
  } catch {
    return null;
  }
}
