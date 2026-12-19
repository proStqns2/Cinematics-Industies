/**
 * P2 · Gouvernance d'architecture (Master Plan §7.1 / §7.4).
 * Règle mesurable (R3) : on MESURE d'abord, on durcit ensuite.
 * Severity 'warn' = le script sort 0 (PR verte) mais rapporte les violations
 * dans le log CI ; on passera certaines règles en 'error' une fois le
 * baseline résorbé, via petites PR (R2, strangler pattern).
 */
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'warn',
      comment: 'Dépendances circulaires (§7.1 « pas de cycle »). À résorber progressivement.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'server-isolation',
      severity: 'warn',
      comment:
        "Le serveur (src/server) ne doit partager avec le client que des types/schémas (§7.1). " +
        "Toute import de composant/feature/moteur côté serveur est une fuite d'archi à corriger.",
      from: { path: '^(src/)?server' },
      to: {
        path: '^(src/)?(components|features|apps|engine|engines|live|spark|sysml|workers|premium|resources)',
      },
    },
    {
      name: 'no-untested-dynamic',
      severity: 'warn',
      comment: 'Modules lourds chargés via import() doivent rester dynamiques (§7.1/§7.3).',
      from: {},
      to: { dynamic: false, path: '^(src/)?(engine|engines|workers)' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    exclude: { path: '\\.(test|spec)\\.[cm]?[jt]sx?$' },
  },
};
