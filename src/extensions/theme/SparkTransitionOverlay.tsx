import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { ThemeTransitionState } from './useSiStudioTheme';

interface SparkTransitionOverlayProps {
  transition: ThemeTransitionState;
  onDismiss?: () => void;
}

/**
 * Refined 2.0-second architectural page-opening transition for SI-STUDIO & SI-Spark.
 * Uses Framer Motion choreography, per-page accent illumination, drifting drafting grid,
 * chamfered HUD brackets, real brand mark, and click/Escape instant skip.
 */
export const SparkTransitionOverlay: React.FC<SparkTransitionOverlayProps> = ({
  transition,
  onDismiss,
}) => {
  const { active, phase, id, durationMs, meta } = transition;
  const isFadingOut = phase === 'out';
  const accent = meta.accentHex;
  const secondary = meta.secondaryHex;
  const barDurationSec = Math.max(0.6, (durationMs * 0.72) / 1000);

  return (
    <AnimatePresence mode="wait">
      {active && (
        <motion.div
          key={`page-transition-${id}`}
          role="button"
          tabIndex={0}
          aria-label={`Ouverture de ${meta.titleLead}${meta.titleAccent} — cliquer ou appuyer sur Échap pour passer`}
          onClick={onDismiss}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') onDismiss?.();
          }}
          initial={{ opacity: 0 }}
          animate={{ opacity: isFadingOut ? 0 : 1 }}
          exit={{ opacity: 0 }}
          transition={{
            duration: isFadingOut ? 0.56 : 0.3,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="fixed inset-0 z-[120] flex cursor-pointer select-none items-center justify-center overflow-hidden"
          style={{
            background: meta.isSpark
              ? `radial-gradient(ellipse 75% 65% at 50% 42%, rgba(8, 72, 50, 0.78) 0%, rgba(7, 15, 13, 0.96) 56%, rgba(4, 7, 8, 0.99) 100%)`
              : `radial-gradient(ellipse 75% 65% at 50% 42%, ${accent}22 0%, rgba(6, 10, 18, 0.96) 54%, rgba(4, 6, 12, 0.99) 100%)`,
            backdropFilter: 'blur(14px)',
          }}
        >
          {/* Optional atmospheric preview image behind SI-Spark transitions */}
          {meta.isSpark && (
            <motion.img
              src="/doom-spark-bg.jpg"
              alt=""
              aria-hidden="true"
              initial={{ scale: 1.08, opacity: 0 }}
              animate={{ scale: 1.0, opacity: isFadingOut ? 0 : 0.28 }}
              transition={{ duration: 1.6, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
            />
          )}

          {/* Architectural drifting blueprint grid */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.985 }}
            animate={{ opacity: isFadingOut ? 0 : 0.34, scale: 1.02 }}
            transition={{ duration: 1.9, ease: 'easeOut' }}
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage: `linear-gradient(to right, ${accent}20 1px, transparent 1px), linear-gradient(to bottom, ${accent}20 1px, transparent 1px)`,
              backgroundSize: '64px 64px',
              maskImage: 'radial-gradient(ellipse 68% 60% at 50% 50%, black 15%, transparent 80%)',
              WebkitMaskImage:
                'radial-gradient(ellipse 68% 60% at 50% 50%, black 15%, transparent 80%)',
            }}
          />

          {/* Orbiting subtle luminous ring */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.82, rotate: -18 }}
            animate={{ opacity: isFadingOut ? 0 : 0.55, scale: 1.08, rotate: 24 }}
            transition={{ duration: 2.0, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute h-[420px] w-[420px] rounded-full sm:h-[540px] sm:w-[540px]"
            style={{
              border: `1px solid ${accent}28`,
              boxShadow: `0 0 90px -20px ${accent}38, inset 0 0 70px -28px ${secondary}28`,
            }}
          />

          {/* Precision second dashed telemetry ring */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, scale: 1.12, rotate: 14 }}
            animate={{ opacity: isFadingOut ? 0 : 0.28, scale: 0.96, rotate: -14 }}
            transition={{ duration: 2.0, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute h-[320px] w-[320px] rounded-full border border-dashed sm:h-[400px] sm:w-[400px]"
            style={{ borderColor: `${secondary}45` }}
          />

          {/* Fine horizontal precision light sweep */}
          <motion.div
            aria-hidden="true"
            initial={{ scaleX: 0, opacity: 0 }}
            animate={{ scaleX: isFadingOut ? 1.15 : 1, opacity: isFadingOut ? 0 : 0.6 }}
            transition={{ duration: 1.15, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute inset-x-0 top-1/2 h-px"
            style={{
              background: `linear-gradient(90deg, transparent 5%, ${accent}55 32%, ${secondary}70 50%, ${accent}55 68%, transparent 95%)`,
            }}
          />

          {/* Viewport chamfered corner brackets */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: isFadingOut ? 0 : 0.75, scale: 1 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute inset-6 sm:inset-10"
          >
            <span
              className="absolute left-0 top-0 h-6 w-6 border-l-2 border-t-2"
              style={{ borderColor: `${accent}80` }}
            />
            <span
              className="absolute right-0 top-0 h-6 w-6 border-r-2 border-t-2"
              style={{ borderColor: `${secondary}80` }}
            />
            <span
              className="absolute bottom-0 left-0 h-6 w-6 border-b-2 border-l-2"
              style={{ borderColor: `${secondary}80` }}
            />
            <span
              className="absolute bottom-0 right-0 h-6 w-6 border-b-2 border-r-2"
              style={{ borderColor: `${accent}80` }}
            />
            <span className="absolute left-8 top-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.26em] text-slate-400">
              {meta.code}
            </span>
            <span className="absolute right-8 top-0.5 hidden font-mono text-[10px] uppercase tracking-[0.22em] text-slate-400 sm:inline">
              SI-STUDIO · RYAD YAZIDI
            </span>
          </motion.div>

          {/* Center Editorial Lockup */}
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{
              opacity: isFadingOut ? 0 : 1,
              y: isFadingOut ? -10 : 0,
              scale: isFadingOut ? 1.015 : 1,
            }}
            transition={{ duration: isFadingOut ? 0.45 : 0.65, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 flex max-w-2xl flex-col items-center gap-4 px-6 text-center"
          >
            {/* Clean circular brand emblem (real studio asset, no helmet SVG) */}
            <motion.div
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.55, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
              className="relative flex h-16 w-16 items-center justify-center rounded-2xl border bg-[#060a12]/88 p-2.5 backdrop-blur-xl"
              style={{
                borderColor: `${accent}66`,
                boxShadow: `0 0 42px -8px ${accent}80, inset 0 1px 0 rgba(255,255,255,0.14)`,
              }}
            >
              <img
                src={meta.isSpark ? '/si-spark-crest.svg' : '/brand-logo.png'}
                alt="SI-STUDIO"
                className="h-full w-full object-contain"
              />
            </motion.div>

            {/* Eyebrow badge */}
            <motion.div
              initial={{ opacity: 0, letterSpacing: '0.36em' }}
              animate={{ opacity: 1, letterSpacing: '0.26em' }}
              transition={{ duration: 0.8, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
              className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1 font-mono text-[10px] font-semibold uppercase backdrop-blur-md"
              style={{
                borderColor: `${accent}44`,
                backgroundColor: 'rgba(6, 10, 16, 0.72)',
                color: secondary,
              }}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: accent, boxShadow: `0 0 10px ${accent}` }}
              />
              <span>{meta.eyebrow}</span>
            </motion.div>

            {/* Main crisp display title */}
            <motion.h2
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.72, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="font-display text-4xl font-bold tracking-[0.14em] text-white drop-shadow-[0_10px_34px_rgba(0,0,0,0.85)] sm:text-5xl md:text-6xl"
            >
              {meta.titleLead}
              <span
                style={{
                  backgroundImage: `linear-gradient(120deg, ${accent}, ${secondary})`,
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                }}
              >
                {meta.titleAccent}
              </span>
            </motion.h2>

            {/* Helpful descriptive subtitle */}
            <motion.p
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 0.92, y: 0 }}
              transition={{ duration: 0.65, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="max-w-xl text-xs font-medium leading-relaxed text-slate-300 sm:text-sm"
            >
              {meta.subtitle}
            </motion.p>

            {/* Smooth 2.0-second progress hairline */}
            <div className="mt-2 flex flex-col items-center gap-2">
              <div className="h-[2.5px] w-60 overflow-hidden rounded-full bg-white/10 sm:w-72">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: barDurationSec, ease: [0.25, 0.46, 0.45, 0.94] }}
                  className="h-full w-full origin-left rounded-full"
                  style={{
                    background: `linear-gradient(90deg, ${accent}, ${secondary}, #ffffff)`,
                    boxShadow: `0 0 14px ${accent}`,
                  }}
                />
              </div>
              <span className="font-mono text-[9.5px] tracking-[0.2em] text-slate-400/80">
                OUVERTURE DE L’ATELIER · CLIQUER OU ÉCHAP POUR PASSER
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
