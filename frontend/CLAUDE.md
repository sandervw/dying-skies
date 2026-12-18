# Dying Skies / frontend

Vite + React single-page app; Canvas 2D visual layer.

## Stack
- React 19 + TypeScript, built with Vite.
- Routing via `react-router-dom`; server data via `@tanstack/react-query`.
- Rendering is Canvas 2D.
- Served as the Worker's static assets.

## Commands (run from the repository root)
- `npm run dev`: local dev server, with the API.
- `npm run build`: build the app and the analytics page.
- `npm run typecheck`: the check gate.
- `npm run preview`: serve the production build.

## Backend contract
- The frontend integrates with the backend only through the HTTP API in `backend/.docs_backend/api-contract.md`, at `/api` on its own origin.
- Auth is session-cookie based.
- Seeds and tags are 32-byte values as unpadded base64url strings.

## Prose
Soft-wrap paragraphs (one physical line each). No em-dashes.

## Music
**Assume the user has ZERO MUSIC KNOWLEDGE**; you must explain music in laymans terms.

**THE INSTRUMENTS MUST NEVER BE ADJUSTED WITHOUT EXPLICIT INSTRUCTIONS.** The sets in `src/assets/instrumentSets/` are raw sound sources; sound fixes go in `src/services/musicService.ts`.
