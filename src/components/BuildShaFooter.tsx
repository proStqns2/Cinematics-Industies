/* ============================================================================
 * SI-STUDIO — PIED DE PAGE « BUILD SHA »
 * Affiche le SHA du commit servi (Section 6 du cahier des charges) afin de
 * prouver en production ce qui est déployé. Valeur injectée à la compilation
 * via `import.meta.env.VITE_GIT_SHA` (vite.config.ts).
 * Développement de RYAD YAZIDI.
 * ========================================================================== */
import { useEffect, useState } from 'react';

interface VersionInfo {
  sha: string;
  branch: string;
  environment: string;
}

export function BuildShaFooter() {
  const buildSha = import.meta.env.VITE_GIT_SHA ?? 'unknown';
  const [remote, setRemote] = useState<VersionInfo | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Interroge le canari /api/version (vercel.json) pour confronter le SHA local au SHA servi.
    fetch('/api/version')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.sha) {
          setRemote({
            sha: String(data.sha),
            branch: String(data.branch ?? 'unknown'),
            environment: String(data.environment ?? 'unknown'),
          });
        }
      })
      .catch(() => {
        /* silencieux : le canari n'est pas disponible hors Vercel */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const match = remote ? buildSha === remote.sha || remote.sha === 'unknown' : true;

  return (
    <footer className="pointer-events-none fixed bottom-2 right-2 z-50 hidden font-mono text-[10px] text-white/45 select-none sm:block">
      <span className="rounded-md border border-white/10 bg-black/55 px-2 py-1 backdrop-blur">
        SI-STUDIO · build{' '}
        <span className={match ? 'text-emerald-300/80' : 'text-amber-300/80'}>{buildSha}</span>
        {remote && remote.sha !== 'unknown' && (
          <>
            {' · '}
            <span title={`branche ${remote.branch} · ${remote.environment}`}>srv {remote.sha.slice(0, 7)}</span>
          </>
        )}
      </span>
    </footer>
  );
}
