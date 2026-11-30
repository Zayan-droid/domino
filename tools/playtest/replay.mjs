/* Replays the testers' plays through the solver and labels every move and stuck moment.
   -----------------------------------------------------------------------------
   usage: node tools/playtest/replay.mjs                      free and strict, each on its own
          node tools/playtest/replay.mjs --mode strict        one mode
          node tools/playtest/replay.mjs logs.json [--out replayed.json]   any one file
     default input  tools/playtest/.data/logs_<mode>.json (from fetch_logs.mjs)
     output         .data/replayed_<mode>.json, and plays_<mode>.csv: one row per play,
                    the table to open in a spreadsheet. Free and strict never mix.

   tools/playtest/TELEMETRY.md describes the records and every label. In short:
   the board is rebuilt tap by tap. What the player KNOWS at a moment is their
   correct marks (pads on the route, ✕ off it) plus the locked pads; wrong marks
   are tracked apart. A move is labelled with the easiest technique that proves
   it from that knowledge, the way the grader would (tools/lib/grade.mjs): Basics
   first (to their fixpoint: a player is assumed to see what the easy rules give),
   then Pairs, Short check, Try it, Try twice — or "unprovable" when none does
   (reasoned in the head without marks, or guessed). Writes
   tools/playtest/.data/replayed_<mode>.json for tools/playtest/analyze.mjs. */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { internals, routeOrder } from '../lib/grade.mjs';
import { trace } from '../depth/trace.mjs';
import { fromTrace } from '../lib/criteria.mjs';

const { setup, settle, lookahead, BASIC, PAD, WATER, UNKNOWN, ONE_STEP, QUICK } = internals;
const BASIC_NAMES = ['cap', 'square', 'reach', 'done'];
const TECH = { 1: 'basics', 2: 'pairs', 3: 'short', 4: 'try', 5: 'twice', 9: 'unprovable' };

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const FILE = args.find((a) => a.endsWith('.json') && args[args.indexOf(a) - 1] !== '--out');
const DATA = resolve(HERE, '.data');
/* [input, output, csv] per run: one given file, or one per mode */
const RUNS = FILE
  ? [[resolve(FILE), resolve(args.includes('--out') ? args[args.indexOf('--out') + 1] : resolve(DATA, 'replayed.json')), null]]
  : (args.includes('--mode') ? [args[args.indexOf('--mode') + 1]] : ['free', 'strict'])
    .map((m) => [resolve(DATA, `logs_${m}.json`), resolve(DATA, `replayed_${m}.json`), resolve(DATA, `plays_${m}.csv`)]);

const SLIP_MS = 1000;        // a mark taken back this fast was a mis-tap
const STUCK_X = 3;           // a pause over 3 × the player's median is a stuck moment
const LOST_CELLS = 5;        // easy moves open in this many cells or more: "lost", not "missed"
const MAX_DEPTH = 30;        // deepest refutation measured step by step

/* ------------------------------------------------------------------ solver */

const toLevel = (b, lockedOnRoute = false) => {
  const cell = (i) => [(i / b.n) | 0, i % b.n];
  return {
    n: b.n,
    regions: b.regions.map((reg) => reg.map(cell)),
    anchors: b.anchors.map(cell),
    lilies: (b.lilies ?? []).map(cell),
    solution: b.solution.map(cell),
    start: cell(b.start),
    goal: cell(b.goal),
    lockedOnRoute,
  };
};

/** Basics to their fixpoint on a copy; `by[c]` = [rule, step] for every cell it settled. null if broken. */
function closure(g, K) {
  const st = K.slice();
  const by = new Map();
  let step = 0;
  for (;;) {
    let progressed = false;
    for (let i = 0; i < BASIC.length; i++) {
      const before = st.slice();
      const r = BASIC[i](g, st);
      if (r < 0) return null;
      if (r > 0) {
        step += r;
        for (let c = 0; c < g.N; c++) if (before[c] !== st[c] && !by.has(c)) by.set(c, [BASIC_NAMES[i], step]);
        progressed = true;
        break;
      }
    }
    if (!progressed) return { st, by };
  }
}

/** Does supposing cell c = v break the pond within technique t's reach? (trace.mjs refutes) */
function refutes(g, S, c, v, t) {
  const trial = S.slice();
  trial[c] = v;
  if (t === 2) return !settle(g, trial, null, ONE_STEP);
  if (t === 3) return !settle(g, trial, null, QUICK);
  let broke = !settle(g, trial);
  if (t === 5) {
    while (!broke && trial.includes(UNKNOWN)) {
      const r = lookahead(g, trial, 1);
      if (r === 0) break;
      if (!settle(g, trial)) broke = true;
    }
  }
  return broke;
}

/** Fewest easy steps from supposing c = bad to a clash (0: broken on sight), and the cells those
    steps touched. Try twice nests whole solves, so its depth is left null by proofOf's caller. */
function depthOf(g, S, c, bad) {
  for (let k = 1; k <= MAX_DEPTH; k++) {
    const trial = S.slice();
    trial[c] = bad;
    if (!settle(g, trial, null, k)) {
      const before = S.slice(); before[c] = bad;
      const touched = [];
      for (let x = 0; x < g.N; x++) if (trial[x] !== before[x]) touched.push(x);
      // nothing settled before the clash: the supposition breaks the pond on sight
      return { depth: touched.length ? k : 0, touched };
    }
  }
  return { depth: null, touched: [] };
}

/**
 * How cell c = v is proven from knowledge K: { tech 1–5 | 9, rule?, depth, spread }.
 * 1 Basics (rule = which easy rule, depth = easy steps before it), 2–5 the tricks
 * (depth = easy steps from the supposition to the clash), 9 unprovable.
 */
function proofOf(g, K, c, v) {
  const cl = closure(g, K);
  if (!cl) return { tech: 9 };
  if (cl.st[c] === v) {
    const [rule, step] = cl.by.get(c) ?? ['locked', 0];
    return { tech: 1, rule, depth: step };
  }
  if (cl.st[c] !== UNKNOWN) return { tech: 9 };   // the knowledge says the opposite: cannot happen from correct marks
  const bad = v === PAD ? WATER : PAD;
  for (let t = 2; t <= 5; t++) {
    if (!refutes(g, cl.st, c, bad, t)) continue;
    const { depth, touched } = depthOf(g, cl.st, c, bad);
    const n = g.n, r0 = (c / n) | 0, c0 = c % n;
    const reach = touched.reduce((m, x) => Math.max(m, Math.abs(((x / n) | 0) - r0), Math.abs((x % n) - c0)), 0);
    return { tech: t, depth, spread: { cells: touched.length, reach } };
  }
  return { tech: 9 };
}

/** Cells Basics would settle from K that the player has not marked. */
function easyOpen(g, K) {
  const cl = closure(g, K);
  if (!cl) return 0;
  let k = 0;
  for (let c = 0; c < g.N; c++) if (K[c] === UNKNOWN && cl.st[c] !== UNKNOWN) k++;
  return k;
}

/** When Basics are exhausted: the easiest trick that settles anything, and in how many cells. */
function trickWidth(g, K) {
  const cl = closure(g, K);
  if (!cl) return null;
  for (let t = 2; t <= 5; t++) {
    let k = 0;
    for (let c = 0; c < g.N; c++) {
      if (cl.st[c] !== UNKNOWN) continue;
      if (refutes(g, cl.st, c, PAD, t) || refutes(g, cl.st, c, WATER, t)) k++;
    }
    if (k) return { tech: t, width: k };
  }
  return { tech: 9, width: 0 };
}

/* ------------------------------------------------------------------ helpers */

const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
function spearman(a, b) {
  const n = a.length;
  if (n < 3) return null;
  const pos = (xs) => { const idx = xs.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]); const r = new Array(n); for (let i = 0; i < n;) { let j = i; while (j + 1 < n && idx[j + 1][0] === idx[i][0]) j++; for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1; i = j + 1; } return r; };
  const ra = pos(a), rb = pos(b), m = (n + 1) / 2;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { num += (ra[i] - m) * (rb[i] - m); da += (ra[i] - m) ** 2; db += (rb[i] - m) ** 2; }
  return da && db ? num / Math.sqrt(da * db) : null;
}
/** ms of [a, b] not spent away. */
const present = (away, a, b) => (b - a) - (away ?? []).reduce((s, [x, y]) => s + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0);

/* ------------------------------------------------------------------ replay */

const MARKS = new Set(['pad', 'lift', 'x', 'clearx']);

function replayRecord(rec, playerMedian) {
  const b = rec.board;
  const level = toLevel(b);
  const g = setup(level);
  const gL = setup(toLevel(b, true));
  const route = new Set(b.solution);
  const n = b.n, N = n * n;
  const locked = new Set([...b.anchors, ...(b.lilies ?? []), b.start, b.goal]);
  const P = b.solution.filter((x) => !locked.has(x)).length;

  // the player's board: 0 empty, 1 pad, 2 ✕ (who put it there does not matter for knowledge)
  const board = new Int8Array(N);
  const knowledge = () => {
    const K = g.st.slice();   // locked pads already PAD
    for (let c = 0; c < N; c++) {
      if (board[c] === 1 && route.has(c)) K[c] = PAD;
      else if (board[c] === 2 && !route.has(c)) K[c] = WATER;
    }
    return K;
  };
  const wrongNow = () => { for (let c = 0; c < N; c++) if ((board[c] === 1 && !route.has(c)) || (board[c] === 2 && route.has(c))) return true; return false; };

  const moves = [], stalls = [], trials = [], slips = [];
  const placedAt = new Map();   // cell -> index into moves of the live mark
  const patchOf = new Int16Array(N);
  b.regions.forEach((reg, i) => reg.forEach((c) => { patchOf[c] = i; }));
  const patches = b.regions.map((reg) => ({
    size: reg.length, twoCell: reg.length === 2, onRoute: reg.some((c) => route.has(c)) ? reg.filter((c) => route.has(c) && !locked.has(c)).length : 0,
    firstTouch: null, done: null,
  }));
  const touchedCells = new Map();
  let lastT = 0;

  for (const tap of rec.taps) {
    const think = present(rec.away, lastT, tap.t);
    lastT = tap.t;
    const c = tap.cell;
    if (c != null && c >= 0 && c < N) {
      const p = patches[patchOf[c]];
      if (p.firstTouch == null) p.firstTouch = tap.t;
      touchedCells.set(c, (touchedCells.get(c) ?? 0) + 1);
    }

    if (tap.kind === 'hint') {
      for (const x of tap.cells ?? (c != null ? [c] : [])) board[x] = 1;
      moves.push({ t: tap.t, kind: 'hint', think });
      continue;
    }
    if (tap.kind === 'refused') {
      // the game leaves a red ✕ where a refused pad was tapped
      moves.push({ t: tap.t, cell: c, kind: 'refused', why: tap.why ?? null, think, onRoute: route.has(c) });
      if (c != null) board[c] = 2;
      continue;
    }
    if (!MARKS.has(tap.kind) || c == null) { if (tap.kind !== 'heart') moves.push({ t: tap.t, kind: tap.kind, id: tap.id ?? null, think }); continue; }

    // take-backs: slips and trials
    if (tap.kind === 'lift' || tap.kind === 'clearx') {
      const at = placedAt.get(c);
      const m = at != null ? moves[at] : null;
      const kept = m ? tap.t - m.t : null;
      if (m && kept < SLIP_MS) { m.slip = true; slips.push({ t: m.t, cell: c, kind: m.kind }); }
      else if (m && tap.kind === 'lift') { m.trial = true; trials.push({ t: m.t, cell: c, keptMs: kept, wasRight: m.right }); }
      moves.push({ t: tap.t, cell: c, kind: tap.kind, g: tap.g ?? null, think, takesBack: m ? (m.right ? 'right' : 'wrong') : null, slip: !!(m && kept < SLIP_MS) });
      board[c] = 0;
      placedAt.delete(c);
      continue;
    }

    // a pad or ✕: label it against what the player knows right now
    const v = tap.kind === 'pad' ? PAD : WATER;
    const right = (v === PAD) === route.has(c);
    const K = knowledge();
    const wrongOnBoard = wrongNow();
    const m = { t: tap.t, cell: c, kind: tap.kind, g: tap.g ?? null, think, right, wrongOnBoard, easyOpen: easyOpen(g, K) };
    if (right && K[c] === UNKNOWN) {
      Object.assign(m, proofOf(g, K, c, v));
      const withLocked = proofOf(gL, K, c, v).tech;
      m.lockedOnly = withLocked < m.tech;   // easier (or only provable) if locked pads must be on the route
    } else if (right) m.tech = 0;           // already known (e.g. re-marking)
    moves.push(m);
    placedAt.set(c, moves.length - 1);
    board[c] = v === PAD ? 1 : 2;

    // a patch on the route is done when its route cells are all padded
    const p = patches[patchOf[c]];
    if (p.onRoute && p.done == null && b.regions[patchOf[c]].every((x) => !route.has(x) || locked.has(x) || board[x] === 1)) p.done = tap.t;
  }

  // stuck moments: long thinking before a tap
  const marks = moves.filter((m) => m.think != null);
  for (let i = 0; i < marks.length; i++) {
    const m = marks[i];
    if (!playerMedian || m.think <= STUCK_X * playerMedian) continue;
    // the board as it stood during the pause = before this tap: rebuild from earlier marks
    const before = new Int8Array(N);
    for (const x of moves) {
      if (x.t >= m.t) break;
      if (x.kind === 'pad' && x.cell != null) before[x.cell] = 1;
      else if ((x.kind === 'x' || x.kind === 'refused') && x.cell != null) before[x.cell] = 2;
      else if ((x.kind === 'lift' || x.kind === 'clearx') && x.cell != null) before[x.cell] = 0;
    }
    const K = g.st.slice();
    let mistake = false;
    for (let c = 0; c < N; c++) {
      if (before[c] === 1) { if (route.has(c)) K[c] = PAD; else mistake = true; }
      if (before[c] === 2) { if (!route.has(c)) K[c] = WATER; else mistake = true; }
    }
    const open = easyOpen(g, K);
    const kind = mistake ? 'mistake' : open === 0 ? 'real' : open >= LOST_CELLS ? 'lost' : 'missed';
    const tw = open === 0 ? trickWidth(g, K) : null;
    const endedBy = m.kind === 'hint' ? 'hint'
      : m.kind === 'refused' ? 'refused'
      : m.kind === 'powerup' ? 'powerup'
      : m.right === false ? 'wrong move'
      : m.trial ? 'trial'
      : m.tech === 9 ? 'unprovable'
      : m.tech ? 'proven ' + TECH[m.tech] : m.kind;
    stalls.push({ t: m.t, think: m.think, kind, easyOpen: open, trick: tw ? TECH[tw.tech] : null, width: tw?.width ?? null, endedBy, cell: m.cell ?? null });
  }
  if (rec.result !== 'win') {
    const tail = present(rec.away, lastT, (rec.end - rec.start) || lastT);
    if (playerMedian && tail > STUCK_X * playerMedian) stalls.push({ t: lastT, think: tail, kind: 'end', endedBy: rec.result });
  }

  // solving direction: order of correct pads against the route from the frog
  const order = routeOrder(level);   // flat cells, frog first
  const idx = new Map(order.map((c, i) => [c, i]));
  const padsInOrder = moves.filter((m) => m.kind === 'pad' && m.right && !m.slip && idx.has(m.cell));
  const rho = spearman(padsInOrder.map((_, i) => i), padsInOrder.map((m) => idx.get(m.cell)));
  const direction = rho == null ? null : rho > 0.5 ? 'frog-first' : rho < -0.5 ? 'flower-first' : 'jumping';

  // the solver on this exact board
  const tr = trace(level);
  const sm = tr ? fromTrace(tr) : null;
  const trL = trace(toLevel(b, true));
  const smL = trL ? fromTrace(trL) : null;

  // the moment the replay calls hardest: the longest real stall, and where it ended
  const hardest = stalls.filter((s) => s.kind === 'real').sort((a, b2) => b2.think - a.think)[0] ?? null;
  const sc = typeof rec.stuckCell === 'number' ? rec.stuckCell : null;
  const stuckMatch = sc != null && hardest?.cell != null ? {
    samePatch: patchOf[sc] === patchOf[hardest.cell],
    cellDist: Math.max(Math.abs(((sc / n) | 0) - ((hardest.cell / n) | 0)), Math.abs((sc % n) - (hardest.cell % n))),
  } : null;

  const labelled = moves.filter((m) => (m.kind === 'pad' || m.kind === 'x') && !m.slip);
  const count = (f) => labelled.filter(f).length;
  const playMs = present(rec.away, 0, (rec.end - rec.start) || lastT);
  return {
    id: rec.id, player: rec.player ?? rec.device, device: rec.device, mode: rec.mode, mixed: !!rec.mixed, modeSwitches: rec.modeSwitches ?? [], result: rec.result,
    ratings: rec.ratings ?? [],
    set: rec.pond?.set, group: rec.pond?.group ?? null, puzzleId: rec.pond?.puzzleId, L: rec.pond?.L ?? null,
    order: rec.pond?.order ?? null, attempt: rec.pond?.attempt ?? 1, kind: rec.pond?.kind ?? null, deal: rec.pond?.deal ?? null,
    n, P, rating: rec.rating ?? null, guessed: rec.guessed ?? null, stuckCell: rec.stuckCell ?? null,
    session: rec.session ?? null, experience: rec.experience ?? null, deviceInfo: rec.deviceInfo ?? null, app: rec.app ?? null,
    playMs, awayMs: (rec.end - rec.start || lastT) - playMs, perPad: P ? playMs / 1000 / P : null,
    solver: sm && { R: sm.R, tPad: sm.tPad, S: sm.S, L: sm.L, D: sm.D, score: sm.score, B: sm.B, Llocked: smL?.L ?? null, Rlocked: smL?.R ?? null },
    moves, stalls, trials, slips,
    patches, direction, xPerPad: P ? count((m) => m.kind === 'x') / P : null,
    touchedTwice: [...touchedCells.values()].filter((k) => k > 1).length,
    stuckMatch,
    totals: {
      marks: labelled.length,
      wrongPads: count((m) => m.kind === 'pad' && !m.right),
      wrongX: count((m) => m.kind === 'x' && !m.right),
      byTech: Object.fromEntries(Object.entries(TECH).map(([k, name]) => [name, count((m) => m.right && m.tech === +k)])),
      unprovable: count((m) => m.right && m.tech === 9),
      lockedOnly: count((m) => m.lockedOnly),
      trickMoves: count((m) => m.right && m.tech >= 2 && m.tech <= 5),
      trickMovesAfterStall: labelled.filter((m) => m.right && m.tech >= 2 && m.tech <= 5 && playerMedian && m.think > STUCK_X * playerMedian).length,
      stalls: Object.fromEntries(['real', 'missed', 'lost', 'mistake', 'end'].map((k) => [k, stalls.filter((s) => s.kind === k).length])),
      trials: trials.length, slips: slips.length,
      hints: moves.filter((m) => m.kind === 'hint').length,
      refused: moves.filter((m) => m.kind === 'refused').length,
    },
  };
}

/* ------------------------------------------------------------------ main */

/* One row per play: the table to open in a spreadsheet. */
const CSV_COLS = [
  ['id', (r) => r.id], ['player', (r) => r.player], ['mode', (r) => r.mode], ['set', (r) => r.set], ['group', (r) => r.group],
  ['puzzleId', (r) => r.puzzleId], ['ladderPond', (r) => r.L], ['size', (r) => r.n], ['result', (r) => r.result],
  ['rating', (r) => r.rating], ['guessed', (r) => r.guessed], ['padsToFind', (r) => r.P], ['secondsPerPad', (r) => r.perPad?.toFixed(2)],
  ['playSeconds', (r) => (r.playMs / 1000).toFixed(1)], ['awaySeconds', (r) => (r.awayMs / 1000).toFixed(1)],
  ['solverRank', (r) => r.solver?.R], ['solverL', (r) => r.solver?.L], ['solverD', (r) => r.solver?.D?.toFixed(3)],
  ['realStalls', (r) => r.totals.stalls.real], ['missedEasy', (r) => r.totals.stalls.missed], ['lost', (r) => r.totals.stalls.lost], ['stuckOnMistake', (r) => r.totals.stalls.mistake],
  ['basicsMoves', (r) => r.totals.byTech.basics], ['pairsMoves', (r) => r.totals.byTech.pairs], ['shortMoves', (r) => r.totals.byTech.short],
  ['tryMoves', (r) => r.totals.byTech.try], ['twiceMoves', (r) => r.totals.byTech.twice], ['unprovableMoves', (r) => r.totals.unprovable],
  ['wrongPads', (r) => r.totals.wrongPads], ['wrongX', (r) => r.totals.wrongX], ['trials', (r) => r.totals.trials], ['slips', (r) => r.totals.slips],
  ['hints', (r) => r.totals.hints], ['refused', (r) => r.totals.refused], ['lockedOnlyMoves', (r) => r.totals.lockedOnly],
  ['direction', (r) => r.direction], ['xPerPad', (r) => r.xPerPad?.toFixed(2)], ['attempt', (r) => r.attempt],
  ['device', (r) => r.deviceInfo?.kind], ['pointer', (r) => r.deviceInfo?.pointer], ['appVersion', (r) => r.app?.version],
];
const csvCell = (v) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

for (const [IN, OUT, CSV] of RUNS) {
  if (!existsSync(IN)) { console.log(`no ${IN} — run fetch_logs.mjs first`); continue; }
const logs = JSON.parse(readFileSync(IN, 'utf8')).filter((r) => r?.schema === 2 && r.board?.solution);
  // each player's normal pause: the median gap between taps over all their plays, time away removed
  const gaps = new Map();
  for (const r of logs) {
    const who = r.player ?? r.device;
    const list = gaps.get(who) ?? [];
    let last = 0;
    for (const t of r.taps) { list.push(present(r.away, last, t.t)); last = t.t; }
    gaps.set(who, list);
  }
  const med = new Map([...gaps].map(([k, v]) => [k, median(v)]));
  
  const t0 = Date.now();
  const out = [];
  for (const r of logs) {
    try { out.push(replayRecord(r, med.get(r.player ?? r.device))); } catch (err) { console.warn(`record ${r.id}: ${err.message}`); }
  }
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify({ replayed: new Date().toISOString(), playerMedianMs: Object.fromEntries(med), records: out }));
  console.log(`replayed ${out.length} of ${logs.length} records in ${((Date.now() - t0) / 1000).toFixed(1)} s → ${OUT}`);
  if (CSV) {
    writeFileSync(CSV, [CSV_COLS.map((c) => c[0]).join(','), ...out.map((r) => CSV_COLS.map(([, f]) => csvCell(f(r))).join(','))].join('\n'));
    console.log(`  table → ${CSV}`);
  }
}
