# ADR 0001 — Montage de déploiement Vercel (racine du dépôt)

- **Statut** : PROPOSÉ — en attente de validation écrite (plan Phase 0 §5.2)
- **Date** : 2026-12-23
- **Contexte** : `docs/MASTER_PLAN.md` §3 et §5.2

## Contexte

Historiquement, le projet Vercel **cinematics-industies** était décrit comme enraciné dans `services/hf-ai-engine`, avec `scripts/prepare-vercel-static-output.mjs` copiant `dist/` vers `services/hf-ai-engine/dist` (contournement fragile, cause racine candidate des échecs de build multi-frameworks). Un second projet Vercel **hf-ai-engine** existe (check `Vercel – hf-ai-engine` présent sur chaque commit GitHub).

État constaté au dépôt (commit `f011117`, 2026-12-23) :

- `vercel.json` à la racine :
  - `buildCommand`: `env -u NPM_CONFIG_CACHE_DIR -u npm_config_cache_dir npm run build`
  - `outputDirectory`: `dist`
  - `framework`: `vite`
  - pas de clé `rootDirectory` → racine du dépôt (défaut)
- `scripts/prepare-vercel-static-output.mjs` : **absent de HEAD** (non tracké) → plus aucune copie `dist/` dans le build.
- Preuve en production : 7/7 PR fusionnées (#31→#36) → check `Vercel – cinematics-industies` = `success`, site READY sur `f011117`.

## Décision proposée

**Confirmer le montage « Root Directory = racine du dépôt »** comme montage unique du site :

1. Un seul projet Vercel pour le site (`cinematics-industies`), enraciné à la racine du dépôt, build standard `npm run build` → `dist/`.
2. GitHub → Vercel en sync automatique (push `main` = prod, PR = preview) — déjà le comportement observé.
3. Projet `hf-ai-engine` traité comme **service distinct** : son montage propre est hors du build du site ; plus aucune copie `dist/` depuis le site.
4. Interdiction de réintroduire des scripts de copie de sortie (contre-mesure : le build échoue naturellement si `dist/` manque).

## Alternatives écartées

| Option | Pourquoi écartée |
|---|---|
| **A (retenue)** : racine standard | simple, déjà en prod et vert, supprime le contournement, parité GitHub ↔ Vercel directe |
| **B** : conserver `services/hf-ai-engine` + copie `dist/` | contournement fragile (double build, divergence de config, cause racine historique des échecs), script déjà absent de HEAD |
| **C** : monorepo `apps/web` (plan §7.1) avec Vercel enraciné sur `apps/web` | différé en Phase 2 (ADR dédié) — trop de mouvement pour le Phase 0 |

## Conséquences

- ✅ Aucune modification Vercel requise (le montage cible est déjà celui en prod) — **aucune action irréversible (R5)**.
- ⚠️ Inventaire API Vercel bloqué (jeton sans portée `read:project`) → réglages exacts (Node version, domains, env) **non vérifiés depuis l'API** (R10) ; à confirmer avec un jeton étendu.
- 📏 Mesures : build `npm run build` vert sur 7/7 PR ; bundle initial 1 904 733 / 1 950 000 octets gzip.
