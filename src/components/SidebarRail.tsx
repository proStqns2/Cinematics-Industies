import React from 'react';
import {
  UploadCloud,
  Cog,
  GitFork,
  ClipboardCheck,
  Boxes,
  Workflow,
  Network,
  FileDown,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  Terminal,
  Crosshair,
} from 'lucide-react';
import type { SolidClass, WorkshopId } from '../types/mecha';

export const WORKSHOPS: Array<{
  id: WorkshopId;
  code: string;
  label: string;
  shortDesc: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  {
    id: 'ingestion',
    code: '00',
    label: 'Ingestion Média',
    shortDesc: 'Image · PDF · Vidéo',
    Icon: UploadCloud,
  },
  {
    id: 'kinematics',
    code: '01',
    label: 'Cinématique 2D/3D',
    shortDesc: 'Schéma ISO & Simu',
    Icon: Cog,
  },
  {
    id: 'joints',
    code: '02',
    label: 'Graphe Liaisons',
    shortDesc: 'Torseurs & h',
    Icon: GitFork,
  },
  {
    id: 'sysml-req',
    code: '03',
    label: 'SysML · req',
    shortDesc: 'Exigences & Matrice',
    Icon: ClipboardCheck,
  },
  {
    id: 'sysml-bdd',
    code: '04',
    label: 'SysML · bdd',
    shortDesc: 'Définition Blocs',
    Icon: Boxes,
  },
  {
    id: 'sysml-ibd',
    code: '05',
    label: 'SysML · ibd',
    shortDesc: 'Flux MEI animés',
    Icon: Workflow,
  },
  {
    id: 'system-design',
    code: '06',
    label: 'System Design',
    shortDesc: 'HLD · API · Scale',
    Icon: Network,
  },
  {
    id: 'export',
    code: '07',
    label: 'Dossier & Exports',
    shortDesc: 'SVG · 4K · Code · PDF',
    Icon: FileDown,
  },
];

interface SidebarRailProps {
  activeWorkshop: WorkshopId;
  collapsed: boolean;
  mobileOpen: boolean;
  solids: SolidClass[];
  selectedSolidId: string | null;
  consoleOpen: boolean;
  logCount: number;
  onSelectWorkshop: (id: WorkshopId) => void;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onSelectSolid: (solidId: string | null) => void;
  onToggleConsole: () => void;
}

export const SidebarRail: React.FC<SidebarRailProps> = ({
  activeWorkshop,
  collapsed,
  mobileOpen,
  solids,
  selectedSolidId,
  consoleOpen,
  logCount,
  onSelectWorkshop,
  onToggleCollapse,
  onCloseMobile,
  onSelectSolid,
  onToggleConsole,
}) => {
  const railContent = (isMobile: boolean) => {
    const showText = isMobile || !collapsed;
    return (
      <div className="flex flex-col h-full glass-panel border-y-0 border-l-0 select-none">
        {/* Top rail header */}
        <div className="px-3 py-2.5 flex items-center justify-between border-b border-slate-800/80">
          {showText && (
            <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-slate-400">
              Ateliers Synchronisés
            </span>
          )}
          {isMobile ? (
            <button
              onClick={onCloseMobile}
              className="p-1 rounded text-slate-400 hover:text-white"
              aria-label="Fermer le menu"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={onToggleCollapse}
              className="p-1 rounded text-slate-400 hover:text-[#00F5D4] hover:bg-slate-800/70 transition-colors mx-auto cursor-pointer"
              title={collapsed ? 'Déplier la barre' : 'Réduire la barre'}
              style={{ marginLeft: showText ? 'auto' : undefined }}
            >
              {collapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        {/* Workshop buttons */}
        <nav className="p-2 space-y-1">
          {WORKSHOPS.map((w) => {
            const Icon = w.Icon;
            const active = activeWorkshop === w.id;
            return (
              <button
                key={w.id}
                onClick={() => {
                  onSelectWorkshop(w.id);
                  if (isMobile) onCloseMobile();
                }}
                title={`${w.code} // ${w.label} — ${w.shortDesc}`}
                className={`w-full flex items-center gap-2.5 rounded-lg border transition-all cursor-pointer ${
                  showText ? 'px-2.5 py-2' : 'px-0 py-2.5 justify-center'
                } ${
                  active
                    ? 'bg-[#00F5D4]/12 border-[#00F5D4]/45 text-[#00F5D4] shadow-[inset_2px_0_0_#00F5D4]'
                    : 'bg-transparent border-transparent text-slate-300 hover:bg-slate-800/60 hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#00F5D4]' : 'text-slate-400'}`} />
                {showText && (
                  <div className="min-w-0 text-left flex-1">
                    <div className="flex items-center gap-1.5 leading-tight">
                      <span className="font-mono text-[10px] opacity-60">{w.code}</span>
                      <span className="text-xs font-semibold truncate">{w.label}</span>
                    </div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">{w.shortDesc}</div>
                  </div>
                )}
              </button>
            );
          })}
        </nav>

        {/* Synchronized Solid Equivalence Classes */}
        <div className="mt-2 pt-2.5 border-t border-slate-800/80 flex-1 overflow-y-auto px-2 pb-2">
          <div className="flex items-center justify-between px-1 mb-1.5">
            {showText ? (
              <>
                <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-slate-400 flex items-center gap-1">
                  <Crosshair className="w-3 h-3 text-[#00F5D4]" />
                  Classes Sᵢ ({solids.length})
                </span>
                {selectedSolidId && (
                  <button
                    onClick={() => onSelectSolid(null)}
                    className="text-[10px] font-mono text-[#00F5D4] hover:underline cursor-pointer"
                  >
                    Tout
                  </button>
                )}
              </>
            ) : (
              <span className="text-[9px] font-mono text-slate-500 mx-auto">Sᵢ</span>
            )}
          </div>

          <div className="space-y-1">
            {solids.map((s) => {
              const isSelected = selectedSolidId === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => onSelectSolid(isSelected ? null : s.id)}
                  title={`Surbrillance synchronisée : ${s.id} — ${s.name}`}
                  className={`w-full flex items-center gap-2 rounded-md border transition-all cursor-pointer ${
                    showText ? 'px-2 py-1.5 text-left' : 'py-1.5 justify-center'
                  } ${
                    isSelected
                      ? 'bg-slate-800/95 border-slate-500 text-white'
                      : selectedSolidId
                      ? 'opacity-45 hover:opacity-90 border-transparent hover:bg-slate-800/40 text-slate-300'
                      : 'border-transparent hover:bg-slate-800/50 text-slate-300'
                  }`}
                  style={
                    isSelected
                      ? { borderColor: s.color, boxShadow: `0 0 12px -4px ${s.color}` }
                      : undefined
                  }
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-white/20"
                    style={{ backgroundColor: s.color }}
                  />
                  {showText ? (
                    <div className="min-w-0 flex-1 flex items-center justify-between gap-1">
                      <span className="text-[11px] font-medium truncate">
                        <span className="font-mono font-bold mr-1" style={{ color: s.color }}>
                          {s.id}
                        </span>
                        {s.shortName}
                      </span>
                      {s.isGround && (
                        <span className="text-[9px] font-mono px-1 rounded bg-slate-700/70 text-slate-300">
                          FIXE
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="sr-only">{s.id}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom Telemetry Console Toggle */}
        <div className="p-2 border-t border-slate-800/80">
          <button
            onClick={onToggleConsole}
            className={`w-full flex items-center gap-2 rounded-lg border text-xs font-mono transition-colors cursor-pointer ${
              showText ? 'px-2.5 py-1.5 justify-between' : 'py-2 justify-center'
            } ${
              consoleOpen
                ? 'bg-slate-800/90 border-[#00F5D4]/40 text-[#00F5D4]'
                : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
            title="Console de télémétrie IA"
          >
            <span className="flex items-center gap-2">
              <Terminal className="w-3.5 h-3.5 shrink-0" />
              {showText && <span className="text-[11px]">Télémétrie</span>}
            </span>
            {showText && (
              <span className="text-[10px] px-1.5 rounded bg-slate-800 text-slate-300">
                {logCount}
              </span>
            )}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop rail */}
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-200 no-print ${
          collapsed ? 'w-[60px]' : 'w-[224px]'
        }`}
      >
        {railContent(false)}
      </aside>

      {/* Mobile overlay drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex no-print">
          <div className="fixed inset-0 bg-black/65 backdrop-blur-xs" onClick={onCloseMobile} />
          <div className="relative w-64 max-w-[82vw] h-full z-10">{railContent(true)}</div>
        </div>
      )}
    </>
  );
};
