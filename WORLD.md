# Timeline Tactics · Shared world

> Historical campaign notes. The playable client now contains the read-only frontier and King’s Duel. See [README.md](README.md) for current routes, controls and tests.

## Play

Open the map to spectate, choose **Found a castle**, or select either shared test profile. During the public test, anyone can play, move, spend resources and change territory for seats 0 and 1 across the classic and raid maps. Tap your avatar to leave a test castle. A newly founded castle still requires its own private browser key or link. Keep the private launcher, invite file, Worker secrets and environment files out of screenshots, tickets, logs and version control.

The Worker allows only the two public selectors when `OPEN_TEST_CASTLES` is exactly `"true"`. It never issues private invites. To close access, set it to `"false"` in `wrangler.jsonc` and redeploy the Worker. Set `VITE_OPEN_TEST_CASTLES` to `'false'` in both `world-server/build.mjs` and `server/build-vercel.mjs` and rebuild both clients to restore the invitation UI. Run `node tests/raid-entry.mjs --open` and `node tests/raid-entry.mjs` to check both modes locally.

Two demo seats represent @fabriziodegeno and @CrypoTerri. These invitations establish access to a demo castle only. The shared world starts with 48 castles on 5,040 connected hexes. The [coast](src/world/coast.ts) defines the playable spans on each row. The surrounding sea has no tile IDs and cannot receive a castle. The initial map leaves 3,202 hexes free. Rivers and inland lakes are terrain within playable hexes. A new castle raises a small terrace under its foundation. The other 46 initial castles belong to fictional defenders. The same seed gives every client the same lords, portraits, metrics, and garrisons. These castles can defend territory and gain tiles when a raid fails. They have no invites, initiate no attacks and use no X requests.

## Founding and moving

Choose **Found a castle** as a spectator or **Move castle** from your castle panel. Tap any outlined free hex or enter its coordinate and choose **Locate**. **Find a site** looks for enough space and a legal raid target. **Next site** offers another location. You can also pick an isolated hex. Previewing or canceling never changes the shared world.

- A new player receives a generated demo profile such as `@ranger1` and up to ten connected tiles, including the capital. These profiles use fixture metrics and never enter the paid X collector.
- The [planner](src/world/settlement.ts) expands from the selected empty tile through adjacent free cells and, for a move, your current cells. It prefers the nearest available cell on the frontier. The target size is your current area including conquests. Shape can change. Former cells outside the new border become neutral. The capital and one founding cell, if present, are protected at their new positions. A one-cell castle protects just the capital.
- If there is too little room, check the displayed count and confirm the exact loss or choose another site. Lost area is permanent. There is no move cooldown in this demo. Defense cards and raid history follow the player. Neither participant can move during an active raid.
- The Worker recalculates the plan under the region lock, checks the revision, records each placement once in `world_placements` and broadcasts the new revision. The board stores castle positions by stable player ID, with seeded positions as a fallback for older boards.
- For a new castle, the browser creates a private key before the request and keeps it in local storage for reconnects. **My defense → Copy private castle link** gives access from another browser. Keep a private backup before clearing storage. Leaving the castle returns to spectator mode on this device and does not revoke the key. There is no account recovery service.

## Raids

Use **World** to see the entire map, then tap a castle to inspect it. The crosshair takes you home. Open **Nearby** for a list of bordering castles. Its count and the crossed swords show which ones you can attack. During this test any neighboring castle is eligible, including those in another follower bracket. Each capital and its current founding tile stay protected.

**My defense** assigns unique cards to the border. The first lock is effective immediately. Edits queue for the next UTC day. A raid freezes cards, metrics and stakes at its start. All three cards apply even if fewer tiles are at risk.

Use **Review raid** then **Start raid** in a neighbor's panel, including after a move. The Stag King fight uses the same sword combo, bash, dodge and touch controls as economy raids. The shared world uses a starter hero with no economy inventory. Reach strengthens the king's health, Conversation adds guards, Signal enables bursts and Momentum increases his damage. Each card scales with its tier and position. Slots apply 100%, 80% and 60% of the tier's bonus, rounded to the nearest whole point. The preview and server share this calculation.

Both sides stake three connected, unprotected border tiles when possible. On a narrow border each stakes one. If either side has only protected border tiles, you can still fight with no land at risk. Victory takes the opponent’s stake. Defeat, forfeit or timeout loses yours. A new battle lasts 120 seconds with 15 seconds for submitting the replay. Opening settings or reloading never stops the clock. A refresh in the same tab can resume from recent recorded inputs. Older reservations retain their original simulation and timeout. During this playtest there is no raid cooldown, including for castles with an old shield. You can challenge the same castle again as soon as the raid ends if you still share a border. The header's **Raid map** shortcut opens the separate economy board. **Practice** retains the original local raid and mock 24-hour duel.

The fixed Stag arena caches scenery color and depth before combat. Actors, dynamic shadows, banners and attack tells draw every frame. On software WebGL or after context loss, Canvas uses frames of the same rigs. Rebuild those sprites with `node tools/raid-art/bake.mjs stag`. Use `node tests/raid-perf.mjs` for an isolated frame timing check. Add `--software` to simulate SwiftShader or `--canvas` to disable WebGL.

## Map controls and rendering

- Drag with the left mouse button or one finger to move. Scroll or pinch to zoom at the pointer or midpoint. Right-drag horizontally to rotate and vertically to tilt. Q and E turn by 45°. Two fingers can twist the map while pinching.
- The cube changes the tilt. The compass restores north while keeping your position. The crosshair resets the view. **World** toggles the overview.
- Tap the layers button to explore Frontier without territory colors, borders, labels or raid markers. Tap it again to restore them. Amber outlines mark the target tiles and teal outlines mark the tiles at risk.
- The shared map uses local Three.js modules with WebGL 2. Browsers without WebGL 2 use the flat SVG map and keep the same world and controls for selecting castles. Practice retains its own SVG board and local saves.

The west and center are mainly lowlands. The eastern range includes snow, passes and coastal ridges. The [grid](src/map.ts) retains every old coordinate. New western and northern strips wrap into unused IDs so coordinate names can jump at the old edge. Use the visible shared edge to determine adjacency. Permanent flags and diagonal hatching identify conquered land. Raid marks take priority while reviewing a new attack.

The [renderer](src/world/relief) uses the existing hex IDs and neighbors and reads capital positions from the shared board. A browser worker places scenery deterministically and builds 6×5 patches nearest the camera first. It bakes the roads and shadows into each patch. The renderer draws visible copies of each model together and switches to simpler castles and trees in the overview. A small texture stores ownership and raid status so a border can move without rebuilding the terrain. When a castle changes position, the terrain worker fits a new foundation at the destination and restores the original terrain at the previous location.

The overview uses 16 coarse terrain strips. At close range, the renderer keeps the visible detailed patches and evicts the least recently used patches above a 24-patch budget on narrow displays or 40 on larger displays. It can exceed this budget to cover the visible area plus six recently used patches. A spatial index selects visible props. Portraits are created when their nameplate needs them. The two demo summaries and authoritative board still arrive together in revisioned snapshots. Camera gestures make no server requests.

The [castle size curve](src/world/castleSize.ts) uses total current holdings. The scale starts at 0.64 for one hex, reaches 0.98 at 18 and stops at 1.25 at 45. Neighbors within two rings reduce the available space. Both sides resize during a transfer, with the flags following the new roof height. The change is visual only and requires no additional saved fields.

The **Wind** button toggles animated scenery on this device. The camera caches one color and depth image while at rest so only the moving foreground needs another draw. The foreground runs at up to 20 frames per second on desktop and 15 on a phone, with lower caps under load. The loop stops for World view, placement, hidden tabs, raids and reduced motion. Camera input has its own frame rate.

[Adaptive detail](src/world/relief/detail.ts) starts balanced on each page load. Moving frames are sampled in groups of 18. Six intervals above 23 ms in a group lower the quality by one step. Four consecutive smooth groups restore one step. A hold between changes avoids rapid switching. Data attributes on the map canvas expose the profile, terrain detail, castle detail and animation status for browser checks.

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

`npm run test:settlement`, `npm run test:atlas` and `npm run test:world` create isolated local worlds for input, fallback, combat and synchronization tests. They do not use live player sessions.

## Cloud setup

1. Use a dedicated Neon branch. Put the pooled admin URL in ignored `.env.local` as `WORLD_DATABASE_URL`. This is separate from the Vercel and local practice variable `DATABASE_URL`. Run `npm run world:init` to create or upgrade the tables and invitations. The v1 to v2 upgrade keeps all player holdings, all raid participants and every edited estate intact. Only pristine NPCs may move. It restores conquest markers from the transfer ledger, preserving timers, defenses, reservations and receipts in the same transaction. Run the migration before releasing the updated Worker and client. It removes the legacy two-seat restriction, adds the placement ledger and grants the existing Worker role access. Keep the original 48 IDs reserved. Update both UI builds with the Worker and have existing tabs reload for rules version 2. Future changes must preserve the stable IDs in [atlas.ts](src/world/atlas.ts). It is safe to repeat with the original invite file. Back up `data/world-invites.json` privately. Only SHA-256 hashes are stored in Postgres.
2. Run `node world-server/role.mjs` once. This creates a restricted login for the Worker and saves its connection string in ignored `data/worker-secrets.json`. The role can read the map, seat hashes and metric snapshots, update the region, and write the reservation, receipt, immutable transfer history and outbox records. Do not deploy the branch owner credential.
3. Sign into Wrangler. Review `wrangler.jsonc` and the target account. Use `npm run world:build` followed by `npm run world:check`. Deploy this test Worker and its static files together with `npx wrangler deploy --assets .wrangler/world-site --secrets-file data/worker-secrets.json --no-autoconfig`. Use the same Worker name and region on updates. Confirm the correct bindings and any existing provider secret after a release.
4. Generate the offline launcher with `node world-server/invites.mjs`. Browser fragments are removed on entry. Original invite tokens stay in session storage and the authorization header. Locally created castles also use persistent browser storage. Rotate a compromised invite by replacing just that seat's token hash in PostgreSQL and its corresponding local secret, then regenerate the launcher. Invites are reusable until rotated.
5. For the optional paid daily collector, run `node world-server/enable-metrics.mjs` once on the same branch. Store `TWITTERAPI_IO_KEY` via a Worker secret. Remove that Worker secret to stop paid collection. No browser route launches the collector. The [Cron Trigger](https://developers.cloudflare.com/workers/configuration/cron-triggers/) runs maintenance hourly at minute 17. Only the 17:17 UTC run can call TwitterAPI.io. It uses the database quota ledger with a maximum of two attempts per UTC day, one per approved handle, a 22-hour cooldown, and no retries after failure. The Vercel site serves static assets only. Keep just one active collector for a pair of accounts. Different branches have independent ledgers.
6. Inspect the latest `tactics_attempts` and `tactics_snapshots` after the first trigger. World uses cached snapshot summaries, or explicit Mock values if missing. Baselines must be 22–26 hours apart. Until then the UI reports totals only on recent posts. A missing field stays unavailable. An old cache is marked stale after 26 hours. The Worker uses bundled portraits.

## Consistency and scale

* A [Neon serverless client](https://neon.com/docs/serverless/serverless-driver) lives for one operation. A PostgreSQL transaction with a row lock on `world_regions` protects the current reservation, map revision and schedules. Each frontier currently has one eligible pair, so it allows one active raid. A unique pending index and per-raid receipt prevent conflicting starts and double settlement. Each transfer records the previous and next owner, hex ID, time and raid ID.
* A coordinator Durable Object per region replays bounded input records using the same fixed-step combat code. It checks elapsed time and a terminal result before settling. Client-provided scores, victory flags and target lists have no authority. Replay validation cannot establish that a human generated the inputs. This invitation model is for a test world.
* Each committed revision creates an outbox row. The coordinator distributes a complete public snapshot to 16 independent [hibernating WebSocket rooms](https://developers.cloudflare.com/durable-objects/best-practices/websockets/). No socket carries invitations or raw posts. After successful delivery to every room, the coordinator clears pending revisions up to that version. An alarm handles missed publication and raid expiration. Hourly maintenance is a fallback. Clients reject foreign regions, ignore stale revisions and reconnect with jitter. A shard coalesces concurrent cold reads and serves new viewers from a short-lived snapshot.
* Monitor `world_outbox` for stranded revisions, overdue `world_raids` rows, daily collector statuses, Worker errors, and Neon compute usage. The receipt is authoritative after a lost response. Retry submission using the same raid ID. Never clear a reservation to simulate a retry. Back up Neon before changing the schema. Keep sessions on compatible combat rules during deployments.
* A single seeded board has finite free land and supports one active raid at a time. Founding is open to test clients. Browser keys do not enforce one castle per person. Add signup and abuse controls before opening a persistent public world. The local load harness tests socket fan-out, not 10,000 concurrent simulations. Adding thousands of distinct player castles needs a larger partitioned world, authenticated player provisioning, per-region coordination, cross-region ownership rules, budgeted collection, and load testing in the target cloud environment.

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
