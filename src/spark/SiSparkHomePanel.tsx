import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Code2,
  Cpu,
  Flame,
  Loader2,
  Palette,
  Play,
  Radio,
  Server,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import type { GeminiConfig, MechaProject } from '../types/mecha';
import type { LiveAndWorkersController } from '../hooks/useLiveAndWorkers';
import type {
  AgentStructuredOutput,
  SiSparkAgentId,
} from '../extensions/schemas/siStudioSchemas';
import {
  SI_SPARK_AGENTS,
  SPARK_PIPELINE_PRESETS,
  executeSiSparkAgent,
  type OrchestratedPipelinePreset,
} from './siSparkAgents';
import { computeWorkerClusterMetrics } from '../live/liveBridge';
import { WorkerAndPipelineCockpit } from './WorkerAndPipelineCockpit';

interface SiSparkHomePanelProps {
  project: MechaProject;
  geminiConfig: GeminiConfig;
  controller?: LiveAndWorkersController;
  isSparkTheme: boolean;
  onToggleTheme?: () => void;
  onNavigateTab: (tab: 'pyspark' | 'ai' | 'live' | 'arcade' | 'agents') => void;
  onInspectAgent: (agentId: SiSparkAgentId) => void;
  onNotify: (msg: string) => void;
}

/**
 * Home Page dédiée de l'espace premium `SI-SPARK` :
 *  - Statut global des 10 agents IA spécialisés (7 cœur + 3 avancés ★)
 *  - Débit, latence et charge des 3 Web Workers Comlink
 *  - Lancement de pipelines multi-agents orchestrés par le Chef d'Orchestre Gemini
 *  - Accès rapides vers PySpark Studio, Spark Méca-IA, Live & Workers, Labo Tech & Inspecteur
 *  - Bouton clair de retour au thème `SI-Studio` standard
 */
export const SiSparkHomePanel: React.FC<SiSparkHomePanelProps> = ({
  project,
  geminiConfig,
  controller,
  isSparkTheme,
  onToggleTheme,
  onNavigateTab,
  onInspectAgent,
  onNotify,
}) => {
  const [runningPresetId, setRunningPresetId] = useState<string | null>(null);
  const [activeAgentId, setActiveAgentId] = useState<SiSparkAgentId | null>(null);
  const [pipelineOutputs, setPipelineOutputs] = useState<AgentStructuredOutput[]>([]);

  const cluster = useMemo(
    () => (controller ? computeWorkerClusterMetrics(controller.workerStates) : null),
    [controller]
  );

  const handleLaunchPreset = async (preset: OrchestratedPipelinePreset) => {
    setRunningPresetId(preset.id);
    setPipelineOutputs([]);
    const collected: AgentStructuredOutput[] = [];
    try {
      for (const aid of preset.agents) {
        setActiveAgentId(aid);
        const { output } = await executeSiSparkAgent({
          agentId: aid,
          project,
          userPrompt: preset.prompt,
          geminiConfig,
          preferLiveGemini: false, // instantané & fiable; mode live testable dans l'inspecteur
        });
        collected.push(output);
        setPipelineOutputs([...collected]);
        controller?.pushLiveLog(
          'gemini',
          `[SI-SPARK · ${preset.title}] ${output.agentName} → OK (${output.durationMs} ms)`,
          'orchestre'
        );
        await new Promise((r) => window.setTimeout(r, 120));
      }
      onNotify(`Pipeline « ${preset.title} » terminé (${collected.length} agents validés Zod ✓).`);
    } finally {
      setActiveAgentId(null);
      setRunningPresetId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* HERO COCKPIT */}
      <section className="relative overflow-hidden rounded-3xl border border-amber-400/40 bg-gradient-to-br from-[#140a08]/88 via-[#09141d]/86 to-[#050d16]/90 p-6 shadow-[0_0_64px_-16px_rgba(255,107,43,0.45)] backdrop-blur-xl">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2.5px] bg-gradient-to-r from-orange-500 via-amber-400 to-[#00F5D4]" />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-orange-400/45 bg-orange-500/15 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-200">
              <Flame className="h-3.5 w-3.5 text-orange-400" />
              Espace Premium SI-SPARK · 10 Agents IA &amp; Pipelines
              <span className="text-slate-500">|</span>
              <span className="text-[#00F5D4]">Développement de RYAD YAZIDI</span>
            </div>
            <h1 className="mt-3 font-display text-2xl font-black text-white sm:text-3xl">
              Laboratoire d’Orchestration IA, PySpark &amp; Multi-Workers
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-200/90 sm:text-sm">
              Projet actif : <strong className="text-amber-300">{project.name}</strong> ({project.solids.length} solides · {project.joints.length} liaisons · {project.requirements.length} exigences). Pilotez vos <strong>10 agents validés par Zod</strong>, le fond <strong>DOOM</strong> réactif à la charge, vos pipelines <strong>PySpark</strong> et la synchro <strong>Yjs Live</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                className="inline-flex items-center gap-1.5 rounded-2xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-100 transition hover:bg-amber-500/25"
                title="Basculer entre le thème dynamique SI-SPARK et le thème standard SI-Studio"
              >
                <Palette className="h-3.5 w-3.5" />
                {isSparkTheme ? 'Revenir au thème SI-Studio' : 'Activer thème SI-SPARK'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigateTab('agents')}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-orange-500 via-amber-400 to-[#00F5D4] px-4 py-2 text-xs font-extrabold text-slate-950 shadow-[0_0_26px_-6px_rgba(255,112,42,0.8)] hover:brightness-110"
            >
              <Code2 className="h-4 w-4" />
              Inspecteur de Code d’Agents
            </button>
          </div>
        </div>

        {/* Live Telemetry Strip */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono">
          <div className="rounded-2xl border border-amber-400/25 bg-slate-950/75 p-3">
            <div className="text-[9px] uppercase text-amber-300/90">Agents SI-SPARK</div>
            <div className="mt-0.5 text-lg font-black text-white">10 prêts</div>
            <div className="text-[9.5px] text-slate-400">7 cœur + 3 experts ★</div>
          </div>
          <div className="rounded-2xl border border-emerald-400/25 bg-slate-950/75 p-3">
            <div className="text-[9px] uppercase text-emerald-300/90">Débit Workers Comlink</div>
            <div className="mt-0.5 text-lg font-black text-[#00F5D4]">
              {cluster ? `${cluster.totalJobs} jobs` : '3 workers'}
            </div>
            <div className="text-[9.5px] text-slate-400">
              {cluster
                ? `${cluster.activeWorkers}/3 actifs · ${cluster.avgLatencyMs} ms moy.`
                : 'Repli sûr actif'}
            </div>
          </div>
          <div className="rounded-2xl border border-cyan-400/25 bg-slate-950/75 p-3">
            <div className="text-[9px] uppercase text-cyan-300/90">Mode Live (Yjs CRDT)</div>
            <div className="mt-0.5 text-lg font-black text-white">
              {controller?.liveState.enabled
                ? `LIVE · ${controller.liveState.peers.length}`
                : 'Solo Local'}
            </div>
            <div className="text-[9.5px] text-slate-400">
              Room : {controller?.liveState.roomId ?? 'CI-LIVE-ALPHA'}
            </div>
          </div>
          <div className="rounded-2xl border border-violet-400/25 bg-slate-950/75 p-3">
            <div className="text-[9px] uppercase text-violet-300/90">SDK Gemini &amp; Backend</div>
            <div className="mt-0.5 text-lg font-black text-white">
              {geminiConfig.apiKey.trim() ? 'API OK ✓' : 'Local Safe'}
            </div>
            <div className="inline-flex items-center gap-1 text-[9.5px] text-slate-400">
              <Server className="h-2.5 w-2.5" /> `src/server/` + Zod v4
            </div>
          </div>
        </div>
      </section>

      {/* ORCHESTRATED MULTI-AGENT PIPELINES */}
      <section className="rounded-3xl border border-emerald-400/25 bg-[#060f1a]/86 p-5 backdrop-blur-xl">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-white">
              Pipelines Multi-Agents Orchestrés (Chef d’Orchestre Gemini)
            </h2>
            <p className="text-xs text-slate-400">
              Enchaînez plusieurs agents spécialisés en un clic et inspectez leurs sorties structurées validées par Zod.
            </p>
          </div>
          {runningPresetId && activeAgentId && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/60 bg-amber-500/20 px-3 py-1 font-mono text-[10px] font-bold text-amber-200">
              <Loader2 className="h-3 w-3 animate-spin" /> Agent actif : {activeAgentId}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {SPARK_PIPELINE_PRESETS.map((preset) => {
            const busy = runningPresetId === preset.id;
            return (
              <div
                key={preset.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-950/80 p-4 transition hover:border-amber-400/60"
              >
                <div>
                  <div className="text-sm font-bold text-white">{preset.title}</div>
                  <p className="mt-1 text-[11px] text-slate-400">{preset.subtitle}</p>
                  <div className="mt-2.5 flex flex-wrap gap-1 font-mono text-[9px]">
                    {preset.agents.map((aid) => (
                      <span
                        key={aid}
                        className={`rounded-md border px-1.5 py-0.5 ${
                          activeAgentId === aid && busy
                            ? 'border-amber-400 bg-amber-400/25 text-amber-100'
                            : 'border-slate-700 bg-slate-900 text-cyan-200'
                        }`}
                      >
                        {aid}
                      </span>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={runningPresetId !== null}
                  onClick={() => void handleLaunchPreset(preset)}
                  className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500/90 to-amber-400 px-3 py-2 text-xs font-extrabold text-slate-950 hover:brightness-110 disabled:opacity-60"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                  {busy ? 'Orchestration…' : `Exécuter (${preset.agents.length} agents)`}
                </button>
              </div>
            );
          })}
        </div>

        {pipelineOutputs.length > 0 && (
          <div className="mt-4 space-y-2 border-t border-slate-800 pt-3.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-emerald-300">
              Sorties structurées du dernier pipeline ({pipelineOutputs.length}) — Validées Zod ✓
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {pipelineOutputs.map((out) => (
                <div
                  key={`${out.agentId}-${out.executedAt}`}
                  className="rounded-2xl border border-slate-800 bg-[#040913] p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-white">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                      {out.agentName}
                    </span>
                    <button
                      type="button"
                      onClick={() => onInspectAgent(out.agentId)}
                      className="font-mono text-[9.5px] text-amber-300 hover:underline"
                    >
                      {out.durationMs} ms · Inspecter →
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-300">{out.summary}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* QUICK ACCESS TO SUB-STUDIOS */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            tab: 'pyspark' as const,
            title: 'PySpark Studio',
            desc: 'DAG 27 opérateurs, Spark SQL, MLlib & simulateur Cluster AQE.',
            Icon: Zap,
            accent: 'border-cyan-400/35 hover:border-cyan-400/80 text-[#00F5D4]',
          },
          {
            tab: 'ai' as const,
            title: 'Spark Méca-IA',
            desc: 'Générateur de mécanismes ISO 3952 par prompt + historique.',
            Icon: Sparkles,
            accent: 'border-amber-400/35 hover:border-amber-400/80 text-amber-300',
          },
          {
            tab: 'live' as const,
            title: 'Live & 3 Workers',
            desc: 'Salle Yjs CRDT, verrous souples, escouade 8 robots & Raid ×3.',
            Icon: Radio,
            accent: 'border-emerald-400/35 hover:border-emerald-400/80 text-emerald-300',
          },
          {
            tab: 'arcade' as const,
            title: 'Labo Tech & Arcade',
            desc: 'Matter.js 2D, Three.js 3D, Cytoscape + D3, math.js & exports.',
            Icon: Cpu,
            accent: 'border-violet-400/35 hover:border-violet-400/80 text-violet-300',
          },
        ].map(({ tab, title, desc, Icon, accent }) => (
          <button
            key={tab}
            type="button"
            onClick={() => onNavigateTab(tab)}
            className={`group flex flex-col justify-between rounded-2xl border bg-[#060f1a]/88 p-4 text-left backdrop-blur-md transition hover:-translate-y-0.5 ${accent}`}
          >
            <div>
              <Icon className="h-5 w-5" />
              <div className="mt-2 font-display text-sm font-bold text-white">{title}</div>
              <p className="mt-0.5 text-[11px] text-slate-400">{desc}</p>
            </div>
            <div className="mt-3 inline-flex items-center gap-1 font-mono text-[10px] font-bold">
              Ouvrir <ArrowRight className="h-3 w-3 transition group-hover:translate-x-1" />
            </div>
          </button>
        ))}
      </section>

      {/* COCKPIT V5 : PIPELINE 8 ÉTAPES + 4 WEB WORKERS COMLINK */}
      <WorkerAndPipelineCockpit
        project={project}
        geminiConfig={geminiConfig}
        liveWorkersController={controller}
        onInspectAgent={onInspectAgent}
      />

      {/* ALL 12 SPECIALIZED AGENTS GRID */}
      <section className="rounded-3xl border border-slate-800/90 bg-[#060f1a]/86 p-5 backdrop-blur-xl">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-white">
            Catalogue complet des {SI_SPARK_AGENTS.length} Agents IA spécialisés (cliquez pour éditer le prompt &amp; tester)
          </h2>
          <span className="font-mono text-[10px] text-amber-300">
            ★ Inclut Singularités, Collisions, Synthèse TIPE, Optimiseur &amp; Tuteur SI
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {SI_SPARK_AGENTS.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => onInspectAgent(a.id)}
              className="group flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-950/80 p-3 text-left transition hover:-translate-y-0.5 hover:border-amber-400/70"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <img
                    src={a.mascotImage}
                    alt={a.name}
                    className="h-10 w-10 rounded-xl object-cover transition group-hover:scale-110"
                  />
                  <span
                    className={`rounded-full border px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase ${
                      a.category === 'advanced'
                        ? 'border-amber-400/60 bg-amber-400/20 text-amber-200'
                        : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                    }`}
                  >
                    {a.category === 'advanced' ? '★ EXPERT' : 'CORE'}
                  </span>
                </div>
                <div className="mt-2 text-[11.5px] font-bold text-white">{a.shortTitle}</div>
                <p className="mt-0.5 line-clamp-2 text-[10px] text-slate-400">{a.role}</p>
              </div>
              <div className="mt-2 font-mono text-[9px] font-bold text-[#00F5D4] group-hover:text-amber-300">
                Éditer / Tester →
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
