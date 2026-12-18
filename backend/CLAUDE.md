# CLAUDE.md: Dying Skies / backend

The API in the Cloudflare Worker, on D1.

## Stack
- TypeScript, Hono, zod. D1 for storage. argon2id password hashing in WebAssembly, Cloudflare rate-limit bindings.
- Issues HMAC-derived stars, verifies saves, tracks the save/destroy lifecycle, and exposes lifecycle stats and auth. Also serves the built app's pages.

## Layout
- `src/index.ts`: the Worker entrypoint, host rules, router wiring.
- `src/routes/`: `stars.ts`, `auth.ts`, `stats.ts`.
- `src/`: `seeds.ts`, `sessions.ts`, `logins.ts`, `request-guards.ts`, `pages.ts`, `hosts.ts`, `errors.ts`.
- `src/core/`: pure code with no platform calls: `password-hash.ts`, `password-rules.ts`, `encoding.ts`, and the word lists.
- `tests/`: vitest suites that run inside the Workers runtime against a local D1.
- `../migrations/`: the D1 schema, one numbered file per change.

## Commands
- Run local: `npm run db:migrate:local`, then `npm run dev`.
- Test: `npm test`.
- Config: copy `.dev.vars.sample` to `.dev.vars`.

## Contracts
- Exposes the HTTP API in `.docs_backend/api-contract.md`.
- Owns the D1 database described in `.docs_backend/data-contract.md`.
