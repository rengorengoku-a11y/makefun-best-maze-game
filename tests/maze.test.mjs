// Tests for Emberlight Maze: maze solvability, placement rules, and the
// game's own win/lose/oil paths, driven through the real Game class.
// Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMaze, bfsDistances, bfsPath, cellKey, passageOpen, passageOpenWithKeys, wallOpen } from '../game/src/maze.js';
import { levelConfig } from '../game/src/config.js';
import { Game, SCREEN } from '../game/src/game.js';

// The maze under the game layer: walls only, doors ignored.
const openOnly = (m, ax, ay, bx, by) => wallOpen(m, ax, ay, bx, by);

function countOpenEdges(maze) {
  let edges = 0;
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      if (wallOpen(maze, x, y, x + 1, y) && x + 1 < maze.cols) edges += 1;
      if (wallOpen(maze, x, y, x, y + 1) && y + 1 < maze.rows) edges += 1;
    }
  }
  return edges;
}

test('every level builds a perfect, fully connected maze', () => {
  for (let depth = 1; depth <= 7; depth += 1) {
    const cfg = levelConfig(depth);
    const maze = buildMaze(cfg, 1000 + depth);
    const dist = bfsDistances(maze, 0, 0, openOnly);
    for (let y = 0; y < maze.rows; y += 1) {
      for (let x = 0; x < maze.cols; x += 1) {
        assert.notEqual(dist[y][x], -1, `depth ${depth}: cell ${x},${y} unreachable`);
      }
    }
    // Perfect maze: exactly cells - 1 open edges.
    assert.equal(countOpenEdges(maze), maze.cols * maze.rows - 1, `depth ${depth}: not a perfect maze`);
  }
});

test('same seed replays the same maze', () => {
  const a = buildMaze(levelConfig(2), 42);
  const b = buildMaze(levelConfig(2), 42);
  assert.deepEqual(a.walls, b.walls);
  assert.deepEqual(a.exit, b.exit);
  const c = buildMaze(levelConfig(2), 43);
  assert.notDeepEqual(a.walls, c.walls);
});

test('exit is the farthest cell from the start', () => {
  const maze = buildMaze(levelConfig(3), 7);
  const dist = bfsDistances(maze, 0, 0, openOnly);
  const exitDist = dist[maze.exit.y][maze.exit.x];
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      assert.ok(dist[y][x] <= exitDist, 'a cell is farther than the exit');
    }
  }
});

test('every key is reachable without opening a door, and the exit opens once the key is held', () => {
  for (let depth = 1; depth <= 5; depth += 1) {
    const maze = buildMaze(levelConfig(depth), 500 + depth);
    for (const key of maze.keys) {
      const path = bfsPath(maze, 0, 0, key.x, key.y,
        (m, ax, ay, bx, by) => passageOpen(m, ax, ay, bx, by));
      assert.ok(path, `depth ${depth}: key at ${key.x},${key.y} unreachable`);
    }
    // With doors passable (key held), the exit must be reachable.
    const withKey = bfsPath(maze, 0, 0, maze.exit.x, maze.exit.y,
      (m, ax, ay, bx, by) => {
        if (bx < 0 || by < 0 || bx >= m.cols || by >= m.rows) return false;
        const walls = m.walls[ay][ax];
        const dx = bx - ax;
        const dy = by - ay;
        if (dx === 1) return !(walls & 2);
        if (dx === -1) return !(walls & 8);
        if (dy === 1) return !(walls & 4);
        if (dy === -1) return !(walls & 1);
        return false;
      });
    assert.ok(withKey, `depth ${depth}: exit unreachable even with the key`);
  }
});

test('embers, oil and shade spawns never share a cell with the start, exit or a key', () => {
  for (let depth = 1; depth <= 5; depth += 1) {
    const maze = buildMaze(levelConfig(depth), 900 + depth);
    const reserved = new Set([cellKey(0, 0), cellKey(maze.exit.x, maze.exit.y)]);
    for (const key of maze.keys) reserved.add(cellKey(key.x, key.y));
    const seen = new Set();
    for (const spot of [...maze.embers, ...maze.oilFlasks, ...maze.shadeSpawns]) {
      const k = cellKey(spot.x, spot.y);
      assert.ok(!reserved.has(k), `depth ${depth}: placement collides at ${k}`);
      assert.ok(!seen.has(k), `depth ${depth}: duplicate placement at ${k}`);
      seen.add(k);
    }
  }
});

// ---- game-level tests -------------------------------------------------------

/** Input stub: holds one direction forever, no buttons, no clicks. */
class StubInput {
  constructor() {
    this.dir = null;
  }

  heldDirection() {
    return this.dir;
  }

  drainPressed() {
    return [];
  }

  drainClicks() {
    return [];
  }
}

function autopilotStep(game, input, target) {
  const path = bfsPath(game.maze, game.player.cx, game.player.cy, target.x, target.y,
    (m, ax, ay, bx, by) => passageOpenWithKeys(m, game.keysHeld, ax, ay, bx, by));
  if (!path || path.length < 2) return false;
  input.dir = { dx: path[1].x - game.player.cx, dy: path[1].y - game.player.cy };
  return true;
}

test('autopilot wins level 1: key, door, exit, score and timer all move', () => {
  const game = new Game(20261212);
  game.startRun();
  const input = new StubInput();
  let steps = 0;
  while (game.screen === SCREEN.PLAY && steps < 60000) {
    const needKey = [...game.maze.doors.values()].some((d) => d.locked) && game.keysHeld.length === 0;
    const target = needKey
      ? game.maze.keys.find((k) => !k.taken)
      : game.maze.exit;
    autopilotStep(game, input, target);
    game.update(1 / 60, input);
    steps += 1;
  }
  assert.equal(game.screen, SCREEN.LEVEL_CLEAR, `expected level clear, got ${game.screen} after ${steps} steps`);
  assert.ok(game.score > 0, 'score stayed at zero');
  assert.ok(game.levelTime > 0, 'timer never ran');
  assert.ok(game.levelSteps > 0, 'steps never counted');
  assert.ok(game.clearStats.timeBonus >= 0 && game.clearStats.oilBonus >= 0, 'bonuses missing');
});

test('lantern oil drains over time and the echo pulse costs oil', () => {
  const game = new Game(5);
  game.startRun();
  const input = new StubInput();
  const before = game.oil;
  for (let i = 0; i < 600; i += 1) game.update(1 / 60, input);
  assert.ok(game.oil < before, 'oil did not drain');
  const beforeEcho = game.oil;
  game.tryEcho();
  assert.ok(game.oil < beforeEcho, 'echo pulse did not cost oil');
  assert.ok(game.echoUntil > game.now, 'echo did not light up');
});

test('a shade hit costs a life and sends the player back to the entrance', () => {
  const game = new Game(9);
  game.startRun();
  const input = new StubInput();
  const lives = game.lives;
  const shade = game.shades[0];
  assert.ok(shade, 'level 1 should have a shade');
  game.player.px = shade.px;
  game.player.py = shade.py;
  game.player.cx = shade.cx;
  game.player.cy = shade.cy;
  game.checkShadeHits();
  assert.equal(game.lives, lives - 1, 'shade hit did not cost a life');
  assert.equal(game.player.cx, 0, 'player was not sent back to the entrance');
  assert.equal(game.player.cy, 0, 'player was not sent back to the entrance');
});

test('losing the last life ends the run', () => {
  const game = new Game(11);
  game.startRun();
  game.lives = 1;
  game.invulnerableUntil = 0;
  const shade = game.shades[0];
  game.player.px = shade.px;
  game.player.py = shade.py;
  game.player.cx = shade.cx;
  game.player.cy = shade.cy;
  game.checkShadeHits();
  assert.equal(game.screen, SCREEN.GAME_OVER, 'last life lost did not end the run');
});

test('the explored map grows as the player walks', () => {
  const game = new Game(20261212);
  game.startRun();
  const input = new StubInput();
  const startCount = game.exploredCount();
  assert.ok(startCount > 0, 'nothing explored at spawn');
  let moved = false;
  for (let i = 0; i < 600 && !moved; i += 1) {
    input.dir = { dx: 1, dy: 0 };
    game.update(1 / 60, input);
    if (game.exploredCount() > startCount) moved = true;
  }
  assert.ok(moved, 'walking never charted new cells');
});
