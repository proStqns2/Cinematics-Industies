/**
 * ============================================================================
 * SI-CAD V15 — FEATURE ACTIONS (imperative, framework free)
 *
 * Pure-ish command functions operating on the zustand store. Every command
 * pushes a **labelled** history entry so the timeline reads like a real
 * SolidWorks / Fusion 360 feature history ("Perçage ISO M8", "Union CSG …").
 * ============================================================================
 */

import * as THREE from 'three';
import type { JointType, MechaProject } from '../../../types/mecha';
import { JOINT_CATALOG } from '../../../utils/mechanicalCalc';
import { buildTransientProviderHeaders } from '../../../engine/freeLlmGateway';
import { runWithEffectPipeline } from '../../shared/effectPipeline';
import { buildSingleCadGeometry, buildSketchExtrudeGeometry, triggerFileDownload } from '../geometry/cadGeometryBuilder';
import { evaluateCsgBoolean, type CsgOpKind } from '../geometry/csgBooleanEngine';
import {
  CAD_MATERIALS,
  CAD_PART_CATALOG,
  CAD_MATE_META,
  ISO_METRIC_HOLES,
  CadCopilotApiResponseZod,
  createCadPart,
  type CadAssemblyMate,
  type CadCopilotApiResponse,
  type CadCopilotOperation,
  type CadFeaturePart,
  type CadMateType,
  type CadPartKind,
  type SketchProfile2D,
} from '../model/siCadSchema';
import type { SiCadStudioState } from '../state/siCadStore';

type Get = () => SiCadStudioState;

export interface ActionContext {
  get: Get;
  notify: (msg: string) => void;
}

const CSG_LABEL: Record<CsgOpKind, string> = { union: 'Union', subtract: 'Coupe', intersect: 'Inter' };
const CSG_ORIGIN: Record<CsgOpKind, CadFeaturePart['featureOrigin']> = {
  union: 'csg_union',
  subtract: 'csg_cut',
  intersect: 'csg_intersect',
};

function bakeCsgPart(
  target: CadFeaturePart,
  op: CsgOpKind,
  res: {
    positions: number[];
    triangles: number;
    volumeMm3: number;
    surfaceAreaMm2: number;
    centerOffset: [number, number, number];
    durationMs: number;
  },
  sourceBName: string,
  originOverride?: CadFeaturePart['featureOrigin'],
  nameOverride?: string,
  notesOverride?: string
): CadFeaturePart {
  return {
    ...target,
    id: `${originOverride ?? op}-${Date.now().toString(36)}`,
    name: nameOverride ?? `${CSG_LABEL[op]}_${target.name.slice(0, 12)}`,
    kind: 'csg_result',
    position: res.centerOffset,
    rotationDeg: [0, 0, 0],
    featureOrigin: originOverride ?? CSG_ORIGIN[op],
    csgData: {
      op,
      sourceAName: target.name,
      sourceBName,
      positions: res.positions,
      triangles: res.triangles,
      volumeMm3: res.volumeMm3,
      surfaceAreaMm2: res.surfaceAreaMm2,
    },
    notes:
      notesOverride ??
      `CSG ${op.toUpperCase()} (${target.name} / ${sourceBName}) · ${res.triangles} tris · ${(
        res.volumeMm3 / 1000
      ).toFixed(2)} cm³ (${res.durationMs} ms)`,
  };
}

/* ── CSG boolean between two bodies ───────────────────────────────────────── */

export function runCsgBoolean(ctx: ActionContext, op: CsgOpKind): boolean {
  const { get, notify } = ctx;
  const state = get();
  const target = state.parts.find((p) => p.id === state.selectedPartId);
  const tool = state.parts.find((p) => p.id === state.csgToolPartId && p.id !== state.selectedPartId);
  if (!target || !tool) {
    notify('Sélectionnez une pièce cible et une pièce outil distincte.');
    return false;
  }
  try {
    const geoA = buildSingleCadGeometry(target);
    const geoB = buildSingleCadGeometry(tool);
    const res = evaluateCsgBoolean(
      geoA,
      target.position,
      target.rotationDeg,
      geoB,
      tool.position,
      tool.rotationDeg,
      op
    );
    geoA.dispose();
    geoB.dispose();
    res.geometry.dispose();

    const baked = bakeCsgPart(target, op, res, tool.name);
    const nextParts = state.csgKeepOriginals
      ? [...state.parts, baked]
      : state.parts.filter((p) => p.id !== target.id && p.id !== tool.id).concat(baked);

    get().pushHistory(`Booléen CSG ${CSG_LABEL[op]} · ${target.name}`);
    get().setPartsSilent(nextParts);
    get().setSelectedPartId(baked.id);
    get().setTimelineLimit(null);
    notify(
      `Booléen ${CSG_LABEL[op]} terminé en ${res.durationMs} ms · ${res.triangles.toLocaleString(
        'fr-FR'
      )} triangles · ${(res.volumeMm3 / 1000).toFixed(2)} cm³.`
    );
    return true;
  } catch (err) {
    notify(err instanceof Error ? err.message : 'Échec de l’opération booléenne CSG.');
    return false;
  }
}

/* ── ISO metric hole wizard (real subtraction) ────────────────────────────── */

export function applyIsoHole(ctx: ActionContext): boolean {
  const { get, notify } = ctx;
  const state = get();
  const target = state.parts.find((p) => p.id === state.selectedPartId);
  if (!target) {
    notify('Sélectionnez une pièce cible pour percer un trou ISO.');
    return false;
  }
  const spec = ISO_METRIC_HOLES.find((h) => h.code === state.holeIsoCode) ?? ISO_METRIC_HOLES[4];
  const dia = state.holeFit === 'clearance' ? spec.clearanceMm : spec.tapDrillMm;
  try {
    const geoA = buildSingleCadGeometry(target);
    const drillLen =
      Math.max(target.dimensions.width, target.dimensions.height, target.dimensions.depth, 80) * 2.5;
    const drill = new THREE.CylinderGeometry(dia / 2, dia / 2, drillLen, 40);
    const rotB: [number, number, number] =
      state.holeAxis === 'x' ? [0, 0, 90] : state.holeAxis === 'z' ? [90, 0, 0] : [0, 0, 0];
    const res = evaluateCsgBoolean(
      geoA,
      target.position,
      target.rotationDeg,
      drill,
      target.position,
      rotB,
      'subtract'
    );
    geoA.dispose();
    drill.dispose();
    res.geometry.dispose();

    const drilled = bakeCsgPart(
      target,
      'subtract',
      res,
      `Perçage ISO ${spec.code} Ø${dia} mm`,
      'hole_iso',
      `${target.name}_${spec.code}`,
      `Perçage ISO ${spec.code} (${state.holeFit === 'clearance' ? 'passage' : 'avant-trou taraudé'}) Ø${dia} mm, axe ${state.holeAxis.toUpperCase()}`
    );
    get().pushHistory(`Perçage ISO ${spec.code} · ${target.name}`);
    get().setPartsSilent(state.parts.map((p) => (p.id === target.id ? drilled : p)));
    get().setSelectedPartId(drilled.id);
    notify(`Perçage ISO ${spec.code} (Ø${dia} mm) usiné par soustraction CSG en ${res.durationMs} ms.`);
    return true;
  } catch (err) {
    notify(err instanceof Error ? err.message : 'Échec du perçage ISO.');
    return false;
  }
}

/* ── Mirror (plane symmetry) ──────────────────────────────────────────────── */

export function mirrorSelected(ctx: ActionContext, axis: 'x' | 'z'): boolean {
  const { get, notify } = ctx;
  const state = get();
  const src = state.parts.find((p) => p.id === state.selectedPartId);
  if (!src) {
    notify('Sélectionnez une pièce à symétriser.');
    return false;
  }
  const mirrored: CadFeaturePart = {
    ...src,
    id: `mir-${Date.now().toString(36)}`,
    name: `${src.name}_Sym${axis.toUpperCase()}`,
    position: [
      axis === 'x' ? -src.position[0] : src.position[0],
      src.position[1],
      axis === 'z' ? -src.position[2] : src.position[2],
    ],
    rotationDeg: [
      src.rotationDeg[0],
      axis === 'x' ? -src.rotationDeg[1] : 180 - src.rotationDeg[1],
      src.rotationDeg[2],
    ],
    featureOrigin: 'mirror',
  };
  get().pushHistory(`Symétrie ${src.name}`);
  get().setPartsSilent([...state.parts, mirrored]);
  get().setSelectedPartId(mirrored.id);
  notify(`Symétrie « ${mirrored.name} » créée (plan ${axis.toUpperCase()}).`);
  return true;
}

/* ── 2D sketch → extrude boss / cut / revolve ─────────────────────────────── */

export function sketchExtrudeBoss(
  ctx: ActionContext,
  profile: SketchProfile2D,
  depthMm: number,
  bevelMm: number,
  name: string
): void {
  const { get, notify } = ctx;
  const state = get();
  const created = createCadPart('extrude_box', {
    name: name || `Bossage_${state.parts.length + 1}`,
    position: [0, depthMm / 2, 0],
  });
  const sketched: CadFeaturePart = {
    ...created,
    kind: 'sketch_extrude',
    dimensions: { ...created.dimensions, height: depthMm, chamferMm: bevelMm },
    sketchProfile: profile,
    featureOrigin: 'sketch',
    notes: `Esquisse ${profile.shapeLabel ?? '2D'} (plan ${profile.plane.toUpperCase()}) · extrusion ${depthMm} mm`,
  };
  get().pushHistory(`Extrusion ${sketched.name}`);
  get().setPartsSilent([...state.parts, sketched]);
  get().setSelectedPartId(sketched.id);
  get().setCenterView('viewport');
  notify(`Bossage 3D « ${sketched.name} » extrudé (${depthMm} mm).`);
}

export function sketchCutExtrude(
  ctx: ActionContext,
  profile: SketchProfile2D,
  depthMm: number
): boolean {
  const { get, notify } = ctx;
  const state = get();
  const target = state.parts.find((p) => p.id === state.selectedPartId);
  if (!target) {
    notify('Sélectionnez une pièce cible avant un enlèvement de matière.');
    return false;
  }
  try {
    const geoA = buildSingleCadGeometry(target);
    const geoCut = buildSketchExtrudeGeometry(profile, Math.max(depthMm, target.dimensions.height * 2.2), 0);
    const res = evaluateCsgBoolean(geoA, target.position, target.rotationDeg, geoCut, target.position, [0, 0, 0], 'subtract');
    geoA.dispose();
    geoCut.dispose();
    res.geometry.dispose();
    const updated = bakeCsgPart(
      target,
      'subtract',
      res,
      `Esquisse ${profile.plane.toUpperCase()}`,
      'csg_cut',
      `${target.name}_Cut`,
      `Enlèvement de matière esquisse ${profile.plane.toUpperCase()} · ${res.triangles} tris`
    );
    get().pushHistory(`Enlèvement esquisse · ${target.name}`);
    get().setPartsSilent(state.parts.map((p) => (p.id === target.id ? updated : p)));
    get().setSelectedPartId(updated.id);
    get().setCenterView('viewport');
    notify(`Enlèvement de matière CSG exécuté en ${res.durationMs} ms.`);
    return true;
  } catch (err) {
    notify(err instanceof Error ? err.message : 'Échec de l’enlèvement de matière.');
    return false;
  }
}

export function sketchRevolve(
  ctx: ActionContext,
  profile: SketchProfile2D,
  angleDeg: number,
  name: string
): void {
  const { get, notify } = ctx;
  const state = get();
  const created = createCadPart('revolve_pulley', {
    name: name || `Révolution_${state.parts.length + 1}`,
    position: [0, 26, 0],
  });
  const revolved: CadFeaturePart = {
    ...created,
    kind: 'sketch_revolve',
    sketchProfile: { ...profile, revolveAngleDeg: angleDeg },
    featureOrigin: 'revolve',
    notes: `Révolution ${angleDeg}° autour de l'axe Y`,
  };
  get().pushHistory(`Révolution ${revolved.name}`);
  get().setPartsSilent([...state.parts, revolved]);
  get().setSelectedPartId(revolved.id);
  get().setCenterView('viewport');
  notify(`Révolution « ${revolved.name} » (${angleDeg}°) générée.`);
}

/* ── Live import / JSON load ──────────────────────────────────────────────── */

export function createMateCommand(
  ctx: ActionContext,
  input: { type: CadMateType; partA: string; partB: string }
): CadAssemblyMate | null {
  const { get, notify } = ctx;
  const state = get();
  if (!input.partA || !input.partB || input.partA === input.partB) {
    notify('Sélectionnez deux pièces distinctes pour créer une contrainte.');
    return null;
  }
  const meta = CAD_MATE_META[input.type];
  const partA = state.parts.find((p) => p.id === input.partA);
  const partB = state.parts.find((p) => p.id === input.partB);
  const mate = get().addMate({
    type: input.type,
    partA: input.partA,
    partB: input.partB,
    name: `${meta.label} #${state.mates.length + 1}`,
  });
  if (!mate) return null;
  if (partA && partB && !partB.locked) {
    // Imported lazily to keep this module free of solver side effects.
    import('../model/siCadSchema').then(({ solveMatePositionSnap }) => {
      const snapped = solveMatePositionSnap(partA, partB, input.type, 0);
      get().setPartsSilent(
        get().parts.map((p) => (p.id === partB.id ? { ...p, position: snapped } : p))
      );
    });
  }
  notify(`Contrainte « ${mate.name} » résolue & alignée 3D (${meta.dof} DDL).`);
  return mate;
}

/* ── Multimodal AI copilot ────────────────────────────────────────────────── */

export interface CopilotRunResult {
  ok: boolean;
  response?: CadCopilotApiResponse;
  error?: string;
}

export async function runCopilot(
  ctx: ActionContext,
  params: { prompt: string; assemblyName: string; geminiApiKey?: string }
): Promise<CopilotRunResult> {
  const { get } = ctx;
  const state = get();
  const prompt = params.prompt.trim();
  if (prompt.length < 2) return { ok: false, error: 'Invite trop courte.' };
  get().setHandledOps({});

  const payloadParts = state.parts.map((p) => ({
    ...p,
    densityKgM3: (CAD_MATERIALS[p.materialId] ?? CAD_MATERIALS.alu_6061).densityKgM3,
  }));
  const transientHeaders = await buildTransientProviderHeaders(
    params.geminiApiKey?.trim() || undefined
  );

  const res = await runWithEffectPipeline(
    async () => {
      const resp = await fetch('/api/v1/si-cad/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...transientHeaders },
        body: JSON.stringify({
          prompt,
          assemblyName: params.assemblyName,
          parts: payloadParts,
          mates: state.mates,
          imageBase64: state.copilot.image?.base64,
          imageMimeType: state.copilot.image?.mime,
          providerPreference: 'auto',
        }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = await resp.json();
      const checked = CadCopilotApiResponseZod.safeParse(json);
      if (!checked.success) throw new Error('Réponse Copilote SI-CAD non conforme au schéma Zod.');
      return checked.data;
    },
    { label: 'si-cad-copilot', timeoutMs: 22_000, retries: 1 }
  );

  if (res.ok && res.value) return { ok: true, response: res.value };
  return {
    ok: false,
    error:
      typeof res.error === 'string'
        ? res.error
        : 'message' in (res.error ?? {})
          ? String((res.error as { message: string }).message)
          : 'Copilote IA indisponible.',
  };
}

export function applyCopilotOperation(ctx: ActionContext, op: CadCopilotOperation): void {
  const { get, notify } = ctx;
  const state = get();

  if (op.tool === 'add_part') {
    const payload = op.payload as Record<string, unknown>;
    const kind = (
      typeof payload.kind === 'string' && CAD_PART_CATALOG.some((c) => c.kind === payload.kind)
        ? payload.kind
        : 'chamfer_block'
    ) as CadPartKind;
    const position = (
      Array.isArray(payload.position) && payload.position.length === 3
        ? [
            Number(payload.position[0]) || 0,
            Number(payload.position[1]) || 16,
            Number(payload.position[2]) || 0,
          ]
        : undefined
    ) as [number, number, number] | undefined;
    const materialId =
      typeof payload.materialId === 'string' && payload.materialId in CAD_MATERIALS
        ? payload.materialId
        : 'alu_6061';
    const dims =
      typeof payload.dimensions === 'object' && payload.dimensions
        ? (payload.dimensions as Record<string, unknown>)
        : {};
    const base = CAD_PART_CATALOG.find((c) => c.kind === kind)!.defaultDims;
    const created = createCadPart(kind, {
      name: typeof payload.name === 'string' ? payload.name : op.title.slice(0, 32),
      materialId,
      position,
      dimensions: {
        ...base,
        ...(typeof dims.width === 'number' ? { width: dims.width } : {}),
        ...(typeof dims.height === 'number' ? { height: dims.height } : {}),
        ...(typeof dims.depth === 'number' ? { depth: dims.depth } : {}),
        ...(typeof dims.radius === 'number' ? { radius: dims.radius } : {}),
        ...(typeof dims.innerRadius === 'number' ? { innerRadius: dims.innerRadius } : {}),
        ...(typeof dims.teeth === 'number' ? { teeth: Math.round(dims.teeth) } : {}),
        ...(typeof dims.moduleMm === 'number' ? { moduleMm: dims.moduleMm } : {}),
        ...(typeof dims.chamferMm === 'number' ? { chamferMm: dims.chamferMm } : {}),
        ...(typeof dims.boltCount === 'number' ? { boltCount: Math.round(dims.boltCount) } : {}),
      },
    });
    get().insertParts([created], `IA · ajout ${created.name}`);
    notify(`Approuvé : pièce « ${created.name} » ajoutée.`);
  } else if (op.tool === 'optimize_mass' || op.tool === 'update_part') {
    const partId = String(op.payload.partId ?? '');
    const materialId = String(op.payload.materialId ?? 'alu_6061');
    if (partId && materialId in CAD_MATERIALS) {
      get().pushHistory(`IA · matériau ${CAD_MATERIALS[materialId].label}`);
      get().setPartsSilent(
        state.parts.map((p) => (p.id === partId ? { ...p, materialId } : p))
      );
      notify(`Approuvé : matériau mis à jour → ${CAD_MATERIALS[materialId].label}.`);
    }
  }
  get().setHandledOps({ ...get().handledOps, [op.id]: 'approved' });
}

/* ── Cross-studio synchronisation (ISO 3952 ↔ SysML BDD) ──────────────────── */

export function buildStudioProjectFromAssembly(
  state: SiCadStudioState,
  activeProject: MechaProject,
  totalMassKg: number,
  partMasses?: Map<string, number>
): MechaProject {
  const active = state.parts.filter((p) => !p.suppressed);
  const palette = ['#94A3B8', '#00F5D4', '#20B879', '#38BDF8', '#F59E0B', '#A78BFA'];

  const solids = active.map((p, i) => ({
    id: `S${i}`,
    name: p.name,
    shortName: `S${i}`,
    color: p.customColor || palette[i % palette.length],
    isGround: i === 0 || p.locked,
    parts: [p.name],
    role: `${p.kind} · ${(CAD_MATERIALS[p.materialId] ?? CAD_MATERIALS.alu_6061).label}`,
    material: (CAD_MATERIALS[p.materialId] ?? CAD_MATERIALS.alu_6061).label,
  }));

  const idMap = new Map(active.map((p, i) => [p.id, `S${i}`]));
  const joints = state.mates
    .map((m, i) => {
      const s1 = idMap.get(m.partA);
      const s2 = idMap.get(m.partB);
      if (!s1 || !s2) return null;
      const jType = (CAD_MATE_META[m.type].isoLink || 'pivot') as JointType;
      const spec = JOINT_CATALOG[jType];
      const pA = active.find((x) => x.id === m.partA);
      return {
        id: `L${i + 1}`,
        name: m.name,
        type: jType,
        solid1: s1,
        solid2: s2,
        position: {
          x: Math.round(pA?.position[0] ?? 0),
          y: Math.round(pA?.position[1] ?? 0),
          z: Math.round(pA?.position[2] ?? 0),
        },
        axis: 'z' as const,
        centerLabel: `O${i + 1}`,
        dof: spec.getDof('z'),
        ddl: spec.ddl,
        confidence: 95,
        geometricCondition: spec.geometryDesc,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const bddBlocks = solids.map((s, i) => ({
    id: `blk-${s.id}`,
    name: s.name,
    stereotype: s.isGround ? ('system' as const) : ('subsystem' as const),
    solidIds: [s.id],
    values: [
      { name: 'matériau', value: s.material ?? 'Alu 6061', unit: '-' },
      { name: 'masse', value: Number((partMasses?.get(active[i]?.id ?? '') ?? 0.1).toFixed(3)), unit: 'kg' },
    ],
    parts: [s.name],
    operations: ['simuler3D()', 'exporterSTEP()'],
  }));

  return {
    ...activeProject,
    id: `sicad-sync-${Date.now().toString(36)}`,
    name: state.assemblyName,
    subtitle: `Synchronisé depuis SI-CAD (${solids.length} pièces, ${joints.length} liaisons)`,
    sourceSummary: `Assemblage CAO 3D paramétrique · ${totalMassKg.toFixed(3)} kg total.`,
    solids,
    joints,
    bddBlocks,
  };
}

/* ── Export helpers ───────────────────────────────────────────────────────── */

export function downloadCadJson(state: SiCadStudioState): void {
  const slug = state.assemblyName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'si_cad';
  triggerFileDownload(
    JSON.stringify(
      {
        schema: 'si-cad/2',
        name: state.assemblyName,
        parts: state.parts,
        mates: state.mates,
        variables: state.variables,
      },
      null,
      2
    ),
    `${slug}.sicad.json`,
    'application/json'
  );
}
