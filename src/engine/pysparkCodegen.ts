/**
 * Apache Spark™ / PySpark Code Generator (https://spark.apache.org/).
 * Compiles user-built visual pipelines, custom datasets, and notebooks into:
 *  - Official PEP-8 PySpark Python scripts (.py)
 *  - Official Jupyter Notebooks (.ipynb, nbformat 4.5)
 *  - ANSI Spark SQL (.sql)
 *  - spark-submit CLI command & spark-defaults.conf
 *  - Official spark:python3 Dockerfile & docker-compose.yml
 */

import type {
  NotebookCell,
  PipelineNode,
  SparkClusterParams,
  SparkDataset,
  SparkPipeline,
  SparkSchemaField,
} from '../types/pyspark';

function safeVar(id: string, fallback = 'df'): string {
  const cleaned = id.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/^_+/, '');
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `df_${cleaned}` : `df_${cleaned}`;
}

function pyStr(s: string): string {
  return JSON.stringify(s ?? '');
}

function pyType(t: SparkSchemaField['type']): string {
  switch (t) {
    case 'integer':
      return 'IntegerType()';
    case 'long':
      return 'LongType()';
    case 'double':
      return 'DoubleType()';
    case 'boolean':
      return 'BooleanType()';
    case 'timestamp':
      return 'TimestampType()';
    default:
      return 'StringType()';
  }
}

export function topoSortPipeline(pipeline: SparkPipeline): {
  order: PipelineNode[];
  hasCycle: boolean;
  parentsOf: Map<string, Array<{ from: string; port?: string }>>;
} {
  const nodeMap = new Map(pipeline.nodes.map((n) => [n.id, n]));
  const indeg = new Map<string, number>();
  const children = new Map<string, string[]>();
  const parentsOf = new Map<string, Array<{ from: string; port?: string }>>();

  for (const n of pipeline.nodes) {
    indeg.set(n.id, 0);
    children.set(n.id, []);
    parentsOf.set(n.id, []);
  }
  for (const e of pipeline.edges) {
    if (!nodeMap.has(e.from) || !nodeMap.has(e.to) || e.from === e.to) continue;
    children.get(e.from)!.push(e.to);
    parentsOf.get(e.to)!.push({ from: e.from, port: e.port });
    indeg.set(e.to, (indeg.get(e.to) ?? 0) + 1);
  }

  const queue: PipelineNode[] = [];
  for (const n of pipeline.nodes) {
    if ((indeg.get(n.id) ?? 0) === 0) queue.push(n);
  }
  queue.sort((a, b) => a.x - b.x || a.y - b.y);

  const order: PipelineNode[] = [];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    order.push(cur);
    for (const nextId of children.get(cur.id) ?? []) {
      const nextDeg = (indeg.get(nextId) ?? 1) - 1;
      indeg.set(nextId, nextDeg);
      if (nextDeg === 0) {
        const nxt = nodeMap.get(nextId);
        if (nxt) queue.push(nxt);
      }
    }
  }

  return {
    order,
    hasCycle: order.length < pipeline.nodes.length,
    parentsOf,
  };
}

export function generateSchemaPySpark(dataset: SparkDataset): string {
  const lines: string[] = [
    'from pyspark.sql.types import (',
    '    StructType, StructField, StringType, IntegerType,',
    '    LongType, DoubleType, BooleanType, TimestampType,',
    ')',
    '',
    `${safeVar(dataset.name, 'schema')}_schema = StructType([`,
  ];
  for (const f of dataset.schema) {
    lines.push(
      `    StructField(${pyStr(f.name)}, ${pyType(f.type)}, nullable=${f.nullable ? 'True' : 'False'}),`
    );
  }
  lines.push('])');
  return lines.join('\n');
}

export function generatePipelinePySparkCode(
  pipeline: SparkPipeline,
  cluster: SparkClusterParams,
  datasets: SparkDataset[]
): string {
  const { order, hasCycle, parentsOf } = topoSortPipeline(pipeline);
  const needsWindow = order.some((n) => n.kind === 'window');
  const needsML = order.some((n) => n.kind.startsWith('ml_'));
  const needsTypes = datasets.length > 0;

  const lines: string[] = [
    '"""',
    `Auto-generated Apache Spark™ / PySpark Pipeline: ${pipeline.name}`,
    `Description: ${pipeline.description || 'User-modeled pipeline from Cinematics Industries Studio'}`,
    'Official Docs: https://spark.apache.org/docs/latest/api/python/',
    '"""',
    '',
    'from pyspark.sql import SparkSession, functions as F',
  ];
  if (needsWindow) {
    lines.push('from pyspark.sql.window import Window');
  }
  if (needsTypes) {
    lines.push(
      'from pyspark.sql.types import StructType, StructField, StringType, IntegerType, LongType, DoubleType, BooleanType, TimestampType'
    );
  }
  if (needsML) {
    lines.push('from pyspark.ml import Pipeline');
    lines.push('from pyspark.ml.feature import VectorAssembler, StandardScaler');
    if (order.some((n) => n.kind === 'ml_kmeans')) {
      lines.push('from pyspark.ml.clustering import KMeans');
    }
    if (order.some((n) => n.kind === 'ml_regression')) {
      lines.push('from pyspark.ml.regression import LinearRegression');
    }
  }

  lines.push(
    '',
    'spark = (',
    `    SparkSession.builder.appName(${pyStr(cluster.appName || pipeline.name)})`,
    `    .master(${pyStr(cluster.masterMode === 'local[*]' ? 'local[*]' : 'spark://spark-master:7077')})`,
    `    .config("spark.sql.shuffle.partitions", "${cluster.shufflePartitions}")`,
    `    .config("spark.sql.adaptive.enabled", "${cluster.aqeEnabled ? 'true' : 'false'}")`,
    `    .config("spark.sql.adaptive.skewJoin.enabled", "${cluster.aqeEnabled ? 'true' : 'false'}")`,
    `    .config("spark.sql.autoBroadcastJoinThreshold", "${Math.round(cluster.broadcastThresholdMb * 1024 * 1024)}")`,
    `    .config("spark.sql.parquet.compression.codec", ${pyStr(cluster.compression)})`,
    '    .config("spark.sql.ansi.enabled", "true")',
    '    .config("spark.serializer", "org.apache.spark.serializer.KryoSerializer")',
    '    .getOrCreate()',
    ')',
    'spark.sparkContext.setLogLevel("WARN")',
    ''
  );

  if (hasCycle) {
    lines.push('# WARNING: Cycle detected in visual pipeline graph! Remove cyclic edge before running.');
    lines.push('');
  }

  if (order.length === 0) {
    lines.push('# Pipeline is currently empty — add Source, Transform & Sink nodes in the canvas.');
    lines.push('spark.stop()');
    return lines.join('\n');
  }

  const varByNode = new Map<string, string>();
  const usedNames = new Set<string>();
  for (const n of order) {
    let base = safeVar(n.label.replace(/\s+/g, '_').slice(0, 22), safeVar(n.id));
    let candidate = base;
    let idx = 2;
    while (usedNames.has(candidate)) {
      candidate = `${base}_${idx++}`;
    }
    usedNames.add(candidate);
    varByNode.set(n.id, candidate);
  }

  for (const node of order) {
    const v = varByNode.get(node.id)!;
    const parents = parentsOf.get(node.id) ?? [];
    const p0 = parents[0] ? varByNode.get(parents[0].from) ?? 'df_missing' : 'df_missing';
    const p1 = parents[1] ? varByNode.get(parents[1].from) ?? 'df_missing_right' : 'df_missing_right';
    const c = node.config;

    lines.push(`# [${node.kind.toUpperCase()}] ${node.label}`);

    switch (node.kind) {
      case 'source_table': {
        const tbl = c.datasetName || datasets[0]?.name || 'my_table';
        const match = datasets.find((d) => d.name === tbl);
        if (match && match.rows.length > 0 && match.rows.length <= 20) {
          lines.push(`${v}_schema = StructType([`);
          for (const f of match.schema) {
            lines.push(`    StructField(${pyStr(f.name)}, ${pyType(f.type)}, ${f.nullable ? 'True' : 'False'}),`);
          }
          lines.push('])');
          lines.push(`${v} = spark.read.schema(${v}_schema).option("multiLine", True).json(${pyStr(`./data/${tbl}.json`)})`);
        } else {
          lines.push(`${v} = spark.table(${pyStr(tbl)})  # or spark.read.parquet("./data/${tbl}.parquet")`);
        }
        break;
      }
      case 'source_csv':
        lines.push(
          `${v} = spark.read.option("header", ${c.header === false ? 'False' : 'True'}).option("inferSchema", True).option("sep", ${pyStr(c.delimiter || ',')}).csv(${pyStr(c.path || './data/input.csv')})`
        );
        break;
      case 'source_json':
        lines.push(
          `${v} = spark.read.option("multiLine", True).json(${pyStr(c.path || './data/input.json')})`
        );
        break;
      case 'source_kafka':
        lines.push(
          `${v} = (`,
          `    spark.readStream.format("kafka")`,
          `    .option("kafka.bootstrap.servers", ${pyStr(c.kafkaServers || 'localhost:9092')})`,
          `    .option("subscribe", ${pyStr(c.kafkaTopic || 'kinematics-telemetry')})`,
          `    .option("startingOffsets", "latest")`,
          `    .load()`,
          `    .selectExpr("CAST(key AS STRING) AS key", "CAST(value AS STRING) AS payload", "timestamp AS event_time")`,
          `)`
        );
        break;
      case 'source_kinematics':
        lines.push(
          `${v} = spark.read.option("multiLine", True).json(${pyStr(c.path || './exports/kinematic_telemetry.json')})`
        );
        break;
      case 'select': {
        const cols = (c.columns && c.columns.length > 0 ? c.columns : ['*']).map(pyStr).join(', ');
        lines.push(`${v} = ${p0}.select(${cols})`);
        break;
      }
      case 'filter':
        lines.push(`${v} = ${p0}.filter(${pyStr(c.condition || '1 = 1')})`);
        break;
      case 'with_column':
        lines.push(
          `${v} = ${p0}.withColumn(${pyStr(c.newColumn || 'computed_col')}, F.expr(${pyStr(c.expression || '0')}))`
        );
        break;
      case 'drop_duplicates': {
        const sub = c.subset && c.subset.length > 0 ? `[${c.subset.map(pyStr).join(', ')}]` : '';
        lines.push(`${v} = ${p0}.dropDuplicates(${sub})`);
        break;
      }
      case 'fillna': {
        const rawVal = c.fillValue ?? '0';
        const num = Number(rawVal);
        const litVal = rawVal.trim() !== '' && Number.isFinite(num) ? String(num) : pyStr(rawVal);
        const sub =
          c.fillColumns && c.fillColumns.length > 0
            ? `, subset=[${c.fillColumns.map(pyStr).join(', ')}]`
            : '';
        lines.push(`${v} = ${p0}.na.fill(${litVal}${sub})`);
        break;
      }
      case 'rename':
        lines.push(
          `${v} = ${p0}.withColumnRenamed(${pyStr(c.renameFrom || 'old_col')}, ${pyStr(c.renameTo || 'new_col')})`
        );
        break;
      case 'sort': {
        const col = c.orderBy || 'id';
        const dir = c.orderDir === 'desc' ? 'desc()' : 'asc()';
        lines.push(`${v} = ${p0}.orderBy(F.col(${pyStr(col)}).${dir})`);
        break;
      }
      case 'limit':
        lines.push(`${v} = ${p0}.limit(${Math.max(1, Number(c.limitCount ?? 100))})`);
        break;
      case 'repartition': {
        const nPart = Math.max(1, Number(c.numPartitions ?? 8));
        if (c.coalesceOnly) {
          lines.push(`${v} = ${p0}.coalesce(${nPart})`);
        } else if (c.partitionCols && c.partitionCols.length > 0) {
          lines.push(`${v} = ${p0}.repartition(${nPart}, ${c.partitionCols.map(pyStr).join(', ')})`);
        } else {
          lines.push(`${v} = ${p0}.repartition(${nPart})`);
        }
        break;
      }
      case 'cache':
        lines.push(`${v} = ${p0}.cache()`);
        break;
      case 'group_by': {
        const keys = (c.groupByCols ?? []).map(pyStr).join(', ');
        const aggs = (c.aggregations ?? []).map((a) => {
          const alias = a.alias || `${a.func}_${a.column}`;
          if (a.func === 'count') return `    F.count(${pyStr(a.column || '*')}).alias(${pyStr(alias)})`;
          if (a.func === 'countDistinct') return `    F.countDistinct(${pyStr(a.column)}).alias(${pyStr(alias)})`;
          if (a.func === 'p95') {
            return `    F.expr(${pyStr(`percentile_approx(${a.column}, 0.95)`)}).alias(${pyStr(alias)})`;
          }
          return `    F.${a.func}(${pyStr(a.column)}).alias(${pyStr(alias)})`;
        });
        if (aggs.length === 0) aggs.push('    F.count("*").alias("row_count")');
        lines.push(`${v} = (`);
        lines.push(`    ${p0}.groupBy(${keys})`);
        lines.push(`    .agg(`);
        lines.push(aggs.join(',\n'));
        lines.push(`    )`);
        lines.push(`)`);
        break;
      }
      case 'window': {
        const ws = c.windowSpec ?? {
          partitionBy: [],
          orderBy: 'id',
          orderDir: 'asc',
          func: 'row_number',
          targetColumn: 'id',
          outputColumn: 'win_val',
        };
        const part = ws.partitionBy.length > 0 ? `.partitionBy(${ws.partitionBy.map(pyStr).join(', ')})` : '';
        const ord = ws.orderBy
          ? `.orderBy(F.col(${pyStr(ws.orderBy)}).${ws.orderDir === 'desc' ? 'desc()' : 'asc()'})`
          : '';
        let fnExpr = 'F.row_number()';
        if (ws.func === 'rank') fnExpr = 'F.rank()';
        else if (ws.func === 'dense_rank') fnExpr = 'F.dense_rank()';
        else if (ws.func === 'lag') fnExpr = `F.lag(${pyStr(ws.targetColumn)}, ${ws.offset ?? 1})`;
        else if (ws.func === 'lead') fnExpr = `F.lead(${pyStr(ws.targetColumn)}, ${ws.offset ?? 1})`;
        else if (ws.func === 'avg') fnExpr = `F.avg(${pyStr(ws.targetColumn)})`;
        else if (ws.func === 'sum') fnExpr = `F.sum(${pyStr(ws.targetColumn)})`;
        lines.push(`w_${node.id.replace(/[^a-z0-9]/gi, '')} = Window${part}${ord}`);
        lines.push(
          `${v} = ${p0}.withColumn(${pyStr(ws.outputColumn || 'win_val')}, ${fnExpr}.over(w_${node.id.replace(/[^a-z0-9]/gi, '')}))`
        );
        break;
      }
      case 'join': {
        const lk = c.joinLeftKey || 'id';
        const rk = c.joinRightKey || lk;
        const how = c.joinType || 'inner';
        const rightExpr = c.broadcastRight ? `F.broadcast(${p1})` : p1;
        if (lk === rk) {
          lines.push(`${v} = ${p0}.join(${rightExpr}, on=${pyStr(lk)}, how=${pyStr(how)})`);
        } else {
          lines.push(
            `${v} = ${p0}.join(${rightExpr}, ${p0}[${pyStr(lk)}] == ${p1}[${pyStr(rk)}], how=${pyStr(how)})`
          );
        }
        break;
      }
      case 'union':
        lines.push(`${v} = ${p0}.unionByName(${p1}, allowMissingColumns=True)`);
        break;
      case 'ml_kmeans': {
        const feats = (c.featureCols && c.featureCols.length > 0 ? c.featureCols : ['x', 'y']).map(pyStr).join(', ');
        const k = Math.max(2, Number(c.kClusters ?? 3));
        const pred = c.outputPredCol || 'cluster_id';
        lines.push(
          `${v}_assembler = VectorAssembler(inputCols=[${feats}], outputCol="_raw_vec", handleInvalid="skip")`,
          `${v}_scaler = StandardScaler(inputCol="_raw_vec", outputCol="_features", withMean=True, withStd=True)`,
          `${v}_kmeans = KMeans(k=${k}, seed=42, featuresCol="_features", predictionCol=${pyStr(pred)})`,
          `${v}_model = Pipeline(stages=[${v}_assembler, ${v}_scaler, ${v}_kmeans]).fit(${p0})`,
          `${v} = ${v}_model.transform(${p0}).drop("_raw_vec", "_features")`
        );
        break;
      }
      case 'ml_regression': {
        const feats = (c.featureCols && c.featureCols.length > 0 ? c.featureCols : ['x']).map(pyStr).join(', ');
        const label = c.labelCol || 'y';
        const pred = c.outputPredCol || 'prediction';
        lines.push(
          `${v}_assembler = VectorAssembler(inputCols=[${feats}], outputCol="_features", handleInvalid="skip")`,
          `${v}_lr = LinearRegression(featuresCol="_features", labelCol=${pyStr(label)}, predictionCol=${pyStr(pred)})`,
          `${v}_train, ${v}_test = ${p0}.randomSplit([0.8, 0.2], seed=42)`,
          `${v}_model = Pipeline(stages=[${v}_assembler, ${v}_lr]).fit(${v}_train)`,
          `${v} = ${v}_model.transform(${p0}).drop("_features")`
        );
        break;
      }
      case 'ml_anomaly': {
        const col = (c.featureCols && c.featureCols[0]) || c.labelCol || 'value';
        const z = Number(c.zThreshold ?? 2.5);
        lines.push(
          `${v}_stats = ${p0}.agg(F.avg(${pyStr(col)}).alias("mu"), F.stddev_pop(${pyStr(col)}).alias("sigma")).collect()[0]`,
          `${v} = (`,
          `    ${p0}.withColumn("z_score", F.round(F.abs(F.col(${pyStr(col)}) - F.lit(${v}_stats["mu"])) / F.greatest(F.lit(${v}_stats["sigma"]), F.lit(1e-6)), 3))`,
          `    .withColumn("is_anomaly", F.col("z_score") >= F.lit(${z}))`,
          `)`
        );
        break;
      }
      case 'stream_watermark':
        lines.push(
          `${v} = ${p0}.withWatermark(${pyStr(c.eventTimeCol || 'event_time')}, ${pyStr(c.watermarkDelay || '10 seconds')})`
        );
        break;
      case 'sink_parquet':
      case 'sink_delta':
      case 'sink_dwh': {
        const fmt = node.kind === 'sink_delta' ? 'delta' : 'parquet';
        const mode = c.sinkMode || 'overwrite';
        const part =
          c.sinkPartitionBy && c.sinkPartitionBy.length > 0
            ? `.partitionBy(${c.sinkPartitionBy.map(pyStr).join(', ')})`
            : '';
        const path = c.sinkPath || `./spark_warehouse/${safeVar(node.label, 'output')}`;
        lines.push(
          `${p0}.write.mode(${pyStr(mode)}).format(${pyStr(fmt)}).option("compression", ${pyStr(c.compression || 'zstd')})${part}.save(${pyStr(path)})`
        );
        lines.push(`print("Saved ${fmt.toUpperCase()} output to ${path}")`);
        break;
      }
      case 'sink_console':
      default:
        lines.push(`${p0}.printSchema()`);
        lines.push(`${p0}.show(25, truncate=False)`);
        break;
    }
    lines.push('');
  }

  lines.push('spark.stop()');
  return lines.join('\n');
}

export function generateSparkSubmitCommand(
  scriptName: string,
  cluster: SparkClusterParams
): string {
  const master =
    cluster.masterMode === 'local[*]'
      ? 'local[*]'
      : cluster.masterMode === 'yarn'
        ? 'yarn --deploy-mode cluster'
        : cluster.masterMode === 'k8s'
          ? 'k8s://https://kubernetes.default.svc:443'
          : 'spark://spark-master:7077';

  return [
    'spark-submit \\',
    `  --master ${master} \\`,
    `  --name ${pyStr(cluster.appName || 'Cinematics-PySpark')} \\`,
    `  --num-executors ${cluster.executors} \\`,
    `  --executor-cores ${cluster.coresPerExecutor} \\`,
    `  --executor-memory ${cluster.memoryPerExecutorGb}g \\`,
    `  --driver-memory ${cluster.driverMemoryGb}g \\`,
    `  --conf spark.sql.shuffle.partitions=${cluster.shufflePartitions} \\`,
    `  --conf spark.sql.adaptive.enabled=${cluster.aqeEnabled} \\`,
    `  --conf spark.sql.adaptive.skewJoin.enabled=${cluster.aqeEnabled} \\`,
    `  --conf spark.sql.autoBroadcastJoinThreshold=${Math.round(cluster.broadcastThresholdMb * 1024 * 1024)} \\`,
    `  --conf spark.sql.parquet.compression.codec=${cluster.compression} \\`,
    `  --conf spark.serializer=org.apache.spark.serializer.KryoSerializer \\`,
    `  ${scriptName}`,
  ].join('\n');
}

export function generateSparkDefaultsConf(cluster: SparkClusterParams): string {
  return [
    '# Generated by Cinematics Industries — Apache Spark™ Studio',
    `spark.app.name                         ${cluster.appName || 'Cinematics-PySpark'}`,
    `spark.executor.instances               ${cluster.executors}`,
    `spark.executor.cores                   ${cluster.coresPerExecutor}`,
    `spark.executor.memory                  ${cluster.memoryPerExecutorGb}g`,
    `spark.driver.memory                    ${cluster.driverMemoryGb}g`,
    `spark.sql.shuffle.partitions           ${cluster.shufflePartitions}`,
    `spark.sql.adaptive.enabled             ${cluster.aqeEnabled}`,
    `spark.sql.adaptive.coalescePartitions.enabled ${cluster.aqeEnabled}`,
    `spark.sql.adaptive.skewJoin.enabled    ${cluster.aqeEnabled}`,
    `spark.sql.autoBroadcastJoinThreshold   ${Math.round(cluster.broadcastThresholdMb * 1024 * 1024)}`,
    `spark.sql.parquet.compression.codec    ${cluster.compression}`,
    'spark.sql.ansi.enabled                 true',
    'spark.sql.execution.arrow.pyspark.enabled true',
    'spark.serializer                       org.apache.spark.serializer.KryoSerializer',
  ].join('\n');
}

export function generateJupyterNotebookJson(
  title: string,
  cells: NotebookCell[],
  cluster: SparkClusterParams
): string {
  const nbCells: Array<Record<string, unknown>> = [
    {
      cell_type: 'markdown',
      metadata: {},
      source: [
        `# ${title}\n`,
        '\n',
        'Generated by **Cinematics Industries — SPARK Studio** ([Apache Spark™](https://spark.apache.org/)).\n',
      ],
    },
    {
      cell_type: 'code',
      execution_count: null,
      metadata: {},
      outputs: [],
      source: [
        'from pyspark.sql import SparkSession, functions as F\n',
        'from pyspark.sql.window import Window\n',
        '\n',
        `spark = SparkSession.builder.appName(${pyStr(cluster.appName || title)})\\\n`,
        `    .config("spark.sql.shuffle.partitions", "${cluster.shufflePartitions}")\\\n`,
        `    .config("spark.sql.adaptive.enabled", "${cluster.aqeEnabled ? 'true' : 'false'}")\\\n`,
        '    .getOrCreate()\n',
        'spark.version\n',
      ],
    },
  ];

  for (const cell of cells) {
    if (cell.language === 'markdown') {
      nbCells.push({
        cell_type: 'markdown',
        metadata: {},
        source: cell.code.split('\n').map((l, i, a) => (i < a.length - 1 ? `${l}\n` : l)),
      });
    } else if (cell.language === 'sql') {
      const wrapped = `spark.sql("""\n${cell.code}\n""").show(50, truncate=False)`;
      nbCells.push({
        cell_type: 'code',
        execution_count: cell.executionCount,
        metadata: {},
        outputs: [],
        source: wrapped.split('\n').map((l, i, a) => (i < a.length - 1 ? `${l}\n` : l)),
      });
    } else {
      nbCells.push({
        cell_type: 'code',
        execution_count: cell.executionCount,
        metadata: {},
        outputs: [],
        source: cell.code.split('\n').map((l, i, a) => (i < a.length - 1 ? `${l}\n` : l)),
      });
    }
  }

  return JSON.stringify(
    {
      nbformat: 4,
      nbformat_minor: 5,
      metadata: {
        kernelspec: {
          display_name: 'PySpark (Python 3)',
          language: 'python',
          name: 'python3',
        },
        language_info: {
          name: 'python',
          version: '3.11',
        },
      },
      cells: nbCells,
    },
    null,
    2
  );
}

export function generateDockerComposeSnippet(cluster: SparkClusterParams): string {
  const workers = Math.max(1, Math.min(4, cluster.executors));
  const lines = [
    'version: "3.9"',
    'services:',
    '  spark-master:',
    '    image: spark:python3',
    '    command: /opt/spark/bin/spark-class org.apache.spark.deploy.master.Master',
    '    ports:',
    '      - "7077:7077"',
    '      - "8080:8080"',
    '    volumes:',
    '      - ./:/opt/workspace',
  ];
  for (let i = 1; i <= workers; i++) {
    lines.push(
      `  spark-worker-${i}:`,
      '    image: spark:python3',
      '    depends_on: [spark-master]',
      `    command: /opt/spark/bin/spark-class org.apache.spark.deploy.worker.Worker spark://spark-master:7077 --cores ${cluster.coresPerExecutor} --memory ${cluster.memoryPerExecutorGb}G`,
      '    volumes:',
      '      - ./:/opt/workspace'
    );
  }
  return lines.join('\n');
}
