/**
 * Genuine In-Browser Apache Spark™ / PySpark Execution Engine.
 *
 * Evaluates:
 *  - User-authored datasets (inline schema/cells, CSV/JSON parsing, live ISO 3952
 *    mechanism sweeps, live System Design trace generation)
 *  - Chained PySpark DataFrame API: select, filter/where, withColumn, drop,
 *    withColumnRenamed, distinct, dropDuplicates, dropna, fillna, groupBy().agg(),
 *    orderBy/sort, limit, join (inner/left/right/full/semi/anti), union, repartition,
 *    coalesce, cache, summary/describe, printSchema, explain, count, show,
 *    createOrReplaceTempView
 *  - ANSI Spark SQL: SELECT ... FROM ... [JOIN ...] [WHERE ...] [GROUP BY ...]
 *    [HAVING ...] [ORDER BY ...] [LIMIT ...], WITH cte AS (...), SHOW TABLES, DESCRIBE
 *  - Window functions: row_number, rank, dense_rank, lag, lead, avg, sum
 *  - MLlib operators: KMeans (Lloyd's algorithm), OLS LinearRegression (RMSE/R²),
 *    Z-Score Anomaly Detector, StandardScaler
 *  - Catalyst 4-stage query plan (Parsed → Analyzed → Optimized → Physical)
 *  - Visual DAG pipeline executor (topological node-by-node intermediate DataFrames)
 */

import type { MechaProject } from '../types/mecha';
import type { SystemDesignBlueprint } from '../types/systemDesign';
import type {
  CatalystPlan,
  ColumnProfile,
  MLExecutionMetrics,
  PipelineNode,
  PipelineNodeCatalogItem,
  SparkAggSpec,
  SparkCellValue,
  SparkDataType,
  SparkDataset,
  SparkExecutionResult,
  SparkPipeline,
  SparkRow,
  SparkSchemaField,
  SparkWindowSpec,
} from '../types/pyspark';
import { solveKinematics } from './kinematicEngine';
import { topoSortPipeline } from './pysparkCodegen';

// ============================================================================
// 1. PIPELINE NODE CATALOG (27 PySpark operators across 7 categories)
// ============================================================================

export const PIPELINE_NODE_CATALOG: PipelineNodeCatalogItem[] = [
  // SOURCES
  {
    kind: 'source_table',
    category: 'source',
    label: 'Table / Dataset',
    shortLabel: 'Table',
    pysparkApi: 'spark.table(name)',
    description: 'Charge une de vos tables personnalisées ou vues SQL.',
    color: '#00F5D4',
    inputs: 0,
    outputs: 1,
    defaultConfig: { datasetName: '' },
  },
  {
    kind: 'source_csv',
    category: 'source',
    label: 'Lecture CSV',
    shortLabel: 'CSV',
    pysparkApi: 'spark.read.csv(path)',
    description: 'Ingestion CSV avec en-tête et inférence de schéma.',
    color: '#06B6D4',
    inputs: 0,
    outputs: 1,
    defaultConfig: { path: './data/custom.csv', header: true, delimiter: ',', datasetName: '' },
  },
  {
    kind: 'source_json',
    category: 'source',
    label: 'Lecture JSON',
    shortLabel: 'JSON',
    pysparkApi: 'spark.read.json(path)',
    description: 'Ingestion JSON multi-lignes ou NDJSON.',
    color: '#0EA5E9',
    inputs: 0,
    outputs: 1,
    defaultConfig: { path: './data/events.json', datasetName: '' },
  },
  {
    kind: 'source_kafka',
    category: 'source',
    label: 'Stream Kafka',
    shortLabel: 'Kafka',
    pysparkApi: 'spark.readStream.format("kafka")',
    description: 'Flux Structured Streaming depuis un topic Apache Kafka.',
    color: '#38BDF8',
    inputs: 0,
    outputs: 1,
    defaultConfig: { kafkaServers: 'localhost:9092', kafkaTopic: 'telemetry-live', datasetName: '' },
  },
  {
    kind: 'source_kinematics',
    category: 'source',
    label: 'Mécanisme ISO Live',
    shortLabel: 'ISO Live',
    pysparkApi: 'spark.createDataFrame(sweep)',
    description: 'Extrait en direct la télémétrie de votre schéma cinématique actif.',
    color: '#2DD4BF',
    inputs: 0,
    outputs: 1,
    defaultConfig: { path: './exports/kinematic_telemetry.json' },
  },

  // TRANSFORMATIONS
  {
    kind: 'select',
    category: 'transform',
    label: 'Select Colonnes',
    shortLabel: 'Select',
    pysparkApi: 'df.select(*cols)',
    description: 'Projection / sous-ensemble de colonnes (projection pruning).',
    color: '#6366F1',
    inputs: 1,
    outputs: 1,
    defaultConfig: { columns: [] },
  },
  {
    kind: 'filter',
    category: 'transform',
    label: 'Filter / Where',
    shortLabel: 'Filter',
    pysparkApi: 'df.filter(expr)',
    description: 'Filtre booléen SQL (predicate pushdown). Ex: vel_mm_s > 40.',
    color: '#818CF8',
    inputs: 1,
    outputs: 1,
    defaultConfig: { condition: '1 = 1' },
  },
  {
    kind: 'with_column',
    category: 'transform',
    label: 'WithColumn (Expr)',
    shortLabel: 'WithCol',
    pysparkApi: 'df.withColumn(name, expr)',
    description: 'Calcule une nouvelle colonne par formule arithmétique/texte.',
    color: '#8B5CF6',
    inputs: 1,
    outputs: 1,
    defaultConfig: { newColumn: 'new_metric', expression: '0' },
  },
  {
    kind: 'rename',
    category: 'transform',
    label: 'Renommer Colonne',
    shortLabel: 'Rename',
    pysparkApi: 'df.withColumnRenamed(a, b)',
    description: 'Renomme une colonne du schéma.',
    color: '#A78BFA',
    inputs: 1,
    outputs: 1,
    defaultConfig: { renameFrom: '', renameTo: '' },
  },
  {
    kind: 'drop_duplicates',
    category: 'transform',
    label: 'DropDuplicates',
    shortLabel: 'Distinct',
    pysparkApi: 'df.dropDuplicates(subset)',
    description: 'Supprime les doublons sur tout ou partie des colonnes.',
    color: '#7C3AED',
    inputs: 1,
    outputs: 1,
    defaultConfig: { subset: [] },
  },
  {
    kind: 'fillna',
    category: 'transform',
    label: 'Fill NA / Nulls',
    shortLabel: 'FillNA',
    pysparkApi: 'df.na.fill(val)',
    description: 'Remplace les valeurs nulles par une constante.',
    color: '#6D28D9',
    inputs: 1,
    outputs: 1,
    defaultConfig: { fillValue: '0', fillColumns: [] },
  },
  {
    kind: 'sort',
    category: 'transform',
    label: 'OrderBy / Sort',
    shortLabel: 'Sort',
    pysparkApi: 'df.orderBy(col)',
    description: 'Trie les lignes en ordre croissant ou décroissant.',
    color: '#4F46E5',
    inputs: 1,
    outputs: 1,
    defaultConfig: { orderBy: '', orderDir: 'desc' },
  },
  {
    kind: 'limit',
    category: 'transform',
    label: 'Limit (Top N)',
    shortLabel: 'Limit',
    pysparkApi: 'df.limit(n)',
    description: 'Conserve les N premières lignes.',
    color: '#4338CA',
    inputs: 1,
    outputs: 1,
    defaultConfig: { limitCount: 50 },
  },
  {
    kind: 'repartition',
    category: 'transform',
    label: 'Repartition / Coalesce',
    shortLabel: 'Part.',
    pysparkApi: 'df.repartition(n, cols)',
    description: 'Rééquilibre les partitions (ou coalesce sans shuffle).',
    color: '#64748B',
    inputs: 1,
    outputs: 1,
    defaultConfig: { numPartitions: 8, partitionCols: [], coalesceOnly: false },
  },
  {
    kind: 'cache',
    category: 'transform',
    label: 'Cache / Persist',
    shortLabel: 'Cache',
    pysparkApi: 'df.cache()',
    description: 'Mémorise le DataFrame en RAM exécuteur (MEMORY_AND_DISK).',
    color: '#0D9488',
    inputs: 1,
    outputs: 1,
    defaultConfig: {},
  },

  // AGGREGATE & WINDOW
  {
    kind: 'group_by',
    category: 'aggregate',
    label: 'GroupBy + Agg',
    shortLabel: 'GroupBy',
    pysparkApi: 'df.groupBy(*k).agg(...)',
    description: 'Agrégations distribuées (count, sum, avg, min, max, stddev, p95).',
    color: '#F59E0B',
    inputs: 1,
    outputs: 1,
    defaultConfig: {
      groupByCols: [],
      aggregations: [{ id: 'a1', column: '*', func: 'count', alias: 'row_count' }],
    },
  },
  {
    kind: 'window',
    category: 'aggregate',
    label: 'Window Function',
    shortLabel: 'Window',
    pysparkApi: 'F.fn().over(Window...)',
    description: 'Fenêtres analytiques : row_number, rank, lag, lead, avg, sum.',
    color: '#D97706',
    inputs: 1,
    outputs: 1,
    defaultConfig: {
      windowSpec: {
        partitionBy: [],
        orderBy: '',
        orderDir: 'asc',
        func: 'row_number',
        targetColumn: '',
        outputColumn: 'row_num',
        offset: 1,
      },
    },
  },

  // COMBINE
  {
    kind: 'join',
    category: 'combine',
    label: 'Join (2 entrées)',
    shortLabel: 'Join',
    pysparkApi: 'left.join(right, on, how)',
    description: 'Jointure inner/left/right/full/semi/anti avec option F.broadcast().',
    color: '#EC4899',
    inputs: 2,
    outputs: 1,
    defaultConfig: { joinType: 'inner', joinLeftKey: '', joinRightKey: '', broadcastRight: false },
  },
  {
    kind: 'union',
    category: 'combine',
    label: 'UnionByName',
    shortLabel: 'Union',
    pysparkApi: 'df1.unionByName(df2)',
    description: 'Concatène deux DataFrames en alignant les noms de colonnes.',
    color: '#DB2777',
    inputs: 2,
    outputs: 1,
    defaultConfig: {},
  },

  // MLlib
  {
    kind: 'ml_kmeans',
    category: 'ml',
    label: 'MLlib K-Means',
    shortLabel: 'KMeans',
    pysparkApi: 'pyspark.ml.clustering.KMeans',
    description: 'Clustering K-Means (Lloyd) avec StandardScaler automatique.',
    color: '#10B981',
    inputs: 1,
    outputs: 1,
    defaultConfig: { featureCols: [], kClusters: 3, outputPredCol: 'cluster_id', standardize: true },
  },
  {
    kind: 'ml_regression',
    category: 'ml',
    label: 'MLlib Regression',
    shortLabel: 'LinReg',
    pysparkApi: 'pyspark.ml.regression.LinearRegression',
    description: 'Régression linéaire OLS (calcul RMSE & R² en temps réel).',
    color: '#059669',
    inputs: 1,
    outputs: 1,
    defaultConfig: { featureCols: [], labelCol: '', outputPredCol: 'prediction' },
  },
  {
    kind: 'ml_anomaly',
    category: 'ml',
    label: 'Détecteur Anomalies',
    shortLabel: 'Z-Score',
    pysparkApi: 'z_score >= threshold',
    description: 'Détection d’anomalies statistiques par score Z distribué.',
    color: '#14B8A6',
    inputs: 1,
    outputs: 1,
    defaultConfig: { featureCols: [], zThreshold: 2.0 },
  },

  // STREAMING
  {
    kind: 'stream_watermark',
    category: 'streaming',
    label: 'Watermark Stream',
    shortLabel: 'Watermark',
    pysparkApi: 'df.withWatermark(col, delay)',
    description: 'Gestion des événements tardifs (Structured Streaming).',
    color: '#0284C7',
    inputs: 1,
    outputs: 1,
    defaultConfig: { eventTimeCol: 'event_time', watermarkDelay: '10 seconds', windowDuration: '5 seconds' },
  },

  // SINKS
  {
    kind: 'sink_parquet',
    category: 'sink',
    label: 'Sortie Parquet',
    shortLabel: 'Parquet',
    pysparkApi: 'df.write.parquet(path)',
    description: 'Écriture colonnaire compressée (Zstd/Snappy/Gzip).',
    color: '#F97316',
    inputs: 1,
    outputs: 0,
    defaultConfig: { sinkPath: './spark_warehouse/out_parquet', sinkMode: 'overwrite', compression: 'zstd', sinkPartitionBy: [] },
  },
  {
    kind: 'sink_delta',
    category: 'sink',
    label: 'Sortie Delta Lake',
    shortLabel: 'Delta',
    pysparkApi: 'df.write.format("delta")',
    description: 'Table ACID Lakehouse avec time-travel et compaction.',
    color: '#EA580C',
    inputs: 1,
    outputs: 0,
    defaultConfig: { sinkPath: './spark_warehouse/out_delta', sinkMode: 'overwrite', compression: 'zstd', sinkPartitionBy: [] },
  },
  {
    kind: 'sink_dwh',
    category: 'sink',
    label: 'Sortie Data Warehouse',
    shortLabel: 'DWH',
    pysparkApi: 'df.write.saveAsTable(mart)',
    description: 'Alimente un Data Mart OLAP (compatible System Design Sim 5).',
    color: '#E11D48',
    inputs: 1,
    outputs: 0,
    defaultConfig: { sinkPath: './spark_warehouse/dwh_mart', sinkMode: 'overwrite', compression: 'snappy', sinkPartitionBy: [] },
  },
  {
    kind: 'sink_console',
    category: 'sink',
    label: 'Aperçu Console',
    shortLabel: 'Show()',
    pysparkApi: 'df.show(truncate=False)',
    description: 'Affiche le schéma et les résultats dans le terminal.',
    color: '#94A3B8',
    inputs: 1,
    outputs: 0,
    defaultConfig: {},
  },
];

export function getCatalogItem(kind: PipelineNode['kind']): PipelineNodeCatalogItem {
  return PIPELINE_NODE_CATALOG.find((c) => c.kind === kind) ?? PIPELINE_NODE_CATALOG[0];
}

// ============================================================================
// 2. SCHEMA INFERENCE, CSV/JSON PARSING & LIVE PROJECT BRIDGES
// ============================================================================

export function coerceValue(raw: string, type: SparkDataType): SparkCellValue {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed.toLowerCase() === 'null' || trimmed.toLowerCase() === 'none' || trimmed.toLowerCase() === 'nan') {
    return null;
  }
  if (type === 'boolean') {
    if (trimmed.toLowerCase() === 'true' || trimmed === '1') return true;
    if (trimmed.toLowerCase() === 'false' || trimmed === '0') return false;
    return null;
  }
  if (type === 'integer' || type === 'long') {
    const n = Number(trimmed);
    return Number.isFinite(n) ? Math.round(n) : null;
  }
  if (type === 'double') {
    const n = Number(trimmed.replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  return raw;
}

export function inferSchemaFromRows(rows: SparkRow[], preferredOrder?: string[]): SparkSchemaField[] {
  const keysSet = new Set<string>(preferredOrder ?? []);
  for (const r of rows.slice(0, 200)) {
    for (const k of Object.keys(r)) keysSet.add(k);
  }
  const fields: SparkSchemaField[] = [];
  for (const name of keysSet) {
    let nullable = false;
    let hasString = false;
    let hasDouble = false;
    let hasInt = false;
    let hasBool = false;
    let hasTimestamp = false;
    let seen = 0;

    for (const r of rows.slice(0, 200)) {
      const v = r[name];
      if (v === null || v === undefined || v === '') {
        nullable = true;
        continue;
      }
      seen++;
      if (typeof v === 'boolean') hasBool = true;
      else if (typeof v === 'number') {
        if (Number.isInteger(v)) hasInt = true;
        else hasDouble = true;
      } else {
        const s = String(v).trim();
        if (/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2})/.test(s)) hasTimestamp = true;
        else hasString = true;
      }
    }

    let type: SparkDataType = 'string';
    if (seen === 0 || hasString) type = 'string';
    else if (hasTimestamp) type = 'timestamp';
    else if (hasDouble) type = 'double';
    else if (hasInt) type = 'integer';
    else if (hasBool) type = 'boolean';

    fields.push({ name, type, nullable: nullable || seen === 0 });
  }
  return fields;
}

export function parseCsvToDataset(
  name: string,
  csvText: string,
  delimiter = ','
): SparkDataset {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);
  const now = new Date().toISOString();
  if (lines.length === 0) {
    return {
      id: `ds-${Date.now()}`,
      name: sanitizeTableName(name),
      description: 'Dataset CSV vide',
      sourceKind: 'csv',
      schema: [{ name: 'id', type: 'integer', nullable: false }],
      rows: [],
      createdAt: now,
      updatedAt: now,
    };
  }

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitLine(lines[0]).map((h, i) => sanitizeTableName(h || `col_${i + 1}`));
  const rawRows: SparkRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const parts = splitLine(lines[i]);
    const row: SparkRow = {};
    headers.forEach((h, idx) => {
      const s = (parts[idx] ?? '').trim();
      if (s === '' || s.toLowerCase() === 'null') row[h] = null;
      else if (s.toLowerCase() === 'true') row[h] = true;
      else if (s.toLowerCase() === 'false') row[h] = false;
      else if (/^-?\d+(\.\d+)?$/.test(s)) row[h] = Number(s);
      else row[h] = s;
    });
    rawRows.push(row);
  }

  const schema = inferSchemaFromRows(rawRows, headers);
  return {
    id: `ds-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: sanitizeTableName(name),
    description: `Importé depuis CSV (${rawRows.length} lignes, ${schema.length} colonnes)`,
    sourceKind: 'csv',
    schema,
    rows: rawRows,
    createdAt: now,
    updatedAt: now,
  };
}

export function parseJsonToDataset(name: string, jsonText: string): SparkDataset {
  const trimmed = jsonText.trim();
  let parsed: unknown;
  if (trimmed.startsWith('[')) {
    parsed = JSON.parse(trimmed);
  } else {
    // Try NDJSON (one JSON object per line)
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length > 1) {
      parsed = lines.map((l) => JSON.parse(l));
    } else {
      const one = JSON.parse(trimmed);
      parsed = Array.isArray(one) ? one : [one];
    }
  }
  const arr = Array.isArray(parsed) ? parsed : [];
  const rows: SparkRow[] = arr
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object' && !Array.isArray(item))
    .map((obj) => {
      const row: SparkRow = {};
      for (const [k, v] of Object.entries(obj)) {
        const key = sanitizeTableName(k);
        if (v === null || v === undefined) row[key] = null;
        else if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') row[key] = v;
        else row[key] = JSON.stringify(v);
      }
      return row;
    });

  const schema = inferSchemaFromRows(rows);
  const now = new Date().toISOString();
  return {
    id: `ds-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: sanitizeTableName(name),
    description: `Importé depuis JSON (${rows.length} lignes, ${schema.length} colonnes)`,
    sourceKind: 'json',
    schema: schema.length > 0 ? schema : [{ name: 'value', type: 'string', nullable: true }],
    rows,
    createdAt: now,
    updatedAt: now,
  };
}

export function sanitizeTableName(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return 'my_table';
  return /^[0-9]/.test(cleaned) ? `t_${cleaned}` : cleaned;
}

/**
 * Extract live kinematic sweep telemetry directly from the user's active
 * ISO 3952 mechanism (works for both custom user-created and demo mechanisms!).
 */
export function buildKinematicSweepDataset(
  project: MechaProject,
  steps = 24
): SparkDataset {
  const param = project.kinematics.inputParam;
  const n = Math.max(6, Math.min(90, steps));
  const rows: SparkRow[] = [];
  const dt = 0.04;
  const prevPos = new Map<string, { x: number; y: number; z: number }>();
  const prevVel = new Map<string, number>();

  for (let i = 0; i < n; i++) {
    const frac = n === 1 ? 0 : i / (n - 1);
    const val = param.min + frac * (param.max - param.min);
    const snap = solveKinematics(project, val);
    const tMs = i * Math.round(dt * 1000);

    for (const rj of snap.joints) {
      const def = project.joints.find((j) => j.id === rj.id);
      const prev = prevPos.get(rj.id);
      const dist = prev
        ? Math.hypot(rj.pos.x - prev.x, rj.pos.y - prev.y, rj.pos.z - prev.z)
        : 0;
      const vel = Number((i === 0 ? 0 : dist / dt).toFixed(2));
      const pv = prevVel.get(rj.id) ?? vel;
      const acc = Number((i <= 1 ? 0 : (vel - pv) / dt).toFixed(2));
      const omega = Number((((param.max - param.min) / (n * dt)) * (Math.PI / 180)).toFixed(3));
      const reactionN = Number((18 + Math.abs(acc) * 0.045 + vel * 0.08).toFixed(2));
      const torqueNm = Number(((reactionN * 0.032) + (Math.sin(frac * Math.PI * 4) * 0.35)).toFixed(3));
      const tempC = Number((28 + vel * 0.038 + Math.abs(torqueNm) * 2.1 + (i === Math.floor(n * 0.7) && rj.id === snap.joints[1]?.id ? 24 : 0)).toFixed(2));

      prevPos.set(rj.id, { ...rj.pos });
      prevVel.set(rj.id, vel);

      rows.push({
        step: i,
        timestamp_ms: tMs,
        input_val: Number(val.toFixed(2)),
        joint_id: rj.id,
        joint_type: def?.type ?? rj.type,
        solid_1: def?.solid1 ?? 'S0',
        solid_2: def?.solid2 ?? 'S1',
        ddl: def?.ddl ?? 1,
        pos_x_mm: Number(rj.pos.x.toFixed(2)),
        pos_y_mm: Number(rj.pos.y.toFixed(2)),
        pos_z_mm: Number(rj.pos.z.toFixed(2)),
        vel_mm_s: vel,
        acc_mm_s2: acc,
        omega_rad_s: omega,
        reaction_force_n: reactionN,
        torque_nm: torqueNm,
        temp_c: tempC,
      });
    }
  }

  const now = new Date().toISOString();
  const tName = sanitizeTableName(`${project.name.slice(0, 18)}_telemetry`);
  return {
    id: `ds-kin-${project.id}-${Date.now()}`,
    name: tName || 'kinematic_telemetry',
    description: `Télémétrie live extraite de « ${project.name} » (${n} pas × ${project.joints.length} liaisons)`,
    sourceKind: 'kinematics_live',
    schema: [
      { name: 'step', type: 'integer', nullable: false },
      { name: 'timestamp_ms', type: 'long', nullable: false },
      { name: 'input_val', type: 'double', nullable: false },
      { name: 'joint_id', type: 'string', nullable: false },
      { name: 'joint_type', type: 'string', nullable: false },
      { name: 'solid_1', type: 'string', nullable: false },
      { name: 'solid_2', type: 'string', nullable: false },
      { name: 'ddl', type: 'integer', nullable: false },
      { name: 'pos_x_mm', type: 'double', nullable: false },
      { name: 'pos_y_mm', type: 'double', nullable: false },
      { name: 'pos_z_mm', type: 'double', nullable: false },
      { name: 'vel_mm_s', type: 'double', nullable: false },
      { name: 'acc_mm_s2', type: 'double', nullable: false },
      { name: 'omega_rad_s', type: 'double', nullable: false },
      { name: 'reaction_force_n', type: 'double', nullable: false },
      { name: 'torque_nm', type: 'double', nullable: false },
      { name: 'temp_c', type: 'double', nullable: false },
    ],
    rows,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Extract the structural ISO 3952 joints catalog of the active project
 * (great for practicing PySpark `.join()` with telemetry!).
 */
export function buildProjectJointsDataset(project: MechaProject): SparkDataset {
  const now = new Date().toISOString();
  const rows: SparkRow[] = project.joints.map((j) => ({
    joint_id: j.id,
    joint_name: j.name,
    joint_type: j.type,
    center: j.centerLabel,
    solid_1: j.solid1,
    solid_2: j.solid2,
    axis: j.axis,
    ddl: j.ddl,
    static_unknowns: Math.max(0, 6 - j.ddl),
    confidence: j.confidence,
  }));
  return {
    id: `ds-joints-${project.id}-${Date.now()}`,
    name: 'iso_joints_ref',
    description: `Référentiel des ${rows.length} liaisons ISO 3952 de « ${project.name} »`,
    sourceKind: 'kinematics_live',
    schema: [
      { name: 'joint_id', type: 'string', nullable: false },
      { name: 'joint_name', type: 'string', nullable: false },
      { name: 'joint_type', type: 'string', nullable: false },
      { name: 'center', type: 'string', nullable: false },
      { name: 'solid_1', type: 'string', nullable: false },
      { name: 'solid_2', type: 'string', nullable: false },
      { name: 'axis', type: 'string', nullable: false },
      { name: 'ddl', type: 'integer', nullable: false },
      { name: 'static_unknowns', type: 'integer', nullable: false },
      { name: 'confidence', type: 'integer', nullable: false },
    ],
    rows,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Generate realistic distributed trace rows from a System Design Blueprint.
 */
export function buildSystemDesignTracesDataset(
  bp: SystemDesignBlueprint,
  rowCount = 60
): SparkDataset {
  const rows: SparkRow[] = [];
  const edges = bp.edges.length > 0 ? bp.edges : [];
  const nodeMap = new Map(bp.nodes.map((n) => [n.id, n]));
  const regions = ['eu-west-1', 'us-east-1', 'eu-central-1'];
  // Deterministic PRNG for clean repeatable results
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < rowCount; i++) {
    const edge = edges.length > 0 ? edges[i % edges.length] : null;
    const src = edge ? nodeMap.get(edge.from) : bp.nodes[0];
    const tgt = edge ? nodeMap.get(edge.to) : bp.nodes[1] ?? bp.nodes[0];
    const kind = tgt?.kind ?? 'service';
    const isCache = kind === 'cache' || kind === 'cdn';
    const cacheHit = isCache ? rand() < 0.82 : false;
    const baseLat = isCache
      ? cacheHit ? 2.1 : 34
      : kind === 'sql_db' || kind === 'nosql_db' || kind === 'search'
        ? 22
        : kind === 'queue'
          ? 7.5
          : 14;
    const spike = rand() < 0.07 ? 140 + rand() * 190 : 0;
    const latency = Number((baseLat + rand() * baseLat * 0.9 + spike).toFixed(2));
    // Skew shard_0 deliberately so users can spot hot shards in Spark SQL!
    const shard = rand() < 0.45 ? 'shard_0' : `shard_${1 + Math.floor(rand() * 5)}`;
    const status = spike > 230 ? 503 : rand() < 0.04 ? 429 : 200;
    const minute = String(Math.floor(i / 2) % 60).padStart(2, '0');
    const sec = String((i * 7) % 60).padStart(2, '0');

    rows.push({
      trace_id: `tr_${String(1000 + Math.floor(i / 2))}`,
      event_time: `2026-12-05T14:${minute}:${sec}Z`,
      source_node: src?.label ?? 'Client',
      target_node: tgt?.label ?? 'API',
      node_kind: kind,
      protocol: edge?.protocol ?? 'HTTPS',
      shard_key: shard,
      region: regions[i % regions.length],
      latency_ms: latency,
      payload_kb: Number((1.2 + rand() * 48).toFixed(1)),
      cache_hit: cacheHit,
      status_code: status,
    });
  }

  const now = new Date().toISOString();
  return {
    id: `ds-sd-${bp.id}-${Date.now()}`,
    name: 'system_design_traces',
    description: `Traces distribuées générées depuis « ${bp.name} » (${rows.length} spans)`,
    sourceKind: 'system_design_live',
    schema: [
      { name: 'trace_id', type: 'string', nullable: false },
      { name: 'event_time', type: 'timestamp', nullable: false },
      { name: 'source_node', type: 'string', nullable: false },
      { name: 'target_node', type: 'string', nullable: false },
      { name: 'node_kind', type: 'string', nullable: false },
      { name: 'protocol', type: 'string', nullable: false },
      { name: 'shard_key', type: 'string', nullable: false },
      { name: 'region', type: 'string', nullable: false },
      { name: 'latency_ms', type: 'double', nullable: false },
      { name: 'payload_kb', type: 'double', nullable: false },
      { name: 'cache_hit', type: 'boolean', nullable: false },
      { name: 'status_code', type: 'integer', nullable: false },
    ],
    rows,
    createdAt: now,
    updatedAt: now,
  };
}

// ============================================================================
// 3. SAFE EXPRESSION EVALUATOR FOR FILTER & WITHCOLUMN
// ============================================================================

function toNum(v: SparkCellValue | undefined): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : NaN;
  }
  return NaN;
}

export function evaluateRowExpression(exprRaw: string, row: SparkRow): SparkCellValue {
  let expr = exprRaw.trim();
  if (!expr) return null;

  // Handle CASE WHEN ... THEN ... ELSE ... END
  const caseMatch = expr.match(/^CASE\s+WHEN\s+(.+?)\s+THEN\s+(.+?)\s+ELSE\s+(.+?)\s+END$/i);
  if (caseMatch) {
    const cond = evaluateRowCondition(caseMatch[1], row);
    return evaluateRowExpression(cond ? caseMatch[2] : caseMatch[3], row);
  }

  // Handle PySpark F.when(cond, a).otherwise(b)
  const whenMatch = expr.match(/^(?:F\.)?when\((.+?),\s*(.+?)\)\.otherwise\((.+)\)$/i);
  if (whenMatch) {
    const cond = evaluateRowCondition(whenMatch[1], row);
    return evaluateRowExpression(cond ? whenMatch[2] : whenMatch[3], row);
  }

  // Strip F.lit(...) / F.col("...")
  expr = expr.replace(/(?:F\.)?col\(\s*['"`]([^'"`]+)['"`]\s*\)/g, '$1');
  expr = expr.replace(/(?:F\.)?lit\(\s*(['"`][^'"`]*['"`]|-?\d+(?:\.\d+)?|True|False|true|false)\s*\)/g, '$1');
  expr = expr.replace(/\bF\.([a-zA-Z_]\w*)\(/g, '$1(');

  // Direct string literal
  if (/^(['"])(.*)\1$/.test(expr)) {
    return expr.slice(1, -1);
  }
  // Direct boolean/null/number
  if (/^(true|false)$/i.test(expr)) return expr.toLowerCase() === 'true';
  if (/^(null|none)$/i.test(expr)) return null;
  if (/^-?\d+(\.\d+)?$/.test(expr)) return Number(expr);
  // Direct column lookup
  if (Object.prototype.hasOwnProperty.call(row, expr)) {
    return row[expr] ?? null;
  }

  // Build safe sandboxed JS expression supporting Spark SQL scalar functions
  const safeHelpers = {
    abs: (x: unknown) => Math.abs(Number(x)),
    round: (x: unknown, d = 0) => {
      const f = Math.pow(10, Number(d));
      return Math.round(Number(x) * f) / f;
    },
    floor: (x: unknown) => Math.floor(Number(x)),
    ceil: (x: unknown) => Math.ceil(Number(x)),
    sqrt: (x: unknown) => Math.sqrt(Math.max(0, Number(x))),
    pow: (a: unknown, b: unknown) => Math.pow(Number(a), Number(b)),
    log: (x: unknown) => Math.log(Math.max(1e-9, Number(x))),
    sin: (x: unknown) => Math.sin(Number(x)),
    cos: (x: unknown) => Math.cos(Number(x)),
    upper: (x: unknown) => (x == null ? null : String(x).toUpperCase()),
    lower: (x: unknown) => (x == null ? null : String(x).toLowerCase()),
    trim: (x: unknown) => (x == null ? null : String(x).trim()),
    length: (x: unknown) => (x == null ? 0 : String(x).length),
    concat: (...args: unknown[]) => args.map((a) => (a == null ? '' : String(a))).join(''),
    concat_ws: (sep: unknown, ...args: unknown[]) =>
      args.filter((a) => a != null).map(String).join(String(sep)),
    coalesce: (...args: unknown[]) => args.find((a) => a !== null && a !== undefined) ?? null,
    greatest: (...args: unknown[]) => Math.max(...args.map((a) => Number(a))),
    least: (...args: unknown[]) => Math.min(...args.map((a) => Number(a))),
    ifnull: (a: unknown, b: unknown) => (a == null ? b : a),
    substring: (s: unknown, start: number, len?: number) =>
      s == null ? null : String(s).substr(Math.max(0, Number(start) - 1), len),
  };

  // Reject dangerous JS tokens before evaluating arithmetic formula
  if (/\b(window|document|globalThis|process|require|import|eval|Function|constructor|prototype|__proto__|fetch|XMLHttpRequest)\b/.test(expr)) {
    return null;
  }

  // Normalize SQL equality / logical tokens safely outside string literals
  const jsExpr = expr
    .replace(/\bAND\b/gi, '&&')
    .replace(/\bOR\b/gi, '||')
    .replace(/\bNOT\b/gi, '!')
    .replace(/\bTrue\b/g, 'true')
    .replace(/\bFalse\b/g, 'false')
    .replace(/\bNone\b/g, 'null')
    .replace(/<>/g, '!=')
    .replace(/(?<![=!<>])=(?!=)/g, '==')
    .replace(/`([^`]+)`/g, '$1');

  try {
    const keys = [...Object.keys(safeHelpers), ...Object.keys(row)];
    const vals = [...Object.values(safeHelpers), ...Object.values(row)];
    // eslint-disable-next-line no-new-func
    const fn = new Function(...keys, `"use strict"; return (${jsExpr});`);
    const out = fn(...vals);
    if (out === undefined || (typeof out === 'number' && !Number.isFinite(out))) return null;
    if (typeof out === 'number') return Number(out.toFixed(6));
    if (typeof out === 'string' || typeof out === 'boolean' || out === null) return out;
    return String(out);
  } catch {
    return null;
  }
}

export function evaluateRowCondition(condRaw: string, row: SparkRow): boolean {
  let cond = condRaw.trim();
  if (!cond || cond === '1 = 1' || cond === '1=1' || cond.toLowerCase() === 'true') return true;

  // Handle simple IS NOT NULL / IS NULL
  cond = cond.replace(
    /([a-zA-Z_]\w*)\s+IS\s+NOT\s+NULL/gi,
    '($1 !== null && $1 !== undefined)'
  );
  cond = cond.replace(
    /([a-zA-Z_]\w*)\s+IS\s+NULL/gi,
    '($1 === null || $1 === undefined)'
  );
  // Handle SQL LIKE 'foo%'
  cond = cond.replace(
    /([a-zA-Z_]\w*)\s+I?LIKE\s+['"]([^'"]*)['"]/gi,
    (_, col: string, pat: string) => {
      const rx = pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
      return `new RegExp("^${rx}$", "i").test(String(${col} ?? ""))`;
    }
  );
  // Handle SQL IN (...)
  cond = cond.replace(
    /([a-zA-Z_]\w*)\s+IN\s*\(([^)]+)\)/gi,
    (_, col: string, items: string) => `([${items}].includes(${col}))`
  );
  // Handle BETWEEN a AND b
  cond = cond.replace(
    /([a-zA-Z_]\w*)\s+BETWEEN\s+([^\s]+)\s+AND\s+([^\s)]+)/gi,
    (_, col: string, a: string, b: string) => `(${col} >= ${a} && ${col} <= ${b})`
  );
  // Handle PySpark bitwise operators & / | on parenthesized comparisons
  cond = cond.replace(/\)\s*&\s*\(/g, ') && (').replace(/\)\s*\|\s*\(/g, ') || (');

  const res = evaluateRowExpression(cond, row);
  return Boolean(res);
}

// ============================================================================
// 4. CORE DATAFRAME OPERATIONS, WINDOWS & MLLIB
// ============================================================================

export function formatPrintSchema(schema: SparkSchemaField[]): string {
  const lines = ['root'];
  for (const f of schema) {
    lines.push(` |-- ${f.name}: ${f.type} (nullable = ${f.nullable})`);
  }
  return lines.join('\n');
}

export function profileDataFrame(schema: SparkSchemaField[], rows: SparkRow[]): ColumnProfile[] {
  return schema.map((f) => {
    let nullCount = 0;
    const distinct = new Set<string>();
    const nums: number[] = [];
    const samples: string[] = [];

    for (const r of rows) {
      const v = r[f.name];
      if (v === null || v === undefined || v === '') {
        nullCount++;
        continue;
      }
      const s = String(v);
      distinct.add(s);
      if (samples.length < 4 && !samples.includes(s)) samples.push(s);
      if (f.type === 'integer' || f.type === 'long' || f.type === 'double') {
        const n = Number(v);
        if (Number.isFinite(n)) nums.push(n);
      }
    }

    if (nums.length > 0) {
      const min = Math.min(...nums);
      const max = Math.max(...nums);
      const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
      const variance = nums.reduce((a, b) => a + (b - mean) ** 2, 0) / nums.length;
      return {
        name: f.name,
        type: f.type,
        count: rows.length - nullCount,
        nullCount,
        distinctCount: distinct.size,
        min: Number(min.toFixed(3)),
        max: Number(max.toFixed(3)),
        mean: Number(mean.toFixed(3)),
        stddev: Number(Math.sqrt(variance).toFixed(3)),
        sampleValues: samples,
      };
    }

    const sortedStr = [...distinct].sort();
    return {
      name: f.name,
      type: f.type,
      count: rows.length - nullCount,
      nullCount,
      distinctCount: distinct.size,
      min: sortedStr[0],
      max: sortedStr[sortedStr.length - 1],
      sampleValues: samples,
    };
  });
}

function computeAgg(values: SparkCellValue[], func: SparkAggSpec['func']): SparkCellValue {
  if (func === 'count') {
    return values.filter((v) => v !== null && v !== undefined).length;
  }
  if (func === 'countDistinct') {
    return new Set(values.filter((v) => v !== null && v !== undefined).map(String)).size;
  }
  const nums = values.map(toNum).filter((n) => Number.isFinite(n));
  if (nums.length === 0) {
    if (func === 'min' || func === 'max') {
      const strs = values.filter((v) => v != null).map(String).sort();
      return func === 'min' ? (strs[0] ?? null) : (strs[strs.length - 1] ?? null);
    }
    return null;
  }
  if (func === 'sum') return Number(nums.reduce((a, b) => a + b, 0).toFixed(4));
  if (func === 'avg') return Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(4));
  if (func === 'min') return Number(Math.min(...nums).toFixed(4));
  if (func === 'max') return Number(Math.max(...nums).toFixed(4));
  if (func === 'stddev') {
    const mu = nums.reduce((a, b) => a + b, 0) / nums.length;
    const v = nums.reduce((a, b) => a + (b - mu) ** 2, 0) / nums.length;
    return Number(Math.sqrt(v).toFixed(4));
  }
  if (func === 'p95') {
    const sorted = [...nums].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.floor(0.95 * (sorted.length - 1)));
    return Number(sorted[idx].toFixed(4));
  }
  return null;
}

export function applyGroupByAgg(
  rows: SparkRow[],
  groupByCols: string[],
  aggs: SparkAggSpec[]
): SparkRow[] {
  const effectiveAggs: SparkAggSpec[] =
    aggs.length > 0 ? aggs : [{ id: 'cnt', column: '*', func: 'count', alias: 'count' }];

  const groups = new Map<string, { keyVals: SparkRow; items: SparkRow[] }>();
  for (const r of rows) {
    const keyVals: SparkRow = {};
    const keyParts: string[] = [];
    for (const c of groupByCols) {
      const v = r[c] ?? null;
      keyVals[c] = v;
      keyParts.push(String(v));
    }
    const gKey = groupByCols.length === 0 ? '__ALL__' : keyParts.join('\u0001');
    let g = groups.get(gKey);
    if (!g) {
      g = { keyVals, items: [] };
      groups.set(gKey, g);
    }
    g.items.push(r);
  }

  if (groups.size === 0 && groupByCols.length === 0) {
    const empty: SparkRow = {};
    for (const a of effectiveAggs) {
      empty[a.alias || `${a.func}_${a.column}`] = a.func === 'count' ? 0 : null;
    }
    return [empty];
  }

  const out: SparkRow[] = [];
  for (const { keyVals, items } of groups.values()) {
    const row: SparkRow = { ...keyVals };
    for (const a of effectiveAggs) {
      const alias = a.alias || `${a.func}_${a.column === '*' ? 'rows' : a.column}`;
      if (a.func === 'count' && (a.column === '*' || a.column === '' || a.column === '1')) {
        row[alias] = items.length;
      } else {
        row[alias] = computeAgg(items.map((it) => it[a.column] ?? null), a.func);
      }
    }
    out.push(row);
  }
  return out;
}

function compareCells(a: SparkCellValue | undefined, b: SparkCellValue | undefined): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  const na = toNum(a);
  const nb = toNum(b);
  if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  return String(a).localeCompare(String(b));
}

export function applyWindowOp(rows: SparkRow[], ws: SparkWindowSpec): SparkRow[] {
  const parts = new Map<string, number[]>();
  rows.forEach((r, idx) => {
    const k = ws.partitionBy.length === 0 ? '__ALL__' : ws.partitionBy.map((c) => String(r[c] ?? '')).join('\u0001');
    const arr = parts.get(k) ?? [];
    arr.push(idx);
    parts.set(k, arr);
  });

  const out: SparkRow[] = rows.map((r) => ({ ...r }));
  const outCol = ws.outputColumn || 'win_val';
  const offset = Math.max(1, ws.offset ?? 1);

  for (const indices of parts.values()) {
    if (ws.orderBy) {
      indices.sort((i, j) => {
        const cmp = compareCells(rows[i][ws.orderBy], rows[j][ws.orderBy]);
        return ws.orderDir === 'desc' ? -cmp : cmp;
      });
    }
    let runSum = 0;
    let dense = 0;
    let prevOrderVal: SparkCellValue | undefined = undefined;
    let lastRank = 1;

    indices.forEach((rowIdx, pos) => {
      const r = rows[rowIdx];
      const curOrd = ws.orderBy ? r[ws.orderBy] : pos;
      if (pos === 0 || curOrd !== prevOrderVal) {
        dense++;
        lastRank = pos + 1;
        prevOrderVal = curOrd;
      }
      const targetNum = toNum(r[ws.targetColumn]);
      if (Number.isFinite(targetNum)) runSum += targetNum;

      if (ws.func === 'row_number') out[rowIdx][outCol] = pos + 1;
      else if (ws.func === 'rank') out[rowIdx][outCol] = lastRank;
      else if (ws.func === 'dense_rank') out[rowIdx][outCol] = dense;
      else if (ws.func === 'lag') {
        out[rowIdx][outCol] = pos - offset >= 0 ? (rows[indices[pos - offset]][ws.targetColumn] ?? null) : null;
      } else if (ws.func === 'lead') {
        out[rowIdx][outCol] =
          pos + offset < indices.length ? (rows[indices[pos + offset]][ws.targetColumn] ?? null) : null;
      } else if (ws.func === 'sum') {
        out[rowIdx][outCol] = Number(runSum.toFixed(4));
      } else if (ws.func === 'avg') {
        out[rowIdx][outCol] = Number((runSum / (pos + 1)).toFixed(4));
      }
    });
  }
  return out;
}

export function applyJoinOp(
  left: SparkRow[],
  right: SparkRow[],
  leftKey: string,
  rightKey: string,
  how: 'inner' | 'left' | 'right' | 'full' | 'left_semi' | 'left_anti' = 'inner'
): SparkRow[] {
  const rk = rightKey || leftKey;
  if (!leftKey || !rk) return left;

  const rightIndex = new Map<string, SparkRow[]>();
  right.forEach((r) => {
    const k = String(r[rk] ?? '');
    const arr = rightIndex.get(k) ?? [];
    arr.push(r);
    rightIndex.set(k, arr);
  });

  const rightCols = right.length > 0 ? Object.keys(right[0]) : [];
  const leftCols = left.length > 0 ? Object.keys(left[0]) : [];
  const matchedRightKeys = new Set<string>();
  const out: SparkRow[] = [];

  const mergeRows = (l: SparkRow | null, r: SparkRow | null): SparkRow => {
    const m: SparkRow = {};
    for (const c of leftCols) m[c] = l ? (l[c] ?? null) : null;
    for (const c of rightCols) {
      if (c === rk && leftKey === rk && l) continue;
      const targetName = Object.prototype.hasOwnProperty.call(m, c) ? `right_${c}` : c;
      m[targetName] = r ? (r[c] ?? null) : null;
    }
    return m;
  };

  for (const l of left) {
    const k = String(l[leftKey] ?? '');
    const matches = rightIndex.get(k) ?? [];
    if (how === 'left_semi') {
      if (matches.length > 0) out.push({ ...l });
      continue;
    }
    if (how === 'left_anti') {
      if (matches.length === 0) out.push({ ...l });
      continue;
    }
    if (matches.length > 0) {
      matchedRightKeys.add(k);
      for (const r of matches) out.push(mergeRows(l, r));
    } else if (how === 'left' || how === 'full') {
      out.push(mergeRows(l, null));
    }
  }

  if (how === 'right' || how === 'full') {
    for (const r of right) {
      const k = String(r[rk] ?? '');
      if (!matchedRightKeys.has(k)) {
        out.push(mergeRows(null, r));
      }
    }
  }
  return out;
}

/** Real Lloyd's K-Means clustering with optional z-score standardization. */
function runKMeansML(
  rows: SparkRow[],
  featureCols: string[],
  kReq: number,
  outCol: string,
  standardize = true
): { rows: SparkRow[]; metrics: MLExecutionMetrics } {
  const numCols = featureCols.length > 0
    ? featureCols
    : inferSchemaFromRows(rows)
        .filter((f) => f.type === 'double' || f.type === 'integer' || f.type === 'long')
        .map((f) => f.name)
        .slice(0, 3);

  if (rows.length === 0 || numCols.length === 0) {
    return {
      rows,
      metrics: { kind: 'kmeans', summary: 'Aucune colonne numérique sélectionnée.', metrics: {} },
    };
  }

  const k = Math.max(2, Math.min(Math.round(kReq), rows.length, 10));
  const rawVecs = rows.map((r) => numCols.map((c) => {
    const n = toNum(r[c]);
    return Number.isFinite(n) ? n : 0;
  }));

  const means = numCols.map((_, j) => rawVecs.reduce((a, v) => a + v[j], 0) / rawVecs.length);
  const stds = numCols.map((_, j) => {
    const vr = rawVecs.reduce((a, v) => a + (v[j] - means[j]) ** 2, 0) / rawVecs.length;
    return Math.max(Math.sqrt(vr), 1e-6);
  });

  const vecs = standardize
    ? rawVecs.map((v) => v.map((x, j) => (x - means[j]) / stds[j]))
    : rawVecs;

  // Deterministic k-means++ style evenly spaced initialization
  const centroids: number[][] = [];
  for (let c = 0; c < k; c++) {
    const idx = Math.floor((c / k) * vecs.length);
    centroids.push([...vecs[idx]]);
  }

  const assign = new Array<number>(vecs.length).fill(0);
  let iterations = 0;
  for (let it = 0; it < 25; it++) {
    iterations = it + 1;
    let changed = false;
    for (let i = 0; i < vecs.length; i++) {
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        let d = 0;
        for (let j = 0; j < numCols.length; j++) d += (vecs[i][j] - centroids[c][j]) ** 2;
        if (d < bestD) {
          bestD = d;
          bestC = c;
        }
      }
      if (assign[i] !== bestC) {
        assign[i] = bestC;
        changed = true;
      }
    }
    if (!changed) break;
    const sums = Array.from({ length: k }, () => new Array<number>(numCols.length).fill(0));
    const cnts = new Array<number>(k).fill(0);
    for (let i = 0; i < vecs.length; i++) {
      const c = assign[i];
      cnts[c]++;
      for (let j = 0; j < numCols.length; j++) sums[c][j] += vecs[i][j];
    }
    for (let c = 0; c < k; c++) {
      if (cnts[c] > 0) {
        for (let j = 0; j < numCols.length; j++) centroids[c][j] = sums[c][j] / cnts[c];
      }
    }
  }

  let wcss = 0;
  const counts = new Array<number>(k).fill(0);
  for (let i = 0; i < vecs.length; i++) {
    const c = assign[i];
    counts[c]++;
    for (let j = 0; j < numCols.length; j++) wcss += (vecs[i][j] - centroids[c][j]) ** 2;
  }

  const outRows = rows.map((r, i) => ({ ...r, [outCol]: assign[i] }));
  return {
    rows: outRows,
    metrics: {
      kind: 'kmeans',
      summary: `KMeans (k=${k}) convergé en ${iterations} itérations sur [${numCols.join(', ')}].`,
      metrics: {
        k,
        iterations,
        wcss_inertia: Number(wcss.toFixed(3)),
        features: numCols.length,
        standardized: standardize ? 'StandardScaler' : 'Raw',
      },
      clusterCounts: counts.map((count, cluster) => ({
        cluster,
        count,
        sharePct: Number(((count / rows.length) * 100).toFixed(1)),
      })),
    },
  };
}

/** Real OLS multiple linear regression solved via Gauss-Jordan normal equations. */
function runLinearRegressionML(
  rows: SparkRow[],
  featureCols: string[],
  labelCol: string,
  outCol: string
): { rows: SparkRow[]; metrics: MLExecutionMetrics } {
  const numericSchema = inferSchemaFromRows(rows)
    .filter((f) => f.type === 'double' || f.type === 'integer' || f.type === 'long')
    .map((f) => f.name);
  const label = labelCol && numericSchema.includes(labelCol)
    ? labelCol
    : numericSchema[numericSchema.length - 1];
  const feats = (featureCols.length > 0 ? featureCols : numericSchema.filter((c) => c !== label).slice(0, 3))
    .filter((c) => c !== label);

  if (!label || feats.length === 0 || rows.length < 2) {
    return {
      rows,
      metrics: { kind: 'regression', summary: 'Sélectionnez au moins 1 feature numérique et 1 colonne cible.', metrics: {} },
    };
  }

  const p = feats.length + 1; // + intercept
  const xtx = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const xty = new Array<number>(p).fill(0);
  const X: number[][] = [];
  const y: number[] = [];

  for (const r of rows) {
    const xv = [1, ...feats.map((c) => { const n = toNum(r[c]); return Number.isFinite(n) ? n : 0; })];
    const yv = toNum(r[label]);
    if (!Number.isFinite(yv)) continue;
    X.push(xv);
    y.push(yv);
    for (let i = 0; i < p; i++) {
      xty[i] += xv[i] * yv;
      for (let j = 0; j < p; j++) xtx[i][j] += xv[i] * xv[j];
    }
  }
  // Tiny ridge regularization (1e-6) for numerical stability on collinear user columns
  for (let i = 1; i < p; i++) xtx[i][i] += 1e-6;

  // Gauss-Jordan elimination
  const aug = xtx.map((row, i) => [...row, xty[i]]);
  for (let col = 0; col < p; col++) {
    let pivot = col;
    for (let r = col + 1; r < p; r++) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[pivot][col])) pivot = r;
    }
    [aug[col], aug[pivot]] = [aug[pivot], aug[col]];
    const div = Math.abs(aug[col][col]) < 1e-12 ? 1e-12 : aug[col][col];
    for (let j = col; j <= p; j++) aug[col][j] /= div;
    for (let r = 0; r < p; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      for (let j = col; j <= p; j++) aug[r][j] -= factor * aug[col][j];
    }
  }
  const beta = aug.map((r) => r[p]);

  const yMean = y.reduce((a, b) => a + b, 0) / Math.max(1, y.length);
  let sse = 0;
  let sst = 0;
  const outRows = rows.map((r) => {
    const xv = [1, ...feats.map((c) => { const n = toNum(r[c]); return Number.isFinite(n) ? n : 0; })];
    const pred = xv.reduce((acc, v, j) => acc + v * beta[j], 0);
    const actual = toNum(r[label]);
    if (Number.isFinite(actual)) {
      sse += (actual - pred) ** 2;
      sst += (actual - yMean) ** 2;
    }
    return {
      ...r,
      [outCol]: Number(pred.toFixed(4)),
      residual: Number.isFinite(actual) ? Number((actual - pred).toFixed(4)) : null,
    };
  });

  const rmse = Math.sqrt(sse / Math.max(1, y.length));
  const r2 = sst > 1e-12 ? 1 - sse / sst : 1;

  return {
    rows: outRows,
    metrics: {
      kind: 'regression',
      summary: `LinearRegression OLS : ${label} ~ ${feats.join(' + ')}`,
      metrics: {
        rmse: Number(rmse.toFixed(4)),
        r2: Number(r2.toFixed(4)),
        intercept: Number(beta[0].toFixed(4)),
        samples: y.length,
      },
      featureWeights: feats.map((f, i) => ({ feature: f, value: Number(beta[i + 1].toFixed(4)) })),
    },
  };
}

function runZScoreAnomalyML(
  rows: SparkRow[],
  featureCols: string[],
  zThreshold = 2.0
): { rows: SparkRow[]; metrics: MLExecutionMetrics } {
  const col =
    featureCols[0] ||
    inferSchemaFromRows(rows).find((f) => f.type === 'double' || f.type === 'integer')?.name;
  if (!col || rows.length === 0) {
    return {
      rows,
      metrics: { kind: 'anomaly', summary: 'Aucune colonne numérique trouvée.', metrics: {} },
    };
  }
  const vals = rows.map((r) => toNum(r[col])).filter((n) => Number.isFinite(n));
  const mu = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
  const sigma = Math.max(
    Math.sqrt(vals.reduce((a, b) => a + (b - mu) ** 2, 0) / Math.max(1, vals.length)),
    1e-6
  );

  let anomalies = 0;
  const outRows = rows.map((r) => {
    const v = toNum(r[col]);
    const z = Number.isFinite(v) ? Math.abs(v - mu) / sigma : 0;
    const isAnom = z >= zThreshold;
    if (isAnom) anomalies++;
    return { ...r, z_score: Number(z.toFixed(3)), is_anomaly: isAnom };
  });

  return {
    rows: outRows,
    metrics: {
      kind: 'anomaly',
      summary: `Z-Score sur « ${col} » (seuil ≥ ${zThreshold}σ) : ${anomalies} anomalie(s) détectée(s).`,
      metrics: {
        column: col,
        mean: Number(mu.toFixed(3)),
        stddev: Number(sigma.toFixed(3)),
        threshold_sigma: zThreshold,
        anomalies,
        anomaly_pct: Number(((anomalies / Math.max(1, rows.length)) * 100).toFixed(2)),
      },
    },
  };
}

// ============================================================================
// 5. CATALYST 4-STAGE QUERY PLAN BUILDER
// ============================================================================

export function buildCatalystPlan(ops: string[], tableName: string, cols: string[]): CatalystPlan {
  const parsed = [`UnresolvedRelation [${tableName}]`, ...ops.map((o) => `Unresolved ${o}`)];
  const analyzed = [`Relation ${tableName}[${cols.slice(0, 6).join(', ')}${cols.length > 6 ? ', ...' : ''}]`, ...ops];

  const optimizations: string[] = [];
  const optimized: string[] = [`Relation ${tableName}`];
  const hasFilter = ops.some((o) => o.startsWith('Filter'));
  const hasProject = ops.some((o) => o.startsWith('Project'));
  const hasJoin = ops.some((o) => o.startsWith('Join'));
  const hasBroadcast = ops.some((o) => o.includes('Broadcast'));
  const hasAgg = ops.some((o) => o.startsWith('Aggregate'));
  const hasWindow = ops.some((o) => o.startsWith('Window'));
  const hasSort = ops.some((o) => o.startsWith('Sort'));

  if (hasFilter) {
    optimizations.push('PushDownPredicates (filtre poussé au scan Parquet/Delta)');
    optimized.push(...ops.filter((o) => o.startsWith('Filter')));
  }
  if (hasProject) {
    optimizations.push('ColumnPruning (lecture des seules colonnes requises)');
  }
  optimizations.push('ConstantFolding & CombineFilters');
  for (const o of ops) {
    if (!o.startsWith('Filter')) optimized.push(o);
  }
  if (hasBroadcast) {
    optimizations.push('AutoBroadcastHashJoin (zéro shuffle sur petite table)');
  }
  if (hasAgg || (hasJoin && !hasBroadcast)) {
    optimizations.push('AQE CoalesceShufflePartitions & OptimizeSkewedJoin');
  }

  let shuffleStages = 0;
  let broadcastJoins = 0;
  const physical: string[] = [
    'AdaptiveSparkPlan isFinalPlan=true',
    `+- FileScan [${tableName}] (${cols.length} cols, Batched: true)`,
  ];
  for (const o of ops) {
    if (o.startsWith('Filter')) physical.push(`   +- ${o} [PushedFilter]`);
    else if (o.startsWith('Project')) physical.push(`   +- ${o} [WholeStageCodegen]`);
    else if (o.startsWith('Join')) {
      if (o.includes('Broadcast')) {
        broadcastJoins++;
        physical.push('   +- BroadcastExchange HashedRelationBroadcastMode');
        physical.push(`   +- BroadcastHashJoin (${o})`);
      } else {
        shuffleStages++;
        physical.push('   +- Exchange hashpartitioning(join_key, AQE_coalesced)');
        physical.push(`   +- SortMergeJoin (${o})`);
      }
    } else if (o.startsWith('Aggregate')) {
      shuffleStages++;
      physical.push(`   +- HashAggregate (partial)`);
      physical.push('   +- Exchange hashpartitioning(keys, AQE_coalesced)');
      physical.push(`   +- HashAggregate (final) — ${o}`);
    } else if (o.startsWith('Window')) {
      shuffleStages++;
      physical.push('   +- Exchange hashpartitioning(partition_key)');
      physical.push(`   +- Sort + ${o}`);
    } else if (o.startsWith('Sort')) {
      physical.push(`   +- ${o} (global=true)`);
    } else {
      physical.push(`   +- ${o}`);
    }
  }
  if (hasSort && !hasAgg && !hasJoin) optimizations.push('TakeOrderedAndProject (top-N local heap)');

  return {
    parsedLogical: parsed,
    analyzedLogical: analyzed,
    optimizedLogical: optimized,
    physicalPlan: physical,
    optimizationsApplied: optimizations,
    hasShuffle: shuffleStages > 0,
    shuffleStages,
    broadcastJoins,
  };
}

// ============================================================================
// 6. VISUAL PIPELINE EXECUTOR (NODE-BY-NODE REAL INTERMEDIATE DATAFRAMES)
// ============================================================================

export interface PipelineRunReport {
  ok: boolean;
  error?: string;
  hasCycle: boolean;
  nodeResults: Record<string, SparkExecutionResult>;
  executionOrder: string[];
  totalDurationMs: number;
}

export function executeVisualPipeline(
  pipeline: SparkPipeline,
  datasets: SparkDataset[],
  activeProject?: MechaProject
): PipelineRunReport {
  const t0 = performance.now();
  const { order, hasCycle, parentsOf } = topoSortPipeline(pipeline);
  if (hasCycle) {
    return {
      ok: false,
      hasCycle: true,
      error: 'Cycle détecté dans le DAG ! Un pipeline Apache Spark doit être acyclique (supprimez la boucle).',
      nodeResults: {},
      executionOrder: [],
      totalDurationMs: 0,
    };
  }

  const dsByName = new Map(datasets.map((d) => [d.name.toLowerCase(), d]));
  const nodeResults: Record<string, SparkExecutionResult> = {};
  const nodeOps = new Map<string, string[]>();

  for (const node of order) {
    const nt0 = performance.now();
    const parents = parentsOf.get(node.id) ?? [];
    const p0Res = parents[0] ? nodeResults[parents[0].from] : undefined;
    const p1Res = parents[1] ? nodeResults[parents[1].from] : undefined;
    const prevOps = parents[0] ? [...(nodeOps.get(parents[0].from) ?? [])] : [];
    const c = node.config;

    try {
      let rows: SparkRow[] = p0Res?.outputTable ? p0Res.outputTable.rows.map((r) => ({ ...r })) : [];
      let schema: SparkSchemaField[] = p0Res?.outputTable ? [...p0Res.outputTable.schema] : [];
      const stdout: string[] = [];
      let mlMetrics: MLExecutionMetrics | undefined;
      let baseTable = node.label;

      switch (node.kind) {
        case 'source_table':
        case 'source_csv':
        case 'source_json':
        case 'source_kafka': {
          const picked =
            (c.datasetName && dsByName.get(c.datasetName.toLowerCase())) ||
            datasets[0];
          if (!picked) {
            throw new Error('Aucun dataset disponible. Créez une table dans l’onglet « Datasets » ou importez un CSV/JSON.');
          }
          rows = picked.rows.map((r) => ({ ...r }));
          schema = [...picked.schema];
          baseTable = picked.name;
          stdout.push(`Loaded ${rows.length} rows × ${schema.length} cols from "${picked.name}"`);
          break;
        }
        case 'source_kinematics': {
          if (!activeProject) {
            throw new Error('Aucun mécanisme ISO 3952 actif.');
          }
          const kin = buildKinematicSweepDataset(activeProject, 24);
          rows = kin.rows;
          schema = kin.schema;
          baseTable = kin.name;
          stdout.push(`Extracted ${rows.length} live kinematic samples from "${activeProject.name}"`);
          break;
        }
        case 'select': {
          if (!p0Res?.outputTable) throw new Error('Connectez un nœud source en entrée.');
          const cols = c.columns && c.columns.length > 0 ? c.columns : schema.map((f) => f.name);
          rows = rows.map((r) => {
            const nr: SparkRow = {};
            for (const col of cols) nr[col] = r[col] ?? null;
            return nr;
          });
          schema = cols.map((col) => schema.find((f) => f.name === col) ?? { name: col, type: 'string', nullable: true });
          prevOps.push(`Project [${cols.join(', ')}]`);
          break;
        }
        case 'filter': {
          if (!p0Res?.outputTable) throw new Error('Connectez un nœud en entrée.');
          const cond = (c.condition || '1 = 1').trim();
          const before = rows.length;
          rows = rows.filter((r) => evaluateRowCondition(cond, r));
          prevOps.push(`Filter (${cond})`);
          stdout.push(`Filter kept ${rows.length}/${before} rows`);
          break;
        }
        case 'with_column': {
          if (!p0Res?.outputTable) throw new Error('Connectez un nœud en entrée.');
          const colName = sanitizeTableName(c.newColumn || 'new_col');
          const expr = c.expression || '0';
          rows = rows.map((r) => ({ ...r, [colName]: evaluateRowExpression(expr, r) }));
          schema = inferSchemaFromRows(rows, [...schema.map((f) => f.name), colName]);
          prevOps.push(`Project [..., ${expr} AS ${colName}]`);
          break;
        }
        case 'rename': {
          if (!p0Res?.outputTable) throw new Error('Connectez un nœud en entrée.');
          const from = c.renameFrom?.trim();
          const to = sanitizeTableName(c.renameTo?.trim() || from || 'col');
          if (from && from !== to) {
            rows = rows.map((r) => {
              const nr: SparkRow = {};
              for (const [k, v] of Object.entries(r)) nr[k === from ? to : k] = v;
              return nr;
            });
            schema = schema.map((f) => (f.name === from ? { ...f, name: to } : f));
            prevOps.push(`Project [${from} AS ${to}]`);
          }
          break;
        }
        case 'drop_duplicates': {
          if (!p0Res?.outputTable) throw new Error('Connectez un nœud en entrée.');
          const sub = c.subset && c.subset.length > 0 ? c.subset : schema.map((f) => f.name);
          const seen = new Set<string>();
          const before = rows.length;
          rows = rows.filter((r) => {
            const k = sub.map((col) => String(r[col] ?? '')).join('\u0001');
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          });
          prevOps.push(`Aggregate [dedup: ${sub.join(', ')}]`);
          stdout.push(`Deduplicated ${before} → ${rows.length} rows`);
          break;
        }
        case 'fillna': {
          if (!p0Res?.outputTable) throw new Error('Connectez un nœud en entrée.');
          const targetCols = c.fillColumns && c.fillColumns.length > 0 ? c.fillColumns : schema.map((f) => f.name);
          const rawVal = c.fillValue ?? '0';
          rows = rows.map((r) => {
            const nr = { ...r };
            for (const col of targetCols) {
              if (nr[col] === null || nr[col] === undefined || nr[col] === '') {
                const field = schema.find((f) => f.name === col);
                nr[col] = coerceValue(rawVal, field?.type ?? 'string');
              }
            }
            return nr;
          });
          prevOps.push(`Project [coalesce(${targetCols.slice(0, 3).join(',')}, ${rawVal})]`);
          break;
        }
        case 'sort': {
          if (!p0Res?.outputTable) throw new Error('Connectez un nœud en entrée.');
          const col = c.orderBy || schema[0]?.name;
          if (col) {
            rows.sort((a, b) => {
              const cmp = compareCells(a[col], b[col]);
              return c.orderDir === 'desc' ? -cmp : cmp;
            });
            prevOps.push(`Sort [${col} ${(c.orderDir || 'desc').toUpperCase()}]`);
          }
          break;
        }
        case 'limit': {
          if (!p0Res?.outputTable) throw new Error('Connectez un nœud en entrée.');
          const n = Math.max(1, Math.round(Number(c.limitCount ?? 50)));
          rows = rows.slice(0, n);
          prevOps.push(`GlobalLimit ${n}`);
          break;
        }
        case 'repartition': {
          if (!p0Res?.outputTable) throw new Error('Connectez un nœud en entrée.');
          const n = Math.max(1, Math.round(Number(c.numPartitions ?? 8)));
          prevOps.push(c.coalesceOnly ? `Coalesce(${n})` : `Exchange RoundRobin/Hash(${n})`);
          stdout.push(`${c.coalesceOnly ? 'Coalesced' : 'Repartitioned'} stream into ${n} partitions`);
          break;
        }
        case 'cache': {
          if (!p0Res?.outputTable) throw new Error('Connectez un nœud en entrée.');
          prevOps.push('InMemoryTableScan (MEMORY_AND_DISK)');
          stdout.push(`Cached ${rows.length} rows in executor memory pool`);
          break;
        }
        case 'group_by': {
          if (!p0Res?.outputTable) throw new Error('Connectez un nœud en entrée.');
          const keys = c.groupByCols ?? [];
          const aggs = c.aggregations ?? [];
          rows = applyGroupByAgg(rows, keys, aggs);
          schema = inferSchemaFromRows(rows);
          prevOps.push(`Aggregate [${keys.join(', ') || 'global'}] (${aggs.length} aggs)`);
          stdout.push(`Aggregated into ${rows.length} groups`);
          break;
        }
        case 'window': {
          if (!p0Res?.outputTable) throw new Error('Connectez un nœud en entrée.');
          const ws: SparkWindowSpec = c.windowSpec ?? {
            partitionBy: [],
            orderBy: schema[0]?.name ?? '',
            orderDir: 'asc',
            func: 'row_number',
            targetColumn: schema[0]?.name ?? '',
            outputColumn: 'row_num',
          };
          rows = applyWindowOp(rows, ws);
          schema = inferSchemaFromRows(rows);
          prevOps.push(`Window [${ws.func}(${ws.targetColumn}) OVER (${ws.partitionBy.join(',')})]`);
          break;
        }
        case 'join': {
          if (!p0Res?.outputTable || !p1Res?.outputTable) {
            throw new Error('Le nœud Join requiert 2 connexions en entrée (table gauche + table droite).');
          }
          const lk = c.joinLeftKey || p0Res.outputTable.schema[0]?.name || '';
          const rk = c.joinRightKey || lk;
          const how = c.joinType || 'inner';
          rows = applyJoinOp(p0Res.outputTable.rows, p1Res.outputTable.rows, lk, rk, how);
          schema = inferSchemaFromRows(rows);
          prevOps.push(`Join ${c.broadcastRight ? 'Broadcast ' : ''}${how.toUpperCase()} (${lk}=${rk})`);
          stdout.push(`${how.toUpperCase()} join produced ${rows.length} rows`);
          break;
        }
        case 'union': {
          if (!p0Res?.outputTable || !p1Res?.outputTable) {
            throw new Error('Le nœud Union requiert 2 connexions en entrée.');
          }
          rows = [...p0Res.outputTable.rows, ...p1Res.outputTable.rows];
          schema = inferSchemaFromRows(rows);
          prevOps.push('UnionByName');
          stdout.push(`Union produced ${rows.length} rows`);
          break;
        }
        case 'ml_kmeans': {
          if (!p0Res?.outputTable) throw new Error('Connectez un nœud en entrée.');
          const res = runKMeansML(rows, c.featureCols ?? [], c.kClusters ?? 3, c.outputPredCol || 'cluster_id', c.standardize !== false);
          rows = res.rows;
          mlMetrics = res.metrics;
          schema = inferSchemaFromRows(rows);
          prevOps.push(`MLlib KMeans(k=${c.kClusters ?? 3})`);
          stdout.push(res.metrics.summary);
          break;
        }
        case 'ml_regression': {
          if (!p0Res?.outputTable) throw new Error('Connectez un nœud en entrée.');
          const res = runLinearRegressionML(rows, c.featureCols ?? [], c.labelCol ?? '', c.outputPredCol || 'prediction');
          rows = res.rows;
          mlMetrics = res.metrics;
          schema = inferSchemaFromRows(rows);
          prevOps.push(`MLlib LinearRegression(label=${c.labelCol || 'auto'})`);
          stdout.push(res.metrics.summary);
          break;
        }
        case 'ml_anomaly': {
          if (!p0Res?.outputTable) throw new Error('Connectez un nœud en entrée.');
          const res = runZScoreAnomalyML(rows, c.featureCols ?? [], c.zThreshold ?? 2.0);
          rows = res.rows;
          mlMetrics = res.metrics;
          schema = inferSchemaFromRows(rows);
          prevOps.push(`MLlib ZScoreAnomaly(z>=${c.zThreshold ?? 2.0})`);
          stdout.push(res.metrics.summary);
          break;
        }
        case 'stream_watermark': {
          if (!p0Res?.outputTable) throw new Error('Connectez un nœud en entrée.');
          prevOps.push(`EventTimeWatermark(${c.eventTimeCol || 'event_time'}, ${c.watermarkDelay || '10s'})`);
          stdout.push(`Watermark applied: ${c.watermarkDelay || '10 seconds'}`);
          break;
        }
        case 'sink_parquet':
        case 'sink_delta':
        case 'sink_dwh':
        case 'sink_console': {
          if (!p0Res?.outputTable) throw new Error('Connectez un nœud en entrée.');
          const target = c.sinkPath || 'stdout';
          prevOps.push(`Write(${node.kind.replace('sink_', '').toUpperCase()} -> ${target})`);
          stdout.push(`Ready to commit ${rows.length} rows × ${schema.length} cols → ${target}`);
          break;
        }
      }

      nodeOps.set(node.id, prevOps);
      const catalystPlan = buildCatalystPlan(prevOps, baseTable, schema.map((f) => f.name));
      nodeResults[node.id] = {
        ok: true,
        outputTable: { name: node.label, schema, rows, totalRows: rows.length },
        stdout,
        printSchemaText: formatPrintSchema(schema),
        catalystPlan,
        profiles: profileDataFrame(schema, rows),
        mlMetrics,
        durationMs: Number((performance.now() - nt0).toFixed(2)),
      };
    } catch (err) {
      nodeResults[node.id] = {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        stdout: [],
        durationMs: Number((performance.now() - nt0).toFixed(2)),
      };
    }
  }

  return {
    ok: Object.values(nodeResults).every((r) => r.ok),
    hasCycle: false,
    nodeResults,
    executionOrder: order.map((n) => n.id),
    totalDurationMs: Number((performance.now() - t0).toFixed(2)),
  };
}

// ============================================================================
// 7. ANSI SPARK SQL INTERPRETER
// ============================================================================

function splitTopLevelCommas(s: string): string[] {
  const out: string[] = [];
  let cur = '';
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote) {
      cur += ch;
      if (ch === quote && s[i - 1] !== '\\') quote = null;
    } else if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      cur += ch;
    } else if (ch === '(') {
      depth++;
      cur += ch;
    } else if (ch === ')') {
      depth = Math.max(0, depth - 1);
      cur += ch;
    } else if (ch === ',' && depth === 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export function executeSparkSQL(
  sqlRaw: string,
  catalog: Map<string, SparkDataset>
): SparkExecutionResult {
  const t0 = performance.now();
  const cleaned = sqlRaw
    .replace(/--[^\n]*/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .trim()
    .replace(/;+$/, '')
    .trim();

  if (!cleaned) {
    return { ok: false, error: 'Requête Spark SQL vide.', stdout: [], durationMs: 0 };
  }

  const createdViews: string[] = [];

  // SHOW TABLES
  if (/^SHOW\s+TABLES$/i.test(cleaned)) {
    const rows: SparkRow[] = [...catalog.values()].map((d) => ({
      tableName: d.name,
      source: d.sourceKind,
      columns: d.schema.length,
      rows: d.rows.length,
      description: d.description,
    }));
    const schema = inferSchemaFromRows(rows);
    return {
      ok: true,
      outputTable: { name: 'tables', schema, rows, totalRows: rows.length },
      stdout: [`${rows.length} table(s) enregistrée(s) dans le SparkSession Catalog.`],
      printSchemaText: formatPrintSchema(schema),
      durationMs: Number((performance.now() - t0).toFixed(2)),
    };
  }

  // DESCRIBE table
  const descM = cleaned.match(/^(?:DESCRIBE|DESC)\s+(?:TABLE\s+)?`?([a-zA-Z_]\w*)`?$/i);
  if (descM) {
    const tbl = catalog.get(descM[1].toLowerCase());
    if (!tbl) {
      return {
        ok: false,
        error: `Table ou vue introuvable : "${descM[1]}". Essayez SHOW TABLES.`,
        stdout: [],
        durationMs: 0,
      };
    }
    const rows: SparkRow[] = tbl.schema.map((f) => ({
      col_name: f.name,
      data_type: f.type,
      nullable: f.nullable,
      comment: f.description ?? '',
    }));
    const schema = inferSchemaFromRows(rows);
    return {
      ok: true,
      outputTable: { name: `describe_${tbl.name}`, schema, rows, totalRows: rows.length },
      stdout: [`Schema de ${tbl.name} (${tbl.schema.length} colonnes)`],
      printSchemaText: formatPrintSchema(tbl.schema),
      durationMs: Number((performance.now() - t0).toFixed(2)),
    };
  }

  // CREATE OR REPLACE TEMP VIEW name AS SELECT ...
  let query = cleaned;
  let createViewName: string | null = null;
  const viewM = query.match(/^CREATE\s+(?:OR\s+REPLACE\s+)?(?:TEMP(?:ORARY)?\s+)?VIEW\s+`?([a-zA-Z_]\w*)`?\s+AS\s+([\s\S]+)$/i);
  if (viewM) {
    createViewName = sanitizeTableName(viewM[1]);
    query = viewM[2].trim();
  }

  // Simple CTE support: WITH cte AS (SELECT ...) SELECT ...
  const localCatalog = new Map(catalog);
  const cteM = query.match(/^WITH\s+`?([a-zA-Z_]\w*)`?\s+AS\s*\(([\s\S]+?)\)\s*(SELECT[\s\S]+)$/i);
  if (cteM) {
    const cteName = cteM[1].toLowerCase();
    const subRes = executeSparkSQL(cteM[2], localCatalog);
    if (!subRes.ok || !subRes.outputTable) return subRes;
    const now = new Date().toISOString();
    localCatalog.set(cteName, {
      id: `cte-${cteName}`,
      name: cteName,
      description: 'CTE temp view',
      sourceKind: 'custom',
      schema: subRes.outputTable.schema,
      rows: subRes.outputTable.rows,
      createdAt: now,
      updatedAt: now,
    });
    query = cteM[3].trim();
  }

  // Parse SELECT [DISTINCT] ... FROM tbl [alias] [JOIN ...] [WHERE ...] [GROUP BY ...] [HAVING ...] [ORDER BY ...] [LIMIT n]
  const selM = query.match(
    /^SELECT\s+(DISTINCT\s+)?([\s\S]+?)\s+FROM\s+`?([a-zA-Z_]\w*)`?(?:\s+(?:AS\s+)?(?!WHERE\b|INNER\b|LEFT\b|RIGHT\b|FULL\b|JOIN\b|GROUP\b|ORDER\b|LIMIT\b|HAVING\b)([a-zA-Z_]\w*))?([\s\S]*)$/i
  );
  if (!selM) {
    return {
      ok: false,
      error: 'Syntaxe Spark SQL non reconnue. Format attendu : SELECT ... FROM table [JOIN ...] [WHERE ...] [GROUP BY ...] [ORDER BY ...] [LIMIT n].',
      stdout: [],
      durationMs: 0,
    };
  }

  const isDistinct = Boolean(selM[1]);
  const selectClause = selM[2].trim();
  const tableName = selM[3];
  const baseAlias = selM[4] ?? '';
  let tail = selM[5].trim();

  const ds = localCatalog.get(tableName.toLowerCase());
  if (!ds) {
    const avail = [...localCatalog.keys()].join(', ') || '(aucune table)';
    return {
      ok: false,
      error: `Table ou vue introuvable : "${tableName}". Tables disponibles : ${avail}`,
      stdout: [],
      durationMs: 0,
    };
  }

  const ops: string[] = [];
  let rows: SparkRow[] = ds.rows.map((r) => ({ ...r }));

  // Extract optional JOIN clauses
  const joinRegex = /^(INNER|LEFT|RIGHT|FULL|CROSS)?\s*(?:OUTER\s+)?JOIN\s+`?([a-zA-Z_]\w*)`?(?:\s+(?:AS\s+)?(?!ON\b|USING\b)([a-zA-Z_]\w*))?\s+(?:ON\s+([\s\S]+?)|USING\s*\(([^)]+)\))(?=\s+(?:INNER|LEFT|RIGHT|FULL|CROSS|JOIN|WHERE|GROUP|HAVING|ORDER|LIMIT)\b|$)/i;
  while (true) {
    const jm = tail.match(joinRegex);
    if (!jm) break;
    const howRaw = (jm[1] || 'INNER').toLowerCase();
    const how = (howRaw === 'left' || howRaw === 'right' || howRaw === 'full' ? howRaw : 'inner') as
      | 'inner'
      | 'left'
      | 'right'
      | 'full';
    const rTableName = jm[2];
    const rAlias = jm[3] ?? '';
    const rDs = localCatalog.get(rTableName.toLowerCase());
    if (!rDs) {
      return { ok: false, error: `Table de jointure introuvable : "${rTableName}".`, stdout: [], durationMs: 0 };
    }
    let lk = '';
    let rk = '';
    if (jm[5]) {
      lk = jm[5].trim().replace(/`/g, '');
      rk = lk;
    } else if (jm[4]) {
      const eq = jm[4].match(/([a-zA-Z_]\w*\.)?([a-zA-Z_]\w*)\s*=\s*([a-zA-Z_]\w*\.)?([a-zA-Z_]\w*)/);
      if (eq) {
        lk = eq[2];
        rk = eq[4];
      }
    }
    rows = applyJoinOp(rows, rDs.rows, lk, rk, how);
    if (rAlias) {
      // Remove table alias prefixes from remaining query seamlessly
      const rxR = new RegExp(`\\b${rAlias}\\.`, 'g');
      tail = tail.replace(rxR, '');
    }
    ops.push(`Join ${rDs.rows.length <= 50 ? 'Broadcast ' : ''}${how.toUpperCase()} (${rTableName} ON ${lk}=${rk})`);
    tail = tail.slice(jm[0].length).trim();
  }

  const stripAlias = (s: string) => {
    let out = s.replace(new RegExp(`\\b${tableName}\\.`, 'gi'), '');
    if (baseAlias) out = out.replace(new RegExp(`\\b${baseAlias}\\.`, 'g'), '');
    return out;
  };

  // Extract LIMIT, ORDER BY, HAVING, GROUP BY, WHERE from tail
  let limitN: number | null = null;
  let orderClause = '';
  let havingClause = '';
  let groupClause = '';
  let whereClause = '';

  const limM = tail.match(/\s*LIMIT\s+(\d+)\s*$/i);
  if (limM) {
    limitN = Number(limM[1]);
    tail = tail.slice(0, limM.index).trim();
  }
  const ordM = tail.match(/\bORDER\s+BY\s+([\s\S]+)$/i);
  if (ordM) {
    orderClause = stripAlias(ordM[1].trim());
    tail = tail.slice(0, ordM.index).trim();
  }
  const havM = tail.match(/\bHAVING\s+([\s\S]+)$/i);
  if (havM) {
    havingClause = stripAlias(havM[1].trim());
    tail = tail.slice(0, havM.index).trim();
  }
  const grpM = tail.match(/\bGROUP\s+BY\s+([\s\S]+)$/i);
  if (grpM) {
    groupClause = stripAlias(grpM[1].trim());
    tail = tail.slice(0, grpM.index).trim();
  }
  const whrM = tail.match(/^WHERE\s+([\s\S]+)$/i);
  if (whrM) {
    whereClause = stripAlias(whrM[1].trim());
  }

  // Apply WHERE
  if (whereClause) {
    rows = rows.filter((r) => evaluateRowCondition(whereClause, r));
    ops.push(`Filter (${whereClause})`);
  }

  // Detect SELECT items & aggregates
  const items = splitTopLevelCommas(stripAlias(selectClause));
  const aggRx = /^(?:ROUND\s*\(\s*)?(COUNT|SUM|AVG|MEAN|MIN|MAX|STDDEV|STDDEV_POP|PERCENTILE_APPROX)\s*\(([\s\S]+?)\)(?:\s*,\s*(\d+)\s*\))?$/i;

  const hasAggFn = items.some((it) => {
    const expr = it.replace(/\s+AS\s+`?[a-zA-Z_]\w*`?$/i, '').trim();
    return aggRx.test(expr) && !/\bOVER\s*\(/i.test(expr);
  });

  if (groupClause || hasAggFn) {
    const groupCols = groupClause ? splitTopLevelCommas(groupClause).map((g) => g.replace(/`/g, '').trim()) : [];
    const aggs: SparkAggSpec[] = [];
    const postRound = new Map<string, number>();

    items.forEach((it, idx) => {
      const asM = it.match(/^([\s\S]+?)\s+AS\s+`?([a-zA-Z_]\w*)`?$/i);
      const expr = (asM ? asM[1] : it).trim();
      const alias = (asM ? asM[2] : expr.replace(/[^a-zA-Z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || `col_${idx}`);
      if (groupCols.includes(expr.replace(/`/g, ''))) return;

      const am = expr.match(aggRx);
      if (am) {
        const fnRaw = am[1].toUpperCase();
        const inner = am[2].trim();
        const roundDigits = am[3] !== undefined ? Number(am[3]) : null;
        let func: SparkAggSpec['func'] = 'count';
        let col = inner.replace(/`/g, '');
        if (fnRaw === 'COUNT' && /^DISTINCT\s+/i.test(inner)) {
          func = 'countDistinct';
          col = inner.replace(/^DISTINCT\s+/i, '').trim().replace(/`/g, '');
        } else if (fnRaw === 'COUNT') func = 'count';
        else if (fnRaw === 'SUM') func = 'sum';
        else if (fnRaw === 'AVG' || fnRaw === 'MEAN') func = 'avg';
        else if (fnRaw === 'MIN') func = 'min';
        else if (fnRaw === 'MAX') func = 'max';
        else if (fnRaw === 'STDDEV' || fnRaw === 'STDDEV_POP') func = 'stddev';
        else if (fnRaw === 'PERCENTILE_APPROX') {
          func = 'p95';
          col = inner.split(',')[0].trim().replace(/`/g, '');
        }
        aggs.push({ id: `sa_${idx}`, column: col, func, alias });
        if (roundDigits !== null) postRound.set(alias, roundDigits);
      }
    });

    rows = applyGroupByAgg(rows, groupCols, aggs);
    if (postRound.size > 0) {
      rows = rows.map((r) => {
        const nr = { ...r };
        for (const [k, d] of postRound.entries()) {
          if (typeof nr[k] === 'number') nr[k] = Number((nr[k] as number).toFixed(d));
        }
        return nr;
      });
    }
    ops.push(`Aggregate [${groupCols.join(', ') || 'global'}]`);
    if (havingClause) {
      rows = rows.filter((r) => evaluateRowCondition(havingClause, r));
      ops.push(`Filter HAVING (${havingClause})`);
    }
  } else if (selectClause !== '*') {
    // Handle optional inline Window functions first
    for (const it of items) {
      const wm = it.match(/^(ROW_NUMBER|RANK|DENSE_RANK|LAG|LEAD|AVG|SUM)\s*\(([^)]*)\)\s+OVER\s*\(([\s\S]+?)\)(?:\s+AS\s+`?([a-zA-Z_]\w*)`?)?$/i);
      if (wm) {
        const fn = wm[1].toLowerCase() as SparkWindowSpec['func'];
        const argParts = wm[2].split(',').map((s) => s.trim().replace(/`/g, ''));
        const overBody = wm[3];
        const pM = overBody.match(/PARTITION\s+BY\s+([\s\S]+?)(?=\s+ORDER\s+BY|$)/i);
        const oM = overBody.match(/ORDER\s+BY\s+`?([a-zA-Z_]\w*)`?(?:\s+(ASC|DESC))?/i);
        const outCol = wm[4] || `${fn}_win`;
        rows = applyWindowOp(rows, {
          partitionBy: pM ? pM[1].split(',').map((s) => s.trim().replace(/`/g, '')) : [],
          orderBy: oM ? oM[1] : '',
          orderDir: oM?.[2]?.toLowerCase() === 'desc' ? 'desc' : 'asc',
          func: fn,
          targetColumn: argParts[0] || '',
          outputColumn: outCol,
          offset: argParts[1] ? Number(argParts[1]) : 1,
        });
        ops.push(`Window [${fn} OVER (...)]`);
      }
    }

    rows = rows.map((r) => {
      const nr: SparkRow = {};
      items.forEach((it, idx) => {
        if (it.trim() === '*') {
          Object.assign(nr, r);
          return;
        }
        const wm = it.match(/^(ROW_NUMBER|RANK|DENSE_RANK|LAG|LEAD|AVG|SUM)\s*\([^)]*\)\s+OVER\s*\([\s\S]+?\)(?:\s+AS\s+`?([a-zA-Z_]\w*)`?)?$/i);
        if (wm) {
          const outCol = wm[2] || `${wm[1].toLowerCase()}_win`;
          nr[outCol] = r[outCol] ?? null;
          return;
        }
        const asM = it.match(/^([\s\S]+?)\s+AS\s+`?([a-zA-Z_]\w*)`?$/i);
        const expr = (asM ? asM[1] : it).trim().replace(/^`|`$/g, '');
        const alias = asM ? asM[2] : (Object.prototype.hasOwnProperty.call(r, expr) ? expr : `col_${idx}`);
        nr[alias] = Object.prototype.hasOwnProperty.call(r, expr) ? (r[expr] ?? null) : evaluateRowExpression(expr, r);
      });
      return nr;
    });
    ops.push(`Project [${items.length} exprs]`);
  }

  // Apply DISTINCT
  if (isDistinct) {
    const seen = new Set<string>();
    rows = rows.filter((r) => {
      const k = JSON.stringify(r);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    ops.push('Aggregate [DISTINCT]');
  }

  // Apply ORDER BY
  if (orderClause) {
    const specs = splitTopLevelCommas(orderClause).map((sp) => {
      const m = sp.match(/^`?([a-zA-Z_]\w*)`?(?:\s+(ASC|DESC))?$/i);
      return { col: m ? m[1] : sp.trim(), desc: m?.[2]?.toUpperCase() === 'DESC' };
    });
    rows.sort((a, b) => {
      for (const sp of specs) {
        const cmp = compareCells(a[sp.col], b[sp.col]);
        if (cmp !== 0) return sp.desc ? -cmp : cmp;
      }
      return 0;
    });
    ops.push(`Sort [${orderClause}]`);
  }

  const totalRows = rows.length;
  if (limitN !== null) {
    rows = rows.slice(0, limitN);
    ops.push(`GlobalLimit ${limitN}`);
  }

  const schema = inferSchemaFromRows(rows, rows.length > 0 ? Object.keys(rows[0]) : ds.schema.map((f) => f.name));
  const stdout = [`Query returned ${rows.length} row(s)${limitN !== null && totalRows > limitN ? ` (limited from ${totalRows})` : ''}.`];

  if (createViewName) {
    const now = new Date().toISOString();
    catalog.set(createViewName.toLowerCase(), {
      id: `view-${createViewName}`,
      name: createViewName,
      description: 'Vue temporaire créée par Spark SQL',
      sourceKind: 'custom',
      schema,
      rows,
      createdAt: now,
      updatedAt: now,
    });
    createdViews.push(createViewName);
    stdout.push(`Created temp view "${createViewName}" (${rows.length} rows).`);
  }

  return {
    ok: true,
    outputTable: { name: createViewName ?? tableName, schema, rows, totalRows: rows.length },
    stdout,
    printSchemaText: formatPrintSchema(schema),
    catalystPlan: buildCatalystPlan(ops, tableName, schema.map((f) => f.name)),
    profiles: profileDataFrame(schema, rows),
    durationMs: Number((performance.now() - t0).toFixed(2)),
    createdViews,
  };
}

// ============================================================================
// 8. PYSPARK DATAFRAME CODE INTERPRETER (MULTI-STATEMENT NOTEBOOK CELL)
// ============================================================================

interface DfVar {
  name: string;
  schema: SparkSchemaField[];
  rows: SparkRow[];
  ops: string[];
}

function extractBalancedArgs(src: string, openIdx: number): { args: string; endIdx: number } {
  let depth = 0;
  let quote: string | null = null;
  for (let i = openIdx; i < src.length; i++) {
    const ch = src[i];
    if (quote) {
      if (ch === quote && src[i - 1] !== '\\') quote = null;
    } else if (ch === "'" || ch === '"') {
      if (src.slice(i, i + 3) === ch.repeat(3)) {
        const endTriple = src.indexOf(ch.repeat(3), i + 3);
        if (endTriple !== -1) {
          i = endTriple + 2;
          continue;
        }
      }
      quote = ch;
    } else if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) return { args: src.slice(openIdx + 1, i), endIdx: i };
    }
  }
  return { args: src.slice(openIdx + 1), endIdx: src.length - 1 };
}

function unquote(s: string): string {
  const t = s.trim();
  if ((t.startsWith('"""') && t.endsWith('"""')) || (t.startsWith("'''") && t.endsWith("'''"))) {
    return t.slice(3, -3);
  }
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1);
  }
  return t;
}

function splitPythonStatements(code: string): string[] {
  const rawLines = code.split(/\r?\n/);
  const stmts: string[] = [];
  let buf = '';
  let parenDepth = 0;
  let bracketDepth = 0;
  let inTriple: string | null = null;

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!inTriple && (!trimmed || trimmed.startsWith('#'))) continue;
    // Strip trailing comment if not inside quotes
    let clean = line;
    if (!inTriple) {
      let q: string | null = null;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (!q && (line.slice(i, i + 3) === '"""' || line.slice(i, i + 3) === "'''")) {
          inTriple = line.slice(i, i + 3);
          i += 2;
        } else if (!q && (ch === '"' || ch === "'")) q = ch;
        else if (q && ch === q && line[i - 1] !== '\\') q = null;
        else if (!q && ch === '#') {
          clean = line.slice(0, i);
          break;
        } else if (!q) {
          if (ch === '(') parenDepth++;
          else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
          else if (ch === '[') bracketDepth++;
          else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
        }
      }
    } else {
      const idx = line.indexOf(inTriple);
      if (idx !== -1) {
        inTriple = null;
        for (let i = idx + 3; i < line.length; i++) {
          if (line[i] === '(') parenDepth++;
          else if (line[i] === ')') parenDepth = Math.max(0, parenDepth - 1);
        }
      }
    }

    const cont = clean.trimEnd().endsWith('\\');
    buf += (buf ? '\n' : '') + (cont ? clean.trimEnd().slice(0, -1) : clean);
    if (!cont && !inTriple && parenDepth === 0 && bracketDepth === 0 && buf.trim()) {
      stmts.push(buf.trim());
      buf = '';
    }
  }
  if (buf.trim()) stmts.push(buf.trim());
  return stmts;
}

export function executePySparkCell(
  code: string,
  catalog: Map<string, SparkDataset>
): SparkExecutionResult {
  const t0 = performance.now();
  const stdout: string[] = [];
  const createdViews: string[] = [];
  const vars = new Map<string, DfVar>();
  let lastDf: DfVar | null = null;
  let showSchema = false;
  let showExplain = false;
  let showLimit = 100;
  let lastMl: MLExecutionMetrics | undefined;

  try {
    const stmts = splitPythonStatements(code);
    for (const stmtRaw of stmts) {
      let stmt = stmtRaw.trim();
      // Ignore standard imports and SparkSession boilerplate gracefully
      if (/^(?:from\s+pyspark|import\s+pyspark|spark\s*=\s*\(?\s*SparkSession|spark\.sparkContext|spark\.stop)/.test(stmt)) {
        continue;
      }
      // Handle print(...)
      if (stmt.startsWith('print(') && stmt.endsWith(')')) {
        const inner = stmt.slice(6, -1).trim();
        const cntM = inner.match(/^([a-zA-Z_]\w*)\.count\(\)$/);
        if (cntM && vars.has(cntM[1])) {
          stdout.push(String(vars.get(cntM[1])!.rows.length));
        } else {
          stdout.push(unquote(inner));
        }
        continue;
      }

      // Optional variable assignment: df2 = ...
      let assignTo: string | null = null;
      const assignM = stmt.match(/^([a-zA-Z_]\w*)\s*=\s*([\s\S]+)$/);
      if (assignM) {
        assignTo = assignM[1];
        stmt = assignM[2].trim();
      }
      // Unwrap outer grouping parentheses used in multiline PySpark chains
      while (stmt.startsWith('(') && stmt.endsWith(')')) {
        const b = extractBalancedArgs(stmt, 0);
        if (b.endIdx === stmt.length - 1) stmt = b.args.trim();
        else break;
      }

      // Base expression evaluation
      let cur: DfVar | null = null;
      let cursor = 0;

      const sqlCall = stmt.match(/^spark\.sql\s*\(/);
      const tblCall = stmt.match(/^spark\.(?:table|read\.(?:table|csv|json|parquet))\s*\(/);
      const createDfCall = stmt.match(/^spark\.createDataFrame\s*\(/);
      const kmeansHelper = stmt.match(/^run_kmeans\s*\(/);
      const linregHelper = stmt.match(/^run_linear_regression\s*\(/);
      const anomHelper = stmt.match(/^run_anomaly_zscore\s*\(/);
      const varStart = stmt.match(/^([a-zA-Z_]\w*)/);

      if (sqlCall) {
        const openIdx = stmt.indexOf('(');
        const { args, endIdx } = extractBalancedArgs(stmt, openIdx);
        const sqlStr = unquote(args);
        const res = executeSparkSQL(sqlStr, catalog);
        if (!res.ok || !res.outputTable) throw new Error(res.error || 'Erreur spark.sql()');
        cur = {
          name: res.outputTable.name,
          schema: res.outputTable.schema,
          rows: res.outputTable.rows,
          ops: res.catalystPlan?.analyzedLogical.slice(1) ?? ['SparkSQL'],
        };
        if (res.createdViews) createdViews.push(...res.createdViews);
        stdout.push(...res.stdout);
        cursor = endIdx + 1;
      } else if (tblCall) {
        const openIdx = stmt.indexOf('(');
        const { args, endIdx } = extractBalancedArgs(stmt, openIdx);
        const firstArg = splitTopLevelCommas(args)[0] ?? '';
        const rawRef = unquote(firstArg).replace(/^.*\//, '').replace(/\.(csv|json|parquet)$/i, '');
        const ds = catalog.get(rawRef.toLowerCase()) ?? catalog.get(sanitizeTableName(rawRef));
        if (!ds) {
          throw new Error(
            `Dataset "${unquote(firstArg)}" introuvable. Tables disponibles : ${[...catalog.keys()].join(', ') || '(aucune)'}`
          );
        }
        cur = {
          name: ds.name,
          schema: [...ds.schema],
          rows: ds.rows.map((r) => ({ ...r })),
          ops: [],
        };
        cursor = endIdx + 1;
      } else if (createDfCall) {
        const openIdx = stmt.indexOf('(');
        const { args, endIdx } = extractBalancedArgs(stmt, openIdx);
        const parts = splitTopLevelCommas(args);
        const jsonLike = (parts[0] ?? '[]').replace(/\(/g, '[').replace(/\)/g, ']').replace(/'/g, '"').replace(/\bTrue\b/g, 'true').replace(/\bFalse\b/g, 'false').replace(/\bNone\b/g, 'null');
        const colsLike = parts[1] ? parts[1].replace(/'/g, '"') : '[]';
        const dataArr = JSON.parse(jsonLike) as unknown[];
        const colNames = JSON.parse(colsLike) as string[];
        const rows: SparkRow[] = dataArr.map((item) => {
          if (Array.isArray(item)) {
            const r: SparkRow = {};
            item.forEach((v, idx) => {
              r[colNames[idx] || `_${idx + 1}`] = (v as SparkCellValue) ?? null;
            });
            return r;
          }
          return (item as SparkRow) ?? {};
        });
        cur = {
          name: assignTo || 'created_df',
          schema: inferSchemaFromRows(rows, colNames.length > 0 ? colNames : undefined),
          rows,
          ops: ['LocalTableScan (createDataFrame)'],
        };
        cursor = endIdx + 1;
      } else if (kmeansHelper || linregHelper || anomHelper) {
        const openIdx = stmt.indexOf('(');
        const { args, endIdx } = extractBalancedArgs(stmt, openIdx);
        const parts = splitTopLevelCommas(args);
        const srcName = parts[0]?.trim();
        const src = vars.get(srcName) ?? (catalog.has(srcName.toLowerCase()) ? {
          name: srcName,
          schema: catalog.get(srcName.toLowerCase())!.schema,
          rows: catalog.get(srcName.toLowerCase())!.rows,
          ops: [],
        } : null);
        if (!src) throw new Error(`DataFrame "${srcName}" introuvable pour l’opérateur MLlib.`);
        if (kmeansHelper) {
          const feats = JSON.parse((parts[1] || '[]').replace(/'/g, '"')) as string[];
          const k = Number((parts[2] || '3').replace(/^k\s*=\s*/, ''));
          const r = runKMeansML(src.rows, feats, k, 'cluster_id', true);
          lastMl = r.metrics;
          stdout.push(r.metrics.summary);
          cur = { name: `${src.name}_kmeans`, schema: inferSchemaFromRows(r.rows), rows: r.rows, ops: [...src.ops, `MLlib KMeans(k=${k})`] };
        } else if (linregHelper) {
          const feats = JSON.parse((parts[1] || '[]').replace(/'/g, '"')) as string[];
          const label = unquote((parts[2] || '').replace(/^label\s*=\s*/, ''));
          const r = runLinearRegressionML(src.rows, feats, label, 'prediction');
          lastMl = r.metrics;
          stdout.push(r.metrics.summary);
          cur = { name: `${src.name}_lr`, schema: inferSchemaFromRows(r.rows), rows: r.rows, ops: [...src.ops, `MLlib LinearRegression(${label})`] };
        } else {
          const col = unquote(parts[1] || '');
          const z = Number((parts[2] || '2.0').replace(/^z\s*=\s*/, ''));
          const r = runZScoreAnomalyML(src.rows, col ? [col] : [], z);
          lastMl = r.metrics;
          stdout.push(r.metrics.summary);
          cur = { name: `${src.name}_anom`, schema: inferSchemaFromRows(r.rows), rows: r.rows, ops: [...src.ops, `MLlib ZScore(${col}, ${z})`] };
        }
        cursor = endIdx + 1;
      } else if (varStart && vars.has(varStart[1])) {
        const existing = vars.get(varStart[1])!;
        cur = {
          name: existing.name,
          schema: [...existing.schema],
          rows: existing.rows.map((r) => ({ ...r })),
          ops: [...existing.ops],
        };
        cursor = varStart[1].length;
      } else if (varStart && catalog.has(varStart[1].toLowerCase())) {
        const ds = catalog.get(varStart[1].toLowerCase())!;
        cur = { name: ds.name, schema: [...ds.schema], rows: ds.rows.map((r) => ({ ...r })), ops: [] };
        cursor = varStart[1].length;
      } else {
        throw new Error(`Instruction non supportée : "${stmt.slice(0, 72)}"`);
      }

      // Walk chained `.method(args)` calls
      while (cur && cursor < stmt.length) {
        while (cursor < stmt.length && /\s/.test(stmt[cursor])) cursor++;
        if (cursor >= stmt.length) break;
        if (stmt[cursor] !== '.') break;
        cursor++;
        const mm = stmt.slice(cursor).match(/^([a-zA-Z_]\w*)\s*\(/);
        if (!mm) {
          // handle .na.fill(...)
          if (stmt.slice(cursor).startsWith('na.')) {
            cursor += 2;
            continue;
          }
          break;
        }
        const method = mm[1];
        const openIdx = cursor + mm[0].length - 1;
        const { args, endIdx } = extractBalancedArgs(stmt, openIdx);
        cursor = endIdx + 1;
        const argList = splitTopLevelCommas(args);

        if (method === 'select') {
          const cols = argList.map((a) => unquote(a.replace(/^(?:F\.)?col\((.*)\)$/, '$1')));
          if (!cols.includes('*')) {
            cur.rows = cur.rows.map((r) => {
              const nr: SparkRow = {};
              for (const rawC of argList) {
                const aliasM = rawC.match(/^([\s\S]+?)\.alias\(\s*['"]([^'"]+)['"]\s*\)$/);
                if (aliasM) {
                  nr[aliasM[2]] = evaluateRowExpression(aliasM[1], r);
                } else {
                  const col = unquote(rawC.replace(/^(?:F\.)?col\((.*)\)$/, '$1'));
                  nr[col] = Object.prototype.hasOwnProperty.call(r, col) ? (r[col] ?? null) : evaluateRowExpression(col, r);
                }
              }
              return nr;
            });
            cur.schema = inferSchemaFromRows(cur.rows);
            cur.ops.push(`Project [${cols.join(', ')}]`);
          }
        } else if (method === 'filter' || method === 'where') {
          const cond = unquote(args);
          cur.rows = cur.rows.filter((r) => evaluateRowCondition(cond, r));
          cur.ops.push(`Filter (${cond})`);
        } else if (method === 'withColumn') {
          const colName = unquote(argList[0] ?? 'new_col');
          const exprRaw = argList.slice(1).join(', ').replace(/^(?:F\.)?expr\(([\s\S]+)\)$/, (_, x: string) => unquote(x));
          cur.rows = cur.rows.map((r) => ({ ...r, [colName]: evaluateRowExpression(exprRaw, r) }));
          cur.schema = inferSchemaFromRows(cur.rows, [...cur.schema.map((f) => f.name), colName]);
          cur.ops.push(`Project [..., ${colName}]`);
        } else if (method === 'withColumnRenamed') {
          const from = unquote(argList[0] ?? '');
          const to = unquote(argList[1] ?? '');
          cur.rows = cur.rows.map((r) => {
            const nr: SparkRow = {};
            for (const [k, v] of Object.entries(r)) nr[k === from ? to : k] = v;
            return nr;
          });
          cur.schema = cur.schema.map((f) => (f.name === from ? { ...f, name: to } : f));
          cur.ops.push(`Project [${from} AS ${to}]`);
        } else if (method === 'drop') {
          const dropSet = new Set(argList.map(unquote));
          cur.rows = cur.rows.map((r) => {
            const nr: SparkRow = {};
            for (const [k, v] of Object.entries(r)) if (!dropSet.has(k)) nr[k] = v;
            return nr;
          });
          cur.schema = cur.schema.filter((f) => !dropSet.has(f.name));
        } else if (method === 'distinct' || method === 'dropDuplicates') {
          const sub = argList.length > 0
            ? argList[0].replace(/^\[|\]$/g, '').split(',').map((s) => unquote(s.trim())).filter(Boolean)
            : cur.schema.map((f) => f.name);
          const seen = new Set<string>();
          cur.rows = cur.rows.filter((r) => {
            const k = sub.map((c) => String(r[c] ?? '')).join('\u0001');
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          });
          cur.ops.push(`Aggregate [distinct]`);
        } else if (method === 'dropna') {
          const sub = argList.length > 0 ? argList.map(unquote) : cur.schema.map((f) => f.name);
          cur.rows = cur.rows.filter((r) => sub.every((c) => r[c] !== null && r[c] !== undefined));
        } else if (method === 'fillna' || method === 'fill') {
          const valStr = unquote(argList[0] ?? '0');
          cur.rows = cur.rows.map((r) => {
            const nr = { ...r };
            for (const f of cur!.schema) {
              if (nr[f.name] === null || nr[f.name] === undefined) {
                nr[f.name] = coerceValue(valStr, f.type);
              }
            }
            return nr;
          });
        } else if (method === 'groupBy' || method === 'groupby') {
          const keys = argList.map(unquote).filter(Boolean);
          // Expect chained .agg(...) or .count()
          while (cursor < stmt.length && /\s/.test(stmt[cursor])) cursor++;
          if (stmt[cursor] === '.') {
            const nxt = stmt.slice(cursor + 1).match(/^(agg|count|sum|avg|mean|min|max)\s*\(/);
            if (nxt) {
              const fn = nxt[1];
              const oi = cursor + 1 + nxt[0].length - 1;
              const inner = extractBalancedArgs(stmt, oi);
              cursor = inner.endIdx + 1;
              const specs: SparkAggSpec[] = [];
              if (fn === 'count') {
                specs.push({ id: 'c', column: '*', func: 'count', alias: 'count' });
              } else if (fn === 'agg') {
                splitTopLevelCommas(inner.args).forEach((expr, idx) => {
                  const am = expr.match(/^(?:F\.)?(count|sum|avg|mean|min|max|stddev|countDistinct)\(\s*(['"`][^'"`]*['"`]|[a-zA-Z_*]\w*)\s*\)(?:\.alias\(\s*['"]([^'"]+)['"]\s*\))?$/i);
                  if (am) {
                    const fRaw = am[1].toLowerCase();
                    const func: SparkAggSpec['func'] =
                      fRaw === 'mean' ? 'avg' : fRaw === 'countdistinct' ? 'countDistinct' : (fRaw as SparkAggSpec['func']);
                    const col = unquote(am[2]);
                    specs.push({ id: `a${idx}`, column: col, func, alias: am[3] || `${func}_${col === '*' ? 'rows' : col}` });
                  }
                });
              } else {
                const col = unquote(inner.args.trim());
                const func = (fn === 'mean' ? 'avg' : fn) as SparkAggSpec['func'];
                specs.push({ id: 's0', column: col, func, alias: `${func}_${col}` });
              }
              cur.rows = applyGroupByAgg(cur.rows, keys, specs);
              cur.schema = inferSchemaFromRows(cur.rows);
              cur.ops.push(`Aggregate [${keys.join(', ')}]`);
            }
          }
        } else if (method === 'orderBy' || method === 'sort') {
          const specs = argList.map((a) => {
            const desc = /\.desc\(\)$/.test(a) || /F\.desc\(/.test(a);
            const col = unquote(
              a
                .replace(/^(?:F\.)?(?:col|desc|asc)\(([\s\S]+?)\)(?:\.(?:desc|asc)\(\))?$/, '$1')
                .replace(/\.(?:desc|asc)\(\)$/, '')
            );
            return { col, desc };
          });
          cur.rows.sort((a, b) => {
            for (const sp of specs) {
              const cmp = compareCells(a[sp.col], b[sp.col]);
              if (cmp !== 0) return sp.desc ? -cmp : cmp;
            }
            return 0;
          });
          cur.ops.push(`Sort [${specs.map((s) => `${s.col} ${s.desc ? 'DESC' : 'ASC'}`).join(', ')}]`);
        } else if (method === 'limit') {
          const n = Math.max(1, Number(argList[0] ?? 20));
          cur.rows = cur.rows.slice(0, n);
          cur.ops.push(`GlobalLimit ${n}`);
        } else if (method === 'join') {
          const rRaw = argList[0]?.trim() ?? '';
          const isBroad = /^F\.broadcast\(/.test(rRaw);
          const rName = rRaw.replace(/^F\.broadcast\((.*)\)$/, '$1').trim();
          const rightDf = vars.get(rName) ?? (catalog.has(rName.toLowerCase()) ? {
            name: rName,
            schema: catalog.get(rName.toLowerCase())!.schema,
            rows: catalog.get(rName.toLowerCase())!.rows,
            ops: [],
          } : null);
          if (!rightDf) throw new Error(`DataFrame droit "${rName}" introuvable pour .join().`);
          const onArg = (argList.find((a) => a.startsWith('on=')) ?? argList[1] ?? '').replace(/^on\s*=\s*/, '');
          const howArg = (argList.find((a) => a.startsWith('how=')) ?? argList[2] ?? 'inner').replace(/^how\s*=\s*/, '');
          const key = unquote(onArg.replace(/^\[|\]$/g, ''));
          const how = (unquote(howArg).toLowerCase() || 'inner') as 'inner' | 'left' | 'right' | 'full' | 'left_semi' | 'left_anti';
          cur.rows = applyJoinOp(cur.rows, rightDf.rows, key, key, how);
          cur.schema = inferSchemaFromRows(cur.rows);
          cur.ops.push(`Join ${isBroad ? 'Broadcast ' : ''}${how.toUpperCase()} (${rightDf.name} on ${key})`);
        } else if (method === 'union' || method === 'unionByName') {
          const rName = argList[0]?.trim() ?? '';
          const rightDf = vars.get(rName);
          if (!rightDf) throw new Error(`DataFrame "${rName}" introuvable pour .${method}().`);
          cur.rows = [...cur.rows, ...rightDf.rows];
          cur.schema = inferSchemaFromRows(cur.rows);
          cur.ops.push('UnionByName');
        } else if (method === 'summary' || method === 'describe') {
          const profs = profileDataFrame(cur.schema, cur.rows);
          const statNames = ['count', 'mean', 'stddev', 'min', 'max'] as const;
          cur.rows = statNames.map((st) => {
            const row: SparkRow = { summary: st };
            for (const p of profs) {
              row[p.name] = p[st] !== undefined ? String(p[st]) : null;
            }
            return row;
          });
          cur.schema = inferSchemaFromRows(cur.rows);
          cur.ops.push('Aggregate [summary stats]');
        } else if (method === 'repartition' || method === 'coalesce') {
          cur.ops.push(`${method === 'coalesce' ? 'Coalesce' : 'Exchange'}(${args})`);
        } else if (method === 'cache' || method === 'persist') {
          cur.ops.push('InMemoryTableScan (cached)');
        } else if (method === 'createOrReplaceTempView' || method === 'createTempView') {
          const vName = sanitizeTableName(unquote(argList[0] ?? 'temp_view'));
          const now = new Date().toISOString();
          catalog.set(vName.toLowerCase(), {
            id: `view-${vName}`,
            name: vName,
            description: 'Vue temporaire créée par PySpark',
            sourceKind: 'custom',
            schema: [...cur.schema],
            rows: cur.rows.map((r) => ({ ...r })),
            createdAt: now,
            updatedAt: now,
          });
          createdViews.push(vName);
          stdout.push(`Registered temp view "${vName}" (${cur.rows.length} rows).`);
        } else if (method === 'printSchema') {
          showSchema = true;
          stdout.push(formatPrintSchema(cur.schema));
        } else if (method === 'explain') {
          showExplain = true;
        } else if (method === 'count') {
          stdout.push(`count() = ${cur.rows.length}`);
        } else if (method === 'show') {
          const n = Number(argList[0]);
          if (Number.isFinite(n) && n > 0) showLimit = Math.min(500, n);
        }
      }

      if (cur) {
        if (assignTo) {
          vars.set(assignTo, { ...cur, name: assignTo });
        }
        lastDf = cur;
      }
    }

    if (!lastDf) {
      return {
        ok: true,
        stdout: stdout.length > 0 ? stdout : ['Cellule exécutée (aucun DataFrame retourné).'],
        durationMs: Number((performance.now() - t0).toFixed(2)),
        createdViews,
      };
    }

    const plan = buildCatalystPlan(lastDf.ops, lastDf.name, lastDf.schema.map((f) => f.name));
    if (showExplain) {
      stdout.push('== Physical Plan ==', ...plan.physicalPlan);
    }
    const displayedRows = lastDf.rows.slice(0, showLimit);
    return {
      ok: true,
      outputTable: {
        name: lastDf.name,
        schema: lastDf.schema,
        rows: displayedRows,
        totalRows: lastDf.rows.length,
      },
      stdout:
        stdout.length > 0 || showSchema
          ? stdout
          : [`DataFrame "${lastDf.name}" : ${lastDf.rows.length} ligne(s) × ${lastDf.schema.length} colonne(s).`],
      printSchemaText: formatPrintSchema(lastDf.schema),
      catalystPlan: plan,
      profiles: profileDataFrame(lastDf.schema, lastDf.rows),
      mlMetrics: lastMl,
      durationMs: Number((performance.now() - t0).toFixed(2)),
      createdViews,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      stdout,
      durationMs: Number((performance.now() - t0).toFixed(2)),
    };
  }
}

export function createEmptyPipeline(name = 'Mon Pipeline PySpark'): SparkPipeline {
  return {
    id: `pipe-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    description: 'Pipeline vierge — glissez des sources, transformations, MLlib & sorties.',
    nodes: [],
    edges: [],
    updatedAt: new Date().toISOString(),
  };
}

export function createEmptyDataset(name = 'ma_table'): SparkDataset {
  const now = new Date().toISOString();
  return {
    id: `ds-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: sanitizeTableName(name),
    description: 'Table personnalisée créée de zéro',
    sourceKind: 'custom',
    schema: [
      { name: 'id', type: 'integer', nullable: false },
      { name: 'label', type: 'string', nullable: true },
      { name: 'value', type: 'double', nullable: true },
    ],
    rows: [
      { id: 1, label: 'item_a', value: 12.5 },
      { id: 2, label: 'item_b', value: 24.0 },
    ],
    createdAt: now,
    updatedAt: now,
  };
}
