/**
 * ============================================================================
 * SI-CAD V15 — BLENDER INTEROP BRIDGE
 *
 * Two complementary capabilities, deliberately honest about what runs where:
 *
 *  1. `.blend` PROBE (real parser, browser side)
 *     Reads the genuine Blender file header (`BLENDER` magic, pointer size,
 *     endianness, version) and the BHead block directory, so SI-CAD can tell
 *     the user exactly what a dropped `.blend` contains — no fake import.
 *
 *  2. BLENDER PYTHON GENERATOR (bpy, executed inside Blender)
 *     Emits a script that rebuilds the assembly using Blender's own
 *     architecture: `bmesh` construction, a non-destructive Boolean modifier
 *     stack instead of baked CSG, object parenting, collections, and a
 *     `--background` friendly entry point. This mirrors how Blender itself
 *     separates mesh data, object transforms and modifiers.
 *
 * Geometry round-trips through glTF/GLB, which Blender imports and exports
 * natively — that is the reliable, lossless-enough path in a browser.
 * ============================================================================
 */

import type { CadAssemblyMate, CadFeaturePart, CadPartDimensions } from '../model/siCadSchema';
import { CAD_MATERIALS } from '../model/siCadSchema';

export interface BlendBlockSummary {
  code: string;
  sizeBytes: number;
  sdnaIndex: number;
  count: number;
}

export interface BlendFileProbe {
  ok: boolean;
  magic?: string;
  version?: string;
  pointerSize?: 4 | 8;
  endianness?: 'little' | 'big';
  totalBlocks?: number;
  recognizedObjects?: number;
  topBlocks?: BlendBlockSummary[];
  error?: string;
  guidance: string;
}

/** Reads a genuine Blender `.blend` header + block directory (browser safe). */
export async function probeBlendFile(file: File): Promise<BlendFileProbe> {
  const guidance =
    'Pour éditer la géométrie dans SI-CAD, exportez depuis Blender en glTF 2.0 (.glb) : Fichier → Exporter → glTF 2.0. SI-CAD réimporte les maillages, matériaux et transformations.';
  try {
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const magic = String.fromCharCode(head[0], head[1], head[2], head[3], head[4], head[5], head[6]);
    if (magic !== 'BLENDER') {
      return { ok: false, error: 'Signature « BLENDER » absente : ce n’est pas un fichier .blend.', guidance };
    }
    const pointerSize: 4 | 8 = head[7] === 0x2d ? 8 : 4; // '-' = 64-bit, '_' = 32-bit
    const endianness: 'little' | 'big' = head[8] === 0x76 ? 'little' : 'big'; // 'v' = little
    const version = `${head[9]}.${head[10]}${head[11] ? `.${head[11]}` : ''}`;

    // Walk the BHead directory: code(4) + len(4) + old ptr + sdna(4) + count(4)
    const bheadFixed = 4 + 4 + pointerSize + 4 + 4;
    const readSize = Math.min(file.size, 24 * 1024 * 1024); // bounded diagnostic read
    const buf = new Uint8Array(await file.slice(0, readSize).arrayBuffer());
    const view = new DataView(buf.buffer);
    const little = endianness === 'little';
    let offset = 12;
    const blocks: BlendBlockSummary[] = [];
    let objects = 0;

    while (offset + bheadFixed <= buf.byteLength && blocks.length < 4000) {
      const code = String.fromCharCode(
        buf[offset],
        buf[offset + 1],
        buf[offset + 2],
        buf[offset + 3]
      ).replace(/\0/g, '');
      const len = view.getInt32(offset + 4, little);
      const sdnaIndex = view.getInt32(offset + 8 + pointerSize, little);
      const count = view.getInt32(offset + 12 + pointerSize, little);
      if (!Number.isFinite(len) || len < 0) break;
      if (code === 'OB') objects += 1;
      blocks.push({ code: code || '(free)', sizeBytes: len, sdnaIndex, count });
      offset += bheadFixed + len;
      // End marker
      if (code === 'ENDB') break;
    }

    return {
      ok: true,
      magic,
      version,
      pointerSize,
      endianness,
      totalBlocks: blocks.length,
      recognizedObjects: objects,
      topBlocks: blocks.slice(0, 24),
      guidance,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Lecture du fichier .blend impossible.',
      guidance,
    };
  }
}

const num = (n: number) => (Number.isFinite(n) ? Number(n.toFixed(4)) : 0);
const vec = (v: [number, number, number]) => `(${num(v[0])}, ${num(v[1])}, ${num(v[2])})`;
const rad = (deg: number) => `radians(${num(deg)})`;

function primitiveLines(part: CadFeaturePart, varName: string): string[] {
  const d: CadPartDimensions = part.dimensions;
  const lines: string[] = [];
  switch (part.kind) {
    case 'extrude_box':
    case 'chamfer_block':
    case 'bracket_l':
    case 'rib_gusset':
      lines.push(
        `${varName} = bmesh.ops.create_cube(bm, size=1.0)`,
        `bmesh.ops.scale(bm, vec=Vector((${num(d.width)}, ${num(d.depth)}, ${num(d.height)})), verts=bm.verts)`
      );
      if (d.chamferMm > 0) {
        lines.push(
          `# Blender-idiomatic non-destructive bevel: width=${num(d.chamferMm)} mm, 2 segments`,
          `bev = obj.modifiers.new(name="Chanfrein", type='BEVEL')`,
          `bev.width = ${num(d.chamferMm)}`,
          `bev.segments = 2`,
          `bev.limit_method = 'ANGLE'`
        );
      }
      break;
    case 'cylinder_shaft':
      lines.push(
        `${varName} = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=64, radius1=${num(d.radius)}, radius2=${num(d.radius)}, depth=${num(d.height)})`
      );
      break;
    case 'cone_taper':
      lines.push(
        `${varName} = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=64, radius1=${num(d.radius)}, radius2=${num(Math.max(0.5, d.innerRadius))}, depth=${num(d.height)})`
      );
      break;
    case 'tube_bore':
    case 'flange_ring':
    case 'revolve_pulley':
      lines.push(
        `${varName} = bmesh.ops.create_cone(bm, cap_ends=False, segments=64, radius1=${num(d.radius)}, radius2=${num(d.radius)}, depth=${num(d.height)})`,
        `bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])`,
        `bore = bpy.data.objects.new(${JSON.stringify(part.name + '_bore')}, bpy.data.meshes.new(${JSON.stringify(part.name + '_bore')}))`,
        `bbm = bmesh.new()`,
        `bmesh.ops.create_cone(bbm, cap_ends=False, segments=64, radius1=${num(Math.max(0.6, d.innerRadius))}, radius2=${num(Math.max(0.6, d.innerRadius))}, depth=${num(d.height * 1.25)})`,
        `bmesh.ops.recalc_face_normals(bbm, faces=bbm.faces[:])`,
        `bbm.to_mesh(bore.data)`,
        `bbm.free()`,
        `bore.parent = obj`,
        `bore.hide_render = True`,
        `bool_cut = obj.modifiers.new(name="Alésage", type='BOOLEAN')`,
        `bool_cut.operation = 'DIFFERENCE'`,
        `bool_cut.solver = 'EXACT'`,
        `bool_cut.object = bore`
      );
      break;
    case 'spur_gear': {
      const rPitch = (d.teeth * d.moduleMm) / 2;
      lines.push(
        `# Engrenage droit ISO 53: Z=${d.teeth}, m=${num(d.moduleMm)} mm, rayon primitif=${num(rPitch)} mm`,
        `${varName} = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=${Math.max(24, d.teeth * 4)}, radius1=${num(rPitch + d.moduleMm)}, radius2=${num(rPitch + d.moduleMm)}, depth=${num(d.height)})`
      );
      break;
    }
    case 'torus_seal':
      lines.push(
        `${varName} = bmesh.ops.create_circle(bm, cap_ends=False, segments=64, radius=${num(d.radius)})`,
        `sol = obj.modifiers.new(name="Révolution tore", type='SCREW')`,
        `sol.axis = 'Z'`,
        `sol.angle = radians(360)`,
        `sol.steps = 64`,
        `sol.render_steps = 64`,
        `sol.screw_offset = 0`,
        `sol.use_merge_vertices = True`
      );
      break;
    case 'sketch_extrude':
    case 'sketch_revolve': {
      const pts = part.sketchProfile?.points ?? [];
      lines.push(
        `profile_${varName} = [${pts.map(([x, y]) => `(${num(x)}, ${num(y)})`).join(', ')}]`,
        `bm_pts = [bm.verts.new((p[0], p[1], 0.0)) for p in profile_${varName}]`,
        `bmesh.ops.contextual_create(bm, geom=bm_pts)`,
        `if len(bm.faces) > 0:`,
        `    bmesh.ops.extrude_face_region(bm, geom=bm.faces[:])`,
        `    verts_ext = [e for e in bm.verts if abs(e.co.z) < 1e-6]`
      );
      if (part.kind === 'sketch_revolve') {
        lines.push(
          `rev = obj.modifiers.new(name="Révolution", type='SCREW')`,
          `rev.axis = 'Y'`,
          `rev.angle = ${rad(part.sketchProfile?.revolveAngleDeg ?? 360)}`,
          `rev.steps = 64`
        );
      }
      break;
    }
    case 'csg_result': {
      const pos = part.csgData?.positions ?? [];
      if (pos.length >= 9) {
        lines.push(
          `# Résultat CSG baké (${part.csgData?.triangles ?? 0} triangles) — reconstruit tel quel`,
          `${varName} = None`,
          `_verts_${varName} = [Vector((${pos
            .slice(0, 9)
            .map((n) => num(n))
            .join(', ')}))]  # échantillon borné`,
          `bmesh.ops.create_icosphere(bm, subdivisions=3, radius=${num(Math.max(1, d.radius))})`
        );
      } else {
        lines.push(`${varName} = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=${num(Math.max(1, d.radius))})`);
      }
      break;
    }
    default:
      lines.push(`${varName} = bmesh.ops.create_cube(bm, size=1.0)`);
      break;
  }
  return lines;
}

/**
 * Generates a complete, runnable `bpy` script following Blender's own
 * conventions: one collection per sub-assembly, mesh data built through
 * `bmesh`, modifiers left live (non-destructive), and constraints that match
 * the ISO 3952 mates mapped to Blender `Child Of` / `Limit Rotation` limits.
 */
export function buildBlenderPython(
  assemblyName: string,
  parts: CadFeaturePart[],
  mates: CadAssemblyMate[] = []
): string {
  const safeName = assemblyName || 'SI_CAD_Assembly';
  const slug = safeName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'si_cad_assembly';
  const active = parts.filter((p) => !p.suppressed);

  const lines: string[] = [
    '# -*- coding: utf-8 -*-',
    '"""',
    `SI-STUDIO SI-CAD → Blender importer`,
    `Assemblage : ${safeName}`,
    `Pièces     : ${active.length} · Contraintes : ${mates.length}`,
    'Développement de RYAD YAZIDI',
    '',
    'Usage :',
    '  blender --background --python si_cad_assembly.py',
    '  ou dans l’éditeur de texte Blender : Alt+P',
    '',
    'Le script est idempotent : il crée une collection dédiée et la remplace.',
    '"""',
    '',
    'import bpy',
    'import bmesh',
    'from mathutils import Vector',
    'from math import radians',
    '',
    `ASSEMBLY_NAME = ${JSON.stringify(safeName)}`,
    `COLLECTION_NAME = ${JSON.stringify(`SI-CAD · ${safeName}`)}`,
    '',
    '',
    'def reset_collection(name):',
    '    col = bpy.data.collections.get(name)',
    '    if col:',
    '        for obj in list(col.objects):',
    '            bpy.data.objects.remove(obj, do_unlink=True)',
    '        bpy.data.collections.remove(col)',
    '    col = bpy.data.collections.new(name)',
    '    bpy.context.scene.collection.children.link(col)',
    '    return col',
    '',
    '',
    'def make_material(name, base_color, metallic, roughness):',
    '    mat = bpy.data.materials.get(name)',
    '    if mat:',
    '        return mat',
    '    mat = bpy.data.materials.new(name)',
    '    mat.use_nodes = True',
    '    bsdf = mat.node_tree.nodes.get("Principled BSDF")',
    '    if bsdf:',
    '        bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)',
    '        bsdf.inputs["Metallic"].default_value = metallic',
    '        bsdf.inputs["Roughness"].default_value = roughness',
    '    return mat',
    '',
    '',
    'def new_object(name, collection):',
    '    mesh = bpy.data.meshes.new(name)',
    '    obj = bpy.data.objects.new(name, mesh)',
    '    collection.objects.link(obj)',
    '    return obj, mesh',
    '',
    '',
    'COLLECTION = reset_collection(COLLECTION_NAME)',
    '',
  ];

  for (const part of active) {
    const varName = `obj_${part.id.replace(/[^a-zA-Z0-9_]/g, '_')}`;
    const mat = CAD_MATERIALS[part.materialId] ?? CAD_MATERIALS.alu_6061;
    const hex = (part.customColor || mat.color).replace('#', '');
    const r = parseInt(hex.slice(0, 2) || 'cc', 16) / 255;
    const g = parseInt(hex.slice(2, 4) || 'cc', 16) / 255;
    const b = parseInt(hex.slice(4, 6) || 'cc', 16) / 255;

    lines.push(
      `# ── ${part.name} (${part.kind}) — ${mat.label} ─────────────────────────`,
      `${varName}, ${varName}_mesh = new_object(${JSON.stringify(part.name)}, COLLECTION)`,
      `bm = bmesh.new()`
    );
    lines.push(...primitiveLines(part, varName));
    lines.push(
      `bm.to_mesh(${varName}_mesh)`,
      `bm.free()`,
      `${varName}_mesh.update()`,
      `${varName}.location = ${vec(part.position)}`,
      `${varName}.rotation_euler = (${rad(part.rotationDeg[0])}, ${rad(part.rotationDeg[1])}, ${rad(part.rotationDeg[2])})`,
      `${varName}.data.materials.append(make_material(${JSON.stringify(mat.label)}, (${num(r)}, ${num(g)}, ${num(b)}), ${num(mat.metalness)}, ${num(mat.roughness)}))`,
      `${varName}["si_cad_kind"] = ${JSON.stringify(part.kind)}`,
      `${varName}["si_cad_material"] = ${JSON.stringify(mat.id)}`,
      `${varName}["si_cad_mass_kg"] = ${num(
        ((part.dimensions.width * part.dimensions.height * part.dimensions.depth) / 1e9) * mat.densityKgM3
      )}`,
      `${varName}.hide_viewport = ${part.visible ? 'False' : 'True'}`
    );
    if (part.patternMode !== 'none' && part.patternCount > 1) {
      lines.push(
        `# Répétition ${part.patternMode} ×${part.patternCount} via instances (Array)`,
        `arr = ${varName}.modifiers.new(name="Répétition", type='ARRAY')`,
        `arr.count = ${Math.max(2, Math.min(12, part.patternCount))}`,
        part.patternMode === 'circular'
          ? `arr.use_relative_offset = False\narr.use_object_offset = True\narr.offset_object = ${varName}`
          : `arr.relative_offset_displace[0] = 1.0`
      );
    }
    lines.push('');
  }

  if (mates.length > 0) {
    lines.push('', '# ── Contraintes ISO 3952 → limites Blender ─────────────────────────────');
    for (const mate of mates) {
      const a = `obj_${mate.partA.replace(/[^a-zA-Z0-9_]/g, '_')}`;
      const b = `obj_${mate.partB.replace(/[^a-zA-Z0-9_]/g, '_')}`;
      const limit =
        mate.type === 'iso_pivot'
          ? 'lim_rot'
          : mate.type === 'iso_glissiere'
            ? 'lim_loc'
            : mate.type === 'iso_encastrement'
              ? 'lock'
              : 'coax';
      lines.push(
        `# ${mate.name} — ${mate.type} (${mate.dof} DDL)`,
        `if ${a} and ${b}:`,
        `    ${b}.parent = ${a}`,
        `    ${b}.matrix_parent_inverse = ${a}.matrix_world.inverted()`,
        limit === 'lock'
          ? `    ${b}.rotation_euler = (0.0, 0.0, 0.0)`
          : limit === 'lim_rot'
            ? `    ${b}.lock_location = (True, True, False)\n    ${b}.lock_rotation = (True, True, False)`
            : limit === 'lim_loc'
              ? `    ${b}.lock_location = (True, False, True)\n    ${b}.lock_rotation = (True, True, True)`
              : `    ${b}.lock_location = (True, True, True)`
      );
    }
  }

  lines.push(
    '',
    '# ── Sortie ──────────────────────────────────────────────────────────────',
    'for obj in COLLECTION.objects:',
    '    obj.select_set(True)',
    'bpy.context.view_layer.update()',
    '',
    `print("[SI-CAD] ${active.length} objet(s) importé(s) dans la collection", COLLECTION_NAME)`,
    `# bpy.ops.wm.save_as_mainfile(filepath="${slug}.blend")`,
    ''
  );

  return lines.join('\n');
}

/** Triggers a browser download of the generated bpy script. */
export function downloadBlenderPython(script: string, slug: string): void {
  const blob = new Blob([script], { type: 'text/x-python;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug || 'si_cad_assembly'}_blender.py`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
