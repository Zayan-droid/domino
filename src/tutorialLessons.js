/* The tutorial (Zayan, 2026-11-28): four rules, each taught once, in under a
 * minute. A rule is a flash card first — the rule in one line and a tiny
 * board that plays it, done right — and then the smallest pond there is, a
 * 3×3, where it is shown broken, Meowdoku's way (tutorial_page.gd, G2): the
 * hand lays the pad that breaks it, it gets the red reaction and sinks, and the
 * game itself crosses out the tiles the rule rules out while the player
 * watches. Then the player finishes the pond. The player never breaks a rule
 * on purpose, and no rule is taught a second time.
 *
 *   1 a hop is two pads side by side   a pad at Mosskip's corner sinks
 *   2 one hop a patch                  a third pad sinks
 *   3 no 2×2 square                    a pad closing a square sinks
 *   4 one route                        a corner pad doesn't join; tiles no
 *                                      way can use are crossed
 *
 * Every pond has Mosskip at (1,0) and the crystal ball at (0,2), and the same
 * three patch colours (gold his, lilac the ball's, coral the third), so only
 * the patch shapes change from pond to pond; the card covers the change.
 *
 *   step kinds
 *     card   the rule's flash card; the pond under it is the lesson's own
 *     pad    lay the pad on `at` (it glows, the hand taps)
 *     show   the hand lays the rule-breaking pad on `at`; it sinks (`explain`)
 *     cross  the game crosses `cells` one by one (Meowdoku's _g2_auto_mark)
 *     free   the rest of the pond, alone; a pause brings the guide (guide.js)
 *
 *   why    the rule a show breaks: 'split' | 'count' | 'square', as engine.js
 *          placementBreaksRule says it, or 'corner': a legal pad that touches
 *          the route only at a corner. The game never refuses that one, so it
 *          does not sink; the hand takes it back
 *   say    the coach's line (the bubble); act the line under the board
 *   {r,c}  in a line: the colour of that tile's patch ("gold")
 *
 * Every pond is checked: each show breaks the rule it names and only that
 * rule, each crossed tile is one that rule (or, for the route, every way to
 * the crystal ball) rules out, and the route is the pond's only route from the
 * moment the player is let loose; all four are Basics only (grade.mjs rank 1).
 * Re-prove them if they change.
 */

const FROG = [1, 0];
const BALL = [0, 2];

/* Mosskip's patch gold, the crystal ball's lilac, the third coral (Anchor
   tints, palette.js; touching pairs clearly apart, tints.js). */
const COLOUR = { m: 5, b: 0, c: 1 };

function grid(map, extra = {}) {
  const rows = map.trim().split('/').map((l) => l.trim().split(/\s+/));
  const patches = new Map();
  rows.forEach((row, r) => row.forEach((ch, c) => {
    if (!patches.has(ch)) patches.set(ch, []);
    patches.get(ch).push([r, c]);
  }));
  return {
    n: rows.length,
    regions: [...patches.values()],
    tints: [...patches.keys()].map((ch) => COLOUR[ch]),
    anchors: [],
    start: null,
    goal: null,
    ...extra,
  };
}

/** A pond: Mosskip and the crystal ball on their tiles, one route. */
const pond = (map, route) => grid(map, { anchors: [FROG, BALL], start: FROG, goal: BALL, solution: route });

const link = (cells, text) => ({ kind: 'link', tone: 'good', cells, text });

/* ------------------------------------------------------------ the cards
   Each card's board plays a loop of frames: at `t` ms the board holds `pads`
   (and `marks`), with the RuleFx pictures `fx`. The loop restarts at `loop`. */

const CARDS = [
  {
    title: 'A hop is two pads side by side',
    line: 'Two pads that touch **side by side** make a **hop**.',
    board: grid('m m / m m'),
    loop: 5200,
    frames: [
      { t: 0 },
      { t: 600, pads: [[0, 0]] },
      { t: 1100, pads: [[0, 0], [0, 1]], fx: [link([[0, 0], [0, 1]], 'Hop')] },
      { t: 2700 },
      { t: 3000, pads: [[0, 0]] },
      { t: 3500, pads: [[0, 0], [1, 0]], fx: [link([[0, 0], [1, 0]], 'Hop')] },
    ],
  },
  {
    title: 'One hop a patch',
    line: 'Each colour patch holds **one hop**. Its other tiles get a **cross**.',
    board: grid('m m m / b b b / c c c'),
    loop: 6800,
    frames: (() => {
      const hops = [[[0, 0], [0, 1]], [[1, 1], [1, 2]], [[2, 0], [2, 1]]];
      const rest = [[0, 2], [1, 0], [2, 2]];
      const out = [{ t: 0 }];
      let pads = [], marks = [], fx = [];
      hops.forEach((hop, k) => {
        const t = 500 + k * 1500;
        out.push({ t, pads: pads = [...pads, hop[0]], marks, fx });
        fx = [...fx, link(hop)];
        out.push({ t: t + 400, pads: pads = [...pads, hop[1]], marks, fx });
        out.push({ t: t + 1000, pads, marks: marks = [...marks, rest[k]], fx });
      });
      return out;
    })(),
  },
  {
    title: 'No 2×2 square',
    line: 'Four pads may **never** make a **2×2 square**.',
    board: grid('m m / b b'),
    loop: 5000,
    frames: [
      { t: 0 },
      { t: 500, pads: [[0, 0]] },
      { t: 900, pads: [[0, 0], [0, 1]] },
      { t: 1400, pads: [[0, 0], [0, 1], [1, 0]] },
      {
        t: 2100,
        pads: [[0, 0], [0, 1], [1, 0]],
        marks: [[1, 1]],
        fx: [{ kind: 'square', cells: [[0, 0], [0, 1], [1, 0], [1, 1]] }],
      },
    ],
  },
  {
    title: 'One route',
    line: 'Pads join **side by side** from Mosskip to the **crystal ball**.',
    board: pond('m m b / m b b / m c c', null),
    loop: 5600,
    frames: (() => {
      const way = [[2, 0], [2, 1], [2, 2], [1, 2]];
      const out = [{ t: 0 }];
      way.forEach((_, k) => out.push({ t: 500 + k * 450, pads: way.slice(0, k + 1) }));
      out.push({
        t: 500 + way.length * 450,
        pads: way,
        fx: [{ kind: 'trail', done: true, cells: [FROG, ...way, BALL] }],
      });
      return out;
    })(),
  },
];

/* ------------------------------------------------------------ the ponds */

export const LESSONS = [
  {
    card: CARDS[0],
    /*  m m b    route: Mosskip (1,0) (2,0) (2,1) (2,2) (1,2) ball (0,2)
        M b b    the hand's pad: (0,1), at his corner, sinks (split)
        m c c    crossed: (0,1) and (1,1), at his corner and at the ball's */
    pond: pond('m m b / m b b / m c c', [[1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2]]),
    steps: [
      {
        kind: 'show', at: [0, 1], why: 'split',
        say: 'Watch: a pad at Mosskip’s **corner**.',
        act: 'Watch the hand.',
        explain: 'Corners don’t touch! A hop’s pads sit **side by side**, so it sinks.',
      },
      {
        kind: 'cross', cells: [[0, 1], [1, 1]],
        say: 'These only meet the pad in their patch at a **corner**, so they get a **cross**.',
      },
      {
        kind: 'pad', at: [2, 0],
        say: 'Your turn: lay a pad **side by side** with Mosskip.',
        act: '**Tap** the glowing tile to lay a pad.',
      },
      {
        kind: 'free',
        say: 'Now hop on to the **crystal ball**!',
        act: 'Tap a tile to lay a pad.',
      },
    ],
  },
  {
    card: CARDS[1],
    /*  b b b    route: Mosskip (1,0) (1,1) (0,1) ball (0,2)
        M m m    the hand's pad: (2,0), a third in his patch, sinks (count)
        m c c    crossed: (2,0) (1,2), the rest of his patch */
    pond: pond('b b b / m m m / m c c', [[1, 0], [1, 1], [0, 1], [0, 2]]),
    steps: [
      {
        kind: 'pad', at: [1, 1],
        say: 'Give Mosskip his **hop**.',
        act: '**Tap** the glowing tile.',
      },
      {
        kind: 'show', at: [2, 0], why: 'count',
        say: 'Watch: a **third** pad in the **{1,0}** patch.',
        act: 'Watch the hand.',
        explain: 'Too many! The **{1,0}** patch already has its hop, so it sinks.',
      },
      {
        kind: 'cross', cells: [[2, 0], [1, 2]],
        say: 'The **{1,0}** patch is full, so the rest of it gets a **cross**.',
      },
      {
        kind: 'free',
        say: 'Now hop on to the **crystal ball**!',
        act: 'Tap a tile to lay a pad.',
      },
    ],
  },
  {
    card: CARDS[2],
    /*  b b b    route: Mosskip (1,0) (2,0) (2,1) (2,2) (1,2) ball (0,2)
        M c b    the hand's pad: (1,1), closing a square round Mosskip, sinks
        m c c    crossed: (1,1) */
    pond: pond('b b b / m c b / m c c', [[1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2]]),
    steps: [
      {
        kind: 'pad', at: [2, 0],
        say: 'Give Mosskip his **hop**.',
        act: '**Tap** the glowing tile.',
      },
      {
        kind: 'pad', at: [2, 1],
        say: 'And the next pad, **side by side**.',
        act: '**Tap** the glowing tile.',
      },
      {
        kind: 'show', at: [1, 1], why: 'square',
        say: 'Watch: one more pad here makes a **square**.',
        act: 'Watch the hand.',
        explain: 'Four pads in a **2×2 square** sink! Mosskip’s pad counts too.',
      },
      {
        kind: 'cross', cells: [[1, 1]],
        say: 'A pad there makes a square, so it gets a **cross**.',
      },
      {
        kind: 'free',
        say: 'Now hop on to the **crystal ball**!',
        act: 'Tap a tile to lay a pad.',
      },
    ],
  },
  {
    card: CARDS[3],
    /*  m m b    route: Mosskip (1,0) (1,1) (1,2) ball (0,2)
        M m b    the hand's pad: (2,1), at his corner; it joins nothing and is
        c c b    taken back. crossed: (0,0) — a way through it would need a
                 third gold pad at (0,1), so no way to the ball can use it */
    pond: pond('m m b / m m b / c c b', [[1, 0], [1, 1], [1, 2], [0, 2]]),
    steps: [
      {
        kind: 'show', at: [2, 1], why: 'corner',
        say: 'Mosskip hops from pad to pad, **side by side**. Watch a pad at his **corner**.',
        act: 'Watch the hand.',
        explain: 'Corners don’t join! Mosskip can’t hop there.',
      },
      {
        kind: 'cross', cells: [[0, 0]],
        say: 'No way to the **crystal ball** can go through this tile, so it gets a **cross**.',
      },
      {
        kind: 'free',
        say: 'Now join Mosskip to the **crystal ball**!',
        act: 'Tap for a pad · double‑tap or drag for a cross ✕',
      },
    ],
  },
];

/** Every step in order, each knowing its lesson; each lesson opens on its card. */
export const STEPS = LESSONS.flatMap((l, lesson) => [
  { kind: 'card', lesson },
  ...l.steps.map((s) => ({ ...s, lesson })),
]);
