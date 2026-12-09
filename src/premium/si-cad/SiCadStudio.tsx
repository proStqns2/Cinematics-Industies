/**
 * ============================================================================
 * SI-CAD V15 — PARAMETRIC CAD STUDIO (orchestrator)
 *
 * This component is intentionally thin (~350 lines): it wires the central
 * store, the side-effect hooks, the command layer and the four workspace
 * panels. All business logic lives in:
 *
 *   model/siCadSchema.ts         domain types & catalogues (Zod validated)
 *   state/siCadStore.ts          single source of truth + labelled history
 *   actions/siCadCommands.ts     CSG, ISO holes, sketch features, AI copilot
 *   hooks/useSiCadStudio.ts      worker metrics, persistence, live, shortcuts
 *   geometry/                    three.js builders & BVH-CSG evaluator
 *   viewport/ · sketch/ · graph/ 3D viewport, 2D sketcher, constraint graph
 *   blender/blenderBridge.ts     .blend probe + bpy generator
 *   panels/                      ribbon, outliner, inspector, workspace, modals
 * ============================================================================
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, FileCode2, Keyboard, Sparkles } from 'lucide-react';
import type { GeminiConfig, MechaProject } from '../../types/mecha';
import type { WorkerCadMetricsOutput } from '../../workers/cadMetrics.worker';
import {
  CAD_PART_CATALOG,
  type CadCopilotApiResponse,
  type CadCopilotOperation,
  type CadFeaturePart,
  type CadMateType,
  type CadPartKind,
  type SketchProfile2D,
} from './model/siCadSchema';
import { useSiCadStore, type SiCadScriptFormat } from './state/siCadStore';
import {
  useSiCadDerived,
  useSiCadHistoryKeys,
  useSiCadLive,
  useSiCadMetrics,
  useSiCadPersistence,
} from './hooks/useSiCadStudio';
import { getCadWorkerDiagnostics } from './api/cadMetricsClient';
import {
  applyCopilotOperation,
  applyIsoHole,
  buildStudioProjectFromAssembly,
  createMateCommand,
  downloadCadJson,
  mirrorSelected,
  runCopilot,
  runCsgBoolean,
  sketchCutExtrude,
  sketchExtrudeBoss,
  sketchRevolve,
} from './actions/siCadCommands';
import { importMeshFileToSummary } from './geometry/cadGeometryBuilder';
import {
  buildBlenderPython,
  downloadBlenderPython,
  probeBlendFile,
  type BlendFileProbe,
} from './blender/blenderBridge';
import { probeRustWasmKernel } from '../shared/wasmKernelBridge';
import type { SiCadViewportStats } from './viewport/SiCadViewport3D';
import type { PhysicsStepTelemetry } from './viewport/rapierPhysicsAdapter';
import { SiCadRibbon } from './panels/SiCadRibbon';
import { useSiCadExport, type SiCadExportKind } from './hooks/useSiCadExport';
import { SiCadOutliner, makeLinkedVariable } from './panels/SiCadOutliner';
import { SiCadInspector } from './panels/SiCadInspector';
import { SiCadWorkspace } from './panels/SiCadWorkspace';
import { BlendProbeDialog, MateDialog, ShortcutsDialog } from './panels/SiCadModals';
import { Chip, Panel } from './panels/SiCadUi';

export interface SiCadStudioProps {
  activeProject: MechaProject;
  geminiConfig: GeminiConfig;
  incomingHandoff?: { token: number; name: string; parts: CadFeaturePart[] } | null;
  onSyncToStudioProject?: (project: MechaProject, target: 'kinematics' | 'sysml-bdd') => void;
  onNotify: (msg: string) => void;
}

/** Blender-style vertical mode switcher (3D · esquisse · graphe · code). */
const CenterNav: React.FC<{ state: ReturnType<typeof useSiCadStore.getState> }> = ({ state }) => {
  const items: Array<{ id: 'viewport' | 'sketch' | 'graph' | 'script'; icon: string; label: string }> = [
    { id: 'viewport', icon: '⬢', label: 'Vue 3D' },
    { id: 'sketch', icon: '✎', label: 'Esquisse 2D' },
    { id: 'graph', icon: '⌗', label: 'Graphe de contraintes' },
    { id: 'script', icon: '⌨', label: 'Code paramétrique' },
  ];
  return (
    <nav aria-label="Modes d’atelier" className="flex gap-1 sm:flex-col">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => state.setCenterView(item.id)}
          title={item.label}
          aria-label={item.label}
          aria-pressed={state.centerView === item.id}
          className={`flex h-9 flex-1 items-center justify-center rounded-lg border transition sm:h-10 sm:w-11 sm:flex-none cursor-pointer ${
            state.centerView === item.id
              ? 'border-[#00F0FF]/50 bg-[#00F0FF]/12 text-[#00F0FF]'
              : 'border-white/[0.07] bg-black/35 text-slate-500 hover:border-white/20 hover:text-white'
          }`}
        >
          <span aria-hidden="true" className="text-[13px]">
            {item.icon}
          </span>
        </button>
      ))}
    </nav>
  );
};

export const SiCadStudio: React.FC<SiCadStudioProps> = ({
  activeProject,
  geminiConfig,
  incomingHandoff,
  onSyncToStudioProject,
  onNotify,
}) => {
  const state = useSiCadStore();

  /* ── Local UI state (ephemeral, not part of the model) ─────────────────── */
  const [mateOpen, setMateOpen] = useState(false);
  const [mateType, setMateType] = useState<CadMateType>('iso_pivot');
  const [matePartA, setMatePartA] = useState('');
  const [matePartB, setMatePartB] = useState('');
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [csgBusy, setCsgBusy] = useState(false);
  const [copilotBusy, setCopilotBusy] = useState(false);
  const [copilotResult, setCopilotResult] = useState<CadCopilotApiResponse | null>(null);
  const [viewportStats, setViewportStats] = useState<SiCadViewportStats>({
    vertices: 0,
    triangles: 0,
    drawCalls: 0,
  });
  const [physicsTelemetry, setPhysicsTelemetry] = useState<PhysicsStepTelemetry | null>(null);
  const [wasmMode, setWasmMode] = useState('FALLBACK TS');
  const [blendProbe, setBlendProbe] = useState<BlendFileProbe | null>(null);
  const [blendProbeOpen, setBlendProbeOpen] = useState(false);
  const [blendSummary, setBlendSummary] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const handoffTokenRef = useRef(0);

  const ctx = useMemo(() => ({ get: () => useSiCadStore.getState(), notify: onNotify }), [onNotify]);

  /* ── Derived data & side effects ──────────────────────────────────────── */
  const { metrics, diagnostics, collidingPartIds } = useSiCadMetrics(state.parts, state.mates);
  const { selectedPart, visibleTimelineParts } = useSiCadDerived(
    state.parts,
    state.mates,
    state.selectedPartId,
    state.timelineLimit
  );
  const {
    scriptText,
    loading: scriptLoading,
    fetchScript: fetchServerScript,
    exportAs,
  } = useSiCadExport(onNotify);
  const { lastSavedAt } = useSiCadPersistence(
    state.assemblyName,
    state.parts,
    state.mates,
    state.variables
  );

  const live = useSiCadLive({
    roomId: `sicad-${activeProject.id.slice(0, 12)}`,
    onNotify,
    onIncoming: (patch) => {
      useSiCadStore.getState().setMatesSilent(patch.mates);
      useSiCadStore.getState().setPartsSilent(patch.parts);
    },
  });

  useEffect(() => {
    void probeRustWasmKernel().then((status) =>
      setWasmMode(status.mode === 'rust-wasm' ? 'WASM ACTIF' : 'FALLBACK TS')
    );
  }, []);

  /* ── Handoff from IDE Pro 3D ──────────────────────────────────────────── */
  useEffect(() => {
    if (!incomingHandoff || incomingHandoff.token === handoffTokenRef.current) return;
    if (incomingHandoff.parts.length === 0) return;
    handoffTokenRef.current = incomingHandoff.token;
    useSiCadStore
      .getState()
      .insertParts(incomingHandoff.parts, `IDE Pro 3D · ${incomingHandoff.name}`);
    onNotify(
      `IDE Pro 3D → SI-CAD : ${incomingHandoff.parts.length} corps importé(s) depuis « ${incomingHandoff.name} ».`
    );
  }, [incomingHandoff, onNotify]);

  /* ── Shortcuts ────────────────────────────────────────────────────────── */
  const handleUndo = useCallback(() => {
    const label = useSiCadStore.getState().undo();
    if (label) onNotify(`Annulé : ${label}.`);
  }, [onNotify]);

  const handleRedo = useCallback(() => {
    const label = useSiCadStore.getState().redo();
    if (label) onNotify(`Rétabli : ${label}.`);
  }, [onNotify]);

  const handleJsonExport = useCallback(() => {
    downloadCadJson(useSiCadStore.getState());
    onNotify('Projet SI-CAD exporté (.sicad.json).');
  }, [onNotify]);

  useSiCadHistoryKeys({
    onUndo: handleUndo,
    onRedo: handleRedo,
    onExport: handleJsonExport,
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '?' && !e.ctrlKey && !e.metaKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        setShortcutsOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* ── Notify the live channel whenever geometry changes ───────────────── */
  const broadcastRef = useRef(live.broadcast);
  broadcastRef.current = live.broadcast;
  useEffect(() => {
    broadcastRef.current(state.parts, state.mates);
  }, [state.parts, state.mates]);

  /* ── Import (mesh, .sicad.json, .blend probe) ─────────────────────────── */
  const handleImport = async (file?: File) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.blend')) {
      const probe = await probeBlendFile(file);
      setBlendProbe(probe);
      setBlendProbeOpen(true);
      setBlendSummary(
        probe.ok
          ? `.blend v${probe.version} analysé · ${probe.totalBlocks ?? 0} blocs · ${probe.recognizedObjects ?? 0} objets`
          : `.blend illisible : ${probe.error}`
      );
      return;
    }
    try {
      if (lower.endsWith('.json')) {
        const payload = JSON.parse(await file.text()) as {
          name?: string;
          parts?: CadFeaturePart[];
          mates?: unknown[];
          variables?: unknown[];
        };
        if (Array.isArray(payload.parts) && payload.parts.length > 0) {
          useSiCadStore.getState().loadAssembly({
            name: payload.name || file.name.replace(/\.json$/i, ''),
            parts: payload.parts,
            mates: payload.mates as never,
            variables: payload.variables as never,
          });
          onNotify(`Assemblage « ${file.name} » importé (${payload.parts.length} pièces).`);
          return;
        }
      }
      const summary = await importMeshFileToSummary(file);
      useSiCadStore.getState().addImportedMesh(summary);
      onNotify(
        `Maillage ${summary.format.toUpperCase()} importé : ${summary.triangles.toLocaleString('fr-FR')} triangles.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors de l’import CAO.');
    }
  };

  const handleExport = (kind: SiCadExportKind) => void exportAs(kind);

  /* ── CSG / holes / mirror wrappers with busy flags ────────────────────── */
  const withCsgBusy = (fn: () => boolean) => {
    setCsgBusy(true);
    try {
      fn();
    } finally {
      setCsgBusy(false);
    }
  };

  /* ── AI copilot ───────────────────────────────────────────────────────── */
  const runCopilotFlow = async () => {
    const snapshot = useSiCadStore.getState();
    setCopilotBusy(true);
    const result = await runCopilot(
      { get: () => useSiCadStore.getState(), notify: onNotify },
      {
        prompt: snapshot.copilot.prompt,
        assemblyName: snapshot.assemblyName,
        geminiApiKey: geminiConfig.apiKey,
      }
    );
    setCopilotBusy(false);
    if (result.ok && result.response) {
      setCopilotResult(result.response);
      onNotify(
        `Copilote SI-CAD : ${result.response.data.proposedOperations.length} proposition(s) validées (Zod).`
      );
    } else {
      onNotify(result.error || 'Copilote IA indisponible — édition manuelle 100 % active.');
    }
  };

  const handleCopilotImage = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      useSiCadStore.getState().setCopilotImage({
        name: file.name,
        mime: file.type || 'image/png',
        base64,
        previewUrl: dataUrl,
      });
    };
    reader.readAsDataURL(file);
  };

  /* ── Cross-studio sync ────────────────────────────────────────────────── */
  const syncToStudio = (target: 'kinematics' | 'sysml-bdd') => {
    if (!onSyncToStudioProject) return;
    const snapshot = useSiCadStore.getState();
    if (snapshot.parts.filter((p) => !p.suppressed).length === 0) {
      onNotify('Ajoutez au moins une pièce avant de synchroniser.');
      return;
    }
    const project = buildStudioProjectFromAssembly(
      snapshot,
      activeProject,
      metrics?.totalMassKg ?? 0,
      new Map(metrics?.partMetrics.map((m) => [m.id, m.massKg]) ?? [])
    );
    onSyncToStudioProject(project, target);
    onNotify(
      `Assemblage « ${snapshot.assemblyName} » synchronisé vers ${
        target === 'kinematics' ? 'ISO 3952' : 'SysML BDD'
      }.`
    );
  };

  const workerDiag = getCadWorkerDiagnostics();

  /* ── Render ───────────────────────────────────────────────────────────── */
  return (
    <div className="space-y-3 text-slate-100">
      <SiCadRibbon
        state={state}
        busy={{ csg: csgBusy, export: scriptLoading, copilot: copilotBusy }}
        onAssemblyNameChange={state.setAssemblyName}
        onAddPart={(kind: CadPartKind) => {
          const meta = CAD_PART_CATALOG.find((c) => c.kind === kind);
          state.addPart(kind, `Ajout ${meta?.short ?? kind}`);
        }}
        onOpenMate={() => {
          setMatePartA(state.parts[0]?.id ?? '');
          setMatePartB(state.parts[1]?.id ?? state.parts[0]?.id ?? '');
          setMateOpen(true);
        }}
        onImportClick={() => importInputRef.current?.click()}
        onExport={handleExport}
        onCsgToggle={() => {
          const other = state.parts.find((p) => p.id !== state.selectedPartId);
          if (other && !state.csgToolPartId) state.setCsgToolPartId(other.id);
        }}
        onHoleToggle={() => undefined}
        onMirror={(axis) => mirrorSelected(ctx, axis)}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onReset={() => {
          state.resetAssembly();
          onNotify('Nouvel assemblage SI-CAD vierge créé.');
        }}
        onRunCsg={(op) => withCsgBusy(() => runCsgBoolean(ctx, op))}
        onApplyHole={() => withCsgBusy(() => applyIsoHole(ctx))}
        onFocusCopilot={(prompt) => state.setCopilotPrompt(prompt)}
        copilotAvailable
      />

      <input
        ref={importInputRef}
        type="file"
        accept=".stl,.obj,.glb,.gltf,.json,.blend"
        className="hidden"
        onChange={(e) => {
          void handleImport(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* 3-column industrial workspace */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
        <div className="xl:col-span-3">
          <SiCadOutliner
            state={state}
            collidingPartIds={collidingPartIds}
            runtime={{
              workerNative: diagnostics.nativeWorkerActive,
              workerJobs: diagnostics.jobsCompleted,
              wasmMode,
              triangles: viewportStats.triangles,
              drawCalls: viewportStats.drawCalls,
              lastSavedAt,
            }}
            onSelect={(id) => {
              state.setSelectedPartId(id);
              state.setRightTab('props');
              live.broadcastPresence(id);
            }}
            onAddMate={() => {
              setMatePartA(state.parts[0]?.id ?? '');
              setMatePartB(state.parts[1]?.id ?? state.parts[0]?.id ?? '');
              setMateOpen(true);
            }}
            onLinkVariable={() => {
              if (selectedPart) state.addVariable(makeLinkedVariable(selectedPart));
            }}
            onRequestMateDeletion={(id) => {
              state.deleteMate(id);
              onNotify('Contrainte supprimée.');
            }}
          />
        </div>

        <div className="xl:col-span-6">
          <SiCadWorkspace
            state={state}
            parts={visibleTimelineParts}
            mates={state.mates}
            importedMeshes={state.importedMeshes}
            selectedPartId={state.selectedPartId}
            collidingPartIds={collidingPartIds}
            linkedProject={activeProject}
            metrics={metrics}
            script={{ text: scriptText, loading: scriptLoading, format: state.scriptFormat }}
            onSelectPart={(id) => {
              state.setSelectedPartId(id);
              if (id) state.setRightTab('props');
            }}
            onTransformPart={(id, position, rotationDeg) =>
              state.updatePart(id, (p) => ({ ...p, position, rotationDeg }))
            }
            onTogglePhysics={state.togglePhysics}
            onResetPhysics={state.resetPhysics}
            onPhysicsTelemetry={setPhysicsTelemetry}
            onStatsChange={setViewportStats}
            onExtrudeBoss={(profile: SketchProfile2D, depth: number, bevel: number, name: string) =>
              sketchExtrudeBoss(ctx, profile, depth, bevel, name)
            }
            onCutExtrude={(profile: SketchProfile2D, depth: number) =>
              void sketchCutExtrude(ctx, profile, depth)
            }
            onRevolve={(profile: SketchProfile2D, angle: number, name: string) =>
              sketchRevolve(ctx, profile, angle, name)
            }
            onScriptFormatChange={(format) => state.setScriptFormat(format)}
            onScriptDownload={() => void fetchServerScript(state.scriptFormat, true)}
            centerNav={<CenterNav state={state} />}
          />
        </div>

        <div className="xl:col-span-3">
          <SiCadInspector
            state={state}
            selectedPart={selectedPart}
            metrics={metrics as WorkerCadMetricsOutput | null}
            physicsTelemetry={physicsTelemetry}
            copilot={{
              busy: copilotBusy,
              result: copilotResult,
              onRun: () => void runCopilotFlow(),
              onApply: (op: CadCopilotOperation) => applyCopilotOperation(ctx, op),
              onReject: (opId) =>
                state.setHandledOps({ ...state.handledOps, [opId]: 'rejected' }),
              onImage: handleCopilotImage,
              onClearImage: () => state.setCopilotImage(null),
              onSuggestAudit: () => {
                state.setRightTab('copilot');
                state.setCopilotPrompt('Optimiser la masse et auditer les interférences');
                void runCopilotFlow();
              },
            }}
            blender={{
              configuredCollections: new Set(state.parts.map((p) => p.subAssembly)).size,
              onExportPython: () => {
                const snapshot = useSiCadStore.getState();
                const slug =
                  snapshot.assemblyName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'si_cad';
                downloadBlenderPython(
                  buildBlenderPython(snapshot.assemblyName, snapshot.parts, snapshot.mates),
                  slug
                );
                onNotify('Script Blender bpy (.py) généré.');
              },
              onOpenProbe: () => importInputRef.current?.click(),
              lastProbeSummary: blendSummary,
            }}
          />
        </div>
      </div>

      {/* Footer: live session, cross-studio sync, shortcuts */}
      <Panel className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 font-mono text-[9.5px]">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${live.snapshot?.connected ? 'bg-emerald-400' : 'bg-slate-600'}`} />
          <button
            type="button"
            onClick={live.toggle}
            className="rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1 text-slate-200 transition hover:border-emerald-400/50 cursor-pointer"
          >
            {live.snapshot?.connected
              ? `LIVE · ${live.snapshot.peers.length + 1} ingénieur(s)`
              : 'Activer le Live'}
          </button>
          <Chip tone="cyan">{live.snapshot?.mode ?? 'offline'}</Chip>
          {onSyncToStudioProject && (
            <>
              <button
                type="button"
                onClick={() => syncToStudio('kinematics')}
                className="rounded-lg border border-cyan-400/40 bg-cyan-500/10 px-2.5 py-1 text-cyan-200 transition hover:bg-cyan-500/20 cursor-pointer"
              >
                → ISO 3952
              </button>
              <button
                type="button"
                onClick={() => syncToStudio('sysml-bdd')}
                className="rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-2.5 py-1 text-emerald-200 transition hover:bg-emerald-500/20 cursor-pointer"
              >
                → SysML BDD
              </button>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-slate-500">
          <span className="inline-flex items-center gap-1">
            <Box className="h-3 w-3" /> Maquette paramétrique
          </span>
          <span className="inline-flex items-center gap-1">
            <FileCode2 className="h-3 w-3" /> STEP · CadQuery · bpy
          </span>
          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            className="inline-flex items-center gap-1 rounded-md border border-white/10 px-1.5 py-0.5 transition hover:text-white cursor-pointer"
          >
            <Keyboard className="h-3 w-3" /> ?
          </button>
          <span className="inline-flex items-center gap-1 text-slate-600">
            <Sparkles className="h-3 w-3" /> Développement de RYAD YAZIDI
          </span>
        </div>
      </Panel>

      <MateDialog
        open={mateOpen}
        onClose={() => setMateOpen(false)}
        parts={state.parts}
        type={mateType}
        partA={matePartA}
        partB={matePartB}
        onTypeChange={setMateType}
        onPartAChange={setMatePartA}
        onPartBChange={setMatePartB}
        onSubmit={() => {
          const mate = createMateCommand(ctx, { type: mateType, partA: matePartA, partB: matePartB });
          if (mate) setMateOpen(false);
        }}
      />
      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <BlendProbeDialog
        open={blendProbeOpen}
        probe={blendProbe}
        onClose={() => setBlendProbeOpen(false)}
      />
    </div>
  );
};
