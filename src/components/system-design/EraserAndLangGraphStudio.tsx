import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Columns2,
  FileText,
  GitBranch,
  Layout,
  Play,
  RotateCcw,
  Sparkles,
  StepForward,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { SDEdge, SDNode, SystemDesignBlueprint } from '../../types/systemDesign';

/* ============================================================================
 * ERASER.IO SPLIT STUDIO (`Document | Both | Canvas`) + LANGGRAPH WORKFLOW
 * Inspirations :
 *  - https://app.eraser.io/workspace/gxLu2gazpyG1bz5Kx1V8
 *  - https://github.com/langchain-ai/langgraph
 * ========================================================================== */

const INSTAGRAM_FEED_DOC = `# Instagram Home Feed Load

## Objectif & SLO
- **DAU** : 500M · **Peak Read QPS** : 120k req/s
- **Latence cible p99** : < 180 ms (Render feed)
- **Stratégie** : Hybrid Fan-out (push pour comptes standards, pull pour célébrités > 100k abonnés)

## Flux critique
1. Client iOS/Android ouvre l'app → **CDN Edge** (médias) + **API Gateway** (feed IDs).
2. **Feed Service** lit la timeline pré-calculée dans **Redis Cluster** (\`feed:{userId}\`).
3. En cas de cache miss ou comptes célébrités, requête **PostgreSQL / Cassandra** (Post Store & Graph).
4. **Media CDN** renvoie les images/vidéos pré-signées (Range / AVIF).
5. Client exécute **Render feed** (virtualized list).`;

const INSTAGRAM_FEED_DSL = `# Diagram-as-Code DSL (Eraser style)
# Syntaxe : Source [role] -> Cible [role] : Protocole / Label
Client App [client] -> API Gateway [gateway] : HTTPS GET /v1/feed
Client App [client] -> Media CDN [cdn] : HTTPS Signed/Range
API Gateway [gateway] -> Feed Service [service] : gRPC getHomeFeed
Feed Service [service] -> Redis Timeline [cache] : RESP ZREVRANGE
Feed Service [service] -> Post Cassandra [nosql_db] : SQL/CQL batchRead
Feed Service [service] -> Graph Neo4j [nosql_db] : gRPC celebrityFollows
Feed Service [service] -> Ranking Worker [worker] : gRPC scorePosts
Post Cassandra [nosql_db] -> Media Blob S3 [blob] : HTTPS objectKeys
Media Blob S3 [blob] -> Media CDN [cdn] : HTTPS originPull
Feed Service [service] -> Render Feed [client] : HTTPS JSON + cursors`;

interface ParsedDslNode {
  id: string;
  label: string;
  kindHint: string;
  x: number;
  y: number;
  col: number;
}

interface ParsedDslEdge {
  id: string;
  from: string;
  to: string;
  label: string;
}

function parseDiagramDsl(dsl: string): { nodes: ParsedDslNode[]; edges: ParsedDslEdge[] } {
  const nodeMap = new Map<string, { label: string; kindHint: string; inDeg: number; outDeg: number }>();
  const rawEdges: Array<{ from: string; to: string; label: string }> = [];

  const ensureNode = (raw: string) => {
    const m = raw.trim().match(/^(.+?)(?:\s*\[([^\]]+)\])?$/);
    const label = (m?.[1] || raw).trim();
    const kindHint = (m?.[2] || 'service').trim().toLowerCase();
    const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'node';
    if (!nodeMap.has(id)) {
      nodeMap.set(id, { label, kindHint, inDeg: 0, outDeg: 0 });
    } else if (m?.[2]) {
      nodeMap.get(id)!.kindHint = kindHint;
    }
    return id;
  };

  for (const line of dsl.split(/\r?\n/)) {
    const clean = line.trim();
    if (!clean || clean.startsWith('#') || clean.startsWith('//')) continue;
    const arrowIdx = clean.indexOf('->');
    if (arrowIdx < 0) continue;
    const left = clean.slice(0, arrowIdx).trim();
    const rightFull = clean.slice(arrowIdx + 2).trim();
    const colonIdx = rightFull.indexOf(':');
    const right = (colonIdx >= 0 ? rightFull.slice(0, colonIdx) : rightFull).trim();
    const label = (colonIdx >= 0 ? rightFull.slice(colonIdx + 1) : '').trim();
    if (!left || !right) continue;
    const from = ensureNode(left);
    const to = ensureNode(right);
    rawEdges.push({ from, to, label });
    nodeMap.get(from)!.outDeg += 1;
    nodeMap.get(to)!.inDeg += 1;
  }

  // BFS topological columns
  const colMap = new Map<string, number>();
  const queue: string[] = [];
  for (const [id, info] of nodeMap.entries()) {
    if (info.inDeg === 0) {
      colMap.set(id, 0);
      queue.push(id);
    }
  }
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const c = colMap.get(cur) ?? 0;
    for (const e of rawEdges) {
      if (e.from === cur) {
        const nextC = Math.min(5, c + 1);
        if ((colMap.get(e.to) ?? -1) < nextC) {
          colMap.set(e.to, nextC);
          queue.push(e.to);
        }
      }
    }
  }

  const colBuckets = new Map<number, string[]>();
  for (const id of nodeMap.keys()) {
    const c = colMap.get(id) ?? 1;
    if (!colBuckets.has(c)) colBuckets.set(c, []);
    colBuckets.get(c)!.push(id);
  }

  const nodes: ParsedDslNode[] = [];
  for (const [col, ids] of [...colBuckets.entries()].sort((a, b) => a[0] - b[0])) {
    ids.forEach((id, rowIdx) => {
      const info = nodeMap.get(id)!;
      nodes.push({
        id,
        label: info.label,
        kindHint: info.kindHint,
        col,
        x: 60 + col * 215,
        y: 55 + rowIdx * 96,
      });
    });
  }

  const edges: ParsedDslEdge[] = rawEdges.map((e, i) => ({
    id: `de-${i + 1}`,
    ...e,
  }));

  return { nodes, edges };
}

function blueprintToDsl(bp: SystemDesignBlueprint): string {
  const byId = new Map(bp.nodes.map((n) => [n.id, n]));
  const lines = [`# Export DSL — ${bp.name}`];
  for (const e of bp.edges) {
    const a = byId.get(e.from);
    const b = byId.get(e.to);
    if (!a || !b) continue;
    lines.push(`${a.label} [${a.kind}] -> ${b.label} [${b.kind}] : ${e.protocol} ${e.label}`);
  }
  return lines.join('\n');
}

function hintColor(hint: string): string {
  if (hint.includes('client')) return '#38BDF8';
  if (hint.includes('cdn') || hint.includes('gateway') || hint.includes('lb')) return '#A78BFA';
  if (hint.includes('cache') || hint.includes('redis')) return '#F87171';
  if (hint.includes('sql') || hint.includes('nosql') || hint.includes('db') || hint.includes('blob'))
    return '#20B879';
  if (hint.includes('queue') || hint.includes('worker')) return '#FBBF24';
  return '#00F5D4';
}

/* ── LangGraph-inspired Stateful Architecture Graph ───────────────────────── */

type GraphNodeId =
  | 'START'
  | 'ingest_brief'
  | 'pick_database'
  | 'design_topology'
  | 'check_spof'
  | 'patch_redundancy'
  | 'compile_blueprint'
  | 'END';

interface LangGraphState {
  step: number;
  currentNode: GraphNodeId;
  visited: GraphNodeId[];
  retryCount: number;
  nodeCount: number;
  edgeCount: number;
  spofNodes: string[];
  recommendedDb: string;
  patchedNodes: string[];
  status: 'idle' | 'running' | 'completed';
  traceLog: string[];
}

const LG_NODES: Array<{ id: GraphNodeId; label: string; x: number; y: number; sub: string }> = [
  { id: 'START', label: '__start__', x: 60, y: 120, sub: 'entry' },
  { id: 'ingest_brief', label: 'ingest_brief', x: 185, y: 120, sub: 'state.brief' },
  { id: 'pick_database', label: 'pick_database', x: 335, y: 120, sub: 'SQL/NoSQL' },
  { id: 'design_topology', label: 'design_topology', x: 485, y: 120, sub: 'nodes+edges' },
  { id: 'check_spof', label: 'check_spof', x: 635, y: 120, sub: 'router()' },
  { id: 'patch_redundancy', label: 'patch_redundancy', x: 635, y: 225, sub: 'replicas>=2' },
  { id: 'compile_blueprint', label: 'compile_blueprint', x: 785, y: 120, sub: 'SDBlueprint' },
  { id: 'END', label: '__end__', x: 915, y: 120, sub: 'checkpoint' },
];

interface EraserAndLangGraphStudioProps {
  blueprint: SystemDesignBlueprint;
  onApplyBlueprintPatch: (updater: (prev: SystemDesignBlueprint) => SystemDesignBlueprint) => void;
  onNotify: (msg: string) => void;
}

export const EraserAndLangGraphStudio: React.FC<EraserAndLangGraphStudioProps> = ({
  blueprint,
  onApplyBlueprintPatch,
  onNotify,
}) => {
  const [subMode, setSubMode] = useState<'eraser' | 'langgraph'>('eraser');
  const [viewMode, setViewMode] = useState<'document' | 'both' | 'canvas'>('both');
  const [docText, setDocText] = useState<string>(INSTAGRAM_FEED_DOC);
  const [dslText, setDslText] = useState<string>(INSTAGRAM_FEED_DSL);
  const [zoom, setZoom] = useState<number>(1);

  const parsed = useMemo(() => parseDiagramDsl(dslText), [dslText]);

  const [lgState, setLgState] = useState<LangGraphState>(() => ({
    step: 0,
    currentNode: 'START',
    visited: ['START'],
    retryCount: 0,
    nodeCount: blueprint.nodes.length,
    edgeCount: blueprint.edges.length,
    spofNodes: [],
    recommendedDb: 'PostgreSQL + Redis',
    patchedNodes: [],
    status: 'idle',
    traceLog: ['Checkpoint #0 prêt — cliquez « Step » ou « Run Graph ».'],
  }));

  const resetLangGraph = () => {
    setLgState({
      step: 0,
      currentNode: 'START',
      visited: ['START'],
      retryCount: 0,
      nodeCount: blueprint.nodes.length,
      edgeCount: blueprint.edges.length,
      spofNodes: [],
      recommendedDb: 'PostgreSQL + Redis',
      patchedNodes: [],
      status: 'idle',
      traceLog: ['État réinitialisé à __start__.'],
    });
  };

  const stepLangGraphOnce = (s: LangGraphState): LangGraphState => {
    const nextStep = s.step + 1;
    switch (s.currentNode) {
      case 'START':
        return {
          ...s,
          step: nextStep,
          currentNode: 'ingest_brief',
          visited: [...s.visited, 'ingest_brief'],
          status: 'running',
          traceLog: [
            ...s.traceLog,
            `#${nextStep} [ingest_brief] Lecture blueprint « ${blueprint.name} » (${blueprint.nodes.length} nœuds, ${blueprint.edges.length} flux).`,
          ],
        };
      case 'ingest_brief': {
        const hasCache = blueprint.nodes.some((n) => n.kind === 'cache');
        const hasNoSql = blueprint.nodes.some((n) => n.kind === 'nosql_db');
        const rec =
          hasNoSql && hasCache
            ? 'Apache Cassandra + Redis Cluster'
            : hasCache
              ? 'PostgreSQL (Primary+Replicas) + Redis'
              : 'PostgreSQL + ajout recommandé Redis Cache';
        return {
          ...s,
          step: nextStep,
          currentNode: 'pick_database',
          visited: [...s.visited, 'pick_database'],
          recommendedDb: rec,
          traceLog: [
            ...s.traceLog,
            `#${nextStep} [pick_database] Recommandation persistance : ${rec}.`,
          ],
        };
      }
      case 'pick_database':
        return {
          ...s,
          step: nextStep,
          currentNode: 'design_topology',
          visited: [...s.visited, 'design_topology'],
          nodeCount: blueprint.nodes.length,
          edgeCount: blueprint.edges.length,
          traceLog: [
            ...s.traceLog,
            `#${nextStep} [design_topology] Graphe topologique validé (${blueprint.nodes.length} services, ${blueprint.edges.length} liens).`,
          ],
        };
      case 'design_topology': {
        const spofs =
          s.retryCount > 0
            ? []
            : blueprint.nodes
                .filter((n) => n.kind !== 'client' && n.kind !== 'dns' && n.replicas < 2)
                .map((n) => n.label);
        return {
          ...s,
          step: nextStep,
          currentNode: 'check_spof',
          visited: [...s.visited, 'check_spof'],
          spofNodes: spofs,
          traceLog: [
            ...s.traceLog,
            spofs.length > 0
              ? `#${nextStep} [check_spof] ${spofs.length} SPOF détecté(s) (replicas=1) : ${spofs.slice(0, 4).join(', ')} → arête conditionnelle vers patch_redundancy.`
              : `#${nextStep} [check_spof] 0 SPOF critique → arête conditionnelle vers compile_blueprint.`,
          ],
        };
      }
      case 'check_spof': {
        if (s.spofNodes.length > 0 && s.retryCount < 1) {
          return {
            ...s,
            step: nextStep,
            currentNode: 'patch_redundancy',
            visited: [...s.visited, 'patch_redundancy'],
            retryCount: s.retryCount + 1,
            patchedNodes: s.spofNodes,
            traceLog: [
              ...s.traceLog,
              `#${nextStep} [patch_redundancy] Plan de redondance préparé : replicas → 2 sur ${s.spofNodes.length} nœud(s).`,
            ],
          };
        }
        return {
          ...s,
          step: nextStep,
          currentNode: 'compile_blueprint',
          visited: [...s.visited, 'compile_blueprint'],
          traceLog: [
            ...s.traceLog,
            `#${nextStep} [compile_blueprint] Synthèse finale prête à être appliquée au blueprint 2D/3D.`,
          ],
        };
      }
      case 'patch_redundancy':
        return {
          ...s,
          step: nextStep,
          currentNode: 'check_spof',
          visited: [...s.visited, 'check_spof'],
          spofNodes: [],
          traceLog: [
            ...s.traceLog,
            `#${nextStep} [check_spof] Re-vérification post-patch réussie : 0 SPOF restant.`,
          ],
        };
      case 'compile_blueprint':
        return {
          ...s,
          step: nextStep,
          currentNode: 'END',
          visited: [...s.visited, 'END'],
          status: 'completed',
          traceLog: [
            ...s.traceLog,
            `#${nextStep} [__end__] Exécution LangGraph terminée. Checkpoint sauvegardé.`,
          ],
        };
      case 'END':
      default:
        return s;
    }
  };

  const runFullLangGraph = () => {
    let st: LangGraphState = {
      step: 0,
      currentNode: 'START',
      visited: ['START'],
      retryCount: 0,
      nodeCount: blueprint.nodes.length,
      edgeCount: blueprint.edges.length,
      spofNodes: [],
      recommendedDb: 'PostgreSQL + Redis',
      patchedNodes: [],
      status: 'running',
      traceLog: ['Exécution complète du StateGraph démarrée…'],
    };
    let guard = 0;
    while (st.currentNode !== 'END' && guard < 12) {
      st = stepLangGraphOnce(st);
      guard += 1;
    }
    setLgState(st);
  };

  const pushDslToBlueprint = () => {
    if (parsed.nodes.length === 0) {
      onNotify('DSL vide : ajoutez au moins une ligne `Source -> Cible : Label`.');
      return;
    }
    const allowedKinds = new Set([
      'client',
      'dns',
      'cdn',
      'lb',
      'gateway',
      'ws_gateway',
      'service',
      'cache',
      'sql_db',
      'nosql_db',
      'search',
      'blob',
      'queue',
      'worker',
      'payment',
      'monitoring',
      'iot',
    ]);
    const newNodes: SDNode[] = parsed.nodes.map((n) => ({
      id: `dsl-${n.id}`,
      kind: (allowedKinds.has(n.kindHint) ? n.kindHint : 'service') as SDNode['kind'],
      label: n.label,
      role: 'Import Eraser DSL',
      tech: n.kindHint.toUpperCase(),
      replicas: n.kindHint === 'client' ? 1 : 2,
      capMode: n.kindHint === 'sql_db' ? 'CP' : n.kindHint === 'cache' ? 'AP' : 'Stateless',
      x: n.x,
      y: n.y,
      width: 168,
      height: 74,
    }));
    const newEdges: SDEdge[] = parsed.edges.map((e, i) => ({
      id: `dsle-${i + 1}`,
      from: `dsl-${e.from}`,
      to: `dsl-${e.to}`,
      label: e.label || 'request',
      protocol: e.label.toLowerCase().includes('grpc')
        ? 'gRPC'
        : e.label.toLowerCase().includes('resp')
          ? 'RESP'
          : e.label.toLowerCase().includes('sql')
            ? 'SQL'
            : 'HTTPS',
      flowKind: e.label.toLowerCase().includes('range') ? 'media' : 'read',
    }));

    onApplyBlueprintPatch((prev) => ({
      ...prev,
      name: docText.split('\n')[0]?.replace(/^#\s*/, '').trim() || prev.name,
      nodes: newNodes,
      edges: newEdges,
    }));
    onNotify(`✓ ${newNodes.length} nœuds & ${newEdges.length} flux DSL appliqués au canvas 2D/3D !`);
  };

  const applySpofRedundancyPatch = () => {
    onApplyBlueprintPatch((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) =>
        n.kind !== 'client' && n.kind !== 'dns' && n.replicas < 2 ? { ...n, replicas: 2 } : n
      ),
    }));
    onNotify('✓ Patch LangGraph appliqué : tous les nœuds critiques ont maintenant replicas >= 2.');
  };

  const svgWidth = Math.max(760, ...parsed.nodes.map((n) => n.x + 210));
  const svgHeight = Math.max(380, ...parsed.nodes.map((n) => n.y + 95));

  return (
    <div className="space-y-3 rounded-xl border border-slate-800 bg-[#0b0f16] p-3.5 shadow-xl">
      {/* Studio Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubMode('eraser')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-[10px] font-bold transition cursor-pointer ${
              subMode === 'eraser'
                ? 'border-[#20B879]/80 bg-[#063C2C]/70 text-[#7BF0BE]'
                : 'border-slate-800 bg-[#0f1520] text-slate-400 hover:text-white'
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
            Eraser Studio (Doc + DSL)
          </button>
          <button
            type="button"
            onClick={() => setSubMode('langgraph')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-[10px] font-bold transition cursor-pointer ${
              subMode === 'langgraph'
                ? 'border-amber-400/75 bg-amber-950/50 text-amber-200'
                : 'border-slate-800 bg-[#0f1520] text-slate-400 hover:text-white'
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" />
            LangGraph StateGraph Runner
          </button>
        </div>

        {subMode === 'eraser' ? (
          <div className="flex flex-wrap items-center gap-2">
            {/* Exact Eraser.io Document | Both | Canvas switch */}
            <div className="inline-flex items-center rounded-lg border border-slate-700 bg-[#070a0f] p-0.5 font-mono text-[10px]">
              {(
                [
                  ['document', 'Document', FileText],
                  ['both', 'Both', Columns2],
                  ['canvas', 'Canvas', Layout],
                ] as const
              ).map(([id, lbl, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setViewMode(id)}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition cursor-pointer ${
                    viewMode === id
                      ? 'bg-slate-200 font-bold text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  {lbl}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setDslText(blueprintToDsl(blueprint))}
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-[9.5px] text-slate-300 hover:border-cyan-400/60 hover:text-white cursor-pointer"
            >
              Importer blueprint actif
            </button>
            <button
              type="button"
              onClick={() => {
                setDocText(INSTAGRAM_FEED_DOC);
                setDslText(INSTAGRAM_FEED_DSL);
              }}
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-[9.5px] text-slate-300 hover:border-amber-400/60 hover:text-amber-200 cursor-pointer"
            >
              Exemple Instagram Feed
            </button>
            <button
              type="button"
              onClick={pushDslToBlueprint}
              className="inline-flex items-center gap-1 rounded border border-[#20B879]/80 bg-[#087A50] px-2.5 py-1 font-mono text-[9.5px] font-semibold text-white hover:brightness-110 cursor-pointer"
            >
              <Upload className="h-3 w-3" /> Envoyer vers 2D/3D
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLgState((s) => stepLangGraphOnce(s))}
              disabled={lgState.currentNode === 'END'}
              className="inline-flex items-center gap-1 rounded border border-cyan-400/60 bg-cyan-950/50 px-2.5 py-1 font-mono text-[10px] text-cyan-200 hover:bg-cyan-900/60 disabled:opacity-40 cursor-pointer"
            >
              <StepForward className="h-3 w-3" /> Step
            </button>
            <button
              type="button"
              onClick={runFullLangGraph}
              className="inline-flex items-center gap-1 rounded border border-[#20B879]/80 bg-[#087A50] px-2.5 py-1 font-mono text-[10px] font-semibold text-white hover:brightness-110 cursor-pointer"
            >
              <Play className="h-3 w-3" /> Run Graph
            </button>
            <button
              type="button"
              onClick={resetLangGraph}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[10px] text-slate-300 hover:text-white cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
            {lgState.patchedNodes.length > 0 && (
              <button
                type="button"
                onClick={applySpofRedundancyPatch}
                className="inline-flex items-center gap-1 rounded border border-amber-400/75 bg-amber-950/60 px-2.5 py-1 font-mono text-[10px] font-semibold text-amber-200 hover:bg-amber-900/60 cursor-pointer"
              >
                <Sparkles className="h-3 w-3" /> Appliquer patch HA (replicas≥2)
              </button>
            )}
          </div>
        )}
      </div>

      {subMode === 'eraser' ? (
        <div
          className={`grid gap-3 ${
            viewMode === 'both' ? 'grid-cols-1 lg:grid-cols-12' : 'grid-cols-1'
          }`}
        >
          {(viewMode === 'document' || viewMode === 'both') && (
            <div
              className={`space-y-2.5 ${viewMode === 'both' ? 'lg:col-span-5' : ''}`}
            >
              <div className="space-y-1">
                <div className="font-mono text-[9.5px] uppercase tracking-wider text-slate-400">
                  Document Markdown (Notes d’architecture)
                </div>
                <textarea
                  rows={8}
                  value={docText}
                  onChange={(e) => setDocText(e.target.value)}
                  className="w-full rounded-lg border border-slate-800 bg-[#070a0f] p-2.5 font-mono text-[11px] leading-relaxed text-slate-200 focus:border-[#20B879] focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between font-mono text-[9.5px] uppercase tracking-wider text-cyan-300">
                  <span>Diagram-as-Code DSL ({parsed.nodes.length} nœuds · {parsed.edges.length} flux)</span>
                  <span className="text-[8.5px] text-slate-500">A [kind] -&gt; B [kind] : label</span>
                </div>
                <textarea
                  rows={9}
                  value={dslText}
                  onChange={(e) => setDslText(e.target.value)}
                  className="w-full rounded-lg border border-cyan-500/30 bg-[#06090e] p-2.5 font-mono text-[10.5px] leading-relaxed text-cyan-100 focus:border-cyan-400 focus:outline-none"
                />
              </div>
            </div>
          )}

          {(viewMode === 'canvas' || viewMode === 'both') && (
            <div
              className={`flex flex-col rounded-lg border border-slate-800 bg-[#070a0f] ${
                viewMode === 'both' ? 'lg:col-span-7' : ''
              }`}
            >
              <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5 font-mono text-[9.5px] text-slate-400">
                <span>Canvas Interactif (synchronisé en direct avec le DSL)</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(1)))}
                    className="rounded border border-slate-700 p-0.5 hover:text-white cursor-pointer"
                  >
                    <ZoomOut className="h-3 w-3" />
                  </button>
                  <span className="w-10 text-center">{Math.round(zoom * 100)}%</span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(1)))}
                    className="rounded border border-slate-700 p-0.5 hover:text-white cursor-pointer"
                  >
                    <ZoomIn className="h-3 w-3" />
                  </button>
                </div>
              </div>
              <div className="h-[430px] overflow-auto bg-[radial-gradient(#1f2937_1px,transparent_1px)] [background-size:18px_18px] p-3">
                <svg
                  width={svgWidth * zoom}
                  height={svgHeight * zoom}
                  viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                >
                  <defs>
                    <marker
                      id="eraser-arrow"
                      markerWidth="8"
                      markerHeight="8"
                      refX="7"
                      refY="4"
                      orient="auto"
                    >
                      <path d="M0,1 L7,4 L0,7 Z" fill="#64748B" />
                    </marker>
                  </defs>
                  {parsed.edges.map((e) => {
                    const a = parsed.nodes.find((n) => n.id === e.from);
                    const b = parsed.nodes.find((n) => n.id === e.to);
                    if (!a || !b) return null;
                    const x1 = a.x + 152;
                    const y1 = a.y + 27;
                    const x2 = b.x - 2;
                    const y2 = b.y + 27;
                    const mx = (x1 + x2) / 2;
                    return (
                      <g key={e.id}>
                        <path
                          d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`}
                          fill="none"
                          stroke="#475569"
                          strokeWidth={1.6}
                          markerEnd="url(#eraser-arrow)"
                        />
                        {e.label && (
                          <text
                            x={mx}
                            y={(y1 + y2) / 2 - 5}
                            textAnchor="middle"
                            fill="#94A3B8"
                            fontSize="9"
                            fontFamily="monospace"
                          >
                            {e.label.slice(0, 26)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                  {parsed.nodes.map((n) => {
                    const color = hintColor(n.kindHint);
                    return (
                      <g key={n.id} transform={`translate(${n.x}, ${n.y})`}>
                        <rect
                          width={150}
                          height={54}
                          rx={9}
                          fill="#0f1722"
                          stroke={color}
                          strokeWidth={1.5}
                        />
                        <text
                          x={10}
                          y={18}
                          fill={color}
                          fontSize="8.5"
                          fontFamily="monospace"
                        >
                          [{n.kindHint}]
                        </text>
                        <text
                          x={10}
                          y={37}
                          fill="#F1F5F9"
                          fontSize="11.5"
                          fontWeight="600"
                        >
                          {n.label.slice(0, 19)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* LangGraph Stateful Workflow Graph Runner */
        <div className="space-y-3">
          <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#070a0f] p-3">
            <svg width="980" height="275" viewBox="0 0 980 275" className="mx-auto">
              <defs>
                <marker id="lg-arr" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                  <path d="M0,1 L7,4 L0,7 Z" fill="#20B879" />
                </marker>
                <marker id="lg-arr-warn" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                  <path d="M0,1 L7,4 L0,7 Z" fill="#F59E0B" />
                </marker>
              </defs>
              {/* Main pipeline edges */}
              {[
                ['START', 'ingest_brief'],
                ['ingest_brief', 'pick_database'],
                ['pick_database', 'design_topology'],
                ['design_topology', 'check_spof'],
                ['check_spof', 'compile_blueprint'],
                ['compile_blueprint', 'END'],
              ].map(([aId, bId]) => {
                const a = LG_NODES.find((n) => n.id === aId)!;
                const b = LG_NODES.find((n) => n.id === bId)!;
                return (
                  <line
                    key={`${aId}-${bId}`}
                    x1={a.x + 56}
                    y1={a.y}
                    x2={b.x - 58}
                    y2={b.y}
                    stroke="#20B879"
                    strokeWidth={1.7}
                    strokeOpacity={0.65}
                    markerEnd="url(#lg-arr)"
                  />
                );
              })}
              {/* Conditional retry loop check_spof <-> patch_redundancy */}
              <path
                d="M 655 148 L 655 196"
                fill="none"
                stroke="#F59E0B"
                strokeDasharray="4 3"
                strokeWidth={1.6}
                markerEnd="url(#lg-arr-warn)"
              />
              <text x={663} y={176} fill="#FBBF24" fontSize="8.5" fontFamily="monospace">
                spof &gt; 0
              </text>
              <path
                d="M 615 196 L 615 148"
                fill="none"
                stroke="#38BDF8"
                strokeDasharray="4 3"
                strokeWidth={1.6}
                markerEnd="url(#lg-arr)"
              />
              <text x={556} y={176} fill="#7DD3FC" fontSize="8.5" fontFamily="monospace">
                re-check
              </text>

              {LG_NODES.map((n) => {
                const isCur = lgState.currentNode === n.id;
                const isVisited = lgState.visited.includes(n.id);
                const stroke = isCur
                  ? '#20B879'
                  : isVisited
                    ? '#38BDF8'
                    : '#334155';
                return (
                  <g key={n.id} transform={`translate(${n.x - 56}, ${n.y - 26})`}>
                    <rect
                      width={112}
                      height={52}
                      rx={n.id === 'START' || n.id === 'END' ? 24 : 8}
                      fill={isCur ? '#063C2C' : isVisited ? '#0c1f2e' : '#0f1621'}
                      stroke={stroke}
                      strokeWidth={isCur ? 2.4 : 1.3}
                    />
                    <text
                      x={56}
                      y={22}
                      textAnchor="middle"
                      fill={isCur ? '#7BF0BE' : '#E2E8F0'}
                      fontSize="9.5"
                      fontWeight="bold"
                      fontFamily="monospace"
                    >
                      {n.label}
                    </text>
                    <text
                      x={56}
                      y={38}
                      textAnchor="middle"
                      fill="#94A3B8"
                      fontSize="8"
                      fontFamily="monospace"
                    >
                      {n.sub}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="rounded-lg border border-slate-800 bg-[#070a0f] p-3">
              <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[9.5px] font-bold uppercase text-[#20B879]">
                <ArrowRight className="h-3 w-3" /> Trace d’exécution (step {lgState.step})
              </div>
              <div className="max-h-40 space-y-1 overflow-y-auto font-mono text-[10px] text-slate-300">
                {lgState.traceLog.map((line, i) => (
                  <div key={i} className="flex items-start gap-1.5">
                    <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                    <span>{line}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#070a0f] p-3">
              <div className="mb-1.5 font-mono text-[9.5px] font-bold uppercase text-amber-300">
                Checkpoint JSON (StateGraph snapshot)
              </div>
              <pre className="max-h-40 overflow-auto font-mono text-[9.5px] text-slate-300">
                {JSON.stringify(
                  {
                    status: lgState.status,
                    currentNode: lgState.currentNode,
                    retryCount: lgState.retryCount,
                    recommendedDb: lgState.recommendedDb,
                    spofNodes: lgState.spofNodes,
                    patchedNodes: lgState.patchedNodes,
                    blueprintStats: {
                      nodes: lgState.nodeCount,
                      edges: lgState.edgeCount,
                    },
                  },
                  null,
                  2
                )}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
