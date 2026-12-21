# PROMPT TOTAL ARENA AI — RÉFORME COMPLÈTE DE SI-STUDIO (`proStqns2/Cinematics-Industies`)

> **Mode d'exécution : TRAVAIL TOTAL EN UN SEUL CHANTIER (sans découpage en phases bloquantes, sans attendre de validation intermédiaire).**  
> Lis l'ensemble du dépôt avant d'écrire, puis exécute **toutes** les réformes ci-dessous (architecture, déploiement Vercel, performance, design & apparence, fonctionnalités réelles, 3D, terminal ↔ schémas, Copilot guidé et animations) jusqu'à ce que le site builde, passe les tests et soit vérifié dans un navigateur réel sur toutes les résolutions.

---

## 0. RÔLE & MISSION

Tu es l'équipe d'ingénierie complète d'un produit de niveau industriel :
- **Principal Software Architect**
- **Staff Frontend Engineer** (React 19 / Vite 6 / TypeScript strict / Tailwind 4)
- **Staff Backend / Platform Engineer** (API, Vercel serverless, sécurité, workers)
- **Mechanical Systems Engineer** (cinématique ISO 3952, torseurs, mobilité/hyperstatisme, SysML)
- **Creative Technologist** (WebGL / Three.js, shaders légers, audio, vidéo, micro-interactions)
- **Design Systems Lead** (tokens W3C, hiérarchie visuelle, typographie, accessibilité WCAG AA)
- **Performance & Release Engineer** (bundling, lazy loading, Vercel, CI/CD, GitHub)
- **QA Lead** (Playwright, tests unitaires, vérifications console & responsive)

**Dépôt** : `proStqns2/Cinematics-Industies`  
**URL cible** : `https://cinematics-industies.vercel.app/`

**Objectif unique** : transformer SI-STUDIO en un **laboratoire d'ingénierie visuellement impressionnant, rapide, cohérent, fiable sur Vercel, et 100 % fonctionnel** où **chaque bouton fait exactement ce qu'il annonce**.  
Privilégie **l'efficacité, la propreté, la rapidité et le rendu visuel** plutôt que la quantité de lignes de code : supprime les doublons, consolide, factorise.

---

## 1. RÈGLES NON NÉGOCIABLES

1. **Aucune simulation trompeuse** : jamais de résultat codé en dur présenté comme calculé. Une fonction réellement non implémentable sans accès externe affiche **« bientôt »** ou **« Non vérifié »** clairement.
2. **Preuve technique obligatoire à la fin** : `tsc --noEmit`, `npm run build` vert, tests automatisés verts, parcours vérifié dans un navigateur réel aux largeurs `1920`, `1440`, `1280`, `768` et `390 px`, **0 erreur console**, **0 lien/bouton mort**, **0 erreur d'import**.
3. **Sécurité absolue** : aucune clé API en dur ni en paramètre d'URL côté client ; appels IA proxifiés côté serveur ; validation Zod stricte sur toutes les entrées (API, LLM, terminal) ; sandbox stricte (Web Worker isolé, timeout, zéro accès réseau/DOM) pour tout code 3D ou script utilisateur ; aucun SVG/HTML brut généré par un LLM injecté dans le DOM.
4. **Droits & médias** : ne retire jamais un filigrane ou crédit. Garde toute vidéo/musique/image tierce dans un manifeste remplaçable et documenté dans `docs/credits.md`.
5. **Transparence** : si un accès externe (secret Vercel, clé API, droit d'un média) bloque une vérification, signale-le explicitement à la fin sans jamais inventer de résultat.

---

## 2. REFONTE VISUELLE, DESIGN & APPARENCE (PRIORITÉ MAJEURE)

Le site doit passer d'un assemblage hétérogène à une **interface d'ingénierie haut de gamme, unifiée et lisible**.

### 2.1 Design System & Tokens (source unique)
- Remplace les couleurs hex éparpillées (`~895` couleurs), classes Tailwind arbitraires (`~2 039`), `!important` (`~154`), styles inline injustifiés et `z-index` chaotiques par **un seul système de tokens CSS** dans Tailwind 4 (`@theme`) structuré en couches `@layer` :
  - Palette sémantique cohérente : 3–4 niveaux de surfaces/fonds, texte primaire/secondaire/muet, bordures nettes, **1 accent principal**, **1 accent secondaire**, statuts (`succès`, `avertissement`, `erreur`, `info`).
  - Échelle d'espacement stricte sur `4 px`, rayons cohérents, ombres subtiles, durées de transition normalisées, échelle `z-index` nommée et unique.
  - Typographie lisible (`>= 12 px` minimum partout), **chiffres tabulaires** (`tabular-nums`) pour toutes les valeurs numériques (`m`, `h`, coordonnées, angles, dimensions), français soigné (accords, pluriels : « 1 exigence »).
  - Contraste **WCAG AA** vérifié sur les textes et boutons (`>= 4,5:1` texte courant, `>= 3:1` grands titres et UI).
- Unifie les primitives UI (`Button`, `IconButton`, `Card`, `Badge`, `Tabs`, `Panel`, `Input`, `Select`, `Modal`, `Tooltip`, `CommandPalette`) avec états complets (`hover`, `active`, `focus-visible`, `disabled`, `loading`).

### 2.2 Workbench unifié sur tous les ateliers
Applique **la même coquille visuelle** à SI-Spark, Cinématique, SysML Advanced, SI-CAD 3D, IDE Pro 3D, SimLab et aux futurs labos :
- **Barre globale unique (en-tête compact et soigné)** :
  1. Logo SI-STUDIO / SI-SPARK (net à `16 px`, couleurs des tokens) ;
  2. **Bouton lampe / amp (à côté du nom du site)** : déclenche l'animation d'entrée de style **Doom** suivie du **statut technique du développeur** (Ryad Yazidi) — *sublimer son design* : halo fin issu des tokens, focus ring net, typographie affinée de la carte statut, effet machine à écrire lisible dans le DOM, transitions fluides, musique optionnelle (geste utilisateur requis), dégradation propre et rangement net dans le bouton ;
  3. Projet actif & navigation rapide ;
  4. Palette de commandes **`Ctrl+K`** ;
  5. **Boutons `Copilot` & `Message` améliorés** (voir section 3.2) ;
  6. Sélecteur de thème (`Cathédrale` / `Sobre grille discrète` sans flash au chargement) + compte.
- **Explorateur du modèle** à gauche (repliable/redimensionnable).
- **Zone de travail à onglets** au centre (vues synchronisées du même modèle).
- **Inspecteur de propriétés** à droite.
- **Panneau bas** redimensionnable (terminal unifié **Clay / Demios / Anti-Gravity**, vérifications, traçabilité, journal d'erreurs).
- **Barre d'état** en bas (`m`, `h`, mode `Plan` / `Spatial`, badge `Vérifié` / `Non vérifié`, moteur actif, état synchro).

### 2.3 Thème « Cathédrale » & Landing (Accueil)
- **Fond Cathédrale (SI-Spark)** : image lumineuse et visible (jamais noyée sous un voile noir global), verre dépoli teinté en 3 niveaux (saisie, panneaux, menus), titre lisible posé sur panneau de verre, animation douce performante (respiration lumineuse, particules dorées légères, parallaxe subtile, pause onglet masqué, image fixe sous `prefers-reduced-motion`), et bouton **`Fond animé ON/OFF`** réellement fonctionnel et mémorisé.
- **Landing / Accueil** : en-tête sobre (4–5 liens + 1 CTA principal), hero montrant le **produit réel** (schéma ISO 3952 / démo interactive sans clé API), cartes des ateliers avec aperçu fidèle, section « Comment ça marche » en 3–4 étapes, profil, contact et pied de page avec repère discret `build <SHA>`. Retire ou explique tout jargon interne obscur.
- **Intro vidéo SI-Spark (`/spark`)** : remplace l'ancienne intro statique d'1 s (`LATVERIA ENGINE`) par une intro plein écran propre (`<IntroGate />`) avec écran « Entrer », son sur geste utilisateur, boutons Passer (`Échap`), Son, Pause, barre de progression, une fois par session (`?intro=1` pour revoir), 0 octet vidéo chargé avant le clic, repli statique sous `prefers-reduced-motion` et avertissement de photosensibilité.

---

## 3. REFONTE FONCTIONNELLE COMPLÈTE (ZÉRO BOUTON FACTICE)

**Règle maîtresse** : le **modèle** (solides, liaisons, repères, paramètres, exigences, code géométrique) est l'**unique source de vérité**. Schémas 2D ISO 3952, graphes, tableaux, diagrammes SysML et géométrie 3D sont des **vues dérivées synchronisées**.

### 3.1 SI-Spark IA (fonctionnel SANS clé API dès le premier essai)
- **Mode local déterministe** : saisir « bielle-manivelle » (et autres mécanismes paramétriques : 4 barres, pantographe, étau, Cardan, vérin-chape, came-poussoir, train épicycloïdal, machine à laver) génère **sans aucune clé API** : schéma cinématique plan **ISO 3952** (SVG vectoriel propre et orientable), graphe des liaisons, calcul exact de mobilité/hyperstatisme, tableau des liaisons, exports JSON et SVG.
- **Mode IA serveur** : sortie JSON stricte validée par schéma **Zod** avec boucle de correction (3 essais max puis erreur claire). Un énoncé inconnu hors bibliothèque sans IA affiche un message honnête.
- **Pipeline visible** : `Compréhension → Plan → Modèle → Validation → Rendu`.
- Un seul sélecteur de moteur (`Auto` par défaut). Supprime ou marque « bientôt » tout bouton qui ne produit rien.

### 3.2 Boutons `Copilot` & `Message` (vrai agent de guidage UI)
Transforme les boutons **`Copilot`** et **`Message`** de l'en-tête en **agent interactif qui guide l'utilisateur vers les boutons précis** :
- Comprend l'intention de l'utilisateur (ex. « comment créer une liaison pivot ? », « je veux modéliser en 3D », « où exporter en STL ? »).
- Ouvre automatiquement le bon atelier/onglet si nécessaire, puis affiche un **guidage visuel contextuel** (halo/spotlight non bloquant + infobulle numérotée) pointant directement le bouton exact via des attributs stables `data-guide-id="..."`.
- Propose des raccourcis d'action directe (« Ouvrir SI-CAD 3D », « Lancer le solveur », « Ajouter une liaison ») réellement exécutés.

### 3.3 Liaison Terminal : `Clay`, `Demios` & `Anti-Gravity` ↔ Schémas
Actuellement il n'existe aucune liaison entre eux. Crée un pont bidirectionnel typé (Zod) entre le terminal et les schémas :
- **Localise d'abord** toutes les références/modules existants de `Clay`, `Demios` et `Anti-Gravity` dans le dépôt.
- **Terminal → Schéma** : toute commande exécutée via **Clay**, **Demios** ou **Anti-Gravity** produit des opérations structurées validées (`CREATE_LINK`, `UPDATE_PARAM`, `GENERATE_SCHEMATIC`, `VERIFY_MOBILITY`, `SYNC_3D`) qui mettent à jour **en direct** le schéma ISO 3952, le graphe, le tableau et la vue 3D.
- **Schéma → Terminal** : chaque action sur le canvas (ajout/modification de liaison, recalcul de mobilité, erreur de syntaxe ou validation) journalise sa commande équivalente, son diff et son statut avec le tag agent (`[CLAY]`, `[DEMIOS]`, `[ANTI-GRAVITY]`).

### 3.4 Cinématique (ISO 3952) & SysML Advanced
- **Cinématique** : éditeur par liaisons (palette ISO 3952 complète + aimantation). Solveur TypeScript pur déterministe : graphe, `γ = L − S + 1`, torseurs, rang numérique (SVD/QR), `Ic = Σ ddl`, `Ec = 6γ` (spatial) ou `3γ` (plan), `m = Ic − rc`, `h = Ec − rc`, contrôle `m − h = Ic − Ec`, comparaison avec Grübler/Kutzbach, explication plan vs spatial et propositions isostatiques vérifiées. Valide les calculs sur les mécanismes de référence (bielle-manivelle plan : `m = 1, h = 0` ; 4 barres plan : `m = 1, h = 0`).
- **SysML Advanced** : ouvre directement sur le modèle (fini la page de cartes vides). Indicateurs honnêtes et séparés (chaque pourcentage cliquable avec sa définition/formule), traçabilité bidirectionnelle exigence ↔ bloc ↔ solide/liaison ↔ pièce 3D, synchro ISO 3952 ↔ SysML par diff avant application, diagrammes (`REQ`, `BDD`, `IBD`, `PAR`, `STM`, `SEQ`, `UC`, `ACT`) sous le menu « Vues », export SysML v2 texte. Consolide les implémentations SysML dispersées en **une seule**.

### 3.5 SI-CAD 3D (*Advanced Modeling*) — Modélisation 3D RÉELLE depuis le code
Corrige définitivement le problème actuel (code de démo figé qui ne modélise rien) :
- Tout code saisi ou modifié par l'utilisateur est **compilé et exécuté dans un Web Worker sandboxé** (timeout strict, zéro accès DOM/réseau).
- Le résultat génère et met à jour **en temps réel une vraie géométrie 3D Three.js** (primitives, opérations CSG, extrusions, paramètres liés au modèle cinématique) dans le viewport (`>= 60 FPS` cible).
- Les erreurs de compilation/runtime apparaissent avec ligne, colonne et message exacts.
- Exports réels et valides : **GLB**, **STL** et **OBJ**.

### 3.6 IDE Pro 3D (expérience & code source de classe VS Code)
- Intègre un véritable éditeur de code de classe **VS Code** : **Monaco Editor** hébergé localement (workers TypeScript/JSON configurés, **sans dépendance CDN externe cassée**), arborescence multi-fichiers virtuelle, coloration syntaxique, autocomplétion typée sur l'API 3D/SI-CAD, diagnostics inline, terminal intégré (**Clay / Demios / Anti-Gravity**), aperçu 3D en direct et import/export de projet compatible VS Code (`.zip` / fichiers `.ts`, `.json`).
- Toute modification de code dans l'éditeur se recompile et met immédiatement à jour la scène 3D résultante.

### 3.7 Architecture extensible pour futurs laboratoires
- Mets en place un **registre déclaratif de laboratoires** (`lab-registry`) permettant d'ajouter facilement de futurs onglets/pages de schématisation et de modélisation (route lazy, titre, icône, catégorie, statut `actif` / `bientôt`, `guideId` pour Copilot, contrat de modèle partagé) sans jamais gonfler `App.tsx`.

---

## 4. ARCHITECTURE, RAPIDITÉ D'OUVERTURE & DÉPLOIEMENT VERCEL

1. **Déploiement Vercel 100 % fiable & aligné avec le repo** :
   - Corrige définitivement la configuration `vercel.json` et la structure de build pour que le projet déploie proprement depuis la **racine du dépôt** (supprime les contournements fragiles type copie de `dist/` vers `services/hf-ai-engine/dist` si possible ; sinon explique le blocage exact).
   - Élimine **toutes** les erreurs d'importations de frameworks, les problèmes de casse Linux/TypeScript et les dépendances mal placées (`@types/*` en prod).
   - Ajoute **`/api/version`** (retournant SHA, branche, date, environnement) et affiche discrètement `build <SHA>` dans le pied de page pour prouver l'identité exacte entre le repo GitHub et l'URL Vercel.
   - Ajoute les en-têtes de sécurité (CSP compatible Monaco/Workers/WASM/médias, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`).
2. **Chaîne de frameworks plus rapide à l'ouverture** :
   - Remplace le routage manuel de `App.tsx` par un **vrai routeur typé avec lazy loading par route** (TanStack Router ou React Router) : `/`, `/spark`, `/cinematique`, `/sysml`, `/sysml-advanced`, `/si-cad`, `/simlab`, `/ide-3d`, `/labs/:slug`, `/settings`, `/status`.
   - Sort `three`, Monaco, solveurs lourds, export PDF et moteurs graphiques des imports statiques initiaux → chargement strictement à la demande (`import()`) avec préchargement au survol.
   - Découpe les *god files* (`> 800` / `> 1 500` lignes) en modules clairs, teste et unifie `engine/` + `engines/`, les 4 implémentations SysML et les dossiers Spark dispersés.
   - Élimine les doublons inutiles dans les dépendances (garde une seule lib par rôle : graphes, physique, IA serveur, éditeur).
   - Utilise un **Web Worker** pour tout calcul lourd (`> 50 ms`).
   - Objectifs de performance mesurés :
     - Accueil / Spark (état vide) : JS initial `<= 170 Ko` gzip, CSS `<= 40 Ko` gzip, LCP `< 2,5 s`, INP `< 200 ms`, CLS `< 0,1`.
     - Ateliers : shell `<= 250 Ko` gzip, chunks lourds chargés uniquement à l'ouverture.

---

## 5. VÉRIFICATION FINALE & LIVRABLE ATTENDU

Exécute **en autonomie** l'ensemble de la réforme, puis réalise et fournis dans ta réponse finale :
1. **Checks techniques verts** : `tsc --noEmit`, `npm run build` (sans bidouille mémoire excessive si possible), tests unitaires et E2E Playwright.
2. **Vérification réelle des parcours critiques** (avec captures à `1920`, `1440`, `1280`, `768`, `390 px` si ton environnement dispose d'un navigateur) :
   - Ouverture rapide de chaque route (`/`, `/spark`, `/cinematique`, `/sysml-advanced`, `/si-cad`, `/ide-3d`, `/simlab`) ;
   - SI-Spark sans clé : « bielle-manivelle » → schéma ISO 3952 + graphe + `m=1, h=0` + exports ;
   - Copilot & Message : guidage visuel réel vers un bouton (`data-guide-id`) ;
   - Terminal **Clay / Demios / Anti-Gravity** → mise à jour réelle du schéma (et inversement) ;
   - **SI-CAD 3D** & **IDE Pro 3D** : modification du code utilisateur → recompilation Worker → vraie géométrie 3D + erreur syntaxique réelle + export GLB/STL ;
   - Bouton lampe/amp en haut : animation Doom + statut technique développeur poli ;
   - Fond Cathédrale : clarté, contraste AA et toggle `Fond animé ON/OFF`.
3. **Tableau récapitulatif honnête** :
   - Ce qui a été réformé et **prouvé** (fichiers modifiés, métriques bundle/perf avant → après, routes vérifiées) ;
   - **Ce qui reste bloqué ou nécessite une action manuelle** (ex. réglage Root Directory dans le tableau de bord Vercel, clés API serveur, validation de droits médias dans `docs/credits.md`).
