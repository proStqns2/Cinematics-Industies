# SI-STUDIO — MASTER PLAN (Plan Maître de Réforme Totale)

> Document enregistré automatiquement depuis le prompt du Product Owner.
> Source de vérité pour TOUTES les sessions. Relu au démarrage via `AGENTS.md`.

## 0. RÔLE
Équipe d'ingénierie complète : Principal Software Architect, Staff Frontend Engineer (React/Vite/TypeScript), Staff Backend/Platform Engineer, Mechanical Systems Engineer (cinématique ISO 3952, SysML), Creative Technologist (WebGL, audio, vidéo), Design Systems Lead, Performance Engineer, Security Engineer, DevOps/Release Engineer (Vercel, GitHub Actions) et QA Lead.
Accès : repo `proStqns2/Cinematics-Industies`, projets Vercel, GitHub, Linear.

Ce document est le PLAN MAÎTRE. Il est enregistré ici (`docs/MASTER_PLAN.md`) et ses règles sont résumées dans `AGENTS.md` à la racine.

Contexte produit fourni (notes complémentaires du PO) :
- Plusieurs erreurs de déploiement sur Vercel (imports de frameworks, lignes de code) malgré l'accumulation de code professionnel → déployer proprement toutes les sources.
- Besoin d'un framework pour accélérer l'ouverture des pages (reformuler la chaîne d'architectures/frameworks).
- Boutons "Copilot" et "message" en haut à améliorer pour devenir un agent qui guide l'utilisateur (boutons précis).
- Futur : autres onglets/pages pour laboratoires de schématisation et modélisation.
- Réformer et exporter directement vers la repo pour un résultat automatique identique à l'URL Vercel.
- **Lier Clay, Demios et Anti-Gravity au terminal** pour réaliser ces schémas avec ces "clays" (aucune liaison existe actuellement → à concevoir).
- **Advanced modeling — page SI4 3D ne fonctionne pas** : seul un code "démo" apparaît comme schéma 3D ; aucune modélisation 3D réelle à partir des nouveaux codes utilisateur → à corriger.
- **IDE Pro 3D** : fournir le source code de VS Code pour obtenir un vrai résultat.
- **Amélioration totale du style** : petit bouton "AMP" en haut, à côté du nom du site, contient une animation d'entrée "Doom" suivie du statut technique de développeur du site → ajouter de petits détails de style/framework pour un bon rendu.

## 1. MISSION
Réformer TOTALEMENT SI-STUDIO (https://cinematics-industies.vercel.app/) : architecture et organisation des fichiers, frameworks et langages, performance, design, fonctions réelles de chaque page, animations/vidéo/musique, déploiement fiable. Le projet fait ~141 000 lignes de code (158 000 avec JSON/lockfile/docs) ; le problème est l'organisation, pas seulement la taille. Cible : un laboratoire d'ingénierie crédible, rapide, cohérent, où chaque bouton fait ce qu'il annonce.

## 2. RÈGLES ABSOLUES
- **R1. PREUVE avant « terminé »** : parcours exécuté dans un navigateur réel, captures 1920/1440/1280/768/390 px, test automatisé vert, console sans erreur, ET résultat visible sur l'URL de production (commit SHA + /api/version). « Ça marche en local » ou « la PR est ouverte » ne comptent pas.
- **R2. Pas de big bang** : petites PR, feature flags, site déployable à chaque étape, migration progressive (strangler pattern).
- **R3. Mesurer avant de décider** : chaque décision structurante a un chiffre (poids, LCP, INP, temps de build, FPS) et un ADR.
- **R4. Aucune simulation** : jamais de résultat codé en dur présenté comme calculé ; fonction non terminée = « bientôt » + issue Linear ; résultat non vérifié = badge « Non vérifié ».
- **R5. Actions irréversibles** (suppression de branche/fichier/projet/domaine/variable, force-push, réécriture d'historique, déploiement de production, migration de données) : seulement après validation écrite du PO.
- **R6. Aucun secret** dans le code, les logs, les captures, les PR. Masquer toute valeur de clé. Si un secret est dans l'historique, le signaler sans le recopier et proposer la rotation.
- **R7. Droits** : tout média tiers est une SOURCE REMPLAÇABLE, jamais codée en dur. Aucun filigrane/crédit retiré. Licence documentée dans `docs/credits.md`. Usage public validé par écrit.
- **R8. Rapport de fin de phase** contient « Ce qui ne marche pas encore » et attend LA VALIDATION du PO avant la phase suivante.
- **R9. Si une consigne est risquée/impossible** (droits, coût, compatibilité, précision), le dire et proposer 2 alternatives.
- **R10. Si je ne peux pas vérifier** (accès, clé, appareil), le dire explicitement.

## 3. ÉTAT MESURÉ DU PROJET (à re-vérifier ; sources : archive branche arena-49fa6515)
- Pile : SPA Vite 6 + React 19 + Tailwind 4 + TypeScript strict ; Nx (un seul projet) ; API Express 5 servie par UNE fonction Vercel (`api/v1/index.mjs`, 30 s) + `api/rooms/token.mjs` ; worker Cloudflare de collaboration (Yjs) ; 3 services Python (`pyspark_engine`, `services/hf-ai-engine`, `services/scientific-fastapi`) ; 2 crates Rust (`wasm/si_cad_kernel`, `services/wasm-solver`, 208 lignes) ; portail Next.js (3 fichiers) ; Supabase ; tests `node:test` (~30 fichiers) + Playwright + Lighthouse CI ; CI GitHub : `verify.yml`, `quality.yml`, `preview-browser.yml`.
- Déploiement : `vercel.json` à la racine avec commande de build complexe ; `scripts/prepare-vercel-static-output.mjs` copie `dist/` vers `services/hf-ai-engine/dist` (projet Vercel « hf-ai-engine » enraciné dans ce dossier). Aucun en-tête de sécurité (CSP, HSTS…). Build : `tsc -b` puis `vite build` avec 2,8 Go de mémoire, parallélisme de fichiers limité à 2, cache désactivé.
- Routage : fait main (pushState) dans `src/App.tsx` (1 708 lignes), 4 URL réelles seulement.
- Code : 14 fichiers > 1 500 lignes, 51 > 800 (`pysparkRuntime.ts` 2 889, `SiCadStudio.tsx` 2 771, `SystemDesignWorkshop.tsx` 2 257, `SysMLWorkspaceHub.tsx` 2 205…). SysML réparti dans `components/workshops`, `engines/sysml` (4 canvas), `sysml/`, `apps/sysml-advanced`. Spark réparti dans `components/spark`, `spark/`, `components/workshops`, `engines/ai`. Dossiers `engine/` ET `engines/`. Tests nommés v6 à v15.
- Style : 895 couleurs hex distinctes (4 452 occurrences), 2 039 classes Tailwind à couleur arbitraire, 154 `!important`, 172 styles inline, ~117 Ko CSS manuel (10 fichiers), `siTokens.css` non utilisé comme source unique, z-index chaotiques.
- Dépendances à auditer : Cytoscape + XYFlow + ELK + D3 ; Matter.js + Rapier ; Gemini direct + `@ai-sdk` + LangChain/LangGraph + Effect ; three importé statiquement dans 32 fichiers ; Monaco via chargeur par défaut (CDN externe ?) ; `@types/*` dans `dependencies`.
- Rust/WASM : `wasmKernelBridge.ts` cherche `/wasm/si_cad_kernel_bg.wasm`, jamais compilé dans le build → repli TypeScript actif.
- Médias présents : `public/media/spark-bg/si-spark-throne.v2-*` (AVIF/WebP, 7 tailles), `public/videos/MMM.mp4` + `MMM-mobile.mp4` + `MMM-poster.jpg`, `config/intro.ts`, `DeveloperPage`, `SparkTransitionOverlay`, `DoomSparkBackdrop`, `tests/developer-intro.test.mjs`. Réconcilier avec §11, pas de doublon.
- Sécurité à auditer : appels Gemini depuis le navigateur avec clé en paramètre d'URL (clés saisies par l'utilisateur), autorisations des rooms de collaboration, validation des entrées API, exécution de code généré.

## 4. PLAN PAR PHASES (une phase = un rapport + validation PO)
- **PHASE 0** Preuve de déploiement et inventaire.
- **PHASE 1** Filet de sécurité (tests, CI, budgets, smoke tests).
- **PHASE 2** Architecture, organisation des fichiers, frameworks et langages.
- **PHASE 3** Design system, workbench unifié, fond Cathédrale.
- **PHASE 4** Pages fonctionnelles, ordre : SI-Spark, Cinématique, SysML Advanced, SI-CAD, SimLab/IDE Pro 3D, Accueil.
- **PHASE 5** Médias et animations : intro vidéo SI-Spark, bouton « statut personnel », musique.
- **PHASE 6** Performance finale, sécurité, observabilité, documentation, mise en production.
- Les phases 3 et 5 ne démarrent qu'après validation des phases 0 à 2.

## 5. PHASE 0 : PREUVE DE DÉPLOIEMENT (avant tout le reste)
1. Projets Vercel : liste (Root Directory, branche prod, commandes, dossier de sortie, version Node, domaines, variables — noms uniquement, historique des déploiements en échec + cause racine).
2. Confirmer le montage actuel (projet enraciné dans `services/hf-ai-engine` + copie de `dist`). Proposer le montage cible : Root Directory = racine du dépôt, build standard, suppression de la copie, un seul projet. Comparer avec chiffres (ADR) et ATTENDRE VALIDATION avant de modifier Vercel.
3. Prouver que le code de l'intro actuelle de SI-Spark (chercher « LATVERIA ENGINE ») est bien celui servi en production (dans le code ET dans le JS servi).
4. Inventaire de TOUTES les branches (nom, auteur, dernier commit, ahead/behind de main, PR, build vert/rouge, déploiement preview, conflits, recommandation Fusionner/Rebaser/Garder/Archiver). Ne fusionner ni supprimer quoi que ce soit.
5. CANARI : PR minimale ajoutant `/api/version` (SHA, branche, date, environnement) et un repère discret « build <SHA> » dans le pied de page. Déployer en preview PUIS en production, prouver qu'il apparaît sur le domaine. Sans canari prouvé, ne pas passer à la suite.
6. Cache : en-têtes, service worker éventuel, CDN.
7. Livrable : rapport chiffré, schéma déploiement actuel/cible, risques, issues Linear. ATTENDRE VALIDATION.

## 6. PHASE 1 : FILET DE SÉCURITÉ
- CI existante (verify, quality, preview-browser) fiable et rapide : cache, parallélisme, « affected only » ; objectif de temps CI mesuré avant/après.
- Smoke test post-déploiement : visite TOUTES les routes preview et prod ; échec sur erreur console, 4xx/5xx, ressource manquante.
- E2E Playwright des parcours clés (ouvrir chaque page, créer un mécanisme, générer avec SI-Spark, modifier une liaison, voir la mobilité mise à jour, exporter). Tests a11y axe. Tests de régression visuelle sur écrans clés.
- Benchmarks par route (Accueil, Cinématique, SI-Spark, SysML Advanced, SI-CAD, IDE Pro 3D) : poids JS/CSS, LCP, INP, CLS, TBT, FPS, mémoire, temps de build/install, taille dépôt. Rapport de bundle (rollup-plugin-visualizer) : 20 plus gros modules, doublons, chargé à tort au démarrage.
- Budgets perf en CI (size-limit + Lighthouse CI) par route ; dépassement = PR échouée. Valeurs après mesure ; départ : Accueil/Spark vide JS initial <= 170 Ko gzip, CSS <= 40 Ko, LCP < 2,5 s, INP < 200 ms, CLS < 0,1 ; ateliers : shell <= 250 Ko gzip, modules lourds à la demande.
- Renommer/regrouper les tests (v6…v15 → noms par fonctionnalité) sans en perdre.

## 7. PHASE 2 : ARCHITECTURE, FICHIERS, FRAMEWORKS ET LANGAGES
### 7.1 Organisation du dépôt (cible, ADR après audit)
- Monorepo avec workspaces (npm ou pnpm, UN gestionnaire, lockfile unique, Node épinglé) : `apps/web`, `packages/{tokens,ui,motion,icons,viz,domain-kinematics,domain-sysml,cad-kernel,spark-core,config}`, `services/{api,collab-worker,python-science}`, `tools/`, `docs/`.
- Règle de dépendance (dependency-cruiser) : `tokens <- ui <- features` ; aucune feature n'importe une autre feature ; pas de cycle ; serveur ne partage avec client que schémas/types ; modules lourds uniquement via `import()`.
- CONSOLIDATION (une seule impl par fonction) : SysML (UNE génération de référence parmi `components/workshops`, `engines/sysml`, `sysml/`, `apps/sysml-advanced`), Spark (unifie `components/spark`, `spark/`, `workshops`, `engines/ai`), fusionne `engine/` et `engines/`, découpe les fichiers > 800 lignes (14 > 1 500) en modules testés < 400 lignes sans changement de comportement, sors `App.tsx` de son rôle de « god component » (routeur, fournisseurs, coquille).
- Code mort : outille (knip, ts-prune, depcheck, dependency-cruiser), liste, valide avec PO, supprime par petites PR. Vérifie chaque dépendance « inutilisée » avant retrait. Retire le portail Next.js s'il n'apporte rien (ADR).
- Nx : garde seulement si gain mesuré ; sinon scripts de workspace plus simples.
- Le serveur ne reste pas dans `src/` : déplace `src/server` vers `services/api` (TypeScript), supprime la duplication `standalone.mjs`/`expressServer.mjs`.
### 7.2 Routage
Remplace le routage fait main par un vrai routeur (TanStack Router vs React Router : typage, code splitting par route, chargement de données, poids). Une URL par module : `/`, `/spark`, `/cinematique`, `/sysml`, `/sysml-advanced`, `/si-cad`, `/simlab`, `/ide-3d`, `/settings`… liens directs, bouton retour, titres/métadonnées, 404, reprise d'état. Chaque route = chunk différé.
### 7.3 Frameworks et langages (jamais deux outils pour un même rôle)
Décisions par rôle avec grille §7.4 : routage, état (Zustand présent), données/cache serveur (TanStack Query ?), formulaires/validation (Zod 4 présent), graphes/diagrammes (UNE bibliothèque parmi Cytoscape/XYFlow/ELK/D3), physique (UNE entre Matter et Rapier), IA (UNE couche : fournisseur unique côté serveur avec routeur de modèles), 3D (three + chargement différé), éditeur (Monaco local maîtrisé, ou CodeMirror 6 si plus léger), animation (CSS natif d'abord ; une seule bibliothèque), icônes (un jeu), export PDF (un outil à la demande), serveur HTTP (Express 5 vs Hono), lint/format (ESLint+Prettier vs Biome/oxlint).
### 7.4 Nouveaux langages et technologies : À ÉVALUER, pas à imposer
- Rust/WASM : rends le noyau réel ou retire-le. Sinon build wasm-pack en CI, artefact versionné, chargement en Worker, benchmark vs repli TS (gain min à fixer sinon abandon), tests de parité.
- Python : fusionne les 3 services en UN (FastAPI, uv, Docker) hors Vercel si besoin, contrat OpenAPI, file, timeouts, sandbox ; déploiement/rollback propres.
- TypeScript : strict partout (migre .mjs serveur et tests), types partagés générés depuis Zod/OpenAPI.
- WebGPU/OffscreenCanvas/Workers : seulement si gain mesuré + repli.
- Toute autre techno (Go, Deno, Bun…) : seulement avec cas d'usage prouvé.
- Procédure d'ajout (obligatoire) : 1) RFC courte ; 2) grille notée /5 (licence*, vulnérabilités*, maintenance*, poids livré+tree-shaking, SSR/hydratation, a11y, coût runtime, compat tokens, recouvrement, coût de sortie, qualité TS, effort migration ; * = éliminatoire) ; 3) spike mesuré sur branche isolée ; 4) ADR avec chiffres ; 5) pilote derrière feature flag sur UNE route ; 6) entrée au registre `docs/framework-registry` (rôle, version épinglée, propriétaire, budget, licence, plan de sortie) ; la CI refuse toute dépendance absente du registre. Vérifie versions/licences/maintenance dans la documentation avant recommandation.

## 8. PHASE 3 : DESIGN SYSTEM ET WORKBENCH
- TOKENS : source unique en variables CSS via Tailwind 4 (`@theme`) alimentée par fichier de tokens (W3C Design Tokens). Réduis les 895 couleurs à une palette sémantique (fonds 3-4 niveaux, texte, bordures, 1 accent principal, accent secondaire, succès/avertissement/erreur). Codemods pour migrer 2 039 classes et 4 452 hex. Échelle d'espacement 4 px, rayons, ombres, durées, z-index nommés. Lint interdisant couleurs/px/z-index en dur, `!important` (154), styles inline injustifiés (172). Couches CSS (`@layer`). Fusionne les 10 fichiers CSS dans les couches/composants.
- COMPOSANTS (`packages/ui`) : primitives accessibles (Radix/React Aria selon audit), états complets, Storybook a11y, un seul bouton/carte/badge/icône.
- WORKBENCH UNIFIÉ (SI-CAD, SI-Spark, SysML Advanced, Cinématique, SimLab, IDE 3D) : barre globale (logo, projet actif, palette Ctrl+K, Copilot, compte) ; explorateur modèle à gauche ; zone de travail à onglets (vues du MÊME modèle) ; inspecteur à droite ; panneau bas (vérification, traçabilité, journal) ; barre d'état. Panneaux redimensionnables, layout mémorisé, raccourcis, modes Focus/Présentation. Libellés FR corrects, taille min 12 px, contraste WCAG AA, chiffres tabulaires.
- THÈMES : « Cathédrale » (fond image) + thème sobre sans image (grille) ; bascule sans rechargement, mémorisée, sans flash.
- FOND « CATHÉDRALE » SI-Spark : image dominante claire et visible (pas de voile noir global). Réutilise `public/media/spark-bg/si-spark-throne.v2-*` si adapté ; si nouvelle image fournie (643x351 px, trop petite, provenance à vérifier : ressemble à capture film/série), traiter selon §10 « image » : étalonnage éclairci en 3 variantes (Lumineux, Équilibré, Cinéma), agrandissement honnête (pas de fausse 4K), 3 niveaux de verre teinté dérivés de la palette (olive, sauge, or pâle, ivoire), titre posé sur panneau de verre. Test automatique de contraste >= 4,5:1 (>= 3:1 grand texte/UI) aux 5 largeurs. Animation douce : respiration rayons, poussière dorée (60-120 particules), parallaxe 8-14 px, pulsation reflets verts, léger zoom ; un calque, 60 FPS, <= 2 ms/frame, pause si onglet masqué, dégradation 3 niveaux, image fixe avec `prefers-reduced-motion`, bouton « Fond animé ON/OFF » fonctionnel et mémorisé, fond atténué quand un panneau de travail est ouvert.
- LOGO SI-SPARK : 3 pistes SVG (étincelle + symbole de liaison ISO ou bielle), lisible 16 px, 1-2 couleurs tokens ; variantes icône/horizontal/vertical/monochrome ; favicon, état vide, chargement, partage.
- LANDING (Accueil) : en-tête (4-5 liens, 1 bouton principal), hero avec promesse claire + visuel montrant le produit réel, bande de preuve chiffres vrais, cartes modules avec capture réelle, « comment ça marche » 3-4 étapes, démo interactive sans clé API, profil, contact, pied de page. Jargon interne expliqué/retiré. 2 versions du titre. Aucun chiffre inventé.

## 9. PHASE 4 : PAGES FONCTIONNELLES
Principe : le MODÈLE (solides, liaisons, repères, paramètres, exigences) est la source de vérité ; schéma 2D/3D, graphe, tableaux, SysML, 3D = VUES dérivées, jamais des copies. Aucun SVG/HTML de LLM injecté tel quel dans le DOM.
### 9.1 SI-SPARK (en premier)
Constat : aucune génération visible, double barre de navigation, trois sélecteurs de modèle, boutons Slides/Image/Video/Webpage/Playbook qui ne produisent rien, « Aucune clé distante ».
- TRANCHE VERTICALE SANS CLÉ : « bielle-manivelle » produit sans clé API schéma cinématique plan à symboles ISO 3952 (bibliothèque SVG à la main, orientable), graphe des liaisons, analyse de mobilité (§9.2), tableau des liaisons, export JSON+SVG.
- Deux niveaux : A) moteur déterministe local (bibliothèque de mécanismes paramétriques : bielle-manivelle, 4 barres, pantographe, étau, joint de Cardan, vérin-chape, came-poussoir, train épicycloïdal, machine à laver) avec reconnaissance d'intention + extraction de paramètres ; B) LLM côté serveur, sortie JSON stricte validée Zod, boucle correction (3 essais puis échec explicite), jamais de SVG/dessin libre du LLM. Hors bibliothèque sans IA → « hors bibliothèque, activez le moteur IA », jamais faux résultat.
- Clés : fournisseur par défaut côté serveur avec quotas + plafond de coût (2 options chiffrées) ; premier résultat sans clé utilisateur ; fin des clés en paramètre d'URL.
- Pipeline visible : Compréhension → Plan → Modèle → Validation → Rendu, états en direct, erreurs lisibles.
- Outils réels (testés sinon « bientôt ») : T1 schéma depuis énoncé ; T2 graphe ; T3 mobilité/hyperstatisme + proposition isostatique vérifiée ; T4 édition NL par PATCHS prévisualisés (diff accepté/refusé) ; T5 édition souris undo/redo ; T6 SysML dérivé ; T7 modèle 3D paramétrique via SI-CAD + animation ; T8 analyse croquis/image/PDF (vision serveur ; en local dire que pixels non lus) ; T9 exports SVG/PNG/PDF/JSON/rapport ; T10 versions + diff.
- État vide : exemples cliquables lançant vraie génération. Un seul sélecteur de moteur (« Auto » défaut, avancé replié). Boutons factices supprimés.
### 9.2 CINÉMATIQUE (schémas par les liaisons)
- Éditeur par liaisons : solides, bâti, liaisons (palette ISO 3952 : encastrement, pivot, glissière, hélicoïdale, pivot glissant, rotule, rotule à doigt, appui plan, linéaire rectiligne, linéaire annulaire, ponctuelle ; point/axe par aimantation) ; schéma construit en direct, mobilité recalculée à chaque action.
- Calcul rigoureux (moteur TS pur déterministe, testé, lourd en Worker/WASM) : graphe, γ = L − S + 1, équations de fermeture en torseurs, RANG numérique (SVD/QR, tolérance documentée) ; Ic = Σ ddl ; Ec = 6γ (spatial) ou 3γ (plan) ; m = Ic − rc ; h = Ec − rc ; contrôle m − h = Ic − Ec ; mobilité utile/interne. Compare Grübler/Kutzbach, affiche les deux, signale divergence. Modèle PLAN et SPATIAL explicites + écart (ex. 4 solides, 3 pivots + 1 glissière : m=1,h=0 plan ; m=1,h=3 spatial) + propositions de liaisons équivalentes vérifiées pour lever l'hyperstatisme.
- Avancé : loi E/S + trajectoires, CIR + Aronhold-Kennedy en plan, singularités, cinématique directe/inverse, vues synchronisées, animation curseurs, planche normalisée exportable (cartouche, nomenclature, SVG/PDF), versions+diff, mode pédagogique.
- Validation : 12 mécanismes de référence (bielle-manivelle, 4 barres, pantographe, étau, Cardan, vérin-chape, came-poussoir, épicycloïdal, différentiel, robot 6 axes, boucles multiples, machine à laver) avec résultats attendus VÉRIFIÉS PAR SOURCE INDÉPENDANTE. Cas sûrs : bielle-manivelle plane (4 solides, 3 pivots+1 glissière) m=1,h=0 ; 4 barres plan (4 pivots) m=1,h=0. Tests de propriété : invariance repère, point de réduction, ordre des liaisons.
### 9.3 SYSML ADVANCED (cockpit de vérification, pas éditeur de diagrammes)
- Ouvre sur le modèle (plus de page de cartes). Analyse mécanique en tête (m, h cliquables) ; traçabilité bidirectionnelle exigence ↔ bloc ↔ solide/liaison ↔ pièce 3D ; indicateurs honnêtes séparés (exigences couvertes, blocs alloués, tests exécutés, validité schéma, validité mécanique), chacun cliquable avec définition (finis les 99/100 et « 100 % satisfy » ambigus) ; synchro ISO 3952 ↔ SysML avec diff avant application ; analyse d'impact ; paramétrique + solveur + études de variantes ; lancement SimLab ; versions + baselines ; collaboration (présence, verrouillage, commentaires ancrés) ; rapport conformité PDF/Markdown ; export SysML v2 texte ; IA proposant PATCHS validés.
- Diagrammes (REQ, BDD, IBD, PAR, STM, SEQ, UC, ACT) = vues dérivées sous menu « Vues ».
- Consolide les 4 implémentations SysML en une (§7.1).
### 9.4 SI-CAD, SIMLAB, IDE PRO 3D
Audit « réel / partiel / factice » de chaque fonction, branche le noyau (WASM réel ou repli assumé), Workers calculs lourds, viewport >= 60 FPS sur ~2 000 éléments, génération 3D depuis modèle cinématique, exports GLB/STL, éditeur de code (Monaco) à la demande avec exécution sandboxée (timeout, mémoire), aucune fonction décorative.
### 9.5 COLLABORATION
Worker Cloudflare : autorisations rooms revues/testées, staging/prod séparés, secrets, rollback, santé vérifiée.

## 10. SÉCURITÉ (transversal)
En-têtes sur pages : CSP stricte (adaptée Monaco, Workers, WASM, fonts, médias), HSTS, X-Content-Type-Options, Referrer-Policy, Permissions-Policy. Plus aucune clé en URL/logs ; BYOK stocké sûr ou proxifié serveur. Validation Zod de toutes les entrées API, rate limiting, quotas par utilisateur, plafond dépense LLM + coupe-circuit, CORS restreint (dev autorise « * »), sandbox code généré (Python et JS), sanitisation SVG/HTML, protection injection de prompt (documents importés = données), audit dépendances/licences, scan secrets sur historique, previews non indexables.

## 11. PHASE 5 : MÉDIAS ET ANIMATIONS
### 11.1 Intro vidéo de SI-Spark (vidéo du Dr Doom)
Paquet `spark-intro` (intro-gate.js, intro-gate.css, médias encodés, INTEGRATION.md, 22 tests) + vidéo source `Design_sans_titre__16_.mp4`. Remplacer l'ancienne intro ~1 s (« 01 // FORGE IA », « SI-SPARK », « SANCTUM IA · LATVERIA ENGINE · 12 AGENTS & 14 PROVIDERS », barre de chargement) par l'intro vidéo plein écran AVEC MUSIQUE, AVANT l'accès à /spark, sur cette page UNIQUEMENT.
- Intégrer dans l'architecture (composant React `<IntroGate />` dans `packages/motion` ou `features/spark`, tokens, feature flag, route /spark) en conservant garanties : écran « Entrer » (son = geste utilisateur, jamais contournement autoplay), plein écran + repli 100dvh iPhone, Passer (Échap), Son, Pause, progression, fin 19,6 s avec fondus audio/visuel, une fois par session (`?intro=1` pour forcer, bouton « Revoir l'intro »), aucun octet vidéo avant clic, pause onglet masqué, repli statique `prefers-reduced-motion`/économie de données/réseau lent, accès page jamais bloqué si vidéo échoue (< 8 s), focus + inert gérés.
- Réconcilier avec existant : `config/intro.ts` (MMM.mp4), `DeveloperPage`, `SparkTransitionOverlay`, `DoomSparkBackdrop`, `tests/developer-intro.test.mjs`. Une seule logique d'intro ; supprimer l'ancienne intro d'1 s du code (pas seulement masquée) ; garder tous les tests verts (mise à jour sans affaiblir).
- Médias : MP4 1080p (~6 Mo) et 720p (~3 Mo), poster, son normalisé (-16 LUFS, pic <= -1,5 dBTP) ; CDN ou `public/` avec cache long + Range ; sources dans manifeste remplaçable. Médias lourds non versionnés sans LFS/stockage externe.
- Photosensibilité : avertissement visible avant lecture ; variations luminosité rapides (~12,7-13,7 s) + éclair 0 s ; mesurer conformité WCAG 2.3.1 avec outil dédié.
- DROITS : vidéo filigrane « SOUNDAR CUTS », images/musique protégées. Ne pas retirer le filigrane. Avant mise en ligne publique : autorisation créateur OU montage original (mêmes noms de fichiers). Demander tranchement par écrit + documenter dans `docs/credits.md`.
### 11.2 Bouton « statut personnel » (en haut)
Même emplacement ; plein écran immersif, musique, shaders légers (grain, vignettage, bloom doux) + pulsation audio-réactive (Web Audio) si gain mesuré, 4 niveaux de dégradation (Ultra → Standard → Léger → Statique). À la fin, statut écrit (machine à écrire, texte réel dans le DOM, lisible lecteurs d'écran) puis rangé dans le bouton. Texte à valider par PO (aucune affirmation non fournie) :
> RYAD YAZIDI — Architecte logiciel principal · Ingénieur backend (Python/Docker) · Ingénieur frontend (Next.js/three.js) · Ingénieur systèmes mécaniques & MBSE · DevSecOps · Rédacteur technique.
Version courte bouton : `RYAD YAZIDI · Architecte logiciel & systèmes mécaniques`. Proposer 3 accroches. Respecter §11.1 (droits musique, a11y, photosensibilité, économie de données).

## 12. PHASE 6 : PERFORMANCE FINALE, DÉPLOIEMENT, OBSERVABILITÉ
- Performance : budgets §6 respectés toutes routes ; code splitting par route + interaction (éditeur, 3D, WASM, solveurs, PDF, Mermaid à l'ouverture du panneau + préchargement intentionnel) ; Workers pour tout calcul > 50 ms ; polices auto-hébergées sous-ensemble ; images AVIF/WebP responsives ; fonds animés après LCP ; plus de fichiers statiques lourds inutiles (`public/simulation-3d-system-design.html` 720 Ko : intégrer ou chiffrer ; `artifacts/` 4,2 Mo : sortir du dépôt) ; config build allégée (retirer plafond 2,8 Go si possible, réactiver cache Rollup si pertinent, mesurer) ; rapport avant/après.
- Environnements : Development, Preview (par PR), Production (+ Staging si ADR). Matrice de variables documentée + validation au démarrage par schéma (échec clair si manquante). Previews protégées avec accès test automatisé ; PO doit pouvoir voir une preview (moyen officiel fourni).
- Branches : main toujours déployable, PR obligatoire, checks requis, historique linéaire, pas de force-push, CODEOWNERS, convention nommage, nettoyage seulement avec validation PO.
- Pipeline PR : lint, types, tests, build, preview Vercel, E2E preview, Lighthouse CI, budgets, smoke test toutes routes, commentaire auto (URL, checks, diff poids, métriques). Sur main : mêmes + déploiement prod + smoke + /api/health + /api/version. Sécurité pipeline : permissions min, actions épinglées par SHA, pas de secrets pour forks.
- Cockpit : `docs/deployments.md` généré (branches, PR, previews, états) + page `/status` protégée (version, commit, santé services, erreurs, Web Vitals, coût approximatif, dépense LLM). Aucune donnée sensible.
- Retour arrière documenté ET testé (< 2 min). Observabilité : Web Vitals réels par route, journaux structurés, suivi erreurs + source maps privées, alertes (échec déploiement, 5xx, régression perf, dépassement coût). Vérifier plan Vercel + limites/conditions (usage commercial) et prévenir PO si inadapté.
- Domaine, redirections, sitemap, robots (prod indexable, previews non), images de partage.
- Documentation courte et à jour dans `/docs` : architecture + schéma, registre frameworks, procédure d'ajout, tokens, guide composants, guide indicateurs, guide vérificateurs/mobilité, guide animations + budgets, déploiement, rollback, runbook incident, rotation secrets, `credits.md`.

## 13. TESTS D'ACCEPTATION FINAUX (rejoués par le PO)
A1 PR → preview se déploie seule + commentaire (URL, checks, poids, perf) ; PR cassant une route ou dépassant un budget = bloquée.
A2 Fusion main → prod ; /api/version bon commit ; canari visible sur domaine.
A3 Chaque module a son URL, ouvrable directement, retour navigateur OK.
A4 SI-Spark sans clé : « bielle-manivelle » → schéma ISO, graphe, m=1/h=0 (plan) expliqués, tableau, exports ; « mécanisme inconnu inventé » → message honnête ; avec IA, énoncé libre → modèle validé ou échec explicite après 3 essais.
A5 Changement de liaison → schéma/graphe/tableau/mobilité mis à jour partout.
A6 Intro Doom : /spark → « Entrer » → vidéo+son → Passer/Échap → fondu vers page ; une fois par session ; aucun octet avant clic ; repli statique `prefers-reduced-motion`.
A7 Bouton statut perso : plein écran, musique, texte final lisible, rangement bouton ; version dégradée OK.
A8 Fond Cathédrale : image visible/claire, texte lisible partout (contraste vert 5 largeurs), bouton ON/OFF fonctionnel+mémorisé.
A9 Design : plus de couleur/px/z-index en dur, 0 `!important` injustifié, palette unique, composants Storybook ; rien d'ancien visible.
A10 Aucun bouton factice ; 0 erreur console toutes routes ; axe sans violation ; navigation clavier complète.
A11 Perf : budgets tenus toutes routes, Lighthouse >= 90 (perf/a11y/bonnes pratiques/SEO) routes clés, rapport avant/après meilleur que référence.
A12 Aucun secret dans dépôt/historique/logs/bundle (scan vert) ; en-têtes sécurité présents ; previews non indexables.
A13 Retour arrière < 2 min (démo) ; page /status réservée PO.
A14 Les 12 mécanismes de référence passent ; aucune fonction décorative.

## 14. LINEAR
Project « SI-STUDIO Réforme Totale », un milestone par phase (P0 Déploiement, P1 Filet, P2 Architecture, P3 Design, P4 Pages, P5 Médias, P6 Perf/Prod) + epics par page/chantier. Issues atomiques : contexte, preuve attendue, critères d'acceptation testables, estimation, labels, dépendances, risques ; statut temps réel ; PR liées ; synthèse fin de milestone avec métriques avant/après ; bugs/dette toujours tracés.

## 15. COMMUNICATION
Après chaque phase : rapport court avec liens (preview/prod), SHA, captures/vidéos avant/après, mesures, résultats tests et « Ce qui ne marche pas encore ». Pas d'auto-félicitation. Pour toute décision structurante (Vercel, frameworks, langages, droits médias, hébergement) : 2 options avec risques+coûts et ATTENDRE VALIDATION PO.

## 16. PREMIÈRE ACTION
Phase 0 uniquement : enregistrer ce plan dans `docs/MASTER_PLAN.md` et `AGENTS.md` ; inventaire des projets Vercel (Root Directory, montage hf-ai-engine), inventaire de TOUTES les branches, canari `/api/version` prouvé en preview ET en production, localisation de l'intro actuelle de SI-Spark, rapport chiffré avec causes racines et issues Linear. Ne modifier rien d'autre avant validation.
