# RAPPORT PHASE 0 — Preuve de déploiement & inventaire (SI-STUDIO)

> Contexte : exécution du MASTER PLAN suite à validation écrite de l'utilisateur
> (« appliquer tout »). Règle R8 : ce rapport contient une section
> « Ce qui ne marche pas encore » et attend validation avant Phase 1+.
> Règle R10 : les points non vérifiables depuis cet environnement sont signalés
> explicitement (pas de supposition).

## 1. Preuve de déploiement (canari) — ✅
- Endpoint `/api/version` implémenté (`api/version.mjs`) : renvoie `sha`, `branch`,
  `environment`, `deployedAt`. Vérifié **en production** sur
  `https://cinematics-industries.vercel.app/api/version` → `ok:true`,
  `environment:"production"`, SHA servi = SHA du commit déployé.
- `vercel.json` : rewrite `/api/version` → `/api/version.mjs` présent ; en-têtes de
  sécurité déjà en place (CSP, HSTS `max-age=63072000`, `X-Frame-Options:DENY`,
  `Referrer-Policy`, `Permissions-Policy`, `X-Content-Type-Options`).
- Composants consommateurs déjà présents : `BuildBadge`, `SystemStatusBanner`,
  `BuildShaFooter`.

## 2. Inventaire des branches (aucune fusion/suppression — R5)
| Branche | État | Note |
|---|---|---|
| `main` | active (HEAD) | cible du déploiement Vercel auto |
| `arena/6d97561c-cinematics-industies` | présente | branche de session Arena |
| `arena/6d97561c-cinematics-industries` | présente | ⚠️ même nom avec orthographe différente (1 vs 2 « i ») — anomalie à confirmer |

## 3. Localisation des composants critiques (R0.4)
| Élément | Où | État |
|---|---|---|
| Intro / `LATVERIA ENGINE` | `src/extensions/theme/useSiStudioTheme.ts` (chaîne eyebrow) | simple libellé, pas de module dédié |
| **Clay** | introuvable | ❌ aucun code |
| **Demios** | introuvable | ❌ aucun code |
| **Anti-Gravity** | `src/components/TelemetryConsole.tsx` (« Antigravity Schema IDE » : install.ps1 + éditeur DSL sd/sysml/iso) | présent, isolé |
| **SI-CAD 3D** (Advanced Modeling) | `src/premium/AdvancedModelingWorkshop.tsx` | UI présente ; modélisation réelle depuis le code = **non livrée** (voir §5) |
| **IDE Pro 3D** | `src/premium/ide-pro-3d/IdeCodeEditor.tsx` (Monaco en `lazy import`) | éditeur présent ; compilation réelle → 3D = **non livrée** |
| Boutons **Copilot / Message** | `src/components/CopilotDrawer.tsx`, `src/components/TopNavHeader.tsx` | présents ; pas encore agent de guidage |
| **Bouton lampe / statut dev** | `DoomSparkBackdrop`, `DeveloperPage`, `SparkTransitionOverlay` | animation Doom présente ; finition statut à affiner |

## 4. Ce qui est déjà conforme (à ne pas refaire)
- Canari `/api/version` + repère footer SHA.
- En-têtes de sécurité CSP/HSTS dans `vercel.json`.
- Fonds d'écran pages premium (IDE 3D Pro, SimLab, SysML, SI-CAD, Advanced Modeling)
  + voile home allégé — commit `7919af7`, **vérifié live** (SHA servi = `7919af7`).
- Registre déclaratif des ateliers `src/labs/labRegistry.ts` (priorité 4) — commit `4d62241`.

## 5. Ce qui ne marche pas encore (R8)
1. **Pont Terminal Clay ↔ Demios ↔ Anti-Gravity → Schémas** : aucune liaison
   fonctionnelle ; Clay et Demios sont introuvables dans le dépôt (R10).
2. **SI-CAD 3D / Advanced Modeling — modélisation réelle depuis le code** : affiche
   UI + schéma statique ; pas de pipeline d'exécution sandboxée du code utilisateur.
3. **IDE Pro 3D — compilation réelle → résultat 3D** : Monaco présent mais aucun
   noyau de compilation connecté au viewport.
4. **Agent de guidage Copilot / Message** : boutons présents mais pas d'orientation
   contextuelle vers le bon contrôle/panneau.
5. **Budgets de performance (Phase 6)** : chunks > 1100 KB toujours émis
   (`cad-kernel` 4,3 MB, `index` 1,87 MB, `xyflow` 1,68 MB, `three` 1,31 MB).
   Non conforme aux budgets du plan ; non corrigé (à traiter en Phase 2/6).
6. **Déploiement des commits `4d62241` (registre) et `825f436` (rapport)** : le canari
   sert toujours `7919af7`. Cause racine confirmée via le *commit status* GitHub
   (Vercel renvoie ses statues au dépôt) :
   `Vercel – cinematics-industries: failure — Deployment rate limited — retry in 24 hours.`
   ➜ **Ce n'est PAS une erreur de code** (build local de ces commits = vert). Le projet
   Vercel est sous quota/rate-limit ; les déploiements sont bloqués jusqu'à levée de la
   limite. Les changements sont commités sur `main` (HEAD `825f436`) et se déploieront
   automatiquement dès que la limite saute. Aucune action code requise.
   ⚠️ Projet `hf-ai-engine` (séparé, enraciné dans `services/hf-ai-engine`) : échec de
   déploiement préexistant, sans rapport avec ces changements (complexité de montage
   déjà signalée dans le MASTER PLAN §3). N'affecte pas le site principal.

## 6. Points bloqués + alternatives (R9 / R10)
- **Noyaux lourds (CAD paramétrique, Blender/Godot, serveur VS Code, kernels Python)**
  : rejetés par contrainte antérieure « port UI/UX only, pas de dépendances moteur ».
  R4 interdit de présenter une démo comme calculée.
  - *Alternative A* (recommandée) : garder l'UI, ajouter badges **« Bientôt »** +
    issues Linear, aucune simulation.
  - *Alternative B* : calcul réel léger sans moteur lourd là où c'est possible
    (ex. solveur cinématique ISO 3952 déjà en TS ; pour le CAD, évaluateur CSG minimal
    en TS au-dessus de `three`), en dehors du périmètre « moteur complet ».
- **Audit projet Vercel (Root Directory, causes d'échec)** : impossible depuis ici
  (token limité). `vercel.json` local already correct (root=repo, build standard,
  output `dist`, rewrites, headers).
- **Preuves visuelles R1 (captures 1920/1440/1280/768/390)** : pas d'outil de vision
  dans cet environnement → ne peut pas capturer/comparer. Validation visuelle à
  charge de l'utilisateur sur l'URL de production.

## 7. Recommandation avant Phase 1+
- Valider le déploiement de `4d62241` (canari → SHA `4d62241`).
- Choisir la trajectoire pour les items bloqués §6 (A vs B) — décision utilisateur
  car implique périmètre moteur.
- Autoriser ensuite Phase 1 (filet CI/smoke/perf) puis Phase 2 (architecture).

## 8. Blocage déploiement Vercel (R10)
- Symptôme : canari en production figé sur SHA `7919af7` malgré 2 pushes suivants.
- Diagnostic : status GitHub du commit = `Deployment rate limited — retry in 24 hours`
  sur le projet `cinematics-industries`.
- Impact : les commits `4d62241` + `825f436` ne sont pas encore en production.
- Action : attendre la levée de la limite Vercel (compte) ; aucune correction code.
  Possibilité utilisateur : forcer un redeploy depuis le dashboard Vercel une fois la
  limite levée. Le HEAD `main` le plus récent sera alors servi.
