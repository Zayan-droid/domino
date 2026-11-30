/* Domino Path — the testers' strict mode, play log and telemetry (DIFFICULTY v4 §9).
   -----------------------------------------------------------------------------
   Everything here is tester-only: it runs in developer mode (devmode.js, which
   sets the tester switches in ladder.js; TESTER below) and not otherwise. Real
   players are never recorded.

   STRICT MODE. Off by default. On, a pad tapped onto a cell that is not on the
   pond's stored route is refused exactly like a pad that breaks a rule (a heart,
   a red ✕, a wrong tap for the stars). It measures how far a tester gets by
   reasoning alone.

   THE PLAY LOG. One record per attempt at a pond, in the schema-2 format of
   tools/playtest/TELEMETRY.md (the contract — keep the two in step): who and on
   what, the board exactly as shown, every tap on a monotonic clock, time away,
   the messages the game showed, the pointer trail on a computer, how it ended
   and the tester's answers. Game.jsx holds the attempt in progress as a small
   wrapper ({ rec, t0, … }); only `rec` is ever stored or sent.

   UPLOAD. A record is stored locally (for Export) and queued when it closes, and
   queued again — the whole record, same id — whenever an answer comes in; the
   server keeps the latest. The queue is flushed to /api/telemetry in the
   background with backoff, on 'online', at start and every minute while records
   wait. Nothing here may block or slow play, so every storage and network touch
   is wrapped. */

import { UNLOCK_ALL, TESTER_METRICS, BANK_SIG } from './ladder.js';
import { loadProgress, frontier } from './progress.js';
import { version as APP_VERSION } from '../package.json';
import { NATIVE } from './native.js';

/** Logging and strict mode exist only while a tester switch is on. */
export const TESTER = UNLOCK_ALL || TESTER_METRICS;

const STRICT_KEY = 'dominopath.tester.strict.v1';
const NAME_KEY = 'dominopath.tester.name.v1';
const POINTER_KEY = 'dominopath.tester.pointer.v1';
const CONTROLS_KEY = 'dominopath.tester.controls.v1';
const DEVICE_KEY = 'dominopath.tester.device.v1';
const SESSION_KEY = 'dominopath.tester.session.v1';
const LOG_KEY = 'dominopath.playlog.v2';            // schema-2 records, for Export
const QUEUE_KEY = 'dominopath.telemetry.queue.v1';  // records waiting to be sent
const TUTORIAL_KEY = 'dominopath.tutorialseen.v1';  // App.jsx's first-run flag

const LOG_MAX = 500;        // newest records kept for Export
const QUEUE_MAX = 200;      // newest records kept waiting to be sent
const SESSION_IDLE = 30 * 60 * 1000;
const POINTER_MS = 200;     // the pointer trail: at most 5 samples a second
const POINTER_MAX = 20000;
const CRITERIA = 'v4 2026-11-16';

// In the APK the page's own origin is Capacitor's local server, which answers
// every path with index.html: the app posts to the deployed site instead
// (api/telemetry.js allows the app's https://localhost origin).
const ENDPOINT = NATIVE ? 'https://domino-path.vercel.app/api/telemetry' : '/api/telemetry';
const TESTER_KEY_HEADER = 'domino-pond-test';
const BATCH = 20;           // records per upload (the server takes up to 50)

const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const rid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;

function readJSON(k, fallback) {
  try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fallback; } catch { return fallback; }
}
function writeJSON(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; }
}

/* ------------------------------------------------------------------ switches */

export function strictMode() {
  if (!TESTER) return false;
  try { return localStorage.getItem(STRICT_KEY) === '1'; } catch { return false; }
}
export function setStrictMode(on) {
  try { localStorage.setItem(STRICT_KEY, on ? '1' : '0'); } catch { /* private mode */ }
}

export function testerName() {
  try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; }
}
export function setTesterName(name) {
  try { localStorage.setItem(NAME_KEY, String(name ?? '').slice(0, 40)); } catch { /* private mode */ }
}

/** A mouse or trackpad is the main pointer (the pointer trail is for these only). */
export function isComputer() {
  try { return !window.matchMedia('(pointer: coarse)').matches; } catch { return false; }
}

/** "Record pointer (computers)": on unless a tester turned it off. */
export function pointerRecording() {
  if (!TESTER) return false;
  try { return localStorage.getItem(POINTER_KEY) !== '0'; } catch { return true; }
}
export function setPointerRecording(on) {
  try { localStorage.setItem(POINTER_KEY, on ? '1' : '0'); } catch { /* private mode */ }
}

/** Swapped controls (boardInput.js): tap = ✕, double tap = pad. Off for players. */
export function swappedControls() {
  if (!TESTER) return false;
  try { return localStorage.getItem(CONTROLS_KEY) === 'swapped'; } catch { return false; }
}
export function setSwappedControls(on) {
  try { localStorage.setItem(CONTROLS_KEY, on ? 'swapped' : 'standard'); } catch { /* private mode */ }
}

/* ----------------------------------------------------------- who and on what */

/* The device: an anonymous id made once. `fresh` says it was made before this
   device had cleared any pond, so its date is also the first play — the only
   first-play date there is (nothing older records one). */
function device() {
  let d = readJSON(DEVICE_KEY, null);
  if (!d || typeof d.id !== 'string') {
    d = { id: `d${rid()}`, since: Date.now(), fresh: loadProgress().done.length === 0 };
    writeJSON(DEVICE_KEY, d);
  }
  return d;
}

function deviceInfo() {
  try {
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const w = window.screen?.width ?? window.innerWidth;
    const h = window.screen?.height ?? window.innerHeight;
    const cell = document.querySelector('.board .cell')?.getBoundingClientRect();
    return {
      kind: !coarse ? 'computer' : Math.min(w, h) < 600 ? 'phone' : 'tablet',
      pointer: coarse ? 'touch' : 'mouse',
      screen: [w, h],
      dpr: window.devicePixelRatio || 1,
      cellPx: cell ? Math.round(cell.width * 10) / 10 : null,
    };
  } catch {
    return { kind: null, pointer: null, screen: null, dpr: null, cellPx: null };
  }
}

function experience() {
  const p = loadProgress();
  const d = device();
  let tutorialDone = null;
  try { tutorialDone = localStorage.getItem(TUTORIAL_KEY) === '1'; } catch { /* unknowable */ }
  return {
    frontier: frontier(Infinity, p) + 1,   // the furthest ladder pond reached
    played: p.done.length,                  // ladder ponds cleared
    tutorialDone,
    firstPlayDays: d.fresh ? Math.floor((Date.now() - d.since) / 86400000) : null,
  };
}

/* A session is the app open until it sits idle for 30 minutes. `count` is the
   ponds recorded so far in it, `tries` the attempts per pond. */
function session() {
  let s = readJSON(SESSION_KEY, null);
  const now = Date.now();
  if (!s || typeof s.id !== 'string' || now - (s.last || 0) > SESSION_IDLE) {
    s = { id: `s${rid()}`, start: now, last: now, count: 0, tries: {} };
  }
  s.last = now;
  writeJSON(SESSION_KEY, s);
  return s;
}
const pondKey = (rec) => `${rec.pond.set}|${rec.pond.L ?? ''}|${rec.pond.puzzleId ?? ''}`;

/** The first time a record is kept, it counts toward its session. */
function countInSession(w) {
  if (w.counted) return;
  w.counted = true;
  const s = readJSON(SESSION_KEY, null);
  if (!s || s.id !== w.rec.session.id) return;
  s.count = (s.count || 0) + 1;
  s.tries = s.tries || {};
  const k = pondKey(w.rec);
  s.tries[k] = Math.max(s.tries[k] || 0, w.rec.pond.attempt);
  s.last = Date.now();
  writeJSON(SESSION_KEY, s);
}

/* ------------------------------------------------------------------ storage */

export function loadLogs() {
  const v = readJSON(LOG_KEY, []);
  return Array.isArray(v) ? v : [];
}

// Writes a list, dropping the oldest quarter at a time if the quota is full.
function writeList(k, list, max) {
  let keep = list.slice(-max);
  while (keep.length) {
    if (writeJSON(k, keep)) return;
    keep = keep.slice(Math.max(1, Math.floor(keep.length / 4)));
  }
  try { localStorage.removeItem(k); } catch { /* nothing to do */ }
}

function upsert(rec) {
  const list = loadLogs();
  const at = list.findIndex((x) => x.id === rec.id);
  if (at >= 0) list[at] = rec; else list.push(rec);
  writeList(LOG_KEY, list, LOG_MAX);
}

export function clearLogs() {
  try { localStorage.removeItem(LOG_KEY); } catch { /* private mode */ }
}

/* ---------------------------------------------------------------- recording */

const cellsOf = (n, list) => (list ? list.map(([r, c]) => r * n + c) : null);

/**
 * A fresh attempt at the pond about to be played, or null outside a tester
 * build. `level` is the level as Game.jsx shows it (pins and pre-pad included).
 *   L      ladder pond number, or null
 *   set    'ladder' | 'daily' | 'fish' | the playtest set's name
 *   kind   normal | hard | super | special | variety | fish | daily | playtest
 *   order  { pos, of } in a play-test set, or null
 */
export function openLog(level, { L = null, set = 'ladder', kind = null, order = null, strict = false } = {}) {
  if (!TESTER) return null;
  try {
    const n = level.n;
    const s = session();
    const now = Date.now();
    const locked = new Set(cellsOf(n, level.anchors));
    const route = cellsOf(n, level.solution);
    const rec = {
      schema: 2,
      id: rid(),
      device: device().id,
      player: testerName() || null,
      session: { id: s.id, start: s.start, pondIndex: s.count || 0, sinceStartMs: now - s.start },
      app: { version: APP_VERSION ?? null, bankSig: BANK_SIG ?? null, criteria: CRITERIA },
      deviceInfo: deviceInfo(),
      experience: experience(),
      pond: {
        puzzleId: level.puzzleId ?? null,
        set,
        L,
        order,
        attempt: 1,
        kind,
        deal: level.deal ?? null,
        prePadReason: level.prePadReason ?? null,
        // the v4 rank (1 See it … 4 Boss) when the bank has it, else the slot rank
        rank: level.v4?.[0] ?? level.rank ?? null,
        slot: level.rank ?? null,
        // the v4 play-test group: see, pairs, short, work, boss
        group: level.playtest?.group ?? null,
        tier: level.tier2 ?? null,
        // pads the player has to find: the route less what is locked down already
        P: route.filter((x) => !locked.has(x)).length,
        L4: level.v4?.[1] ?? null,
        score: level.v4?.[2] ?? null,
      },
      board: {
        n,
        regions: Array.from(level.regions, (g) => cellsOf(n, g || [])),
        anchors: cellsOf(n, level.anchors),
        lilies: cellsOf(n, level.lilies || []),
        prePad: cellsOf(n, level.prePad),
        solution: route,
        start: level.start[0] * n + level.start[1],
        goal: level.goal[0] * n + level.goal[1],
      },
      // the mode the pond STARTED in; a switch mid-pond marks it mixed
      mode: strict ? 'strict' : 'free',
      // the controls the pond started on; a switch mid-pond is a message
      controls: swappedControls() ? 'swapped' : 'standard',
      mixed: false,
      modeSwitches: [],
      start: now,
      end: null,
      result: null,
      heartsLeft: null,
      stars: null,
      taps: [],
      away: [],
      messages: [],
      pointer: [],
      rating: null,      // the last of `ratings`: 'easy' | 'medium' | 'hard'
      ratings: [],
      stuckCell: null,
      guessed: null,
    };
    rec.pond.attempt = ((s.tries || {})[pondKey(rec)] || 0) + 1;
    return { rec, t0: clock(), hiddenAt: null, ptrT: -Infinity, ptrX: null, ptrY: null, counted: false };
  } catch {
    return null;
  }
}

const tNow = (w) => Math.round(clock() - w.t0);
const open = (w) => w && !w.rec.result;

/**
 * One event. `extra`: g (gesture) on pad/x/lift/clearx, why on refused, cells on
 * hint, id on powerup.
 */
export function logTap(w, cell, kind, extra) {
  if (!open(w)) return;
  w.rec.taps.push({ t: tNow(w), cell: cell ?? null, kind, ...extra });
}

/** Take back the latest event if it is this one (a double tap's first pad). */
export function dropTap(w, cell, kind) {
  if (!open(w)) return;
  const taps = w.rec.taps;
  const last = taps[taps.length - 1];
  if (last && last.cell === cell && last.kind === kind) taps.pop();
}

/** Strict mode switched mid-pond (Game.jsx's tester bar): the record is mixed now. */
export function logModeSwitch(w, to) {
  if (!open(w)) return;
  w.rec.modeSwitches.push({ t: tNow(w), to });
  w.rec.mixed = true;
}

/**
 * The tester's Easy / Medium / Hard, tapped any time during the pond or after:
 * every tap is kept with its time, the last one is the rating. After the pond
 * has ended the record is re-sent.
 */
export function logRating(w, v) {
  if (!w) return;
  w.rec.ratings.push({ t: tNow(w), v });
  w.rec.rating = v;
  if (w.rec.result) keep(w);
}

/** A rule / coach message the game put on screen. */
export function logMessage(w, key) {
  if (!open(w) || !key) return;
  w.rec.messages.push({ t: tNow(w), key });
}

/** The app went hidden (screen locked, tab switched) or came back. */
export function logVisibility(w, hidden) {
  if (!open(w)) return;
  if (hidden) { if (w.hiddenAt == null) w.hiddenAt = tNow(w); return; }
  if (w.hiddenAt != null) { w.rec.away.push([w.hiddenAt, tNow(w)]); w.hiddenAt = null; }
}

/** The pointer over the board, in cell units; ≤ 5 a second and only when it moved. */
export function logPointer(w, clientX, clientY) {
  if (!open(w)) return;
  const t = clock();
  if (t - w.ptrT < POINTER_MS || w.rec.pointer.length >= POINTER_MAX) return;
  try {
    const cells = document.querySelectorAll('.board .cell');
    const n = w.rec.board.n;
    if (cells.length !== n * n) return;
    const a = cells[0].getBoundingClientRect();
    const z = cells[n * n - 1].getBoundingClientRect();
    const x = ((clientX - a.left) / (z.right - a.left)) * n;
    const y = ((clientY - a.top) / (z.bottom - a.top)) * n;
    if (x < 0 || y < 0 || x >= n || y >= n) return;
    const rx = Math.round(x * 100) / 100;
    const ry = Math.round(y * 100) / 100;
    if (rx === w.ptrX && ry === w.ptrY) return;
    w.ptrT = t; w.ptrX = rx; w.ptrY = ry;
    w.rec.pointer.push([Math.round(t - w.t0), rx, ry]);
  } catch { /* no board on screen */ }
}

/** The cell under a screen point, or null (for "Where were you most stuck?"). */
export function cellAt(n, clientX, clientY) {
  try {
    const cells = document.querySelectorAll('.board .cell');
    for (let i = 0; i < cells.length && i < n * n; i++) {
      const b = cells[i].getBoundingClientRect();
      if (clientX >= b.left && clientX < b.right && clientY >= b.top && clientY < b.bottom) return i;
    }
  } catch { /* no board */ }
  return null;
}

function keep(w) {
  countInSession(w);
  upsert(w.rec);
  enqueue(w.rec);
}

/**
 * End the attempt and send it. `heartsLeft` / `stars` come from the game. A quit
 * with nothing done is not worth a record.
 */
export function closeLog(w, result, { heartsLeft = null, stars = null } = {}) {
  if (!open(w)) return;
  if (result === 'quit' && !w.rec.taps.length) return;
  logVisibility(w, false);
  w.rec.result = result;
  w.rec.end = Date.now();
  w.rec.heartsLeft = heartsLeft;
  w.rec.stars = stars;
  keep(w);
}

/** A failed pond was revived (the ad continue): the same record plays on. */
export function reopenLog(w) {
  if (!w || w.rec.result !== 'fail') return;
  w.rec.result = null;
  w.rec.end = null;
  w.rec.heartsLeft = null;
}

/** Keep (and try to send) what the record would be if the page closed now. */
export function stashLog(w, { heartsLeft = null } = {}) {
  if (!open(w) || !w.rec.taps.length) return;
  const away = w.hiddenAt != null ? [...w.rec.away, [w.hiddenAt, tNow(w)]] : w.rec.away;
  const snap = { ...w.rec, taps: [...w.rec.taps], away, result: 'quit', end: Date.now(), heartsLeft };
  countInSession(w);
  upsert(snap);
  enqueue(snap);
  flushQueue({ keepalive: true });
}

/** An answer after the pond: { stuckCell } | { guessed }. Re-sent whole. */
export function noteLog(w, patch) {
  if (!w) return;
  Object.assign(w.rec, patch);
  if (w.rec.result) keep(w);
}

/* ----------------------------------------------------------------- the queue */

// queue entries: { id, rev, rec } — rev tells a re-sent record from the one in flight
function loadQueue() {
  const v = readJSON(QUEUE_KEY, []);
  return Array.isArray(v) ? v.filter((x) => x && x.rec) : [];
}

function enqueue(rec) {
  try {
    const q = loadQueue();
    const at = q.findIndex((x) => x.id === rec.id);
    if (at >= 0) q[at] = { id: rec.id, rev: (q[at].rev || 0) + 1, rec };
    else q.push({ id: rec.id, rev: 1, rec });
    writeList(QUEUE_KEY, q, QUEUE_MAX);
  } catch { /* the local copy is still there for Export */ }
  flushSoon();
}

export function queueCount() { return loadQueue().length; }

function dropSent(sent) {
  const done = new Map(sent.map((x) => [x.id, x.rev]));
  writeList(QUEUE_KEY, loadQueue().filter((x) => done.get(x.id) !== x.rev), QUEUE_MAX);
}

let inflight = false;
let fails = 0;
let retryTimer = null;
let soonTimer = null;
let oneByOne = false;   // after a batch was refused, find the record it was

function retryLater() {
  fails += 1;
  clearTimeout(retryTimer);
  retryTimer = setTimeout(() => flushQueue(), Math.min(60_000, 5_000 * 2 ** (fails - 1)));
}

function flushSoon() {
  clearTimeout(soonTimer);
  soonTimer = setTimeout(() => flushQueue(), 1500);
}

/**
 * Send what is waiting. Resolves true when the queue is empty afterwards. Never
 * throws; a failure schedules a retry with backoff.
 */
export async function flushQueue({ keepalive = false } = {}) {
  if (!TESTER || inflight || typeof fetch === 'undefined') return false;
  const q = loadQueue();
  if (!q.length) { fails = 0; return true; }
  let batch = q.slice(0, oneByOne ? 1 : BATCH);
  let body = JSON.stringify(batch.map((x) => x.rec));
  // a page being closed may only send ~64 KB; the rest waits for next time
  if (keepalive && body.length > 60_000) {
    batch = q.slice(0, 1);
    body = JSON.stringify(batch.map((x) => x.rec));
    if (body.length > 60_000) return false;
  }
  inflight = true;
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-tester-key': TESTER_KEY_HEADER },
      body,
      keepalive,
    });
    // Only the endpoint's own answer counts as delivered: a server that answers
    // any path with a page and a 200 must never empty the queue.
    const ack = res.ok ? await res.json().catch(() => null) : null;
    if (typeof ack?.stored === 'number') {
      dropSent(batch);
      fails = 0;
      inflight = false;
      if (loadQueue().length) flushSoon();
      return !loadQueue().length;
    }
    if (res.status === 400 || res.status === 413) {
      // the server will never take this as it is: narrow it down to the one
      // record, and drop that one from the queue (it stays in the local log)
      if (batch.length > 1) { oneByOne = true; inflight = false; flushSoon(); return false; }
      dropSent(batch);
      oneByOne = false;
      inflight = false;
      flushSoon();
      return false;
    }
    retryLater();
  } catch {
    retryLater();
  }
  inflight = false;
  return false;
}

/* Background flushing: at start, when the network comes back, and every minute
   while records wait. Installed once per page. */
if (TESTER && typeof window !== 'undefined' && !window.__dominoTelemetry) {
  window.__dominoTelemetry = true;
  try {
    window.addEventListener('online', () => { fails = 0; flushQueue(); });
    setInterval(() => { if (loadQueue().length) flushQueue(); }, 60_000);
    setTimeout(() => flushQueue(), 3_000);
  } catch { /* no timers: nothing to do */ }
}

/* ------------------------------------------------------------------- export */

/** Every stored record (schema 2) as a downloaded JSON file. */
export function exportLogs() {
  const logs = loadLogs();
  const d = new Date();
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const blob = new Blob([JSON.stringify(logs, null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `pond-logs-${day}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return logs.length;
}
