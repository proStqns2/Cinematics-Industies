import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { handler } from '../netlify/functions/v1.mjs';
import vercelHandler from '../api/v1/index.mjs';

test('Vercel and Netlify use the same Vite build artifact and preserve SPA/API routing', () => {
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const netlify = readFileSync(new URL('../netlify.toml', import.meta.url), 'utf8');

  // main préfixe `env -u NPM_CONFIG_CACHE_DIR…` (correctif Vercel) : le cœur doit rester le même build.
  assert.match(vercel.buildCommand, /(?:^|\s)npm run build$/);
  assert.equal(vercel.outputDirectory, 'dist');
  assert.ok(vercel.rewrites.some((rewrite) => rewrite.source === '/api/ai/health' && rewrite.destination === '/api/v1/index.mjs'));
  assert.match(netlify, /command\s*=\s*"npm run build"/);
  assert.match(netlify, /publish\s*=\s*"dist"/);
  assert.match(netlify, /from\s*=\s*"\/api\/\*"[\s\S]*?to\s*=\s*"\/.netlify\/functions\/v1\/api\/:splat"/);
  assert.match(netlify, /from\s*=\s*"\/\*"[\s\S]*?to\s*=\s*"\/index\.html"/);
});

test('Vercel API adapter routes /api/ai/health to the same Express function', async () => {
  const server = http.createServer((req, res) => vercelHandler(req, res));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/ai/health`, { method: 'POST' });
    assert.ok([401, 503].includes(response.status), `expected protected/disabled route, received HTTP ${response.status}`);
    assert.match(response.headers.get('content-type') || '', /application\/json/i);
    assert.equal((await response.json()).ok, false);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

function eventFor(path, httpMethod = 'GET') {
  return {
    httpMethod,
    path,
    headers: { host: 'localhost', 'user-agent': 'netlify-function-test' },
    multiValueHeaders: {},
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    body: null,
    isBase64Encoded: false,
    requestContext: {
      http: { method: httpMethod, path, sourceIp: '127.0.0.1', userAgent: 'netlify-function-test' },
    },
  };
}

test('Netlify function adapter forwards the rewritten API path to the shared Express app', async () => {
  const response = await handler(
    eventFor('/.netlify/functions/v1/api/v1/health'),
    { functionName: 'v1' },
  );

  assert.equal(response.statusCode, 200);
  assert.match(response.headers['content-type'], /application\/json/i);
  assert.equal(JSON.parse(response.body).ok, true);
});

test('Netlify function adapter preserves the public provider-list API route', async () => {
  const response = await handler(
    eventFor('/.netlify/functions/v1/api/v1/llm/providers'),
    { functionName: 'v1' },
  );

  assert.equal(response.statusCode, 200);
  const payload = JSON.parse(response.body);
  assert.ok(Array.isArray(payload.providers));
});
