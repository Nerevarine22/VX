---
name: vx-combat
description: Tune VX melee, stamina, input buffers, parries, dodges and deterministic combat replay.
---

# VX · Combat

Trace one seven-number frame through `src/season/battle.ts`. Use `stepMs`, `stag.json` and `duelAttacks` from `stag.ts`. Keep one King’s Duel ruleset for every entry point. Verify the dash and stamina budget in `tests/season-duel-balance.test.mjs`. Record first valid tick, cost, cancel boundary, contact and recovery. Verify one tick either side, wrong facing, insufficient stamina and held input.

For simulation changes, compare a full and a resumed replay and review battleVersion compatibility with `src/world/replay.ts` and season verification. Exercise `tests/season-battle.test.mjs`, `tests/season-combo.test.mjs` and `tests/season-bash.test.mjs` with Node.

## Optional technique references

- [design-action-combat](references/design-action-combat.md)
- [design-game-encounters](references/design-game-encounters.md)
