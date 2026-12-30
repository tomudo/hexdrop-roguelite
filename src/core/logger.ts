/**
 * STRUCTURED PROGRESS & ASSET-IMPORT LOGGER
 * -----------------------------------------
 * Records all asset import stages and major gameplay milestones.
 * In Vite dev mode, automatically persists entries to `logs/runtime-progress.log`.
 */

export type ProgressCategory =
  | 'ASSET_IMPORT'
  | 'MILESTONE'
  | 'COMBAT'
  | 'CONFIG'
  | 'BALANCE_TEST';

export interface ProgressLogEntry {
  timestamp: string;
  category: ProgressCategory;
  message: string;
  details?: Record<string, unknown>;
}

const recentEntries: ProgressLogEntry[] = [];
let loggerSilent = false;

export function setLoggerSilent(silent: boolean): void {
  loggerSilent = silent;
}

export function logProgress(
  category: ProgressCategory,
  message: string,
  details?: Record<string, unknown>
): void {
  const entry: ProgressLogEntry = {
    timestamp: new Date().toISOString(),
    category,
    message,
    details,
  };

  recentEntries.push(entry);
  if (recentEntries.length > 200) {
    recentEntries.shift();
  }

  if (!loggerSilent) {
    console.info(`[${entry.category}] ${entry.message}`, details ?? '');
  }

  // Persist to disk via Vite dev middleware when running locally
  const isViteDev =
    typeof import.meta !== 'undefined' &&
    Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV);
  if (!loggerSilent && isViteDev && typeof fetch === 'function') {
    fetch('/__log_progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    }).catch(() => {
      // Ignore network errors in static/offline environments
    });
  }
}

export function getProgressHistory(): readonly ProgressLogEntry[] {
  return recentEntries;
}
