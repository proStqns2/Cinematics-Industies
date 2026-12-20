import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { get as idbGet, set as idbSet } from 'idb-keyval';
import {
  Background, BackgroundVariant, Controls, Handle, MiniMap, Position, ReactFlow,
  type Connection, type Edge, type Node, type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Activity, Archive, ArrowDownToLine, ArrowUpFromLine, Box, Check, ChevronDown,
  ClipboardList, Code2, FilePlus2, FileText, GitBranch, Grid2X2, Layers3, Lock,
  Plus, Save, Search, ShieldCheck, Table2, Trash2, Undo2, Redo2, Waypoints,
  X, AlertTriangle, PanelLeftClose, PanelRightClose, TerminalSquare, RotateCcw,
} from 'lucide-react';
import {
  addElementToProject, createBlankProject, createMagicGridScaffold, DIAGRAMS,
  evaluateSafeExpression, MAGICGRID_CELLS, makeAnalysisRecord, makeElement, makeRelationship, makeRevision,
  newId, SysMLAdvancedProjectSchema, validateProject, WORKSPACE_AREAS,
  type SaAnalysisDefinition, type SaDiagramKind, type SaElement, type SaElementKind, type SaRelationKind,
  type SysMLAdvancedProject, type WorkspaceArea,
} from './model';
import './sysml-advanced.css';
import { PhysicsLab } from './physics-lab';
import { ProWorkstationShell } from '../../shared/ui/ProWorkstationShell';

const STORAGE_KEY = 'cinematics.sysml-advanced.projects.v1';
const INDEXED_DB_KEY = 'cinematics.sysml-advanced.projects.indexeddb.v1';
const ACTIVE_KEY = 'cinematics.sysml-advanced.active.v1';
const CONSOLE_KEY = 'cinematics.sysml-advanced.console.v1';
const areaSummaries: Record<WorkspaceArea, string> = {
  project: 'Gestion du projet vierge et structure MagicGrid.',
  model: 'Diagrammes reliés au dépôt sémantique du projet actif.',
  uml: 'Modèles UML séparés du métamodèle SysML.',
  engineering: 'Registre des vues d’ingénierie complémentaires.',
  requirements: 'Édition et contrôle local des exigences et liens.',
  behavior: 'Vues de comportement ; exécution fUML à implémenter.',
  physics: 'Calculs analytiques explicités ; pas de faux solveur numérique.',
  safety: 'FMEA, risques et relations conservés comme données du modèle.',
  interop: 'Export JSON canonique versionné, PlantUML et instantanés.',
};

function readActiveId(): string { try { return localStorage.getItem(ACTIVE_KEY) || ''; } catch { return ''; } }

function loadProjects(): SysMLAdvancedProject[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [createBlankProject()];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [createBlankProject()];
    const valid: SysMLAdvancedProject[] = [];
    for (const candidate of parsed) {
      try {
        valid.push(SysMLAdvancedProjectSchema.parse(candidate));
      } catch { /* ignore malformed or unsupported project records */ }
    }
    return valid.length ? valid : [createBlankProject()];
  } catch {
    return [createBlankProject()];
  }
}

type LogEntry = { id: string; time: string; level: 'info' | 'ok' | 'warn' | 'error'; text: string };
type SaNodeData = { element: SaElement; selectedId: string | null; onSelect: (id: string) => void };
type SaFlowNode = Node<SaNodeData>;

const EngineeringNode: React.FC<NodeProps<SaFlowNode>> = ({ id, data }) => {
  const { element, selectedId, onSelect } = data;
  const requirement = element.kind === 'requirement';
  const color = requirement ? '#38bdf8' : element.kind === 'constraint' ? '#c4b5fd' : '#27d3c2';
  return (
    <div onClick={() => onSelect(id)} className={`min-w-[180px] max-w-[250px] border bg-[#111720] shadow-xl ${selectedId === id ? 'border-[#00e6d0] ring-1 ring-[#00e6d0]/30' : 'border-[#293441]'}`}>
      <Handle type="target" position={Position.Left} className="!h-2 !w-2 !border-[#9aa8b7] !bg-[#0b0e14]" />
      <div className="flex items-center gap-2 border-b border-[#293441] px-3 py-2" style={{ borderLeft: `3px solid ${color}` }}>
        <span className="font-mono text-[9px] uppercase tracking-wider" style={{ color }}>{element.kind}</span>
        <span className="ml-auto font-mono text-[9px] text-slate-600">{String(element.properties.code ?? element.id.slice(0, 6))}</span>
      </div>
      <div className="px-3 py-2 text-[12px] font-medium text-slate-100">{element.name}</div>
      {requirement && <div className="px-3 pb-2 text-[10px] leading-4 text-slate-400">{String(element.properties.text || 'Texte d’exigence à renseigner.')}</div>}
      <Handle type="source" position={Position.Right} className="!h-2 !w-2 !border-[#00e6d0] !bg-[#0b0e14]" />
    </div>
  );
};

const nodeTypes = { saElement: EngineeringNode };
const DIAGRAM_RELATION: Record<SaDiagramKind, SaRelationKind> = {
  bdd: 'composition', ibd: 'connector', req: 'deriveReqt', par: 'binding', act: 'controlFlow',
  seq: 'association', stm: 'transition', uc: 'include', 'uml-class': 'association',
};
const DIAGRAM_RELATION_OPTIONS: Record<SaDiagramKind, SaRelationKind[]> = {
  bdd: ['composition', 'aggregation', 'generalization', 'dependency'],
  ibd: ['connector', 'itemFlow'],
  req: ['deriveReqt', 'satisfy', 'verify', 'refine', 'trace', 'allocate'],
  par: ['binding'], act: ['controlFlow', 'objectFlow'], seq: ['association'], stm: ['transition'],
  uc: ['association', 'include', 'extend', 'generalization'], 'uml-class': ['association', 'generalization', 'dependency'],
};

function buildPlantUml(project: SysMLAdvancedProject): string {
  const blocks = project.semantic.elements.filter((element) => element.kind === 'block' || element.kind === 'umlClass');
  const reqs = project.semantic.elements.filter((element) => element.kind === 'requirement');
  const lines = ['@startuml', `title ${project.name.replace(/[\r\n]/g, ' ')}`, 'hide empty members'];
  for (const block of blocks) lines.push(`class "${block.name.replace(/["]/g, '\\"')}" as ${safeAlias(block.id)} <<${block.kind}>>`);
  for (const req of reqs) lines.push(`note "${String(req.properties.text ?? '').replace(/[\r\n"]/g, ' ')}" as ${safeAlias(req.id)}`);
  for (const rel of project.semantic.relationships) {
    const src = project.semantic.elements.find((item) => item.id === rel.sourceId);
    const dst = project.semantic.elements.find((item) => item.id === rel.targetId);
    if (!src || !dst) continue;
    lines.push(`${safeAlias(src.id)} --> ${safeAlias(dst.id)} : ${rel.label || rel.kind}`);
  }
  lines.push('@enduml');
  return lines.join('\n');
}
function safeAlias(id: string): string { return `e_${id.replace(/[^a-z0-9]/gi, '').slice(0, 16)}`; }

export const SysMLAdvancedApp: React.FC = () => {
  const [projects, setProjects] = useState<SysMLAdvancedProject[]>(() => loadProjects());
  const initialProjectsRef = useRef(projects);
  const projectsRef = useRef(projects);
  projectsRef.current = projects;
  const [storageReady, setStorageReady] = useState(false);
  const [storageDriver, setStorageDriver] = useState<'indexeddb' | 'localStorage'>('indexeddb');
  const [activeProjectId, setActiveProjectId] = useState(readActiveId);
  const [activeArea, setActiveArea] = useState<WorkspaceArea>('project');
  const [diagram, setDiagram] = useState<SaDiagramKind>('bdd');
  const [relationOverride, setRelationOverride] = useState<SaRelationKind | ''>('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reuseElementId, setReuseElementId] = useState('');
  const [leftOpen, setLeftOpen] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 1280);
  const [rightOpen, setRightOpen] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 1536);
  const [drawer, setDrawer] = useState<'console' | 'plantuml' | null>('console');
  const [filter, setFilter] = useState('');
  const [logs, setLogs] = useState<LogEntry[]>(() => {
    try { return JSON.parse(localStorage.getItem(CONSOLE_KEY) || '[]') as LogEntry[]; } catch { return []; }
  });
  const [history, setHistory] = useState<SysMLAdvancedProject[]>([]);
  const [future, setFuture] = useState<SysMLAdvancedProject[]>([]);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [canvasNodes, setCanvasNodes] = useState<SaFlowNode[]>([]);
  const [plantUmlTab, setPlantUmlTab] = useState<'plantuml' | 'chat'>('plantuml');
  const [chatText, setChatText] = useState('');

  const activeProject = projects.find((project) => project.id === activeProjectId) ?? projects[0];
  const selected = activeProject?.semantic.elements.find((element) => element.id === selectedId) ?? null;
  const issues = useMemo(() => activeProject ? validateProject(activeProject) : [], [activeProject]);
  const filteredElements = useMemo(() => activeProject?.semantic.elements.filter((element) =>
    `${element.kind} ${element.name} ${String(element.properties.code ?? '')}`.toLowerCase().includes(filter.toLowerCase())) ?? [], [activeProject, filter]);

  useEffect(() => {
    if (!activeProjectId && projects[0]) setActiveProjectId(projects[0].id);
    if (activeProjectId && !projects.some((project) => project.id === activeProjectId) && projects[0]) setActiveProjectId(projects[0].id);
  }, [activeProjectId, projects]);

  // Hydrate the existing localStorage projects once, then migrate them to IndexedDB without blocking edits.
  useEffect(() => {
    let cancelled = false;
    const hydrate = async () => {
      try {
        const stored: unknown = await idbGet(INDEXED_DB_KEY);
        const valid: SysMLAdvancedProject[] = [];
        if (Array.isArray(stored)) {
          for (const candidate of stored) {
            try { valid.push(SysMLAdvancedProjectSchema.parse(candidate)); } catch { /* discard invalid records */ }
          }
        }
        const editedDuringHydration = projectsRef.current !== initialProjectsRef.current;
        const restored = valid.length && !editedDuringHydration ? valid : projectsRef.current;
        if (!valid.length || editedDuringHydration) await idbSet(INDEXED_DB_KEY, restored);
        if (cancelled) return;
        if (valid.length && !editedDuringHydration) setProjects(restored);
        setStorageDriver('indexeddb');
        setStorageReady(true);
      } catch {
        if (!cancelled) {
          setStorageDriver('localStorage');
          setStorageReady(true);
        }
      }
    };
    void hydrate();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!storageReady) return;
    try {
      if (activeProjectId) localStorage.setItem(ACTIVE_KEY, activeProjectId);
      if (storageDriver === 'localStorage') localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
    } catch {
      setSavedAt(null);
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (storageDriver === 'indexeddb') {
        void idbSet(INDEXED_DB_KEY, projects)
          .then(() => { if (!cancelled) setSavedAt(new Date().toISOString()); })
          .catch(() => {
            if (cancelled) return;
            setStorageDriver('localStorage');
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
              setSavedAt(new Date().toISOString());
            } catch { setSavedAt(null); }
          });
      } else {
        setSavedAt(new Date().toISOString());
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [projects, activeProjectId, storageReady, storageDriver]);
  useEffect(() => { try { localStorage.setItem(CONSOLE_KEY, JSON.stringify(logs.slice(-80))); } catch { /* console log is best effort */ } }, [logs]);

  const log = useCallback((text: string, level: LogEntry['level'] = 'info') => {
    setLogs((items) => [...items.slice(-79), { id: newId(), time: new Date().toLocaleTimeString(), level, text }]);
  }, []);
  const commit = useCallback((updater: (project: SysMLAdvancedProject) => SysMLAdvancedProject, entry?: string) => {
    if (!activeProject) return;
    const current = activeProject;
    const next = { ...updater(current), updatedAt: new Date().toISOString() };
    setHistory((past) => [...past.slice(-29), current]);
    setFuture([]);
    setProjects((list) => list.map((project) => project.id === current.id ? next : project));
    if (entry) log(entry, 'ok');
  }, [activeProject, log]);

  const addModelElement = useCallback((kind: SaElementKind, targetDiagram: SaDiagramKind = diagram) => {
    if (!activeProject) return;
    if (activeProject.views.find((view) => view.kind === targetDiagram)?.isComplete) { log('Diagramme verrouillé : déverrouillez-le avant d’ajouter un élément.', 'warn'); return; }
    const count = activeProject.semantic.elements.filter((element) => element.kind === kind).length + 1;
    const labels: Record<SaElementKind, string> = {
      block: 'NewBlock', part: 'newPart', port: 'newPort', requirement: 'New requirement', function: 'NewFunction',
      useCase: 'New use case', activity: 'NewActivity', state: 'NewState', valueProperty: 'newValue', constraint: 'NewConstraint',
      testCase: 'NewVerification', failureMode: 'NewFailureMode', hazard: 'NewHazard', umlClass: 'NewClass',
    };
    const props: Record<string, unknown> = kind === 'requirement'
      ? { code: `REQ-${String(count).padStart(4, '0')}`, text: '', verificationMethod: '', status: 'unverified' }
      : kind === 'port' ? { direction: 'inout', interfaceType: '', conjugated: false }
        : kind === 'valueProperty' ? { value: 0, unit: '1', quantityKind: '' }
          : kind === 'constraint' ? { expression: '', comparator: '<=', threshold: null }
            : kind === 'failureMode' ? { cause: '', localEffect: '', finalEffect: '', mitigation: '', severity: 1, occurrence: 1, detection: 1 }
              : {};
    const element = makeElement(kind, `${labels[kind]} ${count}`, props);
    commit((project) => addElementToProject(project, element, targetDiagram), `${kind} «${element.name}» ajouté au dépôt sémantique.`);
    setSelectedId(element.id);
  }, [activeProject, commit, diagram, log]);

  const updateElement = useCallback((id: string, patch: Partial<SaElement>) => {
    commit((project) => ({
      ...project,
      semantic: { ...project.semantic, elements: project.semantic.elements.map((element) => element.id === id
        ? { ...element, ...patch, properties: patch.properties ? { ...element.properties, ...patch.properties } : element.properties, updatedAt: new Date().toISOString() }
        : element) },
    }));
  }, [commit]);

  const createProject = (template: 'blank' | 'magicgrid') => {
    const title = window.prompt('Nom du projet SysML Advanced', template === 'magicgrid' ? 'New MagicGrid project' : 'Untitled engineering project');
    if (!title?.trim()) return;
    const project = template === 'magicgrid' ? createMagicGridScaffold(createBlankProject(title.trim())) : createBlankProject(title.trim());
    setProjects((items) => [...items, project]); setActiveProjectId(project.id); setActiveArea('project'); setSelectedId(null);
    log(template === 'magicgrid' ? 'Projet créé avec une structure de packages MagicGrid vide.' : 'Projet vierge créé sans diagrammes ni données fictives.', 'ok');
  };
  const checkpoint = (label = 'Manual checkpoint') => {
    if (!activeProject) return;
    commit((project) => makeRevision(project, label), `Instantané «${label}» enregistré (${activeProject.semantic.elements.length} éléments).`);
  };
  const duplicateProject = () => {
    if (!activeProject) return;
    const copy = structuredClone(activeProject);
    copy.id = newId(); copy.name = `${copy.name} copy`; copy.createdAt = new Date().toISOString(); copy.updatedAt = copy.createdAt; copy.revisions = [];
    setProjects((list) => [...list, copy]); setActiveProjectId(copy.id); log('Copie indépendante du projet créée.', 'ok');
  };
  const deleteProject = () => {
    if (!activeProject || !window.confirm(`Supprimer définitivement « ${activeProject.name} » de ce navigateur ?`)) return;
    const remaining = projects.filter((project) => project.id !== activeProject.id);
    setProjects(remaining.length ? remaining : [createBlankProject()]); setSelectedId(null); log('Projet supprimé du stockage local.', 'warn');
  };
  const setArchived = () => activeProject && commit((project) => ({ ...project, archived: !project.archived }), activeProject.archived ? 'Projet désarchivé.' : 'Projet archivé.');

  const addConnection = useCallback((connection: Connection) => {
    if (!connection.source || !connection.target || connection.source === connection.target) return;
    if (!activeProject) return;
    if (activeProject.views.find((view) => view.kind === diagram)?.isComplete) { log('Diagramme verrouillé : aucun lien ajouté.', 'warn'); return; }
    const source = activeProject.semantic.elements.find((element) => element.id === connection.source);
    const target = activeProject.semantic.elements.find((element) => element.id === connection.target);
    if (diagram === 'ibd') {
      if (source?.kind !== 'port' || target?.kind !== 'port') { log('Validation IBD : les connecteurs doivent relier deux ports typés.', 'error'); return; }
      const directionOf = (element: SaElement) => {
        const direction = String(element.properties.direction ?? 'inout');
        return element.properties.conjugated ? direction === 'in' ? 'out' : direction === 'out' ? 'in' : 'inout' : direction;
      };
      const sourceDirection = directionOf(source);
      const targetDirection = directionOf(target);
      if (!(sourceDirection === 'out' || sourceDirection === 'inout') || !(targetDirection === 'in' || targetDirection === 'inout')) {
        log(`Interface incompatible: ${source.name} (${sourceDirection}) ne peut pas alimenter ${target.name} (${targetDirection}).`, 'error'); return;
      }
      const sourceType = String(source.properties.interfaceType ?? '').trim();
      const targetType = String(target.properties.interfaceType ?? '').trim();
      if (sourceType && targetType && sourceType !== targetType) { log(`Interface incompatible: ${sourceType} ≠ ${targetType}.`, 'error'); return; }
    }
    const relationKind = relationOverride || DIAGRAM_RELATION[diagram];
    if (activeProject.semantic.relationships.some((item) => item.sourceId === connection.source && item.targetId === connection.target && item.kind === relationKind)) {
      log('Lien ignoré : cette relation existe déjà.', 'warn'); return;
    }
    const relation = makeRelationship(relationKind, connection.source, connection.target);
    commit((project) => ({ ...project, semantic: { ...project.semantic, relationships: [...project.semantic.relationships, relation] } }), `${relationKind} créé dans le modèle canonique.`);
  }, [activeProject, commit, diagram, log, relationOverride]);

  const addExistingToView = () => {
    if (!activeProject || !reuseElementId) return;
    const view = activeProject.views.find((candidate) => candidate.kind === diagram);
    if (view?.isComplete) { log('Diagramme verrouillé : aucune réutilisation ajoutée.', 'warn'); return; }
    if (view?.elementIds.includes(reuseElementId)) { log('Cet élément est déjà présent dans la vue.', 'warn'); return; }
    const element = activeProject.semantic.elements.find((candidate) => candidate.id === reuseElementId);
    if (!element) return;
    commit((project) => ({ ...project, views: project.views.map((candidate) => candidate.kind === diagram
      ? { ...candidate, elementIds: [...candidate.elementIds, element.id], positions: { ...candidate.positions, [element.id]: { x: 120 + candidate.elementIds.length % 4 * 230, y: 100 + Math.floor(candidate.elementIds.length / 4) * 145 } } }
      : candidate) }), `Élément existant «${element.name}» réutilisé dans ${diagram.toUpperCase()} sans duplication sémantique.`);
    setSelectedId(element.id);
    setReuseElementId('');
  };

  const flowNodes: SaFlowNode[] = useMemo(() => {
    if (!activeProject) return [];
    const view = activeProject.views.find((candidate) => candidate.kind === diagram);
    const allowed = new Set(view?.elementIds ?? []);
    return activeProject.semantic.elements.filter((element) => allowed.has(element.id)).map((element, index) => ({
      id: element.id,
      type: 'saElement',
      position: view?.positions[element.id] ?? { x: 100 + (index % 4) * 240, y: 80 + Math.floor(index / 4) * 150 },
      data: { element, selectedId, onSelect: setSelectedId },
    }));
  }, [activeProject, diagram, selectedId]);
  useEffect(() => { setCanvasNodes(flowNodes); }, [flowNodes]);
  const flowEdges: Edge[] = useMemo(() => activeProject?.semantic.relationships
    .filter((relationship) => flowNodes.some((node) => node.id === relationship.sourceId) && flowNodes.some((node) => node.id === relationship.targetId))
    .map((relationship) => ({ id: relationship.id, source: relationship.sourceId, target: relationship.targetId, label: relationship.label || relationship.kind, type: 'smoothstep', style: { stroke: relationship.kind === 'satisfy' ? '#34d399' : relationship.kind === 'verify' ? '#fbbf24' : '#60717f' }, labelStyle: { fill: '#94a3b8', fontSize: 10 } })) ?? [], [activeProject, flowNodes]);

  const area = activeArea;
  const isCanvasArea = area === 'model' || area === 'uml';
  const activeDiagramMeta = DIAGRAMS.find((item) => item.id === diagram)!;
  const plantuml = activeProject ? buildPlantUml(activeProject) : '';

  const handleNodeDragStop = useCallback((_event: MouseEvent | TouchEvent, node: SaFlowNode) => {
    commit((project) => ({ ...project, views: project.views.map((view) => view.kind === diagram
      ? { ...view, positions: { ...view.positions, [node.id]: node.position } }
      : view) }));
  }, [commit, diagram]);

  const exportProject = () => {
    if (!activeProject) return;
    const blob = new Blob([JSON.stringify(activeProject, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
    anchor.href = url; anchor.download = `${activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.sysml-advanced.json`; anchor.click(); URL.revokeObjectURL(url);
    log('Export du dépôt sémantique versionné terminé.', 'ok');
  };
  const importProject = async (file?: File) => {
    if (!file) return;
    try {
      const parsed = SysMLAdvancedProjectSchema.parse(JSON.parse(await file.text()));
      setProjects((list) => [...list, parsed]); setActiveProjectId(parsed.id); setSelectedId(null); log(`Import validé : ${parsed.name}.`, 'ok');
    } catch (error) { log(`Import refusé : ${error instanceof Error ? error.message : 'schéma invalide'}.`, 'error'); }
  };
  const runUndo = () => {
    const previous = history[history.length - 1];
    if (!previous || !activeProject) return;
    setFuture((items) => [...items, activeProject]); setHistory((items) => items.slice(0, -1));
    setProjects((items) => items.map((project) => project.id === activeProject.id ? previous : project)); log('Dernière modification annulée.', 'info');
  };
  const runRedo = () => {
    const next = future[future.length - 1];
    if (!next || !activeProject) return;
    setHistory((items) => [...items, activeProject]); setFuture((items) => items.slice(0, -1));
    setProjects((items) => items.map((project) => project.id === activeProject.id ? next : project)); log('Modification rétablie.', 'info');
  };

  useEffect(() => {
    const onWorkbenchShortcut = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select, [role="textbox"]'))) return;
      if (event.key === '[') {
        event.preventDefault();
        setLeftOpen((open) => !open);
      } else if (event.key === ']') {
        event.preventDefault();
        setRightOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onWorkbenchShortcut);
    return () => window.removeEventListener('keydown', onWorkbenchShortcut);
  }, []);

  const exportPlantUml = () => {
    const blob = new Blob([plantuml], { type: 'text/plain;charset=utf-8' }); const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'model.puml'; a.click(); URL.revokeObjectURL(url);
  };

  return (
    <ProWorkstationShell workstation="sysml-advanced" className="h-full min-h-0">
    <div className="sa-app h-full min-h-0 bg-[#0b0e14] text-slate-200" data-testid="sysml-advanced-app">
      <header className="flex h-12 items-center gap-3 border-b border-[#1e2633] bg-[#0b0e14] px-3">
        <div className="flex min-w-0 items-center gap-2"><span className="font-mono text-[10px] tracking-[.22em] text-[#27d3c2]">MBSE / 01</span><h1 className="truncate text-xs font-semibold tracking-wide text-slate-100">SYSML ADVANCED</h1></div>
        <span className="h-4 w-px bg-[#27303b]" />
        <select value={activeProject?.id ?? ''} onChange={(event) => { setActiveProjectId(event.target.value); setSelectedId(null); }} className="max-w-[220px] truncate border border-[#293441] bg-[#10161e] px-2 py-1 font-mono text-[10px] text-slate-200 outline-none" aria-label="Projet actif">
          {projects.map((project) => <option key={project.id} value={project.id}>{project.archived ? 'ARCHIVED · ' : ''}{project.name}</option>)}
        </select>
        <span className="hidden min-w-0 flex-1 truncate font-mono text-[9px] text-slate-500 xl:inline">{activeProject?.semantic.elements.length ?? 0} elements · {activeProject?.semantic.relationships.length ?? 0} relationships</span>
        <div className="ml-auto flex items-center gap-1">
          <button onClick={runUndo} disabled={!history.length} title="Undo" className="sa-icon-button"><Undo2 size={14} /></button>
          <button onClick={runRedo} disabled={!future.length} title="Redo" className="sa-icon-button"><Redo2 size={14} /></button>
          <button onClick={() => checkpoint()} title="Créer un instantané" className="sa-tool-button"><Save size={13} /> <span className="hidden sm:inline">Snapshot</span></button>
          <button onClick={exportProject} title="Exporter modèle JSON" className="sa-tool-button"><ArrowDownToLine size={13} /> <span className="hidden sm:inline">Export</span></button>
          <button onClick={() => setLeftOpen((open) => !open)} className="sa-icon-button" title="Explorer"><PanelLeftClose size={14} /></button>
          <button onClick={() => setRightOpen((open) => !open)} className="sa-icon-button" title="Inspecteur"><PanelRightClose size={14} /></button>
          <button onClick={() => setDrawer((current) => current === 'console' ? 'plantuml' : 'console')} className="sa-icon-button" title="Console / PlantUML"><TerminalSquare size={14} /></button>
        </div>
      </header>

      <div className="flex h-10 shrink-0 items-stretch overflow-x-auto border-b border-[#1e2633] bg-[#10141b] px-2">
        {WORKSPACE_AREAS.map((item) => <button key={item.id} onClick={() => setActiveArea(item.id)} className={`sa-area-tab ${area === item.id ? 'is-active' : ''}`}><span>{item.short}</span>{item.label}</button>)}
      </div>
      <div className="relative flex h-[calc(100%-5.5rem)] min-h-0">
        {leftOpen && <aside className="absolute inset-y-0 left-0 z-20 flex w-[min(16rem,42vw)] shrink-0 flex-col border-r border-[#1e2633] bg-[#0e131a] shadow-2xl xl:static xl:z-auto xl:w-56 xl:shadow-none">
          <div className="flex h-9 items-center justify-between border-b border-[#1e2633] px-3 font-mono text-[9px] uppercase tracking-[.16em] text-slate-400"><span>Model Explorer</span><button onClick={() => setLeftOpen(false)} className="text-slate-500 hover:text-white"><X size={13} /></button></div>
          <div className="flex gap-1 p-2"><button className="sa-mini-button" onClick={() => createProject('blank')}><FilePlus2 size={12} /> Blank</button><button className="sa-mini-button" onClick={() => createProject('magicgrid')}><Grid2X2 size={12} /> MagicGrid</button></div>
          <label className="mx-2 flex items-center gap-1.5 border border-[#26303a] bg-[#0b0e14] px-2 py-1"><Search size={12} className="text-slate-500" /><input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filter model" className="w-full bg-transparent font-mono text-[10px] text-white outline-none" /></label>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
            <div className="mt-3 flex items-center gap-2 px-1 text-[9px] font-semibold uppercase tracking-[.14em] text-[#24cbbb]"><Layers3 size={12} /> Packages</div>
            {activeProject?.semantic.packages.map((pkg) => <div key={pkg.id} className="mt-1 truncate border-l border-[#31515a] py-1 pl-3 font-mono text-[10px] text-slate-400" title={pkg.name}>{pkg.name}</div>)}
            {!activeProject?.semantic.packages.length && <p className="px-1 py-2 text-[10px] text-slate-600">No package. Scaffold via MagicGrid.</p>}
            <div className="mt-4 flex items-center justify-between px-1 text-[9px] font-semibold uppercase tracking-[.14em] text-[#24cbbb]"><span className="flex items-center gap-2"><Box size={12} /> Elements</span><span className="text-slate-600">{filteredElements.length}</span></div>
            {filteredElements.map((element) => <button key={element.id} onClick={() => { setSelectedId(element.id); setActiveArea(element.kind === 'requirement' ? 'requirements' : element.kind === 'umlClass' ? 'uml' : 'model'); if (element.kind === 'requirement') setDiagram('req'); else if (element.kind === 'umlClass') setDiagram('uml-class'); else setDiagram('bdd'); setRelationOverride(''); }} className={`mt-1 flex w-full items-center gap-2 border-l py-1.5 pl-2 text-left text-[10px] ${selectedId === element.id ? 'border-[#27d3c2] bg-[#17242a] text-white' : 'border-transparent text-slate-400 hover:bg-[#151c24] hover:text-slate-200'}`}><span className="font-mono text-[8px] uppercase text-slate-600">{element.kind.slice(0, 3)}</span><span className="truncate">{element.name}</span></button>)}
            {!filteredElements.length && <p className="px-1 py-2 text-[10px] text-slate-600">Model empty. Use toolbar to add elements.</p>}
          </div>
          <div className="border-t border-[#1e2633] p-2"><div className="flex items-center gap-2 font-mono text-[9px] text-slate-500"><span className={`h-1.5 w-1.5 ${savedAt ? 'bg-emerald-400' : 'bg-amber-400'}`} />{savedAt ? `BROWSER SAVED ${new Date(savedAt).toLocaleTimeString()}` : 'SAVE UNAVAILABLE / SAVING…'}</div><div className="mt-1 text-[9px] text-slate-600">No cloud sync configured</div></div>
        </aside>}

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex min-h-10 shrink-0 items-center gap-2 border-b border-[#1e2633] bg-[#0d1218] px-3">
            <span className="mr-1 font-mono text-[9px] uppercase tracking-[.14em] text-slate-500">{areaSummaries[area]}</span>
            {isCanvasArea && <>
              <span className="h-4 w-px bg-[#293441]" />
              <div className="flex gap-0.5 overflow-x-auto">{DIAGRAMS.filter((entry) => area === 'uml' ? entry.standard === 'UML 2.x' : entry.standard === 'SysML v1.6').map((entry) => <button key={entry.id} onClick={() => { setDiagram(entry.id); setRelationOverride(''); setSelectedId(null); }} className={`sa-diagram-tab ${diagram === entry.id ? 'is-active' : ''}`}>{entry.label}</button>)}</div>
              <div className="ml-auto flex items-center gap-1">
                <button className="sa-tool-button" onClick={() => addModelElement(diagram === 'uml-class' ? 'umlClass' : diagram === 'req' ? 'requirement' : diagram === 'act' ? 'activity' : diagram === 'stm' ? 'state' : diagram === 'uc' ? 'useCase' : diagram === 'par' ? 'constraint' : 'block')}><Plus size={12} /> Add {diagram === 'req' ? 'requirement' : diagram === 'uml-class' ? 'class' : 'element'}</button>
                {diagram === 'bdd' || diagram === 'ibd' ? <button className="sa-tool-button" onClick={() => addModelElement('port', diagram)}>Port</button> : null}
                {diagram === 'bdd' || diagram === 'ibd' || diagram === 'req' ? <>
                  <select value={reuseElementId} onChange={(event) => setReuseElementId(event.target.value)} className="max-w-[130px] border border-[#293441] bg-[#111720] px-1.5 py-1 font-mono text-[9px] text-slate-400" aria-label="Reuse existing model element">
                    <option value="">Reuse existing…</option>
                    {activeProject?.semantic.elements.filter((element) => !activeProject.views.find((view) => view.kind === diagram)?.elementIds.includes(element.id)).map((element) => <option key={element.id} value={element.id}>{element.name} · {element.kind}</option>)}
                  </select>
                  <button className="sa-tool-button" disabled={!reuseElementId} onClick={addExistingToView}><Plus size={12} /> Reuse</button>
                </> : null}
                <select value={relationOverride || DIAGRAM_RELATION[diagram]} onChange={(event) => setRelationOverride(event.target.value as SaRelationKind)} className="max-w-[105px] border border-[#293441] bg-[#111720] px-1.5 py-1 font-mono text-[9px] text-slate-400" aria-label="Relationship type">
                  {DIAGRAM_RELATION_OPTIONS[diagram].map((kind) => <option key={kind} value={kind}>{kind}</option>)}
                </select>
                {activeProject?.views.find((view) => view.kind === diagram)?.isComplete
                  ? <button className="sa-tool-button" onClick={() => commit((project) => ({ ...project, views: project.views.map((view) => view.kind === diagram ? { ...view, isComplete: false } : view) }), 'Diagram unlocked.') }><Lock size={12} /> Locked</button>
                  : <button className="sa-tool-button" onClick={() => commit((project) => ({ ...project, views: project.views.map((view) => view.kind === diagram ? { ...view, isComplete: true } : view) }), 'Diagram layout marked complete.') }><Check size={12} /> Mark complete</button>}
              </div>
            </>}
          </div>

          <div className="flex min-h-0 flex-1">
            <section className="relative min-w-0 flex-1 overflow-hidden">
              {isCanvasArea && <>
                <div className="absolute left-3 top-3 z-10 border border-[#283441] bg-[#0b0e14]/90 px-2 py-1 font-mono text-[9px] text-slate-500">{activeDiagramMeta.standard} · {activeDiagramMeta.label} · canonical model</div>
                <ReactFlow
                  nodes={canvasNodes} edges={flowEdges} nodeTypes={nodeTypes} fitView
                  nodesDraggable={!activeProject?.views.find((view) => view.kind === diagram)?.isComplete}
                  onNodeClick={(_event, node) => setSelectedId(node.id)}
                  onNodeDragStop={handleNodeDragStop}
                  onConnect={addConnection}
                  onEdgesChange={() => undefined}
                  onNodesChange={(changes) => setCanvasNodes((current) => changes.applyTo(current))}
                  onPaneClick={() => setSelectedId(null)}
                  proOptions={{ hideAttribution: true }}
                  className="sa-flow"
                >
                  <Background variant={BackgroundVariant.Dots} gap={18} size={1} color="#35414e" />
                  <Controls showInteractive={false} />
                  <MiniMap nodeColor={(node) => (node.data as SaNodeData).element.kind === 'requirement' ? '#38bdf8' : '#21b8ab'} maskColor="rgba(6,10,15,.7)" />
                </ReactFlow>
                {!flowNodes.length && <div className="pointer-events-none absolute inset-0 z-[5] flex items-center justify-center"><div className="border border-dashed border-[#33414f] bg-[#0c1118]/95 px-6 py-5 text-center"><div className="font-mono text-[10px] tracking-[.18em] text-[#36cfc3]">EMPTY MODEL VIEW</div><p className="mt-2 max-w-sm text-xs text-slate-400">Aucun diagramme de démonstration n’a été chargé. Ajoutez un élément depuis la barre d’outils, puis reliez ses poignées.</p></div></div>}
              </>}

              {area === 'project' && activeProject && <div className="h-full overflow-auto p-5 lg:p-7">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#202a35] pb-4"><div><div className="font-mono text-[9px] tracking-[.18em] text-[#27d3c2]">PROJECT CENTER / MAGICGRID 2E</div><input value={activeProject.name} onChange={(event) => commit((project) => ({ ...project, name: event.target.value.slice(0, 160) }))} className="mt-2 w-full max-w-xl border-0 border-b border-transparent bg-transparent text-xl font-semibold text-white outline-none focus:border-[#27d3c2]" aria-label="Project name" /><p className="mt-1 text-[11px] text-slate-500">Blank by default · packages and artifacts share the versioned repository.</p></div><div className="flex flex-wrap gap-1.5"><button className="sa-tool-button" onClick={() => createProject('blank')}><FilePlus2 size={13} /> Blank project</button><button className="sa-tool-button" onClick={() => createProject('magicgrid')}><Grid2X2 size={13} /> MagicGrid template</button><button className="sa-tool-button" onClick={duplicateProject}><Layers3 size={13} /> Duplicate</button><button className="sa-tool-button" onClick={setArchived}><Archive size={13} /> {activeProject.archived ? 'Unarchive' : 'Archive'}</button><button className="sa-tool-button text-rose-300" onClick={deleteProject}><Trash2 size={13} /> Delete</button></div></div>
                <div className="grid gap-3 py-4 sm:grid-cols-3"><Metric label="Model elements" value={activeProject.semantic.elements.length} /><Metric label="Relationships" value={activeProject.semantic.relationships.length} /><Metric label="Saved revisions" value={activeProject.revisions.length} /></div>
                <div className="mb-2 flex items-center justify-between"><h2 className="font-mono text-[10px] uppercase tracking-[.16em] text-slate-400">Lifecycle / artifact coverage</h2><button className="sa-tool-button" onClick={() => commit((project) => createMagicGridScaffold(project), 'MagicGrid package scaffold created.')}>Scaffold packages</button></div>
                <div className="grid gap-2 md:grid-cols-2 2xl:grid-cols-3">{MAGICGRID_CELLS.map((cell) => {
                  const pkg = activeProject.semantic.packages.find((item) => item.level === cell.perspective);
                  const artifactsPresent = activeProject.semantic.elements.filter((element) => element.packageId === pkg?.id).length;
                  return <div key={cell.perspective} className="border border-[#202b36] bg-[#10161e] p-3"><div className="flex items-center justify-between border-b border-[#202b36] pb-2"><div><span className="block font-mono text-[9px] uppercase tracking-wider text-[#4ccfc2]">{cell.domain}</span><h3 className="mt-1 text-xs font-semibold text-slate-100">{cell.perspective}</h3></div><span className={`font-mono text-[10px] ${artifactsPresent ? 'text-emerald-300' : 'text-slate-600'}`}>{artifactsPresent}/{cell.artifacts.length}</span></div><div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1">{cell.artifacts.map((artifact) => <div key={artifact} className="flex items-center gap-1.5 text-[10px] text-slate-500"><span className={`h-1 w-1 ${artifactsPresent ? 'bg-emerald-400' : 'bg-[#34414d]'}`} />{artifact}</div>)}</div></div>;
                })}</div>
                <p className="mt-4 border-l-2 border-amber-400/60 bg-amber-400/[.04] px-3 py-2 text-[10px] leading-5 text-slate-500">Coverage counts project elements assigned to a cell package; it does not infer an artifact merely from an empty cell.</p>
              </div>}

              {area === 'requirements' && activeProject && <div className="h-full overflow-auto p-4 lg:p-6"><div className="flex items-center justify-between border-b border-[#202a35] pb-3"><div><div className="font-mono text-[9px] tracking-[.16em] text-sky-300">REQUIREMENTS / TRACEABILITY</div><h2 className="mt-1 text-sm font-semibold">Requirement table</h2></div><button className="sa-tool-button" onClick={() => { setDiagram('req'); addModelElement('requirement', 'req'); }}><Plus size={13} /> Requirement</button></div><div className="mt-3 flex items-center gap-2 border border-[#202a35] bg-[#111720] px-3 py-2 text-[10px]"><ClipboardList size={14} className="text-sky-300" />{issues.filter((issue) => issue.includes('exigence') || issue.includes('shall')).length} local quality findings · linter heuristics are language-sensitive</div><div className="mt-3 overflow-x-auto border border-[#202a35]"><table className="w-full min-w-[720px] border-collapse text-left text-[10px]"><thead className="bg-[#131a23] font-mono uppercase tracking-wider text-slate-500"><tr><th className="p-2">ID</th><th className="p-2">Name / Statement</th><th className="p-2">Method</th><th className="p-2">Links</th><th className="p-2">Status</th></tr></thead><tbody>{activeProject.semantic.elements.filter((element) => element.kind === 'requirement').map((req) => <tr key={req.id} className="border-t border-[#202a35]"><td className="p-2 font-mono text-sky-300">{String(req.properties.code ?? '')}</td><td className="p-2"><input value={String(req.properties.text ?? '')} onChange={(event) => updateElement(req.id, { properties: { text: event.target.value } })} placeholder="The system shall ..." className="w-full min-w-[260px] border-b border-transparent bg-transparent py-1 text-slate-200 outline-none focus:border-sky-400" /><div className="font-mono text-[9px] text-slate-600">{req.name}</div></td><td className="p-2"><select value={String(req.properties.verificationMethod ?? '')} onChange={(event) => updateElement(req.id, { properties: { verificationMethod: event.target.value } })} className="border border-[#2b3541] bg-[#0b0e14] p-1 text-slate-300"><option value="">Not set</option><option>Test</option><option>Analysis</option><option>Inspection</option><option>Demonstration</option></select></td><td className="p-2 font-mono text-slate-400">{activeProject.semantic.relationships.filter((link) => link.sourceId === req.id || link.targetId === req.id).length}</td><td className="p-2"><span className="text-amber-300">{issues.some((issue) => issue.startsWith(req.name)) ? 'Review' : 'Draft'}</span></td></tr>)}{!activeProject.semantic.elements.some((element) => element.kind === 'requirement') && <tr><td colSpan={5} className="p-8 text-center text-slate-600">No requirements in this project. Create one to begin a real trace.</td></tr>}</tbody></table></div><div className="mt-4 grid gap-1">{issues.map((issue, index) => <div key={`${issue}-${index}`} className="flex items-start gap-2 border-l border-amber-500/70 px-2 py-1 font-mono text-[9px] text-amber-200/80"><AlertTriangle size={11} />{issue}</div>)}</div></div>}

              {area === 'physics' && activeProject && <PhysicsLab
                recentJobs={activeProject.executionJobs}
                requirements={activeProject.semantic.elements.filter((element) => element.kind === 'requirement')}
                onRun={(kind, name, inputs, outputs, formula, logs) => {
                  const { analysis, job } = makeAnalysisRecord(kind, name, inputs, outputs, formula, logs);
                  const runElement = makeElement('testCase', `${name} · ${activeProject.executionJobs.length + 1}`, { method: 'Calcul analytique', verdict: String(outputs.verdict ?? 'computed'), analysisId: analysis.id, jobId: job.id, outputs });
                  const linkedId = typeof inputs.linkedRequirementId === 'string' ? inputs.linkedRequirementId : '';
                  commit((project) => {
                    const withRunNode = addElementToProject(project, runElement, 'req');
                    return {
                      ...withRunNode,
                      analyses: [...withRunNode.analyses, analysis],
                      executionJobs: [...withRunNode.executionJobs, job],
                      semantic: {
                        ...withRunNode.semantic,
                        relationships: linkedId && withRunNode.semantic.elements.some((element) => element.id === linkedId)
                          ? [...withRunNode.semantic.relationships, makeRelationship('verify', runElement.id, linkedId, 'Analytic evidence')]
                          : withRunNode.semantic.relationships,
                      },
                    };
                  }, `${name} terminé avec le moteur ${job.engine}; résultats et logs enregistrés${linkedId ? ' avec une relation verify' : ''}.`);
                }}
                onOpenPar={() => { setActiveArea('model'); setDiagram('par'); }}
              />}


              {area === 'interop' && activeProject && <div className="h-full overflow-auto p-4 lg:p-6"><div className="font-mono text-[9px] tracking-[.16em] text-[#27d3c2]">INTEROPERABILITY</div><h2 className="mt-1 text-sm font-semibold">Versioned model exchange</h2><p className="mt-2 max-w-3xl text-[11px] leading-5 text-slate-500">JSON round-trip is schema-validated. PlantUML is currently a generated, read-only projection; bidirectional parsing and ReqIF/XMI mappings are not implemented in this initial increment.</p><div className="mt-4 flex flex-wrap gap-2"><button className="sa-tool-button" onClick={exportProject}><ArrowDownToLine size={13} /> Export canonical JSON</button><label className="sa-tool-button cursor-pointer"><ArrowUpFromLine size={13} /> Import JSON<input type="file" accept="application/json,.json" className="hidden" onChange={(event) => void importProject(event.target.files?.[0])} /></label><button className="sa-tool-button" onClick={exportPlantUml}><Code2 size={13} /> Export PlantUML</button><button className="sa-tool-button" onClick={() => checkpoint()}><Save size={13} /> Revision snapshot</button></div><div className="mt-4 grid gap-2 md:grid-cols-2"><div className="border border-[#26303b] bg-[#10161e] p-3"><div className="font-mono text-[9px] uppercase tracking-wider text-slate-500">Schema</div><div className="mt-1 text-xs text-slate-200">SysML Advanced JSON v1</div><div className="mt-1 font-mono text-[9px] text-slate-600">UUID identities · semantic graph + view layout + revision history</div></div><div className="border border-[#26303b] bg-[#10161e] p-3"><div className="font-mono text-[9px] uppercase tracking-wider text-slate-500">Persisted locally</div><div className="mt-1 text-xs text-slate-200">{activeProject.revisions.length} snapshots · autosave enabled</div><div className="mt-1 font-mono text-[9px] text-slate-600">Browser localStorage for this first increment; no cloud writes.</div></div></div></div>}

              {(area === 'engineering' || area === 'behavior' || area === 'safety') && <div className="h-full overflow-auto p-4 lg:p-6"><div className="font-mono text-[9px] tracking-[.16em] text-[#27d3c2]">{WORKSPACE_AREAS.find((item) => item.id === area)?.label.toUpperCase()}</div><h2 className="mt-1 text-sm font-semibold">Independent workspace module</h2><p className="mt-2 max-w-3xl text-[11px] leading-5 text-slate-500">This module is registered in the SysML Advanced shell and uses the same project repository. The specific diagram registry, executable fUML engine, and formal safety analyses are not claimed as implemented in this first increment.</p>{area === 'safety' && <div className="mt-4 max-w-3xl border border-[#26303b] bg-[#10161e] p-3"><div className="flex items-center gap-2 text-xs text-slate-200"><ShieldCheck size={14} className="text-amber-300" />Safety elements live in the canonical graph</div><div className="mt-3 flex gap-2"><button className="sa-tool-button" onClick={() => addModelElement('failureMode', 'bdd')}><Plus size={13} /> Failure mode</button><button className="sa-tool-button" onClick={() => addModelElement('hazard', 'bdd')}><Plus size={13} /> Hazard</button></div>{activeProject?.semantic.elements.filter((element) => element.kind === 'failureMode' || element.kind === 'hazard').map((element) => <div key={element.id} className="mt-2 border-t border-[#27323e] pt-2 text-[10px] text-slate-300">{element.kind} · {element.name} · mitigation: {String(element.properties.mitigation ?? 'not recorded')}</div>)}</div>}{area === 'engineering' && <div className="mt-4 grid max-w-4xl gap-2 md:grid-cols-2">{['FFBD · Functional Flow Block Diagram', 'PFD · Process Flow Diagram', 'DFD · Data Flow Diagram', 'Logical / Physical / SoS Architecture', 'Control-system block diagram', 'Electrical / Mechanical system view', 'ER / CRUD matrix', 'Engineering mind map'].map((name) => <button key={name} className="border border-[#25303b] bg-[#10161e] p-3 text-left text-[10px] text-slate-400 hover:border-[#27d3c2]/50 hover:text-slate-100" onClick={() => { setActiveArea('model'); setDiagram('bdd'); }}>{name}<span className="ml-2 font-mono text-[8px] text-slate-600">REGISTRY ENTRY · BDD canvas foundation</span></button>)}</div>}</div>}

              {area === 'model' && diagram === 'par' && <div className="pointer-events-none absolute bottom-3 left-3 z-10 border border-violet-400/20 bg-[#0b0e14]/95 px-2 py-1 font-mono text-[9px] text-violet-200">Equation evaluation is available in Physics & Parametric Lab; PAR model elements share the repository.</div>}
              {area === 'uml' && <div className="pointer-events-none absolute bottom-3 left-3 z-10 border border-indigo-400/20 bg-[#0b0e14]/95 px-2 py-1 font-mono text-[9px] text-indigo-200">UML 2.x · independent element types; only Class view is implemented in this increment.</div>}
            </section>

            {rightOpen && <aside className="absolute inset-y-0 right-0 z-20 flex w-[min(270px,82vw)] shrink-0 flex-col border-l border-[#1e2633] bg-[#0e131a] shadow-2xl 2xl:static 2xl:z-auto 2xl:w-[270px] 2xl:shadow-none"><div className="flex h-9 items-center justify-between border-b border-[#1e2633] px-3 font-mono text-[9px] uppercase tracking-[.16em] text-slate-400"><span>Specification / Properties</span><button onClick={() => setRightOpen(false)} className="text-slate-500 hover:text-white"><X size={13} /></button></div>{selected ? <div className="min-h-0 flex-1 overflow-auto p-3"><div className="mb-3 flex items-center gap-2"><span className="border border-[#35545a] px-1.5 py-0.5 font-mono text-[9px] uppercase text-[#39d4c5]">{selected.kind}</span><span className="font-mono text-[9px] text-slate-600">{selected.id.slice(0, 8)}</span></div><label className="sa-field-label">Name<input value={selected.name} onChange={(event) => updateElement(selected.id, { name: event.target.value })} className="sa-field-input" /></label><label className="sa-field-label">Description<textarea value={selected.description} onChange={(event) => updateElement(selected.id, { description: event.target.value })} className="sa-field-input min-h-20 resize-y" /></label>{selected.kind === 'requirement' && <label className="sa-field-label">Requirement text<textarea value={String(selected.properties.text ?? '')} onChange={(event) => updateElement(selected.id, { properties: { text: event.target.value } })} className="sa-field-input min-h-28 resize-y" placeholder="The system shall ..." /></label>}{selected.kind === 'port' && <><label className="sa-field-label">Direction<select value={String(selected.properties.direction ?? 'inout')} onChange={(event) => updateElement(selected.id, { properties: { direction: event.target.value } })} className="sa-field-input"><option>in</option><option>out</option><option>inout</option></select></label><label className="sa-field-label">Interface type<input value={String(selected.properties.interfaceType ?? '')} onChange={(event) => updateElement(selected.id, { properties: { interfaceType: event.target.value } })} className="sa-field-input" /></label><label className="mt-3 flex items-center gap-2 text-[10px] text-slate-400"><input type="checkbox" checked={Boolean(selected.properties.conjugated)} onChange={(event) => updateElement(selected.id, { properties: { conjugated: event.target.checked } })} />Conjugated port</label></>}{selected.kind === 'valueProperty' && <><label className="sa-field-label">Value<input type="number" value={Number(selected.properties.value ?? 0)} onChange={(event) => updateElement(selected.id, { properties: { value: Number(event.target.value) } })} className="sa-field-input" /></label><label className="sa-field-label">Unit<input value={String(selected.properties.unit ?? '1')} onChange={(event) => updateElement(selected.id, { properties: { unit: event.target.value } })} className="sa-field-input" /></label></>}{selected.kind === 'constraint' && <label className="sa-field-label">Expression<input value={String(selected.properties.expression ?? '')} onChange={(event) => updateElement(selected.id, { properties: { expression: event.target.value } })} className="sa-field-input" /></label>}<label className="sa-field-label">Package<select value={selected.packageId ?? ''} onChange={(event) => updateElement(selected.id, { packageId: event.target.value || null })} className="sa-field-input"><option value="">No package</option>{activeProject?.semantic.packages.map((pkg) => <option key={pkg.id} value={pkg.id}>{pkg.name} / {pkg.level}</option>)}</select></label><button className="sa-tool-button mt-3 w-full justify-center" onClick={() => { commit((project) => ({ ...project, views: project.views.map((view) => view.kind === diagram ? { ...view, elementIds: view.elementIds.filter((id) => id !== selected.id) } : view) }), `${selected.name} retiré de ${diagram.toUpperCase()} ; l’élément sémantique est conservé.`); setSelectedId(null); }}>Remove from this diagram</button><button className="sa-tool-button mt-2 w-full justify-center text-rose-300" onClick={() => { if (!window.confirm(`Remove ${selected.name} from the model?`)) return; commit((project) => ({ ...project, semantic: { ...project.semantic, elements: project.semantic.elements.filter((item) => item.id !== selected.id), relationships: project.semantic.relationships.filter((relation) => relation.sourceId !== selected.id && relation.targetId !== selected.id) }, views: project.views.map((view) => ({ ...view, elementIds: view.elementIds.filter((id) => id !== selected.id) })) }), `${selected.name} removed from the model.`); setSelectedId(null); }}><Trash2 size={12} /> Delete from model</button></div> : <div className="p-3 text-[10px] leading-5 text-slate-600">Select a model element to inspect its specification. Diagram positions are presentation data; identity and relationships belong to the semantic model.</div>}<div className="border-t border-[#1e2633] p-3"><div className="mb-2 font-mono text-[9px] uppercase tracking-wider text-slate-500">Relationships</div>{activeProject?.semantic.relationships.filter((relation) => relation.sourceId === selected?.id || relation.targetId === selected?.id).map((relation) => <div key={relation.id} className="mb-1 border-l border-[#33515b] pl-2 text-[9px] text-slate-400">{relation.kind} → {activeProject.semantic.elements.find((item) => item.id === (relation.sourceId === selected?.id ? relation.targetId : relation.sourceId))?.name}</div>)}</div></aside>}
          </div>

          {drawer && <div className="flex h-[145px] shrink-0 flex-col border-t border-[#1e2633] bg-[#0b1016]"><div className="flex h-8 shrink-0 items-center gap-2 border-b border-[#1e2633] px-3"><button onClick={() => setDrawer('console')} className={`sa-drawer-tab ${drawer === 'console' ? 'is-active' : ''}`}><TerminalSquare size={12} /> Engineering Console</button><button onClick={() => setDrawer('plantuml')} className={`sa-drawer-tab ${drawer === 'plantuml' ? 'is-active' : ''}`}><Code2 size={12} /> PlantUML / Copilot</button><button className="ml-auto text-slate-500 hover:text-white" onClick={() => setDrawer(null)}><X size={13} /></button></div>{drawer === 'console' ? <div className="min-h-0 flex-1 overflow-auto px-3 py-2 font-mono text-[9px]">{logs.slice(-14).reverse().map((entry) => <div key={entry.id} className="mb-1 flex gap-2"><span className="text-slate-600">{entry.time}</span><span className={entry.level === 'error' ? 'text-rose-300' : entry.level === 'warn' ? 'text-amber-300' : entry.level === 'ok' ? 'text-emerald-300' : 'text-slate-300'}>{entry.text}</span></div>)}{!logs.length && <div className="text-slate-600">No execution events recorded.</div>}</div> : <div className="flex min-h-0 flex-1"><div className="flex w-[140px] shrink-0 flex-col border-r border-[#1e2633] p-2"><button onClick={() => setPlantUmlTab('plantuml')} className={`sa-mini-button ${plantUmlTab === 'plantuml' ? 'is-active' : ''}`}><Code2 size={11} /> PlantUML View</button><button onClick={() => setPlantUmlTab('chat')} className={`sa-mini-button ${plantUmlTab === 'chat' ? 'is-active' : ''}`}><Activity size={11} /> Chat Copilot</button></div>{plantUmlTab === 'plantuml' ? <><pre className="min-w-0 flex-1 overflow-auto p-2 font-mono text-[9px] leading-4 text-slate-300">{plantuml}</pre><button className="sa-tool-button m-2 self-start" onClick={exportPlantUml}><ArrowDownToLine size={12} /> .puml</button></> : <div className="flex min-w-0 flex-1 flex-col p-2"><div className="mb-2 text-[9px] leading-4 text-amber-200/70">Secure server-side Copilot integration is not active in this increment. No browser Gemini key is read or stored.</div><div className="mt-auto flex gap-2"><input value={chatText} onChange={(event) => setChatText(event.target.value)} disabled placeholder="Copilot not yet connected" className="min-w-0 flex-1 border border-[#26303b] bg-[#10161e] px-2 py-1 font-mono text-[10px] text-slate-400" /><button disabled title="Requires phase H secure endpoint" className="sa-tool-button opacity-50">Send</button></div></div>}</div>}</div>}
        </main>
      </div>
      <footer className="flex h-6 shrink-0 items-center justify-between border-t border-[#1e2633] bg-[#090c11] px-3 font-mono text-[8px] uppercase tracking-wider text-slate-600"><span>SysML Advanced · schema v{1} · local workspace</span><span>{issues.length ? `${issues.length} model diagnostic${issues.length > 1 ? 's' : ''}` : 'No model diagnostics'}</span></footer>
    </div>
    </ProWorkstationShell>
  );
};

function Metric({ label, value }: { label: string; value: number }) { return <div className="border border-[#202b36] bg-[#10161e] px-3 py-2"><div className="font-mono text-[9px] uppercase tracking-wider text-slate-500">{label}</div><div className="mt-1 font-mono text-lg text-slate-100">{value}</div></div>; }
