/* The tutorial — four short lessons, each one a picture, a go, and a mistake
 * made on purpose.
 *
 * The first version taught the rules by keeping the player away from them:
 * every wrong cell was dimmed, so nothing could go wrong and nobody ever SAW a
 * rule break. They met the first broken rule on Pond 1, as a refused tap and a
 * line of text. So now each rule is taught twice — once done right, once done
 * wrong — and the wrong one is the player's own tap: the hand points at the bad
 * tile, the player taps it, and the pond shows exactly what happens (the third
 * pad sinks, the two that don't touch snap apart, the square goes under, the
 * frog falls into the gap). Then the coach says the rule in one line and waits
 * for "Got it". Meowdoku's newer tutorial (tutorial_page.gd, the G2 variant)
 * does the same: a wrong cat plays its conflict instead of being refused.
 *
 * A lesson opens with a CARD: the rule as two little ponds, right (✓) and wrong
 * (✕), so the idea is a picture before it is a sentence.
 *
 * Step kinds (Tutorial.jsx plays them):
 *   card   the lesson's picture card. { lesson, title, line, good, bad } — good
 *          and bad are { pads, fx } pictures on the lesson's board.
 *   tap    lay a pad (or ✕, want.to = 'mark') on the one live tile.
 *          { say, act, want, praise, show } — show = effects to play once it
 *          lands (a hop's green link, the route's trail).
 *   oops   the mistake: the hand points at a tile that breaks a rule; the pad
 *          lands, the rule's picture plays, the pad sinks. { say, act, want,
 *          explain } — explain is the line that waits for "Got it".
 *   walk   Mosskip walks the pads it has. { say, button, explain | praise } —
 *          it falls into the first gap (explain waits for "Got it") or reaches
 *          the berry (praise, and on).
 *   free   the last pond, the player's own: nothing dimmed, mistakes show their
 *          picture and bounce, a pause brings the hand (guide.js). Ends when
 *          Mosskip can reach the berry.
 */

/* ---------------------------------------------------------- lesson 1: hops
 *   a a b
 *   a a b
 *   c c c
 */
const HOPS = {
  n: 3,
  regions: [
    [[0, 0], [0, 1], [1, 0], [1, 1]],
    [[0, 2], [1, 2]],
    [[2, 0], [2, 1], [2, 2]],
  ],
  anchors: [],
  start: null,
  goal: null,
};

/* --------------------------------------------------------- lesson 2: route
 * The route runs along the top and down the right side, one hop per patch:
 *   F a b b
 *   a a b c
 *   e e c c
 *   e d W d     F frog, W the berry; d is (3,1) (3,2) (3,3)
 */
const ROUTE = {
  n: 4,
  regions: [
    [[0, 0], [0, 1], [1, 0], [1, 1]],
    [[0, 2], [0, 3], [1, 2]],
    [[1, 3], [2, 3], [2, 2]],
    [[3, 1], [3, 2], [3, 3]],
    [[2, 0], [2, 1], [3, 0]],
  ],
  anchors: [[0, 0], [3, 2]],
  start: [0, 0],
  goal: [3, 2],
};
const ROUTE_WAY = [[0, 0], [0, 1], [0, 2], [0, 3], [1, 3], [2, 3], [3, 3], [3, 2]];

/* -------------------------------------------------------- lesson 3: square
 * The top hop is locked; the patch under it is a 2×2, so its tempting second
 * pad closes a square.
 */
const SQUARE = {
  n: 4,
  regions: [
    [[0, 0], [0, 1]],
    [[0, 2], [0, 3]],
    [[1, 0], [1, 1], [2, 0], [2, 1]],
    [[1, 2], [1, 3], [2, 2], [2, 3]],
    [[3, 0], [3, 1]],
    [[3, 2], [3, 3]],
  ],
  anchors: [[0, 0], [0, 1]],
  start: null,
  goal: null,
};

/* --------------------------------------------------------- the last pond
 * Exactly one route (tools/lib/route.mjs minimalRoutes), needs only Basics
 * (grade.mjs rank 1), and the route snakes — four hops, every one a full pair:
 *   c c a a
 *   c c a e      frog (3,3), flower (0,3)
 *   c d d e
 *   b b d e
 */
const FINALE = {
  n: 4,
  regions: [
    [[0, 2], [0, 3], [1, 2]],
    [[3, 0], [3, 1]],
    [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0]],
    [[2, 1], [2, 2], [3, 2]],
    [[1, 3], [2, 3], [3, 3]],
  ],
  anchors: [[3, 3], [0, 3]],
  start: [3, 3],
  goal: [0, 3],
  solution: [[3, 3], [2, 3], [2, 2], [2, 1], [1, 1], [0, 1], [0, 2], [0, 3]],
};

export const LESSON_COUNT = 4;

const TAP = 'Tap the glowing tile';

export const STEPS = [
  // ---- lesson 1: one hop per patch --------------------------------------
  {
    kind: 'card', board: HOPS, lesson: 1,
    title: 'One hop per patch',
    line: 'A **hop** is two lily pads side by side. Each coloured patch holds **one** hop.',
    good: {
      pads: [[0, 0], [0, 1]],
      fx: [{ kind: 'link', tone: 'good', cells: [[0, 0], [0, 1]] }],
    },
    bad: {
      pads: [[0, 0], [0, 1], [1, 0]],
      fx: [{ kind: 'patch', tone: 'bad', cells: HOPS.regions[0] }],
    },
  },
  {
    kind: 'tap', board: HOPS,
    say: 'Tap the water to lay a **lily pad**.',
    act: TAP,
    want: { r: 0, c: 0, to: 'pad' },
    praise: 'Splash! A pad!',
  },
  {
    kind: 'tap', board: HOPS,
    say: 'Now lay one **right beside it**.',
    act: TAP,
    want: { r: 0, c: 1, to: 'pad' },
    praise: 'Two touching pads make a **hop**!',
    show: [{ kind: 'link', tone: 'good', cells: [[0, 0], [0, 1]], text: 'A hop!' }],
  },
  {
    kind: 'oops', board: HOPS,
    say: 'This patch has its hop. What if you add a **third** pad?',
    act: 'Watch this little experiment',
    want: { r: 1, c: 0 },
    explain: '**Too many!** The third pad sinks. A patch holds **two pads at most**.',
  },
  {
    kind: 'tap', board: HOPS,
    say: 'A new patch. Lay a pad at this end.',
    act: TAP,
    want: { r: 2, c: 0, to: 'pad' },
  },
  {
    kind: 'oops', board: HOPS,
    say: 'Watch what happens at the **far end** of this patch.',
    act: 'Watch this little experiment',
    want: { r: 2, c: 2 },
    explain: '**That’s no hop!** Its two pads must **touch**, side by side.',
  },
  {
    kind: 'tap', board: HOPS,
    say: 'Put it **next to** the first pad instead.',
    act: TAP,
    want: { r: 2, c: 1, to: 'pad' },
    praise: 'That’s a hop!',
    show: [{ kind: 'link', tone: 'good', cells: [[2, 0], [2, 1]], text: 'A hop!' }],
  },
  {
    kind: 'tap', board: HOPS,
    say: 'The top patch is full, so this tile stays **water**. Mark it ✕.',
    act: '**Double-tap** the glowing tile',
    want: { r: 1, c: 0, to: 'mark' },
    praise: '✕ means “no pad here”. Handy for keeping track!',
  },

  // ---- lesson 2: one unbroken route --------------------------------------
  {
    kind: 'card', board: ROUTE, lesson: 2,
    title: 'Reach the berry',
    line: 'Lay **one unbroken route** of pads from Mosskip to the berry.',
    good: {
      pads: ROUTE_WAY,
      fx: [{ kind: 'trail', cells: ROUTE_WAY, done: true }],
    },
    bad: {
      pads: [[0, 1], [0, 2], [0, 3], [2, 3], [3, 3]],
      fx: [{ kind: 'trail', tone: 'good', cells: ROUTE_WAY.slice(0, 4) }, { kind: 'gap', cells: [[1, 3]] }],
    },
  },
  {
    kind: 'tap', board: ROUTE,
    say: 'Help Mosskip reach his **berry snack**. Start right beside Mosskip.',
    act: TAP,
    want: { r: 0, c: 1, to: 'pad' },
    praise: 'Mosskip’s first hop!',
    show: [{ kind: 'trail', tone: 'good', cells: ROUTE_WAY.slice(0, 2) }],
  },
  {
    kind: 'tap', board: ROUTE,
    say: 'On to the next patch. Keep the pads touching.',
    act: TAP,
    want: { r: 0, c: 2, to: 'pad' },
  },
  {
    kind: 'tap', board: ROUTE,
    say: 'Finish this patch’s hop.',
    act: TAP,
    want: { r: 0, c: 3, to: 'pad' },
    show: [{ kind: 'trail', tone: 'good', cells: ROUTE_WAY.slice(0, 4) }],
  },
  {
    kind: 'tap', board: ROUTE,
    say: 'Now lay a pad down here…',
    act: TAP,
    want: { r: 2, c: 3, to: 'pad' },
  },
  {
    kind: 'walk', board: ROUTE,
    say: 'Can Mosskip get across yet? Let’s see!',
    button: 'Hop, Mosskip!',
    gap: [1, 3],
    explain: '**Splash!** There’s a gap. The pads must join up into **one unbroken route**.',
  },
  {
    kind: 'tap', board: ROUTE,
    say: 'Fill the gap.',
    act: TAP,
    want: { r: 1, c: 3, to: 'pad' },
    praise: 'Joined up!',
    show: [{ kind: 'trail', tone: 'good', cells: ROUTE_WAY.slice(0, 6) }],
  },
  {
    kind: 'tap', board: ROUTE,
    say: 'One more pad and the berry is in reach.',
    act: TAP,
    want: { r: 3, c: 3, to: 'pad' },
  },
  {
    kind: 'walk', board: ROUTE,
    say: 'Now try again!',
    button: 'Hop, Mosskip!',
    praise: 'Across! **Reaching the berry wins the pond.**',
  },

  // ---- lesson 3: never a 2×2 ---------------------------------------------
  {
    kind: 'card', board: SQUARE, lesson: 3,
    title: 'Never a square',
    line: 'Four pads in a **2×2 square** sink. Keep your route **one pad wide**.',
    good: {
      pads: [[1, 0], [2, 0]],
      fx: [{ kind: 'trail', cells: [[0, 1], [0, 0], [1, 0], [2, 0]], done: true, frog: false }],
    },
    bad: {
      pads: [[1, 0], [1, 1]],
      fx: [{ kind: 'square', tone: 'bad', cells: [[0, 0], [0, 1], [1, 0], [1, 1]] }],
    },
  },
  {
    kind: 'tap', board: SQUARE,
    say: 'This hop is already in place. Lay a pad under it.',
    act: TAP,
    want: { r: 1, c: 0, to: 'pad' },
  },
  {
    kind: 'oops', board: SQUARE,
    say: 'Let’s see what happens with a pad **beside** it.',
    act: 'Watch this little experiment',
    want: { r: 1, c: 1 },
    explain: '**Sunk!** Four pads in a square go under. **Never make a 2×2.**',
  },
  {
    kind: 'tap', board: SQUARE,
    say: 'Go **down** instead. No square there.',
    act: TAP,
    want: { r: 2, c: 0, to: 'pad' },
    praise: 'It floats! One pad wide is safe.',
    show: [{ kind: 'link', tone: 'good', cells: [[1, 0], [2, 0]], text: 'Safe!' }],
  },

  // ---- lesson 4: your turn -----------------------------------------------
  {
    kind: 'card', board: FINALE, lesson: 4,
    title: 'Your turn!',
    line: 'Join Mosskip to the berry on your own. Pause, and I’ll help.',
  },
  {
    kind: 'free', board: FINALE,
    say: 'Reach the berry: **one hop per patch**, no gaps, no squares.',
    act: 'Tap to lay a pad · double-tap for ✕',
  },
];
