import React, { useEffect, useRef, useState } from 'react';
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
} from 'lucide-react';
import type {
  GeminiConfig,
  MechanicalAnalysis,
  SysMLAuditReport,
  WorkshopId,
} from '../types/mecha';
import type { OnlineCollaborator, UserProfile } from '../engine/supabaseWorkspace';
import type { LiveAndWorkersController } from '../hooks/useLiveAndWorkers';
import { LiveWorkersHudWidget } from './live/LiveWorkersHudWidget';

interface TopNavHeaderProps {
  activeWorkshop: WorkshopId;
  analysis: MechanicalAnalysis;
  auditReport: SysMLAuditReport;
  geminiConfig: GeminiConfig;
  copilotOpen: boolean;
  consoleOpen: boolean;
  logCount: number;
  openAmbiguitiesCount: number;
  userProfile: UserProfile | null;
  userEmail: string | null;
  onlineUsers: OnlineCollaborator[];
  liveWorkersController?: LiveAndWorkersController;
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
  { id: 'sysml-req', code: 'req', label: 'Exigences', desc: 'Cahier des charges & matrice', Icon: ClipboardCheck },
  { id: 'sysml-bdd', code: 'bdd', label: 'Définition Blocs', desc: 'Hiérarchie & paramètres', Icon: Boxes },
  { id: 'sysml-ibd', code: 'ibd', label: 'Flux MEI (ibd)', desc: 'Chaînes énergie / info animées', Icon: Workflow },
];

export const TopNavHeader: React.FC<TopNavHeaderProps> = ({
  activeWorkshop,
  analysis,
  auditReport,
  geminiConfig,
  copilotOpen,
  consoleOpen,
  logCount,
  openAmbiguitiesCount,
  userProfile,
  userEmail,
  onlineUsers,
  liveWorkersController,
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
    activeWorkshop === 'sysml-req' ||
    activeWorkshop === 'sysml-bdd' ||
    activeWorkshop === 'sysml-ibd';
  const activeSysmlCode =
    activeWorkshop === 'sysml-req'
      ? 'req'
      : activeWorkshop === 'sysml-bdd'
        ? 'bdd'
        : activeWorkshop === 'sysml-ibd'
          ? 'ibd'
          : null;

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
      <div className="flex h-15 items-center justify-between gap-2 px-3 lg:px-5">
        {/* LEFT: Brand Logo ("R" Gear uploaded by user!) */}
        <button
          type="button"
          onClick={() => navClick('home')}
          className="group flex shrink-0 items-center gap-2.5 text-left focus:outline-none"
        >
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/35 bg-[#070d1b] p-1 shadow-[0_0_20px_-4px_rgba(0,245,212,0.45)] transition group-hover:border-amber-400/60 group-hover:shadow-[0_0_22px_-4px_rgba(245,158,11,0.5)]">
            <img
              src="/brand-logo.png"
              alt="Cinematics Industries Logo"
              className="gear-spin-hover h-full w-full object-contain drop-shadow-[0_0_6px_rgba(0,245,212,0.45)]"
            />
          </div>
          <div className="hidden leading-tight sm:block">
            <div className="font-display text-[13px] font-bold tracking-wider text-white">
              CINEMATICS <span className="text-[#00F5D4]">IND.</span>
            </div>
            <div className="font-mono text-[9px] uppercase tracking-[0.18em] text-slate-400">
              ISO 3952 · SysML · Spark
            </div>
          </div>
        </button>

        {/* CENTER: Clean Horizontal Top Navigation Tabs */}
        <nav className="no-scrollbar hidden items-center gap-1 overflow-x-auto rounded-2xl border border-slate-800/90 bg-slate-950/65 p-1 lg:flex">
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

          {/* PREMIUM SPARK & PYSPARK TAB — ENHANCED UPLOADED LOGO */}
          <button
            type="button"
            onClick={() => navClick('spark')}
            title="SPARK Studio — Apache PySpark · Spark SQL · Spark Méca-IA"
            className={`spark-logo-tab group inline-flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1 transition ${
              activeWorkshop === 'spark' ? 'spark-logo-tab-active ring-1 ring-[#00F5D4]/80' : ''
            }`}
          >
            <img
              src="/spark-logo.png"
              alt="SPARK"
              className="spark-logo-img h-[19px] w-auto object-contain select-none"
            />
            <span className="rounded bg-cyan-400/20 px-1 py-0.5 font-mono text-[8px] font-extrabold uppercase tracking-wider text-[#00F5D4] ring-1 ring-cyan-400/35">
              PY·IA
            </span>
          </button>

          <TabBtn
            active={activeWorkshop === 'joints'}
            onClick={() => navClick('joints')}
            icon={<GitFork className="h-3.5 w-3.5" />}
            label="Liaisons"
          />

          {/* SysML Grouped Dropdown */}
          <div className="relative" ref={sysmlRef}>
            <button
              type="button"
              onClick={() => setSysmlOpen((v) => !v)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
                isSysmlActive
                  ? 'bg-[#00F5D4]/15 text-[#00F5D4] ring-1 ring-[#00F5D4]/45'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
              }`}
            >
              <Boxes className="h-3.5 w-3.5" />
              <span>{activeSysmlCode ? `SysML · ${activeSysmlCode}` : 'SysML'}</span>
              <ChevronDown className={`h-3 w-3 opacity-70 transition-transform ${sysmlOpen ? 'rotate-180' : ''}`} />
            </button>
            {sysmlOpen && (
              <div className="absolute left-0 top-full z-50 mt-2 w-60 rounded-2xl border border-slate-700/80 bg-[#0b1222]/98 p-1.5 shadow-2xl backdrop-blur-xl">
                {SYSML_ITEMS.map((item) => {
                  const Icon = item.Icon;
                  const act = activeWorkshop === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navClick(item.id)}
                      className={`flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                        act
                          ? 'bg-[#00F5D4]/15 text-white ring-1 ring-[#00F5D4]/35'
                          : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                      }`}
                    >
                      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${act ? 'text-[#00F5D4]' : 'text-slate-400'}`} />
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-semibold">
                          <span>{item.label}</span>
                          <span className="rounded bg-slate-800 px-1 py-0.5 font-mono text-[9px] text-cyan-300">
                            {item.code}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400">{item.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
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
        </nav>

        {/* RIGHT: Telemetry Pills, API Key, Copilot & Supabase Account */}
        <div className="flex shrink-0 items-center gap-1.5">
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
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {[
              { id: 'home' as WorkshopId, label: 'Accueil', Icon: Home },
              { id: 'kinematics' as WorkshopId, label: 'Schéma ISO', Icon: Cog },
              { id: 'spark' as WorkshopId, label: '★ Cinematics Spark', Icon: Sparkles, premium: true },
              { id: 'joints' as WorkshopId, label: 'Liaisons & Torseurs', Icon: GitFork },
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
                  onClick={() => navClick(item.id)}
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
                      <img src="/spark-logo.png" alt="SPARK" className="spark-logo-img h-4 w-auto object-contain" />
                      <span className="ml-auto rounded bg-cyan-400/20 px-1 font-mono text-[8px] text-[#00F5D4]">PY·IA</span>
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
  <button
    type="button"
    onClick={onClick}
    className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
      active
        ? 'bg-[#00F5D4]/15 text-[#00F5D4] ring-1 ring-[#00F5D4]/45 shadow-[0_0_14px_-4px_rgba(0,245,212,0.45)]'
        : 'text-slate-300 hover:bg-slate-800/75 hover:text-white'
    }`}
  >
    {icon}
    <span>{label}</span>
    {badge && (
      <span className="rounded-full bg-emerald-500/25 px-1.5 py-0.2 font-mono text-[9px] font-bold text-emerald-300">
        {badge}
      </span>
    )}
  </button>
);
