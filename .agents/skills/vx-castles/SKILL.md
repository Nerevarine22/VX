---
name: vx-castles
description: Model VX castle growth, modular fortifications, settlement placement and construction transitions.
---

# VX · Castles

Trace holdings through `src/world/castleSize.ts` and `src/world/relief/castles.ts`. Preserve the nearest-neighbor fit and ground anchor. Prioritize a distinct roofline at overview distance. Batch repeating details while leaving labels and hit targets independent.

Compare one tile, the growth breakpoint, cap, adjacent keeps and a relocation at both zoom levels. Verify settlement rules in `src/world/settlement.ts` and run `npm run test:atlas` when placement changes.

## Optional technique references

- [3d-modular-buildings](references/3d-modular-buildings.md)
- [site-3d-game-structures](references/site-3d-game-structures.md)
- [animate-3d-construction](references/animate-3d-construction.md)
