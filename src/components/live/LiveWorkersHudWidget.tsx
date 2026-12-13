import React, { useEffect, useRef, useState } from 'react';
import {
  Cpu,
  Radio,
  Play,
  Copy,
  Check,
  Lock,
  Sparkles,
  Power,
  ExternalLink,
} from 'lucide-react';
import { AGENT_MASCOT_SQUAD, type WorkerId } from '../../types/liveWorkers';
import type { LiveAndWorkersController } from '../../hooks/useLiveAndWorkers';

interface LiveWorkersHudWidgetProps {
  controller: LiveAndWorkersController;
  onOpenCommandDeck: () => void;
}

const WORKER_ORDER: WorkerId[] = ['kinematics', 'media', 'sysmlAudit'];

function dotClass(status: string): string {
  if (status === 'running') return 'bg-amber-400 animate-ping';
  if (status === 'ready') return 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]';
  if (status === 'fallback') return 'bg-sky-400';
  if (status === 'error') return 'bg-rose-500';
  return 'bg-slate-500';
}

export const LiveWorkersHudWidget: React.FC<LiveWorkersHudWidgetProps> = ({
  controller,
  onOpenCommandDeck,
}) => {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [roomDraft, setRoomDraft] = useState(controller.liveState.roomId);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setRoomDraft(controller.liveState.roomId);
  }, [controller.liveState.roomId]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [open]);

  const { workerStates, liveState } = controller;
  const anyRunning = WORKER_ORDER.some((id) => workerStates[id].status === 'running');
  const activeAvatar =
    AGENT_MASCOT_SQUAD.find((a) => a.id === liveState.selfAvatarId) ?? AGENT_MASCOT_SQUAD[7];
  const lockList = Object.values(liveState.locks);

  const handleCopyRoom = () => {
    try {
      void navigator.clipboard.writeText(liveState.roomId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`État des workers et de la collaboration en direct : ${liveState.enabled ? `${liveState.peers.length} participant(s)` : anyRunning ? 'calcul en cours' : 'en attente'}`}
        aria-expanded={open}
        title="État Multi-Workers Comlink (3) & Mode Live Yjs CRDT"
        className={`si-live-utility inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[10px] font-semibold transition ${
          liveState.enabled
            ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200 shadow-[0_0_16px_-4px_rgba(52,211,153,0.65)]'
            : anyRunning
              ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
              : 'border-slate-700/90 bg-slate-900/75 text-slate-300 hover:border-cyan-400/60 hover:text-white'
        }`}
      >
        <img
          src={activeAvatar.image}
          alt={activeAvatar.name}
          className={`h-4 w-4 rounded object-cover ${anyRunning ? 'agent-working-bounce' : ''}`}
        />

        {/* 3 Worker LEDs */}
        <span className="hidden items-center gap-0.5 sm:inline-flex" aria-label="3 workers">
          {WORKER_ORDER.map((id) => (
            <span
              key={id}
              className={`h-1.5 w-1.5 rounded-full ${dotClass(workerStates[id].status)}`}
              title={`${workerStates[id].label}: ${workerStates[id].status}`}
            />
          ))}
        </span>

        <span className="font-mono text-[9px] font-bold uppercase tracking-wider">
          {liveState.collabConnected || liveState.supabaseConnected ? `LIVE·${liveState.peers.length}` : anyRunning ? 'WORK' : '3W'}
        </span>
      </button>

      {open && (
        <div className="absolute right-0 top-10 z-50 w-[340px] max-w-[92vw] overflow-hidden rounded-2xl border border-emerald-400/35 bg-[#060d18]/96 shadow-[0_24px_64px_-16px_rgba(0,0,0,0.92)] backdrop-blur-xl">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-800/90 bg-gradient-to-r from-emerald-950/60 via-[#081726] to-cyan-950/50 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-[#00F5D4]" />
              <div>
                <div className="text-xs font-bold text-white">Multi-Workers &amp; Mode Live</div>
                <div className="font-mono text-[9px] text-emerald-300/85">
                  Comlink · Yjs CRDT · Fallback sûr
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void controller.runFullWorkerRaid()}
              className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-emerald-400 to-[#00F5D4] px-2 py-1 text-[10px] font-bold text-slate-950 hover:brightness-110"
              title="Exécuter les 3 Web Workers en parallèle"
            >
              <Play className="h-2.5 w-2.5" /> Raid ×3
            </button>
          </div>

          {/* 3 Workers Status List */}
          <div className="space-y-1.5 border-b border-slate-800/80 p-3">
            <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-wider text-slate-400">
              <span>Pool Comlink (Arrière-plan)</span>
              <label className="inline-flex cursor-pointer items-center gap-1 text-slate-300">
                <input
                  type="checkbox"
                  checked={controller.autoWorkersEnabled}
                  onChange={(e) => controller.setAutoWorkersEnabled(e.target.checked)}
                  className="h-3 w-3 accent-emerald-400"
                />
                Auto
              </label>
            </div>
            {WORKER_ORDER.map((id) => {
              const st = workerStates[id];
              return (
                <div
                  key={id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-2.5 py-1.5 text-[10px]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass(st.status)}`} />
                      <span className="truncate font-semibold text-slate-100">{st.label}</span>
                      <span className="rounded bg-slate-800 px-1 font-mono text-[8px] text-cyan-300">
                        {st.usingNativeWorker ? 'THREAD' : st.status === 'idle' ? 'IDLE' : 'FALLBACK'}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[9px] text-slate-400">
                      {st.lastMessage}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void controller.runSingleWorker(id)}
                    className="shrink-0 rounded-lg border border-slate-700 px-1.5 py-1 font-mono text-[9px] text-slate-200 hover:border-[#00F5D4] hover:text-[#00F5D4]"
                  >
                    {st.lastDurationMs !== null ? `${st.lastDurationMs}ms` : 'Run'}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Live Mode Quick Switch */}
          <div className="space-y-2 border-b border-slate-800/80 p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-wider text-slate-400">
                <Radio className={`h-3 w-3 ${liveState.enabled ? 'text-emerald-400' : 'text-slate-500'}`} />
                <span>Synchro Live (optionnelle)</span>
              </div>
              <button
                type="button"
                onClick={() => controller.toggleLive(roomDraft)}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold transition ${
                  liveState.enabled
                    ? 'bg-rose-500/20 text-rose-200 ring-1 ring-rose-500/40 hover:bg-rose-500/30'
                    : 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/50 hover:bg-emerald-500/30'
                }`}
              >
                <Power className="h-3 w-3" />
                {liveState.enabled ? 'Couper Live' : 'Activer Live'}
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={roomDraft}
                onChange={(e) => setRoomDraft(e.target.value.toUpperCase())}
                placeholder="CI-LIVE-ALPHA"
                className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[10px] text-cyan-200 focus:border-emerald-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCopyRoom}
                className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:text-white"
                title="Copier le code room"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[9px] text-slate-400">
              <span>
                {liveState.enabled
                  ? `${liveState.peers.length} connecté(s) · ${liveState.syncCount} sync Yjs`
                  : 'Mode solo local (aucun trafic réseau)'}
              </span>
              {lockList.length > 0 && (
                <span className="inline-flex items-center gap-0.5 text-amber-300">
                  <Lock className="h-2.5 w-2.5" /> {lockList.length} verrou(s)
                </span>
              )}
            </div>
          </div>

          {/* Latest 3 Live Log Entries */}
          <div className="space-y-1 p-3">
            <div className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
              Journal Live récent
            </div>
            <div className="max-h-[92px] space-y-1 overflow-y-auto pr-0.5">
              {liveState.logs.slice(0, 4).map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-lg bg-slate-950/75 px-2 py-1 font-mono text-[9px] text-slate-300"
                >
                  <span className="text-slate-500">{entry.timestamp}</span>{' '}
                  <span className="text-emerald-300">[{entry.category}]</span>{' '}
                  <span>{entry.message}</span>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenCommandDeck();
              }}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/12 px-3 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/22"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#00F5D4]" />
              Ouvrir QG Live &amp; Escouade 8 Agents
              <ExternalLink className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
