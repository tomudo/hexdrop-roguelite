/**
 * HEADLESS MONTE CARLO GAME BALANCE SIMULATOR
 * -------------------------------------------
 * Drives the exact 120 Hz `PegboardSimulation` + `RogueliteRun` real-time combat
 * loop across hundreds of seeded runs to measure win rates, wave attrition funnels,
 * Orb/Relic power outliers, and actionable tuning recommendations.
 */

import {
  GAME_CONFIG,
  ORB_CATALOG,
  RELIC_CATALOG,
  WAVE_CATALOG,
} from '../config/gameConfig';
import { setLoggerSilent } from '../core/logger';
import { SeededRng } from '../core/rng';
import { PegboardSimulation } from '../physics/board';
import {
  AUTO_PLAYER_PROFILES,
  chooseAutoAimAngle,
  chooseAutoDraftIndex,
  type AutoPlayerProfileId,
} from './autoPlayer';
import { RogueliteRun } from './combat';

export interface WaveRunTelemetry {
  waveNumber: number;
  enemyId: string;
  reached: boolean;
  cleared: boolean;
  diedHere: boolean;
  dropsUsed: number;
  realtimeAttacksTaken: number;
  damageTaken: number;
  hpEntering: number;
  hpExiting: number;
}

export interface SingleRunTelemetry {
  seed: string;
  profileId: AutoPlayerProfileId;
  won: boolean;
  finalWaveNumber: number;
  totalDrops: number;
  durationSec: number;
  bestDropDamage: number;
  highestCombo: number;
  totalDamageDealt: number;
  totalDamageTaken: number;
  totalHpHealed: number;
  realtimeAttacksTaken: number;
  draftedOrbIds: string[];
  ownedRelicIds: string[];
  waves: WaveRunTelemetry[];
}

export interface WaveAggregateStats {
  waveNumber: number;
  enemyId: string;
  enemyName: string;
  maxHp: number;
  attackDamage: number;
  attackIntervalSec: number;
  arrivals: number;
  clears: number;
  deaths: number;
  reachRatePct: number;
  clearRateOfArrivalsPct: number;
  avgDropsToClear: number;
  avgAttacksTaken: number;
  avgDamageTaken: number;
  avgHpEntering: number;
  avgHpExiting: number;
}

export interface ItemBalanceEntry {
  kind: 'orb' | 'relic';
  id: string;
  name: string;
  rarity: 'common' | 'rare' | 'legendary';
  runsDraftedOrOwned: number;
  pickSharePct: number;
  winRateWhenOwnedPct: number;
  winRateDeltaPct: number;
  balanceFlag: 'OVERPOWERED' | 'STRONG' | 'BALANCED' | 'UNDERPOWERED' | 'LOW_SAMPLE';
}

export interface ProfileBalanceSummary {
  profileId: AutoPlayerProfileId;
  label: string;
  runsSimulated: number;
  wins: number;
  winRatePct: number;
  avgWaveReached: number;
  avgDropsPerRun: number;
  medianDropsPerRun: number;
  avgRunDurationSec: number;
  avgBestDropDamage: number;
  maxBestDropDamage: number;
  avgHighestCombo: number;
  avgDamageTaken: number;
  avgHpHealed: number;
  avgEnemyAttacksTaken: number;
  waveFunnel: WaveAggregateStats[];
  orbBalance: ItemBalanceEntry[];
  relicBalance: ItemBalanceEntry[];
}

export interface BalanceDiagnostic {
  severity: 'OK' | 'WARN' | 'TUNE';
  area: string;
  finding: string;
  configSuggestion: string;
}

export interface BalanceSuiteReport {
  generatedAt: string;
  seedPrefix: string;
  runsPerProfile: number;
  totalRunsSimulated: number;
  elapsedMs: number;
  profiles: ProfileBalanceSummary[];
  diagnostics: BalanceDiagnostic[];
}

interface PendingEnemyBolt {
  remainingSec: number;
  damage: number;
}

/**
 * Simulates one complete run from Wave 1 until VICTORY or DEFEAT
 * using the exact frame loop timings from `src/main.ts`.
 */
export function simulateSingleRun(
  profileId: AutoPlayerProfileId,
  seedLabel: string
): SingleRunTelemetry {
  setLoggerSilent(true);

  const profile = AUTO_PLAYER_PROFILES[profileId];
  const run = new RogueliteRun(seedLabel);
  const boardSim = new PegboardSimulation();
  const decisionRng = new SeededRng(`AI-${profileId}-${seedLabel}`);
  boardSim.generateBoard(run.rng);

  const waveRecords: WaveRunTelemetry[] = WAVE_CATALOG.map((w, idx) => ({
    waveNumber: w.waveNumber,
    enemyId: w.enemyId,
    reached: idx === 0,
    cleared: false,
    diedHere: false,
    dropsUsed: 0,
    realtimeAttacksTaken: 0,
    damageTaken: 0,
    hpEntering: idx === 0 ? run.playerHp : 0,
    hpExiting: 0,
  }));

  const draftedOrbIds: string[] = [];
  const inFlightBolts: PendingEnemyBolt[] = [];

  const frameDtSec = 1 / 60;
  const maxSimSec = 600;
  let simSec = 0;
  let aimCountdownSec = profile.aimDelaySec;
  let postDropModalDelaySec = 0;
  let pendingModal: 'DRAFT' | 'VICTORY' | 'DEFEAT' | null = null;

  let totalDamageDealt = 0;
  let totalDamageTaken = 0;
  let totalHpHealed = 0;
  let totalAttacksTaken = 0;

  while (simSec < maxSimSec && run.phase !== 'VICTORY' && run.phase !== 'DEFEAT') {
    simSec += frameDtSec;

    // 1. Resolve in-flight enemy curse bolts (0.25s travel time in `src/main.ts`)
    let defeatedByBolt = false;
    for (let i = inFlightBolts.length - 1; i >= 0; i--) {
      inFlightBolts[i].remainingSec -= frameDtSec;
      if (inFlightBolts[i].remainingSec <= 0) {
        const bolt = inFlightBolts.splice(i, 1)[0];
        if (pendingModal === null && (run.phase === 'AIMING' || run.phase === 'DROPPING')) {
          const hitRes = run.applyRealtimeEnemyDamage(bolt.damage);
          if (hitRes.actualDamage > 0) {
            totalDamageTaken += hitRes.actualDamage;
            totalAttacksTaken++;
            const wRec = waveRecords[run.waveIndex];
            wRec.realtimeAttacksTaken++;
            wRec.damageTaken += hitRes.actualDamage;
          }
          if (hitRes.playerDefeated) {
            boardSim.activeOrbs = [];
            wRecDied(waveRecords[run.waveIndex]);
            defeatedByBolt = true;
            break;
          }
        }
      }
    }

    if (defeatedByBolt) break;

    // 2. Handle post-drop bolt travel pause before opening DRAFT / VICTORY modal
    if (pendingModal !== null) {
      postDropModalDelaySec -= frameDtSec;
      if (postDropModalDelaySec <= 0) {
        const mode = pendingModal;
        pendingModal = null;
        if (mode === 'DRAFT') {
          simSec += profile.draftDelaySec;
          const choiceIdx = chooseAutoDraftIndex(run, profileId, decisionRng);
          const picked = run.draftOptions[choiceIdx];
          if (picked?.kind === 'orb') {
            draftedOrbIds.push(picked.orb.id);
          }
          const hpBeforeHeal = run.playerHp;
          run.selectDraftChoice(choiceIdx);
          totalHpHealed += Math.max(0, run.playerHp - hpBeforeHeal);
          boardSim.generateBoard(run.rng);
          inFlightBolts.length = 0;

          const nextWaveRec = waveRecords[run.waveIndex];
          nextWaveRec.reached = true;
          nextWaveRec.hpEntering = run.playerHp;
          aimCountdownSec = profile.aimDelaySec;
        }
      }
      continue;
    }

    // 3. Real-time enemy attack gauge (active during both AIMING and DROPPING)
    if (run.stepRealtimeAttackTimer(frameDtSec)) {
      inFlightBolts.push({
        remainingSec: 0.25,
        damage: run.currentWave.attackDamage,
      });
    }

    // 4. AIMING phase: count down simulated player reaction time, then fire
    if (run.phase === 'AIMING') {
      aimCountdownSec -= frameDtSec;
      if (aimCountdownSec <= 0) {
        const angleRad = chooseAutoAimAngle(boardSim, run, profileId, decisionRng);
        const orb = run.beginDrop();
        waveRecords[run.waveIndex].dropsUsed++;
        boardSim.launchOrb(orb, angleRad);
      }
      continue;
    }

    // 5. DROPPING phase: step 120 Hz circle-peg physics & apply synergies
    if (run.phase === 'DROPPING') {
      const events = boardSim.step(frameDtSec, run.rng);

      for (const hit of events.pegHits) {
        const { healedHp } = run.registerPegHit(hit.orb.def, hit.peg.kind === 'crit');
        totalHpHealed += healedHp;
      }
      for (const landing of events.bucketLandings) {
        const healedHp = run.registerBucketLanding(landing.orb.def, landing.multiplier);
        totalHpHealed += healedHp;
      }
      run.consumeTriggerEvents();

      if (!boardSim.isDropActive()) {
        const activeWaveIdx = run.waveIndex;
        const result = run.finishDrop();
        totalDamageDealt += result.dealtDamage;

        const remainingPegs = boardSim.pegs.filter((p) => p.active).length;
        if (remainingPegs < 14 && result.nextPhase === 'AIMING') {
          boardSim.generateBoard(run.rng);
        }

        if (result.enemyDefeated) {
          waveRecords[activeWaveIdx].cleared = true;
          waveRecords[activeWaveIdx].hpExiting = run.playerHp;
          inFlightBolts.length = 0;
        }

        if (result.nextPhase === 'DRAFT') {
          pendingModal = 'DRAFT';
          postDropModalDelaySec = 0.46; // 0.26s player spell bolt + 0.20s modal settle
        } else if (result.nextPhase === 'VICTORY') {
          break;
        } else if (result.nextPhase === 'AIMING') {
          aimCountdownSec = profile.aimDelaySec;
        }
      }
    }
  }

  if (run.phase !== 'VICTORY') {
    const curRec = waveRecords[run.waveIndex];
    if (!curRec.cleared) {
      wRecDied(curRec);
    }
  }

  return {
    seed: seedLabel,
    profileId,
    won: run.phase === 'VICTORY',
    finalWaveNumber: run.currentWave.waveNumber,
    totalDrops: run.totalDrops,
    durationSec: Number(simSec.toFixed(2)),
    bestDropDamage: run.bestDropDamage,
    highestCombo: run.highestCombo,
    totalDamageDealt,
    totalDamageTaken,
    totalHpHealed,
    realtimeAttacksTaken: totalAttacksTaken,
    draftedOrbIds,
    ownedRelicIds: run.relics.map((r) => r.id),
    waves: waveRecords,
  };
}

function wRecDied(rec: WaveRunTelemetry): void {
  rec.diedHere = true;
  rec.hpExiting = 0;
}

function average(nums: number[]): number {
  if (nums.length === 0) return 0;
  let sum = 0;
  for (const n of nums) sum += n;
  return sum / nums.length;
}

function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = nums.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) * 0.5 : sorted[mid];
}

function classifyItemDelta(
  sampleSize: number,
  deltaPct: number
): ItemBalanceEntry['balanceFlag'] {
  if (sampleSize < 8) return 'LOW_SAMPLE';
  if (deltaPct >= 18) return 'OVERPOWERED';
  if (deltaPct >= 9) return 'STRONG';
  if (deltaPct <= -15) return 'UNDERPOWERED';
  return 'BALANCED';
}

export function summarizeProfileRuns(
  profileId: AutoPlayerProfileId,
  runs: SingleRunTelemetry[]
): ProfileBalanceSummary {
  const profile = AUTO_PLAYER_PROFILES[profileId];
  const total = Math.max(1, runs.length);
  const wins = runs.filter((r) => r.won).length;
  const winRatePct = (wins / total) * 100;

  const dummyRun = new RogueliteRun('WAVE-META');
  const waveFunnel: WaveAggregateStats[] = WAVE_CATALOG.map((w, idx) => {
    const arrived = runs.filter((r) => r.waves[idx].reached);
    const cleared = arrived.filter((r) => r.waves[idx].cleared);
    const died = arrived.filter((r) => r.waves[idx].diedHere);
    const arrCount = arrived.length;
    return {
      waveNumber: w.waveNumber,
      enemyId: w.enemyId,
      enemyName: w.enemyName,
      maxHp: w.maxHp,
      attackDamage: w.attackDamage,
      attackIntervalSec: Number(dummyRun.getWaveAttackIntervalSec(w).toFixed(2)),
      arrivals: arrCount,
      clears: cleared.length,
      deaths: died.length,
      reachRatePct: Number(((arrCount / total) * 100).toFixed(1)),
      clearRateOfArrivalsPct:
        arrCount > 0 ? Number(((cleared.length / arrCount) * 100).toFixed(1)) : 0,
      avgDropsToClear:
        cleared.length > 0
          ? Number(average(cleared.map((r) => r.waves[idx].dropsUsed)).toFixed(2))
          : Number(average(arrived.map((r) => r.waves[idx].dropsUsed)).toFixed(2)),
      avgAttacksTaken:
        arrCount > 0
          ? Number(average(arrived.map((r) => r.waves[idx].realtimeAttacksTaken)).toFixed(2))
          : 0,
      avgDamageTaken:
        arrCount > 0
          ? Number(average(arrived.map((r) => r.waves[idx].damageTaken)).toFixed(1))
          : 0,
      avgHpEntering:
        arrCount > 0
          ? Number(average(arrived.map((r) => r.waves[idx].hpEntering)).toFixed(1))
          : 0,
      avgHpExiting:
        cleared.length > 0
          ? Number(average(cleared.map((r) => r.waves[idx].hpExiting)).toFixed(1))
          : 0,
    };
  });

  // Only evaluate runs that cleared Wave 1 (reached at least 1 Draft!) for fair item win-rate comparison
  const runsReachingDraft = runs.filter((r) => r.waves[0].cleared);
  const draftBaseTotal = Math.max(1, runsReachingDraft.length);
  const draftBaseWinRate =
    (runsReachingDraft.filter((r) => r.won).length / draftBaseTotal) * 100;

  const orbBalance: ItemBalanceEntry[] = ORB_CATALOG.map((orb): ItemBalanceEntry => {
    const withOrb = runsReachingDraft.filter((r) => r.draftedOrbIds.includes(orb.id));
    const count = withOrb.length;
    const wr = count > 0 ? (withOrb.filter((r) => r.won).length / count) * 100 : 0;
    const delta = count > 0 ? wr - draftBaseWinRate : 0;
    return {
      kind: 'orb',
      id: orb.id,
      name: orb.name,
      rarity: orb.rarity,
      runsDraftedOrOwned: count,
      pickSharePct: Number(((count / draftBaseTotal) * 100).toFixed(1)),
      winRateWhenOwnedPct: Number(wr.toFixed(1)),
      winRateDeltaPct: Number(delta.toFixed(1)),
      balanceFlag: classifyItemDelta(count, delta),
    };
  }).sort((a, b) => b.winRateDeltaPct - a.winRateDeltaPct);

  const relicBalance: ItemBalanceEntry[] = RELIC_CATALOG.map((relic): ItemBalanceEntry => {
    const withRelic = runsReachingDraft.filter((r) => r.ownedRelicIds.includes(relic.id));
    const count = withRelic.length;
    const wr = count > 0 ? (withRelic.filter((r) => r.won).length / count) * 100 : 0;
    const delta = count > 0 ? wr - draftBaseWinRate : 0;
    return {
      kind: 'relic',
      id: relic.id,
      name: relic.name,
      rarity: relic.rarity,
      runsDraftedOrOwned: count,
      pickSharePct: Number(((count / draftBaseTotal) * 100).toFixed(1)),
      winRateWhenOwnedPct: Number(wr.toFixed(1)),
      winRateDeltaPct: Number(delta.toFixed(1)),
      balanceFlag: classifyItemDelta(count, delta),
    };
  }).sort((a, b) => b.winRateDeltaPct - a.winRateDeltaPct);

  return {
    profileId,
    label: profile.label,
    runsSimulated: runs.length,
    wins,
    winRatePct: Number(winRatePct.toFixed(1)),
    avgWaveReached: Number(average(runs.map((r) => r.finalWaveNumber)).toFixed(2)),
    avgDropsPerRun: Number(average(runs.map((r) => r.totalDrops)).toFixed(1)),
    medianDropsPerRun: Number(median(runs.map((r) => r.totalDrops)).toFixed(1)),
    avgRunDurationSec: Number(average(runs.map((r) => r.durationSec)).toFixed(1)),
    avgBestDropDamage: Math.round(average(runs.map((r) => r.bestDropDamage))),
    maxBestDropDamage: runs.reduce((m, r) => Math.max(m, r.bestDropDamage), 0),
    avgHighestCombo: Number(average(runs.map((r) => r.highestCombo)).toFixed(1)),
    avgDamageTaken: Number(average(runs.map((r) => r.totalDamageTaken)).toFixed(1)),
    avgHpHealed: Number(average(runs.map((r) => r.totalHpHealed)).toFixed(1)),
    avgEnemyAttacksTaken: Number(
      average(runs.map((r) => r.realtimeAttacksTaken)).toFixed(1)
    ),
    waveFunnel,
    orbBalance,
    relicBalance,
  };
}

export function buildBalanceDiagnostics(
  profiles: ProfileBalanceSummary[]
): BalanceDiagnostic[] {
  const notes: BalanceDiagnostic[] = [];
  const byId = new Map(profiles.map((p) => [p.profileId, p]));

  const novice = byId.get('novice');
  const tactical = byId.get('tactical');
  const master = byId.get('master');

  // 1. Skill expression gap (Master vs Novice)
  if (novice && master) {
    const gap = master.winRatePct - novice.winRatePct;
    if (gap < 15) {
      notes.push({
        severity: 'TUNE',
        area: 'Skill Expression',
        finding: `Master (${master.winRatePct}%) only beats Novice (${novice.winRatePct}%) by ${gap.toFixed(1)} pts — aiming/synergy impact is too flat.`,
        configSuggestion:
          'Increase `GAME_CONFIG.board.critMultiplierBonus` or widen `bucketMultipliers` center reward in `src/config/gameConfig.ts`.',
      });
    } else {
      notes.push({
        severity: 'OK',
        area: 'Skill Expression',
        finding: `Strong skill reward: Master wins ${master.winRatePct}% vs Novice ${novice.winRatePct}% (+${gap.toFixed(1)} pts gap).`,
        configSuggestion: 'No structural changes needed for aiming/synergy skill ceiling.',
      });
    }
  }

  // 2. Overall difficulty & casual accessibility (Tactical player target: ~25%–65% win rate)
  const anchor = tactical ?? master ?? novice;
  if (anchor) {
    if (anchor.winRatePct > 75 && anchor.profileId === 'tactical') {
      notes.push({
        severity: 'TUNE',
        area: 'Overall Difficulty (Too Easy)',
        finding: `Tactical average players win ${anchor.winRatePct}% of runs (target roguelite sweet spot: 25%–60%).`,
        configSuggestion:
          'Raise Waves 4–7 `maxHp` by ~15–20% in `WAVE_CATALOG` or lower `GAME_CONFIG.player.startingMaxHp` from 60 to 52.',
      });
    } else if (anchor.winRatePct < 18 && anchor.profileId === 'tactical') {
      notes.push({
        severity: 'TUNE',
        area: 'Overall Difficulty (Too Punishing)',
        finding: `Tactical players only win ${anchor.winRatePct}% of runs (target sweet spot: 25%–60%).`,
        configSuggestion:
          'Increase `GAME_CONFIG.player.startingMaxHp` (+8 HP) or reduce mid-wave `attackDamage` by 1–2 in `WAVE_CATALOG`.',
      });
    } else {
      notes.push({
        severity: 'OK',
        area: 'Core Difficulty Curve',
        finding: `${anchor.label} win rate is ${anchor.winRatePct}% with avg run length ${anchor.avgRunDurationSec}s (${anchor.avgDropsPerRun} drops).`,
        configSuggestion: `Current startingMaxHp (${GAME_CONFIG.player.startingMaxHp}) fits casual session pacing well.`,
      });
    }

    // 3. Wave attrition spike check
    let steepestWave: WaveAggregateStats | null = null;
    for (const w of anchor.waveFunnel) {
      if (w.arrivals >= 10) {
        if (!steepestWave || w.clearRateOfArrivalsPct < steepestWave.clearRateOfArrivalsPct) {
          steepestWave = w;
        }
      }
    }
    if (steepestWave && steepestWave.clearRateOfArrivalsPct < 45) {
      notes.push({
        severity: 'WARN',
        area: `Wave ${steepestWave.waveNumber} Wall (${steepestWave.enemyName})`,
        finding: `Only ${steepestWave.clearRateOfArrivalsPct}% of arrivals survive Wave ${steepestWave.waveNumber} (avg ${steepestWave.avgDamageTaken} DMG taken).`,
        configSuggestion: `Consider trimming Wave ${steepestWave.waveNumber} maxHp (${steepestWave.maxHp}) or attackDamage (${steepestWave.attackDamage}) in WAVE_CATALOG.`,
      });
    } else if (steepestWave) {
      notes.push({
        severity: 'OK',
        area: 'Wave Attrition Funnel',
        finding: `Toughest stage is Wave ${steepestWave.waveNumber} (${steepestWave.enemyName}) at ${steepestWave.clearRateOfArrivalsPct}% clear rate among arrivals.`,
        configSuggestion: 'Wave progression scales smoothly without unfair brick walls.',
      });
    }

    // 4. Item outlier check
    const allItems = [...anchor.orbBalance, ...anchor.relicBalance];
    const opItems = allItems.filter((it) => it.balanceFlag === 'OVERPOWERED');
    const upItems = allItems.filter((it) => it.balanceFlag === 'UNDERPOWERED');

    if (opItems.length > 0) {
      const top = opItems[0];
      notes.push({
        severity: 'WARN',
        area: 'Overperforming Upgrade',
        finding: `${top.name} (${top.kind}) boosts win rate by +${top.winRateDeltaPct}% (${top.winRateWhenOwnedPct}% WR across ${top.runsDraftedOrOwned} runs).`,
        configSuggestion: `Inspect '${top.id}' in ${top.kind === 'orb' ? 'ORB_CATALOG' : 'RELIC_CATALOG'} if you want tighter parity.`,
      });
    }
    if (upItems.length > 0) {
      const bot = upItems[upItems.length - 1];
      notes.push({
        severity: 'WARN',
        area: 'Underperforming Upgrade',
        finding: `${bot.name} (${bot.kind}) trails baseline by ${bot.winRateDeltaPct}% (${bot.winRateWhenOwnedPct}% WR across ${bot.runsDraftedOrOwned} runs).`,
        configSuggestion: `Buff '${bot.id}' (baseDamagePerPeg / amount) in src/config/gameConfig.ts.`,
      });
    }
  }

  return notes;
}

export function runBalanceSuite(options?: {
  runsPerProfile?: number;
  profiles?: AutoPlayerProfileId[];
  seedPrefix?: string;
}): BalanceSuiteReport {
  const runsPerProfile = options?.runsPerProfile ?? 120;
  const profileIds: AutoPlayerProfileId[] = options?.profiles ?? [
    'novice',
    'tactical',
    'master',
  ];
  const seedPrefix = options?.seedPrefix ?? 'BAL2026';

  const t0 = Date.now();
  const summaries: ProfileBalanceSummary[] = [];

  for (const pid of profileIds) {
    const batch: SingleRunTelemetry[] = [];
    for (let i = 1; i <= runsPerProfile; i++) {
      const seed = `${seedPrefix}-${pid.toUpperCase()}-${String(i).padStart(4, '0')}`;
      batch.push(simulateSingleRun(pid, seed));
    }
    summaries.push(summarizeProfileRuns(pid, batch));
  }

  const elapsedMs = Date.now() - t0;
  const diagnostics = buildBalanceDiagnostics(summaries);

  return {
    generatedAt: new Date().toISOString(),
    seedPrefix,
    runsPerProfile,
    totalRunsSimulated: runsPerProfile * profileIds.length,
    elapsedMs,
    profiles: summaries,
    diagnostics,
  };
}
