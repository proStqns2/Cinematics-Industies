/**
 * SI-STUDIO — Route serverless Vercel : proxy Gemini / Arena (PROMPT EXCELLENCE · Règle 2).
 *
 * La clé API NE QUITTE JAMAIS LE SERVEUR : on lit process.env.GEMINI_API_KEY
 * (Google AI Studio / Vertex AI Express) OU process.env.ARENA_API_KEY (clé AQ.*).
 * Aucune clé dans le client ni dans le dépôt. Le client appelle /api/gemini.
 *
 * GET  /api/gemini  -> test de la clé (statut HTTP exact 401/403/429…)
 * POST /api/gemini  -> { prompt, model?, systemInstruction?, temperature?, expectJson?, imageDataUrl? }
 */
export const config = { runtime: 'nodejs20.x' };

const GEMINI_KEY = () => (process.env.GEMINI_API_KEY || '').trim();
const ARENA_KEY = () => (process.env.ARENA_API_KEY || '').trim();
const ARENA_BASE = () => (process.env.ARENA_API_BASE || 'https://api.arena.com/v1').trim().replace(/\/+$/, '');
const GEMINI_MODEL = () => (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim();

function send(res, status, body) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.status(status).json(body);
}

// Test réel de la clé (Règle 2 : afficher l'erreur HTTP exacte, jamais simuler).
async function probeKey() {
  const gk = GEMINI_KEY();
  const ak = ARENA_KEY();
  if (gk) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(gk)}&pageSize=1`);
      const txt = await r.text();
      if (r.ok) return { configured: true, statusCode: r.status, surface: 'ai-studio', message: 'Clé Gemini valide (ai-studio).' };
      return { configured: false, statusCode: r.status, surface: 'ai-studio', message: `HTTP ${r.status} : ${txt.slice(0, 240)}` };
    } catch (e) {
      return { configured: false, statusCode: null, surface: 'ai-studio', message: String((e && e.message) || e) };
    }
  }
  if (ak) {
    return { configured: true, statusCode: null, surface: 'arena', message: "Clé Arena (AQ.*) détectée — génération via le proxy Arena." };
  }
  return { configured: false, statusCode: null, message: "GEMINI_API_KEY (ou ARENA_API_KEY) non définie côté serveur (Vercel → Settings → Environment Variables)." };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    if (req.method === 'GET') {
      const probe = await probeKey();
      return send(res, 200, { ok: true, service: 'gemini', ...probe });
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });

    const { prompt, model, systemInstruction, temperature = 0.7, expectJson = false, imageDataUrl } = req.body || {};
    if (!prompt || typeof prompt !== 'string') return send(res, 400, { error: 'prompt requis (string).' });

    const gk = GEMINI_KEY();
    const ak = ARENA_KEY();

    // --- Surface Google AI Studio / Vertex Express ---
    if (gk) {
      const m = (model || GEMINI_MODEL()).trim();
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(gk)}`;
      const parts = [{ text: prompt }];
      if (imageDataUrl && typeof imageDataUrl === 'string' && imageDataUrl.includes(',')) {
        parts.push({ inlineData: { mimeType: 'image/png', data: imageDataUrl.split(',')[1] } });
      }
      const body = { contents: [{ role: 'user', parts }], generationConfig: { temperature: Number(temperature) || 0.7 } };
      if (systemInstruction) body.systemInstruction = { parts: [{ text: systemInstruction }] };
      if (expectJson) body.generationConfig.responseMimeType = 'application/json';
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const text = await r.text();
      if (!r.ok) return send(res, r.status, { error: `HTTP ${r.status}`, detail: text.slice(0, 600) });
      return send(res, 200, { ok: true, model: m, surface: 'ai-studio', raw: text });
    }

    // --- Repli Arena (clé AQ.*) : compatible OpenAI /chat/completions ---
    if (ak) {
      const m = (model || 'gpt-4o-mini').trim();
      const messages = [];
      if (systemInstruction) messages.push({ role: 'system', content: systemInstruction });
      messages.push({ role: 'user', content: prompt });
      const r = await fetch(`${ARENA_BASE()}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ak}` },
        body: JSON.stringify({ model: m, messages, temperature: Number(temperature) || 0.7, response_format: expectJson ? { type: 'json_object' } : undefined }),
      });
      const text = await r.text();
      if (!r.ok) return send(res, r.status, { error: `HTTP ${r.status}`, detail: text.slice(0, 600) });
      return send(res, 200, { ok: true, model: m, surface: 'arena', raw: text });
    }

    return send(res, 401, { error: "Aucune clé serveur (GEMINI_API_KEY / ARENA_API_KEY) configurée côté Vercel." });
  } catch (e) {
    return send(res, 500, { error: String((e && e.message) || e) });
  }
}
