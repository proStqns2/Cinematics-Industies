import React from 'react';
import type { SparkTransitionState } from './useSiStudioTheme';

interface SparkTransitionOverlayProps {
  transition: SparkTransitionState;
}

/**
 * Animation de transition ultra-rapide (680 ms, pointer-events: none)
 * déclenchée au clic sur `SI-SPARK` ou lors du retour au thème `SI-Studio` :
 *  - flash radial d'étincelle (braise/ambre/émeraude ou cyan blueprint)
 *  - onde de balayage horizontale lumineuse
 *  - anneau d'impulsion énergétique central + badge furtif
 */
export const SparkTransitionOverlay: React.FC<SparkTransitionOverlayProps> = ({ transition }) => {
  if (!transition.active) return null;

  const isToSpark = transition.direction === 'to-spark';

  return (
    <div
      key={transition.nonce}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[95] overflow-hidden select-none"
    >
      {/* 1. Impulsion flash radiale */}
      <div
        className={`absolute inset-0 si-spark-flash ${
          isToSpark
            ? 'bg-[radial-gradient(circle_at_50%_45%,rgba(255,107,43,0.42)_0%,rgba(251,191,36,0.22)_32%,rgba(52,245,132,0.12)_56%,transparent_78%)]'
            : 'bg-[radial-gradient(circle_at_50%_45%,rgba(0,245,212,0.34)_0%,rgba(56,189,248,0.18)_38%,transparent_75%)]'
        }`}
      />

      {/* 2. Onde de balayage énergétique */}
      <div
        className={`si-spark-sweep absolute inset-y-0 w-[44vw] -skew-x-12 blur-md ${
          isToSpark
            ? 'bg-gradient-to-r from-transparent via-amber-400/55 to-transparent'
            : 'bg-gradient-to-r from-transparent via-[#00F5D4]/45 to-transparent'
        }`}
      />

      {/* 3. Onde circulaire d'impact + label furtif */}
      <div className="absolute inset-0 flex items-center justify-center">
        <div
          className={`si-spark-ring h-36 w-36 rounded-full border-2 ${
            isToSpark
              ? 'border-orange-400 shadow-[0_0_48px_rgba(255,107,43,0.85)]'
              : 'border-[#00F5D4] shadow-[0_0_42px_rgba(0,245,212,0.75)]'
          }`}
        />
        <div
          className={`si-spark-badge absolute rounded-2xl border px-4 py-1.5 font-mono text-[11px] font-black uppercase tracking-[0.22em] backdrop-blur-md ${
            isToSpark
              ? 'border-amber-400/75 bg-[#190905]/85 text-amber-200 shadow-[0_0_32px_rgba(255,94,26,0.7)]'
              : 'border-cyan-400/70 bg-[#04101d]/85 text-[#00F5D4] shadow-[0_0_28px_rgba(0,245,212,0.6)]'
          }`}
        >
          {isToSpark
            ? '⚡ SI-SPARK ACTIVÉ · MODE DOOM & AGENTS'
            : '◈ THÈME SI-STUDIO STANDARD'}
        </div>
      </div>
    </div>
  );
};
