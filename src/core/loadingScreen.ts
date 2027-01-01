/**
 * INITIAL LOADING SCREEN CONTROLLER
 * ---------------------------------
 * Bridges the zero-latency inline HTML loading screen in `index.html` with
 * PixiJS engine startup and runtime asset loading progress (EN / ไทย).
 */

import { getLanguage, type GameLanguage } from './i18n';

declare global {
  interface Window {
    __hexdropBootTimer?: number;
    __hexdropBootPct?: number;
  }
}

export type LoadingStage = 'engine' | 'manifest' | 'assets' | 'world' | 'ready';

const STAGE_COPY: Record<LoadingStage, { en: string; th: string }> = {
  engine: {
    en: 'Igniting arcane renderer...',
    th: 'กำลังปลุกเอนจินเวทมนตร์...',
  },
  manifest: {
    en: 'Reading grimoire manifest...',
    th: 'กำลังเปิดตำราวัตถุดิบเวท...',
  },
  assets: {
    en: 'Brewing sprites & relics',
    th: 'กำลังต้มภาพลูกแก้วและเครื่องราง',
  },
  world: {
    en: 'Forging cursed pegboard...',
    th: 'กำลังหลอมกระดานหมุดต้องสาป...',
  },
  ready: {
    en: 'Cauldron ready!',
    th: 'หม้อต้มพร้อมแล้ว!',
  },
};

class LoadingScreenController {
  private currentPct = 8;
  private dismissed = false;

  public attach(): void {
    if (typeof window === 'undefined') return;
    if (typeof window.__hexdropBootTimer === 'number') {
      window.clearInterval(window.__hexdropBootTimer);
      window.__hexdropBootTimer = undefined;
    }
    if (typeof window.__hexdropBootPct === 'number') {
      this.currentPct = Math.max(this.currentPct, window.__hexdropBootPct);
    }
    this.syncStaticLabels(getLanguage());
  }

  public syncStaticLabels(lang: GameLanguage): void {
    if (typeof document === 'undefined') return;
    const subtitle = document.getElementById('loading-subtitle');
    const slowHint = document.getElementById('loading-slow-hint');
    if (subtitle) {
      subtitle.textContent =
        lang === 'th' ? 'หม้อต้มต้องสาป โร้กไลต์' : 'Cursed Cauldron Roguelite';
    }
    if (slowHint) {
      slowHint.textContent =
        lang === 'th'
          ? 'เครือข่ายค่อนข้างช้า กำลังโหลดข้อมูลเกม กรุณารอสักครู่...'
          : 'Slow connection detected — still loading game assets, hang tight...';
    }
  }

  public updateStage(stage: LoadingStage, progress01: number, detailSuffix?: string): void {
    if (this.dismissed || typeof document === 'undefined') return;
    const lang = getLanguage();
    const targetPct = Math.max(this.currentPct, Math.min(100, Math.round(progress01 * 100)));
    this.currentPct = targetPct;

    const fillEl = document.getElementById('loading-bar-fill');
    const pctEl = document.getElementById('loading-percent');
    const statusEl = document.getElementById('loading-status');
    const trackEl = document.getElementById('loading-bar-track');

    if (fillEl) {
      fillEl.style.width = `${targetPct}%`;
    }
    if (trackEl) {
      trackEl.setAttribute('aria-valuenow', String(targetPct));
    }
    if (pctEl) {
      pctEl.textContent = `${targetPct}%`;
    }
    if (statusEl) {
      const base = STAGE_COPY[stage][lang];
      statusEl.textContent = detailSuffix ? `${base} (${detailSuffix})` : base;
    }
  }

  public dismiss(): void {
    if (this.dismissed || typeof document === 'undefined') return;
    this.updateStage('ready', 1);
    this.dismissed = true;

    const root = document.getElementById('loading-screen');
    if (!root) return;

    // Wait one animation frame so PixiJS renders its first frame behind the overlay
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        root.classList.add('is-hidden');
        window.setTimeout(() => {
          root.remove();
        }, 380);
      });
    });
  }

  public showError(errorMessage?: string): void {
    if (typeof document === 'undefined') return;
    const lang = getLanguage();
    const root = document.getElementById('loading-screen');
    const statusEl = document.getElementById('loading-status');
    const retryBtn = document.getElementById('loading-retry-btn');
    const slowHint = document.getElementById('loading-slow-hint');

    if (root) {
      root.classList.add('has-error');
    }
    if (slowHint) {
      slowHint.textContent =
        errorMessage ||
        (lang === 'th'
          ? 'การเชื่อมต่อขัดข้องระหว่างโหลดเกม กรุณาลองใหม่อีกครั้ง'
          : 'Network interrupted while loading. Please try again.');
      slowHint.classList.add('is-visible');
    }
    if (statusEl) {
      statusEl.textContent =
        lang === 'th' ? 'โหลดเกมไม่สำเร็จ' : 'Failed to load game';
    }
    if (retryBtn) {
      retryBtn.textContent = lang === 'th' ? 'ลองใหม่อีกครั้ง' : 'Tap to Retry';
      retryBtn.hidden = false;
    }
  }
}

export const loadingScreen = new LoadingScreenController();
