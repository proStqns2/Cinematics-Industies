# UnityCsReference — architecture de référence ciblée

**Consultation :** GitHub API, dépôt `Unity-Technologies/UnityCsReference`, branche `master`, 2026-12-05.  
**Nature :** inspection ciblée de 9 fichiers; pas d’audit de l’ensemble des répertoires Unity, des sous-modules natifs ou des dépendances tierces.

## Fichiers effectivement examinés

| Chemin | SHA GitHub du blob | Constat utile |
|---|---|---|
| `Runtime/Export/Scripting/MonoBehaviour.bindings.cs` | `58042eb4226c33baf69f2d8b780b94fee9d69dd2` | La classe de script dérive de `Behaviour`; l’interface expose notamment Invoke/Coroutine et des états `didStart`/`didAwake`. Une partie du cycle de vie est liée au moteur natif et ne se déduit pas du seul wrapper. |
| `Runtime/Export/Scripting/GameObject.bindings.cs` | `90e97bc1be5c82b491ee105435dd919d21078c3e` | Objet de scène composable; création de primitives et recherche de composants (`GetComponent(s)`, enfants/parents). Plusieurs méthodes s’appuient sur des bindings natifs. |
| `Runtime/Transform/ScriptBindings/Transform.bindings.cs` | `a1c79d97f9da05a05c868997877c1bb8790cc704` | Position/rotation parentées, conversions d’espaces local/monde, matrices, réassignation du parent et transformations groupées. |
| `Runtime/Export/Graphics/Mesh.bindings.cs` | `121f9b3d388a23a99bab29588abb897e4ae739a9` | API de maillage bas niveau avec buffers d’indices/sommets, attributs et sous-maillages. Ce n’est pas un noyau géométrique autonome réutilisable dans le navigateur. |
| `Runtime/Export/Shaders/Material.bindings.cs` | `c7aedccccbd08eb76edcaa5fda8f0088a1160b17` | API matériau liée au shader, propriétés et keywords; comportement rendu réel assuré par l’engine. |
| `Runtime/Export/Camera/Camera.bindings.cs` | `1fee48a483b01f8422b709b15b4da50380c27083` | Composant caméra et fonctions de projection/frustum, avec dépendances au moteur de rendu Unity. |
| `Runtime/Export/Graphics/Light.bindings.cs` | `8e0388490a6c3bb7912acaf498d13c411ab06d32` | Composant lumière; command buffers et lightmapping sont des fonctionnalités moteur, pas de simples champs de présentation. |
| `Editor/Mono/SceneHierarchyWindow.cs` | `c16a0bff25dc4666bfac4061c668bb9efafce250` | Fenêtre d’éditeur hiérarchique avec sélection, expansion et cadrage d’objet; la fenêtre manipule un modèle/selection d’éditeur plutôt que l’état React. |
| `Runtime/Export/Director/MaterialEffectPlayable.bindings.cs` | `7e04a6be0e9905b23bf340732ae7cda1038fb9a4` | Matériau intégré aux Playable Graphs, montrant la séparation animation/timeline et ressources. |

`Editor/Mono/Inspector/InspectorWindow.cs` a répondu 404; il n’est pas déclaré consulté. Le composant Inspector de Unity n’est donc pas traité ici comme une lecture source directe.

## Principes d’architecture retenus comme références

1. **Objet + composants** : les objets portent un identifiant/nom et des composants typés; SI-Systems adopte un modèle d’objets/composants indépendant dans `SceneSchema.ts`.
2. **Transform explicite** : séparer position, rotation, échelle et parentage. SI-Systems conserve des transforms locaux et un `parentId`; la conversion world/local doit être ajoutée avec le gizmo/reparenting.
3. **Ressources distinctes** : maillages, matériaux et shaders sont des ressources et ont un cycle de vie; ne pas confondre la ressource canonique avec son objet WebGL temporaire.
4. **Éditeur/runtime séparés** : les bindings C# visibles s’appuient sur des fonctions natives; une API C# homonyme dans Three.js ne constituerait pas un runtime Unity.
5. **Interface pilotée par le modèle** : hiérarchie et inspecteur reflètent les mêmes entités que le viewport, au lieu de posséder des objets parallèles.
6. **Animation/temps** : timeline et ressources de lecture doivent rester des services distincts de l’inspector et du renderer.

## Ce qui doit être implémenté de façon originale

Le protocole versionné de commandes, l’application transactionnelle au modèle canonique, l’éditeur Three.js, la sélection, les propriétés et les adapters runtime sont propres à SI-Systems. Aucun `UnityEngine` API, binding natif, source de renderer, format interne ou code de fenêtre Unity n’est repris. Les futurs imports/export Unity éventuels nécessiteraient leur propre étude de formats, compatibilité et licence.

## Sources

- [UnityCsReference — MonoBehaviour bindings](https://github.com/Unity-Technologies/UnityCsReference/blob/master/Runtime/Export/Scripting/MonoBehaviour.bindings.cs)
- [UnityCsReference — GameObject bindings](https://github.com/Unity-Technologies/UnityCsReference/blob/master/Runtime/Export/Scripting/GameObject.bindings.cs)
- [UnityCsReference — Transform bindings](https://github.com/Unity-Technologies/UnityCsReference/blob/master/Runtime/Transform/ScriptBindings/Transform.bindings.cs)
- [UnityCsReference — Mesh](https://github.com/Unity-Technologies/UnityCsReference/blob/master/Runtime/Export/Graphics/Mesh.bindings.cs)
- [UnityCsReference — Material](https://github.com/Unity-Technologies/UnityCsReference/blob/master/Runtime/Export/Shaders/Material.bindings.cs)
- [UnityCsReference — Camera](https://github.com/Unity-Technologies/UnityCsReference/blob/master/Runtime/Export/Camera/Camera.bindings.cs)
- [UnityCsReference — Light](https://github.com/Unity-Technologies/UnityCsReference/blob/master/Runtime/Export/Graphics/Light.bindings.cs)
- [UnityCsReference — SceneHierarchyWindow](https://github.com/Unity-Technologies/UnityCsReference/blob/master/Editor/Mono/SceneHierarchyWindow.cs)
- [Licence Unity Reference Only](https://unity3d.com/legal/licenses/Unity_Reference_Only_License)
