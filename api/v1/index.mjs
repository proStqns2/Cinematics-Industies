/**
 * Vercel Serverless entry point exposing the Express 5 `/api/v1/*` backend.
 * Runs live alongside the Vite 6 static SPA via `vercel.json` rewrites.
 */
import { createExpressApp } from '../../src/server/expressServer.mjs';

const app = createExpressApp({
  persistFile: null, // Read-only filesystem in Vercel serverless lambdas
  serveStatic: false,
});

export default function handler(req, res) {
  // Ensure Express always receives the `/api/v1/...` or `/api/sysml-copilot` path cleanly
  if (typeof req.url === 'string') {
    if (req.url.startsWith('/api/ai/health')) {
      req.url = req.url.replace(/^\/api\/ai\/health/, '/api/v1/ai/health');
    } else if (req.url.startsWith('/api/version')) {
      // Canary (Phase 0) : /api/version alias of /api/v1/version (R1 proof-of-deploy).
      req.url = '/api/v1/version';
    } else if (req.url.startsWith('/api/sysml-copilot')) {
      req.url = req.url.replace(/^\/api\/sysml-copilot/, '/api/v1/sysml-copilot');
    } else if (!req.url.startsWith('/api/v1')) {
      const clean = req.url.startsWith('/') ? req.url : `/${req.url}`;
      req.url = `/api/v1${clean === '/' ? '/health' : clean}`;
    }
  }
  return app(req, res);
}
