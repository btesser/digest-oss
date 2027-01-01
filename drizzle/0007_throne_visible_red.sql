-- Optional Throne beta device observation. A missing result remains unknown.
CREATE TABLE throne_visible_red (
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  session_updated_at TEXT NOT NULL,
  detected INTEGER CHECK (detected IN (0, 1)),
  checked_at TEXT NOT NULL,
  PRIMARY KEY (user_id, session_id),
  FOREIGN KEY (user_id, session_id) REFERENCES throne_sessions(user_id, id) ON DELETE CASCADE
);
