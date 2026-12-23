# RAPPORT PHASE 1 — Filet de sécurité & budgets (plan v3 §6)

> Plan : `docs/MASTER_PLAN.md` (réf. `build f011117`) · Règles : `AGENTS.md` (R1–R10)
> Date : 2026-12-23 · Branche : `arena/2b5cd754-cinematics-industies` · Base : `9d34766` (main)
> **Statut : EN ATTENTE DE VALIDATION ÉCRITE (R8) — Phase 2 non démarrée.**

---

## 1. Livré dans ce cycle (périmètre §6 strict)

| # | Livrable | Détail |
|---|---|---|
| 1 | **Smoke test TOUTES les routes** | `scripts/smoke-test.mjs` : les **17 routes** du plan (§7.2 + `/freecad-tech`) vérifiées en deep-link HTTP : `200` + `text/html` + mount SPA ; échec sur 4xx/5xx ou fallback cassé. **34/34 PASS** (avant : 11 checks sur `/` seul). |
| 2 | **Smoke preview/prod** | Nouveau mode `SMOKE_BASE_URL=https://… npm run test:smoke` → même batterie contre une URL distante, sans serveur local. *Non exécuté depuis le sandbox (egress vercel.app bloqué — R10) ; utilisable en CI ou depuis ta machine.* |
| 3 | **Renommage tests v6…v15** | 8 fichiers renommés par fonction (git mv, zéro contenu touché) + scripts + README + `src/server/project.json` : `server-kernel-and-api`, `llm-gateway-and-copilot`, `si-cad-ide3d-api`, `core-store-and-cli`, `sysml-studio-reform`, `engineering-pipeline`, `sysml-mbse-studio`, `spark-qwen-ueg`. |
| 4 | **3 suites orphelines branchées** | `v13/v14/v15` n'étaient lancées **nulle part** (ni `test:all`, ni CI) → rattachées. Assertion obsolète rafraîchie (tokens Vague 7, marqueurs DOOM/vite — 3 asserts mis à jour vers la vérité actuelle, aucune assertion perdue). |
| 5 | **CI : cache Playwright** | `verify.yml` : `actions/cache` sur `~/.cache/ms-playwright` (clé = lockfile, version épinglée) avant `playwright install` — suppression du re-téléchargement ~150 Mo à chaque run. |
| 6 | **Analyse bundle outillée** | Sortie double du visualizer (treemap HTML + **raw-data JSON**) + `npm run analyze:bundle` → `scripts/bundle-top.mjs` : top 20 modules gzip, modules multi-chunks, doublons d'arbre, top 10 chunks. |
| 7 | **Flake CI éliminé (PR #39)** | `tests/multiwork-collaboration.test.mjs` : le tamper par remplacement du dernier char base64url était **non déterministe** (~7 % de signatures encore valides, bits de padding ignorés) → **6/100 échecs locaux, 2/2 échecs CI** sur `6f7c94d`. Fix : forgery de claims déterministe (même assertion) → **0/100**. |

## 2. Déjà en place (cycles antérieurs, conservé)

`test:smoke` de base + `test:bundle` bloquant (750/120 KB gz) + étapes CI `test:all`/`build`/`smoke`/`budget`/`routing` · specs E2E (`routes` deep-links, `a11y` axe, `canary-build`, `studio-smoke`) · Lighthouse CI (4 URLs, perf/a11y ≥ 0,9 en **error**) · fix Express (alias `/api/version`, exclusion `/api` du fallback SPA) · stratégie e2e + Lighthouse **non bloquante** (ta décision, conservée).

## 3. Mesures (R3)

### 3.1 Tests — avant / après
| | Avant | Après |
|---|---|---|
| Suites `test:all` | 21 | **24** (+3 orphelines) |
| Assertions | 179 pass / 0 fail | **199 pass / 0 fail** |
| Asserts rafraîchis | — | 3 (périmés depuis la Vague 7 — aucune perte) |
| vitest | 36/36 | **36/36** |
| smoke | 11 checks | **34 checks** |
| typecheck / build / budget | 0 / 0 / OK | **0 / 0 / OK (1 904 732 / 1 950 000 gz)** |

### 3.2 CI — durées `Quality gates` (main, avant ce cycle)
| Run | Durée |
|---|---|
| 2026-12-23 21:50 | 11 min 11 s |
| 2026-12-23 21:09 | 11 min 52 s |
| 2026-12-22 21:42 | 8 min 36 s |
| 2026-12-22 21:10 | 9 min 08 s |
| **Moyenne de référence** | **~10 min** |
| Après — run main `3f8c223` (PR #39, cache Playwright **1er run = miss**) | **9 min 02 s** ✓ success |

*Le cache Playwright se remplit au premier run (miss) : le gain net (~1–2 min) se mesure au run suivant. Vercel : `success` sur `3f8c223` (les 2 projets).*

*Affected-only / parallélisme : non pertinent ici — mono-projet, `test:all` = 24 s < `npm ci` = 34 s (le temps CI domine sur install + Playwright + Lighthouse, d'où le cache). Build : `maxParallelFileOps: 2`, heap 3 Go (mesuré ~100 s).*

### 3.3 Bundle — top 20 modules (gzip agrégé) et chunks
| Module | gzip | | Chunk (lazy) | gzip |
|---|---|---|---|---|
| `@dimforge/rapier3d-compat` | **1 604,8 KB** | | `physics.worker` | **1 608 KB** |
| `elkjs` | 466,9 KB | | `cad-kernel` | 1 607 KB |
| `three.core` | 281,3 KB | | `typescript.worker` | 1 005 KB |
| `cytoscape` | 253,5 KB | | `index` (entry) | 528 KB |
| `@google/genai` | 161,7 KB | | `xyflow` | 510 KB |
| `katex` | 145,3 KB | | `three-engine` | 354 KB |
| `pdfjs-dist` | 127,5 KB | | `doc-export` | 303 KB |
| `three.module` | 123,3 KB | | `SimLabComputeWorker` | 230 KB |
| `react-dom client` | 108,6 KB | | `kinematics.worker` | 210 KB |
| `jspdf` | 106,8 KB | | `CinematicsSparkWorkshop` | 184 KB |

- Duplication module entre chunks : **0** ✓ · Doublons d'arbre : **3** (`three-stdlib`, `@react-three/drei`, `tunnel-rat` — écosystème react-three) → cible d'arbitrage Phase 2.
- Initial JS/CSS gz : **528 / 61 KB** (budgets 750 / 120) ✓ · Cible plan 170/40 KB : **écart 358 KB** → arbitrage Phase 2/6 (décision antérieure maintenue, voir §4).

## 4. Ce qui ne marche pas encore (R8 — obligatoire)

1. **E2E + Lighthouse non exécutables dans ce sandbox** (pas de navigateur ; egress CDN Playwright bloqué) → exécutés uniquement en CI, en mode **non bloquant** (ta stratégie). *Aucune preuve navigateur produite ici (R10) : captures « Non vérifié ».*
2. **Régression visuelle (snapshots Playwright)** : non configurée (nécessite des baselines générées sur navigateur).
3. **Benchmarks par route (LCP/INP/CLS/TBT/FPS/mémoire)** : Lighthouse ne couvre que **4 URLs** (`/`, `/si-cad`, `/si-simlab`, `/sysml-advanced`) vs 7 routes demandées ; comportement SPA-fallback du serveur stat LHCI sur deep-links **non vérifié** (R10) → étendre + verrouiller en Phase 2/6.
4. **Smoke preview/prod distant** : `SMOKE_BASE_URL` prêt mais non exécuté (vercel.app injoignable depuis le sandbox — R10).
5. **Budget 170 KB gz** : non bloquant aujourd'hui (528 KB mesurés) — le bloquer maintenant casserait chaque PR (R2 : site déployable à chaque étape) → resserrement en Phase 2 (code-splitting des chunks ci-dessus) puis gel en Phase 6.
6. **size-limit** : non ajouté — `test:bundle` (existant, bloquant) couvre le même rôle (1 outil par rôle, R9 alternative retenue).
7. **Lint `biome`** : 57 erreurs **pré-existantes** (fichiers intacts, hors gates §6, CI ne le lance pas).
8. **Vercel API** : `list_projects` = access denied (portée jeton) — inventaire Vercel toujours partiel (R10).

## 5. Fichiers modifiés (périmètre Phase 1)

- `scripts/smoke-test.mjs` (+17 routes, mode remote) · `scripts/bundle-top.mjs` (nouveau)
- `tests/*.test.mjs` : 8 renommages · `tests/engineering-pipeline.test.mjs` : 3 asserts rafraîchis · `tests/multiwork-collaboration.test.mjs` : tamper déterministe (PR #39)
- `package.json` (scripts, `analyze:bundle`, `test:all` 24 suites) · `README.md` · `src/server/project.json`
- `.github/workflows/verify.yml` (cache Playwright) · `vite.config.ts` (2e sortie visualizer)
- `docs/PHASE1_REPORT.md` (ce rapport)

**Aucun code applicatif métier modifié** (conforme §12 « Ne modifie rien d'autre »).
