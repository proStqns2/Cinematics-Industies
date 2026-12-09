# Baseline d’audit — réforme globale SI-STUDIO

Date de mesure : 2026-12-05 (UTC)

## Point de restauration confirmé avant réforme

- Dépôt GitHub : branche `arena/49fa6515-cinematics-industies`, commit `2e2d3005dcdbf2394f271e35413cad8fbc9f9fe6`.
- Vercel : projet de production existant `cinematics-industies`, déploiement `dpl_H5vyk7s1U2xSGL8HnRAXgNCXcsEi`, état `READY`, alias de production `cinematics-industies.vercel.app`.
- Ce commit/déploiement est le point de restauration immuable avant la réforme visuelle et les extractions de modules ci-dessous. Aucun projet Vercel supplémentaire n’a été créé.

## Mesures séparées TypeScript / Vite

Mesures Linux locales, processus et descendants suivis via `ps` à intervalles réguliers. Les valeurs RSS sont des maxima observés et non une mesure du heap V8 seul.

| Étape | État du code mesuré | Commande / limite | Durée | RSS max observée | Résultat |
|---|---|---|---:|---:|---|
| TypeScript | Point de restauration, avant édition | `npm run typecheck` | 25,51 s | 1 108 MiB | Réussi |
| Vite (limite Node par défaut) | Point de restauration, avant édition | `vite build` | 39,19 s | 2 112 MiB | Échec : heap V8 épuisé pendant la transformation |
| Vite (heap V8 4 GiB) | Premier lot de réforme UI en cours | `vite build`, `NODE_OPTIONS=--max-old-space-size=4096` | 69,65 s | 2 758 MiB | Processus tué par l’environnement (code -9), après 6 253 modules transformés, au début du rendu des chunks |

Interprétation : TypeScript termine séparément; le goulot local observé est Vite/Rollup et la mémoire disponible. Le code source volumineux est un facteur plausible, mais les mesures ne prouvent pas qu’il soit la seule cause. Il faudra refaire une mesure TypeScript puis Vite avec le même protocole sur le même commit réformé pour une comparaison stricte. Le build Vercel du point de restauration a, lui, atteint `READY`; le temps indiqué par Vercel jusqu’à `READY` était d’environ 186 s, sur une machine/configuration différente.

## Inventaire statique des modules

Analyse AST des imports/exports relatifs à partir des entrées web, API, serveurs et Vite : 190 modules source examinés, 184 atteignables dans le graphe importé, 8 candidats non atteignables. Cette analyse ne détecte pas tous les accès par chaîne dynamique, conventions de plugins ou consommation externe : **aucun de ces candidats ne doit être supprimé sans vérification additionnelle**.

- `src/components/spark/DoomEmblem.tsx` — seulement référencé par `SiSparkUnifiedForge`; cette forge et l’emblème sont également présents dans les assertions du test V13.
- `src/spark/SiSparkUnifiedForge.tsx` — sans consommateur applicatif statique repéré; le test V13 référence explicitement le fichier.
- `src/engines/sysml/SysMLUnifiedCanvas.tsx` — sans import applicatif repéré; le test V12 SysML vérifie explicitement ce module.
- `src/sysml/SysMLFullDiagramStudio.tsx` — sans import applicatif repéré; vérifier son statut public/test avant toute suppression.
- `src/sysml/SysMLHomeWorkshop.tsx` — aucun consommateur statique repéré; vérifier les points d’entrée et historiques avant décision.
- `src/core/index.ts` et `src/resources/index.ts` — barils d’exports potentiellement destinés à la consommation publique; à conserver jusqu’à vérification de leurs contrats.
- `src/vite-env.d.ts` — déclaration d’environnement TypeScript, non-module d’exécution; son exclusion du graphe runtime est attendue.

Le canevas SysML actuellement consommé par `SysMLWorkspaceHub` est `src/engines/sysml/SysMLStudioCanvas.tsx`; il ne faut pas le confondre avec le candidat `SysMLUnifiedCanvas.tsx`.

## Points de structure

- Avant réforme : environ 121 037 lignes dans `src/`, 196 fichiers suivis sous `src/`; 34 fichiers d’au moins 1 000 lignes et 5 d’au moins 2 000.
- Les ateliers utilisent déjà du chargement paresseux à la frontière de navigation, et Arduino Studio est chargé paresseusement sous Advanced Modeling.
- Le point de restauration avait 8 fichiers de tests Node, environ 2 270 lignes de tests. La couverture des calculs et services est plus forte que celle des interactions UI réelles; le parcours d’accueil vers Arduino n’avait pas de test dédié.

## Règle de réforme

Découper une fonctionnalité à la fois, préserver les pages et contrats existants, supprimer uniquement les fichiers confirmés morts, et comparer de nouveau les étapes TypeScript et Vite séparément. Ne pas conclure à une amélioration de build sans mesures répétées dans le même environnement.

## Avancement du lot local — 2026-12-05

- Suppression de l’animation `NeuralMeshCanvas` de l’accueil et réduction des décorations de survol qui forçaient des mises à jour continues; conservation de la navigation et des ateliers.
- Extraction de l’accueil en composants fonctionnels intégrés : `HomeHero.tsx` (85 lignes), `HomeEngineeringSpaces.tsx` (208), `HomeKinematicsTools.tsx` (327), `HomeFooter.tsx` (107). `HomePage.tsx` est passé de 1 181 lignes dans ce lot à 610 lignes; les composants gardent les actions/callbacks existants.
- CTA Arduino testé pour ouvrir le volet Arduino intégré à Advanced Modeling; pas de seconde application.
- Contrôle de compte du header étiqueté pour l’accessibilité; cohérence et taille des icônes d’action traitées dans les styles partagés.
- Le routage OpenRouter est désormais marqué vision-capable dans les métadonnées client et serveur afin qu’un modèle multimodal sélectionné (ex. Qwen2.5-VL) puisse recevoir l’image. La compatibilité image dépend toujours du modèle OpenRouter choisi; ne pas en déduire que chaque modèle supporte la vision.
- Après ces modifications : `npm run typecheck` réussi; `test:home-navigation` réussi (2/2); V10, V12, V13, V14 et V15 exécutés ensemble avec succès (46/46). `git diff --check` propre.
- Aucun nouveau build Vite réussi ni nouvelle mesure RSS/durée obtenue pour ce lot. La tentative de build documentée plus haut reste un échec et ne prouve aucune amélioration de build.
- Aucun commit, push ou déploiement de ces modifications locales n’a été effectué. Le point de restauration demeure le commit et déploiement cités plus haut.
