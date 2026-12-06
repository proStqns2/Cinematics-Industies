import type {
  AxisName,
  JointType,
  KinematicJoint,
  KinematicLinkSegment,
  MechaProject,
  SolidClass,
  Vec3,
} from '../../types/mecha';
import { createJoint } from '../../utils/mechanicalCalc';

export interface SnapResult {
  x: number;
  y: number;
  z: number;
  snappedToJointId: string | null;
  snappedToJointLabel: string | null;
  suggestedSolidId: string | null;
  guideX: number | null;
  guideY: number | null;
  distanceMm: number;
}

export interface AttachmentIssue {
  jointId: string;
  centerLabel: string;
  kind: 'self_loop' | 'missing_solid' | 'disconnected_component' | 'unlinked_geometry';
  severity: 'error' | 'warning';
  message: string;
  fixHint: string;
}

export interface AttachmentAuditReport {
  validCount: number;
  issueCount: number;
  issues: AttachmentIssue[];
  reachableSolids: string[];
  floatingJointIds: string[];
}

const SOLID_PALETTE = [
  '#00F5D4',
  '#F59E0B',
  '#10B981',
  '#F43F5E',
  '#A78BFA',
  '#38BDF8',
  '#FB923C',
  '#E879F9',
  '#2DD4BF',
  '#FACC15',
];

/**
 * Resolves a magnetic position in world mm coordinates:
 *  1. Snaps strongly to an existing joint center within `magnetRadiusMm`
 *  2. Generates H / V alignment guides when aligned within `guideTolMm`
 *  3. Otherwise snaps smoothly to the active millimeter grid
 */
export function resolveMagneticSnap(
  raw: { x: number; y: number; z?: number },
  joints: KinematicJoint[],
  options: {
    gridMm?: number;
    magnetRadiusMm?: number;
    guideTolMm?: number;
    ignoreJointId?: string | null;
    allowCoincidentSnap?: boolean;
  } = {}
): SnapResult {
  const grid = Math.max(1, options.gridMm ?? 10);
  const magnetR = options.magnetRadiusMm ?? 18;
  const guideTol = options.guideTolMm ?? 7;
  const z = raw.z ?? 0;

  let closestJoint: KinematicJoint | null = null;
  let closestDist = Infinity;

  let guideX: number | null = null;
  let guideY: number | null = null;
  let bestDx = guideTol;
  let bestDy = guideTol;

  for (const j of joints) {
    if (options.ignoreJointId && j.id === options.ignoreJointId) continue;
    const dx = Math.abs(raw.x - j.position.x);
    const dy = Math.abs(raw.y - j.position.y);
    const d = Math.hypot(dx, dy);

    if (d < closestDist) {
      closestDist = d;
      closestJoint = j;
    }
    if (dx <= bestDx && dy > 4) {
      bestDx = dx;
      guideX = j.position.x;
    }
    if (dy <= bestDy && dx > 4) {
      bestDy = dy;
      guideY = j.position.y;
    }
  }

  if (closestJoint && closestDist <= magnetR && options.allowCoincidentSnap !== false) {
    return {
      x: closestJoint.position.x,
      y: closestJoint.position.y,
      z: closestJoint.position.z,
      snappedToJointId: closestJoint.id,
      snappedToJointLabel: closestJoint.centerLabel,
      suggestedSolidId: closestJoint.solid2 || closestJoint.solid1,
      guideX: closestJoint.position.x,
      guideY: closestJoint.position.y,
      distanceMm: Number(closestDist.toFixed(1)),
    };
  }

  const x = guideX !== null ? guideX : Math.round(raw.x / grid) * grid;
  const y = guideY !== null ? guideY : Math.round(raw.y / grid) * grid;

  return {
    x,
    y,
    z,
    snappedToJointId: null,
    snappedToJointLabel: null,
    suggestedSolidId: closestJoint && closestDist <= magnetR * 2.4 ? closestJoint.solid2 : null,
    guideX,
    guideY,
    distanceMm: Number.isFinite(closestDist) ? Number(closestDist.toFixed(1)) : 999,
  };
}

/**
 * Audits joint attachments in a MechaProject:
 *  - Detects self-loops (S1 === S2)
 *  - Detects references to non-existent solid IDs
 *  - Detects disconnected components not anchored to ground S0
 */
export function auditJointAttachments(project: MechaProject): AttachmentAuditReport {
  const solidSet = new Set(project.solids.map((s) => s.id));
  const groundId = project.solids.find((s) => s.isGround)?.id ?? project.solids[0]?.id ?? 'S0';
  const adj = new Map<string, Set<string>>();
  for (const s of project.solids) adj.set(s.id, new Set());

  const issues: AttachmentIssue[] = [];
  const floatingSet = new Set<string>();

  for (const j of project.joints) {
    if (j.solid1 === j.solid2) {
      floatingSet.add(j.id);
      issues.push({
        jointId: j.id,
        centerLabel: j.centerLabel,
        kind: 'self_loop',
        severity: 'error',
        message: `${j.id} (${j.centerLabel}) relie ${j.solid1} à lui-même.`,
        fixHint: 'Ré-attacher vers un second solide distinct.',
      });
      continue;
    }
    if (!solidSet.has(j.solid1) || !solidSet.has(j.solid2)) {
      floatingSet.add(j.id);
      issues.push({
        jointId: j.id,
        centerLabel: j.centerLabel,
        kind: 'missing_solid',
        severity: 'error',
        message: `${j.id} (${j.centerLabel}) pointe vers un solide inexistant (${j.solid1}/${j.solid2}).`,
        fixHint: 'Rattacher au bâti ou au solide le plus proche.',
      });
      continue;
    }
    adj.get(j.solid1)?.add(j.solid2);
    adj.get(j.solid2)?.add(j.solid1);
  }

  // BFS from ground solid S0
  const visited = new Set<string>();
  if (solidSet.has(groundId)) {
    const queue = [groundId];
    visited.add(groundId);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const nb of adj.get(cur) ?? []) {
        if (!visited.has(nb)) {
          visited.add(nb);
          queue.push(nb);
        }
      }
    }
  }

  for (const j of project.joints) {
    if (floatingSet.has(j.id)) continue;
    if (!visited.has(j.solid1) || !visited.has(j.solid2)) {
      floatingSet.add(j.id);
      issues.push({
        jointId: j.id,
        centerLabel: j.centerLabel,
        kind: 'disconnected_component',
        severity: 'warning',
        message: `${j.id} (${j.centerLabel} : ${j.solid1}↔${j.solid2}) est isolée du bâti ${groundId}.`,
        fixHint: `Ancrer ${j.solid1} sur le solide connecté le plus proche.`,
      });
    }
  }

  return {
    validCount: Math.max(0, project.joints.length - floatingSet.size),
    issueCount: issues.length,
    issues,
    reachableSolids: Array.from(visited),
    floatingJointIds: Array.from(floatingSet),
  };
}

/** Generate next distinct solid ID and color. */
export function createNextSolid(project: MechaProject, customName?: string): SolidClass {
  let k = project.solids.length;
  let id = `S${k}`;
  while (project.solids.some((s) => s.id === id)) {
    k += 1;
    id = `S${k}`;
  }
  const color = SOLID_PALETTE[(k - 1 + SOLID_PALETTE.length) % SOLID_PALETTE.length];
  const label = customName?.trim() || `Solide ${id}`;
  return {
    id,
    name: label,
    shortName: label.slice(0, 12),
    color,
    isGround: false,
    role: 'Classe d’équivalence cinématique',
    parts: [label],
    material: 'Acier S235 / Alu 6061',
  };
}

/** Generate next unique joint label letter (O, A, B, C, ..., Z, A1, ...). */
export function nextCenterLabel(joints: KinematicJoint[]): string {
  const letters = 'OABCDEFGHIJKLMNPQRSTUVWXYZ';
  const used = new Set(joints.map((j) => j.centerLabel));
  for (let i = 0; i < letters.length; i++) {
    if (!used.has(letters[i])) return letters[i];
  }
  let n = 1;
  while (used.has(`P${n}`)) n += 1;
  return `P${n}`;
}

/**
 * Generates clean unique joint ID (L01, L12, L23, etc.).
 */
export function nextJointId(project: MechaProject, solid1: string, solid2: string): string {
  const n1 = solid1.replace(/\D/g, '') || '0';
  const n2 = solid2.replace(/\D/g, '') || '1';
  const base = `L${n1}${n2}`;
  if (!project.joints.some((j) => j.id === base)) return base;
  let suffix = 2;
  while (project.joints.some((j) => j.id === `${base}_${suffix}`)) suffix += 1;
  return `${base}_${suffix}`;
}

/**
 * Smart placement of a joint with optional Auto-Chain (creates next solid & rigid link bar automatically).
 */
export function placeJointSmart(
  project: MechaProject,
  params: {
    type: JointType;
    position: Vec3;
    axis: AxisName;
    solid1: string;
    solid2: string;
    autoChain: boolean;
    snappedFromJointId?: string | null;
  }
): { nextProject: MechaProject; createdJoint: KinematicJoint; nextSolid1: string; nextSolid2: string } {
  let solids = [...project.solids];
  let s1 = params.solid1;
  let s2 = params.solid2;

  // Ensure S0 exists
  if (solids.length === 0) {
    solids.push({
      id: 'S0',
      name: 'Bâti fixe',
      shortName: 'Bâti S0',
      color: '#64748B',
      isGround: true,
      role: 'Référentiel fixe',
      parts: ['Châssis'],
    });
    s1 = 'S0';
  }

  // If snapped onto an existing joint, inherit its trailing solid as solid1
  if (params.snappedFromJointId) {
    const host = project.joints.find((j) => j.id === params.snappedFromJointId);
    if (host) {
      s1 = host.solid2;
    }
  }

  if (!solids.some((s) => s.id === s1)) s1 = solids[0].id;

  // Auto-create solid2 if autoChain enabled or solid1 === solid2 or missing
  if (params.autoChain || !s2 || s2 === s1 || !solids.some((s) => s.id === s2)) {
    if (solids.length === 1 || params.autoChain || s2 === s1 || !solids.some((s) => s.id === s2)) {
      const fresh = createNextSolid({ ...project, solids });
      solids.push(fresh);
      s2 = fresh.id;
    }
  }

  const id = nextJointId(project, s1, s2);
  const centerLabel = nextCenterLabel(project.joints);
  const createdJoint = createJoint({
    id,
    type: params.type,
    solid1: s1,
    solid2: s2,
    centerLabel,
    position: {
      x: Math.round(params.position.x),
      y: Math.round(params.position.y),
      z: Math.round(params.position.z ?? 0),
    },
    axis: params.axis,
  });

  // Automatically draw a crisp rigid link bar from the closest joint sharing `s1` (except ground hatches)
  const segments: KinematicLinkSegment[] = [...project.kinematics.segments];
  const anchorJoint = [...project.joints]
    .reverse()
    .find((j) => j.solid1 === s1 || j.solid2 === s1);

  if (anchorJoint) {
    const dist = Math.hypot(
      anchorJoint.position.x - createdJoint.position.x,
      anchorJoint.position.y - createdJoint.position.y
    );
    if (dist > 4) {
      segments.push({
        solidId: s1,
        from: { ...anchorJoint.position },
        to: { ...createdJoint.position },
        kind: s1 === solids[0]?.id ? 'ground' : 'bar',
        label: s1,
      });
    }
  }

  const nextProject: MechaProject = {
    ...project,
    solids,
    joints: [...project.joints, createdJoint],
    kinematics: {
      ...project.kinematics,
      preset: 'generic',
      segments,
    },
    updatedAt: new Date().toISOString().slice(0, 10),
  };

  return {
    nextProject,
    createdJoint,
    nextSolid1: s2,
    nextSolid2: s2,
  };
}

/**
 * Connects two existing joints with a rigid link segment belonging to a shared solid
 * (and if they don't share a solid, optionally rebinds target.solid1 to bridge them!).
 */
export function connectTwoJointsWithBar(
  project: MechaProject,
  fromJointId: string,
  toJointId: string,
  preferredSolidId?: string
): { nextProject: MechaProject; solidUsed: string; rebound: boolean } | null {
  if (fromJointId === toJointId) return null;
  const ja = project.joints.find((j) => j.id === fromJointId);
  const jb = project.joints.find((j) => j.id === toJointId);
  if (!ja || !jb) return null;

  // Check if they already share a solid
  const shared =
    [ja.solid2, ja.solid1].find((s) => s === jb.solid1 || s === jb.solid2) ?? null;

  let rebound = false;
  let solidUsed = preferredSolidId || shared || ja.solid2;
  let joints = project.joints;

  if (!shared) {
    // Rebind jb's non-ground solid (or solid1) so kinematics graph is truly connected!
    const groundId = project.solids.find((s) => s.isGround)?.id ?? 'S0';
    solidUsed = ja.solid2 !== groundId ? ja.solid2 : ja.solid1;
    joints = project.joints.map((j) => {
      if (j.id !== jb.id) return j;
      if (j.solid2 !== solidUsed) {
        rebound = true;
        return { ...j, solid1: solidUsed };
      }
      if (j.solid1 !== solidUsed) {
        rebound = true;
        return { ...j, solid2: solidUsed };
      }
      return j;
    });
  }

  const alreadyHasSeg = project.kinematics.segments.some(
    (seg) =>
      seg.solidId === solidUsed &&
      ((Math.hypot(seg.from.x - ja.position.x, seg.from.y - ja.position.y) < 3 &&
        Math.hypot(seg.to.x - jb.position.x, seg.to.y - jb.position.y) < 3) ||
        (Math.hypot(seg.to.x - ja.position.x, seg.to.y - ja.position.y) < 3 &&
          Math.hypot(seg.from.x - jb.position.x, seg.from.y - jb.position.y) < 3))
  );

  const segments: KinematicLinkSegment[] = alreadyHasSeg
    ? project.kinematics.segments
    : [
        ...project.kinematics.segments,
        {
          solidId: solidUsed,
          from: { ...ja.position },
          to: { ...jb.position },
          kind: 'bar',
          label: solidUsed,
        },
      ];

  return {
    nextProject: {
      ...project,
      joints,
      kinematics: { ...project.kinematics, preset: 'generic', segments },
      updatedAt: new Date().toISOString().slice(0, 10),
    },
    solidUsed,
    rebound,
  };
}

/**
 * Rebuilds rigid link bars cleanly whenever a joint moves so attached bars stretch cleanly with it!
 */
export function moveJointWithAttachedSegments(
  project: MechaProject,
  jointId: string,
  nextPos: Vec3
): MechaProject {
  const prev = project.joints.find((j) => j.id === jointId);
  if (!prev) return project;

  const isNearPrev = (pt: Vec3) =>
    Math.hypot(pt.x - prev.position.x, pt.y - prev.position.y) <= 4.5;

  const nextSegments = project.kinematics.segments.map((seg) => {
    let from = seg.from;
    let to = seg.to;
    if (isNearPrev(seg.from)) from = { ...nextPos };
    if (isNearPrev(seg.to)) to = { ...nextPos };
    return from === seg.from && to === seg.to ? seg : { ...seg, from, to };
  });

  return {
    ...project,
    kinematics: { ...project.kinematics, preset: 'generic', segments: nextSegments },
    joints: project.joints.map((j) =>
      j.id === jointId ? { ...j, position: { ...nextPos } } : j
    ),
    updatedAt: new Date().toISOString().slice(0, 10),
  };
}

/**
 * Auto-repairs all floating / self-loop / missing-solid attachments in one click.
 */
export function autoRepairJointAttachments(project: MechaProject): {
  nextProject: MechaProject;
  repairedCount: number;
} {
  const audit = auditJointAttachments(project);
  if (audit.issueCount === 0) return { nextProject: project, repairedCount: 0 };

  let solids = [...project.solids];
  if (solids.length === 0) {
    solids.push({
      id: 'S0',
      name: 'Bâti fixe',
      shortName: 'Bâti S0',
      color: '#64748B',
      isGround: true,
      role: 'Référentiel fixe',
      parts: ['Bâti'],
    });
  }
  const solidSet = new Set(solids.map((s) => s.id));
  const groundId = solids.find((s) => s.isGround)?.id ?? solids[0].id;
  const connectedSet = new Set<string>(audit.reachableSolids.length ? audit.reachableSolids : [groundId]);

  let repairedCount = 0;
  const joints = project.joints.map((j) => {
    let s1 = j.solid1;
    let s2 = j.solid2;
    let changed = false;

    if (!solidSet.has(s1)) {
      s1 = groundId;
      changed = true;
    }
    if (!solidSet.has(s2) || s2 === s1) {
      const other = solids.find((s) => s.id !== s1);
      if (other) {
        s2 = other.id;
      } else {
        const fresh = createNextSolid({ ...project, solids });
        solids.push(fresh);
        solidSet.add(fresh.id);
        s2 = fresh.id;
      }
      changed = true;
    }
    if (!connectedSet.has(s1) && !connectedSet.has(s2)) {
      // Find nearest joint whose solid is connected
      let bestSolid = groundId;
      let bestDist = Infinity;
      for (const other of project.joints) {
        if (other.id === j.id) continue;
        const cand = connectedSet.has(other.solid2)
          ? other.solid2
          : connectedSet.has(other.solid1)
            ? other.solid1
            : null;
        if (!cand) continue;
        const d = Math.hypot(other.position.x - j.position.x, other.position.y - j.position.y);
        if (d < bestDist) {
          bestDist = d;
          bestSolid = cand;
        }
      }
      if (s2 !== bestSolid) {
        s1 = bestSolid;
        connectedSet.add(s2);
        changed = true;
      }
    } else if (connectedSet.has(s1)) {
      connectedSet.add(s2);
    } else if (connectedSet.has(s2)) {
      connectedSet.add(s1);
    }

    if (changed) {
      repairedCount += 1;
      return { ...j, solid1: s1, solid2: s2 };
    }
    return j;
  });

  // Add connecting segments between joints sharing solids where no bar exists
  const segments = [...project.kinematics.segments];
  for (let i = 0; i < joints.length; i++) {
    for (let k = i + 1; k < joints.length; k++) {
      const a = joints[i];
      const b = joints[k];
      const shared = [a.solid2, a.solid1].find(
        (s) => s !== groundId && (s === b.solid1 || s === b.solid2)
      );
      if (!shared) continue;
      const dist = Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y);
      if (dist < 5) continue;
      const exists = segments.some(
        (seg) =>
          seg.solidId === shared &&
          ((Math.hypot(seg.from.x - a.position.x, seg.from.y - a.position.y) < 5 &&
            Math.hypot(seg.to.x - b.position.x, seg.to.y - b.position.y) < 5) ||
            (Math.hypot(seg.to.x - a.position.x, seg.to.y - a.position.y) < 5 &&
              Math.hypot(seg.from.x - b.position.x, seg.from.y - b.position.y) < 5))
      );
      if (!exists) {
        segments.push({
          solidId: shared,
          from: { ...a.position },
          to: { ...b.position },
          kind: 'bar',
          label: shared,
        });
      }
    }
  }

  return {
    nextProject: {
      ...project,
      solids,
      joints,
      kinematics: { ...project.kinematics, preset: 'generic', segments },
      updatedAt: new Date().toISOString().slice(0, 10),
    },
    repairedCount,
  };
}
