/**
 * HEXDROP — MAIN APPLICATION & PIXIJS V8 RENDERER
 * -----------------------------------------------
 * Portrait-first 9:16 responsive stage (540x960 logical coordinates)
 * featuring thrilling REAL-TIME enemy attacks, visceral player damage flash &
 * HP bar animations, live Relic/Orb activation callouts, and explicit
 * Before -> After impact breakdowns on the Draft screen (EN / ไทย).
 */

import { Application, Container, Graphics, Sprite, Text, type TextStyleOptions } from 'pixi.js';
import {
  GAME_CONFIG,
  ORB_CATALOG,
  RELIC_CATALOG,
  type OrbDefinition,
  type RelicDefinition,
} from './config/gameConfig';
import { fetchPublicVisitorCount, trackGameEvent } from './core/analytics';
import { gameAssets } from './core/assets';
import { loadingScreen } from './core/loadingScreen';
import {
  GAME_UI_FONT,
  describeDraftImpact,
  getLanguage,
  localizeDraftSlotPill,
  localizeEnemyName,
  localizeOrb,
  localizeRelic,
  setLanguage,
  uiText,
  type GameLanguage,
} from './core/i18n';
import { logProgress } from './core/logger';
import { SeededRng, createRandomSeedString, getTodayDailySeedString } from './core/rng';
import { chooseAutoAimAngle, chooseAutoDraftIndex } from './game/autoPlayer';
import { RogueliteRun, type DraftChoice, type ItemTriggerEvent } from './game/combat';
import { PegboardSimulation } from './physics/board';
import { attachRarityFoilEffect, type FoilCardRig } from './vfx/foilShader';
import { JuiceManager } from './vfx/juice';
import { createProceduralTexturePack } from './vfx/proceduralTextures';
import { sfx } from './vfx/sfx';

const W = GAME_CONFIG.viewport.logicalWidth;
const H = GAME_CONFIG.viewport.logicalHeight;
const INTRO_STORAGE_KEY = 'hexdrop_seen_intro_v2';

function makeReadableText(
  text: string,
  style: TextStyleOptions,
  strokeWidth = 4
): Text {
  const textRes = Math.max(2, Math.min(window.devicePixelRatio || 1, 3));
  return new Text({
    text,
    resolution: textRes,
    style: {
      fontFamily: GAME_UI_FONT,
      padding: 7,
      stroke: { color: 0x070312, width: strokeWidth, join: 'round' },
      dropShadow: {
        color: 0x030109,
        alpha: 0.82,
        blur: 2,
        distance: 1.5,
        angle: Math.PI * 0.5,
      },
      ...style,
    },
  });
}

function clampTextWidth(txt: Text, maxWidthPx: number): void {
  txt.scale.set(1);
  if (txt.width > maxWidthPx && txt.width > 0) {
    const ratio = maxWidthPx / txt.width;
    txt.scale.set(ratio);
  }
}

interface PegVisualRig {
  root: Container;
  glow: Sprite;
  body: Sprite;
}

interface OrbVisualRig {
  root: Container;
  glow: Sprite;
  art: Sprite;
  glassShell: Sprite;
}

interface RelicDockSlot {
  relicId: string;
  root: Container;
  glow: Sprite;
  x: number;
  y: number;
}

interface AmbientBubble {
  spr: Sprite;
  vx: number;
  vy: number;
  phase: number;
  baseAlpha: number;
}

type BannerState =
  | { kind: 'firstGoal' }
  | { kind: 'aim' }
  | { kind: 'seed'; seed: string }
  | { kind: 'newRun' }
  | { kind: 'wave'; waveNum: number }
  | { kind: 'launched'; orbId: string; fallbackName: string; fallbackDesc: string }
  | { kind: 'inspectRelic'; relicId: string; fallbackName: string; fallbackDesc: string }
  | { kind: 'combo' };

async function bootstrap(): Promise<void> {
  setLanguage(getLanguage());
  loadingScreen.attach();
  loadingScreen.updateStage('engine', 0.2);
  logProgress('MILESTONE', 'Bootstrapping HexDrop PixiJS v8 application');

  const app = new Application();
  await app.init({
    width: W,
    height: H,
    preference: 'webgl',
    backgroundColor: GAME_CONFIG.viewport.backgroundColor,
    antialias: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true,
  });

  const mount = document.getElementById('app');
  if (mount) {
    mount.appendChild(app.canvas);
  }

  loadingScreen.updateStage('manifest', 0.25);
  await gameAssets.importAllAssets(({ loaded, total }) => {
    const ratio = total > 0 ? loaded / total : 1;
    loadingScreen.updateStage('assets', 0.25 + ratio * 0.67, `${loaded}/${total}`);
  });

  loadingScreen.updateStage('world', 0.96);
  const texPack = createProceduralTexturePack();

  const viewportRoot = new Container();
  const worldRoot = new Container();
  app.stage.addChild(viewportRoot);
  viewportRoot.addChild(worldRoot);

  const fitCanvasToWindow = (): void => {
    const winW = window.innerWidth;
    const winH = window.innerHeight;
    const scale = Math.min(winW / W, winH / H);
    const cssW = Math.floor(W * scale);
    const cssH = Math.floor(H * scale);
    app.canvas.style.width = `${cssW}px`;
    app.canvas.style.height = `${cssH}px`;
  };
  window.addEventListener('resize', fitCanvasToWindow);
  fitCanvasToWindow();

  let isDailyMode = true;
  let isMuted = false;
  let isLangSelectOpen = false;
  let isIntroOpen = false;
  let seenIntro = false;
  try {
    seenIntro = window.localStorage?.getItem(INTRO_STORAGE_KEY) === '1';
  } catch {
    seenIntro = false;
  }
  const isStartupModalOpen = (): boolean => isLangSelectOpen || isIntroOpen;
  let bannerState: BannerState = { kind: 'firstGoal' };
  let pendingPostDropModal: 'DRAFT' | 'VICTORY' | 'DEFEAT' | null = null;
  let postBoltDelaySec = 0;
  let lastBucketLandX = W * 0.5;
  let lastLaunchedOrbTint = 0x64d2ff;
  let announcedSplitThisDrop = false;

  // Real-time combat animation timers & smooth HP drain trackers
  let enemyLungeTimerSec = 0;
  let enemyHurtFlashSec = 0;
  let enemyPreviewPulseSec = 0;
  let playerHurtFlashSec = 0;
  let playerHealPulseSec = 0;
  let playerHpShakeSec = 0;
  let displayedPlayerHp: number = GAME_CONFIG.player.startingMaxHp;
  let displayedEnemyHp = 340;
  let visualEnemyHpHold: number | null = null;
  let visualPendingDmgHold = 0;
  const relicPopTimers = new Map<string, number>();

  const run = new RogueliteRun(getTodayDailySeedString());
  displayedPlayerHp = run.playerHp;
  displayedEnemyHp = run.enemyHp;
  const boardSim = new PegboardSimulation();
  const juice = new JuiceManager();
  juice.attachTextures(texPack);
  boardSim.generateBoard(run.rng);

  const bgLayer = new Container();
  const ambientLayer = new Container();
  const boardLayer = new Container();
  const lightningLayer = new Graphics();
  const hudLayer = new Container();
  const damageFlashLayer = new Graphics();
  damageFlashLayer.eventMode = 'none';
  const overlayLayer = new Container();
  const topBarControlsLayer = new Container();

  worldRoot.addChild(
    bgLayer,
    ambientLayer,
    boardLayer,
    lightningLayer,
    hudLayer,
    juice.layer,
    damageFlashLayer,
    overlayLayer,
    topBarControlsLayer
  );

  // Pre-build full-screen red damage vignette geometry (toggled via alpha)
  damageFlashLayer
    .rect(0, 0, W, H)
    .fill({ color: 0xdc2626, alpha: 0.24 })
    .rect(0, 0, W, 28)
    .fill({ color: 0xff1e42, alpha: 0.72 })
    .rect(0, H - 28, W, 28)
    .fill({ color: 0xff1e42, alpha: 0.72 })
    .rect(0, 28, 22, H - 56)
    .fill({ color: 0xff1e42, alpha: 0.72 })
    .rect(W - 22, 28, 22, H - 56)
    .fill({ color: 0xff1e42, alpha: 0.72 })
    .roundRect(8, 8, W - 16, H - 16, 20)
    .stroke({ color: 0xff4d6d, width: 6, alpha: 0.95 });
  damageFlashLayer.alpha = 0;
  damageFlashLayer.visible = false;

  // --- Ambient Rising Cauldron Bubbles / Arcane Embers ---
  const ambientBubbles: AmbientBubble[] = [];
  for (let i = 0; i < 18; i++) {
    const bSpr = new Sprite(texPack.cauldronBubble);
    bSpr.anchor.set(0.5);
    bSpr.blendMode = 'add';
    const size = 8 + Math.random() * 14;
    bSpr.width = size;
    bSpr.height = size;
    bSpr.tint = i % 3 === 0 ? 0xffcf54 : i % 2 === 0 ? 0xc266ff : 0x5ce1ff;
    bSpr.position.set(
      GAME_CONFIG.board.leftBoundX + 16 + Math.random() * (GAME_CONFIG.board.rightBoundX - GAME_CONFIG.board.leftBoundX - 32),
      GAME_CONFIG.board.topBoundY + Math.random() * (GAME_CONFIG.board.bottomBucketY - GAME_CONFIG.board.topBoundY)
    );
    const baseAlpha = 0.11 + Math.random() * 0.16;
    bSpr.alpha = baseAlpha;
    ambientLayer.addChild(bSpr);
    ambientBubbles.push({
      spr: bSpr,
      vx: (Math.random() - 0.5) * 10,
      vy: -(16 + Math.random() * 24),
      phase: Math.random() * Math.PI * 2,
      baseAlpha,
    });
  }

  // --- Textured Cauldron Chamber, Riveted Frame & Bubbling Buckets ---
  const drawCauldronBackdrop = (): void => {
    const oldBg = bgLayer.removeChildren();
    for (const child of oldBg) {
      child.destroy();
    }

    const bgTex = gameAssets.getTexture('cauldron_bg');
    if (bgTex) {
      const spr = new Sprite(bgTex);
      spr.width = W;
      spr.height = H;
      spr.alpha = 0.52;
      bgLayer.addChild(spr);
    }

    const vignette = new Graphics()
      .rect(0, 0, W, H)
      .fill({ color: 0x090414, alpha: 0.42 });
    bgLayer.addChild(vignette);

    const b = GAME_CONFIG.board;
    const frameX = b.leftBoundX - 14;
    const frameY = b.topBoundY - 54;
    const frameW = b.rightBoundX - b.leftBoundX + 28;
    const frameH = b.bottomBucketY - b.topBoundY + 94;

    const frame = new Graphics();
    frame
      .roundRect(frameX - 4, frameY - 4, frameW + 8, frameH + 8, 26)
      .fill({ color: 0x261742, alpha: 0.96 })
      .stroke({ color: 0xb98c46, width: 2.5 });

    frame
      .roundRect(frameX, frameY, frameW, frameH, 22)
      .fill({ color: 0x100821, alpha: 0.88 })
      .stroke({ color: 0x724bc4, width: 2.5 });

    frame
      .roundRect(frameX + 6, frameY + 6, frameW - 12, frameH - 12, 17)
      .stroke({ color: 0x3b246b, width: 1.2 });

    bgLayer.addChild(frame);

    const corners = [
      [frameX + 12, frameY + 12],
      [frameX + frameW - 12, frameY + 12],
      [frameX + 12, frameY + frameH - 12],
      [frameX + frameW - 12, frameY + frameH - 12],
    ];
    for (const [cx, cy] of corners) {
      const stud = new Sprite(texPack.bumperCap);
      stud.anchor.set(0.5);
      stud.width = 20;
      stud.height = 20;
      stud.position.set(cx, cy);
      bgLayer.addChild(stud);
    }

    const bucketCount = b.bucketMultipliers.length;
    const boardW = b.rightBoundX - b.leftBoundX;
    const slotW = boardW / bucketCount;

    for (let i = 0; i < bucketCount; i++) {
      const mult = b.bucketMultipliers[i];
      const sx = b.leftBoundX + i * slotW;
      const bucketColor =
        mult >= 3 ? 0xffbf36 : mult >= 2 ? 0xc259ff : mult >= 1.5 ? 0x45c4ff : 0x523b82;

      if (mult >= 1.5) {
        const vatGlow = new Sprite(texPack.glowHalo);
        vatGlow.anchor.set(0.5);
        vatGlow.blendMode = 'add';
        vatGlow.tint = bucketColor;
        vatGlow.alpha = mult >= 3 ? 0.48 : 0.3;
        vatGlow.width = slotW * 1.45;
        vatGlow.height = 68;
        vatGlow.position.set(sx + slotW * 0.5, b.bottomBucketY + 14);
        bgLayer.addChild(vatGlow);
      }

      const vatGfx = new Graphics()
        .roundRect(sx + 3, b.bottomBucketY - 6, slotW - 6, 42, 10)
        .fill({ color: 0x160c2e, alpha: 0.95 })
        .stroke({ color: bucketColor, width: mult >= 2 ? 2.6 : 1.8 })
        .roundRect(sx + 5, b.bottomBucketY + 8, slotW - 10, 26, 7)
        .fill({ color: bucketColor, alpha: mult >= 2 ? 0.45 : 0.28 })
        .roundRect(sx + 7, b.bottomBucketY + 7, slotW - 14, 4, 2)
        .fill({ color: 0xffffff, alpha: mult >= 2 ? 0.55 : 0.32 });
      bgLayer.addChild(vatGfx);

      const label = makeReadableText(
        `${mult}x`,
        {
          fontSize: mult >= 3 ? 21 : 19,
          fontWeight: '900',
          fill: mult >= 3 ? 0xfff394 : mult >= 2 ? 0xfbe8ff : mult >= 1.5 ? 0xdff6ff : 0xe8dff7,
        },
        4.5
      );
      label.anchor.set(0.5);
      label.position.set(sx + slotW * 0.5, b.bottomBucketY + 15);
      bgLayer.addChild(label);
    }

    for (let i = 0; i <= bucketCount; i++) {
      const postX = b.leftBoundX + i * slotW;
      const postPillar = new Graphics()
        .roundRect(postX - 3, b.bottomBucketY - 14, 6, 48, 3)
        .fill(0x523978)
        .stroke({ color: 0xd9b36c, width: 1.2 });
      bgLayer.addChild(postPillar);

      const cap = new Sprite(texPack.bumperCap);
      cap.anchor.set(0.5);
      cap.width = 18;
      cap.height = 18;
      cap.position.set(postX, b.bottomBucketY - 14);
      bgLayer.addChild(cap);
    }

    // Explicit Bottom Vat Attack Callout Strip so players see how landing triggers attacks
    const vatGuidePill = new Graphics()
      .roundRect(b.leftBoundX + 14, b.bottomBucketY - 37, boardW - 28, 20, 10)
      .fill({ color: 0x160a2e, alpha: 0.9 })
      .stroke({ color: 0xfbbf24, width: 1.3, alpha: 0.85 });
    bgLayer.addChild(vatGuidePill);

    const vatGuideTxt = makeReadableText(
      uiText.vatFireBanner(),
      { fontSize: 11.5, fontWeight: '900', fill: 0xffe885 },
      3.2
    );
    vatGuideTxt.anchor.set(0.5);
    vatGuideTxt.position.set(W / 2, b.bottomBucketY - 27);
    clampTextWidth(vatGuideTxt, boardW - 42);
    bgLayer.addChild(vatGuideTxt);
  };
  drawCauldronBackdrop();

  // --- Top Control Bar & Split Duel Combat Arena (🛡️ YOU Left vs 👹 ENEMY Right) ---
  const topControlsBg = new Graphics()
    .roundRect(14, 5, W - 28, 36, 11)
    .fill({ color: 0x150c2b, alpha: 0.94 })
    .stroke({ color: 0x5c3d99, width: 1.5 });
  hudLayer.addChild(topControlsBg);

  const playerFighterCardGfx = new Graphics();
  const enemyFighterCardGfx = new Graphics();
  const vsClashBadge = new Container();
  vsClashBadge.position.set(W / 2, 106);
  const vsClashGlow = new Sprite(texPack.glowHalo);
  vsClashGlow.anchor.set(0.5);
  vsClashGlow.blendMode = 'add';
  vsClashGlow.tint = 0xffd447;
  vsClashGlow.width = 56;
  vsClashGlow.height = 56;
  vsClashGlow.alpha = 0.35;
  const vsClashBg = new Graphics()
    .circle(0, 0, 16)
    .fill({ color: 0x1e1138, alpha: 0.98 })
    .stroke({ color: 0xffd447, width: 2 });
  const vsClashTxt = makeReadableText(
    '⚔️',
    { fontSize: 16, fontWeight: '900', fill: 0xfff7cc },
    3.5
  );
  vsClashTxt.anchor.set(0.5);
  vsClashBadge.addChild(vsClashGlow, vsClashBg, vsClashTxt);

  hudLayer.addChild(playerFighterCardGfx, enemyFighterCardGfx, vsClashBadge);

  const titleText = makeReadableText(
    '🔮 HEXDROP',
    { fontSize: 16.5, fontWeight: '900', fill: 0xfff5ff, letterSpacing: 0.2 },
    4
  );
  titleText.position.set(22, 11);
  topBarControlsLayer.addChild(titleText);

  // Seed Mode Button
  const seedBtn = new Container();
  seedBtn.position.set(136, 8);
  seedBtn.eventMode = 'static';
  seedBtn.cursor = 'pointer';
  const seedBtnBg = new Graphics()
    .roundRect(0, 0, 114, 30, 8)
    .fill(0x2f1d59)
    .stroke({ color: 0x9d75f0, width: 1.7 });
  const seedBtnTxt = makeReadableText(
    '',
    { fontSize: 12, fontWeight: '800', fill: 0xf7f0ff },
    3.4
  );
  seedBtnTxt.anchor.set(0.5);
  seedBtnTxt.position.set(57, 15);
  seedBtn.addChild(seedBtnBg, seedBtnTxt);
  topBarControlsLayer.addChild(seedBtn);

  // Live Auto-Play Balance Tester Toggle (`off` -> `1x` -> `4x`)
  const urlParams = new URLSearchParams(window.location.search);
  const initialAutoParam = urlParams.get('autoplay');
  let autoPlayMode: 'off' | '1x' | '4x' =
    initialAutoParam === '4x' || initialAutoParam === 'turbo'
      ? '4x'
      : initialAutoParam === '1' || initialAutoParam === '1x' || initialAutoParam === 'true'
        ? '1x'
        : 'off';
  const autoDecisionRng = new SeededRng(`AUTO-LIVE-${Date.now()}`);
  let autoAimTargetRad: number | null = null;
  let autoActionTimerSec = 0;

  const autoBtn = new Container();
  autoBtn.position.set(255, 8);
  autoBtn.eventMode = 'static';
  autoBtn.cursor = 'pointer';
  const autoBtnBg = new Graphics();
  const autoBtnTxt = makeReadableText(
    '',
    { fontSize: 12, fontWeight: '900', fill: 0xf7f0ff },
    3.4
  );
  autoBtnTxt.anchor.set(0.5);
  autoBtnTxt.position.set(36, 15);
  autoBtn.addChild(autoBtnBg, autoBtnTxt);
  topBarControlsLayer.addChild(autoBtn);

  const refreshAutoButton = (): void => {
    const isActive = autoPlayMode !== 'off';
    const isTurbo = autoPlayMode === '4x';
    autoBtnBg
      .clear()
      .roundRect(0, 0, 72, 30, 8)
      .fill(isTurbo ? 0x059669 : isActive ? 0x2563eb : 0x261748)
      .stroke({
        color: isTurbo ? 0x6ee7b7 : isActive ? 0x93c5fd : 0x7c58c9,
        width: isActive ? 2.2 : 1.5,
      });
    autoBtnTxt.style.fill = isActive ? 0xffffff : 0xdcccf7;
    autoBtnTxt.text = uiText.autoPlayLabel(autoPlayMode);
    clampTextWidth(autoBtnTxt, 64);
  };

  // Dual Language Selector: [ EN | ไทย ]
  const langSelector = new Container();
  langSelector.position.set(332, 8);

  const enBtn = new Container();
  enBtn.eventMode = 'static';
  enBtn.cursor = 'pointer';
  const enBtnBg = new Graphics();
  const enBtnTxt = makeReadableText(
    'EN',
    { fontSize: 12.5, fontWeight: '900', fill: 0xffffff },
    3.4
  );
  enBtnTxt.anchor.set(0.5);
  enBtnTxt.position.set(20, 15);
  enBtn.addChild(enBtnBg, enBtnTxt);

  const thBtn = new Container();
  thBtn.position.set(43, 0);
  thBtn.eventMode = 'static';
  thBtn.cursor = 'pointer';
  const thBtnBg = new Graphics();
  const thBtnTxt = makeReadableText(
    'ไทย',
    { fontSize: 13, fontWeight: '900', fill: 0xffffff },
    3.4
  );
  thBtnTxt.anchor.set(0.5);
  thBtnTxt.position.set(22, 15);
  thBtn.addChild(thBtnBg, thBtnTxt);

  langSelector.addChild(enBtn, thBtn);
  topBarControlsLayer.addChild(langSelector);

  const refreshLangButtons = (): void => {
    const isTh = getLanguage() === 'th';
    enBtnBg
      .clear()
      .roundRect(0, 0, 40, 30, 8)
      .fill(!isTh ? 0x7c3aed : 0x21143d)
      .stroke({ color: !isTh ? 0xffe066 : 0x5c3d99, width: !isTh ? 2.2 : 1.5 });
    enBtnTxt.style.fill = !isTh ? 0xfffbeb : 0xbba8de;

    thBtnBg
      .clear()
      .roundRect(0, 0, 44, 30, 8)
      .fill(isTh ? 0x7c3aed : 0x21143d)
      .stroke({ color: isTh ? 0xffe066 : 0x5c3d99, width: isTh ? 2.2 : 1.5 });
    thBtnTxt.style.fill = isTh ? 0xfffbeb : 0xbba8de;
  };

  // How-To-Play / Goal (?) Button
  const helpBtn = new Container();
  helpBtn.position.set(421, 8);
  helpBtn.eventMode = 'static';
  helpBtn.cursor = 'pointer';
  const helpBtnBg = new Graphics()
    .roundRect(0, 0, 34, 30, 8)
    .fill(0x3a2266)
    .stroke({ color: 0xffd447, width: 2 });
  const helpBtnTxt = makeReadableText(
    '?',
    { fontSize: 16.5, fontWeight: '900', fill: 0xffe885 },
    4
  );
  helpBtnTxt.anchor.set(0.5);
  helpBtnTxt.position.set(17, 15);
  helpBtn.addChild(helpBtnBg, helpBtnTxt);
  topBarControlsLayer.addChild(helpBtn);

  // Mute Button
  const muteBtn = new Container();
  muteBtn.position.set(460, 8);
  muteBtn.eventMode = 'static';
  muteBtn.cursor = 'pointer';
  const muteBtnBg = new Graphics()
    .roundRect(0, 0, 62, 30, 8)
    .fill(0x2f1d59)
    .stroke({ color: 0x9d75f0, width: 1.7 });
  const muteBtnTxt = makeReadableText(
    '',
    { fontSize: 12, fontWeight: '800', fill: 0xf7f0ff },
    3.4
  );
  muteBtnTxt.anchor.set(0.5);
  muteBtnTxt.position.set(31, 15);
  muteBtn.addChild(muteBtnBg, muteBtnTxt);
  topBarControlsLayer.addChild(muteBtn);

  muteBtn.on('pointerdown', (e) => {
    e.stopPropagation();
    sfx.unlock();
    isMuted = sfx.toggleMute();
    muteBtnTxt.text = uiText.sfxLabel(isMuted);
    clampTextWidth(muteBtnTxt, 56);
  });

  // --- LEFT DUEL CARD: 🛡️ YOUR HP (Emerald Friendly Theme) ---
  const playerBadgeTxt = makeReadableText(
    '',
    { fontSize: 12.5, fontWeight: '900', fill: 0xa7f3d0 },
    3.6
  );
  playerBadgeTxt.position.set(24, 50);
  hudLayer.addChild(playerBadgeTxt);

  const playerAvatarBasePos = { x: 46, y: 98 };
  const playerAvatar = new Container();
  playerAvatar.position.set(playerAvatarBasePos.x, playerAvatarBasePos.y);
  const playerAvatarGlow = new Sprite(texPack.glowHalo);
  playerAvatarGlow.anchor.set(0.5);
  playerAvatarGlow.blendMode = 'add';
  playerAvatarGlow.tint = 0x10b981;
  playerAvatarGlow.width = 72;
  playerAvatarGlow.height = 72;
  playerAvatarGlow.alpha = 0.44;
  const playerAvatarBg = new Graphics()
    .circle(0, 0, 23)
    .fill({ color: 0x072420, alpha: 0.96 })
    .stroke({ color: 0x34d399, width: 2.8 });
  const playerAvatarSpr = new Sprite();
  playerAvatarSpr.anchor.set(0.5);
  playerAvatarSpr.width = 34;
  playerAvatarSpr.height = 34;
  const playerAvatarShell = new Sprite(texPack.orbGlassShell);
  playerAvatarShell.anchor.set(0.5);
  playerAvatarShell.width = 38;
  playerAvatarShell.height = 38;
  playerAvatar.addChild(playerAvatarGlow, playerAvatarBg, playerAvatarSpr, playerAvatarShell);
  hudLayer.addChild(playerAvatar);

  // Visual Player HP Bar Rig (shakes & flashes crimson when hit!)
  const playerHpBasePos = { x: 76, y: 80 };
  const playerHpRig = new Container();
  playerHpRig.position.set(playerHpBasePos.x, playerHpBasePos.y);
  const playerHpBarGfx = new Graphics();
  const playerHpTxt = makeReadableText(
    '',
    { fontSize: 15, fontWeight: '900', fill: 0xffffff },
    4.2
  );
  playerHpTxt.anchor.set(0.5);
  playerHpTxt.position.set(84, 15);
  playerHpRig.addChild(playerHpBarGfx, playerHpTxt);
  hudLayer.addChild(playerHpRig);

  const activeOrbIconSpr = new Sprite();
  activeOrbIconSpr.anchor.set(0.5);
  activeOrbIconSpr.position.set(36, 146);
  hudLayer.addChild(activeOrbIconSpr);

  const activeOrbInfoTxt = makeReadableText(
    '',
    { fontSize: 12.5, fontWeight: '800', fill: 0xd1fae5 },
    3.4
  );
  activeOrbInfoTxt.anchor.set(0, 0.5);
  activeOrbInfoTxt.position.set(52, 146);
  hudLayer.addChild(activeOrbInfoTxt);

  // --- RIGHT DUEL CARD: 👹 ENEMY HP (Crimson Threat Theme + Live Gold Preview) ---
  const enemyBadgeTxt = makeReadableText(
    '',
    { fontSize: 12.5, fontWeight: '900', fill: 0xfecdd3 },
    3.6
  );
  enemyBadgeTxt.position.set(296, 50);
  hudLayer.addChild(enemyBadgeTxt);

  const waveTrackGfx = new Graphics();
  const waveBossSkullTxt = makeReadableText(
    '💀',
    { fontSize: 11.5, fontWeight: '900', fill: 0xffffff },
    2.8
  );
  waveBossSkullTxt.anchor.set(0.5);
  waveBossSkullTxt.position.set(514, 58);
  hudLayer.addChild(waveTrackGfx, waveBossSkullTxt);

  const enemyNameTxt = makeReadableText(
    '',
    { fontSize: 14, fontWeight: '900', fill: 0xffffff },
    3.8
  );
  enemyNameTxt.position.set(296, 70);
  hudLayer.addChild(enemyNameTxt);

  // Enemy Portrait Medallion on Right (lunges left when attacking; recoils when blasted!)
  const enemyPortraitBasePos = { x: 492, y: 98 };
  const enemyPortrait = new Container();
  enemyPortrait.position.set(enemyPortraitBasePos.x, enemyPortraitBasePos.y);
  const enemyPortraitGlow = new Sprite(texPack.glowHalo);
  enemyPortraitGlow.anchor.set(0.5);
  enemyPortraitGlow.blendMode = 'add';
  enemyPortraitGlow.width = 86;
  enemyPortraitGlow.height = 86;
  enemyPortraitGlow.alpha = 0.45;
  const enemyPortraitBg = new Graphics();
  const enemyPortraitMask = new Graphics().circle(0, 0, 25).fill(0xffffff);
  const enemyPortraitSprite = new Sprite();
  enemyPortraitSprite.anchor.set(0.5);
  enemyPortraitSprite.width = 52;
  enemyPortraitSprite.height = 52;
  enemyPortraitSprite.mask = enemyPortraitMask;
  const enemyPortraitRim = new Graphics();
  enemyPortrait.addChild(
    enemyPortraitGlow,
    enemyPortraitBg,
    enemyPortraitMask,
    enemyPortraitSprite,
    enemyPortraitRim
  );
  hudLayer.addChild(enemyPortrait);

  // Enemy HP Bar Rig (with smooth drain + live pulsing GOLD damage preview!)
  const enemyHpBasePos = { x: 296, y: 93 };
  const enemyHpRig = new Container();
  enemyHpRig.position.set(enemyHpBasePos.x, enemyHpBasePos.y);
  const enemyHpBarGfx = new Graphics();
  const enemyHpTxt = makeReadableText(
    '',
    { fontSize: 14.5, fontWeight: '900', fill: 0xffffff },
    4.2
  );
  enemyHpTxt.anchor.set(0.5);
  enemyHpTxt.position.set(80, 14);

  const enemyPreviewPill = new Container();
  enemyPreviewPill.position.set(160, -9);
  const enemyPreviewBg = new Graphics();
  const enemyPreviewTxt = makeReadableText(
    '',
    { fontSize: 11.5, fontWeight: '900', fill: 0xfffbeb },
    3.4
  );
  enemyPreviewTxt.anchor.set(1, 0.5);
  enemyPreviewPill.addChild(enemyPreviewBg, enemyPreviewTxt);
  enemyPreviewPill.visible = false;

  enemyHpRig.addChild(enemyHpBarGfx, enemyHpTxt, enemyPreviewPill);
  hudLayer.addChild(enemyHpRig);

  // Real-Time Enemy Attack Gauge Bar (explicitly points LEFT toward YOUR HP!)
  const enemyAttackGaugeContainer = new Container();
  enemyAttackGaugeContainer.position.set(296, 132);
  const enemyAttackBarGfx = new Graphics();
  const enemyIntentTxt = makeReadableText(
    '',
    { fontSize: 12, fontWeight: '900', fill: 0xffffff },
    3.5
  );
  enemyIntentTxt.anchor.set(0.5);
  enemyIntentTxt.position.set(111, 13);
  enemyAttackGaugeContainer.addChild(enemyAttackBarGfx, enemyIntentTxt);
  hudLayer.addChild(enemyAttackGaugeContainer);

  // High-contrast Spell Charge & Attack Instruction Conduit Strip (y = 172..198, above board frame)
  const comboBannerBg = new Graphics();
  hudLayer.addChild(comboBannerBg);

  const liveComboBanner = makeReadableText(
    '',
    {
      fontSize: 14.5,
      fontWeight: '900',
      fill: 0xffea80,
    },
    4
  );
  liveComboBanner.anchor.set(0.5);
  liveComboBanner.position.set(W / 2, 185);
  hudLayer.addChild(liveComboBanner);

  const setComboBannerText = (msg: string): void => {
    liveComboBanner.text = msg;
    clampTextWidth(liveComboBanner, W - 44);
    const isCharging = run.phase === 'DROPPING' && run.getPreviewDamage() > 0;
    const pillW = Math.min(W - 24, Math.max(360, liveComboBanner.width + 28));
    comboBannerBg
      .clear()
      .roundRect((W - pillW) * 0.5, 172, pillW, 26, 13)
      .fill({ color: isCharging ? 0x261207 : 0x140a29, alpha: 0.96 })
      .stroke({ color: isCharging ? 0xffd447 : 0x9b6dff, width: isCharging ? 2.2 : 1.7 });
  };

  // On-Board Tap-to-Shoot Coaching Pill (shown on early Wave 1 drops while aiming)
  const tapCoachContainer = new Container();
  tapCoachContainer.position.set(W / 2, 268);
  tapCoachContainer.eventMode = 'none';
  const tapCoachBg = new Graphics();
  const tapCoachTxt = makeReadableText(
    '',
    { fontSize: 13, fontWeight: '900', fill: 0xfff7cc },
    3.6
  );
  tapCoachTxt.anchor.set(0.5);
  tapCoachContainer.addChild(tapCoachBg, tapCoachTxt);
  hudLayer.addChild(tapCoachContainer);

  const refreshBannerFromState = (): void => {
    if (bannerState.kind === 'firstGoal') {
      setComboBannerText(uiText.firstDropGoalPrompt());
    } else if (bannerState.kind === 'aim') {
      setComboBannerText(uiText.aimPrompt());
    } else if (bannerState.kind === 'seed') {
      setComboBannerText(uiText.startedSeed(bannerState.seed));
    } else if (bannerState.kind === 'newRun') {
      setComboBannerText(uiText.newRunPrompt());
    } else if (bannerState.kind === 'wave') {
      setComboBannerText(uiText.waveAimPrompt(bannerState.waveNum));
    } else if (bannerState.kind === 'launched') {
      const locOrb = localizeOrb(bannerState.orbId, bannerState.fallbackName, bannerState.fallbackDesc);
      setComboBannerText(uiText.orbLaunched(locOrb.name, locOrb.roleTag));
    } else if (bannerState.kind === 'inspectRelic') {
      const locRel = localizeRelic(bannerState.relicId, bannerState.fallbackName, bannerState.fallbackDesc);
      setComboBannerText(uiText.relicInspectBanner(locRel.name, locRel.description));
    } else {
      const d = run.currentDrop;
      setComboBannerText(
        uiText.liveCombo(
          d.rawCharge,
          (d.multiplier * d.bucketMultiplier).toFixed(2),
          run.getPreviewDamage(),
          d.upgradeBonusCharge,
          d.upgradeBonusMult
        )
      );
    }
  };

  // Interactive Bottom Active Relics Dock (flashes whenever items trigger!)
  const relicBarBg = new Graphics()
    .roundRect(16, 888, W - 32, 64, 14)
    .fill({ color: 0x150b2b, alpha: 0.94 })
    .stroke({ color: 0x6d48b8, width: 1.9 });
  hudLayer.addChild(relicBarBg);

  const relicStripTxt = makeReadableText(
    '',
    { fontSize: 13.5, fontWeight: '800', fill: 0xf4ecff },
    3.8
  );
  relicStripTxt.anchor.set(0.5);
  relicStripTxt.position.set(W / 2, 902);
  hudLayer.addChild(relicStripTxt);

  // --- Dynamic Textured Board Layers ---
  const launcherContainer = new Container();
  const launcherGlow = new Sprite(texPack.glowHalo);
  launcherGlow.anchor.set(0.5);
  launcherGlow.blendMode = 'add';
  launcherGlow.width = 86;
  launcherGlow.height = 86;
  const launcherTurretSpr = new Sprite(texPack.launcherRing);
  launcherTurretSpr.anchor.set(0.5);
  launcherTurretSpr.width = 68;
  launcherTurretSpr.height = 68;
  const aimPreviewOrbSpr = new Sprite();
  aimPreviewOrbSpr.anchor.set(0.5);
  const aimPreviewGlassSpr = new Sprite(texPack.orbGlassShell);
  aimPreviewGlassSpr.anchor.set(0.5);
  launcherContainer.addChild(launcherGlow, launcherTurretSpr, aimPreviewOrbSpr, aimPreviewGlassSpr);

  const aimArcGfx = new Graphics();
  const aimMotesLayer = new Container();
  const aimMotePool: Sprite[] = [];

  const pegsLayer = new Container();
  const pegRigs: PegVisualRig[] = [];

  const orbTrailsGfx = new Graphics();
  const orbTrailHistory = new Map<number, Array<{ x: number; y: number }>>();

  const orbRigsLayer = new Container();
  const orbRigPool: OrbVisualRig[] = [];

  const relicIconsLayer = new Container();
  let relicDockSlots: RelicDockSlot[] = [];

  boardLayer.addChild(
    aimArcGfx,
    aimMotesLayer,
    pegsLayer,
    orbTrailsGfx,
    launcherContainer,
    orbRigsLayer
  );
  hudLayer.addChild(relicIconsLayer);

  let aimAngleRad = Math.PI * 0.5;
  let activeFoilRigs: FoilCardRig[] = [];
  let lightningTimerSec = 0;

  const clearOverlay = (): void => {
    isLangSelectOpen = false;
    isIntroOpen = false;
    for (const rig of activeFoilRigs) {
      rig.destroy();
    }
    activeFoilRigs = [];
    const removed = overlayLayer.removeChildren();
    for (const child of removed) {
      child.destroy({ children: true });
    }
  };

  const drawPlayerHpBar = (): void => {
    const maxHp = Math.max(1, run.playerMaxHp);
    const pRatio = Math.max(0, Math.min(1, run.playerHp / maxHp));
    const ghostRatio = Math.max(pRatio, Math.min(1, displayedPlayerHp / maxHp));
    const isFlashing = playerHpShakeSec > 0;
    const isHealing = playerHealPulseSec > 0;
    const barColor =
      isFlashing
        ? 0xff3b5c
        : isHealing
          ? 0x34f596
          : pRatio <= 0.3
            ? 0xf43f5e
            : pRatio <= 0.55
              ? 0xf59e0b
              : 0x10b981;

    playerFighterCardGfx
      .clear()
      .roundRect(14, 45, 240, 123, 15)
      .fill({ color: isFlashing ? 0x300a18 : 0x0b211f, alpha: 0.96 })
      .stroke({
        color: isFlashing ? 0xff5c7c : isHealing ? 0x6ee7b7 : 0x10b981,
        width: isFlashing || isHealing ? 2.8 : 2.3,
      })
      .roundRect(22, 49, 152, 20, 7)
      .fill({ color: 0x064e3b, alpha: 0.95 })
      .stroke({ color: 0x34d399, width: 1.2 })
      .roundRect(22, 130, 224, 31, 8)
      .fill({ color: 0x071717, alpha: 0.92 })
      .stroke({ color: 0x1f6f5c, width: 1.2 });

    playerHpBarGfx
      .clear()
      .roundRect(0, 0, 168, 30, 8)
      .fill(isFlashing ? 0x3b0819 : 0x061312)
      .stroke({ color: isFlashing ? 0xff6b8b : 0x34d399, width: isFlashing ? 2.6 : 1.9 });

    if (ghostRatio > pRatio + 0.005) {
      playerHpBarGfx
        .roundRect(3, 3, Math.max(8, 162 * ghostRatio), 24, 6)
        .fill({ color: 0xfda4af, alpha: 0.75 });
    }

    if (pRatio > 0) {
      const fillW = Math.max(8, 162 * pRatio);
      playerHpBarGfx
        .roundRect(3, 3, fillW, 24, 6)
        .fill(barColor)
        .roundRect(5, 5, Math.max(4, fillW - 4), 7, 3)
        .fill({ color: 0xffffff, alpha: 0.3 });
    }
    playerHpTxt.text = `❤️ ${run.playerHp} / ${run.playerMaxHp}`;
    clampTextWidth(playerHpTxt, 156);
  };

  const drawEnemyHpBar = (): void => {
    const w = run.currentWave;
    const maxHp = Math.max(1, w.maxHp);
    const effectiveHp = visualEnemyHpHold ?? run.enemyHp;
    const ratio = Math.max(0, Math.min(1, effectiveHp / maxHp));
    const ghostRatio = Math.max(ratio, Math.min(1, displayedEnemyHp / maxHp));
    const previewDmg =
      visualEnemyHpHold !== null
        ? Math.min(effectiveHp, visualPendingDmgHold)
        : run.phase === 'DROPPING'
          ? Math.min(effectiveHp, run.getPreviewDamage())
          : 0;
    const afterPreviewRatio = Math.max(0, Math.min(ratio, (effectiveHp - previewDmg) / maxHp));
    const isHitFlashing = enemyHurtFlashSec > 0;

    enemyFighterCardGfx
      .clear()
      .roundRect(286, 45, 240, 123, 15)
      .fill({ color: isHitFlashing ? 0x421024 : 0x260c19, alpha: 0.96 })
      .stroke({
        color: isHitFlashing ? 0xffe066 : w.isBoss ? 0xffd447 : 0xf43f5e,
        width: isHitFlashing ? 3 : 2.3,
      })
      .roundRect(294, 49, 138, 20, 7)
      .fill({ color: w.isBoss ? 0x581c87 : 0x691127, alpha: 0.95 })
      .stroke({ color: w.isBoss ? 0xfbbf24 : 0xfb7185, width: 1.2 });

    enemyHpBarGfx
      .clear()
      .roundRect(0, 0, 160, 28, 8)
      .fill(isHitFlashing ? 0x4a0e23 : 0x12050c)
      .stroke({
        color: previewDmg > 0 ? 0xffd447 : isHitFlashing ? 0xffffff : 0xfb7185,
        width: previewDmg > 0 || isHitFlashing ? 2.3 : 1.8,
      });

    if (ghostRatio > ratio + 0.005) {
      enemyHpBarGfx
        .roundRect(3, 3, Math.max(8, 154 * ghostRatio), 22, 6)
        .fill({ color: 0xfffbeb, alpha: 0.8 });
    }

    if (ratio > 0) {
      const fullBarW = Math.max(8, 154 * ratio);
      const solidW = previewDmg > 0 ? Math.max(0, 154 * afterPreviewRatio) : fullBarW;
      if (solidW > 2) {
        enemyHpBarGfx
          .roundRect(3, 3, solidW, 22, 6)
          .fill(isHitFlashing ? 0xff7592 : w.isBoss ? 0xd946ef : 0xf43f5e)
          .roundRect(5, 5, Math.max(4, solidW - 4), 6, 3)
          .fill({ color: 0xffffff, alpha: 0.28 });
      }
      // Live Pulsing Gold Pending-Damage Chunk inside Enemy HP Bar!
      if (previewDmg > 0) {
        const chunkX = 3 + solidW;
        const chunkW = Math.max(6, fullBarW - solidW);
        const pulseAlpha = 0.78 + 0.22 * Math.sin(performance.now() * 0.016);
        enemyHpBarGfx
          .roundRect(chunkX, 3, chunkW, 22, 5)
          .fill({ color: 0xfacc15, alpha: pulseAlpha })
          .stroke({ color: 0xffffff, width: 1.2, alpha: 0.9 });
      }
    }

    enemyHpTxt.text = `💀 ${effectiveHp} / ${w.maxHp}`;
    clampTextWidth(enemyHpTxt, 148);

    if (previewDmg > 0) {
      enemyPreviewPill.visible = true;
      enemyPreviewTxt.text = uiText.enemyPreviewTag(previewDmg);
      clampTextWidth(enemyPreviewTxt, 92);
      const pw = enemyPreviewTxt.width + 12;
      enemyPreviewTxt.position.set(-6, 0);
      enemyPreviewBg
        .clear()
        .roundRect(-pw, -10, pw, 20, 6)
        .fill({ color: 0x78350f, alpha: 0.96 })
        .stroke({ color: 0xfde047, width: 1.5 });
    } else {
      enemyPreviewPill.visible = false;
    }
  };

  const drawRealtimeEnemyAttackBar = (): void => {
    const w = run.currentWave;
    const progress = Math.min(1, run.enemyAttackTimerSec / Math.max(0.1, run.enemyAttackIntervalSec));
    const secLeft = Math.max(0, run.enemyAttackIntervalSec - run.enemyAttackTimerSec);
    const isUrgent = secLeft <= 1.4 && run.enemyHp > 0;

    const fillHex =
      isUrgent ? 0xef4444 : progress > 0.6 ? 0xf97316 : 0xeab308;

    enemyAttackBarGfx
      .clear()
      .roundRect(0, 0, 222, 26, 7)
      .fill(isUrgent ? 0x3b0816 : 0x160712)
      .stroke({ color: isUrgent ? 0xff6b8b : 0x9f1239, width: isUrgent ? 2.1 : 1.5 });

    if (progress > 0 && run.enemyHp > 0) {
      const fw = Math.max(8, 218 * progress);
      enemyAttackBarGfx
        .roundRect(2, 2, fw, 22, 5)
        .fill({ color: fillHex, alpha: 0.9 })
        .roundRect(Math.max(2, fw - 4), 2, 4, 22, 2)
        .fill({ color: 0xffffff, alpha: 0.85 });
    }

    enemyIntentTxt.style.fill = isUrgent ? 0xfff1f2 : 0xfff8dc;
    enemyIntentTxt.text = uiText.realtimeEnemyTimer(w.attackDamage, secLeft);
    clampTextWidth(enemyIntentTxt, 212);
  };

  const refreshHud = (): void => {
    refreshLangButtons();
    refreshAutoButton();
    seedBtnTxt.text = uiText.seedSwitch(isDailyMode, run.rng.seedLabel);
    clampTextWidth(seedBtnTxt, 104);

    muteBtnTxt.text = uiText.sfxLabel(isMuted);
    clampTextWidth(muteBtnTxt, 54);

    playerBadgeTxt.text = uiText.yourHpBadge();
    clampTextWidth(playerBadgeTxt, 142);

    const w = run.currentWave;
    enemyBadgeTxt.text = uiText.enemyHpBadge(w.waveNumber, 7, w.isBoss);
    clampTextWidth(enemyBadgeTxt, 130);

    const locEnemyName = localizeEnemyName(w.enemyId, w.enemyName);
    enemyNameTxt.text = locEnemyName;
    clampTextWidth(enemyNameTxt, 162);

    // Draw compact 7-Wave Boss Progress Track inside Enemy Card top-right
    waveTrackGfx.clear();
    const trackStartX = 439;
    const trackStep = 10.5;
    const trackY = 59;
    waveTrackGfx
      .moveTo(trackStartX, trackY)
      .lineTo(trackStartX + trackStep * 6, trackY)
      .stroke({ color: 0x581c3c, width: 2 });

    for (let step = 1; step <= 7; step++) {
      const nx = trackStartX + (step - 1) * trackStep;
      const isBossNode = step === 7;
      const r = isBossNode ? 5.6 : 3.8;
      if (step < w.waveNumber) {
        waveTrackGfx
          .circle(nx, trackY, r)
          .fill(0x34f596)
          .stroke({ color: 0xd4ffea, width: 1.2 });
      } else if (step === w.waveNumber) {
        waveTrackGfx
          .circle(nx, trackY, r + 1.5)
          .fill({ color: 0xffd447, alpha: 0.35 })
          .circle(nx, trackY, r)
          .fill(0xffd447)
          .stroke({ color: 0xffffff, width: 1.5 });
      } else {
        waveTrackGfx
          .circle(nx, trackY, r)
          .fill(0x1f0916)
          .stroke({ color: isBossNode ? 0xfbbf24 : 0x881337, width: 1.3 });
      }
    }

    drawRealtimeEnemyAttackBar();

    enemyPortraitBg.clear();
    enemyPortraitRim.clear();
    enemyPortraitGlow.tint = w.isBoss ? 0xffd447 : w.tintHex;

    const portraitAnim = gameAssets.getAnimation(w.enemyId);
    const portraitTex = portraitAnim?.frames[0] ?? gameAssets.getTexture(w.enemyId) ?? texPack.pegCrit;
    enemyPortraitSprite.visible = true;
    enemyPortraitSprite.texture = portraitTex;
    enemyPortraitSprite.width = 52;
    enemyPortraitSprite.height = 52;

    enemyPortraitBg.circle(0, 0, 26).fill({ color: 0x160610, alpha: 0.96 });
    enemyPortraitRim
      .circle(0, 0, 27)
      .stroke({ color: w.isBoss ? 0xffe055 : 0xf43f5e, width: 3 })
      .circle(0, 0, 30)
      .stroke({ color: 0xd9b36c, width: 1.2, alpha: 0.85 });

    drawEnemyHpBar();
    drawPlayerHpBar();

    const curOrb = run.getCurrentOrb();
    const nextOrb = run.getNextOrbPreview();
    const curOrbTex = gameAssets.getTexture(curOrb.id) ?? texPack.pegCrit;
    playerAvatarSpr.texture = gameAssets.getTexture('arcane_spark') ?? curOrbTex;
    activeOrbIconSpr.texture = curOrbTex;
    activeOrbIconSpr.width = 22;
    activeOrbIconSpr.height = 22;

    const locCur = localizeOrb(curOrb.id, curOrb.name, curOrb.description);
    const locNext = localizeOrb(nextOrb.id, nextOrb.name, nextOrb.description);
    activeOrbInfoTxt.text = uiText.orbQueue(locCur.shortName, locNext.shortName, run.orbDeck.length);
    clampTextWidth(activeOrbInfoTxt, 190);

    tapCoachTxt.text = uiText.tapBoardCoach();
    clampTextWidth(tapCoachTxt, 390);
    const coachW = tapCoachTxt.width + 26;
    tapCoachBg
      .clear()
      .roundRect(-coachW * 0.5, -13, coachW, 26, 13)
      .fill({ color: 0x170b30, alpha: 0.92 })
      .stroke({ color: 0xffe066, width: 1.8 });

    // Rebuild interactive Relic Dock slots
    relicDockSlots = [];
    for (const oldIcon of relicIconsLayer.removeChildren()) {
      oldIcon.destroy({ children: true });
    }
    if (run.relics.length === 0) {
      relicStripTxt.position.set(W / 2, 920);
      relicStripTxt.text = uiText.relicsNone();
      clampTextWidth(relicStripTxt, W - 52);
    } else {
      relicStripTxt.position.set(W / 2, 902);
      relicStripTxt.text = uiText.relicsHeader(run.relics.length);
      clampTextWidth(relicStripTxt, W - 52);

      const spacing = 42;
      const startX = W / 2 - ((run.relics.length - 1) * spacing) / 2;
      run.relics.forEach((rel, idx) => {
        const rx = startX + idx * spacing;
        const ry = 932;
        const slotRoot = new Container();
        slotRoot.position.set(rx, ry);
        slotRoot.eventMode = 'static';
        slotRoot.cursor = 'pointer';

        const glow = new Sprite(texPack.glowHalo);
        glow.anchor.set(0.5);
        glow.blendMode = 'add';
        glow.tint = rel.tintHex;
        glow.width = 58;
        glow.height = 58;
        glow.alpha = 0.25;

        const badgeRim = new Graphics()
          .circle(0, 0, 16)
          .fill({ color: 0x251447, alpha: 0.96 })
          .stroke({ color: rel.tintHex, width: 2.2 });

        const rTex = gameAssets.getTexture(rel.id) ?? texPack.bumperCap;
        const rSpr = new Sprite(rTex);
        rSpr.anchor.set(0.5);
        rSpr.width = 26;
        rSpr.height = 26;

        slotRoot.addChild(glow, badgeRim, rSpr);
        slotRoot.on('pointerdown', (e) => {
          e.stopPropagation();
          sfx.unlock();
          sfx.playRelicTrigger();
          relicPopTimers.set(rel.id, 0.35);
          const locR = localizeRelic(rel.id, rel.name, rel.description);
          bannerState = {
            kind: 'inspectRelic',
            relicId: rel.id,
            fallbackName: rel.name,
            fallbackDesc: rel.description,
          };
          refreshBannerFromState();
          juice.spawnFloatingText(rx, ry - 28, `🏺 ${locR.name}`, rel.tintHex, 18);
        });

        relicIconsLayer.addChild(slotRoot);
        relicDockSlots.push({ relicId: rel.id, root: slotRoot, glow, x: rx, y: ry });
      });
    }
  };

  /** Visually celebrates every Relic or Special Orb power activation mid-drop */
  const emitUpgradeTriggerVisuals = (
    events: ItemTriggerEvent[],
    originX: number,
    originY: number
  ): void => {
    if (events.length === 0) return;
    sfx.playRelicTrigger();

    events.forEach((ev, idx) => {
      let shortName = ev.itemId;
      if (ev.sourceKind === 'orb') {
        const def = ORB_CATALOG.find((o) => o.id === ev.itemId);
        shortName = localizeOrb(ev.itemId, def?.name ?? ev.itemId, '').shortName;
      } else {
        const def = RELIC_CATALOG.find((r) => r.id === ev.itemId);
        shortName = localizeRelic(ev.itemId, def?.name ?? ev.itemId, '').shortName;
        relicPopTimers.set(ev.itemId, 0.38);
        const dockSlot = relicDockSlots.find((s) => s.relicId === ev.itemId);
        if (dockSlot) {
          juice.spawnShockwave(dockSlot.x, dockSlot.y, ev.tintHex, 38, 0.26);
          juice.spawnBurst(dockSlot.x, dockSlot.y, ev.tintHex, 7);
        }
      }

      const label = uiText.itemTriggerPopup(shortName, ev.statKind, ev.amount);
      juice.spawnFloatingText(
        Math.max(76, Math.min(W - 76, originX)),
        originY - 26 - idx * 24,
        label,
        ev.statKind === 'heal' ? 0x6bffb8 : ev.tintHex,
        19.5
      );
    });
  };

  // --- Startup Screen: Choose Language (ENGLISH / ภาษาไทย) ---
  const showLanguageSelectOverlay = (defaultShowGuide = false): void => {
    clearOverlay();
    isLangSelectOpen = true;
    let showGuideNext = defaultShowGuide;

    const shade = new Graphics().rect(0, 0, W, H).fill({ color: 0x06020f, alpha: 0.92 });
    shade.eventMode = 'static';
    overlayLayer.addChild(shade);

    const panelX = 28;
    const panelY = 196;
    const panelW = W - 56;
    const panelH = 552;

    const panel = new Graphics()
      .roundRect(panelX, panelY, panelW, panelH, 24)
      .fill(0x1b1136)
      .stroke({ color: 0xffd447, width: 3.4 })
      .roundRect(panelX + 7, panelY + 7, panelW - 14, panelH - 14, 18)
      .stroke({ color: 0x8b5cf6, width: 1.5, alpha: 0.7 });
    overlayLayer.addChild(panel);

    // Glowing Arcane Emblem
    const emblemGlow = new Sprite(texPack.glowHalo);
    emblemGlow.anchor.set(0.5);
    emblemGlow.position.set(W / 2, panelY + 54);
    emblemGlow.width = 118;
    emblemGlow.height = 118;
    emblemGlow.tint = 0xffd447;
    emblemGlow.alpha = 0.55;
    emblemGlow.blendMode = 'add';

    const emblemSpr = new Sprite(gameAssets.getTexture('arcane_spark') ?? texPack.pegCrit);
    emblemSpr.anchor.set(0.5);
    emblemSpr.position.set(W / 2, panelY + 54);
    emblemSpr.width = 56;
    emblemSpr.height = 56;

    const emblemGlass = new Sprite(texPack.orbGlassShell);
    emblemGlass.anchor.set(0.5);
    emblemGlass.position.set(W / 2, panelY + 54);
    emblemGlass.width = 60;
    emblemGlass.height = 60;
    emblemGlass.alpha = 0.72;
    overlayLayer.addChild(emblemGlow, emblemSpr, emblemGlass);

    const logoTxt = makeReadableText(
      '🔮 HEXDROP',
      { fontSize: 31, fontWeight: '900', fill: 0xffea80, letterSpacing: 1.2 },
      5.5
    );
    logoTxt.anchor.set(0.5);
    logoTxt.position.set(W / 2, panelY + 112);

    const promptTxt = makeReadableText(
      '🌐 CHOOSE LANGUAGE • เลือกภาษาเพื่อเริ่มเกม',
      { fontSize: 15.5, fontWeight: '900', fill: 0xf4edff },
      3.8
    );
    promptTxt.anchor.set(0.5);
    promptTxt.position.set(W / 2, panelY + 150);
    clampTextWidth(promptTxt, panelW - 36);
    overlayLayer.addChild(logoTxt, promptTxt);

    // Optional live visitor badge (shown when enabled in GoatCounter settings + gameConfig)
    void fetchPublicVisitorCount().then((countStr) => {
      if (!countStr || !isLangSelectOpen) return;
      const visitorTxt = makeReadableText(
        `👁️ ${countStr}`,
        { fontSize: 12.5, fontWeight: '800', fill: 0xc4b5fd },
        3.2
      );
      visitorTxt.anchor.set(1, 0);
      visitorTxt.position.set(panelX + panelW - 18, panelY + 16);
      overlayLayer.addChild(visitorTxt);
    });

    const selectAndStart = (chosenLang: GameLanguage): void => {
      sfx.unlock();
      sfx.playUiClick();
      trackGameEvent(
        `start-${chosenLang}`,
        `Start Game (${chosenLang.toUpperCase()})`,
        autoPlayMode !== 'off'
      );
      setLanguage(chosenLang);
      drawCauldronBackdrop();
      refreshHud();
      refreshBannerFromState();

      if (showGuideNext) {
        showIntroOverlay();
      } else {
        clearOverlay();
        juice.spawnShockwave(boardSim.launchOriginX, boardSim.launchOriginY, 0xffe066, 72, 0.32);
      }
    };

    const langChoices: Array<{
      lang: GameLanguage;
      flag: string;
      title: string;
      sub: string;
      cta: string;
      bgFill: number;
      borderIdle: number;
      ctaFill: number;
      ctaBorder: number;
    }> = [
      {
        lang: 'en',
        flag: '🇬🇧',
        title: 'ENGLISH',
        sub: 'Defend 🛡️ YOUR HP • Bounce Pegs to Blast 👹 ENEMY HP!',
        cta: 'PLAY ▸',
        bgFill: 0x101d3b,
        borderIdle: 0x38bdf8,
        ctaFill: 0x15803d,
        ctaBorder: 0x86efac,
      },
      {
        lang: 'th',
        flag: '🇹🇭',
        title: 'ภาษาไทย (THAI)',
        sub: 'ปกป้อง 🛡️ เลือดคุณ • ยิงชนหมุดถล่ม 👹 เลือดศัตรู!',
        cta: 'เริ่มเกม ▸',
        bgFill: 0x22123e,
        borderIdle: 0xc084fc,
        ctaFill: 0xb45309,
        ctaBorder: 0xfde68a,
      },
    ];

    langChoices.forEach((opt, idx) => {
      const cardW = panelW - 44;
      const cardH = 116;
      const cx = panelX + 22;
      const cy = panelY + 182 + idx * 132;
      const isCurrent = getLanguage() === opt.lang;

      const card = new Container();
      card.position.set(cx, cy);
      card.eventMode = 'static';
      card.cursor = 'pointer';

      const cardBg = new Graphics();
      const drawCardBg = (hovered: boolean): void => {
        cardBg
          .clear()
          .roundRect(0, 0, cardW, cardH, 16)
          .fill(hovered ? 0x2d1b54 : opt.bgFill)
          .stroke({
            color: hovered || isCurrent ? 0xffdf4d : opt.borderIdle,
            width: hovered || isCurrent ? 3.2 : 2.2,
          });
      };
      drawCardBg(false);
      card.addChild(cardBg);

      const flagCircle = new Graphics()
        .circle(42, cardH / 2, 27)
        .fill({ color: 0x090418, alpha: 0.85 })
        .stroke({ color: isCurrent ? 0xffdf4d : opt.borderIdle, width: 2 });
      const flagTxt = makeReadableText(opt.flag, { fontSize: 28 }, 2);
      flagTxt.anchor.set(0.5);
      flagTxt.position.set(42, cardH / 2);
      card.addChild(flagCircle, flagTxt);

      const titleTxt = makeReadableText(
        opt.title,
        { fontSize: 22, fontWeight: '900', fill: 0xffffff },
        4.2
      );
      titleTxt.position.set(80, 22);
      clampTextWidth(titleTxt, cardW - 208);

      const subTxt = makeReadableText(
        opt.sub,
        { fontSize: 13, fontWeight: '800', fill: 0xe6dcff },
        3.4
      );
      subTxt.position.set(80, 62);
      clampTextWidth(subTxt, cardW - 96);

      const ctaW = 108;
      const ctaH = 40;
      const ctaPill = new Graphics()
        .roundRect(cardW - ctaW - 14, 16, ctaW, ctaH, 12)
        .fill(opt.ctaFill)
        .stroke({ color: opt.ctaBorder, width: 2 });
      const ctaTxt = makeReadableText(
        opt.cta,
        { fontSize: 15.5, fontWeight: '900', fill: 0xffffff },
        3.6
      );
      ctaTxt.anchor.set(0.5);
      ctaTxt.position.set(cardW - ctaW / 2 - 14, 16 + ctaH / 2);
      clampTextWidth(ctaTxt, ctaW - 14);

      card.addChild(titleTxt, subTxt, ctaPill, ctaTxt);

      card.on('pointerover', () => drawCardBg(true));
      card.on('pointerout', () => drawCardBg(false));
      card.on('pointerdown', (e) => {
        e.stopPropagation();
        selectAndStart(opt.lang);
      });

      overlayLayer.addChild(card);
    });

    // Optional "Show How-to-Play Guide" toggle pill at bottom
    const guideW = panelW - 44;
    const guideH = 48;
    const guideBtn = new Container();
    guideBtn.position.set(panelX + 22, panelY + 462);
    guideBtn.eventMode = 'static';
    guideBtn.cursor = 'pointer';

    const guideBg = new Graphics();
    const guideTxt = makeReadableText(
      '',
      { fontSize: 13.5, fontWeight: '800', fill: 0xefe8ff },
      3.4
    );
    guideTxt.anchor.set(0.5);
    guideTxt.position.set(guideW / 2, guideH / 2);

    const redrawGuideToggle = (): void => {
      guideBg
        .clear()
        .roundRect(0, 0, guideW, guideH, 12)
        .fill(showGuideNext ? 0x261649 : 0x120a26)
        .stroke({ color: showGuideNext ? 0xffe066 : 0x5b3d99, width: 1.8 });
      guideTxt.text = showGuideNext
        ? '✅ 📖 Show How-to-Play Guide • แสดงวิธีเล่นก่อนเริ่ม'
        : '⬜ 📖 Show How-to-Play Guide • แสดงวิธีเล่นก่อนเริ่ม';
      clampTextWidth(guideTxt, guideW - 24);
    };
    redrawGuideToggle();
    guideBtn.addChild(guideBg, guideTxt);
    guideBtn.on('pointerdown', (e) => {
      e.stopPropagation();
      sfx.unlock();
      sfx.playUiClick();
      showGuideNext = !showGuideNext;
      redrawGuideToggle();
    });

    overlayLayer.addChild(guideBtn);
  };

  // --- 1-Screen Quick-Start Goal & Peg Legend Card (EN / ไทย) ---
  const showIntroOverlay = (): void => {
    clearOverlay();
    isIntroOpen = true;

    const shade = new Graphics().rect(0, 0, W, H).fill({ color: 0x06020f, alpha: 0.9 });
    shade.eventMode = 'static';
    overlayLayer.addChild(shade);

    const panelX = 24;
    const panelY = 178;
    const panelW = W - 48;
    const panelH = 668;

    const panel = new Graphics()
      .roundRect(panelX, panelY, panelW, panelH, 22)
      .fill(0x1b1136)
      .stroke({ color: 0xffd447, width: 3.2 })
      .roundRect(panelX + 7, panelY + 7, panelW - 14, panelH - 14, 17)
      .stroke({ color: 0x8b5cf6, width: 1.4, alpha: 0.65 });
    overlayLayer.addChild(panel);

    const title = makeReadableText(
      uiText.introTitle(),
      { fontSize: 23, fontWeight: '900', fill: 0xffea80 },
      5
    );
    title.anchor.set(0.5);
    title.position.set(W / 2, panelY + 38);
    clampTextWidth(title, panelW - 36);

    const sub = makeReadableText(
      uiText.introSub(),
      {
        fontSize: 15,
        fontWeight: '800',
        fill: 0xf4edff,
        align: 'center',
        wordWrap: true,
        wordWrapWidth: panelW - 44,
        lineHeight: 22,
      },
      3.8
    );
    sub.anchor.set(0.5);
    sub.position.set(W / 2, panelY + 80);
    overlayLayer.addChild(title, sub);

    const steps = [
      {
        iconTex: gameAssets.getTexture('arcane_spark') ?? texPack.pegCrit,
        isOrb: true,
        accent: 0x64d2ff,
        heading: uiText.introStep1Title(),
        desc: uiText.introStep1Desc(),
      },
      {
        iconTex: gameAssets.getTexture('arch_witch_malvora') ?? texPack.pegBomb,
        isOrb: false,
        accent: 0xff5c7c,
        heading: uiText.introStep2Title(),
        desc: uiText.introStep2Desc(),
      },
      {
        iconTex: gameAssets.getTexture('sunburst_crown') ?? texPack.pegCrit,
        isOrb: false,
        accent: 0xffcf40,
        heading: uiText.introStep3Title(),
        desc: uiText.introStep3Desc(),
      },
    ];

    steps.forEach((st, idx) => {
      const cardW = panelW - 36;
      const cardH = 114;
      const cx = panelX + 18;
      const cy = panelY + 120 + idx * 124;

      const row = new Container();
      row.position.set(cx, cy);

      const bg = new Graphics()
        .roundRect(0, 0, cardW, cardH, 14)
        .fill({ color: 0x110924, alpha: 0.94 })
        .stroke({ color: st.accent, width: 2 });
      row.addChild(bg);

      const glow = new Sprite(texPack.glowHalo);
      glow.anchor.set(0.5);
      glow.blendMode = 'add';
      glow.tint = st.accent;
      glow.width = 76;
      glow.height = 76;
      glow.alpha = 0.42;
      glow.position.set(46, cardH / 2);
      row.addChild(glow);

      const spr = new Sprite(st.iconTex);
      spr.anchor.set(0.5);
      spr.width = 52;
      spr.height = 52;
      spr.position.set(46, cardH / 2);
      row.addChild(spr);

      if (st.isOrb) {
        const shell = new Sprite(texPack.orbGlassShell);
        shell.anchor.set(0.5);
        shell.width = 56;
        shell.height = 56;
        shell.position.set(46, cardH / 2);
        row.addChild(shell);
      }

      const hTxt = makeReadableText(
        st.heading,
        { fontSize: 17.5, fontWeight: '900', fill: st.accent },
        4
      );
      hTxt.position.set(88, 12);
      clampTextWidth(hTxt, cardW - 102);

      const dTxt = makeReadableText(
        st.desc,
        {
          fontSize: 14.5,
          fontWeight: '700',
          fill: 0xf5effc,
          lineHeight: 20,
          wordWrap: true,
          wordWrapWidth: cardW - 102,
        },
        3.4
      );
      dTxt.position.set(88, 44);

      row.addChild(hTxt, dTxt);
      overlayLayer.addChild(row);
    });

    const legendY = panelY + 502;
    const legendW = panelW - 36;
    const legendBg = new Graphics()
      .roundRect(panelX + 18, legendY, legendW, 56, 12)
      .fill({ color: 0x100720, alpha: 0.95 })
      .stroke({ color: 0x6d48b8, width: 1.6 });
    overlayLayer.addChild(legendBg);

    const legendItems = [
      { tex: texPack.pegCrit, label: uiText.introLegendCrit(), color: 0xffe46b },
      { tex: texPack.pegRefresh, label: uiText.introLegendRefresh(), color: 0x6bffb8 },
      { tex: texPack.pegBomb, label: uiText.introLegendBomb(), color: 0xff7b89 },
    ];
    const colW = legendW / 3;
    legendItems.forEach((li, idx) => {
      const baseX = panelX + 18 + idx * colW;
      const pSpr = new Sprite(li.tex);
      pSpr.anchor.set(0.5);
      pSpr.width = 30;
      pSpr.height = 30;
      pSpr.position.set(baseX + 24, legendY + 28);
      overlayLayer.addChild(pSpr);

      const lTxt = makeReadableText(
        li.label,
        { fontSize: 13.5, fontWeight: '800', fill: li.color },
        3.5
      );
      lTxt.anchor.set(0, 0.5);
      lTxt.position.set(baseX + 43, legendY + 28);
      clampTextWidth(lTxt, colW - 48);
      overlayLayer.addChild(lTxt);
    });

    const startBtn = new Container();
    const btnW = 396;
    const btnH = 58;
    startBtn.position.set((W - btnW) / 2, panelY + 578);
    startBtn.eventMode = 'static';
    startBtn.cursor = 'pointer';
    const startBg = new Graphics()
      .roundRect(0, 0, btnW, btnH, 15)
      .fill(0x7c3aed)
      .stroke({ color: 0xffea80, width: 2.6 });
    const startTxt = makeReadableText(
      uiText.introStartBtn(),
      { fontSize: 19, fontWeight: '900', fill: 0xffffff },
      4.2
    );
    startTxt.anchor.set(0.5);
    startTxt.position.set(btnW / 2, btnH / 2);
    clampTextWidth(startTxt, btnW - 28);
    startBtn.addChild(startBg, startTxt);

    startBtn.on('pointerdown', (e) => {
      e.stopPropagation();
      sfx.unlock();
      sfx.playUiClick();
      seenIntro = true;
      try {
        window.localStorage?.setItem(INTRO_STORAGE_KEY, '1');
      } catch {
        // Ignore storage errors
      }
      clearOverlay();
      juice.spawnShockwave(boardSim.launchOriginX, boardSim.launchOriginY, 0xffe066, 68, 0.3);
    });

    overlayLayer.addChild(startBtn);
  };

  helpBtn.on('pointerdown', (e) => {
    e.stopPropagation();
    sfx.unlock();
    sfx.playUiClick();
    if (isIntroOpen) {
      clearOverlay();
    } else if (isLangSelectOpen || ((run.phase === 'AIMING' || run.phase === 'DROPPING') && !juice.hasActiveBolts())) {
      showIntroOverlay();
    }
  });

  const applyDraftPick = (idx: number): void => {
    sfx.playRelicTrigger();
    const clearedWave = run.currentWave.waveNumber;
    const pickedChoice = run.draftOptions[idx];
    const pickedId =
      pickedChoice?.kind === 'relic' ? pickedChoice.relic.id : pickedChoice?.orb.id ?? 'unknown';
    trackGameEvent(
      `wave-clear-w${clearedWave}`,
      `Cleared Wave ${clearedWave} (Picked ${pickedId})`,
      autoPlayMode !== 'off'
    );
    run.selectDraftChoice(idx);
    visualEnemyHpHold = null;
    visualPendingDmgHold = 0;
    displayedPlayerHp = run.playerHp;
    displayedEnemyHp = run.enemyHp;
    playerHealPulseSec = 0.45;
    boardSim.generateBoard(run.rng);
    autoAimTargetRad = null;
    autoActionTimerSec = 0;
    clearOverlay();
    bannerState = { kind: 'wave', waveNum: run.currentWave.waveNumber };
    refreshBannerFromState();
    refreshHud();

    if (pickedChoice?.kind === 'relic') {
      relicPopTimers.set(pickedChoice.relic.id, 0.65);
      const slot = relicDockSlots.find((s) => s.relicId === pickedChoice.relic.id);
      if (slot) {
        juice.spawnShockwave(slot.x, slot.y, pickedChoice.relic.tintHex, 64, 0.36);
        juice.spawnBurst(slot.x, slot.y, pickedChoice.relic.tintHex, 14);
      }
    } else if (pickedChoice?.kind === 'orb') {
      juice.spawnShockwave(36, 146, pickedChoice.orb.tintHex, 58, 0.34);
      juice.spawnBurst(36, 146, pickedChoice.orb.tintHex, 14);
    }
  };

  // --- Crystal-Clear Draft Modal with Role Badges & Before -> After Impact Box ---
  const showDraftOverlay = (): void => {
    clearOverlay();
    const shade = new Graphics().rect(0, 0, W, H).fill({ color: 0x070311, alpha: 0.9 });
    shade.eventMode = 'static';
    overlayLayer.addChild(shade);

    const heading = makeReadableText(
      uiText.draftHeading(run.currentWave.waveNumber),
      { fontSize: 23, fontWeight: '900', fill: 0xffea80 },
      5
    );
    heading.anchor.set(0.5);
    heading.position.set(W / 2, 188);
    clampTextWidth(heading, W - 32);
    overlayLayer.addChild(heading);

    const sub = makeReadableText(
      uiText.draftSub(),
      { fontSize: 14.5, fontWeight: '700', fill: 0xeee4ff, align: 'center' },
      3.8
    );
    sub.anchor.set(0.5);
    sub.position.set(W / 2, 220);
    clampTextWidth(sub, W - 32);
    overlayLayer.addChild(sub);

    const curCritBonus = run.getCritPegMultiplierTotal();

    run.draftOptions.forEach((choice: DraftChoice, idx: number) => {
      const cardW = 492;
      const cardH = 186;
      const cardX = (W - cardW) / 2;
      const cardY = 246 + idx * 198;

      const item: OrbDefinition | RelicDefinition =
        choice.kind === 'orb' ? choice.orb : choice.relic;
      const locItem =
        choice.kind === 'orb'
          ? localizeOrb(item.id, item.name, item.description)
          : localizeRelic(item.id, item.name, item.description);

      const rarityColor =
        item.rarity === 'legendary'
          ? 0xffd447
          : item.rarity === 'rare'
            ? 0xd896ff
            : 0x94a3b8;

      const card = new Container();
      card.position.set(cardX, cardY);
      card.eventMode = 'static';
      card.cursor = 'pointer';

      const cardSurface = new Container();
      const bg = new Graphics()
        .roundRect(0, 0, cardW, cardH, 16)
        .fill(0x21143f)
        .stroke({ color: rarityColor, width: 3.2 })
        .roundRect(6, 6, cardW - 12, cardH - 12, 12)
        .stroke({ color: 0xffffff, width: 1, alpha: 0.14 })
        // Highlighted Instant-Impact Callout Box at bottom of card
        .roundRect(102, 126, cardW - 116, 48, 10)
        .fill({ color: 0x0e2426, alpha: 0.95 })
        .stroke({ color: 0x34d399, width: 1.8 });
      cardSurface.addChild(bg);

      const iconGlow = new Sprite(texPack.glowHalo);
      iconGlow.anchor.set(0.5);
      iconGlow.blendMode = 'add';
      iconGlow.tint = item.tintHex;
      iconGlow.width = 102;
      iconGlow.height = 102;
      iconGlow.alpha = 0.48;
      iconGlow.position.set(54, cardH / 2);
      cardSurface.addChild(iconGlow);

      const iconRing = new Graphics()
        .circle(54, cardH / 2, 37)
        .fill({ color: 0x120924, alpha: 0.94 })
        .stroke({ color: item.tintHex, width: 3 });
      cardSurface.addChild(iconRing);

      const itemTex = gameAssets.getTexture(item.id) ?? texPack.pegCrit;
      const itemSpr = new Sprite(itemTex);
      itemSpr.anchor.set(0.5);
      itemSpr.width = 62;
      itemSpr.height = 62;
      itemSpr.position.set(54, cardH / 2);
      cardSurface.addChild(itemSpr);

      if (choice.kind === 'orb') {
        const shell = new Sprite(texPack.orbGlassShell);
        shell.anchor.set(0.5);
        shell.width = 66;
        shell.height = 66;
        shell.position.set(54, cardH / 2);
        cardSurface.addChild(shell);
      }

      const foil = attachRarityFoilEffect(cardSurface, cardW, cardH, item.rarity);
      if (foil) activeFoilRigs.push(foil);

      // Top-left: Explicit Slot/Persistence Badge
      const slotBadge = makeReadableText(
        localizeDraftSlotPill(choice.kind, item.rarity, run.orbDeck.length),
        { fontSize: 13, fontWeight: '900', fill: rarityColor },
        3.6
      );
      slotBadge.position.set(104, 12);
      clampTextWidth(slotBadge, 250);

      // Top-right: Playstyle Role Pill
      const rolePill = new Container();
      const roleTxt = makeReadableText(
        locItem.roleTag,
        { fontSize: 12.5, fontWeight: '900', fill: 0xfff7cc },
        3.4
      );
      const roleW = Math.min(134, roleTxt.width + 18);
      clampTextWidth(roleTxt, 118);
      roleTxt.anchor.set(0.5);
      roleTxt.position.set(roleW / 2, 12);
      const roleBg = new Graphics()
        .roundRect(0, 0, roleW, 24, 12)
        .fill({ color: 0x3b2166, alpha: 0.95 })
        .stroke({ color: item.tintHex, width: 1.5 });
      rolePill.addChild(roleBg, roleTxt);
      rolePill.position.set(cardW - roleW - 14, 11);

      const nameTxt = makeReadableText(
        locItem.name,
        { fontSize: 21, fontWeight: '900', fill: 0xffffff },
        4.5
      );
      nameTxt.position.set(104, 38);
      clampTextWidth(nameTxt, cardW - 120);

      const descTxt = makeReadableText(
        locItem.description,
        {
          fontSize: 15,
          fontWeight: '700',
          lineHeight: 20,
          fill: 0xf5eeff,
          wordWrap: true,
          wordWrapWidth: cardW - 120,
        },
        3.4
      );
      descTxt.position.set(104, 68);

      const impactStr =
        choice.kind === 'orb'
          ? describeDraftImpact(
              'orb',
              choice.orb.id,
              choice.orb.baseDamagePerPeg,
              choice.orb.bounciness,
              curCritBonus
            )
          : describeDraftImpact('relic', choice.relic.id, 0, 1, curCritBonus);

      const impactTxt = makeReadableText(
        impactStr,
        {
          fontSize: 13.5,
          fontWeight: '800',
          lineHeight: 18,
          fill: 0x7dffbe,
          wordWrap: true,
          wordWrapWidth: cardW - 134,
        },
        3.4
      );
      impactTxt.anchor.set(0, 0.5);
      impactTxt.position.set(111, 150);

      card.addChild(cardSurface, slotBadge, rolePill, nameTxt, descTxt, impactTxt);

      card.on('pointerdown', (e) => {
        e.stopPropagation();
        applyDraftPick(idx);
      });

      overlayLayer.addChild(card);
    });
  };

  const startFreshRandomRun = (): void => {
    isDailyMode = false;
    pendingPostDropModal = null;
    postBoltDelaySec = 0;
    playerHurtFlashSec = 0;
    playerHealPulseSec = 0;
    playerHpShakeSec = 0;
    enemyHurtFlashSec = 0;
    enemyPreviewPulseSec = 0;
    visualEnemyHpHold = null;
    visualPendingDmgHold = 0;
    autoAimTargetRad = null;
    autoActionTimerSec = 0;
    juice.clearBolts();
    clearOverlay();
    boardSim.activeOrbs = [];
    run.resetRun(createRandomSeedString());
    displayedPlayerHp = run.playerHp;
    displayedEnemyHp = run.enemyHp;
    orbTrailHistory.clear();
    boardSim.generateBoard(run.rng);
    bannerState = { kind: 'newRun' };
    refreshBannerFromState();
    refreshHud();
  };

  // --- End-of-Run Summary & 1-Click Share Modal ---
  let trackedEndRunId = '';
  const showEndRunOverlay = (): void => {
    clearOverlay();
    const isWin = run.phase === 'VICTORY';
    const runOutcomeKey = `${run.rng.seedLabel}-${run.totalDrops}-${run.phase}`;
    if (trackedEndRunId !== runOutcomeKey) {
      trackedEndRunId = runOutcomeKey;
      trackGameEvent(
        isWin ? 'run-victory' : `run-defeat-w${run.currentWave.waveNumber}`,
        isWin
          ? 'Victory: Defeated Arch-Witch Malvora'
          : `Defeat on Wave ${run.currentWave.waveNumber}`,
        autoPlayMode !== 'off'
      );
    }
    const shade = new Graphics().rect(0, 0, W, H).fill({ color: 0x070311, alpha: 0.9 });
    shade.eventMode = 'static';
    overlayLayer.addChild(shade);

    const panel = new Graphics()
      .roundRect(32, 195, W - 64, 515, 22)
      .fill(0x1f143b)
      .stroke({ color: isWin ? 0xffd447 : 0xff5470, width: 3.5 })
      .roundRect(40, 203, W - 80, 499, 16)
      .stroke({ color: 0xffffff, width: 1, alpha: 0.14 });
    overlayLayer.addChild(panel);

    const title = makeReadableText(
      uiText.endTitle(isWin),
      {
        fontSize: 26,
        fontWeight: '900',
        fill: isWin ? 0xffe880 : 0xff7592,
      },
      5
    );
    title.anchor.set(0.5);
    title.position.set(W / 2, 252);
    clampTextWidth(title, W - 96);

    const summary = makeReadableText(
      run.buildShareText(),
      {
        fontSize: 18,
        fontWeight: '700',
        lineHeight: 28,
        align: 'center',
        fill: 0xfaf5ff,
        wordWrap: true,
        wordWrapWidth: 416,
      },
      3.8
    );
    summary.anchor.set(0.5);
    summary.position.set(W / 2, 392);
    overlayLayer.addChild(title, summary);

    const shareBtn = new Container();
    shareBtn.position.set((W - 380) / 2, 534);
    shareBtn.eventMode = 'static';
    shareBtn.cursor = 'pointer';
    const shareBg = new Graphics()
      .roundRect(0, 0, 380, 56, 14)
      .fill(0x7c3aed)
      .stroke({ color: 0xd8b4fe, width: 2 });
    const shareTxt = makeReadableText(
      uiText.copyShareBtn(),
      { fontSize: 18, fontWeight: '900', fill: 0xffffff },
      4
    );
    shareTxt.anchor.set(0.5);
    shareTxt.position.set(190, 28);
    clampTextWidth(shareTxt, 356);
    shareBtn.addChild(shareBg, shareTxt);

    shareBtn.on('pointerdown', (e) => {
      e.stopPropagation();
      sfx.playUiClick();
      trackGameEvent('share-summary', 'Clicked Copy/Share Summary', autoPlayMode !== 'off');
      navigator.clipboard?.writeText(run.buildShareText()).then(() => {
        shareTxt.text = uiText.copiedSuccess();
        clampTextWidth(shareTxt, 356);
      }).catch(() => {
        shareTxt.text = uiText.readyScreenshot();
        clampTextWidth(shareTxt, 356);
      });
    });

    const retryBtn = new Container();
    retryBtn.position.set((W - 380) / 2, 606);
    retryBtn.eventMode = 'static';
    retryBtn.cursor = 'pointer';
    const retryBg = new Graphics()
      .roundRect(0, 0, 380, 56, 14)
      .fill(0x2d1e54)
      .stroke({ color: 0xb794f4, width: 2.2 });
    const retryTxt = makeReadableText(
      uiText.playAgainBtn(),
      { fontSize: 18, fontWeight: '900', fill: 0xffffff },
      4
    );
    retryTxt.anchor.set(0.5);
    retryTxt.position.set(190, 28);
    clampTextWidth(retryTxt, 356);
    retryBtn.addChild(retryBg, retryTxt);

    retryBtn.on('pointerdown', (e) => {
      e.stopPropagation();
      sfx.playUiClick();
      trackGameEvent('play-again', 'Clicked Play Again', autoPlayMode !== 'off');
      startFreshRandomRun();
    });

    overlayLayer.addChild(shareBtn, retryBtn);
  };

  // Instant runtime language switching
  const applyLanguage = (lang: GameLanguage): void => {
    if (getLanguage() === lang) return;
    sfx.unlock();
    sfx.playUiClick();
    setLanguage(lang);
    drawCauldronBackdrop();
    refreshHud();
    refreshBannerFromState();
    if (isLangSelectOpen) {
      showLanguageSelectOverlay(!seenIntro);
    } else if (isIntroOpen) {
      showIntroOverlay();
    } else if (run.phase === 'DRAFT' && !pendingPostDropModal) {
      showDraftOverlay();
    } else if ((run.phase === 'VICTORY' || run.phase === 'DEFEAT') && !pendingPostDropModal) {
      showEndRunOverlay();
    }
  };

  enBtn.on('pointerdown', (e) => {
    e.stopPropagation();
    applyLanguage('en');
  });

  thBtn.on('pointerdown', (e) => {
    e.stopPropagation();
    applyLanguage('th');
  });

  seedBtn.on('pointerdown', (e) => {
    e.stopPropagation();
    sfx.unlock();
    sfx.playUiClick();
    isDailyMode = !isDailyMode;
    const nextSeed = isDailyMode ? getTodayDailySeedString() : createRandomSeedString();
    pendingPostDropModal = null;
    postBoltDelaySec = 0;
    playerHurtFlashSec = 0;
    playerHealPulseSec = 0;
    playerHpShakeSec = 0;
    enemyHurtFlashSec = 0;
    enemyPreviewPulseSec = 0;
    visualEnemyHpHold = null;
    visualPendingDmgHold = 0;
    juice.clearBolts();
    clearOverlay();
    run.resetRun(nextSeed);
    displayedPlayerHp = run.playerHp;
    displayedEnemyHp = run.enemyHp;
    boardSim.activeOrbs = [];
    orbTrailHistory.clear();
    boardSim.generateBoard(run.rng);
    bannerState = { kind: 'seed', seed: nextSeed };
    refreshBannerFromState();
    refreshHud();
  });

  // --- Interactive Aim & Launch Input ---
  app.stage.eventMode = 'static';
  app.stage.hitArea = app.screen;

  const updateAimFromPointer = (globalX: number, globalY: number): void => {
    if (run.phase !== 'AIMING' || isStartupModalOpen() || pendingPostDropModal !== null) return;
    aimAngleRad = boardSim.clampAimAngleRad(globalX, globalY);
  };

  app.stage.on('pointermove', (e) => {
    updateAimFromPointer(e.global.x, e.global.y);
  });

  const launchCurrentOrbAtAngle = (angleRad: number): void => {
    const orb = run.beginDrop();
    lastLaunchedOrbTint = orb.tintHex;
    lastBucketLandX = W * 0.5;
    announcedSplitThisDrop = false;
    autoAimTargetRad = null;
    autoActionTimerSec = 0;
    boardSim.launchOrb(orb, angleRad);
    sfx.playLaunch();
    juice.spawnShockwave(boardSim.launchOriginX, boardSim.launchOriginY, orb.tintHex, 42, 0.22);
    bannerState = {
      kind: 'launched',
      orbId: orb.id,
      fallbackName: orb.name,
      fallbackDesc: orb.description,
    };
    refreshBannerFromState();
    refreshHud();
  };

  const cycleAutoPlayMode = (): void => {
    sfx.unlock();
    sfx.playUiClick();
    autoPlayMode = autoPlayMode === 'off' ? '1x' : autoPlayMode === '1x' ? '4x' : 'off';
    autoAimTargetRad = null;
    autoActionTimerSec = 0;
    if (autoPlayMode !== 'off' && isStartupModalOpen()) {
      clearOverlay();
    }
    refreshAutoButton();
    if (autoPlayMode !== 'off') {
      setComboBannerText(uiText.autoPlayBanner(autoPlayMode));
      logProgress('BALANCE_TEST', `Live Auto-Play Tester switched to ${autoPlayMode}`, {
        seed: run.rng.seedLabel,
        wave: run.currentWave.waveNumber,
      });
    } else {
      refreshBannerFromState();
    }
  };

  autoBtn.on('pointerdown', (e) => {
    e.stopPropagation();
    cycleAutoPlayMode();
  });

  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'a' || ev.key === 'A') {
      cycleAutoPlayMode();
    }
  });

  app.stage.on('pointerdown', (e) => {
    sfx.unlock();
    if (run.phase !== 'AIMING' || isStartupModalOpen() || pendingPostDropModal !== null) return;
    if (e.global.y < GAME_CONFIG.board.topBoundY - 58 || e.global.y > 884) return;
    updateAimFromPointer(e.global.x, e.global.y);
    launchCurrentOrbAtAngle(aimAngleRad);
  });

  refreshBannerFromState();
  refreshHud();

  if (autoPlayMode === 'off') {
    showLanguageSelectOverlay(!seenIntro);
  }

  logProgress(
    'MILESTONE',
    'Enabled real-time enemy attacks, live Auto-Player Tester (1x / 4x), and explicit Draft impact cards'
  );

  const pegSquashTimers = new Map<number, number>();

  // --- Main 60-120 FPS Game Loop ---
  let elapsedSec = 0;
  app.ticker.add((ticker) => {
    const rawDtSec = Math.min(0.05, ticker.deltaMS / 1000);
    const speedScale = autoPlayMode === '4x' ? 4 : 1;
    const dtSec = Math.min(0.12, rawDtSec * speedScale);
    elapsedSec += dtSec;

    for (const rig of activeFoilRigs) {
      rig.update(elapsedSec);
    }

    // Animate ambient rising cauldron bubbles
    const b = GAME_CONFIG.board;
    for (const ab of ambientBubbles) {
      ab.spr.y += ab.vy * dtSec;
      ab.spr.x += (ab.vx + Math.sin(elapsedSec * 1.8 + ab.phase) * 8) * dtSec;
      ab.spr.alpha = ab.baseAlpha * (0.65 + 0.35 * Math.sin(elapsedSec * 2.4 + ab.phase));
      if (ab.spr.y < b.topBoundY - 20) {
        ab.spr.y = b.bottomBucketY + 10;
        ab.spr.x = b.leftBoundX + 18 + Math.random() * (b.rightBoundX - b.leftBoundX - 36);
      }
    }

    // Animate full-screen red damage flash vignette
    if (playerHurtFlashSec > 0) {
      playerHurtFlashSec = Math.max(0, playerHurtFlashSec - dtSec);
      damageFlashLayer.visible = true;
      damageFlashLayer.alpha = (playerHurtFlashSec / 0.45) * 0.92;
      if (playerHurtFlashSec <= 0) {
        damageFlashLayer.visible = false;
      }
    }

    // Smoothly animate HP drain ghost bars & live Enemy pending-damage preview
    let needPlayerRedraw = false;
    if (displayedPlayerHp > run.playerHp + 0.05) {
      displayedPlayerHp = Math.max(run.playerHp, displayedPlayerHp - dtSec * 46);
      needPlayerRedraw = true;
    } else if (displayedPlayerHp < run.playerHp) {
      displayedPlayerHp = run.playerHp;
      needPlayerRedraw = true;
    }
    if (playerHealPulseSec > 0) {
      playerHealPulseSec = Math.max(0, playerHealPulseSec - dtSec);
      needPlayerRedraw = true;
    }

    const targetEnemyHp = visualEnemyHpHold ?? run.enemyHp;
    let needEnemyRedraw = run.phase === 'DROPPING' || visualEnemyHpHold !== null;
    if (displayedEnemyHp > targetEnemyHp + 0.2) {
      displayedEnemyHp = Math.max(targetEnemyHp, displayedEnemyHp - dtSec * Math.max(260, run.currentWave.maxHp * 0.85));
      needEnemyRedraw = true;
    } else if (displayedEnemyHp < targetEnemyHp) {
      displayedEnemyHp = targetEnemyHp;
      needEnemyRedraw = true;
    }

    if (enemyPreviewPulseSec > 0) {
      enemyPreviewPulseSec = Math.max(0, enemyPreviewPulseSec - dtSec);
      const pk = 1 + (enemyPreviewPulseSec / 0.22) * 0.2;
      enemyPreviewPill.scale.set(pk);
      vsClashBadge.scale.set(1 + (enemyPreviewPulseSec / 0.22) * 0.24);
      vsClashGlow.alpha = 0.45 + (enemyPreviewPulseSec / 0.22) * 0.5;
      needEnemyRedraw = true;
    } else {
      enemyPreviewPill.scale.set(1);
      vsClashBadge.scale.set(1 + 0.05 * Math.sin(elapsedSec * 3.5));
      vsClashGlow.alpha = 0.32 + 0.1 * Math.sin(elapsedSec * 3.5);
    }

    // Animate Player HP bar & Hero Avatar hit shake
    if (playerHpShakeSec > 0) {
      playerHpShakeSec = Math.max(0, playerHpShakeSec - dtSec);
      const mag = (playerHpShakeSec / 0.38) * 6.5;
      playerHpRig.position.set(
        playerHpBasePos.x + (Math.random() * 2 - 1) * mag,
        playerHpBasePos.y + (Math.random() * 2 - 1) * mag
      );
      playerAvatar.position.set(
        playerAvatarBasePos.x + (Math.random() * 2 - 1) * mag * 0.8,
        playerAvatarBasePos.y + (Math.random() * 2 - 1) * mag * 0.8
      );
      playerAvatarGlow.tint = 0xff3b5c;
      needPlayerRedraw = true;
      if (playerHpShakeSec <= 0) {
        playerHpRig.position.set(playerHpBasePos.x, playerHpBasePos.y);
        playerAvatar.position.set(playerAvatarBasePos.x, playerAvatarBasePos.y);
        playerAvatarGlow.tint = 0x10b981;
      }
    } else {
      playerAvatarSpr.rotation = elapsedSec * 0.65;
    }

    if (needPlayerRedraw) {
      drawPlayerHpBar();
    }

    // Animate Enemy hurt recoil & white/gold flash when your spell salvo hits!
    if (enemyHurtFlashSec > 0) {
      enemyHurtFlashSec = Math.max(0, enemyHurtFlashSec - dtSec);
      const emag = (enemyHurtFlashSec / 0.42) * 8;
      enemyHpRig.position.set(
        enemyHpBasePos.x + (Math.random() * 2 - 1) * emag,
        enemyHpBasePos.y + (Math.random() * 2 - 1) * emag
      );
      enemyPortrait.position.set(
        enemyPortraitBasePos.x + (Math.random() * 2 - 1) * emag * 1.1,
        enemyPortraitBasePos.y + (Math.random() * 2 - 1) * emag * 0.9
      );
      enemyPortraitSprite.tint = enemyHurtFlashSec > 0.24 ? 0xfff3b0 : 0xff8fa3;
      needEnemyRedraw = true;
      if (enemyHurtFlashSec <= 0) {
        enemyHpRig.position.set(enemyHpBasePos.x, enemyHpBasePos.y);
        enemyPortrait.position.set(enemyPortraitBasePos.x, enemyPortraitBasePos.y);
        enemyPortraitSprite.tint = 0xffffff;
      }
    } else if (enemyLungeTimerSec > 0) {
      // Enemy lunges LEFT toward 🛡️ YOUR HP when casting real-time curse!
      enemyLungeTimerSec = Math.max(0, enemyLungeTimerSec - dtSec);
      const waveT = Math.sin((1 - enemyLungeTimerSec / 0.32) * Math.PI);
      enemyPortrait.position.set(
        enemyPortraitBasePos.x - waveT * 18,
        enemyPortraitBasePos.y + waveT * 6
      );
      enemyPortrait.scale.set(1 + waveT * 0.24);
      if (enemyLungeTimerSec <= 0) {
        enemyPortrait.position.set(enemyPortraitBasePos.x, enemyPortraitBasePos.y);
        enemyPortrait.scale.set(1);
      }
    }

    if (needEnemyRedraw) {
      drawEnemyHpBar();
    }

    // Show subtle pulsing Tap-to-Shoot coach on first 3 drops of Wave 1
    const showCoach =
      run.phase === 'AIMING' &&
      !isStartupModalOpen() &&
      pendingPostDropModal === null &&
      autoPlayMode === 'off' &&
      run.currentWave.waveNumber === 1 &&
      run.totalDrops < 3;
    tapCoachContainer.visible = showCoach;
    if (showCoach) {
      tapCoachContainer.alpha = 0.78 + 0.22 * Math.sin(elapsedSec * 5.2);
      tapCoachContainer.scale.set(1 + 0.03 * Math.sin(elapsedSec * 5.2));
    }

    // Animate Relic dock pop pulses
    for (const slot of relicDockSlots) {
      const rem = relicPopTimers.get(slot.relicId) ?? 0;
      if (rem > 0) {
        const next = rem - dtSec;
        if (next <= 0) {
          relicPopTimers.delete(slot.relicId);
          slot.root.scale.set(1);
          slot.glow.alpha = 0.25;
        } else {
          relicPopTimers.set(slot.relicId, next);
          const k = next / 0.38;
          slot.root.scale.set(1 + 0.55 * k);
          slot.glow.alpha = 0.35 + 0.65 * k;
        }
      }
    }

    enemyPortraitGlow.alpha = 0.38 + 0.14 * Math.sin(elapsedSec * 3.2);

    if (lightningTimerSec > 0) {
      lightningTimerSec -= dtSec;
      lightningLayer.alpha = Math.max(0, lightningTimerSec / 0.16);
      if (lightningTimerSec <= 0) {
        lightningLayer.clear();
      }
    }

    for (const [pegId, rem] of pegSquashTimers.entries()) {
      const next = rem - dtSec;
      if (next <= 0) pegSquashTimers.delete(pegId);
      else pegSquashTimers.set(pegId, next);
    }

    const isFrozen = juice.consumeHitStop(dtSec);

    // --- Real-Time Enemy Attack Loop (Active during both AIMING & DROPPING!) ---
    if (!isFrozen && !isStartupModalOpen() && pendingPostDropModal === null) {
      const firedAttack = run.stepRealtimeAttackTimer(dtSec);
      drawRealtimeEnemyAttackBar();

      const secLeft = run.enemyAttackIntervalSec - run.enemyAttackTimerSec;
      if (secLeft <= 1.2 && run.enemyHp > 0 && (run.phase === 'AIMING' || run.phase === 'DROPPING')) {
        enemyAttackGaugeContainer.position.set(
          296 + (Math.random() * 2 - 1) * 1.8,
          132 + (Math.random() * 2 - 1) * 1.2
        );
      } else {
        enemyAttackGaugeContainer.position.set(296, 132);
      }

      if (firedAttack) {
        const atkDmg = run.currentWave.attackDamage;
        enemyLungeTimerSec = 0.32;
        sfx.playEnemyCast();
        juice.spawnShockwave(enemyPortraitBasePos.x, enemyPortraitBasePos.y, 0xff3b5c, 58, 0.24);

        // Crimson enemy curse bolt flies horizontally from RIGHT Monster into LEFT YOUR HP!
        juice.spawnCombatBolt(
          enemyPortraitBasePos.x - 16,
          enemyPortraitBasePos.y,
          playerHpBasePos.x + 84,
          playerHpBasePos.y + 15,
          0xff2e55,
          () => {
            const hitRes = run.applyRealtimeEnemyDamage(atkDmg);
            if (hitRes.actualDamage <= 0) return;

            sfx.playPlayerHurt();
            playerHurtFlashSec = 0.45;
            playerHpShakeSec = 0.38;
            juice.addTrauma(0.55);
            juice.spawnFloatingText(
              playerHpBasePos.x + 84,
              playerHpBasePos.y - 10,
              uiText.playerHurtCallout(hitRes.actualDamage),
              0xff4d6d,
              24
            );
            refreshHud();

            if (hitRes.playerDefeated) {
              boardSim.activeOrbs = [];
              orbTrailHistory.clear();
              pendingPostDropModal = 'DEFEAT';
              postBoltDelaySec = 0.24;
            }
          },
          0.34,
          0,
          1.2
        );
      }
    }

    // --- Physics & Synergy Step ---
    if (!isFrozen && run.phase === 'DROPPING') {
      const prevOrbCount = boardSim.activeOrbs.length;
      const events = boardSim.step(dtSec, run.rng);

      // Announce Mirror Twin split when orb count doubles!
      if (!announcedSplitThisDrop && boardSim.activeOrbs.length > prevOrbCount && prevOrbCount >= 1) {
        announcedSplitThisDrop = true;
        const splitOrb = boardSim.activeOrbs[boardSim.activeOrbs.length - 1];
        const locTwin = localizeOrb(splitOrb.def.id, splitOrb.def.name, '');
        sfx.playRelicTrigger();
        juice.spawnShockwave(splitOrb.x, splitOrb.y, splitOrb.def.tintHex, 66, 0.3);
        juice.spawnFloatingText(
          splitOrb.x,
          splitOrb.y - 24,
          uiText.specialOrbPopup('split', locTwin.shortName),
          splitOrb.def.tintHex,
          21
        );
      }

      let pegChargeTextsThisFrame = 0;
      for (const hit of events.pegHits) {
        const isCrit = hit.peg.kind === 'crit';
        const pegRes = run.registerPegHit(hit.orb.def, isCrit);
        if (pegRes.healedHp > 0) {
          playerHealPulseSec = 0.35;
        }
        const itemTriggers = run.consumeTriggerEvents();
        sfx.playPegHit(run.currentDrop.pegHits, isCrit);
        pegSquashTimers.set(hit.peg.id, 0.16);

        const color =
          isCrit
            ? 0xffe04d
            : hit.peg.kind === 'refresh'
              ? 0x4dff9e
              : hit.peg.kind === 'bomb'
                ? 0xff5252
                : hit.orb.def.tintHex;

        juice.spawnBurst(hit.peg.x, hit.peg.y, color, isCrit ? 14 : 7);
        juice.spawnShockwave(hit.peg.x, hit.peg.y, color, isCrit ? 62 : 34, isCrit ? 0.3 : 0.2);
        juice.addTrauma(isCrit ? 0.32 : GAME_CONFIG.juice.pegHitShakeTrauma * 0.65);

        // Siphon a visible energy wisp from struck peg straight into 👹 ENEMY HP preview bar!
        if (pegChargeTextsThisFrame < 4) {
          juice.spawnChargeWisp(
            hit.peg.x,
            hit.peg.y,
            enemyHpBasePos.x + 86,
            enemyHpBasePos.y + 14,
            isCrit ? 0xffe04d : hit.orb.def.tintHex,
            () => {
              enemyPreviewPulseSec = 0.22;
            }
          );
        }

        if (isCrit) {
          juice.triggerHitStop(GAME_CONFIG.juice.critHitStopMs);
          juice.spawnFloatingText(hit.peg.x, hit.peg.y - 14, `${uiText.critPopup()} +${hit.orb.def.baseDamagePerPeg}⚔️`, 0xffe95c, 21);
          pegChargeTextsThisFrame++;
        } else if (hit.peg.kind === 'refresh') {
          juice.spawnShockwave(hit.peg.x, hit.peg.y, 0x4dff9e, 74, 0.34);
          juice.spawnFloatingText(hit.peg.x, hit.peg.y - 14, uiText.refreshPopup(), 0x6bffad, 20);
          pegChargeTextsThisFrame++;
        } else if (pegChargeTextsThisFrame < 3) {
          juice.spawnFloatingText(
            hit.peg.x,
            hit.peg.y - 10,
            uiText.pegChargePopup(hit.orb.def.baseDamagePerPeg),
            0xfff5b8,
            16
          );
          pegChargeTextsThisFrame++;
        }

        if (itemTriggers.length > 0) {
          emitUpgradeTriggerVisuals(itemTriggers, hit.peg.x, hit.peg.y);
          drawPlayerHpBar();
        }
      }

      for (const blast of events.bombExplosions) {
        sfx.playBombBlast();
        juice.addTrauma(GAME_CONFIG.juice.bombShakeTrauma);
        juice.spawnShockwave(blast.x, blast.y, 0xff6b4a, GAME_CONFIG.board.bombBlastRadiusPx * 1.1, 0.38);
        juice.spawnBurst(blast.x, blast.y, 0xff8552, 22);
        const activeOrb = boardSim.activeOrbs[0];
        if (activeOrb && activeOrb.def.specialEffect === 'aoe_blast') {
          const locEmber = localizeOrb(activeOrb.def.id, activeOrb.def.name, '');
          juice.spawnFloatingText(
            blast.x,
            blast.y - 10,
            uiText.specialOrbPopup('blast', locEmber.shortName),
            0xff8a5c,
            22
          );
        } else {
          juice.spawnFloatingText(blast.x, blast.y - 8, uiText.boomPopup(), 0xff8a5c, 26);
        }
      }

      if (events.lightningArcs.length > 0) {
        lightningLayer.clear();
        lightningLayer.alpha = 1;
        for (const arc of events.lightningArcs) {
          const dx = arc.toPeg.x - arc.fromX;
          const dy = arc.toPeg.y - arc.fromY;
          const mx1 = arc.fromX + dx * 0.33 + (Math.random() - 0.5) * 18;
          const my1 = arc.fromY + dy * 0.33 + (Math.random() - 0.5) * 18;
          const mx2 = arc.fromX + dx * 0.66 + (Math.random() - 0.5) * 18;
          const my2 = arc.fromY + dy * 0.66 + (Math.random() - 0.5) * 18;

          lightningLayer
            .moveTo(arc.fromX, arc.fromY)
            .lineTo(mx1, my1)
            .lineTo(mx2, my2)
            .lineTo(arc.toPeg.x, arc.toPeg.y)
            .stroke({ color: 0xa855f7, width: 9, alpha: 0.38 });

          lightningLayer
            .moveTo(arc.fromX, arc.fromY)
            .lineTo(mx1, my1)
            .lineTo(mx2, my2)
            .lineTo(arc.toPeg.x, arc.toPeg.y)
            .stroke({ color: 0xffe866, width: 4.2, alpha: 0.85 });

          lightningLayer
            .moveTo(arc.fromX, arc.fromY)
            .lineTo(mx1, my1)
            .lineTo(mx2, my2)
            .lineTo(arc.toPeg.x, arc.toPeg.y)
            .stroke({ color: 0xffffff, width: 1.8, alpha: 0.98 });
        }
        const firstArc = events.lightningArcs[0];
        const locStorm = localizeOrb('storm_coil', 'Storm Coil', '');
        juice.spawnFloatingText(
          firstArc.fromX,
          firstArc.fromY - 20,
          uiText.specialOrbPopup('lightning', locStorm.shortName),
          0xffe866,
          20
        );
        lightningTimerSec = 0.16;
      }

      for (const landing of events.bucketLandings) {
        lastBucketLandX = landing.orb.x;
        run.registerBucketLanding(landing.orb.def, landing.multiplier);
        const bucketTriggers = run.consumeTriggerEvents();
        sfx.playBucketLand(landing.multiplier);
        const landColor = landing.multiplier >= 2 ? 0xffe066 : 0x7ce8ff;
        juice.spawnBurst(landing.orb.x, GAME_CONFIG.board.bottomBucketY, landColor, 18);
        juice.spawnShockwave(landing.orb.x, GAME_CONFIG.board.bottomBucketY, landColor, 64, 0.32);
        juice.spawnFloatingText(
          landing.orb.x,
          GAME_CONFIG.board.bottomBucketY - 22,
          `${run.currentDrop.bucketMultiplier}x!`,
          0xffe970,
          25
        );
        if (bucketTriggers.length > 0) {
          emitUpgradeTriggerVisuals(bucketTriggers, landing.orb.x, GAME_CONFIG.board.bottomBucketY - 30);
          drawPlayerHpBar();
        }
      }

      bannerState = { kind: 'combo' };
      refreshBannerFromState();

      if (!boardSim.isDropActive() && run.phase === 'DROPPING') {
        orbTrailHistory.clear();
        const preDropEnemyHp = run.enemyHp;
        const landedBucketMult = run.currentDrop.bucketMultiplier;
        const result = run.finishDrop();

        const remainingPegs = boardSim.pegs.filter((p) => p.active).length;
        if (remainingPegs < 14 && result.nextPhase === 'AIMING') {
          boardSim.generateBoard(run.rng);
        }

        if (result.dealtDamage > 0) {
          // Hold Enemy HP visually until the upward spell barrage actually slams into 👹 ENEMY!
          visualEnemyHpHold = preDropEnemyHp;
          visualPendingDmgHold = result.dealtDamage;

          juice.spawnFloatingText(
            Math.max(115, Math.min(W - 115, lastBucketLandX)),
            GAME_CONFIG.board.bottomBucketY - 52,
            uiText.vatFireCallout(landedBucketMult, result.dealtDamage),
            0xffe066,
            22
          );

          const salvoCount = Math.min(4, Math.max(2, Math.ceil(result.dealtDamage / 110)));
          for (let bIdx = 0; bIdx < salvoCount; bIdx++) {
            const isFinalBolt = bIdx === salvoCount - 1;
            const targetX =
              bIdx % 2 === 0 ? enemyPortraitBasePos.x : enemyHpBasePos.x + 88;
            const targetY =
              bIdx % 2 === 0 ? enemyPortraitBasePos.y : enemyHpBasePos.y + 14;

            juice.spawnCombatBolt(
              lastBucketLandX + (bIdx - (salvoCount - 1) * 0.5) * 14,
              GAME_CONFIG.board.bottomBucketY - 6,
              targetX,
              targetY,
              bIdx % 2 === 0 ? lastLaunchedOrbTint : 0xffdf4d,
              isFinalBolt
                ? () => {
                    visualEnemyHpHold = null;
                    visualPendingDmgHold = 0;
                    enemyHurtFlashSec = 0.42;
                    sfx.playEnemyHit();
                    juice.addTrauma(0.5);
                    juice.spawnFloatingText(
                      enemyHpBasePos.x + 92,
                      enemyHpBasePos.y - 10,
                      uiText.enemyHitCallout(result.dealtDamage),
                      0xffe666,
                      27
                    );
                    refreshHud();
                  }
                : () => {
                    enemyHurtFlashSec = Math.max(enemyHurtFlashSec, 0.2);
                    sfx.playPegHit(12, true);
                    juice.addTrauma(0.18);
                  },
              0.38,
              bIdx * 0.065,
              isFinalBolt ? 1.32 : 1.05
            );
          }

          if (
            result.nextPhase === 'DRAFT' ||
            result.nextPhase === 'VICTORY' ||
            result.nextPhase === 'DEFEAT'
          ) {
            pendingPostDropModal = result.nextPhase;
            postBoltDelaySec = 0.28;
          } else {
            bannerState = { kind: 'aim' };
            refreshBannerFromState();
            refreshHud();
          }
        } else {
          refreshHud();
          if (result.nextPhase === 'DRAFT') {
            showDraftOverlay();
          } else if (result.nextPhase === 'VICTORY' || result.nextPhase === 'DEFEAT') {
            juice.triggerHitStop(GAME_CONFIG.juice.bossKillHitStopMs);
            showEndRunOverlay();
          } else {
            bannerState = { kind: 'aim' };
            refreshBannerFromState();
          }
        }
      }
    }

    juice.update(dtSec, worldRoot);

    if (pendingPostDropModal && !juice.hasActiveBolts()) {
      postBoltDelaySec -= dtSec;
      if (postBoltDelaySec <= 0) {
        const targetModal = pendingPostDropModal;
        pendingPostDropModal = null;
        refreshHud();
        if (targetModal === 'DRAFT') {
          showDraftOverlay();
        } else {
          juice.triggerHitStop(GAME_CONFIG.juice.bossKillHitStopMs);
          showEndRunOverlay();
        }
      }
    }

    // --- Live In-Game Auto-Play Tester (`1x` & `4x` Master Bot) ---
    if (autoPlayMode !== 'off' && !isFrozen && pendingPostDropModal === null) {
      if (isStartupModalOpen()) {
        clearOverlay();
      } else if (run.phase === 'AIMING') {
        if (autoAimTargetRad === null) {
          autoAimTargetRad = chooseAutoAimAngle(boardSim, run, 'master', autoDecisionRng);
          autoActionTimerSec = 0.44;
        }
        // Smoothly sweep turret aim toward chosen shot
        aimAngleRad += (autoAimTargetRad - aimAngleRad) * Math.min(1, dtSec * 14);
        autoActionTimerSec -= dtSec;
        if (autoActionTimerSec <= 0) {
          aimAngleRad = autoAimTargetRad;
          launchCurrentOrbAtAngle(aimAngleRad);
        }
      } else if (run.phase === 'DRAFT') {
        if (autoActionTimerSec <= 0) {
          autoActionTimerSec = autoPlayMode === '4x' ? 0.85 : 0.72;
        } else {
          autoActionTimerSec -= dtSec;
          if (autoActionTimerSec <= 0) {
            const bestIdx = chooseAutoDraftIndex(run, 'master', autoDecisionRng);
            applyDraftPick(bestIdx);
          }
        }
      } else if (run.phase === 'VICTORY' || run.phase === 'DEFEAT') {
        if (autoActionTimerSec <= 0) {
          autoActionTimerSec = autoPlayMode === '4x' ? 3.2 : 1.8;
        } else {
          autoActionTimerSec -= dtSec;
          if (autoActionTimerSec <= 0) {
            logProgress(
              'BALANCE_TEST',
              `Live Auto-Play finished run (${run.phase} on Wave ${run.currentWave.waveNumber})`,
              {
                seed: run.rng.seedLabel,
                result: run.phase,
                wave: run.currentWave.waveNumber,
                drops: run.totalDrops,
                bestDropDamage: run.bestDropDamage,
              }
            );
            startFreshRandomRun();
          }
        }
      }
    }

    const activeBossAnim = gameAssets.getAnimation(run.currentWave.enemyId);
    if (activeBossAnim && activeBossAnim.frames.length > 0) {
      const frameIdx = Math.floor(elapsedSec * activeBossAnim.fps) % activeBossAnim.frames.length;
      enemyPortraitSprite.texture = activeBossAnim.frames[frameIdx];
      enemyPortraitSprite.scale.set(52 / enemyPortraitSprite.texture.width);
    } else {
      const breathe = 1 + Math.sin(elapsedSec * 2.8) * 0.045;
      enemyPortraitSprite.width = 52 * breathe;
      enemyPortraitSprite.height = 52 / breathe;
    }

    // --- Render Textured Launcher & Aiming Rune Trajectory ---
    aimArcGfx.clear();
    launcherContainer.position.set(boardSim.launchOriginX, boardSim.launchOriginY);
    launcherTurretSpr.rotation = aimAngleRad - Math.PI * 0.5;

    if (run.phase === 'AIMING' && !isStartupModalOpen() && pendingPostDropModal === null) {
      const nextOrb = run.getCurrentOrb();
      launcherGlow.visible = true;
      launcherGlow.tint = nextOrb.tintHex;
      launcherGlow.alpha = 0.42 + 0.14 * Math.sin(elapsedSec * 4.2);

      const previewTex = gameAssets.getTexture(nextOrb.id) ?? texPack.pegCrit;
      const orbDiam = nextOrb.radiusPx * 2.38;
      aimPreviewOrbSpr.texture = previewTex;
      aimPreviewOrbSpr.width = orbDiam;
      aimPreviewOrbSpr.height = orbDiam;
      aimPreviewOrbSpr.rotation = elapsedSec * 0.8;
      aimPreviewOrbSpr.visible = true;

      aimPreviewGlassSpr.width = orbDiam * 1.06;
      aimPreviewGlassSpr.height = orbDiam * 1.06;
      aimPreviewGlassSpr.visible = true;

      const pts = boardSim.computeAimPreview(aimAngleRad);
      if (pts.length > 1) {
        aimArcGfx.moveTo(boardSim.launchOriginX, boardSim.launchOriginY);
        for (const pt of pts) {
          aimArcGfx.lineTo(pt.x, pt.y);
        }
        aimArcGfx.stroke({ color: nextOrb.tintHex, width: 2.5, alpha: 0.26 });
      }

      pts.forEach((pt, idx) => {
        let mote = aimMotePool[idx];
        if (!mote) {
          mote = new Sprite(texPack.aimMote);
          mote.anchor.set(0.5);
          mote.blendMode = 'add';
          aimMotesLayer.addChild(mote);
          aimMotePool.push(mote);
        }
        const fade = Math.max(0.18, 1 - idx / pts.length);
        const pulse = 1 + 0.14 * Math.sin(elapsedSec * 6 - idx * 0.5);
        const sz = (13 - (idx / pts.length) * 4) * pulse;
        mote.position.set(pt.x, pt.y);
        mote.width = sz;
        mote.height = sz;
        mote.alpha = fade * 0.92;
        mote.rotation = elapsedSec * 1.5 + idx * 0.3;
        mote.visible = true;
      });
      for (let i = pts.length; i < aimMotePool.length; i++) {
        aimMotePool[i].visible = false;
      }
    } else {
      launcherGlow.visible = false;
      aimPreviewOrbSpr.visible = false;
      aimPreviewGlassSpr.visible = false;
      for (const mote of aimMotePool) {
        mote.visible = false;
      }
    }

    // --- Render Textured Pegs, Sockets, Halos & Squash-and-Stretch ---
    const pegs = boardSim.pegs;
    for (let i = 0; i < pegs.length; i++) {
      const peg = pegs[i];
      let rig = pegRigs[i];
      if (!rig) {
        const root = new Container();
        const glow = new Sprite(texPack.glowHalo);
        glow.anchor.set(0.5);
        glow.blendMode = 'add';
        const body = new Sprite(texPack.pegNormal);
        body.anchor.set(0.5);
        root.addChild(glow, body);
        pegsLayer.addChild(root);
        rig = { root, glow, body };
        pegRigs.push(rig);
      }

      rig.root.visible = true;
      rig.root.position.set(peg.x, peg.y);

      if (!peg.active && peg.popScale <= 1.01) {
        rig.glow.visible = false;
        rig.body.texture = texPack.pegSocket;
        const sockSize = peg.radius * 2.1;
        rig.body.width = sockSize;
        rig.body.height = sockSize;
        rig.body.alpha = 0.72;
        rig.body.rotation = 0;
        continue;
      }

      const baseDiam = peg.radius * 2.45 * peg.popScale;
      const squashRem = pegSquashTimers.get(peg.id) ?? 0;
      let sx = 1;
      let sy = 1;
      if (squashRem > 0) {
        const t = squashRem / 0.16;
        sx = 1 + 0.34 * t;
        sy = 1 - 0.26 * t;
      }

      if (peg.kind === 'crit') {
        rig.body.texture = texPack.pegCrit;
        rig.body.rotation = elapsedSec * 0.75;
        rig.glow.visible = true;
        rig.glow.tint = 0xffcf40;
        rig.glow.width = baseDiam * 2.3;
        rig.glow.height = baseDiam * 2.3;
        rig.glow.alpha = (0.34 + 0.14 * Math.sin(elapsedSec * 4.5 + peg.id)) * (peg.active ? 1 : 0.4);
      } else if (peg.kind === 'refresh') {
        rig.body.texture = texPack.pegRefresh;
        rig.body.rotation = -elapsedSec * 0.55;
        rig.glow.visible = true;
        rig.glow.tint = 0x34f596;
        rig.glow.width = baseDiam * 2.15;
        rig.glow.height = baseDiam * 2.15;
        rig.glow.alpha = (0.3 + 0.12 * Math.sin(elapsedSec * 3.8 + peg.id)) * (peg.active ? 1 : 0.4);
      } else if (peg.kind === 'bomb') {
        rig.body.texture = texPack.pegBomb;
        rig.body.rotation = Math.sin(elapsedSec * 8 + peg.id) * 0.08;
        rig.glow.visible = true;
        rig.glow.tint = 0xff495c;
        rig.glow.width = baseDiam * 2.35;
        rig.glow.height = baseDiam * 2.35;
        rig.glow.alpha = (0.36 + 0.18 * Math.sin(elapsedSec * 7 + peg.id)) * (peg.active ? 1 : 0.4);
      } else {
        rig.body.texture = texPack.pegNormal;
        rig.body.rotation = 0;
        if (squashRem > 0) {
          rig.glow.visible = true;
          rig.glow.tint = 0xc49bff;
          rig.glow.width = baseDiam * 2.0;
          rig.glow.height = baseDiam * 2.0;
          rig.glow.alpha = (squashRem / 0.16) * 0.55;
        } else {
          rig.glow.visible = false;
        }
      }

      const alpha = peg.active ? 1 : Math.max(0, (peg.popScale - 1) * 2.2);
      rig.body.alpha = alpha;
      rig.body.width = baseDiam * sx;
      rig.body.height = baseDiam * sy;
    }
    for (let i = pegs.length; i < pegRigs.length; i++) {
      pegRigs[i].root.visible = false;
    }

    // --- Render Tapered Velocity Ribbon Trails & Textured 3D Glass Orbs ---
    orbTrailsGfx.clear();
    const activeOrbIds = new Set<number>();

    let usedOrbRigs = 0;
    for (const orb of boardSim.activeOrbs) {
      activeOrbIds.add(orb.id);
      let trail = orbTrailHistory.get(orb.id);
      if (!trail) {
        trail = [];
        orbTrailHistory.set(orb.id, trail);
      }
      trail.push({ x: orb.x, y: orb.y });
      if (trail.length > 13) {
        trail.shift();
      }

      if (trail.length >= 2) {
        for (let tIdx = 1; tIdx < trail.length; tIdx++) {
          const p0 = trail[tIdx - 1];
          const p1 = trail[tIdx];
          const frac = tIdx / trail.length;
          orbTrailsGfx
            .moveTo(p0.x, p0.y)
            .lineTo(p1.x, p1.y)
            .stroke({
              color: orb.def.tintHex,
              width: Math.max(2, orb.radius * 1.65 * frac),
              alpha: 0.36 * frac,
              cap: 'round',
            });
          orbTrailsGfx
            .moveTo(p0.x, p0.y)
            .lineTo(p1.x, p1.y)
            .stroke({
              color: orb.def.tintHex === 0xffffff ? 0xffe066 : 0xffffff,
              width: Math.max(1, orb.radius * 0.62 * frac),
              alpha: 0.52 * frac,
              cap: 'round',
            });
        }
      }

      let oRig = orbRigPool[usedOrbRigs];
      if (!oRig) {
        const root = new Container();
        const glow = new Sprite(texPack.glowHalo);
        glow.anchor.set(0.5);
        glow.blendMode = 'add';
        const art = new Sprite();
        art.anchor.set(0.5);
        const glassShell = new Sprite(texPack.orbGlassShell);
        glassShell.anchor.set(0.5);
        root.addChild(glow, art, glassShell);
        orbRigsLayer.addChild(root);
        oRig = { root, glow, art, glassShell };
        orbRigPool.push(oRig);
      }

      const speed = Math.hypot(orb.vx, orb.vy);
      const speedBoost = Math.min(0.35, speed / 1800);
      const orbDiam = orb.radius * 2.42;

      oRig.root.position.set(orb.x, orb.y);
      oRig.root.visible = true;

      oRig.glow.tint = orb.def.tintHex;
      oRig.glow.width = orbDiam * (2.15 + speedBoost);
      oRig.glow.height = orbDiam * (2.15 + speedBoost);
      oRig.glow.alpha = 0.5 + speedBoost * 0.6;

      oRig.art.texture = gameAssets.getTexture(orb.def.id) ?? texPack.pegCrit;
      oRig.art.width = orbDiam;
      oRig.art.height = orbDiam;
      oRig.art.rotation = (orb.x + orb.y) * 0.028;

      oRig.glassShell.width = orbDiam * 1.06;
      oRig.glassShell.height = orbDiam * 1.06;
      oRig.glassShell.rotation = 0;

      usedOrbRigs++;
    }

    for (const trackedId of orbTrailHistory.keys()) {
      if (!activeOrbIds.has(trackedId)) {
        orbTrailHistory.delete(trackedId);
      }
    }

    for (let i = usedOrbRigs; i < orbRigPool.length; i++) {
      orbRigPool[i].root.visible = false;
    }
  });

  loadingScreen.dismiss();
}

bootstrap().catch((err) => {
  console.error('Failed to start HexDrop:', err);
  loadingScreen.showError();
});
