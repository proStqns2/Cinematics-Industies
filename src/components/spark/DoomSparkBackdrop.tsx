import React, { useEffect, useRef, useState } from 'react';
import { Flame, Pause, Play, Power, Sparkles, Castle } from 'lucide-react';
import { DoomInfernoCanvas, type DoomVisualStyle } from '../../spark/DoomInfernoCanvas';

export type DoomAtmosphereMode = 'epic' | 'balanced' | 'focus';
export type DoomBackdropPreset = 'cathedral' | 'sanctum' | 'inferno';

export const DOOM_BG_ENABLED_KEY = 'si_spark_doom_bg_enabled_v1';
export const DOOM_BG_STYLE_KEY = 'si_spark_doom_bg_style_v1';
export const DOOM_BG_INTENSITY_KEY = 'si_spark_doom_bg_intensity_v2';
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

export function readStoredDoomBgIntensity(): number {
  if (typeof window === 'undefined') return 32;
  try {
    const saved = Number(window.localStorage.getItem(DOOM_BG_INTENSITY_KEY));
    if (Number.isFinite(saved) && saved >= 0 && saved <= 100) return saved;
  } catch {
    // ignore
  }
  return 32;
}

interface DoomSparkBackdropProps {
  children: React.ReactNode;
  defaultMode?: DoomAtmosphereMode;
  defaultStyle?: DoomBackdropPreset;
  workerLoad?: number; // 0..1 réactivité thermique aux workers/agents
  enabled?: boolean;
  onEnabledChange?: (next: boolean) => void;
  preset?: DoomBackdropPreset;
  onPresetChange?: (next: DoomBackdropPreset) => void;
  intensityOverride?: number;
  onIntensityChange?: (next: number) => void;
  showFloatingDock?: boolean;
}

/**
 * Arrière-plan DOOM homogène et maîtrisé, STRICTEMENT confiné à `Doom Spark`.
 * Color-grading obsidienne (#080A0D) · charbon (#101419) · émeraude (#063C2C/#087A50) · bronze (#715A36)
 * afin d'offrir une lisibilité technique irréprochable sur chaque panneau métallique.
 */
export const DoomSparkBackdrop: React.FC<DoomSparkBackdropProps> = ({
  children,
  defaultMode = 'balanced',
  defaultStyle = 'sanctum',
  workerLoad = 0,
  enabled,
  onEnabledChange,
  preset,
  onPresetChange,
  intensityOverride,
  onIntensityChange,
  showFloatingDock = false,
}) => {
  const [internalOn, setInternalOn] = useState<boolean>(() => readStoredDoomBgEnabled());
  const [internalPreset, setInternalPreset] = useState<DoomBackdropPreset>(() => {
    if (typeof window === 'undefined') return defaultStyle;
    return readStoredDoomBgStyle();
  });
  const [internalIntensity, setInternalIntensity] = useState<number>(() => {
    if (typeof window === 'undefined') {
      return defaultMode === 'epic' ? 46 : defaultMode === 'balanced' ? 32 : 16;
    }
    return readStoredDoomBgIntensity();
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
  const intensity = intensityOverride !== undefined ? intensityOverride : internalIntensity;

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

  const setIntensity = (next: number) => {
    const clamped = Math.max(0, Math.min(100, next));
    setInternalIntensity(clamped);
    onIntensityChange?.(clamped);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(DOOM_BG_INTENSITY_KEY, String(clamped));
      } catch {
        // ignore
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!doomBgOn || !animPlaying || reducedMotion || animQuality === 'low' || intensity < 12) {
      return;
    }
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    setParallax({ x: nx * -5, y: ny * -3 });
  };

  const norm = doomBgOn ? Math.max(0, Math.min(1, intensity / 100)) : 0;
  // Restrained, color-graded ambient depth (~0.24 at 32% default, max ~0.52 at 100%)
  const imgOpacity = Number((norm * 0.52).toFixed(2));
  const canvasStyle: DoomVisualStyle = activePreset === 'inferno' ? 'inferno' : 'sanctum';
  const artworkUrl =
    activePreset === 'cathedral' ? '/doom-spark-cathedral.jpg' : '/doom-spark-bg.jpg';

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      className="doom-shell relative min-h-full overflow-hidden bg-[#080A0D] text-[#E6EDF3]"
    >
      {/* Background layer strictly scoped inside Doom Spark */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
      >
        <div className="sticky top-0 h-[calc(100vh-56px)] w-full overflow-hidden">
          {/* Base architectural obsidian-graphite radial gradient */}
          <div
            className="absolute inset-0"
            style={{
              background:
                activePreset === 'inferno'
                  ? 'radial-gradient(ellipse 75% 55% at 50% 85%, #16100c 0%, #0d1014 48%, #080A0D 100%)'
                  : 'radial-gradient(ellipse 80% 60% at 50% 22%, #0d1916 0%, #0a0e12 52%, #080A0D 100%)',
            }}
          />

          {/* Subtle technical architectural grid */}
          <div
            className="absolute inset-0 opacity-[0.18]"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(104,115,126,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(104,115,126,0.14) 1px, transparent 1px)',
              backgroundSize: '48px 48px',
            }}
          />

          {doomBgOn && norm > 0.01 && (
            <>
              {/* 1. Desaturated, color-graded ambient artwork (harmonized into obsidian-emerald-bronze) */}
              <div
                className="absolute -inset-4 transition-opacity duration-500"
                style={{
                  opacity: imgOpacity,
                  filter:
                    activePreset === 'inferno'
                      ? 'grayscale(0.35) sepia(0.42) hue-rotate(-24deg) saturate(0.85) brightness(0.58) contrast(1.18)'
                      : activePreset === 'cathedral'
                        ? 'grayscale(0.45) saturate(0.62) brightness(0.56) contrast(1.18)'
                        : 'grayscale(0.42) saturate(0.58) hue-rotate(-6deg) brightness(0.56) contrast(1.16)',
                  transform: `translate3d(${parallax.x.toFixed(1)}px, ${parallax.y.toFixed(1)}px, 0) scale(1.03)`,
                }}
              >
                <img
                  src={artworkUrl}
                  alt=""
                  className="h-full w-full object-cover object-[50%_28%]"
                />
              </div>

              {/* 2. Restrained emerald-bronze atmospheric dust particles */}
              <DoomInfernoCanvas
                enabled={doomBgOn && !reducedMotion && animQuality !== 'low'}
                playing={animPlaying && !reducedMotion}
                intensity={Math.round(
                  Math.max(12, intensity) *
                    (animQuality === 'high' ? 0.52 : animQuality === 'medium' ? 0.34 : 0.16)
                )}
                style={canvasStyle}
                workerLoad={workerLoad}
              />

              {/* 3. Deep obsidian homogeneity color-wash so panels never clash */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    activePreset === 'inferno'
                      ? 'linear-gradient(180deg, rgba(8,10,13,0.78) 0%, rgba(16,18,22,0.68) 46%, rgba(8,10,13,0.92) 100%)'
                      : 'linear-gradient(180deg, rgba(8,10,13,0.74) 0%, rgba(10,18,16,0.64) 44%, rgba(8,10,13,0.92) 100%)',
                }}
              />

              {/* 4. Strong architectural vignette framing the workspace */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'radial-gradient(ellipse 68% 58% at 50% 36%, rgba(6,60,44,0.06) 0%, rgba(8,10,13,0.86) 100%)',
                }}
              />

              {/* 5. Controlled antique-gold / emerald horizon accent responding to worker load */}
              <div
                className="absolute inset-x-0 bottom-0 h-36 transition-opacity duration-500"
                style={{
                  opacity: Math.min(0.45, (0.12 + workerLoad * 0.35) * norm),
                  background:
                    'radial-gradient(ellipse 65% 100% at 50% 100%, rgba(8,122,80,0.34), rgba(168,138,80,0.08) 56%, transparent 82%)',
                }}
              />
            </>
          )}
        </div>
      </div>

      {/* Interactive content layer */}
      <div className="relative z-10">{children}</div>

      {/* Optional compact dock (disabled by default when hosted inside the 5-zone Doom Spark inspector) */}
      {showFloatingDock && (
        <div className="sticky bottom-3 z-30 mr-4 ml-auto flex w-fit flex-wrap items-center gap-1.5 rounded-lg border border-[#303943] bg-[#080A0D]/95 px-2.5 py-1.5 font-mono text-[10px] text-[#AEB7C0] shadow-[0_8px_32px_rgba(0,0,0,0.75)] backdrop-blur-xl">
          <button
            type="button"
            onClick={() => setDoomBgOn(!doomBgOn)}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 font-semibold transition cursor-pointer ${
              doomBgOn
                ? 'bg-[#063C2C]/70 text-[#20B879] ring-1 ring-[#087A50]'
                : 'bg-[#191F25] text-[#68737E] hover:text-white'
            }`}
          >
            <Power className="h-3 w-3" />
            Ambiance : {doomBgOn ? 'ON' : 'OFF'}
          </button>

          {doomBgOn && (
            <>
              <div className="flex items-center gap-0.5 rounded border border-[#303943] bg-[#101419] p-0.5">
                <button
                  type="button"
                  onClick={() => setActivePreset('sanctum')}
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 cursor-pointer ${
                    activePreset === 'sanctum'
                      ? 'bg-[#087A50]/35 text-[#20B879] font-semibold'
                      : 'text-[#68737E] hover:text-white'
                  }`}
                >
                  <Sparkles className="h-2.5 w-2.5" />
                  Sanctum
                </button>
                <button
                  type="button"
                  onClick={() => setActivePreset('cathedral')}
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 cursor-pointer ${
                    activePreset === 'cathedral'
                      ? 'bg-[#A88A50]/25 text-[#C9AD72] font-semibold'
                      : 'text-[#68737E] hover:text-white'
                  }`}
                >
                  <Castle className="h-2.5 w-2.5" />
                  Cathédrale
                </button>
                <button
                  type="button"
                  onClick={() => setActivePreset('inferno')}
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 cursor-pointer ${
                    activePreset === 'inferno'
                      ? 'bg-[#715A36]/35 text-[#C9AD72] font-semibold'
                      : 'text-[#68737E] hover:text-white'
                  }`}
                >
                  <Flame className="h-2.5 w-2.5" />
                  Forge
                </button>
              </div>
              <label className="hidden items-center gap-1.5 text-[9.5px] text-[#68737E] sm:inline-flex">
                <span>{intensity}%</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={intensity}
                  onChange={(e) => setIntensity(Number(e.target.value))}
                  className="h-1 w-16 accent-[#20B879] cursor-pointer"
                  aria-label="Intensité du fond DOOM"
                />
              </label>
              <select
                value={animQuality}
                onChange={(e) => setAnimQuality(e.target.value as DoomAnimQuality)}
                className="hidden rounded border border-[#303943] bg-[#101419] px-1.5 py-0.5 text-[9.5px] text-[#AEB7C0] sm:inline-block cursor-pointer"
              >
                <option value="low">Éco</option>
                <option value="medium">Normal</option>
                <option value="high">Ultra</option>
              </select>
              <button
                type="button"
                onClick={() => setAnimPlaying((v) => !v)}
                className="rounded border border-[#303943] bg-[#101419] p-1 text-[#AEB7C0] hover:text-white cursor-pointer"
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
