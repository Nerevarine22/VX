---
name: vx-game-ui
description: Design responsive VX battle HUD, action prompts, map panels and castle interfaces.
---

# VX · Game UI

Use `src/entry.ts`, `src/world/frontier.ts` and `src/frontier.css` for the map. Use `src/season/battleView.ts` and `battle.css` for King’s Duel. Keep key names, costs and enabled states tied to actual input and simulation. Pair color with shape or text. Reserve live announcements for changed instructions.

Check narrow phone, landscape and desktop for clipped timers, controls and overlapping hit areas. Exercise low stamina, no target, cooldown, hidden hints, active buffs, settings and retry. Preserve the view of the player and enemy tells.

## Optional technique references

- [build-wayfinder-hud](references/build-wayfinder-hud.md)
- [design-glass-game-hud](references/design-glass-game-hud.md)
