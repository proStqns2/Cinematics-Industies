import { useState } from 'react';
import { APP_VERSION, BUILD_DATE, CHANGELOG } from '../config/version';

/**
 * Badge de version (Règle 3) : visible en bas à gauche, ouvre le journal « Nouveautés ».
 * Le SHA de build est injecté par Vercel via VITE_GIT_SHA si présent.
 */
export function VersionBadge() {
  const [open, setOpen] = useState(false);
  const env = import.meta.env as Record<string, string | undefined>;
  const sha = env['VITE_GIT_SHA'] ?? '';
  const buildLabel = sha ? sha.slice(0, 7) : BUILD_DATE;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Nouveautés / à propos"
        className="fixed bottom-3 left-3 z-chrome inline-flex items-center gap-2 rounded-lg border border-cyan-400/30 bg-[#0A1020]/90 px-2.5 py-1.5 font-mono text-[10.5px] tracking-wide text-cyan-200/90 shadow-[0_0_18px_-6px_rgba(0,229,255,0.5)] backdrop-blur transition hover:border-cyan-300/70 hover:text-cyan-100 focus:outline-none focus:ring-2 focus:ring-cyan-300/60"
      >
        <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#2BFF88] shadow-[0_0_8px_#2BFF88]" />
        v{APP_VERSION} · build {buildLabel}
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Nouveautés"
          className="fixed inset-0 z-modal flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <div
            className="max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-cyan-400/25 bg-[#0A1020] p-6 shadow-[0_30px_120px_-30px_rgba(0,0,0,0.9)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">Nouveautés</h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:border-cyan-300/60 hover:text-white"
              >
                Fermer
              </button>
            </div>
            <div className="mt-4 space-y-5">
              {CHANGELOG.map((entry) => (
                <div key={entry.version}>
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-xs font-semibold text-cyan-300">v{entry.version}</span>
                    <span className="font-mono text-[10px] text-slate-500">{entry.date}</span>
                  </div>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-300">
                    {entry.items.map((it, i) => (
                      <li key={i}>{it}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
