CREATE TABLE throne_sessions (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  started_at TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  source_type TEXT NOT NULL,
  has_stool INTEGER NOT NULL,
  scores TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX throne_sessions_user_time ON throne_sessions(user_id, completed_at);
CREATE TABLE throne_links (
  user_id TEXT NOT NULL,
  entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  session_id TEXT,
  manual INTEGER NOT NULL,
  PRIMARY KEY (user_id, entry_id),
  FOREIGN KEY (user_id, session_id) REFERENCES throne_sessions(user_id, id)
);
