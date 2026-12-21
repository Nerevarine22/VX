# Timeline Tactics · Economy playtest

> Historical campaign notes. The playable client now contains the read-only frontier and King’s Duel. See [README.md](README.md) for current routes, controls and tests.

## Running a test

Run these commands with Node 24 from the project root.

```sh
npm ci
npm run season:local
```

Open [the local map](http://127.0.0.1:4188/?season). This runs Vite on port 4188 and the local Worker on 8798. The local service binds to loopback. Two accounts are playable from **Demo controls**. Open a second tab and switch its profile to watch the same border from the other side. The 46 other defenders use deterministic NPC profiles. They can win territory on defense. The game does not schedule automated attacks for them.

New test maps have no end date or automatic progress reset. The daily economy uses UTC. Saves created with a timed campaign keep their original end date. **Advance 1h** and **Next day** move the clock for both players. Finish active battles first. Local state, test seat keys and time offset are stored under the ignored `data` directory. Use `npm run season:local -- --fresh` with the ordinary server stopped for a separate temporary in-memory test. It discards the session on shutdown. The existing classic world and `/?practice` remain available and keep their own rules.

**How to play → Reset stats** restores the selected test castle's starting resources, hero, inventory, defense, Glory and daily allowances. It preserves ownership, production order and the shared battle log. Income restarts from the retained land. Anyone playing as this shared profile sees the reset. Confirm the displayed handle before proceeding. Reset is unavailable during a battle involving that castle and in timed campaigns.

## First round

On the hosted shared world, **Raid map** in the header opens the separate economy map. A signed-in test castle opens a free raid preview. Select a neighbor by name to change opponents. To raid from a relocated castle, stay on the shared world and use **Review raid** in its neighbor panel. Both paths use Stag King combat. Each keeps its own positions, defenses and territory rules. **Start raid** is the only confirmation that puts land at stake.

In a fresh tab, open [Raid](https://vx-ruddy.vercel.app/?raids&raid=auto) and select @fabriziodegeno or @CrypoTerri. The public playtest shares both profiles with everyone. The tab remembers the selection on reload. Use **How to play → Shared test castles** to switch. Links with `&seat=0` or `&seat=1` open the selected test profile directly. Existing private links still work. **Start practice raid** runs the same Stag King fight with a starter hero without writing to the shared map.

* Your keep is E7. Click B7 or D4 to see the guard roster and both possible changes to production. Tap tiles to pin them into a connected stake. A castle is never eligible. The central gold mine D6 is a shared opportunity for the three neighbors.
* The keep connects a two-tile front with a rear plain. Initially only ×1 and ×2 are available. To try ×3, settle F6 as the first player and C8 as the second. Each plain costs 30 gold and 5 wood as a first purchase. A stake of three costs 60 gold on entry.
* The two other castles in your starting group stay neighbors as borders move. Any territory touching yours across a passable edge also qualifies. If ordinary plots touch, choose a connected stake on that border. Otherwise the game pairs each side's nearest unlocked plot to the opposing keep, breaking ties by tile ID. This fallback is free and limited to one tile each. If either side has no available plot, the fight awards Glory only. Castles are always protected.
* During this playtest you can challenge the same neighbor immediately after each result. **Raid again** opens a new free preview. Confirm the stakes before entering. At most one outgoing encounter can use a hero. Different opponents can attack the same castle on disjoint tiles. Losing, leaving or timing out transfers the attacker's stake. Successful attacks transfer the defender's stake and award 10 Glory. An internal void returns the fee and items.
* Select **My castle** to set land production priority, learn and equip up to 16 skill steps, prepare potions, trade or schedule three defense metrics. The first lineup uses views, likes and replies. Changes activate next day. The three mock profiles and the live-data validation boundary are in `src/season/metrics.ts`. The season does not read paid snapshots or call X. No existing collector settings are changed.
* A landless castle keeps its base income. **Return** offers the nearest eligible plain even across an enemy border. One return per day costs 25 gold and 5 wood. A coastal reserve backs this option. Ordinary settlement has a separate two-per-day quota. Exchange rates, costs, bonuses, durations, rewards and production bands are in `src/season/balance.json`.
* Try **PvE** before risking territory. The first two wins per UTC day award resources and Glory. Later rounds are practice. Equipped consumables still count.
* Select any other castle for a **Practice raid** on the hosted or local map. A gamepad marks nearby rivals without a legal territory raid. Practice uses full raid strength, a copy of the equipped items and the quoted defense when available, otherwise the castle's default mock garrison. You can retry immediately. These fights never submit a raid, transfer land, consume items or award Glory. If you lose your border, the preview lists neighboring plots you can settle to open it again. Daily limits on settling land, trading and training rewards are unchanged. The switch `limitOncePerRivalPerDay` in `world-server/season.ts` controls only territory raid attempts. When disabled, the Worker ignores earlier daily reservations and creates no new reservations in `s_pair`. It still locks the hero and the staked tiles for each active battle.
## Stag King

With **Timing hints** enabled, the charge timer counts down to the moment the king stops aiming. Move sideways when the arrows appear beside your hero. A missing arrow near the wall means there is too little room to cross that edge of the lane. The red lane shortens behind the king. After a wall crash or parry, the two mint arcs around a vulnerable enemy shrink as the counter window closes. Face the enemy and get close enough for **Heavy** to become **Counter**.

### King’s Duel

Open [King’s Duel](http://127.0.0.1:4175/?raids&drill=duel) with `npm run world:local`. Press **Start duel** or Enter. Defeat the Stag King within two minutes. The shield bearer can survive. This repeatable practice starts with 120 stamina and restores 15 per second. It uses no potions or campaign inventory. The settings menu pauses the duel and lets you toggle timing hints, contact zones, reduced effects and 0.65× practice speed. Press **R** or **Retry** to restart immediately.

* Walk and turn with WASD. Hover to preview a light strike, then click to commit to that direction. Hold left click for a three-hit chain. A single follow-up can be queued from light contact onward. A gold line confirms the queue. Guarding or dashing cancels it.
* A damaging cut opens the rising return and a second hit opens the overhead finisher. Each filled diamond represents a confirmed cut, even if several enemies were hit. Tap again after contact or hold Light. A miss, a shield that absorbs the whole swing, guarding, dashing, switching to Heavy or waiting more than 450 ms after recovery ends the chain.
* With uninterrupted Light input, the three cuts land 100, 520 and 980 ms after the first press. The next chain can start at 1,420 ms. The timing values live in `duelAttacks`.
* Teal marks by the enemy's feet indicate predicted light contact and gold indicates a shield. A moving target can still escape. Use right click or K to break the shield for two seconds. Hold Q to guard while retreating or tap Q on the blade flash to parry. Use Heavy in range during the 1.2-second opening for a free counter.
* **Shield bash in King’s Duel.** Face a winding-up enemy within 3 m. While the shield button is green and reads **Bash**, tap Q or the button. The off-hand strike delays the king’s sweep, one beat of his triple slash or the guard’s attack by 600 ms. It deals no damage and keeps the current sword cut and its queued follow-up. It costs 10 stamina and takes 3 seconds to recharge. Each swing can be delayed once. Charges and ground slams still require movement.
* **After a bash**, release within 200 ms to keep attacking. Holding longer switches to guard. The enemy still finishes the delayed swing. Tap again on the gold flash in the last 180 ms to parry, even while bash is recharging. Holding through contact blocks 80% of frontal damage for 10 stamina per hit. Turn on **Timing hints** for the color and label changes. A stationary target has no swing to delay.
* Leave the shield bearer in the lane. Wait for the double lines to lock 240 ms before launch, then step aside or press Space with a direction. The king can trample his guard and stagger against the wall. Dash out of ground slams. In phase II, parrying a slash stops the remaining combo.
* On touch screens, move with the left stick. Tap Light for assisted aim or drag it to direct the sword. The first drag within 70 ms of a centered press can correct the windup once. Tap Sprint to toggle it until you stop. Block, Heavy and Dash are within reach of the right thumb.

For a phone on the same local network, run `npm run duel:phone` and open the printed URL. To select a specific private IPv4 interface use `npm run duel:phone -- <address>`. This separate server binds port 4189 on one interface, serves only the compiled duel and its assets to the local subnet (at most a /24), and has no campaign endpoints. Restart after code changes. Stop it with Ctrl+C. The season server stays on loopback.

* Space or Dash covers 3.4 m. Move to steer or stand still to dash backward. The first 350 ms are invulnerable. A perfect evade in the first 180 ms refunds 10 stamina and grants 30% extra damage on the next physical hit within two seconds.

## Server invariants

The seasonal tables are prefixed `s_`. A campaign ID combines the region and rules version. The player record includes daily counters, fractional carries, inventory, learned skills and defense. Ownership lives only on `s_tile` for that campaign. The shared generator fixes tile type, water and bridge edges. The legacy JSON region is not a second source of seasonal ownership. Changing geometry requires a new campaign version.

The server accepts a signed-in test seat, expected epoch and version, unique request ID and the exact selected land. Player rows are locked in ascending order with FOR NO KEY UPDATE before locking sorted tile IDs. Request receipts, reservations, charges and events commit together. Verified settlement applies old income to the transfer time and computes both new production rates. A public revision orders map patches. Private balances and battle logs stay off spectator sockets. Only committed changes are sent. A missing revision or a reconnect causes a fresh authenticated read. The outbox retains undelivered packets.

A run freezes the deterministic seed, hero, potions, metrics, stakes and simulation version. Input is checked at 100 ticks per second. The browser sends cumulative controls about every two seconds and on leaving. The server checks the immutable prefix and replays the trace outside the settlement transaction. Resuming starts with the latest accepted input and advances through the gap with neutral controls. Inputs outside the 120-second window do not extend play. The extra 15 seconds allow settlement and recovery. A lost connection can cost the unacknowledged tail. Replay verification cannot prove that a human supplied the controls. This playtest has no competitive anti-bot guarantee.

## Verification

See the [current tests](README.md#develop). `npm run test:season-load` exercises local WebSocket observers and transfers.

By default the server tests run on PGlite. For true concurrency, set `SEASON_LOCAL_PG_PORT` to the port of a disposable loopback PostgreSQL cluster with a `test_operator` login able to create schemas, then run `node --test tests/season-store.test.mjs`. The test uses a unique temporary schema on that local instance.

## Deployment boundary

Raid test data and the original world have separate tables. The private hosted entry is `/?raids#invite=…`, using one of the two existing test invites. The older `/?season` path still works. On the classic map, invited players can open **Raid map** in the same tab. To generate the private offline launcher and phone QR codes for the Worker, run `node world-server/invites.mjs https://vx-world-test.taras-bratash.workers.dev --raids`. Omit the origin for the Vercel launcher. Keep `data/Play-Raids.html` private.

The frontend requires a configured world origin, supplied by the world and Vercel build scripts. The local picker and accelerated clock are unavailable on the hosted Worker. To provision an approved test environment, first verify its dedicated database branch, existing classic invites and restricted Worker role. `npm run season:init` uses the owner connection for that branch, creates the raid and economy tables and seeds the 48 castles once. Deploy matching Worker and client versions together. Provisioning and deployment are separate operations from building. Reverting Git restores code only. Keep database backups separately if progress matters.

Before expanding the test, measure replay CPU, sustained writes, reconnects, mobile performance, time to recover land, daily losses, choice of stake and ranking bias from NPC encounters. A fixed map of 5,040 cells cannot hold 10,000 starting four-cell estates.
