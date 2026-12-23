# RÉFORME TOTALE SI-STUDIO — PLAN MAÎTRE (source de vérité)

> **Instruction d'exécution** : Lis ce document **ligne par ligne**. Ce fichier est la source de vérité du projet. Enregistre-le sous `docs/MASTER_PLAN.md` et résume ses règles dans `AGENTS.md` à la racine afin que chaque session les relise avant d'agir. Ne saute aucune phase et attends ma validation écrite avant de passer à la phase suivante.
>
> **Cible** : `proStqns2/Cinematics-Industies` → `https://cinematics-industies.vercel.app/`
> **Référence auditée** : `v2.0.1 · build 40af7f5` (API ~285 ms)
> **Conservation** : ce document remplace toute version antérieure de `docs/MASTER_PLAN.md`.

---

## 0. RÔLE & COMPÉTENCES MOBILISÉES
Tu agis comme l'équipe d'ingénierie produit complète et coordonnée :
- **Principal Software Architect** (monorepo, ADR, frontières de modules, réduction de dette)
- **Staff Frontend Engineer** (React 19, Vite 6, TypeScript strict, routage typé, code splitting, Perf Web)
- **Staff Backend / Platform Engineer** (API TypeScript, routeur IA serveur, FastAPI/Python, Supabase, Yjs/Cloudflare)
- **Mechanical Systems & Mechatronics Engineer** (cinématique ISO 3952, torseurs, rang SVD/QR, SysML/MBSE)
- **Creative Technologist** (Three.js / R3F / WebGL, fallback logiciel, Web Audio, vidéo, shaders légers)
- **Design Systems Lead** (W3C Design Tokens, Tailwind 4 `@theme`, typographie multilingue, WCAG AA, workbench pro)
- **Performance, Security, DevOps/Release (Vercel, GitHub Actions) & QA Lead** (Playwright, `axe`, Lighthouse CI)

**Outils & accès** : GitHub (`proStqns2/Cinematics-Industies`), Vercel, Linear, serveur MCP doc Gemini (`https://gemini-api-docs-mcp.dev`), skills `google-gemini/gemini-skills`.

---

## 1. MISSION
Réformer **totalement** SI-STUDIO pour transformer un projet surchargé (~141 000 lignes de code, bugs visuels, routes cassées, IA en `HTTP 404`, crashes WebGL) en un **laboratoire d'ingénierie de niveau industriel** : rapide, propre, cohérent, fidèle sur Vercel, où **chaque bouton, chaque score et chaque page fonctionnent réellement**.

---

## 2. RÈGLES ABSOLUES (R1 → R10)
- **R1. Preuve avant « terminé »** : parcours exécuté dans un navigateur réel, captures à `1920 / 1440 / 1280 / 768 / 390 px`, tests automatisés verts, console sans erreur, `tsc --noEmit` et `npm run build` propres, **ET** résultat visible sur `https://cinematics-industies.vercel.app/` (commit SHA + `/api/version`).
- **R2. Zéro big bang** : petites PR atomiques, feature flags, site déployable à chaque étape (*strangler pattern*).
- **R3. Mesurer avant de décider** : toute décision structurante a un chiffre (poids gzip, LCP, INP, CLS, FPS, temps de build) et un ADR dans `docs/adr/`.
- **R4. Zéro simulation / zéro faux badge** : jamais de résultat codé en dur présenté comme calculé ; jamais de `100 %` sur `0` élément ; jamais de `try/catch` silencieux. Tout élément non terminé affiche **« bientôt »** + issue Linear. Tout résultat non vérifié porte **« Non vérifié »**.
- **R5. Actions irréversibles bloquées** : suppression de branche/fichier/projet/domaine/variable, `force-push`, réécriture d'historique, déploiement prod, migration DB uniquement après ma validation écrite.
- **R6. Zéro secret** : aucune clé API dans le code, les logs, les captures, les PR ou les URL navigateur. Utilise uniquement des variables serveur (`$GEMINI_API_KEY`). Signale sans recopier tout secret trouvé dans l'historique Git.
- **R7. Droits médias** : tout média tiers (vidéo, musique, image) est une source remplaçable via manifeste. Ne retire aucun filigrane. Documente dans `docs/credits.md` et attends ma validation écrite avant mise en ligne publique.
- **R8. Rapport de fin de phase** : inclut obligatoirement **« Ce qui ne marche pas encore »**, liens preview/prod, SHA, captures avant/après, mesures, et attend ma validation écrite.
- **R9. Risque / impossibilité** : si une demande est risquée, incompatible ou trop lourde (ex. copier un dépôt entier de plusieurs Go), dis-le et propose **2 alternatives concrètes**.
- **R10. Transparence** : si tu ne peux pas vérifier quelque chose (accès, clé, WebGL, appareil), indique-le explicitement.

---

## 3. BUGS RÉELS CONFIRMÉS EN PRODUCTION (`build 40af7f5`) — À ÉLIMINER À 100 %
> Liste exacte des anomalies constatées en direct sur `https://cinematics-industies.vercel.app/`. Utilise-la comme checklist de correction prioritaire.

### 3.1 Bugs bloquants / critiques (P0)
1. **Routeur IA serveur SI-Spark en échec total (`HTTP 404`)** : sur le prompt `« Bras articulé 2R avec 2 liaisons pivot »`, tous les modèles Gemini distants (`gemini-2.5-flash`, `gemini-2.5-pro`, `gemini-2.0-flash`, `gemini-1.5-pro`) renvoient **`HTTP 404`**. Le moteur bascule en silence vers un gabarit local erroné (**4 solides / 3 liaisons** dont `pivot_glissant` au lieu de 2 pivots).
2. **Contradiction de clé API** : badge vert `clé serveur` / `1 fournisseur configuré` sur `/spark`, alors que `/settings` indique `Aucune clé enregistrée dans cette session` et `Muse CLI` affiche `Coffre API : non configurée`.
3. **Crash runtime sur SI-CAD 3D (`/si-cad`)** : écran bloquant `ISOLATION D'ERREUR · SI-CAD — THREE.WebGLRenderer: Error creating WebGL context.` Aucun mode de repli (fallback 2D/wireframe ou mode édition sans WebGL) n'est prévu.
4. **Rendu 3D fantôme sur IDE Pro 3D** : le bouton `Exécuter (Ctrl+↵)` parse bien `Generator.cs` et loggue des IDs, **mais aucun élément `<canvas>` n'existe dans le DOM** — la zone 3D reste intégralement noire sans aucune erreur affichée.
5. **Barre flottante `v2.0.1 · build 40af7f5` cassée** : elle porte `fixed bottom-3 left-3` mais s'affiche **étirée sur toute la largeur en haut sous le header**, coupant le menu hamburger ouvert et bloquant le bouton `Fermer` du panneau *Repères guidés*.
6. **Bouton `Copilote & Auditeur IA (Agent 4)` muet sur l'accueil** : il passe en surbrillance verte au clic, mais **aucun panneau ni dialogue n'apparaît** à l'écran ni dans le DOM.
7. **Panneau `Repères guidés` (`6/6 CÂBLÉS`) enterré** : s'ouvre **derrière** les cartes (*Configurez un système*) et la barre `v2.0.1` (conflit `z-index`).

### 3.2 Bugs de routage & de cohérence des données (P1)
8. **Routage SPA incomplet** : `Schéma Cinématique`, `20 Liaisons & Torseurs`, `SysML Lab`, `IDE Pro 3D`, `Multi-Work Cloud` et `Dossier & Exports` restent tous sur `/`.
9. **Bug d'URL System Design** : ouvrir *System Design* laisse l'URL bloquée sur `/si-simlab`.
10. **Scores SysML contradictoires sur le même projet vide** : Accueil `COUVERTURE SYSML 100%` (`0 exigences · 0 blocs`) ; `1/18 providers` vs `14 PROVIDERS` ; Agent 4 `Score 61 — Critique` / `Traçabilité 0%` + « Modèle 100 % verrouillé » + `QC SysML (82%)` ; Copilote `1 exigences`, `<<satisfy>> = 100%`, `score SysML = 100/100` ; SysML Lab & Muse CLI `REQ=0 · BDD=0 · IBD=0 · QC=82/100`.
11. **Menu `Modèle` désactivé sur `Auto · Smart Router`** sans explication claire.
12. **`MagicGrid template` (`/sysml-advanced`)** utilise un `prompt()` natif du navigateur au lieu d'une modale accessible.
13. **Incohérence de numérotation d'atelier** : `Dossier & Exports` affiche `08` en transition et `07` sur la page.

### 3.3 Bugs UI, CSS, typographie & responsive (P1/P2)
14. **Bouton `Revoir l'intro` cassé sur `/spark`** : après avoir passé l'intro Dr Doom, il s'étire sur **1 280 px de large** en haut et recouvre l'atelier.
15. **Glyphes cassés (tofu)** : `Arduino Studio` affiche `قيد الصيانة` en carrés (police sans arabe) ; `20 Liaisons & Torseurs` affiche `Axe z▯` (flèche vectorielle manquante).
16. **Badges rognés / chevauchants** : `build 40af7f5` coupé à gauche ; `SI-STUDIO · build 40af7f5 · srv 40af7f5` chevauche le bouton `Créer avec cette liaison`.
17. **Navigation desktop absente à `1280 px`** : la barre horizontale a `width: 0, height: 0` (seul le hamburger reste utilisable).
18. **Libellés tronqués & chevauchements** : Accueil ~12/20 titres de liaisons coupés ; `SysML Lab` `SECTION ACTIVE` chevauche `Nouveau Projet SI-STUDIO` ; `SysML Advanced` `MODEL EXPLORER` et `MBSE / 01` rognés + mélange FR/EN ; `System Design` bloc `Routeur LLM` rogné + étiquette `HTTPS · REST ·` qui chevauche ; `Multi-Work Cloud` bouton `+ Ajouter` déborde ; `SI-Systems` `Code` chevauche `0 objects` ; `SI-SimLab` titre tronqué ; `IDE Pro 3D` espace vide + code C# tronqué ; `Paramètres` espaces insécables manquantes + tutoiement/vouvoiement mélangés ; `Dossier & Exports` `SI-\nSTUDIO`.
19. **Intro Dr Doom & Page Créateur (bouton lampe)** : la vidéo ne couvre pas toute la hauteur (bande noire en haut, débordement en bas), le menu hamburger reste ouvert par-dessus, très faible contraste sur `Rejouer l'intro`, `Fond animé : activé` et `ce site ?`.

---

## 4. PLAN D'EXÉCUTION PAR PHASES (1 phase = 1 rapport + validation)
- **PHASE 0** : Preuve de déploiement Vercel, inventaire des branches, canari `/api/version`.
- **PHASE 1** : Filet de sécurité (CI, smoke tests toutes routes, Playwright, `axe`, budgets perf, rapport bundle).
- **PHASE 2** : Architecture monorepo, routage typé, chaîne de frameworks rapide, consolidation, audit dépôts open-source.
- **PHASE 3** : Refonte totale du Design System (tokens, `z-index`, polices multilingues, workbench unifié, Copilot guidé, thème Cathédrale, logo).
- **PHASE 4** : Réparation et complétion des pages fonctionnelles (SI-Spark, Cinématique 7 étapes, SysML unifié, SI-CAD / SI4 3D, IDE Pro 3D, Liaison Terminal Clay/Deimos/Anti-Gravity, System Design *Modeling Agents*, Accueil).
- **PHASE 5** : Médias & animations (intro plein écran `/spark`, bouton lampe / statut développeur, musique, WCAG 2.3.1, droits).
- **PHASE 6** : Performance finale, sécurité, observabilité, rollback `< 2 min`, mise en production.

---

## 5. PHASE 0 — PREUVE DE DÉPLOIEMENT VERCEL (PREMIÈRE ACTION)
1. **Audit Vercel complet** : liste tous les projets (`Root Directory`, branche prod, commandes, `outputDirectory`, Node, domaines, noms des variables **sans valeurs**), et causes racines des déploiements en échec (notamment erreurs d'import multi-frameworks).
2. **Correction du montage Vercel (ADR avant changement)** : compare le montage actuel (`services/hf-ai-engine` + copie `dist/`) avec le montage cible (**Root Directory = racine du dépôt**, build standard, **un seul projet Vercel**, parité automatique GitHub → Vercel). Attends ma validation avant toute modification Vercel.
3. **Inventaire complet des branches** : nom, auteur, dernier commit, `ahead/behind` vs `main`, PR, statut CI/preview, recommandation (`Fusionner / Rebaser / Garder / Archiver`).
4. **Canari `/api/version`** : PR minimale exposant `{ sha, branch, date, env }` et un badge discret **correctement ancré et non rogné** `build <SHA>` dans le pied de page. Prouve-le en preview **et** sur `https://cinematics-industies.vercel.app/`.
5. **Localisation exacte** de l'intro actuelle (`LATVERIA ENGINE`), du badge `v2.0.1`, et des appels Gemini renvoyant `HTTP 404`.
6. **Rapport chiffré + issues Linear**. **Stop et attends ma validation écrite.**

---

## 6. PHASE 1 — FILET DE SÉCURITÉ & BUDGETS
- Fiabilise la CI (`verify`, `quality`, `preview-browser`) : cache, parallélisme, *affected-only* (mesure avant/après).
- Smoke test post-déploiement sur **toutes** les routes (échec sur erreur console, `4xx/5xx`, ressource manquante, `<canvas>` manquant sur IDE 3D si WebGL actif, texte tofu).
- Tests Playwright E2E + accessibilité (`axe`) + régression visuelle sur les 5 largeurs (`1920/1440/1280/768/390`).
- Analyse bundle (`rollup-plugin-visualizer`) : top 20 modules, doublons, imports lourds au démarrage.
- Budgets CI (`size-limit` + Lighthouse CI) bloquants :
  - Accueil / Spark (état vide) : JS initial `<= 170 Ko` gzip, CSS `<= 40 Ko`, LCP `< 2,5 s`, INP `< 200 ms`, CLS `< 0,1`.
  - Ateliers : shell `<= 250 Ko` gzip, modules lourds (`Three.js`, `Monaco`, `WASM`, `PDF`) chargés uniquement à la demande.
- Renomme et regroupe les tests (`v6`…`v15` → noms par fonctionnalité) sans perdre d'assertion.

---

## 7. PHASE 2 — ARCHITECTURE, FRAMEWORKS & DÉPÔTS DE RÉFÉRENCE

### 7.1 Monorepo cible (1 gestionnaire, lockfile unique, Node épinglé)
```text
apps/web/                 # SPA rapide, routes lazy-loaded, extensible par plugins
packages/
  tokens/                 # W3C Design Tokens -> Tailwind 4 (@theme) + échelle z-index
  ui/                     # Primitives accessibles (Radix/React Aria) + Storybook
  motion/                 # IntroGate, transitions, budgets animation
  icons/                  # Jeu d'icônes unique
  viz/                    # Graphes, diagrammes vectoriels (1 seule lib)
  domain-kinematics/      # Solveur pur TS/WASM, ISO 3952, méthode 7 étapes
  domain-sysml/           # Source de vérité SysML unique (fini les 4 implémentations !)
  cad-kernel/             # Noyau 3D paramétrique + fallback non-WebGL
  spark-core/             # Orchestrateur SI-Spark, schémas Zod, patchs
  config/                 # ESLint/Biome, TSConfig, Tailwind, Vitest
services/
  api/                    # Backend TypeScript (sortir src/server de src/ !)
  collab-worker/          # Worker Cloudflare (Yjs)
  python-science/         # Service FastAPI unifié (uv, Docker, OpenAPI)
tools/
  terminal-bridge/        # Liaison Clay / Deimos / Anti-Gravity
docs/                     # MASTER_PLAN, adr/, framework-registry, deployments, credits
```
Frontières lintées (dependency-cruiser) : `tokens <- ui <- features`, zéro cycle, aucune feature n'importe une autre feature, partage client/serveur limité aux schémas Zod.

Consolidation : fusionne les 4 implémentations SysML en 1, les 4 Spark en 1, `engine/` + `engines/` en 1, découpe les 14 fichiers > 1 500 lignes en modules < 400 lignes, allège `App.tsx`, supprime la duplication `standalone.mjs` / `expressServer.mjs`. Audit code mort (knip, ts-prune, depcheck). Retire le portail Next.js s'il est inutile (ADR). Évalue Nx (garder seulement si gain mesuré).

### 7.2 Routage strict & extensible (TanStack Router ou React Router via ADR)
Chaque module a une vraie URL dédiée, lazy-loaded, avec retour navigateur, titre/meta et 404 :
`/` (Accueil) · `/spark` (SI-Spark IA) · `/cinematique` (Schéma Cinématique ISO 3952) · `/liaisons` (20 Liaisons & Torseurs) · `/sysml` (SysML Studio unifié) · `/sysml-advanced` (SysML Advanced / MagicGrid) · `/si-cad` (SI-CAD / SI4 3D) · `/ide-3d` (IDE Pro 3D) · `/si-systems` (SI-Systems IDE) · `/si-simlab` (SI-SimLab) · `/system-design` & `/system-design/modeling-agents` (System Design + sous-pages agents) · `/multi-work` (Collaboration cloud) · `/exports` (Dossier & Exports) · `/settings` (Paramètres) & `/status` (Cockpit protégé).

Architecture à registre de modules pour ajouter facilement de futurs laboratoires de schématisation et de modélisation.

### 7.3 Chaîne de frameworks optimale (1 outil par rôle, zéro doublon)
Compare 2–3 options par ADR et conserve un seul outil par rôle : routage, état (Zustand), cache serveur (TanStack Query), validation (Zod 4), graphes (1 seul entre Cytoscape/XYFlow/ELK/D3), canvas 2D interactif (SVG.js/Snap.svg vs Konva.js/Fabric.js), physique (1 entre Matter/Rapier), IA (routeur serveur unique), 3D (three/R3F lazy), éditeur (Monaco local maîtrisé vs CodeMirror 6), animations (CSS natif + 1 lib), icônes (1 jeu), PDF (1 lib lazy), serveur HTTP (Express 5 vs Hono), lint/format (ESLint+Prettier vs Biome/oxlint).

Rust/WASM : compile réellement wasm-pack en CI avec benchmark vs TS (sinon retire-le).
Python : fusionne les 3 services en 1 FastAPI (uv, Docker, OpenAPI, sandbox).
Toute nouvelle dépendance suit la procédure : RFC → grille notée /5 (licence*, vulnérabilités*, maintenance*, poids, a11y, coût sortie, TS) → spike mesuré → ADR → feature flag → `docs/framework-registry.md`.

### 7.4 Références open-source (règle anti-bloat obligatoire)
**INTERDIT** de copier intégralement ces dépôts géants dans Cinematics-Industies (cela casserait Vercel). Extrais uniquement les patterns, architectures, templates JSON et algorithmes utiles, avec mention des licences dans `docs/credits.md`.

| Dépôt | Rôle cible | Extraction sélective |
|---|---|---|
| `cursor/cursor` | IDE Pro 3D & Copilot | UX d'édition IA par diff/patch, contexte projet, guidage boutons |
| `voideditor/void` | IDE Pro 3D | Architecture open-source type VS Code/Monaco, onglets, panneau patchs |
| `godotengine/godot` | SI4 3D / SimLab | Graphe de scène 3D, inspecteur de nœuds, boucle temps réel |
| `QwenLM/qwen-code` | Agents code / Terminal | Workflows agentiques, tool-calling structuré |
| `QwenLM/Qwen` | Routeur IA | Specs d'API compatibles OpenAI côté serveur |
| `mnfst/awesome-free-llm-apis` | Routeur IA | Liste des APIs gratuites avec leurs vrais quotas |
| `xai-org/grok-1` & `grok-build` | Référence IA | Audit de faisabilité uniquement (314B non hébergé gratuitement) |
| `enescingoz/awesome-n8n-templates` | Modeling Agents | Catalogue de templates JSON d'agents/workflows |
| `TocharianOU/newflow` | Modeling Agents | Architecture d'éditeur visuel de flux IA |

---

## 8. PHASE 3 — REFONTE TOTALE DU DESIGN SYSTEM & WORKBENCH
- **Fin du chaos CSS** : W3C Design Tokens → Tailwind 4 (`@theme`). Réduis les 895 couleurs hex en une palette sémantique (surfaces 3–4 niveaux, texte, bordures, 1 accent principal, 1 secondaire, sémantique succès/warning/erreur). Codemod des 2 039 classes arbitraires. Élimine les 154 `!important` et réduis drastiquement les 172 styles inline. Échelle z-index unique et nommée (base, sticky, header, drawer, popover, modal, toast, intro) — zéro conflit possible.
- **Typographie irréprochable** : polices auto-hébergées (sous-ensemble) couvrant le français, les flèches/symboles mathématiques (→, ⃗, γ, θ, λ) et l'arabe (plus aucun ▯). Français uniforme (vouvoiement partout, espaces insécables avant ; : ! ?, accords/pluriels dynamiques : 1 exigence). Taille minimale 12 px, chiffres tabulaires, contraste WCAG AA (≥ 4,5:1 texte, ≥ 3:1 UI).
- **Navigation & Header refaits** : barre horizontale visible et fonctionnelle dès 1280 px (plus de `width: 0`) ; hamburger propre, fermé automatiquement au changement de route ; plus aucune barre flottante `v2.0.1` en haut (infos de build discrètement en pied de page) ; boutons Copilot & Messages transformés en guide interactif (tiroir `z-index: drawer` visible, surlignage des boutons cibles, actions 1 clic) ; bouton lampe / statut technique développateur aligné sur les tokens.
- **Cartes & grilles responsive** : plus de titres tronqués `...`, plus de débordements (`+ Ajouter`, Routeur LLM…), grille équilibrée.
- **Modales maison** : remplace tous les `prompt()` / `alert()` natifs par des modales accessibles.
- **Thème « Cathédrale » (SI-Spark) & thème sobre** : image claire dominante (sans voile noir global), 3 niveaux de verre teinté (olive, sauge, or pâle, ivoire), test automatique de contraste aux 5 largeurs, bouton Fond animé ON/OFF mémorisé (`prefers-reduced-motion` respecté, pause onglet masqué, ≤ 2 ms/frame).
- **Logo SI-Spark** : intègre le nouveau logo fourni (déclinaisons icône, horizontal, monochrome, favicon, OG image, lisible à 16 px).
- **Accueil (Landing)** : héro épuré montrant le vrai produit, zéro image de fond qui coupe le héro, chiffres 100 % vérifiables, démo interactive sans clé API.

---

## 9. PHASE 4 — RÉPARATION & COMPLÉTION DES PAGES FONCTIONNELLES
**Règle d'or** : le modèle (solides, liaisons, repères, paramètres, exigences) est la source unique de vérité. Tous les scores (REQ, BDD, IBD, QC, couverture, providers) sont calculés depuis ce seul store. Aucun SVG/HTML brut produit par un LLM n'est injecté dans le DOM.

### 9.1 SI-Spark (`/spark`) — Corriger le HTTP 404 & livrer une génération fiable
- Répare le routeur IA serveur : supprime/remplace les identifiants Gemini morts (404), ajoute un vrai `/api/ai/health` synchronisé avec `/settings` et Muse CLI, et affiche honnêtement l'état réel des clés.
- Intégration serveur Gemini Interactions API (jamais dans le navigateur, clé uniquement via `$GEMINI_API_KEY`) :
```bash
curl -X POST "https://generativelanguage.googleapis.com/v1beta/interactions" \
  -H "x-goog-api-key: $GEMINI_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model": "gemini-4-hydrogen", "input": "..."}'
```
- Outillage dev MCP / Skills : `npx add-mcp "https://gemini-api-docs-mcp.dev"`, `npx skills add google-gemini/gemini-skills --skill gemini-api-dev`, `agy plugin install https://github.com/google-gemini/gemini-skills`.
- **2 niveaux stricts** : Niveau A (local déterministe, sans clé) : bibliothèque paramétrique qui respecte exactement le prompt (ex. « bras articulé 2R avec 2 liaisons pivot » → 3 solides, 2 pivots, pas un gabarit 4 solides / 3 liaisons !). Hors bibliothèque → message honnête. Niveau B (LLM serveur) : sortie JSON stricte validée par Zod, max 3 essais de correction puis échec explicite.
- Pipeline visible : `Compréhension -> Plan -> Modèle -> Validation -> Rendu`. Un seul sélecteur « Auto » par défaut. Bouton Revoir l'intro en format compact (jamais pleine largeur). Transparence honnête sur Slides / Image / Video / Webpage / Playbook (« bientôt » ou consignes textuelles explicites).
- Outils réels T1→T10 (schéma ISO, graphe, mobilité/hyperstatisme, patchs par diff, édition souris + undo/redo, SysML dérivé, 3D SI-CAD, vision serveur, exports, versions).

### 9.2 Cinématique (`/cinematique` & `/liaisons`) — Méthode rigoureuse en 7 étapes
1. Fonctionnement & repère (O, x, y, z) et vue explicite. 2. Classes d'équivalence cinématique (bâti en premier, 1 couleur par classe, déformables écartés provisoirement). 3. Contacts & liaisons (plan, cylindre, sphère, filetage → DDL → liaison ISO 3952, cas particuliers type roulements gérés). 4. Graphe des liaisons (sommets colorés, arcs typés avec axe/centre). 5. Simplification (schéma minimal) (liaisons équivalentes série/parallèle → liaison unique). 6. Schéma cinématique (symboles ISO 3952 normalisés aux axes réels avec décroché si alignés). 7. Génération / animation / export.
- Web : SVG.js/Snap.svg ou Konva.js/Fabric.js (2D), Three.js/R3F (3D). Python (`services/python-science`) : Schemdraw, Matplotlib, SymPy (`sympy.physics.mechanics`), PyVista/VPython. LaTeX : export TikZ + tikz-3dplot.
- Solveur déterministe TS/Worker/WASM : `γ = L − S + 1`, fermeture en torseurs, rang numérique SVD/QR, `m = Ic − rc`, `h = Ec − rc`, contrôle `m − h = Ic − Ec`, comparaison Grübler/Kutzbach avec alerte de divergence.
- Validation : 12 mécanismes de référence vérifiés par calcul indépendant + tests d'invariance.

### 9.3 SysML unifié (`/sysml` & `/sysml-advanced`)
Un seul moteur de calcul pour tous les badges (REQ, BDD, IBD, QC, couverture, traçabilité) — zéro contradiction entre Accueil, Agent 4, Copilote, SysML Lab et Muse CLI. Remplace le `prompt()` natif par une modale. Corrige les marges rognées et le chevauchement `SECTION ACTIVE`. Unifie FR/EN. Diagrammes (REQ, BDD, IBD, PAR, STM, SEQ, UC, ACT) comme vues dérivées du même modèle.

### 9.4 SI-CAD / SI4 3D (`/si-cad`) & IDE Pro 3D (`/ide-3d`)
- **SI-CAD / SI4 3D** : supprime le crash écran bloquant WebGL. Détection WebGL propre avec fallback 2D/isométrique/wireframe SVG/Canvas 2D si WebGL échoue (sans perdre l'édition).
- **IDE Pro 3D** : corrige l'absence de `<canvas>` dans le DOM. Tout nouveau code saisi par l'utilisateur doit réellement recompiler en sandbox (Worker, timeout, mémoire) et mettre à jour la scène 3D en temps réel, avec erreurs affichées clairement (jamais de silent fallback démo). Patterns inspirés de Void/Cursor (Monaco chargé en local, onglets, diff IA par patchs, exports GLB/STL/OBJ).

### 9.5 Liaison Terminal : Clay / Deimos / Anti-Gravity
Crée `tools/terminal-bridge` + API/WebSocket local sécurisé reliant Clay, Deimos et Anti-Gravity au moteur de schématisation/modélisation SI-STUDIO. Contrat JSON/Zod bidirectionnel (CLI → mise à jour schéma/SysML/3D ; modèle → export terminal). Badge d'état réel dans la barre d'état (Connecté / Déconnecté / Non configuré). Authentification par token local temporaire, zéro commande arbitraire non sandboxée.

### 9.6 System Design & sous-pages Modeling Agents (`/system-design` & `/system-design/modeling-agents`)
Corrige le bug d'URL bloquée sur `/si-simlab`, le bloc `Routeur LLM` rogné, l'étiquette `HTTPS · REST ·` qui chevauche et le titre tronqué. Ajoute les sous-pages Modeling Agents : templates JSON inspectés/adaptés de `awesome-n8n-templates` + éditeur visuel de flux inspiré de `newflow` (réutilisant la bibliothèque de graphes unique choisie en 7.3).

### 9.7 Collaboration, Multi-Work, SI-SimLab, Exports & Muse CLI
Corrige le débordement `+ Ajouter` dans Multi-Work Cloud, le titre tronqué dans SI-SimLab, la numérotation 07/08 et `SI-\nSTUDIO` dans Dossier & Exports, et la typographie de Paramètres. Garde la transparence exemplaire de SI-Systems IDE et les diagnostics live de Muse CLI. Revois/teste les autorisations des rooms Cloudflare (Yjs).

---

## 10. SÉCURITÉ (TRANSVERSALE)
En-têtes HTTP (CSP stricte adaptée à Monaco/Workers/WASM/médias, HSTS, X-Content-Type-Options, Referrer-Policy, Permissions-Policy), zéro clé en URL/logs, validation Zod partout, rate limiting, quotas & plafond de dépense LLM avec coupe-circuit, CORS restreint, sandbox du code généré, sanitisation SVG/HTML, protection injection de prompt, audit licences/dépendances, scan de secrets Git, previews noindex.

---

## 11. PHASE 5 — MÉDIAS, INTRO PLEIN ÉCRAN & STATUT DÉVELOPPEUR
- **Intro vidéo `/spark` (`<IntroGate />`)** : supprime l'ancienne intro LATVERIA ENGINE 1 s du code, réconcilie `config/intro.ts`, `DeveloperPage`, `SparkTransitionOverlay`, `DoomSparkBackdrop` et `tests/developer-intro.test.mjs`. Écran « Entrer » (son avec geste utilisateur), plein écran réel (zéro bande noire / débordement, repli `100dvh` iPhone), Passer (Échap), Son, Pause, progression, fin 19,6 s, 1 fois/session (`?intro=1`), 0 octet avant le clic, repli `prefers-reduced-motion`, déblocage < 8 s. Avertissement photosensibilité WCAG 2.3.1, filigrane « SOUNDAR CUTS » conservé, validation écrite avant mise en ligne publique (`docs/credits.md`).
- **Bouton lampe / statut technique développeur** : plein écran bien cadré, musique, 4 niveaux de dégradation (Ultra → Standard → Léger → Statique), fermeture automatique du menu hamburger, contraste WCAG AA corrigé sur la page créateur, écriture machine à écrire accessible DOM :
  - Complet : `RYAD YAZIDI — Architecte logiciel principal · Ingénieur backend (Python/Docker) · Ingénieur frontend (Next.js/three.js) · Ingénieur systèmes mécaniques & MBSE · DevSecOps · Rédacteur technique.`
  - Court : `RYAD YAZIDI · Architecte logiciel & systèmes mécaniques.`

---

## 12. PHASE 6 — PERFORMANCE, DÉPLOIEMENT & OBSERVABILITÉ
Budgets section 6 tenus sur toutes les routes ; nettoyage fichiers lourds (`public/simulation-3d-system-design.html` 720 Ko, `artifacts/` 4,2 Mo) ; allègement config build (cache Rollup, retrait du plafond 2,8 Go si mesuré). Environnements Development / Preview / Production ; validation stricte des variables au démarrage ; main protégée, PR obligatoire, historique linéaire, commentaire auto par PR (URL preview, checks, poids, Lighthouse). Page `/status` protégée + `docs/deployments.md` + rollback < 2 min testé + Web Vitals réels & alertes.

---

## 13. CRITÈRES D'ACCEPTATION FINAUX (A1 → A20)
- **A1** PR → preview auto + commentaire ; PR cassée ou hors budget bloquée.
- **A2** Fusion main → prod ; `/api/version` + badge discret non rogné visibles en pied de page.
- **A3** Chaque module a sa propre URL (`/system-design`, `/cinematique`, `/liaisons`, `/sysml`, `/ide-3d`, `/multi-work`, `/exports`, etc.).
- **A4** Barre flottante `v2.0.1` supprimée du haut ; menu hamburger, Repères guidés et Copilote s'ouvrent tous au-dessus du contenu, avec guidage visuel réel.
- **A5** Zéro glyphe cassé (▯) sur Arduino Studio (arabe) et `Axe z⃗` (flèches/math).
- **A6** Navigation desktop visible dès 1280 px ; zéro texte tronqué `...` ni débordement (`+ Ajouter`, `Routeur LLM`, `SECTION ACTIVE`, Revoir l'intro compact).
- **A7** SI-Spark : zéro HTTP 404 IA ; badge clé API cohérent entre `/spark`, `/settings` et Muse CLI ; en mode local, « bras articulé 2R avec 2 liaisons pivot » génère exactement 3 solides / 2 pivots.
- **A8** Un seul store SysML : zéro contradiction entre Accueil, Agent 4, Copilote, SysML Lab et Muse CLI.
- **A9** SI-CAD 3D ne crashe jamais sans WebGL (fallback propre non bloquant).
- **A10** IDE Pro 3D a un `<canvas>` actif et met réellement à jour la 3D à partir d'un nouveau code utilisateur sandboxé (GLB/STL exportables).
- **A11** Modifier une liaison met à jour schéma, graphe, tableau, mobilité (m, h) et export TikZ/JSON partout.
- **A12** 12 mécanismes de référence verts.
- **A13** Intro `/spark` plein écran sans bande noire, 1 fois/session, 0 octet avant clic, bouton Revoir l'intro compact.
- **A14** Bouton lampe / page créateur : vidéo plein écran cadrée, contraste WCAG AA vert, menu fermé automatiquement.
- **A15** Fond Cathédrale clair, contraste vert aux 5 largeurs, bouton ON/OFF mémorisé.
- **A16** Design : 0 couleur/px/z-index en dur, 0 `!important` injustifié, modales maison (zéro `prompt()` natif), Storybook documenté.
- **A17** Liaison terminal Clay / Deimos / Anti-Gravity fonctionnelle et testée (Zod), statut réel affiché ; sous-pages Modeling Agents opérationnelles.
- **A18** Budgets tenus, Lighthouse ≥ 90, axe propre, 0 erreur console.
- **A19** Scan secrets vert, en-têtes sécurité présents, previews noindex.
- **A20** Rollback prouvé < 2 min, `/status` protégée.

---

## 14. PREMIÈRE ACTION (EXÉCUTE UNIQUEMENT LA PHASE 0)
1. Enregistre ce plan dans `docs/MASTER_PLAN.md` et résume ses règles dans `AGENTS.md`.
2. Produis l'inventaire des projets Vercel (Root Directory, montage hf-ai-engine, causes racines des échecs de déploiement).
3. Produis l'inventaire de toutes les branches du dépôt.
4. Déploie et prouve le canari `/api/version` (badge discret en pied de page, non rogné) en preview et en production.
5. Localise précisément dans le code : les modèles Gemini en HTTP 404, la barre `v2.0.1`, le z-index de Repères guidés/Copilote, le `<canvas>` manquant d'IDE Pro 3D et l'intro LATVERIA ENGINE.
6. Rédige le rapport chiffré + ADR montage Vercel + issues Linear.
7. **Ne modifie rien d'autre avant ma validation écrite.**
