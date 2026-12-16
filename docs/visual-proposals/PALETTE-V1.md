# PALETTE-V1 · Blueprint continuity

- **ID appliqué :** `PALETTE-V1` (un seul ID dans ce changement)
- **État :** opt-in derrière feature flag; désactivé par défaut.
- **Sélection humaine :** V1 Blueprint, sans autres IDs visuels; le jalon M0 de référence a aussi été autorisé.
- **Application :** `?palette=PALETTE-V1`; revenir au thème actuel en retirant le paramètre. Le flag n’est pas persisté dans les données de projet.
- **Fichiers modifiés :** `src/main.tsx`; `src/extensions/design-system/siTokens.css`; cette note.
- **Aucun changement** des cinq ateliers, des routes/navigation, des thèmes par défaut, des modèles/livrables, de l’ISO 3952 ou des vues SysML. Aucun package/dépendance ajouté.

## Avant / après

Sans query string, l’attribute `data-si-palette` n’est pas défini et les valeurs par défaut restent strictement celles d’avant. Avec le flag, un set de variables de couleur est redéfini avant le rendu React : fonds `#070B14`, surfaces `#10182B` et `#17243A`, cyan `#38BDF8`, cyan liaison `#00F5D4`, ambre `#F59E0B`, succès `#10B981`, erreur `#F43F5E`. Il agit uniquement sur les composants qui consomment ces tokens; les styles hardcodés non tokenisés restent tels quels. Les espacements et le contenu ne changent pas. Le thème spécifiquement marqué `data-si-theme='si-spark'` est exclu de cette surcharge.

## Preuves et métriques

Chromium Playwright, 1440×900, Vite dev, comparaison flag absent/présent :

- Valeurs de tous les tokens testés conformes en mode flag; flag absent en mode défaut.
- **60 boutons** et **19 contrôles de navigation d’atelier** dans les deux états; texte/structure de page inchangés après normalisation des champs API/tabs dynamiques.
- **0 erreur console, 0 exception page** dans les deux états.
- **250 entrées Resource Timing observées** dans chaque capture de comparaison; aucun package ou chunk n’a été ajouté par cette palette. Ces nombres dev ne remplacent pas la taille gzip d’un build production.
- Contraste calculé sur les valeurs déclarées : texte `#E7EDF0` / fond `#070B14` **16,65:1**; texte / surface `#10182B` **14,96:1**; cyan `#38BDF8` / fond **9,19:1**. C’est une vérification mathématique des swatches, pas encore un audit automatisé des vrais contrôles/états de toute l’application.
- Captures : [mode par défaut](../../.artifacts/si-studio-reform-proposals/PALETTE-V1-default-home.png), [flag V1](../../.artifacts/si-studio-reform-proposals/PALETTE-V1-home.png); résultat détaillé sous `.artifacts/si-studio-reform-proposals/palette-v1-verification.json`.

## Limites et retour arrière

Le changement ne recolore que les consommateurs des tokens; il ne tente pas de réécrire les nombreuses classes Tailwind et styles codés directement en dur. C’est volontaire pour préserver la structure et les autres styles dans ce lot. Le résultat doit être évalué dans chaque atelier avant d’élargir l’usage de ces tokens. La capture d’accueil montre une différence subtile, cohérente avec la piste « continuité »; elle n’est pas une preuve de contraste sur un futur fond d’image.

**Revert rapide :** ouvrir sans `?palette=PALETTE-V1`. **Revert du code :** revert du commit consacré à `PALETTE-V1`; aucun autre ID n’est regroupé dans ce changement.
