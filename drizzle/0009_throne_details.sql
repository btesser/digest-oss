CREATE TABLE throne_details (
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  session_updated_at TEXT NOT NULL,
  detail TEXT NOT NULL CHECK(json_valid(detail)),
  fetched_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id,session_id),
  FOREIGN KEY (user_id,session_id) REFERENCES throne_sessions(user_id,id) ON DELETE CASCADE
);
CREATE VIEW throne_samples AS
  SELECT d.user_id, d.session_id, m.key AS ordinal,
    json_extract(m.value,'$.series') AS series,
    json_extract(m.value,'$.timestamp') AS ts,
    json_extract(m.value,'$.value') AS value
  FROM throne_details d JOIN throne_sessions s ON s.user_id=d.user_id AND s.id=d.session_id
    AND s.updated_at=d.session_updated_at, json_each(d.detail,'$.metrics') m;

CREATE TABLE throne_android_details (
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  session_updated_at TEXT NOT NULL,
  readings TEXT NOT NULL CHECK(json_valid(readings)),
  checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id,session_id),
  FOREIGN KEY (user_id,session_id) REFERENCES throne_sessions(user_id,id) ON DELETE CASCADE
);
