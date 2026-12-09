/**
 * ============================================================================
 * SI-CAD V15 — CENTRAL STUDIO STATE (zustand + zundo temporal)
 *
 * Single source of truth for the parametric CAD workspace, replacing the
 * former 2 719-line monolithic component state:
 *  - Assembly (`name`, `parts`, `mates`, `variables`, imported meshes)
 *  - Unbounded-but-capped undo/redo with *feature labels* (SolidWorks/Fusion
 *    style history: every mutation carries a human readable feature name)
 *  - Selection, view modes, section planes, exploded view, physics telemetry
 *  - Feature timeline rollback marker, ISO hole wizard & CSG tool state
 *  - Live session snapshots and AI copilot drafting state
 *
 * Persistence is delegated to `siCadPersistence.ts` (offline-first, versioned).
 * ============================================================================
 */

import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { temporal, type TemporalState } from 'zundo';
import {
  CAD_MATERIALS,
  CAD_PART_CATALOG,
  SI_CAD_STORAGE_KEY,
  createBlankCadAssembly,
  createCadPart,
  type CadAssemblyMate,
  type CadFeaturePart,
  type CadImportedMeshSummary,
  type CadMateType,
  type CadParamVariable,
  type CadPartKind,
  type CadRenderMode,
  type CadSectionAxis,
} from '../model/siCadSchema';

export type SiCadCenterView = 'viewport' | 'sketch' | 'graph' | 'script';
export type SiCadRightTab = 'props' | 'mass' | 'copilot' | 'blender';
export type SiCadScriptFormat = 'step_ap214' | 'cadquery_py' | 'build123d_py' | 'openscad' | 'blender_py';

export interface SiCadHistoryEntry {
  label: string;
  at: number;
  parts: CadFeaturePart[];
  mates: CadAssemblyMate[];
  variables: CadParamVariable[];
}

export interface SiCadCopilotDraft {
  prompt: string;
  image: { name: string; mime: string; base64: string; previewUrl: string } | null;
}

export interface SiCadStudioState {
  /* ── Assembly ──────────────────────────────────────────────────────────── */
  assemblyName: string;
  parts: CadFeaturePart[];
  mates: CadAssemblyMate[];
  variables: CadParamVariable[];
  importedMeshes: CadImportedMeshSummary[];
  selectedPartId: string | null;

  /* ── View & engineering modes ──────────────────────────────────────────── */
  centerView: SiCadCenterView;
  rightTab: SiCadRightTab;
  renderMode: CadRenderMode;
  explodeFactor: number;
  sectionAxis: CadSectionAxis;
  sectionOffset: number;
  physicsRunning: boolean;
  physicsResetToken: number;

  /* ── History (feature labelled undo/redo) ──────────────────────────────── */
  undoStack: SiCadHistoryEntry[];
  redoStack: SiCadHistoryEntry[];
  timelineLimit: number | null;

  /* ── Drafting tools ────────────────────────────────────────────────────── */
  csgToolPartId: string;
  csgKeepOriginals: boolean;
  holeIsoCode: string;
  holeFit: 'clearance' | 'tap';
  holeAxis: 'x' | 'y' | 'z';
  scriptFormat: SiCadScriptFormat;

  /* ── AI copilot ────────────────────────────────────────────────────────── */
  copilot: SiCadCopilotDraft;
  handledOps: Record<string, 'approved' | 'rejected'>;

  /* ── Actions ───────────────────────────────────────────────────────────── */
  setAssemblyName: (name: string) => void;
  setSelectedPartId: (id: string | null) => void;
  setCenterView: (v: SiCadCenterView) => void;
  setRightTab: (t: SiCadRightTab) => void;
  setRenderMode: (m: CadRenderMode) => void;
  setExplodeFactor: (v: number) => void;
  setSectionAxis: (a: CadSectionAxis) => void;
  setSectionOffset: (v: number) => void;
  setPhysicsRunning: (v: boolean) => void;
  togglePhysics: () => void;
  resetPhysics: () => void;
  setTimelineLimit: (v: number | null) => void;

  pushHistory: (label: string) => void;
  undo: () => string | null;
  redo: () => string | null;
  canUndo: () => boolean;
  canRedo: () => boolean;

  addPart: (kind: CadPartKind, label?: string) => CadFeaturePart;
  insertParts: (parts: CadFeaturePart[], label: string) => void;
  replacePart: (part: CadFeaturePart, label: string) => void;
  updatePart: (id: string, updater: (p: CadFeaturePart) => CadFeaturePart) => void;
  updateSelectedPart: (updater: (p: CadFeaturePart) => CadFeaturePart) => void;
  duplicatePart: (part: CadFeaturePart) => void;
  deletePart: (id: string) => void;
  setPartsSilent: (parts: CadFeaturePart[]) => void;
  setMatesSilent: (mates: CadAssemblyMate[]) => void;

  addMate: (input: { type: CadMateType; partA: string; partB: string; name?: string; value?: number }) => CadAssemblyMate | null;
  deleteMate: (id: string) => void;

  addVariable: (v: CadParamVariable) => void;
  updateVariable: (id: string, value: number) => void;
  deleteVariable: (id: string) => void;

  addImportedMesh: (mesh: CadImportedMeshSummary) => void;
  removeImportedMesh: (id: string) => void;

  setCsgToolPartId: (id: string) => void;
  setCsgKeepOriginals: (v: boolean) => void;
  setHoleIsoCode: (code: string) => void;
  setHoleFit: (fit: 'clearance' | 'tap') => void;
  setHoleAxis: (axis: 'x' | 'y' | 'z') => void;
  setScriptFormat: (f: SiCadScriptFormat) => void;

  setCopilotPrompt: (v: string) => void;
  setCopilotImage: (image: SiCadCopilotDraft['image']) => void;
  setHandledOps: (next: Record<string, 'approved' | 'rejected'>) => void;

  resetAssembly: (name?: string) => void;
  loadAssembly: (payload: {
    name?: string;
    parts: CadFeaturePart[];
    mates?: CadAssemblyMate[];
    variables?: CadParamVariable[];
  }) => void;
}

const HISTORY_CAP = 60;

interface SnapshotSource {
  parts: CadFeaturePart[];
  mates: CadAssemblyMate[];
  variables: CadParamVariable[];
}

function makeEntry(label: string, s: SnapshotSource): SiCadHistoryEntry {
  return { label, at: Date.now(), parts: s.parts, mates: s.mates, variables: s.variables };
}

function materialOf(partId: CadFeaturePart['materialId']): string {
  return (CAD_MATERIALS[partId] ?? CAD_MATERIALS.alu_6061).label;
}

/** Reads the last persisted workspace (versioned, defensive). */
export function readPersistedAssembly(): ReturnType<typeof createBlankCadAssembly> {
  try {
    if (typeof window === 'undefined') return createBlankCadAssembly();
    const raw = window.localStorage.getItem(SI_CAD_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        name?: string;
        parts?: CadFeaturePart[];
        mates?: CadAssemblyMate[];
        variables?: CadParamVariable[];
      };
      if (Array.isArray(parsed.parts) && parsed.parts.length > 0) {
        return {
          name: parsed.name || 'Mon Assemblage SI-CAD',
          parts: parsed.parts,
          mates: Array.isArray(parsed.mates) ? parsed.mates : [],
          variables: Array.isArray(parsed.variables) ? parsed.variables : [],
        };
      }
    }
  } catch {
    /* storage unavailable — start from a clean plate */
  }
  return createBlankCadAssembly('Nouvel Assemblage SI-CAD');
}

const bootstrap = readPersistedAssembly();

export type SiCadBoundStore = UseBoundStore<StoreApi<SiCadStudioState>>;

export const useSiCadStore: SiCadBoundStore = create<SiCadStudioState>()(
  temporal(
    (set, get) => ({
      assemblyName: bootstrap.name,
      parts: bootstrap.parts,
      mates: bootstrap.mates,
      variables: bootstrap.variables,
      importedMeshes: [],
      selectedPartId: bootstrap.parts[0]?.id ?? null,

      centerView: 'viewport',
      rightTab: 'props',
      renderMode: 'pbr',
      explodeFactor: 0,
      sectionAxis: 'none',
      sectionOffset: 0,
      physicsRunning: false,
      physicsResetToken: 0,

      undoStack: [],
      redoStack: [],
      timelineLimit: null,

      csgToolPartId: '',
      csgKeepOriginals: false,
      holeIsoCode: 'M8',
      holeFit: 'clearance',
      holeAxis: 'y',
      scriptFormat: 'cadquery_py',

      copilot: { prompt: '', image: null },
      handledOps: {},

      setAssemblyName: (name) => set({ assemblyName: name }),
      setSelectedPartId: (id) => set({ selectedPartId: id }),
      setCenterView: (v) => set({ centerView: v }),
      setRightTab: (t) => set({ rightTab: t }),
      setRenderMode: (m) => set({ renderMode: m }),
      setExplodeFactor: (v) => set({ explodeFactor: v }),
      setSectionAxis: (a) => set({ sectionAxis: a }),
      setSectionOffset: (v) => set({ sectionOffset: v }),
      setPhysicsRunning: (v) => set({ physicsRunning: v }),
      togglePhysics: () => set((s) => ({ physicsRunning: !s.physicsRunning })),
      resetPhysics: () => set((s) => ({ physicsRunning: false, physicsResetToken: s.physicsResetToken + 1 })),
      setTimelineLimit: (v) => set({ timelineLimit: v }),

      pushHistory: (label) => {
        const { parts, mates, variables } = get();
        set((s) => ({
          undoStack: [...s.undoStack.slice(-(HISTORY_CAP - 1)), makeEntry(label, { parts, mates, variables })],
          redoStack: [],
          timelineLimit: null,
        }));
      },

      undo: () => {
        const { undoStack, parts, mates, variables } = get();
        if (undoStack.length === 0) return null;
        const last = undoStack[undoStack.length - 1];
        set({
          undoStack: undoStack.slice(0, -1),
          redoStack: [...get().redoStack.slice(-(HISTORY_CAP - 1)), makeEntry(last.label, { parts, mates, variables })],
          parts: last.parts,
          mates: last.mates,
          variables: last.variables,
          timelineLimit: null,
        });
        return last.label;
      },

      redo: () => {
        const { redoStack, parts, mates, variables } = get();
        if (redoStack.length === 0) return null;
        const next = redoStack[redoStack.length - 1];
        set({
          redoStack: redoStack.slice(0, -1),
          undoStack: [...get().undoStack.slice(-(HISTORY_CAP - 1)), makeEntry(next.label, { parts, mates, variables })],
          parts: next.parts,
          mates: next.mates,
          variables: next.variables,
          timelineLimit: null,
        });
        return next.label;
      },

      canUndo: () => get().undoStack.length > 0,
      canRedo: () => get().redoStack.length > 0,

      addPart: (kind, label) => {
        const { parts, mates, variables } = get();
        const meta = CAD_PART_CATALOG.find((c) => c.kind === kind) ?? CAD_PART_CATALOG[0];
        const offsetX = parts.length > 0 ? ((parts.length % 4) - 1) * 32 : 0;
        const created = createCadPart(kind, {
          name: `${meta.short} #${parts.length + 1}`,
          position: [offsetX, Number((meta.defaultDims.height / 2 + 12).toFixed(1)), 0],
        });
        set({
          undoStack: [...get().undoStack.slice(-(HISTORY_CAP - 1)), makeEntry(label ?? `Ajout ${meta.short}`, { parts, mates, variables })],
          redoStack: [],
          parts: [...parts, created],
          selectedPartId: created.id,
          rightTab: 'props',
          timelineLimit: null,
        });
        return created;
      },

      insertParts: (incoming, label) => {
        const { parts, mates, variables } = get();
        if (incoming.length === 0) return;
        set({
          undoStack: [...get().undoStack.slice(-(HISTORY_CAP - 1)), makeEntry(label, { parts, mates, variables })],
          redoStack: [],
          parts: [...parts, ...incoming],
          selectedPartId: incoming[0].id,
          timelineLimit: null,
        });
      },

      replacePart: (part, label) => {
        const { parts, mates, variables } = get();
        set({
          undoStack: [...get().undoStack.slice(-(HISTORY_CAP - 1)), makeEntry(label, { parts, mates, variables })],
          redoStack: [],
          parts: parts.map((p) => (p.id === part.id ? part : p)),
          selectedPartId: part.id,
          timelineLimit: null,
        });
      },

      updatePart: (id, updater) =>
        set((s) => ({ parts: s.parts.map((p) => (p.id === id ? updater(p) : p)) })),

      updateSelectedPart: (updater) => {
        const { selectedPartId, parts } = get();
        if (!selectedPartId) return;
        const next = parts.map((p) => (p.id === selectedPartId ? updater(p) : p));
        set({ parts: next });
      },

      duplicatePart: (part) => {
        const { parts, mates, variables } = get();
        const copy = createCadPart(part.kind, {
          ...part,
          id: undefined,
          name: `${part.name} (copie)`,
          locked: false,
          position: [part.position[0] + 35, part.position[1], part.position[2]],
          dimensions: { ...part.dimensions },
        });
        set({
          undoStack: [...get().undoStack.slice(-(HISTORY_CAP - 1)), makeEntry(`Duplication ${part.name}`, { parts, mates, variables })],
          redoStack: [],
          parts: [...parts, copy],
          selectedPartId: copy.id,
          timelineLimit: null,
        });
      },

      deletePart: (id) => {
        const { parts, mates, variables, selectedPartId } = get();
        const removed = parts.find((p) => p.id === id);
        const nextParts = parts.filter((p) => p.id !== id);
        set({
          undoStack: [...get().undoStack.slice(-(HISTORY_CAP - 1)), makeEntry(`Suppression ${removed?.name ?? id}`, { parts, mates, variables })],
          redoStack: [],
          parts: nextParts,
          mates: mates.filter((m) => m.partA !== id && m.partB !== id),
          selectedPartId: selectedPartId === id ? nextParts[0]?.id ?? null : selectedPartId,
          timelineLimit: null,
        });
      },

      setPartsSilent: (parts) => set({ parts }),
      setMatesSilent: (mates) => set({ mates }),

      addMate: ({ type, partA, partB, name, value = 0 }) => {
        if (!partA || !partB || partA === partB) return null;
        const { parts, mates, variables } = get();
        const { label, dof } = CAD_MATE_META_SAFE(type);
        const mate: CadAssemblyMate = {
          id: `mate-${Date.now().toString(36)}`,
          name: name || `${label} #${mates.length + 1}`,
          type,
          partA,
          partB,
          value,
          dof,
        };
        set({
          undoStack: [...get().undoStack.slice(-(HISTORY_CAP - 1)), makeEntry(`Contrainte ${mate.name}`, { parts, mates, variables })],
          redoStack: [],
          mates: [...mates, mate],
        });
        return mate;
      },

      deleteMate: (id) => set((s) => ({ mates: s.mates.filter((m) => m.id !== id) })),

      addVariable: (v) => set((s) => ({ variables: [...s.variables, v] })),

      updateVariable: (id, value) => {
        const { variables, parts } = get();
        const target = variables.find((v) => v.id === id);
        set({
          variables: variables.map((v) => (v.id === id ? { ...v, value } : v)),
          parts:
            target?.targetPartId && target.targetField
              ? parts.map((p) =>
                  p.id === target.targetPartId
                    ? { ...p, dimensions: { ...p.dimensions, [target.targetField!]: value } }
                    : p
                )
              : parts,
        });
      },

      deleteVariable: (id) => set((s) => ({ variables: s.variables.filter((v) => v.id !== id) })),

      addImportedMesh: (mesh) => set((s) => ({ importedMeshes: [...s.importedMeshes, mesh] })),
      removeImportedMesh: (id) =>
        set((s) => ({ importedMeshes: s.importedMeshes.filter((m) => m.id !== id) })),

      setCsgToolPartId: (id) => set({ csgToolPartId: id }),
      setCsgKeepOriginals: (v) => set({ csgKeepOriginals: v }),
      setHoleIsoCode: (code) => set({ holeIsoCode: code }),
      setHoleFit: (fit) => set({ holeFit: fit }),
      setHoleAxis: (axis) => set({ holeAxis: axis }),
      setScriptFormat: (f) => set({ scriptFormat: f }),

      setCopilotPrompt: (v) => set((s) => ({ copilot: { ...s.copilot, prompt: v } })),
      setCopilotImage: (image) => set((s) => ({ copilot: { ...s.copilot, image } })),
      setHandledOps: (next) => set({ handledOps: next }),

      resetAssembly: (name) => {
        const fresh = createBlankCadAssembly(name ?? 'Nouvel Assemblage SI-CAD');
        set({
          assemblyName: fresh.name,
          parts: fresh.parts,
          mates: fresh.mates,
          variables: fresh.variables,
          importedMeshes: [],
          selectedPartId: fresh.parts[0]?.id ?? null,
          explodeFactor: 0,
          sectionAxis: 'none',
          timelineLimit: null,
          undoStack: [],
          redoStack: [],
          handledOps: {},
          copilot: { prompt: '', image: null },
        });
      },

      loadAssembly: (payload) => {
        if (!Array.isArray(payload.parts) || payload.parts.length === 0) return;
        set({
          assemblyName: payload.name || 'Assemblage importé',
          parts: payload.parts,
          mates: Array.isArray(payload.mates) ? payload.mates : [],
          variables: Array.isArray(payload.variables) ? payload.variables : [],
          selectedPartId: payload.parts[0]?.id ?? null,
          timelineLimit: null,
          undoStack: [],
          redoStack: [],
        });
      },
    }),
    {
      limit: HISTORY_CAP,
      // Only geometry-bearing slices belong to the temporal engine.
      partialize: (state) => ({
        parts: state.parts,
        mates: state.mates,
        variables: state.variables,
      }),
      equality: (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b),
    }
  )
);

/* ── Local helpers kept private to avoid circular imports ─────────────────── */

function CAD_MATE_META_SAFE(type: CadMateType): { label: string; dof: number } {
  // Imported lazily through the schema module would be circular-safe, but a
  // small lookup table keeps this file dependency-light and deterministic.
  const table: Record<CadMateType, { label: string; dof: number }> = {
    coaxial: { label: 'Coaxialité (axe)', dof: 2 },
    coplanar: { label: 'Coplanarité (face)', dof: 3 },
    distance: { label: 'Distance pilotée (mm)', dof: 5 },
    angle: { label: 'Angle piloté (°)', dof: 5 },
    iso_pivot: { label: 'ISO 3952 · Pivot', dof: 1 },
    iso_glissiere: { label: 'ISO 3952 · Glissière', dof: 1 },
    iso_encastrement: { label: 'ISO 3952 · Encastrement', dof: 0 },
    iso_engrenage: { label: 'ISO 3952 · Engrenage', dof: 1 },
  };
  return table[type] ?? table.iso_pivot;
}

/** Convenience selector: the currently selected feature (memoised by id). */
export function selectSelectedPart(state: SiCadStudioState): CadFeaturePart | null {
  return state.parts.find((p) => p.id === state.selectedPartId) ?? null;
}

/** Display helper used by the BOM / KPI strips. */
export function describePartMaterial(part: CadFeaturePart): string {
  return materialOf(part.materialId);
}

/** Zustand temporal API (per-store) — exposed for the timeline UI. */
export function getSiCadTemporal(): UseBoundStore<StoreApi<TemporalState<Pick<SiCadStudioState, 'parts' | 'mates' | 'variables'>>>> {
  return (
    useSiCadStore as unknown as {
      temporal: UseBoundStore<StoreApi<TemporalState<Pick<SiCadStudioState, 'parts' | 'mates' | 'variables'>>>>;
    }
  ).temporal;
}
