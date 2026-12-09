import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import {
  Camera,
  Crosshair,
  Grid3X3,
  Magnet,
  Move,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Ruler,
  Scissors,
} from 'lucide-react';
import {
  buildSingleCadGeometry,
  createCadPartMaterial,
} from '../geometry/cadGeometryBuilder';
import {
  SiCadPhysicsEngine,
  type PhysicsStepTelemetry,
} from './rapierPhysicsAdapter';
import type {
  CadFeaturePart,
  CadImportedMeshSummary,
  CadRenderMode,
  CadSectionAxis,
} from '../model/siCadSchema';

export interface SiCadViewportStats {
  vertices: number;
  triangles: number;
  drawCalls: number;
}

interface SiCadViewport3DProps {
  parts: CadFeaturePart[];
  importedMeshes: CadImportedMeshSummary[];
  selectedPartId: string | null;
  collidingPartIds: Set<string>;
  renderMode: CadRenderMode;
  explodeFactor: number; // 0..1
  sectionAxis: CadSectionAxis;
  sectionOffset: number; // -120..120
  physicsRunning: boolean;
  physicsResetToken: number;
  onSelectPart: (id: string | null) => void;
  onTransformPart?: (
    id: string,
    position: [number, number, number],
    rotationDeg: [number, number, number]
  ) => void;
  onTogglePhysics: () => void;
  onResetPhysics: () => void;
  onPhysicsTelemetry?: (t: PhysicsStepTelemetry) => void;
  onStatsChange?: (s: SiCadViewportStats) => void;
  /** V15 spatial view cube (right-hand top corner) */
  showViewCube?: boolean;
}

export const SiCadViewport3D: React.FC<SiCadViewport3DProps> = ({
  parts,
  importedMeshes,
  selectedPartId,
  collidingPartIds,
  renderMode,
  explodeFactor,
  sectionAxis,
  sectionOffset,
  physicsRunning,
  physicsResetToken,
  onSelectPart,
  onTransformPart,
  onTogglePhysics,
  onResetPhysics,
  onPhysicsTelemetry,
  onStatsChange,
  showViewCube = true,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const transformRef = useRef<TransformControls | null>(null);
  const partsGroupRef = useRef<THREE.Group | null>(null);
  const partAnchorMapRef = useRef<Map<string, THREE.Group>>(new Map());
  const shaderMatsRef = useRef<THREE.ShaderMaterial[]>([]);
  const measureGroupRef = useRef<THREE.Group | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const axesRef = useRef<THREE.AxesHelper | null>(null);
  const physicsRef = useRef<SiCadPhysicsEngine>(new SiCadPhysicsEngine());
  const physicsRunningRef = useRef(physicsRunning);
  physicsRunningRef.current = physicsRunning;
  const onTransformPartRef = useRef(onTransformPart);
  onTransformPartRef.current = onTransformPart;
  const gizmoDraggingRef = useRef(false);

  const [showGrid, setShowGrid] = useState(true);
  const [showAxes, setShowAxes] = useState(true);
  const [measureMode, setMeasureMode] = useState(false);
  const [gizmoMode, setGizmoMode] = useState<'none' | 'translate' | 'rotate'>('translate');
  const [gizmoSnap, setGizmoSnap] = useState(true);
  const measureModeRef = useRef(false);
  measureModeRef.current = measureMode;
  const measurePointsRef = useRef<THREE.Vector3[]>([]);
  const [measuredDistanceMm, setMeasuredDistanceMm] = useState<number | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const onSelectPartRef = useRef(onSelectPart);
  onSelectPartRef.current = onSelectPart;
  const onPhysicsTelemetryRef = useRef(onPhysicsTelemetry);
  onPhysicsTelemetryRef.current = onPhysicsTelemetry;

  // Boot Three.js WebGL context once
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('Contexte WebGL indisponible sur ce navigateur.');
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth || 640, host.clientHeight || 420);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.localClippingEnabled = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    host.innerHTML = '';
    host.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#060d12');
    scene.fog = new THREE.Fog('#060d12', 420, 1200);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      40,
      (host.clientWidth || 640) / Math.max(1, host.clientHeight || 420),
      0.5,
      3000
    );
    camera.position.set(145, 118, 165);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.target.set(0, 18, 0);
    controls.maxDistance = 900;
    controls.minDistance = 20;
    controlsRef.current = controls;

    // Industrial studio 3-point PBR lighting
    const hemi = new THREE.HemisphereLight('#d8f3ec', '#0d1924', 0.95);
    scene.add(hemi);

    const key = new THREE.DirectionalLight('#ffffff', 2.0);
    key.position.set(160, 240, 140);
    key.castShadow = true;
    key.shadow.mapSize.width = 1024;
    key.shadow.mapSize.height = 1024;
    key.shadow.camera.near = 20;
    key.shadow.camera.far = 700;
    const d = 190;
    key.shadow.camera.left = -d;
    key.shadow.camera.right = d;
    key.shadow.camera.top = d;
    key.shadow.camera.bottom = -d;
    key.shadow.bias = -0.0005;
    scene.add(key);

    const rimEmerald = new THREE.DirectionalLight('#00f0ff', 0.9);
    rimEmerald.position.set(-180, 90, -140);
    scene.add(rimEmerald);

    const fillGold = new THREE.DirectionalLight('#8b5cf6', 0.55);
    fillGold.position.set(-60, 140, 200);
    scene.add(fillGold);

    // Subtle shadow-receiving CAD floor plane
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(800, 800),
      new THREE.ShadowMaterial({ opacity: 0.36 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.15;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(360, 36, '#0d4e5a', '#111827');
    grid.position.y = 0;
    scene.add(grid);
    gridRef.current = grid;

    const axes = new THREE.AxesHelper(68);
    axes.position.set(-140, 0.5, -140);
    scene.add(axes);
    axesRef.current = axes;

    const partsGroup = new THREE.Group();
    scene.add(partsGroup);
    partsGroupRef.current = partsGroup;

    const measureGroup = new THREE.Group();
    scene.add(measureGroup);
    measureGroupRef.current = measureGroup;

    // Interactive SolidWorks / Fusion 360 3D TransformControls gizmo
    const transform = new TransformControls(camera, renderer.domElement);
    transform.setSize(0.8);
    transform.setTranslationSnap(5);
    transform.setRotationSnap(THREE.MathUtils.degToRad(15));
    transform.addEventListener('dragging-changed', (ev) => {
      const dragging = Boolean(ev.value);
      gizmoDraggingRef.current = dragging;
      controls.enabled = !dragging;
      if (!dragging && transform.object?.userData?.cadPartId) {
        const obj = transform.object;
        const pid = String(obj.userData.cadPartId);
        onTransformPartRef.current?.(
          pid,
          [
            Number(obj.position.x.toFixed(1)),
            Number(obj.position.y.toFixed(1)),
            Number(obj.position.z.toFixed(1)),
          ],
          [
            Math.round(THREE.MathUtils.radToDeg(obj.rotation.x)),
            Math.round(THREE.MathUtils.radToDeg(obj.rotation.y)),
            Math.round(THREE.MathUtils.radToDeg(obj.rotation.z)),
          ]
        );
      }
    });
    scene.add(transform.getHelper());
    transformRef.current = transform;

    // Raycasting for selection & interactive caliper distance measurement
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      downPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      if (gizmoDraggingRef.current) return;
      const distMoved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      if (distMoved > 5) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(partsGroup.children, true);
      if (hits.length === 0) {
        if (!measureModeRef.current) onSelectPartRef.current(null);
        return;
      }
      const first = hits[0];
      if (measureModeRef.current) {
        const pts = measurePointsRef.current;
        if (pts.length >= 2) {
          pts.length = 0;
          while (measureGroup.children.length > 0) {
            const c = measureGroup.children.pop();
            if (c) measureGroup.remove(c);
          }
        }
        pts.push(first.point.clone());
        const dot = new THREE.Mesh(
          new THREE.SphereGeometry(2.4, 14, 14),
          new THREE.MeshBasicMaterial({ color: '#f59e0b' })
        );
        dot.position.copy(first.point);
        measureGroup.add(dot);
        if (pts.length === 2) {
          const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
          const line = new THREE.Line(
            lineGeo,
            new THREE.LineBasicMaterial({ color: '#00f5d4' })
          );
          measureGroup.add(line);
          setMeasuredDistanceMm(Number(pts[0].distanceTo(pts[1]).toFixed(2)));
        } else {
          setMeasuredDistanceMm(null);
        }
        return;
      }

      let cur: THREE.Object3D | null = first.object;
      while (cur && !cur.userData?.cadPartId) {
        cur = cur.parent;
      }
      if (cur?.userData?.cadPartId) {
        onSelectPartRef.current(String(cur.userData.cadPartId));
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const ro = new ResizeObserver(() => {
      const w = host.clientWidth || 640;
      const h = Math.max(240, host.clientHeight || 420);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(host);

    let raf = 0;
    let lastT = performance.now();
    let telemetryTick = 0;

    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      if (document.hidden) {
        lastT = now;
        return;
      }
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;

      for (const sh of shaderMatsRef.current) {
        sh.uniforms.uTime.value = now * 0.001;
      }

      if (physicsRunningRef.current) {
        const positions = physicsRef.current.step(dt);
        for (const [id, pos] of positions.entries()) {
          const anchor = partAnchorMapRef.current.get(id);
          if (anchor) anchor.position.set(pos[0], pos[1], pos[2]);
        }
        telemetryTick += 1;
        if (telemetryTick % 8 === 0) {
          onPhysicsTelemetryRef.current?.(physicsRef.current.getTelemetry());
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      transform.detach();
      transform.dispose();
      controls.dispose();
      renderer.dispose();
    };
  }, []);

  // Sync TransformControls gizmo mode & snapping
  useEffect(() => {
    const t = transformRef.current;
    if (!t) return;
    t.setTranslationSnap(gizmoSnap ? 5 : null);
    t.setRotationSnap(gizmoSnap ? THREE.MathUtils.degToRad(15) : null);
    if (gizmoMode === 'none' || physicsRunning || explodeFactor > 0.01 || measureMode) {
      t.detach();
      return;
    }
    t.setMode(gizmoMode);
    const anchor = selectedPartId ? partAnchorMapRef.current.get(selectedPartId) : null;
    if (anchor) t.attach(anchor);
    else t.detach();
  }, [gizmoMode, gizmoSnap, selectedPartId, physicsRunning, explodeFactor, measureMode, parts]);

  // Dispose ALL GPU buffers cleanly (Mesh, LineSegments, Line, Box3Helper)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'w' || e.key === 'W') setGizmoMode('translate');
      else if (e.key === 'e' || e.key === 'E') setGizmoMode('rotate');
      else if (e.key === 'q' || e.key === 'Q' || e.key === 'Escape') setGizmoMode('none');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (gridRef.current) gridRef.current.visible = showGrid;
  }, [showGrid]);

  useEffect(() => {
    if (axesRef.current) axesRef.current.visible = showAxes;
  }, [showAxes]);

  // Reset physics bodies whenever parts or reset token changes (when stopped or reset)
  useEffect(() => {
    physicsRef.current.resetFromParts(parts);
    onPhysicsTelemetryRef.current?.(physicsRef.current.getTelemetry());
  }, [parts, physicsResetToken]);

  // Clear measurement markers when exiting caliper mode
  useEffect(() => {
    if (!measureMode && measureGroupRef.current) {
      measurePointsRef.current = [];
      setMeasuredDistanceMm(null);
      while (measureGroupRef.current.children.length > 0) {
        measureGroupRef.current.remove(measureGroupRef.current.children[0]);
      }
    }
  }, [measureMode]);

  // Rebuild parametric meshes cleanly when features/render mode/section/explode change
  useEffect(() => {
    const group = partsGroupRef.current;
    if (!group) return;

    // Detach gizmo before disposing meshes, then dispose ALL GPU buffers (Mesh + Line/Edges + Box3Helper)
    transformRef.current?.detach();
    group.traverse((obj) => {
      const maybeMeshOrLine = obj as THREE.Mesh | THREE.Line | THREE.LineSegments;
      if (maybeMeshOrLine.geometry) {
        maybeMeshOrLine.geometry.dispose();
      }
      if (maybeMeshOrLine.material) {
        if (Array.isArray(maybeMeshOrLine.material)) {
          maybeMeshOrLine.material.forEach((x) => x.dispose());
        } else {
          maybeMeshOrLine.material.dispose();
        }
      }
    });
    while (group.children.length > 0) group.remove(group.children[0]);
    partAnchorMapRef.current.clear();
    shaderMatsRef.current = [];

    const clipPlanes: THREE.Plane[] = [];
    if (sectionAxis === 'x') clipPlanes.push(new THREE.Plane(new THREE.Vector3(-1, 0, 0), sectionOffset));
    if (sectionAxis === 'y') clipPlanes.push(new THREE.Plane(new THREE.Vector3(0, -1, 0), sectionOffset));
    if (sectionAxis === 'z') clipPlanes.push(new THREE.Plane(new THREE.Vector3(0, 0, -1), sectionOffset));

    // Compute assembly centroid for exploded view vector
    const activeParts = parts.filter((p) => !p.suppressed && p.visible);
    const centroid = new THREE.Vector3();
    for (const p of activeParts) {
      centroid.x += p.position[0];
      centroid.y += p.position[1];
      centroid.z += p.position[2];
    }
    if (activeParts.length > 0) centroid.divideScalar(activeParts.length);

    let totalVertices = 0;
    let totalTriangles = 0;
    let drawCalls = 0;

    for (let pi = 0; pi < activeParts.length; pi += 1) {
      const p = activeParts[pi];
      const anchor = new THREE.Group();
      anchor.userData.cadPartId = p.id;

      const isSel = p.id === selectedPartId;
      const isCol = collidingPartIds.has(p.id);
      const geo = buildSingleCadGeometry(p);
      const mat = createCadPartMaterial(p, renderMode, isSel, isCol, clipPlanes);
      if (mat instanceof THREE.ShaderMaterial) {
        shaderMatsRef.current.push(mat);
      }

      const posAttr = geo.getAttribute('position');
      const vCount = posAttr ? posAttr.count : 0;
      const tCount = geo.index ? Math.floor(geo.index.count / 3) : Math.floor(vCount / 3);

      const count =
        p.patternMode === 'none' ? 1 : Math.max(1, Math.min(16, Math.round(p.patternCount)));
      for (let i = 0; i < count; i += 1) {
        const mesh = new THREE.Mesh(i === 0 ? geo : geo.clone(), mat);
        mesh.castShadow = renderMode !== 'xray';
        mesh.receiveShadow = true;
        mesh.userData.cadPartId = p.id;
        let ox = 0;
        let oz = 0;
        if (p.patternMode === 'circular' && count > 1) {
          const ang = (i / count) * Math.PI * 2;
          ox = Math.cos(ang) * p.patternRadius;
          oz = Math.sin(ang) * p.patternRadius;
        } else if (p.patternMode === 'linear' && count > 1) {
          ox = i * p.patternStep;
        }
        mesh.position.set(ox, 0, oz);
        anchor.add(mesh);

        // Crisp CAD edge outlines for SolidWorks / Fusion readability
        if (renderMode === 'pbr') {
          const edges = new THREE.EdgesGeometry(mesh.geometry, 28);
          const line = new THREE.LineSegments(
            edges,
            new THREE.LineBasicMaterial({
              color: isSel ? '#00f5d4' : isCol ? '#fb7185' : '#0f172a',
              transparent: true,
              opacity: isSel ? 0.9 : 0.42,
              clippingPlanes: clipPlanes,
            })
          );
          line.position.copy(mesh.position);
          anchor.add(line);
        }

        totalVertices += vCount;
        totalTriangles += tCount;
        drawCalls += 1;
      }

      // Apply exploded offset radiating cleanly from centroid
      const basePos = new THREE.Vector3(p.position[0], p.position[1], p.position[2]);
      if (explodeFactor > 0.005) {
        const dir = basePos.clone().sub(centroid);
        if (dir.lengthSq() < 1) {
          dir.set((pi % 2 === 0 ? 1 : -1) * 18, (pi + 1) * 20, 0);
        }
        basePos.addScaledVector(dir, explodeFactor * 1.15);
        basePos.y += explodeFactor * pi * 14;
      }

      anchor.position.copy(basePos);
      anchor.rotation.set(
        THREE.MathUtils.degToRad(p.rotationDeg[0]),
        THREE.MathUtils.degToRad(p.rotationDeg[1]),
        THREE.MathUtils.degToRad(p.rotationDeg[2])
      );

      // Selected part bounding box helper
      if (isSel) {
        const box = new THREE.Box3().setFromObject(anchor);
        const helper = new THREE.Box3Helper(box, new THREE.Color('#00f5d4'));
        group.add(helper);
      }

      group.add(anchor);
      partAnchorMapRef.current.set(p.id, anchor);
    }

    // Imported STL / OBJ meshes
    for (const imp of importedMeshes) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(imp.positions, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(
        g,
        new THREE.MeshPhysicalMaterial({
          color: imp.color,
          metalness: 0.55,
          roughness: 0.3,
          wireframe: renderMode === 'wireframe',
          transparent: renderMode === 'xray',
          opacity: renderMode === 'xray' ? 0.35 : 1,
          clippingPlanes: clipPlanes,
          side: THREE.DoubleSide,
        })
      );
      m.position.y = 24;
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
      totalVertices += imp.vertices;
      totalTriangles += imp.triangles;
      drawCalls += 1;
    }

    onStatsChange?.({ vertices: totalVertices, triangles: totalTriangles, drawCalls });
  }, [
    parts,
    importedMeshes,
    selectedPartId,
    collidingPartIds,
    renderMode,
    explodeFactor,
    sectionAxis,
    sectionOffset,
    onStatsChange,
  ]);

  const setCameraPreset = (preset: 'iso' | 'front' | 'top' | 'right') => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    ctrl.target.set(0, 18, 0);
    if (preset === 'iso') cam.position.set(145, 118, 165);
    else if (preset === 'front') cam.position.set(0, 26, 220);
    else if (preset === 'top') cam.position.set(0, 260, 0.1);
    else cam.position.set(220, 26, 0);
    ctrl.update();
  };

  if (webglError) {
    return (
      <div className="flex h-[500px] items-center justify-center rounded-2xl border border-rose-500/40 bg-[#060d12] p-6 text-center text-sm text-rose-200">
        {webglError}
      </div>
    );
  }

  return (
    <div className="relative h-[540px] w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-[#030508] shadow-inner xl:h-[600px]">
      <div ref={hostRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

      {/* Top-Left Camera & View Presets (SolidWorks / Fusion 360 style) */}
      <div className="pointer-events-auto absolute left-3 top-3 flex flex-wrap items-center gap-1 rounded-xl border border-white/12 bg-[#040812]/88 p-1 font-mono text-[10px] backdrop-blur-md">
        <Camera className="mx-1.5 h-3.5 w-3.5 text-[#00F0FF]" />
        {(
          [
            ['iso', 'ISO'],
            ['front', 'Face'],
            ['top', 'Dessus'],
            ['right', 'Droite'],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setCameraPreset(k)}
            className="rounded-lg px-2 py-1 text-slate-200 transition hover:bg-emerald-500/20 hover:text-white cursor-pointer"
          >
            {lbl}
          </button>
        ))}
        <span className="mx-0.5 h-4 w-px bg-white/12" />
        <button
          type="button"
          onClick={() => setShowGrid((v) => !v)}
          title="Grille CAO"
          className={`rounded-lg p-1 transition cursor-pointer ${
            showGrid ? 'bg-emerald-500/25 text-emerald-200' : 'text-slate-400 hover:text-white'
          }`}
        >
          <Grid3X3 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setShowAxes((v) => !v)}
          title="Repère (O, x, y, z)"
          className={`rounded-lg p-1 transition cursor-pointer ${
            showAxes ? 'bg-cyan-500/25 text-cyan-200' : 'text-slate-400 hover:text-white'
          }`}
        >
          <Crosshair className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setMeasureMode((v) => !v)}
          title="Cotation interactive 2 points (mm)"
          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 transition cursor-pointer ${
            measureMode
              ? 'bg-amber-500/30 font-bold text-amber-200 ring-1 ring-amber-300/60'
              : 'text-slate-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          <Ruler className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Coter</span>
        </button>

        {/* Interactive 3D TransformControls Gizmo buttons (W/E/Snap) */}
        <span className="mx-0.5 h-4 w-px bg-white/10" aria-hidden="true" />
        <button
          type="button"
          onClick={() => setGizmoMode((m) => (m === 'translate' ? 'none' : 'translate'))}
          title="Gizmo Déplacer 3D (touche W)"
          className={`rounded-lg p-1 transition cursor-pointer ${
            gizmoMode === 'translate'
              ? 'bg-[#00F0FF]/25 text-[#00F0FF] ring-1 ring-[#00F0FF]/50'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Move className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setGizmoMode((m) => (m === 'rotate' ? 'none' : 'rotate'))}
          title="Gizmo Pivoter 3D (touche E)"
          className={`rounded-lg p-1 transition cursor-pointer ${
            gizmoMode === 'rotate'
              ? 'bg-violet-500/25 text-violet-200 ring-1 ring-violet-400/50'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <RotateCw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setGizmoSnap((s) => !s)}
          title="Aimantation grille (5 mm / 15°)"
          className={`rounded-lg p-1 transition cursor-pointer ${
            gizmoSnap ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-500 hover:text-white'
          }`}
        >
          <Magnet className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Top-Right Physics Control Pill */}
      <div className="pointer-events-auto absolute right-3 top-3 flex items-center gap-1 rounded-xl border border-white/12 bg-[#040812]/88 p-1 font-mono text-[10px] backdrop-blur-md">
        <button
          type="button"
          onClick={onTogglePhysics}
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
            physicsRunning
              ? 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/50'
              : 'bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
          }`}
          title="Simuler gravité & contacts rigides 3D"
        >
          {physicsRunning ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          <span>{physicsRunning ? 'Physique ON' : 'Simuler 3D'}</span>
        </button>
        <button
          type="button"
          onClick={onResetPhysics}
          title="Réinitialiser les positions"
          className="rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" />
        </button>
      </div>

      {/* Caliper / Section HUD readouts */}
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-2 font-mono text-[10px]">
        <span className="rounded-lg border border-white/10 bg-black/65 px-2.5 py-1 text-slate-300 backdrop-blur-md">
          <strong className="text-rose-400">X</strong> ·{' '}
          <strong className="text-emerald-400">Y</strong> ·{' '}
          <strong className="text-sky-400">Z</strong> (mm) · Clic pièce = sélectionner
        </span>
        {sectionAxis !== 'none' && (
          <span className="inline-flex items-center gap-1 rounded-lg border border-amber-400/45 bg-amber-950/70 px-2.5 py-1 text-amber-200 backdrop-blur-md">
            <Scissors className="h-3 w-3" />
            Coupe {sectionAxis.toUpperCase()} = {sectionOffset} mm
          </span>
        )}
        {measureMode && (
          <span className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/55 bg-cyan-950/80 px-2.5 py-1 font-bold text-cyan-200 backdrop-blur-md">
            <Ruler className="h-3 w-3" />
            {measuredDistanceMm !== null
              ? `Distance mesurée : ${measuredDistanceMm} mm`
              : 'Cliquez sur 2 points 3D pour mesurer…'}
          </span>
        )}
      </div>

      {/* V15 · Navigation cube (Blender-style orientation gizmo) */}
      {showViewCube && (
        <div className="pointer-events-auto absolute right-3 bottom-16 hidden select-none flex-col items-center gap-1 font-mono text-[9px] sm:flex">
          {(['top', 'front', 'right', 'iso'] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setCameraPreset(preset)}
              className="rounded-md border border-white/12 bg-black/70 px-2 py-1 text-slate-300 backdrop-blur-md transition hover:border-[#00F0FF]/50 hover:text-white cursor-pointer"
            >
              {preset === 'top' ? 'Dessus' : preset === 'front' ? 'Face' : preset === 'right' ? 'Droite' : 'ISO'}
            </button>
          ))}
        </div>
      )}

      {/* GLSL Shader legends when SolidWorks inspection shaders are active */}
      {renderMode === 'glsl_zebra' && (
        <div className="pointer-events-none absolute bottom-3 right-3 rounded-xl border border-white/15 bg-black/80 px-3 py-2 font-mono text-[9.5px] text-slate-200 backdrop-blur-md">
          <div className="uppercase tracking-wider text-[#00F0FF]">
            Analyse Zébrures (Zebra G1/G2)
          </div>
          <div className="mt-0.5 text-[8.5px] text-slate-400">
            Continuité de tangence & courbure surfacique
          </div>
        </div>
      )}
      {renderMode === 'glsl_draft' && (
        <div className="pointer-events-none absolute bottom-3 right-3 rounded-xl border border-white/15 bg-black/80 px-3 py-2 font-mono text-[9.5px] text-slate-200 backdrop-blur-md">
          <div className="mb-1 uppercase tracking-wider text-emerald-300">
            Analyse Dépouille (+Y moulage)
          </div>
          <div className="flex items-center gap-2 text-[8.5px]">
            <span className="text-emerald-400">■ Positive</span>
            <span className="text-amber-300">■ Verticale 0°</span>
            <span className="text-rose-400">■ Contre-dépouille</span>
          </div>
        </div>
      )}
      {renderMode === 'glsl_curvature' && (
        <div className="pointer-events-none absolute bottom-3 right-3 rounded-xl border border-white/15 bg-black/75 px-3 py-2 font-mono text-[9.5px] text-slate-200 backdrop-blur-md">
          <div className="mb-1 uppercase tracking-wider text-amber-200">
            Shader GLSL · Proxy courbure / arêtes
          </div>
          <div
            className="h-2 w-40 rounded-full"
            style={{
              background:
                'linear-gradient(90deg, #0d40a6 0%, #00d9b8 35%, #f2c729 68%, #eb383d 100%)',
            }}
          />
          <div className="mt-0.5 flex justify-between text-[8.5px] text-slate-400">
            <span>Faible</span>
            <span>Visuel heuristique (≠ FEA)</span>
            <span>Élevé</span>
          </div>
        </div>
      )}
    </div>
  );
};
