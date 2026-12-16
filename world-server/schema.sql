-- Additive. One lockable aggregate per frontier, never a global write lock.
CREATE TABLE IF NOT EXISTS tactics_snapshots (
  handle text NOT NULL, at bigint NOT NULL, posts jsonb NOT NULL, PRIMARY KEY(handle,at)
);
CREATE TABLE IF NOT EXISTS world_regions (
  region text PRIMARY KEY, revision bigint NOT NULL DEFAULT 0,
  board jsonb NOT NULL, CHECK ((board->>'revision')::bigint=revision AND board->>'region'=region)
);
CREATE TABLE IF NOT EXISTS world_players (
  region text REFERENCES world_regions, seat smallint CHECK (seat IN (0,1)),
  token_hash text UNIQUE NOT NULL, PRIMARY KEY(region,seat)
);
CREATE TABLE IF NOT EXISTS world_raids (
  region text REFERENCES world_regions, id uuid NOT NULL, attacker smallint NOT NULL,
  defender smallint NOT NULL, started bigint NOT NULL, run jsonb NOT NULL,
  ended bigint, receipt jsonb, PRIMARY KEY(region,id),
  FOREIGN KEY(region,attacker) REFERENCES world_players,
  FOREIGN KEY(region,defender) REFERENCES world_players,
  CHECK (attacker<>defender AND (ended IS NULL)=(receipt IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS world_pending ON world_raids(region) WHERE ended IS NULL;
CREATE TABLE IF NOT EXISTS world_transfers (
  region text NOT NULL, raid_id uuid NOT NULL, cell text NOT NULL, at bigint NOT NULL,
  previous_owner smallint NOT NULL, new_owner smallint NOT NULL,
  PRIMARY KEY(region,raid_id,cell), FOREIGN KEY(region,raid_id) REFERENCES world_raids,
  CHECK (previous_owner<>new_owner)
);
CREATE INDEX IF NOT EXISTS world_tile_history ON world_transfers (region,cell,at DESC);
-- Full-state delivery means several pending changes can be coalesced into the latest revision.
CREATE TABLE IF NOT EXISTS world_outbox (
  region text REFERENCES world_regions, revision bigint NOT NULL, PRIMARY KEY(region,revision)
);
