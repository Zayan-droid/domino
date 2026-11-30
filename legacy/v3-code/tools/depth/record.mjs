/* Domino Path — the tracer, recorded move by move, for the tracer player page.
   -----------------------------------------------------------------------------
   Replays exactly what tools/depth/trace.mjs does — the same Basics (grade.mjs),
   the same scan order, the same limits for T2–T5 — but keeps every move so a
   page can show it: each Basic rule that settles cells, each stall, how many
   suppositions each technique tried, the winning supposition's own chain of
   consequences and what broke, then the cascade. record() checks itself against
   trace() and throws if they ever disagree.

   Measure only: nothing here feeds the banks. */

import { internals } from '../lib/grade.mjs';
import { trace, summarize } from './trace.mjs';

const { setup, BASIC, PAD, WATER, UNKNOWN, ONE_STEP, QUICK } = internals;
const RULES = ['cap', 'square', 'reach', 'done'];

/** Which Basic breaks the pond as it stands (grade.mjs broken(), named), or null. */
function breaker(g, st) {
  for (let i = 0; i < BASIC.length; i++) if (BASIC[i](g, st.slice()) < 0) return RULES[i];
  return null;
}

/** The cells to point at when `rule` breaks the pond. */
function breakCells(g, st, rule) {
  if (rule === 'cap') {
    for (const cells of g.patches) {
      const pads = cells.filter((c) => st[c] === PAD);
      if (pads.length > 2 || (pads.length === 2 && !g.nb[pads[0]].includes(pads[1]))) return { cells: pads, detail: pads.length > 2 ? 'three' : 'apart' };
    }
  }
  if (rule === 'square') {
    for (let c = 0; c < g.N; c++) for (const q of g.quads[c]) if (q.every((x) => st[x] === PAD)) return { cells: q, detail: '2x2' };
  }
  if (rule === 'reach') {
    // frog-to-flower through non-water cells?
    const seen = new Uint8Array(g.N), q = [g.frog];
    seen[g.frog] = 1;
    for (let h = 0; h < q.length; h++) for (const x of g.nb[q[h]]) if (st[x] !== WATER && !seen[x]) { seen[x] = 1; q.push(x); }
    if (!seen[g.flower]) return { cells: [g.frog, g.flower], detail: 'cut' };
    return { cells: [], detail: 'stranded' };
  }
  if (rule === 'done') return { cells: [], detail: 'extra' };
  return { cells: [], detail: '' };
}

/** grade.mjs settle(), keeping each Basic's settlings as moves. false = broken. */
function settleRec(g, st, cap, moves) {
  for (let made = 0; ;) {
    if (made >= cap) {
      const b = breaker(g, st);
      if (b) { moves.push({ break: b, ...breakCells(g, st, b), looked: true }); return false; }
      return true;
    }
    let progressed = false;
    for (let i = 0; i < BASIC.length; i++) {
      const before = st.slice();
      const r = BASIC[i](g, st);
      if (r < 0) { moves.push({ break: RULES[i], ...breakCells(g, before, RULES[i]) }); return false; }
      if (r > 0) {
        const cells = [];
        for (let c = 0; c < g.N; c++) if (before[c] !== st[c]) cells.push([c, st[c]]);
        moves.push({ rule: RULES[i], cells, made: r });
        made += r; progressed = true; break;
      }
    }
    if (!progressed) return true;
  }
}

/** Does supposing S[c] = v break the pond within technique t (trace.mjs refutes), recording the chain. */
function refutesRec(g, S, c, v, t, moves) {
  const trial = S.slice();
  trial[c] = v;
  if (t === 2) return !settleRec(g, trial, ONE_STEP, moves);
  if (t === 3) return !settleRec(g, trial, QUICK, moves);
  let ok = settleRec(g, trial, Infinity, moves);
  if (ok && t === 5) {
    // inside the supposition: Try it on other cells (grade.mjs lookahead depth 1), then Basics again
    while (trial.includes(UNKNOWN)) {
      let inner = null;
      for (let d = 0; d < g.N && !inner; d++) {
        if (trial[d] !== UNKNOWN) continue;
        for (const w of [PAD, WATER]) {
          const t2 = trial.slice();
          t2[d] = w;
          if (!settleRec(g, t2, Infinity, [])) { inner = { c: d, bad: w, v: w === PAD ? WATER : PAD }; break; }
        }
      }
      if (!inner) break;
      trial[inner.c] = inner.v;
      moves.push({ inner: true, c: inner.c, bad: inner.bad, v: inner.v });
      if (!settleRec(g, trial, Infinity, moves)) { ok = false; break; }
    }
  }
  return !ok;
}

const quiet = (g, S, c, v, t) => refutesRec(g, S, c, v, t, []);

/**
 * The whole solve as a list of frames for the player:
 *   { k: 'rule', phase: 'opening'|'cascade', rule, cells: [[c, v]] }
 *   { k: 'stuck', step }
 *   { k: 'scan', t, tried, sample: [[c, v]], found }
 *   { k: 'width', t, cells: [[c, v]] }   with { width: true }: every cell technique t could
 *                                       settle at this stall, as the value it would get (W)
 *   { k: 'suppose', t, c, v }        then that trial's moves as { k: 'trial', … } / { k: 'inner', … }
 *   { k: 'break', rule, cells, detail, looked }
 *   { k: 'settle', step, t, c, v }
 *   { k: 'wave', step, t, pads, water, padWave, hard }
 *   { k: 'end' }
 */
export function record(level, { width = false } = {}) {
  const g = setup(level);
  const st = g.st;
  const frames = [];
  const push = (moves, phase) => { for (const m of moves) frames.push({ k: 'rule', phase, rule: m.rule, cells: m.cells }); };

  const open = [];
  if (!settleRec(g, st, Infinity, open)) throw new Error('broken at the start');
  push(open, 'opening');

  let step = 0;
  while (st.includes(UNKNOWN)) {
    step++;
    frames.push({ k: 'stuck', step });
    const S = st.slice();
    let hit = null;
    for (let t = 2; t <= 5 && !hit; t++) {
      let tried = 0;
      const sample = [];
      for (let c = 0; c < g.N && !hit; c++) {
        if (S[c] !== UNKNOWN) continue;
        for (const v of [PAD, WATER]) {
          tried++;
          if (sample.length < 400) sample.push([c, v]);
          if (quiet(g, S, c, v, t)) { hit = { t, c, bad: v, v: v === PAD ? WATER : PAD }; break; }
        }
      }
      frames.push({ k: 'scan', t, tried, sample, found: !!hit });
    }
    if (!hit) throw new Error('stalled past T5');
    if (width) {
      // trace.mjs options(): every open cell this technique could settle right now, either way
      const cells = [];
      for (let c = 0; c < g.N; c++) {
        if (S[c] !== UNKNOWN) continue;
        if (quiet(g, S, c, WATER, hit.t)) cells.push([c, PAD]);
        else if (quiet(g, S, c, PAD, hit.t)) cells.push([c, WATER]);
      }
      frames.push({ k: 'width', t: hit.t, cells });
    }
    frames.push({ k: 'suppose', t: hit.t, c: hit.c, v: hit.bad });
    const chain = [];
    if (!refutesRec(g, S, hit.c, hit.bad, hit.t, chain)) throw new Error('winning supposition did not break on replay');
    for (const m of chain) {
      if (m.inner) frames.push({ k: 'inner', c: m.c, bad: m.bad, v: m.v });
      else if (m.break) frames.push({ k: 'break', rule: m.break, cells: m.cells, detail: m.detail, looked: !!m.looked });
      else frames.push({ k: 'trial', rule: m.rule, cells: m.cells });
    }
    st[hit.c] = hit.v;
    frames.push({ k: 'settle', step, t: hit.t, c: hit.c, v: hit.v });
    const before = st.slice();
    const casc = [];
    if (!settleRec(g, st, Infinity, casc)) throw new Error('cascade broke');
    push(casc, 'cascade');
    let pads = hit.v === PAD && !g.locked[hit.c] ? 1 : 0, water = hit.v === WATER ? 1 : 0;
    for (let c = 0; c < g.N; c++) if (before[c] === UNKNOWN && !g.locked[c]) { if (st[c] === PAD) pads++; else if (st[c] === WATER) water++; }
    frames.push({ k: 'wave', step, t: hit.t, pads, water, padWave: pads > 0, hard: hit.t >= 3 && pads > 0 });
  }
  frames.push({ k: 'end' });

  // must agree with the real tracer, wave for wave (and stall width for stall width)
  const tr = trace(level, { withOptions: width });
  if (width) {
    const ws = frames.filter((f) => f.k === 'width');
    if (ws.length !== tr.waves.length || ws.some((f, i) => f.cells.length !== tr.waves[i].opts)) throw new Error('recorded widths disagree with trace.mjs');
  }
  const waves = frames.filter((f) => f.k === 'wave');
  if (!tr || tr.waves.length !== waves.length || tr.waves.some((w, i) => w.t !== waves[i].t || w.cell !== frames.filter((f) => f.k === 'settle')[i].c || w.pads !== waves[i].pads)) {
    throw new Error('recording disagrees with trace.mjs');
  }
  const route = new Set(level.solution.map(([r, c]) => r * level.n + c));
  for (let c = 0; c < g.N; c++) if ((st[c] === PAD) !== route.has(c)) throw new Error('did not land on the stored route');
  return { frames, summary: summarize(tr), opening: tr.opening };
}
