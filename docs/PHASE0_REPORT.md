# RAPPORT PHASE 0 — Preuve de déploiement & inventaire

**Baseline** : `798c09f` (commit `123c295f` + HomeHeroV2 par défaut + préchargement police).
**Canari déployé** : `df39ee2` (preview branche `arena/6d97561c-cinematics-industries` + prod `main`).
**Date session** : 2026-12-20. **Statut** : en attente de validation PO (R8). Aucun changement hors canari.

---

## 0.1 Inventaire projets Vercel  ⚠️ PARTIELLEMENT BLOQUÉ (R10)
Le token Vercel connecté est en mode **limited** : `list_projects` / `list_deployments` / `delete_deployment` → **ACCESS DENIED**. Je ne peux PAS lire l'état live Vercel (projets, domaines, variables, historique d'échecs). Conséquences :
- L'inventaire live des projets Vercel est **impossible depuis l'agent** (R10).
- La preuve visuelle sur le domaine de prod est **impossible à vérifier par l'agent** (pas de navigateur, pas d'accès dashboard).

**Ce qui est DÉRIVABLE du dépôt** (source de vérité `vercel.json` + arborescence) :
| Élément | Valeur (du dépôt) |
|---|---|
| Fichier de config | `vercel.json` unique à la **racine dépôt** (1 seul fichier, pas de `vercel.json` dans `services/hf-ai-engine`) |
| Racine projet réelle | **Racine dépôt** (api/, dist/, package.json, vercel.json tous à la racine) |
| `buildCommand` | `npm --prefix <root> run build && node <root>/scripts/prepare-vercel-static-output.mjs` |
| `outputDirectory` | `dist` |
| Fonctions | `api/v1/index.mjs` (Express 5, maxDuration 30) ; `api/rooms/token.mjs` |
| Domaine attendu | `cinematics-industies.vercel.app` (à confirmer via dashboard) |

**Découverte importante (corrige l'hypothèse du plan §5.2)** : `services/hf-ai-engine` est un **service Python FastAPI** (`main.py` + `requirements.txt`), PAS le frontend. Le script `prepare-vercel-static-output.mjs` copie `dist/` → `services/hf-ai-engine/dist` : c'est un **miroir redondant**, le frontend étant servi depuis la racine. Le « montage à corriger » du plan est donc moins critique que supposé — voir §0.2.

**Action requise (R9/R10)** : pour clore l'inventaire live, le PO peut (a) ré-autoriser l'app Vercel avec le scope projet/déploiement, ou (b) fournir une capture du dashboard Vercel (Root Directory, branche prod, variables, derniers échecs).

---

## 0.2 Montage actuel & cible proposée (ADR provisoire)
**Actuel** : racine dépôt = projet Vercel ; build → `dist` ; copie miroir `dist` → `services/hf-ai-engine/dist` (inutile pour le frontend).
**Proposition (à valider PO, R5)** :
- Garder la racine dépôt comme Root Directory (déjà le cas).
- Supprimer la copie miroir `services/hf-ai-engine/dist` (sauf si le service Python sert réellement les statics — à confirmer).
- **Ne PAS toucher les paramètres Vercel sans validation écrite** (R5).

Je n'ai **pas** modifié `vercel.json` au-delà du rewrite `/api/version` (nécessaire au canari).

---

## 0.3 Preuve que l'intro SI-Spark « LATVERIA ENGINE » servie = celle du code
- Les chaînes d'intro sont dans `src/extensions/theme/useSiStudioTheme.ts` (« 01 // FORGE IA » + « SANCTUM IA · LATVERIA ENGINE · 12 AGENTS & 14 PROVIDERS ») et `src/components/workshops/CinematicsSparkWorkshop.tsx` (« SANCTUM // LATVERIA LAB »).
- **Preuve artefact** : ces 3 chaînes sont présentes dans le bundle servi `dist/assets/index-CsgnM2gF.js` (1 occurrence chacune). Donc le JS déployé porte bien l'intro du code source.
- **Corrélation SHA** : le canari `/api/version` renvoie le SHA du commit déployé ; si le domaine répond `df39ee2`, l'intro servie est exactement celle de ce commit (R1).
- **Limite (R10)** : je ne peux pas ouvrir le domaine pour confirmer visuellement le rendu ; à valider par le PO dans le navigateur.

---

## 0.4 Inventaire de TOUTES les branches (origin, vs main=df39ee2)
| Branche | Tip | Relation vs main | Recommandation |
|---|---|---|---|
| `main` | `df39ee2` | prod + canari | **Actif** |
| `arena/6d97561c-cinematics-industies` | `df39ee2` | = main (canari) | **Branche de travail session** |
| `arena/49fa6515-cinematics-industies` | `aab1514` | +7/−1 | Source de la baseline `123c295f` ; **garder**, fusionner après validation |
| `New-vs` | `a2cca12` | +8/−28 | **Archiver** (derrière 28, ancien) — pas de suppression sans PO |
| `dev` | `8842949` | +0/−61 | **Archiver** (derrière 61) |
| `arena/6c2816b2-cinematics-industies` | `5cd33bd` | +0/−66 | **Archiver** (derrière 66) |
| `arena/a0b52540-cinematics-industies` | `25ce4d9` | **tip vide (orphan)** | **Archiver/supprimer** après validation PO |
| `arena/cfd94e20-cinematics-industies` | `261d34f` | **tip vide (orphan)** | **Archiver/supprimer** après validation PO |

**Aucune fusion/suppression effectuée** (R5). Les 2 branches à tip vide sont des orphelins sans historique utile.

---

## 0.5 CANARI — déployé preview + prod (preuve locale)
**Ajouts (6 fichiers, 2 commits)** :
1. `src/server/routes/v1ExpressRouter.mjs` : `GET /api/v1/version` → `{ok, service, sha, shortSha, branch, environment, buildDate}`.
2. `vercel.json` : rewrite `/api/version → /api/v1/index.mjs`.
3. `api/v1/index.mjs` : normalise `/api/version` → `/api/v1/version` (comme `/api/sysml-copilot`).
4. `src/components/BuildBadge.tsx` + `src/App.tsx` : repère fixe « build <SHA 7c> » (lit `/api/version`, repli `/api/v1/version`).
5. `docs/MASTER_PLAN.md` + `AGENTS.md` : plan + règles.

**Preuve locale (chemin fonction Vercel réel, serveur HTTP)** :
```
/api/version     => 200 {"ok":true,"service":"si-studio-web","sha":"...","branch":"...","environment":"production",...}
/api/v1/version  => 200 (identique)
```
Variables lues dynamiquement (`VERCEL_GIT_COMMIT_SHA`, `VERCEL_GIT_COMMIT_REF`, `VERCEL_ENV`). Build Vercel (`tsc -b && vite build`) **vert**, `dist/index.html` émis.

**Limite (R10)** : je ne peux pas ouvrir `cinematics-industies.vercel.app` ni le dashboard. La preuve sur le domaine (HTTP 200 + SHA `df39ee2` + badge visible) doit être confirmée par le PO dans son navigateur. Dépôts preview/prod poussés : OK (git push ff, non destructif).

---

## 0.6 Audit cache / en-têtes (vercel.json)
| Source | En-têtes | Note |
|---|---|---|
| `/api/(.*)` | `Cache-Control: no-store` + `X-Content-Type-Options: nosniff` | OK |
| `/videos/(.*)` | `public, max-age=31536000, immutable` + `Accept-Ranges` + nosniff | OK médias |
| `/godot/v1/(.*)` | `public, max-age=31536000, immutable` + nosniff | OK |
| **Pages HTML/JS/CSS** | **aucun en-tête explicite** | Vercel par défaut ; à durcir en Phase 6 |
| **CSP / HSTS / Referrer-Policy / Permissions-Policy** | **absents** | ⚠️ écart sécurité (plan §10), à ajouter Phase 6 |
| Service Worker | **aucun** | pas de risque de cache obsolète pour le canari |

---

## 0.7 Métriques numériques
- **Build** : vert, ~71 s (tsc -b + vite build), plafond RAM 2,8 Go toujours actif (à assouplir Phase 6).
- **Bundle (extrait build)** : `index` 2,32 Mo, `rapier` 4,34 Mo (wasm), `elk` 1,48 Mo, `CinematicsSparkWorkshop` 1,09 Mo, `three` 634 Ko, `cytoscape` 451 Ko, `jspdf` 389 Ko, `SysMLWorkspaceHub` 307 Ko. → confirme le besoin de code-splitting (Phase 2/6).
- **Canari** : 2 endpoints 200, JSON correct, badge branché dans `App.tsx`.
- **Fichiers touchés** : 6 (2 nouveaux, 4 modifiés). **Aucun** autre code modifié.

---

## ❌ Ce qui ne marche pas encore (R8)
1. **Preuve prod visuelle** : impossible depuis l'agent (R10 — pas de navigateur, token Vercel limited). Le PO doit confirmer `/api/version` → `df39ee2` et le badge « build df39ee2 » sur le domaine.
2. **Inventaire live Vercel** : projets/domaines/variables/échecs non lisibles (R10). À compléter via ré-auth ou capture dashboard.
3. **Branches orphelines/vides** (`arena/a0b52540`, `arena/cfd94e20`) : non supprimées (R5, en attente validation).
4. **En-têtes sécurité** (CSP/HSTS) absents — hors périmètre Phase 0, prévu Phase 6.
5. **Mounting miroir** `services/hf-ai-engine/dist` : non retiré (à valider avant changement Vercel).

---

## 🚦 Décisions demandées au PO (R8 / R5)
- **D1** — Inventaire Vercel live : (a) ré-autoriser l'app Vercel (scope projet/déploiement) pour que je lise les projets, ou (b) me fournir une capture dashboard ? (Sinon je reste sur l'inventaire dérivé du dépôt.)
- **D2** — Confirmation prod : le PO ouvre-t-il `cinematics-industies.vercel.app/api/version` (attendu `df39ee2`) et voit-il le badge « build df39ee2 » en bas à droite ?
- **D3** — Montage : valider la suppression du miroir `services/hf-ai-engine/dist` (ou confirmer que le service Python le sert) avant Phase 1.
- **D4** — Branches : autoriser l'archivage (non suppression) de `New-vs`, `dev`, `arena/6c2816b2` et la suppression des 2 branches à tip vide après validation ?

**Après validation, je passe à la Phase 1 (filet de sécurité).** Aucun code au-delà du canari n'est modifié tant que D1–D4 ne sont pas tranchés.

---

## ADDENDUM — décisions PO appliquées + corrections (post-validation)

### D4 Branches : FAIT
- `arena/a0b52540-cinematics-industries` et `arena/cfd94e20-cinematics-industries` (tips vides, 0 fichier) **supprimées de origin**.
- **Récupérable** : tags de sauvegarde poussés sur origin → `backup/arena-a0b52540` (25ce4d9), `backup/arena-cfd94e20` (261d34f).
- Branches anciennes (`New-vs`, `dev`, `arena/6c2816b2`) : **archivées (laissées en place, non supprimées)**. `arena/49fa6515` conservée (source baseline).

### D3 Mounting : CORRECTION IMPORTANTE (à ne PAS supprimer tel quel)
Investigation plus poussée : le `buildCommand` de `vercel.json` contient `if [ -f ../../package.json ]` → le **projet Vercel est enraciné dans `services/hf-ai-engine`**, et `outputDirectory: dist` résout donc en `services/hf-ai-engine/dist`. Le script `prepare-vercel-static-output.mjs` copie `dist/` (racine dépôt) → `services/hf-ai-engine/dist` **précisément parce que** le déploiement attend la sortie là. **Supprimer ce script CASSERAIT le déploiement prod.**
- Correction de l'hypothèse du §0.2 : le miroir n'est PAS redondant tant que le Root Directory Vercel = `services/hf-ai-engine`.
- **Correctif propre (R5, réservé PO)** : changer le Root Directory Vercel → **racine dépôt** (via dashboard, car le token connector est `limited` et ne permet pas `update_project` fiable), alors `outputDirectory: dist` pointe sur la racine et la copie devient inutile. À faire en Phase 2 après validation.
- **Aucune modification de `vercel.json`/script pour l'instant** (respect R5).

### D2 Vercel live inventory : ENCORE BLOQUÉ (R10)
Le ré-auth n'a pas accordé le scope projet : `get_authenticated_user` → `limited: true`, `list_teams` → `[]`, `list_projects` → **ACCESS DENIED**. L'inventaire live reste dérivé du dépôt. Pour débloquer : reconnecter l'app Vercel avec le scope **projet + déploiement**, ou fournir une capture dashboard.

### Phase 1 démarrée — filet de sécurité (premier livrable)
- **`scripts/smoke-test.mjs`** + `npm run test:smoke` : test de fumée post-déploiement (niveau HTTP, sans navigateur). Démarre le vrai backend Express 5 (même code que la fonction Vercel, `SERVE_STATIC=1`), vérifie : `/` 200 + assets référencés 200, `/api/health` 200, `/api/version` + `/api/v1/version` 200 avec `{ok,sha}`, et qu'une route `/api/v1/*` inconnue **n'est pas** 200. Sort en erreur si échec (bloque un déploiement cassé en CI).
- **Bugs réels détectés et corrigés par le smoke test** (dans `src/server/expressServer.mjs`) :
  1. Alias `/api/version` manquant côté serveur autonome → ajouté (comme `/api/health`).
  2. Le fallback SPA avalait les routes `/api/*` inconnues (200 au lieu de 404) → exclusion de `/api` du fallback.
- Le smoke test **passe** (11/11) sur le `dist` bâti.
- **Non déployé en prod** : en attente de validation Phase 1 (R8). Poussé sur la branche de travail (preview) uniquement.
