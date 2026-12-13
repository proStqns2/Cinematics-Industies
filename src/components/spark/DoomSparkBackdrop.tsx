import React, { useEffect, useRef, useState } from 'react';
import { Flame, Pause, Play, Power, Sparkles, Castle } from 'lucide-react';
import { DoomInfernoCanvas, type DoomVisualStyle } from '../../spark/DoomInfernoCanvas';

export type DoomAtmosphereMode = 'epic' | 'balanced' | 'focus';
export type DoomBackdropPreset = 'cathedral' | 'sanctum' | 'inferno';

export const DOOM_BG_ENABLED_KEY = 'si_spark_doom_bg_enabled_v1';
// v3 deliberately applies the newly supplied Doom artwork on first visit after rollout.
// Prior user selections remain under v2; the new key makes the requested art the default.
export const DOOM_BG_STYLE_KEY = 'si_spark_doom_bg_style_v3';
export const DOOM_BG_INTENSITY_KEY = 'si_spark_doom_bg_intensity_v3';
export const DOOM_BG_QUALITY_KEY = 'si_spark_doom_bg_quality_v1';
export type DoomAnimQuality = 'low' | 'medium' | 'high';

export function readStoredDoomBgEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const v = window.localStorage.getItem(DOOM_BG_ENABLED_KEY);
    // Show the full-bleed cinematic artwork on first use; an explicit user choice is remembered.
    return v === null ? true : v === '1';
  } catch {
    return false;
  }
}

export function readStoredDoomBgStyle(): DoomBackdropPreset {
  if (typeof window === 'undefined') return 'cathedral';
  try {
    const v = window.localStorage.getItem(DOOM_BG_STYLE_KEY);
    if (v === 'sanctum' || v === 'inferno' || v === 'cathedral') return v;
    return 'cathedral';
  } catch {
    return 'cathedral';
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

/** The ON switch controls artwork visibility; intensity only controls ambient effects. */
export function getDoomArtworkOpacity(enabled: boolean, _ambientIntensity: number): number {
  return enabled ? 1 : 0;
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
  // ON means the full-bleed artwork is visible regardless of a previously saved effect intensity.
  const imgOpacity = getDoomArtworkOpacity(doomBgOn, intensity);
  const canvasStyle: DoomVisualStyle = activePreset === 'inferno' ? 'inferno' : 'sanctum';
  const artworkUrl =
    activePreset === 'cathedral'
      ? '/media/spark-bg/si-spark-throne.v1-1920.webp'
      : activePreset === 'inferno'
        ? '/doom-spark-bg.jpg'
        : '/si-spark-doom-background.jpg';

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      className="doom-shell relative min-h-[100vh] w-full overflow-x-clip bg-[#020604] text-[#E6EDF3]"
    >
      {/* True 100vw x 100vh full-bleed seamless fixed backdrop (Trône DOOM / Latveria Sanctum) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 h-screen w-screen overflow-hidden select-none"
      >
        <div className="relative h-full w-full overflow-hidden">
          {/* Base architectural emerald-obsidian-gold radial gradient */}
          <div
            className="absolute inset-0"
            style={{
              background: !doomBgOn
                ? 'linear-gradient(145deg, #171d20 0%, #101514 52%, #0d1111 100%)'
                : activePreset === 'inferno'
                  ? 'radial-gradient(ellipse 90% 70% at 50% 42%, #24160a 0%, #0d0907 56%, #020403 100%)'
                  : activePreset === 'cathedral'
                    ? 'radial-gradient(ellipse 90% 70% at 50% 30%, #3a3c23 0%, #141510 52%, #020604 100%)'
                    : 'radial-gradient(ellipse 90% 70% at 50% 30%, #07291b 0%, #03120b 52%, #020604 100%)',
            }}
          />

          {doomBgOn && (
            <>
              {/* 1. Full-bleed crystal-clear stained-glass & throne artwork (deep cinema grading) */}
              <div
                className="absolute -inset-4 transition-[opacity,transform] duration-300 ease-out"
                style={{
                  opacity: imgOpacity,
                  filter:
                    activePreset === 'inferno'
                      ? 'saturate(1.12) sepia(0.24) hue-rotate(-14deg) brightness(0.92) contrast(1.09)'
                      : activePreset === 'cathedral'
                        ? 'saturate(1.12) brightness(1.08) contrast(1.06)'
                        : 'saturate(1.14) brightness(0.94) contrast(1.08)',
                  transform: `translate3d(${parallax.x.toFixed(1)}px, ${parallax.y.toFixed(1)}px, 0) scale(1.035)`,
                }}
              >
                {/* Keep the full landscape composition visible on portrait phones; use a soft fill behind it. */}
                <div
                  className="absolute inset-0 scale-110 bg-cover bg-center blur-[18px] sm:hidden"
                  style={{ backgroundImage: `url("${activePreset === 'cathedral' ? '/media/spark-bg/si-spark-throne.v1-blur.webp' : artworkUrl}")` }}
                />
                {activePreset === 'cathedral' ? (
                  <picture className="relative block h-full w-full">
                    <source
                      type="image/avif"
                      srcSet="/media/spark-bg/si-spark-throne.v1-1280.avif 1280w, /media/spark-bg/si-spark-throne.v1-1920.avif 1920w, /media/spark-bg/si-spark-throne.v1-2560.avif 2560w"
                      sizes="100vw"
                    />
                    <source
                      type="image/webp"
                      srcSet="/media/spark-bg/si-spark-throne.v1-1280.webp 1280w, /media/spark-bg/si-spark-throne.v1-1920.webp 1920w, /media/spark-bg/si-spark-throne.v1-2560.webp 2560w"
                      sizes="100vw"
                    />
                    <img
                      src={artworkUrl}
                      alt=""
                      width={1920}
                      height={1080}
                      fetchPriority="high"
                      loading="eager"
                      decoding="async"
                      className="relative h-full w-full object-contain object-center sm:object-cover"
                    />
                  </picture>
                ) : (
                  <img
                    src={artworkUrl}
                    alt=""
                    width={activePreset === 'inferno' ? 1920 : 1376}
                    height={activePreset === 'inferno' ? 1080 : 768}
                    decoding="async"
                    className="relative h-full w-full object-contain object-center sm:object-cover"
                  />
                )}
              </div>

              {/* 1B. Diagonal volumetric God-Rays filtering from stained glass (emerald & antique gold #D4AF37) */}
              {!reducedMotion && animPlaying && animQuality !== 'low' && (
                <div className="pointer-events-none absolute inset-0 overflow-hidden mix-blend-screen">
                  <div
                    className="doom-godray-a absolute -top-[28%] left-[12%] h-[155%] w-[26%] blur-[46px]"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(16,185,129,0.34) 0%, rgba(212,175,55,0.12) 48%, transparent 86%)',
                    }}
                  />
                  <div
                    className="doom-godray-b absolute -top-[24%] right-[16%] h-[150%] w-[22%] blur-[52px]"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(212,175,55,0.28) 0%, rgba(16,185,129,0.18) 46%, transparent 84%)',
                    }}
                  />
                  <div
                    className="doom-godray-a absolute -top-[30%] left-[44%] h-[145%] w-[15%] blur-[38px]"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(46,229,157,0.28) 0%, rgba(16,185,129,0.08) 54%, transparent 84%)',
                    }}
                  />
                </div>
              )}

              {/* 2. Arcane-tech floating golden & emerald embers with mouse parallax */}
              <DoomInfernoCanvas
                enabled={doomBgOn && !reducedMotion && animQuality !== 'low'}
                playing={animPlaying && !reducedMotion}
                intensity={Math.round(
                  Math.max(18, intensity) *
                    (animQuality === 'high' ? 0.52 : animQuality === 'medium' ? 0.34 : 0.16)
                )}
                style={canvasStyle}
                workerLoad={workerLoad}
              />

              {/* 3. Readability scrim; contrast ratios are checked separately in axe/browser CI. */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    activePreset === 'inferno'
                      ? 'linear-gradient(180deg, rgba(2,6,4,0.28) 0%, rgba(10,8,5,0.12) 28%, rgba(2,6,4,0.68) 100%)'
                      : 'linear-gradient(180deg, rgba(2,6,4,0.12) 0%, rgba(3,18,11,0.04) 28%, rgba(2,6,4,0.32) 100%)',
                }}
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'radial-gradient(ellipse 58% 48% at 50% 72%, rgba(2,6,4,0.16) 0%, transparent 72%)',
                }}
              />

              {/* 4. Ultra-wide soft edge vignette */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'radial-gradient(ellipse 88% 78% at 50% 36%, transparent 36%, rgba(2,6,4,0.28) 100%)',
                }}
              />

              {/* 5. Controlled antique-gold (#D4AF37) / emerald (#10B981) horizon accent */}
              <div
                className="absolute inset-x-0 bottom-0 h-40 transition-opacity duration-500"
                style={{
                  opacity: Math.min(0.55, (0.16 + workerLoad * 0.38) * norm),
                  background:
                    'radial-gradient(ellipse 68% 100% at 50% 100%, rgba(16,185,129,0.34), rgba(212,175,55,0.12) 56%, transparent 82%)',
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
