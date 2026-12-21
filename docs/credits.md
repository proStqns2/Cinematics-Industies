# Crédits & manifeste des médias tiers — SI-STUDIO

> **Règle 4 / R7 (PROMPT TOTAL & AGENTS.md)** : aucun filigrane ou crédit ne doit être retiré ;
> toute vidéo / musique / image tierce est consignée ici dans un manifeste **remplaçable et documenté**.
> Ce fichier est la source de vérité des droits médias. Tout ajout de média tiers doit y figurer.

Les polices et bibliothèques ci-dessous sont **embarquées localement** (auto-hébergées, zéro CDN externe)
afin de respecter le budget de performance et la CSP stricte.

## Polices (auto-hébergées, licences OFL)

| Fichier local | Police | Licence | Source |
|---|---|---|---|
| `public/fonts/inter-latin-variable.woff2` | Inter (variable) | [OFL-1.1](https://openfontlicense.org/) | `public/fonts/OFL-inter.txt` |
| `public/fonts/space-grotesk-latin-variable.woff2` | Space Grotesk (variable) | [OFL-1.1](https://openfontlicense.org/) | `public/fonts/OFL-space-grotesk.txt` |
| `public/fonts/jetbrains-mono-latin-variable.woff2` | JetBrains Mono (variable) | [OFL-1.1](https://openfontlicense.org/) | `public/fonts/OFL-jetbrains-mono.txt` |

## Vidéos & images de marque du produit

| Fichier | Usage | Provenance / licence | Remplaçable |
|---|---|---|---|
| `public/videos/ironman.mp4` | Intro produit / hero | **À confirmer** — source tierce, à vérifier avant diffusion commerciale | Oui (remplacer par une vidéo maison) |
| `public/videos/doom.mp4` | Animation d'entrée « Doom » du bouton lampe | **À confirmer** — source tierce | Oui |
| `public/videos/doom-intro.mp4` | Intro développeur (Ryad Yazidi) | **À confirmer** — source tierce | Oui |
| `public/videos/MMM.mp4`, `MMM-mobile.mp4`, `MMM-poster.jpg` | Démos produit / aperçus ateliers | **À confirmer** — source tierce | Oui |

> ⚠️ **Action manuelle requise** : confirmer la licence d'exploitation de ces fichiers vidéo et,
> le cas échéant, remplacer par des médias maison. Aucun filigrane n'a été supprimé.
> Les masters `intro.v1.*` mentionnés dans la demande initiale ne sont **pas** présents dans le dépôt ;
> l'intro utilise les médias MMM existants (`docs/site-total-functional-audit.md`).

## Icônes

- **lucide-react** (`^0.511.0`, licence ICS/MIT) — jeu d'icônes vectorielles auto-hébergé et tree-shakable.

## Bibliothèques principales (embarquées, versions au build)

| Domaine | Paquet | Licence |
|---|---|---|
| UI / framework | `react@^19`, `react-dom@^19` | MIT |
| Build | `vite@^6`, `@vitejs/plugin-react`, `@tailwindcss/vite`, `tailwindcss@^4.1.4` | MIT |
| Design system | `motion` (ex-Framer Motion), `zod@^4` | MIT |
| 3D / CAO | `three@^0.187`, `@react-three/fiber@^9`, `@dimforge/rapier3d-compat@^0.21` | MIT |
| Éditeur | `@monaco-editor/react@^4.7`, `monaco-editor` | MIT |
| Graphes / SysML | `@xyflow/react@^13`, `elkjs@^0.12` | MIT |
| Math / rendu | `katex@^0.19` | MIT |

## Fournisseurs d'IA (utilisés uniquement via proxy serveur)

- **Google Gemini / AI Studio** — clé `GEMINI_API_KEY` (Variables d'environnement Vercel, **jamais** côté client).
- **Arena** — clé `ARENA_API_KEY` (format `AQ.*`), proxy `/api/gemini` compatible OpenAI `/chat/completions`.
- **Hugging Face** — route serverless `/api/hf-text-to-3d` (clé serveur `HF_*`).

Aucun média (image/vidéo/audio) n'est généré par un LLM et injecté dans le DOM. Les schémas
ISO 3952 sont rendus par un moteur SVG mathématique déterministe (aucun SVG brut LLM).

## Procédure de remplacement d'un média

1. Placer le nouveau fichier dans `public/videos/` (ou `public/`).
2. Mettre à jour la référence dans le composant concerné (ex. `src/components/...`).
3. Mettre à jour ce manifeste (provenance + licence + statut remplaçable).
4. Ne jamais supprimer un filigrane ni un crédit existant.
