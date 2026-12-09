import React, { useEffect, useState } from 'react';
import {
  Workflow,
  TerminalSquare,
  Database,
  Cpu,
  ExternalLink,
  Cog,
  Network,
  FolderGit2,
} from 'lucide-react';
import type { MechaProject } from '../../types/mecha';
import type {
  NotebookCell,
  SparkClusterParams,
  SparkDataset,
  SparkPipeline,
} from '../../types/pyspark';
import type { SystemDesignBlueprint } from '../../types/systemDesign';
import {
  buildKinematicSweepDataset,
  buildProjectJointsDataset,
  buildSystemDesignTracesDataset,
  createEmptyDataset,
  createEmptyPipeline,
  sanitizeTableName,
} from '../../engine/pysparkRuntime';
import { PRESET_DATA_WAREHOUSE } from '../../data/systemDesignPresets';
import { PySparkDatasetBuilder } from './PySparkDatasetBuilder';
import { PySparkPipelineCanvas } from './PySparkPipelineCanvas';
import { PySparkNotebookIDE } from './PySparkNotebookIDE';
import { SparkClusterUIPanel } from './SparkClusterUIPanel';

const STORAGE_KEY_DS = 'ci_pyspark_datasets_v1';
const STORAGE_KEY_PIPE = 'ci_pyspark_pipeline_v1';
const STORAGE_KEY_NB = 'ci_pyspark_notebook_v1';

const DEFAULT_CLUSTER: SparkClusterParams = {
  appName: 'CinematicsIndustries-PySpark',
  masterMode: 'local[*]',
  executors: 4,
  coresPerExecutor: 4,
  memoryPerExecutorGb: 8,
  driverMemoryGb: 4,
  shufflePartitions: 32,
  dataSizeGb: 24,
  avgRowBytes: 220,
  storageFormat: 'parquet',
  compression: 'zstd',
  aqeEnabled: true,
  skewFactor: 1.4,
  broadcastThresholdMb: 16,
  joinRightTableMb: 12,
  cacheRatio: 0.4,
  streamingEnabled: false,
  streamingTriggerSec: 5,
};

function makeInitialCells(firstTable: string): NotebookCell[] {
  return [
    {
      id: 'cell-welcome',
      title: 'Explorer & transformer vos données (PySpark)',
      language: 'pyspark',
      code: `# Écrivez votre propre pipeline PySpark (Ctrl+Entrée pour exécuter)\ndf = spark.table("${firstTable}")\ndf.printSchema()\ndf.limit(20).show()`,
      executionCount: null,
    },
    {
      id: 'cell-sql',
      title: 'Requête ANSI Spark SQL libre',
      language: 'sql',
      code: `-- Requêtes supportées : SELECT, JOIN, WHERE, GROUP BY, HAVING, WINDOW OVER(), CTE, SHOW TABLES\nSHOW TABLES;`,
      executionCount: null,
    },
  ];
}

interface PySparkStudioProps {
  activeProject: MechaProject;
  onNotify: (msg: string) => void;
}

export const PySparkStudio: React.FC<PySparkStudioProps> = ({
  activeProject,
  onNotify,
}) => {
  const [subMode, setSubMode] = useState<'pipeline' | 'notebook' | 'datasets' | 'cluster'>('pipeline');
  const [pythonSparkStatus, setPythonSparkStatus] = useState<{
    configured: boolean; active: boolean; message: string; sparkVersion?: string; master?: string;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/v1/pyspark/health', { signal: controller.signal, cache: 'no-store' })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error(`HTTP ${response.status}`)))
      .then((status) => setPythonSparkStatus(status))
      .catch(() => setPythonSparkStatus({ configured: false, active: false, message: 'Statut API PySpark indisponible; aucun runtime Python n’est confirmé.' }));
    return () => controller.abort();
  }, []);

  const [datasets, setDatasets] = useState<SparkDataset[]>(() => {
    try {
      if (typeof window !== 'undefined') {
        const raw = window.localStorage.getItem(STORAGE_KEY_DS);
        if (raw) {
          const parsed = JSON.parse(raw) as SparkDataset[];
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      }
    } catch {
      // ignore
    }
    return [createEmptyDataset('ma_table')];
  });

  const [selectedDatasetId, setSelectedDatasetId] = useState<string | null>(datasets[0]?.id ?? null);

  const [pipeline, setPipeline] = useState<SparkPipeline>(() => {
    try {
      if (typeof window !== 'undefined') {
        const raw = window.localStorage.getItem(STORAGE_KEY_PIPE);
        if (raw) return JSON.parse(raw) as SparkPipeline;
      }
    } catch {
      // ignore
    }
    return createEmptyPipeline('Mon Pipeline PySpark');
  });

  const [cells, setCells] = useState<NotebookCell[]>(() => {
    try {
      if (typeof window !== 'undefined') {
        const raw = window.localStorage.getItem(STORAGE_KEY_NB);
        if (raw) {
          const parsed = JSON.parse(raw) as NotebookCell[];
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      }
    } catch {
      // ignore
    }
    return makeInitialCells('ma_table');
  });

  const [cluster, setCluster] = useState<SparkClusterParams>(DEFAULT_CLUSTER);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_DS, JSON.stringify(datasets.slice(0, 12)));
    } catch {
      // ignore quota
    }
  }, [datasets]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_PIPE, JSON.stringify(pipeline));
    } catch {
      // ignore
    }
  }, [pipeline]);

  useEffect(() => {
    try {
      const stripped = cells.map(({ lastResult: _r, ...rest }) => rest);
      window.localStorage.setItem(STORAGE_KEY_NB, JSON.stringify(stripped));
    } catch {
      // ignore
    }
  }, [cells]);

  const upsertDataset = (ds: SparkDataset) => {
    setDatasets((prev) => {
      const idx = prev.findIndex((x) => x.name.toLowerCase() === ds.name.toLowerCase());
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = ds;
        return next;
      }
      return [ds, ...prev];
    });
    setSelectedDatasetId(ds.id);
  };

  const handleImportKinematics = () => {
    const sweep = buildKinematicSweepDataset(activeProject, 24);
    const joints = buildProjectJointsDataset(activeProject);
    upsertDataset(joints);
    upsertDataset(sweep);
    onNotify(
      `Tables « ${sweep.name} » (${sweep.rows.length} r) et « ${joints.name} » (${joints.rows.length} r) capturées depuis « ${activeProject.name} ».`
    );
  };

  const handleImportSystemDesign = () => {
    let bp: SystemDesignBlueprint = PRESET_DATA_WAREHOUSE;
    try {
      const raw = window.localStorage.getItem('mecha_core_sd_blueprint_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as SystemDesignBlueprint;
        if (parsed && Array.isArray(parsed.nodes) && parsed.nodes.length > 0) bp = parsed;
      }
    } catch {
      // fallback
    }
    const traces = buildSystemDesignTracesDataset(bp, 60);
    upsertDataset(traces);
    onNotify(`Table « ${traces.name} » (${traces.rows.length} spans) capturée depuis « ${bp.name} ».`);
  };

  return (
    <div className="space-y-4">
      {/* SUB-HEADER BAR */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-500/25 bg-gradient-to-r from-[#071122] via-[#09172e] to-[#071122] p-3.5 shadow-[0_0_40px_-14px_rgba(0,245,212,0.3)]">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'pipeline' as const, label: 'Constructeur DAG Visuel', badge: `${pipeline.nodes.length}`, Icon: Workflow },
            { id: 'notebook' as const, label: 'Notebook PySpark & SQL', badge: `${cells.length}`, Icon: TerminalSquare },
            { id: 'datasets' as const, label: 'Mes Tables / Datasets', badge: `${datasets.length}`, Icon: Database },
            { id: 'cluster' as const, label: 'Spark UI & Cluster', badge: 'AQE', Icon: Cpu },
          ].map((tab) => {
            const active = subMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubMode(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                  active
                    ? 'bg-gradient-to-r from-[#00F5D4]/20 to-sky-400/20 text-white ring-1 ring-[#00F5D4]/60 shadow-[0_0_18px_-6px_rgba(0,245,212,0.5)]'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                <tab.Icon className={`h-3.5 w-3.5 ${active ? 'text-[#00F5D4]' : 'text-slate-400'}`} />
                <span>{tab.label}</span>
                <span className="rounded-md bg-slate-900/90 px-1.5 py-0.5 font-mono text-[9px] text-cyan-300">
                  {tab.badge}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleImportKinematics}
            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-500/35 bg-teal-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-teal-200 hover:bg-teal-500/20"
            title="Extraire la télémétrie en direct du schéma ISO 3952 actif"
          >
            <Cog className="h-3.5 w-3.5 text-[#00F5D4]" />
            + Télémétrie ISO
          </button>
          <button
            type="button"
            onClick={handleImportSystemDesign}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/35 bg-sky-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/20"
            title="Capturer les traces distribuées de votre schéma System Design"
          >
            <Network className="h-3.5 w-3.5 text-sky-400" />
            + Traces SD
          </button>
          <a
            href="https://spark.apache.org/docs/latest/api/python/"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900/80 px-2.5 py-1.5 font-mono text-[10px] text-slate-300 hover:border-cyan-400 hover:text-white"
          >
            <span>spark.apache.org</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      {/* Runtime disclosure: the visible notebook currently executes the typed browser engine. */}
      <div className={`flex flex-col gap-2 rounded-xl border px-3.5 py-2 font-mono text-[10px] ${pythonSparkStatus?.active ? 'border-emerald-500/40 bg-emerald-950/40' : 'border-amber-500/35 bg-amber-950/30'}`}>
        <div className="flex flex-wrap items-center gap-2">
          <FolderGit2 className={`h-3.5 w-3.5 ${pythonSparkStatus?.active ? 'text-emerald-300' : 'text-amber-300'}`} />
          <span className="font-semibold text-slate-100">Runtime réellement utilisé par ce notebook :</span>
          <span className="rounded bg-slate-900 px-1.5 py-0.5 text-cyan-200">simulateur TypeScript navigateur</span>
          <span className={`rounded px-1.5 py-0.5 ${pythonSparkStatus?.active ? 'bg-emerald-900/70 text-emerald-200' : 'bg-amber-900/70 text-amber-200'}`}>
            {pythonSparkStatus?.active ? `Apache PySpark actif${pythonSparkStatus.sparkVersion ? ` · ${pythonSparkStatus.sparkVersion}` : ''}` : 'Apache PySpark non connecté'}
          </span>
        </div>
        <p className="text-slate-300">
          {pythonSparkStatus?.message ?? 'Vérification du service Python…'} Les pipelines affichés ne sont pas exécutés sur ce cluster.
          {!pythonSparkStatus?.configured && ' Pour connecter un service compatible, définir PYSPARK_ENGINE_URL côté serveur; une session ne sera dite active que si son /health confirme sparkSessionActive=true.'}
        </p>
      </div>

      {/* ACTIVE SUB-STUDIO */}
      {subMode === 'pipeline' && (
        <PySparkPipelineCanvas
          pipeline={pipeline}
          datasets={datasets}
          cluster={cluster}
          activeProject={activeProject}
          onChangePipeline={setPipeline}
          onSaveOutputAsDataset={(name, rows, schema) => {
            const now = new Date().toISOString();
            const ds: SparkDataset = {
              id: `ds-out-${Date.now()}`,
              name: sanitizeTableName(name),
              description: `Résultat sauvegardé depuis le pipeline « ${pipeline.name} »`,
              sourceKind: 'custom',
              schema,
              rows,
              createdAt: now,
              updatedAt: now,
            };
            upsertDataset(ds);
            onNotify(`Résultat enregistré dans Spark Catalog : « ${ds.name} » (${rows.length} lignes).`);
          }}
          onNotify={onNotify}
        />
      )}

      {subMode === 'notebook' && (
        <PySparkNotebookIDE
          cells={cells}
          datasets={datasets}
          cluster={cluster}
          onChangeCells={setCells}
          onRegisterTempViews={(newDs) => {
            newDs.forEach(upsertDataset);
            onNotify(`${newDs.length} vue(s) temporaire(s) ajoutée(s) au Spark Catalog.`);
          }}
          onNotify={onNotify}
        />
      )}

      {subMode === 'datasets' && (
        <PySparkDatasetBuilder
          datasets={datasets}
          selectedDatasetId={selectedDatasetId}
          activeProjectName={activeProject.name}
          onSelectDataset={setSelectedDatasetId}
          onAddDataset={upsertDataset}
          onUpdateDataset={(id, updater) =>
            setDatasets((prev) => prev.map((d) => (d.id === id ? updater(d) : d)))
          }
          onDeleteDataset={(id) => {
            setDatasets((prev) => {
              const next = prev.filter((d) => d.id !== id);
              if (selectedDatasetId === id) setSelectedDatasetId(next[0]?.id ?? null);
              return next;
            });
          }}
          onImportKinematicsLive={handleImportKinematics}
          onImportSystemDesignLive={handleImportSystemDesign}
          onNotify={onNotify}
        />
      )}

      {subMode === 'cluster' && (
        <SparkClusterUIPanel
          cluster={cluster}
          pipeline={pipeline}
          onChangeCluster={setCluster}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
