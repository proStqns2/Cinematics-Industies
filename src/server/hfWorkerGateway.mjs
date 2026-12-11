const HF_WHOAMI_URL = 'https://huggingface.co/api/whoami-v2';
const DEFAULT_TIMEOUT_MS = 30_000;

function safeWorkerUrl(env) {
  const raw = String(env?.HF_GPU_WORKER_URL || '').trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) return null;
    if (env?.VERCEL && url.protocol !== 'https:') return null;
    return url.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
}

export function hfWorkerStatus(env = process.env) {
  const configuredUrl = safeWorkerUrl(env);
  return {
    configured: Boolean(configuredUrl),
    authenticated: Boolean(String(env?.HF_GPU_WORKER_TOKEN || '').trim()),
    proxiedOperations: configuredUrl ? ['graphpfn', 'trellis2', 'worlddit'] : [],
    bundledWorkerOperations: configuredUrl ? ['graphpfn'] : [],
  };
}

export async function verifyHuggingFaceToken({ token, fetchImpl = globalThis.fetch, timeoutMs = 10_000 }) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) return { status: 401, body: { ok: false, error: 'Token Hugging Face absent.' } };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(HF_WHOAMI_URL, {
      method: 'GET',
      headers: { Authorization: `Bearer ${cleanToken}`, Accept: 'application/json' },
      signal: controller.signal,
    });
    if (response.status === 401 || response.status === 403) {
      return { status: 401, body: { ok: false, error: 'Token Hugging Face invalide ou sans accès whoami.' } };
    }
    if (!response.ok) {
      return { status: 502, body: { ok: false, error: `Hugging Face a répondu HTTP ${response.status}.` } };
    }
    const profile = await response.json();
    const username = typeof profile?.name === 'string' ? profile.name : typeof profile?.user === 'string' ? profile.user : '';
    if (!username) return { status: 502, body: { ok: false, error: 'Réponse whoami Hugging Face non reconnue.' } };
    return { status: 200, body: { ok: true, status: 'ACTIVE', username } };
  } catch (error) {
    const timedOut = error?.name === 'AbortError';
    return {
      status: timedOut ? 504 : 502,
      body: { ok: false, error: timedOut ? 'Délai dépassé lors du test Hugging Face.' : 'Hugging Face est injoignable depuis la passerelle.' },
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function forwardHfWorker({ operation, payload, token = '', env = process.env, fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  const baseUrl = safeWorkerUrl(env);
  if (!baseUrl) {
    return { status: 503, body: { ok: false, provider: 'local/remote HF worker', configured: false, error: 'HF_GPU_WORKER_URL absent ou invalide; aucune inférence n’a été simulée.' } };
  }

  const workerToken = String(env?.HF_GPU_WORKER_TOKEN || '').trim();
  if (!workerToken) {
    return { status: 503, body: { ok: false, provider: 'HF GPU worker', configured: true, error: 'HF_GPU_WORKER_TOKEN absent; le worker ne sera pas appelé sans authentification.' } };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${workerToken}`,
    };
    // Forward a user BYOK token only to the explicitly configured, operator-controlled worker.
    if (token) headers['X-HF-Token'] = String(token).trim();
    const response = await fetchImpl(`${baseUrl}/${operation}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const contentType = response.headers?.get?.('content-type') || '';
    if (!contentType.toLowerCase().includes('application/json')) {
      return { status: 502, body: { ok: false, provider: 'HF GPU worker', error: 'Réponse non JSON du worker; contenu non transmis.' } };
    }
    let body;
    try { body = await response.json(); } catch {
      return { status: 502, body: { ok: false, provider: 'HF GPU worker', error: 'Réponse JSON du worker illisible.' } };
    }
    if (!response.ok) {
      const message = typeof body?.detail === 'string' ? body.detail : typeof body?.error === 'string' ? body.error : `Worker HTTP ${response.status}.`;
      return { status: response.status >= 400 && response.status < 500 ? response.status : 502, body: { ok: false, provider: 'HF GPU worker', error: message } };
    }
    return { status: 200, body: { ...body, ok: body?.ok !== false, provider: 'HF GPU worker' } };
  } catch (error) {
    const timedOut = error?.name === 'AbortError';
    return {
      status: timedOut ? 504 : 502,
      body: { ok: false, provider: 'HF GPU worker', error: timedOut ? 'Délai dépassé; aucun résultat de substitution n’a été généré.' : 'Worker HF injoignable; aucun résultat de substitution n’a été généré.' },
    };
  } finally {
    clearTimeout(timer);
  }
}
