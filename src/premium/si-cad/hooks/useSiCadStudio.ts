/**
 * ============================================================================
 * SI-CAD V15 — React hooks layer
 *
 * All imperative side effects that used to live inside the 2 719-line
 * `SiCadStudio` component, split into small, individually testable hooks:
 *
 *  - `useSiCadMetrics`    : Comlink worker mass / CoG / inertia / interference
 *  - `useSiCadPersistence`: debounced, versioned localStorage snapshot
 *  - `useSiCadHistoryKeys`: Ctrl+Z / Ctrl+Y / Ctrl+S shortcuts
 *  - `useSiCadLive`       : Phoenix Channels / BroadcastChannel multi-tab sync
 *  - `useSiCadDerived`    : memoised selection, collisions, active timeline
 * ============================================================================
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { WorkerCadMetricsOutput } from '../../../workers/cadMetrics.worker';
import { computeCadMetricsAsync, getCadWorkerDiagnostics } from '../api/cadMetricsClient';
import {
  PhoenixLiveChannelAdapter,
  type PhoenixLiveSnapshot,
} from '../../../live/phoenixLiveAdapter';
import {
  SI_CAD_STORAGE_KEY,
  type CadAssemblyMate,
  type CadFeaturePart,
  type CadParamVariable,
} from '../model/siCadSchema';

/* ── Metrics (Web Worker, with synchronous analytical fallback) ───────────── */

export function useSiCadMetrics(parts: CadFeaturePart[], mates: CadAssemblyMate[]) {
  const [metrics, setMetrics] = useState<WorkerCadMetricsOutput | null>(null);
  const [computing, setComputing] = useState(false);
  const requestIdRef = useRef(0);

  useEffect(() => {
    let active = true;
    const requestId = ++requestIdRef.current;
    setComputing(true);
    void computeCadMetricsAsync(parts, mates)
      .then((res) => {
        if (!active || requestId !== requestIdRef.current) return;
        setMetrics(res);
        setComputing(false);
      })
      .catch(() => {
        if (active) setComputing(false);
      });
    return () => {
      active = false;
    };
  }, [parts, mates]);

  const diagnostics = useMemo(() => getCadWorkerDiagnostics(), [metrics]);

  const collidingPartIds = useMemo(() => {
    const ids = new Set<string>();
    for (const hit of metrics?.interferences ?? []) {
      if (hit.severity === 'collision') {
        ids.add(hit.partAId);
        ids.add(hit.partBId);
      }
    }
    return ids;
  }, [metrics]);

  return { metrics, computing, diagnostics, collidingPartIds };
}

/* ── Persistence (offline-first, throttled writes) ────────────────────────── */

export interface PersistedCadWorkspace {
  version: 2;
  name: string;
  parts: CadFeaturePart[];
  mates: CadAssemblyMate[];
  variables: CadParamVariable[];
  savedAt: string;
}

export function useSiCadPersistence(
  name: string,
  parts: CadFeaturePart[],
  mates: CadAssemblyMate[],
  variables: CadParamVariable[]
) {
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      try {
        const payload: PersistedCadWorkspace = {
          version: 2,
          name,
          parts,
          mates,
          variables,
          savedAt: new Date().toISOString(),
        };
        window.localStorage.setItem(SI_CAD_STORAGE_KEY, JSON.stringify(payload));
        setLastSavedAt(payload.savedAt);
      } catch {
        /* quota exceeded — the workspace keeps running in memory */
      }
    }, 750);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [name, parts, mates, variables]);

  return { lastSavedAt };
}

/* ── Keyboard history shortcuts ───────────────────────────────────────────── */

export function useSiCadHistoryKeys(opts: {
  onUndo: () => void;
  onRedo: () => void;
  onExport?: () => void;
  enabled?: boolean;
}) {
  const { onUndo, onRedo, onExport, enabled = true } = opts;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === 'z') {
        e.preventDefault();
        if (e.shiftKey) onRedo();
        else onUndo();
      } else if (key === 'y') {
        e.preventDefault();
        onRedo();
      } else if (key === 's' && onExport) {
        e.preventDefault();
        onExport();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [enabled, onExport, onRedo, onUndo]);
}

/* ── Live multi-user / multi-tab synchronisation ──────────────────────────── */

export interface SiCadIncomingPatch {
  parts: CadFeaturePart[];
  mates: CadAssemblyMate[];
  senderName: string;
}

export function useSiCadLive(params: {
  roomId: string;
  onIncoming: (patch: SiCadIncomingPatch) => void;
  onNotify: (msg: string) => void;
}) {
  const { roomId, onIncoming, onNotify } = params;
  const adapterRef = useRef<PhoenixLiveChannelAdapter | null>(null);
  const [snapshot, setSnapshot] = useState<PhoenixLiveSnapshot | null>(null);
  const incomingRef = useRef(onIncoming);
  incomingRef.current = onIncoming;

  useEffect(() => () => adapterRef.current?.disconnect(), []);

  const connect = useCallback(() => {
    const adapter = new PhoenixLiveChannelAdapter();
    adapterRef.current = adapter;
    adapter.subscribe(setSnapshot);
    adapter.onPatch((msg) => {
      if (msg.kind !== 'state-patch' || !msg.payload || typeof msg.payload !== 'object') return;
      const payload = msg.payload as { parts?: CadFeaturePart[]; mates?: CadAssemblyMate[] };
      if (!Array.isArray(payload.parts)) return;
      incomingRef.current({
        parts: payload.parts,
        mates: Array.isArray(payload.mates) ? payload.mates : [],
        senderName: msg.senderName,
      });
      onNotify(`SI-CAD Live ← conception synchronisée par ${msg.senderName}`);
    });
    adapter.connect({ room: roomId, surface: 'si-cad' });
    onNotify('Session Live SI-CAD activée (Phoenix Channels / repli multi-onglets).');
  }, [onNotify, roomId]);

  const disconnect = useCallback(() => {
    adapterRef.current?.disconnect();
    adapterRef.current = null;
    setSnapshot(null);
    onNotify('Session Live SI-CAD déconnectée.');
  }, [onNotify]);

  const toggle = useCallback(() => {
    if (snapshot?.connected) disconnect();
    else connect();
  }, [connect, disconnect, snapshot?.connected]);

  const broadcast = useCallback((parts: CadFeaturePart[], mates: CadAssemblyMate[]) => {
    if (adapterRef.current?.getSnapshot().connected) {
      adapterRef.current.broadcastStatePatch({ parts, mates });
    }
  }, []);

  const broadcastPresence = useCallback((partId: string) => {
    adapterRef.current?.broadcastPresence(partId);
  }, []);

  return { snapshot, toggle, broadcast, broadcastPresence, disconnect };
}

/* ── Derived, memoised selectors ──────────────────────────────────────────── */

export function useSiCadDerived(
  parts: CadFeaturePart[],
  mates: CadAssemblyMate[],
  selectedPartId: string | null,
  timelineLimit: number | null
) {
  const selectedPart = useMemo(
    () => parts.find((p) => p.id === selectedPartId) ?? null,
    [parts, selectedPartId]
  );

  const visibleTimelineParts = useMemo(() => {
    if (timelineLimit === null || timelineLimit >= parts.length) return parts;
    return parts.slice(0, Math.max(0, timelineLimit));
  }, [parts, timelineLimit]);

  const visibleParts = useMemo(() => parts.filter((p) => p.visible && !p.suppressed), [parts]);

  const matesOfSelected = useMemo(
    () => mates.filter((m) => m.partA === selectedPartId || m.partB === selectedPartId),
    [mates, selectedPartId]
  );

  return { selectedPart, visibleTimelineParts, visibleParts, matesOfSelected };
}
