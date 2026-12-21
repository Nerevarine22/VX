---
name: vx-combat-animation
description: Align VX combat poses, weapon arcs and attack reactions with simulation time.
---

# VX · Combat Animation

Trace the move from `src/season/battleScene.ts` through `src/raid/live/motion.ts`, `swordCombo.ts` and the rendered weapon tip. Inspect anticipation, contact and follow-through at the same simulation ticks. Compare shield, miss and successful hit with the same camera. Check shoulders, wrist, grip and planted foot before changing a trail.

Keep presentation hit-stop separate from the battle clock. Verify the sprite fallback and run `node --test tests/poses.test.mjs tests/raid-models.test.mjs`.

## Optional technique references

- [game-dev-combat-animation](references/game-dev-combat-animation.md)
- [video-to-animations](references/video-to-animations.md)
