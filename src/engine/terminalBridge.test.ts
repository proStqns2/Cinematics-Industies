import { describe, expect, it } from 'vitest';
import {
  estimateMobility,
  KinematicModelV1Schema,
  type KinematicModelV1,
  type MechanismBody,
  type MechanismJoint,
} from '../core/mechanics/kinematicModel';
import {
  applyOpToModel,
  modelActionToCommand,
  parseOp,
  parseTerminalTranscript,
} from './terminalBridge';

const frame = () => ({ origin: [0, 0, 0] as [number, number, number], xAxis: [1, 0, 0] as [number, number, number], yAxis: [0, 1, 0] as [number, number, number], zAxis: [0, 0, 1] as [number, number, number] });
const body = (id: string, role: MechanismBody['role']): MechanismBody => ({ id, name: id, role, localFrame: frame(), sourcePartIds: [] });
const revolute = (id: string, a: string, b: string): MechanismJoint => ({ id, name: id, type: 'revolute', bodyAId: a, bodyBId: b, applicationPoint: [0, 0, 0], axis: [0, 0, 1], parameters: {}, notes: '' });

function fourBar(): KinematicModelV1 {
  const model: KinematicModelV1 = {
    schemaVersion: 1,
    id: 'fb',
    name: 'Quadruple barres plan',
    mode: 'planar',
    groundBodyId: 'B0',
    bodies: [body('B0', 'ground'), body('B1', 'intermediate'), body('B2', 'intermediate'), body('B3', 'output')],
    joints: [revolute('J01', 'B0', 'B1'), revolute('J12', 'B1', 'B2'), revolute('J23', 'B2', 'B3'), revolute('J30', 'B3', 'B0')],
    actuators: [],
    referenceFrames: [],
    dimensions: [],
    motions: [],
    metadata: {},
  };
  const parsed = KinematicModelV1Schema.safeParse(model);
  if (!parsed.success) throw new Error('fixture 4-bar invalide: ' + JSON.stringify(parsed.error.issues));
  return parsed.data;
}

describe('pont terminal <-> schemas (PROMPT 3.3)', () => {
  it('VERIFY_MOBILITY delegue au solveur REEL (4 barres plan => m=1, pas code en dur)', () => {
    const m = estimateMobility(fourBar());
    expect(typeof m.grueblerMobilityEstimate).toBe('number');
    expect(Number.isFinite(m.grueblerMobilityEstimate)).toBe(true);
    expect(m.grueblerMobilityEstimate).toBe(1); // Gruebler plan : 3(n-1) - 2j = 9 - 8 = 1
  });

  it('parseOp reconnait les 5 operations typees', () => {
    expect(parseOp('CREATE_LINK revolute B0 B1')).toMatchObject({ kind: 'CREATE_LINK', jointType: 'revolute', bodyAId: 'B0', bodyBId: 'B1' });
    expect(parseOp('UPDATE_PARAM J01 pitch 12')).toMatchObject({ kind: 'UPDATE_PARAM', targetId: 'J01', paramName: 'pitch', value: 12 });
    expect(parseOp('GENERATE_SCHEMATIC')).toEqual({ kind: 'GENERATE_SCHEMATIC' });
    expect(parseOp('VERIFY_MOBILITY')).toEqual({ kind: 'VERIFY_MOBILITY' });
    expect(parseOp('SYNC_3D')).toEqual({ kind: 'SYNC_3D' });
  });

  it('parseOp rejette une commande inconnue / mal formee (zero faux)', () => {
    expect('error' in parseOp('VOLER_LE_MODELE')).toBe(true);
    expect('error' in parseOp('CREATE_LINK')).toBe(true);
    expect('error' in parseOp('CREATE_LINK truc B0 B1')).toBe(true);
    expect('error' in parseOp('UPDATE_PARAM J01 pitch pasUnNombre')).toBe(true);
  });

  it('CREATE_LINK vers un solide inconnu => log derreur, aucune mutation', () => {
    const model = fourBar();
    const { model: next, log } = applyOpToModel(model, { kind: 'CREATE_LINK', jointType: 'revolute', bodyAId: 'B0', bodyBId: 'INCONNU' }, 'CLAY');
    expect(next).toBe(model);
    expect(log.level).toBe('error');
    expect(log.agent).toBe('CLAY');
  });

  it('CREATE_LINK valide => ajoute reellement la liaison et revalide le modele', () => {
    const base: KinematicModelV1 = {
      schemaVersion: 1, id: 'm', name: 'm', mode: 'planar', groundBodyId: 'B0',
      bodies: [body('B0', 'ground'), body('B1', 'intermediate'), body('B2', 'output')],
      joints: [revolute('J01', 'B0', 'B1'), revolute('J12', 'B1', 'B2')],
      actuators: [], referenceFrames: [], dimensions: [], motions: [], metadata: {},
    };
    const valid = KinematicModelV1Schema.parse(base);
    const { model: next, log } = applyOpToModel(valid, { kind: 'CREATE_LINK', jointType: 'revolute', bodyAId: 'B0', bodyBId: 'B2', name: 'B0-B2' }, 'DEMIOS');
    expect(next.joints).toHaveLength(3);
    expect(KinematicModelV1Schema.safeParse(next).success).toBe(true);
    expect(log.level).toBe('success');
    expect(log.command).toBe('[DEMIOS] CREATE_LINK revolute B0 B2 B0-B2');
  });

  it('UPDATE_PARAM met a jour le parametre de la liaison cible', () => {
    const model = fourBar();
    const { model: next } = applyOpToModel(model, { kind: 'UPDATE_PARAM', targetId: 'J01', paramName: 'pitch', value: 7 });
    const j = next.joints.find((x) => x.id === 'J01')!;
    expect(j.parameters.pitch).toBe(7);
  });

  it('parseTerminalTranscript tague les agents et signale les erreurs', () => {
    const transcript = [
      '[CLAY] CREATE_LINK revolute B0 B1',
      '[DEMIOS] VERIFY_MOBILITY',
      '[ANTI-GRAVITY] SYNC_3D',
      '[CLAY] COMMANDENOM_invalide',
    ].join('\n');
    const { ops, logs } = parseTerminalTranscript(transcript);
    expect(ops.map((o) => o.agent)).toEqual(['CLAY', 'DEMIOS', 'ANTI-GRAVITY']);
    expect(ops[0].op).toMatchObject({ kind: 'CREATE_LINK' });
    expect(logs).toHaveLength(1);
    expect(logs[0].level).toBe('error');
    expect(logs[0].agent).toBe('CLAY');
  });

  it('modelActionToCommand permet le sens Schema -> Terminal', () => {
    expect(modelActionToCommand('ANTI-GRAVITY', { kind: 'VERIFY_MOBILITY' })).toBe('[ANTI-GRAVITY] VERIFY_MOBILITY');
    expect(modelActionToCommand('CLAY', { kind: 'UPDATE_PARAM', targetId: 'J1', paramName: 'k', value: 3 })).toBe('[CLAY] UPDATE_PARAM J1 k 3');
  });
});
