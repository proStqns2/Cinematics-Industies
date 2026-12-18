# Phase 0 — Audit de Cinematics Industries / Engineering Lab

**État : audit documentaire, sans changement d’exécution dans cette phase.**  
**Branche auditée :** `arena/49fa6515-cinematics-industies` — code courant poussé jusqu’à `f54c991`.  
**Limite de preuve :** inspection du code et tests existants; aucune session de navigateur utilisateur n’a été exécutée pendant cet audit. Le dernier workflow `Quality gates #9` a réussi `test:all`, `build` et l’installation Chromium/WebKit, puis a échoué à `test:e2e`; Lighthouse n’a pas tourné. Ce résultat est rapporté comme non validé, pas comme succès.

## 1. Résumé exécutif

Le dépôt n’est pas une simple vitrine : il contient déjà plusieurs laboratoires opérationnels côté code (cinématique/ISO 3952, génération SI-Spark, SysML, IDE Pro 3D, SI-SimLab, SI-CAD, conception système, projets cloud, workers et export). Toutefois, ils forment aujourd’hui une **suite d’ateliers distincts dans une SPA React**, et non une workbench unifiée du niveau d’un IDE professionnel. Des tests de noyau prouvent certaines fonctions déterministes, mais les interactions de bout en bout, le lien entre code/blocs/scène et la disponibilité des services cloud ne sont pas établis.

**Choix provisoire recommandé :** conserver React + TypeScript + Vite + Express/Vercel comme chemin d’exécution actuel; composer les fonctionnalités présentes derrière des contrats communs; adopter Monaco comme éditeur (et non cloner VS Code); garder Three.js, React Flow, les Web Workers, Zustand et Supabase là où le code les utilise déjà. Traiter Next.js, Open VSX, un shell réel, un kernel B-Rep, GitHub OAuth et un backend persistant comme des spikes/decisions séparés, pas comme des dépendances à installer en bloc.

**Pas de migration lourde avant validation du propriétaire.** La prochaine action d’implémentation est M1 Workbench & Monaco après son acceptation explicite.

## 2. Inventaire page par page / espace de navigation

Le produit actif est principalement piloté par `WorkshopId` et `activeWorkshop` dans `src/App.tsx`. Les libellés de navigation décrivent l’intention produit, pas une preuve d’exécution. Le statut « partiel » signifie qu’un noyau existe mais que l’expérience professionnelle complète ou son parcours navigateur n’est pas prouvé.

| Page / espace | Entrée observée | Capacités réellement présentes dans le dépôt | Écart principal / statut |
|---|---|---|---|
| Accueil | `/`, `HomePage` | CTA de navigation, espaces mécaniques, demos et callbacks pour ouvrir des ateliers/projets; intro vidéo configurée avec les médias disponibles | Pas encore de mini-IDE code→viewport live en page d’accueil; mesure LCP non disponible. **PARTIEL** |
| Développeur / About | bouton « Qui a développé ce site ? », overlay `DeveloperPage` | page développeur et contrôles vidéo documentés/testés par tests de composants/config | Ce n’est pas un espace projet; aucun itinéraire Contact distinct repéré. **PARTIEL** |
| Cinématique | `WorkshopId: kinematics` | éditeur de mécanisme, exemples, calculs et solveur de fermeture numérique/testé pour 4R et bielle-manivelle dans les suites existantes | pas de parcours E2E récent, preuve de benchmark 200 pièces ni animation GLB validée. **PARTIEL** |
| Liaisons / ISO 3952 | `joints` | catalogue normalisé de 20 types, DOF/torseurs et graphe de liaisons selon fonctions/tests existants | conformité complète de chaque représentation et ergonomie navigateur non certifiées. **PARTIEL** |
| Ingestion média | `ingestion` | interface de chargement et pipeline d’analyse, fallback local explicite selon capacités | vidéo et analyse fournisseur ne valent pas un résultat déterministe; éprouver formats, taille, annulation et erreurs en navigateur. **PARTIEL** |
| SI-Spark / Forge | `spark`, modes Forge | générateur mécanique local/remote, structure vérifiée, pipeline d’agents et Copilot en passerelle; fond Trône responsive ajouté | pas d’IDE génératif complet, les tâches vidéo/web ne sont pas un rendu garanti; parcours E2E échoué en CI. **PARTIEL** |
| SysML Studio | `sysml-home`, `req`, `bdd`, `ibd`, `stm`, `seq`, `uc`, `act` | modèles et vues de plusieurs diagrammes, tests du noyau et export existent dans diverses piles | multiplicité des implémentations UI/modèles et migration non terminée; validation globale des 7 diagrammes en navigateur à faire. **PARTIEL** |
| SysML Advanced | `/sysml-advanced` | shell avancé, schémas, stockage local, audit/diagrammes et tests de noyau | le chemin `src/apps/sysml-advanced` et `src/engines/sysml` coexistent; fusion/adoption complète non prouvée. **PARTIEL** |
| System Design | `system-design` | canvas d’architecture, audits et vues 3D/rendus liés | la page 3D peut ouvrir `simulation-3d-system-design.html`; intégration, persistance et comportements ne sont pas testés de bout en bout. **PARTIEL** |
| Advanced Modeling | `modeling` + tabs | shell qui regroupe SI-CAD, IDE Pro 3D, SI-SimLab et Arduino | ce n’est pas encore une workbench commune (explorer, panes, groupes de tabs, palette, terminal). Arduino est explicitement « en maintenance ». **PARTIEL** |
| IDE Pro 3D | onglet d’Advanced Modeling et SI-Spark | transpileur C# sûr sans `eval`, diagnostics, exemples, éditeur Monaco optionnel/lazy, viewport Three.js et export de scène native; 12 exemples couverts par test antérieur | pas d’Activity Bar/Explorer/Source Control/Debug/terminal réel, Monaco est une vue d’éditeur plutôt qu’un IDE intégré; lien face↔source et sliders exhaustifs non établis. **PARTIEL** |
| SI-CAD | `/si-cad` et onglet Modeling | assemblages, opérations CSG/mesh, analyses masse/inertie approximatives, collisions AABB et Copilot à propositions | pas de solveur de contraintes d’esquisse/DOF complet prouvé, pas de B-Rep; STEP refusé si non vérifiable; export et boucle Undo en navigateur à valider. **PARTIEL** |
| SI-SimLab | `/si-simlab`, `/si-systems` et onglet Modeling | modèles et scripts sûrs sous-ensemble, RK45/BDF2 selon solveur, worker, graphe React Flow DAG, scope/CSV | boucles algébriques refusées par le MVP; le graphe et `.simlab.json` ne sont pas encore un projet persistant canonique; moteurs DC/PID et comparatifs analytiques ne sont pas complets. **PARTIEL** |
| Projets / Multi-Work | menu Projet → `workspace` | tabs locaux, espaces/projets cloud, flux Supabase et collaboration dans l’application | état distant, RLS, synchronisation multi-appareil et récupération de versions exigent des essais utilisateur A/B et backend réel. **PARTIEL** |
| Dossier & Exports | menu Projet → `export` | génération de rapports et plusieurs exports de dessins/données | chaque format n’a pas une validation universelle dans toutes les pages; STEP n’est pas annoncé comme réel lorsque le moteur ne peut le prouver. **PARTIEL** |
| Paramètres | `/settings` | thèmes, compte, configuration fournisseur/API, copilot/console et palette selon callbacks | route-level smoke/accessibilité en navigateur non prouvés; secrets et droits cloud demandent revue. **PARTIEL** |
| Copilot / AI Assistant | bouton Copilot, drawers et Copilots d’ateliers | orchestration LLM serveur, routes sécurisées existantes, outils structurés Zod et propositions d’atelier | pas encore de contexte workbench universel (tabs/sélection/diagnostics), completion inline ni quota partagé global prouvé. **PARTIEL** |
| Extensions & Library | **aucune page de produit trouvée** | extensions internes/thèmes et dépendances sont présentes mais pas de galerie/hôte compatible contributions installables | les cartes de référence sont une inspiration visuelle, pas une preuve de catalogue. Pas d’install count ni notation à inventer. **NON FAIT** |
| Git & CI/CD utilisateur | **aucune page de produit trouvée** | CI du dépôt GitHub Actions, pas un client Git de l’utilisateur | staging/diff/commit/branches, OAuth et logs Actions in-app non implémentés. **NON FAIT** |
| Route standalone système 3D | `/simulation-3d-system-design.html?sim=…` | document statique servi par `public/` et ouvert par System Design | à auditer séparément des composants React : persistance, clavier, export, console, mobile. **NON VÉRIFIÉ** |
| Contact | aucune route/section de navigation repérée | aucun formulaire/endpoint Contact identifié pendant la recherche de source | ne pas inventer une page fonctionnelle. **NON TROUVÉ / À CONFIRMER** |

### Entrées source examinées

- Shell, page mount et mapping des routes : `src/App.tsx`, `src/types/mecha.ts`, `src/components/TopNavHeader.tsx`.
- Accueil / développeur / réglages : `src/features/home/HomePage.tsx`, `src/components/DeveloperPage.tsx`, `src/components/settings/SiteSettingsPage.tsx`.
- Kinematics / catalogue / ingestion : `src/components/workshops/KinematicWorkshop.tsx`, `JointGraphWorkshop.tsx`, `IngestionStudio.tsx`, `src/engine/kinematicEngine.ts`, `src/utils/mechanicalCalc.ts`.
- SI-Spark / AI / workflow : `src/components/workshops/CinematicsSparkWorkshop.tsx`, `src/spark/SiSparkPromptWorkbench.tsx`, `src/engine/sparkMultimodalEngine.ts`, `src/server/llmProviderGateway.mjs`.
- SysML : `src/sysml/SysMLWorkspaceHub.tsx`, `src/apps/sysml-advanced/SysMLAdvancedApp.tsx`, `src/engines/sysml/`, tests `tests/sysml-advanced-core.test.mjs` et `tests/v12-sysml-studio-reform.test.mjs`.
- Modeling / IDE : `src/premium/AdvancedModelingWorkshop.tsx`, `src/premium/ide-pro-3d/IdePro3DStudio.tsx`, `IdeCodeEditor.tsx`, `csharpMeshTranspiler.ts`, `IdeViewport3D.tsx`.
- CAD : `src/apps/si-cad/SICadApp.tsx`, `src/premium/si-cad/SiCadStudio.tsx`, `siCadSchema.ts`, `csgBooleanEngine.ts`, tests `tests/si-cad-workbench.test.mjs` et `tests/v10-sicad-and-ide3d.test.mjs`.
- SimLab : `src/premium/simlab/SiSimLabStudio.tsx`, `src/core/simlab/`, workers associés et `tests/si-simlab-core.test.mjs`.
- Projets / export / System Design : `src/components/workshops/WorkspaceHubWorkshop.tsx`, `ExportDossierWorkshop.tsx`, `SystemDesignCanvasWorkshop.tsx`, `src/components/system-design/`, `public/simulation-3d-system-design.html`.
- Copilot, persistence, API : `src/components/CopilotDrawer.tsx`, `src/core/store/`, `src/core/backend/persistenceManager.ts`, `src/engine/supabaseWorkspace.ts`, `src/server/`.
- Search scope des modules absents : navigation `TopNavHeader.tsx`, union `WorkshopId` dans `src/types/mecha.ts`, toutes les branches de rendu de `src/App.tsx`; aucune page Extensions/Git/Contact n’y est câblée.

### Couverture des preuves à ce point

- **PROUVÉ par suites noyau** : certains calculs déterministes, validations de schéma, simulations de worker, exemples IDE, exports/fichiers de fixtures nommés dans les tests.
- **PROUVÉ en CI sur le dernier commit examiné** : `npm run test:all` et `npm run build` ont réussi dans GitHub Actions. Typecheck et `git diff --check` ont aussi réussi localement sur les changements de navigation/fond.
- **NON VÉRIFIÉ en navigateur** : dernière suite `test:e2e` de GitHub Actions en échec; rapports/logs détaillés indisponibles depuis la sandbox. Lighthouse n’a pas été atteint. Pas de constat de 0 erreur console, de score ≥90 ou de preview fonctionnelle complète.
- **NON VÉRIFIÉ en production** : aucun test authentifié contre les providers, les règles Supabase/RLS et les scénarios d’export complets pendant cette phase.

## 3. Architecture constatée

- Shell client principal React 19 + TypeScript strict + Vite (`src/App.tsx`), navigation par état `WorkshopId`; quelques deep-links dédiés (`/si-cad`, `/si-simlab`, `/si-systems`, `/sysml-advanced`, `/settings`), pas un routeur complet pour chaque atelier.
- Backend Express 5 exposé via API Vercel et mode standalone. Les tâches serverless ne sont pas un shell/worker persistant.
- État UI et projet mêlent Zustand, structures domaine locales, IndexedDB/localStorage et Supabase. Aucun contrat universel fichiers/workspace ne relie encore toutes les pages.
- Monaco, Three.js, React Flow, Rapier WASM, `mathjs`, Zod et workers dédiés sont déjà présents. `@react-three/fiber`, xterm.js, Dexie, isomorphic-git et Open VSX ne doivent pas être ajoutés simplement parce qu’ils sont dans une liste recommandée.
- Sous-projet Next.js/portail existe mais n’est pas le point d’entrée de production établi. La bascule de tout le dépôt vers Next implique risques workers/URLs/API/styles et données.
- Les modules cœur et les gros composants ont une maturité variable; extraction modulaire doit préserver les contrats, plutôt qu’un remplacement total.

## 4. Architecture cible proposée (à valider)

```text
React Workbench Shell (Vite, routes établies, responsive)
├── Activity Bar / Explorer / Editor Groups / Panel / Status Bar
├── Command Registry + Keybinding Registry + Settings schema
├── Project Workspace Contract (ids stables, files, scene, graph, history)
│   ├── Monaco + custom C#/TypeScript/DSL language providers
│   ├── Geometry Service → Worker (validated DSL → typed operations → scene)
│   ├── Simulation Service → Worker (typed graph → solveur → streams)
│   └── Extension Registry (manifest JSON, capabilities allowlist, no arbitrary code)
├── Persistence adapter: IndexedDB offline → Supabase cloud after RLS audit
├── API facade: Express/Vercel, Zod contracts, server-side secrets/quotas
└── Verification plane: unit/integration → Playwright/axe → GLTF validators → LHCI
```

**Contrat de projet canonique proposé** : versionné, IDs stables pour fichiers/entités/commandes; source code, opérations de modèle, graphes, unités et metadata d’export restent reliés par IDs, pas par indices d’array. Les commandes d’édition sont atomiques, diffables, undoables et rejouables; synchronisation cloud est un adaptateur au-dessus, pas une dépendance du calcul local.

**Limites d’exécution** : exécuter dans Worker un DSL strict et borné; aucun `eval`, accès DOM, réseau arbitraire ou secret; un Worker n’est pas une sandbox hostile parfaite. Toute extension tierce s’exécute après revue dans un contexte isolé avec API de capacité minimale. Un shell POSIX véritable nécessite un backend/agent séparé et une autorisation explicite; Vercel ne le fournit pas.

## 5. Build vs buy / décisions proposées

| Domaine | Décision initiale | Alternatives étudiées | Risque / gate |
|---|---|---|---|
| Frontend/routing | **Build sur React + Vite existants**; extraire modules par domaine | réécrire Next App Router; garder portail parallèle | Next apporte SSR mais une deuxième pile, migration et coûts de test; décider uniquement après POC comparant bundle, deep-links, workers, auth et Vercel preview |
| Workbench | **Build shell React**; réutiliser Monaco (licence MIT, sans marque VS Code) | iframe code-server/OpenVSCode Server séparé | Monaco seul n’apporte pas explorer/Git/debug; iframe exige infra persistante, isolation et coût. Toute UI évite le nom/logo VS Code |
| Language services | déclarer les sous-ensembles existants; d’abord API language provider locale | monaco-languageclient + LSP backend | LSP n’est pas nécessaire pour un DSL petit; adopter seulement si plusieurs langages/providers et bénéfice mesuré |
| Projet offline | contrat versionné + IndexedDB; adapter la persistance existante après audit | Dexie nouveau, Supabase seulement | migration risque de perdre snapshots; backup/roundtrip et tests de corruption avant remplacement |
| Viewport/CSG | Three.js existant + kernel Worker typé incrémental | JSCAD, `three-bvh-csg`, OpenSCAD WASM | CSG mesh ne garantit pas robustesse mécanique/B-Rep; benchmark fixtures reproductibles avant choix |
| CAD exact/STEP | **ne pas promettre STEP** avant spike opencascade.js/Replicad ou exporter validé | maintenir GLB/STL/OBJ mesh-only | bundle WASM, mémoire mobile, licences et provenance STEP; rejet par validateur = pas une fonction livrée |
| Block diagrams | React Flow existant + kernel SimLab versionné | nouvel éditeur custom | boucles algébriques/raides nécessitent solveurs et diagnostics spécifiques; test analytique RC/moteur avant UI premium |
| Extensions | registre de plugins interne déclaratif, signatures/hash, APIs allowlist | Open VSX après audit | Open VSX est un catalogue, pas un sandbox; extensions VS Code peuvent supposer Node/native APIs ou données Marketplace propriétaire. Initial starter gallery montre uniquement capacités installables localement; pas de faux compteurs/étoiles |
| Terminal | terminal **simulé à commandes de projet explicitement limitées**, sans prétendre à un shell | xterm.js + WebContainers; serveur Docker distant | WebContainers/licences et compat navigateur à vérifier; backend shell = exécution de code arbitraire, isolation et coûts. Ne pas afficher prompt système fictif |
| Git | spike isomorphic-git + FS browser isolé; GitHub via backend OAuth scope minimum | Git natif distant/iframe d’IDE | persistance quotas et secrets GitHub; jamais token PAT en localStorage. Commencer par local repo sandbox; OAuth/push après threat model |
| IA | passerelle Express déjà présente, sorties JSON Zod, diff explicite/undo | SDK direct navigateur ou fournisseur unique | clés exclusivement serveur/BYOK transitoire, budgets et quotas atomiques à établir; prompts/images sensibles ne sont pas mis dans logs |
| Auth/cloud | garder Supabase existant après vérification schéma/RLS | remplacer backend/database | ne pas supposer que connecté en code signifie policy cloud valide; tests utilisateur A/B et environnement preview requis |
| Tests/CI | Playwright Chromium + WebKit, axe, validators et LHCI sur preview | unit tests uniquement | le smoke CI actuel a échoué; stabiliser selectors/perf et récupérer artifact/reports avant d’affirmer conformité |

## 6. Découpage et dépendances proposés

| Milestone | Scope atomique et critères de sortie mesurables | Prérequis |
|---|---|---|
| M0 Audit | inventaire, ADR, architecture cible, critères et issues atomiques; décisions du propriétaire écrites | — |
| M1 Workbench & Monaco | shell accessible, explorer/tabs, keybindings/palette/quick-open, panels, settings et storage; tests de clavier/E2E | M0 accepté; contrats d’ID/projet |
| M2 Viewport 3D & Kernels | DSL limité en Worker, scène, params, diagnostics ligne, mapping code↔objet, export vérifié | M1; spike moteur et budget mobile |
| M3 Block Diagram | ports typés, graphe éditable, Run/Stop, solveur et résultats/scopes validés analytiquement | contrat projet M1; partager des unités avec M2 |
| M4 Extensions & Themes | manifests/capabilities, installer/disable/désinstaller réels, themes live, gallery honnête | M1 + menace/sandbox; pas d’Open VSX sans ADR |
| M5 Git/CI | repo browser isolé, staging/diff/commit/historique tests; OAuth/GitHub Actions en étape distincte | M1 persistence/security review; authorization decision |
| M6 AI Assistant | contexte fichiers/selection/problems, diff éditable/accept/reject/Undo, endpoints contrôlés, quotas | M1 command/tool registry; M2 DSL et schémas métier |
| M7 Polish/Perf/Sécurité | responsive, CSP/auth/quota, audit deps, tests E2E multi-browser, axe, LHCI ≥90, exports validators, guides | critères appliqués continuellement, release gate sur tous les milestones |

## 7. Questions à valider avant M1

1. Confirmer **React + Vite reste le chemin de production** pour ce chantier; le POC Next est séparé et ne change pas les ressources/alias Vercel.
2. Confirmer que M1 est un **IDE web custom**, pas une distribution Microsoft VS Code, et que la référence visuelle peut s’inspirer de ses conventions sans reprendre identité graphique/propriétaire.
3. Confirmer le périmètre local/offline prioritaire : IndexedDB pour ouvrir/sauver projets sans compte; cloud Supabase demeure une fonctionnalité secondaire jusqu’aux tests RLS.
4. Décider si le futur Git reste dans le navigateur en dépôt virtuel ou si un backend Git est souhaité; la seconde voie demande décision de coût/credential/security.
5. STEP fiable est-il un besoin bloquant? Si oui, accepter un spike kernel B-Rep séparé et ne pas livrer comme export réel avant validation d’un fichier indépendant.
6. Les counts/ratings de la capture d’inspiration sont des données de marketplace non fournies : choix recommandé = ne pas les afficher tant qu’ils ne viennent pas d’une API autorisée et testable.

**Gate :** M1 reste en backlog et aucun changement d’exécution lourd n’est commencé tant que les choix ci-dessus n’ont pas de réponse/validation.
