# Sunset Kart GP — 3 Tracks, 8 Karts, 3 Laps, 4 Items

[![make.fun](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/errnex/sunset-kart-gp/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/errnex/sunset-kart-gp/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

A pseudo-3D sunset coastal kart racer in plain canvas + WebAudio. No assets, no network, no build step: open `game/index.html` and race.

- 3 tracks (Sunset Coast, Coral Bay Loop, Ember Ridge), 3 laps, 4 checkpoints per lap
- 8 karts: you plus 7 AI rivals with live positions, rubber-banding and item use
- 4 items: Turbo Chili boost, Bubble Shield, Slip Peel, Seeker Coconut
- Drift to charge, release to boost; offroad slowdown, spin-outs, kart bumping
- 3 difficulty levels, start lights, podium + full standings, pause/restart
- HUD: position, lap, timer, item slot, speedometer, minimap with all 8 karts
- Keyboard (arrows/WASD, Shift drift, Space item, P pause, R restart) and touch buttons

Logic tests: `node test-logic.mjs` (72 checks).
