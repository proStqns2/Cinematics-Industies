/**
 * ============================================================================
 * SI-STUDIO V14 — `Lab` COCKPIT GLOBAL OVERVIEW
 * 100% real computed KPIs from active project + useSysMLStore,
 * quick 1-click creation buttons & clickable traceability alerts that jump
 * straight to and zoom onto the offending element.
 * Développement de RYAD YAZIDI
 * ============================================================================
 */

import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  FilePlus2,
  GitBranch,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { MechanicalAnalysis, MechaProject } from '../../types/mecha';
import { runSysMLQualityAudit } from '../../engine/sysmlAuditor';
import {
  computeLiveRequirementStatus,
  evaluateAllSysMLConstraints,
  type SysMLProjectWorkspaceData,
} from './useSysMLStore';
import type { SysmlDiagramTab, SysmlStudioView } from './sysmlPaletteCatalog';

interface SysMLLabOverviewProps {
  project: MechaProject;
  analysis: MechanicalAnalysis;
  workspace: SysMLProjectWorkspaceData;
  onOpenView: (view: SysmlStudioView, focusNodeId?: string) => void;
  onQuickCreate: (kind: 'req' | 'bdd' | 'ibd' | 'stm' | 'seq' | 'uc' | 'act' | 'par') => void;
  onSyncIso: () => void;
  onResetBlank: () => void;
  onAutoRepair: () => void;
}

export const SysMLLabOverview: React.FC<SysMLLabOverviewProps> = ({
  project,
  analysis,
  workspace,
  onOpenView,
  onQuickCreate,
  onSyncIso,
  onResetBlank,
  onAutoRepair,
}) => {
  const audit = useMemo(() => runSysMLQualityAudit(project, false), [project]);
  const evalResults = useMemo(
    () => evaluateAllSysMLConstraints(project, analysis, workspace),
    [project, analysis, workspace]
  );

  const reqStats = useMemo(() => {
    const items = project.requirements.map((r) => ({
      req: r,
      live: computeLiveRequirementStatus(r, project, analysis, workspace, evalResults),
    }));
    const covered = items.filter(
      ({ req }) =>
        req.satisfiedBy.length > 0 ||
        Object.keys(workspace.matrixLinks).some((k) => k.startsWith(`${req.id}::`))
    ).length;
    const failed = items.filter(({ live }) => live.status === 'Non conforme');
    const uncovered = items.filter(
      ({ req }) =>
        req.satisfiedBy.length === 0 &&
        !Object.keys(workspace.matrixLinks).some((k) => k.startsWith(`${req.id}::`))
    );
    const pct = items.length === 0 ? 0 : Math.round((covered / items.length) * 100);
    return { total: items.length, covered, pct, failed, uncovered };
  }, [project, analysis, workspace, evalResults]);

  const linkedSolids = useMemo(() => {
    const set = new Set<string>();
    project.bddBlocks.forEach((b) => b.solidIds.forEach((s) => set.add(s)));
    project.ibd.parts.forEach((pt) => pt.solidIds.forEach((s) => set.add(s)));
    return set;
  }, [project.bddBlocks, project.ibd.parts]);

  const unlinkedSolids = useMemo(
    () => project.solids.filter((s) => !linkedSolids.has(s.id)),
    [project.solids, linkedSolids]
  );

  const orphanBlocks = useMemo(() => {
    const satSet = new Set<string>();
    project.requirements.forEach((r) => r.satisfiedBy.forEach((id) => satSet.add(id)));
    Object.keys(workspace.matrixLinks).forEach((k) => {
      const [, col] = k.split('::');
      if (col) satSet.add(col);
    });
    return project.bddBlocks.filter((b) => b.stereotype !== 'system' && !satSet.has(b.id));
  }, [project.bddBlocks, project.requirements, workspace.matrixLinks]);

  const diagramCards: Array<{
    id: SysmlDiagramTab;
    tag: string;
    label: string;
    count: string;
    accent: string;
  }> = [
    {
      id: 'req',
      tag: 'REQ',
      label: 'Exigences & Tests',
      count: `${project.requirements.length} req · ${workspace.testCases.length} test`,
      accent: '#38BDF8',
    },
    {
      id: 'bdd',
      tag: 'BDD',
      label: 'Définition de Blocs',
      count: `${project.bddBlocks.length + workspace.bddExtraNodes.length} blocs · ${project.bddRelations.length} rel`,
      accent: '#00F5D4',
    },
    {
      id: 'ibd',
      tag: 'IBD',
      label: 'Blocs Internes MEI',
      count: `${project.ibd.parts.length} parts · ${project.ibd.connectors.length} flux`,
      accent: '#F59E0B',
    },
    {
      id: 'par',
      tag: 'PAR',
      label: 'Paramétrique mathjs',
      count: `${evalResults.length} équation(s)`,
      accent: '#A78BFA',
    },
    {
      id: 'stm',
      tag: 'STM',
      label: 'États & Simulateur',
      count: `${workspace.extended.stm.nodes.length} états · ${workspace.extended.stm.transitions.length} tr`,
      accent: '#34D399',
    },
    {
      id: 'seq',
      tag: 'SEQ',
      label: 'Séquence',
      count: `${workspace.extended.seq.lifelines.length} lignes · ${workspace.extended.seq.messages.length} msg`,
      accent: '#818CF8',
    },
    {
      id: 'uc',
      tag: 'UC',
      label: 'Cas d’Utilisation',
      count: `${workspace.extended.uc.nodes.length} élém. · ${workspace.extended.uc.relations.length} rel`,
      accent: '#FB7185',
    },
    {
      id: 'act',
      tag: 'ACT',
      label: 'Activité & Swimlanes',
      count: `${workspace.extended.act.nodes.length} nœuds · ${workspace.extended.act.flows.length} flux`,
      accent: '#22D3EE',
    },
  ];

  const isCompletelyEmpty =
    project.requirements.length === 0 &&
    project.bddBlocks.length === 0 &&
    project.ibd.parts.length === 0 &&
    workspace.extended.stm.nodes.length === 0 &&
    workspace.extended.seq.lifelines.length === 0 &&
    workspace.extended.uc.nodes.length === 0 &&
    workspace.extended.act.nodes.length === 0;

  return (
    <div className="h-full overflow-y-auto bg-[#040812] p-5 text-slate-100">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#070f20]/90 px-5 py-4">
          <div>
            <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#00F5D4]">
              SysML Studio · Lab Cockpit MBSE (OMG v1.6 / v2)
            </div>
            <h2 className="mt-0.5 text-lg font-bold text-white">
              {workspace.frameTitle || project.name || 'Nouveau Système'}
            </h2>
            <p className="text-xs text-slate-400">
              {isCompletelyEmpty
                ? 'Modèle vierge prêt à modéliser — créez vos éléments ci-dessous ou ouvrez un diagramme.'
                : `Modèle actif synchronisé avec ${project.solids.length} solide(s) et ${project.joints.length} liaison(s) ISO 3952 (m=${analysis.m}, h=${analysis.h}).`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onResetBlank}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10 cursor-pointer"
            >
              <FilePlus2 className="h-3.5 w-3.5 text-cyan-300" />
              + Nouveau Modèle Vierge
            </button>
            <button
              type="button"
              onClick={onSyncIso}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#00F5D4] px-3 py-1.5 text-xs font-bold text-slate-950 hover:brightness-110 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sync ISO 3952 → SysML
            </button>
            <button
              type="button"
              onClick={() => onOpenView('copilot')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Studio IA
            </button>
          </div>
        </div>

        {/* 6 Real Computed KPI Tiles */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: 'Exigences REQ', value: String(project.requirements.length), sub: `${workspace.testCases.length} testCase`, color: 'text-sky-300' },
            { label: 'Blocs BDD', value: String(project.bddBlocks.length + workspace.bddExtraNodes.length), sub: `${project.bddRelations.length} relation(s)`, color: 'text-[#00F5D4]' },
            { label: 'Sous-blocs IBD', value: String(project.ibd.parts.length), sub: `${project.ibd.connectors.length} flux MEI`, color: 'text-amber-300' },
            { label: 'Couverture «satisfy»', value: `${reqStats.pct}%`, sub: `${reqStats.covered}/${reqStats.total} req`, color: reqStats.pct >= 80 ? 'text-emerald-300' : 'text-amber-300' },
            { label: 'Solides ISO liés', value: `${linkedSolids.size}/${project.solids.length}`, sub: `L=${project.joints.length} liaisons`, color: 'text-cyan-300' },
            { label: 'Validation Zod / QC', value: `${audit.score}/100`, sub: 'Schéma valide', color: audit.score >= 80 ? 'text-emerald-300' : 'text-rose-300' },
          ].map((k) => (
            <div
              key={k.label}
              className="rounded-xl border border-white/[0.08] bg-[#070e1d] px-3.5 py-3"
            >
              <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-400">
                {k.label}
              </div>
              <div className={`mt-1 font-mono text-2xl font-bold tabular-nums ${k.color}`}>
                {k.value}
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-slate-500">{k.sub}</div>
            </div>
          ))}
        </div>

        {/* Two columns: Quick Creation + Clickable Traceability Alerts */}
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Quick creation panel */}
          <div className="rounded-2xl border border-white/[0.09] bg-[#070e1d] p-4">
            <div className="flex items-center justify-between">
              <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-slate-200">
                Création rapide dans le modèle actif
              </h3>
              <span className="font-mono text-[9.5px] text-slate-500">1 clic → canvas</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  { id: 'req', label: '+ Exigence', color: 'border-sky-400/40 text-sky-200 hover:bg-sky-500/15' },
                  { id: 'bdd', label: '+ Bloc BDD', color: 'border-[#00F5D4]/40 text-[#00F5D4] hover:bg-[#00F5D4]/15' },
                  { id: 'ibd', label: '+ Flux MEI', color: 'border-amber-400/40 text-amber-200 hover:bg-amber-500/15' },
                  { id: 'par', label: '+ Équation', color: 'border-violet-400/40 text-violet-200 hover:bg-violet-500/15' },
                  { id: 'stm', label: '+ État STM', color: 'border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/15' },
                  { id: 'seq', label: '+ Ligne SEQ', color: 'border-indigo-400/40 text-indigo-200 hover:bg-indigo-500/15' },
                  { id: 'uc', label: '+ Cas UC', color: 'border-rose-400/40 text-rose-200 hover:bg-rose-500/15' },
                  { id: 'act', label: '+ Action ACT', color: 'border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/15' },
                ] as const
              ).map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => onQuickCreate(btn.id)}
                  className={`inline-flex items-center justify-center gap-1 rounded-xl border bg-white/[0.025] px-2.5 py-2.5 text-xs font-semibold transition cursor-pointer ${btn.color}`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {btn.label.replace(/^\+\s*/, '')}
                </button>
              ))}
            </div>
          </div>

          {/* Clickable Traceability & Coverage Alerts */}
          <div className="rounded-2xl border border-white/[0.09] bg-[#070e1d] p-4">
            <div className="flex items-center justify-between">
              <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-slate-200">
                Alertes de traçabilité & couverture
              </h3>
              {(reqStats.uncovered.length > 0 || unlinkedSolids.length > 0) && (
                <button
                  type="button"
                  onClick={onAutoRepair}
                  className="rounded-md bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-200 ring-1 ring-emerald-400/40 hover:bg-emerald-500/30 cursor-pointer"
                >
                  Auto-réparer
                </button>
              )}
            </div>

            <div className="mt-3 max-h-44 space-y-1.5 overflow-y-auto text-xs">
              {reqStats.failed.map(({ req, live }) => (
                <button
                  key={`fail-${req.id}`}
                  type="button"
                  onClick={() => onOpenView('req', req.id)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-left text-rose-200 hover:bg-rose-500/20 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      <strong>{req.id}</strong> hors tolérance — {live.reason}
                    </span>
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                </button>
              ))}

              {reqStats.uncovered.map(({ req }) => (
                <button
                  key={`unc-${req.id}`}
                  type="button"
                  onClick={() => onOpenView('req', req.id)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-left text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      <strong>{req.id}</strong> ({req.title}) non couverte par un bloc «satisfy»
                    </span>
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                </button>
              ))}

              {orphanBlocks.slice(0, 4).map((b) => (
                <button
                  key={`orp-${b.id}`}
                  type="button"
                  onClick={() => onOpenView('bdd', b.id)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-sky-400/25 bg-sky-500/10 px-3 py-2 text-left text-sky-200 hover:bg-sky-500/20 cursor-pointer"
                >
                  <span className="truncate">
                    Bloc <strong>{b.name}</strong> non alloué à une exigence
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                </button>
              ))}

              {unlinkedSolids.length > 0 && (
                <button
                  type="button"
                  onClick={onSyncIso}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-cyan-400/25 bg-cyan-500/10 px-3 py-2 text-left text-cyan-200 hover:bg-cyan-500/20 cursor-pointer"
                >
                  <span className="truncate">
                    {unlinkedSolids.length} solide(s) ISO non synchronisé(s) :{' '}
                    {unlinkedSolids.map((s) => s.id).join(', ')}
                  </span>
                  <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                </button>
              )}

              {reqStats.failed.length === 0 &&
                reqStats.uncovered.length === 0 &&
                orphanBlocks.length === 0 &&
                unlinkedSolids.length === 0 && (
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-3 py-3 text-emerald-200">
                    {isCompletelyEmpty ? (
                      <>
                        <ShieldCheck className="h-4 w-4 shrink-0" />
                        Canvas vierge sain — validation Zod v4 active.
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        Traçabilité complète : 100 % des exigences et solides ISO sont couverts.
                      </>
                    )}
                  </div>
                )}
            </div>
          </div>
        </div>

        {/* 8 Diagram Workspaces + Matrix Direct Cards */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-slate-400">
              Ateliers de diagrammes SysML v1.6 / v2
            </h3>
            <button
              type="button"
              onClick={() => onOpenView('matrix')}
              className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-emerald-300 hover:underline cursor-pointer"
            >
              <GitBranch className="h-3.5 w-3.5" />
              Ouvrir la Matrice de Traçabilité →
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {diagramCards.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onOpenView(c.id)}
                className="group flex flex-col items-start rounded-xl border border-white/[0.08] bg-[#070e1d] p-3.5 text-left transition hover:border-cyan-400/45 hover:bg-white/[0.04] cursor-pointer"
              >
                <div className="flex w-full items-center justify-between">
                  <span
                    className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold"
                    style={{ color: c.accent, backgroundColor: `${c.accent}1a` }}
                  >
                    {c.tag}
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-slate-600 transition group-hover:text-white" />
                </div>
                <div className="mt-2 text-xs font-bold text-white">{c.label}</div>
                <div className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
                  {c.count}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
