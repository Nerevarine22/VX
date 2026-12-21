---
name: vx-levels
description: Prototype VX PvE layouts, seeded levels, routes and boss arenas.
---

# VX · Levels

Start with an isolated practice route in `src/season/client.ts` and a reproducible seed. Distinguish arena coordinates from world hex ownership. Trace enemy spawn, camera bounds, movement and collision before adding dressing. Preserve at least one usable exit from telegraphed danger and test near walls.

For generated layouts, verify reachability across a fixed seed set, re-entry and spawn clearance. Validate both renderers and the phone camera. Introduce shared progression only when the task calls for it.

## Optional technique references

- [procedural-dungeons](references/procedural-dungeons.md)
- [author-game-levels](references/author-game-levels.md)
