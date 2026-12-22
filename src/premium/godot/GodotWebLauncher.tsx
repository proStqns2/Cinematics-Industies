import React, { useEffect, useRef, useState } from 'react';
import { Box, ExternalLink, X } from 'lucide-react';

const GODOT_ENTRY = '/godot/v1/index.html';
type State = 'idle' | 'checking' | 'missing' | 'loading' | 'ready' | 'error';

/** Optional user-supplied Godot Web export. No Godot runtime or binary is bundled by this repository. */
export const GodotWebLauncher: React.FC = () => {
  const [state, setState] = useState<State>('idle');
  const [open, setOpen] = useState(false);
  const frameRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!open) return;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frameRef.current?.contentWindow || event.origin !== 'null') return;
      if (event.data?.type === 'SI_GODOT_READY' && event.data?.protocolVersion === 1) {
        setState('ready');
        frameRef.current?.contentWindow?.postMessage({ type: 'SI_STUDIO_INIT', protocolVersion: 1 }, '*');
      }
      if (event.data?.type === 'SI_GODOT_ERROR') setState('error');
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [open]);

  const launch = async () => {
    setState('checking');
    try {
      const response = await fetch(GODOT_ENTRY, { cache: 'no-store' });
      const html = response.ok ? await response.text() : '';
      if (!response.ok || !html.includes('<title>SI-STUDIO Godot Web Export</title>')) { setState('missing'); return; }
      setState('loading');
      setOpen(true);
    } catch {
      setState('missing');
    }
  };

  return <>
    <button type="button" onClick={() => void launch()} disabled={state === 'checking'} className="inline-flex items-center gap-1 rounded border border-violet-300/20 px-2 py-1.5 font-mono text-[9px] text-violet-100 hover:border-violet-200/50 disabled:opacity-50" aria-label="Ouvrir la scène Godot exportée">
      <Box className="h-3 w-3" /> {state === 'checking' ? 'Vérification…' : 'Scène Godot (optionnelle)'}
    </button>
    {state === 'missing' && <span className="sr-only" role="status">Export absent. Placez le build Web Godot dans public/godot/v1/.</span>}
    {open && <div className="fixed inset-0 z-overlay flex flex-col bg-[#020407] text-white" role="dialog" aria-modal="true" aria-label="Scène Godot Web">
      <header className="flex items-center justify-between border-b border-white/10 bg-[#080d15] px-4 py-2"><div><h2 className="text-sm font-semibold">Godot Web · module utilisateur</h2><p className="text-[9px] text-slate-500">Chargé uniquement après votre clic · origine opaque isolée</p></div><button type="button" onClick={() => { setOpen(false); setState('idle'); }} className="inline-flex min-h-10 items-center gap-2 rounded border border-white/15 px-3 text-xs hover:border-white/40" aria-label="Fermer la scène Godot"><X className="h-4 w-4" /> Fermer</button></header>
      {state === 'loading' && <p className="absolute left-1/2 top-16 z-10 -translate-x-1/2 rounded bg-black/80 px-4 py-2 text-xs" role="status">Chargement de l’export Godot fourni…</p>}
      {state === 'error' && <p className="absolute left-1/2 top-16 z-10 -translate-x-1/2 rounded bg-rose-950/90 px-4 py-2 text-xs" role="alert">Le runtime Godot signale une erreur de chargement.</p>}
      <iframe ref={frameRef} src={GODOT_ENTRY} title="Scène Godot SI-STUDIO" sandbox="allow-scripts" allow="fullscreen; gamepad" onLoad={() => { if (state === 'loading') window.setTimeout(() => setState((current) => current === 'loading' ? 'error' : current), 15_000); }} className="min-h-0 flex-1 border-0 bg-[#05080d]" />
      <footer className="flex items-center justify-between border-t border-white/10 px-4 py-2 text-[9px] text-slate-500"><span>Protocole postMessage `SI_STUDIO_INIT` v1 · aucune donnée sensible transmise</span><a href={GODOT_ENTRY} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-white"><ExternalLink className="h-3 w-3" /> Ouvrir séparément</a></footer>
    </div>}
    {state === 'missing' && <div className="fixed bottom-4 right-4 z-toast max-w-sm rounded-xl border border-violet-300/20 bg-[#080d15] p-3 text-[10px] text-slate-300 shadow-xl" role="status"><p>Export Godot absent. Déposez les fichiers dans <code>public/godot/v1/</code>, puis relancez.</p><button type="button" onClick={() => setState('idle')} className="mt-2 text-violet-200 underline">Compris</button></div>}
  </>;
};
