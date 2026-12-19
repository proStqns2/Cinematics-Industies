# ADR-0001 — Gouvernance d'architecture P2 (measure-first)

- **Statut** : Accepté
- **Date** : 2026-12-19
- **Contexte (R3, measure before decide)** : le repo fait ~141 000 lignes, 14 fichiers > 1 500 lignes, 51 > 800, `App.tsx` 1 708 lignes (god component), dossiers `engine/` et `engines/`, SysML/Spark dupliqués. Avant toute refonte (monorepo, routeur, consolidation), il faut une **mesure reproducible** de la dette architecturale pour (a) ne pas aggraver l'existant et (b) quantifier la progression.

## Décision
1. Adopter `dependency-cruiser` comme porte d'architecture non bloquante (`check:arch`, severity `warn` → sort 0). Règles initiales : `no-circular`, `server-isolation`, `no-untested-dynamic`.
2. Créer `docs/framework-registry.md` (registre §7.4) ;
3. Job CI `arch` (continue-on-error) exécutant `check:arch`.

## Baseline (1ʳᵉ exécution, 2026-12-19)
- Modules analysés : 517 (1297 dépendances)
- Violations totales : 140 (0 erreur, 140 avertissements) — script sort 0 (PR verte)
- `no-circular` : 2 (cycle `premium/ide-pro-3d/ideProSchema ↔ resources/csharp-cad-presets` ; cycle `engine/advancedSolvers ↔ engine/kinematicEngine`)
- `server-isolation` : 0 ✅ (le serveur n'importe aucun module client — règle déjà respectée)
- `no-untested-dynamic` : 138 (modules `src/engine/*` importés statiquement depuis des composants au lieu de `import()` — opportunité de code-splitting pour P6 perf)
- Durée d'analyse : ~3,2 s (CI exécutable à chaque PR)

## Conséquences
- Toute nouvelle PR peut être vérifiée pour ne pas introduire de cycle ou de fuite serveur→client.
- Les règles seront durcies (`error`) par petites PR une fois le baseline résorbé (strangler pattern, R2).
- Les refontes §7.2 (routeur) et §7.1 (consolidation) partiront de ce référentiel chiffré.
