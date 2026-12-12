import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { SceneDocument, SceneObject, Transform3 } from '../model/SceneSchema.ts';

interface SceneViewport3DProps {
  sceneDocument: SceneDocument;
  selectedId: string | null;
  simulationTransforms?: Record<string, Transform3>;
  onSelect: (id: string | null) => void;
  onMetrics?: (metrics: { objects: number; triangles: number; drawCalls: number }) => void;
}

function makeGeometry(mesh: Extract<SceneObject['components'][number], { type: 'mesh' }>): THREE.BufferGeometry {
  const g = mesh.geometry;
  switch (g.kind) {
    case 'box': return new THREE.BoxGeometry(g.width, g.height, g.depth);
    case 'sphere': return new THREE.SphereGeometry(g.radius, g.widthSegments, g.heightSegments);
    case 'cylinder': return new THREE.CylinderGeometry(g.radiusTop, g.radiusBottom, g.height, g.radialSegments);
    case 'plane': return new THREE.PlaneGeometry(g.width, g.height);
    case 'torus': return new THREE.TorusGeometry(g.radius, g.tube, 16, 48);
  }
}

export const SceneViewport3D: React.FC<SceneViewport3DProps> = ({ sceneDocument, selectedId, simulationTransforms = {}, onSelect, onMetrics }) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const [webglAvailable, setWebglAvailable] = useState(true);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const objectRootsRef = useRef(new Map<string, THREE.Object3D>());
  const simulationRef = useRef(simulationTransforms);
  simulationRef.current = simulationTransforms;
  const onSelectRef = useRef(onSelect);
  const onMetricsRef = useRef(onMetrics);
  const selectionRef = useRef<THREE.BoxHelper | null>(null);
  const mechanismOverlayRef = useRef<THREE.Group | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const axesRef = useRef<THREE.AxesHelper | null>(null);
  onSelectRef.current = onSelect;
  onMetricsRef.current = onMetrics;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' }); }
    catch { host.dataset.webgl = 'unavailable'; setWebglAvailable(false); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    rendererRef.current = renderer;
    host.dataset.webgl = 'ready';
    setWebglAvailable(true);
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#071019');
    scene.fog = new THREE.Fog('#071019', 45, 180);
    sceneRef.current = scene;
    const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 1000);
    camera.position.set(7, 6, 9);
    cameraRef.current = camera;
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 0.5, 0);
    controlsRef.current = controls;

    scene.add(new THREE.HemisphereLight('#d7f1ff', '#182331', 1.55));
    const key = new THREE.DirectionalLight('#ffffff', 2.4);
    key.position.set(6, 10, 7);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    scene.add(key);
    const fill = new THREE.DirectionalLight('#20d6bd', 0.65);
    fill.position.set(-7, 3, -6);
    scene.add(fill);
    const grid = new THREE.GridHelper(30, 30, '#1a776e', '#20323b');
    scene.add(grid);
    gridRef.current = grid;
    const axes = new THREE.AxesHelper(2);
    scene.add(axes);
    axesRef.current = axes;

    let pointerStart: [number, number] | null = null;
    const down = (event: PointerEvent) => { pointerStart = [event.clientX, event.clientY]; };
    const up = (event: PointerEvent) => {
      if (!pointerStart || Math.hypot(event.clientX - pointerStart[0], event.clientY - pointerStart[1]) > 4) { pointerStart = null; return; }
      pointerStart = null;
      const rect = renderer.domElement.getBoundingClientRect();
      const mouse = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(mouse, camera);
      const meshes: THREE.Object3D[] = [];
      for (const root of objectRootsRef.current.values()) root.traverse((node) => { if ((node as THREE.Mesh).isMesh && node.visible) meshes.push(node); });
      const hit = raycaster.intersectObjects(meshes, false)[0];
      if (!hit) { onSelectRef.current(null); return; }
      let node: THREE.Object3D | null = hit.object;
      while (node && !node.userData.sceneObjectId) node = node.parent;
      onSelectRef.current(node?.userData.sceneObjectId ?? null);
    };
    renderer.domElement.addEventListener('pointerdown', down);
    renderer.domElement.addEventListener('pointerup', up);

    const resize = new ResizeObserver(() => {
      const width = Math.max(1, host.clientWidth);
      const height = Math.max(1, host.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    });
    resize.observe(host);
    let raf = 0;
    let lastMetricsAt = 0;
    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      if (document.hidden) return;
      controls.update();
      renderer.render(scene, camera);
      if (now - lastMetricsAt > 500) {
        lastMetricsAt = now;
        const info = renderer.info;
        onMetricsRef.current?.({ objects: objectRootsRef.current.size, triangles: info.render.triangles, drawCalls: info.render.calls });
      }
    };
    raf = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(raf);
      resize.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', down);
      renderer.domElement.removeEventListener('pointerup', up);
      disposeObject(scene);
      renderer.dispose();
      renderer.domElement.remove();
      sceneRef.current = null;
      cameraRef.current = null;
      rendererRef.current = null;
      controlsRef.current = null;
      objectRootsRef.current.clear();
      selectionRef.current = null;
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    selectionRef.current?.parent?.remove(selectionRef.current);
    selectionRef.current?.geometry.dispose();
    (selectionRef.current?.material as THREE.Material | undefined)?.dispose();
    selectionRef.current = null;
    for (const root of objectRootsRef.current.values()) {
      root.parent?.remove(root);
      disposeObject(root);
    }
    objectRootsRef.current.clear();
    const pending = new Map(sceneDocument.objects.map((object) => [object.id, object]));
    // Parent links are valid in the canonical model. This loop also handles child-before-parent serialization.
    while (pending.size) {
      let progress = false;
      for (const [id, object] of pending) {
        const parent = object.parentId ? objectRootsRef.current.get(object.parentId) : scene;
        if (!parent) continue;
        const root = new THREE.Group();
        root.name = object.name;
        root.userData.sceneObjectId = id;
        root.visible = object.visible && object.enabled;
        root.position.fromArray(object.transform.position);
        root.rotation.set(...object.transform.rotation.map(THREE.MathUtils.degToRad) as [number, number, number]);
        root.scale.fromArray(object.transform.scale);
        for (const component of object.components) {
          if (component.type !== 'mesh') continue;
          const geometry = makeGeometry(component);
          const material = new THREE.MeshStandardMaterial({ color: component.material.color, roughness: component.material.roughness, metalness: component.material.metalness, wireframe: component.material.wireframe });
          const mesh = new THREE.Mesh(geometry, material);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.userData.sceneObjectId = id;
          root.add(mesh);
        }
        parent.add(root);
        objectRootsRef.current.set(id, root);
        pending.delete(id);
        progress = true;
      }
      if (!progress) break;
    }
    for (const [id, transform] of Object.entries(simulationRef.current)) {
      const root = objectRootsRef.current.get(id);
      if (!root) continue;
      root.position.fromArray(transform.position);
      root.rotation.set(...transform.rotation.map(THREE.MathUtils.degToRad) as [number, number, number]);
      root.scale.fromArray(transform.scale);
    }
    const info = rendererRef.current?.info;
    onMetricsRef.current?.({ objects: objectRootsRef.current.size, triangles: info?.render.triangles ?? 0, drawCalls: info?.render.calls ?? 0 });
  }, [sceneDocument]);

  useEffect(() => {
    const scene = sceneRef.current;
    mechanismOverlayRef.current?.parent?.remove(mechanismOverlayRef.current);
    if (mechanismOverlayRef.current) disposeObject(mechanismOverlayRef.current);
    mechanismOverlayRef.current = null;
    if (!scene || sceneDocument.mechanism.joints.length === 0) return;
    scene.updateMatrixWorld(true);
    const overlay = new THREE.Group();
    overlay.name = 'si-systems-kinematic-joints';
    for (const joint of sceneDocument.mechanism.joints) {
      const bodyA = objectRootsRef.current.get(joint.bodyA);
      const bodyB = objectRootsRef.current.get(joint.bodyB);
      if (!bodyA || !bodyB) continue;
      bodyA.updateWorldMatrix(true, false);
      bodyB.updateWorldMatrix(true, false);
      const a = bodyA.localToWorld(new THREE.Vector3(...joint.anchorA));
      const b = bodyB.localToWorld(new THREE.Vector3(...joint.anchorB));
      const connectorGeometry = new THREE.BufferGeometry().setFromPoints([a, b]);
      overlay.add(new THREE.Line(connectorGeometry, new THREE.LineBasicMaterial({ color: joint.color, depthTest: false })));
      const center = a.clone().add(b).multiplyScalar(0.5);
      const marker = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), new THREE.MeshBasicMaterial({ color: joint.color, depthTest: false }));
      marker.position.copy(center);
      marker.renderOrder = 20;
      overlay.add(marker);
      const axis = new THREE.Vector3(...joint.axis).transformDirection(bodyA.matrixWorld).multiplyScalar(0.22);
      overlay.add(new THREE.ArrowHelper(axis.clone().normalize(), center, axis.length(), joint.color, 0.06, 0.04));
    }
    scene.add(overlay);
    mechanismOverlayRef.current = overlay;
    return () => {
      overlay.parent?.remove(overlay);
      disposeObject(overlay);
      if (mechanismOverlayRef.current === overlay) mechanismOverlayRef.current = null;
    };
  }, [sceneDocument.mechanism, sceneDocument.objects]);

  useEffect(() => {
    const scene = sceneRef.current;
    selectionRef.current?.parent?.remove(selectionRef.current);
    selectionRef.current?.geometry.dispose();
    (selectionRef.current?.material as THREE.Material | undefined)?.dispose();
    selectionRef.current = null;
    const selected = selectedId ? objectRootsRef.current.get(selectedId) : null;
    if (scene && selected) {
      const helper = new THREE.BoxHelper(selected, '#00e5c2');
      helper.name = 'si-systems-selection-helper';
      scene.add(helper);
      selectionRef.current = helper;
    }
  }, [selectedId, sceneDocument]);

  useEffect(() => {
    for (const [id, transform] of Object.entries(simulationTransforms)) {
      const root = objectRootsRef.current.get(id);
      if (!root) continue;
      root.position.fromArray(transform.position);
      root.rotation.set(...transform.rotation.map(THREE.MathUtils.degToRad) as [number, number, number]);
      root.scale.fromArray(transform.scale);
    }
    selectionRef.current?.update();
  }, [simulationTransforms]);

  return (
    <div ref={hostRef} className="relative h-full min-h-[300px] overflow-hidden rounded-b-xl bg-[#071019]" aria-label="Three.js Scene viewport">
      <div className="pointer-events-none absolute left-3 top-3 z-10 rounded-lg border border-white/10 bg-[#071019]/80 px-2 py-1 font-mono text-[9px] text-slate-400">SCENE · {sceneDocument.unit.toUpperCase()} · PBR</div>
      <div className="pointer-events-none absolute bottom-3 right-3 z-10 font-mono text-[9px] text-slate-500">Drag: orbit · Wheel: zoom · Click: select</div>
      {!webglAvailable && <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#071019] px-8 text-center text-sm text-amber-200">WebGL is unavailable in this browser. Scene editing remains available, but 3D rendering cannot start.</div>}
    </div>
  );
};

function disposeObject(root: THREE.Object3D): void {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      if (Array.isArray(mesh.material)) mesh.material.forEach((material) => material.dispose());
      else mesh.material.dispose();
    }
  });
}
