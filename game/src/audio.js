// Synthesized sound for Emberlight Maze — no audio files, no network.
// One clear job: every blip, chime and fanfare the game plays, built from
// plain WebAudio oscillators, with a mute toggle the HUD and the M key share.
let ctx = null;
let muted = false;

export function isMuted() {
  return muted;
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

/** Lazily create the AudioContext on the first user gesture. */
export function ensureAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  } catch {
    ctx = null;
  }
  return ctx;
}

function tone(freq, seconds, type, volume, slideTo) {
  if (muted) return;
  const ac = ensureAudio();
  if (!ac) return;
  try {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    const now = ac.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + seconds);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + seconds + 0.02);
  } catch {
    // Sound is garnish: a failed note never stops the game.
  }
}

function chord(notes, seconds, type, volume) {
  for (const freq of notes) tone(freq, seconds, type, volume / notes.length);
}

export const sfx = {
  step() { tone(180, 0.05, 'triangle', 0.05); },
  pickup() { tone(880, 0.12, 'sine', 0.12, 1320); },
  oil() { tone(520, 0.18, 'sine', 0.12, 780); },
  key() { chord([523, 659, 784], 0.25, 'triangle', 0.14); },
  unlock() { chord([392, 523, 659], 0.3, 'triangle', 0.14); },
  echo() { tone(1200, 0.4, 'sine', 0.1, 300); },
  hurt() { tone(220, 0.35, 'sawtooth', 0.16, 70); },
  denied() { tone(140, 0.15, 'square', 0.08, 110); },
  click() { tone(660, 0.06, 'triangle', 0.08); },
  levelClear() { chord([523, 659, 784, 1047], 0.6, 'triangle', 0.16); },
  gameOver() { chord([392, 330, 262, 196], 0.9, 'sawtooth', 0.1); },
  victory() { chord([523, 659, 784, 1047, 1319], 1.0, 'triangle', 0.16); },
};
