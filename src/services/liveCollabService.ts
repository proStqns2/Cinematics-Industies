import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { getSupabaseClient } from '../lib/supabaseClient';
import type {
  LiveElementLock,
  LiveLogCategory,
  LiveLogEntry,
  LiveCommentThread,
  LiveRoomSnapshot,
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
 * SI-Spark Multi-Work client: Yjs local persistence, optional same-device BroadcastChannel,
 * and capability-authenticated Cloudflare WebSocket transport. The UI reports each transport
 * independently; local presence never implies cross-device connectivity.
 */
class LiveCollabService {
  private doc: Y.Doc = new Y.Doc();
  private metaMap: Y.Map<unknown> = this.doc.getMap('meta');
  private locksMap: Y.Map<LiveElementLock> = this.doc.getMap('locks');

  private bc: BroadcastChannel | null = null;
  private sbChannel: RealtimeChannel | null = null;
  private ws: WebSocket | null = null;
  private indexedDb: IndexeddbPersistence | null = null;
  private sessionToken: string | null = null;
  private invitationToken: string | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private intentionalDisconnect = false;
  private pendingCommands = new Map<string, { resolve: (value: Record<string, unknown>) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();

  private remotePeers = new Map<string, LivePeerPresence>();
  private remoteCursors = new Map<string, LivePointerCursor>();
  private chatMessages: LiveChatMessage[] = [];
  private stateListeners = new Set<StateListener>();
  private patchListeners = new Set<RemotePatchListener>();
  private fullProjectListeners = new Set<FullProjectListener>();
  private chatListeners = new Set<ChatListener>();
  private cursorListeners = new Set<CursorListener>();
  private lastProjectDigest = '';
  private lastProjectSerialized = '';

  private state: LiveSessionState = {
    enabled: false,
    roomId: 'CI-LIVE-ALPHA',
    transport: 'cloudflare',
    connected: false,
    supabaseConnected: false,
    collabConnected: false,
    localConnected: false,
    connectionError: null,
    role: null,
    selfClientId: `peer-${randomCode(6)}`,
    selfMemberId: null,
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
    comments: [],
    snapshots: [],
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
    if (this.state.collabConnected) return;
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
      comments: [...this.state.comments],
      snapshots: [...this.state.snapshots],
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

  private async roomRequest(body: Record<string, unknown>) {
    const response = await fetch('/api/rooms/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.ok) throw new Error(data?.message || data?.code || `Room API: HTTP ${response.status}`);
    return data;
  }

  public async createSecureRoom() {
    const data = await this.roomRequest({ action: 'create' });
    this.sessionToken = data.token;
    this.invitationToken = data.inviteToken;
    return { roomId: data.roomId as string, role: data.role as 'owner' };
  }

  public async joinSecureRoom(roomId: string, inviteToken: string) {
    const data = await this.roomRequest({ action: 'join', roomId, inviteToken });
    this.sessionToken = data.token;
    this.invitationToken = data.inviteToken;
    return { roomId: data.roomId as string, role: data.role as 'owner' | 'editor' | 'reader' };
  }

  public async createInviteUrl(roomId: string, role: 'editor' | 'reader' = 'editor') {
    if (!this.sessionToken) throw new Error('Aucune session sécurisée de room. Reconnectez-vous.');
    const data = await this.roomRequest({ action: 'invite', roomId, token: this.sessionToken, role, hours: 72 });
    const url = new URL(window.location.href);
    url.searchParams.set('room', roomId);
    url.hash = new URLSearchParams({ room: roomId, invite: data.inviteToken }).toString();
    return url.toString();
  }

  public connect(roomId?: string, transport?: LiveTransportMode) {
    this.disconnect(true, true);
    const suppliedRoom = (roomId || this.state.roomId || 'CI-LIVE-ALPHA').trim();
    const cleanRoom = /^room-[a-f0-9]{32}$/.test(suppliedRoom)
      ? suppliedRoom
      : suppliedRoom.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 28) || 'CI-LIVE-ALPHA';
    const nextTransport = transport ?? this.state.transport;
    this.intentionalDisconnect = false;

    // Fresh Yjs Doc per room session
    this.doc.destroy();
    this.doc = new Y.Doc();
    this.metaMap = this.doc.getMap('meta');
    this.locksMap = this.doc.getMap('locks');
    this.bindDocObservers();
    this.remotePeers.clear();
    this.remoteCursors.clear();
    this.chatMessages = [];
    this.state.peers = [];
    this.state.locks = {};
    this.state.enabled = true;
    this.state.roomId = cleanRoom;
    this.state.transport = nextTransport;
    this.state.connected = false;
    this.state.supabaseConnected = false;
    this.state.collabConnected = false;
    this.state.localConnected = false;
    this.state.connectionError = null;
    this.state.role = null;
    if (typeof indexedDB !== 'undefined') {
      this.indexedDb = new IndexeddbPersistence(`si-spark:${cleanRoom}`, this.doc);
    }

    // Local multi-tab sync is not an internet collaboration transport.
    if (
      (nextTransport === 'broadcast' || nextTransport === 'hybrid' || nextTransport === 'cloudflare') &&
      typeof BroadcastChannel !== 'undefined'
    ) {
      try {
        this.bc = new BroadcastChannel(`cinematics-live:${cleanRoom}`);
        this.bc.onmessage = (ev: MessageEvent<WireMessage>) => this.handleWire(ev.data);
        this.state.localConnected = true;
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
            this.state.connected = true;
            this.sendPresence();
            this.broadcastWire({
              kind: 'yjs-sync-req',
              senderId: this.state.selfClientId,
              payload: null,
            });
            this.emit();
          } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
            this.state.supabaseConnected = false;
            this.state.connected = this.state.localConnected || this.state.collabConnected;
            this.emit();
          }
        });
        this.sbChannel = ch;
      } catch {
        this.state.supabaseConnected = false;
      }
    }

    if (nextTransport === 'cloudflare' || (nextTransport === 'hybrid' && this.sessionToken)) {
      if (this.sessionToken && /^room-[a-f0-9]{32}$/.test(cleanRoom)) this.openCloudflareSocket(cleanRoom);
      else this.state.connectionError = 'Session distante absente. Créez une nouvelle room ou rejoignez un lien d’invitation.';
    }
    this.state.connected = this.state.localConnected || this.state.supabaseConnected;

    // Request initial Yjs state & heartbeat presence only on available transports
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

  private async refreshSession(roomId: string) {
    if (!this.invitationToken) throw new Error('Le lien d’invitation a expiré; rejoignez à nouveau la room.');
    const data = await this.roomRequest({ action: 'join', roomId, inviteToken: this.invitationToken });
    this.sessionToken = data.token;
    this.state.role = data.role;
  }

  private openCloudflareSocket(roomId: string) {
    const configuredUrl = (import.meta as ImportMeta & { env?: Record<string, string> }).env?.VITE_SI_SPARK_COLLAB_URL;
    if (!configuredUrl) {
      this.state.connectionError = 'Relais Cloudflare non configuré. La room reste en mode local sur cet appareil.';
      this.state.collabConnected = false;
      this.emit();
      return;
    }
    let socketUrl: URL;
    try {
      socketUrl = new URL(`/v1/rooms/${encodeURIComponent(roomId)}/socket`, configuredUrl);
      socketUrl.protocol = socketUrl.protocol === 'https:' ? 'wss:' : 'ws:';
      if (socketUrl.protocol !== 'wss:' && socketUrl.hostname !== 'localhost' && socketUrl.hostname !== '127.0.0.1') {
        throw new Error('WebSocket distant exige HTTPS.');
      }
    } catch (error) {
      this.state.connectionError = error instanceof Error ? error.message : 'URL de relais invalide.';
      this.emit();
      return;
    }
    let ws: WebSocket;
    try {
      ws = new WebSocket(socketUrl.toString(), ['si-spark-v1', this.sessionToken!]);
    } catch {
      this.state.connectionError = 'Impossible d’ouvrir le WebSocket collaboratif.';
      this.emit();
      return;
    }
    this.ws = ws;
    ws.onopen = async () => {
      try { await this.indexedDb?.whenSynced; } catch { /* local persistence failure is surfaced by browser storage; keep the connection available */ }
      if (this.ws !== ws || !this.state.enabled || ws.readyState !== WebSocket.OPEN) return;
      this.reconnectAttempt = 0;
      this.doc.transact(() => {
        for (const key of Array.from(this.locksMap.keys())) this.locksMap.delete(key);
      }, 'remote');
      this.state.locks = {};
      this.state.collabConnected = true;
      this.state.connected = true;
      this.state.connectionError = null;
      this.sendPresence();
      const offlineState = Y.encodeStateAsUpdate(this.doc);
      if (offlineState.byteLength > 0) {
        this.broadcastWire({ kind: 'yjs-update', senderId: this.state.selfClientId, payload: uint8ToBase64(offlineState) });
      }
      this.broadcastWire({ kind: 'yjs-sync-req', senderId: this.state.selfClientId, payload: null });
      this.emit();
    };
    ws.onmessage = (event) => {
      if (typeof event.data !== 'string' || event.data.length > 1_500_000) return;
      try {
        const envelope = JSON.parse(event.data);
        if (envelope.type === 'wire' && envelope.wire) this.handleWire(envelope.wire as WireMessage);
        else if (envelope.type === 'welcome') {
          this.state.role = envelope.role;
          this.state.selfMemberId = envelope.memberId || null;
          this.emit();
        } else if (envelope.type === 'room.state') {
          const locks = envelope.locks || {};
          const comments = envelope.comments || {};
          this.state.comments = Object.values(comments) as LiveCommentThread[];
          this.state.snapshots = Array.isArray(envelope.snapshots) ? envelope.snapshots : [];
          this.state.locks = locks;
          this.remotePeers = new Map((envelope.members || [])
            .filter((peer: LivePeerPresence & { memberId?: string }) => !this.state.selfMemberId || peer.memberId !== this.state.selfMemberId)
            .map((peer: LivePeerPresence) => [peer.clientId, { ...peer, isSelf: false }]));
          this.emit();
        } else if (envelope.type === 'chat.history' && Array.isArray(envelope.messages)) {
          const known = new Set(this.chatMessages.map((message) => message.id));
          this.chatMessages = [...this.chatMessages, ...envelope.messages.filter((message: LiveChatMessage) => !known.has(message.id))].slice(-120);
          this.emitChat();
        } else if (envelope.type === 'command.result') {
          const pending = this.pendingCommands.get(envelope.id);
          if (pending) {
            clearTimeout(pending.timer);
            this.pendingCommands.delete(envelope.id);
            pending.resolve(envelope);
          }
        } else if (envelope.type === 'error') {
          this.state.connectionError = envelope.message || envelope.code || 'Le relais a refusé une opération.';
          this.emit();
        }
      } catch {
        // Ignore malformed remote frames without exposing payload or token.
      }
    };
    ws.onerror = () => {
      if (this.ws === ws) {
        this.state.collabConnected = false;
        this.state.connected = this.state.localConnected || this.state.supabaseConnected;
        this.state.connectionError = 'Connexion Cloudflare indisponible; nouvelle tentative en cours.';
        this.emit();
      }
    };
    ws.onclose = (event) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.state.collabConnected = false;
      this.state.connected = this.state.localConnected || this.state.supabaseConnected;
      if (!this.intentionalDisconnect && this.state.enabled && this.sessionToken) {
        if (event.code === 4001 || event.code === 4003) {
          this.state.connectionError = 'Accès à la room révoqué. Le propriétaire doit réinviter ce membre.';
        } else {
          this.state.connectionError = 'Hors ligne — mode local; reconnexion automatique en cours.';
          const attempt = this.reconnectAttempt++;
          const delay = Math.min(30_000, 1000 * 2 ** attempt);
          if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
          this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            if (!this.state.enabled || this.intentionalDisconnect) return;
            const reconnect = async () => {
              try {
                if (attempt >= 2) {
                  await this.refreshSession(roomId);
                  this.reconnectAttempt = 0;
                }
                if (this.state.enabled && !this.intentionalDisconnect) this.openCloudflareSocket(roomId);
              } catch (error) {
                this.state.connectionError = error instanceof Error ? error.message : 'Invitation expirée; rejoignez à nouveau.';
                this.emit();
              }
            };
            void reconnect();
          }, delay);
        }
      }
      this.emit();
    };
  }

  public disconnect(silent = false, preserveAuth = false) {
    this.intentionalDisconnect = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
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
    for (const pending of this.pendingCommands.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error('Session terminée.'));
    }
    this.pendingCommands.clear();
    if (this.ws) {
      const socket = this.ws;
      this.ws = null;
      try { socket.close(1000, 'Client disconnected'); } catch { /* ignore */ }
    }
    if (this.indexedDb) {
      void this.indexedDb.destroy();
      this.indexedDb = null;
    }
    if (!preserveAuth) {
      this.sessionToken = null;
      this.invitationToken = null;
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
    this.state.collabConnected = false;
    this.state.localConnected = false;
    this.state.connectionError = null;
    this.state.role = null;
    this.state.selfMemberId = null;
    if (!silent) {
      this.appendLog('presence', 'Mode Live mis en pause (retour en édition solo locale).');
    }
    this.emit();
  }

  private sendRoomCommand(action: string, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error('Le relais distant est hors ligne.'));
    const id = `cmd-${Date.now()}-${randomCode(5)}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingCommands.delete(id);
        reject(new Error('Le relais n’a pas répondu à temps.'));
      }, 5000);
      this.pendingCommands.set(id, { resolve, reject, timer });
      try {
        this.ws!.send(JSON.stringify({ type: 'command', id, action, payload }));
      } catch {
        clearTimeout(timer);
        this.pendingCommands.delete(id);
        reject(new Error('Envoi de commande impossible.'));
      }
    });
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
    if (this.ws?.readyState === WebSocket.OPEN) {
      try { this.ws.send(JSON.stringify({ type: 'wire', wire: msg })); } catch { /* reconnect handler owns failure state */ }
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
        this.lastProjectSerialized = JSON.stringify(env.project);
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

  /** Secure-link helper retained for non-UI callers; legacy room codes cannot mint invitations. */
  public getInviteUrl(roomId?: string): string {
    if (!this.invitationToken || typeof window === 'undefined') {
      return 'Invitation sécurisée indisponible — utilisez le bouton de partage dans Multi-Work.';
    }
    const code = roomId || this.state.roomId;
    const url = new URL(window.location.href);
    url.searchParams.set('room', code);
    url.hash = new URLSearchParams({ room: code, invite: this.invitationToken }).toString();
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
    const serializedProject = JSON.stringify(project);
    if (serializedProject === this.lastProjectSerialized) return;
    this.lastProjectSerialized = serializedProject;
    let hash = 2166136261;
    for (let index = 0; index < serializedProject.length; index += 1) {
      hash ^= serializedProject.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    const digest = `${project.id}:${serializedProject.length}:${(hash >>> 0).toString(16)}`;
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
    if (this.state.connected) {
      this.state.syncCount++;
      this.state.lastSyncedAt = new Date().toLocaleTimeString('fr-FR');
    }
    const wire: WireMessage = {
      kind: 'full-project',
      senderId: this.state.selfClientId,
      payload,
    };
    this.broadcastWire(wire);
    this.appendLog('sync', `${reason} diffusée (${project.solids.length}S / ${project.joints.length}L)`, {
      broadcast: true,
    });
    this.emit();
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
    if (this.state.connected) {
      this.state.syncCount++;
      this.state.lastSyncedAt = new Date().toLocaleTimeString('fr-FR');
    }
    this.appendLog('sync', this.state.connected ? patch.summary : `${patch.summary} (conservée localement; hors ligne)`, { broadcast: true });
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

  public async addRoomComment(text: string, objectId = '') {
    return this.sendRoomCommand('comment.add', { text, objectId });
  }

  public async replyToRoomComment(threadId: string, text: string) {
    return this.sendRoomCommand('comment.reply', { threadId, text });
  }

  public async resolveRoomComment(threadId: string, resolved: boolean) {
    return this.sendRoomCommand('comment.resolve', { threadId, resolved });
  }

  public async createRoomSnapshot(name?: string) {
    return this.sendRoomCommand('snapshot.create', { name: name || '' });
  }

  public async restoreRoomSnapshot(snapshotId: string) {
    return this.sendRoomCommand('snapshot.restore', { snapshotId });
  }

  /** Legacy local lock API retained for non-Multi-Work consumers. */
  public acquireLock(elementId: string, elementLabel: string): { ok: boolean; holder?: string } {
    this.syncLocksFromDoc();
    const existing = this.state.locks[elementId];
    const now = Date.now();
    if (existing && existing.ownerId !== this.state.selfClientId && existing.expiresAt > now) return { ok: false, holder: existing.ownerName };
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
    this.doc.transact(() => this.locksMap.set(elementId, lock), 'local');
    this.appendLog('lock', `Verrou léger posé sur « ${elementLabel} » (25s).`, { broadcast: true });
    this.sendPresence();
    return { ok: true };
  }

  public async acquireRoomLock(elementId: string, elementLabel: string): Promise<{ ok: boolean; holder?: string }> {
    if (this.ws?.readyState === WebSocket.OPEN) {
      try {
        const result = await this.sendRoomCommand('lock.acquire', { elementId, elementLabel });
        if (result.ok !== true) return { ok: false, holder: typeof result.holder === 'string' ? result.holder : (typeof result.error === 'string' ? result.error : 'indisponible') };
        const lock = result.lock as LiveElementLock;
        if (lock) {
          this.state.locks = { ...this.state.locks, [elementId]: lock };
          this.selfLockedElementId = elementId;
          this.sendPresence();
          this.emit();
        }
        return { ok: true };
      } catch (error) {
        return { ok: false, holder: error instanceof Error ? error.message : 'erreur de relais' };
      }
    }
    this.syncLocksFromDoc();
    const existing = this.state.locks[elementId];
    const now = Date.now();
    if (existing && existing.ownerId !== (this.state.selfMemberId || this.state.selfClientId) && existing.expiresAt > now) {
      return { ok: false, holder: existing.ownerName };
    }
    const lock: LiveElementLock = {
      elementId,
      elementLabel,
      ownerId: this.state.selfMemberId || this.state.selfClientId,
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

  /** Legacy local release API retained for non-Multi-Work consumers. */
  public releaseLock(elementId: string) {
    const existing = this.locksMap.get(elementId);
    if (existing && existing.ownerId === this.state.selfClientId) {
      this.doc.transact(() => this.locksMap.delete(elementId), 'local');
      if (this.selfLockedElementId === elementId) this.selfLockedElementId = null;
      this.appendLog('lock', `Verrou libéré sur « ${existing.elementLabel} ».`, { broadcast: true });
      this.sendPresence();
    }
  }

  public async releaseRoomLock(elementId: string) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      try {
        const result = await this.sendRoomCommand('lock.release', { elementId });
        if (result.ok !== true) return;
        const nextLocks = { ...this.state.locks };
        delete nextLocks[elementId];
        this.state.locks = nextLocks;
        if (this.selfLockedElementId === elementId) this.selfLockedElementId = null;
        this.sendPresence();
        this.emit();
      } catch {
        this.state.connectionError = 'Impossible de libérer le verrou distant; il expirera automatiquement.';
        this.emit();
      }
      return;
    }
    const existing = this.locksMap.get(elementId);
    if (existing && existing.ownerId === (this.state.selfMemberId || this.state.selfClientId)) {
      this.doc.transact(() => {
        this.locksMap.delete(elementId);
      }, 'local');
      if (this.selfLockedElementId === elementId) this.selfLockedElementId = null;
      this.appendLog('lock', `Verrou libéré sur « ${existing.elementLabel} ».`, { broadcast: true });
      this.sendPresence();
    }
  }

  private releaseAllOwnLocks() {
    if (this.ws?.readyState === WebSocket.OPEN && this.state.collabConnected) {
      for (const [elementId, lock] of Object.entries(this.state.locks)) {
        if (lock.ownerId === (this.state.selfMemberId || this.state.selfClientId)) void this.sendRoomCommand('lock.release', { elementId }).catch(() => undefined);
      }
      this.state.locks = {};
      this.selfLockedElementId = null;
      return;
    }
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.locksMap.forEach((lock, elementId) => {
        if (lock.ownerId === (this.state.selfMemberId || this.state.selfClientId)) void this.sendRoomCommand('lock.release', { elementId }).catch(() => undefined);
      });
    }
    this.doc.transact(() => {
      const toDelete: string[] = [];
      this.locksMap.forEach((lock, key) => {
        if (lock.ownerId === (this.state.selfMemberId || this.state.selfClientId)) toDelete.push(key);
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
