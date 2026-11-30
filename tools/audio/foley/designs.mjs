/* Foley v1: new candidate sounds for the hooks that are silent today
 * (SOUND_EFFECTS.md section 2, plus fx.enter). Cartoon, Pixar-style:
 * physical layers (a transient, a body, texture, air, a small room), every
 * one exaggerated a little. No frog voice, no croaks, no music.
 *
 * Each hook offers two or three options. make(v) builds one sound; v carries
 * the variant (combo step, star number, round-robin take, flight length).
 * levelDb sets the cue against the approved pad (0 = as loud as the pad).
 */
import {
  layer, scale, norm, room, warm, trimTail, fade, shape, grain, noise,
  tone, modal, bubble, click, whoosh, thump, glitter, bp, lp, hp, eq,
  decay, points, glide, wander, rng, midi,
  WOOD, GLASS, MARIMBA, KALIMBA, BELL,
} from './dsp.mjs';

const TWO_PI = Math.PI * 2;
const PENT = [0, 2, 4, 7, 9, 12, 14, 16, 19];

/** Zayan's picks from the round-1 auditions (2026-11-26): what ships. */
export const PICKS = {
  mark: 'B', paint: 'B', clear: 'A', region: 'C', connect: 'A', tap: 'C', enter: 'B', hop: 'A',
  splash: 'B', powerup: 'A', wings: 'A', shield: 'A', life: 'B', fail: 'A', landing: 'B', star: 'A',
};
/** Patch-complete climbs one pentatonic step per patch in a run, up to this many. */
export const REGION_STEPS = 7;

/* ------------------------------------------------------------ shared parts */

// a dry reed/twig flick: a tiny swish that ends on a wooden tick
function flick(f, seed, swish = 0.35) {
  return layer([
    [norm(whoosh(0.022, { f0: 2800, f1: 6500, q: 1.4, peakAt: 0.8, seed }), swish), 0],
    [norm(modal({ f, partials: WOOD(0.011), bend: glide(1.08, 1, 0.004), seed })), 0.018],
    [norm(click({ hz: 6500, q: 0.9, tau: 0.0006, seed: seed + 1 }), 0.55), 0.018],
  ]);
}

// a felt-marker stroke: a gritty band of noise sliding up
function stroke(seed, f0, f1, d = 0.042) {
  const body = bp(noise(d, { seed }), glide(f0, f1, d), 1.1);
  const grit = grain(hp(noise(d, { seed: seed + 5 }), 3500), { rate: 900, depth: 0.9, seed: seed + 9 });
  const env = points([[0, 0], [0.004, 1], [d * 0.6, 0.75], [d, 0]]);
  return shape(layer([[norm(body), 0], [norm(grit, 0.5), 0]]), env);
}

// a droplet tick: the smallest bubble, with a glassy edge
function plik(f, seed) {
  return layer([
    [norm(bubble({ f0: f, tau: 0.009, rise: 0.9 })), 0],
    [norm(click({ hz: 7000, tau: 0.0004, seed }), 0.4), 0],
    [norm(modal({ f: f * 1.37, partials: GLASS(0.018), seed }), 0.2), 0.002],
  ]);
}

// a cheek/cork pop: a cavity resonance sweeping, with a crisp edge
function pop(f0, f1, sweep, tau, seed, edge = 0.35) {
  return layer([
    [norm(tone(tau * 7 + sweep, { f: glide(f0, f1, sweep), env: decay(0.0006, tau), harmonics: [1, 0.08] })), 0],
    [norm(click({ hz: 4200, q: 0.8, tau: 0.0005, seed }), edge), 0],
  ]);
}

// one kalimba / marimba / glass note with its mallet or thumb
const kalimba = (m, seed, tau = 0.17) => layer([
  [norm(modal({ f: midi(m), partials: KALIMBA(tau), seed })), 0],
  [norm(click({ hz: 3000, q: 0.8, tau: 0.0008, seed }), 0.22), 0],
]);
const marimba = (m, seed, tau = 0.2) => layer([
  [norm(modal({ f: midi(m), partials: MARIMBA(tau), seed })), 0],
  [norm(lp(click({ hz: 1800, q: 0.7, tau: 0.0015, seed }), 2500), 0.3), 0],
]);
const glass = (m, seed, tau = 0.14, edge = 0.4) => layer([
  [norm(modal({ f: midi(m), partials: GLASS(tau), bend: glide(1.015, 1, 0.006), seed })), 0],
  [norm(click({ hz: 6000, q: 1, tau: 0.0005, seed }), edge), 0],
]);

// harp string: harmonic partials, plucked near the end, upper ones die first
const HARP = Array.from({ length: 10 }, (_, k) => [k + 1, Math.abs(Math.sin((k + 1) * Math.PI * 0.18)) / (k + 1) ** 1.1, 0.32 / (1 + 0.45 * k)]);
const harp = (m, seed) => norm(modal({ f: midi(m), partials: HARP, attack: 0.0012, seed }));

// a slide whistle: near-pure tone, a little vibrato, a breath of air
function whistle(dur, f, env, seed, vib = 0.01) {
  const pitch = (t) => f(t) * (1 + vib * Math.sin(TWO_PI * 6 * t) * Math.min(1, t / 0.08));
  const pure = tone(dur, { f: pitch, env, harmonics: [1, 0.1, 0.035] });
  const breath = shape(bp(noise(dur, { seed }), (t) => pitch(t) * 2, 6), env);
  return layer([[norm(pure), 0], [norm(breath, 0.07), 0]]);
}

// a water splash: plunk, body, spray, droplets and a glug or two
function splash(seed, size = 1) {
  const r = rng(seed);
  const drops = [];
  for (let k = 0; k < 24; k++) {
    const u = r() ** 1.6;
    drops.push([bubble({ f0: 1100 * (4200 / 1100) ** r(), tau: 0.003 + r() * 0.009, rise: 1 + r() * 1.5 }), 0.015 + u * 0.27, (0.12 + r() * 0.28) * (1 - 0.6 * u)]);
  }
  const sprayEnv = points([[0, 0], [0.004, 1], [0.03, 0.6], [0.12, 0.25], [0.3, 0]]);
  const spray = grain(bp(shape(noise(0.3, { seed: seed + 1 }), sprayEnv), glide(3200, 1800, 0.25), 0.55), { rate: 700, depth: 0.7, seed: seed + 2 });
  const hiss = hp(shape(noise(0.15, { seed: seed + 3 }), decay(0.002, 0.03)), 5000);
  return room(layer([
    [norm(bubble({ f0: 380 / size, tau: 0.04 * size, rise: 0.9 })), 0],
    [norm(thump({ f0: 150, f1: 70, sweep: 0.02, tau: 0.03 * size }), 0.6), 0],
    [norm(spray, 0.55 * size), 0.002],
    [norm(hiss, 0.25), 0],
    [norm(layer(drops), 0.55), 0.01],
    [norm(bubble({ f0: 270, tau: 0.026, rise: 0.6 }), 0.3), 0.17],
    [norm(bubble({ f0: 350, tau: 0.022, rise: 0.7 }), 0.22), 0.24],
  ]), { time: 0.25, wet: 0.16 });
}

// a jaw-harp "boing": a buzzy tone whose formant springs up and wobbles
function boing(f, dur, seed, wobble = 13) {
  const harm = Array.from({ length: 40 }, (_, k) => 1 / (k + 1));
  const src = tone(dur, { f, harmonics: harm, env: decay(0.002, dur / 3.2) });
  const centre = (t) => (380 + 1350 * (1 - Math.exp(-t / 0.018))) * (1 + 0.32 * Math.exp(-t / 0.09) * Math.sin(TWO_PI * wobble * t));
  return layer([
    [norm(biquad2(src, centre, 5)), 0],
    [norm(biquad2(src, (t) => centre(t) * 2.4, 6), 0.35), 0],
    [norm(click({ hz: 2500, tau: 0.0008, seed }), 0.25), 0],
  ]);
}
const biquad2 = (x, f, q) => bp(x, f, q);

// a jelly wobble: a low sine that bounces in pitch and settles
function jelly(f, dur, seed, rate = 17, depth = 0.18) {
  const fn = (t) => f * (1 + depth * Math.exp(-t / 0.05) * Math.sin(TWO_PI * rate * t)) * glide(1.25, 1, 0.02)(t);
  return layer([
    [norm(tone(dur, { f: fn, env: decay(0.002, dur / 3.5), harmonics: [1, 0.25, 0.08] })), 0],
    [norm(click({ hz: 1800, tau: 0.001, seed }), 0.2), 0],
  ]);
}

// a soft landing with a wet squish
function squish(seed, tau = 0.035) {
  const sq = grain(shape(bp(noise(0.1, { seed }), glide(900, 380, 0.06), 3), decay(0.002, 0.025)), { rate: 500, depth: 0.5, seed: seed + 1 });
  return layer([
    [norm(tone(tau * 7, { f: glide(150, 70, 0.03), env: decay(0.0015, tau), harmonics: [1, 0.45, 0.2] })), 0],
    [norm(sq, 0.55), 0.002],
    [norm(click({ hz: 2600, q: 0.8, tau: 0.0007, seed: seed + 2 }), 0.3), 0],
  ]);
}

// a heartbeat thump that still reads on a phone speaker
function beat(seed, g = 1) {
  return scale(layer([
    [norm(lp(tone(0.24, { f: glide(190, 85, 0.035), env: decay(0.002, 0.04), harmonics: [1, 0.55, 0.3, 0.12] }), 900)), 0],
    [norm(lp(click({ hz: 900, tau: 0.002, seed }), 1500), 0.25), 0],
  ]), g);
}

/* --------------------------------------------------------------- the hooks */

export const HOOKS = [
  {
    id: 'mark', sfx: 'SFX-04', hook: 'fx.mark()', name: 'Mark a cell ✕',
    when: 'Double tap or long-press: this cell is water.', levelDb: -3,
    options: [
      { key: 'A', name: 'Reed flick', brief: '"tk-tik": two dry twig flicks, one per stroke of the ✕', make: () => room(layer([[flick(2350, 1), 0], [flick(1980, 2), 0.062, 0.8]]), { time: 0.1, wet: 0.1 }) },
      { key: 'B', name: 'Marker swipe', brief: '"shk-shk": two quick felt-marker strokes, gritty and bright', make: () => room(layer([[stroke(3, 2600, 4200), 0], [stroke(4, 3000, 4800, 0.038), 0.07, 0.85], [norm(click({ hz: 5000, tau: 0.0005, seed: 8 }), 0.3), 0.105]]), { time: 0.1, wet: 0.08 }) },
      { key: 'C', name: 'Water tick', brief: '"plik": the tiniest droplet with a glassy edge (✕ means water)', make: () => room(plik(2400, 5), { time: 0.12, wet: 0.12 }) },
    ],
  },
  {
    id: 'paint', sfx: 'SFX-05', hook: 'fx.paint()', name: 'Drag to mark ✕',
    when: 'One tick per cell as a drag paints ✕ across the board.', levelDb: -8,
    follows: 'mark',
    options: [
      { key: 'A', name: 'Reed flick', brief: 'One flick per cell, pitch varies a little each time', make: (v) => room(flick(2350 * [1, 1.05, 0.96][v.take % 3], 10 + v.take, 0.25), { time: 0.08, wet: 0.08 }) },
      { key: 'B', name: 'Marker swipe', brief: 'One short stroke per cell', make: (v) => stroke(20 + v.take, 2700 * [1, 1.06, 0.95][v.take % 3], 4300, 0.03) },
      { key: 'C', name: 'Water tick', brief: 'One droplet per cell', make: (v) => plik(2400 * [1, 1.07, 0.94][v.take % 3], 30 + v.take) },
    ],
  },
  {
    id: 'clear', sfx: 'SFX-06', hook: 'fx.clearCell()', name: 'Clear a pad or ✕',
    when: 'Tap a pad or ✕ to take it back. Neutral, never a mistake.', levelDb: -5,
    options: [
      { key: 'A', name: 'Suction pop', brief: '"pwop": a pad lifted off wet water, a drip falls back', make: () => room(layer([[norm(tone(0.09, { f: glide(1150, 480, 0.03), env: decay(0.0008, 0.018), harmonics: [1, 0.1] })), 0], [norm(lp(shape(noise(0.012, { seed: 31 }), decay(0.0003, 0.003)), 2500, 0.8), 0.5), 0], [norm(bubble({ f0: 1700, tau: 0.012, rise: 0.8 }), 0.18), 0.045]]), { time: 0.1, wet: 0.1 }) },
      { key: 'B', name: 'Leaf flip', brief: '"fwup": a leaf flipped away with a soft tap', make: () => room(layer([[norm(grain(whoosh(0.05, { f0: 1400, f1: 3200, q: 0.9, peakAt: 0.35, seed: 41 }), { rate: 600, depth: 0.6, seed: 42 }), 0.6), 0], [norm(thump({ f0: 260, f1: 170, sweep: 0.015, tau: 0.012 })), 0.028]]), { time: 0.1, wet: 0.1 }) },
    ],
  },
  {
    id: 'region', sfx: 'SFX-07', hook: 'fx.regionComplete(step, combo)', name: 'Patch complete',
    when: 'A patch gets its two pads. Plays with the pad; a quick run of patches climbs.', levelDb: -1,
    options: [
      { key: 'A', name: 'Kalimba sparkle', brief: 'Two thumb-piano notes a fifth apart, a pinch of glitter', make: (v) => { const m = 79 + PENT[Math.min(v.combo, REGION_STEPS) - 1]; return room(layer([[kalimba(m, 50), 0.04], [kalimba(m + 7, 51), 0.108, 0.9], [norm(glitter({ dur: 0.18, count: 9, fLo: 4200, fHi: 8000, seed: 51 + v.combo, tau: 0.04, rising: 0.25 }), 0.22), 0.11]]), { time: 0.22, wet: 0.16 }); } },
      { key: 'B', name: 'Marimba bo-ding', brief: 'Soft wooden mallet, up a fourth, with a glass shimmer', make: (v) => { const m = 72 + PENT[Math.min(v.combo, REGION_STEPS) - 1]; return room(layer([[marimba(m, 60), 0.04], [marimba(m + 5, 61, 0.26), 0.11], [norm(glitter({ dur: 0.2, count: 7, fLo: 3800, fHi: 7000, seed: 61 + v.combo, tau: 0.05, rising: 0.2 }), 0.18), 0.13]]), { time: 0.2, wet: 0.14 }); } },
      { key: 'C', name: 'Bubble chime', brief: 'Three bubbles rise and pop into a glass ting', make: (v) => { const k = 2 ** (PENT[Math.min(v.combo, REGION_STEPS) - 1] / 12); return room(layer([[norm(bubble({ f0: 700 * k, tau: 0.016, rise: 1.3 }), 0.7), 0.04], [norm(bubble({ f0: 900 * k, tau: 0.014, rise: 1.3 }), 0.7), 0.085], [norm(bubble({ f0: 1150 * k, tau: 0.012, rise: 1.4 }), 0.7), 0.13], [glass(91 + PENT[Math.min(v.combo, REGION_STEPS) - 1], 70, 0.16), 0.165, 0.8]]), { time: 0.2, wet: 0.15 }); } },
    ],
  },
  {
    id: 'connect', sfx: 'SFX-08', hook: 'fx.connect()', name: 'Route joins up',
    when: 'A pad joins two separate stretches of the route. Plays with the pad.', levelDb: -3,
    options: [
      { key: 'A', name: 'Zip-snap', brief: '"zzip-tk!": a tiny zipper closes and snaps shut', make: () => {
        const teeth = [];
        for (let t = 0, k = 0; t < 0.11; k++) { const u = t / 0.11; teeth.push([click({ hz: 2200 + 2600 * u, q: 1.4, tau: 0.00035, seed: 80 + k }), t, 0.5 + 0.5 * u]); t += 1 / (70 * (260 / 70) ** u); }
        return room(layer([[norm(layer(teeth), 0.6), 0.04], [norm(whoosh(0.115, { f0: 1800, f1: 5200, q: 1.6, peakAt: 0.85, seed: 81 }), 0.3), 0.04], [norm(click({ hz: 5000, q: 0.9, tau: 0.0008, seed: 82 }), 0.8), 0.158], [norm(modal({ f: 2600, partials: WOOD(0.01), seed: 83 }), 0.7), 0.158], [glass(96, 84, 0.09, 0.2), 0.162, 0.3]]), { time: 0.14, wet: 0.12 });
      } },
      { key: 'B', name: 'Click-link', brief: '"fwip-k-clack": two pieces swing together and lock', make: () => room(layer([[norm(whoosh(0.07, { f0: 900, f1: 3500, q: 1.2, peakAt: 0.9, seed: 90 }), 0.45), 0.03], [norm(modal({ f: 1450, partials: WOOD(0.018), seed: 91 })), 0.1], [norm(click({ hz: 4500, tau: 0.0006, seed: 92 }), 0.5), 0.1], [norm(modal({ f: 1900, partials: WOOD(0.014), seed: 93 }), 0.85), 0.114], [norm(glitter({ dur: 0.1, count: 5, fLo: 5000, fHi: 8500, seed: 94, tau: 0.035 }), 0.2), 0.12]]), { time: 0.14, wet: 0.12 }) },
    ],
  },
  {
    id: 'tap', sfx: 'SFX-09', hook: 'fx.uiTap()', name: 'Button tap',
    when: 'Every button, toggle and menu. Has to survive being heard a lot.', levelDb: -10,
    options: [
      { key: 'A', name: 'Candy pop', brief: '"pup": a soft cheek pop', make: () => pop(420, 980, 0.012, 0.011, 100) },
      { key: 'B', name: 'Wood tick', brief: '"tok": a tiny wooden button', make: () => layer([[norm(modal({ f: 1650, partials: WOOD(0.009), seed: 101 })), 0], [norm(thump({ f0: 240, f1: 200, sweep: 0.01, tau: 0.008 }), 0.4), 0], [norm(click({ hz: 5000, tau: 0.0004, seed: 102 }), 0.3), 0]]) },
      { key: 'C', name: 'Gummy press', brief: '"pfft-tup": a squishy candy button', make: () => layer([[norm(lp(shape(noise(0.03, { seed: 103 }), decay(0.0008, 0.006)), 1200, 0.8), 0.5), 0], [norm(tone(0.1, { f: glide(560, 430, 0.02), env: decay(0.001, 0.014), harmonics: [1, 0.2] })), 0.004]]) },
    ],
  },
  {
    id: 'enter', sfx: 'new', hook: 'fx.enter()', name: 'Open a door',
    when: 'Play, Daily, streak and league on Home: a tap that takes you somewhere.', levelDb: -6,
    options: [
      { key: 'A', name: 'Pop-bwip', brief: 'A cheek pop, then a bright rising "bwip!"', make: () => room(layer([[pop(380, 900, 0.014, 0.014, 110), 0], [norm(tone(0.12, { f: glide(650, 1500, 0.05), env: decay(0.002, 0.035), harmonics: [1, 0.15, 0.05] }), 0.85), 0.04], [norm(glitter({ dur: 0.06, count: 3, fLo: 5500, fHi: 8000, seed: 111, tau: 0.03 }), 0.2), 0.07]]), { time: 0.12, wet: 0.12 }) },
      { key: 'B', name: 'Swoosh-pop', brief: 'A quick swoosh lands on a pop and a soft chime', make: () => room(layer([[norm(whoosh(0.08, { f0: 700, f1: 2600, q: 1, peakAt: 0.85, seed: 120 }), 0.5), 0], [pop(500, 1100, 0.01, 0.012, 121, 0.4), 0.07], [norm(modal({ f: midi(84), partials: BELL(0.12), seed: 122 }), 0.35), 0.075]]), { time: 0.15, wet: 0.14 }) },
    ],
  },
  {
    id: 'hop', sfx: 'SFX-10', hook: 'fx.hop()', name: 'Frog hop',
    when: 'The frog takes off (tutorial). Movement only, no frog voice.', levelDb: -4,
    options: [
      { key: 'A', name: 'Leap thwip', brief: 'A springy foot push and a rising "thwip"', make: () => room(layer([[norm(thump({ f0: 200, f1: 110, sweep: 0.012, tau: 0.014 }), 0.6), 0], [norm(whistle(0.1, glide(380, 1250, 0.075), points([[0, 0], [0.006, 1], [0.06, 0.7], [0.1, 0]]), 130, 0)), 0.008, 0.8], [norm(whoosh(0.09, { f0: 1200, f1: 4200, q: 1, peakAt: 0.6, seed: 131 }), 0.35), 0.01]]), { time: 0.1, wet: 0.08 }) },
      { key: 'B', name: 'Spring boing', brief: '"bwoing": a jaw-harp spring under its feet', make: () => room(layer([[norm(thump({ f0: 200, f1: 110, sweep: 0.012, tau: 0.014 }), 0.5), 0], [boing(146.8, 0.34, 140), 0.004, 0.9]]), { time: 0.12, wet: 0.1 }) },
    ],
  },
  {
    id: 'splash', sfx: 'SFX-11', hook: 'fx.splash()', name: 'Frog falls in',
    when: 'The frog drops into a gap in the route (tutorial). Playful, not a punishment.', levelDb: -1,
    options: [
      { key: 'A', name: 'Plunk splash', brief: 'A real little splash: plunk, spray, droplets, a glug', make: () => splash(150) },
      { key: 'B', name: 'Fwee-ploosh', brief: 'A falling slide whistle, then the splash', make: () => layer([[norm(whistle(0.17, glide(1350, 480, 0.16), points([[0, 0], [0.01, 0.8], [0.14, 1], [0.17, 0]]), 160, 0.008), 0.55), 0], [norm(splash(161, 1.15)), 0.16]]) },
    ],
  },
  {
    id: 'powerup', sfx: 'SFX-12', hook: 'fx.powerup()', name: 'Power-up',
    when: 'Reveal a Hop and other power-ups fire. Magic, but not another win.', levelDb: 0,
    options: [
      { key: 'A', name: 'Fairy harp', brief: 'A rising harp sweep, a whoosh and falling glitter', make: () => {
        const notes = [84, 86, 88, 91, 93, 96, 100].map((m, k) => [harp(m, 170 + k), k * 0.03, 0.55 + k * 0.05]);
        return room(layer([[norm(layer(notes)), 0], [norm(whoosh(0.32, { f0: 600, f1: 5000, q: 0.8, peakAt: 0.7, seed: 171 }), 0.25), 0], [norm(glitter({ dur: 0.4, count: 16, fLo: 4000, fHi: 9000, seed: 172, tau: 0.05, rising: 0.3 }), 0.35), 0.06], [norm(modal({ f: midi(96), partials: BELL(0.2), seed: 173 }), 0.3), 0.21]]), { time: 0.35, wet: 0.2 });
      } },
      { key: 'B', name: 'Pop-bling', brief: 'A cork pop, a rising rush, a glass chord', make: () => room(layer([[pop(1200, 480, 0.025, 0.02, 180, 0.5), 0], [norm(whoosh(0.18, { f0: 800, f1: 4500, q: 1, peakAt: 0.8, seed: 181 }), 0.35), 0.02], [glass(84, 182, 0.2), 0.12, 0.7], [glass(88, 183, 0.2), 0.15, 0.6], [glass(91, 184, 0.22), 0.18, 0.65], [norm(glitter({ dur: 0.3, count: 12, fLo: 4500, fHi: 9000, seed: 185, tau: 0.05, rising: 0.2 }), 0.3), 0.14]]), { time: 0.3, wet: 0.18 }) },
    ],
  },
  {
    id: 'wings', sfx: 'SFX-13', hook: 'fx.wings(ms)', name: 'Dragonfly flight',
    when: 'The Reveal dragonfly flies over the board (about one second).', levelDb: -12,
    options: [
      { key: 'A', name: 'Dragonfly whirr', brief: 'Fast wingbeats, a soft "frrrr" that drifts and stops clean', make: (v) => {
        const D = v.ms / 1000, flap = 32, w = wander(2.5, 190), w2 = wander(1.7, 191);
        const beats = (t, ph = 0) => (0.5 + 0.5 * Math.sin(TWO_PI * (flap * (1 + 0.04 * w(t)) * t + ph))) ** 3;
        const env = (t) => Math.min(1, t / 0.08, (D - t) / 0.06) * (0.8 + 0.2 * w2(t));
        const low = shape(bp(noise(D, { seed: 192, color: 'pink' }), (t) => 420 * (1 + 0.25 * w(t)), 1.4), (t) => beats(t) * env(t));
        const crisp = shape(grain(hp(noise(D, { seed: 193 }), 4000), { rate: 1200, depth: 0.5, seed: 194 }), (t) => beats(t, 0.15) * env(t));
        return fade(layer([[norm(low), 0], [norm(crisp, 0.3), 0]]), 0.01, 0.02);
      } },
      { key: 'B', name: 'Paper flutter', brief: 'Slower, papery wingbeats, lighter and drier', make: (v) => {
        const D = v.ms / 1000, flap = 19, w = wander(2, 195);
        const beats = (t) => (0.5 + 0.5 * Math.sin(TWO_PI * flap * t)) ** 6;
        const env = (t) => Math.min(1, t / 0.06, (D - t) / 0.05);
        const paper = shape(grain(bp(noise(D, { seed: 196 }), (t) => 2600 * (1 + 0.2 * w(t)), 0.9), { rate: 1500, depth: 0.85, seed: 197 }), (t) => beats(t) * env(t));
        const air = shape(bp(noise(D, { seed: 198, color: 'pink' }), 700, 1), (t) => beats(t) * env(t));
        return fade(layer([[norm(paper), 0], [norm(air, 0.5), 0]]), 0.01, 0.02);
      } },
    ],
  },
  {
    id: 'shield', sfx: 'SFX-14', hook: 'fx.shield()', name: 'Second Chance',
    when: 'Arming the shield, then the shield catching a slip. Two sounds, one family.', levelDb: -1,
    pair: ['arm', 'absorb'],
    options: [
      { key: 'A', name: 'Bubble shield', brief: 'Arm: a bubble inflates, "fwoomp" + shimmer. Catch: a rubbery "bwomp" and a tink', make: (v) => v.part === 'arm'
        ? room(layer([[norm(lp(tone(0.26, { f: glide(150, 460, 0.2), env: points([[0, 0], [0.15, 1], [0.2, 0.8], [0.26, 0]]), harmonics: [1, 0.3, 0.1] }), 1500)), 0], [norm(whoosh(0.22, { f0: 500, f1: 2500, q: 0.8, peakAt: 0.8, seed: 200 }), 0.35), 0], [glass(91, 201, 0.25, 0.1), 0.13, 0.35], [glass(96, 202, 0.25, 0.1), 0.16, 0.3], [glass(100, 203, 0.25, 0.1), 0.19, 0.25], [norm(bubble({ f0: 1400, tau: 0.012, rise: 1 }), 0.4), 0.205]]), { time: 0.25, wet: 0.18 })
        : room(layer([[jelly(260, 0.22, 210), 0], [glass(100, 211, 0.12, 0.3), 0.012, 0.5], [norm(whoosh(0.08, { f0: 2500, f1: 900, q: 1, peakAt: 0.2, seed: 212 }), 0.3), 0.01]]), { time: 0.2, wet: 0.16 }) },
      { key: 'B', name: 'Crystal dome', brief: 'Arm: a glass dome rings up. Catch: a bright "tingk" off the glass', make: (v) => v.part === 'arm'
        ? room(layer([[norm(whoosh(0.25, { f0: 600, f1: 3500, q: 0.9, peakAt: 0.85, seed: 220 }), 0.4), 0], ...[[86, 0.08], [90, 0.12], [93, 0.16], [98, 0.2]].map(([m, at], k) => [norm(modal({ f: midi(m), partials: GLASS(0.24), attack: 0.025, seed: 221 + k })), at, 0.42 - k * 0.04]), [norm(glitter({ dur: 0.25, count: 10, fLo: 5000, fHi: 9500, seed: 225, tau: 0.04, rising: 0.3 }), 0.25), 0.1]]), { time: 0.3, wet: 0.2 })
        : room(layer([[glass(93, 230, 0.22, 0.8), 0], [norm(modal({ f: midi(81), partials: GLASS(0.1), bend: glide(1.04, 1, 0.01), seed: 231 }), 0.5), 0], [norm(whoosh(0.1, { f0: 3000, f1: 1200, q: 1, peakAt: 0.15, seed: 232 }), 0.25), 0.005]]), { time: 0.22, wet: 0.18 }) },
    ],
  },
  {
    id: 'life', sfx: 'SFX-15', hook: 'fx.life()', name: 'Heart back',
    when: 'A heart restored, a revive, a refill, a gift or a purchase arrives.', levelDb: -1,
    options: [
      { key: 'A', name: 'Heartbeat chime', brief: '"ba-dum, ding!": two warm beats, then a bright major chime', make: () => room(layer([[beat(240, 0.8), 0], [beat(241, 1), 0.13], [marimba(84, 242, 0.22), 0.24, 0.7], [marimba(88, 243, 0.24), 0.24, 0.55], [norm(glitter({ dur: 0.2, count: 8, fLo: 4500, fHi: 8500, seed: 244, tau: 0.045, rising: 0.2 }), 0.25), 0.25]]), { time: 0.25, wet: 0.16 }) },
      { key: 'B', name: 'Bubble-up bell', brief: 'A rising "bwip", then a quick warm major arpeggio', make: () => room(layer([[norm(tone(0.1, { f: glide(500, 1100, 0.06), env: decay(0.003, 0.03), harmonics: [1, 0.15] }), 0.6), 0], [marimba(79, 250, 0.22), 0.06, 0.8], [marimba(83, 251, 0.24), 0.105, 0.75], [marimba(86, 252, 0.24), 0.15, 0.8], [norm(glitter({ dur: 0.2, count: 8, fLo: 4500, fHi: 8500, seed: 253, tau: 0.045, rising: 0.25 }), 0.22), 0.16]]), { time: 0.25, wet: 0.16 }) },
    ],
  },
  {
    id: 'fail', sfx: 'SFX-16', hook: 'fx.fail()', name: 'Pond lost',
    when: 'No hearts left. Gentle but final; nothing like the wrong-pad bounce.', levelDb: -2,
    options: [
      { key: 'A', name: 'Sink & bubbles', brief: '"fwooo… plop. blub, blub": a falling whistle sinks into the pond', make: () => room(layer([[norm(whistle(0.36, glide(950, 330, 0.34), points([[0, 0], [0.02, 0.9], [0.3, 1], [0.36, 0]]), 260, 0.012), 0.6), 0], [norm(bubble({ f0: 330, tau: 0.045, rise: 0.5 })), 0.36], [norm(thump({ f0: 130, f1: 70, sweep: 0.02, tau: 0.03 }), 0.4), 0.36], [norm(bubble({ f0: 420, tau: 0.03, rise: 1.2 }), 0.4), 0.5], [norm(bubble({ f0: 380, tau: 0.03, rise: 1.2 }), 0.3), 0.62], [norm(bubble({ f0: 500, tau: 0.025, rise: 1.3 }), 0.2), 0.72]]), { time: 0.3, wet: 0.2 }) },
      { key: 'B', name: 'Wobble down', brief: 'Three soft wooden notes stepping down, a last wobbly thud', make: () => room(layer([[marimba(76, 270, 0.2), 0, 0.8], [marimba(72, 271, 0.22), 0.16, 0.75], [marimba(69, 272, 0.3), 0.32, 0.85], [jelly(180, 0.3, 273, 9, 0.1), 0.32, 0.45]]), { time: 0.3, wet: 0.2 }) },
    ],
  },
  {
    id: 'landing', sfx: 'SFX-17', hook: 'fx.landing()', name: 'Frog lands (results)',
    when: 'The frog lands on the win card, 0.46 s into the fanfare.', levelDb: -5,
    options: [
      { key: 'A', name: 'Squish land', brief: 'A soft, wet, rubbery "thup"', make: () => room(squish(280), { time: 0.1, wet: 0.1 }) },
      { key: 'B', name: 'Pad bounce', brief: '"thup-oing": the lily pad gives under the frog', make: () => room(layer([[squish(290, 0.03), 0], [jelly(300, 0.2, 291, 14, 0.12), 0.01, 0.5]]), { time: 0.12, wet: 0.1 }) },
    ],
  },
  {
    id: 'star', sfx: 'SFX-18', hook: 'fx.starHit(i)', name: 'Star lands',
    when: 'Up to three stars land on the win card, 160 ms apart, over the fanfare.', levelDb: -3,
    options: [
      { key: 'A', name: 'Glass ting', brief: 'A crisp glass "ting!" per star, C–E–G, with a sparkle', make: (v) => room(layer([[glass([84, 88, 91][v.i], 300 + v.i, 0.2, 0.6), 0], [norm(modal({ f: 900, partials: WOOD(0.012), seed: 303 }), 0.3), 0], [norm(glitter({ dur: 0.15, count: 6, fLo: 5500, fHi: 9500, seed: 304 + v.i, tau: 0.04 }), 0.3), 0.02]]), { time: 0.2, wet: 0.16 }) },
      { key: 'B', name: 'Twinkle', brief: 'A two-note twinkle per star, each one higher', make: (v) => { const [a, b] = [[91, 96], [95, 100], [98, 103]][v.i]; return room(layer([[norm(modal({ f: midi(a), partials: BELL(0.06), seed: 310 + v.i }), 0.6), 0], [norm(modal({ f: midi(b), partials: BELL(0.18), seed: 313 + v.i })), 0.028], [norm(click({ hz: 7000, tau: 0.0004, seed: 316 }), 0.3), 0.028], [norm(glitter({ dur: 0.12, count: 5, fLo: 6000, fHi: 10000, seed: 317 + v.i, tau: 0.035 }), 0.25), 0.04]]), { time: 0.2, wet: 0.16 }); } },
    ],
  },
];
