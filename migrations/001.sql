BEGIN;
CREATE TABLE IF NOT EXISTS games (
 id text PRIMARY KEY,
 sequence bigint GENERATED ALWAYS AS IDENTITY,
 guild text NOT NULL, channel text NOT NULL,
 version integer NOT NULL DEFAULT 1 CHECK(version=1),
 state jsonb NOT NULL,
 phase text GENERATED ALWAYS AS (state->>'phase') STORED,
 revision integer GENERATED ALWAYS AS ((state->>'rev')::integer) STORED,
 board text, rendered integer NOT NULL DEFAULT 0,
 dirty boolean NOT NULL DEFAULT true,
 lease uuid, until_at timestamptz, last_error text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS open_channel ON games(guild,channel) WHERE phase IN ('LOBBY','ACTIVE');
CREATE INDEX IF NOT EXISTS latest ON games(guild,channel,sequence DESC);
CREATE TABLE IF NOT EXISTS interactions (
 id text PRIMARY KEY, actor text NOT NULL, game text REFERENCES games(id),
 kind text NOT NULL, outcome text NOT NULL, revision integer,
 processed_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
