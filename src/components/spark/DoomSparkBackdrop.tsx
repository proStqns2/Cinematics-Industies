import React, { useEffect, useRef, useState } from 'react';
import { Flame, Pause, Play, Power, Sparkles, Castle } from 'lucide-react';
import { DoomInfernoCanvas, type DoomVisualStyle } from '../../spark/DoomInfernoCanvas';

export type DoomAtmosphereMode = 'epic' | 'balanced' | 'focus';
export type DoomBackdropPreset = 'cathedral' | 'sanctum' | 'inferno';

export const DOOM_BG_ENABLED_KEY = 'si_spark_doom_bg_enabled_v1';
export const DOOM_BG_STYLE_KEY = 'si_spark_doom_bg_style_v1';
export const DOOM_BG_INTENSITY_KEY = 'si_spark_doom_bg_intensity_v1';
export const DOOM_BG_QUALITY_KEY = 'si_spark_doom_bg_quality_v1';
export type DoomAnimQuality = 'low' | 'medium' | 'high';

export function readStoredDoomBgEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const v = window.localStorage.getItem(DOOM_BG_ENABLED_KEY);
    return v === null ? true : v === '1';
  } catch {
    return true;
  }
}

export function readStoredDoomBgStyle(): DoomBackdropPreset {
  if (typeof window === 'undefined') return 'sanctum';
  try {
    const v = window.localStorage.getItem(DOOM_BG_STYLE_KEY);
    if (v === 'sanctum' || v === 'inferno' || v === 'cathedral') return v;
    return 'sanctum';
  } catch {
    return 'sanctum';
  }
}

interface DoomSparkBackdropProps {
  children: React.ReactNode;
  defaultMode?: DoomAtmosphereMode;
  defaultStyle?: DoomBackdropPreset;
  workerLoad?: number; // 0..1 réactivité thermique aux workers/agents
  /** Contrôle optionnel depuis l'en-tête SI-SPARK (`Fond DOOM : ON / OFF`) */
  enabled?: boolean;
  onEnabledChange?: (next: boolean) => void;
  preset?: DoomBackdropPreset;
  onPresetChange?: (next: DoomBackdropPreset) => void;
  showFloatingDock?: boolean;
}

/**
 * Arrière-plan DOOM intégré et homogène, STRICTEMENT confiné à la page `SI-SPARK`
 * (`relative min-h-full overflow-hidden`, calque arrière `absolute inset-0 z-0 pointer-events-none`,
 * contenu interactif `relative z-10`).
 *
 * 3 ambiances harmonisées avec le HUD sombre de `SI-Studio` (#090b10 / #140907) :
 *  - `cathedral` : nouvelle fresque large sombre Doctor Doom (`/doom-spark-cathedral.jpg`) + torches dorées
 *  - `sanctum`   : trône Doctor Doom rapproché (`/doom-spark-bg.jpg`) + lueur émeraude/or
 *  - `inferno`   : grille perspective 3D basse, lueur thermique rouge-braise/ambre & braises lentes
 */
export const DoomSparkBackdrop: React.FC<DoomSparkBackdropProps> = ({
  children,
  defaultMode = 'epic',
  defaultStyle = 'sanctum',
  workerLoad = 0,
  enabled,
  onEnabledChange,
  preset,
  onPresetChange,
  showFloatingDock = true,
}) => {
  const [internalOn, setInternalOn] = useState<boolean>(() => readStoredDoomBgEnabled());
  const [internalPreset, setInternalPreset] = useState<DoomBackdropPreset>(() => {
    if (typeof window === 'undefined') return defaultStyle;
    return readStoredDoomBgStyle();
  });
  const [intensity, setIntensity] = useState<number>(() => {
    if (typeof window === 'undefined') {
      return defaultMode === 'epic' ? 88 : defaultMode === 'balanced' ? 76 : 45;
    }
    try {
      const saved = Number(window.localStorage.getItem(DOOM_BG_INTENSITY_KEY));
      if (Number.isFinite(saved) && saved >= 20 && saved <= 100) return saved;
    } catch {
      // ignore
    }
    return defaultMode === 'epic' ? 88 : defaultMode === 'balanced' ? 76 : 45;
  });
  const [animPlaying, setAnimPlaying] = useState(true);
  const [animQuality, setAnimQuality] = useState<DoomAnimQuality>(() => {
    if (typeof window === 'undefined') return 'medium';
    try {
      const q = window.localStorage.getItem(DOOM_BG_QUALITY_KEY);
      if (q === 'low' || q === 'medium' || q === 'high') return q;
    } catch {
      // ignore
    }
    return 'medium';
  });
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (ev: MediaQueryListEvent) => setReducedMotion(ev.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(DOOM_BG_QUALITY_KEY, animQuality);
    } catch {
      // ignore
    }
  }, [animQuality]);

  const doomBgOn = enabled !== undefined ? enabled : internalOn;
  const activePreset = preset !== undefined ? preset : internalPreset;

  const setDoomBgOn = (next: boolean) => {
    setInternalOn(next);
    onEnabledChange?.(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(DOOM_BG_ENABLED_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
    }
  };

  const setActivePreset = (next: DoomBackdropPreset) => {
    setInternalPreset(next);
    onPresetChange?.(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(DOOM_BG_STYLE_KEY, next);
      } catch {
        // ignore
      }
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(DOOM_BG_INTENSITY_KEY, String(intensity));
    } catch {
      // ignore
    }
  }, [intensity]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!doomBgOn || !animPlaying || reducedMotion || animQuality === 'low' || intensity < 15) return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    setParallax({ x: nx * -8, y: ny * -5 });
  };

  const norm = doomBgOn ? Math.max(0, Math.min(1, intensity / 100)) : 0;
  // Doctor Doom clairement visible (trône émeraude + rayons dorés + runes au sol)
  const imgOpacity = Number(
    (activePreset === 'inferno' ? 0.42 + norm * 0.42 : 0.48 + norm * 0.48).toFixed(2)
  );
  const veilAlphaTop = Number((0.52 - norm * 0.24).toFixed(2));
  const veilAlphaMid = Number((0.36 - norm * 0.22).toFixed(2));
  const canvasStyle: DoomVisualStyle = activePreset === 'inferno' ? 'inferno' : 'sanctum';
  const artworkUrl =
    activePreset === 'cathedral' ? '/doom-spark-cathedral.jpg' : '/doom-spark-bg.jpg';

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      className="relative min-h-full overflow-hidden bg-[#040a08]"
    >
      {/* Calque arrière STRICTEMENT confiné à SI-SPARK (`absolute inset-0 z-0 pointer-events-none`) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
      >
        <div className="sticky top-0 h-[calc(100vh-56px)] w-full overflow-hidden">
          {/* Dégradé socle homogène Latveria Obsidian / Émeraude / Or */}
          <div
            className="absolute inset-0"
            style={{
              background:
                activePreset === 'inferno'
                  ? 'radial-gradient(ellipse 80% 55% at 50% 85%, #1d0b08 0%, #110808 42%, #050908 100%)'
                  : 'radial-gradient(ellipse 85% 65% at 50% 35%, #0a1f18 0%, #050d0a 56%, #030706 100%)',
            }}
          />

          {doomBgOn && (
            <>
              {/* 1. Artwork Doctor Doom redressé plein cadre + parallaxe douce */}
              <div
                className="absolute -inset-4 transition-opacity duration-500"
                style={{
                  opacity: imgOpacity,
                  filter:
                    activePreset === 'inferno'
                      ? 'sepia(0.55) hue-rotate(-32deg) saturate(1.55) brightness(0.92) contrast(1.12)'
                      : activePreset === 'cathedral'
                        ? 'saturate(1.18) contrast(1.08) brightness(1.05)'
                        : 'saturate(1.16) contrast(1.07) brightness(1.0)',
                  transform: `translate3d(${parallax.x.toFixed(1)}px, ${parallax.y.toFixed(1)}px, 0) scale(1.04)`,
                }}
              >
                <img
                  src={artworkUrl}
                  alt=""
                  className="h-full w-full object-cover object-[50%_38%]"
                />
              </div>

              {/* 2. Particules émeraude & dorées 60 FPS */}
              <DoomInfernoCanvas
                enabled={doomBgOn && !reducedMotion && animQuality !== 'low'}
                playing={animPlaying && !reducedMotion}
                intensity={Math.round(
                  intensity * (animQuality === 'high' ? 0.85 : animQuality === 'medium' ? 0.55 : 0.25)
                )}
                style={canvasStyle}
                workerLoad={workerLoad}
              />

              {/* 3. Voile léger laissant Doctor Doom & les runes émeraude parfaitement visibles */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    activePreset === 'inferno'
                      ? `linear-gradient(180deg, rgba(8,10,9,${veilAlphaTop}) 0%, rgba(16,8,6,${veilAlphaMid}) 46%, rgba(4,9,7,0.72) 100%)`
                      : `linear-gradient(180deg, rgba(4,10,8,${veilAlphaTop}) 0%, rgba(4,12,9,${veilAlphaMid}) 45%, rgba(3,8,6,0.68) 100%)`,
                }}
              />

              {/* 4. Vignette radiale bords uniquement (centre trône totalement ouvert !) */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'radial-gradient(ellipse 68% 64% at 50% 42%, rgba(0,0,0,0) 42%, rgba(3,8,6,0.68) 100%)',
                }}
              />

              {/* 5. Halo thermique discret en bas réactif aux workers/agents */}
              <div
                className="absolute inset-x-0 bottom-0 h-44 transition-opacity duration-500"
                style={{
                  opacity: Math.min(0.65, (0.18 + workerLoad * 0.45) * norm),
                  background:
                    activePreset === 'inferno'
                      ? 'radial-gradient(ellipse 72% 100% at 50% 100%, rgba(234,88,12,0.42), rgba(245,158,11,0.12) 55%, transparent 80%)'
                      : 'radial-gradient(ellipse 72% 100% at 50% 100%, rgba(16,185,129,0.28), rgba(245,158,11,0.12) 55%, transparent 80%)',
                }}
              />

              {/* 6. Scanlines ultra-subtiles */}
              <div className="si-doom-scanlines absolute inset-0 opacity-20" />
            </>
          )}
        </div>
      </div>

      {/* Contenu interactif au-dessus (`relative z-10`) */}
      <div className="relative z-10">{children}</div>

      {/* Mini-dock flottant discret (réglage fin d'ambiance & intensité, confiné dans SI-SPARK) */}
      {showFloatingDock && (
        <div className="sticky bottom-3 z-30 mr-4 ml-auto flex w-fit flex-wrap items-center gap-1.5 rounded-2xl border border-amber-400/30 bg-[#070b13]/90 px-2.5 py-1.5 font-mono text-[10px] text-slate-200 shadow-[0_8px_32px_rgba(0,0,0,0.6)] backdrop-blur-xl">
          <button
            type="button"
            onClick={() => setDoomBgOn(!doomBgOn)}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-bold transition cursor-pointer ${
              doomBgOn
                ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/45'
                : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            <Power className="h-3 w-3" />
            Fond DOOM : {doomBgOn ? 'ON' : 'OFF'}
          </button>

          {doomBgOn && (
            <>
              <div className="flex items-center gap-0.5 rounded-lg border border-slate-800 bg-slate-950 p-0.5">
                <button
                  type="button"
                  onClick={() => setActivePreset('cathedral')}
                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 cursor-pointer ${
                    activePreset === 'cathedral'
                      ? 'bg-amber-400/25 text-amber-200 font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title="Fresque large cathédrale Doctor Doom"
                >
                  <Castle className="h-2.5 w-2.5" />
                  Cathédrale
                </button>
                <button
                  type="button"
                  onClick={() => setActivePreset('sanctum')}
                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 cursor-pointer ${
                    activePreset === 'sanctum'
                      ? 'bg-emerald-400/25 text-emerald-200 font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title="Trône Sanctum émeraude"
                >
                  <Sparkles className="h-2.5 w-2.5" />
                  Sanctum
                </button>
                <button
                  type="button"
                  onClick={() => setActivePreset('inferno')}
                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 cursor-pointer ${
                    activePreset === 'inferno'
                      ? 'bg-orange-500/30 text-orange-200 font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title="Grille 3D braise / ambre"
                >
                  <Flame className="h-2.5 w-2.5" />
                  Inferno
                </button>
              </div>

              <label className="hidden items-center gap-1.5 text-[9.5px] text-slate-400 sm:inline-flex">
                <span>{intensity}%</span>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={intensity}
                  onChange={(e) => setIntensity(Number(e.target.value))}
                  className="h-1 w-16 accent-amber-400 cursor-pointer"
                  aria-label="Intensité du fond DOOM"
                />
              </label>

              <select
                value={animQuality}
                onChange={(e) => setAnimQuality(e.target.value as DoomAnimQuality)}
                aria-label="Qualité d’animation du fond DOOM"
                title={
                  reducedMotion
                    ? 'OS prefers-reduced-motion actif (animations réduites)'
                    : 'Qualité d’animation du fond DOOM'
                }
                className="hidden rounded-md border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[9.5px] text-slate-300 sm:inline-block cursor-pointer"
              >
                <option value="low">Éco</option>
                <option value="medium">Normal</option>
                <option value="high">Ultra</option>
              </select>

              {reducedMotion && (
                <span className="hidden rounded-md border border-amber-400/35 bg-amber-500/10 px-1.5 py-0.5 text-[9px] text-amber-200 md:inline">
                  Reduced-motion
                </span>
              )}

              <button
                type="button"
                onClick={() => setAnimPlaying((v) => !v)}
                title={animPlaying ? 'Mettre en pause les particules' : 'Reprendre les particules'}
                className="rounded-lg border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:text-white cursor-pointer"
              >
                {animPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
