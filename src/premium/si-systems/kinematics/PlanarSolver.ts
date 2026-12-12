export interface FourBarGeometry {
  groundMm: number;
  crankMm: number;
  couplerMm: number;
  rockerMm: number;
}
export interface FourBarPose { inputAngleRad: number; couplerAngleRad: number; rockerAngleRad: number; residualMm: number; iterations: number }

function norm(values: number[]): number { return Math.hypot(...values); }
function solve2x2(a: number, b: number, c: number, d: number, x: number, y: number): [number, number] | null {
  const determinant = a * d - b * c;
  if (Math.abs(determinant) < 1e-12) return null;
  return [(d * x - b * y) / determinant, (-c * x + a * y) / determinant];
}

/** Newton–Raphson closure for a planar four-bar linkage (lengths in mm, angles in radians). */
export function solveFourBar(geometry: FourBarGeometry, inputAngleRad: number, initial?: [number, number]): FourBarPose {
  const { groundMm: d, crankMm: a, couplerMm: b, rockerMm: c } = geometry;
  if (![d, a, b, c, inputAngleRad].every(Number.isFinite) || Math.min(d, a, b, c) <= 0) throw new Error('Les longueurs du quadrilatère doivent être finies et positives.');
  const reachMin = Math.max(0, Math.max(a, b, c, d) * 2 - (a + b + c + d));
  if (reachMin > 1e-9) throw new Error('Géométrie de quadrilatère impossible : inégalité polygonale non satisfaite.');
  const f = (q: number[]): [number, number] => [
    a * Math.cos(inputAngleRad) + b * Math.cos(q[0]) - d - c * Math.cos(q[1]),
    a * Math.sin(inputAngleRad) + b * Math.sin(q[0]) - c * Math.sin(q[1]),
  ];
  let q = initial ? [...initial] : [inputAngleRad + Math.PI / 3, Math.PI - inputAngleRad];
  const epsilon = 1e-6;
  let residual = norm(f(q));
  for (let iteration = 0; iteration < 80; iteration += 1) {
    if (residual < 1e-8) return { inputAngleRad, couplerAngleRad: q[0], rockerAngleRad: q[1], residualMm: residual, iterations: iteration };
    const r = f(q);
    const q0p = [...q]; q0p[0] += epsilon;
    const q0m = [...q]; q0m[0] -= epsilon;
    const q1p = [...q]; q1p[1] += epsilon;
    const q1m = [...q]; q1m[1] -= epsilon;
    const j00 = (f(q0p)[0] - f(q0m)[0]) / (2 * epsilon);
    const j10 = (f(q0p)[1] - f(q0m)[1]) / (2 * epsilon);
    const j01 = (f(q1p)[0] - f(q1m)[0]) / (2 * epsilon);
    const j11 = (f(q1p)[1] - f(q1m)[1]) / (2 * epsilon);
    const delta = solve2x2(j00, j01, j10, j11, -r[0], -r[1]);
    if (!delta) throw new Error('Singularité du solveur : jacobienne de fermeture non inversible.');
    let scale = 1;
    let next = [q[0] + delta[0], q[1] + delta[1]];
    let nextResidual = norm(f(next));
    while (nextResidual >= residual && scale > 1 / 128) {
      scale /= 2;
      next = [q[0] + delta[0] * scale, q[1] + delta[1] * scale];
      nextResidual = norm(f(next));
    }
    q = next;
    residual = nextResidual;
  }
  throw new Error(`La boucle n’a pas convergé (résidu ${residual.toExponential(2)} mm). Essayez une autre configuration initiale ou éloignez le mécanisme d’une singularité.`);
}

export interface FourBarSample extends FourBarPose { timeSec: number; outputDeg: number; outputVelocityDegSec: number; outputAccelerationDegSec2: number }
export function sampleFourBar(geometry: FourBarGeometry, durationSec: number, angularSpeedRadSec: number, samples = 181): FourBarSample[] {
  if (!Number.isFinite(durationSec) || durationSec <= 0 || !Number.isFinite(angularSpeedRadSec) || samples < 3 || samples > 5000) throw new Error('Paramètres de simulation invalides.');
  const poses: FourBarPose[] = [];
  let previous: [number, number] | undefined;
  for (let index = 0; index < samples; index += 1) {
    const timeSec = durationSec * index / (samples - 1);
    const pose = solveFourBar(geometry, angularSpeedRadSec * timeSec, previous);
    poses.push(pose);
    previous = [pose.couplerAngleRad, pose.rockerAngleRad];
  }
  const dt = durationSec / (samples - 1);
  return poses.map((pose, index) => {
    const before = poses[Math.max(0, index - 1)].rockerAngleRad;
    const after = poses[Math.min(samples - 1, index + 1)].rockerAngleRad;
    const velocity = (after - before) / (index === 0 || index === samples - 1 ? dt : 2 * dt);
    const vBefore = index === 0 ? velocity : (pose.rockerAngleRad - before) / dt;
    const vAfter = index === samples - 1 ? velocity : (after - pose.rockerAngleRad) / dt;
    const acceleration = index === 0 || index === samples - 1 ? 0 : (vAfter - vBefore) / dt;
    return {
      ...pose, timeSec: durationSec * index / (samples - 1),
      outputDeg: pose.rockerAngleRad * 180 / Math.PI,
      outputVelocityDegSec: velocity * 180 / Math.PI,
      outputAccelerationDegSec2: acceleration * 180 / Math.PI,
    };
  });
}

export function fourBarCsv(samples: FourBarSample[]): string {
  return ['time_s,input_rad,coupler_rad,rocker_rad,rocker_deg,rocker_velocity_deg_s,rocker_acceleration_deg_s2,residual_mm',
    ...samples.map((s) => [s.timeSec, s.inputAngleRad, s.couplerAngleRad, s.rockerAngleRad, s.outputDeg, s.outputVelocityDegSec, s.outputAccelerationDegSec2, s.residualMm].map((v) => Number(v.toPrecision(9))).join(',')),
  ].join('\n');
}
