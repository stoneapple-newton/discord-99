CREATE TABLE IF NOT EXISTS activity_access (
  guild text NOT NULL,
  channel text NOT NULL,
  actor text NOT NULL,
  code_hash text UNIQUE,
  code_until timestamptz,
  session_hash text UNIQUE,
  session_until timestamptz,
  PRIMARY KEY (guild,channel,actor)
);
