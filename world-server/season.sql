-- Isolated test seasons. Legacy board JSON is never a writer for these rows.
CREATE TABLE IF NOT EXISTS s_campaign (
 id text PRIMARY KEY, starts bigint NOT NULL, ends bigint, version text NOT NULL,
 revision integer NOT NULL DEFAULT 0, CHECK(ends>starts)
);
CREATE TABLE IF NOT EXISTS s_player (
 season text REFERENCES s_campaign, seat int NOT NULL, state jsonb NOT NULL,
 version int NOT NULL DEFAULT 0, PRIMARY KEY(season,seat)
);
CREATE TABLE IF NOT EXISTS s_tile (
 season text REFERENCES s_campaign, cell text NOT NULL, owner int, raid uuid, looted boolean NOT NULL DEFAULT false,
 acquired bigint, version int NOT NULL DEFAULT 0, PRIMARY KEY(season,cell),
 FOREIGN KEY(season,owner) REFERENCES s_player
);
CREATE INDEX IF NOT EXISTS s_owned ON s_tile(season,owner) WHERE owner IS NOT NULL;
CREATE TABLE IF NOT EXISTS s_run (
 season text NOT NULL, id uuid NOT NULL, attacker int NOT NULL, defender int NOT NULL,
 epoch int NOT NULL, config jsonb NOT NULL, trace jsonb NOT NULL DEFAULT '[]', ticks int NOT NULL DEFAULT 0,
 expires bigint NOT NULL, result jsonb, ended bigint, PRIMARY KEY(season,id),
 FOREIGN KEY(season,attacker) REFERENCES s_player,
 CHECK (attacker<>defender AND (result IS NULL)=(ended IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS s_one_attack ON s_run(season,attacker) WHERE ended IS NULL;
CREATE INDEX IF NOT EXISTS s_alarm ON s_run(season,expires) WHERE ended IS NULL;
CREATE INDEX IF NOT EXISTS s_history ON s_run(season,ended DESC) WHERE ended IS NOT NULL;
CREATE TABLE IF NOT EXISTS s_pair (
 season text NOT NULL, epoch int NOT NULL, attacker int NOT NULL, defender int NOT NULL, raid uuid NOT NULL,
 PRIMARY KEY(season,epoch,attacker,defender), FOREIGN KEY(season,raid) REFERENCES s_run
);
CREATE TABLE IF NOT EXISTS s_request (
 season text NOT NULL, seat int NOT NULL, id uuid NOT NULL, fingerprint text NOT NULL, response jsonb,
 PRIMARY KEY(season,seat,id), FOREIGN KEY(season,seat) REFERENCES s_player
);
CREATE TABLE IF NOT EXISTS s_ledger (
 season text NOT NULL, seat int NOT NULL, event text NOT NULL, at bigint NOT NULL, reason text NOT NULL,
 delta jsonb NOT NULL, cells text[] NOT NULL, PRIMARY KEY(season,seat,event), FOREIGN KEY(season,seat) REFERENCES s_player
);
CREATE TABLE IF NOT EXISTS s_event (
 season text REFERENCES s_campaign, revision int NOT NULL, packet jsonb NOT NULL, sent boolean DEFAULT false,
 PRIMARY KEY(season,revision)
);
CREATE INDEX IF NOT EXISTS s_delivery ON s_event(season,revision) WHERE NOT sent;
DO $grants$
BEGIN
 IF EXISTS(SELECT FROM pg_roles WHERE rolname='vx_frontier_worker') THEN
  GRANT SELECT, UPDATE ON s_campaign,s_tile,s_player TO vx_frontier_worker;
  GRANT SELECT, INSERT, UPDATE ON s_run,s_request,s_event TO vx_frontier_worker;
  GRANT SELECT, INSERT, DELETE ON s_pair TO vx_frontier_worker;
  GRANT INSERT ON s_ledger TO vx_frontier_worker;
 END IF;
END $grants$;
