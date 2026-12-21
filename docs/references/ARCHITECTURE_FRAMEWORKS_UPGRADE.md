# ULTRA-PRO PROMPT — ARCHITECTURE MULTI-FRAMEWORKS AUTOUR DE VITE.JS POUR SI-STUDIO (`proStqns2/Cinematics-Industies`)

> **Objectif** : conserver **Vite.js** (React 19 + TypeScript strict) comme socle ultra-rapide et lui greffer **la meilleure pile de frameworks spécialisés** (1 seul outil par rôle, zéro doublon) pour : **design & UI**, **architecture & vitesse**, **génération de modèles 3D / CAO réelle**, **schémas cinématiques & SysML**, **simulation physique & scientifique**, **IA Vision (Gemini / Arena)** et **déploiement Vercel sans erreur**.
>
> **Mode d'exécution** : exécute l'audit du `package.json` existant, installe/consolide proprement chaque framework retenu, migre progressivement les ateliers, vérifie `tsc --noEmit` + `npm run build` + navigateur réel (`1920/1440/1280/768/390 px`), **0 erreur console**, **0 doublon de bibliothèque**.

---

## 0. RÔLE & RÈGLES D'OR

Tu agis en **Principal Frontend Architect, Design Systems Lead, CAD/WebGL Engineer, Simulation Engineer & DevOps Engineer**.

1. **UN seul framework par rôle** : avant d'installer un paquet, vérifie ce qui est déjà dans `package.json` et supprime les concurrents redondants (jamais 2 moteurs physiques, 3 libs de graphes ou 2 routeurs).
2. **Vitesse Vite garantie** : tout moteur lourd (**Three.js/R3F**, **CSG/CAD WASM**, **Rapier**, **Monaco**, **ELK**, **ECharts/uPlot**, **PDF**) est **strictement chargé à la demande** (`React.lazy` / `import()`) et **isolé dans son propre chunk Vite** + **Web Worker** pour tout calcul `> 50 ms`.
3. **Compatibilité React 19 & Vercel** : vérifie les `peerDependencies`, les versions compatibles Linux/ESM et `optimizeDeps.exclude` pour les paquets WASM (ex. Rapier, Manifold/OpenCascade).
4. **Budget bundle bloquant** :
   - Accueil / SI-Spark (état vide) : JS initial `<= 170 Ko` gzip, CSS `<= 40 Ko` gzip, LCP `< 2,5 s`.
   - Shell atelier : `<= 250 Ko` gzip ; chunks 3D / CAO / Monaco / Simulation téléchargés uniquement à l'ouverture de l'atelier.
5. **Preuve obligatoire** : chaque framework ajouté doit être **réellement branché dans une fonctionnalité visible** (pas installé pour faire joli), avec zéro erreur TypeScript, build Vite propre et test navigateur réel.

---

## 1. DESIGN, UI SYSTEM & MICRO-INTERACTIONS

| Rôle | Framework retenu | Pourquoi & intégration Vite |
|---|---|---|
| **Style & Tokens** | **Tailwind CSS v4** (`@tailwindcss/vite`) | Zéro config legacy, source unique `@theme` + couches `@layer`, migration des hex/px/`z-index` arbitraires vers des tokens sémantiques (surfaces, texte, bordures, accent principal, statuts). |
| **Primitives accessibles** | **Radix UI** (`@radix-ui/react-*`) *(ou `react-aria-components` si déjà utilisé)* | Dialog, Tabs, Popover, Dropdown, Tooltip, Slider, Command (`cmdk`) : navigation clavier, focus trap, ARIA WCAG AA natifs sans surpoids. |
| **Animations & transitions** | **Motion** (`motion` / ex-Framer Motion) + **CSS View Transitions API** | Micro-interactions fluides, guidage **Copilot** (halo/spotlight `data-guide-id`), polish du **bouton lampe / animation Doom + statut développeur** (respect `prefers-reduced-motion`). |
| **Icônes** | **Lucide React** (`lucide-react`) | Un seul jeu d'icônes vectorielles cohérentes, tree-shakable, tailles `14/16/18/20 px`. |
| **Dock / Panneaux workbench** | **React Resizable Panels** (`react-resizable-panels`) | Workbench unifié (explorateur gauche, vues centrales, inspecteur droit, terminal bas **Clay / Demios / Anti-Gravity**), layout persisté. |
| **Typographie & Perf** | **Fontsource** (`@fontsource-variable/*`) | Polices auto-hébergées en sous-ensemble (zéro flash FOIT, chiffres tabulaires `tabular-nums`). |

---

## 2. ARCHITECTURE, ROUTAGE, ÉTAT & CONTRATS DE DONNÉES

| Rôle | Framework retenu | Pourquoi & intégration Vite |
|---|---|---|
| **Routage typé + Code Splitting** | **TanStack Router** (`@tanstack/react-router`) | Remplace le `pushState` manuel de `App.tsx` ; routes typées lazy (`/`, `/spark`, `/cinematique`, `/sysml-advanced`, `/si-cad`, `/simlab`, `/ide-3d`, `/labs/$slug`, `/status`) avec préchargement au survol. |
| **État client / Modèle unique** | **Zustand** (+ middleware `immer` / `zundo` undo-redo) | Unique source de vérité pour solides, liaisons ISO 3952, exigences SysML, code 3D et logs terminal. |
| **Cache serveur & requêtes** | **TanStack Query** (`@tanstack/react-query`) | Appels `/api/ai/*`, `/api/version`, `/api/health`, retries propres, états `loading/error` transparents. |
| **Validation & Contrats** | **Zod v4** (`zod`) | Contrat unique partagé entre API, Gemini/Arena JSON, pont terminal **Clay / Demios / Anti-Gravity**, modèle cinématique et schémas 3D. |
| **Registre des futurs labos** | Architecture modulaire (`src/labs/registry.ts`) | Déclare `id`, `route`, `icon`, `status` (`actif`/`bientôt`), `lazyComponent`, `guideId` pour ajouter de nouveaux laboratoires de schématisation/modélisation sans modifier `App.tsx`. |

---

## 3. GÉNÉRATION DE MODÈLES 3D, CAO & IDE PRO 3D

> **Priorité critique** : remplacer les démos statiques de **SI-CAD 3D** et **IDE Pro 3D** par un **vrai moteur code → géométrie 3D** compilé en Web Worker.

| Rôle | Framework retenu | Pourquoi & intégration Vite |
|---|---|---|
| **Moteur de rendu 3D** | **Three.js** + **React Three Fiber** (`@react-three/fiber`) + **`@react-three/drei`** | Scène déclarative performante, `OrbitControls`, `Environment`, grilles techniques, axes, cotes, éclairage studio, `frameloop="demand"` pour économiser le GPU. Chargement 100 % lazy. |
| **Génération CAO / CSG réelle** | **Manifold-3D (`manifold-3d` WASM)** *(ou **`three-bvh-csg`** si plus léger pour le premier palier ; **`replicad` / OpenCascade.js** uniquement si besoin STEP/BREP validé par ADR)* | Vraies opérations booléennes solides (union, soustraction, intersection, extrusions, perçages, chanfreins) exécutées dans un **Web Worker sandboxé** à partir du code utilisateur. |
| **Exports industriels 3D** | `GLTFExporter`, `STLExporter`, `OBJExporter` (`three/examples/jsm/exporters/*`) | Export réel et valide de la géométrie générée vers **GLB / STL / OBJ**. |
| **Éditeur IDE Pro 3D (VS Code)** | **Monaco Editor** (`monaco-editor` + workers locaux via `?worker` Vite) | Cœur exact de VS Code **hébergé localement sans CDN externe**, coloration TS/JSON, autocomplétion typée sur l'API SI-CAD 3D, erreurs inline ligne/colonne, arborescence multi-fichiers virtuelle et import/export ZIP compatible VS Code. |
| **Sandbox d'exécution code 3D** | **Web Worker dédié** (timeout strict, zéro accès DOM/réseau) | Compile et exécute le script utilisateur (SI-CAD 3D / IDE Pro 3D), retourne un `ArrayBuffer`/JSON de maillage transférable (*zero-copy*) + diagnostics réels. |

---

## 4. SCHÉMAS CINÉMATIQUES ISO 3952, SYSML & GRAPHES

| Rôle | Framework retenu | Pourquoi & intégration Vite |
|---|---|---|
| **Graphes & Diagrammes SysML** | **`@xyflow/react`** (React Flow) + **`elkjs`** (auto-layout en Worker) | Consolide les implémentations multiples en **une seule pile** (supprime les doublons inutilisés Cytoscape/D3 si non requis). Diagrammes `REQ`, `BDD`, `IBD`, `PAR`, `STM`, `SEQ`, `UC`, `ACT` dérivés du modèle unique. |
| **Schémas ISO 3952** | **Moteur SVG vectoriel déterministe maison** (symboles normalisés orientables) | Jamais produit par du SVG brut venant d'un LLM : rendu mathématique exact à partir du modèle JSON validé (bâti, pivot, glissière, rotule, encastrement, hélicoïdale, appui plan, ponctuelle…). |
| **Bridge Terminal ↔ Schémas** | **Event Bus typé Zod** (`Clay` / `Demios` / `Anti-Gravity`) | Toute commande terminal produit des opérations (`CREATE_LINK`, `UPDATE_PARAM`, `GENERATE_SCHEMATIC`, `VERIFY_MOBILITY`, `SYNC_3D`) reflétées en direct dans les vues, et inversement. |

---

## 5. SIMULATION PHYSIQUE, CINÉMATIQUE & COURBES

| Rôle | Framework retenu | Pourquoi & intégration Vite |
|---|---|---|
| **Simulation mécanique 3D (rigide/contraintes)** | **Rapier3D WASM** (`@dimforge/rapier3d-compat`) | Remplace Matter.js / moteurs redondants ; simulation corps rigides, liaisons et collisions en **Web Worker**, fluide à `>= 60 FPS`. |
| **Solveur cinématique exact** | **Module TypeScript pur déterministe** (SVD/QR rang numérique, torseurs) | Calcule `γ = L − S + 1`, `Ic`, `Ec`, `rc`, `m = Ic − rc`, `h = Ec − rc`, contrôle `m − h = Ic − Ec`, comparaison Grübler/Kutzbach et loi entrée-sortie (en Worker si `> 50 ms`). |
| **Courbes & télémétrie temps réel** | **uPlot** *(ultra-léger ~50 Ko)* ou **Recharts** *(uniquement pour dashboards simples)* | Courbes cinématiques (position, vitesse, accélération, couple, trajectoires) fluides à haute fréquence sans ralentir le DOM. |

---

## 6. IA, VISION 2D/3D (GEMINI & ARENA) & DÉPLOIEMENT VERCEL

| Rôle | Framework / Outil retenu | Rôle exact |
|---|---|---|
| **Couche IA unifiée (serveur uniquement)** | **Vercel AI SDK** (`ai`) + adaptateurs **Gemini** / **OpenAI-compatible (Arena)** | Proxy serveur `/api/ai/analyze-mechanism` + `/api/ai/health` ; zéro clé API en URL navigateur ; envoi image 2D/3D (`inlineData` / `image_url`), extraction **JSON topologique strict** validé par **Zod**, boucle d'auto-correction solveur (`<= 3` essais), et affichage transparent des erreurs HTTP/modèle (jamais de `try/catch` silencieux). |
| **Build & Bundling Vite** | **Vite 6** (`@vitejs/plugin-react`, `vite-plugin-wasm`, `rollup-plugin-visualizer`) | `manualChunks` par domaine (`vendor-react`, `three-engine`, `cad-kernel`, `monaco`, `rapier`, `xyflow`), préchargement à l'intention, cache Rollup propre, analyse de poids automatisée. |
| **Qualité & Sécurité** | **Playwright**, **Vitest**, **ESLint / Biome**, `dependency-cruiser` | Tests unitaires (12 mécanismes de référence), E2E toutes routes, audit responsive (`1920 → 390 px`), CSP strict compatible WASM/Monaco/Workers, `/api/version` + `build <SHA>` dans le pied de page. |

---

## 7. CHECKLIST D'EXÉCUTION (TOUT EN UN SEUL CHANTIER)

1. **Audite `package.json` et `vite.config.ts`** : liste les doublons existants, les `@types/*` mal placés et les imports statiques lourds (`three`, Monaco, WASM).
2. **Nettoie et installe** uniquement la pile retenue ci-dessus (versions compatibles React 19 + Vite + Vercel Linux).
3. **Configure `vite.config.ts` & `vercel.json`** : support `?worker`, WASM (`optimizeDeps.exclude`), `manualChunks`, déploiement propre depuis la racine du dépôt, en-têtes de sécurité CSP/HSTS, endpoint `/api/version`.
4. **Branche chaque framework sur sa fonctionnalité réelle** :
   - Design/UI (`Tailwind v4 @theme`, `Radix`, `Motion`, `Lucide`, `Resizable Panels`, bouton lampe Doom + statut développeur poli, thème Cathédrale + `Fond animé ON/OFF`) ;
   - Navigation rapide (`TanStack Router` lazy + `lab-registry`) ;
   - **Copilot & Message** guidés (`data-guide-id`) ;
   - **SI-Spark** Vision 2D/3D & Texte (**Gemini / Arena** → JSON Zod → solveur → SVG ISO 3952 déterministe + mode local sans clé) ;
   - **Terminal `Clay / Demios / Anti-Gravity` ↔ schémas** ;
   - **SI-CAD 3D** & **IDE Pro 3D** (Monaco local + Worker sandboxé + CSG/Three.js + exports GLB/STL/OBJ) ;
   - **SimLab & Cinématique** (Rapier3D Worker + solveur torseurs + courbes `uPlot`).
5. **Prouve le résultat** :
   - `tsc --noEmit` vert ;
   - `npm run build` vert + rapport bundle (`rollup-plugin-visualizer`) avec tailles gzip avant/après ;
   - Tests unitaires & E2E Playwright verts ;
   - Tableau final honnête : *modifié & prouvé* vs *bloqué / action manuelle requise* (clés API serveur, réglage `Root Directory` Vercel).
