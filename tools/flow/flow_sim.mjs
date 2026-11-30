/* Domino Path — the FLOW CHECK: does the ladder ever hand a player a pond that is
   far easier than what they have just been solving?
   usage: node tools/flow/flow_sim.mjs [players=300] [ponds=600] [out.json]

   Zayan (2026-11-12): "a thick tight heavy detailed check … to ensure that the
   game does not fall off a lot and become abrupt, i.e. the level shown to the
   player is way too easy for him given the kind of levels he has been solving."

   It drives the real src/ladder.js the way the game does (Game.jsx: noteFail on
   running out of hearts, noteRevive, noteDirty for a hint / power-up / restart,
   noteWin with first = true on a first clear, the golden-fish offer after a win,
   the Daily), with simulated players over simulated DAYS — a fake clock, so the
   once-a-day easing fires once per session as it does for a real player.

   DIFFICULTY of a pond = pads left to find as the player meets it (locked pads
   and a pre-pad already subtracted). It is the one measure that tracked Zayan's
   recorded solve times; the solver's technique rank did not (memory: depth
   measurement). The player's LEVEL = the median difficulty of their last 10
   ladder ponds. A pond is
     an ABRUPT FALL   under FALL × level   (60 %)
     a DIP            under DIP × level    (75 %)
   and three dips in a row are an EASY STREAK.

   Every pond is logged with what shaped it, so a fall can be traced to its
   cause: the class the mix drew, the difficulty adjustment sitting below its
   ceiling, the easier first pond of the day, a pre-pad (and why), a 7×7 breather
   slot, a slot a boss used to hold, a special, the bank falling back to another
   class, or simply the easy end of the class's own bank.

   PLAYERS (assumptions, not measurements — the ladder rules are real):
     cap    the pads-to-find at which this player fails a pond about half the
            time; strong ~44, average ~32, weak ~22 (the population draws a cap
            for each player from a spread around those three)
     fails  an attempt is lost with  0.02 + 0.9·σ((difficulty − cap) / 4); a lost
            attempt is a noteFail (from pond 9, as the game), revived 40 % of the
            time; at most 3 lost attempts, then the pond is won
     dirty  a hint / power-up / restart with 0.08 + 0.6·σ((difficulty − cap + 6) / 4)
     days   4–20 ponds a session, one session a day; the Daily is played 60 % of
            days once it is open; a golden fish is taken 70 % of the time      */

import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';

const HERE = dirname(fileURLToPath(import.meta.url));
export const FALL = 0.6, DIP = 0.75, WINDOW = 10, FROM = 21;

const sigma = (x) => 1 / (1 + Math.exp(-x));
const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/* ------------------------------------------------------------------ worker */

async function runPlayers(jobs, ponds) {
  let seed = 1;
  Math.random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const rand = () => Math.random();
  const RealDate = Date;
  let day = 0;
  const BASE = RealDate.UTC(2026, 10, 12, 12);
  globalThis.Date = class extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(BASE + day * 86400000); }
    static now() { return BASE + day * 86400000; }
  };
  let store = {};
  globalThis.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  // FLOW_SRC = another copy of src/ (to measure a candidate fix without touching the game)
  const L_ = await import(pathToFileURL(resolve(process.env.FLOW_SRC ?? resolve(HERE, '../../src'), 'ladder.js')).href);

  const seen = (lv) => {
    const n = lv.n, key = ([r, c]) => r * n + c;
    const locked = new Set([...lv.anchors, ...(lv.lilies ?? []), lv.start, lv.goal].map(key));
    return lv.solution.length - locked.size;
  };
  // slot 4: an old entry is R4-H by its tier; a v4 one by its bank, 9_4 = R4-H and 8_4 = R4
  // (ladder.js CLASS_PICK), since v4 marks a tier H inside every class
  const classOf = (lv) => (lv.rank === 4 ? ((lv.v4 ? lv.n === 9 : lv.tier2 === 'H') ? 'R4H' : 'R4') : 'R' + lv.rank);

  const out = [];
  for (const job of jobs) {
    seed = job.seed; store = {}; day = 0;
    const rows = [], side = [];
    let left = 4 + Math.floor(rand() * 17), newDay = true;
    for (let L = 1; L <= ponds; L++) {
      if (left-- <= 0) { day++; left = 4 + Math.floor(rand() * 17); newDay = true; }
      // the Daily, once a day, before the session's first ladder pond
      if (newDay && L > 21 && rand() < 0.6) {
        const d = L_.dailyLevel(L - 1);
        if (d) side.push({ L, mode: 'daily', d: seen(d), n: d.n });
      }
      const lv = L_.levelAt(L);
      if (!lv) { rows.push({ L, none: true }); newDay = false; continue; }
      const st = JSON.parse(store['dominopath.ladder.v1']);
      const a = st.assigned[L] ?? {};
      const d = seen(lv);
      const easier = a.s ? Math.max(0, L_.maxStrategyAt(L) - a.s) : 0;
      rows.push({
        L, d, n: lv.n, kind: lv.kind, cls: classOf(lv), drawn: a.cls ?? null,
        pre: lv.prePadReason ?? null, preCells: lv.prePad ? lv.prePad.length : 0,
        dfe: !!(st.cur && st.cur.L === L && st.cur.dfe), easier, strategy: st.strategy,
        newDay,
      });
      newDay = false;

      const pFail = 0.02 + 0.9 * sigma((d - job.cap) / 4);
      const pDirty = 0.08 + 0.6 * sigma((d - job.cap + 6) / 4);
      let lost = 0;
      while (lost < 3 && rand() < pFail) {
        lost++;
        if (L >= 9) { L_.noteFail(L); if (rand() < 0.4) L_.noteRevive(L); }
      }
      if (rand() < pDirty) L_.noteDirty(L);
      rows[rows.length - 1].lost = lost;
      L_.noteWin(L, { first: true });
      if (L_.goldenFishDue()) {
        if (rand() < 0.7) {
          const f = L_.goldenFishLevel();
          if (f) side.push({ L, mode: 'fish', d: seen(f), n: f.n });
          L_.clearGoldenFish();
        } else L_.clearGoldenFish({ skipped: true });
      }
    }
    out.push({ ...job, rows, side });
  }
  return out;
}

if (!isMainThread) {
  parentPort.postMessage(await runPlayers(workerData.jobs, workerData.ponds));
}

/* -------------------------------------------------------------- analysis */

/** Every mechanism that made pond i easier than it would otherwise be. */
function causes(rows, i, level) {
  const r = rows[i], prev = rows[i - 1];
  const recent = rows.slice(Math.max(0, i - WINDOW), i);
  const out = [];
  if (r.kind === 'special') out.push('special pond');
  if (prev && (prev.kind === 'hard' || prev.kind === 'super')) out.push('right after a boss');
  if (r.pre) out.push(`pre-pad (${r.pre})`);
  if (r.dfe) out.push('first pond of the day');
  if (r.easier > 0) out.push(`difficulty adjustment ${r.easier} below ceiling`);
  if (r.drawn && r.drawn !== r.cls) out.push(`bank fell back ${r.drawn}→${r.cls}`);
  const bigN = median(recent.map((x) => x.n));
  if (r.n < bigN) out.push(`smaller board (${r.n}×${r.n} after ${bigN}×${bigN})`);
  if (r.L >= 30 && (r.L % 10 === 0 || r.L % 10 === 5) && r.kind !== 'hard' && r.kind !== 'super' && r.kind !== 'special') out.push('slot a boss used to hold');
  const order = ['R1', 'R2', 'R3', 'R4', 'R4H', 'R5'];
  const recentTop = median(recent.map((x) => order.indexOf(x.cls)));
  if (order.indexOf(r.cls) < recentTop && !r.dfe && !r.easier && !(r.drawn && r.drawn !== r.cls)) out.push('class drawn at random');
  if (!out.length) out.push('easy end of the same class');
  return out;
}

/** A cause without its numbers, so like causes count together. */
const label = (c) => c.replace(/ \(.*\)$/, '').replace(/\d+ below/, 'N below').replace(/R\w+→R\w+/, 'X→Y');

function analyse(players) {
  const stage = (L) => (L < 51 ? '21-50' : L < 101 ? '51-100' : L < 201 ? '101-200' : '201+');
  const stages = ['21-50', '51-100', '101-200', '201+'];
  const res = { bands: {}, causes: {}, combos: {}, worst: [], side: { daily: [], fish: [] }, gaps: 0 };
  for (const p of players) {
    const b = (res.bands[p.band] ||= { players: 0, ponds: {}, falls: {}, dips: {}, streaks: 0, levels: {} });
    b.players++;
    const rows = p.rows.filter((r) => !r.none);
    res.gaps += p.rows.length - rows.length;
    let dipRun = 0;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r.L < FROM || i < WINDOW) continue;
      const level = median(rows.slice(i - WINDOW, i).map((x) => x.d));
      const s = stage(r.L);
      b.ponds[s] = (b.ponds[s] ?? 0) + 1;
      (b.levels[s] ||= []).push(level);
      const ratio = r.d / level;
      if (ratio < DIP) { b.dips[s] = (b.dips[s] ?? 0) + 1; dipRun++; if (dipRun === 3) b.streaks++; } else dipRun = 0;
      if (ratio < FALL) {
        b.falls[s] = (b.falls[s] ?? 0) + 1;
        const c = causes(rows, i, level);
        const labels = [...new Set(c.map(label))];
        for (const x of labels) res.causes[x] = (res.causes[x] ?? 0) + 1;
        const key = labels.sort().join(' + ');
        res.combos[key] = (res.combos[key] ?? 0) + 1;
        res.worst.push({ band: p.band, cap: p.cap, L: r.L, d: r.d, level, ratio, cls: r.cls, n: r.n, kind: r.kind, causes: c,
          before: rows.slice(i - 5, i).map((x) => `${x.L}:${x.cls} ${x.n}×${x.n} ${x.d}`) });
      }
    }
    for (const s of p.side) {
      const i = rows.findIndex((r) => r.L >= s.L);
      if (i < WINDOW || s.L < FROM) continue;
      const level = median(rows.slice(i - WINDOW, i).map((x) => x.d));
      res.side[s.mode].push(s.d / level);
    }
  }
  res.worst.sort((a, b) => a.ratio - b.ratio);
  return { res, stages };
}

function report({ res, stages }) {
  const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(1)}%` : '-');
  console.log(`\nABRUPT FALLS (< ${FALL * 100}% of the player's level) and DIPS (< ${DIP * 100}%), per stage`);
  for (const [band, b] of Object.entries(res.bands)) {
    console.log(`  ${band.padEnd(8)} (${b.players} players)`);
    for (const s of stages) {
      const n = b.ponds[s] ?? 0;
      if (!n) continue;
      console.log(`    ${s.padEnd(8)} level ~${median(b.levels[s]).toFixed(0).padStart(2)} pads   falls ${pct(b.falls[s] ?? 0, n).padStart(6)}   dips ${pct(b.dips[s] ?? 0, n).padStart(6)}   (${n} ponds)`);
    }
    console.log(`    easy streaks (3 dips in a row): ${b.streaks}`);
  }
  const total = Object.values(res.causes).length ? res.worst.length : 0;
  console.log(`\nWHAT SHAPED THE ${total} FALLS (a fall can have several causes)`);
  for (const [c, n] of Object.entries(res.causes).sort((a, b) => b[1] - a[1])) console.log(`  ${pct(n, total).padStart(6)}  ${c}`);
  console.log('  the commonest combinations:');
  for (const [c, n] of Object.entries(res.combos).sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(`  ${pct(n, total).padStart(6)}  ${c}`);
  for (const mode of ['daily', 'fish']) {
    const r = res.side[mode];
    if (!r.length) continue;
    console.log(`\n${mode === 'daily' ? 'DAILY POND' : 'GOLDEN FISH'} vs the player's level: median ${(100 * median(r)).toFixed(0)}%, under ${FALL * 100}%: ${pct(r.filter((x) => x < FALL).length, r.length)} (${r.length} played)`);
  }
  console.log('\nTHE WORST 12');
  for (const w of res.worst.slice(0, 12)) {
    console.log(`  ${w.band} cap ${w.cap.toFixed(0)}  pond ${w.L} ${w.kind} ${w.cls} ${w.n}×${w.n}: ${w.d} pads vs level ${w.level} (${(100 * w.ratio).toFixed(0)}%) — ${w.causes.join(', ')}`);
    console.log(`      before: ${w.before.join(' | ')}`);
  }
  if (res.gaps) console.log(`\n!! ${res.gaps} ponds came back with NO BOARD`);
}

if (isMainThread && process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const PLAYERS = +(process.argv[2] ?? 300), PONDS = +(process.argv[3] ?? 600), OUT = process.argv[4];
  let s = 777;
  const r = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const centre = { strong: 44, average: 32, weak: 22 };
  const jobs = Array.from({ length: PLAYERS }, (_, i) => {
    const band = ['strong', 'average', 'weak'][i % 3];
    return { id: i, band, cap: centre[band] + (r() - 0.5) * 8, seed: 1000 + i * 7919 };
  });
  const W = Math.max(2, cpus().length - 2);
  const t0 = Date.now();
  const parts = Array.from({ length: W }, (_, w) => jobs.filter((_, i) => i % W === w));
  const players = (await Promise.all(parts.map((p) => new Promise((ok, bad) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { jobs: p, ponds: PONDS } });
    w.on('message', (m) => { ok(m); w.terminate(); });
    w.on('error', bad);
  })))).flat();
  console.log(`${players.length} players × ${PONDS} ponds in ${((Date.now() - t0) / 1000).toFixed(0)} s on ${W} workers`);
  const a = analyse(players);
  report(a);
  if (OUT) writeFileSync(OUT, JSON.stringify({ players, worst: a.res.worst.slice(0, 200) }));
}
