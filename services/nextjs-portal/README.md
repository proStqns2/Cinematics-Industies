# SI-Studio Next.js companion portal

This is a small SSR portal connected to the **existing** SI-Studio Vite application and its Express API. It does not replace or duplicate the interactive workbenches.

## Run locally

```bash
cd services/nextjs-portal
npm install
SI_STUDIO_API_ORIGIN=http://127.0.0.1:8787 NEXT_PUBLIC_STUDIO_URL=http://127.0.0.1:5173 npm run dev
```

Start the API and Vite app in separate terminals from the repository root (`npm run api:express` and `npm run dev`). The portal's `/api/v1/*` rewrite forwards to `SI_STUDIO_API_ORIGIN`.

## Deploy

Set `SI_STUDIO_API_ORIGIN` to the reachable origin serving the SI-Studio `/api/v1/*` routes. `NEXT_PUBLIC_API_ORIGIN` is a fallback for the API origin. `NEXT_PUBLIC_STUDIO_URL` controls the portal's **Open SI-Studio** link. The checked-in default API origin is the existing Vite production site; override it when deploying the portal against another environment. Avoid loopback addresses in deployment variables.

The home page displays Express health, the actual count of configured LLM providers, and the explicit PySpark health contract. It does not mark LLM or Apache Spark as active merely because the portal rendered.
