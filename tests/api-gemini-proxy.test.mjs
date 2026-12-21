/**
 * Tests du proxy serveur /api/gemini (Règle 2 : zéro clé côté client).
 * Vérifie le routage des clés SANS jamais exposer de secret :
 *  - GEMINI_API_KEY (Google AI Studio)  -> endpoint generativelanguage
 *  - ARENA_API_KEY (AQ.*)               -> endpoint /chat/completions compatible OpenAI
 *  - aucune clé                         -> 401 explicite
 * Le fetch est stubé (aucun appel réseau réel, aucune clé réelle requise).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const handler = (await import(new URL('../api/gemini.mjs', import.meta.url).href)).default;

function mockRes() {
  return {
    _headers: {},
    _status: 0,
    _body: undefined,
    setHeader(k, v) { this._headers[k] = v; return this; },
    status(c) { this._status = c; return this; },
    json(b) { this._body = b; return this; },
    end() { return this; },
  };
}

function installFetch(stub) {
  const prev = globalThis.fetch;
  globalThis.fetch = stub;
  return () => { globalThis.fetch = prev; };
}

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const ARENA_BASE = 'https://api.arena.com/v1';

test('GET sans clé => configured:false (aucune fuite de secret)', async () => {
  delete process.env.GEMINI_API_KEY;
  delete process.env.ARENA_API_KEY;
  const restore = installFetch(async () => ({ ok: true, text: async () => '{}' }));
  try {
    const res = mockRes();
    await handler({ method: 'GET' }, res);
    assert.equal(res._status, 200);
    assert.equal(res._body.ok, true);
    assert.equal(res._body.configured, false);
    assert.match(res._body.message, /GEMINI_API_KEY|ARENA_API_KEY/);
  } finally { restore(); }
});

test('POST sans clé => 401 explicite', async () => {
  delete process.env.GEMINI_API_KEY;
  delete process.env.ARENA_API_KEY;
  const res = mockRes();
  await handler({ method: 'POST', body: { prompt: 'bonjour' } }, res);
  assert.equal(res._status, 401);
  assert.match(res._body.error, /GEMINI_API_KEY|ARENA_API_KEY/);
});

test('POST avec GEMINI_API_KEY => appelle generativelanguage et renvoie ok', async () => {
  process.env.GEMINI_API_KEY = 'TEST_GEMINI_KEY';
  delete process.env.ARENA_API_KEY;
  let calledUrl = '';
  const restore = installFetch(async (url, opts) => {
    calledUrl = String(url);
    assert.match(calledUrl, new RegExp(`^${GEMINI_URL}/gemini-2.5-flash:generateContent`));
    assert.match(calledUrl, /key=TEST_GEMINI_KEY/);
    assert.equal(opts.method, 'POST');
    return { ok: true, status: 200, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: 'x' }] } }] }) };
  });
  try {
    const res = mockRes();
    await handler({ method: 'POST', body: { prompt: 'schéma bielle-manivelle' } }, res);
    assert.equal(res._status, 200);
    assert.equal(res._body.ok, true);
    assert.equal(res._body.surface, 'ai-studio');
    assert.ok(res._body.raw.includes('candidates'));
  } finally { restore(); delete process.env.GEMINI_API_KEY; }
});

test('POST avec GEMINI_API_KEY => status HTTP non-OK propagé tel quel', async () => {
  process.env.GEMINI_API_KEY = 'BAD_KEY';
  delete process.env.ARENA_API_KEY;
  const restore = installFetch(async () => ({ ok: false, status: 403, text: async () => 'permission denied' }));
  try {
    const res = mockRes();
    await handler({ method: 'POST', body: { prompt: 'x' } }, res);
    assert.equal(res._status, 403);
    assert.match(res._body.error, /HTTP 403/);
  } finally { restore(); delete process.env.GEMINI_API_KEY; }
});

test('POST avec ARENA_API_KEY (AQ.*) => appelle /chat/completions', async () => {
  delete process.env.GEMINI_API_KEY;
  process.env.ARENA_API_KEY = 'AQ.TEST_ARENA_KEY';
  let calledUrl = '';
  const restore = installFetch(async (url, opts) => {
    calledUrl = String(url);
    assert.equal(calledUrl, `${ARENA_BASE}/chat/completions`);
    assert.equal(opts.headers.Authorization, 'Bearer AQ.TEST_ARENA_KEY');
    return { ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: 'ok' } }] }) };
  });
  try {
    const res = mockRes();
    await handler({ method: 'POST', body: { prompt: 'plan' } }, res);
    assert.equal(res._status, 200);
    assert.equal(res._body.ok, true);
    assert.equal(res._body.surface, 'arena');
  } finally { restore(); delete process.env.ARENA_API_KEY; }
});

test('POST sans prompt => 400', async () => {
  const res = mockRes();
  await handler({ method: 'POST', body: {} }, res);
  assert.equal(res._status, 400);
});
