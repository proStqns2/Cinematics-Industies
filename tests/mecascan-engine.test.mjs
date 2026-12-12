import test from 'node:test';
import assert from 'node:assert/strict';
import { MecaScanResultSchema, scanMecaDescription } from '../src/core/kinematics/MecaScanEngine.ts';

test('MecaScan builds a connected slider-crank topology with one independent graph loop', () => {
  const result = scanMecaDescription('Système bielle-manivelle avec piston guidé en translation');
  assert.equal(result.mechanism, 'slider-crank');
  assert.equal(result.solids.length, 4);
  assert.equal(result.joints.length, 4);
  assert.equal(result.connectedComponents, 1);
  assert.equal(result.cyclomaticNumber, 1);
  assert.ok(result.joints.some((joint) => joint.type === 'glissiere'));
  assert.deepEqual(MecaScanResultSchema.parse(result), result);
});

test('MecaScan recognizes a planar four-bar mechanism without claiming measured geometry', () => {
  const result = scanMecaDescription('quadrilatère articulé de Grashof');
  assert.equal(result.mechanism, 'four-bar');
  assert.equal(result.solids.length, 4);
  assert.equal(result.joints.filter((joint) => joint.type === 'pivot').length, 4);
  assert.equal(result.cyclomaticNumber, 1);
  assert.ok(result.limitations.some((item) => item.includes('dimensions')));
});

test('MecaScan supports cam-follower and explicit gear-pair templates', () => {
  const cam = scanMecaDescription('came-poussoir à galet');
  const gears = scanMecaDescription('paire d’engrenages extérieurs');
  assert.equal(cam.mechanism, 'cam-follower');
  assert.ok(cam.joints.some((joint) => joint.type === 'came'));
  assert.equal(gears.mechanism, 'gear-pair');
  assert.ok(gears.joints.some((joint) => joint.type === 'engrenage'));
});

test('MecaScan does not invent a topology for unsupported or empty descriptions', () => {
  for (const description of ['', 'robot à six axes', 'système hydraulique complexe']) {
    const result = scanMecaDescription(description);
    assert.equal(result.mechanism, 'unresolved');
    assert.equal(result.solids.length, 0);
    assert.equal(result.joints.length, 0);
    assert.match(result.summary, /Aucun solide|Saisissez une description/);
  }
});

test('MecaScan schema rejects a joint attached to a missing solid', () => {
  const invalid = scanMecaDescription('bielle-manivelle piston');
  invalid.joints[0].solid2 = 'S99';
  assert.throws(() => MecaScanResultSchema.parse(invalid));
});
