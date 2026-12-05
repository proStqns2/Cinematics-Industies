import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  Lock,
  Radio,
  RefreshCw,
  Server,
  Unlock,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { LiveAndWorkersController } from '../hooks/useLiveAndWorkers';
import {
  buildLiveWorkspaceBundle,
  liveCollabService,
  probeBackendHealth,
} from './liveBridge';

interface LivePresenceBarProps {
  controller: LiveAndWorkersController;
  selectedElementId: string | null;
  onNotify?: (msg: string) => void;
}

/**
 * Barre de présence & journal Live optionnelle (`SI-Studio`, Passe 4).
 * Discrète quand le Mode Live est OFF, déployable à la demande lorsqu'il est ON :
 *  - pairs connectés, onglet actif & élément en cours d'édition,
 *  - verrous d'édition (acquire / release) avec détection de conflit,
 *  - journal chronologique temps réel + export snapshot Yjs base64,
 *  - sonde de santé du backend REST/SSE optionnel (`npm run server`).
 */
export const LivePresenceBar: React.FC<LivePresenceBarProps> = ({
  controller,
  selectedElementId,
  onNotify,
}) => {
  const { liveState } = controller;
  const [expanded, setExpanded] = useState(false);
  // URL relative par défaut (passe par le proxy Vite `/api` ou même origine en production — zéro localhost en dur)
  const [backendUrl, setBackendUrl] = useState('');
  const [backendStatus, setBackendStatus] = useState<string>('Local (BroadcastChannel multi-onglets)');
  const [probing, setProbing] = useState(false);

  if (!liveState.enabled) return null;

  const lockList = Object.values(liveState.locks);
  const currentLock = selectedElementId ? liveState.locks[selectedElementId] : undefined;
  const isLockedBySelf = currentLock?.ownerId === liveState.selfClientId;

  const handleToggleLock = () => {
    if (!selectedElementId) {
      onNotify?.('Sélectionnez un solide ou une liaison pour poser un verrou Live.');
      return;
    }
    if (isLockedBySelf) {
      liveCollabService.releaseLock(selectedElementId);
      onNotify?.(`Verrou libéré sur ${selectedElementId}.`);
    } else {
      const res = liveCollabService.acquireLock(selectedElementId, selectedElementId);
      if (res.ok) {
        onNotify?.(`Verrou acquis sur ${selectedElementId}.`);
      } else {
        onNotify?.(`Conflit de verrou : détenu par ${res.holder ?? 'un autre pair'}.`);
      }
    }
  };

  const handleExportBundle = () => {
    const json = buildLiveWorkspaceBundle(liveState);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `si-studio-live-${liveState.roomId}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.(`Snapshot Yjs & journal Live exportés (${liveState.roomId}).`);
  };

  const handleProbeBackend = async () => {
    setProbing(true);
    try {
      const t0 = Date.now();
      const res = await probeBackendHealth({ baseUrl: backendUrl });
      const ms = Math.max(1, Date.now() - t0);
      setBackendStatus(
        res.reachable
          ? `OK · ${ms} ms (${res.status ?? 'healthy'})`
          : 'Hors ligne (mode local actif)'
      );
    } finally {
      setProbing(false);
    }
  };

  return (
    <div className="border-b border-emerald-400/25 bg-[#061412]/92 text-[11px] text-emerald-100 backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 lg:px-5">
        <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/45 bg-emerald-500/20 px-2 py-0.5 font-bold text-emerald-200">
            <Radio className="h-3 w-3 animate-pulse" />
            LIVE · {liveState.roomId}
          </span>
          <span className="inline-flex items-center gap-1 text-slate-300">
            {liveState.supabaseConnected ? (
              <Wifi className="h-3 w-3 text-emerald-300" />
            ) : (
              <WifiOff className="h-3 w-3 text-cyan-300" />
            )}
            {liveState.supabaseConnected ? 'Supabase Realtime' : 'Yjs BroadcastChannel local'}
          </span>
          <span className="inline-flex items-center gap-1 text-emerald-200">
            <Users className="h-3 w-3" />
            {liveState.peers.length} actif(s)
          </span>
          <span className="hidden text-slate-400 sm:inline">
            · {lockList.length} verrou(x) · {liveState.syncCount} sync(s)
          </span>
        </div>

        <div className="flex items-center gap-1.5 font-mono text-[10px]">
          {selectedElementId && (
            <button
              type="button"
              onClick={handleToggleLock}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold cursor-pointer ${
                isLockedBySelf
                  ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                  : 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'
              }`}
            >
              {isLockedBySelf ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
              {isLockedBySelf ? `Libérer ${selectedElementId}` : `Verrouiller ${selectedElementId}`}
            </button>
          )}
          <button
            type="button"
            onClick={handleExportBundle}
            className="hidden items-center gap-1 rounded-md border border-slate-700 bg-slate-900/80 px-2 py-0.5 text-slate-200 hover:border-cyan-400/50 sm:inline-flex cursor-pointer"
          >
            <Download className="h-3 w-3" />
            Snapshot Yjs
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-emerald-400/30 bg-slate-950/70 px-2 py-0.5 text-emerald-200 hover:bg-slate-900 cursor-pointer"
          >
            {expanded ? 'Réduire' : 'Détails Live'}
            {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="grid gap-3 border-t border-emerald-500/20 bg-slate-950/85 px-4 py-3 lg:grid-cols-3">
          {/* Pairs connectés */}
          <div className="space-y-1.5">
            <div className="font-mono text-[10px] font-bold uppercase text-emerald-300">
              Présence en direct ({liveState.peers.length})
            </div>
            <div className="max-h-28 space-y-1 overflow-y-auto">
              {liveState.peers.map((p) => (
                <div
                  key={p.clientId}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1 font-mono text-[10px]"
                >
                  <span className="flex items-center gap-1.5 text-white">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: p.color }}
                    />
                    {p.name} {p.isSelf ? '(vous)' : ''}
                  </span>
                  <span className="text-slate-400">
                    {p.activeWorkshop}
                    {p.selectedElementId ? ` · ${p.selectedElementId}` : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Journal chronologique */}
          <div className="space-y-1.5">
            <div className="font-mono text-[10px] font-bold uppercase text-cyan-300">
              Journal chronologique ({liveState.logs.length})
            </div>
            <div className="max-h-28 space-y-1 overflow-y-auto font-mono text-[9.5px]">
              {liveState.logs.slice(0, 12).map((l) => (
                <div
                  key={l.id}
                  className="truncate rounded border border-slate-800/80 bg-slate-900/50 px-2 py-0.5 text-slate-300"
                >
                  <span className="text-slate-500">[{l.category}]</span>{' '}
                  <strong className="text-white">{l.actor}:</strong> {l.message}
                </div>
              ))}
            </div>
          </div>

          {/* Sonde Backend optionnelle */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-amber-300">
              <Server className="h-3 w-3" />
              Relais Backend REST/SSE (optionnel)
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={backendUrl}
                onChange={(e) => setBackendUrl(e.target.value)}
                className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[10px] text-white focus:border-amber-400 focus:outline-none"
              />
              <button
                type="button"
                disabled={probing}
                onClick={() => void handleProbeBackend()}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 font-mono text-[10px] font-bold text-amber-200 hover:bg-amber-500/25 cursor-pointer"
              >
                <RefreshCw className={`h-3 w-3 ${probing ? 'animate-spin' : ''}`} />
                Tester
              </button>
            </div>
            <div className="font-mono text-[10px] text-slate-400">
              Statut : <span className="text-slate-200">{backendStatus}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
