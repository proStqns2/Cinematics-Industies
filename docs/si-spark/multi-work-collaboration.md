# Multi-Work rooms — deployment and honest status

## What is implemented in this branch

- A Vercel `POST /api/rooms/token` issuer creates 128-bit, non-guessable room IDs and signs short-lived room sessions/invitations with HMAC-SHA-256. Invitation roles are `editor` and `reader`; only an owner session can mint them. The signing secret is read only from `process.env.ROOM_TOKEN_SECRET` in the route and the matching Cloudflare Worker secret. Tokens are never placed in logs or returned by runtime errors.
- A Cloudflare Worker maps each room name to one SQLite-backed Durable Object. It accepts WebSockets only after token, expiry, room, role, and exact Origin checks. The DO uses the WebSocket Hibernation API, persists the Yjs project state plus bounded chat, comments and snapshots in room-local storage, applies role checks to authoritative commands, enforces server-owned lock TTL/rate/size limits, and expires inactive rooms after 30 days.
- `y-indexeddb` provides browser-local Yjs persistence and pending project-state updates are sent when the remote socket reconnects. `y-protocols` supports the Worker awareness protocol. The browser never receives the signing secret.
- The legacy SSE relay is not used as an internet-scale transport. Its process-local in-memory map is kept out of the new path.

**This is source code and test coverage, not proof of a deployed collaboration service.** The Vercel token route returns `COLLAB_NOT_CONFIGURED` until its server variable is set. Cloudflare is not connected in this workspace, so the Worker, Hibernation API, cross-device behavior, Vercel/Worker shared secret, Origin allowlist and two-network latency have not been deployed or verified. The UI must remain explicit about local fallback until the runtime reports a real remote subscription.

## Free-plan review (official Cloudflare documentation checked 2026-12-05)

The Durable Objects pricing page says SQLite-backed Durable Objects are available on Workers Free. The documented Free allowance is 100,000 DO requests/day and 13,000 GB-s/day; SQLite storage includes 5 million row reads/day, 100,000 row writes/day, and 5 GB total. Exceeding a Free allowance causes operations of that type to fail rather than silently convert to paid usage. Workers Paid is a separate plan with a $5/month minimum and metered overages; do not switch to it for this feature without new permission. Hibernation avoids idle duration charges but does not make message/request/storage quotas unlimited. This repository does **not** include an account-wide Cloudflare usage meter/kill switch, and the per-room/per-socket guards cannot guarantee aggregate account usage stays below a Free allowance under arbitrary concurrent use. Free-plan exhaustion should hard-fail under the documented Free behavior, but may interrupt collaboration; because other Workers on the same account also consume quota, this source code is not by itself a proof of a no-cost cap. Keep the Worker undeployed until an operator confirms account usage and accepts this limit or adds an account-level budget guard. Do not switch to Paid. Review current quotas before launch:

- [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- [Durable Objects limits](https://developers.cloudflare.com/durable-objects/platform/limits/)
- [Hibernatable WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)

This implementation uses the native hibernatable WebSocket surface rather than an additional collaboration server framework, because lock ownership, invitation roles, comments and history need room-authoritative command handling.

## Required operator setup before real remote testing

1. Only after account usage has been checked and a no-cost usage guard is accepted, explicitly authorize a Cloudflare Workers Free deployment from this directory with `npm run deploy:collab-worker`; it is not authorized or performed by this change.
2. Generate a new random 32+ character `ROOM_TOKEN_SECRET` out of band. Set that same value as a **secret** in the Vercel project and with `wrangler secret put ROOM_TOKEN_SECRET`. Do not put it in `.env.example`, source, chat, logs or a Vite variable.
3. Set Worker variable `ALLOWED_ORIGINS` to the exact production origin and the exact Preview origin used for testing. Set Vercel `ROOM_ALLOWED_ORIGINS` to those same origin strings.
4. Set Vercel public URL variable `VITE_SI_SPARK_COLLAB_URL` to the deployed Worker HTTPS origin; the browser uses it only to derive the `wss:` endpoint.
5. Redeploy a Vercel Preview only after secrets are configured. Verify `/api/rooms/token` rejects missing/bad origins and expired invitations, then add and pass a two-context browser suite (no Playwright cross-context suite is included or passing in this branch). Deploy production only after those checks pass.

A Cloudflare Worker endpoint and signing secret are not available in this workspace, and no secret values are recorded here. Do not turn on a paid Cloudflare plan to work around that deployment block.
