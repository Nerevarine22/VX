---
name: vx-performance
description: Profile VX frame time, resolution, memory, scene loading and WebGL fallback.
---

# VX · Performance

Measure the same camera, device scale, viewport and input trace before and after. Separate cold compile, warm frames and sustained pan. Inspect the pixel budget in `src/world/relief/scene.ts` and the cached arena in `src/season/battleScene.ts`. Keep CSS hit coordinates independent from buffer size.

Use `npm run test:profile` on the map or inspect `tests/raid-perf.mjs` for arena scenarios. Check context loss, repeated scene entry, hidden tabs and release of GPU resources. Report hardware or software rendering and tail frame times.

## Optional technique references

- [optimize-threejs-games](references/optimize-threejs-games.md)
- [3d-retina-resolution](references/3d-retina-resolution.md)
