/* Lily (pin) placement and its proof — the engine once behind tools/lilies.mjs (now in legacy/old-230/tools),
   shared with tools/build_banks.mjs so every bank board ships proven pins.
   See legacy/old-230/tools/lilies.mjs for what the property is and why it matters. */

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const key = (r, c) => r + ',' + c;

// ---------------------------------------------------------------- board facts

/** Steps from the frog to each solution cell, along the solution. */
function solDist(level) {
  const sol = new Set(level.solution.map(([r, c]) => key(r, c)));
  const s = key(level.start[0], level.start[1]);
  const d = new Map([[s, 0]]);
  const q = [s];
  while (q.length) {
    const k = q.shift();
    const [r, c] = k.split(',').map(Number);
    for (const [dr, dc] of DIRS) {
      const nk = key(r + dr, c + dc);
      if (sol.has(nk) && !d.has(nk)) { d.set(nk, d.get(k) + 1); q.push(nk); }
    }
  }
  return d;
}

/**
 * The starting placement: the goal, plus the far end of every limb hanging off
 * the frog-to-goal spine. A flower belongs at the tip of a stem, so this is
 * where the buds want to be on looks alone; the proof below only ever adds to it.
 */
function seedLilies(level) {
  const sol = new Set(level.solution.map(([r, c]) => key(r, c)));
  const nbr = (k) => {
    const [r, c] = k.split(',').map(Number);
    return DIRS.map(([dr, dc]) => key(r + dr, c + dc)).filter((x) => sol.has(x));
  };
  const sK = key(level.start[0], level.start[1]);
  const gK = key(level.goal[0], level.goal[1]);
  const prev = new Map([[sK, null]]);
  const dist = new Map([[sK, 0]]);
  const q = [sK];
  while (q.length) {
    const k = q.shift();
    for (const n of nbr(k)) if (!prev.has(n)) {
      prev.set(n, k); dist.set(n, dist.get(k) + 1); q.push(n);
    }
  }
  const spine = new Set();
  for (let k = gK; k != null; k = prev.get(k)) spine.add(k);
  const seen = new Set(spine);
  const tips = [gK];
  for (const s of spine) {
    for (const n of nbr(s)) {
      if (seen.has(n)) continue;
      const comp = [n]; seen.add(n);
      const st = [n];
      while (st.length) {
        const k = st.pop();
        for (const x of nbr(k)) if (!seen.has(x)) { seen.add(x); comp.push(x); st.push(x); }
      }
      tips.push(comp.reduce((a, b) => (dist.get(b) > dist.get(a) ? b : a)));
    }
  }
  // never the frog's own cell: that pad is down from the first frame and joined
  // to itself, so a bud there can refute nothing and would only sit under the frog
  return new Set(tips.filter((k) => k !== sK));
}

/**
 * Every legal pad shape for each patch, given the cells pinned by anchors and
 * lilies: nothing, a lone pad, or a touching pair — and always containing every
 * pinned cell, since those pads are already down and cannot be lifted.
 */
function patchShapes(level, pinned) {
  const adj = (a, b) => {
    const [ar, ac] = a.split(',').map(Number);
    const [br, bc] = b.split(',').map(Number);
    return Math.abs(ar - br) + Math.abs(ac - bc) === 1;
  };
  return level.regions.map((cells) => {
    const ks = cells.map(([r, c]) => key(r, c));
    const mine = ks.filter((k) => pinned.has(k));
    const out = [];
    if (mine.length === 0) {
      out.push([]);
      for (const k of ks) out.push([k]);
      for (let a = 0; a < ks.length; a++)
        for (let b = a + 1; b < ks.length; b++)
          if (adj(ks[a], ks[b])) out.push([ks[a], ks[b]]);
    } else if (mine.length === 1) {
      out.push([mine[0]]);
      for (const k of ks) if (k !== mine[0] && adj(k, mine[0])) out.push([mine[0], k]);
    } else if (mine.length === 2) {
      out.push([mine[0], mine[1]]);
    } else {
      return null; // three pinned pads in one patch — the pond is malformed
    }
    return out;
  });
}

// ------------------------------------------------------------------ the proof

const NODE_CAP = 12_000_000;

// How many refutable boards one greedy round looks at before spending a bud. One
// is enough to make progress; a handful is enough to spend WELL, and past that
// the sweep starts paying for the expensive half — proving the patches that
// CANNOT be starved — which tells the choice nothing.
const WITNESSES = 6;

/**
 * Look for the board that must not exist: every lily joined to the frog, no rule
 * broken, and one patch left short of its hop. The player would read that board
 * as finished.
 *
 * Returns { bad: false } when no such board exists anywhere — the pond passes —
 * or { bad: true, starved, witness } with the offending patch and the full pad
 * layout that got there. The witness is what makes the greedy cheap: every bud it
 * fails to reach is a candidate that kills this board outright. Pass `want` above
 * 1 to keep sweeping for that many such boards and get them all back in `found`,
 * which lets one round choose the bud that kills the most of them.
 *
 * { bad: null } means the search ran out of room (never on the shipped data — the
 * caller treats it as a failure, not a pass).
 */
function starve(level, lilies, { emptyOnly = false, want = 1 } = {}) {
  const n = level.n;
  const N = n * n;
  const idx = (r, c) => r * n + c;
  const kToI = (k) => { const [r, c] = k.split(',').map(Number); return idx(r, c); };
  const iToK = (p) => key(Math.floor(p / n), p % n);

  const pinned = new Set([
    ...level.anchors.map(([r, c]) => key(r, c)),
    ...lilies,
    key(level.start[0], level.start[1]),
    key(level.goal[0], level.goal[1]),
  ]);
  const shapes = patchShapes(level, pinned);
  if (shapes.some((s) => s === null)) return { bad: true, reason: 'malformed' };
  const dom0 = shapes.map((list) => list.map((cfg) => cfg.map(kToI)));

  const R = level.regions.length;
  const targets = [...new Set([...lilies,
    key(level.start[0], level.start[1]), key(level.goal[0], level.goal[1])])].map(kToI);

  const nb = [];
  const quadsOf = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const list = [];
    for (const [dr, dc] of DIRS) {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && cc >= 0 && rr < n && cc < n) list.push(idx(rr, cc));
    }
    nb[idx(r, c)] = list;
    const qs = [];
    for (const [dr, dc] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
      const r0 = r + dr, c0 = c + dc;
      if (r0 < 0 || c0 < 0 || r0 + 1 >= n || c0 + 1 >= n) continue;
      qs.push([idx(r0, c0), idx(r0, c0 + 1), idx(r0 + 1, c0), idx(r0 + 1, c0 + 1)]);
    }
    quadsOf[idx(r, c)] = qs;
  }

  const fill = new Uint8Array(N);
  const open = new Uint8Array(R);   // 1 = patch not yet decided
  const mask = new Uint8Array(N);
  const seen = new Uint8Array(N);
  const stack = new Int32Array(N);

  const closes2x2 = (cells) => {
    for (const p of cells) for (const q of quadsOf[p])
      if (fill[q[0]] && fill[q[1]] && fill[q[2]] && fill[q[3]]) return true;
    return false;
  };
  /** Are all targets joined to the frog across `mask`? */
  const joined = () => {
    seen.fill(0);
    if (!mask[targets[0]]) return false;
    let top = 0;
    stack[top++] = targets[0];
    seen[targets[0]] = 1;
    while (top) {
      const p = stack[--top];
      for (const q of nb[p]) if (mask[q] && !seen[q]) { seen[q] = 1; stack[top++] = q; }
    }
    return targets.every((t) => seen[t]);
  };

  let nodes = 0, capped = false, witness = null;

  const search = (dom, left) => {
    if (nodes++ > NODE_CAP) { capped = true; return false; }

    // upper bound on the join: a cell counts if a pad is on it, or some shape
    // still open to its patch could put one there. If the targets cannot be
    // joined even then, nothing below this node can join them.
    mask.fill(0);
    for (let p = 0; p < N; p++) if (fill[p]) mask[p] = 1;
    for (let i = 0; i < R; i++) if (open[i])
      for (const cfg of dom[i]) for (const p of cfg) mask[p] = 1;
    if (!joined()) return false;

    if (left === 0) {
      for (let p = 0; p < N; p++) mask[p] = fill[p];
      if (!joined()) return false;
      witness = [];
      for (let p = 0; p < N; p++) if (fill[p]) witness.push(iToK(p));
      return true;
    }

    let pick = -1, fewest = Infinity;
    for (let i = 0; i < R; i++) if (open[i] && dom[i].length < fewest) {
      fewest = dom[i].length; pick = i;
    }
    if (fewest === 0) return false;

    for (const cfg of dom[pick]) {
      for (const p of cfg) fill[p] = 1;
      if (closes2x2(cfg)) { for (const p of cfg) fill[p] = 0; continue; }
      open[pick] = 0;
      // forward-check: drop any shape elsewhere that now closes a 2x2
      const next = dom.slice();
      let dead = false;
      for (let i = 0; i < R && !dead; i++) {
        if (!open[i]) continue;
        next[i] = dom[i].filter((c) => !closes2x2(c));
        if (next[i].length === 0) dead = true;
      }
      const hit = !dead && search(next, left - 1);
      open[pick] = 1;
      for (const p of cfg) fill[p] = 0;
      if (hit) return true;
      if (capped) return false;
    }
    return false;
  };

  // cheapest patches to refute first — the ones with the fewest legal shapes
  const order = dom0.map((_, i) => i).sort((a, b) => dom0[a].length - dom0[b].length);
  let unknown = false;
  const found = [];
  for (const starved of order) {
    const lim = emptyOnly ? 0 : 1;
    const dom = dom0.map((o, i) => (i === starved ? o.filter((c) => c.length <= lim) : o));
    if (dom[starved].length === 0) continue;
    fill.fill(0); open.fill(1);
    nodes = 0; capped = false; witness = null;
    if (search(dom, R)) {
      if (want <= 1) return { bad: true, starved, witness };
      found.push({ starved, witness });
      // enough boards to choose a bud by; the rest of the sweep is the expensive
      // half (proving a patch CANNOT be starved) and buys nothing here
      if (found.length >= want) break;
    }
    if (capped) unknown = true;
  }
  if (found.length) return { bad: true, ...found[0], found };
  return unknown ? { bad: null, reason: 'capped' } : { bad: false };
}

/** Which cells of `board` are pads joined to the frog. */
function reachedIn(level, board) {
  const pads = new Set(board);
  const s = key(level.start[0], level.start[1]);
  const seen = new Set();
  if (!pads.has(s)) return seen;
  seen.add(s);
  const st = [s];
  while (st.length) {
    const [r, c] = st.pop().split(',').map(Number);
    for (const [dr, dc] of DIRS) {
      const nk = key(r + dr, c + dc);
      if (pads.has(nk) && !seen.has(nk)) { seen.add(nk); st.push(nk); }
    }
  }
  return seen;
}

// ----------------------------------------------------------------- the choice

/**
 * Grow one pond's lily set until no board can leave a patch short.
 *
 * Each round asks the search for a handful of boards that still get away with it
 * (WITNESSES of them, one per patch it can starve). A bud on a solution cell such
 * a board never REACHED refutes it outright — that board can never come back,
 * because the bud on it would be shut — so each board hands back a set of cells
 * that would kill it, and the bud appearing in the most of those sets is the one
 * worth spending. One well-placed bud often answers every board in the round.
 *
 * Ties go to a cell that is already an anchor, since the pad was on the board
 * from the first frame and the bud costs the player nothing, and then to the cell
 * farthest from the frog, which is where a plant would flower.
 */
function chooseLilies(level, log) {
  const anchors = new Set(level.anchors.map(([r, c]) => key(r, c)));
  const sK = key(level.start[0], level.start[1]);
  const sol = level.solution.map(([r, c]) => key(r, c)).filter((k) => k !== sK);
  const dist = solDist(level);
  const lilies = seedLilies(level);
  const added = [];

  /**
   * Drop any bud the proof turns out not to need. The greedy adds one per round,
   * but a lily also PINS a pad, and a pinned pad can take the slack out of
   * patches elsewhere — so the last few added sometimes cover for each other.
   * Trying them newest-first leaves a set that is minimal by inclusion: no bud
   * the guarantee could do without, out of the ones the proof asked for.
   */
  const shrink = () => {
    for (let i = added.length - 1; i >= 0; i--) {
      const drop = added[i];
      lilies.delete(drop);
      if (starve(level, [...lilies]).bad === false) {
        added.splice(i, 1);
        log?.(`    dropped a bud the proof did not need (${drop})`);
      } else {
        lilies.add(drop);
      }
    }
  };

  for (let round = 0; round < 60; round++) {
    const res = starve(level, [...lilies], { want: WITNESSES });
    if (res.bad === false) {
      if (added.length > 1) shrink();
      return { lilies: [...lilies].sort((a, b) => (dist.get(a) ?? 0) - (dist.get(b) ?? 0)), proven: true };
    }
    let kills;
    if (res.bad === null || !res.found) {
      // The proof ran out of room. Pinning a pad the player did not already have
      // shrinks the pond's slack and the search along with it.
      kills = [sol.filter((k) => !lilies.has(k) && !anchors.has(k))];
      log?.(`    proof stalled (${res.reason ?? 'no witness'}) — pinning a fresh pad`);
    } else {
      kills = res.found.map(({ witness }) => {
        const reached = reachedIn(level, witness);
        return sol.filter((k) => !lilies.has(k) && !reached.has(k));
      });
    }
    const score = new Map();
    for (const set of kills) for (const k of new Set(set)) score.set(k, (score.get(k) ?? 0) + 1);
    if (!score.size) break;
    const best = [...score.keys()].sort((a, b) => {
      if (score.get(a) !== score.get(b)) return score.get(b) - score.get(a);
      const aw = anchors.has(a) ? 1 : 0, bw = anchors.has(b) ? 1 : 0;
      if (aw !== bw) return bw - aw;
      return (dist.get(b) ?? 0) - (dist.get(a) ?? 0);
    })[0];
    lilies.add(best);
    added.push(best);
  }
  return { lilies: [...lilies], proven: false };
}

/** Everything about a placement that has to be true before it is even proven. */
function shapeErrors(level, lilies) {
  const out = [];
  const sol = new Set(level.solution.map(([r, c]) => key(r, c)));
  const gK = key(level.goal[0], level.goal[1]);
  const sK = key(level.start[0], level.start[1]);
  if (!lilies.length) out.push('no lilies field');
  if (!lilies.includes(gK)) out.push('the flower is not a lily');
  if (lilies.includes(sK)) out.push('a bud sits under the frog');
  const stray = lilies.filter((k) => !sol.has(k));
  if (stray.length) out.push(`lily off the solution: ${stray}`);
  if (new Set(lilies).size !== lilies.length) out.push('duplicate lily');
  return out;
}

export { key, seedLilies, starve, chooseLilies, shapeErrors };
