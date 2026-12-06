import crypto from 'node:crypto';
import cors from 'cors';
import helmet from 'helmet';

/**
 * Modular Express 5 security, CORS, request-ID & sliding-window rate-limit middleware.
 */
export function buildHelmetMiddleware() {
  return helmet({
    contentSecurityPolicy: false, // SPA bundle includes inline Mermaid/KaTeX/Three.js blobs
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });
}

export function buildCorsMiddleware(allowedOrigin = process.env.SI_STUDIO_CORS_ORIGIN || '*') {
  if (allowedOrigin === '*') {
    return cors({ origin: true, credentials: false });
  }
  const allowList = allowedOrigin
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return cors({
    origin(origin, cb) {
      if (!origin || allowList.includes(origin)) return cb(null, true);
      return cb(new Error(`Origin not allowed by CORS: ${origin}`));
    },
  });
}

export function requestContextMiddleware(req, res, next) {
  const reqId = req.headers['x-request-id'] || crypto.randomUUID().slice(0, 12);
  req.requestId = String(reqId);
  req.startedAt = Date.now();
  res.setHeader('X-Request-Id', req.requestId);
  res.setHeader('X-Powered-By', 'SI-Studio-Express-V6');
  next();
}

export function createRateLimiter({ windowMs = 60_000, max = 180 } = {}) {
  const buckets = new Map();
  return function rateLimit(req, res, next) {
    if (req.path === '/health' || req.path.endsWith('/stream')) return next();
    const key = String(req.headers['x-forwarded-for'] || req.ip || 'local').split(',')[0].trim();
    const now = Date.now();
    const b = buckets.get(key) || { count: 0, resetAt: now + windowMs };
    if (now > b.resetAt) {
      b.count = 0;
      b.resetAt = now + windowMs;
    }
    b.count += 1;
    buckets.set(key, b);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - b.count)));
    if (b.count > max) {
      return res.status(429).json({
        ok: false,
        error: 'Rate limit exceeded. Retry shortly.',
        retryAfterSec: Math.ceil((b.resetAt - now) / 1000),
      });
    }
    return next();
  };
}

export function optionalBearerAuth(apiToken = (process.env.SI_STUDIO_API_TOKEN || '').trim()) {
  return function requireBearer(req, res, next) {
    if (!apiToken) return next();
    if (req.method === 'GET' && (req.path === '/health' || req.path === '/catalog/joints')) {
      return next();
    }
    const auth = String(req.headers.authorization || '');
    if (auth === `Bearer ${apiToken}`) return next();
    return res.status(401).json({ ok: false, error: 'Missing or invalid Bearer token.' });
  };
}

export function errorBoundaryMiddleware(err, req, res, _next) {
  const status = Number(err?.status || err?.statusCode || 500);
  res.status(status).json({
    ok: false,
    requestId: req.requestId || 'unknown',
    error: err?.message || 'Internal Server Error',
  });
}
