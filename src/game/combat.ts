/**
 * ROGUELITE RUN, REAL-TIME ENEMY PRESSURE & UPGRADE SYNERGY ENGINE
 * ----------------------------------------------------------------
 * Coordinates player HP, real-time enemy attack timers, orb deck rotation,
 * explicit relic/orb trigger telemetry, post-wave 1-of-3 drafting, and
 * bilingual Daily Seed share summaries.
 */

import {
  GAME_CONFIG,
  ORB_CATALOG,
  RELIC_CATALOG,
  WAVE_CATALOG,
  type OrbDefinition,
  type RelicDefinition,
  type WaveDefinition,
} from '../config/gameConfig';
import { getLanguage } from '../core/i18n';
import { logProgress } from '../core/logger';
import { SeededRng } from '../core/rng';

export type RunPhase = 'AIMING' | 'DROPPING' | 'DRAFT' | 'VICTORY' | 'DEFEAT';

export type DraftChoice =
  | { kind: 'orb'; orb: OrbDefinition }
  | { kind: 'relic'; relic: RelicDefinition };

export interface ItemTriggerEvent {
  sourceKind: 'orb' | 'relic';
  itemId: string;
  tintHex: number;
  statKind: 'charge' | 'mult' | 'heal' | 'bucket_mult';
  amount: number;
}

export interface DropScoreState {
  pegHits: number;
  critHits: number;
  rawCharge: number;
  multiplier: number;
  bucketMultiplier: number;
  upgradeBonusCharge: number;
  upgradeBonusMult: number;
  upgradeHealedHp: number;
}

export class RogueliteRun {
  public rng: SeededRng;
  public phase: RunPhase = 'AIMING';

  public playerHp: number = GAME_CONFIG.player.startingMaxHp;
  public playerMaxHp: number = GAME_CONFIG.player.startingMaxHp;

  public waveIndex = 0;
  public currentWave: WaveDefinition = WAVE_CATALOG[0];
  public enemyHp: number = WAVE_CATALOG[0].maxHp;
  public dropsUntilEnemyAttack: number = WAVE_CATALOG[0].attackIntervalDrops;

  // Real-time enemy attack cooldown state
  public enemyAttackTimerSec = 0;
  public enemyAttackIntervalSec = 6.5;

  public orbDeck: OrbDefinition[] = [];
  public orbCursor = 0;
  public relics: RelicDefinition[] = [];
  public draftOptions: DraftChoice[] = [];

  private pendingTriggers: ItemTriggerEvent[] = [];

  public currentDrop: DropScoreState = {
    pegHits: 0,
    critHits: 0,
    rawCharge: 0,
    multiplier: 1,
    bucketMultiplier: 1,
    upgradeBonusCharge: 0,
    upgradeBonusMult: 0,
    upgradeHealedHp: 0,
  };

  // Viral run statistics
  public totalDrops = 0;
  public bestDropDamage = 0;
  public highestCombo = 0;
  public waveBadges: string[] = [];

  constructor(seedLabel: string) {
    this.rng = new SeededRng(seedLabel);
    this.resetRun(seedLabel);
  }

  public resetRun(seedLabel: string): void {
    this.rng = new SeededRng(seedLabel);
    this.phase = 'AIMING';
    this.playerHp = GAME_CONFIG.player.startingMaxHp;
    this.playerMaxHp = GAME_CONFIG.player.startingMaxHp;

    this.orbDeck = GAME_CONFIG.player.startingOrbIds.map(
      (id) => ORB_CATALOG.find((o) => o.id === id) ?? ORB_CATALOG[0]
    );
    this.orbCursor = 0;
    this.relics = [];
    this.draftOptions = [];
    this.pendingTriggers = [];

    this.totalDrops = 0;
    this.bestDropDamage = 0;
    this.highestCombo = 0;
    this.waveBadges = [];

    this.startWave(0);
    logProgress('MILESTONE', `Started new run with seed ${seedLabel}`, {
      seed: seedLabel,
      startingOrbs: this.orbDeck.map((o) => o.id),
    });
  }

  public getWaveAttackIntervalSec(wave: WaveDefinition): number {
    if (wave.isBoss) return 4.6;
    return Math.max(4.8, 6.8 - (wave.waveNumber - 1) * 0.32);
  }

  public startWave(index: number): void {
    this.waveIndex = Math.min(index, WAVE_CATALOG.length - 1);
    this.currentWave = WAVE_CATALOG[this.waveIndex];
    this.enemyHp = this.currentWave.maxHp;
    this.dropsUntilEnemyAttack = this.currentWave.attackIntervalDrops;
    this.enemyAttackIntervalSec = this.getWaveAttackIntervalSec(this.currentWave);
    this.enemyAttackTimerSec = 0;
    this.phase = 'AIMING';
    this.resetDropCounter();
  }

  /**
   * Advances the real-time enemy attack gauge during active play.
   * Returns true when the gauge fills and the enemy launches an attack.
   */
  public stepRealtimeAttackTimer(dtSec: number): boolean {
    if (this.phase !== 'AIMING' && this.phase !== 'DROPPING') return false;
    if (this.enemyHp <= 0 || this.playerHp <= 0) return false;

    this.enemyAttackTimerSec += dtSec;
    if (this.enemyAttackTimerSec >= this.enemyAttackIntervalSec) {
      this.enemyAttackTimerSec -= this.enemyAttackIntervalSec;
      return true;
    }
    return false;
  }

  /** Applies real-time enemy projectile damage on impact with the player's HP bar */
  public applyRealtimeEnemyDamage(rawDamage: number): {
    actualDamage: number;
    playerDefeated: boolean;
  } {
    if (this.phase === 'VICTORY' || this.phase === 'DEFEAT' || this.phase === 'DRAFT') {
      return { actualDamage: 0, playerDefeated: false };
    }
    const before = this.playerHp;
    this.playerHp = Math.max(0, this.playerHp - rawDamage);
    const actualDamage = before - this.playerHp;

    if (this.playerHp <= 0) {
      this.waveBadges.push('💀');
      this.phase = 'DEFEAT';
      logProgress('MILESTONE', `Run ended on Wave ${this.currentWave.waveNumber}`, {
        seed: this.rng.seedLabel,
        bestDropDamage: this.bestDropDamage,
      });
      return { actualDamage, playerDefeated: true };
    }
    return { actualDamage, playerDefeated: false };
  }

  public getCritPegMultiplierTotal(): number {
    let bonus: number = GAME_CONFIG.board.critMultiplierBonus;
    for (const r of this.relics) {
      if (r.trigger === 'on_crit_peg' && r.statTarget === 'crit_multiplier') {
        bonus += r.amount;
      }
    }
    return bonus;
  }

  public consumeTriggerEvents(): ItemTriggerEvent[] {
    if (this.pendingTriggers.length === 0) return [];
    const copy = this.pendingTriggers.slice();
    this.pendingTriggers.length = 0;
    return copy;
  }

  public getCurrentOrb(): OrbDefinition {
    return this.orbDeck[this.orbCursor % this.orbDeck.length];
  }

  public getNextOrbPreview(): OrbDefinition {
    return this.orbDeck[(this.orbCursor + 1) % this.orbDeck.length];
  }

  public beginDrop(): OrbDefinition {
    const orb = this.getCurrentOrb();
    this.orbCursor = (this.orbCursor + 1) % this.orbDeck.length;
    this.totalDrops++;
    this.phase = 'DROPPING';
    this.resetDropCounter();
    return orb;
  }

  private resetDropCounter(): void {
    this.pendingTriggers.length = 0;
    this.currentDrop = {
      pegHits: 0,
      critHits: 0,
      rawCharge: 0,
      multiplier: 1,
      bucketMultiplier: 1,
      upgradeBonusCharge: 0,
      upgradeBonusMult: 0,
      upgradeHealedHp: 0,
    };
  }

  /** Applies orb + relic synergies whenever a peg is struck and records visual trigger events */
  public registerPegHit(orb: OrbDefinition, isCritPeg: boolean): { healedHp: number } {
    this.currentDrop.pegHits++;
    this.highestCombo = Math.max(this.highestCombo, this.currentDrop.pegHits);
    this.currentDrop.rawCharge += orb.baseDamagePerPeg;

    let healedHp = 0;
    if (
      orb.specialEffect === 'vampire_heal' &&
      this.currentDrop.pegHits % Math.max(1, Math.round(orb.effectValue)) === 0
    ) {
      const gained = this.healPlayer(1);
      healedHp += gained;
      this.currentDrop.upgradeHealedHp += 1;
      this.pendingTriggers.push({
        sourceKind: 'orb',
        itemId: orb.id,
        tintHex: orb.tintHex,
        statKind: 'heal',
        amount: 1,
      });
    }

    if (isCritPeg) {
      this.currentDrop.critHits++;
      this.currentDrop.multiplier += GAME_CONFIG.board.critMultiplierBonus;
      if (orb.specialEffect === 'crit_seeker') {
        this.currentDrop.multiplier += orb.effectValue;
        this.currentDrop.upgradeBonusMult += orb.effectValue;
        this.pendingTriggers.push({
          sourceKind: 'orb',
          itemId: orb.id,
          tintHex: orb.tintHex,
          statKind: 'mult',
          amount: orb.effectValue,
        });
      }
    }

    for (const relic of this.relics) {
      if (relic.trigger === 'on_peg_hit' && relic.everyNHits) {
        if (this.currentDrop.pegHits % relic.everyNHits === 0) {
          if (relic.statTarget === 'flat_damage') {
            this.currentDrop.rawCharge += relic.amount;
            this.currentDrop.upgradeBonusCharge += relic.amount;
            this.pendingTriggers.push({
              sourceKind: 'relic',
              itemId: relic.id,
              tintHex: relic.tintHex,
              statKind: 'charge',
              amount: relic.amount,
            });
          }
        }
      } else if (relic.trigger === 'on_crit_peg' && isCritPeg) {
        if (relic.statTarget === 'crit_multiplier') {
          this.currentDrop.multiplier += relic.amount;
          this.currentDrop.upgradeBonusMult += relic.amount;
          this.pendingTriggers.push({
            sourceKind: 'relic',
            itemId: relic.id,
            tintHex: relic.tintHex,
            statKind: 'mult',
            amount: relic.amount,
          });
          if (relic.id === 'sunburst_crown') {
            this.currentDrop.rawCharge += 8;
            this.currentDrop.upgradeBonusCharge += 8;
          }
        }
      }
    }

    return { healedHp };
  }

  public registerBucketLanding(orb: OrbDefinition, baseBucketMultiplier: number): number {
    let effectiveBucket = baseBucketMultiplier;
    if (orb.specialEffect === 'gold_magnet') {
      effectiveBucket += orb.effectValue;
      this.currentDrop.upgradeBonusMult += orb.effectValue;
      this.pendingTriggers.push({
        sourceKind: 'orb',
        itemId: orb.id,
        tintHex: orb.tintHex,
        statKind: 'bucket_mult',
        amount: orb.effectValue,
      });
    }
    this.currentDrop.bucketMultiplier = Math.max(
      this.currentDrop.bucketMultiplier,
      effectiveBucket
    );

    let healedHp = 0;
    for (const relic of this.relics) {
      if (relic.trigger === 'on_bucket_land') {
        if (relic.statTarget === 'heal_player' && baseBucketMultiplier >= 2) {
          const gained = this.healPlayer(relic.amount);
          healedHp += gained;
          this.currentDrop.upgradeHealedHp += relic.amount;
          this.pendingTriggers.push({
            sourceKind: 'relic',
            itemId: relic.id,
            tintHex: relic.tintHex,
            statKind: 'heal',
            amount: relic.amount,
          });
        } else if (relic.statTarget === 'flat_damage' && baseBucketMultiplier >= 3) {
          this.currentDrop.rawCharge += relic.amount;
          this.currentDrop.upgradeBonusCharge += relic.amount;
          this.pendingTriggers.push({
            sourceKind: 'relic',
            itemId: relic.id,
            tintHex: relic.tintHex,
            statKind: 'charge',
            amount: relic.amount,
          });
        }
      }
    }
    return healedHp;
  }

  public getPreviewDamage(): number {
    return Math.round(
      this.currentDrop.rawCharge *
        this.currentDrop.multiplier *
        this.currentDrop.bucketMultiplier
    );
  }

  /** Resolves end of drop: deals damage to enemy and checks wave clear (attacks are real-time) */
  public finishDrop(): {
    dealtDamage: number;
    enemyDefeated: boolean;
    enemyAttackDamage: number;
    nextPhase: RunPhase;
  } {
    const dealtDamage = this.getPreviewDamage();
    this.bestDropDamage = Math.max(this.bestDropDamage, dealtDamage);
    this.enemyHp = Math.max(0, this.enemyHp - dealtDamage);

    if (this.enemyHp <= 0) {
      this.enemyAttackTimerSec = 0;
      this.waveBadges.push(this.currentWave.isBoss ? '👑' : '🧪');
      logProgress('MILESTONE', `Cleared Wave ${this.currentWave.waveNumber}: ${this.currentWave.enemyName}`, {
        dealtDamage,
        bestDropDamage: this.bestDropDamage,
      });

      if (this.waveIndex >= WAVE_CATALOG.length - 1) {
        this.phase = 'VICTORY';
        logProgress('MILESTONE', 'Run Victory achieved!', {
          seed: this.rng.seedLabel,
          totalDrops: this.totalDrops,
          bestDropDamage: this.bestDropDamage,
        });
      } else {
        this.rollDraftOptions();
        this.phase = 'DRAFT';
      }
      return { dealtDamage, enemyDefeated: true, enemyAttackDamage: 0, nextPhase: this.phase };
    }

    if (this.phase !== 'DEFEAT') {
      this.phase = 'AIMING';
    }
    return { dealtDamage, enemyDefeated: false, enemyAttackDamage: 0, nextPhase: this.phase };
  }

  private rollDraftOptions(): void {
    const unownedRelics = RELIC_CATALOG.filter(
      (r) => !this.relics.some((owned) => owned.id === r.id)
    );
    const shuffledOrbs = this.rng.shuffle(ORB_CATALOG);
    const shuffledRelics = this.rng.shuffle(unownedRelics);

    const [firstOrb, secondOrb, thirdOrb] = shuffledOrbs;
    const [firstRelic] = shuffledRelics;

    const choices: DraftChoice[] = [];
    if (firstOrb) choices.push({ kind: 'orb', orb: firstOrb });
    if (secondOrb) choices.push({ kind: 'orb', orb: secondOrb });
    if (firstRelic) {
      choices.push({ kind: 'relic', relic: firstRelic });
    } else if (thirdOrb) {
      choices.push({ kind: 'orb', orb: thirdOrb });
    }

    this.draftOptions = choices.slice(0, GAME_CONFIG.player.draftChoicesCount);
  }

  public selectDraftChoice(index: number): void {
    const picked = this.draftOptions[index];
    if (!picked) return;

    if (picked.kind === 'orb') {
      this.orbDeck.push(picked.orb);
      logProgress('MILESTONE', `Drafted Orb: ${picked.orb.name}`, { orbId: picked.orb.id });
    } else {
      this.relics.push(picked.relic);
      logProgress('MILESTONE', `Drafted Relic: ${picked.relic.name}`, { relicId: picked.relic.id });
    }

    this.healPlayer(5);
    this.startWave(this.waveIndex + 1);
  }

  public healPlayer(amount: number): number {
    const before = this.playerHp;
    this.playerHp = Math.min(this.playerMaxHp, this.playerHp + amount);
    return this.playerHp - before;
  }

  /** Builds a Wordle/Balatro-style 1-click share string for Discord & X */
  public buildShareText(): string {
    const trail = this.waveBadges.join('') || '🧪';
    if (getLanguage() === 'th') {
      const statusTh =
        this.phase === 'VICTORY'
          ? 'พิชิตสำเร็จ 🏆'
          : `เวฟ ${this.currentWave.waveNumber}/${WAVE_CATALOG.length}`;
      return [
        `🔮 HexDrop (${this.rng.seedLabel}) — ${statusTh}`,
        `${trail}`,
        `💥 ดาเมจสูงสุด: ${this.bestDropDamage} | 🔗 คอมโบสูงสุด: ${this.highestCombo} หมุด`,
        `🧿 ลูกแก้ว: ${this.orbDeck.length} | 🏺 รีลิก: ${this.relics.length}`,
      ].join('\n');
    }
    const status =
      this.phase === 'VICTORY'
        ? 'VICTORY 🏆'
        : `Wave ${this.currentWave.waveNumber}/${WAVE_CATALOG.length}`;
    return [
      `🔮 HexDrop (${this.rng.seedLabel}) — ${status}`,
      `${trail}`,
      `💥 Best Drop: ${this.bestDropDamage} DMG | 🔗 Max Chain: ${this.highestCombo} pegs`,
      `🧿 Orbs: ${this.orbDeck.length} | 🏺 Relics: ${this.relics.length}`,
    ].join('\n');
  }
}
