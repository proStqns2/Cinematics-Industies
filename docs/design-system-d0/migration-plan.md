# D0 — Plan de migration et options visuelles

**Statut :** ADR-001 et pilote Cathédrale SI-Spark approuvés; phase de pilote isolée en cours. Les points Linear sont des estimations relatives; pas de vélocité d’équipe ou de données de sprint permettant une conversion fiable en dates. Les vagues globales restent bloquées.

## Séquence (strangler pattern)

| Phase | Ordre de grandeur Linear | Scope et livrables | Exit gate / rollback |
|---|---:|---|---|
| **D0 Audit + ADR** | 13 pts | Mesures statiques, baseline technique et Vercel, limites d’audit visuel, recommandations frameworks, art directions, ADR et risques. Issue COR-64. | PO choisit une direction et approuve ADR; tests réels complétés ou waiver explicite. Pas de changement de prod. |
| **D1 Tokens, thèmes, outillage** | 21 pts | DTCG source/compile, alias legacy, thèmes, density, lint progressif, Storybook/Ladle, LHCI/visual baseline. | Output stable, builds/contrast tests et feature flag; rollback au CSS d’avant. |
| **D2 Composants système** | 21 pts | Button/Input/Select/Tabs/Dialog/etc., states/accessibility, composition et docs. | axe + keyboard + visual stories pour variants/schemes. |
| **D3 Backgrounds/motion** | 13 pts | Unique fond lazy et contrôlable, réduction motion, lifecycle vis/hors écran/low-end, benchmark. | Après D1/D2 et vote graphique; pas livrer si les critères frame-time/CPU ne sont pas atteints ou si le fond n’apporte rien. |
| **D4 Spark pilot** | 34 pts | Workbench responsive, panneaux redimensionnables, Focus/Presentation, états réels, feature flag. | Contrats fonctionnels Spark préservés; screenshots/E2E/axe/bundles/perf avant/après. |
| **D5 Vagues UI** | 55 pts | Shell, IDE/workbench, Lab pages, vitrine, autres pages; codemods par lot. | Petite PR/feature flag par zone; rollback et visual E2E pour chaque vague. |
| **D6 Perf/a11y/docs/cleanup** | 21 pts | Comparatif avant/après, dette restante, cleanup, guides et runbooks. | D4/D5 acceptés et budgets mesurés; aucune suppression non prouvée. |

### Ordre des vagues après pilote

1. Spark Studio pilote.
2. Shell global, navigation et themes.
3. IDE/workbenches.
4. Pages Lab (Block Diagram, Extensions, Git).
5. Pages de vitrine/marketing.
6. Reste du site, nettoyage et retrait CSS seulement avec runtime coverage.

Les migrations conservent routes, APIs, stores et comportements existants. Contrats/tests d’interaction sont extraits avant refactor visuel; les codemods ont un dry-run, snapshots avant/après et rollback. Si un workflow est non implémenté, il reste étiqueté « coming soon » et reçoit une issue, il n’est pas remplacé par une animation de démonstration.

## Direction validée par le Product Owner — Cathédrale SI-Spark

Le PO a rejeté les trois propositions graphiques et a fourni l’image personnelle dans Google Drive, `doom image/111.jpg`. Vérification de l’original téléchargé : JPEG 3840×2160 (16:9), 1 555 926 octets; la scène correspond à la salle du trône décrite. Aucune déformation ni agrandissement n’est nécessaire. Le site sert uniquement des dérivés locaux de `public/`, jamais une URL Drive.

La Cathédrale est un thème facultatif de SI-Spark uniquement; la grille de perspective sobre reste le défaut. L’option est protégée par `VITE_SI_SPARK_CATHEDRAL_BG` (désactivé par défaut en production) avec rollback immédiat. L’animation ne porte ni données ni état métier; elle devient statique en mode reduced-motion, OFF et sur mobile, ou s’arrête lors d’une dégradation de performance. Aucun élargissement à d’autres pages sans validation séparée du PO.

Les prototypes générés auparavant ont été rejetés par le PO et ont été retirés du dossier. Les fichiers dérivés optimisés sont audités dans l’issue Linear COR-65; leur existence ne vaut pas validation des budgets d’exécution. Un GIF artistique de 10 s, recomposé depuis l’image source et un traitement atmosphérique lent, est livré dans `artifacts/si-spark/cathedral-motion-preview-10s.gif`; il ne s’agit pas d’une capture d’exécution de l’application ni d’une mesure navigateur.

## Grille d’évaluation du fond (phase D3, mesure à définir avant merge)

- JS supplémentaire minifié/gzip : budget demandé ≤100 Ko (à vérifier contre la baseline), chargé après LCP; un seul canvas de page.
- Frame time mesuré P50/P95 sur machine moyenne; cible budget ≤2ms/frame, 60fps, CPU idle ≤5%, appareils bas de gamme avec fallback static. Ne pas publier ces chiffres avant bench.
- Pause observée : onglet masqué, élément hors écran, `prefers-reduced-motion`, mode économie/low-power, viewport 3D; reprise sans fuite/cadre manqué.
- `axe`/contraste indépendant du canvas; aucun texte dans une région animée dépendant d’une frame ou de la couleur de particle.
- Faire un test A/B de compréhension et focus sans dégrader LCP/INP/CLS; en cas d’échec, préférer B CSS static/aucun fond.
