import { liveCollabService } from '../services/liveCollabService';
import { workerPool } from '../services/workerPool';
import type { LiveSessionState, WorkerId, WorkerRuntimeState } from '../types/liveWorkers';

/* ============================================================================
 * SI-STUDIO — PONT MODULAIRE LIVE & FILE DE WORKERS (`src/live/liveBridge.ts`)
 * Ré-exporte les services existants + ajoute :
 *  - Statistiques agrégées de charge / file d'attente workers (pilotage DOOM BG)
 *  - Client HTTP/SSE optionnel vers `src/server/` avec repli gracieux 100 % local
 *  - Export / import de snapshot multi-workspace Yjs encodé Base64
 * ========================================================================== */

export { liveCollabService, workerPool };

export interface WorkerClusterMetrics {
  activeWorkers: number;
  totalJobs: number;
  avgLatencyMs: number;
  loadRatio: number; // 0..1 utilisé pour la lueur thermique DOOM BG
  nativeThreads: number;
  fallbackThreads: number;
  byWorker: Record<WorkerId, WorkerRuntimeState>;
}

const IDS: WorkerId[] = ['kinematics', 'media', 'sysmlAudit'];

export function computeWorkerClusterMetrics(
  states: Record<WorkerId, WorkerRuntimeState>
): WorkerClusterMetrics {
  let activeWorkers = 0;
  let totalJobs = 0;
  let latencySum = 0;
  let latencyCount = 0;
  let nativeThreads = 0;
  let fallbackThreads = 0;

  for (const id of IDS) {
    const st = states[id];
    if (st.status === 'running') activeWorkers++;
    totalJobs += st.jobsCompleted;
    if (st.lastDurationMs !== null) {
      latencySum += st.lastDurationMs;
      latencyCount++;
    }
    if (st.usingNativeWorker) nativeThreads++;
    else if (st.status === 'fallback') fallbackThreads++;
  }

  const avgLatencyMs = latencyCount > 0 ? Math.round(latencySum / latencyCount) : 0;
  const loadRatio = Math.min(1, activeWorkers / 3 + (avgLatencyMs > 120 ? 0.2 : 0));

  return {
    activeWorkers,
    totalJobs,
    avgLatencyMs,
    loadRatio,
    nativeThreads,
    fallbackThreads,
    byWorker: states,
  };
}

export interface BackendSyncConfig {
  baseUrl: string; // ex. '' (relatif) ou 'http://localhost:8787'
  apiToken?: string;
}

/**
 * Tente une synchronisation optionnelle avec le backend SI-Studio (`src/server/`).
 * Si le serveur n'est pas lancé, renvoie `{ reachable: false }` sans jamais lever d'exception.
 */
export async function probeBackendHealth(
  cfg: BackendSyncConfig = { baseUrl: '' }
): Promise<{ reachable: boolean; status?: string; uptimeSec?: number }> {
  try {
    const res = await fetch(`${cfg.baseUrl}/api/health`, {
      method: 'GET',
      headers: cfg.apiToken ? { Authorization: `Bearer ${cfg.apiToken}` } : undefined,
      signal: AbortSignal.timeout(2200),
    });
    if (!res.ok) return { reachable: false };
    const json = (await res.json()) as { status?: string; uptimeSec?: number };
    return { reachable: true, status: json.status ?? 'ok', uptimeSec: json.uptimeSec };
  } catch {
    return { reachable: false };
  }
}

export async function pushLiveEventToBackend(
  roomId: string,
  payload: {
    clientId: string;
    actor: string;
    kind:
      | 'join'
      | 'leave'
      | 'project_patch'
      | 'joint_edit'
      | 'sysml_edit'
      | 'motor_q'
      | 'lock_acquire'
      | 'lock_release'
      | 'agent_run'
      | 'worker_done'
      | 'chat';
    summary: string;
    yjsUpdateBase64?: string;
    data?: Record<string, unknown>;
  },
  cfg: BackendSyncConfig = { baseUrl: '' }
): Promise<{ synced: boolean; error?: string }> {
  try {
    const res = await fetch(`${cfg.baseUrl}/api/rooms/${encodeURIComponent(roomId)}/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cfg.apiToken ? { Authorization: `Bearer ${cfg.apiToken}` } : {}),
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return { synced: false, error: `HTTP ${res.status}` };
    return { synced: true };
  } catch {
    return { synced: false, error: 'Backend hors-ligne (mode local BroadcastChannel actif)' };
  }
}

export function buildLiveWorkspaceBundle(state: LiveSessionState): string {
  return JSON.stringify(
    {
      format: 'si-studio-live-snapshot-v1',
      exportedAt: new Date().toISOString(),
      roomId: state.roomId,
      transport: state.transport,
      peersCount: state.peers.length,
      sharedMotorQ: state.sharedMotorQ,
      yjsBase64: liveCollabService.encodeSnapshotBase64(),
      recentLogs: state.logs.slice(0, 25),
    },
    null,
    2
  );
}
