import type {
  BiconnectedSubsystem,
  ComputationalMechanicsReport,
  DofMatrixRow,
  JacobianRankResult,
  KinematicChainSegment,
  KinematicJoint,
  KinematicLoopInfo,
  LoopClosureInfo,
  MechaProject,
  RedundantJointFlag,
  Vec3,
} from '../types/mecha';
import { JOINT_CATALOG } from '../utils/mechanicalCalc';

function axisToUnitVec(axis: string): Vec3 {
  switch (axis) {
    case 'x': return { x: 1, y: 0, z: 0 };
    case '-x': return { x: -1, y: 0, z: 0 };
    case 'y': return { x: 0, y: 1, z: 0 };
    case '-y': return { x: 0, y: -1, z: 0 };
    case 'z': return { x: 0, y: 0, z: 1 };
    case '-z': return { x: 0, y: 0, z: -1 };
    default: return { x: 0, y: 0, z: 1 };
  }
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

/**
 * Generates explicit Plücker unit twists [ωx, ωy, ωz, vx, vy, vz]^T (at global origin O)
 * for every independent kinematic DOF of a normalized ISO 3952 joint.
 * Coordinates are normalized by `lengthScale` for numerical stability during Gaussian elimination.
 */
export function buildJointUnitTwists(
  joint: KinematicJoint,
  lengthScale = 100
): number[][] {
  const p: Vec3 = {
    x: joint.position.x / lengthScale,
    y: joint.position.y / lengthScale,
    z: joint.position.z / lengthScale,
  };
  const twists: number[][] = [];
  const u = axisToUnitVec(joint.axis);

  if (joint.type === 'helicoidale') {
    const pitchNorm = ((joint.pitchMm ?? 4) / (2 * Math.PI)) / lengthScale;
    const mom = cross(p, u);
    twists.push([
      u.x,
      u.y,
      u.z,
      mom.x + pitchNorm * u.x,
      mom.y + pitchNorm * u.y,
      mom.z + pitchNorm * u.z,
    ]);
    return twists;
  }

  if (joint.type === 'encastrement') {
    return [];
  }

  // Independent rotations
  const rotAxes: Array<[0 | 1, Vec3]> = [
    [joint.dof.rx, { x: 1, y: 0, z: 0 }],
    [joint.dof.ry, { x: 0, y: 1, z: 0 }],
    [joint.dof.rz, { x: 0, y: 0, z: 1 }],
  ];
  for (const [enabled, ax] of rotAxes) {
    if (enabled) {
      const m = cross(p, ax);
      twists.push([ax.x, ax.y, ax.z, m.x, m.y, m.z]);
    }
  }

  // Independent translations
  if (joint.dof.tx) twists.push([0, 0, 0, 1, 0, 0]);
  if (joint.dof.ty) twists.push([0, 0, 0, 0, 1, 0]);
  if (joint.dof.tz) twists.push([0, 0, 0, 0, 0, 1]);

  return twists;
}

/** Planar (x,y) unit twists [ωz, vx, vy]^T at global origin */
export function buildJointPlanarTwists(
  joint: KinematicJoint,
  lengthScale = 100
): number[][] {
  const px = joint.position.x / lengthScale;
  const py = joint.position.y / lengthScale;

  if (joint.type === 'helicoidale') {
    const u = axisToUnitVec(joint.axis);
    if (Math.abs(u.x) > 0.5 || Math.abs(u.y) > 0.5) {
      return [[0, u.x, u.y]];
    }
    return [[1, py, -px]];
  }
  if (joint.type === 'engrenage') {
    // 2D rolling/sliding contact along tangent + rotation rz
    const u = axisToUnitVec(joint.axis);
    return [
      [1, py, -px],
      [0, Math.abs(u.x) + Math.abs(u.y) > 0.1 ? u.x : 0, Math.abs(u.x) + Math.abs(u.y) > 0.1 ? u.y : 1],
    ];
  }
  const out: number[][] = [];
  if (joint.dof.rz) out.push([1, py, -px]);
  if (joint.dof.tx) out.push([0, 1, 0]);
  if (joint.dof.ty) out.push([0, 0, 1]);
  return out;
}

/** Exact numerical matrix rank via Gaussian elimination with scaled partial pivoting */
export function computeMatrixRank(matrix: number[][], tol = 1e-6): number {
  const rows = matrix.length;
  if (rows === 0) return 0;
  const cols = matrix[0]?.length ?? 0;
  if (cols === 0) return 0;

  const M = matrix.map((r) => [...r]);
  let maxAbs = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const v = Math.abs(M[r][c]);
      if (v > maxAbs) maxAbs = v;
    }
  }
  if (maxAbs < 1e-12) return 0;
  const eps = tol * maxAbs;

  let rank = 0;
  for (let col = 0; col < cols && rank < rows; col++) {
    let pivotRow = rank;
    let best = Math.abs(M[rank][col]);
    for (let r = rank + 1; r < rows; r++) {
      const v = Math.abs(M[r][col]);
      if (v > best) {
        best = v;
        pivotRow = r;
      }
    }
    if (best <= eps) continue;

    if (pivotRow !== rank) {
      [M[rank], M[pivotRow]] = [M[pivotRow], M[rank]];
    }
    const pv = M[rank][col];
    for (let r = rank + 1; r < rows; r++) {
      const factor = M[r][col] / pv;
      if (Math.abs(factor) < 1e-14) continue;
      M[r][col] = 0;
      for (let c = col + 1; c < cols; c++) {
        M[r][c] -= factor * M[rank][c];
      }
    }
    rank++;
  }
  return rank;
}

interface OrientedEdge {
  joint: KinematicJoint;
  sign: 1 | -1; // +1 if traversed solid1 -> solid2, -1 if solid2 -> solid1
  from: string;
  to: string;
}

/** Extract exact fundamental cycle basis (γ = L - N + c independent closed loops) via BFS spanning forest */
export function extractFundamentalCycles(
  solidIds: string[],
  joints: KinematicJoint[]
): Array<{ solidIds: string[]; edges: OrientedEdge[] }> {
  const adj = new Map<string, Array<{ neighbor: string; joint: KinematicJoint }>>();
  solidIds.forEach((id) => adj.set(id, []));
  joints.forEach((j) => {
    if (!adj.has(j.solid1)) adj.set(j.solid1, []);
    if (!adj.has(j.solid2)) adj.set(j.solid2, []);
    adj.get(j.solid1)!.push({ neighbor: j.solid2, joint: j });
    adj.get(j.solid2)!.push({ neighbor: j.solid1, joint: j });
  });

  const visited = new Set<string>();
  const parent = new Map<string, { node: string; joint: KinematicJoint } | null>();
  const depth = new Map<string, number>();
  const treeJointIds = new Set<string>();

  for (const root of solidIds) {
    if (visited.has(root)) continue;
    visited.add(root);
    parent.set(root, null);
    depth.set(root, 0);
    const queue = [root];
    while (queue.length > 0) {
      const u = queue.shift()!;
      for (const { neighbor, joint } of adj.get(u) || []) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          parent.set(neighbor, { node: u, joint });
          depth.set(neighbor, (depth.get(u) ?? 0) + 1);
          treeJointIds.add(joint.id);
          queue.push(neighbor);
        }
      }
    }
  }

  const cycles: Array<{ solidIds: string[]; edges: OrientedEdge[] }> = [];
  for (const chord of joints) {
    if (treeJointIds.has(chord.id)) continue;
    // Self-loop edge guard
    if (chord.solid1 === chord.solid2) {
      cycles.push({
        solidIds: [chord.solid1],
        edges: [{ joint: chord, sign: 1, from: chord.solid1, to: chord.solid2 }],
      });
      continue;
    }

    // Climb from solid2 and solid1 to Lowest Common Ancestor (LCA)
    const pathFromS2: Array<{ node: string; joint: KinematicJoint }> = [];
    const pathFromS1: Array<{ node: string; joint: KinematicJoint }> = [];
    let a = chord.solid2;
    let b = chord.solid1;

    while ((depth.get(a) ?? 0) > (depth.get(b) ?? 0)) {
      const p = parent.get(a);
      if (!p) break;
      pathFromS2.push({ node: a, joint: p.joint });
      a = p.node;
    }
    while ((depth.get(b) ?? 0) > (depth.get(a) ?? 0)) {
      const p = parent.get(b);
      if (!p) break;
      pathFromS1.push({ node: b, joint: p.joint });
      b = p.node;
    }
    while (a !== b) {
      const pa = parent.get(a);
      const pb = parent.get(b);
      if (!pa || !pb) break;
      pathFromS2.push({ node: a, joint: pa.joint });
      pathFromS1.push({ node: b, joint: pb.joint });
      a = pa.node;
      b = pb.node;
    }
    const lca = a;

    // Assemble oriented cycle: chord (s1 -> s2) + path s2 -> lca + reversed path lca -> s1
    const orderedEdges: OrientedEdge[] = [
      { joint: chord, sign: 1, from: chord.solid1, to: chord.solid2 },
    ];
    const orderedSolids: string[] = [chord.solid1];

    let cur = chord.solid2;
    for (const step of pathFromS2) {
      const pNode = parent.get(step.node)!.node;
      orderedSolids.push(cur);
      orderedEdges.push({
        joint: step.joint,
        sign: step.joint.solid1 === cur && step.joint.solid2 === pNode ? 1 : -1,
        from: cur,
        to: pNode,
      });
      cur = pNode;
    }
    orderedSolids.push(lca);

    for (let i = pathFromS1.length - 1; i >= 0; i--) {
      const step = pathFromS1[i];
      const nextNode = step.node;
      orderedEdges.push({
        joint: step.joint,
        sign: step.joint.solid1 === cur && step.joint.solid2 === nextNode ? 1 : -1,
        from: cur,
        to: nextNode,
      });
      cur = nextNode;
      if (i > 0) orderedSolids.push(cur);
    }

    cycles.push({ solidIds: orderedSolids, edges: orderedEdges });
  }

  return cycles;
}

/** Tarjan's algorithm to separate bridges (open chains) from biconnected closed subsystems */
function extractBiconnectedSubsystems(
  solidIds: string[],
  joints: KinematicJoint[]
): {
  openChains: KinematicChainSegment[];
  subsystems: BiconnectedSubsystem[];
} {
  const adj = new Map<string, Array<{ to: string; joint: KinematicJoint }>>();
  solidIds.forEach((id) => adj.set(id, []));
  joints.forEach((j) => {
    if (!adj.has(j.solid1)) adj.set(j.solid1, []);
    if (!adj.has(j.solid2)) adj.set(j.solid2, []);
    adj.get(j.solid1)!.push({ to: j.solid2, joint: j });
    adj.get(j.solid2)!.push({ to: j.solid1, joint: j });
  });

  let timer = 0;
  const disc = new Map<string, number>();
  const low = new Map<string, number>();
  const edgeStack: KinematicJoint[] = [];
  const rawComps: KinematicJoint[][] = [];

  const dfs = (u: string, parentJointId: string | null) => {
    timer++;
    disc.set(u, timer);
    low.set(u, timer);

    for (const { to: v, joint } of adj.get(u) || []) {
      if (joint.id === parentJointId) continue;
      if (!disc.has(v)) {
        edgeStack.push(joint);
        dfs(v, joint.id);
        low.set(u, Math.min(low.get(u)!, low.get(v)!));
        if (low.get(v)! >= disc.get(u)!) {
          const comp: KinematicJoint[] = [];
          while (edgeStack.length > 0) {
            const top = edgeStack.pop()!;
            comp.push(top);
            if (top.id === joint.id) break;
          }
          if (comp.length > 0) rawComps.push(comp);
        }
      } else if (disc.get(v)! < disc.get(u)!) {
        edgeStack.push(joint);
        low.set(u, Math.min(low.get(u)!, disc.get(v)!));
      }
    }
  };

  for (const id of solidIds) {
    if (!disc.has(id)) dfs(id, null);
  }

  const bridgeJoints: KinematicJoint[] = [];
  const subsystems: BiconnectedSubsystem[] = [];

  rawComps.forEach((comp) => {
    const sSet = new Set<string>();
    comp.forEach((j) => {
      sSet.add(j.solid1);
      sSet.add(j.solid2);
    });
    const sArr = Array.from(sSet);
    const gamma = Math.max(0, comp.length - sArr.length + 1);
    const Ic = comp.reduce((s, j) => s + j.ddl, 0);

    if (gamma === 0 && comp.length === 1) {
      bridgeJoints.push(comp[0]);
      subsystems.push({
        id: `SUB-${subsystems.length + 1}`,
        solidIds: sArr,
        jointIds: comp.map((j) => j.id),
        gamma: 0,
        Ic,
        hLocalSpatial: 0,
        kind: 'chaine_ouverte',
      });
    } else {
      const hLocal = 1 - Ic + 6 * gamma;
      subsystems.push({
        id: `SUB-${subsystems.length + 1}`,
        solidIds: sArr,
        jointIds: comp.map((j) => j.id),
        gamma,
        Ic,
        hLocalSpatial: hLocal,
        kind: hLocal === 0 ? 'isostatique' : hLocal > 0 ? 'hyperstatique' : 'hypostatique',
      });
    }
  });

  // Group contiguous bridge joints into open kinematic chains
  const openChains: KinematicChainSegment[] = [];
  if (bridgeJoints.length > 0) {
    const bAdj = new Map<string, KinematicJoint[]>();
    bridgeJoints.forEach((j) => {
      if (!bAdj.has(j.solid1)) bAdj.set(j.solid1, []);
      if (!bAdj.has(j.solid2)) bAdj.set(j.solid2, []);
      bAdj.get(j.solid1)!.push(j);
      bAdj.get(j.solid2)!.push(j);
    });
    const usedJ = new Set<string>();
    for (const j of bridgeJoints) {
      if (usedJ.has(j.id)) continue;
      const chainJoints: KinematicJoint[] = [];
      const chainSolids = new Set<string>();
      const q = [j.solid1, j.solid2];
      while (q.length > 0) {
        const cur = q.shift()!;
        chainSolids.add(cur);
        for (const bj of bAdj.get(cur) || []) {
          if (!usedJ.has(bj.id)) {
            usedJ.add(bj.id);
            chainJoints.push(bj);
            q.push(bj.solid1, bj.solid2);
          }
        }
      }
      openChains.push({
        id: `CO-${openChains.length + 1}`,
        solidIds: Array.from(chainSolids),
        jointIds: chainJoints.map((x) => x.id),
        label: `Chaîne ouverte (${Array.from(chainSolids).join(' — ')})`,
      });
    }
  }

  return { openChains, subsystems };
}

/** Classify a closed kinematic loop into standard CPGE planar/spatial mechanisms */
function classifyLoopPattern(edges: OrientedEdge[]): KinematicLoopInfo['pattern'] {
  const types = edges.map((e) => e.joint.type);
  if (types.includes('helicoidale')) return 'screw-loop';
  if (types.includes('engrenage')) return 'epicyclic';
  if (edges.length === 4) {
    // In planar (x,y) projection, a pivot_glissant / lineaire_annulaire along Z acts as a pure pin joint!
    let planarRot = 0;
    let planarSlide = 0;
    for (const e of edges) {
      const t = e.joint.type;
      const ax = e.joint.axis.replace('-', '');
      if (t === 'pivot' || t === 'rotule' || t === 'rotule_doigt') {
        planarRot++;
      } else if (t === 'glissiere') {
        planarSlide++;
      } else if (t === 'pivot_glissant' || t === 'lineaire_annulaire') {
        if (ax === 'z') planarRot++;
        else planarSlide++;
      }
    }
    if (planarRot === 4) return 'four-bar';
    if (planarRot === 3 && planarSlide === 1) return 'slider-crank';
  }
  return 'general';
}

/** Grashof classification for a planar 4-bar linkage (d=ground, a=crank, b=coupler, c=rocker) */
export function classifyGrashof(a: number, b: number, c: number, d: number): {
  label: string;
  isCrankRocker: boolean;
  canFullRotate: boolean;
  sumSL: number;
  sumPQ: number;
} {
  const sorted = [a, b, c, d].sort((x, y) => x - y);
  const s = sorted[0];
  const p = sorted[1];
  const q = sorted[2];
  const l = sorted[3];
  const sumSL = s + l;
  const sumPQ = p + q;

  if (Math.abs(sumSL - sumPQ) < 0.25) {
    return {
      label: 'Cas limite de Grashof (points de changement)',
      isCrankRocker: false,
      canFullRotate: a <= s + 0.25,
      sumSL,
      sumPQ,
    };
  }
  if (sumSL < sumPQ) {
    if (a === s) {
      return {
        label: 'Grashof — Manivelle-Balancier (rotation complète 360°)',
        isCrankRocker: true,
        canFullRotate: true,
        sumSL,
        sumPQ,
      };
    }
    if (d === s) {
      return {
        label: 'Grashof — Double Manivelle (drag-link 360°)',
        isCrankRocker: false,
        canFullRotate: true,
        sumSL,
        sumPQ,
      };
    }
    return {
      label: 'Grashof — Double Balancier à coupleur tournant',
      isCrankRocker: false,
      canFullRotate: false,
      sumSL,
      sumPQ,
    };
  }
  return {
    label: 'Non-Grashof — Triple Balancier (oscillation bornée)',
    isCrankRocker: false,
    canFullRotate: false,
    sumSL,
    sumPQ,
  };
}

/** Exact closed-form planar four-bar loop-closure solver (circle-circle intersection) */
export function solvePlanarFourBarPose(
  O: { x: number; y: number },
  D: { x: number; y: number },
  a: number,
  b: number,
  c: number,
  thetaRad: number,
  elbowUp = true
): {
  A: { x: number; y: number };
  B: { x: number; y: number };
  betaRad: number;
  gammaRad: number;
  transmissionAngleDeg: number;
  residualMm: number;
  valid: boolean;
} {
  const groundAngle = Math.atan2(D.y - O.y, D.x - O.x);
  const ax = O.x + a * Math.cos(thetaRad + groundAngle);
  const ay = O.y + a * Math.sin(thetaRad + groundAngle);

  const dx = D.x - ax;
  const dy = D.y - ay;
  const dist = Math.hypot(dx, dy);
  const reachable = dist <= b + c + 1e-4 && dist >= Math.abs(b - c) - 1e-4 && dist > 1e-5;
  const clamped = Math.max(Math.abs(b - c) + 0.05, Math.min(b + c - 0.05, Math.max(1e-4, dist)));

  const projLen = (b * b - c * c + clamped * clamped) / (2 * clamped);
  const h = Math.sqrt(Math.max(0, b * b - projLen * projLen));
  const ux = dx / Math.max(1e-5, dist);
  const uy = dy / Math.max(1e-5, dist);
  const px = ax + projLen * ux;
  const py = ay + projLen * uy;

  // Normal (-uy, ux)
  const s = elbowUp ? 1 : -1;
  const bx = px - uy * h * s;
  const by = py + ux * h * s;

  const betaRad = Math.atan2(by - ay, bx - ax);
  const gammaRad = Math.atan2(by - D.y, bx - D.x);

  // Law of cosines transmission angle μ at joint B between coupler (b) and rocker (c)
  const cosMu = Math.max(-1, Math.min(1, (b * b + c * c - dist * dist) / Math.max(1e-6, 2 * b * c)));
  const muDeg = (Math.acos(cosMu) * 180) / Math.PI;
  const transmissionAngleDeg = muDeg > 90 ? 180 - muDeg : muDeg;

  const errB = Math.abs(Math.hypot(bx - ax, by - ay) - b);
  const errC = Math.abs(Math.hypot(bx - D.x, by - D.y) - c);
  const residualMm = reachable ? Math.max(errB, errC) : Math.abs(dist - clamped);

  return {
    A: { x: ax, y: ay },
    B: { x: bx, y: by },
    betaRad,
    gammaRad,
    transmissionAngleDeg,
    residualMm,
    valid: reachable,
  };
}

/** Auto-detect if a generic (e.g. AI-generated) mechanism is topologically a planar 4-bar linkage */
export function detectGenericFourBarGeometry(project: MechaProject): {
  groundId: string;
  crankId: string;
  couplerId: string;
  rockerId: string;
  jO: KinematicJoint;
  jA: KinematicJoint;
  jB: KinematicJoint;
  jD: KinematicJoint;
  a: number;
  b: number;
  c: number;
  d: number;
} | null {
  const cycles = extractFundamentalCycles(
    project.solids.map((s) => s.id),
    project.joints
  );
  const fbCycle = cycles.find((cyc) => classifyLoopPattern(cyc.edges) === 'four-bar');
  if (!fbCycle || fbCycle.edges.length !== 4) return null;

  const groundId = project.solids.find((s) => s.isGround)?.id ?? fbCycle.solidIds[0];
  const gIdx = fbCycle.solidIds.indexOf(groundId);
  if (gIdx < 0) return null;

  // Rotate solids & edges so ground is at index 0
  const s = [0, 1, 2, 3].map((k) => fbCycle.solidIds[(gIdx + k) % 4]);
  const e = [0, 1, 2, 3].map((k) => fbCycle.edges[(gIdx + k) % 4].joint);
  const [jO, jA, jB, jD] = e;

  // Preserve the coordinates as declared. Clamping a short or zero-length
  // link here would silently turn an invalid inferred mechanism into a
  // different, apparently valid one.
  const a = Math.hypot(jA.position.x - jO.position.x, jA.position.y - jO.position.y);
  const b = Math.hypot(jB.position.x - jA.position.x, jB.position.y - jA.position.y);
  const c = Math.hypot(jD.position.x - jB.position.x, jD.position.y - jB.position.y);
  const d = Math.hypot(jD.position.x - jO.position.x, jD.position.y - jO.position.y);

  return {
    groundId: s[0],
    crankId: s[1],
    couplerId: s[2],
    rockerId: s[3],
    jO,
    jA,
    jB,
    jD,
    a,
    b,
    c,
    d,
  };
}

/** Auto-detect if a generic (e.g. AI-generated) mechanism is topologically a planar slider-crank */
export function detectGenericSliderCrankGeometry(project: MechaProject): {
  groundId: string;
  crankId: string;
  rodId: string;
  sliderId: string;
  jO: KinematicJoint;
  jA: KinematicJoint;
  jB: KinematicJoint;
  jSlide: KinematicJoint;
  R: number;
  L: number;
} | null {
  const cycles = extractFundamentalCycles(
    project.solids.map((s) => s.id),
    project.joints
  );
  const scCycle = cycles.find((cyc) => classifyLoopPattern(cyc.edges) === 'slider-crank');
  if (!scCycle || scCycle.edges.length !== 4) return null;

  const groundId = project.solids.find((s) => s.isGround)?.id ?? scCycle.solidIds[0];
  const gIdx = scCycle.solidIds.indexOf(groundId);
  if (gIdx < 0) return null;

  let s = [0, 1, 2, 3].map((k) => scCycle.solidIds[(gIdx + k) % 4]);
  let e = [0, 1, 2, 3].map((k) => scCycle.edges[(gIdx + k) % 4].joint);
  const isSlider = (t: string) => t === 'glissiere' || t === 'pivot_glissant' || t === 'lineaire_annulaire';

  // Ensure slider joint is e[3] (between slider s[3] and ground s[0])
  if (isSlider(e[0].type)) {
    s = [s[0], s[3], s[2], s[1]];
    e = [e[3], e[2], e[1], e[0]];
  }
  if (!isSlider(e[3].type)) return null;

  const [jO, jA, jB, jSlide] = e;
  // Do not repair an inferred slider-crank by increasing L. The caller must
  // reject configurations for which the circle/line intersection is real.
  const R = Math.hypot(jA.position.x - jO.position.x, jA.position.y - jO.position.y);
  const L = Math.hypot(jB.position.x - jA.position.x, jB.position.y - jA.position.y);

  return {
    groundId: s[0],
    crankId: s[1],
    rodId: s[2],
    sliderId: s[3],
    jO,
    jA,
    jB,
    jSlide,
    R,
    L,
  };
}

/**
 * Full deterministic computational mechanics analysis:
 * - Explicit 6-DOF mobility matrix
 * - DFS fundamental closed loops (γ)
 * - Tarjan open chains & biconnected subsystems
 * - Plücker screw Jacobian numerical rank (6γ × Ic spatial & 3γ × Ic_plan planar)
 * - Redundant / collinear joint detector
 * - Exact planar loop-closure equation generator
 */
export function computeComputationalMechanics(
  project: MechaProject,
  currentInputVal?: number
): ComputationalMechanicsReport {
  const solidIds = project.solids.map((s) => s.id);
  const dofMatrix: DofMatrixRow[] = project.joints.map((j) => ({
    jointId: j.id,
    jointLabel: JOINT_CATALOG[j.type].shortLabel,
    type: j.type,
    solid1: j.solid1,
    solid2: j.solid2,
    centerLabel: j.centerLabel,
    point: { ...j.position },
    axis: j.axis,
    axisVec: axisToUnitVec(j.axis),
    dof: { ...j.dof },
    ddl: j.ddl,
    staticUnknowns: 6 - j.ddl,
    coupled: j.type === 'helicoidale' || j.type === 'engrenage',
  }));

  const rawCycles = extractFundamentalCycles(solidIds, project.joints);
  const { openChains, subsystems } = extractBiconnectedSubsystems(solidIds, project.joints);

  const closedLoops: KinematicLoopInfo[] = rawCycles.map((cyc, idx) => {
    const IcLoop = cyc.edges.reduce((sum, e) => sum + e.joint.ddl, 0);
    const IcLoopPlanar = cyc.edges.reduce(
      (sum, e) => sum + buildJointPlanarTwists(e.joint).length,
      0
    );
    const pattern = classifyLoopPattern(cyc.edges);
    // Single-loop local hyperstatism assuming nominal m_loop = 1 (+ internal spins if rotule-rotule bar)
    const rotuleCount = cyc.edges.filter((e) => e.joint.type === 'rotule').length;
    const estLocalMi = rotuleCount >= 2 ? 1 : 0;
    const hLoopSpatial = 1 + estLocalMi - IcLoop + 6;
    const hLoopPlanar = 1 - IcLoopPlanar + 3;
    const status: KinematicLoopInfo['status'] =
      hLoopSpatial === 0 ? 'isostatique' : hLoopSpatial > 0 ? 'hyperstatique' : 'hypostatique';

    const patternLabel =
      pattern === 'slider-crank'
        ? 'Manivelle-glissière'
        : pattern === 'four-bar'
        ? 'Quadrilatère articulé (4R)'
        : pattern === 'screw-loop'
        ? 'Boucle vis-écrou'
        : pattern === 'epicyclic'
        ? 'Boucle engrenage'
        : 'Boucle fermée générale';

    return {
      id: `B${idx + 1}`,
      solidIds: cyc.solidIds,
      jointIds: cyc.edges.map((e) => e.joint.id),
      IcLoop,
      IcLoopPlanar,
      hLoopSpatial,
      hLoopPlanar,
      status,
      pattern,
      summary: `${patternLabel} : ${cyc.solidIds.join(' → ')} → ${cyc.solidIds[0]} (I_c=${IcLoop}, h_loc=${hLoopSpatial}${estLocalMi ? `, m_i≈${estLocalMi}` : ''}).`,
    };
  });

  // Build spatial (6γ × Ic_loop) & planar (3γ × Ic_loop_plan) Plücker screw Jacobian matrix
  const coords = project.joints.flatMap((j) => [
    Math.abs(j.position.x),
    Math.abs(j.position.y),
    Math.abs(j.position.z),
  ]);
  const lengthScale = Math.max(25, ...coords, 100);

  const loopJointIds = Array.from(
    new Set(rawCycles.flatMap((c) => c.edges.map((e) => e.joint.id)))
  );
  // Evaluate Plücker twists at the live pose (or a generic non-dead-center angle when static coords are collinear at PMH)
  const rawAngle = currentInputVal ?? project.kinematics.inputParam.defaultValue;
  const poseAngleDeg =
    currentInputVal !== undefined
      ? currentInputVal
      : Math.abs(Math.sin((rawAngle * Math.PI) / 180)) < 1e-3
      ? 37
      : rawAngle;
  const livePosOverrides = new Map<string, { x: number; y: number; z: number }>();
  if (project.kinematics.preset === 'slider-crank') {
    const R = project.kinematics.dimensions.R ?? 42;
    const L = project.kinematics.dimensions.L ?? 140;
    const th = (poseAngleDeg * Math.PI) / 180;
    const ax = R * Math.cos(th);
    const ay = R * Math.sin(th);
    const bx = ax + Math.sqrt(Math.max(1, L * L - ay * ay));
    const jA = project.joints.find((j) => j.id === 'L12' || j.centerLabel === 'A');
    const jB = project.joints.find((j) => j.id === 'L23' || j.centerLabel === 'B');
    const jC = project.joints.find((j) => j.id === 'L30' || j.id === 'L03');
    if (jA) livePosOverrides.set(jA.id, { x: ax, y: ay, z: jA.position.z });
    if (jB) livePosOverrides.set(jB.id, { x: bx, y: 0, z: jB.position.z });
    if (jC) livePosOverrides.set(jC.id, { x: bx, y: 0, z: jC.position.z });
  } else if (project.kinematics.preset === 'four-bar') {
    const a = project.kinematics.dimensions.a ?? 46;
    const b = project.kinematics.dimensions.b ?? 135;
    const c = project.kinematics.dimensions.c ?? 96;
    const d = project.kinematics.dimensions.d ?? 150;
    const pose = solvePlanarFourBarPose(
      { x: 0, y: 0 },
      { x: d, y: 0 },
      a,
      b,
      c,
      (poseAngleDeg * Math.PI) / 180,
      true
    );
    const jA = project.joints.find((j) => j.id === 'L12' || j.centerLabel === 'A');
    const jB = project.joints.find((j) => j.id === 'L23' || j.centerLabel === 'B');
    if (jA) livePosOverrides.set(jA.id, { x: pose.A.x, y: pose.A.y, z: jA.position.z });
    if (jB) livePosOverrides.set(jB.id, { x: pose.B.x, y: pose.B.y, z: jB.position.z });
  }
  const jointById = new Map(
    project.joints.map((j) => {
      const ov = livePosOverrides.get(j.id);
      return [j.id, ov ? { ...j, position: ov } : j] as const;
    })
  );

  // Map each joint to its column slice in spatial & planar Jacobian
  const spatialCols = new Map<string, { start: number; twists: number[][] }>();
  let totalSpatialCols = 0;
  const planarCols = new Map<string, { start: number; twists: number[][] }>();
  let totalPlanarCols = 0;

  for (const jid of loopJointIds) {
    const j = jointById.get(jid)!;
    const st = buildJointUnitTwists(j, lengthScale);
    spatialCols.set(jid, { start: totalSpatialCols, twists: st });
    totalSpatialCols += st.length;

    const pt = buildJointPlanarTwists(j, lengthScale);
    planarCols.set(jid, { start: totalPlanarCols, twists: pt });
    totalPlanarCols += pt.length;
  }

  const gamma = rawCycles.length;
  const eqSpatial = 6 * gamma;
  const eqPlanar = 3 * gamma;
  const Jspatial: number[][] = Array.from({ length: eqSpatial }, () =>
    new Array<number>(totalSpatialCols).fill(0)
  );
  const Jplanar: number[][] = Array.from({ length: eqPlanar }, () =>
    new Array<number>(totalPlanarCols).fill(0)
  );

  rawCycles.forEach((cyc, cIdx) => {
    const rowS = cIdx * 6;
    const rowP = cIdx * 3;
    for (const edge of cyc.edges) {
      const sc = spatialCols.get(edge.joint.id);
      if (sc) {
        sc.twists.forEach((tw, tIdx) => {
          for (let r = 0; r < 6; r++) {
            Jspatial[rowS + r][sc.start + tIdx] += edge.sign * tw[r];
          }
        });
      }
      const pc = planarCols.get(edge.joint.id);
      if (pc) {
        pc.twists.forEach((tw, tIdx) => {
          for (let r = 0; r < 3; r++) {
            Jplanar[rowP + r][pc.start + tIdx] += edge.sign * tw[r];
          }
        });
      }
    }
  });

  const rankSpatial = gamma > 0 ? computeMatrixRank(Jspatial, 1e-5) : 0;
  const rankPlanar = gamma > 0 ? computeMatrixRank(Jplanar, 1e-5) : 0;
  const nullitySpatial = totalSpatialCols - rankSpatial;
  const computedHSpatial = eqSpatial - rankSpatial;
  const computedHPlanar = eqPlanar - rankPlanar;

  // Check if spatial Jacobian dropped rank compared to declared formula h = m - Ic + 6γ
  const declaredTotalIc = project.joints.reduce((s, j) => s + j.ddl, 0);
  const openChainIc = declaredTotalIc - totalSpatialCols;
  const declaredH = project.mu + project.mi - declaredTotalIc + 6 * gamma;
  const isSingular = gamma > 0 && Math.abs(computedHSpatial - declaredH) >= 1 && nullitySpatial + openChainIc > project.mu + project.mi;

  const jacobian: JacobianRankResult = {
    equationsSpatial: eqSpatial,
    unknownsSpatial: totalSpatialCols,
    rankSpatial,
    nullitySpatial: nullitySpatial + openChainIc,
    computedHSpatial,
    equationsPlanar: eqPlanar,
    unknownsPlanar: totalPlanarCols,
    rankPlanar,
    computedHPlanar,
    isSingular,
    note:
      gamma === 0
        ? 'Chaîne ouverte pure (γ = 0) : aucune équation de fermeture cinématique, h = 0 garanti.'
        : `Rang numérique du système des torseurs (Plücker) : r_c = ${rankSpatial} / ${eqSpatial} équations scalaires ⇒ h_num = 6γ − r_c = ${computedHSpatial}, m_num = I_c − r_c = ${nullitySpatial + openChainIc}.`,
  };

  // Redundant / incompatible joint diagnostics
  const redundantJoints: RedundantJointFlag[] = [];
  const pairMap = new Map<string, KinematicJoint[]>();
  project.joints.forEach((j) => {
    const key = [j.solid1, j.solid2].sort().join('::');
    const arr = pairMap.get(key) || [];
    arr.push(j);
    pairMap.set(key, arr);
  });

  pairMap.forEach((group) => {
    if (group.length > 1) {
      group.forEach((j) => {
        redundantJoints.push({
          jointId: j.id,
          severity: 'warning',
          reason: `Liaisons en parallèle entre ${j.solid1} et ${j.solid2} (${group.map((g) => g.id).join(', ')}).`,
          suggestion: 'Remplacer par une liaison équivalente ou relaxer les DDL redondants.',
        });
      });
    }
  });

  // Detect parallel screw + prismatic anti-rotation loop (classic h=4!)
  for (const loop of closedLoops) {
    const loopJoints = loop.jointIds.map((id) => jointById.get(id)!).filter(Boolean);
    if (loop.pattern === 'screw-loop') {
      const hel = loopJoints.find((j) => j.type === 'helicoidale');
      const gliss = loopJoints.find((j) => j.type === 'glissiere');
      if (hel && gliss && hel.axis.replace('-', '') === gliss.axis.replace('-', '')) {
        redundantJoints.push({
          jointId: gliss.id,
          severity: 'warning',
          reason: `Glissière ${gliss.id} coaxiale/parallèle à l'hélicoïdale ${hel.id} (surcontrainte : 4 blocages hors-axe redondants dans ${loop.id}).`,
          suggestion: `Substituer ${gliss.id} par une ponctuelle (5 DDL) pour obtenir une boucle isostatique (h = 0).`,
        });
      }
    }
    if (loop.pattern === 'four-bar' || loop.pattern === 'slider-crank') {
      const parallelPivots = loopJoints.filter((j) => j.type === 'pivot');
      if (parallelPivots.length >= 4) {
        redundantJoints.push({
          jointId: parallelPivots[2].id,
          severity: 'info',
          reason: `Boucle plane ${loop.id} constituée de ${parallelPivots.length} pivots parallèles ⇒ h_spatial = 3 (parallélisme strict requis), mais h_plan = 0.`,
          suggestion: 'En 3D, remplacer une paire par rotule + linéaire annulaire supprime les 3 hyperstatismes.',
        });
      } else if (loop.pattern === 'slider-crank' && parallelPivots.length === 3 && loopJoints.some((j) => j.type === 'glissiere')) {
        redundantJoints.push({
          jointId: parallelPivots[1].id,
          severity: 'info',
          reason: `3 pivots parallèles + 1 glissière dans ${loop.id} ⇒ h_spatial = 3 (isostatique dans le plan, hyperstatique en 3D).`,
          suggestion: 'Passer tête de bielle en rotule (3 DDL) et piston en pivot glissant (2 DDL) pour h = 0.',
        });
      }
    }
    if (loop.pattern === 'epicyclic') {
      const gears = loopJoints.filter((j) => j.type === 'engrenage');
      if (gears.length > 0 && loop.hLoopSpatial > 0) {
        redundantJoints.push({
          jointId: gears[0].id,
          severity: 'info',
          reason: `Contact denture linéaire rectiligne (4 DDL) dans ${loop.id} introduit un hyperstatisme de parallélisme d'axes.`,
          suggestion: 'Des dentures bombées (ponctuelle, 5 DDL) réduisent h de 1 par engrenage.',
        });
      }
    }
  }

  // Flag encastrement inside closed loop as potential locking
  project.joints
    .filter((j) => j.type === 'encastrement' && loopJointIds.includes(j.id))
    .forEach((j) => {
      redundantJoints.push({
        jointId: j.id,
        severity: 'critical',
        reason: `Encastrement ${j.id} (0 DDL) présent dans une boucle fermée : fusionner ${j.solid1} et ${j.solid2} en une seule classe d'équivalence !`,
        suggestion: 'Vérifier s’il ne s’agit pas d’une liaison mobile (pivot / glissière).',
      });
    });

  // Deduplicate redundantJoints by jointId
  const seenRed = new Set<string>();
  const uniqueRedundant = redundantJoints.filter((r) => {
    if (seenRed.has(r.jointId)) return false;
    seenRed.add(r.jointId);
    return true;
  });

  // Build exact planar loop-closure preview
  const qVal = currentInputVal ?? project.kinematics.inputParam.defaultValue;
  const closure = buildLoopClosureInfo(project, qVal);

  const assumptions = [
    'Solides supposés indéformables (corps rigides) et liaisons géométriquement parfaites sans jeu ni frottement.',
    `Formule spatiale : h = m − I_c + 6γ avec m = m_u (${project.mu}) + m_i (${project.mi}) = ${project.mu + project.mi}, γ = ${gamma}.`,
    `Hypothèse plane (x, y) : 3 équations/boucle (∑vx=0, ∑vy=0, ∑ωz=0) → h_plan = m_u − I_{c,plan} + 3γ.`,
    `Rang jacobien calculé numériquement sur la matrice des visseurs de Plücker (${eqSpatial}×${totalSpatialCols}, tolérance 10⁻⁵).`,
  ];

  return {
    dofMatrix,
    openChains,
    closedLoops,
    subsystems,
    jacobian,
    redundantJoints: uniqueRedundant,
    detectedPattern: closure.kind,
    closure,
    assumptions,
  };
}

function buildLoopClosureInfo(project: MechaProject, qVal: number): LoopClosureInfo {
  const preset = project.kinematics.preset;

  // 1. Explicit or detected Four-Bar linkage
  if (preset === 'four-bar' || (preset === 'generic' && detectGenericFourBarGeometry(project))) {
    const dim = project.kinematics.dimensions;
    const crankBlk = project.bddBlocks.find((b) => b.id === 'BLK-FB-CRANK');
    const coupBlk = project.bddBlocks.find((b) => b.id === 'BLK-FB-COUPLER');
    const rockBlk = project.bddBlocks.find((b) => b.id === 'BLK-FB-ROCKER');
    const gndBlk = project.bddBlocks.find((b) => b.id === 'BLK-FB-GROUND');
    const gen = preset === 'generic' ? detectGenericFourBarGeometry(project) : null;

    const a = Number(crankBlk?.values.find((v) => v.name === 'longueur_a')?.value) || dim.a || gen?.a || 46;
    const b = Number(coupBlk?.values.find((v) => v.name === 'longueur_b')?.value) || dim.b || gen?.b || 135;
    const c = Number(rockBlk?.values.find((v) => v.name === 'longueur_c')?.value) || dim.c || gen?.c || 96;
    const d = Number(gndBlk?.values.find((v) => v.name === 'entraxe_d')?.value) || dim.d || gen?.d || 150;

    const gr = classifyGrashof(a, b, c, d);
    const pose = solvePlanarFourBarPose(
      { x: 0, y: 0 },
      { x: d, y: 0 },
      a,
      b,
      c,
      (qVal * Math.PI) / 180,
      true
    );
    return {
      kind: 'four-bar',
      detected: true,
      label: 'Quadrilatère articulé plan (4R — Loi de Grashof)',
      grashofClass: gr.label,
      equationsLatex: [
        '\\overrightarrow{OA} + \\overrightarrow{AB} + \\overrightarrow{BD} + \\overrightarrow{DO} = \\vec{0}',
        `\\begin{cases} a\\cos\\theta + b\\cos\\beta - c\\cos\\psi = d \\\\ a\\sin\\theta + b\\sin\\beta - c\\sin\\psi = 0 \\end{cases}`,
        `s + l = ${gr.sumSL.toFixed(0)} \\;${gr.sumSL < gr.sumPQ ? '<' : '\\ge'}\\; p + q = ${gr.sumPQ.toFixed(0)}\\text{ mm}`,
      ],
      parameters: { a, b, c, d },
      residualMm: Number(pose.residualMm.toExponential(2)),
      transmissionAngleDeg: Number(pose.transmissionAngleDeg.toFixed(1)),
    };
  }

  // 2. Explicit or detected Slider-Crank
  if (preset === 'slider-crank' || (preset === 'generic' && detectGenericSliderCrankGeometry(project))) {
    const gen = preset === 'generic' ? detectGenericSliderCrankGeometry(project) : null;
    const R =
      Number(project.bddBlocks.find((b) => b.id === 'BLK-CRANK')?.values.find((v) => v.name === 'rayon_R')?.value) ||
      project.kinematics.dimensions.R ||
      gen?.R ||
      42;
    const L =
      Number(project.bddBlocks.find((b) => b.id === 'BLK-ROD')?.values.find((v) => v.name === 'entraxe_L')?.value) ||
      project.kinematics.dimensions.L ||
      gen?.L ||
      140;
    const theta = (qVal * Math.PI) / 180;
    const lambda = R / Math.max(1, L);
    const sinB = -lambda * Math.sin(theta);
    const cosB = Math.sqrt(Math.max(0, 1 - sinB * sinB));
    const xB = R * Math.cos(theta) + L * cosB;
    const rx = R * Math.cos(theta) + L * cosB - xB;
    const ry = R * Math.sin(theta) + L * sinB;
    return {
      kind: 'slider-crank',
      detected: true,
      label: 'Système Bielle-Manivelle plan (3R + 1P)',
      equationsLatex: [
        '\\overrightarrow{OA} + \\overrightarrow{AB} - x_B\\,\\vec{x} = \\vec{0}',
        `x_B(\\theta) = R\\cos\\theta + L\\sqrt{1 - \\lambda^2\\sin^2\\theta}, \\quad \\lambda = \\frac{R}{L} = ${lambda.toFixed(3)}`,
        `\\sin\\beta = -\\lambda\\sin\\theta`,
      ],
      parameters: { R, L, lambda: Number(lambda.toFixed(3)) },
      residualMm: Math.hypot(rx, ry),
    };
  }

  if (preset === 'screw-gripper') {
    const p =
      Number(project.bddBlocks.find((b) => b.id === 'BLK-SCREW')?.values.find((v) => v.name === 'pas_p')?.value) || 4;
    return {
      kind: 'screw-gripper',
      detected: true,
      label: 'Vis-écrou + double boucle biellette-doigt symétrique',
      equationsLatex: [
        `x_2(\\theta_1) = \\frac{p}{2\\pi}\\,\\theta_1, \\quad p = ${p}\\text{ mm/tr}`,
        '\\|\\overrightarrow{B_1 C_1}\\| = L_b = 62\\text{ mm}, \\quad \\|\\overrightarrow{D_1 C_1}\\| = r_d = 32\\text{ mm}',
      ],
      parameters: { p, L_b: 62, r_d: 32 },
      residualMm: 0,
    };
  }

  if (preset === 'planetary-gear') {
    const Z1 = Number(project.bddBlocks.find((b) => b.id === 'BLK-SUN')?.values.find((v) => v.name === 'dents_Z1')?.value) || 20;
    const Z2 = Number(project.bddBlocks.find((b) => b.id === 'BLK-SAT')?.values.find((v) => v.name === 'dents_Z2')?.value) || 20;
    const Z0 = Number(project.bddBlocks.find((b) => b.id === 'BLK-RING')?.values.find((v) => v.name === 'dents_Z0')?.value) || 60;
    return {
      kind: 'planetary-gear',
      detected: true,
      label: 'Train épicycloïdal Type I — Formule de Willis',
      equationsLatex: [
        `\\frac{\\omega_{0/3}}{\\omega_{1/3}} = -\\frac{Z_1}{Z_0} \\implies r = \\frac{\\omega_{3/0}}{\\omega_{1/0}} = \\frac{Z_1}{Z_1 + Z_0} = ${(Z1 / (Z1 + Z0)).toFixed(3)}`,
        `\\text{Entraxe : } Z_0 = Z_1 + 2Z_2 \\;(${Z0} ${Z0 === Z1 + 2 * Z2 ? '=' : '\\ne'} ${Z1 + 2 * Z2}), \\quad \\text{Montage } k=3 : \\frac{Z_1+Z_0}{3} = ${((Z1 + Z0) / 3).toFixed(2)}`,
      ],
      parameters: { Z1, Z2, Z0 },
      residualMm: Math.abs(Z0 - (Z1 + 2 * Z2)),
    };
  }

  return {
    kind: 'general',
    detected: false,
    label: 'Cinématique générale 3D (solveur BFS)',
    equationsLatex: [
      '\\sum_{k \\in \\mathcal{B}_i} \\{\\mathcal{V}(S_{k+1}/S_k)\\} = \\{0\\}',
    ],
    parameters: {},
    residualMm: 0,
  };
}
