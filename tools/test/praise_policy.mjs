// When the pond praises a move (src/praise.js), case by case.
//   node tools/test/praise_policy.mjs
// Each judge() case starts from a move that earns a plain "stall" praise,
// changes one thing, and checks the answer. Then the bookkeeping (onMove) and
// the clock are played through short scripted attempts. Exits 1 on any failure.

import {
  judge, onMove, praised, startPond, activeClock, stallMs, PACE_DEFAULT,
} from '../../src/praise.js';

const S = 1000;

// an 8×8 pond, a right pad on a clean board after a 20 s stall, nothing else going on
const base = () => ({
  right: true, clean: true, last: false, helped: false, busy: false,
  n: 8, sinceRightMs: 20 * S, thinkMs: 20 * S, rank: 1, retry: false,
  recovered: false, pace: 3 * S, count: 0, sincePraiseMs: Infinity, quietBefore: true,
});
const w = (patch) => ({ ...base(), ...patch });
const quick = { sinceRightMs: 2 * S, thinkMs: 2 * S };

const cases = [
  ['stall on 8×8', base(), 'stall'],
  ['stall that took a Try it', w({ rank: 4 }), 'eureka'],
  ['a short check is not a Try it', w({ rank: 3 }), 'stall'],
  // what a stall is
  ['14 s on 8×8 is not a stall', w({ sinceRightMs: 14 * S }), null],
  ['12 s on 7×7 is', w({ n: 7, sinceRightMs: 12 * S }), 'stall'],
  ['10 s on 6×6 is, for a 2 s player', w({ n: 6, pace: 2 * S, sinceRightMs: 10 * S }), 'stall'],
  ['…but not for a 3 s one (4 × pace)', w({ n: 6, sinceRightMs: 10 * S }), null],
  ['a slow player (6 s pace) needs 24 s', w({ pace: 6 * S }), null],
  ['…and gets it at 24 s', w({ pace: 6 * S, sinceRightMs: 24 * S }), 'stall'],
  // never
  ['a wrong pad', w({ right: false }), null],
  ['a wrong mark on the board', w({ clean: false }), null],
  ['the winning pad', w({ last: true }), null],
  ['the guide or Reveal a Hop helped', w({ helped: true }), null],
  ['a coach line is up', w({ busy: true }), null],
  ['5×5 (the coach has these)', w({ n: 5 }), null],
  // how many, how often
  ['third on 8×8', w({ count: 2, sincePraiseMs: 60 * S }), 'stall'],
  ['fourth on 8×8', w({ count: 3, sincePraiseMs: 60 * S }), null],
  ['third on 7×7', w({ n: 7, count: 2, sincePraiseMs: 60 * S }), null],
  ['30 s after the last on 8×8', w({ count: 1, sincePraiseMs: 30 * S }), null],
  ['41 s after the last on 8×8', w({ count: 1, sincePraiseMs: 41 * S }), 'stall'],
  ['31 s after the last on 7×7', w({ n: 7, count: 1, sincePraiseMs: 31 * S }), 'stall'],
  // a recovery
  ['wrong pads lifted, next pad right', w({ ...quick, recovered: true }), 'fix'],
  ['…after a stall too: the catch is the news', w({ recovered: true }), 'fix'],
  ['…unless it took a Try it', w({ recovered: true, rank: 4 }), 'eureka'],
  // a sharp read
  ['a Try it pad, thought about', w({ ...quick, rank: 4 }), 'read'],
  ['a Try it pad, tapped in a second', w({ ...quick, rank: 4, thinkMs: 1 * S }), null],
  ['a Try it pad tried before', w({ ...quick, rank: 4, retry: true }), null],
  ['a read is only ever the first', w({ ...quick, rank: 4, count: 1, sincePraiseMs: 60 * S }), null],
  ['no read after a pond with praise', w({ ...quick, rank: 4, quietBefore: false }), null],
  ['a quick Basics pad', w(quick), null],
];

let fail = 0;
const check = (name, got, want) => {
  const ok = got === want;
  if (!ok) fail += 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${got}${ok ? '' : ` (want ${want})`}`);
};
for (const [name, m, want] of cases) check(name, judge(m), want);

/* ------------------------------------------------------------- bookkeeping */
const lvl = (n) => ({ n });
const mv = (at, patch = {}) => ({ at, cell: 0, pad: true, lifted: false, onRoute: true, dirty: false, pace: 3 * S, ...patch });

{
  // the opening read is not a stall: the first right pad after 90 s of looking
  const p = startPond(lvl(8));
  const a = onMove(p, mv(90 * S));
  check('opening read: since last right', a.sinceRightMs, 0);
  check('opening read: no pace sample', a.paceSample, null);
  const b = onMove(p, mv(93 * S, { cell: 1 }));
  check('second right pad: pace sample', b.paceSample, 3 * S);
  check('second right pad: think', b.thinkMs, 3 * S);
}
{
  // ✕ marks and lifts between right pads stretch the stall
  const p = startPond(lvl(8));
  onMove(p, mv(1 * S));
  onMove(p, mv(9 * S, { pad: false, onRoute: false }));
  const c = onMove(p, mv(22 * S, { cell: 2 }));
  check('stall spans the ✕ in between', c.sinceRightMs, 21 * S);
  check('think is since the ✕', c.thinkMs, 13 * S);
  check('…and judges as a stall', judge({ ...c, rank: 1, last: false, busy: false }), 'stall');
}
{
  // a wrong pad that sat a stall long, lifted by the player: a recovery
  const p = startPond(lvl(8));
  onMove(p, mv(1 * S));
  onMove(p, mv(2 * S, { cell: 5, onRoute: false, dirty: true }));
  onMove(p, mv(20 * S, { cell: 5, pad: false, lifted: true, onRoute: false, dirty: false }));
  const d = onMove(p, mv(21 * S, { cell: 6 }));
  check('recovered after 18 s', d.recovered, true);
  check('lifted cell remembered as tried', p.tried.has(5), true);
  const e = onMove(p, mv(22 * S, { cell: 7 }));
  check('recovery is used once', e.recovered, false);
}
{
  // a slip taken straight back is not a recovery
  const p = startPond(lvl(8));
  onMove(p, mv(1 * S));
  onMove(p, mv(2 * S, { cell: 5, onRoute: false, dirty: true }));
  onMove(p, mv(3 * S, { cell: 5, pad: false, lifted: true, onRoute: false, dirty: false }));
  check('slip lifted in 1 s', onMove(p, mv(4 * S, { cell: 6 })).recovered, false);
}
{
  // help since the last right pad, and the count after a praise
  const p = startPond(lvl(8));
  onMove(p, mv(1 * S));
  p.helped = true;
  const f = onMove(p, mv(30 * S, { cell: 1 }));
  check('helped is reported', f.helped, true);
  check('…and cleared for the next', onMove(p, mv(31 * S, { cell: 2 })).helped, false);
  praised(p, 31 * S);
  const g = onMove(p, mv(50 * S, { cell: 3 }));
  check('count after a praise', g.count, 1);
  check('since the praise', g.sincePraiseMs, 19 * S);
}
{
  // quietBefore follows the attempt before
  const loud = startPond(lvl(8));
  praised(loud, 10 * S);
  check('after a pond with praise', startPond(lvl(8)).quietBefore, false);
  check('after a quiet one', startPond(lvl(8)).quietBefore, true);
}
check('stall for a new player on 9×9', stallMs(9, PACE_DEFAULT), 15 * S);

/* ------------------------------------------------------------------- clock */
{
  let t = 0;
  const clock = activeClock(() => t);
  t = 10 * S;
  clock.hold('play', true);
  t = 15 * S;
  clock.hold('away', true);
  t = 20 * S;
  clock.hold('play', false);   // still away: the clock stays stopped
  t = 25 * S;
  check('held under two reasons', clock.now(), 10 * S);
  clock.hold('away', false);
  t = 30 * S;
  check('runs again once both end', clock.now(), 15 * S);
}

console.log(fail ? `\n${fail} failed` : '\nall passed');
process.exit(fail ? 1 : 0);
