/**
 * COMFYUI ASSET IMPORTER & FALLBACK ICON RENDERER
 * -----------------------------------------------
 * Loads packed Qwen Image Turbo 2.1 WebP sprites and MiniMax H3 animation sheets
 * listed in `public/assets/manifest.json` with bounded concurrency and live
 * progress callbacks so slow networks load fast and update the loading bar.
 * Logs every import step via `logProgress('ASSET_IMPORT', ...)`.
 */

import { Assets, Rectangle, Texture } from 'pixi.js';
import { logProgress } from './logger';

export interface SpriteSheetAnimationSpec {
  sheetUrl: string;
  cols: number;
  rows: number;
  frameCount: number;
  fps: number;
  videoUrl?: string;
}

export interface LoadedAnimation {
  frames: Texture[];
  fps: number;
}

export interface AssetManifest {
  generatedAt: string;
  sprites: Record<string, string>;
  animations?: Record<string, string | SpriteSheetAnimationSpec>;
}

export interface AssetLoadProgress {
  loaded: number;
  total: number;
  assetId: string;
}

export type AssetProgressCallback = (progress: AssetLoadProgress) => void;

const ASSET_LOAD_CONCURRENCY = 6;

class GameAssetRegistry {
  private readonly textures = new Map<string, Texture>();
  private readonly animations = new Map<string, LoadedAnimation>();

  public async importAllAssets(onProgress?: AssetProgressCallback): Promise<void> {
    logProgress('ASSET_IMPORT', 'Starting runtime asset manifest check', {
      manifestUrl: './assets/manifest.json',
    });

    try {
      const response = await fetch('./assets/manifest.json', { cache: 'no-cache' });
      if (!response.ok) {
        logProgress('ASSET_IMPORT', 'No external manifest found; using procedural alchemy emblems', {
          status: response.status,
        });
        return;
      }

      const manifest = (await response.json()) as AssetManifest;
      const spriteEntries = Object.entries(manifest.sprites ?? {});
      const animEntries = Object.entries(manifest.animations ?? {});
      const sheetAnimEntries = animEntries.filter(
        (entry): entry is [string, SpriteSheetAnimationSpec] => typeof entry[1] !== 'string'
      );

      logProgress(
        'ASSET_IMPORT',
        `Manifest loaded: ${spriteEntries.length} Qwen 2.1 sprites, ${animEntries.length} MiniMax H3 animation entries`,
        {
          generatedAt: manifest.generatedAt,
          spriteCount: spriteEntries.length,
          animCount: animEntries.length,
        }
      );

      const totalTasks = spriteEntries.length + sheetAnimEntries.length;
      let completedTasks = 0;
      let loadedSprites = 0;
      let loadedAnims = 0;

      const tasks: Array<() => Promise<void>> = [];

      for (const [assetId, relativePath] of spriteEntries) {
        tasks.push(async () => {
          try {
            const tex = await Assets.load<Texture>(relativePath);
            this.textures.set(assetId, tex);
            loadedSprites++;
            logProgress('ASSET_IMPORT', `Imported sprite '${assetId}'`, { path: relativePath });
          } catch (err) {
            logProgress('ASSET_IMPORT', `Failed importing '${assetId}', falling back to vector icon`, {
              path: relativePath,
              error: String(err),
            });
          } finally {
            completedTasks++;
            onProgress?.({ loaded: completedTasks, total: totalTasks, assetId });
          }
        });
      }

      for (const [animId, spec] of sheetAnimEntries) {
        tasks.push(async () => {
          try {
            const sheetTex = await Assets.load<Texture>(spec.sheetUrl);
            const cellW = Math.floor(sheetTex.width / spec.cols);
            const cellH = Math.floor(sheetTex.height / spec.rows);
            const frames: Texture[] = [];

            for (let i = 0; i < spec.frameCount; i++) {
              const gx = (i % spec.cols) * cellW;
              const gy = Math.floor(i / spec.cols) * cellH;
              frames.push(
                new Texture({
                  source: sheetTex.source,
                  frame: new Rectangle(gx, gy, cellW, cellH),
                })
              );
            }

            if (frames.length > 0) {
              this.animations.set(animId, { frames, fps: spec.fps });
              loadedAnims++;
              logProgress('ASSET_IMPORT', `Imported MiniMax H3 animation '${animId}' (${frames.length} frames)`, {
                sheetUrl: spec.sheetUrl,
                fps: spec.fps,
              });
            }
          } catch (err) {
            logProgress('ASSET_IMPORT', `Failed importing animation '${animId}'`, {
              sheetUrl: spec.sheetUrl,
              error: String(err),
            });
          } finally {
            completedTasks++;
            onProgress?.({ loaded: completedTasks, total: totalTasks, assetId: animId });
          }
        });
      }

      if (tasks.length > 0) {
        let nextIndex = 0;
        const workerCount = Math.min(ASSET_LOAD_CONCURRENCY, tasks.length);
        const workers = Array.from({ length: workerCount }, async () => {
          while (nextIndex < tasks.length) {
            const current = nextIndex++;
            await tasks[current]();
          }
        });
        await Promise.all(workers);
      }

      logProgress('ASSET_IMPORT', 'Completed runtime ComfyUI + MiniMax H3 asset import pass', {
        loadedSprites,
        loadedAnims,
      });
    } catch {
      logProgress('ASSET_IMPORT', 'Running in standalone vector-emblem mode (0 external sprites)');
    }
  }

  public getTexture(assetId: string): Texture | undefined {
    return this.textures.get(assetId);
  }

  public getAnimation(assetId: string): LoadedAnimation | undefined {
    return this.animations.get(assetId);
  }
}

export const gameAssets = new GameAssetRegistry();
