const encoder = new TextEncoder();

function toBase64Url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function constantTimeEqual(left, right) {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) mismatch |= left[index] ^ right[index];
  return mismatch === 0;
}

async function importHmacKey(secret) {
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('token secret is not configured');
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function signCollaborationClaims(claims, secret) {
  const body = toBase64Url(encoder.encode(JSON.stringify(claims)));
  const key = await importHmacKey(secret);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(body)));
  return `${body}.${toBase64Url(signature)}`;
}

export async function verifyCollaborationToken(token, secret, expected = {}) {
  if (typeof token !== 'string' || token.length > 4096) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  try {
    const key = await importHmacKey(secret);
    const supplied = fromBase64Url(parts[1]);
    const expectedSignature = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(parts[0])));
    if (!constantTimeEqual(supplied, expectedSignature)) return null;
    const claims = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[0])));
    const now = Math.floor(Date.now() / 1000);
    if (!claims || !Number.isInteger(claims.exp) || claims.exp <= now) return null;
    if (expected.room && claims.room !== expected.room) return null;
    if (expected.origin && claims.origin !== expected.origin) return null;
    if (expected.kind && claims.kind !== expected.kind) return null;
    if (expected.role && claims.role !== expected.role) return null;
    if (!/^room-[a-f0-9]{32}$/.test(claims.room || '')) return null;
    if (!['owner', 'editor', 'reader'].includes(claims.role)) return null;
    return claims;
  } catch {
    return null;
  }
}

export function newSecureRoomId() {
  return `room-${crypto.randomUUID().replaceAll('-', '').toLowerCase()}`;
}
