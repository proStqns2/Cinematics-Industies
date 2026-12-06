import type { MechaProject } from '../../types/mecha';
import type { SysMLExtendedBundle } from '../sysmlExtendedTypes';
import { buildTransientProviderHeaders, loadPreferredProvider } from '../../engine/freeLlmGateway';
import {
  SysmlCopilotOutputSchema,
  validateProposedOperation,
  type CopilotChatTurn,
  type CopilotMeta,
  type StructuredProjectBrief,
  type SysmlActivityEvent,
  type SysmlCopilotMode,
  type SysmlCopilotOutput,
  type SysmlVersionSnapshot,
  type SysmlWorkflowStage,
  type TrackedProposedOperation,
} from './sysmlCopilotSchema';

/* ============================================================================
 * SYSML COPILOT CLIENT — Server-Side Protected Integration (`/api/sysml-copilot`)
 * Never accesses or persists GEMINI_API_KEY in VITE_* or plaintext localStorage.
 * Supports request cancellation (AbortController), safe timeouts, history &
 * version snapshots with rollback.
 * ========================================================================== */

const HISTORY_PREFIX = 'si_sysml_copilot_v1:';
const VERSIONS_PREFIX = 'si_sysml_versions_v1:';
const ACTIVITY_PREFIX = 'si_sysml_activity_v1:';
const BRIEF_PREFIX = 'si_sysml_brief_v1:';

const STAGE_NUMBER_MAP: Record<SysmlWorkflowStage, number> = {
  stage1_definition: 1,
  stage2_discovery: 2,
  stage3_requirements: 3,
  stage4_functional: 4,
  stage5_structural: 5,
  stage6_construction: 6,
  stage7_diagrams: 7,
  stage8_verification: 8,
};

const MODE_ACTION_MAP: Record<SysmlCopilotMode, string> = {
  guided: 'discover',
  review: 'review',
  requirements: 'requirements',
  architecture: 'structural',
  diagram: 'recommend_diagram',
  tutor: 'tutor',
  consistency: 'review',
  evolution: 'chat',
  documentation: 'document',
};

export function buildCompactSysmlContext(
  project: MechaProject,
  _extended: SysMLExtendedBundle
): Record<string, unknown> {
  return {
    id: project.id,
    name: project.name,
    description: (project.sourceSummary || project.subtitle || '').slice(0, 1200),
    solidsCount: project.solids.length,
    jointsCount: project.joints.length,
    requirements: project.requirements.slice(0, 60).map((r) => ({
      id: r.id,
      title: r.title,
      text: r.text.slice(0, 260),
      type: r.type,
      criterion: r.criterion,
      status: r.status,
      parentId: r.parentId,
      satisfiedBy: r.satisfiedBy,
      verifiedBy: r.verifiedBy,
    })),
    blocks: project.bddBlocks.slice(0, 60).map((b) => ({
      id: b.id,
      name: b.name,
      stereotype: b.stereotype,
      description: (b.description || '').slice(0, 180),
      values: b.values.slice(0, 10).map((v) => ({ name: v.name, value: v.value, unit: v.unit })),
    })),
    bddRelations: project.bddRelations.slice(0, 100).map((r) => ({
      id: r.id,
      from: r.from,
      to: r.to,
      type: r.type,
      label: r.label,
    })),
    ibdParts: project.ibd.parts.slice(0, 60).map((pt) => ({
      id: pt.id,
      name: pt.name,
      blockId: pt.blockId,
      chain: pt.chain,
      chainRole: pt.chainRole,
    })),
    ibdConnectors: project.ibd.connectors.slice(0, 100).map((c) => ({
      id: c.id,
      fromPartId: c.fromPartId,
      toPartId: c.toPartId,
      nature: c.nature,
      label: c.label,
    })),
  };
}

function normalizeServerCopilotData(rawData: Record<string, unknown>, toolUsedFallback = 'copilot'): SysmlCopilotOutput | null {
  const rawOps = Array.isArray(rawData.proposedOperations)
    ? (rawData.proposedOperations as Array<Record<string, unknown>>)
    : [];

  const mappedOps = rawOps.map((op, i) => {
    const rawKind = String(op.kind || '');
    const payload =
      op.payload && typeof op.payload === 'object' && !Array.isArray(op.payload)
        ? (op.payload as Record<string, unknown>)
        : {};
    const diagCode = String(payload.diagram || payload.code || '').toLowerCase();

    let kind: string = rawKind;
    let supported = op.supported !== false && payload.supported !== false;
    if (rawKind === 'add_block') kind = 'add_bdd_block';
    else if (rawKind === 'update_block') kind = 'update_bdd_block';
    else if (rawKind === 'recommend_diagram') {
      if (diagCode === 'par' || !supported) {
        kind = 'unsupported_extension';
        supported = false;
      } else {
        kind = 'generate_diagram';
      }
    } else if (rawKind === 'sync_extended_diagram') {
      if (diagCode === 'stm') kind = 'add_stm_state';
      else if (diagCode === 'uc') kind = 'add_use_case';
      else if (diagCode === 'seq') kind = 'add_seq_message';
      else if (diagCode === 'par') {
        kind = 'unsupported_extension';
        supported = false;
      } else kind = 'add_function_node';
    }

    const rawConf = String(op.confidence || 'suggestion').toLowerCase();
    const confidence =
      rawConf === 'confirmed' || rawConf === 'high'
        ? 'high'
        : rawConf === 'assumption' || rawConf === 'medium'
          ? 'medium'
          : 'low';

    return {
      opId: String(op.opId || op.id || `op-${i + 1}`),
      tool: String(op.tool || rawData.toolUsed || toolUsedFallback),
      kind,
      title: String(op.title || `Opération ${i + 1}`),
      rationale: String(op.rationale || ''),
      confidence,
      supported,
      requiresApproval: true,
      payload: diagCode && kind === 'generate_diagram' ? { ...payload, diagram: diagCode } : payload,
    };
  });

  // Append explicit future-extension card if server recommended `par` with supported=false
  const recDiags = Array.isArray(rawData.recommendedDiagrams)
    ? (rawData.recommendedDiagrams as Array<Record<string, unknown>>)
    : [];
  for (const rd of recDiags) {
    if (String(rd.code || '').toLowerCase() === 'par') {
      const alreadyListed = mappedOps.some((o) => o.kind === 'unsupported_extension');
      if (!alreadyListed) {
        mappedOps.push({
          opId: 'op-par-future-ext',
          tool: 'generate_supported_diagram',
          kind: 'unsupported_extension',
          title: 'PAR — Diagramme Paramétrique (extension future non implémentée)',
          rationale: String(rd.reason || 'Extension future prévue — non générable dans cette version.'),
          confidence: 'low',
          supported: false,
          requiresApproval: true,
          payload: { diagram: 'par', supported: false },
        });
      }
    }
  }

  const recommendations = Array.isArray(rawData.recommendations)
    ? rawData.recommendations.map(String)
    : [];
  const rawWarnings = Array.isArray(rawData.warnings) ? rawData.warnings.map(String) : [];

  const candidate = {
    summary:
      typeof rawData.reasoning === 'string' && rawData.reasoning.trim()
        ? `${String(rawData.summary || '')}\n\n${rawData.reasoning.trim()}`
        : String(rawData.summary || ''),
    stageRecommendation: rawData.recommendedNextStage
      ? `stage${rawData.recommendedNextStage}`
      : undefined,
    facts: Array.isArray(rawData.facts) ? rawData.facts.map(String) : [],
    assumptions: Array.isArray(rawData.assumptions) ? rawData.assumptions.map(String) : [],
    missingInfo: Array.isArray(rawData.missingInfo) ? rawData.missingInfo.map(String) : [],
    clarifyingQuestions: Array.isArray(rawData.clarifyingQuestions)
      ? rawData.clarifyingQuestions.map(String)
      : [],
    warnings: [...rawWarnings, ...recommendations.slice(0, 4)],
    verificationNotice:
      typeof rawData.verificationNotice === 'string' && rawData.verificationNotice.trim()
        ? rawData.verificationNotice
        : undefined,
    proposedOperations: mappedOps,
  };

  const parsed = SysmlCopilotOutputSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

export interface SendSysmlCopilotParams {
  stage: SysmlWorkflowStage;
  mode: SysmlCopilotMode;
  message: string;
  activeDiagram: string;
  project: MechaProject;
  extended: SysMLExtendedBundle;
  brief?: Partial<StructuredProjectBrief>;
  history: CopilotChatTurn[];
  preferredProvider?: string;
  signal?: AbortSignal;
}

export interface SendSysmlCopilotResponse {
  ok: boolean;
  output?: SysmlCopilotOutput;
  operations?: TrackedProposedOperation[];
  meta?: CopilotMeta;
  error?: string;
  statusCode?: number;
}

function hydrateTrackedOps(
  output: SysmlCopilotOutput,
  project: MechaProject
): TrackedProposedOperation[] {
  return output.proposedOperations.map((op) => {
    const check = validateProposedOperation(op, project);
    return {
      ...op,
      status: 'pending',
      validationIssues: check.issues.length > 0 ? check.issues : undefined,
    };
  });
}

/**
 * Calls server-side `POST /api/sysml-copilot` (with automatic path fallback to `/api/v1/sysml-copilot`).
 * Gracefully degrades on network outage without blocking manual SysML workflows.
 */
export async function sendSysmlCopilotRequest(
  params: SendSysmlCopilotParams
): Promise<SendSysmlCopilotResponse> {
  const stageNum = STAGE_NUMBER_MAP[params.stage] || 1;
  const action =
    params.stage === 'stage4_functional'
      ? 'functional'
      : params.stage === 'stage5_structural'
        ? 'structural'
        : params.stage === 'stage3_requirements'
          ? 'requirements'
          : MODE_ACTION_MAP[params.mode] || 'chat';

  const payload = {
    stage: stageNum,
    action,
    message: params.message.trim(),
    providerPreference: params.preferredProvider || loadPreferredProvider() || 'auto',
    brief: params.brief
      ? {
          systemName: params.project.name,
          domain: params.brief.domain || '',
          objective: params.brief.description || '',
          environment: params.brief.scope || '',
          expectedBehavior: params.brief.goals || '',
          constraints: params.brief.constraints || '',
          functionalExpectations: params.brief.stakeholders || '',
          technicalRequirements: params.brief.targetOutputs || '',
        }
      : undefined,
    history: params.history
      .filter((t) => t.role === 'user' || t.role === 'assistant')
      .slice(-10)
      .map((t) => ({ role: t.role as 'user' | 'assistant', content: t.text.slice(0, 1200) })),
    projectContext: buildCompactSysmlContext(params.project, params.extended),
  };

  // Optional volatile BYOK session headers (server GEMINI_API_KEY takes precedence by default!)
  const transientHeaders = await buildTransientProviderHeaders();

  const endpoints = ['/api/sysml-copilot', '/api/v1/sysml-copilot'];
  let lastError = 'Serveur SysML Copilot injoignable.';
  let lastStatus = 0;

  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...transientHeaders,
        },
        body: JSON.stringify(payload),
        signal: params.signal,
      });
      lastStatus = res.status;

      // If endpoint alias returns 404, try secondary path
      if (res.status === 404 && url === endpoints[0]) continue;

      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        mode?: string;
        provider?: string;
        providerName?: string;
        model?: string;
        keySource?: string;
        latencyMs?: number;
        failovers?: number;
        fallbackReason?: string | null;
        warning?: string;
        supportedDiagrams?: string[];
        futureDiagrams?: string[];
        data?: Record<string, unknown>;
        output?: Record<string, unknown>;
        error?: string;
      } | null;

      if (res.status === 429) {
        return {
          ok: false,
          statusCode: 429,
          error:
            body?.error ||
            'Limite de requêtes atteinte (HTTP 429). Patientez quelques secondes — l’édition SysML manuelle reste 100 % active.',
        };
      }

      if (!res.ok || !body?.ok) {
        return {
          ok: false,
          statusCode: res.status,
          error: body?.error || `Erreur serveur Copilot (HTTP ${res.status}).`,
        };
      }

      const rawOutput = body.data || body.output;
      const normalized = rawOutput ? normalizeServerCopilotData(rawOutput) : null;
      if (!normalized) {
        return {
          ok: false,
          statusCode: 502,
          error:
            'La réponse du serveur Copilot ne respecte pas le schéma Zod SysML attendu. Aucune modification appliquée.',
        };
      }

      if (body.warning && !normalized.warnings.includes(body.warning)) {
        normalized.warnings = [body.warning, ...normalized.warnings];
      }

      const meta: CopilotMeta = {
        engine: body.mode === 'live-ai' ? 'gemini-live' : 'deterministic-fallback',
        provider: body.provider || 'local',
        providerName: body.providerName || body.provider || 'Local MBSE',
        model: body.model || 'deterministic',
        keySource: body.keySource,
        latencyMs: body.latencyMs,
        failovers: body.failovers,
        fallbackReason: body.fallbackReason,
        supportedDiagrams: body.supportedDiagrams,
        futureDiagrams: body.futureDiagrams,
      };

      return {
        ok: true,
        statusCode: res.status,
        output: normalized,
        operations: hydrateTrackedOps(normalized, params.project),
        meta,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { ok: false, error: 'Requête Copilot annulée par l’utilisateur.' };
      }
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  return {
    ok: false,
    statusCode: lastStatus,
    error: `Passerelle /api/sysml-copilot indisponible (${lastError}). Tous les éditeurs SysML manuels restent pleinement fonctionnels.`,
  };
}

/* ---------- Persistence Helpers (non-secret model/conversation data only) ---------- */

export function loadCopilotHistory(projectId: string): CopilotChatTurn[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${HISTORY_PREFIX}${projectId}`);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? (arr as CopilotChatTurn[]).slice(-40) : [];
  } catch {
    return [];
  }
}

export function saveCopilotHistory(projectId: string, turns: CopilotChatTurn[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${HISTORY_PREFIX}${projectId}`, JSON.stringify(turns.slice(-40)));
  } catch {
    // quota fallback
  }
}

export function loadSysmlVersions(projectId: string): SysmlVersionSnapshot[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${VERSIONS_PREFIX}${projectId}`);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? (arr as SysmlVersionSnapshot[]).slice(-20) : [];
  } catch {
    return [];
  }
}

export function saveSysmlVersions(projectId: string, versions: SysmlVersionSnapshot[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${VERSIONS_PREFIX}${projectId}`,
      JSON.stringify(versions.slice(-20))
    );
  } catch {
    // ignore
  }
}

export function createSysmlSnapshot(
  project: MechaProject,
  extended: SysMLExtendedBundle,
  label: string,
  source: SysmlVersionSnapshot['source']
): SysmlVersionSnapshot {
  return {
    id: `ver-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    label,
    source,
    requirements: structuredClone(project.requirements),
    bddBlocks: structuredClone(project.bddBlocks),
    bddRelations: structuredClone(project.bddRelations),
    ibd: structuredClone(project.ibd),
    extended: structuredClone(extended),
  };
}

export function loadSysmlActivity(projectId: string): SysmlActivityEvent[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${ACTIVITY_PREFIX}${projectId}`);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? (arr as SysmlActivityEvent[]).slice(-60) : [];
  } catch {
    return [];
  }
}

export function saveSysmlActivity(projectId: string, events: SysmlActivityEvent[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${ACTIVITY_PREFIX}${projectId}`,
      JSON.stringify(events.slice(-60))
    );
  } catch {
    // ignore
  }
}

export function loadProjectBrief(project: MechaProject): StructuredProjectBrief {
  const defaults: StructuredProjectBrief = {
    description: project.sourceSummary || project.subtitle || '',
    domain: project.domain || 'Système mécatronique / industriel',
    scope: '',
    stakeholders: 'Opérateur, Maintenance, Qualité/Sécurité',
    constraints: '',
    goals: '',
    targetOutputs: 'REQ, BDD, IBD, STM, SEQ, UC, ACT',
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(`${BRIEF_PREFIX}${project.id}`);
    if (!raw) return defaults;
    return { ...defaults, ...(JSON.parse(raw) as Partial<StructuredProjectBrief>) };
  } catch {
    return defaults;
  }
}

export function saveProjectBrief(projectId: string, brief: StructuredProjectBrief): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${BRIEF_PREFIX}${projectId}`, JSON.stringify(brief));
  } catch {
    // ignore
  }
}

export function buildEngineeringDocMarkdown(
  project: MechaProject,
  extended: SysMLExtendedBundle,
  brief: StructuredProjectBrief
): string {
  const lines: string[] = [
    `# Dossier d'Ingénierie Système — ${project.name}`,
    '',
    `> Généré depuis **SYSML STUDIO — INTELLIGENT SYSTEMS ENGINEERING** (${new Date().toISOString().slice(0, 10)})`,
    `> *Note : ce document reflète l'état approuvé du modèle SysML. Les analyses IA éventuelles sont heuristiques et ne constituent pas une preuve formelle.*`,
    '',
    '## 1. Définition du Projet',
    `- **Domaine** : ${brief.domain || 'Non précisé'}`,
    `- **Périmètre / Frontières** : ${brief.scope || 'Non précisé'}`,
    `- **Parties prenantes** : ${brief.stakeholders || 'Non précisé'}`,
    `- **Contraintes** : ${brief.constraints || 'Non précisé'}`,
    `- **Objectifs sécurité / performance** : ${brief.goals || 'Non précisé'}`,
    '',
    brief.description || project.sourceSummary || project.subtitle || '_Description non renseignée._',
    '',
    `## 2. Exigences Système (REQ — ${project.requirements.length})`,
    '| ID | Type | Titre | Critère de vérification | Statut | Blocs |',
    '|---|---|---|---|---|---|',
    ...project.requirements.map(
      (r) =>
        `| ${r.id} | ${r.type} | ${r.title.replace(/\|/g, '/')} | ${r.criterion.replace(/\|/g, '/')} | ${r.status} | ${r.satisfiedBy.join(', ') || '—'} |`
    ),
    '',
    `## 3. Architecture Structurelle (BDD — ${project.bddBlocks.length} blocs, ${project.bddRelations.length} relations)`,
    ...project.bddBlocks.map(
      (b) =>
        `- **${b.id} — ${b.name}** \`<<${b.stereotype}>>\` : ${b.description || 'Aucune description'}`
    ),
    '',
    `## 4. Interfaces & Flux Internes (IBD — ${project.ibd.parts.length} parties, ${project.ibd.connectors.length} connecteurs)`,
    ...project.ibd.connectors.map(
      (c) => `- \`${c.id}\` : ${c.fromPartId} → ${c.toPartId} (**${c.nature}**) — ${c.label}`
    ),
    '',
    '## 5. Vues Comportementales & Fonctionnelles',
    `- **STM (États)** : ${extended.stm.nodes.length} nœuds, ${extended.stm.transitions.length} transitions`,
    `- **SEQ (Séquence)** : ${extended.seq.lifelines.length} lignes de vie, ${extended.seq.messages.length} messages`,
    `- **UC (Cas d'utilisation)** : ${extended.uc.nodes.length} éléments, ${extended.uc.relations.length} relations`,
    `- **ACT (Activité)** : ${extended.act.nodes.length} actions/nœuds, ${extended.act.flows.length} flux`,
    `- **PAR (Paramétrique)** : *Extension future — non implémentée dans cette version.*`,
  ];
  return lines.join('\n');
}
