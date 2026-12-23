# SI-STUDIO V10 — Cinematics Industries (ISO 3952 · SYSML STUDIO · SI-Spark · SI-CAD · IDE Pro 3D · System Design)

> **Plateforme d’Ingénierie Multimodale : Cinématique ISO 3952 (20 liaisons, feuille vierge `Ctrl+K`, esthétique `schema-cinematique.com`), `SYSML STUDIO — INTELLIGENT SYSTEMS ENGINEERING` + `SYSML COPILOT — POWERED BY GEMINI` (esthétique Wireframe / Atrium Béton `bricelab.dev`, 8 étapes guidées, 10 outils contrôlés Zod v4, approbation humaine, rollback/versioning, 7 diagrammes actifs + `par` extension future), System Design 2D/3D WebGL (10 BDD SQL/NoSQL, Eraser Studio `Document | Both | Canvas`, LangGraph StateGraph), **`SI-Spark`** (forge IA plein écran, **nouveaux modules Premium `SI-CAD` & `IDE Pro 3D`**, 12 Agents IA, PySpark & SQL, `API Router` 14 fournisseurs `freellmapi` `/v1`), Terminal `Muse CLI` & `Google Antigravity IDE` & Multi-Work Cloud (Yjs CRDT + Supabase).**
>
> **Développement de RYAD YAZIDI** · Déploiement production : [`https://cinematics-industies.vercel.app`](https://cinematics-industies.vercel.app)

### Nouveautés majeures V10 (100 % additif & isolé — 2 onglets Premium dans `SI-Spark`)
- **`SI-CAD` (`src/premium/si-cad/`, lazy-loaded) — Studio CAO 3D Paramétrique (inspiration SolidWorks / Fusion 360 / CATIA 3D) :**
  - Viewport **Three.js PBR** (ombres douces, coupe dynamique **X/Y/Z**, **vue éclatée**, repère $(O,\vec{x},\vec{y},\vec{z})$, raycasting/sélection, cotation interactive 2 points en mm, shader **GLSL** de courbure/arêtes heuristique).
  - Arbre de conception complet (**10 types de pièces** : prisme, bloc chanfreiné percé, équerre L, arbre, tube/alésage, cône, engrenage droit ISO, poulie à gorge par révolution, bride percée, joint torique ; répétitions linéaires/circulaires ; **8 matériaux industriels** ; **8 types de contraintes** reliées aux liaisons ISO 3952).
  - **Graphe de contraintes Cytoscape.js** reliant pièces CAO ↔ liaisons ISO 3952 ↔ exigences SysML `[REQ]`, avec synchronisation directe vers les ateliers ISO 3952 / SysML.
  - Calculs **Comlink Web Worker** (`src/workers/cadMetrics.worker.ts`) : volume, masse, centre de gravité, inertie diagonale (Steiner), interférences AABB et mobilité/hyperstaticité de Grübler 3D. Adaptateur **Rapier.js Wasm** optionnel (`window.__SI_RAPIER__`) avec solveur rigide 3D analytique local 60 Hz.
  - Import **STL / OBJ / `.sicad.json`** et export **GLB / STL / OBJ / STEP AP214 / CadQuery (`.py`) / build123d (`.py`) / OpenSCAD (`.scad`) / JSON**.
  - **Copilote IA Multimodal (`POST /api/v1/si-cad/copilot`)** : texte + croquis/plan image, validation **Zod v4**, approbation humaine explicite (zéro mutation directe), audit interférences & allègement massique.
- **`IDE Pro 3D` (`src/premium/ide-pro-3d/`, lazy-loaded) — Studio de Génération 3D en C# & Three.js :**
  - **Monaco Editor** multi-fichiers (`Generator.cs`, `MeshBuilder.cs`, `SceneViewport.ts`, `Shaders.glsl`, `ModelParams.json`) avec repli instantané hors ligne numéroté, raccourci `Ctrl+Entrée` et menu discret de 5 modèles C# paramétriques (réducteur, bras robotisé 3R, amortisseur à ressort, châssis portique, train épicycloïdal).
  - **Transpileur/interpréteur AST C# typé 100 % sûr (zéro `eval`)** : attributs `[Param("Label", min, max, step)]` générant des curseurs temps réel, `Math.*`, boucles `for` bornées, `if/else`, arguments nommés, API `MeshBuilder.Add*`, avec proxy optionnel vers un runner `.NET` (`DOTNET_RUNNER_URL`) protégé anti-SSRF.
  - Viewport **Three.js `BufferGeometry`** (PBR, filaire, **GLSL Custom** éditable en direct, boîtes englobantes, normales, turntable) + export **GLB / STL / OBJ / JSON**.
  - Orchestration **`Effect`** (timeouts, retries exponentiels, erreurs typées) + journal de workflows compatibles **`Temporal`** (`src/premium/shared/effectPipeline.ts`), console horodatée, télémétrie GPU et **Copilote IA C#** (`POST /api/v1/ide3d/copilot` : génération, ajout `[Param]`, auto-correction).
- **Couche optionnelle Rust/Wasm & Elixir Phoenix (`repli local automatique`) :**
  - Crate Rust `wasm-bindgen` prêt à compiler (`wasm/si_cad_kernel/`) + pont navigateur (`src/premium/shared/wasmKernelBridge.ts`).
  - Adaptateur **Phoenix Channels v2** WebSocket (`src/live/phoenixLiveAdapter.ts`) avec bascule automatique sur `BroadcastChannel` multi-onglets.
  - Sous-routeur Express 5 dédié (`src/server/routes/premiumCadIdeRouter.mjs`) monté sur `/api/v1` + suite **`npm run test:si-cad-ide3d-api`**.

### SI-Spark Prompt → Résultat (refonte V14)
- **Écran de création simplifié** : une barre de prompt, cible d’ingénierie, choix de modèle, pièces jointes PNG/JPG/WebP et aperçu intégré. Après génération, l’espace devient un workbench conversationnel 35/65 avec aperçu, données JSON, export, itération et action « Appliquer à l’Atelier ».
- **Fond Sanctum conservé** : `/doom-spark-bg.jpg` (1920×1080 paysage), fond fixe, parallaxe et effets du composant `DoomSparkBackdrop` restent inchangés. Le sélecteur `FOND ON/OFF` garde son comportement. Les outils Agents, PySpark, Console, Live et API Router sont regroupés dans le menu « Outils SI-Spark supplémentaires » afin de réduire la barre sans supprimer leurs routes.
- **Passerelle Qwen** : `src/engines/ai/qwenSparkEngine.ts` envoie le JSON structuré à `/api/v1/llm/route`, valide via Zod et tente une auto-réparation. Les images passent uniquement au provider OpenRouter compatible vision ou à un Ollama explicitement configuré côté serveur. Les clés ne sont jamais embarquées dans le bundle; la génération d’ingénierie possède un repli local déterministe via les moteurs SI-Spark existants.
- **Streaming** : l’interface affiche des étapes de progression, mais la route multi-provider actuelle renvoie une réponse complète, pas des tokens SSE. Un flux token par token demandera une extension SSE séparée du contrat de la passerelle.
- **Qwen Code CLI optionnel** : `npm run qwen:code` lance le paquet officiel publié `@qwen-code/qwen-code` à la demande (`npx`, Node ≥22); il n’est pas inclus dans le bundle web et s’installe uniquement lorsqu’on exécute le script.
- **Ollama** : le serveur auto-hébergé peut utiliser un Ollama local via `OLLAMA_BASE_URL=http://localhost:11434/v1`. Cette variable doit rester côté serveur; une instance Vercel distante ne peut pas accéder au localhost du navigateur.

### Nouveautés majeures V9 (Refonte UX, Visuelle, Transitions & Création de zéro)
- **Identité officielle harmonisée :** le site porte le nom **`SI-STUDIO`** et le mode IA premium retrouve son nom **`SI-Spark`** (suppression du style sombre cloisonné et du logo casque `DoomEmblem`), signature **`Développement de RYAD YAZIDI`** conservée partout.
- **`SI-Spark` plein écran homogène & clair :** fond cathédrale `/doom-spark-bg.jpg` net, lumineux et fixe sur toute la page (`intensity` par défaut `88 %`, sans désaturation grise), barre de navigation flottante unique en verre fumé (`SI-Spark Forge (2 Missions)`, `12 Agents IA`, `PySpark & SQL`, `Console`, `API Router`, `Cockpit`, `Méca-IA Pro`, `Live & Workers`, `Labo Tech`, sélecteur d'ambiance, bouton `FOND ON`, inspecteur latéral escamotable), hero centré `SI-SPARK`, statut API honnête (zéro badge inventé) et cartes `MISSION 01` / `MISSION 02`.
- **Transition architecturale de `2,0 s` (`2000 ms`) à l'ouverture de chaque page :** animation Framer Motion soignée (`SparkTransitionOverlay.tsx` + `useSiStudioTheme.ts`) avec grille blueprint, anneaux fins, accents propres à chaque atelier, barre de progression `2,0 s`, raccourci clic / `Échap` pour passer et support `prefers-reduced-motion`.
- **Page d'accueil animée & orientée création (`HomePage.tsx`) :** hero Iron Man avec parallaxe souris fluide, anneaux HUD orbitaux, halo respirant, guide **Comment créer en 3 étapes**, 4 ateliers principaux, générateur paramétrique rapide, sélecteur interactif des 20 liaisons ISO 3952, spotlight `SI-Spark` et grille d'accès direct aux outils (Agents, API Router, Muse CLI, Copilot, Cloud, Exports).
- **Suppression des boutons de démo/exemples envahissants :** démarrage sur un projet vierge éditable (`Nouveau Projet SI-STUDIO`), retrait de la galerie de 8 démos sur l'accueil, du sélecteur `DEMO_SYSTEMS` en barre cinématique et des puces d'exemples dans le compositeur `SI-Spark`.
- **Polissage global, alignement profil & styles de référence actifs :** avatar/bouton `Compte` parfaitement aligné dans `TopNavHeader.tsx`, indicateur live **`API`** branché sur `GET /api/v1/health` + `/api/v1/llm/providers`, Copilot IA & CLI accessibles depuis toutes les pages (commandes `api health`, `api providers`, `copilot <question>` ajoutées à `Muse CLI`), surfaces CSS enrichies `.sysml-bricelab-wireframe` / `.sysml-bricelab-atrium` (`bricelab.dev`), `.si-schema-drafting` (`schema-cinematique.com`) et `.si-system-design-bg`.

### Nouveautés majeures V8 (100 % additif — zéro suppression)
- **`SYSML STUDIO — INTELLIGENT SYSTEMS ENGINEERING` & `SYSML COPILOT — POWERED BY GEMINI` :**
  - Onglet **`09 Studio IA`** (`src/sysml/copilot/SysMLGuidedStudioPanel.tsx`) : workflow d'ingénierie système guidé en **8 étapes** (*Définition → Découverte → Exigences → Analyse fonctionnelle → Architecture structurelle → Construction & Approbation → Diagrammes supportés → Vérification heuristique*), Explorateur de modèle, Inspecteur contextuel, Comparaison/Restauration de versions (`rollback`), journal d'activité et export dossier SRS/SAD Markdown.
  - Panneau persistant **`Copilot Gemini`** (`src/sysml/copilot/SysMLCopilotDrawer.tsx`) accessible sur tous les onglets SysML (`00..08`) avec amorces de conversation, distinction stricte **Faits confirmés / Hypothèses / Informations manquantes / Questions / Avertissements**, édition JSON inline, **Approuver & Appliquer / Rejeter / Tout approuver / Undo**.
  - Endpoint serveur protégé **`POST /api/sysml-copilot`** (et `POST /api/v1/sysml-copilot`) via `@google/genai` : clé **`GEMINI_API_KEY` uniquement côté serveur** (jamais exposée dans `VITE_*`, jamais en clair dans `localStorage`, jamais journalisée), `GEMINI_MODEL` configurable, rate-limiting AI dédié (`45 req/min/IP`), validation Zod v4 stricte sur 10 outils contrôlés, garde-fou serveur forçant **`par` (Paramétrique) à `supported: false`** (extension future), et repli déterministe complet préservant 100 % de l'édition manuelle si l'API est indisponible.
  - Mention explicite : les contrôles IA sont **heuristiques** et ne constituent pas une vérification formelle ni une certification.
- **Routeur IA Multi-Fournisseurs `FreeLLMAPI` (`/api/v1/llm/*` & onglet `Doom Spark → API Router`) :**
  - Inspiré de [`tashfeenahmed/freellmapi`](https://github.com/tashfeenahmed/freellmapi) : catalogue de **14 fournisseurs** (Google Gemini, routeur auto-hébergé `freellmapi` `/v1`, Groq, OpenRouter `:free`, Cerebras, SambaNova, Mistral, GitHub Models, Hugging Face, NVIDIA NIM, Together, Fireworks, Cohere, DeepSeek), failover automatique dans `geminiOrchestrator.ts`, lecteur HTTP borné (1 Mo), garde-fou SSRF (blocage `169.254.169.254` / `.internal`), masquage des tokens dans les erreurs, zéro clé codée en dur (variables d'environnement serveur ou coffre `sessionStorage` AES-GCM).
- **System Design Studio V8 :**
  - **Catalogue 10 Bases de Données** (`src/components/system-design/DatabaseCatalogBar.tsx`) : 5 SQL (`MySQL`, `PostgreSQL`, `Microsoft SQL Server`, `Oracle Database`, `SQLite`) + 5 NoSQL (`MongoDB`, `Apache Cassandra`, `CouchDB`, `Redis`, `Neo4j`), fiche technique CAP/ACID/p99 et insertion directe d'un nœud `SDNode` dans le canvas 2D & la scène 3D WebGL.
  - **Eraser Studio & LangGraph StateGraph Runner** (`src/components/system-design/EraserAndLangGraphStudio.tsx`) : vue split **`Document | Both | Canvas`** (exemple `Instagram Home Feed Load`, DSL bidirectionnel vers 2D/3D) + exécuteur visuel de graphe à états (`__start__ → ingest_brief → pick_database → design_topology → check_spof ⇄ patch_redundancy → compile_blueprint → __end__`) avec `Step`, `Run Graph`, checkpoint JSON et patch redondance `replicas >= 2`.
- **Google Antigravity CLI + IDE Schémas par Code (`◈ Antigravity IDE` dans la console inférieure) :**
  - À côté de `▸ Muse CLI` : commande locale Windows PowerShell copiable (`irm https://antigravity.google/cli/install.ps1 | iex` — non exécutée dans le navigateur) + **IDE intégré 3 langages DSL** (`System Design DSL` compilé vers 2D/3D via `si:load-sd-blueprint`, `SysML v1.6 DSL` → Mermaid, `ISO 3952 DSL` → validation des 20 liaisons & mobilité/hyperstaticité).
- **Suite de tests automatisés V8 (`npm run test:llm-gateway`) :** 13 tests couvrant les 8 étapes MBSE, rejet Zod, JSON IA invalide, clé absente, `401`, `429` rate limit, erreur réseau, SSRF, masquage de secrets et garde-fou `par`.

### Nouveautés majeures V7
- **Renommage officiel :** site renommé **`SI-Spark`**, page IA renommée **`Doom Spark` — `DOOM INTELLIGENCE LAB`** (signature `Développement de RYAD YAZIDI` conservée).
- **Navigation supérieure réorganisée :** 3 clusters clairs sans surcharge (`Accueil` · `Cinématique ▾` · `SysML ▾` · `System Design` · `Projet ▾` · CTA premium **`Doom Spark`**) + bouton Terminal/CLI accessible sur chaque page.
- **Refonte complète `Doom Spark` (5 zones, 100 % des 8 outils conservés) :** palette souveraine métallique/obsidienne (`#080A0D` · `#101419` · `#191F25` · `#303943` · `#AEB7C0` · `#68737E`), accents contrôlés émeraude (`#087A50` · `#063C2C` · `#20B879`) et or antique (`#A88A50` · `#715A36`), emblème vectoriel original `<DoomEmblem />`, bannière Sanctum cadrée homogène (`public/doom-spark-bg.jpg`) avec fond ambiant étalonné (~32 % par défaut, curseur `0–100 %`), inspecteur contextuel (ping API live, télémétrie, ambiance) et états IA explicites (`READY` / `PROCESSING` / `COMPLETED` / `ERROR`).
- **Animation cinématique d'entrée `Doom Spark` :** transition double volet métallique + anneaux de télémétrie + balayage laser émeraude (`1 150 ms`, compatible `prefers-reduced-motion`, `pointer-events-none`).
- **Fiabilisation IA Gemini dans Spark :** migration automatique `gemini-3.8-flash` → **`gemini-2.5-flash`**, cascade automatique de repli (`gemini-2.5-flash → gemini-3.5-flash-lite → gemini-2.5-flash-lite → gemini-4-argon`), suppression automatique de `temperature` pour les modèles `3.5*`/`4*` et sur erreur `400`, nettoyage des blocs Markdown ```` ```json ```` dans les 12 agents, 20/20 liaisons ISO dans le prompt, et fallback analytique local transparent conservant le diagnostic réel.
- **Terminal intégré `Muse CLI` :** onglet dédié dans la console inférieure (`help`, `status`, `analyze`, `joints`, `sysml audit`, `api health`, `api key`, `open <atelier>`, `spark <prompt>`, `install` copiant `irm https://dev.meta.ai/install.ps1 | iex` pour exécution dans Windows PowerShell local).
- **SysML Architectural Lab (inspiration partielle `bricelab.dev`) :** bandeau `SESSION 0x…`, bascule `WIREFRAME` ↔ `ATRIUM` béton/ardoise, repères `+` et onglets numérotés `00..08` sans perte d'aucun des 7 diagrammes.
- **Mode libre Cinématique (inspiration `schema-cinematique.com`) :** palette rapide `Ctrl+K` (20 liaisons), raccourcis directs (`1–9, 0, E, G, K, A, M, V, B, P, ?`), carte d'accueil 3 étapes sur toile vierge, bascule feuille `Papier ISO` / `Blueprint`, et fiche raccourcis `?`.
- **Hero Accueil (Iron Man) :** retouches HUD Arc-Reactor (équerres d'angle, ligne de balayage subtile compatible `prefers-reduced-motion`, encart télémétrie discret, correction des compteurs `20 liaisons` / `7 diagrammes`).

---

## 1. Architecture Multi-Frameworks (Vue Textuelle & Interopérabilité)

SI-Spark V7 est structuré en **monorepo Nx v24 (7 sous-projets)** combinant des frameworks spécialisés pour le rendu, le style, les animations, la modélisation visuelle 2D/3D, le calcul scientifique en Web Workers, la collaboration temps réel et les API backend.

> **Transparence technique :** ce document distingue explicitement les **frameworks actifs en production** (exécutés en direct sur Vercel / navigateur / Node.js) des **compagnons / scaffolds optionnels** fournis dans le monorepo pour déploiement étendu.

### 1.1 Schéma global d’interopérabilité (Mermaid)

```mermaid
flowchart TB
  subgraph Client["Navigateur — SPA Principale (Actif en prod)"]
    UI["React 19 + TypeScript 5.7<br/>Bundlé par Vite 6.2"]
    STYLE["Tailwind CSS v4.1 (@tailwindcss/vite)<br/>Tokens CSS + Thèmes SI-Studio / DOOM"]
    MOTION["Framer Motion v15<br/>layoutId nav pills · transitions · micro-interactions"]
    FLOW["@xyflow/react v13 (React Flow)<br/>SysML STM/UC/ACT & System Design 2D"]
    GFX["SVG ISO 3952 + Three.js WebGL<br/>Cytoscape / D3-Zoom · Mermaid 12 · KaTeX"]
    WORKERS["Web Workers via Comlink v4<br/>kinematics · simulation · sysml-audit · media"]
    PHYS["Solveurs Client<br/>mathjs v15 · matter-js · Newton-Raphson · PBD"]
    CRDT["Collaboration Live — Yjs v13 CRDT<br/>BroadcastChannel + Supabase Realtime + SSE"]
    VAL["Validation Stricte — Zod v4.6"]
  end

  subgraph Edge["Backend API — Express 5 / Node.js 22 (Actif local & Vercel Serverless)"]
    EXP["Express 5.3 + Helmet 8 + CORS<br/>src/server/expressServer.mjs & api/v1/index.mjs"]
    CORE["Noyau de Calcul Serveur<br/>src/server/expressCore.mjs"]
    SSE["Relais Collaboratif SSE<br/>/api/v1/collab/:room/{stream,push}"]
    PROXY["Proxy Vision Gemini<br/>/api/v1/spark/vision-to-schema"]
  end

  subgraph Cloud["Services Cloud Externes"]
    SB["Supabase<br/>PostgreSQL + RLS · Auth · Realtime Broadcast"]
    GEM["Google Gemini API<br/>@google/genai · @ai-sdk/google · Imagen 3 (opt.)"]
  end

  subgraph Optional["Compagnons Monorepo Nx Optionnels (installations dédiées)"]
    NEXT["services/nextjs-portal<br/>Next.js 15 App Router (SSR / BFF)"]
    PY["pyspark_engine/<br/>Apache PySpark 3.5+ DataFrame/SQL/MLlib"]
    FAPI["services/scientific-fastapi<br/>FastAPI / SciPy / SymPy"]
    WASM["services/wasm-solver<br/>Rust / wasm-bindgen"]
    DIST["services/distributed-compute<br/>Ray / Dask"]
  end

  UI --> STYLE
  UI --> MOTION
  UI --> FLOW
  UI --> GFX
  UI --> WORKERS --> PHYS
  UI --> VAL
  UI <--> CRDT
  CRDT <-->|Multi-onglets| CRDT
  CRDT <-->|Cross-appareils| SB
  CRDT <-.->|Fallback SSE| SSE
  UI <-->|HTTPS /api/v1/*| EXP
  EXP --> CORE
  EXP --> SSE
  EXP --> PROXY --> GEM
  UI -.->|Clé utilisateur chiffrée AES-GCM| GEM
  UI <-->|Auth & Projets RLS| SB
  NEXT -.->|Rewrites /api/v1/*| EXP
```

### 1.2 Flux textuel couche par couche (comment les frameworks travaillent ensemble)

1. **Orchestration Monorepo — Nx `24.1` (`nx.json` + `project.json`)**
   - Unifie **7 projets** sous un graphe unique de dépendances et de tâches (`typecheck`, `build`, `serve`, `test`, `syntax-check`).
   - Permet de vérifier l’ensemble du frontend, du serveur Express 5, du portail Next.js, des modules Python et de FastAPI via `npm run nx:check-all`.

2. **Couche Frontend Core — React `19.0` + TypeScript `5.7` + Vite `6.2` (`si-studio-web`)**
   - **`src/App.tsx`** orchestre le cycle de vie des onglets Multi-Work, le routage lazy-loaded (`React.lazy` + `Suspense` + `WorkshopErrorBoundary`), la synchronisation Yjs (`?room=SI-XXXX`), les raccourcis Undo/Redo et la bascule de thème dynamique (`SI-Studio` ↔ `SI-SPARK Doctor DOOM`).
   - **`vite.config.ts`** découpe automatiquement le bundle via un `manualChunks(id)` fonctionnel (`vendor-react`, `vendor-motion`, `vendor-xyflow`, `vendor-three`, `vendor-math`, `vendor-physics`, `vendor-graph`, `vendor-collab`, `vendor-ai`, `vendor-supabase`, `vendor-pdf`, `vendor-katex`) et redirige `/api/*` vers `http://127.0.0.1:8787` en développement.

3. **Couche Style & Identité Visuelle — Tailwind CSS `4.1` (`@tailwindcss/vite`) + CSS Tokens (`src/index.css`)**
   - Tailwind v4 gère la mise en page responsive, les grilles bento, le glassmorphism (`backdrop-blur-xl`) et les états interactifs sans fichier de configuration lourd.
   - Deux palettes cohérentes cohabitent :
     - **SI-Studio (Ingénierie & Hero Iron Man `/hero-bg.jpg`)** : obsidienne `#050810`, cyan arc `#00F5D4`, or titane `#F59E0B`, ciel `#38BDF8`.
     - **SI-SPARK (Forge IA Doctor DOOM `/doom-spark-bg.jpg`)** : obsidienne Latveria `#040a08`, émeraude `#10B981` / `#34D399`, or impérial `#D4AF37` / `#F59E0B`.

4. **Couche Animation & Micro-interactions — Framer Motion `15.0`**
   - **`TopNavHeader.tsx`** : indicateur d’onglet coulissant à ressort (`layoutId="topnav-active-pill"`) et menu déroulant animé `AnimatePresence` des 7 diagrammes SysML.
   - **`SysMLWorkspaceHub.tsx`** : barre de sous-navigation animée (`layoutId="sysml-subnav-pill"`).
   - **`SiSparkUnifiedForge.tsx`** : sélecteur de mission dual (`layoutId="doom-mission-bar"`), transitions fluides des cartes de résultats.
   - **`HomePage.tsx` & `AuthModal.tsx`** : entrées échelonnées du hero Iron Man, retours tactiles `whileHover`/`whileTap`, modale d’authentification split-screen à ressort.

5. **Couche Éditeurs Visuels & Visualisation 2D/3D**
   - **Éditeur Cinématique ISO 3952 (`KinematicWorkshop.tsx` + `IsoBuilderDock.tsx` + `attachmentEngine.ts`)** : SVG vectoriel interactif à **20 liaisons normalisées**, glisser-déposer, aimantation magnétique sur nœuds/grille, guides d’alignement H/V, outil `connect_bar` (barre rigide entre deux liaisons), détection des liaisons flottantes + réparation topologique 1-clic.
   - **React Flow (`@xyflow/react@13`)** : utilisé dans **`SysMLFullDiagramStudio.tsx`** (éditeurs **STM** avec simulateur d’états pas-à-pas, **UC** avec frontière système/acteurs/`«include»`/`«extend»`, **ACT** avec décisions/forks) et **`SystemDesignVisualStudio.tsx`** (24 briques Cloud/IT sur 17 `SDNodeKind`, glisser-déposer, auto-layout, détection SPOF). Compatible avec le nouveau `NodeChangeset` de React Flow v13.
   - **Three.js (`three@0.187`)** : projection WebGL temps réel dans **`SystemDesignLive3D.tsx`** (thèmes `studio` et `doom`, flux de paquets animés) et viewer cinématique 3D.
   - **Diagrammes & Formules** : **`mermaid@12.4`** (export & prévisualisation multi-diagrammes), **`cytoscape@3.35` + `d3-zoom`** (graphe topologique), **`katex@0.16`** (torseurs cinématiques/statiques en LaTeX), **`pdfjs-dist@4.10`** (ingestion de dossiers PDF).

6. **Couche Calcul & Parallélisme — Web Workers (`comlink@4.4`) + `mathjs@15` + `matter-js`**
   - 4 workers dédiés (`kinematics.worker`, `simulation.worker`, `sysml-audit.worker`, `media.worker`) déportent les résolutions numériques hors du thread UI React.
   - Moteur de liaisons (`src/utils/mechanicalCalc.ts`, `src/liaisons/advancedJointEngine.ts`, `src/liaisons/JointCatalogAndApiPanel.tsx`) : formule exacte `γ = L − N + 1`, `Ic = Σ ddl`, `h = m − Ic + 6γ`, solveur de boucles fermées Newton-Raphson et transport de torseurs 3D (relation de Varignon `M_P = M_A + PA ∧ R`).

7. **Couche Validation de Données — Zod `4.6`**
   - Schémas partagés et stricts côté client (`src/extensions/schemas/siStudioSchemas.ts`, `src/sysml/sysmlExtendedTypes.ts`) et côté serveur Express (`src/server/routes/v1ExpressRouter.mjs`).

8. **Couche IA Multimodale — Google Gemini API (`@google/genai`, `@ai-sdk/google`, `@langchain/langgraph`)**
   - **`src/engine/sparkMultimodalEngine.ts`** pilote les **2 missions principales de `SI-SPARK`** :
     - **Mission 01 :** Prompt texte et/ou **image uploadée** → `runFourAgentPipeline` (Gemini Vision 4 agents) → repli proxy serveur `POST /api/v1/spark/vision-to-schema` → repli moteur analytique local → génère le schéma ISO 3952 + les **7 diagrammes SysML** + blueprint SVG/PNG **2400×1360** (+ raster optionnel `imagen-3.0-generate-002`).
     - **Mission 02 :** Prompt texte et/ou image d’architecture IT → génère le **System Design interactif 2D (React Flow) & 3D (Three.js WebGL)** + Mermaid + ADR Markdown `.md` / `.json`.
   - Les clés API saisies dans le navigateur restent chiffrées en **AES-GCM** côté client (`cryptoStorage.ts`) ; la clé serveur `GEMINI_API_KEY` n’est jamais exposée via `VITE_*`.

9. **Couche Collaboration Temps Réel Multi-Work — Yjs `13.6` CRDT + BroadcastChannel + Supabase Realtime + SSE**
   - **`src/services/liveCollabService.ts`** & **`src/components/live/LiveCollaborativeRoom.tsx`** permettent à **2+ ingénieurs de travailler simultanément** avec ou sans authentification via un lien d’invitation **`?room=SI-XXXX`** :
     1. **BroadcastChannel natif** : synchronisation instantanée multi-onglets sans latence.
     2. **Supabase Realtime Broadcast** : synchronisation cross-appareils / cross-navigateurs.
     3. **Relais SSE Express (`/api/v1/collab/:room/stream` & `/push`)** : repli automatique lorsque le backend Express est actif.
   - Synchronise le **snapshot complet `MechaProject`**, l’angle moteur `q`, les **verrous anti-conflit TTL 25 s**, les **pointeurs souris temps réel** et le **chat d’équipe**.

10. **Couche Backend & Base de Données — Express `5.3` + Node.js `22` + Vercel Serverless + Supabase PostgreSQL**
    - **Express 5 modulaire (`src/server/expressServer.mjs`)** : sécurité **Helmet 8**, **CORS** configurable, **rate-limiter** par IP, en-tête `X-Request-Id`, authentification Bearer optionnelle, noyau pur **`expressCore.mjs`** et routeur **`routes/v1ExpressRouter.mjs`**.
    - **Vercel Serverless (`api/v1/index.mjs` + `vercel.json`)** : réutilise directement `createExpressApp()` en production sur `/api/v1/*` tout en assurant le fallback SPA Vite (`index.html`).
    - **Supabase (`src/engine/supabaseWorkspace.ts` + `src/server/schema.sql`)** : authentification e-mail/mot de passe, espaces d’équipe, codes d’invitation, projets Cloud protégés par **Row Level Security (RLS)**, snapshots de version et commentaires.

11. **Couche Compagnons Optionnels (Non requis pour le runtime live)**
    - **`services/nextjs-portal/`** (*optionnel, Nx #7*) : squelette **Next.js 15 App Router** démontrant un portail SSR/SEO et une passerelle BFF redirigeant `/api/v1/*` vers le serveur Express 5 (`npm install` dédié requis dans ce dossier).
    - **`pyspark_engine/`**, **`services/scientific-fastapi/`**, **`services/wasm-solver/`**, **`services/distributed-compute/`** : modules Python / Rust / calcul distribué documentés et vérifiés syntaxiquement dans Nx (les runtimes natifs `spark`, `rustc` ou `scipy` s’installent séparément si nécessaire).

---

## 2. Catalogue des 7 Projets Nx du Monorepo

| Projet Nx | Chemin | Rôle | Statut Runtime |
| --- | --- | --- | --- |
| `si-studio-web` | `.` (`src/`) | Application SPA principale React 19 + Vite 6 + Tailwind 4 + Framer Motion | **Actif (Local & Vercel Prod)** |
| `si-studio-api` | `src/server/` + `api/v1/` | API REST & SSE Express 5 + solveurs ISO 3952 / SysML / Varignon + proxy Vision | **Actif (Local & Vercel Serverless)** |
| `nextjs-portal` | `services/nextjs-portal/` | Portail SSR / BFF Next.js 15 App Router connecté à `/api/v1/*` | Optionnel (scaffold) |
| `pyspark-engine` | `pyspark_engine/` | Moteur Python Apache PySpark 3.5+ (companion de l’éditeur PySpark navigateur) | Optionnel (Python/PySpark) |
| `scientific-fastapi` | `services/scientific-fastapi/` | Microservice FastAPI / SciPy / SymPy | Optionnel (Python) |
| `wasm-solver` | `services/wasm-solver/` | Solveur Rust / WebAssembly (`wasm-bindgen`) | Optionnel (Rust toolchain) |
| `distributed-compute` | `services/distributed-compute/` | Ordonnanceur distribué Ray / Dask | Optionnel (Python cluster) |

---

## 3. Endpoints REST & SSE (`/api/v1/*`)

| Méthode | Route | Description |
| --- | --- | --- |
| `GET` | `/api/v1/health` | État du serveur Express 5, version Node, présence proxy Gemini, nb liaisons ISO (20) |
| `GET` | `/api/v1/catalog/joints` | Catalogue complet des **20 liaisons ISO 3952** (`ddl`, `ns`, `dof`, catégorie) |
| `POST` | `/api/v1/solve/hyperstatism` | Calcul exact `γ = L − N + 1`, `Ic = Σ ddl`, `h = m − Ic + 6γ` (spatial ou plan) |
| `POST` | `/api/v1/solve/loop` | Résolution analytique + Newton-Raphson de boucles fermées (`four_bar`, `slider_crank`) |
| `POST` | `/api/v1/solve/varignon` | Transport de torseur 3D `M_P = M_A + PA ∧ R`, norme, automoment et pas |
| `POST` | `/api/v1/sysml/validate` | Audit et score (0–100) d’un bundle complet **7 diagrammes SysML** |
| `POST` | `/api/v1/system-design/audit` | Détection des SPOF (1 réplique), cache/bus/observabilité manquants, latence & SLA |
| `POST` | `/api/v1/spark/vision-to-schema` | Proxy serveur Gemini Vision (bascule proprement en fallback local sans clé serveur) |
| `GET/POST` | `/api/v1/projects` | Liste / création de projets validés par Zod v4 |
| `GET/DELETE` | `/api/v1/projects/:id` | Lecture / suppression d’un projet |
| `GET` | `/api/v1/collab/:room/stream` | Flux **Server-Sent Events (SSE)** temps réel pour une room collaborative |
| `POST` | `/api/v1/collab/:room/push` | Diffusion d’un paquet Yjs/chat/curseur vers les clients SSE de la room |

---

## 4. Les 20 Liaisons ISO 3952 & Les 7 Diagrammes SysML

- **20 Liaisons ISO 3952 :**
  - *Élémentaires (11)* : `encastrement`, `pivot`, `glissiere`, `helicoidale`, `pivot_glissant`, `rotule`, `rotule_doigt`, `appui_plan`, `lineaire_annulaire`, `lineaire_rectiligne`, `ponctuelle`.
  - *Transmissions (6)* : `engrenage`, `courroie_poulie`, `chaine_pignon`, `came_galet`, `cremaillere`, `cardan`.
  - *Élastiques & Actionneurs (3)* : `ressort`, `amortisseur`, `verin`.
- **7 Diagrammes SysML v1.6 interactifs :**
  - `REQ` (Exigences + matrice de traçabilité), `BDD` (Définition de blocs), `IBD` (Flux internes MEI animés), `STM` (États-Transitions + simulateur pas-à-pas), `SEQ` (Séquence SVG lignes de vie & messages), `UC` (Cas d’utilisation acteurs/frontière/`include`/`extend`), `ACT` (Activités, décisions & flux de contrôle).

---

## 5. Démarrage Rapide & Scripts

```bash
# 1. Installation des dépendances
npm install

# 2. Frontend Vite 6 (http://localhost:5173, proxy /api -> :8787)
npm run dev

# 3. Backend Express 5 (http://localhost:8787/api/v1/health)
npm run api:express

# 4. Vérification TypeScript stricte
npm run typecheck

# 5. Tests automatisés du noyau & du serveur HTTP Express 5 (12 tests)
npm run test:server-api

# 6. Vérification syntaxique de tous les sous-projets Nx
npm run nx:check-all

# 7. Build de production optimisé
npm run build
```

### Variables d’environnement (`.env.example`)

- **Client (publiques, optionnelles)** : `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (ou clé publishable Supabase).
- **Serveur uniquement (ne JAMAIS préfixer par `VITE_`)** :
  - `GEMINI_API_KEY` — active le proxy Gemini Vision côté Express / Vercel Serverless.
  - `SI_STUDIO_API_TOKEN` — active l’authentification `Authorization: Bearer ...` sur l’API.
  - `SI_STUDIO_CORS_ORIGIN` — liste d’origines autorisées séparées par des virgules (défaut `*`).
  - `PORT` — port Express (défaut `8787`).
  - `SERVE_STATIC=1` — sert `dist/` directement depuis Express 5.

---

## 6. Métriques Vérifiées du Dépôt (V6)

- **Code source uniquement** (`.ts`, `.tsx`, `.mjs`, `.py`, `.rs`, `.sql`, `.css`, `.html`, hors `node_modules`/`dist`/lockfiles) : **82 671 lignes** réparties sur **153 fichiers** (vs 69 937 avant la réforme V6, soit **+12 734 lignes fonctionnelles réelles**, sans remplissage ni commentaires factices).
- **Bundle principal Vite** : `index-*.js` optimisé à **609 kB** (en baisse de 24 % par rapport aux 800 kB V5 grâce au chunking fonctionnel et au lazy loading des ateliers).
- **Tests Express 5 & solveurs** : **12 / 12 validés** (`npm run test:server-api`), `tsc -b --noEmit` à **0 erreur**, Nx `syntax-check` **4 / 4 validés**.

---

## Configuration des clés API (Règle 2 — routes serverless, zéro clé en client)

SI‑STUDIO n'expose **aucune clé API dans le code client ni dans le dépôt**. Toutes les clés sont lues
côté serveur via `process.env.*` par les routes serverless Vercel :

| Route | Variable(s) d'environnement | Usage |
| --- | --- | --- |
| `POST /api/gemini` · `GET /api/gemini` (test de clé) | `GEMINI_API_KEY`, `GEMINI_MODEL` | Génération SI‑Spark, SysML Copilot, Doom Spark |
| `POST /api/hf-text-to-3d` · `GET /api/hf-text-to-3d` | `HF_TOKEN`, `HF_GPU_WORKER_URL`, `HF_GPU_WORKER_TOKEN`, `HF_3D_MODEL` | Texte → 3D Hugging Face |
| `POST /api/arena` · `GET /api/arena` | `ARENA_API_KEY`, `ARENA_API_BASE` | Proxy Arena API |

**Réglage (Vercel) :** Project Settings → Environment Variables → ajouter `GEMINI_API_KEY`
(valeur = la clé fournie, format `AQ.…` = AI Studio / Vertex AI Express, acceptée par `generativelanguage.googleapis.com`).
Les routes renvoient le **statut HTTP exact** (401 / 403 / 429 …) ; l'UI affiche « Tester la clé »
par service et ne simule jamais de résultat. Le fallback local (moteur d'architecture) reste actif
si aucune clé n'est configurée.

> Ne commitez jamais `.env`. Copiez `.env.example` → `.env` pour le dev local uniquement.
