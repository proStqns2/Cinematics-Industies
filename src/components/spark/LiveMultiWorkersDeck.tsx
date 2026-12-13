import React, { useState } from 'react';
import {
  Cpu,
  Radio,
  Play,
  Lock,
  Unlock,
  Copy,
  Check,
  RefreshCw,
  Trash2,
  Power,
  ShieldCheck,
  AlertTriangle,
  Activity,
  Film,
  CheckCircle2,
  Sparkles,
  Users,
  Wand2,
} from 'lucide-react';
import type { MechaProject } from '../../types/mecha';
import {
  AGENT_MASCOT_SQUAD,
  type LiveLogCategory,
  type LiveTransportMode,
  type WorkerId,
} from '../../types/liveWorkers';
import type { LiveAndWorkersController } from '../../hooks/useLiveAndWorkers';

interface LiveMultiWorkersDeckProps {
  project: MechaProject;
  controller: LiveAndWorkersController;
  onNotify: (msg: string) => void;
}

const LOG_COLORS: Record<LiveLogCategory, string> = {
  sync: 'text-[#00F5D4] bg-cyan-500/15 border-cyan-400/35',
  presence: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/35',
  lock: 'text-amber-300 bg-amber-500/15 border-amber-400/35',
  worker: 'text-violet-300 bg-violet-500/15 border-violet-400/35',
  gemini: 'text-fuchsia-300 bg-fuchsia-500/15 border-fuchsia-400/35',
  physics: 'text-rose-300 bg-rose-500/15 border-rose-400/35',
  system: 'text-slate-300 bg-slate-800/80 border-slate-700',
};

export const LiveMultiWorkersDeck: React.FC<LiveMultiWorkersDeckProps> = ({
  project,
  controller,
  onNotify,
}) => {
  const {
    workerStates,
    liveState,
    lastKinematicsResult,
    lastMediaResult,
    lastSysmlResult,
    squadXpBonus,
  } = controller;

  const [roomInput, setRoomInput] = useState(liveState.roomId);
  const [nameInput, setNameInput] = useState(liveState.selfName);
  const [transport, setTransport] = useState<LiveTransportMode>(liveState.transport);
  const [logFilter, setLogFilter] = useState<LiveLogCategory | 'all'>('all');
  const [copied, setCopied] = useState(false);
  const [raiding, setRaiding] = useState(false);

  const handleRaid = async () => {
    setRaiding(true);
    try {
      await controller.runFullWorkerRaid();
    } finally {
      window.setTimeout(() => setRaiding(false), 450);
    }
  };

  const handleCopyRoom = () => {
    try {
      void navigator.clipboard.writeText(liveState.roomId);
      setCopied(true);
      onNotify(`Code room « ${liveState.roomId} » copié — ouvrez un 2ᵉ onglet pour tester Yjs Live !`);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const filteredLogs =
    logFilter === 'all'
      ? liveState.logs
      : liveState.logs.filter((l) => l.category === logFilter);

  const totalJobs =
    workerStates.kinematics.jobsCompleted +
    workerStates.media.jobsCompleted +
    workerStates.sysmlAudit.jobsCompleted;

  return (
    <div className="space-y-5">
      {/* ====================================================================
       * 1. PLAYFUL 8-AGENT PIXEL-ART SQUAD BANNER (ALL 8 UPLOADED MASCOTS!)
       * ================================================================== */}
      <section className="rounded-3xl border border-emerald-400/30 bg-[#050d16]/82 p-5 shadow-[0_0_50px_-18px_rgba(52,245,132,0.4)] backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-200">
              <Sparkles className="h-3 w-3 text-emerald-300" />
              Escouade Multi-Workers · 8 Agents IA
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-white sm:text-2xl">
              Calculs en arrière-plan (Comlink) &amp; Collaboration Live (Yjs CRDT)
            </h2>
            <p className="text-xs text-slate-300">
              Chaque mascotte pilote sa brique technologique sans jamais bloquer l’interface 60 FPS. Cliquez sur une carte pour lancer son worker ou sélectionnez-la comme avatar Live !
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 px-3 py-1.5 text-right font-mono">
              <div className="text-[9px] uppercase text-amber-300">XP Escouade</div>
              <div className="text-sm font-extrabold text-amber-200">
                {3990 + squadXpBonus + totalJobs * 15} XP
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleRaid()}
              disabled={raiding}
              className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 via-[#00F5D4] to-sky-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-[0_0_26px_-4px_rgba(0,245,212,0.75)] transition hover:scale-[1.02] hover:brightness-110 disabled:opacity-70"
            >
              <Play className={`h-4 w-4 ${raiding ? 'animate-spin' : ''}`} />
              {raiding ? 'Raid en cours…' : 'Lancer un Raid Multi-Workers (×3)'}
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {AGENT_MASCOT_SQUAD.map((agent) => {
            const wState = agent.workerId ? workerStates[agent.workerId] : null;
            const isWorking = raiding || wState?.status === 'running';
            const isMyAvatar = liveState.selfAvatarId === agent.id;
            const xp = agent.xpBase + (wState ? wState.jobsCompleted * 25 : 0) + (isMyAvatar ? 50 : 0);

            return (
              <div
                key={agent.id}
                className={`group flex flex-col justify-between rounded-2xl border bg-[#071322]/90 p-3 transition duration-300 hover:-translate-y-1 ${agent.ringColor} ${
                  isWorking ? 'shadow-lg ring-1 ring-emerald-400/60' : ''
                }`}
              >
                <div>
                  <div className="relative overflow-hidden rounded-xl border border-slate-700/80 bg-[#0b1c2f]">
                    <img
                      src={agent.image}
                      alt={agent.name}
                      className={`mx-auto h-28 w-full object-contain p-1.5 transition duration-300 group-hover:scale-105 ${
                        isWorking ? 'agent-working-bounce' : 'agent-idle-float'
                      }`}
                    />
                    <span
                      className={`absolute right-2 top-2 rounded-full px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase ${
                        isWorking
                          ? 'bg-amber-400 text-slate-950 animate-pulse'
                          : wState?.usingNativeWorker
                            ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/50'
                            : 'bg-slate-900/85 text-cyan-200 ring-1 ring-slate-600/70'
                      }`}
                    >
                      {isWorking
                        ? 'RUN'
                        : wState
                          ? wState.usingNativeWorker
                            ? 'WORKER'
                            : wState.status === 'fallback'
                              ? 'SAFE'
                              : 'READY'
                          : liveState.collabConnected || liveState.supabaseConnected
                            ? 'LIVE'
                            : 'STANDBY'}
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-start justify-between gap-2">
                    <div>
                      <div className={`text-xs font-extrabold ${agent.accent}`}>{agent.name}</div>
                      <div className="text-[10px] font-medium text-slate-300">{agent.role}</div>
                    </div>
                    <span className="rounded-md bg-slate-900 px-1.5 py-0.5 font-mono text-[9px] text-amber-300">
                      {xp} XP
                    </span>
                  </div>

                  <p className="mt-1.5 rounded-lg bg-slate-950/70 px-2 py-1 text-[10px] italic text-slate-300">
                    « {isWorking ? agent.workingQuote : agent.idleQuote} »
                  </p>

                  <div className="mt-2 flex flex-wrap gap-1">
                    {agent.techStack.map((tech) => (
                      <span
                        key={tech}
                        className="rounded border border-slate-700/80 bg-slate-900/80 px-1.5 py-0.5 font-mono text-[8.5px] text-slate-300"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-2.5 flex items-center gap-1.5 border-t border-slate-800/80 pt-2">
                  {agent.workerId ? (
                    <button
                      type="button"
                      onClick={() => void controller.runSingleWorker(agent.workerId as WorkerId)}
                      className="flex-1 rounded-lg bg-slate-800/90 px-2 py-1 text-[10px] font-bold text-white transition hover:bg-emerald-500/25 hover:text-emerald-200"
                    >
                      ▶ Exécuter Worker
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => controller.toggleLive(roomInput, transport)}
                      className="flex-1 rounded-lg bg-slate-800/90 px-2 py-1 text-[10px] font-bold text-white transition hover:bg-fuchsia-500/25 hover:text-fuchsia-200"
                    >
                      {liveState.enabled ? '● Live Actif' : '⚡ Activer Live'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      controller.setLiveProfile({ avatarId: agent.id });
                      onNotify(`Avatar Live changé : ${agent.name} !`);
                    }}
                    className={`rounded-lg border px-2 py-1 text-[9px] font-bold transition ${
                      isMyAvatar
                        ? 'border-[#00F5D4] bg-[#00F5D4]/20 text-[#00F5D4]'
                        : 'border-slate-700 text-slate-400 hover:border-slate-500 hover:text-white'
                    }`}
                    title="Utiliser comme avatar en Mode Live"
                  >
                    {isMyAvatar ? '✓ Moi' : 'Avatar'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ====================================================================
       * 2. THREE DEDICATED COMLINK WORKER TELEMETRY PANELS
       * ================================================================== */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Worker 1: Kinematics & Topology */}
        <div className="rounded-3xl border border-cyan-500/30 bg-[#060f1d]/85 p-4 backdrop-blur-xl">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#00F5D4]" />
              <div>
                <div className="text-xs font-bold text-white">Worker 1 · Cinématique</div>
                <div className="font-mono text-[9px] text-cyan-300">kinematics.worker.ts</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void controller.runSingleWorker('kinematics')}
              className="rounded-xl border border-cyan-400/45 bg-cyan-500/15 px-2.5 py-1 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/25"
            >
              Recalculer
            </button>
          </div>
          <div className="mt-2 font-mono text-[10px] text-slate-400">
            Jobs : <strong className="text-white">{workerStates.kinematics.jobsCompleted}</strong> ·{' '}
            {workerStates.kinematics.usingNativeWorker ? 'Web Worker natif' : 'Fallback sûr'} ·{' '}
            <strong className="text-[#00F5D4]">
              {workerStates.kinematics.lastDurationMs ?? '—'} ms
            </strong>
          </div>

          {lastKinematicsResult ? (
            <div className="mt-3 space-y-2.5">
              <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px]">
                <div className="rounded-xl bg-slate-950/80 p-2 text-center">
                  <div className="text-[9px] text-slate-400">Cycles γ</div>
                  <div className="text-sm font-bold text-[#00F5D4]">
                    {lastKinematicsResult.topology.cyclomaticGamma}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950/80 p-2 text-center">
                  <div className="text-[9px] text-slate-400">h spatial</div>
                  <div className="text-sm font-bold text-amber-300">
                    {lastKinematicsResult.topology.hyperstaticSpatial}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950/80 p-2 text-center">
                  <div className="text-[9px] text-slate-400">v max</div>
                  <div className="text-sm font-bold text-sky-300">
                    {lastKinematicsResult.peakSpeed.toFixed(2)}
                  </div>
                </div>
              </div>

              {/* Live SVG velocity sparkline */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/85 p-2">
                <div className="mb-1 flex justify-between font-mono text-[9px] text-slate-400">
                  <span>Profil vitesse max |v(q)| ({lastKinematicsResult.sweep.length} pts)</span>
                  <span className="text-[#00F5D4]">pic à q={lastKinematicsResult.peakSpeedQ}</span>
                </div>
                <svg viewBox="0 0 260 64" className="h-14 w-full">
                  <polyline
                    fill="none"
                    stroke="#00F5D4"
                    strokeWidth="2"
                    points={lastKinematicsResult.sweep
                      .map((pt, i) => {
                        const x = (i / Math.max(1, lastKinematicsResult.sweep.length - 1)) * 252 + 4;
                        const norm =
                          lastKinematicsResult.peakSpeed > 0
                            ? pt.maxSpeed / lastKinematicsResult.peakSpeed
                            : 0;
                        const y = 58 - norm * 50;
                        return `${x.toFixed(1)},${y.toFixed(1)}`;
                      })
                      .join(' ')}
                  />
                </svg>
              </div>
              {lastKinematicsResult.topology.grashofSummary && (
                <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[10px] text-emerald-200">
                  {lastKinematicsResult.topology.grashofSummary}
                </div>
              )}
            </div>
          ) : (
            <div className="mt-4 rounded-xl border border-dashed border-slate-700 p-4 text-center text-[11px] text-slate-400">
              Cliquez « Recalculer » pour lancer le balayage off-thread.
            </div>
          )}
        </div>

        {/* Worker 2: Multimedia Offscreen */}
        <div className="rounded-3xl border border-amber-400/30 bg-[#060f1d]/85 p-4 backdrop-blur-xl">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Film className="h-4 w-4 text-amber-300" />
              <div>
                <div className="text-xs font-bold text-white">Worker 2 · Multimédia</div>
                <div className="font-mono text-[9px] text-amber-300">media.worker.ts</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void controller.runSingleWorker('media')}
              className="rounded-xl border border-amber-400/45 bg-amber-500/15 px-2.5 py-1 text-[10px] font-bold text-amber-200 hover:bg-amber-500/25"
            >
              Benchmark
            </button>
          </div>
          <div className="mt-2 font-mono text-[10px] text-slate-400">
            Jobs : <strong className="text-white">{workerStates.media.jobsCompleted}</strong> ·{' '}
            {workerStates.media.usingNativeWorker ? 'Web Worker natif' : 'Fallback sûr'} ·{' '}
            <strong className="text-amber-300">{workerStates.media.lastDurationMs ?? '—'} ms</strong>
          </div>

          {lastMediaResult ? (
            <div className="mt-3 space-y-2.5">
              <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px]">
                <div className="rounded-xl bg-slate-950/80 p-2 text-center">
                  <div className="text-[9px] text-slate-400">Frames</div>
                  <div className="text-sm font-bold text-white">{lastMediaResult.totalFrames}</div>
                </div>
                <div className="rounded-xl bg-slate-950/80 p-2 text-center">
                  <div className="text-[9px] text-slate-400">Keyframes</div>
                  <div className="text-sm font-bold text-amber-300">
                    {lastMediaResult.keyframeIndices.length}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950/80 p-2 text-center">
                  <div className="text-[9px] text-slate-400">Pic mouv.</div>
                  <div className="text-sm font-bold text-emerald-300">
                    {(lastMediaResult.peakMotion * 100).toFixed(0)}%
                  </div>
                </div>
              </div>

              {/* Optical centroid tracking preview */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/85 p-2">
                <div className="mb-1 flex justify-between font-mono text-[9px] text-slate-400">
                  <span>Trajectoire suivie (frame diff offscreen)</span>
                  <span className="text-amber-300">
                    KF: [{lastMediaResult.keyframeIndices.join(', ')}]
                  </span>
                </div>
                <svg viewBox="0 0 260 64" className="h-14 w-full">
                  <polyline
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth="1.6"
                    strokeDasharray="3 2"
                    points={lastMediaResult.trackedPath
                      .map((p) => `${(p.x * 220 + 20).toFixed(1)},${(p.y * 54 + 5).toFixed(1)}`)
                      .join(' ')}
                  />
                  {lastMediaResult.scores
                    .filter((s) => s.isKeyframe)
                    .map((s) => (
                      <circle
                        key={s.index}
                        cx={s.centroidX * 220 + 20}
                        cy={s.centroidY * 54 + 5}
                        r="3.2"
                        fill="#00F5D4"
                      />
                    ))}
                </svg>
              </div>
            </div>
          ) : (
            <div className="mt-4 rounded-xl border border-dashed border-slate-700 p-4 text-center text-[11px] text-slate-400">
              Cliquez « Benchmark » pour tester le frame-differencing &amp; la sélection de keyframes vidéo.
            </div>
          )}
        </div>

        {/* Worker 3: SysML Audit */}
        <div className="rounded-3xl border border-violet-400/30 bg-[#060f1d]/85 p-4 backdrop-blur-xl">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-violet-300" />
              <div>
                <div className="text-xs font-bold text-white">Worker 3 · Audit SysML</div>
                <div className="font-mono text-[9px] text-violet-300">sysml-audit.worker.ts</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void controller.runSingleWorker('sysmlAudit')}
              className="rounded-xl border border-violet-400/45 bg-violet-500/15 px-2.5 py-1 text-[10px] font-bold text-violet-200 hover:bg-violet-500/25"
            >
              Auditer
            </button>
          </div>
          <div className="mt-2 font-mono text-[10px] text-slate-400">
            Jobs : <strong className="text-white">{workerStates.sysmlAudit.jobsCompleted}</strong> ·{' '}
            {workerStates.sysmlAudit.usingNativeWorker ? 'Web Worker natif' : 'Fallback sûr'} ·{' '}
            <strong className="text-violet-300">
              {workerStates.sysmlAudit.lastDurationMs ?? '—'} ms
            </strong>
          </div>

          {lastSysmlResult ? (
            <div className="mt-3 space-y-2">
              <div className="flex items-center justify-between rounded-xl bg-slate-950/85 px-3 py-2">
                <div>
                  <div className="font-mono text-[9px] text-slate-400">Note Cohérence</div>
                  <div className="font-display text-xl font-extrabold text-white">
                    {lastSysmlResult.score}/100{' '}
                    <span className="text-sm text-emerald-300">({lastSysmlResult.grade})</span>
                  </div>
                </div>
                <div className="text-right font-mono text-[9px] text-slate-300">
                  <div>REQ tracées : {lastSysmlResult.reqSatisfied}/{lastSysmlResult.reqTotal}</div>
                  <div>
                    Flux E:{lastSysmlResult.flowCounts.energy} · M:{lastSysmlResult.flowCounts.matter} · I:{lastSysmlResult.flowCounts.information}
                  </div>
                </div>
              </div>
              <div className="max-h-[92px] space-y-1 overflow-y-auto pr-0.5 text-[10px]">
                {lastSysmlResult.issues.slice(0, 5).map((iss) => (
                  <div
                    key={iss.id}
                    className="flex items-start gap-1.5 rounded-lg border border-slate-800 bg-slate-950/75 px-2 py-1"
                  >
                    {iss.severity === 'ok' ? (
                      <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                    ) : (
                      <AlertTriangle
                        className={`mt-0.5 h-3 w-3 shrink-0 ${
                          iss.severity === 'error'
                            ? 'text-rose-400'
                            : iss.severity === 'warning'
                              ? 'text-amber-300'
                              : 'text-sky-300'
                        }`}
                      />
                    )}
                    <div className="min-w-0">
                      <span className="font-mono text-[9px] font-bold text-slate-400">[{iss.domain}]</span>{' '}
                      <span className="text-slate-200">{iss.title}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-4 rounded-xl border border-dashed border-slate-700 p-4 text-center text-[11px] text-slate-400">
              Cliquez « Auditer » pour vérifier REQ / BDD / IBD hors-thread.
            </div>
          )}
        </div>
      </div>

      {/* ====================================================================
       * 3. LIVE COLLABORATION ROOM (Yjs CRDT + SOFT LOCKS + EVENT JOURNAL)
       * ================================================================== */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Room Controls, Presence & Soft Locks */}
        <div className="space-y-4 rounded-3xl border border-emerald-400/30 bg-[#060f1d]/86 p-5 backdrop-blur-xl lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Radio
                className={`h-4 w-4 ${liveState.enabled ? 'animate-pulse text-emerald-400' : 'text-slate-400'}`}
              />
              <div>
                <h3 className="text-sm font-bold text-white">Mode Live · Yjs CRDT Temps Réel</h3>
                <div className="font-mono text-[9px] text-slate-400">
                  Optionnel · BroadcastChannel multi-onglet + Supabase Realtime
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => controller.toggleLive(roomInput, transport)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                liveState.enabled
                  ? 'bg-rose-500/20 text-rose-200 ring-1 ring-rose-400/50 hover:bg-rose-500/30'
                  : 'bg-emerald-400 text-slate-950 hover:brightness-110'
              }`}
            >
              <Power className="h-3.5 w-3.5" />
              {liveState.enabled ? 'Désactiver Live' : 'Activer Mode Live'}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="text-[10px] text-slate-400">
              Votre pseudo Live
              <input
                type="text"
                value={nameInput}
                onChange={(e) => {
                  setNameInput(e.target.value);
                  controller.setLiveProfile({ name: e.target.value });
                }}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
              />
            </label>
            <label className="text-[10px] text-slate-400">
              Transport temps réel
              <select
                value={transport}
                onChange={(e) => {
                  const next = e.target.value as LiveTransportMode;
                  setTransport(next);
                  if (liveState.enabled) controller.connectRoom(roomInput, next);
                }}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-cyan-200 focus:border-emerald-400 focus:outline-none"
              >
                <option value="hybrid">Hybride (Local Broadcast + Supabase Realtime)</option>
                <option value="broadcast">Local multi-onglets uniquement (offline)</option>
                <option value="supabase">Supabase Realtime uniquement</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={roomInput}
              onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
              className="min-w-[140px] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs font-bold text-[#00F5D4]"
            />
            <button
              type="button"
              onClick={() => setRoomInput(controller.generateNewRoomId())}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-cyan-400"
              title="Générer un nouveau code room"
            >
              <Wand2 className="h-3.5 w-3.5" /> Nouveau
            </button>
            <button
              type="button"
              onClick={() => controller.connectRoom(roomInput, transport)}
              className="rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
            >
              Rejoindre
            </button>
            <button
              type="button"
              onClick={handleCopyRoom}
              className="rounded-xl border border-slate-700 bg-slate-900 p-2 text-slate-300 hover:text-white"
              title="Copier le code room"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
            {liveState.enabled && (
              <button
                type="button"
                onClick={controller.forceSyncNow}
                className="rounded-xl border border-cyan-400/45 bg-cyan-500/15 p-2 text-cyan-200 hover:bg-cyan-500/25"
                title="Forcer l’envoi de l’état Yjs maintenant"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Shared Motor Parameter q synced live via Yjs */}
          <div className="rounded-2xl border border-slate-800 bg-slate-950/75 p-3">
            <div className="flex items-center justify-between font-mono text-[10px]">
              <span className="text-slate-300">
                Paramètre moteur partagé ({project.kinematics.inputParam.symbol}) :
              </span>
              <span className="font-bold text-[#00F5D4]">
                {(liveState.sharedMotorQ ?? project.kinematics.inputParam.defaultValue).toFixed(1)}{' '}
                {project.kinematics.inputParam.unit}
              </span>
            </div>
            <input
              type="range"
              min={project.kinematics.inputParam.min}
              max={project.kinematics.inputParam.max}
              step={project.kinematics.inputParam.step || 1}
              value={liveState.sharedMotorQ ?? project.kinematics.inputParam.defaultValue}
              onChange={(e) => controller.publishSharedMotorQ(Number(e.target.value))}
              className="mt-2 w-full accent-emerald-400"
            />
          </div>

          {/* Connected Peers */}
          <div>
            <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
              <Users className="h-3 w-3 text-emerald-300" />
              <span>Présence ({liveState.peers.length})</span>
              {liveState.supabaseConnected && (
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[8px] text-emerald-300">
                  SUPABASE REALTIME OK
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {liveState.peers.map((peer) => {
                const av =
                  AGENT_MASCOT_SQUAD.find((a) => a.id === peer.avatarId) ?? AGENT_MASCOT_SQUAD[7];
                return (
                  <div
                    key={peer.clientId}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-950/80 px-2.5 py-1.5 text-[11px]"
                  >
                    <img src={av.image} alt={av.name} className="h-6 w-6 rounded-md object-cover" />
                    <div>
                      <div className="font-bold text-white">
                        {peer.name} {peer.isSelf ? '(Vous)' : ''}
                      </div>
                      <div className="font-mono text-[9px] text-slate-400">
                        onglet: {peer.activeWorkshop}
                        {peer.lockedElementId ? ` · 🔒 ${peer.lockedElementId}` : ''}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Soft Element Locks (joints & solids) */}
          <div>
            <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
              <Lock className="h-3 w-3 text-amber-300" />
              <span>Verrouillage léger anti-écrasement (TTL 25s)</span>
            </div>
            <div className="flex max-h-[112px] flex-wrap gap-1.5 overflow-y-auto">
              {[
                ...project.solids.map((s) => ({ id: s.id, label: `${s.id} (${s.shortName})` })),
                ...project.joints.map((j) => ({ id: j.id, label: `${j.id} · ${j.type}` })),
              ].map((el) => {
                const lock = liveState.locks[el.id];
                const mine = lock?.ownerId === liveState.selfClientId;
                return (
                  <button
                    key={el.id}
                    type="button"
                    onClick={() => {
                      if (mine) controller.releaseSoftLock(el.id);
                      else controller.acquireSoftLock(el.id, el.label);
                    }}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[10px] transition ${
                      mine
                        ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100'
                        : lock
                          ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                          : 'border-slate-800 bg-slate-950/75 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {lock ? <Lock className="h-2.5 w-2.5" /> : <Unlock className="h-2.5 w-2.5 opacity-50" />}
                    <span>{el.label}</span>
                    {lock && !mine && <span className="text-[8px]">({lock.ownerName})</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Live Event Journal */}
        <div className="flex flex-col rounded-3xl border border-cyan-500/30 bg-[#060f1d]/86 p-5 backdrop-blur-xl lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-[#00F5D4]" />
              <h3 className="text-sm font-bold text-white">
                Journal Live ({filteredLogs.length})
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {(['all', 'worker', 'sync', 'lock', 'presence', 'gemini', 'physics'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setLogFilter(cat)}
                  className={`rounded-lg px-2 py-0.5 font-mono text-[9px] font-bold uppercase transition ${
                    logFilter === cat
                      ? 'bg-[#00F5D4]/20 text-[#00F5D4] ring-1 ring-[#00F5D4]/50'
                      : 'bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
              <button
                type="button"
                onClick={controller.clearLiveLogs}
                className="ml-1 rounded-lg p-1 text-slate-500 hover:text-rose-400"
                title="Effacer le journal"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-3 max-h-[380px] flex-1 space-y-1.5 overflow-y-auto pr-1">
            {filteredLogs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-800 p-8 text-center text-xs text-slate-500">
                Aucun événement pour ce filtre. Lancez un Raid Multi-Workers ou activez le Mode Live !
              </div>
            ) : (
              filteredLogs.map((entry) => {
                const av = AGENT_MASCOT_SQUAD.find((a) => a.id === entry.avatarId);
                return (
                  <div
                    key={entry.id}
                    className="flex items-start gap-2.5 rounded-xl border border-slate-800/90 bg-slate-950/75 px-3 py-2 text-xs"
                  >
                    {av && (
                      <img
                        src={av.image}
                        alt={av.name}
                        className="mt-0.5 h-6 w-6 shrink-0 rounded-md object-cover"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[9px]">
                        <span className="text-slate-500">{entry.timestamp}</span>
                        <span
                          className={`rounded border px-1.5 py-0.2 font-bold uppercase ${LOG_COLORS[entry.category]}`}
                        >
                          {entry.category}
                        </span>
                        <span className="font-semibold text-slate-200">{entry.actor}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-200">{entry.message}</div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
