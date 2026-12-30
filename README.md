# 🔮 HexDrop — Cursed Cauldron Roguelite

🎮 **Play Live in Browser:** **[https://tomudo.github.io/hexdrop-roguelite/](https://tomudo.github.io/hexdrop-roguelite/)**

A fast-paced **HTML5 peg-drop roguelite** built with **TypeScript** and **PixiJS v8** (`540x960` portrait-first responsive canvas) with full **English (`EN`)** and **Thai (`ภาษาไทย`)** support.

## ⚔️ Features
- **Real-Time Duel Combat (`🛡️ YOUR HP` vs `👹 ENEMY HP`):** Bounce arcane orbs across pegs to charge pending spell damage in real time, then land in `2x` / `3x` cauldron vats to fire upward spell salvos before enemies burn down your HP.
- **Synergy Drafting:** Draft from **8 specialized Orbs** and **10 passive Relics** across **7 escalating waves** culminating in **Arch-Witch Malvora**.
- **Bilingual Startup & Live Switching:** Choose **ENGLISH** or **ภาษาไทย** on launch or switch anytime mid-run.
- **Built-In Auto-Player & Monte Carlo Balance Suite:** Test live with the in-game `🤖 1x / 4x⚡` bot (`A` key) or simulate hundreds of 120 Hz physics runs via `npm run test-balance`.
- **Reproducible ComfyUI Asset Pipeline:** Includes 6 saved ComfyUI workflows (`workflows/`) for **Qwen Image Turbo 2.1** static sprites and **MiniMax H3** boss animations.

## 🚀 Quick Start (Local Development)

```bash
npm install
npm run dev
```

## 🛠️ Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start Vite local development server |
| `npm run build` | Type-check (`tsc`) and build production web bundle into `dist/` |
| `npm run preview` | Preview the built `dist/` bundle locally |
| `npm run test-balance` | Run headless 360-run Monte Carlo balance benchmark |
| `npm run deploy` | Build `dist/` and publish directly to the `gh-pages` branch |

## 🌐 Public Web Deployment (GitHub Pages)

1. Push this repository to GitHub (`main` branch).
2. In your GitHub repository, open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions** (the included `.github/workflows/deploy-pages.yml` workflow builds and publishes automatically), **or** run `npm run deploy` to publish via the `gh-pages` branch.
