/* Pond Tracer Player — the dry-run engine (see ../README.md).
   tools/lib/grade.mjs + tools/depth/trace.mjs, recording EVERY move. If the
   grader changes, change this to match and run ../test/parity.mjs.
   Same solver, same order, same answers; it only writes down each thing it does:
   every rule it checks, every cell a rule settles (with the reason), every cell it
   visits when stuck, every supposition and how it ends, every decision.
   Sets globalThis.DryRun = { run, CellName, PAD, WATER, UNK }.

   Board layers: 0 = the real board, 1 = a supposition on top of it, 2 = a second
   supposition inside the first (Try twice). A frame stores only what changed
   (ops); the page rebuilds any frame from checkpoints.

   Detail levels (lv): 0 decisions and milestones, 1 each supposition and how it
   ends, 2 each rule check, 3 each single cell a rule settles. */
(function () {
  'use strict';
  const PAD = 1, WATER = 0, UNK = -1;
  const ONE_STEP = 1, QUICK = 3;
  const RULES = ['cap', 'square', 'reach', 'done'];

  function nbrIdx(n) {
    const out = [];
    for (let i = 0; i < n * n; i++) {
      const r = (i / n) | 0, c = i % n, xs = [];
      if (r > 0) xs.push(i - n);
      if (r < n - 1) xs.push(i + n);
      if (c > 0) xs.push(i - 1);
      if (c < n - 1) xs.push(i + 1);
      out.push(xs);
    }
    return out;
  }

  /* e: a bank entry { n, g, a, p, s, f, w } */
  function setup(e) {
    const n = e.n, N = n * n, nb = nbrIdx(n);
    const owner = new Int16Array(N), patches = [];
    for (let i = 0; i < N; i++) { const p = parseInt(e.g[i], 36); owner[i] = p; (patches[p] ||= []).push(i); }
    const locked = new Uint8Array(N);
    for (const i of [...e.a, ...e.p, e.f, e.w]) locked[i] = 1;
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
    const st = new Int8Array(N).fill(UNK);
    for (let i = 0; i < N; i++) if (locked[i]) st[i] = PAD;
    return { n, N, nb, owner, quads, locked, patches, frog: e.f, flower: e.w, st };
  }

  /* --------------------------------------------------- the four easy rules
     Each looks at a board and answers without changing it:
       { bad: { why, cells } }                 the board is broken
       { set: [{ c, v, why, ref }], touched }  cells it settles; touched = patches
     `touched` is what grade.mjs counts (settleCells returns patches touched). */

  const patchCount = (g, cells) => new Set(cells.map((c) => g.owner[c])).size;

  function cap(g, st) {
    const set = [];
    for (let p = 0; p < g.patches.length; p++) {
      const cells = g.patches[p];
      if (!cells) continue;
      const pads = cells.filter((c) => st[c] === PAD);
      if (pads.length > 2) return { bad: { why: 'three', cells: pads, p } };
      if (pads.length === 2 && !g.nb[pads[0]].includes(pads[1])) return { bad: { why: 'apart', cells: pads, p } };
      if (!pads.length) continue;
      for (const c of cells) {
        if (st[c] !== UNK) continue;
        if (pads.length === 2) set.push({ c, v: WATER, why: 'full', ref: pads, p });
        else if (!g.nb[c].includes(pads[0])) set.push({ c, v: WATER, why: 'far', ref: pads, p });
      }
    }
    return { set, touched: patchCount(g, set.map((x) => x.c)) };
  }

  function square(g, st) {
    const set = [];
    for (let c = 0; c < g.N; c++) {
      if (st[c] === PAD) {
        for (const q of g.quads[c]) if (q[0] === c && q.every((x) => st[x] === PAD)) return { bad: { why: '2x2', cells: q } };
        continue;
      }
      if (st[c] !== UNK) continue;
      const q = g.quads[c].find((qq) => qq.every((x) => x === c || st[x] === PAD));
      if (q) set.push({ c, v: WATER, why: 'square', ref: q.filter((x) => x !== c) });
    }
    return { set, touched: patchCount(g, set.map((x) => x.c)) };
  }

  /* Which open cells some frog-to-flower path can use, and which every path
     must use (biconnected blocks; grade.mjs's routeCells, unchanged). */
  function routeCells(g, st) {
    const { N, nb, frog, flower } = g;
    const open = (x) => st[x] !== WATER;
    const disc = new Int32Array(N).fill(-1), low = new Int32Array(N);
    const blocks = [], edgeStack = [];
    let time = 0;
    const parent = new Int32Array(N).fill(-1), it = new Int32Array(N);
    const stack = [frog];
    disc[frog] = low[frog] = time++;
    while (stack.length) {
      const v = stack[stack.length - 1];
      if (it[v] < nb[v].length) {
        const w = nb[v][it[v]++];
        if (!open(w)) continue;
        if (disc[w] < 0) { parent[w] = v; disc[w] = low[w] = time++; edgeStack.push(v, w); stack.push(w); }
        else if (w !== parent[v] && disc[w] < disc[v]) { edgeStack.push(v, w); if (disc[w] < low[v]) low[v] = disc[w]; }
      } else {
        stack.pop();
        const p = parent[v];
        if (p < 0) continue;
        if (low[v] < low[p]) low[p] = low[v];
        if (low[v] >= disc[p]) {
          const s = new Set();
          while (edgeStack.length) { const b = edgeStack.pop(), a = edgeStack.pop(); s.add(a); s.add(b); if (a === p && b === v) break; }
          blocks.push([...s]);
        }
      }
    }
    if (disc[flower] < 0) return null;
    if (frog === flower) return { usable: new Set([frog]), forced: new Set([frog]) };
    const blocksOf = new Map();
    blocks.forEach((b, i) => { for (const x of b) { if (!blocksOf.has(x)) blocksOf.set(x, []); blocksOf.get(x).push(i); } });
    const prev = new Map([[frog, -1]]), q = [frog];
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

  function reach(g, st) {
    const rc = routeCells(g, st);
    if (!rc) return { bad: { why: 'cut', cells: [g.frog, g.flower] } };
    const water = [], pad = [];
    for (let c = 0; c < g.N; c++) {
      if (st[c] === WATER) continue;
      if (!rc.usable.has(c)) {
        if (st[c] === PAD && !g.locked[c]) return { bad: { why: 'stranded', cells: [c] } };
        if (st[c] === UNK) water.push({ c, v: WATER, why: 'unreachable' });
      } else if (rc.forced.has(c) && st[c] === UNK) pad.push({ c, v: PAD, why: 'forced' });
    }
    const touched = (water.length ? patchCount(g, water.map((x) => x.c)) : 0) + (pad.length ? patchCount(g, pad.map((x) => x.c)) : 0);
    return { set: [...water, ...pad], touched };
  }

  function done(g, st) {
    const { N, nb, frog, flower } = g;
    const seen = new Uint8Array(N), q = [frog];
    seen[frog] = 1;
    for (let h = 0; h < q.length; h++) for (const x of nb[q[h]]) if (st[x] === PAD && !seen[x]) { seen[x] = 1; q.push(x); }
    if (!seen[flower]) return { set: [], touched: 0, open: true };
    const rc = routeCells(g, Int8Array.from(st, (v) => (v === PAD ? PAD : WATER)));
    for (let c = 0; c < N; c++) if (st[c] === PAD && !g.locked[c] && !rc.forced.has(c)) return { bad: { why: 'extra', cells: [c] } };
    const set = [];
    for (let c = 0; c < N; c++) if (st[c] === UNK) set.push({ c, v: WATER, why: 'complete' });
    return { set, touched: patchCount(g, set.map((x) => x.c)) };
  }

  const RULE_FN = [cap, square, reach, done];

  /* ---------------------------------------------------------------- solve */

  function run(e, { maxFrames = 600_000 } = {}) {
    const g = setup(e);
    const layers = [g.st, null, null];
    const F = [];
    const steps = [0, 0, 0, 0, 0];
    const waves = [];
    let tries = 0, ctx = null, truncated = false, quiet = 0;
    const ctxOf = (o) => (ctx = { ...o, up: ctx });
    const popCtx = () => { ctx = ctx.up; };
    // quiet > 0 suppresses frames below level 1 once the budget is spent
    const emit = (f, ops) => {
      if (F.length >= maxFrames && f.lv >= 1) { truncated = true; if (!ops) return; f = { lv: 9, k: 'hidden' }; }
      f.ctx = ctx; f.tries = tries; f.w = waves.length;
      if (ops) f.ops = ops;
      F.push(f);
    };
    const put = (L, c, v) => { layers[L][c] = v; return [L, c, v]; };
    const open = (L) => { layers[L] = Int8Array.from(layers[L - 1]); return ['open', L]; };
    const close = (L) => { layers[L] = null; return ['close', L]; };
    const unknownCount = (L) => layers[L].reduce((a, v) => a + (v === UNK ? 1 : 0), 0);

    /* run the easy rules on layer L until they stop (or `limit` patches settled) */
    function settle(L, limit, real) {
      let made = 0;
      for (;;) {
        if (made >= limit) {
          let bad = null, rule = null;
          for (let i = 0; i < 4 && !bad; i++) { const r = RULE_FN[i](g, layers[L]); if (r.bad) { bad = r.bad; rule = RULES[i]; } }
          emit({ lv: 1, k: 'look', L, made, limit, rule, bad });
          return !bad;
        }
        let fired = false;
        for (let i = 0; i < 4; i++) {
          const r = RULE_FN[i](g, layers[L]);
          if (r.bad) { emit({ lv: 1, k: 'break', L, rule: RULES[i], bad: r.bad }); return false; }
          if (r.set.length) {
            emit({ lv: 2, k: 'check', L, rule: RULES[i], count: r.set.length, pads: r.set.filter((x) => x.v === PAD).length, touched: r.touched, made, limit });
            r.set.forEach((x, j) => emit({ lv: 3, k: 'cell', L, rule: RULES[i], c: x.c, v: x.v, why: x.why, ref: x.ref, p: x.p, j: j + 1, of: r.set.length }, [put(L, x.c, x.v)]));
            made += r.touched;
            if (real) steps[0] += r.touched;
            fired = true;
            break;
          }
          emit({ lv: 2, k: 'check', L, rule: RULES[i], count: 0, made, limit, open: r.open });
        }
        if (!fired) { emit({ lv: 2, k: 'quiet', L, made, limit }); return true; }
      }
    }

    /* T2 Pairs (limit 1) and T3 Short check (limit 3), on the real board */
    function quickCheck(t, limit) {
      let k = 0;
      const st = layers[0];
      for (let c = 0; c < g.N; c++) {
        if (st[c] !== UNK) continue;
        for (const v of [PAD, WATER]) {
          k++; tries++;
          ctxOf({ t, c, v, k, L: 1 });
          emit({ lv: 1, k: 'try', L: 1, t, c, v, n: k }, [open(1), put(1, c, v)]);
          const ok = settle(1, limit, false);
          emit({ lv: 1, k: ok ? 'survive' : 'refuted', L: 1, t, c, v, n: k });
          emit({ lv: 2, k: 'undo', L: 1, t, c, v }, [close(1)]);
          popCtx();
          if (!ok) return { c, v, k };
        }
      }
      return { c: -1, k };
    }

    /* T4 Try it (depth 1) and T5 Try twice (depth 2), on layer L */
    function lookahead(L, depth, t) {
      let k = 0;
      const st = layers[L];
      for (let c = 0; c < g.N; c++) {
        if (st[c] !== UNK) continue;
        for (const v of [PAD, WATER]) {
          k++; tries++;
          const T = L + 1;
          ctxOf({ t, c, v, k, L: T, inner: L > 0 });
          emit({ lv: 1, k: 'try', L: T, t, c, v, n: k, inner: L > 0 }, [open(T), put(T, c, v)]);
          let broke = !settle(T, Infinity, false);
          while (!broke && depth > 1 && unknownCount(T) > 0) {
            emit({ lv: 1, k: 'stuckin', L: T, t, c, v });
            const r = lookahead(T, depth - 1, 4);
            if (r.c < 0) { emit({ lv: 1, k: 'stuckin-none', L: T, t, c, v, n: r.k }); break; }
            if (!settle(T, Infinity, false)) broke = true;
          }
          emit({ lv: 1, k: broke ? 'refuted' : 'survive', L: T, t, c, v, n: k, inner: L > 0 });
          emit({ lv: 2, k: 'undo', L: T, t, c, v }, [close(T)]);
          popCtx();
          if (broke) {
            const val = v === PAD ? WATER : PAD;
            // on the real board the caller records the decision
            if (L > 0) emit({ lv: 1, k: 'innerdecide', L, c, v: val, n: k }, [put(L, c, val)]);
            return { c, v, k };
          }
        }
      }
      return { c: -1, k };
    }

    emit({ lv: 0, k: 'start', locked: [...g.locked].reduce((a, x) => a + x, 0), unknown: unknownCount(0) });
    let status = 'solved', stall = 0, waveFrom = null;
    const closeWave = () => {
      if (!waveFrom) return;
      const S = waveFrom.S, st = layers[0];
      let pads = 0, water = 0;
      for (let c = 0; c < g.N; c++) if (S[c] === UNK && !g.locked[c]) { if (st[c] === PAD) pads++; else if (st[c] === WATER) water++; }
      const w = { step: waveFrom.step, t: waveFrom.t, c: waveFrom.c, pads, water };
      waves.push(w);
      emit({ lv: 0, k: 'wave', ...w });
      waveFrom = null;
    };
    for (;;) {
      ctx = stall ? { phase: 'cascade', step: stall } : { phase: 'opening' };
      emit({ lv: 0, k: stall ? 'cascade' : 'opening', step: stall });
      if (!settle(0, Infinity, true)) { status = 'contradiction'; break; }
      closeWave();
      if (unknownCount(0) === 0) break;
      stall++;
      const S = Int8Array.from(layers[0]);
      ctx = { phase: 'stuck', step: stall };
      emit({ lv: 0, k: 'stuck', step: stall, unknown: unknownCount(0) });
      let found = null;
      for (let t = 2; t <= 5 && !found; t++) {
        ctx = { phase: 'tech', step: stall, t };
        emit({ lv: 0, k: 'tech', step: stall, t, unknown: unknownCount(0) });
        const res = t <= 3 ? quickCheck(t, t === 2 ? ONE_STEP : QUICK) : lookahead(0, t - 3, t);
        ctx = { phase: 'tech', step: stall, t };
        if (res.c < 0) { emit({ lv: 0, k: 'techfail', step: stall, t, n: res.k }); continue; }
        const val = res.v === PAD ? WATER : PAD;
        steps[t - 1]++;
        found = { t, c: res.c, v: val, n: res.k };
        emit({ lv: 0, k: 'decide', step: stall, t, c: res.c, v: val, bad: res.v, n: res.k }, [put(0, res.c, val)]);
        waveFrom = { S, step: stall, t, c: res.c };
      }
      if (!found) { status = 'stall'; break; }
    }
    ctx = { phase: 'end' };
    const route = new Set(e.s);
    let matches = status === 'solved';
    if (matches) for (let c = 0; c < g.N; c++) if ((layers[0][c] === PAD) !== route.has(c)) matches = false;
    let r = 1;
    for (let t = 4; t >= 0; t--) if (steps[t] > 0) { r = t + 1; break; }
    let given = 0;
    for (let c = 0; c < g.N; c++) if (g.locked[c]) given++;
    const toFind = route.size - given;
    emit({ lv: 0, k: 'end', status, matches, r, steps: steps.slice(), toFind });
    return { g, F, waves, steps, r, status, matches, toFind, given, tries, truncated };
  }

  const CellName = (n, i) => String.fromCharCode(65 + (i % n)) + (((i / n) | 0) + 1);
  globalThis.DryRun = { run, CellName, PAD, WATER, UNK, routeCells, setup };
})();
