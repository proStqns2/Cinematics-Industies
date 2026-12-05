# MECHA-CORE // SysML Studio

Atelier web **100 % côté client** d’analyse mécanique, de schématisation cinématique normalisée **ISO 3952** et d’ingénierie système **OMG SysML v1.6**, orchestré par **l’API Gemini** en mode Directeur Technique multi-agents.

## Fonctionnalités clés

- **Studio d’Ingestion Multimodale (client-side)**
  - **Images / Plans CAO** : zoom, grille millimétrée dynamique et annotations ROI (brûlées avant envoi à Gemini).
  - **Dossiers PDF (`pdf.js`)** : extraction automatique du texte technique + rendu Canvas haute résolution + sélecteur visuel de pages.
  - **Vidéos en mouvement** : lecteur image-par-image, contrôle de vitesse (`0.25x` → `2x`), capture manuelle d’instants clés et extraction automatique de keyframes pondérée par mouvement.
- **Orchestration Gemini 4 Agents (Structured JSON Outputs)**
  1. *Agent 1 — Vision & Extraction Multimodale*
  2. *Agent 2 — Cinématicien & Topologue ISO 3952* ($S_i$, liaisons, $h = m - I_c + 6\gamma$)
  3. *Agent 3 — Architecte Système SysML* (`req`, `bdd`, `ibd` 100 % tracés)
  4. *Agent 4 — Auditeur Critique & Copilote Interactif* (corrections en langage naturel + moteur local de repli hors-ligne)
  - Compatibilité **Google AI Studio** (`generativelanguage.googleapis.com`) et **Vertex AI Express** (`aiplatform.googleapis.com`, y compris clés `AQ.…`) avec bascule automatique.
  - Stockage local chiffré **AES-GCM 256** (Web Crypto API) avec purge en 1 clic — **aucune clé API n’est jamais stockée dans Git**.
- **6 Ateliers Synchronisés** (surbrillance croisée des classes d’équivalence $S_i$)
  1. **Schéma Cinématique 2D/3D Animé** (`Face (x,y)`, `Dessus (x,z)`, `Droite (y,z)`, `Iso 3D` rotatable librement, symboles ISO 3952 vectoriels, trajectoires, vecteurs vitesses & efforts, cartouche).
  2. **Graphe des Liaisons & Torseurs** (nœuds déplaçables, torseurs cinématique & statique en KaTeX, tableau 6 DDL, édition directe des liaisons avec recalcul temps réel de $h$).
  3. **SysML `req`** (diagramme `«requirement»` + matrice de traçabilité interactive + édition en direct).
  4. **SysML `bdd`** (compartiments `values`/`operations`/`parts`, relations composition/agrégation/généralisation, curseurs paramétriques avec impact immédiat sur `req` et la cinématique).
  5. **SysML `ibd`** (ports `FlowPort`/`ProxyPort`, connecteurs MEI Énergie/Matière/Information, animation de particules lumineuses le long des flux).
  6. **Dossier & Exports Multi-Formats** (SVG HD, PNG 4K `3840 px`, Mermaid.js, PlantUML, rapport technique Markdown, impression PDF mise en page, sauvegarde/chargement `.mecha.json`).
- **Banc d’Essai Démo intégré (sans clé API)** : Bielle-Manivelle, Pince Préhensile Robotisée à Vis-Écrou, Réducteur Épicycloïdal Type I.

## Architecture modulaire

```text
src/
├── types/mecha.ts                 # Modèles TypeScript stricts
├── utils/
│   ├── cryptoStorage.ts           # Coffre local AES-GCM (Web Crypto) & snapshots
│   ├── mechanicalCalc.ts          # Catalogue ISO 3952, torseurs LaTeX, h = m - Ic + 6γ, score santé
│   └── mathLatex.tsx              # Rendu KaTeX
├── data/demoSystems.ts            # 3 systèmes complets CPGE pré-chargés
├── engine/
│   ├── mediaPipeline.ts           # Ingestion Image / PDF.js / Vidéo keyframes
│   ├── geminiOrchestrator.ts      # Pipeline 4 agents + Copilote + fallback local
│   ├── kinematicEngine.ts         # Solveur cinématique 2D/3D (analytique + générique BFS)
│   ├── iso3952Symbols.tsx         # 12 symboles vectoriels normalisés ISO 3952
│   └── exportEngine.ts            # SVG HD, PNG 4K, Mermaid, PlantUML, Markdown, Print PDF, JSON
└── components/
    ├── HeaderHUD.tsx, SidebarRail.tsx, TelemetryConsole.tsx, GeminiCommandModal.tsx, CopilotDrawer.tsx
    └── workshops/                 # 7 vues interactives (00 Ingestion → 06 Dossier)
```

## Installation & Lancement

```bash
npm install
npm run dev
```

Pour un build de production :

```bash
npm run build
npm run preview
```

> **Sécurité :** Renseignez votre clé API Gemini directement dans l’interface (*Panneau de Commandement API Gemini*, chiffrée localement dans le navigateur) ou dans un fichier local ignoré par Git `.env.local` (`VITE_GEMINI_API_KEY=...`).
