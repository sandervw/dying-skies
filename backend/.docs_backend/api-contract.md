# Backend API Contract

The HTTP contract for the API in the Worker. The frontend and the analytics page integrate against this.

## Conventions
- Every path sits under `/api`, on the same origin as the app.
- All request and response bodies are JSON. A request with a body sends `Content-Type: application/json`.
- Seeds and tags are 32-byte values, encoded as unpadded base64url strings.
- Anonymous identity travels via an httponly `session_id` cookie, set on the first response that needs one and again on signup and login (1 year, `SameSite=Lax`, `Path=/`, and `Secure` on every host but `localhost`).
- Rate limiting is per client address and route; over-limit requests get `429` `rate_limited` with `Retry-After: 60` and create no session. Limits: `/api/auth/login` and `/api/auth/signup` 10/min, `/api/auth/password/check` 60/min, `/api/stars/batch` 60/min. Cloudflare counts per location and approximately.
- Login state is tied to the session cookie. Signup and login start a new session, set its cookie, and end any login on the old one; the old session stays. A star issued before login can still be saved after it. A user keeps at most 4 logins; a fifth evicts the oldest. Logout and eviction delete only the login.
- An unknown `session_id` cookie is replaced with a new session.
- Errors use `{error: <code>, code: <code>}`, status set to match. Some errors add fields, noted per endpoint below.
- Malformed requests (bad JSON, missing or wrong-typed fields, a body that is not typed as JSON) return 422 `malformed_request`.
- An unknown path under `/api` returns 404 `not_found`.
- Timestamps are UTC ISO 8601 strings with six fraction digits, such as `2026-01-31T12:00:00.123456Z`.

## Health
`GET /api/health` - anonymous. 200 `{status: "ok"}`.

## Stars
`POST /api/stars/batch` - anonymous; sets a session cookie if absent.
Body `{count: integer, 1-105}`.
200 `{stars: [{seed, tag}, ...]}`.

`POST /api/stars/save` - requires login.
Body `{seed, tag}`.
200 `{status: "saved"}`.
Errors: 401 `not_authenticated`; 400 `malformed_input` (bad base64url, or seed not 32 bytes); 403 `invalid_tag`; 409 `already_saved`; 409 `already_destroyed`.

`POST /api/stars/destroy` - requires login; caller must own the saved seed.
Body `{seed}`.
200 `{status: "destroyed"}`.
Errors: 401 `not_authenticated`; 400 `malformed_input`; 404 `not_saved` (never saved, already destroyed, or saved by someone else).

`GET /api/stars/mine` - requires login.
200 `{stars: [{seed, saved_at}, ...]}`, the caller's saved and not destroyed seeds, newest first.
Errors: 401 `not_authenticated`.

## Stats
`GET /api/stats` - anonymous.
200 `{saved: integer, destroyed: integer, died: integer}`.

`GET /api/stats/trends` - anonymous.
200 `{total_users: integer, trends: [{event_day, event_type, event_count}, ...]}`, ordered by day. `event_day` is a UTC date such as `2026-01-31`; `event_type` is `signup`, `saved`, or `destroyed`; `event_count` is that day's count.

## Auth
`GET /api/auth/signup-riddle` - anonymous.
200 `{riddle_id, text}`.

`POST /api/auth/password/check` - anonymous.
Body `{password, riddle_id}`.
200 `{rules: {color, zodiac, riddle, digit, special}}`, each a boolean.

`POST /api/auth/signup` - anonymous; logs the created account in on a new session and sets its cookie.
Body `{username (3-64 chars), password (<=127 chars), riddle_id}`.
200 `{id, username}`.
Errors: 422 `weak_password` `{error, code, rules}` (rules as above); 409 `username_taken`; 422 `malformed_request` for an out-of-range username or password length.

`POST /api/auth/login` - anonymous; logs the account in on a new session and sets its cookie.
Body `{username, password}`.
200 `{id, username}`.
Errors: 401 `invalid_credentials`.

`POST /api/auth/logout` - any session.
200 `{status: "logged_out"}`.

`GET /api/auth/me` - any session.
200 `{id, username}`.
Errors: 401 `not_authenticated`.
