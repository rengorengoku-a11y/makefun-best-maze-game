// Emberlight Maze — the hand-in program (Node 22, standard library only).
// It copies this repository's game/ and screenshots/ to /output and writes
// /output/dossier.json with the kit's vendored buildDossier, so the gate can
// check the game, its screenshots and the dossier byte for byte. The program
// runs twice in the grader and both runs must write the same bytes, so it
// does nothing time- or order-dependent: the same files in, the same bytes out.
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//   (then compare two runs: run it twice into two directories and diff -r)

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The gate's own caps, as the kit states them: the dossier text is capped
// at 160 KiB, screenshots at 4 files of 256 KiB, game/ at 993 entries and
// 48 MiB, every game path at 1,000 bytes, index.html at 1 MiB.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(refusalReport(out, caps, err));
  process.exitCode = 1;
}

/**
 * Every reason buildDossier would refuse this entry, one line each, found by
 * walking the output the same way the dossier builder does: game/ plain
 * files within its caps with a small index.html, screenshots/ holding 3 or 4
 * real PNG/JPEG images within theirs. buildDossier stops at its first
 * refusal; this lists them all, so a local run shows everything to fix.
 */
function refusalReport(dir: string, caps: DossierCaps, err: Error): string {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');

  const walk = (root: string, rel: string, entries: { path: string; bytes: number; isDir: boolean; isLink: boolean }[]) => {
    let listing;
    try {
      listing = readdirSync(join(root, rel), { withFileTypes: true });
    } catch {
      found.push(`dossier: ${root}/${rel} cannot be read`);
      return;
    }
    for (const entry of listing) {
      const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
      const st = lstatSync(join(root, path));
      entries.push({ path, bytes: st.size, isDir: st.isDirectory(), isLink: st.isSymbolicLink() });
      if (st.isDirectory()) walk(root, path, entries);
    }
  };

  const gameEntries: { path: string; bytes: number; isDir: boolean; isLink: boolean }[] = [];
  walk(join(dir, 'game'), '', gameEntries);
  const gameFiles = gameEntries.filter((e) => !e.isDir);
  if (gameEntries.length === 0) found.push('dossier: game/ is missing or empty');
  if (gameEntries.length > caps.game_max_files) found.push(`dossier cap: game/ has ${n(gameEntries.length)} entries (max ${n(caps.game_max_files)})`);
  const gameBytes = gameFiles.reduce((sum, f) => sum + f.bytes, 0);
  if (gameBytes > caps.game_max_bytes) found.push(`dossier cap: game/ is ${n(gameBytes)} bytes (max ${n(caps.game_max_bytes)})`);
  for (const e of gameEntries) {
    if (e.isLink) found.push(`dossier: game/${e.path} is a symbolic link (game/ holds plain files only)`);
    if (Buffer.byteLength(e.path) > GAME_PATH_MAX_BYTES) found.push(`dossier cap: game/${e.path} is over ${n(GAME_PATH_MAX_BYTES)} bytes as a path`);
  }
  const index = gameFiles.find((f) => f.path === 'index.html');
  if (!index) found.push('dossier: game/index.html is missing');
  else if (index.bytes > INDEX_HTML_MAX_BYTES) found.push(`dossier cap: game/index.html is ${n(index.bytes)} bytes (max ${n(INDEX_HTML_MAX_BYTES)})`);

  const shotsDir = join(dir, 'screenshots');
  let shots: string[] = [];
  try {
    shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
  } catch {
    found.push('dossier: screenshots/ is missing or cannot be read');
  }
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (shots.length < 3) found.push(`dossier: screenshots/ holds ${shots.length} images (at least 3)`);
  if (shots.length > maxShots) found.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max ${n(maxShots)})`);
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const name of shots) {
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    }
    const bytes = lstatSync(join(shotsDir, name)).size;
    if (bytes > maxShotBytes) found.push(`dossier cap: screenshots/${name} is ${n(bytes)} bytes (max ${n(maxShotBytes)})`);
    const head = readFileSync(join(shotsDir, name)).subarray(0, 8);
    if (!head.equals(pngMagic) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
      found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG`);
    }
  }

  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
