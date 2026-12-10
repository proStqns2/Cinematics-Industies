import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createExpressApp } from '../src/server/expressServer.mjs';

const USER_ID = '123e4567-e89b-42d3-a456-426614174000';
const WORKSPACE_ID = '123e4567-e89b-42d3-a456-426614174001';
const PROJECT_ID = '123e4567-e89b-42d3-a456-426614174002';
const ACCESS_TOKEN = `header.${Buffer.from(JSON.stringify({ sub: USER_ID, role: 'authenticated' })).toString('base64url')}.signature`;
const API_KEY = 'sb_publishable_test-key';

function makeSupabaseStub() {
  const calls = [];
  const row = {};
  const builder = {
    from(table) { calls.push({ method: 'from', table }); return this; },
    insert(payload) { calls.push({ method: 'insert', payload }); Object.assign(row, payload, { id: PROJECT_ID }); return this; },
    select(columns, options) { calls.push({ method: 'select', columns, options }); return this; },
    eq(column, value) { calls.push({ method: 'eq', column, value }); return this; },
    order(column, options) { calls.push({ method: 'order', column, options }); return this; },
    range(from, to) { calls.push({ method: 'range', from, to }); return Promise.resolve({ data: [], error: null, count: 0 }); },
    single() { return Promise.resolve({ data: { ...row }, error: null }); },
    maybeSingle() { return Promise.resolve({ data: null, error: null }); },
  };
  return { client: { from: builder.from.bind(builder) }, calls };
}

describe('Supabase workspace-project API (incremental endpoint)', () => {
  let server;
  let baseUrl;
  let calls;

  before(async () => {
    const stub = makeSupabaseStub();
    calls = stub.calls;
    const app = createExpressApp({
      persistFile: null,
      serveStatic: false,
      apiToken: 'server-side-secret',
      resolveSupabaseContext: async () => ({ user: { id: USER_ID }, client: stub.client }),
    });
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  test('requires Supabase bearer credentials and does not call the database unauthenticated', async () => {
    const res = await fetch(`${baseUrl}/api/v1/workspace-projects?workspaceId=${WORKSPACE_ID}`);
    assert.equal(res.status, 401);
    assert.equal(calls.length, 0);
  });

  test('creates with authenticated owner_id and writes only through the scoped Supabase client', async () => {
    const res = await fetch(`${baseUrl}/api/v1/workspace-projects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ACCESS_TOKEN}`,
        apikey: API_KEY,
      },
      body: JSON.stringify({
        workspaceId: WORKSPACE_ID,
        title: 'Test workspace project',
        projectJson: { name: 'Crank', solids: [], joints: [] },
      }),
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.project.id, PROJECT_ID);
    const insertCall = calls.find((call) => call.method === 'insert');
    assert.equal(insertCall.payload.owner_id, USER_ID);
    assert.equal(insertCall.payload.updated_by, USER_ID);
    assert.equal(insertCall.payload.workspace_id, WORKSPACE_ID);
  });

  test('lists a workspace with a bounded page and relies on RLS for row visibility', async () => {
    const res = await fetch(`${baseUrl}/api/v1/workspace-projects?workspaceId=${WORKSPACE_ID}&limit=20&offset=40`, {
      headers: { Authorization: `Bearer ${ACCESS_TOKEN}`, apikey: API_KEY },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.deepEqual(body.pagination, { limit: 20, offset: 40, hasMore: false });
    assert.ok(calls.some((call) => call.method === 'eq' && call.column === 'workspace_id' && call.value === WORKSPACE_ID));
    assert.ok(calls.some((call) => call.method === 'range' && call.from === 40 && call.to === 59));
  });

  test('rejects malformed workspace identifiers before querying Supabase', async () => {
    const beforeCount = calls.length;
    const res = await fetch(`${baseUrl}/api/v1/workspace-projects?workspaceId=not-a-uuid`, {
      headers: { Authorization: `Bearer ${ACCESS_TOKEN}`, apikey: API_KEY },
    });
    assert.equal(res.status, 400);
    assert.equal(calls.length, beforeCount);
  });
});
