# SI-CAD + Cinématique — rapport de preuve par tranche

Date : 2026-12-05 UTC. Branche de session : `arena/49fa6515-cinematics-industies`.

> Périmètre de cette tranche : fermeture d’un faux export STEP, tests géométriques supplémentaires et preuve du cas de bielle-manivelle demandé. Ce rapport ne prétend pas terminer les trois grandes missions. Les lignes sans preuve directe sont explicitement NON FAIT ou NON VÉRIFIÉ.

## SI-CAD — fonction → statut → preuve

| Fonction | Statut | Preuve / limite |
|---|---|---|
| Audit des actions et STEP | **PARTIEL** | Le générateur historique ne construisait pas une chaîne de B-Rep Part 21 valide : primitives et `MANIFOLD_SOLID_BREP` étaient assemblés sans topologie de faces/coquilles correspondante. Il est maintenant désactivé; l’API renvoie 501 `STEP_EXPORT_UNAVAILABLE`, le faux bouton STEP est remplacé par une explication. Test HTTP vérifie le refus, les trois autres formats de code source et l’absence de contenu STEP. **Aucun STEP de l’ancien générateur ne doit être utilisé.** |
| STEP natif validé | **NON FAIT** | Pas de noyau OpenCascade intégré ni d’import round-trip dans FreeCAD/outil tiers; aucun fichier `.step` n’est émis. CadQuery/build123d sont des scripts source approximant certaines primitives, pas des solides natifs validés. |
| Historique paramétrique régénérable | **PARTIEL** | Un timeline/rollback de parts et Undo/Redo existent dans `SiCadStudio`; pas de graphe complet d’opérations éditables avec régénération de dépendances après changement de variable, ni rapport d’erreur de recompute vérifié. |
| Solveur d’esquisse contraint | **NON FAIT** | Sketcher 2D présent, mais aucun solveur Newton/DOF/conflit de contraintes n’a été prouvé dans cette tranche. |
| Assemblage, mates, interférences, éclaté | **PARTIEL** | L’analyse API détecte les intersections par AABB et additionne certains degrés de liberté de mates; ce n’est pas un solveur de mates géométriques complet. BVH/interférences maillage, animation de mécanisme, éclaté et plans de coupe non validés. |
| Masse, volume, centre, inertie | **PARTIEL** | `src/apps/si-cad/analysis.ts` intègre des tétraèdres signés sur les triangles. Tests passent cube de 2 mm, cylindre facettisé et sphère R=10 (erreur volume/inertie <0,5 % pour le maillage utilisé). Ce noyau métrique n’est pas une certification de géométrie CSG paramétrique; tests identités d’union/soustraction restent à ajouter. |
| Mises en plan | **PARTIEL** | Export SVG de projection supérieure et DXF à partir des triangles réels testé; pas trois vues ISO/orthographiques, coupe, cotation, cartouche ISO ni PDF validé. |
| GLB/STL/OBJ | **PARTIEL** | Les fonctions Three.js d’export maillage existent dans le studio premium; pas de validation glTF-Validator ni de round-trip headless browser exécuté. Ne pas déclarer les livrables acceptés. |
| Copilote CAO | **PARTIEL** | Le dépôt a un routeur et des propositions Zod/diff côté SI-CAD; le workflow complet preview → validations géométriques → commandes réversibles → undo n’a pas été prouvé par Playwright ici. |
| Fil numérique | **PARTIEL** | Des actions de synchronisation vers cinématique/SysML existent; stabilité des identifiants et sélection croisée après round-trip non vérifiées. |
| Performance | **NON VÉRIFIÉ** | Pas de mesure 200 pièces, 30 fps, tâches <50 ms, budget JS, ni preuve que CSG/recompute sont isolés en Worker. |
| Tests | **PARTIEL** | Tests node de métriques/dessins/API ajoutés ou étendus; aucun Playwright, crawler boutons, Lighthouse ou axe exécuté dans cette tranche. |

## Cinématique — fonction → statut → preuve

| Fonction | Statut | Preuve / limite |
|---|---|---|
| Hyperstatisme, formule et références | **PARTIEL** | Noyau serveur utilise `Es = 6(P−1)` pour graphe connecté et `h = m + Ns − Es = m + 6γ − Nc`; `mechanicalCalc.ts` applique l’équivalent connecté. Tests pivot, rotule+linéaire annulaire, quadrilatère 4R et cas demandé trois pivots + glissière donnent respectivement h=0,0,3,3. Le cas rotule+pivot glissant reste distinct et testé séparément. La preuve d’une matrice statique numérique indépendante manque : le rang Plücker existant est une Jacobienne cinématique, pas une matrice d’équilibre statique certifiée. |
| Calcul pas à pas | **PARTIEL** | Le cartouche du schéma affiche désormais γ, Ns, Es, m, μ, mi et h=m+Ns−Es; vérification de rendu navigateur NON VÉRIFIÉE. |
| Symboles ISO 3952 et graphes | **PARTIEL** | Le catalogue serveur contient 20 types normalisés, et le studio a des projections 2D/perspective; conformité normative du rendu/export SVG/PDF non vérifiée par un validateur indépendant. |
| Édition et recalcul | **PARTIEL** | Modifications et calculs cinématiques sont disponibles; parcours réel “changer joint → résultat <1 s” et validation messages modèle non connexe non exécutés dans navigateur. |
| Simulation de boucles | **PARTIEL** | Solveurs quatre-barres et bielle-manivelle testés sur résidus numériques; analyse des vitesses/accélérations, singularités, blocages et courbes complètes à confirmer par tests. |
| Bibliothèque de mécanismes | **PARTIEL** | Plusieurs générateurs/templates et tests existent; pas de preuve pour chacun des huit modèles requis ni fiches chiffrées associées. |
| Passerelles GLB/SI-CAD/SysML/SI-Spark | **PARTIEL** | Adaptateurs et actions synchronisation présents; GLB animé validé et identifiants stables multi-outils non prouvés. |
| Copilote commun | **NON VÉRIFIÉ** | Aucune preuve de ces trois outils dans un registre commun, diff obligatoire et auto-réparation sur ce parcours. |
| Workers et pause d’activité | **NON VÉRIFIÉ** | Aucun profilage en onglet inactif ou benchmark de durée par interaction exécuté. |
| Tests/E2E/accessibilité | **PARTIEL** | Références analytiques et solveurs unitaires couverts par les suites Node; Playwright, crawler, Lighthouse et axe non exécutés. |

## CI

`.github/workflows/verify.yml` est maintenant le workflow réutilisable appelé par `.github/workflows/quality.yml`. Il exécute `npm ci`, `npm run test:all` et `npm run build` sous Node 22. Run GitHub Actions **49176764819** sur le commit `36eea4682acfd0e860dafb512673ebef2eea1f81` : **succès** pour les trois étapes ([run](https://github.com/proStqns2/Cinematics-Industies/actions/runs/49176764819)). Tests ciblés locaux `test:si-cad`, `test:v10`, `test:express`, `test:si-spark-phase1`, TypeScript et `git diff --check` ont aussi réussi. Aucun test Playwright n’est ajouté dans ce changement.

## Blocages de périmètre et livraison

- L’environnement de travail conserve la branche Arena active; les noms de branches `feat/si-cad-total` et `feat/kinematics-total` ne sont pas utilisés ni créés.
- L’URL de preview/prod sera notée seulement si le deployment correspondant est READY et son contenu vérifié. Un statut Vercel QUEUED ou READY ne prouve pas l’ouverture des exports dans un client externe.
