import React, { useState } from 'react';
import { Play } from 'lucide-react';
import { SHARED_INTRO_VIDEO, type VideoSource } from '../config/creatorVideos';

interface CreatorVideoSplitOrbProps {
  ironmanSource: VideoSource;
  doomSource: VideoSource;
  ironmanPoster?: string;
  doomPoster?: string;
  onSelect: (character: 'ironman' | 'doom') => void;
  className?: string;
}

/**
 * Orb circulaire unifié (PROMPT TOTAL · refonte DeveloperPage) : les deux boutons
 * Iron Man / Dr. Doom fusionnés en UN cercle divisé en deux hémisphères, chacun
 * contenant SA vidéo (ou son affiche). Cliquer un hémisphère ouvre l'overlay dédié.
 * Repli automatique sur la cinématique partagée MMM si l'URL configurée échoue.
 */
export const CreatorVideoSplitOrb: React.FC<CreatorVideoSplitOrbProps> = ({
  ironmanSource,
  doomSource,
  ironmanPoster = '/images/creator-ironman-1111-poster.jpg',
  doomPoster = '/images/creator-doom-2222-poster.jpg',
  onSelect,
  className = '',
}) => {
  const [ironmanVideo, setIronmanVideo] = useState(
    ironmanSource.type === 'direct' ? ironmanSource.url : undefined
  );
  const [doomVideo, setDoomVideo] = useState(doomSource.type === 'direct' ? doomSource.url : undefined);

  return (
    <div className={`group/orb relative ${className}`}>
      <div className="relative h-44 w-44 overflow-hidden rounded-full border border-white/25 bg-[#0a0f0e] shadow-[0_0_70px_-14px_rgba(251,191,36,0.4)] transition duration-500 group-hover/orb:shadow-[0_0_90px_-10px_rgba(251,191,36,0.55)] sm:h-52 sm:w-52">
        {/* Hémisphère gauche — Iron Man 1111 */}
        <button
          type="button"
          onClick={() => onSelect('ironman')}
          aria-label="Lire la cinématique Iron Man 1111"
          className="absolute inset-y-0 left-0 z-10 w-1/2 overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
        >
          {ironmanVideo ? (
            <video
              src={ironmanVideo}
              poster={ironmanPoster}
              muted
              loop
              playsInline
              autoPlay
              preload="metadata"
              onError={() => setIronmanVideo(SHARED_INTRO_VIDEO)}
              className="h-full w-full object-cover object-left opacity-90 transition duration-500 group-hover/orb:opacity-100"
            />
          ) : (
            <img src={ironmanPoster} alt="" className="h-full w-full object-cover object-left opacity-90" />
          )}
          <span className="pointer-events-none absolute inset-0 bg-gradient-to-r from-red-950/45 via-red-900/15 to-transparent" />
        </button>

        {/* Hémisphère droit — Dr. Doom 2222 */}
        <button
          type="button"
          onClick={() => onSelect('doom')}
          aria-label="Lire la cinématique Dr. Doom 2222"
          className="absolute inset-y-0 right-0 z-10 w-1/2 overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
        >
          {doomVideo ? (
            <video
              src={doomVideo}
              poster={doomPoster}
              muted
              loop
              playsInline
              autoPlay
              preload="metadata"
              onError={() => setDoomVideo(SHARED_INTRO_VIDEO)}
              className="h-full w-full object-cover object-right opacity-90 transition duration-500 group-hover/orb:opacity-100"
            />
          ) : (
            <img src={doomPoster} alt="" className="h-full w-full object-cover object-right opacity-90" />
          )}
          <span className="pointer-events-none absolute inset-0 bg-gradient-to-l from-emerald-950/45 via-emerald-900/15 to-transparent" />
        </button>

        {/* Suture centrale + glyphe lecture */}
        <div className="pointer-events-none absolute left-1/2 top-0 z-20 h-full w-px -translate-x-1/2 bg-gradient-to-b from-transparent via-amber-100/70 to-transparent" />
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-20 grid h-10 w-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-amber-100/60 bg-black/45 backdrop-blur">
          <Play className="h-4 w-4 translate-x-[1px] text-amber-100" fill="currentColor" />
        </div>

        {/* Étiquettes */}
        <span className="pointer-events-none absolute bottom-2 left-2 z-20 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-red-100">
          1111
        </span>
        <span className="pointer-events-none absolute bottom-2 right-2 z-20 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-100">
          2222
        </span>
      </div>
    </div>
  );
};
