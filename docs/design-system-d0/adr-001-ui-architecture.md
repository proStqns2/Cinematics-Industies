# ADR-001 — Architecture du Design System Cinematics Industries

- **Date :** 2026-12-05
- **Statut :** Proposé pour validation D0 — non implémenté.
- **Décision applicable :** après acceptation écrite D0; ne pas lire ce document comme autorisation de commencer D1.

## Contexte mesuré

Le dépôt compte 124 059 lignes TS/TSX, 10 CSS, 121 propriétés CSS personnalisées, 4 487 valeurs hex et 3 860 occurrences `px` dans TS/TSX/CSS. Tailwind v4.3.5, CSS global + cinq feuilles sous `src/extensions/design-system`, styles domain-specific, composants custom et quelques libraries d’animation/UI coexistent. Aucun Radix, Storybook, Ladle, Style Dictionary, Stylelint ou ESLint direct n’est installé. Il existe deux palettes sombres (SI-Studio/SI-Spark), pas de scheme clair ou contrasté global. Le build est bloqué sur ce runner et aucun bundle final/Lighthouse/FPS n’a été mesuré.

## Options

| Option | Avantages | Coûts/risques | Décision proposée |
|---|---|---|---|
| Garder chaque style local et ajouter des règles seulement pour Spark | Aucune migration massive immédiate | Variantes se reproduisent, thèmes ne se propagent pas, composant du pilote ne peut pas être référence; stocke la dette au lieu de l’exposer | Rejeté comme architecture cible; acceptable comme transition par feature flag. |
| Remplacer globalement l’UI par une suite externe | Accès rapide aux composants standard | Nouvelle dépendance lourde, styles diffèrent, migration risquée/monolithique, test de non-régression des fonctionnalités métier coûteux | Rejeté. |
| Tailwind 4 + tokens CSS variables + composants projet composés; Radix sélectif | Préserve l’existant, styles portent un seul contrat sémantique, codemods progressifs, domaine UI séparé | Nécessite architecture tokens/aliases, lint par scope, accessibilité et maintenance du kit projet | **Choix proposé.** |

## Décision

1. **Conserver React 19 / Vite 6 / Tailwind 4** comme runtime/frameworks UI. Pas de changement de routeur ou de bundler sans preuve liée à l’audit.
2. Adopter un fichier source compatible DTCG/W3C pour primitives + sémantiques et produire les CSS variables au build. Évaluer **Style Dictionary** en build/dev only, poids, licence, compatibilité et diff généré; garder un équivalent petit si le plugin n’apporte pas assez de valeur. Aucun compilateur token dans l’app bundle.
3. Tailwind doit consommer les custom properties, et non créer une deuxième palette utilitaire. Les classes arbitraires sont d’abord migrées sur les surfaces D1/D2; une règle de lint devient ensuite error dans ces répertoires. Valeurs dynamiques de géométrie/mesure/visualisation et data color sont allowlistées explicitement.
4. Centraliser l’identité des composants dans un package du repo, API composable et contrats de variantes/states. Évaluer **Radix Primitives** pour les interactions Dialog/Popover/Tabs/focus trap; vérifier licence/poids/a11y en D1 avant ajout. Réutiliser les patterns shadcn uniquement comme pratique de composition, sans copier un catalogue opaque ni basculer tout le site.
5. Garder Lucide React comme jeu d’icônes. Garder Framer Motion seulement sur animations d’état complexes; CSS transform/opacity et transitions tokenisées sont le choix par défaut. Pas de deuxième lib de motion.
6. Storybook avec addon d’accessibilité est le candidat proposé à D1 car il peut rendre tous les états et schemes testables; il reste dev-only. Comparer à Ladle sur builds, CI, integration Vite, axe, licence et poids avant adoption.
7. Une API de theme (`data-theme`/CSS variables) gère dark, light, high contrast, densité et « reduce motion » avant hydratation. Fournir alias de compatibilité au début; pas de flash de theme.
8. Conserver les libs métier Three/React Flow/Monaco/ELK/Rapier au niveau de leurs workbenches; route-splitting, chunk manifests et budgets mesurés plutôt que suppressions générales.
9. Un seul canvas d’ambiance partagé au niveau shell si les benchmarks et le vote confirment sa valeur. L’environnement 3D/IDE désactive ou statifie cette couche; pas de canvas global si le coût dépasse l’enveloppe.

## Architecture cible (logique)

`tokens/source.json (DTCG)` → validate + transform in build → `tokens.css`/theme CSS variables → `Tailwind v4 utilities` + `primitives/ui` → `features/<domain>` → `workbench shell` → `pages`.

`Storybook stories & axe` consomment les mêmes tokens/composants. `LHCI + Playwright snapshots + bundle budget` protègent les routes clés. La production ne télécharge jamais Storybook, parser DTCG, Stylelint ou outils de migration.

## Thèmes et token families proposées

- `color.primitive.*` + `color.semantic.{canvas,surface-1..4,content,muted,border,accent,accent-strong,success,warning,danger,focus}`.
- `typography.{family,scale,line-height,weight,tabular-numeric}`.
- `space.*`, `radius.*`, `border.width.*`, `shadow.*`, `elevation.*`.
- `motion.duration.{micro,fast,normal}`, `motion.easing.*`, `motion.reduced`.
- `zIndex.{base,sticky,menu,popover,modal,toast,tooltip}`; breakpoints names/values; density `comfortable` / `compact`.
- schemes `dark`, `light`, `high-contrast`, plus mapping de compatibilité `SI-STUDIO`/`SI-Spark` jusqu’à suppression approuvée.

## Accessibilité et motion

`prefers-reduced-motion` et un contrôle global persistant choisissent une image/fond statique et limitent micro-transitions. Aucun nouveau blink, shake ou autoplay de contenu. Toutes les commandes sont clavier/lecteur d’écran; contrastes textuels WCAG AA sont testés par screenshots/calculs axe sur dark/light/high-contrast. Motion de fond: lazy après LCP, visibilité + intersection + mode économie/low-end, dégradation au lieu de supposer 60fps; budget final à établir depuis un bench réel.

## Conséquences

- L’app demeure déployable: migration par feuilles et workspaces, non remplacement complet.
- Des styles legacy subsistent jusqu’à couverture de screenshots et de références d’usage; aucune suppression de CSS sur le seul scan statique.
- L’ajout des outils et primitives est différé après comparaison de licence/taille. Pas de dep installée pendant D0.
- Les budgets ≤150KiB pour moteur de fond, ≤2ms/frame, ≥60fps, ≤5% CPU idle sont des critères cibles, pas de mesures déjà tenues.

## Gates

- **Gate 1 :** PO approuve la présente ADR et une direction des maquettes.
- **Gate 2 :** CI/browser baselines acquises ou dérogation écrite explicite pour les mesures manquantes.
- **Gate 3 :** audit licence/supply-chain des outils candidats.
- D1 ne commence qu’après les gates et validation D0 écrite.
