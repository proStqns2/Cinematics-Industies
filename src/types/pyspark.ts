/**
 * Apache Spark™ / PySpark Studio domain types (https://spark.apache.org/).
 * Supports user-authored datasets, DataFrame / ANSI Spark SQL notebooks,
 * visual DAG pipelines, Catalyst optimization plans, MLlib estimators,
 * and Spark Web UI cluster simulations.
 */

export type SparkDataType =
  | 'string'
  | 'integer'
  | 'long'
  | 'double'
  | 'boolean'
  | 'timestamp';

export interface SparkSchemaField {
  name: string;
  type: SparkDataType;
  nullable: boolean;
  description?: string;
}

export type SparkCellValue = string | number | boolean | null;
export type SparkRow = Record<string, SparkCellValue>;

export interface SparkDataset {
  id: string;
  name: string; // valid SQL view name, e.g. my_telemetry
  description: string;
  sourceKind: 'custom' | 'csv' | 'json' | 'kinematics_live' | 'system_design_live';
  schema: SparkSchemaField[];
  rows: SparkRow[];
  createdAt: string;
  updatedAt: string;
}

export type PipelineNodeCategory =
  | 'source'
  | 'transform'
  | 'aggregate'
  | 'combine'
  | 'ml'
  | 'streaming'
  | 'sink';

export type PipelineNodeKind =
  | 'source_table'
  | 'source_csv'
  | 'source_json'
  | 'source_kafka'
  | 'source_kinematics'
  | 'select'
  | 'filter'
  | 'with_column'
  | 'drop_duplicates'
  | 'fillna'
  | 'rename'
  | 'sort'
  | 'limit'
  | 'repartition'
  | 'cache'
  | 'group_by'
  | 'window'
  | 'join'
  | 'union'
  | 'ml_kmeans'
  | 'ml_regression'
  | 'ml_anomaly'
  | 'stream_watermark'
  | 'sink_parquet'
  | 'sink_delta'
  | 'sink_console'
  | 'sink_dwh';

export interface SparkAggSpec {
  id: string;
  column: string;
  func: 'count' | 'sum' | 'avg' | 'min' | 'max' | 'stddev' | 'countDistinct' | 'p95';
  alias: string;
}

export interface SparkWindowSpec {
  partitionBy: string[];
  orderBy: string;
  orderDir: 'asc' | 'desc';
  func: 'row_number' | 'rank' | 'dense_rank' | 'lag' | 'lead' | 'avg' | 'sum';
  targetColumn: string;
  outputColumn: string;
  offset?: number;
}

export interface PipelineNodeConfig {
  // Source
  datasetName?: string;
  path?: string;
  delimiter?: string;
  header?: boolean;
  kafkaServers?: string;
  kafkaTopic?: string;
  // Select / Drop
  columns?: string[];
  // Filter
  condition?: string; // e.g. "vel_mm_s > 120 AND temp_c < 80"
  // WithColumn
  newColumn?: string;
  expression?: string; // e.g. "round(abs(torque_nm * omega_rad_s), 2)"
  // DropDuplicates
  subset?: string[];
  // FillNA
  fillValue?: string;
  fillColumns?: string[];
  // Rename
  renameFrom?: string;
  renameTo?: string;
  // Sort
  orderBy?: string;
  orderDir?: 'asc' | 'desc';
  // Limit
  limitCount?: number;
  // Repartition
  numPartitions?: number;
  partitionCols?: string[];
  coalesceOnly?: boolean;
  // GroupBy
  groupByCols?: string[];
  aggregations?: SparkAggSpec[];
  // Window
  windowSpec?: SparkWindowSpec;
  // Join
  joinType?: 'inner' | 'left' | 'right' | 'full' | 'left_semi' | 'left_anti';
  joinLeftKey?: string;
  joinRightKey?: string;
  broadcastRight?: boolean;
  // MLlib
  featureCols?: string[];
  labelCol?: string;
  kClusters?: number;
  outputPredCol?: string;
  zThreshold?: number;
  standardize?: boolean;
  // Streaming
  eventTimeCol?: string;
  watermarkDelay?: string;
  windowDuration?: string;
  // Sink
  sinkPath?: string;
  sinkMode?: 'overwrite' | 'append' | 'errorIfExists' | 'ignore';
  sinkPartitionBy?: string[];
  compression?: 'snappy' | 'zstd' | 'gzip' | 'none';
}

export interface PipelineNode {
  id: string;
  kind: PipelineNodeKind;
  label: string;
  x: number;
  y: number;
  config: PipelineNodeConfig;
}

export interface PipelineEdge {
  id: string;
  from: string;
  to: string;
  port?: 'left' | 'right' | 'in';
}

export interface SparkPipeline {
  id: string;
  name: string;
  description: string;
  nodes: PipelineNode[];
  edges: PipelineEdge[];
  updatedAt: string;
}

export interface CatalystPlan {
  parsedLogical: string[];
  analyzedLogical: string[];
  optimizedLogical: string[];
  physicalPlan: string[];
  optimizationsApplied: string[];
  hasShuffle: boolean;
  shuffleStages: number;
  broadcastJoins: number;
}

export interface ColumnProfile {
  name: string;
  type: SparkDataType;
  count: number;
  nullCount: number;
  distinctCount: number;
  min?: number | string;
  max?: number | string;
  mean?: number;
  stddev?: number;
  sampleValues: string[];
}

export interface MLExecutionMetrics {
  kind: 'kmeans' | 'regression' | 'anomaly';
  summary: string;
  metrics: Record<string, number | string>;
  featureWeights?: Array<{ feature: string; value: number }>;
  clusterCounts?: Array<{ cluster: number; count: number; sharePct: number }>;
}

export interface SparkExecutionResult {
  ok: boolean;
  error?: string;
  outputTable?: {
    name: string;
    schema: SparkSchemaField[];
    rows: SparkRow[];
    totalRows: number;
  };
  stdout: string[];
  printSchemaText?: string;
  catalystPlan?: CatalystPlan;
  profiles?: ColumnProfile[];
  mlMetrics?: MLExecutionMetrics;
  durationMs: number;
  createdViews?: string[];
}

export type NotebookCellLanguage = 'pyspark' | 'sql' | 'markdown';

export interface NotebookCell {
  id: string;
  title: string;
  language: NotebookCellLanguage;
  code: string;
  executionCount: number | null;
  lastResult?: SparkExecutionResult;
}

export interface SparkClusterParams {
  appName: string;
  masterMode: 'local[*]' | 'standalone' | 'yarn' | 'k8s';
  executors: number;
  coresPerExecutor: number;
  memoryPerExecutorGb: number;
  driverMemoryGb: number;
  shufflePartitions: number;
  dataSizeGb: number;
  avgRowBytes: number;
  storageFormat: 'parquet' | 'delta' | 'orc' | 'json' | 'csv';
  compression: 'zstd' | 'snappy' | 'gzip' | 'none';
  aqeEnabled: boolean;
  skewFactor: number; // 1.0 = uniform, 5.0 = severe hot-key skew
  broadcastThresholdMb: number;
  joinRightTableMb: number;
  cacheRatio: number; // 0..1
  streamingEnabled: boolean;
  streamingTriggerSec: number;
}

export interface SimulatedSparkStage {
  stageId: number;
  name: string;
  operators: string[];
  tasks: number;
  inputMb: number;
  shuffleReadMb: number;
  shuffleWriteMb: number;
  spillDiskMb: number;
  medianTaskMs: number;
  p95TaskMs: number;
  maxTaskMs: number;
  stageDurationSec: number;
  gcPct: number;
  isSkewed: boolean;
  isBroadcast: boolean;
  taskHistogram: Array<{ bucketLabel: string; count: number; isStraggler: boolean }>;
}

export interface TuningRecommendation {
  id: string;
  severity: 'info' | 'warn' | 'critical';
  title: string;
  detail: string;
  configSnippet: string;
  estimatedGainPct: number;
}

export interface ClusterSimulationReport {
  totalCores: number;
  totalExecutorMemoryGb: number;
  executionPoolGb: number;
  storagePoolGb: number;
  estimatedRowsMillions: number;
  onDiskSizeGb: number;
  effectivePartitions: number;
  stages: SimulatedSparkStage[];
  totalDurationSec: number;
  durationWithoutAqeSec: number;
  aqeSpeedupFactor: number;
  totalShuffleGb: number;
  totalSpillGb: number;
  oomRisk: 'low' | 'medium' | 'high';
  estimatedCostUsd: number;
  throughputMbPerSec: number;
  recommendations: TuningRecommendation[];
  streamingBatchUtilPct?: number;
}

export interface PipelineNodeCatalogItem {
  kind: PipelineNodeKind;
  category: PipelineNodeCategory;
  label: string;
  shortLabel: string;
  pysparkApi: string;
  description: string;
  color: string;
  inputs: number; // 0 for source, 1 for unary, 2 for binary (join/union)
  outputs: number; // 0 for sink, 1 otherwise
  defaultConfig: PipelineNodeConfig;
}
