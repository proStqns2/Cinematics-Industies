/**
 * SI-STUDIO — Canari de déploiement (PROMPT TOTAL · Phase 0.5).
 * Expose SHA / branche / environnement / date pour prouver ce qui est servi en production.
 * Aucune donnée sensible. Vercel injecte VERCEL_GIT_COMMIT_SHA / VERCEL_GIT_COMMIT_REF / VERCEL_ENV.
 */
export default function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  const sha =
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.GIT_SHA ||
    process.env.NEXT_PUBLIC_GIT_SHA ||
    'unknown';
  const branch =
    process.env.VERCEL_GIT_COMMIT_REF ||
    process.env.VERCEL_GIT_BRANCH ||
    process.env.GIT_BRANCH ||
    'unknown';
  const environment =
    process.env.VERCEL_ENV ||
    (process.env.NODE_ENV === 'production' ? 'production' : 'development');

  res.status(200).json({
    ok: true,
    project: 'cinematics-industries',
    sha,
    branch,
    environment,
    deployedAt: new Date().toISOString(),
    // Garantie R1 : le canari prouve que le SHA servi correspond au commit déployé.
    endpoints: ['/api/version', '/api/v1/llm/providers', '/api/v1/llm/route'],
  });
}
