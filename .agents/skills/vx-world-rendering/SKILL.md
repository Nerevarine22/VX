---
name: vx-world-rendering
description: Develop VX terrain, seasonal scenery, water, wildlife and lighting for the shared map.
---

# VX · World Rendering

Start with `src/world/relief/scene.ts` and trace the relevant terrain, surface, daylight or wildlife pass. Keep decorative season state independent from the raid economy. Preserve tile IDs, coast spans and picking across local and regional views. Test border visibility over snow, forest, water and low sun.

Compare an identical pan and zoom across quality profiles and flat fallback. Run `node --test tests/relief.test.mjs tests/terrain-visibility.test.mjs`. Profile before adding a full-screen pass or extra reflection render.

## Optional technique references

- [texture-3d-game-landscapes](references/texture-3d-game-landscapes.md)
- [3d-four-seasons](references/3d-four-seasons.md)
- [3d-ultra-realistic-water](references/3d-ultra-realistic-water.md)
- [3d-sky-background](references/3d-sky-background.md)
- [animate-procedural-birds](references/animate-procedural-birds.md)
