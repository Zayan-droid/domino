/* Domino Path — rules engine.
   Pure functions only: no React, no DOM. Everything the game claims about a
   board is decided here, which is also what makes it testable in isolation.

   The three rules:
     1. every reed patch (region) holds exactly one hop = 2 orthogonally
        adjacent lilypads
    2. the frog and flower join through an unbroken route
     3. no 2x2 block of lilypads anywhere (four bunched pads sink)
*/

export const EMPTY = 0;
export const MARK = 1;
export const FILL = 2;

export const key = (r, c) => r + ',' + c;

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Map every cell to the index of the region that owns it. */
export function regionMap(level) {
  const m = new Map();
  level.regions.forEach((cells, i) => {
    cells.forEach(([r, c]) => m.set(key(r, c), i));
  });
  return m;
}

/** Fresh board: everything empty except the locked anchor pads. */
export function makeBoard(level) {
  const b = Array.from({ length: level.n }, () => new Array(level.n).fill(EMPTY));
  for (const [r, c] of level.anchors) b[r][c] = FILL;
  return b;
}

export function isAnchor(level, r, c) {
  return level.anchors.some(([ar, ac]) => ar === r && ac === c);
}

/** Which sides of a cell face a different region (or the board edge). */
export function cellBorders(level, rmap, r, c) {
  const mine = rmap.get(key(r, c));
  const side = (rr, cc) => {
    if (rr < 0 || cc < 0 || rr >= level.n || cc >= level.n) return true;
    return rmap.get(key(rr, cc)) !== mine;
  };
  return {
    top: side(r - 1, c),
    bottom: side(r + 1, c),
    left: side(r, c - 1),
    right: side(r, c + 1),
  };
}

const EMPTY_REPORT = {
  errors: new Set(),
  satisfied: new Set(),
  regionState: [],
  filled: 0,
  regionsDone: 0,
  totalRegions: 0,
  connected: false,
  goalReached: false,
  won: false,
  solved: false,
  pieces: 0,
  brokenRules: [],
};

/**
 * Inspect a board and report everything the UI needs.
 *
 * The size guard matters: when the player switches level, React re-renders with
 * the NEW level but the OLD board for one frame. Without this, reading row 7 of
 * a 5-row array throws. Returning a neutral report for that single frame is
 * both safe and invisible.
 */
export function analyze(level, board) {
  if (!level || !board || board.length !== level.n ||
      board.some((row) => !row || row.length !== level.n)) {
    return { ...EMPTY_REPORT, totalRegions: level ? level.regions.length : 0 };
  }

  const n = level.n;
  const errors = new Set();
  const satisfied = new Set();
  const regionState = [];
  const brokenRules = new Set();

  const filledCells = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (board[r][c] === FILL) filledCells.push([r, c]);
    }
  }
  const isFilled = new Set(filledCells.map(([r, c]) => key(r, c)));

  // --- rule 1: exactly one domino per region -------------------------------
  level.regions.forEach((cells, i) => {
    const inside = cells.filter(([r, c]) => board[r][c] === FILL);
    if (inside.length === 0) {
      regionState[i] = 'empty';
      return;
    }
    if (inside.length === 1) {
      // a lone pad mid-solve is normal progress, not a mistake
      regionState[i] = 'partial';
      return;
    }
    if (inside.length > 2) {
      regionState[i] = 'error';
      brokenRules.add('count');
      inside.forEach(([r, c]) => errors.add(key(r, c)));
      return;
    }
    const [a, b] = inside;
    const adjacent = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;
    if (adjacent) {
      regionState[i] = 'done';
      satisfied.add(i);
    } else {
      regionState[i] = 'error';
      brokenRules.add('split');
      inside.forEach(([r, c]) => errors.add(key(r, c)));
    }
  });

  // --- rule 3: no 2x2 block ------------------------------------------------
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const quad = [[r, c], [r, c + 1], [r + 1, c], [r + 1, c + 1]];
      if (quad.every(([rr, cc]) => board[rr][cc] === FILL)) {
        brokenRules.add('square');
        quad.forEach(([rr, cc]) => errors.add(key(rr, cc)));
      }
    }
  }

  // --- rule 2: one unbroken route ------------------------------------------
  let connected = false;
  if (filledCells.length > 0) {
    const seen = new Set();
    const stack = [filledCells[0]];
    seen.add(key(filledCells[0][0], filledCells[0][1]));
    while (stack.length) {
      const [r, c] = stack.pop();
      for (const [dr, dc] of DIRS) {
        const rr = r + dr, cc = c + dc;
        const k = key(rr, cc);
        if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
        if (isFilled.has(k) && !seen.has(k)) {
          seen.add(k);
          stack.push([rr, cc]);
        }
      }
    }
    connected = seen.size === filledCells.length;
  }

  // how many separate islands of pads exist right now — a placement that MERGES
  // islands makes this drop, which is the "it connects!" moment worth celebrating
  let pieces = 0;
  if (filledCells.length > 0) {
    const seen = new Set();
    for (const [r, c] of filledCells) {
      const k0 = key(r, c);
      if (seen.has(k0)) continue;
      pieces += 1;
      seen.add(k0);
      const stack = [[r, c]];
      while (stack.length) {
        const [rr, cc] = stack.pop();
        for (const [dr, dc] of DIRS) {
          const a = rr + dr, b = cc + dc, kk = key(a, b);
          if (a < 0 || b < 0 || a >= n || b >= n) continue;
          if (isFilled.has(kk) && !seen.has(kk)) { seen.add(kk); stack.push([a, b]); }
        }
      }
    }
  }

  // Does a run of pads already join the frog (start) to the flower (goal)?
  let goalReached = false;
  if (level.start && level.goal) {
    const sKey = key(level.start[0], level.start[1]);
    const gKey = key(level.goal[0], level.goal[1]);
    if (isFilled.has(sKey) && isFilled.has(gKey)) {
      const seen = new Set([sKey]);
      const stack = [level.start];
      while (stack.length) {
        const [r, c] = stack.pop();
        for (const [dr, dc] of DIRS) {
          const rr = r + dr, cc = c + dc, k = key(rr, cc);
          if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
          if (isFilled.has(k) && !seen.has(k)) { seen.add(k); stack.push([rr, cc]); }
        }
      }
      goalReached = seen.has(gKey);
    }
  }

  const regionsDone = satisfied.size;

  // WIN — every reed patch holds its one hop, the frog can reach the flower, and
  // no rule is broken. A valid route may coexist with disconnected completed
  // patches, so `connected` is kept as diagnostic state rather than a win gate.
  const solved =
    regionsDone === level.regions.length &&
    errors.size === 0 &&
    goalReached;
  const won = solved;

  if (!goalReached && regionsDone === level.regions.length) brokenRules.add('split-path');

  return {
    errors,
    satisfied,
    regionState,
    filled: filledCells.length,
    regionsDone,
    totalRegions: level.regions.length,
    connected,
    goalReached,
    won,
    solved,
    pieces,
    brokenRules: [...brokenRules],
  };
}

/**
 * The ordered pad-to-pad path the frog will hop, from the start (frog) to the
 * goal (flower), following only filled lilypads. BFS gives the shortest such
 * chain, which is exactly the sequence of hops we want to animate. Returns an
 * array of [r, c] beginning at `start` and ending at `goal`, or null when no
 * unbroken route connects them yet.
 */
export function routePath(level, board) {
  if (!level || !level.start || !level.goal || !board) return null;
  const n = level.n;
  const filled = (r, c) =>
    r >= 0 && c >= 0 && r < n && c < n && board[r] && board[r][c] === FILL;

  const [sr, sc] = level.start;
  const [gr, gc] = level.goal;
  if (!filled(sr, sc) || !filled(gr, gc)) return null;

  const prev = new Map();
  const startK = key(sr, sc);
  const seen = new Set([startK]);
  const queue = [[sr, sc]];
  while (queue.length) {
    const [r, c] = queue.shift();
    if (r === gr && c === gc) break;
    for (const [dr, dc] of DIRS) {
      const rr = r + dr, cc = c + dc, k = key(rr, cc);
      if (filled(rr, cc) && !seen.has(k)) {
        seen.add(k);
        prev.set(k, key(r, c));
        queue.push([rr, cc]);
      }
    }
  }

  const goalK = key(gr, gc);
  if (!seen.has(goalK)) return null;

  const path = [];
  let cur = goalK;
  while (cur !== undefined) {
    const [r, c] = cur.split(',').map(Number);
    path.push([r, c]);
    cur = prev.get(cur);
  }
  return path.reverse();
}

/** Pads joined to Mosskip through orthogonal, filled neighbours. */
export function connectedPads(level, board) {
  if (!level?.start || !board || board.length !== level.n) return new Set();
  const n = level.n;
  const filled = (r, c) =>
    r >= 0 && c >= 0 && r < n && c < n && board[r] && board[r][c] === FILL;

  // every pad joined back to the frog — a bud on anything else is out of reach
  const alive = new Set();
  if (level.start && filled(level.start[0], level.start[1])) {
    const stack = [level.start];
    alive.add(key(level.start[0], level.start[1]));
    while (stack.length) {
      const [r, c] = stack.pop();
      for (const [dr, dc] of DIRS) {
        const rr = r + dr, cc = c + dc, k = key(rr, cc);
        if (filled(rr, cc) && !alive.has(k)) { alive.add(k); stack.push([rr, cc]); }
      }
    }
  }

  return alive;
}

/**
 * The state of each lily's bloom (see lilies.js).
 *
 * A bloom opens when the pad it rides is joined, pad to touching pad, back to
 * the frog — the route reached it. That is the entire test: no patch arithmetic,
 * nothing a player cannot see by following the pads with their eye.
 *
 * There is one flower, on the goal, and opening it IS winning: a route from the
 * frog to the flower with no rule broken wins the pond. Patches the route does
 * not pass through may stay empty, and locked pads it does not touch may stay
 * apart. The patch rule only limits — never three pads in a patch, never two
 * that do not touch — and placementBreaksRule already refuses those taps.
 */
export function bloomState(level, board, report, lilies) {
  const blank = { blooms: [], open: 0, total: 0, whole: false };
  if (!level || !board || !lilies || board.length !== level.n) return blank;

  const alive = connectedPads(level, board);

  const blooms = lilies.map((b) => ({
    tip: b.tip,
    kind: b.kind,
    open: alive.has(b.tip),
  }));

  const open = blooms.filter((b) => b.open).length;
  const whole =
    blooms.length > 0 &&
    open === blooms.length &&
    report.errors.size === 0;

  return { blooms, open, total: blooms.length, whole };
}

/** Tap cycle: empty -> mark -> lilypad -> empty. Reversed on right-click. */
export function nextState(cur, backwards = false) {
  if (backwards) {
    if (cur === EMPTY) return FILL;
    if (cur === FILL) return MARK;
    return EMPTY;
  }
  if (cur === EMPTY) return MARK;
  if (cur === MARK) return FILL;
  return EMPTY;
}

/** Cells the player has wrong vs. the stored solution — powers the hint button. */
export function firstMistake(level, board) {
  const sol = new Set(level.solution.map(([r, c]) => key(r, c)));
  for (let r = 0; r < level.n; r++) {
    for (let c = 0; c < level.n; c++) {
      if (board[r][c] === FILL && !sol.has(key(r, c))) return { r, c, kind: 'extra' };
    }
  }
  return null;
}

/** A correct pad the player has not placed yet — the "show me one" hint. */
export function hintCell(level, board) {
  const wrong = firstMistake(level, board);
  if (wrong) return { ...wrong };
  for (const [r, c] of level.solution) {
    if (board[r][c] !== FILL) return { r, c, kind: 'missing' };
  }
  return null;
}

/**
 * If dropping a pad on (r, c) would immediately break one of the three rules,
 * return that rule's key ('square' | 'count' | 'split'); otherwise null. A single
 * placement can only ever break rule 3 (close a 2×2 block) or rule 1 (a third pad
 * in a patch, or a non-touching pair). Rule 2 (one connected route) is a win-time
 * check, never a per-move violation — building the route up from separate islands
 * is normal, valid play — so it is not considered here.
 *
 * This is the ONLY thing that makes a move "wrong": a pad that keeps all three
 * rules is always allowed, whether or not it matches the stored solution.
 */
export function placementBreaksRule(level, board, r, c) {
  const n = level.n;
  const fill = (rr, cc) =>
    rr >= 0 && cc >= 0 && rr < n && cc < n && board[rr] && board[rr][cc] === FILL;

  // rule 3 — would this close up a 2×2 block with pads already down?
  const quads = [
    [[r - 1, c - 1], [r - 1, c], [r, c - 1]],
    [[r - 1, c], [r - 1, c + 1], [r, c + 1]],
    [[r + 1, c - 1], [r + 1, c], [r, c - 1]],
    [[r + 1, c], [r + 1, c + 1], [r, c + 1]],
  ];
  if (quads.some((q) => q.every(([rr, cc]) => fill(rr, cc)))) return 'square';

  // rule 1 — this patch would hold the wrong number or shape of pads
  const ri = regionMap(level).get(key(r, c));
  const region = level.regions[ri] || [];
  const inside = region.filter(([rr, cc]) => fill(rr, cc));
  if (inside.length >= 2) return 'count';
  if (inside.length === 1) {
    const [ar, ac] = inside[0];
    if (Math.abs(ar - r) + Math.abs(ac - c) !== 1) return 'split';
  }
  return null;
}
