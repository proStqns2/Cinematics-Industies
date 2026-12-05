import {
  ApiAgentRunRequestSchema,
  ApiCreateProjectSchema,
  ApiCreateRoomSchema,
  ApiCreateSnapshotSchema,
  ApiJoinRoomSchema,
  ApiRoomEventSchema,
  ApiRoomLockSchema,
  ApiUpdateProjectSchema,
  validateWithSchema,
} from '../extensions/schemas/siStudioSchemas';
import { invokeServerGeminiAgent } from './geminiProxyService';
import {
  SI_SECURITY_HEADERS,
  SlidingWindowRateLimiter,
  extractClientKey,
} from './rateLimiter';
import { SiStudioMemoryStore, defaultSiStudioStore } from './storage';
import { handleV1ApiRoute } from './v1Routes';

/* ============================================================================
 * SI-STUDIO BACKEND — ROUTEUR HTTP STANDARD (Web Fetch `Request` → `Response`)
 * Compatible directement avec :
 *   - Next.js App Router (`app/api/[[...slug]]/route.ts`)
 *   - Vercel Serverless / Edge Functions
 *   - Serveur Node.js autonome (`src/server/standalone.mjs`)
 * Sécurité :
 *   - Validation systématique Zod v4 (400 + détail des champs)
 *   - Rate limiting glissant par client (`429` + `X-RateLimit-*`)
 *   - En-têtes CORS & sécurité OWASP configurables
 *   - Authentification Bearer optionnelle (`apiToken`)
 *   - Clé `GEMINI_API_KEY` strictement côté serveur
 * ========================================================================== */

export interface SiStudioRouterOptions {
  store?: SiStudioMemoryStore;
  allowedOrigin?: string;
  apiToken?: string;
  geminiApiKey?: string;
  startedAtMs?: number;
  rateLimitRpm?: number;
}

function corsHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Id, X-SI-Client-Id',
    ...SI_SECURITY_HEADERS,
  };
}

function jsonResponse(
  status: number,
  body: unknown,
  origin: string
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(origin),
    },
  });
}

async function readJsonBody(req: Request): Promise<{ ok: true; data: unknown } | { ok: false }> {
  try {
    const data: unknown = await req.json();
    return { ok: true, data };
  } catch {
    return { ok: false };
  }
}

export function createSiStudioApiHandler(opts: SiStudioRouterOptions = {}) {
  const store = opts.store ?? defaultSiStudioStore;
  const origin = opts.allowedOrigin ?? '*';
  const startedAtMs = opts.startedAtMs ?? Date.now();
  const limiter = new SlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: opts.rateLimitRpm ?? 180,
  });

  return async function handleRequest(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    const url = new URL(req.url, 'http://localhost');
    const rawPath = url.pathname.replace(/\/+$/, '') || '/';

    // 0. Healthcheck (toujours public — compatible /api/health & /api/v1/health)
    if (req.method === 'GET' && (rawPath === '/api/health' || rawPath === '/api/v1/health')) {
      return jsonResponse(
        200,
        {
          status: 'ok',
          service: 'SI-Studio API',
          apiVersions: ['legacy', 'v1'],
          author: 'Développement de RYAD YAZIDI',
          uptimeSec: Math.round((Date.now() - startedAtMs) / 1000),
          geminiConfigured: Boolean(opts.geminiApiKey?.trim()),
          projectsCount: store.listProjects().length,
          roomsCount: store.listRooms().length,
        },
        origin
      );
    }

    // Rate limiting glissant par IP/client
    const rl = limiter.check(extractClientKey(req));
    const rateHeaders = limiter.headers(rl);
    if (!rl.allowed) {
      return new Response(
        JSON.stringify({
          error: 'Too Many Requests',
          message: `Limite de ${rl.limit} requêtes/minute atteinte. Réessayez dans ${rl.retryAfterSec}s.`,
          retryAfterSec: rl.retryAfterSec,
        }),
        {
          status: 429,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            ...corsHeaders(origin),
            ...rateHeaders,
          },
        }
      );
    }

    // Authentification Bearer optionnelle (activée uniquement si `apiToken` est configuré)
    if (opts.apiToken && opts.apiToken.trim().length > 0) {
      const auth = req.headers.get('authorization') ?? '';
      if (auth !== `Bearer ${opts.apiToken.trim()}`) {
        return jsonResponse(
          401,
          { error: 'Unauthorized', message: 'Jeton Bearer invalide ou manquant.' },
          origin
        );
      }
    }

    // Routes spécialisées versionnées `/api/v1/*` (cinématique, solveur, SysML, SI-SPARK)
    if (rawPath.startsWith('/api/v1/')) {
      const v1Res = await handleV1ApiRoute({
        req,
        path: rawPath,
        url,
        origin,
        store,
        geminiApiKey: opts.geminiApiKey,
        rateHeaders,
      });
      if (v1Res) return v1Res;
    }

    // Normalisation rétrocompatible : `/api/v1/projects*` → `/api/projects*`, `/api/v1/live/rooms*` → `/api/rooms*`
    const path = rawPath
      .replace(/^\/api\/v1\/live\/rooms\b/, '/api/rooms')
      .replace(/^\/api\/v1\/(projects|rooms|agents)\b/, '/api/$1');

    /* ----------------------------------------------------------------------
     * 1. PROJETS & SNAPSHOTS (`/api/projects`)
     * -------------------------------------------------------------------- */
    if (path === '/api/projects' && req.method === 'GET') {
      return jsonResponse(200, { projects: store.listProjects() }, origin);
    }

    if (path === '/api/projects' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (!body.ok) return jsonResponse(400, { error: 'JSON invalide.' }, origin);
      const valid = validateWithSchema(ApiCreateProjectSchema, body.data);
      if (!valid.ok) return jsonResponse(400, { error: 'Validation Zod échouée', issues: valid.issues }, origin);
      const created = store.createProject(valid.data);
      return jsonResponse(201, { project: created }, origin);
    }

    const prjSnapMatch = /^\/api\/projects\/([^/]+)\/snapshots$/.exec(path);
    if (prjSnapMatch) {
      const id = decodeURIComponent(prjSnapMatch[1]);
      if (req.method === 'GET') {
        const prj = store.getProject(id);
        if (!prj) return jsonResponse(404, { error: 'Projet introuvable.' }, origin);
        return jsonResponse(200, { snapshots: prj.snapshots }, origin);
      }
      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        if (!body.ok) return jsonResponse(400, { error: 'JSON invalide.' }, origin);
        const valid = validateWithSchema(ApiCreateSnapshotSchema, body.data);
        if (!valid.ok) return jsonResponse(400, { error: 'Validation Zod échouée', issues: valid.issues }, origin);
        const snap = store.addSnapshot(id, valid.data);
        if (!snap) return jsonResponse(404, { error: 'Projet introuvable.' }, origin);
        return jsonResponse(201, { snapshot: snap }, origin);
      }
    }

    const prjMatch = /^\/api\/projects\/([^/]+)$/.exec(path);
    if (prjMatch) {
      const id = decodeURIComponent(prjMatch[1]);
      if (req.method === 'GET') {
        const prj = store.getProject(id);
        if (!prj) return jsonResponse(404, { error: 'Projet introuvable.' }, origin);
        return jsonResponse(200, { project: prj }, origin);
      }
      if (req.method === 'PATCH' || req.method === 'PUT') {
        const body = await readJsonBody(req);
        if (!body.ok) return jsonResponse(400, { error: 'JSON invalide.' }, origin);
        const valid = validateWithSchema(ApiUpdateProjectSchema, body.data);
        if (!valid.ok) return jsonResponse(400, { error: 'Validation Zod échouée', issues: valid.issues }, origin);
        const updated = store.updateProject(id, valid.data);
        if (!updated) return jsonResponse(404, { error: 'Projet introuvable.' }, origin);
        return jsonResponse(200, { project: updated }, origin);
      }
      if (req.method === 'DELETE') {
        const ok = store.deleteProject(id);
        if (!ok) return jsonResponse(404, { error: 'Projet introuvable.' }, origin);
        return jsonResponse(200, { deleted: true, id }, origin);
      }
    }

    /* ----------------------------------------------------------------------
     * 2. ROOMS LIVE, PRÉSENCE, VERROUS & STREAM SSE (`/api/rooms`)
     * -------------------------------------------------------------------- */
    if (path === '/api/rooms' && req.method === 'GET') {
      return jsonResponse(200, { rooms: store.listRooms() }, origin);
    }

    if (path === '/api/rooms' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (!body.ok) return jsonResponse(400, { error: 'JSON invalide.' }, origin);
      const valid = validateWithSchema(ApiCreateRoomSchema, body.data);
      if (!valid.ok) return jsonResponse(400, { error: 'Validation Zod échouée', issues: valid.issues }, origin);
      const room = store.getOrCreateRoom(valid.data);
      return jsonResponse(201, { room }, origin);
    }

    const roomJoinMatch = /^\/api\/rooms\/([^/]+)\/join$/.exec(path);
    if (roomJoinMatch && req.method === 'POST') {
      const roomId = decodeURIComponent(roomJoinMatch[1]);
      const body = await readJsonBody(req);
      if (!body.ok) return jsonResponse(400, { error: 'JSON invalide.' }, origin);
      const valid = validateWithSchema(ApiJoinRoomSchema, body.data);
      if (!valid.ok) return jsonResponse(400, { error: 'Validation Zod échouée', issues: valid.issues }, origin);
      const room = store.joinRoom(roomId, valid.data);
      return jsonResponse(200, { room }, origin);
    }

    const roomLockMatch = /^\/api\/rooms\/([^/]+)\/locks$/.exec(path);
    if (roomLockMatch && req.method === 'POST') {
      const roomId = decodeURIComponent(roomLockMatch[1]);
      const body = await readJsonBody(req);
      if (!body.ok) return jsonResponse(400, { error: 'JSON invalide.' }, origin);
      const valid = validateWithSchema(ApiRoomLockSchema, body.data);
      if (!valid.ok) return jsonResponse(400, { error: 'Validation Zod échouée', issues: valid.issues }, origin);
      const res = store.updateRoomLock(roomId, valid.data);
      return jsonResponse(res.ok ? 200 : 409, res, origin);
    }

    const roomEventsMatch = /^\/api\/rooms\/([^/]+)\/events$/.exec(path);
    if (roomEventsMatch) {
      const roomId = decodeURIComponent(roomEventsMatch[1]);
      if (req.method === 'GET') {
        const room = store.getRoom(roomId);
        if (!room) return jsonResponse(404, { error: 'Room introuvable.' }, origin);
        const sinceSeq = Number(url.searchParams.get('sinceSeq') ?? '0');
        const events = room.events.filter((e) => e.seq > sinceSeq);
        return jsonResponse(
          200,
          { roomId: room.roomId, latestYjsBase64: room.latestYjsBase64, events },
          origin
        );
      }
      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        if (!body.ok) return jsonResponse(400, { error: 'JSON invalide.' }, origin);
        const valid = validateWithSchema(ApiRoomEventSchema, body.data);
        if (!valid.ok) return jsonResponse(400, { error: 'Validation Zod échouée', issues: valid.issues }, origin);
        const event = store.appendRoomEvent(roomId, valid.data);
        return jsonResponse(201, { event }, origin);
      }
    }

    const roomStreamMatch = /^\/api\/rooms\/([^/]+)\/stream$/.exec(path);
    if (roomStreamMatch && req.method === 'GET') {
      const roomId = decodeURIComponent(roomStreamMatch[1]);
      const encoder = new TextEncoder();
      let unsubscribe: (() => void) | null = null;
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(`event: connected\ndata: ${JSON.stringify({ roomId: roomId.toUpperCase() })}\n\n`)
          );
          unsubscribe = store.subscribeRoom(roomId, (ev) => {
            controller.enqueue(encoder.encode(`event: room_event\ndata: ${JSON.stringify(ev)}\n\n`));
          });
        },
        cancel() {
          unsubscribe?.();
        },
      });
      return new Response(stream, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          ...corsHeaders(origin),
        },
      });
    }

    const roomMatch = /^\/api\/rooms\/([^/]+)$/.exec(path);
    if (roomMatch && req.method === 'GET') {
      const room = store.getRoom(decodeURIComponent(roomMatch[1]));
      if (!room) return jsonResponse(404, { error: 'Room introuvable.' }, origin);
      return jsonResponse(200, { room }, origin);
    }

    /* ----------------------------------------------------------------------
     * 3. ORCHESTRATION & JOURNALISATION IA GEMINI (`/api/agents`)
     * -------------------------------------------------------------------- */
    if (path === '/api/agents/run' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (!body.ok) return jsonResponse(400, { error: 'JSON invalide.' }, origin);
      const valid = validateWithSchema(ApiAgentRunRequestSchema, body.data);
      if (!valid.ok) return jsonResponse(400, { error: 'Validation Zod échouée', issues: valid.issues }, origin);
      const res = await invokeServerGeminiAgent({
        ...valid.data,
        serverGeminiApiKey: opts.geminiApiKey,
        store,
      });
      return jsonResponse(
        res.status,
        { runLogId: res.runLogId, output: res.output, ...(res.warning ? { warning: res.warning } : {}) },
        origin
      );
    }

    if (path === '/api/agents/logs' && req.method === 'GET') {
      const limit = Number(url.searchParams.get('limit') ?? '50');
      return jsonResponse(200, store.listAgentLogs(Number.isFinite(limit) ? limit : 50), origin);
    }

    return jsonResponse(404, { error: 'Not Found', path }, origin);
  };
}

/**
 * Export prêt à l'emploi pour Next.js App Router (`app/api/[[...slug]]/route.ts`) :
 *   const h = createNextAppRouterHandlers({ geminiApiKey: process.env.GEMINI_API_KEY });
 *   export const { GET, POST, PATCH, PUT, DELETE, OPTIONS } = h;
 */
export function createNextAppRouterHandlers(opts: SiStudioRouterOptions = {}) {
  const handler = createSiStudioApiHandler(opts);
  return {
    GET: handler,
    POST: handler,
    PATCH: handler,
    PUT: handler,
    DELETE: handler,
    OPTIONS: handler,
  };
}
