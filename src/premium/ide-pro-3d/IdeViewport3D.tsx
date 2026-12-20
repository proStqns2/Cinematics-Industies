import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Box, Camera, Grid3X3, Layers, Sparkles } from 'lucide-react';
import type { IdePrimitiveCommand } from './ideProSchema';
import { evaluateCsgBoolean } from '../si-cad/csgBooleanEngine';

export type IdeShaderMode = 'pbr' | 'wireframe' | 'custom_glsl';

export interface IdeViewportMetrics {
  vertices: number;
  triangles: number;
  drawCalls: number;
  parts: number;
}

interface IdeViewport3DProps {
  commands: IdePrimitiveCommand[];
  customFragmentGlsl: string;
  shaderMode: IdeShaderMode;
  showBboxes: boolean;
  showNormals: boolean;
  onSceneGroupReady?: (group: THREE.Group | null) => void;
  onMetricsChange?: (m: IdeViewportMetrics) => void;
  onGlslError?: (err: string | null) => void;
}

function createSpringGeometry(
  coilR: number,
  wireR: number,
  turns: number,
  height: number
): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const steps = Math.max(48, Math.min(260, Math.round(turns * 24)));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const ang = t * turns * Math.PI * 2;
    pts.push(
      new THREE.Vector3(Math.cos(ang) * coilR, (t - 0.5) * height, Math.sin(ang) * coilR)
    );
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, steps, Math.max(0.4, wireR), 10, false);
}

function createGearGeo(
  teeth: number,
  moduleMm: number,
  thickness: number,
  boreR: number
): THREE.BufferGeometry {
  const z = Math.max(6, Math.min(96, Math.round(teeth)));
  const m = Math.max(0.5, moduleMm);
  const pitchR = (z * m) / 2;
  const outerR = pitchR + m * 0.92;
  const rootR = Math.max(2, pitchR - m * 1.15);
  const shape = new THREE.Shape();
  const step = (Math.PI * 2) / z;
  for (let i = 0; i < z; i += 1) {
    const a0 = i * step;
    if (i === 0) shape.moveTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
    else shape.lineTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
    shape.lineTo(Math.cos(a0 + step * 0.18) * rootR, Math.sin(a0 + step * 0.18) * rootR);
    shape.lineTo(Math.cos(a0 + step * 0.30) * outerR, Math.sin(a0 + step * 0.30) * outerR);
    shape.lineTo(Math.cos(a0 + step * 0.54) * outerR, Math.sin(a0 + step * 0.54) * outerR);
    shape.lineTo(Math.cos(a0 + step * 0.66) * rootR, Math.sin(a0 + step * 0.66) * rootR);
  }
  shape.closePath();
  if (boreR >= 1 && boreR < rootR * 0.78) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, boreR, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(1, thickness),
    bevelEnabled: thickness >= 5,
    bevelThickness: Math.min(0.8, thickness * 0.08),
    bevelSize: Math.min(0.5, m * 0.18),
    bevelSegments: 2,
  });
  g.rotateX(-Math.PI / 2);
  g.center();
  g.computeVertexNormals();
  return g;
}

function createFlangeOrTubeGeo(
  rOut: number,
  rIn: number,
  h: number,
  bolts: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, Math.max(2, rOut), 0, Math.PI * 2, false);
  if (rIn >= 0.8 && rIn < rOut - 0.5) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const nb = Math.max(0, Math.min(18, Math.round(bolts)));
  const band = rOut - rIn;
  if (nb > 0 && band >= 6) {
    const pcd = rIn + band * 0.54;
    const br = Math.max(1.2, Math.min(band * 0.22, (Math.PI * pcd) / (nb * 3.1)));
    for (let i = 0; i < nb; i += 1) {
      const a = (i / nb) * Math.PI * 2;
      const hole = new THREE.Path();
      hole.absarc(Math.cos(a) * pcd, Math.sin(a) * pcd, br, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    }
  }
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(1, h),
    bevelEnabled: h >= 4,
    bevelThickness: Math.min(0.8, h * 0.08),
    bevelSize: Math.min(0.6, band * 0.06),
    bevelSegments: 2,
    curveSegments: 38,
  });
  g.rotateX(-Math.PI / 2);
  g.center();
  g.computeVertexNormals();
  return g;
}

export function buildIdePrimitiveGeometry(cmd: IdePrimitiveCommand): THREE.BufferGeometry {
  const p = cmd.params;
  switch (cmd.kind) {
    case 'cylinder':
      return new THREE.CylinderGeometry(p.r || 10, p.r || 10, p.h || 30, 36);
    case 'tube':
      return createFlangeOrTubeGeo(p.rOut || 22, p.rIn || 12, p.h || 24, 0);
    case 'sphere':
      return new THREE.SphereGeometry(p.r || 12, 28, 22);
    case 'cone':
      return new THREE.CylinderGeometry(p.rTop ?? 2, p.rBottom || 14, p.h || 28, 36);
    case 'torus': {
      const g = new THREE.TorusGeometry(p.rMajor || 20, p.rTube || 4, 20, 48);
      g.rotateX(Math.PI / 2);
      return g;
    }
    case 'gear':
      return createGearGeo(p.teeth || 20, p.moduleMm || 2.5, p.thickness || 14, p.boreR || 6);
    case 'spring':
      return createSpringGeometry(p.coilR || 24, p.wireR || 3.5, p.turns || 7, p.height || 90);
    case 'flange':
      return createFlangeOrTubeGeo(p.rOut || 38, p.rIn || 12, p.h || 10, p.bolts || 6);
    case 'polygon':
      return new THREE.CylinderGeometry(
        Math.max(2, p.r || 20),
        Math.max(2, p.r || 20),
        Math.max(1, p.h || 14),
        Math.max(3, Math.round(p.sides || 6))
      );
    case 'hex_bolt': {
      const r = Math.max(1.5, p.r || 5);
      const h = Math.max(6, p.h || 38);
      const headR = Math.max(r * 1.6, p.headR || r * 1.8);
      const headH = Math.max(3, r * 1.3);
      const shankH = Math.max(4, h - headH);
      const head = new THREE.CylinderGeometry(headR, headR, headH, 6);
      head.translate(0, shankH / 2, 0);
      const shank = new THREE.CylinderGeometry(r, r * 0.94, shankH, 24);
      shank.translate(0, -headH / 2, 0);
      const hn = head.index ? head.toNonIndexed() : head;
      const sn = shank.index ? shank.toNonIndexed() : shank;
      const ha = hn.getAttribute('position').array as Float32Array;
      const sa = sn.getAttribute('position').array as Float32Array;
      const merged = new Float32Array(ha.length + sa.length);
      merged.set(ha, 0);
      merged.set(sa, ha.length);
      head.dispose();
      shank.dispose();
      if (hn !== head) hn.dispose();
      if (sn !== shank) sn.dispose();
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.BufferAttribute(merged, 3));
      out.computeVertexNormals();
      return out;
    }
    case 'bearing': {
      const ro = Math.max(8, p.rOut || 26);
      const ri = Math.max(2, Math.min(ro - 4, p.rIn || 12));
      const w = Math.max(4, p.w || 14);
      return createFlangeOrTubeGeo(ro, ri, w, 0);
    }
    default:
      return new THREE.BoxGeometry(p.w || 40, p.h || 12, p.d || 40);
  }
}

export interface ResolvedIdeSolid {
  name: string;
  geometry: THREE.BufferGeometry;
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale?: [number, number, number];
  color: string;
  metalness: number;
  roughness: number;
  isCsg?: boolean;
}

/**
 * Resolves all C# commands including real three-bvh-csg BooleanSubtract / BooleanUnion / BooleanIntersect!
 */
export function resolveIdeSolidsWithCsg(commands: IdePrimitiveCommand[]): ResolvedIdeSolid[] {
  const solids: ResolvedIdeSolid[] = [];
  for (const cmd of commands) {
    if (cmd.kind === 'csg_subtract' || cmd.kind === 'csg_union' || cmd.kind === 'csg_intersect') {
      const idxA = solids.findIndex((s) => s.name === cmd.targetName);
      const idxB = solids.findIndex((s) => s.name === cmd.toolName);
      if (idxA >= 0 && idxB >= 0 && idxA !== idxB) {
        const sA = solids[idxA];
        const sB = solids[idxB];
        const op =
          cmd.kind === 'csg_union'
            ? 'union'
            : cmd.kind === 'csg_intersect'
              ? 'intersect'
              : 'subtract';
        try {
          const res = evaluateCsgBoolean(
            sA.geometry,
            sA.position,
            sA.rotationDeg,
            sB.geometry,
            sB.position,
            sB.rotationDeg,
            op
          );
          sA.geometry.dispose();
          sB.geometry.dispose();
          const removeHigh = Math.max(idxA, idxB);
          const removeLow = Math.min(idxA, idxB);
          solids.splice(removeHigh, 1);
          solids.splice(removeLow, 1);
          solids.push({
            name: cmd.name || sA.name,
            geometry: res.geometry,
            position: res.centerOffset,
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            color: cmd.color || sA.color,
            metalness: sA.metalness,
            roughness: sA.roughness,
            isCsg: true,
          });
        } catch {
          // Leave original solids intact if boolean produces empty intersection
        }
      }
      continue;
    }

    solids.push({
      name: cmd.name,
      geometry: buildIdePrimitiveGeometry(cmd),
      position: [...cmd.position],
      rotationDeg: [...cmd.rotationDeg],
      scale: [...(cmd.scale ?? [1, 1, 1])],
      color: cmd.color,
      metalness: cmd.metalness,
      roughness: cmd.roughness,
    });
  }
  return solids;
}

export function buildIdeExportGroup(commands: IdePrimitiveCommand[]): THREE.Group {
  const group = new THREE.Group();
  group.name = 'IDE_Pro_3D_Model';
  const solids = resolveIdeSolidsWithCsg(commands);
  for (const s of solids) {
    const mat = new THREE.MeshStandardMaterial({
      color: s.color,
      metalness: s.metalness,
      roughness: s.roughness,
    });
    const mesh = new THREE.Mesh(s.geometry, mat);
    mesh.name = s.name;
    mesh.position.set(s.position[0], s.position[1], s.position[2]);
    mesh.rotation.set(
      THREE.MathUtils.degToRad(s.rotationDeg[0]),
      THREE.MathUtils.degToRad(s.rotationDeg[1]),
      THREE.MathUtils.degToRad(s.rotationDeg[2])
    );
    mesh.scale.set(s.scale?.[0] ?? 1, s.scale?.[1] ?? 1, s.scale?.[2] ?? 1);
    group.add(mesh);
  }
  return group;
}

export const IdeViewport3D: React.FC<IdeViewport3DProps> = ({
  commands,
  customFragmentGlsl,
  shaderMode,
  showBboxes,
  showNormals,
  onSceneGroupReady,
  onMetricsChange,
  onGlslError,
}) => {
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const groupRef = useRef<THREE.Group | null>(null);
  const helpersRef = useRef<THREE.Group | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const shaderMatsRef = useRef<THREE.ShaderMaterial[]>([]);
  const [showGrid, setShowGrid] = useState(true);
  const [autoRotate, setAutoRotate] = useState(false);
  const autoRotateRef = useRef(false);
  autoRotateRef.current = autoRotate;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth || 500, host.clientHeight || 420);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#050c11');
    scene.fog = new THREE.Fog('#050c11', 420, 1100);

    const camera = new THREE.PerspectiveCamera(
      40,
      (host.clientWidth || 500) / Math.max(1, host.clientHeight || 420),
      0.5,
      2500
    );
    camera.position.set(148, 115, 165);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.target.set(0, 32, 0);
    controlsRef.current = controls;

    scene.add(new THREE.HemisphereLight('#d6f5ec', '#0d1a26', 0.95));
    const key = new THREE.DirectionalLight('#ffffff', 2.05);
    key.position.set(160, 230, 140);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    scene.add(key);

    const rim = new THREE.DirectionalLight('#20b879', 0.95);
    rim.position.set(-180, 90, -140);
    scene.add(rim);

    const grid = new THREE.GridHelper(320, 32, '#1e6e58', '#13222b');
    scene.add(grid);
    gridRef.current = grid;

    const axes = new THREE.AxesHelper(54);
    axes.position.set(-125, 0.5, -125);
    scene.add(axes);

    const modelGroup = new THREE.Group();
    scene.add(modelGroup);
    groupRef.current = modelGroup;
    onSceneGroupReady?.(modelGroup);

    const helpers = new THREE.Group();
    scene.add(helpers);
    helpersRef.current = helpers;

    const ro = new ResizeObserver(() => {
      const w = host.clientWidth || 500;
      const h = Math.max(200, host.clientHeight || 420);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(host);

    let raf = 0;
    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      if (document.hidden) return;
      controls.autoRotate = autoRotateRef.current;
      controls.autoRotateSpeed = 1.6;
      for (const sh of shaderMatsRef.current) {
        sh.uniforms.uTime.value = now * 0.001;
      }
      controls.update();
      renderer.render(scene, camera);
    };
    rendererRef.current = renderer;
    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      onSceneGroupReady?.(null);
      controls.dispose();
      renderer.dispose();
      rendererRef.current = null;
    };
  }, [onSceneGroupReady]);

  useEffect(() => {
    if (gridRef.current) gridRef.current.visible = showGrid;
  }, [showGrid]);

  useEffect(() => {
    const group = groupRef.current;
    const helpers = helpersRef.current;
    if (!group || !helpers) return;

    const disposeSubtree = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        const ml = obj as THREE.Mesh | THREE.Line | THREE.LineSegments;
        if (ml.geometry) ml.geometry.dispose();
        if (ml.material) {
          if (Array.isArray(ml.material)) ml.material.forEach((x) => x.dispose());
          else ml.material.dispose();
        }
      });
    };
    disposeSubtree(group);
    disposeSubtree(helpers);
    while (group.children.length > 0) group.remove(group.children[0]);
    while (helpers.children.length > 0) helpers.remove(helpers.children[0]);
    shaderMatsRef.current = [];

    const fragBody = customFragmentGlsl.includes('gl_FragColor')
      ? customFragmentGlsl
      : `void main() { gl_FragColor = vec4(uBaseColor, 1.0); }`;
    const wrappedFrag = `
      uniform float uTime;
      uniform vec3 uBaseColor;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      ${fragBody}
    `;

    // Real WebGL GLSL compilation diagnostic check (never fail silently!)
    let glslValid = true;
    if (shaderMode === 'custom_glsl' && rendererRef.current) {
      const gl = rendererRef.current.getContext();
      const testShader = gl.createShader(gl.FRAGMENT_SHADER);
      if (testShader) {
        gl.shaderSource(testShader, `precision mediump float;\n${wrappedFrag}`);
        gl.compileShader(testShader);
        if (!gl.getShaderParameter(testShader, gl.COMPILE_STATUS)) {
          glslValid = false;
          onGlslError?.(gl.getShaderInfoLog(testShader) || 'Erreur de compilation GLSL.');
        } else {
          onGlslError?.(null);
        }
        gl.deleteShader(testShader);
      }
    } else {
      onGlslError?.(null);
    }

    let verts = 0;
    let tris = 0;
    let dcs = 0;

    const resolvedSolids = resolveIdeSolidsWithCsg(commands);
    for (const cmd of resolvedSolids) {
      const geo = cmd.geometry;
      let mat: THREE.Material;
      if (shaderMode === 'custom_glsl' && glslValid) {
        const sh = new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uBaseColor: { value: new THREE.Color(cmd.color) },
          },
          vertexShader: `
            varying vec3 vNormal;
            varying vec3 vViewDir;
            varying vec3 vWorldPos;
            void main() {
              vec4 wp = modelMatrix * vec4(position, 1.0);
              vWorldPos = wp.xyz;
              vNormal = normalize(mat3(modelMatrix) * normal);
              vViewDir = normalize(cameraPosition - wp.xyz);
              gl_Position = projectionMatrix * viewMatrix * wp;
            }
          `,
          fragmentShader: wrappedFrag,
        });
        shaderMatsRef.current.push(sh);
        mat = sh;
      } else {
        mat = new THREE.MeshPhysicalMaterial({
          color: cmd.color,
          metalness: cmd.metalness,
          roughness: cmd.roughness,
          clearcoat: 0.18,
          wireframe: shaderMode === 'wireframe',
        });
      }

      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = cmd.name;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.position.set(cmd.position[0], cmd.position[1], cmd.position[2]);
      mesh.rotation.set(
        THREE.MathUtils.degToRad(cmd.rotationDeg[0]),
        THREE.MathUtils.degToRad(cmd.rotationDeg[1]),
        THREE.MathUtils.degToRad(cmd.rotationDeg[2])
      );
      mesh.scale.set(cmd.scale?.[0] ?? 1, cmd.scale?.[1] ?? 1, cmd.scale?.[2] ?? 1);
      group.add(mesh);

      if (showBboxes) {
        mesh.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(mesh);
        helpers.add(new THREE.Box3Helper(box, new THREE.Color('#00f5d4')));
      }

      if (showNormals) {
        const posAttr = geo.getAttribute('position');
        const normAttr = geo.getAttribute('normal');
        if (posAttr && normAttr) {
          const pts: number[] = [];
          const step = Math.max(1, Math.floor(posAttr.count / 120));
          for (let i = 0; i < posAttr.count; i += step) {
            const x = posAttr.getX(i);
            const y = posAttr.getY(i);
            const z = posAttr.getZ(i);
            pts.push(x, y, z, x + normAttr.getX(i) * 4.5, y + normAttr.getY(i) * 4.5, z + normAttr.getZ(i) * 4.5);
          }
          const nGeo = new THREE.BufferGeometry();
          nGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
          const nLine = new THREE.LineSegments(
            nGeo,
            new THREE.LineBasicMaterial({ color: '#f59e0b' })
          );
          nLine.position.copy(mesh.position);
          nLine.rotation.copy(mesh.rotation);
          helpers.add(nLine);
        }
      }

      const posAttr = geo.getAttribute('position');
      const vc = posAttr ? posAttr.count : 0;
      const tc = geo.index ? Math.floor(geo.index.count / 3) : Math.floor(vc / 3);
      verts += vc;
      tris += tc;
      dcs += 1;
    }

    onMetricsChange?.({
      vertices: verts,
      triangles: tris,
      drawCalls: dcs,
      parts: commands.length,
    });
  }, [commands, customFragmentGlsl, shaderMode, showBboxes, showNormals, onMetricsChange]);

  const setView = (v: 'iso' | 'front' | 'top') => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    ctrl.target.set(0, 32, 0);
    if (v === 'iso') cam.position.set(148, 115, 165);
    else if (v === 'front') cam.position.set(0, 42, 230);
    else cam.position.set(0, 270, 0.1);
    ctrl.update();
  };

  return (
    <div className="relative h-full min-h-[380px] w-full overflow-hidden rounded-2xl border border-emerald-400/25 bg-[#050c11]">
      <div ref={hostRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

      <div className="absolute left-3 top-3 flex items-center gap-1 rounded-xl border border-white/12 bg-black/75 p-1 font-mono text-[10px] backdrop-blur-md">
        <Camera className="mx-1 h-3.5 w-3.5 text-emerald-300" />
        <button
          type="button"
          onClick={() => setView('iso')}
          className="rounded px-2 py-0.5 text-slate-200 hover:bg-emerald-500/20 cursor-pointer"
        >
          ISO
        </button>
        <button
          type="button"
          onClick={() => setView('front')}
          className="rounded px-2 py-0.5 text-slate-200 hover:bg-emerald-500/20 cursor-pointer"
        >
          Face
        </button>
        <button
          type="button"
          onClick={() => setView('top')}
          className="rounded px-2 py-0.5 text-slate-200 hover:bg-emerald-500/20 cursor-pointer"
        >
          Haut
        </button>
        <span className="mx-0.5 h-3.5 w-px bg-white/15" />
        <button
          type="button"
          onClick={() => setShowGrid((v) => !v)}
          className={`rounded p-1 cursor-pointer ${
            showGrid ? 'bg-emerald-500/25 text-emerald-200' : 'text-slate-400'
          }`}
          title="Grille"
        >
          <Grid3X3 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setAutoRotate((v) => !v)}
          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 cursor-pointer ${
            autoRotate ? 'bg-amber-400/25 text-amber-200' : 'text-slate-400 hover:text-white'
          }`}
          title="Rotation caméra automatique"
        >
          <Sparkles className="h-3 w-3" /> Turntable
        </button>
      </div>

      <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-2 font-mono text-[9.5px] text-slate-300">
        <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-black/70 px-2.5 py-1 backdrop-blur-md">
          <Box className="h-3 w-3 text-emerald-300" /> Three.js BufferGeometry · ACES Filmic
        </span>
        <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-black/70 px-2.5 py-1 backdrop-blur-md">
          <Layers className="h-3 w-3 text-cyan-300" /> {commands.length} solide(s) C#
        </span>
      </div>
    </div>
  );
};
