# SI-CAD V15 — Refonte radicale du studio CAO paramétrique

> **Développement de RYAD YAZIDI** · Branche `arena/cfd94e20-cinematics-industies`

## 1. Ce qui change

| V14 (monolithe) | V15 (modules ciblés) |
| --- | --- |
| `SiCadStudio.tsx` = **2 719 lignes**, 30+ `useState`, 3 sous-rubans qui se chevauchaient | `SiCadStudio.tsx` = **~590 lignes** d'orchestration, **1 store** unique, **1 ruban** contextuel |
| Logique CSG / perçage / esquisse / copilote / export mélangée au rendu | `actions/siCadCommands.ts`, `hooks/useSiCadExport.ts`, `blender/blenderBridge.ts` |
| Historique undo/redo partiel (2 piles locales) | Historique **étiqueté par fonction** (SolidWorks/Fusion) : « Perçage ISO M8 · Bride », 60 niveaux |
| Sauvegarde `localStorage` non versionnée | Snapshot **versionné** (`version: 2`), écriture débattue à 750 ms |
| Pas d'interopérabilité Blender honnête | Sonde `.blend` réelle + générateur **bpy** fidèle à l'architecture Blender |

### Nouvelle répartition des fichiers

```
src/premium/si-cad/
├─ SiCadStudio.tsx            orchestrateur (store + hooks + 4 panneaux)
├─ model/siCadSchema.ts       13 primitives · 8 matériaux · 10 perçages ISO · 8 contraintes · Zod
├─ state/siCadStore.ts        source de vérité unique (zustand), historique étiqueté
├─ actions/siCadCommands.ts   CSG booléen, perçage ISO, esquisse, miroir, copilote IA, sync ISO/SysML
├─ hooks/
│   ├─ useSiCadStudio.ts      métriques Worker, persistance, raccourcis, Live, sélecteurs dérivés
│   └─ useSiCadExport.ts      STEP/CadQuery/build123d/OpenSCAD/bpy/BOM/GLB/STL/OBJ
├─ geometry/                  builders three.js + évaluateur BVH-CSG
├─ viewport/                  3D PBR + cube de navigation + physique Rapier
├─ sketch/                    esquisseur 2D paramétrique
├─ graph/                     graphe de contraintes Cytoscape ↔ ISO 3952 ↔ SysML
├─ blender/blenderBridge.ts   sonde .blend (BHead) + générateur de script bpy
├─ api/cadMetricsClient.ts    pont Comlink vers le Web Worker
└─ panels/                    Ribbon · Outliner · Inspector · Workspace · Modals · Ui
```

Les anciens chemins plats sont supprimés : **une seule** implémentation de la géométrie,
partagée par SI-CAD et IDE Pro 3D (imports mis à jour vers `geometry/` et `model/`).

## 2. Expérience utilisateur

* **Ruban unique** (2 rangées) : identité de l'assemblage · ajout de pièce · contrainte ·
  import · export (10 formats) · mode d'atelier · booléens CSG · perçage ISO · symétrie ·
  undo/redo · rendu (PBR/Fil/X-Ray/Zebra/Dépouille/GLSL) · coupe X/Y/Z · éclaté · copilote.
* **Dock gauche** : arbre de conception filtrable, contraintes, variables paramétriques
  pilotant les cotes en direct, historique des fonctions, télémétrie **honnête**
  (Worker natif/sync, noyau Wasm, tris GPU, heure de sauvegarde).
* **Dock central** : sélecteur vertical façon Blender, viewport 3D, esquisse, graphe,
  code paramétrique ; timeline de fonctions avec **rollback** ; bandeau KPI (masse,
  volume, Grübler 3D, interférences).
* **Dock droit** : 4 onglets nets — Propriétés, Masse/Audit, IA, Blender.
* **Accessibilité** : `aria-pressed`/`aria-label`/`title` sur tous les contrôles,
  contrastes renforcés, `prefers-reduced-motion` respecté par les animations existantes.
* **Raccourcis** : `Ctrl/⌘+Z`, `Ctrl/⌘+Y`, `Ctrl/⌘+S` (export `.sicad.json`), `?` (aide).

## 3. Interopérabilité Blender

Deux chemins complémentaires, sans jamais prétendre à une magie inexistante :

1. **Aller-retour géométrie** — SI-CAD ⇄ **glTF 2.0 (`.glb`)**, format que Blender importe et
   exporte nativement (géométrie, matériaux PBR, transformations).
2. **Script `bpy` généré** (`Exporter → Blender bpy`) — reconstruit l'assemblage dans Blender
   selon **son** architecture :
   * géométrie créée via `bmesh.ops` (`create_cone`, `create_cube`, `contextual_create`) ;
   * soustractions (alésages) conservées en **modificateurs booléens `EXACT`** — non destructif,
     exactement l'approche Blender ;
   * matériaux `Principled BSDF` (métal/rugosité issus de nos fiches matériaux) ;
   * une collection par sous-ensemble + propriétés personnalisées (`si_cad_kind`,
     `si_cad_material`, `si_cad_mass_kg`) ;
   * contraintes ISO 3952 mappées sur `parent` + verrous d'axes (`lock_location`,
     `lock_rotation`) ;
   * exécutable par `blender --background --python si_cad_assembly.py`.
3. **Sonde `.blend`** — lecture réelle de l'en-tête (`BLENDER`, taille des pointeurs,
   endianness, version) et du répertoire `BHead`, avec rapport des blocs et des objets `OB`.
   Ce que SI-CAD ne fait pas est écrit noir sur blanc : la géométrie `.blend` n'est pas
   réimportée directement, on passe par glTF.

## 4. Clé API (SI-Spark · SI-Copilot · SI-CAD)

**Aucune clé n'est écrite dans le dépôt.** Vérifié par le test `5b`.

### Option recommandée — côté serveur (Vercel)

```bash
# Variables d'environnement serveur (jamais VITE_*)
ARENA_API_KEY=<votre clé>      # passerelle Arena, fournisseur n°2 du catalogue
ARENA_BASE_URL=https://api.arena.ai/v1
GEMINI_API_KEY=<optionnel>
```

Le catalogue expose désormais **15 fournisseurs** (`FreeLLMAPI` 14 + `Arena AI Gateway`),
avec failover automatique, rate-limiting dédié (`SI_SPARK_AI_RPM`) et masquage des secrets
dans les erreurs (`[REDACTED_KEY]`).

### Option BYOK — côté navigateur

L'onglet **API Router** accepte une clé transitoire, stockée chiffrée **AES-GCM** dans le
navigateur et transmise en en-tête `x-arena-key` uniquement pour la requête concernée
(jamais journalisée, jamais persistée côté serveur). SI-CAD et le copilote SysML utilisent
le même mécanisme (`buildTransientProviderHeaders`).

> ⚠️ La clé partagée dans une conversation doit être considérée comme compromise :
> révoquez-la et régénérez-en une nouvelle avant toute mise en production.

## 5. Vérifications

```bash
npm run typecheck     # TypeScript strict, 0 erreur
npm run test:v15      # 16 tests : architecture, store, Blender, routes, secrets, hygiène
npm run test:v10      # non-régression SI-CAD / IDE Pro 3D (chemins migrés)
npm run test:v8       # catalogue fournisseurs (15) + copilote
npm run dev           # http://localhost:5173 → SI-Spark → SI-CAD
```

`tests/v15-sicad-reform.test.mjs` couvre notamment :

* décomposition modulaire + résolution de **tous** les imports relatifs ;
* historique étiqueté et symétrie undo/redo ;
* solveur d'accostage des contraintes (entraxe d'engrenage) ;
* génération `bpy` (`bmesh`, `BOOLEAN EXACT`, matériaux, verrous) ;
* sonde `.blend` sur un fichier synthétique valide + rejet d'un faux fichier ;
* contrats serveur `analyze` / `export-step` / `copilot` ;
* enregistrement du fournisseur Arena, absence de `sk-arena-*` dans le dépôt ;
* zéro `eval`, zéro `new Function`, zéro `TODO/FIXME` dans les modules CAO.

## 6. Limites assumées

* Le noyau CAO reste **maillé** (CSG BVH) : ce n'est pas un modeleur B-Rep
  OpenCascade embarqué. Les exports STEP/CadQuery/build123d sont paramétriques et
  rejouables, mais les booléens sont bakés en triangles dans le navigateur.
* La physique Rapier est optionnelle et bascule sur un solveur analytique local.
* Les analyses de masse/inertie sont des estimations géométriques (pas de FEA certifiée).
