# SI-Systems — audit préliminaire des licences

**Date :** 2026-12-05.  **État :** revue ciblée, pas un avis juridique ni un inventaire exhaustif de toutes les dépendances du dépôt.

## Références moteurs

| Source | Licence constatée | Décision de cette implémentation |
|---|---|---|
| `Unity-Technologies/UnityCsReference`, `LICENSE.md` (blob `2303b574a47a69a71e231fbc159270ca6930878a`) | Le fichier renvoie aux conditions **Unity Reference Only License** : <https://unity3d.com/legal/licenses/Unity_Reference_Only_License>. Ce n’est pas une permission générale de copier les sources dans un produit indépendant. | Utilisé uniquement comme documentation de recherche dans `UNITY_ARCHITECTURE.md`; aucun fichier, extrait, binding, API UnityEngine ou code d’éditeur n’est incorporé au bundle SI-Systems. Réexaminer les conditions et obtenir une autorisation appropriée avant tout usage de code. |
| `godotengine/godot`, licence de dépôt MIT et `COPYRIGHT.txt` (blob `01eae4b19e8f0e57ae39b10d664f3e8b30be3d34`) | Le dépôt utilise MIT pour le code Godot, mais `COPYRIGHT.txt` est l’inventaire à vérifier car certaines dépendances/portions ont d’autres avis/licences. | Aucun code source Godot, module GDScript, runtime, binaire ou dépendance Godot n’est intégré. Les concepts sont étudiés; aucun avis Godot n’est donc ajouté comme si du code Godot avait été redistribué. Avant toute intégration, vérifier chaque fichier et sa notice, conserver le copyright, le texte de permission et les avis applicables, puis auditer les tiers. |

## Implémentation actuelle

- Les fichiers SI-Systems créés dans ce changement sont du code original TypeScript/React et n’incluent pas de blocs de code Unity/Godot.
- La documentation comporte des liens vers les fichiers consultés et leurs chemins exacts; elle ne copie pas leur contenu substantiel.
- Aucun paquet npm n’a été ajouté ou installé pour SI-Systems. Les versions Three.js, Monaco, TypeScript, Zod et React étaient déjà présentes dans l’application.
- TypeScript effectif dans l’environnement de build : **5.9.3** (`node_modules/typescript/package.json`); le manifeste déclare une plage semver, la version résolue du lockfile prévaut au déploiement.
- Monaco, Three.js, Zod et React ont leurs propres licences et éventuels avis de redistribution. Ils sont des dépendances déjà utilisées par le dépôt; l’audit complet des notices/licences transitives du produit n’a pas été exécuté ici.

## Obligations et vérifications avant livraison publique élargie

1. Garder UnityCsReference en recherche uniquement tant qu’une analyse juridique n’a pas établi explicitement l’autorisation d’usage visée.
2. Pour du code Godot repris plus tard : vérifier la licence du fichier concerné, les avis intégrés et les dépendances tierces dans `COPYRIGHT.txt` et leurs propres licences; inclure les avis MIT/tiers dans les distributions applicables.
3. Générer un inventaire SBOM/licences des dépendances npm résolues et intégrer la politique existante de notices du produit. Ce travail dépasse l’audit moteur ciblé actuel.
4. Auditer séparément les licences des binaires/runtime .NET, Godot, Pyodide, Python scientific packages, fonts, modèles et assets avant de les distribuer.
5. Réexaminer les licences après toute mise à jour de référence; les liens de branche par défaut évoluent.

## Références

- [UnityCsReference LICENSE.md](https://github.com/Unity-Technologies/UnityCsReference/blob/master/LICENSE.md)
- [Unity Reference Only License](https://unity3d.com/legal/licenses/Unity_Reference_Only_License)
- [Godot LICENSE](https://github.com/godotengine/godot/blob/master/LICENSE.txt)
- [Godot COPYRIGHT.txt — inventaire et exceptions tierces](https://github.com/godotengine/godot/blob/master/COPYRIGHT.txt)
