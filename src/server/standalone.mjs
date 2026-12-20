/**
 * Serveur Backend autonome Node.js 20+ (HTTP + SSE) pour SI-Studio (Développement de RYAD YAZIDI).
 * Parité complète avec `src/server/apiRouter.ts` :
 *   - GET  /api/health
 *   - GET  /api/projects
 *   - POST /api/projects
 *   - GET  /api/projects/:id
 *   - PATCH / PUT /api/projects/:id
 *   - DELETE /api/projects/:id
 *   - GET  /api/projects/:id/snapshots
 *   - POST /api/projects/:id/snapshots
 *   - GET  /api/rooms
 *   - POST /api/rooms
 *   - GET  /api/rooms/:roomId
 *   - POST /api/rooms/:roomId/join
 *   - POST /api/rooms/:roomId/locks      (TTL + 409 Conflict)
 *   - GET  /api/rooms/:roomId/events
 *   - POST /api/rooms/:roomId/events
 *   - GET  /api/rooms/:roomId/stream     (Server-Sent Events)
 *   - POST /api/agents/run               (@google/genai serveur ou dry-run-fallback)
 *   - GET  /api/agents/logs
 *
 * Usage :
 *   npm run server
 *   PORT=8787 SI_STUDIO_API_TOKEN=secret GEMINI_API_KEY=... node src/server/standalone.mjs
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const API_TOKEN = (process.env.SI_STUDIO_API_TOKEN || '').trim();
const GEMINI_KEY = (process.env.GEMINI_API_KEY || '').trim();
const CORS_ORIGIN = process.env.SI_STUDIO_CORS_ORIGIN || '*';
const STORE_FILE =
  process.env.SI_STUDIO_STORE_FILE || path.resolve(process.cwd(), '.si-studio-store.json');

/* ── Schémas Zod v4 ──────────────────────────────────────────────────────── */
const CreateProjectSchema = z.object({
  id: z.string().min(2).max(80).optional(),
  name: z.string().min(1).max(160),
  description: z.string().max(1000).default(''),
  owner: z.string().min(1).max(100).default('RYAD YAZIDI'),
  tags: z.array(z.string().max(40)).max(20).default([]),
  payload: z.record(z.string(), z.unknown()).default({}),
});

const UpdateProjectSchema = z.object({
  name: z.string().min(1).max(160).optional(),
  description: z.string().max(1000).optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
  commitMessage: z.string().max(240).optional(),
  createSnapshot: z.boolean().default(false),
  snapshotLabel: z.string().max(160).optional(),
  author: z.string().max(100).default('RYAD YAZIDI'),
});

const CreateSnapshotSchema = z.object({
  label: z.string().min(1).max(160),
  author: z.string().min(1).max(100).default('RYAD YAZIDI'),
  payload: z.record(z.string(), z.unknown()),
});

const CreateRoomSchema = z.object({
  roomId: z
    .string()
    .regex(/^[A-Z0-9-]{4,32}$/, 'Format room attendu : 4-32 caractères A-Z, 0-9, -')
    .optional(),
  projectId: z.string().max(80).optional(),
  title: z.string().min(2).max(120).default('Session SI-Studio Live'),
  hostName: z.string().min(1).max(80).default('RYAD YAZIDI'),
});

const JoinRoomSchema = z.object({
  clientId: z.string().min(2).max(80),
  displayName: z.string().min(1).max(80),
  avatarId: z.string().max(40).default('manager'),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#00F5D4'),
  activeWorkshop: z.string().max(40).default('kinematics'),
  selectedElementId: z.string().max(64).nullable().default(null),
});

const RoomLockSchema = z.object({
  clientId: z.string().min(2).max(80),
  ownerName: z.string().min(1).max(80),
  elementId: z.string().min(1).max(64),
  elementLabel: z.string().min(1).max(120),
  action: z.enum(['acquire', 'release']),
  ttlMs: z.number().int().min(3000).max(120_000).default(25_000),
});

const LiveEventKindSchema = z.enum([
  'join',
  'leave',
  'project_patch',
  'joint_edit',
  'sysml_edit',
  'motor_q',
  'lock_acquire',
  'lock_release',
  'agent_run',
  'worker_done',
  'chat',
]);

const RoomEventSchema = z.object({
  clientId: z.string().min(2).max(80),
  actor: z.string().min(1).max(80),
  kind: LiveEventKindSchema,
  summary: z.string().min(1).max(400),
  yjsUpdateBase64: z.string().max(2_000_000).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
});

const AgentIdSchema = z.enum([
  'cinematique',
  'liaisons',
  'auditeur',
  'architecte',
  'visionnaire',
  'simulateur',
  'orchestre',
  'singularites',
  'tipe',
  'optimiseur',
  'collisions',
  'tuteur',
]);

const AgentRunSchema = z.object({
  agentId: AgentIdSchema,
  prompt: z.string().min(2).max(4000),
  systemPromptOverride: z.string().max(6000).optional(),
  model: z.string().min(2).max(80).default('gemini-2.5-flash'),
  temperature: z.number().min(0).max(2).default(0.2),
  projectContext: z.record(z.string(), z.unknown()).optional(),
  roomId: z.string().max(32).optional(),
  actor: z.string().max(80).default('RYAD YAZIDI'),
});

/* ── État persistant + Pub/Sub SSE ───────────────────────────────────────── */
const state = { projects: {}, rooms: {}, agentLogs: [] };
const sseClients = new Map(); // roomId -> Set<http.ServerResponse>

if (fs.existsSync(STORE_FILE)) {
  try {
    const raw = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
    if (raw && typeof raw === 'object') {
      Object.assign(state.projects, raw.projects || {});
      Object.assign(state.rooms, raw.rooms || {});
      if (Array.isArray(raw.agentLogs)) state.agentLogs.push(...raw.agentLogs);
    }
  } catch {
    // start fresh
  }
}

function persist() {
  try {
    fs.writeFileSync(STORE_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch {
    // ignore disk errors
  }
}

function makeId(prefix) {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

function ensureRoom(roomId, meta = {}) {
  const rid = roomId.toUpperCase();
  if (!state.rooms[rid]) {
    state.rooms[rid] = {
      roomId: rid,
      projectId: meta.projectId || null,
      title: meta.title || `Session ${rid}`,
      hostName: meta.hostName || 'RYAD YAZIDI',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      peers: {},
      locks: {},
      events: [],
      seq: 0,
    };
  }
  return state.rooms[rid];
}

function pruneExpiredLocks(room) {
  const now = Date.now();
  for (const [elId, lk] of Object.entries(room.locks || {})) {
    if (lk.expiresAt <= now) delete room.locks[elId];
  }
}

function broadcastSse(roomId, payload) {
  const subs = sseClients.get(roomId);
  if (!subs || subs.size === 0) return;
  const chunk = `data: ${JSON.stringify(payload)}\n\n`;
  for (const res of subs) {
    try {
      res.write(chunk);
    } catch {
      subs.delete(res);
    }
  }
}

function corsHeaders(reqOrigin) {
  return {
    'Access-Control-Allow-Origin': CORS_ORIGIN === '*' ? reqOrigin || '*' : CORS_ORIGIN,
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'X-Powered-By': 'SI-Studio (RYAD YAZIDI)',
  };
}

function sendJson(req, res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    ...corsHeaders(req.headers.origin),
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 5_000_000) {
        reject(new Error('Payload trop volumineux (>5 Mo)'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw.trim() ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('JSON invalide'));
      }
    });
    req.on('error', reject);
  });
}

function checkAuth(req) {
  if (!API_TOKEN) return true;
  const auth = req.headers.authorization || '';
  return auth === `Bearer ${API_TOKEN}`;
}

/* ── Sliding-window rate limiter mémoire bornée (V5) ─────────────────────── */
const RATE_LIMIT_RPM = Math.max(10, Number(process.env.SI_STUDIO_RATE_LIMIT_RPM || 180));
const rateBuckets = new Map();
function checkRateLimit(req) {
  const key =
    String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.socket?.remoteAddress ||
    'local';
  const now = Date.now();
  const cutoff = now - 60_000;
  const list = (rateBuckets.get(key) || []).filter((t) => t > cutoff);
  if (list.length >= RATE_LIMIT_RPM) {
    rateBuckets.set(key, list);
    const retryAfterSec = Math.max(1, Math.ceil((list[0] + 60_000 - now) / 1000));
    return { allowed: false, remaining: 0, retryAfterSec };
  }
  list.push(now);
  rateBuckets.set(key, list);
  if (rateBuckets.size > 2000) {
    const first = rateBuckets.keys().next().value;
    if (first) rateBuckets.delete(first);
  }
  return { allowed: true, remaining: Math.max(0, RATE_LIMIT_RPM - list.length), retryAfterSec: 0 };
}

/* ── Catalogue des 12 agents SI-SPARK (GET /api/v1/spark/agents) ─────────── */
const SPARK_AGENT_CATALOG = [
  'cinematique', 'liaisons', 'auditeur', 'architecte', 'visionnaire', 'simulateur',
  'orchestre', 'singularites', 'tipe', 'optimiseur', 'collisions', 'tuteur',
];

/* ── Serveur HTTP ────────────────────────────────────────────────────────── */
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const rawPath = url.pathname.replace(/\/+$/, '') || '/';
  // En-têtes sécurité OWASP
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Powered-By', 'SI-Studio (RYAD YAZIDI)');

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders(req.headers.origin));
    return res.end();
  }

  // Santé (toujours accessible sans auth — legacy + v1)
  if ((rawPath === '/api/health' || rawPath === '/api/v1/health') && req.method === 'GET') {
    return sendJson(req, res, 200, {
      status: 'ok',
      service: 'SI-Studio API',
      version: '2.1.0-standalone-v5',
      apiVersions: ['legacy', 'v1'],
      author: 'Développement de RYAD YAZIDI',
      geminiConfigured: Boolean(GEMINI_KEY),
      authEnabled: Boolean(API_TOKEN),
      rateLimitRpm: RATE_LIMIT_RPM,
      agentsCount: SPARK_AGENT_CATALOG.length,
      timestamp: new Date().toISOString(),
      stats: {
        projects: Object.keys(state.projects).length,
        rooms: Object.keys(state.rooms).length,
        agentLogs: state.agentLogs.length,
      },
    });
  }

  // Rate limiting glissant
  const rl = checkRateLimit(req);
  res.setHeader('X-RateLimit-Limit', String(RATE_LIMIT_RPM));
  res.setHeader('X-RateLimit-Remaining', String(rl.remaining));
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    return sendJson(req, res, 429, {
      error: 'Too Many Requests',
      retryAfterSec: rl.retryAfterSec,
    });
  }

  if (!checkAuth(req)) {
    return sendJson(req, res, 401, { error: 'Non autorisé : jeton Bearer manquant ou invalide.' });
  }

  // Routes dédiées `/api/v1/spark/agents` & `/api/v1/spark/history`
  if (rawPath === '/api/v1/spark/agents' && req.method === 'GET') {
    return sendJson(req, res, 200, {
      apiVersion: 'v1',
      count: SPARK_AGENT_CATALOG.length,
      liveGeminiConfigured: Boolean(GEMINI_KEY),
      agents: SPARK_AGENT_CATALOG.map((id) => ({ id })),
    });
  }
  if (rawPath === '/api/v1/spark/history' && req.method === 'GET') {
    const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit') || 50)));
    return sendJson(req, res, 200, {
      apiVersion: 'v1',
      count: Math.min(limit, state.agentLogs.length),
      logs: state.agentLogs.slice(0, limit),
    });
  }
  if (rawPath === '/api/v1/kinematics/analyze' && req.method === 'POST') {
    const body = await readBody(req);
    const solids = Array.isArray(body?.solids) ? body.solids : [];
    const joints = Array.isArray(body?.joints) ? body.joints : [];
    const ddlMap = {
      encastrement: 0, pivot: 1, glissiere: 1, helicoidale: 1, engrenage: 1,
      pivot_glissant: 2, rotule_doigt: 2, rotule: 3, appui_plan: 3,
      lineaire_annulaire: 4, lineaire_rectiligne: 4, ponctuelle: 5,
    };
    const n = solids.length;
    const pCount = joints.length;
    const gamma = Math.max(0, pCount - n + (n > 0 ? 1 : 0));
    const Ic = joints.reduce((acc, j) => acc + (ddlMap[j?.type] ?? 1), 0);
    const m = Number.isFinite(body?.mobility) ? body.mobility : Math.max(1, Ic - 6 * gamma);
    const hSpatial = m - Ic + 6 * gamma;
    return sendJson(req, res, 200, {
      apiVersion: 'v1',
      topology: { n, p: pCount, gamma, IcSpatial: Ic, m, hSpatial },
    });
  }

  // Normalisation rétrocompatible `/api/v1/*` → `/api/*`
  const p = rawPath
    .replace(/^\/api\/v1\/live\/rooms\b/, '/api/rooms')
    .replace(/^\/api\/v1\/spark\/execute$/, '/api/agents/run')
    .replace(/^\/api\/v1\/(projects|rooms|agents)\b/, '/api/$1');

  try {
    /* 1. PROJETS & SNAPSHOTS ────────────────────────────────────────────── */
    if (p === '/api/projects' && req.method === 'GET') {
      return sendJson(req, res, 200, { projects: Object.values(state.projects) });
    }

    if (p === '/api/projects' && req.method === 'POST') {
      const parsed = CreateProjectSchema.safeParse(await readBody(req));
      if (!parsed.success) {
        return sendJson(req, res, 400, { error: 'Validation Zod échouée', issues: parsed.error.issues });
      }
      const now = new Date().toISOString();
      const id = parsed.data.id || makeId('PRJ');
      const rec = {
        ...parsed.data,
        id,
        version: 1,
        createdAt: now,
        updatedAt: now,
        snapshots: [
          {
            id: makeId('SNAP'),
            version: 1,
            label: 'Snapshot initial v1',
            author: parsed.data.owner,
            createdAt: now,
            payload: parsed.data.payload,
          },
        ],
      };
      state.projects[id] = rec;
      persist();
      return sendJson(req, res, 201, { project: rec });
    }

    const snapMatch = /^\/api\/projects\/([^/]+)\/snapshots$/.exec(p);
    if (snapMatch) {
      const id = decodeURIComponent(snapMatch[1]);
      const rec = state.projects[id];
      if (!rec) return sendJson(req, res, 404, { error: 'Projet introuvable.' });
      if (req.method === 'GET') {
        return sendJson(req, res, 200, { projectId: id, snapshots: rec.snapshots || [] });
      }
      if (req.method === 'POST') {
        const parsed = CreateSnapshotSchema.safeParse(await readBody(req));
        if (!parsed.success) {
          return sendJson(req, res, 400, { error: 'Validation Zod échouée', issues: parsed.error.issues });
        }
        const now = new Date().toISOString();
        rec.version += 1;
        rec.updatedAt = now;
        const snap = {
          id: makeId('SNAP'),
          version: rec.version,
          label: parsed.data.label,
          author: parsed.data.author,
          createdAt: now,
          payload: parsed.data.payload,
        };
        rec.snapshots.unshift(snap);
        rec.snapshots = rec.snapshots.slice(0, 50);
        persist();
        return sendJson(req, res, 201, { snapshot: snap, version: rec.version });
      }
    }

    const prjMatch = /^\/api\/projects\/([^/]+)$/.exec(p);
    if (prjMatch) {
      const id = decodeURIComponent(prjMatch[1]);
      const rec = state.projects[id];
      if (!rec) return sendJson(req, res, 404, { error: 'Projet introuvable.' });

      if (req.method === 'GET') {
        return sendJson(req, res, 200, { project: rec });
      }
      if (req.method === 'PATCH' || req.method === 'PUT') {
        const parsed = UpdateProjectSchema.safeParse(await readBody(req));
        if (!parsed.success) {
          return sendJson(req, res, 400, { error: 'Validation Zod échouée', issues: parsed.error.issues });
        }
        const now = new Date().toISOString();
        if (parsed.data.name !== undefined) rec.name = parsed.data.name;
        if (parsed.data.description !== undefined) rec.description = parsed.data.description;
        if (parsed.data.tags !== undefined) rec.tags = parsed.data.tags;
        if (parsed.data.payload !== undefined) rec.payload = parsed.data.payload;
        rec.version += 1;
        rec.updatedAt = now;
        if (parsed.data.createSnapshot || parsed.data.snapshotLabel) {
          rec.snapshots.unshift({
            id: makeId('SNAP'),
            version: rec.version,
            label:
              parsed.data.snapshotLabel ||
              parsed.data.commitMessage ||
              `Snapshot v${rec.version}`,
            author: parsed.data.author,
            createdAt: now,
            payload: rec.payload,
          });
        }
        persist();
        return sendJson(req, res, 200, { project: rec });
      }
      if (req.method === 'DELETE') {
        delete state.projects[id];
        persist();
        return sendJson(req, res, 200, { deleted: true, id });
      }
    }

    /* 2. ROOMS LIVE, PRÉSENCE, VERROUS TTL (409) & SSE ──────────────────── */
    if (p === '/api/rooms' && req.method === 'GET') {
      const list = Object.values(state.rooms).map((r) => {
        pruneExpiredLocks(r);
        return {
          roomId: r.roomId,
          projectId: r.projectId,
          title: r.title,
          peersCount: Object.keys(r.peers || {}).length,
          locksCount: Object.keys(r.locks || {}).length,
          eventsCount: (r.events || []).length,
          updatedAt: r.updatedAt,
        };
      });
      return sendJson(req, res, 200, { rooms: list });
    }

    if (p === '/api/rooms' && req.method === 'POST') {
      const parsed = CreateRoomSchema.safeParse(await readBody(req));
      if (!parsed.success) {
        return sendJson(req, res, 400, { error: 'Validation Zod échouée', issues: parsed.error.issues });
      }
      const rid = (parsed.data.roomId || `ROOM-${Math.random().toString(36).slice(2, 8)}`).toUpperCase();
      const room = ensureRoom(rid, parsed.data);
      persist();
      return sendJson(req, res, 201, { room });
    }

    const joinMatch = /^\/api\/rooms\/([^/]+)\/join$/.exec(p);
    if (joinMatch && req.method === 'POST') {
      const rid = decodeURIComponent(joinMatch[1]).toUpperCase();
      const parsed = JoinRoomSchema.safeParse(await readBody(req));
      if (!parsed.success) {
        return sendJson(req, res, 400, { error: 'Validation Zod échouée', issues: parsed.error.issues });
      }
      const room = ensureRoom(rid);
      room.peers[parsed.data.clientId] = { ...parsed.data, lastSeenAt: Date.now() };
      room.updatedAt = new Date().toISOString();
      persist();
      broadcastSse(rid, { type: 'peer_join', peer: room.peers[parsed.data.clientId] });
      return sendJson(req, res, 200, { room });
    }

    const lockMatch = /^\/api\/rooms\/([^/]+)\/locks$/.exec(p);
    if (lockMatch && req.method === 'POST') {
      const rid = decodeURIComponent(lockMatch[1]).toUpperCase();
      const parsed = RoomLockSchema.safeParse(await readBody(req));
      if (!parsed.success) {
        return sendJson(req, res, 400, { error: 'Validation Zod échouée', issues: parsed.error.issues });
      }
      const room = ensureRoom(rid);
      pruneExpiredLocks(room);
      const { clientId, ownerName, elementId, elementLabel, action, ttlMs } = parsed.data;
      const existing = room.locks[elementId];

      if (action === 'release') {
        if (existing && existing.clientId !== clientId) {
          return sendJson(req, res, 409, { ok: false, error: 'Verrou détenu par un autre pair.', holder: existing });
        }
        delete room.locks[elementId];
        persist();
        broadcastSse(rid, { type: 'lock_release', elementId, clientId });
        return sendJson(req, res, 200, { ok: true, released: elementId });
      }

      if (existing && existing.clientId !== clientId) {
        return sendJson(req, res, 409, { ok: false, error: 'Conflit de verrou d’édition.', holder: existing });
      }
      const now = Date.now();
      const lock = { elementId, elementLabel, clientId, ownerName, acquiredAt: now, expiresAt: now + ttlMs };
      room.locks[elementId] = lock;
      persist();
      broadcastSse(rid, { type: 'lock_acquire', lock });
      return sendJson(req, res, 200, { ok: true, lock });
    }

    const streamMatch = /^\/api\/rooms\/([^/]+)\/stream$/.exec(p);
    if (streamMatch && req.method === 'GET') {
      const rid = decodeURIComponent(streamMatch[1]).toUpperCase();
      ensureRoom(rid);
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        ...corsHeaders(req.headers.origin),
      });
      res.write(`data: ${JSON.stringify({ type: 'connected', roomId: rid })}\n\n`);
      if (!sseClients.has(rid)) sseClients.set(rid, new Set());
      sseClients.get(rid).add(res);
      const ka = setInterval(() => {
        try {
          res.write(': keepalive\n\n');
        } catch {
          clearInterval(ka);
        }
      }, 25_000);
      req.on('close', () => {
        clearInterval(ka);
        sseClients.get(rid)?.delete(res);
      });
      return;
    }

    const evMatch = /^\/api\/rooms\/([^/]+)\/events$/.exec(p);
    if (evMatch) {
      const rid = decodeURIComponent(evMatch[1]).toUpperCase();
      const room = ensureRoom(rid);
      if (req.method === 'GET') {
        const sinceSeq = Number(url.searchParams.get('sinceSeq') || 0);
        const events = sinceSeq > 0 ? room.events.filter((e) => e.seq > sinceSeq) : room.events;
        return sendJson(req, res, 200, { roomId: rid, events });
      }
      if (req.method === 'POST') {
        const parsed = RoomEventSchema.safeParse(await readBody(req));
        if (!parsed.success) {
          return sendJson(req, res, 400, { error: 'Validation Zod échouée', issues: parsed.error.issues });
        }
        room.seq = (room.seq || 0) + 1;
        const ev = {
          id: makeId('EV'),
          roomId: rid,
          seq: room.seq,
          ...parsed.data,
          createdAt: new Date().toISOString(),
        };
        room.events.unshift(ev);
        room.events = room.events.slice(0, 200);
        room.updatedAt = ev.createdAt;
        persist();
        broadcastSse(rid, { type: 'event', event: ev });
        return sendJson(req, res, 201, { event: ev });
      }
    }

    const roomGetMatch = /^\/api\/rooms\/([^/]+)$/.exec(p);
    if (roomGetMatch && req.method === 'GET') {
      const rid = decodeURIComponent(roomGetMatch[1]).toUpperCase();
      const room = state.rooms[rid];
      if (!room) return sendJson(req, res, 404, { error: 'Room introuvable.' });
      pruneExpiredLocks(room);
      return sendJson(req, res, 200, { room });
    }

    /* 3. ORCHESTRATION GEMINI & JOURNALISATION ──────────────────────────── */
    if (p === '/api/agents/run' && req.method === 'POST') {
      const parsed = AgentRunSchema.safeParse(await readBody(req));
      if (!parsed.success) {
        return sendJson(req, res, 400, { error: 'Validation Zod échouée', issues: parsed.error.issues });
      }
      const t0 = Date.now();
      const { agentId, prompt, model, actor } = parsed.data;
      const runLogId = makeId('RUN');
      let mode = 'dry-run-fallback';
      let summary = `[Repli serveur analytique] Agent « ${agentId} » exécuté sur la requête : "${prompt.slice(0, 120)}". Configurez GEMINI_API_KEY côté serveur pour activer l’inférence Gemini live.`;

      if (GEMINI_KEY) {
        try {
          const { GoogleGenAI } = await import('@google/genai');
          const ai = new GoogleGenAI({ apiKey: GEMINI_KEY });
          const resp = await ai.models.generateContent({
            model,
            contents: `Tu es l'agent ${agentId} de SI-Studio (Développement de RYAD YAZIDI). Réponds de façon concise et rigoureuse en français : ${prompt}`,
          });
          if (resp?.text) {
            summary = resp.text.slice(0, 1600);
            mode = 'gemini-live';
          }
        } catch (err) {
          summary = `[Repli après erreur Gemini] ${err instanceof Error ? err.message : String(err)}`;
        }
      }

      const durationMs = Math.max(1, Date.now() - t0);
      const now = new Date().toISOString();
      const output = {
        agentId,
        agentName: `SI-SPARK · ${agentId}`,
        mode: mode === 'gemini-live' ? 'gemini-live' : 'local-analytical',
        modelUsed: mode === 'gemini-live' ? model : 'si-studio-local-v2',
        confidence: mode === 'gemini-live' ? 0.91 : 0.78,
        summary,
        findings: [
          {
            severity: 'info',
            title: `Exécution ${agentId} validée par Zod`,
            detail: `Latence serveur ${durationMs} ms · mode ${mode}.`,
          },
        ],
        recommendations: [
          'Vérifier la cohérence ISO 3952 / SysML REQ↔BDD↔IBD dans le cockpit SI-Studio.',
        ],
        formulasLatex: [],
        suggestedPatches: [],
        artifacts: {},
        durationMs,
        estimatedTokens: Math.ceil((prompt.length + summary.length) / 4),
        estimatedCostUsd: mode === 'gemini-live' ? 0.0004 : 0,
        executedAt: now,
      };

      const logEntry = {
        id: runLogId,
        agentId,
        actor,
        model: output.modelUsed,
        mode,
        durationMs,
        estimatedTokens: output.estimatedTokens,
        estimatedCostUsd: output.estimatedCostUsd,
        promptPreview: prompt.slice(0, 140),
        createdAt: now,
      };
      state.agentLogs.unshift(logEntry);
      state.agentLogs = state.agentLogs.slice(0, 200);
      persist();

      return sendJson(req, res, 200, { runLogId, output });
    }

    if (p === '/api/agents/logs' && req.method === 'GET') {
      const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit') || 50)));
      return sendJson(req, res, 200, { logs: state.agentLogs.slice(0, limit) });
    }

    return sendJson(req, res, 404, { error: `Route introuvable : ${req.method} ${p}` });
  } catch (err) {
    return sendJson(req, res, 400, {
      error: err instanceof Error ? err.message : 'Erreur de requête',
    });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[SI-Studio Backend] listening on http://${HOST}:${PORT} (store: ${STORE_FILE})`);
});
