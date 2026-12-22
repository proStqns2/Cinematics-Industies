import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { get as idbGet, set as idbSet } from 'idb-keyval';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import {
  Activity, AlertTriangle, Box, Boxes, Check, ChevronDown, CircleHelp, Clipboard, Command, Component,
  Download, Eye, EyeOff, FileDown, FilePlus2, FolderOpen, Gauge, Layers3, LoaderCircle, Minus, MousePointer2, ImagePlus, KeyRound,
  Plus, Redo2, Rotate3D, Ruler, Save, ScanLine, Search, Settings2, ShieldCheck, Sparkles, Square, Trash2,
  Undo2, Upload, X,
} from 'lucide-react';
import { computeCadMetrics, createAsciiStl } from './analysis';
import { buildCadAssemblyProposal, CadAssemblyProposalSchema, estimateCadAssemblyMass, type CadAssemblyProposal } from '../../core/cad/CadAiArchitect';
import { buildTransientProviderHeaders, loadByokProviderTokens, saveByokProviderTokens } from '../../engine/freeLlmGateway';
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

function buildSceneExportGroup(objects: CadObject[], geometries: Map<string, Float32Array>): THREE.Group {
  const group = new THREE.Group();
  for (const object of objects) {
    const positions = geometries.get(object.id);
    if (!positions || !object.visible || object.suppressed) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    const materialSpec = CAD_MATERIALS.find((entry) => entry.id === object.materialId);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: object.color, metalness: materialSpec?.metalness ?? 0.65, roughness: materialSpec?.roughness ?? 0.3 }));
    mesh.name = object.name;
    mesh.position.set(...object.transform.position);
    mesh.rotation.set(...object.transform.rotation.map((value) => THREE.MathUtils.degToRad(value)) as [number, number, number]);
    mesh.scale.set(...object.transform.scale);
    group.add(mesh);
  }
  return group;
}

function primitiveCount(proposal: CadAssemblyProposal): number {
  return proposal.operations.filter((operation) => operation.op === 'ADD_PRIMITIVE').length;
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
  const [fitSequence, setFitSequence] = useState(0);
  const [past, setPast] = useState<CadScene[]>([]);
  const [future, setFuture] = useState<CadScene[]>([]);
  const [status, setStatus] = useState('Prêt · aucune géométrie dans la scène');
  const [aiOpen, setAiOpen] = useState(false);
  const [aiMode, setAiMode] = useState<AiMode>('construct');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiResponse, setAiResponse] = useState<CopilotResponse | null>(null);
  const [assemblyProposal, setAssemblyProposal] = useState<CadAssemblyProposal | null>(null);
  const [autoBuild, setAutoBuild] = useState(false);
  const [aiEngine, setAiEngine] = useState<'auto' | 'huggingface' | 'trellis' | 'multi'>('auto');
  const [keysOpen, setKeysOpen] = useState(false);
  const [providerKeys, setProviderKeys] = useState<Record<string, string>>({});
  const [keyTestStatus, setKeyTestStatus] = useState('');
  const [aiImage, setAiImage] = useState<File | null>(null);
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

  useEffect(() => { void loadByokProviderTokens().then(setProviderKeys).catch(() => setProviderKeys({})); }, []);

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
      const { positions: result, engine } = await evaluateBooleanGeometry(meshWorldPositions(selected, positionsA), meshWorldPositions(operand, positionsB), operation);
      if (result.length < 9) throw new Error('Le résultat booléen est vide.');
      const baked: CadObject = {
        ...selected,
        kind: 'mesh',
        name: `${selected.name} ${operation} ${operand.name}`,
        transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
        modifiers: [],
        meshPositions: Array.from(result),
      };
      commitScene(`Boolean ${operation}`, (current) => ({ ...current, objects: current.objects.map((object) => object.id === selected.id ? baked : object).filter((object) => object.id !== operand.id) }), selected.id, `${result.length / 9} triangles · ${engine}`);
      setStatus(`Boolean ${operation} · ${engine} · résultat maillé réel, opération réversible`);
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
    const group = buildSceneExportGroup(scene.objects, geometries);
    const result = new STLExporter().parse(group, { binary: true });
    const blob = result instanceof DataView ? new Blob([result], { type: 'model/stl' }) : new Blob([result], { type: 'model/stl' });
    downloadBlob(blob, `${scene.name.replace(/\s+/g, '-')}.stl`);
    setStatus('STL binaire exporté depuis les triangles présents dans la scène.');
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
    const group = buildSceneExportGroup(scene.objects, geometries);
    new GLTFExporter().parse(group, (result) => {
      const blob = result instanceof ArrayBuffer ? new Blob([result], { type: 'model/gltf-binary' }) : new Blob([JSON.stringify(result)], { type: 'model/gltf+json' });
      downloadBlob(blob, `${scene.name.replace(/\s+/g, '-')}.glb`);
      setStatus('GLB généré depuis les maillages évalués.');
    }, (error) => setStatus(`GLB export failed · ${error.message}`), { binary: true });
  };

  const exportServerFormat = async (format: 'step_ap214' | 'cadquery_py') => {
    try {
      const headers = await buildTransientProviderHeaders();
      const response = await fetch('/api/v1/si-cad/export-step', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ assemblyName: scene.name, format, parts: scene.objects.filter((object) => !object.suppressed).map((object) => ({
          id: object.id, name: object.name,
          kind: object.kind === 'gear' ? 'spur_gear' : object.kind === 'tube' ? 'tube_bore' : object.kind === 'bracket' ? 'bracket_l' : object.kind === 'sphere' || object.kind === 'spring' || object.kind === 'mesh' ? 'csg_result' : object.kind === 'cylinder' ? 'cylinder_shaft' : 'extrude_box',
          materialId: object.materialId === 'steel-s235' ? 'steel_s235' : object.materialId === 'steel-hardened' ? 'steel_42crmo4' : object.materialId === 'inox-316l' ? 'inox_316l' : object.materialId === 'ti-6al-4v' ? 'titanium_ti6al4v' : object.materialId === 'rubber' ? 'abs_polymer' : object.materialId === 'copper' ? 'brass_cuzn39' : object.materialId === 'cast-concrete' ? 'steel_s235' : 'alu_6061',
          densityKgM3: object.densityKgM3, position: object.transform.position, rotationDeg: object.transform.rotation,
          dimensions: { width: object.parameters.width, height: object.parameters.height, depth: object.parameters.depth, radius: object.parameters.radius, innerRadius: object.parameters.innerRadius, teeth: object.parameters.teeth, moduleMm: object.parameters.moduleMm, chamferMm: object.parameters.chamferMm, boltCount: 0 },
        })) }), signal: AbortSignal.timeout(30_000),
      });
      const result = await response.json();
      if (!response.ok || !result.ok || typeof result.content !== 'string') throw new Error(result.error || `Export HTTP ${response.status}`);
      downloadBlob(new Blob([result.content], { type: result.mimeType || 'application/step' }), result.filename || `${scene.name}.${format === 'step_ap214' ? 'step' : 'py'}`);
      setStatus(`Export ${format === 'step_ap214' ? 'STEP AP214' : 'CadQuery Python'} généré pour ${scene.objects.length} pièce(s).`);
    } catch (error) { setStatus(error instanceof Error ? `Export indisponible · ${error.message}` : 'Export serveur indisponible.'); }
  };

  const exportBomCsv = () => {
    const escape = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
    const rows: Array<Array<string | number>> = [['Name', 'Kind', 'Material', 'Count', 'Volume_cm3', 'Mass_kg', 'Position_X_mm', 'Position_Y_mm', 'Position_Z_mm']];
    for (const object of scene.objects.filter((item) => item.visible && !item.suppressed)) {
      const report = computeCadMetrics([object], geometries);
      rows.push([object.name, object.kind, CAD_MATERIALS.find((material) => material.id === object.materialId)?.name ?? object.materialId, 1, (report.volumeMm3 / 1000).toFixed(3), report.massKg.toFixed(5), ...object.transform.position.map((value) => value.toFixed(2))]);
    }
    rows.push(['TOTAL', '', '', scene.objects.filter((item) => item.visible && !item.suppressed).length, (metrics.volumeMm3 / 1000).toFixed(3), metrics.massKg.toFixed(5), ...metrics.centerOfMassMm.map((value) => value.toFixed(2))]);
    downloadBlob(new Blob([rows.map((row) => row.map(escape).join(';')).join('\\r\\n')], { type: 'text/csv;charset=utf-8' }), `${scene.name.replace(/\\s+/g, '-')}-bom.csv`);
    setStatus('BOM CSV exportée depuis les géométries et densités courantes.');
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

  const applyAssemblyProposal = async (untrustedProposal: CadAssemblyProposal) => {
    const proposal = CadAssemblyProposalSchema.parse(untrustedProposal);
    const primitiveOps = proposal.operations.filter((operation) => operation.op === 'ADD_PRIMITIVE');
    const constraints = proposal.operations.filter((operation) => operation.op === 'ADD_CONSTRAINT');
    const materialFor = (label: string) => {
      if (label.startsWith('Aluminium')) return 'al-6061';
      if (label.startsWith('Inox')) return 'inox-316l';
      if (label.startsWith('Titane')) return 'ti-6al-4v';
      if (label.startsWith('ABS')) return 'abs';
      if (label.startsWith('Caoutchouc')) return 'rubber';
      if (label.startsWith('Cuivre')) return 'copper';
      if (label.startsWith('Fonte')) return 'cast-concrete';
      if (label.includes('trempé')) return 'steel-hardened';
      return 'steel-s235';
    };
    const kindFor = (kind: string): CadObject['kind'] => ({
      box: 'box', chamfered_box: 'box', cylinder: 'cylinder', hollow_tube: 'tube', spur_gear: 'gear',
      flange_iso: 'tube', l_bracket: 'bracket', spring_helix: 'spring', belt_loop: 'belt', sphere: 'sphere',
    } as Record<string, CadObject['kind']>)[kind] ?? 'box';
    const objects = primitiveOps.map((operation) => {
      const object = createCadObject(kindFor(operation.kind), operation.name);
      const dimensions = operation.dimensions;
      Object.assign(object.parameters, {
        width: dimensions.width ?? object.parameters.width,
        height: dimensions.height ?? object.parameters.height,
        depth: dimensions.depth ?? object.parameters.depth,
        radius: dimensions.radius ?? object.parameters.radius,
        innerRadius: dimensions.innerRadius ?? 0,
        teeth: dimensions.teeth ?? 20,
        moduleMm: dimensions.module ?? 2,
        chamferMm: operation.kind === 'chamfered_box' ? 1.5 : 0,
        pitchMm: dimensions.pitchMm ?? 12,
        driveRadius: dimensions.driveRadius ?? 22.5,
        drivenRadius: dimensions.drivenRadius ?? 140,
        centerDistance: dimensions.centerDistance ?? 258.5,
      });
      const materialId = materialFor(operation.material);
      const material = CAD_MATERIALS.find((entry) => entry.id === materialId) ?? CAD_MATERIALS[0];
      object.materialId = material.id;
      object.color = operation.color || material.color;
      object.densityKgM3 = operation.densityKgM3;
      object.transform.position = [...operation.position];
      object.transform.rotation = [...operation.rotation];
      return object;
    });
    if (objects.length < 2) { setStatus('La proposition ne contient pas assez de pièces exécutables.'); return; }
    const constraintNote = constraints.length ? ` · ${constraints.length} contraintes de montage proposées (à résoudre/valider)` : '';
    commitScene('Build AI CAD assembly', (current) => ({ ...current, name: proposal.name, objects: [...current.objects, ...objects] }), objects[0].id, `${objects.length} pièces paramétriques${constraintNote}`);
    setProjectName(proposal.name);
    setSelectedId(objects[0].id);
    setFitSequence((value) => value + 1);
    setTab('viewport');
    const byProposalId = new Map(primitiveOps.map((operation, index) => [operation.id, objects[index]]));
    for (const operation of proposal.operations) {
      if (operation.op === 'CSG_BOOLEAN') {
        const target = byProposalId.get(operation.targetId); const tool = byProposalId.get(operation.toolId);
        if (!target || !tool) continue;
        try {
          const [rawA, rawB] = await Promise.all([generateObjectGeometry(target), generateObjectGeometry(tool)]);
          const { positions: result, engine } = await evaluateBooleanGeometry(meshWorldPositions(target, rawA), meshWorldPositions(tool, rawB), operation.operation.toLowerCase() as BooleanKind);
          if (result.length < 9) throw new Error('Le résultat CSG est vide.');
          const baked: CadObject = { ...target, kind: 'mesh', name: `${target.name} · ${operation.operation} ${tool.name}`, transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, modifiers: [], meshPositions: Array.from(result) };
          commitScene(`AI CSG ${operation.operation}`, (current) => ({ ...current, objects: current.objects.map((object) => object.id === target.id ? baked : object).filter((object) => object.id !== tool.id) }), target.id, `${result.length / 9} triangles · ${engine} · boolean mesh réel`);
          byProposalId.set(operation.targetId, baked);
          byProposalId.delete(operation.toolId);
        } catch (error) { setStatus(`Assemblage construit; opération CSG ignorée (${error instanceof Error ? error.message : 'erreur géométrique'}).`); }
      } else if (operation.op === 'IMPORT_GLB_MESH' && operation.glbBase64) {
        try {
          const bytes = Uint8Array.from(atob(operation.glbBase64), (character) => character.charCodeAt(0));
          const positions = await importMeshFile(new File([bytes], `${operation.partId}.glb`, { type: 'model/gltf-binary' }));
          const mesh = createCadObject('mesh', operation.partId); mesh.meshPositions = Array.from(positions); mesh.parameters.width = 1; mesh.parameters.height = 1; mesh.parameters.depth = 1;
          commitScene('Import AI generated GLB', (current) => ({ ...current, objects: [...current.objects, mesh] }), mesh.id, `${positions.length / 9} triangles · GLB source`);
        } catch (error) { setStatus(`Assemblage construit; import GLB non exploitable (${error instanceof Error ? error.message : 'erreur de maillage'}).`); }
      }
    }
    setFitSequence((value) => value + 1);
    setStatus(`Assemblage ${proposal.name} construit · ${objects.length} pièces${constraintNote} · maillages évalués localement.`);
  };

  const providerKeysHeader = () => JSON.stringify(Object.entries(providerKeys).filter(([provider, key]) => ['huggingface', 'gemini', 'openrouter', 'groq', 'openai'].includes(provider) && key.trim()).map(([provider, key]) => ({ provider, key: key.trim() })));

  const testProviderKeys = async (provider: 'huggingface' | 'gemini' | 'openrouter' | 'groq' | 'openai') => {
    setKeyTestStatus(`Test ${provider}…`);
    try {
      await saveByokProviderTokens(providerKeys);
      const headers = await buildTransientProviderHeaders();
      if (provider === 'huggingface') {
        const response = await fetch('/api/v1/hf/whoami', { method: 'POST', headers: { ...headers, 'X-HF-Token': providerKeys.huggingface ?? '', 'X-Provider-Keys': providerKeysHeader() } });
        const body = await response.json().catch(() => ({}));
        if (!response.ok || !body.ok) throw new Error(body.error || `HTTP ${response.status}`);
        setKeyTestStatus(`HF actif · compte ${body.username}`);
      } else {
        const response = await fetch('/api/v1/llm/route', {
          method: 'POST', headers: { 'Content-Type': 'application/json', ...headers, 'X-Provider-Keys': providerKeysHeader() },
          body: JSON.stringify({ systemInstruction: 'Reply with strict JSON.', userPrompt: 'Return {"status":"ok"}.', preferredProvider: provider, expectJson: true }),
          signal: AbortSignal.timeout(25_000),
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok || !body.ok) throw new Error(body.error || `HTTP ${response.status}`);
        setKeyTestStatus(`${body.providerName ?? provider} actif · ${body.model ?? ''}`);
      }
    } catch (error) { setKeyTestStatus(error instanceof Error ? error.message : 'Test fournisseur indisponible.'); }
  };

  const tryTrellisImage = async (query: string) => {
    if (!aiImage) return false;
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader(); reader.onload = () => resolve(String(reader.result ?? '')); reader.onerror = () => reject(new Error('Lecture du croquis impossible.')); reader.readAsDataURL(aiImage);
    });
    const headers = await buildTransientProviderHeaders();
    const response = await fetch('/api/v1/hf/trellis', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...headers, 'X-Provider-Keys': providerKeysHeader() },
      body: JSON.stringify({ prompt: query, imageDataUrl: dataUrl }), signal: AbortSignal.timeout(120_000),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.ok) { setStatus(`TRELLIS indisponible : ${body.error || `HTTP ${response.status}`}. Aucun maillage n’a été simulé.`); return false; }
    const encoded = typeof body.glbBase64 === 'string' ? body.glbBase64 : typeof body.meshBase64 === 'string' ? body.meshBase64 : '';
    if (!encoded) { setStatus('Le worker TRELLIS n’a pas renvoyé de GLB exploitable; aucun maillage de substitution n’a été créé.'); return false; }
    const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
    const file = new File([bytes], 'trellis-generated.glb', { type: 'model/gltf-binary' });
    const positions = await importMeshFile(file);
    const object = createCadObject('mesh', 'Maillage généré · TRELLIS.2');
    object.meshPositions = Array.from(positions); object.parameters.width = 1; object.parameters.height = 1; object.parameters.depth = 1;
    commitScene('Import TRELLIS 3D mesh', (current) => ({ ...current, name: `${query.slice(0, 80)} · TRELLIS`, objects: [...current.objects, object] }), object.id, `${positions.length / 9} triangles · source worker HF`);
    setSelectedId(object.id); setFitSequence((value) => value + 1); setTab('viewport'); setStatus('Maillage GLB réel reçu du worker TRELLIS.');
    return true;
  };

  const constructWithCopilot = async () => {
    const query = aiPrompt.trim() || (aiMode === 'audit' ? 'Auditer la géométrie présente et signaler les risques mesurés.' : '');
    if (!query && aiMode === 'construct') return;
    if (aiMode === 'audit' && scene.objects.length === 0) {
      setAiResponse(CadCopilotResponseSchema.parse({ ok: true, mode: 'deterministic-fallback', provider: 'audit local', data: { summary: 'La scène est vide : ajoutez ou générez des pièces avant de lancer un audit.', confirmedFacts: [], assumptions: [], warnings: ['Aucune géométrie à mesurer.'], proposedOperations: [] } }));
      setStatus('Audit local · scène vide; aucun appel fournisseur nécessaire.'); return;
    }
    setAiBusy(true); setAiResponse(null); setAssemblyProposal(null);
    try {
      if (aiMode === 'construct') {
        let trellisWarning = '';
        if (aiEngine === 'trellis' && aiImage) {
          try { if (await tryTrellisImage(query)) return; trellisWarning = 'Le worker TRELLIS n’a pas renvoyé un GLB; l’image n’a pas été interprétée par le synthétiseur local.'; }
          catch (error) { trellisWarning = error instanceof Error ? `Inférence TRELLIS indisponible (${error.message}); l’image n’a pas été interprétée localement.` : 'Inférence TRELLIS indisponible; l’image n’a pas été interprétée localement.'; }
        }
        const proposal = buildCadAssemblyProposal(query);
        if (trellisWarning) proposal.warnings.unshift(trellisWarning);
        setAssemblyProposal(proposal);
        let result: CopilotResponse | null = null;
        try {
          const headers = await buildTransientProviderHeaders();
          const imagePayload = aiImage ? await new Promise<{ imageBase64: string; imageMimeType: string }>((resolve, reject) => {
            const reader = new FileReader(); reader.onload = () => { const data = String(reader.result ?? ''); resolve({ imageBase64: data.split(',')[1] ?? '', imageMimeType: aiImage.type }); }; reader.onerror = () => reject(new Error('Lecture de l’image impossible.')); reader.readAsDataURL(aiImage);
          }) : {};
          const response = await fetch('/api/v1/si-cad/copilot', {
            method: 'POST', headers: { 'Content-Type': 'application/json', ...headers, 'X-Provider-Keys': providerKeysHeader() },
            body: JSON.stringify({ prompt: query, assemblyName: proposal.name, parts: [], mates: [], providerPreference: aiEngine === 'huggingface' ? 'huggingface' : 'auto', ...imagePayload }),
            signal: AbortSignal.timeout(25_000),
          });
          const json = await response.json();
          const parsed = CadCopilotResponseSchema.safeParse(json);
          if (response.ok && parsed.success) result = parsed.data;
        } catch { /* Provider unavailable: the checked local semantic proposal still works. */ }
        result ??= CadCopilotResponseSchema.parse({ ok: true, mode: 'deterministic-fallback', provider: 'local semantic CAD', data: { summary: `Assemblage paramétrique local préparé : ${primitiveCount(proposal)} pièces adaptées au domaine « ${proposal.name} ».`, confirmedFacts: [], assumptions: proposal.assumptions, warnings: proposal.warnings, proposedOperations: [] } });
        if (trellisWarning) result = CadCopilotResponseSchema.parse({ ...result, data: { ...result.data, warnings: [...(result.data.warnings ?? []), trellisWarning].slice(0, 10) } });
        setAiResponse(result);
        setStatus(result.mode === 'live-ai' ? `Proposition fournisseur ${result.provider ?? ''} reçue; assemblage multi-pièces paramétrique prêt pour application.` : `Synthèse sémantique locale · ${primitiveCount(proposal)} pièces paramétriques prêtes · hypothèses affichées.`);
        if (autoBuild) void applyAssemblyProposal(proposal);
        return;
      }

      const auditObjects = selected ? [selected] : scene.objects.filter((object) => object.visible && !object.suppressed);
      const auditGeometries = new Map(auditObjects.flatMap((object) => geometries.has(object.id) ? [[object.id, geometries.get(object.id)!] as const] : []));
      const auditMetrics = computeCadMetrics(auditObjects, auditGeometries);
      const boundsFor = (object: CadObject) => {
        const positions = geometries.get(object.id); const bounds = new THREE.Box3();
        if (!positions) return bounds;
        const matrix = new THREE.Matrix4().compose(new THREE.Vector3(...object.transform.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...object.transform.rotation.map((value) => THREE.MathUtils.degToRad(value)) as [number, number, number])), new THREE.Vector3(...object.transform.scale));
        for (let i = 0; i < positions.length; i += 9) for (const offset of [0, 3, 6]) bounds.expandByPoint(new THREE.Vector3().fromArray(positions, i + offset).applyMatrix4(matrix));
        return bounds;
      };
      const collisions: Array<{ partA: string; partB: string; overlapMm: number[] }> = [];
      if (!selected) for (let i = 0; i < auditObjects.length; i += 1) for (let j = i + 1; j < auditObjects.length; j += 1) {
        const a = boundsFor(auditObjects[i]); const b = boundsFor(auditObjects[j]);
        if (!a.isEmpty() && !b.isEmpty() && a.intersectsBox(b)) { const overlap = a.clone().intersect(b).getSize(new THREE.Vector3()); collisions.push({ partA: auditObjects[i].name, partB: auditObjects[j].name, overlapMm: overlap.toArray().map((value) => Number(value.toFixed(2))) }); }
      }
      const auditFacts = [`Mesures du maillage visible (${selected ? 'pièce sélectionnée' : 'scène'}): volume ${format(auditMetrics.volumeMm3 / 1000)} cm³, masse ${format(auditMetrics.massKg, 4)} kg, centre de gravité ${auditMetrics.centerOfMassMm.map((value) => format(value, 2)).join(', ')} mm, tenseur d’inertie ${JSON.stringify(auditMetrics.inertiaTensorKgMm2)} kg·mm².`, `${collisions.length} chevauchement(s) de boîtes englobantes (AABB) détecté(s); un chevauchement AABB est un candidat, pas une preuve triangle-triangle.`];
      const context = `\n\nFaits géométriques mesurés localement (ne pas surinterpréter) : ${JSON.stringify({ scope: selected ? 'selected-object' : 'entire-visible-scene', metrics: auditMetrics, objects: auditObjects.map((object) => ({ id: object.id, name: object.name, kind: object.kind, material: object.materialId, triangles: (geometries.get(object.id)?.length ?? 0) / 9 })), aabbCandidates: collisions })}. L’AABB est un filtre large; ne prétends pas avoir effectué une intersection exacte triangles/solides.`;
      let audited: CopilotResponse | null = null;
      try {
        const headers = await buildTransientProviderHeaders();
        const response = await fetch('/api/v1/si-cad/copilot', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers, 'X-Provider-Keys': providerKeysHeader() }, body: JSON.stringify({ prompt: `${query}${context}`, assemblyName: scene.name, parts: [], mates: [], providerPreference: aiEngine === 'huggingface' ? 'huggingface' : 'auto' }), signal: AbortSignal.timeout(25_000) });
        const json = await response.json(); const parsed = CadCopilotResponseSchema.safeParse(json); if (response.ok && parsed.success) audited = parsed.data;
      } catch { /* local measured audit remains available */ }
      audited ??= CadCopilotResponseSchema.parse({ ok: true, mode: 'deterministic-fallback', provider: 'audit local', data: { summary: `Audit géométrique local terminé sur ${auditObjects.length} pièce(s). Les volumes et propriétés de masse sont intégrés à partir des triangles actuellement chargés.`, confirmedFacts: auditFacts, assumptions: ['Volume exact uniquement si le maillage est fermé, orienté et sans auto-intersection.'], warnings: collisions.length ? collisions.slice(0, 10).map((hit) => `Candidat de collision AABB : ${hit.partA} / ${hit.partB}, chevauchement ${hit.overlapMm.join(' × ')} mm; inspection triangle/CSG requise.`) : ['Aucune collision AABB détectée; cela ne prouve pas l’absence de collision triangle-triangle.'], proposedOperations: [] } });
      audited = CadCopilotResponseSchema.parse({ ...audited, data: { ...audited.data, confirmedFacts: [...auditFacts, ...audited.data.confirmedFacts].slice(0, 10), warnings: [...(audited.data.warnings ?? []), ...(collisions.length ? ['Les intersections rapportées sont des candidats AABB; elles doivent être inspectées avant correction.'] : [])].slice(0, 10) } });
      setAiResponse(audited);
      setStatus(`Audit local exécuté · ${auditObjects.length} pièce(s) · ${collisions.length} candidat(s) de chevauchement AABB · les volumes/inerties proviennent des triangles chargés.`);
    } finally { setAiBusy(false); }
  };

  const applyProposal = (proposal: OperationProposal) => {
    const payload = proposal.payload;
    const kind = payload.kind === 'cylinder_shaft' ? 'cylinder' : payload.kind === 'extrude_box' ? 'box' : payload.kind === 'spur_gear' ? 'gear' : payload.kind === 'tube_bore' ? 'tube' : 'box';
    const dimensions = typeof payload.dimensions === 'object' && payload.dimensions ? payload.dimensions as Record<string, unknown> : {};
    const object = createCadObject(kind, proposal.title);
    object.parameters.width = Number(dimensions.width) || object.parameters.width;
    object.parameters.height = Number(dimensions.height) || object.parameters.height;
    object.parameters.depth = Number(dimensions.depth) || object.parameters.depth;
    object.parameters.radius = Number(dimensions.radius) || object.parameters.radius;
    object.parameters.innerRadius = Number(dimensions.innerRadius) || object.parameters.innerRadius;
    object.parameters.teeth = Number(dimensions.teeth) || object.parameters.teeth;
    object.parameters.moduleMm = Number(dimensions.moduleMm) || object.parameters.moduleMm;
    const position = Array.isArray(payload.position) ? payload.position : [scene.objects.length * 10, 0, 0];
    object.transform.position = [Number(position[0]) || 0, Number(position[1]) || 0, Number(position[2]) || 0];
    commitScene('Apply approved AI primitive', (current) => ({ ...current, objects: [...current.objects, object] }), object.id, 'server proposal · geometry evaluated locally');
    setSelectedId(object.id);
    setFitSequence((value) => value + 1);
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
            <button onClick={exportStl}><Download size={14} /> STL binary mesh</button>
            <button onClick={exportObjFile}><Download size={14} /> OBJ mesh</button>
            <button data-guide-id="guide-sicad-export" onClick={exportGlb}><Download size={14} /> GLB scene</button>
            <button onClick={() => void exportServerFormat('step_ap214')}><Download size={14} /> STEP AP214</button>
            <button onClick={() => void exportServerFormat('cadquery_py')}><FileDown size={14} /> CadQuery .py</button>
            <button onClick={exportBomCsv}><FileDown size={14} /> BOM · CSV</button>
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
                snapEnabled={snap} snapStep={snapStep} viewToken={viewToken} fitToken={fitSequence}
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
            assembly={assemblyProposal} autoBuild={autoBuild} onAutoBuildChange={setAutoBuild} engine={aiEngine} onEngineChange={setAiEngine}
            keys={providerKeys} onKeyChange={(provider, value) => setProviderKeys((current) => ({ ...current, [provider]: value }))}
            keyTestStatus={keyTestStatus} onTestKeys={(provider) => void testProviderKeys(provider)}
            onSaveKeys={() => { void saveByokProviderTokens(providerKeys).then(() => setKeyTestStatus('Coffre AES-GCM enregistré pour cette session.')).catch(() => setKeyTestStatus('Enregistrement du coffre impossible dans ce navigateur.')); }}
            image={aiImage} onImage={setAiImage} onRun={() => void constructWithCopilot()} onBuild={() => { if (assemblyProposal) void applyAssemblyProposal(assemblyProposal); }} onClose={() => setAiOpen(false)}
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

function AiDock({ mode, onModeChange, prompt, onPromptChange, busy, response, assembly, autoBuild, onAutoBuildChange, engine, onEngineChange, keys, onKeyChange, keyTestStatus, onTestKeys, onSaveKeys, image, onImage, onRun, onBuild, onClose }: {
  mode: AiMode; onModeChange: (mode: AiMode) => void; prompt: string; onPromptChange: (value: string) => void; busy: boolean; response: CopilotResponse | null;
  assembly: CadAssemblyProposal | null; autoBuild: boolean; onAutoBuildChange: (value: boolean) => void;
  engine: 'auto' | 'huggingface' | 'trellis' | 'multi'; onEngineChange: (value: 'auto' | 'huggingface' | 'trellis' | 'multi') => void;
  keys: Record<string, string>; onKeyChange: (provider: string, value: string) => void; keyTestStatus: string;
  onTestKeys: (provider: 'huggingface' | 'gemini' | 'openrouter' | 'groq' | 'openai') => void; onSaveKeys: () => void;
  image: File | null; onImage: (file: File | null) => void; onRun: () => void; onBuild: () => void; onClose: () => void;
}) {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [keysOpen, setKeysOpen] = useState(false);
  const secretProviders = [
    ['huggingface', 'HF_TOKEN'], ['gemini', 'GEMINI_API_KEY'], ['openrouter', 'OPENROUTER_API_KEY'], ['groq', 'GROQ_API_KEY'], ['openai', 'OPENAI_API_KEY'],
  ] as const;
  const assemblyEstimate = assembly ? estimateCadAssemblyMass(assembly) : null;
  return (
    <div className="sicad-ai-dock">
      <div className="sicad-panel-heading"><span><Sparkles size={13} /> AI CO-DESIGNER</span><button onClick={onClose} title="Close AI panel"><X size={14} /></button></div>
      <div className="sicad-ai-engine-row"><label>Moteur CAO<select aria-label="Moteur CAO IA" value={engine} onChange={(event) => onEngineChange(event.target.value as typeof engine)}><option value="auto">Auto CAD Smart-Router (HF + Multi-API)</option><option value="huggingface">Hugging Face Parametric CAD</option><option value="trellis">Hugging Face 3D · TRELLIS.2</option><option value="multi">Gemini / OpenRouter / Groq / OpenAI</option></select></label><button onClick={() => setKeysOpen(true)}><KeyRound size={12} /> Clés HF &amp; API</button></div>
      <div className="sicad-ai-mode-switch"><button className={mode === 'construct' ? 'active' : ''} onClick={() => onModeChange('construct')}><Plus size={12} /> Construct</button><button className={mode === 'audit' ? 'active' : ''} onClick={() => onModeChange('audit')}><Activity size={12} /> Audit selected / scene</button></div>
      <label className="sicad-field-label">{mode === 'audit' ? 'Engineering audit request' : 'Engineering part brief'}<textarea value={prompt} onChange={(event) => onPromptChange(event.target.value)} placeholder={mode === 'audit' ? 'Audit local des maillages, masse, inertie et candidats d’interférence…' : 'Ex. système de machine à laver, réducteur, pompe centrifuge, support moteur, châssis de rover…'} rows={5} maxLength={4000} /></label>
      {mode === 'construct' && <div className="sicad-ai-image-row"><input ref={imageInputRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(event) => { onImage(event.target.files?.[0] ?? null); event.currentTarget.value = ''; }} /><button onClick={() => imageInputRef.current?.click()}><ImagePlus size={13} /> + Croquis / Plan 2D → 3D</button>{image && <span title={image.name}>{image.name}<button aria-label="Retirer le croquis" onClick={() => onImage(null)}><X size={12} /></button></span>}</div>}
      <div className="sicad-ai-actions"><button className="sicad-ai-run" disabled={busy || (mode === 'construct' && prompt.trim().length < 2)} onClick={onRun}>{busy ? <LoaderCircle className="sicad-spin" size={14} /> : mode === 'audit' ? <Activity size={14} /> : <Sparkles size={14} />}{busy ? 'Analyse…' : mode === 'audit' ? 'Audit selected / scene' : 'Generate proposals'}</button>{mode === 'construct' && <label className="sicad-auto-build"><input type="checkbox" checked={autoBuild} onChange={(event) => onAutoBuildChange(event.target.checked)} />Auto-Build</label>}</div>
      {response && <div className="sicad-ai-results"><div className="sicad-ai-status"><span className={response.mode === 'live-ai' ? 'live' : 'local'}>{response.mode === 'live-ai' ? 'SERVER AI + CAD' : 'SYNTHÈSE CAO LOCALE'}</span>{response.provider && <small>{response.provider}</small>}</div><p>{response.data.summary}</p>{response.data.confirmedFacts?.map((item) => <small key={item} className="sicad-ai-assumption">Mesure / fait · {item}</small>)}{response.warning && <div className="sicad-ai-warning"><AlertTriangle size={13} />{response.warning}</div>}{response.data.assumptions?.map((item) => <small key={item} className="sicad-ai-assumption">Hypothèse · {item}</small>)}{response.data.warnings?.map((item) => <small key={item} className="sicad-ai-warning"><AlertTriangle size={12} />{item}</small>)}{assembly && <><div className="sicad-ai-assembly-summary"><b>{primitiveCount(assembly)} pièces · {assembly.operations.filter((operation) => operation.op === 'ADD_CONSTRAINT').length} contraintes</b><small>{assembly.name} · pièces paramétriques modifiables dans Scene/Features</small>{assemblyEstimate && <small>Masse estimée {assemblyEstimate.massKg.toFixed(2)} kg · centre de gravité indicatif ({assemblyEstimate.centerOfMassMm.map((value) => Math.round(value)).join(', ')} mm) · enveloppes primitives, à recalculer sur le maillage construit.</small>}{assembly.operations.filter((operation) => operation.op === 'ADD_PRIMITIVE').map((operation) => operation.op === 'ADD_PRIMITIVE' && <span key={operation.id}>{operation.name} · {operation.kind.replaceAll('_', ' ')} · {operation.dimensions.width ?? operation.dimensions.radius ?? '—'} × {operation.dimensions.height ?? '—'} × {operation.dimensions.depth ?? '—'} mm · {operation.material}</span>)}</div><button className="sicad-build-assembly" onClick={onBuild}><Boxes size={15} /> Construire l’assemblage dans la scène 3D ({primitiveCount(assembly)} pièces)</button></>}</div>}
      {keysOpen && <dialog open className="sicad-key-dialog"><div className="sicad-key-dialog-head"><div><b>Clés Hugging Face &amp; API</b><small>Chiffrement AES-GCM de session · transmis à SI-Studio seulement pour l’appel choisi.</small></div><button onClick={() => setKeysOpen(false)}><X size={14} /></button></div>{secretProviders.map(([id, label]) => <label key={id} className="sicad-key-input">{label}<div><input type="password" autoComplete="off" value={keys[id] ?? ''} onChange={(event) => onKeyChange(id, event.target.value)} placeholder="Coller le jeton…" /><button onClick={() => onTestKeys(id)}>{id === 'huggingface' ? 'Tester whoami-v2' : 'Tester API'}</button></div></label>)}<p aria-live="polite">{keyTestStatus || 'Les clés ne sont jamais renvoyées par le serveur.'}</p><button className="sicad-build-assembly" onClick={onSaveKeys}><KeyRound size={14} /> Enregistrer le coffre chiffré</button></dialog>}
      <div className="sicad-ai-footer"><span><ShieldCheck size={12} />Validation humaine recommandée</span><span>{mode === 'audit' ? 'Mesures locales réelles · candidats AABB non preuve triangle-triangle' : 'Synthèse locale disponible sans fournisseur; aucune dimension supposée n’est présentée comme mesurée.'}</span></div>
    </div>
  );
}
