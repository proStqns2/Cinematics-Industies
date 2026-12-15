# Engineering workbench — contrat de workspace v1

Statut: implémentation M1.1 en cours; ce document ne prétend pas que la workbench UI, l’auto-save IndexedDB ou un parcours navigateur sont livrés.

## Principes

- `WorkbenchWorkspace` est l’enveloppe de travail, pas un remplacement des modèles métier SI-CAD, SysML, SimLab ou SI-Systems. Ceux-ci restent des ressources opaques versionnées par leur modèle propriétaire.
- Le workspace et ses fichiers sont JSON validés par Zod. Pas d’exécution de commandes arbitraires, pas de chemins système, et limites explicites de volume.
- Les IDs de workspace, fichier, onglet/groupe et ressource sont des identifiants stables. La migration v0 utilise `legacy-file:<workspace>:<path>` de façon déterministe; elle n’écrase ni ne supprime l’ancienne sauvegarde.
- Les commandes de workspace sont versionnées, structurées et appliquées transactionnellement. Un lot invalide ne change rien; chaque transaction possède des `operationId` uniques. Undo/redo restaure des snapshots validés.
- Persistance locale IndexedDB, stockage cloud/Supabase, Git local virtuel et synchronisation ne sont pas introduits par ce contrat. Toute connexion cloud reste derrière l’audit RLS/validation distincte.

## Format

`src/core/workbench/workspaceSchema.ts` définit `WorkbenchWorkspace` schemaVersion `1`, ses fichiers (`id`, chemin relatif, langage, contenu borné, revision), groupes d’onglets, ressources métier et préférences. Les limites actuelles: 2 000 fichiers, 1 MB par fichier, 8 MB sérialisés, 256 ressources, 16 groupes. Le validateur vérifie IDs/chemins uniques, références d’onglets, active group et sérialisation JSON.

`src/core/workbench/workspaceCommands.ts` définit le protocole v1: `ADD_FILE`, `DELETE_FILE`, `UPDATE_FILE`, `SET_ACTIVE_FILE`, `SET_ACTIVE_GROUP`; pas de commandes shell ou d’accès arbitraire. Le manager maintient un historique en mémoire (100 étapes par défaut); ce n’est pas un journal durable.

## Migration

- `migrateWorkbenchV0` enveloppe une fixture path-based en conservant contenu et chemin, infère le langage en fallback et fixe l’ID de fichier déterministement.
- `migrateLegacyMechaProject` enveloppe un projet Mecha existant comme ressource v1 sans transformer ses snapshots métier.
- Fixture: `tests/fixtures/workbench-v0.json`.
- Toute nouvelle version devra ajouter une migration explicite et un test round-trip; ne pas assouplir silencieusement la version attendue.

## Limites / étapes à venir

Aucune intégration React/Monaco, sauvegarde durable IndexedDB, reprise après rechargement, import/export utilisateur, ou preuve navigateur n’est incluse ici. Les types de langage décrivent la coloration/édition uniquement; ils ne promettent pas un runtime. Ces capacités restent `NON FAIT` jusqu’à implémentation et preuve dédiée.
