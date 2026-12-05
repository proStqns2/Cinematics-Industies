import React, { useMemo, useRef, useState } from 'react';
import {
  Play,
  Plus,
  Trash2,
  Link2,
  Download,
  Copy,
  Check,
  Eraser,
  Code2,
  Table2,
  GitBranch,
  AlertCircle,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import type { MechaProject } from '../../types/mecha';
import type {
  PipelineNode,
  PipelineNodeCategory,
  PipelineNodeKind,
  SparkAggSpec,
  SparkClusterParams,
  SparkDataset,
  SparkPipeline,
} from '../../types/pyspark';
import {
  PIPELINE_NODE_CATALOG,
  executeVisualPipeline,
  getCatalogItem,
  type PipelineRunReport,
} from '../../engine/pysparkRuntime';
import { generatePipelinePySparkCode } from '../../engine/pysparkCodegen';

const CATEGORY_LABELS: Array<{ id: PipelineNodeCategory; label: string; color: string }> = [
  { id: 'source', label: 'Sources', color: 'text-cyan-300' },
  { id: 'transform', label: 'Transforms', color: 'text-indigo-300' },
  { id: 'aggregate', label: 'Agg / Window', color: 'text-amber-300' },
  { id: 'combine', label: 'Join / Union', color: 'text-pink-300' },
  { id: 'ml', label: 'MLlib IA', color: 'text-emerald-300' },
  { id: 'streaming', label: 'Streaming', color: 'text-sky-300' },
  { id: 'sink', label: 'Sinks', color: 'text-orange-300' },
];

const NODE_W = 192;
const NODE_H = 68;

interface PySparkPipelineCanvasProps {
  pipeline: SparkPipeline;
  datasets: SparkDataset[];
  cluster: SparkClusterParams;
  activeProject: MechaProject;
  onChangePipeline: (next: SparkPipeline) => void;
  onSaveOutputAsDataset: (name: string, dsRows: Record<string, string | number | boolean | null>[], schema: SparkDataset['schema']) => void;
  onNotify: (msg: string) => void;
}

export const PySparkPipelineCanvas: React.FC<PySparkPipelineCanvasProps> = ({
  pipeline,
  datasets,
  cluster,
  activeProject,
  onChangePipeline,
  onSaveOutputAsDataset,
  onNotify,
}) => {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(pipeline.nodes[0]?.id ?? null);
  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const [paletteCat, setPaletteCat] = useState<PipelineNodeCategory | 'all'>('all');
  const [bottomTab, setBottomTab] = useState<'preview' | 'code' | 'catalyst' | 'ml'>('preview');
  const [copiedCode, setCopiedCode] = useState(false);
  const [runReport, setRunReport] = useState<PipelineRunReport | null>(null);

  const canvasRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ nodeId: string; startX: number; startY: number; origX: number; origY: number } | null>(null);

  const selectedNode = pipeline.nodes.find((n) => n.id === selectedNodeId) ?? null;
  const generatedCode = useMemo(
    () => generatePipelinePySparkCode(pipeline, cluster, datasets),
    [pipeline, cluster, datasets]
  );

  // Determine available upstream columns for the selected node
  const upstreamCols = useMemo(() => {
    if (!selectedNode || !runReport) return [];
    const incoming = pipeline.edges.filter((e) => e.to === selectedNode.id);
    const cols = new Set<string>();
    for (const e of incoming) {
      const r = runReport.nodeResults[e.from];
      r?.outputTable?.schema.forEach((f) => cols.add(f.name));
    }
    if (cols.size === 0) {
      runReport.nodeResults[selectedNode.id]?.outputTable?.schema.forEach((f) => cols.add(f.name));
    }
    return [...cols];
  }, [selectedNode, pipeline.edges, runReport]);

  const handleRunPipeline = (targetPipe = pipeline) => {
    if (targetPipe.nodes.length === 0) {
      onNotify('Ajoutez au moins un nœud Source sur le canvas pour exécuter le pipeline.');
      return;
    }
    const report = executeVisualPipeline(targetPipe, datasets, activeProject);
    setRunReport(report);
    if (!report.ok) {
      onNotify(report.error || 'Exécution terminée avec erreur(s) sur un ou plusieurs nœuds.');
    } else {
      onNotify(`Pipeline exécuté (${report.executionOrder.length} nœuds en ${report.totalDurationMs} ms).`);
    }
  };

  const addNode = (kind: PipelineNodeKind) => {
    const meta = getCatalogItem(kind);
    const colIdx = pipeline.nodes.length % 4;
    const rowIdx = Math.floor(pipeline.nodes.length / 4);
    const newNode: PipelineNode = {
      id: `n_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      kind,
      label: `${meta.shortLabel} ${pipeline.nodes.length + 1}`,
      x: 36 + colIdx * 235,
      y: 44 + rowIdx * 116,
      config: {
        ...JSON.parse(JSON.stringify(meta.defaultConfig)),
        ...(kind === 'source_table' && datasets[0] ? { datasetName: datasets[0].name } : {}),
      },
    };
    const nextEdges = [...pipeline.edges];
    // Convenient auto-wire if a compatible upstream node is currently selected
    if (selectedNode && meta.inputs > 0) {
      const selMeta = getCatalogItem(selectedNode.kind);
      if (selMeta.outputs > 0) {
        nextEdges.push({
          id: `e_${Date.now().toString(36)}`,
          from: selectedNode.id,
          to: newNode.id,
        });
        newNode.x = Math.min(980, selectedNode.x + 240);
        newNode.y = selectedNode.y;
      }
    }
    const next: SparkPipeline = {
      ...pipeline,
      nodes: [...pipeline.nodes, newNode],
      edges: nextEdges,
      updatedAt: new Date().toISOString(),
    };
    onChangePipeline(next);
    setSelectedNodeId(newNode.id);
  };

  const updateNode = (id: string, updater: (n: PipelineNode) => PipelineNode) => {
    onChangePipeline({
      ...pipeline,
      nodes: pipeline.nodes.map((n) => (n.id === id ? updater(n) : n)),
      updatedAt: new Date().toISOString(),
    });
  };

  const deleteNode = (id: string) => {
    onChangePipeline({
      ...pipeline,
      nodes: pipeline.nodes.filter((n) => n.id !== id),
      edges: pipeline.edges.filter((e) => e.from !== id && e.to !== id),
      updatedAt: new Date().toISOString(),
    });
    if (selectedNodeId === id) setSelectedNodeId(null);
    if (connectFromId === id) setConnectFromId(null);
  };

  const toggleConnect = (targetId: string) => {
    if (!connectFromId) {
      setConnectFromId(targetId);
      return;
    }
    if (connectFromId === targetId) {
      setConnectFromId(null);
      return;
    }
    const exists = pipeline.edges.some((e) => e.from === connectFromId && e.to === targetId);
    if (!exists) {
      const targetMeta = getCatalogItem(pipeline.nodes.find((n) => n.id === targetId)?.kind ?? 'filter');
      const incomingCount = pipeline.edges.filter((e) => e.to === targetId).length;
      if (targetMeta.inputs === 0) {
        onNotify('Une source ne peut pas recevoir de lien en entrée.');
        setConnectFromId(null);
        return;
      }
      const trimmedEdges =
        targetMeta.inputs === 1 && incomingCount >= 1
          ? pipeline.edges.filter((e) => e.to !== targetId)
          : pipeline.edges;
      onChangePipeline({
        ...pipeline,
        edges: [
          ...trimmedEdges,
          { id: `e_${Date.now().toString(36)}`, from: connectFromId, to: targetId },
        ],
        updatedAt: new Date().toISOString(),
      });
    }
    setConnectFromId(null);
  };

  const onNodePointerDown = (e: React.PointerEvent, node: PipelineNode) => {
    if ((e.target as HTMLElement).closest('button')) return;
    setSelectedNodeId(node.id);
    if (connectFromId && connectFromId !== node.id) {
      toggleConnect(node.id);
      return;
    }
    dragRef.current = {
      nodeId: node.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: node.x,
      origY: node.y,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onNodePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const { nodeId, startX, startY, origX, origY } = dragRef.current;
    const nx = Math.max(12, Math.round((origX + (e.clientX - startX)) / 8) * 8);
    const ny = Math.max(12, Math.round((origY + (e.clientY - startY)) / 8) * 8);
    onChangePipeline({
      ...pipeline,
      nodes: pipeline.nodes.map((n) => (n.id === nodeId ? { ...n, x: nx, y: ny } : n)),
    });
  };

  const onNodePointerUp = () => {
    dragRef.current = null;
  };

  const loadOptionalStarter = (kind: 'medallion_kin' | 'ml_cluster' | 'blank') => {
    if (kind === 'blank') {
      onChangePipeline({
        ...pipeline,
        nodes: [],
        edges: [],
        updatedAt: new Date().toISOString(),
      });
      setSelectedNodeId(null);
      setRunReport(null);
      return;
    }
    if (kind === 'medallion_kin') {
      const pipe: SparkPipeline = {
        ...pipeline,
        name: 'ETL Cinématique Live (Bronze→Gold)',
        description: 'Capture votre mécanisme ISO 3952, calcule la puissance P=|C·ω|, agrège par liaison et écrit en Parquet.',
        nodes: [
          { id: 's1', kind: 'source_kinematics', label: 'Mécanisme ISO Live', x: 28, y: 80, config: {} },
          { id: 't1', kind: 'with_column', label: 'Puissance (W)', x: 260, y: 80, config: { newColumn: 'power_w', expression: 'round(abs(torque_nm * omega_rad_s) + abs(reaction_force_n * vel_mm_s / 1000), 3)' } },
          { id: 'a1', kind: 'group_by', label: 'KPIs par Liaison', x: 492, y: 80, config: { groupByCols: ['joint_id', 'joint_type'], aggregations: [{ id: 'g1', column: '*', func: 'count', alias: 'samples' }, { id: 'g2', column: 'vel_mm_s', func: 'max', alias: 'peak_vel' }, { id: 'g3', column: 'power_w', func: 'avg', alias: 'avg_power_w' }, { id: 'g4', column: 'temp_c', func: 'max', alias: 'max_temp_c' }] } },
          { id: 'o1', kind: 'sink_parquet', label: 'Gold Parquet (Zstd)', x: 724, y: 80, config: { sinkPath: './spark_warehouse/gold_kpis', sinkMode: 'overwrite', compression: 'zstd' } },
        ],
        edges: [
          { id: 'e1', from: 's1', to: 't1' },
          { id: 'e2', from: 't1', to: 'a1' },
          { id: 'e3', from: 'a1', to: 'o1' },
        ],
        updatedAt: new Date().toISOString(),
      };
      onChangePipeline(pipe);
      setSelectedNodeId('a1');
      handleRunPipeline(pipe);
      return;
    }
    const dsName = datasets[0]?.name ?? '';
    const pipe: SparkPipeline = {
      ...pipeline,
      name: 'MLlib K-Means + Anomalies',
      description: 'Clustering K-Means & détection Z-Score sur votre mécanisme ou table.',
      nodes: [
        { id: 'ms1', kind: dsName ? 'source_table' : 'source_kinematics', label: dsName || 'ISO Live', x: 28, y: 84, config: { datasetName: dsName } },
        { id: 'mk1', kind: 'ml_kmeans', label: 'K-Means (k=3)', x: 270, y: 84, config: { featureCols: [], kClusters: 3, outputPredCol: 'regime_id', standardize: true } },
        { id: 'ma1', kind: 'ml_anomaly', label: 'Anomalies Z-Score', x: 512, y: 84, config: { featureCols: [], zThreshold: 2.0 } },
        { id: 'mo1', kind: 'sink_delta', label: 'Delta Lake Scored', x: 754, y: 84, config: { sinkPath: './spark_warehouse/delta_scored', sinkMode: 'overwrite', compression: 'zstd' } },
      ],
      edges: [
        { id: 'me1', from: 'ms1', to: 'mk1' },
        { id: 'me2', from: 'mk1', to: 'ma1' },
        { id: 'me3', from: 'ma1', to: 'mo1' },
      ],
      updatedAt: new Date().toISOString(),
    };
    onChangePipeline(pipe);
    setSelectedNodeId('ma1');
    handleRunPipeline(pipe);
  };

  const activeResult = selectedNode && runReport ? runReport.nodeResults[selectedNode.id] : undefined;

  const filteredPalette =
    paletteCat === 'all'
      ? PIPELINE_NODE_CATALOG
      : PIPELINE_NODE_CATALOG.filter((c) => c.category === paletteCat);

  const downloadPyScript = () => {
    const blob = new Blob([generatedCode], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${pipeline.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'pipeline'}_pyspark.py`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3">
      {/* TOP ACTION BAR */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-[#080d1a] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={pipeline.name}
            onChange={(e) => onChangePipeline({ ...pipeline, name: e.target.value })}
            className="rounded-xl border border-slate-700/80 bg-slate-950 px-3 py-1.5 text-xs font-bold text-white focus:border-cyan-400 focus:outline-none"
          />
          <span className="font-mono text-[10px] text-slate-400">
            {pipeline.nodes.length} nœud(s) · {pipeline.edges.length} lien(s)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            defaultValue=""
            onChange={(e) => {
              if (!e.target.value) return;
              loadOptionalStarter(e.target.value as 'medallion_kin' | 'ml_cluster' | 'blank');
              e.target.value = '';
            }}
            className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-300"
          >
            <option value="">Exemples optionnels…</option>
            <option value="blank">Canvas vierge (vider)</option>
            <option value="medallion_kin">Exemple : ETL Cinématique Live</option>
            <option value="ml_cluster">Exemple : MLlib K-Means + Anomalies</option>
          </select>

          <button
            type="button"
            onClick={() => loadOptionalStarter('blank')}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:border-rose-400/50 hover:text-rose-200"
            title="Vider le canvas pour repartir de zéro"
          >
            <Eraser className="h-3.5 w-3.5" /> Vierge
          </button>

          <button
            type="button"
            onClick={downloadPyScript}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-sky-200 hover:border-sky-400/60"
          >
            <Download className="h-3.5 w-3.5" /> .py
          </button>

          <button
            type="button"
            onClick={() => handleRunPipeline()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00F5D4] to-sky-400 px-4 py-1.5 text-xs font-bold text-slate-950 shadow-[0_0_20px_-4px_rgba(0,245,212,0.55)] hover:brightness-110"
          >
            <Play className="h-3.5 w-3.5 fill-current" /> Exécuter DAG
          </button>
        </div>
      </div>

      {/* MAIN 3-COLUMN BUILDER: PALETTE | CANVAS | INSPECTOR */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
        {/* LEFT: OPERATOR PALETTE */}
        <div className="space-y-2 rounded-2xl border border-slate-800 bg-[#080d1a] p-3 xl:col-span-3">
          <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-cyan-300">
            Palette PySpark (27 opérateurs)
          </div>
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setPaletteCat('all')}
              className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold ${
                paletteCat === 'all' ? 'bg-cyan-400 text-slate-950' : 'bg-slate-900 text-slate-400'
              }`}
            >
              Tous
            </button>
            {CATEGORY_LABELS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setPaletteCat(cat.id)}
                className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold ${
                  paletteCat === cat.id ? 'bg-slate-700 text-white' : 'bg-slate-900 text-slate-400 hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
          <div className="max-h-[340px] space-y-1 overflow-y-auto pr-0.5">
            {filteredPalette.map((item) => (
              <button
                key={item.kind}
                type="button"
                onClick={() => addNode(item.kind)}
                className="group flex w-full items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-950/70 px-2.5 py-2 text-left transition hover:border-cyan-400/50 hover:bg-slate-900"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                    <span className="truncate">{item.label}</span>
                  </div>
                  <div className="truncate font-mono text-[9px] text-slate-400">{item.pysparkApi}</div>
                </div>
                <Plus className="h-3.5 w-3.5 shrink-0 text-slate-500 group-hover:text-[#00F5D4]" />
              </button>
            ))}
          </div>
        </div>

        {/* CENTER: INTERACTIVE DAG CANVAS */}
        <div
          ref={canvasRef}
          className="relative h-[420px] overflow-auto rounded-2xl border border-slate-800 bg-[#050912] xl:col-span-6"
          style={{
            backgroundImage:
              'radial-gradient(rgba(56,189,248,0.16) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        >
          {connectFromId && (
            <div className="sticky left-3 top-3 z-30 inline-flex items-center gap-2 rounded-full border border-cyan-400 bg-cyan-950/90 px-3 py-1 text-[11px] font-semibold text-cyan-200 shadow-lg">
              <Link2 className="h-3.5 w-3.5" />
              Cliquez un nœud cible pour connecter (ou Échap / recliquer pour annuler)
              <button type="button" onClick={() => setConnectFromId(null)} className="ml-1 text-white underline">
                Annuler
              </button>
            </div>
          )}

          {pipeline.nodes.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center">
              <div className="rounded-2xl border border-dashed border-cyan-500/40 bg-slate-950/80 px-6 py-7 max-w-md space-y-2.5">
                <Sparkles className="mx-auto h-7 w-7 text-[#00F5D4]" />
                <div className="font-display text-sm font-bold text-white">
                  Canvas PySpark vierge — Créez votre pipeline
                </div>
                <p className="text-xs leading-relaxed text-slate-400">
                  Cliquez un opérateur <strong className="text-cyan-300">Source</strong> à gauche (Table, CSV, JSON, Kafka ou Mécanisme ISO Live), puis ajoutez vos transformations, fenêtres, MLlib &amp; sorties Parquet/Delta. Le code Python officiel est généré en direct.
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => addNode('source_table')}
                    className="rounded-xl bg-[#00F5D4] px-3 py-1.5 text-[11px] font-bold text-slate-950"
                  >
                    + Ajouter Table Source
                  </button>
                  <button
                    type="button"
                    onClick={() => addNode('source_kinematics')}
                    className="rounded-xl border border-teal-400/50 bg-teal-500/15 px-3 py-1.5 text-[11px] font-semibold text-teal-200"
                  >
                    + Source Mécanisme ISO Live
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="relative h-[680px] w-[1240px]">
              {/* SVG Edges */}
              <svg className="pointer-events-none absolute inset-0 h-full w-full">
                <defs>
                  <marker id="pyspark-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#38BDF8" />
                  </marker>
                </defs>
                {pipeline.edges.map((edge) => {
                  const a = pipeline.nodes.find((n) => n.id === edge.from);
                  const b = pipeline.nodes.find((n) => n.id === edge.to);
                  if (!a || !b) return null;
                  const x1 = a.x + NODE_W;
                  const y1 = a.y + NODE_H / 2;
                  const x2 = b.x;
                  const y2 = b.y + NODE_H / 2;
                  const dx = Math.max(40, Math.abs(x2 - x1) * 0.48);
                  const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
                  return (
                    <g key={edge.id} className="pointer-events-auto cursor-pointer" onClick={() => onChangePipeline({ ...pipeline, edges: pipeline.edges.filter((e) => e.id !== edge.id) })}>
                      <path d={d} stroke="transparent" strokeWidth={12} fill="none" />
                      <path
                        d={d}
                        stroke="#38BDF8"
                        strokeOpacity={0.75}
                        strokeWidth={2.2}
                        fill="none"
                        markerEnd="url(#pyspark-arrow)"
                      />
                    </g>
                  );
                })}
              </svg>

              {/* Draggable Nodes */}
              {pipeline.nodes.map((node) => {
                const meta = getCatalogItem(node.kind);
                const isSel = selectedNodeId === node.id;
                const isConn = connectFromId === node.id;
                const res = runReport?.nodeResults[node.id];
                return (
                  <div
                    key={node.id}
                    onPointerDown={(e) => onNodePointerDown(e, node)}
                    onPointerMove={onNodePointerMove}
                    onPointerUp={onNodePointerUp}
                    style={{ left: node.x, top: node.y, width: NODE_W, height: NODE_H }}
                    className={`absolute flex cursor-grab select-none flex-col justify-between rounded-xl border bg-[#0b1222]/95 p-2.5 shadow-xl transition active:cursor-grabbing ${
                      isConn
                        ? 'border-amber-400 ring-2 ring-amber-400/50'
                        : isSel
                          ? 'border-[#00F5D4] ring-2 ring-[#00F5D4]/30'
                          : 'border-slate-700/90 hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: meta.color }} />
                        <span className="truncate text-[11px] font-bold text-white">{node.label}</span>
                      </div>
                      <div className="flex items-center gap-0.5">
                        {meta.outputs > 0 && (
                          <button
                            type="button"
                            onClick={() => toggleConnect(node.id)}
                            className="rounded p-0.5 text-slate-400 hover:bg-cyan-500/20 hover:text-cyan-300"
                            title="Connecter vers un autre nœud"
                          >
                            <Link2 className="h-3 w-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => deleteNode(node.id)}
                          className="rounded p-0.5 text-slate-500 hover:bg-rose-500/20 hover:text-rose-300"
                          title="Supprimer nœud"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between font-mono text-[9px]">
                      <span className="truncate text-slate-400">{meta.shortLabel}</span>
                      {res ? (
                        res.ok ? (
                          <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/20 px-1.5 py-0.5 text-emerald-300">
                            <CheckCircle2 className="h-2.5 w-2.5" />
                            {res.outputTable?.totalRows ?? 0} r
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 rounded bg-rose-500/20 px-1.5 py-0.5 text-rose-300">
                            <AlertCircle className="h-2.5 w-2.5" /> err
                          </span>
                        )
                      ) : (
                        <span className="text-slate-600">prêt</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT: SELECTED NODE INSPECTOR */}
        <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#080d1a] p-3 xl:col-span-3">
          <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
            Inspecteur de nœud
          </div>
          {!selectedNode ? (
            <div className="rounded-xl border border-dashed border-slate-800 p-4 text-xs text-slate-500">
              Sélectionnez un nœud du canvas pour configurer son expression PySpark.
            </div>
          ) : (
            <div className="max-h-[360px] space-y-2.5 overflow-y-auto pr-0.5 text-xs">
              <div>
                <label className="text-[10px] text-slate-400">Nom du nœud</label>
                <input
                  type="text"
                  value={selectedNode.label}
                  onChange={(e) => updateNode(selectedNode.id, (n) => ({ ...n, label: e.target.value }))}
                  className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                />
                <div className="mt-1 font-mono text-[9px] text-cyan-400">
                  {getCatalogItem(selectedNode.kind).pysparkApi}
                </div>
              </div>

              {(selectedNode.kind === 'source_table' ||
                selectedNode.kind === 'source_csv' ||
                selectedNode.kind === 'source_json' ||
                selectedNode.kind === 'source_kafka') && (
                <div className="space-y-2">
                  <label className="block text-[10px] text-slate-400">
                    Dataset local pour prévisualisation
                    <select
                      value={selectedNode.config.datasetName ?? ''}
                      onChange={(e) =>
                        updateNode(selectedNode.id, (n) => ({
                          ...n,
                          config: { ...n.config, datasetName: e.target.value },
                        }))
                      }
                      className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-[11px] text-white"
                    >
                      {datasets.map((d) => (
                        <option key={d.id} value={d.name}>
                          {d.name} ({d.rows.length} r)
                        </option>
                      ))}
                    </select>
                  </label>
                  {(selectedNode.kind === 'source_csv' || selectedNode.kind === 'source_json') && (
                    <label className="block text-[10px] text-slate-400">
                      Chemin fichier (code généré)
                      <input
                        type="text"
                        value={selectedNode.config.path ?? ''}
                        onChange={(e) =>
                          updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, path: e.target.value } }))
                        }
                        className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                      />
                    </label>
                  )}
                  {selectedNode.kind === 'source_kafka' && (
                    <label className="block text-[10px] text-slate-400">
                      Topic Kafka
                      <input
                        type="text"
                        value={selectedNode.config.kafkaTopic ?? ''}
                        onChange={(e) =>
                          updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, kafkaTopic: e.target.value } }))
                        }
                        className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                      />
                    </label>
                  )}
                </div>
              )}

              {selectedNode.kind === 'filter' && (
                <label className="block text-[10px] text-slate-400">
                  Condition SQL / PySpark
                  <textarea
                    rows={3}
                    value={selectedNode.config.condition ?? ''}
                    onChange={(e) =>
                      updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, condition: e.target.value } }))
                    }
                    placeholder="vel_mm_s > 25 AND temp_c < 80"
                    className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-950 p-2 font-mono text-[11px] text-emerald-200"
                  />
                </label>
              )}

              {selectedNode.kind === 'with_column' && (
                <div className="space-y-2">
                  <label className="block text-[10px] text-slate-400">
                    Nouvelle colonne
                    <input
                      type="text"
                      value={selectedNode.config.newColumn ?? ''}
                      onChange={(e) =>
                        updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, newColumn: e.target.value } }))
                      }
                      className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                    />
                  </label>
                  <label className="block text-[10px] text-slate-400">
                    Expression (F.expr)
                    <textarea
                      rows={3}
                      value={selectedNode.config.expression ?? ''}
                      onChange={(e) =>
                        updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, expression: e.target.value } }))
                      }
                      placeholder="round(abs(torque_nm * omega_rad_s), 3)"
                      className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-950 p-2 font-mono text-[11px] text-sky-200"
                    />
                  </label>
                </div>
              )}

              {selectedNode.kind === 'select' && (
                <label className="block text-[10px] text-slate-400">
                  Colonnes (séparées par virgule)
                  <input
                    type="text"
                    value={(selectedNode.config.columns ?? []).join(', ')}
                    onChange={(e) =>
                      updateNode(selectedNode.id, (n) => ({
                        ...n,
                        config: {
                          ...n.config,
                          columns: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                        },
                      }))
                    }
                    placeholder="id, label, value"
                    className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                  />
                </label>
              )}

              {selectedNode.kind === 'rename' && (
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    placeholder="ancien_nom"
                    value={selectedNode.config.renameFrom ?? ''}
                    onChange={(e) =>
                      updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, renameFrom: e.target.value } }))
                    }
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                  />
                  <input
                    type="text"
                    placeholder="nouveau_nom"
                    value={selectedNode.config.renameTo ?? ''}
                    onChange={(e) =>
                      updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, renameTo: e.target.value } }))
                    }
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                  />
                </div>
              )}

              {selectedNode.kind === 'sort' && (
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    placeholder="colonne"
                    value={selectedNode.config.orderBy ?? ''}
                    onChange={(e) =>
                      updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, orderBy: e.target.value } }))
                    }
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                  />
                  <select
                    value={selectedNode.config.orderDir ?? 'desc'}
                    onChange={(e) =>
                      updateNode(selectedNode.id, (n) => ({
                        ...n,
                        config: { ...n.config, orderDir: e.target.value as 'asc' | 'desc' },
                      }))
                    }
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                  >
                    <option value="desc">DESC</option>
                    <option value="asc">ASC</option>
                  </select>
                </div>
              )}

              {selectedNode.kind === 'limit' && (
                <label className="block text-[10px] text-slate-400">
                  Max lignes
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={selectedNode.config.limitCount ?? 50}
                    onChange={(e) =>
                      updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, limitCount: Number(e.target.value) } }))
                    }
                    className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                  />
                </label>
              )}

              {selectedNode.kind === 'group_by' && (
                <div className="space-y-2">
                  <label className="block text-[10px] text-slate-400">
                    Clés GroupBy (virgules)
                    <input
                      type="text"
                      value={(selectedNode.config.groupByCols ?? []).join(', ')}
                      onChange={(e) =>
                        updateNode(selectedNode.id, (n) => ({
                          ...n,
                          config: {
                            ...n.config,
                            groupByCols: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                          },
                        }))
                      }
                      className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                    />
                  </label>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>Agrégations</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateNode(selectedNode.id, (n) => ({
                            ...n,
                            config: {
                              ...n.config,
                              aggregations: [
                                ...(n.config.aggregations ?? []),
                                { id: `ag_${Date.now()}`, column: upstreamCols[0] ?? '*', func: 'avg', alias: `avg_${(n.config.aggregations?.length ?? 0) + 1}` },
                              ],
                            },
                          }))
                        }
                        className="text-cyan-300 hover:underline"
                      >
                        + Agg
                      </button>
                    </div>
                    {(selectedNode.config.aggregations ?? []).map((agg, ai) => (
                      <div key={agg.id} className="grid grid-cols-12 gap-1">
                        <select
                          value={agg.func}
                          onChange={(e) => {
                            const fn = e.target.value as SparkAggSpec['func'];
                            updateNode(selectedNode.id, (n) => ({
                              ...n,
                              config: {
                                ...n.config,
                                aggregations: (n.config.aggregations ?? []).map((a, idx) => (idx === ai ? { ...a, func: fn } : a)),
                              },
                            }));
                          }}
                          className="col-span-4 rounded border border-slate-700 bg-slate-950 px-1 py-0.5 font-mono text-[10px] text-amber-300"
                        >
                          {['count', 'sum', 'avg', 'min', 'max', 'stddev', 'countDistinct', 'p95'].map((f) => (
                            <option key={f} value={f}>{f}</option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={agg.column}
                          onChange={(e) =>
                            updateNode(selectedNode.id, (n) => ({
                              ...n,
                              config: {
                                ...n.config,
                                aggregations: (n.config.aggregations ?? []).map((a, idx) => (idx === ai ? { ...a, column: e.target.value } : a)),
                              },
                            }))
                          }
                          placeholder="col"
                          className="col-span-4 rounded border border-slate-700 bg-slate-950 px-1 py-0.5 font-mono text-[10px] text-white"
                        />
                        <input
                          type="text"
                          value={agg.alias}
                          onChange={(e) =>
                            updateNode(selectedNode.id, (n) => ({
                              ...n,
                              config: {
                                ...n.config,
                                aggregations: (n.config.aggregations ?? []).map((a, idx) => (idx === ai ? { ...a, alias: e.target.value } : a)),
                              },
                            }))
                          }
                          placeholder="alias"
                          className="col-span-3 rounded border border-slate-700 bg-slate-950 px-1 py-0.5 font-mono text-[10px] text-emerald-300"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateNode(selectedNode.id, (n) => ({
                              ...n,
                              config: {
                                ...n.config,
                                aggregations: (n.config.aggregations ?? []).filter((_, idx) => idx !== ai),
                              },
                            }))
                          }
                          className="col-span-1 text-slate-500 hover:text-rose-400"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedNode.kind === 'join' && (
                <div className="space-y-1.5">
                  <select
                    value={selectedNode.config.joinType ?? 'inner'}
                    onChange={(e) =>
                      updateNode(selectedNode.id, (n) => ({
                        ...n,
                        config: { ...n.config, joinType: e.target.value as 'inner' | 'left' | 'right' | 'full' | 'left_semi' | 'left_anti' },
                      }))
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-pink-300"
                  >
                    {['inner', 'left', 'right', 'full', 'left_semi', 'left_anti'].map((t) => (
                      <option key={t} value={t}>{t.toUpperCase()} JOIN</option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      placeholder="clé gauche"
                      value={selectedNode.config.joinLeftKey ?? ''}
                      onChange={(e) =>
                        updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, joinLeftKey: e.target.value } }))
                      }
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                    />
                    <input
                      type="text"
                      placeholder="clé droite"
                      value={selectedNode.config.joinRightKey ?? ''}
                      onChange={(e) =>
                        updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, joinRightKey: e.target.value } }))
                      }
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                    />
                  </div>
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedNode.config.broadcastRight)}
                      onChange={(e) =>
                        updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, broadcastRight: e.target.checked } }))
                      }
                    />
                    Activer F.broadcast(right)
                  </label>
                </div>
              )}

              {(selectedNode.kind === 'ml_kmeans' || selectedNode.kind === 'ml_regression' || selectedNode.kind === 'ml_anomaly') && (
                <div className="space-y-2">
                  <label className="block text-[10px] text-slate-400">
                    Colonnes features (vide = auto numérique)
                    <input
                      type="text"
                      value={(selectedNode.config.featureCols ?? []).join(', ')}
                      onChange={(e) =>
                        updateNode(selectedNode.id, (n) => ({
                          ...n,
                          config: { ...n.config, featureCols: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) },
                        }))
                      }
                      placeholder="vel_mm_s, temp_c"
                      className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                    />
                  </label>
                  {selectedNode.kind === 'ml_kmeans' && (
                    <label className="block text-[10px] text-slate-400">
                      Nombre de clusters k ({selectedNode.config.kClusters ?? 3})
                      <input
                        type="range"
                        min={2}
                        max={8}
                        value={selectedNode.config.kClusters ?? 3}
                        onChange={(e) =>
                          updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, kClusters: Number(e.target.value) } }))
                        }
                        className="w-full accent-emerald-400"
                      />
                    </label>
                  )}
                  {selectedNode.kind === 'ml_regression' && (
                    <label className="block text-[10px] text-slate-400">
                      Colonne cible (label)
                      <input
                        type="text"
                        value={selectedNode.config.labelCol ?? ''}
                        onChange={(e) =>
                          updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, labelCol: e.target.value } }))
                        }
                        placeholder="torque_nm"
                        className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                      />
                    </label>
                  )}
                  {selectedNode.kind === 'ml_anomaly' && (
                    <label className="block text-[10px] text-slate-400">
                      Seuil Z-Score ({selectedNode.config.zThreshold ?? 2.0}σ)
                      <input
                        type="range"
                        min={1}
                        max={4}
                        step={0.1}
                        value={selectedNode.config.zThreshold ?? 2.0}
                        onChange={(e) =>
                          updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, zThreshold: Number(e.target.value) } }))
                        }
                        className="w-full accent-teal-400"
                      />
                    </label>
                  )}
                </div>
              )}

              {(selectedNode.kind === 'sink_parquet' || selectedNode.kind === 'sink_delta' || selectedNode.kind === 'sink_dwh') && (
                <div className="space-y-1.5">
                  <input
                    type="text"
                    value={selectedNode.config.sinkPath ?? ''}
                    onChange={(e) =>
                      updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, sinkPath: e.target.value } }))
                    }
                    placeholder="./spark_warehouse/output"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={selectedNode.config.sinkMode ?? 'overwrite'}
                      onChange={(e) =>
                        updateNode(selectedNode.id, (n) => ({
                          ...n,
                          config: { ...n.config, sinkMode: e.target.value as 'overwrite' | 'append' },
                        }))
                      }
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[10px] text-white"
                    >
                      <option value="overwrite">overwrite</option>
                      <option value="append">append</option>
                    </select>
                    <select
                      value={selectedNode.config.compression ?? 'zstd'}
                      onChange={(e) =>
                        updateNode(selectedNode.id, (n) => ({
                          ...n,
                          config: { ...n.config, compression: e.target.value as 'zstd' | 'snappy' | 'gzip' | 'none' },
                        }))
                      }
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[10px] text-orange-300"
                    >
                      <option value="zstd">zstd</option>
                      <option value="snappy">snappy</option>
                      <option value="gzip">gzip</option>
                      <option value="none">none</option>
                    </select>
                  </div>
                </div>
              )}

              {upstreamCols.length > 0 && (
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
                  <div className="mb-1 text-[9px] font-bold uppercase text-slate-500">Colonnes en entrée</div>
                  <div className="flex flex-wrap gap-1">
                    {upstreamCols.map((c) => (
                      <span key={c} className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] text-cyan-200">
                        {c}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM DRAWER: LIVE PREVIEW / PYTHON CODE / CATALYST PLAN / ML METRICS */}
      <div className="rounded-2xl border border-slate-800 bg-[#080d1a] p-3.5">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
          <div className="flex items-center gap-1.5">
            {[
              { id: 'preview' as const, label: 'Aperçu DataFrame', Icon: Table2 },
              { id: 'code' as const, label: 'Code PySpark (.py)', Icon: Code2 },
              { id: 'catalyst' as const, label: 'Plan Catalyst', Icon: GitBranch },
              ...(activeResult?.mlMetrics ? [{ id: 'ml' as const, label: 'Métriques MLlib', Icon: Sparkles }] : []),
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setBottomTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                  bottomTab === t.id
                    ? 'bg-cyan-400/15 text-[#00F5D4] ring-1 ring-[#00F5D4]/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <t.Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            ))}
          </div>

          {bottomTab === 'preview' && activeResult?.ok && activeResult.outputTable && (
            <button
              type="button"
              onClick={() =>
                onSaveOutputAsDataset(
                  `${selectedNode?.label ?? 'result'}_out`,
                  activeResult.outputTable!.rows,
                  activeResult.outputTable!.schema
                )
              }
              className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
            >
              Enregistrer comme table Spark
            </button>
          )}

          {bottomTab === 'code' && (
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(generatedCode);
                setCopiedCode(true);
                setTimeout(() => setCopiedCode(false), 1500);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-[10px] text-slate-200 hover:border-cyan-400"
            >
              {copiedCode ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              {copiedCode ? 'Copié' : 'Copier Python'}
            </button>
          )}
        </div>

        {bottomTab === 'code' && (
          <pre className="max-h-[260px] overflow-auto rounded-xl bg-black/70 p-3 font-mono text-[11px] leading-relaxed text-sky-200">
            {generatedCode}
          </pre>
        )}

        {bottomTab === 'catalyst' && (
          activeResult?.catalystPlan ? (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              <div className="rounded-xl border border-slate-800 bg-black/60 p-3">
                <div className="mb-1.5 font-mono text-[10px] font-bold text-amber-300">
                  Optimized Logical Plan
                </div>
                <pre className="overflow-x-auto font-mono text-[10px] text-slate-200">
                  {activeResult.catalystPlan.optimizedLogical.join('\n')}
                </pre>
                <div className="mt-2 flex flex-wrap gap-1">
                  {activeResult.catalystPlan.optimizationsApplied.map((o) => (
                    <span key={o} className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] text-emerald-300">
                      ✓ {o}
                    </span>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-black/60 p-3">
                <div className="mb-1.5 font-mono text-[10px] font-bold text-cyan-300">
                  Physical Plan (AdaptiveSparkPlan)
                </div>
                <pre className="overflow-x-auto font-mono text-[10px] text-cyan-100">
                  {activeResult.catalystPlan.physicalPlan.join('\n')}
                </pre>
              </div>
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-slate-500">
              Cliquez sur « Exécuter DAG » puis sélectionnez un nœud pour inspecter son plan Catalyst.
            </div>
          )
        )}

        {bottomTab === 'ml' && activeResult?.mlMetrics && (
          <div className="space-y-2.5 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3">
            <div className="text-xs font-bold text-emerald-200">{activeResult.mlMetrics.summary}</div>
            <div className="flex flex-wrap gap-2">
              {Object.entries(activeResult.mlMetrics.metrics).map(([k, v]) => (
                <div key={k} className="rounded-lg border border-emerald-500/30 bg-slate-950/90 px-3 py-1.5 font-mono">
                  <div className="text-[9px] uppercase text-slate-400">{k}</div>
                  <div className="text-xs font-bold text-emerald-300">{String(v)}</div>
                </div>
              ))}
            </div>
            {activeResult.mlMetrics.clusterCounts && (
              <div className="flex flex-wrap gap-2">
                {activeResult.mlMetrics.clusterCounts.map((cc) => (
                  <span key={cc.cluster} className="rounded-full bg-cyan-500/15 px-2.5 py-1 font-mono text-[10px] text-cyan-200">
                    Cluster {cc.cluster} : {cc.count} pts ({cc.sharePct}%)
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {bottomTab === 'preview' && (
          !activeResult ? (
            <div className="py-6 text-center text-xs text-slate-500">
              Cliquez « Exécuter DAG » pour calculer et inspecter les DataFrames intermédiaires de chaque nœud.
            </div>
          ) : !activeResult.ok ? (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 font-mono text-xs text-rose-200">
              Erreur sur « {selectedNode?.label} » : {activeResult.error}
            </div>
          ) : activeResult.outputTable ? (
            <div className="max-h-[240px] overflow-auto rounded-xl border border-slate-800 bg-slate-950">
              <table className="w-full border-collapse text-left font-mono text-[11px]">
                <thead className="sticky top-0 bg-slate-900 text-slate-300">
                  <tr>
                    {activeResult.outputTable.schema.map((f) => (
                      <th key={f.name} className="border-b border-r border-slate-800 px-2.5 py-1.5">
                        <span className="text-white">{f.name}</span>{' '}
                        <span className="text-[9px] text-cyan-400">{f.type}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {activeResult.outputTable.rows.slice(0, 50).map((r, ri) => (
                    <tr key={ri} className="border-b border-slate-800/60 hover:bg-slate-900/60">
                      {activeResult.outputTable!.schema.map((f) => (
                        <td key={f.name} className="border-r border-slate-800/40 px-2.5 py-1 text-slate-200">
                          {r[f.name] === null || r[f.name] === undefined ? (
                            <span className="text-slate-600">null</span>
                          ) : typeof r[f.name] === 'boolean' ? (
                            <span className={r[f.name] ? 'text-emerald-300' : 'text-slate-400'}>{String(r[f.name])}</span>
                          ) : (
                            String(r[f.name])
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null
        )}
      </div>
    </div>
  );
};
