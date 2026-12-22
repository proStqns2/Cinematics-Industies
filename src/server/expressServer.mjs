/**
 * SI-Studio V6 — Production Modular Express 5 Backend Server
 * Author: RYAD YAZIDI (Cinematics Industries)
 *
 * Run locally:
 *   npm run api:express
 *   PORT=8787 GEMINI_API_KEY=... node src/server/expressServer.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import {
  buildCorsMiddleware,
  buildHelmetMiddleware,
  createRateLimiter,
  errorBoundaryMiddleware,
  optionalBearerAuth,
  requestContextMiddleware,
} from './middleware/security.mjs';
import { createV1ExpressRouter } from './routes/v1ExpressRouter.mjs';

export function createExpressApp(options = {}) {
  const app = express();
  app.disable('x-powered-by');
  const env = options.env || process.env;
  const proxyHopsValue = options.trustProxyHops ?? env.TRUST_PROXY_HOPS ?? (env.VERCEL ? 1 : 0);
  const proxyHops = Number(proxyHopsValue);
  // Never enable Express' broad `trust proxy: true`; trust only a bounded hop count.
  if (Number.isInteger(proxyHops) && proxyHops > 0 && proxyHops <= 3) {
    app.set('trust proxy', proxyHops);
  }
  app.use(requestContextMiddleware);
  app.use(buildHelmetMiddleware());
  app.use(buildCorsMiddleware(options.corsOrigin));
  app.use(express.json({ limit: '16mb' }));
  app.use(createRateLimiter(options.rateLimit));
  app.use(optionalBearerAuth(options.apiToken));

  const v1 = createV1ExpressRouter({
    persistFile: options.persistFile,
    geminiApiKey: options.geminiApiKey,
    aiRateLimitMax: options.aiRateLimitMax,
    customCopilotFetchImpl: options.customCopilotFetchImpl,
    env,
    createSupabaseClient: options.createSupabaseClient,
    resolveSupabaseContext: options.resolveSupabaseContext,
  });
  app.use('/api/v1', v1);
  // Convenience aliases matching /api/health and /api/sysml-copilot
  app.get('/api/health', (req, res, next) => {
    req.url = '/health';
    v1(req, res, next);
  });
  app.post('/api/sysml-copilot', (req, res, next) => {
    req.url = '/sysml-copilot';
    v1(req, res, next);
  });
  app.post('/api/ai/health', (req, res, next) => {
    req.url = '/ai/health';
    v1(req, res, next);
  });
  // Canary (Phase 0) alias so /api/version works in the standalone server too.
  app.get('/api/version', (req, res, next) => {
    req.url = '/version';
    v1(req, res, next);
  });

  // Optional built Vite SPA static serving when SERVE_STATIC=1
  if (options.serveStatic) {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('/{*splat}', (req, res, next) => {
        // Never let the SPA fallback mask unknown /api routes — let them 404.
        if (req.path.startsWith('/api/')) return next();
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.use(errorBoundaryMiddleware);
  return app;
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const PORT = Number(process.env.PORT || 8787);
  const HOST = process.env.HOST || '0.0.0.0';
  const persistFile =
    process.env.SI_STUDIO_STORE_FILE || path.resolve(process.cwd(), '.si-studio-express-store.json');
  const app = createExpressApp({
    persistFile,
    serveStatic: process.env.SERVE_STATIC === '1',
  });
  app.listen(PORT, HOST, () => {
    console.log(`[SI-Studio Express 5] listening on http://${HOST}:${PORT}/api/v1/health`);
  });
}
