-- Additive. One lockable aggregate per frontier, never a global write lock.
CREATE TABLE IF NOT EXISTS tactics_snapshots (
  handle text NOT NULL, at bigint NOT NULL, posts jsonb NOT NULL, PRIMARY KEY(handle,at)
);
CREATE TABLE IF NOT EXISTS world_regions (
  region text PRIMARY KEY, revision bigint NOT NULL DEFAULT 0,
  board jsonb NOT NULL, CHECK ((board->>'revision')::bigint=revision AND board->>'region'=region)
);
CREATE TABLE IF NOT EXISTS world_players (
  region text REFERENCES world_regions, seat smallint NOT NULL,
  token_hash text UNIQUE NOT NULL, PRIMARY KEY(region,seat)
);
-- Legacy maps allowed just the two original invitations. Existing keys and
-- the foreign keys used by raids stay intact when enabling new seats.
ALTER TABLE world_players DROP CONSTRAINT IF EXISTS world_players_seat_check;
CREATE TABLE IF NOT EXISTS world_placements (
  region text NOT NULL, seat smallint NOT NULL, revision bigint NOT NULL,
  request_id uuid NOT NULL, at bigint NOT NULL, old_home text, new_home text NOT NULL,
  previous text[] NOT NULL, acquired text[] NOT NULL, PRIMARY KEY(region,revision), UNIQUE(region,seat,request_id),
  FOREIGN KEY(region,seat) REFERENCES world_players
);
-- Only player seats may attack. Fictional defenders have a castle but no login.
CREATE TABLE IF NOT EXISTS world_castles (
  region text REFERENCES world_regions, id smallint NOT NULL, PRIMARY KEY(region,id)
);
INSERT INTO world_castles(region,id) SELECT region,seat FROM world_players ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS world_raids (
  region text REFERENCES world_regions, id uuid NOT NULL, attacker smallint NOT NULL,
  defender smallint NOT NULL, started bigint NOT NULL, run jsonb NOT NULL,
  ended bigint, receipt jsonb, PRIMARY KEY(region,id),
  FOREIGN KEY(region,attacker) REFERENCES world_players,
  CONSTRAINT world_raids_castle_fk FOREIGN KEY(region,defender) REFERENCES world_castles,
  CHECK (attacker<>defender AND (ended IS NULL)=(receipt IS NULL))
);
-- Existing regions used the implicit foreign key to world_players.
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='world_raids'::regclass
             AND conname='world_raids_region_defender_fkey') THEN
    ALTER TABLE world_raids ADD CONSTRAINT world_raids_castle_fk
      FOREIGN KEY(region,defender) REFERENCES world_castles;
    ALTER TABLE world_raids DROP CONSTRAINT world_raids_region_defender_fkey;
  END IF;
END $migration$;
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

DO $placement_grants$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='vx_frontier_worker') THEN
    GRANT INSERT ON world_players,world_castles TO vx_frontier_worker;
    GRANT SELECT,INSERT ON world_placements TO vx_frontier_worker;
  END IF;
END $placement_grants$;
