import { useEffect, useState } from 'react';

type Probe = { service: string; configured: boolean; message?: string; statusCode?: number | null };

/**
 * Indicateur d'état du BACKEND (Express/Node) + clés API serveur (Règle 1/2).
 * Sonde le canari /api/version (alias Express local + rewrite Vercel serverless
 * — le même createExpressApp tourne des deux côtés) puis /api/gemini et
 * /api/arena, zéro exposition de clé, état réel affiché.
 */
export function ApiStatusPill() {
  const [probes, setProbes] = useState<Probe[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const out: Probe[] = [];
      // 1) Backend Express/Node : canari /api/version (présent en local et sur Vercel).
      try {
        const r = await fetch('/api/version', { cache: 'no-store' });
        const j = (await r.json()) as { ok?: boolean; sha?: string; branch?: string };
        out.push({
          service: 'express',
          configured: r.ok && j.ok !== false,
          message: r.ok
            ? `Express 5 · ${j.branch ?? 'main'} @ ${(j.sha ?? 'unknown').slice(0, 7)}`
            : `HTTP ${r.status}`,
          statusCode: r.status,
        });
      } catch {
        out.push({ service: 'express', configured: false, message: 'Backend Express injoignable' });
      }
      // 2) Clés API serveur (zéro exposition).
      for (const svc of ['gemini', 'arena']) {
        try {
          const r = await fetch(`/api/${svc}`, { cache: 'no-store' });
          const j = (await r.json()) as Partial<Probe>;
          out.push({ service: svc, configured: Boolean(j.configured), message: j.message, statusCode: j.statusCode });
        } catch {
          out.push({ service: svc, configured: false, message: 'Route indisponible' });
        }
      }
      if (alive) setProbes(out);
    })();
    return () => { alive = false; };
  }, []);

  if (probes.length === 0) return null;
  // 3 états : ok (vert) · unset (ambre — pas une erreur) · fail (rouge, vraie panne).
  const stateOf = (p: Probe): 'ok' | 'unset' | 'fail' => {
    if (p.message === 'Backend Express injoignable' || p.message === 'Route indisponible') return 'fail';
    if (p.statusCode != null && p.statusCode >= 400) return 'fail';
    return p.configured ? 'ok' : 'unset';
  };
  const dotClass = (s: 'ok' | 'unset' | 'fail') =>
    s === 'ok'
      ? 'bg-[#2BFF88] shadow-[0_0_8px_#2BFF88]'
      : s === 'unset'
        ? 'bg-[#FFB020] shadow-[0_0_8px_#FFB020]'
        : 'bg-[#FF4D5E] shadow-[0_0_8px_#FF4D5E]';
  return (
    <div className="fixed bottom-3 left-1/2 z-chrome -translate-x-1/2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-lg border border-cyan-400/25 bg-[#0A1020]/90 px-2.5 py-1.5 font-mono text-[10.5px] text-slate-300 shadow backdrop-blur transition hover:border-cyan-300/60"
        title="Backend Express + clés API serveur"
      >
        {probes.map((p) => (
          <span key={p.service} className="inline-flex items-center gap-1">
            <span className={`inline-block h-1.5 w-1.5 rounded-full ${dotClass(stateOf(p))}`} />
            {p.service}
          </span>
        ))}
      </button>
      {open && (
        <div className="absolute bottom-10 left-1/2 w-72 -translate-x-1/2 rounded-xl border border-cyan-400/25 bg-[#0A1020] p-3 text-left text-xs shadow-xl">
          {probes.map((p) => (
            <div key={p.service} className="mb-2 last:mb-0">
              <div className="flex items-center gap-2 font-semibold text-slate-100">
                <span className={`inline-block h-2 w-2 rounded-full ${stateOf(p) === 'ok' ? 'bg-[#2BFF88]' : stateOf(p) === 'unset' ? 'bg-[#FFB020]' : 'bg-[#FF4D5E]'}`} />
                {p.service.toUpperCase()} — {stateOf(p) === 'ok' ? 'configurée' : stateOf(p) === 'unset' ? 'non configuré' : 'erreur'}
              </div>
              {p.message && <p className="mt-1 text-[11px] leading-5 text-slate-400">{p.message}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
