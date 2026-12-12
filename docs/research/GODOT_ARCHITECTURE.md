# Godot Engine — architecture de référence ciblée

**Consultation :** GitHub API, dépôt `godotengine/godot`, branche `master`, 2026-12-05.  
**Nature :** inspection ciblée des fichiers listés ci-dessous, plus leurs déclarations et sections d’architecture utiles; ce n’est pas un audit exhaustif de Godot, de ses modules ni de chaque licence tierce.

## Fichiers effectivement examinés

| Chemin | SHA GitHub du blob | Constat utile |
|---|---|---|
| `editor/editor_node.cpp` | `44e509bc7cea3112047faf013284d1dedea67dac` | Point de coordination de l’éditeur; ouverture/sauvegarde des ressources s’appuie sur `ResourceLoader`/`ResourceSaver` et plusieurs services. |
| `editor/scene/3d/node_3d_editor_plugin.cpp` | `9e30e8392272753228c940069468b2026a91d590` | Plugin de viewport Node3D; mise à jour des gizmos, sélection et actions d’édition. Des opérations ajoutées à la scène passent par `UndoRedo`, `add_child` et ownership explicite. |
| `editor/scene/3d/node_3d_editor_gizmos.cpp` | `9f464fbb595650c54498f4b229b6667c102c1e10` | API de handles/gizmos avec début/commit/cancel et possibilité de restaurer l’état précédent. |
| `editor/docks/scene_tree_dock.cpp` | `70b1faf11181b3d495f7571eb7b5fe8dacb853e4` | Dock d’arbre; instanciation, ajout de nodes, ownership de scène et opérations annuler/rétablir. |
| `editor/inspector/editor_inspector.cpp` | `5df74c1ed7db26bab7c1081d8778ab6a25d448e3` | Inspecteur fondé sur les propriétés/références de ressources et extensible par des plugins d’éditeur. |
| `editor/script/script_editor_plugin.cpp` | `28f8b4e992bfbc06adb4fd2ea558a0a601d86bdc` | Édition de scripts comme ressources/documents et gestion multi-document dans l’éditeur. |
| `scene/3d/node_3d.h` | `fed78c6c9ac7fefd15810ffa11082a2d29ac3ed1` | `Node3D` hérite de `Node`; les transforms et gizmos font partie d’une scène arborescente, pas seulement du rendu. |
| `scene/resources/mesh.h` | `4152cdba767e758dde76307233ee42f005e6fd6b` | `Mesh` est une `Resource`; surfaces, matériaux et génération de maillages/triangles sont séparés des nodes. |
| `core/object/script_language.h` | `487d75f0ed13a16651845e880e4a02bb90535cde` | `ScriptServer` enregistre les langages, les résout par extension et fournit le point d’intégration du système de scripts. |
| `core/object/script_instance.h` | `7cc2f7972d22e4bbf0e4ed0553eb46ebd74749dd` | Contrat d’instance de script : lecture/écriture de propriétés, liste/validation de propriétés et méthodes. |
| `modules/gdscript/README.md` | `8677854f8f02aa9464f8f13179d2fda3d80ef2d0` | Description des couches `GDScript`, `GDScriptInstance`, AST/analyse de types et VM; note que le support du langage s’intègre aux interfaces script du moteur. |
| `modules/gdscript/gdscript.cpp` | `053127a69efd9534cbc255949aaf7e55aa261b33` | Implémentation de ressources de script et instanciation/runtime GDScript. |
| `servers/rendering/rendering_server.h` | `d2491d2ceaf8da8f86bb52dfd6046b11b48197b7` — chemin retrouvé dans l’arbre courant GitHub; fichier d’interface serveur de rendu | Abstraction de serveur de rendu; son implémentation et ses backends ne sont pas analysés ici. |
| `COPYRIGHT.txt` | `01eae4b19e8f0e57ae39b10d664f3e8b30be3d34` | Inventaire exhaustif des avis/licences pour Godot, qui signale aussi des portions sous licences différentes de MIT. |

La première requête `servers/rendering_server.h` a répondu 404; le chemin courant retrouvé par inspection de l’arbre du dépôt est `servers/rendering/rendering_server.h`. Ce dernier est compté comme consulté pour confirmer l’interface serveur, pas comme audit détaillé de renderer.

## Modèles à adopter (sans importer Godot)

- **Scène en arbre** : parent/enfant explicites; les ressources restent des références distinctes des Nodes.
- **Node3D + transform local** : l’identité spatiale est séparée de ses composants de rendu et de son état UI.
- **Gizmos transactionnels** : commencer un geste, appliquer des changements, puis commettre ou annuler en restaurant une valeur précédente.
- **Modèle unique et undo/redo** : l’arbre, l’inspecteur et le viewport doivent tous lire/écrire le même état versionné.
- **Langages comme plugins du moteur** : registre de langages/runtimes, ressources script et instance d’exécution doivent rester séparés de Monaco.
- **Services engine séparés** : rendu, script et resource loader sont des services; SI-Systems doit leur donner des interfaces explicites sans reproduire le monolithe moteur Godot.
- **Déploiement distinct** : un vrai GDScript signifie lancer Godot (ou un build exporté compatible), pas traduire des scripts GDScript en opérations Three.js.

## Éléments SI-Systems correspondants et écarts

- `model/SceneSchema.ts` fournit un document de scène version 1, objects/composants/transform, unités, validation des IDs, parents et cycles.
- `protocols/SceneCommandProtocol.ts` porte les commandes versionnées et Zod-validées.
- `core/SceneManager.ts` applique des lots atomiquement et garde un historique snapshot undo/redo limité.
- `SceneViewport3D.tsx` est un renderer Three.js avec OrbitControls, sélection raycastée, ombrage et nettoyage des ressources.
- `SiSystemsWorkbench.tsx` fournit hiérarchie, inspector et console rudimentaires.
- Aucun Godot runner, validation `.gd`, import de projet Godot, resource bridge, headless build ou export n’est implémenté. Ces fonctionnalités restent bloquées jusqu’à une intégration de runtime réelle.

## Sources

- [Node3D editor plugin](https://github.com/godotengine/godot/blob/master/editor/scene/3d/node_3d_editor_plugin.cpp)
- [3D editor gizmos](https://github.com/godotengine/godot/blob/master/editor/scene/3d/node_3d_editor_gizmos.cpp)
- [Scene tree dock](https://github.com/godotengine/godot/blob/master/editor/docks/scene_tree_dock.cpp)
- [Inspector](https://github.com/godotengine/godot/blob/master/editor/inspector/editor_inspector.cpp)
- [Script editor](https://github.com/godotengine/godot/blob/master/editor/script/script_editor_plugin.cpp)
- [Node3D](https://github.com/godotengine/godot/blob/master/scene/3d/node_3d.h)
- [Mesh](https://github.com/godotengine/godot/blob/master/scene/resources/mesh.h)
- [Script language interfaces](https://github.com/godotengine/godot/blob/master/core/object/script_language.h)
- [Script instance interface](https://github.com/godotengine/godot/blob/master/core/object/script_instance.h)
- [GDScript README](https://github.com/godotengine/godot/blob/master/modules/gdscript/README.md)
- [Godot copyright/license inventory](https://github.com/godotengine/godot/blob/master/COPYRIGHT.txt)
