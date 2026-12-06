import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Home,
  Cog,
  Sparkles,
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
  isSparkTheme?: boolean;
  onActivateSpark?: () => void;
  onToggleTheme?: () => void;
  onOpenLiveCommandDeck?: () => void;
  onSelectWorkshop: (id: WorkshopId) => void;
  onOpenApiModal: () => void;
  onOpenAuthModal: () => void;
  onToggleCopilot: () => void;
  onOpenAuditTab: () => void;
  onToggleConsole: () => void;
}

const SYSML_ITEMS: Array<{
  id: WorkshopId;
  code: string;
  label: string;
  desc: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'sysml-home', code: 'home', label: 'Studio SysML (7 diag.)', desc: 'Cockpit, traçabilité & exports Zod', Icon: LayoutDashboard },
  { id: 'sysml-req', code: 'req', label: 'Exigences', desc: 'Cahier des charges & matrice', Icon: ClipboardCheck },
  { id: 'sysml-bdd', code: 'bdd', label: 'Définition Blocs', desc: 'Hiérarchie & paramètres', Icon: Boxes },
  { id: 'sysml-ibd', code: 'ibd', label: 'Flux MEI (ibd)', desc: 'Chaînes énergie / info animées', Icon: Workflow },
  { id: 'sysml-stm', code: 'stm', label: 'États-Transitions', desc: 'Éditeur visuel + simulateur', Icon: GitCommitHorizontal },
  { id: 'sysml-seq', code: 'seq', label: 'Séquence', desc: 'Lignes de vie & messages SVG', Icon: ArrowRightLeft },
  { id: 'sysml-uc', code: 'uc', label: 'Cas d’Utilisation', desc: 'Acteurs, Frontière & include/extend', Icon: UserCheck },
  { id: 'sysml-act', code: 'act', label: 'Activités', desc: 'Actions, décisions & flux contrôle', Icon: Activity },
];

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
  isSparkTheme = false,
  onActivateSpark,
  onToggleTheme,
  onOpenLiveCommandDeck,
  onSelectWorkshop,
  onOpenApiModal,
  onOpenAuthModal,
  onToggleCopilot,
  onOpenAuditTab,
  onToggleConsole,
}) => {
  const [sysmlOpen, setSysmlOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const sysmlRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (sysmlRef.current && !sysmlRef.current.contains(e.target as Node)) {
        setSysmlOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const isSysmlActive =
    activeWorkshop === 'sysml-home' ||
    activeWorkshop === 'sysml-req' ||
    activeWorkshop === 'sysml-bdd' ||
    activeWorkshop === 'sysml-ibd' ||
    activeWorkshop === 'sysml-stm' ||
    activeWorkshop === 'sysml-seq' ||
    activeWorkshop === 'sysml-uc' ||
    activeWorkshop === 'sysml-act';
  const activeSysmlCode = isSysmlActive ? activeWorkshop.replace('sysml-', '') : null;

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
    setSysmlOpen(false);
    setMobileMenuOpen(false);
  };

  const displayName = userProfile?.display_name || userEmail?.split('@')[0] || null;
  const avatarColor = userProfile?.avatar_color || '#00F5D4';

  return (
    <header className="top-nav-glass sticky top-0 z-40 shrink-0 no-print">
      <div className="flex h-15 items-center justify-between gap-3 px-3 lg:px-5">
        {/* LEFT: Brand Logo + SI-Studio + Signature obligatoire */}
        <button
          type="button"
          onClick={() => navClick('home')}
          className="group flex shrink-0 items-center gap-2.5 whitespace-nowrap text-left focus:outline-none"
        >
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cyan-400/35 bg-[#070d1b] p-1 shadow-[0_0_20px_-4px_rgba(0,245,212,0.45)] transition group-hover:border-amber-400/60 group-hover:shadow-[0_0_22px_-4px_rgba(245,158,11,0.5)]">
            <img
              src="/brand-logo.png"
              alt="SI-Studio Logo"
              className="gear-spin-hover h-full w-full object-contain drop-shadow-[0_0_6px_rgba(0,245,212,0.45)]"
            />
          </div>
          <div className="leading-tight whitespace-nowrap">
            <div className="flex items-center gap-1.5 font-display text-[13px] font-bold tracking-wider text-white">
              <span>
                SI-<span className={isSparkTheme ? 'text-amber-400' : 'text-[#00F5D4]'}>Studio</span>
              </span>
              <span className="hidden whitespace-nowrap rounded-md border border-amber-400/40 bg-amber-500/12 px-1.5 py-0.5 font-mono text-[8.5px] font-semibold tracking-normal text-amber-200 sm:inline">
                Développement de RYAD YAZIDI
              </span>
            </div>
            <div className="hidden font-mono text-[8px] uppercase tracking-[0.14em] text-[#A3AFBF] sm:block">
              ENGINEERING INTELLIGENCE PLATFORM
            </div>
          </div>
        </button>

        {/* CENTER: Grouped Horizontal Navigation (1. Ingénierie | 2. SI-SPARK Premium) */}
        <nav className="hidden items-center gap-0.5 rounded-2xl border border-slate-800/90 bg-[#070e1b]/85 p-1 shadow-[0_8px_32px_-12px_rgba(0,0,0,0.75)] backdrop-blur-xl lg:flex">
          {/* Famille 1 : Espace Ingénierie */}
          <TabBtn
            active={activeWorkshop === 'home'}
            onClick={() => navClick('home')}
            icon={<Home className="h-3.5 w-3.5" />}
            label="Accueil"
          />
          <TabBtn
            active={activeWorkshop === 'kinematics'}
            onClick={() => navClick('kinematics')}
            icon={<Cog className="h-3.5 w-3.5" />}
            label="Schéma ISO"
          />
          <TabBtn
            active={activeWorkshop === 'joints'}
            onClick={() => navClick('joints')}
            icon={<GitFork className="h-3.5 w-3.5" />}
            label="Liaisons"
          />

          {/* SysML Split Button : clic direct ouvre SysMLWorkspaceHub (sysml-home), chevron ouvre accès rapide */}
          <div className="relative inline-flex shrink-0 items-center" ref={sysmlRef}>
            <button
              type="button"
              onClick={() => navClick('sysml-home')}
              title="Ouvrir l’espace complet SysML (Home Page + REQ + BDD + IBD)"
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-l-xl px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                isSysmlActive
                  ? 'bg-[#00F5D4]/15 text-[#00F5D4] ring-1 ring-[#00F5D4]/45'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
              }`}
            >
              <Boxes className="h-3.5 w-3.5" />
              <span>{activeSysmlCode ? `SysML · ${activeSysmlCode}` : 'SysML'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSysmlOpen((v) => !v)}
              aria-label="Menu rapide des diagrammes SysML"
              className={`inline-flex shrink-0 items-center rounded-r-xl px-1.5 py-1.5 text-xs transition cursor-pointer ${
                isSysmlActive
                  ? 'bg-[#00F5D4]/15 text-[#00F5D4] ring-1 ring-[#00F5D4]/45'
                  : 'text-slate-400 hover:bg-slate-800/80 hover:text-white'
              }`}
            >
              <ChevronDown className={`h-3 w-3 opacity-80 transition-transform ${sysmlOpen ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence>
            {sysmlOpen && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.97 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className="absolute left-0 top-full z-50 mt-2 grid w-[440px] grid-cols-2 gap-1 rounded-2xl border border-slate-700/80 bg-[#07101f]/98 p-2 shadow-[0_24px_64px_-16px_rgba(0,0,0,0.85)] backdrop-blur-xl"
              >
                {SYSML_ITEMS.map((item) => {
                  const Icon = item.Icon;
                  const act = activeWorkshop === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navClick(item.id)}
                      className={`flex w-full items-start gap-2 rounded-xl px-2.5 py-2 text-left transition cursor-pointer ${
                        act
                          ? 'bg-[#00F5D4]/15 text-white ring-1 ring-[#00F5D4]/40'
                          : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                      }`}
                    >
                      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${act ? 'text-[#00F5D4]' : 'text-slate-400'}`} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11.5px] font-semibold">
                          <span className="truncate">{item.label}</span>
                          <span className="rounded bg-slate-800 px-1 py-0.5 font-mono text-[8.5px] uppercase text-cyan-300">
                            {item.code}
                          </span>
                        </div>
                        <div className="truncate text-[9.5px] text-slate-400">{item.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </motion.div>
            )}
            </AnimatePresence>
          </div>

          <TabBtn
            active={activeWorkshop === 'ingestion'}
            onClick={() => navClick('ingestion')}
            icon={<UploadCloud className="h-3.5 w-3.5" />}
            label="Ingestion"
          />
          <TabBtn
            active={activeWorkshop === 'system-design'}
            onClick={() => navClick('system-design')}
            icon={<Network className="h-3.5 w-3.5" />}
            label="System Design"
          />
          <TabBtn
            active={activeWorkshop === 'workspace'}
            onClick={() => navClick('workspace')}
            icon={<FolderKanban className="h-3.5 w-3.5" />}
            label="Multi-Work"
            badge={onlineUsers.length > 1 ? String(onlineUsers.length) : undefined}
          />
          <TabBtn
            active={activeWorkshop === 'export'}
            onClick={() => navClick('export')}
            icon={<FileDown className="h-3.5 w-3.5" />}
            label="Exports"
          />

          {/* Séparateur Famille 2 : Espace Premium SI-SPARK */}
          <span className="mx-0.5 h-5 w-px bg-slate-700/80" aria-hidden="true" />
          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => {
              if (onActivateSpark) onActivateSpark();
              else navClick('spark');
              setSysmlOpen(false);
              setMobileMenuOpen(false);
            }}
            title="SI-SPARK — Forge IA Doctor DOOM : Prompt/Image → Schéma ISO + 7 SysML & System Design 2D/3D"
            className={`group relative inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 transition cursor-pointer ${
              activeWorkshop === 'spark'
                ? 'border-emerald-400/85 bg-gradient-to-r from-emerald-950/90 via-[#082217] to-amber-950/60 shadow-[0_0_24px_-4px_rgba(16,185,129,0.85)]'
                : 'border-emerald-500/35 bg-[#05140e]/85 hover:border-amber-300/65 hover:shadow-[0_0_18px_-4px_rgba(16,185,129,0.55)]'
            }`}
          >
            <img
              src="/spark-logo.png"
              alt="SI-SPARK"
              className="h-[17px] w-auto object-contain select-none"
            />
            <span className="rounded bg-gradient-to-r from-emerald-400/25 to-amber-300/25 px-1.5 py-0.5 font-mono text-[8.5px] font-black uppercase tracking-wider text-emerald-200 ring-1 ring-emerald-400/50">
              SI-SPARK
            </span>
          </motion.button>
        </nav>

        {/* RIGHT — Famille 3 : Télémétrie, Workers, Live, Signature, API & Session */}
        <div className="flex shrink-0 items-center gap-1.5">
          {onToggleTheme && isSparkTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              title="Revenir au thème standard SI-Studio"
              className="hidden items-center gap-1 rounded-xl border border-amber-400/45 bg-amber-500/15 px-2 py-1 font-mono text-[9.5px] font-bold text-amber-200 transition hover:bg-amber-500/25 sm:inline-flex"
            >
              <Palette className="h-3 w-3" />
              <span className="hidden 2xl:inline">Thème Std</span>
            </button>
          )}
          {!isHome && (
            <button
              type="button"
              onClick={onOpenAuditTab}
              className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold transition xl:inline-flex ${statusPill.cls}`}
              title={`Hyperstaticité ${statusPill.text} · Audit SysML ${auditReport.score}/100`}
            >
              <StatusIcon className="h-3 w-3" />
              <span>{statusPill.text}</span>
              <span className="opacity-40">·</span>
              <span>QC {auditReport.score}</span>
            </button>
          )}

          {/* Multi-Workers (Comlink) & Live Mode (Yjs) status HUD pill */}
          {liveWorkersController && (
            <LiveWorkersHudWidget
              controller={liveWorkersController}
              onOpenCommandDeck={() => {
                if (onOpenLiveCommandDeck) onOpenLiveCommandDeck();
                else navClick('spark');
              }}
            />
          )}

          {/* API Key quick trigger */}
          <button
            type="button"
            onClick={onOpenApiModal}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 font-mono text-[11px] font-medium transition ${
              hasKey
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                : 'border-slate-700 bg-slate-900/80 text-slate-300 hover:border-cyan-400/50 hover:text-white'
            }`}
            title={hasKey ? `Gemini actif (${geminiConfig.model})` : 'Configurer la clé API Gemini'}
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">{hasKey ? 'API OK' : 'Clé API'}</span>
          </button>

          {/* Copilot & Console toggles (compact inside engineering views) */}
          {!isHome && (
            <>
              <button
                type="button"
                onClick={onToggleConsole}
                className={`relative hidden rounded-xl border p-1.5 transition sm:inline-flex ${
                  consoleOpen
                    ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
                }`}
                title={`Console télémétrie (${logCount})`}
              >
                <Terminal className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onToggleCopilot}
                className={`relative inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
                  copilotOpen
                    ? 'border-[#00F5D4]/60 bg-[#00F5D4]/15 text-[#00F5D4]'
                    : 'border-slate-700 bg-slate-900/80 text-slate-200 hover:border-cyan-400/50'
                }`}
                title="Copilote & Auditeur IA"
              >
                <MessageSquareCode className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">IA</span>
                {openAmbiguitiesCount > 0 && (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 font-mono text-[9px] font-bold text-slate-950">
                    {openAmbiguitiesCount}
                  </span>
                )}
              </button>
            </>
          )}

          {/* Centre de notifications temps réel (V5 §3.4) */}
          <NotificationCenter
            logs={logs}
            openAmbiguitiesCount={openAmbiguitiesCount}
            onOpenConsole={onToggleConsole}
            onOpenAudit={onOpenAuditTab}
          />

          {/* Supabase Account / Sign In Button */}
          <button
            type="button"
            onClick={onOpenAuthModal}
            className={`inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
              displayName
                ? 'border-cyan-500/40 bg-cyan-950/40 text-white hover:border-cyan-400'
                : 'border-slate-700 bg-white/5 text-white hover:border-amber-400/60 hover:bg-white/10'
            }`}
            title={displayName ? `Connecté : ${userEmail}` : 'Créer un compte / Connexion Supabase'}
          >
            {displayName ? (
              <>
                <span
                  className="flex h-5 w-5 items-center justify-center rounded-full font-mono text-[10px] font-bold text-slate-950"
                  style={{ backgroundColor: avatarColor }}
                >
                  {displayName.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden max-w-[92px] truncate sm:inline">{displayName}</span>
                <Cloud className="hidden h-3 w-3 text-emerald-400 sm:inline" />
              </>
            ) : (
              <>
                <UserCircle2 className="h-4 w-4 text-[#00F5D4]" />
                <span className="hidden sm:inline">Compte</span>
              </>
            )}
          </button>

          {/* Mobile Hamburger */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="inline-flex rounded-xl border border-slate-700 bg-slate-900/80 p-1.5 text-slate-200 lg:hidden"
            aria-label="Menu navigation"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Top-Tab Grid */}
      {mobileMenuOpen && (
        <div className="border-t border-slate-800 bg-[#070b14]/98 p-3 lg:hidden">
          <div className="mb-2 flex items-center justify-between rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 font-mono text-[10px] text-amber-200">
            <span>SI-Studio · ISO 3952 · SysML</span>
            <strong className="font-bold">Développement de RYAD YAZIDI</strong>
          </div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {[
              { id: 'home' as WorkshopId, label: 'Accueil', Icon: Home },
              { id: 'kinematics' as WorkshopId, label: 'Schéma ISO', Icon: Cog },
              { id: 'spark' as WorkshopId, label: '★ SI-SPARK Premium', Icon: Sparkles, premium: true },
              { id: 'joints' as WorkshopId, label: 'Liaisons & Torseurs', Icon: GitFork },
              { id: 'sysml-home' as WorkshopId, label: 'Home Page SysML', Icon: LayoutDashboard },
              { id: 'sysml-req' as WorkshopId, label: 'SysML · req', Icon: ClipboardCheck },
              { id: 'sysml-bdd' as WorkshopId, label: 'SysML · bdd', Icon: Boxes },
              { id: 'sysml-ibd' as WorkshopId, label: 'SysML · ibd', Icon: Workflow },
              { id: 'ingestion' as WorkshopId, label: 'Ingestion Média', Icon: UploadCloud },
              { id: 'system-design' as WorkshopId, label: 'System Design', Icon: Network },
              { id: 'workspace' as WorkshopId, label: 'Multi-Work Cloud', Icon: FolderKanban },
              { id: 'export' as WorkshopId, label: 'Dossier & Exports', Icon: FileDown },
            ].map((item) => {
              const Icon = item.Icon;
              const act = activeWorkshop === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'spark' && onActivateSpark) {
                      onActivateSpark();
                      setSysmlOpen(false);
                      setMobileMenuOpen(false);
                    } else {
                      navClick(item.id);
                    }
                  }}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                    item.premium
                      ? 'spark-logo-tab text-cyan-100'
                      : act
                        ? 'border-[#00F5D4]/60 bg-[#00F5D4]/15 text-[#00F5D4]'
                        : 'border-slate-800 bg-slate-900/70 text-slate-300'
                  }`}
                >
                  {item.premium ? (
                    <>
                      <img src="/spark-logo.png" alt="SI-SPARK" className="h-4 w-auto object-contain" />
                      <span className="font-mono text-[10px] font-black text-emerald-200">SI-SPARK</span>
                      <span className="ml-auto rounded bg-emerald-400/20 px-1 font-mono text-[8px] text-emerald-200">DOOM·IA</span>
                    </>
                  ) : (
                    <>
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
};

const TabBtn: React.FC<{
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  badge?: string;
}> = ({ active, onClick, icon, label, badge }) => (
  <motion.button
    type="button"
    whileTap={{ scale: 0.96 }}
    onClick={onClick}
    className={`relative inline-flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
      active ? 'text-[#00F5D4]' : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
    }`}
  >
    {active && (
      <motion.span
        layoutId="topnav-active-pill"
        transition={{ type: 'spring', stiffness: 460, damping: 34 }}
        className="absolute inset-0 -z-0 rounded-xl bg-[#00F5D4]/14 ring-1 ring-[#00F5D4]/45 shadow-[0_0_16px_-4px_rgba(0,245,212,0.5)]"
      />
    )}
    <span className="relative z-10 inline-flex items-center gap-1.5">
      {icon}
      <span>{label}</span>
      {badge && (
        <span className="rounded-full bg-emerald-500/25 px-1.5 py-0.2 font-mono text-[9px] font-bold text-emerald-300">
          {badge}
        </span>
      )}
    </span>
  </motion.button>
);
