import React from 'react';

export type CreatorCharacter = 'ironman' | 'doom';

interface CreatorVideoButtonProps {
  character: CreatorCharacter;
  tooltip: string;
  label: string;
  configured: boolean;
  onClick: () => void;
  className?: string;
}

const STYLES: Record<
  CreatorCharacter,
  { ring: string; medallion: string; glow: string; text: string; tooltipBadge: string }
> = {
  ironman: {
    ring: 'hover:border-red-300/70',
    medallion: 'from-red-600/90 via-red-500/80 to-amber-400/70',
    glow: 'group-hover/btn:shadow-[0_0_34px_-2px_rgba(239,68,68,0.55)]',
    text: 'text-red-50',
    tooltipBadge: 'border-red-300/50 bg-red-950/70 text-red-100',
  },
  doom: {
    ring: 'hover:border-emerald-300/70',
    medallion: 'from-emerald-700/90 via-teal-800/80 to-slate-400/60',
    glow: 'group-hover/btn:shadow-[0_0_34px_-2px_rgba(16,185,129,0.5)]',
    text: 'text-emerald-50',
    tooltipBadge: 'border-emerald-300/50 bg-emerald-950/70 text-emerald-100',
  },
};

function CharacterIcon({ character }: { character: CreatorCharacter }) {
  if (character === 'ironman') {
    return (
      <svg viewBox="0 0 64 64" className="h-9 w-9" aria-hidden="true">
        <defs>
          <linearGradient id="im-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fde68a" />
            <stop offset="100%" stopColor="#ef4444" />
          </linearGradient>
        </defs>
        <path
          d="M32 6c12 0 20 8 20 22 0 9-5 14-9 18-3 3-4 6-4 11H25c0-5-1-8-4-11-4-4-9-9-9-18C12 14 20 6 32 6Z"
          fill="url(#im-grad)"
          stroke="#fca5a5"
          strokeWidth="1.5"
        />
        <path d="M24 28c0 5 2 9 8 9s8-4 8-9" fill="none" stroke="#22d3ee" strokeWidth="3" strokeLinecap="round" />
        <circle cx="24" cy="30" r="3.4" fill="#22d3ee" />
        <circle cx="40" cy="30" r="3.4" fill="#22d3ee" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 64" className="h-9 w-9" aria-hidden="true">
      <defs>
        <linearGradient id="doom-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="100%" stopColor="#0f3d2e" />
        </linearGradient>
      </defs>
      <path
        d="M32 5c11 0 19 7 19 19 0 8-3 12-3 18 0 6 2 9 2 14H14c0-5 2-8 2-14 0-6-3-10-3-18C13 12 21 5 32 5Z"
        fill="url(#doom-grad)"
        stroke="#6ee7b7"
        strokeWidth="1.5"
      />
      <path d="M22 30h20M22 38h20M32 26v18" stroke="#0b3b2c" strokeWidth="2" strokeLinecap="round" />
      <circle cx="32" cy="49" r="2.4" fill="#a7f3d0" />
    </svg>
  );
}

export const CreatorVideoButton: React.FC<CreatorVideoButtonProps> = ({
  character,
  tooltip,
  label,
  configured,
  onClick,
  className = '',
}) => {
  const s = STYLES[character];
  return (
    <div className={`group relative ${className}`}>
      <button
        type="button"
        onClick={onClick}
        aria-label={`Lire la vidéo ${label}`}
        className={`group/btn relative inline-flex items-center gap-3 rounded-2xl border border-white/20 bg-white/[0.06] px-4 py-3 backdrop-blur-md transition duration-300 hover:border-white/40 focus:outline-none focus:ring-2 focus:ring-amber-300 ${s.ring} ${s.glow} ${
          configured ? '' : 'opacity-70'
        }`}
      >
        <span
          className={`grid h-14 w-14 place-items-center rounded-xl bg-gradient-to-br ${s.medallion} shadow-inner`}
        >
          <CharacterIcon character={character} />
        </span>
        <span className="flex flex-col items-start leading-tight">
          <span className={`text-sm font-semibold ${s.text}`}>{label}</span>
          <span className="text-[10px] uppercase tracking-[0.18em] text-white/55">
            {configured ? 'Lire la cinématique' : 'À configurer'}
          </span>
        </span>
      </button>
      <span
        className={`pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border px-3 py-1 text-[10px] font-medium opacity-0 transition duration-200 group-hover:opacity-100 ${s.tooltipBadge}`}
      >
        {tooltip}
      </span>
    </div>
  );
};
