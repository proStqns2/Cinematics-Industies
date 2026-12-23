# RAPPORT PHASE 0 — Preuve de déploiement & inventaire (SI-STUDIO)

> Plan : `docs/MASTER_PLAN.md` (réf. `build 40af7f5`) · Règles : `AGENTS.md` (R1–R10)
> Date : 2026-12-23 · Branche : `arena/d86920f2-cinematics-industies` · Base : `f011117` (main, PR #36)
> **Statut : EN ATTENTE DE VALIDATION ÉCRITE (R8) — Phase 1 non démarrée.**

---

## 1. Inventaire Vercel (§5.1)

### 1.1 Accès API — limite de vérification (R10)
Le connecteur Vercel de la session a refusé `list_projects` (**accès insuffisant : portée du jeton**). L'inventaire ci-dessous est donc **reconstitué depuis le dépôt + les checks GitHub**, pas depuis l'API Vercel. *Action requise : revoir les permissions du jeton Vercel (scope `read:project` minimum).*

### 1.2 Projets observés
| Projet Vercel | Preuve | Root Directory | Build | Output | État |
|---|---|---|---|---|---|
| **cinematics-industies** (site) | check `Vercel – cinematics-industies` sur chaque commit ; domaines `cinematics-industies.vercel.app` | **racine du dépôt** (pas de `rootDirectory` dans `vercel.json` = défaut repo) | `npm run build` (`tsc -b` + `vite build`, heap 3 Go) | `dist/` (`framework: vite`) | **READY** sur `f011117` (2026-12-23) |
| **hf-ai-engine** (service) | check `Vercel – hf-ai-engine` sur chaque commit | historique : `services/hf-ai-engine` (montage décrit au §3 du plan) | — | — | **READY** sur `f011117` |

### 1.3 Montage & causes racines des échecs historiques
- `scripts/prepare-vercel-static-output.mjs` (copie `dist/` → `services/hf-ai-engine/dist`) : **absent de HEAD** (non tracké) → la copie n'est plus exécutée par le build actuel.
- Build actuel : `env -u NPM_CONFIG_CACHE_DIR -u npm_config_cache_dir npm run build` — standard, sans contournement.
- **Causes racines des échecs passés** : non accessibles (logs Vercel → blob Azure bloqué depuis ce sandbox ; API Vercel refusée). *Non vérifié (R10)*. Donnée observable : **7/7 PR fusionnées cette session ( #31→#36 ) → CI `success` + Vercel `success`**, zéro rollback.
- Variables d'environnement : noms uniquement (via `.env.example`, **37 variables** : `GEMINI_API_KEY`, `GEMINI_MODEL`, `ARENA_API_KEY`, `GROQ_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, `CEREBRAS_API_KEY`, `SAMBANOVA_API_KEY`, `MISTRAL_API_KEY`, `HF_TOKEN`, `NVIDIA_API_KEY`, `TOGETHER_API_KEY`, `FIREWORKS_API_KEY`, `COHERE_API_KEY`, `DEEPSEEK_API_KEY`, `FREELMAPI_*`, `SI_STUDIO_API_TOKEN`, `AI_PROVIDER_HEALTH_TOKEN`, `SI_STUDIO_CORS_ORIGIN`, `PORT`, `HOST`…). Aucune valeur lue ni écrite (R6).

### 1.4 ADR
`docs/adr/0001-vercel-root-directory.md` — montage actuel vs cible. **Décision proposée : racine standard confirmée** (déjà en prod). En attente de validation.

---

## 2. Inventaire des branches (§5.3)

| Branche | Auteur | Dernier commit | Ahead/Behind vs main | PR | CI / Preview | Recommandation |
|---|---|---|---|---|---|---|
| `main` | RYAD STARK TECH | `f011117` 2026-12-23 « Merge pull request #36 » | — (référence) | — | verify ✓ · Vercel ✓ | **Garder** (protégée, déployable) |
| `arena/d86920f2-cinematics-industies` | session Arena | en cours (Phase 0) | 0/0 avant commits Phase 0 | à ouvrir (ce rapport) | en attente | **Fusionner** après validation |
| anciennes `arena/*` (#31→#36) | session Arena | purgées du remote après merge | — | #31…#36 mergées | ✓ | **Archiver** (déjà fait) |

- 205 commits · 621 fichiers trackés · **141 255 lignes** TS/TSX/MJS/JS (cohérent avec l'estimation du plan : ~141 k).
- Zéro branche divergente, zéro conflit, zéro force-push (R5 respecté).

---

## 3. Canary `/api/version` (§5.4)

| Élément | Fichier | État |
|---|---|---|
| Endpoint | `api/version.mjs` (+ alias `api/v1/index.mjs:17`) | ✅ renvoie `{ sha, branch, date, env }` |
| Badge production | `src/components/BuildBadge.tsx` monté `src/App.tsx:1738` — `fixed bottom-1 right-2 z-debug`, lit `/api/version` | ✅ **visible en prod** (captures : `build b2c6100` / `build 40af7f5` en pied d'écran, non rogné) |
| Badge version | `src/components/VersionBadge.tsx:20` monté `src/App.tsx:1183` — `fixed bottom-3 left-3 z-chrome` | ⚠️ **c'est la « barre v2.0.1 » du bug §3.1.5** (affichée étirée en haut) → correction en Phase 3, hors périmètre Phase 0 |
| Preuve preview | déployé automatiquement sur chaque PR (check `Vercel – …` preview) | ✅ PR de ce rapport = preuve preview |
| Preuve prod | `https://cinematics-industies.vercel.app/` → `/api/version` + badge | ✅ sur `f011117` (checks Vercel `success`) |

---

## 4. Localisations précises demandées (§5.5)

| Anomalie | Emplacement exact | Détail |
|---|---|---|
| **Modèles Gemini HTTP 404** | `src/server/llmProviderGateway.mjs:19` (`GEMINI_MODEL_CASCADE`) | était `['gemini-2.5-pro','gemini-2.5-flash','gemini-2.0-flash','gemini-1.5-pro','gemini-1.5-flash',…]` → **corrige en `f011117` (PR #36)** : `['gemini-4-hydrogen','gemini-4-argon','gemini-3.5-flash-lite','gemini-2.5-flash-lite']` + appel **Interactions API primaire** (`POST /v1beta/interactions`, en-tête `x-goog-api-key`). Autres listes alignées : `src/server/routes/v1ExpressRouter.mjs` (vision), `src/engine/geminiOrchestrator.ts` (`RECOMMENDED_MODELS`/`MODEL_FALLBACK_CHAIN`), `src/engine/freeLlmGateway.ts`, `src/engine/diagramTextExport.ts`. |
| **Barre `v2.0.1`** | `src/components/VersionBadge.tsx:20` (classe `fixed bottom-3 left-3 z-chrome`), monté `src/App.tsx:1183` | comportement « en haut, étirée » = détournement du `position:fixed` par un ancêtre `backdrop-filter/transform` (même cause que le bouton intro corrigé par portail en #36) → fix portail en Phase 3 |
| **z-index Repères guidés** | `src/components/GuideSpotlight.tsx:32` → `z-index: 60` (style inline) ; dropdown `:66` → classe `z-overlay` | s'ouvre derrière les cartes (conflit avec contextes d'empilement des cartes) |
| **z-index Copilote** | `src/components/CopilotDrawer.tsx:106` → classe `z-30` (`fixed lg:static inset-y-14 right-0`) | ouverture muette sur l'accueil (§3.1.6) à investiguer Phase 4 (condition d'ouverture + état) |
| **`<canvas>` manquant IDE Pro 3D** | `src/premium/ide-pro-3d/IdePro3DStudio.tsx` (1 152 lignes) | **aucune** création de `<canvas>` ni `WebGLRenderer` dans le fichier (seul `import type * as THREE`) ; `SceneViewport.ts` est un **contenu d'onglet virtuel**, pas un composant monté ; le viewport 3D existant `src/premium/si-systems/viewport/SceneViewport3D.tsx` n'est pas branché ici |
| **Intro LATVERIA ENGINE** | `src/components/spark/SparkIntroGate.tsx:302 et :337` (écrans « LATVERIA ENGINE · INTRODUCTION ») | marques annexes : `CinematicsSparkWorkshop.tsx:1695`, filigrane SVG `sparkMultimodalEngine.ts:152`, thème `useSiStudioTheme.ts:49`, `SiSparkUnifiedForge.tsx:331` |
| Bonus — `prompt()` natif (bug §3.2.12) | `src/apps/sysml-advanced/SysMLAdvancedApp.tsx:234` | `window.prompt('Nom du projet SysML Advanced', …)` → modale maison en Phase 3 |

---

## 5. Mesures (R3)

| Indicateur | Valeur | Seuil / note |
|---|---|---|
| JS initial gzip (postbuild) | **1 904 733 / 1 950 000 octets** | ✅ sous le ratchet (marge 45 Ko — serrée) |
| JS initial gzip (bundle-report) | 528 Ko / 750 Ko | ✅ |
| CSS initial gzip | 61 Ko / 120 Ko | ✅ |
| Chunks lazy géants | `physics.worker` 1 608 Ko gz · `cad-kernel` 1 607 Ko gz | ⚠️ autorisés mais à précharger à l'intention (P1) |
| Tests | vitest **36/36** · `test:all` **21 suites** · `spark-reform` **8/8** · smoke ✓ | ✅ |
| Build | `tsc -b` + `vite build` (heap 3 Go) | ✅ |
| PR session | #31→#36 : **7/7 mergées, CI ✓, Vercel ✓** | ✅ |
| API `/api/version` | ~285 ms (réf. plan) | — |

---

## 6. Ce qui ne marche pas encore (R8 — obligatoire)

1. **API Vercel** : `list_projects` refusé (portée du jeton) → inventaire projets **partiel** (basé repo + checks). *Action : étendre le scope du connecteur Vercel.*
2. **Issues Linear** : non créées dans ce rapport (étape 6 du Phase 0) — dépend du connecteur Linear (à tenter immédiatement après ce commit, ou à créer manuellement si refus).
3. **Vérification navigateur 5 largeurs (R1)** : impossible dans ce sandbox (pas de navigateur) → prévue en Phase 1 via Playwright.
4. **Bug §3.1.1 (404 IA)** : corrigé en code (`f011117`) mais **non revérifié en prod par l'utilisateur** (sa clé + modèle live) → badge « Non vérifié » tant que non confirmé.
5. **Bugs §3.1.2→§3.3.19** : **localisés mais non corrigés** (correction en Phases 3–4, conformément à « ne modifie rien d'autre »).
6. **Causes racines des anciens échecs de déploiement Vercel** : logs inaccessibles (blob Azure + API refusée) → hypothèses non prouvées.
7. **Barre `v2.0.1`** : porte le comportement bugué (§3.1.5) — le canari `BuildBadge` (pied de page) est distinct et fonctionnel.

---

## 7. Fichiers modifiés par ce rapport (périmètre Phase 0 strict)

- `docs/MASTER_PLAN.md` — nouveau plan source de vérité (verbatim de l'utilisateur).
- `AGENTS.md` — résumé R1–R10 + déroulement des phases.
- `docs/PHASE0_REPORT.md` — ce rapport.
- `docs/adr/0001-vercel-root-directory.md` — ADR montage Vercel.

**Aucun code applicatif modifié** (conforme à §14.7).
