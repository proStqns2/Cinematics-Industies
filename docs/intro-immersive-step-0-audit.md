# Intro Statut Immersive — rapport d’audit, étape 0

**Date :** 5 décembre 2026  
**Périmètre :** bouton personnel « Qui a développé ce site ? » près du logo SI-STUDIO et l’expérience ouverte par ce bouton.  
**Code applicatif modifié :** non. L’audit a été réalisé sans changement de code.

## État des lieux

- `src/components/TopNavHeader.tsx` contient l’icône Lightbulb, son libellé accessible et l’appel d’ouverture ; `src/App.tsx` monte `DeveloperPage` ; l’emplacement près du logo est confirmé.
- `src/components/DeveloperPage.tsx` gère l’intro plein écran, le démarrage muet, « Activer le son », « Passer l’intro » et « Rejouer l’intro ».
- `src/config/intro.ts` sélectionne un média selon le viewport et certaines conditions de connexion/préchauffage.
- Les médias présents dans le dépôt sont `public/videos/MMM.mp4`, `MMM-mobile.mp4` et `MMM-poster.jpg`. L’utilisateur a ensuite confirmé `intro.mp4` sur Google Drive comme source souhaitée. Le parcours du site utilise encore les médias MMM : le fichier sélectionné n’a pas été intégré.

## Mesures des médias

| Fichier | Mesures vérifiées |
|---|---|
| `MMM.mp4` | 2 979 452 octets ; 1920×1080 ; H.264 High/yuv420p, 30 i/s ; 7,9 s ; aucun flux audio. |
| `MMM-mobile.mp4` | 951 961 octets ; 1280×720 ; H.264 Main/yuv420p, 30 i/s ; 7,9 s ; aucun flux audio. |
| `MMM-poster.jpg` | JPEG 1280×720 ; 30 186 octets. |
| `intro.mp4` (Google Drive, source choisie) | 3 981 631 octets ; 1920×1080 ; H.264 High, 30 i/s ; AAC-LC stéréo 48 kHz (~126 kbit/s) ; 7,9 s ; débit global ~4,03 Mbit/s. |

Le fichier Drive choisi a été récupéré temporairement pour analyse puis retiré du workspace ; aucun média n’a été ajouté au dépôt. Des images extraites montrent le plan sombre d’un vaisseau, visuellement cohérent avec le contenu des MMM. À ~3,5 s, l’image est très sombre/floue ; vers 7 s, un sujet central apparaît avec des bandes latérales floutées.

Analyse de luminance simple sur les 237 images de `intro.mp4` : moyenne globale ~51,6/255 ; plus grand saut de moyenne entre images adjacentes ~10/255 ; aucun saut ≥12/255. Détection de scène au seuil 0,10 : six images signalées entre 3,4 et 3,833 s. Ce repérage ne constitue ni une certification anti-flash ni un diagnostic définitif d’artefact.

Analyse technique de son de `intro.mp4` : volume moyen mesuré −17,3 dBFS, crête −5,6 dBFS. L’écoute et l’identification subjective du contenu sonore n’ont pas été réalisées ; les mesures ne déterminent ni les droits ni la convenance du mix.

L’utilisateur a d’abord nommé « LUZ ROJA ULTRA SLOWED », puis a choisi explicitement de conserver seulement la bande-son d’origine de `intro.mp4`, sans musique ajoutée. En conséquence, « LUZ ROJA (Ultra Slowed) » n’est pas retenu pour l’intégration actuelle.

## Parcours navigateur et captures de l’état actuel

Parcours Playwright/Chromium réel sur l’application locale : ouverture, clic sur l’icône, lecture vidéo observée, « Passer l’intro », affichage du profil, fermeture puis réouverture. Dans cette session, la réouverture affiche le profil sans remonter la vidéo. Le test a utilisé le média actuel du site, `MMM.mp4`/`MMM-mobile.mp4`, et non le fichier Drive sélectionné.

| Viewport | Mesures observées |
|---|---|
| 1920×1080 | Barre haute 65 px ; bouton x≈214, y=18, 28×28 ; aucun débordement horizontal du document. |
| 1280×800 | Barre haute 65 px ; bouton x≈214, y=18, 28×28 ; menu bureau débordant à droite (nav jusqu’à x≈1370, outils jusqu’à x≈1615), visuellement coupé ; le document reste large de 1280 px. Observation signalée uniquement, sans correction hors périmètre. |
| 390×844 | Barre haute 65 px ; nav principale masquée, menu compact présent ; bouton x≈146, y=18, 28×28 ; aucun débordement horizontal du document. |

Sur le parcours actuel, `MMM.mp4` démarre en lecture, muet (`muted=true`, `volume=1`), 7,9 s, et une requête GET locale renvoie 200 avec `Content-Length: 2 979 452`. À 390 px, le flux `MMM-mobile.mp4` est 1280×720 et l’élément couvre le viewport avec `object-fit: contain`. Les deux clips MMM n’ont pas de flux audio ; le contrôle « Activer le son » n’a donc pas été validé fonctionnellement avec ces clips. Le `intro.mp4` choisi possède une piste AAC mais n’est pas encore raccordé au parcours navigateur.

Captures originales Playwright conservées sous `.artifacts/intro-audit/` (dossier ignoré par Git) :

- `baseline-1920x1080.png`, `baseline-1280x800.png`, `baseline-390x844.png`
- `intro-playing-1920x1080.png`, `intro-playing-390x844.png`
- `profile-after-skip-390x844.png`

## Ce qui ne marche pas encore

- **Source pas encore utilisée par l’application :** `intro.mp4` est la source choisie et son contenu a été analysé techniquement, mais les captures et le parcours navigateur montrent encore les MMM. Il faudra tester le véritable fichier dans le parcours, dans une étape ultérieure autorisée.
- **Droits de la source :** la sélection depuis Google Drive ne prouve pas les droits de diffusion de la vidéo ni de sa bande-son. La provenance/licence doit être documentée avant une diffusion publique.
- **Console non propre :** la requête de polices Google Fonts échoue dans cet environnement (`ERR_CONNECTION_CLOSED`) et produit « Failed to load resource ». Aucun `pageerror` applicatif n’a été relevé pendant les parcours observés, mais la console n’est donc pas sans erreur.
- **Validation de livraison non atteinte :** aucun test automatisé n’a été ajouté et aucune preuve vidéo n’a été enregistrée. Le parcours réel testé est manuel ; le parcours complet jusqu’à la fin naturelle du média choisi et une console propre restent à vérifier.
- **Stockage/CDN et ADR :** aucune décision ; aucun média n’a été déplacé ni servi depuis un lien Drive. La comparaison et l’ADR doivent précéder tout pipeline.
- **Responsive existant :** le débordement du menu à 1280 px est signalé, mais non corrigé car hors du périmètre demandé.

## Décisions enregistrées et validation attendue

1. **Source :** `intro.mp4` dans Google Drive, confirmé par l’utilisateur.
2. **Son :** conserver uniquement l’audio intégré à cette vidéo ; ne pas ajouter « LUZ ROJA (Ultra Slowed) ».
3. **Aucun changement applicatif** n’a été effectué ; aucune étape suivante ne doit commencer avant validation explicite de ce rapport.

Les droits du fichier sélectionné restent à documenter avant diffusion publique. Le rapport clôt l’audit de l’état initial, pas la validation de livraison finale.