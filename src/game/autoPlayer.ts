/**
 * CONFIGURABLE AUTO-PLAYER AI (AIMING + SYNERGY DRAFTING)
 * -------------------------------------------------------
 * Shared between the live in-browser visual Auto-Play Bot (`🤖 AUTO`) and
 * the headless CLI Monte Carlo balance simulator (`npm run test-balance`).
 * Edit `AUTO_PLAYER_PROFILES` below to adjust simulated player reaction speeds,
 * aiming accuracy, and upgrade-drafting intelligence.
 */

import {
  GAME_CONFIG,
  type OrbDefinition,
  type RelicDefinition,
} from '../config/gameConfig';
import { SeededRng } from '../core/rng';
import { PegboardSimulation } from '../physics/board';
import type { DraftChoice, RogueliteRun } from './combat';

export type AutoPlayerProfileId = 'novice' | 'tactical' | 'master';

export interface AutoPlayerProfile {
  id: AutoPlayerProfileId;
  label: string;
  description: string;
  /** Simulated human aiming reaction time before each shot (seconds) */
  aimDelaySec: number;
  /** Delay on Draft modal before picking a card (seconds) */
  draftDelaySec: number;
  /** Candidate launch angles evaluated per drop */
  aimCandidateCount: number;
  /** Random angular error (+/- degrees) added after picking target angle */
  aimJitterDeg: number;
  /** Strategy used to evaluate candidate angles */
  aimMode: 'random' | 'arc_heuristic' | 'physics_lookahead';
  /** Fixed-step physics ticks simulated per candidate in `physics_lookahead` mode */
  lookaheadTicks: number;
  /** Draft card selection intelligence */
  draftMode: 'random' | 'heuristic' | 'synergy_minmax';
}

export const AUTO_PLAYER_PROFILES: Record<AutoPlayerProfileId, AutoPlayerProfile> = {
  novice: {
    id: 'novice',
    label: 'Novice (Casual / Distracted)',
    description:
      'Slow aiming (1.55s reaction), random launch angles, and random draft picks.',
    aimDelaySec: 1.55,
    draftDelaySec: 0.65,
    aimCandidateCount: 1,
    aimJitterDeg: 12,
    aimMode: 'random',
    lookaheadTicks: 0,
    draftMode: 'random',
  },
  tactical: {
    id: 'tactical',
    label: 'Tactical (Engaged Average Player)',
    description:
      'Steady reaction (0.90s), aims preview arc toward Crit/Refresh/Bomb peg clusters, and drafts smartly.',
    aimDelaySec: 0.9,
    draftDelaySec: 0.55,
    aimCandidateCount: 15,
    aimJitterDeg: 2.4,
    aimMode: 'arc_heuristic',
    lookaheadTicks: 34,
    draftMode: 'heuristic',
  },
  master: {
    id: 'master',
    label: 'Master (Synergy Min-Maxer)',
    description:
      'Fast twitch reaction (0.45s), full clone-board bounce lookahead, and lean deck/relic synergy drafting.',
    aimDelaySec: 0.45,
    draftDelaySec: 0.42,
    aimCandidateCount: 17,
    aimJitterDeg: 0.5,
    aimMode: 'physics_lookahead',
    lookaheadTicks: 145,
    draftMode: 'synergy_minmax',
  },
};

/** Reusable scratch simulation so lookahead never allocates heavily or mutates live RNG */
const scratchSim = new PegboardSimulation();

function clampAngle(angleRad: number): number {
  const minRad = (GAME_CONFIG.physics.minAimAngleDeg * Math.PI) / 180;
  const maxRad = Math.PI - minRad;
  return Math.max(minRad, Math.min(maxRad, angleRad));
}

/**
 * Chooses a launch angle (radians) for the current board & active orb.
 * Uses an independent `decisionRng` so querying the AI never perturbs `run.rng`.
 */
export function chooseAutoAimAngle(
  boardSim: PegboardSimulation,
  run: RogueliteRun,
  profileId: AutoPlayerProfileId,
  decisionRng: SeededRng
): number {
  const profile = AUTO_PLAYER_PROFILES[profileId];
  const minRad = (GAME_CONFIG.physics.minAimAngleDeg * Math.PI) / 180;
  const maxRad = Math.PI - minRad;

  if (profile.aimMode === 'random' || profile.aimCandidateCount <= 1) {
    return minRad + decisionRng.nextFloat() * (maxRad - minRad);
  }

  const currentOrb = run.getCurrentOrb();
  const hpRatio = run.playerHp / Math.max(1, run.playerMaxHp);
  const needsHealing = hpRatio < 0.62;
  const critBonus = run.getCritPegMultiplierTotal();

  let bestAngle = Math.PI * 0.5;
  let bestScore = -Infinity;

  const count = profile.aimCandidateCount;
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    // Concentrate angles slightly away from extreme shallow wall grazes
    const candidateAngle = minRad + 0.04 + t * (maxRad - minRad - 0.08);

    const score =
      profile.aimMode === 'physics_lookahead'
        ? scoreAngleWithPhysicsLookahead(
            boardSim,
            run,
            currentOrb,
            candidateAngle,
            profile.lookaheadTicks,
            critBonus,
            needsHealing,
            i
          )
        : scoreAngleWithArcHeuristic(boardSim, currentOrb, candidateAngle, needsHealing);

    if (score > bestScore) {
      bestScore = score;
      bestAngle = candidateAngle;
    }
  }

  const jitterRad =
    ((decisionRng.nextFloat() * 2 - 1) * profile.aimJitterDeg * Math.PI) / 180;
  return clampAngle(bestAngle + jitterRad);
}

function scoreAngleWithArcHeuristic(
  boardSim: PegboardSimulation,
  orb: OrbDefinition,
  angleRad: number,
  needsHealing: boolean
): number {
  const pts = boardSim.computeAimPreview(angleRad, 28);
  let score = 0;
  const hitRadius = orb.radiusPx + GAME_CONFIG.board.pegRadiusPx + 14;
  const hitRadiusSq = hitRadius * hitRadius;

  for (const peg of boardSim.pegs) {
    if (!peg.active) continue;
    let minDistSq = Infinity;
    let earliestStep = pts.length;
    for (let s = 0; s < pts.length; s++) {
      const dx = pts[s].x - peg.x;
      const dy = pts[s].y - peg.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < minDistSq) {
        minDistSq = dSq;
        earliestStep = s;
      }
    }

    if (minDistSq <= hitRadiusSq) {
      const closeness = 1 - Math.sqrt(minDistSq) / hitRadius;
      const earlyWeight = 1 + (1 - earliestStep / pts.length) * 0.6;
      let pegValue = 8;
      if (peg.kind === 'crit') {
        pegValue = orb.specialEffect === 'split_twin' || orb.specialEffect === 'crit_seeker' ? 36 : 26;
      } else if (peg.kind === 'bomb') {
        pegValue = 24;
      } else if (peg.kind === 'refresh') {
        pegValue = needsHealing ? 22 : 18;
      }
      score += pegValue * (0.45 + closeness) * earlyWeight;
    }
  }

  // Slight preference toward center-ish launch so orbs stay near the 3.0x center cauldron
  const centerBias = 1 - Math.abs(angleRad - Math.PI * 0.5) / (Math.PI * 0.5);
  return score + centerBias * 4;
}

function scoreAngleWithPhysicsLookahead(
  boardSim: PegboardSimulation,
  run: RogueliteRun,
  orb: OrbDefinition,
  angleRad: number,
  ticks: number,
  critBonus: number,
  needsHealing: boolean,
  seedSalt: number
): number {
  // Reuse pre-allocated scratch peg entities to avoid GC pressure during batch runs
  const srcPegs = boardSim.pegs;
  while (scratchSim.pegs.length < srcPegs.length) {
    scratchSim.pegs.push({
      id: 0,
      x: 0,
      y: 0,
      radius: 11,
      kind: 'normal',
      active: true,
      popScale: 1,
    });
  }
  scratchSim.pegs.length = srcPegs.length;
  for (let i = 0; i < srcPegs.length; i++) {
    const sp = srcPegs[i];
    const dp = scratchSim.pegs[i];
    dp.id = sp.id;
    dp.x = sp.x;
    dp.y = sp.y;
    dp.radius = sp.radius;
    dp.kind = sp.kind;
    dp.active = sp.active;
    dp.popScale = 1;
  }
  scratchSim.activeOrbs.length = 0;
  scratchSim.launchOrb(orb, angleRad);

  const lookRng = new SeededRng(`LOOK-${run.totalDrops}-${seedSalt}`);
  const fixedDt = GAME_CONFIG.physics.fixedTimestepSec;

  let pegHits = 0;
  let critHits = 0;
  let rawCharge = 0;
  let mult = 1;
  let bestBucket = 0;
  let healedHp = 0;

  for (let t = 0; t < ticks && scratchSim.isDropActive(); t++) {
    const ev = scratchSim.step(fixedDt, lookRng);
    for (const hit of ev.pegHits) {
      pegHits++;
      rawCharge += hit.orb.def.baseDamagePerPeg;
      if (
        hit.orb.def.specialEffect === 'vampire_heal' &&
        pegHits % Math.max(1, Math.round(hit.orb.def.effectValue)) === 0
      ) {
        healedHp += 1;
      }
      if (hit.peg.kind === 'crit') {
        critHits++;
        mult += critBonus;
        if (hit.orb.def.specialEffect === 'crit_seeker') {
          mult += hit.orb.def.effectValue;
        }
      }
      for (const relic of run.relics) {
        if (relic.trigger === 'on_peg_hit' && relic.everyNHits && pegHits % relic.everyNHits === 0) {
          rawCharge += relic.amount;
        } else if (relic.trigger === 'on_crit_peg' && hit.peg.kind === 'crit' && relic.id === 'sunburst_crown') {
          rawCharge += 8;
        }
      }
    }
    for (const land of ev.bucketLandings) {
      let eff = land.multiplier;
      if (land.orb.def.specialEffect === 'gold_magnet') {
        eff += land.orb.def.effectValue;
      }
      bestBucket = Math.max(bestBucket, eff);
      for (const relic of run.relics) {
        if (relic.trigger === 'on_bucket_land') {
          if (relic.statTarget === 'heal_player' && land.multiplier >= 2) {
            healedHp += relic.amount;
          } else if (relic.statTarget === 'flat_damage' && land.multiplier >= 3) {
            rawCharge += relic.amount;
          }
        }
      }
    }
  }

  // If still airborne after lookahead cap, estimate landing bucket from current horizontal position
  if (bestBucket === 0) {
    if (scratchSim.activeOrbs.length > 0) {
      const lead = scratchSim.activeOrbs[0];
      const b = GAME_CONFIG.board;
      const normX = Math.max(0, Math.min(0.999, (lead.x - b.leftBoundX) / (b.rightBoundX - b.leftBoundX)));
      const idx = Math.floor(normX * b.bucketMultipliers.length);
      bestBucket = b.bucketMultipliers[idx] * 0.92;
    } else {
      bestBucket = 1.5;
    }
  }

  const expectedDamage = rawCharge * mult * bestBucket;
  const killBonus = expectedDamage >= run.enemyHp ? 220 : 0;
  const healWeight = needsHealing ? 28 : 7;
  return expectedDamage + killBonus + healedHp * healWeight + critHits * 4;
}

/**
 * Picks an index (`0..draftOptions.length - 1`) on the post-wave Draft screen.
 */
export function chooseAutoDraftIndex(
  run: RogueliteRun,
  profileId: AutoPlayerProfileId,
  decisionRng: SeededRng
): number {
  const options = run.draftOptions;
  if (options.length === 0) return 0;

  const profile = AUTO_PLAYER_PROFILES[profileId];
  if (profile.draftMode === 'random') {
    return decisionRng.nextInt(0, options.length - 1);
  }

  const isMinMax = profile.draftMode === 'synergy_minmax';
  let bestIdx = 0;
  let bestScore = -Infinity;

  for (let i = 0; i < options.length; i++) {
    // Tactical players have slight preference variance (+/- 14 pts) so all item archetypes see play
    const tasteNoise = isMinMax ? 0 : (decisionRng.nextFloat() * 2 - 1) * 14;
    const score = scoreDraftOption(options[i], run, isMinMax) + tasteNoise;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function scoreDraftOption(
  choice: DraftChoice,
  run: RogueliteRun,
  isMinMax: boolean
): number {
  const hpRatio = run.playerHp / Math.max(1, run.playerMaxHp);
  const lowHpUrgency = hpRatio < 0.45 ? 2.1 : hpRatio < 0.72 ? 1.35 : 0.75;

  const hasCritRelics = run.relics.some((r) => r.trigger === 'on_crit_peg');
  const hasOnHitRelics = run.relics.some((r) => r.trigger === 'on_peg_hit');
  const hasHealRelics = run.relics.some(
    (r) => r.trigger === 'on_bucket_land' && r.statTarget === 'heal_player'
  );
  const multiHitOrbCount = run.orbDeck.filter((o) =>
    ['echo_slime', 'mirror_twin', 'storm_coil', 'ember_bomb'].includes(o.id)
  ).length;

  if (choice.kind === 'relic') {
    return scoreRelicChoice(
      choice.relic,
      lowHpUrgency,
      hasHealRelics,
      multiHitOrbCount,
      isMinMax
    );
  }

  return scoreOrbChoice(
    choice.orb,
    run.orbDeck.length,
    lowHpUrgency,
    hasCritRelics,
    hasOnHitRelics,
    isMinMax
  );
}

function scoreRelicChoice(
  relic: RelicDefinition,
  lowHpUrgency: number,
  hasHealRelics: boolean,
  multiHitOrbCount: number,
  isMinMax: boolean
): number {
  // Relics buff EVERY drop without diluting the orb rotation, so they carry strong base value
  let score = relic.rarity === 'legendary' ? 96 : relic.rarity === 'rare' ? 78 : 64;

  switch (relic.id) {
    case 'sunburst_crown':
      score += 34;
      break;
    case 'astral_astrolabe':
      score += 22 + (isMinMax ? multiHitOrbCount * 4 : 0);
      break;
    case 'mercury_hourglass':
      score += 24 + (isMinMax ? multiHitOrbCount * 3 : 0);
      break;
    case 'brass_knuckle_pin':
      score += 18 + (isMinMax ? multiHitOrbCount * 2.5 : 0);
      break;
    case 'obsidian_fang':
      score += 19 + (isMinMax ? multiHitOrbCount * 3 : 0);
      break;
    case 'lucky_clover_lens':
      score += 21;
      break;
    case 'emerald_beetle':
      score += (hasHealRelics ? 14 : 26) * lowHpUrgency;
      break;
    case 'ruby_chalice':
      score += (hasHealRelics ? 8 : 19) * lowHpUrgency;
      break;
    case 'witch_bellows':
      score += 20;
      break;
    case 'copper_pendulum':
      score += 13;
      break;
  }
  return score;
}

function scoreOrbChoice(
  orb: OrbDefinition,
  currentDeckSize: number,
  lowHpUrgency: number,
  hasCritRelics: boolean,
  hasOnHitRelics: boolean,
  isMinMax: boolean
): number {
  let score = orb.rarity === 'legendary' ? 92 : orb.rarity === 'rare' ? 72 : 46;

  // Lean deck discipline: adding common orbs to an already 6+ orb deck slows down best-orb rotation
  if (isMinMax && currentDeckSize >= 6 && orb.rarity === 'common') {
    score -= (currentDeckSize - 5) * 9;
  }

  switch (orb.id) {
    case 'void_nova':
      score += 32 + (hasCritRelics ? 16 : 0);
      break;
    case 'mirror_twin':
      score += 24 + (hasCritRelics ? 12 : 0) + (hasOnHitRelics ? 14 : 0);
      break;
    case 'storm_coil':
      score += 22 + (hasOnHitRelics ? 12 : 0);
      break;
    case 'fortune_coin':
      score += 18;
      break;
    case 'echo_slime':
      score += 14 + (hasOnHitRelics ? 15 : 0);
      break;
    case 'ember_bomb':
      score += 15;
      break;
    case 'blood_leech':
      score += 14 * lowHpUrgency;
      break;
    case 'arcane_spark':
      score -= 8;
      break;
  }
  return score;
}
