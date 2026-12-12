// Rendering for Emberlight Maze — everything the player sees.
// One clear job: paint the maze, the lantern light, the HUD, the minimap and
// every screen from the game's plain state. It never changes state, and it
// owns the only layout math in the game, so hit-testing clicks uses the
// exact rects it draws (see hitTest and mazeOrigin).
import { PALETTE, SCREEN, VIEW } from './config.js';
import { cellKey } from './maze.js';

export function mazeOrigin(maze) {
  const tile = Math.floor(600 / Math.max(maze.cols, maze.rows));
  const w = tile * maze.cols;
  const h = tile * maze.rows;
  return { ox: Math.floor((VIEW.mazeSize - w) / 2), oy: Math.floor((VIEW.mazeSize - h) / 2), tile };
}

function buttonRect(x, y, w, h) {
  return { x, y, w, h };
}

export function sidebarButtons() {
  const y = VIEW.height - 52;
  return {
    pause: buttonRect(VIEW.sidebarX + 16, y, 104, 36),
    map: buttonRect(VIEW.sidebarX + 132, y, 104, 36),
    mute: buttonRect(VIEW.sidebarX + 248, y, 104, 36),
  };
}

function pointInRect(px, py, r) {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

/**
 * What a click at canvas coordinates (x, y) means, in the game's own words:
 * a button name, or { type: 'cell', x, y } for a click on the maze.
 */
export function hitTest(click, screen, game) {
  const { x, y } = click;
  if (screen === SCREEN.TITLE) {
    const start = buttonRect(VIEW.width / 2 - 170, 452, 340, 58);
    if (pointInRect(x, y, start)) return 'start';
    return null;
  }
  if (screen === SCREEN.PAUSED) {
    const resume = buttonRect(VIEW.width / 2 - 170, 300, 340, 54);
    const restart = buttonRect(VIEW.width / 2 - 170, 368, 340, 54);
    if (pointInRect(x, y, resume)) return 'resume';
    if (pointInRect(x, y, restart)) return 'restart';
    return null;
  }
  if (screen === SCREEN.LEVEL_CLEAR || screen === SCREEN.GAME_OVER || screen === SCREEN.VICTORY) {
    const main = buttonRect(VIEW.width / 2 - 170, 392, 340, 54);
    const title = buttonRect(VIEW.width / 2 - 170, 458, 340, 44);
    if (pointInRect(x, y, main)) {
      if (screen === SCREEN.LEVEL_CLEAR) return 'next';
      if (screen === SCREEN.VICTORY) return 'continue-endless';
      return 'retry';
    }
    if (pointInRect(x, y, title)) return 'title';
    return null;
  }
  if (screen === SCREEN.PLAY) {
    const buttons = sidebarButtons();
    if (pointInRect(x, y, buttons.pause)) return 'pause';
    if (pointInRect(x, y, buttons.map)) return 'map';
    if (pointInRect(x, y, buttons.mute)) return 'mute';
    if (x < VIEW.mazeSize) return { type: 'cell', x, y };
    return null;
  }
  return null;
}

// ---- frame ----------------------------------------------------------------

export function draw(ctx, game) {
  ctx.clearRect(0, 0, VIEW.width, VIEW.height);
  ctx.fillStyle = PALETTE.page;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  drawMaze(ctx, game);
  drawSidebar(ctx, game);
  if (game.screen === SCREEN.TITLE) drawTitle(ctx, game);
  if (game.screen === SCREEN.PAUSED) drawPaused(ctx, game);
  if (game.screen === SCREEN.LEVEL_CLEAR) drawLevelClear(ctx, game);
  if (game.screen === SCREEN.GAME_OVER) drawGameOver(ctx, game);
  if (game.screen === SCREEN.VICTORY) drawVictory(ctx, game);
  if (game.mapOpen && game.screen === SCREEN.PLAY) drawMapOverlay(ctx, game);
  drawFlash(ctx, game);
}

// ---- maze -----------------------------------------------------------------

function litDistance(game, cx, cy) {
  const dx = (cx + 0.5) - (game.player.px + 0.5);
  const dy = (cy + 0.5) - (game.player.py + 0.5);
  return Math.sqrt(dx * dx + dy * dy);
}

function drawMaze(ctx, game) {
  const maze = game.maze;
  if (!maze) return;
  const origin = mazeOrigin(maze);
  const { ox, oy, tile } = origin;
  const radius = game.lanternRadius();
  const shaking = game.now < game.shakeUntil;
  const shakeX = shaking ? (Math.random() - 0.5) * 6 : 0;
  const shakeY = shaking ? (Math.random() - 0.5) * 6 : 0;

  ctx.save();
  ctx.translate(shakeX, shakeY);
  ctx.fillStyle = '#05060f';
  ctx.fillRect(0, 0, VIEW.mazeSize, VIEW.mazeSize);

  // Floor: explored cells glow faintly, lit cells bright.
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      if (!game.explored.has(cellKey(x, y))) continue;
      const d = litDistance(game, x, y);
      const lit = d <= radius;
      ctx.fillStyle = lit ? PALETTE.floorLit : PALETTE.floor;
      ctx.fillRect(ox + x * tile, oy + y * tile, tile, tile);
      if ((x + y) % 2 === 0) {
        ctx.fillStyle = lit ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.015)';
        ctx.fillRect(ox + x * tile, oy + y * tile, tile, tile);
      }
    }
  }

  drawDoors(ctx, game, origin);
  drawExit(ctx, game, origin);
  drawItems(ctx, game, origin);
  drawShades(ctx, game, origin);
  drawPlayer(ctx, game, origin);
  drawParticles(ctx, game, origin);

  // Walls, drawn over the floor so corridors read instantly.
  ctx.lineCap = 'square';
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      if (!game.explored.has(cellKey(x, y))) continue;
      const px = ox + x * tile;
      const py = oy + y * tile;
      const walls = maze.walls[y][x];
      const lw = Math.max(3, Math.floor(tile * 0.16));
      ctx.strokeStyle = PALETTE.wall;
      ctx.lineWidth = lw;
      ctx.beginPath();
      if (walls & 1) { ctx.moveTo(px, py); ctx.lineTo(px + tile, py); }
      if (walls & 2) { ctx.moveTo(px + tile, py); ctx.lineTo(px + tile, py + tile); }
      if (walls & 4) { ctx.moveTo(px, py + tile); ctx.lineTo(px + tile, py + tile); }
      if (walls & 8) { ctx.moveTo(px, py); ctx.lineTo(px, py + tile); }
      ctx.stroke();
      ctx.strokeStyle = PALETTE.wallEdge;
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (walls & 1) { ctx.moveTo(px, py + 1); ctx.lineTo(px + tile, py + 1); }
      if (walls & 8) { ctx.moveTo(px + 1, py); ctx.lineTo(px + 1, py + tile); }
      ctx.stroke();
    }
  }

  // The dark: everything beyond the lantern dims to almost nothing, so the
  // map you have already walked stays faintly visible and the rest is night.
  ctx.fillStyle = 'rgba(4,6,16,0.45)';
  ctx.fillRect(0, 0, VIEW.mazeSize, VIEW.mazeSize);
  const px = ox + (game.player.px + 0.5) * tile;
  const py = oy + (game.player.py + 0.5) * tile;
  const lightR = radius * tile;
  const dark = ctx.createRadialGradient(px, py, lightR * 0.25, px, py, lightR * 1.35);
  dark.addColorStop(0, 'rgba(4,6,16,0)');
  dark.addColorStop(0.55, 'rgba(4,6,16,0.25)');
  dark.addColorStop(1, 'rgba(4,6,16,0.96)');
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, VIEW.mazeSize, VIEW.mazeSize);

  // Warm lantern glow around the bearer.
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(px, py, 0, px, py, lightR * 0.9);
  glow.addColorStop(0, 'rgba(255,190,90,0.20)');
  glow.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(px - lightR, py - lightR, lightR * 2, lightR * 2);
  ctx.globalCompositeOperation = 'source-over';
  ctx.restore();

  // Frame around the maze.
  ctx.strokeStyle = PALETTE.sidebarLine;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, VIEW.mazeSize - 2, VIEW.mazeSize - 2);
}

function drawDoors(ctx, game, origin) {
  const { ox, oy, tile } = origin;
  const seen = new Set();
  for (const door of game.maze.doors.values()) {
    const id = `${door.a.x},${door.a.y}-${door.b.x},${door.b.y}`;
    const id2 = `${door.b.x},${door.b.y}-${door.a.x},${door.a.y}`;
    if (seen.has(id) || seen.has(id2)) continue;
    seen.add(id);
    const explored = game.explored.has(cellKey(door.a.x, door.a.y)) || game.explored.has(cellKey(door.b.x, door.b.y));
    if (!explored) continue;
    const vertical = door.a.x === door.b.x;
    const mx = vertical ? door.a.x : Math.min(door.a.x, door.b.x) + 1;
    const my = vertical ? Math.min(door.a.y, door.b.y) + 1 : door.a.y;
    const cx = ox + mx * tile;
    const cy = oy + my * tile;
    ctx.save();
    ctx.translate(cx, cy);
    if (!vertical) ctx.rotate(Math.PI / 2);
    const color = door.color === 'gold' ? PALETTE.key : '#4dd2ff';
    if (door.locked) {
      ctx.fillStyle = color;
      ctx.fillRect(-tile * 0.08, -tile * 0.5, tile * 0.16, tile);
      ctx.fillStyle = '#3a2f10';
      ctx.beginPath();
      ctx.arc(0, 0, tile * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, 0, tile * 0.05, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-tile * 0.1, -tile * 0.5);
      ctx.lineTo(-tile * 0.1, tile * 0.5);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
}

function drawExit(ctx, game, origin) {
  const { ox, oy, tile } = origin;
  const ex = game.maze.exit;
  if (!game.explored.has(cellKey(ex.x, ex.y))) return;
  const cx = ox + (ex.x + 0.5) * tile;
  const cy = oy + (ex.y + 0.5) * tile;
  const pulse = 0.75 + 0.25 * Math.sin(game.now * 3);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, tile * 1.1 * pulse);
  glow.addColorStop(0, 'rgba(125,255,176,0.55)');
  glow.addColorStop(1, 'rgba(125,255,176,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - tile * 1.2, cy - tile * 1.2, tile * 2.4, tile * 2.4);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = PALETTE.exit;
  ctx.beginPath();
  ctx.arc(cx, cy, tile * 0.26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0b3d22';
  ctx.beginPath();
  ctx.arc(cx, cy, tile * 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = PALETTE.exit;
  ctx.font = `bold ${Math.max(11, Math.floor(tile * 0.3))}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('EXIT', cx, cy - tile * 0.42);
}

function drawItems(ctx, game, origin) {
  const { ox, oy, tile } = origin;
  const drawAt = (x, y) => ({ cx: ox + (x + 0.5) * tile, cy: oy + (y + 0.5) * tile });
  for (const ember of game.maze.embers) {
    if (ember.taken || !game.explored.has(cellKey(ember.x, ember.y))) continue;
    const { cx, cy } = drawAt(ember.x, ember.y);
    const lit = litDistance(game, ember.x, ember.y) <= game.lanternRadius();
    ctx.globalAlpha = lit ? 1 : 0.45;
    ctx.fillStyle = PALETTE.ember;
    const r = tile * 0.16;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r, cy);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  for (const flask of game.maze.oilFlasks) {
    if (flask.taken || !game.explored.has(cellKey(flask.x, flask.y))) continue;
    const { cx, cy } = drawAt(flask.x, flask.y);
    const lit = litDistance(game, flask.x, flask.y) <= game.lanternRadius();
    ctx.globalAlpha = lit ? 1 : 0.45;
    ctx.fillStyle = PALETTE.oil;
    ctx.fillRect(cx - tile * 0.09, cy - tile * 0.16, tile * 0.18, tile * 0.32);
    ctx.fillRect(cx - tile * 0.05, cy - tile * 0.24, tile * 0.1, tile * 0.09);
    ctx.globalAlpha = 1;
  }
  for (const key of game.maze.keys) {
    if (key.taken || !game.explored.has(cellKey(key.x, key.y))) continue;
    const { cx, cy } = drawAt(key.x, key.y);
    const lit = litDistance(game, key.x, key.y) <= game.lanternRadius();
    ctx.globalAlpha = lit ? 1 : 0.45;
    ctx.fillStyle = key.color === 'gold' ? PALETTE.key : '#4dd2ff';
    ctx.beginPath();
    ctx.arc(cx - tile * 0.08, cy, tile * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(cx + tile * 0.02, cy - tile * 0.04, tile * 0.22, tile * 0.08);
    ctx.fillRect(cx + tile * 0.16, cy + tile * 0.04, tile * 0.05, tile * 0.1);
    ctx.globalAlpha = 1;
  }
}

function drawShades(ctx, game, origin) {
  const { ox, oy, tile } = origin;
  for (const shade of game.shades) {
    if (!game.explored.has(cellKey(shade.cx, shade.cy))) continue;
    const lit = litDistance(game, shade.cx, shade.cy) <= game.lanternRadius() + 1;
    if (!lit) continue;
    const cx = ox + (shade.px + 0.5) * tile;
    const cy = oy + (shade.py + 0.5) * tile;
    const r = tile * 0.3;
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = PALETTE.shade;
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.2, r, Math.PI, 0);
    ctx.lineTo(cx + r, cy + r * 0.7);
    ctx.lineTo(cx + r * 0.4, cy + r * 0.35);
    ctx.lineTo(cx, cy + r * 0.7);
    ctx.lineTo(cx - r * 0.4, cy + r * 0.35);
    ctx.lineTo(cx - r, cy + r * 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(cx - r * 0.35, cy - r * 0.25, r * 0.14, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.35, cy - r * 0.25, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawPlayer(ctx, game, origin) {
  const { ox, oy, tile } = origin;
  const p = game.player;
  const cx = ox + (p.px + 0.5) * tile;
  const cy = oy + (p.py + 0.5) * tile;
  const blink = game.now < game.invulnerableUntil && Math.floor(game.now * 12) % 2 === 0;
  ctx.save();
  if (blink) ctx.globalAlpha = 0.35;
  const r = tile * 0.3;
  ctx.fillStyle = '#8a6a3b';
  ctx.beginPath();
  ctx.arc(cx, cy + r * 0.15, r * 1.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.player;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3a2c14';
  ctx.beginPath();
  ctx.arc(cx - r * 0.35, cy - r * 0.1, r * 0.12, 0, Math.PI * 2);
  ctx.arc(cx + r * 0.35, cy - r * 0.1, r * 0.12, 0, Math.PI * 2);
  ctx.fill();
  // The lantern: a bright dot held out in front, the reason anything is seen.
  const lx = cx + p.facing.dx * r * 1.15;
  const ly = cy + p.facing.dy * r * 1.15;
  ctx.fillStyle = '#ffd76a';
  ctx.beginPath();
  ctx.arc(lx, ly, r * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawParticles(ctx, game, origin) {
  const { ox, oy, tile } = origin;
  for (const p of game.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillRect(ox + p.x * tile - 2, oy + p.y * tile - 2, 4, 4);
  }
  ctx.globalAlpha = 1;
}

// ---- sidebar ----------------------------------------------------------------

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  const tenths = Math.floor((seconds - total) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${tenths}`;
}

function drawSidebar(ctx, game) {
  const x = VIEW.sidebarX;
  ctx.fillStyle = PALETTE.sidebar;
  ctx.fillRect(x, 0, VIEW.sidebarWidth, VIEW.height);
  ctx.fillStyle = PALETTE.sidebarLine;
  ctx.fillRect(x, 0, 2, VIEW.height);
  const pad = 20;
  let y = 26;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.accent;
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('EMBERLIGHT MAZE', x + pad, y);
  y += 26;
  ctx.fillStyle = PALETTE.dimText;
  ctx.font = '15px system-ui, sans-serif';
  const levelName = game.cfg ? `${game.cfg.name}  ·  Depth ${game.depth}` : 'The First Dark';
  ctx.fillText(levelName, x + pad, y);

  y += 44;
  ctx.fillStyle = PALETTE.dimText;
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('TIME', x + pad, y);
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 30px system-ui, monospace';
  ctx.fillText(formatTime(game.levelTime), x + pad, y + 32);

  ctx.fillStyle = PALETTE.dimText;
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('SCORE', x + pad + 190, y);
  ctx.fillStyle = PALETTE.gold;
  ctx.font = 'bold 30px system-ui, monospace';
  ctx.fillText(String(game.score), x + pad + 190, y + 32);

  y += 66;
  ctx.fillStyle = PALETTE.dimText;
  ctx.font = '15px system-ui, sans-serif';
  const embersGot = game.maze ? game.maze.embers.filter((e) => e.taken).length : 0;
  const embersTotal = game.maze ? game.maze.embers.length : 0;
  ctx.fillText(`Embers  ${embersGot}/${embersTotal}    Steps  ${game.levelSteps}`, x + pad, y);
  y += 24;
  ctx.fillStyle = game.lives <= 1 ? PALETTE.danger : PALETTE.dimText;
  ctx.fillText('Lives  ' + '♥'.repeat(Math.max(0, game.lives)) + '♡'.repeat(Math.max(0, 3 - game.lives)), x + pad, y);

  // Oil gauge.
  y += 34;
  ctx.fillStyle = PALETTE.dimText;
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText(game.isDark() ? 'OIL — EMPTY! FIND A FLASK!' : 'LANTERN OIL', x + pad, y);
  y += 8;
  ctx.fillStyle = '#1c2340';
  ctx.fillRect(x + pad, y, VIEW.sidebarWidth - pad * 2, 16);
  const oilW = (VIEW.sidebarWidth - pad * 2) * game.lanternFraction();
  ctx.fillStyle = game.oil < 25 ? PALETTE.danger : PALETTE.oil;
  ctx.fillRect(x + pad, y, oilW, 16);
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${Math.round(game.oil)}%`, x + pad + (VIEW.sidebarWidth - pad * 2) / 2, y + 12);
  ctx.textAlign = 'left';

  // Keys held.
  y += 40;
  ctx.fillStyle = PALETTE.dimText;
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('Keys:  ' + (game.keysHeld.length === 0 ? '— none yet —' : game.keysHeld.map((k) => (k === 'gold' ? '🗝 gold' : '🗝 teal')).join('   ')), x + pad, y);

  // Exit compass: which way is the way out, while it is still undiscovered.
  y += 28;
  if (game.maze) {
    const discovered = game.explored.has(cellKey(game.maze.exit.x, game.maze.exit.y));
    if (discovered) {
      ctx.fillStyle = PALETTE.exit;
      ctx.fillText('Exit found — follow the green glow!', x + pad, y);
    } else {
      const dx = game.maze.exit.x - game.player.cx;
      const dy = game.maze.exit.y - game.player.cy;
      const arrow = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? '→' : '←') : (dy > 0 ? '↓' : '↑');
      ctx.fillStyle = PALETTE.exit;
      ctx.fillText(`Exit compass:  ${arrow}  somewhere that way…`, x + pad, y);
    }
  }

  // Minimap: the map that fills as you go.
  y += 22;
  ctx.fillStyle = PALETTE.dimText;
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText(`MAP — ${game.exploredCount()} of ${game.totalCells()} cells charted`, x + pad, y);
  y += 8;
  drawMinimap(ctx, game, x + pad, y, VIEW.sidebarWidth - pad * 2, 148);

  // Buttons.
  const buttons = sidebarButtons();
  drawButton(ctx, buttons.pause, game.screen === SCREEN.PAUSED ? 'Resume' : 'Pause');
  drawButton(ctx, buttons.map, game.mapOpen ? 'Hide map' : 'Full map');
  drawButton(ctx, buttons.mute, 'Sound');

  // Controls hint.
  ctx.fillStyle = PALETTE.dimText;
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('Move: WASD / arrows · click a lit cell to walk there', x + pad, VIEW.height - 66);
  ctx.fillText('Space: echo pulse (reveals all, costs oil) · M: map', x + pad, VIEW.height - 48);
}

function drawMinimap(ctx, game, x, y, w, h) {
  ctx.fillStyle = '#05060f';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = PALETTE.sidebarLine;
  ctx.strokeRect(x, y, w, h);
  if (!game.maze) return;
  const maze = game.maze;
  const cell = Math.min(w / maze.cols, h / maze.rows);
  const mw = cell * maze.cols;
  const mh = cell * maze.rows;
  const ox = x + (w - mw) / 2;
  const oy = y + (h - mh) / 2;
  for (let cy = 0; cy < maze.rows; cy += 1) {
    for (let cx = 0; cx < maze.cols; cx += 1) {
      if (!game.explored.has(cellKey(cx, cy))) continue;
      ctx.fillStyle = '#3a4157';
      ctx.fillRect(ox + cx * cell, oy + cy * cell, Math.ceil(cell), Math.ceil(cell));
    }
  }
  if (game.explored.has(cellKey(maze.exit.x, maze.exit.y))) {
    ctx.fillStyle = PALETTE.exit;
    ctx.fillRect(ox + maze.exit.x * cell, oy + maze.exit.y * cell, Math.ceil(cell), Math.ceil(cell));
  }
  ctx.fillStyle = PALETTE.gold;
  ctx.beginPath();
  ctx.arc(ox + (game.player.px + 0.5) * cell, oy + (game.player.py + 0.5) * cell, Math.max(3, cell * 0.45), 0, Math.PI * 2);
  ctx.fill();
}

function drawButton(ctx, rect, label) {
  ctx.fillStyle = '#232a4a';
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.strokeStyle = PALETTE.sidebarLine;
  ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 5);
  ctx.textAlign = 'left';
}

// ---- screens ----------------------------------------------------------------

function dimOverlay(ctx, alpha) {
  ctx.fillStyle = `rgba(5,6,15,${alpha})`;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(13,17,38,0.94)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = PALETTE.accent;
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
}

function drawTitle(ctx, game) {
  dimOverlay(ctx, 0.55);
  const cx = VIEW.width / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.gold;
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText('EMBERLIGHT', cx, 170);
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText('MAZE', cx, 240);
  ctx.fillStyle = PALETTE.accent;
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('One lantern. One maze. Find the key, open the door, reach the gate', cx, 292);
  ctx.fillText('before your oil runs out — and mind the shades in the dark.', cx, 320);
  ctx.fillStyle = PALETTE.dimText;
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('WASD / arrows to move · click a lit cell to walk there · Space: echo pulse', cx, 372);
  ctx.fillText('M: full map · P: pause · every maze is generated fresh, every run is timed', cx, 396);
  const start = buttonRect(cx - 170, 452, 340, 58);
  drawButton(ctx, start, 'ENTER THE MAZE');
  ctx.fillStyle = PALETTE.dimText;
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText('or press Enter', cx, 540);
  ctx.textAlign = 'left';
}

function drawPaused(ctx, game) {
  dimOverlay(ctx, 0.6);
  const cx = VIEW.width / 2;
  panel(ctx, cx - 240, 220, 480, 260);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 36px system-ui, sans-serif';
  ctx.fillText('PAUSED', cx, 276);
  ctx.fillStyle = PALETTE.dimText;
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('The lantern waits. The shades do not.', cx, 306);
  drawButton(ctx, buttonRect(cx - 170, 330, 340, 54), 'RESUME');
  drawButton(ctx, buttonRect(cx - 170, 398, 340, 54), 'RESTART RUN');
  ctx.textAlign = 'left';
}

function drawLevelClear(ctx, game) {
  const s = game.clearStats;
  dimOverlay(ctx, 0.6);
  const cx = VIEW.width / 2;
  panel(ctx, cx - 260, 130, 520, 330);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.exit;
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.fillText('LEVEL CLEAR!', cx, 190);
  ctx.fillStyle = PALETTE.text;
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText(`Depth ${s.depth} — ${game.cfg ? game.cfg.name : ''} escaped in ${formatTime(s.levelTime)}`, cx, 228);
  ctx.fillStyle = PALETTE.dimText;
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillText(`Embers ${s.embers}/${s.embersTotal}   ·   Steps ${s.levelSteps}`, cx, 262);
  ctx.fillText(`Time bonus +${s.timeBonus}   ·   Oil bonus +${s.oilBonus}`, cx, 292);
  ctx.fillStyle = PALETTE.gold;
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(`Score  ${s.score}`, cx, 330);
  drawButton(ctx, buttonRect(cx - 170, 360, 340, 54), 'NEXT LEVEL →');
  drawButton(ctx, buttonRect(cx - 170, 424, 340, 44), 'Back to title');
  ctx.textAlign = 'left';
}

function drawGameOver(ctx, game) {
  dimOverlay(ctx, 0.65);
  const cx = VIEW.width / 2;
  panel(ctx, cx - 260, 150, 520, 320);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.danger;
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.fillText('THE DARK WINS', cx, 210);
  ctx.fillStyle = PALETTE.text;
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText(`The shades caught you on depth ${game.depth}.`, cx, 248);
  ctx.fillStyle = PALETTE.dimText;
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillText(`Score ${game.score}   ·   Time ${formatTime(game.totalTime)}   ·   Steps ${game.totalSteps}`, cx, 282);
  ctx.fillText(`Best this session: ${game.bestScore}`, cx, 312);
  drawButton(ctx, buttonRect(cx - 170, 342, 340, 54), 'TRY AGAIN');
  drawButton(ctx, buttonRect(cx - 170, 408, 340, 44), 'Back to title');
  ctx.textAlign = 'left';
}

function drawVictory(ctx, game) {
  const s = game.clearStats;
  dimOverlay(ctx, 0.6);
  const cx = VIEW.width / 2;
  panel(ctx, cx - 280, 120, 560, 350);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.gold;
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.fillText('YOU ESCAPED!', cx, 180);
  ctx.fillStyle = PALETTE.text;
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText('All five depths of the Emberlight Maze, cleared.', cx, 218);
  ctx.fillStyle = PALETTE.dimText;
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillText(`Final score ${s.score}   ·   Time ${formatTime(game.totalTime)}`, cx, 252);
  ctx.fillText('The depths below have no end — only darker mazes.', cx, 282);
  drawButton(ctx, buttonRect(cx - 170, 312, 340, 54), 'KEEP GOING — ENDLESS');
  drawButton(ctx, buttonRect(cx - 170, 378, 340, 44), 'Back to title');
  ctx.textAlign = 'left';
}

function drawMapOverlay(ctx, game) {
  dimOverlay(ctx, 0.82);
  const maze = game.maze;
  const cx = VIEW.width / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText('THE CHARTED MAP', cx, 56);
  ctx.fillStyle = PALETTE.dimText;
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText(`${game.exploredCount()} of ${game.totalCells()} cells charted — the map fills as you walk`, cx, 84);
  const cell = Math.floor(Math.min(560 / maze.cols, 460 / maze.rows));
  const mw = cell * maze.cols;
  const mh = cell * maze.rows;
  const ox = Math.floor((VIEW.width - mw) / 2);
  const oy = 110;
  ctx.fillStyle = '#05060f';
  ctx.fillRect(ox - 8, oy - 8, mw + 16, mh + 16);
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      if (!game.explored.has(cellKey(x, y))) continue;
      ctx.fillStyle = '#4a5170';
      ctx.fillRect(ox + x * cell, oy + y * cell, cell - 1, cell - 1);
    }
  }
  ctx.fillStyle = PALETTE.exit;
  ctx.fillRect(ox + maze.exit.x * cell, oy + maze.exit.y * cell, cell - 1, cell - 1);
  ctx.fillStyle = PALETTE.gold;
  ctx.beginPath();
  ctx.arc(ox + (game.player.px + 0.5) * cell, oy + (game.player.py + 0.5) * cell, Math.max(5, cell * 0.45), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.dimText;
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('gold dot: you   ·   green cell: the exit   ·   press M or click Map to close', cx, oy + mh + 32);
  ctx.textAlign = 'left';
}

function drawFlash(ctx, game) {
  if (!game.flashMessage || game.now > game.flashUntil) return;
  const alpha = Math.min(1, (game.flashUntil - game.now) / 0.6);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = 'bold 17px system-ui, sans-serif';
  const w = ctx.measureText(game.flashMessage).width + 36;
  const x = (VIEW.width - w) / 2;
  const y = VIEW.height - 34;
  ctx.fillStyle = 'rgba(13,17,38,0.92)';
  ctx.fillRect(x, y, w, 30);
  ctx.strokeStyle = PALETTE.accent;
  ctx.strokeRect(x, y, w, 30);
  ctx.fillStyle = PALETTE.text;
  ctx.textAlign = 'center';
  ctx.fillText(game.flashMessage, VIEW.width / 2, y + 20);
  ctx.restore();
  ctx.textAlign = 'left';
}
