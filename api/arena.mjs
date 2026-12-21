/**
 * SI-STUDIO — Route serverless Vercel : proxy Arena API (PROMPT EXCELLENCE · Règle 2).
 * Lit process.env.ARENA_API_KEY / ARENA_API_BASE (jamais exposés au client).
 *
 * GET  /api/arena  -> état de configuration
 * POST /api/arena  -> { path, method?, body? } -> forward vers ARENA_API_BASE/path
 */
export const config = { runtime: 'nodejs20.x' };

const ARENA_KEY = () => (process.env.ARENA_API_KEY || '').trim();
const ARENA_BASE = () => (process.env.ARENA_API_BASE || 'https://api.arena.com/v1').trim();

function send(res, status, body) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.status(status).json(body);
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    if (req.method === 'GET') {
      return send(res, 200, {
        ok: true, service: 'arena',
        configured: Boolean(ARENA_KEY()),
        base: ARENA_BASE(),
        message: ARENA_KEY() ? 'Arena API configurée.' : 'ARENA_API_KEY manquante côté serveur.',
      });
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });

    const key = ARENA_KEY();
    if (!key) return send(res, 401, { error: 'ARENA_API_KEY manquante côté serveur (Vercel → Environment Variables).' });
    const { path, method = 'POST', body } = req.body || {};
    if (!path || typeof path !== 'string') return send(res, 400, { error: 'path requis (ex. "/v1/chat/completions").' });

    const url = `${ARENA_BASE().replace(/\/+$/, '')}${path.startsWith('/') ? '' : '/'}${path}`;
    const r = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await r.text();
    if (!r.ok) return send(res, r.status, { error: `HTTP ${r.status}`, detail: text.slice(0, 600) });
    return send(res, 200, { ok: true, raw: text });
  } catch (e) {
    return send(res, 500, { error: String((e && e.message) || e) });
  }
}
