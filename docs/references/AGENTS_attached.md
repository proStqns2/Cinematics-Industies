# AGENTS.md — Règles de travail SI-STUDIO (`proStqns2/Cinematics-Industies`)

> Lire ce fichier **et** `docs/MASTER_PLAN.md` avant toute modification.

## Règles absolues (R1–R10)
1. **R1 Preuve** : navigateur réel (`1920/1440/1280/768/390 px`), tests verts, 0 erreur console, **et** vérifié sur l'URL de production (`SHA` + `/api/version`).
2. **R2 Incrémental** : petites PR, feature flags, *strangler pattern*, dépôt toujours déployable.
3. **R3 Mesurer d'abord** : tout choix structurant a un chiffre (poids, LCP, INP, CLS, build, FPS) + un ADR dans `docs/adr/`.
4. **R4 Zéro simulation** : pas de résultat codé en dur présenté comme calculé. Non terminé = badge `bientôt` + issue Linear. Non vérifié = badge `Non vérifié`.
5. **R5 Irréversible** : suppressions, force-push, prod, migrations → validation écrite explicite.
6. **R6 Secrets** : aucun secret en code, logs, captures ou PR. Jamais de clé API en URL navigateur.
7. **R7 Médias & droits** : sources remplaçables uniquement, ne jamais retirer un filigrane, documenter dans `docs/credits.md`.
8. **R8 Fin de phase** : inclure obligatoirement « Ce qui ne marche pas encore » et attendre validation avant la phase suivante.
9. **R9 Risques** : signaler toute consigne risquée/impossible et proposer 2 alternatives.
10. **R10 Limites** : dire explicitement tout ce qui n'a pas pu être vérifié (accès, clé, outil).

## Contraintes d'architecture & produit
- **Déploiement Vercel** : `Root Directory` = racine du dépôt (après validation ADR), build standard, sync automatique GitHub → Vercel, canari `/api/version`.
- **Rapidité d'ouverture** : routes lazy, `three` / éditeur / WASM / PDF uniquement via `import()`, respect des budgets CI (`<= 170 Ko` JS initial Accueil/Spark, `<= 250 Ko` shell ateliers).
- **Modèle unique** : solides, liaisons, repères, exigences et code 3D = source de vérité. Les schémas SVG, graphes, tableaux, SysML et 3D sont des **vues dérivées**. Zéro SVG/HTML brut injecté depuis un LLM.
- **Copilot & Message (en-tête)** : guidage interactif vers les boutons réels via `data-guide-id` stables.
- **Bouton lampe / statut développeur (en-tête)** : préserver l'animation Doom + statut développeur avec style basé exclusivement sur les tokens CSS (`@theme`, `@layer`).
- **Terminal ↔ Schémas** : relier réellement **Clay**, **Demios** et **Anti-Gravity** au modèle via un contrat Zod typé (aucune fausse liaison).
- **SI-CAD 3D & IDE Pro 3D** : le code utilisateur (éditeur de style VS Code localisé) doit compiler dans un Worker sandboxé et produire une vraie géométrie 3D exportable (GLB/STL/OBJ), jamais une démo statique.
- **Futurs labos** : tout nouveau laboratoire passe par `packages/lab-registry`.
- **Design system** : palette sémantique unique, zéro couleur/px/z-index en dur, zéro `!important` injustifié.
- **Phase active** : **Phase 0 uniquement** (inventaire Vercel/branches/composants + canari `/api/version`). Ne pas refactorer avant validation.
