# SI-Spark — plan d’amélioration Phases 2 à 5

Périmètre constant : page et composants SI-Spark uniquement, sans refonte du thème ni modification des autres ateliers. Toute conclusion générée reste une proposition à faire relire; les schémas ne valent pas certification.

## Phase 2 — Audit mécanique déterministe et revue humaine

**Tranche en cours.** Ajouter un contrôle local reproductible sur les artefacts SI-Spark : bâti unique S0, connectivité du graphe, hypothèses de liaisons et statut mobilité/hyperstatisme calculé par le moteur existant. Produire des `AmbiguityFlag` visibles dans la vue Structure et conserver leur statut dans l’artefact transmis à l’Atelier. Ne jamais transformer un avertissement en validation automatique.

Critères : tests des défauts déterministes et de l’idempotence; zéro requête fournisseur pour l’audit; les sorties IA et locales portent les mêmes flags; la revue humaine reste explicite.

## Phase 3 — Contrats multi-agents bornés

À réaliser après la Phase 2 : décomposer chaque demande cinématique en étapes d’extraction, proposition topologique, revue contradictoire et normalisation; imposer un contrat JSON/Zod par sortie d’étape; transmettre aux agents suivants seulement des données structurées et bornées; exposer les désaccords sous forme de flags plutôt que les résoudre par vote opaque. Réutiliser le pipeline SI-Spark existant et ne pas appeler plusieurs fois un provider payant automatiquement.

Critères : tests unitaires et simulés sur les désaccords, limites de payload/temps et annulation; aucun appel externe en mode local; secrets et BYOK inchangés.

## Phase 4 — Rendu et exports déterministes

À réaliser après la Phase 3 : stabiliser le SVG depuis le graphe validé (layout cohérent, étiquettes lisibles, données inconnues marquées comme telles), fournir des tests de structure SVG et des cas de mécanismes de référence; conserver les dimensions et unités fournies sans fabriquer de mesures. Les ajustements restent dans SI-Spark et n’altèrent pas le style général de production.

Critères : mêmes données → mêmes primitives SVG hors métadonnées de date; tests de géométrie/topologie; export ouvrable et avertissement inclus lorsque des hypothèses restent ouvertes.

## Phase 5 — Référence 3D, gratuite seulement

À réaliser après validation des phases précédentes : évaluer d’abord une référence locale/embarquée librement licenciée et légère. Pas d’API 3D payante, de crédits cachés, d’upload distant ou de service facturé. Si aucune source gratuite et compatible n’est vérifiée, laisser la fonctionnalité désactivée et indiquer clairement qu’aucune Référence 3D n’est disponible.

Critères : licence et coûts vérifiés, aucun service distant impliqué par défaut, opt-in explicite, sécurité des uploads, tests d’absence de ressource gratuite.

## Séquencement

Ne pas lancer la Phase 3 avant que le validateur Phase 2 soit testé et visible; ne pas faire dépendre le rendu déterministe Phase 4 d’une sortie IA non validée; conserver le choix « gratuit uniquement » pour toute référence 3D. Aucun crédit Arena n’est utilisé par Auto et aucune clé n’est requise pour l’audit local.

## État des journaux Vercel communiqués

Le déploiement de la Phase 1 sur `main` a été confirmé `READY` et l’alias `https://cinematics-industies.vercel.app` est assigné. Les lignes « Build Completed » et « Deployment completed » sont des succès; les autres éléments sont des avertissements, pas des erreurs bloquant le déploiement.

- Le message de financement npm est informatif.
- Les scripts d’installation non approuvés sont bloqués par la politique npm. Je ne les ai pas tous autorisés en bloc : le build Vercel a réussi, et autoriser des scripts tiers n’est pas nécessaire pour faire disparaître un avertissement non bloquant.
- L’audit initial affichait 5 vulnérabilités. Les correctifs de portée semver sûre ont forcé DOMPurify 3.5.1 pour Monaco et minimatch 11.0.12 pour Nx; il reste **une vulnérabilité faible de KaTeX**. La correction proposée par npm exige KaTeX 0.19.1, hors plage semver retenue; je ne l’ai pas imposée sans tests de compatibilité.
- Vite/Rollup signale des annotations de commentaires dans Zod, qui sont retirées du bundle, ainsi qu’un import dynamique/statique du panneau routeur. Le build reste terminé; ces messages ne signalent pas un échec d’exécution.
- `Unknown env config "cache-dir"` provient d’un paramètre npm fourni à l’environnement Vercel, absent de la configuration suivie du dépôt. Je n’ai pas masqué globalement les avertissements pour le faire disparaître.

