/**
 * SI-STUDIO — ADAPTATEUR BIBLIOTHÈQUE → MechaProject (PROMPT TOTAL · §3.1 UI)
 *
 * Convertit un modèle cinématique RÉEL (KinematicModelV1, validé Zod, mobilité
 * calculée par le solveur) en un MechaProject complet et éditable dans le
 * Modeleur Paramétrique. Aucune simulation : on réutilise la coque valide de
 * buildMechanismFromWizard (blank_empty) puis on injecte solides / liaisons /
 * segments + les paquets SysML/IBD dérivés (mêmes formules que la coque).
 */
import type {
  AxisName,
  KinematicJoint,
  KinematicLinkSegment,
  MechaProject,
  SolidClass,
  Vec3,
} from '../types/mecha';
import { createJoint } from '../utils/mechanicalCalc';
import {
  buildMechanismFromWizard,
  DEFAULT_WIZARD_PARAMS,
  SOLID_PALETTE,
} from './customMechanismSolver';
import type { JointType } from '../types/mecha';
import { estimateMobility, type KinematicModelV1, type MechanismJoint } from '../core/mechanics/kinematicModel';

const mapJointType = (t: MechanismJoint['type']): JointType => {
  switch (t) {
    case 'revolute': return 'pivot';
    case 'prismatic': return 'glissiere';
    case 'helical': return 'helicoidale';
    case 'cylindrical': return 'pivot_glissant';
    case 'spherical': return 'rotule';
    case 'universal': return 'cardan';
    case 'fixed': return 'encastrement';
    case 'planarPair':
    case 'planarRevolute':
    case 'planarPrismatic':
    case 'planarPointContact': return 'appui_plan';
    case 'lineContactRectilinear':
    case 'lineContactSphereCylinder':
    case 'pointContactSpherePlane': return 'ponctuelle';
    default: return 'pivot';
  }
};

const toAxisName = (axis: [number, number, number]): AxisName => {
  const [x, y, z] = axis;
  if (z !== 0) return z > 0 ? 'z' : '-z';
  if (y !== 0) return y > 0 ? 'y' : '-y';
  return x > 0 ? 'x' : '-x';
};

export function mechanismToMechaProject(model: KinematicModelV1): MechaProject {
  const mobility = estimateMobility(model);
  const shell = buildMechanismFromWizard({
    ...DEFAULT_WIZARD_PARAMS,
    archetype: 'blank_empty',
    name: model.name,
  });

  // --- disposition déterministe en chaîne (éditable ensuite sur le canvas) ---
  const pos: Record<string, Vec3> = {};
  model.bodies.forEach((b, i) => {
    pos[b.id] = b.role === 'ground'
      ? { x: 180, y: 270, z: 0 }
      : { x: 360 + i * 170, y: 270 - (i % 2 === 0 ? 30 : -30), z: 0 };
  });

  const solids: SolidClass[] = model.bodies.map((b, i) => {
    const p = pos[b.id];
    return {
      id: b.id,
      name: b.name,
      shortName: b.id,
      color: SOLID_PALETTE[i % SOLID_PALETTE.length],
      isGround: b.role === 'ground',
      material: 'Aluminium 6061-T6',
      massKg: 0.8,
      parts: [b.name],
      role: b.role,
      graphPos: { x: p.x, y: p.y },
    };
  });

  const joints: KinematicJoint[] = model.joints.map((j, k) => {
    const a = pos[j.bodyAId] ?? { x: 0, y: 0, z: 0 };
    const b = pos[j.bodyBId] ?? { x: 0, y: 0, z: 0 };
    const mid: Vec3 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: 0 };
    return createJoint({
      id: `L${k + 1}`,
      name: j.name,
      type: mapJointType(j.type),
      solid1: j.bodyAId,
      solid2: j.bodyBId,
      centerLabel: String.fromCharCode(65 + (k % 26)),
      position: mid,
      axis: toAxisName(j.axis as [number, number, number]),
      confidence: 97,
    });
  });

  const segments: KinematicLinkSegment[] = model.joints.map((j, k) => {
    const a = pos[j.bodyAId] ?? { x: 0, y: 0, z: 0 };
    const b = pos[j.bodyBId] ?? { x: 0, y: 0, z: 0 };
    return {
      solidId: j.bodyAId,
      from: a,
      to: b,
      kind: j.type === 'prismatic' ? 'piston' : 'bar',
      label: `L${k + 1}`,
    };
  });

  const inputParam = {
    id: 'theta',
    label: 'Paramètre d’entrée',
    symbol: 'θ',
    unit: '°',
    min: 0,
    max: 360,
    defaultValue: 0,
    step: 2,
    drivenJointId: joints[0]?.id,
  } as MechaProject['kinematics']['inputParam'];

  return {
    ...shell,
    name: model.name,
    subtitle: `Mécanisme de la bibliothèque — mobilité réelle m = ${mobility.grueblerMobilityEstimate} (Grübler)`,
    sourceSummary: `Modèle paramétrique déterministe (${solids.length} solides, ${joints.length} liaisons ISO 3952).`,
    solids,
    joints,
    kinematics: {
      ...shell.kinematics,
      preset: 'generic',
      inputParam,
      dimensions: { m: mobility.grueblerMobilityEstimate },
      segments,
      description: model.name,
    },
    mu: mobility.grueblerMobilityEstimate,
    mi: 0,
    requirements: [
      {
        id: 'REQ-1.0',
        title: `Assurer la cinématique de ${model.name}`,
        text: 'Vérifier la mobilité utile, la course et l’absence d’interférence sur toute la plage du paramètre d’entrée.',
        type: 'Fonctionnelle',
        criterion: `${inputParam.symbol} ∈ [${inputParam.min}, ${inputParam.max}] ${inputParam.unit}`,
        targetValue: Math.max(1, Math.abs(inputParam.max - inputParam.min)),
        unit: inputParam.unit || 'ddl',
        comparator: '>=',
        status: 'À vérifier',
        satisfiedBy: solids.slice(1).map((s) => `BLK-${s.id}`),
        verifiedBy: 'Solveur analytique Grübler (local)',
      },
    ],
    bddBlocks: [
      {
        id: 'BLK-SYS',
        name: model.name,
        stereotype: 'system' as const,
        solidIds: solids.map((s) => s.id),
        values: [
          { name: 'solides', value: String(solids.length), unit: 'u' },
          { name: 'liaisons', value: String(joints.length), unit: 'u' },
          { name: 'mobilité m', value: String(mobility.grueblerMobilityEstimate), unit: 'ddl' },
        ],
        operations: ['simulerCinematique()', 'calculerHyperstaticite()'],
        parts: solids.map((s) => s.id),
      },
      ...solids.map((s) => ({
        id: `BLK-${s.id}`,
        name: `${s.id} — ${s.name}`,
        stereotype: (s.isGround ? 'subsystem' : 'mechanical') as 'subsystem' | 'mechanical',
        solidIds: [s.id],
        values: [
          { name: 'matériau', value: s.material || 'Acier S235', unit: '' },
          { name: 'masse', value: String(s.massKg ?? 0.5), unit: 'kg' },
        ],
        operations: [],
        parts: s.parts,
      })),
    ],
    bddRelations: solids.map((s, idx) => ({
      id: `REL-${idx + 1}`,
      from: 'BLK-SYS',
      to: `BLK-${s.id}`,
      type: 'composition' as const,
      label: s.shortName,
    })),
    ibd: {
      systemFrameName: model.name,
      externalInputs: [{ id: 'ext-in-1', label: 'Actionneur mécanique', nature: 'energy', y: 155 }],
      externalOutputs: [{ id: 'ext-out-1', label: 'Effecteur / Sortie', nature: 'energy', y: 155 }],
      parts: solids.map((s, idx) => ({
        id: `part-${s.id}`,
        name: `${s.id} ${s.shortName}`,
        typeName: s.material || 'Solide rigide',
        blockId: `BLK-${s.id}`,
        solidIds: [s.id],
        chain: 'energie' as const,
        chainRole: (s.isGround ? 'transmettre' : idx === 1 ? 'convertir' : 'transmettre') as 'transmettre' | 'convertir',
        x: 90 + (idx % 4) * 195,
        y: 120 + Math.floor(idx / 4) * 150,
        width: 155,
        height: 76,
        color: s.color,
        ports: [
          { id: `p-in-${s.id}`, name: 'in', kind: 'FlowPort' as const, side: 'left' as const, offsetPct: 50, direction: 'in' as const, nature: 'energy' as const },
          { id: `p-out-${s.id}`, name: 'out', kind: 'FlowPort' as const, side: 'right' as const, offsetPct: 50, direction: 'out' as const, nature: 'energy' as const },
        ],
      })),
      connectors: joints.map((j, i) => ({
        id: `conn-${i + 1}`,
        fromPartId: `part-${j.solid1}`,
        fromPortId: `p-out-${j.solid1}`,
        toPartId: `part-${j.solid2}`,
        toPortId: `p-in-${j.solid2}`,
        label: `${j.id} (${j.type})`,
        nature: 'energy' as const,
        subType: 'Énergie mécanique (ω, C)',
      })),
    },
  };
}
