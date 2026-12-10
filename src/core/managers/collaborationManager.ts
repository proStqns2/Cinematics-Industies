import { liveCollabService } from '../../services/liveCollabService';

/* ============================================================================
 * SI-STUDIO CORE — COLLABORATION MANAGER (`Yjs · Realtime · SSE · Locks`)
 * Développement de RYAD YAZIDI
 *
 * Encapsule sans duplication le moteur CRDT Yjs existant (`liveCollabService`)
 * en distinguant explicitement le transport local multi-onglets du temps réel distant.
 * ========================================================================== */

export type CollabTransportMode =
  | 'broadcast-channel-local'
  | 'sse-backend'
  | 'supabase-realtime'
  | 'offline';

export interface CollaborationDiagnostics {
  enabled: boolean;
  roomId: string;
  transport: CollabTransportMode;
  transportLabel: string;
  peersCount: number;
  activeLocksCount: number;
  broadcastChannelSupported: boolean;
  eventSourceSupported: boolean;
  yjsReady: boolean;
}

export class SiCollaborationManager {
  readonly id = 'collaboration-manager';
  readonly label = 'Collaboration Manager';
  readonly technologies = ['Yjs CRDT', 'BroadcastChannel (local)', 'Supabase Realtime', 'SSE'];

  getDiagnostics(): CollaborationDiagnostics {
    const st = liveCollabService.getState();
    const bcOk = typeof BroadcastChannel !== 'undefined';
    const esOk = typeof EventSource !== 'undefined';
    const transport: CollabTransportMode = !st.enabled
      ? 'offline'
      : st.supabaseConnected
        ? 'supabase-realtime'
        : bcOk
          ? 'broadcast-channel-local'
          : 'offline';

    const transportLabel =
      transport === 'supabase-realtime'
        ? 'Supabase Realtime (distant)'
        : transport === 'broadcast-channel-local'
          ? 'BroadcastChannel (local multi-onglets)'
          : 'Hors-ligne (mode solo)';

    return {
      enabled: st.enabled,
      roomId: st.roomId,
      transport,
      transportLabel,
      peersCount: Object.keys(st.peers || {}).length,
      activeLocksCount: Object.keys(st.locks || {}).length,
      broadcastChannelSupported: bcOk,
      eventSourceSupported: esOk,
      yjsReady: true,
    };
  }

  acquireLock(elementId: string, label?: string) {
    return liveCollabService.acquireLock(elementId, label ?? elementId);
  }

  releaseLock(elementId: string) {
    return liveCollabService.releaseLock(elementId);
  }
}
