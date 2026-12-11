import React from 'react';

interface BrandCommandEmblemProps {
  compact?: boolean;
  doom?: boolean;
}

export const BrandCommandEmblem: React.FC<BrandCommandEmblemProps> = ({ compact = false, doom = false }) => (
  <div className="group flex shrink-0 items-center gap-2.5 text-left">
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden border backdrop-blur-md ${
        compact ? 'h-11 w-11 rounded-xl' : 'h-12 w-12 rounded-[15px]'
      } ${doom ? 'border-emerald-400/55 bg-[#061812]' : 'border-cyan-400/50 bg-[linear-gradient(135deg,rgba(56,189,248,.18),rgba(245,158,11,.08),rgba(7,14,28,.92))]'} shadow-[0_0_24px_-8px_rgba(56,189,248,.75)]`}
      style={{ clipPath: 'polygon(18% 0,82% 0,100% 18%,100% 82%,82% 100%,18% 100%,0 82%,0 18%)' }}
    >
      <svg viewBox="0 0 64 64" aria-label="Embleme SI-STUDIO RS" className="h-[82%] w-[82%] transition-transform duration-500 group-hover:rotate-6">
        <circle cx="32" cy="32" r="24" fill="none" stroke="#38bdf8" strokeWidth="2" strokeDasharray="3 3" />
        <circle cx="32" cy="32" r="17" fill="none" stroke="#f59e0b" strokeWidth="1.5" />
        <path d="M32 7V57M7 32H57" stroke="#38bdf8" strokeWidth=".8" opacity=".7" />
        <text x="32" y="8" textAnchor="middle" fill="#7dd3fc" fontSize="4" fontFamily="monospace">Z</text>
        <text x="56" y="31" textAnchor="middle" fill="#7dd3fc" fontSize="4" fontFamily="monospace">X</text>
        <text x="8" y="31" textAnchor="middle" fill="#7dd3fc" fontSize="4" fontFamily="monospace">Y</text>
        <path d="M32 12L45 32L32 52L19 32Z" fill="none" stroke="#e2e8f0" strokeWidth="2" />
        <text x="32" y="36" textAnchor="middle" fill="#f8fafc" fontSize="10" fontFamily="monospace" fontWeight="700">RS</text>
        <circle cx="32" cy="32" r="2.5" fill="#10b981" />
      </svg>
    </div>
    <div className="flex min-w-0 flex-col leading-none">
      <div className="flex items-center gap-1.5 whitespace-nowrap font-display text-[15px] font-black tracking-[0.14em] text-white">
        SI-STUDIO
        <span className="rounded border border-cyan-300/35 bg-cyan-400/10 px-1.5 py-0.5 font-mono text-[8px] tracking-[0.12em] text-cyan-100">V10 CORE</span>
      </div>
      {!compact && (
        <div className="mt-1.5 flex items-center gap-2 whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-400/95">
          <span>INGENIERIE PAR RYAD YAZIDI</span>
          <span className="inline-flex items-center gap-1 font-mono text-[8.5px] tracking-wider text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,.9)]" />
            ENGINE READY
          </span>
        </div>
      )}
    </div>
  </div>
);
