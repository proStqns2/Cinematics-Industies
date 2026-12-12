# SI-Systems — index de recherche et d’architecture

**État au 2026-12-05 :** les rapports de référence et un premier workbench réel sont livrés; les runtimes externes et la simulation complète ne le sont pas.

Les rapports détaillés sont séparés comme demandé :

- [`UNITY_ARCHITECTURE.md`](./UNITY_ARCHITECTURE.md) — fichiers Unity réellement consultés, concepts Unity, limites de l’inspection et liens source.
- [`GODOT_ARCHITECTURE.md`](./GODOT_ARCHITECTURE.md) — source paths Godot réellement examinés, patterns et points non étudiés.
- [`LICENSE_AUDIT.md`](./LICENSE_AUDIT.md) — Unity Reference Only, Godot MIT/COPYRIGHT, décisions d’intégration et tâches de notices.
- [`SI_SYSTEMS_ARCHITECTURE_MAPPING.md`](./SI_SYSTEMS_ARCHITECTURE_MAPPING.md) — baseline, modules livrés, runtime support, sécurité, limites et prochaines phases.

## Décisions d’intégration

- Le framework et bundler existants restent React 19, TypeScript, Vite 6; les packages Three.js, Monaco, Rapier, Zod et TypeScript existaient avant ce changement. Aucun package n’a été ajouté.
- `src/premium/AdvancedModelingWorkshop.tsx` lazy-load désormais un workbench SI-Systems original dans l’onglet qui s’appelait SI-SimLab. Le chemin canonique est `/si-systems`; `/si-simlab` demeure un alias entrant.
- Le système legacy SI-SimLab, ses moteurs et ses tests ne sont pas supprimés. SI-CAD, SI-SPARK et l’onglet IDE Pro 3D autonome n’ont pas été remplacés.
- Unity et Godot servent de références documentées; aucun code de ces moteurs n’est incorporé.

## Fonctionnalités présentes dans le nouvel onglet

- Workbench avec Monaco, explorer minimal, hiérarchie filtrable, sélection, inspector (nom, position/rotation/scale, couleur, roughness, metalness, wireframe), console, problèmes et état runtime.
- Three.js viewport avec OrbitControls, sélection raycastée, primitives paramétriques, grille, axes, lights, PBR et disposal des ressources.
- Modèle de scène Zod version 1, unité explicite, vérification IDs/parents/cycles et limites, protocole de commandes versionné, opérations atomiques, delete sous-arbre et undo/redo en mémoire.
- JavaScript browser runtime avec sandbox opaque CSP + Worker de script, API d’opérations de scène restreinte et contrôle du timeout. TypeScript transpile par un Worker TypeScript 5.9.3, puis passe dans le runtime JS. Les imports/exports ne sont pas acceptés et le contrôle de types n’est pas sémantique/complet.
- Autosave localStorage, import/export d’un JSON de scène validé.

## Limites majeures

- Aucun navigateur/Playwright ne se trouve dans l’environnement de build examiné; le runtime iframe/Worker doit encore être exécuté en vrai navigateur et tester CSP, cancellation, messages hostiles et performance. Ne pas annoncer le pipeline d’exécution browser en bout-en-bout validé sur la seule base du build et des tests unitaires.
- Le Worker n’est pas, seul, une sandbox. La garantie attendue dépend également de l’iframe opaque, la CSP effective, et de son héritage vers Blob Workers.
- Les runners Python/Pyodide, .NET C#, Godot/GDScript et WGSL ne sont pas configurés. GLSL est encore dans l’ancien IDE Pro 3D, non rattaché au modèle SI-Systems. Rapier WASM existe maintenant via Worker à pas fixe avec colliders primitifs approximatifs; pas de joints, analyse scientifique, engineering validé, timeline, collaboration cloud, AI diff/approval ou export GLB dans ce workbench.
- Aucun feature n’est présenté comme compatible Unity ou Godot.

## Vérification licences et dépendances

Voir `LICENSE_AUDIT.md` pour les précautions Unity/Godot. Aucun code moteur et aucune dépendance n’ont été ajoutés à cette étape. TypeScript résolu localement: `5.9.3`; le rapport de mapping contient les limites de version/API.
