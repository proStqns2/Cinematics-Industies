# SI-Systems — architecture cible et mapping d’intégration

**État :** modular monolith React/TypeScript; premiers incréments scène/runtime browser en code, adapters natifs encore absents.  
**Portée :** remplace le contenu du tab historique SI-SimLab uniquement. Les autres outils et la route entrante `/si-simlab` restent compatibles.

## 1. Baseline du dépôt

- **Framework/build** : React 19, TypeScript, Vite 6, router/workspace switcher dans `src/App.tsx`.
- **Données** : Zod déjà installé; stockage SI-CAD et autres pages distincts. SI-Systems utilise pour le moment un autosave navigateur `localStorage` à clé versionnée, sans synchronisation cloud.
- **Rendu** : Three.js et contrôles Orbit déjà présents; Rapier, Monaco, Zod et TypeScript sont des dépendances existantes. Aucun package SI-Systems supplémentaire n’a été installé.
- **Déploiement** : Vercel présent dans l’environnement. Les runtimes séparés proposés ci-dessous ne sont pas déployés.
- **Intégration UI** : `AdvancedModelingWorkshop.tsx` charge `SiSystemsStudio` en lazy import à la place du composant SI-SimLab; `App.tsx` rend `/si-systems` canonique et conserve `/si-simlab` comme alias. SI-CAD et IDE Pro 3D autonomes gardent leur branche existante.

## 2. Correspondance des couches

| Architecture visée | Code SI-Systems présent | État / limite |
|---|---|---|
| IDE Frontend / Monaco | `SiSystemsWorkbench.tsx`, `IdeCodeEditor.tsx` | Monaco est sélectionné pour main.ts/js; un fichier de script par document, pas encore gestion complète des tabs/formatage/language-server. |
| Project Explorer | panneau projet dans `SiSystemsWorkbench.tsx` | Vue légère de main.ts et scene.json; pas encore projet multi-fichiers/répertoires. |
| Scene Hierarchy | `HierarchyRow` dans workbench | Liste/filtre, sélection, visibilité, création/suppression; reparenting, groupement et multi-select à venir. |
| Inspector | inspecteur dans workbench | Nom, transform, matériau et rigid-body settings (type, masse, friction, restitution); caméra/light/contraintes personnalisés à venir. |
| 3D viewport | `viewport/SceneViewport3D.tsx` | Renderer Three.js unique du viewport, OrbitControls, grille, axes, sélection raycast, box helper et disposal. Pas de gizmo translatable, orthographic/view-cube, textures ou environnement HDR. |
| Scene model | `model/SceneSchema.ts` | Zod v1 : scènes, objets, transforms, composants mesh primitifs/rigid-body, unités, validation IDs/parents/cycles et limites. Ressources séparées et migration future à définir. |
| Scene command protocol | `protocols/SceneCommandProtocol.ts` | CREATE/DELETE/RENAME/SET_TRANSFORM/SET_VISIBILITY/ADD/REMOVE_COMPONENT/SET_PHYSICS_BODY/SET_MATERIAL, métadonnées/version, Zod; pas encore tous les types demandés ni streaming externe. |
| SystemsCore | `core/SystemsCore.ts` | Composition root initial du SceneManager et registres; pas encore plugin/resource/project service complet. |
| SceneManager / history | `core/SceneManager.ts` | Validation, application de lot atomique, delete en sous-arbre, undo/redo par snapshot limité; pas de CRDT/collaboration ni history persistante. |
| Event bus | `core/EventBus.ts` | Pub/sub synchrone typé rudimentaire avec isolation des exceptions listener. |
| Language Registry | `core/LanguageRegistry.ts` | Répertoire des sept langages, extensions et niveaux réels. |
| Runtime Registry | `core/RuntimeRegistry.ts` | État/capacités/limites; JS/TS démarrent en `initializing` et ne passent à `ready` qu’après handshake Worker réel; GLSL indiqué disponible ailleurs mais désactivé ici; Python/C#/GDScript/WGSL indisponibles. |
| Execution Gateway | `core/ExecutionGateway.ts` | Valide request, sélectionne JS/TS, transpile TS, appelle sandbox, valide chaque commande et applique au modèle. Pas encore de service de jobs réseau ou d’auth. |
| JavaScript | `runtimes/browser/SandboxedJavaScriptRuntime.ts` | Exécution single-file dans Worker créé par document opaque sandboxed avec CSP, messages bornés, commandes via API limitée, timeout/annulation. Worker améliore la réactivité mais n’est pas seul une frontière de sécurité; navigateur réel doit vérifier CSP et isolation. |
| TypeScript | `workers/typescript.worker.ts`, `runtimes/browser/TypeScriptCompiler.ts`, `TypeScriptTranspiler.ts` | Transpilation TypeScript 5.9.3 en Worker puis même runtime JS. Pas de contrôle sémantique global de types, imports/exports non supportés. |
| Physics | `simulation/PhysicsAdapter.ts`, `workers/physics.worker.ts` | Rapier 3D WASM `0.21.0` chargé à la demande dans un Worker; intégration unités `m`/`mm` convertie vers SI interne, timestep fixe 1/60 s, pause/stop, transforms renvoyés au modèle à l’arrêt; colliders primitifs/AABB approximatifs; corps cinématiques stationnaires (pas encore de driver), pas de joints ni analyse engineering validée. |
| C# | registre indisponible; IDE Pro 3D existant conservé séparément | Aucun .NET runner ajouté à SI-Systems; l’interpréteur historique de l’IDE Pro 3D n’est pas un runtime C#. |
| Python / GDScript / WGSL | language catalog seulement | Aucun Pyodide, service Python, Godot runner ou pipeline WebGPU. |
| GLSL | existant dans IDE Pro 3D, runtime disabled dans ce module | Compilation WebGL non encore connectée aux matériaux du modèle canonique SI-Systems. |
| Projet/import/export | workbench | Autosave localStorage; import/export d’un JSON SI-Systems validé avec Zod et plafonds taille. Pas de cloud/asset store ni GLB/glTF dans ce workbench. |
| Physics/scientific simulation | `simulation/PhysicsAdapter.ts`, `workers/physics.worker.ts` | Rigid-body physics réelle Rapier pour colliders primitives en simulation 60 Hz; coordonnées m/mm converties en mètres SI à l’entrée puis reconverties; configuration via composant PhysicsBody et transforms committés à l’arrêt. Le pipeline worker navigateur reste à tester dans le navigateur cible. Pas de driver cinématique, joints, solver scientifique, FEM/FEA ou précision engineering revendiqués. |

## 3. Contrat de scène et opérations

Le document canonique actuel sépare l’identité stable de l’objet, son `parentId`, son transform local, visibilité/activation et composants mesh paramétriques. Une opération porte `protocolVersion`, `projectId`, `sceneId`, `executionId`, `operationId` et un payload spécifique à sa commande. `SceneManager.applyBatch` valide les données avant application et rejette le lot sans effet partiel si une opération échoue; undo/redo restaure des snapshots immutables, au maximum 100 états en mémoire.

La passerelle de script ne permet pas l’accès direct à React/Three.js : elle n’expose que `SI.createBox`, `createSphere`, `createCylinder`, `createPlane`, `setTransform`, `deleteObject` et `console`. Le navigateur reçoit ensuite des commandes Zod-validées. Cette API est un premier contrat procédural, pas le SDK final.

## 4. Stratégie de sécurité / hypothèses à vérifier

- La page d’exécution construit un `iframe sandbox="allow-scripts"` opaque; une CSP interne interdit `connect-src`, object/plugin sources, base URI et forms; un Worker à l’intérieur porte le code utilisateur pour permettre la terminaison même si une boucle monopolise son thread.
- Le Worker masque plusieurs primitives de réseau et ne transmet les messages que via le pont iframe. Les données de retour sont parsées avec Zod avant mutation.
- Les Worker ne sont pas une sandbox par eux-mêmes. La sécurité dépend de la politique effective du navigateur, de l’isolation de l’iframe opaque et de la CSP héritée par le Blob Worker. Cela doit être vérifié en navigateur réel et renforcé par test adversarial avant exécution de code hostile en production.
- Pas d’authentification ou d’API backend nécessaire à cette exécution locale. Les runtimes externes exigeront authentification, quotas, isolation container, réseau désactivé par défaut, secrets hors runner, timeouts et nettoyage.
- Limites actuelles: code source 256 KB, 500 commandes par run, 2 000 commandes/protocol batch, scène 20 000 objets, import JSON 5 MB; le timeout de run est 3 secondes.

## 5. Plan de suite à livrer (sans fausse compatibilité)

1. Réaliser et exécuter un test browser Playwright pour le pipeline TypeScript/JS, le cube, l’inspecteur, annulation et CSP. Ajouter un runner Playwright aux dépendances uniquement après audit et justification (pas présent actuellement).
2. Ajouter command history avec granularité de transaction, reparenting, duplicata, gizmos Three.js, persistance IndexedDB/Supabase et migrations de documents.
3. Ajouter ressources/matériaux/textures et import/export GLB/glTF/STL/OBJ; réouvrir les exports pour valider, tester les limites de matériaux, animation et hiérarchie.
4. Étendre le `PhysicsAdapter` Rapier déjà livré : tests e2e du Worker en navigateur, joints réels, reset/time controls et mapping collider plus fidèle; séparer les calculs scientifiques existants via Worker et étiqueter leur validité/unités.
5. Étudier Python/Pyodide comme asset lazy Web Worker, puis service Python isolé pour SciPy/SymPy; tester les packages réellement supportés.
6. Concevoir et déployer .NET/C# runner et SDK SI-Systems originaux; tester compilation, timeout, cancellation, memory/network/filesystem isolation.
7. Concevoir Godot headless runner et interchange; tester un vrai projet/GDScript et documenter les différences de preview. N’utiliser aucun code Godot sans audit du fichier et notices.
8. GLSL/WGSL: GLSL WebGL rattachement aux matériaux et logs; WGSL via vraie WebGPU API avec détection de support et diagnostics; tester sur navigateurs réels.
9. Compléter AI proposal/preview/diff/approval, asset store et workflow Supabase avant toute prétention de delivery final.

## 6. Critères faits et non faits

**Démontrables par code/tests locaux :** schéma versionné et validations, commandes de scène atomiques, sélection/inspection basique, génération et rendu Three.js des primitives supportées, transpilation de syntaxe TS, Rapier WASM initialisé et step réel testé sous Node, colliders primitives dans le Worker écrit, registres d’état, undo/redo en mémoire, JSON local save/import/export.

**À démontrer avant d’annoncer le runtime opérationnel :** le sandbox JS/TS réel dans navigateur et CSP, les permissions exactes par navigateur, exécution et annulation en e2e. L’environnement de travail n’a pas de binaire navigateur/Playwright détecté lors de cette phase; aucune exécution navigateur du sandbox ne doit être revendiquée avant ce test.

**Hors livraison actuelle :** runtimes Python/.NET/Godot, shaders branchés à SI-Systems, WGSL, joints et calculs scientifiques, SI-SPARK AI, cloud persistence, GLB/OBJ/STL import-export, build/export source project, native app integrations.
