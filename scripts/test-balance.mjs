/**
 * CLI AUTO-PLAYER BALANCE TESTER (`npm run test-balance`)
 * -------------------------------------------------------
 * Compiles `src/game/balanceRunner.ts` on-the-fly with Vite's bundled esbuild,
 * simulates hundreds of real-time 120 Hz runs across Novice / Tactical / Master
 * AI profiles, prints an actionable balance report, and persists audit logs to
 * `logs/balance-report.log`, `logs/balance-report.json`, and `PROGRESS.md`.
 *
 * Examples:
 *   npm run test-balance
 *   npm run test-balance -- --runs 400
 *   npm run test-balance -- --profile tactical --runs 500 --seed TEST01
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

function parseCliArgs(argv) {
  let runsPerProfile = 120;
  let profiles = ['novice', 'tactical', 'master'];
  let seedPrefix = 'HEXBAL';

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--runs' && argv[i + 1]) {
      runsPerProfile = Math.max(1, Number.parseInt(argv[++i], 10) || 200);
    } else if (arg === '--profile' && argv[i + 1]) {
      const raw = argv[++i].toLowerCase();
      if (raw !== 'all') {
        profiles = raw
          .split(',')
          .map((s) => s.trim())
          .filter((s) => ['novice', 'tactical', 'master'].includes(s));
      }
    } else if (arg === '--seed' && argv[i + 1]) {
      seedPrefix = argv[++i];
    }
  }

  if (profiles.length === 0) {
    profiles = ['novice', 'tactical', 'master'];
  }
  return { runsPerProfile, profiles, seedPrefix };
}

function pad(str, len, alignRight = false) {
  const s = String(str);
  if (s.length >= len) return s;
  const spaces = ' '.repeat(len - s.length);
  return alignRight ? spaces + s : s + spaces;
}

function formatMarkdownAndConsoleReport(report) {
  const lines = [];
  lines.push('================================================================================');
  lines.push(
    `HEXDROP AUTO-PLAYER BALANCE REPORT (${report.totalRunsSimulated} runs in ${report.elapsedMs} ms)`
  );
  lines.push(`Generated: ${report.generatedAt} | Seed Prefix: ${report.seedPrefix}`);
  lines.push('================================================================================');
  lines.push('');
  lines.push('1. SKILL TIER OVERVIEW');
  lines.push('--------------------------------------------------------------------------------');
  lines.push(
    `${pad('Profile', 12)} | ${pad('Win %', 7, true)} | ${pad('Avg Wave', 8, true)} | ${pad('Avg Drops', 9, true)} | ${pad('Avg Time', 8, true)} | ${pad('Best DMG', 8, true)} | ${pad('Max Combo', 9, true)} | ${pad('DMG Taken / Healed', 18, true)}`
  );
  lines.push('-'.repeat(98));

  for (const p of report.profiles) {
    lines.push(
      `${pad(p.profileId.toUpperCase(), 12)} | ${pad(`${p.winRatePct}%`, 7, true)} | ${pad(`${p.avgWaveReached}/7`, 8, true)} | ${pad(p.avgDropsPerRun, 9, true)} | ${pad(`${p.avgRunDurationSec}s`, 8, true)} | ${pad(p.avgBestDropDamage, 8, true)} | ${pad(p.avgHighestCombo, 9, true)} | ${pad(`${p.avgDamageTaken} / +${p.avgHpHealed}`, 18, true)}`
    );
  }

  const anchor =
    report.profiles.find((p) => p.profileId === 'tactical') ??
    report.profiles[report.profiles.length - 1];

  if (anchor) {
    lines.push('');
    lines.push(`2. WAVE-BY-WAVE ATTRITION FUNNEL — ${anchor.label.toUpperCase()}`);
    lines.push('--------------------------------------------------------------------------------');
    lines.push(
      `${pad('Wave & Enemy', 32)} | ${pad('HP/Atk', 9, true)} | ${pad('Reach%', 7, true)} | ${pad('Clear%', 7, true)} | ${pad('Drops', 6, true)} | ${pad('Hits', 5, true)} | ${pad('HP In->Out', 12, true)}`
    );
    lines.push('-'.repeat(94));
    for (const w of anchor.waveFunnel) {
      const label = `W${w.waveNumber} ${w.enemyName}`.slice(0, 32);
      lines.push(
        `${pad(label, 32)} | ${pad(`${w.maxHp}/${w.attackDamage}`, 9, true)} | ${pad(`${w.reachRatePct}%`, 7, true)} | ${pad(`${w.clearRateOfArrivalsPct}%`, 7, true)} | ${pad(w.avgDropsToClear, 6, true)} | ${pad(w.avgAttacksTaken, 5, true)} | ${pad(`${w.avgHpEntering}->${w.avgHpExiting}`, 12, true)}`
      );
    }

    lines.push('');
    lines.push(`3. UPGRADE SYNERGY & POWER TIER LIST — ${anchor.profileId.toUpperCase()} PROFILE`);
    lines.push('--------------------------------------------------------------------------------');
    lines.push(
      `${pad('Type', 6)} | ${pad('Item Name', 20)} | ${pad('Rarity', 9)} | ${pad('Picked', 7, true)} | ${pad('Owned WR%', 9, true)} | ${pad('WR Delta', 9, true)} | Status`
    );
    lines.push('-'.repeat(88));
    for (const item of [...anchor.relicBalance, ...anchor.orbBalance]) {
      const sign = item.winRateDeltaPct >= 0 ? '+' : '';
      lines.push(
        `${pad(item.kind.toUpperCase(), 6)} | ${pad(item.name, 20)} | ${pad(item.rarity, 9)} | ${pad(item.runsDraftedOrOwned, 7, true)} | ${pad(`${item.winRateWhenOwnedPct}%`, 9, true)} | ${pad(`${sign}${item.winRateDeltaPct}%`, 9, true)} | ${item.balanceFlag}`
      );
    }
  }

  lines.push('');
  lines.push('4. AUTOMATED BALANCE DIAGNOSTICS & TUNING HINTS');
  lines.push('--------------------------------------------------------------------------------');
  for (const d of report.diagnostics) {
    lines.push(`[${d.severity}] ${d.area}: ${d.finding}`);
    lines.push(`       -> Suggestion: ${d.configSuggestion}`);
  }
  lines.push('================================================================================');
  return lines.join('\n');
}

async function main() {
  const rootDir = process.cwd();
  const args = parseCliArgs(process.argv.slice(2));

  const logsDir = path.join(rootDir, 'logs');
  fs.mkdirSync(logsDir, { recursive: true });
  const tmpBundlePath = path.join(logsDir, '.tmp-balance-runner.mjs');

  await build({
    entryPoints: [path.join(rootDir, 'src', 'game', 'balanceRunner.ts')],
    outfile: tmpBundlePath,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'es2022',
    logLevel: 'silent',
  });

  let report;
  try {
    const mod = await import(`${pathToFileURL(tmpBundlePath).href}?t=${Date.now()}`);
    report = mod.runBalanceSuite(args);
  } finally {
    try {
      fs.unlinkSync(tmpBundlePath);
    } catch {
      // Ignore temp cleanup failure
    }
  }

  const textReport = formatMarkdownAndConsoleReport(report);
  console.log(textReport);

  // Persist full report JSON & chronological balance log
  const jsonPath = path.join(logsDir, 'balance-report.json');
  const logPath = path.join(logsDir, 'balance-report.log');
  const importProgressPath = path.join(logsDir, 'import-progress.log');

  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), 'utf8');
  fs.appendFileSync(logPath, `${textReport}\n\n`, 'utf8');

  const summaryLine = report.profiles
    .map((p) => `${p.profileId}=${p.winRatePct}%WR(avgW${p.avgWaveReached})`)
    .join(', ');
  fs.appendFileSync(
    importProgressPath,
    `[${report.generatedAt}] [BALANCE_TEST] Completed ${report.totalRunsSimulated} simulated runs in ${report.elapsedMs}ms (${summaryLine}) -> logs/balance-report.json\n`,
    'utf8'
  );
}

main().catch((err) => {
  console.error('[BALANCE_TEST] Fatal error:', err);
  process.exit(1);
});
