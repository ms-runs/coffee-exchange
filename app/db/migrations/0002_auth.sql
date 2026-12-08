-- Personal logins, carried over from v1 (worker/migrations/0004_logins.sql and 0005_login_name.sql) with the same
-- columns and indexes, so existing passcode hashes keep working. people.id = reviewers.key.
-- No signups: people are added here, in D1, only.
-- Add a friend:   INSERT INTO reviewers (name, key, pass_sha256) VALUES ('Name', 'name', '<sha256 of passcode, lower-case, letters and digits only>');
-- Reset passcode: UPDATE reviewers SET pass_sha256 = '<new hash>' WHERE key = 'name'; DELETE FROM sessions WHERE reviewer_id = (SELECT id FROM reviewers WHERE key = 'name');
-- Lock someone out: UPDATE reviewers SET active = 0 WHERE key = 'name'; (sessions stop working at once)
CREATE TABLE IF NOT EXISTS reviewers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  key TEXT NOT NULL UNIQUE,            -- lower-case name, equals people.id
  pass_sha256 TEXT NOT NULL UNIQUE,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token_sha256 TEXT PRIMARY KEY,
  reviewer_id INTEGER NOT NULL REFERENCES reviewers(id),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
-- Failed login tries are counted per IP and per name.
CREATE TABLE IF NOT EXISTS login_fails (ip TEXT NOT NULL, at INTEGER NOT NULL, name TEXT);
CREATE INDEX IF NOT EXISTS login_fails_ip_at ON login_fails (ip, at);
CREATE INDEX IF NOT EXISTS login_fails_name_at ON login_fails (name, at);
