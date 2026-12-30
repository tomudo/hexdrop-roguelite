/**
 * DETERMINISTIC PEGBOARD & CIRCLE PHYSICS
 * ---------------------------------------
 * Runs fixed-timestep (120 Hz) sub-steps using `GAME_CONFIG.physics`.
 * Supports Crit, Refresh, and Bomb pegs, Twin Orb splitting, and Cauldron Buckets.
 */

import { GAME_CONFIG, type OrbDefinition } from '../config/gameConfig';
import { SeededRng } from '../core/rng';

export type PegKind = 'normal' | 'crit' | 'refresh' | 'bomb';

export interface PegEntity {
  id: number;
  x: number;
  y: number;
  radius: number;
  kind: PegKind;
  active: boolean;
  popScale: number;
}

export interface ActiveOrb {
  id: number;
  def: OrbDefinition;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  stuckTimerSec: number;
  hasSplit: boolean;
}

export interface PhysicsStepEvents {
  pegHits: Array<{ peg: PegEntity; orb: ActiveOrb }>;
  bombExplosions: Array<{ x: number; y: number; affectedPegs: PegEntity[] }>;
  lightningArcs: Array<{ fromX: number; fromY: number; toPeg: PegEntity }>;
  bucketLandings: Array<{ bucketIndex: number; multiplier: number; orb: ActiveOrb }>;
}

export class PegboardSimulation {
  public pegs: PegEntity[] = [];
  public activeOrbs: ActiveOrb[] = [];
  private nextOrbRuntimeId = 1;
  private accumulatorSec = 0;
  private totalHitsThisDrop = 0;

  public readonly launchOriginX = GAME_CONFIG.viewport.logicalWidth / 2;
  public readonly launchOriginY = GAME_CONFIG.board.topBoundY - 34;

  public generateBoard(rng: SeededRng): void {
    this.pegs = [];
    const cfg = GAME_CONFIG.board;
    const usableWidth = cfg.rightBoundX - cfg.leftBoundX - 56;
    const usableHeight = cfg.bottomBucketY - cfg.topBoundY - 105;

    let idCounter = 1;
    for (let row = 0; row < cfg.rows; row++) {
      const isEven = row % 2 === 0;
      const cols = isEven ? cfg.colsEvenRow : cfg.colsOddRow;
      const rowY = cfg.topBoundY + 42 + (row / Math.max(1, cfg.rows - 1)) * usableHeight;
      const stepX = usableWidth / Math.max(1, cfg.colsEvenRow - 1);
      const startX = isEven
        ? cfg.leftBoundX + 28
        : cfg.leftBoundX + 28 + stepX * 0.5;

      for (let col = 0; col < cols; col++) {
        this.pegs.push({
          id: idCounter++,
          x: startX + col * stepX,
          y: rowY,
          radius: cfg.pegRadiusPx,
          kind: 'normal',
          active: true,
          popScale: 1,
        });
      }
    }

    // Assign special pegs deterministically via seeded shuffle
    const shuffled = rng.shuffle(this.pegs);
    let cursor = 0;
    for (let i = 0; i < cfg.critPegCount && cursor < shuffled.length; i++, cursor++) {
      shuffled[cursor].kind = 'crit';
    }
    for (let i = 0; i < cfg.refreshPegCount && cursor < shuffled.length; i++, cursor++) {
      shuffled[cursor].kind = 'refresh';
    }
    for (let i = 0; i < cfg.bombPegCount && cursor < shuffled.length; i++, cursor++) {
      shuffled[cursor].kind = 'bomb';
    }
  }

  public refreshInactivePegs(): void {
    for (const peg of this.pegs) {
      if (!peg.active && peg.kind !== 'bomb') {
        peg.active = true;
        peg.popScale = 1.35;
      }
    }
  }

  public clampAimAngleRad(targetX: number, targetY: number): number {
    const dx = targetX - this.launchOriginX;
    const dy = Math.max(24, targetY - this.launchOriginY);
    const rawAngle = Math.atan2(dy, dx);
    const minRad = (GAME_CONFIG.physics.minAimAngleDeg * Math.PI) / 180;
    const maxRad = Math.PI - minRad;
    return Math.max(minRad, Math.min(maxRad, rawAngle));
  }

  /** Computes a short preview arc so aiming feels tactile and predictable */
  public computeAimPreview(angleRad: number, steps = 16): Array<{ x: number; y: number }> {
    const pts: Array<{ x: number; y: number }> = [];
    let x = this.launchOriginX;
    let y = this.launchOriginY;
    let vx = Math.cos(angleRad) * GAME_CONFIG.physics.launchSpeedPxPerSec;
    let vy = Math.sin(angleRad) * GAME_CONFIG.physics.launchSpeedPxPerSec;
    const dt = 0.022;

    for (let i = 0; i < steps; i++) {
      vy += GAME_CONFIG.physics.gravityPxPerSec2 * dt;
      x += vx * dt;
      y += vy * dt;
      if (x < GAME_CONFIG.board.leftBoundX + 14 || x > GAME_CONFIG.board.rightBoundX - 14) {
        vx = -vx * GAME_CONFIG.physics.wallRestitution;
      }
      pts.push({ x, y });
    }
    return pts;
  }

  public launchOrb(def: OrbDefinition, angleRad: number): void {
    this.totalHitsThisDrop = 0;
    this.accumulatorSec = 0;
    const speed = GAME_CONFIG.physics.launchSpeedPxPerSec;
    this.activeOrbs.push({
      id: this.nextOrbRuntimeId++,
      def,
      x: this.launchOriginX,
      y: this.launchOriginY,
      vx: Math.cos(angleRad) * speed,
      vy: Math.sin(angleRad) * speed,
      radius: def.radiusPx,
      stuckTimerSec: 0,
      hasSplit: false,
    });
  }

  public isDropActive(): boolean {
    return this.activeOrbs.length > 0;
  }

  public step(frameDtSec: number, rng: SeededRng): PhysicsStepEvents {
    const events: PhysicsStepEvents = {
      pegHits: [],
      bombExplosions: [],
      lightningArcs: [],
      bucketLandings: [],
    };

    const fixedDt = GAME_CONFIG.physics.fixedTimestepSec;
    this.accumulatorSec += Math.min(frameDtSec, 0.05);

    while (this.accumulatorSec >= fixedDt) {
      this.accumulatorSec -= fixedDt;
      this.stepSingleFixed(fixedDt, rng, events);
    }

    // Smooth peg scale recovery
    for (const peg of this.pegs) {
      if (peg.popScale > 1) {
        peg.popScale = Math.max(1, peg.popScale - frameDtSec * 3.5);
      }
    }

    return events;
  }

  private stepSingleFixed(dt: number, rng: SeededRng, events: PhysicsStepEvents): void {
    const phys = GAME_CONFIG.physics;
    const board = GAME_CONFIG.board;
    const newlySpawnedOrbs: ActiveOrb[] = [];

    for (let i = this.activeOrbs.length - 1; i >= 0; i--) {
      const orb = this.activeOrbs[i];

      // Gravity + subtle air drag
      orb.vy += phys.gravityPxPerSec2 * dt;
      const drag = Math.max(0, 1 - phys.airDragPerSec * dt);
      orb.vx *= drag;
      orb.vy *= drag;

      orb.x += orb.vx * dt;
      orb.y += orb.vy * dt;

      // Left / Right cauldron wall bounce
      if (orb.x - orb.radius < board.leftBoundX) {
        orb.x = board.leftBoundX + orb.radius;
        orb.vx = Math.abs(orb.vx) * phys.wallRestitution;
      } else if (orb.x + orb.radius > board.rightBoundX) {
        orb.x = board.rightBoundX - orb.radius;
        orb.vx = -Math.abs(orb.vx) * phys.wallRestitution;
      }

      // Ceiling guard
      if (orb.y - orb.radius < board.topBoundY - 50) {
        orb.y = board.topBoundY - 50 + orb.radius;
        orb.vy = Math.abs(orb.vy) * 0.6;
      }

      // Circle-vs-Peg collisions
      for (const peg of this.pegs) {
        if (!peg.active) continue;
        const dx = orb.x - peg.x;
        const dy = orb.y - peg.y;
        const minDist = orb.radius + peg.radius;
        const distSq = dx * dx + dy * dy;

        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq) || 0.0001;
          const nx = dx / dist;
          const ny = dy / dist;

          // Separate overlap
          const overlap = minDist - dist;
          orb.x += nx * overlap;
          orb.y += ny * overlap;

          // Reflect velocity
          const dot = orb.vx * nx + orb.vy * ny;
          if (dot < 0) {
            const restitution = Math.min(
              1.15,
              phys.defaultPegRestitution * orb.def.bounciness
            );
            orb.vx = (orb.vx - (1 + restitution) * dot * nx) + (rng.nextFloat() - 0.5) * 8;
            orb.vy = orb.vy - (1 + restitution) * dot * ny;
          }

          peg.active = false;
          peg.popScale = 1.45;
          this.totalHitsThisDrop++;
          events.pegHits.push({ peg, orb });

          // Special Peg behaviors
          if (peg.kind === 'refresh') {
            this.refreshInactivePegs();
          } else if (peg.kind === 'bomb') {
            this.triggerExplosion(peg.x, peg.y, board.bombBlastRadiusPx, orb, events);
          }

          // Special Orb behaviors
          if (
            orb.def.specialEffect === 'aoe_blast' &&
            this.totalHitsThisDrop % 5 === 0
          ) {
            this.triggerExplosion(peg.x, peg.y, orb.def.effectValue, orb, events);
          } else if (
            orb.def.specialEffect === 'split_twin' &&
            peg.kind === 'crit' &&
            !orb.hasSplit
          ) {
            orb.hasSplit = true;
            newlySpawnedOrbs.push({
              id: this.nextOrbRuntimeId++,
              def: orb.def,
              x: orb.x + 6,
              y: orb.y,
              vx: -orb.vx * 0.92 + 65,
              vy: -Math.abs(orb.vy) * 0.75,
              radius: Math.max(10, orb.radius - 2),
              stuckTimerSec: 0,
              hasSplit: true,
            });
          } else if (
            orb.def.specialEffect === 'chain_lightning' &&
            this.totalHitsThisDrop % 4 === 0
          ) {
            this.arcLightning(peg, Math.round(orb.def.effectValue), orb, events);
          }
        }
      }

      // Anti-stuck safeguard
      const speed = Math.hypot(orb.vx, orb.vy);
      if (speed < phys.stuckSpeedThresholdPxPerSec) {
        orb.stuckTimerSec += dt;
        if (orb.stuckTimerSec >= phys.stuckTimeLimitSec) {
          orb.stuckTimerSec = 0;
          const dir = rng.nextFloat() < 0.5 ? -1 : 1;
          orb.vx += dir * phys.unstuckImpulsePxPerSec;
          orb.vy -= phys.unstuckImpulsePxPerSec * 0.6;
        }
      } else {
        orb.stuckTimerSec = 0;
      }

      // Bottom Cauldron Bucket landing
      if (orb.y >= board.bottomBucketY) {
        if (orb.def.specialEffect === 'cauldron_echo' && !orb.hasSplit) {
          // Bounces back up from cauldron rim once!
          orb.hasSplit = true;
          orb.y = board.bottomBucketY - 4;
          orb.vy = -560;
          continue;
        }

        const bucketCount = board.bucketMultipliers.length;
        const boardW = board.rightBoundX - board.leftBoundX;
        const normalizedX = Math.max(0, Math.min(0.999, (orb.x - board.leftBoundX) / boardW));
        const bucketIndex = Math.floor(normalizedX * bucketCount);
        const multiplier = board.bucketMultipliers[bucketIndex];

        events.bucketLandings.push({ bucketIndex, multiplier, orb });
        this.activeOrbs.splice(i, 1);
      }
    }

    if (newlySpawnedOrbs.length > 0) {
      this.activeOrbs.push(...newlySpawnedOrbs);
    }
  }

  private triggerExplosion(
    cx: number,
    cy: number,
    radiusPx: number,
    orb: ActiveOrb,
    events: PhysicsStepEvents
  ): void {
    const affected: PegEntity[] = [];
    const rSq = radiusPx * radiusPx;
    for (const other of this.pegs) {
      if (!other.active) continue;
      const dx = other.x - cx;
      const dy = other.y - cy;
      if (dx * dx + dy * dy <= rSq) {
        other.active = false;
        other.popScale = 1.4;
        affected.push(other);
        events.pegHits.push({ peg: other, orb });
      }
    }
    events.bombExplosions.push({ x: cx, y: cy, affectedPegs: affected });
  }

  private arcLightning(
    originPeg: PegEntity,
    targetsCount: number,
    orb: ActiveOrb,
    events: PhysicsStepEvents
  ): void {
    const candidates = this.pegs
      .filter((p) => p.active && p.id !== originPeg.id)
      .sort(
        (a, b) =>
          Math.hypot(a.x - originPeg.x, a.y - originPeg.y) -
          Math.hypot(b.x - originPeg.x, b.y - originPeg.y)
      )
      .slice(0, targetsCount);

    for (const target of candidates) {
      target.active = false;
      target.popScale = 1.4;
      events.pegHits.push({ peg: target, orb });
      events.lightningArcs.push({ fromX: originPeg.x, fromY: originPeg.y, toPeg: target });
    }
  }
}
