# AGENTS.md — Règles de la réforme SI-STUDIO

Toute session relit ce fichier + `docs/MASTER_PLAN.md`. Le PO a validé la baseline **`123c295f`** (branche `arena/49fa6515`) ; `main` = `798c09f` (123c295f + hero redesign par défaut + police).

## Règles absolues (R1–R10)
- **R1** Preuve avant « terminé » : navigateur réel, captures 1920/1440/1280/768/390, test auto vert, console propre, **ET** visible sur l'URL de prod (`/api/version` + SHA). Local/PR seuls ne comptent pas.
- **R2** Pas de big bang : petites PR, feature flags, déployable à chaque étape, strangler.
- **R3** Mesurer avant de décider : chiffre (poids/LCP/INP/build/FPS) + ADR pour chaque décision structurante.
- **R4** Aucune simulation : jamais de résultat codé en dur présenté comme calculé ; non terminé = « bientôt » + issue Linear ; non vérifié = badge « Non vérifié ».
- **R5** Irréversible (suppression, force-push, réécriture historique, déploiement prod, migration données) : **seulement après validation écrite du PO**.
- **R6** Aucun secret dans code/logs/captures/PR ; masquer les valeurs de clé ; signaler (sans recopier) un secret dans l'historique + proposer rotation.
- **R7** Médias tiers = source remplaçable, jamais codée en dur ; ne pas retirer filigrane/crédit ; licence dans `docs/credits.md` ; usage public validé par écrit.
- **R8** Rapport de fin de phase = « Ce qui ne marche pas encore » + validation PO avant phase suivante.
- **R9** Risqué/impossible (droits, coût, compat, précision) : dire + 2 alternatives.
- **R10** Impossible à vérifier (accès, clé, appareil, vision) : dire explicitement. Pas de vision des captures dans le sandbox.

## Phases (gate de validation après chacune)
P0 Déploiement/inventaire → P1 Filet de sécurité → P2 Architecture → P3 Design/Workbench/Cathédrale → P4 Pages (SI-Spark, Cinématique, SysML Advanced, SI-CAD, SimLab/IDE 3D, Accueil) → P5 Médias/Animations → P6 Perf/Sécurité/Observabilité. P3/P5 démarrent après validation P0–P2.

## Points chauds validés par le PO
- Baseline `123c295f` ; supprimer le montage Vercel `services/hf-ai-engine` (copie dist) → Root = racine dépôt.
- SI-Spark : génération SANS clé (bibliothèque mécanismes paramétriques ISO 3952) + LLM serveur (JSON Zod, 3 essais).
- Cinématique : moteur TS pur déterministe (Worker/WASM), 12 mécanismes de référence à résultats sourcés.
- Advanced Modeling / SI4 3D : modélisation 3D RÉELLE (pas démo). IDE Pro 3D : vrai source VS Code + transpileur C#→Three.js réel.
- Clay / Demios / Anti-Gravity : créer la liaison entre ces modules au niveau terminal.
- Fond Cathédrale SI-Spark, intro vidéo Doom, bouton « statut personnel », design system unifié.

## Outils connectés
GitHub (`gh`/git), Linear (project « SI-STUDIO Réforme Totale », milestones P0–P6), Vercel (token **limited** : `list_projects`/`list_deployments`/`delete_deployment` = ACCESS DENIED → inventaire Vercel impossible depuis l'agent ; le reste du déploiement se fait par git push sur `main`).
