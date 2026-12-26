import React, { useEffect, useRef, useState } from 'react';
import { Flame, Pause, Play, Power, Sparkles, Castle } from 'lucide-react';
import { AnimatedBackground, isCathedralBackgroundFeatureEnabled, type SparkBackgroundTheme } from './AnimatedBackground';

export type DoomAtmosphereMode = 'epic' | 'balanced' | 'focus';
export type DoomBackdropPreset = SparkBackgroundTheme;

export const DOOM_BG_ENABLED_KEY = 'si_spark_doom_bg_enabled_v1';
export const DOOM_BG_STYLE_KEY = 'si_spark_doom_bg_style_v4';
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

export function readStoredDoomBgStyle(fallback: DoomBackdropPreset = 'grid'): DoomBackdropPreset {
  if (typeof window === 'undefined') return fallback;
  try {
    const v = window.localStorage.getItem(DOOM_BG_STYLE_KEY);
    if (v === 'cathedral' && !isCathedralBackgroundFeatureEnabled()) return fallback;
    if (v === 'sanctum' || v === 'inferno' || v === 'cathedral' || v === 'grid') return v;
    return fallback;
  } catch {
    return fallback;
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

/** OFF freezes the selected theme as a still image instead of blanking the background. */
export function isBackgroundMotionAllowed(enabled: boolean, reducedMotion: boolean): boolean {
  return enabled && !reducedMotion;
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
  workbenchOpen?: boolean;
}

/**
 * Arrière-plan DOOM homogène et maîtrisé, STRICTEMENT confiné à `Doom Spark`.
 * Fond SI-Spark limité à cette expérience; la couche atmosphérique est décorative et optionnelle.
 */
export const DoomSparkBackdrop: React.FC<DoomSparkBackdropProps> = ({
  children,
  defaultMode = 'balanced',
  defaultStyle = 'grid',
  workerLoad = 0,
  enabled,
  onEnabledChange,
  preset,
  onPresetChange,
  intensityOverride,
  onIntensityChange,
  showFloatingDock = false,
  workbenchOpen = false,
}) => {
  const [internalOn, setInternalOn] = useState<boolean>(() => readStoredDoomBgEnabled());
  const [internalPreset, setInternalPreset] = useState<DoomBackdropPreset>(() => {
    if (typeof window === 'undefined') return defaultStyle;
    return readStoredDoomBgStyle(defaultStyle);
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
    if (next) setAnimPlaying(true);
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
    if (next === 'cathedral' && !isCathedralBackgroundFeatureEnabled()) return;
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
    if (!doomBgOn || !animPlaying || reducedMotion || animQuality === 'low' || intensity < 12 || window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 700) {
      return;
    }
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    setParallax({ x: nx * -9, y: ny * -9 });
  };

  const backgroundTheme: SparkBackgroundTheme =
    activePreset === 'cathedral' && !isCathedralBackgroundFeatureEnabled() ? 'grid' : activePreset;

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      className="doom-shell si-spark-bg-shell relative min-h-[100vh] w-full overflow-x-clip"
    >
      <AnimatedBackground
        theme={backgroundTheme}
        motionEnabled={doomBgOn && animPlaying}
        reducedMotion={reducedMotion}
        quality={animQuality}
        intensity={intensity}
        workerLoad={workerLoad}
        workbenchOpen={workbenchOpen}
        parallax={parallax}
        onAutoPause={() => setAnimPlaying(false)}
      />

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
