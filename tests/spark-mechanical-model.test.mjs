import assert from 'node:assert/strict';
import test from 'node:test';
import { KinematicModelV1Schema, MECHANISM_JOINT_TYPES, estimateMobility, jointFreedomForMode, migrateMechaProjectV0, validateKinematicModel } from '../src/core/mechanics/kinematicModel.ts';

const frame = { origin: [0, 0, 0], xAxis: [1, 0, 0], yAxis: [0, 1, 0], zAxis: [0, 0, 1] };
const body = (id, role = 'intermediate') => ({ id, name: id, role, localFrame: frame });
const baseModel = (mode = 'spatial') => ({
  schemaVersion: 1, id: 'mechanism:test', name: 'Test', mode, groundBodyId: 'ground',
  bodies: [body('ground', 'ground'), body('moving')],
  joints: [{ id: 'J1', name: 'Joint 1', type: mode === 'planar' ? 'planarRevolute' : 'revolute', bodyAId: 'ground', bodyBId: 'moving', applicationPoint: [0, 0, 0], axis: [0, 0, 1] }],
  actuators: [], referenceFrames: [], dimensions: [], motions: [], metadata: {},
});

const constructJoint = (type) => ({
  id: `J-${type}`, name: type, type, bodyAId: 'ground', bodyBId: 'moving', applicationPoint: [0, 0, 0], axis: [0, 0, 1],
  ...(['helical'].includes(type) ? { pitchMmPerTurn: 2.5 } : {}),
  ...(['universal', 'lineContactRectilinear'].includes(type) ? { secondaryAxis: [0, 1, 0] } : {}),
});

test('versioned mechanical model accepts each normalized spatial joint family and round-trips JSON', () => {
  const planarOnly = new Set(['planarRevolute', 'planarPrismatic', 'planarPointContact']);
  for (const type of MECHANISM_JOINT_TYPES.filter((item) => !planarOnly.has(item))) {
    const model = { ...baseModel(), joints: [constructJoint(type)] };
    const parsed = KinematicModelV1Schema.parse(model);
    assert.deepEqual(KinematicModelV1Schema.parse(JSON.parse(JSON.stringify(parsed))), parsed, `${type} round-trip`);
  }
  const optionalMassModel = { ...baseModel(), bodies: [body('ground', 'ground'), { ...body('moving'), massProperties: { massKg: 1.2, inertiaKgM2: [0.1, 0.1, 0.1, 0, 0, 0] } }] };
  assert.equal(KinematicModelV1Schema.safeParse(optionalMassModel).success, true, 'optional mass and inertia accepted');
});

test('normalized joint table exposes independent DOF and allowed motion components', () => {
  const expected = {
    fixed: 0, revolute: 1, prismatic: 1, helical: 1, cylindrical: 2, spherical: 3, universal: 2,
    planarPair: 3, lineContactRectilinear: 4, lineContactSphereCylinder: 4, pointContactSpherePlane: 5,
    planarRevolute: 1, planarPrismatic: 1, planarPointContact: 2,
  };
  for (const [type, dof] of Object.entries(expected)) {
    const freedom = jointFreedomForMode(type, 'spatial');
    assert.equal(freedom.independentDof, dof, type);
    assert.ok(Array.isArray(freedom.allowedComponents), type);
  }
  assert.equal(jointFreedomForMode('fixed', 'spatial').allowedComponents.length, 0);
});

test('validator rejects broken topology, wrong grounds, invalid endpoints and non-normalized axes', () => {
  const valid = baseModel();
  assert.equal(validateKinematicModel(valid).ok, true);
  assert.equal(validateKinematicModel({ ...valid, joints: [] }).ok, false, 'isolated moving body rejected');
  assert.equal(validateKinematicModel({ ...valid, bodies: [body('ground', 'ground'), body('other', 'ground')], joints: [{ ...valid.joints[0], bodyBId: 'other' }] }).ok, false, 'two grounds rejected');
  assert.equal(validateKinematicModel({ ...valid, joints: [{ ...valid.joints[0], bodyBId: 'missing' }] }).ok, false, 'unknown endpoint rejected');
  assert.equal(validateKinematicModel({ ...valid, joints: [{ ...valid.joints[0], bodyBId: 'ground' }] }).ok, false, 'identical endpoints rejected');
  assert.equal(validateKinematicModel({ ...valid, joints: [{ ...valid.joints[0], type: 'not-a-joint' }] }).ok, false, 'unsupported joint type rejected');
  assert.equal(validateKinematicModel({ ...valid, joints: [valid.joints[0], { ...valid.joints[0], bodyBId: 'moving' }] }).ok, false, 'duplicate joint ID rejected');
  assert.equal(validateKinematicModel({ ...valid, joints: [{ ...valid.joints[0], axis: [0, 0, 0] }] }).ok, false, 'zero axis rejected');
  assert.equal(validateKinematicModel({ ...valid, joints: [{ ...valid.joints[0], axis: [0, 0, 2] }] }).ok, false, 'non-unit axis rejected');
  assert.equal(validateKinematicModel({ ...valid, bodies: [body('ground', 'ground'), { ...body('moving'), localFrame: { ...frame, yAxis: [1, 0, 0] } }] }).ok, false, 'bad frame rejected');
});

test('planar equivalents are limited to planar models; a screw counts as one coupled independent DOF', () => {
  const planarPivot = baseModel('planar');
  assert.equal(KinematicModelV1Schema.safeParse(planarPivot).success, true);
  for (const [type, dof] of [['planarRevolute', 1], ['planarPrismatic', 1], ['planarPointContact', 2]]) {
    const planar = { ...planarPivot, joints: [constructJoint(type)] };
    assert.equal(KinematicModelV1Schema.safeParse(planar).success, true, type);
    assert.equal(jointFreedomForMode(type, 'planar').independentDof, dof);
  }
  const invalidPlanar = { ...planarPivot, joints: [constructJoint('spherical')] };
  assert.equal(KinematicModelV1Schema.safeParse(invalidPlanar).success, false);
  const screw = { ...baseModel(), joints: [constructJoint('helical')] };
  assert.equal(estimateMobility(screw).jointDegreesOfFreedom, 1);
  assert.equal(jointFreedomForMode('helical', 'spatial').coupling, 'helical-rotation-translation');
  assert.equal(jointFreedomForMode('helical', 'spatial').allowedComponents.length, 2);
  assert.equal(KinematicModelV1Schema.safeParse({ ...screw, joints: [{ ...screw.joints[0], pitchMmPerTurn: undefined }] }).success, false);
});

test('Gruebler result is labelled as an estimate and does not invent useful/internal mobility or hyperstaticity', () => {
  const openChain = {
    schemaVersion: 1, id: 'open-chain', name: 'Open chain', mode: 'planar', groundBodyId: 'B0',
    bodies: [body('B0', 'ground'), body('B1'), body('B2')],
    joints: [0, 1].map((index) => ({ id: `J${index}`, name: `J${index}`, type: 'planarRevolute', bodyAId: `B${index}`, bodyBId: `B${index + 1}`, applicationPoint: [0, 0, 0], axis: [0, 0, 1] })),
    actuators: [], referenceFrames: [], dimensions: [], motions: [], metadata: {},
  };
  assert.equal(estimateMobility(openChain).cyclomaticNumber, 0);
  assert.equal(estimateMobility(openChain).grueblerMobilityEstimate, 2);
  const planarFourBar = {
    schemaVersion: 1, id: 'fourbar', name: 'Four bar', mode: 'planar', groundBodyId: 'B0',
    bodies: [body('B0', 'ground'), body('B1'), body('B2'), body('B3')],
    joints: [0, 1, 2, 3].map((index) => ({ id: `J${index}`, name: `J${index}`, type: 'planarRevolute', bodyAId: `B${index}`, bodyBId: `B${(index + 1) % 4}`, applicationPoint: [0, 0, 0], axis: [0, 0, 1] })),
    actuators: [], referenceFrames: [], dimensions: [], motions: [], metadata: {},
  };
  const estimate = estimateMobility(planarFourBar);
  assert.equal(estimate.cyclomaticNumber, 1);
  assert.equal(estimate.grueblerMobilityEstimate, 1);
  assert.equal(estimate.usefulMobility, null);
  assert.equal(estimate.internalMobility, null);
  assert.equal(estimate.hyperstaticity, null);
  assert.ok(estimate.explanation.some((line) => /rang/.test(line)));
});

test('actuator, dimensions and motion references are validated against the same model IDs', () => {
  const valid = baseModel();
  valid.actuators = [{ id: 'M1', name: 'Motor', type: 'rotaryMotor', jointId: 'J1', coordinate: 'rotation', parameters: { maxTorqueNm: 10 } }];
  valid.dimensions = [{ id: 'D1', name: 'Crank radius', value: 0.04, unit: 'm', minimum: 0, bodyIds: ['moving'], jointId: 'J1' }];
  valid.motions = [{ id: 'IN1', name: 'Input angle', role: 'input', jointId: 'J1', coordinate: 'rotation', value: 0, unit: 'rad' }];
  assert.equal(validateKinematicModel(valid).ok, true);
  assert.equal(validateKinematicModel({ ...valid, actuators: [{ ...valid.actuators[0], jointId: 'missing' }] }).ok, false);
  assert.equal(validateKinematicModel({ ...valid, dimensions: [{ ...valid.dimensions[0], bodyIds: ['missing'] }] }).ok, false);
  assert.equal(validateKinematicModel({ ...valid, motions: [{ ...valid.motions[0], jointId: 'missing' }] }).ok, false);
});

test('MechaProject v0 migration preserves IDs and rejects compound joints without a defined v1 kinematic model', () => {
  const legacy = {
    id: 'legacy-01', name: 'Legacy pair', solids: [{ id: 'S0', name: 'Ground', isGround: true }, { id: 'S1', name: 'Crank' }],
    joints: [{ id: 'L01', name: 'O', type: 'pivot', solid1: 'S0', solid2: 'S1', axis: 'z', position: { x: 0, y: 0, z: 0 } }],
  };
  const migrated = migrateMechaProjectV0(legacy);
  assert.equal(migrated.schemaVersion, 1);
  assert.equal(migrated.bodies[0].id, 'S0');
  assert.equal(migrated.joints[0].id, 'L01');
  assert.equal(migrated.joints[0].type, 'revolute');
  assert.deepEqual(migrateMechaProjectV0(legacy), migrated);
  assert.throws(() => migrateMechaProjectV0({ ...legacy, joints: [{ ...legacy.joints[0], type: 'engrenage' }] }), /Migration refusée/);
});
