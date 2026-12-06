import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { SparkTransitionState } from './useSiStudioTheme';
import { DoomEmblem } from '../../components/spark/DoomEmblem';

interface SparkTransitionOverlayProps {
  transition: SparkTransitionState;
}

/**
 * Transition cinématique premium (~1 150 ms vers Doom Spark, ~620 ms retour SI-Spark) :
 * - Double volet métallique obsidienne / gunmetal qui s'ouvre
 * - Onde de balayage laser émeraude (#20B879) + liseré or antique (#A88A50)
 * - Emblème central Doom Core avec anneaux géométriques et texte de protocole
 * - `pointer-events-none` permanent : ne bloque jamais l'interaction utilisateur.
 */
export const SparkTransitionOverlay: React.FC<SparkTransitionOverlayProps> = ({ transition }) => {
  const isToDoom = transition.direction === 'to-spark';

  return (
    <AnimatePresence>
      {transition.active && (
        <motion.div
          key={`spark-tx-${transition.nonce}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[120] overflow-hidden select-none"
        >
          {isToDoom ? (
            <>
              {/* Upper metallic vault shutter */}
              <motion.div
                initial={{ y: '-100%' }}
                animate={{ y: ['-100%', '0%', '0%', '-100%'] }}
                transition={{
                  duration: 1.08,
                  times: [0, 0.24, 0.62, 1],
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="absolute inset-x-0 top-0 h-1/2 border-b border-[#A88A50]/65 bg-gradient-to-b from-[#06080a] via-[#0d1216] to-[#131a1f] shadow-[0_12px_45px_rgba(8,122,80,0.4)]"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(90deg, rgba(174,183,192,0.03) 0 1px, transparent 1px 48px), linear-gradient(180deg, #07090c 0%, #0f1419 85%, #192127 100%)',
                }}
              >
                <div className="absolute inset-x-0 bottom-0 h-[2px] bg-gradient-to-r from-transparent via-[#20B879] to-transparent" />
              </motion.div>

              {/* Lower metallic vault shutter */}
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: ['100%', '0%', '0%', '100%'] }}
                transition={{
                  duration: 1.08,
                  times: [0, 0.24, 0.62, 1],
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="absolute inset-x-0 bottom-0 h-1/2 border-t border-[#A88A50]/65 bg-gradient-to-t from-[#06080a] via-[#0d1216] to-[#131a1f] shadow-[0_-12px_45px_rgba(8,122,80,0.4)]"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(90deg, rgba(174,183,192,0.03) 0 1px, transparent 1px 48px), linear-gradient(0deg, #07090c 0%, #0f1419 85%, #192127 100%)',
                }}
              >
                <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#20B879] to-transparent" />
              </motion.div>

              {/* Radial emerald energy pulse */}
              <motion.div
                initial={{ opacity: 0, scale: 0.55 }}
                animate={{ opacity: [0, 0.9, 0.75, 0], scale: [0.55, 1.05, 1.35, 1.85] }}
                transition={{ duration: 1.05, ease: 'easeOut' }}
                className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(32,184,121,0.28)_0%,rgba(8,122,80,0.14)_34%,transparent_66%)]"
              />

              {/* Horizontal laser sweep */}
              <motion.div
                initial={{ x: '-45vw', opacity: 0 }}
                animate={{ x: '115vw', opacity: [0, 0.85, 0] }}
                transition={{ duration: 0.78, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="absolute inset-y-0 w-[26vw] -skew-x-12 bg-gradient-to-r from-transparent via-[#20B879]/28 to-transparent blur-xl"
              />

              {/* Center DOOM CORE emblem lockup */}
              <div className="absolute inset-0 flex items-center justify-center">
                <motion.div
                  initial={{ scale: 0.76, opacity: 0 }}
                  animate={{
                    scale: [0.76, 1.04, 1, 1.12],
                    opacity: [0, 1, 1, 0],
                  }}
                  transition={{
                    duration: 1.04,
                    times: [0, 0.26, 0.68, 1],
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="relative flex flex-col items-center gap-3 px-8 py-6"
                >
                  {/* Rotating geometric brass/emerald telemetry rings */}
                  <motion.div
                    initial={{ rotate: 0, scale: 0.7 }}
                    animate={{ rotate: 90, scale: 1.25 }}
                    transition={{ duration: 1.05, ease: 'easeOut' }}
                    className="absolute h-44 w-44 rounded-full border border-[#A88A50]/45"
                  />
                  <motion.div
                    initial={{ rotate: 0, scale: 0.85 }}
                    animate={{ rotate: -110, scale: 1.48 }}
                    transition={{ duration: 1.05, ease: 'easeOut' }}
                    className="absolute h-44 w-44 rounded-full border border-dashed border-[#20B879]/45"
                  />

                  <div className="relative rounded-2xl border border-[#A88A50]/60 bg-[#080A0D]/95 p-3.5 shadow-[0_0_50px_-6px_rgba(32,184,121,0.75)]">
                    <DoomEmblem size={58} pulse />
                  </div>

                  <div className="relative text-center">
                    <div className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.38em] text-[#A88A50]">
                      PROTOCOL 0xD00M // CLEARANCE GRANTED
                    </div>
                    <div className="mt-1 font-display text-2xl font-bold tracking-[0.16em] text-[#E6EDF3] sm:text-3xl">
                      DOOM <span className="text-[#20B879]">SPARK</span>
                    </div>
                    <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.26em] text-[#AEB7C0]">
                      DOOM INTELLIGENCE LAB · MODE PREMIUM
                    </div>
                  </div>
                </motion.div>
              </div>
            </>
          ) : (
            /* Smooth crisp return to SI-Spark standard engineering blueprint */
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: [0, 0.72, 0] }}
                transition={{ duration: 0.56, ease: 'easeInOut' }}
                className="absolute inset-0 bg-[radial-gradient(circle_at_50%_48%,rgba(0,245,212,0.22)_0%,rgba(8,12,22,0.72)_58%,rgba(5,8,16,0.9)_100%)]"
              />
              <motion.div
                initial={{ x: '110vw', opacity: 0 }}
                animate={{ x: '-35vw', opacity: [0, 0.8, 0] }}
                transition={{ duration: 0.52, ease: 'easeOut' }}
                className="absolute inset-y-0 w-[28vw] skew-x-12 bg-gradient-to-r from-transparent via-[#00F5D4]/30 to-transparent blur-xl"
              />
              <div className="absolute inset-0 flex items-center justify-center">
                <motion.div
                  initial={{ scale: 0.9, opacity: 0 }}
                  animate={{ scale: [0.9, 1, 1.06], opacity: [0, 1, 0] }}
                  transition={{ duration: 0.56 }}
                  className="rounded-xl border border-[#00F5D4]/55 bg-[#070d19]/92 px-5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.26em] text-[#00F5D4] shadow-[0_0_32px_rgba(0,245,212,0.45)] backdrop-blur-md"
                >
                  ◈ SI-SPARK · MODE INGÉNIERIE STANDARD
                </motion.div>
              </div>
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
