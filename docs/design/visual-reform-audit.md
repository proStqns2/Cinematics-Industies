# Audit visuel — SI Spark, SysML et Systems Design

## Constat avant intervention

L’application repose déjà sur des outils d’ingénierie réels (canvases React Flow/SVG, stores de projet, analyse et génération). La faiblesse principale tient à la présentation et à la hiérarchie, pas à l’absence de fonctions.

- **SI Spark** (`CinematicsSparkWorkshop`, `SiSparkPromptWorkbench`) : grande barre flottante en pilule, surcharge de choix et fond Sanctum plein écran activé par défaut. Le prompt et l’aperçu existent, mais l’identité créative est en concurrence avec l’habillage DOOM et les panneaux denses.
- **SysML** (`SysMLWorkspaceHub`, `SysMLStudioCanvas`, palettes et inspecteur) : base fonctionnelle de modélisation multi-diagrammes, mais barre supérieure très tassée, labels et actions de styles hétérogènes, identité du modèle peu persistante. Le canevas et les éléments sont déjà interactifs; il faut clarifier la structure sans toucher aux sémantiques.
- **Systems Design** (`SystemDesignWorkshop`, `SystemDesignVisualStudio`) : contenu riche (blueprints, métriques, audit, canvas 2D/3D), mais rendu de type formulaire à largeur limitée, grands groupes d’actions concurrents et accentuation cyan trop proche de SysML.
- **Socle partagé** (`TopNavHeader`, `index.css`) : palette presque entièrement graphite/cyan, nombreuses variantes de surfaces ad hoc et usage transversal de grands rayons/effets glow. Les trois espaces héritent aussi du même chrome global.

## Direction adoptée

- **Fondation partagée** : graphite neutre, surfaces en niveaux explicites, traits fins, focus clavier visible, densité d’outil et respect de `prefers-reduced-motion`.
- **SI Spark — Forge d’innovation** : charbon/ivoire avec accents cuivre et jade. Fond géométrique sobre, le décor cinématique devient explicitement opt-in; la génération mécanique et son aperçu restent le centre.
- **SysML — Atelier de modélisation** : ardoise/bleu d’ingénierie, canevas quadrillé et commandes groupées. Priorité au diagramme, au modèle actif et à l’inspection; aucune modification des types ou règles SysML.
- **Systems Design — Salle d’architecture** : graphite/bleu acier avec accent ambre réservé à l’analyse et aux risques. Largeur de travail étendue, contexte d’architecture et métriques exposés avant le canvas.

## Garde-fous d’implémentation

Aucune dépendance UI/animation supplémentaire : le dépôt utilise déjà React, Tailwind, Lucide, Framer Motion et React Flow. Les nouveaux en-têtes ne simulent pas d’actions; ils appellent les fonctions métier existantes. Les canvases et les flux de persistance restent inchangés.
