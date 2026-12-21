/**
 * SI-STUDIO — Route serverless Vercel : texte -> 3D Hugging Face (PROMPT EXCELLENCE · Règle 2).
 * Lit process.env.HF_TOKEN / HF_GPU_WORKER_URL / HF_GPU_WORKER_TOKEN (jamais exposés au client).
 *
 * GET  /api/hf-text-to-3d  -> état de configuration (clés présentes ?)
 * POST /api/hf-text-to-3d  -> { prompt, model? } -> appelle le worker GPU ou l'Inference API HF
 */
export const config = { runtime: 'nodejs20.x' };

const HF_TOKEN = () => (process.env.HF_TOKEN || '').trim();
const WORKER_URL = () => (process.env.HF_GPU_WORKER_URL || '').trim();
const WORKER_TOKEN = () => (process.env.HF_GPU_WORKER_TOKEN || '').trim();
const DEFAULT_MODEL = () => (process.env.HF_3D_MODEL || 'facebook/shap-e').trim();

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
        ok: true, service: 'hf-text-to-3d',
        configured: Boolean(HF_TOKEN() || WORKER_TOKEN()),
        usingGpuWorker: Boolean(WORKER_URL()),
        message: WORKER_URL() ? 'Worker GPU HF configuré.' : (HF_TOKEN() ? 'Inference API HF configurée.' : 'Aucune clé HF configurée.'),
      });
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });

    const { prompt, model } = req.body || {};
    if (!prompt || typeof prompt !== 'string') return send(res, 400, { error: 'prompt requis (string).' });
    const m = (model || DEFAULT_MODEL()).trim();

    const workerUrl = WORKER_URL();
    const workerToken = WORKER_TOKEN();
    if (workerUrl) {
      const r = await fetch(workerUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(workerToken ? { Authorization: `Bearer ${workerToken}` } : {}) },
        body: JSON.stringify({ prompt, model: m }),
      });
      const text = await r.text();
      if (!r.ok) return send(res, r.status, { error: `HTTP ${r.status}`, detail: text.slice(0, 600) });
      return send(res, 200, { ok: true, backend: 'hf-gpu-worker', model: m, raw: text });
    }

    const token = HF_TOKEN();
    if (!token) return send(res, 401, { error: 'HF_TOKEN manquant côté serveur (Vercel → Environment Variables).' });
    const url = `https://api-inference.huggingface.co/models/${encodeURIComponent(m)}`;
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ inputs: prompt }),
    });
    const text = await r.text();
    if (!r.ok) return send(res, r.status, { error: `HTTP ${r.status}`, detail: text.slice(0, 600) });
    return send(res, 200, { ok: true, backend: 'hf-inference', model: m, raw: text });
  } catch (e) {
    return send(res, 500, { error: String((e && e.message) || e) });
  }
}
