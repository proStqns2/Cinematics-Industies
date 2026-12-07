import React, { useEffect, useRef } from 'react';

interface NeuralMeshCanvasProps {
  className?: string;
  /** Maximum density multiplier (1 = crisp 60fps default) */
  density?: number;
  /** Magnetic repulsion / cutting radius in CSS pixels */
  cutRadius?: number;
  /** Keep interactive mouse/touch listeners attached to parent section */
  interactive?: boolean;
  /** Primary node accent */
  primaryHex?: string;
  /** Secondary synaptic accent */
  secondaryHex?: string;
  /** Base opacity multiplier (0..1) */
  opacity?: number;
}

interface Neuron {
  ox: number;
  oy: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  driftX: number;
  driftY: number;
  r: number;
  energy: number;
  phase: number;
  isViolet: boolean;
}

interface PulsePacket {
  a: number;
  b: number;
  t: number;
  speed: number;
  violet: boolean;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

/**
 * High-performance 60 FPS interactive HTML5 Canvas neural network:
 * - Organic floating nodes + distance-weighted synaptic filaments (#00F0FF / #7000FF)
 * - Luminous data pulses traveling along edges
 * - Surgical cursor magnetic repulsion / cutting field with bright perimeter glow & spring return
 * - Click / tap shockwave propagating light & impulse through the mesh
 * - Auto-pauses via IntersectionObserver + visibilitychange + prefers-reduced-motion
 */
export const NeuralMeshCanvas: React.FC<NeuralMeshCanvasProps> = ({
  className = '',
  density = 1,
  cutRadius = 135,
  interactive = true,
  primaryHex = '#00F0FF',
  secondaryHex = '#7000FF',
  opacity = 0.85,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let neurons: Neuron[] = [];
    const pulses: PulsePacket[] = [];
    const waves: Shockwave[] = [];
    let linkDist = 140;

    const pointer = { x: -9999, y: -9999, active: false };
    let visible = true;
    let rafId = 0;

    const hexToRgb = (hex: string): [number, number, number] => {
      const clean = hex.replace('#', '');
      const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
      return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
    };
    const [pr, pg, pb] = hexToRgb(primaryHex);
    const [sr, sg, sb] = hexToRgb(secondaryHex);

    const seed = () => {
      const area = Math.max(1, width * height);
      const count = Math.max(
        34,
        Math.min(118, Math.round((area / 14500) * density))
      );
      linkDist = width < 640 ? 105 : 138;
      neurons = Array.from({ length: count }, (_, i) => {
        const ox = Math.random() * width;
        const oy = Math.random() * height;
        return {
          ox,
          oy,
          x: ox,
          y: oy,
          vx: 0,
          vy: 0,
          driftX: (Math.random() - 0.5) * 0.28,
          driftY: (Math.random() - 0.5) * 0.24,
          r: 1.3 + Math.random() * 1.4,
          energy: 0,
          phase: Math.random() * Math.PI * 2,
          isViolet: i % 3 === 0,
        };
      });
      pulses.length = 0;
    };

    const resize = () => {
      const parent = canvas.parentElement;
      const w = parent ? parent.clientWidth : window.innerWidth;
      const h = parent ? parent.clientHeight : window.innerHeight;
      if (w <= 0 || h <= 0) return;
      dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      width = w;
      height = h;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
    };

    resize();

    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    const io = new IntersectionObserver(
      (entries) => {
        visible = Boolean(entries[0]?.isIntersecting);
      },
      { threshold: 0.02 }
    );
    io.observe(canvas);

    const host = canvas.parentElement || window;

    const toLocal = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      return { x: clientX - rect.left, y: clientY - rect.top };
    };

    const onMouseMove = (e: Event) => {
      const me = e as MouseEvent;
      const pt = toLocal(me.clientX, me.clientY);
      if (pt.x >= 0 && pt.y >= 0 && pt.x <= width && pt.y <= height) {
        pointer.x = pt.x;
        pointer.y = pt.y;
        pointer.active = true;
      } else {
        pointer.active = false;
      }
    };

    const onMouseLeave = () => {
      pointer.active = false;
    };

    const triggerWave = (clientX: number, clientY: number) => {
      const pt = toLocal(clientX, clientY);
      if (pt.x < 0 || pt.y < 0 || pt.x > width || pt.y > height) return;
      waves.push({
        x: pt.x,
        y: pt.y,
        radius: 6,
        maxRadius: Math.max(width, height) * 0.55,
        alpha: 0.72,
      });
      if (waves.length > 4) waves.shift();
    };

    const onClick = (e: Event) => {
      const me = e as MouseEvent;
      triggerWave(me.clientX, me.clientY);
    };

    const onTouchMove = (e: Event) => {
      const te = e as TouchEvent;
      const t = te.touches[0];
      if (!t) return;
      const pt = toLocal(t.clientX, t.clientY);
      pointer.x = pt.x;
      pointer.y = pt.y;
      pointer.active = true;
    };

    const onTouchEnd = () => {
      pointer.active = false;
    };

    if (interactive) {
      host.addEventListener('mousemove', onMouseMove, { passive: true });
      host.addEventListener('mouseleave', onMouseLeave, { passive: true });
      host.addEventListener('click', onClick, { passive: true });
      host.addEventListener('touchmove', onTouchMove, { passive: true });
      host.addEventListener('touchend', onTouchEnd, { passive: true });
    }

    const linkDistSq = () => linkDist * linkDist;
    const cutR = cutRadius;
    const cutRSq = cutR * cutR;
    let frame = 0;

    const renderFrame = () => {
      rafId = requestAnimationFrame(renderFrame);
      if (!visible || document.hidden || width === 0 || height === 0) return;

      frame += 1;
      ctx.clearRect(0, 0, width, height);

      // Update expanding click shockwaves
      for (let w = waves.length - 1; w >= 0; w -= 1) {
        const sw = waves[w];
        sw.radius += 11;
        sw.alpha *= 0.945;
        if (sw.radius > sw.maxRadius || sw.alpha < 0.02) {
          waves.splice(w, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${pr},${pg},${pb},${(sw.alpha * 0.35 * opacity).toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      // Subtle surgical cursor perimeter halo when active
      if (pointer.active && !reducedMotion) {
        const g = ctx.createRadialGradient(
          pointer.x,
          pointer.y,
          cutR * 0.2,
          pointer.x,
          pointer.y,
          cutR * 1.15
        );
        g.addColorStop(0, `rgba(${pr},${pg},${pb},0.0)`);
        g.addColorStop(0.78, `rgba(${pr},${pg},${pb},${(0.055 * opacity).toFixed(3)})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pointer.x, pointer.y, cutR * 1.15, 0, Math.PI * 2);
        ctx.fill();
      }

      // 1. Update node physics (drift + cursor repulsion/cutting + shockwave + spring elasticity)
      const nLen = neurons.length;
      for (let i = 0; i < nLen; i += 1) {
        const p = neurons[i];
        if (!reducedMotion) {
          p.ox += p.driftX;
          p.oy += p.driftY;
          if (p.ox < -20) p.ox = width + 20;
          else if (p.ox > width + 20) p.ox = -20;
          if (p.oy < -20) p.oy = height + 20;
          else if (p.oy > height + 20) p.oy = -20;
          p.phase += 0.025;
        }

        // Elastic spring back toward drifting equilibrium
        p.vx += (p.ox - p.x) * 0.042;
        p.vy += (p.oy - p.y) * 0.042;
        p.energy *= 0.91;

        if (pointer.active && !reducedMotion) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const dSq = dx * dx + dy * dy;
          if (dSq > 0.01 && dSq < cutRSq) {
            const d = Math.sqrt(dSq);
            const force = ((cutR - d) / cutR) * 4.4;
            p.vx += (dx / d) * force;
            p.vy += (dy / d) * force;
            p.energy = Math.min(1, p.energy + (1 - d / cutR) * 0.55);
          } else if (dSq < cutRSq * 1.48) {
            const d = Math.sqrt(dSq);
            p.energy = Math.max(p.energy, 1 - (d - cutR) / (cutR * 0.22));
          }
        }

        for (let w = 0; w < waves.length; w += 1) {
          const sw = waves[w];
          const dx = p.x - sw.x;
          const dy = p.y - sw.y;
          const d = Math.hypot(dx, dy);
          const band = Math.abs(d - sw.radius);
          if (band < 28 && d > 1) {
            const kick = ((28 - band) / 28) * sw.alpha * 2.8;
            p.vx += (dx / d) * kick;
            p.vy += (dy / d) * kick;
            p.energy = Math.min(1, p.energy + sw.alpha * 0.85);
          }
        }

        p.vx *= 0.82;
        p.vy *= 0.82;
        p.x += p.vx;
        p.y += p.vy;
      }

      // 2. Draw synaptic edges (skip edges cut through the cursor field!)
      const maxDSq = linkDistSq();
      const breakRSq = (cutR * 0.84) * (cutR * 0.84);
      ctx.lineWidth = 0.8;

      for (let i = 0; i < nLen; i += 1) {
        const a = neurons[i];
        for (let j = i + 1; j < nLen; j += 1) {
          const b = neurons[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dSq = dx * dx + dy * dy;
          if (dSq > maxDSq) continue;

          // Break synaptic filament if midpoint crosses cursor cutting radius
          if (pointer.active && !reducedMotion) {
            const mx = (a.x + b.x) * 0.5 - pointer.x;
            const my = (a.y + b.y) * 0.5 - pointer.y;
            if (mx * mx + my * my < breakRSq) continue;
          }

          const distFactor = 1 - Math.sqrt(dSq) / linkDist;
          const boost = Math.max(a.energy, b.energy);
          const alpha = (distFactor * 0.22 + boost * distFactor * 0.42) * opacity;
          if (alpha < 0.012) continue;

          const useViolet = a.isViolet && b.isViolet;
          ctx.strokeStyle = useViolet
            ? `rgba(${sr},${sg},${sb},${alpha.toFixed(3)})`
            : `rgba(${pr},${pg},${pb},${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();

          // Periodically spawn luminous data pulse along active edges
          if (!reducedMotion && pulses.length < 22 && frame % 4 === 0 && Math.random() < 0.0045) {
            pulses.push({
              a: i,
              b: j,
              t: 0,
              speed: 0.018 + Math.random() * 0.02,
              violet: a.isViolet !== b.isViolet,
            });
          }
        }
      }

      // 3. Draw traveling data pulses
      for (let k = pulses.length - 1; k >= 0; k -= 1) {
        const pl = pulses[k];
        pl.t += pl.speed;
        const a = neurons[pl.a];
        const b = neurons[pl.b];
        if (!a || !b || pl.t >= 1) {
          pulses.splice(k, 1);
          continue;
        }
        const px = a.x + (b.x - a.x) * pl.t;
        const py = a.y + (b.y - a.y) * pl.t;
        const alpha = Math.sin(pl.t * Math.PI) * 0.85 * opacity;
        ctx.fillStyle = pl.violet
          ? `rgba(${sr},${sg},${sb},${alpha.toFixed(3)})`
          : `rgba(${pr},${pg},${pb},${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, 1.9, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Draw neuron nodes
      for (let i = 0; i < nLen; i += 1) {
        const p = neurons[i];
        const breathe = 0.55 + 0.25 * Math.sin(p.phase);
        const alpha = Math.min(1, (breathe * 0.45 + p.energy * 0.55) * opacity);
        const radius = p.r + p.energy * 1.9;
        if (p.energy > 0.18) {
          ctx.fillStyle = p.isViolet
            ? `rgba(${sr},${sg},${sb},${(p.energy * 0.26 * opacity).toFixed(3)})`
            : `rgba(${pr},${pg},${pb},${(p.energy * 0.28 * opacity).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, radius * 3.1, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = p.isViolet
          ? `rgba(${sr},${sg},${sb},${alpha.toFixed(3)})`
          : `rgba(${pr},${pg},${pb},${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    if (reducedMotion) {
      // Draw a single clean static neural frame for reduced-motion accessibility
      renderFrame();
      cancelAnimationFrame(rafId);
    } else {
      rafId = requestAnimationFrame(renderFrame);
    }

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
      if (interactive) {
        host.removeEventListener('mousemove', onMouseMove);
        host.removeEventListener('mouseleave', onMouseLeave);
        host.removeEventListener('click', onClick);
        host.removeEventListener('touchmove', onTouchMove);
        host.removeEventListener('touchend', onTouchEnd);
      }
    };
  }, [density, cutRadius, interactive, primaryHex, secondaryHex, opacity]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none block h-full w-full ${className}`}
    />
  );
};

export default NeuralMeshCanvas;
