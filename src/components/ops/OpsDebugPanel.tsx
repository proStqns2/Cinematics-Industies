import React, { useEffect, useState } from 'react';
import { opsKernel, type OpsEvent } from '../../services/opsKernel';

export const OpsDebugPanel: React.FC = () => {
  const [events, setEvents] = useState<OpsEvent[]>([]);
  const [visible, setVisible] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('ops') === '1');
  useEffect(() => opsKernel.subscribe((event) => setEvents((current) => [event, ...current].slice(0, 40))), []);
  useEffect(() => {
    const onPopState = () => setVisible(new URLSearchParams(window.location.search).get('ops') === '1');
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  if (!visible) return null;
  return <aside aria-label="Observabilité OpsKernel" className="fixed bottom-4 right-4 z-chrome max-h-[45vh] w-[min(28rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-emerald-300/25 bg-[#06100f]/95 text-white shadow-2xl backdrop-blur-xl">
    <header className="flex items-center justify-between border-b border-white/10 px-3 py-2"><div><strong className="text-xs">OpsKernel</strong><span className="ml-2 text-[9px] text-emerald-200/60">?ops=1 · événements locaux</span></div><button type="button" onClick={() => { const url = new URL(window.location.href); url.searchParams.delete('ops'); window.history.replaceState({}, '', url); setVisible(false); }} className="rounded-md border border-white/15 px-2 py-1 text-[10px] text-white/70" aria-label="Fermer le panneau OpsKernel">Fermer</button></header>
    <ol className="max-h-[38vh] space-y-1 overflow-y-auto p-2" aria-live="polite">{events.length ? events.map((event, index) => <li key={`${event.at}-${index}`} className="flex gap-2 rounded-lg bg-white/[.04] px-2 py-1.5 font-mono text-[9px]"><time className="shrink-0 text-white/35">{new Date(event.at).toLocaleTimeString('fr-FR')}</time><span className="min-w-0 flex-1 truncate text-emerald-100/80">{event.operation}</span><span className="shrink-0 text-white/55">{event.phase}{typeof event.progress === 'number' ? ` ${event.progress}%` : ''}</span></li>) : <li className="p-3 text-xs text-white/50">Aucune opération observée dans cette session.</li>}</ol>
  </aside>;
};
