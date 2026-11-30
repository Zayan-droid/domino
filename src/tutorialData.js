/* The rule demos: the watch-a-hand-play loops behind the rule chips and the
 * "?" screen. The tutorial itself is tutorialLessons.js. */

/* ------------------------------------------------------------------ SLIDES
 * The watch-a-hand-play demos. These are no longer the first thing a player
 * sees — the tutorial (tutorialLessons.js) is — but they remain exactly right as a
 * REFERENCE: the rule popups behind the "?" on the play screen, where someone
 * who has forgotten a rule wants to be shown it rather than quizzed on it.
 *
 * A script is a list of moves the hand performs:
 *   { r, c }            point at the cell and tap: water -> pad, pad -> water
 *   { hold: ms }        pause so the viewer can read the board
 */
export const SLIDES = [
  {
    eyebrow: 'Rule 1 of 3',
    title: 'One hop per patch',
    lines: [
      'A **hop** is two lilypads that touch, side by side. Each coloured **reed patch** can hold one, never more.',
      'Watch: two touching pads are all a patch can take. A third makes it wobble and sink, so the hand takes it back.',
    ],
    board: {
      n: 3,
      regions: [
        [[0, 0], [0, 1], [1, 0], [1, 1]],
        [[0, 2], [1, 2]],
        [[2, 0], [2, 1], [2, 2]],
      ],
      anchors: [],
      start: null,
      goal: null,
    },
    script: [
      { hold: 500 },
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { hold: 1100 },
      { r: 1, c: 1 },
      { hold: 1300 },
      { r: 1, c: 1 },
      { hold: 1300 },
    ],
  },
  {
    eyebrow: 'Rule 2 of 3',
    title: 'Join them into one route',
    lines: [
      'Mosskip starts on one pad, the crystal ball waits on another. Every hop you place must link up into a **single unbroken route** between them.',
      'Watch the hand lay pads from Mosskip, patch by patch, until the whole path connects to the crystal ball. Patches the route doesn’t pass through can stay empty.',
    ],
    board: {
      n: 3,
      regions: [
        [[0, 0], [0, 1], [1, 0], [1, 1]],
        [[0, 2], [1, 2]],
        [[2, 0], [2, 1], [2, 2]],
      ],
      anchors: [[0, 0], [2, 1]],
      start: [0, 0],
      goal: [2, 1],
    },
    script: [
      { hold: 600 },
      { r: 0, c: 1 },
      { hold: 700 },
      { r: 0, c: 2 },
      { r: 1, c: 2 },
      { hold: 700 },
      { r: 2, c: 2 },
      { hold: 1600 },
    ],
  },
  {
    eyebrow: 'Rule 3 of 3',
    title: 'Never a 2×2 block',
    lines: [
      'Two hops can each be legal on their own and still be wrong together: **four pads in a square sink**.',
      'Watch a square form and drown, then the hand slides one hop down so the route stays a single pad wide.',
    ],
    board: {
      n: 4,
      regions: [
        [[0, 0], [0, 1]],
        [[0, 2], [0, 3]],
        [[1, 0], [1, 1], [2, 0], [2, 1]],
        [[1, 2], [1, 3], [2, 2], [2, 3]],
        [[3, 0], [3, 1]],
        [[3, 2], [3, 3]],
      ],
      anchors: [],
      start: null,
      goal: null,
    },
    script: [
      { hold: 500 },
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 1, c: 0 },
      { r: 1, c: 1 },
      { hold: 1500 },
      { r: 1, c: 0 },
      { r: 1, c: 1 },
      { r: 2, c: 0 },
      { r: 2, c: 1 },
      { hold: 1500 },
    ],
  },
];

export const SLIDE_COUNT = SLIDES.length;

/* The three rules, in the short form the play screen keeps on display. Written
 * here so the coach and the reminder strip can never drift apart. */
export const RULE_CHIPS = [
  { id: 'one', label: 'One hop a patch' },
  { id: 'route', label: 'One route' },
  { id: 'square', label: 'No 2×2' },
];
