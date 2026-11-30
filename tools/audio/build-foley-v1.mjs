/* Foley v1: renders every option in tools/audio/foley/designs.mjs for the
 * hooks that were silent until 2026-11-26, levelled against the approved pad,
 * plus in-context reels (with the pad, a drag, a combo run, the win card).
 *
 *   node tools/audio/build-foley-v1.mjs          (needs ffmpeg on PATH)
 *   node tools/audio/build-foley-v1.mjs --ship   (also writes the game's files)
 *
 * Writes tools/audio/foley-v1/: <hook>-<option>[-<context>].mp3,
 * report.json (length, peak and loudness against the pad, per file) and
 * auditions.html, the page to listen and pick on (every clip embedded).
 * With --ship, the picked options (designs.mjs PICKS) also go to
 * public/sfx/foley/<hook>[-n].mp3, the files src/feedback.js plays.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SR, layer, scale, peak, db, shortLoudness, trimTail } from './foley/dsp.mjs';
import { HOOKS, PICKS, REGION_STEPS } from './foley/designs.mjs';
import { auditionPage } from './foley/page.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'foley-v1');
const PUBLIC = join(HERE, '../../public/sfx');
const SHIP = process.argv.includes('--ship');
const SHIP_DIR = join(PUBLIC, 'foley');
const PEAK_CAP = 0.89;
// the fanfare plays through sample()'s default level and the master bus
const WIN_GAIN = 0.85 * 0.82;
const FLIGHT_MS = 460 + 150 + 260 + 150; // Game.jsx: LEG_IN + HOVER + LEG_OVER + HOVER
const WIN = { land: 0.46, star: 0.82, gap: 0.16 }; // Game.jsx WIN_BEATS

function decode(file) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', String(SR), 'pipe:1'], { maxBuffer: 1 << 28 });
  return new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4).slice();
}

function encode(x, file) {
  const pcm = Buffer.from(x.buffer, x.byteOffset, x.byteLength);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', 'pipe:0',
    '-c:a', 'libmp3lame', '-b:a', '192k', file], { input: pcm });
}

mkdirSync(OUT, { recursive: true });
const pad = decode(join(PUBLIC, 'approved/pad-placement-v3.mp3'));
const win = scale(decode(join(PUBLIC, 'royal/drum-led-fanfare-v1.mp3')), WIN_GAIN);
const PAD_LOUD = shortLoudness(pad);

const report = { padLoudness: +PAD_LOUD.toFixed(2), files: {} };
const files = {};
// a single cue rings out for at most MAX_S, its last FADE_S eased away;
// reels (several cues, or the fanfare) keep their length
const MAX_S = 1.3, FADE_S = 0.45;
function limit(x) {
  const end = Math.round(MAX_S * SR);
  if (x.length <= end) return x;
  const y = x.slice(0, end), f = Math.round(FADE_S * SR);
  for (let i = 0; i < f; i++) y[end - f + i] *= Math.cos((i / f) * Math.PI / 2) ** 2;
  return y;
}
const put = (name, x) => {
  const reel = /-(run|card|pad|rapid)$/.test(name) || /^(paint|star)-[A-Z]$/.test(name) || name.startsWith('ref-');
  const y = trimTail(reel ? x : limit(x), -62);
  files[name] = y;
  report.files[name] = { seconds: +(y.length / SR).toFixed(3), peakDb: +(20 * Math.log10(peak(y))).toFixed(2), vsPadDb: +(shortLoudness(y) - PAD_LOUD).toFixed(2) };
};

/** One gain per option: the unit sound lands levelDb from the pad, no render clips. */
function levelled(unit, levelDb, renders) {
  let g = db(PAD_LOUD + levelDb - shortLoudness(unit));
  const top = Math.max(...renders.map(peak)) * g;
  if (top > PEAK_CAP) g *= PEAK_CAP / top;
  return (x) => scale(x, g);
}

// the picked options, as the game loads them: public/sfx/foley/<hook>[-n].mp3
const ship = {};
const keep = (h, o, name, x) => {
  if (PICKS[h.id] !== o.key) return;
  const y = trimTail(limit(x), -62), p = peak(y);
  ship[name] = p > PEAK_CAP ? scale(y, PEAK_CAP / p) : y;
};

for (const h of HOOKS) {
  for (const o of h.options) {
    const name = `${h.id}-${o.key}`;
    if (h.id === 'paint') {
      const takes = [0, 1, 2].map((take) => o.make({ take }));
      const g = levelled(takes[0], h.levelDb, takes);
      put(name, layer([0, 1, 2, 0, 1, 2, 1, 0].map((k, n) => [g(takes[k]), n * 0.07])));
      takes.forEach((x, k) => keep(h, o, `paint-${k + 1}`, g(x)));
    } else if (h.id === 'region') {
      const runs = Array.from({ length: REGION_STEPS }, (_, k) => o.make({ combo: k + 1 }));
      const g = levelled(runs[0], h.levelDb, runs.slice(0, 4));
      put(name, g(runs[0]));
      put(`${name}-run`, layer(runs.slice(0, 4).flatMap((x, k) => [[pad, k * 0.6], [g(x), k * 0.6]])));
      runs.forEach((x, k) => keep(h, o, `region-${k + 1}`, g(x)));
    } else if (h.id === 'shield') {
      for (const part of h.pair) {
        const x = o.make({ part }), y = levelled(x, h.levelDb, [x])(x);
        put(`${name}-${part}`, y);
        keep(h, o, `shield-${part}`, y);
      }
    } else if (h.id === 'star') {
      const stars = [0, 1, 2].map((i) => o.make({ i }));
      const g = levelled(stars[0], h.levelDb, stars);
      put(name, layer(stars.map((x, i) => [g(x), i * WIN.gap])));
      put(`${name}-card`, layer([[win, 0], ...stars.map((x, i) => [g(x), WIN.star + i * WIN.gap])]));
      stars.forEach((x, i) => keep(h, o, `star-${i + 1}`, g(x)));
    } else {
      const x = o.make({ ms: FLIGHT_MS });
      const g = levelled(x, h.levelDb, [x]);
      put(name, g(x));
      keep(h, o, h.id, g(x));
      if (h.id === 'connect') put(`${name}-pad`, layer([[pad, 0], [g(x), 0]]));
      if (h.id === 'tap') put(`${name}-rapid`, layer([0, 1, 2, 3, 4].map((k) => [g(x), k * 0.11])));
      if (h.id === 'landing') put(`${name}-card`, layer([[win, 0], [g(x), WIN.land]]));
    }
  }
}

put('ref-pad', pad);
put('ref-win', win);
for (const [name, x] of Object.entries(files)) encode(x, join(OUT, `${name}.mp3`));
writeFileSync(join(OUT, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);

if (SHIP) {
  mkdirSync(SHIP_DIR, { recursive: true });
  for (const [name, x] of Object.entries(ship)) encode(x, join(SHIP_DIR, `${name}.mp3`));
  const picked = HOOKS.map((h) => `  ${h.id.padEnd(8)} ${PICKS[h.id]}  ${h.options.find((o) => o.key === PICKS[h.id]).name}`).join('\n');
  writeFileSync(join(SHIP_DIR, 'PROVENANCE.txt'), `Original cartoon foley, synthesized from scratch by
tools/audio/build-foley-v1.mjs --ship (designs in tools/audio/foley/designs.mjs,
synthesis kit in tools/audio/foley/dsp.mjs). No third-party samples or recordings.
Picked by Zayan from the round-1 auditions on 2026-11-26:
${picked}
Each file is levelled against the approved pad and plays at unity gain.
`);
  console.log(`shipped ${Object.keys(ship).length} files to ${SHIP_DIR}`);
}

// the audition page: every clip embedded, so it plays offline and on a phone
const MAIN = { paint: 'A drag across 8 cells', wings: 'A one-second flight', star: 'Three stars', shield: 'Arm' };
const CONTEXT = { run: 'With the pad, 4 patches in a row', pad: 'With the pad', rapid: 'Five quick taps', card: 'On the win card, with the fanfare', absorb: 'Catch a slip' };
const hooks = HOOKS.map((h) => ({
  id: h.id, sfx: h.sfx, hook: h.hook, name: h.name, when: h.when,
  options: h.options.map((o) => {
    const base = `${h.id}-${o.key}`;
    const main = { id: h.pair ? `${base}-${h.pair[0]}` : base, label: MAIN[h.id] || '' };
    const extra = Object.keys(files).filter((n) => n.startsWith(`${base}-`) && n !== main.id).map((n) => ({ id: n, label: CONTEXT[n.slice(base.length + 1)] }));
    return { key: o.key, name: o.name, brief: o.brief, main, extra };
  }),
}));
const audio = Object.fromEntries(Object.keys(files).map((n) => [n, readFileSync(join(OUT, `${n}.mp3`)).toString('base64')]));
const refs = [{ id: 'ref-pad', label: 'Pad placement' }, { id: 'ref-win', label: 'Win fanfare' }];
writeFileSync(join(OUT, 'auditions.html'), auditionPage({ hooks, refs, audio }));
console.log(`${Object.keys(files).length} files in ${OUT}`);
for (const [name, r] of Object.entries(report.files)) console.log(`${name.padEnd(22)} ${String(r.seconds).padStart(6)} s  peak ${String(r.peakDb).padStart(6)} dB  vs pad ${String(r.vsPadDb).padStart(6)} dB`);
