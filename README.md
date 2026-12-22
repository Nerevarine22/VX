# Timeline Tactics

Explore the frontier in 3D and fight the Stag King. These are the two playable screens in VX.

## Run locally

Use Node 24.13 or later in the 24.x series.

```sh
npm ci
npm run world:local
```

Open the [map](http://127.0.0.1:4175/) or [King’s Duel](http://127.0.0.1:4175/?raids&drill=duel). The map reads the local world on port 8787. For a standalone Vite build, use `npm run dev` and open its printed address. Without a Worker the map uses the seeded castles.

## Play

The overview opens on Crownhold with a tilted view of the continent. Press **Lift the clouds** to uncover five stages of the continent. Select a crest to fly down to a castle, **3D** to go home, or **World** to return to the overview. Use **Change camera tilt** to switch between a high and a low angle. The wheel and pinch work across the entire zoom range. Discovery is a local preview which resets on reload.

The 322,560 land hexes form a continuous mainland around Crownhold. Only the original 5,040-hex region reads the shared roster and ownership feed. The 113 outer keeps are demo landmarks. Without WebGL 2 the original island is available in SVG.

Drag to pan, right-drag to rotate, and scroll or pinch to zoom. Select a castle to inspect it. The crossed swords and **King’s Duel** both open the same encounter. Leaving a duel restores your view of the map. The map is read-only and fights do not change holdings, inventory or campaign progress.

Defeat the king within two minutes. Surviving guards do not prevent victory. Choose a lineup before starting. Duel has one shield bearer. [Hard](http://127.0.0.1:4175/?raids&drill=duel&guards=3) adds a swordsman and a spearman. [Brutal](http://127.0.0.1:4175/?raids&drill=duel&guards=6) also brings an archer, a second shield bearer and a second swordsman. Retry keeps the lineup. Choose **Change opponents** in the pause menu or after a fight to start a new encounter. Lure the king through the guard and dash aside when the charge locks. A wall impact leaves an opening for a counter.

| Action | Desktop | Stamina |
| --- | --- | --- |
| Move and turn | WASD | Free |
| Light combo | Hold left click or J | Free |
| Heavy | Right click or K | 20, free during a valid counter |
| Dash 3.4 m | Space with direction, or stand still to dash back | 16 |
| Bash or parry | Tap Q on green or gold | 10 for bash, regain 15 on parry |
| Guard | Hold Q | 10 per blocked hit |
| Sprint | Hold Shift while moving | 8 per second |

The hero starts with 100 HP and 120 stamina. Base regeneration is 15 per second. On touchscreens use the left stick to move, drag Light to aim or hold for the combo, and tap Sprint to toggle. Use the gear to pause and R to retry. A standalone phone preview is available with `npm run duel:phone` on a private LAN.

Open **Battle settings → Graphics** to choose Low, Medium or High. Customize shadows, vegetation, particles, post-processing and resolution independently. Settings persist on this browser. See [arena artwork and profiling](RAID-ART.md#kings-duel-courtyard).

## Develop

- `npm run bake:atlas` regenerates the terrain, cloud noise, border indices and elevation in `src/world/relief/chart/` from the seeded geometry. The client loads the precomputed textures locally. Run `npm run test:atlas` for the map and zoom journeys on desktop and emulated phones.

- `src/entry.ts` routes the map and duel. Old drill links open King’s Duel.
- `src/world/frontier.ts` owns the map and castle selection. `src/world/relief/` renders the landscape.
- `src/season/openDuel.ts` starts and disposes the fight. `stag.json`, `stag.ts`, `battle.ts`, `duel.ts` and `stagEnemies.ts` define its rules.
- `src/season/battleView.ts` and `battleScene.ts` handle the HUD and arena. `src/raid/live/` contains the shared character rig and animation.
- `npm test` checks simulation, replay, rendering helpers and server behavior. `npm run test:browser` builds the client and checks routes, combat, touch input, the map and fallback rendering with Playwright and Chrome or Chromium. Use `npm run world:build` to check the Worker build.

[World](WORLD.md) and [season](SEASON.md) notes cover retained backend systems and earlier experiments. Their campaign interfaces are disconnected from this client.
