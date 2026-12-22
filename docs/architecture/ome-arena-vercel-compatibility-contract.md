# OME Arena AI + Vercel — contrat de compatibilité et plan d’audit

**Statut : audit du dépôt et garde-fous documentés; aucune transformation de backend ou de base de données n’est autorisée par ce document.**
**Branche auditée :** `arena/49fa6515-cinematics-industies`; révision locale `f90c609` au moment de l’audit.
**Cible frontend principale :** projet Vercel existant, conservé.
**Portée de preuve :** sources, manifests, scripts, workflows et configurations disponibles dans le dépôt. Ce document ne prétend pas inspecter les composants internes non exposés d’Ome Arena AI ni les réglages privés de la console Vercel.

## 1. Règles non négociables

1. Le dépôt doit rester une application standard et lisible par l’environnement de développement assisté : Node.js, npm, `package-lock.json`, TypeScript/ESM, scripts npm explicites. Pas de générateur propriétaire, de nouvelle toolchain ou de refonte globale.
2. Ome Arena AI et ses capacités d’édition/génération ne sont pas remplacés. Chaque lot doit inspecter les fichiers listés dans son ticket avant édition, limiter son diff, fournir les tests et laisser un point de retour arrière Git.
3. Vercel reste le chemin frontend et Preview/Production canonique. La racine Vite, le projet Vercel, les alias, les rewrites `/api/*`, les variables, le build et le comportement Production ne sont pas migrés vers Netlify ou vers Next.js sans approbation explicite.
4. Le Vercel Function est un runtime limité : l’API actuelle est configurée à 30 secondes. Pas de processus persistant, de worker permanent, de WebSocket arbitraire, de Docker ou de job non borné dans une Function.
5. Aucune base, Redis, queue, stockage objet, service Python, WASM ou fournisseur n’est ajouté parce qu’il figure dans une architecture cible. D’abord une mesure, un cas d’usage, une décision de coût/exploitation et un test de compatibilité.
6. Les réponses et schémas API restent compatibles. Toute évolution est additive jusqu’à validation des consommateurs et du déploiement Preview.
7. Aucun changement de schéma Supabase avant inventaire des tables/policies réelles, sauvegarde et migration testée sur une base isolée.
8. Les secrets ne sont jamais demandés dans la conversation, écrits dans le dépôt, passés au frontend Vite ou imprimés dans les logs.

## 2. Audit réel du chemin applicatif

### Capacités observées dans le dépôt

| Zone | Évidence vérifiée | Conséquence de compatibilité |
| --- | --- | --- |
| Frontend servi | `index.html` → `src/main.tsx` → `src/App.tsx`; React 19, TypeScript, Vite 6; ateliers paresseux dans `src/App.tsx` | Préserver l’entrée Vite, la navigation, les noms d’ateliers et les imports workers; aucun changement de framework racine dans un petit lot de backend. |
| Dépendances/build | `package.json`, `package-lock.json`; `npm ci`; `npm run typecheck`; `npm run build`; contrôle `postbuild` | Toute dépendance passe par `npm install`/lockfile; toute modification garde des scripts reproductibles et évite les téléchargements dynamiques opaques en CI. |
| Orchestration | Nx (`nx.json`, `project.json`) détecte sept projets : `si-studio-web`, API, Python, WASM et autres | Nx est déjà dans le dépôt, mais la commande Vercel active est `npm run build`, pas une orchestration Nx à introduire implicitement. Vérifier le graphe avant chaque déplacement de projet. |
| API Vercel | `vercel.json` conserve Vite/`dist`, rewrites `/api/v1/*`; `api/v1/index.mjs` adapte `createExpressApp()`; durée Function 30 s | Garder les contrats et routes; les opérations dépassant les limites doivent être déportées seulement après contrat job/API et infra choisie. |
| API Express | `src/server/expressServer.mjs`, middleware sécurité, routes Express 5 et schémas Zod; l’API locale réutilise la même factory | Réutiliser la même implémentation plutôt que créer un second backend parallèle. Tester séparément le handler Vercel réel : les tests Node locaux ne prouvent pas l’adaptateur plateforme. |
| API exposée | `src/server/routes/v1ExpressRouter.mjs` comprend health/providers, solveurs, validation SysML, projets, collaboration/SSE, routage IA et relais de modèles | Faire l’inventaire par endpoint, charge et durée. Les solveurs synchrones bornés ne justifient pas automatiquement Redis ou un worker distant. |
| Workers navigateur | `src/workers/*`, `src/services/workerPool.ts`, Comlink et workers CAD/kinématique existent déjà | Garder ces workers pour calcul interactif local; éviter de les confondre avec des workers serveur durables. Mesurer leur réutilisation avant toute nouvelle abstraction. |
| Supabase | `src/lib/supabaseClient.ts`, `src/engine/supabaseWorkspace.ts`, `src/server/middleware/supabaseUser.mjs`; variables publiques `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`/`VITE_SUPABASE_PUBLISHABLE_KEY`; serveur lit `SUPABASE_URL` ou `VITE_SUPABASE_URL` | Les clés `VITE_*` sont destinées au navigateur et publiques. Les secrets serveur restent sans préfixe `VITE_`. Ne pas dupliquer Supabase Auth/Postgres avec un nouvel ORM sans preuve. |
| Persistance/migrations | `src/server/schema.sql` existe; les appels workspace consultent plusieurs tables et RLS; aucun dossier versionné `supabase/migrations/` n’a été trouvé pendant cet audit | L’état cloud réel n’est pas prouvé par le SQL local. Avant migration : export schéma + policies, sauvegarde, staging isolé, tests utilisateur A/B et plan de restauration. Aucun SQL changé ici. |
| Services optionnels | Next portal imbriqué, FastAPI scientifique, WASM/Rust, Spark/Redis Compose et Worker Cloudflare sont présents dans des répertoires différents | Leur présence n’atteste ni connexion au chemin Vercel, ni disponibilité, ni déploiement. Un service devient actif seulement avec adresse gérée, healthcheck, identité service-à-service et test d’intégration. |
| CI | `.github/workflows/verify.yml` utilise Node 22, `npm ci`, `test:all`, build, Playwright et Lighthouse; un workflow Preview cible Vercel protégé | Conserver ces commandes comme contrat principal pour le travail agentique. Les tests end-to-end Preview requièrent les secrets Actions déjà configurés; ne pas remplacer cette barrière par un bypass en code. |
| Node runtime | CI et `netlify.toml` ciblent Node 22; la configuration de projet Vercel retournée par l’intégration dans une inspection antérieure indiquait Node 26.x; `package.json` n’a pas de `engines` | **Écart ouvert :** aligner le runtime Vercel/CI après vérification de la console et d’un build Preview. Node 22 local dans cette session a passé typecheck/build; cela ne prouve pas la parité Node 26. |

### Ce qui n’a pas été prouvé

- Les mécanismes internes d’Ome Arena AI (scanner de dépôt, quotas, politiques d’installation, intégration exacte UI/build) ne sont pas inspectables à partir du dépôt. Le contrat ci-dessus s’appuie sur les interfaces standard présentes; la confirmation de l’ouverture, édition et génération dans l’interface doit être faite par une session utilisateur/Ome Arena, pas revendiquée comme test réussi.
- Le Preview Vercel du commit `f90c609` n’a pas été certifié par un test navigateur au moment de cet audit. Un build local réussi ne démontre pas l’état de l’alias ou le succès d’un déploiement Vercel.
- Aucun déploiement réel Netlify, service scientifique, worker externe, file durable ou migration de base n’a été validé par ce lot. Netlify reste au mieux une cible secondaire de test; Vercel demeure canonique.
- L’authentification/autorisation serveur de chaque endpoint, les variables réellement configurées dans chaque environnement et le schéma cloud Supabase ne sont pas établis par les seuls fichiers locaux.

## 3. Topologie cible conditionnelle — conserver le chemin Vercel

```text
Ome Arena AI (édition/génération du dépôt Git existant)
             │ commit / Preview
             ▼
Vercel — projet existant, URL et alias conservés
  ├─ Vite/React statique (dist/) + SPA
  └─ API Functions légères, mêmes routes versionnées
       ├─ auth/validation/CRUD court et autorisé
       ├─ orchestration courte IA si durée et taille conformes
       └─ soumission/status d’un job externe si calcul lourd prouvé
             ├─ Supabase existant (Auth/Postgres/RLS) — pas de migration implicite
             ├─ service durable indépendant — seulement pour tâche qui dépasse Function
             └─ stockage/queue — uniquement si besoin de reprise/volume établi

Workers navigateur existants : calcul interactif et latence locale.
FastAPI/Redis/Spark/WASM existants : candidats, pas services de production confirmés.
```

**Principe de choix minimal :** rester dans Vercel Functions pour les requêtes courtes; garder un calcul interactif dans les Web Workers navigateur lorsque cela satisfait l’expérience; n’externaliser qu’un job mesuré qui ne respecte pas la durée, la mémoire, l’upload ou le besoin de reprise du runtime serverless. Choisir le service et la queue après benchmark, contraintes de données, coût, support de build par le workflow agentique et test réseau sécurisé. Une file Redis n’est pas obligatoire si une plateforme de jobs gérée existante suffit.

## 4. Paquets de travail — petits, vérifiables, réversibles

Chaque ticket commence par `git status`, lecture des fichiers listés, recherche d’usages et tests actuels. L’agent doit rendre un plan de diff avant toute modification de données ou de routage. Un paquet = un objectif = un commit; aucune réécriture massive.

### C0 — compatibilité de build et Preview (premier paquet recommandé)

- **Inspecter :** `package.json`, `package-lock.json`, `tsconfig*.json`, `vite.config.ts`, `vercel.json`, `api/v1/index.mjs`, `.github/workflows/verify.yml`, `.github/workflows/preview-browser.yml`, `scripts/check-initial-bundle-budget.mjs`.
- **Modifier :** aucune variable de projet Vercel sans approbation; si l’écart runtime est confirmé, coordonner `package.json` (`engines` seulement si pertinent), CI Node et le réglage Vercel dans un changement isolé.
- **Dépendance :** aucune.
- **Environnement :** répertorier par nom uniquement `VITE_*`, `SUPABASE_URL`, `GEMINI_API_KEY`, `SI_STUDIO_API_TOKEN`, `CORS_ORIGIN`, `PYSPARK_ENGINE_URL`, `ROOM_TOKEN_SECRET`, `ROOM_ALLOWED_ORIGINS`; ne jamais imprimer leurs valeurs. Ne pas copier les secrets de Preview vers Production automatiquement.
- **Base :** aucune migration.
- **Tests :** `npm ci`; `npm run typecheck`; `npm run test:all`; `npm run build`; Playwright sur Preview protégé; vérifier alias et deep links Vercel.
- **Attendu :** Node/runtime enregistré, build local et CI cohérents; Preview `READY`; routes home, `/si-cad`, `/sysml-advanced`, `/si-systems` et health répondent; workflow de test browser prouve son succès.
- **Retour :** annuler uniquement le changement runtime/config par commit inverse ou restaurer le réglage antérieur; ne pas toucher au domaine/alias Production.

### C1 — contrat d’API et Function Vercel

- **Inspecter :** `api/v1/index.mjs`, `src/server/expressServer.mjs`, `src/server/middleware/security.mjs`, `src/server/routes/v1ExpressRouter.mjs`, routes spécialisées, tests Express/Vercel, tous les appelants `fetch('/api...')` et `vercel.json`.
- **Modifier :** au plus un groupe de routes; privilégier schéma Zod et tests de contrat versionnés. Ne pas monter une deuxième API dans le portail Next.
- **Dépendance :** aucune sans ADR et vérification `npm ci` sous Node supporté.
- **Environnement :** lister les variables de ce groupe; séparer variables publiques et secrets; définir pour chaque environnement Vercel, ne pas lire les valeurs secrètes dans les logs.
- **Base :** aucune pour ce paquet.
- **Tests :** tests unitaires/contrat, payload invalide, 401/403 si protégé, limites de taille, test HTTP local, puis même route sur Preview Vercel.
- **Attendu :** pas de changement breaking; mêmes status/body pour consommateurs existants; Function dans sa durée configurée; aucun secret renvoyé.
- **Retour :** désactiver le nouveau comportement par flag serveur ou revert du paquet; conserver anciennes routes/réponses jusqu’à retrait séparé.

### C2 — preuve de performance et choix du calcul

- **Inspecter :** `src/services/workerPool.ts`, workers appelés par chaque parcours, `src/engine/*` concerné, mesures M0/M1, assets et traces Playwright de Preview.
- **Modifier :** un calcul / un atelier à la fois, après baseline de données reproductible; ne pas déplacer tout un atelier ou le schéma projet.
- **Dépendance :** aucune par défaut; WASM, Redis ou SDK de queue seulement après comparatif mesuré et ADR approuvé.
- **Environnement :** seulement endpoint worker + jeton service si un prototype externe est approuvé; les clés restent côté serveur.
- **Base :** aucune au POC de calcul; le contrat de résultat doit être versionné avant toute persistance.
- **Tests :** parité résultat avec fixtures, annulation, retry/idempotence, timeout/disponibilité, mémoire, latence p50/p95, test navigateur et fallback local.
- **Attendu :** preuve chiffrée d’un bénéfice et d’absence de régression; si aucun gain, garder le Worker navigateur existant.
- **Retour :** feature flag par capacité; garder ancien solveur comme fallback jusqu’à parité; revert limité au module modifié.

### C3 — migration Supabase (bloquée jusqu’aux prérequis)

- **Inspecter :** `src/server/schema.sql`, tous les appels tables dans `src/engine/supabaseWorkspace.ts` et `src/server`, politiques RLS, migrations réelles exportées du projet, sauvegarde et dépendances UI.
- **Modifier :** migrations SQL séquencées dans un dossier versionné (choix du chemin après inventaire; ne pas créer de système parallèle), changements expand/contract et compatibilité lecteur/écrivain.
- **Dépendance :** aucune ORM nouvelle sans décision explicite.
- **Environnement :** URL/clé publique en configuration `VITE_*`; clés service-role uniquement serveur, jamais `VITE_*`; staging distinct de Production.
- **Base :** backup vérifiable; appliquer en staging; contrôler counts/contraintes/RLS; essai utilisateur propriétaire et non-propriétaire; export et restore testés avant production.
- **Tests :** migration up/down ou procédure de restauration documentée, tests RLS cross-tenant, CRUD/offline/reconnect, données existantes et absence de perte.
- **Attendu :** aucune table/policy supprimée avant preuve consommateurs migrés; données conservées et accès prouvé.
- **Retour :** restauration staging/backup et garder lecteur ancien; rollback DB destructif interdit sans plan testé.

### C4 — worker durable, uniquement après preuve de dépassement Function

- **Inspecter :** durée CPU/réseau/stockage réelle de la tâche, limites de Function configurées, sources de vérité du projet et services présents (`services/scientific-fastapi`, `services/distributed-compute`, `workers/si-spark-collab`).
- **Modifier :** contrat `jobId`, `ownerId`, `projectId`, `schemaVersion`, progression, résultat/erreur, annulation, idempotence et TTL; Function Vercel fait validation/auth + enqueue/status, le worker externe exécute le calcul.
- **Dépendance :** choisir au plus un runtime et une queue après comparaison coût/ops/région/sécurité; pas d’achat ou de provisioning par défaut.
- **Environnement :** `WORKER_BASE_URL` et secret service-à-service générés dans le gestionnaire du fournisseur; signatures/rotation/timeouts; jamais dans le client.
- **Base :** tables de jobs seulement si nécessaires, migration versionnée et TTL/cleanup; Supabase existant évalué avant Redis secondaire.
- **Tests :** signature invalide, répétition idempotente, panne worker, retry borné, délai dépassé, isolation de projet, progression, récupération après redémarrage, egress HTTPS et scénario Preview.
- **Attendu :** endpoint Vercel reste court; le service externe est healthchecké, observable, déployé indépendamment; la page continue de fonctionner sans worker selon le fallback défini.
- **Retour :** feature flag off, arrêter la soumission de jobs, laisser les jobs existants finir/expirer; rétablir calcul local ou message d’indisponibilité sans perte de projet.

### C5 — activation contrôlée

- **Inspecter :** diffs/checks C0–C4, règles de domaine/alias, protection Vercel, variables par environnement, dashboards et plan de retour.
- **Modifier :** aucun code additionnel si un canari est possible; activer uniquement le feature flag de la capacité validée.
- **Dépendance :** aucune.
- **Environnement :** promouvoir seulement après vérification noms, scope Preview/Production, rotation et non-exposition.
- **Base :** aucune sauf C3 déjà approuvé et restaurable.
- **Tests :** Preview automatisé + parcours manuel clé + santé API/service + logs sans secret + métriques + rollback exercé.
- **Attendu :** approbation explicite avant promotion Production; garder les anciens alias et point de rollback identifiés.
- **Retour :** remettre le flag à off et restaurer l’alias/déploiement antérieur; ne pas supprimer l’ancien deployment tant que la fenêtre d’observation n’est pas écoulée.

## 5. Checklist de compatibilité obligatoire avant chaque activation

| # | Contrôle | État actuel de la preuve |
| --- | --- | --- |
| 1 | Projet ouvert/éditable par Ome Arena AI | **Non vérifiable depuis le dépôt.** Refaire un test dans l’interface après modification; ne pas prétendre au succès sans preuve de session. |
| 2 | Dépendances disponibles et reproductibles | **Partiellement vérifié.** npm lockfile + `npm ci` dans CI sont présents; `npm ci` du workflow vérifié par fichier. Le build local Node 22 précédent a réussi. Vérifier l’installation complète sur chaque nouvelle dépendance et la parité Vercel Node 26/CI Node 22. |
| 3 | Build applicatif | **Vérifié localement sur la révision M1 précédente** via `npm run build`, `postbuild` et `npm run typecheck`; refaire après chaque diff. |
| 4 | Déploiement Vercel | **Projet/config préservés; Preview du nouveau lot non certifié ici.** Exiger build `READY`, tests Preview et vérification routes/alias pour le lot courant. |
| 5 | API dans runtime voulu | **Factory Express et test adapter locaux vérifiés; runtime Vercel Function réel non certifié par ces tests.** Ajouter/vérifier tests Preview de `/api/v1/health`, providers, routes légères et route protégée. |
| 6 | Variables d’environnement | **Noms partiellement inventoriés; valeurs/scope distant non vérifiés.** Comparer les scopes Preview/Production dans le gestionnaire, sans exposer les valeurs. |
| 7 | Communication worker sécurisée | **Non prouvée pour un service de calcul; aucun nouveau worker externe n’est autorisé par cet audit.** Exiger auth signée, TLS, timeouts et test de faux secret avant POC réel. |
| 8 | Pages existantes | **Tests unitaires/navigation déjà présents; parcours E2E complet doit tourner sur Preview courant.** Contrôler accueil, SI-CAD, SysML, SI-Systems, import/export et navigation profonde. |
| 9 | Migrations sans perte | **Aucune migration effectuée; état cloud/policies à exporter.** Bloquer toute modification de schéma jusqu’au plan backup/restore et tests staging. |
| 10 | Preview et Production | **Workflow Preview protégé existe; Production actuelle doit rester inchangée pendant les canaris.** N’autoriser aucune promotion sans état READY, preuves, approval et rollback identifié. |

## 6. Consigne opératoire à l’agent de code

Pour chaque demande d’implémentation liée au backend, l’agent doit :

1. lire cette page, vérifier la branche et le worktree, puis ouvrir les fichiers exacts du paquet;
2. résumer le comportement actuel, ses appelants, limites Vercel et résultat des tests avant l’édition;
3. proposer un diff minimal, dépendances/env/migration/fallback/tests/rollback explicités;
4. arrêter et demander décision si cela change le projet Vercel, le domaine/alias, les tables/policies Supabase, l’exposition de secrets, ou ajoute une infrastructure payante;
5. exécuter les tests ciblés, typecheck, build et smoke Preview applicables; fournir les sorties non sensibles;
6. produire un commit indépendant et ne pas promouvoir Production sans approbation explicite.

**Pas de chantier global.** Le prochain lot recommandé est C0 (alignement Node et preuve Vercel Preview), après confirmation dans la console du runtime Node du projet. Aucun worker, Redis, service SQL additionnel, migration de données, changement de framework ou promotion Production n’est inclus dans C0.
