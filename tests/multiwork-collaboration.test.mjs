import test from 'node:test';
import assert from 'node:assert/strict';
import { newSecureRoomId, signCollaborationClaims, verifyCollaborationToken } from '../src/shared/collaborationTokens.mjs';
import { acquireRoomLock, canModerate, canWrite, pruneRoomLocks, releaseRoomLock, ROOM_LOCK_TTL_MS } from '../workers/si-spark-collab/src/roomPolicy.mjs';
import tokenHandler from '../api/rooms/token.mjs';
import collaborationWorker from '../workers/si-spark-collab/src/index.mjs';

const secret = 'test-only-secret-value-that-is-at-least-32-characters';
const origin = 'https://cinematics-industies.vercel.app';

function mockRequest(body, overrides = {}) {
  return {
    method: 'POST',
    body,
    headers: { origin, host: 'cinematics-industies.vercel.app', 'x-forwarded-proto': 'https' },
    socket: { remoteAddress: '127.0.0.2' },
    ...overrides,
  };
}

function mockResponse() {
  return {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    end(body) { this.body = JSON.parse(body); },
  };
}

test('signed room capabilities are origin-bound, role-scoped and reject tampering/expiry', async () => {
  const room = newSecureRoomId();
  assert.match(room, /^room-[a-f0-9]{32}$/);
  const now = Math.floor(Date.now() / 1000);
  const token = await signCollaborationClaims({ kind: 'session', room, role: 'reader', origin, sub: 'test-member', iat: now, exp: now + 60 }, secret);
  assert.equal((await verifyCollaborationToken(token, secret, { room, origin, kind: 'session' })).role, 'reader');
  assert.equal(await verifyCollaborationToken(token, secret, { room, origin: 'https://wrong.example' }), null);
  // Altération déterministe : forgery de claims (escalade reader -> owner) avec
  // la même signature. L'ancien test (dernier char base64url remplacé par 'x')
  // était non canonique : ~7 % des signatures restaient valides après « tamper »
  // (bits de padding ignorés au décodage) → flake CI (6/100 en local).
  const [bodyPart, sigPart] = token.split('.');
  const claims = JSON.parse(Buffer.from(bodyPart, 'base64url').toString('utf8'));
  claims.role = 'owner';
  const forged = `${Buffer.from(JSON.stringify(claims)).toString('base64url')}.${sigPart}`;
  assert.equal(await verifyCollaborationToken(forged, secret), null);
  const expired = await signCollaborationClaims({ kind: 'invite', room, role: 'editor', origin, sub: 'test', iat: now - 90, exp: now - 1 }, secret);
  assert.equal(await verifyCollaborationToken(expired, secret), null);
  assert.notEqual(newSecureRoomId(), newSecureRoomId());
});

test('room lock policy serializes competing owners, renews TTL, and restricts forced unlock', () => {
  const locks = new Map();
  const first = acquireRoomLock(locks, { elementId: 'J1', elementLabel: 'Pivot J1', ownerId: 'member-a', ownerName: 'A', ownerColor: '#00F5D4' }, 1000);
  assert.equal(first.ok, true);
  assert.equal(first.lock.expiresAt, 1000 + ROOM_LOCK_TTL_MS);
  assert.equal(acquireRoomLock(locks, { elementId: 'J1', elementLabel: 'Pivot', ownerId: 'member-b', ownerName: 'B', ownerColor: '#38BDF8' }, 2000).holder, 'A');
  const renewed = acquireRoomLock(locks, { elementId: 'J1', elementLabel: 'Pivot J1', ownerId: 'member-a', ownerName: 'A', ownerColor: '#00F5D4' }, 5000);
  assert.equal(renewed.lock.acquiredAt, 1000);
  assert.equal(renewed.lock.expiresAt, 5000 + ROOM_LOCK_TTL_MS);
  assert.deepEqual(releaseRoomLock(locks, 'J1', 'member-b', 'editor', 6000), { ok: false, reason: 'not_owner' });
  assert.equal(releaseRoomLock(locks, 'J1', 'member-b', 'owner', 6000).ok, true);
  acquireRoomLock(locks, { elementId: 'J2', elementLabel: 'J2', ownerId: 'member-a', ownerName: 'A', ownerColor: '#00F5D4' }, 1000);
  assert.equal(pruneRoomLocks(locks, 1000 + ROOM_LOCK_TTL_MS + 1).length, 1);
  assert.equal(canWrite('reader'), false);
  assert.equal(canWrite('editor'), true);
  assert.equal(canModerate('owner'), true);
  assert.equal(canModerate('editor'), false);
});

test('Vercel room-token endpoint creates rooms and only owner can mint editor/reader invitations', async () => {
  const previous = { secret: process.env.ROOM_TOKEN_SECRET, origins: process.env.ROOM_ALLOWED_ORIGINS, vercel: process.env.VERCEL_URL };
  process.env.ROOM_TOKEN_SECRET = secret;
  process.env.ROOM_ALLOWED_ORIGINS = origin;
  process.env.VERCEL_URL = 'cinematics-industies.vercel.app';
  try {
    const createdRes = mockResponse();
    await tokenHandler(mockRequest({ action: 'create' }), createdRes);
    assert.equal(createdRes.statusCode, 201);
    const { roomId, token } = createdRes.body;
    assert.match(roomId, /^room-[a-f0-9]{32}$/);
    const owner = await verifyCollaborationToken(token, secret, { room: roomId, origin, kind: 'session', role: 'owner' });
    assert.ok(owner);
    const inviteRes = mockResponse();
    await tokenHandler(mockRequest({ action: 'invite', roomId, token, role: 'reader', hours: 24 }), inviteRes);
    assert.equal(inviteRes.statusCode, 200);
    const invitedRes = mockResponse();
    await tokenHandler(mockRequest({ action: 'join', roomId, inviteToken: inviteRes.body.inviteToken }), invitedRes);
    assert.equal(invitedRes.statusCode, 200);
    assert.equal(invitedRes.body.role, 'reader');
    const joinedClaims = await verifyCollaborationToken(invitedRes.body.token, secret, { room: roomId, origin, kind: 'session' });
    const inviteClaims = await verifyCollaborationToken(inviteRes.body.inviteToken, secret, { room: roomId, origin, kind: 'invite' });
    assert.equal(joinedClaims.sub, inviteClaims.memberId);
    const readerInviteRes = mockResponse();
    await tokenHandler(mockRequest({ action: 'invite', roomId, token: invitedRes.body.token, role: 'editor' }), readerInviteRes);
    assert.equal(readerInviteRes.statusCode, 403);
    const wrongOriginRes = mockResponse();
    await tokenHandler(mockRequest({ action: 'join', roomId, inviteToken: createdRes.body.inviteToken }, { headers: { origin: 'https://evil.example', host: 'evil.example', 'x-forwarded-proto': 'https' } }), wrongOriginRes);
    assert.equal(wrongOriginRes.statusCode, 403);
  } finally {
    for (const [key, value] of Object.entries({ ROOM_TOKEN_SECRET: previous.secret, ROOM_ALLOWED_ORIGINS: previous.origins, VERCEL_URL: previous.vercel })) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('Worker rejects non-WebSocket access and disallowed origins before DO lookup', async () => {
  const env = { ALLOWED_ORIGINS: origin, ROOM_TOKEN_SECRET: secret, ROOMS: { idFromName() { throw new Error('must not reach DO'); } } };
  const wrongOrigin = await collaborationWorker.fetch(new Request(`https://worker.test/v1/rooms/${newSecureRoomId()}/socket`, { headers: { Origin: 'https://evil.example', Upgrade: 'websocket' } }), env);
  assert.equal(wrongOrigin.status, 403);
  const noUpgrade = await collaborationWorker.fetch(new Request(`https://worker.test/v1/rooms/${newSecureRoomId()}/socket`, { headers: { Origin: origin } }), env);
  assert.equal(noUpgrade.status, 426);
  const invalidToken = await collaborationWorker.fetch(new Request(`https://worker.test/v1/rooms/${newSecureRoomId()}/socket`, { headers: { Origin: origin, Upgrade: 'websocket', 'Sec-WebSocket-Protocol': 'si-spark-v1,not.a.valid.token' } }), env);
  assert.equal(invalidToken.status, 401);
});

test('secret remains server-only and secure rooms use unguessable IDs', async () => {
  const fs = await import('node:fs/promises');
  const route = await fs.readFile(new URL('../api/rooms/token.mjs', import.meta.url), 'utf8');
  const client = await fs.readFile(new URL('../src/lib/supabaseClient.ts', import.meta.url), 'utf8');
  const component = await fs.readFile(new URL('../src/components/live/LiveCollaborativeRoom.tsx', import.meta.url), 'utf8');
  assert.match(route, /process\.env\.ROOM_TOKEN_SECRET/);
  assert.doesNotMatch(route, /VITE_ROOM_TOKEN_SECRET|VITE_.*TOKEN/);
  assert.match(route, /ORIGIN_REJECTED|requestOrigin/);
  assert.match(client, /import\.meta\.env\?\.VITE_SUPABASE_URL/);
  assert.match(client, /VITE_SUPABASE_ANON_KEY/);
  assert.doesNotMatch(client, /sb_publishable_[A-Za-z0-9]+/, 'publishable key stays in Vercel environment variables, not source');
  assert.match(component, /HORS LIGNE — MODE LOCAL/);
  assert.match(component, /connectionError/);
});
