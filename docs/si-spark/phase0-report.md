# SI-Spark — Phase 0 : diagnostic et correction minimale

Date du diagnostic : 2026-12-05. Périmètre : SI-Spark seulement, branche Arena active `arena/49fa6515-cinematics-industies`. La version de production reste la référence visuelle; aucune autre page ni aucun thème n’a été modifié.

## Résultat principal

La route de statut de la production répond actuellement `ok: true`, `configuredCount: 0`, `totalProviders: 15`. Cela prouve qu’aucun des 15 providers du registre courant n’est configuré côté serveur dans l’environnement de production observé. Le handler de génération envoie normalement la demande à `/api/v1/llm/route`; le routeur retourne `no_provider_configured` quand il ne trouve aucune clé et la route HTTP convertit ce cas en 503. Aucun appel fournisseur réel ne peut donc produire une réponse IA avec cette configuration.

Pour le texte « schéma cinématique d’une bielle-manivelle », le moteur local déterministe fonctionne : le scénario SSR Vite et son test rendent le preset `slider-crank`, **4 solides**, **4 liaisons** et un SVG vectoriel. Cela ne prouve pas que le clic et l’affichage fonctionnent dans le navigateur de production. Je n’ai pas pu reproduire le symptôme exact « écran sans schéma » avec DevTools dans cette session.

Pour une image seule, le code précédent pouvait faire échouer l’appel IA puis passer par une ancienne route vision qui, sans provider, ne lisait pas les pixels. Un gabarit issu du texte/nom du fichier pouvait alors être présenté comme une synthèse locale. C’est une cause concrète de résultat absent ou trompeur pour l’image.

## Parcours vérifié — « schéma cinématique d’une bielle-manivelle »

| Étape | Résultat constaté | Cause / preuve |
|---|---|---|
| Bouton et handler | Le bouton est un vrai `submit`; Entrée lance le même `generate()`. | Dans `SiSparkPromptWorkbench.tsx`, le formulaire appelle `generate`; il n’est pas inerte par lecture du code. Aucun clic navigateur n’a été enregistré. |
| Prompt et cible | `Auto` classe par mots-clés : une bielle-manivelle devient `kinematics`. | Heuristique locale dans le workbench et `qwenSparkEngine.ts`, pas compréhension sémantique générale. |
| Statut provider en production | `GET /api/v1/llm/providers` renvoie **0 provider configuré sur 15**. | Requête GET réelle via l’URL de production; la réponse ne révèle aucune clé. |
| Appel IA texte | Le chemin est `/api/v1/llm/route` → `routeLlmCompletion`. | Le routeur sans provider retourne `no_provider_configured`; la route Express répondrait HTTP **503**. Ce statut 503 est établi par la branche du serveur et le test in-process, pas par une capture du POST production. |
| Réponse fournisseur / statuts | Aucun fournisseur n’étant configuré, aucun appel upstream n’est tenté dans le scénario sans BYOK. | **401/403/429/5xx, quota, CORS et timeout : non observés** sur l’URL publique. Aucun POST de génération n’a été envoyé à la production depuis cette session. |
| Parsing | Si un provider répond, le texte passe dans JSON.parse puis les schémas Zod; une réparation bornée existe. | Vérifié dans `qwenSparkEngine.ts` et par tests existants. Aucun JSON d’un vrai provider n’a été reçu pendant ce diagnostic. |
| Repli texte et rendu | Le moteur déterministe produit `slider-crank`, 4 solides, 4 liaisons, SVG; l’objet `artifact` pilote l’aperçu SVG dans le workbench. | SSR Vite/test local sans clé. Ce n’est ni un résultat IA ni une validation technique d’un mécanisme mesuré. |
| Image | Avant correction, l’échec remote pouvait mener à un proxy de secours sans analyse réelle des pixels. | Le handler d’image ancien masque certains échecs et peut générer un gabarit depuis le nom/texte. Aucun résultat visuel ne doit être revendiqué sans réponse vision valide. |

### Limite de reproduction

`fetch_page` a permis de lire la page publique et le GET de statut, mais cette session ne fournit pas de navigateur instrumenté avec clics, console et panneau réseau. Playwright/Puppeteer et un navigateur Chromium ne sont pas installés dans le dépôt. Je n’affirme donc pas avoir vu un 503 HTTP sur un POST production, un message d’erreur console, ni le rendu vide dans un vrai navigateur. Le test HTTP/provider est simulé localement avec `env: {}`; il n’utilise pas de clé ni un vrai upstream.

## Correction minimale Phase 0

Dans `SiSparkPromptWorkbench.tsx` seulement :

- Si une image seule ne reçoit pas d’enveloppe vision valide, SI-Spark affiche maintenant une erreur explicite et demande une description texte ou un provider vision. Il ne crée plus un mécanisme local depuis le seul nom du fichier.
- Si un provider échoue alors qu’un texte accompagne l’image, le repli local reçoit **texte seulement** (`image: null`). Le message précise que les pixels n’ont pas été analysés; il n’y a pas de seconde tentative via l’ancien proxy vision.
- Si une génération texte distante échoue, le message de conversation expose le motif renvoyé par la passerelle et indique que le résultat disponible est un gabarit déterministe, pas une réponse IA.

Cette correction n’ajoute pas de provider et ne prétend pas rétablir l’inférence distante. Avec 0 provider, l’IA Arena/HF ne peut pas être activée par le front seul. L’ajout du provider Arena et la configuration de secrets restent Phase 1; je m’arrête avant cette phase.

## Audit statique des boutons SI-Spark

| Contrôle | Action observée dans le code | Limite actuelle |
|---|---|---|
| Envoyer / Entrée | Soumet le formulaire et appelle `generate()`. | Sans provider distant, résultat texte déterministe local; une image seule ne peut plus produire un faux résultat. |
| Ajouter image / coller image | Ouvre un input PNG/JPG/WebP et lit le fichier; le bouton Retirer efface la pièce jointe. | Le moteur local ne comprend pas les pixels. Taille actuelle limitée à 3 Mo dans cette UI. |
| Cible et provider | Changent les états `target` et `provider`. | `Auto` est une heuristique; le registre courant ne connaît pas Arena. |
| Modèle IA | Sélectionnable uniquement pour certains providers explicites; en Auto il est désactivé. | Le modèle choisi par le router serveur n’est pas connu avant la réponse. |
| Clés HF & API | Ouvre le panneau de configuration/test BYOK. | Les clés personnelles passent par headers transitoires; elles ne sont pas disponibles à ce diagnostic. Le coffre local préexistant est conservé. |
| Slides / Video / Webpage / Playbook | Remplissent une consigne ou changent de cible. | Raccourcis texte seulement, pas de génération de diaporama, vidéo, image ou site. Le texte d’aide l’indique. |
| Image | Ouvre le sélecteur de fichier. | Ce bouton n’est pas un générateur d’image. |
| Onglets résultat | Changent l’aperçu, la structure et le JSON. | Pas d’édition humaine des liaisons dans cette phase. |
| Exporter | Télécharge le JSON, ou le SVG déterministe pour un mécanisme. | Pas de PNG/PDF dans ce workbench. |
| Appliquer à l’Atelier | Appelle les callbacks SI-Studio pour mécanisme/architecture. | Pour un artefact JSON brut, le bouton est désactivé avec une explication. |
| Nouveau / Nouvelle conversation / fermer le panneau clés | Effacent ou ferment l’état correspondant. | Aucun contrôle mort identifié par inspection statique; ces interactions n’ont pas été cliquées en navigateur. |

## Arena — documentation officielle consultée

- [API Arena](https://platform.arena.ai/docs/api) indique la base OpenAI-compatible `https://api.arena.ai/v1`, l’authentification `Authorization: Bearer`, le modèle routeur `coding-router-preview`, les routes `/v1/chat/completions`, `/v1/responses`, `/v1/models` et une facturation sur le solde du workspace. Les appels directs nécessitent des crédits payants ou promotionnels; aucune gratuité générale n’est promise.
- La documentation précise que `coding-router-preview` est optimisé pour les outils de code et peut se comporter de façon inattendue hors de ce contexte; le routeur Arena ne bascule pas vers un autre modèle si un appel échoue.
- [Configuration OpenCode Arena](https://platform.arena.ai/docs/opencode) décrit, dans cet exemple d’intégration, une entrée `coding-router-preview` avec modalités texte/image et tool calling. Cela ne constitue pas une garantie documentée de JSON Schema strict pour tous les modèles ou toutes les routes API.
- [Erreurs et statuts Arena](https://platform.arena.ai/docs/errors) documente notamment 401/403, 429 avec `Retry-After`, et 500/502/503/504 pour erreurs upstream. Le conseil pour 429/5xx est de respecter `Retry-After`/backoff; la doc précise qu’Arena ne choisit pas automatiquement un autre modèle.
- Les identifiants directs doivent être obtenus par `GET /v1/models` avec une clé valide ou depuis la page Models. **Je n’ai pas appelé cette route** et ne connais donc pas les modèles activés pour ton compte, leur vision/JSON strict, ni les limites de ton workspace. La doc API consultée ne spécifie pas explicitement une garantie JSON Schema; je ne la suppose pas. CORS n’a pas été vérifié; l’architecture actuelle appelle Arena côté serveur, donc le navigateur n’a pas à contacter `api.arena.ai` directement.

**Écart actuel important :** le registre serveur contient `HF_TOKEN` et d’autres providers historiques, mais aucun provider/env `ARENA_API_KEY`. Ajouter cette variable dans Vercel aujourd’hui ne serait pas suffisant : le code actuel ne la lit pas. `HF_TOKEN` est présent dans le catalogue de code, mais y est déclaré sans JSON strict ni vision. La route Arena et le vrai repli HF sont donc à construire/valider en Phase 1 après le « continue ».

## Secrets

Aucun secret réel n’a été trouvé dans les fichiers applicatifs suivis. Les quelques valeurs ressemblant à des clés trouvées par scan sont des placeholders de test explicitement factices; leurs valeurs ne sont pas recopiées ici. La clé postée dans le message n’a pas été utilisée, ajoutée à un fichier, envoyée à un endpoint, ni incluse dans le rapport. Si c’est une vraie clé, révoque-la et crée-en une nouvelle; ne la reposte pas. Pour la prochaine phase, les variables serveur attendues à documenter sont `ARENA_API_KEY` et `HF_TOKEN`; elles devront être lues côté serveur uniquement. L’utilisateur configure lui-même les valeurs Vercel.

## Tests réellement effectués

- `npm run typecheck` : réussi.
- `node --experimental-strip-types --test tests/si-spark-phase1.test.mjs tests/v15-spark-qwen-and-ueg.test.mjs tests/v6-express-and-solvers.test.mjs tests/v8-sysml-copilot-and-llm.test.mjs` : **36 tests réussis, 0 échec**. Inclut la génération SSR locale, le routage sans provider, le fallback sans secret et le garde-fou image-only.
- `git diff --check` : à lancer à nouveau après édition finale du rapport.
- Non effectué : test manuel navigateur/Playwright, capture console/réseau du clic de production, vrai POST Arena/HF, vérification compte/quota du modèle, build Vite complet et audit Lighthouse.

**État à la clôture du diagnostic Phase 0 :** diagnostic documenté et garde-fou image corrigé. Les causes de l’absence d’IA distante sont établies (zéro provider serveur, Arena non câblé); la reproduction visuelle complète reste limitée faute d’accès navigateur/POST instrumenté. À cette date, Phase 1 n’était pas démarrée. L’utilisateur a ensuite autorisé son démarrage; l’implémentation initiale Arena et ses limites sont consignées dans `docs/si-spark/phase1-arena-provider.md`.
