import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  GitBranch,
  LayoutDashboard,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Workflow,
  AlertTriangle,
  X,
  Activity,
  Users,
  ArrowLeftRight,
  GitCommitHorizontal,
  Loader2,
} from 'lucide-react';
import { motion } from 'framer-motion';
import type { MechaProject, WorkshopId } from '../types/mecha';
import {
  buildUnifiedSysmlPackage,
  computeSysmlDashboardMetrics,
  exportUnifiedSysml,
  syncIsoMechanismIntoSysml,
  type SysmlExportFormat,
} from './sysmlModelAdapter';
import {
  applySysmlSeed,
  isSysmlEmpty,
  SYSML_SEED_TEMPLATES,
  type SysmlSeedTemplate,
} from './sysmlDefaultSeeds';
import { SysMLHomeWorkshop } from './SysMLHomeWorkshop';
import { SysMLReqWorkshop } from '../components/workshops/SysMLReqWorkshop';
import { SysMLBddWorkshop } from '../components/workshops/SysMLBddWorkshop';
import { SysMLIbdWorkshop } from '../components/workshops/SysMLIbdWorkshop';
import { loadExtendedSysml, saveExtendedSysml } from './sysmlExtendedTypes';
import {
  applyApprovedSysmlOperation,
  type CopilotChatTurn,
  type StructuredProjectBrief,
  type SupportedSysmlDiagramId,
  type SysmlActivityEvent,
  type SysmlCopilotMode,
  type SysmlVersionSnapshot,
  type SysmlWorkflowStage,
} from './copilot/sysmlCopilotSchema';
import {
  createSysmlSnapshot,
  loadCopilotHistory,
  loadProjectBrief,
  loadSysmlActivity,
  loadSysmlVersions,
  saveCopilotHistory,
  saveProjectBrief,
  saveSysmlActivity,
  saveSysmlVersions,
  sendSysmlCopilotRequest,
} from './copilot/sysmlCopilotClient';
import { SysMLCopilotDrawer } from './copilot/SysMLCopilotDrawer';
import { SysMLGuidedStudioPanel } from './copilot/SysMLGuidedStudioPanel';

const SysMLFullDiagramStudio = lazy(() =>
  import('./SysMLFullDiagramStudio').then((m) => ({ default: m.SysMLFullDiagramStudio }))
);

export type SysmlSubView =
  | 'home'
  | 'req'
  | 'bdd'
  | 'ibd'
  | 'stm'
  | 'seq'
  | 'uc'
  | 'act'
  | 'matrix'
  | 'copilot';

interface SysMLWorkspaceHubProps {
  activeWorkshop: WorkshopId;
  project: MechaProject;
  selectedSolidId: string | null;
  onSelectSolid: (id: string | null) => void;
  onUpdateProject: (updater: (prev: MechaProject) => MechaProject) => void;
  onOpenWorkshop: (id: WorkshopId) => void;
  onRunAuditPrompt: (prompt: string) => void;
  onOpenQcAudit: () => void;
  onNotify: (msg: string) => void;
}

/**
 * Espace unifié SysML de `SI-Studio` (Passe 2).
 * Enveloppe de façon non destructive les ateliers existants (`REQ`, `BDD`, `IBD`)
 * et la Home Page `SysMLHomeWorkshop`, avec :
 *  - barre de navigation persistante `Home | REQ | BDD | IBD | Matrice & Arbre`,
 *  - badge de validation Zod v4 en direct,
 *  - synchronisation ISO 3952 -> SysML en un clic,
 *  - gabarits SysML réalistes (remplacer / fusionner) pour qu'aucun écran ne soit vide.
 */
export const SysMLWorkspaceHub: React.FC<SysMLWorkspaceHubProps> = ({
  activeWorkshop,
  project,
  selectedSolidId,
  onSelectSolid,
  onUpdateProject,
  onOpenWorkshop,
  onRunAuditPrompt,
  onOpenQcAudit,
  onNotify,
}) => {
  const [matrixMode, setMatrixMode] = useState(false);
  const [copilotStudioMode, setCopilotStudioMode] = useState(false);
  const [copilotDrawerOpen, setCopilotDrawerOpen] = useState(false);
  const [copilotStage, setCopilotStage] = useState<SysmlWorkflowStage>('stage1_definition');
  const [copilotMode, setCopilotMode] = useState<SysmlCopilotMode>('guided');
  const [copilotTurns, setCopilotTurns] = useState<CopilotChatTurn[]>(() =>
    loadCopilotHistory(project.id)
  );
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [versions, setVersions] = useState<SysmlVersionSnapshot[]>(() =>
    loadSysmlVersions(project.id)
  );
  const [activity, setActivity] = useState<SysmlActivityEvent[]>(() =>
    loadSysmlActivity(project.id)
  );
  const [brief, setBrief] = useState<StructuredProjectBrief>(() => loadProjectBrief(project));
  const [extRevision, setExtRevision] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  const [seedModalOpen, setSeedModalOpen] = useState(false);
  const [seedApplyMode, setSeedApplyMode] = useState<'replace' | 'merge'>('merge');
  const [relationFilter, setRelationFilter] = useState<'all' | 'satisfy' | 'deriveReqt' | 'verify'>('all');
  // Partial bricelab.dev inspiration: architectural Wireframe blueprint ↔ illuminated Concrete-Slate Atrium
  const [labSurface, setLabSurface] = useState<'wireframe' | 'atrium'>('wireframe');

  useEffect(() => {
    setCopilotTurns(loadCopilotHistory(project.id));
    setVersions(loadSysmlVersions(project.id));
    setActivity(loadSysmlActivity(project.id));
    setBrief(loadProjectBrief(project));
  }, [project.id]);

  const extendedBundle = useMemo(
    () => loadExtendedSysml(project),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project.id, extRevision]
  );

  const pushActivity = (kind: SysmlActivityEvent['kind'], message: string) => {
    setActivity((prev) => {
      const next: SysmlActivityEvent[] = [
        ...prev,
        {
          id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          timestamp: new Date().toISOString(),
          kind,
          message,
        },
      ].slice(-60);
      saveSysmlActivity(project.id, next);
      return next;
    });
  };

  const handleBriefChange = (next: StructuredProjectBrief) => {
    setBrief(next);
    saveProjectBrief(project.id, next);
  };

  const sessionHex = useMemo(() => {
    const raw = (project.id || '7F3ABD').replace(/[^a-fA-F0-9]/g, '').toUpperCase();
    return `0x${(raw + '7F3ABD').slice(0, 4)}-${(raw + 'BD16').slice(-2)}`;
  }, [project.id]);

  const currentView: SysmlSubView = copilotStudioMode
    ? 'copilot'
    : matrixMode
      ? 'matrix'
      : activeWorkshop === 'sysml-req'
      ? 'req'
      : activeWorkshop === 'sysml-bdd'
        ? 'bdd'
        : activeWorkshop === 'sysml-ibd'
          ? 'ibd'
          : activeWorkshop === 'sysml-stm'
            ? 'stm'
            : activeWorkshop === 'sysml-seq'
              ? 'seq'
              : activeWorkshop === 'sysml-uc'
                ? 'uc'
                : activeWorkshop === 'sysml-act'
                  ? 'act'
                  : 'home';

  const metrics = useMemo(() => computeSysmlDashboardMetrics(project), [project]);
  const validation = useMemo(() => buildUnifiedSysmlPackage(project), [project]);
  const emptyModel = useMemo(() => isSysmlEmpty(project), [project]);

  const selectSubView = (view: SysmlSubView) => {
    if (view === 'copilot') {
      setCopilotStudioMode(true);
      setMatrixMode(false);
      setCopilotDrawerOpen(false);
      return;
    }
    setCopilotStudioMode(false);
    if (view === 'matrix') {
      setMatrixMode(true);
      return;
    }
    setMatrixMode(false);
    if (view === 'home') onOpenWorkshop('sysml-home');
    else if (view === 'req') onOpenWorkshop('sysml-req');
    else if (view === 'bdd') onOpenWorkshop('sysml-bdd');
    else if (view === 'ibd') onOpenWorkshop('sysml-ibd');
    else if (view === 'stm') onOpenWorkshop('sysml-stm');
    else if (view === 'seq') onOpenWorkshop('sysml-seq');
    else if (view === 'uc') onOpenWorkshop('sysml-uc');
    else if (view === 'act') onOpenWorkshop('sysml-act');
  };

  /* ── SYSML COPILOT — POWERED BY GEMINI Handlers ────────────────────────── */
  const handleSendCopilot = async (
    message: string,
    overrideStage?: SysmlWorkflowStage,
    overrideMode?: SysmlCopilotMode
  ) => {
    const useStage = overrideStage || copilotStage;
    const useMode = overrideMode || copilotMode;
    if (overrideStage) setCopilotStage(overrideStage);
    if (overrideMode) setCopilotMode(overrideMode);

    const userTurn: CopilotChatTurn = {
      id: `u-${Date.now()}`,
      timestamp: new Date().toISOString(),
      role: 'user',
      stage: useStage,
      mode: useMode,
      text: message,
    };

    const nextHistory = [...copilotTurns, userTurn];
    setCopilotTurns(nextHistory);
    saveCopilotHistory(project.id, nextHistory);
    setCopilotLoading(true);
    pushActivity('copilot', `Requête (${useStage}/${useMode}) : ${message.slice(0, 72)}`);

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const latestExt = loadExtendedSysml(project);
      const res = await sendSysmlCopilotRequest({
        stage: useStage,
        mode: useMode,
        message,
        activeDiagram: currentView,
        project,
        extended: latestExt,
        brief,
        history: nextHistory,
        signal: ctrl.signal,
      });

      const replyTurn: CopilotChatTurn = res.ok && res.output
        ? {
            id: `a-${Date.now()}`,
            timestamp: new Date().toISOString(),
            role: 'assistant',
            stage: useStage,
            mode: useMode,
            text: res.output.summary,
            output: res.output,
            operations: res.operations || [],
            meta: res.meta,
          }
        : {
            id: `e-${Date.now()}`,
            timestamp: new Date().toISOString(),
            role: 'error',
            stage: useStage,
            mode: useMode,
            text: res.error || 'Erreur SysML Copilot.',
          };

      setCopilotTurns((prev) => {
        const updated = [...prev, replyTurn];
        saveCopilotHistory(project.id, updated);
        return updated;
      });
      if (!res.ok) {
        pushActivity('error', res.error || 'Erreur Copilot');
      } else {
        pushActivity(
          'copilot',
          `Réponse (${res.meta?.engine || 'ok'}) · ${res.operations?.length ?? 0} opération(s) proposée(s).`
        );
      }
    } finally {
      setCopilotLoading(false);
    }
  };

  const handleCancelCopilot = () => {
    abortRef.current?.abort();
    setCopilotLoading(false);
  };

  const handleClearCopilotHistory = () => {
    setCopilotTurns([]);
    saveCopilotHistory(project.id, []);
    onNotify('Historique SysML Copilot effacé pour ce projet.');
  };

  const recordSnapshot = (label: string, source: SysmlVersionSnapshot['source']) => {
    const snap = createSysmlSnapshot(project, loadExtendedSysml(project), label, source);
    setVersions((prev) => {
      const next = [...prev, snap].slice(-20);
      saveSysmlVersions(project.id, next);
      return next;
    });
  };

  const handleApproveAndApplyOp = (
    turnId: string,
    opId: string,
    editedPayload?: Record<string, unknown>
  ) => {
    const targetTurn = copilotTurns.find((t) => t.id === turnId);
    const targetOp = targetTurn?.operations?.find((o) => o.opId === opId);
    if (!targetOp) return;

    const opToApply = editedPayload ? { ...targetOp, payload: editedPayload } : targetOp;
    const latestExt = loadExtendedSysml(project);
    const outcome = applyApprovedSysmlOperation(opToApply, project, latestExt);

    if (outcome.ok) {
      if (opToApply.kind !== 'generate_diagram') {
        recordSnapshot(`Avant : ${opToApply.title.slice(0, 42)}`, 'copilot-apply');
        onUpdateProject(() => outcome.nextProject);
        if (outcome.extendedChanged) {
          saveExtendedSysml(project.id, outcome.nextExtended);
          setExtRevision((r) => r + 1);
        }
      }
      pushActivity('apply', outcome.message);
      onNotify(`✓ ${outcome.message}`);
      if (outcome.openDiagram) {
        selectSubView(outcome.openDiagram);
      }
    } else {
      pushActivity('error', `Opération bloquée (${opToApply.opId}) : ${outcome.message}`);
      onNotify(`⚠ ${outcome.message}`);
    }

    setCopilotTurns((prev) => {
      const updated = prev.map((t) => {
        if (t.id !== turnId || !t.operations) return t;
        return {
          ...t,
          operations: t.operations.map((o) =>
            o.opId === opId
              ? {
                  ...o,
                  payload: opToApply.payload,
                  status: outcome.ok ? ('applied' as const) : ('failed' as const),
                  appliedMessage: outcome.message,
                }
              : o
          ),
        };
      });
      saveCopilotHistory(project.id, updated);
      return updated;
    });
  };

  const handleRejectOp = (turnId: string, opId: string) => {
    setCopilotTurns((prev) => {
      const updated = prev.map((t) => {
        if (t.id !== turnId || !t.operations) return t;
        return {
          ...t,
          operations: t.operations.map((o) =>
            o.opId === opId ? { ...o, status: 'rejected' as const } : o
          ),
        };
      });
      saveCopilotHistory(project.id, updated);
      return updated;
    });
    pushActivity('reject', `Opération ${opId} rejetée par l’ingénieur.`);
  };

  const handleApplyAllPending = (turnId: string) => {
    const targetTurn = copilotTurns.find((t) => t.id === turnId);
    if (!targetTurn?.operations) return;
    const pending = targetTurn.operations.filter(
      (o) =>
        o.status === 'pending' &&
        o.supported &&
        o.kind !== 'unsupported_extension' &&
        o.kind !== 'validation_finding'
    );
    if (pending.length === 0) return;

    recordSnapshot(`Batch Copilot (${pending.length} ops)`, 'copilot-apply');
    let curProj = project;
    let curExt = loadExtendedSysml(project);
    let extDirty = false;
    let appliedCount = 0;
    const results = new Map<string, { ok: boolean; msg: string }>();

    for (const op of pending) {
      const out = applyApprovedSysmlOperation(op, curProj, curExt);
      results.set(op.opId, { ok: out.ok, msg: out.message });
      if (out.ok) {
        curProj = out.nextProject;
        curExt = out.nextExtended;
        if (out.extendedChanged) extDirty = true;
        appliedCount += 1;
      }
    }

    if (appliedCount > 0) {
      onUpdateProject(() => curProj);
      if (extDirty) {
        saveExtendedSysml(project.id, curExt);
        setExtRevision((r) => r + 1);
      }
      pushActivity('apply', `Lot approuvé : ${appliedCount}/${pending.length} opération(s) appliquée(s).`);
      onNotify(`✓ ${appliedCount}/${pending.length} opération(s) SysML appliquée(s) (Undo disponible).`);
    }

    setCopilotTurns((prev) => {
      const updated = prev.map((t) => {
        if (t.id !== turnId || !t.operations) return t;
        return {
          ...t,
          operations: t.operations.map((o) => {
            const r = results.get(o.opId);
            if (!r) return o;
            return {
              ...o,
              status: r.ok ? ('applied' as const) : ('failed' as const),
              appliedMessage: r.msg,
            };
          }),
        };
      });
      saveCopilotHistory(project.id, updated);
      return updated;
    });
  };

  const handleRollbackSnapshot = (snapshotId: string) => {
    const snap = versions.find((v) => v.id === snapshotId);
    if (!snap) return;
    onUpdateProject((prev) => ({
      ...prev,
      requirements: structuredClone(snap.requirements),
      bddBlocks: structuredClone(snap.bddBlocks),
      bddRelations: structuredClone(snap.bddRelations),
      ibd: structuredClone(snap.ibd),
    }));
    saveExtendedSysml(project.id, structuredClone(snap.extended));
    setExtRevision((r) => r + 1);
    pushActivity('rollback', `Version restaurée : « ${snap.label} ».`);
    onNotify(`↺ Modèle SysML restauré sur « ${snap.label} ».`);
  };

  const handleUndoLastApply = () => {
    if (versions.length === 0) return;
    const latest = versions[versions.length - 1];
    handleRollbackSnapshot(latest.id);
    setVersions((prev) => {
      const next = prev.slice(0, -1);
      saveSysmlVersions(project.id, next);
      return next;
    });
  };

  const pendingCopilotOpsCount = useMemo(
    () =>
      copilotTurns.reduce(
        (acc, t) =>
          acc +
          (t.operations?.filter(
            (o) =>
              o.status === 'pending' &&
              o.supported &&
              o.kind !== 'unsupported_extension' &&
              o.kind !== 'validation_finding'
          ).length ?? 0),
        0
      ),
    [copilotTurns]
  );

  const handleSyncIso = () => {
    const res = syncIsoMechanismIntoSysml(project);
    onUpdateProject(() => res.nextProject);
    const total = res.addedBlocks + res.addedParts + res.addedConnectors;
    onNotify(
      total > 0
        ? `Synchro ISO 3952 → SysML : +${res.addedBlocks} bloc(s), +${res.addedParts} part(s), +${res.addedConnectors} flux MEI.`
        : 'Modèle SysML déjà synchronisé avec tous les solides et liaisons ISO 3952.'
    );
  };

  const handleApplySeed = (seedId: SysmlSeedTemplate['id'], mode: 'replace' | 'merge') => {
    const tpl = SYSML_SEED_TEMPLATES.find((s) => s.id === seedId);
    onUpdateProject((prev) => applySysmlSeed(prev, seedId, mode));
    setSeedModalOpen(false);
    onNotify(
      `Gabarit SysML « ${tpl?.name ?? seedId} » ${
        mode === 'replace' ? 'chargé (réinitialisé)' : 'fusionné (additif)'
      }.`
    );
  };

  const handleQuickExport = (fmt: SysmlExportFormat) => {
    const content = exportUnifiedSysml(project, fmt);
    const ext =
      fmt === 'json' ? 'json' : fmt === 'markdown' ? 'md' : fmt === 'mermaid' ? 'mmd' : 'puml';
    const mime = fmt === 'json' ? 'application/json' : 'text/plain;charset=utf-8';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.id || 'si-studio'}-sysml.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Export SysML (${fmt.toUpperCase()}) téléchargé.`);
  };

  // Calcul des arêtes hiérarchiques BDD pour l'inspecteur SVG intégré
  const bddTree = useMemo(() => {
    const root =
      project.bddBlocks.find((b) => b.stereotype === 'system') ?? project.bddBlocks[0] ?? null;
    if (!root) return { root: null, children: [] as typeof project.bddBlocks };
    const childIds = new Set(
      project.bddRelations.filter((r) => r.from === root.id).map((r) => r.to)
    );
    const children = project.bddBlocks.filter((b) => b.id !== root.id && (childIds.has(b.id) || childIds.size === 0));
    return { root, children };
  }, [project.bddBlocks, project.bddRelations]);

  return (
    <div
      className={`relative flex h-full flex-col overflow-hidden transition-colors duration-500 ${
        labSurface === 'atrium' ? 'sysml-bricelab-atrium' : 'sysml-bricelab-wireframe'
      }`}
    >
      {/* Subtle bricelab.dev-inspired corner telemetry crosshairs (non-interactive) */}
      <span aria-hidden="true" className="pointer-events-none absolute left-2 top-12 z-10 select-none font-mono text-[10px] text-[#AEB7C0]/25">+</span>
      <span aria-hidden="true" className="pointer-events-none absolute right-2 top-12 z-10 select-none font-mono text-[10px] text-[#AEB7C0]/25">+</span>
      <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-2 z-10 select-none font-mono text-[10px] text-[#AEB7C0]/25">+</span>
      <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-2 z-10 select-none font-mono text-[10px] text-[#AEB7C0]/25">+</span>

      {/* Top micro architectural lab strip (bricelab.dev-inspired editorial telemetry) */}
      <div className="doom-mono z-20 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] bg-[#06080c]/92 px-3 py-1 text-[9px] uppercase tracking-[0.22em] text-[#68737E] lg:px-5">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-[#AEB7C0]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#20B879]" />
            SESSION {sessionHex}
          </span>
          <span className="hidden opacity-40 sm:inline">//</span>
          <span className="hidden text-[#A88A50] sm:inline">
            SYSML STUDIO — INTELLIGENT SYSTEMS ENGINEERING
          </span>
          <span className="hidden opacity-40 md:inline">·</span>
          <span className="hidden truncate max-w-[240px] text-slate-400 md:inline">
            {project.name}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden text-[#68737E] sm:inline">
            COHÉRENCE <strong className="text-[#E6EDF3]">{metrics.coherenceScore}%</strong>
          </span>
          <div className="inline-flex items-center rounded border border-white/10 bg-[#0d1117] p-0.5 text-[8.5px]">
            <button
              type="button"
              onClick={() => setLabSurface('wireframe')}
              className={`rounded px-1.5 py-0.5 transition cursor-pointer ${
                labSurface === 'wireframe'
                  ? 'bg-white/12 text-[#E6EDF3]'
                  : 'text-[#68737E] hover:text-white'
              }`}
            >
              WIREFRAME
            </button>
            <button
              type="button"
              onClick={() => setLabSurface('atrium')}
              className={`rounded px-1.5 py-0.5 transition cursor-pointer ${
                labSurface === 'atrium'
                  ? 'bg-[#A88A50]/25 text-[#E5D5B0]'
                  : 'text-[#68737E] hover:text-white'
              }`}
            >
              ATRIUM
            </button>
          </div>
        </div>
      </div>

      {/* Barre de sous-navigation SysML persistante & éditoriale (00..08) */}
      <div className="z-20 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#090d14]/88 px-3 py-2 backdrop-blur-md lg:px-5">
        <div className="no-scrollbar flex items-center gap-1 overflow-x-auto">
          {(
            [
              { id: 'home', idx: '00', label: 'Lab', Icon: LayoutDashboard, badge: `${metrics.coherenceScore}%` },
              { id: 'req', idx: '01', label: 'REQ', Icon: ClipboardCheck, badge: `${metrics.reqCount}` },
              { id: 'bdd', idx: '02', label: 'BDD', Icon: Boxes, badge: `${metrics.blockCount}` },
              { id: 'ibd', idx: '03', label: 'IBD', Icon: Workflow, badge: `${metrics.connectorCount}` },
              { id: 'stm', idx: '04', label: 'STM', Icon: GitCommitHorizontal, badge: 'états' },
              { id: 'seq', idx: '05', label: 'SEQ', Icon: ArrowLeftRight, badge: 'flux' },
              { id: 'uc', idx: '06', label: 'UC', Icon: Users, badge: 'acteurs' },
              { id: 'act', idx: '07', label: 'ACT', Icon: Activity, badge: 'proc.' },
              { id: 'matrix', idx: '08', label: 'Matrice', Icon: GitBranch, badge: `${validation.pkg.reqLinks.length}` },
              {
                id: 'copilot',
                idx: '09',
                label: 'Studio IA',
                Icon: Sparkles,
                badge: pendingCopilotOpsCount > 0 ? `${pendingCopilotOpsCount}` : '8 ét.',
              },
            ] as const
          ).map(({ id, idx, label, Icon, badge }) => {
            const active = currentView === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => selectSubView(id)}
                className={`relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[11px] font-medium transition cursor-pointer ${
                  active ? 'text-[#E6EDF3]' : 'text-[#AEB7C0]/80 hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="sysml-subnav-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className={`absolute inset-0 rounded-md border ${
                      labSurface === 'atrium'
                        ? 'border-[#A88A50]/65 bg-[#A88A50]/14'
                        : 'border-[#00F5D4]/55 bg-[#00F5D4]/12 shadow-[0_0_16px_-6px_rgba(0,245,212,0.6)]'
                    }`}
                  />
                )}
                <span className="doom-mono relative z-10 text-[8.5px] text-[#68737E]">{idx}</span>
                <Icon
                  className={`relative z-10 h-3.5 w-3.5 ${
                    active
                      ? labSurface === 'atrium'
                        ? 'text-[#E5D5B0]'
                        : 'text-[#00F5D4]'
                      : 'text-[#68737E]'
                  }`}
                />
                <span className="relative z-10 font-semibold tracking-wide">{label}</span>
                <span
                  className={`doom-mono relative z-10 rounded px-1 py-0.5 text-[8px] ${
                    active
                      ? labSurface === 'atrium'
                        ? 'bg-[#A88A50]/25 text-[#F0E3C2]'
                        : 'bg-[#00F5D4]/20 text-cyan-100'
                      : 'bg-white/[0.05] text-[#68737E]'
                  }`}
                >
                  {badge}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Statut Zod en direct */}
          <span
            title={
              validation.zodOk
                ? 'Package UnifiedSysmlPackage conforme au schéma Zod v4'
                : `${validation.issues.length} anomalie(s) Zod détectée(s)`
            }
            className={`hidden items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1 font-mono text-[10px] font-semibold sm:inline-flex ${
              validation.zodOk
                ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'
                : 'border-amber-400/40 bg-amber-500/15 text-amber-200'
            }`}
          >
            {validation.zodOk ? (
              <ShieldCheck className="h-3 w-3" />
            ) : (
              <AlertTriangle className="h-3 w-3" />
            )}
            Zod {validation.zodOk ? 'OK' : `${validation.issues.length} warn`}
          </span>

          <button
            type="button"
            onClick={() => setCopilotDrawerOpen((v) => !v)}
            title="Ouvrir le panneau persistant SYSML COPILOT — POWERED BY GEMINI"
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1 font-mono text-[10.5px] font-semibold transition cursor-pointer ${
              copilotDrawerOpen
                ? 'border-[#20B879] bg-[#087A50] text-white'
                : 'border-[#20B879]/55 bg-[#063C2C]/65 text-[#7BF0BE] hover:bg-[#087A50]/50'
            }`}
          >
            <Bot className="h-3.5 w-3.5" />
            Copilot Gemini
            {pendingCopilotOpsCount > 0 && (
              <span className="ml-0.5 rounded bg-black/40 px-1 text-[9px] text-amber-300">
                {pendingCopilotOpsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={handleSyncIso}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-2.5 py-1 font-mono text-[10.5px] font-semibold text-cyan-200 transition hover:bg-cyan-500/20 cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" />
            Sync ISO→SysML
          </button>

          <button
            type="button"
            onClick={() => setSeedModalOpen(true)}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-violet-400/35 bg-violet-500/10 px-2.5 py-1 font-mono text-[10.5px] font-semibold text-violet-200 transition hover:bg-violet-500/20 cursor-pointer"
          >
            <Database className="h-3 w-3" />
            Gabarits / Reset
          </button>

          <button
            type="button"
            onClick={() => handleQuickExport('mermaid')}
            title="Exporter le diagramme Mermaid (.mmd)"
            className="hidden items-center gap-1 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900/90 px-2 py-1 font-mono text-[10px] text-slate-300 transition hover:border-cyan-400/40 hover:text-white md:inline-flex cursor-pointer"
          >
            <Download className="h-3 w-3" />
            .mmd
          </button>
        </div>
      </div>

      {/* Bandeau d'assistance si le modèle SysML est complètement vide */}
      {emptyModel && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-400/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-100">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-300 shrink-0" />
            <span>
              Ce projet ne contient pas encore d’éléments SysML. Peuplez-le en un clic depuis un
              gabarit industriel ou vos solides ISO 3952.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleApplySeed('eps-steering', 'replace')}
              className="rounded-lg bg-amber-400 px-3 py-1 font-mono text-[11px] font-bold text-slate-950 hover:bg-amber-300 cursor-pointer"
            >
              Charger Direction EPS
            </button>
            <button
              type="button"
              onClick={handleSyncIso}
              className="rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-3 py-1 font-mono text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/25 cursor-pointer"
            >
              Importer ISO 3952
            </button>
          </div>
        </div>
      )}

      {/* Contenu principal de l'atelier SysML actif */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {currentView === 'home' && (
          <div className="h-full overflow-y-auto">
            <SysMLHomeWorkshop
              project={project}
              onUpdateProject={onUpdateProject}
              onOpenWorkshop={(id) => {
                setMatrixMode(false);
                onOpenWorkshop(id);
              }}
              onNotify={onNotify}
            />
          </div>
        )}

        {currentView === 'copilot' && (
          <div className="h-full overflow-y-auto p-3 lg:p-5">
            <SysMLGuidedStudioPanel
              project={project}
              extended={extendedBundle}
              brief={brief}
              onBriefChange={handleBriefChange}
              stage={copilotStage}
              onStageChange={setCopilotStage}
              mode={copilotMode}
              onModeChange={setCopilotMode}
              turns={copilotTurns}
              loading={copilotLoading}
              versions={versions}
              activity={activity}
              onSend={(msg, st, md) => void handleSendCopilot(msg, st, md)}
              onCancel={handleCancelCopilot}
              onClearHistory={handleClearCopilotHistory}
              onApproveAndApply={handleApproveAndApplyOp}
              onRejectOp={handleRejectOp}
              onApplyAllPending={handleApplyAllPending}
              onCreateManualSnapshot={(lbl) => {
                recordSnapshot(lbl, 'manual');
                onNotify(`✓ Instantané « ${lbl} » enregistré.`);
              }}
              onRollbackSnapshot={handleRollbackSnapshot}
              onUndoLastApply={handleUndoLastApply}
              onOpenDiagram={(d: SupportedSysmlDiagramId) => selectSubView(d)}
              onOpenQcAudit={onOpenQcAudit}
              onNotify={onNotify}
            />
          </div>
        )}

        {currentView === 'req' && (
          <SysMLReqWorkshop
            project={project}
            selectedSolidId={selectedSolidId}
            onUpdateProject={onUpdateProject}
            onRunAuditPrompt={onRunAuditPrompt}
            onOpenQcAudit={onOpenQcAudit}
            onNotify={onNotify}
          />
        )}

        {currentView === 'bdd' && (
          <SysMLBddWorkshop
            project={project}
            selectedSolidId={selectedSolidId}
            onSelectSolid={onSelectSolid}
            onUpdateProject={onUpdateProject}
            onNotify={onNotify}
          />
        )}

        {currentView === 'ibd' && (
          <SysMLIbdWorkshop
            project={project}
            selectedSolidId={selectedSolidId}
            onSelectSolid={onSelectSolid}
            onUpdateProject={onUpdateProject}
            onNotify={onNotify}
          />
        )}

        {(currentView === 'stm' || currentView === 'seq' || currentView === 'uc' || currentView === 'act') && (
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center gap-2 text-xs text-cyan-300">
                <Loader2 className="h-4 w-4 animate-spin" />
                Chargement de l’éditeur SysML {currentView.toUpperCase()}…
              </div>
            }
          >
            <SysMLFullDiagramStudio
              key={`${project.id}-${extRevision}`}
              mode={currentView}
              project={project}
              onNotify={onNotify}
              onOpenSpark={() => onOpenWorkshop('spark')}
            />
          </Suspense>
        )}

        {currentView === 'matrix' && (
          <div className="h-full overflow-y-auto p-4 lg:p-6">
            <div className="mx-auto max-w-[1440px] space-y-6 pb-12">
              {/* En-tête de la vue Matrice & Arbre */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-cyan-500/25 bg-slate-950/80 p-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Matrice de Traçabilité REQ ↔ BDD &amp; Bilan Flux MEI
                  </h2>
                  <p className="text-xs text-slate-400">
                    Relations normalisées SysML v1.6 : <code className="text-cyan-300">deriveReqt</code>,{' '}
                    <code className="text-emerald-300">satisfy</code>,{' '}
                    <code className="text-amber-300">verify</code> et hiérarchie BDD interactive.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['json', 'markdown', 'mermaid', 'plantuml'] as SysmlExportFormat[]).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => handleQuickExport(fmt)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-[10.5px] font-semibold uppercase text-slate-200 hover:border-cyan-400/50 hover:text-cyan-200 cursor-pointer"
                    >
                      <Download className="h-3 w-3" />
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>

              {/* KPI Flux MEI */}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3.5">
                  <div className="font-mono text-[10px] uppercase text-amber-300">Flux Énergie</div>
                  <div className="mt-1 font-display text-2xl font-bold text-white">
                    {metrics.energyFlowCount}
                  </div>
                  <div className="text-[11px] text-amber-100/75">Mécanique / Électrique / Fluide</div>
                </div>
                <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3.5">
                  <div className="font-mono text-[10px] uppercase text-emerald-300">Flux Matière</div>
                  <div className="mt-1 font-display text-2xl font-bold text-white">
                    {metrics.matterFlowCount}
                  </div>
                  <div className="text-[11px] text-emerald-100/75">Matière d’œuvre / Pièces / Air</div>
                </div>
                <div className="rounded-xl border border-sky-400/30 bg-sky-500/10 p-3.5">
                  <div className="font-mono text-[10px] uppercase text-sky-300">Flux Information</div>
                  <div className="mt-1 font-display text-2xl font-bold text-white">
                    {metrics.infoFlowCount}
                  </div>
                  <div className="text-[11px] text-sky-100/75">Capteurs / Consignes / Bus CAN</div>
                </div>
                <div className="rounded-xl border border-cyan-400/30 bg-cyan-500/10 p-3.5">
                  <div className="font-mono text-[10px] uppercase text-cyan-300">Couverture REQ</div>
                  <div className="mt-1 font-display text-2xl font-bold text-white">
                    {metrics.coveragePct}%
                  </div>
                  <div className="text-[11px] text-cyan-100/75">
                    {metrics.coveredReqCount}/{metrics.reqCount} satisfaites · {metrics.verifiedPct}% vérifiées
                  </div>
                </div>
              </div>

              {/* Arbre hiérarchique SVG BDD */}
              {bddTree.root && (
                <div className="rounded-2xl border border-slate-800 bg-slate-950/75 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                      Arborescence BDD instantanée ({project.bddBlocks.length} blocs · {project.bddRelations.length} relations)
                    </span>
                    <button
                      type="button"
                      onClick={() => selectSubView('bdd')}
                      className="rounded-lg border border-cyan-400/30 px-2.5 py-1 font-mono text-[10px] text-cyan-200 hover:bg-cyan-500/15 cursor-pointer"
                    >
                      Ouvrir l’éditeur BDD →
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <svg
                      viewBox={`0 0 ${Math.max(760, bddTree.children.length * 160 + 80)} 210`}
                      className="h-[195px] w-full min-w-[680px]"
                    >
                      {(() => {
                        const totalW = Math.max(760, bddTree.children.length * 160 + 80);
                        const rootX = totalW / 2;
                        const rootY = 36;
                        const step = bddTree.children.length > 0 ? (totalW - 100) / bddTree.children.length : 200;
                        return (
                          <>
                            {bddTree.children.map((ch, idx) => {
                              const cx = 50 + step * idx + step / 2;
                              const cy = 152;
                              const rel = project.bddRelations.find(
                                (r) => r.from === bddTree.root!.id && r.to === ch.id
                              );
                              return (
                                <g key={ch.id}>
                                  <path
                                    d={`M ${rootX} ${rootY + 28} L ${rootX} 92 L ${cx} 92 L ${cx} ${cy - 26}`}
                                    fill="none"
                                    stroke="#00F5D4"
                                    strokeOpacity={0.5}
                                    strokeWidth={1.6}
                                  />
                                  <polygon
                                    points={`${rootX},${rootY + 28} ${rootX - 5},${rootY + 35} ${rootX},${rootY + 42} ${rootX + 5},${rootY + 35}`}
                                    fill={rel?.type === 'aggregation' ? '#050912' : '#00F5D4'}
                                    stroke="#00F5D4"
                                    strokeWidth={1.2}
                                  />
                                  <rect
                                    x={cx - 66}
                                    y={cy - 26}
                                    width={132}
                                    height={52}
                                    rx={10}
                                    fill="#0c1527"
                                    stroke="rgba(56,189,248,0.45)"
                                    strokeWidth={1.2}
                                  />
                                  <text
                                    x={cx}
                                    y={cy - 9}
                                    textAnchor="middle"
                                    fill="#7dd3fc"
                                    fontSize="9"
                                    fontFamily="monospace"
                                  >
                                    «{ch.stereotype}»
                                  </text>
                                  <text
                                    x={cx}
                                    y={cy + 8}
                                    textAnchor="middle"
                                    fill="#f8fafc"
                                    fontSize="10.5"
                                    fontWeight="bold"
                                  >
                                    {ch.name.slice(0, 19)}
                                  </text>
                                  <text
                                    x={cx}
                                    y={cy + 20}
                                    textAnchor="middle"
                                    fill="#94a3b8"
                                    fontSize="8.5"
                                    fontFamily="monospace"
                                  >
                                    {ch.values.length} val · {ch.solidIds.length} sol.
                                  </text>
                                </g>
                              );
                            })}
                            <rect
                              x={rootX - 110}
                              y={rootY - 22}
                              width={220}
                              height={50}
                              rx={12}
                              fill="#082436"
                              stroke="#00F5D4"
                              strokeWidth={1.8}
                            />
                            <text
                              x={rootX}
                              y={rootY - 4}
                              textAnchor="middle"
                              fill="#00F5D4"
                              fontSize="9.5"
                              fontFamily="monospace"
                            >
                              «{bddTree.root.stereotype}» · {bddTree.root.id}
                            </text>
                            <text
                              x={rootX}
                              y={rootY + 14}
                              textAnchor="middle"
                              fill="#ffffff"
                              fontSize="12"
                              fontWeight="bold"
                            >
                              {bddTree.root.name.slice(0, 28)}
                            </text>
                          </>
                        );
                      })()}
                    </svg>
                  </div>
                </div>
              )}

              {/* Matrice interactive REQ x BDD */}
              <div className="rounded-2xl border border-slate-800 bg-slate-950/75 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                    Matrice de satisfaction REQ × BDD (cliquable pour lier/délier)
                  </span>
                  <div className="flex items-center gap-1">
                    {(['all', 'satisfy', 'deriveReqt', 'verify'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setRelationFilter(f)}
                        className={`rounded-lg px-2 py-0.5 font-mono text-[10px] cursor-pointer ${
                          relationFilter === f
                            ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-400/50'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {f === 'all' ? 'Toutes' : `«${f}»`}
                      </button>
                    ))}
                  </div>
                </div>

                {project.requirements.length === 0 || project.bddBlocks.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">
                    Ajoutez au moins une exigence et un bloc BDD (ou chargez un gabarit) pour afficher la matrice.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left font-mono text-[11px]">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          <th className="py-2 pr-3">Exigence (REQ)</th>
                          <th className="py-2 px-2">Statut</th>
                          {project.bddBlocks.map((b) => (
                            <th key={b.id} className="max-w-[110px] truncate px-2 py-2 text-center text-[10px]">
                              {b.name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {project.requirements.map((req) => (
                          <tr key={req.id} className="border-b border-slate-800/60 hover:bg-slate-900/50">
                            <td className="py-2 pr-3">
                              <div className="font-bold text-white">{req.id}</div>
                              <div className="max-w-[240px] truncate font-sans text-[11px] text-slate-400">
                                {req.title}
                              </div>
                            </td>
                            <td className="px-2 py-2">
                              <span
                                className={`inline-block rounded-md px-1.5 py-0.5 text-[9.5px] font-bold ${
                                  req.status === 'Vérifié'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : req.status === 'Partiel'
                                      ? 'bg-amber-500/20 text-amber-300'
                                      : 'bg-slate-800 text-slate-300'
                                }`}
                              >
                                {req.status}
                              </span>
                            </td>
                            {project.bddBlocks.map((blk) => {
                              const linked = req.satisfiedBy.includes(blk.id);
                              return (
                                <td key={blk.id} className="px-2 py-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onUpdateProject((prev) => ({
                                        ...prev,
                                        requirements: prev.requirements.map((r) =>
                                          r.id === req.id
                                            ? {
                                                ...r,
                                                satisfiedBy: linked
                                                  ? r.satisfiedBy.filter((x) => x !== blk.id)
                                                  : [...r.satisfiedBy, blk.id],
                                              }
                                            : r
                                        ),
                                      }));
                                    }}
                                    title={`${blk.name} «satisfy» ${req.id}`}
                                    className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border transition cursor-pointer ${
                                      linked
                                        ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300'
                                        : 'border-slate-800 bg-slate-900/50 text-slate-600 hover:border-cyan-400/40'
                                    }`}
                                  >
                                    {linked ? <CheckCircle2 className="h-3.5 w-3.5" /> : '·'}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Liste filtrée des liens SysML v1.6 normalisés */}
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {validation.pkg.reqLinks
                    .filter((l) => relationFilter === 'all' || l.kind === relationFilter)
                    .slice(0, 24)
                    .map((l) => (
                      <span
                        key={l.id}
                        className="rounded-lg border border-slate-800 bg-slate-900/80 px-2 py-0.5 font-mono text-[10px] text-slate-300"
                      >
                        <strong className="text-white">{l.sourceId}</strong>{' '}
                        <span className="text-cyan-300">«{l.kind}»</span>{' '}
                        <strong className="text-emerald-300">{l.targetId}</strong>
                      </span>
                    ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Modale de sélection de gabarits SysML réalistes */}
      {seedModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-2xl border border-cyan-500/35 bg-[#070d1b] p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  Gabarits &amp; Réinitialisation SysML v1.6
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Peuplez instantanément les ateliers <code>REQ</code>, <code>BDD</code> et{' '}
                  <code>IBD</code> avec des données industrielles cohérentes et modifiables.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSeedModalOpen(false)}
                className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950 p-1.5 font-mono text-[11px]">
              <button
                type="button"
                onClick={() => setSeedApplyMode('merge')}
                className={`flex-1 rounded-lg py-1.5 font-semibold cursor-pointer ${
                  seedApplyMode === 'merge'
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                    : 'text-slate-400'
                }`}
              >
                Fusionner (additif — préserve l’existant)
              </button>
              <button
                type="button"
                onClick={() => setSeedApplyMode('replace')}
                className={`flex-1 rounded-lg py-1.5 font-semibold cursor-pointer ${
                  seedApplyMode === 'replace'
                    ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                    : 'text-slate-400'
                }`}
              >
                <RotateCcw className="mr-1 inline h-3 w-3" />
                Remplacer (réinitialiser SysML)
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {SYSML_SEED_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleApplySeed(tpl.id, seedApplyMode)}
                  className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 text-left transition hover:border-cyan-400/55 hover:bg-slate-900 cursor-pointer"
                >
                  <div>
                    <span className={`inline-block rounded-md border px-2 py-0.5 font-mono text-[9.5px] font-bold ${tpl.accentClass}`}>
                      {tpl.levelBadge}
                    </span>
                    <div className="mt-2 font-display text-sm font-bold text-white">{tpl.name}</div>
                    <div className="font-mono text-[10px] text-slate-400">{tpl.domain}</div>
                    <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-300">
                      {tpl.summary}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center gap-2 border-t border-slate-800 pt-2 font-mono text-[10px] text-cyan-300">
                    <span>{tpl.requirements.length} REQ</span>
                    <span>·</span>
                    <span>{tpl.bddBlocks.length} BDD</span>
                    <span>·</span>
                    <span>{tpl.ibd.connectors.length} flux IBD</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {/* Persistent side-by-side SYSML COPILOT — POWERED BY GEMINI drawer across all tabs */}
      {currentView !== 'copilot' && (
        <SysMLCopilotDrawer
          open={copilotDrawerOpen}
          onClose={() => setCopilotDrawerOpen(false)}
          activeDiagram={currentView}
          stage={copilotStage}
          onStageChange={setCopilotStage}
          mode={copilotMode}
          onModeChange={setCopilotMode}
          turns={copilotTurns}
          loading={copilotLoading}
          onSend={(msg, st, md) => void handleSendCopilot(msg, st, md)}
          onCancel={handleCancelCopilot}
          onClearHistory={handleClearCopilotHistory}
          onApproveAndApply={handleApproveAndApplyOp}
          onRejectOp={handleRejectOp}
          onApplyAllPending={handleApplyAllPending}
          onUndoLastApply={handleUndoLastApply}
          canUndo={versions.length > 0}
        />
      )}
    </div>
  );
};
