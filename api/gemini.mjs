/**
 * SI-STUDIO — Route serverless Vercel : proxy Gemini (PROMPT EXCELLENCE · Règle 2).
 *
 * La clé API NE QUITTE JAMAIS LE SERVEUR : on lit process.env.GEMINI_API_KEY.
 * Aucune clé dans le client ni dans le dépôt. Le client appelle /api/gemini.
 *
 * GET  /api/gemini            -> test de la clé (statut HTTP exact 401/403/429…)
 * POST /api/gemini            -> génération { prompt, model?, systemInstruction?, temperature?, expectJson?, imageDataUrl? }
 */
export const config = { runtime: 'nodejs20.x' };

const KEY = () => (process.env.GEMINI_API_KEY || '').trim();
const MODEL = () => (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim();

function send(res, status, body) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.status(status).json(body);
}

// Test réel de la clé (Règle 2 : afficher l'erreur HTTP exacte, jamais simuler).
async function probeKey() {
  const key = KEY();
  if (!key) {
    return { configured: false, statusCode: null, message: "GEMINI_API_KEY non définie côté serveur (Vercel → Settings → Environment Variables)." };
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}&pageSize=1`;
  try {
    const r = await fetch(url);
    const txt = await r.text();
    if (r.ok) return { configured: true, statusCode: r.status, surface: 'ai-studio', message: 'Clé Gemini valide (ai-studio).' };
    return { configured: false, statusCode: r.status, surface: 'ai-studio', message: `HTTP ${r.status} : ${txt.slice(0, 240)}` };
  } catch (e) {
    return { configured: false, statusCode: null, message: String((e && e.message) || e) };
  }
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

    const key = KEY();
    if (!key) {
      return send(res, 401, { error: "GEMINI_API_KEY manquante côté serveur. Ajoutez-la dans Vercel (Variables d'environnement)." });
    }
    const { prompt, model, systemInstruction, temperature = 0.7, expectJson = false, imageDataUrl } = req.body || {};
    if (!prompt || typeof prompt !== 'string') return send(res, 400, { error: 'prompt requis (string).' });

    const m = (model || MODEL()).trim();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(key)}`;
    const parts = [{ text: prompt }];
    if (imageDataUrl && typeof imageDataUrl === 'string' && imageDataUrl.includes(',')) {
      parts.push({ inlineData: { mimeType: 'image/png', data: imageDataUrl.split(',')[1] } });
    }
    const body = {
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: Number(temperature) || 0.7 },
    };
    if (systemInstruction) body.systemInstruction = { parts: [{ text: systemInstruction }] };
    if (expectJson) body.generationConfig.responseMimeType = 'application/json';

    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const text = await r.text();
    if (!r.ok) return send(res, r.status, { error: `HTTP ${r.status}`, detail: text.slice(0, 600) });
    return send(res, 200, { ok: true, model: m, surface: 'ai-studio', raw: text });
  } catch (e) {
    return send(res, 500, { error: String((e && e.message) || e) });
  }
}
