import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handler } from '../netlify/functions/v1.mjs';

test('Vercel and Netlify use the same Vite build artifact and preserve SPA/API routing', () => {
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const netlify = readFileSync(new URL('../netlify.toml', import.meta.url), 'utf8');

  assert.equal(vercel.buildCommand, 'npm run build');
  assert.equal(vercel.outputDirectory, 'dist');
  assert.match(netlify, /command\s*=\s*"npm run build"/);
  assert.match(netlify, /publish\s*=\s*"dist"/);
  assert.match(netlify, /from\s*=\s*"\/api\/\*"[\s\S]*?to\s*=\s*"\/.netlify\/functions\/v1\/api\/:splat"/);
  assert.match(netlify, /from\s*=\s*"\/\*"[\s\S]*?to\s*=\s*"\/index\.html"/);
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
