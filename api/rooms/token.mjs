import { newSecureRoomId, signCollaborationClaims, verifyCollaborationToken } from '../../src/shared/collaborationTokens.mjs';

const WINDOW_MS = 60_000;
const REQUESTS_PER_WINDOW = 30;
const buckets = new Map();
const ALLOWED_ROLES = new Set(['editor', 'reader']);

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

function requestOrigin(req) {
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const proto = req.headers['x-forwarded-proto'] || (String(host).startsWith('localhost') ? 'http' : 'https');
  if (!origin || !host) return null;
  try {
    const parsedOrigin = new URL(origin);
    const expected = new URL(`${proto}://${host}`).origin;
    if (parsedOrigin.origin !== expected) return null;
    if (parsedOrigin.protocol !== 'https:' && parsedOrigin.hostname !== 'localhost' && parsedOrigin.hostname !== '127.0.0.1') return null;
    const explicit = String(process.env.ROOM_ALLOWED_ORIGINS || '').split(',').map((item) => item.trim()).filter(Boolean);
    const known = new Set(explicit);
    for (const candidate of [process.env.VERCEL_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]) {
      if (candidate) known.add(`https://${candidate.replace(/^https?:\/\//, '')}`);
    }
    if (parsedOrigin.hostname === 'localhost' || parsedOrigin.hostname === '127.0.0.1') return parsedOrigin.origin;
    if (known.size === 0 || !known.has(parsedOrigin.origin)) return null;
    return parsedOrigin.origin;
  } catch {
    return null;
  }
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8192) throw new Error('body too large');
    chunks.push(Buffer.from(chunk));
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

function limitRequest(req, res) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  const now = Date.now();
  const previous = buckets.get(ip);
  const bucket = !previous || now - previous.startedAt >= WINDOW_MS ? { startedAt: now, count: 0 } : previous;
  bucket.count += 1;
  buckets.set(ip, bucket);
  if (buckets.size > 2048) for (const [key, value] of buckets) if (now - value.startedAt >= WINDOW_MS) buckets.delete(key);
  if (bucket.count <= REQUESTS_PER_WINDOW) return false;
  res.setHeader('Retry-After', '60');
  send(res, 429, { ok: false, code: 'RATE_LIMITED', message: 'Trop de demandes de room. Réessayez dans une minute.' });
  return true;
}

function cleanRoomId(value) {
  return typeof value === 'string' && /^room-[a-f0-9]{32}$/.test(value) ? value : null;
}

async function sessionClaims({ room, role, origin, sub }) {
  const now = Math.floor(Date.now() / 1000);
  return {
    kind: 'session', room, role, origin, sub: sub || crypto.randomUUID(), iat: now, exp: now + 10 * 60,
  };
}

async function inviteClaims({ room, role, origin, invitedBy, memberId = crypto.randomUUID(), hours = 72 }) {
  const now = Math.floor(Date.now() / 1000);
  const lifetime = Math.min(168, Math.max(1, Number.isFinite(hours) ? hours : 72));
  return {
    kind: 'invite', room, role, origin, invitedBy, memberId, jti: crypto.randomUUID(), iat: now, exp: now + lifetime * 3600,
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED' });
  }
  if (limitRequest(req, res)) return;
  const secret = process.env.ROOM_TOKEN_SECRET;
  if (!secret || secret.length < 32) return send(res, 503, { ok: false, code: 'COLLAB_NOT_CONFIGURED', message: 'Le serveur de rooms sécurisées n’est pas configuré.' });
  const origin = requestOrigin(req);
  if (!origin) return send(res, 403, { ok: false, code: 'ORIGIN_REJECTED', message: 'Origine non autorisée.' });
  let body;
  try {
    body = await readBody(req);
  } catch {
    return send(res, 400, { ok: false, code: 'INVALID_BODY', message: 'Requête invalide.' });
  }
  const action = body?.action;
  const now = Math.floor(Date.now() / 1000);

  if (action === 'create') {
    const room = newSecureRoomId();
    const ownerId = crypto.randomUUID();
    const session = await signCollaborationClaims(await sessionClaims({ room, role: 'owner', origin, sub: ownerId }), secret);
    const ownerInvite = await signCollaborationClaims(await inviteClaims({ room, role: 'owner', origin, invitedBy: 'owner', memberId: ownerId, hours: 168 }), secret);
    return send(res, 201, { ok: true, roomId: room, role: 'owner', token: session, inviteToken: ownerInvite, expiresAt: now + 600, inviteExpiresAt: now + 168 * 3600 });
  }

  if (action === 'join') {
    const room = cleanRoomId(body.roomId);
    if (!room || typeof body.inviteToken !== 'string') return send(res, 401, { ok: false, code: 'INVITE_REQUIRED', message: 'Utilisez un lien d’invitation valide pour rejoindre cette room.' });
    const invite = await verifyCollaborationToken(body.inviteToken, secret, { room, origin, kind: 'invite' });
    if (!invite) return send(res, 401, { ok: false, code: 'INVITE_INVALID', message: 'Invitation expirée ou invalide.' });
    const claims = await sessionClaims({ room, role: invite.role, origin, sub: invite.memberId });
    const token = await signCollaborationClaims(claims, secret);
    return send(res, 200, { ok: true, roomId: room, role: claims.role, token, inviteToken: body.inviteToken, expiresAt: claims.exp });
  }

  if (action === 'invite') {
    const room = cleanRoomId(body.roomId);
    const session = await verifyCollaborationToken(body.token, secret, { room, origin, kind: 'session', role: 'owner' });
    if (!room || !session) return send(res, 403, { ok: false, code: 'OWNER_REQUIRED', message: 'Seul le propriétaire de cette room peut créer une invitation.' });
    const role = ALLOWED_ROLES.has(body.role) ? body.role : null;
    if (!role) return send(res, 400, { ok: false, code: 'INVALID_ROLE', message: 'Rôle attendu : editor ou reader.' });
    const invite = await signCollaborationClaims(await inviteClaims({ room, role, origin, invitedBy: session.sub, hours: Number(body.hours) }), secret);
    return send(res, 200, { ok: true, roomId: room, role, inviteToken: invite, expiresAt: now + Math.min(168, Math.max(1, Number(body.hours) || 72)) * 3600 });
  }

  return send(res, 400, { ok: false, code: 'INVALID_ACTION', message: 'Action attendue : create, join ou invite.' });
}
