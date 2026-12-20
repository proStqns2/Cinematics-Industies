# RAPPORT PHASE 1 — Filet de sécurité (safety net)

**Entrée** : Phase 0 validée, canari en prod (`df39ee2`). **Sortie** : filet de sécurité en place, déployé en prod (`8632f1f` + spec e2e). **Statut** : à valider PO pour passer à Phase 2.

## 1.1 Livré (filet de sécurité)
- **`scripts/smoke-test.mjs`** + `npm run test:smoke` : test de fumée post-déploiement (HTTP). Démarre le vrai backend Express 5 (`SERVE_STATIC=1`), vérifie `/` 200 + assets référencés 200, `/api/health` 200, `/api/version` + `/api/v1/version` → `{ok,sha}`, et qu'une route `/api/v1/*` inconnue **n'est pas** 200. Sort en erreur si échec (bloque CI). **11/11 PASS**.
- **`scripts/bundle-report.mjs`** + `npm run test:bundle` : garde-fou budgétaire. Rapporte raw/gzip de `dist/assets`, **FAIL** si le chunk initial dépasse le budget (JS 750 KB, CSS 120 KB gz), **WARN** sur les chunks lazy lourds. Résultat : initial JS **683 KB** / CSS **58 KB** gz → **OK**. (Objectif plan 170 KB gz reporté à Phase 2/6 — voir §2.)
- **`.github/workflows/verify.yml`** : ajout des étapes `test:smoke` + `test:bundle` après `npm run build` (CI bloque un déploiement cassant / régression bundle).
- **`tests/e2e/canary-build.spec.ts`** : preuve navigateur du canari (R1) — le badge fixe « build `<SHA 7c>` » doit apparaître après boot SPA. S'exécute en CI (navigateurs présents). Non exécutable dans le sandbox (pas de navigateur, `@axe-core/playwright` absent en local).
- **`src/server/expressServer.mjs`** : alias `/api/version` (comme `/api/health`) + exclusion `/api` du fallback SPA (évite 200 silencieux sur routes API inconnues). Deux bugs réels détectés par le smoke test et corrigés.
- **Déjà présent et réutilisé** : `verify.yml` lance `test:all` + `build` + Playwright E2E + Lighthouse ; `preview-browser.yml` lance l'E2E sur preview Vercel avec bypass de protection.

## 1.2 Ce qui NE marche pas encore (R8)
- **Benchmarks par route** (LCP/INP/TBT/FPS) non mesurés par route — le budget est une garde sur le chunk initial global uniquement.
- **Renommage tests v6–v15 → noms fonctionnels** : non fait (cosmétique, priorité basse).
- **Régression visuelle (snapshots)** : non configurée (axe + captures existent seulement).
- **E2E non exécutable dans le sandbox** (pas de navigateur) — tourne uniquement en CI.
- **Inventaire live Vercel toujours R10** (token `limited`) jusqu'à ré-auth avec scope projet (action PO en cours).
- **Suppression du miroir `dist`** : bloquée tant que le PO ne change pas le Root Directory Vercel → racine dépôt (action PO en cours, D3=mount=dash).

## 1.3 Décision Phase 2
Après validation PO : passer à la **Phase 2 (architecture, monorepo, frameworks/langages)** — point le plus impactant pour les budgets (code-splitting des chunks lazy rapier/elk/physics > 1,5 MB gz). Le budget Phase 1 empêche toute régression ; le resserrement vers 170 KB gz se fera en Phase 2/6.
