# AGENTS.md — Règles de travail SI-STUDIO (`proStqns2/Cinematics-Industies`)

> Lire ce fichier **et** `docs/MASTER_PLAN.md` (source de vérité, version du plan « Réforme totale — référence build 40af7f5 ») **avant toute modification**.

## Règles absolues (R1–R10)
1. **R1 Preuve** : navigateur réel (`1920/1440/1280/768/390 px`), tests verts, 0 erreur console, `tsc --noEmit` + `npm run build` propres, **et** vérifié sur la prod (`cinematics-industies.vercel.app`, SHA + `/api/version`). « PR ouverte » ne compte pas.
2. **R2 Incrémental** : petites PR atomiques, feature flags, *strangler pattern*, site toujours déployable.
3. **R3 Mesurer d'abord** : tout choix structurant a un chiffre (poids gzip, LCP, INP, CLS, build, FPS) + un ADR dans `docs/adr/`.
4. **R4 Zéro simulation** : pas de résultat codé en dur présenté comme calculé, pas de faux badge (`100 %` sur `0`), pas de `try/catch` silencieux. Non terminé = badge `bientôt` + issue Linear. Non vérifié = badge `Non vérifié`.
5. **R5 Irréversible** : suppressions, force-push, prod, migrations → validation écrite explicite de l'utilisateur.
6. **R6 Secrets** : aucun secret en code, logs, captures ou PR. Jamais de clé API en URL navigateur — variables serveur uniquement (`$GEMINI_API_KEY`).
7. **R7 Médias & droits** : sources remplaçables uniquement, ne jamais retirer un filigrane, documenter dans `docs/credits.md`.
8. **R8 Fin de phase** : rapport avec obligatoirement « Ce qui ne marche pas encore » + validation écrite avant la phase suivante.
9. **R9 Risques** : signaler toute consigne risquée/impossible et proposer 2 alternatives concrètes.
10. **R10 Limites** : dire explicitement tout ce qui n'a pas pu être vérifier (accès, clé, outil, appareil).

## Déroulement des phases
- **Une phase à la fois, dans l'ordre exact** : P0 déploiement → P1 filet de sécurité → P2 architecture → P3 design system → P4 pages fonctionnelles → P5 médias/animations → P6 perf/prod.
- **Stop obligatoire en fin de phase** : rapport chiffré + « Ce qui ne marche pas encore » → **validation écrite** de l'utilisateur avant la phase suivante.
- Checklist bugs P0/P1/P2 (build `40af7f5`) : voir `docs/MASTER_PLAN.md` §3 — routeur IA 404, cohérence clés, fallback WebGL SI-CAD, `<canvas>` IDE 3D, barre `v2.0.1`, Copilote muet, z-index Repères guidés, routage SPA, scores SysML unifiés, tofu polices, troncatures responsive.

## Contraintes d'architecture & produit
- **Déploiement Vercel** : racine du dépôt (`vercel.json` : `npm run build` → `dist/`), canari `/api/version` + badge `build <SHA>` discret en pied de page. ADR : `docs/adr/0001-vercel-root-directory.md`.
- **Rapidité d'ouverture** : routes lazy, `three`/Monaco/WASM/PDF uniquement via `import()`, budgets CI (`≤ 170 Ko` JS initial Accueil/Spark, `≤ 250 Ko` shell ateliers).
- **Modèle unique** : solides, liaisons, repères, exigences et code 3D = source de vérité. Schémas SVG, graphes, tableaux, SysML et 3D = **vues dérivées**. Zéro SVG/HTML brut injecté depuis un LLM.
- **IA serveur** : Gemini Interactions API (`POST /v1beta/interactions`, `gemini-4-hydrogen`, en-tête `x-goog-api-key`) côté serveur uniquement ; sortie JSON validée Zod, ≤ 3 essais ; mode local déterministe honnête sans clé.
- **Copilot & Message (en-tête)** : guidage interactif vers les boutons réels via `data-guide-id` stables, tiroir z-index type `drawer`.
- **Terminal ↔ Schémas** : pont Clay / Deimos / Anti-Gravity typé Zod (`tools/terminal-bridge`), badge d'état réel.
- **SI-CAD 3D & IDE Pro 3D** : code utilisateur compilé en Worker sandboxé → vraie géométrie 3D exportable (GLB/STL/OBJ), **fallback non-WebGL obligatoire**, jamais une démo statique.
- **Dépôts tiers** : extraction sélective uniquement (règle anti-bloat, `docs/MASTER_PLAN.md` §7.4), licences dans `docs/credits.md`.
- **Design system** : palette sémantique unique, z-index nommés, zéro `!important` injustifié, modales maison (zéro `prompt()` natif), polices couvrant FR + math + arabe (zéro tofu).
