/* Domino Path — sound + haptic feedback.
 *
 * Every sound is SYNTHESIZED with the Web Audio API, except the six board sounds
 * borrowed from Meowdoku for local builds (see "samples" below). The palette is a gentle frog pond, built from a few
 * primitives — a water-droplet "ploop" (drop), a cute frog voice (croak), rising
 * bubbles, and filtered-noise splashes/scratches — all threaded through a light
 * "pond echo" delay. Placing a pad drops water; drawing an ✕ is two pencil
 * scratches; a patch locking in is a happy rising "ribbit!"; a rule break sinks
 * with a bubbly glug; the win is a little dusk chorus of frogs over a splash.
 *
 * Design rules: short, SOFT, kid-friendly and FROGGY — the croak's ribbit
 * character comes from a ~24 Hz AMPLITUDE tremolo (the throaty "rrr" pulse) on a
 * rounded triangle tone, NOT from pitch-rasp (which sounded harsh). The error is a
 * rounded sinking glug, never a buzzer. Audio is created lazily and only after a
 * user gesture (browsers block autoplay), via unlock().
 * Haptics piggyback on the same events and no-op on desktop. Sound and haptics
 * are independently mutable; the choice persists.
 */

import { NATIVE, PLATFORM } from './native.js';

const KEY = 'dominopath.settings.v1';

// Inside the Capacitor app. The Android app has its own haptics
// (android/.../PondHaptics.java, injected as window.PondHaptics before the page
// loads): a whole [gap, on, …] pattern goes to the system vibrator in ONE call,
// so it keeps its timing however busy the page is — navigator.vibrate steps
// through a pattern on the page's own timers, and a long frame under the win
// screen pushed every later drum hit late — and a short tick plays as the
// phone's crisp click primitive where it has one. Without the bridge (an older
// APK) Android falls back to navigator.vibrate; the @capacitor/haptics package
// is installed for the VIBRATE permission its manifest merges in, which both
// need. iOS has no vibrate at all, so the app drives the Taptic Engine through
// the plugin, loaded only there.
const NATIVE_IOS = NATIVE && PLATFORM === 'ios';
let taptic = null;   // @capacitor/haptics, once loaded
if (NATIVE_IOS) import('@capacitor/haptics').then((m) => { taptic = m; }).catch(() => {});
const pondHaptics = (() => {
  try {
    const h = typeof window !== 'undefined' ? window.PondHaptics : null;
    return h && typeof h.play === 'function' ? h : null;
  } catch { return null; }
})();

let ctx = null;
let master = null;
let echo = null;      // shared feedback-delay "pond echo" send
let settings = load();
let lastPaint = -1e9;  // when a drag last made its scratch (fx.paint spaces them out)
let lastPaintBuzz = -1e9; // …and when it last ticked the motor

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      return { sound: s.sound !== false, haptics: s.haptics !== false };
    }
  } catch { /* private mode */ }
  return { sound: true, haptics: true };
}

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* ignore */ }
}

const MASTER = 0.82;

// Making the context costs a frame or more on a phone (~100 ms at a 6x CPU
// throttle), so fx.warm() makes it while the welcome screen waits rather than
// on the first tap. Made before any gesture it starts suspended; unlock()
// resumes it.
function audio() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = MASTER;
  master.connect(ctx.destination);
  return ctx;
}

// a delay with feedback — the light pond echo the panel asked for
function makeEcho(c, out) {
  const d = c.createDelay(0.5);
  d.delayTime.value = 0.07;
  const fb = c.createGain();
  fb.gain.value = 0.25;
  const wet = c.createGain();
  wet.gain.value = 0.9;
  d.connect(fb); fb.connect(d);
  d.connect(wet); wet.connect(out);
  return d;
}

// the live context's one shared echo
function echoSend() {
  const c = audio();
  if (!c) return null;
  if (!echo) echo = makeEcho(c, master);
  return echo;
}

/* Where the primitives below build: the live context, or — while a cue is
   being pre-rendered (see "pre-rendered cues") — an offline one. */
let bus = null;   // { c, out, echo } while rendering offline
const ctxNow = () => (bus ? bus.c : audio());
const outNow = () => (bus ? bus.out : master);
const echoNow = () => (bus ? bus.echo : echoSend());

/** Resume/create the context — call from a real user gesture (first tap). */
function unlock() {
  const c = audio();
  if (c && c.state === 'suspended' && !hidden()) c.resume().catch(() => {});
  loadSamples();
  // prime the iOS Safari haptic element on the first gesture (nothing else uses it)
  if (!NATIVE_IOS && typeof navigator !== 'undefined' && typeof navigator.vibrate !== 'function') ensureHapticSwitch();
}

/* A running AudioContext keeps the phone's audio output open even when nothing
   plays, so it is suspended while the app is in the background and resumed on
   the way back. Capacitor sends `pause`/`resume` on the document as well as
   the page going hidden; either is enough. */
function sleepAudio() {
  if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
  cancelBuzz();
}
function wakeAudio() {
  if (ctx && ctx.state === 'suspended' && settings.sound) ctx.resume().catch(() => {});
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => (hidden() ? sleepAudio() : wakeAudio()));
  document.addEventListener('pause', sleepAudio);
  document.addEventListener('resume', wakeAudio);
}

/* ------------------------------------------------------------------ haptics
 * iOS Safari does NOT implement the Vibration API — navigator.vibrate is
 * undefined on iPhone, so the old buzz() silently did nothing there. The only
 * way to get real haptics from a mobile-Safari web page (iOS 17.4+) is a
 * documented trick: an iOS-style "switch" checkbox fires a subtle system haptic
 * every time it toggles. We keep one hidden switch in the DOM and .click() its
 * <label> to emit a tick. On Android we use the Vibration API as before; this
 * element is inert everywhere else. */
let hapticLabel = null;

function ensureHapticSwitch() {
  if (hapticLabel || typeof document === 'undefined' || !document.body) return hapticLabel;
  const label = document.createElement('label');
  label.setAttribute('aria-hidden', 'true');
  // visually hidden but kept in the layout/render tree (the haptic won't fire
  // for a display:none control), and non-interactive to real pointers
  label.style.cssText =
    'position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;' +
    'overflow:hidden;clip:rect(0 0 0 0);opacity:0;pointer-events:none;';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', ''); // iOS-only attribute: renders a haptic switch
  input.tabIndex = -1;
  label.appendChild(input);
  document.body.appendChild(label);
  hapticLabel = label;
  return label;
}

// A single system tick on iOS. Fired `count` times (spaced out) so heavier
// events read as a stronger buzz — iOS gives a fixed tick per toggle, it has no
// pattern/intensity control like the Vibration API.
function iosHaptic(count = 1) {
  const label = ensureHapticSwitch();
  if (!label) return;
  for (let i = 0; i < count; i++) {
    if (i === 0) { try { label.click(); } catch { /* ignore */ } }
    else setTimeout(() => { try { label.click(); } catch { /* ignore */ } }, i * 60);
  }
}

// Turn a Vibration-API pattern (a number of ms, or a [gap,on,gap,on…] array)
// into an iOS tick count so both platforms feel proportional.
function ticksFor(pattern) {
  if (Array.isArray(pattern)) {
    const ons = pattern.filter((v, i) => i % 2 === 1 && v > 0);
    if (!ons.length) return 1;
    const strongest = Math.max(...ons);
    if (strongest >= 40 || ons.length >= 4) return 3;
    if (strongest >= 20 || ons.length >= 2) return 2;
    return 1;
  }
  const ms = Number(pattern) || 0;
  if (ms >= 40) return 3;
  if (ms >= 20) return 2;
  return 1;
}

/* --------------------------------------------------------------- primitives */

// One enveloped oscillator voice. `glide` bends the pitch to a second frequency;
// `sendEcho` also feeds the pond delay.
function voice({
  type = 'sine', f = 440, glide = null, glideMs = null, delay = 0,
  attack = 0.006, decay = 0.16, peak = 0.2,
  filterType = null, filterF = 900, filterQ = 0.7, detune = 0, sendEcho = false,
}) {
  const c = ctxNow();
  if (!c) return;
  const t = c.currentTime + delay;
  const osc = c.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(f, t);
  if (glide) {
    const gt = t + (glideMs != null ? glideMs / 1000 : attack + decay);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, glide), gt);
  }
  if (detune) osc.detune.setValueAtTime(detune, t);

  let node = osc;
  if (filterType) {
    const bq = c.createBiquadFilter();
    bq.type = filterType;
    bq.frequency.setValueAtTime(filterF, t);
    bq.Q.value = filterQ;
    osc.connect(bq);
    node = bq;
  }

  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  node.connect(g);
  g.connect(outNow());
  if (sendEcho) { const e = echoNow(); if (e) g.connect(e); }
  osc.start(t);
  osc.stop(t + attack + decay + 0.08);
}

// The fading white noise a burst is cut from, made once per length rather than
// filled sample by sample on every tap (a splash is ~11k random numbers).
const noiseBufs = new Map();
function noiseBuf(c, dur) {
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  let buf = noiseBufs.get(len);
  if (!buf) {
    buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    noiseBufs.set(len, buf);
  }
  return buf;
}

// A short filtered noise burst — the water "tick" / splash texture.
function noise({ delay = 0, dur = 0.12, peak = 0.14, type = 'bandpass', freq = 1400, freqTo = null, q = 0.9 }) {
  const c = ctxNow();
  if (!c) return;
  const t = c.currentTime + delay;
  const src = c.createBufferSource();
  src.buffer = noiseBuf(c, dur);
  const bq = c.createBiquadFilter();
  bq.type = type;
  bq.frequency.setValueAtTime(freq, t);
  if (freqTo) bq.frequency.exponentialRampToValueAtTime(Math.max(1, freqTo), t + dur);
  bq.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(bq); bq.connect(g); g.connect(outNow());
  src.start(t);
  src.stop(t + dur + 0.02);
}

/* ------------------------------------------------------- pre-rendered cues
 * Building a synthesized sound is main-thread work: every voice is an
 * oscillator, a filter and a gain, and a patch locking in on a combo is about
 * forty nodes. Measured at a 6x CPU throttle, a patch's sound cost ~20 ms
 * inside the tap, before the pad could be drawn. So each board cue is rendered
 * ONCE into a buffer on an OfflineAudioContext (the rendering runs off the main
 * thread) and every later play is a single buffer source. fx.warm() renders
 * the common ones while the welcome screen waits; any other plays live the
 * first time and renders in the next idle slice. The echo is linear, so baking it into each
 * cue sounds the same as feeding the one shared delay line. */
const renders = new Map();   // key -> AudioBuffer, or true while it renders
const RENDER_CAP = 64;       // ~150 KB each; the oldest is dropped past this

function prerender(key, seconds, build) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const c = audio();
  if (!OAC || !c || renders.has(key)) return;
  renders.set(key, true);
  let oc;
  try {
    oc = new OAC(1, Math.ceil(c.sampleRate * seconds), c.sampleRate);
    const out = oc.createGain();
    out.gain.value = MASTER;
    out.connect(oc.destination);
    bus = { c: oc, out, echo: makeEcho(oc, out) };
    build();
  } catch {
    renders.delete(key);
    return;
  } finally {
    bus = null;
  }
  const done = (buf) => {
    renders.set(key, buf);
    while (renders.size > RENDER_CAP) renders.delete(renders.keys().next().value);
  };
  const p = oc.startRendering();
  if (p && p.then) p.then(done, () => renders.delete(key));
  else oc.oncomplete = (e) => done(e.renderedBuffer);   // old WebKit
}

// Play a cue: its buffer once rendered; before that, live, with its render
// queued for idle time (rendering it inside the tap would build it twice there).
const idleSlice = (fn) => (window.requestIdleCallback || ((cb) => setTimeout(cb, 40)))(fn, { timeout: 1500 });
function cue([key, seconds, build]) {
  const c = audio();
  if (!c) return;
  const buf = renders.get(key);
  if (buf instanceof AudioBuffer) {
    renders.delete(key);
    renders.set(key, buf);   // most recently used last
    const src = c.createBufferSource();
    src.buffer = buf;
    src.connect(c.destination);
    src.start();
    return;
  }
  build();
  if (!buf) idleSlice(() => prerender(key, seconds, build));
}

/* ------------------------------------------------------------------ samples
 * LOCAL BUILDS ONLY — these are Meowdoku's own in-game sounds, copied from
 * research2/meowdoku_assets/audio/sfx (as MP3 so iOS Safari can decode them).
 * They are not ours to ship. Only the generic board sounds are used: no cat
 * voices. Each plays at Meowdoku's own mix level; until a file has loaded, the
 * synth voice it replaces plays instead. */
const SAMPLES = {
  pad: 'mark_cat',        // placing a piece on the board
  mark: 'mark_x_2',       // drawing an ✕
  unmark: 'unmark_x_2',   // clearing a cell
  wrong: 'mark_wrong_1',  // a wrong move
  win: 'level_win',
  fail: 'level_fail',
  // The victory drum. NOT Meowdoku: mixed from VSCO-2 Community Edition (CC0,
  // github.com/sgossner/VSCO-2-CE) — marching snare roll, timpani, bass drum and
  // crash, cut to the default drumroll() beat (5 hits, 0.3 s apart).
  royal: 'royal_drums',
  hop: 'mosskip_hop', // EZduzziteh's CC0 plup, softened for Mosskip's takeoff
};
const buffers = {};
const leads = {};     // seconds of near-silence before the sound proper
let samplesRequested = false;
let bytes = null;     // the files' raw bytes, fetched ahead of the first gesture

// The board sounds answer a finger, so they start on their first audible sample
// (an MP3 opens on encoder padding, mark_cat on ~17 ms of it). The win, fail and
// drum files keep their timing: it is laid out against the animations.
const TRIM = new Set(['pad', 'mark', 'unmark', 'wrong', 'hop']);

function fetchBytes() {
  if (!bytes) {
    bytes = {};
    for (const [key, file] of Object.entries(SAMPLES)) {
      bytes[key] = fetch(`${import.meta.env.BASE_URL}sfx/${file}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)));
      bytes[key].catch(() => { /* keep the synth fallback */ });
    }
  }
  return bytes;
}

function leadOf(buf) {
  const data = buf.getChannelData(0);
  const max = Math.min(data.length, Math.floor(buf.sampleRate * 0.08));
  for (let i = 0; i < max; i++) {
    if (Math.abs(data[i]) > 0.004) return Math.max(0, i / buf.sampleRate - 0.002);
  }
  return 0;
}

function loadSamples() {
  const c = audio();
  if (!c || samplesRequested) return;
  samplesRequested = true;
  const got = fetchBytes();
  for (const key of Object.keys(SAMPLES)) {
    got[key]
      .then((data) => new Promise((ok, bad) => c.decodeAudioData(data, ok, bad)))
      .then((buf) => {
        leads[key] = TRIM.has(key) ? leadOf(buf) : 0;
        buffers[key] = buf;
      })
      .catch(() => { /* keep the synth fallback */ });
  }
}

// Play a loaded sample straight to the output (not through `master`, so it keeps
// Meowdoku's level). Returns false when it isn't loaded, so the caller can fall back.
function sample(key, level = null) {
  const c = audio();
  const buf = buffers[key];
  if (!c || !buf) return false;
  const src = c.createBufferSource();
  src.buffer = buf;
  if (level == null) src.connect(c.destination);
  else {
    const gain = c.createGain();
    gain.gain.value = level;
    src.connect(gain);
    gain.connect(master);
    src.onended = () => { src.disconnect(); gain.disconnect(); };
  }
  src.start(0, leads[key] || 0);
  return true;
}

function play(fn) {
  if (!settings.sound) return;
  try { unlock(); fn(); } catch { /* never let audio break the game */ }
}

/* A new vibrate() REPLACES the pattern still playing, so a single tick landing
   inside a patterned cue (a drag's tick just after a patch locks in) would cut
   the felt reward short and add nothing of its own. Ticks step aside while a
   pattern runs; every patterned cue always fires. */
let buzzUntil = 0;
const taptics = [];

/* One tap can set off several patterned cues at once: the winning pad also
   completes a patch and joins the trail, so the patch reward, the "it
   connects" zip and the victory drum all arrive in one task. Each new pattern
   replaces the one playing, so whichever came last used to win and the rest
   were cut to their first pulse. Patterns that land together — in the same
   task, however long it runs on a slow phone, or within TOGETHER_MS — now keep
   the strongest (the most buzzing time) and drop the others whole. */
const TOGETHER_MS = 50;
let lastPattern = { t: -1e9, weight: 0 };
let patternTask = false;   // a pattern has played in the task still running
const weightOf = (pattern) => pattern.reduce((a, v, i) => (i % 2 === 1 ? a + (Number(v) || 0) : a), 0);

/* The patterns here are written [gap, on, gap, on…] (Android's own Vibrator
   order: the drum roll is five hits 300 ms apart). The Vibration API reads its
   array the other way round — it starts with a buzz — so each pattern is handed
   over with its opening gap in front of a zero-length buzz. Passed as written,
   every pause buzzed and every hit was silent: the drum roll was four 270 ms
   rumbles and a non-final star hit did nothing at all. */
function toVibrate(pattern) {
  if (!Array.isArray(pattern)) return pattern;
  return pattern[0] === 0 ? pattern.slice(1) : [0, ...pattern];
}

function cancelBuzz() {
  buzzUntil = 0;
  lastPattern = { t: -1e9, weight: 0 };
  while (taptics.length) clearTimeout(taptics.pop());
  if (pondHaptics) try { pondHaptics.cancel(); } catch { /* ignore */ }
}

// The iOS app: each "on" stretch of the pattern becomes one Taptic impact at its
// offset, heavier the longer it was meant to buzz.
function tapticPattern(pattern) {
  if (!taptic) return;
  const { Haptics, ImpactStyle } = taptic;
  const list = Array.isArray(pattern) ? pattern : [0, pattern];
  let at = 0;
  list.forEach((ms, i) => {
    const v = Number(ms) || 0;
    if (i % 2 === 1 && v > 0) {
      const style = v >= 40 ? ImpactStyle.Heavy : v >= 18 ? ImpactStyle.Medium : ImpactStyle.Light;
      const go = () => { Haptics.impact({ style }).catch(() => {}); };
      if (at <= 0) go(); else taptics.push(setTimeout(go, at));
    }
    at += v;
  });
}

function buzz(pattern) {
  if (!settings.haptics || hidden()) return;
  const t = now();
  if (Array.isArray(pattern)) {
    const weight = weightOf(pattern);
    const together = patternTask || t - lastPattern.t < TOGETHER_MS;
    if (together && weight <= lastPattern.weight) return;
    lastPattern = { t, weight };
    if (!patternTask) {
      patternTask = true;
      Promise.resolve().then(() => { patternTask = false; });
    }
    buzzUntil = t + pattern.reduce((a, v) => a + (Number(v) || 0), 0);
  } else if (t < buzzUntil) return;
  // The Android app: the pattern as written, played whole by the system.
  if (pondHaptics) {
    try { pondHaptics.play(Array.isArray(pattern) ? pattern.join(',') : `0,${pattern}`); return; } catch { /* fall back to vibrate */ }
  }
  if (NATIVE_IOS) {
    while (taptics.length) clearTimeout(taptics.pop());
    try { tapticPattern(pattern); } catch { /* never let haptics break play */ }
    return;
  }
  // Android & anything with the Vibration API: rich patterns work natively.
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(toVibrate(pattern));
      return;
    }
  } catch { /* fall through to the iOS path */ }
  // iOS Safari (no Vibration API) — the switch-tick hack.
  try { iosHaptic(ticksFor(pattern)); } catch { /* never let haptics break play */ }
}

// A water droplet "ploop": a resonant sine that bends UP as the cavity closes,
// topped with a tiny surface tick. The signature sound of something touching the
// pond — used every time a lilypad is set down.
function drop({ f = 760, delay = 0, peak = 0.18, decay = 0.12, echo = false }) {
  voice({
    type: 'sine', f: f * 0.55, glide: f * 1.5, glideMs: 55,
    delay, attack: 0.003, decay, peak,
    filterType: 'lowpass', filterF: f * 2.4, filterQ: 4, sendEcho: echo,
  });
  noise({ delay, dur: 0.012, peak: peak * 0.4, type: 'highpass', freq: 3200 });
}

// A cute, unmistakably FROGGY voice. The signature is a fast AMPLITUDE tremolo
// (~24 Hz) — the throaty "rrr" pulse of a real ribbit — riding a rounded triangle
// tone through a soft formant + lowpass, so it stays friendly and never buzzy
// (the old harsh version modulated PITCH with a saw; this pulses the volume of a
// mellow tone instead). The pitch dips then springs up for the "rə-BBIT" contour.
function croak({ f = 230, delay = 0, dur = 0.18, peak = 0.16, rise = true }) {
  const c = ctxNow(); if (!c) return;
  const t = c.currentTime + delay;
  const osc = c.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(f * 0.9, t);
  osc.frequency.linearRampToValueAtTime(f * 0.82, t + dur * 0.45);          // little dip
  osc.frequency.linearRampToValueAtTime((rise ? 1.18 : 0.92) * f, t + dur); // spring up
  // vocal-tract colour, then a mellow lowpass so no edgy partials get through
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass'; bp.frequency.value = f * 2.6; bp.Q.value = 1.5;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 1500;
  // overall attack/decay envelope
  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(peak, t + 0.025);
  env.gain.setValueAtTime(peak, t + dur * 0.5);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  // the froggy trill: a gain node whose level pulses at ~24 Hz
  const trem = c.createGain();
  trem.gain.value = 0.62;
  const lfo = c.createOscillator();
  lfo.type = 'sine';
  lfo.frequency.value = 24;
  const lfoDepth = c.createGain();
  lfoDepth.gain.value = 0.42;
  lfo.connect(lfoDepth); lfoDepth.connect(trem.gain);
  osc.connect(bp); bp.connect(lp); lp.connect(env); env.connect(trem); trem.connect(outNow());
  const e = echoNow(); if (e) trem.connect(e);
  osc.start(t); osc.stop(t + dur + 0.05);
  lfo.start(t); lfo.stop(t + dur + 0.05);
}

// Rising underwater bubbles — a run of little up-chirp blips, for shimmer on a win.
function bubbles(n = 5, delay = 0) {
  for (let i = 0; i < n; i++) {
    const f = 300 + i * 130 + (i % 2) * 40;
    voice({
      type: 'sine', f: f * 0.7, glide: f * 1.4, glideMs: 45,
      delay: delay + i * 0.06, attack: 0.004, decay: 0.09, peak: 0.06,
      filterType: 'bandpass', filterF: f, filterQ: 3, sendEcho: true,
    });
  }
}

/* --------------------------------------------------------- the board's cues
 * The synthesized sounds the board plays again and again, each as the
 * [key, seconds, build] that cue() takes. `seconds` covers the sound and its
 * echo tail; the key names every variant that sounds different. */
const CUES = {
  // a lilypad meeting the water: a run of placements climbs in pitch
  pad: (streak) => {
    const s = Math.min(streak, 8);
    return [`pad${s}`, 0.26, () => drop({ f: 700 + s * 46, peak: 0.18 })];
  },
  mark: () => ['mark', 0.18, () => {
    noise({ delay: 0,     dur: 0.06, peak: 0.1, type: 'bandpass', freq: 2800, freqTo: 1600, q: 0.7 });
    noise({ delay: 0.055, dur: 0.06, peak: 0.09, type: 'bandpass', freq: 2500, freqTo: 1400, q: 0.7 });
  }],
  paint: () => ['paint', 0.1, () => noise({ dur: 0.045, peak: 0.085, type: 'bandpass', freq: 2700, freqTo: 1700, q: 0.8 })],
  clear: () => ['clear', 0.2, () => voice({ type: 'sine', f: 520, glide: 300, glideMs: 80, attack: 0.003, decay: 0.09, peak: 0.1, filterType: 'lowpass', filterF: 1600 })],
  // the patch's pitch rises with the patches done and the combo alike, and the
  // combo adds up to five sparkle droplets
  patch: (step, combo) => {
    const pitch = Math.min(step, 10) + Math.min(combo - 1, 6);
    const extra = Math.min(combo - 1, 5);
    return [`patch${pitch}.${extra}`, 1, () => {
      const k = Math.pow(2, pitch / 12);
      croak({ f: 235 * k, dur: 0.17, peak: 0.16, rise: true });
      drop({ f: 1150 * k, delay: 0.16, peak: 0.06, echo: true });
      for (let i = 0; i < extra; i++) {
        drop({ f: 1400 * k * Math.pow(2, i / 12), delay: 0.16 + (i + 1) * 0.05, peak: 0.05, echo: true });
      }
    }];
  },
  connect: () => ['connect', 0.7, () => {
    voice({ type: 'sine', f: 520, glide: 1180, glideMs: 150, attack: 0.004, decay: 0.2, peak: 0.13, filterType: 'lowpass', filterF: 2600, sendEcho: true });
    voice({ type: 'triangle', f: 780, glide: 1560, glideMs: 150, attack: 0.005, decay: 0.16, peak: 0.05, sendEcho: true });
  }],
  error: () => ['error', 0.4, () => {
    voice({ type: 'sine', f: 260, glide: 120, glideMs: 200, attack: 0.004, decay: 0.22, peak: 0.15, filterType: 'lowpass', filterF: 700, filterQ: 2 });
    voice({ type: 'sine', f: 180, glide: 90, glideMs: 220, detune: 6, attack: 0.006, decay: 0.24, peak: 0.1, filterType: 'lowpass', filterF: 500 });
    noise({ delay: 0.02, dur: 0.18, peak: 0.05, type: 'lowpass', freq: 600, freqTo: 200 });
  }],
  ui: () => ['ui', 0.18, () => voice({ type: 'triangle', f: 420, attack: 0.002, decay: 0.08, peak: 0.09, filterType: 'lowpass', filterF: 1200, filterQ: 1.5 })],
  // ~8 Hz wingbeats, two detuned blips each, swelling across the flight
  wings: (beats) => [`wings${beats}`, beats * 0.12 + 0.1, () => {
    for (let i = 0; i < beats; i++) {
      const t = i * 0.12;
      const swell = 0.5 + 0.5 * Math.sin((i / beats) * Math.PI);
      voice({
        type: 'sawtooth', f: 196, delay: t, attack: 0.004, decay: 0.055,
        peak: 0.035 * swell, filterType: 'bandpass', filterF: 620, filterQ: 5.5,
      });
      voice({
        type: 'sawtooth', f: 203, delay: t + 0.012, attack: 0.004, decay: 0.05,
        peak: 0.026 * swell, filterType: 'bandpass', filterF: 880, filterQ: 6,
      });
    }
  }],
};

/* What fx.warm() renders ahead, in the order a pond needs them. A cue a sound
   file stands in for is left out while that file is in SAMPLES. */
function warmList() {
  const list = [CUES.ui(), CUES.patch(0, 1), CUES.connect()];
  if (!SAMPLES.pad) list.push(CUES.pad(0));
  if (!SAMPLES.mark) list.push(CUES.mark(), CUES.paint());
  if (!SAMPLES.unmark) list.push(CUES.clear());
  if (!SAMPLES.wrong) list.push(CUES.error());
  for (let s = 1; s <= 10; s++) list.push(CUES.patch(s, 1));
  if (!SAMPLES.pad) for (let s = 1; s <= 8; s++) list.push(CUES.pad(s));
  return list;
}

/* ------------------------------------------------------------------ voices
 * Every cue buzzes before it sounds: building a live sound can take a few
 * milliseconds, and the finger should not wait on it. */

const fx = {
  unlock,
  // Fetch the sound files' bytes ahead of the first gesture (the context that
  // decodes them can only start inside one), so the first pad already plays
  // its real sound.
  preload: fetchBytes,

  /* Once the first screen is up: fetch the sound files, make the audio context
     (on a phone that costs a frame or more, and it used to land on the first
     tap), decode the files and pre-render the board's cues, one per idle slice
     so none of it is a long task. */
  warm() {
    fetchBytes();
    idleSlice(() => {
      if (!audio()) return;
      loadSamples();
      const todo = warmList();
      const next = () => {
        const w = todo.shift();
        if (!w) return;
        try { prerender(...w); } catch { /* it will play live instead */ }
        idleSlice(next);
      };
      idleSlice(next);
    });
  },

  getSettings: () => ({ ...settings }),
  setSound(on) { settings.sound = !!on; persist(); if (on) unlock(); },
  setHaptics(on) { settings.haptics = !!on; persist(); if (!on) cancelBuzz(); },
  toggleSound() { this.setSound(!settings.sound); return settings.sound; },

  // a lilypad meeting the water — a bright droplet "ploop"; a fast run of
  // placements climbs in pitch so a streak becomes a little rising phrase
  placePad(streak = 0) {
    buzz(12);
    play(() => sample('pad') || cue(CUES.pad(streak)));
  },

  // drawing the ✕ — two quick pencil scratches, timed to the two strokes of the
  // mark drawing on (styles.css draw-x). Tight and short, with one firm tick, the
  // way Meowdoku answers every touch: the feedback is over before the finger is.
  mark() {
    buzz(10);
    play(() => sample('mark') || cue(CUES.mark()));
  },

  // one cell of a drag — a single short scritch. Meowdoku vibrates only for the
  // cell under the finger, not the ones filled in behind a fast swipe, and so
  // does this; the sound is spaced out so a quick drag reads as a run of ticks
  // rather than one long hiss.
  paint(current = true) {
    const t = now();
    // a motor needs ~40 ms to start and stop a pulse: ticks closer than that
    // blur into one long buzz (and in the iOS app each is a bridge call)
    if (current && t - lastPaintBuzz >= 45) {
      lastPaintBuzz = t;
      buzz(8);
    }
    if (t - lastPaint >= 32) {
      lastPaint = t;
      play(() => sample('mark') || cue(CUES.paint()));
    }
  },

  // lifting a pad back off the water — a small downward plip
  clearCell() {
    buzz(8);
    play(() => sample('unmark') || cue(CUES.clear()));
  },

  // a patch just locked in — a happy little "ribbit!" that climbs in pitch as
  // more patches complete (the dopamine drip), with a bright water plip on top.
  // `combo` escalates a fast streak: pitch rises further and a sparkle arpeggio
  // of extra droplets fans out, so a run of quick completions feels euphoric.
  regionComplete(step = 0, combo = 1) {
    buzz(combo > 1 ? [0, 10, 20, 10, 20, 12] : [0, 12, 26, 12]);
    play(() => cue(CUES.patch(step, combo)));
  },

  // "it connects!" — two separate stretches of trail just joined. A quick bright
  // upward zip, like a current running down the newly-linked wire.
  connect() {
    buzz([0, 10, 16, 10]);
    play(() => cue(CUES.connect()));
  },

  // a rule break — the pads sink: a soft, bubbly downward glug, never a buzzer
  error() {
    buzz([0, 40, 50, 40]);
    play(() => sample('wrong') || cue(CUES.error()));
  },

  /**
   * The victory drum — the frog beating out a solved pond from the pad it is
   * already sitting on (see FrogDrummer). This IS the celebration, not a
   * flourish under one, so it is written as a played phrase: five hits on the
   * beat, alternating a low body thump and a higher one the way two paws
   * alternate, the last accented and left to ring under a happy ribbit.
   *
   * Scheduled in one pass rather than driven a beat at a time, so the drawn beat
   * and the heard beat share a start and neither can drift from the other.
   * `gap` must stay in step with the drumbeat keyframes in styles.css.
   */
  drumroll(beats = 5, gap = 0.3) {
    buzz([0, 32, 268, 22, 278, 22, 278, 22, 278, 46]);
    play(() => {
      // the recorded royal drums only fit the default beat
      if (beats === 5 && gap === 0.3 && sample('royal')) {
        croak({ f: 250, delay: beats * gap, dur: 0.2, peak: 0.17, rise: true });
        return;
      }
      for (let i = 0; i < beats; i++) {
        const last = i === beats - 1;
        const f = i % 2 === 0 ? 132 : 172; // left paw, right paw
        voice({
          type: 'sine', f, glide: f * 0.42, glideMs: last ? 200 : 120,
          delay: i * gap, attack: 0.003, decay: last ? 0.44 : 0.2,
          peak: last ? 0.34 : 0.26, filterType: 'lowpass', filterF: 900, filterQ: 1.2,
        });
        // the skin's slap over the shell's body
        voice({
          type: 'triangle', f: f * 2.4, glide: f * 1.1, glideMs: 90,
          delay: i * gap, attack: 0.002, decay: 0.1, peak: last ? 0.11 : 0.08,
          filterType: 'lowpass', filterF: 1400,
        });
        noise({ delay: i * gap, dur: last ? 0.14 : 0.07, peak: last ? 0.09 : 0.055, type: 'bandpass', freq: 2100, freqTo: 900, q: 0.9 });
      }
      // and the frog's own last word over the ring-out
      croak({ f: 250, delay: beats * gap, dur: 0.2, peak: 0.17, rise: true });
      bubbles(5, beats * gap + 0.05);
    });
  },

  // A soft, short plup for a jump, separate from the character's voice.
  hop() {
    if (hidden()) return;
    play(() => {
      if (sample('hop', 0.9)) return;
      // A quiet rounded pop while decoding; never fall back to the old croak.
      voice({ type: 'sine', f: 420, glide: 740, glideMs: 65, attack: 0.008, decay: 0.13, peak: 0.075 });
    });
  },

  // the frog call — the two-syllable "rə-BBIT!", a low grain then a rising one,
  // each with the throaty tremolo trill. Cute, not startling.
  ribbit(delay = 0) {
    play(() => {
      croak({ f: 200, dur: 0.15, peak: 0.15, rise: false, delay });
      croak({ f: 250, dur: 0.18, peak: 0.16, rise: true, delay: delay + 0.14 });
    });
  },

  // a water splash — a low plop with a spray tail
  splash() {
    play(() => {
      voice({ type: 'sine', f: 150, glide: 80, glideMs: 120, attack: 0.004, decay: 0.14, peak: 0.09, filterType: 'lowpass', filterF: 700 });
      noise({ dur: 0.24, peak: 0.11, type: 'bandpass', freq: 1500, freqTo: 400, q: 1.1 });
    });
  },

  // the pond is solved — the frog has found its way home. THREE cute ribbits
  // climbing a little in pitch, over a soft splash. (Replaces the old bubble
  // shimmer, which read as electronic — this is pure, happy frog.)
  win() {
    buzz([0, 25, 35, 25, 35, 55]);
    play(() => {
      if (sample('win')) return;
      this.splash();
      [0, 1, 2].forEach((i) => croak({
        f: 210 * Math.pow(2, i / 12),
        delay: 0.06 + i * 0.32,
        dur: 0.2, peak: 0.17, rise: true,
      }));
    });
  },

  // a power-up fires — a bright, magical sparkle: a quick rising run of droplets
  // with a shimmer of bubbles over the top, so an assist feels like a lift.
  powerup() {
    buzz([0, 10, 18, 10, 18, 12]);
    play(() => {
      [0, 1, 2].forEach((i) => drop({ f: 720 * Math.pow(2, i / 6), delay: i * 0.05, peak: 0.12, echo: true }));
      bubbles(4, 0.06);
    });
  },

  /**
   * The frog's touchdown on the pond-cleared screen — the beat the whole
   * celebration hangs off. A low thud with the body of a drum, a slap of water
   * over the top, and a fast downward pitch bend so it reads as weight arriving
   * rather than a note being played.
   */
  landing() {
    buzz([0, 45, 30, 20]);
    play(() => {
      voice({ type: 'sine', f: 150, glide: 46, glideMs: 190, attack: 0.004, decay: 0.34, peak: 0.34 });
      voice({ type: 'triangle', f: 320, glide: 110, glideMs: 130, attack: 0.003, decay: 0.18, peak: 0.13, filterType: 'lowpass', filterF: 900 });
      this.splash();
      bubbles(5, 0.05);
    });
  },

  /**
   * A star slamming into the pond-cleared screen. `i` is 0-based, and the pitch
   * climbs a fourth per star so three of them land as a rising figure instead of
   * the same hit three times — the third is the one that should feel earned, so
   * it also gets the longest tail.
   */
  starHit(i = 0) {
    const last = i >= 2;
    buzz(last ? [0, 40, 25, 40] : [0, 22]);
    play(() => {
      const f = 660 * Math.pow(2, i / 2.4);
      voice({ type: 'triangle', f, glide: f * 1.5, glideMs: 70, attack: 0.003, decay: last ? 0.4 : 0.22, peak: 0.16, sendEcho: true });
      voice({ type: 'sine', f: f * 2, delay: 0.015, attack: 0.002, decay: last ? 0.3 : 0.16, peak: 0.08, sendEcho: true });
      // the impact under the chime
      voice({ type: 'sine', f: 190, glide: 80, glideMs: 90, attack: 0.003, decay: 0.16, peak: 0.14 });
      if (last) bubbles(6, 0.04);
    });
  },

  /**
   * The dragonfly's wings, for as long as it is on the pond (see flyReveal).
   *
   * A held drone would read as a machine, so this is a fast train of very short
   * bandpassed blips — one per wingbeat, at the same ~8Hz the wings are drawn
   * beating — which the ear fuses into a flutter. Two slightly detuned voices per
   * beat give it the beating-against-itself quality real wings have. Scheduled up
   * front rather than looped, so nothing needs stopping if the flight is cut
   * short; `ms` just says how much to schedule. Up to 48 voices, so it is a
   * pre-rendered cue (CUES.wings): built live, that was a hitch as the
   * dragonfly took off.
   */
  wings(ms = 1200) {
    play(() => cue(CUES.wings(Math.min(24, Math.max(1, Math.round(ms / 120))))));
  },

  // Second Chance — arming or spending the shield: a soft protective "shwing", a
  // clean bandpassed upward glide that reads as a ward going up.
  shield() {
    buzz([0, 12, 20, 12]);
    play(() => {
      voice({ type: 'triangle', f: 520, glide: 1040, glideMs: 130, attack: 0.004, decay: 0.22, peak: 0.12, filterType: 'bandpass', filterF: 1400, filterQ: 1.2, sendEcho: true });
      voice({ type: 'sine', f: 780, glide: 1180, glideMs: 130, attack: 0.005, decay: 0.16, peak: 0.05, sendEcho: true });
    });
  },

  // Extra Life — a lost heart restored: a warm, rounded rising two-note, gentler
  // and cosier than the connect zip.
  life() {
    buzz([0, 14, 24, 16]);
    play(() => {
      voice({ type: 'sine', f: 440, glide: 660, glideMs: 120, attack: 0.006, decay: 0.2, peak: 0.14, filterType: 'lowpass', filterF: 1800 });
      drop({ f: 900, delay: 0.14, peak: 0.08, echo: true });
    });
  },

  // out of lives — the pond gets away: a slow, low sinking glug into a soft splash,
  // sadder and more final than a single rule break, but never harsh.
  fail() {
    buzz([0, 50, 60, 40, 60, 30]);
    play(() => {
      if (sample('fail')) return;
      voice({ type: 'sine', f: 300, glide: 110, glideMs: 340, attack: 0.005, decay: 0.4, peak: 0.16, filterType: 'lowpass', filterF: 640, filterQ: 2 });
      voice({ type: 'sine', f: 200, glide: 80, glideMs: 380, detune: 5, delay: 0.05, attack: 0.006, decay: 0.42, peak: 0.11, filterType: 'lowpass', filterF: 460 });
      noise({ delay: 0.28, dur: 0.3, peak: 0.08, type: 'lowpass', freq: 520, freqTo: 160 });
    });
  },

  // quiet lilypad tap for buttons / navigation
  uiTap() {
    buzz(6);
    play(() => cue(CUES.ui()));
  },
};

export default fx;
