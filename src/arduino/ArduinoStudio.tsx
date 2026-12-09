import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Bot,
  Box,
  Cable,
  Check,
  ChevronRight,
  Code2,
  Cpu,
  FileCode2,
  Folder,
  Gauge,
  LayoutDashboard,
  Plus,
  Save,
  ShieldCheck,
  Terminal,
  Workflow,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  ARDUINO_BOARD_PROFILES,
  createArduinoStudioProject,
  parseArduinoStudioProject,
  getArduinoBoardProfile,
  type ArduinoBoardId,
  type ArduinoProjectSummary,
  type ArduinoStudioProject,
} from './arduinoProjectModel';
import { persistenceManager } from '../core/backend/persistenceManager';

interface ArduinoStudioProps {
  onNotify: (message: string) => void;
}

type ArduinoModuleId = 'workspace' | 'schematic' | 'breadboard' | '3d' | 'firmware' | 'simulation' | 'analyzer' | 'copilot';

const MODULES: Array<{
  id: ArduinoModuleId;
  number: string;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  phase: 'available' | 'foundation';
}> = [
  { id: 'workspace', number: '00', label: 'Spark Workspace', Icon: LayoutDashboard, phase: 'available' },
  { id: 'schematic', number: '01', label: 'Schematic Designer', Icon: Workflow, phase: 'foundation' },
  { id: 'breadboard', number: '02', label: 'Breadboard Lab', Icon: Cable, phase: 'foundation' },
  { id: '3d', number: '03', label: '3D Electronics Lab', Icon: Box, phase: 'foundation' },
  { id: 'firmware', number: '04', label: 'Firmware Studio', Icon: Code2, phase: 'foundation' },
  { id: 'simulation', number: '05', label: 'Simulation Lab', Icon: Activity, phase: 'foundation' },
  { id: 'analyzer', number: '06', label: 'Engineering Analyzer', Icon: Gauge, phase: 'foundation' },
  { id: 'copilot', number: '07', label: 'Gemini AI Copilot', Icon: Bot, phase: 'foundation' },
];

const MODULE_READINESS: Record<Exclude<ArduinoModuleId, 'workspace'>, {
  title: string;
  description: string;
  currentBoundary: string;
  next: string[];
}> = {
  schematic: {
    title: 'Schematic Designer',
    description: 'Le modèle commun possède déjà des identifiants stables pour composants, broches, nœuds, connexions et chemins de fils.',
    currentBoundary: 'Le canevas, le routage et la détection de jonctions ne sont pas encore implémentés; aucun croisement graphique n’est interprété comme une connexion.',
    next: ['Catalogue de symboles avec définitions de broches', 'Éditeur 2D avec snap, sélection et historique', 'Validation des références de broches et des nœuds'],
  },
  breadboard: {
    title: 'Breadboard Lab',
    description: 'Les nœuds électriques sont une entité de première classe dans le projet et pourront relier les vues sans dupliquer le circuit.',
    currentBoundary: 'La géométrie des rails et bandes conductrices, ainsi que leur correspondance vérifiée avec le schéma, restent à construire.',
    next: ['Définition documentée de la topologie des trous', 'Placement des composants et fils avec IDs persistants', 'Tests de correspondance schéma ↔ breadboard'],
  },
  '3d': {
    title: '3D Electronics Lab · Blender natif',
    description: 'Le modèle de projet réserve un adaptateur Blender natif et des IDs de scène traçables.',
    currentBoundary: 'Audit du dépôt : aucune source Blender 5.x, intégration bpy, agent local ou pont Blender n’a été trouvée. Cette vue reste désactivée; Three.js n’est pas utilisé comme substitut.',
    next: ['Définir le protocole sécurisé du pont local Blender', 'Valider une version et un runtime Blender réellement installés', 'Générer la scène depuis le même modèle et conserver la traçabilité'],
  },
  firmware: {
    title: 'Firmware Studio',
    description: 'Le projet peut stocker plusieurs fichiers firmware et dépendances de bibliothèques avec chemins stables.',
    currentBoundary: 'Monaco est déjà une dépendance disponible, mais Arduino CLI, compilateur et agent local ne sont pas intégrés. Aucun build ou upload ne sera simulé.',
    next: ['Éditeur firmware avec fichiers du projet', 'Agent local limité pour découverte et compilation Arduino CLI', 'Diagnostics provenant de la sortie réelle du compilateur'],
  },
  simulation: {
    title: 'Simulation Lab',
    description: 'Le modèle distingue configuration, état d’exécution et résultats sérialisés provenant d’un moteur identifié.',
    currentBoundary: 'Aucun adaptateur ngspice, OpenModelica ou FMI n’est présent dans le dépôt. Il n’y a ni exécution ni waveform générée par cette page.',
    next: ['Contrat d’adaptateur et configuration de simulation', 'Exécution isolée et annulable du moteur réel', 'Parseur et visualisation des seuls résultats produits'],
  },
  analyzer: {
    title: 'Engineering Analyzer',
    description: 'Les futurs constats sont typés par gravité, règle, date et entités concernées.',
    currentBoundary: 'Aucune règle de réseau électrique n’est encore déclarée; l’interface ne prétend donc pas détecter de circuits flottants ou de courts-circuits.',
    next: ['Règles de connectivité sur le graphe de nœuds', 'Profils électriques versionnés par carte', 'Tests de règles positifs et négatifs avec références d’entités'],
  },
  copilot: {
    title: 'Gemini AI Copilot',
    description: 'Le projet est sérialisable et prêt à servir de contexte structuré à une génération contrainte.',
    currentBoundary: 'Aucune génération électronique n’est encore branchée à cette page. Le dernier audit API a trouvé 0 fournisseur serveur configuré sur 14; aucun résultat IA n’est inventé ici.',
    next: ['Schémas d’opérations électroniques typées', 'Propositions validées avant toute application', 'Tests avec réponses simulées puis vérification live après configuration serveur'],
  },
};

function formatTimestamp(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
}

function downloadProject(project: ArduinoStudioProject): void {
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'arduino-project'}.arduino.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const ArduinoStudio: React.FC<ArduinoStudioProps> = ({ onNotify }) => {
  const seedProject = useMemo(() => createArduinoStudioProject(), []);
  const [project, setProject] = useState<ArduinoStudioProject>(seedProject);
  const [recentProjects, setRecentProjects] = useState<ArduinoProjectSummary[]>([]);
  const [activeModule, setActiveModule] = useState<ArduinoModuleId>('workspace');
  const [newProjectName, setNewProjectName] = useState('');
  const [hydrated, setHydrated] = useState(false);
  const [saveState, setSaveState] = useState<'loading' | 'saved' | 'saving' | 'error'>('loading');
  const [storageBackend, setStorageBackend] = useState<'indexeddb' | 'memory' | null>(null);
  const [providerStatus, setProviderStatus] = useState<string>('non vérifié');
  const importRef = useRef<HTMLInputElement>(null);

  const refreshRecentProjects = useCallback(async () => {
    const rows = await persistenceManager.listArduinoStudioProjects();
    setRecentProjects(rows);
  }, []);

  useEffect(() => {
    let current = true;
    const hydrate = async () => {
      try {
        const rows = await persistenceManager.listArduinoStudioProjects();
        if (!current) return;
        setRecentProjects(rows);
        if (rows.length > 0) {
          const saved = await persistenceManager.loadArduinoStudioProject(rows[0].id);
          if (current && saved) setProject(saved);
        } else {
          const stored = await persistenceManager.saveArduinoStudioProject(seedProject);
          if (current) setStorageBackend(stored.backend);
        }
      } catch (error) {
        if (current) onNotify(`Ouverture du projet Arduino impossible : ${error instanceof Error ? error.message : 'erreur de stockage'}`);
      } finally {
        if (current) {
          setHydrated(true);
          setSaveState('saved');
          void refreshRecentProjects();
        }
      }
    };
    void hydrate();
    return () => { current = false; };
  }, [onNotify, refreshRecentProjects, seedProject]);

  useEffect(() => {
    let active = true;
    void fetch('/api/v1/llm/providers', { cache: 'no-store' })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (active && data && typeof data.configuredCount === 'number' && typeof data.totalProviders === 'number') {
          setProviderStatus(`${data.configuredCount}/${data.totalProviders} configuré(s)`);
        }
      })
      .catch(() => {
        if (active) setProviderStatus('API non joignable');
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    setSaveState('saving');
    const timer = window.setTimeout(() => {
      void persistenceManager.saveArduinoStudioProject(project)
        .then((result) => {
          setStorageBackend(result.backend);
          setSaveState('saved');
          void refreshRecentProjects();
        })
        .catch((error: unknown) => {
          setSaveState('error');
          onNotify(`Sauvegarde Arduino refusée par le schéma : ${error instanceof Error ? error.message : 'erreur'}`);
        });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [hydrated, onNotify, project, refreshRecentProjects]);

  const updateProject = useCallback((update: Partial<ArduinoStudioProject>) => {
    setProject((current) => ({
      ...current,
      ...update,
      updatedAt: new Date().toISOString(),
      revision: current.revision + 1,
    }));
  }, []);

  const createProject = async () => {
    const created = createArduinoStudioProject({
      name: newProjectName.trim() || 'Nouveau projet Arduino',
      boardId: project.boardId,
    });
    try {
      const result = await persistenceManager.saveArduinoStudioProject(created);
      setStorageBackend(result.backend);
      setProject(created);
      setNewProjectName('');
      setActiveModule('workspace');
      setSaveState('saved');
      await refreshRecentProjects();
      onNotify(`Projet « ${created.name} » créé et sauvegardé localement.`);
    } catch (error) {
      onNotify(`Création impossible : ${error instanceof Error ? error.message : 'erreur de stockage'}`);
    }
  };

  const openProject = async (projectId: string) => {
    try {
      const found = await persistenceManager.loadArduinoStudioProject(projectId);
      if (!found) throw new Error('Projet local introuvable.');
      setProject(found);
      setActiveModule('workspace');
      setSaveState('saved');
    } catch (error) {
      onNotify(`Ouverture refusée : ${error instanceof Error ? error.message : 'erreur de lecture'}`);
    }
  };

  const importProject = async (file?: File) => {
    if (!file) return;
    if (file.size > 2_000_000) {
      onNotify('Import refusé : le fichier dépasse la limite de 2 Mo.');
      return;
    }
    try {
      const parsed = parseArduinoStudioProject(JSON.parse(await file.text()));
      parsed.updatedAt = new Date().toISOString();
      parsed.revision += 1;
      const saved = await persistenceManager.saveArduinoStudioProject(parsed);
      setProject(saved.project);
      setStorageBackend(saved.backend);
      setActiveModule('workspace');
      await refreshRecentProjects();
      onNotify(`Projet « ${parsed.name} » importé après validation du schéma.`);
    } catch (error) {
      onNotify(`Import Arduino invalide : ${error instanceof Error ? error.message : 'JSON illisible'}`);
    }
  };

  const boardProfile = getArduinoBoardProfile(project.boardId);
  const selectedModule = MODULES.find((item) => item.id === activeModule)!;
  const saveLabel = saveState === 'saving' ? 'Sauvegarde…' : saveState === 'error' ? 'Erreur sauvegarde' : saveState === 'loading' ? 'Chargement…' : 'Enregistré';

  return (
    <section className="min-h-[690px] overflow-hidden rounded-2xl border border-emerald-300/15 bg-[#06100e]/95 text-slate-100 shadow-[0_30px_100px_-48px_rgba(0,0,0,0.9)]">
      <header className="border-b border-white/10 bg-[radial-gradient(ellipse_at_15%_0%,rgba(16,185,129,.13),transparent_48%),linear-gradient(110deg,#07130f,#071018_62%,#141108)] px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-300/35 bg-emerald-400/10 text-emerald-200 shadow-[0_0_30px_-14px_rgba(52,211,153,.8)]">
              <Cpu className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold tracking-wide text-white sm:text-xl">ARDUINO STUDIO</h2>
                <span className="rounded border border-amber-300/35 bg-amber-300/10 px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-[.14em] text-amber-200">ARDUINO SPARK</span>
                <span className="rounded border border-white/10 bg-black/20 px-1.5 py-0.5 font-mono text-[9px] text-slate-400">STAGE 1 · FOUNDATION</span>
              </div>
              <p className="mt-0.5 font-mono text-[10px] tracking-wide text-slate-400">ENGINEERING BEYOND THE CIRCUIT · shared model · local-first</p>
            </div>
          </div>
          <div className="flex items-center gap-2 font-mono text-[10px]">
            <span className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 ${saveState === 'error' ? 'border-rose-400/30 bg-rose-400/10 text-rose-200' : 'border-emerald-300/20 bg-emerald-300/[.06] text-emerald-200'}`}>
              {saveState === 'error' ? <AlertTriangle className="h-3 w-3" /> : <Check className="h-3 w-3" />}
              {saveLabel}{storageBackend ? ` · ${storageBackend === 'indexeddb' ? 'IndexedDB' : 'mémoire'}` : ''}
            </span>
            <span className="hidden rounded-lg border border-white/10 bg-black/20 px-2.5 py-1.5 text-slate-400 md:inline-flex">r{project.revision}</span>
          </div>
        </div>
      </header>

      <div className="grid min-h-[620px] lg:grid-cols-[224px_minmax(0,1fr)_270px]">
        <aside className="border-b border-white/10 bg-black/20 p-3 lg:border-b-0 lg:border-r">
          <div className="mb-2 flex items-center justify-between px-2 pt-1">
            <span className="font-mono text-[9px] font-bold uppercase tracking-[.18em] text-slate-500">Engineering modules</span>
            <span className="font-mono text-[9px] text-slate-600">08</span>
          </div>
          <nav aria-label="Arduino Studio modules" className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
            {MODULES.map(({ id, number, label, Icon, phase }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveModule(id)}
                aria-current={activeModule === id ? 'page' : undefined}
                className={`group flex min-h-[44px] items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition ${activeModule === id ? 'border-emerald-300/30 bg-emerald-300/10 text-white' : 'border-transparent text-slate-400 hover:border-white/10 hover:bg-white/[.035] hover:text-slate-200'}`}
              >
                <Icon className={`h-3.5 w-3.5 shrink-0 ${activeModule === id ? 'text-emerald-200' : 'text-slate-500'}`} />
                <span className="min-w-0 flex-1 truncate font-mono text-[10px]">{number} · {label}</span>
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${phase === 'available' ? 'bg-emerald-300' : 'bg-slate-600'}`} title={phase === 'available' ? 'Disponible' : 'Fondation créée, module à implémenter'} />
              </button>
            ))}
          </nav>

          <div className="mt-5 border-t border-white/[.07] pt-3">
            <div className="mb-2 flex items-center gap-2 px-2">
              <Folder className="h-3.5 w-3.5 text-amber-200" />
              <span className="font-mono text-[9px] font-bold uppercase tracking-[.16em] text-slate-500">Explorateur projet</span>
            </div>
            <div className="space-y-1 rounded-lg border border-white/[.07] bg-[#050a09] p-2.5 font-mono text-[10px]">
              <div className="flex min-w-0 items-center gap-2 text-slate-200"><ChevronRight className="h-3 w-3 text-emerald-300" /><span className="truncate">{project.name}</span></div>
              <div className="ml-4 space-y-1 border-l border-white/10 pl-3 text-slate-500">
                <div className="flex items-center gap-1.5"><Workflow className="h-3 w-3" /> schematic · {project.components.length} composants</div>
                <div className="flex items-center gap-1.5"><Cable className="h-3 w-3" /> connections · {project.connections.length}</div>
                <div className="flex items-center gap-1.5"><FileCode2 className="h-3 w-3" /> firmware · {project.firmwareFiles.length} fichiers</div>
                <div className="flex items-center gap-1.5"><Activity className="h-3 w-3" /> simulation · {project.simulation.status}</div>
              </div>
            </div>
          </div>
        </aside>

        <main className="min-w-0 p-3 sm:p-5">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="font-mono text-[9px] uppercase tracking-[.2em] text-emerald-300/70">{selectedModule.number} / 07 · {selectedModule.phase === 'available' ? 'ACTIVE WORKSPACE' : 'FOUNDATION CONTRACT'}</p>
              <h3 className="mt-1 font-display text-xl font-semibold text-white">{activeModule === 'workspace' ? 'Spark Workspace' : MODULE_READINESS[activeModule].title}</h3>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-black/20 px-2 py-1 font-mono text-[9px] text-slate-400"><ShieldCheck className="h-3 w-3 text-emerald-300" /> données structurées v{project.schemaVersion}</span>
          </div>

          {activeModule === 'workspace' ? (
            <>
              <div className="rounded-xl border border-white/10 bg-[#08110f] p-3 sm:p-4">
                <div className="grid gap-3 xl:grid-cols-[minmax(180px,1fr)_minmax(200px,1.15fr)_auto]">
                  <label className="block">
                    <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[.13em] text-slate-500">Projet actif</span>
                    <input value={project.name} maxLength={120} onChange={(event) => updateProject({ name: event.target.value })} aria-label="Nom du projet Arduino" className="w-full rounded-lg border border-white/10 bg-black/35 px-3 py-2 font-display text-sm text-white outline-none focus:border-emerald-300/60" />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[.13em] text-slate-500">Carte / profil versionné</span>
                    <select value={project.boardId} onChange={(event) => updateProject({ boardId: event.target.value as ArduinoBoardId, boardProfileVersion: 1 })} className="w-full rounded-lg border border-white/10 bg-[#0b1512] px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-emerald-300/60">
                      {ARDUINO_BOARD_PROFILES.map((profile) => <option key={profile.id} value={profile.id}>{profile.label}{profile.status !== 'configured' ? ' · profil requis' : ''}</option>)}
                    </select>
                  </label>
                  <div className="flex flex-wrap items-end gap-1.5">
                    <button type="button" onClick={() => void createProject()} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300/35 bg-emerald-400/10 px-3 py-2 font-mono text-[10px] font-bold text-emerald-100 hover:bg-emerald-400/15"><Plus className="h-3 w-3" /> Nouveau</button>
                    <button type="button" onClick={() => downloadProject(project)} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[.035] px-3 py-2 font-mono text-[10px] text-slate-200 hover:border-amber-200/30"><ArrowDownToLine className="h-3 w-3" /> JSON</button>
                    <input ref={importRef} type="file" accept="application/json,.json" className="hidden" onChange={(event) => { void importProject(event.target.files?.[0]); event.target.value = ''; }} />
                    <button type="button" onClick={() => importRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[.035] px-3 py-2 font-mono text-[10px] text-slate-200 hover:border-amber-200/30"><ArrowUpFromLine className="h-3 w-3" /> Importer</button>
                  </div>
                </div>
                <div className="mt-3 grid gap-3 border-t border-white/[.07] pt-3 sm:grid-cols-[minmax(0,1fr)_minmax(220px,.7fr)]">
                  <label className="block">
                    <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[.13em] text-slate-500">Description technique</span>
                    <textarea rows={2} value={project.description} maxLength={2000} onChange={(event) => updateProject({ description: event.target.value })} placeholder="Objectif, contraintes et hypothèses connues…" className="w-full resize-y rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-slate-200 outline-none focus:border-emerald-300/50" />
                  </label>
                  <div className="flex flex-col justify-end gap-2">
                    <label className="block">
                      <span className="mb-1.5 block font-mono text-[9px] uppercase tracking-[.13em] text-slate-500">Ouvrir un projet récent</span>
                      <select value={project.id} onChange={(event) => void openProject(event.target.value)} className="w-full rounded-lg border border-white/10 bg-[#0b1512] px-3 py-2 font-mono text-[10px] text-slate-200 outline-none focus:border-emerald-300/50">
                        {recentProjects.map((row) => <option key={row.id} value={row.id}>{row.name} · {formatTimestamp(row.updatedAt)}</option>)}
                      </select>
                    </label>
                    <div className="flex items-center justify-between gap-2 font-mono text-[9px] text-slate-500">
                      <span>Modifié {formatTimestamp(project.updatedAt)}</span>
                      <span className="inline-flex items-center gap-1"><Save className="h-3 w-3" /> sauvegarde auto · {storageBackend ?? 'initialisation'}</span>
                    </div>
                  </div>
                </div>
                <label className="mt-3 flex max-w-sm items-center gap-2 border-t border-white/[.07] pt-3">
                  <span className="shrink-0 font-mono text-[9px] uppercase tracking-[.13em] text-slate-500">Créer</span>
                  <input value={newProjectName} maxLength={120} onChange={(event) => setNewProjectName(event.target.value)} placeholder="Nom du nouveau projet" className="min-w-0 flex-1 rounded-md border border-white/10 bg-black/30 px-2.5 py-1.5 font-mono text-[10px] text-white outline-none focus:border-emerald-300/50" />
                </label>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 xl:grid-cols-4">
                {[
                  { label: 'Composants', value: project.components.length, icon: Cpu },
                  { label: 'Connexions', value: project.connections.length, icon: Cable },
                  { label: 'Firmware', value: project.firmwareFiles.length, icon: Code2 },
                  { label: 'Simulation', value: project.simulation.status === 'completed' ? project.simulationResults.length : 'non exécutée', icon: Activity },
                ].map(({ label, value, icon: Icon }) => (
                  <div key={label} className="flex items-center gap-3 rounded-lg border border-white/[.08] bg-black/20 px-3 py-2.5">
                    <Icon className="h-4 w-4 text-emerald-200/80" />
                    <div><p className="font-mono text-[9px] uppercase tracking-wider text-slate-500">{label}</p><p className="font-display text-sm font-semibold text-slate-100">{value}</p></div>
                  </div>
                ))}
              </div>

              <div className="mt-4 grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(250px,.72fr)]">
                <section className="rounded-xl border border-white/10 bg-[#08100f] p-4">
                  <div className="flex items-center justify-between gap-3 border-b border-white/[.07] pb-3">
                    <div><p className="font-mono text-[9px] uppercase tracking-[.15em] text-slate-500">Circuit model</p><h4 className="mt-1 text-sm font-semibold text-white">Project graph · source of truth</h4></div>
                    <span className="rounded border border-white/10 px-2 py-1 font-mono text-[9px] text-slate-500">stable IDs</span>
                  </div>
                  <div className="mt-3 grid gap-2 sm:grid-cols-3">
                    {[
                      ['Components', project.components.length, 'composants typés et broches persistantes'],
                      ['Electrical nodes', project.electricalNodes.length, 'nœuds explicitement déclarés'],
                      ['Connections', project.connections.length, 'liaisons broche-à-broche'],
                    ].map(([label, count, detail]) => <div key={label} className="rounded-lg border border-white/[.07] bg-black/20 p-3"><p className="font-mono text-[9px] uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 font-display text-xl text-white">{count}</p><p className="mt-1 text-[10px] leading-relaxed text-slate-500">{detail}</p></div>)}
                  </div>
                  <div className="mt-3 rounded-lg border border-dashed border-white/10 bg-black/15 p-4 text-center">
                    <Workflow className="mx-auto h-5 w-5 text-slate-600" />
                    <p className="mt-2 text-xs font-medium text-slate-300">Le projet est créé; aucun circuit n’est encore défini.</p>
                    <p className="mt-1 text-[10px] text-slate-500">Les intersections visuelles ne sont pas converties en connexions électriques.</p>
                    <button type="button" onClick={() => setActiveModule('schematic')} className="mt-3 rounded-lg border border-emerald-300/20 bg-emerald-300/[.06] px-3 py-1.5 font-mono text-[9px] text-emerald-100 hover:bg-emerald-300/10">Ouvrir le contrat Schematic Designer</button>
                  </div>
                </section>

                <section className="rounded-xl border border-white/10 bg-[#08100f] p-4">
                  <div className="flex items-center gap-2 border-b border-white/[.07] pb-3"><Cpu className="h-4 w-4 text-amber-200" /><div><p className="font-mono text-[9px] uppercase tracking-[.15em] text-slate-500">Board configuration</p><h4 className="mt-1 text-sm font-semibold text-white">{boardProfile.label}</h4></div></div>
                  {boardProfile.status === 'configured' ? (
                    <>
                      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 font-mono text-[10px]">
                        <span className="text-slate-500">MCU</span><span className="text-slate-200">{boardProfile.mcu}</span>
                        <span className="text-slate-500">Logique</span><span className="text-slate-200">{boardProfile.logicVoltageV} V</span>
                        <span className="text-slate-500">Flash / SRAM</span><span className="text-slate-200">{boardProfile.flashKb} / {boardProfile.sramKb} KB</span>
                        <span className="text-slate-500">Broches numériques</span><span className="text-slate-200">{boardProfile.digitalPins.length}</span>
                        <span className="text-slate-500">Entrées analogiques</span><span className="text-slate-200">{boardProfile.analogPins.length}</span>
                        <span className="text-slate-500">PWM du profil</span><span className="text-slate-200">{boardProfile.pwmPins.join(', ')}</span>
                      </div>
                      <p className="mt-3 border-t border-white/[.07] pt-3 text-[10px] leading-relaxed text-slate-400">{boardProfile.note}</p>
                    </>
                  ) : (
                    <div className="mt-3 rounded-lg border border-amber-300/20 bg-amber-300/[.06] p-3"><AlertTriangle className="h-4 w-4 text-amber-200" /><p className="mt-2 text-xs font-medium text-amber-100">Profil exact requis</p><p className="mt-1 text-[10px] leading-relaxed text-slate-400">{boardProfile.note}</p></div>
                  )}
                </section>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-white/[.07] bg-black/15 px-3 py-2 font-mono text-[9px] text-slate-500">
                <span className="inline-flex items-center gap-1.5"><Zap className="h-3 w-3 text-amber-200" />{project.validationResults.length} constats de validation stockés</span>
                <span className="inline-flex items-center gap-1.5"><Terminal className="h-3 w-3 text-slate-400" />Aucun build ou upload déclaré</span>
                <span className="inline-flex items-center gap-1.5"><Box className="h-3 w-3 text-slate-400" />Blender natif non connecté</span>
              </div>
            </>
          ) : (
            <FoundationPanel module={MODULE_READINESS[activeModule]} />
          )}
        </main>

        <aside className="border-t border-white/10 bg-black/[.16] p-3 sm:p-4 lg:border-l lg:border-t-0">
          <div className="flex items-center justify-between border-b border-white/[.07] pb-2.5"><div><p className="font-mono text-[9px] uppercase tracking-[.15em] text-slate-500">Inspector</p><h4 className="mt-1 text-xs font-semibold text-slate-200">{activeModule === 'workspace' ? 'Projet & intégrations' : selectedModule.label}</h4></div><Wrench className="h-3.5 w-3.5 text-emerald-200" /></div>
          {activeModule === 'workspace' ? (
            <div className="mt-3 space-y-2.5">
              <InspectorRow label="Board profile" value={boardProfile.status === 'configured' ? 'Configured' : 'Needs exact variant'} tone={boardProfile.status === 'configured' ? 'good' : 'warn'} />
              <InspectorRow label="Schematic / breadboard" value="Foundation only" tone="neutral" />
              <InspectorRow label="Firmware compiler" value="Not integrated" tone="warn" />
              <InspectorRow label="ngspice / Modelica" value="Not integrated" tone="warn" />
              <InspectorRow label="Blender 5.x bridge" value="Not present in repo" tone="warn" />
              <InspectorRow label="Gemini providers" value={providerStatus} tone={providerStatus.match(/^0\//) ? 'warn' : 'neutral'} />
              <div className="mt-3 rounded-lg border border-emerald-300/15 bg-emerald-300/[.04] p-3"><p className="font-mono text-[9px] uppercase tracking-wider text-emerald-200/80">Persistence</p><p className="mt-1 text-[10px] leading-relaxed text-slate-400">IndexedDB via le gestionnaire existant, repli mémoire en environnement sans navigateur. Export JSON versionné pour copie externe.</p></div>
              <button type="button" disabled={saveState === 'saving'} onClick={() => { const snapshot = { ...project, updatedAt: new Date().toISOString() }; setProject(snapshot); void persistenceManager.saveArduinoStudioProject(snapshot).then((result) => { setStorageBackend(result.backend); setSaveState('saved'); void refreshRecentProjects(); }).catch(() => setSaveState('error')); }} className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-300/25 bg-emerald-300/[.08] px-3 py-2 font-mono text-[10px] font-semibold text-emerald-100 hover:bg-emerald-300/[.13] disabled:opacity-50"><Save className="h-3.5 w-3.5" />Sauvegarder maintenant</button>
            </div>
          ) : (
            <div className="mt-3 space-y-3"><div className="flex items-center gap-2 text-amber-200"><AlertTriangle className="h-3.5 w-3.5" /><span className="font-mono text-[9px] uppercase tracking-wider">Not implemented</span></div><p className="text-[10px] leading-relaxed text-slate-400">L’inspecteur reste relié au projet central; les commandes propres à ce module seront ajoutées avec ses règles et tests.</p><div className="rounded-lg border border-white/[.07] bg-black/20 p-2.5 font-mono text-[9px] text-slate-500">projectId · {project.id}</div></div>
          )}
        </aside>
      </div>
    </section>
  );
};

function FoundationPanel({ module }: { module: { title: string; description: string; currentBoundary: string; next: string[] } }) {
  return (
    <section className="mx-auto max-w-3xl rounded-xl border border-white/10 bg-[#08110f] p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[.07] pb-4">
        <div><p className="font-mono text-[9px] uppercase tracking-[.18em] text-amber-200/80">Module foundation · implementation staged</p><h4 className="mt-1 font-display text-lg font-semibold text-white">{module.title}</h4></div>
        <span className="rounded border border-slate-500/20 bg-slate-500/10 px-2 py-1 font-mono text-[9px] text-slate-400">NOT RUN · NOT CONNECTED</span>
      </div>
      <p className="mt-4 text-sm leading-relaxed text-slate-300">{module.description}</p>
      <div className="mt-4 rounded-lg border border-amber-300/20 bg-amber-300/[.055] p-3.5"><p className="font-mono text-[9px] font-bold uppercase tracking-wider text-amber-200">Limite actuelle — pas de simulation de capacité</p><p className="mt-1.5 text-xs leading-relaxed text-amber-50/80">{module.currentBoundary}</p></div>
      <div className="mt-5"><p className="mb-2 font-mono text-[9px] font-bold uppercase tracking-wider text-slate-500">Prochaine tranche d’ingénierie</p><ol className="space-y-2">{module.next.map((item, index) => <li key={item} className="flex items-start gap-2.5 rounded-lg border border-white/[.06] bg-black/15 px-3 py-2.5"><span className="mt-0.5 font-mono text-[9px] text-emerald-200/70">0{index + 1}</span><span className="text-[11px] leading-relaxed text-slate-300">{item}</span></li>)}</ol></div>
    </section>
  );
}

function InspectorRow({ label, value, tone }: { label: string; value: string; tone: 'good' | 'warn' | 'neutral' }) {
  const color = tone === 'good' ? 'text-emerald-200' : tone === 'warn' ? 'text-amber-200' : 'text-slate-400';
  return <div className="flex items-start justify-between gap-2 border-b border-white/[.05] py-1.5 font-mono text-[9px]"><span className="text-slate-500">{label}</span><span className={`text-right ${color}`}>{value}</span></div>;
}
