---
name: vx-boss-design
description: Design VX Stag King attacks, guard archetypes, encounter pacing, targeting and boss phases.
---

# VX · Boss Design

Use `src/season/stagEnemies.ts` for targeting, lanes and contact, `stag.ts` for attack profiles, and `duel.ts` for shield interactions. For each attack map aim cutoff, release, first possible contact, legal defenses and recovery. Charge impact starts travel. Track swept contact and the wall separately.

Reproduce the opening guard lineup in `?raids&drill=duel`. Check early dash, lateral escape after lock, shield trample, a miss, wall counter and a phase change during recovery. Run both `tests/season-stag-enemies.test.mjs` and `tests/season-duel-enemies.test.mjs`.

## Optional technique references

- [game-bosses](references/game-bosses.md)
- [build-threejs-enemy-systems](references/build-threejs-enemy-systems.md)
- [tune-enemy-ai](references/tune-enemy-ai.md)
- [build-game-monster-system](references/build-game-monster-system.md)
