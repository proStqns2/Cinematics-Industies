import * as Y from 'yjs';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as decoding from 'lib0/decoding';
import { verifyCollaborationToken } from '../../../src/shared/collaborationTokens.mjs';
import {
  acquireRoomLock,
  canModerate,
  canWrite,
  MAX_ROOM_LOCKS,
  MAX_ROOM_MEMBERS,
  MAX_ROOM_MESSAGE_BYTES,
  pruneRoomLocks,
  releaseRoomLock,
  ROOM_IDLE_TTL_MS,
} from './roomPolicy.mjs';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const ROOM_RE = /^room-[a-f0-9]{32}$/;
const MAX_CHAT_MESSAGES = 120;
const MAX_COMMENTS = 200;
const MAX_COMMENT_REPLIES = 4;
const MAX_SNAPSHOTS = 20;
const MAX_PROJECT_BYTES = 200_000;
const MAX_YJS_STATE_BYTES = 650_000;
const ALLOWED_ORIGIN_PROTOCOLS = new Set(['https:', 'http:']);

function base64(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function unbase64(value) {
  if (typeof value !== 'string' || value.length > MAX_ROOM_MESSAGE_BYTES * 1.5) throw new Error('invalid encoded payload');
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function jsonResponse(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function sanitizeText(value, max = 500) {
  return String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
}

function sanitizeColor(value) {
  return /^#[0-9a-f]{6}$/i.test(String(value)) ? String(value) : '#00F5D4';
}

function originAllowed(origin, configured) {
  if (!origin || !configured) return false;
  try {
    const parsed = new URL(origin);
    if (!ALLOWED_ORIGIN_PROTOCOLS.has(parsed.protocol) || (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1')) return false;
    return configured.split(',').map((item) => item.trim()).filter(Boolean).includes(parsed.origin);
  } catch {
    return false;
  }
}

function safeJson(value, maxBytes = MAX_ROOM_MESSAGE_BYTES) {
  if (typeof value !== 'string' || encoder.encode(value).byteLength > maxBytes) return null;
  try { return JSON.parse(value); } catch { return null; }
}

function parseAwarenessClientIds(update) {
  const input = decoding.createDecoder(update);
  const count = decoding.readVarUint(input);
  if (count < 0 || count > 8) throw new Error('awareness update count exceeded');
  const ids = [];
  for (let index = 0; index < count; index += 1) {
    ids.push(decoding.readVarUint(input));
    decoding.readVarUint(input);
    const state = decoding.readVarString(input);
    if (state.length > 4096) throw new Error('awareness state too large');
  }
  return ids;
}

function validateYjsUpdate(currentDoc, update) {
  const candidate = new Y.Doc();
  try {
    Y.applyUpdate(candidate, Y.encodeStateAsUpdate(currentDoc), 'validation-seed');
    Y.applyUpdate(candidate, update, 'validation-incoming');
    const roots = [...candidate.share.keys()];
    if (roots.some((name) => !['meta', 'locks'].includes(name)) || roots.length > 2) return false;
    if (candidate.getMap('meta').size > 64 || candidate.getMap('locks').size > MAX_ROOM_LOCKS) return false;
    return Y.encodeStateAsUpdate(candidate).byteLength <= MAX_YJS_STATE_BYTES;
  } catch {
    return false;
  } finally {
    candidate.destroy();
  }
}

function sendJson(socket, data) {
  if (socket.readyState !== WebSocket.OPEN) return false;
  try { socket.send(JSON.stringify(data)); return true; } catch { return false; }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') return jsonResponse({ ok: true, service: 'si-spark-room-relay', transport: 'durable-objects' });
    const match = /^\/v1\/rooms\/([^/]+)\/socket$/.exec(url.pathname);
    if (!match) return jsonResponse({ ok: false, error: 'Not found' }, 404);
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return jsonResponse({ ok: false, error: 'WebSocket upgrade required' }, 426);
    const room = decodeURIComponent(match[1]);
    if (!ROOM_RE.test(room)) return jsonResponse({ ok: false, error: 'Invalid room identifier' }, 400);
    const origin = request.headers.get('Origin') || '';
    if (!originAllowed(origin, env.ALLOWED_ORIGINS)) return jsonResponse({ ok: false, error: 'Origin rejected' }, 403);
    if (!env.ROOM_TOKEN_SECRET || env.ROOM_TOKEN_SECRET.length < 32) return jsonResponse({ ok: false, error: 'Collaboration authorization is not configured' }, 503);
    const protocols = (request.headers.get('Sec-WebSocket-Protocol') || '').split(',').map((item) => item.trim());
    const token = protocols.find((item) => item.startsWith('eyJ') || item.includes('.'));
    const claims = await verifyCollaborationToken(token, env.ROOM_TOKEN_SECRET, { room, origin, kind: 'session' });
    if (!claims) return jsonResponse({ ok: false, error: 'Room token rejected' }, 401);
    if (!['owner', 'editor', 'reader'].includes(claims.role)) return jsonResponse({ ok: false, error: 'Invalid role' }, 403);
    const id = env.ROOMS.idFromName(room);
    const stub = env.ROOMS.get(id);
    const internal = new URL(`https://room.internal/v1/rooms/${room}/socket`);
    const headers = new Headers(request.headers);
    headers.set('X-Room-Member', JSON.stringify({ sub: claims.sub, role: claims.role, name: sanitizeText(request.headers.get('X-Display-Name') || claims.name || 'Ingénieur', 50), color: sanitizeColor(request.headers.get('X-Display-Color')) }));
    headers.set('X-Room-Origin', origin);
    headers.set('Sec-WebSocket-Protocol', 'si-spark-v1');
    return stub.fetch(new Request(internal, { method: request.method, headers }));
  },
};

export class SiSparkRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.doc = new Y.Doc();
    this.meta = this.doc.getMap('meta');
    this.chatMessages = [];
    this.comments = new Map();
    this.activity = this.doc.getArray('activity');
    this.awareness = new awarenessProtocol.Awareness(this.doc);
    this.awareness.setLocalState(null);
    this.locks = new Map();
    this.loaded = false;
    this.writeQueue = Promise.resolve();
    this.persistTimer = null;
    this.lastCursorAt = new Map();
    this.lastActivityAt = Date.now();
    this.lastActivityPersistAt = 0;
    this.doc.on('update', (update, origin) => {
      const b64 = base64(update);
      this.broadcast({ kind: 'yjs-update', senderId: 'room-server', payload: b64 }, origin instanceof WebSocket ? origin : null);
      this.persistDoc();
    });
    this.awareness.on('update', ({ added, updated, removed }, origin) => {
      const changed = [...added, ...updated, ...removed].filter((id) => id !== this.doc.clientID);
      if (!changed.length) return;
      const update = awarenessProtocol.encodeAwarenessUpdate(this.awareness, changed);
      this.broadcast({ kind: 'awareness', senderId: 'room-server', payload: base64(update) }, origin instanceof WebSocket ? origin : null);
    });
    this.ready = this.restore();
  }

  async restore() {
    const snapshot = await this.ctx.storage.get('y-state');
    if (typeof snapshot === 'string' && snapshot.length <= MAX_ROOM_MESSAGE_BYTES * 2) {
      try { Y.applyUpdate(this.doc, unbase64(snapshot), 'restore'); } catch { /* corrupted snapshot is ignored, never logged */ }
    }
    const chatMessages = await this.ctx.storage.get('chat-history');
    this.chatMessages = Array.isArray(chatMessages) ? chatMessages.slice(-MAX_CHAT_MESSAGES) : [];
    const comments = await this.ctx.storage.get('comments');
    if (Array.isArray(comments)) for (const comment of comments.slice(-MAX_COMMENTS)) if (comment?.id && typeof comment.text === 'string') this.comments.set(comment.id, comment);
    const locks = await this.ctx.storage.get('locks');
    if (Array.isArray(locks)) for (const lock of locks) if (lock?.elementId && lock.expiresAt > Date.now()) this.locks.set(lock.elementId, lock);
    const createdAt = await this.ctx.storage.get('createdAt');
    if (!createdAt) await this.ctx.storage.put('createdAt', Date.now());
    this.lastActivityAt = await this.ctx.storage.get('lastActivityAt') || createdAt || Date.now();
    this.loaded = true;
    await this.scheduleNextAlarm();
  }

  persistDoc() {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      const snapshot = base64(Y.encodeStateAsUpdate(this.doc));
      this.writeQueue = this.writeQueue.then(() => this.ctx.storage.put('y-state', snapshot)).catch(() => undefined);
    }, 2_000);
  }

  async scheduleNextAlarm() {
    const expiry = this.lastActivityAt + ROOM_IDLE_TTL_MS;
    const nextLock = [...this.locks.values()].reduce((earliest, lock) => Math.min(earliest, lock.expiresAt), expiry);
    await this.ctx.storage.setAlarm(Math.max(Date.now() + 1000, nextLock));
  }

  broadcast(wire, except = null) {
    for (const socket of this.ctx.getWebSockets()) {
      if (socket === except) continue;
      sendJson(socket, { type: 'wire', wire });
    }
  }

  async fetch(request) {
    await this.ready;
    const url = new URL(request.url);
    const room = url.pathname.split('/')[3];
    this.roomId = room;
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket' || !ROOM_RE.test(room || '')) return jsonResponse({ ok: false, error: 'Invalid room socket request' }, 400);
    if (url.protocol !== 'https:' && url.hostname !== 'room.internal') return jsonResponse({ ok: false, error: 'Internal request required' }, 403);
    let auth;
    try { auth = JSON.parse(request.headers.get('X-Room-Member') || 'null'); } catch { auth = null; }
    if (!auth?.sub || !['owner', 'editor', 'reader'].includes(auth.role)) return jsonResponse({ ok: false, error: 'Membership required' }, 401);
    const openSockets = this.ctx.getWebSockets();
    if (openSockets.length >= MAX_ROOM_MEMBERS) return jsonResponse({ ok: false, error: 'Room capacity reached' }, 429);
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const peerId = crypto.randomUUID();
    this.lastActivityAt = Date.now();
    await this.ctx.storage.put('lastActivityAt', this.lastActivityAt);
    const state = { ...auth, peerId, yClientId: null, lastSeenAt: Date.now(), lastMessageAt: 0, messageTokens: 30, activeWorkshop: 'workspace', selectedElementId: null };
    this.ctx.acceptWebSocket(server, ['room-member']);
    server.serializeAttachment(state);
    const headers = new Headers({ 'Sec-WebSocket-Protocol': 'si-spark-v1' });
    sendJson(server, { type: 'welcome', peerId, role: auth.role, memberId: auth.sub, roomId: room, transport: 'cloudflare' });
    const snapshots = await this.getSnapshots();
    sendJson(server, { type: 'room.state', locks: Object.fromEntries([...this.locks]), comments: Object.fromEntries(this.comments), members: this.currentMembers(peerId), snapshots: snapshots.map(({ id, name, author, createdAt }) => ({ id, name, author, createdAt })) });
    sendJson(server, { type: 'chat.history', messages: this.chatMessages });
    const awarenessClients = [...this.awareness.getStates().keys()].filter((id) => id !== this.doc.clientID);
    if (awarenessClients.length) sendJson(server, { type: 'wire', wire: { kind: 'awareness', senderId: 'room-server', payload: base64(awarenessProtocol.encodeAwarenessUpdate(this.awareness, awarenessClients)) } });
    const encoded = Y.encodeStateAsUpdate(this.doc);
    if (encoded.byteLength > 0) sendJson(server, { type: 'wire', wire: { kind: 'yjs-update', senderId: 'room-server', payload: base64(encoded) } });
    const fullProjectJson = this.meta.get('fullProjectJson');
    if (typeof fullProjectJson === 'string') {
      const payload = safeJson(fullProjectJson, MAX_PROJECT_BYTES);
      if (payload) sendJson(server, { type: 'wire', wire: { kind: 'full-project', senderId: 'room-server', payload } });
    }
    this.broadcast({ kind: 'presence', senderId: peerId, payload: { clientId: peerId, name: auth.name, avatarId: 'engineer', color: auth.color, activeWorkshop: 'workspace', selectedElementId: null, lockedElementId: null, lastSeenAt: Date.now() } }, server);
    await this.scheduleNextAlarm();
    return new Response(null, { status: 101, webSocket: client, headers });
  }

  currentMembers(exceptPeer = '') {
    return this.ctx.getWebSockets().map((socket) => socket.deserializeAttachment()).filter((item) => item && item.peerId !== exceptPeer).map((item) => ({ clientId: item.peerId, memberId: item.sub, name: item.name, avatarId: 'engineer', color: item.color, activeWorkshop: item.activeWorkshop, selectedElementId: item.selectedElementId, lockedElementId: null, lastSeenAt: item.lastSeenAt, isSelf: false, role: item.role }));
  }

  async takeRateToken(socket, state) {
    const now = Date.now();
    const elapsed = Math.max(0, now - state.lastMessageAt) / 1000;
    state.messageTokens = Math.min(30, state.messageTokens + elapsed * 30);
    state.lastMessageAt = now;
    if (state.messageTokens < 1) return false;
    state.messageTokens -= 1;
    state.lastSeenAt = now;
    this.lastActivityAt = now;
    if (now - this.lastActivityPersistAt >= 60_000) {
      this.lastActivityPersistAt = now;
      await this.ctx.storage.put('lastActivityAt', now);
    }
    socket.serializeAttachment(state);
    return true;
  }

  webSocketMessage(socket, rawMessage) {
    const rawSize = typeof rawMessage === 'string' ? encoder.encode(rawMessage).byteLength : rawMessage.byteLength;
    if (rawSize > MAX_ROOM_MESSAGE_BYTES) return socket.close(1009, 'Message too large');
    const state = socket.deserializeAttachment();
    if (!state) return socket.close(1008, 'Missing member');
    this.commandQueue = (this.commandQueue || Promise.resolve()).then(async () => {
      if (!await this.takeRateToken(socket, state)) return socket.close(1013, 'Rate limit');
      const envelope = safeJson(typeof rawMessage === 'string' ? rawMessage : decoder.decode(rawMessage), MAX_ROOM_MESSAGE_BYTES);
      if (!envelope) return socket.close(1007, 'Invalid message');
      if (envelope.type === 'ping') return sendJson(socket, { type: 'pong', sentAt: envelope.sentAt });
      if (envelope.type === 'wire' && envelope.wire && typeof envelope.wire.kind === 'string') await this.handleWire(socket, state, envelope.wire);
      else if (envelope.type === 'command' && typeof envelope.action === 'string') await this.handleCommand(socket, state, envelope);
    }).catch(() => socket.close(1011, 'Room operation failed'));
  }

  async handleWire(socket, state, message) {
    if (message.kind === 'yjs-sync-req') {
      sendJson(socket, { type: 'wire', wire: { kind: 'yjs-update', senderId: 'room-server', payload: base64(Y.encodeStateAsUpdate(this.doc)) } });
      return;
    }
    if (message.kind === 'yjs-update') {
      if (!canWrite(state.role)) return sendJson(socket, { type: 'error', code: 'READ_ONLY', message: 'Rôle lecteur : édition refusée.' });
      try {
        const update = unbase64(message.payload);
        if (!validateYjsUpdate(this.doc, update)) return sendJson(socket, { type: 'error', code: 'YJS_LIMIT', message: 'Mise à jour Yjs refusée : limites de room atteintes.' });
        Y.applyUpdate(this.doc, update, socket);
      } catch { sendJson(socket, { type: 'error', code: 'INVALID_UPDATE', message: 'Mise à jour Yjs refusée.' }); }
      return;
    }
    if (message.kind === 'awareness') {
      try {
        const update = unbase64(message.payload);
        const ids = parseAwarenessClientIds(update);
        if (ids.length !== 1 || (state.yClientId !== null && ids[0] !== state.yClientId)) return;
        if (state.yClientId === null) {
          state.yClientId = ids[0];
          socket.serializeAttachment(state);
        }
        const secureUpdate = awarenessProtocol.modifyAwarenessUpdate(update, (presence) => {
          if (presence === null) return null;
          const current = presence && typeof presence === 'object' ? presence : {};
          const cursor = current.cursor && typeof current.cursor === 'object' ? current.cursor : null;
          return { ...current, user: { id: state.sub, role: state.role, name: state.name, color: state.color }, cursor };
        });
        awarenessProtocol.applyAwarenessUpdate(this.awareness, secureUpdate, socket);
      } catch { sendJson(socket, { type: 'error', code: 'INVALID_AWARENESS', message: 'Présence refusée.' }); }
      return;
    }
    if (message.kind === 'presence' && message.payload && typeof message.payload === 'object') {
      const payload = message.payload;
      state.name = sanitizeText(payload.name || state.name, 50) || 'Ingénieur';
      state.color = sanitizeColor(payload.color || state.color);
      state.activeWorkshop = sanitizeText(payload.activeWorkshop || 'workspace', 40);
      state.selectedElementId = sanitizeText(payload.selectedElementId || '', 80) || null;
      state.lastSeenAt = Date.now();
      socket.serializeAttachment(state);
      const sanitized = { clientId: state.peerId, name: state.name, avatarId: 'engineer', color: state.color, activeWorkshop: state.activeWorkshop, selectedElementId: state.selectedElementId, lockedElementId: this.lockForOwner(state.sub)?.elementId || null, lastSeenAt: state.lastSeenAt };
      this.broadcast({ kind: 'presence', senderId: state.peerId, payload: sanitized }, socket);
      return;
    }
    if (message.kind === 'cursor' && message.payload && typeof message.payload === 'object') {
      const now = Date.now();
      const previous = this.lastCursorAt.get(state.peerId) || 0;
      if (now - previous < 33) return;
      this.lastCursorAt.set(state.peerId, now);
      const cursor = message.payload;
      const payload = { clientId: state.peerId, name: state.name, color: state.color, workshop: sanitizeText(cursor.workshop, 40), xPct: Math.max(0, Math.min(100, Number(cursor.xPct) || 0)), yPct: Math.max(0, Math.min(100, Number(cursor.yPct) || 0)), updatedAt: now };
      this.broadcast({ kind: 'cursor', senderId: state.peerId, payload }, socket);
      return;
    }
    if (message.kind === 'chat') {
      if (!canWrite(state.role)) return sendJson(socket, { type: 'error', code: 'READ_ONLY', message: 'Rôle lecteur : envoi du chat refusé.' });
      const text = sanitizeText(message.payload?.text, 500);
      if (!text) return;
      const now = Date.now();
      if (!state.chatWindowStarted || now - state.chatWindowStarted >= 60_000) {
        state.chatWindowStarted = now;
        state.chatCount = 0;
      }
      state.chatCount = (state.chatCount || 0) + 1;
      socket.serializeAttachment(state);
      if (state.chatCount > 30) return sendJson(socket, { type: 'error', code: 'CHAT_RATE_LIMIT', message: 'Limite de chat atteinte; réessayez dans une minute.' });
      const clientMessageId = sanitizeText(message.payload?.id || '', 80);
      const item = { id: crypto.randomUUID(), clientMessageId, senderId: state.sub, senderName: state.name, senderColor: state.color, text, timestamp: new Date().toLocaleTimeString('fr-FR'), at: now, status: 'sent' };
      this.chatMessages = [...this.chatMessages, item].slice(-MAX_CHAT_MESSAGES);
      await this.ctx.storage.put('chat-history', this.chatMessages);
      this.broadcast({ kind: 'chat', senderId: state.peerId, payload: item }, socket);
      sendJson(socket, { type: 'chat.ack', clientMessageId, messageId: item.id, at: item.at });
      return;
    }
    if (message.kind === 'full-project') {
      if (!canWrite(state.role)) return sendJson(socket, { type: 'error', code: 'READ_ONLY', message: 'Rôle lecteur : modification du projet refusée.' });
      const payload = message.payload;
      if (!payload || typeof payload !== 'object' || !payload.project) return;
      const serialized = JSON.stringify(payload.project);
      if (encoder.encode(serialized).byteLength > MAX_PROJECT_BYTES) return sendJson(socket, { type: 'error', code: 'PROJECT_TOO_LARGE', message: 'Projet trop volumineux pour la room.' });
      const envelope = { project: payload.project, senderName: state.name, reason: sanitizeText(payload.reason || 'Modification', 120), digest: sanitizeText(payload.digest || crypto.randomUUID(), 120), at: Date.now() };
      this.meta.set('fullProjectJson', JSON.stringify(envelope));
      this.broadcast({ kind: 'full-project', senderId: state.peerId, payload: envelope }, socket);
      return;
    }
    if (message.kind === 'leave') this.closePeer(socket, state);
  }

  lockForOwner(ownerId) {
    for (const lock of this.locks.values()) if (lock.ownerId === ownerId && lock.expiresAt > Date.now()) return lock;
    return null;
  }

  async handleCommand(socket, state, command) {
    const id = sanitizeText(command.id, 80);
    const reply = (body) => sendJson(socket, { type: 'command.result', id, ...body });
    if (command.action === 'lock.acquire' || command.action === 'lock.renew') {
      if (!canWrite(state.role)) return reply({ ok: false, error: 'READ_ONLY' });
      const elementId = sanitizeText(command.payload?.elementId, 80);
      if (!elementId) return reply({ ok: false, error: 'INVALID_TARGET' });
      if (!this.locks.has(elementId) && this.locks.size >= MAX_ROOM_LOCKS) return reply({ ok: false, error: 'LOCK_LIMIT' });
      const result = acquireRoomLock(this.locks, { elementId, elementLabel: sanitizeText(command.payload?.elementLabel || elementId, 100), ownerId: state.sub, ownerName: state.name, ownerColor: state.color }, Date.now());
      if (!result.ok) return reply({ ok: false, holder: result.holder });
      await this.ctx.storage.put('locks', [...this.locks.values()]);
      this.broadcastRoomState();
      await this.scheduleNextAlarm();
      return reply({ ok: true, lock: result.lock });
    }
    if (command.action === 'lock.release') {
      const elementId = sanitizeText(command.payload?.elementId, 80);
      const result = releaseRoomLock(this.locks, elementId, state.sub, state.role);
      if (result.ok) {
        await this.ctx.storage.put('locks', [...this.locks.values()]);
        this.broadcastRoomState();
        await this.scheduleNextAlarm();
      }
      return reply({ ok: result.ok, error: result.reason });
    }
    if (command.action === 'room.kick') {
      if (!canModerate(state.role)) return reply({ ok: false, error: 'OWNER_REQUIRED' });
      const member = sanitizeText(command.payload?.memberId, 80);
      let removed = false;
      for (const peer of this.ctx.getWebSockets()) {
        const auth = peer.deserializeAttachment();
        if (auth?.peerId === member && auth.sub !== state.sub) {
          peer.close(4001, 'Removed by room owner');
          removed = true;
        }
      }
      return reply({ ok: removed, error: removed ? undefined : 'MEMBER_NOT_FOUND' });
    }
    if (command.action === 'comment.add') {
      if (!canWrite(state.role)) return reply({ ok: false, error: 'READ_ONLY' });
      if (this.comments.size >= MAX_COMMENTS) return reply({ ok: false, error: 'COMMENT_LIMIT' });
      const text = sanitizeText(command.payload?.text, 2000);
      const objectId = sanitizeText(command.payload?.objectId || '', 80);
      if (!text) return reply({ ok: false, error: 'EMPTY_COMMENT' });
      const threadId = crypto.randomUUID();
      this.comments.set(threadId, { id: threadId, objectId, text, authorId: state.sub, authorName: state.name, createdAt: Date.now(), resolved: false, replies: [] });
      await this.ctx.storage.put('comments', [...this.comments.values()]);
      this.broadcastRoomState();
      reply({ ok: true, threadId });
      return;
    }
    if (command.action === 'comment.reply' || command.action === 'comment.resolve') {
      if (!canWrite(state.role)) return reply({ ok: false, error: 'READ_ONLY' });
      const threadId = sanitizeText(command.payload?.threadId, 80);
      const thread = this.comments.get(threadId);
      if (!thread) return reply({ ok: false, error: 'THREAD_NOT_FOUND' });
      if (command.action === 'comment.resolve' && state.role !== 'owner' && thread.authorId !== state.sub) return reply({ ok: false, error: 'OWNER_REQUIRED' });
      if (command.action === 'comment.resolve') this.comments.set(threadId, { ...thread, resolved: Boolean(command.payload?.resolved), resolvedBy: state.name, resolvedAt: Date.now() });
      else {
        const text = sanitizeText(command.payload?.text, 500);
        if (!text) return reply({ ok: false, error: 'EMPTY_COMMENT' });
        const replies = Array.isArray(thread.replies) ? thread.replies : [];
        if (replies.length >= MAX_COMMENT_REPLIES) return reply({ ok: false, error: 'REPLY_LIMIT' });
        this.comments.set(threadId, { ...thread, replies: [...replies, { id: crypto.randomUUID(), authorId: state.sub, authorName: state.name, text, createdAt: Date.now() }] });
      }
      await this.ctx.storage.put('comments', [...this.comments.values()]);
      this.broadcastRoomState();
      reply({ ok: true });
      return;
    }
    if (command.action === 'snapshot.create') {
      if (!canWrite(state.role)) return reply({ ok: false, error: 'READ_ONLY' });
      const snapshot = { id: crypto.randomUUID(), name: sanitizeText(command.payload?.name || `Snapshot ${new Date().toLocaleString('fr-FR')}`, 80), author: state.name, createdAt: Date.now(), project: this.readCurrentProject() };
      if (!snapshot.project) return reply({ ok: false, error: 'NO_PROJECT' });
      const snapshots = await this.getSnapshots();
      snapshots.push(snapshot);
      while (snapshots.length > MAX_SNAPSHOTS) snapshots.shift();
      await this.ctx.storage.put('snapshots', snapshots);
      this.broadcastRoomState();
      return reply({ ok: true, snapshot: { id: snapshot.id, name: snapshot.name, author: snapshot.author, createdAt: snapshot.createdAt } });
    }
    if (command.action === 'snapshot.restore') {
      if (!canModerate(state.role)) return reply({ ok: false, error: 'OWNER_REQUIRED' });
      const snapshot = (await this.getSnapshots()).find((item) => item.id === command.payload?.snapshotId);
      if (!snapshot?.project) return reply({ ok: false, error: 'SNAPSHOT_NOT_FOUND' });
      const envelope = { project: snapshot.project, senderName: state.name, reason: `Restauration · ${snapshot.name}`, digest: crypto.randomUUID(), at: Date.now() };
      this.meta.set('fullProjectJson', JSON.stringify(envelope));
      this.broadcast({ kind: 'full-project', senderId: state.peerId, payload: envelope });
      return reply({ ok: true, snapshotId: snapshot.id });
    }
    if (command.action === 'history.compare') {
      const snapshots = await this.getSnapshots();
      const selected = snapshots.find((item) => item.id === command.payload?.snapshotId);
      if (!selected) return reply({ ok: false, error: 'SNAPSHOT_NOT_FOUND' });
      const current = this.readCurrentProject();
      const before = selected.project;
      reply({ ok: true, compare: { snapshot: selected.name, before: { solids: before?.solids?.length || 0, joints: before?.joints?.length || 0, name: before?.name || '' }, current: { solids: current?.solids?.length || 0, joints: current?.joints?.length || 0, name: current?.name || '' } } });
      return;
    }
    if (command.action === 'room.who') return reply({ ok: true, members: this.currentMembers() });
    if (command.action === 'room.info') {
      const snapshots = await this.getSnapshots();
      return reply({ ok: true, roomId: this.roomId || '', locks: Object.fromEntries(this.locks), snapshots: snapshots.map(({ id, name, author, createdAt }) => ({ id, name, author, createdAt })) });
    }
    return reply({ ok: false, error: 'UNKNOWN_COMMAND' });
  }

  readCurrentProject() {
    const serialized = this.meta.get('fullProjectJson');
    if (typeof serialized !== 'string' || serialized.length > MAX_PROJECT_BYTES * 1.5) return null;
    try { return JSON.parse(serialized).project || null; } catch { return null; }
  }

  async getSnapshots() {
    const snapshots = await this.ctx.storage.get('snapshots');
    return Array.isArray(snapshots) ? snapshots : [];
  }

  broadcastRoomState() {
    void this.getSnapshots().then((snapshots) => {
      const state = {
        locks: Object.fromEntries(this.locks),
        comments: Object.fromEntries(this.comments),
        members: this.currentMembers(),
        snapshots: snapshots.map(({ id, name, author, createdAt }) => ({ id, name, author, createdAt })),
      };
      for (const socket of this.ctx.getWebSockets()) sendJson(socket, { type: 'room.state', ...state });
    }).catch(() => undefined);
  }

  webSocketClose(socket, code, reason, wasClean) {
    const state = socket.deserializeAttachment();
    if (state) this.closePeer(socket, state);
    try { socket.close(code, reason); } catch { /* hibernation runtime already closed it */ }
  }

  webSocketError(socket) {
    const state = socket.deserializeAttachment();
    if (state) this.closePeer(socket, state);
    try { socket.close(1011, 'WebSocket error'); } catch { /* no error data is logged */ }
  }

  closePeer(socket, state) {
    this.broadcast({ kind: 'leave', senderId: state.peerId, payload: { name: state.name } }, socket);
    this.lastCursorAt.delete(state.peerId);
    if (Number.isInteger(state.yClientId)) awarenessProtocol.removeAwarenessStates(this.awareness, [state.yClientId], socket);
  }

  async alarm() {
    await this.ready;
    const expired = pruneRoomLocks(this.locks, Date.now());
    if (expired.length) {
      await this.ctx.storage.put('locks', [...this.locks.values()]);
      this.broadcastRoomState();
    }
    const now = Date.now();
    const active = this.ctx.getWebSockets().length > 0;
    if (!active && now - this.lastActivityAt >= ROOM_IDLE_TTL_MS) {
      await this.ctx.storage.deleteAll();
      return;
    }
    if (active && now - this.lastActivityAt >= ROOM_IDLE_TTL_MS) {
      this.lastActivityAt = now;
      await this.ctx.storage.put('lastActivityAt', now);
    }
    await this.scheduleNextAlarm();
  }
}
