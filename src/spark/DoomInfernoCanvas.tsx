import React, { useEffect, useRef } from 'react';

export type DoomVisualStyle = 'sanctum' | 'inferno' | 'cathedral';

interface DoomInfernoCanvasProps {
  enabled: boolean;
  playing: boolean;
  style: DoomVisualStyle;
  intensity: number;
  particleCount?: number;
  workerLoad?: number;
  onAutoPause?: () => void;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  color: string;
}

/** Single, low-cost SI-Spark effects canvas. High-cost effects degrade to a still image. */
export const DoomInfernoCanvas: React.FC<DoomInfernoCanvasProps> = ({
  enabled,
  playing,
  style,
  intensity,
  particleCount,
  workerLoad = 0,
  onAutoPause,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loadRef = useRef(workerLoad);
  const onPauseRef = useRef(onAutoPause);
  loadRef.current = workerLoad;
  onPauseRef.current = onAutoPause;

  useEffect(() => {
    if (typeof window === 'undefined' || !enabled || !playing || intensity <= 0) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { alpha: true, desynchronized: true });
    if (!canvas || !ctx) return;

    const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (reducedQuery.matches || connection?.saveData === true) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let isVisible = document.visibilityState === 'visible';
    let intersects = false;
    let startTime = performance.now();
    let measuredFrames = 0;
    let lastFpsCheck = startTime;
    let frameTime = startTime;
    let missedFrameWindows = 0;

    const palette: Record<DoomVisualStyle, string[]> = {
      cathedral: ['rgba(238, 202, 123, .34)', 'rgba(216, 175, 91, .28)', 'rgba(161, 194, 132, .24)'],
      sanctum: ['rgba(52, 245, 132, .36)', 'rgba(0, 245, 212, .30)', 'rgba(251, 191, 36, .28)'],
      inferno: ['rgba(255, 72, 24, .36)', 'rgba(255, 145, 36, .30)', 'rgba(251, 191, 36, .28)'],
    };

    const resize = () => {
      dpr = Math.min(1.5, Math.max(1, window.devicePixelRatio || 1));
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize, { passive: true });

    const count = Math.max(0, Math.min(120, particleCount ?? Math.round(28 + Math.max(0, Math.min(100, intensity)) * 0.54)));
    const particles: SparkParticle[] = Array.from({ length: count }, (_, index) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.16,
      vy: -(0.06 + Math.random() * 0.16),
      size: 0.45 + Math.random() * 0.9,
      alpha: 0.35 + Math.random() * 0.45,
      phase: Math.random() * Math.PI * 2,
      color: palette[style][index % palette[style].length],
    }));

    const root = canvas.closest('.doom-shell') ?? canvas;
    const intersection = typeof IntersectionObserver === 'undefined'
      ? undefined
      : new IntersectionObserver(([entry]) => {
          intersects = entry.isIntersecting;
          if (intersects && isVisible && !rafId) rafId = requestAnimationFrame(draw);
        }, { threshold: 0.01 });
    intersection?.observe(root);

    const clear = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
    };
    const onVisibility = () => {
      isVisible = document.visibilityState === 'visible';
      if (!isVisible) clear();
      else if (intersects && !rafId) rafId = requestAnimationFrame(draw);
    };
    const onMotionPreference = () => {
      if (reducedQuery.matches) clear();
      else if (isVisible && intersects && !rafId) rafId = requestAnimationFrame(draw);
    };
    document.addEventListener('visibilitychange', onVisibility);
    reducedQuery.addEventListener?.('change', onMotionPreference);

    const draw = (now: number) => {
      if (!isVisible || !intersects || reducedQuery.matches) {
        rafId = 0;
        return;
      }
      measuredFrames += 1;
      if (now - lastFpsCheck >= 2200) {
        const fps = measuredFrames * 1000 / (now - lastFpsCheck);
        measuredFrames = 0;
        lastFpsCheck = now;
        missedFrameWindows = fps < 45 ? missedFrameWindows + 1 : 0;
        if (missedFrameWindows >= 2) {
          clear();
          onPauseRef.current?.();
          return;
        }
      }

      const dt = Math.min(2.5, Math.max(0, (now - frameTime) / 16.67));
      frameTime = now;
      const elapsed = (now - startTime) / 1000;
      const load = Math.min(1, Math.max(0, loadRef.current));
      ctx.clearRect(0, 0, width, height);

      if (style !== 'cathedral') {
        const horizonY = height * 0.63;
        const alpha = Math.min(0.08, 0.018 + load * 0.025);
        ctx.strokeStyle = style === 'inferno' ? `rgba(255, 145, 36, ${alpha})` : `rgba(130, 190, 157, ${alpha})`;
        ctx.lineWidth = 1;
        for (let row = 0; row < 9; row += 1) {
          const p = (row + (elapsed * 0.015) % 1) / 9;
          const y = horizonY + p * p * (height - horizonY);
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
        }
        for (let col = -8; col <= 8; col += 1) {
          ctx.beginPath();
          ctx.moveTo(width * 0.5, horizonY);
          ctx.lineTo(width * 0.5 + col * (width / 10), height);
          ctx.stroke();
        }
      }

      for (const particle of particles) {
        particle.x += (particle.vx + Math.sin(elapsed * 0.22 + particle.phase) * 0.035) * dt;
        particle.y += particle.vy * dt;
        if (particle.y < -3) {
          particle.y = height + 2;
          particle.x = Math.random() * width;
        }
        if (particle.x < -3) particle.x = width + 2;
        if (particle.x > width + 3) particle.x = -2;
        const breathing = 0.72 + 0.28 * Math.sin(elapsed * 0.45 + particle.phase);
        ctx.fillStyle = particle.color.replace(/\.\d+\)/, `${(particle.alpha * breathing * (0.8 + load * 0.1)).toFixed(3)})`);
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
        ctx.fill();
      }
      rafId = requestAnimationFrame(draw);
    };

    // Wait for the first visible intersection before spending any frame budget.
    if (typeof IntersectionObserver === 'undefined') {
      intersects = true;
      rafId = requestAnimationFrame(draw);
    }

    return () => {
      clear();
      intersection?.disconnect();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
      reducedQuery.removeEventListener?.('change', onMotionPreference);
    };
  }, [enabled, playing, style, intensity, particleCount]);

  if (!enabled || !playing || intensity <= 0 || particleCount === 0) return null;
  return <canvas ref={canvasRef} className="si-spark-effects-canvas" />;
};
