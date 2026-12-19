# Vérification des fournisseurs IA — opérateur

`GET /api/v1/health` et `GET /api/v1/llm/providers` indiquent quelles clés/URLs sont présentes côté serveur. **Ces réponses ne prouvent pas que le fournisseur est joignable ni que son quota est disponible.** Le compteur d’accueil est celui des configurations détectées, et non un test d’inférence.

## Test réel, manuel et protégé

`POST /api/ai/health` effectue une petite complétion indépendante vers chaque provider de la liste dont la configuration serveur est présente. La route :

- exige `AI_PROVIDER_HEALTH_TOKEN` configuré côté serveur et le même Bearer token en requête;
- est limitée à une vérification par minute et par instance Function;
- n’est jamais appelée automatiquement à l’ouverture de page;
- ne retourne ni clé, ni prompt/réponse du fournisseur, ni corps brut d’erreur;
- retourne les statuts `ok`, `missing_key`, `quota`, `timeout`, `invalid_key`, `unavailable` ou `error`.

Exemple local, après avoir défini `AI_PROVIDER_HEALTH_TOKEN` dans l’environnement du processus, sans mettre de valeur dans le code ou l’historique Git :

```sh
curl -X POST http://localhost:8787/api/ai/health \
  -H "Authorization: Bearer $AI_PROVIDER_HEALTH_TOKEN"
```

Dans Vercel, configurer `AI_PROVIDER_HEALTH_TOKEN` et les clés providers nécessaires dans les variables **Preview** pour validation; les secrets sont serveur uniquement, jamais préfixés `VITE_`. La route utilise son token d’opérateur dédié et n’exige pas `SI_STUDIO_API_TOKEN`. Un test réel appelle les providers configurés, y compris Arena si activé, et peut consommer quota ou crédit. Ne lancer cette route que volontairement, jamais dans le healthcheck périodique ni dans l’UI publique.

Un résultat local/mocké valide l’adaptateur et la classification, pas la configuration ou les quotas de production. Après rotation des clés, tester depuis un Preview Vercel avec un secret d’opérateur, ne jamais le transmettre dans le chat ou le frontend.
