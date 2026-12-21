import * as THREE from 'three';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  CAD_MATERIALS,
  type CadFeaturePart,
  type CadImportedMeshSummary,
  type CadRenderMode,
  type SketchProfile2D,
} from './siCadSchema';

/**
 * SolidWorks-style Zebra Stripes reflection shader (surface G1/G2 continuity check).
 */
export function createZebraShaderMaterial(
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
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
      }
    `,
    fragmentShader: `
      #include <clipping_planes_pars_fragment>
      uniform float uTime;
      uniform float uSelected;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        #include <clipping_planes_fragment>
        vec3 r = reflect(-normalize(vViewDir), normalize(vNormalW));
        float band = sin((r.y * 16.0 + r.x * 6.0) + uTime * 0.45);
        float stripe = smoothstep(-0.08, 0.08, band);
        vec3 col = mix(vec3(0.04, 0.06, 0.10), vec3(0.92, 0.98, 1.0), stripe);
        if (uSelected > 0.5) col = mix(col, vec3(0.0, 0.94, 1.0), 0.22);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * SolidWorks / Fusion 360 Draft Angle shader (green = positive pull +Y, red = negative, amber = vertical wall).
 */
export function createDraftAngleShaderMaterial(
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
      varying vec3 vNormalW;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
      }
    `,
    fragmentShader: `
      #include <clipping_planes_pars_fragment>
      uniform float uSelected;
      varying vec3 vNormalW;
      void main() {
        #include <clipping_planes_fragment>
        float d = clamp(normalize(vNormalW).y, -1.0, 1.0);
        vec3 col = d > 0.055 ? vec3(0.08, 0.80, 0.48) : (d < -0.055 ? vec3(0.92, 0.24, 0.34) : vec3(0.98, 0.72, 0.14));
        float shade = 0.65 + 0.35 * abs(dot(normalize(vNormalW), normalize(vec3(0.5, 0.8, 0.4))));
        col *= shade;
        if (uSelected > 0.5) col = mix(col, vec3(0.0, 0.94, 1.0), 0.25);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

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

function buildHexBoltGeometry(shankRadius: number, totalHeight: number, headRadius: number): THREE.BufferGeometry {
  const sr = Math.max(1.5, shankRadius);
  const hr = Math.max(sr * 1.55, headRadius);
  const headH = Math.max(3, Math.min(totalHeight * 0.35, sr * 1.35));
  const shankH = Math.max(4, totalHeight - headH);

  // Build watertight lathe-like merged head + shank non-indexed triangles
  const headShape = new THREE.Shape();
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    const x = Math.cos(a) * hr;
    const y = Math.sin(a) * hr;
    if (i === 0) headShape.moveTo(x, y);
    else headShape.lineTo(x, y);
  }
  headShape.closePath();

  const head = new THREE.ExtrudeGeometry(headShape, {
    depth: headH,
    bevelEnabled: true,
    bevelThickness: Math.min(0.8, headH * 0.14),
    bevelSize: Math.min(0.7, hr * 0.08),
    bevelSegments: 2,
  });
  head.rotateX(-Math.PI / 2);
  head.translate(0, shankH / 2, 0);

  const shank = new THREE.CylinderGeometry(sr, sr * 0.94, shankH, 24);
  shank.translate(0, -headH / 2, 0);

  const hNon = head.index ? head.toNonIndexed() : head;
  const sNon = shank.index ? shank.toNonIndexed() : shank;
  const hp = hNon.getAttribute('position').array as Float32Array;
  const sp = sNon.getAttribute('position').array as Float32Array;
  const merged = new Float32Array(hp.length + sp.length);
  merged.set(hp, 0);
  merged.set(sp, hp.length);

  head.dispose();
  shank.dispose();
  if (hNon !== head) hNon.dispose();
  if (sNon !== shank) sNon.dispose();

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(merged, 3));
  out.center();
  out.computeVertexNormals();
  return out;
}

function buildBallBearingGeometry(outerR: number, innerR: number, width: number): THREE.BufferGeometry {
  const ro = Math.max(8, outerR);
  const ri = Math.max(2.5, Math.min(ro - 4, innerR));
  const w = Math.max(4, width);
  const mid = (ro + ri) * 0.5;
  const raceThick = Math.max(1.5, (ro - ri) * 0.24);

  const parts: THREE.BufferGeometry[] = [];
  const makeRing = (rOut: number, rIn: number, h: number) => {
    const s = new THREE.Shape();
    s.absarc(0, 0, rOut, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
    s.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(s, {
      depth: h,
      bevelEnabled: true,
      bevelThickness: Math.min(0.6, h * 0.08),
      bevelSize: Math.min(0.5, (rOut - rIn) * 0.15),
      bevelSegments: 2,
      curveSegments: 32,
    });
    g.rotateX(-Math.PI / 2);
    g.translate(0, -h / 2, 0);
    return g;
  };

  parts.push(makeRing(ro, ro - raceThick, w));
  parts.push(makeRing(ri + raceThick, ri, w));
  const ballR = Math.max(1.2, Math.min((ro - ri - raceThick * 2) * 0.48, w * 0.36));
  const ballCount = Math.max(6, Math.min(14, Math.floor((Math.PI * mid) / Math.max(2, ballR * 1.45))));
  for (let i = 0; i < ballCount; i += 1) {
    const a = (i / ballCount) * Math.PI * 2;
    const b = new THREE.SphereGeometry(ballR, 12, 10);
    b.translate(Math.cos(a) * mid, 0, Math.sin(a) * mid);
    parts.push(b);
  }

  let totalFloats = 0;
  const nonIndexed = parts.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g;
    totalFloats += (ni.getAttribute('position').array as Float32Array).length;
    return ni;
  });
  const merged = new Float32Array(totalFloats);
  let off = 0;
  for (let i = 0; i < nonIndexed.length; i += 1) {
    const arr = nonIndexed[i].getAttribute('position').array as Float32Array;
    merged.set(arr, off);
    off += arr.length;
    if (nonIndexed[i] !== parts[i]) nonIndexed[i].dispose();
    parts[i].dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(merged, 3));
  out.center();
  out.computeVertexNormals();
  return out;
}

function buildRibGussetGeometry(w: number, h: number, thickness: number, chamfer: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(Math.max(4, w), 0);
  s.lineTo(0, Math.max(4, h));
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(2, thickness),
    bevelEnabled: chamfer > 0.1,
    bevelThickness: Math.min(chamfer, thickness * 0.25),
    bevelSize: Math.min(chamfer, Math.min(w, h) * 0.08),
    bevelSegments: 2,
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

export function buildSketchExtrudeGeometry(
  profile: SketchProfile2D | undefined,
  depthMm: number,
  bevelMm: number
): THREE.BufferGeometry {
  const pts = profile?.points ?? [
    [-25, -18],
    [25, -18],
    [25, 18],
    [-25, 18],
  ];
  const s = new THREE.Shape();
  pts.forEach(([x, y], i) => {
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  });
  s.closePath();

  if (profile?.holeRadiusMm && profile.holeRadiusMm > 0.5) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, profile.holeRadiusMm, 0, Math.PI * 2, true);
    s.holes.push(hole);
  }

  const d = Math.max(1, depthMm);
  const bev = Math.max(0, Math.min(bevelMm, d * 0.3));
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: d,
    bevelEnabled: bev > 0.05,
    bevelThickness: bev,
    bevelSize: bev,
    bevelSegments: 2,
    curveSegments: 24,
  });
  if (profile?.plane === 'xz') geo.rotateX(-Math.PI / 2);
  else if (profile?.plane === 'yz') geo.rotateY(Math.PI / 2);
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

function buildSketchRevolveGeometry(profile: SketchProfile2D | undefined): THREE.BufferGeometry {
  const rawPts = profile?.points ?? [
    [8, -16],
    [24, -16],
    [24, 0],
    [16, 16],
    [8, 16],
  ];
  const lathePts = rawPts.map(([x, y]) => new THREE.Vector2(Math.max(0.5, Math.abs(x)), y));
  if (lathePts.length >= 2) {
    lathePts.push(lathePts[0].clone());
  }
  const phiLength = THREE.MathUtils.degToRad(
    Math.max(15, Math.min(360, profile?.revolveAngleDeg ?? 360))
  );
  const geo = new THREE.LatheGeometry(lathePts, 48, 0, phiLength);
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

// === Primitives FreeCAD (src/Mod/Part/App/PartFeatures.cpp) ===================
const FC_DEG = Math.PI / 180;

export function buildFcBox(width: number, height: number, depth: number): THREE.BufferGeometry {
  return new THREE.BoxGeometry(Math.max(1, width), Math.max(1, height), Math.max(1, depth));
}

export function buildFcCylinder(radius: number, height: number, angleDeg = 360): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(
    Math.max(0.5, radius),
    Math.max(0.5, radius),
    Math.max(1, height),
    64,
    1,
    false,
    0,
    Math.max(1, Math.min(360, angleDeg)) * FC_DEG
  );
}

export function buildFcSphere(radius: number, angleDeg = 360): THREE.BufferGeometry {
  return new THREE.SphereGeometry(
    Math.max(0.5, radius),
    64,
    48,
    0,
    Math.max(1, Math.min(360, angleDeg)) * FC_DEG
  );
}

export function buildFcCone(
  radius1: number,
  radius2: number,
  height: number,
  angleDeg = 360
): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(
    Math.max(0, radius2),
    Math.max(0.5, radius1),
    Math.max(1, height),
    64,
    1,
    false,
    0,
    Math.max(1, Math.min(360, angleDeg)) * FC_DEG
  );
}

export function buildFcTorus(radius1: number, radius2: number, angleDeg = 360): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(
    Math.max(2, radius1),
    Math.max(0.5, radius2),
    32,
    96,
    Math.max(1, Math.min(360, angleDeg)) * FC_DEG
  );
  g.rotateX(Math.PI / 2);
  return g;
}

export function buildFcPrism(sides: number, circumradius: number, height: number): THREE.BufferGeometry {
  const n = Math.max(3, Math.round(sides));
  return new THREE.CylinderGeometry(
    Math.max(1, circumradius),
    Math.max(1, circumradius),
    Math.max(1, height),
    n
  );
}

export function buildFcWedge(width: number, height: number, depth: number): THREE.BufferGeometry {
  // Coin triangulaire (prisme à base triangulaire droite) — approximation du Wedge FreeCAD.
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(Math.max(1, width), 0);
  shape.lineTo(0, Math.max(1, height));
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth: Math.max(1, depth), bevelEnabled: false });
}

export function buildSingleCadGeometry(part: CadFeaturePart): THREE.BufferGeometry {
  const { width, height, depth, radius, innerRadius, teeth, moduleMm, chamferMm, boltCount, radius2 = 0, angleDeg = 360 } =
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
    case 'fc_box':
      return buildFcBox(width, height, depth);
    case 'fc_cylinder':
      return buildFcCylinder(radius, height, angleDeg);
    case 'fc_sphere':
      return buildFcSphere(radius, angleDeg);
    case 'fc_cone':
      return buildFcCone(radius, radius2, height, angleDeg);
    case 'fc_torus':
      return buildFcTorus(radius, radius2 || Math.max(1, radius * 0.4), angleDeg);
    case 'fc_prism':
      return buildFcPrism(teeth || 6, radius, height);
    case 'fc_wedge':
      return buildFcWedge(width, height, depth);
    case 'bracket_l':
      return buildBracketLGeometry(width, height, depth);
    case 'chamfer_block':
      return buildChamferBlockGeometry(width, height, depth, chamferMm, boltCount);
    case 'hex_bolt':
      return buildHexBoltGeometry(radius, height, innerRadius || radius * 1.8);
    case 'ball_bearing':
      return buildBallBearingGeometry(radius, innerRadius, height);
    case 'rib_gusset':
      return buildRibGussetGeometry(width, height, depth, chamferMm);
    case 'sketch_extrude':
      return buildSketchExtrudeGeometry(part.sketchProfile, height, chamferMm);
    case 'sketch_revolve':
      return buildSketchRevolveGeometry(part.sketchProfile);
    case 'csg_result': {
      const g = new THREE.BufferGeometry();
      if (part.csgData && part.csgData.positions.length >= 9) {
        g.setAttribute(
          'position',
          new THREE.Float32BufferAttribute(part.csgData.positions, 3)
        );
        g.computeVertexNormals();
        g.computeBoundingBox();
        return g;
      }
      return new THREE.BoxGeometry(Math.max(1, width), Math.max(1, height), Math.max(1, depth));
    }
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
  if (renderMode === 'glsl_zebra') {
    const sh = createZebraShaderMaterial(clippingPlanes);
    sh.uniforms.uSelected.value = isSelected ? 1 : 0;
    return sh;
  }
  if (renderMode === 'glsl_draft') {
    const sh = createDraftAngleShaderMaterial(clippingPlanes);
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
  if (ext === 'glb' || ext === 'gltf') {
    const loader = new GLTFLoader();
    const buf = await file.arrayBuffer();
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      loader.parse(buf, '', (res) => resolve(res), (err) => reject(err));
    });
    const positions: number[] = [];
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        const g = mesh.geometry.clone();
        g.applyMatrix4(mesh.matrixWorld);
        const nonIdx = g.index ? g.toNonIndexed() : g;
        const attr = nonIdx.getAttribute('position');
        if (attr) {
          for (let i = 0; i < attr.array.length && positions.length < 240_000; i += 1) {
            positions.push(attr.array[i]);
          }
        }
        if (nonIdx !== g) nonIdx.dispose();
        g.dispose();
      }
    });
    if (positions.length < 9) {
      throw new Error('Fichier GLB/GLTF sans maillage exploitable.');
    }
    return {
      id,
      name: file.name,
      format: ext as 'glb' | 'gltf',
      vertices: Math.floor(positions.length / 3),
      triangles: Math.floor(positions.length / 9),
      color: '#00F0FF',
      positions,
    };
  }
  throw new Error(`Format .${ext || '?'} non supporté pour l'import direct (utilisez .stl, .obj, .glb, .gltf ou .json).`);
}

/**
 * Generates an industrial Bill of Materials (BOM / Nomenclature) CSV table.
 */
export function exportBomToCsv(
  projectName: string,
  parts: CadFeaturePart[]
): string {
  const header = [
    'Repere',
    'Designation',
    'Type_Feature',
    'Quantite',
    'Materiau',
    'Densite_kg_m3',
    'Dimensions_mm',
    'Position_XYZ_mm',
    'Volume_est_cm3',
    'Masse_unit_kg',
    'Masse_tot_kg',
    'Statut',
  ].join(';');

  const rows = parts.map((p, idx) => {
    const mat = CAD_MATERIALS[p.materialId] ?? CAD_MATERIALS.alu_6061;
    const qty = p.patternMode === 'none' ? 1 : Math.max(1, Math.round(p.patternCount));
    const d = p.dimensions;
    const volMm3 = p.csgData?.volumeMm3
      ? p.csgData.volumeMm3
      : p.kind === 'cylinder_shaft' || p.kind === 'hex_bolt'
        ? Math.PI * d.radius * d.radius * d.height
        : p.kind === 'tube_bore' || p.kind === 'flange_ring' || p.kind === 'ball_bearing'
          ? Math.PI * Math.max(1, d.radius * d.radius - d.innerRadius * d.innerRadius) * d.height
          : p.kind === 'spur_gear'
            ? Math.PI * Math.pow((d.teeth * d.moduleMm) / 2, 2) * d.height * 0.85
            : d.width * d.height * d.depth;
    const volCm3 = volMm3 / 1000;
    const massKg = (volMm3 * 1e-9) * mat.densityKgM3;
    const dimSummary = `${d.width}x${d.height}x${d.depth} (R${d.radius})`;
    return [
      `REP-${String(idx + 1).padStart(2, '0')}`,
      `"${p.name.replace(/"/g, '""')}"`,
      p.kind,
      qty,
      `"${mat.label}"`,
      mat.densityKgM3,
      `"${dimSummary}"`,
      `"${p.position.map((v) => v.toFixed(1)).join(', ')}"`,
      volCm3.toFixed(2),
      massKg.toFixed(4),
      (massKg * qty).toFixed(4),
      p.suppressed ? 'SUPPRIME' : 'ACTIF',
    ].join(';');
  });

  return `# NOMENCLATURE (BOM) — ${projectName}\n${header}\n${rows.join('\n')}\n`;
}
