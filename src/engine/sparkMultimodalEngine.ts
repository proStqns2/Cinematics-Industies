import { GoogleGenAI } from '@google/genai';
import type { GeminiConfig, MechaProject } from '../types/mecha';
import type {
  SDEdge,
  SDNode,
  SystemDesignBlueprint,
} from '../types/systemDesign';
import {
  generateSparkMechanism,
  type SparkGenerationOptions,
} from './sparkGenerator';
import {
  runFourAgentPipeline,
  type TelemetryEmitter,
} from './geminiOrchestrator';
import { generateCustomSystemDesign } from './systemDesignEngine';
import { createBlankSystemDesignBlueprint } from '../components/system-design/SystemDesignVisualStudio';
import {
  deriveExtendedSysmlFromProject,
  saveExtendedSysml,
  type SysMLExtendedBundle,
} from '../sysml/sysmlExtendedTypes';
import { computeMechanicalAnalysis } from '../utils/mechanicalCalc';

export interface UploadedImageInput {
  name: string;
  mimeType: string;
  base64: string; // raw base64 without data: prefix
  dataUrl: string;
  sizeBytes: number;
}

export interface SparkMission1Result {
  project: MechaProject;
  sysmlExtended: SysMLExtendedBundle;
  mode: 'gemini-vision' | 'gemini-text' | 'server-proxy' | 'local-engine';
  modelUsed: string;
  generatedImageUrl?: string | null;
  blueprintSvg: string;
  summary: string;
}

export interface SparkMission2Result {
  blueprint: SystemDesignBlueprint;
  mode: 'gemini-vision' | 'gemini-text' | 'server-proxy' | 'local-engine';
  modelUsed: string;
  summary: string;
}

/** Read an image File into base64 + dataUrl for Gemini Vision or local analysis. */
export async function readImageFile(file: File): Promise<UploadedImageInput> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossible de lire le fichier image.'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const comma = dataUrl.indexOf(',');
      const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
      resolve({
        name: file.name,
        mimeType: file.type || 'image/png',
        base64,
        dataUrl,
        sizeBytes: file.size,
      });
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Generates a crisp standalone CAD Blueprint SVG string for any MechaProject
 * (always succeeds offline & serves as downloadable HD vector image).
 */
export function renderEngineeringBlueprintSvg(project: MechaProject): string {
  const analysis = computeMechanicalAnalysis(project);
  const w = 1200;
  const h = 680;

  const xs = project.joints.map((j) => j.position.x);
  const ys = project.joints.map((j) => j.position.y);
  const minX = xs.length ? Math.min(...xs) - 40 : -120;
  const maxX = xs.length ? Math.max(...xs) + 40 : 120;
  const minY = ys.length ? Math.min(...ys) - 40 : -80;
  const maxY = ys.length ? Math.max(...ys) + 40 : 80;
  const spanX = Math.max(120, maxX - minX);
  const spanY = Math.max(90, maxY - minY);
  const scale = Math.min(760 / spanX, 390 / spanY);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const sx = (x: number) => 580 + (x - cx) * scale;
  const sy = (y: number) => 310 - (y - cy) * scale;

  const solidColor = (id: string) =>
    project.solids.find((s) => s.id === id)?.color ?? '#34d399';

  const gridLines: string[] = [];
  for (let gx = 40; gx <= w - 40; gx += 40) {
    gridLines.push(`<line x1="${gx}" y1="40" x2="${gx}" y2="${h - 40}" stroke="#10b981" stroke-opacity="0.09" stroke-width="1"/>`);
  }
  for (let gy = 40; gy <= h - 40; gy += 40) {
    gridLines.push(`<line x1="40" y1="${gy}" x2="${w - 40}" y2="${gy}" stroke="#10b981" stroke-opacity="0.09" stroke-width="1"/>`);
  }

  // Build connecting solid segments (from explicit segments OR consecutive joints sharing a solid)
  const segSvg: string[] = [];
  if (project.kinematics.segments.length > 0) {
    for (const seg of project.kinematics.segments) {
      const col = solidColor(seg.solidId);
      segSvg.push(
        `<line x1="${sx(seg.from.x).toFixed(1)}" y1="${sy(seg.from.y).toFixed(1)}" x2="${sx(seg.to.x).toFixed(1)}" y2="${sy(seg.to.y).toFixed(1)}" stroke="${col}" stroke-width="4.5" stroke-linecap="round"/>`
      );
    }
  } else {
    for (let i = 0; i < project.joints.length; i++) {
      for (let k = i + 1; k < project.joints.length; k++) {
        const a = project.joints[i];
        const b = project.joints[k];
        const shared = [a.solid2, a.solid1].find((s) => s !== 'S0' && (s === b.solid1 || s === b.solid2));
        if (shared) {
          segSvg.push(
            `<line x1="${sx(a.position.x).toFixed(1)}" y1="${sy(a.position.y).toFixed(1)}" x2="${sx(b.position.x).toFixed(1)}" y2="${sy(b.position.y).toFixed(1)}" stroke="${solidColor(shared)}" stroke-width="4" stroke-linecap="round"/>`
          );
        }
      }
    }
  }

  const jointSvg = project.joints
    .map((j) => {
      const px = sx(j.position.x).toFixed(1);
      const py = sy(j.position.y).toFixed(1);
      const c1 = solidColor(j.solid1);
      const c2 = solidColor(j.solid2);
      const esc = (t: string) => t.replace(/[<>&"]/g, '');
      return `
        <g transform="translate(${px},${py})">
          <circle r="15" fill="#04100c" stroke="${c1}" stroke-width="2.6"/>
          <circle r="5.5" fill="${c2}"/>
          <text y="-22" text-anchor="middle" fill="#f8fafc" font-family="monospace" font-size="12" font-weight="700">${esc(j.centerLabel)} (${esc(j.id)})</text>
          <text y="30" text-anchor="middle" fill="#6ee7b7" font-family="monospace" font-size="10">${esc(j.type)} · ${j.ddl} ddl</text>
        </g>`;
    })
    .join('');

  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="#040b09"/>
  ${gridLines.join('')}
  <rect x="28" y="28" width="${w - 56}" height="${h - 56}" fill="none" stroke="#10b981" stroke-opacity="0.55" stroke-width="2"/>
  <rect x="34" y="34" width="${w - 68}" height="${h - 68}" fill="none" stroke="#d4af37" stroke-opacity="0.32" stroke-width="1"/>
  <text x="56" y="72" fill="#d4af37" font-family="monospace" font-size="12" font-weight="700" letter-spacing="3">SI-SPARK // PLAN NORMALISÉ ISO 3952 — LATVERIA BLUEPRINT</text>
  <text x="56" y="102" fill="#ffffff" font-family="sans-serif" font-size="24" font-weight="800">${esc(project.name.slice(0, 56))}</text>
  <g>${segSvg.join('')}</g>
  <g>${jointSvg}</g>
  <!-- Cartouche ISO -->
  <rect x="${w - 430}" y="${h - 142}" width="390" height="102" fill="#061611" stroke="#10b981" stroke-width="1.5"/>
  <line x1="${w - 430}" y1="${h - 108}" x2="${w - 40}" y2="${h - 108}" stroke="#10b981" stroke-opacity="0.45"/>
  <text x="${w - 414}" y="${h - 120}" fill="#6ee7b7" font-family="monospace" font-size="12" font-weight="700">SI-STUDIO · DÉVELOPPEMENT DE RYAD YAZIDI</text>
  <text x="${w - 414}" y="${h - 86}" fill="#e2e8f0" font-family="monospace" font-size="11">Solides N=${analysis.N}  |  Liaisons L=${analysis.L}  |  Cycles γ=${analysis.gamma}</text>
  <text x="${w - 414}" y="${h - 66}" fill="#fcd34d" font-family="monospace" font-size="11">Mobilité m=${analysis.m}  |  Hyperstaticité h=${analysis.h} (${analysis.status})</text>
  <text x="${w - 414}" y="${h - 48}" fill="#94a3b8" font-family="monospace" font-size="10">SysML: ${project.requirements.length} REQ · ${project.bddBlocks.length} BDD · ${project.ibd.connectors.length} IBD  |  ${new Date().toISOString().slice(0, 10)}</text>
</svg>`;
}

/**
 * MISSION 1 — Prompt AND/OR Image -> Kinematic ISO 3952 + Full 7-diagram SysML Suite (+ optional Gemini image gen).
 */
export async function runSparkMission1Mechanical(params: {
  prompt: string;
  image?: UploadedImageInput | null;
  options: SparkGenerationOptions;
  generateRasterImage?: boolean;
  geminiConfig: GeminiConfig;
  onLog?: TelemetryEmitter;
}): Promise<SparkMission1Result> {
  const { prompt, image, options, generateRasterImage, geminiConfig, onLog } = params;
  const hasKey = geminiConfig.apiKey.trim().length > 0;
  const cleanPrompt =
    prompt.trim() ||
    (image
      ? `Analyse l'image mécanique « ${image.name} » et reconstruis son schéma cinématique normalisé ISO 3952 complet avec ses solides, liaisons et diagrammes SysML.`
      : 'Système bielle-manivelle isostatique à commande rotative');

  let project: MechaProject;
  let mode: SparkMission1Result['mode'] = 'local-engine';
  let modelUsed = 'Synthétiseur analytique SI-SPARK (local)';
  let summary = '';

  // Case A: User uploaded an image of a mechanical system!
  if (image) {
    if (hasKey) {
      onLog?.('VISION', 'info', `SI-SPARK Vision · Analyse de « ${image.name} » via Gemini (${geminiConfig.model})…`);
      try {
        const visionRes = await runFourAgentPipeline(
          {
            kind: 'image',
            fileName: image.name,
            fileSizeBytes: image.sizeBytes,
            frames: [
              {
                id: 'spark-img-1',
                label: image.name,
                dataUrl: image.dataUrl,
                mimeType: image.mimeType === 'image/png' ? 'image/png' : 'image/jpeg',
                selected: true,
              },
            ],
            extractedText: '',
            annotations: [],
            userContextPrompt: cleanPrompt,
          },
          geminiConfig,
          {
            onLog: onLog ?? (() => {}),
            onStep: () => {},
          }
        );
        project = visionRes.project;
        mode = 'gemini-vision';
        modelUsed = `${geminiConfig.model} (Vision 4-agents)`;
        summary = `Image « ${image.name} » analysée par Gemini Vision : ${project.solids.length} solides, ${project.joints.length} liaisons ISO 3952 et suite SysML 7 diagrammes construits.`;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erreur Vision';
        onLog?.('VISION', 'warn', `Repli sur analyseur structuré après erreur Gemini Vision : ${msg}`);
        const fb = await generateSparkMechanism(
          `${cleanPrompt} (fichier: ${image.name})`,
          { ...geminiConfig, apiKey: '' },
          options,
          onLog
        );
        project = fb.project;
        mode = 'local-engine';
        modelUsed = 'Repli local (échec API Vision)';
        summary = `Repli analytique appliqué pour « ${image.name} » (${msg}). Vérifiez votre clé Gemini ou le quota.`;
      }
    } else {
      // Try backend proxy first in case server GEMINI_API_KEY is configured
      let proxyOk = false;
      try {
        const resp = await fetch('/api/v1/spark/vision-to-schema', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: cleanPrompt,
            imageName: image.name,
            mimeType: image.mimeType,
            imageBase64: image.base64.slice(0, 1_800_000),
          }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as { mode?: string; hintPrompt?: string };
          if (data?.hintPrompt) {
            const fb = await generateSparkMechanism(
              data.hintPrompt,
              geminiConfig,
              options,
              onLog
            );
            project = fb.project;
            const isServerVision = data.mode === 'gemini-server-vision' || data.mode === 'gemini-server';
            mode = isServerVision ? 'server-proxy' : 'local-engine';
            modelUsed = isServerVision ? 'Express Gemini Proxy (Vision)' : 'Synthétiseur local (ajoutez une clé Gemini pour la vision réelle)';
            summary =
              isServerVision
                ? `Image « ${image.name} » analysée côté serveur via Gemini Vision.`
                : `Mode local : renseignez votre clé API Gemini pour lire visuellement les pièces de « ${image.name} ». Schéma initial généré depuis votre description.`;
            proxyOk = true;
          }
        }
      } catch {
        // proxy unavailable -> local fallback below
      }
      if (!proxyOk) {
        const fb = await generateSparkMechanism(
          `${cleanPrompt} ${image.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ')}`,
          geminiConfig,
          options,
          onLog
        );
        project = fb.project;
        mode = 'local-engine';
        modelUsed = 'Moteur local (sans clé Gemini active)';
        summary = `Image « ${image.name} » reçue — ajoutez votre clé API Gemini pour l’extraction visuelle réelle des liaisons. Schéma éditable pré-assemblé à partir de votre prompt.`;
      }
    }
  } else {
    // Case B: Text Prompt -> Kinematic ISO 3952 + SysML
    const res = await generateSparkMechanism(cleanPrompt, geminiConfig, options, onLog);
    project = res.project;
    mode = res.mode === 'gemini' ? 'gemini-text' : 'local-engine';
    modelUsed = res.modelUsed;
    summary =
      res.mode === 'gemini'
        ? `Mécanisme « ${project.name} » synthétisé par Gemini (${res.modelUsed}) avec ${project.solids.length} solides et ${project.joints.length} liaisons ISO 3952.`
        : hasKey
        ? `Appel Gemini indisponible (${res.modelUsed}) — schéma « ${project.name} » assemblé via le moteur analytique local (${project.solids.length} solides, ${project.joints.length} liaisons).`
        : `Mode analytique local actif : « ${project.name} » (${project.solids.length} solides, ${project.joints.length} liaisons). Ajoutez votre clé API Gemini dans l'inspecteur pour activer le mode IA temps réel.`;
  }

  // Derive & persist full 7-diagram SysML extended bundle (STM, SEQ, UC, ACT)!
  const sysmlExtended = deriveExtendedSysmlFromProject(project!);
  saveExtendedSysml(project!.id, sysmlExtended);

  // Optional Gemini raster diagram image generation if user checked it & has key
  let generatedImageUrl: string | null = null;
  if (generateRasterImage && hasKey) {
    try {
      const ai = new GoogleGenAI({ apiKey: geminiConfig.apiKey.trim() });
      const imgResp = await ai.models.generateImages({
        model: 'imagen-3.0-generate-002',
        prompt: `Clean high-precision dark technical engineering CAD blueprint of ${project!.name}: ${cleanPrompt}. Normalized ISO 3952 mechanical schematic lines in luminous emerald cyan and gold on dark obsidian millimeter grid, sharp vector technical drafting style, no watermark.`,
        config: { numberOfImages: 1, aspectRatio: '16:9' },
      });
      const bytes = imgResp.generatedImages?.[0]?.image?.imageBytes;
      if (bytes) {
        generatedImageUrl = `data:image/png;base64,${bytes}`;
        onLog?.('VISION', 'success', 'Image Blueprint HD générée par Gemini Imagen 3.');
      }
    } catch {
      // Fallback transparently to crisp local vector blueprint SVG
      onLog?.('VISION', 'info', 'Imagen 3 indisponible sur cette clé — plan vectoriel SVG HD généré localement.');
    }
  }

  const blueprintSvg = renderEngineeringBlueprintSvg(project!);

  return {
    project: project!,
    sysmlExtended,
    mode,
    modelUsed,
    generatedImageUrl,
    blueprintSvg,
    summary,
  };
}

/**
 * Tailored deterministic System Design topology generator driven directly by keywords
 * in the user's prompt so local mode builds genuinely custom IT architectures (never one canned template).
 */
export function buildTailoredLocalSystemDesign(prompt: string): SystemDesignBlueprint {
  const q = prompt.toLowerCase();
  const titleRaw = prompt
    .replace(/^(conçois|crée|génère|design|build|architecture|système|un|une|de|d'|du)\s+/gi, '')
    .trim();
  const name = (titleRaw.slice(0, 48) || 'Système Distribué Custom').replace(/^\w/, (c) => c.toUpperCase());

  const bp = createBlankSystemDesignBlueprint(name);
  bp.prompt = prompt;
  bp.subtitle = `Architecture générée par SI-SPARK pour : « ${prompt.slice(0, 72)} »`;

  const hasVideo = /video|vidéo|stream|netflix|youtube|twitch|audio|spotify|media|média/.test(q);
  const hasChat = /chat|whatsapp|messag|realtime|temps réel|notif|slack|discord|collab|socket|live/.test(q);
  const hasAi = /ia|ai|llm|rag|gpt|gemini|vector|ml|gpu|agent|chatbot|recommand/.test(q);
  const hasPay = /pay|stripe|bank|banque|fintech|e-?commerce|shop|commande|booking|réserv|uber|wallet/.test(q);
  const hasKafka = /kafka|event|spark|analytics|big data|pipeline|log|telemetry|télémétrie|iot|capteur/.test(q);
  const hasSearch = /search|recherche|elastic|catalogue|feed|social|twitter|instagram|tiktok|uber|geo/.test(q);
  const hasIot = /iot|capteur|robot|méca|jumeau|mqtt|drone|usine|capteurs|edge/.test(q);

  const nodes: SDNode[] = [];
  const edges: SDEdge[] = [];
  const addN = (n: Omit<SDNode, 'width' | 'height'>) => {
    nodes.push({ ...n, width: 185, height: 82 });
  };
  const addE = (e: Omit<SDEdge, 'id'>) => {
    edges.push({ id: `e-${edges.length + 1}`, encrypted: true, ...e });
  };

  // Tier 0: Clients
  addN({
    id: 'client-web',
    kind: hasIot ? 'iot' : 'client',
    label: hasIot ? 'Capteurs / Terminaux IoT' : 'Clients Web & Mobile',
    tech: hasIot ? 'MQTT / Edge Firmware' : 'React / iOS / Android',
    role: 'Utilisateurs & devices finaux',
    x: 40,
    y: 190,
    capMode: 'Edge',
    replicas: 3,
  });

  // Tier 1: Edge
  addN({
    id: 'edge-dns',
    kind: hasVideo ? 'cdn' : 'dns',
    label: hasVideo ? 'CDN Global Edge' : 'DNS + WAF Edge',
    tech: hasVideo ? 'CloudFront / Fastly HLS' : 'Cloudflare Anycast',
    role: hasVideo ? 'Distribution vidéo & assets proche client' : 'Résolution DNS & protection DDoS',
    x: 280,
    y: 90,
    capMode: 'Edge',
    replicas: 4,
  });
  addN({
    id: 'net-lb',
    kind: 'lb',
    label: 'Load Balancer L7',
    tech: 'Envoy / NGINX / ALB',
    role: 'TLS 1.3 offload & équilibrage Multi-AZ',
    x: 280,
    y: 270,
    capMode: 'Stateless',
    replicas: 2,
  });
  addE({ from: 'client-web', to: 'edge-dns', protocol: 'HTTPS', flowKind: hasVideo ? 'media' : 'read', label: hasVideo ? 'HLS/DASH' : 'DNS/TLS' });
  addE({ from: 'client-web', to: 'net-lb', protocol: hasIot ? 'MQTT' : 'HTTPS', flowKind: 'read', label: hasIot ? 'MQTT TLS' : 'HTTPS/2' });

  // Tier 2: Gateway / WS
  addN({
    id: 'api-gw',
    kind: 'gateway',
    label: 'API Gateway',
    tech: 'Kong / Auth JWT / RL',
    role: 'Authentification, quotas & routage',
    x: 530,
    y: 190,
    capMode: 'Stateless',
    replicas: 3,
  });
  addE({ from: 'net-lb', to: 'api-gw', protocol: 'HTTPS', flowKind: 'read', label: 'Route' });

  if (hasChat) {
    addN({
      id: 'ws-hub',
      kind: 'ws_gateway',
      label: 'WebSocket Hub',
      tech: 'Go / Socket.io Cluster',
      role: 'Push temps réel bidirectionnel',
      x: 530,
      y: 350,
      capMode: 'AP',
      replicas: 3,
    });
    addE({ from: 'net-lb', to: 'ws-hub', protocol: 'WebSocket', flowKind: 'realtime', label: 'WS Duplex' });
  }

  // Tier 3: Core Services
  addN({
    id: 'svc-core',
    kind: 'service',
    label: 'Core Domain API',
    tech: 'Node / Express / Go',
    role: 'Logique métier principale',
    x: 780,
    y: 120,
    capMode: 'Stateless',
    replicas: 4,
  });
  addE({ from: 'api-gw', to: 'svc-core', protocol: 'gRPC', flowKind: 'read', label: 'gRPC' });

  if (hasAi) {
    addN({
      id: 'svc-llm',
      kind: 'service',
      label: 'AI / LLM Inference',
      tech: 'Gemini / vLLM GPU Pool',
      role: 'Orchestration RAG & génération IA',
      x: 780,
      y: 280,
      capMode: 'Stateless',
      replicas: 2,
    });
    addE({ from: 'api-gw', to: 'svc-llm', protocol: 'gRPC', flowKind: 'realtime', label: 'Stream tokens' });
  }

  if (hasPay) {
    addN({
      id: 'svc-pay',
      kind: 'payment',
      label: 'Billing & Ledger',
      tech: 'Stripe / ACID Idempotent',
      role: 'Paiements sécurisés & double-écriture',
      x: 780,
      y: hasAi ? 430 : 280,
      capMode: 'CP',
      replicas: 2,
    });
    addE({ from: 'api-gw', to: 'svc-pay', protocol: 'gRPC', flowKind: 'write', label: 'Idempotency-Key' });
  }

  // Tier 4: Cache + Streaming
  addN({
    id: 'cache-redis',
    kind: 'cache',
    label: 'Redis Cluster',
    tech: 'Redis 7 In-Memory',
    role: 'Cache chaud, sessions & Pub/Sub',
    x: 1040,
    y: 60,
    capMode: 'AP',
    replicas: 3,
  });
  addE({ from: 'svc-core', to: 'cache-redis', protocol: 'RESP', flowKind: 'read', label: 'Cache 85%' });
  if (hasChat) {
    addE({ from: 'ws-hub', to: 'cache-redis', protocol: 'RESP', flowKind: 'realtime', label: 'Pub/Sub' });
  }

  if (hasKafka || hasVideo || hasChat || hasIot) {
    addN({
      id: 'bus-kafka',
      kind: 'queue',
      label: 'Apache Kafka Bus',
      tech: 'Kafka / Redpanda',
      role: 'Ingestion événements partitionnés',
      x: 1040,
      y: 340,
      capMode: 'AP',
      replicas: 3,
    });
    addN({
      id: 'wk-async',
      kind: 'worker',
      label: hasVideo ? 'Transcode Workers' : 'Spark / Async Workers',
      tech: hasVideo ? 'FFmpeg GPU / K8s' : 'PySpark / BullMQ',
      role: 'Traitement asynchrone & agrégations',
      x: 1290,
      y: 340,
      capMode: 'Stateless',
      replicas: 3,
    });
    addE({ from: 'svc-core', to: 'bus-kafka', protocol: 'Kafka', flowKind: 'async', label: 'Domain Events' });
    addE({ from: 'bus-kafka', to: 'wk-async', protocol: 'Kafka', flowKind: 'async', label: 'Consume' });
  }

  // Tier 5: Databases & Storage
  addN({
    id: 'db-pg',
    kind: hasChat && !hasPay ? 'nosql_db' : 'sql_db',
    label: hasChat && !hasPay ? 'Cassandra / DynamoDB' : 'PostgreSQL Cluster',
    tech: hasChat && !hasPay ? 'Wide-Column AP' : 'PostgreSQL 16 + Read Replicas',
    role: 'Persistance principale durable',
    x: 1290,
    y: 110,
    capMode: hasChat && !hasPay ? 'AP' : 'CP',
    replicas: 3,
  });
  addE({ from: 'svc-core', to: 'db-pg', protocol: 'SQL', flowKind: 'write', label: 'RW / Sharded' });
  if (hasPay) {
    addE({ from: 'svc-pay', to: 'db-pg', protocol: 'SQL', flowKind: 'write', label: 'SERIALIZABLE' });
  }

  if (hasVideo || hasAi) {
    addN({
      id: 'blob-s3',
      kind: 'blob',
      label: 'Object Storage S3',
      tech: 'AWS S3 / Cloudflare R2',
      role: hasVideo ? 'Segments HLS, miniatures, masters' : 'Documents, corpus & checkpoints',
      x: 1290,
      y: 225,
      capMode: 'AP',
      replicas: 3,
    });
    addE({ from: 'edge-dns', to: 'blob-s3', protocol: 'Signed/Range', flowKind: 'media', label: 'Origin Pull' });
  }

  if (hasSearch || hasAi) {
    addN({
      id: 'db-search',
      kind: 'search',
      label: hasAi ? 'Vector DB (pgvector/Qdrant)' : 'OpenSearch Cluster',
      tech: hasAi ? 'HNSW Cosine ANN' : 'Lucene / Elastic',
      role: hasAi ? 'Index d’embeddings RAG' : 'Recherche plein texte rapide',
      x: 1040,
      y: 205,
      capMode: 'AP',
      replicas: 2,
    });
    addE({
      from: hasAi ? 'svc-llm' : 'svc-core',
      to: 'db-search',
      protocol: 'HTTPS',
      flowKind: 'read',
      label: hasAi ? 'Top-K Vectors' : 'Full-Text',
    });
  }

  addN({
    id: 'obs-stack',
    kind: 'monitoring',
    label: 'Observabilité OTel',
    tech: 'Prometheus · Grafana · Loki',
    role: 'SLI/SLO, alertes & tracing distribué',
    x: 1290,
    y: 455,
    capMode: 'AP',
    replicas: 2,
  });
  addE({ from: 'svc-core', to: 'obs-stack', protocol: 'gRPC', flowKind: 'async', label: 'Metrics/Traces' });

  bp.nodes = nodes;
  bp.edges = edges;
  bp.domainTag = hasAi
    ? 'AI / LLM Platform'
    : hasVideo
      ? 'Media Streaming'
      : hasPay
        ? 'FinTech / Commerce'
        : hasChat
          ? 'Real-Time Comms'
          : hasIot
            ? 'IoT / Telemetry'
            : 'Distributed Cloud';
  bp.capacity.dau = hasVideo || hasChat ? 5_000_000 : hasPay ? 1_200_000 : 800_000;
  bp.capacity.mediaWritePct = hasVideo ? 18 : 4;
  bp.endpoints = [
    { id: 'ep-1', method: 'POST', path: '/api/v1/resources', summary: `Créer une ressource principale (${name})`, auth: 'JWT', idempotent: true },
    { id: 'ep-2', method: 'GET', path: '/api/v1/resources/:id', summary: 'Lecture rapide via cache Redis / Read Replica', auth: 'JWT', idempotent: true },
    ...(hasChat ? [{ id: 'ep-3', method: 'WS' as const, path: '/ws/stream', summary: 'Canal temps réel bidirectionnel', auth: 'Token WS' as const, idempotent: false }] : []),
    ...(hasAi ? [{ id: 'ep-4', method: 'POST' as const, path: '/api/v1/ai/infer', summary: 'Inférence IA + RAG streaming SSE', auth: 'API Key' as const, idempotent: false }] : []),
  ];
  return bp;
}

/**
 * MISSION 2 — Prompt (+ optional whiteboard image) -> IT System Design 2D & 3D WebGL Blueprint!
 */
export async function runSparkMission2SystemDesign(params: {
  prompt: string;
  image?: UploadedImageInput | null;
  geminiConfig: GeminiConfig;
  onLog?: TelemetryEmitter;
}): Promise<SparkMission2Result> {
  const { prompt, image, geminiConfig, onLog } = params;
  const cleanPrompt =
    prompt.trim() ||
    (image
      ? `Reconstruis l'architecture System Design visible sur l'image ${image.name} en microservices haute disponibilité.`
      : 'Plateforme SaaS IA distribuée avec API Gateway, Redis, Kafka, PostgreSQL et inférence GPU');

  if (geminiConfig.apiKey.trim().length > 0) {
    try {
      const augmentedPrompt = image
        ? `${cleanPrompt} (Image de référence fournie : ${image.name})`
        : cleanPrompt;
      const res = await generateCustomSystemDesign(augmentedPrompt, geminiConfig, onLog);
      if (res.mode === 'gemini' && res.blueprint.nodes.length >= 2) {
        return {
          blueprint: res.blueprint,
          mode: image ? 'gemini-vision' : 'gemini-text',
          modelUsed: geminiConfig.model,
          summary: `Architecture « ${res.blueprint.name} » générée par Gemini (${res.blueprint.nodes.length} composants, ${res.blueprint.edges.length} flux) — prête en 2D et 3D WebGL !`,
        };
      }
    } catch (err) {
      onLog?.('SYSML', 'warn', `Repli moteur local System Design : ${err instanceof Error ? err.message : 'erreur'}`);
    }
  }

  const blueprint = buildTailoredLocalSystemDesign(cleanPrompt);
  return {
    blueprint,
    mode: 'local-engine',
    modelUsed: 'Architecte analytique SI-SPARK (local)',
    summary: `Topologie sur-mesure « ${blueprint.name} » construite (${blueprint.nodes.length} composants, ${blueprint.edges.length} flux, domaine ${blueprint.domainTag}) — visualisable et éditable en 2D & 3D WebGL !`,
  };
}
