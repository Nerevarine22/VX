---
name: vx-economy
description: Change VX inventory, potions, production, training rewards, crafting and market behavior.
---

# VX · Economy

Read `SEASON.md`. Follow `src/season/balance.json`, `economy.ts`, `land.ts` and `world-server/season.ts` from quote through reservation and settlement. Check UTC rollover, full bag, repeated request, insufficient resources, void and a landless castle. Practice copies items and must leave shared balances untouched.

Run `node --test tests/season-economy.test.mjs tests/season-store.test.mjs`. Verify a fresh local session and a second view after settlement. Keep classic holdings separate.

## Optional technique references

- [build-game-inventory](references/build-game-inventory.md)
