/**
 * SI-STUDIO V10 — Express 5 Modular Router for Premium SI-SPARK Tabs:
 *   1. SI-CAD (Parametric 3D CAD analysis, STEP AP214 / CadQuery / build123d export, multimodal AI copilot)
 *   2. IDE Pro 3D (C# runner proxy / safe AST evaluator + C#/Three.js/GLSL AI copilot)
 *   3. /premium/status (honest probe of optional external runtimes: .NET, Rust/Wasm, Phoenix WS, Temporal, LLM)
 *
 * Security: strict Zod v4 validation, SSRF guard on external runner URLs, zero eval(), zero leaked keys.
 * Author: RYAD YAZIDI — Cinematics Industries
 */

import { Router } from 'express';
import { z } from 'zod';
import {
  extractJsonObjectText,
  listPublicProviders,
  routeLlmCompletion,
  sanitizeErrorMessage,
} from '../llmProviderGateway.mjs';

const BLOCKED_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.goog',
  '100.100.100.200',
  '0.0.0.0',
]);

export function validateExternalRunnerUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return { ok: false, reason: 'missing' };
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      return { ok: false, reason: 'invalid_protocol' };
    }
    const host = u.hostname.toLowerCase();
    if (BLOCKED_HOSTS.has(host) || host.endsWith('.internal') || host.endsWith('.local')) {
      return { ok: false, reason: 'ssrf_blocked_host' };
    }
    if (/^169\.254\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host)) {
      return { ok: false, reason: 'ssrf_blocked_private_ip' };
    }
    return { ok: true, url: u.toString().replace(/\/+$/, '') };
  } catch {
    return { ok: false, reason: 'malformed_url' };
  }
}

const CadPartKindEnum = z.enum([
  'extrude_box',
  'cylinder_shaft',
  'tube_bore',
  'spur_gear',
  'flange_ring',
  'revolve_pulley',
  'torus_seal',
  'chamfer_block',
  'cone_taper',
  'bracket_l',
  'hex_bolt',
  'ball_bearing',
  'rib_gusset',
  'sketch_extrude',
  'sketch_revolve',
  'csg_result',
]);

const CadPartSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(120),
  kind: CadPartKindEnum,
  materialId: z.string().min(1).max(60).default('alu_6061'),
  densityKgM3: z.number().min(50).max(25000).default(2700),
  visible: z.boolean().default(true),
  suppressed: z.boolean().default(false),
  position: z.tuple([z.number(), z.number(), z.number()]).default([0, 0, 0]),
  rotationDeg: z.tuple([z.number(), z.number(), z.number()]).default([0, 0, 0]),
  dimensions: z.object({
    width: z.number().min(1).max(2000).default(60),
    height: z.number().min(1).max(2000).default(24),
    depth: z.number().min(1).max(2000).default(40),
    radius: z.number().min(1).max(1000).default(24),
    innerRadius: z.number().min(0).max(990).default(10),
    teeth: z.number().int().min(6).max(120).default(20),
    moduleMm: z.number().min(0.5).max(20).default(2.5),
    chamferMm: z.number().min(0).max(50).default(2),
    boltCount: z.number().int().min(0).max(24).default(6),
  }),
  patternMode: z.enum(['none', 'circular', 'linear']).default('none'),
  patternCount: z.number().int().min(1).max(16).default(1),
  patternRadius: z.number().min(0).max(1000).default(45),
  patternStep: z.number().min(0).max(1000).default(35),
  csgData: z
    .object({
      op: z.enum(['union', 'subtract', 'intersect']).optional(),
      volumeMm3: z.number().min(0).optional(),
      surfaceAreaMm2: z.number().min(0).optional(),
      triangles: z.number().int().min(0).optional(),
    })
    .passthrough()
    .optional(),
});

const CadMateSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(120).default('Contrainte'),
  type: z.enum([
    'coaxial',
    'coplanar',
    'distance',
    'angle',
    'iso_pivot',
    'iso_glissiere',
    'iso_encastrement',
    'iso_engrenage',
  ]),
  partA: z.string().min(1).max(80),
  partB: z.string().min(1).max(80),
  value: z.number().default(0),
  dof: z.number().int().min(0).max(6).default(1),
});

const CadAnalyzeRequestSchema = z.object({
  assemblyName: z.string().max(140).default('Assemblage SI-CAD'),
  parts: z.array(CadPartSchema).max(200),
  mates: z.array(CadMateSchema).max(300).default([]),
});

const CadExportRequestSchema = CadAnalyzeRequestSchema.extend({
  format: z.enum(['step_ap214', 'cadquery_py', 'build123d_py', 'openscad']).default('step_ap214'),
});

const CadCopilotRequestSchema = z.object({
  prompt: z.string().min(2).max(4000),
  assemblyName: z.string().max(140).default('Assemblage SI-CAD'),
  parts: z.array(CadPartSchema).max(120).default([]),
  mates: z.array(CadMateSchema).max(200).default([]),
  imageBase64: z.string().max(4_000_000).regex(/^[A-Za-z0-9+/]*={0,2}$/).optional(),
  imageMimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']).optional(),
  providerPreference: z.string().max(40).default('auto'),
}).refine(
  (value) => Boolean(value.imageBase64) === Boolean(value.imageMimeType),
  { message: 'imageBase64 et imageMimeType doivent être fournis ensemble.', path: ['imageBase64'] }
);

const CadCopilotOperationSchema = z.object({
  id: z.string().min(1).max(80),
  tool: z.enum(['add_part', 'update_part', 'add_mate', 'optimize_mass', 'audit_note']),
  title: z.string().min(1).max(160),
  rationale: z.string().max(500).default(''),
  payload: z.record(z.string(), z.unknown()),
});

const CadCopilotResponsePayloadSchema = z.object({
  summary: z.string().min(1).max(2000),
  confirmedFacts: z.array(z.string().max(300)).max(10).default([]),
  assumptions: z.array(z.string().max(300)).max(10).default([]),
  warnings: z.array(z.string().max(300)).max(10).default([]),
  proposedOperations: z.array(CadCopilotOperationSchema).max(12).default([]),
});

const IdeExecuteCSharpSchema = z.object({
  code: z.string().min(1).max(60_000),
  params: z.record(z.string(), z.number()).default({}),
  fileName: z.string().max(80).default('Generator.cs'),
});

const IdeCopilotRequestSchema = z.object({
  prompt: z.string().min(2).max(4000),
  activeFile: z.string().max(80).default('Generator.cs'),
  language: z.enum(['csharp', 'typescript', 'glsl', 'json']).default('csharp'),
  currentCode: z.string().max(60_000).default(''),
  diagnostics: z.array(z.string().max(300)).max(20).default([]),
  providerPreference: z.string().max(40).default('auto'),
});

const IdeCopilotResponseSchema = z.object({
  summary: z.string().min(1).max(1500),
  targetFile: z.string().min(1).max(80),
  updatedCode: z.string().min(1).max(60_000),
  suggestedParams: z
    .array(
      z.object({
        name: z.string().min(1).max(40),
        value: z.number(),
        min: z.number(),
        max: z.number(),
        step: z.number().positive().default(1),
      })
    )
    .max(12)
    .default([]),
  notes: z.array(z.string().max(300)).max(8).default([]),
});

function singlePartVolumeMm3(p) {
  const { width, height, depth, radius, innerRadius, teeth, moduleMm } = p.dimensions;
  const r = Math.max(1, radius);
  const ri = Math.max(0, Math.min(r - 0.5, innerRadius));
  const h = Math.max(1, height);
  switch (p.kind) {
    case 'cylinder_shaft':
      return Math.PI * r * r * h;
    case 'tube_bore':
    case 'flange_ring':
      return Math.PI * (r * r - ri * ri) * h;
    case 'spur_gear': {
      const pitchR = Math.max(6, (teeth * moduleMm) / 2);
      const boreR = Math.min(pitchR * 0.65, ri);
      return Math.PI * (pitchR * pitchR * 1.03 - boreR * boreR) * h;
    }
    case 'revolve_pulley':
      return Math.PI * (r * r * 0.86 - ri * ri) * h;
    case 'torus_seal': {
      const tubeR = Math.max(1.5, Math.min(r * 0.45, depth * 0.3));
      return 2 * Math.PI * Math.PI * r * tubeR * tubeR;
    }
    case 'cone_taper':
      return (Math.PI * h * (r * r + r * ri + ri * ri)) / 3;
    case 'bracket_l':
      return width * height * depth * 0.48;
    case 'chamfer_block':
      return width * height * depth * 0.92;
    case 'rib_gusset':
      return width * height * depth * 0.5;
    case 'hex_bolt': {
      const hr = Math.max(radius * 1.6, p.dimensions.innerRadius || radius * 1.8);
      const hh = Math.min(height * 0.35, radius * 1.35);
      return 2.598 * hr * hr * hh + Math.PI * radius * radius * Math.max(1, height - hh);
    }
    case 'ball_bearing':
      return Math.PI * Math.max(1, radius * radius - (p.dimensions.innerRadius || 0) ** 2) * height * 0.68;
    case 'csg_result':
      if (p.csgData && typeof p.csgData.volumeMm3 === 'number' && p.csgData.volumeMm3 > 0) {
        return p.csgData.volumeMm3;
      }
      return width * height * depth;
    default:
      return width * height * depth;
  }
}

function halfExtents(p) {
  const { width, height, depth, radius, teeth, moduleMm } = p.dimensions;
  if (
    p.kind === 'cylinder_shaft' ||
    p.kind === 'tube_bore' ||
    p.kind === 'flange_ring' ||
    p.kind === 'revolve_pulley' ||
    p.kind === 'cone_taper'
  ) {
    return [radius, height / 2, radius];
  }
  if (p.kind === 'spur_gear') {
    const outerR = Math.max(8, (teeth * moduleMm) / 2 + moduleMm);
    return [outerR, height / 2, outerR];
  }
  if (p.kind === 'torus_seal') {
    const tubeR = Math.max(1.5, Math.min(radius * 0.45, depth * 0.3));
    return [radius + tubeR, tubeR, radius + tubeR];
  }
  return [width / 2, height / 2, depth / 2];
}

export function analyzeCadAssemblyServer(parts, mates = []) {
  const active = parts.filter((p) => p.visible && !p.suppressed);
  let totalVolMm3 = 0;
  let totalMassKg = 0;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  const bboxes = [];

  for (const p of active) {
    const count =
      !p.patternMode || p.patternMode === 'none'
        ? 1
        : Math.max(1, Math.min(16, Number(p.patternCount) || 1));
    const volMm3 = singlePartVolumeMm3(p) * count;
    const massKg = volMm3 * 1e-9 * p.densityKgM3;
    totalVolMm3 += volMm3;
    totalMassKg += massKg;
    cx += p.position[0] * massKg;
    cy += p.position[1] * massKg;
    cz += p.position[2] * massKg;
    const [hx, hy, hz] = halfExtents(p);
    bboxes.push({
      id: p.id,
      name: p.name,
      massKg,
      dims: [hx * 2, hy * 2, hz * 2],
      pos: p.position,
      min: [p.position[0] - hx, p.position[1] - hy, p.position[2] - hz],
      max: [p.position[0] + hx, p.position[1] + hy, p.position[2] + hz],
    });
  }

  const cog = totalMassKg > 0 ? [cx / totalMassKg, cy / totalMassKg, cz / totalMassKg] : [0, 0, 0];
  let ixx = 0;
  let iyy = 0;
  let izz = 0;
  for (const b of bboxes) {
    const [w, h, d] = b.dims;
    const dx = b.pos[0] - cog[0];
    const dy = b.pos[1] - cog[1];
    const dz = b.pos[2] - cog[2];
    ixx += (b.massKg / 12) * (h * h + d * d) + b.massKg * (dy * dy + dz * dz);
    iyy += (b.massKg / 12) * (w * w + d * d) + b.massKg * (dx * dx + dz * dz);
    izz += (b.massKg / 12) * (w * w + h * h) + b.massKg * (dx * dx + dy * dy);
  }

  const interferences = [];
  for (let i = 0; i < bboxes.length; i += 1) {
    for (let j = i + 1; j < bboxes.length; j += 1) {
      const a = bboxes[i];
      const b = bboxes[j];
      const ox = Math.min(a.max[0], b.max[0]) - Math.max(a.min[0], b.min[0]);
      const oy = Math.min(a.max[1], b.max[1]) - Math.max(a.min[1], b.min[1]);
      const oz = Math.min(a.max[2], b.max[2]) - Math.max(a.min[2], b.min[2]);
      if (ox > 0.25 && oy > 0.25 && oz > 0.25) {
        const pen = Math.min(ox, oy, oz);
        interferences.push({
          partAId: a.id,
          partAName: a.name,
          partBId: b.id,
          partBName: b.name,
          overlapVolumeCm3: Number(((ox * oy * oz) / 1000).toFixed(3)),
          penetrationMm: Number(pen.toFixed(2)),
          severity: pen >= 2.0 ? 'collision' : 'contact',
        });
      }
    }
  }

  const solids = Math.max(1, active.length);
  const gamma = Math.max(0, mates.length - solids + 1);
  const sumDof = mates.reduce((acc, m) => acc + Math.max(0, Math.min(6, m.dof)), 0);
  const estimatedMobility = Math.max(0, 6 * (solids - 1) - (6 * mates.length - sumDof));
  const hyperstatism3D = estimatedMobility - sumDof + 6 * gamma;

  return {
    activePartsCount: active.length,
    totalVolumeCm3: Number((totalVolMm3 / 1000).toFixed(2)),
    totalMassKg: Number(totalMassKg.toFixed(4)),
    centerOfGravityMm: cog.map((v) => Number(v.toFixed(2))),
    inertiaKgMm2: [Number(ixx.toFixed(1)), Number(iyy.toFixed(1)), Number(izz.toFixed(1))],
    interferences,
    grubler: {
      solids,
      mates: mates.length,
      gamma,
      sumDof,
      estimatedMobility,
      hyperstatism3D,
    },
  };
}

export function generateStepAp214Text(assemblyName, parts) {
  const safeName = String(assemblyName || 'SI_CAD_ASSEMBLY').replace(/['\r\n]/g, '_');
  const now = new Date().toISOString().slice(0, 19);
  const lines = [
    'ISO-10303-21;',
    'HEADER;',
    `FILE_DESCRIPTION(('SI-STUDIO SI-CAD Parametric Assembly Exchange'),'2;1');`,
    `FILE_NAME('${safeName}.step','${now}',('RYAD YAZIDI'),('SI-STUDIO / Cinematics Industries'),'SI-CAD STEP AP214 Generator v10','SI-STUDIO','');`,
    `FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));`,
    'ENDSEC;',
    'DATA;',
    `#10=APPLICATION_CONTEXT('automotive design');`,
    `#11=APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2001,#10);`,
    `#12=PRODUCT('${safeName}','${safeName}','Generated by SI-STUDIO SI-CAD',(#13));`,
    `#13=PRODUCT_CONTEXT('',#10,'mechanical');`,
    `#14=CARTESIAN_POINT('ORIGIN',(0.0,0.0,0.0));`,
    `#15=DIRECTION('AXIS_Z',(0.0,0.0,1.0));`,
    `#16=DIRECTION('REF_X',(1.0,0.0,0.0));`,
    `#17=AXIS2_PLACEMENT_3D('WORLD',#14,#15,#16);`,
  ];

  let eid = 100;
  for (const p of parts.filter((x) => !x.suppressed)) {
    const label = String(p.name).replace(/['\r\n]/g, '_');
    const [px, py, pz] = p.position;
    const { width, height, depth, radius, innerRadius, teeth, moduleMm } = p.dimensions;
    lines.push(
      `/* PART ${p.id} (${p.kind}) material=${p.materialId} W=${width} H=${height} D=${depth} R=${radius} Ri=${innerRadius} Z=${teeth} m=${moduleMm} */`
    );
    lines.push(`#${eid}=CARTESIAN_POINT('${label}_CTR',(${px.toFixed(3)},${py.toFixed(3)},${pz.toFixed(3)}));`);
    lines.push(`#${eid + 1}=AXIS2_PLACEMENT_3D('${label}_FRM',#${eid},#15,#16);`);
    if (p.kind === 'extrude_box' || p.kind === 'chamfer_block' || p.kind === 'bracket_l') {
      lines.push(
        `#${eid + 2}=BLOCK('${label}',#${eid + 1},${width.toFixed(3)},${depth.toFixed(3)},${height.toFixed(3)});`
      );
    } else {
      const rVal = p.kind === 'spur_gear' ? (teeth * moduleMm) / 2 : radius;
      lines.push(
        `#${eid + 2}=RIGHT_CIRCULAR_CYLINDER('${label}',#${eid + 1},${height.toFixed(3)},${rVal.toFixed(3)});`
      );
    }
    lines.push(`#${eid + 3}=MANIFOLD_SOLID_BREP('${label}',#${eid + 2});`);
    eid += 10;
  }

  lines.push('ENDSEC;');
  lines.push('END-ISO-10303-21;');
  return lines.join('\n');
}

export function generateCadQueryPython(assemblyName, parts) {
  const lines = [
    '# -*- coding: utf-8 -*-',
    `# SI-STUDIO SI-CAD — Export paramétrique CadQuery (compatible OpenCascade / FreeCAD / STEP)`,
    `# Assemblage : ${assemblyName} · Développement de RYAD YAZIDI`,
    'import cadquery as cq',
    '',
    `assy = cq.Assembly(name=${JSON.stringify(assemblyName)})`,
    '',
  ];
  for (const p of parts.filter((x) => !x.suppressed)) {
    const v = `part_${p.id.replace(/[^a-zA-Z0-9_]/g, '_')}`;
    const { width, height, depth, radius, innerRadius, chamferMm, teeth, moduleMm } = p.dimensions;
    const [px, py, pz] = p.position;
    if (p.kind === 'cylinder_shaft') {
      lines.push(`${v} = cq.Workplane("XY").circle(${radius}).extrude(${height})`);
    } else if (p.kind === 'tube_bore' || p.kind === 'flange_ring') {
      lines.push(
        `${v} = cq.Workplane("XY").circle(${radius}).circle(${Math.max(1, innerRadius)}).extrude(${height})`
      );
    } else if (p.kind === 'spur_gear') {
      const rPitch = Number(((teeth * moduleMm) / 2).toFixed(2));
      lines.push(
        `# Engrenage ISO Z=${teeth}, m=${moduleMm} mm (cercle primitif R=${rPitch} mm)`
      );
      lines.push(
        `${v} = cq.Workplane("XY").circle(${rPitch + moduleMm}).circle(${Math.max(2, innerRadius)}).extrude(${height})`
      );
    } else {
      lines.push(`${v} = cq.Workplane("XY").box(${width}, ${depth}, ${height})`);
      if (chamferMm > 0 && p.kind === 'chamfer_block') {
        lines.push(`${v} = ${v}.edges().chamfer(${Math.min(chamferMm, height * 0.3).toFixed(2)})`);
      }
    }
    lines.push(
      `assy.add(${v}, name=${JSON.stringify(p.name)}, loc=cq.Location(cq.Vector(${px}, ${pz}, ${py})))`
    );
    lines.push('');
  }
  lines.push(`# Exporter en STEP / STL avec OpenCascade :`);
  lines.push(`# assy.save("${assemblyName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.step")`);
  return lines.join('\n');
}

export function generateBuild123dPython(assemblyName, parts) {
  const lines = [
    `# SI-STUDIO SI-CAD — Export paramétrique build123d (Python B-Rep OpenCascade)`,
    `# Assemblage : ${assemblyName}`,
    'from build123d import *',
    '',
    'components = []',
  ];
  for (const p of parts.filter((x) => !x.suppressed)) {
    const { width, height, depth, radius, innerRadius, teeth, moduleMm } = p.dimensions;
    const [px, py, pz] = p.position;
    if (p.kind === 'extrude_box' || p.kind === 'chamfer_block' || p.kind === 'bracket_l') {
      lines.push(
        `components.append(Pos(${px}, ${pz}, ${py}) * Box(${width}, ${depth}, ${height}))  # ${p.name}`
      );
    } else {
      const r = p.kind === 'spur_gear' ? (teeth * moduleMm) / 2 : radius;
      const hole =
        p.kind === 'tube_bore' || p.kind === 'flange_ring' || p.kind === 'spur_gear'
          ? ` - Cylinder(${Math.max(1, innerRadius)}, ${height + 2})`
          : '';
      lines.push(
        `components.append(Pos(${px}, ${pz}, ${py}) * (Cylinder(${r}, ${height})${hole}))  # ${p.name}`
      );
    }
  }
  lines.push('assembly = Compound(label=' + JSON.stringify(assemblyName) + ', children=components)');
  lines.push('# export_step(assembly, "assembly.step")');
  return lines.join('\n');
}

export function generateOpenScadText(assemblyName, parts) {
  const lines = [
    `// SI-STUDIO SI-CAD — OpenSCAD Export (${assemblyName})`,
    '$fn = 48;',
    '',
  ];
  for (const p of parts.filter((x) => !x.suppressed)) {
    const { width, height, depth, radius, innerRadius, teeth, moduleMm } = p.dimensions;
    const [px, py, pz] = p.position;
    lines.push(`// ${p.name} (${p.kind})`);
    lines.push(`translate([${px}, ${pz}, ${py}]) {`);
    if (p.kind === 'extrude_box' || p.kind === 'chamfer_block' || p.kind === 'bracket_l') {
      lines.push(`  cube([${width}, ${depth}, ${height}], center=true);`);
    } else if (p.kind === 'tube_bore' || p.kind === 'flange_ring' || p.kind === 'spur_gear') {
      const r = p.kind === 'spur_gear' ? (teeth * moduleMm) / 2 : radius;
      lines.push('  difference() {');
      lines.push(`    cylinder(h=${height}, r=${r}, center=true);`);
      lines.push(`    cylinder(h=${height + 2}, r=${Math.max(1, innerRadius)}, center=true);`);
      lines.push('  }');
    } else {
      lines.push(`  cylinder(h=${height}, r=${radius}, center=true);`);
    }
    lines.push('}');
    lines.push('');
  }
  return lines.join('\n');
}

function buildDeterministicCadCopilot(req) {
  const p = req.prompt.toLowerCase();
  const analysis = analyzeCadAssemblyServer(req.parts, req.mates);
  const ops = [];
  const stamp = Date.now().toString(36);
  const add = (name, kind, materialId, position, dimensions, rationale = '') => ops.push({
    id: `op-${stamp}-${ops.length + 1}`, tool: 'add_part', title: name, rationale,
    payload: { name, kind, materialId, position, dimensions },
  });
  const mate = (partA, partB, type = 'coaxial') => ops.push({ id: `mate-${stamp}-${ops.length + 1}`, tool: 'add_mate', title: `${type} · ${partA} / ${partB}`, rationale: 'Contrainte d’assemblage indicative à résoudre dans le workbench.', payload: { partA, partB, type } });

  if (/audit|auditer|analyse.*sc[eè]ne|inspect.*sc[eè]ne/.test(p)) {
    ops.push({ id: `audit-${stamp}`, tool: 'audit_note', title: 'Audit des maillages locaux requis', rationale: 'Les mesures géométriques doivent être calculées sur les objets actuellement chargés.', payload: { note: 'Résultat local à compléter par les diagnostics de scène.' } });
  } else if (/lave[- ]linge|machine\s*(a|à)\s*laver|washing machine/.test(p)) {
    add('Flanc gauche de châssis', 'chamfer_block', 'steel_s235', [-288, 410, 0], { width: 24, height: 820, depth: 560, chamferMm: 1 });
    add('Flanc droit de châssis', 'chamfer_block', 'steel_s235', [288, 410, 0], { width: 24, height: 820, depth: 560, chamferMm: 1 });
    add('Traverse supérieure', 'chamfer_block', 'steel_s235', [0, 808, 0], { width: 600, height: 24, depth: 560, chamferMm: 1 });
    add('Socle du châssis', 'chamfer_block', 'steel_s235', [0, 18, 0], { width: 600, height: 36, depth: 560 });
    add('Cuve étanche Ø510', 'tube_bore', 'abs_polymer', [0, 455, 5], { radius: 255, innerRadius: 235, height: 330 });
    add('Tambour perforé inox Ø460', 'tube_bore', 'inox_316l', [0, 455, 12], { radius: 230, innerRadius: 215, height: 300 });
    add('Arbre Ø30', 'cylinder_shaft', 'steel_42crmo4', [0, 455, -190], { radius: 15, height: 260 });
    add('Poulie menée Ø280', 'spur_gear', 'alu_6061', [0, 455, -225], { radius: 140, innerRadius: 15, height: 16, teeth: 56, moduleMm: 5 });
    add('Moteur électrique sous cuve', 'extrude_box', 'steel_s235', [-175, 265, -215], { width: 150, height: 120, depth: 190 });
    add('Contrepoids', 'chamfer_block', 'steel_s235', [175, 650, 20], { width: 190, height: 105, depth: 75 });
    add('Ressort supérieur gauche', 'cylinder_shaft', 'steel_s235', [-180, 740, 0], { radius: 16, height: 115 });
    add('Ressort supérieur droit', 'cylinder_shaft', 'steel_s235', [180, 740, 0], { radius: 16, height: 115 });
    mate('Cuve étanche Ø510', 'Tambour perforé inox Ø460');
    mate('Tambour perforé inox Ø460', 'Arbre Ø30', 'iso_pivot');
  } else if (/r[eé]ducteur|gearbox|engrenage|pignon/.test(p)) {
    add('Carter inférieur', 'chamfer_block', 'steel_s235', [0, -55, 0], { width: 230, height: 28, depth: 150 });
    add('Arbre d’entrée', 'cylinder_shaft', 'steel_42crmo4', [-48, 0, 0], { radius: 12, height: 150 });
    add('Pignon entrée Z20 m2.5', 'spur_gear', 'steel_42crmo4', [-48, 0, 0], { radius: 25, innerRadius: 12, height: 18, teeth: 20, moduleMm: 2.5 });
    add('Arbre intermédiaire', 'cylinder_shaft', 'steel_42crmo4', [27, 0, 0], { radius: 15, height: 150 });
    add('Roue menée Z60 m2.5', 'spur_gear', 'steel_42crmo4', [27, 0, 0], { radius: 75, innerRadius: 15, height: 20, teeth: 60, moduleMm: 2.5 });
    add('Pignon secondaire Z18 m2', 'spur_gear', 'steel_42crmo4', [27, 0, 48], { radius: 18, innerRadius: 15, height: 18, teeth: 18, moduleMm: 2 });
    add('Arbre de sortie', 'cylinder_shaft', 'steel_42crmo4', [91, 0, 48], { radius: 15, height: 150 });
    add('Roue sortie Z54 m2', 'spur_gear', 'steel_42crmo4', [91, 0, 48], { radius: 54, innerRadius: 15, height: 22, teeth: 54, moduleMm: 2 });
    add('Couvercle de carter', 'chamfer_block', 'steel_s235', [0, 65, 0], { width: 230, height: 20, depth: 150 });
    mate('Arbre d’entrée', 'Pignon entrée Z20 m2.5');
    mate('Arbre intermédiaire', 'Roue menée Z60 m2.5');
    mate('Arbre de sortie', 'Roue sortie Z54 m2');
  } else if (/pompe/.test(p)) {
    add('Socle pompe', 'chamfer_block', 'steel_s235', [0, -55, 0], { width: 260, height: 24, depth: 150 });
    add('Corps volute simplifié', 'tube_bore', 'steel_s235', [0, 0, 0], { radius: 105, innerRadius: 45, height: 70 });
    add('Roue hydraulique', 'spur_gear', 'inox_316l', [0, 0, 0], { radius: 82, innerRadius: 12, height: 24, teeth: 12, moduleMm: 6 });
    add('Arbre moteur', 'cylinder_shaft', 'steel_42crmo4', [0, 0, -95], { radius: 12, height: 180 });
    add('Bride aspiration', 'flange_ring', 'inox_316l', [0, 0, 80], { radius: 58, innerRadius: 34, height: 14, boltCount: 4 });
    add('Bride refoulement', 'flange_ring', 'inox_316l', [90, 0, 0], { radius: 45, innerRadius: 25, height: 14, boltCount: 4 });
    add('Moteur électrique', 'extrude_box', 'steel_s235', [0, -20, -190], { width: 110, height: 135, depth: 130 });
    add('Accouplement élastomère', 'cylinder_shaft', 'abs_polymer', [0, 0, -75], { radius: 25, height: 35 });
  } else {
    add('Bâti / support principal', 'chamfer_block', 'steel_s235', [0, 0, 0], { width: 180, height: 28, depth: 120 }, 'Gabarit structural à adapter, non dimensionné par une source externe.');
    add('Arbre ou axe fonctionnel', 'cylinder_shaft', 'steel_42crmo4', [0, 50, 0], { radius: 16, height: 110 });
    add('Flasque interface', 'flange_ring', 'inox_316l', [0, 0, 50], { radius: 48, innerRadius: 16, height: 12 });
    add('Support secondaire gauche', 'bracket_l', 'alu_6061', [-65, 45, 0], { width: 36, height: 90, depth: 70 });
    add('Support secondaire droit', 'bracket_l', 'alu_6061', [65, 45, 0], { width: 36, height: 90, depth: 70 });
    add('Entretoise', 'cylinder_shaft', 'steel_s235', [65, 45, 0], { radius: 18, height: 70 });
    add('Couvercle / protection', 'chamfer_block', 'abs_polymer', [0, 82, 0], { width: 140, height: 12, depth: 90 });
    mate('Arbre ou axe fonctionnel', 'Flasque interface');
  }

  const isAudit = /audit|auditer|analyse.*sc[eè]ne|inspect.*sc[eè]ne/.test(p);
  return {
    summary: isAudit
      ? `Audit local disponible (${analysis.activePartsCount} pièce(s), ${analysis.totalMassKg.toFixed(3)} kg, ${analysis.interferences.length} interférence(s) heuristique(s)). Les mesures restent attachées aux géométries chargées.`
      : `Synthèse CAO locale terminée : ${ops.filter((operation) => operation.tool === 'add_part').length} composants multi-pièces et ${ops.filter((operation) => operation.tool === 'add_mate').length} intentions de montage. Les dimensions non fournies sont des hypothèses à valider.`,
    confirmedFacts: req.parts.length ? [`Masse intégrée depuis les pièces transmises : ${analysis.totalMassKg.toFixed(3)} kg · Volume ${analysis.totalVolumeCm3} cm³`] : [],
    assumptions: [
      'Les cotes proposées sont des hypothèses de conception en millimètres; elles ne sont pas mesurées.',
      req.imageBase64 ? 'Image jointe; une interprétation visuelle requiert un fournisseur/worker vision compatible.' : 'Aucune analyse d’image effectuée par la synthèse locale.',
      'Maillages paramétriques de pré-conception, non B-Rep certifié; contrôler les contraintes et la sécurité.',
    ],
    warnings: analysis.interferences.map((hit) => `${hit.severity === 'collision' ? 'Collision AABB candidate' : 'Contact'} : ${hit.partAName} ↔ ${hit.partBName} (${hit.penetrationMm} mm).`),
    proposedOperations: ops,
  };
}

function buildDeterministicIdeCopilot(req) {
  const p = req.prompt.toLowerCase();
  if (req.language === 'glsl' || p.includes('shader') || p.includes('glsl') || p.includes('fresnel')) {
    return {
      summary: 'Shader GLSL PBR / Fresnel + courbure thermique généré en mode local.',
      targetFile: 'Shaders.glsl',
      updatedCode: `// SI-STUDIO IDE Pro 3D — Shader d'inspection Fresnel + zébrures de courbure
uniform float uTime;
uniform vec3 uAccent;
varying vec3 vNormal;
varying vec3 vViewPos;
varying vec3 vWorldPos;

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(vViewPos);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = pow(1.0 - ndv, 2.8);
  float zebra = smoothstep(0.45, 0.55, sin(N.y * 18.0 + N.x * 12.0 + uTime * 1.4) * 0.5 + 0.5);
  vec3 baseCol = mix(vec3(0.06, 0.14, 0.12), vec3(0.16, 0.36, 0.30), zebra * 0.45 + ndv * 0.55);
  vec3 glow = uAccent * fresnel * 1.15;
  gl_FragColor = vec4(baseCol + glow, 1.0);
}`,
      suggestedParams: [],
      notes: ['Mode local actif — basculez la vue 3D sur « Shader GLSL » pour inspecter en direct.'],
    };
  }

  if (p.includes('ressort') || p.includes('spring')) {
    return {
      summary: 'Générateur C# paramétrique de ressort hélicoïdal prêt à compiler.',
      targetFile: 'Generator.cs',
      updatedCode: `using SiStudio.Cad3D;

public class SpringGenerator
{
    [Param("Rayon spire (mm)", 10, 50, 1)]
    public double CoilRadius = 22;

    [Param("Rayon fil (mm)", 1.5, 8, 0.5)]
    public double WireRadius = 3.2;

    [Param("Spires actives", 3, 14, 1)]
    public double Turns = 7;

    [Param("Hauteur libre (mm)", 35, 160, 5)]
    public double FreeHeight = 84;

    public void Build(MeshBuilder mb)
    {
        mb.AddCylinder("BaseAppui", CoilRadius + WireRadius * 1.6, 6, 0, 3, 0, "#475569");
        mb.AddSpring("RessortPrincipal", CoilRadius, WireRadius, Turns, FreeHeight, 0, 6, 0, "#20B879");
        mb.AddCylinder("CoupelleHaute", CoilRadius + WireRadius * 1.6, 6, 0, FreeHeight + 9, 0, "#C9AD72");
    }
}`,
      suggestedParams: [
        { name: 'CoilRadius', value: 22, min: 10, max: 50, step: 1 },
        { name: 'WireRadius', value: 3.2, min: 1.5, max: 8, step: 0.5 },
        { name: 'Turns', value: 7, min: 3, max: 14, step: 1 },
        { name: 'FreeHeight', value: 84, min: 35, max: 160, step: 5 },
      ],
      notes: ['Les attributs [Param(...)] créent automatiquement des curseurs temps réel.'],
    };
  }

  if (p.includes('robot') || p.includes('bras') || p.includes('arm')) {
    return {
      summary: 'Générateur C# d’un bras robotisé articulé 3 axes (paramètres L1, L2, θ1).',
      targetFile: 'Generator.cs',
      updatedCode: `using SiStudio.Cad3D;

public class RobotArmGenerator
{
    [Param("Base rayon (mm)", 18, 48, 2)]
    public double BaseRadius = 30;

    [Param("Bras L1 (mm)", 30, 100, 2)]
    public double Link1 = 62;

    [Param("Avant-bras L2 (mm)", 25, 90, 2)]
    public double Link2 = 52;

    public void Build(MeshBuilder mb)
    {
        mb.AddFlange("EmbaseFixe", BaseRadius, 12, 10, 6, 0, 5, 0, "#334155");
        mb.AddCylinder("TourelleS1", 18, 24, 0, 22, 0, "#00F5D4");
        mb.AddBox("BrasPrincipal", 14, Link1, 14, 0, 34 + Link1 / 2, 0, "#38BDF8");
        mb.AddCylinder("PivotCoude", 11, 20, 0, 34 + Link1, 0, "#C9AD72");
        mb.AddBox("AvantBras", Link2, 11, 11, Link2 / 2, 34 + Link1, 0, "#20B879");
        mb.AddCylinder("PoignetEffecteur", 8, 16, Link2, 34 + Link1, 0, "#F59E0B");
    }
}`,
      suggestedParams: [
        { name: 'BaseRadius', value: 30, min: 18, max: 48, step: 2 },
        { name: 'Link1', value: 62, min: 30, max: 100, step: 2 },
        { name: 'Link2', value: 52, min: 25, max: 90, step: 2 },
      ],
      notes: ['Cliquez sur « Appliquer au fichier » puis « Compiler & Exécuter ».'],
    };
  }

  return {
    summary: 'Classe C# paramétrique générée (réducteur à engrenages droits + arbre + bride).',
    targetFile: req.activeFile.endsWith('.cs') ? req.activeFile : 'Generator.cs',
    updatedCode: `using SiStudio.Cad3D;

public class CustomGearAssembly
{
    [Param("Dents pignon Z1", 10, 36, 1)]
    public double Z1 = 16;

    [Param("Dents roue Z2", 16, 56, 1)]
    public double Z2 = 28;

    [Param("Module ISO (mm)", 1.5, 5, 0.5)]
    public double Module = 2.5;

    [Param("Épaisseur (mm)", 8, 34, 2)]
    public double Thickness = 16;

    public void Build(MeshBuilder mb)
    {
        double centerDist = Module * (Z1 + Z2) / 2.0;
        mb.AddPlate("PlatineBase", centerDist + 86, 8, 84, centerDist / 2.0, 4, 0, "#1E293B");
        mb.AddShaft("ArbreEntree", 6, Thickness + 28, 0, (Thickness + 28) / 2.0 + 4, 0, "#94A3B8");
        mb.AddGear("PignonMoteur", Z1, Module, Thickness, 6, 0, Thickness / 2.0 + 12, 0, "#20B879");
        mb.AddShaft("ArbreSortie", 8, Thickness + 30, centerDist, (Thickness + 30) / 2.0 + 4, 0, "#94A3B8");
        mb.AddGear("RoueMenee", Z2, Module, Thickness, 8, centerDist, Thickness / 2.0 + 12, 0, "#C9AD72");
    }
}`,
    suggestedParams: [
      { name: 'Z1', value: 16, min: 10, max: 36, step: 1 },
      { name: 'Z2', value: 28, min: 16, max: 56, step: 1 },
      { name: 'Module', value: 2.5, min: 1.5, max: 5, step: 0.5 },
      { name: 'Thickness', value: 16, min: 8, max: 34, step: 2 },
    ],
    notes: ['Entraxe calculé automatiquement par centerDist = Module * (Z1 + Z2) / 2.'],
  };
}

/**
 * Mounts /premium/*, /si-cad/* and /ide3d/* routes onto a sub-router.
 */
export function createPremiumCadIdeRouter(options = {}) {
  const router = Router();
  const readTransientByokHeaders = options.readTransientByokHeaders || (() => ({}));
  const aiRateLimit = options.aiRateLimit || ((_req, _res, next) => next());

  /* ── 1. HONEST RUNTIME STATUS PROBE ────────────────────────────────────── */
  router.get('/premium/status', (_req, res) => {
    const env = options.env || process.env;
    const providers = listPublicProviders(env);
    const configuredLlm = providers.filter((p) => p.serverConfigured).length;
    const dotnetCheck = validateExternalRunnerUrl(env.DOTNET_RUNNER_URL);
    const rustCheck = validateExternalRunnerUrl(env.RUST_CAD_URL);
    const phoenixUrl = env.PHOENIX_WS_URL && /^wss?:\/\//i.test(env.PHOENIX_WS_URL) ? true : false;
    const temporalActive = Boolean(env.TEMPORAL_ADDRESS && env.TEMPORAL_ADDRESS.trim().length > 0);

    return res.json({
      ok: true,
      service: 'si-studio-premium-v10',
      author: 'RYAD YAZIDI',
      modules: {
        siCad: {
          available: true,
          threeJsPbr: true,
          stepAp214Export: true,
          cadQueryExport: true,
          openCascadeNative: false,
          rapierWasmMode: 'local-analytical-fallback',
        },
        idePro3d: {
          available: true,
          monacoReady: true,
          dotnetRunnerConfigured: dotnetCheck.ok,
          csharpFallbackActive: true,
          effectPipeline: true,
        },
        rustWasmKernel: {
          remoteAxumConfigured: rustCheck.ok,
          sourceScaffoldPath: 'wasm/si_cad_kernel/src/lib.rs',
          fallback: 'comlink-ts-worker',
        },
        phoenixLive: {
          configured: phoenixUrl,
          fallback: 'broadcast-channel-and-yjs',
        },
        temporal: {
          configured: temporalActive,
          fallback: 'local-effect-replay',
        },
        aiGateway: {
          totalProviders: providers.length,
          configuredCount: configuredLlm,
        },
      },
      timestamp: new Date().toISOString(),
    });
  });

  /* ── 2. SI-CAD SERVER ANALYSIS (MASS, INERTIA, AABB INTERFERENCE, GRUBLER) ─ */
  router.post('/si-cad/analyze', (req, res) => {
    const parsed = CadAnalyzeRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: 'Charge utile /si-cad/analyze invalide.',
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    const t0 = performance.now();
    const analysis = analyzeCadAssemblyServer(parsed.data.parts, parsed.data.mates);
    return res.json({
      ok: true,
      assemblyName: parsed.data.assemblyName,
      engine: 'express5-cad-kernel',
      latencyMs: Number((performance.now() - t0).toFixed(2)),
      analysis,
    });
  });

  /* ── 3. SI-CAD STEP AP214 / CADQUERY / BUILD123D / OPENSCAD EXPORT ─────── */
  router.post('/si-cad/export-step', (req, res) => {
    const parsed = CadExportRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: 'Charge utile /si-cad/export-step invalide.',
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    const { assemblyName, parts, format } = parsed.data;
    const slug = assemblyName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'si_cad_assembly';
    let content = '';
    let filename = `${slug}.step`;
    let mimeType = 'application/step';

    if (format === 'cadquery_py') {
      content = generateCadQueryPython(assemblyName, parts);
      filename = `${slug}_cadquery.py`;
      mimeType = 'text/x-python';
    } else if (format === 'build123d_py') {
      content = generateBuild123dPython(assemblyName, parts);
      filename = `${slug}_build123d.py`;
      mimeType = 'text/x-python';
    } else if (format === 'openscad') {
      content = generateOpenScadText(assemblyName, parts);
      filename = `${slug}.scad`;
      mimeType = 'text/plain';
    } else {
      content = generateStepAp214Text(assemblyName, parts);
    }

    return res.json({
      ok: true,
      format,
      filename,
      mimeType,
      bytes: Buffer.byteLength(content, 'utf8'),
      content,
    });
  });

  /* ── 4. SI-CAD MULTIMODAL AI COPILOT (ZOD VALIDATED + FALLBACK) ────────── */
  router.post('/si-cad/copilot', aiRateLimit, async (req, res) => {
    const parsed = CadCopilotRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: 'Charge utile /si-cad/copilot invalide.',
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }

    const transientKeys = readTransientByokHeaders(req);
    const env = options.env || process.env;
    const t0 = performance.now();
    const systemPrompt = [
      'You are SI-CAD Copilot inside SI-STUDIO (Mechanical 3D CAD inspired by SolidWorks, Fusion 360, CATIA).',
      'Return STRICT JSON ONLY matching:',
      '{ "summary": string, "confirmedFacts": string[], "assumptions": string[], "warnings": string[], "proposedOperations": [{ "id": string, "tool": "add_part"|"update_part"|"add_mate"|"optimize_mass"|"audit_note", "title": string, "rationale": string, "payload": object }] }',
      'For add_part, payload must use kind in [extrude_box, cylinder_shaft, tube_bore, spur_gear, flange_ring, revolve_pulley, torus_seal, chamfer_block, cone_taper, bracket_l], materialId in [alu_6061, steel_s235, steel_42crmo4, inox_316l, titanium_ti6al4v, brass_cuzn39, abs_polymer, carbon_fiber], position: [x,y,z] in mm, dimensions: {width,height,depth,radius,innerRadius,teeth,moduleMm,chamferMm,boltCount}.',
      'Always respond in French. Never claim certified FEA verification.',
    ].join('\n');

    const userPrompt = `Assemblage: ${parsed.data.assemblyName}\nPièces actives: ${JSON.stringify(
      parsed.data.parts.map((x) => ({
        id: x.id,
        name: x.name,
        kind: x.kind,
        materialId: x.materialId,
        position: x.position,
        dimensions: x.dimensions,
      }))
    )}\nContraintes: ${parsed.data.mates.length}\n${parsed.data.imageBase64 ? 'Une image de référence est jointe. Décris seulement les éléments directement observables; sépare les faits des hypothèses et demande les cotes illisibles.' : ''}\nDemande utilisateur: ${parsed.data.prompt}`;
    const imageDataUrl = parsed.data.imageBase64
      ? `data:${parsed.data.imageMimeType};base64,${parsed.data.imageBase64}`
      : '';

    let fallbackWarning = imageDataUrl
      ? 'Aucune analyse visuelle live n’a abouti; proposition déterministe locale affichée.'
      : 'Aucune clé IA live configurée — mode CAO analytique local utilisé.';
    try {
      const llm = await routeLlmCompletion({
        systemInstruction: systemPrompt,
        userPrompt,
        imageDataUrl,
        preferredProvider: parsed.data.providerPreference,
        expectJson: true,
        transientKeys,
        env,
        customFetchImpl: options.customFetchImpl || null,
      });
      if (!llm.ok && llm.error) fallbackWarning = llm.error;

      if (llm.ok && llm.text) {
        const cleaned = extractJsonObjectText(llm.text);
        const obj = JSON.parse(cleaned);
        const valid = CadCopilotResponsePayloadSchema.safeParse(obj);
        if (valid.success) {
          return res.json({
            ok: true,
            mode: 'live-ai',
            provider: llm.provider,
            model: llm.model,
            latencyMs: Math.round(performance.now() - t0),
            data: valid.data,
          });
        }
        fallbackWarning = 'La réponse IA live ne respecte pas le schéma SI-CAD; proposition locale utilisée.';
      }
    } catch (err) {
      return res.json({
        ok: true,
        mode: 'deterministic-fallback',
        provider: 'local-sicad-kernel',
        model: 'deterministic-v10',
        warning: sanitizeErrorMessage(err instanceof Error ? err.message : String(err)),
        latencyMs: Math.round(performance.now() - t0),
        data: buildDeterministicCadCopilot(parsed.data),
      });
    }

    return res.json({
      ok: true,
      mode: 'deterministic-fallback',
      provider: 'local-sicad-kernel',
      model: 'deterministic-v10',
      warning: fallbackWarning,
      latencyMs: Math.round(performance.now() - t0),
      data: buildDeterministicCadCopilot(parsed.data),
    });
  });

  /* ── 5. IDE PRO 3D — OPTIONAL REMOTE .NET RUNNER PROXY (WITH SSRF GUARD) ─ */
  router.post('/ide3d/execute-csharp', async (req, res) => {
    const parsed = IdeExecuteCSharpSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: 'Charge utile /ide3d/execute-csharp invalide.',
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    const env = options.env || process.env;
    const rawRunner = env.DOTNET_RUNNER_URL;
    if (rawRunner) {
      const check = validateExternalRunnerUrl(rawRunner);
      if (!check.ok) {
        return res.json({
          ok: true,
          mode: 'client-transpiler-fallback',
          reason: check.reason,
          message: `DOTNET_RUNNER_URL bloquée par la politique SSRF (${check.reason}). Exécution client C# activée.`,
        });
      }
      try {
        const fetchFn = options.customFetchImpl || fetch;
        const upstream = await fetchFn(`${check.url}/execute`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(parsed.data),
          signal: AbortSignal.timeout(8000),
        });
        if (upstream.ok) {
          const json = await upstream.json();
          return res.json({ ok: true, mode: 'dotnet-remote', result: json });
        }
      } catch (err) {
        return res.json({
          ok: true,
          mode: 'client-transpiler-fallback',
          reason: 'runner_unreachable',
          message: sanitizeErrorMessage(err instanceof Error ? err.message : 'Runner .NET injoignable'),
        });
      }
    }

    // Honest signal: no external .NET microservice configured -> client safe C# transpiler executes in-browser
    const callMatches = parsed.data.code.match(/\bmb\.Add[A-Za-z]+\s*\(/g) ?? [];
    return res.json({
      ok: true,
      mode: 'client-transpiler-fallback',
      detectedBuilderCalls: callMatches.length,
      message:
        'Aucun service DOTNET_RUNNER_URL configuré — exécution assurée par le transpileur C# typé intégré côté navigateur.',
    });
  });

  /* ── 6. IDE PRO 3D AI COPILOT (C# / THREE.JS / GLSL) ───────────────────── */
  router.post('/ide3d/copilot', aiRateLimit, async (req, res) => {
    const parsed = IdeCopilotRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: 'Charge utile /ide3d/copilot invalide.',
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }

    const transientKeys = readTransientByokHeaders(req);
    const env = options.env || process.env;
    const t0 = performance.now();
    const systemPrompt = [
      'You are IDE Pro 3D Copilot inside SI-STUDIO (C# MeshBuilder + Three.js + GLSL).',
      'Return STRICT JSON ONLY matching:',
      '{ "summary": string, "targetFile": string, "updatedCode": string, "suggestedParams": [{ "name": string, "value": number, "min": number, "max": number, "step": number }], "notes": string[] }',
      'For C# files, use the SiStudio.Cad3D MeshBuilder API: mb.AddBox(name,w,h,d,x,y,z,hex), mb.AddCylinder(name,r,h,x,y,z,hex), mb.AddTube(name,rOut,rIn,h,x,y,z,hex), mb.AddSphere(name,r,x,y,z,hex), mb.AddCone(name,rBot,rTop,h,x,y,z,hex), mb.AddTorus(name,rMajor,rTube,x,y,z,hex), mb.AddGear(name,teeth,moduleMm,thickness,boreR,x,y,z,hex), mb.AddSpring(name,coilR,wireR,turns,height,x,y,z,hex), mb.AddFlange(name,rOut,rIn,h,boltCount,x,y,z,hex), mb.AddShaft(name,r,h,x,y,z,hex), mb.AddPlate(name,w,h,d,x,y,z,hex).',
      'Declare editable sliders using [Param("Label", min, max, step)] public double Name = value; Respond in French.',
    ].join('\n');

    const userPrompt = `Fichier actif: ${parsed.data.activeFile} (${parsed.data.language})\nErreurs actuelles: ${JSON.stringify(
      parsed.data.diagnostics
    )}\nCode actuel:\n${parsed.data.currentCode.slice(0, 6000)}\n\nDemande: ${parsed.data.prompt}`;

    try {
      const llm = await routeLlmCompletion({
        systemInstruction: systemPrompt,
        userPrompt,
        preferredProvider: parsed.data.providerPreference,
        expectJson: true,
        transientKeys,
        env,
        customFetchImpl: options.customFetchImpl || null,
      });
      if (llm.ok && llm.text) {
        const cleaned = extractJsonObjectText(llm.text);
        const obj = JSON.parse(cleaned);
        const valid = IdeCopilotResponseSchema.safeParse(obj);
        if (valid.success) {
          return res.json({
            ok: true,
            mode: 'live-ai',
            provider: llm.provider,
            model: llm.model,
            latencyMs: Math.round(performance.now() - t0),
            data: valid.data,
          });
        }
      }
    } catch (err) {
      return res.json({
        ok: true,
        mode: 'deterministic-fallback',
        provider: 'local-ide3d-synth',
        model: 'deterministic-v10',
        warning: sanitizeErrorMessage(err instanceof Error ? err.message : String(err)),
        latencyMs: Math.round(performance.now() - t0),
        data: buildDeterministicIdeCopilot(parsed.data),
      });
    }

    return res.json({
      ok: true,
      mode: 'deterministic-fallback',
      provider: 'local-ide3d-synth',
      model: 'deterministic-v10',
      warning: 'Aucune clé IA live configurée — générateur C#/GLSL local utilisé.',
      latencyMs: Math.round(performance.now() - t0),
      data: buildDeterministicIdeCopilot(parsed.data),
    });
  });

  return router;
}
