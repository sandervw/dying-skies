# Dying Skies Outline

An infinite, procedurally-generated universe of unique skies. Each sky is born from a 256-bit seed and rendered as stars falling across a black field. Clicking a falling star opens its sky, which births new stars; a signed-in user can save the open sky. Every sky that is never saved dies. Live at dyingskies.com as one Cloudflare Worker.

## Core loop
1. A sky shows static art plus falling stars.
2. Click a falling star to open its sky; save it to keep it in the Gallery.
3. Every sky repeats this.
4. Every issued sky that is neither saved nor destroyed has died.

## Seeds
Each star carries a 256-bit seed that deterministically generates one sky. A reopened seed yields the same static art with fresh falling stars. Seeds are shareable as `/sky/<seed>` links.

## Global counter
The homepage tagline shows how many skies humanity has saved, destroyed, and let die. The full breakdown lives at `/analytics`.

## Pieces
- **Frontend** (`../frontend/.docs_frontend/outline.md`): the visual experience; seed rendering, routing, interaction, and the counter. Vite + React, Canvas 2D.
- **Backend** (`../backend/.docs_backend/outline.md`): seed issuance, save verification, the Counter's totals, persistence, and auth. Hono on a Cloudflare Worker, with D1.
- **Analytics** (`../analytics/.docs_analytics/outline.md`): the public breakdown at `/analytics`. Observable Framework.

## Deploy
Every merge to `main` deploys the Worker through Cloudflare Workers Builds. See `deploy.md`.
