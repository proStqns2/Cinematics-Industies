import { z } from 'zod';
import type {
  BddRelationType,
  BlockStereotype,
  ChainRole,
  FlowNature,
  MechaProject,
  ReqStatus,
  ReqType,
  SysMLBddBlock,
  SysMLBddRelation,
  SysMLIbdConnector,
  SysMLIbdPart,
  SysMLRequirement,
} from '../../types/mecha';
import type { SysMLExtendedBundle } from '../sysmlExtendedTypes';

/* ============================================================================
 * SYSML COPILOT — POWERED BY GEMINI
 * Strict Zod v4 contract + safe, user-approved, non-destructive model applier.
 * Gemini NEVER mutates React state or executes code directly.
 * ========================================================================== */

export type SysmlWorkflowStage =
  | 'stage1_definition'
  | 'stage2_discovery'
  | 'stage3_requirements'
  | 'stage4_functional'
  | 'stage5_structural'
  | 'stage6_construction'
  | 'stage7_diagrams'
  | 'stage8_verification';

export type SysmlCopilotMode =
  | 'guided'
  | 'review'
  | 'requirements'
  | 'architecture'
  | 'diagram'
  | 'tutor'
  | 'consistency'
  | 'evolution'
  | 'documentation';

export type SupportedSysmlDiagramId = 'req' | 'bdd' | 'ibd' | 'stm' | 'seq' | 'uc' | 'act';

export const SUPPORTED_SYSML_DIAGRAMS: SupportedSysmlDiagramId[] = [
  'req',
  'bdd',
  'ibd',
  'stm',
  'seq',
  'uc',
  'act',
];

export interface WorkflowStageMeta {
  id: SysmlWorkflowStage;
  step: number;
  shortLabel: string;
  title: string;
  description: string;
  defaultPrompt: string;
  targetDiagrams: SupportedSysmlDiagramId[];
  defaultMode: SysmlCopilotMode;
}

export const SYSML_WORKFLOW_STAGES: WorkflowStageMeta[] = [
  {
    id: 'stage1_definition',
    step: 1,
    shortLabel: '01 Définition',
    title: 'Définition du Projet',
    description:
      'Décrivez librement votre système en langage naturel (ou renseignez les champs structurés optionnels : domaine, périmètre, parties prenantes, contraintes).',
    defaultPrompt:
      'Analyse la description de mon projet et propose une fiche de cadrage système claire (objectif, frontières, entrées/sorties principales, acteurs externes) sans inventer de valeurs non spécifiées.',
    targetDiagrams: ['uc'],
    defaultMode: 'guided',
  },
  {
    id: 'stage2_discovery',
    step: 2,
    shortLabel: '02 Découverte',
    title: 'Découverte & Hypothèses',
    description:
      'Sépare strictement les faits explicites fournis, les hypothèses d’ingénierie raisonnables, les informations manquantes et les questions de clarification.',
    defaultPrompt:
      'Distingue les faits confirmés de mon cahier des charges, les hypothèses raisonnables à valider, les informations manquantes critiques et pose-moi des questions ciblées.',
    targetDiagrams: ['uc', 'req'],
    defaultMode: 'guided',
  },
  {
    id: 'stage3_requirements',
    step: 3,
    shortLabel: '03 Exigences',
    title: 'Ingénierie des Exigences (REQ)',
    description:
      'Génère des exigences fonctionnelles, performance, contraintes et sécurité avec IDs uniques, critères de vérification mesurables et liens de dérivation.',
    defaultPrompt:
      'Propose un ensemble structuré d’exigences SysML (Fonctionnelle, Performance, Contrainte, Sécurité) avec IDs, critères de vérification, et signale toute ambiguïté ou contradiction.',
    targetDiagrams: ['req'],
    defaultMode: 'requirements',
  },
  {
    id: 'stage4_functional',
    step: 4,
    shortLabel: '04 Fonctionnel',
    title: 'Analyse Fonctionnelle (ACT / UC / SEQ)',
    description:
      'Décompose les fonctions principales et sous-fonctions, cas d’utilisation, scénarios nominaux et flux Matière / Énergie / Information (MEI).',
    defaultPrompt:
      'Propose une décomposition fonctionnelle complète (actions ACT, cas d’utilisation UC, et flux Matière/Énergie/Information) en expliquant le raisonnement ingénierie.',
    targetDiagrams: ['act', 'uc', 'seq'],
    defaultMode: 'guided',
  },
  {
    id: 'stage5_structural',
    step: 5,
    shortLabel: '05 Structurel',
    title: 'Architecture Structurelle (BDD / IBD)',
    description:
      'Définit les blocs, sous-systèmes, composants, stéréotypes, ports d’interface, connecteurs de flux et relations SysML (composition, agrégation, association).',
    defaultPrompt:
      'Propose une architecture structurelle SysML (blocs BDD, relations, parties IBD et connecteurs de flux MEI) traçable vers les exigences existantes.',
    targetDiagrams: ['bdd', 'ibd'],
    defaultMode: 'architecture',
  },
  {
    id: 'stage6_construction',
    step: 6,
    shortLabel: '06 Construction',
    title: 'Construction & Approbation du Modèle',
    description:
      'Revue humaine obligatoire : éditez, approuvez ou rejetez chaque opération proposée par Gemini, comparez les versions et revenez en arrière (rollback).',
    defaultPrompt:
      'Résume l’état actuel du modèle approuvé, vérifie la couverture exigences ↔ blocs et propose uniquement les ajouts/ajustements manquants à valider.',
    targetDiagrams: ['req', 'bdd', 'ibd'],
    defaultMode: 'evolution',
  },
  {
    id: 'stage7_diagrams',
    step: 7,
    shortLabel: '07 Diagrammes',
    title: 'Génération des Diagrammes Supportés',
    description:
      'Ouvre et synchronise les 7 moteurs SysML réels existants (REQ, BDD, IBD, STM, SEQ, UC, ACT). Le diagramme paramétrique (PAR) est marqué comme extension future.',
    defaultPrompt:
      'Identifie quels diagrammes SysML supportés (REQ, BDD, IBD, STM, SEQ, UC, ACT) sont prêts à être générés ou enrichis, et prépare des opérations ciblées.',
    targetDiagrams: ['req', 'bdd', 'ibd', 'stm', 'seq', 'uc', 'act'],
    defaultMode: 'diagram',
  },
  {
    id: 'stage8_verification',
    step: 8,
    shortLabel: '08 Vérification',
    title: 'Vérification & Amélioration',
    description:
      'Analyse de cohérence heuristique (exigences non satisfaites, blocs orphelins, ambiguïtés, interfaces manquantes). Ne remplace pas une preuve formelle.',
    defaultPrompt:
      'Effectue une revue de cohérence et de qualité complète du modèle SysML (exigences ambiguës, nœuds non connectés, interfaces incomplètes, traçabilité) et propose des améliorations.',
    targetDiagrams: ['req', 'bdd', 'ibd', 'stm'],
    defaultMode: 'consistency',
  },
];

export const CONVERSATION_STARTERS: Array<{ label: string; prompt: string; stage: SysmlWorkflowStage; mode: SysmlCopilotMode }> = [
  {
    label: 'Aide-moi à définir mon projet système',
    prompt: 'Help me define my system project. Pose-moi les bonnes questions pour structurer l’objectif, les acteurs, le périmètre et les contraintes en français.',
    stage: 'stage1_definition',
    mode: 'guided',
  },
  {
    label: 'Extraire les exigences de ma description',
    prompt: 'Extract requirements from my description avec IDs REQ-*, types (Fonctionnelle, Performance, Contrainte, Sécurité) et critères de vérification mesurables.',
    stage: 'stage3_requirements',
    mode: 'requirements',
  },
  {
    label: 'Proposer une architecture fonctionnelle',
    prompt: 'Propose a functional architecture (actions ACT, cas d’utilisation UC, séquence nominale SEQ et flux Matière/Énergie/Information).',
    stage: 'stage4_functional',
    mode: 'guided',
  },
  {
    label: 'Proposer une architecture de blocs SysML',
    prompt: 'Propose a SysML block architecture (blocs BDD, relations de composition/association, parties et flux IBD) traçable vers les exigences.',
    stage: 'stage5_structural',
    mode: 'architecture',
  },
  {
    label: 'Vérifier les incohérences du modèle',
    prompt: 'Check this model for inconsistencies : exigences orphelines ou ambiguës, blocs isolés, flux IBD incomplets, et propositions de correction.',
    stage: 'stage8_verification',
    mode: 'consistency',
  },
  {
    label: 'Expliquer mon diagramme actuel',
    prompt: 'Explain my current diagram en mode tuteur MBSE/SysML : structure, liens clés, points forts et prochains raffinements recommandés.',
    stage: 'stage6_construction',
    mode: 'tutor',
  },
  {
    label: 'Améliorer les exigences de sécurité / fiabilité',
    prompt: 'Improve my safety/reliability requirements en identifiant les modes de défaillance critiques et des critères de test vérifiables.',
    stage: 'stage3_requirements',
    mode: 'requirements',
  },
];

export interface StructuredProjectBrief {
  description: string;
  domain: string;
  scope: string;
  stakeholders: string;
  constraints: string;
  goals: string;
  targetOutputs: string;
}

export const ProposedOperationSchema = z.object({
  opId: z.string().min(1),
  tool: z.string().min(1),
  kind: z.enum([
    'add_requirement',
    'update_requirement',
    'add_bdd_block',
    'update_bdd_block',
    'add_bdd_relation',
    'add_ibd_part',
    'add_ibd_connector',
    'add_function_node',
    'add_stm_state',
    'add_use_case',
    'add_seq_message',
    'generate_diagram',
    'validation_finding',
    'unsupported_extension',
  ]),
  title: z.string().min(1),
  rationale: z.string().default(''),
  confidence: z.enum(['high', 'medium', 'low']).default('medium'),
  supported: z.boolean().default(true),
  requiresApproval: z.boolean().default(true),
  payload: z.record(z.string(), z.unknown()).default({}),
});

export type ProposedOperation = z.infer<typeof ProposedOperationSchema>;

export type OperationApprovalStatus = 'pending' | 'approved' | 'rejected' | 'applied' | 'failed';

export interface TrackedProposedOperation extends ProposedOperation {
  status: OperationApprovalStatus;
  validationIssues?: string[];
  appliedMessage?: string;
}

export const SysmlCopilotOutputSchema = z.object({
  summary: z.string().min(1),
  stageRecommendation: z.string().optional(),
  facts: z.array(z.string()).default([]),
  assumptions: z.array(z.string()).default([]),
  missingInfo: z.array(z.string()).default([]),
  clarifyingQuestions: z.array(z.string()).default([]),
  warnings: z.array(z.string()).default([]),
  verificationNotice: z
    .string()
    .default(
      'Revue assistée par IA (heuristique et règles déterministes) — ne constitue pas une vérification formelle ni une certification.'
    ),
  proposedOperations: z.array(ProposedOperationSchema).default([]),
  documentationMarkdown: z.string().optional(),
});

export type SysmlCopilotOutput = z.infer<typeof SysmlCopilotOutputSchema>;

export interface CopilotMeta {
  engine: 'gemini-live' | 'deterministic-fallback' | string;
  provider: string;
  providerName?: string;
  model: string;
  keySource?: string;
  latencyMs?: number;
  failovers?: number;
  fallbackReason?: string | null;
  supportedDiagrams?: string[];
  futureDiagrams?: string[];
}

export interface CopilotChatTurn {
  id: string;
  timestamp: string;
  role: 'user' | 'assistant' | 'error';
  stage: SysmlWorkflowStage;
  mode: SysmlCopilotMode;
  text: string;
  output?: SysmlCopilotOutput;
  operations?: TrackedProposedOperation[];
  meta?: CopilotMeta;
}

export interface SysmlVersionSnapshot {
  id: string;
  timestamp: string;
  label: string;
  source: 'manual' | 'copilot-apply' | 'rollback';
  requirements: SysMLRequirement[];
  bddBlocks: SysMLBddBlock[];
  bddRelations: SysMLBddRelation[];
  ibd: MechaProject['ibd'];
  extended: SysMLExtendedBundle;
}

export interface SysmlActivityEvent {
  id: string;
  timestamp: string;
  kind: 'copilot' | 'approve' | 'reject' | 'apply' | 'rollback' | 'export' | 'error';
  message: string;
}

/* ---------- Safe Normalization Helpers ---------- */

const REQ_TYPES: ReqType[] = ['Fonctionnelle', 'Performance', 'Contrainte', 'Sécurité'];
const REQ_STATUSES: ReqStatus[] = ['Vérifié', 'Partiel', 'À vérifier', 'Non conforme'];
const STEREOTYPES: BlockStereotype[] = [
  'system',
  'subsystem',
  'actuator',
  'sensor',
  'mechanical',
  'controller',
  'power',
];
const REL_TYPES: BddRelationType[] = ['composition', 'aggregation', 'generalization', 'association'];
const FLOW_NATURES: FlowNature[] = ['energy', 'matter', 'information'];
const CHAIN_ROLES: ChainRole[] = [
  'alimenter',
  'distribuer',
  'convertir',
  'transmettre',
  'agir',
  'acquerir',
  'traiter',
  'communiquer',
];

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' && v.trim() ? v.trim() : fallback;
}

function asReqType(v: unknown): ReqType {
  const s = str(v);
  if (REQ_TYPES.includes(s as ReqType)) return s as ReqType;
  const low = s.toLowerCase();
  if (low.includes('perf')) return 'Performance';
  if (low.includes('sec') || low.includes('séc') || low.includes('safe')) return 'Sécurité';
  if (low.includes('const') || low.includes('contr')) return 'Contrainte';
  return 'Fonctionnelle';
}

function asReqStatus(v: unknown): ReqStatus {
  const s = str(v);
  return REQ_STATUSES.includes(s as ReqStatus) ? (s as ReqStatus) : 'À vérifier';
}

function asStereotype(v: unknown): BlockStereotype {
  const s = str(v).toLowerCase();
  return STEREOTYPES.includes(s as BlockStereotype) ? (s as BlockStereotype) : 'subsystem';
}

function asRelType(v: unknown): BddRelationType {
  const s = str(v).toLowerCase();
  return REL_TYPES.includes(s as BddRelationType) ? (s as BddRelationType) : 'composition';
}

function asFlowNature(v: unknown): FlowNature {
  const s = str(v).toLowerCase();
  if (FLOW_NATURES.includes(s as FlowNature)) return s as FlowNature;
  if (s.includes('mat') || s.includes('fluide') || s.includes('pièce')) return 'matter';
  if (s.includes('info') || s.includes('data') || s.includes('sig')) return 'information';
  return 'energy';
}

function asChainRole(v: unknown): ChainRole {
  const s = str(v).toLowerCase();
  return CHAIN_ROLES.includes(s as ChainRole) ? (s as ChainRole) : 'traiter';
}

function uniqueId(base: string, existing: Set<string>): string {
  const clean = base.replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 40) || 'ITEM';
  if (!existing.has(clean)) return clean;
  let i = 2;
  while (existing.has(`${clean}-${i}`)) i += 1;
  return `${clean}-${i}`;
}

/**
 * Validates a proposed operation BEFORE user application.
 * Never throws; returns actionable issues list.
 */
export function validateProposedOperation(
  op: ProposedOperation,
  project: MechaProject
): { valid: boolean; issues: string[] } {
  const issues: string[] = [];
  const p = op.payload ?? {};

  if (!op.supported || op.kind === 'unsupported_extension') {
    issues.push('Extension future non implémentée dans cette version (application bloquée).');
    return { valid: false, issues };
  }
  if (op.kind === 'validation_finding') {
    issues.push('Constat informatif (aucune mutation directe du modèle).');
    return { valid: false, issues };
  }

  switch (op.kind) {
    case 'add_requirement': {
      if (!str(p.title) && !str(p.text)) issues.push('Titre ou texte d’exigence requis.');
      const id = str(p.id);
      if (id && project.requirements.some((r) => r.id === id)) {
        issues.push(`L’ID ${id} existe déjà (sera auto-suffixé si approuvé).`);
      }
      break;
    }
    case 'update_requirement': {
      const id = str(p.id);
      if (!id || !project.requirements.some((r) => r.id === id)) {
        issues.push(`Exigence cible introuvable : "${id || '(vide)'}".`);
      }
      break;
    }
    case 'add_bdd_block': {
      if (!str(p.name)) issues.push('Nom du bloc BDD requis.');
      break;
    }
    case 'update_bdd_block': {
      const id = str(p.id);
      if (!id || !project.bddBlocks.some((b) => b.id === id)) {
        issues.push(`Bloc BDD cible introuvable : "${id || '(vide)'}".`);
      }
      break;
    }
    case 'add_bdd_relation': {
      const from = str(p.from);
      const to = str(p.to);
      if (!from || !to) issues.push('Champs "from" et "to" requis.');
      if (from && !project.bddBlocks.some((b) => b.id === from)) {
        issues.push(`Bloc source "${from}" absent du modèle actuel.`);
      }
      if (to && !project.bddBlocks.some((b) => b.id === to)) {
        issues.push(`Bloc cible "${to}" absent du modèle actuel.`);
      }
      break;
    }
    case 'add_ibd_part': {
      if (!str(p.name) && !str(p.typeName)) issues.push('Nom de partie IBD requis.');
      break;
    }
    case 'add_ibd_connector': {
      const fromPartId = str(p.fromPartId);
      const toPartId = str(p.toPartId);
      if (!fromPartId || !toPartId) issues.push('fromPartId et toPartId requis.');
      if (fromPartId && !project.ibd.parts.some((pt) => pt.id === fromPartId)) {
        issues.push(`Partie IBD source "${fromPartId}" introuvable.`);
      }
      if (toPartId && !project.ibd.parts.some((pt) => pt.id === toPartId)) {
        issues.push(`Partie IBD cible "${toPartId}" introuvable.`);
      }
      break;
    }
    case 'generate_diagram': {
      const d = str(p.diagram).toLowerCase();
      if (!SUPPORTED_SYSML_DIAGRAMS.includes(d as SupportedSysmlDiagramId)) {
        issues.push(
          `Diagramme "${d || 'inconnu'}" non supporté (supportés : ${SUPPORTED_SYSML_DIAGRAMS.join(', ')}).`
        );
      }
      break;
    }
    default:
      break;
  }

  const hardBlock =
    issues.length > 0 &&
    !(op.kind === 'add_requirement' && issues.every((m) => m.includes('auto-suffixé')));
  return { valid: !hardBlock, issues };
}

export interface ApplyOperationOutcome {
  ok: boolean;
  message: string;
  nextProject: MechaProject;
  nextExtended: SysMLExtendedBundle;
  extendedChanged: boolean;
  openDiagram?: SupportedSysmlDiagramId;
}

/**
 * Pure, immutable applier executing ONE explicitly user-approved, validated operation.
 */
export function applyApprovedSysmlOperation(
  op: ProposedOperation,
  project: MechaProject,
  extended: SysMLExtendedBundle
): ApplyOperationOutcome {
  const check = validateProposedOperation(op, project);
  if (!check.valid) {
    return {
      ok: false,
      message: check.issues.join(' '),
      nextProject: project,
      nextExtended: extended,
      extendedChanged: false,
    };
  }

  const p = op.payload ?? {};

  switch (op.kind) {
    case 'add_requirement': {
      const existing = new Set(project.requirements.map((r) => r.id));
      const id = uniqueId(str(p.id, `REQ-${project.requirements.length + 1}.0`), existing);
      const idx = project.requirements.length;
      const newReq: SysMLRequirement = {
        id,
        title: str(p.title, op.title),
        text: str(p.text, op.rationale || 'Exigence ajoutée via SysML Copilot.'),
        type: asReqType(p.type),
        criterion: str(p.criterion, 'Critère quantitatif à confirmer'),
        targetValue: typeof p.targetValue === 'number' ? p.targetValue : undefined,
        unit: str(p.unit) || undefined,
        status: asReqStatus(p.status),
        parentId:
          str(p.parentId) && existing.has(str(p.parentId)) ? str(p.parentId) : undefined,
        satisfiedBy: Array.isArray(p.satisfiedBy)
          ? p.satisfiedBy
              .map((x) => String(x))
              .filter((bid) => project.bddBlocks.some((b) => b.id === bid))
          : [],
        verifiedBy: str(p.verifiedBy, 'Revue / essai d’intégration'),
        pos: { x: 80 + (idx % 3) * 310, y: 80 + Math.floor(idx / 3) * 190 },
      };
      return {
        ok: true,
        message: `Exigence ${id} ajoutée.`,
        nextProject: { ...project, requirements: [...project.requirements, newReq] },
        nextExtended: extended,
        extendedChanged: false,
      };
    }

    case 'update_requirement': {
      const id = str(p.id);
      const nextReqs = project.requirements.map((r) => {
        if (r.id !== id) return r;
        return {
          ...r,
          title: str(p.title, r.title),
          text: str(p.text, r.text),
          type: p.type ? asReqType(p.type) : r.type,
          criterion: str(p.criterion, r.criterion),
          status: p.status ? asReqStatus(p.status) : r.status,
          verifiedBy: str(p.verifiedBy, r.verifiedBy),
          satisfiedBy: Array.isArray(p.satisfiedBy)
            ? p.satisfiedBy.map(String)
            : r.satisfiedBy,
        };
      });
      return {
        ok: true,
        message: `Exigence ${id} mise à jour.`,
        nextProject: { ...project, requirements: nextReqs },
        nextExtended: extended,
        extendedChanged: false,
      };
    }

    case 'add_bdd_block': {
      const existing = new Set(project.bddBlocks.map((b) => b.id));
      const id = uniqueId(str(p.id, `BLK-${project.bddBlocks.length + 1}`), existing);
      const idx = project.bddBlocks.length;
      const newBlock: SysMLBddBlock = {
        id,
        name: str(p.name, op.title),
        stereotype: asStereotype(p.stereotype),
        solidIds: [],
        values: Array.isArray(p.values)
          ? p.values
              .filter((v): v is Record<string, unknown> => Boolean(v && typeof v === 'object'))
              .slice(0, 10)
              .map((v) => ({
                name: str(v.name, 'param'),
                value:
                  typeof v.value === 'number' || typeof v.value === 'string'
                    ? v.value
                    : 'TBD',
                unit: str(v.unit, '-'),
                editable: true,
              }))
          : [],
        operations: Array.isArray(p.operations) ? p.operations.map(String).slice(0, 12) : [],
        parts: Array.isArray(p.parts) ? p.parts.map(String).slice(0, 12) : [],
        description: str(p.description, op.rationale),
        pos: { x: 90 + (idx % 3) * 290, y: 90 + Math.floor(idx / 3) * 210 },
      };
      return {
        ok: true,
        message: `Bloc BDD ${id} (« ${newBlock.name} ») ajouté.`,
        nextProject: { ...project, bddBlocks: [...project.bddBlocks, newBlock] },
        nextExtended: extended,
        extendedChanged: false,
      };
    }

    case 'update_bdd_block': {
      const id = str(p.id);
      const nextBlocks = project.bddBlocks.map((b) => {
        if (b.id !== id) return b;
        return {
          ...b,
          name: str(p.name, b.name),
          stereotype: p.stereotype ? asStereotype(p.stereotype) : b.stereotype,
          description: str(p.description, b.description || ''),
          operations: Array.isArray(p.operations) ? p.operations.map(String) : b.operations,
        };
      });
      return {
        ok: true,
        message: `Bloc BDD ${id} mis à jour.`,
        nextProject: { ...project, bddBlocks: nextBlocks },
        nextExtended: extended,
        extendedChanged: false,
      };
    }

    case 'add_bdd_relation': {
      const existing = new Set(project.bddRelations.map((r) => r.id));
      const id = uniqueId(str(p.id, `REL-${project.bddRelations.length + 1}`), existing);
      const newRel: SysMLBddRelation = {
        id,
        from: str(p.from),
        to: str(p.to),
        type: asRelType(p.type),
        multiplicity: str(p.multiplicity, '1'),
        label: str(p.label) || undefined,
      };
      return {
        ok: true,
        message: `Relation BDD ${newRel.from} → ${newRel.to} (${newRel.type}) ajoutée.`,
        nextProject: { ...project, bddRelations: [...project.bddRelations, newRel] },
        nextExtended: extended,
        extendedChanged: false,
      };
    }

    case 'add_ibd_part': {
      const existing = new Set(project.ibd.parts.map((pt) => pt.id));
      const id = uniqueId(str(p.id, `PRT-${project.ibd.parts.length + 1}`), existing);
      const idx = project.ibd.parts.length;
      const chainRaw = str(p.chain, 'information').toLowerCase();
      const chain: 'energie' | 'information' | 'externe' =
        chainRaw.includes('energ') || chainRaw.includes('énerg')
          ? 'energie'
          : chainRaw.includes('ext')
            ? 'externe'
            : 'information';
      const defaultNature: FlowNature = chain === 'energie' ? 'energy' : 'information';
      const newPart: SysMLIbdPart = {
        id,
        name: str(p.name, `part_${idx + 1}`),
        typeName: str(p.typeName, str(p.name, 'SousSysteme')),
        blockId:
          str(p.blockId) && project.bddBlocks.some((b) => b.id === str(p.blockId))
            ? str(p.blockId)
            : project.bddBlocks[0]?.id || 'BLK-SYS',
        solidIds: [],
        chain,
        chainRole: asChainRole(p.chainRole),
        x: 90 + (idx % 3) * 230,
        y: chain === 'information' ? 90 : 280,
        width: 175,
        height: 92,
        ports: [
          {
            id: `${id}-in`,
            name: 'in',
            kind: 'FlowPort',
            side: 'left',
            offsetPct: 50,
            direction: 'in',
            nature: defaultNature,
          },
          {
            id: `${id}-out`,
            name: 'out',
            kind: 'FlowPort',
            side: 'right',
            offsetPct: 50,
            direction: 'out',
            nature: defaultNature,
          },
        ],
      };
      return {
        ok: true,
        message: `Partie IBD ${id} (${newPart.name}) ajoutée avec ports in/out.`,
        nextProject: {
          ...project,
          ibd: { ...project.ibd, parts: [...project.ibd.parts, newPart] },
        },
        nextExtended: extended,
        extendedChanged: false,
      };
    }

    case 'add_ibd_connector': {
      const fromPart = project.ibd.parts.find((pt) => pt.id === str(p.fromPartId));
      const toPart = project.ibd.parts.find((pt) => pt.id === str(p.toPartId));
      if (!fromPart || !toPart) {
        return {
          ok: false,
          message: 'Parties IBD source ou cible introuvables.',
          nextProject: project,
          nextExtended: extended,
          extendedChanged: false,
        };
      }
      const fromPort =
        fromPart.ports.find((pt) => pt.id === str(p.fromPortId)) ||
        fromPart.ports.find((pt) => pt.direction !== 'in') ||
        fromPart.ports[0];
      const toPort =
        toPart.ports.find((pt) => pt.id === str(p.toPortId)) ||
        toPart.ports.find((pt) => pt.direction !== 'out') ||
        toPart.ports[0];
      const existing = new Set(project.ibd.connectors.map((c) => c.id));
      const id = uniqueId(str(p.id, `CON-${project.ibd.connectors.length + 1}`), existing);
      const nature = asFlowNature(p.nature);
      const newConn: SysMLIbdConnector = {
        id,
        fromPartId: fromPart.id,
        fromPortId: fromPort?.id || `${fromPart.id}-out`,
        toPartId: toPart.id,
        toPortId: toPort?.id || `${toPart.id}-in`,
        nature,
        label: str(p.label, 'Flux MEI'),
        subType: str(
          p.subType,
          nature === 'energy'
            ? 'Énergie / Puissance'
            : nature === 'matter'
              ? 'Flux matière'
              : 'Signal / Donnée'
        ),
      };
      return {
        ok: true,
        message: `Connecteur IBD ${id} (${fromPart.name} → ${toPart.name}) ajouté.`,
        nextProject: {
          ...project,
          ibd: { ...project.ibd, connectors: [...project.ibd.connectors, newConn] },
        },
        nextExtended: extended,
        extendedChanged: false,
      };
    }

    case 'add_function_node': {
      const existing = new Set(extended.act.nodes.map((n) => n.id));
      const id = uniqueId(str(p.id, `act-${extended.act.nodes.length + 1}`), existing);
      const idx = extended.act.nodes.length;
      const newNode = {
        id,
        kind: 'action' as const,
        label: str(p.label, op.title),
        swimlane: str(p.swimlane, 'Système'),
        durationHint: str(p.durationHint) || undefined,
        x: 110 + (idx % 4) * 190,
        y: 120 + Math.floor(idx / 4) * 120,
      };
      const prevNode = extended.act.nodes[extended.act.nodes.length - 1];
      const nextFlows = prevNode
        ? [
            ...extended.act.flows,
            {
              id: `af-${id}`,
              source: prevNode.id,
              target: id,
              guard: str(p.flowGuard, ''),
            },
          ]
        : extended.act.flows;
      return {
        ok: true,
        message: `Action fonctionnelle ACT « ${newNode.label} » ajoutée.`,
        nextProject: project,
        nextExtended: {
          ...extended,
          act: {
            ...extended.act,
            nodes: [...extended.act.nodes, newNode],
            flows: nextFlows,
          },
        },
        extendedChanged: true,
      };
    }

    case 'add_stm_state': {
      const existing = new Set(extended.stm.nodes.map((n) => n.id));
      const id = uniqueId(str(p.id, `stm-${extended.stm.nodes.length + 1}`), existing);
      const idx = extended.stm.nodes.length;
      const newNode = {
        id,
        kind: 'state' as const,
        label: str(p.label, op.title),
        entryAction: str(p.entryAction) || undefined,
        doActivity: str(p.doActivity) || undefined,
        exitAction: str(p.exitAction) || undefined,
        x: 100 + (idx % 4) * 200,
        y: 140 + Math.floor(idx / 4) * 130,
      };
      return {
        ok: true,
        message: `État STM « ${newNode.label} » ajouté.`,
        nextProject: project,
        nextExtended: {
          ...extended,
          stm: { ...extended.stm, nodes: [...extended.stm.nodes, newNode] },
        },
        extendedChanged: true,
      };
    }

    case 'add_use_case': {
      const existing = new Set(extended.uc.nodes.map((n) => n.id));
      const id = uniqueId(str(p.id, `uc-${extended.uc.nodes.length + 1}`), existing);
      const idx = extended.uc.nodes.length;
      const newNode = {
        id,
        kind: (str(p.kind) === 'actor_primary' ? 'actor_primary' : 'usecase') as
          | 'actor_primary'
          | 'usecase',
        label: str(p.label, op.title),
        summary: str(p.summary, op.rationale) || undefined,
        priority: 'Haute' as const,
        x: 240 + (idx % 3) * 210,
        y: 110 + Math.floor(idx / 3) * 110,
      };
      return {
        ok: true,
        message: `Élément UC « ${newNode.label} » ajouté.`,
        nextProject: project,
        nextExtended: {
          ...extended,
          uc: { ...extended.uc, nodes: [...extended.uc.nodes, newNode] },
        },
        extendedChanged: true,
      };
    }

    case 'add_seq_message': {
      const lifelines = extended.seq.lifelines;
      const from =
        lifelines.find((l) => l.id === str(p.from) || l.name === str(p.from))?.id ||
        lifelines[0]?.id ||
        'll-1';
      const to =
        lifelines.find((l) => l.id === str(p.to) || l.name === str(p.to))?.id ||
        lifelines[1]?.id ||
        from;
      const id = `msg-${Date.now()}-${extended.seq.messages.length + 1}`;
      const newMsg = {
        id,
        from,
        to,
        label: str(p.label, op.title),
        kind: (str(p.kind) === 'async' || str(p.kind) === 'reply' ? str(p.kind) : 'sync') as
          | 'sync'
          | 'async'
          | 'reply',
      };
      return {
        ok: true,
        message: `Message SEQ « ${newMsg.label} » ajouté.`,
        nextProject: project,
        nextExtended: {
          ...extended,
          seq: { ...extended.seq, messages: [...extended.seq.messages, newMsg] },
        },
        extendedChanged: true,
      };
    }

    case 'generate_diagram': {
      const target = str(p.diagram).toLowerCase() as SupportedSysmlDiagramId;
      return {
        ok: true,
        message: `Ouverture du moteur SysML ${target.toUpperCase()} existant.`,
        nextProject: project,
        nextExtended: extended,
        extendedChanged: false,
        openDiagram: target,
      };
    }

    default:
      return {
        ok: false,
        message: `Opération non supportée : ${op.kind}`,
        nextProject: project,
        nextExtended: extended,
        extendedChanged: false,
      };
  }
}

export function diffSnapshotCounts(
  snap: SysmlVersionSnapshot,
  project: MechaProject,
  extended: SysMLExtendedBundle
): Array<{ label: string; before: number; after: number; delta: number }> {
  const rows = [
    { label: 'Exigences (REQ)', before: snap.requirements.length, after: project.requirements.length },
    { label: 'Blocs (BDD)', before: snap.bddBlocks.length, after: project.bddBlocks.length },
    { label: 'Relations BDD', before: snap.bddRelations.length, after: project.bddRelations.length },
    { label: 'Parties IBD', before: snap.ibd.parts.length, after: project.ibd.parts.length },
    { label: 'Flux IBD', before: snap.ibd.connectors.length, after: project.ibd.connectors.length },
    { label: 'États STM', before: snap.extended.stm.nodes.length, after: extended.stm.nodes.length },
    { label: 'Actions ACT', before: snap.extended.act.nodes.length, after: extended.act.nodes.length },
    { label: 'Cas UC', before: snap.extended.uc.nodes.length, after: extended.uc.nodes.length },
  ];
  return rows.map((r) => ({ ...r, delta: r.after - r.before }));
}
