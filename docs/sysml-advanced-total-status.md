# SysML Advanced — état de la mission

Date : 2026-12-05 UTC  
Branche de travail Arena : `arena/49fa6515-cinematics-industies`  
Commit de départ de cette tranche : `f606da468c596ba18418c94863220e51ace28283`

> Ce rapport distingue code présent, tests automatisés et expérience réellement observée. Aucune ligne ci-dessous ne vaut preuve d'un parcours navigateur ou d'une mise en production.

## Décision d’architecture

**Socle retenu pour la prochaine migration : `src/apps/sysml-advanced` et son modèle versionné `SysMLAdvancedProjectSchema`.** Il fournit déjà un registre sémantique commun aux vues, des identifiants partagés entre diagrammes, des commandes Undo/Redo, une persistance IndexedDB avec repli localStorage, des instantanés, neuf types de diagrammes, export JSON/PlantUML, un tableau d’exigences et un labo de calculs analytiques. Son noyau est couvert par `tests/sysml-advanced-core.test.mjs` et `npm run test:sysml-advanced`.

Mesure locale du périmètre (lignes physiques, instantané du dépôt) : Advanced ≈ 1 108 lignes pour les cinq fichiers suivis; le sous-ensemble moteur retenu pour comparaison comprend notamment `SysMLUnifiedCanvas.tsx` (2 065), `SysMLTraceMatrix.tsx` (441), `SysMLSeqCanvas.tsx` (593), `SysMLParametricCanvas.tsx` (561), `SysMLRightInspector.tsx` (1 682) et `sysmlLayoutEngine.ts` (587), soit 5 929 lignes; le studio historique comprend `SysMLWorkspaceHub.tsx` (2 205), `SysMLFullDiagramStudio.tsx` (1 839) et `sysmlModelAdapter.ts` (512), soit 4 556 lignes. La taille seule n’est pas une preuve de parité : ces modules ont des modèles de données différents.

**Choix appliqué à cette tranche :** garder le schéma Advanced comme frontière canonique; ne pas supprimer les autres implémentations avant des tests d’adaptation et de migration de données. Pour éviter de présenter du travail inexistant, les onglets Engineering Diagrams, Behavior & Simulation et Safety & Reliability ont été retirés du shell Advanced, ainsi que la vue Copilot factice/désactivée. Les fonctionnalités SysML 1.x qui existent déjà restent dans Modeling; les fonctions absentes sont listées ci-dessous.

**Migration complète non effectuée :** les composants riches des deux autres piles ne sont pas encore branchés à ce schéma et les routes historiques n’ont pas été supprimées. La décision est donc documentée et le périmètre UI nettoyé, mais le critère « une seule pile appliquée » reste **PARTIEL**. Supprimer ou remplacer ces piles avant une migration testée risquerait de perdre des projets existants.

## Matrice fonction → statut → preuve

| Fonction | Statut | Preuve / limite |
|---|---|---|
| 1. Pile unique, choix et migration des données | **PARTIEL** | Décision et mesures ci-dessus; schéma Advanced retenu. Pas encore de transfert des canvases ELK/trace matrix, de migrations d’anciens projets, ni de suppression des routes/piles historiques. |
| 2. Aucune zone fantôme | **PARTIEL** | Les trois onglets placeholder et le faux panneau Copilot ont été retirés; test de régression sur les onglets et chaînes de placeholder. Les éléments de sécurité restent modélisables comme données, sans espace Safety dédié. |
| 3. Validation à règles dans Worker | **NON FAIT** | `validateProject` reste une vérification locale synchrone partielle; pas de Worker, diagnostics structurés/gradués, sélection depuis problèmes, graphe de généralisation ou simulation d’états inaccessibles. |
| 4. Matrice et impact de traçabilité | **PARTIEL** | Projection directe dans `buildTraceabilityMatrix`: «satisfy» bloc/part + «verify» test-case, couverture exacte des deux liens, colonnes derive/allocate/refine, IDs d’impact et export CSV protégé contre les formules tableur; test unitaire couvre liens, couverture 50 % sur un modèle 1/2 et quoting CSV. Pas encore une vraie vue d’impact interactive ni une relation `verify` validée par la sémantique SysML complète. |
| 5. Simulation et unités | **PARTIEL** | Le labo exécute des calculs analytiques identifiés et journalisés; les graphes STM/ACT ne sont pas exécutés pas à pas. Pas de solveur paramétrique général avec unités et courbes. |
| 6. Diagrammes SysML 1.x | **PARTIEL** | Le registre expose BDD, IBD, REQ, PAR, ACT, SEQ, STM, UC et classe UML. Pas de diagramme Package, ELK dans Worker, contrôle exhaustif des connexions, alignement/copie/collage/sélection multiple. Mini-map React Flow présente dans la vue de canvas, sans test navigateur dédié. |
| 7. Modèles portail, bras robotisé, freinage | **NON FAIT** | Aucun catalogue de modèles complet prouvé par validation et simulation. |
| 8. Échanges et rapport | **PARTIEL** | JSON validé par Zod, projection PlantUML exportable. Pas d’import PlantUML, PDF/HTML diagrammes+matrice, ni ReqIF/XMI; ces formats ne sont pas proposés comme actifs. |
| 9. Persistance et révisions | **PARTIEL** | IndexedDB avec repli localStorage et snapshots dans le modèle. Pas de noms/restauration/comparaison d’instantanés ni sync Supabase. Le libellé visible de persistance indique maintenant IndexedDB + repli localStorage. |
| 10. Copilote typé et réversible | **NON FAIT** | Le faux panneau UI a été retiré; pas de registre d’outils, diff typé Zod, commandes d’application, endpoint sécurisé ou pipeline DOMPurify pour cette app. |
| 11. Fil numérique SysML ↔ solides ↔ SI-CAD | **NON FAIT** | Aucun identifiant stable ni surbrillance croisée démontrés dans Advanced. |
| 12. Collaboration temps réel | **NON VÉRIFIÉ** | Aucun test opérationnel multi-session n’a été exécuté pour cette mission. |
| 13. Tests unitaires, E2E, crawler, Lighthouse, axe | **PARTIEL** | Tests unitaires existants et nouveaux tests de régression; aucun parcours Playwright, crawler de boutons, rapport Lighthouse ou axe exécuté pour cette mission. |

## Résultat visuel Dr Doom (tranche courante)

La pièce jointe utilisateur est une image portrait (335 × 597). La composition architecturale a été tournée de 90° dans le sens antihoraire vers un JPEG paysage (597 × 335), pour que le sol reste en bas et le vitrail en haut. Sur téléphone portrait, l’image paysage est affichée entière au centre avec un remplissage flou derrière; à partir du breakpoint `sm`, elle couvre la fenêtre. Un test lit les dimensions JPEG et protège le sens paysage. Ceci prouve l’orientation de l’asset et les classes de rendu; **cela ne remplace pas une capture navigateur après déploiement**.

## Preuves à obtenir / suite

- Lancer tests ciblés, suite complète, typecheck, build CI et `git diff --check` après les changements.
- Vérifier le rendu dans un vrai viewport portrait et paysage sur preview; jusqu’à cette capture, le rendu réel est **NON VÉRIFIÉ**.
- Compléter la migration en adaptant les composants sélectionnés au schéma commun, puis exécuter des tests d’import/version/migration avant de retirer l’ancien code.
- Implémenter les règles/Worker, matrice/CSV, simulateurs, modèles validés et rapport avant d’annoncer la conformité de la mission.
- Le statut du déploiement Vercel et l’alias principal devra être contrôlé séparément; un déploiement READY ou PROMOTED n’est pas une preuve visuelle.
