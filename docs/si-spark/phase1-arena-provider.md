# SI-Spark — Phase 1, première tranche Arena

## Objectif

Brancher explicitement le routeur Arena au moteur SI-Spark tout en gardant la génération et la validation en place, sans modifier le thème ni les autres pages. Cette tranche rend le provider sélectionnable; elle ne constitue pas une validation d’une génération Arena réelle ni une garantie de qualité mécanique.

## Implémenté

- Ajout du provider `arena` au registre serveur et au catalogue client. La passerelle utilise `ARENA_API_KEY` uniquement depuis `process.env` côté serveur, ou reçoit une clé BYOK par header transitoire `x-arena-key`; le coffre BYOK existant demeure en session chiffrée.
- Routage vers `https://api.arena.ai/v1/chat/completions`, modèle par défaut `coding-router-preview`, sur choix explicite Arena seulement.
- Auto n’appelle pas Arena, même si une clé serveur est configurée. Un appel explicitement sélectionné Arena n’est pas redirigé vers un autre fournisseur après échec.
- Une seule tentative fournisseur/modèle par requête Arena : pas de retry de transport ni de modèles alternatifs. SI-Spark désactive aussi les réparations JSON automatiques pour ce provider afin d’éviter plusieurs appels facturables.
- Aucun mode JSON strict n’est annoncé pour Arena. Le texte généré continue de passer dans le parseur et les schémas Zod SI-Spark existants.
- La vision reste désactivée pour Arena dans le catalogue : les éléments vérifiés ne garantissent pas la modalité image pour le routeur/modèle sélectionné. Un croquis ne sera donc pas envoyé à Arena ni présenté comme analysé.
- Le sélecteur et le panneau fournisseurs exposent la nouvelle option, et son coût est signalé comme dépendant du solde workspace; aucune gratuité n’est promise.

## Validation et limites

Tests déterministes ciblés : la clé ne fuit pas dans le catalogue/résultat, Auto n’envoie aucune requête Arena, le choix explicite forme l’URL et l’authentification côté serveur, aucune directive `response_format` n’est envoyée, aucune cascade ou seconde tentative ne se produit, et Arena n’est pas pris pour un provider vision.

Aucun appel réel à Arena n’a été fait : pas de clé utilisée, de crédit dépensé, ni de modèle/capacité du workspace vérifié. Le build Vercel de la correction Phase 0 a terminé `Ready` et le PR #5 a été intégré à `main`. La Preview est protégée par authentification Vercel pour les accès externes de cette session; le statut Ready a été vérifié, mais le rendu visuel/public de cette Preview n’a pas pu être inspecté.

## Suite Phase 1

1. Une fois une clé Arena configurée côté serveur ou fournie par BYOK, valider explicitement la disponibilité et la facturation du modèle avant un essai demandé par l’utilisateur.
2. Tester un prompt texte réel contrôlé et la validation Zod; ne pas tenter la vision avec Arena tant que la modalité exacte n’est pas vérifiée.
3. Continuer ensuite l’orchestration multi-agents déterministe et les vérifications mécaniques; les conclusions IA restent soumises à revue humaine.

Variables documentées : `ARENA_API_KEY`. Aucune valeur de secret n’est incluse dans le dépôt ou ce rapport.
