# Data contract: the D1 database

The backend owns one D1 database, bound to the Worker as `DATABASE`. `migrations/` is the source of truth for the schema. Nothing else reads the database; the analytics page gets its numbers through the API.

## Tables and columns

- `users`: `id` (`TEXT` primary key, a UUID), `username` (`TEXT UNIQUE NOT NULL`, 3 to 64 characters), `password_hash` (an argon2id hash in PHC format), `created_at`.
- `sessions`: `session_id` (`TEXT` primary key), `counter` (`INTEGER NOT NULL DEFAULT 0`, the Session's Issuance count), `created_at`. Rows are never deleted. `SUM(counter)` is every Star ever Issued.
- `logins`: `session_id` (primary key, references `sessions`), `user_id` (references `users`), `logged_in_at`. One row per logged-in Session.
- `saved_stars`: one row per Sky ever Saved. `seed` (`BLOB` primary key, 32 bytes), `owner_id` (references `users`), `saved_at` (NULL only on some Destroyed Skies), `destroyed_at` (NULL while the Sky is still Saved).

## Encodings

- A timestamp is UTC ISO 8601 text with six fraction digits, such as `2026-01-31T12:00:00.123456Z`.
- Every table is `STRICT`.

## Counts

Saved counts `saved_stars` rows with `destroyed_at` NULL; Destroyed counts rows with `destroyed_at` set. Died is a computed total: Issued minus Saved minus Destroyed.
