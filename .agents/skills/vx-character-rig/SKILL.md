---
name: vx-character-rig
description: Build or repair VX fighter skeletons, attachments, silhouettes and baked character assets.
---

# VX · Character Rig

Read `RAID-ART.md` and follow the actual actor from `src/raid/live/actors.ts` to `rig.js` and its declaration. Check weapon and shield anchors after transforms. Match foot contact, actor scale and facing at arena zoom. Compare multiple enemies sharing meshes for leaked pose state.

Check live and baked representations. Review outputs of `tools/raid-art/bake.mjs` before regenerating assets. Exercise `tests/raid-models.test.mjs` and `tests/poses.test.mjs`.

## Optional technique references

- [character-rig](references/character-rig.md)
- [build-rigged-game-assets](references/build-rigged-game-assets.md)
- [rig-modular-characters](references/rig-modular-characters.md)
- [game-dev-character-model](references/game-dev-character-model.md)
