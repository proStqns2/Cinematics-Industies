import * as THREE from 'three';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import {
  CAD_MATERIALS,
  type CadFeaturePart,
  type CadImportedMeshSummary,
  type CadRenderMode,
} from './siCadSchema';

/**
 * Custom GLSL curvature & stress-proxy inspection shader (zebra + Fresnel heatmap).
 */
export function createCadInspectionShaderMaterial(
  clippingPlanes: THREE.Plane[]
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    clipping: true,
    clippingPlanes,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSelected: { value: 0 },
    },
    vertexShader: `
      #include <clipping_planes_pars_vertex>
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vec4 mvPosition = viewMatrix * worldPos;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
      }
    `,
    fragmentShader: `
      #include <clipping_planes_pars_fragment>
      uniform float uTime;
      uniform float uSelected;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;

      vec3 jetRamp(float t) {
        t = clamp(t, 0.0, 1.0);
        vec3 c1 = vec3(0.05, 0.25, 0.65);
        vec3 c2 = vec3(0.0, 0.85, 0.72);
        vec3 c3 = vec3(0.95, 0.78, 0.16);
        vec3 c4 = vec3(0.92, 0.22, 0.24);
        if (t < 0.33) return mix(c1, c2, t / 0.33);
        if (t < 0.66) return mix(c2, c3, (t - 0.33) / 0.33);
        return mix(c3, c4, (t - 0.66) / 0.34);
      }

      void main() {
        #include <clipping_planes_fragment>
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
        float edgeMetric = pow(1.0 - ndv, 1.35);
        float band = 0.5 + 0.5 * sin((vLocalPos.x * 0.14 + vLocalPos.y * 0.18 + vLocalPos.z * 0.14) + uTime * 0.8);
        float proxy = clamp(edgeMetric * 0.72 + (1.0 - abs(N.y)) * 0.28 + band * 0.06, 0.0, 1.0);
        vec3 col = jetRamp(proxy);
        if (uSelected > 0.5) {
          col = mix(col, vec3(1.0), 0.22);
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function buildSpurGearGeometry(
  teeth: number,
  moduleMm: number,
  thickness: number,
  boreRadius: number
): THREE.BufferGeometry {
  const z = Math.max(6, Math.min(96, Math.round(teeth)));
  const m = Math.max(0.5, moduleMm);
  const pitchR = (z * m) / 2;
  const addendum = m * 0.92;
  const dedendum = m * 1.15;
  const outerR = pitchR + addendum;
  const rootR = Math.max(2.5, pitchR - dedendum);

  const shape = new THREE.Shape();
  const step = (Math.PI * 2) / z;
  for (let i = 0; i < z; i += 1) {
    const a0 = i * step;
    const a1 = a0 + step * 0.18;
    const a2 = a0 + step * 0.30;
    const a3 = a0 + step * 0.54;
    const a4 = a0 + step * 0.66;
    const p0x = Math.cos(a0) * rootR;
    const p0y = Math.sin(a0) * rootR;
    if (i === 0) shape.moveTo(p0x, p0y);
    else shape.lineTo(p0x, p0y);
    shape.lineTo(Math.cos(a1) * rootR, Math.sin(a1) * rootR);
    shape.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    shape.lineTo(Math.cos(a3) * outerR, Math.sin(a3) * outerR);
    shape.lineTo(Math.cos(a4) * rootR, Math.sin(a4) * rootR);
  }
  shape.closePath();

  const safeBore = Math.max(0, Math.min(rootR * 0.72, boreRadius));
  if (safeBore >= 1.5) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, safeBore, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(1, thickness),
    bevelEnabled: thickness >= 5,
    bevelThickness: Math.min(0.9, thickness * 0.08),
    bevelSize: Math.min(0.6, m * 0.2),
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.rotateX(-Math.PI / 2);
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

function buildFlangeGeometry(
  outerR: number,
  innerR: number,
  thickness: number,
  boltCount: number,
  chamferMm: number
): THREE.BufferGeometry {
  const rOut = Math.max(6, outerR);
  const rIn = Math.max(0, Math.min(rOut * 0.72, innerR));
  const shape = new THREE.Shape();
  shape.absarc(0, 0, rOut, 0, Math.PI * 2, false);

  if (rIn >= 1.5) {
    const centerHole = new THREE.Path();
    centerHole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
    shape.holes.push(centerHole);
  }

  const nBolts = Math.max(0, Math.min(18, Math.round(boltCount)));
  const ringBand = rOut - rIn;
  if (nBolts > 0 && ringBand >= 8) {
    const pcd = rIn + ringBand * 0.54;
    const boltR = Math.max(1.4, Math.min(ringBand * 0.22, (Math.PI * pcd) / (nBolts * 3.1)));
    for (let i = 0; i < nBolts; i += 1) {
      const a = (i / nBolts) * Math.PI * 2;
      const hole = new THREE.Path();
      hole.absarc(Math.cos(a) * pcd, Math.sin(a) * pcd, boltR, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    }
  }

  const bev = Math.min(chamferMm, thickness * 0.16, 2.5);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(1, thickness - bev * 2),
    bevelEnabled: bev > 0.2,
    bevelThickness: bev,
    bevelSize: bev * 0.8,
    bevelSegments: 2,
    curveSegments: 42,
  });
  geo.rotateX(-Math.PI / 2);
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

function buildPulleyGeometry(
  outerR: number,
  innerR: number,
  width: number
): THREE.BufferGeometry {
  const rOut = Math.max(8, outerR);
  const rIn = Math.max(1.5, Math.min(rOut * 0.55, innerR));
  const hw = Math.max(3, width / 2);
  const grooveR = rIn + (rOut - rIn) * 0.72;
  const pts = [
    new THREE.Vector2(rIn, -hw),
    new THREE.Vector2(rOut, -hw),
    new THREE.Vector2(rOut, -hw * 0.68),
    new THREE.Vector2(grooveR, -hw * 0.22),
    new THREE.Vector2(grooveR, hw * 0.22),
    new THREE.Vector2(rOut, hw * 0.68),
    new THREE.Vector2(rOut, hw),
    new THREE.Vector2(rIn, hw),
    new THREE.Vector2(rIn, -hw),
  ];
  const geo = new THREE.LatheGeometry(pts, 48);
  geo.computeVertexNormals();
  return geo;
}

function buildChamferBlockGeometry(
  w: number,
  h: number,
  d: number,
  chamferMm: number,
  boltCount: number
): THREE.BufferGeometry {
  const bev = Math.max(0, Math.min(chamferMm, Math.min(w, h, d) * 0.22));
  const hw = Math.max(2, w / 2 - bev);
  const hd = Math.max(2, d / 2 - bev);
  const rCorner = Math.max(0.8, Math.min(bev * 1.4, Math.min(hw, hd) * 0.35));

  const s = new THREE.Shape();
  s.moveTo(-hw + rCorner, -hd);
  s.lineTo(hw - rCorner, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + rCorner);
  s.lineTo(hw, hd - rCorner);
  s.quadraticCurveTo(hw, hd, hw - rCorner, hd);
  s.lineTo(-hw + rCorner, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - rCorner);
  s.lineTo(-hw, -hd + rCorner);
  s.quadraticCurveTo(-hw, -hd, -hw + rCorner, -hd);

  if (boltCount >= 4 && hw > 14 && hd > 14) {
    const holeR = Math.max(1.8, Math.min(4.2, Math.min(hw, hd) * 0.14));
    const ox = hw - holeR * 2.4;
    const oz = hd - holeR * 2.4;
    for (const [cx, cz] of [
      [-ox, -oz],
      [ox, -oz],
      [ox, oz],
      [-ox, oz],
    ]) {
      const hole = new THREE.Path();
      hole.absarc(cx, cz, holeR, 0, Math.PI * 2, true);
      s.holes.push(hole);
    }
  }

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(1, h - bev * 2),
    bevelEnabled: bev > 0.15,
    bevelThickness: bev,
    bevelSize: bev,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.rotateX(-Math.PI / 2);
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

function buildBracketLGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const wall = Math.max(3, Math.min(w, h) * 0.24);
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(w, 0);
  s.lineTo(w, wall);
  s.lineTo(wall, wall);
  s.lineTo(wall, h);
  s.lineTo(0, h);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(2, d),
    bevelEnabled: true,
    bevelThickness: Math.min(1.2, wall * 0.15),
    bevelSize: Math.min(1.0, wall * 0.12),
    bevelSegments: 2,
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

export function buildSingleCadGeometry(part: CadFeaturePart): THREE.BufferGeometry {
  const { width, height, depth, radius, innerRadius, teeth, moduleMm, chamferMm, boltCount } =
    part.dimensions;
  switch (part.kind) {
    case 'cylinder_shaft':
      return new THREE.CylinderGeometry(Math.max(1, radius), Math.max(1, radius), Math.max(1, height), 42);
    case 'tube_bore':
      return buildFlangeGeometry(radius, Math.max(1, innerRadius), height, 0, chamferMm);
    case 'flange_ring':
      return buildFlangeGeometry(radius, innerRadius, height, boltCount, chamferMm);
    case 'spur_gear':
      return buildSpurGearGeometry(teeth, moduleMm, height, innerRadius);
    case 'revolve_pulley':
      return buildPulleyGeometry(radius, innerRadius, height);
    case 'torus_seal': {
      const tr = Math.max(1.5, Math.min(radius * 0.45, depth * 0.32));
      const g = new THREE.TorusGeometry(Math.max(4, radius), tr, 22, 56);
      g.rotateX(Math.PI / 2);
      return g;
    }
    case 'cone_taper':
      return new THREE.CylinderGeometry(
        Math.max(0.5, innerRadius),
        Math.max(1.5, radius),
        Math.max(2, height),
        42
      );
    case 'bracket_l':
      return buildBracketLGeometry(width, height, depth);
    case 'chamfer_block':
      return buildChamferBlockGeometry(width, height, depth, chamferMm, boltCount);
    default:
      return new THREE.BoxGeometry(Math.max(1, width), Math.max(1, height), Math.max(1, depth));
  }
}

export function createCadPartMaterial(
  part: CadFeaturePart,
  renderMode: CadRenderMode,
  isSelected: boolean,
  isColliding: boolean,
  clippingPlanes: THREE.Plane[]
): THREE.Material {
  if (renderMode === 'glsl_curvature') {
    const sh = createCadInspectionShaderMaterial(clippingPlanes);
    sh.uniforms.uSelected.value = isSelected ? 1 : 0;
    return sh;
  }

  const spec = CAD_MATERIALS[part.materialId] ?? CAD_MATERIALS.alu_6061;
  const baseColor = new THREE.Color(part.customColor || spec.color);
  const emissive = isColliding
    ? new THREE.Color('#ef4444')
    : isSelected
      ? new THREE.Color('#00f5d4')
      : new THREE.Color('#000000');

  return new THREE.MeshPhysicalMaterial({
    color: baseColor,
    metalness: renderMode === 'xray' ? 0.2 : spec.metalness,
    roughness: renderMode === 'xray' ? 0.35 : spec.roughness,
    clearcoat: spec.clearcoat,
    clearcoatRoughness: 0.22,
    wireframe: renderMode === 'wireframe',
    transparent: renderMode === 'xray',
    opacity: renderMode === 'xray' ? 0.34 : 1,
    emissive,
    emissiveIntensity: isColliding ? 0.32 : isSelected ? 0.16 : 0,
    clippingPlanes,
    clipShadows: true,
    side: clippingPlanes.length > 0 || renderMode === 'xray' ? THREE.DoubleSide : THREE.FrontSide,
  });
}

export function buildExportGroupFromParts(
  parts: CadFeaturePart[],
  importedMeshes: CadImportedMeshSummary[] = []
): THREE.Group {
  const root = new THREE.Group();
  root.name = 'SI_CAD_Assembly';
  for (const part of parts) {
    if (part.suppressed || !part.visible) continue;
    const geo = buildSingleCadGeometry(part);
    const spec = CAD_MATERIALS[part.materialId] ?? CAD_MATERIALS.alu_6061;
    const mat = new THREE.MeshStandardMaterial({
      color: part.customColor || spec.color,
      metalness: spec.metalness,
      roughness: spec.roughness,
    });
    const count =
      part.patternMode === 'none' ? 1 : Math.max(1, Math.min(16, Math.round(part.patternCount)));
    for (let idx = 0; idx < count; idx += 1) {
      const mesh = new THREE.Mesh(idx === 0 ? geo : geo.clone(), mat);
      mesh.name = count > 1 ? `${part.name}_${idx + 1}` : part.name;
      let ox = 0;
      let oz = 0;
      if (part.patternMode === 'circular' && count > 1) {
        const ang = (idx / count) * Math.PI * 2;
        ox = Math.cos(ang) * part.patternRadius;
        oz = Math.sin(ang) * part.patternRadius;
      } else if (part.patternMode === 'linear' && count > 1) {
        ox = idx * part.patternStep;
      }
      mesh.position.set(part.position[0] + ox, part.position[1], part.position[2] + oz);
      mesh.rotation.set(
        THREE.MathUtils.degToRad(part.rotationDeg[0]),
        THREE.MathUtils.degToRad(part.rotationDeg[1]),
        THREE.MathUtils.degToRad(part.rotationDeg[2])
      );
      root.add(mesh);
    }
  }
  for (const imp of importedMeshes) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(imp.positions, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ color: imp.color, metalness: 0.65, roughness: 0.3 })
    );
    mesh.name = imp.name;
    root.add(mesh);
  }
  return root;
}

export function triggerFileDownload(content: BlobPart, filename: string, mime: string): void {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function exportGroupToStl(group: THREE.Object3D, filename: string, binary = true): void {
  const exporter = new STLExporter();
  if (binary) {
    const dv = exporter.parse(group, { binary: true });
    triggerFileDownload(dv.buffer as ArrayBuffer, filename, 'model/stl');
  } else {
    const txt = exporter.parse(group, { binary: false });
    triggerFileDownload(txt, filename, 'text/plain;charset=utf-8');
  }
}

export function exportGroupToObj(group: THREE.Object3D, filename: string): void {
  const exporter = new OBJExporter();
  const txt = exporter.parse(group);
  triggerFileDownload(txt, filename, 'text/plain;charset=utf-8');
}

export async function exportGroupToGlb(group: THREE.Object3D, filename: string): Promise<void> {
  const exporter = new GLTFExporter();
  const binary = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      group,
      (res) => {
        if (res instanceof ArrayBuffer) resolve(res);
        else resolve(new TextEncoder().encode(JSON.stringify(res)).buffer as ArrayBuffer);
      },
      (err) => reject(err),
      { binary: true }
    );
  });
  triggerFileDownload(binary, filename, 'model/gltf-binary');
}

export async function importMeshFileToSummary(file: File): Promise<CadImportedMeshSummary> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const id = `imp-${Date.now().toString(36)}`;
  if (ext === 'stl') {
    const buf = await file.arrayBuffer();
    const loader = new STLLoader();
    const geo = loader.parse(buf);
    geo.center();
    const pos = geo.getAttribute('position');
    const arr = Array.from(pos.array as Float32Array).slice(0, 180_000);
    return {
      id,
      name: file.name,
      format: 'stl',
      vertices: Math.floor(arr.length / 3),
      triangles: Math.floor(arr.length / 9),
      color: '#38BDF8',
      positions: arr,
    };
  }
  if (ext === 'obj') {
    const txt = await file.text();
    const loader = new OBJLoader();
    const obj = loader.parse(txt);
    const positions: number[] = [];
    obj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const g = (child as THREE.Mesh).geometry;
        const nonIdx = g.index ? g.toNonIndexed() : g;
        const attr = nonIdx.getAttribute('position');
        if (attr) {
          for (let i = 0; i < attr.array.length && positions.length < 180_000; i += 1) {
            positions.push(attr.array[i]);
          }
        }
      }
    });
    return {
      id,
      name: file.name,
      format: 'obj',
      vertices: Math.floor(positions.length / 3),
      triangles: Math.floor(positions.length / 9),
      color: '#20B879',
      positions,
    };
  }
  throw new Error(`Format .${ext || '?'} non supporté pour l'import direct (utilisez .stl, .obj ou .json).`);
}
