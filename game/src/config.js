// Emberlight Maze — tuning constants and the level ladder.
// One clear job: every number the rest of the game balances against lives here,
// so a level's difficulty can be read (and changed) in one place.
export const VIEW = {
  width: 1024,
  height: 640,
  mazeSize: 640,
  sidebarX: 640,
  sidebarWidth: 384,
};

export const LANTERN = {
  baseRadiusCells: 3.1,
  minRadiusCells: 1.3,
  drainPerSecond: 0.55,
  flaskRefill: 34,
  echoCost: 15,
  echoSeconds: 2.0,
  echoCooldownSeconds: 3.0,
};

export const PLAYER = {
  speedCellsPerSecond: 5.2,
  startLives: 3,
  shadeHitOilLoss: 18,
  invulnerableSeconds: 1.6,
};

export const SCORE = {
  ember: 50,
  oilFlask: 10,
  key: 100,
  shadeDodgeBonus: 0,
  timeBonusPerSecond: 10,
  oilBonusPerPoint: 2,
};

// One ladder rung per depth. Size grows, the dark gets hungrier, and the
// maze asks for more keys and more nerve. After the last rung the depths
// keep scaling forever (endless mode).
export const LEVELS = [
  { cols: 11, rows: 9, shades: 1, embers: 5, oilFlasks: 3, doors: 1, parSeconds: 75, drain: 0.45, shadeSpeed: 1.5, name: 'The First Dark' },
  { cols: 13, rows: 11, shades: 2, embers: 6, oilFlasks: 3, doors: 1, parSeconds: 100, drain: 0.5, shadeSpeed: 1.7, name: 'Whispering Halls' },
  { cols: 15, rows: 13, shades: 2, embers: 7, oilFlasks: 4, doors: 2, parSeconds: 130, drain: 0.55, shadeSpeed: 1.9, name: 'The Locked Garden' },
  { cols: 17, rows: 15, shades: 3, embers: 8, oilFlasks: 4, doors: 2, parSeconds: 165, drain: 0.6, shadeSpeed: 2.1, name: 'Ember Deep' },
  { cols: 19, rows: 17, shades: 4, embers: 9, oilFlasks: 4, doors: 2, parSeconds: 200, drain: 0.65, shadeSpeed: 2.3, name: 'The Hollow Heart' },
];

export function levelConfig(depth) {
  if (depth <= LEVELS.length) return { ...LEVELS[depth - 1], endless: false };
  const extra = depth - LEVELS.length;
  return {
    cols: Math.min(25, 19 + extra * 2),
    rows: Math.min(21, 17 + extra * 2),
    shades: Math.min(7, 4 + extra),
    embers: Math.min(12, 9 + extra),
    oilFlasks: 4,
    doors: 2,
    parSeconds: 200 + extra * 30,
    drain: Math.min(0.85, 0.65 + extra * 0.05),
    shadeSpeed: Math.min(3.0, 2.3 + extra * 0.15),
    name: `Endless Depth ${extra}`,
    endless: true,
  };
}

// Game screens. Lives in config so render.js and game.js can both read
// them without importing each other.
export const SCREEN = {
  TITLE: 'title',
  PLAY: 'play',
  PAUSED: 'paused',
  LEVEL_CLEAR: 'levelClear',
  GAME_OVER: 'gameOver',
  VICTORY: 'victory',
};

export const PALETTE = {
  page: '#0b0e1a',
  floor: '#232838',
  floorLit: '#3a4157',
  wall: '#12152a',
  wallEdge: '#4a5170',
  sidebar: '#10142a',
  sidebarLine: '#2a3050',
  text: '#e8e4d8',
  dimText: '#9aa0bd',
  gold: '#ffc94d',
  ember: '#ff7a2f',
  oil: '#4dd2ff',
  key: '#ffd94d',
  exit: '#7dffb0',
  shade: '#b678ff',
  player: '#ffe9b0',
  danger: '#ff5a6e',
  accent: '#ffb347',
};
