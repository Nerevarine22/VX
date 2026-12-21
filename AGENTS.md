# VX · Timeline Tactics

This is a Vite and TypeScript browser game with Three.js, a Canvas fallback, a Cloudflare Worker and persistent world state. Use the existing visual language and English game copy unless the task changes them. Follow the user's language for collaboration.

## Start locally

- Use Node 24.13+ within 24.x and `npm ci` on a fresh checkout. On Windows, a session-local PATH can select an installed nvm version without switching the whole machine.
- Check the running server first. `npm run world:local` serves the read-only map on http://127.0.0.1:4175/ and the local Worker on port 8787. `npm run dev` works with a seeded map.
- The only playable paths are the frontier and `?raids&drill=duel`. Follow `src/entry.ts` to `src/world/frontier.ts` or `src/season/openDuel.ts`. See [README.md](README.md). Earlier modes are disconnected.

## Preserve game contracts

- Land, fees, inventory, time and outcomes come from the appropriate server transaction. Keep player intent replayable. Keep DOM, rendering, audio, frame rate and visual randomness out of the fixed-step simulation.
- Keep the single King’s Duel ruleset in `src/season/stag.json`, `stag.ts`, `battle.ts` and `duel.ts`. Map and phone entry points share this encounter. Preserve replay compatibility and keep campaign writes out of the playable loop.
- Keep local seats and databases private. Avoid logging keys or invite URLs. Use isolated fixtures for spending, advancing time or resets. Publishing, live metric requests and production data changes are separate tasks.

## Project skills

Read the relevant `.agents/skills/vx-*/SKILL.md` for the task. Load individual reference notes only when useful. The local entry points adapt 43 guides from [MengTo/Skills at e822e1e](https://github.com/MengTo/Skills/tree/e822e1e038c94172ed35ecf986c81249795bb7a8) under the [MIT license](.agents/skills/LICENSE-MengTo.txt). Upstream examples describe other games. Their tooling, scripts, assets and external services are optional examples.

| Work | Skills |
| --- | --- |
| Routing, state, progression | [Architecture](.agents/skills/vx-game-architecture/SKILL.md), [Economy](.agents/skills/vx-economy/SKILL.md) |
| Encounters and rules | [Combat](.agents/skills/vx-combat/SKILL.md), [Bosses](.agents/skills/vx-boss-design/SKILL.md), [Levels](.agents/skills/vx-levels/SKILL.md) |
| Actors and contact | [Rig](.agents/skills/vx-character-rig/SKILL.md), [Animation](.agents/skills/vx-combat-animation/SKILL.md), [Effects](.agents/skills/vx-visual-effects/SKILL.md), [Audio](.agents/skills/vx-audio/SKILL.md) |
| Map and buildings | [World](.agents/skills/vx-world-rendering/SKILL.md), [Castles](.agents/skills/vx-castles/SKILL.md) |
| Interaction | [HUD](.agents/skills/vx-game-ui/SKILL.md), [Mobile](.agents/skills/vx-mobile-controls/SKILL.md) |
| Verification | [Gameplay](.agents/skills/vx-gameplay-testing/SKILL.md), [Visual review](.agents/skills/vx-visual-review/SKILL.md), [Performance](.agents/skills/vx-performance/SKILL.md) |

## Verify the changed path

Use focused tests while iterating. Run `npm test` and `npm run build` for game changes. Use `npm run world:build` if Worker code changes. For combat presentation, `node tests/season-battle-browser.mjs` checks desktop and touch, verifies replay and captures frames in `test-results/season-battle/`. Compare the same moment before and after. Check reduced effects, narrow screens and Canvas fallback when relevant. Keep generated captures out of source control and report any unverified paths.
