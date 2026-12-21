---
name: vx-game-architecture
description: Trace VX mode routing, shared state, persistence and build boundaries when adding cross-mode features.
---

# VX · Game Architecture

Start in `src/entry.ts`. Follow `src/world/frontier.ts` and `src/world/watch.ts` for the read-only map. Map and standalone play share `src/season/openDuel.ts`. The retained campaign backend is separate. Keep server-owned outcomes out of browser storage.

Exercise reload and two tabs against a fresh local world when changing ownership. Check `npm run build` for the client and `npm run world:build` for Worker changes. Vercel builds through `server/build-vercel.mjs`. Keep build checks local.

## Optional technique references

- [build-isometric-arpg](references/build-isometric-arpg.md)
- [ship-web-games](references/ship-web-games.md)
