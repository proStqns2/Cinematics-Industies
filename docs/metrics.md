# Métriques de base (P1 · R3)

Harnais de mesure pour décider **avec des nombres** (R3) avant chaque refactoring P2–P6.
Référence pour les futurs ADR de performance.

## Comment mesurer le poids du bundle

```bash
npm run build
npm run measure:bundle   # lit dist/ et imprime JS/CSS/HTML + total + top JS
```

Sortie exemple :

```
📦 Bundle metrics — dist
──────────────────────────────────────────
.js         3.42 MB
.css       142.3 KB
.html       12.1 KB
──────────────────────────────────────────
TOTAL        3.58 MB   (38 fichiers suivis)
```

## Baseline à remplir (après 1er build)

> Mesures initiales à compléter lors du premier run CI/local (R10 : LCP/INP/FPS
> nécessitent un vrai navigateur sur l'URL de preview — à ajouter en P1 e2e).

| Métrique | Cible | Mesuré | Date |
|---|---|---|---|
| Poids bundle (`dist/`) | — | 22.75 MB (JS 21.63 / CSS 0.42 / HTML 0.70) | 2026-12-19 |
| Durée `npm run build` | < 120 s | 56.85 s | 2026-12-19 |
| LCP (1920) | < 2.5 s | ☐ (nécessite navigateur sur preview) | |
| INP | < 200 ms | ☐ | |
| FPS moyen (atelier cinématique) | ≥ 50 | ☐ | |

> Top JS (workers chargés async) : physics.worker 4.14 MB, vendor-rapier 4.14 MB,
> typescript.worker 3.42 MB, vendor-elk 1.41 MB, vendor-three 0.77 MB.

## Convention feature flags (strangler)

Les flags sont exposés à build via `VITE_FEATURE_<NAME` :

| Flag | Phase | Defaut |
|---|---|---|
| `KINEMATIC_ENGINE` | P3 | OFF |
| `SI_SPARK_LLM` | P4 | OFF |
| `SYSML_ADVANCED_REAL` | P4 | OFF |
| `SI_CAD_REAL` | P4 | OFF |
| `SIMLAB_IDE3D_REAL` | P4 | OFF |
| `CATHEDRAL_BG` | P3 | OFF |
| `MEDIA_DOOM_INTRO` | P5 | OFF |
| `PERSONAL_STATUS_BUTTON` | P5 | OFF |
| `PROD_OBSERVABILITY` | P6 | OFF |

Activer : `VITE_FEATURE_KINEMATIC_ENGINE=true npm run build`.
Voir `src/lib/featureFlags.ts` et `<FeatureFlag name=...>`.
