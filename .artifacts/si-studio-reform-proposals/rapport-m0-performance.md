# SI-STUDIO · M0 — référence de performance et état des lieux

**Date :** 5 décembre 2026 UTC · **Branche active :** `arena/49fa6515-cinematics-industies`  
**Autorisation reçue :** M0 seulement (référence), et sélection visuelle de `PALETTE-V1`. **M1+ n’est pas autorisé dans ce lot.**  
**Fichiers applicatifs modifiés :** uniquement pour PALETTE-V1, derrière un paramètre URL opt-in; aucun moteur/atelier ou calcul modifié. Détails : [`docs/visual-proposals/PALETTE-V1.md`](../../docs/visual-proposals/PALETTE-V1.md).

## Résultats Playwright réels

Chromium Playwright, Vite **mode développement**, viewport 1440×900, DPR 1, CPU/réseau local non bridés. Ce test n’est ni Lighthouse, ni un profil utilisateur/mobile réseau, ni un benchmark du build de production.

| Parcours | DCL | FCP | LCP* | requêtes locales | contenu déclaré dans `Content-Length` | plus long Long Task observé | erreurs console/page |
|---|---:|---:|---:|---:|---:|---:|---:|
| Accueil `/` | ~0,87–0,98 s | ~1,18–1,28 s | ~1,18 s sur la capture instrumentée | 309 | 12,86 MiB | 208–254 ms | 0 |
| SI-CAD `/si-cad` | ~0,85–0,94 s | ~0,97–1,06 s | ~1,09 s | 312 | 15,52 MiB | 224–428 ms | 0 |
| SysML avancé `/sysml-advanced` | ~0,87–0,91 s | ~0,98–1,03 s | ~1,24 s | 297 | 13,89 MiB | 218–252 ms | 0 |
| Modélisation / SimLab `/si-systems` | ~0,82–0,96 s | ~0,91–1,08 s | ~1,48 s | 336 | 23,73 MiB | 305–362 ms | 0 |

\* LCP est une observation navigateur sur les captures indiquées, pas une médiane de runs. DCL/FCP/LCP sont des proxys distincts : **TTI n’a pas été mesuré** et ne se déduit pas de LCP. Le transfert comptabilise les réponses du serveur Vite dev (dont des modules TS transformés/HMR); ce chiffre n’est pas le poids gzip/brotli d’un build public.

### Navigation vers les cinq ateliers

Clique simulé depuis l’accueil, page neuve et compilation de route à froid, 1,2 s d’attente fixe après le clic. Le chiffre `click → 2 frames` est un repère synthétique DOM/paint, **pas l’INP officiel**, et n’isole pas la durée jusqu’à interaction métier stabilisée.

| Atelier visé | `click → 2 frames` | Long Tasks ≥50 ms recueillis sur la transition | erreurs |
|---|---:|---|---:|
| Cinématique ISO 3952 | 85 ms | 228, 76, 57 ms | 0 |
| SI-Spark | 101 ms | 205, 51, 99 ms | 0 |
| SysML Studio | 146 ms | 66, 219, 136 ms | 0 |
| System Design 2D/3D | 91 ms | 245, 52, 76, 112 ms | 0 |
| SI-CAD / modélisation paramétrique | 102 ms | 214, 50, 79, 269, 97 ms | 0 |

Les cinq transitions d’atelier répondent dans ce test non throttlé, mais des tâches principales >200 ms sont visibles lors de plusieurs transitions à froid. Leur source (transformation dev, rendu, calcul ou combinaison) n’a pas été attribuée : **pas de preuve encore que les solveurs/CSG concernés bloquent le thread**. Un autre test du bouton menu sur `/si-systems` a donné un outlier 3,1 s pour deux frames, non reproduit par le clic de navigation ci-dessus; cela confirme le besoin d’une trace d’interaction dédiée plutôt qu’un verdict à partir d’un clic isolé.

### Latence API

10 appels séquentiels **après échauffement**, via le proxy Vite vers l’API locale; région réseau locale et DB locale/configuration de ce sandbox :

| Endpoint | réussites | p50 | p95 | Lecture |
|---|---:|---:|---:|---|
| `GET /api/v1/health` | 10/10 · HTTP 200 | 3,5 ms | 4,1 ms | endpoint local chaud |
| `GET /api/v1/llm/providers` | 10/10 · HTTP 200 | 5,7 ms | 6,2 ms | catalogue local chaud |

Ces chiffres ne reproduisent pas les **1 782 ms** annoncés et ne permettent pas de distinguer réseau, calcul, attente DB ou provider en environnement réel; aucune trace `Server-Timing`/span DB n’a été ajoutée. Ils ne démontrent donc pas que le budget API public <300 ms est atteint. Le compteur du shell annonce **14 providers** sur ce build (le brief en mentionne 16); le nombre réel de connecteurs/limites configurés doit être confirmé avant de fixer le token bucket.

## Référence et preuves

- Résultats et ressources complets (y compris erreurs et distributions) : [m0-baseline.json](m0-baseline.json), [m0-before-palette.json](m0-before-palette.json), [m0-default-after.json](m0-default-after.json).
- Parcours des cinq ateliers : [workshop-smoke.json](workshop-smoke.json).
- Captures navigateur de référence : [accueil](baseline-home.png), [SI-CAD](baseline-si-cad.png), [SysML avancé](baseline-sysml-advanced.png), [System Design](baseline-si-systems.png).
- Vérification palette opt-in : [résultat Playwright](palette-v1-verification.json), [accueil flag désactivé](PALETTE-V1-default-home.png), [accueil flag activé](PALETTE-V1-home.png).

## Ce qui ne marche pas encore

- Le **TTI <1,5 s n’est pas vérifié** : cette campagne dev ne mesure pas le TTI d’un parcours production reproductible; le budget production/hardware/réseau n’est pas fourni.
- Les repères d’interaction ont été collectés sur une navigation et un toggle synthétiques, pas sur la frappe pendant édition d’un grand graphe. Ils ne valent pas p95/p99 d’INP réel.
- Plusieurs Long Tasks dépassent 200 ms sur des transitions à froid. Les stacks CPU correspondantes ne sont pas tracées; ne pas déplacer des calculs à l’aveugle.
- API : aucune séparation réseau / CPU / DB / fournisseur; `1782 ms` n’est pas reproduit à chaud sur l’API locale.
- Le corpus **158 000 éléments n’est pas présent/identifié** par ce test; ni débit batch, ni mémoire, ni checkpoint, ni reprise ne sont mesurés.
- Ce lot ne valide pas les métriques sur 1920/1440/1280/768/390, un navigateur mobile, un build de production, ni l’usage React Flow/Three en charge.
- Le worktree avait déjà des changements préexistants; ils ont été conservés et ne sont pas inclus dans le commit PALETTE-V1.

## Décision de sortie M0

M0 fournit une première référence indicative et une liste de gaps, **pas un certificat de performance**. Des traces longues/INP de production ou preview sont nécessaires avant de choisir le premier lot d’optimisation. Les propositions d’architecture, files, modules WASM, contrats de checkpoints et migration atelier par atelier sont dans [architecture-migration-plan.md](architecture-migration-plan.md); elles ne sont pas implantées. Aucune tâche de file, worker Go, queue Redis/QStash, virtualisation, split de code, CSG WASM, Yjs ni streaming IA n’a été ajoutée au produit.
