# Lanterns of the Low Tide

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/kikskiks33/lanterns-of-the-low-tide/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/kikskiks33/lanterns-of-the-low-tide/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

A turn-based tactics game about a lantern crew holding a drowning breakwater
against the things the tide brings in. The board floods on a clock, so where
you stand matters as much as who you hit.

**3 missions · 5 crew · 5 abilities · 21 foes · 8 terrains · 3 relics ·
10×8 flooding boards · individual initiative · a forecast before every hit.**

## How it plays

- Five named crew, each with a job: Captain Mara (sword + Rally), Pip the
  Netter (roots enemies), Sella the Lantern-Keeper (heals), Bram the
  Harpooner (long pierce), Juno the Tide-Caller (pushes enemies into danger).
- Individual initiative: the turn-order strip at the top always shows who
  acts next, friend and foe interleaved by speed.
- Blue tiles are moves (with their cost), red outlines are attack range, and
  every attack shows a forecast first — hit chance, damage, cover, counter.
- Terrain changes the plan: kelp cover, high rock (+1 range), lantern
  shrines that heal, tide pools that slow you, and low sand that floods
  every tide cycle. Flooded tiles hurt and shove whoever is standing there.
- Three missions that end: the Breakwater, the Sunken Market, and the
  Mother of Wrecks. Between missions you pick one of three relics.
- Mouse or keyboard: arrows/WASD move the cursor, Enter confirms, Tab
  inspects the next unit, 1–3 pick actions, Space ends an activation,
  Esc cancels, M mutes.
- The crew are articulated stickmen — every joint on show, pose exaggerated
  per role (the harpooner leans back hauling his shaft, the lantern-keeper
  holds her light high) — and the board carries no name labels: identity
  reads from silhouette and colour accent, clarity from the HUD.

Balance note from play-testing: a greedy auto-player (focus fire, use
abilities when ready, heal when hurt) wins the full three-mission run in
11 of 12 seeded simulations, and loses the boss fight in the other — hard
enough that positioning and the tide clock matter, forgiving enough that a
first-time player who reads the forecasts should get through.

## Run it

Open `game/index.html` in a desktop browser, or serve the folder:

    python3 -m http.server -d game 8080

No network, no build step, no libraries — plain canvas and ES modules.

`main.ts` (Node 22) hands the game in: it copies `game/` and `screenshots/`
to the output folder and writes `dossier.json` with the vendored make.fun
library.

    MAKEFUN_OUTPUT_DIR=out node main.ts
