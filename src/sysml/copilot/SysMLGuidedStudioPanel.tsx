import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileText,
  FolderTree,
  GitBranch,
  History,
  Info,
  Layers,
  Lock,
  Play,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Workflow,
} from 'lucide-react';
import type { MechaProject } from '../../types/mecha';
import type { SysMLExtendedBundle } from '../sysmlExtendedTypes';
import {
  diffSnapshotCounts,
  SYSML_WORKFLOW_STAGES,
  type CopilotChatTurn,
  type StructuredProjectBrief,
  type SupportedSysmlDiagramId,
  type SysmlActivityEvent,
  type SysmlCopilotMode,
  type SysmlVersionSnapshot,
  type SysmlWorkflowStage,
} from './sysmlCopilotSchema';
import { buildEngineeringDocMarkdown } from './sysmlCopilotClient';
import { OperationApprovalCard, SysMLCopilotDrawer } from './SysMLCopilotDrawer';

interface SysMLGuidedStudioPanelProps {
  project: MechaProject;
  extended: SysMLExtendedBundle;
  brief: StructuredProjectBrief;
  onBriefChange: (next: StructuredProjectBrief) => void;
  stage: SysmlWorkflowStage;
  onStageChange: (stage: SysmlWorkflowStage) => void;
  mode: SysmlCopilotMode;
  onModeChange: (mode: SysmlCopilotMode) => void;
  turns: CopilotChatTurn[];
  loading: boolean;
  versions: SysmlVersionSnapshot[];
  activity: SysmlActivityEvent[];
  onSend: (message: string, overrideStage?: SysmlWorkflowStage, overrideMode?: SysmlCopilotMode) => void;
  onCancel: () => void;
  onClearHistory: () => void;
  onApproveAndApply: (turnId: string, opId: string, editedPayload?: Record<string, unknown>) => void;
  onRejectOp: (turnId: string, opId: string) => void;
  onApplyAllPending: (turnId: string) => void;
  onCreateManualSnapshot: (label: string) => void;
  onRollbackSnapshot: (snapshotId: string) => void;
  onUndoLastApply: () => void;
  onOpenDiagram: (diagram: SupportedSysmlDiagramId) => void;
  onOpenQcAudit: () => void;
  onNotify: (msg: string) => void;
}

type InspectorTab = 'inspector' | 'versions' | 'activity' | 'docs';

const SUPPORTED_CARDS: Array<{
  id: SupportedSysmlDiagramId;
  code: string;
  label: string;
  desc: string;
}> = [
  { id: 'req', code: 'REQ', label: 'Exigences', desc: 'Exigences, critères, dérivation & satisfaction' },
  { id: 'bdd', code: 'BDD', label: 'Définition de Blocs', desc: 'Blocs, stéréotypes, valeurs & relations' },
  { id: 'ibd', code: 'IBD', label: 'Blocs Internes', desc: 'Parties, ports & connecteurs MEI' },
  { id: 'stm', code: 'STM', label: 'Machine à États', desc: 'États, transitions, événements & gardes' },
  { id: 'seq', code: 'SEQ', label: 'Séquence', desc: 'Lignes de vie, messages & fragments' },
  { id: 'uc', code: 'UC', label: 'Cas d’Utilisation', desc: 'Acteurs, frontière système & inclusions' },
  { id: 'act', code: 'ACT', label: 'Activité', desc: 'Décomposition fonctionnelle & swimlanes' },
];

export const SysMLGuidedStudioPanel: React.FC<SysMLGuidedStudioPanelProps> = ({
  project,
  extended,
  brief,
  onBriefChange,
  stage,
  onStageChange,
  mode,
  onModeChange,
  turns,
  loading,
  versions,
  activity,
  onSend,
  onCancel,
  onClearHistory,
  onApproveAndApply,
  onRejectOp,
  onApplyAllPending,
  onCreateManualSnapshot,
  onRollbackSnapshot,
  onUndoLastApply,
  onOpenDiagram,
  onOpenQcAudit,
  onNotify,
}) => {
  const [selectedItem, setSelectedItem] = useState<{
    kind: 'req' | 'block' | 'part';
    id: string;
  } | null>(null);
  const [rightTab, setRightTab] = useState<InspectorTab>('inspector');
  const [compareSnapId, setCompareSnapId] = useState<string>('');
  const [snapLabel, setSnapLabel] = useState('');

  const activeStageMeta = useMemo(
    () => SYSML_WORKFLOW_STAGES.find((s) => s.id === stage) || SYSML_WORKFLOW_STAGES[0],
    [stage]
  );

  // Pending operations across all turns for Stage 6 Model Construction review
  const allPendingOps = useMemo(() => {
    const list: Array<{ turnId: string; op: NonNullable<CopilotChatTurn['operations']>[number] }> = [];
    for (const t of turns) {
      if (!t.operations) continue;
      for (const op of t.operations) {
        if (op.status === 'pending') list.push({ turnId: t.id, op });
      }
    }
    return list;
  }, [turns]);

  // Deterministic real-time consistency counters (heuristic — never formal proof)
  const consistency = useMemo(() => {
    const unsatisfiedReqs = project.requirements.filter((r) => r.satisfiedBy.length === 0);
    const ambiguousReqs = project.requirements.filter((r) =>
      /\b(rapide|optimal|bon|fiable|facile|fast|good|etc\.|tbd)\b/i.test(`${r.text} ${r.criterion}`)
    );
    const connectedBlockIds = new Set<string>();
    for (const rel of project.bddRelations) {
      connectedBlockIds.add(rel.from);
      connectedBlockIds.add(rel.to);
    }
    const orphanBlocks =
      project.bddBlocks.length > 1
        ? project.bddBlocks.filter((b) => !connectedBlockIds.has(b.id))
        : [];
    const connectedParts = new Set<string>();
    for (const c of project.ibd.connectors) {
      connectedParts.add(c.fromPartId);
      connectedParts.add(c.toPartId);
    }
    const isolatedParts =
      project.ibd.parts.length > 1
        ? project.ibd.parts.filter((pt) => !connectedParts.has(pt.id))
        : [];
    return { unsatisfiedReqs, ambiguousReqs, orphanBlocks, isolatedParts };
  }, [project]);

  const inspectedObject = useMemo(() => {
    if (!selectedItem) return null;
    if (selectedItem.kind === 'req') {
      return project.requirements.find((r) => r.id === selectedItem.id) || null;
    }
    if (selectedItem.kind === 'block') {
      return project.bddBlocks.find((b) => b.id === selectedItem.id) || null;
    }
    return project.ibd.parts.find((p) => p.id === selectedItem.id) || null;
  }, [selectedItem, project]);

  const docMarkdown = useMemo(
    () => buildEngineeringDocMarkdown(project, extended, brief),
    [project, extended, brief]
  );

  const exportMarkdown = () => {
    const blob = new Blob([docMarkdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(project.name || 'sysml-project').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-dossier-sysml.md`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Dossier d’ingénierie SysML (.md) exporté.');
  };

  const runCurrentStage = () => {
    const contextText =
      stage === 'stage1_definition' || stage === 'stage2_discovery'
        ? `${activeStageMeta.defaultPrompt}\n\nDescription du projet : ${brief.description || project.sourceSummary || project.subtitle || project.name}`
        : activeStageMeta.defaultPrompt;
    onSend(contextText, activeStageMeta.id, activeStageMeta.defaultMode);
  };

  const comparedSnapshot = versions.find((v) => v.id === compareSnapId) || versions[versions.length - 1];

  return (
    <div className="space-y-4">
      {/* Studio Banner + 8-Stage Stepper */}
      <div className="rounded-xl border border-[#087A50]/50 bg-[#0a0f16] p-4 shadow-lg">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded border border-[#A88A50]/50 bg-[#080A0D] px-2.5 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.18em] text-[#C9AD72]">
              <Sparkles className="h-3 w-3 text-[#20B879]" />
              SYSML COPILOT — POWERED BY GEMINI · WORKFLOW GUIDÉ 8 ÉTAPES
            </div>
            <h2 className="mt-1.5 text-lg font-bold text-slate-100">
              {activeStageMeta.step}. {activeStageMeta.title}
            </h2>
            <p className="mt-0.5 max-w-3xl text-xs text-slate-400">{activeStageMeta.description}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={runCurrentStage}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#20B879]/80 bg-[#087A50] px-3.5 py-2 font-mono text-[10.5px] font-semibold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              Exécuter l’étape {activeStageMeta.step} avec Copilot
            </button>
            <button
              type="button"
              onClick={onOpenQcAudit}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-[10px] text-slate-200 hover:border-cyan-400/60 cursor-pointer"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-cyan-300" />
              Audit QC déterministe
            </button>
          </div>
        </div>

        {/* 8 Stage Pills */}
        <div className="mt-3.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-8">
          {SYSML_WORKFLOW_STAGES.map((st) => {
            const active = st.id === stage;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  onStageChange(st.id);
                  onModeChange(st.defaultMode);
                }}
                className={`rounded-lg border px-2 py-2 text-left font-mono text-[9.5px] transition cursor-pointer ${
                  active
                    ? 'border-[#20B879] bg-[#063C2C]/70 font-bold text-[#7BF0BE]'
                    : 'border-slate-800 bg-[#0d141f] text-slate-400 hover:border-slate-600 hover:text-slate-200'
                }`}
              >
                <div className="truncate">{st.shortLabel}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main 3-Column IDE Layout: Project Explorer | Center Workspace | Persistent AI Copilot */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* LEFT: Project Explorer (2 cols) */}
        <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-[#0a0f16] p-3 xl:col-span-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-200">
              <FolderTree className="h-3.5 w-3.5 text-[#20B879]" />
              Explorateur Modèle
            </span>
            <span className="font-mono text-[9px] text-slate-500">
              {project.requirements.length + project.bddBlocks.length + project.ibd.parts.length} él.
            </span>
          </div>

          <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1 text-[11px]">
            {/* Requirements */}
            <div>
              <div className="mb-1 flex items-center justify-between font-mono text-[9px] uppercase text-cyan-300">
                <span className="flex items-center gap-1">
                  <ClipboardCheck className="h-3 w-3" /> Exigences ({project.requirements.length})
                </span>
                <button
                  type="button"
                  onClick={() => onOpenDiagram('req')}
                  className="text-[8.5px] text-slate-400 hover:text-cyan-200 cursor-pointer"
                >
                  Ouvrir ↗
                </button>
              </div>
              <div className="space-y-0.5">
                {project.requirements.length === 0 ? (
                  <div className="text-[10px] italic text-slate-500">Aucune exigence.</div>
                ) : (
                  project.requirements.slice(0, 18).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setSelectedItem({ kind: 'req', id: r.id });
                        setRightTab('inspector');
                      }}
                      className={`flex w-full items-center justify-between truncate rounded px-2 py-1 text-left text-[10.5px] cursor-pointer ${
                        selectedItem?.id === r.id
                          ? 'bg-[#063C2C]/70 text-emerald-200'
                          : 'text-slate-300 hover:bg-slate-900'
                      }`}
                    >
                      <span className="truncate">
                        <span className="mr-1 font-mono text-[9px] text-cyan-400">{r.id}</span>
                        {r.title}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* BDD Blocks */}
            <div>
              <div className="mb-1 flex items-center justify-between font-mono text-[9px] uppercase text-emerald-300">
                <span className="flex items-center gap-1">
                  <Boxes className="h-3 w-3" /> Blocs BDD ({project.bddBlocks.length})
                </span>
                <button
                  type="button"
                  onClick={() => onOpenDiagram('bdd')}
                  className="text-[8.5px] text-slate-400 hover:text-emerald-200 cursor-pointer"
                >
                  Ouvrir ↗
                </button>
              </div>
              <div className="space-y-0.5">
                {project.bddBlocks.length === 0 ? (
                  <div className="text-[10px] italic text-slate-500">Aucun bloc BDD.</div>
                ) : (
                  project.bddBlocks.slice(0, 18).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setSelectedItem({ kind: 'block', id: b.id });
                        setRightTab('inspector');
                      }}
                      className={`flex w-full items-center justify-between truncate rounded px-2 py-1 text-left text-[10.5px] cursor-pointer ${
                        selectedItem?.id === b.id
                          ? 'bg-[#063C2C]/70 text-emerald-200'
                          : 'text-slate-300 hover:bg-slate-900'
                      }`}
                    >
                      <span className="truncate">
                        <span className="mr-1 font-mono text-[9px] text-emerald-400">{b.id}</span>
                        {b.name}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* IBD Parts */}
            <div>
              <div className="mb-1 flex items-center justify-between font-mono text-[9px] uppercase text-amber-300">
                <span className="flex items-center gap-1">
                  <Workflow className="h-3 w-3" /> Parties IBD ({project.ibd.parts.length})
                </span>
                <button
                  type="button"
                  onClick={() => onOpenDiagram('ibd')}
                  className="text-[8.5px] text-slate-400 hover:text-amber-200 cursor-pointer"
                >
                  Ouvrir ↗
                </button>
              </div>
              <div className="space-y-0.5">
                {project.ibd.parts.slice(0, 14).map((pt) => (
                  <button
                    key={pt.id}
                    type="button"
                    onClick={() => {
                      setSelectedItem({ kind: 'part', id: pt.id });
                      setRightTab('inspector');
                    }}
                    className={`flex w-full items-center justify-between truncate rounded px-2 py-1 text-left text-[10.5px] cursor-pointer ${
                      selectedItem?.id === pt.id
                        ? 'bg-[#063C2C]/70 text-emerald-200'
                        : 'text-slate-300 hover:bg-slate-900'
                    }`}
                  >
                    <span className="truncate">
                      <span className="mr-1 font-mono text-[9px] text-amber-400">{pt.id}</span>
                      {pt.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Behavioral counts summary */}
          <div className="mt-auto grid grid-cols-2 gap-1.5 border-t border-slate-800 pt-2.5 font-mono text-[9px]">
            <button
              type="button"
              onClick={() => onOpenDiagram('stm')}
              className="rounded border border-slate-800 bg-[#0d141f] p-1.5 text-left hover:border-slate-600 cursor-pointer"
            >
              <div className="text-slate-400">STM États</div>
              <div className="text-xs font-bold text-slate-100">{extended.stm.nodes.length}</div>
            </button>
            <button
              type="button"
              onClick={() => onOpenDiagram('seq')}
              className="rounded border border-slate-800 bg-[#0d141f] p-1.5 text-left hover:border-slate-600 cursor-pointer"
            >
              <div className="text-slate-400">SEQ Msgs</div>
              <div className="text-xs font-bold text-slate-100">{extended.seq.messages.length}</div>
            </button>
            <button
              type="button"
              onClick={() => onOpenDiagram('uc')}
              className="rounded border border-slate-800 bg-[#0d141f] p-1.5 text-left hover:border-slate-600 cursor-pointer"
            >
              <div className="text-slate-400">UC Cas</div>
              <div className="text-xs font-bold text-slate-100">{extended.uc.nodes.length}</div>
            </button>
            <button
              type="button"
              onClick={() => onOpenDiagram('act')}
              className="rounded border border-slate-800 bg-[#0d141f] p-1.5 text-left hover:border-slate-600 cursor-pointer"
            >
              <div className="text-slate-400">ACT Actions</div>
              <div className="text-xs font-bold text-slate-100">{extended.act.nodes.length}</div>
            </button>
          </div>
        </div>

        {/* CENTER: Stage Workspace + Inspector / Versions / Activity / Docs (5 cols) */}
        <div className="space-y-4 xl:col-span-5">
          {/* Structured Stage 1-2 Project Definition Brief */}
          <div className="rounded-xl border border-slate-800 bg-[#0a0f16] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#E6EDF3]">
                <Layers className="h-3.5 w-3.5 text-[#C9AD72]" />
                {stage === 'stage6_construction'
                  ? `File d’approbation (${allPendingOps.length} en attente)`
                  : stage === 'stage7_diagrams'
                    ? 'Moteurs SysML Supportés (7 actifs · PAR futur)'
                    : stage === 'stage8_verification'
                      ? 'Vérification & Cohérence Heuristique'
                      : 'Fiche de Cadrage Système (Langage naturel + Structuré)'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  const idx = SYSML_WORKFLOW_STAGES.findIndex((s) => s.id === stage);
                  const next = SYSML_WORKFLOW_STAGES[(idx + 1) % SYSML_WORKFLOW_STAGES.length];
                  onStageChange(next.id);
                  onModeChange(next.defaultMode);
                }}
                className="inline-flex items-center gap-1 font-mono text-[9.5px] text-[#20B879] hover:text-[#7BF0BE] cursor-pointer"
              >
                Étape suivante <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            {stage === 'stage6_construction' ? (
              <div className="space-y-2">
                {allPendingOps.length === 0 ? (
                  <div className="rounded-lg border border-slate-800 bg-[#0d141f] p-4 text-center text-xs text-slate-400">
                    Aucune opération en attente d’approbation. Lancez une étape avec SysML Copilot à droite pour générer des propositions structurées et les revoir ici.
                  </div>
                ) : (
                  allPendingOps.map(({ turnId, op }) => (
                    <OperationApprovalCard
                      key={`${turnId}-${op.opId}`}
                      op={op}
                      onApproveAndApply={(edited) => onApproveAndApply(turnId, op.opId, edited)}
                      onReject={() => onRejectOp(turnId, op.opId)}
                    />
                  ))
                )}
              </div>
            ) : stage === 'stage7_diagrams' ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {SUPPORTED_CARDS.map((card) => (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => onOpenDiagram(card.id)}
                      className="flex flex-col items-start rounded-lg border border-slate-800 bg-[#0e1521] p-3 text-left transition hover:border-[#20B879]/70 cursor-pointer"
                    >
                      <div className="flex w-full items-center justify-between">
                        <span className="font-mono text-[10px] font-bold text-[#20B879]">
                          {card.code}
                        </span>
                        <span className="font-mono text-[8.5px] text-emerald-300">ACTIF ↗</span>
                      </div>
                      <div className="mt-1 text-xs font-semibold text-slate-100">{card.label}</div>
                      <div className="mt-0.5 text-[10px] text-slate-400">{card.desc}</div>
                    </button>
                  ))}
                  {/* Honest Future Extension Card: Parametric (PAR) */}
                  <div className="flex flex-col items-start rounded-lg border border-dashed border-amber-500/45 bg-amber-950/15 p-3 text-left">
                    <div className="flex w-full items-center justify-between">
                      <span className="font-mono text-[10px] font-bold text-amber-300">PAR</span>
                      <span className="inline-flex items-center gap-1 rounded border border-amber-500/40 px-1.5 py-0.5 font-mono text-[8px] text-amber-200">
                        <Lock className="h-2.5 w-2.5" /> EXTENSION FUTURE
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-semibold text-amber-100">
                      Diagramme Paramétrique
                    </div>
                    <div className="mt-0.5 text-[10px] text-amber-200/70">
                      Non implémenté dans cette version. Les contraintes chiffrées peuvent être suivies dans REQ &amp; BDD.
                    </div>
                  </div>
                </div>
              </div>
            ) : stage === 'stage8_verification' ? (
              <div className="space-y-3 text-xs">
                <div className="rounded-lg border border-amber-500/35 bg-amber-950/20 p-2.5 text-[10.5px] text-amber-200 flex items-start gap-2">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    <strong>Avertissement ingénierie :</strong> ces contrôles combinent des règles déterministes de graphe et des heuristiques IA. Ils ne constituent <strong>pas</strong> une vérification formelle ni une preuve de sécurité/certification.
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 font-mono text-[10px]">
                  <div className="rounded-lg border border-slate-800 bg-[#0d141f] p-2.5">
                    <div className="text-slate-400">Exigences sans bloc</div>
                    <div className={`text-lg font-bold ${consistency.unsatisfiedReqs.length ? 'text-amber-300' : 'text-emerald-300'}`}>
                      {consistency.unsatisfiedReqs.length}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#0d141f] p-2.5">
                    <div className="text-slate-400">Exigences ambiguës</div>
                    <div className={`text-lg font-bold ${consistency.ambiguousReqs.length ? 'text-amber-300' : 'text-emerald-300'}`}>
                      {consistency.ambiguousReqs.length}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#0d141f] p-2.5">
                    <div className="text-slate-400">Blocs BDD isolés</div>
                    <div className={`text-lg font-bold ${consistency.orphanBlocks.length ? 'text-rose-300' : 'text-emerald-300'}`}>
                      {consistency.orphanBlocks.length}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#0d141f] p-2.5">
                    <div className="text-slate-400">Parties IBD isolées</div>
                    <div className={`text-lg font-bold ${consistency.isolatedParts.length ? 'text-rose-300' : 'text-emerald-300'}`}>
                      {consistency.isolatedParts.length}
                    </div>
                  </div>
                </div>
                {consistency.unsatisfiedReqs.length > 0 && (
                  <div className="rounded-lg border border-slate-800 bg-[#0d141f] p-2.5 text-[10.5px] text-slate-300">
                    <span className="font-mono text-[9px] uppercase text-amber-300">
                      REQ non satisfaites :
                    </span>{' '}
                    {consistency.unsatisfiedReqs.map((r) => r.id).join(', ')}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                <label className="block space-y-1">
                  <span className="font-mono text-[9.5px] uppercase text-slate-400">
                    Description libre du système (langage naturel)
                  </span>
                  <textarea
                    rows={3}
                    value={brief.description}
                    onChange={(e) => onBriefChange({ ...brief, description: e.target.value })}
                    placeholder="Ex: Drone quadricoptère de livraison médicale, charge utile 2 kg, autonomie 25 min, liaison télémétrie chiffrée, retour base automatique si batterie < 20 %…"
                    className="w-full rounded-lg border border-slate-700 bg-[#080c12] p-2 text-[11.5px] text-slate-100 placeholder:text-slate-500 focus:border-[#20B879] focus:outline-none"
                  />
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {(
                    [
                      ['domain', 'Domaine (optionnel)', 'ex: Robotique, Aéronautique, IoT…'],
                      ['scope', 'Périmètre / Frontières', 'ex: Hors infrastructure cloud externe'],
                      ['stakeholders', 'Parties prenantes', 'ex: Opérateur, Sécurité, Maintenance'],
                      ['constraints', 'Contraintes clés', 'ex: Masse < 5 kg, coût, IP65, 24 V'],
                      ['goals', 'Objectifs perf / sécurité', 'ex: Temps réponse < 50 ms, SIL-2'],
                      ['targetOutputs', 'Diagrammes cibles', 'REQ, BDD, IBD, STM, SEQ, UC, ACT'],
                    ] as const
                  ).map(([field, label, ph]) => (
                    <label key={field} className="block space-y-0.5">
                      <span className="font-mono text-[9px] text-slate-400">{label}</span>
                      <input
                        type="text"
                        value={brief[field]}
                        onChange={(e) => onBriefChange({ ...brief, [field]: e.target.value })}
                        placeholder={ph}
                        className="w-full rounded border border-slate-700 bg-[#080c12] px-2 py-1 text-[11px] text-slate-200 placeholder:text-slate-600 focus:border-[#20B879] focus:outline-none"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Bottom Tabbed Panel: Inspector | Versions & Diff | Activity | Docs Export */}
          <div className="rounded-xl border border-slate-800 bg-[#0a0f16] p-3.5">
            <div className="flex flex-wrap items-center gap-1 border-b border-slate-800 pb-2 font-mono text-[9.5px]">
              {(
                [
                  ['inspector', 'Inspecteur', BookOpen],
                  ['versions', `Versions (${versions.length})`, History],
                  ['activity', `Activité (${activity.length})`, Activity],
                  ['docs', 'Doc SRS/SAD', FileText],
                ] as const
              ).map(([id, lbl, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRightTab(id)}
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-1 cursor-pointer ${
                    rightTab === id
                      ? 'bg-[#063C2C]/70 font-bold text-[#7BF0BE]'
                      : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  {lbl}
                </button>
              ))}
            </div>

            <div className="mt-3 max-h-[260px] overflow-y-auto text-[11px]">
              {rightTab === 'inspector' && (
                inspectedObject ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] font-bold text-[#20B879]">
                        {selectedItem?.kind.toUpperCase()} · {selectedItem?.id}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onSend(
                            `Explique l'élément ${selectedItem?.id} (${selectedItem?.kind}), ses liens de traçabilité et propose des améliorations mesurables.`,
                            stage,
                            'tutor'
                          )
                        }
                        className="rounded border border-cyan-500/40 bg-cyan-950/40 px-2 py-0.5 font-mono text-[9px] text-cyan-200 hover:bg-cyan-900/50 cursor-pointer"
                      >
                        Expliquer avec Copilot
                      </button>
                    </div>
                    <pre className="rounded border border-slate-800 bg-black/60 p-2.5 font-mono text-[10px] text-slate-300 overflow-x-auto">
                      {JSON.stringify(inspectedObject, null, 2)}
                    </pre>
                  </div>
                ) : (
                  <div className="text-slate-500 italic">
                    Sélectionnez une exigence, un bloc BDD ou une partie IBD dans l’Explorateur de modèle à gauche pour inspecter ses propriétés ou demander une explication au tuteur MBSE.
                  </div>
                )
              )}

              {rightTab === 'versions' && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={snapLabel}
                      onChange={(e) => setSnapLabel(e.target.value)}
                      placeholder="Nom du jalon (ex: Baseline v1.0)…"
                      className="flex-1 rounded border border-slate-700 bg-[#080c12] px-2 py-1 font-mono text-[10px] text-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        onCreateManualSnapshot(snapLabel.trim() || `Snapshot ${versions.length + 1}`);
                        setSnapLabel('');
                      }}
                      className="inline-flex items-center gap-1 rounded border border-[#20B879]/60 bg-[#063C2C]/70 px-2.5 py-1 font-mono text-[9.5px] text-[#7BF0BE] cursor-pointer"
                    >
                      <Save className="h-3 w-3" /> Sauver
                    </button>
                  </div>

                  {comparedSnapshot && (
                    <div className="rounded border border-slate-800 bg-[#0d141f] p-2 font-mono text-[9.5px]">
                      <div className="mb-1 text-slate-400">
                        Comparaison : <span className="text-amber-300">{comparedSnapshot.label}</span> → État actuel
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {diffSnapshotCounts(comparedSnapshot, project, extended).map((row) => (
                          <div key={row.label} className="flex justify-between text-slate-300">
                            <span>{row.label}</span>
                            <span
                              className={
                                row.delta > 0
                                  ? 'text-emerald-300'
                                  : row.delta < 0
                                    ? 'text-rose-300'
                                    : 'text-slate-500'
                              }
                            >
                              {row.before}→{row.after} ({row.delta >= 0 ? `+${row.delta}` : row.delta})
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {versions.length === 0 ? (
                    <div className="text-slate-500 italic">
                      Un instantané automatique est créé avant chaque application Copilot.
                    </div>
                  ) : (
                    [...versions].reverse().map((v) => (
                      <div
                        key={v.id}
                        className="flex items-center justify-between gap-2 rounded border border-slate-800 bg-[#0d141f] px-2.5 py-1.5"
                      >
                        <button
                          type="button"
                          onClick={() => setCompareSnapId(v.id)}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="truncate font-semibold text-slate-200">{v.label}</div>
                          <div className="font-mono text-[9px] text-slate-500">
                            {v.timestamp.slice(11, 19)} · {v.source} · {v.requirements.length} REQ / {v.bddBlocks.length} BDD
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRollbackSnapshot(v.id)}
                          className="inline-flex items-center gap-1 rounded border border-amber-500/45 bg-amber-950/35 px-2 py-0.5 font-mono text-[9px] text-amber-200 hover:bg-amber-950/70 cursor-pointer"
                        >
                          <RotateCcw className="h-2.5 w-2.5" /> Restaurer
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {rightTab === 'activity' && (
                <div className="space-y-1">
                  {activity.length === 0 ? (
                    <div className="text-slate-500 italic">Aucune activité enregistrée.</div>
                  ) : (
                    [...activity].reverse().map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-start gap-2 rounded border border-slate-800/70 bg-[#0d141f] px-2 py-1 font-mono text-[9.5px]"
                      >
                        <Clock className="mt-0.5 h-3 w-3 shrink-0 text-slate-500" />
                        <span className="shrink-0 text-slate-500">{ev.timestamp.slice(11, 19)}</span>
                        <span className="shrink-0 uppercase text-[#20B879]">[{ev.kind}]</span>
                        <span className="text-slate-300">{ev.message}</span>
                      </div>
                    ))
                  )}
                </div>
              )}

              {rightTab === 'docs' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[9.5px] text-slate-400">
                      Dossier Markdown généré à partir du modèle approuvé
                    </span>
                    <button
                      type="button"
                      onClick={exportMarkdown}
                      className="inline-flex items-center gap-1 rounded border border-[#20B879]/60 bg-[#063C2C]/70 px-2.5 py-1 font-mono text-[9.5px] text-[#7BF0BE] cursor-pointer"
                    >
                      <Download className="h-3 w-3" /> Exporter .md
                    </button>
                  </div>
                  <pre className="whitespace-pre-wrap rounded border border-slate-800 bg-black/65 p-2.5 font-mono text-[9.5px] text-slate-300">
                    {docMarkdown}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT: Embedded Persistent SYSML COPILOT Panel (4 cols) */}
        <div className="xl:col-span-4">
          <SysMLCopilotDrawer
            open
            embedded
            onClose={() => {}}
            activeDiagram="studio-ia"
            stage={stage}
            onStageChange={onStageChange}
            mode={mode}
            onModeChange={onModeChange}
            turns={turns}
            loading={loading}
            onSend={onSend}
            onCancel={onCancel}
            onClearHistory={onClearHistory}
            onApproveAndApply={onApproveAndApply}
            onRejectOp={onRejectOp}
            onApplyAllPending={onApplyAllPending}
            onUndoLastApply={onUndoLastApply}
            canUndo={versions.length > 0}
          />
        </div>
      </div>

      {/* Unused icon reference prevention: keep minimal footer legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-[#080c12] px-3 py-2 font-mono text-[9px] text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="h-3 w-3 text-[#20B879]" />
          Mode manuel 100 % autonome si Gemini indisponible
        </span>
        <span className="inline-flex items-center gap-1.5">
          <GitBranch className="h-3 w-3 text-[#C9AD72]" />
          10 outils contrôlés Zod v4 · 0 mutation silencieuse · 0 exécution JS arbitraire
        </span>
        <span className="inline-flex items-center gap-1.5">
          <AlertTriangle className="h-3 w-3 text-amber-400" />
          Revue IA heuristique ≠ preuve formelle
        </span>
      </div>
    </div>
  );
};
