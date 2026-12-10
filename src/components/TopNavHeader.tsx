import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Home,
  Cog,
  GitFork,
  Boxes,
  ClipboardCheck,
  Workflow,
  UploadCloud,
  Network,
  FolderKanban,
  FileDown,
  ChevronDown,
  KeyRound,
  MessageSquareCode,
  Terminal,
  UserCircle2,
  Menu,
  X,
  CheckCircle2,
  AlertTriangle,
  OctagonAlert,
  Cloud,
  LayoutDashboard,
  Palette,
  GitCommitHorizontal,
  ArrowRightLeft,
  UserCheck,
  Activity,
  Box,
  Code2,
  Cpu,
  Layers,
  Sparkles,
  Command,
} from 'lucide-react';
import type {
  GeminiConfig,
  MechanicalAnalysis,
  SysMLAuditReport,
  TelemetryLog,
  WorkshopId,
} from '../types/mecha';
import type { OnlineCollaborator, UserProfile } from '../engine/supabaseWorkspace';
import type { LiveAndWorkersController } from '../hooks/useLiveAndWorkers';
import { LiveWorkersHudWidget } from './live/LiveWorkersHudWidget';
import { NotificationCenter } from '../extensions/design-system/NotificationCenter';

export interface BackendHealthSnapshot {
  status: 'checking' | 'online' | 'offline';
  latencyMs?: number;
  node?: string;
  configuredProviders?: number;
  totalProviders?: number;
}

interface TopNavHeaderProps {
  activeWorkshop: WorkshopId;
  analysis: MechanicalAnalysis;
  auditReport: SysMLAuditReport;
  geminiConfig: GeminiConfig;
  copilotOpen: boolean;
  consoleOpen: boolean;
  logCount: number;
  logs?: TelemetryLog[];
  openAmbiguitiesCount: number;
  userProfile: UserProfile | null;
  userEmail: string | null;
  onlineUsers: OnlineCollaborator[];
  liveWorkersController?: LiveAndWorkersController;
  backendHealth?: BackendHealthSnapshot;
  isSparkTheme?: boolean;
  onActivateSpark?: () => void;
  onOpenSysmlAdvanced?: () => void;
  onOpenSiCad?: () => void;
  onOpenAdvancedModeling?: (tab?: 'sicad' | 'ide3d' | 'arduino') => void;
  onToggleTheme?: () => void;
  onOpenLiveCommandDeck?: () => void;
  onOpenCommandPalette?: () => void;
  onSelectWorkshop: (id: WorkshopId) => void;
  onOpenApiModal: () => void;
  onOpenAuthModal: () => void;
  onToggleCopilot: () => void;
  onOpenAuditTab: () => void;
  onToggleConsole: () => void;
}

const KINEMATIC_ITEMS: Array<{
  id: WorkshopId;
  code: string;
  label: string;
  desc: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'kinematics', code: 'ISO', label: 'Schéma Cinématique', desc: 'Mode libre interactif (Ctrl+K, 1-9)', Icon: Cog },
  { id: 'joints', code: '20', label: '20 Liaisons & Torseurs', desc: 'Catalogue NF EN ISO 3952 & API', Icon: GitFork },
  { id: 'ingestion', code: 'OCR', label: 'Ingestion Média', desc: 'PDF, image, vidéo → schéma', Icon: UploadCloud },
];

const SYSML_ITEMS: Array<{
  id: WorkshopId;
  code: string;
  label: string;
  desc: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'sysml-home', code: 'studio', label: 'Studio SysML', desc: 'Canevas direct · 7 diagrammes', Icon: LayoutDashboard },
  { id: 'sysml-req', code: 'req', label: 'Exigences', desc: 'Cahier des charges & matrice', Icon: ClipboardCheck },
  { id: 'sysml-bdd', code: 'bdd', label: 'Définition Blocs', desc: 'Hiérarchie & paramètres', Icon: Boxes },
  { id: 'sysml-ibd', code: 'ibd', label: 'Flux MEI (ibd)', desc: 'Chaînes énergie / info animées', Icon: Workflow },
  { id: 'sysml-stm', code: 'stm', label: 'États-Transitions', desc: 'Éditeur visuel + simulateur', Icon: GitCommitHorizontal },
  { id: 'sysml-seq', code: 'seq', label: 'Séquence', desc: 'Lignes de vie & messages SVG', Icon: ArrowRightLeft },
  { id: 'sysml-uc', code: 'uc', label: 'Cas d’Utilisation', desc: 'Acteurs, Frontière & include/extend', Icon: UserCheck },
  { id: 'sysml-act', code: 'act', label: 'Activités', desc: 'Actions, décisions & flux contrôle', Icon: Activity },
];

const PROJECT_ITEMS: Array<{
  id: WorkshopId;
  code: string;
  label: string;
  desc: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'workspace', code: 'LIVE', label: 'Multi-Work Cloud', desc: 'Workspaces Supabase & collab temps réel', Icon: FolderKanban },
  { id: 'export', code: 'PDF', label: 'Dossier & Exports', desc: 'Rapport technique, SVG, JSON, STEP', Icon: FileDown },
];

type OpenMenu = 'kin' | 'sysml' | 'proj' | 'modeling' | null;

export const TopNavHeader: React.FC<TopNavHeaderProps> = ({
  activeWorkshop,
  analysis,
  auditReport,
  geminiConfig,
  copilotOpen,
  consoleOpen,
  logCount,
  logs = [],
  openAmbiguitiesCount,
  userProfile,
  userEmail,
  onlineUsers,
  liveWorkersController,
  backendHealth,
  isSparkTheme = false,
  onActivateSpark,
  onOpenSysmlAdvanced,
  onOpenSiCad,
  onOpenAdvancedModeling,
  onToggleTheme,
  onOpenLiveCommandDeck,
  onOpenCommandPalette,
  onSelectWorkshop,
  onOpenApiModal,
  onOpenAuthModal,
  onToggleCopilot,
  onOpenAuditTab,
  onToggleConsole,
}) => {
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const isKinActive =
    activeWorkshop === 'kinematics' ||
    activeWorkshop === 'joints' ||
    activeWorkshop === 'ingestion';
  const activeKinLabel =
    activeWorkshop === 'joints'
      ? 'Liaisons'
      : activeWorkshop === 'ingestion'
        ? 'Ingestion'
        : 'Cinématique';

  const isSysmlActive = activeWorkshop.startsWith('sysml-') && activeWorkshop !== 'sysml-advanced';
  const activeSysmlCode = isSysmlActive ? activeWorkshop.replace('sysml-', '') : null;

  const isProjActive = activeWorkshop === 'workspace' || activeWorkshop === 'export';
  const activeProjLabel = activeWorkshop === 'export' ? 'Exports' : activeWorkshop === 'workspace' ? 'Multi-Work' : 'Projet';

  const isDoomActive = activeWorkshop === 'spark';
  const hasKey = geminiConfig.apiKey.trim().length > 0;
  const isHome = activeWorkshop === 'home';

  const statusPill =
    analysis.status === 'isostatique'
      ? { text: `h=0`, cls: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300', Icon: CheckCircle2 }
      : analysis.status === 'bloque' || analysis.status === 'hyperstatique_critique'
        ? { text: analysis.status === 'bloque' ? 'BLOQUÉ' : `h=${analysis.h}`, cls: 'border-rose-500/40 bg-rose-500/10 text-rose-300', Icon: OctagonAlert }
        : { text: `h=${analysis.h}`, cls: 'border-amber-500/40 bg-amber-500/10 text-amber-300', Icon: AlertTriangle };
  const StatusIcon = statusPill.Icon;

  const navClick = (id: WorkshopId) => {
    onSelectWorkshop(id);
    setOpenMenu(null);
    setMobileMenuOpen(false);
  };

  const triggerDoomSpark = () => {
    if (onActivateSpark) onActivateSpark();
    else navClick('spark');
    setOpenMenu(null);
    setMobileMenuOpen(false);
  };

  const displayName = userProfile?.display_name || userEmail?.split('@')[0] || null;
  const avatarColor = userProfile?.avatar_color || '#00F5D4';

  const activePillCls = isDoomActive
    ? 'bg-[#087A50]/22 text-[#20B879] ring-1 ring-[#20B879]/45'
    : 'bg-[#00F5D4]/15 text-[#00F5D4] ring-1 ring-[#00F5D4]/45';

  return (
    <header
      className={`sticky top-0 z-40 shrink-0 border-b backdrop-blur-md transition-colors duration-300 no-print ${
        isDoomActive
          ? 'border-[#D4AF37]/20 bg-[#020a06]/65 shadow-[0_12px_32px_-16px_rgba(0,0,0,0.85)]'
          : 'top-nav-glass border-slate-800/80'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-[1920px] items-center justify-between gap-2 px-3 lg:px-5">
        {/* ═══ ZONE 1: BRAND — SI-STUDIO + Signature RYAD YAZIDI ═══ */}
        <button
          type="button"
          onClick={() => navClick('home')}
          className="group flex shrink-0 items-center gap-2.5 whitespace-nowrap text-left focus:outline-none cursor-pointer"
        >
          <div
            className={`relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border p-1 transition ${
              isDoomActive
                ? 'border-emerald-400/55 bg-[#061812] shadow-[0_0_20px_-6px_rgba(32,184,121,0.55)]'
                : 'border-cyan-400/40 bg-[#070e1c] shadow-[0_0_20px_-4px_rgba(0,245,212,0.4)] group-hover:border-amber-300/65'
            }`}
          >
            <img
              src={isDoomActive ? '/si-spark-crest.svg' : '/brand-logo.png'}
              alt={isDoomActive ? 'Emblème SI-Spark' : 'Logo SI-STUDIO'}
              className="gear-spin-hover h-full w-full object-contain drop-shadow-[0_0_6px_rgba(0,245,212,0.45)]"
            />
          </div>
          <div className="flex flex-col justify-center leading-none whitespace-nowrap">
            <div className="flex items-center gap-1.5 font-display text-[14.5px] font-bold tracking-[0.08em] text-white">
              <span>
                SI-
                <span className={isDoomActive ? 'text-[#20B879]' : 'text-[#00F5D4]'}>STUDIO</span>
              </span>
            </div>
            <div className="mt-1 hidden font-mono text-[8.5px] font-medium tracking-wide text-amber-300/90 sm:block">
              Développement de RYAD YAZIDI
            </div>
          </div>
        </button>

        {/* ═══ ZONE 2: ORGANIZED HORIZONTAL NAVIGATION ═══ */}
        <nav
          ref={navRef}
          aria-label="Navigation principale SI-STUDIO"
          className={`hidden items-center gap-1 rounded-xl border p-1 shadow-[0_8px_28px_-14px_rgba(0,0,0,0.8)] lg:flex ${
            isDoomActive
              ? 'border-[#303943] bg-[#101419]/95'
              : 'border-slate-800/90 bg-[#070e1b]/88'
          }`}
        >
          {/* 1. Accueil */}
          <NavTab
            active={activeWorkshop === 'home'}
            doom={isDoomActive}
            onClick={() => navClick('home')}
            icon={<Home className="h-3.5 w-3.5" />}
            label="Accueil"
          />

          {/* 2. Cinématique Split (Schéma ISO / 20 Liaisons / Ingestion) */}
          <div className="relative inline-flex items-center">
            <button
              type="button"
              onClick={() => navClick('kinematics')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-l-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                isKinActive
                  ? activePillCls
                  : 'text-slate-300 hover:bg-white/5 hover:text-white'
              }`}
              title="Ouvrir l'éditeur Schéma Cinématique ISO 3952 (Mode Libre)"
            >
              <Cog className="h-3.5 w-3.5" />
              <span>{activeKinLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'kin' ? null : 'kin'))}
              aria-label="Sous-menu Cinématique & Liaisons"
              className={`inline-flex items-center rounded-r-lg px-1.5 py-1.5 text-xs transition cursor-pointer ${
                isKinActive
                  ? activePillCls
                  : 'text-slate-400 hover:bg-white/5 hover:text-white'
              }`}
            >
              <ChevronDown className={`h-3 w-3 transition-transform ${openMenu === 'kin' ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence>
              {openMenu === 'kin' && (
                <DropdownPanel widthClass="w-72" doom={isDoomActive} title="MÉCANIQUE & ISO 3952">
                  {KINEMATIC_ITEMS.map((item) => (
                    <DropdownItem
                      key={item.id}
                      active={activeWorkshop === item.id}
                      doom={isDoomActive}
                      item={item}
                      onClick={() => navClick(item.id)}
                    />
                  ))}
                </DropdownPanel>
              )}
            </AnimatePresence>
          </div>

          {/* 3. SysML Split (Lab + 7 Diagrammes) */}
          <div className="relative inline-flex items-center">
            <button
              type="button"
              onClick={() => navClick('sysml-home')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-l-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                isSysmlActive
                  ? activePillCls
                  : 'text-slate-300 hover:bg-white/5 hover:text-white'
              }`}
              title="Ouvrir SysML Lab (7 diagrammes + traçabilité)"
            >
              <Boxes className="h-3.5 w-3.5" />
              <span>
                {activeSysmlCode && activeSysmlCode !== 'home'
                  ? `SysML · ${activeSysmlCode}`
                  : 'SysML'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'sysml' ? null : 'sysml'))}
              aria-label="Sous-menu Diagrammes SysML"
              className={`inline-flex items-center rounded-r-lg px-1.5 py-1.5 text-xs transition cursor-pointer ${
                isSysmlActive
                  ? activePillCls
                  : 'text-slate-400 hover:bg-white/5 hover:text-white'
              }`}
            >
              <ChevronDown className={`h-3 w-3 transition-transform ${openMenu === 'sysml' ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence>
              {openMenu === 'sysml' && (
                <DropdownPanel widthClass="w-[450px]" gridCols="grid-cols-2" doom={isDoomActive} title="SUITE SYSML — 7 DIAGRAMMES">
                  {SYSML_ITEMS.map((item) => (
                    <DropdownItem
                      key={item.id}
                      active={activeWorkshop === item.id}
                      doom={isDoomActive}
                      item={item}
                      onClick={() => navClick(item.id)}
                    />
                  ))}
                </DropdownPanel>
              )}
            </AnimatePresence>
          </div>

          {/* 4. System Design */}
          <NavTab
            active={activeWorkshop === 'system-design'}
            doom={isDoomActive}
            onClick={() => navClick('system-design')}
            icon={<Network className="h-3.5 w-3.5" />}
            label="System Design"
          />

          {/* 5. Projet Dropdown (Multi-Work Cloud + Exports + Muse CLI) */}
          <div className="relative inline-flex items-center">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'proj' ? null : 'proj'))}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                isProjActive
                  ? activePillCls
                  : 'text-slate-300 hover:bg-white/5 hover:text-white'
              }`}
              title="Multi-Work Cloud, Exports & Terminal Muse CLI"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>{activeProjLabel}</span>
              {onlineUsers.length > 1 && (
                <span className="rounded-full bg-emerald-500/25 px-1.5 font-mono text-[9px] font-bold text-emerald-300">
                  {onlineUsers.length}
                </span>
              )}
              <ChevronDown className={`h-3 w-3 opacity-80 transition-transform ${openMenu === 'proj' ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence>
              {openMenu === 'proj' && (
                <DropdownPanel widthClass="w-72" doom={isDoomActive} title="COLLABORATION & LIVRABLES">
                  {PROJECT_ITEMS.map((item) => (
                    <DropdownItem
                      key={item.id}
                      active={activeWorkshop === item.id}
                      doom={isDoomActive}
                      item={item}
                      onClick={() => navClick(item.id)}
                    />
                  ))}
                  <div className="my-1 border-t border-slate-800/80" />
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onToggleConsole();
                    }}
                    className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-slate-300 transition hover:bg-white/5 hover:text-white cursor-pointer"
                  >
                    <Terminal className="mt-0.5 h-4 w-4 shrink-0 text-[#20B879]" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11.5px] font-semibold">
                        <span>Terminal · Muse CLI</span>
                        <span className="rounded bg-[#063C2C] px-1 py-0.5 font-mono text-[8px] uppercase text-[#20B879]">
                          CLI
                        </span>
                      </div>
                      <div className="truncate text-[9.5px] text-slate-400">
                        Console télémétrie & commandes Muse
                      </div>
                    </div>
                  </button>
                </DropdownPanel>
              )}
            </AnimatePresence>
          </div>

          {/* Separator */}
          <span
            className={`mx-1 h-5 w-px ${isDoomActive ? 'bg-[#A88A50]/45' : 'bg-slate-700/80'}`}
            aria-hidden="true"
          />

          {/* The two top-level premium destinations are deliberately presented as a matched pair. */}
          <div className="si-premium-suite-switcher" role="group" aria-label="Les deux espaces Premium SI-Studio">
          {/* 6. DEDICATED PRO WORKSPACE: Advanced Modeling */}
          <div className="relative inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                if (onOpenAdvancedModeling) onOpenAdvancedModeling('sicad');
                else navClick('modeling');
              }}
              aria-label="Ouvrir Advanced Modeling dans SI-CAD 3D"
              title="Ouvrir Advanced Modeling PRO · SI-CAD 3D"
              className={`si-premium-advanced-button inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 py-1.5 text-xs font-semibold tracking-wide transition cursor-pointer ${
                activeWorkshop === 'modeling' ? 'is-active text-white' : 'text-cyan-100 hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5 shrink-0 text-[#00F0FF]" />
              <span className="font-display text-[11px] font-bold">
                Advanced <span className="text-[#00F0FF]">Modeling</span>
              </span>
              <span className="hidden rounded border border-[#7000FF]/50 bg-[#7000FF]/20 px-1 py-0.5 font-mono text-[7.5px] font-bold uppercase tracking-widest text-violet-200 2xl:inline">
                PRO
              </span>
            </button>
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'modeling' ? null : 'modeling'))}
              aria-label="Afficher les moteurs Advanced Modeling"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'modeling'}
              title="Choisir SI-CAD, IDE Pro 3D ou Arduino Studio"
              className={`inline-flex h-9 w-7 shrink-0 items-center justify-center rounded-lg border transition cursor-pointer ${activeWorkshop === 'modeling' ? 'border-[#00F0FF]/35 bg-[#00F0FF]/10 text-cyan-100' : 'border-slate-700/75 bg-[#050b18]/90 text-slate-400 hover:border-[#00F0FF]/55 hover:text-white'}`}
            >
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${openMenu === 'modeling' ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence>
              {openMenu === 'modeling' && (
                <DropdownPanel widthClass="w-80" doom={false} title="ADVANCED MODELING · PRO SUITE">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      if (onOpenAdvancedModeling) onOpenAdvancedModeling('sicad');
                      else navClick('modeling');
                    }}
                    className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-slate-200 transition hover:bg-[#00F0FF]/10 hover:text-white cursor-pointer"
                  >
                    <Box className="mt-0.5 h-4 w-4 shrink-0 text-[#00F0FF]" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11.5px] font-semibold">
                        <span>01 · SI-CAD 3D</span>
                        <span className="rounded bg-[#00F0FF]/15 px-1 py-0.5 font-mono text-[8px] font-bold uppercase text-[#00F0FF]">
                          CSG
                        </span>
                      </div>
                      <div className="text-[9.5px] text-slate-400">
                        Esquisse 2D, Extrude/Revolve, Booléens BVH-CSG, Perçage ISO, Gizmo 3D, STEP
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      if (onOpenAdvancedModeling) onOpenAdvancedModeling('ide3d');
                      else navClick('modeling');
                    }}
                    className="mt-1 flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-slate-200 transition hover:bg-[#7000FF]/15 hover:text-white cursor-pointer"
                  >
                    <Code2 className="mt-0.5 h-4 w-4 shrink-0 text-violet-300" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11.5px] font-semibold">
                        <span>02 · IDE Pro 3D</span>
                        <span className="rounded bg-violet-500/20 px-1 py-0.5 font-mono text-[8px] font-bold uppercase text-violet-200">
                          C# / GLSL
                        </span>
                      </div>
                      <div className="text-[9.5px] text-slate-400">
                        Éditeur 0ms + Monaco, AST C# zéro-eval, CSG en code, shaders GLSL, → SI-CAD
                      </div>
                    </div>
                  </button>
                </DropdownPanel>
              )}
            </AnimatePresence>
          </div>

          {/* 7. PREMIUM CTA: SI-Spark */}
          <motion.button
            type="button"
            whileHover={{ scale: 1.025 }}
            whileTap={{ scale: 0.97 }}
            onClick={triggerDoomSpark}
            title="Ouvrir SI-Spark — Forge IA Multimodale (12 Agents & 14 Providers)"
            className={`si-premium-spark-button group relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold tracking-wide text-emerald-50 cursor-pointer ${isDoomActive ? 'is-active' : ''}`}
          >
            <Sparkles className={`h-3.5 w-3.5 shrink-0 ${isDoomActive ? 'text-amber-200' : 'text-emerald-300'}`} />
            <span className="font-display text-[11.5px] font-bold tracking-wider">
              SI-<span className={isDoomActive ? 'text-amber-200' : 'text-[#2ee59d]'}>Spark</span>
            </span>
            <span className="hidden rounded border border-amber-300/45 bg-amber-400/15 px-1 py-0.5 font-mono text-[7.5px] font-bold uppercase tracking-widest text-amber-200 xl:inline">
              IA
            </span>
          </motion.button>
          <button
            type="button"
            onClick={() => {
              setOpenMenu(null);
              if (onOpenSiCad) onOpenSiCad();
              else navClick('si-cad');
            }}
            aria-label="Ouvrir SI CAD"
            title="SI CAD · browser-native geometry workbench"
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 py-1.5 text-xs font-bold tracking-wide transition cursor-pointer ${
              activeWorkshop === 'si-cad'
                ? 'border-sky-300/60 bg-sky-400/15 text-sky-100'
                : 'border-[#31414b] bg-[#111920] text-sky-200 hover:border-sky-400/50 hover:bg-sky-400/[.08]'
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            <span className="font-display text-[10px] tracking-wider">SI-CAD 3D</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setOpenMenu(null);
              onOpenSysmlAdvanced?.();
              if (!onOpenSysmlAdvanced) navClick('sysml-advanced');
            }}
            aria-label="Ouvrir SYSML ADVANCED"
            title="SYSML ADVANCED · atelier MBSE indépendant"
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 py-1.5 text-xs font-bold tracking-wide transition cursor-pointer ${
              activeWorkshop === 'sysml-advanced'
                ? 'border-cyan-300/60 bg-cyan-400/15 text-cyan-100'
                : 'border-[#263745] bg-[#0d151d] text-cyan-200 hover:border-cyan-400/50 hover:bg-cyan-400/[.08]'
            }`}
          >
            <Boxes className="h-3.5 w-3.5" />
            <span className="font-display text-[10px] tracking-wider">SYSML ADVANCED</span>
          </button>
          </div>
        </nav>

        {/* ═══ ZONE 3: CLEAN ALIGNED UTILITY CLUSTER ═══ */}
        <div className="si-header-tools flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            title="Ouvrir la palette de commandes (Ctrl/Cmd+K)"
            aria-label="Ouvrir la palette de commandes"
            className="si-header-action inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700/70 bg-[#101419]/80 px-2 font-mono text-[10px] text-slate-300 transition hover:border-slate-500 hover:text-white cursor-pointer"
          >
            <Command className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Commandes</span>
            <kbd className="hidden rounded border border-white/10 px-1 py-0.5 text-[8px] 2xl:inline">⌘K</kbd>
          </button>
          {onToggleTheme && isSparkTheme && !isDoomActive && (
            <button
              type="button"
              onClick={onToggleTheme}
              title="Revenir au thème standard SI-STUDIO"
              className="si-header-action hidden h-8 items-center gap-1 rounded-lg border border-amber-400/45 bg-amber-400/10 px-2 font-mono text-[9.5px] font-semibold text-amber-200 transition hover:bg-amber-400/20 sm:inline-flex cursor-pointer"
            >
              <Palette className="h-3.5 w-3.5" />
            </button>
          )}

          {/* Live Express 5 Backend Heartbeat Indicator */}
          {backendHealth && (
            <button
              type="button"
              onClick={onToggleConsole}
              aria-label={`État API : ${backendHealth.status === 'online' ? 'en ligne' : backendHealth.status === 'checking' ? 'vérification' : 'hors ligne'}`}
              title={
                backendHealth.status === 'online'
                  ? `Backend Express 5 EN LIGNE (${backendHealth.latencyMs ?? 0} ms · ${backendHealth.node ?? 'Node'} · ${backendHealth.configuredProviders ?? 0}/${backendHealth.totalProviders ?? 14} providers)`
                  : backendHealth.status === 'checking'
                    ? 'Vérification du serveur API Express 5…'
                    : 'Backend Express 5 hors ligne — mode local actif'
              }
              className={`si-header-action si-header-health hidden h-8 items-center gap-1.5 rounded-lg border px-2.5 font-mono text-[10px] font-semibold transition xl:inline-flex cursor-pointer ${
                backendHealth.status === 'online'
                  ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300 hover:border-emerald-400'
                  : backendHealth.status === 'checking'
                    ? 'border-slate-700 bg-slate-900/70 text-slate-400'
                    : 'border-amber-500/40 bg-amber-950/35 text-amber-300'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  backendHealth.status === 'online'
                    ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]'
                    : backendHealth.status === 'checking'
                      ? 'animate-pulse bg-slate-400'
                      : 'bg-amber-400'
                }`}
              />
              <span>API</span>
            </button>
          )}

          {!isHome && (
            <button
              type="button"
              onClick={onOpenAuditTab}
              className={`si-header-action si-header-qc hidden items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[10px] font-semibold transition xl:inline-flex cursor-pointer ${statusPill.cls}`}
              aria-label={`Ouvrir le contrôle qualité : ${statusPill.text}, score ${auditReport.score} sur 100`}
              title={`Hyperstaticité ${statusPill.text} · Audit SysML ${auditReport.score}/100`}
            >
              <StatusIcon className="h-3 w-3" />
              <span>{statusPill.text}</span>
              <span className="opacity-40">·</span>
              <span>QC {auditReport.score}</span>
            </button>
          )}

          {liveWorkersController && (
            <div className="hidden xl:block">
              <LiveWorkersHudWidget
                controller={liveWorkersController}
                onOpenCommandDeck={() => {
                  if (onOpenLiveCommandDeck) onOpenLiveCommandDeck();
                  else navClick('spark');
                }}
              />
            </div>
          )}

          {/* Terminal / Muse CLI toggle — accessible from EVERY page */}
          <button
            type="button"
            onClick={onToggleConsole}
            className={`si-header-action si-header-cli relative inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[10px] font-semibold transition cursor-pointer ${
              consoleOpen
                ? 'border-[#20B879]/70 bg-[#063C2C]/60 text-[#20B879]'
                : 'border-slate-800 bg-[#101419]/80 text-slate-300 hover:border-[#20B879]/45 hover:text-white'
            }`}
            aria-label={`Ouvrir Terminal et Muse CLI, ${logCount} journaux`}
            title={`Ouvrir Terminal & Muse CLI (${logCount} logs)`}
          >
            <Terminal className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">CLI</span>
          </button>

          {/* API Key quick trigger */}
          <button
            type="button"
            onClick={onOpenApiModal}
            className={`si-header-action si-header-api-key inline-flex items-center gap-1.5 rounded-lg border px-2 py-1.5 font-mono text-[10.5px] font-medium transition cursor-pointer ${
              hasKey
                ? 'border-[#087A50]/65 bg-[#063C2C]/45 text-[#20B879] hover:bg-[#063C2C]/75'
                : 'border-slate-700/90 bg-[#101419]/80 text-slate-300 hover:border-cyan-400/50 hover:text-white'
            }`}
            aria-label={hasKey ? `Gemini actif, modèle ${geminiConfig.model}` : 'Configurer la clé API Gemini'}
            title={hasKey ? `Gemini actif (${geminiConfig.model})` : 'Configurer la clé API Gemini'}
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span
              className={`h-1.5 w-1.5 rounded-full ${hasKey ? 'bg-[#20B879]' : 'bg-amber-400/75'}`}
              aria-hidden="true"
            />
          </button>

          {/* Copilot IA — accessible from EVERY page */}
          <button
            type="button"
            onClick={onToggleCopilot}
            className={`si-header-action relative inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition cursor-pointer ${
              copilotOpen
                ? isDoomActive
                  ? 'border-[#20B879]/75 bg-[#063C2C]/70 text-[#2ee59d]'
                  : 'border-[#00F5D4]/65 bg-[#00F5D4]/15 text-[#00F5D4]'
                : 'border-slate-700/90 bg-[#0d1420]/90 text-slate-200 hover:border-cyan-400/55 hover:text-white'
            }`}
            title="Ouvrir Copilote & Auditeur IA (Agent 4)"
          >
            <MessageSquareCode className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden text-[11px] 2xl:inline">Copilot</span>
            {openAmbiguitiesCount > 0 && (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 font-mono text-[9px] font-bold leading-none text-slate-950">
                {openAmbiguitiesCount}
              </span>
            )}
          </button>

          {/* Notifications */}
          <NotificationCenter
            logs={logs}
            openAmbiguitiesCount={openAmbiguitiesCount}
            onOpenConsole={onToggleConsole}
            onOpenAudit={onOpenAuditTab}
          />

          {/* Account / Profile — crisp centered circular avatar pill */}
          <button
            type="button"
            onClick={onOpenAuthModal}
            className={`si-account-button group inline-flex h-8 shrink-0 items-center justify-center gap-2 rounded-full border pl-1 pr-2.5 text-xs font-semibold transition cursor-pointer ${
              displayName
                ? 'border-cyan-400/45 bg-gradient-to-r from-[#0a1b2a] to-[#0d2230] text-white shadow-[0_0_16px_-6px_rgba(0,245,212,0.5)] hover:border-cyan-300'
                : 'border-slate-700/90 bg-[#0d1420]/95 text-slate-100 hover:border-amber-300/60 hover:bg-[#131d2d]'
            }`}
            title={displayName ? `Connecté : ${userEmail}` : 'Créer un compte / Connexion Supabase Cloud'}
            aria-label={displayName ? `Compte de ${displayName}` : 'Connexion ou création de compte'}
          >
            {displayName ? (
              <>
                <span className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full ring-1 ring-white/30">
                  <span
                    className="flex h-full w-full items-center justify-center rounded-full font-display text-[10.5px] font-bold leading-none text-slate-950"
                    style={{ backgroundColor: avatarColor }}
                  >
                    {displayName
                      .trim()
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((p) => p[0]?.toUpperCase() ?? '')
                      .join('') || 'U'}
                  </span>
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-[#0a1b2a]"
                  />
                </span>
                <span className="hidden max-w-[92px] truncate leading-none md:inline">
                  {displayName}
                </span>
                <Cloud className="hidden h-3 w-3 shrink-0 text-emerald-300 xl:inline" />
              </>
            ) : (
              <>
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-cyan-400/40 bg-cyan-500/15 text-[#00F5D4] transition group-hover:border-amber-300/60 group-hover:text-amber-200">
                  <UserCircle2 className="h-3.5 w-3.5" />
                </span>
                <span className="hidden leading-none md:inline">Compte</span>
              </>
            )}
          </button>

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="si-header-action inline-flex rounded-lg border border-slate-700 bg-slate-900/80 p-1.5 text-slate-200 lg:hidden cursor-pointer"
            aria-label="Menu navigation"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* ═══ RESPONSIVE MOBILE DRAWER ═══ */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden border-t border-slate-800 bg-[#080A0D]/98 px-3 py-3 lg:hidden"
          >
            <div className="mb-2.5 flex items-center justify-between rounded-lg border border-amber-400/35 bg-[#0c1322] px-3 py-1.5 font-mono text-[10px] text-amber-200">
              <span>Développement de RYAD YAZIDI</span>
            </div>
            <div className="mb-2.5 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (onOpenAdvancedModeling) onOpenAdvancedModeling('sicad');
                  else navClick('modeling');
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#00F0FF]/45 bg-[#00F0FF]/12 px-3 py-2 font-mono text-[10.5px] font-bold text-[#00F0FF]"
              >
                <Box className="h-3.5 w-3.5" /> SI-CAD 3D
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (onOpenAdvancedModeling) onOpenAdvancedModeling('ide3d');
                  else navClick('modeling');
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-violet-400/45 bg-violet-500/15 px-3 py-2 font-mono text-[10.5px] font-bold text-violet-200"
              >
                <Code2 className="h-3.5 w-3.5" /> IDE Pro 3D
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (onOpenAdvancedModeling) onOpenAdvancedModeling('arduino');
                  else navClick('modeling');
                }}
                className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300/35 bg-emerald-400/[.08] px-3 py-2 font-mono text-[10.5px] font-bold text-emerald-100"
              >
                <Cpu className="h-3.5 w-3.5" /> Arduino Studio · Spark
              </button>
            </div>
            <div className="hidden items-center justify-between rounded-lg border border-amber-400/35 bg-[#0c1322] px-3 py-1.5 font-mono text-[10px] text-amber-200">
              <span>SI-STUDIO · ISO 3952 · SysML</span>
              <strong className="font-semibold">Développement de RYAD YAZIDI</strong>
            </div>

            {/* SI-Spark featured mobile banner */}
            <button
              type="button"
              onClick={triggerDoomSpark}
              className="mb-2.5 flex w-full items-center justify-between rounded-xl border border-emerald-400/50 bg-gradient-to-r from-[#072e20] via-[#0c221b] to-[#131d19] px-3.5 py-2.5 text-left"
            >
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-400/45 bg-black/50 p-1">
                  <img src="/si-spark-crest.svg" alt="Emblème SI-Spark" className="h-full w-full object-contain" />
                </div>
                <div>
                  <div className="font-display text-xs font-bold tracking-wider text-white">
                    SI-<span className="text-[#2ee59d]">Spark</span>
                  </div>
                  <div className="font-mono text-[9px] uppercase tracking-widest text-emerald-200/80">
                    Forge IA · 12 Agents · 14 Providers
                  </div>
                </div>
              </div>
              <span className="rounded-lg border border-emerald-400/55 bg-emerald-500/20 px-2.5 py-0.5 font-mono text-[8.5px] font-bold text-emerald-200">
                OUVRIR
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                if (onOpenSiCad) onOpenSiCad();
                else navClick('si-cad');
              }}
              className="mb-2.5 flex w-full items-center justify-between border border-sky-400/35 bg-[#10191f] px-3.5 py-2.5 text-left"
            >
              <div className="flex items-center gap-2.5">
                <Box className="h-5 w-5 text-sky-300" />
                <div><div className="font-display text-xs font-bold tracking-wider text-sky-100">SI CAD</div><div className="font-mono text-[9px] uppercase tracking-widest text-slate-500">Geometry workbench · browser WebGL</div></div>
              </div>
              <span className="font-mono text-[8.5px] text-sky-200">OPEN</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                if (onOpenSysmlAdvanced) onOpenSysmlAdvanced();
                else navClick('sysml-advanced');
              }}
              className="mb-2.5 flex w-full items-center justify-between border border-cyan-400/35 bg-[#0c151c] px-3.5 py-2.5 text-left"
            >
              <div className="flex items-center gap-2.5">
                <Boxes className="h-5 w-5 text-cyan-300" />
                <div><div className="font-display text-xs font-bold tracking-wider text-cyan-100">SYSML ADVANCED</div><div className="font-mono text-[9px] uppercase tracking-widest text-slate-500">Independent MBSE workspace</div></div>
              </div>
              <span className="font-mono text-[8.5px] text-cyan-200">OPEN</span>
            </button>

            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {[
                { id: 'home' as WorkshopId, label: 'Accueil', Icon: Home },
                ...KINEMATIC_ITEMS,
                { id: 'sysml-home' as WorkshopId, label: 'SysML Lab (7)', Icon: LayoutDashboard },
                { id: 'sysml-req' as WorkshopId, label: 'SysML · req', Icon: ClipboardCheck },
                { id: 'sysml-bdd' as WorkshopId, label: 'SysML · bdd', Icon: Boxes },
                { id: 'sysml-ibd' as WorkshopId, label: 'SysML · ibd', Icon: Workflow },
                { id: 'system-design' as WorkshopId, label: 'System Design', Icon: Network },
                ...PROJECT_ITEMS,
              ].map((item) => {
                const Icon = item.Icon;
                const act = activeWorkshop === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navClick(item.id)}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition ${
                      act
                        ? 'border-[#00F5D4]/60 bg-[#00F5D4]/15 text-[#00F5D4]'
                        : 'border-slate-800 bg-[#101419]/90 text-slate-300'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onToggleConsole();
                }}
                className="flex items-center gap-2 rounded-lg border border-[#087A50]/45 bg-[#063C2C]/35 px-2.5 py-2 text-left text-xs font-medium text-[#20B879]"
              >
                <Terminal className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Muse CLI</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
};

const NavTab: React.FC<{
  active: boolean;
  doom: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}> = ({ active, doom, onClick, icon, label }) => (
  <motion.button
    type="button"
    whileTap={{ scale: 0.97 }}
    onClick={onClick}
    className={`relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
      active
        ? doom
          ? 'text-[#20B879]'
          : 'text-[#00F5D4]'
        : 'text-slate-300 hover:bg-white/5 hover:text-white'
    }`}
  >
    {active && (
      <motion.span
        layoutId="topnav-active-pill"
        transition={{ type: 'spring', stiffness: 460, damping: 34 }}
        className={`absolute inset-0 rounded-lg ${
          doom
            ? 'bg-[#087A50]/22 ring-1 ring-[#20B879]/45'
            : 'bg-[#00F5D4]/14 ring-1 ring-[#00F5D4]/45 shadow-[0_0_16px_-4px_rgba(0,245,212,0.45)]'
        }`}
      />
    )}
    <span className="relative z-10 inline-flex items-center gap-1.5">
      {icon}
      <span>{label}</span>
    </span>
  </motion.button>
);

const DropdownPanel: React.FC<{
  title: string;
  widthClass: string;
  gridCols?: string;
  doom: boolean;
  children: React.ReactNode;
}> = ({ title, widthClass, gridCols = 'grid-cols-1', doom, children }) => (
  <motion.div
    initial={{ opacity: 0, y: 8, scale: 0.98 }}
    animate={{ opacity: 1, y: 0, scale: 1 }}
    exit={{ opacity: 0, y: 6, scale: 0.98 }}
    transition={{ duration: 0.15, ease: 'easeOut' }}
    className={`absolute left-0 top-full z-50 mt-2 ${widthClass} rounded-xl border p-2 shadow-[0_24px_64px_-16px_rgba(0,0,0,0.92)] backdrop-blur-xl ${
      doom
        ? 'border-[#303943] bg-[#0B0F13]/98'
        : 'border-slate-700/80 bg-[#07101f]/98'
    }`}
  >
    <div className="mb-1.5 flex items-center justify-between border-b border-white/5 px-2 pb-1 font-mono text-[8.5px] font-semibold uppercase tracking-[0.2em] text-[#68737E]">
      <span>{title}</span>
      <span className="text-[#A88A50]">SI-SPARK</span>
    </div>
    <div className={`grid gap-1 ${gridCols}`}>{children}</div>
  </motion.div>
);

const DropdownItem: React.FC<{
  item: {
    id: WorkshopId;
    code: string;
    label: string;
    desc: string;
    Icon: React.FC<{ className?: string }>;
  };
  active: boolean;
  doom: boolean;
  onClick: () => void;
}> = ({ item, active, doom, onClick }) => {
  const Icon = item.Icon;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition cursor-pointer ${
        active
          ? doom
            ? 'bg-[#087A50]/22 text-white ring-1 ring-[#20B879]/45'
            : 'bg-[#00F5D4]/15 text-white ring-1 ring-[#00F5D4]/40'
          : 'text-slate-300 hover:bg-white/5 hover:text-white'
      }`}
    >
      <Icon
        className={`mt-0.5 h-4 w-4 shrink-0 ${
          active ? (doom ? 'text-[#20B879]' : 'text-[#00F5D4]') : 'text-slate-400'
        }`}
      />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-[11.5px] font-semibold">
          <span className="truncate">{item.label}</span>
          <span
            className={`rounded px-1 py-0.5 font-mono text-[8px] uppercase ${
              doom
                ? 'bg-[#191F25] text-[#20B879]'
                : 'bg-slate-800 text-cyan-300'
            }`}
          >
            {item.code}
          </span>
        </div>
        <div className="truncate text-[9.5px] text-slate-400">{item.desc}</div>
      </div>
    </button>
  );
};
