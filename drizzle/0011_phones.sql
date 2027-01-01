CREATE TABLE digest_phone_pairing (
  slot INTEGER PRIMARY KEY CHECK (slot = 1),
  token_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE digest_phones (
  id TEXT PRIMARY KEY NOT NULL,
  token_hash TEXT UNIQUE NOT NULL,
  platform TEXT NOT NULL,
  paired_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
