import React, { useEffect, useRef } from 'react';

interface Ember {
  x: number;
  y: number;
  radius: number;
  speed: number;
  drift: number;
  phase: number;
  opacity: number;
}

/** A lightweight, DPR-aware canvas layer for the developer page's living aura. */
export const DeveloperAtmosphere: React.FC<{ enabled?: boolean }> = ({ enabled = true }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d', { alpha: true, desynchronized: true });
    if (!canvas || !context) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const observer = new ResizeObserver(resize);
    let width = 0;
    let height = 0;
    let pixelRatio = 1;
    let frame = 0;
    let previousTime = 0;
    let particles: Ember[] = [];

    function createEmbers(count: number): Ember[] {
      return Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        radius: 0.45 + Math.random() * 1.8,
        speed: 7 + Math.random() * 22,
        drift: (Math.random() - 0.5) * 10,
        phase: Math.random() * Math.PI * 2,
        opacity: 0.16 + Math.random() * 0.56,
      }));
    }

    function resize() {
      const bounds = canvas!.getBoundingClientRect();
      width = Math.max(1, bounds.width);
      height = Math.max(1, bounds.height);
      pixelRatio = Math.min(window.devicePixelRatio || 1, 1.6);
      canvas!.width = Math.round(width * pixelRatio);
      canvas!.height = Math.round(height * pixelRatio);
      context!.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      const targetCount = reducedMotion.matches
        ? 0
        : Math.min(64, Math.max(18, Math.round((width * height) / 30000)));
      particles = createEmbers(targetCount);
      drawAura(0);
    }

    function drawAura(time: number) {
      if (!context) return;
      context.clearRect(0, 0, width, height);

      // Two restrained, warm light wells echo the glow of the supplied artwork.
      const pulse = reducedMotion.matches ? 0 : Math.sin(time * 0.00045) * 0.035;
      const centerX = width * 0.52;
      const centerY = height * 0.56;
      const radius = Math.max(width, height) * (0.42 + pulse);
      const aura = context.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius);
      aura.addColorStop(0, 'rgba(255, 177, 91, 0.13)');
      aura.addColorStop(0.34, 'rgba(221, 116, 53, 0.07)');
      aura.addColorStop(0.72, 'rgba(7, 24, 22, 0.025)');
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
      context.fillStyle = aura;
      context.fillRect(0, 0, width, height);

      const coolX = width * 0.14;
      const coolY = height * 0.78;
      const coolRadius = Math.min(width, height) * 0.56;
      const cool = context.createRadialGradient(coolX, coolY, 0, coolX, coolY, coolRadius);
      cool.addColorStop(0, 'rgba(19, 104, 95, 0.16)');
      cool.addColorStop(1, 'rgba(9, 31, 33, 0)');
      context.fillStyle = cool;
      context.fillRect(0, 0, width, height);
    }

    function paint(time: number) {
      if (document.visibilityState === 'hidden') {
        frame = 0;
        return;
      }
      const delta = previousTime ? Math.min((time - previousTime) / 1000, 0.04) : 0;
      previousTime = time;
      drawAura(time);

      for (const ember of particles) {
        ember.y -= ember.speed * delta;
        ember.x += (ember.drift + Math.sin(time * 0.00065 + ember.phase) * 3) * delta;
        if (ember.y < -8) {
          ember.y = height + 6;
          ember.x = Math.random() * width;
        }
        if (ember.x < -8) ember.x = width + 4;
        if (ember.x > width + 8) ember.x = -4;

        const shimmer = 0.72 + Math.sin(time * 0.0012 + ember.phase) * 0.28;
        const alpha = ember.opacity * shimmer;
        context!.beginPath();
        context!.fillStyle = `rgba(255, ${Math.round(151 + shimmer * 62)}, 93, ${alpha})`;
        context!.shadowColor = `rgba(255, 165, 84, ${alpha * 0.8})`;
        context!.shadowBlur = ember.radius * 3;
        context!.arc(ember.x, ember.y, ember.radius, 0, Math.PI * 2);
        context!.fill();

        if (ember.radius > 1.35) {
          context!.beginPath();
          context!.strokeStyle = `rgba(255, 174, 100, ${alpha * 0.32})`;
          context!.lineWidth = 0.6;
          context!.moveTo(ember.x, ember.y + 2);
          context!.lineTo(ember.x + ember.drift * 0.08, ember.y + 9 + ember.radius * 2);
          context!.stroke();
        }
      }
      context!.shadowBlur = 0;
      frame = window.requestAnimationFrame(paint);
    }

    function start() {
      if (!frame) frame = window.requestAnimationFrame(paint);
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'visible') {
        previousTime = 0;
        start();
      } else if (frame) {
        window.cancelAnimationFrame(frame);
        frame = 0;
      }
    }

    function onMotionPreferenceChange() {
      resize();
      if (reducedMotion.matches && frame) {
        window.cancelAnimationFrame(frame);
        frame = 0;
        drawAura(0);
      } else {
        start();
      }
    }

    observer.observe(canvas);
    window.addEventListener('resize', resize, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    reducedMotion.addEventListener('change', onMotionPreferenceChange);
    resize();
    if (!reducedMotion.matches) start();

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      reducedMotion.removeEventListener('change', onMotionPreferenceChange);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  if (!enabled) return null;
  return <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" />;
};
