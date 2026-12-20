# Timeline Tactics

A Vite and TypeScript territory game that runs locally or on Vercel. Castle Defense can use saved X post counters for two demo profiles. Account ownership is unverified. The follower brackets, base garrison and 24-hour duel are all fictional. Combat runs locally and never contacts X.

## Economy playtest

Use Node 24 and run `npm ci` followed by `npm run season:local`. Visit [the raid playtest](http://127.0.0.1:4188/?raids) to play the new strategy loop. Select a neighboring castle to preview a raid, a plus sign to buy territory, or **My castle** to train, craft and set defenses. The menu at the top right changes the local test seat or advances time. The [raid playtest guide](SEASON.md) covers rules, verification, storage, and deployment boundaries. The test uses mock metrics and has no dependency on a hosted database.

## Shared world

Open [Timeline Tactics](https://vx-ruddy.vercel.app/) to watch the shared frontier or choose the @fabriziodegeno or @CrypoTerri test castle without a code. Everyone using a test castle shares its progress. [Raid](https://vx-ruddy.vercel.app/?raids&raid=auto) opens the new raid preview after profile selection. **World** reveals all 48 castles and **Nearby** lists the current borders and eligible raids. The 46 fictional defenders use seeded stats and never consume X requests. [Practice](https://vx-ruddy.vercel.app/?practice) has unlimited local raids and the demo duel. See [World setup and operations](WORLD.md) for access, deployment and local testing.

On WebGL 2 devices the world has 3D terrain and castles rendered with Three.js. Right-drag to orbit or tilt, scroll to zoom, or use two fingers to pinch and rotate. The compass faces north.

## Run

Use Node 24.13 or newer with built-in SQLite support. Install packages once. Keep the same browser profile and port to retain the original localStorage game.

```sh
npm ci
npm run dev -- --host 127.0.0.1 --port 4173 --strictPort
```

Open [Timeline Tactics](http://127.0.0.1:4173/). For the production preview with read-only local metrics and the paid route disabled, use this in a separate terminal.

```sh
npm run build
npm run preview -- --host 127.0.0.1 --port 4174 --strictPort
```

### Portraits

The E6 and J6 portraits are public X profile images, initially cached via Unavatar for [@fabriziodegeno](https://x.com/fabriziodegeno) and [@CrypoTerri](https://x.com/CrypoTerri). The other castles keep their original painted portraits. During a metrics refresh, the server checks the approved author’s profile image in the same response and can cache a changed image from the X media CDN in the active database. The separate image download has no API credentials. Missing or failed pictures retain the local fallback. The browser only displays local assets or embedded data.

## Deploy the shared map to Vercel

Vercel builds `main` using `npm run build:vercel`. The [Build Output API](https://vercel.com/docs/build-output-api/primitives) package in `.vercel/output` contains the static app. The browser connects directly to the configured Cloudflare Worker over HTTPS and WebSockets. The Worker owns the Neon connection and the single daily metrics job. Keep provider credentials, connection strings and the private launcher off Vercel.

The two public origins are in [hosts.mjs](world-server/hosts.mjs). For a domain change, update the exact `APP_ORIGIN` in [wrangler.jsonc](wrangler.jsonc) and deploy the Worker before sharing new links. Regenerate the private launcher using `node world-server/invites.mjs`. Existing workers.dev invitations still use the same map. Vercel preview hostnames do not have access by default.

## Castle Defense in practice mode

Open **My defense** in the top bar or tap your own castle, E6. To change the practice opponent, choose **Enemy defenses** on the raid preview. The [server list](server/provider.mjs) maps @fabriziodegeno to E6 and @CrypoTerri to J6. J6 retains the original second creator’s internal ID, color, territory and demo bracket. The local player stays @fabriziodegeno.

1. Select **Change** on Gatehouse, Banner Pass or Crown Rise. Each row shows the border tile, tier and effect in combat. **Use** equips the spare card. **Swap** trades cards with the named phase. The X metrics section shows raw counters, coverage, time and thresholds.
2. **Lock defense** saves the order for the current UTC day on the demo clock. **Edit tomorrow** and **Queue for tomorrow** schedule a different order. **Advance demo day** changes only demo time. A queued order locks at rollover. With no queued change, the previous order carries over and becomes editable.
3. Select **Test my defense** at home or **Raid preview** at an enemy castle. The starting border pairs E6’s G5, G6 and G7 with J6’s H5, H6 and H7. The preview updates when the border moves. At home, choose **Raid as @CrypoTerri** to play the attacker. Victory temporarily awards the attacker three of E6’s tiles. Defeat temporarily awards E6 three of J6’s tiles.
4. **Start raid** freezes the attacker, defender, stake IDs, three cards, levels, summary values, coverage and source snapshot IDs. This snapshot lasts for one practice run. Only an explicit **Lock defense** saves a lineup.
5. **Reset demo** clears game state, including schedules and historical results. The database history and daily request budget survive a game reset.

### Card rules

The two numbers in each cell are the inclusive minimums for tiers 2 and 3. Smaller values use tier 1. Tier 3 caps all effects. An em dash means the metric is unavailable and the base tier applies. Real zeroes are shown as 0. Edit the [threshold table and effects](src/defense/lineup.ts) to retune the demo.

| Follower bracket | Reach, views | Conversation, replies | Signal, quotes | Momentum, reposts |
| --- | ---: | ---: | ---: | ---: |
| 0–10K | 400 / 4,000 | 4 / 20 | 1 / 5 | 2 / 8 |
| 10K–50K | 1,000 / 10,000 | 10 / 45 | 2 / 12 | 3 / 15 |
| 50K–100K | 5,000 / 30,000 | 20 / 90 | 5 / 25 | 8 / 36 |
| 100K+ | 10,000 / 60,000 | 45 / 180 | 10 / 50 | 15 / 70 |

- **Reach** adds one to three archers at entry to its assigned phase, including Crown Rise.
- **Conversation** adds one wave of one to three guards after the ordinary waves. On Crown Rise it summons them once at 22 boss HP.
- **Signal** puts one to three blast zones on the floor, starting 4.8 seconds into combat and repeating every eight seconds. Each warning lasts 1.6 seconds before a 12-damage hit.
- **Momentum** adds one to three guards who move at 165 units per second. Ordinary guards move at 87 or 105. Cards leave all health pools unchanged.

### Local metrics and cost controls

The app works without a key. For an optional live snapshot, copy [.env.example](.env.example) to `.env.local` **only if that file is absent**, and fill in `TWITTERAPI_IO_KEY` locally. Restart the development server or reload the page. The Vite client env loader uses an empty separate directory. The server alone reads this file. By default the local database is `data/tactics.sqlite` and contains a castle registry, timestamped snapshots and an attempt ledger. Both local files are ignored by Git.

In development **Refresh metrics** requests a single page for the selected approved castle. For a manual daily update of both castles run `npm run metrics:daily` once. Both actions can spend provider credits. The hard cap is two attempts per real UTC day, one per handle, with a 22-hour per-handle cooldown. Failed and interrupted requests use budget. The selected database reserves each attempt before network access. The local app does not poll, retry, paginate or run a background job. Aim for the same time each day. Navigation, mock time changes and combat never fetch metrics.

The collector uses [TwitterAPI.io’s Get User Last Tweets](https://docs.twitterapi.io/api-reference/endpoint/get_user_last_tweets) with `userName` and `includeReplies=false`. It rejects replies and reposts, deduplicates numeric string IDs and saves at most 20 authored posts. An authored quote post counts as an original. Only IDs, publication times, views, replies, quotes and reposts are kept. Empty or invalid responses leave the previous snapshot intact. Live means a successful manual refresh in this tab. Cached means a previously stored snapshot, flagged as stale after 26 real hours. Mock means deterministic local samples with no paid history. The server embeds only aggregate data in the initial HTML. A plain static build falls back to mock data.

[Snapshot scoring](src/defense/metrics.ts) compares the newest page with the nearest prior page 22–26 hours earlier. It sums signed counter differences for matching IDs. A post created strictly after the baseline can start from zero. Missing fields are skipped separately per counter. Unmatched older posts and IDs no longer returned are counted in coverage and excluded from the sum. Coverage uses the union of the two observed pages and cannot detect posts missing from both.

Until a qualifying baseline exists, the UI shows **Totals on posts published in the last 24h · baseline pending**. This sums available counts only for posts published during the 24 hours ending at the snapshot. Open **Data coverage** for sample counts. Mock snapshots never become live baselines.

## Castle Raid

The three Frontier arenas use live Three.js geometry, skinned fighters, dynamic lighting and animated attack marks. The fight switches to Canvas if WebGL 2 is unavailable or the GPU context is lost. See [raid graphics](RAID-ART.md) for the scene structure, asset tools and browser tests.

1. Click a castle on the map. On a fresh board, @CrypoTerri at J6 and @kaelverse at D2 share both your border and your 10K–50K follower bracket. Your capital opens **My defense**. To view your profile, use the top bar avatar on desktop or the game menu on mobile.
2. Review both sets of three connected border tiles. The fill shows the current owner. A dashed gold outline marks each tile at stake. A win captures the three tiles marked with flags. A loss costs the three marked with shields. Hover over a tile or tap a marked one to check ownership in the header. Every capital and one founding tile per creator are protected. If either side lacks a legal set, the preview explains why entry is blocked.
3. Choose **Start raid** to lock the defender, tier and both sets. The defender can be offline. A dodge recharges in 1.6 seconds. Pause to restart immediately or leave the raid.
4. Clear two waves on the field by the Gatehouse and two at Banner Pass. Avoid marked attacks and walk through each marked northern exit to regain up to 28 HP. On Crown Rise, defeat the Stag King. Eliminate his reinforcements to break his ward at each third of the health bar.
5. A win against @CrypoTerri on the initial board takes H5, H6 and H7. A loss gives up G5, G6 and G7. **Return to map** briefly shows the border change before restoring the original map. **Play again** starts a new attempt immediately after either result. Practice raids have no cooldown.

### Controls

| Action | Phone or tablet | Keyboard and mouse |
| --- | --- | --- |
| Move | Drag the left stick | WASD |
| Cast | Auto-fire tracks the nearest vulnerable target. Drag **Aim** to choose a direction | Aim and hold the left mouse button |
| Dodge | Tap **Dodge** while moving or facing your escape direction. The ring shows recharge time | Space |
| Pause | Tap the pause icon | Esc |

On phones, combat waits for input after entry, rotation and resume. The game requests fullscreen where available and respects the orientation you choose. Move with your left thumb and tap **Dodge** with your right. Release **Aim** to return to automatic targeting. The raider targets guards and archers while the boss has a ward. Both control schemes use the same simulation.

The [camera](src/raid/camera.ts) follows your raider near the edges of the screen. Arrows point to enemies and exits outside the view. Tap **−** for a wider view or **+** to move closer. Pause to check the defense active in this stage. On the map, tap or swipe the sheet handle to make more space. The game menu contains duels, creators, battle history, help and practice settings.

### How the garrison is chosen

For each fictional creator and peer, take the ten most recent original posts by timestamp. For each post, add likes, replies, reposts and quotes. Take the median of these ten totals, averaging the two middle values. Divide the defender's median by the median of peer medians in the same follower bracket. The seeded peer groups have three to five members. Replies and reposts as post types, along with older originals, are excluded.

| Relative engagement | Tier | Defenses |
| --- | --- | --- |
| Below 0.80× | Light | Slower guards, one archer in the final hall wave, Crown cleave and Cinder marks |
| 0.80× through 1.20× inclusive | Standard | Extra guards and archers, Flame volley and an archer with each boss reinforcement |
| Above 1.20× | Heavy | An extra archer per wave, additional boss guards and a radial Solar storm |

For example, the fictional base garrison for @CrypoTerri scores 318 against a peer median of 300. At 1.06×, the garrison is Standard. Open the garrison row to see the calculation. **Game menu → Practice settings** lets you override **Auto** with any tier. This leaves the fictional profiles unchanged. The chosen tier is frozen at entry.

## 24-hour duel demo

Choose **Game menu → 24-hour duel**. Click a castle to return to raid selection once a duel has finished.

1. Start with 18 hexes. Pick a neighbor on the map or open **Creators**. The initial opponents who share a border and the 10K–50K bracket are @CrypoTerri and @kaelverse.
2. Switch between **You win** and **You lose**. Each row previews three connected border cells. For @CrypoTerri, victory claims H5, H6 and H7. Defeat costs G5, G6 and G7.
3. Choose **Win**, **Loss** or **Tie** in Demo Controls, then **Start duel**. The simulation runs in real time. **Advance 1h** adds an hour. **Resolve now** advances directly to the deadline.
4. **New duel** continues with updated borders and XP. **Reset demo** clears the local match history, clock offset and XP progress and restores the starting map.

### Duel scoring

Each mock post has a canonical ID, an author and an absolute publication time in milliseconds. The scoring window includes posts published from the start up to, but excluding, the 24-hour deadline. Each like, reply, repost and quote received between publication and the deadline, inclusive, adds one point. The same published posts and accrued engagement drive the feed and the final tally. Scenario selection changes the closing post's fixture. Scores determine the winner.

| Scenario | Player | Opponent | Player territory | XP earned |
| --- | ---: | ---: | ---: | ---: |
| Win | 1,784 | 1,548 | 21 | 120 |
| Loss | 1,784 | 2,002 | 15 | 40 |
| Tie | 1,784 | 1,784 | 18 | 70 |

## Saves

The localStorage key `timeline-tactics.game.v1` keeps the map, duel, XP, history, demo clock and defense schedules. Loading an older save drops unfinished raids and dismisses old result screens. Old raid receipts stay in the battle log and their shields no longer apply. Previously settled land stays intact. An expired duel settles once on the next tick or page load.

A practice raid uses a separate in-memory board. The current attempt, stage checkpoints, temporary territory changes and result never go to storage. Refresh returns to the saved map. **Restart** and **Play again** start in the Gatehouse with full health. Both modes check ownership, adjacency and protected tiles before moving any borders. **Reset demo** resets the whole local game and is unnecessary for replay.

## Files

- [Provider](server/provider.mjs) applies the account allowlist and filters posts. [Local SQLite](server/collector.mjs) and [PostgreSQL](server/postgres.mjs) store snapshots and reserve attempts.
- [The Worker](world-server/worker.ts) separates game reads from scheduled refreshes. The [importer](server/import.mjs) copies existing SQLite history.
- [Map model](src/map.ts) defines hex adjacency, seed ownership and border selection.
- [Defense scoring](src/raid/defense.ts) defines seeded profiles and peer medians.
- [Raid state](src/raid/state.ts) handles migration, entry, stage checkpoints and practice settlement.
- [Combat simulation](src/raid/combat.ts) advances at 60 fixed steps per second. [Canvas rendering](src/raid/draw.ts), [input and session](src/raid/session.ts), [touch controls](src/raid/touch.ts) and [raid preview](src/raid/preview.ts) handle presentation and controls.
- [Duel rules](src/duel.ts) handle eligibility, challenges, the demo clock and settlement.
- [Scoring and fixtures](src/engagement.ts) define EngagementProvider, MockEngagementProvider and the scoring window.
- [Map renderer](src/board.ts), [duel panel](src/panel.ts) and [app entry](src/main.ts) handle the interface.
- [Map artwork](ART.md) and [raid artwork](RAID-ART.md) document the artwork and how to reproduce the battlefields and fallback animation sheets. Fonts and interface icons are bundled from Fontsource and Lucide.

## Verify

```sh
npm test
npm run test:browser
npm run test:defense
npm run test:raid
npm run test:practice
npm run test:frontier
npm run test:touch
npm run test:frames
```

Run the [frame check](tests/frames.mjs) on its own against the production preview. It measures Chromium animation frame intervals and long tasks while panning, zooming and holding fire in the Gatehouse. Compare results on the same device with a similar background load.

The [practice suite](tests/practice.mjs) checks migration, mobile layouts, immediate replay and blocked storage. Set `TEST_BROWSER=webkit` to run it in Playwright WebKit. The [touch suite](tests/raid-touch.mjs) uses multiple touch points in Chromium phone emulation. It starts a raid from the map, rotates the viewport, tests independent stick releases and cancellation, dodges during combat, pauses and resumes in the second stage, defeats the boss and checks the temporary capture and replay. It reads the rendered health meters and never writes to the game save. The default run uses landscape after rotation. Set `TOUCH_PORTRAIT=1` to finish the raid in portrait. Both runs clear the stages with auto-fire. Screenshots go to `test-results/touch` and `test-results/touch-portrait`.

The automated PostgreSQL tests use in-memory PGlite and synthetic provider responses. They need no cloud account or credentials. Run browser checks with the development server running on port 4173, or set `TEST_URL=http://127.0.0.1:4174/` for production. The tests use fixtures or the local cache and do not trigger the paid button. They use Playwright with an installed Chromium or Google Chrome. Set `TEST_BROWSER` to choose a channel or `TEST_URL` to point to another local port. Each test uses isolated browser storage. The duel suite covers all outcomes, expiry, touch controls and browser requests. The raid suite plays a Standard victory with mouse and keyboard events and verifies that Banner Pass never creates a saved checkpoint. It also checks a Heavy defeat, eligibility, tier overrides, double-clicks, refresh and immediate replay. Allow a few minutes.

View [Castle Defense with fixtures](screenshots/castle-defense.png), the [defended Gatehouse](screenshots/defended-gatehouse.png), [Crown Rise](screenshots/defended-keep.png), the [raid preview](screenshots/raid-preview.png), [map after capture](screenshots/map-after-capture.png), [desktop duel](screenshots/desktop.png) and [phone duel](screenshots/phone.png). Defense screenshots with real counters are kept under the ignored `screenshots/local` folder.
