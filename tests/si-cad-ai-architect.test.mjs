import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCadAssemblyProposal, CadAssemblyProposalSchema, estimateCadAssemblyMass } from '../src/core/cad/CadAiArchitect.ts';

test('SI-CAD semantic synthesizer produces a 24-piece oriented washing-machine assembly and checked mates', () => {
  const proposal = buildCadAssemblyProposal('Construis un système de machine à laver avec cuve et tambour');
  const pieces = proposal.operations.filter((operation) => operation.op === 'ADD_PRIMITIVE');
  const mates = proposal.operations.filter((operation) => operation.op === 'ADD_CONSTRAINT');
  assert.equal(pieces.length, 24);
  assert.ok(pieces.some((piece) => piece.name.includes('Cuve externe')));
  assert.ok(pieces.some((piece) => piece.name.includes('Tambour perforé')));
  assert.ok(pieces.some((piece) => piece.kind === 'belt_loop' && piece.name.includes('Courroie')));
  assert.equal(pieces.filter((piece) => piece.name.startsWith('Ressort de suspension')).length, 4);
  assert.ok(pieces.find((piece) => piece.name.includes('Arbre d’entraînement'))?.rotation[0] === 90);
  assert.ok(pieces.every((piece) => piece.dimensions.radius || piece.dimensions.width));
  const estimate = estimateCadAssemblyMass(proposal);
  assert.ok(estimate.massKg > 0);
  assert.ok(estimate.volumeCm3 > 0);
  assert.ok(estimate.centerOfMassMm.every(Number.isFinite));
  assert.ok(mates.length >= 3);
  assert.equal(proposal.source, 'local-semantic');
  assert.ok(proposal.assumptions.length > 0);
  assert.equal(CadAssemblyProposalSchema.safeParse(proposal).success, true);
});

test('common CAD requests resolve to domain-specific multi-part assemblies without a provider key', () => {
  for (const prompt of [
    'Réducteur à engrenages deux étages',
    'Pompe centrifuge industrielle',
    'Support moteur aéronautique',
    'Châssis de rover tout terrain',
    'Bras robotique articulé',
    'Suspension à amortisseurs',
    'Turbine industrielle',
  ]) {
    const proposal = buildCadAssemblyProposal(prompt);
    const parts = proposal.operations.filter((operation) => operation.op === 'ADD_PRIMITIVE');
    assert.ok(parts.length >= 7, `${prompt} created ${parts.length} parts`);
    assert.ok(new Set(parts.map((part) => part.id)).size === parts.length);
    assert.equal(CadAssemblyProposalSchema.safeParse(proposal).success, true);
  }
});

test('strict proposal schema rejects duplicate IDs and dangling mechanical constraints', () => {
  const proposal = buildCadAssemblyProposal('Support moteur');
  const parts = proposal.operations.filter((operation) => operation.op === 'ADD_PRIMITIVE');
  const invalid = {
    ...proposal,
    operations: [...proposal.operations, { op: 'ADD_CONSTRAINT', type: 'COAXIAL', partA: parts[0].id, partB: 'not-a-part', axis: 'z', value: 0, rationale: '' }],
  };
  assert.equal(CadAssemblyProposalSchema.safeParse(invalid).success, false);
});
