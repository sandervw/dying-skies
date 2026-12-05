# Deploy: GitHub Actions

`main` takes changes only through pull requests whose `checks` job passed. `ci.yml` runs that job on every pull request and on `main`: the simple-code checks, the frontend boundary check, the frontend type check and build, and the backend tests against a Postgres service.

Every push to `main` deploys the pieces it touched. Three path-filtered workflows in `.github/workflows/` each fire only when files in their folder change. `infra/` is never auto-deployed; run OpenTofu by hand.

## How it works

All three SSH to the box as `skies`, `git reset --hard origin/main` the shared `/code/skies` checkout, then do the piece's work. `wrangler` runs on the box, reading `CLOUDFLARE_API_TOKEN` from `/etc/skies/.env`.

- `frontend.yml` (`frontend/**`): `npm ci`, Vite build with `VITE_API_BASE_URL`, `wrangler deploy --var API_BASE_URL`, both set to `https://api.dyingskies.com`.
- `backend.yml` (`backend/**`): `uv pip install` into the existing venv, restart `skies-api.service`.
- `analytics.yml` (`analytics/**`): `dbt deps` and `dbt parse`, restart `dagster-daemon` and `dagster-webserver`, then build and deploy the Observable site.

All three share the `box-deploy` concurrency group, so only one runs on the box at a time. With `queue: max`, up to 100 runs wait their turn.

## Setup (one time)

Add one GitHub repo secret, the private key that authenticates `skies@40.160.136.98`:

```bash
gh secret set SKIES_SSH_KEY < ~/.ssh/dying-skies_rsa
```

The box IP and deploy user are hardcoded in each workflow. Confirm `/etc/skies/.env` has `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` filled.

## Manual run

Trigger any workflow by hand from the Actions tab (each has `workflow_dispatch`) or:

```bash
gh workflow run backend.yml
```
