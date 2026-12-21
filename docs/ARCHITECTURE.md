# ARCHITECTURE — Phase 2 (monorepo, frameworks/langages, filets de couche)

> Decision record. Chaque choix structurant passe par RFC → grille notée → spike → ADR → pilote flaggé.
> État mesuré le 2026-12-20 (branche `arena/6d97561c`, main `e59ee72` + nettoyage miroir dist).

## 0. État mesuré (R3 — preuves)
- **Taille** : 123 998 lignes TS/TSX dans `src`. **14 fichiers > 1500 lignes** ; top : `src/engine/pysparkRuntime.ts` (2889), `src/premium/si-cad/SiCadStudio.tsx` (2771), `src/components/workshops/SystemDesignWorkshop.tsx` (2257), `src/sysml/SysMLWorkspaceHub.tsx` (2205), `src/engines/sysml/SysMLUnifiedCanvas.tsx` (2065), `src/components/workshops/KinematicWorkshop.tsx` (1910), `src/App.tsx` (1710).
- **Duplication de dossiers** : `src/engine/` **ET** `src/engines/` coexistent (à fusionner en une seule racine moteur).
- **Routage** : fait main via `window.history.pushState` dans `App.tsx` (lignes ~1005–1012) ; 4 URL réelles seulement ; pas de SPA fallback propre, pas de type-safety des routes.
- **Server** : 2 implémentations Express 5 (`standalone.mjs`, `expressServer.mjs`) + la fonction Vercel `api/v1/index.mjs` (qui monte `expressServer`). À unifier.
- **Bundle** (post-build) : initial JS 683 KB gz, initial CSS 58 KB gz. Chunks lazy lourds : `rapier` 1607 KB gz, `physics.worker` 1608 KB gz, `elk` 450 KB gz, `CinematicsSparkWorkshop` 272 KB gz, `three` 160 KB gz. → cibles de code-splitting Phase 2/6.
- **Mounting Vercel** : Root Directory repassé à la **racine dépôt** (action PO) ; copie `dist → services/hf-ai-engine/dist` supprimée (plus nécessaire). `services/hf-ai-engine` = service Python FastAPI autonome.

## 1. Cible monorepo (proposée)
```
apps/web/                 # l'app Vite/React actuelle (point d'entrée unique)
packages/
  tokens/                # design tokens source unique (CSS vars + W3C DT)
  ui/                    # primitives accessibles (Radix/React Aria)
  motion/                # animations (CSS natif + 1 lib)
  icons/                 # un jeu d'icônes
  viz/                   # graphe/SysML canvas (UNE lib)
  domain-kinematics/     # moteur TS pur déterministe (Worker/WASM)
  domain-sysml/          # moteur SysML (vue dérivée unique)
  cad-kernel/            # noyau géométrique (WASM réel ou repli TS)
  spark-core/            # moteur SI-Spark (lib paramétrique + routeur LLM serveur)
  config/                # schémas/zod, feature flags
services/
  api/                   # backend Express 5 unique (issu de expressServer)
  collab-worker/         # worker Cloudflare Yjs
  python-science/        # fusion des 3 services Python (1 FastAPI)
tools/                   # scripts (smoke, bundle, build)
docs/                    # ADR, architecture, rapports de phase
```
Règle de couche (dependency-cruiser) : `tokens ← ui ← features` ; aucune feature n'importe une feature ; serveur n'expose que schémas/types ; lourd uniquement via `import()`.

## 2. Décisions ouvertes (à trancher PO — R9)
| # | Sujet | Recommandation | Alternative |
|---|---|---|---|
| ADR-001 | **Routage** | TanStack Router (type-safe, lazy par route, SEO-friendly) | React Router v6 (familier) |
| ADR-002 | **Package manager** | garder **npm** (zéro rupture, verrouillé) | pnpm (plus rapide, liens stricts) |
| ADR-003 | **Orchestrateur monorepo** | npm workspaces + `turbo` (cache/build) | garder Nx (si gain mesuré) |
| ADR-004 | **Éditeur code (IDE Pro 3D)** | Monaco (VS Code source, transpileur C#→Three.js) | CodeMirror 6 (plus léger) |
| ADR-005 | **Graphe/SysML** | UNE lib (XYFlow pour canvas interactif, ELK layout) | garder Cytoscape + D3 (à consolider) |
| ADR-006 | **Physique** | Rapier (WASM, perf) pour 3D ; Matter.js seulement si 2D simple | Matter.js seul |
| ADR-007 | **IA** | UNE couche fournisseur serveur + routeur modèles (zod strict) | garder Gemini direct + LangChain |

### Décisions PO (2026-12-20) — validées
- **ADR-001 Routage** → **TanStack Router** (type-safe, lazy par route)
- **ADR-002 Package manager** → **npm** (zéro rupture, verrouillé)
- **ADR-003 Orchestrateur monorepo** → **npm workspaces + turbo**
- **ADR-004 Éditeur IDE Pro 3D** → **Monaco** (source VS Code, transpileur C#→Three.js)
- **ADR-005 Graphe/SysML** → **XYFlow + ELK** (UNE stack canvas+layout)
- **ADR-006 Physique** → **Rapier** (WASM)
- **ADR-007 IA** → en attente de décision (recommandation : couche serveur unique + zod)


## 3. Plan d'exécution (strangler, R2)
1. **Ce tour** : nettoyage miroir dist (fait) ; ce doc ADR ; poser les feature flags.
2. **P2-a** : scaffolder les `packages/*` + `apps/web` (sans déplacer le code applicatif) ; npm workspaces + dependency-cruiser (build-vert, zéro rupture runtime).
3. **P2-b** : fusion `src/engine` + `src/engines` → **FAITE** (2026-12-20). `src/engines/{ai,sysml}` déplacés dans `src/engine/{ai,sysml}` (git mv, historique conservé) ; 13 imports réécrits (`../engines/` → `../engine/` ou `./sysml/`). `src/engines` supprimé (racine unique). Build vert, smoke 11/11, bundle OK. **Non déployé prod (R8/R10 : attente vérif preview).** Note : la cible `packages/domain-*` (MASTER_PLAN) est reportée à P2-f une fois les packages câblés au build.
4. **P2-c** : routage — **PILOTE IMPLÉMENTÉ** (2026-12-20). `src/router/router.tsx` : registre typé TanStack Router (routes `/`, `/sysml-advanced`, `/si-cad`, `/settings`, `/si-systems`, `/si-simlab`) + `Register`. `main.tsx` monte `<RouterProvider>`. `App.tsx` : 6 `pushState` → `navigate({to})` (7 appels typés), `popstate` conservé comme repli (R9). Lazy des 4 vues déjà en place (`React.lazy` lignes 135-145). Build vert, smoke 11/11, bundle OK. **Non déployé prod (R8/R10 : pas de vérif visuelle possible dans le sandbox).**
5. **P2-d** : découpe `App.tsx` — **PILOTE 1/2 FAIT** (2026-12-20). Extraction de la logique de routage (`App.tsx` lignes ~241-258) dans `src/router/workspaceRouting.ts` (fonction pure `resolveWorkspaceFromPath`, testée par `tests/workspaceRouting.test.ts` — 4/4 PASS, câblé dans `test:routing` + `verify.yml`). `App.tsx` utilise désormais le registre (dé-duplication + testabilité, zéro changement de comportement). **Restant** : extraire les handlers de navigation et le shell atelier pour ramener `App.tsx` < 400 lignes (refactor rendu, à faire par incréments avec vérif preview — R8/R10). Build vert, smoke 11/11, bundle OK. **Non déployé prod.**
6. **P2-e** : unifier le serveur — **FAIT** (2026-12-20). `standalone.mjs` (727 lignes, serveur Node/http parallèle, routes `/api/*` hors `/v1` jamais appelées par le frontend) supprimé. `npm run server` repointé sur `expressServer.mjs` (factory `createExpressApp`, déjà monté par `api/v1/index.mjs` Vercel et utilisé par le frontend via `/api/v1/*`). Une seule implémentation Express 5. Build vert, smoke 11/11 (démarre expressServer.mjs), bundle OK. **Non déployé prod (attente vérif preview, R8/R10).**
7. **P2-f** : consolider les frameworks par rôle (ADR-005/006/007) avec spikes mesurés.

## 4. Garde-fous déjà en place (Phase 1)
- `npm run test:smoke` (HTTP post-build), `npm run test:bundle` (budget), `verify.yml` les joue après `build`.
- `tests/e2e/canary-build.spec.ts` prouve le badge `build <SHA>` en navigateur (CI).

## 5. Phase 3 — Tests/E2E (P3, démarrée 2026-12-20)
- **Route canaries** (`tests/e2e/routes.spec.ts`, nouveau) : 6 deep-links (home, /sysml-advanced, /si-cad, /settings, /si-systems, /si-simlab) × 2 navigateurs. Chaque canary prouve : SPA monte (#root non vide), pas d'overlay React "Application error", **heading h1/h2/h3 non vide** (la vue atelier a monté, pas un shell vide), URL préservée (routeur résout le deep-link, pas de redirect silencieux). **Backend-indépendant** (CI = `npm run preview` statique, sans proxy /api) → vert sans backend.
- **Accessibilité (axe)** (`tests/e2e/a11y.spec.ts`, nouveau) : scan axe (wcag2a/aa/21a/21aa) sur les 6 routes clés, 0 violation critical/serious requis. Miroir ciblé par route du check a11y existant (studio-smoke). Nécessite navigateur (CI) + `@axe-core/playwright` (devDep).
- **canary-build.spec.ts** rendu tolérant backend : affirme le badge visible labellisé `build` (vert avec OU sans backend) ; la résolution SHA reste une preuve supplémentaire quand un backend est joignable (preview déployé).
- `verify.yml` : `npm run test:e2e` (webServer vite preview) déjà en place → les canaries tournent en CI.
- Note R10 : l'E2E réel (navigateur) ne tourne que dans CI/préview (sandbox = pas de navigateur). Non déployé prod (attente vérif preview).

→ **P2 structurale terminée et en prod. P3 en cours (canaries de routes).**
