/**
 * GAME FEEL, REAL-TIME VFX, HOMING COMBAT BOLTS & READABLE COMBAT TEXT
 * --------------------------------------------------------------------
 * Manages trauma-based decaying screen shake, crit hit-stop, pooled additive
 * star-flare bursts, expanding shockwave rings, homing bucket-to-enemy spell
 * bolts, and pop-animated high-contrast floating combat numbers.
 */

import { Container, Sprite, Text, Texture } from 'pixi.js';
import { GAME_CONFIG } from '../config/gameConfig';
import { GAME_UI_FONT } from '../core/i18n';
import type { ProceduralTexturePack } from './proceduralTextures';

interface SparkParticle {
  spr: Sprite;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  baseScale: number;
}

interface ShockwaveEffect {
  spr: Sprite;
  life: number;
  maxLife: number;
  startSizePx: number;
  endSizePx: number;
}

interface CombatBolt {
  glowSpr: Sprite;
  coreSpr: Sprite;
  fromX: number;
  fromY: number;
  ctrlX: number;
  ctrlY: number;
  toX: number;
  toY: number;
  colorHex: number;
  delaySec: number;
  elapsedSec: number;
  durationSec: number;
  trailTimerSec: number;
  lightweightWisp: boolean;
  onImpact?: () => void;
}

interface FloatingLabel {
  txt: Text;
  vy: number;
  life: number;
  maxLife: number;
}

export class JuiceManager {
  private trauma = 0;
  private hitStopRemainingSec = 0;
  private textures: ProceduralTexturePack | null = null;

  private readonly activeSparks: SparkParticle[] = [];
  private readonly sparkPool: Sprite[] = [];

  private readonly activeShockwaves: ShockwaveEffect[] = [];
  private readonly shockwavePool: Sprite[] = [];

  private readonly activeBolts: CombatBolt[] = [];
  private readonly boltSpritePool: Sprite[] = [];

  private readonly labels: FloatingLabel[] = [];

  public readonly layer = new Container();
  private readonly vfxSubLayer = new Container();
  private readonly boltSubLayer = new Container();
  private readonly textSubLayer = new Container();

  public constructor() {
    this.layer.addChild(this.vfxSubLayer, this.boltSubLayer, this.textSubLayer);
  }

  public attachTextures(pack: ProceduralTexturePack): void {
    this.textures = pack;
  }

  public addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  public triggerHitStop(durationMs: number): void {
    this.hitStopRemainingSec = Math.max(this.hitStopRemainingSec, durationMs / 1000);
  }

  /** Returns true if simulation should freeze this frame for impact punch */
  public consumeHitStop(dtSec: number): boolean {
    if (this.hitStopRemainingSec > 0) {
      this.hitStopRemainingSec = Math.max(0, this.hitStopRemainingSec - dtSec);
      return true;
    }
    return false;
  }

  public hasActiveBolts(): boolean {
    return this.activeBolts.some((b) => !b.lightweightWisp);
  }

  public clearBolts(): void {
    for (const b of this.activeBolts) {
      b.glowSpr.visible = false;
      b.coreSpr.visible = false;
      this.boltSpritePool.push(b.glowSpr, b.coreSpr);
    }
    this.activeBolts.length = 0;
  }

  /**
   * Fires a visible homing spell projectile along a curved arc from a cauldron
   * bucket to the enemy portrait (or from the enemy back to the player's HP),
   * visually teaching the combat loop without text.
   */
  public spawnCombatBolt(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    colorHex: number,
    onImpact?: () => void,
    durationSec = 0.36,
    delaySec = 0,
    scaleMult = 1.15
  ): void {
    const glowTex = this.textures?.glowHalo ?? Texture.WHITE;
    const starTex = this.textures?.starSpark ?? Texture.WHITE;

    const acquire = (tex: Texture): Sprite => {
      let s = this.boltSpritePool.pop();
      if (!s) {
        s = new Sprite(tex);
        s.anchor.set(0.5);
        s.blendMode = 'add';
        this.boltSubLayer.addChild(s);
      }
      s.texture = tex;
      s.visible = delaySec <= 0;
      return s;
    };

    const glowSpr = acquire(glowTex);
    glowSpr.tint = colorHex;
    glowSpr.width = 84 * scaleMult;
    glowSpr.height = 84 * scaleMult;
    glowSpr.alpha = 0.92;
    glowSpr.position.set(fromX, fromY);

    const coreSpr = acquire(starTex);
    coreSpr.tint = 0xffffff;
    coreSpr.width = 42 * scaleMult;
    coreSpr.height = 26 * scaleMult;
    coreSpr.alpha = 1;
    coreSpr.position.set(fromX, fromY);

    const midX = (fromX + toX) * 0.5;
    const midY = (fromY + toY) * 0.5;
    const curveSide = (fromX < 270 ? -62 : 62) + (Math.random() - 0.5) * 34;

    this.activeBolts.push({
      glowSpr,
      coreSpr,
      fromX,
      fromY,
      ctrlX: midX + curveSide,
      ctrlY: midY - 28,
      toX,
      toY,
      colorHex,
      delaySec,
      elapsedSec: 0,
      durationSec,
      trailTimerSec: 0,
      lightweightWisp: false,
      onImpact,
    });
  }

  /**
   * Spawns a fast, lightweight energy siphon wisp from a struck peg toward the
   * Enemy HP preview / Spell Charge conduit so players visually see peg hits
   * charging their attack in real time.
   */
  public spawnChargeWisp(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    colorHex: number,
    onArrive?: () => void
  ): void {
    if (this.activeBolts.length >= 26) {
      onArrive?.();
      return;
    }
    const glowTex = this.textures?.glowHalo ?? Texture.WHITE;
    const starTex = this.textures?.starSpark ?? Texture.WHITE;

    const acquire = (tex: Texture): Sprite => {
      let s = this.boltSpritePool.pop();
      if (!s) {
        s = new Sprite(tex);
        s.anchor.set(0.5);
        s.blendMode = 'add';
        this.boltSubLayer.addChild(s);
      }
      s.texture = tex;
      s.visible = true;
      return s;
    };

    const glowSpr = acquire(glowTex);
    glowSpr.tint = colorHex;
    glowSpr.width = 34;
    glowSpr.height = 34;
    glowSpr.alpha = 0.72;
    glowSpr.position.set(fromX, fromY);

    const coreSpr = acquire(starTex);
    coreSpr.tint = 0xfffbeb;
    coreSpr.width = 18;
    coreSpr.height = 12;
    coreSpr.alpha = 0.92;
    coreSpr.position.set(fromX, fromY);

    const midX = (fromX + toX) * 0.5;
    const midY = (fromY + toY) * 0.5;

    this.activeBolts.push({
      glowSpr,
      coreSpr,
      fromX,
      fromY,
      ctrlX: midX + (fromX < toX ? -28 : 28),
      ctrlY: midY - 22,
      toX,
      toY,
      colorHex,
      delaySec: 0,
      elapsedSec: 0,
      durationSec: 0.23,
      trailTimerSec: 0,
      lightweightWisp: true,
      onImpact: onArrive,
    });
  }

  public spawnShockwave(
    x: number,
    y: number,
    colorHex: number,
    maxRadiusPx = 56,
    durationSec = 0.28
  ): void {
    const tex = this.textures?.shockwaveRing ?? Texture.WHITE;
    let spr = this.shockwavePool.pop();
    if (!spr) {
      spr = new Sprite(tex);
      spr.anchor.set(0.5);
      spr.blendMode = 'add';
      this.vfxSubLayer.addChild(spr);
    }
    spr.texture = tex;
    spr.tint = colorHex;
    spr.position.set(x, y);
    spr.width = 14;
    spr.height = 14;
    spr.alpha = 0.92;
    spr.visible = true;

    this.activeShockwaves.push({
      spr,
      life: durationSec,
      maxLife: durationSec,
      startSizePx: 14,
      endSizePx: maxRadiusPx * 2,
    });
  }

  public spawnBurst(x: number, y: number, colorHex: number, count = 8): void {
    const tex = this.textures?.starSpark ?? Texture.WHITE;
    for (let i = 0; i < count; i++) {
      if (this.activeSparks.length >= 95) break;

      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const speed = 85 + Math.random() * 175;
      const vx = Math.cos(angle) * speed;
      const vy = Math.sin(angle) * speed - 30;

      let spr = this.sparkPool.pop();
      if (!spr) {
        spr = new Sprite(tex);
        spr.anchor.set(0.5);
        spr.blendMode = 'add';
        this.vfxSubLayer.addChild(spr);
      }
      spr.texture = tex;
      spr.tint = colorHex;
      spr.position.set(x, y);
      const baseScale = 0.24 + Math.random() * 0.22;
      spr.scale.set(baseScale * 1.45, baseScale * 0.85);
      spr.rotation = Math.atan2(vy, vx);
      spr.alpha = 1;
      spr.visible = true;

      const maxLife = 0.34 + Math.random() * 0.2;
      this.activeSparks.push({
        spr,
        vx,
        vy,
        life: maxLife,
        maxLife,
        baseScale,
      });
    }
  }

  public spawnFloatingText(
    x: number,
    y: number,
    content: string,
    colorHex = 0xffffff,
    fontSize = 22
  ): void {
    const textRes = Math.max(2, Math.min(window.devicePixelRatio || 1, 3));
    const txt = new Text({
      text: content,
      resolution: textRes,
      style: {
        fontFamily: GAME_UI_FONT,
        fontSize,
        fontWeight: '900',
        padding: 6,
        letterSpacing: 0.3,
        fill: colorHex,
        stroke: { color: 0x070312, width: 5, join: 'round' },
        dropShadow: {
          color: 0x030108,
          alpha: 0.88,
          blur: 2,
          distance: 2,
          angle: Math.PI * 0.5,
        },
      },
    });
    txt.anchor.set(0.5);
    txt.position.set(x, y);
    txt.scale.set(1.36);
    this.textSubLayer.addChild(txt);
    this.labels.push({
      txt,
      vy: -68,
      life: 0.86,
      maxLife: 0.86,
    });
  }

  public update(dtSec: number, shakeTarget: Container): void {
    if (this.trauma > 0) {
      const shake = this.trauma * this.trauma * GAME_CONFIG.juice.maxShakeOffsetPx;
      shakeTarget.position.set(
        (Math.random() * 2 - 1) * shake,
        (Math.random() * 2 - 1) * shake
      );
      this.trauma = Math.max(0, this.trauma - dtSec * 3.1);
    } else {
      shakeTarget.position.set(0, 0);
    }

    // Update homing combat bolts
    for (let i = this.activeBolts.length - 1; i >= 0; i--) {
      const b = this.activeBolts[i];
      if (b.delaySec > 0) {
        b.delaySec -= dtSec;
        if (b.delaySec <= 0) {
          b.glowSpr.visible = true;
          b.coreSpr.visible = true;
        } else {
          continue;
        }
      }

      b.elapsedSec += dtSec;
      const rawT = Math.min(1, b.elapsedSec / b.durationSec);
      // Accelerating ease-in curve so bolt slams with weight on arrival
      const u = rawT * (0.35 + 0.65 * rawT);
      const inv = 1 - u;

      const x = inv * inv * b.fromX + 2 * inv * u * b.ctrlX + u * u * b.toX;
      const y = inv * inv * b.fromY + 2 * inv * u * b.ctrlY + u * u * b.toY;

      // Tangent angle along quadratic Bezier
      const tx = 2 * inv * (b.ctrlX - b.fromX) + 2 * u * (b.toX - b.ctrlX);
      const ty = 2 * inv * (b.ctrlY - b.fromY) + 2 * u * (b.toY - b.ctrlY);

      b.glowSpr.position.set(x, y);
      b.coreSpr.position.set(x, y);
      b.coreSpr.rotation = Math.atan2(ty, tx);

      if (!b.lightweightWisp) {
        b.trailTimerSec += dtSec;
        if (b.trailTimerSec >= 0.024) {
          b.trailTimerSec = 0;
          this.spawnBurst(x, y, b.colorHex, 2);
        }
      }

      if (rawT >= 1) {
        b.glowSpr.visible = false;
        b.coreSpr.visible = false;
        this.boltSpritePool.push(b.glowSpr, b.coreSpr);
        this.activeBolts.splice(i, 1);
        if (b.lightweightWisp) {
          this.spawnBurst(b.toX, b.toY, b.colorHex, 3);
        } else {
          this.spawnShockwave(b.toX, b.toY, b.colorHex, 76, 0.32);
          this.spawnBurst(b.toX, b.toY, b.colorHex, 16);
        }
        b.onImpact?.();
      }
    }

    for (let i = this.activeShockwaves.length - 1; i >= 0; i--) {
      const sw = this.activeShockwaves[i];
      sw.life -= dtSec;
      if (sw.life <= 0) {
        sw.spr.visible = false;
        this.shockwavePool.push(sw.spr);
        this.activeShockwaves.splice(i, 1);
        continue;
      }
      const t = 1 - sw.life / sw.maxLife;
      const eased = 1 - (1 - t) * (1 - t);
      const size = sw.startSizePx + (sw.endSizePx - sw.startSizePx) * eased;
      sw.spr.width = size;
      sw.spr.height = size;
      sw.spr.alpha = (1 - t) * 0.9;
    }

    for (let i = this.activeSparks.length - 1; i >= 0; i--) {
      const p = this.activeSparks[i];
      p.life -= dtSec;
      if (p.life <= 0) {
        p.spr.visible = false;
        this.sparkPool.push(p.spr);
        this.activeSparks.splice(i, 1);
        continue;
      }
      p.vy += 340 * dtSec;
      p.vx *= 1 - 1.2 * dtSec;
      p.spr.x += p.vx * dtSec;
      p.spr.y += p.vy * dtSec;
      p.spr.rotation = Math.atan2(p.vy, p.vx);
      const ratio = Math.max(0, p.life / p.maxLife);
      p.spr.alpha = ratio;
      p.spr.scale.set(p.baseScale * (0.7 + ratio * 0.85), p.baseScale * (0.45 + ratio * 0.45));
    }

    for (let i = this.labels.length - 1; i >= 0; i--) {
      const l = this.labels[i];
      l.life -= dtSec;
      if (l.life <= 0) {
        l.txt.destroy();
        this.labels.splice(i, 1);
        continue;
      }
      const elapsed = l.maxLife - l.life;
      const popScale = elapsed < 0.14 ? 1.36 - (elapsed / 0.14) * 0.36 : 1.0;
      l.txt.scale.set(popScale);
      l.vy *= 1 - 1.8 * dtSec;
      l.txt.y += l.vy * dtSec;
      l.txt.alpha = Math.min(1, (l.life / l.maxLife) * 2.2);
    }
  }
}
