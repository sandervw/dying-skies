-- Timestamps are UTC ISO text with six fraction digits, so text order is time order.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL CHECK (length(username) BETWEEN 3 AND 64),
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000Z', 'now'))
) STRICT;

-- Sessions are never deleted; their Issuance counts sum to all-time Issued.
CREATE TABLE sessions (
  session_id TEXT PRIMARY KEY,
  counter INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000Z', 'now'))
) STRICT;

CREATE TABLE logins (
  session_id TEXT PRIMARY KEY REFERENCES sessions(session_id),
  user_id TEXT NOT NULL REFERENCES users(id),
  logged_in_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000Z', 'now'))
) STRICT;

-- Every Star ever Saved; destroyed_at stays NULL while it is Saved.
CREATE TABLE saved_stars (
  seed BLOB PRIMARY KEY,
  owner_id TEXT REFERENCES users(id),
  saved_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000Z', 'now')),
  destroyed_at TEXT
) STRICT;
