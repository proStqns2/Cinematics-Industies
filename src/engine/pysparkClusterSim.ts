/**
 * Analytical Apache Spark™ Cluster & Web UI Simulator (Catalyst + AQE).
 * Simulates Stage DAGs, Task Skew Histograms, GC pauses, Memory Spill,
 * Shuffle I/O, Broadcast vs SortMergeJoin, and official tuning guidance.
 */

import type {
  ClusterSimulationReport,
  SimulatedSparkStage,
  SparkClusterParams,
  SparkPipeline,
  TuningRecommendation,
} from '../types/pyspark';

const FORMAT_COMPRESSION_RATIO: Record<SparkClusterParams['storageFormat'], number> = {
  parquet: 0.24,
  delta: 0.25,
  orc: 0.22,
  json: 1.45,
  csv: 1.0,
};

const CODEC_MULT: Record<SparkClusterParams['compression'], number> = {
  zstd: 0.72,
  snappy: 1.0,
  gzip: 0.68,
  none: 1.85,
};

const FORMAT_READ_MB_S_PER_CORE: Record<SparkClusterParams['storageFormat'], number> = {
  parquet: 145,
  delta: 140,
  orc: 150,
  json: 38,
  csv: 58,
};

function buildTaskHistogram(
  tasks: number,
  medianMs: number,
  skewFactor: number,
  aqeMitigated: boolean
): Array<{ bucketLabel: string; count: number; isStraggler: boolean }> {
  const effectiveSkew = aqeMitigated ? 1 + (skewFactor - 1) * 0.28 : skewFactor;
  const maxMs = medianMs * Math.max(1.25, effectiveSkew * 1.15);
  const buckets = 8;
  const counts = new Array<number>(buckets).fill(0);

  const stragglerCount = effectiveSkew > 1.8 ? Math.max(1, Math.round(tasks * 0.04)) : 0;
  const normalCount = Math.max(1, tasks - stragglerCount);

  // Bell-shaped distribution around early buckets for normal tasks
  const weights = effectiveSkew > 2.2
    ? [0.16, 0.42, 0.28, 0.1, 0.04, 0, 0, 0]
    : [0.06, 0.18, 0.30, 0.24, 0.14, 0.06, 0.02, 0];

  let assigned = 0;
  for (let i = 0; i < buckets; i++) {
    const c = Math.round(normalCount * weights[i]);
    counts[i] = c;
    assigned += c;
  }
  counts[1] = Math.max(0, counts[1] + (normalCount - assigned));

  if (stragglerCount > 0) {
    counts[buckets - 1] += Math.max(1, Math.floor(stragglerCount * 0.6));
    counts[buckets - 2] += stragglerCount - Math.max(1, Math.floor(stragglerCount * 0.6));
  }

  return counts.map((count, i) => {
    const lo = Math.round((i / buckets) * maxMs);
    const hi = Math.round(((i + 1) / buckets) * maxMs);
    const label = hi >= 1000 ? `${(lo / 1000).toFixed(1)}-${(hi / 1000).toFixed(1)}s` : `${lo}-${hi}ms`;
    return {
      bucketLabel: label,
      count,
      isStraggler: i >= buckets - 2 && effectiveSkew > 1.8 && count > 0,
    };
  });
}

export function simulateSparkCluster(
  params: SparkClusterParams,
  pipeline?: SparkPipeline
): ClusterSimulationReport {
  const executors = Math.max(1, Math.round(params.executors));
  const coresPerExec = Math.max(1, Math.round(params.coresPerExecutor));
  const memPerExec = Math.max(1, params.memoryPerExecutorGb);
  const totalCores = executors * coresPerExec;
  const totalExecutorMemoryGb = executors * memPerExec;

  // Unified memory region: (heap - 300MB reserved) * 0.6 (spark.memory.fraction)
  const usablePerExec = Math.max(0.4, (memPerExec - 0.3) * 0.6);
  const unifiedTotalGb = usablePerExec * executors;
  const storagePoolGb = Number((unifiedTotalGb * 0.5).toFixed(2));
  const executionPoolGb = Number((unifiedTotalGb * 0.5).toFixed(2));

  const formatRatio = FORMAT_COMPRESSION_RATIO[params.storageFormat];
  const codecMult =
    params.storageFormat === 'json' || params.storageFormat === 'csv'
      ? params.compression === 'gzip'
        ? 0.32
        : params.compression === 'zstd'
          ? 0.30
          : 1.0
      : CODEC_MULT[params.compression];

  const onDiskSizeGb = Number(Math.max(0.01, params.dataSizeGb * formatRatio * codecMult).toFixed(2));
  const estimatedRowsMillions = Number(
    ((params.dataSizeGb * 1024 * 1024 * 1024) / Math.max(16, params.avgRowBytes) / 1e6).toFixed(2)
  );

  // Input split partitions (~128 MB maxPartitionBytes)
  const inputPartitions = Math.max(1, Math.ceil((onDiskSizeGb * 1024) / 128));
  const rawShuffleParts = Math.max(1, Math.round(params.shufflePartitions));

  // AQE dynamic partition coalescing targets ~64-128 MB post-shuffle partitions
  const targetShuffleMb = params.dataSizeGb * 1024 * 0.45;
  const aqeCoalesced = Math.max(
    Math.min(totalCores, rawShuffleParts),
    Math.min(rawShuffleParts, Math.ceil(targetShuffleMb / 96))
  );
  const effectivePartitions = params.aqeEnabled ? aqeCoalesced : rawShuffleParts;

  const hasJoin = pipeline ? pipeline.nodes.some((n) => n.kind === 'join') : true;
  const hasAgg = pipeline
    ? pipeline.nodes.some((n) => n.kind === 'group_by' || n.kind === 'window')
    : true;
  const hasML = pipeline ? pipeline.nodes.some((n) => n.kind.startsWith('ml_')) : false;
  const isBroadcast = hasJoin && params.joinRightTableMb <= params.broadcastThresholdMb;
  const readSpeed = FORMAT_READ_MB_S_PER_CORE[params.storageFormat];

  const stages: SimulatedSparkStage[] = [];
  let sid = 0;

  // Stage 0: Scan + Filter + Project (Narrow)
  const scanInputMb = Math.round(onDiskSizeGb * 1024);
  const scanShuffleWriteMb = Math.round(
    hasAgg || (hasJoin && !isBroadcast) ? params.dataSizeGb * 1024 * 0.38 : 0
  );
  const scanMedianMs = Math.max(
    45,
    Math.round(((scanInputMb / inputPartitions) / readSpeed) * 1000 * (params.compression === 'gzip' ? 1.35 : 1.0))
  );
  const scanWaves = Math.ceil(inputPartitions / totalCores);
  const scanDurSec = Number(((scanWaves * scanMedianMs * 1.12) / 1000).toFixed(2));
  stages.push({
    stageId: sid++,
    name: `FileScan ${params.storageFormat.toUpperCase()} → Filter → Project`,
    operators: ['FileScan', 'PredicatePushdown', 'Filter', 'Project', scanShuffleWriteMb > 0 ? 'Exchange' : 'LocalLimit'],
    tasks: inputPartitions,
    inputMb: scanInputMb,
    shuffleReadMb: 0,
    shuffleWriteMb: scanShuffleWriteMb,
    spillDiskMb: 0,
    medianTaskMs: scanMedianMs,
    p95TaskMs: Math.round(scanMedianMs * 1.24),
    maxTaskMs: Math.round(scanMedianMs * 1.4),
    stageDurationSec: scanDurSec,
    gcPct: Number((2.5 + (params.storageFormat === 'json' ? 5.5 : 0)).toFixed(1)),
    isSkewed: false,
    isBroadcast: false,
    taskHistogram: buildTaskHistogram(inputPartitions, scanMedianMs, 1.15, false),
  });

  // Helper to evaluate memory spill per task
  const memPerTaskMb = (usablePerExec * 1024 * 0.5) / coresPerExec;

  const evalStageDuration = (
    tasks: number,
    shuffleReadMb: number,
    skew: number,
    aqeOn: boolean,
    cpuMult: number
  ) => {
    const effSkew = aqeOn ? 1 + (skew - 1) * 0.28 : skew;
    const avgPartMb = shuffleReadMb / Math.max(1, tasks);
    const maxPartMb = avgPartMb * effSkew;
    const spillPerHotTask = Math.max(0, maxPartMb * 2.1 - memPerTaskMb);
    const spillTotalMb = Math.round(spillPerHotTask * Math.max(1, Math.round(tasks * (effSkew > 1.8 ? 0.08 : 0.02))));
    const baseTaskMs = Math.max(
      35,
      Math.round((avgPartMb / 55) * 1000 * cpuMult + (tasks > 400 ? 18 : 6))
    );
    const maxTaskMs = Math.round(baseTaskMs * effSkew + spillPerHotTask * 4.2);
    const waves = Math.ceil(tasks / totalCores);
    const durSec = Number(
      (((Math.max(0, waves - 1) * baseTaskMs * 1.08 + maxTaskMs) / 1000) * (aqeOn ? 0.92 : 1.0)).toFixed(2)
    );
    return { effSkew, spillTotalMb, baseTaskMs, maxTaskMs, durSec };
  };

  let noAqeExtraSec = 0;

  // Stage 1: Join Stage
  if (hasJoin) {
    if (isBroadcast) {
      const bDur = Number(Math.max(0.25, (params.joinRightTableMb / 180) + (scanInputMb / (totalCores * 320))).toFixed(2));
      const bMed = Math.max(40, Math.round((bDur * 1000) / Math.max(1, Math.ceil(inputPartitions / totalCores))));
      stages.push({
        stageId: sid++,
        name: 'BroadcastHashJoin (zero shuffle!)',
        operators: ['BroadcastExchange', 'BroadcastHashJoin', 'WholeStageCodegen'],
        tasks: inputPartitions,
        inputMb: Math.round(params.joinRightTableMb),
        shuffleReadMb: 0,
        shuffleWriteMb: hasAgg ? Math.round(params.dataSizeGb * 1024 * 0.25) : 0,
        spillDiskMb: 0,
        medianTaskMs: bMed,
        p95TaskMs: Math.round(bMed * 1.18),
        maxTaskMs: Math.round(bMed * 1.3),
        stageDurationSec: bDur,
        gcPct: 3.1,
        isSkewed: false,
        isBroadcast: true,
        taskHistogram: buildTaskHistogram(inputPartitions, bMed, 1.1, false),
      });
    } else {
      const readMb = Math.round(params.dataSizeGb * 1024 * 0.42 + params.joinRightTableMb);
      const rOn = evalStageDuration(effectivePartitions, readMb, params.skewFactor, params.aqeEnabled, 1.45);
      const rOff = evalStageDuration(rawShuffleParts, readMb, params.skewFactor, false, 1.45);
      noAqeExtraSec += Math.max(0, rOff.durSec - rOn.durSec);

      stages.push({
        stageId: sid++,
        name: params.aqeEnabled && params.skewFactor > 2.0
          ? 'SortMergeJoin (AQE Skew-Split)'
          : 'SortMergeJoin (Shuffle Exchange)',
        operators: [
          'Exchange hashpartitioning',
          'Sort',
          'SortMergeJoin',
          ...(params.aqeEnabled && params.skewFactor > 2 ? ['AQESkewJoinSplit'] : []),
        ],
        tasks: effectivePartitions,
        inputMb: 0,
        shuffleReadMb: readMb,
        shuffleWriteMb: hasAgg ? Math.round(readMb * 0.48) : 0,
        spillDiskMb: rOn.spillTotalMb,
        medianTaskMs: rOn.baseTaskMs,
        p95TaskMs: Math.round(rOn.baseTaskMs * Math.min(rOn.effSkew, 1.65)),
        maxTaskMs: rOn.maxTaskMs,
        stageDurationSec: rOn.durSec,
        gcPct: Number(Math.min(34, 4.5 + (rOn.spillTotalMb > 0 ? 11 : 0) + rOn.effSkew * 1.4).toFixed(1)),
        isSkewed: rOn.effSkew > 2.0,
        isBroadcast: false,
        taskHistogram: buildTaskHistogram(effectivePartitions, rOn.baseTaskMs, params.skewFactor, params.aqeEnabled),
      });
    }
  }

  // Stage 2: HashAggregate / Window
  if (hasAgg) {
    const readMb = Math.round(params.dataSizeGb * 1024 * 0.28);
    const rOn = evalStageDuration(effectivePartitions, readMb, Math.max(1, params.skewFactor * 0.85), params.aqeEnabled, 1.1);
    const rOff = evalStageDuration(rawShuffleParts, readMb, Math.max(1, params.skewFactor * 0.85), false, 1.1);
    noAqeExtraSec += Math.max(0, rOff.durSec - rOn.durSec);

    stages.push({
      stageId: sid++,
      name: 'HashAggregate / Window → Final Sort',
      operators: ['Exchange hashpartitioning', 'HashAggregate', 'Window', 'WholeStageCodegen'],
      tasks: effectivePartitions,
      inputMb: 0,
      shuffleReadMb: readMb,
      shuffleWriteMb: 0,
      spillDiskMb: rOn.spillTotalMb,
      medianTaskMs: rOn.baseTaskMs,
      p95TaskMs: Math.round(rOn.baseTaskMs * 1.4),
      maxTaskMs: rOn.maxTaskMs,
      stageDurationSec: rOn.durSec,
      gcPct: Number(Math.min(28, 3.8 + (rOn.spillTotalMb > 0 ? 8 : 0)).toFixed(1)),
      isSkewed: rOn.effSkew > 2.1,
      isBroadcast: false,
      taskHistogram: buildTaskHistogram(
        effectivePartitions,
        rOn.baseTaskMs,
        Math.max(1, params.skewFactor * 0.85),
        params.aqeEnabled
      ),
    });
  }

  // Optional Stage 3: MLlib Iterative Fit
  if (hasML) {
    const mlReadMb = Math.round(params.dataSizeGb * 1024 * (1 - params.cacheRatio * 0.7) * 0.5);
    const mlMed = Math.max(90, Math.round((mlReadMb / Math.max(1, effectivePartitions)) * 22));
    const mlDur = Number(((Math.ceil(effectivePartitions / totalCores) * mlMed * 3.5) / 1000).toFixed(2));
    stages.push({
      stageId: sid++,
      name: 'MLlib Iterative Estimator (VectorAssembler → Fit)',
      operators: ['VectorAssembler', 'StandardScaler', 'treeAggregate', 'MLlibFit'],
      tasks: effectivePartitions,
      inputMb: mlReadMb,
      shuffleReadMb: Math.round(mlReadMb * 0.15),
      shuffleWriteMb: Math.round(mlReadMb * 0.08),
      spillDiskMb: params.cacheRatio < 0.3 && params.dataSizeGb > storagePoolGb ? Math.round(mlReadMb * 0.25) : 0,
      medianTaskMs: mlMed,
      p95TaskMs: Math.round(mlMed * 1.3),
      maxTaskMs: Math.round(mlMed * 1.5),
      stageDurationSec: mlDur,
      gcPct: Number((params.cacheRatio > 0.5 ? 5.2 : 11.4).toFixed(1)),
      isSkewed: false,
      isBroadcast: false,
      taskHistogram: buildTaskHistogram(effectivePartitions, mlMed, 1.2, false),
    });
  }

  // Final Write Stage
  const outMb = Math.round(onDiskSizeGb * 1024 * 0.55);
  const writeTasks = Math.max(1, Math.min(effectivePartitions, Math.ceil(outMb / 128)));
  const writeMed = Math.max(55, Math.round(((outMb / writeTasks) / 85) * 1000));
  const writeDur = Number(((Math.ceil(writeTasks / totalCores) * writeMed * 1.1) / 1000).toFixed(2));
  stages.push({
    stageId: sid++,
    name: `Write Output (${params.storageFormat.toUpperCase()} · ${params.compression})`,
    operators: ['WriteFiles', 'CommitJob'],
    tasks: writeTasks,
    inputMb: outMb,
    shuffleReadMb: 0,
    shuffleWriteMb: 0,
    spillDiskMb: 0,
    medianTaskMs: writeMed,
    p95TaskMs: Math.round(writeMed * 1.15),
    maxTaskMs: Math.round(writeMed * 1.25),
    stageDurationSec: writeDur,
    gcPct: 2.2,
    isSkewed: false,
    isBroadcast: false,
    taskHistogram: buildTaskHistogram(writeTasks, writeMed, 1.1, false),
  });

  const totalDurationSec = Number(stages.reduce((acc, s) => acc + s.stageDurationSec, 0).toFixed(2));
  const overheadNoAqe = !params.aqeEnabled
    ? 0
    : Number((rawShuffleParts > effectivePartitions * 3 ? (rawShuffleParts - effectivePartitions) * 0.008 : 0).toFixed(2));
  const durationWithoutAqeSec = Number(
    (params.aqeEnabled ? totalDurationSec + noAqeExtraSec + overheadNoAqe : totalDurationSec).toFixed(2)
  );
  const aqeSpeedupFactor = Number(
    (durationWithoutAqeSec / Math.max(0.1, totalDurationSec)).toFixed(2)
  );

  const totalShuffleGb = Number(
    (stages.reduce((a, s) => a + s.shuffleReadMb + s.shuffleWriteMb, 0) / 1024).toFixed(2)
  );
  const totalSpillGb = Number(
    (stages.reduce((a, s) => a + s.spillDiskMb, 0) / 1024).toFixed(2)
  );

  const oomRisk: ClusterSimulationReport['oomRisk'] =
    totalSpillGb > executionPoolGb * 0.4 || memPerExec / coresPerExec < 1.2
      ? 'high'
      : totalSpillGb > 0.1 || memPerExec / coresPerExec < 2.0
        ? 'medium'
        : 'low';

  // Approximate managed Spark compute cost (~$0.055 / vCore-hr + $0.007 / GB-hr)
  const hours = totalDurationSec / 3600;
  const estimatedCostUsd = Number(
    ((totalCores * 0.055 + totalExecutorMemoryGb * 0.007) * hours).toFixed(4)
  );
  const throughputMbPerSec = Number(
    ((params.dataSizeGb * 1024) / Math.max(0.1, totalDurationSec)).toFixed(1)
  );

  // Build Official Tuning Recommendations
  const recommendations: TuningRecommendation[] = [];
  if (!params.aqeEnabled) {
    recommendations.push({
      id: 'rec-aqe',
      severity: 'critical',
      title: 'Activer Adaptive Query Execution (AQE)',
      detail:
        'AQE ajuste dynamiquement le nombre de partitions shuffle, convertit des joins en BroadcastHashJoin et découpe les partitions skewées à l’exécution.',
      configSnippet: 'spark.conf.set("spark.sql.adaptive.enabled", "true")',
      estimatedGainPct: 35,
    });
  }
  if (params.storageFormat === 'json' || params.storageFormat === 'csv') {
    recommendations.push({
      id: 'rec-parquet',
      severity: 'critical',
      title: `Convertir ${params.storageFormat.toUpperCase()} vers Parquet ou Delta Lake`,
      detail:
        'Le stockage colonnaire (Parquet/Delta) divise par 4–6× la taille disque et active le projection pruning + predicate pushdown.',
      configSnippet: 'df.write.format("parquet").option("compression", "zstd").save(path)',
      estimatedGainPct: 58,
    });
  }
  if (params.skewFactor >= 2.5) {
    recommendations.push({
      id: 'rec-skew',
      severity: params.aqeEnabled ? 'warn' : 'critical',
      title: `Data Skew élevé (${params.skewFactor.toFixed(1)}×) détecté`,
      detail:
        'Quelques tâches stragglers ralentissent tout le stage. Activez skewJoin AQE ou appliquez un salting sur la clé chaude.',
      configSnippet: 'df.withColumn("salted_key", F.concat(F.col("key"), F.lit("_"), (F.rand()*8).cast("int")))',
      estimatedGainPct: 42,
    });
  }
  if (hasJoin && !isBroadcast && params.joinRightTableMb <= 100) {
    recommendations.push({
      id: 'rec-broadcast',
      severity: 'warn',
      title: `Table de jointure (${params.joinRightTableMb} Mo) éligible au Broadcast`,
      detail:
        'Relever autoBroadcastJoinThreshold ou utiliser F.broadcast(right_df) supprime entièrement le Shuffle SortMergeJoin.',
      configSnippet: `spark.conf.set("spark.sql.autoBroadcastJoinThreshold", ${Math.ceil(params.joinRightTableMb * 1.2) * 1024 * 1024})`,
      estimatedGainPct: 48,
    });
  }
  if (totalSpillGb > 0.05) {
    recommendations.push({
      id: 'rec-spill',
      severity: 'warn',
      title: `Spill disque détecté (${totalSpillGb} Go)`,
      detail:
        'La mémoire d’exécution par tâche est saturée. Augmentez spark.sql.shuffle.partitions ou la RAM par exécuteur (≥ 2–4 Go/cœur).',
      configSnippet: `spark.conf.set("spark.sql.shuffle.partitions", ${Math.ceil(rawShuffleParts * 1.6)})`,
      estimatedGainPct: 28,
    });
  }
  if (coresPerExec > 5) {
    recommendations.push({
      id: 'rec-cores',
      severity: 'info',
      title: 'Limiter à 4–5 cœurs par exécuteur',
      detail:
        'Au-delà de 5 cœurs/exécuteur, le débit HDFS/S3 sature et les pauses GC JVM augmentent.',
      configSnippet: '--executor-cores 4 --num-executors ' + Math.ceil(totalCores / 4),
      estimatedGainPct: 14,
    });
  }
  if (recommendations.length === 0) {
    recommendations.push({
      id: 'rec-ok',
      severity: 'info',
      title: 'Configuration cluster bien équilibrée',
      detail: 'AQE actif, format colonnaire, ratio RAM/cœur sain et aucun spill disque majeur.',
      configSnippet: '# spark.sql.adaptive.enabled = true (optimal)',
      estimatedGainPct: 0,
    });
  }

  const streamingBatchUtilPct = params.streamingEnabled
    ? Number(Math.min(250, ((totalDurationSec * 0.12) / Math.max(0.5, params.streamingTriggerSec)) * 100).toFixed(1))
    : undefined;

  return {
    totalCores,
    totalExecutorMemoryGb,
    executionPoolGb,
    storagePoolGb,
    estimatedRowsMillions,
    onDiskSizeGb,
    effectivePartitions,
    stages,
    totalDurationSec,
    durationWithoutAqeSec,
    aqeSpeedupFactor,
    totalShuffleGb,
    totalSpillGb,
    oomRisk,
    estimatedCostUsd,
    throughputMbPerSec,
    recommendations,
    streamingBatchUtilPct,
  };
}
