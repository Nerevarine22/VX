---
name: vx-audio
description: Design VX combat sound cues, foley, mix levels and browser audio lifecycle.
---

# VX · Audio

Trace `src/season/battleSound.ts` from user activation through event dispatch in `battleView.ts`. Reuse the noise buffer and short gain envelopes. Distinguish pre-contact, block, parry, wall and damage by rhythm or pitch. Preserve per-kind rate limits on multi-target hits.

Verify mute, hidden tab, resume, retry and abort. A restored replay should skip historical sounds. Check that every critical cue remains understandable with sound off.

## Optional technique references

- [build-game-audio-feedback](references/build-game-audio-feedback.md)
- [author-game-foley](references/author-game-foley.md)
