# Décisions d'architecture — SI-STUDIO

## SysML Advanced et piles existantes

**Décision (sélection de la pile cible, migration non terminée) :** conserver `src/apps/sysml-advanced` comme shell d'entrée de l'atelier Advanced, et faire de `src/engines/sysml` le moteur SysML cible. Réutiliser les composants de diagramme/matrice/inspection existants à l'intérieur de ce shell. Garder `src/sysml` comme adaptateur/import de données uniquement jusqu'à ce que la migration soit couverte par des tests. Ne supprimer aucune pile pour l'instant.

**Éléments observés :**
- `src/engines/sysml` contient 13 fichiers et environ 11 964 lignes parmi les composants/engines recensés; il comprend notamment `SysMLUnifiedCanvas`, `SysMLTraceMatrix`, `SysMLParametricCanvas`, séquence, palette, inspector, layout ELK et store.
- `src/apps/sysml-advanced` contient le shell de 548 lignes, un modèle Zod de 297 lignes, les calculs et un labo physique; son stockage de projet existant est localStorage.
- `src/sysml` contient aussi `SysMLWorkspaceHub` (2 205 lignes), `SysMLFullDiagramStudio` (1 839 lignes), et un adaptateur de modèle (512 lignes), créant un troisième chemin UI qui ne doit pas devenir un second modèle canonique.
- `src/App.tsx` monte actuellement `SysMLAdvancedApp` et `SysMLWorkspaceHub` sur des chemins distincts; cette décision ne prétend pas les avoir déjà fusionnés.

**Pourquoi :** les moteurs de `src/engines/sysml` couvrent le plus grand ensemble de fonctions SysML réutilisables (matrice, paramètres, éditeur canvas, séquence, inspection et layout). Le shell Advanced fournit un point d'intégration et possède déjà un schéma/import de projet. Un remplacement immédiat risquerait de perdre les données locales et les fonctions utilisateurs.

**Séquence de migration requise :** tests de conversion bidirectionnelle pour les données localStorage, importer les modèles avancés vers le store cible avec identifiants stables, câbler les composants un à un, exécuter les tests d'intégration et seulement ensuite désactiver les anciennes routes. Aucune suppression n'est autorisée avant ces critères.

## Médias d'introduction

Les vidéos présentes sont `MMM.mp4`, `MMM-mobile.mp4` et `MMM-poster.jpg`. Comme les assets `intro.v1.1080.mp4`, `intro.v1.720.mp4` et `poster.v1.jpg` annoncés ne sont pas dans le checkout, la config utilise les médias disponibles avec un token de version d'URL (`?v=1`) et un fallback vers l'autre résolution. Cela évite les 404 garantis au démarrage; remplacer les sources par les masters versionnés quand ils seront déposés et contrôlés.

## Opérations IA et données sensibles

Les clés restent en variables d'environnement côté serveur ou en BYOK transitoire; les routes de santé publient uniquement les booléens de présence. Aucun fournisseur Arena n'est ajouté au routage automatique. Les opérations distantes annulées ne doivent pas déclencher de failover silencieux.

## ADR-ENG-001 — Garder le runtime racine et composer une workbench React (PROPOSÉ, en attente de validation)

**Contexte :** le site actif est une SPA React/TypeScript/Vite avec API Express sur Vercel. Plusieurs ateliers utiles y sont déjà intégrés; le dépôt comprend un portail Next indépendant qui n'est pas établi comme runtime racine. Monaco, Three.js, React Flow, Zod, Zustand et des Web Workers existent déjà. Une migration complète de framework ou une importation de VS Code ajouterait un second système d'exécution et des risques sans preuve de bénéfice pour la cible.

**Proposition :** garder React + Vite + Express/Vercel dans la phase de réforme; construire le shell workbench comme composition de domaines React; utiliser Monaco comme éditeur embarqué. Ne pas reprendre la marque, l'interface propriétaire, le Marketplace Microsoft ou du code de `microsoft/vscode`. Utiliser des APIs internes à contributions déclaratives et des formats compatibles uniquement après vérification licence/compatibilité.

**Conséquences positives :** réutilise navigation et kernels de calcul présents; permet des changements incrémentaux/rollback; garde les workers et deep links dans leur contexte actuel; évite de créer un service persistant avant besoin établi.

**Conséquences négatives/risques :** exige de construire explorer, tabs/groupes, command registry, panneaux, settings et extensions; Monaco ne fournit pas à lui seul ces services. Vite SPA n'offre pas le routage SSR/SEO d'un App Router. Un kernel B-Rep/STEP, GitHub OAuth et un terminal véritable restent des décisions séparées avec coût/sécurité.

**Alternatives non retenues pour le moment :** (1) bascule monolithique vers Next.js; (2) iframe code-server/OpenVSCode Server sur un service persistant; (3) installation immédiate d'Open VSX; (4) shell local ou terminal arbitraire. Les réexaminer sur spike chiffré, threat model, licence, preview, tests de rollback et validation propriétaire.

**Gate d'acceptation :** le propriétaire valide explicitement l'architecture proposée et décide des questions de coût/credentials dans Linear `COR-18` avant de mettre M1 en cours. Cette ADR n'autorise aucun changement Vercel/production, nouvel abonnement ou secret.
