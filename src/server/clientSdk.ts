import { z } from 'zod';
import {
  AgentStructuredOutputSchema,
  ApiAgentRunRequestSchema,
  ApiCreateProjectSchema,
  ApiCreateRoomSchema,
  ApiCreateSnapshotSchema,
  ApiJoinRoomSchema,
  ApiRoomEventSchema,
  ApiRoomLockSchema,
  ApiUpdateProjectSchema,
  validateWithSchema,
  type AgentStructuredOutput,
} from '../extensions/schemas/siStudioSchemas';

export interface SiStudioClientOptions {
  baseUrl?: string; // Ex: '' (relatif /api) ou 'http://localhost:8787'
  apiToken?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export type ApiCallResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: string; offline?: boolean; issues?: unknown[] };

const HealthResponseSchema = z.object({
  status: z.string(),
  service: z.string(),
  version: z.string().optional(),
  timestamp: z.string().optional(),
  stats: z.record(z.string(), z.unknown()).optional(),
});

/**
 * SDK Client TypeScript + Zod v4 pour consommer le backend `SI-Studio`
 * (`src/server/apiRouter.ts`, Next.js App Router ou `src/server/standalone.mjs`).
 *
 * Garantit un repli gracieux (`offline: true`) si aucun serveur backend n'est actif.
 */
export class SiStudioApiClient {
  private readonly baseUrl: string;
  private readonly apiToken?: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  constructor(opts: SiStudioClientOptions = {}) {
    this.baseUrl = (opts.baseUrl ?? '').replace(/\/+$/, '');
    this.apiToken = opts.apiToken;
    this.timeoutMs = opts.timeoutMs ?? 8000;
    this.fetchFn = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  private async request<T>(
    path: string,
    init: RequestInit = {}
  ): Promise<ApiCallResult<T>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const headers: Record<string, string> = {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(this.apiToken ? { Authorization: `Bearer ${this.apiToken}` } : {}),
      ...((init.headers as Record<string, string> | undefined) ?? {}),
    };

    try {
      const res = await this.fetchFn(`${this.baseUrl}${path}`, {
        ...init,
        headers,
        signal: controller.signal,
      });
      const text = await res.text();
      let parsed: unknown = {};
      try {
        parsed = text ? JSON.parse(text) : {};
      } catch {
        parsed = { raw: text };
      }

      if (!res.ok) {
        const obj = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
        return {
          ok: false,
          status: res.status,
          error: String(obj.error ?? `Erreur HTTP ${res.status}`),
          issues: Array.isArray(obj.issues) ? obj.issues : undefined,
        };
      }

      return { ok: true, status: res.status, data: parsed as T };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        offline: true,
        error: err instanceof Error ? err.message : 'Serveur backend indisponible.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  /* ── Santé ─────────────────────────────────────────────────────────────── */
  async health(): Promise<ApiCallResult<z.infer<typeof HealthResponseSchema>>> {
    const r = await this.request<unknown>('/api/health');
    if (!r.ok) return r;
    const v = validateWithSchema(HealthResponseSchema, r.data);
    if (!v.ok) {
      return { ok: false, status: r.status, error: 'Réponse /api/health invalide', issues: v.issues };
    }
    return { ok: true, status: r.status, data: v.data };
  }

  /* ── Projets & Snapshots versionnés ────────────────────────────────────── */
  listProjects() {
    return this.request<{ projects: Array<Record<string, unknown>> }>('/api/projects');
  }

  getProject(id: string) {
    return this.request<{ project: Record<string, unknown> }>(
      `/api/projects/${encodeURIComponent(id)}`
    );
  }

  async createProject(input: z.input<typeof ApiCreateProjectSchema>) {
    const v = validateWithSchema(ApiCreateProjectSchema, input);
    if (!v.ok) {
      return { ok: false as const, status: 400, error: 'Validation Zod client échouée', issues: v.issues };
    }
    return this.request<{ project: Record<string, unknown> }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(v.data),
    });
  }

  async updateProject(id: string, input: z.input<typeof ApiUpdateProjectSchema>) {
    const v = validateWithSchema(ApiUpdateProjectSchema, input);
    if (!v.ok) {
      return { ok: false as const, status: 400, error: 'Validation Zod client échouée', issues: v.issues };
    }
    return this.request<{ project: Record<string, unknown> }>(
      `/api/projects/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(v.data),
      }
    );
  }

  deleteProject(id: string) {
    return this.request<{ deleted: boolean; id: string }>(
      `/api/projects/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
  }

  listSnapshots(projectId: string) {
    return this.request<{ snapshots: Array<Record<string, unknown>> }>(
      `/api/projects/${encodeURIComponent(projectId)}/snapshots`
    );
  }

  async createSnapshot(projectId: string, input: z.input<typeof ApiCreateSnapshotSchema>) {
    const v = validateWithSchema(ApiCreateSnapshotSchema, input);
    if (!v.ok) {
      return { ok: false as const, status: 400, error: 'Validation Zod client échouée', issues: v.issues };
    }
    return this.request<{ snapshot: Record<string, unknown> }>(
      `/api/projects/${encodeURIComponent(projectId)}/snapshots`,
      {
        method: 'POST',
        body: JSON.stringify(v.data),
      }
    );
  }

  /* ── Rooms Live, Présence, Verrous TTL & SSE ───────────────────────────── */
  listRooms() {
    return this.request<{ rooms: Array<Record<string, unknown>> }>('/api/rooms');
  }

  getRoom(roomId: string) {
    return this.request<{ room: Record<string, unknown> }>(
      `/api/rooms/${encodeURIComponent(roomId)}`
    );
  }

  async createRoom(input: z.input<typeof ApiCreateRoomSchema>) {
    const v = validateWithSchema(ApiCreateRoomSchema, input);
    if (!v.ok) {
      return { ok: false as const, status: 400, error: 'Validation Zod client échouée', issues: v.issues };
    }
    return this.request<{ room: Record<string, unknown> }>('/api/rooms', {
      method: 'POST',
      body: JSON.stringify(v.data),
    });
  }

  async joinRoom(roomId: string, input: z.input<typeof ApiJoinRoomSchema>) {
    const v = validateWithSchema(ApiJoinRoomSchema, input);
    if (!v.ok) {
      return { ok: false as const, status: 400, error: 'Validation Zod client échouée', issues: v.issues };
    }
    return this.request<{ room: Record<string, unknown> }>(
      `/api/rooms/${encodeURIComponent(roomId)}/join`,
      {
        method: 'POST',
        body: JSON.stringify(v.data),
      }
    );
  }

  async updateLock(roomId: string, input: z.input<typeof ApiRoomLockSchema>) {
    const v = validateWithSchema(ApiRoomLockSchema, input);
    if (!v.ok) {
      return { ok: false as const, status: 400, error: 'Validation Zod client échouée', issues: v.issues };
    }
    return this.request<{ ok: boolean; lock?: Record<string, unknown>; holder?: Record<string, unknown> }>(
      `/api/rooms/${encodeURIComponent(roomId)}/locks`,
      {
        method: 'POST',
        body: JSON.stringify(v.data),
      }
    );
  }

  listRoomEvents(roomId: string, sinceSeq = 0) {
    const qs = sinceSeq > 0 ? `?sinceSeq=${encodeURIComponent(String(sinceSeq))}` : '';
    return this.request<{ roomId: string; events: Array<Record<string, unknown>> }>(
      `/api/rooms/${encodeURIComponent(roomId)}/events${qs}`
    );
  }

  async postRoomEvent(roomId: string, input: z.input<typeof ApiRoomEventSchema>) {
    const v = validateWithSchema(ApiRoomEventSchema, input);
    if (!v.ok) {
      return { ok: false as const, status: 400, error: 'Validation Zod client échouée', issues: v.issues };
    }
    return this.request<{ event: Record<string, unknown> }>(
      `/api/rooms/${encodeURIComponent(roomId)}/events`,
      {
        method: 'POST',
        body: JSON.stringify(v.data),
      }
    );
  }

  /**
   * Abonnement SSE navigateur optionnel au flux d'une room Live.
   * Retourne une fonction de désabonnement sûre (no-op si `EventSource` absent).
   */
  subscribeRoomStream(
    roomId: string,
    handlers: {
      onEvent?: (payload: unknown) => void;
      onError?: (err: unknown) => void;
    }
  ): () => void {
    if (typeof EventSource === 'undefined') return () => {};
    const url = `${this.baseUrl}/api/rooms/${encodeURIComponent(roomId)}/stream`;
    const es = new EventSource(url);
    es.onmessage = (ev) => {
      try {
        handlers.onEvent?.(JSON.parse(ev.data));
      } catch {
        handlers.onEvent?.(ev.data);
      }
    };
    es.onerror = (err) => {
      handlers.onError?.(err);
    };
    return () => es.close();
  }

  /* ── Orchestration sécurisée des agents Gemini ─────────────────────────── */
  async runAgent(
    input: z.input<typeof ApiAgentRunRequestSchema>
  ): Promise<
    ApiCallResult<{ runLogId: string; output: AgentStructuredOutput; warning?: string }>
  > {
    const v = validateWithSchema(ApiAgentRunRequestSchema, input);
    if (!v.ok) {
      return { ok: false, status: 400, error: 'Validation Zod client échouée', issues: v.issues };
    }
    const r = await this.request<{
      runLogId: string;
      output: unknown;
      warning?: string;
    }>('/api/agents/run', {
      method: 'POST',
      body: JSON.stringify(v.data),
    });
    if (!r.ok) return r;
    const outCheck = AgentStructuredOutputSchema.safeParse(r.data.output);
    if (!outCheck.success) {
      return {
        ok: false,
        status: r.status,
        error: 'Sortie agent non conforme au schéma Zod',
        issues: outCheck.error.issues,
      };
    }
    return {
      ok: true,
      status: r.status,
      data: {
        runLogId: r.data.runLogId,
        output: outCheck.data,
        ...(r.data.warning ? { warning: r.data.warning } : {}),
      },
    };
  }

  listAgentLogs(limit = 50) {
    return this.request<{ logs: Array<Record<string, unknown>> }>(
      `/api/agents/logs?limit=${encodeURIComponent(String(limit))}`
    );
  }

  /* ── Endpoints versionnés `/api/v1/*` (Master Prompt V5 §9) ─────────────── */

  analyzeKinematicsV1(payload: {
    projectName?: string;
    solids: Array<{ id: string; name: string; isGround?: boolean; massKg?: number }>;
    joints: Array<{
      id: string;
      name?: string;
      type: string;
      solid1: string;
      solid2: string;
      axis?: 'x' | 'y' | 'z';
      x?: number;
      y?: number;
    }>;
    includeGaussRank?: boolean;
  }) {
    return this.request<{
      apiVersion: 'v1';
      assumptions?: string[];
      topology: Record<string, unknown>;
      rank?: Record<string, unknown> | null;
    }>('/api/v1/kinematics/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  solveLoopV1(payload: Record<string, unknown>) {
    return this.request<{
      apiVersion: 'v1';
      kind: string;
      report: Record<string, unknown>;
    }>('/api/v1/kinematics/solve-loop', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  validateSysmlV1(pkg: unknown) {
    return this.request<{
      apiVersion: 'v1';
      valid: boolean;
      summary?: Record<string, number>;
      warnings?: string[];
      issues?: unknown[];
    }>('/api/v1/sysml/validate', {
      method: 'POST',
      body: JSON.stringify(pkg),
    });
  }

  listSparkAgentsV1() {
    return this.request<{
      apiVersion: 'v1';
      count: number;
      liveGeminiConfigured: boolean;
      agents: Array<Record<string, unknown>>;
    }>('/api/v1/spark/agents');
  }

  listSparkHistoryV1(limit = 50) {
    return this.request<{
      apiVersion: 'v1';
      count: number;
      logs: Array<Record<string, unknown>>;
    }>(`/api/v1/spark/history?limit=${encodeURIComponent(String(limit))}`);
  }
}
