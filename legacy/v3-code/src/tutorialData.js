/* Tutorial content — a coached FIRST GAME, not a slideshow.
 *
 * The old version was three slides the player watched a hand play. It taught the
 * three rules and nothing else, and it left a hole big enough to lose a player
 * in: they reached Pond 1 having never touched the board. Now the first thing
 * they do is the thing the game is made of — one tap, one pad — and the ✕ (two
 * quick taps, or a drag across water) is taught once, as a note-taking tool.
 *
 * So the player plays this. Every step lights exactly the cells that are right
 * and dims the rest (see `live`), which means a wrong move is not possible and
 * nothing here ever has to be punished. Rules arrive as the CONSEQUENCE of a
 * move the player just made, one line at a time, instead of as a wall of prose
 * up front.
 *
 * A step is:
 *   say    — the coaching line above the board (short: one idea)
 *   act    — the instruction under the board (the gesture to perform)
 *   live   — the cells that are lit and tappable. `null` = the whole board.
 *   want   — { r, c, to } the move that advances the step. `to` is 'pad' or 'mark'.
 *   praise — what the coach says once the step lands (optional)
 *   free   — true for the closing step: nothing is dimmed and the step ends when
 *            the pond is SOLVED, so the last move of the tutorial is genuinely
 *            the player's own.
 */

/* ---------------------------------------------------------------- board one
 * Placing, and rule 1. No frog and no flower yet — one idea at a time.
 */
const BOARD_A = {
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

/* ---------------------------------------------------------------- board two
 * Rule 2. The frog sits on (0,0), the flower on (2,1); the player lays the
 * route between them and places the last pad unaided.
 */
const BOARD_B = {
  n: 3,
  regions: [
    [[0, 0], [0, 1], [1, 0], [1, 1]],
    [[0, 2], [1, 2]],
    [[2, 0], [2, 1], [2, 2]],
  ],
  anchors: [[0, 0], [2, 1]],
  start: [0, 0],
  goal: [2, 1],
};

/* -------------------------------------------------------------- board three
 * Rule 3. The top patch is already a hop; the patch below it is a 2×2 block, so
 * the tempting answer is the one that sinks. The player is walked to the safe
 * row instead — the square is explained, never suffered.
 */
const BOARD_C = {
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

export const STEPS = [
  // ---- board one: the gesture, then rule 1 ------------------------------
  {
    board: BOARD_A,
    say: 'Lilypads go down in **pairs**.',
    act: 'Tap this cell to drop a pad.',
    live: [[0, 0]],
    want: { r: 0, c: 0, to: 'pad' },
    praise: 'That’s a pad.',
  },
  {
    board: BOARD_A,
    say: 'Two pads side by side make a **hop**.',
    act: 'Tap again, right next to it.',
    live: [[0, 1]],
    want: { r: 0, c: 1, to: 'pad' },
    praise: 'Nice! A hop is the most a **reed patch** can hold.',
  },
  {
    board: BOARD_A,
    say: 'Two quick taps leave an **✕** — water you’ve ruled out.',
    act: 'Tap this cell **twice**, quickly.',
    live: [[1, 0]],
    want: { r: 1, c: 0, to: 'mark' },
    praise: 'Handy for keeping track. **Drag** across water to ✕ a whole stretch.',
  },

  // ---- board two: rule 2, the route -------------------------------------
  {
    board: BOARD_B,
    say: 'The frog wants to reach the **flower**.',
    act: 'Start the route — tap it.',
    live: [[0, 1]],
    want: { r: 0, c: 1, to: 'pad' },
    praise: 'The frog has somewhere to hop.',
  },
  {
    board: BOARD_B,
    say: 'Every hop has to link into **one unbroken route**.',
    act: 'Keep going — **tap**.',
    live: [[0, 2]],
    want: { r: 0, c: 2, to: 'pad' },
  },
  {
    board: BOARD_B,
    say: 'A patch can take a **second pad**, if it touches the first.',
    act: 'One more, below — **tap**.',
    live: [[1, 2]],
    want: { r: 1, c: 2, to: 'pad' },
    praise: 'Two patches down.',
  },
  {
    board: BOARD_B,
    say: 'One pad left. **Your turn** — join the frog to the flower.',
    act: 'Finish the route — **tap** the last pad in.',
    live: null,
    free: true,
    praise: 'The route connects!',
  },

  // ---- board three: rule 3, the square ----------------------------------
  {
    board: BOARD_C,
    say: 'Last rule. Four pads in a **square** sink.',
    act: 'The row below would make one — **tap** one row lower.',
    live: [[2, 0]],
    want: { r: 2, c: 0, to: 'pad' },
  },
  {
    board: BOARD_C,
    say: 'Keep the route **one pad wide** and it floats.',
    act: 'Complete the hop — **tap**.',
    live: [[2, 1]],
    want: { r: 2, c: 1, to: 'pad' },
    praise: 'Perfect — no square, no sinking.',
  },
];

export const STEP_COUNT = STEPS.length;

/* ------------------------------------------------------------------ SLIDES
 * The watch-a-hand-play demos. These are no longer the first thing a player
 * sees — the coached game above is — but they remain exactly right as a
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
      'A **hop** is two lilypads that touch, side by side. Each coloured **reed patch** can hold one — never more.',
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
      'The frog starts on one pad, the flower waits on another. Every hop you place must link up into a **single unbroken route** between them.',
      'Watch the hand lay pads from the frog, patch by patch, until the whole path connects to the flower. Patches the route doesn’t cross can stay empty.',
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
      'Watch a square form and drown — then the hand slides one hop down so the route stays a single pad wide.',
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
  { id: 'one', label: 'One hop per patch' },
  { id: 'route', label: 'One unbroken route' },
  { id: 'square', label: 'Never a 2×2' },
];
