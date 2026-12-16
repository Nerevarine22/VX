# Timeline Tactics

A Vite and TypeScript territory game that runs locally or on Vercel. Castle Defense can use saved X post counters for two demo profiles. Account ownership is unverified. The follower brackets, base garrison and 24-hour duel are all fictional. Combat runs locally and never contacts X.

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

## Deploy to Vercel with Neon

[Import Nerevarine22/VX in Vercel](https://vercel.com/new/import?s=https%3A%2F%2Fgithub.com%2FNerevarine22%2FVX). Use the root directory and `main`. Keep the repository build settings. The first deploy works with mock metrics and bundled portraits. No provider call occurs during a deploy.

1. In Vercel **Storage**, create or select a [Neon Postgres database](https://neon.com/docs/guides/vercel-managed-integration). Choose **Connect to Project** for VX, select **Production**, and leave the variable prefix blank. Check for the pooled `DATABASE_URL` in the project's environment settings. Use a database role that can create tables.
2. To reuse the existing local SQLite snapshots and spent request budget, add this same `DATABASE_URL` to your ignored `.env.local` on the machine holding `data/tactics.sqlite`. Preserve the existing key. Run `npm run db:import` once from the repo before enabling the daily job. This is optional for a new game. The command creates missing tables, inserts only approved accounts’ snapshots, attempts and cached portraits, and skips duplicates. No TwitterAPI.io calls. Restart local Vite after changing database settings.
3. In Vercel **Settings → Environment Variables**, add `TWITTERAPI_IO_KEY` and a separate random `CRON_SECRET` for **Production**. Use sensitive values and keep them out of Git and client variables. Setting these with `DATABASE_URL` enables **up to two paid provider requests per day**. Leave the secrets unset for a read-only deployment. Generate a fresh secret on Windows with the command below and paste it into the Vercel field.
4. **Redeploy** the production branch after adding or changing variables. Open **Castle Defense** and check both accounts. Imported or refreshed data is labeled **Cached** with its observation time. With no saved data the page uses **Mock**. The first refresh or import creates the tables automatically.

```powershell
node -p "require('node:crypto').randomBytes(32).toString('hex')" | Set-Clipboard
```

The [Vercel cron job](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs) requests `/api/refresh` daily at **17:00 UTC**. [Hobby timing](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing) can vary within the hour. The job requires a matching bearer token of at least 16 characters. It accepts no account or URL input. A public visit, an unauthenticated request, or a database failure cannot trigger a paid call. To fill an empty database before the scheduled run, use `npm run metrics:daily` locally **only after configuring the same DATABASE_URL**. This spends the same daily allowance. For the best chance of a valid baseline tomorrow, refresh near 17:00 UTC.

**Storage and limits.** PostgreSQL stores page snapshots, cached portraits and the UTC attempt ledger. With the same database configured locally and in production, the development button, CLI and cron share one budget. The reservation commits before network access. A transaction lock and a unique handle/day key protect overlapping runs. Failed or interrupted attempts consume budget. Without `DATABASE_URL` the local tools use an independent SQLite ledger, so avoid refreshing separately with the same provider key. PostgreSQL connection errors never switch paid operations to SQLite. Duel progress and defense settings stay in localStorage per browser and origin. Practice raids run in memory. A local save will not appear on a new hostname.

**Build.** `npm run build:vercel` builds the existing Vite client and packages the [Vercel Build Output API](https://vercel.com/docs/build-output-api) files in `.vercel/output`. Do not override the output directory with `dist`. The static CDN serves the artwork, scripts and styles. A read-only Node function at `/` embeds the newest summaries and portraits in the page. Vercel may cache the page for 120 seconds. There are no browser API calls to load metrics. On missing or unavailable storage it serves the playable mock game. `npm run build` alone still produces the standalone static demo in `dist`.

## Castle Defense

Open **Castle Defense** in the top bar or phone menu for E6. Tap the row of defense cards in the raid panel for the selected rival. The tabs switch between the approved profiles. The [server list](server/provider.mjs) maps @fabriziodegeno to E6 and @CrypoTerri to J6. J6 retains the original second creator’s internal ID, color, territory and demo bracket. The local player stays @fabriziodegeno.

1. Choose one of four cards, then a phase. Dragging also works. Choosing a card already in use swaps its old and new slots. The fourth card stays in reserve.
2. **Lock Defense** saves that order for the UTC day on the demo clock. **Edit tomorrow** and **Queue for tomorrow** let you prepare the following day’s lineup. **Advance 24h** changes only demo time. At rollover, a queued lineup becomes locked. With no queued change the last order carries over and can be edited.
3. Choose **Raid preview**. Each slot maps to one of the three legal defending border hexes in order. On the initial map, J6 uses H5, H6 and H7, and E6 uses G5, G6 and G7. A moved front gets fresh legal cells. When testing E6, the button explicitly switches the attacker to @CrypoTerri. Victory in that role captures three of E6’s tiles for J6 and defeat gives three of J6’s tiles to E6. This is a real territory change on the local board.
4. **Start raid** freezes the attacker, defender, stake IDs, three cards, levels, summary values, coverage and source snapshot IDs. This snapshot lasts for one practice run. Only an explicit **Lock Defense** saves a lineup.
5. **Reset demo** clears game state, including schedules and historical results. The database history and daily request budget survive a game reset.

### Card rules

The two numbers in each cell are the inclusive minimums for tiers 2 and 3. Smaller values use tier 1. Tier 3 caps all effects. An em dash means the metric is unavailable and the base tier applies. Real zeroes are shown as 0. Edit the [threshold table and effects](src/defense/lineup.ts) to retune the demo.

| Follower bracket | Reach, views | Conversation, replies | Signal, quotes | Momentum, reposts |
| --- | ---: | ---: | ---: | ---: |
| 0–10K | 400 / 4,000 | 4 / 20 | 1 / 5 | 2 / 8 |
| 10K–50K | 1,000 / 10,000 | 10 / 45 | 2 / 12 | 3 / 15 |
| 50K–100K | 5,000 / 30,000 | 20 / 90 | 5 / 25 | 8 / 36 |
| 100K+ | 10,000 / 60,000 | 45 / 180 | 10 / 50 | 15 / 70 |

- **Reach** adds one to three archers at entry to its assigned phase, including Crown Keep.
- **Conversation** adds one wave of one to three guards after the ordinary waves. In Crown Keep it summons them once at 22 boss HP.
- **Signal** puts one to three blast zones on the floor, starting 4.8 seconds into combat and repeating every eight seconds. Each warning lasts 1.6 seconds before a 12-damage hit.
- **Momentum** adds one to three guards who move at 165 units per second. Ordinary guards move at 87 or 105. Cards leave all health pools unchanged.

### Local metrics and cost controls

The app works without a key. For an optional live snapshot, copy [.env.example](.env.example) to `.env.local` **only if that file is absent**, and fill in `TWITTERAPI_IO_KEY` locally. Restart the development server or reload the page. The Vite client env loader uses an empty separate directory. The server alone reads this file. By default the local database is `data/tactics.sqlite` and contains a castle registry, timestamped snapshots and an attempt ledger. Both local files are ignored by Git.

In development **Refresh metrics** requests a single page for the selected approved castle. For a manual daily update of both castles run `npm run metrics:daily` once. Both actions can spend provider credits. The hard cap is two attempts per real UTC day, one per handle, with a 22-hour per-handle cooldown. Failed and interrupted requests use budget. The selected database reserves each attempt before network access. The local app does not poll, retry, paginate or run a background job. Aim for the same time each day. Navigation, mock time changes and combat never fetch metrics.

The collector uses [TwitterAPI.io’s Get User Last Tweets](https://docs.twitterapi.io/api-reference/endpoint/get_user_last_tweets) with `userName` and `includeReplies=false`. It rejects replies and reposts, deduplicates numeric string IDs and saves at most 20 authored posts. An authored quote post counts as an original. Only IDs, publication times, views, replies, quotes and reposts are kept. Empty or invalid responses leave the previous snapshot intact. Live means a successful manual refresh in this tab. Cached means a previously stored snapshot, flagged as stale after 26 real hours. Mock means deterministic local samples with no paid history. The server embeds only aggregate data in the initial HTML. A plain static build falls back to mock data.

[Snapshot scoring](src/defense/metrics.ts) compares the newest page with the nearest prior page 22–26 hours earlier. It sums signed counter differences for matching IDs. A post created strictly after the baseline can start from zero. Missing fields are skipped separately per counter. Unmatched older posts and IDs no longer returned are counted in coverage and excluded from the sum. Coverage uses the union of the two observed pages and cannot detect posts missing from both.

Until a qualifying baseline exists, the UI shows **Totals on posts published in the last 24h · baseline pending**. This sums available counts only for posts published during the 24 hours ending at the snapshot. Open **Data coverage** for sample counts. Mock snapshots never become live baselines.

## Castle Raid

1. Click a castle on the map. On a fresh board, @CrypoTerri at J6 and @kaelverse at D2 share both your border and your 10K–50K follower bracket. Your capital opens Castle Defense. The avatar in the top bar opens your profile.
2. Review both sets of three connected border tiles. Teal flags mark possible captures and rust shields mark land at risk. Every capital and one founding tile per creator are protected. If either side lacks a legal set, the preview explains why entry is blocked.
3. Choose **Start raid** to lock the defender, tier and both sets. The defender can be offline. A dodge recharges in 1.6 seconds. Pause to restart immediately or leave the raid.
4. Clear two waves in the Gatehouse and two in Banner Hall. Avoid marked attacks and walk through each lit north gate to regain up to 28 HP. In Crown Keep, defeat the Stag King. Eliminate his reinforcements to break his ward at each third of the health bar.
5. A win against @CrypoTerri on the initial board takes H5, H6 and H7. A loss gives up G5, G6 and G7. **Return to map** briefly shows the border change before restoring the original map. **Play again** starts a new attempt immediately after either result. Practice raids have no cooldown.

### Controls

| Action | Phone or tablet | Keyboard and mouse |
| --- | --- | --- |
| Move | Drag the left stick | WASD |
| Cast | Hold the right stick in the center to track the nearest vulnerable target. Drag to aim in a direction | Aim and hold the left mouse button |
| Dodge | Tap **Dodge** while moving or facing your escape direction. The ring shows recharge time | Space |
| Pause | Tap the pause icon | Esc |

On a phone, tap a castle and choose **Start raid**. The game requests fullscreen and landscape orientation where available. If the browser declines, turn the phone manually or play in portrait with the sticks below the arena. Combat waits for your first input after entry, rotation and resume. Turn the phone sideways for a wider map with the raid preview next to it. In portrait, tap or swipe the sheet handle for more space. The menu beside your avatar contains the duel, Castle Defense, creators, history, help and raid demo controls.

Moving and casting can be held together. To dodge with two thumbs, keep steering, lift your casting thumb, tap **Dodge** and return to **Cast**. While the boss is warded, centered aiming picks a guard or archer. Both control schemes share the same enemies, damage, cooldowns, room checkpoints and settlement rules.

### How the garrison is chosen

For each fictional creator and peer, take the ten most recent original posts by timestamp. For each post, add likes, replies, reposts and quotes. Take the median of these ten totals, averaging the two middle values. Divide the defender's median by the median of peer medians in the same follower bracket. The seeded peer groups have three to five members. Replies and reposts as post types, along with older originals, are excluded.

| Relative engagement | Tier | Defenses |
| --- | --- | --- |
| Below 0.80× | Light | Slower guards, one archer in the final hall wave, Crown cleave and Cinder marks |
| 0.80× through 1.20× inclusive | Standard | Extra guards and archers, Flame volley and an archer with each boss reinforcement |
| Above 1.20× | Heavy | An extra archer per wave, additional boss guards and a radial Solar storm |

For example, the fictional base garrison for @CrypoTerri scores 318 against a peer median of 300. At 1.06×, the garrison is Standard. Open the garrison row to see the calculation. **Demo Controls** lets you override **Auto** with any tier. This leaves the fictional profiles unchanged. The chosen tier is frozen at entry.

## 24-hour duel demo

Choose **24-hour duel demo** below the raid button on desktop or **24-hour duel** from the phone menu. Click a castle to return to raid selection once a duel has finished.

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

A practice raid uses a separate in-memory board. The current attempt, room checkpoints, temporary territory changes and result never go to storage. Refresh returns to the saved map. **Restart** and **Play again** start in the Gatehouse with full health. Both modes check ownership, adjacency and protected tiles before moving any borders. **Reset demo** resets the whole local game and is unnecessary for replay.

## Files

- [Provider](server/provider.mjs) applies the account allowlist and filters posts. [Local SQLite](server/collector.mjs) and [PostgreSQL](server/postgres.mjs) store snapshots and reserve attempts.
- [Vercel handlers](server/hosted.mjs) separate game reads from scheduled refreshes. The [importer](server/import.mjs) copies existing SQLite history.
- [Map model](src/map.ts) defines hex adjacency, seed ownership and border selection.
- [Defense scoring](src/raid/defense.ts) defines seeded profiles and peer medians.
- [Raid state](src/raid/state.ts) handles migration, entry, room checkpoints and practice settlement.
- [Combat simulation](src/raid/combat.ts) advances at 60 fixed steps per second. [Canvas rendering](src/raid/draw.ts), [input and session](src/raid/session.ts), [touch controls](src/raid/touch.ts) and [raid preview](src/raid/preview.ts) handle presentation and controls.
- [Duel rules](src/duel.ts) handle eligibility, challenges, the demo clock and settlement.
- [Scoring and fixtures](src/engagement.ts) define EngagementProvider, MockEngagementProvider and the scoring window.
- [Map renderer](src/board.ts), [duel panel](src/panel.ts) and [app entry](src/main.ts) handle the interface.
- [Map artwork](ART.md) and [castle artwork](RAID-ART.md) include the generation prompts. Fonts and interface icons are bundled from Fontsource and Lucide.

## Verify

```sh
npm test
npm run test:browser
npm run test:defense
npm run test:raid
npm run test:practice
npm run test:touch
```

The [practice suite](tests/practice.mjs) checks migration, mobile layouts, immediate replay and blocked storage. Set `TEST_BROWSER=webkit` to run it in Playwright WebKit. The [touch suite](tests/raid-touch.mjs) uses multiple touch points in Chromium phone emulation. It starts a raid from the map, rotates the viewport, tests independent stick releases and cancellation, dodges during combat, pauses and resumes in the second room, defeats the boss and checks the temporary capture and replay. It reads the rendered health meters and never writes to the game save. Screenshots go to `test-results/touch`.

The automated PostgreSQL tests use in-memory PGlite and synthetic provider responses. They need no cloud account or credentials. Run browser checks with the development server running on port 4173, or set `TEST_URL=http://127.0.0.1:4174/` for production. The tests use fixtures or the local cache and do not trigger the paid button. They use Playwright with an installed Chromium or Google Chrome. Set `TEST_BROWSER` to choose a channel or `TEST_URL` to point to another local port. Each test uses isolated browser storage. The duel suite covers all outcomes, expiry, touch controls and browser requests. The raid suite plays a Standard victory with mouse and keyboard events and verifies that Banner Hall never creates a saved checkpoint. It also checks a Heavy defeat, eligibility, tier overrides, double-clicks, refresh and immediate replay. Allow a few minutes.

View [Castle Defense with fixtures](screenshots/castle-defense.png), the [defended Gatehouse](screenshots/defended-gatehouse.png), the [defended keep](screenshots/defended-keep.png), the [raid preview](screenshots/raid-preview.png), [map after capture](screenshots/map-after-capture.png), [desktop duel](screenshots/desktop.png) and [phone duel](screenshots/phone.png). Defense screenshots with real counters are kept under the ignored `screenshots/local` folder.
