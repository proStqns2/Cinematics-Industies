# G0 — Audit factuel de la page SysML Advanced

**Portée :** lecture statique des sources du dépôt; aucun navigateur, test, build, appel API ou déploiement n’a été exécuté. Le document indique ce que le code implémente; ce n’est pas une observation utilisateur d’un parcours réellement fonctionnel.

## Ce que le code implémente

- Route/navigation lazy-load `SysMLAdvancedApp`; zones Project/MagicGrid, SysML Modeling, UML, Requirements/Traceability, Physics/Parametric Lab et Interoperability/Reports.
- Modèle canonique Zod v1 : packages, éléments et liens sémantiques avec UUID, vues/positions, analyses, jobs d’analyse et instantanés. Éléments existants : block, part, port, requirement, function, use case, activity, state, value property, constraint, test case, failure mode, hazard, UML class; relations dont satisfy/verify/derive/allocate/refine/trace, composition, connector et control/object flow.
- Création de projet blank et gabarit MagicGrid, duplication, archivage, suppression; création/édition/suppression d’éléments, connexions et propriétés; diagrammes React Flow; interactions Undo/Redo, recherche/filtre, sélection d’un élément, snapshots et journal local.
- Persistance navigateur IndexedDB avec migration depuis localStorage et repli localStorage; autosave asynchrone best-effort. Pas de synchro cloud visible dans cette app.
- Export JSON canonique, import JSON validé par le schéma, export projection PlantUML en lecture seule et export de matrice de traçabilité CSV.
- Matrice : calcul de couverture des relations satisfy/verify et colonnes de relations complémentaires; c’est une projection directe, pas un solveur sémantique SysML complet ni une analyse d’impact interactive complète.
- Labo de calculs déterministes locaux : expression paramétrique limitée; estimation thermique adiabatique à un nœud; analytique aérodynamique; contrainte axiale / facteur de sécurité; estimation de mobilité Grübler–Kutzbach. Certaines valeurs produisent un verdict de seuil. Les entrées, équations, sorties et logs sont persistés au projet, et une exigence peut être choisie pour le record. Le code affiche lui-même l’avertissement : ce ne sont ni CFD, FEA, fUML, ni une simulation réseau thermique.

## Limites explicitement affichées ou confirmées dans le code

- PlantUML est uniquement généré en projection textuelle; parsing bidirectionnel, ReqIF/XMI et mappings ne sont pas implémentés (message affiché dans l’onglet d’interopérabilité).
- Données locales au navigateur; pas de persistance cloud/collaboration démontrée pour cette app.
- Pas de Requirements → DesignPlan → pièces et assemblage 3D, génération de géométrie, solveur collision, vérification de mécanisme par animation, export MPD/GLB/STEP ou exécution LDraw intégrée dans ce module.
- Pas de worker de validation exhaustif, formalisme complet SysML, unités dimensionnelles vérifiées de bout en bout, solveur paramétrique général, solveur physique multiphysique, historique comparé/restaurable, import PlantUML, rapport PDF/HTML, copilote typé réversible ni Digital Thread avec solids/SI-CAD démontré.
- Les snapshots comptent éléments/relations et sérialisent semantic/views; aucune comparaison/restauration UI identifiée dans l’audit.
- Le composant dessine un empty state initial (« Aucun diagramme de démonstration n’a été chargé »); cela ne doit pas être présenté comme un exemple de conception déjà validé.
- Aucun résultat d’exécution, taux de réussite, latence ou preuve visuelle n’a été produit lors de l’audit.

## Classification honnête de maturité

| Élément | Statut constaté par le code | Ce qui ne peut pas être conclu |
|---|---|---|
| Modèle sémantique SysML Advanced et édition de base | Implémentation présente | Fonctionnement réel dans le navigateur non vérifié ici; conformité standard complète non démontrée. |
| Autosave local, import/export JSON, export PlantUML | Code présent | Pas de test navigateur/export réellement téléchargé dans cette mission. |
| Trace matrix/CSV | Code et calculs locaux présents | Pas de vérification sémantique complète ni de preuve de qualité dans un walkthrough. |
| Physics lab | Estimateurs analytiques simples en code | Pas de résultat testé cette session; ne pas dire « simulation physique certifiée ». |
| ReqIF/XMI, PlantUML import, cloud sync, vrai solveur 3D, MPD/GLB/STEP, simulation complète | Explicitement absent ou non repéré dans le module | Ne pas vendre comme disponible; à traiter comme hors périmètre ou « coming later », pas comme une capacité fonctionnelle. |
| Browser/QA/deployment | Non exécuté | Aucune affirmation de parcours validé ou de disponibilité déployée. |

**Conclusion produit :** la page est une base locale de modélisation sémantique SysML et d’estimateurs analytiques, pas un atelier d’assemblage génératif. Une future migration doit garder la traçabilité utile sans suggérer que les visualisations SysML sont le centre du produit, et sans présenter des capacités futures comme existantes.
