import { useEffect, useState } from 'react';

/**
 * Phase 0 deployment canary.
 * Fetches /api/version and renders a discreet "build <sha>" marker so we can
 * prove (rule R1) which commit is actually served on preview AND production.
 * Non-blocking: if the endpoint is unreachable it simply renders nothing.
 */
export default function BuildBadge() {
  const [shortSha, setShortSha] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/v1/version')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d && d.shortSha && d.shortSha !== 'unknown') setShortSha(d.shortSha);
      })
      .catch(() => {
        /* silent: canary must never break the UI */
      });
    return () => {
      active = false;
    };
  }, []);

  if (!shortSha) return null;

  return (
    <div
      aria-hidden="true"
      title={`build ${shortSha}`}
      style={{
        position: 'fixed',
        left: 8,
        bottom: 6,
        zIndex: 9999,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: 10,
        lineHeight: 1.2,
        letterSpacing: '0.04em',
        color: 'rgba(150,160,170,0.5)',
        pointerEvents: 'none',
        userSelect: 'none',
      }}
    >
      build {shortSha}
    </div>
  );
}
