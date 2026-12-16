# M1 — première passe déploiement et bundle

## Portée

Cette passe rend la sortie de production commune à Vercel et Netlify, ajoute un adaptateur Netlify pour l’API Express existante et retarde le chargement de modules d’actions d’ingénierie jusqu’à leur utilisation. Les ateliers, leur contenu et leur comportement métier n’ont pas été remaniés.

## Build et hébergement

- Vercel et Netlify exécutent maintenant le même `npm run build` à la racine et publient `dist/`.
- Vercel conserve ses fonctions existantes sous `api/`.
- Netlify route `/api/*` vers `netlify/functions/v1.mjs`, qui réutilise `createExpressApp()` via `serverless-http`; les routes SPA non-API reviennent à `index.html`.
- `postbuild` mesure la taille gzip estimée de l’entrée HTML et bloque les régressions au-delà de 700 000 octets JS ou 80 000 octets CSS.
- Les limites de requête, variables d’environnement, quotas et durées d’exécution restent propres à chaque fournisseur; une validation réelle sur un site Netlify n’a pas été possible dans cette session.

## Mesure du bundle initial

Mesures statiques de `dist/index.html` et de ses assets après build local; gzip niveau 6 calculé localement, sans navigateur ni réseau de production.

| Asset initial | Avant | Après | Évolution |
| --- | ---: | ---: | ---: |
| JavaScript brut | 2 324 366 B | 1 895 346 B | −429 020 B (−18,5 %) |
| JavaScript gzip estimé | 699 028 B | 567 927 B | −131 101 B (−18,8 %) |
| CSS brut | 401 176 B | 401 176 B | inchangé |
| CSS gzip estimé | 59 368 B | 59 368 B | inchangé |

Le résultat vient du déplacement des imports de l’orchestrateur IA, du correcteur SysML, de la contre-expertise et de l’import JSON derrière les actions qui les utilisent. Le correcteur n’est plus chargé par l’audit SysML déterministe seul.

Ces chiffres ne sont pas une mesure de LCP/INP et ne prouvent pas que tous les chunks sont légers. La sortie garde des chunks différés volumineux — Rapier/physique, worker TypeScript, ELK, Spark — à examiner par parcours avant de les modifier. Vite avertit également d’imports statiques/dynamiques mixtes pour `sysmlAuditor` et `idb-keyval`.

## Vérifications et limites

- `npm run typecheck` : réussi.
- `npm run build` + `postbuild` : réussis; budget JS/CSS respecté.
- `npm run test:netlify-adapter` : 3/3 réussis, dont health API et liste des providers avec événements Netlify simulés.
- `npm run test:si-spark-phase1` : 17/17 réussis.
- `netlify.toml` parse comme TOML et `vercel.json` comme JSON.
- Pas de navigateur Chromium installé dans l’environnement pour un smoke Playwright de la sortie de production.
- Le connecteur Vercel signalait le dernier déploiement Preview en file d’attente; l’URL n’a donc pas été certifiée prête. Arena ne fournit pas de connecteur Netlify ici; aucun déploiement Netlify réel n’a été lancé.

## Suite proposée

1. Attendre et tester le Preview Vercel réel (routes SPA, API santé/providers, parcours d’import/export et ateliers).
2. Déployer le même commit sur un site Netlify et valider les mêmes routes avec ses vraies variables d’environnement et limites de fonction.
3. Mesurer les ressources chargées par route en production avant tout nouveau découpage des chunks différés; garder chaque changement isolé et comparer avant/après.
4. Cartographier ensuite les frontières Vite/React, Next.js, Express, Python, WASM et workers. Ne pas fusionner ou supprimer des runtimes sur la seule base du nombre de frameworks.
