# Deploys

One Worker, `dying-skies`, built by Cloudflare Workers Builds. No GitHub Actions job holds Cloudflare credentials.

| Push to | Builds runs | Result |
|---|---|---|
| `main` | `npm run build`, then `npx wrangler deploy` | Production on `https://dyingskies.com` |
| any other branch | `npm run build`, then `npx wrangler preview` | A Preview at `<branch>-dying-skies.<subdomain>.workers.dev`, posted on the PR |

`main` takes changes only through pull requests whose `checks` job passed. `ci.yml` runs that job on every pull request and on `main`: the simple-code checks, the boundary check, the type check, the backend tests, and the build. Its `e2e` job runs the black-box suite.

## Workers Builds settings

In the dashboard (Workers & Pages > `dying-skies` > Settings > Build):

- **Git repository:** `sandervw/dying-skies`.
- **Production branch:** `main`.
- **Build command:** `npm run build`.
- **Deploy command:** `npx wrangler deploy`.
- **Preview command:** `npx wrangler preview`.
- **Enable Preview Builds:** on.
- **Root directory:** empty (the repository root).

`wrangler deploy` and `wrangler preview` both read the config that `npm run build` generates.

## What `wrangler.jsonc` sets

- **Production** (top level): Custom Domain `dyingskies.com`, `workers_dev: false`, the `dying-skies` D1, `APP_ENVIRONMENT=production`, and the two rate limits.
- **Previews** (`previews` block): the `dying-skies-preview` D1, `APP_ENVIRONMENT=preview`, and their own rate limits. A new binding goes in both places.
- **`preview_urls: true`** keeps workers.dev Preview URLs on. In production the Worker answers 404 unless the host is `dyingskies.com` or localhost.
- A Preview marks every response `X-Robots-Tag: noindex`.
- **Never** put `routes` in `previews`.

## D1 migrations

Apply migrations before the code that needs them deploys.

**Preview database** (shared by all Previews). A second config names it:

```sh
npx wrangler d1 migrations apply dying-skies-preview --remote --config wrangler.preview-migrations.jsonc
```

Keep `wrangler.preview-migrations.jsonc` in step with `previews.d1_databases`.

**Production database.** Needs the CEO's yes every time:

```sh
npx wrangler d1 migrations apply dying-skies --remote
```

## Secrets

The Worker has one secret, `SEED_HMAC_SECRET`. Production and Previews each hold their own value:

```sh
npx wrangler secret put SEED_HMAC_SECRET
npx wrangler preview base-config secret put SEED_HMAC_SECRET
```

A new production value makes every Tag issued before it fail to verify. A copy of the production value is the object `SEED_HMAC_SECRET-production.txt` in the private R2 bucket `dying-skies-backup`.
