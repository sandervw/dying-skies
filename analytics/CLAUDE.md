# CLAUDE.md: Dying Skies / analytics

One Observable Framework page, served at `dyingskies.com/analytics/`. Outline: `.docs_analytics/outline.md`.

## Layout
- `observablehq.config.js`: the site settings.
- `src/index.md`: the page. `src/components/starfield.js`: its backdrop.

## Commands (run from the repository root)
- Build: `npm run build` builds the app, then the page into `dist/client/analytics/`.
- See it: `npm run preview`, then open `/analytics/`.

## Contract with other pieces
The page fetches `/api/stats` and `/api/stats/trends` in the browser, as `../backend/.docs_backend/api-contract.md` describes.
