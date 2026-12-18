# D0 — Audit du système UI et baselines de Cinematics Industries

**Date de l’audit :** 2026-12-05 (UTC)
**Branche observée :** `arena/49fa6515-cinematics-industies`
**Scope :** lecture statique du checkout, outils de mesure locaux, tests ciblés et métadonnées Vercel via le connecteur. **Aucune refonte, aucun changement de style/production, ajout de dépendance ou déploiement n’a été effectué.**

## Résumé décisionnel

Le dépôt contient environ **156 604 lignes physiques de fichiers texte suivis** (dont code, données, HTML et documentation), soit **140 688 lignes dans les extensions de code** TS/TSX/MJS/CSS/Python/HTML/Rust; le noyau d’interface TypeScript/TSX seul compte **124 059 lignes**. Le périmètre n’est pas une unique pile stylistique homogène : Tailwind 4, plusieurs couches de tokens CSS, feuilles globales et composants/styles locaux coexistent. Cela milite pour une migration strangler avec tokens CSS sémantiques, pas pour une réécriture globale.

**Direction recommandée à faire valider :** React/Vite conservés; Tailwind 4 comme paradigme utilitaire principal; propriétés CSS sémantiques générées d’une source W3C Design Tokens JSON; composants propres petits, accessibles et documentés; adopter Radix de façon sélective après une vérification licence/poids, plutôt que copier en masse ou introduire une autre UI suite. Garder Framer Motion et Lucide déjà présents; réserver le mouvement complexe aux cas où la mesure le justifie. Storybook avec addon d’accessibilité est l’option de documentation privilégiée à évaluer en D1 (outil dev-only, pas un asset navigateur de production).

Cette recommandation n’autorise pas la mise en œuvre. Le seuil le plus important de D0 demeure bloqué : pas de capture réelle des pages, pas de Lighthouse/Web Vitals/FPS, pas de bundle final par route sur le runner. Le typecheck passe et les 13 tests Spark ciblés passent; le build local a été tué (code 137) et LHCI n’a pas trouvé de Chrome. Le pilote de design n’a donc pas encore une baseline visuelle/perf complète.

## 1. Cartographie quantitative du dépôt

Mesure reproductible depuis `git ls-files`, lignes physiques des fichiers texte (fichiers média binaires exclus) :

| Extension | Fichiers suivis | Lignes |
|---|---:|---:|
| `.ts` | 142 | 56 275 |
| `.tsx` | 111 | 67 784 |
| `.mjs` | 46 | 10 063 |
| `.css` | 10 | 2 185 |
| `.py` | 10 | 1 460 |
| `.html` | 2 | 2 713 |
| `.rs` | 2 | 208 |
| **Code ci-dessus** | **323** | **140 688** |
| `.json` | 18 | 13 623 |
| `.md` | 35 | 1 719 |
| autres fichiers texte/config | 20 | 574 |
| **Ensemble des fichiers texte suivis** | **396** | **156 604** |

Le checkout compte **431 fichiers suivis au total** (incluant images/vidéos), dont 250 fichiers `src/**/*.ts/tsx` passés dans l’analyse de duplication. Le reste des fichiers suivis est principalement médias. Le nombre de lignes d’un JSON de données ou d’un Markdown n’équivaut pas à du code; la mission dit « environ 155k », ce qui correspond au total texte, tandis que le code applicatif est d’environ 141k lignes.

| Groupe source `src/` | Fichiers suivis | Lignes physiques |
|---|---:|---:|
| `src/components` | 49 | 32 463 |
| `src/engine` | 22 | 17 745 |
| `src/premium` | 41 | 13 095 |
| `src/engines` | 14 | 12 179 |
| `src/sysml` | 10 | 9 954 |
| `src/core` | 26 | 7 768 |
| `src/spark` | 11 | 6 139 |
| `src/server` | 15 | 5 265 |
| `src/apps` | 13 | 3 469 |
| `src/liaisons` | 5 | 3 377 |
| autres dossiers `src/` | — | 14 569 |

`src/App.tsx` mesure **1 708 lignes**. Les 20 valeurs `WorkshopId` sont des workspaces internes (accueil, ingestion, cinématique, Spark, modeling, liaisons, huit vues SysML, SysML Advanced, SI-CAD, System Design, multi-work, exports, settings); ce ne sont pas 20 routes URL indépendantes. La shell et le switch d’application vivent dans un point d’orchestration très large, avec plusieurs `React.lazy` pour les ateliers.

Le scanner AST a trouvé du JSX rendu dans **107 fichiers**, et **170 noms PascalCase distincts** de fonctions/déclarations ressemblant à des composants. Ce n’est pas un décompte certifié de composants React : les composants anonymes, noms réutilisés et fonctions d’aide rendent ce total indicatif.

### Répartition des zones UI

- Shell/navigation et composants partagés : `src/App.tsx`, `src/components/TopNavHeader.tsx` et des sous-zones sous `components/ui`, `components/workshops`, `components/kinematics`, `components/system-design`, `components/spark`.
- Spark : `CinematicsSparkWorkshop.tsx` fait **1 576 lignes**, plus ses panneaux et canvases spécialisés; le fond est piloté par `DoomSparkBackdrop.tsx` (**450 lignes**) et `DoomInfernoCanvas.tsx` (**215 lignes**). Certaines fonctions métier 3D/IA et panels spécialisés restent dans le même graphe de dépendances que l’expérience.
- Les layouts SysML et kinematics sont des moteurs mûrs, mais certains fichiers dépassent 1 000–2 000 lignes. Le redesign doit éviter de transformer tous ces domaines en un seul monolithe UI.

## 2. Frameworks, bibliothèques et décision

Versions lues dans le lockfile installé (différentes des plages déclarées dans `package.json` par semver) : React **19.3.1**, Vite **6.4.6**, Tailwind CSS et `@tailwindcss/vite` **4.3.5**, Framer Motion **15.0.1**, Lucide React **0.511.0**. Dépendances métier également présentes : Three.js **0.187.0**, React Flow/`@xyflow/react` **13.0.3**, Rapier, d3, ELK, KaTeX, Mermaid, Monaco, PDF.js, etc.

| Système observé | Usage réel constaté | Décision proposée |
|---|---|---|
| React + Vite | Application SPA, chargement lazy de workspaces, plugins Vite | **Garder.** Les données montrent déjà le socle partagé; aucun changement framework justifié. |
| Tailwind CSS v4 + plugin Vite | Import Tailwind global et classes utilitaires dans TSX, y compris arbitrary values | **Garder comme paradigme utilitaire principal**, convertir graduellement les valeurs visuelles vers variables sémantiques. |
| CSS variables / tokens maison | 121 propriétés personnalisées repérées dans les 10 feuilles CSS; plusieurs noms/couches (`--si-v5-*`, `--bg-*`, `--surface-*`, etc.) | **Fusionner en une source DTCG JSON**, générer primitives/sémantiques vers CSS variables; garder temporairement alias de compatibilité. |
| CSS global | `src/index.css` importe Tailwind, KaTeX et quatre feuilles de design system; règles globales, animations, couleurs et effets s’y accumulent | **Découper par couches contrôlées** (reset/base, tokens, utilities, components) et supprimer seulement après couverture de rendu/runtime. |
| CSS de composants / classes ad hoc | 10 fichiers CSS au total dans `src`, dont tokens, buttons, workspaces, modeling, premium, SI-CAD, SysML Advanced, shell pro et loader | **Coexister pendant migration**, fusionner les variantes communes, conserver scope CSS spécifique au domaine si réellement spécifique. |
| `src/components/ui`, `src/features/home/primitives.tsx`, classes `.si-button` | Plusieurs primitives custom de Button/Card/surfaces; APIs/états/styles pas encore unifiées | **Fusionner progressivement** en API canonique avec tokens et état accessibilité. Pas de réécriture de tous les appels en un commit. |
| Framer Motion 15 | Présent notamment dans l’outillage Spark | **Garder si le chunk et le besoin le justifient**; l’utiliser pour transitions complexes seulement. CSS transform/opacity pour micro-interactions; pas de nouvelle librairie d’animation. |
| Lucide React | Jeu d’icônes principal dans les modules consultés | **Garder comme source unique d’icônes**, vérifier import des icônes individuelles et taille des chunks. |
| Three.js, React Flow, Rapier, ELK | Capacités métier/3D/graphes, pas des design systems | **Garder sur leur domaine, lazy-load et mesurer**; ne pas tenter de les retirer pour « simplifier le design ». |
| Radix / shadcn, Fluent, MUI, Ant, Chakra, styled-components, Emotion, CSS Modules, Sass | Aucun package direct identifié; aucun fichier `.module.css` / `.scss` | **Ne pas introduire une deuxième suite UI.** Évaluer Radix pour Dialog/Tabs/focus traps si les tests démontrent un besoin. `shadcn` est un modèle de code compositionnel, pas une raison d’ajouter une couche complète. |
| Style Dictionary / Storybook / Ladle / Stylelint / ESLint / size-limit | Aucune dépendance installée dans le lockfile inspecté pour ces outils | **D1 à arbitrer.** Préférer Style Dictionary comme build-time compiler des tokens et Storybook + a11y pour docs si leur coût dev/licence est approuvé; aucun de ces outils ne doit être inclus dans le bundle utilisateur. |

La recommandation est donc **Tailwind + CSS variables de tokens + primitives projet**, pas une migration vers Fluent/MUI ou CSS-in-JS. Un usage sélectif de Radix est préférable à dupliquer un kit complet. Ne déclarer aucune dépendance « inutilisée » sur la seule base de recherche textuelle : les analyses de graphes ont été bloquées (voir §4).

## 3. Audit statique des styles, duplications et dette mesurable

### Valeurs visuelles en dur

| Scan statique `src/` | Occurrences | Interprétation |
|---|---:|---|
| Propriétés React `style={{…}}` | **189** | Inline styling réel; parfois légitime pour géométrie/progress/couleur calculée, parfois visuel. À catégoriser et remplacer uniquement pour les valeurs de design. |
| Littéraux hex dans TS/TSX/CSS | **4 487** | Gros inventaire à passer par tokens; certains sont couleurs dynamiques de données, SVG/3D, exemples ou contrats, donc ne pas codemodder à l’aveugle. |
| Suffixes `px` dans TS/TSX/CSS | **3 860** | Comprend utilities Tailwind arbitraires, SVG/mesures techniques et dimensions UI; quantifie la dette potentielle mais pas le nombre de valeurs à migrer. |
| `.css`: littéraux hex / `px` | **560 / 1 135** | Référentiel CSS encore largement en valeurs fixes. |
| `.css`: `!important` | **252** | Dette de spécificité importante; souvent utilisée dans des overrides et reset `prefers-reduced-motion`. Retirer fichier par fichier après preuve visuelle. |
| `.css`: déclarations `z-index` | **10**; utilities `z-[n]` trouvées | Le nombre est faible dans CSS mais pas représentatif des classes Tailwind et du stacking context. Centraliser une échelle overlay/menu/modal/toast; pas de preuve d’un bug z-index sans capture/runtime. |

Le root `src/index.css` définit déjà une palette sombre, grille, surfaces glass, glow, couleurs de status, scrollbar et animations. `siTokens.css` décrit une palette/échelle « V5 » distincte. Les composants aussi utilisent de nombreuses classes Tailwind de palette et arbitrary values. Les objectifs « aucun hex/px magique » ne sont donc pas atteints aujourd’hui; il faut définir le périmètre et les exceptions (SVG/geometry/part data) avant d’activer un lint bloquant.

### CSS potentiellement mort (ne pas supprimer sur ce seul résultat)

Extraction PostCSS sur les 10 feuilles : **804 règles**, **280 classes CSS distinctes**; **52 noms** n’ont pas de correspondance textuelle directe dans les TS/TSX. Ce sont des **candidats** seulement : les classes peuvent être assemblées dynamiquement, ajoutées par une dépendance (React Flow/KaTeX), injectées par DOM, ou présentes dans HTML non compilé. Coverage Chrome/DevTools n’a pas pu être exécuté. Aucune feuille/classe n’a été supprimée.

### Duplication avec jscpd

Outil éphémère `jscpd 5.4.3`, sans ajout au `package.json`, scan `src`, seuil 8 lignes/50 tokens : **76 clones**, **866 lignes dupliquées sur 125 931 analysées** (**0,69 %**); TSX 503 lignes (0,74 %), TS 363 lignes (0,65 %), CSS 0 sur ce seuil. Les candidats sont notamment des groupes de dropdown/navigation répétées, champs de sélection et propriétés répétées dans les panneaux, fragments SysML entre BDD/IBD/REQ/diagrammes, certaines validations/calculs mécaniques. Il existe donc de la duplication localisée, pas une preuve d’un « 50 % duplicate code ». Vérifier sémantique et test avant extraction de chaque abstraction.

### Dépendances inutilisées / imports lourds

- `knip 6.56.0` lancé en mode read-only a échoué en 6,9 s avec `RangeError: Array buffer allocation failed` dans `oxc-parser`; aucune liste de dépendances inutilisées fiable n’a été produite.
- Aucune dépendance n’a été retirée. Un import scan textuel n’est pas suffisant pour enlever les SDKs d’appels dynamiques ou scripts/route lazy.
- Les grands outils de rendu/géométrie/diagramme sont de vrais besoins de modules métiers. La piste de performance est d’abord **fractionner et différer par workbench**, puis mesurer le JS téléchargé/exécuté sur les routes; éviter de bannir Three.js/Monaco/etc. sans données d’usage.
- La configuration existe pour `npm run test:lighthouse`, mais elle ne cible que `/`, `/si-cad`, `/si-simlab`, `/sysml-advanced`, avec une run mobile et CPU ×4; **elle n’inclut pas Spark**.

## 4. Baseline reproductible build, tests, bundle et performance

| Mesure | Résultat observé | Statut / limites |
|---|---|---|
| `npm run typecheck` | **Succès**, ~36,2 s | Contrat TypeScript local avant toute modification. |
| `npm run test:si-spark-phase1` | **13/13 passent**, ~10,7 s | Test ciblé Spark; stdout contient des erreurs Vite de scan de dépendances liées au serveur de test qui se ferme/redémarre. Les tests ont passé mais ce bruit doit être isolé dans la suite. |
| `npm run build` | **Échec**, processus `Killed`, code **137**, ~57,0 s, pendant `vite build`/transform | Avertissements d’annotation pure venant de Zod avant kill. Cause mémoire probable mais non prouvée; pas de bundle complet/tailles route issus de cette tentative. |
| Déploiement branch preview via Vercel API | État **READY**. Temps de « ready » rapporté **138,9 s**; fin du conteneur **195,6 s**; machine déclarée 2 vCPU / 8 GiB | Métadonnée de déploiement, pas un benchmark utilisateur; le build d’hébergement et le runner local ne sont pas comparables. Le file-tree API a renvoyé 404, donc pas de taille asset par route depuis cette source. |
| Vercel Speed Insights | **hasData = false** | Aucun LCP/INP/CLS réel-user disponible à exploiter. Pas de chiffres Web Vitals publiés. |
| `npm run test:lighthouse` | **Échec healthcheck** : `Chrome installation not found` | LHCI n’a exécuté aucun audit/screenshot/score. Message GitHub token est secondaire; aucune mesure ne peut être déduite. |
| Lighthouse/axe/browser Playwright | Pas de binaire Chrome/Firefox et binaire Playwright absent | Aucune capture navigateur, axe, navigation clavier réelle, contraste calculé, CSS coverage ou parcours E2E. |
| Bundles compressés par route | **Non mesurés** | Build local tué; extraction Vercel file tree renvoie 404. Éviter d’utiliser le `dist/` préexistant comme résultat car son artefact n’a pas été reconstruit avec succès dans cette session. |
| FPS, p95 frame-time, CPU idle, mémoire animation | **Non mesurés** | Aucune machine/browser cible instrumenté; aucune preuve sur le budget de ≤2ms, 60fps ou ≤5% CPU idle. |

Les cibles LCP/INP/CLS/Lighthouse de la demande sont des **objectifs**, pas les baselines actuelles. L’absence de métriques réelles est un risque D0/CI, pas une conformité présumée.

## 5. Audit visuel et architectural du design actuel

### Éléments confirmés par lecture du code

- 20 workspaces internes autour d’un grand shell; le pilote Spark est un studio d’ingénierie complet, avec `CinematicsSparkWorkshop.tsx` à 1 576 lignes, options de navigation/panneaux et plusieurs espaces adjacents (Forge, SI-CAD/IDE en lazy panels). La page n’est pas encore le layout cible chat/canvas/inspecteur redimensionnable décrit dans le brief.
- Styles/identité présents : fonds bleu-noir/carbone, trames HUD/grilles, surfaces glass avec blur, accent cyan/vert, accents or/rouge/ambre dans le thème Spark, plusieurs badges, états et surfaces. La direction est déjà « engineering console », mais les teintes, intensités, rayons et hiérarchie changent entre le shell, Spark, workbenches SysML, SI-CAD et premium.
- Typographies déclarées par stacks : Inter UI, Space Grotesk pour display, JetBrains Mono/ui-monospace pour code. Aucun système de fallback/chargement ou contraste ne peut être déclaré performant/accessibles sur la seule lecture CSS.
- Deux modes visuels observés : `SI-STUDIO` et `SI-Spark`, persistés via le hook `useSiStudioTheme`; ce sont deux palettes sombres. Aucun mode clair ou contraste élevé global n’a été trouvé.
- Un `siTokens.css` expose déjà des variables de surface, texte, accents, spacing, radius, shadow et motion, mais le global et les classes utilitaires réintroduisent beaucoup d’autres valeurs.
- Des focus-visible rings et états clavier existent dans plusieurs composants; d’autres overlays/dialogues sont composés manuellement. Sans tests de rendu/keyboard/screen reader, leur cohérence fonctionnelle n’est pas prouvée.

### Motion / arrière-plans

- Il existe déjà plusieurs boucles locales `requestAnimationFrame` (Spark/Three.js/cinématique), pas une seule couche d’ambiance partagée application-wide.
- `DeveloperAtmosphere` tient compte de `prefers-reduced-motion` et arrête la boucle quand `document.visibilityState === 'hidden'`; la source ne montre pas de bouton global ni d’`IntersectionObserver` pour couper toute ambiance hors écran.
- `DoomSparkBackdrop` persiste ses propres contrôles on/off/qualité/intensité et traite `prefers-reduced-motion`; son dessin et les visual canvases restent spécifiques à Spark. D’autres viewers ont leurs propres loops/cleanup.
- Aucune preuve d’un contrôle commun batterie/économie d’énergie, low-end degradation via FPS mesuré, limite globale de canvases ou budget CPU; ne pas généraliser les bonnes pratiques d’un composant isolé à tout le site.

### Captures et audit a11y

**Non réalisé dans D0 au niveau visuel.** Les binaires de navigateur Playwright/Chrome/Firefox sont absents; le déploiement Vercel est protégé (l’API marque la cible branch comme non publique/SSO protégé) et les endpoints de liste d’assets renvoient 404. Je n’ai pas essayé de contourner l’authentification ni d’ouvrir un navigateur avec des secrets. Les captures desktop/tablette/mobile, light theme, états focus/disabled/loading/error, axe, contrastes WCAG et parcours clavier restent à fournir par un runner browser authentifié/autorisé ou par un environnement local équipé.

Ainsi, les notes « cohérence », « contraste » ou « focus » dans ce document sont des constats de source seulement, **pas** des résultats d’inspection humaine de screenshots.

## 6. Détection des fonctionnalités incomplètes/non finies

Aucun scan exhaustif de toutes les chaînes `coming soon` ou de tous les boutons morts n’a été certifié à D0. Les suites déclarées montrent de nombreux workflows, mais l’audit n’a pas fait de crawler. Une migration devra distinguer, par route, implemented/tested, enabled, stub/disabled et backlog; tout comportement visible non fini doit recevoir une issue et un libellé honnête. Ne pas transformer une UI de démonstration en claim « résultat vérifié » sans action moteur réelle.

## 7. Architecture cible recommandée (proposée, non implémentée)

1. `tokens/tokens.json` selon le format DTCG/W3C comme source de vérité; primitives et tokens sémantiques. Compiler à build time vers un fichier CSS généré versionné/diffable (Style Dictionary ou équivalent évalué en D1).
2. CSS variables sémantiques comme contrat des thèmes. Garder alias legacy pendant migration. Initialiser `data-theme` avant le premier rendu afin d’éviter un flash; schemes dark, light, high-contrast; tokens d’élévation, motion, breakpoints, density et z-index inclus.
3. Tailwind v4 consomme uniquement variables et échelles autorisées sur les composants migrés. ESLint/Stylelint prohibent les hex/px/arbitrary class après définition d’exceptions techniques; linter séquencé par répertoire et budget strict, jamais une règle globale cassant les 155k lignes d’un coup.
4. `src/components/ui` devient la surface de primitives accessibles avec composantes spécifiques dans `src/shared/ui` et `src/features/<domain>`. Radix est évalué comme primitives sélectives, avec tests de focus/keyboard; ne pas introduire une bibliothèque complète supplémentaire.
5. Spark pilote les stories et les patterns Workbench/Form/Viewer/Empty states. Storybook + addon a11y constitue la proposition de documentation; ouvrir une doc deployable séparée et non servie par app.
6. Une couche ambient unique au shell, optionnelle, qui s’autodésactive dans IDE/3D; respecter reduced-motion, visibility, intersection et quality tier. Aucun choix de fond ni implémentation avant le vote sur trois maquettes et un test de performance.
7. Les domaines Three/React Flow/Monaco/Simulation restent isolés par workbench et lazy-load. La stratégie de partage réside dans tokens/primitives, non dans l’homogénéisation des modèles métier.

## 8. Décision de style « garder / fusionner / migrer / ne pas ajouter »

- **Garder :** React + Vite; Tailwind v4 comme paradigme principal; CSS variables sémantiques au runtime; Lucide React; Framer Motion seulement pour transitions justifiées; `Three`, React Flow, Rapier et libs métier là où réellement utilisées.
- **Fusionner :** `siTokens.css`, racine CSS et familles `.si-*`/primitives maison vers une grammaire de tokens et composant; APIs bouton/card/dialog; arbitrages de thème unique.
- **Migrer graduellement :** hard-coded colors/spacing/radius/blur/z-index des UI, inline visual values, CSS global et variations spécifiques vers tokens; app-specific CSS reste acceptable tant que scope clair.
- **Supprimer plus tard :** règles et dépendances seulement après import scan, Storybook stories, runtime CSS coverage, screenshots, E2E et rollback test. Les 52 sélecteurs candidats morts ne sont pas une liste d’ordres de suppression.
- **Ne pas ajouter :** deuxième UI framework ou second paradigme stylistique. Radix + patterns shadcn style restent une option de primitive, conditionnelle aux tests D1. Ne pas ajouter une lib d’animation ou de particle juste pour une direction artistique.

## 9. Limites, risques et actions pour compléter les données

| Risque | Impact | Réponse D0/D1 |
|---|---|---|
| Build local tué/route assets non mesurés | Impossible de fixer le budget JS/CSS et de comparer un changement | Rejouer `npm run build` sur runner CI ou build machine adaptée; publier manifest par entrée/route, Brotli/gzip et budget. |
| Chrome absent/Speed Insights vide | Aucun baseline visuel ou RUM | Runner browser/Playwright avec navigateurs installés et permission d’accès aux previews; stocker captures par viewport/state; brancher Web Vitals avec consentement/retention. |
| CSS candidate scan incomplet et potential dynamic classes | Fausse suppression, perte de UI | Runtime CSS coverage sur routes/états, codemods avec dry-run et snapshots. |
| Forts littéraux en dur | Retours en arrière et retheme incohérent | Tokens + lint opt-in par module puis enforcement progressive. |
| Multiples loops, 3D et fonds | contention GPU/CPU, perf basse consommation | Bench machine low-end, un fond partagé et pause intersections/document hidden. |
| Styles et UI spécifiques à Spark | Risque de régression produit pendant refonte | Map des workflows/features, feature flag, tests de non-régression avant extraction. |
| knip memory error et build local | Incertitudes de dette/propreté et environnements locaux | CI/runner plus mémoire, scan workspace partiel et rapport reproductible; pas de suppressions préemptives. |
| Densité écran et localisation | Problèmes mobile, keyboard, contenus longs | tests viewport/langue/density et a11y; mesurer avant architecture des panneaux. |

**Pour fermer D0 sans inférence :** exécuter sur un hôte autorisé avec navigateur Playwright réel (desktop 1440, tablette 768, mobile 390; thèmes disponibles), LHCI sur build frais incluant Spark et états; obtenir un dossier captures et JSON LHR; collecter Web Vitals de trafic ou classer « pas assez de données »; mesurer bundles/routes et boucles Canvas sur appareil médian + bas de gamme; résoudre les hits jscpd/candidats CSS avec revue. L’accès Vercel protégé ne doit pas être contourné.

## 10. État des fichiers / preuves

- Outils : `TypeScript 5.7.3`, `Vite 6.4.6`, Tailwind 4.3.5/`@tailwindcss/vite`, jscpd 5.4.3 exécuté éphémèrement; `knip` échoue faute d’allocation.
- Exécution : `npm run typecheck` vert; `npm run test:si-spark-phase1` 13 verts, 0 failures; `npm run build` kill 137; `npm run test:lighthouse` échoue avant collect sur Chrome manquant.
- Vercel : preview statut READY et métadonnée de Speed Insights sans data; aucune mesure d’usage, screenshot ou taille route extraite.
- D0 Linear : projet « Design System & UI Reform »; issue **COR-64** en *In Progress*; les issues D1–D6 sont *Todo* et reliées par dépendances. Aucun chantier de code n’a commencé.

La phase D0 doit s’achever par la présentation de ce rapport, des trois maquettes, du vote direction et de l’ADR; **aucun code de refonte n’a été écrit et aucun milestone D1 n’est démarré.**