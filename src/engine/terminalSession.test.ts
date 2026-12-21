import { describe, expect, it } from 'vitest';
import { KinematicModelV1Schema, type KinematicModelV1 } from '../core/mechanics/kinematicModel';
import { TerminalSession } from './terminalSession';

const frame = (): { origin: [number, number, number]; xAxis: [number, number, number]; yAxis: [number, number, number]; zAxis: [number, number, number] } => ({ origin: [0, 0, 0], xAxis: [1, 0, 0], yAxis: [0, 1, 0], zAxis: [0, 0, 1] });
const body = (id: string, role: 'ground' | 'input' | 'output' | 'intermediate') => ({ id, name: id, role, localFrame: frame(), sourcePartIds: [] as string[] });
const revolute = (id: string, a: string, b: string) => ({ id, name: id, type: 'revolute' as const, bodyAId: a, bodyBId: b, applicationPoint: [0, 0, 0] as [number, number, number], axis: [0, 0, 1] as [number, number, number], parameters: {}, notes: '' });

function minimalModel(): KinematicModelV1 {
  const m: KinematicModelV1 = {
    schemaVersion: 1, id: 'm', name: 'm', mode: 'planar', groundBodyId: 'B0',
    bodies: [body('B0', 'ground'), body('B1', 'intermediate'), body('B2', 'output')],
    joints: [revolute('J01', 'B0', 'B1'), revolute('J12', 'B1', 'B2')],
    actuators: [], referenceFrames: [], dimensions: [], motions: [], metadata: {},
  };
  return KinematicModelV1Schema.parse(m);
}

describe('TerminalSession (PROMPT §3.3 — pont bidirectionnel)', () => {
  it('runTranscript : Terminal → Schéma met à jour le modèle et tague les logs agent', () => {
    const session = new TerminalSession(minimalModel());
    const logs = session.runTranscript([
      '[CLAY] CREATE_LINK revolute B0 B2',
      '[DEMIOS] VERIFY_MOBILITY',
      '[ANTI-GRAVITY] SYNC_3D',
    ].join('\n'));

    // CREATE_LINK B0 B2 ajouté (2 -> 3 liaisons)
    expect(session.getModel().joints).toHaveLength(3);
    const agents = logs.map((l) => l.agent);
    expect(agents).toContain('CLAY');
    expect(agents).toContain('DEMIOS');
    expect(agents).toContain('ANTI-GRAVITY');
    // VERIFY_MOBILITY délègue au solveur réel (présence de m= dans le message)
    const verify = logs.find((l) => l.agent === 'DEMIOS' && l.message.includes('Mobilité'));
    expect(verify).toBeTruthy();
  });

  it('commande invalide → log d’erreur, aucune mutation du modèle (Règle 1)', () => {
    const session = new TerminalSession(minimalModel());
    const before = session.getModel().joints.length;
    session.runTranscript('[CLAY] CREATE_LINK revolute B0 INCONNU');
    expect(session.getModel().joints).toHaveLength(before);
    expect(session.getLogs().some((l) => l.level === 'error' && l.agent === 'CLAY')).toBe(true);
  });

  it('applyOp (Schéma → Terminal) : journalise la commande équivalente taguée', () => {
    const session = new TerminalSession(minimalModel());
    const log = session.applyOp({ kind: 'UPDATE_PARAM', targetId: 'J01', paramName: 'k', value: 3 }, 'DEMIOS');
    expect(log.command).toBe('[DEMIOS] UPDATE_PARAM J01 k 3');
    expect(session.getModel().joints.find((j) => j.id === 'J01')?.parameters.k).toBe(3);
  });

  it('toCommand expose la commande terminale équivalente à une action de modèle', () => {
    const session = new TerminalSession(minimalModel());
    expect(session.toCommand({ kind: 'GENERATE_SCHEMATIC' }, 'ANTI-GRAVITY')).toBe('[ANTI-GRAVITY] GENERATE_SCHEMATIC');
  });
});
