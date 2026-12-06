import * as Y from 'yjs';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { getSupabaseClient } from '../lib/supabaseClient';
import type {
  LiveElementLock,
  LiveLogCategory,
  LiveLogEntry,
  LivePeerPresence,
  LiveSessionState,
  LiveSharedPatch,
  LiveTransportMode,
} from '../types/liveWorkers';

const PEER_COLORS = ['#00F5D4', '#38BDF8', '#F59E0B', '#A78BFA', '#FB7185', '#34D399', '#F472B6', '#FBBF24'];
const LOCK_TTL_MS = 25_000;
const PEER_STALE_MS = 18_000;
const MAX_LOGS = 80;

function randomCode(len = 6): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof btoa === 'function') {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  return Buffer.from(bytes).toString('base64');
}

function base64ToUint8(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

import type { MechaProject } from '../types/mecha';

export interface LiveChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderColor: string;
  text: string;
  timestamp: string;
  at: number;
}

export interface LivePointerCursor {
  clientId: string;
  name: string;
  color: string;
  workshop: string;
  /** Normalized viewport/canvas ratio 0..100 */
  xPct: number;
  yPct: number;
  updatedAt: number;
}

interface WireMessage {
  kind: 'yjs-update' | 'yjs-sync-req' | 'presence' | 'leave' | 'log' | 'cursor' | 'chat' | 'full-project';
  senderId: string;
  payload: unknown;
}

type StateListener = (state: LiveSessionState) => void;
type RemotePatchListener = (patch: LiveSharedPatch) => void;
type FullProjectListener = (project: MechaProject, meta: { senderName: string; reason: string; at: number }) => void;
type ChatListener = (messages: LiveChatMessage[]) => void;
type CursorListener = (cursors: LivePointerCursor[]) => void;

/**
 * Optional, non-destructive Real-Time Collaboration Engine powered by Yjs CRDT.
 * Supports:
 *  - Instant zero-config multi-tab sync via native BroadcastChannel (`broadcast` mode)
 *  - Cross-device collaboration via Supabase Realtime Broadcast (`supabase` / `hybrid` mode)
 *  - Soft element locking with automatic TTL expiration to prevent conflicting overwrites
 *  - Live activity journal shared across connected peers
 */
class LiveCollabService {
  private doc: Y.Doc = new Y.Doc();
  private metaMap: Y.Map<unknown> = this.doc.getMap('meta');
  private locksMap: Y.Map<LiveElementLock> = this.doc.getMap('locks');

  private bc: BroadcastChannel | null = null;
  private sbChannel: RealtimeChannel | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  private remotePeers = new Map<string, LivePeerPresence>();
  private remoteCursors = new Map<string, LivePointerCursor>();
  private chatMessages: LiveChatMessage[] = [];
  private stateListeners = new Set<StateListener>();
  private patchListeners = new Set<RemotePatchListener>();
  private fullProjectListeners = new Set<FullProjectListener>();
  private chatListeners = new Set<ChatListener>();
  private cursorListeners = new Set<CursorListener>();
  private sseSource: EventSource | null = null;
  private lastProjectDigest = '';

  private state: LiveSessionState = {
    enabled: false,
    roomId: 'CI-LIVE-ALPHA',
    transport: 'hybrid',
    connected: false,
    supabaseConnected: false,
    selfClientId: `peer-${randomCode(6)}`,
    selfName: 'Ingénieur #1',
    selfAvatarId: 'manager',
    selfColor: PEER_COLORS[Math.floor(Math.random() * PEER_COLORS.length)],
    peers: [],
    locks: {},
    logs: [
      {
        id: 'boot-1',
        timestamp: new Date().toLocaleTimeString('fr-FR'),
        category: 'system',
        actor: 'Manager Live',
        avatarId: 'manager',
        message: 'Mode Live prêt (désactivé par défaut — usage solo local 100 % préservé).',
      },
    ],
    syncCount: 0,
    sharedMotorQ: null,
    lastSyncedAt: null,
  };

  private activeWorkshop = 'home';
  private selectedElementId: string | null = null;
  private selfLockedElementId: string | null = null;

  constructor() {
    this.bindDocObservers();
  }

  private bindDocObservers() {
    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === 'remote' || !this.state.enabled) return;
      this.broadcastWire({
        kind: 'yjs-update',
        senderId: this.state.selfClientId,
        payload: uint8ToBase64(update),
      });
    });

    this.metaMap.observe((_ev, tx) => {
      const q = this.metaMap.get('motorQ');
      if (typeof q === 'number' && Number.isFinite(q)) {
        this.state.sharedMotorQ = q;
      }
      if (tx.origin === 'remote') {
        this.state.syncCount++;
        this.state.lastSyncedAt = new Date().toLocaleTimeString('fr-FR');
        const patch = this.metaMap.get('lastPatch') as LiveSharedPatch | undefined;
        if (patch && patch.updatedBy !== this.state.selfClientId) {
          for (const fn of this.patchListeners) fn(patch);
        }
      }
      this.emit();
    });

    this.locksMap.observe(() => {
      this.syncLocksFromDoc();
      this.emit();
    });
  }

  private syncLocksFromDoc() {
    const now = Date.now();
    const next: Record<string, LiveElementLock> = {};
    this.locksMap.forEach((lock, key) => {
      if (lock && lock.expiresAt > now) {
        next[key] = lock;
      }
    });
    this.state.locks = next;
  }

  private buildPeersList(): LivePeerPresence[] {
    const now = Date.now();
    const self: LivePeerPresence = {
      clientId: this.state.selfClientId,
      name: this.state.selfName,
      avatarId: this.state.selfAvatarId,
      color: this.state.selfColor,
      activeWorkshop: this.activeWorkshop,
      selectedElementId: this.selectedElementId,
      lockedElementId: this.selfLockedElementId,
      lastSeenAt: now,
      isSelf: true,
    };
    const list: LivePeerPresence[] = [self];
    for (const [id, peer] of this.remotePeers.entries()) {
      if (now - peer.lastSeenAt > PEER_STALE_MS) {
        this.remotePeers.delete(id);
      } else {
        list.push(peer);
      }
    }
    return list;
  }

  public getState(): LiveSessionState {
    this.syncLocksFromDoc();
    return {
      ...this.state,
      peers: this.buildPeersList(),
      locks: { ...this.state.locks },
      logs: [...this.state.logs],
    };
  }

  public subscribe(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    listener(this.getState());
    return () => this.stateListeners.delete(listener);
  }

  public onRemotePatch(listener: RemotePatchListener): () => void {
    this.patchListeners.add(listener);
    return () => this.patchListeners.delete(listener);
  }

  private emit() {
    const snap = this.getState();
    for (const fn of this.stateListeners) fn(snap);
  }

  public appendLog(
    category: LiveLogCategory,
    message: string,
    opts?: { actor?: string; avatarId?: string; detail?: string; broadcast?: boolean }
  ) {
    const entry: LiveLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toLocaleTimeString('fr-FR'),
      category,
      actor: opts?.actor ?? this.state.selfName,
      avatarId: opts?.avatarId ?? this.state.selfAvatarId,
      message,
      detail: opts?.detail,
    };
    this.state.logs = [entry, ...this.state.logs].slice(0, MAX_LOGS);
    this.emit();
    if (opts?.broadcast && this.state.enabled) {
      this.broadcastWire({
        kind: 'log',
        senderId: this.state.selfClientId,
        payload: entry,
      });
    }
  }

  public setProfile(opts: { name?: string; avatarId?: string; color?: string }) {
    if (opts.name && opts.name.trim()) this.state.selfName = opts.name.trim().slice(0, 32);
    if (opts.avatarId) this.state.selfAvatarId = opts.avatarId;
    if (opts.color) this.state.selfColor = opts.color;
    if (this.state.enabled) this.sendPresence();
    this.emit();
  }

  public updateSelfCursor(activeWorkshop: string, selectedElementId: string | null) {
    const changed = this.activeWorkshop !== activeWorkshop || this.selectedElementId !== selectedElementId;
    this.activeWorkshop = activeWorkshop;
    this.selectedElementId = selectedElementId;
    if (changed && this.state.enabled) {
      this.sendPresence();
      this.emit();
    }
  }

  public generateNewRoomId(): string {
    return `CI-LIVE-${randomCode(4)}`;
  }

  public connect(roomId?: string, transport?: LiveTransportMode) {
    this.disconnect(true);
    const cleanRoom = (roomId || this.state.roomId || 'CI-LIVE-ALPHA')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 28) || 'CI-LIVE-ALPHA';
    const nextTransport = transport ?? this.state.transport;

    // Fresh Yjs Doc per room session
    this.doc.destroy();
    this.doc = new Y.Doc();
    this.metaMap = this.doc.getMap('meta');
    this.locksMap = this.doc.getMap('locks');
    this.bindDocObservers();
    this.remotePeers.clear();

    this.state.enabled = true;
    this.state.roomId = cleanRoom;
    this.state.transport = nextTransport;
    this.state.connected = true;
    this.state.supabaseConnected = false;

    // 1. Local multi-tab BroadcastChannel (zero-latency offline collaboration!)
    if (
      (nextTransport === 'broadcast' || nextTransport === 'hybrid') &&
      typeof BroadcastChannel !== 'undefined'
    ) {
      try {
        this.bc = new BroadcastChannel(`cinematics-live:${cleanRoom}`);
        this.bc.onmessage = (ev: MessageEvent<WireMessage>) => this.handleWire(ev.data);
      } catch {
        this.bc = null;
      }
    }

    // 2. Optional Supabase Realtime Broadcast across machines
    const sb = getSupabaseClient();
    if (
      sb &&
      (nextTransport === 'supabase' || nextTransport === 'hybrid') &&
      typeof window !== 'undefined'
    ) {
      try {
        const ch = sb.channel(`ci-live-room:${cleanRoom}`, {
          config: { broadcast: { self: false } },
        });
        ch.on('broadcast', { event: 'wire' }, ({ payload }) => {
          if (payload) this.handleWire(payload as WireMessage);
        });
        ch.subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            this.state.supabaseConnected = true;
            this.sendPresence();
            this.broadcastWire({
              kind: 'yjs-sync-req',
              senderId: this.state.selfClientId,
              payload: null,
            });
            this.emit();
          } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
            this.state.supabaseConnected = false;
            this.emit();
          }
        });
        this.sbChannel = ch;
      } catch {
        this.state.supabaseConnected = false;
      }
    }

    // 3. Optional backend Express SSE relay (auto-closes silently if no API server running)
    if (nextTransport === 'hybrid' || nextTransport === 'supabase') {
      this.attachHttpRelay(cleanRoom);
    }

    // Request initial Yjs state & heartbeat presence
    this.sendPresence();
    this.broadcastWire({
      kind: 'yjs-sync-req',
      senderId: this.state.selfClientId,
      payload: null,
    });

    if (typeof setInterval !== 'undefined') {
      this.heartbeatTimer = setInterval(() => {
        if (!this.state.enabled) return;
        this.pruneExpiredLocks();
        this.sendPresence();
        this.emit();
      }, 4500);
    }

    this.appendLog(
      'presence',
      `Session Live activée sur la room ${cleanRoom} (${nextTransport === 'hybrid' ? 'Multi-onglets + Supabase Realtime' : nextTransport}).`,
      { broadcast: true }
    );
    this.emit();
  }

  public disconnect(silent = false) {
    if (this.state.enabled) {
      this.releaseAllOwnLocks();
      this.broadcastWire({
        kind: 'leave',
        senderId: this.state.selfClientId,
        payload: { name: this.state.selfName },
      });
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    try {
      this.bc?.close();
    } catch {
      // ignore
    }
    this.bc = null;
    if (this.sseSource) {
      try {
        this.sseSource.close();
      } catch {
        // ignore
      }
      this.sseSource = null;
    }
    this.remoteCursors.clear();
    this.emitCursors();
    if (this.sbChannel) {
      try {
        const sb = getSupabaseClient();
        if (sb) void sb.removeChannel(this.sbChannel);
      } catch {
        // ignore
      }
      this.sbChannel = null;
    }
    this.remotePeers.clear();
    this.state.enabled = false;
    this.state.connected = false;
    this.state.supabaseConnected = false;
    if (!silent) {
      this.appendLog('presence', 'Mode Live mis en pause (retour en édition solo locale).');
    }
    this.emit();
  }

  private broadcastWire(msg: WireMessage) {
    if (this.bc) {
      try {
        this.bc.postMessage(msg);
      } catch {
        // ignore
      }
    }
    if (this.sbChannel && this.state.supabaseConnected) {
      try {
        void this.sbChannel.send({ type: 'broadcast', event: 'wire', payload: msg });
      } catch {
        // ignore
      }
    }
  }

  private handleWire(msg: WireMessage) {
    if (!msg || msg.senderId === this.state.selfClientId) return;
    if (msg.kind === 'yjs-update' && typeof msg.payload === 'string') {
      try {
        const bytes = base64ToUint8(msg.payload);
        Y.applyUpdate(this.doc, bytes, 'remote');
      } catch {
        // ignore corrupt packet
      }
    } else if (msg.kind === 'yjs-sync-req') {
      const full = Y.encodeStateAsUpdate(this.doc);
      if (full.length > 0) {
        this.broadcastWire({
          kind: 'yjs-update',
          senderId: this.state.selfClientId,
          payload: uint8ToBase64(full),
        });
      }
      this.sendPresence();
    } else if (msg.kind === 'presence' && msg.payload && typeof msg.payload === 'object') {
      const peer = msg.payload as LivePeerPresence;
      const isNew = !this.remotePeers.has(peer.clientId);
      this.remotePeers.set(peer.clientId, { ...peer, isSelf: false, lastSeenAt: Date.now() });
      if (isNew) {
        this.appendLog('presence', `${peer.name} a rejoint la room Live (${peer.activeWorkshop}).`, {
          actor: peer.name,
          avatarId: peer.avatarId,
        });
      }
      this.emit();
    } else if (msg.kind === 'leave') {
      const left = this.remotePeers.get(msg.senderId);
      this.remotePeers.delete(msg.senderId);
      if (left) {
        this.appendLog('presence', `${left.name} a quitté la room Live.`, {
          actor: left.name,
          avatarId: left.avatarId,
        });
      }
      this.emit();
    } else if (msg.kind === 'log' && msg.payload && typeof msg.payload === 'object') {
      const entry = msg.payload as LiveLogEntry;
      if (!this.state.logs.some((l) => l.id === entry.id)) {
        this.state.logs = [entry, ...this.state.logs].slice(0, MAX_LOGS);
        this.emit();
      }
    } else if (msg.kind === 'cursor' && msg.payload && typeof msg.payload === 'object') {
      const c = msg.payload as LivePointerCursor;
      if (c.clientId !== this.state.selfClientId) {
        this.remoteCursors.set(c.clientId, { ...c, updatedAt: Date.now() });
        this.emitCursors();
      }
    } else if (msg.kind === 'chat' && msg.payload && typeof msg.payload === 'object') {
      const m = msg.payload as LiveChatMessage;
      if (!this.chatMessages.some((x) => x.id === m.id)) {
        this.chatMessages = [...this.chatMessages, m].slice(-120);
        this.emitChat();
      }
    } else if (msg.kind === 'full-project' && msg.payload && typeof msg.payload === 'object') {
      const env = msg.payload as {
        project: MechaProject;
        senderName: string;
        reason: string;
        digest: string;
        at: number;
      };
      if (env.project && env.digest && env.digest !== this.lastProjectDigest) {
        this.lastProjectDigest = env.digest;
        this.state.syncCount++;
        this.state.lastSyncedAt = new Date().toLocaleTimeString('fr-FR');
        this.appendLog(
          'sync',
          `Projet synchronisé depuis ${env.senderName} (${env.reason})`,
          { actor: env.senderName }
        );
        for (const fn of this.fullProjectListeners) {
          try {
            fn(env.project, { senderName: env.senderName, reason: env.reason, at: env.at });
          } catch {
            // ignore
          }
        }
        this.emit();
      }
    }
  }

  private emitChat() {
    const snap = [...this.chatMessages];
    for (const fn of this.chatListeners) {
      try {
        fn(snap);
      } catch {
        // ignore
      }
    }
  }

  private emitCursors() {
    const now = Date.now();
    for (const [k, v] of this.remoteCursors.entries()) {
      if (now - v.updatedAt > 12_000) this.remoteCursors.delete(k);
    }
    const snap = Array.from(this.remoteCursors.values());
    for (const fn of this.cursorListeners) {
      try {
        fn(snap);
      } catch {
        // ignore
      }
    }
  }

  public subscribeFullProject(listener: FullProjectListener): () => void {
    this.fullProjectListeners.add(listener);
    return () => this.fullProjectListeners.delete(listener);
  }

  public subscribeChat(listener: ChatListener): () => void {
    this.chatListeners.add(listener);
    listener([...this.chatMessages]);
    return () => this.chatListeners.delete(listener);
  }

  public subscribeCursors(listener: CursorListener): () => void {
    this.cursorListeners.add(listener);
    listener(Array.from(this.remoteCursors.values()));
    return () => this.cursorListeners.delete(listener);
  }

  public getChatMessages(): LiveChatMessage[] {
    return [...this.chatMessages];
  }

  public getInviteUrl(roomId?: string): string {
    const code = (roomId || this.state.roomId || 'SI-DUO-ALPHA').toUpperCase();
    if (typeof window === 'undefined') return `?room=${code}`;
    const url = new URL(window.location.href);
    url.searchParams.set('room', code);
    return url.toString();
  }

  public sendChatMessage(text: string): LiveChatMessage | null {
    const clean = text.trim();
    if (!clean) return null;
    const msg: LiveChatMessage = {
      id: `chat-${Date.now()}-${randomCode(4)}`,
      senderId: this.state.selfClientId,
      senderName: this.state.selfName,
      senderColor: this.state.selfColor,
      text: clean.slice(0, 500),
      timestamp: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      at: Date.now(),
    };
    this.chatMessages = [...this.chatMessages, msg].slice(-120);
    this.emitChat();
    if (this.state.enabled) {
      this.broadcastWire({ kind: 'chat', senderId: this.state.selfClientId, payload: msg });
      this.pushRelay({ kind: 'chat', senderId: this.state.selfClientId, payload: msg });
    }
    return msg;
  }

  public publishPointer(xPct: number, yPct: number, workshop: string) {
    if (!this.state.enabled) return;
    const cursor: LivePointerCursor = {
      clientId: this.state.selfClientId,
      name: this.state.selfName,
      color: this.state.selfColor,
      workshop,
      xPct: Math.max(0, Math.min(100, Math.round(xPct * 10) / 10)),
      yPct: Math.max(0, Math.min(100, Math.round(yPct * 10) / 10)),
      updatedAt: Date.now(),
    };
    this.broadcastWire({ kind: 'cursor', senderId: this.state.selfClientId, payload: cursor });
  }

  /** Synchronise un snapshot complet MechaProject (solides, liaisons, segments, SysML) entre pairs Live */
  public publishFullProject(project: MechaProject, reason = 'Modification atelier') {
    if (!this.state.enabled) return;
    const serialized = JSON.stringify({
      id: project.id,
      name: project.name,
      solids: project.solids.length,
      joints: project.joints,
      segments: project.kinematics.segments,
      reqs: project.requirements.length,
      bdd: project.bddBlocks.length,
      mu: project.mu,
      mi: project.mi,
    });
    const digest = `${project.id}:${serialized.length}:${serialized.slice(-48)}`;
    if (digest === this.lastProjectDigest) return;
    this.lastProjectDigest = digest;
    const payload = {
      project,
      senderName: this.state.selfName,
      reason,
      digest,
      at: Date.now(),
    };
    this.doc.transact(() => {
      this.metaMap.set('fullProjectJson', JSON.stringify(payload));
    }, 'local');
    this.state.syncCount++;
    this.state.lastSyncedAt = new Date().toLocaleTimeString('fr-FR');
    const wire: WireMessage = {
      kind: 'full-project',
      senderId: this.state.selfClientId,
      payload,
    };
    this.broadcastWire(wire);
    this.pushRelay(wire);
    this.appendLog('sync', `${reason} diffusée (${project.solids.length}S / ${project.joints.length}L)`, {
      broadcast: true,
    });
    this.emit();
  }

  /** Optional Express/Vercel SSE fallback relay when running against backend server */
  public attachHttpRelay(roomId: string) {
    if (typeof window === 'undefined' || typeof EventSource === 'undefined') return;
    if (this.sseSource) {
      this.sseSource.close();
      this.sseSource = null;
    }
    try {
      const es = new EventSource(`/api/v1/collab/${encodeURIComponent(roomId)}/stream`);
      es.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data) as WireMessage;
          if (msg && msg.senderId !== this.state.selfClientId) {
            this.handleWire(msg);
          }
        } catch {
          // ignore malformed event
        }
      };
      es.onerror = () => {
        // Silently close if relay endpoint isn't running (BroadcastChannel + Supabase stay active!)
        es.close();
        if (this.sseSource === es) this.sseSource = null;
      };
      this.sseSource = es;
    } catch {
      this.sseSource = null;
    }
  }

  private pushRelay(msg: WireMessage) {
    if (!this.sseSource || typeof fetch !== 'function') return;
    void fetch(`/api/v1/collab/${encodeURIComponent(this.state.roomId)}/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(msg),
    }).catch(() => undefined);
  }

  private sendPresence() {
    const payload: LivePeerPresence = {
      clientId: this.state.selfClientId,
      name: this.state.selfName,
      avatarId: this.state.selfAvatarId,
      color: this.state.selfColor,
      activeWorkshop: this.activeWorkshop,
      selectedElementId: this.selectedElementId,
      lockedElementId: this.selfLockedElementId,
      lastSeenAt: Date.now(),
    };
    this.broadcastWire({ kind: 'presence', senderId: this.state.selfClientId, payload });
  }

  // ---- Shared State & Soft Element Locking ----

  public publishProjectPatch(patch: Omit<LiveSharedPatch, 'updatedBy' | 'updatedAt'>) {
    if (!this.state.enabled) return;
    const full: LiveSharedPatch = {
      ...patch,
      updatedBy: this.state.selfClientId,
      updatedAt: Date.now(),
    };
    this.doc.transact(() => {
      this.metaMap.set('lastPatch', full);
      if (typeof patch.motorQ === 'number') {
        this.metaMap.set('motorQ', patch.motorQ);
      }
    }, 'local');
    this.state.syncCount++;
    this.state.lastSyncedAt = new Date().toLocaleTimeString('fr-FR');
    this.appendLog('sync', patch.summary, { broadcast: true });
    this.emit();
  }

  public publishMotorQ(q: number) {
    this.state.sharedMotorQ = q;
    if (!this.state.enabled) {
      this.emit();
      return;
    }
    this.doc.transact(() => {
      this.metaMap.set('motorQ', q);
    }, 'local');
    this.emit();
  }

  public acquireLock(elementId: string, elementLabel: string): { ok: boolean; holder?: string } {
    this.syncLocksFromDoc();
    const existing = this.state.locks[elementId];
    const now = Date.now();
    if (existing && existing.ownerId !== this.state.selfClientId && existing.expiresAt > now) {
      return { ok: false, holder: existing.ownerName };
    }
    const lock: LiveElementLock = {
      elementId,
      elementLabel,
      ownerId: this.state.selfClientId,
      ownerName: this.state.selfName,
      ownerColor: this.state.selfColor,
      ownerAvatarId: this.state.selfAvatarId,
      acquiredAt: now,
      expiresAt: now + LOCK_TTL_MS,
    };
    this.selfLockedElementId = elementId;
    this.doc.transact(() => {
      this.locksMap.set(elementId, lock);
    }, 'local');
    this.appendLog('lock', `Verrou léger posé sur « ${elementLabel} » (25s).`, { broadcast: true });
    this.sendPresence();
    return { ok: true };
  }

  public releaseLock(elementId: string) {
    const existing = this.locksMap.get(elementId);
    if (existing && existing.ownerId === this.state.selfClientId) {
      this.doc.transact(() => {
        this.locksMap.delete(elementId);
      }, 'local');
      if (this.selfLockedElementId === elementId) this.selfLockedElementId = null;
      this.appendLog('lock', `Verrou libéré sur « ${existing.elementLabel} ».`, { broadcast: true });
      this.sendPresence();
    }
  }

  private releaseAllOwnLocks() {
    this.doc.transact(() => {
      const toDelete: string[] = [];
      this.locksMap.forEach((lock, key) => {
        if (lock.ownerId === this.state.selfClientId) toDelete.push(key);
      });
      toDelete.forEach((k) => this.locksMap.delete(k));
    }, 'local');
    this.selfLockedElementId = null;
  }

  private pruneExpiredLocks() {
    const now = Date.now();
    const expired: string[] = [];
    this.locksMap.forEach((lock, key) => {
      if (lock.expiresAt <= now) expired.push(key);
    });
    if (expired.length > 0) {
      this.doc.transact(() => {
        expired.forEach((k) => this.locksMap.delete(k));
      }, 'local');
    }
  }

  /** Export base64 Yjs snapshot for diagnostics / persistence tests */
  public encodeSnapshotBase64(): string {
    return uint8ToBase64(Y.encodeStateAsUpdate(this.doc));
  }

  public clearLogs() {
    this.state.logs = [];
    this.emit();
  }
}

export const liveCollabService = new LiveCollabService();
