import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCircle2,
  Info,
  Trash2,
  X,
} from 'lucide-react';
import type { TelemetryLog } from '../../types/mecha';

interface NotificationCenterProps {
  logs: TelemetryLog[];
  openAmbiguitiesCount: number;
  onOpenConsole?: () => void;
  onOpenAudit?: () => void;
  onClearUnread?: () => void;
}

/**
 * Centre de notifications sobre du header `SI-STUDIO` (V5 §3.4).
 * Alimenté directement par les logs de télémétrie réels et les alertes d'audit.
 */
export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  logs,
  openAmbiguitiesCount,
  onOpenConsole,
  onOpenAudit,
}) => {
  const [open, setOpen] = useState(false);
  const [seenCount, setSeenCount] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const unread = Math.max(0, logs.length - seenCount) + openAmbiguitiesCount;
  const recent = logs.slice(-14).reverse();

  const toggle = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) setSeenCount(logs.length);
      return next;
    });
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={toggle}
        aria-label={unread > 0
          ? `Notifications ${unread > 99 ? '99+' : unread} — Centre de notifications SI-Studio`
          : 'Centre de notifications SI-Studio'}
        title={`Notifications & alertes (${unread})`}
        className="si-header-action relative inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-700/90 bg-slate-900/80 text-slate-300 transition hover:border-[#36C5DF]/50 hover:text-white cursor-pointer"
      >
        <Bell className="h-3.5 w-3.5" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F08A32] px-1 font-mono text-[8.5px] font-black text-[#101318]">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-[#a3afbf]/25 bg-[#181D25] shadow-2xl sm:w-96">
          <div className="flex items-center justify-between border-b border-[#a3afbf]/16 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <Bell className="h-3.5 w-3.5 text-[#36C5DF]" />
              <span className="font-display text-xs font-bold text-[#F0F3F7]">
                Notifications ({logs.length})
              </span>
            </div>
            <div className="flex items-center gap-1">
              {onOpenConsole && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenConsole();
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-[#a3afbf]/20 bg-[#202733] px-1.5 py-0.5 font-mono text-[9.5px] text-[#36C5DF] hover:bg-[#293341] cursor-pointer"
                >
                  <Activity className="h-2.5 w-2.5" />
                  Console
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md p-1 text-[#A3AFBF] hover:text-white cursor-pointer"
                aria-label="Fermer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {openAmbiguitiesCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenAudit?.();
              }}
              className="flex w-full items-center justify-between border-b border-[#F2C15C]/25 bg-[#F2C15C]/10 px-3.5 py-2 text-left text-[11px] text-[#f9dfa0] hover:bg-[#F2C15C]/15 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#F2C15C]" />
                {openAmbiguitiesCount} point(s) d’audit / ambiguïté(s) à vérifier
              </span>
              <span className="font-mono text-[9.5px] underline">Ouvrir</span>
            </button>
          )}

          <div className="max-h-72 overflow-y-auto divide-y divide-[#a3afbf]/10">
            {recent.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[#707d90]">
                Aucune notification récente. Les calculs, audits et appels IA apparaîtront ici.
              </div>
            ) : (
              recent.map((log) => (
                <div key={log.id} className="flex items-start gap-2.5 px-3.5 py-2 text-[11px]">
                  {log.level === 'error' ? (
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#EF6464]" />
                  ) : log.level === 'warn' ? (
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F2C15C]" />
                  ) : log.level === 'success' ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#42C98B]" />
                  ) : (
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#36C5DF]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 font-mono text-[9.5px] text-[#707d90]">
                      <span className="font-semibold uppercase text-[#A3AFBF]">{log.agent}</span>
                      <span>{log.timestamp}</span>
                    </div>
                    <p className="mt-0.5 leading-snug text-[#F0F3F7]">{log.message}</p>
                  </div>
                </div>
              ))
            )}
          </div>

          {logs.length > 0 && (
            <div className="flex items-center justify-between border-t border-[#a3afbf]/14 bg-[#101318] px-3.5 py-1.5 font-mono text-[9.5px] text-[#707d90]">
              <span>Affichage des {recent.length} plus récents</span>
              <button
                type="button"
                onClick={() => setSeenCount(logs.length)}
                className="inline-flex items-center gap-1 text-[#A3AFBF] hover:text-white cursor-pointer"
              >
                <Trash2 className="h-2.5 w-2.5" />
                Tout marquer lu
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
