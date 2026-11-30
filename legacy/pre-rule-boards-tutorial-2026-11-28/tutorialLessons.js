/* The tutorial, on Meowdoku's lines (tutorial_page.gd): ONE pond, solved from
 * the first pad to the crystal ball. Each rule arrives after a move and is used at
 * once to mark crosses, and the crosses leave one way on. Played, never watched:
 * no cards and no buttons.
 *
 * Two rules are also TRIED (Zayan, 2026-11-26: the hop rule rated 2/10 and the
 * 2×2 rule 1/10 when they were only said): the hand asks for the pad that
 * breaks the rule, the player taps it, it lands, the rule's picture plays and
 * it sinks. Then the rule is used.
 *
 *   step kinds
 *     pad   lay the pad on `at`
 *     try   tap `at` for the rule-breaking pad; it sinks (`explain` is said)
 *     mark  mark every tile in `cells` ✕ (a double tap, a drag or a long press;
 *           a single tap there breaks a rule, so it plays the mistake)
 *     free  the rest of the route, alone; a pause brings the guide (guide.js)
 *
 *   hand   'tap' | 'double' | 'swipe' (across `cells`, in order) | null
 *   dim    true: only the lit tiles stay bright and only they take a tap
 *          (Meowdoku's mask); false: the lit tile glows, other taps are ignored
 *   show   RuleFx pictures for the reason, drawn while the step waits
 *   say    the coach's line (the bubble); act the gesture line under the board
 *   {r,c}  in a line: the colour of that tile's patch ("gold"), from the tints
 *          the board is drawn with, so the words always match the pond
 */

/* -------------------------------------------------------------- the pond
 * Exactly one route (tools/lib/route.mjs), Basics only (grade.mjs rank 1, nine
 * steps), six pads to find. Every patch the route crosses takes a full hop.
 *
 *   a a a d       F Mosskip (1,0), B the crystal ball (2,2)
 *   F c c d       route: F (1,1) (0,1) (0,2) (0,3) (1,3) (2,3) B
 *   c c B b
 *   b b b b
 *
 * The script, and the tile each step settles:
 *   1 pad (1,1)            Mosskip's hop
 *   2 try (1,2)            a third pad in his patch sinks
 *   3 ✕ (1,2) (2,1) (2,0)  his patch is full
 *   4 pad (0,1)            every way to the crystal ball crosses it
 *   5 try (0,0)            a pad there closes a 2×2 and sinks
 *   6 ✕ (0,0)
 *   7 pad (0,2)            the only way on
 *   8 free (0,3) (1,3) (2,3)
 */
const C_PATCH = [[1, 0], [1, 1], [1, 2], [2, 0], [2, 1]];

export const POND = {
  n: 4,
  regions: [
    [[0, 0], [0, 1], [0, 2]],
    [[0, 3], [1, 3]],
    C_PATCH,
    [[2, 2], [2, 3], [3, 0], [3, 1], [3, 2], [3, 3]],
  ],
  anchors: [[1, 0], [2, 2]],
  start: [1, 0],
  goal: [2, 2],
  solution: [[1, 0], [1, 1], [0, 1], [0, 2], [0, 3], [1, 3], [2, 3], [2, 2]],
};

const HOP = { kind: 'link', tone: 'good', cells: [[1, 0], [1, 1]] };
const FULL = [{ kind: 'patch', tone: 'good', cells: C_PATCH }, HOP];

export const STEPS = [
  {
    kind: 'pad', at: [1, 1], hand: 'tap', dim: true,
    say: 'Help Mosskip reach the **crystal ball**!',
    act: '**Tap** the glowing tile to lay a lily pad.',
  },
  {
    kind: 'try', at: [1, 2], hand: 'tap', dim: true,
    show: [{ kind: 'patch', tone: 'good', cells: C_PATCH }, { ...HOP, text: 'One hop' }],
    say: 'Mosskip’s pad and yours, side by side: that’s a **hop**. A colour patch holds **one hop**.',
    act: 'What if the **{1,0}** patch gets a third pad? **Tap** to try.',
    explain: 'Too many! The **{1,0}** patch already has its hop.',
  },
  {
    kind: 'mark', cells: [[1, 2]], hand: 'double', dim: true, show: FULL,
    say: 'The **{1,0}** patch is full, so its other tiles get a **cross**.',
    act: '**Double‑tap** to put a cross ✕ on it: no pad here.',
  },
  {
    kind: 'mark', cells: [[2, 1], [2, 0]], hand: 'swipe', dim: true, show: FULL,
    say: 'The **{1,0}** patch is full, so its other tiles get a **cross**.',
    act: '**Drag** across these two to cross them both ✕.',
  },
  {
    kind: 'pad', at: [0, 1], hand: 'tap', dim: true,
    say: 'Mosskip’s way on is **up**: every way to the crystal ball goes through this tile.',
    act: '**Tap** it to lay a pad.',
  },
  {
    kind: 'try', at: [0, 0], hand: 'tap', dim: true,
    say: 'Now watch out for **squares**.',
    act: 'What if a pad goes in this corner? **Tap** to try.',
    explain: 'Four pads in a **2×2 square** sink! Mosskip’s pad counts too.',
  },
  {
    kind: 'mark', cells: [[0, 0]], hand: 'double', dim: true,
    say: 'Never make a **2×2 square** of pads. That corner gets a **cross**.',
    act: '**Double‑tap** to put a cross ✕ on it.',
  },
  {
    kind: 'pad', at: [0, 2], hand: null, dim: true,
    say: 'Only **one way** on now. Can you find it?',
    act: null,
  },
  {
    kind: 'free',
    say: 'Now find the **rest of the way**!',
    act: 'Tap for a pad · double‑tap or drag for a cross ✕',
  },
];
