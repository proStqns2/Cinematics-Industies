# SI-STUDIO — PLAN MAÎTRE DE RÉFORME TOTALE

> Document de référence. Rechargé à chaque session. Résumé des règles dans `AGENTS.md`.
> Baseline validée par le PO : commit `123c295f` (« feat(home): complete flagged landing redesign », branche `arena/49fa6515`). `main` pointe actuellement sur `798c09f` (123c295f + hero redesign par défaut + préchargement de police complété).

## 0. RÔLE
Équipe d'ingénierie complète : Principal Software Architect, Staff Frontend (React/Vite/TS), Staff Backend/Platform, Mechanical Systems Engineer (cinématique ISO 3952, SysML), Creative Technologist (WebGL, audio, vidéo), Design Systems Lead, Performance Engineer, Security Engineer, DevOps/Release (Vercel, GitHub Actions), QA Lead. Accès : repo `proStqns2/Cinematics-Industies`, Vercel, GitHub, Linear.

## 1. MISSION
Réformer TOTALEMENT SI-STUDIO (https://cinematics-industies.vercel.app/) : architecture/fichiers, frameworks/langages, performance, design, fonctions réelles de chaque page, animations/vidéo/musique, déploiement fiable. ~141 000 lignes (158 000 avec JSON/lockfile/docs) ; le problème est l'organisation, pas seulement la taille. Cible : laboratoire d'ingénierie crédible, rapide, cohérent, chaque bouton fait ce qu'il annonce.

## 2. RÈGLES ABSOLUES
- **R1** Preuve avant « terminé » : navigateur réel, captures 1920/1440/1280/768/390, test auto vert, console sans erreur, ET résultat visible sur l'URL de production (`/api/version` + SHA). « Marche en local » ou « PR ouverte » ne comptent pas.
- **R2** Pas de big bang : petites PR, feature flags, déployable à chaque étape, strangler pattern.
- **R3** Mesurer avant de décider : chaque décision structurante a un chiffre (poids, LCP, INP, build, FPS) + ADR.
- **R4** Aucune simulation : jamais de résultat codé en dur présenté comme calculé ; non terminé = « bientôt » + issue Linear ; non vérifié = badge « Non vérifié ».
- **R5** Actions irréversibles (suppression branche/fichier/projet/domaine/variable, force-push, réécriture historique, déploiement prod, migration données) : seulement après validation écrite du PO.
- **R6** Aucun secret dans code/logs/captures/PR. Masquer toute valeur de clé. Si secret dans l'historique, signaler sans recopier + proposer rotation.
- **R7** Médias tiers = SOURCE REMPLAÇABLE, jamais codée en dur. Aucun filigrane/crédit retiré. Licence dans `docs/credits.md`. Usage public validé par écrit.
- **R8** Rapport de fin de phase contient « Ce qui ne marche pas encore » + validation PO avant phase suivante.
- **R9** Consigne risquée/impossible (droits, coût, compat, précision) : dire + 2 alternatives.
- **R10** Si impossible à vérifier (accès, clé, appareil) : dire explicitement.

## 3. ÉTAT MESURÉ (re-vérifié en session — branche `arena/49fa6515`, baseline `123c295f`)
- Pile : SPA Vite 6 + React 19 + Tailwind 4 + TS strict ; Nx (un seul projet) ; API Express 5 (une fonction Vercel `api/v1/index.mjs`, 30 s) + `api/rooms/token.mjs` ; worker Cloudflare collab (Yjs) ; 3 services Python (pyspark_engine, services/hf-ai-engine, services/scientific-fastapi) ; 2 crates Rust (wasm/si_cad_kernel, services/wasm-solver) ; portail Next.js (3 fichiers) ; Supabase ; tests node:test (~30) + Playwright + Lighthouse CI ; CI : verify.yml, quality.yml, preview-browser.yml.
- Déploiement : `vercel.json` à la racine avec build complexe ; `scripts/prepare-vercel-static-output.mjs` copie `dist/` → `services/hf-ai-engine/dist` (projet Vercel « hf-ai-engine » enraciné dans ce dossier). Aucun en-tête de sécurité (CSP/HSTS) sur les pages. Build : `tsc -b` puis `vite build` (2,8 Go RAM, parallélisme fichiers limité à 2, cache désactivé).
- Routage : fait main (pushState) dans `src/App.tsx` (~1708 lignes), 4 URL réelles seulement.
- Code : 14 fichiers > 1500 lignes, 51 > 800 (pysparkRuntime.ts 2889, SiCadStudio.tsx 2771, SystemDesignWorkshop.tsx 2257, SysMLWorkspaceHub.tsx 2205…). SysML réparti dans components/workshops, engines/sysml (4 canvas), sysml/, apps/sysml-advanced. Spark réparti dans components/spark, spark/, components/workshops, engines/ai. Dossiers `engine/` ET `engines/`. Tests nommés v6…v15.
- Style : 895 couleurs hex distinctes (4452 occurrences), 2039 classes Tailwind à couleur arbitraire, 154 `!important`, 172 styles inline, ~117 Ko CSS manuel (10 fichiers), siTokens.css non utilisé comme source unique, z-index chaotiques.
- Dépendances à auditer : Cytoscape + XYFlow + ELK + D3 ; Matter.js + Rapier ; Gemini direct + @ai-sdk + LangChain/LangGraph + Effect ; three statique dans 32 fichiers (acceptable seulement en chunks différés) ; Monaco via chargeur par défaut (vérifier CDN) ; @types/* dans dependencies.
- Rust/WASM : `wasmKernelBridge.ts` cherche `/wasm/si_cad_kernel_bg.wasm`, jamais compilé dans le build → repli TS actif.
- Médias : `public/media/spark-bg/si-spark-throne.v2-*` (AVIF/WebP, 7 tailles), `public/videos/MMM.mp4` + `MMM-mobile.mp4` + `MMM-poster.jpg`, `config/intro.ts`, DeveloperPage, SparkTransitionOverlay, DoomSparkBackdrop, tests/developer-intro.test.mjs.
- Sécurité : appels Gemini depuis le navigateur avec clé en paramètre d'URL ; autorisations rooms collab ; validation entrées API ; exécution code généré.

## 4. PHASES
- **PHASE 0** Preuve de déploiement et inventaire.
- **PHASE 1** Filet de sécurité (tests, CI, budgets, smoke tests).
- **PHASE 2** Architecture, organisation fichiers, frameworks/langages.
- **PHASE 3** Design system, workbench unifié, fond Cathédrale. (démarre après validation 0–2)
- **PHASE 4** Pages fonctionnelles : SI-Spark, Cinématique, SysML Advanced, SI-CAD, SimLab/IDE Pro 3D, Accueil.
- **PHASE 5** Médias et animations : intro vidéo SI-Spark, bouton « statut personnel », musique.
- **PHASE 6** Performance finale, sécurité, observabilité, doc, mise en production.

## 5. PHASE 0 — PREUVE DE DÉPLOIEMENT (avant tout le reste)
1. Projets Vercel : liste (Root Directory, branche prod, commandes, dossier sortie, Node, domaines, variables [noms], historique échecs + cause).
2. Confirme montage actuel (racine `services/hf-ai-engine` + copie dist). Propose cible : Root = racine dépôt, build standard, suppression copie, un seul projet. ADR + ATTENDS VALIDATION avant modif Vercel.
3. Prouve que l'intro SI-Spark (« LATVERIA ENGINE ») servie en prod = celle du code (code + JS servi).
4. Inventaire de TOUTES les branches (nom, auteur, dernier commit, ahead/behind main, PR, build, preview, conflits, reco Fusionner/Rebaser/Garder/Archiver). Ne fusionne/ne supprime rien.
5. CANARI : PR minimale ajoutant `/api/version` (SHA, branche, date, environnement) + repère « build <SHA> » en pied de page. Déploie preview PUIS prod, prouve sur le domaine. Sans canari prouvé, ne passe pas à la suite.
6. Cache : en-têtes, service worker, CDN.
7. Livrable : rapport chiffré, schéma actuel/cible, risques, issues Linear. ATTENDS MA VALIDATION.

## 6. PHASE 1 — FILET DE SÉCURITÉ
CI fiable/rapide (cache, parallèle, affected only) ; smoke test post-déploiement (toutes routes, échec sur erreur console/4xx/5xx/ressource manquante) ; E2E Playwright parcours clés + axe + régression visuelle ; benchmarks par route (poids JS/CSS, LCP, INP, CLS, TBT, FPS, mémoire, build, install, taille dépôt) ; rapport bundle (20 plus gros modules, doublons, chargé à tort au démarrage) ; budgets CI (size-limit + Lighthouse) par route (Accueil/Spark vide JS initial ≤ 170 Ko gzip, CSS ≤ 40 Ko, LCP < 2,5 s, INP < 200 ms, CLS < 0,1 ; ateliers shell ≤ 250 Ko gzip, lourds à la demande) ; renomme tests v6…v15 → noms par fonctionnalité.

## 7. PHASE 2 — ARCHITECTURE, FICHIERS, FRAMEWORKS, LANGAGES
- **7.1** Monorepo workspaces (npm/pnpm, UN gestionnaire, lockfile unique, Node épinglé) : `apps/web`, `packages/{tokens,ui,motion,icons,viz,domain-kinematics,domain-sysml,cad-kernel,spark-core,config}`, `services/{api,collab-worker,python-science}`, `tools/`, `docs/`. Règle dependency-cruiser : tokens ← ui ← features ; aucune feature n'importe une feature ; pas de cycle ; serveur ne partage que schémas/types ; lourds seulement via `import()`. Consolidation : UNE implémentation SysML, UNE Spark, fusion `engine/`+`engines/`, découpe fichiers > 800 lignes en modules < 400 lignes testés, sortir App.tsx du rôle de god-component. Code mort : knip/ts-prune/depcheck/dependency-cruiser → valide avec PO → petites PR. Nx : garder seulement si gain mesuré. Serveur hors `src/` → `services/api` (TS), supprime duplication standalone.mjs/expressServer.mjs.
- **7.2** Routage : vrai routeur (TanStack Router vs React Router) ; une URL par module (`/`, `/spark`, `/cinematique`, `/sysml`, `/sysml-advanced`, `/si-cad`, `/simlab`, `/ide-3d`, `/settings`…) ; chaque route chunk différé.
- **7.3** Frameworks par rôle (UNE bibliothèque par rôle) : routage, état (Zustand présent), cache serveur (TanStack Query ?), validation (Zod 4 présent), graphes (UNE parmi Cytoscape/XYFlow/ELK/D3), physique (UNE Matter/Rapier), IA (UNE couche fournisseur serveur + routeur modèles), 3D (three + différé), éditeur (Monaco local maîtrisé vs CodeMirror 6), animation (CSS natif d'abord + UNE lib), icônes (un jeu), PDF (un outil différé), HTTP (Express 5 vs Hono), lint/format (ESLint+Prettier vs Biome/oxlint).
- **7.4** Nouveaux langages à ÉVALUER (pas imposer) : Rust/WASM (build wasm-pack en CI + benchmark vs repli TS, sinon abandon), Python (fusion 3 services en 1 FastAPI+uv+Docker, OpenAPI, sandbox), TS strict partout, WebGPU/OffscreenCanvas/Workers seulement si gain mesuré. Procédure ajout framework : RFC → grille notée/5 (licence*, vulnérab*, maintenance*, poids, SSR, a11y, coût runtime, tokens, recouvrement, sortie, TS, migration ; * éliminatoire) → spike → ADR → pilote flag → registre `docs/framework-registry`. CI refuse dépendance absente du registre.

## 8. PHASE 3 — DESIGN SYSTEM ET WORKBENCH
Tokens source unique (CSS vars via Tailwind 4 `@theme` ← W3C Design Tokens) ; réduit 895 couleurs → palette sémantique ; codemods migrent 2039 classes + 4452 hex ; échelle espacement 4 px, rayons, ombres, durées, z-index nommés ; lint interdit couleur/px/z-index en dur, `!important` (154), styles inline (172) ; `@layer` CSS. Composants `packages/ui` (primitives accessibles Radix/React Aria). Workbench unifié (barre globale, explorateur modèle, zone onglets, inspecteur, panneau bas, barre d'état) ; thèmes Cathédrale + sobre ; fond Cathédrale SI-Spark (image claire visible, pas de voile noir, verre teinté dérivé de la palette, contraste mesuré ≥ 4,5:1, animation douce 60 FPS, bouton Fond animé ON/OFF fonctionnel). Logo SI-Spark 3 pistes SVG. Landing claire avec visuel produit réel + démo interactive sans clé.

## 9. PHASE 4 — PAGES FONCTIONNELLES
Modèle = source de vérité ; vues dérivées jamais copiées ; aucun SVG/HTML LLM injecté tel quel.
- **9.1 SI-Spark** (premier) : tranche sans clé (bielle-manivelle → schéma ISO 3952 + graphe + mobilité + tableau + export JSON/SVG) ; moteur déterministe local (bibliothèque paramétrique) + LLM serveur (sortie JSON stricte Zod, 3 essais puis échec) ; clés fournisseur serveur avec quota/plafond ; pipeline visible ; outils réels T1–T10 ; état vide cliquable ; UN sélecteur de moteur « Auto ».
- **9.2 Cinématique** : éditeur par liaisons (palette ISO 3952) ; calcul rigoureux (TypeScript pur, Worker/WASM) : γ = L − S + 1, fermeture torseurs, RANG SVD/QR, Ic = Σ ddl, Ec = 6γ/3γ, m = Ic − rc, h = Ec − rc, m − h = Ic − Ec ; plan/spatial explicites ; compare Grübler/Kutzbach ; 12 mécanismes de référence à résultats vérifiés par source indépendante.
- **9.3 SysML Advanced** : cockpit de vérification (m/h cliquables, traçabilité exigence↔bloc↔solide/liaison↔pièce 3D, indicateurs honnêtes séparés, synchro ISO↔SysML, analyse d'impact, paramétrique, SimLab, versions, collab, rapport conformité, export SysML v2, IA PATCHS). Diagrammes = vues dérivées.
- **9.4 SI-CAD / SimLab / IDE Pro 3D** : audit réel/partiel/factice, noyau WASM réel ou repli assumé, Workers calculs lourds, viewport ≥ 60 FPS ~2000 éléments, génération 3D depuis modèle cinématique, exports GLB/STL, éditeur Monaco différé + exécution sandboxée.
- **9.5 Collaboration** : worker Cloudflare, autorisations rooms testées, staging/prod séparés.

## 10. SÉCURITÉ (transversal)
CSP stricte (Monaco/Workers/WASM/fonts/médias), HSTS, X-Content-Type-Options, Referrer-Policy, Permissions-Policy. Plus aucune clé en URL/logs ; BYOK sûr ou proxifié serveur. Validation Zod entrées API, rate limiting, quotas, plafond dépense LLM + coupe-circuit, CORS restreint, sandbox code généré (Python/JS), sanitisation SVG/HTML, audit dépendances/licences, scan secrets historique, previews non indexables.

## 11. PHASE 5 — MÉDIAS ET ANIMATIONS
- **11.1 Intro vidéo SI-Spark** (Dr Doom) : remplace l'ancienne intro 1 s (« 01 // FORGE IA », « SI-SPARK », « SANCTUM IA · LATVERIA ENGINE · 12 AGENTS & 14 PROVIDERS ») par intro vidéo plein écran AVEC MUSIQUE, sur `/spark` uniquement, AVANT la page. Paquet spark-intro (intro-gate.js/css, médias, INTEGRATION.md, 22 tests) intégré en `<IntroGate/>` (tokens, flag, route) ; garanties : écran « Entrer » (son = geste utilisateur), plein écran + repli 100dvh iPhone, Passer (Échap), Son, Pause, progression, fin 19,6 s, une fois/session (`?intro=1` force, bouton « Revoir l'intro »), aucun octet avant clic, pause onglet masqué, repli statique reduced-motion, accès jamais bloqué si vidéo échoue (< 8 s), focus/inert. Réconcilie config/intro.ts, DeveloperPage, SparkTransitionOverlay, DoomSparkBackdrop, tests/developer-intro.test.mjs. Médias MP4 1080p ~6 Mo / 720p ~3 Mo + poster + son -16 LUFS ; stockage CDN/public cache long + Range. Photosensibilité : avertissement + mesure WCAG 2.3.1 (variations ~12,7–13,7 s, éclair 0 s). DROITS : filigrane « SOUNDAR CUTS » présent, ne pas retirer ; autorisation créateur OU montage original avant mise en ligne ; trancher par écrit + docs/credits.md.
- **11.2 Bouton « statut personnel »** (en haut) : plein écran immersif + musique, View Transitions/FLIP, shaders légers, pulsation audio-réactive (Web Audio) si gain mesuré, 4 niveaux dégradation. À la fin : statut écrit (machine à écrire, texte réel DOM, lisible lecteurs écran) puis range dans bouton. Texte validé PO (aucune affirmation non fournie) : « RYAD YAZIDI — Architecte logiciel principal · Ingénieur backend (Python/Docker) · Ingénieur frontend (Next.js/three.js) · Ingénieur systèmes mécaniques & MBSE · DevSecOps · Rédacteur technique. » ; court dans bouton : « RYAD YAZIDI · Architecte logiciel & systèmes mécaniques ». Respecte 11.1 (droits, a11y, photosensibilité, données).

## 12. PHASE 6 — PERFORMANCE, DÉPLOIEMENT, OBSERVABILITÉ
Budgets respectés ; code splitting par route/interaction (éditeur/3D/WASM/solveurs/PDF/Mermaid à l'ouverture du panneau) ; Workers > 50 ms ; polices auto-hébergées sous-ensemble ; images AVIF/WebP responsives ; fonds animés après LCP ; plus de statiques lourds inutiles (`public/simulation-3d-system-design.html` 720 Ko : intégrer ou chiffrer ; `artifacts/` 4,2 Mo : sortir du dépôt) ; build allégé (retire plafond 2,8 Go si possible, réactive cache Rollup, mesure). Environnements Dev/Preview/Production (+Staging si ADR) ; matrice variables. Branches : main déployable, PR obligatoire, checks requis, historique linéaire, pas force-push, CODEOWNERS, nettoyage validé PO. Pipeline PR : lint/types/tests/build/preview/E2E/Lighthouse/budgets/smoke + commentaire auto. Sur main : + déploiement prod + smoke + /api/health + /api/version. Sécurité pipeline : permissions min, actions épinglées SHA, pas de secrets forks. Cockpit : docs/deployments.md + page /status protégée (version, commit, santé services, erreurs, Web Vitals, coût, dépense LLM). Rollback < 2 min testé. Observabilité : Web Vitals réels, logs structurés, erreurs source maps privées, alertes. Domaine/redirections/sitemap/robots (prod indexable, previews non). Docs courtes dans /docs (architecture, registre frameworks, ajout procédure, tokens, composants, indicateurs, mobilité, animations/budgets, déploiement, rollback, runbook, rotation secrets, credits.md).

## 13. TESTS D'ACCEPTATION FINAUX (rejoués par le PO)
A1 PR → preview auto + commentaire (URL/checks/poids/perf) ; PR cassant route ou dépassant budget bloquée. A2 Fusion main → prod ; /api/version bon commit ; canari visible. A3 Chaque module URL directe + retour navigateur. A4 SI-Spark sans clé « bielle-manivelle » → schéma ISO + graphe + m/h plan + tableau + exports ; « inconnu » → message honnête ; IA → modèle validé ou échec 3 essais. A5 Changement liaison → MAJ partout. A6 Intro Doom : /spark → Entrer → vidéo+son → Passer/Échap → fondu ; une fois/session ; aucun octet avant clic ; repli statique. A7 Bouton statut : plein écran, musique, texte final lisible, rangement ; dégradé OK. A8 Fond Cathédrale : image claire, texte lisible (contraste 5 largeurs), ON/OFF mémorisé. A9 Design : plus de couleur/px/z-index en dur, 0 !important injustifié, palette unique, Storybook, rien d'ancien style. A10 Aucun bouton factice ; 0 erreur console ; axe OK ; clavier complet. A11 Budgets tenus, Lighthouse ≥ 90, avant/après meilleur. A12 Aucun secret (scan vert), en-têtes sécurité, previews non indexables. A13 Rollback < 2 min ; /status réservée PO. A14 12 mécanismes référence passent ; aucune fonction décorative.

## 14. LINEAR
Project « SI-STUDIO Réforme Totale », milestone par phase (P0 Déploiement, P1 Filet, P2 Architecture, P3 Design, P4 Pages, P5 Médias, P6 Perf/Prod) + epics par page/chantier. Issues atomiques (contexte, preuve attendue, critères, estimation, labels, dépendances, risques) ; statut temps réel ; PR liées ; synthèse fin milestone avant/après ; bugs/dette tracés.

## 15. COMMUNICATION
Après chaque phase : rapport court (liens preview/prod, SHA, captures/vidéos avant/après, mesures, tests, « Ce qui ne marche pas encore »). Pas d'auto-félicitation. Toute décision structurante (Vercel, frameworks, langages, droits médias, hébergement) → 2 options + risques/coûts + ATTENDS VALIDATION.

## 16. PREMIÈRE ACTION
Phase 0 uniquement : enregistre ce plan (MASTER_PLAN.md + AGENTS.md) ; inventaire projets Vercel (Root Directory, montage hf-ai-engine), inventaire Toutes branches, canari /api/version prouvé preview ET prod, localisation intro SI-Spark, rapport chiffré causes racines + issues Linear. Ne modifie rien d'autre avant validation.

---

## NOTES COMPLÉMENTAIRES DU PO (ajoutées en session)
- **Liaison Clay / Demios / Anti-Gravity** : aucune liaison entre ces modules aujourd'hui. À penser : les relier au niveau terminal (réalisation des schémas avec ces « clays »).
- **Advanced Modeling — page SI4 3D** : ne fonctionne pas ; code posé « comme un démo » apparaît comme schéma 3D mais aucune modélisation 3D réelle des nouveaux codes utilisateur. À corriger (modélisation 3D réelle).
- **IDE Pro 3D** : fournir le source de VS Code et avoir un résultat réel (éditeur Monaco = vrai source VS Code, transpileur C#→Three.js réel).
- **Style / AMP** : amélioration totale du style ; le bouton AMP en haut (animation Doom d'entrée + statut technique développeur) — ajouter petits détails style/framework pour bon résultat.
- **Vercel** : plusieurs erreurs de déploiement/import de frameworks → bien déployer tous les codes sources ; reformer la chaîne d'architecture des frameworks pour rapidité d'ouverture des pages ; réformer/exporter directement vers la repo pour résultat automatique identique à l'URL Vercel.
