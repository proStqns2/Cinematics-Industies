# D0 — Paquet de décision Design System & UI Reform

**Date de préparation : 2026-12-05 (UTC)** · **ADR-001 approuvée · Pilote SI-Spark en cours**

> Le Product Owner a approuvé ADR-001, la direction Cathédrale sur son image personnelle, ainsi que le pilote SI-Spark isolé avec rollback. Cela n’autorise pas une migration générale : les baselines réelles, budgets de performance et validations accessibilité restent des gates ouverts. Ne pas élargir à d’autres pages avant validation explicite.

## Livrables

1. [Rapport d’audit et baselines](./audit-report.md) — inventaire, scans statiques, pile actuelle, tests exécutés, risques, et limites factuelles de mesure.
2. [ADR-001 — Architecture UI proposée](./adr-001-ui-architecture.md) — garder React/Vite et Tailwind 4; tokens CSS sémantiques; primitives projet; évaluation sélective des dépendances.
3. [Plan de migration et directions visuelles](./migration-plan.md) — strangler pattern, étapes D0–D6, rollback, vagues de migration et enveloppes de performance proposées.
4. **Direction visuelle Spark :** le Product Owner a rejeté les trois concepts générés et a fourni une image personnelle pour le thème Cathédrale (`doom image/111.jpg`, JPEG 3840×2160). Elle remplace les directions conceptuelles; les visuels alternatifs ont été retirés.

## Décisions utilisateur et gate restant

- La direction **Cathédrale** utilise l’image personnelle fournie; les trois alternatives générées ont été rejetées et retirées.
- ADR-001 a été approuvée explicitement.
- Le pilote Cathédrale est limité à SI-Spark, grille sobre par défaut, protégé par `VITE_SI_SPARK_CATHEDRAL_BG`; l’image n’est servie qu’en dérivés locaux.
- Le typecheck et les 14 tests `test:si-spark-phase1` passent. Le build Vite local a été arrêté par la limite de ressources pendant `transforming`; aucun build production réussi n’est confirmé.
- Lighthouse/Web Vitals/FPS/CPU/frame time, axe navigateur et inspection de l’intégration restent des gates ouverts. Un GIF de 10 s composé depuis l’image fournie et les effets prévus sert de prévisualisation artistique seulement; ce n’est ni une capture navigateur ni un benchmark.
- L’aperçu animé est livré dans `artifacts/si-spark/cathedral-motion-preview-10s.gif` (600×338, 50 images, 10 s).

## État de travail

Le projet Linear « Design System & UI Reform » est démarré; COR-64 est *In Progress* et les issues suivantes restent *Todo*. Les points de phase sont des estimations relatives, sans conversion en calendrier. Les maquettes, ADR et roadmap n’entrent pas en vigueur avant l’acceptation explicite.
