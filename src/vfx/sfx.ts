/**
 * PROCEDURAL WEBAUDIO SYNTHESIZER
 * -------------------------------
 * Zero-asset-bloat sound effects with seamless first-pointer unlock.
 * Includes peg combo chimes, relic activation sparkles, and visceral
 * real-time enemy cast & player hurt impacts.
 */

import { GAME_CONFIG } from '../config/gameConfig';

class SoundController {
  private ctx: AudioContext | null = null;
  private muted = false;

  /** Must be called inside any user pointerdown / keydown handler */
  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public playPegHit(comboCount: number, isCrit: boolean): void {
    if (this.muted || !this.ctx) return;
    const steps = Math.min(comboCount, GAME_CONFIG.juice.maxPitchSteps);
    const freq =
      GAME_CONFIG.juice.baseChimeHz *
      Math.pow(2, (steps * GAME_CONFIG.juice.semitoneStepPerHit) / 12);

    this.playTone(freq, isCrit ? 'triangle' : 'sine', 0.11, isCrit ? 0.18 : 0.12);
    if (isCrit) {
      this.playTone(freq * 1.5, 'sine', 0.16, 0.12);
    }
  }

  public playRelicTrigger(): void {
    if (this.muted || !this.ctx) return;
    this.playTone(784, 'triangle', 0.09, 0.11);
    setTimeout(() => this.playTone(1046.5, 'sine', 0.13, 0.11), 45);
  }

  public playBombBlast(): void {
    if (this.muted || !this.ctx) return;
    this.playSweep(150, 42, 'sawtooth', 0.22, 0.18);
  }

  public playLaunch(): void {
    if (this.muted || !this.ctx) return;
    this.playSweep(220, 440, 'sine', 0.09, 0.1);
  }

  public playBucketLand(multiplier: number): void {
    if (this.muted || !this.ctx) return;
    const root = multiplier >= 2 ? 523.25 : 392.0;
    this.playTone(root, 'triangle', 0.16, 0.15);
    setTimeout(() => this.playTone(root * 1.25, 'triangle', 0.2, 0.14), 60);
    if (multiplier >= 3) {
      setTimeout(() => this.playTone(root * 1.5, 'triangle', 0.26, 0.16), 120);
    }
  }

  public playEnemyHit(): void {
    if (this.muted || !this.ctx) return;
    this.playSweep(190, 75, 'square', 0.14, 0.12);
  }

  public playEnemyCast(): void {
    if (this.muted || !this.ctx) return;
    this.playSweep(155, 310, 'sawtooth', 0.15, 0.11);
  }

  public playPlayerHurt(): void {
    if (this.muted || !this.ctx) return;
    this.playSweep(175, 44, 'sawtooth', 0.28, 0.22);
    this.playSweep(118, 36, 'square', 0.24, 0.16);
  }

  public playUiClick(): void {
    if (this.muted || !this.ctx) return;
    this.playTone(620, 'sine', 0.05, 0.08);
  }

  private playTone(
    freq: number,
    type: OscillatorType,
    durationSec: number,
    peakGain: number
  ): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(peakGain, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec);
  }

  private playSweep(
    startFreq: number,
    endFreq: number,
    type: OscillatorType,
    durationSec: number,
    peakGain: number
  ): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + durationSec);
    gain.gain.setValueAtTime(peakGain, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec);
  }
}

export const sfx = new SoundController();
