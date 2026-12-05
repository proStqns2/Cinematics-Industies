import React, { useEffect, useRef } from 'react';
import { ChevronDown, ChevronUp, Terminal, Trash2, Sparkles, Loader2 } from 'lucide-react';
import type { PipelineProgress, TelemetryLog } from '../types/mecha';

interface TelemetryConsoleProps {
  logs: TelemetryLog[];
  open: boolean;
  progress: PipelineProgress;
  onToggle: () => void;
  onClear: () => void;
}

const AGENT_COLORS: Record<TelemetryLog['agent'], string> = {
  SYSTEM: 'text-slate-300 bg-slate-700/50',
  VISION: 'text-sky-300 bg-sky-500/15',
  CINÉMATIQUE: 'text-[#00F5D4] bg-[#00F5D4]/15',
  SYSML: 'text-violet-300 bg-violet-500/15',
  AUDITEUR: 'text-amber-300 bg-amber-500/15',
  COPILOTE: 'text-emerald-300 bg-emerald-500/15',
  LABO: 'text-rose-300 bg-rose-500/15',
};

const LEVEL_TEXT: Record<TelemetryLog['level'], string> = {
  info: 'text-slate-300',
  success: 'text-emerald-300',
  warn: 'text-amber-300',
  error: 'text-rose-300',
  humor: 'text-[#00F5D4] italic',
};

export const TelemetryConsole: React.FC<TelemetryConsoleProps> = ({
  logs,
  open,
  progress,
  onToggle,
  onClear,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs, open]);

  const latest = logs[logs.length - 1];

  return (
    <div className="shrink-0 glass-panel border-x-0 border-b-0 z-20 no-print">
      {/* Compact bar */}
      <div
        onClick={onToggle}
        className="h-8 px-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-800/40 transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          {progress.running ? (
            <Loader2 className="w-3.5 h-3.5 text-[#00F5D4] animate-spin shrink-0" />
          ) : (
            <Terminal className="w-3.5 h-3.5 text-[#00F5D4] shrink-0" />
          )}
          <span className="text-[10px] font-mono uppercase tracking-widest text-slate-400 shrink-0">
            TELEMETRY
          </span>
          {latest && (
            <span className={`text-[11px] font-mono truncate ${LEVEL_TEXT[latest.level]}`}>
              [{latest.agent}] {latest.message}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {progress.running && (
            <div className="hidden sm:flex items-center gap-2">
              <div className="w-28 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#00F5D4] to-emerald-400 transition-all duration-500"
                  style={{ width: `${progress.pct}%` }}
                />
              </div>
              <span className="text-[10px] font-mono text-[#00F5D4]">{progress.pct}%</span>
            </div>
          )}
          {open && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClear();
              }}
              className="p-1 text-slate-400 hover:text-rose-300 transition-colors"
              title="Effacer les logs"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
          )}
        </div>
      </div>

      {/* Expanded log feed */}
      {open && (
        <div className="border-t border-slate-800/90 bg-[#050810]/95">
          {/* 4-Agent pipeline pills when running or recently completed */}
          {(progress.running || progress.pct === 100) && (
            <div className="px-3 py-1.5 border-b border-slate-800/70 flex items-center gap-2 overflow-x-auto">
              <Sparkles className="w-3.5 h-3.5 text-[#00F5D4] shrink-0" />
              {progress.steps.map((st, idx) => (
                <div
                  key={st.key}
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-mono border shrink-0 ${
                    st.status === 'active'
                      ? 'bg-[#00F5D4]/15 border-[#00F5D4]/50 text-[#00F5D4]'
                      : st.status === 'done'
                      ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                      : st.status === 'error'
                      ? 'bg-rose-500/12 border-rose-500/35 text-rose-300'
                      : 'bg-slate-900 border-slate-800 text-slate-500'
                  }`}
                >
                  <span>0{idx + 1}</span>
                  <span>{st.label}</span>
                </div>
              ))}
            </div>
          )}

          <div
            ref={scrollRef}
            className="h-36 overflow-y-auto px-3 py-2 space-y-1 font-mono text-[11px]"
          >
            {logs.length === 0 && (
              <div className="text-slate-500">Aucun événement de télémétrie.</div>
            )}
            {logs.map((log) => (
              <div key={log.id} className="flex items-start gap-2 leading-relaxed">
                <span className="text-slate-500 shrink-0 text-[10px] pt-0.5">{log.timestamp}</span>
                <span
                  className={`px-1.5 py-0 rounded text-[10px] font-semibold shrink-0 ${
                    AGENT_COLORS[log.agent]
                  }`}
                >
                  {log.agent}
                </span>
                <span className={LEVEL_TEXT[log.level]}>
                  {log.message}
                  {log.detail && <span className="text-slate-500 ml-1.5">({log.detail})</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
