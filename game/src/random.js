// Seeded randomness for Emberlight Maze: one tiny generator, used everywhere
// a maze, a placement or a shade's whim needs a roll, so a seed replays the
// same maze exactly (screenshots and tests both depend on that).
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [0, n). */
export function rollInt(rng, n) {
  return Math.floor(rng() * n);
}

/** A new array with `arr` shuffled in place order, driven by `rng`. */
export function shuffle(rng, arr) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = rollInt(rng, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/** One element of `arr`, picked by `rng`. */
export function pick(rng, arr) {
  return arr[rollInt(rng, arr.length)];
}
