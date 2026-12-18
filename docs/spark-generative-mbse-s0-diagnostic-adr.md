# SI-Spark Generative MBSE — S0 Diagnostic & ADR

**Statut :** diagnostic code-level réalisé; ADR **PROPOSÉE**, en attente de validation propriétaire. **Aucun code runtime ni Vercel n’a été modifié.**

## 1. Résumé exécutif

Le dépôt contient déjà une UI SI-Spark, des appels vers un routeur LLM côté serveur, une enveloppe JSON Zod et des moteurs de rendu déterministes. La panne reproductible n’est donc pas « aucun composant de génération n’existe » : le chemin distant retourne `503 no_provider_configured` si aucun provider serveur ou secret BYOK transitoire n’est disponible. Le workbench retombe ensuite sur un moteur analytique à gabarits pour le texte; une image sans analyse vision est explicitement refusée. Une sortie visuellement semblable à un schéma n’atteste alors ni d’une réponse LLM, ni de la validité mécanique demandée.

Les limites supplémentaires confirmées dans le code sont une sortie sans streaming token, un délai UI de 27 s face à un budget provider de 22 s et une fonction Vercel configurée à 30 s, et un modèle de données distant partiel. Les cibles `kinematics`, `sysml` et `cad3d` partagent aujourd’hui le même schéma de données mécanique; SysML n’a pas ici son propre modèle JSON de diagrammes génératifs. Le Spark Prompt Workbench est monté dans `CinematicsSparkWorkshop`; aucune intégration de cette workbench dans `IdePro3DStudio` n’a été trouvée dans les chemins étudiés.

## 2. Diagnostic — hypothèses par couche

| Couche | Constat vérifié | Statut |
|---|---|---|
| Appel API / provider | `generateQwenSparkEnvelope` POSTe `/api/v1/llm/route`; `routeLlmCompletion` retourne immédiatement `no_provider_configured` sans clé de provider ni configuration URL admise; la route traduit ce résultat en HTTP 503. Vercel project inspecté : aucun provider IA serveur n’est recensé dans l’inventaire environnement retourné. Les valeurs secrètes n’ont pas été lues. Une clé BYOK locale peut modifier le chemin de l’utilisateur, mais son état n’est pas observable ici. | **PROUVÉ** pour le cas provider absent; incident exact de l’utilisateur sur production **NON VÉRIFIÉ** |
| Prompt / tool calling | Le prompt courant impose un objet JSON générique `{type, summary, data}` et des champs prescrits. Pas d’API de tool-calling métier; le « tools » et les skills de la demande ne sont pas implémentés dans ce flux. | **PROUVÉ** |
| Parsing | L’enveloppe et des objets mécaniques/system-design passent Zod, mais le schéma mécanique est `passthrough`, et les contraintes mécaniques énumérées dans le brief (axes normalisés, connexité, mobilité, un seul bâti, cohérence croisée multi-vues) ne sont pas toutes vérifiées ici. | **PARTIEL** |
| Réparation | Au plus 2 appels de réparation après l’appel initial (3 réponses max), sauf Arena (0 réparation pour éviter une dépense supplémentaire). Ces retries s’effectuent dans le budget total UI/server et l’erreur précise finit affichée. | **PARTIEL** |
| Modèle et fallback | Les réponses mécaniques sont normalisées en `MechaProject`, auditées puis revues; en échec API, le texte passe à `runSparkMission1Mechanical` / `generateSparkMechanism`, synthétiseurs locaux qui reconnaissent des templates. Ce n’est pas une génération LLM générale. | **PROUVÉ** |
| Rendu | `renderEngineeringBlueprintSvg` rend en SVG à partir du modèle métier normalisé; la génération par LLM d’image/SVG n’est pas requise pour ce chemin. Le renderer n’est pas un validateur mécanique et le chemin UI n’établit pas encore une source de vérité commune à des vues cinématique, graphe, SysML et 3D. | **PARTIEL** |
| SysML | Le flux Qwen renvoie pour `sysml` le même contrat mécanique que pour `kinematics`; les diagrammes SysML étendus existants sont d’autres moteurs/adaptateurs, pas des vues générées/validées par le même modèle dans cette workbench. Parametric a ailleurs un statut futur explicite. | **NON FAIT** pour le contrat demandé; existant partiel ailleurs |
| IDE 3D / block diagram | Le composant du Spark workshop reçoit des callbacks pour l’éditeur mécanique et System Design. Aucun passage direct du nouvel artefact vers le kernel de `IdePro3DStudio` n’est démontré par les fichiers examinés. | **NON VÉRIFIÉ** |
| Timeout / streaming | UI avorte à 27 000 ms; `llmProviderGateway` fixe 22 000 ms; `vercel.json` déclare maxDuration 30 s. Le client indique que les callbacks de phase ne constituent pas du SSE/token streaming. | **PROUVÉ** |
| CORS | L’appel utilise une URL relative même origine (`/api/v1/llm/route`) avec rewrite Vercel/Express; une panne CORS n’est pas l’hypothèse principale du chemin étudié. Aucune observation réseau navigateur production n’a été obtenue. | **PARTIEL / NON VÉRIFIÉ en navigateur** |
| Vercel / navigateur | La config et les déploiements ont été consultés sans modification. La dernière preview retournée au moment de l’inspection était `BUILDING`; production reste distincte. La protection/session empêche de prétendre avoir réalisé le parcours sur le site public. | **NON VÉRIFIÉ** |

### Reproduction reproductible (sans clé ni appel réseau)

Commande exécutée : `npm run test:si-spark-phase1`.

Le test `unconfigured remote routing returns a deliberate 503 reason and leaves the local fallback available` appelle `routeLlmCompletion` avec `env: {}` et vérifie `ok === false`, `reason === 'no_provider_configured'` ainsi que l’indication que le moteur analytique local reste actif. La suite finit à **13/13 PASS**. Vite émet en parallèle des warnings du dependency scanner lorsque les serveurs middleware de test se ferment; les tests passent malgré ces warnings. Cette preuve isole le cas sans provider et ne reproduit pas une session utilisateur authentifiée ni un parcours browser.

### Cause racine enregistrée

**Cause démontrée :** le mode de génération distante dépend d’un provider choisi avec une clé/config disponible dans le serveur ou des headers BYOK transitoires. Sans cela, l’API rend 503; le frontend présente ensuite un fallback déterministe qui ne comprend qu’un sous-ensemble/template. Pour un prompt arbitraire ou une image sans vision configurée, aucun modèle conforme demandé n’est garanti. Le fallback peut donner une impression trompeuse de génération si on ne distingue pas son statut.

**À ne pas confondre :** une erreur de fournisseur, JSON non parseable, modèle invalide, échec de conversion, problème de rendu SVG ou défaut d’intégration 3D sont des classes de panne distinctes. Elles nécessitent leur propre preuve navigateur/E2E après gate S0. CORS n’est pas établi comme cause.

## 3. Patterns étudiés — Microsoft Chat Copilot

Étude du dépôt MIT `microsoft/chat-copilot`, checkout de référence `23b27821baa11b2a1639070434628e5b151ce706`; aucun code n’a été copié.

- **Orchestration/plugin typé :** `webapi/Plugins/Chat/ChatPlugin.cs` décrit des fonctions kernel comme `KernelFunction`; `webapi/Controllers/ChatController.cs` orchestre les opérations. À reprendre comme contrat de plugins Spark étroits (entrées/sorties Zod versionnées, pas de fonction dessin ou d’exécution arbitraire), sans porter Semantic Kernel par défaut.
- **Planner et plans inspectables :** le client garde des objets `Plan`/`PlanExecutionMetadata` sous `webapp/src/libs/models/`; `useChat.ts` gère l’exécution du plan. Pattern utile: montrer les étapes, permissions et résultats structurés; ne pas laisser le planner modifier le modèle sans validation et approbation ciblées.
- **Historique/mémoire de conversation :** contrôleur d’archives sous `webapi/Controllers/ChatArchiveController.cs`, contrats dans `webapi/Models/Response/ChatArchive.cs`. Pattern à réutiliser: conversation explicitement liée à un projet, budget contextuel, suppression/export et séparation données de chat / modèle d’ingénierie.
- **Mémoire sémantique/documentaire :** `memorypipeline/` et `webapi/README.md` décrivent ingestion en processus ou distribuée, stores Qdrant/Azure et coûts/ressources externes optionnels. RAG n’est pas gratuit par défaut et impose permissions, provenance, suppression et séparation par utilisateur/projet.
- **Plugins externes :** `plugins/README.md` précise les limites d’auth et le dépôt avertit que l’exemple est éducatif / non recommandé pour la production. Ne pas prendre sa configuration de plugins comme une garantie de sécurité/production.
- **Licence :** `LICENSE` est MIT. Le travail proposé reprend des patterns seulement, aucun source/copying du code Chat Copilot. Si du code y était repris ultérieurement, conserver la notice MIT dans les fichiers/attributions et vérifier les dépendances.

Référence source épinglée : https://github.com/microsoft/chat-copilot/tree/23b27821baa11b2a1639070434628e5b151ce706

## 4. ADR-S0-001 — architecture d’orchestration Spark (PROPOSÉE)

### Contexte et contrainte de décision

Le nouveau brief propose Next.js (option A), alors que la décision propriétaire antérieure pour Engineering Lab est de conserver React/Vite/Express/Vercel. La demande d’évaluer Next est recevable; elle n’annule pas automatiquement cette validation précédente. Aucun budget de fournisseur, projet Vercel supplémentaire, abonnement, nouvelle ressource, secret ou OAuth ne découle du présent ADR.

### Option A — migration vers Next.js + route handlers + Vercel AI SDK + Supabase/pgvector

**Avantages :** un framework full-stack; route handlers proches des composants; outils de streaming et sorties structurées; déploiement Vercel unifié; pgvector peut réutiliser Supabase si la configuration et les politiques RLS sont acceptables.

**Coûts/risques :** réécrire/intégrer les routes Express existantes et réviser rewrites/middleware; double route temporaire ou cutover; travaux de migration et régression pour Vite SPA/entrypoints; sorties structurées et streaming dépendants du modèle/provider; pgvector exige migrations/indexation/embeddings dont l’inférence peut être facturée; RLS, isolation des documents et cycle de vie de la mémoire à auditer. Pas d’estimation dollar crédible sans modèle choisi, volume, quota, rétention et plan fournisseur. Un seul déploiement ne signifie ni une seule surface de sécurité ni zéro coût.

**Rollback :** conserver les routes existantes derrière leurs contrats et feature flag; bascule page par page après test; ne supprimer aucune route avant métriques et test de restauration des données.

### Option B — React/Next client + backend .NET Semantic Kernel + Qdrant managé/self-hosted

**Avantages :** plus proche des exemples de plugins/planner Semantic Kernel; workers/services dédiés et ingestion longue; séparation indépendante du runtime UI; choix de stores vectoriels et outils .NET.

**Coûts/risques :** nouveau backend .NET, images Docker, déploiement/monitoring/secrets/réseau, authentification service-à-service, CORS/latence, migrations et compétences de support; Qdrant a coût de calcul/stockage/sauvegarde et opérations; ingestion OCR/embeddings et modèle ajoutent coûts; si Next client également adopté, deux migrations et plusieurs stacks. Les budgets Azure/Fly/Railway ne sont pas fournis et demandent comparaison de prix/quotas/région, sans supposer qu’un plan gratuit convient.

**Rollback :** router par capability vers l’ancien endpoint et désactiver le service distant; exporter/supprimer les embeddings/document stores; vérifier l’absence de dépendance irréversible au format de mémoire.

### Option C — recommandation conservatrice à valider : garder Vite + Express/Vercel

Composer les patterns dans le backend et la workbench déjà présents : plugins métiers purs/typés au-dessus des modèles validés, planner déterministe à étapes inspectables, provider gateway actuel pour tool calls/sorties structurées, streaming seulement après preuve de compatibilité runtime, historique local d’abord, RAG/doc ingestion désactivés jusqu’à validation d’un threat model, RLS, budget et rétention. Garder les clés uniquement côté serveur ou BYOK transitoire déjà cadré; ne pas utiliser la sortie du LLM comme SVG/HTML/JS.

**Pourquoi :** respecte la décision Vite/Express antérieure et minimise la migration pendant que la cause provider/contrat de données n’est pas corrigée. Réutilise le routeur existant et évite d’engager un coût d’infrastructure avant que la qualité de validation soit établie.

**Limites :** Express/Vercel n’assure pas à lui seul planner complexe, streaming durable ou ingestion longue; il faut limiter les plans et outils, séparer les jobs si les preuves démontrent le besoin, puis soumettre tout nouveau service et coût pour validation.

### Décision proposée / demande au propriétaire

1. **Préférée par cohérence avec le choix antérieur : C, conserver Vite + Express/Vercel** et appliquer seulement des patterns de plugin/planner typés en code incrémental après validation de S0.
2. **Alternative A** si le propriétaire révise explicitement sa décision Vite et autorise une migration Next.js avec plan de cutover/rollback et chiffrage.
3. **Alternative B** uniquement si un besoin d’orchestration/ingestion indépendante est démontré et que coûts, fournisseur, région, données, sécurité et disponibilité opérationnelle sont acceptés.

Cette proposition ne ferme pas le choix. Attendre la validation avant tout code runtime de S1, modification framework, ajout de service, réglage Vercel ou secret.

## 5. Linear et gate

Project `Spark – Generative MBSE Studio` créé dans l’équipe Core Projects avec milestones S0–S7. S0 comprend le bug `COR-45` et la tâche d’ADR `COR-46` (toutes deux `In Progress`). Les autres jalons sont des planifications, pas des tâches démarrées. Le backlog atomique futur sera détaillé au fil des milestones, sans marquer une capacité terminée sur simple build.

**Décisions requises pour sortie S0 :**
- Confirmer C, ou remplacer par A/B en assumant explicitement la révision de l’ADR Engineering Lab.
- Confirmer si le mode de génération utilise une clé fournisseur côté serveur déjà autorisée, ou si la propriété BYOK est assumée; aucune clé n’a été consultée.
- Autoriser ou non budget d’inférence, RAG/vector store, OCR vision et infrastructure additionnelle; ces éléments restent différés.
- Donner accès à une session de preview testable si une preuve navigateur réelle doit être capturée; ne pas enlever la protection de production pour les tests.

## 6. Fichiers du dépôt inspectés

- `src/engines/ai/qwenSparkEngine.ts` — contrat JSON, prompts, provider routing, parsing Zod, réparation, délais/états.
- `src/spark/SiSparkPromptWorkbench.tsx` — appel et état UI, fallback déterministe, conversions de modèles et rendu/export, integration callbacks.
- `src/engine/freeLlmGateway.ts` — headers BYOK transitoires et état provider client.
- `src/server/llmProviderGateway.mjs` — catalogue/provider config, `no_provider_configured`, timeout upstream et routage.
- `src/server/routes/v1ExpressRouter.mjs` — validation et HTTP 503 de `/llm/route`.
- `src/engine/sparkMultimodalEngine.ts`, `src/engine/sparkGenerator.ts` — synthétiseurs/fallbacks, normalisation et SVG déterministe.
- `src/spark/siSparkDeterministicAudit.ts` — revue heuristique locale du projet mécanique.
- `src/server/sysmlCopilotEngine.mjs` — autre pipeline SysML; types de diagrammes déclarés supportés/futurs, distinct du Qwen workbench.
- `src/premium/ide-pro-3d/IdePro3DStudio.tsx` et `src/components/workshops/CinematicsSparkWorkshop.tsx` — intégration de l’IDE et du workshop étudiée.
- `src/premium/si-systems/model/SceneSchema.ts`, `src/premium/si-systems/core/SceneManager.ts`, `src/core/store/siProjectSchema.ts` — données métier et validateurs réutilisables à évaluer plus tard pour éviter un second modèle.
- `tests/si-spark-phase1.test.mjs`, `tests/v15-spark-qwen-and-ueg.test.mjs`, `tests/si-systems-core.test.mjs` — preuves unitaires/contrats existants.
- `vercel.json` — rewrite API et limite de fonction 30 s.

## 7. Références de vérification

- Commande passée : `npm run test:si-spark-phase1` — **13/13 PASS**, warnings Vite dependency scanner mentionnés plus haut.
- `git status` avant ces travaux était propre au commit `91ea39c`; aucun fichier runtime n’a changé dans S0.
- La preview courante issue de ce commit était encore signalée `BUILDING` par Vercel lors de l’inspection; aucun test interactif n’a été déclaré.
