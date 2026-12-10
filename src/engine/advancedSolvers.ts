import type { JointType, MechaProject, Vec3 } from '../types/mecha';
import type {
  KinematicSnapshot,
  RenderedJoint,
  RenderedPolygon,
  RenderedSegment,
  RenderedTrajectory,
  RenderedVector,
} from './kinematicEngine';

function jt(project: MechaProject, id: string, fallback: JointType): JointType {
  return project.joints.find((j) => j.id === id)?.type ?? fallback;
}

function jAssumed(project: MechaProject, id: string): boolean {
  return Boolean(project.joints.find((j) => j.id === id)?.isAssumed);
}

function buildHelicalSpringSegments(
  idPrefix: string,
  solidId: string,
  pStart: Vec3,
  pEnd: Vec3,
  coils: number,
  radius: number
): RenderedSegment[] {
  const dx = pEnd.x - pStart.x;
  const dy = pEnd.y - pStart.y;
  const len = Math.max(1e-3, Math.hypot(dx, dy));
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const margin = Math.min(8, len * 0.14);
  const bodyLen = Math.max(4, len - 2 * margin);
  const pts: Vec3[] = [
    pStart,
    { x: pStart.x + ux * margin, y: pStart.y + uy * margin, z: 0 },
  ];
  const steps = coils * 2;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const side = i % 2 === 0 ? 1 : -1;
    pts.push({
      x: pStart.x + ux * (margin + t * bodyLen) + nx * side * radius,
      y: pStart.y + uy * (margin + t * bodyLen) + ny * side * radius,
      z: side * 3,
    });
  }
  pts.push({ x: pEnd.x - ux * margin, y: pEnd.y - uy * margin, z: 0 });
  pts.push(pEnd);

  const segs: RenderedSegment[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    segs.push({
      id: `${idPrefix}-${i}`,
      solidId,
      p1: pts[i],
      p2: pts[i + 1],
      kind: 'bar',
      width: 2.2,
    });
  }
  return segs;
}

/* ============================================================================
 * 5. GENEVA DRIVE (CROIX DE MALTE 4 ENCOCHES) — Exact intermittent kinematics
 * ========================================================================== */
export function solveGenevaDrive(project: MechaProject, thetaDeg: number): KinematicSnapshot {
  const slots = Math.max(3, Math.round(project.kinematics.dimensions.slots ?? 4));
  const R = project.kinematics.dimensions.crankR ?? 58; // Driver pin radius
  const halfAngle = Math.PI / slots; // pi/4 = 45 deg for 4 slots
  const d = R / Math.sin(halfAngle); // Exact center distance = R * sqrt(2) ≈ 82
  const wheelR = Math.sqrt(Math.max(100, d * d - R * R)) + 11; // Outer Maltese wheel radius
  const lockR = d - wheelR + 12; // Locking disc crescent radius

  const O1: Vec3 = { x: -d * 0.52, y: 0, z: 0 }; // Driver center
  const O2: Vec3 = { x: d * 0.48, y: 0, z: 0 }; // Geneva wheel center

  // Continuous accumulated rotation over turns
  const totalRad = (thetaDeg * Math.PI) / 180;
  const fullTurns = Math.floor((thetaDeg + 180) / 360);
  const localDeg = ((((thetaDeg + 180) % 360) + 360) % 360) - 180; // [-180, +180)
  const alpha = (localDeg * Math.PI) / 180; // 0 = pin pointing straight at O2!
  const engageLimit = Math.PI / 2 - halfAngle; // 45 deg for 4 slots

  let betaLocal = 0;
  let engaged = false;
  let omegaRatio = 0;
  const stepPerTurn = (2 * Math.PI) / slots; // 90 deg per turn

  if (Math.abs(alpha) <= engageLimit) {
    engaged = true;
    const sinA = Math.sin(alpha);
    const cosA = Math.cos(alpha);
    const ratio = R / d; // sin(pi/n)
    // Opposite rotation of driven wheel
    betaLocal = -Math.atan2(ratio * sinA, 1 - ratio * cosA);
    const denom = 1 - 2 * ratio * cosA + ratio * ratio;
    omegaRatio = -(ratio * (cosA - ratio)) / Math.max(0.05, denom);
  } else if (alpha > engageLimit) {
    betaLocal = -halfAngle;
  } else {
    betaLocal = halfAngle;
  }

  const wheelAngle = -(fullTurns * stepPerTurn) + betaLocal;

  // Driver pin P position
  const P: Vec3 = {
    x: O1.x + R * Math.cos(totalRad),
    y: O1.y + R * Math.sin(totalRad),
    z: 4,
  };

  // Build driver crank disc polygon
  const driverDisc: Vec3[] = [];
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    driverDisc.push({
      x: O1.x + (R + 10) * Math.cos(a),
      y: O1.y + (R + 10) * Math.sin(a),
      z: -6,
    });
  }

  // Build raised locking crescent on driver S1 (on the opposite side of pin P)
  const lockCrescent: Vec3[] = [];
  const cresSpan = Math.PI - engageLimit - 0.12;
  for (let i = 0; i <= 24; i++) {
    const a = totalRad + Math.PI - cresSpan + (i / 24) * 2 * cresSpan;
    lockCrescent.push({
      x: O1.x + lockR * Math.cos(a),
      y: O1.y + lockR * Math.sin(a),
      z: -2,
    });
  }
  lockCrescent.push({ x: O1.x, y: O1.y, z: -2 });

  // Build crisp 4-slot Maltese cross wheel polygon (S2)
  const slotDepth = d - R - 8; // inner slot radius from O2
  const slotHalfW = 7.2;
  const crossPts: Vec3[] = [];
  for (let s = 0; s < slots; s++) {
    // Each slot points at angle wheelAngle + pi + s * stepPerTurn
    const baseA = wheelAngle + Math.PI + s * stepPerTurn;
    const dOuter = Math.asin(Math.min(0.45, slotHalfW / wheelR));
    const dInner = Math.asin(Math.min(0.65, slotHalfW / Math.max(14, slotDepth)));
    // Enter slot left edge -> slot bottom -> exit slot right edge
    crossPts.push({
      x: O2.x + wheelR * Math.cos(baseA - dOuter),
      y: O2.y + wheelR * Math.sin(baseA - dOuter),
      z: 0,
    });
    crossPts.push({
      x: O2.x + slotDepth * Math.cos(baseA - dInner),
      y: O2.y + slotDepth * Math.sin(baseA - dInner),
      z: 0,
    });
    crossPts.push({
      x: O2.x + slotDepth * Math.cos(baseA + dInner),
      y: O2.y + slotDepth * Math.sin(baseA + dInner),
      z: 0,
    });
    crossPts.push({
      x: O2.x + wheelR * Math.cos(baseA + dOuter),
      y: O2.y + wheelR * Math.sin(baseA + dOuter),
      z: 0,
    });
    // Outer petal arc with subtle concave locking scallop to next slot
    const nextBase = baseA + stepPerTurn - dOuter;
    const arcStart = baseA + dOuter;
    const midArc = (arcStart + nextBase) / 2;
    const samples = 10;
    for (let k = 1; k < samples; k++) {
      const f = k / samples;
      const ang = arcStart + f * (nextBase - arcStart);
      const scallop = Math.cos(((ang - midArc) / ((nextBase - arcStart) * 0.5)) * (Math.PI / 2));
      const rad = wheelR - Math.max(0, scallop) * 14;
      crossPts.push({
        x: O2.x + rad * Math.cos(ang),
        y: O2.y + rad * Math.sin(ang),
        z: 0,
      });
    }
  }

  // Reference marker spoke on slot 0 to clearly highlight quarter-turn indexing
  const indexTip: Vec3 = {
    x: O2.x + (wheelR - 6) * Math.cos(wheelAngle + Math.PI + halfAngle),
    y: O2.y + (wheelR - 6) * Math.sin(wheelAngle + Math.PI + halfAngle),
    z: 3,
  };

  // Pin trajectory circle & wheel marker circle
  const pinTraj: Vec3[] = [];
  const wheelTraj: Vec3[] = [];
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    pinTraj.push({ x: O1.x + R * Math.cos(a), y: O1.y + R * Math.sin(a), z: 0 });
    wheelTraj.push({ x: O2.x + (wheelR - 6) * Math.cos(a), y: O2.y + (wheelR - 6) * Math.sin(a), z: 0 });
  }

  const segments: RenderedSegment[] = [
    // Frame axis & support line S0
    { id: 'gd-axis', solidId: 'S0', p1: { x: O1.x - R - 26, y: 0, z: 0 }, p2: { x: O2.x + wheelR + 22, y: 0, z: 0 }, kind: 'dashed' },
    { id: 'gd-frame', solidId: 'S0', p1: { x: O1.x, y: -74, z: -8 }, p2: { x: O2.x, y: -74, z: -8 }, kind: 'ground-hatched', width: 3.5 },
    { id: 'gd-st1', solidId: 'S0', p1: { x: O1.x, y: -74, z: -8 }, p2: { x: O1.x, y: 0, z: -8 }, kind: 'rail' },
    { id: 'gd-st2', solidId: 'S0', p1: { x: O2.x, y: -74, z: -8 }, p2: { x: O2.x, y: 0, z: -8 }, kind: 'rail' },
    // Driver crank arm S1
    { id: 'gd-crank', solidId: 'S1', p1: O1, p2: P, kind: 'thick', width: 6, label: `R = ${R}` },
    // 3D pin peg
    { id: 'gd-pin3d', solidId: 'S1', p1: { x: P.x, y: P.y, z: -6 }, p2: { x: P.x, y: P.y, z: 9 }, kind: 'bar', width: 4 },
    // Indexation indicator spoke on S2
    { id: 'gd-spoke', solidId: 'S2', p1: O2, p2: indexTip, kind: 'thick', width: 4.5 },
  ];

  // Add subtle slot radial centerlines on S2
  for (let s = 0; s < slots; s++) {
    const ba = wheelAngle + Math.PI + s * stepPerTurn;
    segments.push({
      id: `gd-slot-${s}`,
      solidId: 'S2',
      p1: { x: O2.x + slotDepth * Math.cos(ba), y: O2.y + slotDepth * Math.sin(ba), z: 1 },
      p2: { x: O2.x + wheelR * Math.cos(ba), y: O2.y + wheelR * Math.sin(ba), z: 1 },
      kind: 'dashed',
    });
  }

  const polygons: RenderedPolygon[] = [
    { id: 'gd-disc', solidId: 'S1', points: driverDisc, fillOpacity: 0.08, strokeWidth: 1.5, dashed: true },
    { id: 'gd-lock', solidId: 'S1', points: lockCrescent, fillOpacity: 0.22, strokeWidth: 1.8 },
    { id: 'gd-cross', solidId: 'S2', points: crossPts, fillOpacity: 0.24, strokeWidth: 2.6 },
  ];

  const vPinLen = 30;
  const vectors: RenderedVector[] = [
    {
      id: 'v-pin',
      origin: P,
      dir: { x: -Math.sin(totalRad) * vPinLen, y: Math.cos(totalRad) * vPinLen, z: 0 },
      label: 'V(P∈S1)',
      kind: 'velocity',
      solidId: 'S1',
    },
  ];
  if (engaged && Math.abs(omegaRatio) > 0.08) {
    const wDir = Math.sign(omegaRatio);
    const tangA = wheelAngle + Math.PI + halfAngle + wDir * (Math.PI / 2);
    const mag = Math.min(42, Math.abs(omegaRatio) * 18);
    vectors.push({
      id: 'v-wheel',
      origin: indexTip,
      dir: { x: Math.cos(tangA) * mag, y: Math.sin(tangA) * mag, z: 0 },
      label: `ω₂=${omegaRatio.toFixed(1)}ω₁`,
      kind: 'velocity',
      solidId: 'S2',
    });
  }

  const joints: RenderedJoint[] = [
    { id: 'L01', type: jt(project, 'L01', 'pivot'), solid1: 'S0', solid2: 'S1', label: 'O₁ (Moteur)', pos: O1, axisVec: { x: 0, y: 0, z: 1 } },
    { id: 'L02', type: jt(project, 'L02', 'pivot'), solid1: 'S0', solid2: 'S2', label: 'O₂ (Croix)', pos: O2, axisVec: { x: 0, y: 0, z: 1 } },
    {
      id: 'L12',
      type: jt(project, 'L12', 'lineaire_rectiligne'),
      solid1: 'S1',
      solid2: 'S2',
      label: engaged ? 'P (En prise)' : 'P (Verrouillé)',
      pos: P,
      axisVec: { x: Math.cos(wheelAngle), y: Math.sin(wheelAngle), z: 0 },
      isAssumed: jAssumed(project, 'L12'),
    },
  ];

  const wheelDeg = (((wheelAngle * 180) / Math.PI) % 360 + 360) % 360;
  const ratioPct = Math.round(((2 * engageLimit) / (2 * Math.PI)) * 100);

  return {
    segments,
    polygons,
    gears: [],
    joints,
    vectors,
    frames: [
      { id: 'R0', solidId: 'S0', origin: O1, angleRad: 0, label: 'R₀' },
      { id: 'R2', solidId: 'S2', origin: O2, angleRad: wheelAngle, label: 'R₂' },
    ],
    trajectories: [
      { id: 't-pin', solidId: 'S1', points: pinTraj, color: '#00F5D4', closed: true, label: 'Cercle goupille P' },
      { id: 't-wheel', solidId: 'S2', points: wheelTraj, color: '#F59E0B', closed: true, label: 'Cercle croix' },
    ],
    groundSupports: [
      { pos: { x: O1.x, y: -80, z: 0 }, angleDeg: 0 },
      { pos: { x: O2.x, y: -80, z: 0 }, angleDeg: 0 },
    ],
    telemetry: [
      { label: 'Angle moteur θ', value: `${(((thetaDeg % 360) + 360) % 360).toFixed(0)}`, unit: '°', accent: '#00F5D4' },
      { label: 'Angle croix β', value: `${wheelDeg.toFixed(1)}`, unit: '°', accent: '#F59E0B' },
      { label: 'État phase', value: engaged ? 'INDEX' : 'ARRÊT', unit: `${ratioPct}% cycle`, accent: engaged ? '#10B981' : '#A78BFA' },
      { label: 'Rapport ω₂/ω₁', value: `${omegaRatio.toFixed(2)}`, unit: 'max 2.41', accent: '#F43F5E' },
      { label: 'Entraxe d', value: `${d.toFixed(1)}`, unit: 'mm', accent: '#38BDF8' },
    ],
    worldBounds: { cx: 0, cy: 0, cz: 0, radius: 138 },
  };
}

/* ============================================================================
 * 6. CAM & ROLLER FOLLOWER (CAME + GALET + RESSORT HÉLICOÏDAL DYNAMIQUE)
 * ========================================================================== */
export function solveCamFollower(project: MechaProject, thetaDeg: number): KinematicSnapshot {
  const baseR = project.kinematics.dimensions.baseR ?? 38;
  const lift = project.kinematics.dimensions.lift ?? 30;
  const rollerR = project.kinematics.dimensions.rollerR ?? 10;
  const theta = (thetaDeg * Math.PI) / 180;

  // Smooth asymmetric lobe profile r(phi) where phi=0 is lobe apex
  const camRadius = (phi: number) => {
    const c = Math.cos(phi);
    const lobe = c > 0 ? Math.pow(c, 2.2) : 0;
    const harmonic = 0.12 * (1 + Math.cos(phi));
    return baseR + lift * Math.min(1, lobe * 0.88 + harmonic);
  };

  // At rotation angle theta (CCW), the cam ray pointing straight UP (+Y, angle pi/2) has local angle phi = pi/2 - theta
  const O: Vec3 = { x: 0, y: -38, z: 0 };
  const evalLiftY = (th: number) => {
    const phi = Math.PI / 2 - th;
    return camRadius(phi);
  };

  const rTop = evalLiftY(theta);
  const dth = 0.02;
  const drDth = (evalLiftY(theta + dth) - evalLiftY(theta - dth)) / (2 * dth);
  const d2rDth2 = (evalLiftY(theta + dth) - 2 * rTop + evalLiftY(theta - dth)) / (dth * dth);

  const rollerCenter: Vec3 = { x: 0, y: O.y + rTop + rollerR, z: 0 };
  const contactPt: Vec3 = { x: 0, y: O.y + rTop, z: 0 };
  const stemTopY = rollerCenter.y + 68;
  const springSeatFixedY = O.y + baseR + lift + rollerR + 54;
  const valveCollarY = rollerCenter.y + 20;

  // Build smooth cam polygon
  const camPts: Vec3[] = [];
  for (let i = 0; i <= 72; i++) {
    const phi = (i / 72) * Math.PI * 2;
    const rad = camRadius(phi);
    const worldA = phi + theta;
    camPts.push({
      x: O.x + rad * Math.cos(worldA),
      y: O.y + rad * Math.sin(worldA),
      z: 0,
    });
  }

  // Roller wheel polygon S3
  const rollerPts: Vec3[] = [];
  for (let i = 0; i <= 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    rollerPts.push({
      x: rollerCenter.x + rollerR * Math.cos(a),
      y: rollerCenter.y + rollerR * Math.sin(a),
      z: 2,
    });
  }

  // Dynamic helical compression spring between valveCollarY and springSeatFixedY!
  const springLeft = buildHelicalSpringSegments(
    'spr-l',
    'S2',
    { x: -16, y: valveCollarY, z: 0 },
    { x: -16, y: springSeatFixedY, z: 0 },
    6,
    5.5
  );
  const springRight = buildHelicalSpringSegments(
    'spr-r',
    'S2',
    { x: 16, y: valveCollarY, z: 0 },
    { x: 16, y: springSeatFixedY, z: 0 },
    6,
    5.5
  );

  // Live side displacement diagram s(theta) rendered to the right of the cam!
  const graphX0 = 92;
  const graphW = 92;
  const liftCurve: Vec3[] = [];
  for (let i = 0; i <= 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const s = evalLiftY(a) - baseR;
    liftCurve.push({
      x: graphX0 + (i / 60) * graphW,
      y: O.y + s * 1.45,
      z: 0,
    });
  }
  const normFrac = (((thetaDeg % 360) + 360) % 360) / 360;
  const curS = rTop - baseR;
  const graphCursorX = graphX0 + normFrac * graphW;
  const graphCursorY = O.y + curS * 1.45;

  const apexWorld: Vec3 = {
    x: O.x + camRadius(0) * Math.cos(theta),
    y: O.y + camRadius(0) * Math.sin(theta),
    z: 2,
  };

  const segments: RenderedSegment[] = [
    // Axis & guide frame S0
    { id: 'cf-axis', solidId: 'S0', p1: { x: 0, y: O.y - baseR - 22, z: 0 }, p2: { x: 0, y: stemTopY + 18, z: 0 }, kind: 'dashed' },
    { id: 'cf-rail-l', solidId: 'S0', p1: { x: -10, y: springSeatFixedY - 12, z: 0 }, p2: { x: -10, y: springSeatFixedY + 28, z: 0 }, kind: 'rail' },
    { id: 'cf-rail-r', solidId: 'S0', p1: { x: 10, y: springSeatFixedY - 12, z: 0 }, p2: { x: 10, y: springSeatFixedY + 28, z: 0 }, kind: 'rail' },
    { id: 'cf-seat', solidId: 'S0', p1: { x: -28, y: springSeatFixedY, z: 0 }, p2: { x: 28, y: springSeatFixedY, z: 0 }, kind: 'ground-hatched', width: 3.5 },
    { id: 'cf-base', solidId: 'S0', p1: { x: -55, y: O.y - baseR - 14, z: 0 }, p2: { x: 55, y: O.y - baseR - 14, z: 0 }, kind: 'ground-hatched', width: 3.5 },
    // Cam apex indicator line S1
    { id: 'cf-apex', solidId: 'S1', p1: O, p2: apexWorld, kind: 'thick', width: 3.5, label: `e = ${lift} mm` },
    // Follower stem & collar S2
    { id: 'cf-stem', solidId: 'S2', p1: rollerCenter, p2: { x: 0, y: stemTopY, z: 0 }, kind: 'thick', width: 6.5 },
    { id: 'cf-collar', solidId: 'S2', p1: { x: -24, y: valveCollarY, z: 0 }, p2: { x: 24, y: valveCollarY, z: 0 }, kind: 'thick', width: 5 },
    { id: 'cf-cap', solidId: 'S2', p1: { x: -16, y: stemTopY, z: 0 }, p2: { x: 16, y: stemTopY, z: 0 }, kind: 'thick', width: 5 },
    // Roller rotation tick S3
    {
      id: 'cf-rtick',
      solidId: 'S3',
      p1: rollerCenter,
      p2: {
        x: rollerCenter.x + rollerR * 0.85 * Math.cos(-theta * (baseR / rollerR)),
        y: rollerCenter.y + rollerR * 0.85 * Math.sin(-theta * (baseR / rollerR)),
        z: 3,
      },
      kind: 'bar',
      width: 2.5,
    },
    // Side lift curve axes
    { id: 'cf-gx', solidId: 'S0', p1: { x: graphX0, y: O.y, z: 0 }, p2: { x: graphX0 + graphW, y: O.y, z: 0 }, kind: 'rail', label: 'Loi s(θ)' },
    { id: 'cf-gy', solidId: 'S0', p1: { x: graphX0, y: O.y, z: 0 }, p2: { x: graphX0, y: O.y + lift * 1.65, z: 0 }, kind: 'rail' },
    { id: 'cf-gcur', solidId: 'S2', p1: { x: graphCursorX, y: O.y, z: 0 }, p2: { x: graphCursorX, y: graphCursorY, z: 0 }, kind: 'bar', width: 2.4 },
    ...springLeft,
    ...springRight,
  ];

  // Dynamic base circle reference
  const baseCircle: Vec3[] = [];
  for (let i = 0; i <= 56; i++) {
    const a = (i / 56) * Math.PI * 2;
    baseCircle.push({ x: O.x + baseR * Math.cos(a), y: O.y + baseR * Math.sin(a), z: -1 });
  }

  const kSpring = 18; // N/mm
  const fSpring = 45 + kSpring * curS;

  const joints: RenderedJoint[] = [
    { id: 'L01', type: jt(project, 'L01', 'pivot'), solid1: 'S0', solid2: 'S1', label: 'O (L01)', pos: O, axisVec: { x: 0, y: 0, z: 1 } },
    { id: 'L13', type: jt(project, 'L13', 'lineaire_rectiligne'), solid1: 'S1', solid2: 'S3', label: 'I (Contact)', pos: contactPt, axisVec: { x: 1, y: 0, z: 0 }, isAssumed: jAssumed(project, 'L13') },
    { id: 'L23', type: jt(project, 'L23', 'pivot'), solid1: 'S2', solid2: 'S3', label: 'B (Galet)', pos: rollerCenter, axisVec: { x: 0, y: 0, z: 1 } },
    { id: 'L02', type: jt(project, 'L02', 'glissiere'), solid1: 'S0', solid2: 'S2', label: 'C (Guide)', pos: { x: 0, y: springSeatFixedY + 12, z: 0 }, axisVec: { x: 0, y: 1, z: 0 } },
  ];

  const vectors: RenderedVector[] = [
    {
      id: 'v-fol',
      origin: { x: 18, y: stemTopY, z: 0 },
      dir: { x: 0, y: Math.max(-36, Math.min(36, drDth * 0.9)), z: 0 },
      label: 'V(S2/S0)',
      kind: 'velocity',
      solidId: 'S2',
    },
    {
      id: 'f-spr',
      origin: { x: -24, y: valveCollarY + 4, z: 0 },
      dir: { x: 0, y: -Math.min(34, 12 + curS * 0.7), z: 0 },
      label: `F_r=${fSpring.toFixed(0)}N`,
      kind: 'force',
      solidId: 'S2',
    },
  ];

  return {
    segments,
    polygons: [
      { id: 'cf-cam', solidId: 'S1', points: camPts, fillOpacity: 0.25, strokeWidth: 2.6 },
      { id: 'cf-roller', solidId: 'S3', points: rollerPts, fillOpacity: 0.35, strokeWidth: 2.2 },
    ],
    gears: [],
    joints,
    vectors,
    frames: [
      { id: 'R0', solidId: 'S0', origin: O, angleRad: 0, label: 'R₀' },
    ],
    trajectories: [
      { id: 't-base', solidId: 'S1', points: baseCircle, color: '#64748B', closed: true, label: 'Cercle de base' },
      { id: 't-lift', solidId: 'S2', points: liftCurve, color: '#10B981', closed: false, label: 'Levée s(θ)' },
    ],
    groundSupports: [
      { pos: { x: 0, y: O.y - baseR - 20, z: 0 }, angleDeg: 0 },
      { pos: { x: -26, y: springSeatFixedY + 6, z: 0 }, angleDeg: 180 },
    ],
    telemetry: [
      { label: 'Angle came θ', value: `${(((thetaDeg % 360) + 360) % 360).toFixed(0)}`, unit: '°', accent: '#00F5D4' },
      { label: 'Levée s(θ)', value: `${curS.toFixed(1)}`, unit: 'mm', accent: '#10B981' },
      { label: 'Vitesse s′(θ)', value: `${(drDth * 15).toFixed(0)}`, unit: 'mm/s', accent: '#38BDF8' },
      { label: 'Accél. s″(θ)', value: `${(d2rDth2 * 0.22).toFixed(1)}`, unit: 'm/s²', accent: '#A78BFA' },
      { label: 'Effort ressort', value: `${fSpring.toFixed(0)}`, unit: 'N', accent: '#F43F5E' },
    ],
    worldBounds: { cx: 38, cy: 14, cz: 0, radius: 138 },
  };
}

/* ============================================================================
 * 7. WHITWORTH / SLOTTED LEVER QUICK-RETURN (ÉTAU-LIMEUR À RETOUR RAPIDE)
 * ========================================================================== */
export function solveWhitworthQuickReturn(project: MechaProject, thetaDeg: number): KinematicSnapshot {
  const r = project.kinematics.dimensions.crankR ?? 36; // Crank radius
  const hDist = project.kinematics.dimensions.centerDist ?? 68; // Vertical O1-O2 distance
  const armLen = project.kinematics.dimensions.armLen ?? 148; // Oscillating slotted arm length
  const linkL = project.kinematics.dimensions.linkLen ?? 62; // Top coupler rod to tool ram
  const ramY = 74;

  const O2: Vec3 = { x: -45, y: -72, z: 0 }; // Lower rocker pivot
  const O1: Vec3 = { x: -45, y: O2.y + hDist, z: 0 }; // Crank pivot
  const theta = (thetaDeg * Math.PI) / 180;

  const A: Vec3 = { x: O1.x + r * Math.cos(theta), y: O1.y + r * Math.sin(theta), z: 0 };
  const dx = A.x - O2.x;
  const dy = A.y - O2.y;
  const phi = Math.atan2(dy, dx); // Rocker angle
  const rho = Math.hypot(dx, dy);

  const B: Vec3 = { x: O2.x + armLen * Math.cos(phi), y: O2.y + armLen * Math.sin(phi), z: 0 };
  const dyRam = ramY - B.y;
  const dxRam = Math.sqrt(Math.max(64, linkL * linkL - dyRam * dyRam));
  const C: Vec3 = { x: B.x + dxRam, y: ramY, z: 0 };

  // Numerical velocity of cutting ram C
  const dt = 0.03;
  const calcCx = (th: number) => {
    const ax = O1.x + r * Math.cos(th);
    const ay = O1.y + r * Math.sin(th);
    const p = Math.atan2(ay - O2.y, ax - O2.x);
    const bx = O2.x + armLen * Math.cos(p);
    const by = O2.y + armLen * Math.sin(p);
    return bx + Math.sqrt(Math.max(64, linkL * linkL - (ramY - by) ** 2));
  };
  const vCx = (calcCx(theta + dt) - calcCx(theta - dt)) / (2 * dt);

  // Trajectories
  const crankTraj: Vec3[] = [];
  const tipTraj: Vec3[] = [];
  let minCx = Infinity;
  let maxCx = -Infinity;
  for (let i = 0; i <= 72; i++) {
    const t = (i / 72) * Math.PI * 2;
    const ax = O1.x + r * Math.cos(t);
    const ay = O1.y + r * Math.sin(t);
    crankTraj.push({ x: ax, y: ay, z: 0 });
    const p = Math.atan2(ay - O2.y, ax - O2.x);
    const bx = O2.x + armLen * Math.cos(p);
    const by = O2.y + armLen * Math.sin(p);
    tipTraj.push({ x: bx, y: by, z: 0 });
    const cx = bx + Math.sqrt(Math.max(64, linkL * linkL - (ramY - by) ** 2));
    if (cx < minCx) minCx = cx;
    if (cx > maxCx) maxCx = cx;
  }

  // Exact quick-return ratio QRR = (180 + 2*arcsin(r/h)) / (180 - 2*arcsin(r/h))
  const alphaMaxDeg = (Math.asin(Math.min(0.95, r / hDist)) * 180) / Math.PI;
  const qrr = (180 + 2 * alphaMaxDeg) / Math.max(20, 180 - 2 * alphaMaxDeg);

  // Slotted arm parallel rails S3
  const nx = -Math.sin(phi) * 5.5;
  const ny = Math.cos(phi) * 5.5;

  // Tool ram S5 polygon
  const ramW = 46;
  const ramH = 20;
  const ramPoly: Vec3[] = [
    { x: C.x - ramW / 2, y: C.y - ramH / 2, z: 0 },
    { x: C.x + ramW / 2, y: C.y - ramH / 2, z: 0 },
    { x: C.x + ramW / 2 + 10, y: C.y - ramH / 2 - 12, z: 0 }, // Cutting tool tip
    { x: C.x + ramW / 2 - 4, y: C.y + ramH / 2, z: 0 },
    { x: C.x - ramW / 2, y: C.y + ramH / 2, z: 0 },
  ];

  // Slider block S2 inside slot
  const ux = Math.cos(phi);
  const uy = Math.sin(phi);
  const blockPoly: Vec3[] = [
    { x: A.x - ux * 9 - nx * 0.9, y: A.y - uy * 9 - ny * 0.9, z: 2 },
    { x: A.x + ux * 9 - nx * 0.9, y: A.y + uy * 9 - ny * 0.9, z: 2 },
    { x: A.x + ux * 9 + nx * 0.9, y: A.y + uy * 9 + ny * 0.9, z: 2 },
    { x: A.x - ux * 9 + nx * 0.9, y: A.y - uy * 9 + ny * 0.9, z: 2 },
  ];

  const segments: RenderedSegment[] = [
    // Fixed frame S0
    { id: 'wq-vert', solidId: 'S0', p1: { x: O2.x, y: O2.y - 12, z: -4 }, p2: { x: O1.x, y: O1.y + 12, z: -4 }, kind: 'rail' },
    { id: 'wq-ram-top', solidId: 'S0', p1: { x: minCx - 34, y: ramY + 14, z: 0 }, p2: { x: maxCx + 42, y: ramY + 14, z: 0 }, kind: 'rail' },
    { id: 'wq-ram-bot', solidId: 'S0', p1: { x: minCx - 34, y: ramY - 14, z: 0 }, p2: { x: maxCx + 42, y: ramY - 14, z: 0 }, kind: 'rail' },
    { id: 'wq-axis', solidId: 'S0', p1: { x: minCx - 40, y: ramY, z: 0 }, p2: { x: maxCx + 48, y: ramY, z: 0 }, kind: 'dashed' },
    // Crank S1
    { id: 'wq-crank', solidId: 'S1', p1: O1, p2: A, kind: 'thick', width: 5.5, label: `r=${r}` },
    // Slotted rocker S3 (twin rails around slot!)
    { id: 'wq-slot-l', solidId: 'S3', p1: { x: O2.x + nx, y: O2.y + ny, z: 0 }, p2: { x: B.x + nx, y: B.y + ny, z: 0 }, kind: 'thick', width: 3.4 },
    { id: 'wq-slot-r', solidId: 'S3', p1: { x: O2.x - nx, y: O2.y - ny, z: 0 }, p2: { x: B.x - nx, y: B.y - ny, z: 0 }, kind: 'thick', width: 3.4 },
    { id: 'wq-slot-cap', solidId: 'S3', p1: { x: B.x - nx, y: B.y - ny, z: 0 }, p2: { x: B.x + nx, y: B.y + ny, z: 0 }, kind: 'thick', width: 4 },
    // Top connecting link S4
    { id: 'wq-link', solidId: 'S4', p1: B, p2: C, kind: 'thick', width: 5 },
  ];

  const isCutting = vCx >= 0;

  return {
    segments,
    polygons: [
      { id: 'wq-block', solidId: 'S2', points: blockPoly, fillOpacity: 0.4, strokeWidth: 2 },
      { id: 'wq-ram', solidId: 'S5', points: ramPoly, fillOpacity: 0.25, strokeWidth: 2.3 },
    ],
    gears: [],
    joints: [
      { id: 'L01', type: jt(project, 'L01', 'pivot'), solid1: 'S0', solid2: 'S1', label: 'O₁ (Moteur)', pos: O1, axisVec: { x: 0, y: 0, z: 1 } },
      { id: 'L03', type: jt(project, 'L03', 'pivot'), solid1: 'S0', solid2: 'S3', label: 'O₂ (Coulisse)', pos: O2, axisVec: { x: 0, y: 0, z: 1 } },
      { id: 'L12', type: jt(project, 'L12', 'pivot'), solid1: 'S1', solid2: 'S2', label: 'A (Coulisseau)', pos: A, axisVec: { x: 0, y: 0, z: 1 } },
      { id: 'L23', type: jt(project, 'L23', 'glissiere'), solid1: 'S2', solid2: 'S3', label: 'G (L23)', pos: { x: A.x + ux * 16, y: A.y + uy * 16, z: 0 }, axisVec: { x: ux, y: uy, z: 0 } },
      { id: 'L34', type: jt(project, 'L34', 'pivot'), solid1: 'S3', solid2: 'S4', label: 'B (L34)', pos: B, axisVec: { x: 0, y: 0, z: 1 } },
      { id: 'L45', type: jt(project, 'L45', 'pivot'), solid1: 'S4', solid2: 'S5', label: 'C (Outil)', pos: C, axisVec: { x: 0, y: 0, z: 1 } },
      { id: 'L05', type: jt(project, 'L05', 'glissiere'), solid1: 'S0', solid2: 'S5', label: 'D (Banc)', pos: { x: C.x - 24, y: ramY, z: 0 }, axisVec: { x: 1, y: 0, z: 0 } },
    ],
    vectors: [
      {
        id: 'v-ram',
        origin: { x: C.x, y: ramY + 20, z: 0 },
        dir: { x: Math.max(-52, Math.min(52, vCx * 0.34)), y: 0, z: 0 },
        label: isCutting ? 'V_coupe →' : '← V_retour',
        kind: 'velocity',
        solidId: 'S5',
      },
    ],
    frames: [
      { id: 'R0', solidId: 'S0', origin: O2, angleRad: 0, label: 'R₀' },
    ],
    trajectories: [
      { id: 't-crank', solidId: 'S1', points: crankTraj, color: '#00F5D4', closed: true },
      { id: 't-tip', solidId: 'S3', points: tipTraj, color: '#F59E0B', closed: false },
    ],
    groundSupports: [
      { pos: { x: O2.x, y: O2.y - 16, z: 0 }, angleDeg: 0 },
      { pos: { x: minCx - 20, y: ramY + 20, z: 0 }, angleDeg: 180 },
      { pos: { x: maxCx + 24, y: ramY + 20, z: 0 }, angleDeg: 180 },
    ],
    telemetry: [
      { label: 'Angle θ', value: `${(((thetaDeg % 360) + 360) % 360).toFixed(0)}`, unit: '°', accent: '#00F5D4' },
      { label: 'Course outil', value: `${(C.x - minCx).toFixed(1)}`, unit: `/ ${(maxCx - minCx).toFixed(0)} mm`, accent: '#10B981' },
      { label: 'Phase', value: isCutting ? 'COUPE' : 'RETOUR', unit: isCutting ? 'lente' : 'rapide!', accent: isCutting ? '#38BDF8' : '#F43F5E' },
      { label: 'Ratio retour', value: `${qrr.toFixed(2)}`, unit: ': 1', accent: '#F59E0B' },
      { label: 'Rayon ρ(A)', value: `${rho.toFixed(1)}`, unit: 'mm', accent: '#A78BFA' },
    ],
    worldBounds: { cx: 18, cy: 6, cz: 0, radius: 145 },
  };
}

/* ============================================================================
 * 8. HIGH-AMPLIFICATION TOGGLE CLAMP (PRESSE À GENOUILLÈRE)
 * ========================================================================== */
export function solveToggleClamp(project: MechaProject, strokePct: number): KinematicSnapshot {
  const L1 = project.kinematics.dimensions.L1 ?? 78;
  const L2 = project.kinematics.dimensions.L2 ?? 78;
  const fIn = 120; // N actuator push

  // Vertical drive joint B moves from y = 52 mm down to y = 7 mm (near toggle dead center!)
  const yB = 56 - (Math.max(0, Math.min(100, strokePct)) / 100) * 49;
  const O: Vec3 = { x: -95, y: 0, z: 0 };
  const dx1 = Math.sqrt(Math.max(10, L1 * L1 - yB * yB));
  const B: Vec3 = { x: O.x + dx1, y: yB, z: 0 };
  const dx2 = Math.sqrt(Math.max(10, L2 * L2 - yB * yB));
  const C: Vec3 = { x: B.x + dx2, y: 0, z: 0 };
  const actTop: Vec3 = { x: B.x, y: 88, z: 0 };

  const alphaRad = Math.atan2(yB, dx1);
  const alphaDeg = (alphaRad * 180) / Math.PI;
  const gain = 1 / Math.max(0.055, 2 * Math.tan(alphaRad));
  const fOut = fIn * gain;

  const xMax = O.x + L1 + L2;
  const trajB: Vec3[] = [];
  for (let i = 0; i <= 40; i++) {
    const yy = 56 - (i / 40) * 49;
    trajB.push({ x: O.x + Math.sqrt(Math.max(10, L1 * L1 - yy * yy)), y: yy, z: 0 });
  }

  const pistonPoly: Vec3[] = [
    { x: C.x - 16, y: -16, z: 0 },
    { x: C.x + 22, y: -16, z: 0 },
    { x: C.x + 22, y: 16, z: 0 },
    { x: C.x - 16, y: 16, z: 0 },
  ];
  const anvilPoly: Vec3[] = [
    { x: xMax + 24, y: -26, z: 0 },
    { x: xMax + 40, y: -26, z: 0 },
    { x: xMax + 40, y: 26, z: 0 },
    { x: xMax + 24, y: 26, z: 0 },
  ];

  // Workpiece block compressed slightly near toggle
  const gap = Math.max(4, xMax + 24 - (C.x + 22));

  return {
    segments: [
      { id: 'tc-axis', solidId: 'S0', p1: { x: O.x - 24, y: 0, z: 0 }, p2: { x: xMax + 48, y: 0, z: 0 }, kind: 'dashed' },
      { id: 'tc-rail-t', solidId: 'S0', p1: { x: -4, y: 20, z: 0 }, p2: { x: xMax + 24, y: 20, z: 0 }, kind: 'rail' },
      { id: 'tc-rail-b', solidId: 'S0', p1: { x: -4, y: -20, z: 0 }, p2: { x: xMax + 24, y: -20, z: 0 }, kind: 'rail' },
      { id: 'tc-base', solidId: 'S0', p1: { x: O.x - 16, y: -32, z: 0 }, p2: { x: xMax + 40, y: -32, z: 0 }, kind: 'ground-hatched', width: 3.5 },
      { id: 'tc-post', solidId: 'S0', p1: { x: O.x, y: -32, z: 0 }, p2: O, kind: 'thick', width: 5 },
      // Vertical drive actuator S1
      { id: 'tc-act-body', solidId: 'S0', p1: { x: B.x - 10, y: 74, z: 0 }, p2: { x: B.x + 10, y: 74, z: 0 }, kind: 'ground-hatched', width: 3 },
      { id: 'tc-rod', solidId: 'S1', p1: actTop, p2: B, kind: 'thick', width: 5.5, label: 'F_in' },
      // Left toggle link S2
      { id: 'tc-l1', solidId: 'S2', p1: O, p2: B, kind: 'thick', width: 6.5, label: `L₁=${L1}` },
      // Right toggle link S3
      { id: 'tc-l2', solidId: 'S3', p1: B, p2: C, kind: 'thick', width: 6.5, label: `L₂=${L2}` },
    ],
    polygons: [
      { id: 'tc-piston', solidId: 'S4', points: pistonPoly, fillOpacity: 0.28, strokeWidth: 2.4 },
      { id: 'tc-anvil', solidId: 'S0', points: anvilPoly, fillOpacity: 0.22, strokeWidth: 2 },
    ],
    gears: [],
    joints: [
      { id: 'L02', type: jt(project, 'L02', 'pivot'), solid1: 'S0', solid2: 'S2', label: 'O (Bâti)', pos: O, axisVec: { x: 0, y: 0, z: 1 } },
      { id: 'L12', type: jt(project, 'L12', 'pivot'), solid1: 'S1', solid2: 'S2', label: 'B (Genouillère)', pos: B, axisVec: { x: 0, y: 0, z: 1 } },
      { id: 'L34', type: jt(project, 'L34', 'pivot'), solid1: 'S3', solid2: 'S4', label: 'C (Poussoir)', pos: C, axisVec: { x: 0, y: 0, z: 1 } },
      { id: 'L04', type: jt(project, 'L04', 'glissiere'), solid1: 'S0', solid2: 'S4', label: 'D (Guide)', pos: { x: C.x + 16, y: -20, z: 0 }, axisVec: { x: 1, y: 0, z: 0 } },
      { id: 'L01', type: jt(project, 'L01', 'glissiere'), solid1: 'S0', solid2: 'S1', label: 'A (Vérin)', pos: { x: B.x, y: 74, z: 0 }, axisVec: { x: 0, y: 1, z: 0 } },
    ],
    vectors: [
      {
        id: 'f-in',
        origin: { x: B.x, y: actTop.y + 8, z: 0 },
        dir: { x: 0, y: -26, z: 0 },
        label: `F_e=${fIn} N`,
        kind: 'force',
        solidId: 'S1',
      },
      {
        id: 'f-out',
        origin: { x: C.x + 22, y: 0, z: 0 },
        dir: { x: Math.min(58, 12 + gain * 4.2), y: 0, z: 0 },
        label: `F_s=${fOut.toFixed(0)} N (×${gain.toFixed(1)})`,
        kind: 'force',
        solidId: 'S4',
      },
    ],
    frames: [
      { id: 'R0', solidId: 'S0', origin: O, angleRad: 0, label: 'R₀' },
    ],
    trajectories: [
      { id: 't-b', solidId: 'S2', points: trajB, color: '#F59E0B', closed: false },
    ],
    groundSupports: [
      { pos: { x: O.x, y: -38, z: 0 }, angleDeg: 0 },
      { pos: { x: xMax + 32, y: -38, z: 0 }, angleDeg: 0 },
    ],
    telemetry: [
      { label: 'Course vérin', value: `${strokePct.toFixed(0)}`, unit: '%', accent: '#00F5D4' },
      { label: 'Angle α', value: `${alphaDeg.toFixed(1)}`, unit: '°', accent: '#F59E0B' },
      { label: 'Gain F_s / F_e', value: `×${gain.toFixed(2)}`, unit: '1/(2 tan α)', accent: '#10B981' },
      { label: 'Effort presse', value: `${fOut.toFixed(0)}`, unit: 'N', accent: '#F43F5E' },
      { label: 'Jeu mors', value: `${gap.toFixed(1)}`, unit: 'mm', accent: '#38BDF8' },
    ],
    worldBounds: { cx: 6, cy: 18, cz: 0, radius: 145 },
  };
}
