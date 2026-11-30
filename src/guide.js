/* Domino Path — the guide: the next move, and why.
   -----------------------------------------------------------------------------
   The hand-holding on the opening ponds needs one thing the rest of the game
   never asks for: from the board AS THE PLAYER HAS IT, which tile comes next,
   and a reason a beginner can follow. Pointing at the stored route would do the
   first half, but it would teach "follow the finger" — the reason is the lesson.

   So this is the grader's simplest-first solver (tools/lib/grade.mjs — Cap,
   Square, Reach, Done, then the short checks and Try it), ported to the browser
   because that file pulls in node:crypto, and run from the player's state:
   their pads and the locked pads are pads, their ✕ are water. It applies one
   technique at a time and stops at the first PAD it can prove that the player
   has not laid yet. The water it had to settle on the way there is handed back
   as well, so the board can show those tiles as faint ✕ — the "because" of the
   hint, drawn where it happened.

   Before any of that it looks for the two things that would make the solve
   contradict itself: a pad off the route (lift it) and an ✕ on it (clear it).
   Every banked pond has exactly one route, so "off the route" is a fact about
   the pond, not an opinion of the guide.

   Pure functions only, like engine.js. */

import { FILL, MARK } from './engine.js';

const PAD = 1, WATER = 0, UNKNOWN = -1;

function neighbours(n) {
  const out = [];
  for (let i = 0; i < n * n; i++) {
    const r = (i / n) | 0, c = i % n, a = [];
    if (r > 0) a.push(i - n);
    if (r < n - 1) a.push(i + n);
    if (c > 0) a.push(i - 1);
    if (c < n - 1) a.push(i + 1);
    out.push(a);
  }
  return out;
}

function setup(level, board) {
  const { n, regions } = level;
  const N = n * n;
  const nb = neighbours(n);
  const owner = new Int16Array(N);
  regions.forEach((reg, i) => reg.forEach(([r, c]) => { owner[r * n + c] = i; }));
  const locked = new Uint8Array(N);
  for (const [r, c] of [...level.anchors, level.start, level.goal]) locked[r * n + c] = 1;
  const quads = [];
  for (let i = 0; i < N; i++) {
    const r = (i / n) | 0, c = i % n, qs = [];
    for (const [dr, dc] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
      const r0 = r + dr, c0 = c + dc;
      if (r0 < 0 || c0 < 0 || r0 + 1 >= n || c0 + 1 >= n) continue;
      const q = r0 * n + c0;
      qs.push([q, q + 1, q + n, q + n + 1]);
    }
    quads.push(qs);
  }
  const st = new Int8Array(N).fill(UNKNOWN);
  for (let i = 0; i < N; i++) {
    const v = board[(i / n) | 0][i % n];
    if (locked[i] || v === FILL) st[i] = PAD;
    else if (v === MARK) st[i] = WATER;
  }
  return {
    n, N, nb, owner, quads, locked,
    patches: regions.map((reg) => reg.map(([r, c]) => r * n + c)),
    frog: level.start[0] * n + level.start[1],
    flower: level.goal[0] * n + level.goal[1],
    st,
  };
}

/* ------------------------------------------------------------ techniques
   Each returns null for a contradiction, else the facts it found:
   { c, v, tech, focus } — the cell, PAD or WATER, which reason, and the cells
   that reason is about (glowed on the board). They do NOT change the state;
   the caller applies them, so the same code serves the explaining pass and the
   contradiction checks. */

/** Cap: a patch holds at most two pads, and two must touch. */
function tCap(g, st) {
  const out = [];
  for (const cells of g.patches) {
    const pads = cells.filter((c) => st[c] === PAD);
    if (pads.length > 2) return { broke: 'cap' };
    if (pads.length === 2 && !g.nb[pads[0]].includes(pads[1])) return { broke: 'cap' };
    if (!pads.length) continue;
    for (const c of cells) {
      if (st[c] !== UNKNOWN) continue;
      if (pads.length === 2) out.push({ c, v: WATER, tech: 'full', focus: cells });
      else if (!g.nb[c].includes(pads[0])) out.push({ c, v: WATER, tech: 'touch', focus: cells });
    }
  }
  return out;
}

/** Square: a pad that would close a 2×2 with certain pads is water. */
function tSquare(g, st) {
  const out = [];
  for (let c = 0; c < g.N; c++) {
    if (st[c] === PAD) {
      for (const q of g.quads[c]) if (q[0] === c && q.every((x) => st[x] === PAD)) return { broke: 'square' };
      continue;
    }
    if (st[c] !== UNKNOWN) continue;
    const q = g.quads[c].find((qq) => qq.every((x) => x === c || st[x] === PAD));
    if (q) out.push({ c, v: WATER, tech: 'square', focus: q });
  }
  return out;
}

/* Which open cells some frog-to-flower path can use, and which every such path
   must cross: the blocks and cut vertices on Mosskip-to-flower path of the
   block-cut tree (as in grade.mjs). Null when frog and flower are cut apart. */
function routeCells(g, st) {
  const { N, nb, frog, flower } = g;
  const open = (x) => st[x] !== WATER;
  const disc = new Int32Array(N).fill(-1), low = new Int32Array(N);
  const blocks = [];
  const edgeStack = [];
  let time = 0;
  const parent = new Int32Array(N).fill(-1);
  const it = new Int32Array(N);
  const stack = [frog];
  disc[frog] = low[frog] = time++;
  while (stack.length) {
    const v = stack[stack.length - 1];
    if (it[v] < nb[v].length) {
      const w = nb[v][it[v]++];
      if (!open(w)) continue;
      if (disc[w] < 0) {
        parent[w] = v;
        disc[w] = low[w] = time++;
        edgeStack.push(v, w);
        stack.push(w);
      } else if (w !== parent[v] && disc[w] < disc[v]) {
        edgeStack.push(v, w);
        if (disc[w] < low[v]) low[v] = disc[w];
      }
    } else {
      stack.pop();
      const p = parent[v];
      if (p < 0) continue;
      if (low[v] < low[p]) low[p] = low[v];
      if (low[v] >= disc[p]) {
        const set = new Set();
        while (edgeStack.length) {
          const b = edgeStack.pop(), a = edgeStack.pop();
          set.add(a); set.add(b);
          if (a === p && b === v) break;
        }
        blocks.push([...set]);
      }
    }
  }
  if (disc[flower] < 0) return null;
  const blocksOf = new Map();
  blocks.forEach((b, i) => { for (const x of b) { if (!blocksOf.has(x)) blocksOf.set(x, []); blocksOf.get(x).push(i); } });
  const prev = new Map([[frog, -1]]);
  const q = [frog];
  for (let h = 0; h < q.length; h++) {
    const u = q[h];
    if (u === flower) break;
    const nexts = u < N ? (blocksOf.get(u) ?? []).map((b) => N + b) : blocks[u - N];
    for (const v of nexts) if (!prev.has(v)) { prev.set(v, u); q.push(v); }
  }
  const usable = new Set(), forced = new Set();
  for (let u = flower; u !== -1; u = prev.get(u)) {
    if (u < N) forced.add(u);
    else for (const x of blocks[u - N]) usable.add(x);
  }
  return { usable, forced };
}

/** Reach: water where no route can go, a pad where every route must. */
function tReach(g, st) {
  const rc = routeCells(g, st);
  if (!rc) return { broke: 'cut' };
  const out = [];
  for (let c = 0; c < g.N; c++) {
    if (st[c] === WATER) continue;
    if (!rc.usable.has(c)) {
      if (st[c] === PAD && !g.locked[c]) return { broke: 'stray' };
      if (st[c] === UNKNOWN) out.push({ c, v: WATER, tech: 'dead', focus: [c] });
    } else if (rc.forced.has(c) && st[c] === UNKNOWN) out.push({ c, v: PAD, tech: 'pass', focus: [c] });
  }
  return out;
}

/** Done: certain pads that join frog to flower are the route. */
function tDone(g, st) {
  const { N, nb, frog, flower } = g;
  const seen = new Uint8Array(N);
  const q = [frog];
  seen[frog] = 1;
  for (let h = 0; h < q.length; h++) for (const x of nb[q[h]]) if (st[x] === PAD && !seen[x]) { seen[x] = 1; q.push(x); }
  if (!seen[flower]) return [];
  const rc = routeCells(g, st.map((v) => (v === PAD ? PAD : WATER)));
  for (let c = 0; c < N; c++) if (st[c] === PAD && !g.locked[c] && !rc.forced.has(c)) return { broke: 'stray' };
  const out = [];
  for (let c = 0; c < N; c++) if (st[c] === UNKNOWN) out.push({ c, v: WATER, tech: 'done', focus: [c] });
  return out;
}

const BASIC = [tCap, tSquare, tReach, tDone];

/** The first basic technique that finds anything: its facts, [] when stalled,
    or { broke } when the state contradicts a rule. */
function basicStep(g, st) {
  for (const t of BASIC) {
    const r = t(g, st);
    if (r.broke) return r;
    if (r.length) return r;
  }
  return [];
}

/** Run the basics to a standstill, at most `cap` facts deep. Returns the rule
    that broke, or null when the state holds. */
function settle(g, st, cap = Infinity) {
  for (let made = 0; ;) {
    const r = basicStep(g, st);
    if (r.broke) return r.broke;
    if (!r.length) return null;
    for (const f of r) st[f.c] = f.v;
    made += r.length;
    if (made >= cap) {
      for (const t of BASIC) { const x = t(g, st.slice()); if (x.broke) return x.broke; }
      return null;
    }
  }
}

const unknownCells = (g, st) => {
  const out = [];
  for (let c = 0; c < g.N; c++) if (st[c] === UNKNOWN) out.push(c);
  return out;
};

/** Suppose each open cell both ways; the first supposition that breaks within
    `cap` easy deductions settles that cell the other way. `depth` 2 narrows one
    supposition further before giving up on it (Try twice). */
function suppose(g, st, cap, depth = 1, order = null) {
  const cells = order ? order.filter((c) => st[c] === UNKNOWN) : unknownCells(g, st);
  // try the PAD side of a route cell first: a refuted "water" is what proves a pad
  for (const c of cells) {
    for (const v of [WATER, PAD]) {
      const trial = st.slice();
      trial[c] = v;
      let broke = settle(g, trial, cap);
      while (!broke && depth > 1 && trial.includes(UNKNOWN)) {
        const deeper = suppose(g, trial, Infinity, depth - 1);
        if (deeper === 'broke') { broke = 'deep'; break; }
        if (!deeper) break;
        trial[deeper.c] = deeper.v;
        broke = settle(g, trial);
      }
      if (broke) return { c, v: v === PAD ? WATER : PAD, tech: v === WATER ? 'ifwater' : 'ifpad', why: broke, focus: [c] };
    }
  }
  return null;
}

/** The route's cells (flat), frog first, in crossing order. */
function routeOrder(level) {
  const n = level.n;
  const route = new Set(level.solution.map(([r, c]) => r * n + c));
  const nb = neighbours(n);
  const frog = level.start[0] * n + level.start[1];
  const out = [frog], seen = new Set([frog]);
  for (let h = 0; h < out.length; h++) for (const x of nb[out[h]]) if (route.has(x) && !seen.has(x)) { seen.add(x); out.push(x); }
  return out;
}

const cellOf = (n, i) => [(i / n) | 0, i % n];

/**
 * How hard the route pad at (r, c) was to see from `board` (as it stood before
 * the pad went down): 1 when the Basics reach it, 3 when a short check does,
 * 4 when it takes a Try it or more — the grader's ranks (grade.mjs). The
 * player's wrong marks are left out: what they know is their pads on the
 * route and their ✕ off it. Null for a cell off the route. Praise reads it
 * (praise.js): Meowdoku's trumpet is for its R4+ cells the same way.
 */
export function moveRank(level, board, r, c) {
  const n = level.n;
  const route = new Set(level.solution.map(([rr, cc]) => rr * n + cc));
  const target = r * n + c;
  if (!route.has(target)) return null;
  const known = board.map((row, rr) => row.map((v, cc) => {
    const on = route.has(rr * n + cc);
    return (v === FILL && !on) || (v === MARK && on) ? null : v;
  }));
  const g = setup(level, known);
  const st = g.st;
  if (settle(g, st)) return null;
  if (st[target] === PAD) return 1;
  for (let guard = 0; guard < g.N; guard++) {
    const f = suppose(g, st, 1) || suppose(g, st, 3);
    if (!f) return 4;
    st[f.c] = f.v;
    if (settle(g, st)) return null;
    if (st[target] === PAD) return 3;
  }
  return 4;
}

/* ------------------------------------------------------------- the words
   Short enough for one line under the board on a phone. `say` is the line with
   the tile pointed at; `look` is the softer first nudge, when only the patch is
   lit and the tile is still the player's to find. */

const BECAUSE = {
  full: 'That patch already holds its hop, so the ✕ tiles are out',
  touch: 'A hop’s two pads must touch, so the ✕ tiles are out',
  square: 'A pad on the ✕ would make a 2×2 square',
  dead: 'The ✕ tiles lead nowhere',
  done: 'The ✕ tiles are not needed',
};

const BREAKS = {
  cap: 'a patch would break the one-hop rule',
  square: 'four pads would make a 2×2 square',
  cut: 'Mosskip couldn’t reach the crystal ball',
  stray: 'a pad would be left off the route',
  deep: 'Mosskip runs out of ways across',
};

function words(hint, prior) {
  if (hint.kind === 'lift') {
    return {
      say: '**Lift this pad.** It isn’t on Mosskip’s way across. Tap it to take it off.',
      look: 'One of your pads isn’t on the way across. Check the glowing patch.',
    };
  }
  if (hint.kind === 'clear') {
    return {
      say: '**Clear this ✕.** The route needs this tile. Tap the ✕ to clear it.',
      look: 'One of your ✕ is on the route. Check the glowing patch.',
    };
  }
  if (hint.tech === 'pass') {
    const lead = prior && BECAUSE[prior];
    return {
      say: lead
        ? `**Pad here.** ${lead}. Every way to the crystal ball goes through this tile.`
        : '**Pad here.** Every way from Mosskip to the crystal ball goes through this tile.',
      look: 'One tile in the glowing patch is on every way to the crystal ball. Find it.',
    };
  }
  if (hint.tech === 'ifwater') {
    return {
      say: `**Pad here.** With a cross on it, ${BREAKS[hint.why] ?? BREAKS.deep}.`,
      look: 'One tile in the glowing patch can’t take a cross. Which one?',
    };
  }
  return {
    say: '**Pad here.** Keep the route growing from Mosskip.',
    look: 'Keep the route going from Mosskip. The glowing patch is next.',
  };
}

/**
 * The cells the board lights for `hint` at `stage` (1: the guide says where to
 * look, 2: the hand is on the tile): the hint's patch, the hand's tile
 * included, so the hand never points into a dark patch. Only that one patch,
 * at both stages (Zayan, 2026-11-28: "only glow one region at a time"); the
 * cells the reason is about are said in the line and drawn as faint ✕.
 */
export function litCells(hint) {
  return hint ? hint.patch : [];
}

/**
 * The guide's next step for this board, or null when there is nothing to do
 * (the route is down, or the board is not this level's).
 *
 * Returns {
 *   kind:  'pad' | 'lift' | 'clear',
 *   cell:  [r, c]            — the tile to tap,
 *   patch: [[r, c]…]         — its patch, lit for the first nudge,
 *   focus: [[r, c]…]         — the cells the reason is about,
 *   ghost: [[r, c]…]         — water the guide settled on the way (faint ✕),
 *   tech, say, look          — which reason, and the two lines that tell it
 * }
 */
export function nextStep(level, board) {
  if (!level || !board || board.length !== level.n) return null;
  const n = level.n;
  const route = new Set(level.solution.map(([r, c]) => r * n + c));
  const g = setup(level, board);
  const order = routeOrder(level);
  const rank = new Map(order.map((c, i) => [c, i]));
  const patchOf = (c) => g.patches[g.owner[c]].map((x) => cellOf(n, x));
  const pack = (hint, why = null, ghosts = []) => {
    const near = ghosts
      .map((x) => [x, Math.abs(((x / n) | 0) - ((hint.c / n) | 0)) + Math.abs((x % n) - (hint.c % n))])
      .sort((a, b) => a[1] - b[1])
      .slice(0, 8);
    // the reason the line gives is the one nearest the tile it points at, and
    // the cells lit with the hand are the ones that reason is about (the full
    // patch, the would-be square) — so "that patch" always has one to look at
    const because = near.length && why ? why.get(near[0][0]) : null;
    const w = words(hint, because?.tech);
    const focus = hint.tech === 'pass' && because && because.tech !== 'dead' ? because.focus : (hint.focus ?? [hint.c]);
    return {
      kind: hint.kind,
      cell: cellOf(n, hint.c),
      patch: patchOf(hint.c),
      focus: focus.map((x) => cellOf(n, x)),
      ghost: near.map(([x]) => cellOf(n, x)),
      tech: hint.tech ?? hint.kind,
      say: w.say,
      look: w.look,
    };
  };

  // 1. what the player has down that the route cannot keep
  for (const c of order.concat([...Array(g.N).keys()])) {
    const v = board[(c / n) | 0][c % n];
    if (v === FILL && !g.locked[c] && !route.has(c)) return pack({ kind: 'lift', c });
  }
  for (const c of order) {
    if (board[(c / n) | 0][c % n] === MARK) return pack({ kind: 'clear', c });
  }

  // nothing left to lay?
  const missing = order.filter((c) => !g.locked[c] && board[(c / n) | 0][c % n] !== FILL);
  if (!missing.length) return null;

  // 2. the simplest proof of a pad the player has not laid
  const st = g.st;
  const ghosts = [];
  const why = new Map();   // ghost cell -> the fact that ruled it out
  const pickPad = (facts) => facts
    .filter((f) => f.v === PAD && board[(f.c / n) | 0][f.c % n] !== FILL)
    .sort((a, b) => (rank.get(a.c) ?? 1e9) - (rank.get(b.c) ?? 1e9))[0];
  for (let guard = 0; guard < 4 * g.N; guard++) {
    let facts = basicStep(g, st);
    if (facts.broke) break;
    if (!facts.length) {
      const f = suppose(g, st, 1, 1, order) || suppose(g, st, 3, 1, order)
        || suppose(g, st, Infinity, 1, order) || suppose(g, st, Infinity, 2, order);
      if (!f) break;
      facts = [f];
    }
    const pad = pickPad(facts);
    if (pad && route.has(pad.c)) return pack({ kind: 'pad', ...pad }, why, ghosts);
    for (const f of facts) {
      st[f.c] = f.v;
      if (f.v === WATER && board[(f.c / n) | 0][f.c % n] !== MARK) { ghosts.push(f.c); why.set(f.c, f); }
    }
  }

  // 3. the solver stalled (it should not on a banked pond): walk the route
  return pack({ kind: 'pad', c: missing[0], tech: 'route' });
}
