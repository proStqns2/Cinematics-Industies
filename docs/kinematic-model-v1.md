# SI-Spark — modèle mécanique canonique v1

**Portée de ce lot :** schéma strict, migration minimale de `MechaProject`, cohérence topologique et estimation structurale. Pas de renderer, éditeur, validation de rang ou preuve de cinématique complète dans ce lot.

## Contrat

`src/core/mechanics/kinematicModel.ts` exporte `KinematicModelV1Schema` (Zod strict), `validateKinematicModel`, `estimateMobility`, `jointFreedomForMode` et `migrateMechaProjectV0`. Le modèle versionné possède des IDs stables, classes d’équivalence/roles, repères locaux orthonormés directs, liaisons, actionneurs/capteurs, contraintes dimensionnelles, motions et liens optionnels vers IDs SysML/3D existants. Aucune persistance ou nouvelle ressource cloud n’est ajoutée.

## Types normalisés et DOF idéaux

| Type v1 | DOF spatiaux idéaux | Mode plan |
|---|---:|---:|
| fixed / encastrement | 0 | — |
| revolute / pivot | 1R | 1R |
| prismatic / glissière | 1T | 1T |
| helical / hélicoïdale | 1 indépendant (R/T liés par le pas) | — |
| cylindrical / pivot-glissant | 1R + 1T indépendants | — |
| spherical / rotule | 3R | — |
| universal / rotule à doigt | 2R | — |
| planarPair / appui-plan | 2T + 1R | — |
| lineContactRectilinear / linéaire rectiligne | 2T + 2R | — |
| lineContactSphereCylinder / linéaire annulaire | 1T + 3R | — |
| pointContactSpherePlane / ponctuelle | 2T + 3R | — |
| planarRevolute | 1R | 1R |
| planarPrismatic | 1T | 1T |
| planarPointContact | 1T + 1R | 1T + 1R |

Les composants `tx,ty,tz,rx,ry,rz` de `jointFreedomForMode` décrivent les mouvements indépendants du repère cinématique local; les vecteurs `axis` et `secondaryAxis` positionnent/orientent la liaison. Le pas hélicoïdal lie rotation et translation, mais compte une seule fois dans la somme des mobilités indépendantes. Les axes d’entrée doivent être normalisés; la migration v0 normalise une direction non nulle et refuse un axe nul.

## Invariants validés

- Un seul solide a le rôle `ground`, et `groundBodyId` référence ce solide.
- IDs de corps, liaisons, repères, actionneurs, contraintes et motions uniques.
- Chaque liaison connecte deux corps distincts existants; graphe connexe.
- Axes unitaires; axes secondaires orthogonaux; repères locaux orthonormés et directs.
- Actionneurs, capteurs, contraintes et motions référencent des entités existantes.
- Modèle plan limité aux liaisons explicitement dotées d’une définition plane.
- Pas/paramètres et valeurs dimensionnelles finies et bornées.

## Mobilité et limites de la preuve

Le retour inclut `gamma = L - N + c` et la mobilité de Grübler `Σ f_i - d·gamma`, avec `d=3` en plan et `d=6` en spatial, présentée comme **estimation structurale seulement**. `usefulMobility`, `internalMobility` et `hyperstaticity` restent `null` : ils ne peuvent être inférés honnêtement de ce comptage. Le brief formule `h = m − (mu + mi)` alors que `m` peut désigner `mu + mi`, ce qui rendrait cette expression tautologique. Une valeur h défendable exige un modèle d’équations de contraintes et un rang/jacobienne, plus classification des mobilités internes. Il ne faut pas présenter une estimation de Grübler comme résultat exact.

## Migration

`migrateMechaProjectV0` conserve les IDs body/joint et les normalise vers v1. Les liaisons composées dont la cinématique indépendante n’est pas explicitement définie (ex. engrenage/courroie) sont refusées plutôt que transformées en liaisons pivot fictives. Pas de remplacement ni d’écriture des anciens snapshots. Toute conversion des ressources CAD, SI-Systems et SysML reste un adaptateur distinct avec tests dédiés.

## Tests

`tests/spark-mechanical-model.test.mjs` vérifie round-trip, familles spatiales, équivalents plans, DDL hélicoïdal, vecteurs et repères, bâti unique, connexité, références, estimation de mobilité et refus des migrations ambiguës. Les systèmes de rendu/rang et les mécanismes de référence complexes sont hors de la portée de ces tests.
