# Emberlight Maze

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/rengorengoku-a11y/makefun-best-maze-game/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/rengorengoku-a11y/makefun-best-maze-game/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**One lantern. One maze. Find the key, open the door, reach the gate before your oil runs out — and mind the shades in the dark.**

Emberlight Maze is a complete, original browser maze game for the make.fun
"Make the best maze game" bounty. You are a lantern-bearer dropped into a
dark generated maze. Your lantern is the only light, and it burns oil: every
step costs a little, every wrong turn costs time you cannot get back. The
exit is a glowing green gate, but the way there is locked behind a door whose
key is hidden in a far dead end. Shades patrol the corridors — if one catches
you, you lose a life and wake up back at the entrance. Five depths grow
larger, darker and more haunted; clear them all and the endless depths open
below.

## How to play

Open `game/index.html` in a desktop browser (or serve `game/` with any
static server). No network, no build step, no install.

| Input | Does |
| --- | --- |
| WASD / arrow keys | Walk (smooth, one cell at a time) |
| Click a lit cell | Walk there along the shortest open route |
| Space | Echo pulse — reveals the whole maze for 2 s, costs 15 oil |
| M | Full charted map overlay |
| P / Esc | Pause · R: restart run · U: mute |

- **Lantern oil** drains as you walk. Oil flasks refill it; at 0% your light shrinks to almost nothing and the dark gets bolder.
- **Keys** open the matching locked door (gold, teal). A door only opens when you carry its key.
- **Embers** are worth 50 points each. **Oil flasks** 10, **keys** 100.
- **The run is timed and counted**: timer, steps, embers, lives and score are always on screen, and clearing a level pays a time bonus (against par) plus an oil bonus.
- **Shades** hunt when you get close. A catch costs a life and 18 oil and sends you back to the entrance.

## Requirement checklist

Every explicit requirement of the bounty, and where it is met:

| Requirement | Where it is met |
| --- | --- |
| A maze you can see | `game/src/render.js` `drawMaze` — walls and corridors drawn on canvas, lit by the lantern; `game/src/maze.js` `carveMaze` (recursive backtracker, perfect maze) |
| A way out marked or worth finding | `game/src/maze.js` `buildMaze` — the exit is the cell farthest from the start; `game/src/render.js` `drawExit` — a pulsing green gate with an `EXIT` label, plus a sidebar exit compass until it is found |
| A map that fills as you go | `game/src/game.js` `revealAroundPlayer` + `explored` set; `game/src/render.js` `drawMinimap` (sidebar, "N of M cells charted") and `drawMapOverlay` (full map on M) |
| A run that is timed and counted | `game/src/game.js` `levelTime`/`totalTime`/`levelSteps`/`score`; HUD in `game/src/render.js` `drawSidebar`; level-clear bonuses in `completeLevel` |
| Played with keyboard and mouse | `game/src/input.js` (WASD/arrows, Space, M, P, R, U) and click-to-walk pathfinding in `game/src/game.js` `setClickPath` |
| Original idea, art, sounds, names | Everything is original: the lantern-and-oil twist, the shades, the ember/oil/key economy; all art is drawn on canvas, all sound is synthesized in `game/src/audio.js` — no files, no copies |
| Static files, no network request | `game/` is vanilla HTML/CSS/JS only; no libraries, no fetches, no external references (gate row `references`) |
| 3 or 4 real screenshots, first is the cover | `screenshots/1-cover.jpg` (headline: lantern light, exit glow, key just found), `2-play.jpg`, `3-map.jpg`, `4-win.jpg` — real renders staged by `game/src/shots.js` |
| `main.ts` hands in game/, screenshots/, dossier.json | `main.ts` at the repo root, `buildDossier` from `vendor/makefun-game.ts` (kit copy, unchanged) |
| OSI-approved license | MIT `LICENSE` at the root |
| Payout claim | `.makefun/owner.json` names the payout wallet |

## Depth, not minimalism

- **5 hand-tuned depths + endless mode** (`game/src/config.js` `LEVELS`, `levelConfig`): mazes grow from 11×9 to 19×17 and beyond, with more shades, more doors, faster shades and thirstier lanterns.
- **Tools that change the route**: keys and locked doors (a door sits on the only route to the exit), the echo pulse (spend oil to see everything), click-to-walk pathfinding.
- **A wrong turn costs something**: oil drains every second, shades cost a life + oil + your position, and the time bonus shrinks with every wasted second.
- **Feel**: smooth cell-to-cell movement, screen shake and particles on a catch, a pulsing exit, a finish that lands with a stats panel and bonuses.
- **Deterministic**: one seed replays one maze and one run — shades and sparks draw from a seeded stream in `game/src/game.js`, never `Math.random` — so screenshots and tests are reproducible.

## Structure (one clear job per file)

```
game/
  index.html            page shell, loads css + src/main.js
  css/style.css         page shell styling
  src/config.js         tuning constants, level ladder, palette, screens
  src/random.js         seeded RNG (mulberry32)
  src/maze.js           maze carving, BFS, placement (exit/key/embers/oil/shades/doors)
  src/game.js           the rules: screens, movement, lantern, shades, score, levels
  src/render.js         everything seen: maze, light, HUD, minimap, screens, hit-testing
  src/input.js          keyboard + mouse, translated to the game's vocabulary
  src/audio.js          synthesized WebAudio sounds, no audio files
  src/shots.js          deterministic screenshot scenes + autopilot
  src/main.js           bootstrap, frame loop, ?shot= staging, error reporting
tests/maze.test.mjs     10 automated tests (solvability, placement, win/lose/oil)
main.ts                 hand-in program: copies game/ + screenshots/, writes dossier.json
vendor/makefun-game.ts  kit copy, unchanged
screenshots/           4 real renders, 1280x720 JPEG
```

## Verify it yourself

```sh
node --test tests/maze.test.mjs     # 10 tests: maze solvability, win/lose, oil
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # writes out/dossier.json
# play it: serve game/ (e.g. python3 -m http.server) and open index.html
# screenshots: open index.html?shot=cover|play|map|win in a desktop browser
```

## License

MIT — see `LICENSE`.
