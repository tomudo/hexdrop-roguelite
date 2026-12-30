import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Dev-server file logger middleware:
 * Persists runtime asset-import events and major game progress milestones
 * directly into `logs/runtime-progress.log`.
 */
function fileProgressLoggerPlugin(): Plugin {
  return {
    name: 'hexdrop-file-progress-logger',
    configureServer(server) {
      server.middlewares.use('/__log_progress', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end('Method Not Allowed');
          return;
        }
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body || '{}') as {
              category?: string;
              message?: string;
              details?: unknown;
            };
            const logsDir = path.resolve(process.cwd(), 'logs');
            fs.mkdirSync(logsDir, { recursive: true });
            const logPath = path.join(logsDir, 'runtime-progress.log');
            const timestamp = new Date().toISOString();
            const detailSuffix =
              parsed.details !== undefined ? ` | ${JSON.stringify(parsed.details)}` : '';
            const line = `[${timestamp}] [${parsed.category ?? 'PROGRESS'}] ${parsed.message ?? ''}${detailSuffix}\n`;
            fs.appendFileSync(logPath, line, 'utf8');
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true }));
          } catch {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false }));
          }
        });
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [fileProgressLoggerPlugin()],
  server: {
    port: 5173,
    host: true,
  },
  build: {
    target: 'es2022',
    assetsInlineLimit: 4096,
    sourcemap: false,
  },
});
