/* Domino Path — sound + haptic feedback.
 * Approved reference-derived placement; original JavaScript wrong-pad bounce.
 * All environments use the same audio paths. No animal vocalizations.
 * Placement, wrong-pad and royal celebration are audible.
 * Original praise awaits new voice recordings; no copied praise is loaded.
 * Other event hooks retain haptics only; see SOUND_EFFECTS.md.
 */

import { NATIVE, PLATFORM } from './native.js';
import { REFUSAL, scheduleRefusal } from './refusalSound.js';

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
let settings = load();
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

// Only wrong-pad feedback needs a render bus; it has no echo send.
let bus = null;
const ctxNow = () => (bus ? bus.c : audio());
const outNow = () => (bus ? bus.out : master);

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
  stopPraise();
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

/* Pre-render only the finalized wrong-pad sound. Live and cached playback
 * share the same builder; no retired cue or alternate fallback is generated. */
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
    bus = { c: oc, out };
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

/* Approved placement and recorded drum-led fanfare. Refusal uses JavaScript,
 * without a sample download. Rejected audition choices no longer affect play. */
const SAMPLES = {
  'pad-approved': 'approved/pad-placement-v3.mp3',
  'win-royal': 'royal/drum-led-fanfare-v1.mp3',
};
function selectedSample(event) {
  if (event === 'pad') return 'pad-approved';
  if (event === 'win') return 'win-royal';
  return event;
}
const buffers = {};
const leads = {};     // seconds of near-silence before the sound proper
let samplesRequested = false;
let bytes = null;     // the files' raw bytes, fetched ahead of the first gesture

// Board sounds start on their first audible sample. Victory preserves the
// five downbeats at 300 ms intervals to match the celebration animation.
const TRIM = new Set(Object.keys(SAMPLES).filter(key => !key.startsWith('win-')));

function fetchBytes() {
  if (!bytes) {
    bytes = {};
    for (const [key, file] of Object.entries(SAMPLES)) {
      bytes[key] = fetch(`${import.meta.env.BASE_URL}sfx/${file}`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)));
      bytes[key].catch(() => { /* no substitute sound: keep failed assets silent */ });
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
      .catch(() => { /* no substitute sound: keep failed assets silent */ });
  }
}

// A shared gain keeps assets and fallback cues on the same output bus.
function sample(key, level = 0.85) {
  // Match the approved audition's level exactly through the shared master bus.
  if (key === 'pad') level = 1 / MASTER;
  if (['pad', 'wrong', 'win'].includes(key)) key = selectedSample(key);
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

const CUES = {
  error: () => ['refusal-v7', REFUSAL.duration, () => {
    const c = ctxNow();
    if (c) scheduleRefusal(c, outNow());
  }],
};

function warmList() { return [CUES.error()]; }

/* ------------------------------------------------------------------ voices
 * Every cue buzzes before it sounds: building a live sound can take a few
 * milliseconds, and the finger should not wait on it. */

let praiseSource = null;
function stopPraise() {
  if (!praiseSource) return;
  try { praiseSource.stop(); } catch { /* already ended */ }
  praiseSource = null;
}

const fx = {
  stopPraise,
  praise(word) {
    stopPraise();
    if (hidden()) return;
    play(() => {
      const buffer = buffers[`praise-${word}`];
      if (!buffer) return;
      const source = audio().createBufferSource();
      source.buffer = buffer;
      source.connect(master);
      source.onended = () => {
        source.disconnect();
        if (praiseSource === source) praiseSource = null;
      };
      praiseSource = source;
      source.start();
    });
  },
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

  /* An ad is on screen (ads.js): the pond's audio goes quiet under it and
     comes back after, the same way it does when the app is in the background. */
  duck(on) { if (on) sleepAudio(); else if (!hidden()) wakeAudio(); },

  getSettings: () => ({ ...settings }),
  setSound(on) { settings.sound = !!on; if (!on) stopPraise(); persist(); if (on) unlock(); },
  setHaptics(on) { settings.haptics = !!on; persist(); if (!on) cancelBuzz(); },
  toggleSound() { this.setSound(!settings.sound); return settings.sound; },

  // These finalized events emit audio. A missing/decoding asset stays silent
  // instead of playing a rejected synth substitute.
  placePad() {
    buzz(12);
    play(() => sample('pad'));
  },

  error() {
    buzz([...REFUSAL.haptics]);
    play(() => cue(CUES.error()));
  },

  drumroll() {
    stopPraise();
    buzz([0, 32, 268, 22, 278, 22, 278, 22, 278, 46]);
    play(() => sample('win'));
  },

  // One celebration entry point, reused by tutorial and alternate game modes.
  win() { this.drumroll(); },

  // Silent sound-design hooks. Preserve interaction/animation and haptics
  // while replacement effects are designed (SOUND_EFFECTS.md).
  mark() { buzz(10); },
  paint(current = true) {
    const t = now();
    if (current && t - lastPaintBuzz >= 45) {
      lastPaintBuzz = t;
      buzz(8);
    }
  },
  clearCell() { buzz(8); },
  regionComplete(step = 0, combo = 1) {
    buzz(combo > 1 ? [0, 10, 20, 10, 20, 12] : [0, 12, 26, 12]);
  },
  connect() { buzz([0, 10, 16, 10]); },
  hop() {},
  splash() {},
  powerup() { buzz([0, 10, 18, 10, 18, 12]); },
  landing() { buzz([0, 45, 30, 20]); },
  starHit(i = 0) { buzz(i >= 2 ? [0, 40, 25, 40] : [0, 22]); },
  wings() {},
  shield() { buzz([0, 12, 20, 12]); },
  life() { buzz([0, 14, 24, 16]); },
  fail() { buzz([0, 50, 60, 40, 60, 30]); },
  uiTap() { buzz(6); },
};

export default fx;
