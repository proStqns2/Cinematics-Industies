import React, { lazy, Suspense, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Boxes,
  Cog,
  Cpu,
  GitFork,
  Layers,
  Radio,
  ShieldCheck,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import type { MechanicalAnalysis, MechaProject, WorkshopId } from '../../types/mecha';
import type { LiveAndWorkersController } from '../../hooks/useLiveAndWorkers';
import { computeSysmlDashboardMetrics } from '../../sysml/sysmlModelAdapter';
import { loadSparkTaskHistory } from '../../spark/SparkTaskHistoryPanel';
import {
  SiBadge,
  SiButton,
  SiKpiTile,
  SiModal,
  WorkshopLoadingFallback,
} from '../design-system/SiPrimitives';

const LazyCoreCockpit = lazy(() =>
  import('../../core/SiStudioCoreCockpit').then((m) => ({ default: m.SiStudioCoreCockpit }))
);
import {
  collectRuntimeDiagnostics,
  SI_STUDIO_CAPABILITY_MATRIX,
} from '../audit/systemHealthDiagnostics';
import type { SelfTestSuiteReport } from '../audit/regressionSelfTest';
import { getSimulationWorkerState } from '../../services/simulationWorkerClient';

interface EngineeringOverviewStripProps {
  project: MechaProject;
  analysis: MechanicalAnalysis;
  openTabsCount: number;
  hasGeminiKey: boolean;
  liveWorkersController: LiveAndWorkersController;
  onNavigate: (w: WorkshopId) => void;
  onOpenSpark: () => void;
}

/**
 * Tableau de bord synthétique temps réel (Master Prompt V5 §4.1)
 * branché exclusivement sur les VRAIES données de l'application active
 * (zéro statistique décorative factice).
 */
export const EngineeringOverviewStrip: React.FC<EngineeringOverviewStripProps> = ({
  project,
  analysis,
  openTabsCount,
  hasGeminiKey,
  liveWorkersController,
  onNavigate,
  onOpenSpark,
}) => {
  const [diagOpen, setDiagOpen] = useState(false);
  const [coreOpen, setCoreOpen] = useState(false);
  const [selfTest, setSelfTest] = useState<SelfTestSuiteReport | null>(null);

  const sysmlMetrics = useMemo(() => computeSysmlDashboardMetrics(project), [project]);
  const sparkHistoryCount = useMemo(() => loadSparkTaskHistory().length, []);
  const simWorker = getSimulationWorkerState();

  const workerStates = liveWorkersController.workerStates;
  const totalWorkerJobs =
    workerStates.kinematics.jobsCompleted +
    workerStates.media.jobsCompleted +
    workerStates.sysmlAudit.jobsCompleted +
    simWorker.jobsCompleted;
  const nativeWorkersCount =
    (workerStates.kinematics.usingNativeWorker ? 1 : 0) +
    (workerStates.media.usingNativeWorker ? 1 : 0) +
    (workerStates.sysmlAudit.usingNativeWorker ? 1 : 0) +
    (simWorker.usingNativeWorker ? 1 : 0);

  const unverifiedReqs = Math.max(0, sysmlMetrics.reqCount - sysmlMetrics.verifiedReqCount);
  const diag = useMemo(
    () => (diagOpen ? collectRuntimeDiagnostics(project, hasGeminiKey, liveWorkersController.liveState.enabled) : null),
    [diagOpen, project, hasGeminiKey, liveWorkersController.liveState.enabled]
  );

  return (
    <div className="bg-[#040810] pb-12 pt-8">
      <div className="mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-12">
        <div className="overflow-hidden rounded-3xl border border-slate-800/90 bg-[#080f1d]/92 p-5 shadow-[0_18px_48px_-16px_rgba(0,0,0,0.75)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <SiBadge tone="cyan" dot>
              SI-STUDIO · ENGINEERING INTELLIGENCE PLATFORM
            </SiBadge>
            <SiBadge tone="orange">Développement de RYAD YAZIDI</SiBadge>
            <span className="font-mono text-[10.5px] text-[#A3AFBF]">
              Modèle actif : <strong className="text-[#F0F3F7]">{project.name}</strong> ({openTabsCount} onglet{openTabsCount > 1 ? 's' : ''})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <SiButton
              variant="secondary"
              size="xs"
              icon={<Layers className="h-3 w-3 text-[#36C5DF]" />}
              onClick={() => setCoreOpen(true)}
            >
              SI-Studio Core · Nx
            </SiButton>
            <SiButton
              variant="ghost"
              size="xs"
              icon={<Activity className="h-3 w-3 text-[#36C5DF]" />}
              onClick={() => setDiagOpen(true)}
            >
              Diagnostic &amp; Statut réel
            </SiButton>
            <SiButton
              variant="spark"
              size="xs"
              icon={<Sparkles className="h-3 w-3" />}
              onClick={onOpenSpark}
            >
              Ouvrir SI-SPARK (12 Agents)
            </SiButton>
          </div>
        </div>

        {/* 6 KPI temps réel connectés au projet actif */}
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <SiKpiTile
            label="Modèle ISO 3952"
            value={`${analysis.N} S / ${analysis.L} L`}
            hint={`γ = ${analysis.gamma} · m = ${analysis.m} · h = ${analysis.h}`}
            tone="cyan"
            icon={<Cog className="h-3.5 w-3.5" />}
            onClick={() => onNavigate('kinematics')}
          />
          <SiKpiTile
            label="Statut Mécanique"
            value={analysis.h === 0 ? 'Isostatique' : `Hyper. h=${analysis.h}`}
            hint={`plan h_p = ${analysis.hPlanar} · ΣDDL = ${analysis.Ic}`}
            tone={analysis.h === 0 ? 'success' : analysis.h > 3 ? 'warning' : 'cyan'}
            icon={<GitFork className="h-3.5 w-3.5" />}
            onClick={() => onNavigate('joints')}
          />
          <SiKpiTile
            label="SysML · Couverture"
            value={`${sysmlMetrics.coveragePct}%`}
            hint={`${sysmlMetrics.reqCount} REQ · ${sysmlMetrics.blockCount} BDD · ${sysmlMetrics.connectorCount} IBD`}
            tone={sysmlMetrics.coveragePct >= 80 ? 'success' : 'warning'}
            icon={<Boxes className="h-3.5 w-3.5" />}
            onClick={() => onNavigate('sysml-home')}
          />
          <SiKpiTile
            label="REQ à vérifier"
            value={unverifiedReqs}
            hint={`score cohérence ${sysmlMetrics.coherenceScore}/100`}
            tone={unverifiedReqs === 0 ? 'success' : 'warning'}
            icon={<ShieldCheck className="h-3.5 w-3.5" />}
            onClick={() => onNavigate('sysml-req')}
          />
          <SiKpiTile
            label="4 Web Workers"
            value={`${totalWorkerJobs} jobs`}
            hint={`${nativeWorkersCount}/4 threads Comlink actifs`}
            tone="cyan"
            icon={<Cpu className="h-3.5 w-3.5" />}
            onClick={onOpenSpark}
          />
          <SiKpiTile
            label="SI-SPARK / Live"
            value={liveWorkersController.liveState.enabled ? 'LIVE ON' : `${sparkHistoryCount} runs`}
            hint={hasGeminiKey ? 'Gemini configuré' : 'Repli analytique local'}
            tone={liveWorkersController.liveState.enabled ? 'success' : 'orange'}
            icon={<Radio className="h-3.5 w-3.5" />}
            onClick={onOpenSpark}
          />
        </div>

        {/* Raccourcis directs d'ateliers */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#a3afbf]/12 pt-2.5 font-mono text-[10.5px]">
          <span className="mr-1 text-[#707d90]">Accès rapide :</span>
          {(
            [
              { id: 'kinematics' as WorkshopId, label: 'Schéma ISO 3952', Icon: Cog },
              { id: 'joints' as WorkshopId, label: 'Liaisons, Torseurs & Rang', Icon: GitFork },
              { id: 'sysml-home' as WorkshopId, label: 'Cockpit SysML', Icon: Boxes },
              { id: 'ingestion' as WorkshopId, label: 'Ingestion PDF/Image', Icon: UploadCloud },
            ]
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#a3afbf]/18 bg-[#202733] px-2.5 py-1 text-[#F0F3F7] transition hover:border-[#36C5DF]/50 hover:bg-[#293341] cursor-pointer"
            >
              <Icon className="h-3 w-3 text-[#36C5DF]" />
              {label}
              <ArrowRight className="h-2.5 w-2.5 opacity-60" />
            </button>
          ))}
        </div>
      </div>

      {/* Modale honnête de diagnostic runtime & maturité des fonctionnalités */}
      <SiModal
        open={diagOpen}
        onClose={() => setDiagOpen(false)}
        title="Diagnostic Runtime & Matrice de Maturité — SI-Studio V5"
        subtitle="Mesures réelles du navigateur et statut opérationnel transparent de chaque module"
        maxWidthClass="max-w-3xl"
      >
        {diag && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <SiKpiTile
                label="Web Workers"
                value={diag.workerApiSupported ? 'Supporté' : 'Fallback'}
                hint="4 workers ESM"
                tone={diag.workerApiSupported ? 'success' : 'warning'}
              />
              <SiKpiTile
                label="localStorage"
                value={`${diag.localStorageKb} Ko`}
                hint={`${diag.localStorageKeys} clés`}
                tone="cyan"
              />
              <SiKpiTile
                label="Mémoire JS"
                value={diag.jsHeapUsedMb !== null ? `${diag.jsHeapUsedMb} Mo` : 'N/A'}
                hint="performance.memory"
                tone="neutral"
              />
              <SiKpiTile
                label="Reduced Motion"
                value={diag.prefersReducedMotion ? 'Actif' : 'Normal'}
                hint="Accessibilité OS"
                tone={diag.prefersReducedMotion ? 'warning' : 'success'}
              />
            </div>

            <div className="rounded-xl border border-[#a3afbf]/16 bg-[#101318] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-[10.5px] font-semibold text-[#F0F3F7]">
                    Auto-tests scientifiques &amp; intégrité (12 contrôles déterministes)
                  </div>
                  <div className="text-[10.5px] text-[#707d90]">
                    ISO 3952, Varignon, Gauss-Jordan, Newton 4R, Bielle-Manivelle, Vis/Willis, Monte-Carlo, SysML Zod, 12 Agents, Rate Limiter
                  </div>
                </div>
                <SiButton
                  size="xs"
                  variant="primary"
                  onClick={() => {
                    void import('../audit/regressionSelfTest').then((m) =>
                      setSelfTest(m.runIntegritySelfTestSuite(project))
                    );
                  }}
                >
                  {selfTest ? 'Relancer (12 tests)' : 'Lancer les 12 tests'}
                </SiButton>
              </div>
              {selfTest && (
                <div className="mt-2.5 space-y-1.5">
                  <div className="flex items-center gap-2 font-mono text-[10px]">
                    <SiBadge tone={selfTest.failed === 0 ? 'success' : 'error'}>
                      {selfTest.passed}/{selfTest.total} PASSÉS
                    </SiBadge>
                    <span className="text-[#A3AFBF]">durée : {selfTest.totalDurationMs} ms</span>
                  </div>
                  <div className="grid max-h-40 grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2">
                    {selfTest.checks.map((c) => (
                      <div
                        key={c.id}
                        className={`rounded-lg border px-2 py-1 font-mono text-[9.5px] ${
                          c.passed
                            ? 'border-[#42C98B]/30 bg-[#42C98B]/8 text-[#8ce8bd]'
                            : 'border-[#EF6464]/40 bg-[#EF6464]/10 text-[#f7a8a8]'
                        }`}
                      >
                        <div className="font-semibold">
                          {c.passed ? '✓' : '✗'} [{c.domain}] {c.label}
                        </div>
                        <div className="truncate text-[9px] opacity-80">{c.detail}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#a3afbf]/16">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead>
                  <tr className="border-b border-[#a3afbf]/16 bg-[#101318] font-mono text-[10px] text-[#A3AFBF]">
                    <th className="px-3 py-2">Module / Capacité</th>
                    <th className="px-3 py-2">Statut honnête</th>
                    <th className="px-3 py-2">Détails / Prérequis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#a3afbf]/10">
                  {SI_STUDIO_CAPABILITY_MATRIX.map((row) => (
                    <tr key={row.id} className="hover:bg-[#202733]/60">
                      <td className="px-3 py-2 font-medium text-[#F0F3F7]">{row.name}</td>
                      <td className="px-3 py-2">
                        <SiBadge
                          tone={
                            row.status === 'operational'
                              ? 'success'
                              : row.status === 'with-config'
                                ? 'cyan'
                                : 'warning'
                          }
                        >
                          {row.statusLabel}
                        </SiBadge>
                      </td>
                      <td className="px-3 py-2 text-[#A3AFBF]">{row.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </SiModal>

      {/* Cockpit interactif SI-STUDIO CORE (6 Managers · React Flow · Mermaid · LangGraph · Nx) */}
      <SiModal
        open={coreOpen}
        onClose={() => setCoreOpen(false)}
        title="SI-STUDIO CORE — Central Technology Orchestration Engine"
        subtitle="Framework & Service Registry · 6 Managers · Unified Engineering API · Nx Monorepo"
        maxWidthClass="max-w-5xl"
      >
        <Suspense fallback={<WorkshopLoadingFallback label="Chargement de SI-STUDIO CORE (React Flow · Mermaid · LangGraph)…" />}>
          <LazyCoreCockpit
            project={project}
            geminiConfig={{
              apiKey: '',
              surface: 'auto',
              customBaseUrl: '',
              model: 'gemini-2.5-flash',
              mode: 'flash',
              temperature: 0.2,
              maxRetries: 1,
            }}
          />
        </Suspense>
      </SiModal>
      </div>
    </div>
  );
};
