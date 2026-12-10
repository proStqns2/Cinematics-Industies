# SI-Studio — Couche Backend (`src/server/`)

*Développement de RYAD YAZIDI* — Architecture **100 % additive**, validation systématique **Zod v4**, repli gracieux hors-ligne.

## Fichiers
- `storage.ts` : persistance modulaire (`SiStudioMemoryStore`) pour projets, snapshots versionnés, rooms Live (présence, verrous TTL, événements + Pub/Sub SSE) et journaux IA.
- `geminiProxyService.ts` : proxy sécurisé côté serveur vers `@google/genai` (clé `GEMINI_API_KEY` protégée, validation Zod, suivi tokens / coûts USD / latences, fallback structuré).
- `apiRouter.ts` : routeur Web standard (`Request → Response`) + adaptateur **Next.js App Router** (`createNextAppRouterHandlers`) + rate limiting (`429`).
- `v1Routes.ts` : endpoints versionnés `/api/v1/*` (analyse cinématique + rang Gauss-Jordan, solveurs boucles fermées, validation SysML Zod v4, catalogue 12 agents SI-SPARK).
- `rateLimiter.ts` : limiteur de débit glissant en mémoire bornée (`X-RateLimit-*`, `Retry-After`), en-têtes sécurité OWASP et masquage de secrets (`redactSecrets`).
- `clientSdk.ts` : SDK client TypeScript typé Zod + flux SSE + méthodes `V1`.
- `standalone.mjs` : serveur HTTP/REST + SSE autonome Node.js 20+ avec persistance JSON `.si-studio-store.json`.
- `schema.sql` : migration PostgreSQL / Supabase (6 tables de base + 3 tables incrémentales V5) avec Row-Level Security (RLS).

## Démarrage rapide (Node.js)
```bash
npm run server
# ou avec options explicites (voir `.env.example`) :
PORT=8787 GEMINI_API_KEY="votre-cle" SI_STUDIO_API_TOKEN="optionnel" SI_STUDIO_RATE_LIMIT_RPM=120 node src/server/standalone.mjs
```

## Endpoints versionnés `/api/v1/*` (Master Prompt V5)
| Méthode | Route | Description |
| --- | --- | --- |
| `GET` | `/api/v1/health` | État du serveur, versions d'API, rate limit, compteurs |
| `POST` | `/api/v1/kinematics/analyze` | Topologie ISO 3952 ($\gamma, I_c, m, h$) + rang Gauss-Jordan |
| `POST` | `/api/v1/kinematics/solve-loop` | Solveurs numériques (`four-bar`, `slider-crank`, `screw-nut`, `willis`) |
| `POST` | `/api/v1/sysml/validate` | Validation stricte `UnifiedSysmlPackageSchema` (Zod v4) + alertes traçabilité |
| `GET` | `/api/v1/spark/agents` | Catalogue des **12** agents `SI-SPARK` |
| `POST` | `/api/v1/spark/execute` | Exécution d'un agent `SI-SPARK` (proxy Gemini + Zod + fallback) |
| `GET` | `/api/v1/spark/history` | Historique des exécutions, latences, tokens & coût |
| `GET` / `POST` | `/api/v1/projects` | Alias rétrocompatible projets & snapshots |
| `POST` | `/api/v1/live/rooms` | Alias rétrocompatible rooms collaboratives `Live` |

## Endpoints hérités (`/api/*`, 100 % préservés)
| Méthode | Route | Description |
| --- | --- | --- |
| `GET` | `/api/health` | État du serveur, uptime, compteurs |
| `GET` / `POST` | `/api/projects` | Liste / création d'un projet `SI-Studio` |
| `GET` / `PATCH` / `DELETE` | `/api/projects/:id` | Lecture, mise à jour (avec snapshot optionnel), suppression |
| `GET` / `POST` | `/api/projects/:id/snapshots` | Historique et création de snapshots versionnés |
| `GET` / `POST` | `/api/rooms` | Liste / création de rooms collaboratives `Live` |
| `POST` | `/api/rooms/:roomId/join` | Enregistrement présence / heartbeat |
| `POST` | `/api/rooms/:roomId/locks` | Acquisition / libération de verrou souple (`409` en cas de conflit) |
| `GET` / `POST` | `/api/rooms/:roomId/events` | Historique et publication d'événements + delta Yjs Base64 |
| `GET` | `/api/rooms/:roomId/stream` | Flux temps réel **Server-Sent Events (SSE)** |
| `POST` | `/api/agents/run` | Exécution d'un des 12 agents `SI-SPARK` (proxy Gemini + Zod) |
| `GET` | `/api/agents/logs` | Journal d'exécution, latence moyenne, tokens & coût estimé |

## Intégration Next.js App Router (`app/api/[[...slug]]/route.ts`)
```ts
import { createNextAppRouterHandlers } from '@/server/apiRouter';

export const { GET, POST, PATCH, PUT, DELETE, OPTIONS } = createNextAppRouterHandlers({
  geminiApiKey: process.env.GEMINI_API_KEY,
  apiToken: process.env.SI_STUDIO_API_TOKEN,
  allowedOrigin: process.env.CORS_ORIGIN ?? '*',
});
```
