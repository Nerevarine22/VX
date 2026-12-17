# Timeline Tactics · Shared world

## Play

Open [the main map](https://vx-ruddy.vercel.app/) to spectate or paste an invitation in the Join form. To play, open the private `data/Play-World.html` in a browser. Click E6 or J6, or scan the corresponding QR with a phone. Each invitation grants control of that castle. Share a single invitation privately if a second tester needs to play. Keep the launcher, invite file, Worker secrets and environment files out of screenshots, tickets, logs and version control.

Two demo seats represent @fabriziodegeno and @CrypoTerri. These invitations establish access to a demo castle only. The shared world has 48 castles across 42 columns and 30 rows. The other 46 castles belong to fictional defenders. The same seed gives every client the same lords, portraits, metrics, and garrisons. These castles can defend territory and gain tiles when a raid fails. They have no invites, initiate no attacks and use no X requests.

Use **World** to see the entire map, then tap a castle to inspect it. The crosshair takes you home. Open **Nearby** for a list of bordering castles. Its count and the crossed swords show which ones you can attack. You need the same follower bracket, a shared border, and three linked unprotected tiles on each side. Each capital and its founding tile stay protected.

**My defense** assigns unique cards to the border. The first lock is effective immediately. Edits queue for the next UTC day. A raid uses the cards, metrics, three target tiles and three risk tiles frozen at its start.

Use **Review raid** then **Start raid**. Play with a keyboard and mouse or the existing phone controls. Winning transfers three legal border tiles. A defeat, forfeit or 10-minute timeout reverses the transfer. A 24-hour shield protects the defender. Time continues while paused. A refresh in the same tab can resume from recent recorded inputs. If browser storage is disabled or the tab is lost, the server reservation and timer remain. Use **Practice** for unlimited unsaved raids and the original mock 24-hour duel. Practice does not affect the shared map.

## Map controls and rendering

- Drag with the left mouse button or one finger to move. Scroll or pinch to zoom at the pointer or midpoint. Right-drag horizontally to rotate and vertically to tilt. Q and E turn by 45°. Two fingers can twist the map while pinching.
- The cube changes the tilt. The compass restores north while keeping your position. The crosshair resets the view. **World** toggles the overview.
- Tap the layers button to explore Frontier without territory colors, borders, labels or raid markers. Tap it again to restore them. Amber outlines mark the target tiles and teal outlines mark the tiles at risk.
- The shared map uses local Three.js modules with WebGL 2. Browsers without WebGL 2 use the flat SVG map and keep the same world and controls for selecting castles. Practice retains its own SVG board and local saves.

The [renderer](src/world/relief) uses the existing hex IDs, neighbors and capital positions. A browser worker places scenery deterministically and builds 6×5 patches nearest the camera first. It bakes the roads and shadows into each patch. The renderer draws visible copies of each model together and switches to simpler castles and trees in the overview. A small texture stores ownership and raid status so a border can move without rebuilding the terrain.

The map draws on input, updates and animations. The drawing buffer is capped at 3.45 million pixels and 2× density. While the camera moves, large views render at a lower resolution. Small views keep their resolution unless the renderer falls behind. The terrain returns to full detail at rest and the HTML labels stay sharp during gestures.

## Development

Use Node 24.13 or newer.

```sh
npm ci
npm run world:local
```

Open [the local map](http://127.0.0.1:4175/?world) in two tabs. The local-only seat picker issues loopback test invites, with a separate PGlite data directory at `data/world-pg`. Miniflare runs the Worker and Durable Objects on port 8787. Only the database adapter and development invitations differ. The simulator never sends paid requests. The normal `npm run dev` opens practice. The Vercel build opens the shared map by default and keeps practice at `/?practice`. [Public origins](world-server/hosts.mjs) are included in the build and the private launcher. The Worker accepts the exact Vercel production origin from `APP_ORIGIN`. Keep all database and provider credentials server-side.

### Reproducing map checks

With the local map running, use `npm run test:profile` with Chrome installed. Set `FRONTIER_TEST_URL` to use another spectator URL. The script opens fresh Chrome sessions for 2560×1440 and touch emulation at 390×844 with a 3× device scale. It pans, scrolls or sends two simultaneous touch contacts for about five seconds per continuous action. Requests use browser pacing, so the number of input events can vary. Compare the same browser, GPU and display refresh rate. Test on physical phones separately.

The profile reports animation callback cadence (FPS, 95th percentile, longest interval in milliseconds, intervals over 50 ms), long tasks and Chrome CPU as a percentage of logical processor capacity. On Windows with PowerShell 7 it samples the test browser's private working set and dedicated GPU memory in MiB at the end of each phase, plus 3D engine activity from Windows counters where available. These figures cover the browser processes. They do not measure server load or frame presentation on a physical phone.

`npm run test:atlas` and `npm run test:world` create isolated local worlds for input, fallback, combat and synchronization tests. They do not use live player sessions.

## Cloud setup

1. Use a dedicated Neon branch. Put the pooled admin URL in ignored `.env.local` as `WORLD_DATABASE_URL`. This is separate from the Vercel and local practice variable `DATABASE_URL`. Run `npm run world:init` to create or upgrade the tables and invitations. The first upgrade registers the castles, expands the existing board once and preserves original ownership, timers, defenses, reservations and receipts in one transaction. The player table remains limited to two attackers. Future changes must preserve the stable IDs in [atlas.ts](src/world/atlas.ts). It is safe to repeat with the original invite file. Back up `data/world-invites.json` privately. Only SHA-256 hashes are stored in Postgres.
2. Run `node world-server/role.mjs` once. This creates a restricted login for the Worker and saves its connection string in ignored `data/worker-secrets.json`. The role can read the map, seat hashes and metric snapshots, update the region, and write the reservation, receipt, immutable transfer history and outbox records. Do not deploy the branch owner credential.
3. Sign into Wrangler. Review `wrangler.jsonc` and the target account. Use `npm run world:build` followed by `npm run world:check`. Deploy this test Worker and its static files together with `npx wrangler deploy --assets .wrangler/world-site --secrets-file data/worker-secrets.json --no-autoconfig`. Use the same Worker name and region on updates. Confirm the correct bindings and any existing provider secret after a release.
4. Generate the offline launcher with `node world-server/invites.mjs`. Browser fragments are removed on entry. After that, the token stays in session storage and the authorization header. Rotate a compromised invite by replacing just that seat's token hash in PostgreSQL and its corresponding local secret, then regenerate the launcher. Invites are reusable until rotated.
5. For the optional paid daily collector, run `node world-server/enable-metrics.mjs` once on the same branch. Store `TWITTERAPI_IO_KEY` via a Worker secret. Remove that Worker secret to stop paid collection. No browser route launches the collector. The [Cron Trigger](https://developers.cloudflare.com/workers/configuration/cron-triggers/) runs maintenance hourly at minute 17. Only the 17:17 UTC run can call TwitterAPI.io. It uses the database quota ledger with a maximum of two attempts per UTC day, one per approved handle, a 22-hour cooldown, and no retries after failure. The Vercel site serves static assets only. Keep just one active collector for a pair of accounts. Different branches have independent ledgers.
6. Inspect the latest `tactics_attempts` and `tactics_snapshots` after the first trigger. World uses cached snapshot summaries, or explicit Mock values if missing. Baselines must be 22–26 hours apart. Until then the UI reports totals only on recent posts. A missing field stays unavailable. An old cache is marked stale after 26 hours. The Worker uses bundled portraits.

## Consistency and scale

* A [Neon serverless client](https://neon.com/docs/serverless/serverless-driver) lives for one operation. A PostgreSQL transaction with a row lock on `world_regions` protects the current reservation, map revision and schedules. Each frontier currently has one eligible pair, so it allows one active raid. A unique pending index and per-raid receipt prevent conflicting starts and double settlement. Each transfer records the previous and next owner, hex ID, time and raid ID.
* A coordinator Durable Object per region replays bounded input records using the same fixed-step combat code. It checks elapsed time and a terminal result before settling. Client-provided scores, victory flags and target lists have no authority. Replay validation cannot establish that a human generated the inputs. This invitation model is for a test world.
* Each committed revision creates an outbox row. The coordinator distributes a complete public snapshot to 16 independent [hibernating WebSocket rooms](https://developers.cloudflare.com/durable-objects/best-practices/websockets/). No socket carries invitations or raw posts. After successful delivery to every room, the coordinator clears pending revisions up to that version. An alarm handles missed publication and raid expiration. Hourly maintenance is a fallback. Clients reject foreign regions, ignore stale revisions and reconnect with jitter. A shard coalesces concurrent cold reads and serves new viewers from a short-lived snapshot.
* Monitor `world_outbox` for stranded revisions, overdue `world_raids` rows, daily collector statuses, Worker errors, and Neon compute usage. The receipt is authoritative after a lost response. Retry submission using the same raid ID. Never clear a reservation to simulate a retry. Back up Neon before changing the schema. Keep sessions on compatible combat rules during deployments.
* A single seeded board supports two simultaneous player identities and many spectators. The local load harness tests socket fan-out, not 10,000 concurrent simulations. Adding thousands of distinct player castles needs a larger partitioned world, authenticated player provisioning, per-region coordination, cross-region ownership rules, budgeted collection, and load testing in the target cloud environment.

## Verification

```sh
npm test
npm run build:vercel
npm run world:build
npm run world:check
npm run test:world
npm run test:atlas
npm run test:load -- 10000
```

The browser test creates an isolated map, uses desktop combat input and a phone-sized defender, forces a reconnect, and checks PostgreSQL receipts and live ownership. The load harness is strictly loopback. It connects real sockets, starts a raid, settles a forfeit and checks three specific ownership changes on each connection. The harness stops early if the host has too little free memory. Tests use fixtures for paid metrics.
