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
| `GET` | `/api/v1/version` | Canari de déploiement (SHA / branche / env) — preuve R1 |
| `POST` | `/api/v1/solve/hyperstatism` | Mobilité $m$, degré d'hyperstatisme $h$ (3D & plan) |
| `POST` | `/api/v1/solve/loop` | Solveurs numériques (`four-bar`, `slider-crank`) |
| `POST` | `/api/v1/solve/varignon` | Transport de Varignon (torseurs $M_A \to M_P$) |
| `POST` | `/api/v1/sysml/validate` | Validation stricte du bundle SysML (Zod) + alertes traçabilité |
| `POST` | `/api/v1/system-design/audit` | Audit de conception système |
| `POST` | `/api/v1/spark/vision-to-schema` | Vision multimodale → schéma (proxy Gemini + repli déterministe) |
| `GET` | `/api/v1/spark/agents` | Catalogue des **12** agents `SI-SPARK` (métadonnées) |
| `POST` | `/api/v1/spark/execute` | Exécution réelle d'un agent via routage multi-provider (`routeLlmCompletion`) |
| `GET` | `/api/v1/llm/providers` | Catalogue des fournisseurs LLM configurés côté serveur |
| `POST` | `/api/v1/llm/route` | Routage intelligent multi-provider avec failover (BYOK via en-têtes) |
| `GET` | `/api/v1/llm/usage` | Instantané d'utilisation de la passerelle LLM |
| `POST` | `/api/v1/sysml-copilot` | Copilote SysML (Gemini côté serveur) |
| `GET` | `/api/v1/pyspark/health` | État du moteur PySpark (ou mode simulateur TS) |
| `GET` | `/api/v1/catalog/joints` | Catalogue des 20 liaisons ISO 3952 |
| `GET` / `POST` | `/api/v1/projects` | CRUD projets (mémoire + persistance optionnelle) |
| `GET` / `POST` | `/api/v1/collab/:room/stream` · `/push` | Relais SSE temps réel collaboratif 2+ utilisateurs |
| `GET` | `/api/v1/hf/status` | État du worker Hugging Face |
| `POST` | `/api/v1/hf/whoami` · `/hf/trellis` · `/hf/worlddit` · `/hf/graphpfn` | Identité & inférence GPU HF (trellis2, worlddit, graphpfn) |
| `GET` / `POST` | `/api/v1/workspace-projects/*` | Projets utilisateur scopés Supabase |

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
