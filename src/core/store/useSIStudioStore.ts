/**
 * ============================================================================
 * SI-STUDIO CORE — UNIFIED CENTRAL STORE (`zustand` + `zundo` temporal)
 * ÉTAPE 1 · Développement de RYAD YAZIDI
 *
 * Single source of truth connecting:
 *  - Mechanical ISO 3952 kinematics (`solids`, `joints`, `actuators`, live `q`)
 *  - Real computed analysis (`N, L, γ, Ic, m, h`), health gauges & SysML audit QC
 *  - 7 SysML v1.6 diagrams (REQ, BDD, IBD, STM, SEQ, UC, ACT) + traceability
 *  - System Design 2D/3D nodes, edges & Eraser DSL
 *  - SI-CAD B-Rep/CSG feature history (`cadOperations`)
 *  - IDE Pro 3D C# script & compiled mesh registry
 *  - Temporal Undo / Redo (`zundo`, 40 snapshots, tracking only editable project state)
 *  - Debounced offline-first IndexedDB persistence (`persistenceManager`)
 *  - Multi-Work Live Room & Telemetry HUD logs (zero static/mock numbers)
 * ========================================================================== */

import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { temporal, type TemporalState } from 'zundo';
import type {
  AxisName,
  HealthMetrics,
  JointType,
  KinematicJoint,
  MechaProject,
  MechanicalAnalysis,
  SolidClass,
  SysMLAuditReport,
  TelemetryLog,
  WorkshopId,
} from '../../types/mecha';
import { createBlankKinematicProject } from '../../data/remarkableDemos';
import { publishEngineeringChange } from '../ueg/engineeringEventBus';
import {
  buildJointWithType,
  computeHealthMetrics,
  computeMechanicalAnalysis,
  createJoint,
} from '../../utils/mechanicalCalc';
import { solveKinematics } from '../../engine/kinematicEngine';
import { solveCustomJointPositions } from '../../engine/customMechanismSolver';
import { runSysMLQualityAudit } from '../../engine/sysmlAuditor';
import {
  computeSysmlDashboardMetrics,
  syncIsoMechanismIntoSysml,
  type SysmlDashboardMetrics,
} from '../../sysml/sysmlModelAdapter';
import {
  mechaProjectToSIState,
  SIProjectEnvelopeZod,
  type SICadOperation,
  type SIFmdSolveSummary,
  type SIIde3dScriptState,
  type SIProjectState,
  type SISystemDesignState,
} from './siProjectSchema';
import {
  saveLocalProjectSnapshot,
  saveProjectHybrid,
  type SaveHybridResult,
} from '../backend/persistenceManager';

/* ── Helper Types ───────────────────────────────────────────────────────── */

export type PersistenceSyncState =
  | 'idle'
  | 'saving'
  | 'saved'
  | 'offline-queued'
  | 'error';

export interface LiveRoomSummary {
  connected: boolean;
  roomId: string | null;
  transport: string;
  peersCount: number;
  activeLocksCount: number;
  lastSyncedAt: string | null;
}

export interface AddSolidInput {
  id?: string;
  name: string;
  shortName?: string;
  color?: string;
  isGround?: boolean;
  material?: string;
  massKg?: number;
  role?: string;
  parts?: string[];
  graphPos?: { x: number; y: number };
}

export interface AddJointInput {
  name?: string;
  type: JointType;
  solid1: string;
  solid2: string;
  axis?: AxisName;
  centerLabel?: string;
  position?: { x: number; y: number; z: number };
  pitchMm?: number;
  gearRatio?: number;
  notes?: string;
}

export interface SyncIsoResult {
  project: MechaProject;
  addedBlocks: number;
  addedParts: number;
  addedConnectors: number;
  qcScoreBefore: number;
  qcScoreAfter: number;
}

export interface SIStudioStoreState {
  // Primary editable model (tracked by zundo temporal Undo/Redo)
  activeProject: MechaProject;
  siState: SIProjectState;
  revision: number;

  // Deterministic derived engineering metrics (ALWAYS recomputed, never mocked)
  analysis: MechanicalAnalysis;
  health: HealthMetrics;
  auditReport: SysMLAuditReport;
  sysmlMetrics: SysmlDashboardMetrics;
  lastFmdSolve: SIFmdSolveSummary | null;

  // Navigation & UI context mirrored from App shell
  activeWorkshop: WorkshopId;
  modelingTab: 'simlab' | 'ide3d';
  selectedSolidId: string | null;
  selectedJointId: string | null;

  // Cloud identity & persistence status
  cloudUserId: string | null;
  cloudWorkspaceId: string | null;
  cloudProjectRowId: string | null;
  persistenceStatus: PersistenceSyncState;
  storageBackend: 'indexeddb' | 'memory';
  lastSavedAt: string | null;
  lastSaveMessage: string | null;
  pendingCloudSyncCount: number;

  // Live collaboration summary
  roomSession: LiveRoomSummary;

  // Live telemetry buffer (mirrored for CLI & HUD)
  telemetryLogs: TelemetryLog[];

  // ── Actions ──
  hydrateFromMechaProject: (
    project: MechaProject,
    opts?: { resetHistory?: boolean; reason?: string; silent?: boolean }
  ) => void;
  mutateProject: (
    updater: (prev: MechaProject) => MechaProject,
    reason?: string
  ) => MechaProject;
  resetToBlankProject: (title?: string) => MechaProject;

  // Solid & Joint ISO 3952 mutations
  addSolid: (input: AddSolidInput) => SolidClass;
  removeSolid: (solidId: string) => void;
  addJoint: (input: AddJointInput) => KinematicJoint;
  updateJoint: (
    jointId: string,
    patch: Partial<Pick<KinematicJoint, 'name' | 'type' | 'axis' | 'centerLabel' | 'position' | 'pitchMm' | 'gearRatio' | 'confidence' | 'notes'>>
  ) => KinematicJoint | null;
  removeJoint: (jointId: string) => void;
  setJointLock: (jointId: string, lockedBy: string | undefined, ttlMs?: number) => void;

  // Actuator & Real FMD Kinematic Solver
  setActuatorQ: (qAngleDeg: number) => void;
  setActuatorOmega: (omegaRadS: number) => void;
  setActuatorPlaying: (isPlaying: boolean) => void;
  setActuatorSpeed: (speedMultiplier: number) => void;
  runFmdSolve: (qOverrideDeg?: number) => SIFmdSolveSummary;

  // SysML v1.6 Bidirectional Bridge
  syncIsoToSysml: () => SyncIsoResult;
  recomputeAllMetrics: () => void;

  // Cross-workshop unified slices (System Design, SI-CAD, IDE Pro 3D)
  setSystemDesignState: (patch: Partial<SISystemDesignState>) => void;
  addCadOperation: (op: Omit<SICadOperation, 'id' | 'createdAt'> & { id?: string }) => SICadOperation;
  removeCadOperation: (opId: string) => void;
  setCadOperations: (ops: SICadOperation[]) => void;
  setIde3dScript: (patch: Partial<SIIde3dScriptState>) => void;

  // Navigation, Room, Cloud & Telemetry
  setActiveWorkshop: (workshop: WorkshopId) => void;
  setModelingTab: (tab: 'simlab' | 'ide3d') => void;
  setSelection: (solidId: string | null, jointId: string | null) => void;
  setCloudContext: (ctx: {
    userId?: string | null;
    workspaceId?: string | null;
    cloudProjectRowId?: string | null;
  }) => void;
  setRoomSession: (patch: Partial<LiveRoomSummary>) => void;
  setPersistenceMeta: (patch: {
    status?: PersistenceSyncState;
    backend?: 'indexeddb' | 'memory';
    lastSavedAt?: string | null;
    message?: string | null;
    pendingCount?: number;
  }) => void;
  appendTelemetry: (
    agent: TelemetryLog['agent'],
    message: string,
    level?: TelemetryLog['level'],
    detail?: string
  ) => TelemetryLog;
  clearTelemetry: () => void;

  // Persistence & Canonical JSON Serialization
  saveSnapshotNow: (opts?: { syncCloud?: boolean; isSpark?: boolean }) => Promise<SaveHybridResult>;
  exportCanonicalJson: () => string;
  importCanonicalJson: (raw: string) => { ok: true; project: MechaProject } | { ok: false; error: string };

  // Undo / Redo helpers wrapping zundo temporal store
  undo: () => boolean;
  redo: () => boolean;
  getHistoryCounts: () => { past: number; future: number };
}

/* ── Deterministic Derivation Helper ────────────────────────────────────── */

function computeDerived(project: MechaProject) {
  const analysis = computeMechanicalAnalysis(project);
  const health = computeHealthMetrics(project, analysis);
  const auditReport = runSysMLQualityAudit(project, false);
  const sysmlMetrics = computeSysmlDashboardMetrics(project);
  return { analysis, health, auditReport, sysmlMetrics };
}

function makeLogEntry(
  agent: TelemetryLog['agent'],
  message: string,
  level: TelemetryLog['level'] = 'info',
  detail?: string
): TelemetryLog {
  const now = new Date();
  const timestamp = now.toTimeString().slice(0, 8);
  return {
    id: `tel-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp,
    agent,
    level,
    message,
    detail,
  };
}

const SOLID_PALETTE = [
  '#38bdf8',
  '#10b981',
  '#f59e0b',
  '#a78bfa',
  '#fb7185',
  '#22d3ee',
  '#84cc16',
  '#f97316',
];

const INITIAL_PROJECT = createBlankKinematicProject('Nouveau projet vierge');
const INITIAL_DERIVED = computeDerived(INITIAL_PROJECT);
const INITIAL_SI_STATE = mechaProjectToSIState(INITIAL_PROJECT);

/* ── Store Definition (`zustand` v5 + `zundo` v2 `temporal`) ────────────── */

type TrackedSlice = Pick<SIStudioStoreState, 'activeProject' | 'siState'>;
type TemporalStoreApi = StoreApi<TemporalState<TrackedSlice>>;
type SIStudioBoundStore = UseBoundStore<StoreApi<SIStudioStoreState>> & {
  temporal: TemporalStoreApi;
};

export const useSIStudioStore: SIStudioBoundStore = create<SIStudioStoreState>()(
  temporal<SIStudioStoreState, [], [], TrackedSlice>(
    (set, get) => ({
      activeProject: INITIAL_PROJECT,
      siState: INITIAL_SI_STATE,
      revision: 0,

      ...INITIAL_DERIVED,
      lastFmdSolve: null,

      activeWorkshop: 'home',
      modelingTab: 'simlab',
      selectedSolidId: null,
      selectedJointId: null,

      cloudUserId: null,
      cloudWorkspaceId: null,
      cloudProjectRowId: null,
      persistenceStatus: 'idle',
      storageBackend:
        typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined'
          ? 'indexeddb'
          : 'memory',
      lastSavedAt: null,
      lastSaveMessage: null,
      pendingCloudSyncCount: 0,

      roomSession: {
        connected: false,
        roomId: null,
        transport: 'offline',
        peersCount: 1,
        activeLocksCount: 0,
        lastSyncedAt: null,
      },

      telemetryLogs: [
        makeLogEntry(
          'SYSTEM',
          'Store unifié Zustand + Zundo initialisé (persistance IndexedDB prête).',
          'success'
        ),
      ],

      hydrateFromMechaProject(project, opts) {
        const prev = get();
        // Fast identity skip when App shell re-renders with identical reference
        if (prev.activeProject === project && !opts?.resetHistory) return;

        const nextSiState = mechaProjectToSIState(project, prev.siState);
        const derived = computeDerived(project);

        if (opts?.silent) {
          useSIStudioStore.temporal.getState().pause();
        }
        set({
          activeProject: project,
          siState: nextSiState,
          revision: prev.revision + 1,
          ...derived,
          telemetryLogs: opts?.reason
            ? [...prev.telemetryLogs.slice(-199), makeLogEntry('SYSTEM', opts.reason, 'info')]
            : prev.telemetryLogs,
        });
        if (opts?.silent) {
          useSIStudioStore.temporal.getState().resume();
        }
        publishEngineeringChange({
          projectId: project.id,
          revision: prev.revision + 1,
          domains: ['kinematics', 'sysml', 'systemDesign', 'siCad', 'ide3d'],
          changedIds: [project.id],
          reason: opts?.reason ?? 'Projet synchronisé dans le noyau SI-Studio.',
        });
        if (opts?.resetHistory) {
          useSIStudioStore.temporal.getState().clear();
        }
      },

      mutateProject(updater, reason) {
        const prev = get();
        const updatedRaw = updater(prev.activeProject);
        const updated: MechaProject = {
          ...updatedRaw,
          updatedAt: new Date().toISOString(),
        };
        const nextSiState = mechaProjectToSIState(updated, prev.siState);
        const derived = computeDerived(updated);
        set({
          activeProject: updated,
          siState: nextSiState,
          revision: prev.revision + 1,
          ...derived,
          telemetryLogs: reason
            ? [...prev.telemetryLogs.slice(-199), makeLogEntry('SYSTEM', reason, 'info')]
            : prev.telemetryLogs,
        });
        publishEngineeringChange({
          projectId: updated.id,
          revision: prev.revision + 1,
          domains: ['kinematics', 'sysml'],
          changedIds: [...updated.solids.map((solid) => solid.id), ...updated.joints.map((joint) => joint.id)].slice(0, 500),
          reason: reason ?? 'Modification du modèle mécanique.',
        });
        scheduleAutoLocalPersist();
        return updated;
      },

      resetToBlankProject(title = 'Nouveau projet vierge') {
        const blank = createBlankKinematicProject(title);
        get().hydrateFromMechaProject(blank, {
          resetHistory: true,
          reason: `Projet réinitialisé : "${blank.name}"`,
        });
        set({ lastFmdSolve: null, selectedSolidId: null, selectedJointId: null });
        scheduleAutoLocalPersist();
        return blank;
      },

      addSolid(input) {
        const prev = get().activeProject;
        const nextIdx = prev.solids.length;
        const id =
          input.id?.trim() ||
          `S${(() => {
            let n = nextIdx;
            const used = new Set(prev.solids.map((s) => s.id));
            while (used.has(`S${n}`)) n += 1;
            return n;
          })()}`;

        const solid: SolidClass = {
          id,
          name: input.name.trim() || `Solide ${id}`,
          shortName: input.shortName?.trim() || id,
          color: input.color || SOLID_PALETTE[nextIdx % SOLID_PALETTE.length],
          isGround: Boolean(input.isGround),
          material: input.material || 'Acier S235',
          massKg: typeof input.massKg === 'number' ? input.massKg : input.isGround ? 0 : 0.8,
          parts: input.parts?.length ? [...input.parts] : [input.name.trim() || `Pièce ${id}`],
          role: input.role || (input.isGround ? 'Bâti fixe de référence' : 'Classe cinématique mobile'),
          graphPos: input.graphPos ?? {
            x: 180 + (nextIdx % 4) * 180,
            y: 160 + Math.floor(nextIdx / 4) * 140,
          },
        };

        get().mutateProject(
          (p) => ({ ...p, solids: [...p.solids, solid] }),
          `Classe d’équivalence ajoutée : ${solid.id} (${solid.name})`
        );
        return solid;
      },

      removeSolid(solidId) {
        const existing = get().activeProject.solids.find((s) => s.id === solidId);
        if (!existing) return;
        get().mutateProject(
          (p) => ({
            ...p,
            solids: p.solids.filter((s) => s.id !== solidId),
            joints: p.joints.filter((j) => j.solid1 !== solidId && j.solid2 !== solidId),
          }),
          `Solide supprimé : ${solidId} (et ses liaisons incidentes)`
        );
      },

      addJoint(input) {
        const prev = get().activeProject;
        const usedIds = new Set(prev.joints.map((j) => j.id));
        let n = prev.joints.length + 1;
        while (usedIds.has(`L${n}`)) n += 1;
        const id = `L${n}`;

        const joint = createJoint({
          id,
          name: input.name?.trim() || `Liaison ${input.type} ${input.solid1}/${input.solid2}`,
          type: input.type,
          solid1: input.solid1,
          solid2: input.solid2,
          axis: input.axis ?? 'z',
          centerLabel: input.centerLabel?.trim() || String.fromCharCode(65 + ((n - 1) % 26)),
          position: input.position ?? { x: n * 0.5, y: 0, z: 0 },
          pitchMm: input.pitchMm,
          gearRatio: input.gearRatio,
          notes: input.notes,
        });

        get().mutateProject(
          (p) => ({ ...p, joints: [...p.joints, joint] }),
          `Liaison ISO ajoutée : ${joint.id} (${joint.type}, ${joint.solid1}↔${joint.solid2}, axe ${joint.axis}, DDL=${joint.ddl})`
        );
        return joint;
      },

      updateJoint(jointId, patch) {
        let updatedJoint: KinematicJoint | null = null;
        get().mutateProject((p) => {
          const nextJoints = p.joints.map((j) => {
            if (j.id !== jointId) return j;
            const nextType = patch.type ?? j.type;
            const nextAxis = patch.axis ?? j.axis;
            const recomputed =
              patch.type !== undefined || patch.axis !== undefined
                ? buildJointWithType(j, nextType, nextAxis)
                : j;
            updatedJoint = {
              ...recomputed,
              ...patch,
              type: nextType,
              axis: nextAxis,
              dof: recomputed.dof,
              ddl: recomputed.ddl,
            };
            return updatedJoint;
          });
          return { ...p, joints: nextJoints };
        }, `Liaison ${jointId} mise à jour`);
        return updatedJoint;
      },

      removeJoint(jointId) {
        get().mutateProject(
          (p) => ({ ...p, joints: p.joints.filter((j) => j.id !== jointId) }),
          `Liaison supprimée : ${jointId}`
        );
      },

      setJointLock(jointId, lockedBy, ttlMs = 25_000) {
        useSIStudioStore.temporal.getState().pause();
        set((state) => {
          const now = Date.now();
          const nextJoints = state.siState.joints.map((j) =>
            j.id === jointId
              ? {
                  ...j,
                  lockedBy,
                  lockExpiresAt: lockedBy ? now + ttlMs : undefined,
                }
              : j
          );
          const activeLocksCount = nextJoints.filter(
            (j) => j.lockedBy && (!j.lockExpiresAt || j.lockExpiresAt > now)
          ).length;
          return {
            siState: { ...state.siState, joints: nextJoints },
            roomSession: { ...state.roomSession, activeLocksCount },
          };
        });
        useSIStudioStore.temporal.getState().resume();
      },

      setActuatorQ(qAngleDeg) {
        useSIStudioStore.temporal.getState().pause();
        set((state) => ({
          siState: {
            ...state.siState,
            actuators: {
              ...state.siState.actuators,
              qAngleDeg: Number.isFinite(qAngleDeg) ? qAngleDeg : state.siState.actuators.qAngleDeg,
            },
          },
        }));
        useSIStudioStore.temporal.getState().resume();
      },

      setActuatorOmega(omegaRadS) {
        useSIStudioStore.temporal.getState().pause();
        set((state) => ({
          siState: {
            ...state.siState,
            actuators: {
              ...state.siState.actuators,
              omegaRadS: Number.isFinite(omegaRadS) ? omegaRadS : state.siState.actuators.omegaRadS,
            },
          },
        }));
        useSIStudioStore.temporal.getState().resume();
      },

      setActuatorPlaying(isPlaying) {
        useSIStudioStore.temporal.getState().pause();
        set((state) => ({
          siState: {
            ...state.siState,
            actuators: { ...state.siState.actuators, isPlaying },
          },
        }));
        useSIStudioStore.temporal.getState().resume();
      },

      setActuatorSpeed(speedMultiplier) {
        const clamped = Math.max(0.1, Math.min(8, speedMultiplier));
        useSIStudioStore.temporal.getState().pause();
        set((state) => ({
          siState: {
            ...state.siState,
            actuators: { ...state.siState.actuators, speedMultiplier: clamped },
          },
        }));
        useSIStudioStore.temporal.getState().resume();
      },

      runFmdSolve(qOverrideDeg) {
        const state = get();
        const project = state.activeProject;
        const q =
          typeof qOverrideDeg === 'number' && Number.isFinite(qOverrideDeg)
            ? qOverrideDeg
            : state.siState.actuators.qAngleDeg;

        // Run real geometric kinematics + loop-closure residual solver
        const snapshot = solveKinematics(project, q);
        const customSolved = solveCustomJointPositions(project, q);
        const analysis = computeMechanicalAnalysis(project);

        // The snapshot is authoritative when it carries geometric validation:
        // an approximate or invalid model must not become "converged" merely
        // because a separate PBD pass happened to return a small residual.
        const validation = snapshot.validation;
        const invalid = validation?.status === 'invalid' || validation?.status === 'unsupported';
        const approximate = validation?.status === 'approximate';
        const candidateResidual = validation ? validation.residualMm : customSolved.residualMm;
        const rawResidual = typeof candidateResidual === 'number' && Number.isFinite(candidateResidual)
          ? Math.max(0, candidateResidual)
          : Number.POSITIVE_INFINITY;
        const residualMm = Number.isFinite(rawResidual) ? Number(rawResidual.toFixed(6)) : rawResidual;
        const converged = !invalid && !approximate && Number.isFinite(rawResidual) && rawResidual < 0.05;
        const solveLabel = invalid
          ? 'MODÈLE INVALIDE'
          : approximate
            ? 'APPROXIMATIF'
            : converged
              ? 'CONVERGÉ'
              : 'RÉSIDU ÉLEVÉ';

        const summary: SIFmdSolveSummary = {
          qAngleDeg: Number(q.toFixed(3)),
          residualMm,
          loopCount: analysis.gamma,
          solvedJointCount: invalid
            ? snapshot.joints.length
            : snapshot.joints.length || customSolved.jointPos.size,
          segmentCount: snapshot.segments.length,
          solvedAt: new Date().toISOString(),
          converged,
          ...(validation ? { validationStatus: validation.status } : {}),
          telemetryHighlights: snapshot.telemetry.slice(0, 6).map((t) => ({
            label: t.label,
            value: t.value,
            unit: t.unit,
          })),
        };

        useSIStudioStore.temporal.getState().pause();
        set((prev) => ({
          analysis,
          lastFmdSolve: summary,
          siState: {
            ...prev.siState,
            actuators: { ...prev.siState.actuators, qAngleDeg: summary.qAngleDeg },
          },
          telemetryLogs: [
            ...prev.telemetryLogs.slice(-199),
            makeLogEntry(
              'CINÉMATIQUE',
              `q=${summary.qAngleDeg}° · γ=${summary.loopCount} · err=${summary.residualMm.toFixed(4)} mm · ${summary.solvedJointCount} liaisons (${solveLabel})`,
              converged ? 'success' : 'warn'
            ),
          ],
        }));
        useSIStudioStore.temporal.getState().resume();
        return summary;
      },

      syncIsoToSysml() {
        const prev = get();
        const qcScoreBefore = prev.auditReport.score;
        const synced = syncIsoMechanismIntoSysml(prev.activeProject);
        const nextProject: MechaProject = {
          ...synced.nextProject,
          updatedAt: new Date().toISOString(),
        };
        const nextSiState = mechaProjectToSIState(nextProject, prev.siState);
        const derived = computeDerived(nextProject);
        const qcScoreAfter = derived.auditReport.score;

        set({
          activeProject: nextProject,
          siState: nextSiState,
          revision: prev.revision + 1,
          ...derived,
          telemetryLogs: [
            ...prev.telemetryLogs.slice(-199),
            makeLogEntry(
              'SYSML',
              `Sync terminée : +${synced.addedBlocks} bloc(s) BDD, +${synced.addedParts} part(s) IBD, +${synced.addedConnectors} flux MEI · QC ${qcScoreBefore}→${qcScoreAfter}/100`,
              'success'
            ),
          ],
        });
        scheduleAutoLocalPersist();

        return {
          project: nextProject,
          addedBlocks: synced.addedBlocks,
          addedParts: synced.addedParts,
          addedConnectors: synced.addedConnectors,
          qcScoreBefore,
          qcScoreAfter,
        };
      },

      recomputeAllMetrics() {
        const project = get().activeProject;
        const derived = computeDerived(project);
        useSIStudioStore.temporal.getState().pause();
        set(derived);
        useSIStudioStore.temporal.getState().resume();
      },

      setSystemDesignState(patch) {
        set((state) => ({
          revision: state.revision + 1,
          siState: {
            ...state.siState,
            updatedAt: new Date().toISOString(),
            systemDesign: {
              ...state.siState.systemDesign,
              ...patch,
              updatedAt: new Date().toISOString(),
            },
          },
        }));
        const current = get();
        publishEngineeringChange({
          projectId: current.activeProject.id,
          revision: current.revision,
          domains: ['systemDesign'],
          changedIds: [...(patch.nodes ?? []).map((node) => node.id), ...(patch.edges ?? []).map((edge) => edge.id)].slice(0, 500),
          reason: 'System Design 2D/3D mis à jour.',
        });
        scheduleAutoLocalPersist();
      },

      addCadOperation(op) {
        const entry: SICadOperation = {
          id: op.id || `cad-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          name: op.name,
          type: op.type,
          suppressed: op.suppressed ?? false,
          params: { ...op.params },
          createdAt: new Date().toISOString(),
        };
        set((state) => ({
          revision: state.revision + 1,
          siState: {
            ...state.siState,
            updatedAt: new Date().toISOString(),
            cadOperations: [...state.siState.cadOperations, entry],
          },
          telemetryLogs: [
            ...state.telemetryLogs.slice(-199),
            makeLogEntry('LABO', `SI-CAD · Opération ajoutée : ${entry.name} (${entry.type})`, 'info'),
          ],
        }));
        const current = get();
        publishEngineeringChange({
          projectId: current.activeProject.id,
          revision: current.revision,
          domains: ['siCad'],
          changedIds: [entry.id],
          reason: `SI-CAD · Opération ajoutée : ${entry.name}`,
        });
        scheduleAutoLocalPersist();
        return entry;
      },

      removeCadOperation(opId) {
        set((state) => ({
          revision: state.revision + 1,
          siState: {
            ...state.siState,
            cadOperations: state.siState.cadOperations.filter((o) => o.id !== opId),
          },
        }));
        scheduleAutoLocalPersist();
      },

      setCadOperations(ops) {
        set((state) => ({
          revision: state.revision + 1,
          siState: {
            ...state.siState,
            updatedAt: new Date().toISOString(),
            cadOperations: [...ops],
          },
        }));
        scheduleAutoLocalPersist();
      },

      setIde3dScript(patch) {
        set((state) => ({
          revision: state.revision + 1,
          siState: {
            ...state.siState,
            updatedAt: new Date().toISOString(),
            ide3dScript: {
              ...state.siState.ide3dScript,
              ...patch,
            },
          },
        }));
        const current = get();
        publishEngineeringChange({
          projectId: current.activeProject.id,
          revision: current.revision,
          domains: ['ide3d'],
          changedIds: [],
          reason: 'IDE Pro 3D · script ou paramètres modifiés.',
        });
        scheduleAutoLocalPersist();
      },

      setActiveWorkshop(activeWorkshop) {
        useSIStudioStore.temporal.getState().pause();
        set({ activeWorkshop });
        useSIStudioStore.temporal.getState().resume();
      },

      setModelingTab(modelingTab) {
        useSIStudioStore.temporal.getState().pause();
        set({ modelingTab });
        useSIStudioStore.temporal.getState().resume();
      },

      setSelection(selectedSolidId, selectedJointId) {
        useSIStudioStore.temporal.getState().pause();
        set({ selectedSolidId, selectedJointId });
        useSIStudioStore.temporal.getState().resume();
      },

      setCloudContext(ctx) {
        useSIStudioStore.temporal.getState().pause();
        set((state) => ({
          cloudUserId: ctx.userId !== undefined ? ctx.userId : state.cloudUserId,
          cloudWorkspaceId:
            ctx.workspaceId !== undefined ? ctx.workspaceId : state.cloudWorkspaceId,
          cloudProjectRowId:
            ctx.cloudProjectRowId !== undefined
              ? ctx.cloudProjectRowId
              : state.cloudProjectRowId,
        }));
        useSIStudioStore.temporal.getState().resume();
      },

      setRoomSession(patch) {
        useSIStudioStore.temporal.getState().pause();
        set((state) => ({
          roomSession: { ...state.roomSession, ...patch },
        }));
        useSIStudioStore.temporal.getState().resume();
      },

      setPersistenceMeta(patch) {
        useSIStudioStore.temporal.getState().pause();
        set((state) => ({
          persistenceStatus: patch.status ?? state.persistenceStatus,
          storageBackend: patch.backend ?? state.storageBackend,
          lastSavedAt: patch.lastSavedAt !== undefined ? patch.lastSavedAt : state.lastSavedAt,
          lastSaveMessage: patch.message !== undefined ? patch.message : state.lastSaveMessage,
          pendingCloudSyncCount:
            patch.pendingCount !== undefined ? patch.pendingCount : state.pendingCloudSyncCount,
        }));
        useSIStudioStore.temporal.getState().resume();
      },

      appendTelemetry(agent, message, level = 'info', detail) {
        const entry = makeLogEntry(agent, message, level, detail);
        useSIStudioStore.temporal.getState().pause();
        set((state) => ({
          telemetryLogs: [...state.telemetryLogs.slice(-199), entry],
        }));
        useSIStudioStore.temporal.getState().resume();
        return entry;
      },

      clearTelemetry() {
        useSIStudioStore.temporal.getState().pause();
        set({ telemetryLogs: [] });
        useSIStudioStore.temporal.getState().resume();
      },

      async saveSnapshotNow(opts) {
        const state = get();
        state.setPersistenceMeta({ status: 'saving' });
        const result = await saveProjectHybrid({
          mechaProject: state.activeProject,
          siState: state.siState,
          userId: state.cloudUserId,
          workspaceId: state.cloudWorkspaceId,
          cloudId: state.cloudProjectRowId ?? undefined,
          isSpark: opts?.isSpark,
          syncCloud: opts?.syncCloud ?? false,
        });
        state.setPersistenceMeta({
          status:
            result.cloudStatus === 'queued-offline'
              ? 'offline-queued'
              : result.cloudStatus === 'error'
                ? 'error'
                : 'saved',
          backend: result.localBackend,
          lastSavedAt: result.savedAt,
          message: result.message,
        });
        if (result.cloudRowId) {
          state.setCloudContext({ cloudProjectRowId: result.cloudRowId });
        }
        return result;
      },

      exportCanonicalJson() {
        const { activeProject, siState } = get();
        return JSON.stringify(
          {
            schemaVersion: 'si-studio-v12',
            exportedAt: new Date().toISOString(),
            author: 'RYAD YAZIDI',
            mechaProject: activeProject,
            siState,
          },
          null,
          2
        );
      },

      importCanonicalJson(raw) {
        try {
          const parsed: unknown = JSON.parse(raw);
          const validated = SIProjectEnvelopeZod.safeParse(parsed);
          if (!validated.success) {
            return {
              ok: false,
              error: validated.error.issues
                .slice(0, 3)
                .map((i) => `${i.path.join('.')}: ${i.message}`)
                .join(' | '),
            };
          }
          const mecha = validated.data.mechaProject as unknown as MechaProject;
          const prevSi = validated.data.siState as unknown as Partial<SIProjectState>;
          const mergedSi = mechaProjectToSIState(mecha, prevSi);
          const derived = computeDerived(mecha);
          set((state) => ({
            activeProject: mecha,
            siState: mergedSi,
            revision: state.revision + 1,
            ...derived,
            telemetryLogs: [
              ...state.telemetryLogs.slice(-199),
              makeLogEntry(
                'SYSTEM',
                `Projet canonique v12 importé : "${mecha.name}" (${mecha.solids.length} solides, ${mecha.joints.length} liaisons)`,
                'success'
              ),
            ],
          }));
          scheduleAutoLocalPersist();
          return { ok: true, project: mecha };
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : 'JSON invalide',
          };
        }
      },

      undo() {
        const temporalApi = useSIStudioStore.temporal.getState();
        if (temporalApi.pastStates.length === 0) return false;
        temporalApi.undo();
        get().recomputeAllMetrics();
        set((s) => ({ revision: s.revision + 1 }));
        scheduleAutoLocalPersist();
        return true;
      },

      redo() {
        const temporalApi = useSIStudioStore.temporal.getState();
        if (temporalApi.futureStates.length === 0) return false;
        temporalApi.redo();
        get().recomputeAllMetrics();
        set((s) => ({ revision: s.revision + 1 }));
        scheduleAutoLocalPersist();
        return true;
      },

      getHistoryCounts() {
        const t = useSIStudioStore.temporal.getState();
        return { past: t.pastStates.length, future: t.futureStates.length };
      },
    }),
    {
      limit: 40,
      partialize: (state): TrackedSlice => ({
        activeProject: state.activeProject,
        siState: state.siState,
      }),
      equality: (past, current) =>
        past.activeProject === current.activeProject && past.siState === current.siState,
    }
  )
);

/* ── Debounced Offline-First Auto-Save to IndexedDB ─────────────────────── */

let autoPersistTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleAutoLocalPersist(): void {
  if (typeof window === 'undefined') return;
  if (autoPersistTimer !== null) clearTimeout(autoPersistTimer);
  autoPersistTimer = setTimeout(() => {
    autoPersistTimer = null;
    const { activeProject, siState, setPersistenceMeta } = useSIStudioStore.getState();
    saveLocalProjectSnapshot(activeProject, siState)
      .then((snap) => {
        setPersistenceMeta({
          status: 'saved',
          backend: snap.backend,
          lastSavedAt: snap.savedAt,
          message: `Auto-snapshot (${snap.backend})`,
        });
      })
      .catch(() => {
        // Never disrupt UX if storage quota is temporarily full
      });
  }, 600);
}
