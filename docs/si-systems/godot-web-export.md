# Module Godot Web facultatif

Le dépôt ne contient ni le moteur Godot ni un export compilé. Le bouton « Scène Godot (optionnelle) » ne crée l’iframe qu’après clic et ne démarre que si le fichier d’entrée porte le titre attendu.

## Export à fournir

1. Installer une version stable récente de **Godot 4.x** et ses *Export Templates* strictement de même version (Editor → Manage Export Templates). Inscrire la version retenue dans la note de release de l’export.
2. Ouvrir le projet dans l’éditeur, vérifier **Project → Project Settings → Application → Config → Name** : `SI-STUDIO Godot Web Export`.
3. Dans **Project → Export…**, ajouter le preset **Web**. Dans les options Web, laisser le support threads désactivé (export mono-thread) ; ne pas activer les threads/SIMD partagés pour ce module.
4. Exporter le projet non-debug directement vers `public/godot/v1/index.html`. Si l’éditeur demande de créer les dossiers, accepter. L’export doit placer à côté de cet HTML tous les fichiers générés (`.js`, `.wasm`, `.pck`, éventuelles ressources).
5. Vérifier que l’export s’ouvre seul depuis `/godot/v1/index.html`. Garder le nom du dossier `v1` fixe ; pour remplacer le build déjà publié, incrémenter le dossier (`v2`) et modifier `GODOT_ENTRY` ainsi que la règle de cache, afin de ne pas servir des fichiers périmés sous une URL immuable.
6. Ajouter seulement les fichiers réellement nécessaires au déploiement ; ne pas ajouter les templates Godot ni l’éditeur au dépôt. Le dossier `public/godot/v1/` est l’emplacement attendu.

Le shell personnalisé de l’export doit notifier `window.parent` avec `{ type: 'SI_GODOT_READY', protocolVersion: 1 }` une fois le runtime initialisé. Le parent ne poste alors que `{ type: 'SI_STUDIO_INIT', protocolVersion: 1 }`. Les messages venant d’une iframe `sandbox="allow-scripts"` ont une origine opaque (`"null"`) ; le parent vérifie également `event.source`. Ne pas envoyer de secrets ou de projet confidentiel à cette iframe.

Le build mono-thread n’exige pas COOP/COEP. Le preset Vercel réserve des réponses immuables à `/godot/v1/*`; les fichiers doivent rester versionnés par dossier. Vercel peut négocier une compression Brotli/Gzip selon le fichier et la requête : **après dépôt**, vérifier les réponses réelles (`Content-Type`, `Content-Encoding`, cache) sur le déploiement. Aucun export Godot ni test de compression n’a été effectué ici.
