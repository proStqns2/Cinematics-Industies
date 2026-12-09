import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Box,
  Check,
  CheckCircle2,
  CircleDot,
  Combine,
  Copy,
  Cpu,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  FileSpreadsheet,
  FlipHorizontal2,
  GitBranch,
  ImagePlus,
  Layers,
  Link2,
  Loader2,
  Lock,
  PenTool,
  Plus,
  Radio,
  Redo2,
  RotateCcw,
  Scale,
  Scissors,
  Send,
  Sliders,
  Sparkles,
  Trash2,
  Undo2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import * as THREE from 'three';
import type { GeminiConfig, JointType, MechaProject } from '../../types/mecha';
import type { WorkerCadMetricsOutput } from '../../workers/cadMetrics.worker';
import {
  CAD_MATERIALS,
  CAD_MATE_META,
  CAD_PART_CATALOG,
  CadCopilotApiResponseZod,
  ISO_METRIC_HOLES,
  SI_CAD_STORAGE_KEY,
  createBlankCadAssembly,
  createCadPart,
  solveMatePositionSnap,
  type CadAssemblyMate,
  type CadCopilotApiResponse,
  type CadCopilotOperation,
  type CadFeaturePart,
  type CadImportedMeshSummary,
  type CadMateType,
  type CadParamVariable,
  type CadPartKind,
  type CadRenderMode,
  type CadSectionAxis,
  type SketchProfile2D,
} from './siCadSchema';
import { computeCadMetricsAsync, getCadWorkerDiagnostics } from './cadMetricsClient';
import {
  buildExportGroupFromParts,
  buildSingleCadGeometry,
  buildSketchExtrudeGeometry,
  exportBomToCsv,
  exportGroupToGlb,
  exportGroupToObj,
  exportGroupToStl,
  importMeshFileToSummary,
  triggerFileDownload,
} from './cadGeometryBuilder';
import { evaluateCsgBoolean, type CsgOpKind } from './csgBooleanEngine';
import { SiCadViewport3D, type SiCadViewportStats } from './SiCadViewport3D';
import { SiCadConstraintGraph } from './SiCadConstraintGraph';
import { SiCadSketcher2D } from './SiCadSketcher2D';
import { LatticeLoader } from '../../components/ui/LatticeLoader';
import type { PhysicsStepTelemetry } from './rapierPhysicsAdapter';
import {
  probeRustWasmKernel,
  type WasmKernelStatus,
} from '../shared/wasmKernelBridge';
import {
  PhoenixLiveChannelAdapter,
  type PhoenixLiveSnapshot,
} from '../../live/phoenixLiveAdapter';
import { runWithEffectPipeline } from '../shared/effectPipeline';
import { buildTransientProviderHeaders } from '../../engine/freeLlmGateway';
import { JOINT_CATALOG } from '../../utils/mechanicalCalc';

interface SiCadStudioProps {
  activeProject: MechaProject;
  geminiConfig: GeminiConfig;
  incomingHandoff?: { token: number; name: string; parts: CadFeaturePart[] } | null;
  onSyncToStudioProject?: (project: MechaProject, target: 'kinematics' | 'sysml-bdd') => void;
  onNotify: (msg: string) => void;
}

type CenterView = 'viewport' | 'sketch' | 'graph' | 'script';
type RightTab = 'props' | 'mass' | 'copilot';
type ScriptFormat = 'step_ap214' | 'cadquery_py' | 'build123d_py' | 'openscad';

export const SiCadStudio: React.FC<SiCadStudioProps> = ({
  activeProject,
  geminiConfig,
  incomingHandoff,
  onSyncToStudioProject,
  onNotify,
}) => {
  // Restore persisted assembly or start clean creation-first blank plate
  const initial = useMemo(() => {
    try {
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
      // ignore storage failure
    }
    return createBlankCadAssembly('Nouvel Assemblage SI-CAD');
  }, []);

  const [assemblyName, setAssemblyName] = useState(initial.name);
  const [parts, setParts] = useState<CadFeaturePart[]>(initial.parts);
  const [mates, setMates] = useState<CadAssemblyMate[]>(initial.mates);
  const [variables, setVariables] = useState<CadParamVariable[]>(initial.variables);
  const [importedMeshes, setImportedMeshes] = useState<CadImportedMeshSummary[]>([]);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(initial.parts[0]?.id ?? null);

  // Viewport & engineering view states
  const [centerView, setCenterView] = useState<CenterView>('viewport');
  const [rightTab, setRightTab] = useState<RightTab>('props');
  const [renderMode, setRenderMode] = useState<CadRenderMode>('pbr');
  const [explodeFactor, setExplodeFactor] = useState(0);
  const [sectionAxis, setSectionAxis] = useState<CadSectionAxis>('none');
  const [sectionOffset, setSectionOffset] = useState(0);
  const [physicsRunning, setPhysicsRunning] = useState(false);
  const [physicsResetToken, setPhysicsResetToken] = useState(0);
  const [physicsTelemetry, setPhysicsTelemetry] = useState<PhysicsStepTelemetry | null>(null);
  const [viewportStats, setViewportStats] = useState<SiCadViewportStats>({
    vertices: 0,
    triangles: 0,
    drawCalls: 0,
  });

  // V11 SolidWorks / Fusion 360: Undo/Redo, Timeline Rollback, Real CSG Booleans, ISO Hole Wizard
  const [undoStack, setUndoStack] = useState<Array<{ parts: CadFeaturePart[]; mates: CadAssemblyMate[] }>>([]);
  const [redoStack, setRedoStack] = useState<Array<{ parts: CadFeaturePart[]; mates: CadAssemblyMate[] }>>([]);
  const [timelineLimit, setTimelineLimit] = useState<number | null>(null);
  const [csgPanelOpen, setCsgPanelOpen] = useState(false);
  const [csgToolPartId, setCsgToolPartId] = useState<string>('');
  const [csgKeepOriginals, setCsgKeepOriginals] = useState(false);
  const [csgBusy, setCsgBusy] = useState(false);
  const [holePanelOpen, setHolePanelOpen] = useState(false);
  const [holeIsoCode, setHoleIsoCode] = useState('M8');
  const [holeFit, setHoleFit] = useState<'clearance' | 'tap'>('clearance');
  const [holeAxis, setHoleAxis] = useState<'y' | 'x' | 'z'>('y');
  const lastHandoffTokenRef = useRef<number>(0);

  const pushHistory = useCallback(
    (snapParts: CadFeaturePart[], snapMates: CadAssemblyMate[]) => {
      setUndoStack((prev) => [...prev.slice(-24), { parts: snapParts, mates: snapMates }]);
      setRedoStack([]);
    },
    []
  );

  const visibleTimelineParts = useMemo(() => {
    if (timelineLimit === null || timelineLimit >= parts.length) return parts;
    return parts.slice(0, Math.max(0, timelineLimit));
  }, [parts, timelineLimit]);

  useEffect(() => {
    if (!incomingHandoff || incomingHandoff.token === lastHandoffTokenRef.current) return;
    if (incomingHandoff.parts.length === 0) return;
    lastHandoffTokenRef.current = incomingHandoff.token;
    pushHistory(parts, mates);
    setParts((prev) => [...prev, ...incomingHandoff.parts]);
    setSelectedPartId(incomingHandoff.parts[0].id);
    setTimelineLimit(null);
    onNotify(
      `IDE Pro 3D → SI-CAD : ${incomingHandoff.parts.length} corps importé(s) depuis « ${incomingHandoff.name} ».`
    );
  }, [incomingHandoff, mates, onNotify, parts, pushHistory]);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r.slice(-24), { parts, mates }]);
      setParts(last.parts);
      setMates(last.mates);
      setTimelineLimit(null);
      onNotify('Annulation (Undo) appliquée.');
      return prev.slice(0, -1);
    });
  }, [mates, onNotify, parts]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setUndoStack((u) => [...u.slice(-24), { parts, mates }]);
      setParts(next.parts);
      setMates(next.mates);
      setTimelineLimit(null);
      onNotify('Rétablissement (Redo) appliqué.');
      return prev.slice(0, -1);
    });
  }, [mates, onNotify, parts]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleRedo, handleUndo]);

  // Modals / Popovers
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [newMateOpen, setNewMateOpen] = useState(false);
  const [mateType, setMateType] = useState<CadMateType>('iso_pivot');
  const [matePartA, setMatePartA] = useState<string>('');
  const [matePartB, setMatePartB] = useState<string>('');

  // Script preview (STEP / CadQuery / build123d / OpenSCAD)
  const [scriptFormat, setScriptFormat] = useState<ScriptFormat>('cadquery_py');
  const [scriptText, setScriptText] = useState<string>('');
  const [scriptLoading, setScriptLoading] = useState(false);

  // Comlink Worker metrics & Rust/Wasm bridge status
  const [metrics, setMetrics] = useState<WorkerCadMetricsOutput | null>(null);
  const [wasmStatus, setWasmStatus] = useState<WasmKernelStatus | null>(null);

  // Phoenix Live / BroadcastChannel optional real-time sync
  const liveAdapterRef = useRef<PhoenixLiveChannelAdapter | null>(null);
  const [liveSnap, setLiveSnap] = useState<PhoenixLiveSnapshot | null>(null);

  // Multimodal SI-CAD AI Copilot state
  const [copilotPrompt, setCopilotPrompt] = useState('');
  const [copilotImage, setCopilotImage] = useState<{
    name: string;
    mime: string;
    base64: string;
    previewUrl: string;
  } | null>(null);
  const [copilotBusy, setCopilotBusy] = useState(false);
  const [copilotResult, setCopilotResult] = useState<CadCopilotApiResponse | null>(null);
  const [handledOps, setHandledOps] = useState<Record<string, 'approved' | 'rejected' | 'noted' | 'unsupported'>>({});

  const importInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  // Persist workspace safely
  useEffect(() => {
    try {
      window.localStorage.setItem(
        SI_CAD_STORAGE_KEY,
        JSON.stringify({ name: assemblyName, parts, mates, variables })
      );
    } catch {
      // ignore quota error
    }
  }, [assemblyName, parts, mates, variables]);

  // Probe optional Rust/Wasm kernel once
  useEffect(() => {
    void probeRustWasmKernel().then(setWasmStatus);
  }, []);

  // Recompute mass, CoG, inertia, AABB interferences & Grübler via Comlink Worker
  useEffect(() => {
    let active = true;
    void computeCadMetricsAsync(parts, mates).then((res) => {
      if (active) setMetrics(res);
    });
    return () => {
      active = false;
    };
  }, [parts, mates]);

  // Clean up Live adapter on unmount
  useEffect(() => {
    return () => {
      liveAdapterRef.current?.disconnect();
    };
  }, []);

  const toggleLiveSync = () => {
    if (liveSnap?.connected) {
      liveAdapterRef.current?.disconnect();
      setLiveSnap(null);
      onNotify('Session Live SI-CAD déconnectée.');
      return;
    }
    const adapter = new PhoenixLiveChannelAdapter();
    liveAdapterRef.current = adapter;
    adapter.subscribe(setLiveSnap);
    adapter.onPatch((msg) => {
      if (msg.kind === 'state-patch' && msg.payload && typeof msg.payload === 'object') {
        const p = msg.payload as { parts?: CadFeaturePart[]; mates?: CadAssemblyMate[] };
        if (Array.isArray(p.parts)) {
          setParts(p.parts);
          if (Array.isArray(p.mates)) setMates(p.mates);
          onNotify(`SI-CAD Live ← mise à jour de ${msg.senderName}`);
        }
      }
    });
    adapter.connect({ room: `sicad-${activeProject.id.slice(0, 12)}`, surface: 'si-cad' });
    onNotify('Sync Live SI-CAD activée (repli multi-onglets / Phoenix prêt).');
  };

  const broadcastIfLive = useCallback(
    (nextParts: CadFeaturePart[], nextMates: CadAssemblyMate[]) => {
      if (liveAdapterRef.current?.getSnapshot().connected) {
        liveAdapterRef.current.broadcastStatePatch({ parts: nextParts, mates: nextMates });
      }
    },
    []
  );

  const selectedPart = useMemo(
    () => parts.find((p) => p.id === selectedPartId) ?? null,
    [parts, selectedPartId]
  );

  const collidingPartIds = useMemo(() => {
    const s = new Set<string>();
    for (const hit of metrics?.interferences ?? []) {
      if (hit.severity === 'collision') {
        s.add(hit.partAId);
        s.add(hit.partBId);
      }
    }
    return s;
  }, [metrics]);

  const handleAddPart = (kind: CadPartKind) => {
    const idx = parts.length + 1;
    const meta = CAD_PART_CATALOG.find((c) => c.kind === kind)!;
    const offsetX = parts.length > 0 ? ((parts.length % 4) - 1) * 32 : 0;
    const created = createCadPart(kind, {
      name: `${meta.short} #${idx}`,
      position: [offsetX, Number((meta.defaultDims.height / 2 + 12).toFixed(1)), 0],
    });
    const next = [...parts, created];
    setParts(next);
    setSelectedPartId(created.id);
    setAddMenuOpen(false);
    setRightTab('props');
    broadcastIfLive(next, mates);
    onNotify(`Pièce « ${created.name} » ajoutée à l’arbre de conception.`);
  };

  const updateSelectedPart = (updater: (p: CadFeaturePart) => CadFeaturePart) => {
    if (!selectedPartId) return;
    setParts((prev) => {
      const next = prev.map((p) => (p.id === selectedPartId ? updater(p) : p));
      broadcastIfLive(next, mates);
      return next;
    });
  };

  const handleDuplicatePart = (part: CadFeaturePart) => {
    const copy = createCadPart(part.kind, {
      ...part,
      id: undefined,
      name: `${part.name} (copie)`,
      locked: false,
      position: [part.position[0] + 35, part.position[1], part.position[2]],
      dimensions: { ...part.dimensions },
    });
    const next = [...parts, copy];
    setParts(next);
    setSelectedPartId(copy.id);
    broadcastIfLive(next, mates);
  };

  const handleDeletePart = (id: string) => {
    const nextParts = parts.filter((p) => p.id !== id);
    const nextMates = mates.filter((m) => m.partA !== id && m.partB !== id);
    setParts(nextParts);
    setMates(nextMates);
    if (selectedPartId === id) setSelectedPartId(nextParts[0]?.id ?? null);
    broadcastIfLive(nextParts, nextMates);
  };

  const handleCreateMate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!matePartA || !matePartB || matePartA === matePartB) {
      onNotify('Sélectionnez deux pièces distinctes pour créer une contrainte.');
      return;
    }
    const meta = CAD_MATE_META[mateType];
    const nextMate: CadAssemblyMate = {
      id: `mate-${Date.now().toString(36)}`,
      name: `${meta.label} #${mates.length + 1}`,
      type: mateType,
      partA: matePartA,
      partB: matePartB,
      value: 0,
      dof: meta.dof,
    };
    pushHistory(parts, mates);
    // SolidWorks real snap solver: align Part B geometrically onto Part A!
    const pA = parts.find((p) => p.id === matePartA);
    const pB = parts.find((p) => p.id === matePartB);
    const snappedParts =
      pA && pB && !pB.locked
        ? parts.map((p) =>
            p.id === pB.id
              ? { ...p, position: solveMatePositionSnap(pA, pB, mateType, 0) }
              : p
          )
        : parts;
    const nextMates = [...mates, nextMate];
    setParts(snappedParts);
    setMates(nextMates);
    setNewMateOpen(false);
    broadcastIfLive(snappedParts, nextMates);
    onNotify(`Contrainte « ${nextMate.name} » résolue & alignée 3D (${meta.dof} DDL).`);
  };

  // Real 3D CSG Boolean operation via three-bvh-csg (Union / Subtract / Intersect)
  const handleRunCsgBoolean = (op: CsgOpKind) => {
    const target = parts.find((p) => p.id === selectedPartId);
    const tool = parts.find((p) => p.id === csgToolPartId && p.id !== selectedPartId);
    if (!target || !tool) {
      onNotify('Sélectionnez une pièce cible et une pièce outil distincte.');
      return;
    }
    setCsgBusy(true);
    try {
      const geoA = buildSingleCadGeometry(target);
      const geoB = buildSingleCadGeometry(tool);
      const res = evaluateCsgBoolean(
        geoA,
        target.position,
        target.rotationDeg,
        geoB,
        tool.position,
        tool.rotationDeg,
        op
      );
      geoA.dispose();
      geoB.dispose();
      res.geometry.dispose();

      const labelMap: Record<CsgOpKind, string> = {
        union: 'Union',
        subtract: 'Coupe',
        intersect: 'Inter',
      };
      const originMap: Record<CsgOpKind, CadFeaturePart['featureOrigin']> = {
        union: 'csg_union',
        subtract: 'csg_cut',
        intersect: 'csg_intersect',
      };
      const newPart: CadFeaturePart = {
        ...target,
        id: `csg-${Date.now().toString(36)}`,
        name: `${labelMap[op]}_${target.name.slice(0, 12)}`,
        kind: 'csg_result',
        position: res.centerOffset,
        rotationDeg: [0, 0, 0],
        patternMode: 'none',
        patternCount: 1,
        featureOrigin: originMap[op],
        csgData: {
          op,
          sourceAName: target.name,
          sourceBName: tool.name,
          positions: res.positions,
          triangles: res.triangles,
          volumeMm3: res.volumeMm3,
          surfaceAreaMm2: res.surfaceAreaMm2,
        },
        notes: `CSG ${op.toUpperCase()} (${target.name}, ${tool.name}) · ${res.triangles} tris · ${(res.volumeMm3 / 1000).toFixed(2)} cm³ (${res.durationMs} ms)`,
      };
      pushHistory(parts, mates);
      const nextParts = csgKeepOriginals
        ? [...parts, newPart]
        : parts
            .filter((p) => p.id !== target.id && p.id !== tool.id)
            .concat(newPart);
      setParts(nextParts);
      setSelectedPartId(newPart.id);
      setCsgPanelOpen(false);
      setTimelineLimit(null);
      broadcastIfLive(nextParts, mates);
      onNotify(
        `Booléen CSG ${labelMap[op]} terminé en ${res.durationMs} ms (${res.triangles.toLocaleString()} tris, ${(res.volumeMm3 / 1000).toFixed(2)} cm³).`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Échec de l’opération booléenne CSG.');
    } finally {
      setCsgBusy(false);
    }
  };

  // SolidWorks ISO Hole Wizard — real three-bvh-csg bore subtraction (M3..M24)
  const handleApplyIsoHole = () => {
    const target = parts.find((p) => p.id === selectedPartId);
    if (!target) {
      onNotify('Sélectionnez une pièce cible pour percer un trou ISO.');
      return;
    }
    const spec = ISO_METRIC_HOLES.find((h) => h.code === holeIsoCode) ?? ISO_METRIC_HOLES[4];
    const dia = holeFit === 'clearance' ? spec.clearanceMm : spec.tapDrillMm;
    setCsgBusy(true);
    try {
      const geoA = buildSingleCadGeometry(target);
      const drillLen = Math.max(target.dimensions.width, target.dimensions.height, target.dimensions.depth, 80) * 2.5;
      const drill = new THREE.CylinderGeometry(dia / 2, dia / 2, drillLen, 32);
      const rotB: [number, number, number] =
        holeAxis === 'x' ? [0, 0, 90] : holeAxis === 'z' ? [90, 0, 0] : [0, 0, 0];
      const res = evaluateCsgBoolean(
        geoA,
        target.position,
        target.rotationDeg,
        drill,
        target.position,
        rotB,
        'subtract'
      );
      geoA.dispose();
      drill.dispose();
      res.geometry.dispose();

      const drilled: CadFeaturePart = {
        ...target,
        id: `hole-${Date.now().toString(36)}`,
        name: `${target.name}_${spec.code}`,
        kind: 'csg_result',
        position: res.centerOffset,
        rotationDeg: [0, 0, 0],
        featureOrigin: 'hole_iso',
        csgData: {
          op: 'subtract',
          sourceAName: target.name,
          sourceBName: `Perçage ISO ${spec.code} Ø${dia}mm`,
          positions: res.positions,
          triangles: res.triangles,
          volumeMm3: res.volumeMm3,
          surfaceAreaMm2: res.surfaceAreaMm2,
        },
        notes: `Perçage ISO ${spec.code} (${holeFit === 'clearance' ? 'Passage' : 'Avant-trou taraudé'} Ø${dia} mm, axe ${holeAxis.toUpperCase()})`,
      };
      pushHistory(parts, mates);
      const nextParts = parts.map((p) => (p.id === target.id ? drilled : p));
      setParts(nextParts);
      setSelectedPartId(drilled.id);
      setHolePanelOpen(false);
      broadcastIfLive(nextParts, mates);
      onNotify(`Perçage ISO ${spec.code} (Ø${dia} mm) usiné via CSG en ${res.durationMs} ms.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Échec du perçage ISO.');
    } finally {
      setCsgBusy(false);
    }
  };

  // SolidWorks Mirror (Symétrie par rapport à un plan XY / YZ / XZ)
  const handleMirrorSelected = (axis: 'x' | 'z') => {
    const src = parts.find((p) => p.id === selectedPartId);
    if (!src) {
      onNotify('Sélectionnez une pièce à symétriser.');
      return;
    }
    pushHistory(parts, mates);
    const mirrored: CadFeaturePart = {
      ...src,
      id: `mir-${Date.now().toString(36)}`,
      name: `${src.name}_Sym${axis.toUpperCase()}`,
      position: [
        axis === 'x' ? -src.position[0] : src.position[0],
        src.position[1],
        axis === 'z' ? -src.position[2] : src.position[2],
      ],
      rotationDeg: [
        src.rotationDeg[0],
        axis === 'x' ? -src.rotationDeg[1] : 180 - src.rotationDeg[1],
        src.rotationDeg[2],
      ],
      featureOrigin: 'mirror',
    };
    const next = [...parts, mirrored];
    setParts(next);
    setSelectedPartId(mirrored.id);
    broadcastIfLive(next, mates);
    onNotify(`Symétrie « ${mirrored.name} » créée (plan orthogonal ${axis.toUpperCase()}).`);
  };

  // 2D Sketcher → Boss Extrude / Cut-Extrude (CSG) / Revolve
  const handleSketchExtrudeBoss = (
    profile: SketchProfile2D,
    depthMm: number,
    bevelMm: number,
    name: string
  ) => {
    pushHistory(parts, mates);
    const created = createCadPart('extrude_box', {
      name: name || `Bossage_${parts.length + 1}`,
      position: [0, depthMm / 2, 0],
    });
    const sketched: CadFeaturePart = {
      ...created,
      kind: 'sketch_extrude',
      dimensions: { ...created.dimensions, height: depthMm, chamferMm: bevelMm },
      sketchProfile: profile,
      featureOrigin: 'sketch',
      notes: `Esquisse ${profile.shapeLabel ?? '2D'} (plan ${profile.plane.toUpperCase()}) · Extrusion ${depthMm} mm`,
    };
    const next = [...parts, sketched];
    setParts(next);
    setSelectedPartId(sketched.id);
    setCenterView('viewport');
    setTimelineLimit(null);
    broadcastIfLive(next, mates);
    onNotify(`Bossage 3D « ${sketched.name} » extrudé (${depthMm} mm).`);
  };

  const handleSketchCutExtrude = (profile: SketchProfile2D, depthMm: number) => {
    const target = parts.find((p) => p.id === selectedPartId);
    if (!target) {
      onNotify('Sélectionnez une pièce cible avant d’effectuer un enlèvement de matière.');
      return;
    }
    setCsgBusy(true);
    try {
      const geoA = buildSingleCadGeometry(target);
      const geoCut = buildSketchExtrudeGeometry(profile, Math.max(depthMm, target.dimensions.height * 2.2), 0);
      const res = evaluateCsgBoolean(
        geoA,
        target.position,
        target.rotationDeg,
        geoCut,
        target.position,
        [0, 0, 0],
        'subtract'
      );
      geoA.dispose();
      geoCut.dispose();
      res.geometry.dispose();
      pushHistory(parts, mates);
      const updated: CadFeaturePart = {
        ...target,
        id: `cut-${Date.now().toString(36)}`,
        name: `${target.name}_Cut`,
        kind: 'csg_result',
        position: res.centerOffset,
        rotationDeg: [0, 0, 0],
        featureOrigin: 'csg_cut',
        csgData: {
          op: 'subtract',
          sourceAName: target.name,
          sourceBName: `Esquisse ${profile.plane.toUpperCase()}`,
          positions: res.positions,
          triangles: res.triangles,
          volumeMm3: res.volumeMm3,
          surfaceAreaMm2: res.surfaceAreaMm2,
        },
        notes: `Enlèvement matière esquisse ${profile.plane.toUpperCase()} · ${res.triangles} tris`,
      };
      const next = parts.map((p) => (p.id === target.id ? updated : p));
      setParts(next);
      setSelectedPartId(updated.id);
      setCenterView('viewport');
      broadcastIfLive(next, mates);
      onNotify(`Enlèvement de matière CSG exécuté en ${res.durationMs} ms.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Échec de l’enlèvement de matière CSG.');
    } finally {
      setCsgBusy(false);
    }
  };

  const handleSketchRevolve = (profile: SketchProfile2D, angleDeg: number, name: string) => {
    pushHistory(parts, mates);
    const created = createCadPart('revolve_pulley', {
      name: name || `Revolution_${parts.length + 1}`,
      position: [0, 26, 0],
    });
    const rev: CadFeaturePart = {
      ...created,
      kind: 'sketch_revolve',
      sketchProfile: { ...profile, revolveAngleDeg: angleDeg },
      featureOrigin: 'revolve',
      notes: `Révolution ${angleDeg}° autour de l'axe Y`,
    };
    const next = [...parts, rev];
    setParts(next);
    setSelectedPartId(rev.id);
    setCenterView('viewport');
    setTimelineLimit(null);
    broadcastIfLive(next, mates);
    onNotify(`Révolution « ${rev.name} » (${angleDeg}°) générée.`);
  };

  const handleGizmoTransform = useCallback(
    (id: string, position: [number, number, number], rotationDeg: [number, number, number]) => {
      setParts((prev) => {
        pushHistory(prev, mates);
        const next = prev.map((p) => (p.id === id ? { ...p, position, rotationDeg } : p));
        broadcastIfLive(next, mates);
        return next;
      });
    },
    [broadcastIfLive, mates, pushHistory]
  );

  const handleExportBomCsv = () => {
    const csv = exportBomToCsv(assemblyName, parts);
    const safe = assemblyName.toLowerCase().replace(/[^a-z0-9_-]+/g, '_') || 'si_cad';
    triggerFileDownload(csv, `${safe}_nomenclature_bom.csv`, 'text/csv;charset=utf-8');
    setExportMenuOpen(false);
    onNotify(`Nomenclature BOM CSV exportée (${parts.length} repères).`);
  };

  const handleVariableChange = (varId: string, nextVal: number) => {
    const target = variables.find((v) => v.id === varId);
    setVariables((prev) => prev.map((v) => (v.id === varId ? { ...v, value: nextVal } : v)));
    if (target?.targetPartId && target.targetField) {
      setParts((prev) =>
        prev.map((p) =>
          p.id === target.targetPartId
            ? { ...p, dimensions: { ...p.dimensions, [target.targetField!]: nextVal } }
            : p
        )
      );
    }
  };

  const handleImportMesh = async (file?: File) => {
    if (!file) return;
    try {
      const extension = file.name.split('.').pop()?.toLowerCase();
      if (extension === 'blend') {
        throw new Error('Les fichiers .blend ne sont pas lisibles directement dans le navigateur. Dans Blender, utilisez le module SI-Studio Export (.glb), puis importez le GLB ici. Le fichier reste un vrai maillage 3D, pas une démo.');
      }
      if (file.name.toLowerCase().endsWith('.json')) {
        const txt = await file.text();
        const data = JSON.parse(txt) as { name?: string; parts?: CadFeaturePart[]; mates?: CadAssemblyMate[] };
        if (Array.isArray(data.parts)) {
          setAssemblyName(data.name || file.name.replace(/\.json$/i, ''));
          setParts(data.parts);
          setMates(Array.isArray(data.mates) ? data.mates : []);
          setSelectedPartId(data.parts[0]?.id ?? null);
          onNotify(`Assemblage JSON « ${file.name} » importé (${data.parts.length} pièces).`);
          return;
        }
      }
      const summary = await importMeshFileToSummary(file);
      setImportedMeshes((prev) => [...prev, summary]);
      onNotify(`Maillage ${summary.format.toUpperCase()} importé : ${summary.triangles} triangles.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors de l’import CAO.');
    }
  };

  const fetchServerExport = useCallback(
    async (format: ScriptFormat, download = false) => {
      setScriptLoading(true);
      const payloadParts = parts.map((p) => ({
        ...p,
        densityKgM3: (CAD_MATERIALS[p.materialId] ?? CAD_MATERIALS.alu_6061).densityKgM3,
      }));
      const res = await runWithEffectPipeline(
        async () => {
          const resp = await fetch('/api/v1/si-cad/export-step', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ assemblyName, parts: payloadParts, mates, format }),
          });
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          return (await resp.json()) as {
            ok: boolean;
            filename: string;
            mimeType: string;
            content: string;
          };
        },
        { label: `export-${format}`, timeoutMs: 8000, retries: 1 }
      );
      setScriptLoading(false);

      if (res.ok && res.value?.content) {
        setScriptText(res.value.content);
        if (download) {
          triggerFileDownload(res.value.content, res.value.filename, res.value.mimeType);
          onNotify(`Export ${res.value.filename} téléchargé.`);
        }
      } else {
        // Local offline fallback STEP / CadQuery generator
        const localFallback =
          format === 'cadquery_py'
            ? `# Repli local CadQuery — ${assemblyName}\nimport cadquery as cq\n# ${parts.length} pièce(s) active(s)\n` +
              parts
                .map(
                  (p) =>
                    `# ${p.name} (${p.kind}) pos=${JSON.stringify(p.position)} dims=${JSON.stringify(p.dimensions)}`
                )
                .join('\n')
            : `ISO-10303-21;\n/* Fallback local STEP AP214 — ${assemblyName} (${parts.length} pièces) */\nEND-ISO-10303-21;`;
        setScriptText(localFallback);
        if (download) {
          const ext = format === 'step_ap214' ? 'step' : format === 'openscad' ? 'scad' : 'py';
          triggerFileDownload(localFallback, `si_cad_assembly.${ext}`, 'text/plain;charset=utf-8');
          onNotify(`Export local .${ext} généré (serveur hors ligne).`);
        }
      }
    },
    [assemblyName, parts, mates, onNotify]
  );

  useEffect(() => {
    if (centerView === 'script') {
      void fetchServerExport(scriptFormat, false);
    }
  }, [centerView, scriptFormat, fetchServerExport]);

  const handleClientExport = async (kind: 'stl' | 'obj' | 'glb' | 'json') => {
    setExportMenuOpen(false);
    const slug = assemblyName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'si_cad';
    if (kind === 'json') {
      triggerFileDownload(
        JSON.stringify({ name: assemblyName, parts, mates, variables }, null, 2),
        `${slug}.sicad.json`,
        'application/json'
      );
      onNotify(`Export ${slug}.sicad.json téléchargé.`);
      return;
    }
    const group = buildExportGroupFromParts(parts, importedMeshes);
    if (kind === 'stl') {
      exportGroupToStl(group, `${slug}.stl`, true);
      onNotify(`Export STL binaire ${slug}.stl téléchargé.`);
    } else if (kind === 'obj') {
      exportGroupToObj(group, `${slug}.obj`);
      onNotify(`Export Wavefront ${slug}.obj téléchargé.`);
    } else {
      await exportGroupToGlb(group, `${slug}.glb`);
      onNotify(`Export glTF/GLB ${slug}.glb téléchargé.`);
    }
  };

  // Sync current SI-CAD assembly directly into SI-STUDIO ISO 3952 + SysML project
  const handleSyncToStudio = (target: 'kinematics' | 'sysml-bdd') => {
    if (!onSyncToStudioProject) return;
    const active = parts.filter((p) => !p.suppressed);
    if (active.length === 0) {
      onNotify('Ajoutez au moins une pièce avant de synchroniser.');
      return;
    }
    const palette = ['#94A3B8', '#00F5D4', '#20B879', '#38BDF8', '#F59E0B', '#A78BFA'];
    const solids = active.map((p, i) => ({
      id: `S${i}`,
      name: p.name,
      shortName: `S${i}`,
      color: p.customColor || palette[i % palette.length],
      isGround: i === 0 || p.locked,
      parts: [p.name],
      role: `${p.kind} · ${(CAD_MATERIALS[p.materialId] ?? CAD_MATERIALS.alu_6061).label}`,
      massKg: metrics?.partMetrics.find((m) => m.id === p.id)?.massKg ?? 0.5,
      material: (CAD_MATERIALS[p.materialId] ?? CAD_MATERIALS.alu_6061).label,
    }));
    const idMap = new Map(active.map((p, i) => [p.id, `S${i}`]));
    const joints = mates
      .map((m, i) => {
        const s1 = idMap.get(m.partA);
        const s2 = idMap.get(m.partB);
        if (!s1 || !s2) return null;
        const jType = (CAD_MATE_META[m.type].isoLink || 'pivot') as JointType;
        const spec = JOINT_CATALOG[jType];
        const pA = active.find((x) => x.id === m.partA);
        return {
          id: `L${i + 1}`,
          name: m.name,
          type: jType,
          solid1: s1,
          solid2: s2,
          position: {
            x: Math.round(pA?.position[0] ?? 0),
            y: Math.round(pA?.position[1] ?? 0),
            z: Math.round(pA?.position[2] ?? 0),
          },
          axis: 'z' as const,
          centerLabel: `O${i + 1}`,
          dof: spec.getDof('z'),
          ddl: spec.ddl,
          confidence: 95,
          geometricCondition: spec.geometryDesc,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const bddBlocks = solids.map((s) => ({
      id: `blk-${s.id}`,
      name: s.name,
      stereotype: s.isGround ? ('system' as const) : ('subsystem' as const),
      solidIds: [s.id],
      values: [
        { name: 'matériau', value: s.material ?? 'Alu 6061', unit: '-' },
        { name: 'masse', value: Number(s.massKg.toFixed(3)), unit: 'kg' },
      ],
      parts: [s.name],
      operations: ['simuler3D()', 'exporterSTEP()'],
    }));

    const synced: MechaProject = {
      ...activeProject,
      id: `sicad-sync-${Date.now().toString(36)}`,
      name: assemblyName,
      subtitle: `Synchronisé depuis SI-CAD (${solids.length} pièces, ${joints.length} liaisons)`,
      sourceSummary: `Assemblage CAO 3D paramétrique : ${metrics?.totalMassKg.toFixed(3) ?? '0'} kg total.`,
      solids,
      joints,
      bddBlocks,
    };
    onSyncToStudioProject(synced, target);
    onNotify(`Assemblage « ${assemblyName} » synchronisé vers ${target === 'kinematics' ? 'ISO 3952' : 'SysML BDD'} !`);
  };

  // Run Multimodal SI-CAD AI Copilot (with Zod validation + explicit user approval)
  const handleRunCopilot = async (e?: React.FormEvent, overridePrompt?: string) => {
    e?.preventDefault();
    const prompt = (overridePrompt ?? copilotPrompt).trim();
    if (prompt.length < 2) return;
    setCopilotBusy(true);
    setHandledOps({});

    const payloadParts = parts.map((p) => ({
      ...p,
      densityKgM3: (CAD_MATERIALS[p.materialId] ?? CAD_MATERIALS.alu_6061).densityKgM3,
    }));

    const transientHeaders = await buildTransientProviderHeaders(
      geminiConfig.apiKey.trim() || undefined
    );

    const res = await runWithEffectPipeline(
      async () => {
        const resp = await fetch('/api/v1/si-cad/copilot', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...transientHeaders },
          body: JSON.stringify({
            prompt,
            assemblyName,
            parts: payloadParts,
            mates,
            imageBase64: copilotImage?.base64,
            imageMimeType: copilotImage?.mime,
            providerPreference: 'auto',
          }),
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const json = await resp.json();
        const checked = CadCopilotApiResponseZod.safeParse(json);
        if (!checked.success) throw new Error('Réponse Copilote SI-CAD non conforme au schéma Zod.');
        return checked.data;
      },
      { label: 'si-cad-copilot', timeoutMs: 22000, retries: 1 }
    );
    setCopilotBusy(false);

    if (res.ok && res.value) {
      setCopilotResult(res.value);
      onNotify(`Copilote SI-CAD : ${res.value.data.proposedOperations.length} proposition(s) Zod prête(s).`);
    } else {
      onNotify('Copilote IA indisponible — mode édition manuelle 100 % actif.');
    }
  };

  const applyCopilotOp = (op: CadCopilotOperation) => {
    const payload = op.payload;
    let outcome: 'approved' | 'noted' | 'unsupported' = 'unsupported';

    if (op.tool === 'add_part') {
      const kind = payload.kind;
      const catalogItem = CAD_PART_CATALOG.find((item) => item.kind === kind);
      const materialId = payload.materialId ?? 'alu_6061';
      const rawDims = payload.dimensions && typeof payload.dimensions === 'object'
        ? payload.dimensions as Record<string, unknown>
        : {};
      const dimensionRules: Record<string, [number, number, boolean?]> = {
        width: [1, 2000], height: [1, 2000], depth: [1, 2000], radius: [1, 1000],
        innerRadius: [0, 990], teeth: [6, 120, true], moduleMm: [0.5, 20],
        chamferMm: [0, 50], boltCount: [0, 24, true],
      };
      const dimensionsValid = Object.entries(rawDims).every(([key, value]) => {
        const rule = dimensionRules[key];
        return Boolean(rule) && typeof value === 'number' && Number.isFinite(value) &&
          value >= rule[0] && value <= rule[1] && (!rule[2] || Number.isInteger(value));
      });
      const position = Array.isArray(payload.position) && payload.position.length === 3 &&
        payload.position.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 100_000)
        ? payload.position as [number, number, number]
        : payload.position === undefined ? undefined : null;

      if (!catalogItem || typeof materialId !== 'string' || !(materialId in CAD_MATERIALS) ||
          !dimensionsValid || position === null || (payload.name !== undefined &&
          (typeof payload.name !== 'string' || payload.name.trim().length === 0 || payload.name.length > 120))) {
        onNotify(`Proposition « ${op.title} » refusée : pièce, matière, position ou dimensions hors schéma.`);
      } else {
        const created = createCadPart(catalogItem.kind, {
          name: typeof payload.name === 'string' ? payload.name : op.title.slice(0, 32),
          materialId,
          position,
          dimensions: { ...catalogItem.defaultDims, ...rawDims },
        });
        pushHistory(parts, mates);
        const next = [...parts, created];
        setParts(next);
        setSelectedPartId(created.id);
        broadcastIfLive(next, mates);
        onNotify(`Approuvé : pièce « ${created.name} » ajoutée.`);
        outcome = 'approved';
      }
    } else if (op.tool === 'optimize_mass' || op.tool === 'update_part') {
      const partId = typeof payload.partId === 'string' ? payload.partId : '';
      const materialId = typeof payload.materialId === 'string' ? payload.materialId : '';
      if (parts.some((part) => part.id === partId) && materialId in CAD_MATERIALS) {
        pushHistory(parts, mates);
        const next = parts.map((part) => (part.id === partId ? { ...part, materialId } : part));
        setParts(next);
        broadcastIfLive(next, mates);
        onNotify(`Approuvé : matériau mis à jour → ${CAD_MATERIALS[materialId].label}.`);
        outcome = 'approved';
      } else {
        onNotify(`Proposition « ${op.title} » refusée : pièce cible ou matière inconnue.`);
      }
    } else if (op.tool === 'add_mate') {
      const mateType = payload.type;
      const partA = typeof payload.partA === 'string' ? payload.partA : '';
      const partB = typeof payload.partB === 'string' ? payload.partB : '';
      const value = typeof payload.value === 'number' && Number.isFinite(payload.value) ? payload.value : 0;
      if (typeof mateType === 'string' && mateType in CAD_MATE_META && partA !== partB &&
          parts.some((part) => part.id === partA) && parts.some((part) => part.id === partB)) {
        const typedMate = mateType as CadMateType;
        const meta = CAD_MATE_META[typedMate];
        const nextMate: CadAssemblyMate = {
          id: `mate-${Date.now().toString(36)}`,
          name: typeof payload.name === 'string' ? payload.name.slice(0, 120) : op.title.slice(0, 120),
          type: typedMate,
          partA,
          partB,
          value,
          dof: meta.dof,
        };
        pushHistory(parts, mates);
        const part1 = parts.find((part) => part.id === partA)!;
        const part2 = parts.find((part) => part.id === partB)!;
        const snappedParts = part2.locked
          ? parts
          : parts.map((part) => part.id === partB
              ? { ...part, position: solveMatePositionSnap(part1, part2, typedMate, value) }
              : part);
        const nextMates = [...mates, nextMate];
        setParts(snappedParts);
        setMates(nextMates);
        broadcastIfLive(snappedParts, nextMates);
        onNotify(`Approuvé : contrainte « ${nextMate.name} » ajoutée (${meta.dof} DDL).`);
        outcome = 'approved';
      } else {
        onNotify(`Proposition « ${op.title} » refusée : liaison ou pièces invalides.`);
      }
    } else if (op.tool === 'audit_note') {
      onNotify(`Note Copilote : ${op.rationale || op.title} (aucune modification du modèle).`);
      outcome = 'noted';
    }

    setHandledOps((prev) => ({ ...prev, [op.id]: outcome }));
  };

  const handleImageUpload = (file?: File) => {
    if (!file) return;
    const acceptedTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
    if (!acceptedTypes.has(file.type)) {
      onNotify('Format image non pris en charge. Utilisez PNG, JPEG ou WebP.');
      return;
    }
    if (file.size > 3_000_000) {
      onNotify('Image trop volumineuse pour le Copilote SI-CAD (maximum 3 Mo).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      setCopilotImage({
        name: file.name,
        mime: file.type || 'image/png',
        base64,
        previewUrl: dataUrl,
      });
    };
    reader.readAsDataURL(file);
  };

  const workerDiag = getCadWorkerDiagnostics();

  return (
    <div className="space-y-3.5 text-slate-100">
      {/* ═══ TOP INDUSTRIAL CAD RIBBON (SolidWorks / Fusion 360 / CATIA Style) ═══ */}
      <div className="rounded-2xl border border-amber-300/35 bg-[#05110e]/88 p-3.5 shadow-[0_16px_48px_-14px_rgba(0,0,0,0.8)] backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/60 bg-amber-400/15 px-2.5 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.2em] text-amber-200">
              <Sparkles className="h-3 w-3" /> PREMIUM · SI-CAD 3D
            </span>
            <input
              type="text"
              value={assemblyName}
              onChange={(e) => setAssemblyName(e.target.value)}
              aria-label="Nom de l'assemblage SI-CAD"
              className="rounded-lg border border-white/10 bg-black/40 px-2.5 py-1 font-display text-sm font-bold text-white outline-none focus:border-emerald-400"
            />
            <span className="hidden font-mono text-[10px] text-emerald-200/75 lg:inline">
              Three.js PBR · GLSL · STEP AP214 · CadQuery · Comlink Worker
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
            {/* Add feature dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setAddMenuOpen((v) => !v);
                  setExportMenuOpen(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/60 bg-gradient-to-r from-[#0e6b4a] to-[#179668] px-3 py-1.5 font-bold text-white shadow hover:brightness-110 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Ajouter pièce</span>
              </button>
              {addMenuOpen && (
                <div className="absolute left-0 top-10 z-40 grid w-72 grid-cols-2 gap-1 rounded-2xl border border-emerald-400/35 bg-[#061410]/96 p-2 shadow-2xl backdrop-blur-2xl">
                  {CAD_PART_CATALOG.map((item) => (
                    <button
                      key={item.kind}
                      type="button"
                      onClick={() => handleAddPart(item.kind)}
                      className="rounded-xl border border-white/8 bg-white/5 px-2.5 py-2 text-left transition hover:border-emerald-400/60 hover:bg-emerald-500/15 cursor-pointer"
                    >
                      <div className="text-[11px] font-bold text-white">{item.short}</div>
                      <div className="text-[9px] text-slate-400">{item.category}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setMatePartA(parts[0]?.id ?? '');
                setMatePartB(parts[1]?.id ?? parts[0]?.id ?? '');
                setNewMateOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 font-semibold text-slate-100 hover:border-cyan-400/55 cursor-pointer"
            >
              <Link2 className="h-3.5 w-3.5 text-cyan-300" />
              <span>Contrainte</span>
            </button>

            {/* Import STL / OBJ / GLB / GLTF / JSON */}
            <input
              ref={importInputRef}
              type="file"
              accept=".stl,.obj,.glb,.gltf,.json,.blend"
              className="hidden"
              onChange={(e) => {
                void handleImportMesh(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 font-semibold text-slate-100 hover:border-[#00F0FF]/55 cursor-pointer"
              title="Importer STL, OBJ, GLB/GLTF, .sicad.json. Pour .blend, utilisez l’exporteur Blender SI-Studio fourni dans tools/blender."
            >
              <Upload className="h-3.5 w-3.5 text-amber-300" />
              <span>Importer</span>
            </button>

            {/* Export menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setExportMenuOpen((v) => !v);
                  setAddMenuOpen(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/45 bg-amber-500/12 px-2.5 py-1.5 font-semibold text-amber-200 hover:bg-amber-500/22 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Exporter ▾</span>
              </button>
              {exportMenuOpen && (
                <div className="absolute right-0 top-10 z-40 w-56 space-y-1 rounded-2xl border border-amber-300/40 bg-[#061410]/96 p-2 shadow-2xl backdrop-blur-2xl">
                  <button
                    type="button"
                    onClick={() => void handleClientExport('glb')}
                    className="flex w-full justify-between rounded-lg px-2.5 py-1.5 text-left text-slate-100 hover:bg-emerald-500/20 cursor-pointer"
                  >
                    <span>glTF Binaire (.glb)</span>
                    <span className="text-emerald-300">PBR</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleClientExport('stl')}
                    className="flex w-full justify-between rounded-lg px-2.5 py-1.5 text-left text-slate-100 hover:bg-emerald-500/20 cursor-pointer"
                  >
                    <span>Maillage 3D (.stl)</span>
                    <span className="text-cyan-300">CNC/3DP</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleClientExport('obj')}
                    className="flex w-full justify-between rounded-lg px-2.5 py-1.5 text-left text-slate-100 hover:bg-emerald-500/20 cursor-pointer"
                  >
                    <span>Wavefront (.obj)</span>
                    <span className="text-slate-400">Mesh</span>
                  </button>
                  <div className="my-1 h-px bg-white/10" />
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      void fetchServerExport('step_ap214', true);
                    }}
                    className="flex w-full justify-between rounded-lg px-2.5 py-1.5 text-left text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                  >
                    <span>STEP AP214 (.step)</span>
                    <span>ISO</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      void fetchServerExport('cadquery_py', true);
                    }}
                    className="flex w-full justify-between rounded-lg px-2.5 py-1.5 text-left text-slate-100 hover:bg-emerald-500/20 cursor-pointer"
                  >
                    <span>CadQuery (.py)</span>
                    <span className="text-emerald-300">OCCT</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      void fetchServerExport('build123d_py', true);
                    }}
                    className="flex w-full justify-between rounded-lg px-2.5 py-1.5 text-left text-slate-100 hover:bg-emerald-500/20 cursor-pointer"
                  >
                    <span>build123d (.py)</span>
                    <span className="text-emerald-300">OCCT</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportBomCsv}
                    className="flex w-full justify-between rounded-lg px-2.5 py-1.5 text-left text-cyan-200 hover:bg-cyan-500/20 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <FileSpreadsheet className="h-3.5 w-3.5" /> Nomenclature BOM (.csv)
                    </span>
                    <span>CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleClientExport('json')}
                    className="flex w-full justify-between rounded-lg px-2.5 py-1.5 text-left text-slate-300 hover:bg-white/10 cursor-pointer"
                  >
                    <span>Projet SI-CAD (.json)</span>
                    <span>Save</span>
                  </button>
                </div>
              )}
            </div>

            {onSyncToStudioProject && (
              <button
                type="button"
                onClick={() => handleSyncToStudio('kinematics')}
                className="inline-flex items-center gap-1 rounded-xl border border-cyan-400/45 bg-cyan-500/12 px-2.5 py-1.5 font-semibold text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
                title="Envoyer cet assemblage vers l'atelier ISO 3952 & SysML"
              >
                <GitBranch className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">→ ISO / SysML</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleLiveSync}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 font-semibold cursor-pointer ${
                liveSnap?.connected
                  ? 'border-emerald-400/70 bg-emerald-500/25 text-emerald-100'
                  : 'border-white/15 bg-white/5 text-slate-300 hover:text-white'
              }`}
              title={liveSnap?.note || 'Activer la synchronisation temps réel (Phoenix WS / BroadcastChannel)'}
            >
              <Radio className="h-3.5 w-3.5" />
              <span>{liveSnap?.connected ? `LIVE (${liveSnap.peers.length})` : 'Live'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const fresh = createBlankCadAssembly('Nouvel Assemblage SI-CAD');
                setAssemblyName(fresh.name);
                setParts(fresh.parts);
                setMates(fresh.mates);
                setVariables(fresh.variables);
                setImportedMeshes([]);
                setSelectedPartId(fresh.parts[0].id);
                setExplodeFactor(0);
                setSectionAxis('none');
                onNotify('Nouvel assemblage SI-CAD vierge créé.');
              }}
              className="rounded-xl border border-white/12 bg-white/5 p-1.5 text-slate-300 hover:border-rose-400/50 hover:text-rose-200 cursor-pointer"
              title="Réinitialiser vers un assemblage vierge"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Sub-ribbon: Center Mode + SolidWorks / Fusion 360 Tools (Sketch, CSG, Hole ISO, Mirror, Undo/Redo) */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-white/10 pt-2.5 font-mono text-[10px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-black/50 p-0.5">
              {(
                [
                  ['viewport', 'Viewport 3D', Box],
                  ['sketch', 'Esquisse 2D', PenTool],
                  ['graph', 'Contraintes', GitBranch],
                  ['script', 'STEP / CadQuery', FileCode2],
                ] as const
              ).map(([id, lbl, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setCenterView(id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
                    centerView === id
                      ? 'bg-[#00F0FF]/20 text-[#00F0FF] ring-1 ring-[#00F0FF]/40'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  {lbl}
                </button>
              ))}
            </div>

            {/* Real SolidWorks / Fusion 360 feature tools */}
            <div className="relative flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setCsgPanelOpen((v) => !v);
                  setHolePanelOpen(false);
                  const other = parts.find((p) => p.id !== selectedPartId);
                  if (other && !csgToolPartId) setCsgToolPartId(other.id);
                }}
                disabled={parts.length < 2 || !selectedPartId}
                className="inline-flex items-center gap-1 rounded-lg border border-violet-400/40 bg-violet-500/12 px-2 py-1 font-semibold text-violet-200 transition hover:bg-violet-500/25 disabled:opacity-35 cursor-pointer"
                title="Opérations booléennes CSG réelles (three-bvh-csg)"
              >
                <Combine className="h-3 w-3" /> Booléen CSG
              </button>

              <button
                type="button"
                onClick={() => {
                  setHolePanelOpen((v) => !v);
                  setCsgPanelOpen(false);
                }}
                disabled={!selectedPartId}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/12 px-2 py-1 font-semibold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-35 cursor-pointer"
                title="Assistant Perçage ISO M3–M24 (coupe CSG réelle)"
              >
                <CircleDot className="h-3 w-3" /> Perçage ISO
              </button>

              <button
                type="button"
                onClick={() => handleMirrorSelected('x')}
                disabled={!selectedPartId}
                className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-2 py-1 text-slate-200 transition hover:border-[#00F0FF]/40 hover:text-white disabled:opacity-35 cursor-pointer"
                title="Symétrie miroir par rapport au plan YZ"
              >
                <FlipHorizontal2 className="h-3 w-3" /> Symétrie
              </button>

              <button
                type="button"
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                className="rounded-lg border border-white/12 bg-white/[0.04] p-1 text-slate-300 transition hover:text-white disabled:opacity-30 cursor-pointer"
                title="Annuler (Ctrl+Z)"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={redoStack.length === 0}
                className="rounded-lg border border-white/12 bg-white/[0.04] p-1 text-slate-300 transition hover:text-white disabled:opacity-30 cursor-pointer"
                title="Rétablir (Ctrl+Y)"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>

              {/* Real CSG Boolean Popover */}
              {csgPanelOpen && (
                <div className="absolute left-0 top-9 z-40 w-72 space-y-2.5 rounded-2xl border border-violet-400/45 bg-[#050812]/96 p-3 shadow-2xl backdrop-blur-2xl">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-violet-200">
                    <span>Booléen CSG (three-bvh-csg)</span>
                    <button type="button" onClick={() => setCsgPanelOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="text-[9.5px] text-slate-400">
                    Cible (A) : <strong className="text-white">{parts.find((p) => p.id === selectedPartId)?.name ?? '—'}</strong>
                  </div>
                  <label className="block text-[9.5px] text-slate-400">
                    Outil (B) :
                    <select
                      value={csgToolPartId}
                      onChange={(e) => setCsgToolPartId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-white/15 bg-black/70 px-2 py-1 text-white outline-none cursor-pointer"
                    >
                      <option value="">— Choisir un corps —</option>
                      {parts
                        .filter((p) => p.id !== selectedPartId)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-2 text-[9.5px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={csgKeepOriginals}
                      onChange={(e) => setCsgKeepOriginals(e.target.checked)}
                      className="accent-violet-500"
                    />
                    Conserver les corps originaux
                  </label>
                  {csgBusy ? (
                    <div className="py-1 text-violet-200">
                      <LatticeLoader label="Calcul BVH-CSG" pattern="pulse" grid={4} cellSize={4} fontSize={11} color="#00F0FF" glow />
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRunCsgBoolean('union')}
                        className="rounded-lg bg-emerald-500/20 px-2 py-1.5 font-bold text-emerald-200 ring-1 ring-emerald-400/40 hover:bg-emerald-500/30 cursor-pointer"
                      >
                        A ∪ B
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRunCsgBoolean('subtract')}
                        className="rounded-lg bg-rose-500/20 px-2 py-1.5 font-bold text-rose-200 ring-1 ring-rose-400/40 hover:bg-rose-500/30 cursor-pointer"
                      >
                        A − B
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRunCsgBoolean('intersect')}
                        className="rounded-lg bg-cyan-500/20 px-2 py-1.5 font-bold text-cyan-200 ring-1 ring-cyan-400/40 hover:bg-cyan-500/30 cursor-pointer"
                      >
                        A ∩ B
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* ISO Metric Hole Wizard Popover */}
              {holePanelOpen && (
                <div className="absolute left-20 top-9 z-40 w-64 space-y-2.5 rounded-2xl border border-amber-400/45 bg-[#050812]/96 p-3 shadow-2xl backdrop-blur-2xl">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-amber-200">
                    <span>Assistant Perçage ISO</span>
                    <button type="button" onClick={() => setHolePanelOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[9.5px] text-slate-400">
                      Norme ISO
                      <select
                        value={holeIsoCode}
                        onChange={(e) => setHoleIsoCode(e.target.value)}
                        className="mt-0.5 w-full rounded-lg border border-white/15 bg-black/70 px-2 py-1 text-white cursor-pointer"
                      >
                        {ISO_METRIC_HOLES.map((h) => (
                          <option key={h.code} value={h.code}>
                            {h.code} (Ø{holeFit === 'clearance' ? h.clearanceMm : h.tapDrillMm} mm)
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-[9.5px] text-slate-400">
                      Axe perçage
                      <select
                        value={holeAxis}
                        onChange={(e) => setHoleAxis(e.target.value as 'x' | 'y' | 'z')}
                        className="mt-0.5 w-full rounded-lg border border-white/15 bg-black/70 px-2 py-1 text-white cursor-pointer"
                      >
                        <option value="y">Axe Y (vertical)</option>
                        <option value="x">Axe X</option>
                        <option value="z">Axe Z</option>
                      </select>
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-black/40 p-0.5 text-[9.5px]">
                    <button
                      type="button"
                      onClick={() => setHoleFit('clearance')}
                      className={`rounded py-1 cursor-pointer ${holeFit === 'clearance' ? 'bg-amber-400/25 font-bold text-amber-200' : 'text-slate-400'}`}
                    >
                      Passage libre
                    </button>
                    <button
                      type="button"
                      onClick={() => setHoleFit('tap')}
                      className={`rounded py-1 cursor-pointer ${holeFit === 'tap' ? 'bg-amber-400/25 font-bold text-amber-200' : 'text-slate-400'}`}
                    >
                      Avant-trou
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={csgBusy}
                    onClick={handleApplyIsoHole}
                    className="w-full rounded-xl bg-amber-400 px-3 py-1.5 font-bold text-[#030508] hover:brightness-110 disabled:opacity-40 cursor-pointer"
                  >
                    Percer {holeIsoCode} (CSG)
                  </button>
                </div>
              )}
            </div>
          </div>

          {centerView === 'viewport' && (
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Render shader selector (SolidWorks Zebra & Draft included!) */}
              <div className="flex items-center gap-0.5 rounded-lg border border-white/10 bg-black/50 p-0.5">
                {(
                  [
                    ['pbr', 'PBR'],
                    ['wireframe', 'Fil'],
                    ['xray', 'X-Ray'],
                    ['glsl_zebra', 'Zebra'],
                    ['glsl_draft', 'Dépouille'],
                    ['glsl_curvature', 'GLSL'],
                  ] as const
                ).map(([m, lbl]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setRenderMode(m)}
                    className={`rounded px-1.5 py-0.5 transition cursor-pointer ${
                      renderMode === m
                        ? 'bg-[#00F0FF]/20 font-bold text-[#00F0FF]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              {/* Dynamic section cut */}
              <div className="flex items-center gap-1.5">
                <Scissors className="h-3.5 w-3.5 text-amber-300" />
                <select
                  value={sectionAxis}
                  onChange={(e) => setSectionAxis(e.target.value as CadSectionAxis)}
                  className="rounded border border-white/15 bg-black/60 px-1.5 py-0.5 text-slate-200 outline-none cursor-pointer"
                >
                  <option value="none">Coupe OFF</option>
                  <option value="x">Coupe X</option>
                  <option value="y">Coupe Y</option>
                  <option value="z">Coupe Z</option>
                </select>
                {sectionAxis !== 'none' && (
                  <input
                    type="range"
                    min={-120}
                    max={120}
                    value={sectionOffset}
                    onChange={(e) => setSectionOffset(Number(e.target.value))}
                    className="h-1 w-20 accent-amber-400 cursor-pointer"
                  />
                )}
              </div>

              {/* Exploded view slider */}
              <label className="flex items-center gap-1.5 text-slate-300">
                <span>Éclaté {Math.round(explodeFactor * 100)}%</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(explodeFactor * 100)}
                  onChange={(e) => setExplodeFactor(Number(e.target.value) / 100)}
                  className="h-1 w-20 accent-[#20B879] cursor-pointer"
                />
              </label>
            </div>
          )}
        </div>
      </div>

      {/* ═══ 3-COLUMN INDUSTRIAL WORKSPACE ═══ */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
        {/* LEFT: FEATURE TREE + MATES + PARAMETRIC VARIABLES */}
        <aside className="flex flex-col gap-3 rounded-2xl border border-emerald-400/20 bg-[#05110e]/85 p-3 backdrop-blur-xl lg:col-span-3">
          {/* Feature Tree */}
          <div>
            <div className="mb-2 flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300">
              <span className="inline-flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5" /> Arbre de conception ({parts.length})
              </span>
              <button
                type="button"
                onClick={() => handleAddPart('spur_gear')}
                title="Ajouter rapidement un pignon ISO"
                className="rounded border border-emerald-400/35 px-1.5 py-0.5 text-[9px] text-emerald-200 hover:bg-emerald-500/20 cursor-pointer"
              >
                + Pignon
              </button>
            </div>
            <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
              {parts.map((p) => {
                const active = p.id === selectedPartId;
                const isCol = collidingPartIds.has(p.id);
                const mat = CAD_MATERIALS[p.materialId] ?? CAD_MATERIALS.alu_6061;
                return (
                  <div
                    key={p.id}
                    onClick={() => {
                      setSelectedPartId(p.id);
                      setRightTab('props');
                      liveAdapterRef.current?.broadcastPresence(p.id);
                    }}
                    className={`group flex cursor-pointer items-center justify-between gap-1.5 rounded-xl border px-2.5 py-1.5 transition ${
                      active
                        ? 'border-cyan-400/70 bg-cyan-500/14 text-white'
                        : 'border-white/8 bg-black/35 text-slate-300 hover:border-emerald-400/35'
                    } ${p.suppressed ? 'opacity-45' : ''}`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/30"
                        style={{ backgroundColor: p.customColor || mat.color }}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 truncate text-xs font-semibold">
                          <span className="truncate">{p.name}</span>
                          {isCol && (
                            <AlertTriangle className="h-3 w-3 shrink-0 text-rose-400" />
                          )}
                        </div>
                        <div className="font-mono text-[9px] text-slate-400">
                          {p.kind.replace('_', ' ')}
                          {p.patternMode !== 'none' ? ` ×${p.patternCount}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setParts((prev) =>
                            prev.map((x) => (x.id === p.id ? { ...x, visible: !x.visible } : x))
                          );
                        }}
                        className="rounded p-1 text-slate-400 hover:text-white cursor-pointer"
                        title={p.visible ? 'Masquer' : 'Afficher'}
                      >
                        {p.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          handleDuplicatePart(p);
                        }}
                        className="rounded p-1 text-slate-400 hover:text-emerald-300 cursor-pointer"
                        title="Dupliquer"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          handleDeletePart(p.id);
                        }}
                        className="rounded p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                        title="Supprimer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
              {importedMeshes.map((imp) => (
                <div
                  key={imp.id}
                  className="flex items-center justify-between rounded-xl border border-sky-400/30 bg-sky-950/35 px-2.5 py-1.5 text-[11px] text-sky-200"
                >
                  <span className="truncate">
                    [{imp.format.toUpperCase()}] {imp.name}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setImportedMeshes((prev) => prev.filter((x) => x.id !== imp.id))
                    }
                    className="text-slate-400 hover:text-rose-300 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Mates / Contraintes */}
          <div className="border-t border-white/10 pt-2.5">
            <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-wider text-cyan-300">
              <span className="inline-flex items-center gap-1.5">
                <Link2 className="h-3.5 w-3.5" /> Contraintes ({mates.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  setMatePartA(parts[0]?.id ?? '');
                  setMatePartB(parts[1]?.id ?? parts[0]?.id ?? '');
                  setNewMateOpen(true);
                }}
                className="rounded border border-cyan-400/35 px-1.5 py-0.5 text-[9px] text-cyan-200 hover:bg-cyan-500/20 cursor-pointer"
              >
                + Ajouter
              </button>
            </div>
            {mates.length === 0 ? (
              <p className="font-mono text-[10px] text-slate-400">
                Aucune contrainte — reliez deux pièces (coaxialité, pivot ISO…).
              </p>
            ) : (
              <div className="max-h-32 space-y-1 overflow-y-auto pr-1">
                {mates.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between rounded-lg border border-white/8 bg-black/40 px-2 py-1 font-mono text-[9.5px]"
                  >
                    <span className="truncate text-slate-200">
                      {m.name} · <strong className="text-cyan-300">{m.dof} DDL</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setMates((prev) => prev.filter((x) => x.id !== m.id))}
                      className="text-slate-400 hover:text-rose-300 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Parametric Global Variables */}
          <div className="border-t border-white/10 pt-2.5">
            <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
              <span className="inline-flex items-center gap-1.5">
                <Sliders className="h-3.5 w-3.5" /> Variables ({variables.length})
              </span>
              {selectedPart && (
                <button
                  type="button"
                  onClick={() => {
                    const nv: CadParamVariable = {
                      id: `var-${Date.now().toString(36)}`,
                      name: `H_${selectedPart.name.replace(/\W+/g, '').slice(0, 8)}`,
                      value: selectedPart.dimensions.height,
                      unit: 'mm',
                      min: 4,
                      max: 200,
                      step: 2,
                      targetPartId: selectedPart.id,
                      targetField: 'height',
                    };
                    setVariables((prev) => [...prev, nv]);
                  }}
                  className="rounded border border-amber-300/35 px-1.5 py-0.5 text-[9px] text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                >
                  + Lier H
                </button>
              )}
            </div>
            <div className="space-y-2">
              {variables.map((v) => (
                <label
                  key={v.id}
                  className="block rounded-lg border border-white/8 bg-black/35 p-2 font-mono text-[9.5px]"
                >
                  <div className="flex justify-between text-slate-300">
                    <span>{v.name}</span>
                    <strong className="text-amber-200">
                      {v.value} {v.unit}
                    </strong>
                  </div>
                  <input
                    type="range"
                    min={v.min}
                    max={v.max}
                    step={v.step}
                    value={v.value}
                    onChange={(e) => handleVariableChange(v.id, Number(e.target.value))}
                    className="mt-1 h-1 w-full accent-amber-400 cursor-pointer"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Honest Runtime Badges */}
          <div className="mt-auto space-y-1 border-t border-white/10 pt-2.5 font-mono text-[9px] text-slate-400">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1">
                <Cpu className="h-3 w-3 text-emerald-300" /> Worker Comlink
              </span>
              <span className="text-emerald-300">
                {metrics?.viaWorker ? 'NATIF' : 'SYNC'} · {workerDiag.jobsCompleted} jobs
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Noyau Rust/Wasm</span>
              <span className="text-amber-200">
                {wasmStatus?.mode === 'rust-wasm' ? 'WASM ACTIF' : 'FALLBACK TS'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Mesh GPU</span>
              <span className="text-slate-200">
                {viewportStats.triangles.toLocaleString()} tris · {viewportStats.drawCalls} DC
              </span>
            </div>
          </div>
        </aside>

        {/* CENTER: 3D PBR VIEWPORT / 2D SKETCHER / CYTOSCAPE CONSTRAINT GRAPH / STEP & CADQUERY */}
        <div className="space-y-2.5 lg:col-span-6">
          {centerView === 'viewport' ? (
            <SiCadViewport3D
              parts={visibleTimelineParts}
              importedMeshes={importedMeshes}
              selectedPartId={selectedPartId}
              collidingPartIds={collidingPartIds}
              renderMode={renderMode}
              explodeFactor={explodeFactor}
              sectionAxis={sectionAxis}
              sectionOffset={sectionOffset}
              physicsRunning={physicsRunning}
              physicsResetToken={physicsResetToken}
              onSelectPart={(id) => {
                setSelectedPartId(id);
                if (id) setRightTab('props');
              }}
              onTransformPart={handleGizmoTransform}
              onTogglePhysics={() => setPhysicsRunning((v) => !v)}
              onResetPhysics={() => {
                setPhysicsRunning(false);
                setPhysicsResetToken((n) => n + 1);
              }}
              onPhysicsTelemetry={setPhysicsTelemetry}
              onStatsChange={setViewportStats}
            />
          ) : centerView === 'sketch' ? (
            <SiCadSketcher2D
              targetPartName={parts.find((p) => p.id === selectedPartId)?.name ?? null}
              onExtrudeBoss={handleSketchExtrudeBoss}
              onCutExtrude={selectedPartId ? handleSketchCutExtrude : undefined}
              onRevolve={handleSketchRevolve}
              onClose={() => setCenterView('viewport')}
            />
          ) : centerView === 'graph' ? (
            <SiCadConstraintGraph
              parts={parts}
              mates={mates}
              selectedPartId={selectedPartId}
              linkedProject={activeProject}
              onSelectPart={(id) => {
                setSelectedPartId(id);
                setRightTab('props');
              }}
            />
          ) : (
            <div className="flex h-[520px] flex-col overflow-hidden rounded-2xl border border-emerald-400/25 bg-[#050d10] xl:h-[580px]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/50 px-3 py-2 font-mono text-[10px]">
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      ['cadquery_py', 'CadQuery (.py)'],
                      ['build123d_py', 'build123d (.py)'],
                      ['step_ap214', 'STEP AP214'],
                      ['openscad', 'OpenSCAD'],
                    ] as const
                  ).map(([fmt, lbl]) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setScriptFormat(fmt)}
                      className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                        scriptFormat === fmt
                          ? 'bg-emerald-500/30 font-bold text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void fetchServerExport(scriptFormat, true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300/45 bg-amber-500/15 px-2.5 py-1 text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                >
                  <Download className="h-3 w-3" /> Télécharger
                </button>
              </div>
              <pre className="flex-1 overflow-auto p-4 font-mono text-[11px] leading-relaxed text-emerald-100/90">
                {scriptLoading ? 'Génération du code paramétrique en cours…' : scriptText}
              </pre>
            </div>
          )}

          {/* Fusion 360-Style Parametric Feature Timeline with Rollback Marker */}
          {parts.length > 0 && (
            <div className="rounded-2xl border border-white/[0.08] bg-[#050811]/90 px-3 py-2 font-mono text-[9.5px] backdrop-blur-xl">
              <div className="mb-1.5 flex items-center justify-between gap-2 text-slate-400">
                <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-[#00F0FF]">
                  <Layers className="h-3 w-3" /> Timeline Paramétrique ({visibleTimelineParts.length}/{parts.length})
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[8.5px]">Rollback</span>
                  <input
                    type="range"
                    min={0}
                    max={parts.length}
                    value={timelineLimit === null ? parts.length : timelineLimit}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setTimelineLimit(v >= parts.length ? null : v);
                    }}
                    className="h-1 w-24 accent-[#00F0FF] cursor-pointer"
                  />
                  {timelineLimit !== null && (
                    <button
                      type="button"
                      onClick={() => setTimelineLimit(null)}
                      className="rounded border border-[#00F0FF]/40 px-1.5 py-0.5 text-[8.5px] text-[#00F0FF] hover:bg-[#00F0FF]/15 cursor-pointer"
                    >
                      Fin
                    </button>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                {parts.map((p, idx) => {
                  const rolledBack = timelineLimit !== null && idx >= timelineLimit;
                  const tag =
                    p.featureOrigin === 'csg_cut'
                      ? '−'
                      : p.featureOrigin === 'csg_union'
                        ? '∪'
                        : p.featureOrigin === 'csg_intersect'
                          ? '∩'
                          : p.featureOrigin === 'hole_iso'
                            ? 'Ø'
                            : p.featureOrigin === 'sketch'
                              ? '✎'
                              : p.featureOrigin === 'revolve'
                                ? '↻'
                                : p.featureOrigin === 'mirror'
                                  ? '⇄'
                                  : p.featureOrigin === 'ide3d'
                                    ? 'C#'
                                    : '■';
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setSelectedPartId(p.id);
                        if (rolledBack) setTimelineLimit(idx + 1);
                      }}
                      title={`${idx + 1}. ${p.name} (${p.kind})`}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-[9px] transition cursor-pointer ${
                        rolledBack
                          ? 'border-white/5 bg-white/[0.02] text-slate-600 opacity-50'
                          : selectedPartId === p.id
                            ? 'border-[#00F0FF]/60 bg-[#00F0FF]/15 font-bold text-white'
                            : 'border-white/10 bg-black/45 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <span className="text-[#00F0FF]">{tag}</span>
                      <span className="max-w-[78px] truncate">{p.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Compact Real-Time KPI Strip underneath viewport */}
          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/[0.08] bg-[#050811]/90 p-2.5 font-mono text-[10px] backdrop-blur-xl sm:grid-cols-4">
            <div className="rounded-xl bg-black/45 px-3 py-1.5">
              <div className="text-[8.5px] text-slate-400">MASSE TOTALE</div>
              <div className="font-bold text-white">
                {metrics ? `${metrics.totalMassKg.toFixed(3)} kg` : '…'}
              </div>
            </div>
            <div className="rounded-xl bg-black/45 px-3 py-1.5">
              <div className="text-[8.5px] text-slate-400">VOLUME</div>
              <div className="font-bold text-[#00F0FF]">
                {metrics ? `${metrics.totalVolumeCm3} cm³` : '…'}
              </div>
            </div>
            <div className="rounded-xl bg-black/45 px-3 py-1.5">
              <div className="text-[8.5px] text-slate-400">GRÜBLER 3D</div>
              <div className="font-bold text-violet-300">
                {metrics
                  ? `m=${metrics.grubler.estimatedMobility} · h=${metrics.grubler.hyperstatism3D}`
                  : '…'}
              </div>
            </div>
            <div className="rounded-xl bg-black/45 px-3 py-1.5">
              <div className="text-[8.5px] text-slate-400">INTERFÉRENCES</div>
              <div
                className={`font-bold ${
                  (metrics?.interferences.length ?? 0) > 0 ? 'text-rose-400' : 'text-emerald-300'
                }`}
              >
                {metrics ? `${metrics.interferences.length} détectée(s)` : '…'}
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT: INSPECTOR (PROPERTIES | MASS & AUDIT | MULTIMODAL AI COPILOT) */}
        <aside className="flex flex-col overflow-hidden rounded-2xl border border-emerald-400/20 bg-[#05110e]/85 backdrop-blur-xl lg:col-span-3">
          <div className="grid grid-cols-3 border-b border-white/10 bg-black/40 p-1 font-mono text-[9.5px]">
            {(
              [
                ['props', 'Propriétés', Sliders],
                ['mass', 'Masse/Audit', Scale],
                ['copilot', 'IA Copilot', Bot],
              ] as const
            ).map(([id, lbl, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setRightTab(id)}
                className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 font-semibold transition cursor-pointer ${
                  rightTab === id
                    ? 'bg-emerald-500/30 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span>{lbl}</span>
              </button>
            ))}
          </div>

          <div className="max-h-[540px] flex-1 space-y-3 overflow-y-auto p-3.5 text-xs">
            {rightTab === 'props' && (
              selectedPart ? (
                <>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={selectedPart.name}
                      onChange={(e) =>
                        updateSelectedPart((p) => ({ ...p, name: e.target.value }))
                      }
                      className="flex-1 rounded-lg border border-white/12 bg-black/50 px-2.5 py-1.5 font-semibold text-white outline-none focus:border-cyan-400"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedPart((p) => ({ ...p, locked: !p.locked }))
                      }
                      title={selectedPart.locked ? 'Pièce fixe (bâti)' : 'Pièce mobile'}
                      className={`rounded-lg border p-1.5 cursor-pointer ${
                        selectedPart.locked
                          ? 'border-amber-300/60 bg-amber-500/20 text-amber-200'
                          : 'border-white/12 bg-black/40 text-slate-400'
                      }`}
                    >
                      {selectedPart.locked ? (
                        <Lock className="h-3.5 w-3.5" />
                      ) : (
                        <Unlock className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  {/* Material selector */}
                  <div>
                    <label className="mb-1 block font-mono text-[9.5px] uppercase text-slate-400">
                      Matériau industriel
                    </label>
                    <select
                      value={selectedPart.materialId}
                      onChange={(e) =>
                        updateSelectedPart((p) => ({ ...p, materialId: e.target.value }))
                      }
                      className="w-full rounded-lg border border-white/12 bg-black/60 px-2.5 py-1.5 font-mono text-[11px] text-white outline-none focus:border-emerald-400 cursor-pointer"
                    >
                      {Object.values(CAD_MATERIALS).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} ({m.densityKgM3} kg/m³)
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Dimensions */}
                  <div className="space-y-2 rounded-xl border border-white/10 bg-black/35 p-2.5">
                    <div className="font-mono text-[9.5px] font-bold uppercase text-emerald-300">
                      Cotes paramétriques (mm)
                    </div>
                    <div className="grid grid-cols-2 gap-2 font-mono text-[10px]">
                      {(selectedPart.kind === 'extrude_box' ||
                        selectedPart.kind === 'chamfer_block' ||
                        selectedPart.kind === 'bracket_l') && (
                        <>
                          <NumInput
                            label="Largeur W"
                            value={selectedPart.dimensions.width}
                            min={4}
                            max={600}
                            onChange={(v) =>
                              updateSelectedPart((p) => ({
                                ...p,
                                dimensions: { ...p.dimensions, width: v },
                              }))
                            }
                          />
                          <NumInput
                            label="Profondeur D"
                            value={selectedPart.dimensions.depth}
                            min={4}
                            max={600}
                            onChange={(v) =>
                              updateSelectedPart((p) => ({
                                ...p,
                                dimensions: { ...p.dimensions, depth: v },
                              }))
                            }
                          />
                        </>
                      )}
                      <NumInput
                        label="Hauteur / Ép."
                        value={selectedPart.dimensions.height}
                        min={2}
                        max={500}
                        onChange={(v) =>
                          updateSelectedPart((p) => ({
                            ...p,
                            dimensions: { ...p.dimensions, height: v },
                          }))
                        }
                      />
                      {selectedPart.kind !== 'extrude_box' &&
                        selectedPart.kind !== 'chamfer_block' &&
                        selectedPart.kind !== 'bracket_l' &&
                        selectedPart.kind !== 'spur_gear' && (
                          <NumInput
                            label="Rayon ext. R"
                            value={selectedPart.dimensions.radius}
                            min={2}
                            max={300}
                            onChange={(v) =>
                              updateSelectedPart((p) => ({
                                ...p,
                                dimensions: { ...p.dimensions, radius: v },
                              }))
                            }
                          />
                        )}
                      {(selectedPart.kind === 'tube_bore' ||
                        selectedPart.kind === 'flange_ring' ||
                        selectedPart.kind === 'spur_gear' ||
                        selectedPart.kind === 'revolve_pulley' ||
                        selectedPart.kind === 'cone_taper') && (
                        <NumInput
                          label="Rayon int. Ri"
                          value={selectedPart.dimensions.innerRadius}
                          min={0}
                          max={280}
                          onChange={(v) =>
                            updateSelectedPart((p) => ({
                              ...p,
                              dimensions: { ...p.dimensions, innerRadius: v },
                            }))
                          }
                        />
                      )}
                      {selectedPart.kind === 'spur_gear' && (
                        <>
                          <NumInput
                            label="Nb dents Z"
                            value={selectedPart.dimensions.teeth}
                            min={6}
                            max={96}
                            onChange={(v) =>
                              updateSelectedPart((p) => ({
                                ...p,
                                dimensions: { ...p.dimensions, teeth: Math.round(v) },
                              }))
                            }
                          />
                          <NumInput
                            label="Module m"
                            value={selectedPart.dimensions.moduleMm}
                            min={0.5}
                            max={12}
                            step={0.5}
                            onChange={(v) =>
                              updateSelectedPart((p) => ({
                                ...p,
                                dimensions: { ...p.dimensions, moduleMm: v },
                              }))
                            }
                          />
                        </>
                      )}
                      {(selectedPart.kind === 'chamfer_block' ||
                        selectedPart.kind === 'flange_ring') && (
                        <>
                          <NumInput
                            label="Chanfrein"
                            value={selectedPart.dimensions.chamferMm}
                            min={0}
                            max={18}
                            step={0.5}
                            onChange={(v) =>
                              updateSelectedPart((p) => ({
                                ...p,
                                dimensions: { ...p.dimensions, chamferMm: v },
                              }))
                            }
                          />
                          <NumInput
                            label="Perçages"
                            value={selectedPart.dimensions.boltCount}
                            min={0}
                            max={16}
                            onChange={(v) =>
                              updateSelectedPart((p) => ({
                                ...p,
                                dimensions: { ...p.dimensions, boltCount: Math.round(v) },
                              }))
                            }
                          />
                        </>
                      )}
                    </div>
                  </div>

                  {/* Position & Rotation */}
                  <div className="space-y-2 rounded-xl border border-white/10 bg-black/35 p-2.5 font-mono text-[10px]">
                    <div className="text-[9.5px] font-bold uppercase text-cyan-300">
                      Position (X, Y, Z mm)
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['X', 'Y', 'Z'] as const).map((axis, i) => (
                        <NumInput
                          key={axis}
                          label={axis}
                          value={selectedPart.position[i]}
                          min={-400}
                          max={400}
                          onChange={(v) =>
                            updateSelectedPart((p) => {
                              const next: [number, number, number] = [...p.position];
                              next[i] = v;
                              return { ...p, position: next };
                            })
                          }
                        />
                      ))}
                    </div>
                    <div className="pt-1 text-[9.5px] font-bold uppercase text-amber-300">
                      Rotation (°)
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['Rx', 'Ry', 'Rz'] as const).map((axis, i) => (
                        <NumInput
                          key={axis}
                          label={axis}
                          value={selectedPart.rotationDeg[i]}
                          min={-180}
                          max={180}
                          step={5}
                          onChange={(v) =>
                            updateSelectedPart((p) => {
                              const next: [number, number, number] = [...p.rotationDeg];
                              next[i] = v;
                              return { ...p, rotationDeg: next };
                            })
                          }
                        />
                      ))}
                    </div>
                  </div>

                  {/* Pattern / Répétition */}
                  <div className="space-y-2 rounded-xl border border-white/10 bg-black/35 p-2.5 font-mono text-[10px]">
                    <div className="text-[9.5px] font-bold uppercase text-slate-300">
                      Répétition géométrique
                    </div>
                    <select
                      value={selectedPart.patternMode}
                      onChange={(e) =>
                        updateSelectedPart((p) => ({
                          ...p,
                          patternMode: e.target.value as 'none' | 'circular' | 'linear',
                        }))
                      }
                      className="w-full rounded border border-white/12 bg-black/60 px-2 py-1 text-white outline-none cursor-pointer"
                    >
                      <option value="none">Aucune (1×)</option>
                      <option value="circular">Circulaire</option>
                      <option value="linear">Linéaire (+X)</option>
                    </select>
                    {selectedPart.patternMode !== 'none' && (
                      <div className="grid grid-cols-2 gap-2">
                        <NumInput
                          label="Instances"
                          value={selectedPart.patternCount}
                          min={2}
                          max={12}
                          onChange={(v) =>
                            updateSelectedPart((p) => ({
                              ...p,
                              patternCount: Math.max(2, Math.min(12, Math.round(v))),
                            }))
                          }
                        />
                        {selectedPart.patternMode === 'circular' ? (
                          <NumInput
                            label="Rayon (mm)"
                            value={selectedPart.patternRadius}
                            min={10}
                            max={250}
                            onChange={(v) =>
                              updateSelectedPart((p) => ({ ...p, patternRadius: v }))
                            }
                          />
                        ) : (
                          <NumInput
                            label="Pas (mm)"
                            value={selectedPart.patternStep}
                            min={10}
                            max={250}
                            onChange={(v) =>
                              updateSelectedPart((p) => ({ ...p, patternStep: v }))
                            }
                          />
                        )}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <p className="py-8 text-center font-mono text-[11px] text-slate-400">
                  Sélectionnez une pièce dans la vue 3D ou dans l’arbre de conception.
                </p>
              )
            )}

            {rightTab === 'mass' && metrics && (
              <div className="space-y-3 font-mono text-[10.5px]">
                <div className="rounded-xl border border-emerald-400/25 bg-black/40 p-3 space-y-1.5">
                  <div className="text-[9.5px] font-bold uppercase text-emerald-300">
                    Propriétés massiques (Comlink)
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Masse totale :</span>
                    <strong className="text-white">{metrics.totalMassKg.toFixed(4)} kg</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Volume net :</span>
                    <strong className="text-emerald-300">{metrics.totalVolumeCm3} cm³</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Centre G (mm) :</span>
                    <strong className="text-cyan-200">
                      ({metrics.centerOfGravityMm.join(', ')})
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Ixx / Iyy / Izz :</span>
                    <strong className="text-amber-200">
                      {metrics.inertiaKgMm2.map((v) => v.toFixed(0)).join(' / ')}
                    </strong>
                  </div>
                  <div className="text-[9px] text-slate-500">
                    Unités inertie : kg·mm² · calculé en {metrics.computedInMs} ms
                  </div>
                </div>

                {physicsTelemetry && (
                  <div className="rounded-xl border border-white/10 bg-black/40 p-3 space-y-1">
                    <div className="text-[9.5px] font-bold uppercase text-amber-300">
                      Physique 3D ({physicsTelemetry.engine})
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Temps / Contacts :</span>
                      <span>
                        {physicsTelemetry.simTimeSec}s · {physicsTelemetry.activeContacts}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Ec / Ep (J) :</span>
                      <span>
                        {physicsTelemetry.kineticEnergyJ} / {physicsTelemetry.potentialEnergyJ}
                      </span>
                    </div>
                    <div className="text-[9px] text-slate-500">{physicsTelemetry.note}</div>
                  </div>
                )}

                <div className="rounded-xl border border-white/10 bg-black/40 p-3 space-y-1.5">
                  <div className="text-[9.5px] font-bold uppercase text-rose-300">
                    Détection d’interférences AABB
                  </div>
                  {metrics.interferences.length === 0 ? (
                    <div className="inline-flex items-center gap-1.5 text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Aucune collision détectée.
                    </div>
                  ) : (
                    metrics.interferences.map((hit, i) => (
                      <div
                        key={i}
                        className={`rounded-lg border p-2 text-[9.5px] ${
                          hit.severity === 'collision'
                            ? 'border-rose-500/45 bg-rose-950/40 text-rose-200'
                            : 'border-amber-400/40 bg-amber-950/35 text-amber-200'
                        }`}
                      >
                        <strong>{hit.partAName}</strong> ↔ <strong>{hit.partBName}</strong>
                        <div className="mt-0.5 text-[9px] opacity-85">
                          Pénétration {hit.penetrationMm} mm · ΔV = {hit.overlapVolumeCm3} cm³
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setRightTab('copilot');
                    void handleRunCopilot(undefined, 'Optimiser la masse et auditer les interférences');
                  }}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-500/15 py-2 font-bold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" /> Lancer audit &amp; allègement IA
                </button>
              </div>
            )}

            {rightTab === 'copilot' && (
              <div className="space-y-3">
                <form onSubmit={(e) => void handleRunCopilot(e)} className="space-y-2">
                  <label className="block font-mono text-[9.5px] font-bold uppercase text-emerald-300">
                    Copilote Multimodal SI-CAD (Zod v4)
                  </label>
                  <textarea
                    rows={3}
                    value={copilotPrompt}
                    onChange={(e) => setCopilotPrompt(e.target.value)}
                    placeholder="Décrivez une pièce ou une modification : ex. « Ajouter un réducteur à engrenages droits », « Ajouter une bride percée Ø92 », « Optimiser la masse »…"
                    className="w-full rounded-xl border border-emerald-400/30 bg-black/55 p-2.5 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-300"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <input
                      ref={imageInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        handleImageUpload(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => imageInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 font-mono text-[10px] text-slate-200 hover:border-amber-300 cursor-pointer"
                    >
                      <ImagePlus className="h-3.5 w-3.5 text-amber-300" />
                      {copilotImage ? 'Image prête' : 'Croquis / Plan'}
                    </button>
                    <button
                      type="submit"
                      disabled={copilotBusy || copilotPrompt.trim().length < 2}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#0e6b4a] to-[#179668] px-3 py-1.5 font-mono text-[10px] font-bold text-white disabled:opacity-50 cursor-pointer"
                    >
                      {copilotBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      Analyser
                    </button>
                  </div>
                  {copilotImage && (
                    <div className="flex items-center justify-between rounded-lg border border-amber-300/35 bg-black/45 p-1.5 font-mono text-[9.5px] text-amber-200">
                      <span className="truncate">{copilotImage.name}</span>
                      <button
                        type="button"
                        onClick={() => setCopilotImage(null)}
                        className="text-slate-400 hover:text-white cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </form>

                {copilotResult && (
                  <div className="space-y-2.5 border-t border-white/10 pt-2.5">
                    <div className="flex items-center justify-between font-mono text-[9px]">
                      <span
                        className={`rounded-full px-2 py-0.5 font-bold ${
                          copilotResult.mode === 'live-ai'
                            ? 'bg-emerald-500/25 text-emerald-200'
                            : 'bg-amber-500/20 text-amber-200'
                        }`}
                      >
                        {copilotResult.mode === 'live-ai'
                          ? `LIVE · ${copilotResult.model}`
                          : 'ANALYTIQUE LOCAL'}
                      </span>
                      <span className="text-slate-400">{copilotResult.latencyMs} ms</span>
                    </div>
                    <p className="text-[11.5px] leading-relaxed text-slate-200">
                      {copilotResult.data.summary}
                    </p>
                    {copilotResult.warning && (
                      <p role="status" className="rounded-lg border border-amber-300/25 bg-amber-400/10 px-2 py-1.5 text-[10px] leading-relaxed text-amber-200">
                        {copilotResult.warning}
                      </p>
                    )}

                    {copilotResult.data.proposedOperations.map((op) => {
                      const state = handledOps[op.id];
                      return (
                        <div
                          key={op.id}
                          className="rounded-xl border border-emerald-400/30 bg-black/50 p-2.5 space-y-1.5"
                        >
                          <div className="font-mono text-[9px] uppercase text-amber-300">
                            {op.tool}
                          </div>
                          <div className="text-xs font-bold text-white">{op.title}</div>
                          {op.rationale && (
                            <p className="text-[10.5px] text-slate-400">{op.rationale}</p>
                          )}
                          {state ? (
                            <div
                              className={`font-mono text-[9.5px] font-bold ${
                                state === 'approved' ? 'text-emerald-300' : state === 'noted' ? 'text-amber-200' : 'text-slate-400'
                              }`}
                            >
                              {state === 'approved'
                                ? '✓ Appliqué au modèle'
                                : state === 'rejected'
                                  ? '✕ Rejeté'
                                  : state === 'noted'
                                    ? 'Note consultée · modèle inchangé'
                                    : '⚠ Non appliqué · données invalides'}
                            </div>
                          ) : (
                            <div className="flex gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() => applyCopilotOp(op)}
                                className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-500/25 px-2 py-1 font-mono text-[9.5px] font-bold text-emerald-200 hover:bg-emerald-500/35 cursor-pointer"
                              >
                                <Check className="h-3 w-3" /> Approuver
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setHandledOps((prev) => ({ ...prev, [op.id]: 'rejected' }))
                                }
                                className="rounded-lg border border-white/15 px-2 py-1 font-mono text-[9.5px] text-slate-300 hover:text-white cursor-pointer"
                              >
                                Rejeter
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {copilotResult.data.warnings.length > 0 && (
                      <div className="rounded-lg border border-amber-400/25 bg-amber-950/25 p-2 font-mono text-[9.5px] text-amber-200/90">
                        {copilotResult.data.warnings.map((w, i) => (
                          <div key={i}>• {w}</div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* ═══ MODAL: AJOUTER CONTRAINTE / MATE ═══ */}
      {newMateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleCreateMate}
            className="w-full max-w-md space-y-4 rounded-2xl border border-emerald-400/40 bg-[#061511] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white">
                Nouvelle contrainte d’assemblage
              </h3>
              <button
                type="button"
                onClick={() => setNewMateOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 font-mono text-xs">
              <div>
                <label className="mb-1 block text-[10px] uppercase text-slate-400">
                  Type de contrainte / liaison ISO 3952
                </label>
                <select
                  value={mateType}
                  onChange={(e) => setMateType(e.target.value as CadMateType)}
                  className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-white"
                >
                  {Object.entries(CAD_MATE_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label} ({v.dof} DDL)
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[10px] uppercase text-slate-400">
                    Pièce A
                  </label>
                  <select
                    value={matePartA}
                    onChange={(e) => setMatePartA(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-black/60 px-2.5 py-2 text-white"
                  >
                    {parts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] uppercase text-slate-400">
                    Pièce B
                  </label>
                  <select
                    value={matePartB}
                    onChange={(e) => setMatePartB(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-black/60 px-2.5 py-2 text-white"
                  >
                    {parts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewMateOpen(false)}
                className="rounded-xl border border-white/15 px-4 py-2 text-xs text-slate-300 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="rounded-xl bg-gradient-to-r from-[#0e6b4a] to-[#179668] px-4 py-2 text-xs font-bold text-white cursor-pointer"
              >
                Créer contrainte
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

const NumInput: React.FC<{
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, step = 1, onChange }) => (
  <label className="block">
    <span className="text-[8.5px] text-slate-400">{label}</span>
    <input
      type="number"
      value={Number.isFinite(value) ? value : 0}
      min={min}
      max={max}
      step={step}
      onChange={(e) => {
        const n = Number(e.target.value);
        if (Number.isFinite(n)) {
          const clamped =
            min !== undefined && n < min ? min : max !== undefined && n > max ? max : n;
          onChange(clamped);
        }
      }}
      className="mt-0.5 w-full rounded-lg border border-white/12 bg-black/60 px-2 py-1 text-[11px] text-white outline-none focus:border-cyan-400"
    />
  </label>
);
