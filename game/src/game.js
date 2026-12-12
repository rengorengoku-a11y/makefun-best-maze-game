// Game state for Emberlight Maze — the rules, and nothing else.
// One clear job: own the run (screens, movement, lantern oil, keys and
// doors, shades, score, timer, levels) and answer the renderer with plain
// state. It never draws and never touches the DOM; input arrives as the
// Input class's vocabulary, clicks as coordinates.
import { LANTERN, PLAYER, SCORE, SCREEN, VIEW, levelConfig } from './config.js';
import { mulberry32 } from './random.js';
import { buildMaze, bfsDistances, bfsPath, cellKey, passageOpen, passageOpenWithKeys } from './maze.js';
import { sfx } from './audio.js';
import { ACTION } from './input.js';
import { hitTest, mazeOrigin } from './render.js';

export { SCREEN } from './config.js';

const HUNT_RADIUS = 4;
const HUNT_CHANCE = 0.5;

export class Game {
  constructor(seedBase) {
    this.seedBase = seedBase === undefined ? (Date.now() % 2147483647) : seedBase;
    this.screen = SCREEN.TITLE;
    this.depth = 1;
    this.score = 0;
    this.lives = PLAYER.startLives;
    this.bestScore = 0;
    this.totalTime = 0;
    this.totalSteps = 0;
    this.mapOpen = false;
    this.maze = null;
    this.cfg = null;
    this.player = null;
    this.shades = [];
    this.keysHeld = [];
    this.oil = 100;
    this.levelTime = 0;
    this.levelSteps = 0;
    this.levelScore = 0;
    this.echoUntil = 0;
    this.echoCooldownUntil = 0;
    this.invulnerableUntil = 0;
    this.particles = [];
    this.pathQueue = [];
    this.now = 0;
    this.shakeUntil = 0;
    this.clearStats = null;
    this.flashMessage = null;
    this.flashUntil = 0;
  }

  // ---- run / level setup -------------------------------------------------

  startRun() {
    this.depth = 1;
    this.score = 0;
    this.lives = PLAYER.startLives;
    this.totalTime = 0;
    this.totalSteps = 0;
    this.mapOpen = false;
    this.loadLevel(1);
    this.screen = SCREEN.PLAY;
    sfx.click();
  }

  loadLevel(depth) {
    this.depth = depth;
    this.cfg = levelConfig(depth);
    this.maze = buildMaze(this.cfg, this.seedBase + depth * 7919);
    // The game's own dice: shades and sparks draw from this seeded stream,
    // never from Math.random, so one seed replays one run exactly.
    this.rng = mulberry32((this.seedBase + depth * 104729) >>> 0);
    this.player = {
      cx: this.maze.start.x, cy: this.maze.start.y,
      px: this.maze.start.x, py: this.maze.start.y,
      tx: this.maze.start.x, ty: this.maze.start.y,
      moving: false, facing: { dx: 1, dy: 0 },
    };
    this.shades = this.maze.shadeSpawns.map((spawn) => ({
      cx: spawn.x, cy: spawn.y, px: spawn.x, py: spawn.y,
      tx: spawn.x, ty: spawn.y, moving: false,
      dir: { dx: 0, dy: 0 }, speed: this.cfg.shadeSpeed,
    }));
    this.keysHeld = [];
    this.oil = 100;
    this.levelTime = 0;
    this.levelSteps = 0;
    this.levelScore = 0;
    this.echoUntil = 0;
    this.echoCooldownUntil = 0;
    this.invulnerableUntil = 0;
    this.particles = [];
    this.pathQueue = [];
    this.explored = new Set([cellKey(0, 0)]);
    this.mapOpen = false;
    this.revealAroundPlayer();
  }

  // ---- per-frame update --------------------------------------------------

  update(dt, input) {
    this.now += dt;
    if (this.screen === SCREEN.TITLE) {
      this.updateTitle(input);
      return;
    }
    if (this.screen === SCREEN.PAUSED) {
      this.updatePaused(input);
      return;
    }
    if (this.screen === SCREEN.LEVEL_CLEAR || this.screen === SCREEN.GAME_OVER || this.screen === SCREEN.VICTORY) {
      this.updateEndScreen(input);
      return;
    }
    this.updatePlay(dt, input);
  }

  updateTitle(input) {
    for (const action of input.drainPressed()) {
      if (action === ACTION.CONFIRM) { this.startRun(); return; }
    }
    for (const click of input.drainClicks()) {
      const hit = hitTest(click, this.screen, this);
      if (hit === 'start') { this.startRun(); return; }
      if (hit === 'mute') sfx.click();
    }
  }

  updatePaused(input) {
    for (const action of input.drainPressed()) {
      if (action === ACTION.PAUSE || action === ACTION.CONFIRM) { this.screen = SCREEN.PLAY; return; }
      if (action === ACTION.RESTART) { this.startRun(); return; }
    }
    for (const click of input.drainClicks()) {
      const hit = hitTest(click, this.screen, this);
      if (hit === 'resume') { this.screen = SCREEN.PLAY; return; }
      if (hit === 'restart') { this.startRun(); return; }
    }
  }

  updateEndScreen(input) {
    for (const action of input.drainPressed()) {
      if (action === ACTION.CONFIRM) { this.confirmEndScreen(); return; }
      if (action === ACTION.RESTART) { this.startRun(); return; }
    }
    for (const click of input.drainClicks()) {
      const hit = hitTest(click, this.screen, this);
      if (hit === 'next' || hit === 'continue-endless' || hit === 'retry' || hit === 'restart') {
        this.confirmEndScreen();
        return;
      }
      if (hit === 'title') { this.screen = SCREEN.TITLE; return; }
    }
  }

  confirmEndScreen() {
    if (this.screen === SCREEN.LEVEL_CLEAR) {
      this.loadLevel(this.depth + 1);
      this.screen = SCREEN.PLAY;
    } else if (this.screen === SCREEN.VICTORY) {
      this.loadLevel(this.depth + 1);
      this.screen = SCREEN.PLAY;
    } else {
      this.startRun();
    }
  }

  updatePlay(dt, input) {
    const pressed = input.drainPressed();
    for (const action of pressed) {
      if (action === ACTION.PAUSE) { this.screen = SCREEN.PAUSED; return; }
      if (action === ACTION.MAP) { this.mapOpen = !this.mapOpen; sfx.click(); }
      if (action === ACTION.ECHO) this.tryEcho();
      if (action === ACTION.RESTART) { this.startRun(); return; }
      if (action === ACTION.MUTE) sfx.click();
    }
    for (const click of input.drainClicks()) {
      const hit = hitTest(click, this.screen, this);
      if (hit === 'pause') { this.screen = SCREEN.PAUSED; return; }
      if (hit === 'map') { this.mapOpen = !this.mapOpen; return; }
      if (hit === 'mute') { sfx.click(); return; }
      if (hit && hit.type === 'cell') { this.setClickPath(hit.x, hit.y); }
    }

    this.levelTime += dt;
    this.totalTime += dt;
    this.drainOil(dt);
    this.updatePlayer(dt, input);
    this.updateShades(dt);
    this.updateParticles(dt);
    this.revealAroundPlayer();
    if (this.oil <= 0) this.oil = 0;
  }

  // ---- lantern -----------------------------------------------------------

  lanternRadius() {
    const fraction = Math.max(0, this.oil / 100);
    const radius = LANTERN.minRadiusCells + (LANTERN.baseRadiusCells - LANTERN.minRadiusCells) * fraction;
    return this.now < this.echoUntil ? Math.max(radius, 12) : radius;
  }

  drainOil(dt) {
    this.oil -= this.cfg.drain * dt;
    if (this.oil < 0) this.oil = 0;
  }

  tryEcho() {
    if (this.now < this.echoCooldownUntil) { sfx.denied(); return; }
    if (this.oil <= LANTERN.echoCost) { sfx.denied(); this.flash('Not enough oil for an echo pulse!'); return; }
    this.oil -= LANTERN.echoCost;
    this.echoUntil = this.now + LANTERN.echoSeconds;
    this.echoCooldownUntil = this.now + LANTERN.echoCooldownSeconds;
    for (let y = 0; y < this.maze.rows; y += 1) {
      for (let x = 0; x < this.maze.cols; x += 1) this.explored.add(cellKey(x, y));
    }
    sfx.echo();
  }

  revealAroundPlayer() {
    const radius = this.lanternRadius();
    const px = this.player.px;
    const py = this.player.py;
    const r = Math.ceil(radius);
    for (let y = Math.max(0, Math.floor(py) - r); y <= Math.min(this.maze.rows - 1, Math.ceil(py) + r); y += 1) {
      for (let x = Math.max(0, Math.floor(px) - r); x <= Math.min(this.maze.cols - 1, Math.ceil(px) + r); x += 1) {
        const dx = (x + 0.5) - (px + 0.5);
        const dy = (y + 0.5) - (py + 0.5);
        if (Math.sqrt(dx * dx + dy * dy) <= radius + 0.5) this.explored.add(cellKey(x, y));
      }
    }
  }

  // ---- movement ----------------------------------------------------------

  setClickPath(x, y) {
    const origin = mazeOrigin(this.maze);
    const cx = Math.floor((x - origin.ox) / origin.tile);
    const cy = Math.floor((y - origin.oy) / origin.tile);
    if (cx < 0 || cy < 0 || cx >= this.maze.cols || cy >= this.maze.rows) return;
    if (!this.explored.has(cellKey(cx, cy))) { this.flash('Too dark to walk there — explore first!'); sfx.denied(); return; }
    const path = bfsPath(this.maze, this.player.cx, this.player.cy, cx, cy,
      (m, ax, ay, bx, by) => passageOpenWithKeys(m, this.keysHeld, ax, ay, bx, by));
    if (!path || path.length < 2) return;
    this.pathQueue = path.slice(1);
    sfx.click();
  }

  nextDirectionFromInput(input) {
    if (this.pathQueue.length > 0) {
      const next = this.pathQueue[0];
      return { dx: next.x - this.player.cx, dy: next.y - this.player.cy };
    }
    return input.heldDirection();
  }

  updatePlayer(dt, input) {
    const p = this.player;
    if (!p.moving) {
      const dir = this.nextDirectionFromInput(input);
      if (dir) {
        p.facing = dir;
        const nx = p.cx + dir.dx;
        const ny = p.cy + dir.dy;
        if (this.tryStep(nx, ny)) {
          p.tx = nx;
          p.ty = ny;
          p.moving = true;
          if (this.pathQueue.length > 0) this.pathQueue.shift();
        } else if (this.pathQueue.length > 0) {
          this.pathQueue = [];
        }
      }
      return;
    }
    const speed = PLAYER.speedCellsPerSecond * dt;
    const dx = p.tx - p.px;
    const dy = p.ty - p.py;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist <= speed) {
      p.px = p.tx;
      p.py = p.ty;
      p.cx = p.tx;
      p.cy = p.ty;
      p.moving = false;
      this.levelSteps += 1;
      this.totalSteps += 1;
      this.onArriveCell();
    } else {
      p.px += (dx / dist) * speed;
      p.py += (dy / dist) * speed;
    }
  }

  /** Can the player step into (nx, ny)? Unlocks a matching door on the way. */
  tryStep(nx, ny) {
    if (nx < 0 || ny < 0 || nx >= this.maze.cols || ny >= this.maze.rows) return false;
    const door = this.maze.doors.get(cellKey(this.player.cx, this.player.cy) + '>' + cellKey(nx, ny));
    if (door && door.locked) {
      const keyIndex = this.keysHeld.indexOf(door.color);
      if (keyIndex === -1) {
        // Throttled: holding against a locked door must not buzz every frame.
        if (this.now - (this.lastDeniedAt || -9) > 0.6) {
          this.lastDeniedAt = this.now;
          this.flash(`Locked — find the ${door.color} key!`);
          sfx.denied();
        }
        return false;
      }
      door.locked = false;
      this.keysHeld.splice(keyIndex, 1);
      this.flash(`The ${door.color} door swings open!`);
      sfx.unlock();
    }
    return passageOpen(this.maze, this.player.cx, this.player.cy, nx, ny);
  }

  onArriveCell() {
    const p = this.player;
    for (const ember of this.maze.embers) {
      if (!ember.taken && ember.x === p.cx && ember.y === p.cy) {
        ember.taken = true;
        this.score += SCORE.ember;
        this.levelScore += SCORE.ember;
        this.burst(p.cx, p.cy, '#ff7a2f', 10);
        sfx.pickup();
      }
    }
    for (const flask of this.maze.oilFlasks) {
      if (!flask.taken && flask.x === p.cx && flask.y === p.cy) {
        flask.taken = true;
        this.oil = Math.min(100, this.oil + LANTERN.flaskRefill);
        this.score += SCORE.oilFlask;
        this.levelScore += SCORE.oilFlask;
        this.burst(p.cx, p.cy, '#4dd2ff', 10);
        sfx.oil();
      }
    }
    for (const k of this.maze.keys) {
      if (!k.taken && k.x === p.cx && k.y === p.cy) {
        k.taken = true;
        this.keysHeld.push(k.color);
        this.score += SCORE.key;
        this.levelScore += SCORE.key;
        this.burst(p.cx, p.cy, '#ffd94d', 12);
        sfx.key();
        this.flash(`Found the ${k.color} key!`);
      }
    }
    if (p.cx === this.maze.exit.x && p.cy === this.maze.exit.y) {
      this.completeLevel();
    }
  }

  completeLevel() {
    const timeBonus = Math.max(0, Math.round((this.cfg.parSeconds - this.levelTime) * SCORE.timeBonusPerSecond));
    const oilBonus = Math.round(this.oil * SCORE.oilBonusPerPoint);
    const gained = timeBonus + oilBonus;
    this.score += gained;
    this.bestScore = Math.max(this.bestScore, this.score);
    this.clearStats = {
      depth: this.depth,
      levelTime: this.levelTime,
      levelSteps: this.levelSteps,
      embers: this.maze.embers.filter((e) => e.taken).length,
      embersTotal: this.maze.embers.length,
      timeBonus,
      oilBonus,
      gained,
      score: this.score,
      endless: this.cfg.endless,
    };
    this.burst(this.player.cx, this.player.cy, '#7dffb0', 24);
    if (this.depth >= 5 && !this.cfg.endless) {
      this.screen = SCREEN.VICTORY;
      sfx.victory();
    } else {
      this.screen = SCREEN.LEVEL_CLEAR;
      sfx.levelClear();
    }
  }

  // ---- shades ------------------------------------------------------------

  updateShades(dt) {
    const distToPlayer = bfsDistances(this.maze, this.player.cx, this.player.cy,
      (m, ax, ay, bx, by) => passageOpen(m, ax, ay, bx, by));
    for (const shade of this.shades) {
      if (!shade.moving) {
        const dir = this.pickShadeDirection(shade, distToPlayer);
        if (dir) {
          shade.dir = dir;
          shade.tx = shade.cx + dir.dx;
          shade.ty = shade.cy + dir.dy;
          shade.moving = true;
        }
        continue;
      }
      const speed = shade.speed * dt;
      const dx = shade.tx - shade.px;
      const dy = shade.ty - shade.py;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= speed) {
        shade.px = shade.tx;
        shade.py = shade.ty;
        shade.cx = shade.tx;
        shade.cy = shade.ty;
        shade.moving = false;
      } else {
        shade.px += (dx / dist) * speed;
        shade.py += (dy / dist) * speed;
      }
    }
    this.checkShadeHits();
  }

  pickShadeDirection(shade, distToPlayer) {
    const options = [];
    for (const dir of [{ dx: 0, dy: -1 }, { dx: 1, dy: 0 }, { dx: 0, dy: 1 }, { dx: -1, dy: 0 }]) {
      const nx = shade.cx + dir.dx;
      const ny = shade.cy + dir.dy;
      if (!passageOpen(this.maze, shade.cx, shade.cy, nx, ny)) continue;
      if (dir.dx === -shade.dir.dx && dir.dy === -shade.dir.dy && options.length > 0) continue;
      options.push({ dir, d: distToPlayer[ny][nx] });
    }
    if (options.length === 0) return null;
    const hunting = distToPlayer[shade.cy][shade.cx] >= 0 && distToPlayer[shade.cy][shade.cx] <= HUNT_RADIUS;
    if (hunting) {
      options.sort((a, b) => (a.d === -1 ? 999 : a.d) - (b.d === -1 ? 999 : b.d));
      if (this.rng() < HUNT_CHANCE) return options[0].dir;
    }
    return options[Math.floor(this.rng() * options.length)].dir;
  }

  checkShadeHits() {
    if (this.now < this.invulnerableUntil) return;
    for (const shade of this.shades) {
      const dx = shade.px - this.player.px;
      const dy = shade.py - this.player.py;
      if (Math.sqrt(dx * dx + dy * dy) < 0.55) {
        this.lives -= 1;
        this.oil = Math.max(0, this.oil - PLAYER.shadeHitOilLoss);
        this.invulnerableUntil = this.now + PLAYER.invulnerableSeconds;
        this.shakeUntil = this.now + 0.35;
        this.pathQueue = [];
        sfx.hurt();
        this.flash('A shade caught you! Back to the entrance.');
        this.burst(this.player.cx, this.player.cy, '#b678ff', 16);
        if (this.lives <= 0) {
          this.bestScore = Math.max(this.bestScore, this.score);
          this.screen = SCREEN.GAME_OVER;
          sfx.gameOver();
          return;
        }
        this.player.px = this.maze.start.x;
        this.player.py = this.maze.start.y;
        this.player.cx = this.maze.start.x;
        this.player.cy = this.maze.start.y;
        this.player.tx = this.maze.start.x;
        this.player.ty = this.maze.start.y;
        this.player.moving = false;
        return;
      }
    }
  }

  // ---- particles, messages ------------------------------------------------

  burst(cx, cy, color, count) {
    for (let i = 0; i < count; i += 1) {
      const angle = this.rng() * Math.PI * 2;
      const speed = 1 + this.rng() * 2.5;
      this.particles.push({
        x: cx + 0.5, y: cy + 0.5,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        life: 0.5 + this.rng() * 0.4, maxLife: 0.9, color,
      });
    }
  }

  updateParticles(dt) {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  flash(message) {
    this.flashMessage = message;
    this.flashUntil = this.now + 2.2;
  }

  // ---- facts the renderer and tests read ---------------------------------

  exploredCount() {
    return this.explored.size;
  }

  totalCells() {
    return this.maze.cols * this.maze.rows;
  }

  lanternFraction() {
    return Math.max(0, this.oil / 100);
  }

  isDark() {
    return this.oil <= 0;
  }
}
