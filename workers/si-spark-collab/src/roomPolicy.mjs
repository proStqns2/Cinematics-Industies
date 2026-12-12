export const ROOM_LOCK_TTL_MS = 25_000;
export const MAX_ROOM_LOCKS = 200;
export const MAX_ROOM_MESSAGE_BYTES = 1_048_576;
export const MAX_ROOM_MEMBERS = 50;
export const ROOM_IDLE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function canWrite(role) {
  return role === 'owner' || role === 'editor';
}

export function canModerate(role) {
  return role === 'owner';
}

export function acquireRoomLock(locks, request, now = Date.now()) {
  const current = locks.get(request.elementId);
  if (current && current.expiresAt <= now) locks.delete(request.elementId);
  const active = locks.get(request.elementId);
  if (active && active.ownerId !== request.ownerId) {
    return { ok: false, holder: active.ownerName, lock: active };
  }
  const lock = {
    elementId: request.elementId,
    elementLabel: request.elementLabel.slice(0, 100),
    ownerId: request.ownerId,
    ownerName: request.ownerName.slice(0, 50),
    ownerColor: request.ownerColor,
    acquiredAt: active?.acquiredAt ?? now,
    expiresAt: now + ROOM_LOCK_TTL_MS,
  };
  locks.set(lock.elementId, lock);
  return { ok: true, lock };
}

export function releaseRoomLock(locks, elementId, actorId, actorRole, now = Date.now()) {
  const active = locks.get(elementId);
  if (!active || active.expiresAt <= now) {
    locks.delete(elementId);
    return { ok: false, reason: 'not_locked' };
  }
  if (active.ownerId !== actorId && !canModerate(actorRole)) return { ok: false, reason: 'not_owner' };
  locks.delete(elementId);
  return { ok: true, lock: active };
}

export function pruneRoomLocks(locks, now = Date.now()) {
  const expired = [];
  for (const [id, lock] of locks) {
    if (lock.expiresAt <= now) {
      expired.push(lock);
      locks.delete(id);
    }
  }
  return expired;
}
