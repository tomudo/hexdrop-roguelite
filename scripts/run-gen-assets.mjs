import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const envLocalPath = path.join(rootDir, '.env.local');
let comfyPython = process.env.COMFY_PYTHON || '';

if (!comfyPython && fs.existsSync(envLocalPath)) {
  const lines = fs.readFileSync(envLocalPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/^\s*COMFY_PYTHON\s*=\s*(.+)\s*$/);
    if (match) {
      comfyPython = match[1].trim().replace(/^['"]|['"]$/g, '');
      break;
    }
  }
}

const pythonBin = comfyPython && fs.existsSync(comfyPython) ? comfyPython : 'python';
const args = ['scripts/generate-assets.py', ...process.argv.slice(2)];
const res = spawnSync(pythonBin, args, { stdio: 'inherit', cwd: rootDir });
process.exit(res.status ?? 1);
