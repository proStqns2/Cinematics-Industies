import React, { useState, useRef, useEffect } from 'react';
import {
  ChevronDown,
  Cpu,
  MessageSquareCode,
  Upload,
  FlaskConical,
  Menu,
  CheckCircle2,
  AlertTriangle,
  OctagonAlert,
} from 'lucide-react';
import type {
  GeminiConfig,
  HealthMetrics,
  MechanicalAnalysis,
  MechaProject,
  SysMLAuditReport,
} from '../types/mecha';
import { DEMO_SYSTEMS } from '../data/demoSystems';
import { HealthGauge } from './HealthGauge';

interface HeaderHUDProps {
  project: MechaProject;
  analysis: MechanicalAnalysis;
  health: HealthMetrics;
  auditReport: SysMLAuditReport;
  geminiConfig: GeminiConfig;
  openAmbiguitiesCount: number;
  copilotOpen: boolean;
  onSelectDemo: (demoId: string) => void;
  onOpenIngestion: () => void;
  onOpenApiModal: () => void;
  onToggleCopilot: () => void;
  onOpenAuditTab: () => void;
  onToggleMobileNav: () => void;
}

export const HeaderHUD: React.FC<HeaderHUDProps> = ({
  project,
  analysis,
  health,
  auditReport,
  geminiConfig,
  openAmbiguitiesCount,
  copilotOpen,
  onSelectDemo,
  onOpenIngestion,
  onOpenApiModal,
  onToggleCopilot,
  onOpenAuditTab,
  onToggleMobileNav,
}) => {
  const [demoMenuOpen, setDemoMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setDemoMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const hasKey = geminiConfig.apiKey.trim().length > 0;
  const statusPill =
    analysis.status === 'isostatique'
      ? {
          text: `h = 0 · ISOSTATIQUE`,
          cls: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/35',
          Icon: CheckCircle2,
        }
      : analysis.status === 'bloque' || analysis.status === 'hyperstatique_critique'
      ? {
          text: analysis.status === 'bloque' ? 'BLOQUÉ (mᵤ=0)' : `h = ${analysis.h} · HYPERSTAT.`,
          cls: 'text-rose-300 bg-rose-500/10 border-rose-500/35',
          Icon: OctagonAlert,
        }
      : {
          text: `h = ${analysis.h} · ${analysis.h < 0 ? 'HYPOSTAT.' : 'HYPERSTAT.'}`,
          cls: 'text-amber-300 bg-amber-500/10 border-amber-500/35',
          Icon: AlertTriangle,
        };
  const StatusIcon = statusPill.Icon;

  return (
    <header className="h-14 shrink-0 glass-panel border-x-0 border-t-0 px-3 lg:px-4 flex items-center justify-between gap-2 z-30 no-print">
      {/* Left: Mobile toggle + Brand emblem + Active Project */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          onClick={onToggleMobileNav}
          className="lg:hidden p-1.5 rounded-md text-slate-300 hover:text-[#00F5D4] hover:bg-slate-800/70 transition-colors"
          aria-label="Menu des ateliers"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Precision Emblem */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-[#0B1426] border border-[#00F5D4]/45 flex items-center justify-center shadow-[0_0_15px_-4px_rgba(0,245,212,0.5)]">
            <svg viewBox="0 0 28 28" className="w-5 h-5" fill="none">
              <circle cx="14" cy="14" r="5" stroke="#00F5D4" strokeWidth="1.9" />
              <circle cx="14" cy="14" r="1.8" fill="#00F5D4" />
              <path
                d="M14 2.5V6.2M14 21.8V25.5M2.5 14H6.2M21.8 14H25.5M5.8 5.8L8.4 8.4M19.6 19.6L22.2 22.2M22.2 5.8L19.6 8.4M8.4 19.6L5.8 22.2"
                stroke="#00F5D4"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeOpacity="0.85"
              />
            </svg>
          </div>
          <div className="hidden sm:flex flex-col leading-tight">
            <div className="font-display font-bold text-sm tracking-wide flex items-center gap-1.5">
              <span className="text-white">MECHA-CORE</span>
              <span className="text-[#00F5D4]/70 font-mono text-xs">//</span>
              <span className="text-[#00F5D4] font-mono text-xs tracking-wider">SysML Studio</span>
            </div>
            <span className="text-[10px] font-mono text-slate-400 tracking-wider uppercase">
              ISO 3952 · OMG SysML v1.6
            </span>
          </div>
        </div>

        <div className="hidden md:block h-6 w-px bg-slate-700/60 mx-1" />

        {/* Active project / Demo switcher dropdown */}
        <div className="relative min-w-0" ref={menuRef}>
          <button
            onClick={() => setDemoMenuOpen((v) => !v)}
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900/80 border border-slate-700/70 hover:border-[#00F5D4]/45 transition-all max-w-[230px] lg:max-w-[300px]"
            title="Changer de système / Banc d'essai démo"
          >
            <FlaskConical className="w-3.5 h-3.5 text-[#00F5D4] shrink-0" />
            <span className="text-xs font-medium text-slate-100 truncate">{project.name}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>

          {demoMenuOpen && (
            <div className="absolute left-0 top-full mt-1.5 w-80 rounded-xl glass-panel-cyan shadow-2xl p-1.5 z-50">
              <div className="px-2.5 py-1.5 text-[10px] font-mono uppercase tracking-widest text-[#00F5D4]/80 border-b border-slate-800">
                Banc d’Essai Démo (1 clic, sans API)
              </div>
              <div className="mt-1 space-y-1">
                {DEMO_SYSTEMS.map((demo) => {
                  const active = demo.id === project.id;
                  return (
                    <button
                      key={demo.id}
                      onClick={() => {
                        onSelectDemo(demo.id);
                        setDemoMenuOpen(false);
                      }}
                      className={`w-full text-left px-2.5 py-2 rounded-lg transition-all border ${
                        active
                          ? 'bg-[#00F5D4]/12 border-[#00F5D4]/40 text-white'
                          : 'bg-transparent border-transparent hover:bg-slate-800/70 text-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">{demo.name}</span>
                        <span className="text-[10px] font-mono text-slate-400">
                          {demo.solids.length}S / {demo.joints.length}L
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 truncate mt-0.5">{demo.subtitle}</p>
                    </button>
                  );
                })}
              </div>
              <div className="mt-1.5 pt-1.5 border-t border-slate-800">
                <button
                  onClick={() => {
                    onOpenIngestion();
                    setDemoMenuOpen(false);
                  }}
                  className="w-full flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#00F5D4]/15 hover:bg-[#00F5D4]/25 text-[#00F5D4] text-xs font-medium transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Importer Image / PDF / Vidéo…
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Hyperstatism live pill */}
        <div
          className={`hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-mono font-medium shrink-0 ${statusPill.cls}`}
          title={analysis.pedagogicalSummary}
        >
          <StatusIcon className="w-3.5 h-3.5" />
          <span>{statusPill.text}</span>
        </div>

        {/* SysModeler-inspired live verification status pill */}
        <button
          onClick={onOpenAuditTab}
          className={`hidden 2xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono font-bold tracking-wider uppercase cursor-pointer transition-transform hover:scale-[1.02] shrink-0 ${
            auditReport.status === 'RE-VERIFIED'
              ? 'verify-pill-reverified'
              : auditReport.status === 'IN SYNC'
              ? 'verify-pill-sync'
              : 'verify-pill-drift'
          }`}
          title={`Contrôle Qualité SysML : ${auditReport.score}/100 (${auditReport.errorCount} err., ${auditReport.warningCount} avert.) — cliquer pour inspecter`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
          <span>
            {auditReport.status === 'DRIFT DETECTED'
              ? `QC ${auditReport.score}% · ${auditReport.errorCount + auditReport.warningCount} ALERTE${auditReport.errorCount + auditReport.warningCount > 1 ? 'S' : ''}`
              : auditReport.status}
          </span>
        </button>
      </div>

      {/* Right: Import CTA + Health Gauge + Gemini Command + Copilot */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={onOpenIngestion}
          className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00F5D4]/12 hover:bg-[#00F5D4]/22 border border-[#00F5D4]/40 text-[#00F5D4] text-xs font-semibold transition-all cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Analyser Média</span>
        </button>

        {/* Mechanical Health Mini Gauge */}
        <button
          onClick={onToggleCopilot}
          className="hidden lg:flex items-center gap-2 px-2 py-0.5 rounded-lg hover:bg-slate-800/60 transition-colors cursor-pointer"
          title={`Santé mécanique & confiance : ${health.overall}/100 — ${health.verdict}`}
        >
          <HealthGauge score={health.overall} size={34} strokeWidth={3} />
          <div className="text-left leading-tight">
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
              Santé
            </div>
            <div className="text-[11px] font-mono font-semibold text-slate-200">
              {health.overall}%
            </div>
          </div>
        </button>

        {/* Gemini Command Panel Button */}
        <button
          onClick={onOpenApiModal}
          className={`inline-flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-lg border text-xs font-mono font-medium transition-all cursor-pointer ${
            hasKey
              ? geminiConfig.lastTestOk === false
                ? 'bg-rose-500/10 border-rose-500/40 text-rose-300 hover:bg-rose-500/20'
                : 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/20'
              : 'bg-amber-500/10 border-amber-500/40 text-amber-300 hover:bg-amber-500/20'
          }`}
          title="Panneau de Commandement API Gemini"
        >
          <span
            className={`w-2 h-2 rounded-full ${
              hasKey
                ? geminiConfig.lastTestOk === false
                  ? 'bg-rose-400'
                  : 'bg-emerald-400 animate-pulse'
                : 'bg-amber-400 animate-pulse'
            }`}
          />
          <Cpu className="w-3.5 h-3.5" />
          <span className="hidden md:inline">
            {hasKey ? geminiConfig.model.replace('gemini-', 'G-') : 'API Gemini'}
          </span>
        </button>

        {/* Copilot / Auditor Drawer Toggle */}
        <button
          onClick={onToggleCopilot}
          className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-all cursor-pointer ${
            copilotOpen
              ? 'bg-[#00F5D4]/18 border-[#00F5D4]/55 text-[#00F5D4]'
              : 'bg-slate-900/80 border-slate-700/70 text-slate-300 hover:border-slate-500'
          }`}
          title="Auditeur Critique & Copilote IA"
        >
          <MessageSquareCode className="w-4 h-4" />
          <span className="hidden xl:inline">Copilote</span>
          {openAmbiguitiesCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-[#070B14] font-mono text-[10px] font-bold leading-4">
              {openAmbiguitiesCount}
            </span>
          )}
        </button>
      </div>
    </header>
  );
};
