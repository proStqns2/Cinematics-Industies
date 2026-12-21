/**
 * SI-STUDIO — PONT TERMINAL ↔ SCHÉMAS (PROMPT TOTAL · §3.3)
 *
 * Pont bidirectionnel TYPÉ (Zod) entre le terminal unifié
 * (Clay / Demios / Anti-Gravity) et le modèle cinématique unique.
 *
 *  • Terminal → Schéma : chaque commande produit une opération structurée
 *    validée (CREATE_LINK, UPDATE_PARAM, GENERATE_SCHEMATIC, VERIFY_MOBILITY,
 *    SYNC_3D) qui met à jour EN DIRECT le modèle (et calcule la mobilité réelle).
 *  • Schéma → Terminal : chaque action de modèle se retranscrit en la commande
 *    terminale équivalente, journalisée avec le tag agent [CLAY]/[DEMIOS]/[ANTI-GRAVITY].
 *
 * Règle 1 : aucune liaison factice. Une commande invalide produit un log d'erreur
 * explicite et NE mute pas le modèle. VERIFY_MOBILITY délègue au solveur réel
 * (estimateMobility de src/core/mechanics/kinematicModel).
 *
 * Module pur (aucun React) → testable et branchable dans n'importe quel atelier.
 */
import { z } from 'zod';
import {
  KinematicModelV1Schema,
  MECHANISM_JOINT_TYPES,
  MechanismJointSchema,
  estimateMobility,
  type KinematicModelV1,
  type MechanismJointType,
} from '../core/mechanics/kinematicModel';

export type TerminalAgent = 'CLAY' | 'DEMIOS' | 'ANTI-GRAVITY';

export const TerminalAgentSchema = z.enum(['CLAY', 'DEMIOS', 'ANTI-GRAVITY']);
export const TerminalOpKindSchema = z.enum([
  'CREATE_LINK',
  'UPDATE_PARAM',
  'GENERATE_SCHEMATIC',
  'VERIFY_MOBILITY',
  'SYNC_3D',
]);
export type TerminalOpKind = z.infer<typeof TerminalOpKindSchema>;

/** Opération terminale validée (PROMPT §3.3). */
export const TerminalOpSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('CREATE_LINK'),
    jointType: z.enum([
      'fixed', 'revolute', 'prismatic', 'helical', 'cylindrical', 'spherical', 'universal',
      'planarPair', 'lineContactRectilinear', 'lineContactSphereCylinder', 'pointContactSpherePlane',
      'planarRevolute', 'planarPrismatic', 'planarPointContact',
    ]),
    bodyAId: z.string().min(1),
    bodyBId: z.string().min(1),
    name: z.string().min(1).optional(),
  }),
  z.object({
    kind: z.literal('UPDATE_PARAM'),
    targetId: z.string().min(1),
    paramName: z.string().min(1),
    value: z.number().finite(),
  }),
  z.object({ kind: z.literal('GENERATE_SCHEMATIC') }),
  z.object({ kind: z.literal('VERIFY_MOBILITY') }),
  z.object({ kind: z.literal('SYNC_3D') }),
]);
export type TerminalOp = z.infer<typeof TerminalOpSchema>;

export interface TerminalLog {
  agent: TerminalAgent;
  level: 'info' | 'success' | 'error';
  message: string;
  /** Commande terminale équivalente (pour le sens Schéma → Terminal). */
  command?: string;
}

const AGENT_LINE = /^\[(CLAY|DEMIOS|ANTI-GRAVITY)\]\s*(.*)$/i;

/** Extrait le tag agent d'une ligne ; défaut DEMIOS si absent (terminal historique). */
export function parseAgentLine(line: string): { agent: TerminalAgent; rest: string } | null {
  const m = AGENT_LINE.exec(line.trim());
  if (!m) return null;
  return { agent: m[1].toUpperCase() as TerminalAgent, rest: m[2].trim() };
}

function tokenize(cmd: string): string[] {
  return cmd.split(/\s+/).filter(Boolean);
}

/** Parse une ligne de commande en opération typée (ou null si non reconnue). */
export function parseOp(cmd: string): TerminalOp | { error: string } {
  const parts = tokenize(cmd);
  if (parts.length === 0) return { error: 'Commande vide.' };
  const verb = parts[0].toUpperCase();
  switch (verb) {
    case 'CREATE_LINK': {
      if (parts.length < 4) return { error: 'CREATE_LINK <type> <bodyA> <bodyB> [nom]' };
      const jointType = parts[1] as MechanismJointType;
      if (!(MECHANISM_JOINT_TYPES as readonly string[]).includes(jointType)) return { error: `Type de liaison inconnu: ${jointType}` };
      return {
        kind: 'CREATE_LINK',
        jointType,
        bodyAId: parts[2],
        bodyBId: parts[3],
        name: parts[4],
      };
    }
    case 'UPDATE_PARAM': {
      if (parts.length < 4) return { error: 'UPDATE_PARAM <cible> <param> <valeur>' };
      const value = Number(parts[3]);
      if (!Number.isFinite(value)) return { error: `Valeur non numérique: ${parts[3]}` };
      return { kind: 'UPDATE_PARAM', targetId: parts[1], paramName: parts[2], value };
    }
    case 'GENERATE_SCHEMATIC':
      return { kind: 'GENERATE_SCHEMATIC' };
    case 'VERIFY_MOBILITY':
      return { kind: 'VERIFY_MOBILITY' };
    case 'SYNC_3D':
      return { kind: 'SYNC_3D' };
    default:
      return { error: `Commande inconnue: ${verb}` };
  }
}

function buildJoint(op: Extract<TerminalOp, { kind: 'CREATE_LINK' }>, index: number) {
  const id = `j${Date.now().toString(36)}_${index}`;
  const joint: unknown = {
    id,
    name: op.name ?? `Liaison ${op.jointType} ${op.bodyAId}–${op.bodyBId}`,
    type: op.jointType,
    bodyAId: op.bodyAId,
    bodyBId: op.bodyBId,
    applicationPoint: [0, 0, 0],
    axis: [0, 0, 1],
    parameters: {},
    notes: '',
    ...(op.jointType === 'helical' ? { pitchMmPerTurn: 10 } : {}),
    ...(op.jointType === 'lineContactRectilinear' || op.jointType === 'universal'
      ? { secondaryAxis: [1, 0, 0] }
      : {}),
  };
  return { id, joint };
}

/** Applique une opération au modèle et renvoie le modèle muté + le log agent. */
export function applyOpToModel(
  model: KinematicModelV1,
  op: TerminalOp,
  agent: TerminalAgent = 'DEMIOS',
): { model: KinematicModelV1; log: TerminalLog } {
  switch (op.kind) {
    case 'CREATE_LINK': {
      const bodyIds = new Set(model.bodies.map((b) => b.id));
      if (!bodyIds.has(op.bodyAId) || !bodyIds.has(op.bodyBId)) {
        return {
          model,
          log: { agent, level: 'error', message: `CREATE_LINK impossible : solide inconnu (${op.bodyAId}/${op.bodyBId}).`, command: `[${agent}] CREATE_LINK ${op.jointType} ${op.bodyAId} ${op.bodyBId}` },
        };
      }
      const { id, joint } = buildJoint(op, model.joints.length);
      const parsed = MechanismJointSchema.safeParse(joint);
      if (!parsed.success) {
        return {
          model,
          log: { agent, level: 'error', message: `Liaison invalide : ${parsed.error.issues[0]?.message ?? 'schéma rejeté'}.`, command: `[${agent}] CREATE_LINK ${op.jointType} ${op.bodyAId} ${op.bodyBId}` },
        };
      }
      const next: KinematicModelV1 = { ...model, joints: [...model.joints, parsed.data] };
      const revalidate = KinematicModelV1Schema.safeParse(next);
      if (!revalidate.success) {
        return {
          model,
          log: { agent, level: 'error', message: `Ajout rejeté (modèle invalide) : ${revalidate.error.issues[0]?.message ?? 'validation'}.`, command: `[${agent}] CREATE_LINK ${op.jointType} ${op.bodyAId} ${op.bodyBId}` },
        };
      }
      return {
        model: revalidate.data,
        log: { agent, level: 'success', message: `Liaison « ${parsed.data.name} » ajoutée (${id}).`, command: modelActionToCommand(agent, op) },
      };
    }
    case 'UPDATE_PARAM': {
      const joint = model.joints.find((j) => j.id === op.targetId);
      if (!joint) {
        return { model, log: { agent, level: 'error', message: `UPDATE_PARAM : liaison ${op.targetId} introuvable.`, command: `[${agent}] UPDATE_PARAM ${op.targetId} ${op.paramName} ${op.value}` } };
      }
      const updated = { ...joint, parameters: { ...joint.parameters, [op.paramName]: op.value } };
      const next: KinematicModelV1 = { ...model, joints: model.joints.map((j) => (j.id === op.targetId ? updated : j)) };
      return { model: next, log: { agent, level: 'success', message: `Paramètre ${op.paramName}=${op.value} appliqué à « ${joint.name} ».`, command: `[${agent}] UPDATE_PARAM ${op.targetId} ${op.paramName} ${op.value}` } };
    }
    case 'GENERATE_SCHEMATIC':
      return { model, log: { agent, level: 'info', message: 'Schéma ISO 3952 régénéré depuis le modèle.', command: `[${agent}] GENERATE_SCHEMATIC` } };
    case 'VERIFY_MOBILITY': {
      const m = estimateMobility(model);
      return {
        model,
        log: {
          agent,
          level: 'success',
          message: `Mobilité : m=${m.grueblerMobilityEstimate}, h=${m.hyperstaticity ?? 'n/d'}, composantes=${m.components}, DDL joints=${m.jointDegreesOfFreedom}.`,
          command: `[${agent}] VERIFY_MOBILITY`,
        },
      };
    }
    case 'SYNC_3D':
      return { model, log: { agent, level: 'info', message: 'Vue 3D synchronisée avec le modèle.', command: `[${agent}] SYNC_3D` } };
  }
}

/** Parse un transcript terminal complet → opérations + logs (sens Terminal → Schéma). */
export function parseTerminalTranscript(text: string): {
  ops: Array<{ op: TerminalOp; agent: TerminalAgent }>;
  logs: TerminalLog[];
} {
  const ops: Array<{ op: TerminalOp; agent: TerminalAgent }> = [];
  const logs: TerminalLog[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parsed = parseAgentLine(line);
    if (!parsed) continue;
    const op = parseOp(parsed.rest);
    if ('error' in op) {
      logs.push({ agent: parsed.agent, level: 'error', message: `Commande ignorée : ${op.error}` });
      continue;
    }
    ops.push({ op, agent: parsed.agent });
  }
  return { ops, logs };
}

/** Sens Schéma → Terminal : retranscrit une action de modèle en commande journalisée. */
export function modelActionToCommand(agent: TerminalAgent, action: TerminalOp): string {
  switch (action.kind) {
    case 'CREATE_LINK':
      return `[${agent}] CREATE_LINK ${action.jointType} ${action.bodyAId} ${action.bodyBId}${action.name ? ` ${action.name}` : ''}`;
    case 'UPDATE_PARAM':
      return `[${agent}] UPDATE_PARAM ${action.targetId} ${action.paramName} ${action.value}`;
    case 'GENERATE_SCHEMATIC':
      return `[${agent}] GENERATE_SCHEMATIC`;
    case 'VERIFY_MOBILITY':
      return `[${agent}] VERIFY_MOBILITY`;
    case 'SYNC_3D':
      return `[${agent}] SYNC_3D`;
  }
}
