import React from 'react';

const STUDIO_URL = process.env.NEXT_PUBLIC_STUDIO_URL || 'https://cinematics-industies.vercel.app';
const API_URL = (process.env.SI_STUDIO_API_ORIGIN || process.env.NEXT_PUBLIC_API_ORIGIN || 'https://cinematics-industies.vercel.app').replace(/\/$/, '');

async function fetchPortalStatus() {
  const [health, providers, pyspark] = await Promise.all([
    fetch(`${API_URL}/api/v1/health`, { cache: 'no-store' }).then((res) => res.ok ? res.json() : null).catch(() => null),
    fetch(`${API_URL}/api/v1/llm/providers`, { cache: 'no-store' }).then((res) => res.ok ? res.json() : null).catch(() => null),
    fetch(`${API_URL}/api/v1/pyspark/health`, { cache: 'no-store' }).then((res) => res.ok ? res.json() : null).catch(() => null),
  ]);
  return { health, providers, pyspark };
}

export default async function PortalHomePage() {
  const { health, providers, pyspark } = await fetchPortalStatus();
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
          <div style={{ color: '#cbd5e1', fontSize: 13, lineHeight: 1.7 }}>
            <p style={{ margin: '0 0 8px', color: '#34d399' }}>
              Express joignable · {health.framework || 'API SI-Studio'} · {health.isoJointCount ?? '—'} liaisons ISO · SysML {health.sysmlDiagrams?.length ?? '—'} diagrammes
            </p>
            <p style={{ margin: 0, color: providers?.configuredCount > 0 ? '#34d399' : '#fbbf24' }}>
              Fournisseurs IA serveur : {providers?.configuredCount ?? 0}/{providers?.totalProviders ?? '—'} configurés
            </p>
            <p style={{ margin: '4px 0 0', color: pyspark?.active ? '#34d399' : '#fbbf24' }}>
              PySpark Python : {pyspark?.active ? `actif${pyspark.sparkVersion ? ` · ${pyspark.sparkVersion}` : ''}` : 'non confirmé actif'} — notebooks UI en simulateur TypeScript tant qu&apos;un service Spark n&apos;est pas connecté
            </p>
          </div>
        ) : (
          <p style={{ margin: 0, color: '#fbbf24', fontSize: 13 }}>
            API SI-Studio inaccessible à {API_URL}. Configurez <code>SI_STUDIO_API_ORIGIN</code> pour pointer vers le backend de ce déploiement.
          </p>
        )}
      </section>
      <p style={{ marginTop: 28, color: '#94a3b8', fontSize: 13, lineHeight: 1.6 }}>
        Cette page Next.js est le portail SSR compagnon; l&apos;atelier interactif reste l&apos;application Vite existante. Les deux partagent le backend versionné, sans dupliquer ni remplacer l&apos;application SI.
      </p>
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
