# HexDrop: Physics Pachinko Roguelite (HTML5 + ComfyUI)

## Goal
Build a fast-loading (< 3 MB), viral HTML5 physics-pachinko roguelite where players drop enchanted orbs through synergy pegboards to defeat bosses, powered by reproducible ComfyUI static art and WebGL shader juice.

## Tech Stack & MVP Scope
- **Stack:** Vite + TypeScript + PixiJS v8 (WebGL2 batching & GLSL shaders) + lightweight deterministic 2D circle-peg physics + WebAudio synth SFX.
- **MVP Scope:** 1 playable Act (6 waves + 1 Boss), 8 orb types, 10 synergy relics, Daily Seed mode with 1-click emoji share, portrait-first 9:16 responsive layout.
- **Structure:**
  - `src/config/` (`gameConfig.ts` — single human-readable source of truth for all tuning)
  - `src/core/` (`rng.ts`, `state.ts`, `logger.ts`)
  - `src/physics/` (`board.ts`, `collision.ts`)
  - `src/game/` (`combat.ts`, `orbs.ts`, `relics.ts`)
  - `src/vfx/` (`foilShader.ts`, `juice.ts`, `sfx.ts`)
  - `public/assets/` (`manifest.json`, packed Qwen 2.1 `.webp` sprites + MiniMax H3 `.webm` & `_sheet.webp`)
  - `workflows/` (`style_ref_qwen21.json`, `orb_icons.json`, `relic_icons.json`, `boss_portraits.json`, `cauldron_bg.json`, `boss_anim_minimax_h3.json`)
  - `scripts/` (`generate-assets.py`, `pack-assets.mjs`)
  - `PROGRESS.md` (persistent milestone & asset-import progress log)

## Engineering & Logging Standards (Mandatory)
- **Human-Readable Code:** Keep modules small, self-documenting, and clearly commented with explicit TypeScript interfaces—avoid clever one-liners or magic numbers.
- **Easy Future Configuration:** Isolate all gameplay balance, physics constants, peg layouts, bucket multipliers, orb/relic stats, enemy waves, and VFX/audio tuning inside `src/config/gameConfig.ts` so future balancing requires zero engine code edits.
- **Mandatory Progress File Logging:** Always append a timestamped entry to `PROGRESS.md` (and `logs/import-progress.log` during CLI asset/data imports) whenever important build milestones, task completions, or ComfyUI asset import steps occur.

## Tasks
- [x] **Task 1: Scaffold Vite + PixiJS v8 shell** — Initialize `package.json`, `tsconfig.json`, `index.html` (`touch-action: none`), and responsive 9:16 stage with first-tap `AudioContext` unlock -> **Verify:** `npm run dev` renders a 60 FPS scaled board on desktop and mobile viewport with zero console errors.
- [x] **Task 2: Deterministic RNG & peg physics** — Create seeded PRNG (`mulberry32`) in `src/core/rng.ts` and circle-vs-peg collision + cauldron multiplier buckets + anti-stuck nudge in `src/physics/board.ts` -> **Verify:** Dropping an orb from the exact same aim angle and seed produces the exact same bounce count and bucket landing.
- [x] **Task 3: Combat loop & enemy intents** — Implement `src/game/combat.ts` with orb queue, peg charge buildup, crit/refresh pegs, player HP, and 6 enemy waves + 1 Act Boss -> **Verify:** Completing a drop resolves damage, advances enemy attack turns, and triggers win/loss states.
- [x] **Task 4: Roguelite draft & synergy hooks** — Add post-combat 1-of-3 card/orb draft (`src/config/gameConfig.ts`, `src/game/combat.ts`) with 8 orbs (Vampire, Bomb, Split, Lightning, etc.) and 10 bounce-triggered relics -> **Verify:** Drafting a relic + matching orb visibly triggers chain multipliers in the live damage counter.
- [x] **Task 5: Qwen Image Turbo 2.1 + MiniMax H3 reproducible pipeline** — Save 6 workflow graphs under `workflows/` (`style_ref_qwen21.json`, `orb_icons.json`, `relic_icons.json`, `boss_portraits.json`, `cauldron_bg.json`, `boss_anim_minimax_h3.json`) with exact seeds, prompts, and reference filenames; automate exterior-border flood-fill RGBA cutouts, Lanczos WebP packing, and MiniMax H3 4x4 animation sheet extraction via `scripts/generate-assets.py` & `scripts/pack-assets.mjs` -> **Verify:** Every asset in `public/assets/manifest.json` maps to a saved workflow JSON in `workflows/`, logs to `logs/import-progress.log` + `PROGRESS.md`, and stays < 2 MB.
- [x] **Task 6: WebGL shader & audio juice** — Add rarity foil/holo shimmer (`src/vfx/foilShader.ts`), 42ms crit hit-stop, trauma screen-shake, elastic peg pop tweens, and rising-pitch WebAudio chimes (`src/vfx/sfx.ts`) -> **Verify:** A 15-peg chain escalates audio pitch cleanly and renders holo cards at 60 FPS.
- [x] **Task 7: Daily Seed mode & viral share UI** — Build HUD, Daily Seed toggle (`YYYY-MM-DD` seed), and post-run summary modal with 1-click clipboard emoji summary -> **Verify:** Clicking "Copy Emoji Result to Share" copies formatted seed, floor, max combo, and emoji grid to clipboard.
- [x] **Task 8: Web portal bundle audit** — Configure `vite.config.ts` production minification, run `npm run build`, and test cold load -> **Verify:** `dist/` total size is ~651 kB (< 3 MB) and reaches playable first orb drop in < 2 seconds.

## Done When
- [x] Full 6-wave + Boss run is playable start-to-finish in browser (mouse & touch).
- [x] All ComfyUI workflow JSONs are saved under `workflows/` with exact seeds, prompts, and reference filenames, with automatic file logging on import.
- [x] Production `dist/` bundle is under 3 MB with working Daily Seed sharing.
