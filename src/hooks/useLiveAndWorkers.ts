import { useCallback, useEffect, useRef, useState } from 'react';
import type { MechaProject } from '../types/mecha';
import type {
  KinematicsWorkerResult,
  LiveLogCategory,
  LiveSessionState,
  LiveTransportMode,
  MediaWorkerResult,
  SysmlAuditWorkerResult,
  WorkerId,
  WorkerRuntimeState,
} from '../types/liveWorkers';
import { workerPool } from '../services/workerPool';
import { liveCollabService } from '../services/liveCollabService';
import { opsKernel } from '../services/opsKernel';

export interface UseLiveAndWorkersOptions {
  project: MechaProject;
  activeWorkshop: string;
  selectedElementId: string | null;
  userDisplayName?: string | null;
  onApplyRemoteProject?: (proj: MechaProject, summary: string) => void;
  onNotify?: (msg: string) => void;
}

export function useLiveAndWorkers({
  project,
  activeWorkshop,
  selectedElementId,
  userDisplayName,
  onApplyRemoteProject,
  onNotify,
}: UseLiveAndWorkersOptions) {
  const [workerStates, setWorkerStates] = useState<Record<WorkerId, WorkerRuntimeState>>(() =>
    workerPool.getStates()
  );
  const [liveState, setLiveState] = useState<LiveSessionState>(() => liveCollabService.getState());
  const [lastKinematicsResult, setLastKinematicsResult] = useState<KinematicsWorkerResult | null>(null);
  const [lastMediaResult, setLastMediaResult] = useState<MediaWorkerResult | null>(null);
  const [lastSysmlResult, setLastSysmlResult] = useState<SysmlAuditWorkerResult | null>(null);
  const [autoWorkersEnabled, setAutoWorkersEnabled] = useState(() => {
    try { return window.localStorage.getItem('si-auto-workers') === 'true'; } catch { return false; }
  });
  const [squadXpBonus, setSquadXpBonus] = useState(0);

  const remoteCbRef = useRef(onApplyRemoteProject);
  remoteCbRef.current = onApplyRemoteProject;
  const notifyCbRef = useRef(onNotify);
  notifyCbRef.current = onNotify;
  const lastBroadcastSigRef = useRef<string>('');
  const suppressNextBroadcastRef = useRef(false);

  // Sync user display name when authenticated via Supabase
  useEffect(() => {
    if (userDisplayName && userDisplayName.trim()) {
      liveCollabService.setProfile({ name: userDisplayName.trim() });
    }
  }, [userDisplayName]);

  // Subscribe to Comlink Worker Pool & Yjs Live Collaboration service
  useEffect(() => {
    const unsubW = workerPool.subscribe(setWorkerStates);
    const unsubL = liveCollabService.subscribe(setLiveState);
    const unsubPatch = liveCollabService.onRemotePatch((patch) => {
      if (!patch.serializedProject) return;
      try {
        const incoming = JSON.parse(patch.serializedProject) as MechaProject;
        if (incoming && Array.isArray(incoming.solids) && Array.isArray(incoming.joints)) {
          suppressNextBroadcastRef.current = true;
          remoteCbRef.current?.(incoming, patch.summary);
          notifyCbRef.current?.(`LIVE ← ${patch.summary}`);
        }
      } catch {
        // ignore malformed remote patch
      }
    });
    return () => {
      unsubW();
      unsubL();
      unsubPatch();
    };
  }, []);

  // Broadcast presence cursor (active workshop tab + selected joint/solid)
  useEffect(() => {
    liveCollabService.updateSelfCursor(activeWorkshop, selectedElementId);
  }, [activeWorkshop, selectedElementId]);

  // Background calculations are opt-in and restricted to their relevant atelier.
  // Idle scheduling plus visibility gating keeps them out of the critical interaction path.
  useEffect(() => {
    if (!autoWorkersEnabled || typeof window === 'undefined' || document.visibilityState !== 'visible') return;
    const isKinematics = activeWorkshop === 'kinematics';
    const isSysml = activeWorkshop.startsWith('sysml-');
    if (!isKinematics && !isSysml) return;

    let idleId: number | undefined;
    let timeoutId: number | undefined;
    let cancelled = false;
    const run = () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      if (isKinematics) void opsKernel.run({
        name: 'workers.kinematics.sweep', priority: 'background', runtime: 'worker', idempotent: true, cancellable: true, timeoutMs: 25_000,
        cacheKey: (value: MechaProject) => `${value.id}:${value.updatedAt}:${value.joints.length}`,
        handler: (value, context) => { context.progress(5, 'Calcul cinématique en worker'); return workerPool.runKinematicsSweep(value, 32); },
      }, project).then(setLastKinematicsResult).catch((error: unknown) => {
        notifyCbRef.current?.(`Calcul cinématique non exécuté : ${error instanceof Error ? error.message : 'erreur inconnue'}`);
      });
      if (isSysml) void opsKernel.run({
        name: 'workers.sysml.audit', priority: 'background', runtime: 'worker', idempotent: true, cancellable: true, timeoutMs: 25_000,
        cacheKey: (value: MechaProject) => `${value.id}:${value.updatedAt}:${value.requirements.length}:${value.bddBlocks.length}`,
        handler: (value, context) => { context.progress(5, 'Audit SysML en worker'); return workerPool.runSysmlAudit(value); },
      }, project).then(setLastSysmlResult).catch((error: unknown) => {
        notifyCbRef.current?.(`Audit SysML non exécuté : ${error instanceof Error ? error.message : 'erreur inconnue'}`);
      });
    };
    const idleWindow = window as Window & { requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number; cancelIdleCallback?: (handle: number) => void };
    if (idleWindow.requestIdleCallback) idleId = idleWindow.requestIdleCallback(run, { timeout: 1800 });
    else timeoutId = window.setTimeout(run, 900);
    const onVisibility = () => { if (document.visibilityState !== 'visible') cancelled = true; };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      if (idleId !== undefined) idleWindow.cancelIdleCallback?.(idleId);
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [
    activeWorkshop,
    autoWorkersEnabled,
    project.id,
    project.updatedAt,
    project.solids.length,
    project.joints.length,
    project.requirements.length,
    project.bddBlocks.length,
    project.ibd.connectors.length,
  ]);

  // Debounced Yjs project patch broadcast ONLY when Live Mode is explicitly ON
  useEffect(() => {
    if (!liveState.enabled || typeof window === 'undefined') return;
    if (suppressNextBroadcastRef.current) {
      suppressNextBroadcastRef.current = false;
      return;
    }
    const sig = `${project.id}|${project.name}|${project.solids.length}|${project.joints.length}|${project.requirements.length}|${project.updatedAt}|${JSON.stringify(project.joints.map((j) => [j.id, j.type, Math.round(j.position.x), Math.round(j.position.y)]))}`;
    if (sig === lastBroadcastSigRef.current) return;
    const timer = window.setTimeout(() => {
      lastBroadcastSigRef.current = sig;
      liveCollabService.publishProjectPatch({
        projectId: project.id,
        projectName: project.name,
        summary: `Mise à jour « ${project.name} » (${project.solids.length}S · ${project.joints.length}L · ${project.requirements.length} req)`,
        serializedProject: JSON.stringify(project),
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [liveState.enabled, project]);

  const toggleLive = useCallback((roomId?: string, transport?: LiveTransportMode) => {
    if (liveCollabService.getState().enabled) {
      liveCollabService.disconnect();
      notifyCbRef.current?.('Mode Live désactivé (édition solo locale).');
    } else {
      liveCollabService.connect(roomId, transport);
      const r = liveCollabService.getState().roomId;
      const state = liveCollabService.getState();
      notifyCbRef.current?.(state.collabConnected || state.supabaseConnected
        ? `Connexion temps réel établie — room ${r}.`
        : state.localConnected
          ? `Room ${r} ouverte localement sur cet appareil; aucun transport inter-appareils n’est connecté.`
          : state.connectionError || `Connexion à la room ${r} en attente; elle n’est pas encore prête.`);
    }
  }, []);

  const connectRoom = useCallback((roomId: string, transport?: LiveTransportMode) => {
    liveCollabService.connect(roomId, transport);
    notifyCbRef.current?.(`Connecté à la room Live ${roomId.toUpperCase()} !`);
  }, []);

  const runFullWorkerRaid = useCallback(async () => {
    liveCollabService.appendLog(
      'worker',
      `Raid Multi-Workers lancé en parallèle sur « ${project.name} » (3 threads Comlink).`,
      { avatarId: 'orchestre', broadcast: true }
    );
    const [kin, media, sysml] = await Promise.all([
      workerPool.runKinematicsSweep(project, 60),
      workerPool.runSyntheticVisionBenchmark(16),
      workerPool.runSysmlAudit(project),
    ]);
    setLastKinematicsResult(kin);
    setLastMediaResult(media);
    setLastSysmlResult(sysml);
    setSquadXpBonus((x) => x + 75);
    liveCollabService.appendLog(
      'worker',
      `Raid terminé : h=${kin.topology.hyperstaticSpatial}, ${media.keyframeIndices.length} keyframes, SysML ${sysml.score}/100 (${sysml.grade}) !`,
      { avatarId: 'cinematique', broadcast: true }
    );
    notifyCbRef.current?.(
      `3 Workers terminés ! Cinématique ${kin.durationMs}ms · Vision ${media.durationMs}ms · SysML ${sysml.score}/100`
    );
    return { kin, media, sysml };
  }, [project]);

  const runSingleWorker = useCallback(
    async (id: WorkerId) => {
      if (id === 'kinematics') {
        const res = await workerPool.runKinematicsSweep(project, 60);
        setLastKinematicsResult(res);
        setSquadXpBonus((x) => x + 25);
        liveCollabService.appendLog(
          'worker',
          `Recalcul cinématique : γ=${res.topology.cyclomaticGamma}, h=${res.topology.hyperstaticSpatial}, pic v=${res.peakSpeed.toFixed(2)} (${res.durationMs} ms).`,
          { avatarId: 'liaisons', broadcast: true }
        );
        return res;
      }
      if (id === 'media') {
        const res = await workerPool.runSyntheticVisionBenchmark(18);
        setLastMediaResult(res);
        setSquadXpBonus((x) => x + 25);
        liveCollabService.appendLog(
          'worker',
          `Extraction multimédia offscreen : ${res.keyframeIndices.length}/${res.totalFrames} keyframes retenues (${res.durationMs} ms).`,
          { avatarId: 'visionnaire', broadcast: true }
        );
        return res;
      }
      const res = await workerPool.runSysmlAudit(project);
      setLastSysmlResult(res);
      setSquadXpBonus((x) => x + 25);
      liveCollabService.appendLog(
        'worker',
        `Audit SysML terminé : ${res.score}/100 (${res.grade}), ${res.issues.length} remarque(s).`,
        { avatarId: 'auditeur', broadcast: true }
      );
      return res;
    },
    [project]
  );

  const pushLiveLog = useCallback((category: LiveLogCategory, message: string, avatarId?: string) => {
    liveCollabService.appendLog(category, message, { avatarId, broadcast: true });
  }, []);

  const acquireSoftLock = useCallback((elementId: string, label: string) => {
    const r = liveCollabService.acquireLock(elementId, label);
    if (!r.ok) {
      notifyCbRef.current?.(`Élément « ${label} » en cours d’édition par ${r.holder} !`);
    }
    return r;
  }, []);

  const releaseSoftLock = useCallback((elementId: string) => {
    liveCollabService.releaseLock(elementId);
  }, []);

  const setLiveProfile = useCallback((opts: { name?: string; avatarId?: string; color?: string }) => {
    liveCollabService.setProfile(opts);
  }, []);

  const publishSharedMotorQ = useCallback((q: number) => {
    liveCollabService.publishMotorQ(q);
  }, []);

  const forceSyncNow = useCallback(() => {
    if (!liveCollabService.getState().enabled) return;
    liveCollabService.publishProjectPatch({
      projectId: project.id,
      projectName: project.name,
      summary: `Synchronisation manuelle de « ${project.name} » (${project.solids.length}S · ${project.joints.length}L)`,
      serializedProject: JSON.stringify(project),
    });
    notifyCbRef.current?.('État Yjs synchronisé vers toute la room Live !');
  }, [project]);

  return {
    workerStates,
    liveState,
    lastKinematicsResult,
    lastMediaResult,
    lastSysmlResult,
    autoWorkersEnabled,
    squadXpBonus,
    setAutoWorkersEnabled: (enabled: boolean) => {
      try { window.localStorage.setItem('si-auto-workers', String(enabled)); } catch { /* storage may be unavailable */ }
      setAutoWorkersEnabled(enabled);
    },
    toggleLive,
    connectRoom,
    runFullWorkerRaid,
    runSingleWorker,
    pushLiveLog,
    acquireSoftLock,
    releaseSoftLock,
    setLiveProfile,
    publishSharedMotorQ,
    forceSyncNow,
    generateNewRoomId: () => liveCollabService.generateNewRoomId(),
    clearLiveLogs: () => liveCollabService.clearLogs(),
  };
}

export type LiveAndWorkersController = ReturnType<typeof useLiveAndWorkers>;
