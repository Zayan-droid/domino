/* Wrong-pad sound, v7: struck sounds, no voice and no sustain. The bounce was
 * chosen and is the game's (src/refusalSound.js, read from there and played at
 * its own level); knock and tines stay as auditions, set 2 dB under the pad.
 *
 * The eh-eh was dropped (2026-11-25): any held harmonic tone reads as a
 * buzzer, however it is shaped. Each option here is hit once or twice and left
 * to ring out, the way a pad bouncing off something would sound.
 *
 * A design is plain data, hits of decaying sine partials plus a noise click,
 * chosen so it ports one to one to Web Audio: a partial is a sine
 * OscillatorNode whose gain ramps up in ATTACK and then falls with
 * setTargetAtTime(0, t, tau); a bend is an exponentialRampToValueAtTime on its
 * frequency; the click is noise through a band-pass BiquadFilter with the same
 * fall. The renderer below follows those semantics.
 *
 *   node tools/audio/build-wrong-v7.mjs        (needs ffmpeg on PATH)
 *
 * Writes tools/audio/wrong-v7/: one file per option, in-game-levels (the pad,
 * then each option, at the level the game would play it), repeat (each option
 * three times quickly, within 25 cents), and report.json.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REFUSAL } from '../../src/refusalSound.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'wrong-v7');
const PAD = join(HERE, '../../public/sfx/approved/pad-placement-v3.mp3');
const SR = 48000;

// The pad file plays at unity; a synthesized cue goes through the master bus
// (src/feedback.js). Each option is set to sit BELOW_PAD_DB under the pad.
const MASTER = 0.82;
const BELOW_PAD_DB = 2;
const PEAK_CAP = 0.89;
const ATTACK = 0.0008;

// partials: [ratio to f, amplitude, tau s]; bend: [start multiple, seconds]
const WOOD = [[1, 1, 0.034], [2.58, 0.42, 0.016], [4.21, 0.16, 0.009]];
const KNOCK_CLICK = { gain: 0.5, hz: 3500, q: 1.2, tau: 0.0015 };
const TINE_CLICK = { gain: 0.12, hz: 2500, q: 1, tau: 0.002 };
const DESIGNS = {
  // "tok-tok": two knocks on a hollow log, the second a fourth lower
  knock: [
    { at: 0, f: 1180, gain: 1, partials: WOOD, click: KNOCK_CLICK },
    { at: 0.1, f: 885, gain: 0.95, partials: WOOD, click: KNOCK_CLICK },
  ],
  // "ding-dunk": two kalimba tines a tritone apart, the second lower and longer
  tines: [
    { at: 0, f: 1046.5, gain: 0.9, partials: [[1, 1, 0.08], [5.4, 0.28, 0.016]], click: TINE_CLICK },
    { at: 0.1, f: 740, gain: 1, partials: [[1, 1, 0.1], [5.4, 0.25, 0.018]], click: TINE_CLICK },
  ],
  // "bwop-bip": the game's wrong-pad sound
  bounce: REFUSAL.hits,
};
const FIXED_LEVEL = { bounce: REFUSAL.level };

// ------------------------------------------------------------------ helpers
function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// RBJ cookbook biquads (Web Audio's own), as [b0, b1, b2, a1, a2] over a0.
function biquad(kind, f, q, sr = SR, gainDb = 0) {
  const w = 2 * Math.PI * f / sr, cos = Math.cos(w), alpha = Math.sin(w) / (2 * q);
  let b, a;
  if (kind === 'highpass') {
    b = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
    a = [1 + alpha, -2 * cos, 1 - alpha];
  } else if (kind === 'bandpass') {
    b = [alpha, 0, -alpha];
    a = [1 + alpha, -2 * cos, 1 - alpha];
  } else {   // highshelf
    const A = 10 ** (gainDb / 40), s = 2 * Math.sqrt(A) * alpha;
    b = [A * ((A + 1) + (A - 1) * cos + s), -2 * A * ((A - 1) + (A + 1) * cos), A * ((A + 1) + (A - 1) * cos - s)];
    a = [(A + 1) - (A - 1) * cos + s, 2 * ((A - 1) - (A + 1) * cos), (A + 1) - (A - 1) * cos - s];
  }
  return [b[0] / a[0], b[1] / a[0], b[2] / a[0], a[1] / a[0], a[2] / a[0]];
}

function filter(x, [b0, b1, b2, a1, a2]) {
  const y = new Float64Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

const peakOf = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const scale = (x, g) => x.map((v) => v * g);
const silence = (s) => new Float64Array(Math.round(s * SR));
function concat(...parts) {
  const y = new Float64Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { y.set(p, at); at += p.length; }
  return y;
}

// ------------------------------------------------------------------ render
function render(design, { cents = 0, seed = 1 } = {}) {
  const rand = rng(seed);
  const k = 2 ** (cents / 1200);
  const end = Math.max(...design.map((h) => h.at + ATTACK + 7 * Math.max(...h.partials.map((p) => p[2]))));
  const y = new Float64Array(Math.ceil((end + 0.01) * SR));
  for (const hit of design) {
    const start = Math.round(hit.at * SR);
    for (const [ratio, amp, tau] of hit.partials) {
      const n = Math.round((ATTACK + 7 * tau) * SR);   // stopped at -61 dB
      let phase = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        let f = hit.f * k * ratio;
        if (hit.bend) {
          const [from, secs] = hit.bend;
          f *= from ** (1 - Math.min(t, secs) / secs);
        }
        const env = t < ATTACK ? t / ATTACK : Math.exp(-(t - ATTACK) / tau);
        y[start + i] += hit.gain * amp * env * Math.sin(phase);
        phase += 2 * Math.PI * f / SR;
      }
    }
    if (hit.click) {
      const { gain, hz, q, tau } = hit.click;
      const n = Math.round(8 * tau * SR);
      const noise = filter(Float64Array.from({ length: n }, () => rand() * 2 - 1), biquad('bandpass', hz, q));
      for (let i = 0; i < n; i++) y[start + i] += hit.gain * gain * Math.exp(-i / SR / tau) * noise[i];
    }
  }
  return y;
}

// ------------------------------------------------------------- measurement
// ITU-R BS.1770 K-weighting; the loudest 100 ms window, since these cues are
// shorter than the standard's 400 ms momentary window.
function loudness(x, sr = SR) {
  const k = filter(filter(x, biquad('highshelf', 1681.974450955533, 0.7071752369554196, sr, 3.999843853973347)),
    biquad('highpass', 38.13547087602444, 0.5003270373238773, sr));
  const win = Math.min(k.length, Math.round(0.1 * sr)), hop = Math.round(0.005 * sr);
  const cs = new Float64Array(k.length + 1);
  for (let i = 0; i < k.length; i++) cs[i + 1] = cs[i] + k[i] * k[i];
  let best = 0;
  for (let s = 0; s + win <= k.length; s += hop) best = Math.max(best, (cs[s + win] - cs[s]) / win);
  return -0.691 + 10 * Math.log10(best);
}

function spectrum(x) {
  let n = 1;
  while (n < x.length) n <<= 1;
  const re = new Float64Array(n), im = new Float64Array(n);
  re.set(x);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k), wi = Math.sin(ang * k);
        const ar = re[i + k + len / 2], ai = im[i + k + len / 2];
        const tr = ar * wr - ai * wi, ti = ar * wi + ai * wr;
        re[i + k + len / 2] = re[i + k] - tr; im[i + k + len / 2] = im[i + k] - ti;
        re[i + k] += tr; im[i + k] += ti;
      }
    }
  }
  let total = 0, low = 0, high = 0, moment = 0;
  for (let b = 1; b < n / 2; b++) {
    const f = b * SR / n, p = re[b] * re[b] + im[b] * im[b];
    total += p; moment += f * p;
    if (f < 250) low += p;
    if (f > 7000) high += p;
  }
  return { centroid_hz: Math.round(moment / total), below_250hz_pct: +(100 * low / total).toFixed(2), above_7khz_pct: +(100 * high / total).toFixed(2) };
}

// 1 ms block peaks: hits are where a block jumps well above the last few;
// the ring is how long after the last hit the cue stays within 30 dB of its peak.
function envelope(x) {
  const w = Math.round(0.001 * SR), e = [];
  for (let i = 0; i < x.length; i += w) e.push(peakOf(x.subarray(i, i + w)));
  const p = Math.max(...e), hits = [];
  e.forEach((v, i) => {
    const before = Math.max(0, ...e.slice(Math.max(0, i - 6), Math.max(0, i - 1)));
    if (v > 0.2 * p && v > 2 * before && (!hits.length || i - hits[hits.length - 1] > 30)) hits.push(i);
  });
  let last = e.length - 1;
  while (last > 0 && e[last] < p * 10 ** (-30 / 20)) last--;
  return { onsets_ms: hits, ring_ms_after_last_hit: last - hits[hits.length - 1] };
}

// ------------------------------------------------------------------ files
function decode(file) {
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', String(SR), 'pipe:1'], { maxBuffer: 1 << 28 });
  return Float64Array.from(new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)));
}

function save(name, x) {
  const wav = join(OUT, `${name}.wav`), data = Buffer.alloc(x.length * 2);
  x.forEach((v, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2));
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVE', 8);
  head.write('fmt ', 12); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(SR, 24); head.writeUInt32LE(SR * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(data.length, 40);
  writeFileSync(wav, Buffer.concat([head, data]));
  const mp3 = join(OUT, `${name}.mp3`);
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', wav, '-codec:a', 'libmp3lame', '-b:a', '192k', mp3]);
  return mp3;
}

// ------------------------------------------------------------------ build
mkdirSync(OUT, { recursive: true });
const pad = decode(PAD);
const padLoud = loudness(pad);
const target = padLoud - BELOW_PAD_DB;

const report = {
  applied_to_game: false,
  pad_in_game_lufs_100ms: +padLoud.toFixed(1),
  note: '"level" is the gain to give the design in Web Audio, before the master bus',
  options: {},
};
const cues = {};
for (const [name, design] of Object.entries(DESIGNS)) {
  const raw = render(design, { seed: 7 });
  let level = FIXED_LEVEL[name] ?? 10 ** ((target - loudness(raw)) / 20) / MASTER;
  const capped = !(name in FIXED_LEVEL) && level * peakOf(raw) > PEAK_CAP;
  if (capped) level = PEAK_CAP / peakOf(raw);
  cues[name] = { level, cue: scale(raw, level) };
  const mp3 = decode(save(`wrong-v7-${name}`, cues[name].cue));
  report.options[name] = {
    level: +level.toFixed(4),
    duration_ms: Math.round(raw.length / SR * 1000),
    ...envelope(cues[name].cue),
    in_game_vs_pad_db: +(loudness(cues[name].cue) + 20 * Math.log10(MASTER) - padLoud).toFixed(1),
    file_peak: +peakOf(cues[name].cue).toFixed(3),
    mp3_peak: +peakOf(mp3).toFixed(3),
    level_capped_by_peak: capped,
    ...spectrum(cues[name].cue),
  };
}

save('in-game-levels', concat(...Object.values(cues).flatMap(({ cue }) => [pad, silence(0.1), scale(cue, MASTER), silence(0.9)])));
save('repeat', concat(...Object.entries(DESIGNS).flatMap(([name, design]) => [
  ...[0, 20, -15].flatMap((cents, i) => {
    const x = scale(render(design, { cents, seed: 7 + i }), cues[name].level);
    return [x, silence(Math.max(0, 0.4 - x.length / SR))];
  }),
  silence(0.8),
])));

writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
