# HexDrop — Project & Import Progress Log

All major implementation milestones, configuration updates, and ComfyUI/asset import runs are recorded chronologically in this file.

---

## [2026-12-28 11:27 +07:00] Plan Updated & Scaffolding Started
- **Status:** In Progress
- **Details:**
  - Added mandatory engineering standards to `pachinko-roguelite-plan.md`: human-readable modular code, centralized tuning in `src/config/gameConfig.ts`, and persistent file logging on all important milestones and import events.
  - Scaffolding Task 1 (Vite + TypeScript + PixiJS v8 shell) and centralized `src/config/gameConfig.ts`.

## [2026-12-28T04:39:04.313Z] Asset Import & Workflow Verification
- **Workflows Verified:** 4 files (17 seeded asset specs in `workflows/`)
- **External Sprites Imported:** 0 (manifest updated at `public/assets/manifest.json`)
- **Detailed Log:** Recorded in `logs/import-progress.log`

## [2026-12-28 11:42 +07:00] MVP Prototype Built & Production Bundle Verified
- **Status:** Completed Tasks 1–8 (Playable Vertical Slice + ComfyUI Pipeline)
- **Details:**
  - Implemented centralized human-readable tuning in `src/config/gameConfig.ts` (physics, board layout, 8 orbs, 6 relics, 7 enemy/boss waves, audio/juice).
  - Implemented file-backed progress & asset-import logging (`scripts/pack-assets.mjs` -> `logs/import-progress.log` + `PROGRESS.md`, and Vite dev middleware -> `logs/runtime-progress.log`).
  - Built deterministic `mulberry32` RNG, 120 Hz circle-peg physics, synergy combat & 1-of-3 rarity foil draft, procedural WebAudio chimes, and Daily Seed emoji share.
  - Verified `npm run build` (`tsc && vite build`): 0 TypeScript errors, total `dist/` bundle ~651 kB (~197 kB gzipped), well below the 3 MB web portal budget.

## [2026-12-28T04:44:02.077Z] Asset Import & Workflow Verification
- **Workflows Verified:** 4 files (21 seeded asset specs in `workflows/`)
- **External Sprites Imported:** 0 (manifest updated at `public/assets/manifest.json`)
- **Detailed Log:** Recorded in `logs/import-progress.log`

## [2026-12-28T06:07:16+00:00] ComfyUI Batch Generation Run (Qwen Image Turbo 2.1 + MiniMax H3)
- **Stage Executed:** `style`
- **Qwen 2.1 Sprites Exported This Run:** 0
- **MiniMax H3 Boss Animation Exported:** Cached/Skipped
- **Audit Log:** `logs/import-progress.log`

## [2026-12-28T06:07:16.235Z] Asset Import & Workflow Verification
- **Workflows Verified:** 6 files (28 seeded asset specs in `workflows/`)
- **External Assets Imported:** 0 files (0 KB total in `public/assets/`)
- **Detailed Log:** Recorded in `logs/import-progress.log`

## [2026-12-28T06:38:34+00:00] ComfyUI Batch Generation Run (Qwen Image Turbo 2.1 + MiniMax H3)
- **Stage Executed:** `qwen`
- **Qwen 2.1 Sprites Exported This Run:** 10
- **MiniMax H3 Boss Animation Exported:** Cached/Skipped
- **Audit Log:** `logs/import-progress.log`

## [2026-12-28T06:38:34.897Z] Asset Import & Workflow Verification
- **Workflows Verified:** 6 files (28 seeded asset specs in `workflows/`)
- **External Assets Imported:** 10 files (279 KB total in `public/assets/`)
- **Detailed Log:** Recorded in `logs/import-progress.log`

## [2026-12-28T11:22:30.761Z] Asset Import & Workflow Verification
- **Workflows Verified:** 6 files (28 seeded asset specs in `workflows/`)
- **External Assets Imported:** 10 files (279 KB total in `public/assets/`)
- **Detailed Log:** Recorded in `logs/import-progress.log`

## [2026-12-28T11:48:27+00:00] ComfyUI Batch Generation Run (Qwen Image Turbo 2.1 + MiniMax H3)
- **Stage Executed:** `minimax`
- **Qwen 2.1 Sprites Exported This Run:** 0
- **MiniMax H3 Boss Animation Exported:** Yes
- **Audit Log:** `logs/import-progress.log`

## [2026-12-28T11:48:28.287Z] Asset Import & Workflow Verification
- **Workflows Verified:** 6 files (28 seeded asset specs in `workflows/`)
- **External Assets Imported:** 12 files (619 KB total in `public/assets/`)
- **Detailed Log:** Recorded in `logs/import-progress.log`

## [2026-12-28T12:14:05+00:00] ComfyUI Batch Generation Run (Qwen Image Turbo 2.1 + MiniMax H3)
- **Stage Executed:** `qwen`
- **Qwen 2.1 Sprites Exported This Run:** 16
- **MiniMax H3 Boss Animation Exported:** Cached/Skipped
- **Audit Log:** `logs/import-progress.log`

## [2026-12-28T12:14:05.836Z] Asset Import & Workflow Verification
- **Workflows Verified:** 6 files (28 seeded asset specs in `workflows/`)
- **External Assets Imported:** 28 files (906 KB total in `public/assets/`)
- **Detailed Log:** Recorded in `logs/import-progress.log`

## [2026-12-28 20:38 +07:00] Visual Appeal, Procedural Object Textures & Typography Upgrade
- **Status:** Completed & Verified
- **Details:**
  - Added `src/vfx/proceduralTextures.ts` for 2x-supersampled crystalline and metallic pegs, recessed bronze peg sockets, 3D glass orb shells, riveted bucket bumper caps, and rotating arcane astrolabe launcher.
  - Upgraded `src/vfx/juice.ts` and `src/main.ts` with pooled additive glow halos, tapered orb motion ribbons, directional star-flare bursts, expanding shockwave rings, peg squash-and-stretch, and multi-layered lightning arcs.
  - Boosted typography sizes, dark outlines, drop shadows, 2x glyph resolution, and foil-isolated draft card text across all HUD, board, and modal views.

## [2026-12-28 21:01 +07:00] English / Thai (EN / ไทย) Localization Added
- **Status:** Completed & Verified
- **Details:**
  - Added `src/core/i18n.ts` with full English and Thai translations for HUD controls, 7 enemy/boss waves, 8 orbs, 10 relics, combat callouts, draft badges, and shareable end-of-run summaries (persisted in `localStorage`).
  - Added dual `EN` / `ไทย` selector pills in the top header bar above modal overlays so language switches take effect live during gameplay, Draft picks, and Victory/Defeat screens.
  - Configured `Noto Sans Thai` + system Thai font fallbacks and glyph `padding` so upper Thai tone marks and lower vowels render without clipping.

## [2026-12-28 22:08 +07:00] Instant Player-Goal Onboarding & Homing Combat Bolts
- **Status:** Completed & Verified
- **Details:**
  - Added a 1-screen bilingual (`EN` / `ไทย`) Quick-Start Goal & Peg Legend Card on first visit (`hexdrop_seen_intro` in `localStorage`) plus a persistent top-bar `?` help button.
  - Added curved homing spell bolts (`JuiceManager.spawnCombatBolt`) flying from the landing cauldron vat into the monster portrait (and crimson enemy counter-attack bolts to player HP) so Drop #1 visually teaches the combat loop.
  - Added a 7-node visual boss progress track (`6` wave pips + `💀` boss node), a Drop-1 goal banner, and an urgent pulsing warning badge when an enemy attacks on the next drop.

## [2026-12-29 04:15 +07:00] Real-Time Enemy Attacks, Live Item Callouts & Draft Impact Previews Verified
- **Status:** Completed & Production Build Verified
- **Details:**
  - Upgraded combat (`src/game/combat.ts`) and renderer (`src/main.ts`) with real-time enemy attack timers, visceral player damage flash and HP bar animations, live Orb/Relic trigger callouts (`ItemTriggerEvent`), and explicit Before -> After stat impact breakdowns on the Draft screen (`EN` / `ไทย`).
  - Fixed `DraftChoice` fallback typing in `src/game/combat.ts` when all relics are owned.
  - Confirmed all 28 reproducible ComfyUI asset specs (26 Qwen Image Turbo 2.1 WebP sprites + master style sheet + MiniMax H3 4x4 sprite sheet & WebM loop) are imported in `public/assets/manifest.json` (`906 KB` total) and `npm run build` (`tsc && vite build`) succeeds with 0 errors.

## [2026-12-29 04:50 +07:00] Auto-Player Balance Tester (Headless Monte Carlo + Live Visual Bot)
- **Status:** Completed & Verified (600-Run Suite + 0-Error Build)
- **Details:**
  - Added `src/game/autoPlayer.ts` with 3 configurable skill profiles (`novice`, `tactical`, `master`) covering reaction delays, trajectory/clone-physics lookahead, and synergy-aware upgrade drafting.
  - Added `src/game/balanceRunner.ts` and `scripts/test-balance.mjs` (`npm run test-balance`) to run hundreds of seeded 120 Hz runs, logging full telemetry and tuning diagnostics to `logs/balance-report.log`, `logs/balance-report.json`, and `logs/import-progress.log`.
  - Added live visual Auto-Play toggle (`🤖 AUTO` -> `🤖 1x` -> `🤖 4x⚡`, hotkey `A`, or `?autoplay=1` / `?autoplay=4x`) in `src/main.ts` (`EN` / `ไทย`).
  - Baseline 600-run simulation results: **Novice 24.0% WR**, **Tactical 62.5% WR**, **Master 89.0% WR** (`1.05–1.42` drops/wave).
  - Calibrated multi-drop balance pass (`src/config/gameConfig.ts` + `src/core/i18n.ts`): scaled Wave 1–7 HP (`340 -> 2,150 HP`), player `startingMaxHp` (`60 -> 80`), real-time enemy damage (`5 -> 11`), and Legendary relic parity (`Astral Astrolabe +20`, `Sunburst Crown +0.50x`).
  - Verified 360-run calibrated benchmark (`32.6s`): **Novice 6.7% WR**, **Tactical 36.7% WR**, **Master 74.2% WR**, with **2.10–3.47 drops per wave** and **~112s** average run duration.

## [2026-12-29 06:12 +07:00] Combat HUD Split (`YOUR HP` vs `ENEMY HP`) & Visual Attack Teaching Loop
- **Status:** Completed & Verified (0-Error Production Build)
- **Details:**
  - Split the crowded single header into a color-coded **Duel Combat Arena**: Left Emerald Card (**`🛡️ YOUR HP (YOU)`**, Hero Caster medallion, green HP bar with smooth hurt drain, and **`🔮 Your Orb`** queue) vs Right Crimson Card (**`👹 ENEMY HP • W1/7`**, Monster medallion, red HP bar, and directional **`⬅️ Hits YOU: -X HP in Ys`** countdown).
  - Added **Live Gold Pending-Damage Preview** directly inside the **`👹 ENEMY HP`** bar + floating **`⚡ -DMG`** tag that grows in real time as pegs are struck.
  - Added per-peg **`+⚔️`** floating charge numbers and fast **Energy Charge Wisps** (`spawnChargeWisp`) flying from hit pegs into **`👹 ENEMY HP`**.
  - Added an explicit **`🚀 ATTACK VATS: LAND HERE TO MULTIPLY & BLAST 👹 ENEMY HP! ⬆️`** banner over the bottom vats, an early Wave 1 **`👆 MOVE TO AIM • TAP PEGBOARD TO SHOOT!`** prompt, pre-impact HP hold (`visualEnemyHpHold`), and a multi-bolt vat-to-enemy spell salvo with Enemy recoil/flash.

## [2026-12-29 06:45 +07:00] Startup Choose Language Screen (`ENGLISH` / `ภาษาไทย`) & Live Reload
- **Status:** Completed & Verified
- **Details:**
  - Added `showLanguageSelectOverlay` in `src/main.ts` so starting the game immediately displays a dedicated **Choose Language (`ENGLISH` / `ภาษาไทย`)** startup interface with an optional How-to-Play guide toggle (`hexdrop_seen_intro_v2`).
  - Paused real-time enemy attack timers and board aim/shoot inputs via `isStartupModalOpen()` until the player selects their language and starts the run.

## [2026-12-30 09:10 +07:00] Public GitHub Pages Deployment & GoatCounter Analytics
- **Status:** Completed & Deployed Live
- **Details:**
  - Published repository to `https://github.com/tomudo/hexdrop-roguelite` with automated GitHub Actions Pages CI/CD (`https://tomudo.github.io/hexdrop-roguelite/`).
  - Integrated GoatCounter (`https://udosat.goatcounter.com/count` via `count.js`) in `index.html` and added `src/core/analytics.ts` + `GAME_CONFIG.analytics` for human-only gameplay funnel events (`start-en`/`start-th`, `wave-clear-w1..6`, `run-victory`, `run-defeat-w1..7`, `share-summary`, `play-again`) plus optional on-screen visitor counter badge.
