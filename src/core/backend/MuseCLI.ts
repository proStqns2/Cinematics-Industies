/**
 * ============================================================================
 * SI-STUDIO CORE — MUSE CLI REAL COMMAND ROUTER (ÉTAPE 1)
 * Développement de RYAD YAZIDI
 *
 * Connected directly to:
 *  - `useSIStudioStore` (Zustand + Zundo temporal undo/redo)
 *  - Real kinematic FMD solver (`solveKinematics` + `solveCustomJointPositions`)
 *  - Real SysML v1.6 bridge (`syncIsoMechanismIntoSysml` + `runSysMLQualityAudit`)
 *  - Real TIPE jury synthesis (`generateTipeSynthesis`)
 *  - Real multi-format export (`--step`, `--svg`, `--xmi`, `--pdf`, `--json`,
 *    `--cadquery`, `--md`, `--mermaid`)
 *  - Real Multi-Work collaboration (`liveCollabService`)
 *  - Real offline-first persistence (`persistenceManager` IndexedDB + Supabase)
 *  - Real Express 5 REST API (`/api/v1/*`)
 *
 * Strict tokenizer with zero dynamic code execution and zero mocked metrics.
 * ========================================================================== */

import type {
  GeminiConfig,
  MechaProject,
  MechanicalAnalysis,
  SysMLAuditReport,
  WorkshopId,
} from '../../types/mecha';
import { computeHealthMetrics, computeMechanicalAnalysis } from '../../utils/mechanicalCalc';
import { runSysMLQualityAudit } from '../../engine/sysmlAuditor';
import { generateTipeSynthesis, generateStructuredCadJson, openPrintableTipeSheet } from '../../engine/cadExportEngine';
import { exportUnifiedSysml } from '../../sysml/sysmlModelAdapter';
import { openPrintableReport } from '../../engine/exportEngine';
import { liveCollabService } from '../../services/liveCollabService';
import { serializeProjectToXmi25 } from '../store/siProjectSchema';
import { useSIStudioStore } from '../store/useSIStudioStore';
import { persistenceManager } from './persistenceManager';
import { buildTransientProviderHeaders } from '../../engine/freeLlmGateway';

/* ── Public Types ───────────────────────────────────────────────────────── */

export interface MuseCliOutputLine {
  kind: 'cmd' | 'out' | 'ok' | 'warn' | 'err';
  text: string;
}

export interface MuseCliContext {
  project?: MechaProject;
  analysis?: MechanicalAnalysis;
  auditReport?: SysMLAuditReport;
  geminiConfig?: GeminiConfig;
  onSelectWorkshop?: (workshop: WorkshopId) => void;
  onOpenAdvancedModeling?: (subTab?: 'simlab' | 'ide3d') => void;
  onOpenApiModal?: () => void;
  onRunSparkPrompt?: (prompt: string) => void;
  onApplyProject?: (project: MechaProject, reason?: string) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onSaveCloud?: () => Promise<void> | void;
  /** Optional custom fetch override (useful for unit tests) */
  fetchImpl?: typeof fetch;
  /** Optional download override (prevents DOM access in headless tests) */
  downloadImpl?: (filename: string, content: string, mime: string) => void;
}

export interface MuseCliExecutionResult {
  lines: MuseCliOutputLine[];
  clearTerminal?: boolean;
  exitCode: number;
  command: string;
  exportedArtifact?: { filename: string; mime: string; bytes: number; content: string };
}

/* ── Safe Shell-Style Tokenizer (quotes preserved, zero eval) ───────────── */

export function tokenizeMuseCommand(raw: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
      continue;
    }
    current += ch;
  }
  if (current.length > 0) tokens.push(current);
  return tokens;
}

function getFlagValue(tokens: string[], flag: string): string | null {
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (t === flag && i + 1 < tokens.length) return tokens[i + 1];
    if (t.startsWith(`${flag}=`)) return t.slice(flag.length + 1);
  }
  return null;
}

function hasFlag(tokens: string[], flag: string): boolean {
  return tokens.some((t) => t === flag || t.startsWith(`${flag}=`));
}

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'si-studio-project'
  );
}

function triggerBrowserDownload(filename: string, content: string, mime: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Generates a deterministic ISO-10303-21 STEP AP214 file locally whenever the Express
 * server is unreachable or the project contains ISO kinematic solids directly.
 */
function buildDeterministicStepAp214(project: MechaProject): string {
  const ts = new Date().toISOString().replace(/\.\d+Z$/, '');
  const safeName = project.name.replace(/'/g, ' ').slice(0, 60);
  const lines = [
    'ISO-10303-21;',
    'HEADER;',
    `FILE_DESCRIPTION(('SI-STUDIO ISO 3952 Assembly — ${safeName}'),'2;1');`,
    `FILE_NAME('${slugify(project.name)}.step','${ts}',('RYAD YAZIDI'),('SI-STUDIO V12'),'SI-STUDIO Kernel','SI-STUDIO 12.0','');`,
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));",
    'ENDSEC;',
    'DATA;',
    "#10=APPLICATION_CONTEXT('automotive design');",
    "#11=APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2001,#10);",
    `#20=PRODUCT_CONTEXT('',#10,'mechanical');`,
    `#21=PRODUCT('${slugify(project.name)}','${safeName}','Solids=${project.solids.length} Joints=${project.joints.length}',(#20));`,
    '#22=PRODUCT_DEFINITION_FORMATION(\'1.0\',\'SI-STUDIO Export\',#21);',
    '#23=PRODUCT_DEFINITION_CONTEXT(\'part definition\',#10,\'design\');',
    '#24=PRODUCT_DEFINITION(\'design\',\'SI-STUDIO\',#22,#23);',
    '#25=PRODUCT_DEFINITION_SHAPE(\'\',\'\',#24);',
    '#30=(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.));',
    '#31=(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.));',
    '#32=(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNIT_ASSIGNED_CONTEXT((#30,#31))REPRESENTATION_CONTEXT(\'SI-STUDIO\',\'3D\'));',
  ];
  let eid = 100;
  const placedIds: string[] = [];
  for (const s of project.solids) {
    const x = Number(((s.graphPos?.x ?? 0) * 0.5).toFixed(3));
    const y = Number(((s.graphPos?.y ?? 0) * 0.5).toFixed(3));
    const ptId = `#${eid++}`;
    const dzId = `#${eid++}`;
    const dxId = `#${eid++}`;
    const axId = `#${eid++}`;
    lines.push(`${ptId}=CARTESIAN_POINT('${s.id}_${s.shortName.replace(/'/g, '')}',(${x},${y},0.0));`);
    lines.push(`${dzId}=DIRECTION('Z',(0.0,0.0,1.0));`);
    lines.push(`${dxId}=DIRECTION('X',(1.0,0.0,0.0));`);
    lines.push(`${axId}=AXIS2_PLACEMENT_3D('${s.id}',${ptId},${dzId},${dxId});`);
    placedIds.push(axId);
  }
  for (const j of project.joints) {
    const ptId = `#${eid++}`;
    lines.push(
      `${ptId}=CARTESIAN_POINT('JOINT_${j.id}_${j.type.toUpperCase()}',(${(j.position.x * 100).toFixed(3)},${(j.position.y * 100).toFixed(3)},${(j.position.z * 100).toFixed(3)}));`
    );
    placedIds.push(ptId);
  }
  lines.push(
    `#${eid}=SHAPE_REPRESENTATION('${safeName}',(${placedIds.join(',') || '#32'}),#32);`
  );
  lines.push(`#${eid + 1}=SHAPE_DEFINITION_REPRESENTATION(#25,#${eid});`);
  lines.push('ENDSEC;');
  lines.push('END-ISO-10303-21;');
  return `${lines.join('\n')}\n`;
}

/**
 * Generates a standalone dark technical ISO 3952 SVG when no live viewport `<svg>` is mounted.
 */
function buildStandaloneKinematicSvg(project: MechaProject, analysis: MechanicalAnalysis): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const w = 960;
  const h = 540;
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) * 0.31;
  const posMap = new Map<string, { x: number; y: number }>();

  project.solids.forEach((s, idx) => {
    const angle = (idx / Math.max(1, project.solids.length)) * Math.PI * 2 - Math.PI / 2;
    posMap.set(s.id, {
      x: Number((cx + Math.cos(angle) * r).toFixed(1)),
      y: Number((cy + Math.sin(angle) * r).toFixed(1)),
    });
  });

  const edges = project.joints
    .map((j) => {
      const a = posMap.get(j.solid1) ?? { x: cx - 80, y: cy };
      const b = posMap.get(j.solid2) ?? { x: cx + 80, y: cy };
      const mx = ((a.x + b.x) / 2).toFixed(1);
      const my = ((a.y + b.y) / 2 - 8).toFixed(1);
      return [
        `  <line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#38bdf8" stroke-width="2.2" stroke-opacity="0.85"/>`,
        `  <rect x="${Number(mx) - 48}" y="${Number(my) - 11}" width="96" height="18" rx="4" fill="#0b1220" stroke="#1e293b"/>`,
        `  <text x="${mx}" y="${Number(my) + 2}" fill="#e2e8f0" font-size="10" font-family="monospace" text-anchor="middle">${esc(`${j.id} ${j.type}`)}</text>`,
      ].join('\n');
    })
    .join('\n');

  const nodes = project.solids
    .map((s) => {
      const p = posMap.get(s.id) ?? { x: cx, y: cy };
      return [
        `  <circle cx="${p.x}" cy="${p.y}" r="${s.isGround ? 28 : 24}" fill="#0f172a" stroke="${esc(s.color || '#10b981')}" stroke-width="3"/>`,
        `  <text x="${p.x}" y="${p.y + 4}" fill="#f8fafc" font-size="12" font-weight="700" font-family="monospace" text-anchor="middle">${esc(s.id)}</text>`,
        `  <text x="${p.x}" y="${p.y + 42}" fill="#94a3b8" font-size="10" font-family="sans-serif" text-anchor="middle">${esc(s.name.slice(0, 22))}</text>`,
      ].join('\n');
    })
    .join('\n');

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`,
    `  <rect width="${w}" height="${h}" fill="#030508"/>`,
    `  <text x="24" y="34" fill="#f8fafc" font-size="16" font-weight="700" font-family="monospace">SI-STUDIO · ${esc(project.name)}</text>`,
    `  <text x="24" y="54" fill="#10b981" font-size="11" font-family="monospace">ISO 3952 · N=${analysis.N} L=${analysis.L} γ=${analysis.gamma} Ic=${analysis.Ic} m=${analysis.m} h=${analysis.h}</text>`,
    edges,
    nodes,
    `  <text x="${w - 24}" y="${h - 18}" fill="#475569" font-size="10" font-family="monospace" text-anchor="end">Exporté par SI-STUDIO V12 · RYAD YAZIDI</text>`,
    '</svg>',
  ].join('\n');
}

function buildWorkshopTarget(rawArg: string): {
  workshop?: WorkshopId;
  modelingSubTab?: 'simlab' | 'ide3d';
} {
  const key = rawArg.trim().toLowerCase();
  if (key === 'sicad' || key === 'si-cad' || key === 'cad') {
    return { workshop: 'si-cad' };
  }
  if (key === 'simlab' || key === 'si-simlab') {
    return { workshop: 'modeling', modelingSubTab: 'simlab' };
  }
  if (key === 'ide3d' || key === 'ide' || key === 'csharp' || key === 'cs') {
    return { workshop: 'modeling', modelingSubTab: 'ide3d' };
  }
  const map: Record<string, WorkshopId> = {
    home: 'home',
    accueil: 'home',
    kinematics: 'kinematics',
    cine: 'kinematics',
    cinematique: 'kinematics',
    joints: 'joints',
    graphe: 'joints',
    liaisons: 'joints',
    sysml: 'sysml-home',
    'sysml-home': 'sysml-home',
    'sysml-req': 'sysml-req',
    req: 'sysml-req',
    'sysml-bdd': 'sysml-bdd',
    bdd: 'sysml-bdd',
    'sysml-ibd': 'sysml-ibd',
    ibd: 'sysml-ibd',
    'sysml-stm': 'sysml-stm',
    stm: 'sysml-stm',
    'sysml-seq': 'sysml-seq',
    seq: 'sysml-seq',
    'sysml-uc': 'sysml-uc',
    uc: 'sysml-uc',
    'sysml-act': 'sysml-act',
    act: 'sysml-act',
    sd: 'system-design',
    'system-design': 'system-design',
    modeling: 'modeling',
    spark: 'spark',
    workspace: 'workspace',
    cloud: 'workspace',
    export: 'export',
    ingestion: 'ingestion',
  };
  return { workshop: map[key] };
}

/* ── Main Real Command Router ───────────────────────────────────────────── */

export const MUSE_CLI_HELP_LINES: MuseCliOutputLine[] = [
  { kind: 'ok', text: 'Muse CLI v12 — SI-STUDIO Terminal d’ingénierie (Connecté Store Zustand + Moteurs réels)' },
  { kind: 'out', text: '  status                         État projet, N/L/γ/Ic/m/h, SysML QC, room & coffre AES-GCM' },
  { kind: 'out', text: '  solve --fmd [--q <deg>]        Exécute le solveur cinématique FMD + résidu de boucle (mm)' },
  { kind: 'out', text: '  param --q <deg>|--play|--pause Pilote la variable motrice q et la vitesse de lecture' },
  { kind: 'out', text: '  sync --iso-sysml               Synchronise ISO 3952 → BDD / IBD / flux MEI (temps réel)' },
  { kind: 'out', text: '  audit --tipe                   Audit complet cinématique + SysML QC + synthèse jury TIPE' },
  { kind: 'out', text: '  export --step|--svg|--xmi|--pdf|--json|--md|--mermaid  Exporte un livrable réel' },
  { kind: 'out', text: '  room --create|--join <code>|--leave|--status|--chat <msg>  Multi-Work Cloud (Yjs/Supabase)' },
  { kind: 'out', text: '  agent --run <prompt>           Lance SI-Spark Multi-Agent sur un prompt ingénieur' },
  { kind: 'out', text: '  save --local|--cloud|--checkpoint <nom>  Persistance IndexedDB offline-first / Supabase' },
  { kind: 'out', text: '  snapshots                      Liste les snapshots locaux IndexedDB' },
  { kind: 'out', text: '  undo | redo | history          Historique temporel Zundo (annuler / rétablir)' },
  { kind: 'out', text: '  open <atelier>                 home|kinematics|joints|sysml|req|bdd|ibd|sd|sicad|ide3d|spark|export' },
  { kind: 'out', text: '  analyze | joints | sysml audit Bilans rapides des liaisons ISO 3952 & règles SysML' },
  { kind: 'out', text: '  api health | api providers | api key | copilot <question> | install | clear' },
];

export async function executeMuseCliCommand(
  rawInput: string,
  ctx: MuseCliContext = {}
): Promise<MuseCliExecutionResult> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { lines: [], exitCode: 0, command: '' };
  }

  const tokens = tokenizeMuseCommand(trimmed);
  const cmd = (tokens[0] ?? '').toLowerCase();
  const sub = (tokens[1] ?? '').toLowerCase();
  const lower = trimmed.toLowerCase();

  const store = useSIStudioStore.getState();
  // Synchronize store silently if caller passed a fresher project reference
  if (ctx.project && ctx.project !== store.activeProject) {
    store.hydrateFromMechaProject(ctx.project, { silent: true });
  }
  const activeProject = useSIStudioStore.getState().activeProject;
  const analysis = ctx.analysis ?? computeMechanicalAnalysis(activeProject);
  const auditReport = ctx.auditReport ?? runSysMLQualityAudit(activeProject, false);
  const doFetch = ctx.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  const doDownload = ctx.downloadImpl ?? triggerBrowserDownload;

  /* ── clear ── */
  if (cmd === 'clear' || cmd === 'cls') {
    return { lines: [], clearTerminal: true, exitCode: 0, command: trimmed };
  }

  /* ── help ── */
  if (cmd === 'help' || cmd === '?' || (cmd === 'muse' && (sub === 'help' || sub === '--help'))) {
    return { lines: MUSE_CLI_HELP_LINES, exitCode: 0, command: trimmed };
  }

  /* ── status ── */
  if (cmd === 'status' || lower === 'muse status') {
    const st = useSIStudioStore.getState();
    const hist = st.getHistoryCounts();
    const live = liveCollabService.getState();
    const vault = await persistenceManager.getApiKeyVaultDiagnostics();
    const queue = await persistenceManager.getPendingCloudSyncQueue();
    const lines: MuseCliOutputLine[] = [
      { kind: 'ok', text: `Projet : ${activeProject.name} (${activeProject.domain}) · ID=${activeProject.id}` },
      {
        kind: 'out',
        text: `  ISO 3952 : N=${analysis.N} · L=${analysis.L} · γ=${analysis.gamma} · Ic=${analysis.Ic} · m=${analysis.m} · h=${analysis.h} (${analysis.status})`,
      },
      {
        kind: 'out',
        text: `  SysML v1.6 : REQ=${activeProject.requirements.length} · BDD=${activeProject.bddBlocks.length} · IBD=${activeProject.ibd.parts.length} parts / ${activeProject.ibd.connectors.length} flux · QC=${auditReport.score}/100`,
      },
      {
        kind: 'out',
        text: `  Actionneur q=${st.siState.actuators.qAngleDeg}° · ω=${st.siState.actuators.omegaRadS} rad/s · ${
          st.lastFmdSolve
            ? `dernier FMD err=${st.lastFmdSolve.residualMm.toFixed(4)} mm (${st.lastFmdSolve.converged ? 'OK' : 'WARN'})`
            : 'FMD non encore exécuté (tapez: solve --fmd)'
        }`,
      },
      {
        kind: 'out',
        text: `  CAD ops=${st.siState.cadOperations.length} · SD nodes=${st.siState.systemDesign.nodes.length} · Historique Zundo=${hist.past} undo / ${hist.future} redo`,
      },
      {
        kind: 'out',
        text: `  Stockage : ${st.storageBackend} (${st.persistenceStatus}) · file cloud=${queue.length} · Supabase=${persistenceManager.isSupabaseConfigured() ? 'prêt' : 'offline'}`,
      },
      {
        kind: 'out',
        text: `  Multi-Work : ${live.connected ? `CONNECTÉ room ${live.roomId} (${live.transport}, ${live.peers.length} pair(s))` : 'hors ligne (room --create)'}`,
      },
      {
        kind: 'out',
        text: `  Coffre API : ${
          vault.hasKey
            ? `clé active ${vault.maskedPrefix} (${vault.algorithm}) · modèle ${ctx.geminiConfig?.model ?? vault.model}`
            : ctx.geminiConfig?.apiKey
              ? `clé session active · modèle ${ctx.geminiConfig.model}`
              : 'non configurée (tapez: api key)'
        }`,
      },
    ];
    return { lines, exitCode: 0, command: trimmed };
  }

  /* ── solve --fmd [--q <deg>] ── */
  if (cmd === 'solve') {
    const qStr = getFlagValue(tokens, '--q') ?? getFlagValue(tokens, '-q');
    const qOverride = qStr !== null ? Number(qStr) : undefined;
    if (qStr !== null && !Number.isFinite(qOverride)) {
      return {
        lines: [{ kind: 'err', text: `Angle invalide pour --q : "${qStr}". Exemple : solve --fmd --q 45` }],
        exitCode: 1,
        command: trimmed,
      };
    }
    const result = useSIStudioStore.getState().runFmdSolve(qOverride);
    const validationLabel = result.validationStatus === 'approximate'
      ? 'APPROXIMATIF · validation géométrique requise'
      : result.validationStatus === 'invalid'
        ? 'INVALIDE · configuration inaccessible'
        : result.validationStatus === 'unsupported'
          ? 'NON SUPPORTÉ · modèle non validé'
          : 'RÉSIDU DÉTECTÉ';
    const lines: MuseCliOutputLine[] = [
      {
        kind: result.converged ? 'ok' : 'warn',
        text: `FMD Solveur résolu @ q=${result.qAngleDeg}° · err=${result.residualMm.toFixed(4)} mm · ${result.converged ? 'CONVERGÉ (< 0.05 mm)' : validationLabel}`,
      },
      {
        kind: 'out',
        text: `  Boucles γ=${result.loopCount} · Liaisons résolues=${result.solvedJointCount} · Segments=${result.segmentCount}`,
      },
      ...result.telemetryHighlights.map((t) => ({
        kind: 'out' as const,
        text: `  • ${t.label} : ${t.value}${t.unit ? ` ${t.unit}` : ''}`,
      })),
    ];
    return { lines, exitCode: 0, command: trimmed };
  }

  /* ── param --q <deg> | --play | --pause | --speed <x> ── */
  if (cmd === 'param') {
    const st = useSIStudioStore.getState();
    const lines: MuseCliOutputLine[] = [];
    const qStr = getFlagValue(tokens, '--q');
    if (qStr !== null) {
      const qVal = Number(qStr);
      if (!Number.isFinite(qVal)) {
        return { lines: [{ kind: 'err', text: `Valeur q invalide : "${qStr}"` }], exitCode: 1, command: trimmed };
      }
      st.setActuatorQ(qVal);
      if (liveCollabService.getState().connected) {
        liveCollabService.publishMotorQ(qVal);
      }
      lines.push({ kind: 'ok', text: `Variable motrice mise à jour : q = ${qVal}°` });
    }
    const speedStr = getFlagValue(tokens, '--speed');
    if (speedStr !== null) {
      const spd = Number(speedStr);
      if (Number.isFinite(spd)) {
        st.setActuatorSpeed(spd);
        lines.push({ kind: 'ok', text: `Vitesse de lecture : ×${spd}` });
      }
    }
    if (hasFlag(tokens, '--play')) {
      st.setActuatorPlaying(true);
      lines.push({ kind: 'ok', text: 'Animation cinématique démarrée (play).' });
    }
    if (hasFlag(tokens, '--pause')) {
      st.setActuatorPlaying(false);
      lines.push({ kind: 'ok', text: 'Animation cinématique mise en pause.' });
    }
    if (lines.length === 0) {
      lines.push({
        kind: 'warn',
        text: 'Usage : param --q <deg> [--speed <0.25..2>] [--play|--pause]',
      });
    }
    return { lines, exitCode: 0, command: trimmed };
  }

  /* ── sync --iso-sysml ── */
  if (cmd === 'sync') {
    if (!hasFlag(tokens, '--iso-sysml') && sub !== 'iso-sysml' && tokens.length > 1) {
      return {
        lines: [{ kind: 'warn', text: 'Usage : sync --iso-sysml' }],
        exitCode: 1,
        command: trimmed,
      };
    }
    const synced = useSIStudioStore.getState().syncIsoToSysml();
    ctx.onApplyProject?.(synced.project, 'Muse CLI: sync --iso-sysml');
    return {
      lines: [
        {
          kind: 'ok',
          text: `Synchronisation ISO 3952 → SysML v1.6 terminée : +${synced.addedBlocks} bloc(s) BDD, +${synced.addedParts} part(s) IBD, +${synced.addedConnectors} flux MEI.`,
        },
        {
          kind: 'out',
          text: `  Score qualité SysML QC : ${synced.qcScoreBefore}/100 → ${synced.qcScoreAfter}/100`,
        },
      ],
      exitCode: 0,
      command: trimmed,
    };
  }

  /* ── audit --tipe / sysml audit ── */
  if ((cmd === 'audit' && (hasFlag(tokens, '--tipe') || sub === 'tipe' || tokens.length === 1)) || lower === 'sysml audit' || cmd === 'audit') {
    const freshAnalysis = computeMechanicalAnalysis(activeProject);
    const health = computeHealthMetrics(activeProject, freshAnalysis);
    const freshAudit = runSysMLQualityAudit(activeProject, true);
    const tipe = generateTipeSynthesis(activeProject, freshAnalysis, health, undefined, freshAudit);
    const lines: MuseCliOutputLine[] = [
      {
        kind: freshAudit.score >= 80 ? 'ok' : freshAudit.score >= 55 ? 'warn' : 'err',
        text: `AUDIT TIPE & MBSE — "${activeProject.name}" · Score QC ${freshAudit.score}/100 (${freshAudit.status}) · Santé méca ${health.kinematicCoherence}%`,
      },
      {
        kind: 'out',
        text: `  Formules CPGE : N=${freshAnalysis.N} · L=${freshAnalysis.L} · γ=L−N+c=${freshAnalysis.gamma} · Ic=${freshAnalysis.Ic} · m=${freshAnalysis.m} · h=m+6γ−Ic=${freshAnalysis.h} (${freshAnalysis.status})`,
      },
      {
        kind: 'out',
        text: `  Problématique : ${tipe.problematique.slice(0, 140)}${tipe.problematique.length > 140 ? '…' : ''}`,
      },
      {
        kind: 'out',
        text: `  Diagnostic SysML : ${freshAudit.errorCount} erreur(s) · ${freshAudit.warningCount} alerte(s) · ${freshAudit.infoCount} info(s)`,
      },
      ...freshAudit.issues.slice(0, 6).map((issue) => ({
        kind: (issue.severity === 'error' ? 'err' : issue.severity === 'warning' ? 'warn' : 'out') as MuseCliOutputLine['kind'],
        text: `  [${issue.category.toUpperCase()}] ${issue.title} — ${issue.description}`,
      })),
    ];
    if (freshAudit.issues.length === 0) {
      lines.push({ kind: 'ok', text: '  Aucune anomalie SysML critique détectée — modèle prêt pour jury TIPE.' });
    }
    return { lines, exitCode: 0, command: trimmed };
  }

  /* ── export --step | --svg | --xmi | --pdf | --json | --cadquery | --md | --mermaid ── */
  if (cmd === 'export') {
    const base = slugify(activeProject.name);

    if (hasFlag(tokens, '--xmi') || sub === 'xmi') {
      const xml = serializeProjectToXmi25(activeProject);
      const filename = `${base}-sysml-v1.6.xmi`;
      doDownload(filename, xml, 'application/xml;charset=utf-8');
      useSIStudioStore.getState().appendTelemetry('SYSTEM', `EXPORT · XMI 2.5 généré (${filename}, ${xml.length} octets)`, 'success');
      return {
        lines: [
          { kind: 'ok', text: `Export OMG XMI 2.5.1 + SysML v1.6 généré : ${filename} (${xml.length} octets)` },
          { kind: 'out', text: `  Contenu : ${activeProject.requirements.length} REQ · ${activeProject.bddBlocks.length} BDD · ${activeProject.ibd.connectors.length} flux IBD · ${activeProject.joints.length} liaisons ISO` },
        ],
        exitCode: 0,
        command: trimmed,
        exportedArtifact: { filename, mime: 'application/xml', bytes: xml.length, content: xml },
      };
    }

    if (hasFlag(tokens, '--step') || sub === 'step') {
      let stepContent = '';
      let via = 'kernel-local ISO-10303-21';
      if (doFetch) {
        try {
          const res = await doFetch('/api/v1/si-cad/export-step', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: activeProject.name,
              parts: activeProject.solids.map((s, idx) => ({
                id: s.id,
                name: s.name,
                kind: 'box',
                dimensions: { width: 40, height: 24, depth: 20 },
                position: { x: idx * 50, y: 0, z: 0 },
                material: s.material || 'steel',
              })),
            }),
          });
          if (res.ok) {
            const ct = res.headers.get('content-type') || '';
            if (ct.includes('json')) {
              const j = (await res.json()) as { step?: string; content?: string };
              stepContent = j.step || j.content || '';
            } else {
              stepContent = await res.text();
            }
            if (stepContent.includes('ISO-10303-21')) via = 'Express 5 /api/v1/si-cad/export-step';
          }
        } catch {
          // fallback deterministic STEP generator below
        }
      }
      if (!stepContent.includes('ISO-10303-21')) {
        stepContent = buildDeterministicStepAp214(activeProject);
      }
      const filename = `${base}.step`;
      doDownload(filename, stepContent, 'application/step;charset=utf-8');
      useSIStudioStore.getState().appendTelemetry('SYSTEM', `EXPORT · STEP AP214 généré (${filename})`, 'success');
      return {
        lines: [
          { kind: 'ok', text: `Export STEP AP214 (ISO-10303-21) généré : ${filename} (${stepContent.length} octets)` },
          { kind: 'out', text: `  Source : ${via}` },
        ],
        exitCode: 0,
        command: trimmed,
        exportedArtifact: { filename, mime: 'application/step', bytes: stepContent.length, content: stepContent },
      };
    }

    if (hasFlag(tokens, '--svg') || sub === 'svg') {
      let svgText = '';
      if (typeof document !== 'undefined') {
        const liveSvg = document.querySelector<SVGSVGElement>('svg[data-export-canvas="true"], main svg');
        if (liveSvg && liveSvg.outerHTML.length > 200) {
          svgText = liveSvg.outerHTML;
        }
      }
      if (!svgText) svgText = buildStandaloneKinematicSvg(activeProject, analysis);
      const filename = `${base}-iso3952.svg`;
      doDownload(filename, svgText, 'image/svg+xml;charset=utf-8');
      return {
        lines: [{ kind: 'ok', text: `Export SVG vectoriel généré : ${filename} (${svgText.length} octets)` }],
        exitCode: 0,
        command: trimmed,
        exportedArtifact: { filename, mime: 'image/svg+xml', bytes: svgText.length, content: svgText },
      };
    }

    if (hasFlag(tokens, '--pdf') || sub === 'pdf') {
      if (typeof window !== 'undefined') {
        const health = computeHealthMetrics(activeProject, analysis);
        const tipe = generateTipeSynthesis(activeProject, analysis, health, undefined, auditReport);
        if (hasFlag(tokens, '--tipe')) {
          openPrintableTipeSheet(tipe, activeProject);
        } else {
          openPrintableReport(activeProject);
        }
      }
      return {
        lines: [
          { kind: 'ok', text: `Dossier technique PDF ouvert pour impression / export navigateur (${activeProject.name}).` },
          { kind: 'out', text: '  Astuce : ajoutez --tipe pour la fiche jury CPGE synthétique.' },
        ],
        exitCode: 0,
        command: trimmed,
      };
    }

    if (hasFlag(tokens, '--json') || sub === 'json') {
      const json = useSIStudioStore.getState().exportCanonicalJson();
      const filename = `${base}-v12.json`;
      doDownload(filename, json, 'application/json;charset=utf-8');
      return {
        lines: [{ kind: 'ok', text: `Export JSON canonique SI-STUDIO v12 : ${filename} (${json.length} octets)` }],
        exitCode: 0,
        command: trimmed,
        exportedArtifact: { filename, mime: 'application/json', bytes: json.length, content: json },
      };
    }

    if (hasFlag(tokens, '--cadquery') || sub === 'cadquery') {
      const cadJson = generateStructuredCadJson(activeProject, analysis);
      const filename = `${base}-cad-spec.json`;
      doDownload(filename, cadJson, 'application/json;charset=utf-8');
      return {
        lines: [{ kind: 'ok', text: `Export spécification CAO structurée : ${filename} (${cadJson.length} octets)` }],
        exitCode: 0,
        command: trimmed,
        exportedArtifact: { filename, mime: 'application/json', bytes: cadJson.length, content: cadJson },
      };
    }

    if (hasFlag(tokens, '--mermaid') || sub === 'mermaid') {
      const mmd = exportUnifiedSysml(activeProject, 'mermaid');
      const filename = `${base}-sysml.mmd`;
      doDownload(filename, mmd, 'text/plain;charset=utf-8');
      return {
        lines: [{ kind: 'ok', text: `Export Mermaid SysML : ${filename} (${mmd.length} octets)` }],
        exitCode: 0,
        command: trimmed,
        exportedArtifact: { filename, mime: 'text/plain', bytes: mmd.length, content: mmd },
      };
    }

    if (hasFlag(tokens, '--md') || hasFlag(tokens, '--markdown') || sub === 'md') {
      const md = exportUnifiedSysml(activeProject, 'markdown');
      const filename = `${base}-dossier.md`;
      doDownload(filename, md, 'text/markdown;charset=utf-8');
      return {
        lines: [{ kind: 'ok', text: `Export dossier Markdown : ${filename} (${md.length} octets)` }],
        exitCode: 0,
        command: trimmed,
        exportedArtifact: { filename, mime: 'text/markdown', bytes: md.length, content: md },
      };
    }

    return {
      lines: [
        {
          kind: 'warn',
          text: 'Format requis : export --step | --svg | --xmi | --pdf | --json | --cadquery | --md | --mermaid',
        },
      ],
      exitCode: 1,
      command: trimmed,
    };
  }

  /* ── room --create | --join <code> | --leave | --status | --chat <msg> ── */
  if (cmd === 'room') {
    if (hasFlag(tokens, '--create') || sub === 'create') {
      const roomId = liveCollabService.generateNewRoomId();
      liveCollabService.connect(roomId);
      const ls = liveCollabService.getState();
      useSIStudioStore.getState().setRoomSession({
        connected: ls.connected,
        roomId: ls.roomId,
        transport: ls.transport,
        peersCount: ls.peers.length,
        lastSyncedAt: new Date().toISOString(),
      });
      return {
        lines: [
          { kind: 'ok', text: `Salon Multi-Work créé et connecté : ${roomId} (${ls.transport})` },
          { kind: 'out', text: `  Lien d’invitation : ${liveCollabService.getInviteUrl(roomId)}` },
        ],
        exitCode: 0,
        command: trimmed,
      };
    }

    const joinCode = getFlagValue(tokens, '--join') ?? (sub === 'join' ? tokens[2] ?? null : null);
    if (joinCode) {
      const code = joinCode.trim().toUpperCase();
      liveCollabService.connect(code);
      const ls = liveCollabService.getState();
      useSIStudioStore.getState().setRoomSession({
        connected: ls.connected,
        roomId: ls.roomId,
        transport: ls.transport,
        peersCount: ls.peers.length,
        lastSyncedAt: new Date().toISOString(),
      });
      return {
        lines: [{ kind: 'ok', text: `Connecté au salon Multi-Work : ${code} (${ls.transport})` }],
        exitCode: 0,
        command: trimmed,
      };
    }

    if (hasFlag(tokens, '--leave') || sub === 'leave' || sub === 'disconnect') {
      liveCollabService.disconnect();
      useSIStudioStore.getState().setRoomSession({
        connected: false,
        roomId: null,
        transport: 'offline',
        peersCount: 1,
        activeLocksCount: 0,
      });
      return {
        lines: [{ kind: 'ok', text: 'Déconnecté du salon Multi-Work Cloud.' }],
        exitCode: 0,
        command: trimmed,
      };
    }

    if (hasFlag(tokens, '--chat') || sub === 'chat') {
      const idx = tokens.findIndex((t) => t === '--chat' || t === 'chat');
      const msg = tokens.slice(idx + 1).join(' ').trim();
      if (!msg) {
        return { lines: [{ kind: 'warn', text: 'Usage : room --chat "Votre message"' }], exitCode: 1, command: trimmed };
      }
      const sent = liveCollabService.sendChatMessage(msg);
      return sent
        ? { lines: [{ kind: 'ok', text: `Message envoyé dans ${liveCollabService.getState().roomId} : "${sent.text}"` }], exitCode: 0, command: trimmed }
        : { lines: [{ kind: 'warn', text: 'Rejoignez d’abord un salon (room --create).' }], exitCode: 1, command: trimmed };
    }

    const ls = liveCollabService.getState();
    return {
      lines: [
        {
          kind: ls.connected ? 'ok' : 'out',
          text: ls.connected
            ? `Salon actif : ${ls.roomId} · transport=${ls.transport} · ${ls.peers.length} pair(s) · ${Object.keys(ls.locks).length} verrou(s)`
            : 'Aucun salon actif. Tapez : room --create ou room --join <CODE>',
        },
      ],
      exitCode: 0,
      command: trimmed,
    };
  }

  /* ── agent --run <prompt> / spark <prompt> ── */
  if (cmd === 'agent' || cmd === 'spark') {
    let prompt = '';
    if (cmd === 'spark') {
      prompt = trimmed.slice(5).trim();
    } else {
      const runIdx = tokens.findIndex((t) => t === '--run' || t === 'run');
      prompt = runIdx >= 0 ? tokens.slice(runIdx + 1).join(' ').trim() : tokens.slice(1).join(' ').trim();
    }
    if (!prompt) {
      return {
        lines: [{ kind: 'warn', text: 'Usage : agent --run "<description du mécanisme ou système>"' }],
        exitCode: 1,
        command: trimmed,
      };
    }
    useSIStudioStore.getState().appendTelemetry('COPILOTE', `SI-SPARK · Requête agent lancée : "${prompt}"`, 'info');
    if (ctx.onRunSparkPrompt) {
      ctx.onRunSparkPrompt(prompt);
      return {
        lines: [
          { kind: 'ok', text: `Pipeline SI-Spark Multi-Agent déclenché : "${prompt}"` },
          { kind: 'out', text: '  Agents : Supervisor → KinematicsISO → SysMLArchitect → Agent4AuditQC' },
        ],
        exitCode: 0,
        command: trimmed,
      };
    }
    ctx.onSelectWorkshop?.('spark');
    return {
      lines: [{ kind: 'ok', text: `Ouverture de SI-Spark pour : "${prompt}"` }],
      exitCode: 0,
      command: trimmed,
    };
  }

  /* ── save --local | --cloud | --checkpoint <label> ── */
  if (cmd === 'save') {
    const ckptLabel = getFlagValue(tokens, '--checkpoint') ?? getFlagValue(tokens, '-c');
    if (ckptLabel !== null) {
      const st = useSIStudioStore.getState();
      const ckpt = await persistenceManager.saveLocalVersionCheckpoint(
        st.activeProject,
        st.siState,
        ckptLabel
      );
      return {
        lines: [{ kind: 'ok', text: `Checkpoint versionné enregistré : "${ckpt.label}" (${ckpt.id})` }],
        exitCode: 0,
        command: trimmed,
      };
    }
    const wantCloud = hasFlag(tokens, '--cloud') || sub === 'cloud';
    if (wantCloud && ctx.onSaveCloud) {
      await ctx.onSaveCloud();
    }
    const res = await useSIStudioStore.getState().saveSnapshotNow({ syncCloud: wantCloud });
    return {
      lines: [{ kind: res.cloudStatus === 'error' ? 'warn' : 'ok', text: res.message }],
      exitCode: 0,
      command: trimmed,
    };
  }

  /* ── snapshots ── */
  if (cmd === 'snapshots') {
    const list = await persistenceManager.listLocalSnapshots();
    if (list.length === 0) {
      return {
        lines: [{ kind: 'out', text: 'Aucun snapshot local. Tapez : save --local' }],
        exitCode: 0,
        command: trimmed,
      };
    }
    return {
      lines: [
        { kind: 'ok', text: `${list.length} snapshot(s) offline-first disponibles :` },
        ...list.slice(0, 12).map((s) => ({
          kind: 'out' as const,
          text: `  • ${s.name} [${s.projectId}] — N=${s.solidsCount} L=${s.jointsCount} REQ=${s.requirementsCount} (${s.backend}, ${s.savedAt.slice(0, 19).replace('T', ' ')})`,
        })),
      ],
      exitCode: 0,
      command: trimmed,
    };
  }

  /* ── undo / redo / history ── */
  if (cmd === 'undo') {
    if (ctx.onUndo) {
      ctx.onUndo();
      return { lines: [{ kind: 'ok', text: 'Action annulée (Undo).' }], exitCode: 0, command: trimmed };
    }
    const ok = useSIStudioStore.getState().undo();
    if (ok) ctx.onApplyProject?.(useSIStudioStore.getState().activeProject, 'Muse CLI: undo');
    return {
      lines: [{ kind: ok ? 'ok' : 'warn', text: ok ? 'État précédent restauré (Zundo Undo).' : 'Historique Undo vide.' }],
      exitCode: ok ? 0 : 1,
      command: trimmed,
    };
  }

  if (cmd === 'redo') {
    if (ctx.onRedo) {
      ctx.onRedo();
      return { lines: [{ kind: 'ok', text: 'Action rétablie (Redo).' }], exitCode: 0, command: trimmed };
    }
    const ok = useSIStudioStore.getState().redo();
    if (ok) ctx.onApplyProject?.(useSIStudioStore.getState().activeProject, 'Muse CLI: redo');
    return {
      lines: [{ kind: ok ? 'ok' : 'warn', text: ok ? 'État suivant rétabli (Zundo Redo).' : 'Historique Redo vide.' }],
      exitCode: ok ? 0 : 1,
      command: trimmed,
    };
  }

  if (cmd === 'history') {
    const h = useSIStudioStore.getState().getHistoryCounts();
    return {
      lines: [{ kind: 'out', text: `Historique temporel Zundo : ${h.past} état(s) Undo · ${h.future} état(s) Redo (limite 40).` }],
      exitCode: 0,
      command: trimmed,
    };
  }

  /* ── open / goto <atelier> ── */
  if (cmd === 'open' || cmd === 'goto') {
    const targetArg = tokens[1] ?? '';
    const { workshop, modelingSubTab } = buildWorkshopTarget(targetArg);
    if (!workshop) {
      return {
        lines: [
          {
            kind: 'warn',
            text: `Atelier inconnu "${targetArg}". Valides : home, kinematics, joints, sysml, req, bdd, ibd, stm, seq, uc, act, sd, modeling, sicad, ide3d, spark, workspace, export, ingestion`,
          },
        ],
        exitCode: 1,
        command: trimmed,
      };
    }
    if (modelingSubTab && ctx.onOpenAdvancedModeling) {
      ctx.onOpenAdvancedModeling(modelingSubTab);
    } else {
      ctx.onSelectWorkshop?.(workshop);
    }
    useSIStudioStore.getState().setActiveWorkshop(workshop);
    if (modelingSubTab) useSIStudioStore.getState().setModelingTab(modelingSubTab);
    return {
      lines: [{ kind: 'ok', text: `Navigation vers l’atelier → ${workshop}${modelingSubTab ? ` (${modelingSubTab})` : ''}` }],
      exitCode: 0,
      command: trimmed,
    };
  }

  /* ── analyze / joints (preserved legacy commands) ── */
  if (cmd === 'analyze' || cmd === 'analyse') {
    return {
      lines: [
        { kind: 'ok', text: `Analyse cinématique — ${activeProject.name}` },
        {
          kind: 'out',
          text: `  Solides N=${analysis.N} · Liaisons L=${analysis.L} · Cyclomatique γ=${analysis.gamma}`,
        },
        {
          kind: 'out',
          text: `  ΣDDL Ic=${analysis.Ic} · Mobilité m=${analysis.m} (mu=${analysis.mu}, mi=${analysis.mi}) · Hyperstaticité h=${analysis.h} [${analysis.status}]`,
        },
      ],
      exitCode: 0,
      command: trimmed,
    };
  }

  if (cmd === 'joints' || cmd === 'liaisons') {
    if (activeProject.joints.length === 0) {
      return {
        lines: [{ kind: 'out', text: 'Aucune liaison ISO 3952 définie dans le projet actif.' }],
        exitCode: 0,
        command: trimmed,
      };
    }
    return {
      lines: [
        { kind: 'ok', text: `${activeProject.joints.length} liaison(s) ISO 3952 actives :` },
        ...activeProject.joints.map((j) => ({
          kind: 'out' as const,
          text: `  ${j.id.padEnd(4)} ${j.type.padEnd(20)} ${j.solid1}↔${j.solid2}  axe=${j.axis}  DDL=${j.ddl}  centre=${j.centerLabel}`,
        })),
      ],
      exitCode: 0,
      command: trimmed,
    };
  }

  /* ── api key / api health / api providers / copilot / install (preserved!) ── */
  if (lower === 'api key' || lower === 'key' || lower === 'vault') {
    if (ctx.onOpenApiModal) {
      ctx.onOpenApiModal();
      return {
        lines: [{ kind: 'ok', text: 'Ouverture du coffre chiffré AES-GCM Gemini API…' }],
        exitCode: 0,
        command: trimmed,
      };
    }
    const diag = await persistenceManager.getApiKeyVaultDiagnostics();
    return {
      lines: [
        {
          kind: diag.hasKey ? 'ok' : 'warn',
          text: diag.hasKey
            ? `Coffre API : ${diag.maskedPrefix} (${diag.algorithm})`
            : 'Aucune clé API stockée. Utilisez l’icône clé dans la barre supérieure.',
        },
      ],
      exitCode: 0,
      command: trimmed,
    };
  }

  if (lower === 'api health' || lower === 'health' || lower === 'ping') {
    if (!doFetch) {
      return { lines: [{ kind: 'err', text: 'fetch indisponible dans cet environnement.' }], exitCode: 1, command: trimmed };
    }
    try {
      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const res = await doFetch('/api/v1/health');
      const ms = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
      if (!res.ok) {
        return { lines: [{ kind: 'err', text: `GET /api/v1/health → HTTP ${res.status} (${ms} ms)` }], exitCode: 1, command: trimmed };
      }
      const data = (await res.json()) as Record<string, unknown>;
      return {
        lines: [
          { kind: 'ok', text: `GET /api/v1/health → 200 OK (${ms} ms)` },
          { kind: 'out', text: `  ${JSON.stringify(data)}` },
        ],
        exitCode: 0,
        command: trimmed,
      };
    } catch (err) {
      return {
        lines: [{ kind: 'err', text: `API Express inaccessible : ${err instanceof Error ? err.message : 'erreur réseau'}` }],
        exitCode: 1,
        command: trimmed,
      };
    }
  }

  if (lower === 'api providers' || lower === 'providers') {
    if (!doFetch) {
      return { lines: [{ kind: 'err', text: 'fetch indisponible.' }], exitCode: 1, command: trimmed };
    }
    try {
      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const res = await doFetch('/api/v1/llm/providers');
      const ms = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
      if (!res.ok) {
        return { lines: [{ kind: 'err', text: `GET /api/v1/llm/providers → HTTP ${res.status} (${ms} ms)` }], exitCode: 1, command: trimmed };
      }
      const data = (await res.json()) as {
        totalProviders?: number;
        configuredCount?: number;
        activeGeminiModel?: string;
        providers?: Array<{ id: string; configured?: boolean }>;
      };
      const configured = (data.providers ?? []).filter((p) => p.configured).map((p) => p.id);
      return {
        lines: [
          {
            kind: 'ok',
            text: `GET /api/v1/llm/providers → 200 OK (${ms} ms) · ${data.configuredCount ?? 0}/${data.totalProviders ?? 14} configuré(s) · Gemini défaut : ${data.activeGeminiModel ?? 'gemini-2.5-flash'}`,
          },
          {
            kind: 'out',
            text:
              configured.length > 0
                ? `  Actifs côté serveur : ${configured.join(', ')}`
                : '  Aucune clé serveur configurée — repli déterministe local actif.',
          },
        ],
        exitCode: 0,
        command: trimmed,
      };
    } catch (err) {
      return {
        lines: [{ kind: 'err', text: `Erreur /api/v1/llm/providers : ${err instanceof Error ? err.message : 'erreur'}` }],
        exitCode: 1,
        command: trimmed,
      };
    }
  }

  if (cmd === 'copilot') {
    const q = trimmed.slice(7).trim();
    if (!q) {
      return { lines: [{ kind: 'warn', text: 'Usage : copilot <question SysML / cinématique>' }], exitCode: 1, command: trimmed };
    }
    if (!doFetch) {
      return { lines: [{ kind: 'err', text: 'fetch indisponible.' }], exitCode: 1, command: trimmed };
    }
    try {
      const transientHeaders = await buildTransientProviderHeaders(
        ctx.geminiConfig?.apiKey.trim() || undefined
      );
      const projectContext = {
        id: activeProject.id,
        name: activeProject.name,
        description: activeProject.sourceSummary || activeProject.subtitle,
        solidsCount: activeProject.solids.length,
        jointsCount: activeProject.joints.length,
        requirements: activeProject.requirements.map((r) => ({
          id: r.id,
          title: r.title,
          text: r.text,
          type: r.type,
          criterion: r.criterion,
          status: r.status,
          parentId: r.parentId,
          satisfiedBy: r.satisfiedBy,
          verifiedBy: r.verifiedBy,
        })),
        blocks: activeProject.bddBlocks.map((b) => ({
          id: b.id,
          name: b.name,
          stereotype: b.stereotype,
          description: b.description,
          values: b.values.map((v) => ({ name: v.name, value: v.value, unit: v.unit })),
        })),
        bddRelations: activeProject.bddRelations.map((r) => ({
          id: r.id,
          from: r.from,
          to: r.to,
          type: r.type,
          label: r.label,
        })),
        ibdParts: activeProject.ibd.parts.map((p) => ({
          id: p.id,
          name: p.name,
          blockId: p.blockId,
          chain: p.chain,
          chainRole: p.chainRole,
        })),
        ibdConnectors: activeProject.ibd.connectors.map((c) => ({
          id: c.id,
          fromPartId: c.fromPartId,
          toPartId: c.toPartId,
          nature: c.nature,
          label: c.label,
        })),
      };
      const res = await doFetch('/api/v1/sysml-copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...transientHeaders },
        body: JSON.stringify({ message: q, action: 'chat', stage: 1, projectContext }),
      });
      if (!res.ok) {
        return { lines: [{ kind: 'err', text: `POST /api/v1/sysml-copilot → HTTP ${res.status}` }], exitCode: 1, command: trimmed };
      }
      const data = (await res.json()) as {
        answer?: string;
        reply?: string;
        message?: string;
        mode?: string;
        provider?: string;
        warning?: string;
        data?: { summary?: string };
      };
      const summary = data.data?.summary || data.answer || data.reply || data.message || JSON.stringify(data);
      const lines: MuseCliOutputLine[] = [
        { kind: 'ok', text: summary },
        ...(data.warning ? [{ kind: 'warn' as const, text: data.warning }] : []),
        ...(data.mode ? [{ kind: 'out' as const, text: `Mode : ${data.mode}${data.provider ? ` · ${data.provider}` : ''}` }] : []),
      ];
      return { lines, exitCode: 0, command: trimmed };
    } catch (err) {
      return {
        lines: [{ kind: 'err', text: `Erreur Copilot : ${err instanceof Error ? err.message : 'erreur'}` }],
        exitCode: 1,
        command: trimmed,
      };
    }
  }

  if (cmd === 'install') {
    return {
      lines: [
        { kind: 'ok', text: 'SI-STUDIO V12 — Commandes locales :' },
        { kind: 'out', text: '  npm install && npm run dev          (Client Vite React 19)' },
        { kind: 'out', text: '  npm run api:express                 (Serveur Express 5 :8787)' },
        { kind: 'out', text: '  npm run typecheck && npm run build  (Vérification TS + bundle prod)' },
      ],
      exitCode: 0,
      command: trimmed,
    };
  }

  return {
    lines: [
      { kind: 'err', text: `Commande inconnue : "${cmd}". Tapez "help" pour la liste des commandes.` },
    ],
    exitCode: 127,
    command: trimmed,
  };
}
