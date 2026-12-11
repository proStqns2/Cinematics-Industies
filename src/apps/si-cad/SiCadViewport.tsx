import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { CAD_MATERIALS, type CadObject, type CadShading } from './model';

export type TransformMode = 'translate' | 'rotate' | 'scale';
type ViewKey = 'iso' | 'front' | 'right' | 'top';

interface Props {
  objects: CadObject[];
  geometries: Map<string, Float32Array>;
  selectedId: string | null;
  shading: CadShading;
  transformMode: TransformMode;
  onSelect: (id: string | null) => void;
  onTransformStart: () => void;
  onTransformChange: (id: string, transform: CadObject['transform']) => void;
  onTransformEnd: () => void;
  onCursorPosition: (position: [number, number, number]) => void;
  snapEnabled: boolean;
  snapStep: number;
  viewToken: { view: ViewKey; sequence: number };
  fitToken: number;
}

export const SiCadViewport: React.FC<Props> = ({
  objects, geometries, selectedId, shading, transformMode,
  onSelect, onTransformStart, onTransformChange, onTransformEnd, onCursorPosition, snapEnabled, snapStep, viewToken, fitToken,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const runtimeRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    orbit: OrbitControls;
    transform: TransformControls;
    meshes: Map<string, THREE.Mesh>;
    frame: number;
    raycaster: THREE.Raycaster;
  } | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#111820');
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 12000);
    camera.position.set(330, 260, 360);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.className = 'sicad-webgl-canvas';
    renderer.domElement.setAttribute('aria-label', 'Viewport 3D SI CAD');
    host.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight('#dbeafe', '#26323d', 2.1));
    const key = new THREE.DirectionalLight('#fff1d6', 3.2);
    key.position.set(260, 420, 340);
    key.castShadow = true;
    scene.add(key);
    const rim = new THREE.DirectionalLight('#60a5fa', 1.5);
    rim.position.set(-280, 160, -250);
    scene.add(rim);

    const grid = new THREE.GridHelper(1600, 80, '#3d5566', '#263642');
    grid.position.y = -0.04;
    const gridMaterials = Array.isArray(grid.material) ? grid.material : [grid.material];
    gridMaterials.forEach((material) => {
      const line = material as THREE.LineBasicMaterial;
      line.transparent = true;
      line.opacity = 0.44;
    });
    scene.add(grid);
    const axes = new THREE.AxesHelper(120);
    scene.add(axes);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.075;
    orbit.target.set(0, 0, 0);
    orbit.minDistance = 25;
    orbit.maxDistance = 6000;
    orbit.maxPolarAngle = Math.PI * 0.495;

    const transform = new TransformControls(camera, renderer.domElement);
    transform.setSize(0.85);
    scene.add(transform.getHelper());
    const meshes = new Map<string, THREE.Mesh>();
    const raycaster = new THREE.Raycaster();
    runtimeRef.current = { renderer, scene, camera, orbit, transform, meshes, frame: 0, raycaster };

    const resize = () => {
      if (!host.isConnected) return;
      const width = Math.max(1, host.clientWidth);
      const height = Math.max(1, host.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);
    resize();

    const animate = () => {
      runtimeRef.current!.frame = requestAnimationFrame(animate);
      orbit.update();
      renderer.render(scene, camera);
    };
    animate();

    let pointerDown: { x: number; y: number } | null = null;
    const onPointerDown = (event: PointerEvent) => { pointerDown = { x: event.clientX, y: event.clientY }; };
    const onPointerUp = (event: PointerEvent) => {
      if (!pointerDown || Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y) > 5 || transform.dragging) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.intersectObjects([...meshes.values()].filter((mesh) => mesh.visible), false)[0];
      onSelect(hit ? String(hit.object.userData.cadId) : null);
    };
    const cursorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const cursorPoint = new THREE.Vector3();
    const onPointerMove = (event: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const intersection = raycaster.ray.intersectPlane(cursorPlane, cursorPoint);
      if (intersection) onCursorPosition([intersection.x, intersection.y, intersection.z]);
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    const onDragging = (event: { value: unknown }) => { const dragging = event.value === true; orbit.enabled = !dragging; if (dragging) onTransformStart(); else onTransformEnd(); };
    const onObjectChange = () => {
      const object = transform.object as THREE.Mesh | undefined;
      if (!object) return;
      onTransformChange(String(object.userData.cadId), {
        position: [object.position.x, object.position.y, object.position.z],
        rotation: [THREE.MathUtils.radToDeg(object.rotation.x), THREE.MathUtils.radToDeg(object.rotation.y), THREE.MathUtils.radToDeg(object.rotation.z)],
        scale: [object.scale.x, object.scale.y, object.scale.z],
      });
    };
    transform.addEventListener('dragging-changed', onDragging);
    transform.addEventListener('objectChange', onObjectChange);

    return () => {
      cancelAnimationFrame(runtimeRef.current?.frame ?? 0);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      transform.removeEventListener('dragging-changed', onDragging);
      transform.removeEventListener('objectChange', onObjectChange);
      orbit.dispose();
      transform.dispose();
      for (const mesh of meshes.values()) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
      renderer.dispose();
      renderer.domElement.remove();
      runtimeRef.current = null;
    };
  }, [onSelect, onCursorPosition, onTransformChange, onTransformEnd, onTransformStart]);

  useEffect(() => {
    const runtime = runtimeRef.current;
    if (!runtime) return;
    const liveIds = new Set(objects.map((object) => object.id));
    for (const [id, mesh] of runtime.meshes) {
      if (liveIds.has(id)) continue;
      runtime.scene.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      runtime.meshes.delete(id);
    }
    for (const object of objects) {
      const materialSpec = CAD_MATERIALS.find((item) => item.id === object.materialId);
      let mesh = runtime.meshes.get(object.id);
      const positions = geometries.get(object.id);
      if (!mesh && positions && positions.length >= 9) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        const material = new THREE.MeshStandardMaterial({
          color: object.color,
          metalness: materialSpec?.metalness ?? 0.72,
          roughness: materialSpec?.roughness ?? 0.29,
          side: THREE.DoubleSide,
          transparent: shading === 'xray',
          opacity: shading === 'xray' ? 0.35 : 1,
          wireframe: shading === 'wireframe',
        });
        mesh = new THREE.Mesh(geometry, material);
        mesh.userData.cadId = object.id;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        runtime.meshes.set(object.id, mesh);
        runtime.scene.add(mesh);
      } else if (mesh && positions && mesh.userData.geometrySource !== positions) {
        mesh.geometry.dispose();
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        mesh.geometry = geometry;
        mesh.userData.geometrySource = positions;
      }
      if (!mesh) continue;
      mesh.userData.geometrySource = positions;
      mesh.visible = object.visible && !object.suppressed;
      mesh.position.set(...object.transform.position);
      mesh.rotation.set(...object.transform.rotation.map((value) => THREE.MathUtils.degToRad(value)) as [number, number, number]);
      mesh.scale.set(...object.transform.scale);
      const material = mesh.material as THREE.MeshStandardMaterial;
      material.color.set(object.color);
      material.metalness = materialSpec?.metalness ?? 0.72;
      material.roughness = materialSpec?.roughness ?? 0.29;
      material.wireframe = shading === 'wireframe';
      material.transparent = shading === 'xray';
      material.opacity = shading === 'xray' ? 0.34 : 1;
      material.needsUpdate = true;
    }
    const selected = selectedId ? runtime.meshes.get(selectedId) : undefined;
    if (selected?.visible) runtime.transform.attach(selected);
    else runtime.transform.detach();
    runtime.transform.setMode(transformMode);
    runtime.transform.setTranslationSnap(snapEnabled ? snapStep : null);
    runtime.transform.setRotationSnap(snapEnabled ? THREE.MathUtils.degToRad(15) : null);
    runtime.transform.setScaleSnap(snapEnabled ? 0.1 : null);
  }, [objects, geometries, selectedId, shading, transformMode, snapEnabled, snapStep]);

  const previousFitToken = useRef(fitToken);
  useEffect(() => {
    if (previousFitToken.current === fitToken) return;
    if ([...objects].some((object) => !geometries.has(object.id))) return;
    previousFitToken.current = fitToken;
    const runtime = runtimeRef.current;
    if (!runtime) return;
    const bounds = new THREE.Box3();
    for (const object of objects) {
      if (!object.visible || object.suppressed) continue;
      const mesh = runtime.meshes.get(object.id);
      if (mesh) { mesh.updateMatrixWorld(true); bounds.expandByObject(mesh); }
    }
    if (bounds.isEmpty()) return;
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const radius = Math.max(40, size.length() * 0.5);
    const camera = runtime.camera;
    const direction = new THREE.Vector3(1, 0.78, 1.12).normalize();
    const distance = Math.max(200, radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.28);
    runtime.orbit.target.copy(center);
    camera.position.copy(center).addScaledVector(direction, distance);
    camera.near = Math.max(0.1, distance / 5000);
    camera.far = Math.max(12000, distance * 8);
    camera.lookAt(center);
    camera.updateProjectionMatrix();
    runtime.orbit.update();
  }, [fitToken, objects, geometries]);

  useEffect(() => {
    const runtime = runtimeRef.current;
    if (!runtime) return;
    const camera = runtime.camera;
    const target = runtime.orbit.target;
    const distance = Math.max(240, camera.position.distanceTo(target));
    const positions: Record<ViewKey, [number, number, number]> = {
      iso: [1, 0.78, 1.12],
      front: [0, 0, 1],
      right: [1, 0, 0],
      top: [0, 1, 0.001],
    };
    const direction = new THREE.Vector3(...positions[viewToken.view]).normalize();
    camera.position.copy(target).addScaledVector(direction, distance);
    camera.up.set(0, viewToken.view === 'top' ? 0 : 1, 0);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    runtime.orbit.update();
  }, [viewToken]);

  return <div className="sicad-viewport" ref={hostRef} />;
};
