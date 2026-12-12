// Screenshot scenes for Emberlight Maze.
// One clear job: play the real game forward from a fresh world for a fixed
// number of steps, steered by a simple autopilot (shortest path to the next
// objective, key before exit), so every screenshot is what a short game
// really looks like — and the same seed always gives the same maze.
// The cover shows the headline at once: a lit maze, the lantern's circle of
// light, the exit's green glow, and the HUD counting the run.
import { SCREEN } from './config.js';
import { bfsDistances, bfsPath, passageOpenWithKeys } from './maze.js';

const STEP = 1 / 60;
const SHOT_SEED = 20261212;
/** A shade this close means run, not walk the plan. Small on purpose: the
 *  player is three times faster than a shade, so a late dodge slips past
 *  where an early one would be chased down a corridor forever. */
const FLEE_RADIUS = 1.4;

/** Minimal input the autopilot speaks: only a held direction, no buttons. */
class ShotInput {
  constructor(game, pickTarget) {
    this.game = game;
    this.pickTarget = pickTarget;
  }

  heldDirection() {
    const game = this.game;
    const flee = this.fleeDirection(game);
    if (flee) return flee;
    const target = this.pickTarget(game);
    if (!target) return null;
    const path = bfsPath(game.maze, game.player.cx, game.player.cy, target.x, target.y,
      (m, ax, ay, bx, by) => passageOpenWithKeys(m, game.keysHeld, ax, ay, bx, by));
    if (!path || path.length < 2) return null;
    return { dx: path[1].x - game.player.cx, dy: path[1].y - game.player.cy };
  }

  /** If a shade is closing in, step to the open neighbour farthest from it
   *  by true corridor distance — the player is faster, so running works. */
  fleeDirection(game) {
    const p = game.player;
    let nearest = null;
    let nearestDist = Infinity;
    for (const shade of game.shades) {
      const dx = shade.px - p.px;
      const dy = shade.py - p.py;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < nearestDist) {
        nearestDist = d;
        nearest = shade;
      }
    }
    if (!nearest || nearestDist >= FLEE_RADIUS) return null;
    const fromShade = bfsDistances(game.maze, nearest.cx, nearest.cy,
      (m, ax, ay, bx, by) => passageOpenWithKeys(m, game.keysHeld, ax, ay, bx, by));
    let best = null;
    let bestScore = -Infinity;
    for (const dir of [{ dx: 0, dy: -1 }, { dx: 1, dy: 0 }, { dx: 0, dy: 1 }, { dx: -1, dy: 0 }]) {
      const nx = p.cx + dir.dx;
      const ny = p.cy + dir.dy;
      if (!passageOpenWithKeys(game.maze, game.keysHeld, p.cx, p.cy, nx, ny)) continue;
      const d = fromShade[ny][nx];
      const score = d === -1 ? -Infinity : d;
      if (score > bestScore) {
        bestScore = score;
        best = dir;
      }
    }
    return best;
  }

  drainPressed() {
    return [];
  }

  drainClicks() {
    return [];
  }
}

function nearestUntaken(game, items) {
  let best = null;
  let bestDist = Infinity;
  for (const item of items) {
    if (item.taken) continue;
    const path = bfsPath(game.maze, game.player.cx, game.player.cy, item.x, item.y,
      (m, ax, ay, bx, by) => passageOpenWithKeys(m, game.keysHeld, ax, ay, bx, by));
    if (path && path.length < bestDist) {
      bestDist = path.length;
      best = item;
    }
  }
  return best;
}

function lockedDoorExists(game) {
  for (const door of game.maze.doors.values()) {
    if (door.locked) return true;
  }
  return false;
}

/** Chase embers, then the key, then wander toward the exit — never finish. */
function playTarget(game) {
  const ember = nearestUntaken(game, game.maze.embers);
  if (ember) return ember;
  const key = nearestUntaken(game, game.maze.keys);
  if (key) return key;
  return game.maze.exit;
}

/** The winning line: key first while any door is locked, then straight out. */
function winTarget(game) {
  if (lockedDoorExists(game) && game.keysHeld.length === 0) {
    const key = nearestUntaken(game, game.maze.keys);
    if (key) return key;
  }
  return game.maze.exit;
}

function simulate(game, seconds, pickTarget) {
  const input = new ShotInput(game, pickTarget);
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    game.update(STEP, input);
    if (game.screen !== SCREEN.PLAY) break;
  }
}

/**
 * Like simulate, but in short chunks, stopping early at the first frame
 * where `stopWhen` is true — so a cover can wait for a moment worth
 * showing instead of landing on whatever the clock says.
 */
function simulateUntil(game, seconds, pickTarget, stopWhen) {
  const input = new ShotInput(game, pickTarget);
  const chunk = Math.floor(0.25 / STEP);
  const chunks = Math.floor(seconds / 0.25);
  for (let c = 0; c < chunks; c += 1) {
    for (let i = 0; i < chunk; i += 1) {
      game.update(STEP, input);
      if (game.screen !== SCREEN.PLAY) return;
    }
    if (stopWhen(game)) return;
  }
}

/** A frame worth a cover: mid-maze, embers in hand, key found, no shade on top of the player. */
function coverFrame(game) {
  const embers = game.maze.embers.filter((e) => e.taken).length;
  const p = game.player;
  const central = p.cx >= 2 && p.cx <= game.maze.cols - 3 && p.cy >= 2 && p.cy <= game.maze.rows - 3;
  const shadeNear = game.shades.some((s) => {
    const dx = s.px - p.px;
    const dy = s.py - p.py;
    return Math.sqrt(dx * dx + dy * dy) < 2.5;
  });
  return embers >= 2 && central && game.keysHeld.length > 0 && !shadeNear && game.now >= game.invulnerableUntil;
}

/**
 * Set `game` to the named scene and return the screen to draw.
 * cover: depth 1, mid-run, lantern lit, exit glow in view.
 * play:  depth 2, deeper in, a shade closing in.
 * map:   depth 2, long run, the full charted map open.
 * win:   depth 1, played all the way out to the level-clear screen.
 */
export function stageShot(name, game) {
  game.seedBase = SHOT_SEED;
  if (name === 'play') {
    game.startRun();
    game.loadLevel(2);
    game.screen = SCREEN.PLAY;
    simulate(game, 24, playTarget);
    if (game.screen !== SCREEN.PLAY) {
      game.startRun();
      game.loadLevel(2);
      game.screen = SCREEN.PLAY;
      simulate(game, 14, playTarget);
    }
  } else if (name === 'map') {
    // A bigger maze, so the run is still going at 30 s and the map is full
    // of charted ground when it opens.
    game.startRun();
    game.loadLevel(3);
    game.screen = SCREEN.PLAY;
    simulate(game, 30, playTarget);
    if (game.screen !== SCREEN.PLAY) {
      game.startRun();
      game.loadLevel(3);
      game.screen = SCREEN.PLAY;
      simulate(game, 18, playTarget);
    }
    game.mapOpen = true;
  } else if (name === 'win') {
    game.startRun();
    simulate(game, 240, winTarget);
  } else {
    game.startRun();
    simulateUntil(game, 40, playTarget, coverFrame);
    if (game.screen !== SCREEN.PLAY) {
      // The autopilot finished the level early; re-stage a shorter run.
      game.startRun();
      simulate(game, 10, playTarget);
    }
  }
  return game.screen;
}

export { SHOT_SEED };
