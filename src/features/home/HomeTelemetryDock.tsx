import { memo, useCallback, useMemo, useState } from 'react';
import { Activity, AlertCircle, Check, Cpu, GitFork, Network, Server, X } from 'lucide-react';
import { computeSysmlDashboardMetrics } from '../../sysml/sysmlModelAdapter';
import type { RuntimeDiagnosticsSnapshot } from '../../extensions/audit/systemHealthDiagnostics';
import { useHomeRuntime } from './HomeRuntimeContext';

export const HomeTelemetryDock = memo(function HomeTelemetryDock() {
  const { project, analysis, backendHealth, openTabsCount, hasGeminiKey, workerStates, liveEnabled } = useHomeRuntime();
  const [diagnostics, setDiagnostics] = useState<RuntimeDiagnosticsSnapshot | null>(null);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const sysml = useMemo(() => computeSysmlDashboardMetrics(project), [project]);
  const workers = workerStates;
  const workerJobs = workers.kinematics.jobsCompleted + workers.media.jobsCompleted + workers.sysmlAudit.jobsCompleted;
  const activeWorkers = [workers.kinematics, workers.media, workers.sysmlAudit].filter((worker) => worker.usingNativeWorker).length;
  const apiLabel = backendHealth.status === 'online'
    ? `API ${backendHealth.latencyMs ?? 0} ms`
    : backendHealth.status === 'checking' ? 'API vérification' : 'API hors ligne';
  const apiTone = backendHealth.status === 'online' ? 'text-emerald-300' : backendHealth.status === 'checking' ? 'text-amber-200' : 'text-slate-400';

  const openDiagnostics = useCallback(async () => {
    setDiagnosticsOpen(true);
    const { collectRuntimeDiagnostics } = await import('../../extensions/audit/systemHealthDiagnostics');
    setDiagnostics(collectRuntimeDiagnostics(project, hasGeminiKey, liveEnabled));
  }, [project, hasGeminiKey, liveEnabled]);

  const cells = [
    { label: 'MODÈLE ACTIF', value: project.name, detail: `${openTabsCount} onglet${openTabsCount === 1 ? '' : 's'}`, Icon: Network, tone: 'text-slate-100' },
    { label: 'ISO 3952', value: `${analysis.N} S · ${analysis.L} L`, detail: `m ${analysis.m} · h ${analysis.h} · γ ${analysis.gamma}`, Icon: GitFork, tone: analysis.h === 0 ? 'text-emerald-300' : 'text-amber-200' },
    { label: 'COUVERTURE SYSML', value: `${sysml.coveragePct}%`, detail: `${sysml.reqCount} exigences · ${sysml.blockCount} blocs`, Icon: Check, tone: sysml.coveragePct >= 80 ? 'text-emerald-300' : 'text-amber-200' },
    { label: 'IA & WORKERS', value: `${backendHealth.configuredProviders ?? 0}/${backendHealth.totalProviders ?? 14} providers`, detail: `${activeWorkers}/3 natifs · ${workerJobs} jobs · Yjs ${liveEnabled ? 'ON' : 'OFF'}`, Icon: Cpu, tone: hasGeminiKey ? 'text-cyan-200' : 'text-slate-200' },
  ];

  return (
    <>
      <div className="home-telemetry mx-auto grid w-full max-w-7xl grid-cols-2 overflow-hidden rounded-xl border border-white/15 bg-slate-950/75 text-left shadow-lg shadow-black/20 backdrop-blur-md lg:grid-cols-[1.15fr_1fr_1fr_1.2fr_auto]">
        {cells.map(({ label, value, detail, Icon, tone }) => (
          <div key={label} className="min-w-0 border-b border-white/10 px-3 py-3 last:border-b-0 sm:px-4 lg:border-b-0 lg:border-r lg:border-white/10">
            <div className="flex items-center gap-1.5 font-mono text-[9px] font-medium tracking-[0.12em] text-slate-400"><Icon size={12} aria-hidden="true" />{label}</div>
            <div className={`mt-1 truncate text-xs font-semibold tabular-nums ${tone}`} title={value}>{value}</div>
            <div className="mt-0.5 truncate font-mono text-[9px] text-slate-400" title={detail}>{detail}</div>
          </div>
        ))}
        <div className="col-span-2 flex items-center justify-between gap-3 px-3 py-2.5 sm:px-4 lg:col-span-1 lg:flex-col lg:items-stretch lg:justify-center">
          <span className={`inline-flex items-center gap-1.5 font-mono text-[10px] ${apiTone}`}><Server size={12} aria-hidden="true" />{apiLabel}</span>
          <button type="button" onClick={() => void openDiagnostics()} className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 text-[10px] font-semibold text-slate-100 hover:border-cyan-300/50 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300">
            <Activity size={12} aria-hidden="true" />Diagnostic
          </button>
        </div>
      </div>

      {diagnosticsOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDiagnosticsOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="home-diagnostics-title" className="w-full max-w-2xl rounded-2xl border border-white/15 bg-[var(--surface-elevated)] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div><p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--accent-cyan)]">Mesure du navigateur</p><h2 id="home-diagnostics-title" className="mt-1 text-xl font-semibold text-white">Diagnostic runtime</h2></div>
              <button type="button" aria-label="Fermer le diagnostic" onClick={() => setDiagnosticsOpen(false)} className="rounded-md p-2 text-slate-300 hover:bg-white/10"><X size={18} /></button>
            </div>
            {diagnostics ? <dl className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">{[
              ['Projet', diagnostics.projectId], ['Solides / liaisons', `${diagnostics.solidsCount} / ${diagnostics.jointsCount}`], ['Exigences', diagnostics.requirementsCount], ['Web Workers', diagnostics.workerApiSupported ? 'API prise en charge' : 'Fallback navigateur'], ['Canal collaboratif', diagnostics.broadcastChannelSupported ? 'Disponible' : 'Indisponible'], ['Motion réduite', diagnostics.prefersReducedMotion ? 'Activée' : 'Désactivée'], ['Stockage local', `${diagnostics.localStorageKeys} clés · ${diagnostics.localStorageKb} Ko`], ['Heap JS', diagnostics.jsHeapUsedMb === null ? 'Non exposé par le navigateur' : `${diagnostics.jsHeapUsedMb} Mo`], ['IA configurée', diagnostics.hasGeminiKey ? 'Clé de session configurée' : 'Mode local / serveur'], ['Collaboration live', diagnostics.liveEnabled ? 'Activée' : 'Désactivée'], ['Cœurs logiques', diagnostics.deviceConcurrency], ['Échantillon capturé', new Date(diagnostics.capturedAt).toLocaleString()],
            ].map(([label, value]) => <div key={label} className="rounded-lg border border-white/10 bg-[var(--surface-card)] p-3"><dt className="font-mono text-[9px] uppercase tracking-wider text-slate-400">{label}</dt><dd className="mt-1 break-words text-sm font-medium text-slate-100">{value}</dd></div>)}</dl> : <p className="mt-5 flex items-center gap-2 text-sm text-slate-300"><AlertCircle size={15} />Collecte des mesures runtime…</p>}
            <p className="mt-4 text-xs leading-relaxed text-slate-400">Les valeurs sont relevées dans cette session de navigateur. Les fonctions de heap dépendent des capacités du navigateur; aucune performance n’est simulée.</p>
          </section>
        </div>
      )}
    </>
  );
});
