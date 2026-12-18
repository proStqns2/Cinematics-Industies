# SI-STUDIO · proposition de réforme technique

**Date de l’audit documentaire :** 5 décembre 2026 · **Branche :** `arena/49fa6515-cinematics-industies`  
**Mode :** proposition seulement — aucun code applicatif, thème, navigation, atelier, schéma métier ou livraison n’a été modifié. Aucune valeur mesurée n’est supposée.  
**Décision humaine requise :** sélectionner/valider les IDs visuels et les jalons techniques avant toute intégration. Chaque lot doit devenir isolable et désactivable par feature flag.

## 1. Architecture cible proposée

![Schéma d’architecture](architecture-cible.svg)

### Frontière des responsabilités

- **React/Vite en mode actuel** conserve l’identité SI-STUDIO, ses cinq ateliers, les sept vues SysML, ISO 3952 et les livrables. Les routes visuelles et les contrats métier ne changent pas dans cette proposition.
- **Thread UI** : interactions, rendu et saisie seulement. Calculs non triviaux via clients typed Worker; pas de sérialisation/copie complète du projet sur chaque frappe. Zustand est déjà le store central; commencer par selectors étroits et actions différées, sans remplacer l’état global.
- **Web Workers locaux** : voie interactive sans aller-retour réseau pour cinématique, audit SysML et géométrie. Worker dédié/module chargé à la demande. WASM chargé paresseusement *dans* le Worker si le benchmark TypeScript/JS actuel ne respecte pas l’objectif. Réutiliser les workers et le pool existants avant d’ajouter une couche de concurrence.
- **Queue A — Interactive** : petit calcul local (ou worker dédié), priorité la plus haute, deadline 2 s, dernier résultat périmé annulé/coalescé; aucune attente BullMQ nécessaire pour un geste synchrone. Si la tâche dépasse le budget, proposer un calcul asynchrone et exposer son état.
- **Queue B — Batch** : orchestrateur durable + workers bornés; fenêtres de 500–1 000 éléments, reprise au dernier checkpoint confirmé. BullMQ/Redis est la première option si l’exploitation Redis existante est adoptée; QStash est l’alternative managée, pas un second système en parallèle.
- **Queue C — IA** : routeur multi-fournisseur, capacité par fournisseur, token bucket, coupe-circuit, reprise uniquement sur erreurs transitoires et seulement quand la sémantique du modèle le permet. Stream de réponse par SSE au navigateur. Le worker Go est un service optionnel pour orchestration à haut débit, pas un proxy obligatoire pour chaque requête.
- **Queue D — Background** : opérations de basse priorité (pré-calcul non urgent, compactage, nettoyage); quota CPU séparé pour empêcher la famine des autres files.
- **Edge/Gateway** : Cloudflare Worker/Hono peut porter validation/rate-limit/cache de données publiques et routage. Auth, autorisation projet et secrets restent vérifiés côté origine Supabase/serveur; aucun secret fournisseur dans le client ni dans le cache edge.
- **Données / évènements** : stockage de tâches et checkpoints durable; métriques OpenTelemetry/Prometheus; SSE pour flux unidirectionnel (tokens, progression), WebSocket existant pour collaboration bidirectionnelle Yjs.
- **Yjs** : déjà présent avec `workers/si-spark-collab`/Durable Objects et transport WebSocket; le plan est de mesurer puis consolider les chemins locaux/distant, pas d’ajouter PartyKit/Liveblocks par défaut.

### Files et paramètres de départ à mesurer

| File | Priorité | Deadline / reprise | Limites initiales proposées | Évènement client |
|---|---|---|---|---|
| A · Interactive | P0 | 2 s; annulation/coalescence; fallback non bloquant | worker concurrent par session; fenêtre courte | SSE uniquement si passage en calcul différé |
| B · Batch | P1 | reprise après chaque chunk commité; retries exponentiels bornés + DLQ | chunk 500–1 000; parallélisme adaptatif démarrant à 2 workers/job | SSE progression; checkpoint durable |
| C · IA | P1 | timeout par fournisseur configurable; circuit breaker; fallback fournisseur compatible | token bucket séparé/provider; initialiser aux limites fournisseur déclarées, jamais à un chiffre universel | SSE tokens/status, `provider.changed`, `job.failed` |
| D · Background | P2 | retries différés; interruption sans perte | budget CPU inférieur à A/B/C; concurrence faible | progression agrégée SSE si visible |

**Enveloppe idempotente commune :** `{ taskId, idempotencyKey, projectId, kind, inputHash, createdAt, schemaVersion, attempt }`. La clé stable est recalculée côté serveur, contrainte unique en stockage; une relance retourne le résultat/checkpoint de la tâche existante au lieu de dupliquer l’effet. Progression : `{ taskId, state, completed, total, chunkCursor, updatedAt }`. SSE reprend avec `Last-Event-ID`; WebSocket réservé au temps réel collaboratif. Résultats lourds restent en stockage et ne sont pas sérialisés dans chaque évènement.

## 2. Audit d’implantation (constaté dans le dépôt, sans changement)

- React 19, Vite 6, TypeScript, Zustand 5, `@xyflow/react` 13, Three.js, Monaco, Yjs sont déjà déclarés. **`@tanstack/react-virtual` n’est pas installé**.
- Des Web Workers natifs existent déjà (`src/workers/kinematics.worker.ts`, `sysml-audit.worker.ts`, `media.worker.ts`, `simulation.worker.ts`, `cadMetrics.worker.ts`, `src/apps/si-cad/geometry.worker.ts`) et `src/services/workerPool.ts` crée paresseusement certains workers via Comlink. Il faut auditer précisément les appels du store et les fallbacks avant de déplacer/re-écrire quoi que ce soit.
- Le solveur Rust/WASM est amorcé dans `services/wasm-solver/`; un noyau CAD Rust/WASM existe dans `wasm/si_cad_kernel/`. Compilation, contrats, chargement dans worker, couverture et benchmark production **ne sont pas présumés**.
- `@xyflow/react` contient le mécanisme `onlyRenderVisibleElements` et le composant de design n’active pas actuellement l’option. La virtualisation des listes denses reste distincte du rendu du graphe.
- Redis figure dans le compose `services/distributed-compute/docker-compose.compute.yml`, mais il n’y a pas de dépendance BullMQ/QStash déclarée dans le `package.json` racine ni de contrats de jobs durables repérés pendant cet audit. Ne pas conclure que Redis est déployé/monitoré en production.
- Le serveur Node expose des routes SSE de collaboration; SSE IA/tâches n’est pas attesté par cet audit. Yjs et un Worker Cloudflare/Durable Objects sont déjà présents pour une partie de la collaboration.
- Le store central `src/core/store/useSIStudioStore.ts` utilise Zustand + zundo et importe des calculs métier. La stratégie de sélecteurs/fractionnement doit être validée sur les abonnements réels; une réécriture globale est hors cible.
- React Flow, Three et Monaco sont dans les dépendances. Les points d’entrée qui les importent doivent être cartographiés à l’étape de mesure; les imports statiques par sous-écran peuvent gonfler le bundle initial.
- Aucun benchmark vérifiable dans le dépôt ne confirme **158 000 éléments**, **1 782 ms API**, un TTI actuel, ni une p95 de frappe. Ces nombres sont les objectifs/constats rapportés par la demande, pas des mesures reproductibles acquises dans ce lot. Le fournisseur catalogué n’est pas déduit du nombre «16» sans inventaire runtime.

## 3. Plan de migration par atelier

Les objectifs (<200 ms d’interaction, TTI <1,5 s, endpoints interactifs <300 ms) deviennent des portes d’acceptation, pas des résultats annoncés. Profilage d’abord sur les mêmes jeux de données, navigateur, appareil, région, cache et état authentifié. Mesurer p50/p95/p99; inclure les cold starts et erreurs séparément. Le TTI doit avoir une définition de laboratoire commune (navigation jusqu’à l’entrée clavier/canvas utilisable); Core Web Vitals FCP/LCP/INP/CLS sont suivis en plus, sans appeler INP « TTI ».

| Lot, derrière feature flag | Ateliers et cible | Mesure avant / après et sortie de lot |
|---|---|---|
| M0 · télémétrie | Shell partagé, API, cinq ateliers | Trace spans client/réseau/DB/calcul; PerformanceObserver; p50/p95/p99, INP, FCP/LCP, bundle initial, worker/mémoire. Baseline signée et reproductible; instrumenter sans changer la navigation. |
| M1 · lecture efficace | Toutes listes (exigences, blocs, liaisons, jobs) + graphes React Flow | Compte réellement monté versus visible, DOM nodes, mémoire, scroll FPS/INP à 1k/10k/158k éléments; virtualiser listes avec `@tanstack/react-virtual`; n’activer `onlyRenderVisibleElements` qu’après test d’arêtes/handles/accessibilité. |
| M2 · Worker interactif | Cinématique ISO 3952; solveur et vérifications dépendantes | INP/latence de geste; même projet d’entrée, résultats métier comparés bit/epsilon et exports testés. Réutiliser Worker existant; calcul par snapshots/version de projet, annuler les versions obsolètes. |
| M3 · SysML cohérence | SysML Studio + Copilot; REQ/BDD/IBD/STM/SEQ/UC/ACT et traçabilité | Durée audit, mémoire max, correspondance des diagnostics/trace IDs; confier audit pur au worker existant puis optimiser graphes. UI d’édition/exports préservés. |
| M4 · géométrie | System Design 2D/3D + Modélisation paramétrique 3D | Durée CSG, triangles, mémoire/GPU, tolérance géométrique, export GLB/STL/STEP. Worker existant, CSG réduit en file de petits jobs; WASM seulement si gain reproductible. Three hors-écran : suspendre rAF quand invisible, pixel ratio min(devicePixelRatio, 2), antialias false + FXAA comparé visuellement. OffscreenCanvas comme amélioration progressive, conserver rendu principal si compatibilité/extensions ou export échoue. |
| M5 · files batch | Import/ingestion, génération Spark, analyses de masse, tâches longues/export | Durée totale des 158 000 items (si jeu de données confirmé), débit chunks/s, heap max, checkpoints perdus, reprise et doublons après kill; commencer par 500 items, monter à 1 000 si mémoire/latence restent dans le budget. |
| M6 · IA/Gateway | SI-Spark Studio IA + Copilot | TTFB/TTFT, tokens/s, p95 latence totale, échecs par provider, coût, taux de bascule; SSE; hash prompt+modèle+version paramètres avec scope tenant/TTL. Aucun cache de réponse privé partagé. |
| M7 · découpage initial | Shell des cinq ateliers | taille gzip/brotli de l’entrypoint, TTI/chargement route, erreurs Suspense; `import()` React Flow/Three/Monaco au niveau route/panneau et `preload` au focus/navigation-intention; aucun téléchargement d’atelier non visité. |
| M8 · coopération | Salles Yjs existantes | latence de convergence p95, volume updates, reconnect/synchronisation après perte réseau; conserver les contrats et rôles, comparer WebSocket existant avant toute plateforme managée nouvelle. |

**Budget de régression par flag :** comparaison E2E des cinq ateliers + sérialisation/import-export, tests d’invariants ISO 3952, jeux de référence SysML, tests géométriques et collaboration; flag désactivable côté serveur/config, données compatibles vers l’arrière, rollout 5→25→50→100%, arrêt automatique si taux d’erreur ou p95 augmente. Une feature flag ne doit pas masquer une divergence de résultat.

## 4. Inventaire batch et checkpoint

| Famille de tâches (à confirmer par trace) | Unité / taille de chunk proposée | Entrée en mémoire et checkpoint | Déduplication / reprise |
|---|---:|---|---|
| Audit SysML d’un portefeuille de projets | 500 exigences/blocs/liens, puis mesurer jusqu’à 1 000 | pagination par clé stable (jamais `SELECT *` de tout le portefeuille); enregistrer `projectId`, version, dernière clé, résultats/anomalies | hash contenu normalisé + version du moteur; reprendre à la dernière page commitée |
| Validation/génération de liaisons ISO | 500 graphes/projets indépendants (ne pas couper un mécanisme en milieu d’invariant) | un projet et ses arcs connexes à la fois; checkpoint résultat/version | hash modèle + versions solveur/norme; upsert par projet/version |
| CSG 3D en série | 500–1 000 objets *seulement si indépendants*; sinon un solide/assemblage par unité | lecture streaming des paramètres/fichiers, transfert de buffer; stocker mesh/export référence et statut | hash paramètres canoniques + kernel version; checkpoint par objet/assemblage terminé |
| Ingestion/indexation média/datasets | 500 éléments/manifestes | objets immuables, stockage binaire hors état React, curseur sur clé; DLQ pour éléments invalides | hash d’objet + transform/version; skip des items déjà achevés |
| Jobs de générations IA | 1 tâche logique/prompt; lot seulement pour campagnes bulk validées | texte résultat en streaming vers stockage; métadonnées/scope tenant | hash prompt canonique + modèle/provider/paramètres/politique; idempotence, pas de cache cross-tenant |
| Exports/dossiers/rapports | 1 projet ou dossier par job; chunks pour médias répétitifs | staging de sortie par morceaux avec manifeste et checksum | hash données/version template; publier l’export atomiquement après vérification |

À 158 000 éléments, 316 chunks de 500 ou 158 chunks de 1 000 (avant filtrage/indexation). Le débit de service et le temps de traitement restent **inconnus** jusqu’au benchmark; calculer le temps observé comme `chunks / chunks_per_second`, avec p95 par chunk et concurrence, plutôt que promettre un chiffre inventé. Mémoire active attendue est bornée par `chunkSize × concurrents × taille moyenne`, plus buffers et moteur; fixer une enveloppe heap et réduire parallélisme automatiquement en cas de pression mémoire.

## 5. Modules WASM et appels depuis Worker

API logique versionnée, non encore codée. Charger le module au premier besoin dans le worker (`await import()`/initialisation WASM); Worker init annonce `ready` avec version et capacités. Messages incluent `jobId`, `projectRevision`, `cancelToken` et `schemaVersion`; les réponses anciennes ne sont jamais appliquées au store.

| Module à benchmarker | Entrée/sortie Worker → WASM | Interface WASM indicative | Validation obligatoire |
|---|---|---|---|
| `kinematics-wasm` (crate existante) | `Uint8Array` compact décrivant solides/liaisons, axes, DDL et paramètres; retour `Float64Array` pour positions/diagnostics + code d’erreur structuré | `solve(input: &[u8]) -> Vec<u8>`; éventuellement `solve_step(state, dt)`; binding `wasm-bindgen` généré pour wasm32 unknown-unknown | mêmes solutions/contraintes/DDL que solveur de référence; stabilité epsilon, annulation, perf JS/WASM incluant copies |
| `sysml-graph-wasm` (nouveau seulement si profil justifie Rust) | SoA `Uint32Array` edge offsets/targets/types + table IDs/contraintes; retour codes diagnostics + indices source; texte/labels restent JS | `audit_graph(nodes, offsets, targets, rules) -> diagnostics` | 7 types de diagrammes, traçabilité, ordre déterministe, labels originaux, graphe invalide et gros degrés |
| `csg-kernel-wasm` (noyau existant à auditer) | primitives/CSG en tableaux typés; mesh sorties (positions/normales/indices) transférées vers Three | `boolean_mesh(a, b, op, tolerance) -> mesh` / `build_parametric(ops) -> mesh` | watertightness, tolérances, orientation, volume, auto-intersections, exports STEP/STL/GLB |

Faire transiter les grosses données via `postMessage(..., transferList)`/Comlink transferable; ne pas convertir en grands JSON à chaque tâche. Les résultats restent sérialisables et compatibles avec les livrables actuels; WASM est un accélérateur facultatif avec fallback JS jusqu’à preuve de parité. Tout changement de WASM, de file et de rendu a un flag séparé (ex. `perf.kinematics.wasm`, `perf.batch.queueB`, `perf.csg.wasm`, `perf.canvas.visibleOnly`).

## 6. API et observabilité

L’API dite à 1 782 ms n’a pas été associée à une route/trace dans cet audit. À M0 ajouter `Server-Timing`/traces avec spans `edge/auth`, `application`, `provider`, `db.pool_wait`, `db.query`, `serialization`; inclure `requestId` et taille payload. Côté browser `performance.mark` + Resource Timing. Distinguer `TTFB`, attente DB, calcul CPU, provider et transfert; ne pas logger prompts/secrets/personnelles. Objectif <300 ms s’applique aux routes interactives hors inférence externe, après définition des routes; IA affiche TTFT et stream séparés. Cache calcul par entrée canonique+version de moteur; cache 3D par CSG canonique+kernel/epsilon; cache réponses IA tenant-scoped avec politiques TTL/consentement, aucun cache de données personnelles partagé.

Métriques queue par classe : jobs en attente/profondeur, âge du plus vieux, admission/rejet, débit, attente queue et durée de traitement p50/p95/p99, erreurs/retries/DLQ, annulations, concurrence, mémoire et coût/provider. Alertes saturation sur âge/depth prolongés, taux d’échec et absence de progression; budgets et seuils à établir à partir du trafic mesuré.

## 7. Visuel et sélection

Le catalogue complet est [propositions-visuelles.html](propositions-visuelles.html); le [tableau des 106 IDs](tableau-recapitulatif.md) contient catégorie, poids estimé et recommandation. Les planches PNG par catégorie sont sous [`boards/`](boards/), notamment [palette et tokens](boards/01-01-palettes-tokens.png), [hero](boards/02-02-accueil-hero.png), [icônes ISO · trait fin](boards/08-04-iso-3952-trait-fin-monochrome.png), [icônes ISO · accent](boards/09-04-iso-3952-trait-plein-avec-accent.png), [états d’interface](boards/17-06-etat-d-interface-chargement.png), [progression](boards/23-10-animations-progression.png) et [3D](boards/25-12-animations-3d.png). Les planches sont des **maquettes de propositions**, pas des captures du site ni des changements de tokens. Vérification Chromium/Playwright : 106 cartes, 25 sections, 25 captures par catégorie, 0 erreur console/page; les motion ont été capturés avec `prefers-reduced-motion: reduce`. Les animations de démonstration utilisent `transform`/`opacity`; chaque motion possède une représentation fixe. Les estimations de poids sont des ordres de grandeur du dessin vectoriel/CSS proposé, non du bundle produit.

**Ordre conseillé :** palettes d’abord; ensuite style accueil/fonds, icônes ISO, vues SysML et états; enfin micro-interactions/animations. Chaque ID retenu est un changement distinct, sous flag, avec avant/après, métrique et test; aucun ID n’est sélectionné dans ce document. Pas de commit ni PR tant que la sélection et le périmètre d’application ne sont pas confirmés.

### Hypothèses et limites à lever

1. Confirmer la charge de 158 000 (entité, distribution, stockage et scénario d’usage); un même projet/mechanism graph ne peut pas être arbitrairement coupé en morceaux de 500 objets sans préserver ses contraintes.
2. Cartographier l’API visée par 1 782 ms et le nombre réel de providers actifs/limites contractuelles.
3. Tester `OffscreenCanvas`, FXAA et accessibilité visuelle sur les contextes WebGL réellement utilisés; ne jamais imposer une résolution GPU fixe aux appareils modestes.
4. Choisir l’opérateur de queue après décision exploitation/coût/residency. BullMQ + Redis existe en option de compose local, mais son existence ne signifie pas qu’il est prêt en production. Temporal est à justifier par workflows durablement longs/compensations, pas par le seul nombre de tâches.
5. Les objectifs restent des cibles; pas de promesse 10–50× (gain WASM dépend des données, copies mémoire, browser, moteur et baseline).
