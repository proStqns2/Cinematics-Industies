import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Check,
  Copy,
  ExternalLink,
  Lock,
  MessageSquare,
  MousePointer2,
  Plus,
  Radio,
  RefreshCw,
  Send,
  Share2,
  Unlock,
  Users,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import type { LiveSessionState, LiveTransportMode } from '../../types/liveWorkers';
import type { MechaProject } from '../../types/mecha';
import {
  liveCollabService,
  type LiveChatMessage,
  type LivePointerCursor,
} from '../../services/liveCollabService';

interface LiveCollaborativeRoomProps {
  activeProject: MechaProject;
  userDisplayName?: string;
  onSyncRemoteProject: (project: MechaProject, meta: { senderName: string; reason: string }) => void;
  onQuickAddSharedJoint?: (label: string) => void;
  onNotify: (msg: string) => void;
}

const AVATAR_COLORS = ['#00F5D4', '#38BDF8', '#F59E0B', '#A78BFA', '#34D399', '#FB7185'];

export const LiveCollaborativeRoom: React.FC<LiveCollaborativeRoomProps> = ({
  activeProject,
  userDisplayName,
  onSyncRemoteProject,
  onQuickAddSharedJoint,
  onNotify,
}) => {
  const [liveState, setLiveState] = useState<LiveSessionState>(() => liveCollabService.getState());
  const [roomInput, setRoomInput] = useState<string>(() => liveCollabService.getState().roomId);
  const [alias, setAlias] = useState<string>(
    () => userDisplayName || liveCollabService.getState().selfName
  );
  const [color, setColor] = useState<string>(() => liveCollabService.getState().selfColor);
  const [transport, setTransport] = useState<LiveTransportMode>(
    () => liveCollabService.getState().transport
  );
  const [autoSync, setAutoSync] = useState(true);
  const [copiedLink, setCopiedLink] = useState(false);
  const [chatMessages, setChatMessages] = useState<LiveChatMessage[]>(() =>
    liveCollabService.getChatMessages()
  );
  const [chatDraft, setChatDraft] = useState('');
  const [remoteCursors, setRemoteCursors] = useState<LivePointerCursor[]>([]);
  const [lockTarget, setLockTarget] = useState<string>('L01');
  const [quickJointLabel, setQuickJointLabel] = useState('');
  const lastBroadcastPointerRef = useRef(0);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsubState = liveCollabService.subscribe((s) => {
      setLiveState(s);
    });
    const unsubChat = liveCollabService.subscribeChat(setChatMessages);
    const unsubCursors = liveCollabService.subscribeCursors(setRemoteCursors);
    return () => {
      unsubState();
      unsubChat();
      unsubCursors();
    };
  }, []);

  useEffect(() => {
    if (userDisplayName && userDisplayName.trim() && liveState.selfName.startsWith('Ingénieur #')) {
      setAlias(userDisplayName.trim());
      liveCollabService.setProfile({ name: userDisplayName.trim() });
    }
  }, [userDisplayName, liveState.selfName]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages.length]);

  const handleConnect = (targetRoom?: string) => {
    const code = (targetRoom ?? roomInput).trim().toUpperCase() || liveCollabService.generateNewRoomId();
    setRoomInput(code);
    liveCollabService.setProfile({ name: alias.trim() || 'Ingénieur', color });
    liveCollabService.connect(code, transport);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('room', code);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
    window.setTimeout(() => {
      liveCollabService.publishFullProject(activeProject, 'Connexion room duo');
    }, 350);
    onNotify(`Room collaborative ${code} active ! Partagez le lien pour travailler à 2 en direct.`);
  };

  const handleCreateFreshRoom = () => {
    const fresh = `SI-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    handleConnect(fresh);
  };

  const handleDisconnect = () => {
    liveCollabService.disconnect();
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
    onNotify('Session Multi-Work Live déconnectée (mode solo local actif).');
  };

  const handleCopyInvite = async () => {
    const code = liveState.enabled ? liveState.roomId : roomInput.trim().toUpperCase() || 'SI-DUO-01';
    const link = liveCollabService.getInviteUrl(code);
    try {
      await navigator.clipboard.writeText(link);
      setCopiedLink(true);
      onNotify(`Lien d'invitation copié : ${link}`);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      onNotify(`Partagez ce lien : ${link}`);
    }
  };

  const handleOpenSecondTab = () => {
    let code = liveState.roomId;
    if (!liveState.enabled) {
      code = roomInput.trim().toUpperCase() || `SI-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      handleConnect(code);
    }
    const link = liveCollabService.getInviteUrl(code);
    window.open(link, '_blank', 'noopener,noreferrer');
    onNotify(`2e onglet ouvert sur la room ${code} — modifiez le projet ou bougez le curseur !`);
  };

  const handlePushNow = () => {
    if (!liveState.enabled) {
      onNotify('Rejoignez ou créez une room Live avant de diffuser.');
      return;
    }
    liveCollabService.publishFullProject(activeProject, 'Snapshot manuel complet');
    onNotify(`Projet « ${activeProject.name} » diffusé aux pairs (${liveState.peers.length} connecté(s)).`);
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatDraft.trim()) return;
    liveCollabService.sendChatMessage(chatDraft);
    setChatDraft('');
  };

  const handlePadPointerMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!liveState.enabled) return;
    const now = Date.now();
    if (now - lastBroadcastPointerRef.current < 45) return;
    lastBroadcastPointerRef.current = now;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const yPct = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
    liveCollabService.publishPointer(xPct, yPct, 'collab-pad');
  };

  // Expose auto-sync push when project changes while room is active
  useEffect(() => {
    if (!liveState.enabled || !autoSync) return;
    const t = window.setTimeout(() => {
      liveCollabService.publishFullProject(activeProject, 'Auto-sync temps réel');
    }, 300);
    return () => window.clearTimeout(t);
  }, [
    liveState.enabled,
    autoSync,
    activeProject.id,
    activeProject.name,
    activeProject.solids.length,
    activeProject.joints.length,
    activeProject.kinematics.segments.length,
    activeProject.requirements.length,
    activeProject.mu,
    activeProject.mi,
  ]);

  // Keep reference active for external caller lint clarity
  void onSyncRemoteProject;

  const lockEntries = Object.values(liveState.locks).filter((l) => l.expiresAt > Date.now());
  const availableLockTargets = activeProject.joints.map((j) => ({
    id: j.id,
    label: `${j.id} · ${j.name}`,
  }));

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="rounded-3xl border border-[#00F5D4]/30 bg-gradient-to-br from-[#071521]/95 via-[#09121e]/95 to-[#060c14]/95 p-5 shadow-[0_18px_50px_-16px_rgba(0,245,212,0.22)]"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                liveState.enabled
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                  : 'border-slate-700 bg-slate-900 text-slate-300'
              }`}
            >
              <Radio className={`h-3 w-3 ${liveState.enabled ? 'animate-pulse text-emerald-300' : ''}`} />
              {liveState.enabled ? `LIVE · ROOM ${liveState.roomId}` : 'MULTI-WORK DUO PRÊT'}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/30 bg-sky-500/10 px-2.5 py-0.5 font-mono text-[10px] text-sky-200">
              Yjs CRDT · Fonctionne avec ou sans compte
            </span>
            {liveState.enabled && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] ${
                  liveState.supabaseConnected
                    ? 'border-[#00F5D4]/40 bg-[#00F5D4]/10 text-[#00F5D4]'
                    : 'border-amber-400/35 bg-amber-500/10 text-amber-200'
                }`}
              >
                {liveState.supabaseConnected ? (
                  <>
                    <Wifi className="h-3 w-3" /> Cloud Cross-PC + Local
                  </>
                ) : (
                  <>
                    <Zap className="h-3 w-3" /> Multi-Onglets Local instantané
                  </>
                )}
              </span>
            )}
          </div>
          <h2 className="mt-2 text-lg font-black text-white">
            Travail Collaboratif Temps Réel (2+ Ingénieurs simultanés)
          </h2>
          <p className="mt-0.5 text-xs text-slate-300">
            Synchronisez instantanément le schéma cinématique ISO 3952, les liaisons, le curseur moteur, les verrous, les pointeurs souris et le chat d&apos;équipe entre deux utilisateurs via lien <code className="font-mono text-[#00F5D4]">?room=SI-XXXX</code>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCreateFreshRoom}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00F5D4] to-sky-400 px-3.5 py-2 text-xs font-black text-slate-950 shadow-lg shadow-[#00F5D4]/20 transition hover:brightness-110 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Créer une Room Duo
          </button>
          <button
            type="button"
            onClick={handleOpenSecondTab}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#00F5D4]/40 bg-[#00F5D4]/10 px-3 py-2 text-xs font-bold text-[#00F5D4] transition hover:bg-[#00F5D4]/20 cursor-pointer"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Tester dans un 2e onglet
          </button>
          <button
            type="button"
            onClick={() => void handleCopyInvite()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-sky-400/60 hover:text-white cursor-pointer"
          >
            {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedLink ? 'Lien copié !' : 'Copier lien ?room='}
          </button>
        </div>
      </div>

      {/* Controls row */}
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12">
        <div className="md:col-span-3">
          <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-slate-400">
            Votre pseudo ingénieur
          </label>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={alias}
              onChange={(e) => {
                setAlias(e.target.value);
                if (liveState.enabled) liveCollabService.setProfile({ name: e.target.value });
              }}
              placeholder="Ex. Ryad"
              className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-xs text-white focus:border-[#00F5D4] focus:outline-none"
            />
            <div className="flex gap-1">
              {AVATAR_COLORS.slice(0, 4).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setColor(c);
                    liveCollabService.setProfile({ color: c });
                  }}
                  aria-label={`Couleur ${c}`}
                  className={`h-5 w-5 rounded-full transition cursor-pointer ${
                    color === c ? 'ring-2 ring-white scale-110' : 'opacity-70 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="md:col-span-3">
          <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-slate-400">
            Code de Room partagé
          </label>
          <input
            type="text"
            value={roomInput}
            onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
            placeholder="SI-DUO-ALPHA"
            className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 font-mono text-xs font-bold uppercase text-[#00F5D4] focus:border-[#00F5D4] focus:outline-none"
          />
        </div>

        <div className="md:col-span-3">
          <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-slate-400">
            Canal de synchronisation
          </label>
          <select
            value={transport}
            onChange={(e) => setTransport(e.target.value as LiveTransportMode)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-xs text-slate-100 focus:border-[#00F5D4] focus:outline-none cursor-pointer"
          >
            <option value="hybrid">Hybride (Local + Supabase Realtime + SSE)</option>
            <option value="broadcast">Local multi-onglets (BroadcastChannel)</option>
            <option value="supabase">Cloud cross-appareils (Supabase Realtime)</option>
          </select>
        </div>

        <div className="flex items-end gap-2 md:col-span-3">
          {!liveState.enabled ? (
            <button
              type="button"
              onClick={() => handleConnect()}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-500/20 px-3 py-2 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/30 cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5" />
              Rejoindre la Room
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handlePushNow}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#00F5D4]/45 bg-[#00F5D4]/15 px-2.5 py-2 text-xs font-bold text-[#00F5D4] transition hover:bg-[#00F5D4]/25 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Sync ({liveState.syncCount})
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-500/25 cursor-pointer"
              >
                <WifiOff className="h-3.5 w-3.5" />
                Quitter
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main 3-column live grid: Peers & Locks | Live Shared Cursor Canvas | Live Chat */}
      <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Col 1: Connected Engineers + Soft Element Locks */}
        <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-950/70 p-3.5 lg:col-span-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
              <Users className="h-3.5 w-3.5 text-[#00F5D4]" />
              Ingénieurs en ligne ({liveState.peers.length})
            </span>
            <label className="inline-flex items-center gap-1.5 font-mono text-[10px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSync}
                onChange={(e) => setAutoSync(e.target.checked)}
                className="accent-[#00F5D4]"
              />
              Auto-sync
            </label>
          </div>

          <div className="space-y-1.5">
            {liveState.peers.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-800 px-3 py-3 text-[11px] text-slate-400">
                Activez la room ou cliquez sur « Tester dans un 2e onglet » pour voir les deux ingénieurs connectés en temps réel.
              </p>
            ) : (
              liveState.peers.map((peer) => (
                <div
                  key={peer.clientId}
                  className="flex items-center justify-between rounded-xl border border-slate-800/90 bg-slate-900/70 px-2.5 py-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full shadow"
                      style={{ backgroundColor: peer.color }}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-white">
                        {peer.name} {peer.isSelf ? '(Vous)' : ''}
                      </p>
                      <p className="truncate font-mono text-[10px] text-slate-400">
                        Atelier : {peer.activeWorkshop}
                      </p>
                    </div>
                  </div>
                  {peer.lockedElementId && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/35 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[9px] text-amber-200">
                      <Lock className="h-2.5 w-2.5" />
                      {peer.lockedElementId}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Soft locks */}
          <div className="border-t border-slate-800 pt-3">
            <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Verrouillage anti-conflit (TTL 25 s)
            </p>
            <div className="flex gap-1.5">
              <select
                value={lockTarget}
                onChange={(e) => setLockTarget(e.target.value)}
                className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-[11px] text-slate-200"
              >
                {availableLockTargets.length > 0 ? (
                  availableLockTargets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))
                ) : (
                  <option value="SCHEMA-MAIN">Schéma principal</option>
                )}
              </select>
              <button
                type="button"
                disabled={!liveState.enabled}
                onClick={() => {
                  const res = liveCollabService.acquireLock(lockTarget, lockTarget);
                  if (!res.ok) {
                    onNotify(`Déjà verrouillé par ${res.holder} !`);
                  } else {
                    onNotify(`Élément ${lockTarget} verrouillé pour 25 s.`);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 disabled:opacity-40 cursor-pointer"
              >
                <Lock className="h-3 w-3" />
                Lock
              </button>
            </div>
            {lockEntries.length > 0 && (
              <div className="mt-2 space-y-1">
                {lockEntries.map((l) => (
                  <div
                    key={l.elementId}
                    className="flex items-center justify-between rounded-lg border border-amber-400/25 bg-amber-500/5 px-2 py-1 font-mono text-[10px] text-amber-200"
                  >
                    <span>
                      {l.elementLabel} → {l.ownerName}
                    </span>
                    {l.ownerId === liveState.selfClientId && (
                      <button
                        type="button"
                        onClick={() => liveCollabService.releaseLock(l.elementId)}
                        className="inline-flex items-center gap-0.5 text-slate-300 hover:text-white cursor-pointer"
                      >
                        <Unlock className="h-2.5 w-2.5" />
                        Libérer
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Col 2: Live Interactive Shared Pointer Board + Quick Joint Sync */}
        <div className="flex flex-col justify-between space-y-3 rounded-2xl border border-slate-800 bg-slate-950/70 p-3.5 lg:col-span-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
              <MousePointer2 className="h-3.5 w-3.5 text-sky-300" />
              Tableau Pointeurs &amp; État partagé
            </span>
            <span className="font-mono text-[10px] text-slate-400">
              {activeProject.solids.length}S / {activeProject.joints.length}L
            </span>
          </div>

          <div
            onMouseMove={handlePadPointerMove}
            className="relative h-44 w-full overflow-hidden rounded-xl border border-slate-800 bg-[#040b14] p-3 select-none"
            style={{
              backgroundImage:
                'radial-gradient(circle, rgba(0,245,212,0.14) 1px, transparent 1px)',
              backgroundSize: '18px 18px',
            }}
          >
            <div className="pointer-events-none text-center mt-12">
              <p className="font-mono text-[11px] font-bold text-slate-300">
                {activeProject.name}
              </p>
              <p className="mt-1 text-[10px] text-slate-500">
                {liveState.enabled
                  ? 'Déplacez votre souris ici : votre binôme voit votre curseur en direct !'
                  : 'Connectez une room pour activer les curseurs multi-utilisateurs.'}
              </p>
              {liveState.lastSyncedAt && (
                <p className="mt-1 font-mono text-[9.5px] text-emerald-300">
                  Dernière sync : {liveState.lastSyncedAt}
                </p>
              )}
            </div>

            {remoteCursors.map((c) => (
              <div
                key={c.clientId}
                className="pointer-events-none absolute z-10 transition-all duration-75"
                style={{ left: `${c.xPct}%`, top: `${c.yPct}%` }}
              >
                <MousePointer2
                  className="h-4 w-4 -translate-x-0.5 -translate-y-0.5 drop-shadow"
                  style={{ color: c.color, fill: c.color }}
                />
                <span
                  className="ml-2 inline-block whitespace-nowrap rounded-md px-1.5 py-0.5 font-mono text-[9px] font-bold text-slate-950 shadow"
                  style={{ backgroundColor: c.color }}
                >
                  {c.name}
                </span>
              </div>
            ))}
          </div>

          {/* Shared motor slider + quick joint add */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[10.5px] text-slate-300">
              <span>Angle moteur partagé q</span>
              <span className="font-mono font-bold text-[#00F5D4]">
                {Math.round(liveState.sharedMotorQ ?? 0)}°
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={360}
              value={liveState.sharedMotorQ ?? 0}
              onChange={(e) => liveCollabService.publishMotorQ(Number(e.target.value))}
              className="w-full accent-[#00F5D4] cursor-pointer"
            />
            {onQuickAddSharedJoint && (
              <div className="flex gap-1.5 pt-1">
                <input
                  type="text"
                  value={quickJointLabel}
                  onChange={(e) => setQuickJointLabel(e.target.value)}
                  placeholder="Ajouter liaison partagée (ex. Pivot C)…"
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] text-white placeholder:text-slate-500"
                />
                <button
                  type="button"
                  onClick={() => {
                    onQuickAddSharedJoint(quickJointLabel.trim() || `Pivot Duo ${activeProject.joints.length + 1}`);
                    setQuickJointLabel('');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  Ajouter
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Col 3: Real-Time Duo/Team Chat */}
        <div className="flex flex-col rounded-2xl border border-slate-800 bg-slate-950/70 p-3.5 lg:col-span-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
              <MessageSquare className="h-3.5 w-3.5 text-amber-300" />
              Chat d&apos;équipe en direct
            </span>
            <span className="font-mono text-[10px] text-slate-400">
              {chatMessages.length} msg
            </span>
          </div>

          <div className="mt-2 h-48 flex-1 space-y-2 overflow-y-auto rounded-xl border border-slate-800/80 bg-[#040b14] p-2.5">
            {chatMessages.length === 0 ? (
              <p className="py-8 text-center text-[11px] text-slate-500">
                Aucun message pour l&apos;instant. Discutez ici avec votre coéquipier pendant l&apos;édition du mécanisme ou du diagramme SysML.
              </p>
            ) : (
              chatMessages.map((m) => {
                const mine = m.senderId === liveState.selfClientId;
                return (
                  <div
                    key={m.id}
                    className={`rounded-xl px-2.5 py-1.5 text-[11px] ${
                      mine
                        ? 'ml-6 border border-[#00F5D4]/30 bg-[#00F5D4]/10 text-slate-100'
                        : 'mr-6 border border-slate-700/80 bg-slate-900 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[9.5px]">
                      <span className="font-bold" style={{ color: m.senderColor }}>
                        {m.senderName}
                      </span>
                      <span className="font-mono text-slate-500">{m.timestamp}</span>
                    </div>
                    <p className="mt-0.5 break-words leading-relaxed">{m.text}</p>
                  </div>
                );
              })
            )}
            <div ref={chatEndRef} />
          </div>

          <form onSubmit={handleSendChat} className="mt-2 flex gap-1.5">
            <input
              type="text"
              value={chatDraft}
              onChange={(e) => setChatDraft(e.target.value)}
              placeholder={liveState.enabled ? 'Écrire un message à votre binôme…' : 'Connectez une room pour diffuser…'}
              className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-[#00F5D4] focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center rounded-xl bg-[#00F5D4] px-3 py-1.5 text-slate-950 transition hover:brightness-110 cursor-pointer"
              aria-label="Envoyer"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      </div>
    </motion.section>
  );
};
