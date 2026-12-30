/**
 * COMFYUI WORKFLOW AUDITOR & ASSET IMPORT PACKER
 * ----------------------------------------------
 * 1. Validates every JSON in `workflows/` has exact seeds, prompts, and reference filenames.
 * 2. Scans `raw_comfy_exports/` and imports `.webp` / `.webm` / `.png` assets into `public/assets/`.
 * 3. Generates `public/assets/manifest.json` with separate `sprites` and `animations` registries.
 * 4. ALWAYS appends timestamped import progress to `logs/import-progress.log` and `PROGRESS.md`.
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const WORKFLOWS_DIR = path.join(ROOT, 'workflows');
const RAW_EXPORTS_DIR = path.join(ROOT, 'raw_comfy_exports');
const PUBLIC_ASSETS_DIR = path.join(ROOT, 'public', 'assets');
const LOGS_DIR = path.join(ROOT, 'logs');
const IMPORT_LOG_FILE = path.join(LOGS_DIR, 'import-progress.log');
const PROGRESS_MD_FILE = path.join(ROOT, 'PROGRESS.md');

fs.mkdirSync(PUBLIC_ASSETS_DIR, { recursive: true });
fs.mkdirSync(LOGS_DIR, { recursive: true });

function appendImportLog(message) {
  const line = `[${new Date().toISOString()}] [ASSET_IMPORT] ${message}\n`;
  fs.appendFileSync(IMPORT_LOG_FILE, line, 'utf8');
  console.log(line.trim());
}

appendImportLog('Starting ComfyUI workflow audit and asset import run...');

// 1. Validate workflows/
const workflowFiles = fs.existsSync(WORKFLOWS_DIR)
  ? fs.readdirSync(WORKFLOWS_DIR).filter((f) => f.endsWith('.json')).sort()
  : [];

let verifiedSpecs = 0;
for (const file of workflowFiles) {
  const fullPath = path.join(WORKFLOWS_DIR, file);
  const data = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  const meta = data._meta_reproducibility;
  if (!meta || !Array.isArray(meta.reference_filenames) || !Array.isArray(meta.batch_catalog)) {
    throw new Error(`Workflow ${file} is missing _meta_reproducibility reference_filenames or batch_catalog!`);
  }
  for (const item of meta.batch_catalog) {
    if (typeof item.seed !== 'number' || !item.prompt || !item.asset_id) {
      throw new Error(`Workflow ${file} entry '${item.asset_id}' is missing exact seed or prompt!`);
    }
    verifiedSpecs++;
  }
  appendImportLog(`Verified workflow ${file} (${meta.batch_catalog.length} reproducible asset specs)`);
}

// 2. Import sprites and animations from raw_comfy_exports/
const sprites = {};
const animations = {};
let importedFilesCount = 0;
let totalBytes = 0;

if (fs.existsSync(RAW_EXPORTS_DIR)) {
  const rawFiles = fs
    .readdirSync(RAW_EXPORTS_DIR)
    .filter((f) => (f.endsWith('.webp') || f.endsWith('.webm')) && !f.endsWith('_ref.png'))
    .sort();

  for (const rawFile of rawFiles) {
    const parsed = path.parse(rawFile);
    const assetId = parsed.name;
    const srcPath = path.join(RAW_EXPORTS_DIR, rawFile);
    const destPath = path.join(PUBLIC_ASSETS_DIR, rawFile);
    fs.copyFileSync(srcPath, destPath);
    const sizeBytes = fs.statSync(destPath).size;
    totalBytes += sizeBytes;
    importedFilesCount++;

    if (parsed.ext === '.webm') {
      animations[assetId] = `./assets/${rawFile}`;
    } else if (assetId.endsWith('_sheet')) {
      const baseId = assetId.replace(/_sheet$/, '');
      animations[baseId] = {
        sheetUrl: `./assets/${rawFile}`,
        cols: 4,
        rows: 4,
        frameCount: 16,
        fps: 12,
        videoUrl: animations[`${baseId}_anim`] ?? `./assets/${baseId}_anim.webm`,
      };
    } else {
      sprites[assetId] = `./assets/${rawFile}`;
    }

    appendImportLog(`Imported '${rawFile}' -> public/assets/${rawFile} (${(sizeBytes / 1024).toFixed(1)} KB)`);
  }
} else {
  appendImportLog('No raw_comfy_exports/ directory yet; writing clean manifest for vector fallback.');
}

// 3. Write manifest.json
const manifest = {
  generatedAt: new Date().toISOString(),
  verifiedWorkflowCount: workflowFiles.length,
  verifiedAssetSpecs: verifiedSpecs,
  totalBundleKB: Math.round(totalBytes / 1024),
  sprites,
  animations,
};
fs.writeFileSync(path.join(PUBLIC_ASSETS_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
appendImportLog(
  `Wrote public/assets/manifest.json (${Object.keys(sprites).length} sprites, ${Object.keys(animations).length} animation entries, ${manifest.totalBundleKB} KB total).`
);

// 4. Append milestone entry to PROGRESS.md
const mdEntry = [
  '',
  `## [${new Date().toISOString()}] Asset Import & Workflow Verification`,
  `- **Workflows Verified:** ${workflowFiles.length} files (${verifiedSpecs} seeded asset specs in \`workflows/\`)`,
  `- **External Assets Imported:** ${importedFilesCount} files (${manifest.totalBundleKB} KB total in \`public/assets/\`)`,
  `- **Detailed Log:** Recorded in \`logs/import-progress.log\``,
  '',
].join('\n');
fs.appendFileSync(PROGRESS_MD_FILE, mdEntry, 'utf8');
