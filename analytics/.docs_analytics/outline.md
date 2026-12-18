# Analytics outline

One Observable Framework page. Concept: `../../.docs/outline.md`. API contract: `../../backend/.docs_backend/api-contract.md`.

## Data flow
The page fetches `/api/stats` and `/api/stats/trends` in the browser on every visit. The backend computes them from D1.

## The page
Config `observablehq.config.js`: root `analytics/src`, output `dist/client/analytics`, base `/analytics/`, dark theme, pure-black background, no sidebar/toc/pager, favicon from `logo.png`.

`src/index.md` renders four counter cards (saved, destroyed, died, users) and three stacked, labeled stepped line charts of the trends (Users, Saved Skies, Destroyed Skies). `src/components/starfield.js` draws the static seeded starfield backdrop.

## Build and serving
`npm run build` runs `vite build`, then `observable build`, which writes the page beside the app's assets. The Worker's assets serve `/analytics/*` directly; `public/_headers` sends its security headers and caches the fingerprinted `/analytics/_*` files for a year.

## Scope
Counter breakdown (saved/destroyed/died), total users, and historical trends of saves, destroys, and signups over time.
