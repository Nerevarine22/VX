# Timeline Tactics

A local Vite and TypeScript territory game. Castle Defense can use saved X post counters for two demo profiles. Account ownership is unverified. The follower brackets, base garrison and 24-hour duel are all fictional. Combat runs locally and never contacts X.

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

### Local portraits and static hosting

The E6 and J6 portraits are public X profile images, initially cached via Unavatar for [@fabriziodegeno](https://x.com/fabriziodegeno) and [@CrypoTerri](https://x.com/CrypoTerri). The other castles keep their original painted portraits. At the next manual metrics refresh, the server checks the approved author’s profile image in the same response and can cache a changed image from the X media CDN in SQLite. The separate image download has no API credentials. Missing or failed pictures retain the local fallback. The browser only displays local assets or embedded data.

[Vercel supports Vite](https://vercel.com/docs/frameworks/frontend/vite). The included Vercel configuration builds the static game in `dist` with the bundled avatars, mock metrics and local browser saves. No key is needed for that build. Vite development middleware and the local SQLite database stay on the development machine. For a future live version, move the collector and quota checks to a protected server function and use a persistent database such as [managed Postgres](https://vercel.com/docs/postgres). The [function filesystem](https://vercel.com/docs/functions/runtimes) only provides temporary writable space.

## Castle Defense

Open **Castle Defense** in the top bar for E6, or open the defense row in the raid panel for the selected rival. The tabs switch between the approved profiles. The [server list](server/collector.mjs) maps @fabriziodegeno to E6 and @CrypoTerri to J6. J6 retains the original second creator’s internal ID, color, territory and demo bracket. The local player stays @fabriziodegeno.

1. Choose one of four cards, then a phase. Dragging also works. Choosing a card already in use swaps its old and new slots. The fourth card stays in reserve.
2. **Lock Defense** saves that order for the UTC day on the demo clock. **Edit tomorrow** and **Queue for tomorrow** let you prepare the following day’s lineup. **Advance 24h** changes only demo time. At rollover, a queued lineup becomes locked. With no queued change the last order carries over and can be edited.
3. Choose **Raid preview**. Each slot maps to one of the three legal defending border hexes in order. On the initial map, J6 uses H5, H6 and H7, and E6 uses G5, G6 and G7. A moved front gets fresh legal cells. When testing E6, the button explicitly switches the attacker to @CrypoTerri. Victory in that role captures three of E6’s tiles for J6 and defeat gives three of J6’s tiles to E6. This is a real territory change on the local board.
4. **Start raid** freezes the attacker, defender, stake IDs, three cards, levels, summary values, coverage and source snapshot IDs. An unlocked lineup is locked automatically. Refresh restores the same run at its last room checkpoint. The defending castle receives a 24-hour shield on either outcome. Old pending raids without cards keep the previous encounter.
5. **Reset demo** clears game state, including schedules and shields. The SQLite history and daily request budget survive a game reset.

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

The app works without a key. For an optional live snapshot, copy [.env.example](.env.example) to `.env.local` **only if that file is absent**, and fill in `TWITTERAPI_IO_KEY` locally. Restart the development server or reload the page. The Vite client env loader uses an empty separate directory. The server alone reads this file. The database is `data/tactics.sqlite` and contains a castle registry, timestamped snapshots and an attempt ledger. Both local files are ignored by Git.

In development **Refresh metrics** requests a single page for the selected approved castle. For a manual daily update of both castles run `npm run metrics:daily` once. Both actions can spend provider credits. The hard cap is two attempts per real UTC day, one per handle, with a 22-hour per-handle cooldown. Failed and interrupted requests use budget. SQLite reserves each attempt before network access. There is no polling, retry, pagination or background job. Aim for the same time each day. Navigation, mock time changes and combat never fetch metrics.

The collector uses [TwitterAPI.io’s Get User Last Tweets](https://docs.twitterapi.io/api-reference/endpoint/get_user_last_tweets) with `userName` and `includeReplies=false`. It rejects replies and reposts, deduplicates numeric string IDs and saves at most 20 authored posts. An authored quote post counts as an original. Only IDs, publication times, views, replies, quotes and reposts are kept. Empty or invalid responses leave the previous snapshot intact. Live means a successful manual refresh in this tab. Cached means a previously stored snapshot, flagged as stale after 26 real hours. Mock means deterministic local samples with no paid history. The server embeds only aggregate data in the initial HTML. A plain static build falls back to mock data.

[Snapshot scoring](src/defense/metrics.ts) compares the newest page with the nearest prior page 22–26 hours earlier. It sums signed counter differences for matching IDs. A post created strictly after the baseline can start from zero. Missing fields are skipped separately per counter. Unmatched older posts and IDs no longer returned are counted in coverage and excluded from the sum. Coverage uses the union of the two observed pages and cannot detect posts missing from both.

Until a qualifying baseline exists, the UI shows **Totals on posts published in the last 24h · baseline pending**. This sums available counts only for posts published during the 24 hours ending at the snapshot. Open **Data coverage** for sample counts. Mock snapshots never become live baselines.

## Castle Raid

1. Click a castle on the map. On a fresh board, @CrypoTerri at J6 and @kaelverse at D2 share both your border and your 10K–50K follower bracket. Your capital opens Castle Defense. The avatar in the top bar opens your profile.
2. Review both sets of three connected border tiles. Teal flags mark possible captures and rust shields mark land at risk. Every capital and one founding tile per creator are protected. If either side lacks a legal set, the preview explains why entry is blocked.
3. Choose **Start raid** to lock the defender, tier and both sets. The defender can be offline. Move with **WASD**, aim and hold **left mouse** to cast, and press **Space** to dodge in your movement direction or toward the cursor while standing still. A dodge recharges in 1.6 seconds. **Esc** pauses or resumes. Conceding counts as defeat and requires confirmation.
4. Clear two waves in the Gatehouse and two in Banner Hall. Avoid marked attacks and walk through each lit north gate to regain up to 28 HP. In Crown Keep, defeat the Stag King. Eliminate his reinforcements to break his ward at each third of the health bar.
5. A win against @CrypoTerri on the initial board takes H5, H6 and H7. A loss gives up G5, G6 and G7. **Return to map** shows the border change. Either outcome shields that castle from raids for 24 hours on the shared mock clock. Use **Advance 1h** or **Advance 24h** to skip ahead.

Combat requires a keyboard and mouse. Touch users can inspect the preview, pan and pinch the map and play the duel demo. Tap or swipe the sheet handle to make more room for the map.

### How the garrison is chosen

For each fictional creator and peer, take the ten most recent original posts by timestamp. For each post, add likes, replies, reposts and quotes. Take the median of these ten totals, averaging the two middle values. Divide the defender's median by the median of peer medians in the same follower bracket. The seeded peer groups have three to five members. Replies and reposts as post types, along with older originals, are excluded.

| Relative engagement | Tier | Defenses |
| --- | --- | --- |
| Below 0.80× | Light | Slower guards, one archer in the final hall wave, Crown cleave and Cinder marks |
| 0.80× through 1.20× inclusive | Standard | Extra guards and archers, Flame volley and an archer with each boss reinforcement |
| Above 1.20× | Heavy | An extra archer per wave, additional boss guards and a radial Solar storm |

For example, the fictional base garrison for @CrypoTerri scores 318 against a peer median of 300. At 1.06×, the garrison is Standard. Open the garrison row to see the calculation. **Demo Controls** lets you override **Auto** with any tier. This leaves the fictional profiles unchanged. The chosen tier is frozen at entry.

## 24-hour duel demo

Choose **24-hour duel demo** below the raid button. Click a castle to return to raid selection once a duel has finished.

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

The original localStorage key `timeline-tactics.game.v1` still holds the entire game. Legacy saves retain their territory, clock, XP, duel and history. New raid fields receive defaults. An active legacy duel reopens in duel mode. Any invalid stake in a pending legacy duel is recalculated from legal tiles. Both modes recheck ownership, adjacency and protection before transferring any cells.

Raid entry writes a unique run ID and locked stakes before combat. A reload opens the paused checkpoint at the entrance of the latest room with the saved HP, kills and elapsed time. The current room restarts. Only one challenge can be active. Each raid receipt, shield expiry, ownership change and removal of the pending run are stored together. Refreshing the results screen or returning twice never applies the transfer again. An expired duel settles on the next tick or page load. Its own receipt prevents repeat awards. **Reset demo** clears both histories, shields, the demo clock offset and XP progress and restores the starting map.

## Files

- [Map model](src/map.ts) defines hex adjacency, seed ownership and border selection.
- [Defense scoring](src/raid/defense.ts) defines seeded profiles and peer medians.
- [Raid state](src/raid/state.ts) handles migration, entry, room checkpoints, settlement and shields.
- [Combat simulation](src/raid/combat.ts) advances at 60 fixed steps per second. [Canvas rendering](src/raid/draw.ts), [input and session](src/raid/session.ts) and [raid preview](src/raid/preview.ts) handle presentation and controls.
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
```

Run browser checks with the development server running on port 4173, or set `TEST_URL=http://127.0.0.1:4174/` for production. The tests use fixtures or the local cache and do not trigger the paid button. They use Playwright with an installed Chromium or Google Chrome. Set `TEST_BROWSER` to choose a channel or `TEST_URL` to point to another local port. Each test uses isolated browser storage. The duel suite covers all outcomes, expiry, touch controls and browser requests. The raid suite plays a Standard victory with mouse and keyboard events and an actual reload in Banner Hall. It also checks a Heavy defeat, eligibility, tier overrides, double-clicks, persistence and shield expiration. Allow a few minutes.

View [Castle Defense with fixtures](screenshots/castle-defense.png), the [defended Gatehouse](screenshots/defended-gatehouse.png), the [defended keep](screenshots/defended-keep.png), the [raid preview](screenshots/raid-preview.png), [map after capture](screenshots/map-after-capture.png), [desktop duel](screenshots/desktop.png) and [phone duel](screenshots/phone.png). Defense screenshots with real counters are kept under the ignored `screenshots/local` folder.
