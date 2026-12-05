/* ============================================================================
 * SI-STUDIO BACKEND — COUCHE DE PERSISTANCE (PROJETS, SNAPSHOTS, ROOMS, LOGS IA)
 * Zéro dépendance native : fonctionne en mémoire, Edge/Vercel, Next.js App Router,
 * ou sauvegardé en JSON / PostgreSQL (cf. `src/server/schema.sql`).
 * Développement de RYAD YAZIDI.
 * ========================================================================== */

export interface StoredProjectSnapshot {
  id: string;
  projectId: string;
  version: number;
  label: string;
  author: string;
  createdAt: string;
  payload: Record<string, unknown>;
}

export interface StoredProjectRecord {
  id: string;
  name: string;
  description: string;
  owner: string;
  tags: string[];
  version: number;
  createdAt: string;
  updatedAt: string;
  payload: Record<string, unknown>;
  sparkConfig: {
    doomBgEnabled: boolean;
    doomIntensity: number;
    activeTheme: 'si-studio' | 'si-spark';
  };
  snapshots: StoredProjectSnapshot[];
}

export interface StoredRoomPeer {
  clientId: string;
  displayName: string;
  avatarId: string;
  color: string;
  activeWorkshop: string;
  selectedElementId: string | null;
  lastSeenAt: string;
}

export interface StoredRoomLock {
  elementId: string;
  elementLabel: string;
  ownerId: string;
  ownerName: string;
  expiresAtMs: number;
}

export interface StoredRoomEvent {
  id: string;
  roomId: string;
  seq: number;
  clientId: string;
  actor: string;
  kind: string;
  summary: string;
  yjsUpdateBase64?: string;
  data?: Record<string, unknown>;
  createdAt: string;
}

export interface StoredLiveRoom {
  roomId: string;
  title: string;
  projectId?: string;
  hostName: string;
  createdAt: string;
  updatedAt: string;
  latestYjsBase64?: string;
  peers: Record<string, StoredRoomPeer>;
  locks: Record<string, StoredRoomLock>;
  events: StoredRoomEvent[];
}

export interface StoredAgentRunLog {
  id: string;
  agentId: string;
  actor: string;
  roomId?: string;
  model: string;
  mode: 'gemini-live' | 'dry-run-fallback';
  promptPreview: string;
  zodValid: boolean;
  durationMs: number;
  estimatedTokens: number;
  estimatedCostUsd: number;
  status: 'ok' | 'error';
  errorMessage?: string;
  createdAt: string;
}

export interface StoreSnapshotJson {
  projects: StoredProjectRecord[];
  rooms: StoredLiveRoom[];
  agentLogs: StoredAgentRunLog[];
}

type RoomEventListener = (event: StoredRoomEvent) => void;

const MAX_ROOM_EVENTS = 250;
const MAX_AGENT_LOGS = 500;
const PEER_STALE_MS = 60_000;

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

export class SiStudioMemoryStore {
  private projects = new Map<string, StoredProjectRecord>();
  private rooms = new Map<string, StoredLiveRoom>();
  private agentLogs: StoredAgentRunLog[] = [];
  private roomListeners = new Map<string, Set<RoomEventListener>>();
  private onDirty?: (snapshot: StoreSnapshotJson) => void;

  constructor(initial?: Partial<StoreSnapshotJson>, onDirty?: (snapshot: StoreSnapshotJson) => void) {
    if (initial?.projects) {
      for (const p of initial.projects) this.projects.set(p.id, p);
    }
    if (initial?.rooms) {
      for (const r of initial.rooms) this.rooms.set(r.roomId, r);
    }
    if (initial?.agentLogs) {
      this.agentLogs = [...initial.agentLogs].slice(0, MAX_AGENT_LOGS);
    }
    this.onDirty = onDirty;
  }

  public dump(): StoreSnapshotJson {
    return {
      projects: Array.from(this.projects.values()),
      rooms: Array.from(this.rooms.values()),
      agentLogs: [...this.agentLogs],
    };
  }

  private notifyDirty() {
    this.onDirty?.(this.dump());
  }

  /* ------------------------------------------------------------------------
   * 1. PROJETS & SNAPSHOTS VERSIONNÉS
   * ---------------------------------------------------------------------- */
  public listProjects() {
    return Array.from(this.projects.values())
      .map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        owner: p.owner,
        tags: p.tags,
        version: p.version,
        snapshotsCount: p.snapshots.length,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        sparkConfig: p.sparkConfig,
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public getProject(id: string): StoredProjectRecord | null {
    return this.projects.get(id) ?? null;
  }

  public createProject(input: {
    id?: string;
    name: string;
    description?: string;
    owner?: string;
    tags?: string[];
    payload: Record<string, unknown>;
    sparkConfig?: {
      doomBgEnabled: boolean;
      doomIntensity: number;
      activeTheme: 'si-studio' | 'si-spark';
    };
  }): StoredProjectRecord {
    const now = new Date().toISOString();
    const id = input.id?.trim() || makeId('PRJ');
    const initialSnap: StoredProjectSnapshot = {
      id: makeId('SNAP'),
      projectId: id,
      version: 1,
      label: 'Snapshot initial v1',
      author: input.owner ?? 'RYAD YAZIDI',
      createdAt: now,
      payload: input.payload,
    };
    const record: StoredProjectRecord = {
      id,
      name: input.name,
      description: input.description ?? '',
      owner: input.owner ?? 'RYAD YAZIDI',
      tags: input.tags ?? ['ISO-3952', 'SysML'],
      version: 1,
      createdAt: now,
      updatedAt: now,
      payload: input.payload,
      sparkConfig: input.sparkConfig ?? {
        doomBgEnabled: true,
        doomIntensity: 65,
        activeTheme: 'si-studio',
      },
      snapshots: [initialSnap],
    };
    this.projects.set(id, record);
    this.notifyDirty();
    return record;
  }

  public updateProject(
    id: string,
    patch: {
      name?: string;
      description?: string;
      tags?: string[];
      payload?: Record<string, unknown>;
      commitMessage?: string;
      createSnapshot?: boolean;
      author?: string;
    }
  ): StoredProjectRecord | null {
    const existing = this.projects.get(id);
    if (!existing) return null;
    const now = new Date().toISOString();
    const nextVersion = existing.version + 1;
    const nextPayload = patch.payload ?? existing.payload;
    const nextSnapshots = [...existing.snapshots];

    if (patch.createSnapshot || patch.commitMessage) {
      nextSnapshots.unshift({
        id: makeId('SNAP'),
        projectId: id,
        version: nextVersion,
        label: patch.commitMessage?.trim() || `Révision v${nextVersion}`,
        author: patch.author ?? existing.owner,
        createdAt: now,
        payload: nextPayload,
      });
    }

    const updated: StoredProjectRecord = {
      ...existing,
      name: patch.name ?? existing.name,
      description: patch.description ?? existing.description,
      tags: patch.tags ?? existing.tags,
      version: nextVersion,
      updatedAt: now,
      payload: nextPayload,
      snapshots: nextSnapshots.slice(0, 50),
    };
    this.projects.set(id, updated);
    this.notifyDirty();
    return updated;
  }

  public addSnapshot(
    projectId: string,
    input: { label: string; author: string; payload: Record<string, unknown> }
  ): StoredProjectSnapshot | null {
    const existing = this.projects.get(projectId);
    if (!existing) return null;
    const now = new Date().toISOString();
    existing.version += 1;
    existing.updatedAt = now;
    existing.payload = input.payload;
    const snap: StoredProjectSnapshot = {
      id: makeId('SNAP'),
      projectId,
      version: existing.version,
      label: input.label,
      author: input.author,
      createdAt: now,
      payload: input.payload,
    };
    existing.snapshots.unshift(snap);
    existing.snapshots = existing.snapshots.slice(0, 50);
    this.notifyDirty();
    return snap;
  }

  public deleteProject(id: string): boolean {
    const ok = this.projects.delete(id);
    if (ok) this.notifyDirty();
    return ok;
  }

  /* ------------------------------------------------------------------------
   * 2. ROOMS LIVE, PRÉSENCE, VERROUS SOUPLES & JOURNAL D'ÉVÉNEMENTS
   * ---------------------------------------------------------------------- */
  private pruneRoom(room: StoredLiveRoom) {
    const nowMs = Date.now();
    for (const [elId, lock] of Object.entries(room.locks)) {
      if (lock.expiresAtMs <= nowMs) delete room.locks[elId];
    }
    for (const [cid, peer] of Object.entries(room.peers)) {
      if (nowMs - Date.parse(peer.lastSeenAt) > PEER_STALE_MS) {
        delete room.peers[cid];
      }
    }
  }

  public listRooms() {
    return Array.from(this.rooms.values()).map((r) => {
      this.pruneRoom(r);
      return {
        roomId: r.roomId,
        title: r.title,
        projectId: r.projectId,
        hostName: r.hostName,
        peersCount: Object.keys(r.peers).length,
        locksCount: Object.keys(r.locks).length,
        eventsCount: r.events.length,
        updatedAt: r.updatedAt,
      };
    });
  }

  public getOrCreateRoom(input: {
    roomId?: string;
    title?: string;
    projectId?: string;
    hostName?: string;
  }): StoredLiveRoom {
    const id = (
      input.roomId?.trim().toUpperCase() ||
      `SI-LIVE-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
    ).replace(/[^A-Z0-9-]/g, '');
    const existing = this.rooms.get(id);
    if (existing) {
      this.pruneRoom(existing);
      return existing;
    }
    const now = new Date().toISOString();
    const room: StoredLiveRoom = {
      roomId: id,
      title: input.title ?? `Room ${id}`,
      projectId: input.projectId,
      hostName: input.hostName ?? 'RYAD YAZIDI',
      createdAt: now,
      updatedAt: now,
      peers: {},
      locks: {},
      events: [],
    };
    this.rooms.set(id, room);
    this.notifyDirty();
    return room;
  }

  public getRoom(roomId: string): StoredLiveRoom | null {
    const room = this.rooms.get(roomId.toUpperCase());
    if (!room) return null;
    this.pruneRoom(room);
    return room;
  }

  public joinRoom(roomId: string, peer: Omit<StoredRoomPeer, 'lastSeenAt'>): StoredLiveRoom {
    const room = this.getOrCreateRoom({ roomId });
    const now = new Date().toISOString();
    const wasPresent = Boolean(room.peers[peer.clientId]);
    room.peers[peer.clientId] = { ...peer, lastSeenAt: now };
    room.updatedAt = now;
    if (!wasPresent) {
      this.appendRoomEvent(room.roomId, {
        clientId: peer.clientId,
        actor: peer.displayName,
        kind: 'join',
        summary: `${peer.displayName} a rejoint la session (${peer.activeWorkshop}).`,
      });
    } else {
      this.notifyDirty();
    }
    return room;
  }

  public appendRoomEvent(
    roomId: string,
    ev: {
      clientId: string;
      actor: string;
      kind: string;
      summary: string;
      yjsUpdateBase64?: string;
      data?: Record<string, unknown>;
    }
  ): StoredRoomEvent {
    const room = this.getOrCreateRoom({ roomId });
    const now = new Date().toISOString();
    const seq = (room.events[0]?.seq ?? 0) + 1;
    const record: StoredRoomEvent = {
      id: makeId('EV'),
      roomId: room.roomId,
      seq,
      clientId: ev.clientId,
      actor: ev.actor,
      kind: ev.kind,
      summary: ev.summary,
      yjsUpdateBase64: ev.yjsUpdateBase64,
      data: ev.data,
      createdAt: now,
    };
    if (ev.yjsUpdateBase64) room.latestYjsBase64 = ev.yjsUpdateBase64;
    room.events.unshift(record);
    if (room.events.length > MAX_ROOM_EVENTS) room.events.length = MAX_ROOM_EVENTS;
    room.updatedAt = now;
    this.notifyDirty();

    const subs = this.roomListeners.get(room.roomId);
    if (subs) {
      for (const fn of subs) {
        try {
          fn(record);
        } catch {
          // ignore closed listener
        }
      }
    }
    return record;
  }

  public updateRoomLock(
    roomId: string,
    input: {
      clientId: string;
      ownerName: string;
      elementId: string;
      elementLabel: string;
      action: 'acquire' | 'release';
      ttlMs: number;
    }
  ): { ok: boolean; conflictOwner?: string; locks: Record<string, StoredRoomLock> } {
    const room = this.getOrCreateRoom({ roomId });
    this.pruneRoom(room);

    if (input.action === 'release') {
      const cur = room.locks[input.elementId];
      if (cur && cur.ownerId === input.clientId) {
        delete room.locks[input.elementId];
        this.appendRoomEvent(room.roomId, {
          clientId: input.clientId,
          actor: input.ownerName,
          kind: 'lock_release',
          summary: `Verrou libéré sur ${input.elementLabel}.`,
        });
      }
      return { ok: true, locks: { ...room.locks } };
    }

    const existing = room.locks[input.elementId];
    if (existing && existing.ownerId !== input.clientId) {
      return {
        ok: false,
        conflictOwner: existing.ownerName,
        locks: { ...room.locks },
      };
    }

    room.locks[input.elementId] = {
      elementId: input.elementId,
      elementLabel: input.elementLabel,
      ownerId: input.clientId,
      ownerName: input.ownerName,
      expiresAtMs: Date.now() + input.ttlMs,
    };
    this.appendRoomEvent(room.roomId, {
      clientId: input.clientId,
      actor: input.ownerName,
      kind: 'lock_acquire',
      summary: `${input.ownerName} édite ${input.elementLabel}.`,
    });
    return { ok: true, locks: { ...room.locks } };
  }

  public subscribeRoom(roomId: string, listener: RoomEventListener): () => void {
    const key = roomId.toUpperCase();
    let set = this.roomListeners.get(key);
    if (!set) {
      set = new Set();
      this.roomListeners.set(key, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
    };
  }

  /* ------------------------------------------------------------------------
   * 3. JOURNAUX D'EXÉCUTION IA (GEMINI / AGENTS SI-SPARK)
   * ---------------------------------------------------------------------- */
  public recordAgentRun(entry: Omit<StoredAgentRunLog, 'id' | 'createdAt'>): StoredAgentRunLog {
    const log: StoredAgentRunLog = {
      id: makeId('RUN'),
      createdAt: new Date().toISOString(),
      ...entry,
    };
    this.agentLogs.unshift(log);
    if (this.agentLogs.length > MAX_AGENT_LOGS) this.agentLogs.length = MAX_AGENT_LOGS;
    this.notifyDirty();
    return log;
  }

  public listAgentLogs(limit = 50): {
    logs: StoredAgentRunLog[];
    totals: { runs: number; totalTokens: number; totalCostUsd: number; avgLatencyMs: number };
  } {
    const slice = this.agentLogs.slice(0, Math.max(1, Math.min(200, limit)));
    const totalTokens = this.agentLogs.reduce((s, r) => s + r.estimatedTokens, 0);
    const totalCostUsd = Number(
      this.agentLogs.reduce((s, r) => s + r.estimatedCostUsd, 0).toFixed(6)
    );
    const avgLatencyMs =
      this.agentLogs.length > 0
        ? Math.round(this.agentLogs.reduce((s, r) => s + r.durationMs, 0) / this.agentLogs.length)
        : 0;
    return {
      logs: slice,
      totals: {
        runs: this.agentLogs.length,
        totalTokens,
        totalCostUsd,
        avgLatencyMs,
      },
    };
  }
}

export const defaultSiStudioStore = new SiStudioMemoryStore();
