-- Apply only if the dedicated daily collector is being enabled.
CREATE TABLE IF NOT EXISTS tactics_attempts (
  handle text NOT NULL, utc_day bigint NOT NULL, at bigint NOT NULL,
  status text NOT NULL CHECK(status IN ('pending','ok','failed')),
  PRIMARY KEY(handle,utc_day)
);
GRANT SELECT,INSERT,UPDATE(status) ON tactics_attempts TO vx_frontier_worker;
GRANT INSERT ON tactics_snapshots TO vx_frontier_worker;
