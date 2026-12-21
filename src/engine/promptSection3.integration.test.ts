/**
 * SI-STUDIO — TEST D'INTÉGRATION CAPSULE PROMPT §3.1 → §3.2 → §3.3
 *
 * Chaîne RÉELLE de bout en bout, sans clé API ni simulation :
 *   §3.1 bibliothèque déterministe → Zod + solveur de mobilité réel
 *   §3.1 adaptateur → MechaProject éditable (mobilité propagée, jamais codée en dur)
 *   §3.3 Terminal → Schéma : un transcript d'agents mutate le modèle + VERIFY_MOBILITY
 *     rappelle la valeur calculée par estimateMobility
 *   §3.3 Schéma → Terminal : aller-retour sans perte sur les 5 opérations typées
 *   §3.2 spotlight : registre d'ancres data-guide-id sans doublon, entièrement câblé
 *     (la preuve DOM littérale vit dans tests/guide-anchors.test.mjs, exécuté par
 *      `npm run test:guide-anchors`)
 *   Chaîne complète : modèle muté par le terminal → ré-adapté en MechaProject valide.
 */
import { describe, expect, it } from 'vitest';
import { estimateMobility, KinematicModelV1Schema } from '../core/mechanics/kinematicModel';
import { GUIDE_ANCHORS, getWiredAnchors } from './guideAnchors';
import { quatreBarresPlan } from './mechanismLibrary';
import { mechanismToMechaProject } from './mechanismToProject';
import {
  applyOpToModel,
  modelActionToCommand,
  parseAgentLine,
  parseOp,
  parseTerminalTranscript,
  type TerminalAgent,
  type TerminalOp,
} from './terminalBridge';

/** Sens Schéma → Terminal → Schéma : retranscrit puis re-parse, doit être identique. */
function roundtrip(agent: TerminalAgent, op: TerminalOp): TerminalOp | { error: string } {
  const cmd = modelActionToCommand(agent, op);
  const line = parseAgentLine(cmd);
  expect(line?.agent, `commande mal taggée: ${cmd}`).toBe(agent);
  return parseOp(line!.rest);
}

describe('capsule intégrale PROMPT §3 (bibliothèque → adaptateur → pont terminal, zéro clé API)', () => {
  it('§3.1 → adaptateur : le modèle de la bibliothèque devient un MechaProject portant la mobilité RÉELLE', () => {
    const model = quatreBarresPlan();
    expect(KinematicModelV1Schema.safeParse(model).success).toBe(true);

    const mobility = estimateMobility(model);
    const project = mechanismToMechaProject(model);

    // la mobilité affichée est bien celle du solveur (dérivée, pas écrite en dur)
    expect(project.mu).toBe(mobility.grueblerMobilityEstimate);
    expect(project.subtitle).toContain(`m = ${mobility.grueblerMobilityEstimate}`);
    // structure fidèle au modèle source
    expect(project.solids).toHaveLength(model.bodies.length);
    expect(project.joints).toHaveLength(model.joints.length);
    expect(project.solids.some((s) => s.isGround)).toBe(true);
    // exploitable tel quel par le Modeleur Paramétrique (sérialisable)
    expect(() => JSON.stringify(project)).not.toThrow();
  });

  it('§3.3 Terminal → Schéma : un transcript modifie le modèle et VERIFY_MOBILITY rappele le solveur réel', () => {
    const transcript = [
      '[DEMIOS] UPDATE_PARAM J01 clearance 0.5',
      '[CLAY] CREATE_LINK revolute B0 B2 diagonal',
      '[ANTI-GRAVITY] VERIFY_MOBILITY',
      '[CLAY] COMMANDE_INCONNUE_XYZ',
    ].join('\n');
    const { ops, logs } = parseTerminalTranscript(transcript);
    expect(ops).toHaveLength(3);
    // la commande inconnue est signalée en erreur, jamais appliquée (zéro faux)
    expect(logs).toHaveLength(1);
    expect(logs[0].level).toBe('error');
    expect(logs[0].agent).toBe('CLAY');

    let model = quatreBarresPlan();
    const applied: string[] = [];
    for (const { op, agent } of ops) {
      const res = applyOpToModel(model, op, agent);
      if (res.log.level === 'error') throw new Error(`opération refusée: ${res.log.message}`);
      model = res.model;
      applied.push(res.log.message);
    }

    // mutations réelles : 5e liaison ajoutée + paramètre posé sur J01
    expect(model.joints).toHaveLength(5);
    expect(model.joints.find((j) => j.id === 'J01')?.parameters.clearance).toBe(0.5);
    expect(KinematicModelV1Schema.safeParse(model).success).toBe(true);

    // le message VERIFY_MOBILITY contient la mobilité recalculée sur le modèle MUTÉ
    const verifyMsg = applied.find((msg) => msg.startsWith('Mobilité'));
    expect(verifyMsg, 'message VERIFY_MOBILITY absent').toBeDefined();
    const reported = Number(/m=(-?\d+(?:\.\d+)?)/.exec(verifyMsg!)?.[1]);
    expect(reported).toBe(estimateMobility(model).grueblerMobilityEstimate);
  });

  it('§3.3 Schéma → Terminal → Schéma : aller-retour sans perte pour les 5 opérations typées', () => {
    const cases: TerminalOp[] = [
      { kind: 'CREATE_LINK', jointType: 'prismatic', bodyAId: 'B1', bodyBId: 'B2', name: 'course' },
      { kind: 'UPDATE_PARAM', targetId: 'J12', paramName: 'offset', value: 2.5 },
      { kind: 'GENERATE_SCHEMATIC' },
      { kind: 'VERIFY_MOBILITY' },
      { kind: 'SYNC_3D' },
    ];
    const agents: TerminalAgent[] = ['CLAY', 'DEMIOS', 'ANTI-GRAVITY', 'CLAY', 'DEMIOS'];
    cases.forEach((op, i) => {
      expect(roundtrip(agents[i], op), `aller-retour perdu pour ${JSON.stringify(op)}`).toEqual(op);
    });
  });

  it('§3.2 spotlight : registre d’ancres sans doublon et déclaré explicitement', () => {
    const ids = GUIDE_ANCHORS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => id.startsWith('guide-'))).toBe(true);

    const wired = getWiredAnchors();
    expect(wired.length).toBeGreaterThanOrEqual(6);
    for (const a of GUIDE_ANCHORS) {
      expect(['câblé', 'à câbler']).toContain(a.status);
      expect(a.label.length).toBeGreaterThan(0);
      expect(a.workshop.length).toBeGreaterThan(0);
    }
    // preuve DOM littérale (chaque « câblé » posé dans un composant réel) :
    // tests/guide-anchors.test.mjs — `npm run test:guide-anchors`
  });

  it('chaîne complète : bibliothèque → transcript terminal → modèle muté → MechaProject toujours valide', () => {
    const { ops, logs } = parseTerminalTranscript(
      '[DEMIOS] CREATE_LINK revolute B0 B2 diagonal\n[CLAY] VERIFY_MOBILITY',
    );
    expect(logs).toHaveLength(0);

    let model = quatreBarresPlan();
    for (const { op, agent } of ops) {
      const res = applyOpToModel(model, op, agent);
      expect(res.log.level).not.toBe('error');
      model = res.model;
    }
    expect(model.joints).toHaveLength(5);

    const project = mechanismToMechaProject(model);
    expect(project.joints).toHaveLength(model.joints.length);
    expect(project.solids).toHaveLength(model.bodies.length);
    expect(project.mu).toBe(estimateMobility(model).grueblerMobilityEstimate);
    expect(KinematicModelV1Schema.safeParse(model).success).toBe(true);
  });
});
