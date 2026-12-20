import React, { useEffect, useRef, useState, useCallback } from 'react';

/**
 * Cinematic entry intros for SI-STUDIO.
 *  - 2222 · Dr. Doom -> public/videos/dr-doom-arrival.mp4 (real arrival footage)
 *  - 1111 · Iron Man -> public/images/hero-ironman-command.jpg (command hero)
 * Surfaced on first load; replayable via the top-nav "Intros" control.
 */
type IntroId = '1111' | '2222';

const SEEN_KEY = 'si-studio:intro-seen';

const INTROS: Record<IntroId, { tag: string; title: string; subtitle: string }> = {
  '2222': { tag: '2222', title: 'DOCTEUR DOOM', subtitle: "Arrivée du Créateur — Sanctum SI-Spark" },
  '1111': { tag: '1111', title: 'IRON MAN', subtitle: "Commande du Développeur — Arc réacteur" },
};

export const CinematicsIntroOverlay: React.FC = () => {
  const [active, setActive] = useState<IntroId>('2222');
  const [visible, setVisible] = useState<boolean>(() => {
    try { return sessionStorage.getItem(SEEN_KEY) !== '1'; } catch { return true; }
  });
  const [fading, setFading] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  const dismiss = useCallback(() => {
    setFading(true);
    window.setTimeout(() => {
      try { sessionStorage.setItem(SEEN_KEY, '1'); } catch { /* ignore */ }
      setVisible(false);
    }, 650);
  }, []);

  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') dismiss(); };
    window.addEventListener('keydown', onKey);
    const safety = window.setTimeout(dismiss, 30000);
    return () => { window.removeEventListener('keydown', onKey); window.clearTimeout(safety); };
  }, [visible, dismiss]);

  useEffect(() => {
    if (!visible) return;
    const v = videoRef.current;
    if (v && active === '2222') {
      v.currentTime = 0;
      void v.play().catch(() => undefined);
      const onEnd = () => dismiss();
      v.addEventListener('ended', onEnd);
      return () => v.removeEventListener('ended', onEnd);
    }
  }, [active, visible, dismiss]);

  if (!visible) return null;
  const current = INTROS[active];

  return (
    <div
      role="dialog"
      aria-label="Cinématiques d'entrée SI-STUDIO"
      className={`fixed inset-0 z-[9999] flex flex-col overflow-hidden bg-[#03070a] text-slate-100 transition-all duration-[650ms] ${
        fading ? 'pointer-events-none scale-[1.03] opacity-0' : 'opacity-100'
      }`}
    >
      <div className="absolute left-1/2 top-6 z-20 flex -translate-x-1/2 gap-3">
        {(['1111', '2222'] as IntroId[]).map((id) => (
          <button
            key={id}
            onClick={() => setActive(id)}
            className={`rounded-full border px-4 py-1.5 text-xs font-semibold tracking-[0.2em] transition ${
              active === id
                ? 'border-[#00F5D4] bg-[#00F5D4]/15 text-[#00F5D4] shadow-[0_0_18px_rgba(0,245,212,0.35)]'
                : 'border-white/15 text-slate-400 hover:border-white/40 hover:text-slate-200'
            }`}
          >
            {INTROS[id].tag} · {id === '2222' ? 'DR. DOOM' : 'IRON MAN'}
          </button>
        ))}
      </div>

      <div className="relative flex flex-1 items-center justify-center">
        {active === '2222' ? (
          <video ref={videoRef} src="/videos/dr-doom-arrival.mp4" className="h-full w-full object-cover" muted playsInline autoPlay />
        ) : (
          <img src="/images/hero-ironman-command.jpg" alt="" aria-hidden="true" className="h-full w-full object-cover" />
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/70" />
        <div className="absolute bottom-24 left-1/2 w-full max-w-3xl -translate-x-1/2 px-6 text-center">
          <div className="text-xs font-semibold tracking-[0.5em] text-[#00F5D4]">SI-STUDIO · {current.tag}</div>
          <h1 className="mt-3 text-4xl font-black tracking-tight drop-shadow-[0_2px_24px_rgba(0,0,0,0.8)] sm:text-6xl">{current.title}</h1>
          <p className="mt-3 text-sm text-slate-300/90">{current.subtitle}</p>
        </div>
      </div>

      <div className="absolute bottom-8 left-1/2 z-20 flex -translate-x-1/2 items-center gap-4">
        <button onClick={dismiss} className="rounded-full bg-[#00F5D4] px-8 py-3 text-sm font-bold tracking-wide text-[#03110d] shadow-[0_0_28px_rgba(0,245,212,0.45)] transition hover:brightness-110">
          ENTRER DANS LE SANCTUM
        </button>
        <button onClick={dismiss} className="rounded-full border border-white/20 px-5 py-3 text-xs font-semibold tracking-wide text-slate-300 transition hover:border-white/50 hover:text-white">
          PASSER (Échap)
        </button>
      </div>
    </div>
  );
};

export default CinematicsIntroOverlay;
