import crypto from 'node:crypto';
import cors from 'cors';
import helmet from 'helmet';

/**
 * Express 5 security primitives. Rate-limit identity comes from Express req.ip; configure
 * trust proxy explicitly at the app boundary rather than trusting a caller-supplied header.
 */
export function buildHelmetMiddleware() {
  return helmet({
    // The current SPA uses inline SVG/KaTeX/Three.js patterns; CSP remains a separate rollout.
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });
}

function defaultCorsOrigin() {
  const configured = String(process.env.SI_STUDIO_CORS_ORIGIN || '').trim();
  if (configured) return configured;
  // Same-origin browser calls do not need CORS. Keep local development convenient;
  // Vercel production defaults to the real site rather than reflecting every origin.
  return process.env.VERCEL ? 'https://cinematics-industies.vercel.app' : '*';
}

export function buildCorsMiddleware(allowedOrigin = defaultCorsOrigin()) {
  if (allowedOrigin === '*') return cors({ origin: true, credentials: false });
  const allowList = String(allowedOrigin)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return cors({
    origin(origin, cb) {
      if (!origin || allowList.includes(origin)) return cb(null, true);
      return cb(new Error('Origin not allowed by CORS'));
    },
    credentials: false,
  });
}

export function requestContextMiddleware(req, res, next) {
  const supplied = String(req.headers['x-request-id'] || '').trim();
  const reqId = /^[A-Za-z0-9._:-]{1,128}$/.test(supplied) ? supplied : crypto.randomUUID();
  req.requestId = reqId;
  req.startedAt = Date.now();
  res.setHeader('X-Request-Id', reqId);
  next();
}

export function createRateLimiter({ windowMs = 60_000, max = 180, maxBuckets = 10_000 } = {}) {
  const safeWindowMs = Number.isFinite(windowMs) && windowMs > 0 ? windowMs : 60_000;
  const safeMax = Number.isInteger(max) && max > 0 ? max : 180;
  const bucketLimit = Number.isInteger(maxBuckets) && maxBuckets >= 100 ? maxBuckets : 10_000;
  const buckets = new Map();
  let lastSweepAt = 0;

  function sweepExpired(now) {
    if (now - lastSweepAt < safeWindowMs) return;
    lastSweepAt = now;
    for (const [key, bucket] of buckets) {
      if (now >= bucket.resetAt) buckets.delete(key);
    }
  }

  return function rateLimit(req, res, next) {
    if (req.path === '/health' || req.path.endsWith('/stream')) return next();
    const now = Date.now();
    sweepExpired(now);

    // req.ip honors the explicitly configured trusted proxy chain. Never key directly on
    // X-Forwarded-For: clients can forge it when proxy trust is disabled.
    let key = String(req.ip || req.socket?.remoteAddress || 'local').slice(0, 128);
    if (!buckets.has(key) && buckets.size >= bucketLimit) {
      sweepExpired(now);
      if (buckets.size >= bucketLimit) key = '__rate_limit_capacity__';
    }

    const bucket = buckets.get(key) || { count: 0, resetAt: now + safeWindowMs };
    if (now >= bucket.resetAt) {
      bucket.count = 0;
      bucket.resetAt = now + safeWindowMs;
    }
    bucket.count += 1;
    buckets.set(key, bucket);

    res.setHeader('X-RateLimit-Limit', String(safeMax));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, safeMax - bucket.count)));
    if (bucket.count > safeMax) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))));
      return res.status(429).json({
        ok: false,
        error: 'Rate limit exceeded. Retry shortly.',
        retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
        requestId: req.requestId || 'unknown',
      });
    }
    return next();
  };
}

export function optionalBearerAuth(apiToken = (process.env.SI_STUDIO_API_TOKEN || '').trim()) {
  return function requireBearer(req, res, next) {
    if (!apiToken) return next();
    // The workspace project API authenticates with Supabase user JWT + RLS; do not
    // make it depend on the separate optional server-to-server token.
    if (/^\/api\/v1\/workspace-projects(?:\/|$)/.test(req.path)) return next();
    // The on-demand provider probe has its own dedicated operator token.
    if (req.method === 'POST' && ['/api/ai/health', '/api/v1/ai/health'].includes(req.path)) return next();
    if (req.method === 'GET' && (req.path === '/health' || req.path === '/catalog/joints')) {
      return next();
    }
    const auth = String(req.headers.authorization || '');
    if (auth === `Bearer ${apiToken}`) return next();
    return res.status(401).json({
      ok: false,
      error: 'Missing or invalid Bearer token.',
      requestId: req.requestId || 'unknown',
    });
  };
}

export function errorBoundaryMiddleware(err, req, res, _next) {
  if (res.headersSent) return;
  const candidateStatus = Number(err?.status || err?.statusCode || 500);
  const status = Number.isInteger(candidateStatus) && candidateStatus >= 400 && candidateStatus <= 599
    ? candidateStatus
    : 500;
  const requestId = req.requestId || 'unknown';
  if (status >= 500) {
    console.error(JSON.stringify({
      level: 'error',
      event: 'http_request_failed',
      requestId,
      method: req.method,
      path: req.path,
      status,
      errorType: err?.name || 'Error',
    }));
  }
  const clientError = status < 500;
  return res.status(status).json({
    ok: false,
    requestId,
    error: clientError ? (err?.message || 'Bad Request') : 'Internal Server Error',
  });
}
