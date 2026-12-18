# Rapport de fermeture des écarts — état vérifiable

> Pour la suite SysML Advanced et la correction d’orientation Dr Doom, voir le rapport daté `docs/sysml-advanced-total-status.md`; le présent rapport conserve l’état de preuve historique de la tranche précédente.

Date de l’audit : 2026-12-05 (UTC). Branche : `arena/49fa6515-cinematics-industies`.

> Règle appliquée : un test de noyau ne prouve pas une expérience navigateur; les éléments sans exécution directe restent NON VÉRIFIÉ. Ce rapport est un état de preuve, pas une déclaration d’achèvement.

## Résumé

- Chantiers couverts par les changements de cette tranche : **0 (partiellement)**.
- `npm run test:all`: terminé avec code de sortie 0; toutes les suites incluses par le script ont réussi, dont 13 tests Express, 11 tests SI-Spark et 17 tests SI-Systems.
- `npm run test:si-spark-phase1`: 11/11 passées, dont génération locale déterministe du gabarit machine à laver/courroie.
- `npm run test:si-systems`: 17/17 passées.
- `npx tsc -b --pretty false --incremental false`: réussi.
- `git diff --check`: réussi.
- CI GitHub Actions pour `4b4f0768951f8757fe57f46a6c72867a1c066588`: **succès**, workflow Quality gates #9, run [49104893209](https://github.com/proStqns2/Cinematics-Industies/actions/runs/49104893209); npm ci, `npm run test:all` et `npm run build` réussis.
- Le `npm run build` local a été **interrompu par le système (processus tué pendant le bundle Vite)** après passage du typecheck; le build a toutefois été prouvé en CI.
- Preview Vercel du même commit : deployment `dpl_7QdSRbmsddnsXBQYcKLqfkqPtDkZ`, alias `cinematics-industies-jeyoihss1-ryadyazidi040-8146.vercel.app`, toujours **BUILDING** lors du dernier contrôle; la propriété Vercel indique `public: false`. Aucun test navigateur/Lighthouse/axe n’a été lancé.
- Aucun test de charge, diagnostic Realtime à deux navigateurs ni exécution des 20 prompts dorés n’a été lancé dans cette tranche.

## Statut par chantier

| # | Statut | Preuve / écart restant |
|---|---|---|
| 0 — Hyperstatisme spatial | **PARTIEL** | Le noyau HTTP applique déjà `Ns = Σ(6−ddl)`, `Es = 6(N−1)` pour un graphe connexe et `h = m + Ns − Es = m − Ic + 6γ`. Tests ajoutés pour pivot seul (`h=0`), arbre rotule + linéaire annulaire (`m=7`, `h=0`), quadrilatère spatial 4R à pivots (`h=3`) et bielle-manivelle rotule/pivot-glissant (`h=0`). La sortie TypeScript `computeMechanicalAnalysis` expose désormais `Ns` et `Es` et vérifie l’identité algébrique. Le comptage SI-Systems affiche `Es=6(N−c)`, non `6γ`. Le test du gabarit local machine à laver confirme 4 solides, 4 liaisons, une courroie-poulie de rapport indicatif 0,25 et le résultat structurel `h=3`; le gabarit avertit explicitement que la suspension souple n’est pas modélisée. **Non prouvé/non livré** : méthode indépendante de rang statique, références externes vérifiées, gabarit courroie autonome distinct et validation métier de ses hypothèses. Le rang Plücker déjà présent n’est pas assimilé à un rang statique indépendant. |
| 1 — CI navigateur, Playwright, Lighthouse, axe, GLB | **PARTIEL** | CI existante prouvée verte pour le commit (tests complets + build) : [run 49104893209](https://github.com/proStqns2/Cinematics-Industies/actions/runs/49104893209). Preview correspondante Vercel `dpl_7QdSRbmsddnsXBQYcKLqfkqPtDkZ` encore BUILDING et non publique au dernier contrôle. Playwright, WebKit, Lighthouse CPU×4, axe, test de GLB et artefacts restent NON FAIT. |
| 2 — Copilot unifié et registre exécutable | **NON VÉRIFIÉ** | Pas de parcours E2E unifié, de validation/annulation/réparation exécuté dans un navigateur. |
| 3 — Fil numérique canonique | **NON VÉRIFIÉ** | Les tests unitaires existants de scènes/traçabilité ne prouvent pas la propagation/suppression/annulation inter-outils en UI. |
| 4 — Livrables SI-Spark et 20 prompts dorés | **NON FAIT** | Aucun paquet de livrables réellement exporté et rechargé; aucune campagne 20 prompts ni taux calculé. |
| 5 — JSON cinématique vers animation/GLB/STL/OBJ | **NON VÉRIFIÉ** | Pas de validation d’exports ni de chargement des fichiers dans un navigateur. |
| 6 — Crawler Playwright « aucun bouton mort » | **NON FAIT** | Pas de crawler, rapport HTML ou observation des effets UI. |
| 7 — Migration SysML Advanced | **NON VÉRIFIÉ** | Pas de parcours navigateur démontrant validation, traçabilité, simulation et paramétrique après migration. |
| 8 — IDE Pro 3D navigateur | **NON VÉRIFIÉ** | Pas de compilation/diagnostics/sliders/export Worker observés dans un navigateur. |
| 9 — Lighthouse, a11y, Web Vitals | **NON FAIT** | Aucune mesure ou budget CI. |
| 10 — Sécurisation des routes coûteuses | **NON VÉRIFIÉ** | Aucune exécution anonyme/concurrente/plafond global contre les routes en production. Les valeurs/secrets d’environnement n’ont pas été audités. |
| 11 — Realtime production / collaboration | **NON VÉRIFIÉ** | Aucune inspection de production ni de deux contextes navigateur; aucun badge ne doit être interprété comme preuve nouvelle. Nécessite accès diagnostic et identifiants d’environnements côté secrets, jamais dans le dépôt. |
| 12 — Arena | **NON VÉRIFIÉ** | Aucun fournisseur/modèle sélectionné. La source de compte Arena n’a pas été demandée puisque cette tranche n’a pas tenté de sélection; les capacités non documentées restent non établies. |

## Changements de cette tranche

- Calcul de `Ns` et `Es` explicite dans l’analyse TypeScript, identité vérifiée à l’exécution et valeurs publiées dans le résultat.
- Étiquette SI-Systems corrigée de `Es = 6γ` vers `Es = 6(N−c)`.
- Tests de topologie de référence et test de génération/audit du gabarit machine à laver.
- Après la capture montrant un fond presque noir alors que « FOND ON » était affiché, diagnostic du chemin de rendu : l’illustration ne se montait que si l’intensité persistée dépassait 1 %. Un ancien réglage d’intensité nul pouvait donc laisser le commutateur ON avec l’image absente. Correctif : le commutateur active désormais l’image pleine page indépendamment de l’intensité sauvegardée; l’intensité pilote les effets, et les voiles assombrissants sont allégés. Test de régression de la règle ON/OFF et de l’état intensité 0 ajouté. **Ce correctif n’a pas encore été vérifié dans un navigateur ni publié sur Vercel au moment de cette édition.**

## Exécution locale

`npm run test:all`, le typecheck et le workflow GitHub Actions #9 ont réussi pour `4b4f0768951f8757fe57f46a6c72867a1c066588`; le workflow a aussi réalisé `npm run build`. Le build local a été tué pendant Vite, vraisemblablement par la limite système, sans échec signalé en CI. Le déploiement Vercel de ce SHA est encore BUILDING au dernier sondage; la propriété Vercel le marque non public. Aucun test de navigateur n’a donc été effectué. Aucun secret n’a été consulté, exposé ou ajouté. Pour automatiser l’accès à une preview protégée après mise en place du job E2E, stocker le secret Vercel **`VERCEL_AUTOMATION_BYPASS_SECRET`** dans GitHub Actions Secrets et le transmettre en en-tête `x-vercel-protection-bypass`; ne jamais le mettre dans le chat ou le dépôt.

## Prochaine preuve nécessaire

1. Reprendre le build Vite avec une capacité mémoire adaptée, puis exécuter `npm run test:all`.
2. Ajouter une matrice de rang des contraintes statiques indépendante, reliée aux vrais torseurs statiques des liaisons et comparée aux cas de référence avec hypothèses documentées.
3. Installer/configurer Playwright et navigateurs dans le workflow, produire artefacts, crawl effectif, axe et rapport Lighthouse; exécuter contre une preview du commit courant.
4. Continuer les chantiers 2–12 selon leurs critères d’acceptation; conserver `NON VÉRIFIÉ` jusqu’à production de la preuve demandée.
