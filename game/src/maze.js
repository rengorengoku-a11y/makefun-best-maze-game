// Maze generation and placement for Emberlight Maze.
// One clear job: carve a perfect maze (exactly one route between any two
// cells), then place the start, the glowing exit, the keys that open its
// locked doors, and everything worth collecting — always solvable, because
// every placement is chosen from a real shortest path, never at random.
import { mulberry32, rollInt, shuffle } from './random.js';

export const WALL_N = 1;
export const WALL_E = 2;
export const WALL_S = 4;
export const WALL_W = 8;

const DIRS = [
  { dx: 0, dy: -1, wall: WALL_N, opposite: WALL_S },
  { dx: 1, dy: 0, wall: WALL_E, opposite: WALL_W },
  { dx: 0, dy: 1, wall: WALL_S, opposite: WALL_N },
  { dx: -1, dy: 0, wall: WALL_W, opposite: WALL_E },
];

export function cellKey(x, y) {
  return `${x},${y}`;
}

export function inBounds(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
}

export function hasWall(maze, x, y, wall) {
  return (maze.walls[y][x] & wall) !== 0;
}

/** Is the step from (x, y) to (nx, ny) open — no wall and no locked door? */
export function passageOpen(maze, x, y, nx, ny) {
  if (!inBounds(maze, nx, ny)) return false;
  const dir = DIRS.find((d) => d.dx === nx - x && d.dy === ny - y);
  if (!dir) return false;
  if (hasWall(maze, x, y, dir.wall)) return false;
  const door = maze.doors.get(cellKey(x, y) + '>' + cellKey(nx, ny));
  if (door && door.locked) return false;
  return true;
}

/**
 * Like passageOpen, but a locked door counts as open when `keysHeld` holds
 * its colour — the player is about to unlock it on arrival. Pathfinding
 * (click-to-walk, the autopilot) uses this; the maze structure itself never
 * depends on it.
 */
export function passageOpenWithKeys(maze, keysHeld, x, y, nx, ny) {
  if (!inBounds(maze, nx, ny)) return false;
  const dir = DIRS.find((d) => d.dx === nx - x && d.dy === ny - y);
  if (!dir) return false;
  if (hasWall(maze, x, y, dir.wall)) return false;
  const door = maze.doors.get(cellKey(x, y) + '>' + cellKey(nx, ny));
  if (door && door.locked && !keysHeld.includes(door.color)) return false;
  return true;
}

/** Walls only, doors ignored: the maze underneath the game layer. */
export function wallOpen(maze, x, y, nx, ny) {
  if (!inBounds(maze, nx, ny)) return false;
  const dir = DIRS.find((d) => d.dx === nx - x && d.dy === ny - y);
  if (!dir) return false;
  return !hasWall(maze, x, y, dir.wall);
}

/** Carve a perfect maze with the recursive backtracker, driven by `rng`. */
export function carveMaze(cols, rows, rng) {
  const walls = [];
  for (let y = 0; y < rows; y += 1) {
    walls.push(new Array(cols).fill(WALL_N | WALL_E | WALL_S | WALL_W));
  }
  const visited = [];
  for (let y = 0; y < rows; y += 1) visited.push(new Array(cols).fill(false));
  const stack = [{ x: 0, y: 0 }];
  visited[0][0] = true;
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const options = shuffle(rng, DIRS.filter((d) => {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      return nx >= 0 && ny >= 0 && nx < cols && ny < rows && !visited[ny][nx];
    }));
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const dir = options[0];
    const nx = cur.x + dir.dx;
    const ny = cur.y + dir.dy;
    walls[cur.y][cur.x] &= ~dir.wall;
    walls[ny][nx] &= ~dir.opposite;
    visited[ny][nx] = true;
    stack.push({ x: nx, y: ny });
  }
  return walls;
}

/**
 * Breadth-first distances from (sx, sy) across open passages. `passable`
 * decides whether an edge may be crossed (locked doors need a key).
 */
export function bfsDistances(maze, sx, sy, passable) {
  const dist = [];
  for (let y = 0; y < maze.rows; y += 1) dist.push(new Array(maze.cols).fill(-1));
  const queue = [{ x: sx, y: sy }];
  dist[sy][sx] = 0;
  while (queue.length > 0) {
    const cur = queue.shift();
    for (const dir of DIRS) {
      const nx = cur.x + dir.dx;
      const ny = cur.y + dir.dy;
      if (!inBounds(maze, nx, ny) || dist[ny][nx] !== -1) continue;
      if (!passable(maze, cur.x, cur.y, nx, ny)) continue;
      dist[ny][nx] = dist[cur.y][cur.x] + 1;
      queue.push({ x: nx, y: ny });
    }
  }
  return dist;
}

/** Shortest path (list of cells) from start to goal, or null if none. */
export function bfsPath(maze, sx, sy, gx, gy, passable) {
  const prev = new Map();
  const seen = new Set([cellKey(sx, sy)]);
  const queue = [{ x: sx, y: sy }];
  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur.x === gx && cur.y === gy) {
      const path = [cur];
      let key = cellKey(cur.x, cur.y);
      while (prev.has(key)) {
        const p = prev.get(key);
        path.unshift(p);
        key = cellKey(p.x, p.y);
      }
      return path;
    }
    for (const dir of DIRS) {
      const nx = cur.x + dir.dx;
      const ny = cur.y + dir.dy;
      if (!inBounds(maze, nx, ny) || seen.has(cellKey(nx, ny))) continue;
      if (!passable(maze, cur.x, cur.y, nx, ny)) continue;
      seen.add(cellKey(nx, ny));
      prev.set(cellKey(nx, ny), cur);
      queue.push({ x: nx, y: ny });
    }
  }
  return null;
}

/** Dead ends: cells with exactly one open neighbour. */
export function deadEnds(maze) {
  const ends = [];
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      let open = 0;
      for (const dir of DIRS) {
        if (passageOpen(maze, x, y, x + dir.dx, y + dir.dy)) open += 1;
      }
      if (open === 1) ends.push({ x, y });
    }
  }
  return ends;
}

const KEY_COLORS = ['gold', 'teal'];

/**
 * Build one level's maze and everything in it. `cfg` is a levelConfig row,
 * `seed` replays the same maze. Returns the maze plus start, exit, keys,
 * doors, embers, oil flasks and shade spawn cells — every placement provably
 * reachable, because each is picked off a real shortest path.
 */
export function buildMaze(cfg, seed) {
  // `seed` is a number (or an rng function, for tests): one seed replays one maze.
  const makeRng = typeof seed === 'function' ? seed : mulberry32(seed >>> 0);
  const walls = carveMaze(cfg.cols, cfg.rows, makeRng);
  const maze = {
    cols: cfg.cols,
    rows: cfg.rows,
    walls,
    doors: new Map(),
    start: { x: 0, y: 0 },
    exit: { x: cfg.cols - 1, y: cfg.rows - 1 },
    keys: [],
    embers: [],
    oilFlasks: [],
    shadeSpawns: [],
  };
  const openPassage = (m, x, y, nx, ny) => {
    if (!inBounds(m, nx, ny)) return false;
    const dir = DIRS.find((d) => d.dx === nx - x && d.dy === ny - y);
    return dir ? !hasWall(m, x, y, dir.wall) : false;
  };

  // Exit: the cell farthest from the start, so the way out is worth finding.
  const fromStart = bfsDistances(maze, 0, 0, openPassage);
  let farthest = { x: 0, y: 0 };
  let farthestDist = -1;
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      if (fromStart[y][x] > farthestDist) {
        farthestDist = fromStart[y][x];
        farthest = { x, y };
      }
    }
  }
  maze.exit = farthest;

  // Locked doors: edges on the start->exit route, spaced apart, so the key
  // is never optional and the route genuinely changes once it opens.
  const route = bfsPath(maze, 0, 0, farthest.x, farthest.y, openPassage);
  const doorCount = Math.min(cfg.doors, KEY_COLORS.length);
  const doorEdges = [];
  for (let i = 0; i < doorCount; i += 1) {
    const at = Math.floor(route.length * (0.35 + (0.3 * (i + 1)) / (doorCount + 1)));
    const a = route[at];
    const b = route[at + 1];
    if (!a || !b) continue;
    const color = KEY_COLORS[i % KEY_COLORS.length];
    const door = { a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, color, locked: true };
    maze.doors.set(cellKey(a.x, a.y) + '>' + cellKey(b.x, b.y), door);
    maze.doors.set(cellKey(b.x, b.y) + '>' + cellKey(a.x, a.y), door);
    doorEdges.push(door);
  }

  // Keys: hide each key in a dead end far from the start, off the main route,
  // and reachable WITHOUT opening any door — a key behind the door it opens
  // would make the level unwinnable. Fall back to any far off-route cell
  // that is reachable with the doors locked.
  const reachableLocked = bfsDistances(maze, 0, 0, passageOpen);
  const routeSet = new Set(route.map((c) => cellKey(c.x, c.y)));
  const keyCandidates = shuffle(makeRng, deadEnds(maze).filter((c) => {
    const d = reachableLocked[c.y][c.x];
    return d !== -1 && d >= Math.floor(farthestDist * 0.45) && !(c.x === farthest.x && c.y === farthest.y);
  }));
  if (keyCandidates.length < doorEdges.length) {
    const extras = [];
    for (let y = 0; y < maze.rows; y += 1) {
      for (let x = 0; x < maze.cols; x += 1) {
        const d = reachableLocked[y][x];
        if (d !== -1 && d >= Math.floor(farthestDist * 0.45) && !routeSet.has(cellKey(x, y))) extras.push({ x, y, d });
      }
    }
    extras.sort((a, b) => b.d - a.d);
    for (const extra of extras) {
      if (keyCandidates.length >= doorEdges.length) break;
      if (!keyCandidates.some((c) => c.x === extra.x && c.y === extra.y)) keyCandidates.push({ x: extra.x, y: extra.y });
    }
  }
  const ends = keyCandidates;
  const used = new Set([cellKey(0, 0), cellKey(farthest.x, farthest.y)]);
  for (let i = 0; i < doorEdges.length; i += 1) {
    const spot = ends[i] || ends[ends.length - 1 - i];
    if (!spot) break;
    maze.keys.push({ x: spot.x, y: spot.y, color: doorEdges[i].color, taken: false });
    used.add(cellKey(spot.x, spot.y));
  }

  // Embers and oil: spread evenly across the distance range, so some are
  // found early and some only past the locked door — never all clustered
  // in the farthest corner, where a run would starve for the first minute.
  const freeCells = [];
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      if (!used.has(cellKey(x, y)) && fromStart[y][x] >= 4) freeCells.push({ x, y, d: fromStart[y][x] });
    }
  }
  shuffle(makeRng, freeCells);
  freeCells.sort((a, b) => b.d - a.d);
  const spreadPicks = (cells, n) => {
    const out = [];
    if (n <= 0 || cells.length === 0) return out;
    const step = cells.length / n;
    for (let i = 0; i < n; i += 1) {
      const cell = cells[Math.min(cells.length - 1, Math.floor(i * step + step / 2))];
      if (!out.some((c) => c.x === cell.x && c.y === cell.y)) out.push(cell);
    }
    return out;
  };
  const emberSpots = spreadPicks(freeCells, cfg.embers);
  for (const spot of emberSpots) {
    maze.embers.push({ x: spot.x, y: spot.y, taken: false });
    used.add(cellKey(spot.x, spot.y));
  }
  const oilSpots = spreadPicks(freeCells.filter((c) => !used.has(cellKey(c.x, c.y))), cfg.oilFlasks);
  for (const spot of oilSpots) {
    maze.oilFlasks.push({ x: spot.x, y: spot.y, taken: false });
    used.add(cellKey(spot.x, spot.y));
  }

  // Shades spawn far from the start, never on the player's first steps.
  const shadeSpots = shuffle(makeRng, freeCells.filter((c) => !used.has(cellKey(c.x, c.y)) && c.d >= Math.floor(farthestDist * 0.5)));
  for (let i = 0; i < cfg.shades && i < shadeSpots.length; i += 1) {
    maze.shadeSpawns.push({ x: shadeSpots[i].x, y: shadeSpots[i].y });
  }
  return maze;
}
