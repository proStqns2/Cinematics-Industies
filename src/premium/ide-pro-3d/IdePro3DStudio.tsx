import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { pageBackground } from '../../shared/pageBackground';
import type * as THREE from 'three';
import {
  AlertCircle,
  Bot,
  Box,
  Check,
  CheckCircle2,
  Code2,
  Download,
  FileCode2,
  Loader2,
  Play,
  RotateCcw,
  Send,
  Sliders,
  Sparkles,
  Terminal,
  Wrench,
  Workflow,
} from 'lucide-react';
import type { GeminiConfig } from '../../types/mecha';
import {
  ALL_IDE_CSHARP_TEMPLATES as IDE_CSHARP_TEMPLATES,
  IDE_PRO_STORAGE_KEY,
  IdeCopilotResponseZod,
  createInitialIdeFiles,
  type IdeConsoleLog,
  type IdeCopilotResponse,
  type IdeDiagnostic,
  type IdeFileName,
  type IdeParamDef,
  type IdePrimitiveCommand,
  type IdeVirtualFile,
} from './ideProSchema';
import { transpileAndExecuteCsharp } from './csharpMeshTranspiler';
import { IdeCodeEditor } from './IdeCodeEditor';
import {
  IdeViewport3D,
  buildIdeExportGroup,
  resolveIdeSolidsWithCsg,
  type IdeShaderMode,
  type IdeViewportMetrics,
} from './IdeViewport3D';
import { ResizableDock } from './ResizableDock';
import { BlenderTransformGizmo, type GizmoMode } from './BlenderTransformGizmo';
import {
  exportGroupToGlb,
  exportGroupToObj,
  exportGroupToStl,
  triggerFileDownload,
} from '../si-cad/cadGeometryBuilder';
import { computeExactMeshMassProps } from '../si-cad/csgBooleanEngine';
import { createCadPart, type CadFeaturePart } from '../si-cad/siCadSchema';
import { LatticeLoader } from '../../components/ui/LatticeLoader';
import {
  executeTrackedWorkflow,
  runWithEffectPipeline,
  type TemporalWorkflowCheckpoint,
} from '../shared/effectPipeline';
import { buildTransientProviderHeaders } from '../../engine/freeLlmGateway';

interface IdePro3DStudioProps {
  geminiConfig: GeminiConfig;
  brandLabel?: string;
  onSendToSiCad?: (parts: CadFeaturePart[], label: string) => void;
  onNotify: (msg: string) => void;
}

const CSHARP_API_SNIPPETS: Array<{ id: string; label: string; tag: string; snippet: string }> = [
  { id: 'box', label: 'AddBox (Prisme)', tag: 'Mesh', snippet: '        mb.AddBox(60, 14, 40, 0, 7, 0, "#38bdf8", "Plaque");' },
  { id: 'cyl', label: 'AddCylinder (Arbre)', tag: 'Mesh', snippet: '        mb.AddCylinder(14, 52, 0, 26, 0, "#94a3b8", "Arbre");' },
  { id: 'gear', label: 'AddGear (Engrenage)', tag: 'ISO', snippet: '        mb.AddGear(22, 2.5, 14, 7, 0, 18, 0, "#f59e0b", "Pignon");' },
  { id: 'flange', label: 'AddFlange (Bride)', tag: 'ISO', snippet: '        mb.AddFlange(40, 14, 10, 6, 0, 5, 0, "#cbd5e1", "Bride");' },
  { id: 'bolt', label: 'AddHexBolt (Vis H)', tag: 'ISO', snippet: '        mb.AddHexBolt(10, 38, 22, 19, 0, "#e2e8f0", "Vis_M10");' },
  { id: 'bearing', label: 'AddBearing (Roulement)', tag: 'ISO', snippet: '        mb.AddBearing(26, 12, 14, 0, 20, 0, "#94a3b8", "Roulement");' },
  { id: 'spring', label: 'AddSpring (Ressort)', tag: 'Mesh', snippet: '        mb.AddSpring(20, 3.0, 6, 68, 0, 34, 0, "#00f0ff", "Ressort");' },
  { id: 'poly', label: 'AddPolygon (Prisme N)', tag: 'Mesh', snippet: '        mb.AddPolygon(6, 22, 16, 0, 8, 0, "#818cf8", "EcrouHex");' },
  { id: 'csg_sub', label: 'BooleanSubtract (A − B)', tag: 'CSG', snippet: '        mb.BooleanSubtract("Plaque", "Arbre", "Plaque_Percee", "#00f0ff");' },
  { id: 'csg_uni', label: 'BooleanUnion (A ∪ B)', tag: 'CSG', snippet: '        mb.BooleanUnion("Plaque", "Bride", "Corps_Fusion", "#22d3ee");' },
  { id: 'csg_int', label: 'BooleanIntersect (A ∩ B)', tag: 'CSG', snippet: '        mb.BooleanIntersect("Plaque", "Arbre", "Intersection", "#a78bfa");' },
  {
    id: 'loop',
    label: 'Boucle circulaire (for)',
    tag: 'C#',
    snippet:
      '        for (int i = 0; i < 6; i++) {\n            double a = i * Math.PI * 2.0 / 6.0;\n            mb.AddHexBolt(6, 24, Math.Cos(a) * 28, 12, Math.Sin(a) * 28, "#cbd5e1", "B_" + i);\n        }',
  },
];

type BottomTab = 'console' | 'workflows' | 'params' | 'copilot';

const FILE_ORDER: IdeFileName[] = [
  'Generator.cs',
  'MeshBuilder.cs',
  'SceneViewport.ts',
  'Shaders.glsl',
  'ModelParams.json',
];

function nowStamp(): string {
  return new Date().toLocaleTimeString('fr-FR', { hour12: false });
}

export const IdePro3DStudio: React.FC<IdePro3DStudioProps> = ({
  geminiConfig,
  brandLabel = 'IDE PRO 3D',
  onSendToSiCad,
  onNotify,
}) => {
  const initialFiles = useMemo(() => {
    try {
      const raw = window.localStorage.getItem(IDE_PRO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Record<IdeFileName, IdeVirtualFile>>;
        const base = createInitialIdeFiles();
        for (const k of FILE_ORDER) {
          if (parsed[k]?.content && !base[k].readOnly) {
            base[k] = { ...base[k], content: parsed[k]!.content };
          }
        }
        return base;
      }
    } catch {
      // ignore storage errors
    }
    return createInitialIdeFiles();
  }, []);

  const [files, setFiles] = useState<Record<IdeFileName, IdeVirtualFile>>(initialFiles);
  const [activeFile, setActiveFile] = useState<IdeFileName>('Generator.cs');
  const [paramValues, setParamValues] = useState<Record<string, number>>({});
  const [paramDefs, setParamDefs] = useState<IdeParamDef[]>([]);
  const [commands, setCommands] = useState<IdePrimitiveCommand[]>([]);
  const [diagnostics, setDiagnostics] = useState<IdeDiagnostic[]>([]);
  const [compileMs, setCompileMs] = useState<number>(0);
  const [autoRun, setAutoRun] = useState(true);
  const [building, setBuilding] = useState(false);

  // Viewport options
  const [shaderMode, setShaderMode] = useState<IdeShaderMode>('pbr');
  const [showBboxes, setShowBboxes] = useState(false);
  const [showNormals, setShowNormals] = useState(false);
  const [viewportMetrics, setViewportMetrics] = useState<IdeViewportMetrics>({
    vertices: 0,
    triangles: 0,
    drawCalls: 0,
    parts: 0,
  });
  const sceneGroupRef = useRef<THREE.Group | null>(null);

  // Optional external .NET runner probe status
  const [runnerMode, setRunnerMode] = useState<'local-csharp-ast' | 'remote-dotnet'>('local-csharp-ast');
  const [dotnetConfigured, setDotnetConfigured] = useState(false);

  // Menus & Tabs
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [bottomTab, setBottomTab] = useState<BottomTab>('console');

  // Logs & Effect/Temporal Workflow Runs
  const [logs, setLogs] = useState<IdeConsoleLog[]>([]);
  const [workflowRuns, setWorkflowRuns] = useState<TemporalWorkflowCheckpoint[]>([]);

  // AI Copilot state
  const [copilotPrompt, setCopilotPrompt] = useState('');
  const [copilotBusy, setCopilotBusy] = useState(false);
  const [copilotRes, setCopilotRes] = useState<IdeCopilotResponse | null>(null);
  const [copilotApplied, setCopilotApplied] = useState(false);

  // ── Docks redimensionnables + Gizmo de transformation (style Blender) ──
  const [editorRatio, setEditorRatio] = useState(0.58);
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('translate');
  const [selectedMesh, setSelectedMesh] = useState<string>('');
  const [transformOverrides, setTransformOverrides] = useState<Record<string, Partial<IdePrimitiveCommand>>>({});
  const gizmoBaseRef = useRef<{
    pos: [number, number, number];
    rot: [number, number, number];
    scale: [number, number, number];
  } | null>(null);

  useEffect(() => {
    if (!commands.some((c) => c.name === selectedMesh)) {
      setSelectedMesh(commands[0]?.name ?? '');
    }
  }, [commands, selectedMesh]);

  const effectiveCommands = useMemo(
    () =>
      commands.map((c) =>
        transformOverrides[c.name] ? { ...c, ...transformOverrides[c.name] } : c
      ),
    [commands, transformOverrides]
  );

  const handleGizmoDrag = useCallback(
    (payload: { axis: 'x' | 'y' | 'z'; deltaPx: number; phase: 'start' | 'move' | 'end' }) => {
      const { axis, deltaPx, phase } = payload;
      if (phase === 'start') {
        const cmd = commands.find((c) => c.name === selectedMesh);
        if (!cmd) return;
        gizmoBaseRef.current = {
          pos: [...cmd.position],
          rot: [...cmd.rotationDeg],
          scale: cmd.scale ?? [1, 1, 1],
        };
        return;
      }
      if (phase === 'end' || !gizmoBaseRef.current || !selectedMesh) return;
      const base = gizmoBaseRef.current;
      const i = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
      const patch: Partial<IdePrimitiveCommand> = {};
      if (gizmoMode === 'translate') {
        const pos: [number, number, number] = [...base.pos];
        pos[i] = base.pos[i] + deltaPx * 0.3;
        patch.position = pos;
      } else if (gizmoMode === 'rotate') {
        const rot: [number, number, number] = [...base.rot];
        rot[i] = base.rot[i] + deltaPx * 0.6;
        patch.rotationDeg = rot;
      } else {
        const sc: [number, number, number] = [...base.scale];
        sc[i] = Math.max(0.1, base.scale[i] + deltaPx * 0.01);
        patch.scale = sc;
      }
      setTransformOverrides((prev) => ({
        ...prev,
        [selectedMesh]: { ...(prev[selectedMesh] ?? {}), ...patch },
      }));
    },
    [commands, gizmoMode, selectedMesh]
  );

  const resetSelectedTransform = useCallback(() => {
    if (!selectedMesh) return;
    setTransformOverrides((prev) => {
      const next = { ...prev };
      delete next[selectedMesh];
      return next;
    });
  }, [selectedMesh]);


  const appendLog = useCallback(
    (
      level: IdeConsoleLog['level'],
      source: IdeConsoleLog['source'],
      message: string
    ) => {
      setLogs((prev) => [
        ...prev.slice(-80),
        {
          id: `log-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          timestamp: nowStamp(),
          level,
          source,
          message,
        },
      ]);
    },
    []
  );

  // Persist user virtual files
  useEffect(() => {
    try {
      window.localStorage.setItem(IDE_PRO_STORAGE_KEY, JSON.stringify(files));
    } catch {
      // ignore quota error
    }
  }, [files]);

  // Check optional backend capabilities (/api/v1/premium/status)
  useEffect(() => {
    let active = true;
    void fetch('/api/v1/premium/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.modules) return;
        const hasDotnet = Boolean(data.modules.idePro3d?.dotnetRunnerConfigured);
        setDotnetConfigured(hasDotnet);
        setRunnerMode(hasDotnet ? 'remote-dotnet' : 'local-csharp-ast');
      })
      .catch(() => {
        // automatic local fallback — zero blocking error
      });
    return () => {
      active = false;
    };
  }, []);

  // Core build pipeline orchestrated through `Effect` + `Temporal`-compatible checkpoints
  const runBuild = useCallback(
    async (
      sourceCs: string,
      overrides: Record<string, number>,
      reason: 'auto' | 'manual' | 'template' = 'manual'
    ) => {
      setBuilding(true);
      const ctx: { compiled: ReturnType<typeof transpileAndExecuteCsharp> | null } = {
        compiled: null,
      };
      const run = await executeTrackedWorkflow({
        workflowType: 'ide3d-compile',
        context: ctx,
        steps: [
          {
            stepId: 'parse-params',
            label: '1. Validation C# & [Param]',
            timeoutMs: 4000,
            retries: 0,
            run: async () => {
              if (sourceCs.trim().length < 5) {
                throw new Error('Generator.cs est vide.');
              }
              return { summary: `${sourceCs.split('\n').length} lignes analysées` };
            },
          },
          {
            stepId: 'execute-csharp',
            label: dotnetConfigured ? '2. Runner .NET / Fallback AST' : '2. Transpileur AST C# + BVH-CSG',
            timeoutMs: 9000,
            retries: 0,
            run: async (c) => {
              if (dotnetConfigured) {
                try {
                  const resp = await fetch('/api/v1/ide3d/execute-csharp', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ code: sourceCs, params: overrides }),
                  });
                  if (resp.ok) {
                    const data = (await resp.json()) as {
                      mode?: string;
                      commands?: IdePrimitiveCommand[];
                      logs?: string[];
                    };
                    if (data.mode === 'remote-dotnet' && Array.isArray(data.commands)) {
                      c.compiled = {
                        ok: true,
                        params: transpileAndExecuteCsharp(sourceCs, overrides).params,
                        commands: data.commands,
                        diagnostics: [],
                        logs: Array.isArray(data.logs) ? data.logs : ['Exécuté via runner .NET externe.'],
                        compileMs: 0,
                        iterationsExecuted: data.commands.length,
                      };
                      return { summary: `${data.commands.length} solide(s) (.NET)`, fallback: false };
                    }
                  }
                } catch {
                  // Graceful fallback to local typed AST transpiler
                }
              }
              c.compiled = transpileAndExecuteCsharp(sourceCs, overrides);
              return {
                summary: `${c.compiled.commands.length} solide(s), ${c.compiled.diagnostics.length} diag.`,
                fallback: !dotnetConfigured,
              };
            },
          },
        ],
      });

      setBuilding(false);
      setWorkflowRuns((prev) => [run, ...prev.slice(0, 9)]);

      const compiled = ctx.compiled ?? transpileAndExecuteCsharp(sourceCs, overrides);
      setParamDefs(compiled.params);
      setDiagnostics(compiled.diagnostics);
      setCompileMs(compiled.compileMs);

      // Sync ModelParams.json quietly
      const mergedParams: Record<string, number> = {};
      for (const p of compiled.params) {
        mergedParams[p.name] =
          typeof overrides[p.name] === 'number' ? overrides[p.name] : p.defaultValue;
      }
      setFiles((prev) => {
        const nextJson = JSON.stringify(mergedParams, null, 2);
        if (prev['ModelParams.json'].content === nextJson) return prev;
        return {
          ...prev,
          'ModelParams.json': { ...prev['ModelParams.json'], content: nextJson },
        };
      });

      for (const line of compiled.logs) {
        appendLog('info', 'C#', `Console.WriteLine → ${line}`);
      }

      if (compiled.ok) {
        setCommands(compiled.commands);
        if (reason !== 'auto' || compiled.commands.length > 0) {
          appendLog(
            'ok',
            'Effect',
            `Build OK (${compiled.compileMs} ms) — ${compiled.commands.length} solide(s) Three.js généré(s) [${run.workflowId.slice(-8)}]`
          );
        }
      } else {
        const errs = compiled.diagnostics.filter((d) => d.severity === 'error');
        for (const err of errs) {
          appendLog('error', 'C#', `L${err.line}:C${err.column ?? 1} : ${err.message}`);
        }
        if (reason === 'manual') {
          setBottomTab('console');
          onNotify(`${errs.length} erreur(s) C# détectée(s) — voir la console.`);
        }
      }
    },
    [appendLog, dotnetConfigured, onNotify]
  );

  // Initial compile + debounced auto-run on C# edit or slider change
  useEffect(() => {
    if (!autoRun) return;
    const handle = window.setTimeout(() => {
      void runBuild(files['Generator.cs'].content, paramValues, 'auto');
    }, 280);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files['Generator.cs'].content, paramValues, autoRun]);

  // Also run once immediately on mount
  useEffect(() => {
    void runBuild(files['Generator.cs'].content, paramValues, 'template');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFileChange = (nextContent: string) => {
    setFiles((prev) => ({
      ...prev,
      [activeFile]: { ...prev[activeFile], content: nextContent },
    }));
    if (activeFile === 'ModelParams.json') {
      try {
        const parsed = JSON.parse(nextContent) as Record<string, unknown>;
        const nums: Record<string, number> = {};
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'number' && Number.isFinite(v)) nums[k] = v;
        }
        setParamValues(nums);
      } catch {
        // wait until valid JSON
      }
    }
  };

  const handleLoadTemplate = (tplId: string) => {
    const tpl = IDE_CSHARP_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    setTemplateMenuOpen(false);
    setParamValues({});
    setActiveFile('Generator.cs');
    setFiles((prev) => ({
      ...prev,
      'Generator.cs': { ...prev['Generator.cs'], content: tpl.code },
    }));
    appendLog('info', 'Runner', `Modèle paramétrique chargé : ${tpl.label}`);
    void runBuild(tpl.code, {}, 'template');
    onNotify(`Modèle C# « ${tpl.label} » chargé.`);
  };

  const handleExport = async (kind: 'glb' | 'stl' | 'obj' | 'json') => {
    setExportMenuOpen(false);
    if (kind === 'json') {
      triggerFileDownload(
        JSON.stringify(
          {
            generatorCs: files['Generator.cs'].content,
            shadersGlsl: files['Shaders.glsl'].content,
            params: paramValues,
            commands,
          },
          null,
          2
        ),
        'si_ide_pro_3d_model.json',
        'application/json'
      );
      appendLog('ok', 'Three.js', 'Export si_ide_pro_3d_model.json téléchargé.');
      return;
    }
    const group = buildIdeExportGroup(commands);
    if (kind === 'glb') {
      await exportGroupToGlb(group, 'si_ide_pro_3d.glb');
      appendLog('ok', 'Three.js', 'Export glTF/GLB (si_ide_pro_3d.glb) téléchargé.');
    } else if (kind === 'stl') {
      exportGroupToStl(group, 'si_ide_pro_3d.stl', true);
      appendLog('ok', 'Three.js', 'Export STL binaire (si_ide_pro_3d.stl) téléchargé.');
    } else {
      exportGroupToObj(group, 'si_ide_pro_3d.obj');
      appendLog('ok', 'Three.js', 'Export Wavefront OBJ (si_ide_pro_3d.obj) téléchargé.');
    }
    onNotify(`Modèle 3D exporté en .${kind.toUpperCase()}.`);
  };

  const handleRunCopilot = async (mode: 'generate' | 'fix' | 'params', overridePrompt?: string) => {
    const prompt = (
      overridePrompt ??
      (mode === 'fix'
        ? 'Corriger automatiquement les erreurs de syntaxe C# détectées'
        : mode === 'params'
          ? 'Ajouter des curseurs [Param] paramétriques propres à ce modèle C#'
          : copilotPrompt)
    ).trim();
    if (prompt.length < 2) return;

    setCopilotBusy(true);
    setCopilotApplied(false);
    setBottomTab('copilot');

    const headers = await buildTransientProviderHeaders(
      geminiConfig.apiKey.trim() || undefined
    );

    const diagList = diagnostics
      .filter((d) => d.severity === 'error')
      .map((d) => `L${d.line}: ${d.message}`);

    const res = await runWithEffectPipeline(
      async () => {
        const resp = await fetch('/api/v1/ide3d/copilot', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({
            prompt,
            activeFile,
            language: files[activeFile].language,
            currentCode: files[activeFile].content,
            diagnostics: diagList,
            providerPreference: 'auto',
          }),
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const json = await resp.json();
        const checked = IdeCopilotResponseZod.safeParse(json);
        if (!checked.success) throw new Error('Schéma Zod Copilote IDE invalide.');
        return checked.data;
      },
      { label: 'ide3d-copilot', timeoutMs: 22000, retries: 1 }
    );

    setCopilotBusy(false);
    if (res.ok && res.value) {
      setCopilotRes(res.value);
      appendLog('ok', 'Copilot', `${res.value.mode} (${res.value.model}) : proposition prête.`);
    } else {
      appendLog('warn', 'Copilot', 'Copilote indisponible — l’éditeur C# reste 100 % opérationnel.');
      onNotify('Copilote IDE indisponible (mode local actif).');
    }
  };

  const applyCopilotCode = () => {
    const nextCode = copilotRes?.data.updatedCode;
    if (!nextCode) return;
    const rawTarget = copilotRes.data.targetFile;
    const target: IdeFileName =
      rawTarget === 'Shaders.glsl' || rawTarget === 'SceneViewport.ts' || rawTarget === 'ModelParams.json'
        ? rawTarget
        : 'Generator.cs';
    setActiveFile(target);
    setFiles((prev) => ({
      ...prev,
      [target]: { ...prev[target], content: nextCode },
    }));
    setCopilotApplied(true);
    if (target === 'Generator.cs') {
      setParamValues({});
      void runBuild(nextCode, {}, 'manual');
    }
    onNotify(`Code ${target} approuvé et appliqué !`);
  };

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const currentFile = files[activeFile];

  const handleSceneReady = useCallback((g: THREE.Group | null) => {
    sceneGroupRef.current = g;
  }, []);

  return (
    <div className="space-y-3.5 text-slate-100" style={pageBackground('/backgrounds/bg-ide-pro-3d.png')}>
      {/* ═══ TOP IDE PRO 3D TOOLBAR ═══ */}
      <div className="rounded-2xl border border-cyan-400/35 bg-[#05110e]/88 p-3.5 shadow-[0_16px_48px_-14px_rgba(0,0,0,0.8)] backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-300/60 bg-cyan-400/15 px-2.5 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.2em] text-cyan-200">
              <Code2 className="h-3 w-3" /> PREMIUM · {brandLabel}
            </span>
            <h2 className="font-display text-sm font-bold text-white sm:text-base">
              Générateur 3D C# &amp; Three.js
            </h2>
            <span className="hidden rounded-full border border-white/12 bg-black/45 px-2 py-0.5 font-mono text-[9.5px] text-emerald-200 md:inline">
              {runnerMode === 'remote-dotnet'
                ? 'Runner .NET distant'
                : 'AST C# local (0 eval)'}{' '}
              · Effect + Temporal
            </span>
            <button
              type="button"
              onClick={() => setActiveFile('MeshBuilder.cs')}
              className="rounded-full border border-violet-300/25 bg-violet-300/5 px-2 py-0.5 font-mono text-[9px] text-violet-200 hover:bg-violet-300/10"
              title="Afficher la référence intégrée du sous-ensemble C# et ses limites"
            >
              API &amp; limites C#
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
            <button
              type="button"
              onClick={() => void runBuild(files['Generator.cs'].content, paramValues, 'manual')}
              disabled={building}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/65 bg-gradient-to-r from-[#0e6b4a] to-[#179668] px-3 py-1.5 font-bold text-white shadow hover:brightness-110 cursor-pointer"
              title="Compiler C# et générer les BufferGeometry Three.js (Ctrl+Entrée)"
            >
              {building ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>Exécuter (Ctrl+↵)</span>
            </button>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/12 bg-black/40 px-2.5 py-1.5 text-slate-200">
              <input
                type="checkbox"
                checked={autoRun}
                onChange={(e) => setAutoRun(e.target.checked)}
                className="accent-emerald-400"
              />
              <span>Auto</span>
            </label>

            {/* Real C# MeshBuilder + CSG API Snippet Palette (inserts directly into Build()) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setTemplateMenuOpen((v) => !v);
                  setExportMenuOpen(false);
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-[#00F0FF]/35 bg-[#00F0FF]/10 px-2.5 py-1.5 font-semibold text-[#00F0FF] hover:bg-[#00F0FF]/20 cursor-pointer"
                title="Insérer un appel C# MeshBuilder ou booléen CSG dans Generator.cs"
              >
                <FileCode2 className="h-3.5 w-3.5" />
                <span>+ API C# / CSG ▾</span>
              </button>
              {templateMenuOpen && (
                <div className="absolute right-0 top-10 z-40 max-h-80 w-72 space-y-1 overflow-y-auto rounded-2xl border border-[#00F0FF]/35 bg-[#050812]/96 p-2 shadow-2xl backdrop-blur-2xl">
                  <div className="px-2 py-1 font-mono text-[9px] font-bold uppercase tracking-wider text-slate-400">
                    Insérer dans Build(mb)
                  </div>
                  {CSHARP_API_SNIPPETS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        const src = files['Generator.cs'].content;
                        const lastBrace = src.lastIndexOf('}');
                        const buildClose = lastBrace > 0 ? src.lastIndexOf('}', lastBrace - 1) : -1;
                        const insertAt = buildClose > 0 ? buildClose : src.length;
                        const nextCode = `${src.slice(0, insertAt)}${item.snippet}\n${src.slice(insertAt)}`;
                        setFiles((prev) => ({
                          ...prev,
                          'Generator.cs': { ...prev['Generator.cs'], content: nextCode },
                        }));
                        setActiveFile('Generator.cs');
                        setTemplateMenuOpen(false);
                        void runBuild(nextCode, paramValues, 'manual');
                        onNotify(`Instruction ${item.label} insérée & compilée.`);
                      }}
                      className="flex w-full items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.03] px-2.5 py-1.5 text-left transition hover:border-[#00F0FF]/50 hover:bg-[#00F0FF]/10 cursor-pointer"
                    >
                      <span className="text-[10.5px] font-semibold text-white">{item.label}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[8px] font-bold ${
                          item.tag === 'CSG'
                            ? 'bg-violet-500/25 text-violet-200'
                            : item.tag === 'ISO'
                              ? 'bg-amber-500/20 text-amber-200'
                              : 'bg-cyan-500/20 text-cyan-200'
                        }`}
                      >
                        {item.tag}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Direct 3D Handoff: IDE Pro 3D → SI-CAD */}
            {onSendToSiCad && (
              <button
                type="button"
                disabled={commands.length === 0}
                onClick={() => {
                  const solids = resolveIdeSolidsWithCsg(commands);
                  const cadParts: CadFeaturePart[] = solids.map((s, idx) => {
                    const ni = s.geometry.index ? s.geometry.toNonIndexed() : s.geometry;
                    const posArr = Array.from(ni.getAttribute('position').array as Float32Array);
                    const stats = computeExactMeshMassProps(ni);
                    if (ni !== s.geometry) ni.dispose();
                    s.geometry.dispose();
                    const base = createCadPart('extrude_box', {
                      name: s.name || `IDE_Solid_${idx + 1}`,
                      position: s.position,
                    });
                    return {
                      ...base,
                      kind: 'csg_result',
                      rotationDeg: s.rotationDeg,
                      customColor: s.color,
                      featureOrigin: 'ide3d',
                      csgData: {
                        op: 'union',
                        sourceAName: 'IDE Pro 3D',
                        sourceBName: s.name,
                        positions: posArr,
                        triangles: stats.triangles,
                        volumeMm3: Math.round(stats.volumeMm3 * 10) / 10,
                        surfaceAreaMm2: Math.round(stats.surfaceAreaMm2 * 10) / 10,
                      },
                      notes: `Importé depuis IDE Pro 3D (${stats.triangles} tris)`,
                    };
                  });
                  onSendToSiCad(cadParts, 'Generator.cs');
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-violet-400/45 bg-violet-500/15 px-2.5 py-1.5 font-semibold text-violet-200 hover:bg-violet-500/25 disabled:opacity-35 cursor-pointer"
                title="Exporter la géométrie CSG en scène native .sicad.json pour SI-CAD"
              >
                <Box className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">Export → SI-CAD</span>
              </button>
            )}

            {/* Export 3D dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setExportMenuOpen((v) => !v);
                  setTemplateMenuOpen(false);
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-amber-300/45 bg-amber-500/12 px-2.5 py-1.5 font-semibold text-amber-200 hover:bg-amber-500/22 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Exporter 3D ▾</span>
              </button>
              {exportMenuOpen && (
                <div className="absolute right-0 top-10 z-40 w-48 space-y-1 rounded-2xl border border-amber-300/35 bg-[#061410]/96 p-1.5 shadow-2xl">
                  {(
                    [
                      ['glb', 'glTF Binaire (.glb)'],
                      ['stl', 'Maillage 3D (.stl)'],
                      ['obj', 'Wavefront (.obj)'],
                      ['json', 'Projet IDE (.json)'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => void handleExport(k)}
                      className="block w-full rounded-lg px-2.5 py-1.5 text-left text-slate-100 hover:bg-emerald-500/20 cursor-pointer"
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {errorCount > 0 && (
              <button
                type="button"
                onClick={() => void handleRunCopilot('fix')}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-400/60 bg-rose-500/20 px-2.5 py-1.5 font-bold text-rose-200 hover:bg-rose-500/30 cursor-pointer"
              >
                <Wrench className="h-3.5 w-3.5" /> Corriger ({errorCount})
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                const fresh = createInitialIdeFiles();
                setFiles(fresh);
                setParamValues({});
                setActiveFile('Generator.cs');
                void runBuild(fresh['Generator.cs'].content, {}, 'manual');
                onNotify('Workspace IDE Pro 3D réinitialisé.');
              }}
              className="rounded-xl border border-white/12 bg-white/5 p-1.5 text-slate-300 hover:text-rose-200 cursor-pointer"
              title="Nouveau projet vierge"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* ═══ SPLIT VIEW: MULTI-FILE MONACO EDITOR + THREE.JS VIEWPORT ═══ */}
      <ResizableDock
        direction="horizontal"
        ratio={editorRatio}
        onRatioChange={setEditorRatio}
        min={0.32}
        max={0.8}
        className="h-[460px] gap-3.5 xl:h-[520px]"
        firstClassName="h-full"
        secondClassName="h-full"
      >
        {/* LEFT 7 COLS: FILE TABS + MONACO EDITOR */}
        <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-emerald-400/25 bg-[#060d12]/95 shadow-xl">
          <div className="flex items-center gap-1 overflow-x-auto border-b border-white/10 bg-[#040a0e] px-2 py-1.5 font-mono text-[10.5px]">
            {FILE_ORDER.map((name) => {
              const active = name === activeFile;
              const ro = files[name].readOnly;
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => setActiveFile(name)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 transition cursor-pointer ${
                    active
                      ? 'border-emerald-400/60 bg-emerald-500/20 font-bold text-white'
                      : 'border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      name.endsWith('.cs')
                        ? 'bg-emerald-400'
                        : name.endsWith('.ts')
                          ? 'bg-sky-400'
                          : name.endsWith('.glsl')
                            ? 'bg-amber-400'
                            : 'bg-purple-400'
                    }`}
                  />
                  <span>{name}</span>
                  {ro && <span className="text-[8.5px] text-slate-500">API</span>}
                </button>
              );
            })}
          </div>
          <div className="min-h-0 flex-1">
            <IdeCodeEditor
              filename={currentFile.name}
              language={currentFile.language}
              value={currentFile.content}
              readOnly={currentFile.readOnly}
              errorLines={
                currentFile.name === 'Generator.cs'
                  ? diagnostics.filter((d) => d.severity === 'error').map((d) => d.line)
                  : []
              }
              diagnostics={currentFile.name === 'Generator.cs' ? diagnostics : []}
              onChange={handleFileChange}
              onRunShortcut={() =>
                void runBuild(files['Generator.cs'].content, paramValues, 'manual')
              }
            />
          </div>
          {/* Editor Telemetry Status Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-[#04070e] px-3 py-1 font-mono text-[9.5px] text-slate-400">
            <div className="flex items-center gap-3">
              {building ? (
                <LatticeLoader
                  label="Compilation C#"
                  pattern="orbit"
                  cellSize={3.5}
                  gap={1.5}
                  fontSize={10}
                  color="#00F0FF"
                  glow
                />
              ) : errorCount === 0 ? (
                <span className="inline-flex items-center gap-1 text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" /> 0 erreur
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-bold text-rose-400">
                  <AlertCircle className="h-3 w-3" /> {errorCount} erreur(s)
                </span>
              )}
              <span>Build : {compileMs} ms</span>
              <span>{paramDefs.length} [Param]</span>
            </div>
            <div className="flex items-center gap-3">
              <span>{viewportMetrics.vertices.toLocaleString()} vtx</span>
              <span>{viewportMetrics.triangles.toLocaleString()} tris</span>
              <span>{viewportMetrics.drawCalls} DC</span>
            </div>
          </div>
        </div>

        {/* RIGHT 5 COLS: THREE.JS VIEWPORT + LIVE [PARAM] QUICK BAR */}
        <div className="flex h-full flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-white/10 bg-[#05110e]/85 px-2.5 py-1.5 font-mono text-[9.5px] backdrop-blur-xl">
            <div className="flex items-center gap-1">
              {(
                [
                  ['pbr', 'PBR'],
                  ['wireframe', 'Filaire'],
                  ['custom_glsl', 'GLSL Custom'],
                ] as const
              ).map(([m, lbl]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setShaderMode(m)}
                  className={`rounded-md px-2 py-0.5 transition cursor-pointer ${
                    shaderMode === m
                      ? 'bg-amber-400/25 font-bold text-amber-200'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 text-slate-300">
              <label className="inline-flex cursor-pointer items-center gap-1">
                <input
                  type="checkbox"
                  checked={showBboxes}
                  onChange={(e) => setShowBboxes(e.target.checked)}
                  className="accent-cyan-400"
                />
                BBox
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1">
                <input
                  type="checkbox"
                  checked={showNormals}
                  onChange={(e) => setShowNormals(e.target.checked)}
                  className="accent-amber-400"
                />
                Normales
              </label>
            </div>
          </div>

          <div className="ide-gizmo-toolbar flex flex-wrap items-center gap-1.5 rounded-xl border border-emerald-400/25 bg-[#05110e]/85 px-2.5 py-1.5 font-mono text-[9.5px] backdrop-blur-xl">
            <div className="flex items-center gap-1">
              {(['translate', 'rotate', 'scale'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setGizmoMode(m)}
                  className={`rounded-md px-2 py-0.5 transition cursor-pointer ${
                    gizmoMode === m
                      ? 'bg-emerald-500/30 font-bold text-emerald-100'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title={`Mode gizmo : ${m}`}
                >
                  {m === 'translate' ? '↔ Dépl.' : m === 'rotate' ? '⟳ Rotat.' : '⤢ Échelle'}
                </button>
              ))}
            </div>
            <span className="h-3.5 w-px bg-white/15" />
            <label className="inline-flex items-center gap-1 text-slate-300">
              Objet
              <select
                value={selectedMesh}
                onChange={(e) => setSelectedMesh(e.target.value)}
                className="rounded-md border border-white/15 bg-[#05080c] px-1.5 py-0.5 text-slate-100 outline-none"
              >
                {commands.map((c) => (
                  <option key={c.name} value={c.name}>{c.name}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={resetSelectedTransform}
              className="rounded-md px-2 py-0.5 text-slate-300 hover:bg-white/10 cursor-pointer"
              title="Réinitialiser la transformation de l'objet sélectionné"
            >
              Réinit.
            </button>
          </div>

          <div className="relative min-h-0 flex-1">
            <IdeViewport3D
              commands={effectiveCommands}
              customFragmentGlsl={files['Shaders.glsl'].content}
              shaderMode={shaderMode}
              showBboxes={showBboxes}
              showNormals={showNormals}
              onSceneGroupReady={handleSceneReady}
              onMetricsChange={setViewportMetrics}
              onGlslError={(err) => {
                if (err) appendLog('error', 'Three.js', `GLSL: ${err.split('\n')[0] || err}`);
              }}
            />
            {selectedMesh && (
              <div className="ide-gizmo-overlay">
                <BlenderTransformGizmo mode={gizmoMode} onDrag={handleGizmoDrag} />
              </div>
            )}
          </div>
        </div>
      </ResizableDock>

      {/* ═══ BOTTOM DOCK: CONSOLE | CURSEURS [PARAM] | WORKFLOWS EFFECT/TEMPORAL | COPILOT IA ═══ */}
      <div className="overflow-hidden rounded-2xl border border-emerald-400/22 bg-[#05110e]/88 backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/45 px-3 py-1.5 font-mono text-[10px]">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                ['console', `Console (${logs.length})`, Terminal],
                ['params', `Curseurs [Param] (${paramDefs.length})`, Sliders],
                ['workflows', `Effect / Temporal (${workflowRuns.length})`, Workflow],
                ['copilot', 'Copilote IA C# / Three.js', Bot],
              ] as const
            ).map(([id, lbl, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setBottomTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
                  bottomTab === id
                    ? 'bg-emerald-500/28 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span>{lbl}</span>
              </button>
            ))}
          </div>
          {bottomTab === 'console' && (
            <button
              type="button"
              onClick={() => setLogs([])}
              className="text-[9.5px] text-slate-400 hover:text-white cursor-pointer"
            >
              Effacer logs
            </button>
          )}
        </div>

        <div className="max-h-52 min-h-[140px] overflow-y-auto p-3">
          {bottomTab === 'console' && (
            <div className="space-y-1 font-mono text-[10.5px]">
              {logs.length === 0 ? (
                <p className="text-slate-500">Aucun log d’exécution pour le moment.</p>
              ) : (
                logs.map((l) => (
                  <div key={l.id} className="flex items-start gap-2">
                    <span className="shrink-0 text-slate-500">[{l.timestamp}]</span>
                    <span className="shrink-0 rounded bg-white/8 px-1.5 text-[9px] text-cyan-200">
                      {l.source}
                    </span>
                    <span
                      className={
                        l.level === 'error'
                          ? 'text-rose-300'
                          : l.level === 'warn'
                            ? 'text-amber-200'
                            : l.level === 'ok'
                              ? 'text-emerald-200'
                              : 'text-slate-300'
                      }
                    >
                      {l.message}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {bottomTab === 'params' && (
            paramDefs.length === 0 ? (
              <p className="font-mono text-[11px] text-slate-400">
                Ajoutez des attributs{' '}
                <code className="text-emerald-300">
                  [Param(&quot;Label&quot;, min, max, step)] public double Nom = 40;
                </code>{' '}
                dans <code>Generator.cs</code> pour générer des curseurs temps réel.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {paramDefs.map((p) => {
                  const val =
                    typeof paramValues[p.name] === 'number'
                      ? paramValues[p.name]
                      : p.defaultValue;
                  return (
                    <label
                      key={p.name}
                      className="rounded-xl border border-white/10 bg-black/40 p-2.5 font-mono text-[10px]"
                    >
                      <div className="flex justify-between gap-2 text-slate-200">
                        <span className="truncate">{p.label}</span>
                        <strong className="text-amber-200">{val}</strong>
                      </div>
                      <input
                        type="range"
                        min={p.min}
                        max={p.max}
                        step={p.step}
                        value={val}
                        onChange={(e) =>
                          setParamValues((prev) => ({
                            ...prev,
                            [p.name]: Number(e.target.value),
                          }))
                        }
                        className="mt-1.5 h-1.5 w-full accent-[#20B879] cursor-pointer"
                      />
                      <div className="mt-0.5 flex justify-between text-[8.5px] text-slate-500">
                        <span>{p.min}</span>
                        <span>{p.name}</span>
                        <span>{p.max}</span>
                      </div>
                    </label>
                  );
                })}
              </div>
            )
          )}

          {bottomTab === 'workflows' && (
            <div className="space-y-2 font-mono text-[10px]">
              {workflowRuns.length === 0 ? (
                <p className="text-slate-400">Aucun workflow Effect/Temporal enregistré.</p>
              ) : (
                workflowRuns.map((w) => (
                  <div
                    key={w.workflowId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/40 px-3 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[8.5px] font-bold ${
                          w.status === 'completed'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {w.status.toUpperCase()}
                      </span>
                      <span className="text-white">{w.workflowId}</span>
                      <span className="text-slate-400">({w.engine})</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[9px] text-slate-300">
                      {w.steps.map((cp) => (
                        <span
                          key={cp.stepId}
                          className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5"
                        >
                          {cp.label}: {cp.durationMs}ms
                        </span>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {bottomTab === 'copilot' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={copilotPrompt}
                  onChange={(e) => setCopilotPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleRunCopilot('generate');
                  }}
                  placeholder="Demandez un modèle C# 3D (ex: « Générer un bras robotisé 3R », « Un ressort d'amortisseur », « Un réducteur à engrenages »)…"
                  className="min-w-[240px] flex-1 rounded-xl border border-emerald-400/35 bg-black/55 px-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-300"
                />
                <button
                  type="button"
                  disabled={copilotBusy || copilotPrompt.trim().length < 2}
                  onClick={() => void handleRunCopilot('generate')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0e6b4a] to-[#179668] px-3 py-2 font-mono text-[10px] font-bold text-white disabled:opacity-50 cursor-pointer"
                >
                  {copilotBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Générer C#
                </button>
                <button
                  type="button"
                  disabled={copilotBusy}
                  onClick={() => void handleRunCopilot('params')}
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-300/45 bg-amber-500/12 px-2.5 py-2 font-mono text-[10px] text-amber-200 cursor-pointer"
                >
                  <Sparkles className="h-3 w-3" /> + [Param]
                </button>
                <button
                  type="button"
                  disabled={copilotBusy}
                  onClick={() => void handleRunCopilot('fix')}
                  className="inline-flex items-center gap-1 rounded-xl border border-cyan-400/45 bg-cyan-500/12 px-2.5 py-2 font-mono text-[10px] text-cyan-200 cursor-pointer"
                >
                  <Wrench className="h-3 w-3" /> Auto-fix
                </button>
              </div>

              {copilotRes && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-400/35 bg-black/50 p-3">
                  <div className="space-y-1 text-xs">
                    <div className="font-mono text-[9.5px] text-amber-200">
                      {copilotRes.mode === 'live-ai'
                        ? `IA LIVE · ${copilotRes.model}`
                        : 'GÉNÉRATEUR C# LOCAL (REPLI)'}{' '}
                      · {copilotRes.latencyMs} ms
                    </div>
                    <p className="text-slate-200">{copilotRes.data.summary}</p>
                  </div>
                  {copilotRes.data.updatedCode && (
                    <button
                      type="button"
                      disabled={copilotApplied}
                      onClick={applyCopilotCode}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/28 px-3.5 py-2 font-mono text-[10px] font-bold text-emerald-100 ring-1 ring-emerald-400/50 hover:bg-emerald-500/40 disabled:opacity-60 cursor-pointer"
                    >
                      {copilotApplied ? (
                        <>
                          <Check className="h-3.5 w-3.5" /> Appliqué
                        </>
                      ) : (
                        <>
                          <Box className="h-3.5 w-3.5" /> Approuver &amp; Compiler
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
