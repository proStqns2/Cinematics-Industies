# Intro Statut Immersive — ADR-001 : stockage et livraison du média d’introduction

**Date :** 5 décembre 2026 (UTC)  
**Statut :** DIRECTION APPROUVÉE par l’utilisateur — Vercel Blob public retenu le 5 décembre 2026 ; provisionnement et intégration encore en attente.  
**Périmètre :** uniquement le média de l’introduction ouverte par l’icône personnelle près du logo SI-STUDIO. Ne change pas l’emplacement du bouton ni les autres fonctionnalités.  
**Prérequis satisfait :** l’étape 0 (audit) est validée ; l’utilisateur a choisi Vercel Blob public et déclare détenir les droits de la vidéo et de sa bande-son. Cette déclaration est consignée comme attestation de l’utilisateur, aucun justificatif tiers n’a été joint.  
**Aucun média n’a été transféré et aucune modification applicative n’a été autorisée ou effectuée dans cette étape.**

## Contexte établi

- Le site est une SPA React/Vite déployée avec Vercel (`vercel.json`), et les médias actuels se trouvent sous `public/videos/` dans le dépôt.
- La configuration Vercel définit aujourd’hui pour `/videos/*` un cache public immutable d’un an et `Accept-Ranges: bytes`. Les fichiers vidéo sont donc livrés comme ressources statiques de ce déploiement ; ils sont suivis dans Git et restent dans l’historique.
- L’utilisateur a choisi `intro.mp4` dans Google Drive (3 981 631 octets, 1920×1080, H.264, 7,9 s, piste AAC stéréo) comme source. Il faut **ne pas** servir ce fichier depuis Drive ni un chemin disque.
- Le dépôt utilise déjà `@supabase/supabase-js`, mais cela ne prouve pas qu’un bucket Storage public est configuré ni autorisé pour ce média. `@vercel/blob` n’apparaît pas dans les dépendances inspectées.
- Le média destiné à une intro publique doit être accessible sans jeton secret côté navigateur. Cela signifie qu’une URL de média publique peut être consultée/téléchargée par quiconque la connaît ; les droits de la vidéo et de sa bande-son doivent donc être documentés avant publication.
- Le fichier choisi fait environ 4 MB ; le trafic futur, la région de stockage, le plan Vercel actif et le volume de lecture sont inconnus. La documentation tarifaire Vercel consultée indique pour Hobby 1 GB/mois de stockage et 10 GB/mois de Blob Data Transfer inclus, puis des plafonds d’usage ; tarifs à la demande affichés : 0,023 USD/GB stockage, 0,40 USD/1M opérations simples, 5 USD/1M opérations avancées et 0,05 USD/GB de Blob Data Transfer. Le plan du compte n’étant pas établi et les consultations n’étant pas mesurées, aucun coût mensuel réel n’est affirmé.

## Options comparées

| Option | Avantages | Coûts/risques/contraintes | Évaluation |
|---|---|---|---|
| **A — Continuer à livrer depuis `public/videos/` sur Vercel** | Simple ; l’application et les actifs restent sur le même domaine ; le dépôt configure déjà un cache immutable et `Accept-Ranges`. Aucun nouveau service. | Les octets restent versionnés dans Git et dans l’historique ; le média participe aux déploiements du site ; ne respecte pas l’exigence de sortir les assets vidéo de l’historique Git. Le comportement réel Range/206 en production reste à tester malgré les headers configurés. | **Rejeté pour la livraison pérenne** ; reste seulement le comportement actuel avant migration autorisée. |
| **B — Vercel Blob, store public pour les seules ressources d’intro** | Intégration naturelle avec le fournisseur de déploiement actuel ; URL média indépendante du build et du dépôt ; livraison par CDN Vercel ; la documentation annonce la prise en charge des requêtes Range et recommande les blobs publics pour les médias/vidéos publics. Les objets peuvent être nommés de façon immuable/versionnée. | Accès public par URL ; transferts sortants et opérations ont une tarification variable, à vérifier sur le plan et l’usage réels ; dépendance et URL liées au fournisseur ; versions remplacées/deletes peuvent rester servies un certain délai par le cache. Les droits doivent être réglés avant upload public. | **Recommandé sous réserve d’approbation.** Le plus petit changement opérationnel pour une SPA déjà sur Vercel et un média public de faible volume prévisible. |
| **C — Supabase Storage, bucket public dédié `intro-media`** | Service déjà présent dans l’écosystème du dépôt ; URL HTTP publique sans lien Drive ; CDN Storage intégré ; bucket dédié et objets versionnés possibles. Les règles de bucket peuvent limiter les écritures/listings même si la lecture publique est permise. | Couplage à un projet Supabase/région qui n’a pas encore été confirmé pour cet usage ; bucket public lisible par toute personne qui a l’URL ; coûts de stockage/egress selon le plan ; invalidation/TTL à gouverner ; prise en charge effective des requêtes vidéo Range à démontrer par test. | **Alternative valide** si l’utilisateur préfère centraliser les actifs avec le projet Supabase existant et que le test vidéo Range/CORS réussit. |
| **D — Cloudflare R2 avec domaine média personnalisé et cache Cloudflare** | Stockage objet séparé du dépôt et de l’app ; accès par domaine sous contrôle du compte Cloudflare ; règles de cache/CORS configurables ; séparation claire du cycle de livraison des médias. | Nouveau fournisseur, domaine/zone Cloudflare, secrets et opération de déploiement à gérer ; compte/zone non confirmés ; accès public/CORS/cache à configurer correctement ; tests Range et invalidation requis. Plus de mise en place qu’un store Vercel Blob pour un seul média. | **À reconsidérer si** le volume/egress, le domaine média indépendant ou une stratégie multi-hébergeur le justifient ; non recommandé par défaut à ce stade. |
| **E — Google Drive, disque local ou chemin local direct** | Aucun avantage acceptable pour la livraison applicative dans ce périmètre. | Liens et chemins instables/non conçus comme CDN de production ; enfreint explicitement la contrainte utilisateur. | **Interdit.** |

## Recommandation proposée

Choisir **B — Vercel Blob public** pour servir le média approuvé, sous une URL d’actif publique versionnée et mise en cache. Garder le contrôle de publication/upload côté propriétaire du compte ou pipeline privé : aucun jeton Blob dans `VITE_*`, navigateur, code source ou logs. La SPA ne ferait que référencer l’URL publique du fichier ; le média ne serait ni inclus dans Git ni téléchargé depuis Google Drive au runtime.

La recommandation est conditionnelle :

1. l’utilisateur approuve explicitement le choix de stockage et l’accès public du média ;
2. les droits de la vidéo et de sa bande-son sont documentés avant l’upload public ;
3. un test d’acceptation vérifie les requêtes Range, MIME `video/mp4`, cache, comportement mobile/desktop et contrôles audio dans les navigateurs ;
4. le nouveau média est activé derrière un feature flag, sans déplacer le bouton ni modifier d’autres fonctionnalités ;
5. le transfert/upload est hors Git, les URLs sont versionnées et un repli réversible est défini avant bascule.

Si un bucket Supabase existe déjà pour ce besoin et que l’utilisateur le préfère, l’option C peut remplacer cette recommandation après le même test 206/CORS/cache et un examen des politiques d’accès. Aucun choix n’est présumé au vu de la simple présence du SDK Supabase.

## Garde-fous d’implémentation à faire approuver séparément

- Créer un chemin média dédié à cet intro ; refuser les destinations Drive/disque local ; n’y déposer que le fichier source approuvé et ses dérivés validés.
- Versionner le nom de l’objet (par exemple `intro/ryad-intro-v1.mp4`) au lieu d’écraser une URL cacheable. Ne pas rendre l’objet listable si le service le permet, même si la lecture par URL reste publique.
- Ne pas fournir de lien d’upload direct permanent dans le client ; garder les clés/token de stockage strictement côté serveur ou poste d’administration.
- Pour la ressource lue par le navigateur : valider `Content-Type: video/mp4`, réponses `206 Partial Content` aux requêtes `Range`, `Content-Range`, `Accept-Ranges`, et une politique CORS/COEP compatible si le navigateur et les contrôles retenus en ont besoin.
- Mesurer le débit/poids du média desktop/mobile, le délai avant premières images, la lecture interrompue/reprise et le cache au moins sur Chromium desktop et mobile à 1920, 1280 et 390 px. Ne pas annoncer de budget atteint avant mesure.
- Maintenir le démarrage muet conforme à l’état du site ; le son reste déclenché explicitement par geste utilisateur. Si le chargement média échoue, permettre « Passer l’intro » et montrer le profil, sans empêcher l’accès au contenu.
- Revenir au comportement pré-migration si le feature flag est désactivé ; ne pas effacer l’ancien contenu avant validation du nouveau parcours. Une éventuelle suppression ultérieure de MMM du Git history est une opération distincte et devra être approuvée expressément.

## Critères de décision d’implémentation

Avant toute migration, capturer avec Playwright sur le vrai domaine média :

1. `HEAD`/GET complet : statut attendu, `Content-Type`, longueur, cache ;
2. GET `Range: bytes=0-1` : **206**, `Content-Range` valide et deux octets ; vérifier aussi la reprise/seek réelle via `<video>` ;
3. lecture en navigateur sur 1920×1080, 1280×800 et 390×844, pas de scroll horizontal de page introduit ;
4. flux source réel, son muet au départ puis activation uniquement après clic ; fin naturelle, « Passer », « Rejouer », profil DOM et focus/fermeture ;
5. pas d’erreur console applicative, pas d’échec réseau média ; preuve d’un parcours Playwright réel, capture/vidéo, et test automatisé reproductible ;
6. vérification du repli feature flag, règles cache/versionnement, licences et absence de secrets/client upload non autorisé.

## Sources techniques consultées

- Vercel Blob : [documentation principale](https://vercel.com/docs/vercel-blob), [stockage public et CDN/cache](https://vercel.com/docs/vercel-blob/public-storage), [exemples/documentation Range](https://vercel.com/docs/vercel-blob/examples).
- Supabase Storage : [CDN fundamentals](https://supabase.com/docs/guides/storage/cdn/fundamentals), [bucket public/privé](https://supabase.com/docs/guides/storage/buckets/fundamentals), [accès aux objets](https://supabase.com/docs/guides/storage/serving/downloads).
- Cloudflare R2 : [public buckets et domaine personnalisé](https://developers.cloudflare.com/r2/buckets/public-buckets/), [CORS](https://developers.cloudflare.com/r2/buckets/cors/).

La documentation fournisseur indique des capacités produit, pas une validation de ce projet. L’acceptation repose sur le test réel des réponses et du parcours navigateur avant bascule.

## Décision enregistrée et prochain prérequis

- [x] L’utilisateur a approuvé **B — Vercel Blob public**.
- [x] L’utilisateur a déclaré détenir les droits nécessaires sur la vidéo et la bande-son intégrée. Attestation enregistrée ici ; aucun document tiers n’a été fourni.
- [ ] Il manque un Blob store et le fichier téléversé sous une URL publique versionnée. L’intégration Vercel disponible dans cette session ne propose pas d’opération de création de Blob store/téléversement, et aucun Vercel CLI n’est installé localement. Aucun secret/token n’a été demandé ni lu.

**Action nécessaire côté propriétaire du compte :** créer/choisir un store public Vercel Blob dans le tableau de bord et y téléverser le `intro.mp4` approuvé, puis fournir uniquement l’URL publique du blob (ne pas partager de token). Aucun code applicatif ni pipeline n’a été modifié. Le parcours réel et le test Range/206 seront réalisés après réception de cette URL, sous l’étape d’intégration qui devra à son tour être validée.
