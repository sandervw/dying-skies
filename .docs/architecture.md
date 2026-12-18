# Architecture

Sections 1, 2, and 3 are binding; change them in the same PR as the code that needs it.

## 1. Pieces and contracts

The pieces share no code.

| Piece | Owns | Meets the others through |
|---|---|---|
| `frontend/` | Sky rendering, routing, interaction, music, the Counter | The HTTP API in `backend/.docs_backend/api-contract.md` |
| `backend/` | Star issuance, save verification, the Counter's totals and trends, sessions, accounts, the D1 database, and serving the built pages | The HTTP API; the tables in `backend/.docs_backend/data-contract.md` |
| `analytics/` | The page at `/analytics/` | The HTTP API |

The pieces build into one Cloudflare Worker: the backend is its code, and the frontend and the analytics page are its static assets. A file imports only from its own piece. A contract document changes in the same PR as the route, wire shape, table, or column it describes.

## 2. Frontend layers

| Folder (`frontend/src/`) | Imports | Holds |
|---|---|---|
| `types/`, `utils/` | each other, `Seed` from `randomService` | Shapes and static catalogs |
| `services/` | `types/`, `utils/`, other services, `webmusic-engine` | Seeded generators, codecs, backend calls, music |
| `contexts/` | `services/`, `types/` | The visible sky and the current user |
| `hooks/` | `contexts/`, `services/`, `types/`, `webmusic-engine` | Canvas loop, music playback, polling, the saved-stars query |
| `components/` | `hooks/`, `services/`, `types/` | Screens and controls |
| `labs/` | `services/`, `types/`, `utils/`, `webmusic-engine` | Developer pages served from `lab.html`; nothing imports them |

`.dependency-cruiser.cjs` holds these rules; `npm run check:architecture` fails CI on a breach.

**Pure services.** `randomService`, `paletteService`, `skyService`, `starService`, `starCanvasService`, and `routeService` take every input as an argument and read no clock, network, or unseeded randomness. The static art of a sky comes only from its seed through these modules.

**Adapters.** `starApiService` and `authService` hold every backend call except the counter poll in `useStats`. `musicService` owns the one `AudioContext`; a seed fixes its instrument set, mode, and preset, and the notes vary on each visit.

**Vendored engine.** `frontend/vendor/webmusic-engine` is never edited here.

## 3. Backend layers

| Module (`backend/src/`) | Role |
|---|---|
| `routes/` | Parse the request with zod, call the rule modules, run the star, stats, and account queries, shape the response |
| `core/` | Pure rules: argon2id, base64url, the password rules and their word lists. It imports nothing outside `core/` and reads no clock, network, or randomness |
| `seeds.ts` | HMAC seeds and tags, from `SEED_HMAC_SECRET` |
| `sessions.ts`, `logins.ts` | The session cookie and issuance count; logins |
| `request-guards.ts`, `errors.ts` | The rate limit, the JSON body check, the error envelope |
| `pages.ts`, `hosts.ts`, `index.ts` | The built pages with their security headers, the host rules, app wiring |

Every query binds its values as parameters. `migrations/` holds the schema.

## 4. Analytics flow

The analytics page fetches `/api/stats` and `/api/stats/trends` in the browser on every visit. The backend computes both from D1.

## 5. Security

- **Accounts.** A username and a password, with no email and no reset. The signup and login fields show the password as plain text and refuse paste, drop, and autofill.
- **Password rules.** A signup password holds a colour, a zodiac sign, the answer to the assigned riddle, a digit, and a special character. The word lists and riddle answers stay on the server; `/api/auth/password/check` returns one boolean per rule.
- **Passwords.** Hashed with argon2id. A login for an unknown username spends the same argon2 time and returns the same error as a wrong password.
- **Sessions.** An anonymous `session_id` cookie (`HttpOnly`, `SameSite=Lax`, `Secure`, one year) names a session, which holds the issuance count and is never deleted. An unknown `session_id` cookie gets a new session. Signup and login start a new session with a fresh cookie and link it to the user in `logins`; logout deletes the login. A user keeps 4 logins, and a fifth evicts the oldest.
- **Seeds and tags.** A seed is `HMAC(secret, session_id || issuance count)` and its tag is `HMAC(secret, seed)`. A save is accepted only when the tag verifies in constant time. Destroy and list act only on the caller's own rows.
- **Rate limits.** Per client address and route, listed in the API contract. The address is Cloudflare's `CF-Connecting-IP`; `X-Forwarded-For` counts only on `localhost`.
- **Browser.** The API shares the app's origin and sends no CORS headers. A request body must be typed as JSON, which a cross-site form cannot send. `backend/src/pages.ts` sends a nonced Content Security Policy and the security headers on every page; `public/_headers` sends them on the analytics page without a script policy.
- **Hosts.** Production answers only on `dyingskies.com`. A Preview has its own database, secret, and rate limits, and marks every response `noindex`.
- **Secrets.** `SEED_HMAC_SECRET` is the one secret: a Worker secret in production and in Previews, and the gitignored `.dev.vars` locally. GitHub holds no secrets.
