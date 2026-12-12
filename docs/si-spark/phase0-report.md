# SI-Spark · Phase 0 — diagnostic avec preuves

État au 2026-12-05. Diagnostic du checkout actif `arena/49fa6515-cinematics-industies`, pas d’une session navigateur de production.

## Conclusion courte

Le clic d’envoi est câblé et le pipeline local de bielle-manivelle fonctionne dans le checkout. Je n’ai donc **pas pu reproduire « aucun résultat » dans le code actif**. L’erreur distante est transformée en synthèse locale et devrait afficher un modèle éditable. En revanche, deux défauts vérifiables rendent l’expérience trompeuse :

1. Le badge supérieur `READY` était calculé à partir d’états d’un autre atelier (`busy/error` dans `CinematicsSparkWorkshop`), sans rapport avec le statut du provider.
2. Avec le provider `Auto`, `qwenSparkEngine.ts` envoyait `preferredModel: ''`. Le choix visible « Qwen 2.5 Coder 32B » ne pilotait donc pas le Smart Router. Ce n’est pas une preuve que le schéma ne pouvait pas apparaître, mais c’est une divergence d’interface/API réelle.

Une cause d’environnement est également avérée : Vercel indique que le domaine de production (`cinematics-industies.vercel.app`) pointe sur `main`, commit `2358958cbd0428b0551a7d5d8f0f23e14e198b3b`; le checkout actif est sur une autre branche. Son déploiement Preview du commit `8ebd5a68b7a9647629909f7e3dbd815f74ab4a81` est `READY`, mais il ne remplace pas la production. La capture prise sur le domaine principal ne prouve donc pas le comportement du code de cette branche.

## Chaîne d’envoi vérifiée

| Étape | Preuve dans le checkout | Résultat observé |
|---|---|---|
| Handler | `SiSparkPromptWorkbench.tsx` : `<form onSubmit>` appelle `generate()`; Entrée sans Maj appelle le même handler. Le bouton submit est désactivé uniquement si la consigne et l’image sont toutes deux absentes, ou pendant une génération. | La saisie et l’envoi sont reliés; aucun bouton d’envoi « mort » trouvé par lecture du handler. |
| Construction du prompt | `qwenSparkEngine.ts` compose la cible, le contrat de schéma et la consigne puis envoie JSON à `/api/v1/llm/route`. | Le texte « schéma cinématique d’une bielle-manivelle » est classé comme cible cinématique par la règle `auto`. |
| Provider | `llmProviderGateway.mjs` renvoie `reason: no_provider_configured` lorsque le serveur n’a aucune clé/configuration compatible. La route Express traduit ce cas en HTTP 503. | Reproduction **dans la fonction gateway, sans appel réseau** : `ok=false`, `reason=no_provider_configured`, erreur indiquant que le mode local reste actif. Pas un relevé HTTP de la production. |
| Parsing / réparation | `parseEnvelope` valide l’enveloppe et les données par Zod. Le code précédent n’essayait qu’une seule réparation et ne transmettait pas l’erreur Zod au modèle. | Défaut confirmé dans le code; corrigé en Phase 1 avec au plus deux essais de réparation et détail de validation. |
| Repli et rendu local | En cas d’erreur du provider, le workbench appelle `runSparkMission1Mechanical` avec clé vide; le synthétiseur local reconnait `bielle`/`manivelle`, choisit le preset `slider-crank`, dérive SysML et génère le SVG. | Reproduction SSR Vite : `mode=local-engine`, `preset=slider-crank`, **4 solides, 4 liaisons**, SVG de **7 974 caractères**; le modèle porte une note expliquant qu’il vient d’un gabarit prédéfini. Aucun provider ni pixel d’image simulé. |

### Ce qui n’a pas été mesuré sur la page publique

- Je n’ai pas ouvert le site dans un navigateur avec DevTools/Playwright : Playwright/Puppeteer ne sont pas installés dans ce checkout.
- Je n’ai pas envoyé de requête HTTP à `cinematics-industies.vercel.app`, aux API providers, ni contrôlé CORS/401/403/429/503/timeout sur la production. L’accès réseau sortant disponible ici est limité; le statut `no_provider_configured` ci-dessus est un résultat in-process, pas une capture réseau.
- Aucun relevé réel de console, modèle HF « loading », JSON fournisseur ou erreur avalée n’est disponible. Les `catch` vides repérés dans le pipeline vision ancien masquaient le motif d’indisponibilité; la voie Forge courante journalise désormais l’erreur distante avant le repli.

## Audit des éléments visibles dans la capture

| Élément | Comportement attendu | Comportement réel dans le checkout avant correction | Cause / correction Phase 1 |
|---|---|---|---|
| Bouton `SI-Spark Forge` | Revenir au composeur Forge | `setStudioMode('forge')` | Relié; gardé. |
| Sélecteur `Forge Prompt → Résultat` | Changer de module et revenir au Forge | La valeur contrôle `studioMode` | Relié; gardé. |
| Bouton `SI-SimLab` | Naviguer vers l’atelier de simulation | Appelle `onOpenAdvancedModeling('simlab')` quand la prop existe | Relié sur l’intégration qui l’affiche; le bouton est masqué si la prop est absente. |
| Thème `Trône DOOM (Émeraude)` | Piloter le preset d’ambiance | Modifiait l’état, mais le changement depuis la barre ne persistait pas dans `localStorage` | Défaut corrigé : persistance explicite du preset. |
| `FOND ON/OFF` | Masquer/afficher le fond | Modifiait l’état, mais le clic de la barre/inspecteur ne persistait pas toujours le choix | Défaut corrigé : persistance explicite activée; couches du fond restent dans `DoomSparkBackdrop`. |
| Pastille `READY` | Refléter l’état du fournisseur/traitement | Calculée par des états de l’ancien atelier, pas par le routeur Forge | Faux signal corrigé : `FORGE · SAISIE`; statut provider distinct dans le composeur (`configuré · non testé`, absent ou API indisponible). |
| Icône palette (si thème Spark actif) | Basculer le thème du site | Appelle le callback parent | Reliée; la persistance dépend de l’intégration parente, non mesurée dans cette phase. |
| Icône panneau latéral | Ouvrir/fermer l’inspecteur | `setInspectorOpen` pilote réellement le panneau clés/diagnostics/fond | Reliée. |
| Fournisseur `Auto / HF / OpenRouter / Ollama` | Sélectionner la politique/provider | La sélection est transmise; `Ollama` est un service côté gateway, pas un Ollama localhost du navigateur | Relié, avec dépendance serveur/configuration. Ajout de `Local déterministe` sans provider. L’option Ollama indique désormais « passerelle privée ». |
| Modèle Qwen / Gemini | Choisir le modèle affiché | En mode Auto, la config envoyait une chaîne vide : le choix visible était ignoré | Défaut corrigé côté UX : Auto affiche « modèle Smart Router » et désactive le picker; les choix de modèle ne sont actifs que pour un provider explicite. |
| Bouton clés / API | Ouvrir coffre et tester/sauver les clés | Ouvre le panneau; les erreurs asynchrones de refresh/test/save pouvaient devenir des rejets non gérés | Relié; catches ajoutés pour afficher un retour explicite au lieu d’une erreur silencieuse. |
| `Image / plan 2D` | Choisir PNG/JPG/WebP pour une analyse | Ouvre l’input fichier; collage image aussi géré; un modèle de vision distant est requis pour lire les pixels | Relié pour joindre/analyser avec provider vision; n’est pas un générateur d’image. Le mode local refuse une demande image seule et n’envoie pas l’image au synthétiseur. |
| Cible `Auto` | Déduire cinématique/architecture | Règle locale simple par mots-clés, pas un agent de routage sémantique général | Reliée mais limitée; conservée et documentée comme heuristique. |
| Envoyer / Entrée | Lancer puis afficher le résultat | Handler relié; l’échec API bascule localement, mais le modèle affiché et `READY` pouvaient brouiller le diagnostic | Relié; ajout d’un mode local explicite, d’Arrêter, d’un état de requête fini et d’un libellé de réessai. |
| Puces Slides / Image / Video / Webpage / Playbook | Aider à lancer le bon type de création | Inséraient/sélectionnaient une consigne; les modes Slides/Video/Webpage/Playbook ne produisent pas encore le média/document promis | Ce sont des raccourcis de consigne, pas des générateurs multimédias. Le texte d’aide le dit maintenant explicitement. |

Les choix `Live & Workers` et `Labo Tech` du sélecteur de modules étaient visibles même lorsque le contrôleur optionnel était absent. Les options sont désormais conditionnelles à la présence du contrôleur.

## Fixes Phase 1 dans le code actif

- Ajout d’un provider `Local déterministe · sans clé / sans réseau`; pas d’appel LLM pour générer un mécanisme textuel local.
- Message bloquant utile si une image seule est soumise au mode local : il demande une description ou un provider vision configuré, sans inventer une analyse.
- Picker de modèle non ambigu : Auto laisse le Smart Router choisir; provider/modèle explicite reste sélectionnable; Ollama est décrit comme passerelle côté serveur.
- Machine d’état finie `idle → routing → validating/repairing → local/rendering → done/error/aborted`, bouton Arrêter pendant la requête distante et bouton de soumission libellé Réessayer après erreur. Le endpoint actuel reste une réponse JSON complète; **pas de streaming SSE**.
- Auto-réparation Zod bornée à deux reprises; l’erreur de validation est communiquée et le JSON précédent est explicitement traité comme donnée non fiable.
- Status provider libellé « configuré · non testé », « aucune clé distante », ou « statut serveur indisponible »; aucun faux statut de santé.
- Erreurs de refresh, test et sauvegarde du panneau provider visibles dans l’interface.
- Persistance des contrôles fond/preset; modes Live/Arcade masqués si leur contrôleur manque.

## Vérification après Phase 1

- `npm run typecheck` : **réussi** (`tsc -b --noEmit`).
- `node --experimental-strip-types --test tests/si-spark-phase1.test.mjs` : **4/4 réussis**; le test SSR Vite confirme le mécanisme local offline, et les tests de l’interface vérifient les libellés/branches contrôlables statiquement.
- `node --experimental-strip-types --test tests/v15-spark-qwen-and-ueg.test.mjs` : **5/5 réussis**.
- `node --test tests/v8-sysml-copilot-and-llm.test.mjs tests/v6-express-and-solvers.test.mjs` : **26/26 réussis** (deux suites).
- `git diff --check` : **réussi**.
- `npm run build` : `tsc -b` est passé; l’étape Vite a transformé 2 789 modules puis a été **tuée par la limite mémoire de l’environnement** pendant le rendu. Une deuxième tentative avec heap Node limité à 1 400 Mo a échoué explicitement par `JavaScript heap out of memory` pendant `vite build`. Le build production complet n’est donc pas validé; les avertissements Rollup affichés concernent des annotations PURE dans les dépendances Zod.
- Pas de navigateur/DevTools/Playwright : aucun test visuel/interactif réel, aucune console observée, aucune trace HTTP sur le déploiement Vercel. Le tableau d’UI est l’audit des handlers/branches dans le code, pas une validation manuelle par clic.

Les docs provider actuelles, URLs/quota/CORS, streaming et disponibilité de modèles n’ont pas été revalidés auprès des fournisseurs externes; aucune nouvelle famille provider n’a été ajoutée. Le statut READY du déploiement Vercel précédent ne couvre pas ces changements locaux.
