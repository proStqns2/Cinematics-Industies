import { useEffect, useState } from 'react';

/**
 * Canary (Phase 0) : repère discret prouvant le déploiement (R1).
 * Affiche le SHA du build en allant lire /api/version (repli /api/v1/version).
 * Aucune dépendance, aucun impact sur le layout (position fixe, non interactif).
 */
export function BuildBadge() {
  const [sha, setSha] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const read = (data: { sha?: string; shortSha?: string } | null) => {
      if (active && data) setSha(data.shortSha || data.sha || null);
    };
    fetch('/api/version')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(read)
      .catch(() => {
        fetch('/api/v1/version')
          .then((r) => (r.ok ? r.json() : Promise.reject()))
          .then(read)
          .catch(() => {});
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="pointer-events-none fixed bottom-1 right-2 z-[9999] select-none font-mono text-[10px] text-slate-500/70">
      build {sha ? sha.slice(0, 7) : '…'}
    </div>
  );
}
