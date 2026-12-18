const SHA_PATTERN = /^[0-9a-f]{40}$/i;
const ENVIRONMENTS = new Set(['production', 'preview', 'development']);

function cleanText(value, maxLength) {
  if (typeof value !== 'string') return 'unknown';
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLength);
  return cleaned || 'unknown';
}

/** Public, non-secret deployment metadata. `date` is the response time, not a build timestamp. */
export function createVersionPayload(env = process.env, now = new Date()) {
  const candidateSha = typeof env.VERCEL_GIT_COMMIT_SHA === 'string' ? env.VERCEL_GIT_COMMIT_SHA.trim() : '';
  const candidateEnvironment = typeof env.VERCEL_ENV === 'string' ? env.VERCEL_ENV.trim() : '';
  return {
    sha: SHA_PATTERN.test(candidateSha) ? candidateSha.toLowerCase() : 'unknown',
    branch: cleanText(env.VERCEL_GIT_COMMIT_REF, 240),
    date: now.toISOString(),
    environment: ENVIRONMENTS.has(candidateEnvironment) ? candidateEnvironment : 'unknown',
  };
}

function sendJson(req, res, status, payload) {
  res.statusCode = status;
  res.end(req.method === 'HEAD' ? undefined : JSON.stringify(payload));
}

export default function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return sendJson(req, res, 405, { error: 'method_not_allowed' });
  }

  return sendJson(req, res, 200, createVersionPayload());
}
