import React, { useMemo, useState } from 'react';
import {
  Cpu,
  HardDrive,
  Gauge,
  Zap,
  AlertTriangle,
  CheckCircle2,
  OctagonAlert,
  Download,
  Copy,
  Check,
  Radio,
} from 'lucide-react';
import type { SparkClusterParams, SparkPipeline } from '../../types/pyspark';
import { simulateSparkCluster } from '../../engine/pysparkClusterSim';
import {
  generateDockerComposeSnippet,
  generateSparkDefaultsConf,
  generateSparkSubmitCommand,
} from '../../engine/pysparkCodegen';

interface SparkClusterUIPanelProps {
  cluster: SparkClusterParams;
  pipeline: SparkPipeline;
  onChangeCluster: (next: SparkClusterParams) => void;
  onNotify: (msg: string) => void;
}

export const SparkClusterUIPanel: React.FC<SparkClusterUIPanelProps> = ({
  cluster,
  pipeline,
  onChangeCluster,
  onNotify,
}) => {
  const [selectedStageId, setSelectedStageId] = useState(0);
  const [exportTab, setExportTab] = useState<'submit' | 'conf' | 'docker'>('submit');
  const [copied, setCopied] = useState(false);

  const report = useMemo(() => simulateSparkCluster(cluster, pipeline), [cluster, pipeline]);
  const activeStage = report.stages.find((s) => s.stageId === selectedStageId) ?? report.stages[0];

  const snippet = useMemo(() => {
    if (exportTab === 'submit') return generateSparkSubmitCommand('pipeline_pyspark.py', cluster);
    if (exportTab === 'conf') return generateSparkDefaultsConf(cluster);
    return generateDockerComposeSnippet(cluster);
  }, [exportTab, cluster]);

  const set = <K extends keyof SparkClusterParams>(key: K, val: SparkClusterParams[K]) => {
    onChangeCluster({ ...cluster, [key]: val });
  };

  const downloadFile = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Fichier ${filename} téléchargé.`);
  };

  const oomBadge =
    report.oomRisk === 'low'
      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
      : report.oomRisk === 'medium'
        ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
        : 'border-rose-500/40 bg-rose-500/15 text-rose-300';

  return (
    <div className="space-y-4">
      {/* TOP KPI STRIP */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
        <KpiCard icon={<Cpu className="h-3.5 w-3.5 text-cyan-400" />} label="Cluster" value={`${report.totalCores} vCPU`} sub={`${cluster.executors} exec × ${cluster.memoryPerExecutorGb} Go`} />
        <KpiCard icon={<Gauge className="h-3.5 w-3.5 text-[#00F5D4]" />} label="Durée estimée" value={`${report.totalDurationSec} s`} sub={`${report.throughputMbPerSec} Mo/s`} />
        <KpiCard icon={<Zap className="h-3.5 w-3.5 text-amber-400" />} label="Gain AQE" value={`×${report.aqeSpeedupFactor}`} sub={`sans AQE : ${report.durationWithoutAqeSec} s`} />
        <KpiCard icon={<HardDrive className="h-3.5 w-3.5 text-sky-400" />} label="Disque / Rows" value={`${report.onDiskSizeGb} Go`} sub={`~${report.estimatedRowsMillions}M lignes`} />
        <KpiCard icon={<HardDrive className="h-3.5 w-3.5 text-indigo-400" />} label="Shuffle / Spill" value={`${report.totalShuffleGb} Go`} sub={`spill : ${report.totalSpillGb} Go`} />
        <div className={`rounded-2xl border p-3 ${oomBadge}`}>
          <div className="font-mono text-[9px] uppercase opacity-80">Risque OOM · Coût</div>
          <div className="mt-1 font-display text-lg font-bold uppercase">{report.oomRisk}</div>
          <div className="font-mono text-[10px] opacity-80">~${report.estimatedCostUsd.toFixed(4)} / run</div>
        </div>
      </div>

      {/* MAIN GRID: CONTROLS + STAGE DAG */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* LEFT: CLUSTER PARAMETER MODELER */}
        <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#080d1a] p-4 lg:col-span-4">
          <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-cyan-300">
            Dimensionner votre cluster Spark
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <label className="space-y-1">
              <span className="text-[10px] text-slate-400">Orchestrateur</span>
              <select
                value={cluster.masterMode}
                onChange={(e) => set('masterMode', e.target.value as SparkClusterParams['masterMode'])}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
              >
                <option value="local[*]">local[*]</option>
                <option value="standalone">Standalone</option>
                <option value="k8s">Kubernetes</option>
                <option value="yarn">YARN</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-slate-400">Format stockage</span>
              <select
                value={cluster.storageFormat}
                onChange={(e) => set('storageFormat', e.target.value as SparkClusterParams['storageFormat'])}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-cyan-300"
              >
                <option value="parquet">Parquet</option>
                <option value="delta">Delta Lake</option>
                <option value="orc">Apache ORC</option>
                <option value="csv">CSV</option>
                <option value="json">JSON</option>
              </select>
            </label>
          </div>

          <SliderRow label="Volume brut (Go)" value={cluster.dataSizeGb} min={1} max={500} step={1} unit="Go" onChange={(v) => set('dataSizeGb', v)} />
          <SliderRow label="Exécuteurs" value={cluster.executors} min={1} max={32} step={1} onChange={(v) => set('executors', v)} />
          <SliderRow label="Cœurs / exécuteur" value={cluster.coresPerExecutor} min={1} max={12} step={1} onChange={(v) => set('coresPerExecutor', v)} />
          <SliderRow label="RAM / exécuteur" value={cluster.memoryPerExecutorGb} min={1} max={32} step={1} unit="Go" onChange={(v) => set('memoryPerExecutorGb', v)} />
          <SliderRow label="Shuffle partitions" value={cluster.shufflePartitions} min={4} max={400} step={4} onChange={(v) => set('shufflePartitions', v)} />
          <SliderRow label="Facteur Data Skew" value={cluster.skewFactor} min={1} max={8} step={0.2} unit="×" onChange={(v) => set('skewFactor', v)} />
          <SliderRow label="Table droite Join (Mo)" value={cluster.joinRightTableMb} min={1} max={250} step={5} unit="Mo" onChange={(v) => set('joinRightTableMb', v)} />
          <SliderRow label="Seuil Broadcast (Mo)" value={cluster.broadcastThresholdMb} min={0} max={128} step={2} unit="Mo" onChange={(v) => set('broadcastThresholdMb', v)} />

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
            <label className="flex items-center gap-2 text-slate-200">
              <input
                type="checkbox"
                checked={cluster.aqeEnabled}
                onChange={(e) => set('aqeEnabled', e.target.checked)}
                className="accent-[#00F5D4]"
              />
              <span>AQE (Adaptive Query Execution)</span>
            </label>
            <select
              value={cluster.compression}
              onChange={(e) => set('compression', e.target.value as SparkClusterParams['compression'])}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[10px] text-amber-300"
            >
              <option value="zstd">Zstd</option>
              <option value="snappy">Snappy</option>
              <option value="gzip">Gzip</option>
              <option value="none">Aucune</option>
            </select>
          </div>

          <label className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <Radio className="h-3.5 w-3.5 text-sky-400" />
              Structured Streaming ({cluster.streamingTriggerSec}s)
            </span>
            <input
              type="checkbox"
              checked={cluster.streamingEnabled}
              onChange={(e) => set('streamingEnabled', e.target.checked)}
              className="accent-sky-400"
            />
          </label>
          {report.streamingBatchUtilPct !== undefined && (
            <div className="rounded-lg border border-sky-500/30 bg-sky-950/30 px-3 py-1.5 font-mono text-[10px] text-sky-200">
              Charge micro-batch : <strong>{report.streamingBatchUtilPct}%</strong>{' '}
              {report.streamingBatchUtilPct > 100 ? '⚠ Backlog croissant !' : '✓ Temps réel stable'}
            </div>
          )}
        </div>

        {/* RIGHT: SPARK WEB UI STAGES + HISTOGRAM + TUNING */}
        <div className="space-y-4 lg:col-span-8">
          {/* Stages Timeline */}
          <div className="space-y-2.5 rounded-2xl border border-slate-800 bg-[#080d1a] p-4">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                Spark Web UI — Stages DAG ({report.stages.length} stages · {report.effectivePartitions} partitions effectives)
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                RAM Unified : Exec {report.executionPoolGb} Go · Storage {report.storagePoolGb} Go
              </span>
            </div>

            <div className="space-y-2">
              {report.stages.map((st) => {
                const pct = Math.max(8, Math.round((st.stageDurationSec / Math.max(0.1, report.totalDurationSec)) * 100));
                const isSel = activeStage?.stageId === st.stageId;
                return (
                  <button
                    key={st.stageId}
                    type="button"
                    onClick={() => setSelectedStageId(st.stageId)}
                    className={`w-full rounded-xl border p-2.5 text-left transition ${
                      isSel
                        ? 'border-[#00F5D4]/70 bg-cyan-950/25'
                        : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 font-semibold text-white">
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                          Stage {st.stageId}
                        </span>
                        <span>{st.name}</span>
                        {st.isBroadcast && (
                          <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[9px] text-emerald-300">
                            BROADCAST
                          </span>
                        )}
                        {st.isSkewed && (
                          <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-mono text-[9px] text-rose-300">
                            SKEW!
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[11px] font-bold text-[#00F5D4]">
                        {st.stageDurationSec} s ({st.tasks} tâches)
                      </span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full rounded-full ${
                          st.isSkewed
                            ? 'bg-gradient-to-r from-amber-400 to-rose-500'
                            : st.isBroadcast
                              ? 'bg-gradient-to-r from-emerald-400 to-teal-300'
                              : 'bg-gradient-to-r from-[#00F5D4] to-sky-400'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-3 font-mono text-[9px] text-slate-400">
                      <span>Med: {st.medianTaskMs}ms</span>
                      <span>P95: {st.p95TaskMs}ms</span>
                      <span>Max: {st.maxTaskMs}ms</span>
                      <span>Shuffle R/W: {st.shuffleReadMb}/{st.shuffleWriteMb} Mo</span>
                      <span>Spill: {st.spillDiskMb} Mo</span>
                      <span>GC: {st.gcPct}%</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Stage Task Histogram */}
            {activeStage && (
              <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/90 p-3">
                <div className="mb-2 flex items-center justify-between text-[11px]">
                  <span className="font-mono font-bold text-slate-200">
                    Distribution des durées de tâches — Stage {activeStage.stageId}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    {activeStage.operators.join(' → ')}
                  </span>
                </div>
                <div className="grid h-24 grid-cols-8 items-end gap-1.5 pt-2">
                  {activeStage.taskHistogram.map((b, i) => {
                    const maxC = Math.max(1, ...activeStage.taskHistogram.map((x) => x.count));
                    const hPct = b.count > 0 ? Math.max(12, Math.round((b.count / maxC) * 100)) : 2;
                    return (
                      <div key={i} className="flex h-full flex-col items-center justify-end gap-1">
                        <span className="font-mono text-[8px] text-slate-400">{b.count || ''}</span>
                        <div
                          className={`w-full rounded-t-md ${b.isStraggler ? 'bg-rose-500' : 'bg-cyan-400/80'}`}
                          style={{ height: `${hPct}%` }}
                          title={`${b.bucketLabel}: ${b.count} tâches`}
                        />
                        <span className="truncate w-full text-center font-mono text-[8px] text-slate-500">
                          {b.bucketLabel.split('-')[0]}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Official Tuning Advisor */}
          <div className="space-y-2 rounded-2xl border border-slate-800 bg-[#080d1a] p-4">
            <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Conseiller d’optimisation Apache Spark™ ({report.recommendations.length})
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {report.recommendations.map((rec) => {
                const Icon =
                  rec.severity === 'critical'
                    ? OctagonAlert
                    : rec.severity === 'warn'
                      ? AlertTriangle
                      : CheckCircle2;
                const cls =
                  rec.severity === 'critical'
                    ? 'border-rose-500/35 bg-rose-950/20 text-rose-200'
                    : rec.severity === 'warn'
                      ? 'border-amber-500/35 bg-amber-950/20 text-amber-200'
                      : 'border-emerald-500/35 bg-emerald-950/20 text-emerald-200';
                return (
                  <div key={rec.id} className={`rounded-xl border p-2.5 ${cls}`}>
                    <div className="flex items-start justify-between gap-2 text-xs font-bold">
                      <span className="inline-flex items-center gap-1.5">
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        {rec.title}
                      </span>
                      {rec.estimatedGainPct > 0 && (
                        <span className="shrink-0 rounded bg-black/40 px-1.5 py-0.5 font-mono text-[9px]">
                          −{rec.estimatedGainPct}%
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] opacity-85">{rec.detail}</p>
                    <pre className="mt-1.5 overflow-x-auto rounded bg-black/50 px-2 py-1 font-mono text-[9px] text-cyan-200">
                      {rec.configSnippet}
                    </pre>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Deploy / spark-submit / Docker Compose Export */}
          <div className="rounded-2xl border border-slate-800 bg-[#080d1a] p-3.5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {[
                  { id: 'submit' as const, label: 'spark-submit' },
                  { id: 'conf' as const, label: 'spark-defaults.conf' },
                  { id: 'docker' as const, label: 'docker-compose.yml' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setExportTab(t.id)}
                    className={`rounded-lg px-2.5 py-1 font-mono text-[10px] font-bold ${
                      exportTab === t.id ? 'bg-cyan-400/20 text-[#00F5D4]' : 'bg-slate-900 text-slate-400'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(snippet);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-[10px] text-slate-200"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  Copier
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadFile(
                      exportTab === 'submit'
                        ? 'run_spark_submit.sh'
                        : exportTab === 'conf'
                          ? 'spark-defaults.conf'
                          : 'docker-compose.spark.yml',
                      snippet
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 text-[10px] font-semibold text-cyan-200"
                >
                  <Download className="h-3 w-3" /> Télécharger
                </button>
              </div>
            </div>
            <pre className="max-h-[190px] overflow-auto rounded-xl bg-black/70 p-3 font-mono text-[11px] text-sky-200">
              {snippet}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};

const KpiCard: React.FC<{ icon: React.ReactNode; label: string; value: string; sub: string }> = ({
  icon,
  label,
  value,
  sub,
}) => (
  <div className="rounded-2xl border border-slate-800 bg-[#080d1a] p-3">
    <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-wider text-slate-400">
      {icon}
      <span>{label}</span>
    </div>
    <div className="mt-1 font-display text-lg font-bold text-white">{value}</div>
    <div className="font-mono text-[10px] text-slate-400">{sub}</div>
  </div>
);

const SliderRow: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, step, unit = '', onChange }) => (
  <label className="block space-y-0.5 text-[11px]">
    <div className="flex justify-between">
      <span className="text-slate-400">{label}</span>
      <span className="font-mono font-bold text-white">
        {Number.isInteger(step) ? value : value.toFixed(1)}
        {unit ? ` ${unit}` : ''}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="h-1.5 w-full accent-[#00F5D4]"
    />
  </label>
);
