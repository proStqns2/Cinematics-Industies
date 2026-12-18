# G0 — Analyse technique de ldraw-nova et audit SysML Advanced

**Date de l’étude :** 2026-12-05 UTC
**Périmètre :** lecture des sources publiques, sans copie de code, installation, modification, appel LLM ou déploiement.
**Statut :** rapport de phase G0; étude d’exécution complète bloquée par l’environnement disponible. Ce document ne constitue pas une validation juridique.

## 1. Sources et reproductibilité de l’étude

| Dépôt | Révision étudiée | Observation |
|---|---|---|
| [anteloc/ldraw-nova](https://github.com/anteloc/ldraw-nova/tree/d59f918c3a3fbd654deaeb8ee0f0144e0c68f519) | `d59f918c3a3fbd654deaeb8ee0f0144e0c68f519` | Clone shallow local dans `/tmp/ldraw-nova-study`; ni modifié ni ajouté au dépôt produit. |
| [anteloc/ldraw-nova-docker](https://github.com/anteloc/ldraw-nova-docker/tree/0bbd5862dab9f56825cf20cf690c5f8e340a1832) | `0bbd5862dab9f56825cf20cf690c5f8e340a1832` | Clone shallow local dans `/tmp/ldraw-nova-docker-study`; code Web/API et packaging lus. |

Les commits listés sont des instantanés étudiés, pas des déclarations qu’ils sont les derniers commits à la date de lecture. Principaux fichiers examinés : `README.md`, `AGENTS.md`, `instructions.md`, `pyproject.toml`, `uv.lock`, `ldraw_tools/{cli,builder,workflow,geometry,connectivity,mechanism,mujoco_review,external,validation}.py`, `ldraw_tools/data/plan.schema.json`, guides, examples, bench harness, Dockerfile, Compose, `web/backend/{agent,tools,sandbox,store,main}.py` et manifestes frontend.

### Exécution demandée : résultats réellement obtenus

Environnement de cette session : Python **3.11.2**, Node **22.22.3**; `docker` absent. Le projet ldraw-nova exige Python `>=3.12`; le clone ne contient pas la bibliothèque complète des pièces (`data/ldraw` absent), ni son `.venv`.

| Niveau | Exemple sélectionné | Commande locale tentée | Résultat réel | Coût LLM |
|---|---|---|---|---:|
| Simple | `examples/plan-basics/bridge.plan.json` | `./ldraw-agent review … --no-render` | Quitte `2` en ~0,054 s : le lanceur répond `Run ./setup.sh first.` Aucun plan n’a été exécuté. | $0; aucun appel |
| Moyen | `examples/differential/scene.plan.json` | `./ldraw-agent review … --no-render` | Quitte `2` en ~0,003 s : même prérequis `.venv` absent. Aucun plan n’a été exécuté. | $0; aucun appel |
| Complexe | `examples/four-speed-gearbox/scene.plan.json` | `./ldraw-agent review … --no-render` | Quitte `2` en ~0,003 s : même prérequis `.venv` absent. Aucun plan n’a été exécuté. | $0; aucun appel |
| Docker | Compose du dépôt compagnon | `docker compose … config` | Échec immédiat : `docker: command not found`. Build et exécution impossibles ici. | $0; aucun appel |

Les durées du tableau mesurent uniquement l’échec du lanceur, **pas** une génération, un build, une vérification ni un rendu. Aucun accès aux valeurs des variables d’environnement ou secrets n’a été fait. Une vérification sans modification `./setup.sh --check` a ensuite confirmé que les utilitaires système `curl`, `tar` et `unzip` existent, mais que LeoCAD, Python 3.12, les outils amont et la bibliothèque sont absents; le script estime l’installation complète à environ 1,5 GB et indique qu’aucun affichage n’est disponible. Il n’a rien installé. Une tentative isolée de bootstrap via `uv python install 3.12` a échoué au téléchargement de Python 3.12 depuis GitHub (certificat TLS `UnknownIssuer`, puis handshake TLS EOF avec certificats système); je n’ai pas désactivé TLS ni contourné la vérification de certificat. `./setup.sh` complet n’a pas été lancé : il téléchargerait plusieurs outils, Python 3.12 et une grande bibliothèque/actifs sous des licences à auditer, puis LeoCAD est requis pour le rendu. Il faut un hôte approuvé avec Python 3.12, Docker/Compose, les outils et la bibliothèque licenciés pour compléter le test demandé.

Le dépôt possède un harness de benchmark (`bench/run.py`, `bench/score.py`, `bench/briefs.json`, `bench/RUBRIC.md`) conçu pour exécuter des agents/headless, mesurer tokens/coûts/temps et réaliser un score visuel humain en aveugle. Il exige setup, outil agent fournisseur et LeoCAD. Aucun score, taux de réussite, coût moyen, temps de modèle ou comparaison baseline n’a été produit dans cette session; les valeurs de benchmark upstream ne sont donc pas extrapolées.

## 2. Architecture vérifiée dans le code

### Dépôt ldraw-nova — noyau/outillage, pas l’application web

Le dépôt principal est un toolkit Python de génération/revue LDraw piloté par plans JSON et outils d’agent. Il ne contient pas lui-même un serveur FastAPI d’assemblage ni un frontend web complet. Le cœur fournit notamment :

1. Guides de construction et exemples/références curatés; recherche locale SQL/SQLite FTS/BM25 et recherche de modèles/sous-modèles.
2. Un schéma JSON strict versionné v1 pour plans modulaires : sections/sous-modèles, pas de montage, IDs de placements, couleur, références pièces, repères, transforms/rotations, inclusions, assets flexibles et déclarations structure/mécanisme.
3. `builder.py` : construit un MPD éditable à partir du plan et des pièces; certains modes de placement utilisent les surfaces/connecteurs réels, d’autres acceptent des positions/transforms explicites. Les coordonnées brutes ne sont donc pas intrinsèquement évitées.
4. `connectivity.py` et adaptateurs `pyldraw3` : interroge connecteurs, contacts, ports et occupation; propose et applique des placements compatibles/snappés. `data/offLibShadow/` fournit des métadonnées supplémentaires.
5. Contrôles de syntaxe/références, couleurs, géométrie, chevauchements et composantes/flottants; limitations explicites selon la couverture metadata et les heuristiques (AABB et règles de pièces ne constituent pas une preuve universelle de collision/contact).
6. Vérifications Technic et mécanismes : inférence de corps rigides, pivots/glissières/couplages de certains gears à partir des pièces posées; mobilité locale/instantanée dans le modèle de mécanisme. Le code ne remplace pas un solveur général d’assemblage à partir des exigences ni une simulation complète des mouvements d’un mécanisme à entrée arbitraire.
7. `review` orchestre construction, vérifications, rapports JSON, BOM et adaptateurs de rendu externes. LeoCAD sert au rendu/CSV; l’outil distinct `ldraw-mujoco` peut analyser interférence, support/tenue sur des cas pris en charge. `physical_validity: not_proven` apparaît explicitement dans le protocole normal : un succès automatique n’est pas une certification physique ou visuelle.
8. `mpd2glb` est un outil séparé et exporte du GLB; aucun export STEP natif n’a été identifié. STL n’est pas établi comme livraison vérifiée dans ce parcours.

Le modèle métier est principalement « pièces LDraw posées + connecteurs/sections + rapports ». Je n’ai pas trouvé de schéma Requirement complet, d’allocation vérifiée Requirement → Function → Assembly → Part, d’état Job/Postgres ou de persistance multi-utilisateur dans le dépôt principal. Le plan contient des données d’assemblage et quelques déclarations mécaniques, pas le DesignPlan MBSE demandé.

### Orchestration du dépôt ldraw-nova-docker

Le dépôt compagnon ajoute un frontend React/Vite, FastAPI, SSE, stockage file-based des chats/jobs, configuration des LLM via LiteLLM et runtimes de fournisseurs, outils agent et service de rendu/GLB. L’agent mène une boucle d’outils; il ne s’agit pas d’un service Python autonome entièrement présent dans le dépôt ldraw-nova.

La documentation du dépôt principal décrit encore l’installation Docker `v0.6.0` comme **obsolète**, tandis que le Dockerfile du snapshot compagnon construit une image à partir des deux repos côte à côte. Le README du dépôt Docker dit que sa documentation de build/configuration est en cours de réécriture (`COMING SOON`). Il y a donc un risque de compatibilité/reproductibilité des tags/builds à résoudre; pas de preuve d’un déploiement cloud ou service SaaS managé.

#### Sandbox : gap bloquant pour une offre multi-tenant

`web/backend/sandbox.py` réduit certaines capacités : sous-processus sous un utilisateur `agent` quand le serveur est root, environnement transmis filtré (clés API non transmises), `/config` root-only, timeout/kill de groupe, limite CPU via `ulimit -t`, limite taille de fichier et sorties bornées.

Ce mécanisme n’est **pas** un sandbox d’exécution éphémère pour code hostile/multi-tenant : le code tourne dans le conteneur de l’application, avec système de fichiers et réseau du conteneur, accès au workspace monté `/data` et sans limitation mémoire/processus dédiée par job dans ce code. Le Compose publie le service sur l’hôte/LAN, sans authentification applicative visible; le commentaire dit que l’app n’a pas de login. L’API vérifie origine/cross-site mais cela n’authentifie pas l’utilisateur. Pas de rate-limit/quotas par identité démontrés. Ce profil single-user local ne répond pas au sandbox demandé : container jetable, non-root, sans réseau, FS lecture seule sauf `/tmp`, limites CPU/RAM/PID/temps, seccomp dédié et tests d’évasion.

#### Génération de code et confiance

Le client UI envoie des outils d’exécution (Python/shell/toolkit) au serveur. Les fichiers générés par LLM sont exécutés comme commandes, pas compilés dans un environnement de confiance isolé. Il faut conserver la frontière données/instructions et considérer chaque script/import comme hostile. L’exécution ne peut pas devenir une fonction directe de l’API de production sans remplacement/hardening majeur du sandbox.

## 3. Atouts, dette et transférabilité

### Atouts susceptibles d’informer un design indépendant

- Contrat plan JSON strict et assemblages modulaires reproductibles.
- Connecteurs physiques plutôt que placements géométriques ad hoc lorsque metadata existe.
- Séparation des étapes build/check/review, rapports machine lisibles, IDs et source maps.
- Bonne conscience des limites : données de connecteurs manquantes, checks AABB partiels, inspection visuelle humaine, statuts `not_proven`.
- Catalogue et exemples détaillés de mécanismes; rapports BOM et convertisseur GLB existent comme composants distincts.
- Benchmark avec briefs mesurables, budget par run, traces de temps/tokens/coûts et jugement visuel aveugle.

### Dette/limites pertinentes pour Generative Assembly Lab

- LDraw et géométrie de pièces sont le modèle central; le domaine de pièces et de métadonnées n’est pas un CAD mécanique générique.
- Le plan ne modélise pas les exigences MBSE complètes, matrices de vérification probantes, versions de modèle, approbations ni contrats JSON exigés ici.
- Le mécanisme est inféré depuis une pose LDraw; ne pas confondre cette inférence avec génération/validation générale d’un mécanisme.
- Pas de stabilité/physique des matériaux et dispositifs réels au niveau demandé; aucun jeu de masse/friction/tolérance universel découvert.
- Rendu externe LeoCAD/Xvfb et convertisseur JS distinct entraînent taille d’image, maintenance d’outils natifs et surfaces de vulnérabilité.
- Hétérogénéité de licences pour code, pièces, ombres, sources et exemples.
- UI/API docker actuelle sans garanties auth/quotas/multi-tenant de niveau produit; orchestration incrémentale mais couplée aux outils sur disque.
- Dépendances copyleft fortes; l’agent/LLM et recherche sémantique exigent des fournisseurs externes/configuration et coûts variables.
- Taux de succès, latence et coût des 3 exemples réels non mesurés dans cette session.

### Ce qui est réutilisable / non réutilisable

Cette étude permet de réutiliser des **exigences fonctionnelles générales** (plan structuré → générateur déterministe → diagnostics → BOM/rendus), les formats d’échange publics documentés et la liste des limites/risques comme entrée d’ADR. Elle n’autorise ni copier/coller de code, prompts, docs, générateurs, exemples ou dataset upstream, ni reprendre leurs assets. Option B doit être conçue depuis une spécification abstraite indépendante et garder des journaux de provenance.

L’intégration de l’outil upstream selon l’option A serait une dépendance séparée, isolée en service, avec son code source et ses notices distribués selon licences; l’API ne supprime pas à elle seule les questions juridiques relatives aux programmes combinés.

## 4. Premiers constats de licences (revue ciblée, non-exhaustive)

| Élément observé | Licence indiquée par source | Conséquence opérationnelle prudente |
|---|---|---|
| `ldraw-nova` (`LICENSE`, `pyproject.toml`) | GNU AGPL-3.0 | Si service réseau modifié/déployé, obligation réseau de l’AGPL et périmètre du « work based on » à valider par avocat; si distribué, fournir notices/code source correspondant selon le cas. |
| `ldraw-nova-docker` (`LICENSE`) | GNU AGPL-3.0 | Frontend/API et image compagnon doivent être traités comme copyleft; l’image binaire contient le service et plusieurs logiciels. |
| `pyldraw3` v1.7.0 (`COPYING`, métadonnées PyPI) | GNU GPL-3.0-or-later | Dépendance directe de Nova; compatibilité de combinaison/redistribution avec l’ensemble à examiner légalement. |
| `ldraw-xray` v0.5.0 (`LICENSE`) | GNU AGPL-3.0; bundle annonce aussi notice CC BY-SA 4.0 | Dépendance directe de Nova/outil rendu; vérifier portée de service et notices du contenu associé. |
| `ldraw-mujoco` v0.5.0 (`LICENSE`, `pyproject.toml`) | GNU AGPL-3.0-or-later; license files incluent CC BY-SA 4.0 | Vérificateur séparé; pas de réutilisation/intégration sans analyse AGPL et inventaire des assets. |
| `lsynth-nova` v0.5.0 (`LICENSE`) | GNU GPL-2.0 | Dépendance directe et actifs de synthèse à auditer; compatibilité GPL-2/AGPL/GPL et distribution exigent une revue spécialisée. |
| `jev-rerank` v0.5.0 (`LICENSE`) | GNU AGPL-3.0 | Recherche sémantique optionnelle, service tiers TypeSafe et coût/clé distincts; le fallback FTS doit être explicite, pas présenté comme une capacité équivalente sans test. |
| `mpd2glb` v0.9.1 (`LICENSE`) | MIT | Notice copyright/permission à conserver si redistribution/intégration. |
| `ldraw.rs` (`LICENSE.md`) | MIT | Avis à conserver pour code redistribué; la variante forkée/artefact Docker doit être identifiée avant usage. |
| LeoCAD (repo et Docker) | GNU GPL-2.0 | Outil externe ou contenu de l’image; analyser la redistribution de l’AppImage, notices et code source correspondant. |
| LDraw Parts Library | Fichiers de parties et notices hétérogènes; `data/categories/license.txt` décrit CCAL 2.0 et les fichiers LDraw portent leurs propres entêtes | Garder notices par partie/source et le manifeste des actifs; vérifier CCAL/conditions et exceptions de chaque donnée. Pas de re-licensing global. |
| `data/offLibShadow/` | CC BY-SA 4.0, avis par fichier | Attribution + partage à l’identique pour adaptations dans les cas couverts; séparer strictement des données de modèle. |
| Guidance/documents upstream | CC BY-SA 4.0 (`ATTRIBUTION.md`) | Ne pas copier/adopter dans option B; attribution et share-alike si adaptation autorisée. |
| OMR, références et exemples | Licences propres aux modèles (`!LICENSE`, provenance); certaines références du mécanisme affichent CCAL 2.0, d’autres sources peuvent différer | Allowlist et manifeste par asset obligatoire; génération/rendu ne font pas disparaître la licence source. |
| Documentation du site SysML Advanced | Dépendances actuelles séparées; aucun actif upstream ajouté lors de l’étude | Faire le SBOM complet du site et des fonts avant toute distribution future; aucun changement de dépendance/site dans G0. |
| Web viewer et runtimes du Docker companion | Dockerfile mentionne viewer LDraw.org MIT, `buildinginstructions.js` Unlicense, loaders Three.js et actifs GLB; Codex/Claude SDK, Ubuntu, packages npm/Python et polices système ont leurs propres licences | Vérifier précisément les fichiers/avis et licenses transitives de l’image. Le SBOM détaillé n’a pas été généré; fonts spécifiques non identifiées. |

Le tableau est un **inventaire des composants principaux repérés**, pas une preuve de conformité exhaustive. Il manque notamment : SBOM de l’image/version réellement buildée, fichiers notice pour assets/fonts/Three.js/DRACO/meshopt, licences transitives résolues, droits/conditions des versions de pièces utilisées, et validation par counsel des outputs combinant parties de différentes sources.

## 5. Points à soumettre au conseil juridique

1. Application précise de l’AGPL-3 section 13 au service rendu par réseau, aux modifications Nova/xray/mujoco/Jev, à l’image Docker et à un backend séparé par API.
2. Qualification de modules/appels séparés vs œuvre combinée, notamment `pyldraw3` GPL-3, `lsynth-nova` GPL-2, logiciels GPL externes et composants du site.
3. Portée des obligations de publication de source, de scripts de build et d’offre de source pour l’instance accessible à des utilisateurs.
4. Conditions d’usage commercial/redistribution de la Parts Library sous CCAL 2.0, partage de données/GLB/rendus, database rights et gestion des éléments non couverts/retirés.
5. Interaction entre CC BY-SA 4.0, licences de références et les modèles/exports; traçabilité des auteurs/notices dans les MPD/GLB, previews et BOM.
6. Validité de la politique upstream `CC-BY-NC` pour les sorties générées et traitement des parties préexistantes sous d’autres licences.
7. Marques, brevets, look-and-feel, publicité/comparaisons, absence d’affiliation et nom neutre sans logo/brand tiers.
8. Conditions fournisseurs (TypeSafe/LLM/auth), envoi des prompts/fichiers, résidence des données et clauses DPA/RGPD.

## 6. Conclusion de l’étude

ldraw-nova est une base avancée de **construction et revue d’assemblages LDraw**; sa valeur distinctive est le plan JSON reproductible, l’usage des connecteurs et des diagnostics. Ce n’est pas directement le moteur MBSE requis, pas un solveur mécanique universel et pas un produit multi-tenant sécurisé prêt à héberger. Le Docker companion fournit bien une application de chat/génération et un renderer, mais son modèle de confiance/accès est un prototype single-user local, pas la sandbox SaaS demandée.

La génération réelle sur 3 exemples et le conteneur restent **non vérifiés**; ils ne peuvent pas être déclarés passants dans ce sandbox. Le G0 peut livrer une décision de périmètre, une comparaison d’options et l’audit du site, mais l’acceptation stricte du critère d’exécution attend un environnement autorisé avec Python 3.12 + dépendances, Docker, LeoCAD/renderer, bibliothèque licenciée et un provider/cap budget expressément autorisé (sinon coûts LLM reportés « non mesurés », et génération locale non-LLM séparée).

## 7. Mise à jour Linear après autorisation de l’utilisateur

Le projet « Generative Assembly Lab » contient les milestones G0–G7 et l’issue G0 **COR-53** reste *In Progress*. Après vérification de l’absence d’issues G4/G5 et autorisation écrite générale de l’utilisateur, elles ont été créées avec les bons labels et critères d’acceptation : G4 **COR-57** (*Todo*) et G5 **COR-56** (*Todo*). Leur création ne fait pas avancer la phase active et ne déclenche aucun travail de développement.

Une tentative de créer un document G0 dans Linear a échoué avec une erreur de validation et un avertissement de modification partielle possible. Une lecture ultérieure du projet n’a trouvé aucun document G0; aucune nouvelle tentative ne sera faite sans autorisation explicite après cet échec.
