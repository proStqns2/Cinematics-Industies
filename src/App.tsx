import React, { useState, useEffect, useMemo, useCallback, useRef, lazy, Suspense } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { resolveWorkspaceFromPath } from './router/workspaceRouting';
import { BuildBadge } from './components/BuildBadge';
import { SystemStatusBanner } from './components/SystemStatusBanner';
import { CloudUpload, Plus, X, Loader2 } from 'lucide-react';
import { liveCollabService } from './services/liveCollabService';
import type {
  AdversarialChallenge,
  AdversarialReviewReport,
  CopilotMessage,
  GeminiConfig,
  IngestedPayload,
  JointType,
  MechaProject,
  PipelineProgress,
  TelemetryAgent,
  TelemetryLevel,
  TelemetryLog,
  WorkshopId,
} from './types/mecha';
import { cloneProject } from './utils/projectClone';
import { createBlankKinematicProject } from './data/remarkableDemos';
import {
  computeHealthMetrics,
  computeMechanicalAnalysis,
} from './utils/mechanicalCalc';
import {
  loadFullGeminiConfig,
  loadProjectSnapshot,
  purgeStoredApiKey,
  saveEncryptedApiKey,
  saveGeminiConfigMeta,
  saveProjectSnapshot,
} from './utils/cryptoStorage';
import { runSysMLQualityAudit } from './engine/sysmlAuditor';
import { getSupabaseClient } from './lib/supabaseClient';
import { useLiveAndWorkers } from './hooks/useLiveAndWorkers';
import { useSiStudioTheme } from './extensions/theme/useSiStudioTheme';
import { SparkTransitionOverlay } from './extensions/theme/SparkTransitionOverlay';
import {
  WorkshopErrorBoundary,
  WorkshopLoadingFallback,
} from './extensions/design-system/SiPrimitives';
const LivePresenceBar = lazy(() =>
  import('./live/LivePresenceBar').then((module) => ({ default: module.LivePresenceBar }))
);
import { useSIStudioStore } from './core/store/useSIStudioStore';
import { persistenceManager } from './core/backend/persistenceManager';
import type { SparkStudioMode } from './components/workshops/CinematicsSparkWorkshop';
import {
  fetchUserProfile,
  listMyWorkspaces,
  listWorkspaceProjects,
  saveCloudProject,
  subscribeWorkspaceRealtime,
  type CloudProjectRow,
  type CloudWorkspace,
  type OnlineCollaborator,
  type OpenWorkTab,
  type UserProfile,
} from './engine/supabaseWorkspace';

import { TopNavHeader, type BackendHealthSnapshot } from './components/TopNavHeader';
import { DeveloperPage } from './components/DeveloperPage';
import { SparkIntroGate } from './components/spark/SparkIntroGate';
import { prewarmIntroVideo } from './config/intro';
import { PageTitleIntro } from './components/PageTitleIntro';
import { VersionBadge } from './components/VersionBadge';
import { ApiStatusPill } from './components/ApiStatusPill';
import { SiteSettingsPage } from './components/settings/SiteSettingsPage';
import { HomeRuntimeContext } from './features/home/HomeRuntimeContext';
import { WorkspaceCommandPalette } from './extensions/design-system/WorkspaceCommandPalette';
import { AuthModal } from './components/AuthModal';
import type { CopilotDrawerTab } from './components/CopilotDrawer';
const TelemetryConsole = lazy(() =>
  import('./components/TelemetryConsole').then((module) => ({ default: module.TelemetryConsole }))
);
const OpsDebugPanel = lazy(() =>
  import('./components/ops/OpsDebugPanel').then((module) => ({ default: module.OpsDebugPanel }))
);
const GeminiCommandModal = lazy(() =>
  import('./components/GeminiCommandModal').then((module) => ({ default: module.GeminiCommandModal }))
);
const CopilotDrawer = lazy(() =>
  import('./components/CopilotDrawer').then((module) => ({ default: module.CopilotDrawer }))
);
const HomePage = lazy(() =>
  import('./features/home/HomePage').then((module) => ({ default: module.HomePage }))
);
import type { AdvancedModelingTab } from './premium/AdvancedModelingWorkshop';

const AdvancedModelingWorkshop = lazy(() =>
  import('./premium/AdvancedModelingWorkshop').then((m) => ({
    default: m.AdvancedModelingWorkshop,
  }))
);

// Route-level Code Splitting (V5 §10) — décharge les ateliers lourds du bundle initial
const CinematicsSparkWorkshop = lazy(() =>
  import('./components/workshops/CinematicsSparkWorkshop').then((m) => ({
    default: m.CinematicsSparkWorkshop,
  }))
);
const WorkspaceHubWorkshop = lazy(() =>
  import('./components/workshops/WorkspaceHubWorkshop').then((m) => ({
    default: m.WorkspaceHubWorkshop,
  }))
);
const IngestionStudio = lazy(() =>
  import('./components/workshops/IngestionStudio').then((m) => ({
    default: m.IngestionStudio,
  }))
);
const KinematicWorkshop = lazy(() =>
  import('./components/workshops/KinematicWorkshop').then((m) => ({
    default: m.KinematicWorkshop,
  }))
);
const JointGraphWorkshop = lazy(() =>
  import('./components/workshops/JointGraphWorkshop').then((m) => ({
    default: m.JointGraphWorkshop,
  }))
);
const SysMLWorkspaceHub = lazy(() =>
  import('./sysml/SysMLWorkspaceHub').then((m) => ({
    default: m.SysMLWorkspaceHub,
  }))
);
const SysMLAdvancedApp = lazy(() =>
  import('./apps/sysml-advanced/SysMLAdvancedApp').then((m) => ({
    default: m.SysMLAdvancedApp,
  }))
);
const SICadApp = lazy(() =>
  import('./apps/si-cad/SICadApp').then((m) => ({
    default: m.SICadApp,
  }))
);
const SystemDesignWorkshop = lazy(() =>
  import('./components/workshops/SystemDesignCanvasWorkshop').then((m) => ({
    default: m.SystemDesignCanvasWorkshop,
  }))
);
const ExportDossierWorkshop = lazy(() =>
  import('./components/workshops/ExportDossierWorkshop').then((m) => ({
    default: m.ExportDossierWorkshop,
  }))
);

const FreeCadTechWorkshop = lazy(() =>
  import('./components/workshops/FreeCadTechWorkshop').then((m) => ({
    default: m.FreeCadTechWorkshop,
  }))
);

function nowStamp(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

function makeTabId(): string {
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

const INITIAL_PROGRESS: PipelineProgress = {
  running: false,
  stepIndex: -1,
  stepLabel: '',
  pct: 0,
  steps: [
    { key: 'vision', label: 'Vision', status: 'idle' },
    { key: 'kinematics', label: 'Cinématique', status: 'idle' },
    { key: 'sysml', label: 'SysML', status: 'idle' },
    { key: 'audit', label: 'Audit', status: 'idle' },
  ],
};

export const App: React.FC = () => {
  // Multi-Work simultaneous open project tabs — creation-first clean project if no saved snapshot
  const [openTabs, setOpenTabs] = useState<OpenWorkTab[]>(() => {
    const initial = loadProjectSnapshot() ?? createBlankKinematicProject('Nouveau Projet SI-STUDIO');
    return [{ tabId: 'tab-init', project: initial, dirty: false }];
  });
  const [activeTabId, setActiveTabId] = useState<string>('tab-init');

  // Single live heartbeat: /health includes provider configuration metadata to avoid serial startup probes.
  const [backendHealth, setBackendHealth] = useState<BackendHealthSnapshot>({
    status: 'checking',
  });

  useEffect(() => {
    let cancelled = false;
    const probeBackend = async () => {
      const started = performance.now();
      try {
        const res = await fetch('/api/v1/health', { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const health = (await res.json()) as {
          ok?: boolean;
          node?: string;
          configuredProviderCount?: number;
          totalProviders?: number;
          llmProviders?: Array<{ keyPresent?: boolean }>;
        };
        const configuredProviders = typeof health.configuredProviderCount === 'number'
          ? health.configuredProviderCount
          : health.llmProviders?.filter((provider) => provider.keyPresent === true).length ?? 0;
        const totalProviders = typeof health.totalProviders === 'number'
          ? health.totalProviders
          : health.llmProviders?.length ?? 16;
        if (!cancelled) {
          setBackendHealth({
            status: health.ok ? 'online' : 'offline',
            latencyMs: Math.max(1, Math.round(performance.now() - started)),
            node: health.node,
            configuredProviders,
            totalProviders,
          });
        }
      } catch {
        if (!cancelled) {
          setBackendHealth({ status: 'offline' });
        }
      }
    };
    void probeBackend();
    return () => {
      cancelled = true;
    };
  }, []);

  // Standalone addresses are supported for the main PRO apps and the site settings page.
  const [activeWorkshop, setActiveWorkshop] = useState<WorkshopId>(() => {
    if (typeof window === 'undefined') return 'home';
    return resolveWorkspaceFromPath(window.location.pathname).workshop;
  });
  useEffect(() => {
    const syncWorkspaceFromPath = () => {
      const resolved = resolveWorkspaceFromPath(window.location.pathname);
      if (resolved.workshop === 'modeling' && resolved.modelingTab) {
        setModelingTab(resolved.modelingTab);
        setModelingTabToken((token) => token + 1);
      }
      setActiveWorkshop(resolved.workshop);
    };
    window.addEventListener('popstate', syncWorkspaceFromPath);
    return () => window.removeEventListener('popstate', syncWorkspaceFromPath);
  }, []);
  const [developerPageOpen, setDeveloperPageOpen] = useState(false);

  // ── Intro plein écran par page (titre + animation technique), jouée une fois par page/session ──
  const [pageTitleIntro, setPageTitleIntro] = useState<{ id: string; key: number } | null>(null);
  // /spark : séquence imposée Doom (SparkIntroGate) -> titre -> page (une seule entrée SI-Spark).
  const [sparkIntroDone, setSparkIntroDone] = useState(false);
  useEffect(() => {
    if (activeWorkshop === 'home' || activeWorkshop === 'settings') return;
    if (activeWorkshop === 'spark' && !sparkIntroDone) return; // Doom d'abord, puis la carte titre
    try {
      if (window.sessionStorage.getItem(`page-intro-${activeWorkshop}`) === '1') return;
    } catch { /* sessionStorage indisponible : on laisse jouer */ }
    setPageTitleIntro({ id: activeWorkshop, key: Date.now() });
    try { window.sessionStorage.setItem(`page-intro-${activeWorkshop}`, '1'); } catch { /* ignore */ }
  }, [activeWorkshop, sparkIntroDone]);
  // TanStack Router (ADR-001) : autorité typée pour l'URL/historique.
  // Repli pushState conservé via le listener `popstate` plus bas (R9).
  const navigate = useNavigate();
  useEffect(() => {
    if (activeWorkshop !== 'home' || developerPageOpen) return;
    return prewarmIntroVideo();
  }, [activeWorkshop, developerPageOpen]);
  const [selectedSolidId, setSelectedSolidId] = useState<string | null>(null);
  const [selectedJointId, setSelectedJointId] = useState<string | null>(null);

  // ISO 3952 Diagram Builder state + Undo / Redo stacks (open by default on a blank sheet)
  const [builderOpen, setBuilderOpen] = useState(true);
  const [initialBuilderJoint, setInitialBuilderJoint] = useState<JointType | undefined>(undefined);
  const [undoStack, setUndoStack] = useState<MechaProject[]>([]);
  const [redoStack, setRedoStack] = useState<MechaProject[]>([]);

  const [consoleOpen, setConsoleOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotTab, setCopilotTab] = useState<CopilotDrawerTab>('audit');
  const [apiModalOpen, setApiModalOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Supabase Auth & Cloud Multi-Work state
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [workspaces, setWorkspaces] = useState<CloudWorkspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [cloudProjects, setCloudProjects] = useState<CloudProjectRow[]>([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [savingCloud, setSavingCloud] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState<OnlineCollaborator[]>([]);

  // R&D Lab state: live QC re-verification pulse + adversarial 2nd opinion
  const [justReverified, setJustReverified] = useState(false);
  const [repairBusy, setRepairBusy] = useState(false);
  const [lastRepairSummary, setLastRepairSummary] = useState<{
    summary: string;
    fixes: string[];
    mode: 'gemini' | 'local';
  } | null>(null);
  const [adversarialReport, setAdversarialReport] =
    useState<AdversarialReviewReport | null>(null);
  const [adversarialBusy, setAdversarialBusy] = useState(false);

  const [geminiConfig, setGeminiConfig] = useState<GeminiConfig>({
    apiKey: '',
    surface: 'auto',
    customBaseUrl: '',
    model: 'gemini-2.5-flash',
    mode: 'flash',
    temperature: 0.25,
    maxRetries: 2,
  });

  const [progress, setProgress] = useState<PipelineProgress>(INITIAL_PROGRESS);
  const [logs, setLogs] = useState<TelemetryLog[]>(() => [
    {
      id: 'boot-1',
      timestamp: nowStamp(),
      agent: 'SYSTEM',
      level: 'humor',
      message:
        'SI-STUDIO initialisé — ISO 3952 (20 liaisons), SysML Studio (7 diagrammes), System Design 2D/3D, SI-Spark IA & Express 5 prêts.',
    },
    {
      id: 'boot-2',
      timestamp: nowStamp(),
      agent: 'CINÉMATIQUE',
      level: 'success',
      message: 'Feuille de création libre active — utilisez Ctrl+K ou ouvrez SI-Spark pour générer votre propre système.',
    },
  ]);

  const [copilotMessages, setCopilotMessages] = useState<CopilotMessage[]>([]);
  const [copilotBusy, setCopilotBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const activeTab = useMemo(
    () => openTabs.find((t) => t.tabId === activeTabId) ?? openTabs[0],
    [openTabs, activeTabId]
  );
  const project = activeTab.project;

  const setProject = useCallback(
    (next: MechaProject | ((prev: MechaProject) => MechaProject), recordHistory = false) => {
      setOpenTabs((tabs) =>
        tabs.map((t) => {
          if (t.tabId !== activeTab.tabId) return t;
          const resolved = typeof next === 'function' ? next(t.project) : next;
          if (recordHistory) {
            setUndoStack((u) => [...u.slice(-24), cloneProject(t.project)]);
            setRedoStack([]);
          }
          return { ...t, project: resolved, dirty: true };
        })
      );
    },
    [activeTab.tabId]
  );

  const pushLog = useCallback(
    (agent: TelemetryAgent, level: TelemetryLevel, message: string, detail?: string) => {
      setLogs((prev) => [
        ...prev.slice(-140),
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: nowStamp(),
          agent,
          level,
          message,
          detail,
        },
      ]);
    },
    []
  );

  // Unified Central Store Bridge (Zustand + Zundo + IndexedDB offline-first queue)
  useEffect(() => {
    useSIStudioStore.getState().hydrateFromMechaProject(project, { silent: true });
  }, [project]);

  useEffect(() => {
    useSIStudioStore.getState().setActiveWorkshop(activeWorkshop);
  }, [activeWorkshop]);

  useEffect(() => {
    useSIStudioStore.getState().setCloudContext({
      userId,
      workspaceId: activeWorkspaceId,
      cloudProjectRowId: activeTab.cloudId ?? null,
    });
  }, [userId, activeWorkspaceId, activeTab.cloudId]);

  useEffect(() => {
    const handleOnline = () => {
      persistenceManager
        .flushPendingCloudSync()
        .then(({ flushed, remaining }) => {
          useSIStudioStore.getState().setPersistenceMeta({ pendingCount: remaining });
          if (flushed > 0) {
            pushLog(
              'SYSTEM',
              'success',
              `Sync hors-ligne Supabase : ${flushed} projet(s) synchronisé(s).`
            );
          }
        })
        .catch(() => {
          // retry on next reconnect
        });
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [pushLog]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  // Hydrate encrypted Gemini API key & config on mount
  useEffect(() => {
    loadFullGeminiConfig().then((cfg) => {
      setGeminiConfig(cfg);
      if (cfg.apiKey) {
        pushLog('SYSTEM', 'info', `Clé API Gemini déchiffrée localement (${cfg.model}).`);
      }
    });
  }, [pushLog]);

  // Persist active project snapshot cleanly on updates
  useEffect(() => {
    saveProjectSnapshot(project);
  }, [project]);

  // Refresh workspaces & projects helper
  const refreshWorkspaces = useCallback(
    async (selectId?: string) => {
      if (!userId) {
        setWorkspaces([]);
        setCloudProjects([]);
        setActiveWorkspaceId(null);
        return;
      }
      setCloudLoading(true);
      try {
        const list = await listMyWorkspaces(userId);
        setWorkspaces(list);
        const chosen =
          (selectId && list.some((w: CloudWorkspace) => w.id === selectId) ? selectId : null) ??
          (activeWorkspaceId && list.some((w: CloudWorkspace) => w.id === activeWorkspaceId)
            ? activeWorkspaceId
            : null) ??
          list[0]?.id ??
          null;
        setActiveWorkspaceId(chosen);
        if (chosen) {
          const projs = await listWorkspaceProjects(chosen);
          setCloudProjects(projs);
        } else {
          setCloudProjects([]);
        }
      } catch (err) {
        pushLog(
          'SYSTEM',
          'warn',
          `Supabase sync : ${err instanceof Error ? err.message : 'erreur réseau'}`
        );
      } finally {
        setCloudLoading(false);
      }
    },
    [userId, activeWorkspaceId, pushLog]
  );

  // Supabase Auth session bootstrap + listener (browser-only)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sb = getSupabaseClient();
    if (!sb) return;
    let mounted = true;

    sb.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const u = data.session?.user ?? null;
      setUserId(u?.id ?? null);
      setUserEmail(u?.email ?? null);
      if (u) {
        fetchUserProfile(u.id).then((p) => mounted && setUserProfile(p)).catch(() => {});
      }
    });

    const { data: sub } = sb.auth.onAuthStateChange((_evt, session) => {
      if (!mounted) return;
      const u = session?.user ?? null;
      setUserId(u?.id ?? null);
      setUserEmail(u?.email ?? null);
      if (u) {
        fetchUserProfile(u.id).then((p) => mounted && setUserProfile(p)).catch(() => {});
      } else {
        setUserProfile(null);
        setWorkspaces([]);
        setCloudProjects([]);
        setActiveWorkspaceId(null);
        setOnlineUsers([]);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Load workspaces whenever user signs in
  useEffect(() => {
    if (userId) {
      void refreshWorkspaces();
    }
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load projects & subscribe to Supabase Realtime when active workspace changes
  useEffect(() => {
    if (typeof window === 'undefined' || !userId || !activeWorkspaceId) return;
    let cancelled = false;
    listWorkspaceProjects(activeWorkspaceId)
      .then((rows) => !cancelled && setCloudProjects(rows))
      .catch(() => {});

    const rt = subscribeWorkspaceRealtime({
      workspaceId: activeWorkspaceId,
      self: {
        userId,
        displayName: userProfile?.display_name || userEmail?.split('@')[0] || 'Ingénieur',
        color: userProfile?.avatar_color || '#00F5D4',
        workshop: activeWorkshop,
        projectTitle: project.name,
        lastSeen: new Date().toISOString(),
      },
      onPresenceChange: (users: OnlineCollaborator[]) => !cancelled && setOnlineUsers(users),
      onRemoteProjectUpdate: () => {
        listWorkspaceProjects(activeWorkspaceId)
          .then((rows) => !cancelled && setCloudProjects(rows))
          .catch(() => {});
      },
      onRemoteComment: () => {},
    });

    return () => {
      cancelled = true;
      rt.unsubscribe();
    };
  }, [userId, activeWorkspaceId, userProfile?.display_name, userProfile?.avatar_color, userEmail, activeWorkshop, project.name]);

  const analysis = useMemo(() => computeMechanicalAnalysis(project), [project]);
  const health = useMemo(() => computeHealthMetrics(project, analysis), [project, analysis]);
  const auditReport = useMemo(
    () => runSysMLQualityAudit(project, justReverified),
    [project, justReverified]
  );
  const openAmbiguitiesCount = useMemo(
    () => project.ambiguities.filter((a) => !a.resolved).length,
    [project.ambiguities]
  );

  // Keyboard shortcuts for ISO 3952 Undo/Redo
  const handleUndo = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u;
      const prev = u[u.length - 1];
      setRedoStack((r) => [...r.slice(-24), cloneProject(project)]);
      setProject(prev, false);
      notify('Action annulée.');
      return u.slice(0, -1);
    });
  }, [project, setProject, notify]);

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const next = r[r.length - 1];
      setUndoStack((u) => [...u.slice(-24), cloneProject(project)]);
      setProject(next, false);
      notify('Action rétablie.');
      return r.slice(0, -1);
    });
  }, [project, setProject, notify]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(true);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && activeWorkshop === 'kinematics') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeWorkshop, handleUndo, handleRedo]);

  // Brief "• RE-VERIFIED" status flash after model repairs or edits
  const reverifyTimerRef = useRef<number | null>(null);
  const triggerReverifyPulse = useCallback(() => {
    setJustReverified(true);
    if (reverifyTimerRef.current !== null) {
      window.clearTimeout(reverifyTimerRef.current);
    }
    reverifyTimerRef.current = window.setTimeout(() => {
      setJustReverified(false);
      reverifyTimerRef.current = null;
    }, 6000);
  }, []);

  useEffect(() => {
    return () => {
      if (reverifyTimerRef.current !== null) window.clearTimeout(reverifyTimerRef.current);
    };
  }, []);

  // Multi-Work tab operations
  const openProjectInTab = useCallback(
    (
      proj: MechaProject,
      opts?: {
        targetWorkshop?: WorkshopId;
        openBuilder?: boolean;
        preselectJoint?: JointType;
        cloudId?: string;
        workspaceId?: string;
        replaceActiveIfClean?: boolean;
      }
    ) => {
      const fresh = cloneProject(proj);
      const existingCloud = opts?.cloudId
        ? openTabs.find((t) => t.cloudId === opts.cloudId)
        : undefined;
      if (existingCloud) {
        setActiveTabId(existingCloud.tabId);
      } else if (opts?.replaceActiveIfClean && !activeTab.dirty && !activeTab.cloudId) {
        setOpenTabs((tabs) =>
          tabs.map((t) =>
            t.tabId === activeTab.tabId
              ? { ...t, project: fresh, cloudId: opts.cloudId, workspaceId: opts.workspaceId, dirty: false }
              : t
          )
        );
      } else {
        const newId = makeTabId();
        setOpenTabs((tabs) => [
          ...tabs.slice(-7),
          { tabId: newId, project: fresh, cloudId: opts?.cloudId, workspaceId: opts?.workspaceId, dirty: false },
        ]);
        setActiveTabId(newId);
      }
      setUndoStack([]);
      setRedoStack([]);
      setSelectedSolidId(null);
      setSelectedJointId(null);
      setLastRepairSummary(null);
      setAdversarialReport(null);
      if (opts?.openBuilder !== undefined) setBuilderOpen(opts.openBuilder);
      if (opts?.preselectJoint) setInitialBuilderJoint(opts.preselectJoint);
      if (opts?.targetWorkshop) setActiveWorkshop(opts.targetWorkshop);
    },
    [openTabs, activeTab.tabId, activeTab.dirty, activeTab.cloudId]
  );

  const handleCloseTab = (tabId: string) => {
    if (openTabs.length <= 1) return;
    const nextTabs = openTabs.filter((t) => t.tabId !== tabId);
    setOpenTabs(nextTabs);
    if (activeTabId === tabId) {
      setActiveTabId(nextTabs[nextTabs.length - 1].tabId);
      setSelectedSolidId(null);
      setSelectedJointId(null);
    }
  };

  const handleSaveProjectToCloud = async (proj: MechaProject, isSpark = false, existingCloudId?: string) => {
    if (!userId) {
      setAuthModalOpen(true);
      return;
    }
    const wsId = activeWorkspaceId ?? workspaces[0]?.id;
    if (!wsId) {
      notify('Aucun workspace actif — ouvrez l’onglet Multi-Work.');
      return;
    }
    setSavingCloud(true);
    try {
      const saved = await saveCloudProject({
        workspaceId: wsId,
        userId,
        project: proj,
        existingCloudId,
        isSparkGenerated: isSpark,
      });
      setOpenTabs((tabs) =>
        tabs.map((t) =>
          t.project.id === proj.id || (existingCloudId && t.cloudId === existingCloudId)
            ? { ...t, cloudId: saved.id, workspaceId: wsId, dirty: false }
            : t
        )
      );
      const rows = await listWorkspaceProjects(wsId);
      setCloudProjects(rows);
      pushLog('SYSTEM', 'success', `Schéma « ${saved.title} » synchronisé dans Supabase Cloud.`);
      notify(`Sauvegardé dans Supabase : « ${saved.title} »`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Échec sauvegarde Supabase.');
    } finally {
      setSavingCloud(false);
    }
  };

  const handleSaveGeminiConfig = async (next: GeminiConfig) => {
    const mode = await saveEncryptedApiKey(next.apiKey);
    const { apiKey: _ignore, ...meta } = next;
    saveGeminiConfigMeta(meta);
    setGeminiConfig(next);
    if (next.apiKey.trim()) {
      pushLog(
        'SYSTEM',
        'success',
        `Configuration Gemini enregistrée (${next.model} · ${
          mode === 'aes-gcm' ? 'AES-GCM 256' : 'local'
        }).`
      );
      notify('Clé & configuration Gemini sauvegardées localement.');
    }
  };

  const handlePurgeKey = () => {
    purgeStoredApiKey();
    setGeminiConfig((prev) => ({
      ...prev,
      apiKey: '',
      lastTestOk: undefined,
      lastTestedAt: undefined,
      resolvedSurface: undefined,
    }));
    pushLog('SYSTEM', 'warn', 'Clé API Gemini purgée du coffre local.');
    notify('Clé API purgée.');
  };

  const handleSelectDemo = async (demoId: string) => {
    const { DEMO_SYSTEMS } = await import('./data/demoSystems');
    const found = DEMO_SYSTEMS.find((d) => d.id === demoId);
    if (!found) return;
    const fresh = cloneProject(found);
    setProject(fresh, true);
    setOpenTabs((tabs) =>
      tabs.map((t) => (t.tabId === activeTab.tabId ? { ...t, cloudId: undefined, dirty: false } : t))
    );
    setSelectedSolidId(null);
    setSelectedJointId(null);
    setCopilotMessages([]);
    setLastRepairSummary(null);
    setAdversarialReport(null);
    setJustReverified(false);
    const a = computeMechanicalAnalysis(fresh);
    pushLog(
      'CINÉMATIQUE',
      'humor',
      `Démo chargée : ${fresh.name} — N=${a.N}, L=${a.L}, γ=${a.gamma}, h=${a.h}${
        a.h > 0 ? ' (le bureau des méthodes sort les comparateurs !)' : ' (isostatisme parfait !)'
      }`
    );
    notify(`Système chargé : ${fresh.name}`);
  };

  const handleImportMechaJson = async (file: File) => {
    const text = await file.text();
    const { parseMechaJson } = await import('./engine/exportEngine');
    const loaded = parseMechaJson(text);
    openProjectInTab(loaded, { targetWorkshop: 'kinematics' });
    pushLog('SYSTEM', 'success', `Projet importé : ${loaded.name} (${file.name}).`);
    notify(`Projet "${loaded.name}" chargé.`);
  };

  const handleRunPipeline = async (payload: IngestedPayload) => {
    setConsoleOpen(true);
    setProgress({
      running: true,
      stepIndex: 0,
      stepLabel: 'Initialisation…',
      pct: 5,
      steps: INITIAL_PROGRESS.steps.map((s, i) => ({
        ...s,
        status: i === 0 ? 'active' : 'idle',
      })),
    });

    try {
      const { runFourAgentPipeline } = await import('./engine/geminiOrchestrator');
      const { project: built, resolvedSurface } = await runFourAgentPipeline(
        payload,
        geminiConfig,
        {
          onLog: pushLog,
          onStep: (idx, label, pct) => {
            setProgress((prev) => ({
              running: idx < 4,
              stepIndex: idx,
              stepLabel: label,
              pct,
              steps: prev.steps.map((s, i) => ({
                ...s,
                status:
                  i < idx
                    ? 'done'
                    : i === idx && idx < 4
                      ? 'active'
                      : idx >= 4
                        ? 'done'
                        : 'idle',
              })),
            }));
          },
        }
      );

      if (resolvedSurface !== geminiConfig.resolvedSurface) {
        const updatedCfg: GeminiConfig = {
          ...geminiConfig,
          resolvedSurface,
          lastTestOk: true,
          lastTestedAt: new Date().toISOString(),
        };
        setGeminiConfig(updatedCfg);
        const { apiKey: _k, ...meta } = updatedCfg;
        saveGeminiConfigMeta(meta);
      }

      openProjectInTab(built, { targetWorkshop: 'kinematics' });
      setCopilotMessages([]);
      setCopilotTab('audit');
      setCopilotOpen(true);
      notify(`Modèle "${built.name}" reconstruit par Gemini !`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur pipeline Gemini.';
      pushLog('SYSTEM', 'error', `Échec orchestration : ${msg}`);
      setProgress((prev) => ({
        ...prev,
        running: false,
        steps: prev.steps.map((s) => (s.status === 'active' ? { ...s, status: 'error' } : s)),
      }));
      notify('Erreur API Gemini — vérifiez la console de télémétrie.');
    }
  };

  const handleCopilotSend = async (msg: string) => {
    const userEntry: CopilotMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      timestamp: nowStamp(),
      content: msg,
    };
    setCopilotMessages((prev) => [...prev, userEntry]);
    setCopilotBusy(true);
    try {
      const { applyCopilotCorrection } = await import('./engine/geminiOrchestrator');
      const res = await applyCopilotCorrection(project, msg, geminiConfig, pushLog);
      setProject(res.updatedProject, true);
      setCopilotMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          timestamp: nowStamp(),
          content: res.reply,
          appliedChanges: res.appliedChanges,
          mode: res.mode,
        },
      ]);
      if (res.appliedChanges.length > 0) {
        triggerReverifyPulse();
        notify(`${res.appliedChanges.length} modification(s) appliquée(s) !`);
      }
    } finally {
      setCopilotBusy(false);
    }
  };

  const handleAutoRepairSysML = async () => {
    if (repairBusy) return;
    setRepairBusy(true);
    try {
      const { autoRepairSysMLModel } = await import('./engine/sysmlAuditor');
      const res = await autoRepairSysMLModel(project, auditReport, geminiConfig, pushLog);
      setProject(res.updatedProject, true);
      setLastRepairSummary({
        summary: res.summary,
        fixes: res.appliedFixes,
        mode: res.mode,
      });
      triggerReverifyPulse();
      notify(`QC SysML : ${res.appliedFixes.length} correctif(s) appliqué(s) !`);
    } finally {
      setRepairBusy(false);
    }
  };

  const handleRunAdversarial = async () => {
    if (adversarialBusy) return;
    setAdversarialBusy(true);
    try {
      const { runAdversarialReview } = await import('./engine/adversarialReviewer');
      const rep = await runAdversarialReview(project, geminiConfig, pushLog);
      setAdversarialReport(rep);
      notify(`Contre-expertise : ${rep.challenges.length} variante(s) proposée(s).`);
    } finally {
      setAdversarialBusy(false);
    }
  };

  const handleAdoptChallenge = async (challenge: AdversarialChallenge) => {
    const { applyAdversarialChallenge } = await import('./engine/adversarialReviewer');
    const res = applyAdversarialChallenge(project, challenge);
    setProject(res.updatedProject, true);
    setAdversarialReport((prev) =>
      prev
        ? {
            ...prev,
            challenges: prev.challenges.map((c) =>
              c.id === challenge.id ? { ...c, adopted: true } : c
            ),
          }
        : null
    );
    pushLog('LABO', 'success', `Variante adoptée (${challenge.id}) : ${res.changeLog}`);
    triggerReverifyPulse();
    notify(`Variante adoptée : ${challenge.title}`);
  };

  const handleHighlightTarget = (targetId: string, workshopHint?: WorkshopId) => {
    if (workshopHint) setActiveWorkshop(workshopHint);
    if (!targetId) return;
    if (project.solids.some((s) => s.id === targetId)) {
      setSelectedSolidId(targetId);
      setSelectedJointId(null);
    } else if (project.joints.some((j) => j.id === targetId)) {
      setSelectedJointId(targetId);
      setActiveWorkshop('joints');
    } else if (project.requirements.some((r) => r.id === targetId)) {
      setActiveWorkshop('sysml-req');
    } else if (project.bddBlocks.some((b) => b.id === targetId)) {
      const blk = project.bddBlocks.find((b) => b.id === targetId);
      if (blk?.solidIds?.[0]) setSelectedSolidId(blk.solidIds[0]);
      if (!workshopHint) setActiveWorkshop('sysml-bdd');
    } else if (project.ibd.connectors.some((c) => c.id === targetId)) {
      setActiveWorkshop('sysml-ibd');
    }
  };

  const handleUpdateProject = useCallback(
    (updater: (p: MechaProject) => MechaProject) => {
      setProject(updater, true);
      triggerReverifyPulse();
    },
    [setProject, triggerReverifyPulse]
  );

  const openAuditTab = () => {
    setCopilotTab('qc');
    setCopilotOpen(true);
  };

  const [sparkInitialMode, setSparkInitialMode] = useState<SparkStudioMode>('forge');
  const [sparkModeToken, setSparkModeToken] = useState(0);
  const [sparkCliPrompt, setSparkCliPrompt] = useState('');
  const [modelingTab, setModelingTab] = useState<AdvancedModelingTab>('sicad');
  const [modelingTabToken, setModelingTabToken] = useState(0);
  const {
    isSparkTheme,
    transition: sparkTransition,
    restoreStudioTheme,
    triggerPageTransition,
    dismissTransition,
    toggleTheme,
  } = useSiStudioTheme();

  const liveWorkersController = useLiveAndWorkers({
    project,
    activeWorkshop,
    selectedElementId: selectedJointId ?? selectedSolidId ?? null,
    userDisplayName: userProfile?.display_name || userEmail?.split('@')[0] || null,
    onApplyRemoteProject: useCallback(
      (remoteProject: MechaProject, _actor: string) => {
        setProject(() => remoteProject, false);
      },
      [setProject]
    ),
    onNotify: notify,
  });

  const handleSelectWorkshop = useCallback(
    (next: WorkshopId) => {
      triggerPageTransition(next, activeWorkshop);
      setActiveWorkshop(next);
      if (next === 'sysml-advanced' && window.location.pathname !== '/sysml-advanced') {
        navigate({ to: '/sysml-advanced' });
      } else if (next === 'si-cad' && window.location.pathname !== '/si-cad') {
        navigate({ to: '/si-cad' });
      } else if (next === 'settings' && window.location.pathname !== '/settings') {
        navigate({ to: '/settings' });
      } else if (next === 'spark' && window.location.pathname !== '/spark') {
        navigate({ to: '/spark' });
      } else if ((activeWorkshop === 'sysml-advanced' || activeWorkshop === 'si-cad' || activeWorkshop === 'settings' || activeWorkshop === 'spark') && next !== 'sysml-advanced' && next !== 'si-cad' && next !== 'settings' && next !== 'spark') {
        navigate({ to: '/' });
      }
    },
    [activeWorkshop, triggerPageTransition]
  );

  const handleOpenAdvancedModeling = useCallback(
    (tab: AdvancedModelingTab = 'sicad') => {
      const nextPath = tab === 'simlab' ? '/si-systems' : '/';
      if (window.location.pathname !== nextPath) navigate({ to: nextPath });
      restoreStudioTheme(false, tab === 'sicad' ? 'si-cad' : 'modeling');
      triggerPageTransition(tab === 'sicad' ? 'si-cad' : 'modeling', activeWorkshop);
      setModelingTab(tab);
      setModelingTabToken((n) => n + 1);
      setActiveWorkshop('modeling');
    },
    [activeWorkshop, restoreStudioTheme, triggerPageTransition]
  );

  const handleOpenSparkMode = useCallback(
    (mode: SparkStudioMode) => {
      if (mode === 'ide3d') {
        handleOpenAdvancedModeling('ide3d');
        return;
      }
      if (mode === 'sicad') {
        if (window.location.pathname !== '/si-cad') navigate({ to: '/si-cad' });
        triggerPageTransition('si-cad', activeWorkshop);
        restoreStudioTheme(false, 'si-cad');
        setActiveWorkshop('si-cad');
        return;
      }
      if (window.location.pathname !== '/spark') navigate({ to: '/spark' });
      triggerPageTransition('spark', activeWorkshop);
      setSparkInitialMode(mode);
      setSparkModeToken((n) => n + 1);
      setActiveWorkshop('spark');
    },
    [activeWorkshop, handleOpenAdvancedModeling, restoreStudioTheme, triggerPageTransition]
  );

  const handleActivateSpark = useCallback(() => {
    handleOpenSparkMode('forge');
  }, [handleOpenSparkMode]);

  const handleOpenLiveCommandDeck = useCallback(() => {
    handleOpenSparkMode('live');
  }, [handleOpenSparkMode]);

  // Keep the memoized home page callbacks stable while project/runtime telemetry changes.
  const openProjectInTabRef = useRef(openProjectInTab);
  openProjectInTabRef.current = openProjectInTab;
  const handleHomeOpenProject = useCallback((created: MechaProject, openBuilder?: boolean) => {
    triggerPageTransition('kinematics', activeWorkshop);
    openProjectInTabRef.current(created, {
      targetWorkshop: 'kinematics',
      openBuilder: Boolean(openBuilder),
      replaceActiveIfClean: true,
    });
  }, [activeWorkshop, triggerPageTransition]);
  const handleHomeStartBlankBuilder = useCallback((preselect?: JointType) => {
    triggerPageTransition('kinematics', activeWorkshop);
    openProjectInTabRef.current(createBlankKinematicProject('Nouveau Schéma ISO 3952'), {
      targetWorkshop: 'kinematics',
      openBuilder: true,
      preselectJoint: preselect,
    });
  }, [activeWorkshop, triggerPageTransition]);
  const handleHomeOpenArduinoStudio = useCallback(() => handleOpenAdvancedModeling('arduino'), [handleOpenAdvancedModeling]);
  const homeRuntimeSnapshot = useMemo(() => ({
    project,
    analysis,
    backendHealth,
    openTabsCount: openTabs.length,
    hasGeminiKey: geminiConfig.apiKey.trim().length > 0,
    workerStates: liveWorkersController.workerStates,
    liveEnabled: liveWorkersController.liveState.enabled,
  }), [project, analysis, backendHealth, openTabs.length, geminiConfig.apiKey, liveWorkersController.workerStates, liveWorkersController.liveState.enabled]);

  // Auto-join ?room=SI-XXXX collaborative link & subscribe to full-project Yjs CRDT sync
  useEffect(() => {
    const unsub = liveCollabService.subscribeFullProject((remoteProj, meta) => {
      setProject(() => remoteProj, false);
      notify(`Sync Live ← ${meta.senderName} (${meta.reason})`);
    });
    try {
      const params = new URLSearchParams(window.location.search);
      const room = params.get('room')?.trim().toUpperCase();
      if (room && room.length >= 3) {
        liveCollabService.connect(room, 'hybrid');
        setActiveWorkshop('workspace');
        notify(`Room collaborative ${room} rejointe automatiquement !`);
      }
    } catch {
      // ignore URL parsing error
    }
    return () => unsub();
  }, [setProject, notify]);

  const isSysmlWorkspace =
    activeWorkshop === 'sysml-home' ||
    activeWorkshop === 'sysml-req' ||
    activeWorkshop === 'sysml-bdd' ||
    activeWorkshop === 'sysml-ibd' ||
    activeWorkshop === 'sysml-stm' ||
    activeWorkshop === 'sysml-seq' ||
    activeWorkshop === 'sysml-uc' ||
    activeWorkshop === 'sysml-act';

  const visualWorkspace = activeWorkshop === 'spark'
    ? 'spark'
    : activeWorkshop === 'sysml-advanced'
      ? 'sysml-advanced'
      : activeWorkshop === 'si-cad'
        ? 'si-cad'
        : isSysmlWorkspace
      ? 'sysml'
      : activeWorkshop === 'system-design'
        ? 'architecture'
        : 'platform';

  const showMultiWorkBar =
    activeWorkshop !== 'home' &&
    activeWorkshop !== 'spark' &&
    activeWorkshop !== 'modeling' &&
    activeWorkshop !== 'workspace' &&
    activeWorkshop !== 'sysml-advanced' &&
    activeWorkshop !== 'si-cad' &&
    activeWorkshop !== 'settings' &&
    !isSysmlWorkspace;

  return (
    <div className="si-app-shell flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#050810] text-slate-100" data-engineering-environment={visualWorkspace}>
      <SparkTransitionOverlay transition={sparkTransition} onDismiss={dismissTransition} />
      {/* HORIZONTAL TOP NAVIGATION BAR (SI-STUDIO · Développement de RYAD YAZIDI) */}
      <TopNavHeader
        activeWorkshop={activeWorkshop}
        onActivateSpark={handleActivateSpark}
        onOpenAdvancedModeling={handleOpenAdvancedModeling}
        copilotOpen={copilotOpen}
        consoleOpen={consoleOpen}
        logs={logs}
        openAmbiguitiesCount={openAmbiguitiesCount}
        userProfile={userProfile}
        userEmail={userEmail}
        onlineUsers={onlineUsers}
        onSelectWorkshop={handleSelectWorkshop}
        onOpenAuthModal={() => setAuthModalOpen(true)}
        onToggleCopilot={() => setCopilotOpen((v) => !v)}
        onOpenAuditTab={openAuditTab}
        onToggleConsole={() => setConsoleOpen((v) => !v)}
        onOpenDeveloperPage={() => setDeveloperPageOpen(true)}
      />
      {developerPageOpen && <DeveloperPage onClose={() => setDeveloperPageOpen(false)} />}
      <VersionBadge />
      <ApiStatusPill />
      {activeWorkshop === 'spark' && <SparkIntroGate onComplete={() => setSparkIntroDone(true)} />}

      {pageTitleIntro && (
        <PageTitleIntro
          workshopId={pageTitleIntro.id}
          dismissKey={pageTitleIntro.key}
          onDone={() => setPageTitleIntro(null)}
        />
      )}

      {/* BARRE DE PRÉSENCE & VERROUS LIVE OPTIONNELLE (visible uniquement si Mode Live ON) */}
      <Suspense fallback={null}>
        <LivePresenceBar
          controller={liveWorkersController}
          selectedElementId={selectedJointId ?? selectedSolidId ?? null}
          onNotify={notify}
        />
      </Suspense>

      {/* SLIM MULTI-WORK OPEN PROJECT TABS + SOLID HIGHLIGHT STRIP (inside engineering views) */}
      {showMultiWorkBar && (
        <div className="no-print flex h-9 shrink-0 items-center justify-between gap-2 border-b border-slate-800/80 bg-[#060b14] px-3">
          {/* Open kinematic tabs */}
          <div className="no-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto">
            {openTabs.map((t) => {
              const act = t.tabId === activeTab.tabId;
              return (
                <div
                  key={t.tabId}
                  onClick={() => {
                    setActiveTabId(t.tabId);
                    setSelectedSolidId(null);
                    setSelectedJointId(null);
                  }}
                  className={`group inline-flex max-w-[200px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] transition ${
                    act
                      ? 'border-cyan-500/45 bg-cyan-950/40 font-semibold text-white'
                      : 'border-transparent bg-slate-900/50 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  {t.dirty && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />}
                  {t.cloudId && !t.dirty && (
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                  )}
                  <span className="truncate">{t.project.name}</span>
                  {openTabs.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCloseTab(t.tabId);
                      }}
                      className="rounded p-0.5 text-slate-500 opacity-60 hover:bg-slate-800 hover:text-rose-400 hover:opacity-100"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                </div>
              );
            })}
            <button
              type="button"
              onClick={() =>
                openProjectInTab(createBlankKinematicProject(`Schéma ISO #${openTabs.length + 1}`), {
                  targetWorkshop: 'kinematics',
                  openBuilder: true,
                })
              }
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-400 hover:border-cyan-400/50 hover:text-[#00F5D4]"
              title="Nouvel onglet Multi-Work (schéma vierge ISO 3952)"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Right side: Quick cross-workshop Solid filter pills + Cloud Save */}
          <div className="flex shrink-0 items-center gap-2">
            <div className="hidden items-center gap-1 md:flex">
              {project.solids.slice(0, 7).map((s) => {
                const isSel = selectedSolidId === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setSelectedSolidId(isSel ? null : s.id);
                      if (!isSel) setSelectedJointId(null);
                    }}
                    className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] font-bold transition ${
                      isSel
                        ? 'border-white/70 bg-white/15 text-white'
                        : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:text-white'
                    }`}
                    title={`Filtrer / Surligner ${s.id} · ${s.name}`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: s.color }}
                    />
                    {s.id}
                  </button>
                );
              })}
            </div>

            {onlineUsers.length > 1 && (
              <div className="hidden items-center -space-x-1.5 lg:flex" title="Collaborateurs en ligne">
                {onlineUsers.slice(0, 4).map((u) => (
                  <span
                    key={u.userId}
                    className="flex h-5 w-5 items-center justify-center rounded-full font-mono text-[9px] font-bold text-slate-950 ring-1 ring-slate-950"
                    style={{ backgroundColor: u.color }}
                    title={u.displayName}
                  >
                    {u.displayName.slice(0, 1).toUpperCase()}
                  </span>
                ))}
              </div>
            )}

            <button
              type="button"
              disabled={savingCloud}
              onClick={() => void handleSaveProjectToCloud(project, false, activeTab.cloudId)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
                userId
                  ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-300 hover:bg-emerald-500/25'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-400/50'
              }`}
              title={userId ? 'Sauvegarder cet onglet dans Supabase Cloud' : 'Connectez-vous pour sauvegarder dans le Cloud'}
            >
              {savingCloud ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <CloudUpload className="h-3 w-3" />
              )}
              <span className="hidden sm:inline">{userId ? 'Sauver' : 'Cloud'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Stage + Optional Collapsible Right Copilot Drawer */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <main className="relative h-full min-w-0 flex-1 overflow-hidden">
          <WorkshopErrorBoundary
            workshopName={activeWorkshop.toUpperCase()}
            resetKey={`${activeWorkshop}:${activeTabId}`}
            onResetToHome={() => handleSelectWorkshop('home')}
          >
            <Suspense
              fallback={
                <WorkshopLoadingFallback
                  label={`Chargement de l’atelier ${activeWorkshop.toUpperCase()}…`}
                />
              }
            >
          {activeWorkshop === 'home' && (
            <div className="h-full overflow-y-auto si-stage-reveal">
              <HomeRuntimeContext.Provider value={homeRuntimeSnapshot}>
                <HomePage
                  onNavigate={handleSelectWorkshop}
                  onOpenProject={handleHomeOpenProject}
                  onStartBlankBuilder={handleHomeStartBlankBuilder}
                  onOpenSparkMode={handleOpenSparkMode}
                  onOpenArduinoStudio={handleHomeOpenArduinoStudio}
                />
              </HomeRuntimeContext.Provider>
            </div>
          )}

          {activeWorkshop === 'settings' && (
            <div className="h-full overflow-hidden si-stage-reveal">
              <SiteSettingsPage
                isSparkTheme={isSparkTheme}
                geminiConfig={geminiConfig}
                backendHealth={backendHealth}
                userEmail={userEmail}
                displayName={userProfile?.display_name ?? null}
                copilotOpen={copilotOpen}
                consoleOpen={consoleOpen}
                onToggleTheme={toggleTheme}
                onOpenApiSettings={() => setApiModalOpen(true)}
                onOpenAccount={() => setAuthModalOpen(true)}
                onToggleCopilot={() => setCopilotOpen((v) => !v)}
                onToggleConsole={() => setConsoleOpen((v) => !v)}
                onOpenLiveCommandDeck={handleOpenLiveCommandDeck}
                onOpenCommandPalette={() => setCommandPaletteOpen(true)}
                onOpenAudit={openAuditTab}
              />
            </div>
          )}

          {activeWorkshop === 'modeling' && (
            <div className="h-full overflow-y-auto si-stage-reveal">
              <AdvancedModelingWorkshop
                activeProject={project}
                geminiConfig={geminiConfig}
                requestedTab={modelingTab}
                requestedTabToken={modelingTabToken}
                onSyncToStudioProject={(proj, target) =>
                  openProjectInTab(proj, {
                    targetWorkshop: target,
                    openBuilder: false,
                  })
                }
                onOpenSpark={handleActivateSpark}
                onGoHome={() => handleSelectWorkshop('home')}
                onOpenKinematics={() => setActiveWorkshop('kinematics')}
                onNotify={notify}
              />
            </div>
          )}

          {activeWorkshop === 'spark' && (
            <div className="h-full overflow-y-auto si-stage-reveal">
              <CinematicsSparkWorkshop
                activeProject={project}
                initialMode={sparkInitialMode}
                requestedModeToken={sparkModeToken}
                initialPrompt={sparkCliPrompt}
                liveWorkersController={liveWorkersController}
                isSparkTheme={isSparkTheme}
                onToggleTheme={toggleTheme}
                geminiConfig={geminiConfig}
                isAuthenticated={Boolean(userId)}
                onOpenApiModal={() => setApiModalOpen(true)}
                onOpenAuthModal={() => setAuthModalOpen(true)}
                onOpenInEditor={(proj, target, openB) =>
                  openProjectInTab(proj, {
                    targetWorkshop: target,
                    openBuilder: Boolean(openB),
                  })
                }
                onOpenSystemDesign={(_bp, _dim) => {
                  restoreStudioTheme();
                  setActiveWorkshop('system-design');
                }}
                onOpenAdvancedModeling={(tab) => handleOpenAdvancedModeling(tab)}
                onSaveToCloud={(proj, isSpark) => handleSaveProjectToCloud(proj, isSpark)}
                onLog={pushLog}
                onNotify={notify}
              />
            </div>
          )}

          {activeWorkshop === 'workspace' && (
            <div className="h-full overflow-y-auto">
              <WorkspaceHubWorkshop
                userId={userId}
                profile={userProfile}
                workspaces={workspaces}
                activeWorkspaceId={activeWorkspaceId}
                cloudProjects={cloudProjects}
                openTabs={openTabs}
                activeTabId={activeTab.tabId}
                onlineUsers={onlineUsers}
                loading={cloudLoading}
                onOpenAuthModal={() => setAuthModalOpen(true)}
                onSelectWorkspace={setActiveWorkspaceId}
                onRefreshWorkspaces={refreshWorkspaces}
                onOpenCloudProjectInTab={(row, openB) =>
                  openProjectInTab(row.project_json, {
                    targetWorkshop: 'kinematics',
                    openBuilder: Boolean(openB),
                    cloudId: row.id,
                    workspaceId: row.workspace_id,
                  })
                }
                onSaveActiveTabToCloud={() =>
                  handleSaveProjectToCloud(project, false, activeTab.cloudId)
                }
                onCreateNewLocalTab={(proj, openB) =>
                  openProjectInTab(proj, {
                    targetWorkshop: 'kinematics',
                    openBuilder: Boolean(openB),
                  })
                }
                onSwitchTab={(tabId) => {
                  setActiveTabId(tabId);
                  setActiveWorkshop('kinematics');
                }}
                onCloseTab={handleCloseTab}
                onRestoreVersionIntoTab={(cloudId, restoredProj) => {
                  openProjectInTab(restoredProj, {
                    targetWorkshop: 'kinematics',
                    cloudId,
                  });
                  notify('Version restaurée dans un onglet !');
                }}
                onSyncRemoteProject={(remoteProj, meta) => {
                  setProject(() => remoteProj, false);
                  notify(`Sync Live ← ${meta.senderName} (${meta.reason})`);
                }}
                onQuickAddSharedJoint={(label) => {
                  const nextIdx = project.joints.length + 1;
                  const solid1 = project.solids[0]?.id ?? 'S0';
                  const solid2 = project.solids[Math.min(1, project.solids.length - 1)]?.id ?? 'S0';
                  const centerLabel = String.fromCharCode(65 + ((nextIdx - 1) % 26));
                  const updated: MechaProject = {
                    ...project,
                    joints: [
                      ...project.joints,
                      {
                        id: `L${String(nextIdx).padStart(2, '0')}`,
                        name: label,
                        type: 'pivot',
                        solid1,
                        solid2,
                        centerLabel,
                        axis: 'z',
                        position: { x: 40 + (nextIdx % 4) * 35, y: 20 + Math.floor(nextIdx / 4) * 30, z: 0 },
                        dof: { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1 },
                        ddl: 1,
                        confidence: 100,
                        geometricCondition: `Axe (${centerLabel}, z)`,
                        notes: 'Ajoutée en session Multi-Work Live',
                      },
                    ],
                  };
                  handleUpdateProject(() => updated);
                  liveCollabService.publishFullProject(updated, `Ajout liaison ${label}`);
                }}
                onNotify={notify}
              />
            </div>
          )}

          {activeWorkshop === 'ingestion' && (
            <IngestionStudio
              hasApiKey={geminiConfig.apiKey.trim().length > 0}
              progress={progress}
              activeProjectId={project.id}
              onRunPipeline={handleRunPipeline}
              onSelectDemo={handleSelectDemo}
              onImportMechaJson={handleImportMechaJson}
              onOpenApiModal={() => setApiModalOpen(true)}
              onGoToKinematics={() => setActiveWorkshop('kinematics')}
            />
          )}

          {activeWorkshop === 'kinematics' && (
            <div className="si-schema-drafting h-full w-full overflow-hidden">
            <KinematicWorkshop
              project={project}
              analysis={analysis}
              selectedSolidId={selectedSolidId}
              selectedJointId={selectedJointId}
              builderOpen={builderOpen}
              initialBuilderJoint={initialBuilderJoint}
              canUndo={undoStack.length > 0}
              canRedo={redoStack.length > 0}
              onToggleBuilder={setBuilderOpen}
              onUpdateProject={handleUpdateProject}
              onSelectDemo={(demo) => handleSelectDemo(demo.id)}
              onLoadCustomProject={(customProj) =>
                openProjectInTab(customProj, {
                  targetWorkshop: 'kinematics',
                  openBuilder: true,
                })
              }
              onOpenPySpark={() => handleOpenSparkMode('pyspark')}
              onNewBlank={() =>
                openProjectInTab(createBlankKinematicProject(`Schéma ISO #${openTabs.length + 1}`), {
                  targetWorkshop: 'kinematics',
                  openBuilder: true,
                })
              }
              onUndo={handleUndo}
              onRedo={handleRedo}
              onSelectSolid={(id) => {
                setSelectedSolidId(id);
                if (id) setSelectedJointId(null);
              }}
              onSelectJoint={(id) => {
                setSelectedJointId(id);
                if (id) setSelectedSolidId(null);
              }}
              onOpenJointWorkshop={(jid) => {
                setSelectedJointId(jid);
                handleSelectWorkshop('joints');
              }}
              onNotify={notify}
            />
            </div>
          )}

          {activeWorkshop === 'joints' && (
            <div className="si-schema-drafting h-full w-full overflow-hidden">
            <JointGraphWorkshop
              project={project}
              analysis={analysis}
              selectedSolidId={selectedSolidId}
              selectedJointId={selectedJointId}
              onSelectSolid={setSelectedSolidId}
              onSelectJoint={setSelectedJointId}
              onUpdateProject={handleUpdateProject}
              onNotify={notify}
            />
            </div>
          )}

          {activeWorkshop === 'sysml-advanced' && <SysMLAdvancedApp />}
          {activeWorkshop === 'si-cad' && <SICadApp key={userId ?? 'local'} userId={userId} />}

          {isSysmlWorkspace && (
            <SysMLWorkspaceHub
              activeWorkshop={activeWorkshop}
              project={project}
              selectedSolidId={selectedSolidId}
              onSelectSolid={setSelectedSolidId}
              onUpdateProject={handleUpdateProject}
              onOpenWorkshop={handleSelectWorkshop}
              onRunAuditPrompt={(prompt) => {
                setCopilotTab('chat');
                setCopilotOpen(true);
                void handleCopilotSend(prompt);
              }}
              onOpenQcAudit={openAuditTab}
              onNotify={notify}
            />
          )}

          {activeWorkshop === 'system-design' && (
            <div className="si-system-design-bg h-full overflow-y-auto px-3 py-3 lg:px-5 lg:py-4">
              <SystemDesignWorkshop
                project={project}
                geminiConfig={geminiConfig}
                onToast={(msg) => notify(msg)}
              />
            </div>
          )}

          {activeWorkshop === 'export' && (
            <div className="si-system-design-bg h-full overflow-y-auto">
              <ExportDossierWorkshop
                project={project}
                analysis={analysis}
                health={health}
                onImportMechaJson={handleImportMechaJson}
                onNavigateWorkshop={handleSelectWorkshop}
                onNotify={notify}
              />
            </div>
          )}

          {activeWorkshop === 'freecad-tech' && (
            <FreeCadTechWorkshop />
          )}
            </Suspense>
          </WorkshopErrorBoundary>

          {/* Sleek floating toast pill */}
          {toast && (
            <div className="pointer-events-none fixed bottom-12 left-1/2 z-50 -translate-x-1/2 rounded-full glass-panel-cyan px-4 py-2 font-mono text-xs text-[#00F5D4] shadow-2xl">
              ✓ {toast}
            </div>
          )}
        </main>

        {/* Collapsible Right Copilot & Auditor Drawer */}
        {copilotOpen && (
          <Suspense fallback={null}>
            <CopilotDrawer
              open={copilotOpen}
              activeTab={copilotTab}
              onChangeTab={setCopilotTab}
              health={health}
              analysis={analysis}
              auditReport={auditReport}
              lastRepairSummary={lastRepairSummary}
              repairBusy={repairBusy}
              adversarialReport={adversarialReport}
              adversarialBusy={adversarialBusy}
              ambiguities={project.ambiguities}
              messages={copilotMessages}
              busy={copilotBusy}
              hasApiKey={geminiConfig.apiKey.trim().length > 0}
              onClose={() => setCopilotOpen(false)}
              onSendMessage={handleCopilotSend}
              onAutoRepairSysML={handleAutoRepairSysML}
              onRunAdversarial={handleRunAdversarial}
              onAdoptChallenge={handleAdoptChallenge}
              onHighlightTarget={handleHighlightTarget}
            />
          </Suspense>
        )}
      </div>

      <WorkspaceCommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        onNavigate={handleSelectWorkshop}
      />

      {/* Bottom Live Telemetry Console & Integrated Muse CLI */}
      {(consoleOpen || activeWorkshop !== 'home') && (
        <Suspense fallback={null}>
        <TelemetryConsole
          logs={logs}
          open={consoleOpen}
          progress={progress}
          onToggle={() => setConsoleOpen((v) => !v)}
          onClear={() => setLogs([])}
          project={project}
          analysis={analysis}
          auditReport={auditReport}
          geminiConfig={geminiConfig}
          onSelectWorkshop={handleSelectWorkshop}
          onOpenAdvancedModeling={handleOpenAdvancedModeling}
          onOpenApiModal={() => setApiModalOpen(true)}
          onApplyProject={(updatedProject, reason) => {
            setProject(updatedProject, true);
            if (reason) pushLog('SYSTEM', 'success', reason);
          }}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onRunSparkPrompt={(promptText) => {
            setSparkCliPrompt(promptText);
            handleOpenSparkMode('forge');
          }}
        />
        </Suspense>
      )}

      {/* Gemini API Command Panel Modal */}
      {apiModalOpen && (
        <Suspense fallback={null}>
          <GeminiCommandModal
            open={apiModalOpen}
            config={geminiConfig}
            onClose={() => setApiModalOpen(false)}
            onSave={handleSaveGeminiConfig}
            onPurgeKey={handlePurgeKey}
          />
        </Suspense>
      )}

      {/* Supabase Account Creation / Profile Modal */}
      {typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('ops') === '1' && (
        <Suspense fallback={null}><OpsDebugPanel /></Suspense>
      )}

      <AuthModal
        open={authModalOpen}
        userId={userId}
        userEmail={userEmail}
        profile={userProfile}
        onClose={() => setAuthModalOpen(false)}
        onProfileUpdated={setUserProfile}
        onNotify={notify}
      />
      <SystemStatusBanner />
      <BuildBadge />
    </div>
  );
};

export default App;
