/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  // Règle d'or (R4) : pas de dépendances orphelines, pas de cycles hors 'src/labs'.
  forbidden: [
    {
      name: 'no-circular',
      severity: 'warn',
      comment: 'Éviter les cycles de modules (sauf ateliers isolés).',
      from: { pathNot: '^(src/labs)' },
      to: { circular: true },
    },
    {
      name: 'no-orphans',
      severity: 'info',
      from: { orphan: true, pathNot: '^(src/|tests/)' },
      to: {},
    },
    {
      name: 'no-dep-on-dist',
      severity: 'error',
      from: {},
      to: { path: '^(dist)' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    exclude: { path: 'node_modules' },
  },
};
