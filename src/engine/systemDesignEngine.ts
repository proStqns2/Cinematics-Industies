import type { GeminiConfig } from '../types/mecha';
import type {
  SDAuditFinding,
  SDAuditReport,
  SDCapacityInput,
  SDCapacityMetrics,
  SDNodeKind,
  SystemDesignBlueprint,
} from '../types/systemDesign';
import { NODE_STYLE_MAP, PRESET_BLANK_STARTER, cloneBlueprint } from '../data/systemDesignPresets';
import { callGeminiStructured, type TelemetryEmitter } from './geminiOrchestrator';

const SECONDS_PER_DAY = 86_400;

export function computeCapacityMetrics(input: SDCapacityInput): SDCapacityMetrics {
  const dau = Math.max(100, input.dau);
  const actions = Math.max(1, input.actionsPerUserPerDay);
  const ratio = Math.max(0.05, input.readToWriteRatio);
  const peakMult = Math.max(1, input.peakMultiplier);
  const payloadKb = Math.max(0.1, input.avgPayloadKb);
  const mediaPct = Math.min(100, Math.max(0, input.mediaWritePct)) / 100;
  const mediaMb = Math.max(0, input.avgMediaMb);
  const years = Math.max(0.1, input.retentionYears);
  const repl = Math.max(1, input.replicationFactor);
  const hitRatio = Math.min(99, Math.max(0, input.cacheHitRatioPct)) / 100;
  const hotSet = Math.min(100, Math.max(1, input.hotSetPct)) / 100;
  const qpsPerSrv = Math.max(100, input.qpsPerServer);

  const totalOpsPerDay = dau * actions;
  const avgQps = totalOpsPerDay / SECONDS_PER_DAY;

  // ratio = reads / writes => reads = total * r/(1+r), writes = total * 1/(1+r)
  const writeFraction = 1 / (1 + ratio);
  const readFraction = ratio / (1 + ratio);

  const readQps = avgQps * readFraction;
  const writeQps = avgQps * writeFraction;

  const peakQps = avgQps * peakMult;
  const peakReadQps = readQps * peakMult;
  const peakWriteQps = writeQps * peakMult;
  const originReadQps = peakReadQps * (1 - hitRatio);

  // Storage (writes per day)
  const writesPerDay = totalOpsPerDay * writeFraction;
  const dailyMetadataGb = (writesPerDay * payloadKb) / (1024 * 1024);
  const dailyMediaTb = (writesPerDay * mediaPct * mediaMb) / (1024 * 1024);
  const totalDailyStorageTb = dailyMetadataGb / 1024 + dailyMediaTb;
  const retentionRawTb = totalDailyStorageTb * 365 * years;
  const retentionReplicatedTb = retentionRawTb * repl;

  // Bandwidth (MB/s → Mbps * 8)
  const writeBytesPerSec =
    writeQps * payloadKb * 1024 + writeQps * mediaPct * mediaMb * 1024 * 1024;
  const readBytesPerSec =
    readQps * payloadKb * 1024 + readQps * (mediaPct > 0 ? Math.min(0.25, mediaPct * 2) : 0) * mediaMb * 1024 * 1024;
  const ingressMbps = (writeBytesPerSec * 8) / 1_000_000;
  const egressMbps = (readBytesPerSec * 8) / 1_000_000;

  // Cache RAM (hot set of daily read metadata, clamped cleanly)
  const dailyReadMetadataGb = (totalOpsPerDay * readFraction * payloadKb) / (1024 * 1024);
  const cacheRamGb = Math.max(1, Math.min(dailyReadMetadataGb * hotSet, Math.max(2, dailyMetadataGb * 12 * hotSet + 4)));

  // Rough server & DB shard heuristics (peak traffic + 30% headroom)
  const estimatedApiServers = Math.max(2, Math.ceil((peakQps * 1.3) / qpsPerSrv));
  const shardsByStorage = Math.ceil((dailyMetadataGb * 365 * years) / 2000); // ~2 TB per primary shard
  const shardsByWrites = Math.ceil(peakWriteQps / 4000); // ~4k writes/s per shard
  const estimatedDbShards = Math.max(1, shardsByStorage, shardsByWrites);

  const alerts: SDCapacityMetrics['alerts'] = [];
  if (peakQps >= 100_000) {
    alerts.push({ severity: 'critical', message: `Pic très élevé (${formatCompact(peakQps)} QPS) : multi-régions, sharding horizontal & L4/L7 LB indispensables.` });
  } else if (peakQps >= 10_000) {
    alerts.push({ severity: 'warn', message: `Charge soutenue (${formatCompact(peakQps)} QPS pic) : auto-scaling API + Read Replicas + cache Redis requis.` });
  }
  if (ratio >= 10 && input.cacheHitRatioPct < 60) {
    alerts.push({ severity: 'warn', message: `Profil Read-Heavy (${ratio}:1) mais hit-ratio cache faible (${input.cacheHitRatioPct} %) : envisagez Redis + CDN.` });
  }
  if (peakWriteQps >= 5000) {
    alerts.push({ severity: 'warn', message: `Écritures pic élevées (${formatCompact(peakWriteQps)} W/s) : file Kafka / moteur LSM-Tree (Cassandra, DynamoDB) recommandé.` });
  }
  if (dailyMediaTb >= 1) {
    alerts.push({ severity: 'info', message: `Médias binaires massifs (${formatStorageTb(dailyMediaTb)}/j) : externaliser impérativement vers Object Storage (S3) + Signed URLs + CDN.` });
  }
  if (retentionReplicatedTb >= 500) {
    alerts.push({ severity: 'info', message: `Stockage ${years} ans répliqué = ${formatStorageTb(retentionReplicatedTb)} : prévoir politiques TTL & tiering froid (Glacier/Parquet).` });
  }

  return {
    totalOpsPerDay,
    avgQps,
    readQps,
    writeQps,
    peakQps,
    peakReadQps,
    peakWriteQps,
    originReadQps,
    dailyMetadataGb,
    dailyMediaTb,
    totalDailyStorageTb,
    retentionRawTb,
    retentionReplicatedTb,
    ingressMbps,
    egressMbps,
    cacheRamGb,
    estimatedApiServers,
    estimatedDbShards,
    alerts,
  };
}

export function formatCompact(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)} G`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)} M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)} k`;
  if (n >= 100) return Math.round(n).toString();
  if (n >= 10) return n.toFixed(1);
  return n.toFixed(2);
}

export function formatStorageTb(tb: number): string {
  if (!Number.isFinite(tb) || tb <= 0) return '0 Go';
  if (tb >= 1024) return `${(tb / 1024).toFixed(2)} Po`;
  if (tb >= 1) return `${tb.toFixed(2)} To`;
  const gb = tb * 1024;
  if (gb >= 1) return `${gb.toFixed(1)} Go`;
  return `${(gb * 1024).toFixed(0)} Mo`;
}

export function formatBandwidthMbps(mbps: number): string {
  if (!Number.isFinite(mbps) || mbps <= 0) return '0 Mbps';
  if (mbps >= 1_000_000) return `${(mbps / 1_000_000).toFixed(2)} Tbps`;
  if (mbps >= 1_000) return `${(mbps / 1_000).toFixed(2)} Gbps`;
  return `${mbps.toFixed(1)} Mbps`;
}

/** Deterministic Senior Reviewer Audit aligned with the 5 evaluation dimensions in the video (0:02:16). */
export function auditSystemDesign(
  bp: SystemDesignBlueprint,
  metrics: SDCapacityMetrics,
  elapsedMinutes?: number
): SDAuditReport {
  const findings: SDAuditFinding[] = [];
  const spofNodeIds: string[] = [];

  const kinds = new Set(bp.nodes.map((n) => n.kind));

  // 1. SPOF detection on actual architecture canvas
  for (const node of bp.nodes) {
    if (node.kind === 'client' || node.kind === 'iot') continue;
    if (node.replicas <= 1) {
      spofNodeIds.push(node.id);
      const isCritical = node.kind === 'sql_db' || node.kind === 'nosql_db' || node.kind === 'lb' || node.kind === 'gateway' || node.kind === 'ws_gateway';
      findings.push({
        id: `spof-${node.id}`,
        severity: isCritical ? 'error' : 'warning',
        step: 2,
        nodeId: node.id,
        videoSec: 880,
        title: `SPOF détecté : ${node.label} (1 seul réplica)`,
        detail: `Ajoutez ≥ 2 réplicas Multi-AZ sur « ${node.label} » dans l’inspecteur HLD pour éviter une indisponibilité totale.`,
      });
    }
  }

  // 2. Requirements & Out-of-scope (Red Flag #1 from video: jumping straight to design)
  if (bp.outOfScope.filter((x) => x.trim().length > 0).length < 2) {
    findings.push({
      id: 'oos-low',
      severity: 'warning',
      step: 1,
      videoSec: 554,
      title: 'Périmètre « Hors-Scope » insuffisant',
      detail: 'En entretien senior, énoncez au moins 2 fonctionnalités explicitement hors périmètre pour cadrer les 45–60 min.',
    });
  }
  if (!bp.nonFunctional.checkpointValidated) {
    findings.push({
      id: 'chk-unval',
      severity: 'info',
      step: 1,
      videoSec: 590,
      title: 'Question de validation (Check-in) non cochée',
      detail: 'Validez toujours les exigences et hypothèses à voix haute avec l’interviewer avant de dessiner le HLD.',
    });
  }

  // 3. Architecture vs capacity checks
  if (!kinds.has('lb') && !kinds.has('gateway') && bp.nodes.length >= 3) {
    findings.push({
      id: 'no-lb',
      severity: 'error',
      step: 2,
      videoSec: 690,
      title: 'Aucun Load Balancer / API Gateway',
      detail: 'Ajoutez un Load Balancer ou API Gateway pour la répartition de charge, la terminaison TLS et le rate limiting.',
    });
  }
  if (bp.capacity.readToWriteRatio >= 10 && !kinds.has('cache') && !kinds.has('cdn')) {
    findings.push({
      id: 'no-cache',
      severity: 'warning',
      step: 2,
      videoSec: 750,
      title: 'Ratio Read-Heavy sans couche Cache/CDN',
      detail: `Votre ratio est ${bp.capacity.readToWriteRatio}:1 : ajoutez Redis ou un CDN pour protéger la base principale.`,
    });
  }
  if (metrics.dailyMediaTb >= 0.5 && !kinds.has('blob') && !kinds.has('cdn')) {
    findings.push({
      id: 'no-blob',
      severity: 'error',
      step: 2,
      videoSec: 1764,
      title: 'Flux médias sans Object Storage (S3) / CDN',
      detail: `Vous ingérez ${formatStorageTb(metrics.dailyMediaTb)}/jour de médias : ne stockez jamais ces binaires dans SQL.`,
    });
  }
  if (metrics.peakWriteQps >= 3000 && !kinds.has('queue')) {
    findings.push({
      id: 'no-queue',
      severity: 'warning',
      step: 2,
      videoSec: 9104,
      title: 'Fort débit d’écriture sans Message Queue',
      detail: 'Ajoutez Kafka/RabbitMQ pour lisser les pics (backpressure) et découpler notifications/analytics.',
    });
  }
  if (!kinds.has('monitoring')) {
    findings.push({
      id: 'no-obs',
      severity: 'info',
      step: 4,
      videoSec: 960,
      title: 'Bloc Observabilité absent du schéma',
      detail: 'Le cours insiste à l’étape 4 sur monitoring, logs, alerting (p99, 5xx, lag queue). Pensez à l’ajouter ou le documenter.',
    });
  }

  // 4. API & Data depth
  const hasMutation = bp.endpoints.some((e) => e.method === 'POST' || e.method === 'PUT');
  const hasIdempotentMutation = bp.endpoints.some((e) => (e.method === 'POST' || e.method === 'PUT' || e.method === 'WS') && e.idempotent);
  if (hasMutation && !hasIdempotentMutation) {
    findings.push({
      id: 'no-idemp',
      severity: 'warning',
      step: 3,
      videoSec: 4262,
      title: 'Aucune écriture marquée idempotente',
      detail: 'Pensez à spécifier un header Idempotency-Key sur les créations critiques (paiement, réservation, commande).',
    });
  }

  // 5. Trade-offs & Unmitigated scaling risks
  if (bp.tradeoffs.length < 2) {
    findings.push({
      id: 'few-tradeoffs',
      severity: 'warning',
      step: 5,
      videoSec: 1104,
      title: 'Peu de trade-offs documentés (Red Flag)',
      detail: 'Ne citez jamais une technologie sans l’alternative rejetée et ce que vous sacrifiez en échange.',
    });
  }
  const openCriticals = bp.scalingItems.filter((i) => !i.mitigated && i.severity === 'critical');
  for (const item of openCriticals) {
    findings.push({
      id: `open-${item.id}`,
      severity: 'error',
      step: 4,
      videoSec: item.videoSec,
      title: `Risque critique non mitigé : ${item.title}`,
      detail: item.mitigation,
    });
  }

  // Score the 5 evaluation dimensions from video (0:02:16)
  const commScore = Math.min(
    100,
    Math.round(
      (bp.functionalReqs.length >= 3 ? 35 : bp.functionalReqs.length * 10) +
        (bp.outOfScope.length >= 2 ? 30 : bp.outOfScope.length * 12) +
        (bp.nonFunctional.checkpointValidated ? 25 : 0) +
        (bp.usersAndPlatforms.trim().length > 10 ? 10 : 0)
    )
  );

  const structScore = Math.min(
    100,
    Math.round(
      (bp.nodes.length >= 4 ? 30 : bp.nodes.length * 7) +
        (bp.edges.length >= 3 ? 25 : bp.edges.length * 7) +
        (bp.flows.length >= 1 ? 20 : 0) +
        (bp.endpoints.length >= 3 ? 15 : bp.endpoints.length * 5) +
        (bp.tables.length >= 2 ? 10 : bp.tables.length * 5)
    )
  );

  const judgmentScore = Math.min(
    100,
    Math.round(
      (bp.tradeoffs.length >= 3 ? 50 : bp.tradeoffs.length * 16) +
        (bp.tradeoffs.every((t) => t.rejected.trim() && t.sacrificed.trim()) && bp.tradeoffs.length > 0 ? 25 : 8) +
        (kinds.has('lb') || kinds.has('gateway') ? 15 : 0) +
        (bp.extensions10x.length >= 2 ? 10 : bp.extensions10x.length * 5)
    )
  );

  const mitigatedRatio = bp.scalingItems.length > 0
    ? bp.scalingItems.filter((s) => s.mitigated).length / bp.scalingItems.length
    : 0.2;
  const spofPenalty = Math.min(45, spofNodeIds.length * 15);
  const depthScore = Math.max(
    15,
    Math.min(
      100,
      Math.round(
        50 * mitigatedRatio +
          (hasIdempotentMutation ? 20 : 5) +
          (kinds.has('monitoring') ? 15 : 5) +
          (bp.tables.some((t) => t.indexes.length > 0) ? 15 : 0) -
          spofPenalty * 0.55
      )
    )
  );

  let timeScore = 90;
  if (typeof elapsedMinutes === 'number' && elapsedMinutes > 0) {
    const budget = bp.interviewDurationMin;
    if (elapsedMinutes <= budget) {
      timeScore = Math.max(72, Math.min(100, Math.round(95 - Math.max(0, elapsedMinutes - budget * 0.85) * 1.2)));
    } else {
      timeScore = Math.max(40, Math.round(70 - (elapsedMinutes - budget) * 2));
    }
  } else {
    // Score pacing readiness based on coverage across all 5 steps
    const stepsFilled = [
      bp.functionalReqs.length >= 2,
      bp.nodes.length >= 4,
      bp.endpoints.length >= 2 && bp.tables.length >= 1,
      bp.scalingItems.length >= 2,
      bp.tradeoffs.length >= 2,
    ].filter(Boolean).length;
    timeScore = Math.round(30 + stepsFilled * 14);
  }

  const overallScore = Math.round(
    commScore * 0.2 +
      structScore * 0.2 +
      judgmentScore * 0.25 +
      depthScore * 0.25 +
      timeScore * 0.1
  );

  const level: SDAuditReport['level'] =
    overallScore >= 82 ? 'SENIOR READY' : overallScore >= 60 ? 'SOLID MID-LEVEL' : 'À STRUCTURER';

  return {
    overallScore,
    level,
    status: findings.some((f) => f.severity === 'error') ? 'ATTENTION' : 'IN SYNC',
    spofNodeIds,
    dimensions: [
      { key: 'communication', label: 'Communication & Cadre', score: commScore, hint: 'Exigences, hors-scope, check-in interviewer' },
      { key: 'structure', label: 'Pensée Structurée', score: structScore, hint: 'Couverture ordonnée des 5 étapes & flux' },
      { key: 'judgment', label: 'Jugement Technique', score: judgmentScore, hint: 'Choix justifiés + alternatives rejetées' },
      { key: 'depth', label: 'Profondeur Pratique', score: depthScore, hint: 'SPOF, idempotence, concurrence, observabilité' },
      { key: 'time', label: 'Gestion du Temps', score: timeScore, hint: `Budget ${bp.interviewDurationMin} min équilibré` },
    ],
    findings,
  };
}

/** Exports Mermaid flowchart LR + ER diagram for documentation / GitHub / Notion. */
export function generateSystemDesignMermaid(bp: SystemDesignBlueprint): string {
  const safeId = (id: string) => id.replace(/[^a-zA-Z0-9_]/g, '_');
  const esc = (s: string) => s.replace(/"/g, "'");

  const lines: string[] = [
    `%% Architecture HLD — ${bp.name}`,
    `%% Généré par MECHA-CORE // System Design Studio (Framework 5 étapes)`,
    `flowchart LR`,
  ];

  for (const n of bp.nodes) {
    const sid = safeId(n.id);
    const label = `${esc(n.label)}<br/><small>${esc(n.tech)} · ×${n.replicas} [${n.capMode}]</small>`;
    if (n.kind === 'sql_db' || n.kind === 'nosql_db' || n.kind === 'blob' || n.kind === 'search') {
      lines.push(`  ${sid}[("${label}")]`);
    } else if (n.kind === 'queue') {
      lines.push(`  ${sid}[["${label}"]]`);
    } else if (n.kind === 'client' || n.kind === 'iot') {
      lines.push(`  ${sid}(["${label}"])`);
    } else {
      lines.push(`  ${sid}["${label}"]`);
    }
  }

  for (const e of bp.edges) {
    const arrow = e.flowKind === 'async' ? '-.->' : '-->';
    lines.push(`  ${safeId(e.from)} ${arrow}|"${esc(e.protocol)}: ${esc(e.label)}"| ${safeId(e.to)}`);
  }

  if (bp.tables.length > 0) {
    lines.push('', `%% Modèle de Données (ERD)`, `erDiagram`);
    for (const t of bp.tables) {
      const tName = safeId(t.name).toUpperCase();
      lines.push(`  ${tName} {`);
      for (const c of t.columns) {
        const cleanType = c.type.replace(/[^a-zA-Z0-9_]/g, '_') || 'STRING';
        const keyFlag = c.key === 'PK' || c.key === 'FK' || c.key === 'UK' ? ` ${c.key}` : '';
        lines.push(`    ${cleanType} ${safeId(c.name)}${keyFlag}`);
      }
      lines.push(`  }`);
    }
  }

  return lines.join('\n');
}

/** Exports full Architecture Decision Record (ADR) & interview dossier in Markdown. */
export function generateSystemDesignMarkdown(
  bp: SystemDesignBlueprint,
  metrics: SDCapacityMetrics,
  audit: SDAuditReport
): string {
  const mermaid = generateSystemDesignMermaid(bp);
  const lines: string[] = [
    `# ADR / System Design — ${bp.name}`,
    ``,
    `> **Domaine** : ${bp.domainTag} · **Source** : ${bp.sourceLabel} · **Score Senior** : **${audit.overallScore}/100 (${audit.level})**`,
    `> **Méthodologie** : Framework en 5 étapes (*Design Software Systems Like a Senior Engineer*, freeCodeCamp / Hayk Simonyan — https://youtu.be/soTfFFIQQ8U?t=${bp.videoStartSec})`,
    ``,
    `## 1. Exigences & Estimations de Capacité`,
    `**Énoncé** : ${bp.prompt}`,
    ``,
    `**Utilisateurs & plateformes** : ${bp.usersAndPlatforms}`,
    ``,
    `### Exigences fonctionnelles`,
    ...bp.functionalReqs.map((r) => `- [${r.done ? 'x' : ' '}] **${r.id} (${r.priority})** — ${r.text}`),
    ``,
    `### Hors-périmètre explicite (Out of Scope)`,
    ...bp.outOfScope.map((o) => `- ${o}`),
    ``,
    `### Cibles non-fonctionnelles`,
    `- **Disponibilité SLA** : ${bp.nonFunctional.availabilitySla}`,
    `- **Latence p99** : ≤ ${bp.nonFunctional.latencyP99Ms} ms`,
    `- **Cohérence** : ${bp.nonFunctional.consistencyModel}`,
    `- **Durabilité** : ${bp.nonFunctional.durability}`,
    `- **Style architectural** : ${bp.nonFunctional.architectureStyle}`,
    ``,
    `### Back-of-the-Envelope Capacity Math`,
    `| Métrique | Valeur estimée |`,
    `|---|---|`,
    `| DAU / Ops jour | ${formatCompact(bp.capacity.dau)} DAU · ${formatCompact(metrics.totalOpsPerDay)} ops/j |`,
    `| QPS moyen (Read / Write) | **${formatCompact(metrics.avgQps)} QPS** (${formatCompact(metrics.readQps)} R/s · ${formatCompact(metrics.writeQps)} W/s) |`,
    `| QPS pic (×${bp.capacity.peakMultiplier}) | **${formatCompact(metrics.peakQps)} QPS** (Origin après cache : ${formatCompact(metrics.originReadQps)} R/s) |`,
    `| Stockage journalier | ${formatStorageTb(metrics.totalDailyStorageTb)}/j |`,
    `| Stockage ${bp.capacity.retentionYears} ans (×${bp.capacity.replicationFactor} repl.) | **${formatStorageTb(metrics.retentionReplicatedTb)}** |`,
    `| Bande passante In / Out | ${formatBandwidthMbps(metrics.ingressMbps)} / ${formatBandwidthMbps(metrics.egressMbps)} |`,
    `| RAM Cache Redis (hot ${bp.capacity.hotSetPct}%) | ~${metrics.cacheRamGb.toFixed(1)} Go |`,
    `| Estimation Serveurs API / Shards DB | ${metrics.estimatedApiServers} serveurs · ${metrics.estimatedDbShards} shards |`,
    ``,
    `## 2. Architecture Haut Niveau (Mermaid)`,
    '```mermaid',
    mermaid,
    '```',
    ``,
    `## 3. Contrats API`,
    `| Méthode | Endpoint | Auth | Idempotent | Résumé |`,
    `|---|---|---|---|---|`,
    ...bp.endpoints.map((e) => `| \`${e.method}\` | \`${e.path}\` | ${e.auth} | ${e.idempotent ? 'Oui' : 'Non'} | ${e.summary} |`),
    ``,
    `## 4. Scalabilité, Goulots & Résilience`,
    ...bp.scalingItems.map((s) => `- [${s.mitigated ? 'x' : ' '}] **${s.title}** (${s.severity.toUpperCase()}) — *Symptôme* : ${s.symptom} → *Mitigation* : ${s.mitigation}`),
    ``,
    `## 5. Trade-offs & Extensions ×10`,
    `| Décision | Choisi | Rejeté | Justification | Compromis assumé |`,
    `|---|---|---|---|---|`,
    ...bp.tradeoffs.map((t) => `| ${t.topic} | **${t.chosen}** | ${t.rejected} | ${t.rationale} | ${t.sacrificed} |`),
    ``,
    `### Extensions ×10`,
    ...bp.extensions10x.map((x) => `- ${x}`),
    ``,
    `## 6. Grille d’Évaluation Senior (5 dimensions)`,
    ...audit.dimensions.map((d) => `- **${d.label}** : **${d.score}/100** — *${d.hint}*`),
  ];

  return lines.join('\n');
}

const VALID_KINDS = new Set<SDNodeKind>(Object.keys(NODE_STYLE_MAP) as SDNodeKind[]);

/** Generates a brand-new System Design blueprint via Gemini (or instant deterministic local template offline). */
export async function generateCustomSystemDesign(
  userPrompt: string,
  geminiConfig: GeminiConfig,
  onLog?: TelemetryEmitter
): Promise<{ blueprint: SystemDesignBlueprint; mode: 'gemini' | 'local' }> {
  const cleanPrompt = userPrompt.trim();
  if (!geminiConfig.apiKey.trim()) {
    return { blueprint: buildLocalCustomBlueprint(cleanPrompt), mode: 'local' };
  }

  onLog?.(
    'SYSML',
    'info',
    `Génération System Design IA (Framework 5 étapes) pour : « ${cleanPrompt.slice(0, 60)} »…`
  );

  const systemInstruction = `Tu es un Staff / Principal Software Engineer expert en System Design (méthodologie en 5 étapes de Hayk Simonyan / freeCodeCamp).
Génère en JSON STRICT et en FRANÇAIS un blueprint complet d'architecture logicielle pour le système demandé.
Contraintes :
- Coordonnées des nœuds x dans [30..840], y dans [45..365], width ~158, height ~72, bien espacés de gauche à droite (Client → LB/GW → Services → Cache/DB/Queue/Blob).
- kind parmi: client, iot, dns, cdn, lb, gateway, ws_gateway, service, cache, sql_db, nosql_db, search, blob, queue, worker, payment, monitoring.
- capMode parmi: CP, AP, Stateless, Edge.
- replicas >= 2 pour tous les nœuds critiques sauf client/iot.
- 6 à 10 nœuds, 6 à 13 arêtes (from/to valides), 1 ou 2 flows animés, 4 à 6 endpoints REST/WS, 2 ou 3 tables de données, 4 à 5 scalingItems, 3 à 4 tradeoffs (avec rejected & sacrificed remplis), 3 extensions10x.
- Renvoie UNIQUEMENT un objet JSON valide avec les champs: name, subtitle, domainTag, prompt, usersAndPlatforms, functionalReqs, outOfScope, nonFunctional, capacity, nodes, edges, flows, endpoints, tables, scalingItems, tradeoffs, extensions10x, notes.`;

  const { data } = await callGeminiStructured<Partial<SystemDesignBlueprint>>(
    geminiConfig,
    systemInstruction,
    [{ text: `Conçois le système suivant : ${cleanPrompt}` }],
    undefined,
    onLog
  );

  const base = buildLocalCustomBlueprint(cleanPrompt);
  const sanitizedNodes = Array.isArray(data.nodes) && data.nodes.length >= 3
    ? data.nodes.map((n, i) => ({
        id: String(n.id || `n${i + 1}`),
        kind: VALID_KINDS.has(n.kind as SDNodeKind) ? (n.kind as SDNodeKind) : 'service',
        label: String(n.label || `Bloc ${i + 1}`),
        tech: String(n.tech || 'Service'),
        role: String(n.role || 'Composant système'),
        x: Math.max(20, Math.min(890, Number(n.x) || 60 + (i % 4) * 220)),
        y: Math.max(30, Math.min(390, Number(n.y) || 80 + Math.floor(i / 4) * 140)),
        width: Math.max(135, Math.min(195, Number(n.width) || 160)),
        height: Math.max(64, Math.min(86, Number(n.height) || 74)),
        capMode: (['CP', 'AP', 'Stateless', 'Edge'].includes(String(n.capMode)) ? n.capMode : 'Stateless') as SystemDesignBlueprint['nodes'][number]['capMode'],
        replicas: Math.max(1, Math.min(500, Math.round(Number(n.replicas) || 2))),
        ttl: n.ttl ? String(n.ttl) : undefined,
        shardKey: n.shardKey ? String(n.shardKey) : undefined,
        notes: n.notes ? String(n.notes) : undefined,
      }))
    : base.nodes;

  const nodeIds = new Set(sanitizedNodes.map((n) => n.id));
  const sanitizedEdges = Array.isArray(data.edges) && data.edges.length >= 2
    ? data.edges
        .filter((e) => nodeIds.has(String(e.from)) && nodeIds.has(String(e.to)))
        .map((e, i) => ({
          id: String(e.id || `e${i + 1}`),
          from: String(e.from),
          to: String(e.to),
          protocol: (['HTTPS', 'WebSocket', 'gRPC', 'SQL', 'RESP', 'Kafka', 'Signed/Range', 'MQTT', 'Push'].includes(String(e.protocol))
            ? e.protocol
            : 'HTTPS') as SystemDesignBlueprint['edges'][number]['protocol'],
          flowKind: (['read', 'write', 'async', 'media', 'realtime'].includes(String(e.flowKind))
            ? e.flowKind
            : 'read') as SystemDesignBlueprint['edges'][number]['flowKind'],
          label: String(e.label || 'Flux'),
          encrypted: Boolean(e.encrypted),
        }))
    : base.edges;

  const merged: SystemDesignBlueprint = {
    ...base,
    id: `sd-ai-${Date.now().toString(36)}`,
    name: String(data.name || base.name),
    subtitle: String(data.subtitle || 'Généré par Gemini · Framework 5 étapes'),
    domainTag: String(data.domainTag || 'Custom · IA'),
    sourceLabel: `Gemini (${geminiConfig.model})`,
    prompt: cleanPrompt,
    usersAndPlatforms: String(data.usersAndPlatforms || base.usersAndPlatforms),
    functionalReqs: Array.isArray(data.functionalReqs) && data.functionalReqs.length > 0 ? data.functionalReqs : base.functionalReqs,
    outOfScope: Array.isArray(data.outOfScope) && data.outOfScope.length > 0 ? data.outOfScope : base.outOfScope,
    nonFunctional: data.nonFunctional ? { ...base.nonFunctional, ...data.nonFunctional } : base.nonFunctional,
    capacity: data.capacity ? { ...base.capacity, ...data.capacity } : base.capacity,
    nodes: sanitizedNodes,
    edges: sanitizedEdges,
    flows: Array.isArray(data.flows) && data.flows.length > 0 ? data.flows : base.flows,
    endpoints: Array.isArray(data.endpoints) && data.endpoints.length > 0 ? data.endpoints : base.endpoints,
    tables: Array.isArray(data.tables) && data.tables.length > 0 ? data.tables : base.tables,
    scalingItems: Array.isArray(data.scalingItems) && data.scalingItems.length > 0 ? data.scalingItems : base.scalingItems,
    tradeoffs: Array.isArray(data.tradeoffs) && data.tradeoffs.length > 0 ? data.tradeoffs : base.tradeoffs,
    extensions10x: Array.isArray(data.extensions10x) && data.extensions10x.length > 0 ? data.extensions10x : base.extensions10x,
    notes: String(data.notes || base.notes),
  };

  onLog?.(
    'SYSML',
    'success',
    `Blueprint System Design « ${merged.name} » généré (${merged.nodes.length} blocs, ${merged.endpoints.length} endpoints).`
  );

  return { blueprint: merged, mode: 'gemini' };
}

function buildLocalCustomBlueprint(prompt: string): SystemDesignBlueprint {
  const lower = prompt.toLowerCase();
  const isMedia = /video|youtube|netflix|tiktok|photo|instagram|image|stream/.test(lower);
  const isRealtime = /uber|chat|slack|discord|live|notif|socket|game|jeu|gps/.test(lower);
  const isPay = /pay|stripe|bank|banque|wallet|ticket|commerce|shop|amazon/.test(lower);

  const bp = cloneBlueprint(PRESET_BLANK_STARTER);
  bp.id = `sd-custom-${Date.now().toString(36)}`;
  bp.name = prompt.length > 44 ? `${prompt.slice(0, 42)}…` : prompt || 'Nouveau Système';
  bp.subtitle = isMedia
    ? 'Gabarit local · Profil Média / Read-Heavy (CDN + S3)'
    : isRealtime
      ? 'Gabarit local · Profil Temps Réel / Event-Driven'
      : isPay
        ? 'Gabarit local · Profil Transactionnel ACID & Idempotent'
        : 'Gabarit local · Architecture 4+ blocs (Framework 5 étapes)';
  bp.domainTag = isMedia ? 'Média · Custom' : isRealtime ? 'Temps Réel · Custom' : isPay ? 'ACID · Custom' : 'Custom · Local';
  bp.sourceLabel = 'Générateur local (sans clé Gemini)';
  bp.prompt = prompt;
  bp.nonFunctional.checkpointValidated = true;
  bp.outOfScope = [
    'Recommandations ML avancées et personnalisation IA hors MVP',
    'Back-office comptable, facturation fiscale et reporting BI complet',
  ];

  // Upgrade replicas to avoid immediate SPOF on DB/cache
  bp.nodes = bp.nodes.map((n) => ({
    ...n,
    replicas: n.kind === 'client' ? 1 : Math.max(2, n.replicas),
  }));

  if (isMedia) {
    bp.capacity.mediaWritePct = 3;
    bp.capacity.avgMediaMb = 25;
    bp.capacity.readToWriteRatio = 40;
    bp.nodes.push(
      { id: 'n-cdn', kind: 'cdn', label: 'CDN Edge', tech: 'CloudFront', role: 'Streaming / cache binaire', x: 295, y: 55, width: 162, height: 70, capMode: 'AP', replicas: 8, ttl: '24 h' },
      { id: 'n-s3', kind: 'blob', label: 'Object Storage', tech: 'Amazon S3', role: 'Stockage média durable', x: 525, y: 55, width: 162, height: 70, capMode: 'AP', replicas: 3 }
    );
    bp.edges.push(
      { id: 'ce1', from: 'n-cli', to: 'n-cdn', protocol: 'Signed/Range', flowKind: 'media', label: 'Signed URL chunks', encrypted: true },
      { id: 'ce2', from: 'n-cdn', to: 'n-s3', protocol: 'Signed/Range', flowKind: 'media', label: 'Origin pull' },
      { id: 'ce3', from: 'n-api', to: 'n-s3', protocol: 'HTTPS', flowKind: 'write', label: 'Pre-signed upload' }
    );
  }
  if (isRealtime || isPay) {
    bp.nodes.push(
      { id: 'n-mq', kind: 'queue', label: 'Event Bus Kafka', tech: 'Apache Kafka', role: 'Découplage asynchrone', x: 525, y: 345, width: 165, height: 68, capMode: 'AP', replicas: 3 },
      { id: 'n-wrk', kind: 'worker', label: 'Workers Async', tech: 'Consumer Pool', role: 'Notifications & webhooks', x: 755, y: 365, width: 165, height: 68, capMode: 'Stateless', replicas: 3 }
    );
    bp.edges.push(
      { id: 'qe1', from: 'n-api', to: 'n-mq', protocol: 'Kafka', flowKind: 'async', label: 'Domain events' },
      { id: 'qe2', from: 'n-mq', to: 'n-wrk', protocol: 'Kafka', flowKind: 'async', label: 'Consume batch' }
    );
  }
  if (isPay) {
    bp.endpoints[1] = {
      id: 'sep2',
      method: 'POST',
      path: '/api/v1/transactions',
      summary: 'Créer une transaction atomique (Idempotency-Key obligatoire)',
      auth: 'JWT',
      idempotent: true,
      requestSample: 'Header: Idempotency-Key: uuid-v4\n{ "amount_cents": 4900, "currency": "EUR" }',
    };
  }

  bp.nodes.push({
    id: 'n-obs',
    kind: 'monitoring',
    label: 'Observabilité',
    tech: 'Prometheus · Grafana',
    role: 'p99, 5xx, saturation DB',
    x: 70,
    y: 345,
    width: 162,
    height: 66,
    capMode: 'AP',
    replicas: 2,
  });

  bp.tradeoffs.push({
    id: 'str-2',
    topic: 'Cohérence vs Disponibilité (CAP)',
    chosen: isPay ? 'CP (ACID PostgreSQL sur cœur critique)' : 'Hybride CP (écritures) + AP (cache/CDN)',
    rejected: 'Eventual consistency globale sans verrou',
    rationale: 'Garantit l’intégrité des données critiques tout en gardant une latence basse en lecture.',
    sacrificed: 'Légère sur-complexité d’invalidation du cache.',
    videoSec: 760,
  });

  bp.scalingItems = [
    { id: 'csc-1', category: 'spof', title: 'Redondance Multi-AZ active', symptom: 'Panne d’une zone de disponibilité.', mitigation: '≥ 2 réplicas sur LB, API, Cache et DB primaire + standby.', severity: 'critical', mitigated: true, videoSec: 880 },
    { id: 'csc-2', category: 'observability', title: 'Seuils d’alerte p99 & taux d’erreur', symptom: 'Dégradation invisible sous pic de charge.', mitigation: 'Alertes Grafana sur p99 > 250 ms, 5xx > 0.5 %, CPU DB > 75 %.', severity: 'high', mitigated: false, videoSec: 960 },
  ];

  return bp;
}
