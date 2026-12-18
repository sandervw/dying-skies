---
name: handoff
description: Current state, next work, CEO preferences, and gotchas for Dying Skies. Use at the start of every session, and rewrite the State and Next sections before ending one.
---

# Handoff

Current state and next work. Rewrite when stale; never log history.

## State

- **The app** is one Cloudflare Worker, `dying-skies`, with D1: falling from sky to sky, accounts, saving, the Gallery, destroying, the Counter, music, and the analytics page at `/analytics/`.
- **Hosting:** `backend/src/` is the Worker's code; the frontend and the analytics page are its static assets. Workers Builds deploys `main` to production and every other branch to a Preview on the `dying-skies-preview` database.
- **Checks:** `main` requires the `checks` job. The black-box suite, one Playwright test per use case, runs at desktop and phone widths: locally with `npm run test:e2e`, and in CI as the `e2e` job, split across four runners with `--shard`. A run stops after 90 seconds.
- **Schema changes** are numbered files in `migrations/`, applied with `wrangler d1 migrations apply` as `.docs/deploy.md` describes.

## Next

1. Production runs the Worker, deployed by hand from `cloudflare-rewrite`. The CEO connects Workers Builds in the dashboard; then merge PR 66.
2. The OVH box still exists with `skies-api` and `dagster-daemon` stopped and enabled. A reboot restarts them, and Dagster would redeploy the old analytics Worker over `/analytics`. Each clean-up step needs the CEO's yes: a final `pg_dump`, then delete the Workers `dying-skies-web` and `dying-skies-analytics`, the tunnel, `api.dyingskies.com`, `dagster.dyingskies.com`, the Access app, and the `SKIES_SSH_KEY` secret; wipe the Preview database's copied rows; cancel the box at OVH; delete the untracked `infra/` leftovers.
3. React stays at 19.2 (#12, #20 open): 19.3 fails UC-05 and UC-07.
4. DNSSEC is on and `pending` until Cloudflare Registrar publishes the DS record. Confirm it reads `active`.

## CEO preferences

- The look, the sound, and the account design are final. A seed keeps its art, instrument set, mode, and preset.
- Close issues rather than open new ones. One batch, one PR.
- Give the CEO a way to see what was built. New visual design: a mockup round of 2 to 3 variants first.
- As few tests as possible: no unit tests, backend tests for main functionality and edge cases, one Playwright test per use case.
- Explain music in plain words.
- Time-box agents to 15 to 30 minutes.
- Docs state the current design only; no decision logs or history.
- The user WILL NOT manage secrets, or the `.dev.vars` file. Do not ask or wait for them. Retrieve, read, and write all secrets yourself.

## Gotchas

- `gh pr merge` is blocked by `.claude/hooks/require_reviews.py` until each required review has a PASS comment on the PR.
- `.claude/hooks/trim_docs.py` blocks the first commit of any changed Markdown; reread the named docs, then commit again.
- Agent, skill, and hook changes need a session restart. An unquoted `: ` in an agent `description` breaks loading.
- Every merge to `main` deploys the Worker, docs-only merges included.
- A change to a seeded generator changes every Saved Sky. Compare the production bundle or fixed-seed screenshots before and after.
- A behaviour-neutral frontend change leaves `dist/client/assets/*.js` byte-identical apart from changed property names.
- `npm test` and `npm run dev` need `.dev.vars`; copy `.dev.vars.sample`.
- `npm run test:e2e` migrates the local D1 and starts the dev server itself; it leaves test accounts in `.wrangler/state`.
- `tests/e2e/harness.ts` gives each test its own client address; import `test` from it.
- The local rate limit resets on the wall-clock minute; a test that must reach a limit allows for one reset.
- `@cloudflare/vitest-plugin` runs an older workerd than production; `compatibility_date` stays at a date it supports.
- `@cloudflare/vite-plugin` stays on version 1, which reads `wrangler.jsonc`.
- In Git Bash, a value that starts with `/` in an environment variable or inline code becomes a Windows path.
- A Save needs the Tag kept in memory since the Star was clicked; a reloaded Sky cannot be saved.
- In a PR body, write `Closes` before each issue number.
- Python's `write_text` on Windows writes CRLF; pass `newline="\n"` or use Edit.
- `.docs/personal-notes.md` is the CEO's own file.
- Read Cloudflare Web Analytics and bot settings through the Cloudflare connector.
- `npm run dev` on Windows leaves `workerd.exe` running. Stop the one you started after use.
