# F0 — Audit des frameworks, dépendances et performance

**Date de référence : 2026-12-05 (UTC)** · **Branche :** `arena/49fa6515-cinematics-industies` · **Périmètre : audit seulement**

> Aucun code produit, manifeste, lockfile, réglage Vercel ou dépendance n’a été modifié. Ce rapport distingue les valeurs mesurées, les observations statiques et les mesures bloquées. Les résultats de laboratoire manquants ne sont pas remplacés par des estimations.

## 1. Résumé exécutif

- Le dépôt se comporte comme un monorepo Nx/npm, mais n’a pas une seule application/framework : l’app principale est React 19 + Vite 6 + Tailwind CSS 4; un portail Next 15 séparé est explicitement déclaré optionnel; il existe aussi des services Python, Rust/WASM et un worker Cloudflare.
- Inventaire source : 438 chemins Git suivis; 342 fichiers source-like examinés, 154 581 lignes (la mesure « ~155k » correspond donc au comptage fourni, pas à une mesure d’exécution). Sept `project.json` plus la config Nx racine; deux couples `package.json`/`package-lock.json` (racine et portail Next). Pas de `pnpm-workspace.yaml` ni `turbo.json` repéré.
- Le lock racine v3 a 900 entrées `packages` (744 entrées de premier niveau `node_modules` dans le comptage), 45 dépendances directes et 14 devDependencies. Le portail a son lock v3, 3 dépendances directes et 3 devDependencies. `npm ls --all` révèle de nombreuses versions imbriquées, notamment Rapier 0.12/0.21, Express 4/5 et KaTeX 0.18/0.19; le graphe de lock contient 105 noms multi-version selon le scan initial. Cela ne prouve ni un doublon inutile ni une incompatibilité.
- `npm audit` à la racine : 0 vulnérabilité signalée. `npm --prefix services/nextjs-portal audit` : 2 signalements (1 high, 1 moderate), pour `postcss` et `next`; le lock du portail résout `next@15.5.29` et `postcss@8.4.31`. Le portail est optionnel/scaffold, mais ses propres vulnérabilités restent à traiter/qualifier.
- Installation locale : `node_modules` racine ≈1,9 GiB; `services/nextjs-portal/node_modules` ≈358 MiB; `.next` ≈54 MiB. Les dix feuilles CSS suivies totalisent 2 363 lignes; scan statique : 254 `!important`, 1 148 valeurs en px, 916 couleurs littérales, 132 propriétés custom distinctes déclarées, 59 référencées dans les CSS et 1 référence sans déclaration locale. Ce scan n’est pas une analyse de cascade/couverture visuelle.
- **Aucune baseline de production exploitable pour les six parcours demandés.** La compilation Vite lancée dans un répertoire temporaire s’est terminée par le signal de la plateforme (code de sortie `-1`) après la phase de transformation; aucun manifeste/bundle n’a été produit. Chromium/Firefox ne sont pas présents dans l’environnement. Vercel Speed Insights rapporte `hasData: false`. Donc aucun chiffre LCP, INP, CLS, TBT, JS/CSS initial gzip/Brotli, requêtes, FPS ou mémoire ne peut être affirmé.
- Les budgets proposés (shell accueil/Spark JS gzip ≤170 Ko et CSS ≤40 Ko; workbench shell ≤250 Ko gzip; LCP <2,5 s, INP <200 ms, CLS <0,1) restent des **cibles à vérifier**, non des résultats.

## 2. Méthode et limites

| Domaine | Méthode / condition | Limite / confiance |
|---|---|---|
| Manifests/workspaces | lecture de `package.json`, locks, `nx.json`, `project.json`, `vercel.json`; recherche de fichiers workspace | bonne pour les déclarations suivies; ne détecte pas une organisation informelle ou un manifest généré ignoré |
| Usages des dépendances | imports littéraux et chemins source/config/tests; `npm ls --all` | le scan regex ne prouve pas l’inutilité (imports indirects/dynamiques/type-only, CLI/plugins, scripts et résolution conditionnelle) |
| Versions/install size | versions du lock et des manifestes installés; `du -sh`; somme logique par dossier de package pour triage | taille `node_modules` dépend de l’OS, du cache et des fichiers optionnels; pas la taille transférée au navigateur. Les dossiers de paquets peuvent embarquer des dépendances imbriquées. |
| Vulnérabilités | `npm audit --json` pour chaque lockfile le 2026-12-05 UTC | état du registre/advisories à l’exécution; ne couvre pas les risques de configuration, le code applicatif, les dépendances Python/Rust ni la totalité des licences tierces embarquées |
| Publication/licences | métadonnées de lock (version, licence déclarée) et interrogation du registre | le registre a fourni des dates `time.modified` postérieures à la date système de référence. Ces dates sont donc écartées; « latest » n’est pas utilisé pour recommander une mise à jour. Un contrôle de publication/retrait complet et reproductible reste nécessaire. |
| Routes/performance | config LHCI/Playwright, code du routeur; tentative Vite prod vers `/tmp/si-studio-f0-dist` | pas de navigateur disponible; build tué avant génération. Les bundles et Web Vitals sont **non mesurés**, pas nuls. |
| Aspect visuel | inventaire CSS/JSX statique | aucun audit visuel pixel/viewport ou audit axe exécuté en navigateur durant F0. |

Commande de build tentée : `node --max-old-space-size=1800 ./node_modules/vite/bin/vite.js build --outDir /tmp/si-studio-f0-dist --emptyOutDir --manifest`. Elle s’est arrêtée avant l’émission de fichiers; les avertissements de commentaires Rollup sur Zod ne sont pas un rapport de bundle. Le `dist/` préexistant ne contient pas de JS/CSS et n’est pas retenu comme build de référence.

## 3. Manifestes, workspaces et distribution

| Racine | Manifestes / lock | Outil déclaré | Framework et statut observés |
|---|---|---|---|
| Racine | `package.json`, `package-lock.json` v3 | npm via `nx.json` (`packageManager: npm`); Nx `^24.1.1` | `mecha-core-sysml-studio`; React `^19`, Vite `^6`, Tailwind `^4`; app Vite principale |
| `services/nextjs-portal` | manifeste et lock v3 distincts | scripts `npm --prefix`; Nx `project.json` | Next `^15.2`, React 19; explicitement « optional scaffold », pas le portail live |
| `services/scientific-fastapi` | requirements texte, aucun lock Python repéré par l’inventaire | pip/uvicorn | FastAPI + stack scientifique déclarée dans la config du service |
| `services/wasm-solver` | Cargo.toml, aucun Cargo.lock repéré | cargo/wasm-pack | bibliothèque Rust/WASM |
| `workers/si-spark-collab` | config Wrangler | Wrangler 4.x | worker Cloudflare; publication non vérifiée dans cet audit |

Nx détecte les projets web racine, API Express, portail Next, scientific-fastapi, wasm-solver, distributed-compute et pyspark-engine. Vercel est configuré en framework Vite, `outputDirectory=dist`, monorepo manager Nx; le projet pointe sur la branche d’audit mais les métadonnées de déploiement consultées correspondaient à un SHA différent (`84083f2…`) et ne représentent donc pas ce checkout. Speed Insights n’a pas de données. Aucun changement Vercel n’a été fait.

### Graphe simplifié (liens statiques/imports établis)

```mermaid
flowchart TD
  NX[Nx 24 · orchestrateur] --> WEB[App principale React 19 + Vite 6]
  NPM[npm · package-lock racine] --> NX
  WEB --> TW[Tailwind CSS 4 + CSS local]
  WEB --> HOME[Accueil · /]
  WEB --> SPARK[SI-Spark · route shell / modes internes]
  WEB --> KIN[Cinématique · atelier interne]
  WEB --> SYS[SysML Advanced · /sysml-advanced]
  WEB --> CAD[SI-CAD · /si-cad + onglet premium]
  WEB --> IDE[IDE Pro 3D · onglet / outil, pas de deep-link direct établi]
  SYS --> RF[React Flow]
  SYS --> MATH[Math.js]
  CAD --> THREE[Three.js]
  CAD --> CSG[three-bvh-csg + three-mesh-bvh]
  CAD --> CYTO[Cytoscape · graphe de contraintes]
  IDE --> THREE
  IDE --> MONACO[Monaco editor package · usage à confirmer]
  KIN --> MATH
  KIN --> RAP[Rapier worker]
  SPARK --> AI[Google GenAI / AI SDK, appels client/serveur mixtes]
  SPARK --> MOTION[Framer Motion]
  WEB --> API[Express 5 · API Node]
  API --> SUPA[Supabase]
  WEB --> PORTAL[Next 15 optionnel · lock séparé]
  NX --> PY[FastAPI / Python]
  NX --> WASM[Rust/WASM]
  NX --> DIST[PySpark / Spark-Redis]
```

Le diagramme donne les frontières principales recherchées; il ne représente pas toutes les dépendances transitives ni tous les imports. Il y a des moteurs spécialisés qui coexistent; leur seule présence n’implique pas qu’ils soient téléchargés dans chaque route.

## 4. Dépendances directes par rôle — versions et proposition F0

Les versions exactes ci-dessous sont celles des locks/installations locales, non la « dernière version ». Leur présence dans un lock établit qu’une version a été résolue; elle ne certifie pas son usage navigateur, sa publication actuelle ou sa nécessité.

| Rôle | Packages principaux (version lock) | Usage constaté | Proposition — à valider, sans adoption/remplacement en F0 |
|---|---|---|---|
| UI/shell & rendu | React/React DOM 19.3.1; Vite 6.4.6; plugin React 4.7.0 | app racine React; composants route-level en `lazy()` | conserver comme baseline candidate; aucune décision framework sans build/e2e/baseline |
| CSS | Tailwind 4.3.5 + plugin Vite 4.3.5; CSS local | import Tailwind global + 10 fichiers CSS suivis | candidat unique utilitaire + couche CSS tokens/composants à clarifier; vérifier ordre/cascade avant restructuration |
| Icônes/animation | Lucide React 0.511.0; Framer Motion 15.0.1 | import Lucide large (relevé antérieur: 293 occurrences/94 fichiers); alias vers entry direct maison; Motion dans Spark/transitions | garder un seul fournisseur d’icônes et un seul runtime d’animation; mesurer coût initial et vérifier alias exports |
| Graphes/diagrammes | `@xyflow/react` 13.0.3; Cytoscape 3.35.0; D3 selection/zoom 3.0.1; ELK 0.12.2; Mermaid 12.4.1 | React Flow SysML/SimLab; Cytoscape graphe CAD; imports D3/ELK/Mermaid à localiser par feature | rôles possiblement complémentaires; définir propriétaire par rôle et charger uniquement avec feature. EPL/GPL alternative dans la licence ELK demande qualification juridique avant distribution |
| 3D / géométrie | Three 0.187.0; Rapier 0.21.0; Matter 0.20.0; `three-bvh-csg` 0.0.19; `three-mesh-bvh` 0.10.0; gltf-validator 2.0.0-dev.3.10 | Three sur CAD, IDE 3D, SI-Systems et outils; Rapier en worker physique; Matter dans playground; CSG/BVH CAO | établir le contrat: rendu Three unique; moteurs de simulation maintenus séparément seulement si tests physiques justifient les rôles. Vérifier ancien Rapier imbriqué venant de dépendances et licences des WASM livrés |
| Éditeur / documents | `@monaco-editor/react` 4.7.0; KaTeX 0.19.1; PDF.js 4.10.38; jsPDF 4.2.1; html-to-image 1.11.13 | Monaco direct à confirmer dans code (présent dans IDE Pro 3D comme comportement optionnel); KaTeX/PDF imports à inventorier par route | candidats feature-scoped; aucun package éditeur/document dans le shell accueil sans import runtime nécessaire |
| Calcul | mathjs 15.3.0; Effect 4.2.1 | Math.js dans calcul/worker SysML, SimLab, cinématique; Effect pipeline partagé | vérifier frontières worker et poids; préciser si Effect est infra métier ou couche framework propriétaire |
| État/collaboration | Zustand 5.1.0; Zundo 2.3.0; Yjs 13.6.33; y-indexeddb 9.0.12; y-protocols 1.0.7; lib0 0.2.120; idb-keyval 6.3.0 | stores, historique, CRDT, persistance locale | garder un owner unique par type d’état; clarifier chevauchement IndexedDB et tests de taille/cycle de vie |
| IA/API/auth | Google GenAI 3.7.0; `ai` 7.1.1; `@ai-sdk/google` 4.0.133; LangChain Core 1.5.2/LangGraph 1.7.7; Supabase 2.120.0; Express 5.3.0; Helmet 8.3.0; CORS 2.8.6; Zod 4.6.7 | GenAI côté app/serveur; Supabase auth/storage/collab; API Node; code de route à attribuer par paquet | isoler SDKs providers en API/feature; ne pas embarquer clés/SDK serveur dans routes client; clarifier présence de plusieurs abstractions IA avant suppression |
| Tooling/build | Nx 24.1.1; TypeScript 5.9.3; Vite 6.4.6; Tailwind; Playwright 1.66.0; LHCI 0.17.0; Wrangler 4.171.0 | scripts Nx/build/test/perf/worker | Nx/npm restent une baseline de contrôle; fiabiliser exécution build/browser/perf avant comparaison d’orchestrateurs |

Autres dépendances directes du manifeste racine (45 deps + 14 devDeps) sont inventoriées dans les manifestes; leur mapping complet « package → propriétaire, route, version, poids navigateur, poids installé, publication, licence, vulnérabilité, stratégie de retrait » reste une tâche F0 ouverte (COR issue à suivre). Le portail a `next@15.5.29`, React/DOM `19.3.1`, TypeScript `5.9.3`, types Node `22.20.7` dans son lock.

### Résolutions multiples notables

- Rapier direct `0.21.0`, une copie imbriquée `0.12.0`.
- Express direct `5.3.0`, une copie imbriquée `4.22.3`.
- KaTeX direct `0.19.1`, une copie imbriquée `0.18.10`.
- `npm ls --all` trouve aussi de multiples versions de plusieurs utilitaires (Express middleware, `debug`, `d3-*`, `yargs`, `undici`, `@types/node`, etc.). Version distincte n’est pas synonyme de duplication téléchargeable au runtime; quantifier uniquement avec un SBOM et le graphe bundle.
- Installation locale rapportée par `du`: node_modules racine ≈1,9 GiB, portail ≈358 MiB, `.next` ≈54 MiB. Le répertoire racine inclut 59 packages directs mesurés individuellement; les plus volumineux vus incluent Wrangler (~525 MB), Mermaid (~135 MB), Effect (~79 MB), PDF.js (~37 MB), Lucide (~33 MB), jsPDF (~30 MB), TypeScript (~24 MB), Nx (~23 MB), Three (~21 MB), Rapier (~15 MB). Ce sont des tailles de dossiers installés, non de bundle ou de transfert; les tailles ne doivent pas être additionnées à cause des arbres imbriqués.

## 5. Sécurité, licences et cycle de publication

| Contrôle | Résultat observé | Décision/limite |
|---|---|---|
| Audit npm racine | 0 info/low/moderate/high/critical sur le lock racine | bon signal daté, pas une attestation globale de sécurité |
| Audit npm portail | 2 : `postcss` high + `next` moderate; locks `postcss@8.4.31`, `next@15.5.29`; npm propose un fix Next 16.5.2 (major) | priorité à qualifier; aucune mise à jour faite. Le changement de major est hors F0 et exige test de compatibilité/ADR |
| Licences npm racine | dans les 744 entrées `node_modules` de premier niveau du lock, 743 déclarent un champ licence et une (`khroma`) ne le déclare pas dans le lock | générer SBOM/licence complète y compris licences des assets embarqués; ne pas conclure conformité à partir des seuls champs lock |
| Licences notables | la plupart des directes observées MIT/Apache/ISC; ELK déclare `EPL-2.0 OR GPL-3.0-or-later`; axe Playwright déclare MPL-2.0 | faire vérifier implications de distribution; licence du package ≠ avis juridique |
| Publication/version | versions lock/installées présentes et installables localement; le registre a renvoyé des dates de modification postérieures au 2026-12-05 | anomalie de temps/source: dates « latest » écartées; F0 doit recontrôler le statut de publication/maintien à date avec metadata fiables et inclure locks Python/Rust/worker |

## 6. Styles, tokens et cohérence

Dix CSS suivis : `src/index.css`, `src/extensions/design-system/{siTokens.css,siButtons.css,engineering-workspaces.css,modeling-workbenches.css,premium-workspaces.css}`, `src/apps/si-cad/si-cad.css`, `src/apps/sysml-advanced/sysml-advanced.css`, `src/components/ui/LatticeLoader.css`, `src/shared/ui/pro-workstation-shell.css`.

| Mesure statique (10 CSS) | Valeur |
|---|---:|
| Lignes | 2 363 |
| règles CSS approximatives selon scan regex | 896 |
| `!important` | 254 |
| déclarations de couleurs littérales | 916 |
| valeurs en `px` | 1 148 |
| déclarations `z-index` | 12 |
| propriétés custom distinctes déclarées / référencées dans CSS | 132 / 59 |
| variables référencées mais non déclarées dans ces CSS | `--si-card-accent` (peut être défini dynamiquement ailleurs) |
| attributs React `style={{...}}` dans TS/TSX | 194 dans 50 fichiers |

Constat: tokens existent (`siTokens.css`, noms `si-*`, `eng-*`, `sysml-*`, `cad-*`, `doom-*`), mais styles multi-domaines/coquilles coexistent. Un seul fichier comptabilisé avec `@layer`; le scan ne valide pas l’ordre réel des styles générés Tailwind, styles JSX/injectés, feuilles tierces, variables sur `<style>` ou l’usage réel des propriétés. Les règles inutilisées ne sont pas classées comme mortes sans couverture runtime.

Proposition F0 : préserver la couche visuelle existante; produire une carte de tokens par rôle/couleur/espacement/z-index, puis évaluer une convention de couche (`base/tokens/components/utilities`) par contraste/régression et couverture CSS. Aucun renommage, purge CSS ou normalisation dans F0.

## 7. Baseline par parcours demandé

Les valeurs `—` signifient **non mesurées**. Conditions laboratoire prévues pour la prochaine exécution: build de production de ce SHA; navigateur/version précisés; viewport mobile 390×844 et bureau 1440×900; cache froid puis chaud; Lighthouse mobile simulé CPU×4, 3 répétitions minimum et médiane/p75; DevTools/CDP pour requêtes et poids transférés gzip/Brotli; mesure d’interaction pour INP; état d’ouverture/jeu de données identique documenté. Il faut aussi faire un test de laboratoire desktop pour les workbenches et publier les traces/screen captures comme artefacts.

| Parcours | Entrée / routage constaté | JS initial gzip / CSS gzip | LCP | INP | CLS | TBT / requêtes | État F0 |
|---|---|---:|---:|---:|---:|---:|---|
| Accueil | `/` | — | — | — | — | — | config LHCI existante, pas de run vérifiable |
| Cinématique | atelier interne sur shell `/`; aucun deep-link autonome établi | — | — | — | — | — | nécessite navigation/fixture stable pour benchmark distinct |
| SI-Spark | modes et ateliers dans shell `/` | — | — | — | — | — | fond responsive différé selon test statique antérieur; pas de capture/perf actuelle |
| SysML Advanced | `/sysml-advanced` | — | — | — | — | — | route standalone détectée |
| SI-CAD | `/si-cad` ou onglet Advanced Modeling | — | — | — | — | — | route standalone détectée |
| IDE Pro 3D | onglet Advanced Modeling ou outil SI-Spark; pas d’URL directe identifiée | — | — | — | — | — | établir fixture d’ouverture (deep-link ou navigation automatisée) |

LHCI est configuré avec une seule exécution mobile pour `/`, `/si-cad`, `/si-simlab`, `/sysml-advanced`, throttling simulé et CPU×4; seuil performance et a11y 0,9. Il ne couvre pas explicitement Cinématique distincte, SI-Spark distinct, ni IDE Pro 3D et ne fixe pas actuellement le critère budget d’octets initial. Les cibles proposées par le demandeur : Accueil/Spark shell JS initial ≤170 Ko gzip et CSS ≤40 Ko; shell workbench ≤250 Ko gzip; LCP <2,5 s, INP <200 ms, CLS <0,1. Le TBT, la mémoire, le démarrage WebGL et le FPS doivent être ajoutés pour les workbenches, sans les substituer à INP.

### Apparence / accessibilité

Aucun screenshot navigateur F0 n’est disponible: navigateur Playwright absent et build local non terminé. Les 254 `!important`, 916 couleurs littérales, 1 148 longueurs en px et 194 styles inline signalent une **surface à cartographier**, pas une preuve de défaut visuel. Il faut contrôler en écran étroit/large, zoom 200 %, reduced motion, contraste, clavier/focus, chargements de vidéo/3D et états vides/erreur.

## 8. Matrice décisionnelle « un framework par rôle »

Règle demandée : pour chaque rôle stabilisé, nommer un propriétaire et une version exacte, fixer un budget, une licence validée et une procédure de sortie. Jusqu’à confirmation, les décisions ci-dessous sont des hypothèses réversibles.

| Rôle fonctionnel | Candidat de référence actuel | Proposition provisoire | Évidence manquante avant sélection finale |
|---|---|---|---|
| Orchestration de repo | Nx 24 + npm | conserver le couple pour la baseline, ne pas introduire pnpm/Turbo | temps/cache build mesuré sur clean CI, cohérence portail lock séparé |
| UI SPA et routes | React 19 + Vite 6 | rester candidat unique pour l’app principale; aucun Next SSR généralisé sans KPI | TTFB/SEO requis, mesures routes, analyse duplication entre apps |
| CSS | Tailwind 4 + CSS/tokens locaux | pas de second moteur CSS; formaliser ownership de cascade/tokens | coverage runtime et comparatif accessibilité/régression |
| Graphe éditable | React Flow | propriétaire des graphes React/diagrammes; Cytoscape uniquement graphe spécialisé si preuve d’avantage CAD | fixture identique 100/500/2k éléments, gestes, CPU/mémoire et licence |
| Layout de graphes | ELK | isoler au Worker/feature si usage établi | poids réel, licence EPL/GPL alternative validée, cold start |
| Vue 3D | Three.js | renderer unique candidat | taille par route, appareils, WebGL memory/context restore, FPS |
| Simulation physique | Rapier 3D vs Matter 2D | maintenir séparation de rôle seulement si besoins 3D vs 2D sont confirmés; aucune fusion à l’aveugle | benchmark déterministe, exactitude/units, copie Rapier 0.12 et provenance |
| Moteur CSG | three-bvh-csg + BVH | rôle CAO dédié, pas framework UI | fiabilité géométrique et paquet de la route SI-CAD |
| Éditeur de code | Monaco | charger seulement en IDE Pro 3D | usage réel/import runtime et coût worker initial |
| État local / undo | Zustand + Zundo | un store autoritaire par feature, décision après graphe d’état | duplication, historique mémoire, restauration/compatibilité |
| Collaboration | Yjs + Supabase | Yjs CRDT client + transport serveur si ownership démontré | taille du document, offline/reconnect, auth, worker edge costs |
| Validation schéma | Zod 4 | garder comme candidat unique de parsing applicatif | comparer schémas/transpilation seulement si conflits prouvés |
| IA/provider | Google GenAI, Vercel AI SDK, LangChain/LangGraph | aucun framework IA global; propriétaires serveur par capacité/provider, imports client audités | package-to-route et secrets, licences, bundle client exact |

## 9. RFC et ADR provisoires

### RFC F0 — frontières de frameworks

1. Chaque package direct doit avoir un rôle, propriétaire technique, feature/route importatrice, version verrouillée, statut de maintenance/publication, licence et issue/raison de sortie.
2. Les frameworks runtime ne sont importés que par le rôle assigné; les SDK serveur restent côté serveur; les packages lourds sont lazy/worker/feature scoped seulement si la trace runtime l’atteste.
3. Le shell accueil/Spark et chaque workbench ont des budgets gzip distincts; aucun framework n’est accepté si son coût dépasse budget sans ADR et arbitrage produit mesuré.
4. Un changement est comparé avec même commit/route/données/navigateur/conditions; médiane de 3+ runs et résultats bruts versionnés; fonction et accessibilité sont des garde-fous.
5. Sortie: enlever les imports et tests de l’ancien propriétaire, valider compatibilité, données persistées/undo, export/import, licence et rollback, puis mesurer les bundles et Web Vitals post-changement.

### ADR-001 (proposé, non accepté) — ne pas migrer le shell vers Next en F0

**Contexte :** app Vite/React active, Next 15 facultatif séparé; la config Vercel actuelle est Vite/dist; aucun RUM disponible; Next lock isolé et vulnérabilités npm audit. **Décision proposée :** conserver Vite comme candidat de référence du shell jusqu’à mesure route par route; ne pas adopter Next/SSR en F0. **Conséquences :** évite le coût et le risque d’une migration prématurée; ne tranche pas SEO/SSR pour des pages qui n’ont pas été mesurées; le portail optionnel demeure sous son propre audit de sécurité. **Réouverture :** besoin produit indexable/TTFB mesuré et comparatif reproductible Vite/SSR sur mêmes routes, ainsi qu’un plan de correction Next/PostCSS.

### Risques à suivre

- Build de référence non reproductible à ce runner; donc budgets de bundle/perf et rapports par route restent inconnus.
- Outils d’évaluation navigateur/CI existants (Playwright, LHCI) non utilisables ici sans navigateur; les configs couvrent insuffisamment les expériences clés.
- Next/PostCSS vulnérables dans le lock optionnel; l’upgrade proposée est majeure.
- Multiplicité de moteurs/frameworks par spécialité et versions dédoublées alourdissant maintenance, lock/installation et risque de bundle.
- Licence ELK `EPL-2.0 OR GPL-3.0-or-later` à faire examiner; inventaire licence limité aux déclarations de paquets npm.
- Plusieurs ranges de manifests en `^`; les versions réelles sont dans le lock, mais règles de mise à jour/versions épinglées, propriétaire et plan de sortie ne sont pas formalisés globalement.
- Système CSS hétérogène (254 important, styles inline et tokens à portées multiples); risque de régression si purge/normalisation sans capture/coverage.

## 10. Grille d’évaluation proposée

Score 1–5 et preuve requise par route/candidat; pondération indicative à valider avant comparaison. Une obligation légale/licence/sécurité bloquante ne peut pas être compensée par un score de performance.

| Critère | Poids proposé | Preuve mesurable |
|---|---:|---|
| Fonctionnalité / exactitude du domaine | 20 % | mêmes scénarios, sorties/solveurs/exports conformes; tests existants + référence indépendante |
| Poids navigateur/perf initiale | 20 % | gzip/Brotli initial et total par route; requêtes; LCP, INP, CLS, TBT; médiane et traces |
| Interaction/rendu workbench | 15 % | temps de réponse gestures; FPS p50/p95; mémoire; tailles de graphes/scènes fixées |
| Fiabilité/accessibilité | 15 % | e2e; clavier; axe serious/critical; reduced motion; erreurs/reload; données persistées |
| Maintenabilité/interopérabilité | 10 % | diff de code, types, releases, API migrations, imports/esbuild graph |
| Install/build/CI | 8 % | durée cold/warm, cache hit, install size, mémoire max, reproductibilité lock |
| Licence/publication/sécurité | 7 % | SBOM, licence effective des fichiers livrés, provenance/version publiée, audit advisories |
| Sortie/rollback | 5 % | owner, version épinglée, export de données, critères de dépréciation, scénario rollback testé |

## 11. Plan par vagues F0–F7 (séquencement proposé, aucun déploiement)

| Vague / jalon | Livrable mesurable / gate |
|---|---|
| F0 — inventaire et baseline | figer manifests, SBOM/licences/audit, graphe package-route, six parcours mesurés, capture responsive, RFC + ADR proposés; aucune modification produit. **Gate actuel : partiel** car navigateur/build manquants. |
| F1 — budgets et instrumentation | établir pipeline de build/browser reproductible et artefacts; budgets attribués route/rôle; démontrer 3 exécutions médiane et zéro donnée simulée |
| F2 — architecture route/rôles | décider propriétaires/routes et modèle workspace à partir de preuves; un ADR par décision structurante; pas de migration avant acceptation |
| F3 — fondation UI/styles | définir tokens/cascade/a11y sur routes pilotes avec screenshots avant/après et tests de non-régression |
| F4 — diagrammes/graphes | benchmark comparatif sur fixtures identiques et transfert vers propriétaire choisi; préserver données/export |
| F5 — 3D/simulation/CAD/IDE | benchmark 3D/physics/editor et validations exactitude, FPS/mémoire/taille de scène |
| F6 — collaboration/IA/backend | frontières client/serveur, coûts de démarrage, secrets/auth/licences, latences et scénarios hors-ligne |
| F7 — adoption graduelle/exit | canary feature flags, budgets en CI, monitoring, compat migration données, rollback prouvé et suppression des dépendances remplacées |

Les estimations Linear sont des tailles en points (1/2/3/5/8) proposées pour triage; aucune date ni échéance n’est inventée. Les éléments futurs sont backlog/planned et ne constituent pas une autorisation d’implémenter une migration.

## 12. Suivi et prochain gate utilisateur

Linear: projet **Frameworks & Performance Architecture** créé dans l’équipe Core Projects, avec jalons F0–F7 (sans dates). Issues présentes: `COR-74` (F0 gate, In Progress), `COR-78`/`79`/`82`/`86` (sous-tâches F0, Todo) et `COR-77`/`85` (F1 backlog). Estimations, labels et états ont été renseignés; relations `blocks` ajoutées et vérifiées entre sous-tâches F0 et `COR-74`, puis F0→F1-01→F1-02. Les jalons F2–F7 existent mais leurs issues mesurables n’ont pas été créées: les créations parallèles ont renvoyé l’erreur Linear `Entity not found in validateAccess: projectId` et l’outil a explicitement demandé de consulter l’utilisateur avant de réessayer, pour éviter un doublon après mutation partielle. **Aucune nouvelle tentative d’écriture n’a été faite.** Reprendre les issues F2–F7 seulement après autorisation utilisateur.

F0 n’est pas complet tant que les six baselines réelles, le graphe exhaustif package→route et les preuves licence/publication des 744 entrées + locks non-npm n’ont pas été capturés. Aucun code, dépendance, réglage de déploiement ni framework ne doit changer sans approbation de phase.

**Prochaine validation demandée :** approuver le RFC/ADR comme direction de travail (pas comme adoption), autoriser la poursuite des créations Linear F2–F7 après l’erreur partielle, et autoriser l’exécution instrumentée du build/E2E/audit navigateur dans un runner équipé ou fournir les artefacts CI de ce SHA. Après cela, compléter les valeurs — ou documenter précisément la cause d’impossibilité — avant tout travail F1+.
