// Bootstrap for Emberlight Maze: wire the canvas, the input and the game
// together, run the frame loop, and stage a deterministic screenshot scene
// when the page is opened with ?shot=cover|play|map|win.
// Any uncaught error or failed resource is recorded on window.__errors so a
// headless run can prove the game starts clean.
import { VIEW } from './config.js';
import { Game } from './game.js';
import { Input } from './input.js';
import { draw } from './render.js';
import { stageShot } from './shots.js';
import { ensureAudio } from './audio.js';

window.__errors = [];
window.addEventListener('error', (event) => {
  window.__errors.push(String(event.message || event.error || 'unknown error'));
});
window.addEventListener('unhandledrejection', (event) => {
  window.__errors.push('unhandled rejection: ' + String(event.reason || 'unknown'));
});

const canvas = document.getElementById('game');
canvas.width = VIEW.width;
canvas.height = VIEW.height;
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = params.get('seed');
const seed = seedParam === null ? undefined : Number(seedParam);

const game = new Game(seed);
const input = new Input(canvas);
window.__game = game;

function reportErrors() {
  const el = document.getElementById('error-report');
  if (el) el.textContent = JSON.stringify(window.__errors);
}

if (shot) {
  // Screenshot mode: stage the scene, draw exactly one frame, and stop.
  // The frame is the game itself, played forward by its own rules.
  game.loadLevel(1);
  stageShot(shot, game);
  draw(ctx, game);
  reportErrors();
  window.__shotReady = true;
} else {
  game.loadLevel(1);
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    game.update(dt, input);
    draw(ctx, game);
    reportErrors();
    requestAnimationFrame(frame);
  }
  // The first gesture wakes the synth; sound never blocks the first frame.
  window.addEventListener('pointerdown', () => ensureAudio(), { once: true });
  window.addEventListener('keydown', () => ensureAudio(), { once: true });
  requestAnimationFrame(frame);
  window.__shotReady = true;
}
