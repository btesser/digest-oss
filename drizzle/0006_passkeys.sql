CREATE TABLE digest_passkeys (
  id TEXT PRIMARY KEY NOT NULL,
  public_key BLOB NOT NULL,
  counter INTEGER NOT NULL
);

CREATE TABLE digest_passkey_challenges (
  token_hash TEXT PRIMARY KEY NOT NULL,
  challenge TEXT NOT NULL,
  purpose TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE digest_browser_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  expires_at INTEGER NOT NULL
);
