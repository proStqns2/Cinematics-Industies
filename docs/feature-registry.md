# Registre des fonctionnalités SI-STUDIO

État vérifié dans le dépôt au 5 décembre 2026. « Partiel » signifie qu'une portion est implémentée mais que l'acceptation complète demandée n'est pas prouvée. Une ligne non vérifiée n'est jamais présentée comme opérationnelle de bout en bout.

| Fonctionnalité | Statut | Preuve / portée vérifiée | Limite ou raison |
|---|---|---|---|
| Intro vidéo d'accueil | Partiel | Résolution vers les médias présents, fallback, progression, démarrage borné et contrôles présents au code; tests `tests/developer-intro.test.mjs` | Pas de mesures navigateur en production. Les masters `intro.v1.*` fournis dans la demande ne sont pas présents; l'intro utilise MMM existant |
| Résolution déterministe des opérations mécaniques | Réel | Solveurs Express, solveur de boucle, catalogue ISO 3952 et suites V6/worker passent | Les mécanismes paramétrés demandés ne sont pas tous implémentés ni testés |
| SI-Spark : fournisseur et statut de configuration | Partiel | `/api/v1/health` donne un booléen `keyPresent`, sans clé; routage LLM, annulation et tests V8 | Une clé présente ne prouve pas que le fournisseur est joignable. Parcours utilisateur et production non vérifiés |
| SI-Spark : tâches Slides, Vidéo, Playbook, Webpage | Désactivé / expliqué selon le fournisseur | Les capacités dépendent des générateurs et de fournisseurs configurés; l'API n'invente pas de vidéo | Exports PPTX/PDF et production réelle de ces tâches non vérifiés; ne pas promettre de média absent |
| Arena comme fournisseur LLM | Désactivé par défaut / explicite | Routage explicite et tests garantissant l'absence de sélection Auto | Capacités vision/JSON et documentation Arena officielle non vérifiées pour cette session; aucune activation implicite |
| OpsKernel | Partiel | Ordonnanceur, dédoublonnage, progression, retry, annulation, panneau diagnostique et tests dédiés | Toutes les opérations lourdes demandées ne sont pas migrées; cache IndexedDB et circuit breaker fournisseur ne sont pas établis comme complets |
| Multi-Work distant | Désactivé / état local expliqué | Les badges ne confondent pas BroadcastChannel local et présence distante; politique de jetons/rooms testée | Pas de test entre deux appareils; connectivité Realtime du projet non établie (`db_connected=false` dans le diagnostic consulté) |
| SysML Advanced | Partiel | Modèle Zod, vues, historique, stockage navigateur, export et validations de base sont présents | Matrice/coverage, validation complète, simulation multi-états, persistance cloud et migration canonique non vérifiées |
| IDE Pro 3D | Partiel | Transpileur sans `eval`, sous-ensemble C# et exports couverts par tests V10 | Qualité complète des diagnostics Monaco, worker isolé, sliders paramétriques et exports dans navigateur non vérifiés |
| Visionneuse / génération 3D par IA | Partiel | Noyau CAD, SI-CAD, workers et passerelle HF existent; tests de quelques opérations disponibles | La chaîne complète schéma→solides animés→GLB et vision→maillage n'est pas attestée; aucun lien cinématique n'est inféré du maillage |
| Boutons et actions de toutes les pages | Non vérifié | Aucun registre exhaustif généré depuis le DOM et aucun parcours Playwright « zéro bouton mort » n'a été exécuté | Audit navigateur exhaustif à réaliser; l'absence de test n'est pas assimilée à un succès |
| Lighthouse et Core Web Vitals | Non vérifié | Le build et la CI valident compilation et tests automatisés | Aucun LCP/INP/CLS ni score Lighthouse mesuré; aucun gain de performance chiffré annoncé |

Les statuts portent sur le code et les tests nommés, et non sur une garantie de disponibilité en production. Pour le détail page par page, voir [`site-total-functional-audit.md`](./site-total-functional-audit.md).
