import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, ChevronDown, Circle, Code2, Download, Eye, EyeOff, FileCode2, FolderOpen, Pause, Play, Plus, Save, Square, Trash2, Undo2, Redo2, XCircle } from 'lucide-react';
import { IdeCodeEditor } from '../ide-pro-3d/IdeCodeEditor';
import { SceneDocumentSchema, createEmptyScene, type SceneDocument, type SceneObject, type Transform3 } from './model/SceneSchema';
import { SceneCommandSchema, type SceneCommand, type SceneCommandInput } from './protocols/SceneCommandProtocol';
import { SystemsCore } from './core/SystemsCore';
import { ExecutionGateway, type GatewayExecutionResult } from './core/ExecutionGateway';
import { SceneViewport3D } from './viewport/SceneViewport3D';
import { RapierPhysicsAdapter, type PhysicsAdapterStatus } from './simulation/PhysicsAdapter.ts';
import type { MechaProject } from '../../types/mecha';

const MechanismLab = lazy(() => import('./kinematics/MechanismLab').then((module) => ({ default: module.MechanismLab })));
const MECHANISM_LAB_ENABLED = import.meta.env.VITE_SI_MECHANISM_LAB !== 'false';

const STORAGE_PREFIX = 'si-systems-project-v1:';
const STARTER_CODE = `// SI-Systems single-file TypeScript → isolated browser execution.
// Available scene API: SI.createBox / createSphere / createCylinder / createPlane.
const chassis = SI.createBox('Chassis', 2.4, 0.35, 1.2, '#38bdf8', 0, 0.9, 0);
SI.createCylinder('Axle', 0.14, 2.1, '#fbbf24', 0, 0.45, 0);
SI.createSphere('Sensor', 0.28, '#34d399', 0, 1.45, 0.75);
console.log('Generated assembly', chassis);
`;

type ConsoleEntry = { id: string; level: 'info' | 'success' | 'warning' | 'error'; message: string; time: string };

function starterScene(projectId: string): SceneDocument {
  const scene = createEmptyScene(projectId);
  return SceneDocumentSchema.parse({
    ...scene,
    objects: [
      { id: 'starter-platform', name: 'Platform', type: 'object3d', parentId: null, transform: { position: [0, -0.12, 0], rotation: [0, 0, 0], scale: [4, 0.2, 4] }, components: [{ type: 'mesh', geometry: { kind: 'box', width: 1, height: 1, depth: 1 }, material: { color: '#22313d', roughness: 0.82, metalness: 0.1, wireframe: false } }, { type: 'physicsBody', bodyType: 'fixed', massKg: 1, friction: 0.72, restitution: 0.04 }], visible: true, enabled: true, metadata: { starter: true } },
      { id: 'starter-cube', name: 'Starter Cube', type: 'object3d', parentId: null, transform: { position: [0, 0.55, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, components: [{ type: 'mesh', geometry: { kind: 'box', width: 1, height: 1, depth: 1 }, material: { color: '#19c5c0', roughness: 0.35, metalness: 0.22, wireframe: false } }, { type: 'physicsBody', bodyType: 'dynamic', massKg: 2, friction: 0.62, restitution: 0.12 }], visible: true, enabled: true, metadata: { starter: true } },
    ],
  });
}

function loadInitialProject(): { scene: SceneDocument; code: string } {
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(`${STORAGE_PREFIX}default`);
      if (raw) {
        const data = JSON.parse(raw) as { scene?: unknown; code?: unknown };
        const scene = SceneDocumentSchema.parse(data.scene);
        return { scene, code: typeof data.code === 'string' ? data.code : STARTER_CODE };
      }
    } catch { /* Recover with a clean starter project if saved data is invalid. */ }
  }
  return { scene: starterScene('si-systems-default'), code: STARTER_CODE };
}

interface SiSystemsWorkbenchProps {
  onNotify: (message: string) => void;
  activeProject: MechaProject;
  onOpenCad?: () => void;
  onOpenKinematics?: () => void;
}

export const SiSystemsWorkbench: React.FC<SiSystemsWorkbenchProps> = ({ onNotify, activeProject, onOpenCad, onOpenKinematics }) => {
  const initial = useMemo(loadInitialProject, []);
  const coreRef = useRef(new SystemsCore(initial.scene));
  const gatewayRef = useRef(new ExecutionGateway(coreRef.current));
  const physicsRef = useRef(new RapierPhysicsAdapter());
  const latestPhysicsTransforms = useRef<Record<string, Transform3>>({});
  const [scene, setScene] = useState<SceneDocument>(initial.scene);
  const [source, setSource] = useState(initial.code);
  const [language, setLanguage] = useState<'typescript' | 'javascript'>('typescript');
  const [selectedId, setSelectedId] = useState<string | null>('starter-cube');
  const [activeFile, setActiveFile] = useState<'main.ts' | 'scene.json'>('main.ts');
  const [lowerPanel, setLowerPanel] = useState<'code' | 'mechanism'>('code');
  const [isRunning, setIsRunning] = useState(false);
  const [activeExecutionId, setActiveExecutionId] = useState<string | null>(null);
  const [runtimeBusy, setRuntimeBusy] = useState(false);
  const [physicsStatus, setPhysicsStatus] = useState<PhysicsAdapterStatus>('disabled');
  const [physicsDetail, setPhysicsDetail] = useState('Rapier initializes on demand.');
  const [simulationTime, setSimulationTime] = useState(0);
  const [simulationTransforms, setSimulationTransforms] = useState<Record<string, Transform3>>({});
  const [logs, setLogs] = useState<ConsoleEntry[]>([
    { id: 'welcome', level: 'success', message: 'SI-Systems ready · scene model v2 · Three.js WebGL active', time: clock() },
  ]);
  const [metrics, setMetrics] = useState({ objects: 0, triangles: 0, drawCalls: 0 });
  const [runtimePanel, setRuntimePanel] = useState<'console' | 'problems' | 'runtimes'>('console');
  const [runtimeStatus, setRuntimeStatus] = useState(coreRef.current.runtimes.list());
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<Transform3 | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const selected = scene.objects.find((object) => object.id === selectedId) ?? null;
  const physicsLock = physicsStatus === 'initializing' || physicsStatus === 'running' || physicsStatus === 'paused';
  const selectedPhysics = selected?.components.find((component) => component.type === 'physicsBody');

  const appendLog = useCallback((level: ConsoleEntry['level'], message: string) => {
    setLogs((previous) => [...previous.slice(-199), { id: crypto.randomUUID(), level, message: message.slice(0, 2_000), time: clock() }]);
  }, []);

  useEffect(() => () => physicsRef.current.stop(), []);

  useEffect(() => {
    try {
      const payload = JSON.stringify({ scene, code: source });
      if (payload.length < 2_000_000) localStorage.setItem(`${STORAGE_PREFIX}default`, payload);
    } catch { /* Quota/private-mode errors do not block editing. */ }
  }, [scene, source]);

  useEffect(() => {
    setDraft(selected ? structuredClone(selected.transform) : null);
  }, [selectedId, selected?.transform]);

  const nextCommand = useCallback((command: SceneCommandInput, executionId: string = crypto.randomUUID()): SceneCommand => {
    const current = coreRef.current.scene.getSnapshot();
    return SceneCommandSchema.parse({ ...command, protocolVersion: 1, projectId: current.projectId, sceneId: current.id, executionId, operationId: `${executionId}:${crypto.randomUUID()}` }) as SceneCommand;
  }, []);

  const apply = useCallback((command: SceneCommand, message: string) => {
    if (physicsLock) { appendLog('warning', 'Stop the physics simulation before editing the scene.'); return false; }
    try {
      const next = coreRef.current.scene.applyBatch([command]);
      setScene(next);
      appendLog('success', message);
      return true;
    } catch (error) {
      appendLog('error', error instanceof Error ? error.message : 'Scene command rejected.');
      return false;
    }
  }, [appendLog, physicsLock]);

  const addPrimitive = useCallback((kind: 'box' | 'sphere' | 'cylinder') => {
    const id = crypto.randomUUID();
    const defaults = kind === 'box'
      ? { name: 'Box', geometry: { kind: 'box' as const, width: 1, height: 1, depth: 1 } }
      : kind === 'sphere'
        ? { name: 'Sphere', geometry: { kind: 'sphere' as const, radius: 0.5, widthSegments: 24, heightSegments: 16 } }
        : { name: 'Cylinder', geometry: { kind: 'cylinder' as const, radiusTop: 0.5, radiusBottom: 0.5, height: 1, radialSegments: 24 } };
    const command = nextCommand({ type: 'CREATE_OBJECT', object: { id, name: defaults.name, type: 'object3d', parentId: null, transform: { position: [0, 0.5, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, components: [{ type: 'mesh', geometry: defaults.geometry, material: { color: '#38bdf8', roughness: 0.48, metalness: 0.05, wireframe: false } }], visible: true, enabled: true, metadata: {} } });
    if (apply(command, `Created ${defaults.name}.`)) setSelectedId(id);
  }, [apply, nextCommand]);

  const addRigidClass = useCallback(() => {
    const id = crypto.randomUUID();
    const count = scene.objects.filter((object) => object.type === 'group').length + 1;
    const command = nextCommand({ type: 'CREATE_OBJECT', object: { id, name: `Classe ${count}`, type: 'group', parentId: null, transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, components: [], visible: true, enabled: true, metadata: { kinematicClass: true } } });
    if (apply(command, `Created rigid equivalence class ${count}.`)) setSelectedId(id);
  }, [apply, nextCommand, scene.objects]);

  const run = useCallback(async () => {
    if (physicsLock) { appendLog('warning', 'Stop physics before executing scene-changing scripts.'); return; }
    const executionId = crypto.randomUUID();
    const current = coreRef.current.scene.getSnapshot();
    setActiveExecutionId(executionId);
    setIsRunning(true);
    setRuntimeBusy(true);
    setRuntimeStatus(coreRef.current.runtimes.list());
    appendLog('info', `Starting ${language} · ${executionId.slice(0, 8)}…`);
    try {
      const result: GatewayExecutionResult = await gatewayRef.current.execute({
        protocolVersion: 1,
        executionId,
        projectId: current.projectId,
        sceneId: current.id,
        languageId: language,
        source,
        timeoutMs: 3_000,
      });
      if (result.status === 'completed') {
        setScene(result.scene);
        appendLog('success', `${language} executed in ${result.elapsedMs} ms · ${result.appliedCommandCount} scene operation(s).`);
        onNotify(`${language} exécuté · ${result.appliedCommandCount} opération(s) de scène.`);
      } else {
        appendLog(result.status === 'timeout' ? 'warning' : 'error', `${result.status.toUpperCase()}: ${result.diagnostics.join(' · ') || 'Execution did not complete.'}`);
      }
      for (const line of result.logs) appendLog('info', line);
      if (result.status !== 'completed') setRuntimePanel('problems');
    } catch (error) {
      appendLog('error', error instanceof Error ? error.message : 'Execution gateway failed.');
      setRuntimePanel('problems');
    } finally {
      setIsRunning(false);
      setActiveExecutionId(null);
      setRuntimeBusy(false);
      setRuntimeStatus(coreRef.current.runtimes.list());
    }
  }, [appendLog, language, onNotify, physicsLock, source]);

  const undo = useCallback(() => {
    const previous = coreRef.current.scene.undo();
    if (previous) { setScene(previous); if (selectedId && !previous.objects.some((item) => item.id === selectedId)) setSelectedId(null); appendLog('info', 'Undo scene operation.'); }
  }, [appendLog, selectedId]);
  const redo = useCallback(() => {
    const next = coreRef.current.scene.redo();
    if (next) { setScene(next); appendLog('info', 'Redo scene operation.'); }
  }, [appendLog]);

  const commitTransform = useCallback(() => {
    if (!selected || !draft) return;
    const command = nextCommand({ type: 'SET_TRANSFORM', targetObjectId: selected.id, transform: draft });
    apply(command, `Updated ${selected.name} transform.`);
  }, [apply, draft, nextCommand, selected]);

  const updateMaterial = useCallback((material: { color: string; roughness: number; metalness: number; wireframe: boolean }) => {
    if (!selected) return;
    const command = nextCommand({ type: 'SET_MATERIAL', targetObjectId: selected.id, material });
    apply(command, `Updated ${selected.name} material.`);
  }, [apply, nextCommand, selected]);

  const updatePhysicsBody = useCallback((component: Extract<SceneObject['components'][number], { type: 'physicsBody' }>) => {
    if (!selected) return;
    const componentIndex = selected.components.findIndex((item) => item.type === 'physicsBody');
    if (componentIndex < 0) return;
    apply(nextCommand({ type: 'SET_PHYSICS_BODY', targetObjectId: selected.id, componentIndex, component }), `Updated ${selected.name} physics settings.`);
  }, [apply, nextCommand, selected]);

  const addPhysicsBody = useCallback(() => {
    if (!selected) return;
    apply(nextCommand({ type: 'ADD_COMPONENT', targetObjectId: selected.id, component: { type: 'physicsBody', bodyType: 'dynamic', massKg: 1, friction: 0.6, restitution: 0.05 } }), `Added dynamic physics body to ${selected.name}.`);
  }, [apply, nextCommand, selected]);

  const removePhysicsBody = useCallback(() => {
    if (!selected) return;
    const componentIndex = selected.components.findIndex((item) => item.type === 'physicsBody');
    if (componentIndex >= 0) apply(nextCommand({ type: 'REMOVE_COMPONENT', targetObjectId: selected.id, componentIndex }), `Removed physics body from ${selected.name}.`);
  }, [apply, nextCommand, selected]);

  const startPhysics = useCallback(() => {
    if (physicsStatus === 'running' || physicsStatus === 'paused' || physicsStatus === 'initializing') return;
    latestPhysicsTransforms.current = {};
    setSimulationTransforms({});
    setSimulationTime(0);
    physicsRef.current.start(coreRef.current.scene.getSnapshot(), {
      onState: (status, detail) => {
        setPhysicsStatus(status);
        if (detail) setPhysicsDetail(detail);
        const runtimeStatus = status === 'initializing' ? 'initializing' : status === 'running' ? 'running' : status === 'paused' ? 'paused' : status === 'failed' ? 'failed' : 'ready';
        coreRef.current.runtimes.update('rapier-physics', { status: runtimeStatus, detail: detail ?? 'Rapier fixed-timestep worker.', lastHealthCheck: Date.now() });
        setRuntimeStatus(coreRef.current.runtimes.list());
        if (status === 'running') appendLog('success', detail || 'Rapier 3D fixed-timestep simulation started.');
        if (status === 'failed') { appendLog('error', detail || 'Rapier physics initialization failed.'); setRuntimePanel('problems'); }
      },
      onStep: ({ simTimeSec, transforms }) => {
        setSimulationTime(simTimeSec);
        latestPhysicsTransforms.current = { ...latestPhysicsTransforms.current, ...transforms };
        setSimulationTransforms({ ...latestPhysicsTransforms.current });
      },
    });
  }, [appendLog, physicsStatus]);

  const togglePhysicsPause = useCallback(() => {
    if (physicsStatus !== 'running' && physicsStatus !== 'paused') return;
    physicsRef.current.pause(physicsStatus === 'running');
  }, [physicsStatus]);

  const stopPhysics = useCallback(() => {
    const finalTransforms = latestPhysicsTransforms.current;
    physicsRef.current.stop();
    const stopExecutionId = `physics-stop-${crypto.randomUUID()}`;
    const operations = Object.entries(finalTransforms).map(([targetObjectId, transform]) => nextCommand({ type: 'SET_TRANSFORM', targetObjectId, transform }, stopExecutionId));
    if (operations.length) {
      try {
        const next = coreRef.current.scene.applyBatch(operations);
        setScene(next);
        appendLog('success', `Physics stopped · committed ${operations.length} final transform(s) as one undo step.`);
      } catch (error) { appendLog('error', error instanceof Error ? error.message : 'Could not commit simulation state.'); }
    }
    latestPhysicsTransforms.current = {};
    setSimulationTransforms({});
    const nextStatus: PhysicsAdapterStatus = physicsStatus === 'failed' ? 'failed' : physicsStatus === 'running' || physicsStatus === 'paused' ? 'ready' : 'disabled';
    setPhysicsStatus(nextStatus);
    const runtime = coreRef.current.runtimes.get('rapier-physics');
    if (runtime) coreRef.current.runtimes.update('rapier-physics', { status: nextStatus === 'ready' ? 'ready' : nextStatus === 'failed' ? 'failed' : 'disabled' });
    setRuntimeStatus(coreRef.current.runtimes.list());
  }, [appendLog, nextCommand, physicsStatus]);

  const saveProject = useCallback(() => {
    try {
      localStorage.setItem(`${STORAGE_PREFIX}default`, JSON.stringify({ scene, code: source }));
      appendLog('success', 'Project saved to this browser.');
    } catch (error) { appendLog('error', error instanceof Error ? error.message : 'Save failed.'); }
  }, [appendLog, scene, source]);

  const exportScene = useCallback(() => {
    const contents = JSON.stringify({ format: 'SI-STUDIO Lab Project', schemaVersion: scene.schemaVersion, scene, source, language }, null, 2);
    const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${scene.name.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase()}.silab.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    appendLog('success', 'Exported versioned SI-Systems scene JSON.');
  }, [appendLog, language, scene, source]);

  const importScene = useCallback(async (file?: File) => {
    if (!file || physicsLock) return;
    if (file.size > 5_000_000) { appendLog('error', 'Import refused: project JSON is over 5 MB.'); return; }
    try {
      const parsed = JSON.parse(await file.text()) as { scene?: unknown; source?: unknown; language?: unknown };
      const imported = SceneDocumentSchema.parse(parsed.scene ?? parsed);
      const restored = coreRef.current.scene.replaceScene(imported);
      setScene(restored);
      if (typeof parsed.source === 'string') setSource(parsed.source.slice(0, 256_000));
      if (parsed.language === 'javascript' || parsed.language === 'typescript') setLanguage(parsed.language);
      setSelectedId(null);
      appendLog('success', `Imported scene ${restored.name} · ${restored.objects.length} objects.`);
    } catch (error) { appendLog('error', `Import rejected: ${error instanceof Error ? error.message : 'invalid project document'}`); }
  }, [appendLog, physicsLock]);

  const startFresh = useCallback(() => {
    if (physicsLock) return;
    const projectId = crypto.randomUUID();
    const fresh = createEmptyScene(projectId);
    const restored = coreRef.current.scene.replaceScene(fresh);
    setScene(restored);
    setSelectedId(null);
    setSource(STARTER_CODE);
    appendLog('info', 'New empty scene created.');
  }, [appendLog, physicsLock]);

  const deleteSelected = useCallback(() => {
    if (!selected) return;
    const command = nextCommand({ type: 'DELETE_OBJECT', targetObjectId: selected.id });
    if (apply(command, `Deleted ${selected.name}.`)) setSelectedId(null);
  }, [apply, nextCommand, selected]);

  const updateMechanism = useCallback((mechanism: SceneDocument['mechanism']) => {
    apply(nextCommand({ type: 'SET_MECHANISM', mechanism }), 'Updated kinematic mechanism model.');
  }, [apply, nextCommand]);
  const traceTargets = useMemo(() => [
    ...activeProject.requirements.map((item) => ({ id: item.id, label: item.title, kind: 'requirement' as const })),
    ...activeProject.bddBlocks.map((item) => ({ id: item.id, label: item.name, kind: 'block' as const })),
  ], [activeProject.bddBlocks, activeProject.requirements]);
  const visibleObjects = useMemo(() => flattenSceneObjects(scene.objects, search), [scene.objects, search]);
  const mesh = selected?.components.find((component) => component.type === 'mesh');
  const physicsBody = selected?.components.find((component) => component.type === 'physicsBody');
  const languages = coreRef.current.languages.list();

  return (
    <section className="overflow-hidden rounded-2xl border border-cyan-300/15 bg-[#04070d] text-slate-100 shadow-[0_28px_80px_-45px_rgba(0,240,255,.35)]" aria-label="SI-Systems programming workbench">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#080d15] px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-cyan-300/25 bg-cyan-300/10 text-cyan-200"><Code2 className="h-4 w-4" /></div>
          <div className="min-w-0"><div className="flex items-center gap-2"><h2 className="text-sm font-bold text-white">SI-Systems</h2><span className="rounded border border-cyan-300/20 px-1.5 py-0.5 font-mono text-[8px] text-cyan-100">HYBRID IDE · v2</span></div><p className="truncate font-mono text-[9px] text-slate-500">{scene.name} · {scene.unit} · autosave local</p></div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={startFresh} disabled={physicsLock} className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-2 py-1.5 font-mono text-[9px] text-slate-300 hover:border-cyan-300/30 hover:text-white disabled:opacity-30"><Plus className="h-3.5 w-3.5" /> New</button>
          <button type="button" onClick={saveProject} disabled={physicsLock} className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-2 py-1.5 font-mono text-[9px] text-slate-300 hover:border-cyan-300/30 hover:text-white disabled:opacity-30"><Save className="h-3.5 w-3.5" /> Save</button>
          <button type="button" onClick={() => fileRef.current?.click()} disabled={physicsLock} className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-2 py-1.5 font-mono text-[9px] text-slate-300 hover:border-cyan-300/30 hover:text-white disabled:opacity-30"><FolderOpen className="h-3.5 w-3.5" /> Open</button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(event) => { void importScene(event.target.files?.[0]); event.currentTarget.value = ''; }} />
          <button type="button" onClick={exportScene} disabled={physicsLock} className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-2 py-1.5 font-mono text-[9px] text-slate-300 hover:border-cyan-300/30 hover:text-white disabled:opacity-30"><Download className="h-3.5 w-3.5" /> Export</button>
          {physicsStatus === 'running' || physicsStatus === 'paused' || physicsStatus === 'initializing' ? <><span className="rounded border border-amber-300/20 px-2 py-1 font-mono text-[8px] text-amber-200">{simulationTime.toFixed(2)} s · 60 Hz</span><button type="button" onClick={togglePhysicsPause} disabled={physicsStatus === 'initializing'} className="inline-flex items-center gap-1 rounded border border-amber-300/20 px-2 py-1.5 font-mono text-[9px] text-amber-100 disabled:opacity-40">{physicsStatus === 'paused' ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}{physicsStatus === 'paused' ? 'Resume' : physicsStatus === 'initializing' ? 'Loading…' : 'Pause'}</button><button type="button" onClick={stopPhysics} className="inline-flex items-center gap-1 rounded border border-rose-300/20 px-2 py-1.5 font-mono text-[9px] text-rose-200"><Square className="h-3 w-3" /> Stop</button></> : <button type="button" onClick={startPhysics} className="inline-flex items-center gap-1 rounded border border-violet-300/25 bg-violet-300/10 px-2.5 py-1.5 font-mono text-[9px] text-violet-100 hover:bg-violet-300/20"><Play className="h-3 w-3" /> Simulate</button>}
          <span className="mx-1 hidden h-5 w-px bg-white/10 md:block" />
          <button type="button" onClick={undo} disabled={!coreRef.current.scene.canUndo || physicsLock} title="Undo" className="rounded border border-white/10 bg-white/[0.03] p-1.5 text-slate-400 hover:border-cyan-300/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"><Undo2 className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={redo} disabled={!coreRef.current.scene.canRedo || physicsLock} title="Redo" className="rounded border border-white/10 bg-white/[0.03] p-1.5 text-slate-400 hover:border-cyan-300/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"><Redo2 className="h-3.5 w-3.5" /></button>
          <LanguagePicker language={language} onChange={setLanguage} disabled={physicsLock} />
          {isRunning ? <button type="button" onClick={() => activeExecutionId && gatewayRef.current.cancel(activeExecutionId)} className="inline-flex items-center gap-1.5 rounded-md border border-rose-300/30 bg-rose-300/10 px-3 py-1.5 font-mono text-[10px] font-bold text-rose-100"><XCircle className="h-3.5 w-3.5" /> Stop</button> : <button type="button" onClick={() => void run()} disabled={physicsLock} className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300/30 bg-emerald-300/10 px-3 py-1.5 font-mono text-[10px] font-bold text-emerald-100 hover:bg-emerald-300/20"><Play className="h-3.5 w-3.5" /> Run</button>}
        </div>
      </header>

      <div className="grid min-h-[780px] grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)_280px]">
        <aside className="flex min-h-[260px] flex-col border-b border-white/[0.08] bg-[#070b12] lg:min-h-0 lg:border-b-0 lg:border-r">
          <div className="border-b border-white/[0.07] px-3 py-2"><div className="flex items-center justify-between"><h3 className="font-mono text-[9px] font-bold uppercase tracking-[.16em] text-slate-400">Project</h3><span className="font-mono text-[9px] text-slate-600">1 file</span></div><button type="button" onClick={() => setActiveFile('main.ts')} className={`mt-2 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left font-mono text-[10px] ${activeFile === 'main.ts' ? 'bg-cyan-300/10 text-cyan-100' : 'text-slate-400 hover:bg-white/5'}`}><FileCode2 className="h-3.5 w-3.5" /> main.{language === 'typescript' ? 'ts' : 'js'} <span className="ml-auto text-[8px] text-slate-600">{language.toUpperCase()}</span></button><button type="button" onClick={() => setActiveFile('scene.json')} className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left font-mono text-[10px] ${activeFile === 'scene.json' ? 'bg-cyan-300/10 text-cyan-100' : 'text-slate-500 hover:bg-white/5'}`}><Box className="h-3.5 w-3.5" /> scene.json <span className="ml-auto text-[8px] text-slate-600">v1</span></button></div>
          <div className="flex items-center justify-between border-b border-white/[0.07] px-3 py-2"><h3 className="font-mono text-[9px] font-bold uppercase tracking-[.16em] text-slate-400">Scene hierarchy</h3><span className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[8px] text-slate-500">{scene.objects.length}</span></div>
          <div className="flex items-center gap-1 border-b border-white/[0.04] px-2 py-1.5"><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Filter objects" className="min-w-0 flex-1 bg-transparent px-1 font-mono text-[9px] text-slate-200 outline-none placeholder:text-slate-600" /><button type="button" title="Create rigid equivalence class" onClick={addRigidClass} className="rounded border border-violet-300/20 bg-violet-300/[0.04] px-1.5 py-1 font-mono text-[8px] text-violet-200 hover:border-violet-200/50">+ Class</button><button type="button" title="Add a box" onClick={() => addPrimitive('box')} className="rounded border border-white/10 bg-white/[0.03] p-1.5 text-slate-400 hover:border-cyan-300/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"><Plus className="h-3 w-3" /></button></div>
          <div className="min-h-24 flex-1 overflow-auto p-1.5">
            {visibleObjects.length === 0 && <p className="px-2 py-5 text-center font-mono text-[9px] text-slate-600">No objects in scene</p>}
            {visibleObjects.map(({ object, depth }) => <HierarchyRow key={object.id} object={object} depth={depth} selected={object.id === selectedId} onSelect={() => setSelectedId(object.id)} onVisibility={() => apply(nextCommand({ type: 'SET_VISIBILITY', targetObjectId: object.id, visible: !object.visible }), `${object.visible ? 'Hid' : 'Shown'} ${object.name}.`)} />)}
          </div>
          <div className="grid grid-cols-3 gap-1 border-t border-white/[0.07] p-2">{(['box', 'sphere', 'cylinder'] as const).map((kind) => <button key={kind} type="button" onClick={() => addPrimitive(kind)} className="rounded border border-white/[0.08] bg-white/[0.025] px-1 py-1.5 font-mono text-[8px] text-slate-400 hover:border-cyan-300/25 hover:text-cyan-100"><Plus className="mx-auto mb-0.5 h-3 w-3" />{kind}</button>)}</div>
        </aside>

        <main className="min-w-0 bg-[#05080e]">
          <div className="flex items-center justify-between border-b border-white/[0.07] bg-[#080c13] px-3 py-1.5"><div className="flex gap-1"><span className="rounded bg-white/[0.06] px-2 py-1 font-mono text-[9px] text-slate-300">Scene</span>{MECHANISM_LAB_ENABLED && <button type="button" aria-pressed={lowerPanel === 'mechanism'} onClick={() => setLowerPanel('mechanism')} className={`rounded px-2 py-1 font-mono text-[9px] ${lowerPanel === 'mechanism' ? 'bg-cyan-300/10 text-cyan-100' : 'text-slate-500 hover:text-slate-200'}`}>Mechanism lab · ISO 3952</button>}<button type="button" aria-pressed={lowerPanel === 'code'} onClick={() => setLowerPanel('code')} className={`rounded px-2 py-1 font-mono text-[9px] ${lowerPanel === 'code' ? 'bg-white/[0.06] text-slate-300' : 'text-slate-500 hover:text-slate-200'}`}>Code</button></div><div className="font-mono text-[8px] text-slate-500">{metrics.objects} objects · {metrics.triangles} tris · {metrics.drawCalls} calls</div></div>
          <div className="h-[360px] min-h-[300px] border-b border-white/[0.08]"><SceneViewport3D sceneDocument={scene} selectedId={selectedId} simulationTransforms={simulationTransforms} onSelect={setSelectedId} onMetrics={setMetrics} /></div>
          {lowerPanel === 'code' ? <>
            <div className="flex items-center justify-between border-b border-white/[0.06] bg-[#080c13] px-3 py-1.5"><div className="flex min-w-0 items-center gap-2"><FileCode2 className="h-3.5 w-3.5 text-cyan-200" /><span className="font-mono text-[10px] text-slate-200">{activeFile === 'main.ts' ? `main.${language === 'typescript' ? 'ts' : 'js'}` : 'scene.json'}</span><span className="rounded bg-cyan-300/10 px-1.5 py-0.5 font-mono text-[8px] text-cyan-100">{activeFile === 'main.ts' ? language.toUpperCase() : `JSON · v${scene.schemaVersion}`}</span></div><div className="flex items-center gap-2"><span className="hidden font-mono text-[8px] text-slate-600 md:inline">Ctrl+Enter · run</span><button type="button" onClick={() => void run()} disabled={isRunning || physicsLock || activeFile !== 'main.ts'} className="inline-flex items-center gap-1 rounded border border-emerald-300/20 px-2 py-1 font-mono text-[8px] text-emerald-200 disabled:opacity-40"><Play className="h-3 w-3" /> Run</button></div></div>
            <div className="h-[320px] min-h-[270px]" onKeyDown={(event) => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); void run(); } }}>
              {activeFile === 'main.ts' ? <IdeCodeEditor filename={`main.${language === 'typescript' ? 'ts' : 'js'}`} language="typescript" startInMonaco value={source} onChange={setSource} onRunShortcut={() => void run()} /> : <pre className="h-full overflow-auto bg-[#030508] p-3 font-mono text-[10px] leading-relaxed text-slate-300">{JSON.stringify(scene, null, 2)}</pre>}
            </div>
          </> : <Suspense fallback={<div className="grid h-[320px] place-items-center font-mono text-[9px] text-cyan-200" role="status">Chargement du laboratoire de mécanismes…</div>}><MechanismLab scene={scene} onChange={updateMechanism} traceTargets={traceTargets} onOpenCad={onOpenCad} onOpenKinematics={onOpenKinematics} /></Suspense>}
        </main>

        <aside className="flex min-h-[420px] flex-col border-t border-white/[0.08] bg-[#070b12] lg:min-h-0 lg:border-l lg:border-t-0">
          <div className="flex items-center justify-between border-b border-white/[0.07] px-3 py-2"><h3 className="font-mono text-[9px] font-bold uppercase tracking-[.16em] text-slate-400">Inspector</h3>{selected && <button type="button" onClick={deleteSelected} title="Delete object" className="rounded border border-rose-300/20 p-1.5 text-rose-300 hover:bg-rose-300/10"><Trash2 className="h-3.5 w-3.5" /></button>}</div>
          {!selected || !draft ? <div className="flex flex-1 flex-col items-center justify-center p-6 text-center"><Circle className="mb-2 h-5 w-5 text-slate-700" /><p className="text-xs text-slate-500">Select an object in the scene or hierarchy.</p><p className="mt-1 text-[9px] text-slate-600">Transforms and material parameters will appear here.</p></div> : <div className="space-y-4 overflow-auto p-3">
            <label className="block"><span className="font-mono text-[8px] uppercase tracking-widest text-slate-500">Name</span><input key={selected.id} defaultValue={selected.name} onBlur={(event) => { const name = event.currentTarget.value.trim(); if (name && name !== selected.name) apply(nextCommand({ type: 'RENAME_OBJECT', targetObjectId: selected.id, name }), 'Renamed scene object.'); }} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} className="mt-1 w-full rounded border border-white/10 bg-black/30 px-2 py-1.5 text-xs text-white outline-none focus:border-cyan-300/40" /></label>
            <div><div className="mb-2 flex items-center justify-between"><span className="font-mono text-[8px] uppercase tracking-widest text-cyan-200">Transform</span><span className="font-mono text-[8px] text-slate-600">{scene.unit}</span></div>{(['position', 'rotation', 'scale'] as const).map((axis) => <VectorEditor key={axis} label={axis} values={draft[axis]} onChange={(values) => setDraft((previous) => previous ? { ...previous, [axis]: values } : previous)} onCommit={commitTransform} />)}</div>
            {selected.type !== 'group' && <label className="block border-t border-white/[0.07] pt-3"><span className="font-mono text-[8px] uppercase tracking-widest text-violet-200">Rigid equivalence class</span><select value={selected.parentId ?? ''} onChange={(event) => apply(nextCommand({ type: 'SET_PARENT', targetObjectId: selected.id, parentId: event.target.value || null }), 'Updated rigid equivalence class.')} className="mt-1 w-full rounded border border-white/10 bg-[#090e16] px-2 py-1.5 text-[9px] text-slate-200"><option value="">Independent body</option>{scene.objects.filter((object) => object.type === 'group' && object.id !== selected.id).map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select><p className="mt-1 text-[7px] text-slate-600">Parts parented to the same group form one rigid kinematic class.</p></label>}
            {mesh && <div className="border-t border-white/[0.07] pt-3"><span className="font-mono text-[8px] uppercase tracking-widest text-cyan-200">Mesh material</span><label className="mt-2 flex items-center justify-between rounded border border-white/[0.07] bg-black/20 px-2 py-1.5"><span className="font-mono text-[9px] text-slate-400">Base color</span><input type="color" value={mesh.material.color} disabled={physicsLock} onChange={(event) => updateMaterial({ ...mesh.material, color: event.currentTarget.value })} className="h-6 w-10 cursor-pointer border-0 bg-transparent" /></label><RangeControl label="Roughness" value={mesh.material.roughness} disabled={physicsLock} onChange={(value) => updateMaterial({ ...mesh.material, roughness: value })} /><RangeControl label="Metalness" value={mesh.material.metalness} disabled={physicsLock} onChange={(value) => updateMaterial({ ...mesh.material, metalness: value })} /><label className="mt-2 flex items-center gap-2 font-mono text-[9px] text-slate-400"><input type="checkbox" checked={mesh.material.wireframe} disabled={physicsLock} onChange={(event) => updateMaterial({ ...mesh.material, wireframe: event.currentTarget.checked })} /> Wireframe</label></div>}
            {physicsBody ? <div className="border-t border-white/[0.07] pt-3"><div className="flex items-center justify-between"><span className="font-mono text-[8px] uppercase tracking-widest text-violet-200">Rapier rigid body</span><button type="button" disabled={physicsLock} onClick={removePhysicsBody} className="font-mono text-[8px] text-rose-300 disabled:opacity-30">Remove</button></div><label className="mt-2 block font-mono text-[8px] text-slate-500">Body type<select disabled={physicsLock} value={physicsBody.bodyType} onChange={(event) => updatePhysicsBody({ ...physicsBody, bodyType: event.target.value as typeof physicsBody.bodyType })} className="mt-1 w-full rounded border border-white/10 bg-[#090e16] px-2 py-1.5 text-[9px] text-slate-200"><option value="dynamic">Dynamic</option><option value="fixed">Fixed</option><option value="kinematicPosition">Kinematic position · stationary</option></select></label><label className="mt-2 block font-mono text-[8px] text-slate-500">Mass · kg<input key={`${selected.id}-mass`} type="number" min="0.01" max="1000000" step="0.1" defaultValue={physicsBody.massKg} disabled={physicsLock} onBlur={(event) => { const value = Number(event.currentTarget.value); if (Number.isFinite(value) && value > 0 && value !== physicsBody.massKg) updatePhysicsBody({ ...physicsBody, massKg: value }); }} className="mt-1 w-full rounded border border-white/10 bg-black/20 px-2 py-1.5 text-[9px] text-slate-200" /></label><RangeControl label="Friction" value={physicsBody.friction} disabled={physicsLock} onChange={(value) => updatePhysicsBody({ ...physicsBody, friction: value })} /><RangeControl label="Restitution" value={physicsBody.restitution} disabled={physicsLock} onChange={(value) => updatePhysicsBody({ ...physicsBody, restitution: value })} /><p className="mt-2 text-[8px] leading-relaxed text-slate-600">Primitive collider approximation · kinematic bodies have no motion driver yet · 1 scene unit = 1 {scene.unit}. Not a validated engineering solver.</p></div> : <button type="button" disabled={physicsLock} onClick={addPhysicsBody} className="w-full rounded border border-violet-300/15 px-2 py-2 text-left font-mono text-[9px] text-violet-200 hover:bg-violet-300/[0.06] disabled:opacity-30"><Plus className="mr-1 inline h-3 w-3" /> Add Rapier physics body</button>}
            <div className="border-t border-white/[0.07] pt-3"><span className="font-mono text-[8px] uppercase tracking-widest text-slate-500">Object</span><div className="mt-2 space-y-1 font-mono text-[9px] text-slate-500"><div>Type <span className="float-right text-slate-300">{selected.type}</span></div><div>Components <span className="float-right text-slate-300">{selected.components.length}</span></div><div>Parent <span className="float-right text-slate-300">{selected.parentId ?? 'Scene'}</span></div></div></div>
          </div>}
          <div className="mt-auto border-t border-white/[0.07] p-3"><div className="mb-2 flex items-center gap-1.5"><span className={`h-1.5 w-1.5 rounded-full ${runtimeBusy ? 'animate-pulse bg-amber-300' : 'bg-emerald-300'}`} /><span className="font-mono text-[9px] text-slate-400">Execution Gateway</span><span className="ml-auto font-mono text-[8px] text-emerald-200">{runtimeBusy ? 'BUSY' : 'READY'}</span></div><p className="text-[9px] leading-relaxed text-slate-600">Code runs in a sandboxed opaque-origin frame with a restrictive CSP and worker cancellation. It can only emit validated scene operations.</p></div>
        </aside>
      </div>

      <footer className="border-t border-white/[0.08] bg-[#070b12]">
        <div className="flex items-center gap-1 border-b border-white/[0.06] px-2 py-1.5">{(['console', 'problems', 'runtimes'] as const).map((tab) => <button key={tab} type="button" onClick={() => setRuntimePanel(tab)} className={`rounded px-2.5 py-1 font-mono text-[9px] capitalize ${runtimePanel === tab ? 'bg-white/[0.08] text-white' : 'text-slate-500 hover:text-slate-200'}`}>{tab}{tab === 'problems' && <span className="ml-1 rounded bg-rose-400/10 px-1 text-rose-200">{logs.filter((entry) => entry.level === 'error').length}</span>}</button>)}<span className="ml-auto font-mono text-[8px] text-slate-600">Browser runtime · {runtimeStatus.filter((item) => item.status === 'ready').length} ready</span></div>
        <div className="h-[150px] overflow-auto p-2.5 font-mono text-[9px]">
          {runtimePanel === 'console' && logs.slice(-100).map((entry) => <div key={entry.id} className="grid grid-cols-[52px_56px_minmax(0,1fr)] gap-2 py-0.5"><span className="text-slate-600">{entry.time}</span><span className={entry.level === 'error' ? 'text-rose-300' : entry.level === 'success' ? 'text-emerald-300' : entry.level === 'warning' ? 'text-amber-300' : 'text-cyan-200'}>{entry.level.toUpperCase()}</span><span className="break-words text-slate-300">{entry.message}</span></div>)}
          {runtimePanel === 'problems' && logs.filter((entry) => entry.level === 'error' || entry.level === 'warning').map((entry) => <div key={entry.id} className="flex gap-2 py-1 text-rose-200"><XCircle className="h-3 w-3 shrink-0" />{entry.message}</div>)}
          {runtimePanel === 'runtimes' && <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-4">{runtimeStatus.map((runtime) => <div key={runtime.id} className="rounded border border-white/[0.07] bg-white/[0.02] p-2"><div className="flex items-center gap-1.5"><span className={`h-1.5 w-1.5 rounded-full ${runtime.status === 'ready' ? 'bg-emerald-300' : runtime.status === 'running' ? 'bg-amber-300' : 'bg-slate-600'}`} /><span className="font-mono text-[9px] text-slate-200">{runtime.displayName}</span><span className="ml-auto font-mono text-[8px] uppercase text-slate-500">{runtime.status}</span></div><p className="mt-1 text-[8px] leading-relaxed text-slate-500">{runtime.detail || runtime.isolation}</p></div>)}</div>}
          {runtimePanel === 'console' && logs.length === 0 && <p className="p-4 text-slate-600">Console is empty.</p>}
        </div>
      </footer>
      <p className="flex flex-wrap items-center justify-between gap-1 border-t border-white/[0.05] bg-[#05080d] px-3 py-1.5 font-mono text-[8px] text-slate-600"><span>SI-Systems · original scene protocol v1 · {languages.length} language entries</span><span>Local persistence · source scripts are user-controlled, not trusted server code</span></p>
    </section>
  );
};

function clock(): string { return new Date().toLocaleTimeString('en-GB', { hour12: false }); }

function flattenSceneObjects(objects: SceneObject[], query: string): Array<{ object: SceneObject; depth: number }> {
  const filter = query.trim().toLowerCase();
  const idSet = new Set(objects.map((object) => object.id));
  const children = new Map<string | null, SceneObject[]>();
  for (const object of objects) {
    const parentId = object.parentId && idSet.has(object.parentId) ? object.parentId : null;
    const siblings = children.get(parentId) ?? [];
    siblings.push(object);
    children.set(parentId, siblings);
  }
  const roots = [...(children.get(null) ?? [])].reverse().map((object) => ({ object, depth: 0 }));
  const flattened: Array<{ object: SceneObject; depth: number }> = [];
  const visited = new Set<string>();
  while (roots.length) {
    const entry = roots.pop()!;
    if (visited.has(entry.object.id)) continue;
    visited.add(entry.object.id);
    if (!filter || entry.object.name.toLowerCase().includes(filter)) flattened.push(entry);
    const descendants = children.get(entry.object.id) ?? [];
    for (let index = descendants.length - 1; index >= 0; index -= 1) roots.push({ object: descendants[index], depth: entry.depth + 1 });
  }
  for (const object of objects) if (!visited.has(object.id) && (!filter || object.name.toLowerCase().includes(filter))) flattened.push({ object, depth: 0 });
  return flattened;
}

const LanguagePicker: React.FC<{ language: 'typescript' | 'javascript'; onChange: (value: 'typescript' | 'javascript') => void; disabled?: boolean }> = ({ language, onChange, disabled = false }) => <label className="relative inline-flex items-center rounded border border-white/10 bg-black/30 pl-2"><span className="mr-1 font-mono text-[8px] text-slate-600">LANG</span><select disabled={disabled} value={language} onChange={(event) => onChange(event.target.value as 'typescript' | 'javascript')} className="appearance-none bg-transparent py-1.5 pl-1 pr-6 font-mono text-[9px] text-cyan-100 outline-none disabled:opacity-50"><option value="typescript">TypeScript</option><option value="javascript">JavaScript</option></select><ChevronDown className="pointer-events-none absolute right-1.5 h-3 w-3 text-slate-500" /></label>;

const HierarchyRow: React.FC<{ object: SceneObject; depth: number; selected: boolean; onSelect: () => void; onVisibility: () => void }> = ({ object, depth, selected, onSelect, onVisibility }) => <div className={`group flex items-center rounded pr-1 ${selected ? 'bg-cyan-300/10 text-cyan-100' : 'text-slate-400 hover:bg-white/[0.04]'}`} style={{ paddingLeft: `${Math.min(depth, 12) * 12 + 4}px` }}><button type="button" onClick={onSelect} className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 text-left font-mono text-[9px]"><Box className="h-3 w-3 shrink-0 text-cyan-300/70" /><span className="truncate">{object.name}</span></button><button type="button" onClick={onVisibility} title={object.visible ? 'Hide object' : 'Show object'} className="rounded p-1 text-slate-600 opacity-0 hover:text-white group-hover:opacity-100">{object.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}</button></div>;

const VectorEditor: React.FC<{ label: string; values: [number, number, number]; onChange: (value: [number, number, number]) => void; onCommit: () => void }> = ({ label, values, onChange, onCommit }) => <div className="mb-2"><span className="mb-1 block font-mono text-[8px] capitalize text-slate-500">{label}</span><div className="grid grid-cols-3 gap-1">{values.map((value, axis) => <label key={axis} className="flex items-center gap-1 rounded border border-white/[0.08] bg-black/25 px-1.5"><span className={`font-mono text-[8px] ${axis === 0 ? 'text-rose-300' : axis === 1 ? 'text-emerald-300' : 'text-blue-300'}`}>{'XYZ'[axis]}</span><input type="number" step="0.1" value={value} onChange={(event) => { const next = [...values] as [number, number, number]; next[axis] = Number(event.currentTarget.value); onChange(next); }} onBlur={onCommit} className="w-full min-w-0 bg-transparent py-1 font-mono text-[9px] text-slate-200 outline-none" /></label>)}</div></div>;

const RangeControl: React.FC<{ label: string; value: number; onChange: (value: number) => void; disabled?: boolean }> = ({ label, value, onChange, disabled = false }) => <label className="mt-2 flex items-center justify-between gap-2"><span className="font-mono text-[8px] text-slate-500">{label}</span><input disabled={disabled} type="range" min="0" max="1" step="0.01" value={value} onChange={(event) => onChange(Number(event.currentTarget.value))} className="w-24 accent-cyan-300 disabled:opacity-40" /><span className="w-7 text-right font-mono text-[8px] text-slate-400">{value.toFixed(2)}</span></label>;
