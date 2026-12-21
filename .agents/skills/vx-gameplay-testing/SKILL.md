---
name: vx-gameplay-testing
description: Verify VX browser playthroughs, regressions, replay consistency and persistence across devices.
---

# VX · Gameplay Testing

Pick the smallest representative path in `tests/`. For Stag King use `node tests/season-battle-browser.mjs` with its controlled clock and replay verification. Use `npm run test:atlas` for map navigation and `npm run test:browser` for the complete playable flow. Check the fixture ports before concurrent runs.

Assert visible state after an action and verify the durable result after reload where relevant. Cover loss and retry alongside victory. Inspect console errors and screenshots under `test-results/`. Keep persistent test seats untouched by using disposable fixtures for writes.

## Optional technique references

- [test-playable-web-games](references/test-playable-web-games.md)
