export type SDNodeKind =
  | 'client'
  | 'dns'
  | 'cdn'
  | 'lb'
  | 'gateway'
  | 'ws_gateway'
  | 'service'
  | 'cache'
  | 'sql_db'
  | 'nosql_db'
  | 'search'
  | 'blob'
  | 'queue'
  | 'worker'
  | 'payment'
  | 'monitoring'
  | 'iot';

export type SDCapMode = 'CP' | 'AP' | 'Stateless' | 'Edge';

export type SDFlowKind = 'read' | 'write' | 'async' | 'media' | 'realtime';

export type SDProtocol =
  | 'HTTPS'
  | 'WebSocket'
  | 'gRPC'
  | 'SQL'
  | 'RESP'
  | 'Kafka'
  | 'Signed/Range'
  | 'MQTT'
  | 'Push';

export interface SDNode {
  id: string;
  kind: SDNodeKind;
  label: string;
  tech: string;
  role: string;
  x: number;
  y: number;
  width: number;
  height: number;
  capMode: SDCapMode;
  replicas: number;
  ttl?: string;
  shardKey?: string;
  notes?: string;
}

export interface SDEdge {
  id: string;
  from: string;
  to: string;
  protocol: SDProtocol;
  flowKind: SDFlowKind;
  label: string;
  encrypted?: boolean;
}

export interface SDFlowStep {
  nodeId: string;
  edgeId?: string;
  title: string;
  detail: string;
}

export interface SDFlowScenario {
  id: string;
  name: string;
  kind: 'read' | 'write' | 'realtime';
  steps: SDFlowStep[];
}

export interface SDCapacityInput {
  dau: number; // Daily Active Users
  actionsPerUserPerDay: number; // Total reads + writes per active user
  readToWriteRatio: number; // e.g., 10 means 10 reads per 1 write (10:1)
  peakMultiplier: number; // e.g., 3x average traffic at peak
  avgPayloadKb: number; // Average API / metadata record size (KB)
  mediaWritePct: number; // % of write ops uploading binary media (0-100)
  avgMediaMb: number; // Average media file size (MB)
  retentionYears: number; // Storage retention horizon
  replicationFactor: number; // e.g., 3x copies for durability
  cacheHitRatioPct: number; // e.g., 80% served from Redis/CDN
  hotSetPct: number; // e.g., 20% daily data kept in cache (80/20 rule)
  qpsPerServer: number; // Capacity per stateless API instance
}

export interface SDCapacityMetrics {
  totalOpsPerDay: number;
  avgQps: number;
  readQps: number;
  writeQps: number;
  peakQps: number;
  peakReadQps: number;
  peakWriteQps: number;
  originReadQps: number; // After cache hit ratio
  dailyMetadataGb: number;
  dailyMediaTb: number;
  totalDailyStorageTb: number;
  retentionRawTb: number;
  retentionReplicatedTb: number;
  ingressMbps: number;
  egressMbps: number;
  cacheRamGb: number;
  estimatedApiServers: number;
  estimatedDbShards: number;
  alerts: Array<{ severity: 'info' | 'warn' | 'critical'; message: string }>;
}

export interface SDEndpoint {
  id: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'WS';
  path: string;
  summary: string;
  auth: 'JWT' | 'Public' | 'API Key' | 'mTLS' | 'Token WS';
  idempotent: boolean;
  pagination?: string;
  rateLimit?: string;
  requestSample?: string;
  responseSample?: string;
}

export interface SDColumn {
  name: string;
  type: string;
  key?: 'PK' | 'FK' | 'UK' | 'IDX';
  note?: string;
}

export interface SDDataTable {
  id: string;
  name: string;
  engine: string;
  storageType: 'SQL' | 'NoSQL' | 'Search' | 'Cache' | 'Object';
  consistency: 'Strong (ACID)' | 'Eventual' | 'Session / Causal';
  partitionKey: string;
  estRowBytes: number;
  indexes: string[];
  columns: SDColumn[];
  concurrencyNote?: string;
}

export type SDScalingCategory =
  | 'spof'
  | 'concurrency'
  | 'sharding'
  | 'observability'
  | 'security'
  | 'rollout';

export interface SDScalingItem {
  id: string;
  category: SDScalingCategory;
  title: string;
  symptom: string;
  mitigation: string;
  severity: 'critical' | 'high' | 'medium';
  mitigated: boolean;
  videoSec?: number;
}

export interface SDTradeoff {
  id: string;
  topic: string;
  chosen: string;
  rejected: string;
  rationale: string;
  sacrificed: string;
  videoSec?: number;
}

export interface SDRequirementItem {
  id: string;
  text: string;
  priority: 'P0' | 'P1' | 'P2';
  done: boolean;
}

export interface SDNonFunctionalTargets {
  availabilitySla: string;
  latencyP99Ms: number;
  consistencyModel: string;
  durability: string;
  architectureStyle: 'Monolithe Modulaire' | 'Microservices Pragmatiques' | 'Microservices Complets' | 'Event-Driven';
  checkpointQuestion: string;
  checkpointValidated: boolean;
}

export interface SDVideoChapter {
  sec: number;
  time: string;
  section: 'intro' | 'framework' | 'spotify' | 'booking' | 'whatsapp' | 'outro';
  title: string;
  stepHint?: 1 | 2 | 3 | 4 | 5;
}

export interface SystemDesignBlueprint {
  id: string;
  name: string;
  subtitle: string;
  domainTag: string;
  sourceLabel: string;
  videoStartSec: number;
  interviewDurationMin: 45 | 60;
  prompt: string;
  usersAndPlatforms: string;
  functionalReqs: SDRequirementItem[];
  outOfScope: string[];
  nonFunctional: SDNonFunctionalTargets;
  capacity: SDCapacityInput;
  nodes: SDNode[];
  edges: SDEdge[];
  flows: SDFlowScenario[];
  endpoints: SDEndpoint[];
  tables: SDDataTable[];
  scalingItems: SDScalingItem[];
  tradeoffs: SDTradeoff[];
  extensions10x: string[];
  notes: string;
}

export interface SDRubricDimension {
  key: 'communication' | 'structure' | 'judgment' | 'depth' | 'time';
  label: string;
  score: number; // 0-100
  hint: string;
}

export interface SDAuditFinding {
  id: string;
  severity: 'error' | 'warning' | 'info';
  step: 1 | 2 | 3 | 4 | 5;
  title: string;
  detail: string;
  videoSec?: number;
  nodeId?: string;
}

export interface SDAuditReport {
  overallScore: number;
  level: 'SENIOR READY' | 'SOLID MID-LEVEL' | 'À STRUCTURER';
  status: 'IN SYNC' | 'ATTENTION';
  spofNodeIds: string[];
  dimensions: SDRubricDimension[];
  findings: SDAuditFinding[];
}
