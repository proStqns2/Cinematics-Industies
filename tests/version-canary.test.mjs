import test from 'node:test';
import assert from 'node:assert/strict';
import handler, { createVersionPayload } from '../api/version.mjs';

const SHA = '0123456789abcdef0123456789abcdef01234567';

function mockResponse() {
  return {
    statusCode: 0,
    headers: {},
    body: undefined,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(body) { this.body = body; },
  };
}

test('version payload exposes only validated public deployment metadata', () => {
  const payload = createVersionPayload({
    VERCEL_GIT_COMMIT_SHA: SHA.toUpperCase(),
    VERCEL_GIT_COMMIT_REF: 'arena/canary',
    VERCEL_ENV: 'preview',
    SECRET_TOKEN: 'must-not-appear',
  }, new Date('2026-12-18T23:00:00.000Z'));
  assert.deepEqual(payload, {
    sha: SHA,
    branch: 'arena/canary',
    date: '2026-12-18T23:00:00.000Z',
    environment: 'preview',
  });
  assert.equal(JSON.stringify(payload).includes('must-not-appear'), false);
});

test('version payload is honest when Vercel metadata is absent or invalid', () => {
  const payload = createVersionPayload({
    VERCEL_GIT_COMMIT_SHA: 'not-a-sha',
    VERCEL_GIT_COMMIT_REF: '',
    VERCEL_ENV: 'unexpected',
  }, new Date('2026-12-18T23:00:00.000Z'));
  assert.deepEqual(payload, {
    sha: 'unknown',
    branch: 'unknown',
    date: '2026-12-18T23:00:00.000Z',
    environment: 'unknown',
  });
});

test('GET returns no-store JSON with SHA, branch, date, and environment', async () => {
  const keys = ['VERCEL_GIT_COMMIT_SHA', 'VERCEL_GIT_COMMIT_REF', 'VERCEL_ENV'];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    process.env.VERCEL_GIT_COMMIT_SHA = SHA;
    process.env.VERCEL_GIT_COMMIT_REF = 'arena/canary';
    process.env.VERCEL_ENV = 'preview';
    const res = mockResponse();
    await handler({ method: 'GET' }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['cache-control'], 'no-store, max-age=0');
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.match(res.headers['content-type'], /^application\/json/);
    const payload = JSON.parse(res.body);
    assert.equal(payload.sha, SHA);
    assert.equal(payload.branch, 'arena/canary');
    assert.equal(payload.environment, 'preview');
    assert.equal(Number.isNaN(Date.parse(payload.date)), false);
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test('HEAD returns headers without a response body', async () => {
  const res = mockResponse();
  await handler({ method: 'HEAD' }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body, undefined);
});

test('other methods are rejected without reading request data', async () => {
  const res = mockResponse();
  await handler({ method: 'POST' }, res);
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.allow, 'GET, HEAD');
  assert.deepEqual(JSON.parse(res.body), { error: 'method_not_allowed' });
});
