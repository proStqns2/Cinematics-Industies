import React, { useEffect, useRef, useState } from 'react';
import { Flame, Pause, Play, Power, Sparkles, Castle } from 'lucide-react';
import { DoomInfernoCanvas, type DoomVisualStyle } from '../../spark/DoomInfernoCanvas';

export type DoomAtmosphereMode = 'epic' | 'balanced' | 'focus';
export type DoomBackdropPreset = 'cathedral' | 'sanctum' | 'inferno';

export const DOOM_BG_ENABLED_KEY = 'si_spark_doom_bg_enabled_v1';
export const DOOM_BG_STYLE_KEY = 'si_spark_doom_bg_style_v1';
export const DOOM_BG_INTENSITY_KEY = 'si_spark_doom_bg_intensity_v3';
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
  if (typeof window === 'undefined') return 88;
  try {
    const saved = Number(window.localStorage.getItem(DOOM_BG_INTENSITY_KEY));
    if (Number.isFinite(saved) && saved >= 0 && saved <= 100) return saved;
  } catch {
    // ignore
  }
  return 88;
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
  // Full-bleed clear & vivid cathedral radiance matching the SI-Spark reference design
  const imgOpacity = Number(Math.min(0.98, norm * 1.0).toFixed(2));
  const canvasStyle: DoomVisualStyle = activePreset === 'inferno' ? 'inferno' : 'sanctum';
  const artworkUrl =
    activePreset === 'cathedral' ? '/doom-spark-cathedral.jpg' : '/doom-spark-bg.jpg';

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      className="doom-shell relative min-h-full overflow-x-clip bg-[#07110e] text-[#E6EDF3]"
    >
      {/* Full-bleed seamless fixed backdrop scoped while SI-Spark is mounted */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 top-14 z-0 overflow-hidden select-none"
      >
        <div className="relative h-full w-full overflow-hidden">
          {/* Base architectural emerald-obsidian radial gradient */}
          <div
            className="absolute inset-0"
            style={{
              background:
                activePreset === 'inferno'
                  ? 'radial-gradient(ellipse 85% 65% at 50% 45%, #23160c 0%, #100c0a 56%, #07080a 100%)'
                  : 'radial-gradient(ellipse 85% 65% at 50% 35%, #113227 0%, #091713 55%, #050b09 100%)',
            }}
          />

          {doomBgOn && norm > 0.01 && (
            <>
              {/* 1. Full-bleed crystal-clear stained-glass artwork (no grayscale crushing!) */}
              <div
                className="absolute -inset-3 transition-[opacity,transform] duration-300 ease-out"
                style={{
                  opacity: imgOpacity,
                  filter:
                    activePreset === 'inferno'
                      ? 'saturate(1.08) sepia(0.24) hue-rotate(-14deg) brightness(0.94) contrast(1.06)'
                      : activePreset === 'cathedral'
                        ? 'saturate(1.06) brightness(0.92) contrast(1.06)'
                        : 'saturate(1.08) brightness(0.95) contrast(1.05)',
                  transform: `translate3d(${parallax.x.toFixed(1)}px, ${parallax.y.toFixed(1)}px, 0) scale(1.025)`,
                }}
              >
                <img
                  src={artworkUrl}
                  alt=""
                  className="h-full w-full object-cover object-center"
                />
              </div>

              {/* 2. Subtle atmospheric emerald-gold dust motes floating in the light shafts */}
              <DoomInfernoCanvas
                enabled={doomBgOn && !reducedMotion && animQuality !== 'low'}
                playing={animPlaying && !reducedMotion}
                intensity={Math.round(
                  Math.max(14, intensity) *
                    (animQuality === 'high' ? 0.42 : animQuality === 'medium' ? 0.26 : 0.12)
                )}
                style={canvasStyle}
                workerLoad={workerLoad}
              />

              {/* 3. Light balanced atmospheric scrim — preserves bright vivid glass while keeping cards legible */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    activePreset === 'inferno'
                      ? 'linear-gradient(180deg, rgba(10,8,6,0.34) 0%, rgba(12,10,8,0.14) 38%, rgba(8,8,10,0.54) 100%)'
                      : 'linear-gradient(180deg, rgba(5,12,10,0.36) 0%, rgba(6,16,13,0.12) 40%, rgba(5,10,9,0.52) 100%)',
                }}
              />

              {/* 4. Soft edge vignette for seamless framing on ultra-wide monitors */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'radial-gradient(ellipse 82% 72% at 50% 42%, transparent 32%, rgba(4,9,8,0.46) 100%)',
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
