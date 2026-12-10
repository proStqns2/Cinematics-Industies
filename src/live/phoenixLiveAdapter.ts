/**
 * Modular real-time collaboration adapter supporting Elixir / Phoenix Channels v2
 * over WebSocket with automatic graceful fallback to local BroadcastChannel
 * (cross-tab live sync) so zero errors occur when no Phoenix server is deployed.
 */

export type LiveTransportMode = 'phoenix-ws' | 'local-broadcast' | 'offline';

export interface LivePresencePeer {
  id: string;
  name: string;
  surface: 'si-cad' | 'ide-pro-3d';
  selectedId: string | null;
  color: string;
  updatedAt: number;
}

export interface LivePatchMessage {
  senderId: string;
  senderName: string;
  surface: 'si-cad' | 'ide-pro-3d';
  kind: 'presence' | 'state-patch' | 'cursor';
  payload: unknown;
  sentAt: number;
}

export interface PhoenixLiveSnapshot {
  mode: LiveTransportMode;
  room: string;
  connected: boolean;
  peers: LivePresencePeer[];
  note: string;
}

const PALETTE = ['#00F5D4', '#20B879', '#F59E0B', '#38BDF8', '#A78BFA', '#FB7185'];

export class PhoenixLiveChannelAdapter {
  private ws: WebSocket | null = null;
  private bc: BroadcastChannel | null = null;
  private mode: LiveTransportMode = 'offline';
  private room = 'si-cad:lobby';
  private refCounter = 1;
  private readonly selfId = `peer-${Math.random().toString(36).slice(2, 8)}`;
  private readonly selfColor = PALETTE[Math.floor(Math.random() * PALETTE.length)];
  private selfName = 'Ingénieur Local';
  private surface: 'si-cad' | 'ide-pro-3d' = 'si-cad';
  private peers = new Map<string, LivePresencePeer>();
  private listeners = new Set<(snap: PhoenixLiveSnapshot) => void>();
  private patchListeners = new Set<(msg: LivePatchMessage) => void>();
  private note = 'Mode local non connecté';

  subscribe(fn: (snap: PhoenixLiveSnapshot) => void): () => void {
    this.listeners.add(fn);
    fn(this.getSnapshot());
    return () => this.listeners.delete(fn);
  }

  onPatch(fn: (msg: LivePatchMessage) => void): () => void {
    this.patchListeners.add(fn);
    return () => this.patchListeners.delete(fn);
  }

  getSnapshot(): PhoenixLiveSnapshot {
    const now = Date.now();
    for (const [id, p] of this.peers.entries()) {
      if (now - p.updatedAt > 45_000 && id !== this.selfId) {
        this.peers.delete(id);
      }
    }
    return {
      mode: this.mode,
      room: this.room,
      connected: this.mode !== 'offline',
      peers: Array.from(this.peers.values()),
      note: this.note,
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) fn(snap);
  }

  connect(params: {
    room: string;
    surface: 'si-cad' | 'ide-pro-3d';
    displayName?: string;
    phoenixWsUrl?: string;
  }): void {
    this.disconnect();
    this.room = params.room.trim() || `${params.surface}:default`;
    this.surface = params.surface;
    this.selfName = params.displayName?.trim() || 'Ingénieur SI-STUDIO';

    this.peers.set(this.selfId, {
      id: this.selfId,
      name: this.selfName,
      surface: this.surface,
      selectedId: null,
      color: this.selfColor,
      updatedAt: Date.now(),
    });

    const url = params.phoenixWsUrl?.trim();
    if (url && /^wss?:\/\//i.test(url) && typeof WebSocket !== 'undefined') {
      try {
        const ws = new WebSocket(url);
        this.ws = ws;
        const topic = `studio:${this.room}`;
        let opened = false;
        const fallbackTimer = window.setTimeout(() => {
          if (!opened) {
            try {
              ws.close();
            } catch {
              // ignore
            }
            this.activateLocalFallback('Serveur Phoenix injoignable — repli BroadcastChannel local actif.');
          }
        }, 2200);

        ws.onopen = () => {
          opened = true;
          window.clearTimeout(fallbackTimer);
          this.mode = 'phoenix-ws';
          this.note = `Phoenix Channels v2 connecté (${topic})`;
          // Phoenix Channels v2 serializer tuple: [join_ref, ref, topic, event, payload]
          ws.send(
            JSON.stringify([
              '1',
              String(this.refCounter++),
              topic,
              'phx_join',
              { peer_id: this.selfId, name: this.selfName, surface: this.surface },
            ])
          );
          this.emit();
        };

        ws.onmessage = (ev) => {
          try {
            const tuple = JSON.parse(String(ev.data)) as unknown[];
            if (Array.isArray(tuple) && tuple.length >= 5) {
              const event = String(tuple[3]);
              const payload = tuple[4] as LivePatchMessage;
              if (event === 'studio_patch' && payload && payload.senderId !== this.selfId) {
                this.handleIncoming(payload);
              }
            }
          } catch {
            // ignore non-JSON frame
          }
        };

        ws.onerror = () => {
          window.clearTimeout(fallbackTimer);
          if (!opened) {
            this.activateLocalFallback('Phoenix WS indisponible — repli sync multi-onglets actif.');
          }
        };
        return;
      } catch {
        // fall through to local broadcast
      }
    }

    this.activateLocalFallback('Sync multi-onglets locale active (Phoenix WS optionnel).');
  }

  private activateLocalFallback(reason: string): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.mode = 'local-broadcast';
    this.note = reason;

    if (typeof BroadcastChannel !== 'undefined') {
      this.bc = new BroadcastChannel(`si_studio_live_${this.room}`);
      this.bc.onmessage = (ev) => {
        const msg = ev.data as LivePatchMessage | undefined;
        if (msg && msg.senderId !== this.selfId) {
          this.handleIncoming(msg);
        }
      };
      this.broadcastPresence(null);
    }
    this.emit();
  }

  private handleIncoming(msg: LivePatchMessage): void {
    if (msg.kind === 'presence') {
      const p = msg.payload as { selectedId?: string | null; color?: string };
      this.peers.set(msg.senderId, {
        id: msg.senderId,
        name: msg.senderName,
        surface: msg.surface,
        selectedId: p?.selectedId ?? null,
        color: p?.color ?? '#38BDF8',
        updatedAt: Date.now(),
      });
      this.emit();
      return;
    }
    for (const fn of this.patchListeners) fn(msg);
  }

  broadcastPresence(selectedId: string | null): void {
    const self = this.peers.get(this.selfId);
    if (self) {
      self.selectedId = selectedId;
      self.updatedAt = Date.now();
    }
    this.send({
      senderId: this.selfId,
      senderName: this.selfName,
      surface: this.surface,
      kind: 'presence',
      payload: { selectedId, color: this.selfColor },
      sentAt: Date.now(),
    });
    this.emit();
  }

  broadcastStatePatch(payload: unknown): void {
    this.send({
      senderId: this.selfId,
      senderName: this.selfName,
      surface: this.surface,
      kind: 'state-patch',
      payload,
      sentAt: Date.now(),
    });
  }

  private send(msg: LivePatchMessage): void {
    if (this.mode === 'phoenix-ws' && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify([
          '1',
          String(this.refCounter++),
          `studio:${this.room}`,
          'studio_patch',
          msg,
        ])
      );
      return;
    }
    if (this.mode === 'local-broadcast' && this.bc) {
      try {
        this.bc.postMessage(msg);
      } catch {
        // ignore clone failure
      }
    }
  }

  disconnect(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    if (this.bc) {
      try {
        this.bc.close();
      } catch {
        // ignore
      }
      this.bc = null;
    }
    this.peers.clear();
    this.mode = 'offline';
    this.note = 'Déconnecté';
    this.emit();
  }
}
