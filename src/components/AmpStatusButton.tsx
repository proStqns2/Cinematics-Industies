import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Cpu, GitCommitHorizontal, Server, Zap, X, Activity } from 'lucide-react';

/**
 * P2 · Bouton « AMP » (PO : « petit bouton AMP en haut, à côté du nom du site,
 * contient une animation d'entrée 'Doom' suivie du statut technique du site »).
 *
 * Rend un bouton discret dans le header. Au clic : intro style « Doom spark »
 * (boot animé, scanlines) puis le STATUT TECHNIQUE DU SITE, lu en direct sur le
 * canari de déploiement `/api/v1/version` (P0). Aucune valeur codée en dur (R4) :
 * si le canari est injoignable, on affiche « statut indisponible ».
 *
 * Résilient : ne casse jamais le header (fetch en échec = état d'erreur, pas de crash).
 */
interface VersionInfo {
  ok?: boolean;
  service?: string;
  sha?: string;
  shortSha?: string;
  branch?: string;
  environment?: string;
  deploymentId?: string | null;
  buildDate?: string;
}

const BOOT_LINES = [
  'SI-STUDIO OS  v1.0',
  'INIT noyau de ingénierie...',
  'CHARGE statut technique...',
  'LIAISON canari /api/v1/version...',
];

function DoomIntro({ reduced }: { reduced: boolean }) {
  if (reduced) return null;
  return (
    <div className="relative overflow-hidden px-4 py-5">
      {/* scanline overlay */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-25"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(32,184,121,0.18) 0px, rgba(32,184,121,0.18) 1px, transparent 1px, transparent 3px)',
        }}
      />
      <div className="relative font-mono text-[11px] leading-relaxed text-emerald-300/90">
        {BOOT_LINES.map((line, i) => (
          <motion.div
            key={line}
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.12 * i, duration: 0.18 }}
            className="flex items-center gap-2"
          >
            <span className="text-emerald-500">›</span>
            {line}
          </motion.div>
        ))}
        <motion.div
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ delay: 0.55, duration: 0.5 }}
          className="mt-3 h-px origin-left bg-gradient-to-r from-emerald-400/80 to-transparent"
        />
      </div>
    </div>
  );
}

function StatusRow({
  icon,
  label,
  value,
  mono = true,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-[#303943]/50 py-2 last:border-0">
      <span className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-wide text-slate-400">
        {icon}
        {label}
      </span>
      <span
        className={`max-w-[60%] text-right text-[11px] text-slate-100 ${mono ? 'font-mono' : ''}`}
      >
        {value}
      </span>
    </div>
  );
}

export default function AmpStatusButton() {
  const [open, setOpen] = useState(false);
  const [booting, setBooting] = useState(true);
  const [info, setInfo] = useState<VersionInfo | null>(null);
  const [error, setError] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setBooting(true);
    setError(false);
    setInfo(null);
    fetch('/api/v1/version')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('bad status'))))
      .then((d: VersionInfo) => {
        if (active) setInfo(d);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) {
          const delay = reduced ? 0 : 1200;
          window.setTimeout(() => active && setBooting(false), delay);
        }
      });
    return () => {
      active = false;
    };
  }, [open, reduced]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Statut technique du site (AMP)"
        title="Statut technique du site"
        aria-expanded={open}
        className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 font-mono text-[10px] font-bold tracking-[0.18em] transition focus:outline-none focus:ring-1 ${
          open
            ? 'bg-amber-300/15 text-amber-100 ring-amber-300/70'
            : 'text-amber-200/80 hover:bg-amber-300/10 hover:text-amber-100'
        }`}
      >
        <Zap className="h-3 w-3" strokeWidth={2} />
        AMP
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            className="absolute left-0 top-9 z-50 w-80 overflow-hidden rounded-xl border border-[#303943] bg-[#0a0f14]/95 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.9)] backdrop-blur-md"
          >
            <div className="flex items-center justify-between border-b border-[#303943]/70 bg-[#101419] px-4 py-2">
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-amber-200/90">
                Statut technique
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Fermer"
                className="text-slate-400 transition hover:text-slate-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {booting ? (
              <DoomIntro reduced={!!reduced} />
            ) : error ? (
              <div className="px-4 py-5 font-mono text-[11px] text-amber-300/80">
                Statut indisponible — canari <code>/api/v1/version</code> injoignable.
              </div>
            ) : (
              <div className="px-4 py-2">
                <StatusRow
                  icon={<Server className="h-3 w-3" />}
                  label="Service"
                  value={info?.service ?? '—'}
                />
                <StatusRow
                  icon={<GitCommitHorizontal className="h-3 w-3" />}
                  label="Build"
                  value={
                    <span title={info?.sha}>
                      {info?.shortSha ?? '—'}
                      {info?.sha && info.sha !== 'unknown' ? ` (${info.sha.slice(0, 7)})` : ''}
                    </span>
                  }
                />
                <StatusRow
                  icon={<Cpu className="h-3 w-3" />}
                  label="Branche"
                  value={info?.branch ?? '—'}
                />
                <StatusRow
                  icon={<Activity className="h-3 w-3" />}
                  label="Environnement"
                  value={info?.environment ?? '—'}
                />
                <StatusRow
                  icon={<Server className="h-3 w-3" />}
                  label="Déploiement"
                  value={info?.deploymentId ? info.deploymentId.slice(0, 12) : 'local'}
                  mono={false}
                />
                <StatusRow
                  icon={<Zap className="h-3 w-3" />}
                  label="Build le"
                  value={
                    info?.buildDate
                      ? new Date(info.buildDate).toLocaleString('fr-FR')
                      : '—'
                  }
                  mono={false}
                />
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
