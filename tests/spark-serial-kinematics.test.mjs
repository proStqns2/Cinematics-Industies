import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'vite';

async function withSparkEngine(run) {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const { generateSparkMechanism } = await vite.ssrLoadModule('/src/engine/sparkGenerator.ts');
    const { solveKinematics } = await vite.ssrLoadModule('/src/engine/kinematicEngine.ts');
    const { computeMechanicalAnalysis } = await vite.ssrLoadModule('/src/utils/mechanicalCalc.ts');
    await run({ generateSparkMechanism, solveKinematics, computeMechanicalAnalysis });
  } finally {
    await vite.close();
  }
}

function close(actual, expected, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
}

test('offline 2R request produces an exact independent-joint FK model with conserved lengths', async () => {
  await withSparkEngine(async ({ generateSparkMechanism, solveKinematics, computeMechanicalAnalysis }) => {
    const { project, mode } = await generateSparkMechanism(
      'Bras articulé 2R avec 2 liaisons pivot',
      { apiKey: '', model: 'offline' },
      { level: 'cpge', preferIsostatic: true },
    );
    assert.equal(mode, 'local');
    assert.equal(project.kinematics.preset, 'serial-2r');
    assert.deepEqual(project.solids.map((solid) => solid.id), ['S0', 'S1', 'S2']);
    assert.deepEqual(project.joints.map((joint) => joint.type), ['pivot', 'pivot']);
    assert.equal(project.kinematics.additionalInputParams.length, 1);
    const analysis = computeMechanicalAnalysis(project);
    assert.equal(analysis.gamma, 0);
    assert.equal(analysis.Ic, 2);
    assert.equal(analysis.mu, 2);
    assert.equal(analysis.h, 0);

    for (const [shoulder, elbow] of [[0, 0], [45, 35], [90, -20], [135, 70]]) {
      const snapshot = solveKinematics(project, shoulder, { theta2: elbow });
      assert.equal(snapshot.validation.status, 'exact');
      assert.ok(snapshot.validation.residualMm < 1e-8);
      assert.equal(snapshot.segments.length, 2);
      close(Math.hypot(snapshot.segments[0].p2.x - snapshot.segments[0].p1.x, snapshot.segments[0].p2.y - snapshot.segments[0].p1.y), 95);
      close(Math.hypot(snapshot.segments[1].p2.x - snapshot.segments[1].p1.x, snapshot.segments[1].p2.y - snapshot.segments[1].p1.y), 78);
      const theta1 = shoulder * Math.PI / 180;
      const theta2 = elbow * Math.PI / 180;
      const elbowPosition = { x: -60 + 95 * Math.cos(theta1), y: 95 * Math.sin(theta1) };
      close(snapshot.joints[1].pos.x, elbowPosition.x);
      close(snapshot.joints[1].pos.y, elbowPosition.y);
      close(snapshot.endEffector.x, elbowPosition.x + 78 * Math.cos(theta1 + theta2));
      close(snapshot.endEffector.y, elbowPosition.y + 78 * Math.sin(theta1 + theta2));
      assert.ok(snapshot.validation.assumptions.some((line) => /Chaîne ouverte/.test(line)));
    }
  });
});

test('offline 3R request exposes all three joint coordinates and exact link geometry', async () => {
  await withSparkEngine(async ({ generateSparkMechanism, solveKinematics, computeMechanicalAnalysis }) => {
    const { project } = await generateSparkMechanism(
      'Bras articulé 3R avec 3 liaisons pivot',
      { apiKey: '', model: 'offline' },
      { level: 'cpge', preferIsostatic: true },
    );
    assert.equal(project.kinematics.preset, 'serial-3r');
    assert.equal(project.joints.length, 3);
    assert.equal(project.kinematics.additionalInputParams.length, 2);
    assert.equal(computeMechanicalAnalysis(project).mu, 3);
    const snapshot = solveKinematics(project, 30, { theta2: 20, theta3: -30 });
    assert.equal(snapshot.validation.status, 'exact');
    assert.ok(snapshot.validation.residualMm < 1e-8);
    assert.deepEqual(snapshot.segments.map((segment) => segment.solidId), ['S1', 'S2', 'S3']);
    [95, 78, 46].forEach((length, index) => {
      const segment = snapshot.segments[index];
      close(Math.hypot(segment.p2.x - segment.p1.x, segment.p2.y - segment.p1.y, segment.p2.z - segment.p1.z), length);
    });
  });
});

test('inconsistent serial dimensions fail closed instead of rendering invented exact geometry', async () => {
  await withSparkEngine(async ({ generateSparkMechanism, solveKinematics }) => {
    const { project } = await generateSparkMechanism(
      'Bras articulé 2R avec 2 liaisons pivot',
      { apiKey: '', model: 'offline' },
      { level: 'cpge', preferIsostatic: true },
    );
    const invalid = {
      ...project,
      kinematics: { ...project.kinematics, dimensions: { ...project.kinematics.dimensions, L1: 94 } },
    };
    const snapshot = solveKinematics(invalid, 25);
    assert.equal(snapshot.validation.status, 'unsupported');
    assert.match(snapshot.validation.errors[0], /Dimension L1 incompatible/);
    assert.equal(snapshot.joints.length, 0);
    assert.equal(snapshot.segments.length, 0);
  });
});

test('unsupported spatial arm fallback reports structural mobility and approximate solving honestly', async () => {
  await withSparkEngine(async ({ generateSparkMechanism, solveKinematics, computeMechanicalAnalysis }) => {
    const { project } = await generateSparkMechanism(
      'Bras robot SCARA à 2 articulations rotoïdes verticales et 1 axe hélicoïdal',
      { apiKey: '', model: 'offline' },
      { level: 'cpge', preferIsostatic: true },
    );
    assert.equal(project.mu, 4);
    assert.equal(computeMechanicalAnalysis(project).h, 0);
    assert.match(project.pedagogicalNotes, /Simulation générique non exacte/);
    const snapshot = solveKinematics(project, 25);
    assert.equal(snapshot.validation.status, 'approximate');
    assert.match(snapshot.validation.assumptions.join(' '), /pas une preuve de fermeture/);
  });
});

test('inaccessible 4R closure returns an empty invalid snapshot with its measured residual', async () => {
  await withSparkEngine(async ({ generateSparkMechanism, solveKinematics }) => {
    const { project } = await generateSparkMechanism(
      'Quadrilatère articulé 4 barres',
      { apiKey: '', model: 'offline' },
      { level: 'cpge', preferIsostatic: true },
    );
    const invalid = {
      ...project,
      bddBlocks: [],
      kinematics: {
        ...project.kinematics,
        dimensions: { a: 46, b: 20, c: 20, d: 150 },
      },
    };
    const snapshot = solveKinematics(invalid, 0);
    assert.equal(snapshot.validation.status, 'invalid');
    assert.equal(snapshot.validation.solver, 'planar-four-bar-closure');
    assert.ok(Number.isFinite(snapshot.validation.residualMm));
    assert.ok(snapshot.validation.residualMm > 0);
    assert.equal(snapshot.joints.length, 0);
    assert.equal(snapshot.segments.length, 0);
    assert.match(snapshot.validation.errors[0], /inaccessible/);
  });
});

test('slider-crank never silently repairs a too-short declared rod', async () => {
  await withSparkEngine(async ({ generateSparkMechanism, solveKinematics }) => {
    const { project } = await generateSparkMechanism(
      'Bielle manivelle avec piston',
      { apiKey: '', model: 'offline' },
      { level: 'cpge', preferIsostatic: true },
    );
    const invalid = {
      ...project,
      bddBlocks: [],
      kinematics: {
        ...project.kinematics,
        dimensions: { ...project.kinematics.dimensions, R: 120, L: 60 },
      },
    };
    const snapshot = solveKinematics(invalid, 90);
    assert.equal(snapshot.validation.status, 'invalid');
    assert.equal(snapshot.validation.residualMm, Number.POSITIVE_INFINITY);
    assert.equal(snapshot.joints.length, 0);
    assert.equal(snapshot.segments.length, 0);
    assert.equal(snapshot.telemetry[0].value, 'INVALIDE');
    assert.match(snapshot.validation.errors[0], /plus longue/);
  });
});

test('inferred slider-crank reports an inaccessible intersection instead of exact FK', async () => {
  await withSparkEngine(async ({ generateSparkMechanism, solveKinematics }) => {
    const { project } = await generateSparkMechanism(
      'Bielle manivelle avec piston',
      { apiKey: '', model: 'offline' },
      { level: 'cpge', preferIsostatic: true },
    );
    const inferred = {
      ...project,
      kinematics: { ...project.kinematics, preset: 'generic' },
      joints: project.joints.map((joint) => {
        if (joint.id === 'L01') return { ...joint, position: { x: 0, y: 0, z: 0 } };
        if (joint.id === 'L12') return { ...joint, position: { x: 60, y: 0, z: 0 } };
        if (joint.id === 'L23' || joint.id === 'L30') {
          return { ...joint, position: { x: 100, y: 0, z: 0 } };
        }
        return joint;
      }),
    };
    const inaccessible = solveKinematics(inferred, 90);
    assert.equal(inaccessible.validation.status, 'invalid');
    assert.equal(inaccessible.validation.solver, 'inferred-slider-crank-closure');
    assert.equal(inaccessible.validation.residualMm, Number.POSITIVE_INFINITY);
    assert.equal(inaccessible.joints.length, 0);

    const reachable = solveKinematics(inferred, 0);
    assert.equal(reachable.validation.status, 'approximate');
    assert.ok(reachable.validation.residualMm < 1e-5);
    assert.equal(reachable.joints.length, 4);
  });
});

test('non-planar serial geometry is rejected rather than labelled exact', async () => {
  await withSparkEngine(async ({ generateSparkMechanism, solveKinematics }) => {
    const { project } = await generateSparkMechanism(
      'Bras articulé 2R avec 2 liaisons pivot',
      { apiKey: '', model: 'offline' },
      { level: 'cpge', preferIsostatic: true },
    );
    const invalid = {
      ...project,
      joints: project.joints.map((joint) =>
        joint.id === 'L12' ? { ...joint, position: { ...joint.position, z: 12 } } : joint,
      ),
      kinematics: {
        ...project.kinematics,
        segments: project.kinematics.segments.map((segment) => {
          if (segment.solidId === 'S1') {
            return { ...segment, to: { ...segment.to, z: 12 } };
          }
          if (segment.solidId === 'S2') {
            return {
              ...segment,
              from: { ...segment.from, z: 12 },
              to: { ...segment.to, z: 12 },
            };
          }
          return segment;
        }),
      },
    };
    const snapshot = solveKinematics(invalid, 25);
    assert.equal(snapshot.validation.status, 'unsupported');
    assert.equal(snapshot.validation.residualMm, Number.POSITIVE_INFINITY);
    assert.match(snapshot.validation.errors[0], /coplanaires|plan XY/);
    assert.equal(snapshot.joints.length, 0);
  });
});

test('spatial closed-loop templates remain approximate projections', async () => {
  await withSparkEngine(async ({ generateSparkMechanism, solveKinematics }) => {
    const options = { level: 'cpge', preferIsostatic: true };
    const config = { apiKey: '', model: 'offline' };
    const fourBar = await generateSparkMechanism('Quadrilatère articulé 4 barres', config, options);
    const slider = await generateSparkMechanism('Bielle manivelle avec piston', config, options);
    const fourBarSnapshot = solveKinematics(fourBar.project, 0);
    const sliderSnapshot = solveKinematics(slider.project, 0);
    assert.equal(fourBarSnapshot.validation.status, 'approximate');
    assert.equal(sliderSnapshot.validation.status, 'approximate');
    assert.ok(fourBarSnapshot.validation.assumptions.some((line) => /pivot plan/.test(line)));
    assert.ok(sliderSnapshot.validation.assumptions.some((line) => /glissière plane/.test(line)));
  });
});

test('a validated planar 4R closure is still not labelled exact outside serial chains', async () => {
  await withSparkEngine(async ({ generateSparkMechanism, solveKinematics }) => {
    const { project } = await generateSparkMechanism(
      'Quadrilatère articulé 4 barres',
      { apiKey: '', model: 'offline' },
      { level: 'cpge', preferIsostatic: true },
    );
    const posed = solveKinematics(project, 0);
    const posedPoint = (id) => {
      const point = posed.joints.find((joint) => joint.id === id).pos;
      return { x: point.x, y: point.y, z: 0 };
    };
    const O = { x: 0, y: 0, z: 0 };
    const A = posedPoint('L12');
    const B = posedPoint('L23');
    const D = { x: 150, y: 0, z: 0 };
    const planar = JSON.parse(JSON.stringify(project));
    planar.joints = planar.joints.map((joint) => ({
      ...joint,
      type: 'pivot',
      axis: 'z',
      ddl: 1,
      dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 },
      position: joint.id === 'L01' ? O : joint.id === 'L12' ? A : joint.id === 'L23' ? B : D,
    }));
    planar.kinematics.dimensions = { a: 46, b: 135, c: 96, d: 150 };
    planar.kinematics.segments = [
      { solidId: 'S0', from: O, to: D, kind: 'ground' },
      { solidId: 'S1', from: O, to: A, kind: 'bar' },
      { solidId: 'S2', from: A, to: B, kind: 'bar' },
      { solidId: 'S3', from: D, to: B, kind: 'bar' },
    ];
    const snapshot = solveKinematics(planar, 0);
    assert.equal(snapshot.validation.status, 'approximate');
    assert.ok(snapshot.validation.residualMm < 1e-5);
    assert.ok(snapshot.validation.assumptions.some((line) => /statut exact réservé/.test(line)));
    assert.equal(snapshot.joints.length, 4);
  });
});
