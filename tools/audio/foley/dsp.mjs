/* A small offline synthesis kit for cartoon foley: everything renders into
 * mono Float32Arrays at SR. Parameters that move over time are plain
 * functions of t (seconds). No dependencies; ffmpeg only for encoding.
 *
 * The building blocks are physical where it matters for detail:
 *   modal()   struck bars, tines, wood and glass (decaying inharmonic partials)
 *   bubble()  Minnaert bubbles: a sine whose pitch rises as it rings down,
 *             the sound of every drip, plip and bloop in water
 *   biquad()  RBJ filters whose frequency/Q may follow t (sweeps, formants)
 *   room()    a short foley-room tail by FFT convolution with a made IR
 */
export const SR = 48000;
const TWO_PI = Math.PI * 2;

export const len = (sec) => Math.max(1, Math.ceil(sec * SR));
const val = (v, t) => (typeof v === 'function' ? v(t) : v);

/** Seeded PRNG (mulberry32): the same seed always builds the same sound. */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ mixing */

/** Layers sounds at times; the result is as long as the last layer. */
export function layer(parts) {
  let end = 1;
  for (const [x, at = 0] of parts) end = Math.max(end, Math.round(at * SR) + x.length);
  const out = new Float32Array(end);
  for (const [x, at = 0, g = 1] of parts) {
    const o = Math.round(at * SR);
    for (let i = 0; i < x.length; i++) out[o + i] += x[i] * g;
  }
  return out;
}

export function scale(x, g) { const y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) y[i] = x[i] * g; return y; }
export const db = (d) => 10 ** (d / 20);
export function peak(x) { let m = 0; for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i])); return m; }
/** Scale to a given peak, so gains inside a design mean what they say. */
export const norm = (x, p = 1) => scale(x, p / (peak(x) || 1));

/** Short fades so nothing starts or stops on a click. */
export function fade(x, inSec = 0.0004, outSec = 0.004) {
  const y = Float32Array.from(x);
  const a = Math.min(len(inSec), y.length), b = Math.min(len(outSec), y.length);
  for (let i = 0; i < a; i++) y[i] *= Math.sin((i / a) * Math.PI / 2) ** 2;
  for (let i = 0; i < b; i++) y[y.length - 1 - i] *= Math.sin((i / b) * Math.PI / 2) ** 2;
  return y;
}

/** Cut the tail once it stays under floorDb, then fade the cut. */
export function trimTail(x, floorDb = -66) {
  const f = db(floorDb) * peak(x);
  let end = x.length;
  while (end > 1 && Math.abs(x[end - 1]) < f) end--;
  return fade(x.subarray(0, Math.min(x.length, end + len(0.01))), 0.0002, 0.012);
}

/** Gentle tanh warmth; level-matched for small signals. */
export function warm(x, drive = 1.5) {
  const y = new Float32Array(x.length), k = Math.tanh(drive);
  for (let i = 0; i < x.length; i++) y[i] = Math.tanh(x[i] * drive) / k;
  return y;
}

/* --------------------------------------------------------------- envelopes */

/** Smooth rise over `attack`, then exponential fall with time constant tau. */
export const decay = (attack, tau, hold = 0) => (t) => {
  if (t < attack) return Math.sin((t / attack) * Math.PI / 2) ** 2;
  if (t < attack + hold) return 1;
  return Math.exp(-(t - attack - hold) / tau);
};

/** Piecewise-linear envelope through [t, v] points. */
export const points = (pts) => (t) => {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [t1, v1] = pts[i];
    if (t <= t1) {
      const [t0, v0] = pts[i - 1];
      const u = (t - t0) / (t1 - t0 || 1);
      return v0 + (v1 - v0) * (0.5 - 0.5 * Math.cos(u * Math.PI));
    }
  }
  return pts[pts.length - 1][1];
};

/** Exponential glide from a to b over `time` seconds (then holds b). */
export const glide = (a, b, time, delay = 0) => (t) => {
  const u = Math.min(1, Math.max(0, (t - delay) / time));
  return a * (b / a) ** u;
};

/** A smooth random wander in [-1, 1] at about `rate` Hz. */
export function wander(rate, seed) {
  const r = rng(seed), pts = [];
  for (let i = 0; i < 200; i++) pts.push(r() * 2 - 1);
  return (t) => {
    const p = t * rate, i = Math.floor(p), u = p - i;
    const a = pts[i % 200], b = pts[(i + 1) % 200];
    return a + (b - a) * (0.5 - 0.5 * Math.cos(u * Math.PI));
  };
}

/* ------------------------------------------------------------- oscillators */

/** A sine (or richer wave) with moving pitch and envelope. */
export function tone(dur, { f, env = () => 1, gain = 1, harmonics = null, phase = 0 }) {
  const n = len(dur), y = new Float32Array(n);
  let ph = phase;
  for (let i = 0; i < n; i++) {
    const t = i / SR, fi = val(f, t);
    let s;
    if (!harmonics) s = Math.sin(TWO_PI * ph);
    else {
      s = 0;
      for (let k = 0; k < harmonics.length; k++) {
        if (fi * (k + 1) > 18000) break;
        s += harmonics[k] * Math.sin(TWO_PI * ph * (k + 1));
      }
    }
    y[i] = s * env(t) * gain;
    ph += fi / SR;
    if (ph > 1e6) ph -= Math.floor(ph);
  }
  return y;
}

/**
 * A struck body: partials [ratio, amplitude, tau] over fundamental f. `bend`
 * multiplies every partial's frequency over time (a pitch drop on impact).
 */
export function modal({ f, partials, bend = null, attack = 0.0004, gain = 1, dur = null, seed = 3 }) {
  const longest = Math.max(...partials.map((p) => p[2]));
  const n = len(dur ?? Math.min(4, longest * 7 + attack));
  const y = new Float32Array(n), r = rng(seed);
  for (const [ratio, amp, tau] of partials) {
    if (f * ratio > 19000) continue;
    let ph = r();
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const a = t < attack ? Math.sin((t / attack) * Math.PI / 2) ** 2 : Math.exp(-(t - attack) / tau);
      if (a < 1e-5 && t > attack) break;
      y[i] += amp * a * Math.sin(TWO_PI * ph);
      ph += (f * ratio * (bend ? bend(t) : 1)) / SR;
    }
  }
  return scale(y, gain);
}

/**
 * A Minnaert bubble: pitch starts rising by `rise` (fraction of f0) per tau
 * as it rings down, and levels off at `top` times f0 so a long tail never
 * turns into a whistle.
 */
export function bubble({ f0, tau, rise = 1, gain = 1, attack = 0.0006, top = 2 }) {
  const n = len(tau * 7 + attack), y = new Float32Array(n), span = top - 1;
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const a = t < attack ? Math.sin((t / attack) * Math.PI / 2) ** 2 : Math.exp(-(t - attack) / tau);
    y[i] = a * Math.sin(TWO_PI * ph) * gain;
    ph += (f0 * (1 + span * (1 - Math.exp(-(rise * t) / (tau * span))))) / SR;
  }
  return y;
}

/* ------------------------------------------------------------------ noise */

export function noise(dur, { seed = 1, color = 'white' } = {}) {
  const n = len(dur), y = new Float32Array(n), r = rng(seed);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, br = 0;
  for (let i = 0; i < n; i++) {
    const w = r() * 2 - 1;
    if (color === 'white') y[i] = w;
    else if (color === 'pink') {
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      y[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
    } else { br = (br + 0.02 * w) / 1.02; y[i] = br * 3.5; }
  }
  return y;
}

/** Multiply by an envelope function of t. */
export function shape(x, env) {
  const y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) y[i] = x[i] * env(i / SR);
  return y;
}

/** Random tiny dropouts and bursts: the grain that makes scrapes and sprays real. */
export function grain(x, { rate = 400, depth = 0.8, seed = 9 } = {}) {
  const r = rng(seed), y = new Float32Array(x.length);
  let g = 1, next = 0;
  for (let i = 0; i < x.length; i++) {
    if (i >= next) { g = 1 - depth * r() ** 0.6; next = i + Math.max(1, Math.round((SR / rate) * (0.4 + r() * 1.2))); }
    y[i] = x[i] * g;
  }
  return y;
}

/* ---------------------------------------------------------------- filters */

function coeffs(type, f, q, gainDb) {
  const w = (TWO_PI * Math.min(f, SR * 0.49)) / SR, cw = Math.cos(w), sw = Math.sin(w);
  const alpha = sw / (2 * q), A = 10 ** (gainDb / 40);
  let b0, b1, b2, a0, a1, a2;
  switch (type) {
    case 'lp': b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break;
    case 'hp': b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break;
    case 'bp': b0 = alpha; b1 = 0; b2 = -alpha; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break;
    case 'peak': b0 = 1 + alpha * A; b1 = -2 * cw; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * cw; a2 = 1 - alpha / A; break;
    case 'lowshelf': case 'highshelf': {
      const s = type === 'lowshelf' ? 1 : -1, sq = 2 * Math.sqrt(A) * alpha;
      b0 = A * ((A + 1) - s * (A - 1) * cw + sq); b1 = 2 * s * A * ((A - 1) - s * (A + 1) * cw);
      b2 = A * ((A + 1) - s * (A - 1) * cw - sq); a0 = (A + 1) + s * (A - 1) * cw + sq;
      a1 = -2 * s * ((A - 1) + s * (A + 1) * cw); a2 = (A + 1) + s * (A - 1) * cw - sq; break;
    }
    default: throw new Error(`filter ${type}`);
  }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}

/** RBJ biquad; f, q and gainDb may be functions of t (updated every 16 samples). */
export function biquad(x, type, f, q = 0.707, gainDb = 0) {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, c = null;
  const moving = [f, q, gainDb].some((v) => typeof v === 'function');
  for (let i = 0; i < x.length; i++) {
    if (!c || (moving && (i & 15) === 0)) { const t = i / SR; c = coeffs(type, val(f, t), val(q, t), val(gainDb, t)); }
    const out = c[0] * x[i] + c[1] * x1 + c[2] * x2 - c[3] * y1 - c[4] * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = out; y[i] = out;
  }
  return y;
}
export const lp = (x, f, q) => biquad(x, 'lp', f, q);
export const hp = (x, f, q) => biquad(x, 'hp', f, q);
export const bp = (x, f, q) => biquad(x, 'bp', f, q);
export const eq = (x, f, gainDb, q = 1) => biquad(x, 'peak', f, q, gainDb);

/* -------------------------------------------------------------- composites */

/** A noise tick: the crisp edge on every hit. */
export function click({ hz = 4000, q = 1, tau = 0.001, gain = 1, seed = 5 }) {
  return trimTail(scale(bp(shape(noise(tau * 8 + 0.002, { seed }), decay(0.0002, tau)), hz, q), gain * 2), -60);
}

/** Air moving: pink noise through a band that sweeps, swelling to `peakAt`. */
export function whoosh(dur, { f0, f1, q = 1.2, peakAt = 0.5, gain = 1, seed = 11, curve = 2 }) {
  const env = (t) => {
    const u = t / dur;
    return u < peakAt ? (u / peakAt) ** curve : ((1 - u) / (1 - peakAt)) ** (curve * 0.8);
  };
  return scale(shape(bp(noise(dur, { seed, color: 'pink' }), glide(f0, f1, dur), q), env), gain * 2.2);
}

/** A soft body landing: a low sine falling in pitch. */
export function thump({ f0 = 150, f1 = 60, sweep = 0.03, tau = 0.04, gain = 1 }) {
  return tone(tau * 7 + 0.003, { f: glide(f0, f1, sweep), env: decay(0.0015, tau), gain });
}

/** Scattered tiny bell pings: sparkle and glitter. */
export function glitter({ dur, count, fLo, fHi, seed = 21, tau = 0.05, gain = 0.2, rising = 0, density = 1 }) {
  const r = rng(seed), parts = [];
  for (let k = 0; k < count; k++) {
    const u = r() ** density, at = u * dur;
    const lift = 1 + rising * u;
    const f = (fLo * (fHi / fLo) ** r()) * lift;
    const g = gain * (0.45 + 0.55 * r()) * (1 - 0.5 * u);
    parts.push([modal({ f, partials: [[1, 1, tau * (0.6 + r() * 0.8)], [2.756, 0.32, tau * 0.35]], seed: k + seed }), at, g]);
  }
  return layer(parts);
}

/* -------------------------------------------------------- material presets */

// struck-body partials: [ratio, amplitude, tau]
export const WOOD = (tau) => [[1, 1, tau], [2.58, 0.45, tau * 0.5], [4.21, 0.2, tau * 0.3], [6.1, 0.08, tau * 0.2]];
export const GLASS = (tau) => [[1, 1, tau], [2.756, 0.55, tau * 0.62], [5.404, 0.28, tau * 0.36], [8.933, 0.12, tau * 0.2]];
export const MARIMBA = (tau) => [[1, 1, tau], [3.93, 0.32, tau * 0.18], [9.2, 0.1, tau * 0.05], [1.003, 0.18, tau * 0.8]];
export const KALIMBA = (tau) => [[1, 1, tau], [1.004, 0.25, tau * 0.9], [6.27, 0.24, tau * 0.12], [13.9, 0.07, tau * 0.04]];
export const BELL = (tau) => [[1, 1, tau], [2, 0.45, tau * 0.7], [2.76, 0.32, tau * 0.5], [5.4, 0.14, tau * 0.25], [0.5, 0.12, tau * 1.2]];

/** Equal-tempered note frequency from MIDI number. */
export const midi = (m) => 440 * 2 ** ((m - 69) / 12);

/* ------------------------------------------------------------------ space */

function fft(re, im, inverse) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const ang = (inverse ? 2 : -2) * Math.PI / size, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let s = 0; s < n; s += size) {
      let cr = 1, ci = 0;
      for (let k = 0; k < size / 2; k++) {
        const a = s + k, b = a + size / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

function convolve(x, h) {
  let n = 1;
  while (n < x.length + h.length) n <<= 1;
  const ar = new Float64Array(n), ai = new Float64Array(n), br = new Float64Array(n), bi = new Float64Array(n);
  ar.set(x); br.set(h);
  fft(ar, ai, false); fft(br, bi, false);
  for (let i = 0; i < n; i++) {
    const r = ar[i] * br[i] - ai[i] * bi[i], m = ar[i] * bi[i] + ai[i] * br[i];
    ar[i] = r; ai[i] = m;
  }
  fft(ar, ai, true);
  return Float32Array.from(ar.subarray(0, x.length + h.length - 1));
}

/** A small foley room: early reflections plus a darkening noise tail. */
export function room(x, { time = 0.16, wet = 0.14, bright = 7000, seed = 77 } = {}) {
  const n = len(time * 1.6), ir = new Float32Array(n), r = rng(seed);
  for (const [ms, g] of [[3.1, 0.5], [5.3, 0.38], [8.9, 0.3], [12.7, 0.22], [17.3, 0.16]]) ir[len(ms / 1000)] += g * (r() > 0.5 ? 1 : -1);
  const tail = shape(noise(time * 1.6, { seed, color: 'white' }), (t) => (t < 0.004 ? t / 0.004 : 1) * Math.exp(-t / (time / 6.9)));
  const dark = biquad(tail, 'lp', glide(bright, bright * 0.25, time), 0.6);
  for (let i = 0; i < n; i++) ir[i] += dark[i] * 0.22;
  let e = 0;
  for (let i = 0; i < n; i++) e += ir[i] * ir[i];
  const g = wet / Math.sqrt(e);
  const w = convolve(x, ir);
  const out = new Float32Array(w.length);
  for (let i = 0; i < w.length; i++) out[i] = (i < x.length ? x[i] * (1 - wet * 0.5) : 0) + w[i] * g;
  return trimTail(out, -70);
}

/* --------------------------------------------------------------- loudness */

/**
 * Loudness as heard on a short sound: K-weighted (BS.1770 shelf and
 * high-pass), loudest 50 ms window, in dB. Used to set every cue against the
 * approved pad, which is what the player hears most.
 */
export function shortLoudness(x) {
  const k = biquad(biquad(x, 'highshelf', 1681, 0.707, 4), 'hp', 38, 0.5);
  const w = len(0.05), hop = len(0.005);
  let best = 0;
  for (let s = 0; s + w <= Math.max(k.length, w); s += hop) {
    let e = 0;
    for (let i = s; i < Math.min(k.length, s + w); i++) e += k[i] * k[i];
    best = Math.max(best, e / w);
  }
  return 10 * Math.log10(best + 1e-12);
}
