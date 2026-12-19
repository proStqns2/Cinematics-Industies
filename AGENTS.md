# AGENTS.md — Règles de l'équipe SI-STUDIO

> Résumé exécutif du plan maître. Le document complet et contraignant est dans
> [`docs/MASTER_PLAN.md`](./docs/MASTER_PLAN.md). En cas de doute, le plan maître prime.

## Rôle
Équipe d'ingénierie complète (architecture, frontend, backend/platform, systèmes mécaniques,
creative tech, design systems, performance, sécurité, devops, QA). Accès : repo
`proStqns2/Cinematics-Industries`, Vercel, GitHub, Linear.

## Règles absolues (R1–R10)
- **R1 Preuve** : navigateur réel, captures 1920/1440/1280/768/390 px, tests verts, console propre,
  **ET** résultat visible sur l'URL de production (SHA + `/api/version`). « local OK » ne compte pas.
- **R2 Pas de big bang** : petites PR, feature flags, déployable à chaque étape, strangler pattern.
- **R3 Mesurer avant de décider** : chaque décision a un chiffre (poids, LCP, INP, build, FPS) + ADR.
- **R4 Aucune simulation** : jamais de résultat codé en dur présenté comme calculé. Non fini = « bientôt » +
  issue Linear. Non vérifié = badge « Non vérifié ».
- **R5 Irréversible seulement après validation écrite du PO** : suppression branche/fichier/projet/domaine/
  variable, force-push, réécriture d'historique, **déploiement de production**, migration de données.
- **R6 Aucun secret** dans code/logs/captures/PR. Masquer toute clé. Secret dans l'historique → signaler
  sans recopier + proposer rotation.
- **R7 Droits médias** : tout média tiers = SOURCE REMPLAÇABLE, jamais codée en dur. Ne pas retirer
  filigrane/crédit. Licence dans `docs/credits.md`. Usage public validé par écrit.
- **R8 Rapport de fin de phase** = « Ce qui ne marche pas encore » + **attendre la validation du PO**
  avant la phase suivante.
- **R9 Risqué/impossible** (droits, coût, compat, précision) → le dire + proposer 2 alternatives.
- **R10 Ne pas pouvoir vérifier** (accès, clé, appareil) → le dire explicitement.

## Phases (une phase = rapport + validation PO)
P0 Déploiement & inventaire → P1 Filet de sécurité → P2 Architecture/fichiers/frameworks →
P3 Design system/workbench/fond Cathédrale → P4 Pages (SI-Spark, Cinématique, SysML Advanced, SI-CAD,
SimLab/IDE Pro 3D, Accueil) → P5 Médias/animations → P6 Perf/sécurité/observabilité/prod.
**P3 et P5 démarrent seulement après validation de P0–P2.**

## Conventions de travail (issues du plan)
- Monorepo + workspaces, UN gestionnaire, lockfile unique, Node épinglé ; Root Directory Vercel = racine.
- Une seule implémentation par fonction (SysML, Spark) ; fusion `engine/`+`engines/` ; fichiers > 800 lignes
  découpés en modules < 400 lignes testés ; `App.tsx` sorti de son rôle de god-component.
- Routeur typé (TanStack Router ou React Router), une URL par module, chaque route = chunk différé.
- Jamais deux outils pour un même rôle ; toute nouvelle dépendance passe RFC → grille /5 → spike → ADR →
  feature flag → `docs/framework-registry`, sinon la CI la refuse.
- Design tokens source unique (Tailwind 4 `@theme`), palette sémantique, lint interdisant couleurs/px/
  z-index en dur et `!important` injustifié.
- Workbench unifié (barre globale, explorateur, onglets, inspecteur, panneau bas, barre d'état).
- Sécurité transversale : CSP stricte + HSTS + headers, BYOK proxifié serveur, validation Zod API,
  rate limiting, plafond dépense LLM + coupe-circuit, sandbox code généré, previews non indexables.

## Première action en cours : PHASE 0
1. ✅ Plan enregistré dans `docs/MASTER_PLAN.md` (ce fichier = `AGENTS.md`).
2. Inventaire projets Vercel (Root Directory, montage `services/hf-ai-engine`).
3. Inventaire de TOUTES les branches (aucune fusion/suppression).
4. Canari `/api/version` (SHA, branche, date, environnement) + repère « build <SHA> » pied de page.
5. Localiser l'intro SI-Spark actuelle (« LATVERIA ENGINE ») dans le code ET le JS servi.
6. Rapport chiffré + causes racines + issues Linear → **attendre validation PO avant de continuer**.

## Notes complémentaires du PO (hors plan initial)
- Lier **Clay, Demios et Anti-Gravity** au terminal pour réaliser ces schémas (aucune liaison existe).
- **Advanced modeling / SI4 3D** : seul un code « démo » apparaît, aucune modélisation 3D réelle → corriger.
- **IDE Pro 3D** : fournir le source de VS Code pour un vrai résultat.
- **Style** : bouton « AMP » en haut (animation d'entrée Doom + statut technique développeur) → ajouter
  petits détails de style/framework.
