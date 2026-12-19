# Rapport Phase 0 — Déploiement & Inventaire (chiffré)

**Projet :** SI-STUDIO Réforme Totale · **Phase :** P0 (preuve déploiement + inventaire)
**Date :** 2026-12-19 · **Branche :** `arena/6d97561c-cinematics-industies` · **Commit :** `3290598`
**Auteur :** Agent Arena (session) · **Statut :** ⏳ ATTEND VALIDATION PO (R8) avant Phase 1

---

## 0. Méthode & limites (R4 / R10)

Tout ce qui est **mesuré** est marqué ✅. Tout ce qui est **reconstruit** (Vercel, logs) est marqué ⚠️ car le token d'intégration Vercel a un scope insuffisant (`list_projects` → ACCESS DENIED, `list_teams` → vide). Aucune affirmation non vérifiable n'est présentée comme garantie.

---

## 1. Preuves de déploiement (canari) ✅

| Élément | Résultat | Preuve |
|---|---|---|
| Build local | `npm run build` → **exit 0** | `dist/` produit, aucune erreur tsc |
| Endpoint canari | `GET /api/v1/version` → **200** | `{ok:true, service:'si-studio-web', sha, shortSha, branch, environment, deploymentId, buildDate}` |
| Badge de build | `<BuildBadge/>` monté dans `App.tsx` | affiche `build <sha>` (footer) |
| Intro servie | chaîne `LATVERIA ENGINE` présente dans `dist/assets/index-*.js` | confirmé par grep sur le bundle buildé |

**Fichiers Phase 0 créés/modifiés (commit `3290598`) :**
- `src/server/routes/v1ExpressRouter.mjs` — ajout `GET /version` (sha/branch/env/deploymentId/buildDate)
- `src/components/BuildBadge.tsx` — badge `build <sha>` qui fetch `/api/v1/version`
- `src/App.tsx` — import + montage `<BuildBadge/>`
- `AGENTS.md`, `docs/MASTER_PLAN.md` — plan + règles (source de vérité)
- PR ouverte : **#14** (preview déployable)

---

## 2. Localisation de l'intro SI-Spark « LATVERIA ENGINE » ✅

| Où | Contenu |
|---|---|
| `src/extensions/theme/useSiStudioTheme.ts` | `code: '01 // FORGE IA'`, `eyebrow: 'SANCTUM IA · LATVERIA ENGINE · 12 AGENTS & 14 PROVIDERS'` |
| `src/extensions/theme/SparkTransitionOverlay.tsx` | rend `meta.code` + `meta.eyebrow` (~1 s d'intro SI-Spark) |
| Références | `TopNavHeader.tsx`, `CinematicsSparkWorkshop.tsx`, `SiSparkUnifiedForge.tsx`, `sparkMultimodalEngine.ts` |
| Bundle servi | `LATVERIA ENGINE` présent dans `dist/assets/index-*.js` ✅ |

⚠️ **R10 :** la récupération du JS *réellement servi en prod* depuis l'URL Vercel est bloquée par les règles de sortie du sandbox (hors hôtes autorisés). La présence dans le bundle *buildé localement* est prouvée ; la preuve « servi en prod » reste à confirmer côté PO (ou via un outil autorisé).

---

## 3. Inventaire des branches Git ✅ (état `git ls-remote`)

| Branche | Dernier SHA connu | Note |
|---|---|---|
| `main` | `ff1681b` | base de production (Vercel « Error ») |
| `dev` | `8842949` | −44 vs main (derrière) |
| `New-vs` | `a2cca12` | −3 vs main |
| `arena/6d97561c-cinematics-industries` | `3290598` | **branche active** (canari, PR #14) |
| `arena/49fa6515-cinematics-industries` | — | ⚠️ absente du dernier `ls-remote` (archivée ?) |
| `arena/6c2816b2-cinematics-industries` | — | ⚠️ absente du dernier `ls-remote` (archivée ?) |
| `arena/a0b52540-cinematics-industries` | — | ⚠️ absente du dernier `ls-remote` (archivée ?) |
| `arena/cfd94e20-cinematics-industries` | — | ⚠️ absente du dernier `ls-remote` (archivée ?) |

⚠️ **R10 :** le premier `ls-remote` listait 8 branches ; un second `ls-remote` (même session) ne retrouvait plus les 4 autres `arena/*`. Hypothèse : archivage automatique post-fusion par la plateforme Arena. **À confirmer avant toute fusion/nettoyage** (R5 : suppression de branche = action irréversible nécessitant validation PO écrite).

**Recommandation (non exécutée, R5) :** ne fusionner que `arena/6d97561c` → `main` via PR ; laisser `dev`/`New-vs` en l'état jusqu'à audit P1.

---

## 4. Schéma de déploiement — actuel vs cible

### Actuel ⚠️ (reconstruit depuis `vercel.json` + `scripts/`)
```
Git push main ─► Vercel (framework=vite)
                  └─ build: npm run build (tsc -b && vite build)
                  └─ output: dist/
                  └─ postbuild: copie dist/ ─► services/hf-ai-engine/dist
                  └─ api/v1/index.mjs (maxDuration 30s)
                  └─ RÉSULTAT: "Error" (prod + preview arena)
```
Causes racines du « Error » (reconstruites, R10) : `tsc -b` échouait (symboles manquants / imports cassés introduits par les réforms fusionnées). Corrigé dans PR #12/#13 (10 erreurs tsc résolues). **Le build local repasse (exit 0).** Le déployé en prod reflète l'état *avant* correction → reste en « Error » jusqu'à merge + redeploy.

### Cible (Master Plan P0→P6)
```
Git push arena/* ─► Vercel Preview (canari /api/v1/version ✅, BuildBadge ✅)
   └─ feature flags + strangler (R2)
PR validé PO ─► merge → main ─► Vercel Prod (build vert, canari vert)
```
Vérifications R1 à ajouter progressivement : screenshots 1920/1440/1280/768/390, console propre, URL prod + SHA + /api/version visibles.

---

## 5. Inventaire Vercel ⚠️ (R10 — non vérifiable directement)

| Tentative | Résultat |
|---|---|
| `vercel.list_teams` | **vide** (compte personnel, team_id null) |
| `vercel.list_projects` | **ACCESS DENIED** (scope token insuffisant) |

→ Je ne peux PAS confirmer : nom du projet Vercel, variables d'env, headers CSP/HSTS, montage réel de `services/hf-ai-engine/dist`, ni les logs du « Error ».
→ Tout ce qui concerne Vercel est **reconstruit depuis les fichiers du repo** (`vercel.json`, `scripts/prepare-vercel-static-output.mjs`) et doit être validé par le PO qui a accès au dashboard.

---

## 6. Setup Linear ✅

- **Projet :** « SI-STUDIO Réforme Totale » (`3bfc9672-eaa4-4cf1-8a36-4130dac9a518`), équipe Core Projects (COR), priorité Urgent
- **7 jalons (milestones) P0→P6** créés
- **6 issues P0** créées : `COR-104` (inventaire Vercel + montage hf-ai-engine), `COR-105` (8 branches + recos), `COR-106` (canari /api/version + badge PR#14), `COR-107` (localisation intro LATVERIA ENGINE), `COR-108` (ce rapport + causes racines), `COR-109` (alias /api/version — validation requise)

---

## 7. Risques & alternatives (R9)

| Risque | Gravité | Alt 1 | Alt 2 |
|---|---|---|---|
| Token Vercel sans scope projet → pas de visibilité prod | 🔴 | PO donne token scope `project:read` | PO exporte manuellement la config Vercel dans un fichier committed |
| `/api/version` littéral en 404 (doublage `/api/version`→`/api/v1/api/version`) | 🟠 | Rewrite `vercel.json` + fix handler | Garder `/api/v1/version` (déjà OK) et documenter |
| 8 branches divergentes → conflit de merge | 🟠 | Strangler : 1 PR par phase | `git merge --no-ff` avec validation PO |
| Clone workspace `/home` divergent (`d3c75c2` local non poussé) | 🟡 | Ignorer (non sur origin) | PO décide si récupérer le commit |

---

## 8. « Ce qui ne marche pas encore » (R8 — obligatoire)

1. **`/api/version` littéral** → 404 (doublage dans `api/v1/index.mjs`). Le chemin `/api/v1/version` fonctionne ✅.
2. **Déployé Vercel en « Error »** : le build corrigé n'est pas encore mergé en `main` ni redeployé (PR #14 en attente de validation).
3. **Visibilité Vercel** : projet / logs / headers / montage `hf-ai-engine` **non vérifiables** (scope token) — R10.
4. **4 branches `arena/*`** : statut incertain (archivées ?) — R10.
5. **Preuve visuelle prod** (screenshots 5 viewports, console) : **non faite** (pas d'outil navigateur autorisé vers l'URL prod dans le sandbox). Phase 1+.
6. **Moteur cinématique réel, SI-Spark LLM, SysML Advanced, SI-CAD, SimLab/IDE Pro 3D, Accueil** : non démarrés (phases P2–P4).
7. **Lien Clay / Demios / Anti-Gravity → terminal** : absent aujourd'hui (note PO #1) — phase P2/P3.

---

## 9. Demandes de validation PO (R5 / R8)

> Phase 1 (Safety net) **ne démarre pas** sans votre validation écrite ci-dessous.

1. **Validez-vous le rapport Phase 0** (causes racines + inventaire) pour passer à P1 ?
2. **Alias `/api/version`** (COR-109) : modification de `vercel.json` + handler = mutation config Vercel → **votre GO écrit requis** (R5). Je propose de garder `/api/v1/version` pour l'instant.
3. **Scope token Vercel** : pouvez-vous fournir un token `project:read` (ou exporter la config) pour lever les flags R10 ?
4. **Branches `arena/*` orphelines** : fusionner `arena/6d97561c`→`main` via PR #14, et **archiver/supprimer** les autres ? (suppression = R5, GO écrit requis)
5. **Merge PR #14 en `main`** pour éteindre le « Error » prod ? (action prod = R5, GO écrit requis)

---

## 10. Prochaines étapes (après validation)

- **P1 Safety net** : tests e2e (Playwright) sur chaque bouton « fait ce qu'il dit », CI vert, feature flags, écrans « bientôt »/« Non vérifié » (R4).
- Mesures de base (R3) : poids bundle, LCP/INP, FPS, durée build — à poser en P1.
