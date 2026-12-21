---
name: vx-mobile-controls
description: Adjust VX touch movement, combat gestures, map orbit, camera picking and safe areas.
---

# VX · Mobile Controls

Trace pointers in `src/season/battleInputs.ts` or `src/world/relief/controls.ts`. Track each pointer separately through capture, cancellation and release. Map CSS coordinates through the current viewport and camera. Preserve aim through a queued strike and movement while a second finger dodges.

Test portrait and landscape, resize mid-gesture, pinch versus selection, focus loss and retry. Use `tests/season-touch.mjs` and `tests/season-touch-zoom.mjs` where relevant. Report emulation separately from real device testing.

## Optional technique references

- [build-mobile-threejs-games](references/build-mobile-threejs-games.md)
- [build-game-camera-controls](references/build-game-camera-controls.md)
