import React, { useEffect, useMemo, useState } from 'react';
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  ArrowDown,
  Box,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  GitBranch,
  Layers,
  Play,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Workflow,
} from 'lucide-react';
import type { GeminiConfig, MechaProject } from '../types/mecha';
import {
  getUnifiedEngineeringApi,
  NX_MONOREPO_PROJECTS,
  type CoreBusEvent,
} from './unifiedEngineeringApi';
import type {
  FrameworkProbeResult,
  FrameworkStatus,
  FrameworkTier,
} from './registry';
import type { LangGraphWorkflowReport } from './managers/aiManager';
import type { ReactFlowGraphMode } from './managers/diagramManager';
import { SiBadge, SiButton, type SiTone } from '../extensions/design-system/SiPrimitives';

interface SiStudioCoreCockpitProps {
  project: MechaProject;
  geminiConfig: GeminiConfig;
}

type CockpitTab = 'architecture' | 'registry' | 'reactflow' | 'mermaid' | 'langgraph' | 'nx';

const STATUS_TONE: Record<FrameworkStatus, SiTone> = {
  active: 'success',
  'installed-lazy': 'cyan',
  'service-packaged': 'warning',
  'adapter-ready': 'neutral',
};

/**
 * Cockpit visuel interactif `SI-STUDIO CORE` (aligné sur le schéma d'architecture) :
 *  - SI-STUDIO CORE (Central Technology Orchestration Engine)
 *  - Framework & Service Registry (18 entrées : Nx + Niveaux 1, 2, 3)
 *  - 6 Managers (AI · Diagram · 3D · Scientific · Collaboration · Data)
 *  - Démonstrateurs réels : React Flow (`@xyflow/react`), Mermaid SVG, LangGraph `StateGraph`, STEP ISO 10303-21, Nx CLI
 *  - Unified Engineering API (bus d'événements temps réel)
 */
export const SiStudioCoreCockpit: React.FC<SiStudioCoreCockpitProps> = ({
  project,
  geminiConfig,
}) => {
  const core = useMemo(() => getUnifiedEngineeringApi(), []);
  const [tab, setTab] = useState<CockpitTab>('architecture');
  const [tierFilter, setTierFilter] = useState<'all' | FrameworkTier>('all');
  const [probes, setProbes] = useState<Record<string, FrameworkProbeResult>>({});
  const [probing, setProbing] = useState(false);

  // React Flow state
  const [rfMode, setRfMode] = useState<ReactFlowGraphMode>('iso-joints');
  const rfGraph = useMemo(() => core.diagram.toReactFlowGraph(project, rfMode), [core, project, rfMode]);

  // Mermaid live SVG state
  const [mmdKind, setMmdKind] = useState<'iso-flowchart' | 'sysml-full'>('iso-flowchart');
  const [mmdSvg, setMmdSvg] = useState<string>('');
  const [mmdErr, setMmdErr] = useState<string | null>(null);
  const mmdSource = useMemo(
    () => core.diagram.generateMermaidSource(project, mmdKind),
    [core, project, mmdKind]
  );

  // LangGraph workflow state
  const [lgQuery, setLgQuery] = useState(
    'Contrôle les collisions, vérifie les exigences SysML et synthétise les priorités.'
  );
  const [lgBusy, setLgBusy] = useState(false);
  const [lgReport, setLgReport] = useState<LangGraphWorkflowReport | null>(null);

  // Bus d'événements Unified Engineering API
  const [events, setEvents] = useState<CoreBusEvent[]>(() => core.getEventLog());
  useEffect(() => core.subscribe(() => setEvents(core.getEventLog())), [core]);

  const summary = useMemo(() => core.registry.summary(), [core]);
  const managers = useMemo(() => core.getManagersOverview(), [core]);
  const filteredFrameworks = useMemo(() => {
    const all = core.registry.listAll();
    return tierFilter === 'all' ? all : all.filter((f) => f.tier === tierFilter);
  }, [core, tierFilter]);

  const handleRunAudit = async () => {
    setProbing(true);
    try {
      const results = await core.registry.runFullAudit();
      const map: Record<string, FrameworkProbeResult> = {};
      for (const r of results) map[r.id] = r;
      setProbes(map);
      const okCount = results.filter((r) => r.verified).length;
      core.emit('registry:audited', 'FrameworkRegistry', `${okCount}/${results.length} modules vérifiés à chaud.`);
    } finally {
      setProbing(false);
    }
  };

  useEffect(() => {
    if (tab !== 'mermaid') return;
    let alive = true;
    setMmdErr(null);
    void core.diagram.renderMermaidSvg(mmdSource).then((r) => {
      if (!alive) return;
      if (r.ok) {
        setMmdSvg(r.svg);
        core.emit('diagram:rendered', 'DiagramManager', `Mermaid SVG rendu (${mmdKind}).`);
      } else {
        setMmdErr(r.error);
      }
    });
    return () => {
      alive = false;
    };
  }, [tab, mmdSource, mmdKind, core]);

  const handleRunLangGraph = async () => {
    setLgBusy(true);
    try {
      const rep = await core.ai.runLangGraphEngineeringWorkflow({
        userQuery: lgQuery,
        project,
        geminiConfig,
        preferLiveGemini: false,
      });
      setLgReport(rep);
      core.emit(
        'ai:workflow_done',
        'AiManager/LangGraph',
        `${rep.engine}: ${rep.selectedAgentId} → ${rep.verifierAgentId} (${rep.totalDurationMs} ms)`
      );
    } finally {
      setLgBusy(false);
    }
  };

  const handleExportStep = () => {
    const step = core.cad3d.exportJointSkeletonStep(project);
    const blob = new Blob([step], { type: 'application/step;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.id}-skeleton.stp`;
    a.click();
    URL.revokeObjectURL(url);
    core.emit('cad:step_exported', 'ThreeCadManager', `Squelette STEP ISO 10303-21 exporté (${project.joints.length} liaisons).`);
  };

  const managerIcon = (domain: string) => {
    if (domain === 'ai') return <Sparkles className="h-4 w-4 text-[#F08A32]" />;
    if (domain === 'diagram') return <Workflow className="h-4 w-4 text-[#36C5DF]" />;
    if (domain === '3d-cad') return <Box className="h-4 w-4 text-[#36C5DF]" />;
    if (domain === 'scientific') return <Cpu className="h-4 w-4 text-[#42C98B]" />;
    if (domain === 'collaboration') return <Radio className="h-4 w-4 text-[#F2C15C]" />;
    return <Database className="h-4 w-4 text-[#36C5DF]" />;
  };

  return (
    <div className="space-y-4 text-[#F0F3F7]">
      {/* Barre d'onglets */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#a3afbf]/16 pb-2.5">
        <div className="flex flex-wrap gap-1">
          {(
            [
              { id: 'architecture', label: 'Architecture Core', Icon: Layers },
              { id: 'registry', label: `Registre (${summary.total})`, Icon: ShieldCheck },
              { id: 'reactflow', label: 'React Flow Live', Icon: Workflow },
              { id: 'mermaid', label: 'Mermaid SVG', Icon: GitBranch },
              { id: 'langgraph', label: 'LangGraph AI', Icon: Sparkles },
              { id: 'nx', label: 'Nx Monorepo (6)', Icon: Terminal },
            ] as Array<{ id: CockpitTab; label: string; Icon: React.FC<{ className?: string }> }>
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[10.5px] font-semibold transition cursor-pointer ${
                tab === id
                  ? 'border-[#36C5DF]/60 bg-[#36C5DF]/15 text-[#8fe4f3]'
                  : 'border-[#a3afbf]/16 bg-[#101318] text-[#A3AFBF] hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <SiButton
            size="xs"
            variant="secondary"
            icon={<Download className="h-3 w-3" />}
            onClick={handleExportStep}
          >
            Export STEP
          </SiButton>
          <SiButton
            size="xs"
            variant="primary"
            loading={probing}
            icon={<RefreshCw className="h-3 w-3" />}
            onClick={() => void handleRunAudit()}
          >
            Sonder tous les frameworks
          </SiButton>
        </div>
      </div>

      {/* ONGLET 1 : Schéma interactif identique au diagramme SI-STUDIO CORE */}
      {tab === 'architecture' && (
        <div className="space-y-2.5">
          <div className="rounded-2xl border border-[#36C5DF]/30 bg-gradient-to-b from-[#162335] to-[#111926] px-5 py-5 text-center shadow-lg">
            <Layers className="mx-auto h-6 w-6 text-[#36C5DF]" />
            <h3 className="mt-1.5 font-display text-lg font-bold tracking-wide text-white">
              SI-STUDIO CORE
            </h3>
            <p className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-[#A3AFBF]">
              CENTRAL TECHNOLOGY ORCHESTRATION ENGINE · Nx v24
            </p>
            <div className="mt-2.5 flex flex-wrap justify-center gap-1.5">
              <SiBadge tone="success">{summary.active} actifs</SiBadge>
              <SiBadge tone="cyan">{summary.installedLazy} npm lazy-loaded</SiBadge>
              <SiBadge tone="warning">{summary.servicePackaged} services Nx packagés</SiBadge>
              <SiBadge tone="neutral">{summary.adapterReady} adaptateurs opt-in</SiBadge>
            </div>
          </div>

          <div className="flex justify-center text-[#707d90]">
            <ArrowDown className="h-4 w-4" />
          </div>

          <button
            type="button"
            onClick={() => setTab('registry')}
            className="w-full rounded-xl border border-[#a3afbf]/25 bg-[#0e1217] px-5 py-3 text-center transition hover:border-[#36C5DF]/55 cursor-pointer"
          >
            <div className="font-display text-sm font-bold text-white">
              Framework &amp; Service Registry
            </div>
            <div className="text-[11px] text-[#A3AFBF]">
              Enregistrement, configuration, validation Zod et découverte des {summary.total} modules (Niveaux 1, 2, 3 + Nx) →
            </div>
          </button>

          <div className="flex justify-center text-[#707d90]">
            <ArrowDown className="h-4 w-4" />
          </div>

          {/* Grille 2×3 des 6 Managers */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {managers.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  if (m.domain === 'ai') setTab('langgraph');
                  else if (m.domain === 'diagram') setTab('reactflow');
                  else setTab('registry');
                }}
                className="flex flex-col items-center justify-center rounded-xl border border-[#a3afbf]/18 bg-[#0b111b] px-4 py-3.5 text-center transition hover:border-[#36C5DF]/55 hover:bg-[#131d2c] cursor-pointer"
              >
                <div className="flex items-center gap-2 font-display text-sm font-bold text-white">
                  {managerIcon(m.domain)}
                  {m.label}
                </div>
                <div className="mt-1 font-mono text-[10.5px] text-[#A3AFBF]">{m.sub}</div>
                <span className="mt-1.5 rounded-full border border-[#a3afbf]/16 bg-[#181D25] px-2 py-0.5 font-mono text-[9.5px] text-[#36C5DF]">
                  {m.count} {m.unit}
                </span>
              </button>
            ))}
          </div>

          <div className="flex justify-center text-[#707d90]">
            <ArrowDown className="h-4 w-4" />
          </div>

          <div className="rounded-2xl border border-[#42C98B]/35 bg-gradient-to-r from-[#16302a] via-[#1b3a33] to-[#16302a] px-5 py-4 text-center">
            <div className="font-display text-sm font-bold text-white">
              Unified Engineering API
            </div>
            <div className="text-[11px] text-[#c2e7d9]">
              Communication typée entre les 6 managers, les 4 Web Workers et les espaces de travail (`src/core/unifiedEngineeringApi.ts`)
            </div>
            {events.length > 0 && (
              <div className="mt-2 font-mono text-[10px] text-[#8ce8bd]">
                Dernier événement : [{events[0].timestamp}] {events[0].source} — {events[0].summary}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ONGLET 2 : Registre complet (Niveaux 1, 2, 3 + Nx) */}
      {tab === 'registry' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'Tous'],
                ['meta', 'Nx Meta'],
                ['tier1', 'Niveau 1 — Fondations'],
                ['tier2', 'Niveau 2 — Intelligence'],
                ['tier3', 'Niveau 3 — Évolution'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTierFilter(k)}
                className={`rounded-lg border px-2.5 py-1 font-mono text-[10px] cursor-pointer ${
                  tierFilter === k
                    ? 'border-[#F08A32]/60 bg-[#F08A32]/15 text-[#f8c18b]'
                    : 'border-[#a3afbf]/18 bg-[#101318] text-[#A3AFBF]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="max-h-[420px] overflow-auto rounded-xl border border-[#a3afbf]/16">
            <table className="w-full border-collapse text-left text-[11px]">
              <thead className="sticky top-0 bg-[#101318] font-mono text-[9.5px] uppercase text-[#A3AFBF]">
                <tr className="border-b border-[#a3afbf]/16">
                  <th className="px-3 py-2">Framework</th>
                  <th className="px-3 py-2">Niveau</th>
                  <th className="px-3 py-2">Version / Cible</th>
                  <th className="px-3 py-2">Statut réel</th>
                  <th className="px-3 py-2">Sonde runtime</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#a3afbf]/10">
                {filteredFrameworks.map((f) => {
                  const pr = probes[f.id];
                  return (
                    <tr key={f.id} className="hover:bg-[#202733]/60">
                      <td className="px-3 py-2">
                        <div className="font-semibold text-white">{f.name}</div>
                        <div className="font-mono text-[9.5px] text-[#707d90]">{f.packageOrPath}</div>
                      </td>
                      <td className="px-3 py-2 font-mono text-[10px] text-[#A3AFBF]">
                        {f.tier.toUpperCase()}
                      </td>
                      <td className="px-3 py-2 font-mono text-[10px] text-[#36C5DF]">
                        {f.versionOrSpec}
                      </td>
                      <td className="px-3 py-2">
                        <SiBadge tone={STATUS_TONE[f.status]}>{f.statusLabel}</SiBadge>
                      </td>
                      <td className="px-3 py-2 font-mono text-[10px] text-[#A3AFBF]">
                        {pr ? (
                          <span className={pr.verified ? 'text-[#42C98B]' : 'text-[#F2C15C]'}>
                            {pr.verified ? '✓' : '•'} {pr.detail} ({pr.latencyMs}ms)
                          </span>
                        ) : (
                          <span className="text-[#707d90]">{f.installHint || 'Cliquer Sonder'}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ONGLET 3 : Canvas interactif React Flow (@xyflow/react) */}
      {tab === 'reactflow' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1.5">
              {(
                [
                  ['iso-joints', 'Graphe ISO 3952'],
                  ['sysml-bdd', 'SysML BDD'],
                  ['sysml-req', 'SysML REQ'],
                ] as const
              ).map(([mode, lbl]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setRfMode(mode)}
                  className={`rounded-lg border px-2.5 py-1 font-mono text-[10px] cursor-pointer ${
                    rfMode === mode
                      ? 'border-[#36C5DF]/60 bg-[#36C5DF]/15 text-[#8fe4f3]'
                      : 'border-[#a3afbf]/18 bg-[#101318] text-[#A3AFBF]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <SiBadge tone="cyan">
              @xyflow/react · {rfGraph.stats.nodeCount} nœuds · {rfGraph.stats.edgeCount} arêtes
            </SiBadge>
          </div>
          <div className="h-[380px] w-full overflow-hidden rounded-xl border border-[#a3afbf]/20 bg-[#0d1118]">
            <ReactFlow
              key={`${project.id}-${rfMode}`}
              nodes={rfGraph.nodes}
              edges={rfGraph.edges}
              fitView
              className="dark"
            >
              <Background color="#293341" gap={18} />
              <Controls />
              <MiniMap nodeColor="#36C5DF" maskColor="rgba(16,19,24,0.75)" />
            </ReactFlow>
          </div>
        </div>
      )}

      {/* ONGLET 4 : Rendu live Mermaid SVG */}
      {tab === 'mermaid' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setMmdKind('iso-flowchart')}
                className={`rounded-lg border px-2.5 py-1 font-mono text-[10px] cursor-pointer ${
                  mmdKind === 'iso-flowchart'
                    ? 'border-[#36C5DF]/60 bg-[#36C5DF]/15 text-[#8fe4f3]'
                    : 'border-[#a3afbf]/18 bg-[#101318] text-[#A3AFBF]'
                }`}
              >
                ISO 3952 Flowchart
              </button>
              <button
                type="button"
                onClick={() => setMmdKind('sysml-full')}
                className={`rounded-lg border px-2.5 py-1 font-mono text-[10px] cursor-pointer ${
                  mmdKind === 'sysml-full'
                    ? 'border-[#36C5DF]/60 bg-[#36C5DF]/15 text-[#8fe4f3]'
                    : 'border-[#a3afbf]/18 bg-[#101318] text-[#A3AFBF]'
                }`}
              >
                SysML Complet
              </button>
            </div>
            <SiBadge tone="cyan">mermaid v12 (lazy)</SiBadge>
          </div>
          {mmdErr ? (
            <div className="rounded-xl border border-[#EF6464]/40 bg-[#EF6464]/10 p-3 font-mono text-xs text-[#f7a8a8]">
              {mmdErr}
            </div>
          ) : (
            <div
              className="flex min-h-[240px] items-center justify-center overflow-auto rounded-xl border border-[#a3afbf]/20 bg-[#101318] p-4"
              dangerouslySetInnerHTML={{ __html: mmdSvg }}
            />
          )}
          <pre className="max-h-32 overflow-auto rounded-xl border border-[#a3afbf]/14 bg-[#0b0e13] p-2.5 font-mono text-[10px] text-[#A3AFBF]">
            {mmdSource}
          </pre>
        </div>
      )}

      {/* ONGLET 5 : Démonstrateur live LangGraph StateGraph */}
      {tab === 'langgraph' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={lgQuery}
              onChange={(e) => setLgQuery(e.target.value)}
              className="min-w-0 flex-1 rounded-xl border border-[#a3afbf]/25 bg-[#101318] px-3 py-2 text-xs text-white focus:border-[#F08A32] focus:outline-none"
            />
            <SiButton
              variant="spark"
              size="sm"
              loading={lgBusy}
              icon={<Play className="h-3.5 w-3.5" />}
              onClick={() => void handleRunLangGraph()}
            >
              Lancer StateGraph
            </SiButton>
          </div>
          <p className="font-mono text-[10.5px] text-[#A3AFBF]">
            Graphe 4 nœuds `@langchain/langgraph` :{' '}
            <span className="text-[#36C5DF]">START → classify → primary_agent → verifier_agent → synthesize → END</span>
          </p>
          {lgReport && (
            <div className="space-y-2 rounded-xl border border-[#a3afbf]/20 bg-[#101318] p-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <SiBadge tone="success">{lgReport.engine}</SiBadge>
                <SiBadge tone="orange">Primaire : {lgReport.selectedAgentId}</SiBadge>
                <SiBadge tone="cyan">Vérificateur : {lgReport.verifierAgentId}</SiBadge>
                <SiBadge tone="neutral">{lgReport.totalDurationMs} ms</SiBadge>
              </div>
              <div className="space-y-1">
                {lgReport.trace.map((st, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-2 rounded-lg border border-[#a3afbf]/12 bg-[#181D25] px-2.5 py-1.5 text-[11px]"
                  >
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#42C98B]" />
                    <div className="min-w-0 flex-1">
                      <span className="font-mono text-[10px] font-bold text-[#36C5DF]">
                        {st.node}
                        {st.agentId ? ` (${st.agentId})` : ''} · {st.durationMs}ms
                      </span>
                      <div className="text-[#F0F3F7]">{st.summary}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ONGLET 6 : Workspace Nx Monorepo (6 projets) */}
      {tab === 'nx' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {NX_MONOREPO_PROJECTS.map((p) => (
              <div
                key={p.name}
                className="rounded-xl border border-[#a3afbf]/18 bg-[#101318] p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#36C5DF]">{p.name}</span>
                  <SiBadge tone={p.tier === 'Niveau 1' ? 'success' : p.tier === 'Niveau 2' ? 'warning' : 'cyan'}>
                    {p.tier}
                  </SiBadge>
                </div>
                <div className="mt-1 font-mono text-[10px] text-[#707d90]">
                  {p.type} · root: {p.root}
                </div>
                <p className="mt-1 text-[11px] text-[#A3AFBF]">{p.desc}</p>
              </div>
            ))}
          </div>
          <pre className="overflow-auto rounded-xl border border-[#a3afbf]/16 bg-[#0b0e13] p-3 font-mono text-[10.5px] text-[#8ce8bd]">
{`# Commandes Nx actives sur ce dépôt :
npx nx show projects
npx nx run si-studio-web:typecheck
npx nx run si-studio-web:build
npx nx run si-studio-api:serve
npx nx run-many -t syntax-check
npx nx graph --file=nx-graph.json`}
          </pre>
        </div>
      )}
    </div>
  );
};
