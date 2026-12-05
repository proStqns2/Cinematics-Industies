import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, Eye, Pause, Play } from 'lucide-react';

export type DoomAtmosphereMode = 'epic' | 'balanced' | 'focus';

interface DoomSparkBackdropProps {
  children: React.ReactNode;
  defaultMode?: DoomAtmosphereMode;
}

interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  phase: number;
  hue: 'emerald' | 'gold' | 'cyan';
}

/**
 * Artistic animated Doctor Doom cathedral background for the SPARK Super-Studio.
 * Layers:
 *  1. Fixed upright 1920x1080 throne artwork (/doom-spark-bg.jpg) with Ken Burns slow zoom + mouse parallax
 *  2. Volumetric emerald/gold stained-glass light-ray drift
 *  3. Subtle rotating arcane rune ring pulse anchored on the lower ritual floor
 *  4. GPU-friendly HTML5 Canvas rising emerald, cyan & gold arcane ember particles
 *  5. Balanced dark obsidian readability vignette so notebooks, DAGs & cards stay razor sharp
 */
export const DoomSparkBackdrop: React.FC<DoomSparkBackdropProps> = ({
  children,
  defaultMode = 'balanced',
}) => {
  const [mode, setMode] = useState<DoomAtmosphereMode>(defaultMode);
  const [animPlaying, setAnimPlaying] = useState(true);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Subtle GPU mouse parallax
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!animPlaying || mode === 'focus') return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    setParallax({ x: nx * -10, y: ny * -7 });
  };

  // Rising emerald/cyan/gold arcane ember sparks on fixed overlay canvas
  useEffect(() => {
    if (typeof window === 'undefined' || !animPlaying || mode === 'focus') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    let rafId = 0;
    let w = 0;
    let h = 0;

    const resize = () => {
      w = Math.max(320, window.innerWidth);
      h = Math.max(320, window.innerHeight);
      canvas.width = w;
      canvas.height = h;
    };
    resize();
    window.addEventListener('resize', resize);

    const count = mode === 'epic' ? 56 : 30;
    const embers: Ember[] = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 0.28,
      vy: -(0.28 + Math.random() * 0.72),
      r: 0.9 + Math.random() * 2.4,
      alpha: 0.25 + Math.random() * 0.65,
      phase: Math.random() * Math.PI * 2,
      hue: i % 5 === 0 ? 'gold' : i % 3 === 0 ? 'cyan' : 'emerald',
    }));

    const colorMap: Record<Ember['hue'], [number, number, number]> = {
      emerald: [52, 245, 132],
      cyan: [0, 245, 212],
      gold: [251, 191, 36],
    };

    let t = 0;
    const tick = () => {
      t += 0.018;
      ctx.clearRect(0, 0, w, h);

      for (const e of embers) {
        e.x += e.vx + Math.sin(t + e.phase) * 0.22;
        e.y += e.vy;
        if (e.y < -12) {
          e.y = h + 8 + Math.random() * 40;
          e.x = w * (0.12 + Math.random() * 0.76);
        }
        if (e.x < -12) e.x = w + 10;
        if (e.x > w + 12) e.x = -10;

        const flicker = 0.55 + 0.45 * Math.sin(t * 2.4 + e.phase);
        const a = e.alpha * flicker * (mode === 'epic' ? 0.9 : 0.6);
        const [r, g, b] = colorMap[e.hue];

        const grad = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, e.r * 3.8);
        grad.addColorStop(0, `rgba(${r},${g},${b},${a.toFixed(3)})`);
        grad.addColorStop(0.45, `rgba(${r},${g},${b},${(a * 0.35).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r * 3.8, 0, Math.PI * 2);
        ctx.fill();
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [animPlaying, mode]);

  const imgOpacity =
    mode === 'epic' ? 'opacity-72' : mode === 'balanced' ? 'opacity-46' : 'opacity-18';
  const veilClass =
    mode === 'epic'
      ? 'from-[#03080d]/58 via-[#040c12]/48 to-[#03070c]/86'
      : mode === 'balanced'
        ? 'from-[#040911]/78 via-[#050c15]/74 to-[#03070e]/92'
        : 'from-[#050810]/92 via-[#050810]/90 to-[#050810]/97';

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      className="relative min-h-full overflow-x-clip bg-[#03070c]"
    >
      {/* Fixed Sticky Background Stack inside scroll viewport */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none">
        {/* 1. Doctor Doom Cathedral Throne Image (upright 16:9 + Ken Burns + parallax) */}
        <div
          className={`absolute -inset-6 transition-opacity duration-700 ${imgOpacity}`}
          style={{
            transform: `translate3d(${parallax.x.toFixed(1)}px, ${parallax.y.toFixed(1)}px, 0)`,
            transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 600ms ease',
          }}
        >
          <img
            src="/doom-spark-bg.jpg"
            alt=""
            aria-hidden="true"
            className={`h-full w-full object-cover object-[50%_44%] ${
              animPlaying && mode !== 'focus' ? 'doom-ken-burns' : ''
            }`}
          />
        </div>

        {/* 2. Drifting Golden-Emerald Volumetric Cathedral Sunbeams */}
        {mode !== 'focus' && (
          <div
            className={`doom-sunbeams absolute inset-0 mix-blend-screen ${
              mode === 'epic' ? 'opacity-45' : 'opacity-26'
            } ${animPlaying ? 'doom-beams-drift' : ''}`}
          />
        )}

        {/* 3. Glowing Arcane Emerald Rune Floor Aura + Rotating Geometric Halo */}
        {mode !== 'focus' && (
          <div className="absolute inset-x-0 bottom-[-14%] flex justify-center">
            <div
              className={`relative h-[420px] w-[960px] max-w-[125vw] ${
                animPlaying ? 'doom-rune-pulse' : 'opacity-30'
              }`}
              style={{
                background:
                  'radial-gradient(ellipse at 50% 62%, rgba(34,255,136,0.34) 0%, rgba(0,245,212,0.16) 36%, transparent 72%)',
              }}
            >
              <svg
                viewBox="0 0 400 400"
                className={`mx-auto h-full w-[420px] opacity-35 ${
                  animPlaying ? 'doom-rune-spin' : ''
                }`}
                style={{ transform: 'perspective(500px) rotateX(68deg)' }}
              >
                <circle cx="200" cy="200" r="176" fill="none" stroke="#34f584" strokeWidth="1.4" strokeDasharray="10 8" />
                <circle cx="200" cy="200" r="142" fill="none" stroke="#00f5d4" strokeWidth="1" strokeDasharray="4 6" />
                <polygon
                  points="200,32 346,284 54,284"
                  fill="none"
                  stroke="#34f584"
                  strokeWidth="1.1"
                  opacity="0.7"
                />
                <polygon
                  points="200,368 54,116 346,116"
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth="0.9"
                  opacity="0.55"
                />
              </svg>
            </div>
          </div>
        )}

        {/* 4. Floating Emerald / Cyan / Gold Embers Canvas */}
        <canvas
          ref={canvasRef}
          className={`absolute inset-0 h-full w-full transition-opacity duration-500 ${
            mode === 'focus' || !animPlaying ? 'opacity-0' : 'opacity-100'
          }`}
        />

        {/* 5. Cinematic Readability Vignette (keeps UI crisp while letting Doom shine) */}
        <div
          className={`absolute inset-0 bg-gradient-to-b transition-all duration-500 ${veilClass}`}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 34%, transparent 18%, rgba(2,6,12,0.68) 88%)',
          }}
        />
      </div>

      {/* Foreground Content + Compact Floating Atmosphere Controller */}
      <div className="relative z-10">
        {/* Subtle bottom-right artistic theme switch */}
        <div className="fixed bottom-3 right-3 z-30 flex items-center gap-1 rounded-2xl border border-emerald-400/35 bg-[#040d10]/85 px-2 py-1 font-mono text-[10px] text-emerald-200 shadow-[0_0_24px_-6px_rgba(52,245,132,0.5)] backdrop-blur-md">
          <Sparkles className="h-3 w-3 text-emerald-400" />
          <span className="hidden text-[9px] uppercase tracking-wider text-emerald-300/80 sm:inline">
            Doom Sanctum
          </span>
          {(['epic', 'balanced', 'focus'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded-lg px-1.5 py-0.5 text-[9px] font-bold transition ${
                mode === m
                  ? 'bg-emerald-400/25 text-emerald-100 ring-1 ring-emerald-400/60'
                  : 'text-slate-400 hover:text-white'
              }`}
              title={
                m === 'epic'
                  ? 'Fond Doom lumineux & particules épiques'
                  : m === 'balanced'
                    ? 'Équilibré (lisible + artistique)'
                    : 'Focus sombre maximal'
              }
            >
              {m === 'epic' ? 'Épique' : m === 'balanced' ? 'Équilibre' : 'Focus'}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setAnimPlaying((v) => !v)}
            className="ml-0.5 rounded-lg p-1 text-emerald-300 hover:bg-emerald-400/15"
            title={animPlaying ? 'Mettre en pause l’animation de fond' : 'Reprendre l’animation de fond'}
          >
            {animPlaying ? <Pause className="h-2.5 w-2.5" /> : <Play className="h-2.5 w-2.5" />}
          </button>
          <Eye className="hidden h-2.5 w-2.5 text-amber-300/75 sm:inline" />
        </div>

        {children}
      </div>
    </div>
  );
};
