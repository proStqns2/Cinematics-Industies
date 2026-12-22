import { useEffect, useRef, useState } from 'react';

type Status = 'checking' | 'online' | 'degraded' | 'offline';

/**
 * Filet de non-régression (PROMPT TOTAL · Phase 1) : sonde réellement les canaris
 * serveur /api/v1/health et /api/version. Affiche un bandeau non bloquant si le
 * backend est injoignable — utile pour distinguer « client OK / serveur down ».
 * Réel : effectue de vraies requêtes périodiques, n'est pas décoratif.
 */
export function SystemStatusBanner() {
  const [status, setStatus] = useState<Status>('checking');
  const [detail, setDetail] = useState<string>('');
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    let active = true;

    const probe = async () => {
      try {
        const [health, version] = await Promise.all([
          fetch('/api/v1/health', { cache: 'no-store' }),
          fetch('/api/version', { cache: 'no-store' }),
        ]);
        if (!active) return;
        const healthOk = health.ok;
        const versionOk = version.ok;
        if (healthOk && versionOk) {
          setStatus('online');
          setDetail('');
        } else if (healthOk || versionOk) {
          setStatus('degraded');
          setDetail('Un des canaris est indisponible.');
        } else {
          setStatus('offline');
          setDetail('Backend injoignable.');
        }
      } catch {
        if (!active) return;
        setStatus('offline');
        setDetail('Backend injoignable (réseau).');
      }
    };

    probe();
    timer.current = setInterval(probe, 60_000);
    return () => {
      active = false;
      if (timer.current) clearInterval(timer.current);
    };
  }, []);

  if (status === 'online') return null;

  const palette =
    status === 'checking'
      ? { bg: 'rgba(30,41,59,0.92)', fg: '#cbd5e1', label: 'Vérification du système…' }
      : status === 'degraded'
        ? { bg: 'rgba(120,53,15,0.94)', fg: '#fde68a', label: 'Backend dégradé' }
        : { bg: 'rgba(127,29,29,0.95)', fg: '#fecaca', label: 'Backend hors-ligne' };

  return (
    <div
      role="status"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 'var(--z-toast)',
        background: palette.bg,
        color: palette.fg,
        fontFamily: 'ui-monospace, monospace',
        fontSize: 12,
        padding: '6px 12px',
        textAlign: 'center',
        backdropFilter: 'blur(4px)',
      }}
    >
      ⚠ {palette.label}
      {detail ? ` — ${detail}` : ''} (si persistent, rechargez la page)
    </div>
  );
}
