# Réforme progressive de tout SI-Studio — plan exécutable

**Statut : baseline vérifiée; plan d’exécution en cours. Première extraction de configuration SysML Advanced réalisée sans changement fonctionnel.**
**Branche :** `arena/49fa6515-cinematics-industies`.
**Cible préservée :** Ome Arena AI comme environnement de travail et Vercel comme projet de déploiement existant.
**Règle :** la réforme concerne le code et sa maintenabilité, pas une suppression de capacités. Un périmètre = une tranche courte, relue, testée et réversible.

## 1. Mesures de départ (révision `912b983`)

- `npm run typecheck` : réussi.
- `npm run build` : réussi en environ 145 secondes dans cet environnement; 2 796 modules transformés. Les avertissements incluent des imports statiques/dynamiques mixtes et des chunks importants.
- `npm run test:all` : réussi (toutes les suites définies dans le script).
- Taille initiale post-build (contrôle existant) : **567 927 octets gzip estimés JS / 700 000** et **59 368 octets CSS / 80 000**.
- Inventaire Git : **273 fichiers sous `src/`**, environ **131 660 lignes**; **35 fichiers ≥1 000 lignes**, dont **6 ≥2 000 lignes**. Les valeurs sont des compteurs de lignes, pas une mesure directe de qualité ou de ralentissement.
- Quelques gros chunks différés observés : worker physique ~4,34 MB, Rapier ~4,34 MB, worker TypeScript ~3,59 MB, ELK ~1,48 MB, PDF worker ~1,38 MB; bundle d’entrée ~1,90 MB brut. Certains sont probablement nécessaires à des parcours spécialisés et sont déjà différés : ne pas les supprimer sur leur seule taille.
- La page SysML Advanced est découpée en cinq fichiers; `SysMLAdvancedApp.tsx` est ~56 KiB. Ses tests métier (`test:sysml-advanced`) réussissent (12/12), mais ce n’est pas un test visuel ou de performance navigateur.

Ces résultats constituent une baseline initiale, pas une promesse que chaque tranche améliore simultanément build, expérience et taille. Toute optimisation doit mesurer le même parcours avant/après.

## 2. Contrat de préservation

La demande autorise une réforme globale du code. Elle **n’autorise pas une refonte métier destructive**. Préserver, sauf demande dédiée :

- les cinq ateliers, la navigation et leurs thèmes généraux;
- l’identité SI-STUDIO et les vues SysML attendues, dont les sept vues SysML et la matrice de traçabilité;
- la norme NF EN ISO 3952 et ses 20 liaisons normalisées;
- le parcours esquisses → SysML → 3D et les livrables existants;
- les données locales/cloud et les formats exportés;
- `prefers-reduced-motion`, l’accessibilité clavier et les fonctions existantes.

Pas de migration Vercel vers une autre plateforme, pas de remplacement global par Next, pas de nouvelle base/Redis/queue/provider, pas de changement des schémas cloud ni de secrets, sans décision et preuve distinctes. Ne pas supprimer de fichier candidat sur une analyse d’import uniquement.

## 3. Lots de réforme

Chaque lot est indépendant, limité à un domaine, et doit être validé avant le suivant. L’ordre peut changer uniquement si les mesures ou une panne le justifient.

### R0 — Protection contre régression (fait comme baseline)

- **Inspecter :** `package.json`, `package-lock.json`, `.github/workflows/verify.yml`, `.github/workflows/preview-browser.yml`, `vercel.json`, `docs/architecture/ome-arena-vercel-compatibility-contract.md`.
- **Modifier :** aucun changement structurel requis pour établir la baseline.
- **Dépendances/env/base :** aucune.
- **Vérifier :** `npm ci`, `npm run typecheck`, `npm run test:all`, `npm run build`; noter runtime réel et environnement de test.
- **Attendu :** les résultats de la section 1 sont la référence de la révision, tests exploités depuis `package.json`.
- **Retour :** aucun code touché; le commit de la branche est le point stable.

### R1 — Build et graphe de dépendances (prochain lot)

- **Inspecter :** `vite.config.ts`, `src/App.tsx`, les imports concernés par les warnings, `src/engine/sysmlAuditor.ts`, les consommateurs de `idb-keyval`, workers lourds et scripts bundle.
- **Modifier :** traiter un import mixte ou une frontière de chunk à la fois; vérifier si code partagé doit réellement rester eager. Ne pas augmenter les budgets juste pour masquer une régression.
- **Dépendances :** aucune nouvelle dépendance sauf preuve d’un besoin manquant.
- **Variables/base :** aucune.
- **Vérifier :** tests navigation concernés, typecheck, build, budgets initial/gzip; smoke E2E sur parcours d’entrée puis chargement effectif des ateliers/Workers.
- **Attendu :** aucun module critique manquant et moins de warning/chargement initial mesurable sans retarder le parcours utilisateur.
- **Retour :** revert ciblé de la frontière d’import/chunk; conserver le build Vite et la config Vercel existants.

### R2 — Shell et navigation React

- **Inspecter :** `src/App.tsx`, `src/types/mecha.ts`, `src/components/home/*`, tests `tests/home-*` et tests de navigation.
- **Modifier :** extraire un groupe de responsabilité (header/navigation/session ou état de route) avec contrats typés; garder chaque `WorkshopId`, comportement d’URL, choix de thème et ordre de navigation.
- **Dépendances/env/base :** aucune.
- **Vérifier :** tous tests navigation/home, typecheck, build et parcours navigateur desktop/mobile.
- **Attendu :** composant racine plus petit sans variation du routage/UX demandés; pas de conversion à un autre routeur.
- **Retour :** revert du module extrait et restauration du point d’intégration.

### R3 — SysML Advanced et SysML partagé

- **Inspecter :** `src/apps/sysml-advanced/SysMLAdvancedApp.tsx`, `model.ts`, `calculations.ts`, `physics-lab.tsx`, CSS, `src/engines/sysml/`, `src/sysml/` et tests SysML V8/V12/V14/Advanced.
- **Modifier :** extraire d’abord composants de présentation stateless; ensuite isoler état/commandes uniquement avec tests comportementaux. Conserver identités UUID, schéma versionné, autosave, undo/redo, exigences, liens, vues, exports, normes et sept vues SysML. UML Class demeure séparé.
- **Dépendances :** garder React/Vite/TypeScript, Zod et React Flow en place; aucun framework de diagrammes additionnel par défaut.
- **Variables/base :** aucune; aucune migration de persistance.
- **Vérifier :** `npm run test:sysml-advanced`, suites SysML, tests import/export, typecheck, build et E2E UI (création, édition, sauvegarde/rechargement, trace matrix).
- **Attendu :** composants/domaines lisibles, données importées anciennes compatibles et parcours inchangés; performance mesurée sur le même projet exemple.
- **Retour :** commit atomique par extraction, ancien composant restaurable; garder les fixtures/export JSON.

### R4 — Ateliers et moteur de calcul (un atelier/module à la fois)

- **Inspecter :** chaque composant >1 000 lignes, ses callers, workers déjà existants et tests de domaine avant de choisir le prochain. Points de départ candidats : `SystemDesignWorkshop.tsx`, `KinematicWorkshop.tsx`, `CinematicsSparkWorkshop.tsx`, `SiCadStudio.tsx`, `SysMLWorkspaceHub.tsx`, `geminiOrchestrator.ts`, `kinematicEngine.ts`.
- **Modifier :** dissocier vue, orchestration et calcul pur; réutiliser les Web Workers existants; ne déplacer que le calcul bloquant prouvé; ne changer que la fonctionnalité du lot.
- **Dépendances/env/base :** pas de changement par défaut; tout nouveau runtime/worker distant exige un ADR, auth, timeout, coûts et fallback.
- **Vérifier :** tests du domaine, fixtures de calcul avec parité numérique, E2E atelier, temps de réponse et bundle du parcours.
- **Attendu :** même résultat numérique/export et meilleure modularité; `prefers-reduced-motion` et état d’atelier inchangés.
- **Retour :** garder l’implémentation de référence jusqu’à validation; flag distinct si un nouveau comportement est nécessaire.

### R5 — API, authentification et contrats

- **Inspecter :** `api/v1/index.mjs`, `src/server/expressServer.mjs`, middleware security/auth, routeurs v1/Premium, callers frontend, Zod schemas et tests Express.
- **Modifier :** route/domain par route/domain; compatibilité additive d’API; aucune deuxième API redondante. Les Functions Vercel restent bornées; tâches longues candidates seulement après preuve de durée/CPU et contrat job.
- **Dépendances :** aucune sans justification et validation de `npm ci`/Node/Vercel.
- **Variables :** inventorier les noms et scopes; secrets serveur uniquement et jamais `VITE_*`; ne pas lire ni imprimer de valeur secrète.
- **Base :** aucune dans le lot API initial.
- **Vérifier :** contrats, 400/401/403, limites, throttling, timeout, tests handler local et smoke de Preview Vercel.
- **Attendu :** clients existants fonctionnels; chemins/rewrites Vercel inchangés.
- **Retour :** revert ou flag; conserver anciennes réponses et chemins pendant la fenêtre de compatibilité.

### R6 — Données, offline et Supabase (bloqué jusqu’à inventaire réel)

- **Inspecter :** `src/engine/supabaseWorkspace.ts`, `src/core/backend/persistenceManager.ts`, `src/server/schema.sql`, schéma/policies réels du projet Supabase, IndexedDB/localStorage callers et exports.
- **Modifier :** aucun changement SQL avant dump versionné, backup vérifié, staging et plan expansion/contract.
- **Dépendances/env :** pas de nouvel ORM. Distinguer clés publiques navigateur `VITE_*` et secret service-role côté serveur.
- **Vérifier :** tests RLS utilisateur A/B, owner/non-owner, données existantes, offline/reconnect, imports, migration/restore staging.
- **Attendu :** zéro perte de données et aucune baisse de confidentialité multi-tenant.
- **Retour :** restore exercé avant Production; conserver lecteur précédent jusqu’à fin de migration.

### R7 — Providers IA et intégrations

- **Inspecter :** `src/server/llmProviderGateway.mjs`, `src/engine/freeLlmGateway.ts`, `.env.example`, routes qui appellent l’IA et tests provider.
- **Modifier :** n’ajouter/réparer un provider que dans un ticket dédié; clé côté serveur, model capability vérifiée, sélection explicite et coût signalé. Aucun secret transmis au client.
- **Dépendances/env/base :** variables Vercel par nom et scope; ne pas introduire de nouvelle base.
- **Vérifier :** mock provider, auth/erreur/timeout/cancel, absence de secret dans réponses/logs, test Preview seulement si clé configurée par l’utilisateur.
- **Attendu :** parcours fallback déterministe préservé, aucun appel payant caché en Auto.
- **Retour :** désactiver le provider/flag; supprimer seulement le secret depuis la console du fournisseur si exposé, jamais du code par commit.

### R8 — Intégrations externes, services et dépôts morts

- **Inspecter :** tous les manifests racine/`services/`/`workers/`, Nx project graph, Vercel routes, tests, références d’historique/publication et liste des consommateurs.
- **Modifier :** ne connecter un service existant que lorsqu’un vrai parcours, healthcheck, auth service-à-service, SLA/timeout et owner d’exploitation sont définis. Supprimer un module seulement après preuve de non-usage (y compris chaînes dynamiques, scripts, tests, contenus/documents et API publiques).
- **Dépendances/env/base :** une infrastructure à la fois; coût, région, rotation de secret et procédure de suppression inscrits avant usage.
- **Vérifier :** contrats interservice, panne/réseau, sécurité, preview, monitoring, rollback.
- **Attendu :** aucun service « actif » par simple présence de Dockerfile/config; réduction du code mort mesurée sans suppression de livrables.
- **Retour :** feature flag off et intégration précédente disponible; ne pas détruire les données du service.

## 4. Journal des tranches

| Tranche | État | Fichiers / résultat | Preuve / retour |
| --- | --- | --- | --- |
| R3a · configuration de navigation SysML Advanced | **Réalisée, validation locale en cours** | `workspace-config.ts` porte les résumés de zones et le choix/options de relations; `SysMLAdvancedApp.tsx` les importe; un test contrôle l’exhaustivité des zones/vues et la validité des relations par défaut. Aucune donnée, route, vue ou opération métier modifiée. | `test:sysml-advanced` (13/13), `typecheck` réussis; build et tests complets à refaire pour cette tranche. Revert atomique de ces trois changements de code/test si nécessaire. |

La totalité du dépôt n’est **pas** refactorée. Le travail continue par petits lots et le tableau ci-dessus doit être mis à jour à chaque lot.

## 5. Conditions de clôture de la réforme

- Tous les lots choisis ont une issue explicite : fait, différé ou refusé avec motif; aucune suppression silencieuse.
- Typecheck, tests domaine, `test:all`, build et tests navigateur Vercel Preview passent sur la révision finale.
- Des comparatifs répétés démontrent les gains retenus (bundle initial, temps d’interaction, latence de calcul, mémoire/build) et signalent les limites; une suite verte seule ne prouve pas une accélération.
- Contrôle des routes, variables, policies et données réelles; Production Vercel inchangée sauf approbation explicite.
- Chaque tranche laisse un diff petit, une note d’implémentation, un commit/point de restauration et un rollback testable.

**Suite immédiate recommandée :** R1, car le build passe mais avertit encore de chunks et imports mixtes; puis R3 pour la page SysML Advanced discutée. Ne pas lancer plusieurs réécritures d’ateliers en parallèle. Le plan ne prétend pas que la totalité du dépôt a déjà été refactorée.
