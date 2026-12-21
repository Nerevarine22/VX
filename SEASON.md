# Timeline Tactics · Economy playtest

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

### Castle raids

Select an enemy keep on the raid test map. **Start raid** reserves both stakes, freezes the hero, potions and garrison, and starts the 120-second server clock. **Practice raid** copies the same combat setup without spending items or risking land. PvE uses the same controls with reduced enemy health and damage. The classic map remains separate.

* Use the King's Duel combo, dodge and shield controls below. Keep attacking through a green shield bash. Heavy breaks shields, Light interrupts a raised sword, and a close spear thrust can be bashed before it locks. Dodge the charge and the slam.
* The first shield bearer screens the charge. While the king lives up to two guards advance at a time. Others can defend their positions. The full roster, including elites and spell damage, comes from the defender's cards. Defeat the king **and all guards** to win. If the king falls first, the top bar tracks the remaining garrison.
* Start with 120 stamina and 15/s recovery, plus all equipped skill increases. Light is free, Heavy costs 20, Dodge 16, Bash 10 and sprint 8/s. Press E to cast an equipped spell. Drink a potion with 1–4 or tap its icon. The potion cooldown is independent of the sword queue.
* Raid controls work immediately. Only the standalone duel waits at a start prompt. Opening settings or switching tabs does not pause the server clock. Checkpoints record touch steering and ordinary button inputs. The server replays them to determine the result and settle the reserved land.

### King’s Duel

Run `npm run season:local` and open [King’s Duel](http://127.0.0.1:4188/?season&drill=duel). Press **Start duel** or Enter. Defeat the Stag King within two minutes. The shield bearer can survive. This repeatable practice uses Quick stamina, no potions and no campaign inventory. The settings menu pauses the duel and lets you toggle timing hints, contact zones, reduced effects and 0.65× practice speed. Press **R** or **Retry** to restart immediately.

* Walk and turn with WASD. Hover to preview a light strike, then click to commit to that direction. Hold left click for a three-hit chain. A single follow-up can be queued from light contact onward. A gold line confirms the queue. Block or dodge cancels it.
* Practice the same chain against the [stationary king](http://127.0.0.1:4188/?season&drill=targets). On the phone server append `#targets` to the printed URL. A damaging cut opens the rising return and a second hit opens the overhead finisher. Each filled diamond represents a confirmed cut, even if several enemies were hit. Tap again after contact or hold Light. A miss, a shield that absorbs the whole swing, guarding, rolling, switching to Heavy or waiting more than 450 ms after recovery ends the chain.
* With uninterrupted Light input, the three cuts land 100, 520 and 980 ms after the first press. The next chain can start at 1,420 ms. The timing values in `duelAttacks` apply to King’s Duel and Quick Targets.
* Teal marks by the enemy's feet indicate predicted light contact and gold indicates a shield. A moving target can still escape. Use right click or K to break the shield for two seconds. Hold Q to guard while retreating or tap Q on the blade flash to parry. Use Heavy in range during the 1.2-second opening for a free counter.
* **Shield bash in King’s Duel.** Face a winding-up enemy within 3 m. While the shield button is green and reads **Bash**, tap Q or the button. The off-hand strike delays the king’s sweep, one beat of his triple slash or the guard’s attack by 600 ms. It deals no damage and keeps the current sword cut and its queued follow-up. It costs 10 stamina and takes 3 seconds to recharge. Each swing can be delayed once. Charges and ground slams still require movement.
* **After a bash**, release within 200 ms to keep attacking. Holding longer switches to guard. The enemy still finishes the delayed swing. Tap again on the gold flash in the last 180 ms to parry, even while bash is recharging. Holding through contact blocks 80% of frontal damage for 10 stamina per hit. Turn on **Timing hints** for the color and label changes. A stationary target has no swing to delay.
* Leave the shield bearer in the lane. Wait for the double lines to lock 240 ms before launch, then step aside or press Space with a direction. The king can trample his guard and stagger against the wall. Dodge ground slams. In phase II, parrying a slash stops the remaining combo.
* On touch screens, move with the left stick. Tap Light for assisted aim or drag it to direct the sword. The first drag within 70 ms of a centered press can correct the windup once. Tap Sprint to toggle it until you stop. Block, Heavy and Dodge are within reach of the right thumb.

For a phone on the same local network, run `npm run duel:phone` and open the printed URL. To select a specific private IPv4 interface use `npm run duel:phone -- <address>`. This separate server binds port 4189 on one interface, serves only the compiled duel and its assets to the local subnet (at most a /24), and has no campaign endpoints. Restart after code changes. Stop it with Ctrl+C. The season server stays on loopback.

### Other drills

For a local comparison, open [Quick combat](http://127.0.0.1:4188/?season&drill=quick) or [Standard combat](http://127.0.0.1:4188/?season&drill=full). Both drills use the same seed, boss and guards. **Battle settings → Restart with** switches between the two. Both use temporary copies of inventory.

Quick combat lets you hold left click, J or the Light stick for a free, faster three-swing combo. A centered stick assists with facing. Hold left click to aim successive strikes with the cursor or drag the stick for manual control. Block or dodge cancels a sword swing immediately. Use Heavy to break a shield or spend a parry opening on a free counter. Stamina starts at 120 and refills at 15 per second. The experimental tuning lives in `quick` in `src/season/stag.ts`. Campaign raids, castle practice and PvE retain standard tuning.

Open the seasonal map. On a phone tap your portrait in the lower left to expand the panel. The **Stag King** buttons start repeatable local drills.

| Mode | What to try |
| --- | --- |
| [Targets](http://127.0.0.1:4188/?season&drill=targets) | Practice indefinitely with a stationary king and four guards. They never attack or move. Defeated targets return after 1.5 seconds once you clear their spot. Switch from Quick to [Standard](http://127.0.0.1:4188/?season&drill=standardTargets) in battle settings. |
| [Parry](http://127.0.0.1:4188/?season&drill=parry) | Face the sword, tap Block on the flash and answer with Heavy. The timing report is relative to contact. |
| [Charge](http://127.0.0.1:4188/?season&drill=charge) | Line up the guard. Roll right when the lane locks, then aim toward the wall and use Heavy. |
| [Full fight](http://127.0.0.1:4188/?season&drill=full) | Defeat the king and all four guards in two minutes. You start with 100 HP, 100 stamina and a health potion. |

These drills use seed 42. Press R or choose **Retry** in battle settings to restore the same setup and items. Training speed can be switched between ×1 and ×0.65. Turn on contact zones to see reach and direction. Damage numbers, timing hints, sound and reduced effects are independent settings.

Targets starts with contact zones enabled. The fan shows the next light cut from your current position, then the committed swing during windup. A teal ring means the blade overlaps the target's body. Position at impact determines the hit. A frontal shield still stops light cuts. Raids, PvE, King’s Duel and Quick Targets use a 6.2 m/s walk and 8 m/s sprint before upgrades.

The standard drills retain their original timing and stamina costs.

* WASD moves and turns the hero. Moving the mouse only moves the reticle. Left or right click turns toward the cursor for a light or heavy strike. Keep walking to face your movement direction again after contact. J and K attack in the direction you face. Chain three light hits to knock guards back. Heavy breaks a raised shield for two seconds. E requires a spell and a living target in range. Use 1–4 for items. Shift while moving sprints for 10 stamina per second.
* On phones move with the left stick. Tap the floor to face a direction. Tap the right stick for Light or drag from its center to aim. Use **Heavy**, **Block**, **Dodge** and the remaining buttons directly. You can steer and dodge simultaneously.
* Tap Q or Block within 180 ms of an incoming frontal melee hit. A parry interrupts the enemy and restores up to 15 stamina. Release and press again after 450 ms to rearm. Holding guard blocks 80% of frontal damage for 15 stamina per contact. You can block an arrow. A charge, slam or signal burst bypasses guard.
* Parrying or baiting the king into the wall opens a 1.2-second counter window. Face the opening from within 3 m and use Heavy for 25 stamina. Each opening can only be spent once. The counter commits on press and connects 180 ms later.
* Space or Dodge rolls 3.4 m in raids, PvE, King’s Duel and Quick Targets, or 2.6 m in other modes. Move to steer the roll or stand still to roll backward. The first 350 ms are invulnerable. If the attack would hit the original spot in the first 180 ms, you earn 10 stamina back and +30% damage on your next successful physical swing within two seconds.
* Move behind the shield or break it. A light hit can interrupt a swordsman. Step across a spear lane, close on archers and interrupt a roar with Heavy before it buffs surviving guards. At half HP the king can chain three swings. Parrying one stops the rest.

The base drill fixture is in `src/season/stag.json`. `src/season/stag.ts` centralizes raid setup, attack timings, geometry and role settings. `battle.ts` applies the hero build, campaign enemy counts, elite stats, items and PvE scaling. `stagEnemies.ts` schedules one threat at a time and tests moving collisions. Seasonal attack speed above the 2.5-second minimum cadence translates to faster pursuit to keep attack warnings readable. The battle version `stag-1.2` retains the existing campaign. Unfinished legacy, `crown-2`, `stag-1.0` and `stag-1.1` fights are voided and refunded on the next session read or settlement.

## Server invariants

The seasonal tables are prefixed `s_`. A campaign ID combines the region and rules version. The player record includes daily counters, fractional carries, inventory, learned skills and defense. Ownership lives only on `s_tile` for that campaign. The shared generator fixes tile type, water and bridge edges. The legacy JSON region is not a second source of seasonal ownership. Changing geometry requires a new campaign version.

The server accepts a signed-in test seat, expected epoch and version, unique request ID and the exact selected land. Player rows are locked in ascending order with FOR NO KEY UPDATE before locking sorted tile IDs. Request receipts, reservations, charges and events commit together. Verified settlement applies old income to the transfer time and computes both new production rates. A public revision orders map patches. Private balances and battle logs stay off spectator sockets. Only committed changes are sent. A missing revision or a reconnect causes a fresh authenticated read. The outbox retains undelivered packets.

A run freezes the deterministic seed, hero, potions, metrics, stakes and simulation version. Input is checked at 100 ticks per second. The browser sends cumulative controls about every two seconds and on leaving. The server checks the immutable prefix and replays the trace outside the settlement transaction. Resuming starts with the latest accepted input and advances through the gap with neutral controls. Inputs outside the 120-second window do not extend play. The extra 15 seconds allow settlement and recovery. A lost connection can cost the unacknowledged tail. Replay verification cannot prove that a human supplied the controls. This playtest has no competitive anti-bot guarantee.

## Verification

```sh
npm test
npm run test:season
npm run test:season-load
node tests/season-battle-browser.mjs
node tests/season-practice-browser.mjs  # with the local season running
node tests/season-quick-browser.mjs --win  # with the local season running
node tests/season-duel-input.mjs
node tests/season-duel-browser.mjs --win  # with the local season running
node tests/season-duel-phone.mjs <printed-URL>  # with duel:phone running
node tests/season-touch-zoom.mjs <printed-URL>  # mobile WebKit and Chromium gesture checks
node tests/season-touch.mjs
node tests/season-economy-browser.mjs
node tests/season-land-browser.mjs
npm run build
npm run world:build
npm run world:check
```

Browser tests use Playwright with Chromium or installed Chrome. The integrated test launches fresh, private local services. Set `SEASON_VIDEO=1` to record a round under `test-results/season-flow`. The local load exercise uses 100 WebSocket observers and ten transfers. It measures request-to-observation delay on one host. It does not establish capacity for 10,000 castles.

By default the server tests run on PGlite. For true concurrency, set `SEASON_LOCAL_PG_PORT` to the port of a disposable loopback PostgreSQL cluster with a `test_operator` login able to create schemas, then run `node --test tests/season-store.test.mjs`. The test uses a unique temporary schema on that local instance.

## Deployment boundary

Raid test data and the original world have separate tables. The private hosted entry is `/?raids#invite=…`, using one of the two existing test invites. The older `/?season` path still works. On the classic map, invited players can open **Raid map** in the same tab. To generate the private offline launcher and phone QR codes for the Worker, run `node world-server/invites.mjs https://vx-world-test.taras-bratash.workers.dev --raids`. Omit the origin for the Vercel launcher. Keep `data/Play-Raids.html` private.

The frontend requires a configured world origin, supplied by the world and Vercel build scripts. The local picker and accelerated clock are unavailable on the hosted Worker. To provision an approved test environment, first verify its dedicated database branch, existing classic invites and restricted Worker role. `npm run season:init` uses the owner connection for that branch, creates the raid and economy tables and seeds the 48 castles once. Deploy matching Worker and client versions together. Provisioning and deployment are separate operations from building. Reverting Git restores code only. Keep database backups separately if progress matters.

Before expanding the test, measure replay CPU, sustained writes, reconnects, mobile performance, time to recover land, daily losses, choice of stake and ranking bias from NPC encounters. A fixed map of 5,040 cells cannot hold 10,000 starting four-cell estates.
