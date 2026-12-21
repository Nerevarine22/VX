---
name: vx-visual-effects
description: Implement VX telegraphs, magic, hit particles, trails and counter effects in Three.js or Canvas.
---

# VX · Visual Effects

Find the resolved Effect or windup in `src/season/battleScene.ts`. Track projection, floor marks, overlay, frame lifetime and cleanup. Project ground coordinates with the existing X/Y scales. Draw shared cues in the overlay for WebGL and sprites. Keep FX randomness outside combat RNG.

Compare miss, block, hit, cancellation and replay. Use the actual lock, release and openUntil values. Preserve a static readable cue under reduced effects and respect timing hints. Check `node tests/season-battle-browser.mjs` at phone and desktop scale.

## Optional technique references

- [game-vfx](references/game-vfx.md)
- [create-game-vfx](references/create-game-vfx.md)
- [build-elemental-spells](references/build-elemental-spells.md)
- [fire-smoke-skill-vfx](references/fire-smoke-skill-vfx.md)
- [ice-frost-skill-vfx](references/ice-frost-skill-vfx.md)
- [lightning-energy-skill-vfx](references/lightning-energy-skill-vfx.md)
- [water-crystal-skill-vfx](references/water-crystal-skill-vfx.md)
