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
// loads): Meowdoku's vibrate(ms, amplitude) and the phone's RAM, neither of
// which navigator.vibrate offers. Without the bridge Android falls back to
// navigator.vibrate; the @capacitor/haptics package is installed for the
// VIBRATE permission its manifest merges in, which both need. iOS has no
// vibrate at all, so the app drives the Taptic Engine through the plugin,
// loaded only there.
const NATIVE_IOS = NATIVE && PLATFORM === 'ios';
let taptic = null;   // @capacitor/haptics, once loaded
if (NATIVE_IOS) import('@capacitor/haptics').then((m) => { taptic = m; }).catch(() => {});
const pondHaptics = (() => {
  try {
    const h = typeof window !== 'undefined' ? window.PondHaptics : null;
    return h && typeof h.vibrate === 'function' ? h : null;
  } catch { return null; }
})();

let ctx = null;
let master = null;
let settings = load();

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
 * Meowdoku's, level for level (its scripts/module/common/vibrate_manager.gd,
 * recovered in D:\research2\recovered). Every cue is ONE buzz at one level,
 * never a pattern, and each Domino moment takes the level of its Meowdoku
 * counterpart:
 *   2  ✕ placed, painted or erased; a patch done (unit clear); Play and the
 *      Daily, streak and league doors (START_BTN, *_ENTRY_CLICK)
 *   3  pad placed (cat); wrong pad (cell error)
 *   4  power-up used, heart or gift gained (tool use, gift); pond failed
 *   5  pond won, tutorial won; a day checked in on the streak page
 * Moments Meowdoku leaves still stay still: other buttons (their buzz is an
 * A/B arm, off by default), the win card's landing and stars, and the route
 * joining, which always rides on a pad's own buzz.
 *
 * Android: one buzz of [ms, amplitude 1–255]. A phone with more than 3800 MB of
 * RAM gets the shorter table. Meowdoku's LEVEL1, 6, 7 and 10 are never played
 * there, so they are left out. */
const LEVELS_LOW = { 2: [40, 80], 3: [40, 200], 4: [200, 50], 5: [60, 250] };
const LEVELS_HIGH = { 2: [20, 80], 3: [20, 150], 4: [200, 50], 5: [30, 250] };
const HIGH_RAM_MB = 3800;

// The app asks the phone, as Meowdoku does. A browser only has deviceMemory,
// rounded to a power of two (4 covers phones of about 3 to 6 GB), so there
// only 8 counts as high.
const LEVELS = (() => {
  let high = false;
  try {
    high = pondHaptics && typeof pondHaptics.totalRamMb === 'function'
      ? Number(pondHaptics.totalRamMb()) > HIGH_RAM_MB
      : typeof navigator !== 'undefined' && Number(navigator.deviceMemory) > 4;
  } catch { /* the low table */ }
  return high ? LEVELS_HIGH : LEVELS_LOW;
})();

// The iOS app: the system feedback each level names in Meowdoku's _map_ios.
const IOS_FEEDBACK = {
  2: ({ Haptics, ImpactStyle }) => Haptics.impact({ style: ImpactStyle.Medium }),   // feedbackMedium
  3: ({ Haptics, ImpactStyle }) => Haptics.impact({ style: ImpactStyle.Heavy }),    // feedbackHeavy
  4: ({ Haptics }) => Haptics.vibrate(),                                            // longVibrate
  5: ({ Haptics, NotificationType }) => Haptics.notification({ type: NotificationType.Success }), // notificationSuccess
};

/* iOS Safari does NOT implement the Vibration API — navigator.vibrate is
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
// intensity control like the Vibration API.
function iosHaptic(count = 1) {
  const label = ensureHapticSwitch();
  if (!label) return;
  for (let i = 0; i < count; i++) {
    if (i === 0) { try { label.click(); } catch { /* ignore */ } }
    else setTimeout(() => { try { label.click(); } catch { /* ignore */ } }, i * 60);
  }
}

// Ticks per level, so Safari's fixed tick still climbs with the level.
const IOS_TICKS = { 2: 1, 3: 2, 4: 3, 5: 3 };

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
 * without a sample download. Rejected audition choices no longer affect play.
 * Every other cue is foley (2026-11-26): original cartoon sounds Zayan picked
 * from the round-1 auditions, levelled against the pad and played at unity
 * like it (tools/audio/build-foley-v1.mjs --ship, SOUND_EFFECTS.md). */
const SAMPLES = {
  'pad-approved': 'approved/pad-placement-v3.mp3',
  'win-royal': 'royal/drum-led-fanfare-v1.mp3',
};
const REGION_STEPS = 7;   // a run of patches climbs this many steps, then holds
for (const name of [
  'mark', 'paint-1', 'paint-2', 'paint-3', 'clear', 'connect', 'tap', 'enter', 'hop', 'splash',
  'powerup', 'wings', 'shield-arm', 'shield-absorb', 'life', 'fail', 'landing', 'star-1', 'star-2', 'star-3',
  ...Array.from({ length: REGION_STEPS }, (_, k) => `region-${k + 1}`),
]) SAMPLES[`foley-${name}`] = `foley/${name}.mp3`;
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
// `delay` (seconds) starts the sound that much after now. Returns the playing
// source and its gain, or null when the file has not decoded.
function sample(key, level = 0.85, delay = 0) {
  // Match the approved audition's level exactly through the shared master bus.
  if (key === 'pad') level = 1 / MASTER;
  if (['pad', 'wrong', 'win'].includes(key)) key = selectedSample(key);
  const c = audio();
  const buf = buffers[key];
  if (!c || !buf) return null;
  const src = c.createBufferSource();
  src.buffer = buf;
  let gain = null;
  if (level == null) src.connect(c.destination);
  else {
    gain = c.createGain();
    gain.gain.value = level;
    src.connect(gain);
    gain.connect(master);
    src.onended = () => { src.disconnect(); gain.disconnect(); };
  }
  src.start(delay ? c.currentTime + delay : 0, leads[key] || 0);
  return { src, gain };
}

// Foley files are levelled against the pad, so they play at unity like it.
const foley = (name, delay = 0) => sample(`foley-${name}`, 1 / MASTER, delay);
// Patch-complete and route-joined go off with the pad that caused them; they
// start a beat behind so the pad lands first, as auditioned.
const AFTER_PAD = 0.04;
// The last heart's wrong pad bounces first; the loss follows it.
const AFTER_BOUNCE = 0.2;
// A fast drag paints many cells; their ticks come at most this often.
const PAINT_GAP_MS = 45;
let paintAt = -Infinity;
let paintTake = 0;

function play(fn) {
  if (!settings.sound) return;
  try { unlock(); fn(); } catch { /* never let audio break the game */ }
}

/* A new buzz REPLACES the one playing, as in Meowdoku. But one tap can set off
   several cues at once: the winning pad also completes a patch, and the win
   follows straight after. Cues that land together — in the same task, however
   long it runs on a slow phone, or within TOGETHER_MS — never let a weaker
   level cut a stronger one short, so the pad's buzz is the pad's level and the
   win is the win's. */
const TOGETHER_MS = 50;
let lastBuzz = { t: -1e9, level: 0 };
let buzzTask = false;   // a buzz has played in the task still running

function cancelBuzz() {
  lastBuzz = { t: -1e9, level: 0 };
  if (pondHaptics) try { pondHaptics.cancel(); } catch { /* ignore */ }
}

function buzz(level) {
  if (!settings.haptics || hidden()) return;
  const t = now();
  const together = buzzTask || t - lastBuzz.t < TOGETHER_MS;
  if (together && level < lastBuzz.level) return;
  lastBuzz = { t, level };
  if (!buzzTask) {
    buzzTask = true;
    Promise.resolve().then(() => { buzzTask = false; });
  }
  const [ms, amplitude] = LEVELS[level];
  // The Android app: Meowdoku's one-shot, at its amplitude.
  if (pondHaptics) {
    try { pondHaptics.vibrate(ms, amplitude); return; } catch { /* fall back to vibrate */ }
  }
  if (NATIVE_IOS) {
    try { if (taptic) IOS_FEEDBACK[level](taptic).catch(() => {}); } catch { /* never let haptics break play */ }
    return;
  }
  // Android & anything with the Vibration API: the length, at the phone's own strength.
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
      return;
    }
  } catch { /* fall through to the iOS path */ }
  // iOS Safari (no Vibration API) — the switch-tick hack.
  try { iosHaptic(IOS_TICKS[level]); } catch { /* never let haptics break play */ }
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

  // The three first finalized sounds. A missing/decoding asset stays silent
  // instead of playing a rejected synth substitute (the foley below too).
  placePad() {
    buzz(3);
    play(() => sample('pad'));
  },

  error() {
    buzz(3);
    play(() => cue(CUES.error()));
  },

  drumroll() {
    stopPraise();
    buzz(5);
    play(() => sample('win'));
  },

  // One celebration entry point, reused by tutorial and alternate game modes.
  win() { this.drumroll(); },

  // The foley (SOUND_EFFECTS.md section 2). Haptic levels: see "haptics" above.
  mark() { buzz(2); play(() => foley('mark')); },
  // only the cell under the finger, not the ones filled in between; the
  // three takes take turns so a drag never repeats one tick
  paint(current = true) {
    if (!current) return;
    buzz(2);
    const t = now();
    if (t - paintAt < PAINT_GAP_MS) return;
    paintAt = t;
    play(() => foley(`paint-${(paintTake++ % 3) + 1}`));
  },
  clearCell() { buzz(2); play(() => foley('clear')); },
  // `combo`: patches completed in a quick run; each one climbs a step
  regionComplete(step, combo = 1) {
    buzz(2);
    play(() => foley(`region-${Math.min(Math.max(1, combo), REGION_STEPS)}`, AFTER_PAD));
  },
  connect() { play(() => foley('connect', AFTER_PAD)); },
  hop() { play(() => foley('hop')); },
  splash() { play(() => foley('splash')); },
  powerup() { buzz(4); play(() => foley('powerup')); },
  landing() { play(() => foley('landing')); },
  // `i`: the star's place on the win card, 0–2; each one rings higher
  starHit(i = 0) { play(() => foley(`star-${Math.min(Math.max(0, i), 2) + 1}`)); },
  // the Reveal dragonfly's flight, eased out early if it lasts under `ms`
  wings(ms) {
    play(() => {
      const s = foley('wings');
      const end = ms / 1000;
      if (!s || !(end < s.src.buffer.duration)) return;
      const t = s.src.context.currentTime + end;
      s.gain.gain.setValueAtTime(s.gain.gain.value, t - 0.06);
      s.gain.gain.linearRampToValueAtTime(0, t);
      s.src.stop(t + 0.01);
    });
  },
  // Second Chance: 'arm' when it is switched on, 'absorb' when it saves a heart
  shield(part = 'arm') { buzz(4); play(() => foley(part === 'absorb' ? 'shield-absorb' : 'shield-arm')); },
  life() { buzz(4); play(() => foley('life')); },
  // a day checks in on the streak page: Meowdoku plays its use-hint sound at
  // level 5 there (streak_day_slot.gd, STREAK_DAY_NORMAL), so this is the
  // power-up's file at the win's level; the Day 7 gift is life() (level 4)
  streakDay() { buzz(5); play(() => foley('powerup')); },
  fail() { buzz(4); play(() => foley('fail', AFTER_BOUNCE)); },
  uiTap() { play(() => foley('tap')); },
  // Play, and the Daily, streak and league doors: the taps Meowdoku always buzzes
  enter() { buzz(2); play(() => foley('enter')); },
};

export default fx;
