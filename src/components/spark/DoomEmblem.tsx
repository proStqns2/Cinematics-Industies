import React from 'react';

interface DoomEmblemProps {
  size?: number;
  pulse?: boolean;
  className?: string;
}

/**
 * Original architectural metallic emblem for DOOM SPARK — DOOM INTELLIGENCE LAB.
 * Combines a faceted gunmetal sovereign visor, precision engineering compass marks,
 * antique-gold hairline framing (#A88A50), and a restrained emerald energy core (#087A50 / #20B879).
 */
export const DoomEmblem: React.FC<DoomEmblemProps> = ({
  size = 32,
  pulse = false,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="doom-steel" x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#AEB7C0" />
        <stop offset="45%" stopColor="#46515D" />
        <stop offset="100%" stopColor="#191F25" />
      </linearGradient>
      <linearGradient id="doom-gold" x1="12" y1="8" x2="52" y2="56" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#C9AD72" />
        <stop offset="50%" stopColor="#A88A50" />
        <stop offset="100%" stopColor="#715A36" />
      </linearGradient>
      <radialGradient id="doom-core" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#20B879" />
        <stop offset="60%" stopColor="#087A50" />
        <stop offset="100%" stopColor="#063C2C" stopOpacity="0" />
      </radialGradient>
    </defs>

    {/* Outer architectural octagon shield */}
    <polygon
      points="32,3 54,14 59,36 46,56 32,61 18,56 5,36 10,14"
      fill="#0B0F13"
      stroke="url(#doom-steel)"
      strokeWidth="2.2"
    />
    {/* Inner antique-gold hairline bezel */}
    <polygon
      points="32,7 50,16.5 54.5,35 43.5,52.5 32,56.5 20.5,52.5 9.5,35 14,16.5"
      fill="#101419"
      stroke="url(#doom-gold)"
      strokeWidth="0.9"
      strokeOpacity="0.8"
    />

    {/* Subtle engineering compass crosshairs */}
    <line x1="32" y1="7" x2="32" y2="14" stroke="#A88A50" strokeWidth="1" />
    <line x1="32" y1="50" x2="32" y2="56.5" stroke="#A88A50" strokeWidth="1" />
    <line x1="10" y1="32" x2="16" y2="32" stroke="#68737E" strokeWidth="1" />
    <line x1="48" y1="32" x2="54" y2="32" stroke="#68737E" strokeWidth="1" />

    {/* Abstract faceted metallic hood & sovereign brow chevron */}
    <path
      d="M17 22 L32 13 L47 22 L43 29 L32 23.5 L21 29 Z"
      fill="url(#doom-steel)"
      fillOpacity="0.92"
      stroke="#AEB7C0"
      strokeWidth="0.65"
    />

    {/* Ambient emerald glow */}
    <circle
      cx="32"
      cy="34"
      r={pulse ? 14 : 11}
      fill="url(#doom-core)"
      opacity={pulse ? 0.55 : 0.35}
    />

    {/* Twin geometric visor slits */}
    <polygon points="18,30.5 28.5,33 26.5,36 19.5,34" fill="#20B879" />
    <polygon points="46,30.5 35.5,33 37.5,36 44.5,34" fill="#20B879" />

    {/* Central emerald energy diamond core */}
    <polygon
      points="32,27 36,34 32,41 28,34"
      fill="#087A50"
      stroke="#20B879"
      strokeWidth="1.2"
    />
    <circle cx="32" cy="34" r="1.6" fill="#E6FFF4" />

    {/* Lower steel grille / jaw plate */}
    <path
      d="M21 41 L28 45 L36 45 L43 41 L40 49 L32 52 L24 49 Z"
      fill="#191F25"
      stroke="#68737E"
      strokeWidth="1"
    />
    <line x1="27.5" y1="45" x2="27.5" y2="50.5" stroke="#AEB7C0" strokeWidth="0.9" strokeOpacity="0.65" />
    <line x1="32" y1="45" x2="32" y2="51.8" stroke="#A88A50" strokeWidth="0.9" strokeOpacity="0.85" />
    <line x1="36.5" y1="45" x2="36.5" y2="50.5" stroke="#AEB7C0" strokeWidth="0.9" strokeOpacity="0.65" />
  </svg>
);
