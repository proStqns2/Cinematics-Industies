import React, { useEffect, useRef } from 'react';

export type DoomVisualStyle = 'sanctum' | 'inferno' | 'cathedral';

interface DoomInfernoCanvasProps {
  enabled: boolean;
  playing: boolean;
  style: DoomVisualStyle;
  particleCount?: number; // braises (optionnel, sinon dérivé de lintensité)
  onAutoPause?: () => void;
  intensity: number; // 0..100
  workerLoad?: number; // 0..1 lueur thermique réactive à la charge des agents/workers
}

interface SparkEmber {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  phase: number;
  colorIdx: number;
}

/**
 * Arrière-plan Canvas inspiré de DOOM (60 FPS GPU-light) :
 *  - Mode `inferno` : perspective infernale/industrielle, grille d'horizon dynamique
 *    défilante, braises incandescentes rouge-braise/orange/or, lueur thermique
 *    réactive à la charge des workers/agents, scanlines subtiles.
 *  - Mode `sanctum` : particules arcanes émeraude/cyan/or synchronisées avec le trône Doctor Doom.
 */
export const DoomInfernoCanvas: React.FC<DoomInfernoCanvasProps> = ({
  enabled,
  playing,
  style,
  intensity,
  particleCount,
  workerLoad = 0,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loadRef = useRef(workerLoad);
  loadRef.current = workerLoad;

  useEffect(() => {
    if (typeof window === 'undefined' || !enabled || !playing || intensity <= 0) return;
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

    const k = Math.max(0.1, Math.min(1, intensity / 100));
    const emberCount = Math.round(particleCount ?? (28 + k * 54));

    const embers: SparkEmber[] = Array.from({ length: emberCount }, (_, i) => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 0.45,
      vy: -(0.35 + Math.random() * 1.15),
      size: 1.0 + Math.random() * 2.6,
      life: 0.35 + Math.random() * 0.65,
      phase: Math.random() * Math.PI * 2,
      colorIdx: i % 3,
    }));

    const palettes: Record<DoomVisualStyle, Array<[number, number, number]>> = {
      inferno: [
        [255, 72, 24], // rouge-braise
        [255, 145, 36], // orange incandescent
        [251, 191, 36], // or thermique
      ],
      sanctum: [
        [52, 245, 132], // émeraude Doom
        [0, 245, 212], // cyan plasma
        [251, 191, 36], // or cathédrale
      ],
      cathedral: [
        [251, 191, 36],
        [0, 245, 212],
        [52, 245, 132],
      ],
    };

    let t = 0;
    let gridOffset = 0;

    const draw = () => {
      const load = Math.max(0, Math.min(1, loadRef.current));
      const speedMult = 1 + load * 1.9;
      t += 0.018 * speedMult;
      gridOffset = (gridOffset + 0.012 * speedMult) % 1;

      ctx.clearRect(0, 0, w, h);

      // 1. Lueur thermique d'horizon réactive à la charge agents/workers
      const horizonY = h * 0.6;
      const thermalAlpha = (0.14 + load * 0.24) * k;
      const horizonGrad = ctx.createRadialGradient(
        w * 0.5,
        horizonY,
        10,
        w * 0.5,
        horizonY,
        w * 0.62
      );
      if (style === 'inferno') {
        horizonGrad.addColorStop(0, `rgba(255, 92, 28, ${(thermalAlpha * 1.35).toFixed(3)})`);
        horizonGrad.addColorStop(0.45, `rgba(185, 28, 28, ${(thermalAlpha * 0.72).toFixed(3)})`);
        horizonGrad.addColorStop(1, 'rgba(0,0,0,0)');
      } else {
        horizonGrad.addColorStop(0, `rgba(52, 245, 132, ${(thermalAlpha * 1.1).toFixed(3)})`);
        horizonGrad.addColorStop(0.5, `rgba(0, 245, 212, ${(thermalAlpha * 0.45).toFixed(3)})`);
        horizonGrad.addColorStop(1, 'rgba(0,0,0,0)');
      }
      ctx.fillStyle = horizonGrad;
      ctx.fillRect(0, 0, w, h);

      // 2. Grille de perspective industrielle/infernale (DOOM horizon grid)
      const gridAlpha = (style === 'inferno' ? 0.28 : 0.14) * k * (1 + load * 0.5);
      ctx.strokeStyle =
        style === 'inferno'
          ? `rgba(255, 112, 42, ${gridAlpha.toFixed(3)})`
          : `rgba(52, 245, 132, ${gridAlpha.toFixed(3)})`;
      ctx.lineWidth = 1;

      // Ligne d'horizon lumineuse
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.lineTo(w, horizonY);
      ctx.stroke();

      // Lignes horizontales en perspective quadratique
      const hRows = 14;
      for (let r = 0; r < hRows; r++) {
        const p = (r + gridOffset) / hRows;
        const y = horizonY + p * p * (h - horizonY + 24);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Lignes fuyantes convergentes vers le point de fuite central
      const vpX = w * 0.5;
      const vCols = 16;
      for (let c = -vCols; c <= vCols; c++) {
        const bottomX = vpX + c * (w / 10);
        ctx.beginPath();
        ctx.moveTo(vpX, horizonY);
        ctx.lineTo(bottomX, h);
        ctx.stroke();
      }

      // 3. Particules / braises incandescentes ascendantes
      const pal = palettes[style];
      for (const e of embers) {
        e.x += (e.vx + Math.sin(t * 1.4 + e.phase) * 0.32) * (1 + load * 0.6);
        e.y += e.vy * speedMult;
        if (e.y < -14) {
          e.y = h + 8 + Math.random() * 42;
          e.x = w * (0.06 + Math.random() * 0.88);
        }
        if (e.x < -14) e.x = w + 10;
        if (e.x > w + 14) e.x = -10;

        const flicker = 0.52 + 0.48 * Math.sin(t * 3.1 + e.phase);
        const alpha = e.life * flicker * k * (0.78 + load * 0.35);
        const [r, g, b] = pal[e.colorIdx];
        const rad = e.size * (3.6 + load * 1.2);
        const grad = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, rad);
        grad.addColorStop(0, `rgba(${r},${g},${b},${Math.min(1, alpha).toFixed(3)})`);
        grad.addColorStop(0.45, `rgba(${r},${g},${b},${(alpha * 0.38).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(e.x, e.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [enabled, playing, style, intensity]);

  if (!enabled || intensity <= 0) return null;

  return (
    <>
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-500"
      />
      {/* Scanlines industrielles subtiles */}
      <div
        className="pointer-events-none absolute inset-0 si-doom-scanlines"
        style={{ opacity: Math.min(0.28, (intensity / 100) * (style === 'inferno' ? 0.26 : 0.14)) }}
      />
    </>
  );
};
