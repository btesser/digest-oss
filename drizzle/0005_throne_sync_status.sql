CREATE TABLE throne_sync_status (
  user_id TEXT PRIMARY KEY NOT NULL,
  last_attempt_at TEXT NOT NULL,
  last_success_at TEXT,
  result TEXT NOT NULL CHECK (result IN ('success', 'failed')),
  interval_minutes INTEGER
);
