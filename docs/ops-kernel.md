# OpsKernel (socle progressif)

`src/services/opsKernel.ts` est le point d'entrée pour les opérations lourdes. La première migration couvre les balayages cinématiques et les audits SysML d'arrière-plan. Le panneau d'événements est activé avec `?ops=1`.

Pour enregistrer un travail idempotent, fournir `name`, `priority`, `runtime`, une `cacheKey` stable, un `handler` qui respecte `signal`, puis appeler `opsKernel.run(definition, input, { signal })`. Le gestionnaire reçoit `progress(percent, message)`. `retries` et `timeoutMs` sont facultatifs. Les entrées identiques avec la même clé sont dédupliquées; `cacheTtlMs`/`staleTtlMs` activent le cache mémoire + IndexedDB. Écouter `opsKernel.subscribe` pour l'observabilité; `invalidate(key)` invalide une entrée cache.

Le noyau constitue un socle, pas encore un remplacement des services LLM, ELK, export, persistence ou collaboration. Les runtimes `worker` / `server` sont des métadonnées de routage : un handler doit déléguer au worker/service correspondant; le noyau ne crée pas lui-même un Worker ou une connexion réseau.

## Déploiement et configuration

Le contrôle qualité exécute `npm ci`, `npm run test:all` puis `npm run build`. Les changements publiés sur une branche Git connectée créent un déploiement Preview Vercel; la production suit la branche configurée dans Vercel.

Les clés privées ne vont que dans Vercel → Project Settings → Environment Variables : `ARENA_API_KEY` (facultatif, Arena peut être payant et reste exclu du routage Auto), `GEMINI_API_KEY`, autres clés fournisseur si utilisées, et `HF_GPU_WORKER_TOKEN` si un worker distant est configuré. Les variables publiques de connexion Supabase nécessaires au navigateur sont `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` (clé publishable uniquement, RLS obligatoire). `ARENA_API_KEY` est documentée dans `.env.example` sans valeur.

Le limiteur LLM est en mémoire et n'est pas partagé entre instances serverless; le endpoint health l'indique. L'état de clé renvoyé est uniquement booléen; aucune valeur de secret n'est exposée.
