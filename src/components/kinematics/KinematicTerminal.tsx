/**
 * SI-STUDIO — TERMINAL CINÉMATIQUE BRIDGE (PROMPT TOTAL · §3.3 UI)
 *
 * Interface RÉELLE branchée sur le pont Terminal ↔ Schémas :
 *  • Terminal → Schéma : chaque ligne taguée [CLAY]/[DEMIOS]/[ANTI-GRAVITY]
 *    est parsée (parseTerminalTranscript) et appliquée au modèle via
 *    applyOpToModel (mobilité déléguée au solveur réel estimateMobility).
 *  • Schéma → Terminal : le bouton « Charger dans le modeleur » retranscrit le
 *    modèle courant en MechaProject (mechanismToMechaProject), traçable côté
 *    terminal (toCommand / modelActionToCommand).
 *
 * Aucune liaison factice : une commande invalide produit un log d'erreur et ne
 * mute pas le modèle (garanti par terminalBridge.applyOpToModel + tests).
 */
import React, { useMemo, useState } from 'react';
import { ArrowDownToLine, Info, Play, RotateCcw, Terminal as TerminalIcon, XCircle, CheckCircle2 } from 'lucide-react';
import { TerminalSession } from '../../engine/terminalSession';
import { estimateMobility, type KinematicModelV1 } from '../../core/mechanics/kinematicModel';
import { quatreBarresPlan } from '../../engine/mechanismLibrary';
import { mechanismToMechaProject } from '../../engine/mechanismToProject';
import type { MechaProject } from '../../types/mecha';
import type { TerminalAgent, TerminalLog } from '../../engine/terminalBridge';

const AGENT_COLOR: Record<TerminalAgent, string> = {
  CLAY: 'text-cyan-300',
  DEMIOS: 'text-amber-300',
  'ANTI-GRAVITY': 'text-fuchsia-300',
};

const EXAMPLE = `[DEMIOS] CREATE_LINK revolute B0 B1
[CLAY] CREATE_LINK revolute B0 B3
[DEMIOS] VERIFY_MOBILITY
[ANTI-GRAVITY] SYNC_3D`;

interface KinematicTerminalProps {
  onLoadModel?: (project: MechaProject) => void;
}

export const KinematicTerminal: React.FC<KinematicTerminalProps> = ({ onLoadModel }) => {
  const [session] = useState(() => new TerminalSession(quatreBarresPlan()));
  const [logs, setLogs] = useState<TerminalLog[]>([]);
  const [model, setModel] = useState<KinematicModelV1>(() => session.getModel());
  const [input, setInput] = useState('');

  const mobility = useMemo(() => estimateMobility(model), [model]);

  const refresh = () => {
    setLogs([...session.getLogs()]);
    setModel(session.getModel());
  };

  const run = () => {
    if (!input.trim()) return;
    session.runTranscript(input);
    setInput('');
    refresh();
  };

  const verify = () => {
    session.runTranscript('[DEMIOS] VERIFY_MOBILITY');
    refresh();
  };

  const reset = () => {
    session.clearLogs();
    refresh();
  };

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-slate-300">
          <TerminalIcon className="h-4 w-4 text-cyan-300" />
          Terminal cinématique (Clay / Demios / Anti-Gravity)
        </div>
        <div className="flex items-center gap-3 font-mono text-[10px] text-slate-400">
          <span>solides {model.bodies.length}</span>
          <span>liaisons {model.joints.length}</span>
          <span className="text-cyan-300">m = {mobility.grueblerMobilityEstimate}</span>
        </div>
      </div>

      <textarea
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); run(); } }}
        placeholder={`Une commande par ligne, préfixée du tag agent :\n${EXAMPLE}`}
        spellCheck={false}
        className="h-28 w-full resize-none rounded-xl border border-slate-800 bg-slate-950/80 p-2.5 font-mono text-[11px] text-slate-100 outline-none focus:border-cyan-400"
      />

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={run}
          className="inline-flex items-center gap-1 rounded-lg bg-[#00F5D4] px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:brightness-110"
        >
          <Play className="h-3.5 w-3.5" /> Exécuter le transcript
        </button>
        <button
          type="button"
          onClick={verify}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-slate-200 hover:border-cyan-400"
        >
          <CheckCircle2 className="h-3.5 w-3.5" /> Vérifier la mobilité
        </button>
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-slate-200 hover:border-slate-400"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Effacer les logs
        </button>
        {onLoadModel && (
          <button
            type="button"
            onClick={() => onLoadModel(mechanismToMechaProject(session.getModel()))}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-400/20"
          >
            <ArrowDownToLine className="h-3.5 w-3.5" /> Charger dans le modeleur
          </button>
        )}
      </div>

      <div className="min-h-[120px] flex-1 space-y-1 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 font-mono text-[11px]">
        {logs.length === 0 && (
          <div className="px-1 py-2 text-slate-500">Aucun log. Exécutez un transcript, ex. :</div>
        )}
        {logs.map((log, i) => (
          <div key={i} className="flex items-start gap-2 leading-snug">
            <span className={`shrink-0 font-bold ${AGENT_COLOR[log.agent]}`}>[{log.agent}]</span>
            {log.level === 'success' && <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />}
            {log.level === 'error' && <XCircle className="mt-0.5 h-3 w-3 shrink-0 text-red-400" />}
            {log.level === 'info' && <Info className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />}
            <span className={log.level === 'error' ? 'text-red-300' : 'text-slate-200'}>{log.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
