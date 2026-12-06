import React from 'react';

const STUDIO_URL = process.env.NEXT_PUBLIC_STUDIO_URL || 'https://cinematics-industies.vercel.app';
const API_URL = process.env.SI_STUDIO_API_ORIGIN || 'http://127.0.0.1:8787';

async function fetchBackendStatus() {
  try {
    const res = await fetch(`${API_URL}/api/v1/health`, { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as {
      service: string;
      framework: string;
      isoJointCount: number;
      sysmlDiagrams: string[];
    };
  } catch {
    return null;
  }
}

export default async function PortalHomePage() {
  const health = await fetchBackendStatus();
  return (
    <main style={{ maxWidth: 960, margin: '0 auto', padding: '48px 24px' }}>
      <p style={{ color: '#00F5D4', fontFamily: 'monospace', fontSize: 12, letterSpacing: '0.18em' }}>
        CINEMATICS INDUSTRIES · OPTIONAL NEXT.JS 15 APP ROUTER PORTAL
      </p>
      <h1 style={{ fontSize: 36, fontWeight: 800, marginTop: 8 }}>
        SI-Studio V6 — Portail SSR &amp; Passerelle BFF
      </h1>
      <p style={{ color: '#94a3b8', lineHeight: 1.6 }}>
        Ce sous-projet Nx optionnel illustre l&apos;intégration SSR (SEO, pages de documentation publiques et proxy BFF{' '}
        <code>/api/v1/*</code>) connecté à l&apos;application interactive principale <strong>Vite 6 + React 19</strong> et
        au serveur <strong>Express 5</strong>.
      </p>
      <section
        style={{
          marginTop: 24,
          padding: 20,
          borderRadius: 16,
          border: '1px solid #1e293b',
          background: '#0b1222',
        }}
      >
        <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>État du serveur Express 5 ({API_URL})</h2>
        {health ? (
          <pre style={{ margin: 0, color: '#34d399', fontSize: 13 }}>
            {JSON.stringify(health, null, 2)}
          </pre>
        ) : (
          <p style={{ margin: 0, color: '#fbbf24', fontSize: 13 }}>
            Backend Express local non démarré. Lancez <code>npm run api:express</code> à la racine du dépôt.
          </p>
        )}
      </section>
      <p style={{ marginTop: 28 }}>
        <a
          href={STUDIO_URL}
          style={{
            display: 'inline-block',
            padding: '12px 22px',
            borderRadius: 12,
            background: '#00F5D4',
            color: '#041016',
            fontWeight: 800,
            textDecoration: 'none',
          }}
        >
          Ouvrir l&apos;atelier interactif SI-Studio →
        </a>
      </p>
    </main>
  );
}
