import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { get as idbGet, set as idbSet } from 'idb-keyval';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import {
  Activity, AlertTriangle, Box, Boxes, Check, ChevronDown, CircleHelp, Clipboard, Command, Component,
  Download, Eye, EyeOff, FileDown, FilePlus2, FolderOpen, Gauge, Layers3, LoaderCircle, Minus, MousePointer2,
  Plus, Redo2, Rotate3D, Ruler, Save, ScanLine, Search, Settings2, ShieldCheck, Sparkles, Square, Trash2,
  Undo2, Upload, X,
} from 'lucide-react';
import { computeCadMetrics, createAsciiStl } from './analysis';
import { createDxfTopProjection, createSvgTopProjection } from './drawingExport';
import { evaluateBooleanGeometry, generateObjectGeometry, terminateGeometryWorker } from './geometryClient';
import {
  CAD_MATERIALS, CadCopilotResponseSchema, CadSceneSchema, createBlankCadScene, createCadObject, makeOperator,
  type CadModifier, type CadObject, type CadPrimitiveKind, type CadScene, type CadShading, type CadViewTab,
} from './model';
import { SiCadViewport, type TransformMode } from './SiCadViewport';
import './si-cad.css';

const STORAGE_KEY = 'si-cad-studio-scene-v1';
type BooleanKind = 'union' | 'subtract' | 'intersect';
type AiMode = 'construct' | 'audit';
type CopilotResponse = ReturnType<typeof CadCopilotResponseSchema.parse>;
type OperationProposal = CopilotResponse['data']['proposedOperations'][number];

function loadInitialScene(storageKey: string): CadScene {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) return CadSceneSchema.parse(JSON.parse(raw));
  } catch {
    // A corrupt/old scene is not silently interpreted as valid geometry.
  }
  return createBlankCadScene();
}

function hasValidLocalScene(storageKey: string): boolean {
  try { return CadSceneSchema.safeParse(JSON.parse(localStorage.getItem(storageKey) ?? 'null')).success; }
  catch { return false; }
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function meshWorldPositions(object: CadObject, positions: Float32Array): Float32Array {
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(...object.transform.position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...object.transform.rotation.map((value) => THREE.MathUtils.degToRad(value)) as [number, number, number])),
    new THREE.Vector3(...object.transform.scale),
  );
  const out = positions.slice();
  const vertex = new THREE.Vector3();
  for (let i = 0; i < out.length; i += 3) {
    vertex.fromArray(out, i).applyMatrix4(matrix).toArray(out, i);
  }
  return out;
}

function format(value: number, precision = 2): string {
  return Number.isFinite(value) ? value.toLocaleString('en-US', { maximumFractionDigits: precision }) : '—';
}

function formatBytes(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

async function importMeshFile(file: File): Promise<Float32Array> {
  if (file.size > 100 * 1024 * 1024) throw new Error('Limite d’import : 100 MB par fichier pour protéger le navigateur.');
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (extension === 'stl' || extension === 'ply') {
    const buffer = await file.arrayBuffer();
    const geometry = extension === 'stl' ? new STLLoader().parse(buffer) : new PLYLoader().parse(buffer);
    const soup = geometry.index ? geometry.toNonIndexed() : geometry;
    const attr = soup.getAttribute('position');
    const out = new Float32Array(attr.count * 3);
    for (let i = 0; i < attr.count; i += 1) {
      out[i * 3] = attr.getX(i); out[i * 3 + 1] = attr.getY(i); out[i * 3 + 2] = attr.getZ(i);
    }
    if (soup !== geometry) soup.dispose();
    geometry.dispose();
    return out;
  }
  if (extension === 'obj') {
    const text = await file.text();
    const vertices: number[] = [];
    const faces: number[][] = [];
    for (const line of text.split(/\r?\n/)) {
      const tokens = line.trim().split(/\s+/);
      if (tokens[0] === 'v' && tokens.length >= 4) vertices.push(Number(tokens[1]), Number(tokens[2]), Number(tokens[3]));
      if (tokens[0] === 'f' && tokens.length >= 4) {
        const face = tokens.slice(1).map((token) => Number(token.split('/')[0])).filter(Number.isFinite);
        for (let index = 1; index < face.length - 1; index += 1) faces.push([face[0], face[index], face[index + 1]]);
      }
    }
    if (!vertices.length || !faces.length) throw new Error('Le fichier OBJ ne contient pas de faces triangulables.');
    return new Float32Array(faces.flatMap((face) => face.flatMap((index) => {
      const vertexIndex = index > 0 ? index - 1 : vertices.length / 3 + index;
      if (vertexIndex < 0 || vertexIndex * 3 + 2 >= vertices.length) throw new Error('Index de face OBJ hors limites.');
      return vertices.slice(vertexIndex * 3, vertexIndex * 3 + 3);
    })));
  }
  if (extension === 'glb' || extension === 'gltf') {
    const data = extension === 'glb' ? await file.arrayBuffer() : await file.text();
    const gltf = await new GLTFLoader().parseAsync(data, '');
    gltf.scene.updateMatrixWorld(true);
    const triangles: number[] = [];
    gltf.scene.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      const source = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone();
      source.applyMatrix4(node.matrixWorld);
      const attr = source.getAttribute('position');
      for (let i = 0; i < attr.count; i += 1) triangles.push(attr.getX(i), attr.getY(i), attr.getZ(i));
      source.dispose();
    });
    if (!triangles.length) throw new Error('Le fichier glTF/GLB ne contient aucun mesh triangulé.');
    return new Float32Array(triangles);
  }
  throw new Error('Formats gérés : .STL, .OBJ, .PLY, .GLTF, .GLB et .sicad.json.');
}

function exportObj(objects: CadObject[], geometries: Map<string, Float32Array>): string {
  const lines = ['# SI CAD · triangulated mesh export'];
  let offset = 1;
  for (const object of objects) {
    const positions = geometries.get(object.id);
    if (!positions || !object.visible || object.suppressed) continue;
    const world = meshWorldPositions(object, positions);
    lines.push(`o ${object.name.replace(/\s+/g, '_')}`);
    for (let i = 0; i < world.length; i += 3) lines.push(`v ${world[i]} ${world[i + 1]} ${world[i + 2]}`);
    for (let i = 0; i < world.length / 3; i += 3) lines.push(`f ${offset + i} ${offset + i + 1} ${offset + i + 2}`);
    offset += world.length / 3;
  }
  return lines.join('\n');
}

export const SICadApp: React.FC<{ userId?: string | null }> = ({ userId = null }) => {
  const storageKey = `${STORAGE_KEY}:${userId ?? 'local'}`;
  const [scene, setScene] = useState<CadScene>(() => loadInitialScene(storageKey));
  const [persistenceReady, setPersistenceReady] = useState(false);
  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  const objectsRef = useRef(scene.objects);
  objectsRef.current = scene.objects;
  const initialSceneRef = useRef(scene);
  const localSnapshotValidRef = useRef(hasValidLocalScene(storageKey));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [geometries, setGeometries] = useState<Map<string, Float32Array>>(new Map());
  const [geometryBusy, setGeometryBusy] = useState(false);
  const [tab, setTab] = useState<CadViewTab>('viewport');
  const [shading, setShading] = useState<CadShading>('solid');
  const [transformMode, setTransformMode] = useState<TransformMode>('translate');
  const [snap, setSnap] = useState(false);
  const [snapStep, setSnapStep] = useState(1);
  const [cursorPosition, setCursorPosition] = useState<[number, number, number]>([0, 0, 0]);
  const [viewToken, setViewToken] = useState<{ view: 'iso' | 'front' | 'right' | 'top'; sequence: number }>({ view: 'iso', sequence: 0 });
  const [past, setPast] = useState<CadScene[]>([]);
  const [future, setFuture] = useState<CadScene[]>([]);
  const [status, setStatus] = useState('Prêt · aucune géométrie dans la scène');
  const [aiOpen, setAiOpen] = useState(false);
  const [aiMode, setAiMode] = useState<AiMode>('construct');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiResponse, setAiResponse] = useState<CopilotResponse | null>(null);
  const [booleanTarget, setBooleanTarget] = useState('');
  const [projectName, setProjectName] = useState(scene.name);
  const [lastOperation, setLastOperation] = useState('');
  const importRef = useRef<HTMLInputElement>(null);
  const transformSnapshotRef = useRef<CadScene | null>(null);
  const geometrySignatureRef = useRef('');
  const geometrySequenceRef = useRef(0);
  const selected = scene.objects.find((object) => object.id === selectedId) ?? null;
  const metrics = useMemo(() => computeCadMetrics(scene.objects, geometries), [scene.objects, geometries]);
  const geometrySignature = useMemo(() => JSON.stringify(scene.objects.map(({ id, kind, parameters, modifiers, meshPositions }) => ({ id, kind, parameters, modifiers, meshPositions }))), [scene.objects]);

  const saveHistory = useCallback((snapshot: CadScene) => {
    setPast((items) => [...items.slice(-39), snapshot]);
    setFuture([]);
  }, []);

  const recordOperation = useCallback((current: CadScene, label: string, objectId?: string, detail?: string) => ({
    ...current,
    operators: [...current.operators.slice(-199), makeOperator(label, objectId, detail)],
    updatedAt: new Date().toISOString(),
  }), []);

  const commitScene = useCallback((label: string, update: (current: CadScene) => CadScene, objectId?: string, detail?: string) => {
    setScene((current) => {
      saveHistory(current);
      const next = recordOperation(update(current), label, objectId, detail);
      setLastOperation(label);
      setStatus(detail ? `${label} · ${detail}` : label);
      return next;
    });
  }, [recordOperation, saveHistory]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!localSnapshotValidRef.current) {
        try {
          const stored = await idbGet<unknown>(storageKey);
          const parsed = CadSceneSchema.safeParse(stored);
          if (!cancelled && parsed.success && sceneRef.current === initialSceneRef.current) {
            setScene(parsed.data);
            setSelectedId(parsed.data.objects[0]?.id ?? null);
          }
        } catch { /* IDB may be blocked; the validated localStorage fallback remains usable. */ }
      }
      if (!cancelled) setPersistenceReady(true);
    })();
    return () => { cancelled = true; };
  }, [storageKey]);

  useEffect(() => {
    setProjectName(scene.name);
    if (!persistenceReady) return;
    const timer = window.setTimeout(() => {
      const serialized = JSON.stringify(scene);
      try { localStorage.setItem(storageKey, serialized); } catch { /* Large triangle soups are retained in IndexedDB. */ }
      void idbSet(storageKey, scene).catch(() => setStatus('IndexedDB indisponible · utilisez Export .sicad.json'));
    }, 450);
    return () => window.clearTimeout(timer);
  }, [scene, storageKey, persistenceReady]);

  useEffect(() => {
    if (geometrySignatureRef.current === geometrySignature) return;
    geometrySignatureRef.current = geometrySignature;
    const sequence = ++geometrySequenceRef.current;
    const objects = objectsRef.current;
    setGeometryBusy(objects.length > 0);
    if (!objects.length) { setGeometries(new Map()); setGeometryBusy(false); return; }
    let cancelled = false;
    Promise.all(objects.map(async (object) => {
      if (object.kind === 'mesh' && object.meshPositions) return [object.id, new Float32Array(object.meshPositions)] as const;
      try { return [object.id, await generateObjectGeometry(object)] as const; }
      catch (error) { setStatus(error instanceof Error ? error.message : 'Échec du calcul géométrique.'); return [object.id, new Float32Array()] as const; }
    })).then((results) => {
      if (cancelled || sequence !== geometrySequenceRef.current) return;
      setGeometries(new Map(results));
      setGeometryBusy(false);
    });
    return () => { cancelled = true; };
  }, [geometrySignature]);

  useEffect(() => () => terminateGeometryWorker(), []);

  const undo = useCallback(() => {
    setPast((items) => {
      if (!items.length) return items;
      const previous = items[items.length - 1];
      setFuture((next) => [scene, ...next].slice(0, 40));
      setScene({ ...previous, updatedAt: new Date().toISOString() });
      setSelectedId(previous.objects[0]?.id ?? null);
      setStatus('Annulation opérateur · scène restaurée');
      return items.slice(0, -1);
    });
  }, [scene]);

  const redo = useCallback(() => {
    setFuture((items) => {
      if (!items.length) return items;
      const next = items[0];
      setPast((history) => [...history, scene].slice(-40));
      setScene({ ...next, updatedAt: new Date().toISOString() });
      setSelectedId(next.objects[0]?.id ?? null);
      setStatus('Rétablissement opérateur · scène restaurée');
      return items.slice(1);
    });
  }, [scene]);

  const addPrimitive = useCallback((kind: Exclude<CadPrimitiveKind, 'mesh'>) => {
    const object = createCadObject(kind);
    object.name = `${kind === 'box' ? 'Block' : kind === 'cylinder' ? 'Shaft' : 'Sphere'} ${scene.objects.length + 1}`;
    object.transform.position = [scene.objects.length * 8, 0, 0];
    commitScene(`Create ${kind}`, (current) => ({ ...current, objects: [...current.objects, object] }), object.id, 'Parametric primitive · geometry worker');
    setSelectedId(object.id);
  }, [commitScene, scene.objects.length]);

  const deleteSelected = useCallback(() => {
    if (!selected) return;
    const id = selected.id;
    commitScene('Delete object', (current) => ({ ...current, objects: current.objects.filter((object) => object.id !== id) }), id);
    setSelectedId(null);
  }, [commitScene, selected]);

  const duplicateSelected = useCallback(() => {
    if (!selected) return;
    const duplicate: CadObject = { ...structuredClone(selected), id: `cad-${crypto.randomUUID()}`, name: `${selected.name} copy`, transform: { ...selected.transform, position: [selected.transform.position[0] + 12, selected.transform.position[1], selected.transform.position[2]] } };
    commitScene('Duplicate object', (current) => ({ ...current, objects: [...current.objects, duplicate] }), duplicate.id);
    setSelectedId(duplicate.id);
  }, [commitScene, selected]);

  const updateSelected = useCallback((update: (object: CadObject) => CadObject, label: string, detail?: string) => {
    if (!selected) return;
    const id = selected.id;
    commitScene(label, (current) => ({ ...current, objects: current.objects.map((object) => object.id === id ? update(object) : object) }), id, detail);
  }, [commitScene, selected]);

  const handleTransformStart = useCallback(() => {
    transformSnapshotRef.current = scene;
    saveHistory(scene);
  }, [saveHistory, scene]);

  const handleTransformChange = useCallback((id: string, transform: CadObject['transform']) => {
    setScene((current) => ({ ...current, objects: current.objects.map((object) => object.id === id ? { ...object, transform } : object), updatedAt: new Date().toISOString() }));
  }, []);

  const handleCursorPosition = useCallback((position: [number, number, number]) => {
    setCursorPosition((current) => {
      const rounded = position.map((value) => Math.round(value * 10) / 10) as [number, number, number];
      return rounded.some((value, axis) => value !== current[axis]) ? rounded : current;
    });
  }, []);

  const handleTransformEnd = useCallback(() => {
    if (!transformSnapshotRef.current) return;
    transformSnapshotRef.current = null;
    setScene((current) => recordOperation(current, `Transform ${transformMode}`, selectedId ?? undefined));
    setLastOperation(`Transform ${transformMode}`);
    setStatus(`Transform ${transformMode} · ${snap ? `snap ${snapStep} mm` : 'snap off'}`);
  }, [recordOperation, selectedId, snap, snapStep, transformMode]);

  const setVisibility = (object: CadObject, visible: boolean) => {
    commitScene(visible ? 'Show object' : 'Hide object', (current) => ({ ...current, objects: current.objects.map((item) => item.id === object.id ? { ...item, visible } : item) }), object.id);
  };

  const addModifier = (kind: CadModifier['kind']) => {
    if (!selected || (kind === 'bevel' && selected.kind !== 'box') || selected.modifiers.some((modifier) => modifier.kind === kind)) return;
    const modifier: CadModifier = kind === 'mirror'
      ? { id: `mod-${crypto.randomUUID()}`, kind, enabled: true, axis: 'x' }
      : kind === 'array'
        ? { id: `mod-${crypto.randomUUID()}`, kind, enabled: true, axis: 'x', count: 3, offset: 8 }
        : { id: `mod-${crypto.randomUUID()}`, kind, enabled: true, width: 1.5, segments: 3 };
    updateSelected((object) => ({ ...object, modifiers: [...object.modifiers, modifier] }), `Add ${kind} modifier`, 'evaluated non-destructively in geometry worker');
  };

  const updateModifier = (modifierId: string, patch: Partial<CadModifier>) => {
    updateSelected((object) => ({ ...object, modifiers: object.modifiers.map((modifier) => modifier.id === modifierId ? { ...modifier, ...patch } : modifier) }), 'Adjust modifier');
  };

  const removeModifier = (modifierId: string) => {
    updateSelected((object) => ({ ...object, modifiers: object.modifiers.filter((modifier) => modifier.id !== modifierId) }), 'Remove modifier');
  };

  const runBoolean = async (operation: BooleanKind) => {
    const operand = scene.objects.find((object) => object.id === booleanTarget && object.id !== selectedId);
    if (!selected || !operand) { setStatus('Choisissez un objet outil distinct dans le sélecteur Boolean.'); return; }
    const positionsA = geometries.get(selected.id);
    const positionsB = geometries.get(operand.id);
    if (!positionsA || !positionsB) { setStatus('Les maillages ne sont pas encore évalués.'); return; }
    setGeometryBusy(true);
    try {
      const result = await evaluateBooleanGeometry(meshWorldPositions(selected, positionsA), meshWorldPositions(operand, positionsB), operation);
      if (result.length < 9) throw new Error('Le résultat booléen est vide.');
      const baked: CadObject = {
        ...selected,
        kind: 'mesh',
        name: `${selected.name} ${operation} ${operand.name}`,
        transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
        modifiers: [],
        meshPositions: Array.from(result),
      };
      commitScene(`Boolean ${operation}`, (current) => ({ ...current, objects: current.objects.map((object) => object.id === selected.id ? baked : object).filter((object) => object.id !== operand.id) }), selected.id, `${result.length / 9} triangles · computed in geometry worker`);
      setStatus(`Boolean ${operation} · résultat maillé réel, opération réversible`);
    } catch (error) {
      setStatus(error instanceof Error ? `Boolean failed · ${error.message}` : 'Boolean failed.');
    } finally { setGeometryBusy(false); }
  };

  const saveNative = () => {
    const checked = CadSceneSchema.safeParse(scene);
    if (!checked.success) { setStatus('Validation native .sicad.json échouée.'); return; }
    downloadBlob(new Blob([JSON.stringify(checked.data, null, 2)], { type: 'application/json' }), `${scene.name.replace(/[^a-z0-9-_ ]/gi, '').replace(/\s+/g, '-')}.sicad.json`);
    setStatus('Export natif .sicad.json validé par Zod.');
  };

  const exportStl = () => {
    downloadBlob(new Blob([createAsciiStl(scene.objects, geometries, scene.name)], { type: 'model/stl' }), `${scene.name.replace(/\s+/g, '-')}.stl`);
    setStatus('STL ASCII exporté depuis les triangles présents dans la scène.');
  };

  const exportObjFile = () => {
    downloadBlob(new Blob([exportObj(scene.objects, geometries)], { type: 'text/plain' }), `${scene.name.replace(/\s+/g, '-')}.obj`);
    setStatus('OBJ exporté · maillage triangulé actuel.');
  };

  const exportSvgDrawing = () => {
    try {
      downloadBlob(new Blob([createSvgTopProjection(scene.objects, geometries, scene.name)], { type: 'image/svg+xml' }), `${scene.name.replace(/\s+/g, '-')}-top.svg`);
      setStatus('Projection XY SVG exportée · traits issus des triangles du mesh actuel.');
    } catch (error) { setStatus(error instanceof Error ? error.message : 'SVG projection failed.'); }
  };

  const exportDxfDrawing = () => {
    try {
      downloadBlob(new Blob([createDxfTopProjection(scene.objects, geometries)], { type: 'application/dxf' }), `${scene.name.replace(/\s+/g, '-')}-top.dxf`);
      setStatus('Projection DXF R12 exportée · edges du maillage projetés sur XY.');
    } catch (error) { setStatus(error instanceof Error ? error.message : 'DXF projection failed.'); }
  };

  const exportGlb = () => {
    const group = new THREE.Group();
    for (const object of scene.objects) {
      const positions = geometries.get(object.id);
      if (!positions || !object.visible || object.suppressed) continue;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: object.color, metalness: 0.65, roughness: 0.3 }));
      mesh.name = object.name;
      mesh.position.set(...object.transform.position);
      mesh.rotation.set(...object.transform.rotation.map((value) => THREE.MathUtils.degToRad(value)) as [number, number, number]);
      mesh.scale.set(...object.transform.scale);
      group.add(mesh);
    }
    new GLTFExporter().parse(group, (result) => {
      const blob = result instanceof ArrayBuffer ? new Blob([result], { type: 'model/gltf-binary' }) : new Blob([JSON.stringify(result)], { type: 'model/gltf+json' });
      downloadBlob(blob, `${scene.name.replace(/\s+/g, '-')}.glb`);
      setStatus('GLB généré depuis les maillages évalués.');
    }, (error) => setStatus(`GLB export failed · ${error.message}`), { binary: true });
  };

  const importFile = async (file: File) => {
    try {
      if (file.name.toLowerCase().endsWith('.sicad.json')) {
        const parsed = CadSceneSchema.parse(JSON.parse(await file.text()));
        saveHistory(scene);
        setScene(recordOperation({ ...parsed, name: parsed.name || file.name }, 'Open native scene'));
        setSelectedId(parsed.objects[0]?.id ?? null);
        setStatus(`Projet natif importé · ${parsed.objects.length} objets.`);
        return;
      }
      const meshPositions = await importMeshFile(file);
      const object = createCadObject('mesh', file.name.replace(/\.[^.]+$/, ''));
      object.kind = 'mesh';
      object.meshPositions = Array.from(meshPositions);
      object.parameters.width = 1; object.parameters.height = 1; object.parameters.depth = 1;
      commitScene(`Import ${file.name.split('.').pop()?.toUpperCase()}`, (current) => ({ ...current, objects: [...current.objects, object] }), object.id, `${meshPositions.length / 9} triangles`);
      setSelectedId(object.id);
    } catch (error) { setStatus(error instanceof Error ? error.message : 'Import file failed.'); }
    finally { if (importRef.current) importRef.current.value = ''; }
  };

  const constructWithCopilot = async () => {
    if (aiPrompt.trim().length < 2) return;
    if (aiMode === 'audit' && scene.objects.length === 0) { setStatus('Audit impossible · la scène ne contient aucun maillage.'); return; }
    setAiBusy(true); setAiResponse(null);
    try {
      const auditObjects = selected ? [selected] : scene.objects;
      const auditGeometries = new Map(auditObjects.flatMap((object) => geometries.has(object.id) ? [[object.id, geometries.get(object.id)!] as const] : []));
      const auditMetrics = computeCadMetrics(auditObjects, auditGeometries);
      const auditContext = aiMode === 'audit' ? `\n\nGéométrie mesurée localement (pas une preuve formelle) : ${JSON.stringify({ scope: selected ? 'selected-object' : 'entire-scene', mesh: auditMetrics, objects: auditObjects.map((object) => ({ name: object.name, kind: object.kind, material: object.materialId, densityKgM3: object.densityKgM3, modifiers: object.modifiers.map((modifier) => ({ kind: modifier.kind, enabled: modifier.enabled })), triangles: (geometries.get(object.id)?.length ?? 0) / 9 })) })}. Propose uniquement des recommandations compatibles avec ces mesures; ne prétends pas que des faces invisibles ont été examinées.` : '';
      const response = await fetch('/api/v1/si-cad/copilot', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: `${aiPrompt.trim()}${auditContext}`, assemblyName: scene.name, parts: [], mates: [], providerPreference: 'auto' }),
      });
      const json = await response.json();
      const parsed = CadCopilotResponseSchema.safeParse(json);
      if (!response.ok || !parsed.success) throw new Error(`Copilot API/schema ${response.status}`);
      setAiResponse(parsed.data);
      setStatus(json.mode === 'live-ai' ? `${aiMode === 'audit' ? 'Audit' : 'Construct'} IA serveur · ${json.provider ?? 'provider'} · propositions à valider` : `Mode déterministe local · ${aiMode === 'audit' ? 'mesures envoyées au service' : 'propositions non exécutées'}`);
    } catch (error) { setStatus(error instanceof Error ? error.message : 'Copilot indisponible.'); }
    finally { setAiBusy(false); }
  };

  const applyProposal = (proposal: OperationProposal) => {
    if (proposal.tool !== 'add_part') { setStatus('Cette proposition ne correspond pas à un opérateur pris en charge par ce workbench.'); return; }
    const payload = proposal.payload;
    const kind = payload.kind === 'cylinder_shaft' ? 'cylinder' : payload.kind === 'extrude_box' ? 'box' : null;
    if (!kind) { setStatus(`« ${String(payload.kind ?? 'forme non spécifiée')} » : génération non prise en charge, aucune géométrie n’a été modifiée.`); return; }
    const dimensions = typeof payload.dimensions === 'object' && payload.dimensions ? payload.dimensions as Record<string, unknown> : {};
    const object = createCadObject(kind, proposal.title);
    object.parameters.width = Number(dimensions.width) || object.parameters.width;
    object.parameters.height = Number(dimensions.height) || object.parameters.height;
    object.parameters.depth = Number(dimensions.depth) || object.parameters.depth;
    object.parameters.radius = Number(dimensions.radius) || object.parameters.radius;
    const position = Array.isArray(payload.position) ? payload.position : [scene.objects.length * 10, 0, 0];
    object.transform.position = [Number(position[0]) || 0, Number(position[1]) || 0, Number(position[2]) || 0];
    commitScene('Apply approved AI primitive', (current) => ({ ...current, objects: [...current.objects, object] }), object.id, 'server proposal · geometry evaluated locally');
    setSelectedId(object.id);
  };

  const toggleVisibility = (object: CadObject) => setVisibility(object, !object.visible);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches('input, textarea, select, [contenteditable="true"]')) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo(); return; }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); return; }
      if (event.key.toLowerCase() === 'g') { setTransformMode('translate'); return; }
      if (event.key.toLowerCase() === 'r') { setTransformMode('rotate'); return; }
      if (event.key.toLowerCase() === 's') { setTransformMode('scale'); return; }
      if (event.key === 'Delete' || event.key === 'Backspace') { deleteSelected(); return; }
      if (event.key.toLowerCase() === 'v') setTransformMode('translate');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleteSelected, redo, undo]);

  const changeProjectName = (name: string) => {
    setProjectName(name);
    setScene((current) => ({ ...current, name: name || 'Untitled CAD assembly' }));
  };

  const setMaterial = (materialId: string) => {
    const material = CAD_MATERIALS.find((entry) => entry.id === materialId);
    if (!material) return;
    updateSelected((object) => ({ ...object, materialId, densityKgM3: material.densityKgM3, color: material.color }), 'Assign material', `${material.name} · ${material.densityKgM3.toLocaleString()} kg/m³`);
  };

  const tabs: Array<{ id: CadViewTab; label: string; icon: React.ReactNode }> = [
    { id: 'viewport', label: '3D View', icon: <Box size={14} /> },
    { id: 'drawing', label: 'Drawing', icon: <Ruler size={14} /> },
    { id: 'features', label: 'Features', icon: <Layers3 size={14} /> },
    { id: 'diagnostics', label: 'Diagnostics', icon: <Activity size={14} /> },
  ];

  return (
    <main className="sicad-shell" aria-label="SI CAD engineering workbench">
      <header className="sicad-toolbar">
        <div className="sicad-brand"><span className="sicad-brand-mark"><Box size={17} /></span><div><strong>SI <em>CAD</em></strong><small>GEOMETRY WORKBENCH</small></div></div>
        <div className="sicad-project-name"><input aria-label="Project name" value={projectName} onChange={(event) => changeProjectName(event.target.value)} /><span>LOCAL SCENE</span></div>
        <div className="sicad-toolbar-group sicad-primitives" aria-label="Create geometry">
          <button title="Create parametric box" onClick={() => addPrimitive('box')}><Square size={14} /> Block</button>
          <button title="Create parametric cylinder" onClick={() => addPrimitive('cylinder')}><CircleHelp size={14} /> Cylinder</button>
          <button title="Create parametric sphere" onClick={() => addPrimitive('sphere')}><CircleHelp size={14} /> Sphere</button>
        </div>
        <div className="sicad-toolbar-group sicad-transform-tools">
          <button className={transformMode === 'translate' ? 'active' : ''} title="Move · G" onClick={() => setTransformMode('translate')}>G</button>
          <button className={transformMode === 'rotate' ? 'active' : ''} title="Rotate · R" onClick={() => setTransformMode('rotate')}>R</button>
          <button className={transformMode === 'scale' ? 'active' : ''} title="Scale · S" onClick={() => setTransformMode('scale')}>S</button>
          <button className={snap ? 'active' : ''} title={`Grid snap ${snap ? 'on' : 'off'}`} onClick={() => setSnap((value) => !value)}><ScanLine size={14} /> Snap</button>
        </div>
        <div className="sicad-toolbar-spacer" />
        <button className="sicad-icon-button" disabled={!past.length} title="Undo · Ctrl+Z" onClick={undo}><Undo2 size={15} /></button>
        <button className="sicad-icon-button" disabled={!future.length} title="Redo · Ctrl+Shift+Z" onClick={redo}><Redo2 size={15} /></button>
        <div className="sicad-menu-wrap">
          <button className="sicad-primary-button" onClick={saveNative}><Save size={14} /> Export <ChevronDown size={13} /></button>
          <div className="sicad-export-menu">
            <button onClick={saveNative}><FileDown size={14} /> Native .sicad.json</button>
            <button onClick={exportStl}><Download size={14} /> STL mesh</button>
            <button onClick={exportObjFile}><Download size={14} /> OBJ mesh</button>
            <button onClick={exportGlb}><Download size={14} /> GLB scene</button>
            <button onClick={exportSvgDrawing}><Download size={14} /> SVG · top projection</button>
            <button onClick={exportDxfDrawing}><Download size={14} /> DXF R12 · top projection</button>
          </div>
        </div>
        <button className={`sicad-ai-trigger ${aiOpen ? 'active' : ''}`} onClick={() => setAiOpen((value) => !value)}><Sparkles size={14} /> AI Co-Designer</button>
      </header>

      <section className="sicad-workspace">
        <aside className="sicad-left-panel">
          <div className="sicad-panel-heading"><span>SCENE</span><button title="New empty scene" onClick={() => { saveHistory(scene); setScene(createBlankCadScene()); setSelectedId(null); setStatus('Nouvelle scène vide · aucune pièce préchargée'); }}><FilePlus2 size={14} /></button></div>
          <div className="sicad-outliner-tools"><Search size={13} /><span>Assembly tree</span><button title="Import STL, OBJ or native scene" onClick={() => importRef.current?.click()}><Upload size={14} /></button></div>
          <input ref={importRef} type="file" accept=".stl,.obj,.ply,.glb,.gltf,.sicad.json" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void importFile(file); }} />
          <div className="sicad-outliner">
            <div className="sicad-tree-root"><Boxes size={14} /><span>{scene.name}</span><span className="sicad-count">{scene.objects.length}</span></div>
            {scene.objects.map((object) => (
              <div key={object.id} className={`sicad-tree-item ${selectedId === object.id ? 'selected' : ''}`} onClick={() => setSelectedId(object.id)} role="button" tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter') setSelectedId(object.id); }}>
                <span className="sicad-tree-indent" /><Component size={14} className={object.kind === 'mesh' ? 'mesh-icon' : ''} />
                <span className="sicad-object-label">{object.name}</span>
                {object.modifiers.length > 0 && <span className="sicad-mod-count">{object.modifiers.length}</span>}
                <button title={object.visible ? 'Hide object' : 'Show object'} onClick={(event) => { event.stopPropagation(); toggleVisibility(object); }}>{object.visible ? <Eye size={13} /> : <EyeOff size={13} />}</button>
              </div>
            ))}
            {scene.objects.length === 0 && <div className="sicad-empty-tree"><Box size={18} /><span>Scene vide</span><small>Créez un solide depuis la barre d’outils.</small></div>}
          </div>
          <div className="sicad-panel-footer"><span>WORKER</span><span className={geometryBusy ? 'working' : 'ready'}><i />{geometryBusy ? 'Evaluating' : 'Ready'}</span></div>
          <button className="sicad-panel-action" onClick={() => importRef.current?.click()}><FolderOpen size={14} /> Import geometry</button>
        </aside>

        <section className="sicad-center-panel">
          <div className="sicad-view-tabs">
            {tabs.map((item) => <button key={item.id} className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}>{item.icon}{item.label}</button>)}
            <div className="sicad-view-tab-spacer" />
            {tab === 'viewport' && <>
              <div className="sicad-shading-group" aria-label="Viewport shading">
                {(['solid', 'wireframe', 'xray'] as const).map((mode) => <button key={mode} className={shading === mode ? 'active' : ''} title={`${mode} shading`} onClick={() => setShading(mode)}>{mode === 'solid' ? 'Solid' : mode === 'wireframe' ? 'Wire' : 'X-ray'}</button>)}
              </div>
              <select aria-label="Snap step" value={snapStep} disabled={!snap} onChange={(event) => setSnapStep(Number(event.target.value))} className="sicad-mini-select">{[0.1, 0.5, 1, 5, 10].map((step) => <option key={step} value={step}>{step} mm</option>)}</select>
            </>}
          </div>
          <div className="sicad-canvas-area">
            {tab === 'viewport' && <>
              <SiCadViewport
                objects={scene.objects} geometries={geometries} selectedId={selectedId} shading={shading}
                transformMode={transformMode} onSelect={setSelectedId} onTransformStart={handleTransformStart}
                onTransformChange={handleTransformChange} onTransformEnd={handleTransformEnd} onCursorPosition={handleCursorPosition}
                snapEnabled={snap} snapStep={snapStep} viewToken={viewToken}
              />
              <div className="sicad-viewport-hud sicad-view-cube">
                <span>VIEW</span>
                {(['iso', 'front', 'right', 'top'] as const).map((view) => <button key={view} className={viewToken.view === view ? 'active' : ''} onClick={() => setViewToken((current) => ({ view, sequence: current.sequence + 1 }))}>{view.toUpperCase()}</button>)}
              </div>
              <div className="sicad-viewport-hud sicad-coordinate-hud"><span>CURSOR · XZ</span><b>{format(cursorPosition[0], 1)} / {format(cursorPosition[2], 1)}</b><span>mm</span></div>
              {!scene.objects.length && <div className="sicad-viewport-empty"><span className="sicad-empty-cross">＋</span><strong>Start with a blank canvas</strong><p>Add a primitive or import a mesh. No sample geometry is loaded.</p><div><kbd>G</kbd> move <kbd>R</kbd> rotate <kbd>S</kbd> scale</div></div>}
              {lastOperation && <div className="sicad-last-operation"><span>LAST OPERATOR</span><b>{lastOperation}</b><small>Ctrl+Z to roll back</small></div>}
            </>}
            {tab === 'drawing' && <DrawingSheet objects={scene.objects} geometries={geometries} />}
            {tab === 'features' && <FeatureTimeline scene={scene} onSelect={setSelectedId} />}
            {tab === 'diagnostics' && <Diagnostics report={metrics} />}
          </div>
          <div className="sicad-status-bar">
            <span className={geometryBusy ? 'working' : 'ready'}><i />{geometryBusy ? 'GEOMETRY WORKER · RUNNING' : 'GEOMETRY WORKER · READY'}</span>
            <span>{metrics.vertices.toLocaleString()} V · {metrics.edges.toLocaleString()} E · {metrics.triangles.toLocaleString()} F</span>
            <span>{scene.objects.length} OBJECTS</span>
            <span>UNIT · MM</span>
            <span className="sicad-status-message">{status}</span>
          </div>
        </section>

        <aside className="sicad-right-panel">
          {aiOpen ? <AiDock
            mode={aiMode} onModeChange={setAiMode} prompt={aiPrompt} onPromptChange={setAiPrompt} busy={aiBusy} response={aiResponse}
            onRun={() => void constructWithCopilot()} onApply={applyProposal} onClose={() => setAiOpen(false)}
          /> : <>
            <div className="sicad-panel-heading"><span>INSPECTOR</span><Settings2 size={14} /></div>
            {selected ? <>
              <section className="sicad-inspector-section">
                <div className="sicad-inspector-title"><Component size={14} /><span>Object</span><button className="sicad-danger-quiet" title="Delete selected object" onClick={deleteSelected}><Trash2 size={13} /></button><button title="Duplicate selected object" onClick={duplicateSelected}><Clipboard size={13} /></button></div>
                <label className="sicad-field-label">Name<input value={selected.name} onChange={(event) => updateSelected((object) => ({ ...object, name: event.target.value }), 'Rename object')} /></label>
                <label className="sicad-field-label">Kind<input value={selected.kind === 'mesh' ? 'Imported / baked triangle mesh' : `Parametric ${selected.kind}`} readOnly /></label>
              </section>
              <section className="sicad-inspector-section">
                <div className="sicad-inspector-title"><Rotate3D size={14} /><span>Transform · mm / deg</span></div>
                {(['position', 'rotation', 'scale'] as const).map((group) => <div key={group} className="sicad-vector-row"><span>{group === 'position' ? 'LOC' : group === 'rotation' ? 'ROT' : 'SCL'}</span>{selected.transform[group].map((value, axis) => <input key={axis} aria-label={`${group} ${'XYZ'[axis]}`} type="number" step={group === 'rotation' ? 1 : snap ? snapStep : 0.1} value={Number(value.toFixed(3))} onChange={(event) => {
                  const next = selected.transform[group].slice() as [number, number, number]; next[axis] = Number(event.target.value);
                  updateSelected((object) => ({ ...object, transform: { ...object.transform, [group]: next } }), `Set ${group}`);
                }} />)}</div>)}
                <div className="sicad-dimensions-grid"><label>Width<input type="number" min="0.1" value={selected.parameters.width} disabled={selected.kind === 'mesh'} onChange={(event) => updateSelected((object) => ({ ...object, parameters: { ...object.parameters, width: Math.max(0.1, Number(event.target.value)) } }), 'Set width')} /></label><label>Height<input type="number" min="0.1" value={selected.parameters.height} disabled={selected.kind === 'mesh'} onChange={(event) => updateSelected((object) => ({ ...object, parameters: { ...object.parameters, height: Math.max(0.1, Number(event.target.value)) } }), 'Set height')} /></label>{selected.kind !== 'sphere' && <label>Depth<input type="number" min="0.1" value={selected.parameters.depth} disabled={selected.kind === 'mesh'} onChange={(event) => updateSelected((object) => ({ ...object, parameters: { ...object.parameters, depth: Math.max(0.1, Number(event.target.value)) } }), 'Set depth')} /></label>}<label>Radius<input type="number" min="0.1" value={selected.parameters.radius} disabled={selected.kind === 'mesh' || selected.kind === 'box'} onChange={(event) => updateSelected((object) => ({ ...object, parameters: { ...object.parameters, radius: Math.max(0.1, Number(event.target.value)) } }), 'Set radius')} /></label></div>
              </section>
              <section className="sicad-inspector-section">
                <div className="sicad-inspector-title"><Gauge size={14} /><span>Material & mass</span></div>
                <select value={selected.materialId} onChange={(event) => setMaterial(event.target.value)}>{CAD_MATERIALS.map((material) => <option key={material.id} value={material.id}>{material.name}</option>)}</select>
                <div className="sicad-readout-grid"><span>Density</span><b>{selected.densityKgM3.toLocaleString()} kg/m³</b><span>Assembly mass</span><b>{format(metrics.massKg, 4)} kg</b></div>
              </section>
              <section className="sicad-inspector-section sicad-modifier-section">
                <div className="sicad-inspector-title"><Layers3 size={14} /><span>Modifier stack</span><span className="sicad-count">{selected.modifiers.length}</span></div>
                {selected.modifiers.map((modifier) => <div key={modifier.id} className="sicad-modifier-card"><div className="sicad-modifier-head"><input aria-label={`Enable ${modifier.kind}`} type="checkbox" checked={modifier.enabled} onChange={(event) => updateModifier(modifier.id, { enabled: event.target.checked })} /><b>{modifier.kind.toUpperCase()}</b><button title="Remove modifier" onClick={() => removeModifier(modifier.id)}><X size={13} /></button></div>{modifier.kind !== 'bevel' ? <div className="sicad-modifier-options"><select value={modifier.axis} onChange={(event) => updateModifier(modifier.id, { axis: event.target.value as 'x' | 'y' | 'z' })}>{['x', 'y', 'z'].map((axis) => <option key={axis}>{axis}</option>)}</select>{modifier.kind === 'array' && <><label>Count<input type="number" min={1} max={100} value={modifier.count} onChange={(event) => updateModifier(modifier.id, { count: Math.max(1, Math.min(100, Number(event.target.value))) })} /></label><label>Gap<input type="number" step="1" value={modifier.offset} onChange={(event) => updateModifier(modifier.id, { offset: Number(event.target.value) })} /></label></>}</div> : <div className="sicad-modifier-options"><label>Width<input type="number" min="0.1" step="0.1" value={modifier.width} onChange={(event) => updateModifier(modifier.id, { width: Math.max(0.1, Number(event.target.value)) })} /></label><label>Segments<input type="number" min="1" max="12" value={modifier.segments} onChange={(event) => updateModifier(modifier.id, { segments: Math.max(1, Math.min(12, Number(event.target.value))) })} /></label></div>}</div>)}
                <div className="sicad-add-modifier-row"><button onClick={() => addModifier('mirror')} disabled={selected.modifiers.some((modifier) => modifier.kind === 'mirror')}>Mirror</button><button onClick={() => addModifier('array')} disabled={selected.modifiers.some((modifier) => modifier.kind === 'array')}>Array</button><button onClick={() => addModifier('bevel')} disabled={selected.kind !== 'box' || selected.modifiers.some((modifier) => modifier.kind === 'bevel')} title={selected.kind === 'box' ? 'Round the actual box edges during geometry evaluation' : 'Bevel is currently supported on parametric boxes'}>Bevel</button></div>
              </section>
              {scene.objects.length > 1 && <section className="sicad-inspector-section"><div className="sicad-inspector-title"><Boxes size={14} /><span>Mesh Boolean</span></div><select value={booleanTarget} onChange={(event) => setBooleanTarget(event.target.value)}><option value="">Select operand…</option>{scene.objects.filter((object) => object.id !== selected.id).map((object) => <option key={object.id} value={object.id}>{object.name}</option>)}</select><div className="sicad-boolean-row"><button onClick={() => void runBoolean('union')}>Union</button><button onClick={() => void runBoolean('subtract')}>Cut</button><button onClick={() => void runBoolean('intersect')}>Intersect</button></div><small className="sicad-honesty">Worker CSG mesh result · not a B-Rep feature.</small></section>}
            </> : <div className="sicad-empty-inspector"><MousePointer2 size={18} /><span>No selection</span><small>Select an object in the tree or viewport to edit its parameters.</small></div>}
          </>}
        </aside>
      </section>
      <div className="sicad-bottom-hint"><span><Command size={11} /> G move</span><span>R rotate</span><span>S scale</span><span>⌘Z undo</span><span>Worker geometry · browser WebGL</span><span className="sicad-hint-right">STEP/IGES kernel: not configured</span></div>
    </main>
  );
};

function DrawingSheet({ objects, geometries }: { objects: CadObject[]; geometries: Map<string, Float32Array> }) {
  const items = objects.filter((object) => geometries.has(object.id));
  const positions = items.flatMap((object) => {
    const soup = geometries.get(object.id) ?? new Float32Array();
    const world = meshWorldPositions(object, soup);
    const points: Array<[number, number]> = [];
    for (let i = 0; i < world.length; i += 3) points.push([world[i], world[i + 1]]);
    return points;
  });
  if (!positions.length) return <div className="sicad-drawing-empty"><Ruler size={24} /><strong>Orthographic drawing sheet</strong><span>Build or import geometry to generate a live XY projection.</span></div>;
  const xs = positions.map(([x]) => x); const ys = positions.map(([, y]) => y);
  const minX = Math.min(...xs); const maxX = Math.max(...xs); const minY = Math.min(...ys); const maxY = Math.max(...ys);
  const spanX = Math.max(1, maxX - minX); const spanY = Math.max(1, maxY - minY);
  const scale = Math.min(620 / spanX, 420 / spanY);
  return <div className="sicad-drawing-sheet"><div className="sicad-drawing-title"><span>TOP PROJECTION · XY</span><b>{format(spanX)} × {format(spanY)} mm</b></div><svg viewBox="0 0 760 520" role="img" aria-label="Live XY projection of current scene"><defs><pattern id="cad-drawing-grid" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M 10 0 L 0 0 0 10" fill="none" stroke="#e2e8f0" strokeWidth="0.5" /></pattern></defs><rect x="0" y="0" width="760" height="520" fill="url(#cad-drawing-grid)" />{items.map((object) => { const soup = geometries.get(object.id)!; const world = meshWorldPositions(object, soup); const paths: string[] = []; for (let i = 0; i < world.length; i += 9) { const a = [380 + (world[i] - (minX + maxX) / 2) * scale, 260 - (world[i + 1] - (minY + maxY) / 2) * scale]; const b = [380 + (world[i + 3] - (minX + maxX) / 2) * scale, 260 - (world[i + 4] - (minY + maxY) / 2) * scale]; const c = [380 + (world[i + 6] - (minX + maxX) / 2) * scale, 260 - (world[i + 7] - (minY + maxY) / 2) * scale]; paths.push(`M${a[0]} ${a[1]}L${b[0]} ${b[1]}L${c[0]} ${c[1]}Z`); } return <path key={object.id} d={paths.join('')} fill="none" stroke={object.color} strokeWidth="1.1" vectorEffect="non-scaling-stroke" />; })}<line x1="380" y1="15" x2="380" y2="505" stroke="#ef4444" strokeWidth="0.7" /><line x1="15" y1="260" x2="745" y2="260" stroke="#3b82f6" strokeWidth="0.7" /></svg><div className="sicad-drawing-scale">1 : 1 · MODEL SPACE · MILLIMETRES</div></div>;
}

function FeatureTimeline({ scene, onSelect }: { scene: CadScene; onSelect: (id: string | null) => void }) {
  return <div className="sicad-feature-view"><div className="sicad-feature-heading"><div><span>FEATURE HISTORY</span><h2>Scene operators</h2></div><small>{scene.operators.length} recorded</small></div>{scene.operators.length ? [...scene.operators].reverse().map((operation) => <button key={operation.id} className="sicad-feature-row" onClick={() => onSelect(operation.objectId ?? null)}><span className="sicad-feature-index"><Check size={13} /></span><span><b>{operation.label}</b><small>{operation.detail ?? 'Scene operation'} · {new Date(operation.timestamp).toLocaleTimeString()}</small></span></button>) : <div className="sicad-drawing-empty"><Layers3 size={22} /><strong>No operations yet</strong><span>Every geometry action is recorded for undo and review.</span></div>}</div>;
}

function Diagnostics({ report }: { report: ReturnType<typeof computeCadMetrics> }) {
  const rows = [
    ['Vertices', report.vertices.toLocaleString()], ['Unique edges', report.edges.toLocaleString()], ['Triangles', report.triangles.toLocaleString()],
    ['Boundary edges', report.boundaryEdges.toLocaleString()], ['Non-manifold edges', report.nonManifoldEdges.toLocaleString()],
    ['Volume', `${format(report.volumeMm3)} mm³`], ['Surface area', `${format(report.surfaceAreaMm2)} mm²`], ['Mass', `${format(report.massKg, 4)} kg`],
    ['Center of mass', report.centerOfMassMm.map((value) => format(value, 2)).join(' · ') + ' mm'],
    ['Bounding envelope', report.boundsMm.map((value) => format(value, 1)).join(' × ') + ' mm'],
    ['Inertia tensor [Ixx, Iyy, Izz]', report.inertiaDiagonalKgMm2.map((value) => format(value, 6)).join(' · ') + ' kg·mm²'],
    ['Principal moments', report.principalMomentsKgMm2.map((value) => format(value, 6)).join(' · ') + ' kg·mm²'],
    ['Products [Ixy, Iyz, Izx]', [report.inertiaTensorKgMm2[0][1], report.inertiaTensorKgMm2[1][2], report.inertiaTensorKgMm2[0][2]].map((value) => format(value, 6)).join(' · ') + ' kg·mm²'],
  ];
  return <div className="sicad-diagnostics-view"><div className="sicad-feature-heading"><div><span>GEOMETRY AUDIT</span><h2>Mesh & mass properties</h2></div><span className={`sicad-audit-badge ${report.isClosedTriangleSoup ? 'pass' : 'warn'}`}>{report.isClosedTriangleSoup ? 'CLOSED MESH' : 'CHECK MESH'}</span></div><div className="sicad-metrics-table">{rows.map(([label, value]) => <div key={label}><span>{label}</span><b>{value}</b></div>)}</div><div className="sicad-analysis-note"><ShieldCheck size={15} /><span>Volume, centre de masse et tenseur d’inertie sont intégrés sur le maillage triangulé transformé. Le calcul suppose un mesh fermé et orienté; ce n’est pas une analyse FEA.</span></div></div>;
}

function AiDock({ mode, onModeChange, prompt, onPromptChange, busy, response, onRun, onApply, onClose }: {
  mode: AiMode; onModeChange: (mode: AiMode) => void; prompt: string; onPromptChange: (value: string) => void; busy: boolean; response: CopilotResponse | null;
  onRun: () => void; onApply: (proposal: OperationProposal) => void; onClose: () => void;
}) {
  return (
    <div className="sicad-ai-dock">
      <div className="sicad-panel-heading"><span><Sparkles size={13} /> AI CO-DESIGNER</span><button onClick={onClose} title="Close AI panel"><X size={14} /></button></div>
      <div className="sicad-ai-callout"><ShieldCheck size={15} /><span>Server-side endpoint · aucune clé navigateur. L’audit reçoit les métriques calculées localement, pas les sommets du mesh.</span></div>
      <div className="sicad-ai-mode-switch"><button className={mode === 'construct' ? 'active' : ''} onClick={() => onModeChange('construct')}><Plus size={12} /> Construct</button><button className={mode === 'audit' ? 'active' : ''} onClick={() => onModeChange('audit')}><Activity size={12} /> Audit selected / scene</button></div>
      <label className="sicad-field-label">{mode === 'audit' ? 'Engineering audit request' : 'Engineering part brief'}<textarea value={prompt} onChange={(event) => onPromptChange(event.target.value)} placeholder={mode === 'audit' ? 'What should be checked? Measured mesh metrics are attached to the request.' : 'Describe a box or shaft with dimensions and material…'} rows={5} maxLength={4000} /></label>
      <button className="sicad-ai-run" disabled={busy || prompt.trim().length < 2} onClick={onRun}>{busy ? <LoaderCircle className="sicad-spin" size={14} /> : mode === 'audit' ? <Activity size={14} /> : <Sparkles size={14} />}{busy ? 'Requesting server…' : mode === 'audit' ? 'Analyze measured geometry' : 'Generate proposals'}</button>
      {response && <div className="sicad-ai-results"><div className="sicad-ai-status"><span className={response.mode === 'live-ai' ? 'live' : 'local'}>{response.mode === 'live-ai' ? 'SERVER AI' : 'DETERMINISTIC SERVER FALLBACK'}</span>{response.provider && <small>{response.provider}</small>}</div><p>{response.data.summary}</p>{response.warning && <div className="sicad-ai-warning"><AlertTriangle size={13} />{response.warning}</div>}{response.data.assumptions?.map((item) => <small key={item} className="sicad-ai-assumption">Assumption · {item}</small>)}{response.data.proposedOperations.map((proposal) => { const supported = mode === 'construct' && proposal.tool === 'add_part' && ['extrude_box', 'cylinder_shaft'].includes(String(proposal.payload.kind)); return <div className="sicad-ai-proposal" key={proposal.id}><div><b>{proposal.title}</b><span>{proposal.rationale || proposal.tool}</span></div><button disabled={!supported} title={supported ? 'Apply this actual geometry proposal' : 'This proposal requires an unsupported feature'} onClick={() => onApply(proposal)}>{supported ? 'Apply' : 'Unsupported'}</button></div>; })}</div>}
      <div className="sicad-ai-footer"><span><ShieldCheck size={12} />Human approval required</span><span>{mode === 'audit' ? 'No auto-fix; mesh source vertices are not uploaded.' : 'No geometry changes from prompt alone'}</span></div>
    </div>
  );
}
