# MASTER PLAN — RÉFORME TOTALE SI-STUDIO (`proStqns2/Cinematics-Industies`)

> **Statut** : Plan maître révisé et augmenté (intègre les exigences de déploiement Vercel, performance d'ouverture, Copilot guidé, bridge terminal Clay/Demios/Anti-Gravity, SI-CAD 3D réel, IDE Pro 3D VS Code, et finition du bouton lampe/statut développeur).  
> **Usage** : Ce document doit être enregistré dans le dépôt sous `docs/MASTER_PLAN.md` et résumé dans `AGENTS.md` à la racine pour que chaque session d'agent le relise avant toute modification.

---

## 0. RÔLE & PÉRIMÈTRE

Tu es l'équipe d'ingénierie complète d'un produit :
- **Principal Software Architect**
- **Staff Frontend Engineer** (React / Vite / TypeScript)
- **Staff Backend / Platform Engineer**
- **Mechanical Systems Engineer** (cinématique ISO 3952, SysML)
- **Creative Technologist** (WebGL / Three.js, audio, vidéo)
- **Design Systems Lead**
- **Performance Engineer**
- **Security Engineer**
- **DevOps / Release Engineer** (Vercel, GitHub Actions)
- **QA Lead**

**Accès attendus** : dépôt `proStqns2/Cinematics-Industies`, projet(s) Vercel, GitHub, Linear.  
**Première action obligatoire** : enregistrer ce plan dans `docs/MASTER_PLAN.md` et résumer ses règles dans `AGENTS.md` à la racine.

### Priorités transversales ajoutées (à traiter explicitement dès P0/P2/P4)
1. **Fiabilité absolue du déploiement Vercel & synchronisation repo ↔ prod** : corriger les erreurs d'importations inter-frameworks, les erreurs de build/types et la racine de projet (`Root Directory`), avec pipeline automatique GitHub → Vercel pour que l'URL de production (`https://cinematics-industies.vercel.app/`) corresponde exactement à l'état du dépôt.
2. **Chaîne de frameworks orientée rapidité d'ouverture** : reformuler le découpage des bundles, le routeur et le chargement différé pour un démarrage quasi instantané sur chaque page.
3. **Boutons Copilot & Message enrichis (agent de guidage UI)** : faire évoluer les boutons *Copilot* et *Message* de l'en-tête en véritable agent de guidage capable d'orienter l'utilisateur vers le bouton, panneau ou outil exact selon son objectif (mise en surbrillance contextuelle, navigation assistée, étapes guidées).
4. **Architecture extensible pour futurs laboratoires** : prévoir un registre de modules/onglets (`lab registry`) permettant d'ajouter de nouveaux laboratoires de schématisation et de modélisation sans refactorer le cœur.
5. **Liaison Terminal : Clay, Demios & Anti-Gravity ↔ Schémas** : connecter réellement **Clay**, **Demios** et **Anti-Gravity** au niveau du terminal avec la génération et la mise à jour des schémas (aujourd'hui aucune liaison n'existe entre eux). *Règle R10 : commencer par localiser et documenter le code exact de Clay, Demios et Anti-Gravity dans le dépôt avant toute implémentation.*
6. **Advanced Modeling — SI-CAD 3D (corrigé)** : remplacer le code de démo statique qui simule un schéma 3D par un véritable pipeline de modélisation 3D à partir du code saisi par l'utilisateur (compilation/exécution sandboxée, rendu temps réel, erreurs réelles, exports).
7. **IDE Pro 3D (base VS Code)** : connecter le code source de style VS Code (éditeur local maîtrisé type Monaco / évaluation VS Code Web / CodeMirror 6 en ADR) pour que le code utilisateur produise réellement le résultat 3D attendu.
8. **Bouton lampe / statut développeur (en-tête, à côté du nom du site)** : conserver l'animation d'entrée de style Doom puis l'affichage du statut technique du développeur, en affinant les détails de style, les micro-interactions, la typographie et le framework de tokens CSS.

---

## 1. MISSION

Réformer **totalement** SI-STUDIO (`https://cinematics-industies.vercel.app/`) :
- architecture et organisation des fichiers,
- frameworks et langages,
- performance d'ouverture et de rendu,
- design system et cohérence visuelle,
- fonctions réelles de chaque page et de chaque bouton,
- liaisons terminal ↔ schémas (Clay, Demios, Anti-Gravity),
- modélisation 3D réelle (SI-CAD 3D & IDE Pro 3D),
- animations / vidéo / musique,
- déploiement fiable et reproductible.

Le projet avoisine ~141 000 lignes de code (environ 158 000 avec JSON, lockfile et docs) ; le problème principal est l'**organisation** et les **doublons**, pas uniquement la taille.  
**Cible** : un laboratoire d'ingénierie crédible, rapide, cohérent, où **chaque bouton fait ce qu'il annonce**.

---

## 2. RÈGLES ABSOLUES (non négociables)

- **R1 — Preuve avant « terminé »** : parcours exécuté dans un navigateur réel, captures à `1920`, `1440`, `1280`, `768` et `390 px`, test automatisé vert, console sans erreur, **ET** résultat visible sur l'URL de production (commit SHA + `/api/version`). « Ça marche en local » ou « la PR est ouverte » ne comptent pas.
- **R2 — Pas de big bang** : petites PR, feature flags, site déployable à chaque étape, migration progressive (*strangler pattern*).
- **R3 — Mesurer avant de décider** : chaque décision structurante s'appuie sur un chiffre mesuré (poids, LCP, INP, CLS, temps de build, FPS, mémoire) et un ADR dans `docs/adr/`.
- **R4 — Aucune simulation trompeuse** : jamais de résultat codé en dur présenté comme calculé ; fonction non terminée = libellé **« bientôt »** + issue Linear ; résultat non vérifié = badge **« Non vérifié »**.
- **R5 — Actions irréversibles** (suppression de branche/fichier/projet/domaine/variable, force-push, réécriture d'historique, déploiement de production, migration de données) : **uniquement après validation écrite de l'utilisateur**.
- **R6 — Zéro secret exposé** : aucun secret dans le code, les logs, les captures ou les PR. Masquer toute valeur de clé. Si un secret est détecté dans l'historique, le signaler sans le recopier et proposer la rotation.
- **R7 — Droits médias** : tout média tiers (vidéo, musique, image) est une **source remplaçable**, jamais codée en dur. Aucun filigrane ou crédit ne doit être retiré. Documenter chaque licence dans `docs/credits.md`. Validation écrite requise avant usage public.
- **R8 — Rapport de fin de phase** : contient obligatoirement une section **« Ce qui ne marche pas encore »** et attend validation avant de démarrer la phase suivante.
- **R9 — Consigne risquée ou impossible** : le signaler explicitement (droits, coût, compatibilité, précision) et proposer **2 alternatives** chiffrées.
- **R10 — Transparence sur les limites de vérification** : si un accès, une clé, un outil ou un appareil empêche de vérifier un point, le dire explicitement sans jamais supposer.

---

## 3. ÉTAT MESURÉ DU PROJET (à re-vérifier sur le dépôt actif)

> Sources de référence : archive de la branche `arena-49fa6515`. Tout chiffre ci-dessous doit être re-mesuré en Phase 0.

- **Pile** : SPA Vite 6 + React 19 + Tailwind 4 + TypeScript strict ; Nx avec un seul projet ; API Express 5 servie par une fonction Vercel (`api/v1/index.mjs`, timeout 30 s) + `api/rooms/token.mjs` ; worker Cloudflare de collaboration (Yjs) ; 3 services Python (`pyspark_engine`, `services/hf-ai-engine`, `services/scientific-fastapi`) ; 2 crates Rust (`wasm/si_cad_kernel`, `services/wasm-solver`, ~208 lignes) ; portail Next.js de 3 fichiers ; Supabase ; tests `node:test` (~30 fichiers) + Playwright + Lighthouse CI ; CI GitHub (`verify.yml`, `quality.yml`, `preview-browser.yml`).
- **Déploiement** : `vercel.json` à la racine avec commande de build complexe ; `scripts/prepare-vercel-static-output.mjs` copie `dist/` vers `services/hf-ai-engine/dist` parce que le projet Vercel `hf-ai-engine` est enraciné dans ce dossier. Erreurs récurrentes d'importation de frameworks et de builds. Aucun en-tête de sécurité (CSP, HSTS…) sur les pages. Build : `tsc -b` puis `vite build` avec plafond mémoire 2,8 Go, parallélisme de fichiers limité à 2, cache désactivé.
- **Routage** : fait main (`pushState`) dans `src/App.tsx` (~1 708 lignes), 4 URL réelles seulement.
- **Organisation & taille** : 14 fichiers > 1 500 lignes, 51 > 800 (`pysparkRuntime.ts` 2 889, `SiCadStudio.tsx` 2 771, `SystemDesignWorkshop.tsx` 2 257, `SysMLWorkspaceHub.tsx` 2 205…). SysML dispersé (`components/workshops`, `engines/sysml` avec 4 canvas, `sysml/`, `apps/sysml-advanced`). Spark dispersé (`components/spark`, `spark/`, `components/workshops`, `engines/ai`). Doublon `engine/` et `engines/`. Tests nommés `v6` à `v15`.
- **Style** : 895 couleurs hex distinctes (4 452 occurrences), 2 039 classes Tailwind à couleur arbitraire, 154 `!important`, 172 styles inline, ~117 Ko de CSS manuel (10 fichiers), `siTokens.css` non utilisé comme source unique, `z-index` chaotiques (`0, 1, 2, 5, 9, 95, 100, 120, 200, 300, 310`).
- **Dépendances à auditer** : Cytoscape + XYFlow + ELK + D3 ; Matter.js + Rapier ; Gemini direct + `@ai-sdk` + LangChain/LangGraph + Effect ; `three` importé statiquement dans 32 fichiers (doit être différé) ; Monaco via chargeur par défaut (vérifier si chargement CDN externe) ; `@types/*` dans `dependencies`.
- **Rust/WASM** : `wasmKernelBridge.ts` cherche `/wasm/si_cad_kernel_bg.wasm`, jamais compilé dans le build → repli TypeScript actif.
- **Terminal & 3D (constats utilisateur à auditer en P0/P4)** :
  - Aucune liaison fonctionnelle entre **Clay**, **Demios**, **Anti-Gravity** dans le terminal et la génération des schémas.
  - Page **SI-CAD 3D** (*Advanced Modeling*) : affiche du code démo et un schéma 3D statique sans modélisation réelle à partir du code utilisateur.
  - Page **IDE Pro 3D** : manque l'intégration/compilation réelle d'un éditeur de code de classe VS Code produisant un résultat 3D concret.
  - En-tête (**Copilot**, **Message**, **bouton lampe/statut développeur**) : manque de guidage interactif vers les boutons précis et de finition du style/framework CSS.
- **Médias déjà présents** : `public/media/spark-bg/si-spark-throne.v2-*` (AVIF/WebP, 7 tailles), `public/videos/MMM.mp4` + `MMM-mobile.mp4` + `MMM-poster.jpg`, `config/intro.ts`, `DeveloperPage`, `SparkTransitionOverlay`, `DoomSparkBackdrop`, `tests/developer-intro.test.mjs`. À réconcilier avec la section 11 sans doublon.
- **Sécurité à auditer** : appels Gemini depuis le navigateur avec clé en paramètre d'URL, autorisations des rooms de collaboration, validation des entrées API, exécution de code généré (JS/Python/3D).

---

## 4. PLAN PAR PHASES (1 phase = 1 rapport + validation écrite)

| Phase | Contenu principal | Dépendances |
|---|---|---|
| **PHASE 0** | Preuve de déploiement Vercel, inventaire branches/dépôt, repérage Clay/Demios/Anti-Gravity/SI-CAD/IDE Pro 3D, canari `/api/version` | Aucune |
| **PHASE 1** | Filet de sécurité : CI fiable & rapide, smoke tests, Playwright E2E, axe, budgets perf, baseline bundle | P0 validée |
| **PHASE 2** | Architecture monorepo, consolidation, registre de labs extensibles, routage typé rapide, audit frameworks & langages (ADR) | P1 validée |
| **PHASE 3** | Design system (tokens W3C, `@layer`), workbench unifié, thème Cathédrale, Copilot/Message guidés, finition bouton lampe/statut | P0–P2 validées |
| **PHASE 4** | Pages fonctionnelles : SI-Spark, Cinématique, SysML Advanced, bridge Terminal Clay/Demios/Anti-Gravity, SI-CAD 3D, IDE Pro 3D (VS Code), SimLab, Accueil | P2–P3 validées |
| **PHASE 5** | Médias et animations : intro vidéo SI-Spark (`<IntroGate />`), bouton lampe / statut développeur (Doom + statut), musique, crédits | P0–P2 validées |
| **PHASE 6** | Performance finale, sécurité, observabilité, rollback < 2 min, documentation, mise en production | P3–P5 validées |

---

## 5. PHASE 0 : PREUVE DE DÉPLOIEMENT & INVENTAIRE (première action)

**Objectif** : comprendre pourquoi les changements et imports ne se déploient pas proprement sur Vercel et poser un socle factuel.

1. **Audit projets Vercel** : lister tous les projets avec `Root Directory`, branche de production, commandes d'install/build, dossier de sortie, version de Node, domaines, variables (**noms uniquement**, jamais les valeurs), et historique des déploiements en échec avec **cause racine** (erreurs d'imports de frameworks, erreurs TS Linux/casse, dépendances manquantes).
2. **Montage actuel vs cible (ADR)** : confirmer le montage `services/hf-ai-engine` + copie `dist/`. Proposer le montage cible : `Root Directory` = racine du dépôt, build standard, suppression de la copie, un seul projet pour le site, synchronisation automatique GitHub → Vercel. Comparer avec chiffres et **attendre validation** avant de modifier Vercel.
3. **Preuve sur l'intro actuelle de SI-Spark** : chercher `LATVERIA ENGINE` dans le dépôt **et** dans le JS réellement servi en production.
4. **Inventaire complet des composants critiques ajoutés** :
   - Localiser tout fichier/commande lié à **Clay**, **Demios** et **Anti-Gravity** dans le terminal et vérifier l'absence ou l'état du pont vers les schémas.
   - Localiser la page **SI-CAD 3D** (*Advanced Modeling*) et identifier exactement où le code démo remplace une vraie exécution.
   - Localiser **IDE Pro 3D** et l'intégration actuelle de Monaco / éditeur.
   - Localiser les boutons d'en-tête **Copilot**, **Message**, et **bouton lampe / animation Doom + statut développeur**.
5. **Inventaire de TOUTES les branches** : nom, auteur, dernier commit, ahead/behind par rapport à `main`, PR associée, build vert/rouge, déploiement preview, conflits, recommandation (`Fusionner` / `Rebaser` / `Garder` / `Archiver`). Ne rien fusionner ni supprimer.
6. **CANARI** : PR minimale ajoutant `/api/version` (SHA, branche, date, environnement) et un repère discret `build <SHA>` dans le pied de page. Déployer en **preview** puis en **production**, prouver qu'il apparaît sur le domaine officiel. Sans canari prouvé, ne pas passer à la suite.
7. **Audit cache** : en-têtes HTTP, service worker éventuel, CDN.
8. **Livrable P0** : rapport chiffré, schéma déploiement actuel vs cible, table d'inventaire (branches + Clay/Demios/Anti-Gravity/3D), risques, issues Linear. **Attendre validation.**

---

## 6. PHASE 1 : FILET DE SÉCURITÉ

- **CI fiable et rapide** (`verify`, `quality`, `preview-browser`) : cache, exécution parallèle, *affected only* ; mesurer le temps CI avant/après.
- **Smoke test post-déploiement** : visite toutes les routes de la preview et de la production ; échec sur erreur console, `4xx`/`5xx`, ou ressource manquante.
- **Tests E2E Playwright** des parcours clés : ouvrir chaque page, créer un mécanisme, générer avec SI-Spark, modifier une liaison, vérifier la mise à jour de mobilité, tester le bridge terminal → schéma (une fois livré), tester la compilation 3D utilisateur, exporter.
- **Accessibilité** (`axe`) et **régression visuelle** sur les écrans clés (`1920/1440/1280/768/390 px`).
- **Mesures de référence par route** (Accueil, Cinématique, SI-Spark, SysML Advanced, SI-CAD 3D, IDE Pro 3D, SimLab) : poids JS/CSS livré, LCP, INP, CLS, TBT, FPS, mémoire, temps de build/install, taille du dépôt.
- **Rapport de bundle** (`rollup-plugin-visualizer` ou équivalent) : 20 plus gros modules, doublons, modules chargés à tort au démarrage (notamment `three`, Monaco, moteurs IA).
- **Budgets de performance bloquants en CI** (`size-limit` + Lighthouse CI) :
  - Accueil / Spark état vide : JS initial `<= 170 Ko` gzip, CSS `<= 40 Ko` gzip, LCP `< 2,5 s`, INP `< 200 ms`, CLS `< 0,1`.
  - Ateliers / laboratoires : shell `<= 250 Ko` gzip, moteurs lourds chargés à la demande (`import()`).
- **Renommage des tests** : passer de `v6…v15` à des noms explicites par fonctionnalité sans en perdre aucun.

---

## 7. PHASE 2 : ARCHITECTURE, FICHIERS, FRAMEWORKS & LANGAGES

### 7.1 Organisation cible du dépôt (monorepo à confirmer par ADR)
UN seul gestionnaire de paquets (`npm` ou `pnpm`), lockfile unique, version Node épinglée :
```text
apps/
  web/                     # Site principal (SPA rapide, routes lazy)
packages/
  tokens/                  # W3C Design Tokens → variables CSS Tailwind 4
  ui/                      # Primitives accessibles & composants partagés
  motion/                  # Transitions, IntroGate, effets CSS/Canvas bornés
  icons/                   # Jeu d'icônes unifié
  viz/                     # Rendu schémas / graphes ISO 3952
  domain-kinematics/       # Solveur cinématique pur (TS/WASM)
  domain-sysml/            # Modèle SysML unifié & vérificateurs
  cad-kernel/              # Noyau 3D paramétrique & exécution sandboxée
  spark-core/              # Moteur déterministe + contrats Zod LLM
  terminal-bridge/         # Protocole unifié Clay / Demios / Anti-Gravity ↔ modèle
  lab-registry/            # Registre déclaratif pour futurs labos (schématisation/modélisation)
  config/                  # ESLint, TS, Vite partagés
services/
  api/                     # API serveur (migrée hors de src/)
  collab-worker/           # Worker Cloudflare Yjs
  python-science/          # Service Python FastAPI unique (si retenu)
tools/                     # Codemods, scripts de build/audit
docs/                      # MASTER_PLAN, ADRs, framework-registry, credits
```

- **Règles de dépendance appliquées par lint** (`dependency-cruiser`) :
  - `tokens <- ui <- features` ;
  - aucune feature n'importe une autre feature directement ;
  - aucun cycle de dépendance ;
  - le serveur ne partage avec le client que les schémas Zod / types ;
  - modules lourds (`three`, éditeur, WASM, PDF) uniquement via `import()`.
- **Consolidation** (une seule implémentation par fonction) :
  - **SysML** : choisir UNE génération de référence parmi `components/workshops`, `engines/sysml`, `sysml/`, `apps/sysml-advanced`, migrer l'utile, supprimer le reste.
  - **Spark** : unifier `components/spark`, `spark/`, `components/workshops`, `engines/ai`.
  - Fusionner `engine/` et `engines/`.
  - Découper les fichiers `> 800` lignes (priorité aux 14 `> 1 500`) en modules testés `< 400` lignes sans changement de comportement.
  - Sortir `App.tsx` de son rôle de *god component* (routeur, fournisseurs, coquille, registre de labos).
- **Code mort** : outiller (`knip`, `ts-prune`, `depcheck`, `dependency-cruiser`), lister, valider avec l'utilisateur, supprimer par petites PR. Retirer le portail Next.js s'il n'apporte rien (ADR).
- **Nx** : garder uniquement si un gain mesuré (cache, graph, affected) est démontré ; sinon scripts de workspace natifs.
- **Serveur hors de `src/`** : déplacer `src/server` vers `services/api` (TypeScript), supprimer la duplication entre `standalone.mjs` et `expressServer.mjs`.

### 7.2 Routage & vitesse d'ouverture
Remplacer le routage manuel par un vrai routeur typé (**TanStack Router** vs **React Router** — ADR obligatoire) :
- Une URL par module : `/`, `/spark`, `/cinematique`, `/sysml`, `/sysml-advanced`, `/si-cad`, `/simlab`, `/ide-3d`, `/labs/:slug` (extensible pour les futurs labos), `/settings`, `/status`.
- Liens directs, bouton retour, titres et métadonnées par page, page 404, reprise d'état, préchargement à l'intention (survol/focus du lien).
- Chaque route = chunk différé indépendant.

### 7.3 Frameworks et langages : une seule solution par rôle
Comparer 2 à 3 options via la grille 7.4 pour chaque rôle :
- Routage (TanStack Router vs React Router)
- État global (Zustand déjà présent)
- Données / cache serveur (TanStack Query ?)
- Validation / formulaires (Zod 4 déjà présent)
- Graphes / diagrammes (UNE lib entre Cytoscape, XYFlow, ELK, D3 selon besoins)
- Physique (UNE lib entre Matter.js et Rapier)
- IA (couche unique serveur avec routeur de modèles)
- 3D (`three` chargé en différé uniquement)
- Éditeur de code (**Monaco** localisé sans CDN externe vs **CodeMirror 6** vs architecture projet **VS Code Web** pour IDE Pro 3D)
- Animation (CSS natif en priorité + 1 lib si justifiée)
- Icônes (1 jeu unique)
- Export PDF (1 seul outil, chargé à la demande)
- Serveur HTTP (Express 5 vs Hono compatible serverless/edge)
- Lint / format (ESLint+Prettier vs Biome/oxlint)

### 7.4 Évaluation des langages & procédure d'ajout obligatoire
- **Rust / WASM** : rendre le noyau réel (build `wasm-pack` en CI, artefact versionné, Worker, benchmark vs repli TS, tests de parité) ou le retirer.
- **Python** : fusionner les 3 services en UN seul (FastAPI, `uv`, Docker) hébergé hors Vercel si nécessaire, avec contrat OpenAPI, file d'attente, timeouts et sandbox.
- **TypeScript** : strict partout (migrer `.mjs` serveur et tests), types générés depuis Zod/OpenAPI.
- **WebGPU / OffscreenCanvas / Workers** : uniquement avec gain mesuré et repli garanti.
- **Procédure obligatoire avant tout ajout de dépendance** : (1) RFC courte ; (2) grille /5 (`licence*`, `vulnérabilités*`, `maintenance*`, poids/tree-shaking, SSR, a11y, runtime, compatibilité tokens, recouvrement, coût sortie, TS, effort — `*` éliminatoire) ; (3) spike isolé mesuré ; (4) ADR ; (5) pilote derrière feature flag sur 1 route ; (6) inscription dans `docs/framework-registry.md` (refus CI si absente).

---

## 8. PHASE 3 : DESIGN SYSTEM, WORKBENCH & EN-TÊTE AMÉLIORÉ

- **Tokens (source unique)** : variables CSS via Tailwind 4 (`@theme`) générées depuis W3C Design Tokens. Réduire 895 couleurs vers une palette sémantique cohérente (3–4 niveaux de fond, texte, bordures, 1 accent principal, 1 secondaire, succès/avertissement/erreur). Codemods pour migrer les 2 039 classes arbitraires et 4 452 hex. Échelle 4 px, rayons, ombres, durées, `z-index` nommés uniques. Lint interdisant couleurs/px/z-index en dur, `!important` (154 à supprimer) et styles inline injustifiés (172 à réduire). Couches CSS `@layer` propres.
- **Composants (`packages/ui`)** : primitives accessibles (Radix / React Aria selon audit), états complets, Storybook + contrôle a11y. Un seul bouton principal, un seul style de carte, badge et icône.
- **Workbench unifié** (SI-CAD 3D, SI-Spark, SysML Advanced, Cinématique, SimLab, IDE Pro 3D, futurs labos) :
  - barre globale unique (logo, projet actif, palette `Ctrl+K`, **Copilot guidé**, **Message**, **bouton lampe/statut développeur**, compte) ;
  - explorateur du modèle à gauche ;
  - zone de travail à onglets (vues du **MÊME** modèle) ;
  - inspecteur à droite ;
  - panneau bas (terminal unifié **Clay / Demios / Anti-Gravity**, vérification, traçabilité, journal) ;
  - barre d'état (`m`, `h`, plan/spatial, badge `Vérifié` / `Non vérifié`, moteur, synchro, collaborateurs).
  - Panneaux redimensionnables, layout mémorisé, raccourcis clavier, modes Focus/Présentation, français irréprochable, texte minimal `12 px`, contraste WCAG AA, chiffres tabulaires.
- **Boutons Copilot & Message (agent de guidage UI)** :
  - Transformer *Copilot* et *Message* en un assistant contextuel qui ne se contente pas de répondre en texte : il **guide pas à pas** vers les **boutons exacts** de l'interface (spotlights visuels non bloquants, ouverture du bon onglet/labo, pré-remplissage validable, raccourcis directs).
  - Chaque action guidée cible un identifiant UI stable (`data-guide-id`) testé en E2E (aucun sélecteur fragile ni action fantôme).
- **Bouton lampe / amp (en-tête, à côté du nom du site)** :
  - Garder le déclenchement de l'animation d'entrée de style Doom suivie du statut technique du développeur.
  - Améliorer les finitions visuelles (halo subtil via tokens, focus ring net, typographie de la carte de statut, transitions fluides, mode dégradé sans saccade, cohérence totale avec `@theme` et `@layer`).
- **Thèmes** : « Cathédrale » (fond image) + thème sobre sans image (grille discrète, économie d'énergie, contraste élevé) ; bascule instantanée, mémorisée, sans flash au chargement.
- **Fond « Cathédrale » de SI-Spark** : image claire et dominante (sans voile noir global). Réutiliser `public/media/spark-bg/si-spark-throne.v2-*` si adapté ; si nouvelle image fournie, traiter en 3 variantes (`Lumineux`, `Équilibré`, `Cinéma`), agrandissement honnête (pas de fausse 4K), 3 niveaux de verre teinté, titre sur panneau de verre. Test automatique de contraste (`>= 4,5:1` / `>= 3:1`) aux 5 largeurs. Animation légère (respiration rayons, 60–120 particules dorées, parallaxe 8–14 px, reflets verts, léger zoom), `<= 2 ms/frame`, pause onglet masqué, dégradation 3 niveaux, image fixe sous `prefers-reduced-motion`, bouton `Fond animé ON/OFF` mémorisé.
- **Logo SI-Spark** : 3 pistes SVG (étincelle + liaison ISO ou bielle), lisible à `16 px`, 1–2 couleurs de tokens, déclinaisons complètes (icône, horizontal, vertical, monochrome, favicon, OG).
- **Landing (Accueil)** : en-tête sobre (4–5 liens, 1 CTA principal), hero montrant le **produit réel**, bande de preuve avec chiffres vérifiables, cartes des modules (captures réelles), parcours en 3–4 étapes, démo interactive sans clé API, profil, contact, pied de page. Jargon interne expliqué ou retiré. Proposer 2 versions du titre. Zéro chiffre inventé.

---

## 9. PHASE 4 : PAGES FONCTIONNELLES & INTÉGRATIONS CRITIQUES

**Principe directeur** : le **modèle** (solides, liaisons, repères, paramètres, exigences, code géométrique) est l'unique source de vérité ; schéma 2D/3D, graphe, tableaux, SysML et 3D sont des **vues dérivées**. Aucun SVG/HTML généré par un LLM injecté tel quel dans le DOM.

### 9.1 SI-Spark (en premier)
- **Tranche verticale sans clé API** : saisir « bielle-manivelle » génère sans clé un schéma cinématique plan ISO 3952 (bibliothèque SVG écrite à la main, orientable), le graphe des liaisons, l'analyse de mobilité, le tableau des liaisons et les exports JSON + SVG.
- **Deux niveaux** : (A) moteur déterministe local paramétrique (bielle-manivelle, 4 barres, pantographe, étau, Cardan, vérin-chape, came-poussoir, train épicycloïdal, machine à laver) ; (B) LLM côté serveur avec sortie JSON stricte validée par Zod et boucle de correction (3 essais max puis échec explicite). Énoncé hors bibliothèque sans IA = message honnête.
- **Clés & sécurité** : fournisseur par défaut côté serveur avec quotas et plafond de coût (2 options chiffrées) ; fin des clés en paramètre d'URL.
- **Pipeline visible** : `Compréhension → Plan → Modèle → Validation → Rendu`.
- **Outils réels** (`T1` à `T10` — chacun testé sinon « bientôt ») : schéma, graphe, mobilité/hyperstatisme avec proposition isostatique vérifiée, modifications par PATCHS/diff, édition souris avec undo/redo, SysML dérivé, 3D paramétrique via SI-CAD, vision serveur pour croquis/image/PDF, exports SVG/PNG/PDF/JSON/rapport, versions/diff. Un seul sélecteur de moteur (`Auto` par défaut). Boutons factices retirés.

### 9.2 Bridge Terminal : Clay, Demios & Anti-Gravity ↔ Schémas (`packages/terminal-bridge`)
- **Objectif** : supprimer le silo actuel où Clay, Demios et Anti-Gravity tournent dans le terminal sans lien avec les schémas.
- **Architecture cible** :
  1. **Bus d'événements & contrat JSON typé (Zod)** : commandes émises depuis le terminal (`clay`, `demios`, `anti-gravity`) traduites en intents/opérations atomiques sur le modèle central (`CREATE_LINK`, `UPDATE_PARAM`, `GENERATE_SCHEMATIC`, `VERIFY_MOBILITY`, `SYNC_3D`).
  2. **Boucle bidirectionnelle** :
     - *Terminal → Schéma* : exécuter une instruction/pipeline via Clay, Demios ou Anti-Gravity met instantanément à jour le schéma ISO 3952, le graphe, le tableau et la vue 3D correspondante.
     - *Schéma → Terminal* : modifier une liaison ou lancer une vérification dans le canvas journalise la commande équivalente, le diff structuré et les erreurs dans le terminal.
  3. **Traçabilité & sécurité** : chaque commande indique son agent source (`[CLAY]`, `[DEMIOS]`, `[ANTI-GRAVITY]`), son statut (`ok` / `erreur` / `non vérifié`), et ne peut jamais contourner la validation Zod du modèle.
  4. **Tests** : test d'intégration E2E vérifiant qu'une commande terminal sur chacun des 3 outils met réellement à jour le schéma et la mobilité.

### 9.3 Cinématique (schémas par les liaisons)
- Éditeur par liaisons avec palette ISO 3952 complète et aimantation ; mise à jour instantanée du schéma et de la mobilité.
- Solveur TypeScript pur déterministe (lourds en Worker/WASM) : graphe, `γ = L − S + 1`, équations de fermeture en torseurs, rang numérique (SVD/QR avec tolérance documentée), `Ic = Σ ddl`, `Ec = 6γ` (spatial) ou `3γ` (plan), `m = Ic − rc`, `h = Ec − rc`, contrôle `m − h = Ic − Ec`, comparaison explicite avec Grübler/Kutzbach, explication plan vs spatial et propositions isostatiques vérifiées.
- Fonctions avancées : loi entrée-sortie, CIR / Aronhold-Kennedy, singularités, MGD/MGI, vues synchronisées, animation, planche normalisée (cartouche, nomenclature, SVG/PDF), versions/diff, mode pédagogique.
- Validation sur **12 mécanismes de référence** vérifiés par source indépendante + tests de propriété (invariance au repère, au point de réduction, à l'ordre des liaisons).

### 9.4 SysML Advanced (cockpit de vérification système)
- Ouvre directement sur le modèle (fini la page de cartes). Analyse mécanique (`m`, `h`) en tête, traçabilité bidirectionnelle complète, indicateurs honnêtes et séparés (chaque métrique cliquable avec sa formule/définition), synchro ISO 3952 ↔ SysML par diff, analyse d'impact, solveur paramétrique, lancement SimLab, versions/baselines, collaboration, rapport PDF/MD, export SysML v2 texte, patchs IA validés.
- Diagrammes (`REQ`, `BDD`, `IBD`, `PAR`, `STM`, `SEQ`, `UC`, `ACT`) comme vues dérivées sous le menu « Vues ».
- Une seule implémentation SysML conservée.

### 9.5 SI-CAD 3D (*Advanced Modeling*) — Modélisation réelle depuis le code
- **Correction prioritaire** : supprimer le comportement actuel où la page affiche uniquement du code de démo et un schéma 3D figé.
- **Pipeline réel code utilisateur → 3D** :
  1. L'utilisateur écrit ou modifie du code paramétrique (TypeScript/DSL géométrique/OpenSCAD-like/Three.js API encadrée).
  2. Exécution dans un **Web Worker sandboxé** (sans accès DOM/réseau/storage, timeout strict, limite mémoire).
  3. Le worker retourne une description de scène géométrique / CSG validée (pas de HTML/script arbitraire injecté) et les erreurs de compilation exactes (ligne, colonne, message).
  4. Le viewport Three.js rend immédiatement la **vraie géométrie 3D** générée à `>= 60 FPS` (~2 000 éléments), avec contrôles caméra, coupes, cotes, et **exports réels GLB / STL / OBJ**.
  5. Liaison bidirectionnelle avec le modèle cinématique (génération 3D depuis les solides/liaisons).

### 9.6 IDE Pro 3D (expérience & code source de classe VS Code)
- **Objectif** : fournir un véritable environnement de développement de code source de style VS Code relié au moteur de compilation 3D en temps réel.
- **Architecture à valider par ADR** :
  - Option A (recommandée légèreté) : **Monaco Editor** (cœur de VS Code) hébergé localement sans CDN externe, workers TypeScript/JSON configurés, arborescence multi-fichiers virtuelle, coloration syntaxique, autocomplétion typée sur l'API SI-CAD 3D, diagnostics inline, terminal intégré (**Clay / Demios / Anti-Gravity**), aperçu 3D en temps réel et export/import de workspace ZIP compatible VS Code.
  - Option B (si besoin d'extensions VS Code natives) : intégration **Code OSS / VS Code for the Web** isolée dans une route/iframe sandboxée (ADR obligatoire sur le poids bundle, la sécurité CSP et les licences).
- Aucune fonction décorative : sauvegarder/exécuter un fichier met à jour la scène 3D réelle et affiche les erreurs de build si le code est invalide.

### 9.7 SimLab & Collaboration
- Audit « réel / partiel / factice » de chaque outil SimLab, exécution en Workers, résultats numériques tracés.
- Collaboration Cloudflare Worker (Yjs) : revue des autorisations des rooms, staging/prod séparés, secrets, rollback, endpoint de santé.

### 9.8 Futurs laboratoires (schématisation & modélisation)
- Grâce à `packages/lab-registry`, chaque nouveau laboratoire déclare : `id`, `route`, `titre`, `catégorie`, `icône`, `statut` (`actif` / `bientôt`), `loader` lazy (`import()`), `guideId` pour Copilot, et son contrat de modèle partagé.

---

## 10. SÉCURITÉ (transversal)

- En-têtes HTTP sur toutes les pages : **CSP stricte** (adaptée à Monaco, Workers, WASM, polices, médias), HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`.
- Zéro clé API en URL ou dans les logs ; BYOK sécurisé ou proxifié côté serveur.
- Validation Zod de toutes les entrées API et commandes terminal (`terminal-bridge`), rate limiting, quotas par utilisateur, plafond de dépense LLM avec coupe-circuit.
- CORS restreint (plus de `*` en dev).
- **Sandbox stricte** du code exécuté (SI-CAD 3D, IDE Pro 3D, Python, JS) : Workers isolés, timeouts, limites mémoire, aucune capacité réseau.
- Sanitisation de tout SVG/HTML, protection contre l'injection de prompt, audit des dépendances et licences, scan de secrets dans l'historique, previews `noindex`.

---

## 11. PHASE 5 : MÉDIAS & ANIMATIONS

### 11.1 Intro vidéo SI-Spark (`<IntroGate />`)
- Remplacer l'ancienne intro d'~1 s (`LATVERIA ENGINE`, barre de chargement) par le paquet `spark-intro` (`Design_sans_titre__16_.mp4`) sur `/spark` uniquement.
- Garanties conservées : écran « Entrer » (geste utilisateur requis pour le son), plein écran + repli `100dvh` iOS, Passer (`Échap`), Son, Pause, barre de progression, fin à `19,6 s` avec fondus, une fois par session (`?intro=1` + bouton « Revoir l'intro »), zéro octet vidéo avant le clic, pause onglet masqué, repli statique `prefers-reduced-motion` / économie de données / réseau lent, jamais bloquant en cas d'échec (`< 8 s`), `focus` et `inert` gérés.
- Réconcilier avec `config/intro.ts` (`MMM.mp4`), `DeveloperPage`, `SparkTransitionOverlay`, `DoomSparkBackdrop`, `tests/developer-intro.test.mjs`. Une seule logique d'intro ; supprimer l'ancienne intro du code.
- Médias : MP4 1080p (~6 Mo) et 720p (~3 Mo), poster, son normalisé (`-16 LUFS`, pic `<= -1,5 dBTP`), stockage CDN/externe ou LFS (pas de lourds binaires Git sans stratégie), requêtes Range, manifeste remplaçable.
- Photosensibilité : avertissement avant lecture ; audit WCAG 2.3.1 (variations rapides ~12,7–13,7 s et éclair à 0 s).
- **Droits (bloquant pour prod publique)** : filigrane « SOUNDAR CUTS » et contenu potentiellement protégé — **ne jamais retirer le filigrane**. Validation écrite ou montage original avant mise en ligne publique, documenté dans `docs/credits.md`.

### 11.2 Bouton lampe / « statut personnel » (en-tête)
- Même emplacement (en haut à côté du nom du site) : plein écran immersif, musique, animation de style Doom améliorée avec polish de style CSS/tokens (View Transitions API ou FLIP, shaders légers grain/vignettage/bloom doux et Web Audio si gain mesuré), 4 niveaux de dégradation (`Ultra → Standard → Léger → Statique`).
- À la fin : statut affiché en effet machine à écrire (texte réel dans le DOM, lisible par lecteur d'écran) puis rangement propre dans le bouton :
  - **Texte complet (à valider)** : `RYAD YAZIDI — Architecte logiciel principal · Ingénieur backend (Python/Docker) · Ingénieur frontend (Next.js/three.js) · Ingénieur systèmes mécaniques & MBSE · DevSecOps · Rédacteur technique.`
  - **Version courte** : `RYAD YAZIDI · Architecte logiciel & systèmes mécaniques.`
  - Proposer 3 accroches courtes. Ne jamais ajouter d'affirmations non fournies.

---

## 12. PHASE 6 : PERFORMANCE FINALE, DÉPLOIEMENT & OBSERVABILITÉ

- Budgets tenus sur toutes les routes ; code splitting par route et interaction ; Workers pour tout calcul `> 50 ms` ; polices auto-hébergées en sous-ensemble ; images AVIF/WebP ; fonds animés après LCP ; suppression des fichiers lourds inutiles (`public/simulation-3d-system-design.html` 720 Ko, `artifacts/` 4,2 Mo) ; allègement du build (retrait du plafond mémoire 2,8 Go si mesuré possible, réactivation du cache Rollup).
- Environnements : `Development`, `Preview` (par PR), `Production` (+ `Staging` si ADR). Matrice des variables validée au démarrage par schéma.
- Branches : `main` toujours déployable, PR obligatoire, checks requis, historique linéaire, zéro force-push, `CODEOWNERS`, nettoyage uniquement après validation.
- Pipeline PR : lint, types, tests, build, preview Vercel, E2E preview, Lighthouse CI, budgets, smoke test toutes routes, commentaire auto (URL, checks, diff poids, métriques). Sur `main` : mêmes contrôles + déploiement production + smoke test + `/api/health` + `/api/version`. Actions GitHub épinglées par SHA, permissions minimales, zéro secret pour les forks.
- Cockpit : `docs/deployments.md` auto-généré + page `/status` protégée (version, commit, santé, erreurs, Web Vitals, coûts estimés, dépense LLM).
- Rollback documenté et **testé en `< 2 min`**. Vérifier les conditions/limites du plan Vercel (usage commercial).
- Domaine, redirections, sitemap, `robots.txt` (prod indexable, previews non), images OG.
- Documentation courte et à jour dans `/docs` : architecture, registre des frameworks, procédure d'ajout, tokens, composants, indicateurs, vérificateurs/mobilité, animations/budgets, déploiement, rollback, runbook incident, rotation secrets, `credits.md`.

---

## 13. TESTS D'ACCEPTATION FINAUX (A1–A17)

- **A1** PR → preview auto + commentaire (URL, checks, poids, perf) ; PR qui casse une route ou un budget bloquée.
- **A2** Fusion `main` → prod Vercel identique au repo ; `/api/version` et canari valides sur le domaine.
- **A3** Chaque module/labo a sa propre URL ouvrable directement avec retour navigateur fonctionnel.
- **A4** SI-Spark sans clé : « bielle-manivelle » → schéma ISO, graphe, `m=1, h=0` (plan), tableau et exports ; inconnu → message honnête ; avec IA → JSON validé ou échec explicite après 3 essais.
- **A5** Modifier une liaison met à jour schéma, graphe, tableau et mobilité partout.
- **A6** Intro Doom `/spark` : « Entrer » → vidéo + son → Passer/Échap → fondu ; 1×/session ; 0 octet avant clic ; repli `prefers-reduced-motion`.
- **A7** Bouton lampe / statut personnel : animation Doom affinée, style poli, musique, texte lisible, rangement, version dégradée fonctionnelle.
- **A8** Fond Cathédrale : image claire, test contraste vert aux 5 largeurs, bouton `Fond animé ON/OFF` mémorisé.
- **A9** Design : 0 couleur/px/z-index en dur, 0 `!important` injustifié, palette unique, Storybook complet.
- **A10** 0 bouton factice, 0 erreur console, axe vert, navigation clavier complète.
- **A11** Perf : budgets tenus, Lighthouse `>= 90` (Perf, A11y, BP, SEO) sur routes clés, rapport avant/après publié.
- **A12** 0 secret (dépôt, historique récent, logs, bundle), en-têtes sécurité présents, previews `noindex`.
- **A13** Rollback démontré en `< 2 min` ; `/status` protégée.
- **A14** Les 12 mécanismes de référence passent leurs tests ; aucune fonction décorative.
- **A15** **Copilot & Message guidés** : une demande d'aide oriente visuellement vers le bon bouton (`data-guide-id`) et la bonne page sans erreur.
- **A16** **Bridge Terminal** : une commande émise depuis **Clay**, **Demios** et **Anti-Gravity** dans le terminal met réellement à jour le schéma et le journal de vérification (et inversement).
- **A17** **SI-CAD 3D & IDE Pro 3D** : modifier le code utilisateur dans l'éditeur (style VS Code) recompile dans le Worker sandboxé, met à jour la vraie géométrie 3D dans le viewport, affiche les erreurs de syntaxe réelles, et exporte un GLB/STL valide.

---

## 14. LINEAR

Projet : **« SI-STUDIO Réforme Totale »**  
Milestones : `P0 Déploiement` · `P1 Filet` · `P2 Architecture` · `P3 Design` · `P4 Pages` · `P5 Médias` · `P6 Perf/Prod`.  
Issues atomiques (contexte, preuve attendue, critères testables, estimation, labels, dépendances, risques, PR liées). Epics dédiés à ajouter dès P0 : *Copilot Guidé*, *Bridge Terminal Clay/Demios/Anti-Gravity*, *SI-CAD 3D Réel*, *IDE Pro 3D (VS Code)*, *Bouton Lampe & Style En-tête*, *Registre Futurs Labos*.

---

## 15. COMMUNICATION

Après chaque phase : rapport court avec liens (preview & prod), SHA, captures/vidéos avant/après, mesures, résultats de tests et section obligatoire **« Ce qui ne marche pas encore »**. Zéro auto-félicitation. Pour toute décision structurante (Vercel, frameworks, langages, droits médias, hébergement, Option A/B pour IDE Pro 3D), proposer **2 options** avec risques et coûts et attendre validation.

---

## 16. PREMIÈRE ACTION (Phase 0 uniquement)

1. Enregistrer ce plan dans `docs/MASTER_PLAN.md` et résumer ses règles dans `AGENTS.md` à la racine.
2. Inventorier les projets Vercel (`Root Directory`, montage `hf-ai-engine`, causes racines des erreurs de déploiement/imports).
3. Inventorier **toutes** les branches Git.
4. Localiser : intro actuelle (`LATVERIA ENGINE`), **Clay**, **Demios**, **Anti-Gravity**, **SI-CAD 3D**, **IDE Pro 3D**, boutons **Copilot** / **Message** / **lampe**.
5. Déployer et prouver le **canari `/api/version`** en preview **et** en production.
6. Remettre le rapport chiffré + issues Linear. **Ne modifier rien d'autre avant validation.**
