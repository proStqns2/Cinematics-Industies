import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  MarkerType,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
  type NodeProps,
  type OnNodesChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Globe,
  Smartphone,
  Cpu,
  Shield,
  Scale,
  Server,
  Radio,
  Database,
  HardDrive,
  Search,
  Layers,
  Zap,
  CreditCard,
  Activity,
  Wifi,
  Plus,
  Trash2,
  Copy,
  FilePlus2,
  LayoutGrid,
  AlertTriangle,
  CheckCircle2,
  Lock,
  Play,
  Pause,
} from 'lucide-react';
import type {
  SDCapMode,
  SDEdge,
  SDFlowKind,
  SDNode,
  SDNodeKind,
  SDProtocol,
  SystemDesignBlueprint,
} from '../../types/systemDesign';

import { ModelingAgentsPanel } from './ModelingAgentsPanel';

interface PaletteTemplate {
  key: string;
  category: 'edge' | 'network' | 'compute' | 'data' | 'async';
  kind: SDNodeKind;
  label: string;
  tech: string;
  role: string;
  capMode: SDCapMode;
  replicas: number;
  color: string;
}

export const SD_PALETTE_TEMPLATES: PaletteTemplate[] = [
  // Edge & Clients
  { key: 'web', category: 'edge', kind: 'client', label: 'Web App (SPA)', tech: 'React / Next.js', role: 'Interface client navigateur', capMode: 'Edge', replicas: 2, color: '#38BDF8' },
  { key: 'mobile', category: 'edge', kind: 'client', label: 'App Mobile iOS/Android', tech: 'React Native / Swift', role: 'Client mobile HTTPS/WS', capMode: 'Edge', replicas: 2, color: '#38BDF8' },
  { key: 'iot', category: 'edge', kind: 'iot', label: 'Capteurs / IoT', tech: 'MQTT / Edge MCU', role: 'Télémétrie temps réel', capMode: 'Edge', replicas: 3, color: '#2DD4BF' },
  { key: 'dns', category: 'edge', kind: 'dns', label: 'DNS Anycast', tech: 'Route53 / Cloudflare', role: 'Résolution géo-distribuée', capMode: 'Edge', replicas: 3, color: '#818CF8' },
  { key: 'cdn', category: 'edge', kind: 'cdn', label: 'CDN Edge', tech: 'CloudFront / Fastly', role: 'Cache statique & vidéo', capMode: 'Edge', replicas: 4, color: '#06B6D4' },
  // Network & API
  { key: 'lb', category: 'network', kind: 'lb', label: 'Load Balancer L7', tech: 'NGINX / Envoy / ALB', role: 'Répartition & TLS offload', capMode: 'Stateless', replicas: 2, color: '#00F5D4' },
  { key: 'gw', category: 'network', kind: 'gateway', label: 'API Gateway / WAF', tech: 'Kong / AWS API GW', role: 'Auth JWT, Rate-Limit, Routing', capMode: 'Stateless', replicas: 2, color: '#10B981' },
  { key: 'gql', category: 'network', kind: 'gateway', label: 'GraphQL Federation', tech: 'Apollo Router', role: 'Agrégation graphe API', capMode: 'Stateless', replicas: 2, color: '#34D399' },
  { key: 'ws', category: 'network', kind: 'ws_gateway', label: 'WebSocket Hub', tech: 'Socket.io / Go / Rust', role: 'Connexions temps réel duplex', capMode: 'AP', replicas: 3, color: '#14B8A6' },
  // Compute & AI
  { key: 'svc', category: 'compute', kind: 'service', label: 'Microservice Core', tech: 'Node / Express / Go', role: 'Logique métier stateless', capMode: 'Stateless', replicas: 3, color: '#3B82F6' },
  { key: 'auth', category: 'compute', kind: 'service', label: 'Auth & IAM (SSO)', tech: 'OAuth2 / OIDC / JWT', role: 'Identité, RBAC & sessions', capMode: 'CP', replicas: 2, color: '#60A5FA' },
  { key: 'llm', category: 'compute', kind: 'service', label: 'LLM / GPU Inference', tech: 'vLLM / Gemini / Triton', role: 'Inférence IA & streaming', capMode: 'Stateless', replicas: 2, color: '#A78BFA' },
  { key: 'fn', category: 'compute', kind: 'worker', label: 'Serverless Fn', tech: 'AWS Lambda / Edge', role: 'Exécution événementielle', capMode: 'Stateless', replicas: 4, color: '#C084FC' },
  { key: 'worker', category: 'compute', kind: 'worker', label: 'Worker Async', tech: 'Celery / BullMQ / Spark', role: 'Traitement lourd & batch', capMode: 'Stateless', replicas: 3, color: '#A855F7' },
  { key: 'pay', category: 'compute', kind: 'payment', label: 'Paiement / Billing', tech: 'Stripe / Adyen (ACID)', role: 'Transactions idempotentes', capMode: 'CP', replicas: 2, color: '#F43F5E' },
  // Data & Storage
  { key: 'pg', category: 'data', kind: 'sql_db', label: 'PostgreSQL Primary', tech: 'PostgreSQL 16 + RLS', role: 'Données relationnelles ACID', capMode: 'CP', replicas: 2, color: '#F59E0B' },
  { key: 'nosql', category: 'data', kind: 'nosql_db', label: 'NoSQL / Wide-Column', tech: 'Cassandra / DynamoDB', role: 'Haute écriture distribuée', capMode: 'AP', replicas: 3, color: '#FB923C' },
  { key: 'vec', category: 'data', kind: 'search', label: 'Vector DB (RAG)', tech: 'pgvector / Qdrant', role: 'Recherche sémantique ANN', capMode: 'AP', replicas: 2, color: '#E879F9' },
  { key: 'redis', category: 'data', kind: 'cache', label: 'Redis Cluster', tech: 'Redis 7 (In-Memory)', role: 'Cache chaud, Locks, Pub/Sub', capMode: 'AP', replicas: 3, color: '#EF4444' },
  { key: 's3', category: 'data', kind: 'blob', label: 'Object Storage S3', tech: 'S3 / MinIO / R2', role: 'Médias, vidéos, backups', capMode: 'AP', replicas: 3, color: '#FBBF24' },
  { key: 'es', category: 'data', kind: 'search', label: 'Search Engine', tech: 'OpenSearch / Elastic', role: 'Index plein texte & facettes', capMode: 'AP', replicas: 2, color: '#EC4899' },
  // Streaming & Ops
  { key: 'kafka', category: 'async', kind: 'queue', label: 'Apache Kafka', tech: 'Kafka / Redpanda', role: 'Bus d’événements partitionné', capMode: 'AP', replicas: 3, color: '#F97316' },
  { key: 'sqs', category: 'async', kind: 'queue', label: 'Message Queue', tech: 'RabbitMQ / SQS', role: 'Découplage & DLQ retry', capMode: 'AP', replicas: 2, color: '#F59E0B' },
  { key: 'obs', category: 'async', kind: 'monitoring', label: 'Observabilité', tech: 'Prometheus / Grafana', role: 'Métriques, traces OTel, alertes', capMode: 'AP', replicas: 2, color: '#22C55E' },
];

const KIND_COLOR: Record<SDNodeKind, string> = {
  client: '#38BDF8',
  dns: '#818CF8',
  cdn: '#06B6D4',
  lb: '#00F5D4',
  gateway: '#10B981',
  ws_gateway: '#14B8A6',
  service: '#3B82F6',
  cache: '#EF4444',
  sql_db: '#F59E0B',
  nosql_db: '#FB923C',
  search: '#EC4899',
  blob: '#FBBF24',
  queue: '#F97316',
  worker: '#A855F7',
  payment: '#F43F5E',
  monitoring: '#22C55E',
  iot: '#2DD4BF',
};

function renderKindIcon(kind: SDNodeKind, className = 'h-4 w-4') {
  switch (kind) {
    case 'client': return <Smartphone className={className} />;
    case 'dns': return <Globe className={className} />;
    case 'cdn': return <Zap className={className} />;
    case 'lb': return <Scale className={className} />;
    case 'gateway': return <Shield className={className} />;
    case 'ws_gateway': return <Radio className={className} />;
    case 'service': return <Server className={className} />;
    case 'cache': return <Layers className={className} />;
    case 'sql_db':
    case 'nosql_db': return <Database className={className} />;
    case 'search': return <Search className={className} />;
    case 'blob': return <HardDrive className={className} />;
    case 'queue': return <Activity className={className} />;
    case 'worker': return <Cpu className={className} />;
    case 'payment': return <CreditCard className={className} />;
    case 'monitoring': return <Activity className={className} />;
    case 'iot': return <Wifi className={className} />;
  }
}

const FLOW_COLORS: Record<SDFlowKind, string> = {
  read: '#38BDF8',
  write: '#10B981',
  async: '#F59E0B',
  media: '#A78BFA',
  realtime: '#00F5D4',
};

const hCls = '!h-2.5 !w-2.5 !border-2 !border-[#060b16] !bg-[#00F5D4]';

const SDCustomFlowNode: React.FC<NodeProps> = ({ data, selected }) => {
  const kind = data.kind as SDNodeKind;
  const col = KIND_COLOR[kind] || '#00F5D4';
  const replicas = Number(data.replicas ?? 1);
  const isSpof = Boolean(data.isSpof);
  const simActive = Boolean(data.simActive);

  return (
    <div
      className={`sd-architecture-node min-w-[178px] max-w-[218px] rounded-2xl border-2 bg-[#081021]/95 px-3 py-2.5 shadow-xl transition ${
        selected ? 'ring-2 ring-[#00F5D4]/60' : ''
      } ${simActive ? 'animate-pulse ring-2 ring-amber-300/90' : ''}`}
      style={{
        borderColor: simActive ? '#F59E0B' : isSpof ? '#F43F5E' : selected ? '#00F5D4' : `${col}B3`,
        boxShadow: simActive
          ? '0 0 32px -4px rgba(245,158,11,0.95)'
          : isSpof
            ? '0 0 22px -6px rgba(244,63,94,0.75)'
            : selected
              ? `0 0 24px -6px ${col}AA`
              : '0 8px 24px -10px rgba(0,0,0,0.85)',
      }}
    >
      <div className="flex items-start gap-2">
        <div
          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border"
          style={{
            backgroundColor: `${col}1E`,
            borderColor: `${col}66`,
            color: col,
          }}
        >
          {renderKindIcon(kind, 'h-4 w-4')}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[11.5px] font-bold text-white">
            {String(data.label)}
          </div>
          <div className="truncate font-mono text-[9px] text-slate-400">
            {String(data.tech || kind)}
          </div>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between gap-1 border-t border-slate-800/90 pt-1.5 font-mono text-[8.5px]">
        <span
          className="rounded px-1.5 py-0.5 font-semibold"
          style={{ backgroundColor: `${col}1A`, color: col }}
        >
          {String(data.capMode || 'Stateless')}
        </span>
        <span
          className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-bold ${
            isSpof
              ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/50'
              : 'bg-emerald-500/15 text-emerald-300'
          }`}
        >
          {isSpof ? <AlertTriangle className="h-2.5 w-2.5" /> : <CheckCircle2 className="h-2.5 w-2.5" />}
          ×{replicas}
        </span>
      </div>

      <Handle type="target" position={Position.Left} className={hCls} />
      <Handle type="target" position={Position.Top} id="t" className={hCls} />
      <Handle type="source" position={Position.Right} className={hCls} />
      <Handle type="source" position={Position.Bottom} id="b" className={hCls} />
    </div>
  );
};

const SD_NODE_TYPES = { sdNode: SDCustomFlowNode };
const createCanvasId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function createEmptySystemDesignBlueprint(name = 'Nouvelle architecture'): SystemDesignBlueprint {
  const blueprint = createBlankSystemDesignBlueprint(name);
  return {
    ...blueprint,
    id: `sd-empty-${Date.now().toString(36)}`,
    name,
    subtitle: 'Canvas vierge',
    domainTag: 'Architecture système',
    sourceLabel: 'SI-Studio',
    prompt: '',
    usersAndPlatforms: '',
    functionalReqs: [],
    outOfScope: [],
    nodes: [],
    edges: [],
    flows: [],
    endpoints: [],
    tables: [],
    scalingItems: [],
    tradeoffs: [],
    extensions10x: [],
    notes: '',
  };
}

/**
 * Exemple initialisé (5 blocs réels du stack SI-STUDIO) — évite l'écran
 * « 0 blocs » au premier chargement. Le bouton « Nouveau » reste vierge.
 */
export function createStarterSystemDesignBlueprint(): SystemDesignBlueprint {
  const base = createBlankSystemDesignBlueprint('Architecture SI-STUDIO · démonstration');
  const nodes: SDNode[] = [
    { id: 'sd-st-web', kind: 'client', label: 'Web App (SPA)', tech: 'React / Vite', role: 'Interface client navigateur', x: 70, y: 150, width: 185, height: 82, capMode: 'Edge', replicas: 2 },
    { id: 'sd-st-gw', kind: 'gateway', label: 'API Gateway', tech: 'Express 5 · /api/v1', role: 'Routage, rate-limit, BYOK', x: 330, y: 150, width: 185, height: 82, capMode: 'Stateless', replicas: 2 },
    { id: 'sd-st-svc', kind: 'service', label: 'Moteur SI-STUDIO', tech: 'Node.js · solveurs', role: 'Cinématique, SysML, CSG manifold', x: 590, y: 60, width: 185, height: 82, capMode: 'Stateless', replicas: 2 },
    { id: 'sd-st-llm', kind: 'service', label: 'Routeur LLM', tech: '/api/v1/llm/route', role: 'Smart-router multi-fournisseurs', x: 590, y: 250, width: 185, height: 82, capMode: 'Stateless', replicas: 2 },
    { id: 'sd-st-db', kind: 'sql_db', label: 'Projets & snapshots', tech: 'Files JSON persistées', role: 'Persistance projets & canvas', x: 850, y: 150, width: 185, height: 82, capMode: 'CP', replicas: 1 },
  ];
  const edges: SDEdge[] = [
    { id: 'sd-st-e1', from: 'sd-st-web', to: 'sd-st-gw', protocol: 'HTTPS', flowKind: 'write', label: 'REST + WS', encrypted: true },
    { id: 'sd-st-e2', from: 'sd-st-gw', to: 'sd-st-svc', protocol: 'HTTPS', flowKind: 'read', label: '/api/v1', encrypted: true },
    { id: 'sd-st-e3', from: 'sd-st-gw', to: 'sd-st-llm', protocol: 'HTTPS', flowKind: 'async', label: '/llm/route', encrypted: true },
    { id: 'sd-st-e4', from: 'sd-st-svc', to: 'sd-st-db', protocol: 'SQL', flowKind: 'write', label: 'snapshots' },
  ];
  return {
    ...base,
    subtitle: 'Exemple 5 blocs prêt à explorer — remplacez ou étendez-le',
    nodes,
    edges,
    flows: [
      {
        id: 'sd-st-f1',
        name: 'Génération Spark',
        kind: 'write',
        steps: [
          { nodeId: 'sd-st-web', title: 'Prompt Forge', detail: 'Saisie utilisateur' },
          { nodeId: 'sd-st-gw', edgeId: 'sd-st-e1', title: 'Routage', detail: 'rate-limit + validation Zod' },
          { nodeId: 'sd-st-llm', edgeId: 'sd-st-e3', title: 'Inférence', detail: 'provider disponible (auto)' },
        ],
      },
    ],
  };
}

export function createBlankSystemDesignBlueprint(name = 'Mon Architecture System Design'): SystemDesignBlueprint {
  return {
    id: `sd-custom-${Date.now().toString(36)}`,
    name,
    subtitle: 'Architecture créée de zéro — glissez vos composants depuis la palette',
    domainTag: 'Cloud / Distributed',
    sourceLabel: 'SI-Studio Custom Builder',
    videoStartSec: 0,
    interviewDurationMin: 45,
    prompt: `Concevoir l’architecture scalable et résiliente de « ${name} ».`,
    usersAndPlatforms: 'Web (SPA), Mobile (iOS/Android), API Partenaires',
    functionalReqs: [
      { id: 'fr-1', text: 'Servir les requêtes utilisateurs avec latence p99 < 150 ms', priority: 'P0', done: false },
    ],
    outOfScope: ['Facturation multi-devises avancée (V2)'],
    nonFunctional: {
      availabilitySla: '99.95%',
      latencyP99Ms: 120,
      consistencyModel: 'Eventual (CP pour auth/transactions)',
      durability: '99.999999999% (×3 Multi-AZ)',
      architectureStyle: 'Microservices Pragmatiques',
      checkpointQuestion: 'Quels composants sont des SPOF critiques ?',
      checkpointValidated: false,
    },
    capacity: {
      dau: 500_000,
      actionsPerUserPerDay: 20,
      readToWriteRatio: 10,
      peakMultiplier: 3,
      avgPayloadKb: 4,
      mediaWritePct: 5,
      avgMediaMb: 2,
      retentionYears: 3,
      replicationFactor: 3,
      cacheHitRatioPct: 80,
      hotSetPct: 20,
      qpsPerServer: 800,
    },
    nodes: [
      {
        id: 'n-client',
        kind: 'client',
        label: 'Client Web / Mobile',
        tech: 'React / iOS / Android',
        role: 'Point d’entrée utilisateur',
        x: 60,
        y: 190,
        width: 185,
        height: 82,
        capMode: 'Edge',
        replicas: 2,
      },
      {
        id: 'n-gw',
        kind: 'gateway',
        label: 'API Gateway',
        tech: 'Envoy / Kong',
        role: 'Routage, Auth & Rate-limit',
        x: 340,
        y: 190,
        width: 185,
        height: 82,
        capMode: 'Stateless',
        replicas: 2,
      },
    ],
    edges: [
      {
        id: 'e-init',
        from: 'n-client',
        to: 'n-gw',
        protocol: 'HTTPS',
        flowKind: 'read',
        label: 'TLS 1.3',
        encrypted: true,
      },
    ],
    flows: [],
    endpoints: [
      {
        id: 'ep-1',
        method: 'GET',
        path: '/api/v1/health',
        summary: 'Vérification de santé du cluster',
        auth: 'Public',
        idempotent: true,
      },
    ],
    tables: [],
    tradeoffs: [],
    scalingItems: [],
    extensions10x: ['Multi-région Active-Active', 'Auto-scaling prédictif Kubernetes HPA'],
    notes: '',
  };
}

interface SystemDesignVisualStudioProps {
  blueprint: SystemDesignBlueprint;
  spofNodeIds?: string[];
  compact?: boolean;
  minimal?: boolean;
  onChangeBlueprint: (updater: (prev: SystemDesignBlueprint) => SystemDesignBlueprint) => void;
  onNotify?: (msg: string) => void;
}

export const SystemDesignVisualStudio: React.FC<SystemDesignVisualStudioProps> = ({
  blueprint,
  spofNodeIds = [],
  compact = false,
  minimal = false,
  onChangeBlueprint,
  onNotify,
}) => {
  const [cat, setCat] = useState<'all' | 'edge' | 'network' | 'compute' | 'data' | 'async'>('all');
  const [asideTab, setAsideTab] = useState<'palette' | 'agents'>('palette');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [templateQuery, setTemplateQuery] = useState('');
  // ── Simulation de flow (step-by-step, auto-avance 1,3 s) ──
  const [simFlowId, setSimFlowId] = useState<string | null>(null);
  const [simStep, setSimStep] = useState(-1);
  const simTimeoutRef = useRef<number | null>(null);
  void simTimeoutRef;

  const spofSet = useMemo(() => new Set(spofNodeIds), [spofNodeIds]);

  const filteredTemplates = useMemo(
    () => (cat === 'all' ? SD_PALETTE_TEMPLATES : SD_PALETTE_TEMPLATES.filter((t) => t.category === cat)),
    [cat]
  );
  const searchedTemplates = useMemo(() => {
    const query = templateQuery.trim().toLocaleLowerCase();
    return query
      ? SD_PALETTE_TEMPLATES.filter((item) => `${item.label} ${item.tech} ${item.role}`.toLocaleLowerCase().includes(query))
      : SD_PALETTE_TEMPLATES;
  }, [templateQuery]);

  const simFlow = useMemo(
    () => blueprint.flows.find((f) => f.id === simFlowId) ?? blueprint.flows[0] ?? null,
    [blueprint.flows, simFlowId],
  );
  const simStepData = simFlow && simStep >= 0 ? simFlow.steps[simStep] ?? null : null;
  const simActiveNodeId = simStepData?.nodeId ?? null;
  const simActiveEdgeId = useMemo(() => {
    if (!simStepData) return null;
    if (simStepData.edgeId) return simStepData.edgeId;
    const prev = simStep > 0 && simFlow ? simFlow.steps[simStep - 1] : null;
    if (!prev) return null;
    return blueprint.edges.find((e) => e.from === prev.nodeId && e.to === simStepData.nodeId)?.id ?? null;
  }, [simStepData, simStep, simFlow, blueprint.edges]);
  useEffect(() => {
    if (simStep < 0 || !simFlow) return undefined;
    simTimeoutRef.current = window.setTimeout(() => {
      setSimStep((s) => (s + 1 < simFlow.steps.length ? s + 1 : -1));
    }, 1300);
    const handle = simTimeoutRef.current;
    return () => {
      if (handle !== null) window.clearTimeout(handle);
    };
  }, [simStep, simFlow]);

  // Convert SDNode -> React Flow Node
  const rfNodes: Node[] = useMemo(
    () =>
      blueprint.nodes.map((n) => ({
        id: n.id,
        type: 'sdNode',
        position: { x: n.x, y: n.y },
        selected: n.id === selectedNodeId,
        data: {
          ...n,
          isSpof: spofSet.has(n.id) || (n.replicas <= 1 && n.kind !== 'client' && n.kind !== 'iot'),
          simActive: n.id === simActiveNodeId,
        },
      })),
    [blueprint.nodes, selectedNodeId, spofSet, simActiveNodeId]
  );

  const rfEdges: Edge[] = useMemo(
    () =>
      blueprint.edges.map((e) => {
        const col = FLOW_COLORS[e.flowKind] || '#38BDF8';
        const isSel = e.id === selectedEdgeId;
        const isSim = e.id === simActiveEdgeId;
        return {
          id: e.id,
          source: e.from,
          target: e.to,
          label: `${e.protocol}${e.label && e.label !== e.protocol ? ` · ${e.label}` : ''}`,
          animated: true,
          selected: isSel || isSim,
          markerEnd: { type: MarkerType.ArrowClosed, color: isSim || isSel ? '#F59E0B' : col },
          style: {
            stroke: isSim ? '#FBBF24' : isSel ? '#F59E0B' : col,
            strokeWidth: isSim ? 3.5 : isSel ? 3 : 2,
          },
          labelStyle: { fill: '#e2e8f0', fontSize: 9.5, fontFamily: 'monospace' },
          labelBgStyle: { fill: '#060c1a', fillOpacity: 0.92, rx: 4, ry: 4 },
        };
      }),
    [blueprint.edges, selectedEdgeId, simActiveEdgeId]
  );

  const handleNodesChange: OnNodesChange = useCallback(
    (changeset) => {
      const list: NodeChange[] = Array.isArray(changeset)
        ? changeset
        : typeof (changeset as { toArray?: () => NodeChange[] }).toArray === 'function'
        ? (changeset as { toArray: () => NodeChange[] }).toArray()
        : [];
      const moved = list.filter(
        (c): c is Extract<NodeChange, { type: 'position' }> =>
          c.type === 'position' && Boolean(c.position)
      );
      if (moved.length === 0) return;
      const posMap = new Map(moved.map((m) => [m.id, m.position!]));
      onChangeBlueprint((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => {
          const p = posMap.get(n.id);
          return p ? { ...n, x: Math.round(p.x), y: Math.round(p.y) } : n;
        }),
      }));
    },
    [onChangeBlueprint]
  );

  const handleConnect = useCallback(
    (conn: Connection) => {
      if (!conn.source || !conn.target) return;
      const id = createCanvasId('e');
      const targetNode = blueprint.nodes.find((n) => n.id === conn.target);
      const protocol: SDProtocol =
        targetNode?.kind === 'sql_db' || targetNode?.kind === 'nosql_db'
          ? 'SQL'
          : targetNode?.kind === 'cache'
            ? 'RESP'
            : targetNode?.kind === 'queue'
              ? 'Kafka'
              : targetNode?.kind === 'ws_gateway'
                ? 'WebSocket'
                : targetNode?.kind === 'service'
                  ? 'gRPC'
                  : 'HTTPS';
      const flowKind: SDFlowKind =
        protocol === 'Kafka'
          ? 'async'
          : protocol === 'WebSocket'
            ? 'realtime'
            : protocol === 'SQL'
              ? 'write'
              : 'read';
      const edge: SDEdge = {
        id,
        from: conn.source,
        to: conn.target,
        protocol,
        flowKind,
        label: protocol,
        encrypted: true,
      };
      onChangeBlueprint((prev) => ({ ...prev, edges: [...prev.edges, edge] }));
      setSelectedEdgeId(id);
      setSelectedNodeId(null);
    },
    [blueprint.nodes, onChangeBlueprint]
  );

  const addAgentNodeToCanvas = (info: { name: string; category: string; nodeCount: number; nodeTypes: string[] }) => {
    addNodeFromTemplate({
      key: `agent-${info.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`,
      category: 'compute',
      kind: 'service',
      label: info.name.length > 30 ? `${info.name.slice(0, 29)}…` : info.name,
      tech: `n8n workflow · ${info.nodeCount} nœuds`,
      role: `Agent ${info.category.replace(/_/g, ' ')}${info.nodeTypes.length ? ` · ${info.nodeTypes.slice(0, 2).join(', ')}` : ''}`,
      capMode: 'Stateless',
      replicas: 1,
      color: '#A78BFA',
    });
  };

  const addNodeFromTemplate = (tpl: PaletteTemplate, pos?: { x: number; y: number }) => {
    const id = createCanvasId(`n-${tpl.key}`);
    const idx = blueprint.nodes.length;
    const node: SDNode = {
      id,
      kind: tpl.kind,
      label: tpl.label,
      tech: tpl.tech,
      role: tpl.role,
      x: pos ? Math.round(pos.x) : 120 + (idx % 4) * 235,
      y: pos ? Math.round(pos.y) : 90 + Math.floor(idx / 4) * 140,
      width: 185,
      height: 82,
      capMode: tpl.capMode,
      replicas: tpl.replicas,
    };
    onChangeBlueprint((prev) => ({ ...prev, nodes: [...prev.nodes, node] }));
    setSelectedNodeId(id);
    setSelectedEdgeId(null);
    onNotify?.(`Composant « ${tpl.label} » ajouté à l’architecture.`);
  };

  const handleAutoLayout = () => {
    const tierOf = (k: SDNodeKind): number => {
      if (k === 'client' || k === 'iot') return 0;
      if (k === 'dns' || k === 'cdn') return 1;
      if (k === 'lb' || k === 'gateway' || k === 'ws_gateway') return 2;
      if (k === 'service' || k === 'payment') return 3;
      if (k === 'queue' || k === 'worker') return 4;
      return 5;
    };
    const buckets = new Map<number, SDNode[]>();
    for (const n of blueprint.nodes) {
      const t = tierOf(n.kind);
      if (!buckets.has(t)) buckets.set(t, []);
      buckets.get(t)!.push(n);
    }
    const tiers = Array.from(buckets.keys()).sort((a, b) => a - b);
    const posMap = new Map<string, { x: number; y: number }>();
    tiers.forEach((t, colIdx) => {
      const list = buckets.get(t)!;
      const totalH = list.length * 130;
      const startY = Math.max(40, 260 - totalH / 2);
      list.forEach((n, rowIdx) => {
        posMap.set(n.id, { x: 40 + colIdx * 250, y: startY + rowIdx * 130 });
      });
    });
    onChangeBlueprint((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => {
        const p = posMap.get(n.id);
        return p ? { ...n, x: p.x, y: p.y } : n;
      }),
    }));
    onNotify?.('Alignement automatique multi-tiers appliqué (2D & 3D).');
  };

  const selNode = selectedNodeId ? blueprint.nodes.find((n) => n.id === selectedNodeId) ?? null : null;
  const selEdge = selectedEdgeId ? blueprint.edges.find((e) => e.id === selectedEdgeId) ?? null : null;

  return (
    <div
      className={`architecture-canvas-shell ${minimal ? 'architecture-canvas-shell--minimal relative h-[calc(100vh-142px)] min-h-[520px] overflow-hidden rounded-2xl border border-white/10 bg-[#202124]' : `flex overflow-hidden rounded-2xl border border-cyan-500/25 bg-[#050912] ${compact ? 'h-[470px]' : 'h-[620px]'}`}`}
    >
      {/* Standard full palette is retained for the advanced workshop. */}
      {!minimal && <aside className="flex w-60 shrink-0 flex-col border-r border-slate-800 bg-[#070d1b]">
        <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
          <div className="flex gap-1" role="tablist" aria-label="Panneau System Design">
            {([
              ['palette', 'Composants'],
              ['agents', 'Modeling Agents'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={asideTab === id}
                onClick={() => setAsideTab(id)}
                className={`rounded-md px-1.5 py-1 font-mono text-[9px] font-bold uppercase tracking-wider transition ${
                  asideTab === id
                    ? 'border border-cyan-400/60 bg-cyan-500/20 text-white'
                    : 'border border-transparent text-slate-500 hover:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            {!minimal && blueprint.flows.length > 0 && (
              <div className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-1 py-0.5">
                <select
                  aria-label="Scénario de flux à simuler"
                  value={simFlow?.id ?? ''}
                  onChange={(event) => {
                    setSimFlowId(event.target.value);
                    setSimStep(-1);
                  }}
                  className="max-w-[128px] cursor-pointer bg-transparent text-[10px] text-cyan-200 outline-none"
                >
                  {blueprint.flows.map((flow) => (
                    <option key={flow.id} value={flow.id} className="bg-slate-900 text-slate-100">
                      {flow.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setSimStep((s) => (s < 0 ? 0 : -1))}
                  title={simStep >= 0 ? 'Arrêter la simulation' : 'Simuler le flux étape par étape'}
                  className="rounded p-1 text-amber-200 transition hover:bg-amber-500/20"
                >
                  {simStep >= 0 ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                </button>
                <span className="min-w-[26px] font-mono text-[9px] text-slate-400">
                  {simStep >= 0 && simFlow ? `${simStep + 1}/${simFlow.steps.length}` : '—'}
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={handleAutoLayout}
              title="Réorganiser automatiquement en colonnes (Client → Edge → API → Compute → Data)"
              className="rounded-md border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:border-cyan-400 hover:text-cyan-200"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeBlueprint(() => createBlankSystemDesignBlueprint('Nouveau Système IT'));
                setSelectedNodeId(null);
                setSelectedEdgeId(null);
                onNotify?.('Canvas System Design vierge créé !');
              }}
              title="Partir d’un canvas vierge"
              className="rounded-md border border-amber-400/40 bg-amber-500/12 p-1 text-amber-200 hover:bg-amber-500/25"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {asideTab === 'agents' && <ModelingAgentsPanel onAddAgentNode={addAgentNodeToCanvas} />}
        {asideTab === 'palette' && (
        <>
        {/* Category Filter */}
        <div className="grid grid-cols-3 gap-1 border-b border-slate-800 p-2 font-mono text-[9px]">
          {(
            [
              ['all', 'Tous'],
              ['edge', 'Edge'],
              ['network', 'Réseau'],
              ['compute', 'Compute/IA'],
              ['data', 'Data/DB'],
              ['async', 'Bus/Ops'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setCat(id)}
              className={`rounded-md border py-1 transition ${
                cat === id
                  ? 'border-cyan-400/60 bg-cyan-500/20 font-bold text-white'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto p-2">
          {filteredTemplates.map((tpl) => (
            <button
              key={tpl.key}
              type="button"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-si-sd-tpl', tpl.key);
                e.dataTransfer.effectAllowed = 'copy';
              }}
              onClick={() => addNodeFromTemplate(tpl)}
              className="group flex w-full cursor-grab items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/80 px-2.5 py-2 text-left transition hover:border-cyan-400/50 hover:bg-slate-900 active:cursor-grabbing"
            >
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border"
                style={{
                  backgroundColor: `${tpl.color}1C`,
                  borderColor: `${tpl.color}55`,
                  color: tpl.color,
                }}
              >
                {renderKindIcon(tpl.kind, 'h-3.5 w-3.5')}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[11px] font-semibold text-slate-100">{tpl.label}</div>
                <div className="truncate font-mono text-[8.5px] text-slate-500">{tpl.tech}</div>
              </div>
              <Plus className="h-3 w-3 shrink-0 text-slate-600 group-hover:text-cyan-300" />
            </button>
          ))}
        </div>
        </>
        )}
      </aside>}

      {/* Center React Flow Interactive Canvas */}
      <div
        className={`relative min-w-0 ${minimal ? 'h-full w-full bg-[#202124]' : 'flex-1 bg-[#040811]'}`}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('application/x-si-sd-tpl')) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          }
        }}
        onDrop={(e) => {
          const key = e.dataTransfer.getData('application/x-si-sd-tpl');
          const tpl = SD_PALETTE_TEMPLATES.find((t) => t.key === key);
          if (!tpl) return;
          e.preventDefault();
          const rect = e.currentTarget.getBoundingClientRect();
          addNodeFromTemplate(tpl, {
            x: Math.max(20, e.clientX - rect.left - 90),
            y: Math.max(20, e.clientY - rect.top - 40),
          });
        }}
      >
        {minimal && (
          <div className="absolute left-3 right-3 top-3 z-20 flex items-center justify-between gap-2">
            <div className="relative">
              <button type="button" onClick={() => setAddMenuOpen((open) => !open)} aria-expanded={addMenuOpen} className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#303136] px-3.5 py-2 text-xs font-semibold text-white shadow-lg transition hover:bg-[#3b3c42]">
                <Plus size={15} /> Ajouter un bloc
              </button>
              {addMenuOpen && (
                <div className="absolute left-0 top-12 w-[min(340px,calc(100vw-40px))] overflow-hidden rounded-2xl border border-white/15 bg-[#242529] shadow-2xl">
                  <label className="flex items-center gap-2 border-b border-white/10 px-3 py-2.5 text-white/45">
                    <Search size={14} />
                    <input autoFocus value={templateQuery} onChange={(event) => setTemplateQuery(event.target.value)} placeholder="Rechercher un composant…" className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-white/40" />
                  </label>
                  <div className="max-h-[min(420px,60vh)] overflow-y-auto p-1.5">
                    {searchedTemplates.map((tpl) => (
                      <button key={tpl.key} type="button" onClick={() => { addNodeFromTemplate(tpl); setAddMenuOpen(false); setTemplateQuery(''); }} className="group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-white/[.07]">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border" style={{ backgroundColor: `${tpl.color}1C`, borderColor: `${tpl.color}55`, color: tpl.color }}>{renderKindIcon(tpl.kind, 'h-4 w-4')}</span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-white/90">{tpl.label}</span><span className="block truncate text-[10px] text-white/40">{tpl.tech}</span></span>
                        <Plus size={14} className="text-white/35 transition group-hover:text-white" />
                      </button>
                    ))}
                    {searchedTemplates.length === 0 && <p className="px-3 py-5 text-center text-xs text-white/45">Aucun composant trouvé.</p>}
                  </div>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#25262a]/90 px-3 py-2 text-[11px] text-white/55 backdrop-blur">
              <span className="font-medium text-white/80">{blueprint.nodes.length} bloc{blueprint.nodes.length === 1 ? '' : 's'}</span>
              <span className="text-white/25">·</span>
              {blueprint.edges.length} connexion{blueprint.edges.length === 1 ? '' : 's'}
            </div>
            {blueprint.nodes.length > 1 && <button type="button" onClick={handleAutoLayout} title="Organiser les blocs automatiquement" className="rounded-lg border border-white/10 bg-[#25262a]/90 px-3 py-2 text-[11px] text-white/70 transition hover:bg-[#35363b]">Organiser</button>}
          </div>
        )}
        {!minimal && <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-wrap items-center gap-1.5 rounded-full border border-slate-700/80 bg-[#070d1b]/90 px-3 py-1 font-mono text-[9.5px] text-slate-300 backdrop-blur"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /><span>{blueprint.nodes.length} nœuds · {blueprint.edges.length} flux</span><span className="text-slate-600">|</span><span className="text-cyan-300">Glissez une poignée ● → ● pour relier</span></div>}
        {minimal && blueprint.nodes.length === 0 && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center px-8 text-center">
            <div className="max-w-sm rounded-2xl border border-white/[.08] bg-[#242529]/85 px-7 py-6 shadow-2xl backdrop-blur-sm">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-white/[.04] text-white/60"><Plus size={20} /></div>
              <h2 className="text-sm font-semibold text-white/90">Votre canvas est vide</h2>
              <p className="mt-2 text-xs leading-5 text-white/50">Ajoutez un bloc, déplacez-le, puis reliez ses poignées pour construire votre architecture.</p>
              <button type="button" onClick={() => setAddMenuOpen(true)} className="pointer-events-auto mt-4 inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-[#202124] hover:bg-slate-200"><Plus size={14} /> Ajouter le premier bloc</button>
            </div>
          </div>
        )}

        {simStep >= 0 && simFlow && simStepData && (
          <div
            role="status"
            className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-full border border-amber-400/60 bg-[#070d1b]/95 px-4 py-1.5 text-center shadow-[0_0_24px_-6px_rgba(245,158,11,0.8)] backdrop-blur"
          >
            <span className="font-mono text-[10px] font-bold text-amber-300">
              {simFlow.name} · étape {simStep + 1}/{simFlow.steps.length}
            </span>
            <span className="ml-2 text-[10px] text-white/85">
              {simStepData.title}
              {simStepData.detail ? ` — ${simStepData.detail}` : ''}
            </span>
          </div>
        )}

        <ReactFlow
          className="dark"
          nodes={rfNodes}
          edges={rfEdges}
          nodeTypes={SD_NODE_TYPES}
          onNodesChange={handleNodesChange}
          onConnect={handleConnect}
          onNodeClick={(_ev, n) => {
            setSelectedNodeId(n.id);
            setSelectedEdgeId(null);
          }}
          onEdgeClick={(_ev, ed) => {
            setSelectedEdgeId(ed.id);
            setSelectedNodeId(null);
          }}
          onPaneClick={() => {
            setSelectedNodeId(null);
            setSelectedEdgeId(null);
          }}
          fitView
          snapToGrid
          snapGrid={[15, 15]}
        >
          <Background color={minimal ? '#46474d' : '#1e293b'} gap={minimal ? 22 : 24} size={minimal ? 1.4 : 1.2} />
          <Controls showInteractive={false} />
          {!minimal && <MiniMap
            nodeColor={(n) => KIND_COLOR[(n.data?.kind as SDNodeKind) || 'service'] || '#00F5D4'}
            maskColor="rgba(4,8,17,0.8)"
            style={{ background: '#070d1b', border: '1px solid rgba(148,163,184,0.2)' }}
          />}
        </ReactFlow>
      </div>

      {/* Property inspector opens only after selecting a node or connection in minimal mode. */}
      {(!minimal || selNode || selEdge) && <aside className={`space-y-3 overflow-y-auto border-l border-slate-800 bg-[#070d1b] p-3 ${minimal ? 'absolute bottom-0 right-0 top-0 z-30 w-[min(280px,88vw)] shadow-2xl' : 'w-64 shrink-0'}`}>
        {selNode ? (
          <>
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold uppercase text-cyan-300">Composant</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="Dupliquer"
                  onClick={() => {
                    const dup: SDNode = {
                      ...selNode,
                      id: createCanvasId('n-copy'),
                      label: `${selNode.label} (copie)`,
                      x: selNode.x + 40,
                      y: selNode.y + 40,
                    };
                    onChangeBlueprint((p) => ({ ...p, nodes: [...p.nodes, dup] }));
                    setSelectedNodeId(dup.id);
                  }}
                  className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  title="Supprimer"
                  onClick={() => {
                    onChangeBlueprint((p) => ({
                      ...p,
                      nodes: p.nodes.filter((x) => x.id !== selNode.id),
                      edges: p.edges.filter((x) => x.from !== selNode.id && x.to !== selNode.id),
                    }));
                    setSelectedNodeId(null);
                  }}
                  className="rounded p-1 text-rose-400 hover:bg-rose-500/15"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <label className="block space-y-1">
              <span className="font-mono text-[9.5px] uppercase text-slate-400">Nom</span>
              <input
                value={selNode.label}
                onChange={(e) =>
                  onChangeBlueprint((p) => ({
                    ...p,
                    nodes: p.nodes.map((x) => (x.id === selNode.id ? { ...x, label: e.target.value } : x)),
                  }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-[9.5px] uppercase text-slate-400">Stack / Technologie</span>
              <input
                value={selNode.tech}
                onChange={(e) =>
                  onChangeBlueprint((p) => ({
                    ...p,
                    nodes: p.nodes.map((x) => (x.id === selNode.id ? { ...x, tech: e.target.value } : x)),
                  }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-[9.5px] uppercase text-slate-400">Rôle</span>
              <textarea
                rows={2}
                value={selNode.role}
                onChange={(e) =>
                  onChangeBlueprint((p) => ({
                    ...p,
                    nodes: p.nodes.map((x) => (x.id === selNode.id ? { ...x, role: e.target.value } : x)),
                  }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="font-mono text-[9.5px] uppercase text-slate-400">Réplicas ({selNode.replicas}×)</span>
                <input
                  type="range"
                  min={1}
                  max={12}
                  value={selNode.replicas}
                  onChange={(e) =>
                    onChangeBlueprint((p) => ({
                      ...p,
                      nodes: p.nodes.map((x) =>
                        x.id === selNode.id ? { ...x, replicas: Number(e.target.value) } : x
                      ),
                    }))
                  }
                  className="w-full accent-cyan-400"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-mono text-[9.5px] uppercase text-slate-400">Mode CAP</span>
                <select
                  value={selNode.capMode}
                  onChange={(e) =>
                    onChangeBlueprint((p) => ({
                      ...p,
                      nodes: p.nodes.map((x) =>
                        x.id === selNode.id ? { ...x, capMode: e.target.value as SDCapMode } : x
                      ),
                    }))
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-1.5 py-1 text-xs text-white"
                >
                  <option value="Stateless">Stateless</option>
                  <option value="CP">CP (ACID)</option>
                  <option value="AP">AP (Dispo)</option>
                  <option value="Edge">Edge</option>
                </select>
              </label>
            </div>
            {selNode.replicas <= 1 && selNode.kind !== 'client' && selNode.kind !== 'iot' && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/35 p-2 text-[10px] text-rose-200">
                <strong>SPOF détecté :</strong> passez à 2+ réplicas pour la tolérance aux pannes Multi-AZ.
              </div>
            )}
          </>
        ) : selEdge ? (
          <>
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold uppercase text-amber-300">Flux réseau</span>
              <button
                type="button"
                onClick={() => {
                  onChangeBlueprint((p) => ({ ...p, edges: p.edges.filter((x) => x.id !== selEdge.id) }));
                  setSelectedEdgeId(null);
                }}
                className="rounded p-1 text-rose-400 hover:bg-rose-500/15"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <label className="block space-y-1">
              <span className="font-mono text-[9.5px] uppercase text-slate-400">Protocole</span>
              <select
                value={selEdge.protocol}
                onChange={(e) =>
                  onChangeBlueprint((p) => ({
                    ...p,
                    edges: p.edges.map((x) =>
                      x.id === selEdge.id ? { ...x, protocol: e.target.value as SDProtocol } : x
                    ),
                  }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
              >
                {(['HTTPS', 'gRPC', 'WebSocket', 'Kafka', 'SQL', 'RESP', 'MQTT', 'Signed/Range', 'Push'] as SDProtocol[]).map((pr) => (
                  <option key={pr} value={pr}>{pr}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-[9.5px] uppercase text-slate-400">Type de flux</span>
              <select
                value={selEdge.flowKind}
                onChange={(e) =>
                  onChangeBlueprint((p) => ({
                    ...p,
                    edges: p.edges.map((x) =>
                      x.id === selEdge.id ? { ...x, flowKind: e.target.value as SDFlowKind } : x
                    ),
                  }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
              >
                <option value="read">Lecture (Read)</option>
                <option value="write">Écriture (Write)</option>
                <option value="async">Asynchrone (Event)</option>
                <option value="realtime">Temps réel (WS)</option>
                <option value="media">Média / CDN</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-[9.5px] uppercase text-slate-400">Libellé</span>
              <input
                value={selEdge.label}
                onChange={(e) =>
                  onChangeBlueprint((p) => ({
                    ...p,
                    edges: p.edges.map((x) => (x.id === selEdge.id ? { ...x, label: e.target.value } : x)),
                  }))
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={selEdge.encrypted !== false}
                onChange={(e) =>
                  onChangeBlueprint((p) => ({
                    ...p,
                    edges: p.edges.map((x) => (x.id === selEdge.id ? { ...x, encrypted: e.target.checked } : x)),
                  }))
                }
              />
              <Lock className="h-3 w-3 text-emerald-400" />
              Chiffré TLS / mTLS
            </label>
          </>
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-xs font-bold text-white">Studio Visuel 2D</div>
              <p className="mt-1 text-[10.5px] leading-relaxed text-slate-400">
                Cliquez ou <strong className="text-cyan-300">glissez-déposez</strong> un composant depuis la palette de gauche. Chaque modification se projette en direct dans la vue <strong className="text-emerald-300">3D WebGL</strong> !
              </p>
            </div>
            <label className="block space-y-1">
              <span className="font-mono text-[9.5px] uppercase text-slate-400">Nom du projet</span>
              <input
                value={blueprint.name}
                onChange={(e) => onChangeBlueprint((p) => ({ ...p, name: e.target.value }))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              />
            </label>
            <div className="space-y-1 rounded-xl border border-slate-800 bg-slate-950/60 p-2.5 font-mono text-[10px]">
              <div className="text-slate-400">Légende des flux</div>
              <div className="flex items-center gap-1.5 text-sky-300"><span className="h-2 w-4 rounded bg-sky-400" /> Read / HTTPS</div>
              <div className="flex items-center gap-1.5 text-emerald-300"><span className="h-2 w-4 rounded bg-emerald-400" /> Write / SQL</div>
              <div className="flex items-center gap-1.5 text-amber-300"><span className="h-2 w-4 rounded bg-amber-400" /> Async / Kafka</div>
              <div className="flex items-center gap-1.5 text-teal-300"><span className="h-2 w-4 rounded bg-teal-300" /> Realtime / WS</div>
              <div className="flex items-center gap-1.5 text-violet-300"><span className="h-2 w-4 rounded bg-violet-400" /> Média / S3</div>
            </div>
          </div>
        )}
      </aside>}
    </div>
  );
};
