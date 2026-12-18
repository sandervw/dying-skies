# Backend Outline

A Hono API in the Cloudflare Worker, on D1. Full endpoint spec: `api-contract.md`.

## Star lifecycle
- Issuance: `POST /api/stars/batch` raises the session's Issuance count by the batch size, derives one seed per count it passed as `HMAC(secret, session_id || Issuance count)` and a tag as `HMAC(secret, seed)`, and returns base64url `{seed, tag}` pairs (`routes/stars.ts`, `seeds.ts`, `sessions.ts`).
- Save: `POST /api/stars/save` verifies the tag in constant time and inserts once per seed, owned by the caller. A conflicting seed answers `already_destroyed` or `already_saved`.
- Destroy: `POST /api/stars/destroy` sets `destroyed_at` on one of the caller's saves that is not yet destroyed.
- List: `GET /api/stars/mine` returns the caller's saved, not destroyed seeds, newest first.

## Seeds and tags
- A seed is a 32-byte (256-bit) HMAC of the session id and an Issuance count. Issuance is deterministic.
- The tag is a second HMAC over the seed. The server accepts a save only if the tag verifies.
- Both are encoded as unpadded base64url on the wire.

## Sessions and auth
- An anonymous httponly `session_id` cookie names a session, which holds the Issuance count and is never deleted. An unknown `session_id` cookie gets a new session (`sessions.ts`).
- A login links a user to one session in the `logins` table; logout deletes it (`logins.ts`).
- Signup and login create a new session with a fresh one-year cookie, delete any login on the old cookie's session, and log in on the new one, in one D1 batch. Old sessions stay; a star issued before login can be saved after.
- `core/password-hash.ts` hashes passwords with argon2id (64 MiB, 3 passes, 4 lanes) in WebAssembly and verifies any hash in that format. Login spends one hash's time on an unknown user.
- A user keeps at most 4 logins; a fifth evicts the oldest.

## Password gate
- Signup requires a password containing a color, a zodiac sign, the assigned riddle's answer, a digit, and a special character.
- Word lists stay server-side; `/api/auth/password/check` returns only per-rule booleans (`core/password-rules.ts`).

## Stats
- `GET /api/stats` returns `saved` (rows with no `destroyed_at`), `destroyed` (rows with one), and `died = issued - saved - destroyed`, where issued is the sum of the sessions' Issuance counts.
- `GET /api/stats/trends` returns the user total and the daily signup, save, and destroy counts the analytics page draws.

## Storage
- D1, bound as `DATABASE`. `migrations/` holds the `users`, `sessions`, `logins`, `saved_stars` schema; `data-contract.md` describes it.
- `saved_stars` holds every Sky ever Saved. `destroyed_at` is NULL while Saved; `saved_at` is NULL only on some Destroyed Skies.

## Request guards
- Two rate-limit bindings, 10 and 60 per minute, keyed by route and client address (`request-guards.ts`). The address is Cloudflare's `CF-Connecting-IP`; only on `localhost` does `X-Forwarded-For` name it.
- Limited routes create their session in the route body, after the limit check. A 429 carries `Retry-After` and creates no session.
- A body must be typed as JSON and match the route's zod schema, which stops cross-site form posts.

## Pages and hosts
- `pages.ts` serves the built app, falls back to the app shell for unknown paths, and adds the security headers.
- Production answers only on `dyingskies.com`; every other host gets 404. A Preview marks every response `noindex` (`index.ts`, `hosts.ts`).

## Deployment
- Workers Builds builds and deploys the Worker on every merge to `main`, and a Preview for every other branch. See `.docs/deploy.md`.
- One secret: `SEED_HMAC_SECRET`. Locally it lives in `.dev.vars`.
