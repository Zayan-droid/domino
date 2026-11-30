/* Domino Path — the rules, drawn on the pond.
   -----------------------------------------------------------------------------
   A rule a beginner has only READ is a rule they will break and not recognise.
   So every rule here has a picture, drawn over the board where it happens:

     link     a hop: a soft green rounded frame round its two pads
     patch    a patch traced round its real outline — one smooth loop, green
              (fed) or red (broken)
     split    two pads in one patch that don't touch: each ringed in red, a
              crack between them, and a ✕ badge on the crack
     square   a 2×2 of pads traced in red, with a ✕ badge in the middle
     gap      the tile a route is missing: a see-through lily where the pad
              should be, ripples, and a "?" badge
     trail    the frog's route so far: an arc of dots over every hop, like a
              game's jump preview — white while it grows, gold at the flower
     splash   rings and droplets where a pad goes under

   plus a CALLOUT, the one-line label that says what the picture means.

   The look follows the art, not a diagram: every mark is one soft, matte
   stroke with rounded corners and a soft shadow beneath it, and the badges are
   little clay balls lit from above — no glow, no double outlines, no sparkle. All sizes are fractions of one cell, so a picture
   reads the same on a 3×3 lesson board, a 9×9 pond and a card thumbnail.

   Shared by the tutorial (Tutorial.jsx), which draws the reason for each step
   and plays a rule's picture when the player breaks it, and by the play
   screen, which plays the same picture when a tap is refused on the guided
   ponds. The tiles themselves shake, sink
   or glow through Board's `cellClass` (see cellFx below). */

import { useId } from 'react';
import { Frog, Lilypad, castArt } from './art.jsx';
import { getSkin } from './meta.js';
import { key, regionMap, FILL } from './engine.js';


/* ----------------------------------------------------------- the geometry
   Everything is worked in CELL units (a cell is 1×1, the board n×n) and scaled
   to the SVG's 0–100 box at the end. */

/** The outline of a set of cells as closed loops of corner points, clockwise. */
function loops(cells) {
  const has = new Set(cells.map(([r, c]) => key(r, c)));
  const out = new Map();
  const add = (x1, y1, x2, y2) => {
    const k = `${x1},${y1}`;
    if (!out.has(k)) out.set(k, []);
    out.get(k).push([x2, y2]);
  };
  for (const [r, c] of cells) {
    if (!has.has(key(r - 1, c))) add(c, r, c + 1, r);
    if (!has.has(key(r, c + 1))) add(c + 1, r, c + 1, r + 1);
    if (!has.has(key(r + 1, c))) add(c + 1, r + 1, c, r + 1);
    if (!has.has(key(r, c - 1))) add(c, r + 1, c, r);
  }
  const res = [];
  for (;;) {
    const start = [...out.keys()].find((k) => out.get(k).length);
    if (!start) break;
    const [sx, sy] = start.split(',').map(Number);
    const pts = [[sx, sy]];
    let x = sx, y = sy, dir = null;
    for (let guard = 0; guard < 4000; guard++) {
      const list = out.get(`${x},${y}`);
      if (!list || !list.length) break;
      // where two corners touch, turn right, so each loop stays a simple shape
      let idx = 0;
      if (list.length > 1 && dir) {
        const right = [-dir[1], dir[0]];
        const j = list.findIndex(([nx, ny]) => nx - x === right[0] && ny - y === right[1]);
        if (j >= 0) idx = j;
      }
      const [nx, ny] = list.splice(idx, 1)[0];
      dir = [nx - x, ny - y];
      x = nx; y = ny;
      if (x === sx && y === sy) break;
      pts.push([x, y]);
    }
    res.push(straighten(pts, true));
  }
  return res;
}

/** Drop the points that sit in the middle of a straight run. */
function straighten(pts, closed) {
  const out = [];
  const m = pts.length;
  for (let i = 0; i < m; i++) {
    if (!closed && (i === 0 || i === m - 1)) { out.push(pts[i]); continue; }
    const a = pts[(i - 1 + m) % m], b = pts[i], c = pts[(i + 1) % m];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cross) > 1e-9) out.push(b);
  }
  return out;
}

/** Pull a clockwise right-angled loop in by d on every side. */
function inset(pts, d) {
  const m = pts.length;
  return pts.map((p, i) => {
    const a = pts[(i - 1 + m) % m], b = pts[(i + 1) % m];
    const e1 = norm([p[0] - a[0], p[1] - a[1]]), e2 = norm([b[0] - p[0], b[1] - p[1]]);
    // inward is to the right of travel (y runs down the board)
    return [p[0] + d * (-e1[1] - e2[1]), p[1] + d * (e1[0] + e2[0])];
  });
}
function norm([x, y]) {
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
}

/** SVG path data through `pts`, every corner rounded to `rad` (cell units). */
function rounded(pts, rad, closed, u) {
  const m = pts.length;
  const S = (p) => `${(p[0] * u).toFixed(2)} ${(p[1] * u).toFixed(2)}`;
  if (m < 2) return '';
  let d = '';
  const corner = (i) => {
    const p = pts[i], a = pts[(i - 1 + m) % m], b = pts[(i + 1) % m];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const r = Math.min(rad, la / 2, lb / 2);
    const pa = [p[0] + ((a[0] - p[0]) / la) * r, p[1] + ((a[1] - p[1]) / la) * r];
    const pb = [p[0] + ((b[0] - p[0]) / lb) * r, p[1] + ((b[1] - p[1]) / lb) * r];
    return [pa, p, pb];
  };
  if (closed) {
    const [a0, p0, b0] = corner(0);
    d += `M${S(b0)}`;
    for (let i = 1; i <= m; i++) {
      const [a, p, b] = corner(i % m);
      d += `L${S(a)}Q${S(p)} ${S(b)}`;
    }
    void a0; void p0;
    return `${d}Z`;
  }
  d += `M${S(pts[0])}`;
  for (let i = 1; i < m - 1; i++) {
    const [a, p, b] = corner(i);
    d += `L${S(a)}Q${S(p)} ${S(b)}`;
  }
  return `${d}L${S(pts[m - 1])}`;
}

const centreU = ([r, c]) => [c + 0.5, r + 0.5];
const pct = (n, v) => (v / n) * 100;
const centre = (n, [r, c]) => [pct(n, c + 0.5), pct(n, r + 0.5)];

function bbox(n, cells) {
  const rs = cells.map(([r]) => r), cs = cells.map(([, c]) => c);
  return {
    top: pct(n, Math.min(...rs)), bottom: pct(n, Math.max(...rs) + 1),
    left: pct(n, Math.min(...cs)), right: pct(n, Math.max(...cs) + 1),
  };
}

/* ------------------------------------------------------------- the shapes
   `u` is one cell in SVG units; every width is a fraction of it, with a floor
   so a 9×9 pond's lines don't go hairline.

   Lit like a film set, not an arcade: each mark is ONE solid, matte stroke with
   soft top-to-bottom shading, sitting on the pond with a soft shadow under it.
   No glow, no second highlight line, no sparkles — the pads and the frog are
   painted objects, and the marks next to them have to look like objects too. */
const W = (u, f, min = 0.6) => Math.max(min, u * f);

/** A soft solid band along `d`, casting a shadow on the pond. */
function Band({ d, u, tone, ids, width = 0.08 }) {
  const w = W(u, width, 0.9);
  return (
    <g className={`rband rband--${tone}`}>
      <path d={d} className="rband__shadow" strokeWidth={w * 1.1} filter={`url(#${ids.shadow})`} />
      <path d={d} className="rband__body" strokeWidth={w} stroke={`url(#${ids[tone] ?? ids.bad})`} />
    </g>
  );
}

function Shape({ fx, n, ids }) {
  const { kind, cells = [], tone = 'bad' } = fx;
  const u = 100 / n;

  if (kind === 'patch' || kind === 'square') {
    const red = kind === 'square' || tone === 'bad';
    const d = loops(cells).map((lp) => rounded(inset(lp, 0.07), 0.3, true, u)).join('');
    return <Band d={d} u={u} tone={red ? 'bad' : 'good'} ids={ids} />;
  }

  if (kind === 'link') {
    const d = loops(cells).map((lp) => rounded(inset(lp, 0.08), 0.42, true, u)).join('');
    return <Band d={d} u={u} tone="good" ids={ids} width={0.075} />;
  }

  if (kind === 'split') {
    const [a, b] = cells;
    const ring = (cell) => rounded(inset(loops([cell])[0], 0.08), 0.4, true, u);
    // the crack: from the edge of one pad to the edge of the other, zig-zagging
    const [ax, ay] = centreU(a), [bx, by] = centreU(b);
    const dir = norm([bx - ax, by - ay]), side = [-dir[1], dir[0]];
    const p0 = [ax + dir[0] * 0.42, ay + dir[1] * 0.42], p1 = [bx - dir[0] * 0.42, by - dir[1] * 0.42];
    const jag = [0, 0.07, -0.05, 0.09, -0.08, 0.04, -0.09, 0.06, -0.04, 0];
    const steps = jag.length - 1;
    const pts = jag.map((off, k) => {
      const t = k / steps;
      return [p0[0] + (p1[0] - p0[0]) * t + side[0] * off, p0[1] + (p1[1] - p0[1]) * t + side[1] * off];
    });
    const crack = `M${pts.map(([x, y]) => `${(x * u).toFixed(2)} ${(y * u).toFixed(2)}`).join('L')}`;
    return (
      <g>
        <Band d={ring(a) + ring(b)} u={u} tone="bad" ids={ids} width={0.07} />
        <path d={crack} className="rcrack__shadow" strokeWidth={W(u, 0.06, 0.7)} filter={`url(#${ids.shadow})`} />
        <path d={crack} className="rcrack" strokeWidth={W(u, 0.055, 0.6)} />
      </g>
    );
  }

  if (kind === 'trail') {
    if (cells.length < 2) return null;
    /* The frog's hops, not a line through its face: one short arc of dots
       over each gap between two pads, the way a game previews a jump. Each
       arc starts and ends near the tile edges, so the frog and the pads stay
       clear, and bows "up" the screen (sideways for a hop straight up or
       down) so it reads as a leap. */
    const C = cells.map(centreU);
    const dots = [];
    for (let i = 0; i + 1 < C.length; i++) {
      const A = C[i], B = C[i + 1];
      const dir = norm([B[0] - A[0], B[1] - A[1]]);
      let side = [-dir[1], dir[0]];
      if (side[1] > 0 || (side[1] === 0 && side[0] > 0)) side = [-side[0], -side[1]];
      // the first hop takes off past the edge of the frog's face
      const from = i === 0 && fx.frog !== false ? 0.42 : 0.22;
      const S = [A[0] + dir[0] * from, A[1] + dir[1] * from];
      const E = [B[0] - dir[0] * 0.22, B[1] - dir[1] * 0.22];
      const Q = [(S[0] + E[0]) / 2 + side[0] * 0.62, (S[1] + E[1]) / 2 + side[1] * 0.62];
      // walk the curve finely, then drop the dots at even distances along it,
      // so they don't bunch at the top of the arc where the curve slows
      const at = (t) => {
        const q = 1 - t;
        return [q * q * S[0] + 2 * q * t * Q[0] + t * t * E[0], q * q * S[1] + 2 * q * t * Q[1] + t * t * E[1]];
      };
      const fine = Array.from({ length: 41 }, (_, j) => at(j / 40));
      const run = [0];
      for (let j = 1; j < fine.length; j++) run.push(run[j - 1] + Math.hypot(fine[j][0] - fine[j - 1][0], fine[j][1] - fine[j - 1][1]));
      const per = 7;
      for (let k = 0, j = 0; k < per; k++) {
        const want = (run[run.length - 1] * k) / (per - 1);
        while (j < run.length - 1 && run[j + 1] < want) j++;
        const [x, y] = fine[j];
        // a hop is highest, and its dots biggest, in the middle
        const lift = 1 - Math.abs(k / (per - 1) - 0.5) * 0.9;
        dots.push({ x: x * u, y: y * u, r: W(u, 0.058 * lift, 0.5) });
      }
    }
    const fill = `url(#${fx.done ? ids.dotDone : ids.dot})`;
    const cycle = Math.max(1600, dots.length * 70 + 900);
    return (
      <g className={`rhops${fx.done ? ' rhops--done' : ''}`}>
        <g filter={`url(#${ids.shadow})`} className="rhops__shadow">
          {dots.map((d, i) => <circle key={i} cx={d.x} cy={d.y + d.r * 0.35} r={d.r} />)}
        </g>
        {dots.map((d, i) => (
          <circle
            key={i}
            className="rhops__dot"
            cx={d.x}
            cy={d.y}
            r={d.r}
            fill={fill}
            style={{ '--i': i, '--cycle': `${cycle}ms` }}
          />
        ))}
      </g>
    );
  }
  return null;
}

/** The shared shading and the one soft shadow, for one board's marks. */
function Defs({ ids }) {
  return (
    <defs>
      <linearGradient id={ids.good} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#7fcf5a" />
        <stop offset="1" stopColor="#3c9a3a" />
      </linearGradient>
      <linearGradient id={ids.bad} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ef6b55" />
        <stop offset="1" stopColor="#c8392e" />
      </linearGradient>
      {/* the hop dots: little balls lit from the top left — white while the
          route is still being built, gold once it reaches the flower; both
          read on a green pad and a pale tile alike */}
      <radialGradient id={ids.dot} cx="0.35" cy="0.3" r="0.8">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset="0.6" stopColor="#f7f3ec" />
        <stop offset="1" stopColor="#d9d0c2" />
      </radialGradient>
      <radialGradient id={ids.dotDone} cx="0.35" cy="0.3" r="0.8">
        <stop offset="0" stopColor="#fff1b8" />
        <stop offset="0.55" stopColor="#ffcb45" />
        <stop offset="1" stopColor="#e39b1c" />
      </radialGradient>
      {/* board space for the blur: a mark with no height has no box to blur in */}
      <filter id={ids.shadow} filterUnits="userSpaceOnUse" x="-10" y="-10" width="120" height="120">
        <feOffset dy="0.9" />
        <feGaussianBlur stdDeviation="0.7" />
      </filter>
    </defs>
  );
}

/* --------------------------------------------------------- the HTML parts
   Badges, the missing pad and the splash are HTML laid over the board: crisp
   text and gradients, and the same raised-button look as the game's own. */

export const GLYPH = {
  bad: <path d="M7 7L17 17M17 7L7 17" />,
  good: <path d="M6 12.5L10.5 17L18 8" />,
  ask: <path d="M9 9.2a3 3 0 1 1 4.2 2.8c-.8.4-1.2 1-1.2 1.8v.6M12 17.6v.2" />,
};

/** A raised round badge (✕, ✓ or ?), sized as a fraction of a cell. */
export function Badge({ tone = 'bad', glyph, at, n, size = 0.5, style }) {
  const [x, y] = at;
  return (
    <span
      className={`rbadge rbadge--${tone}`}
      style={{ left: `${x}%`, top: `${y}%`, width: `${(100 / n) * size}%`, ...style }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24">{GLYPH[glyph ?? tone] ?? GLYPH.bad}</svg>
    </span>
  );
}

/** The see-through lily where a route is missing a pad. */
function Missing({ cell, n }) {
  const [x, y] = centre(n, cell);
  return (
    <span className="rmissing" style={{ left: `${x}%`, top: `${y}%`, width: `${100 / n}%` }} aria-hidden="true">
      <i className="rmissing__ripple" />
      <i className="rmissing__ripple rmissing__ripple--2" />
      <Lilypad className="rmissing__pad" />
    </span>
  );
}

/** A splash where a pad goes under: two rings and a spray of droplets. */
function Splash({ cell, n }) {
  const [x, y] = centre(n, cell);
  return (
    <span className="rsplash" style={{ left: `${x}%`, top: `${y}%`, width: `${100 / n}%` }} aria-hidden="true">
      <i className="rsplash__ring" />
      <i className="rsplash__ring rsplash__ring--2" />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((d) => <b key={d} style={{ '--d': d }} />)}
    </span>
  );
}

/** The label that says what the picture means. */
function Callout({ fx, n }) {
  const cells = fx.cells?.length ? fx.cells : [[0, 0]];
  const b = bbox(n, cells);
  // centred on the pond (a label is wider than the tiles it names), below the
  // shape when it sits high on the board, above it otherwise
  // (a shape that reaches the bottom row puts it above, so it never hangs off
  // the pond: on a 3×3 a shape can fill most of the board)
  const below = b.top < 34 && b.bottom <= 85;
  const style = below
    ? { top: `calc(${b.bottom}% + 10px)` }
    : { bottom: `calc(${100 - b.top}% + 10px)` };
  const tone = fx.tone === 'good' ? 'good' : 'bad';
  return (
    <div className={`rcallout rcallout--${tone}${below ? ' rcallout--below' : ' rcallout--above'}`} style={style} role="status">
      <span className="rcallout__icon" aria-hidden="true"><svg viewBox="0 0 24 24">{GLYPH[tone]}</svg></span>
      <span className="rcallout__text">{fx.text}</span>
    </div>
  );
}

/** The badge(s) a shape carries, in board percent. `badge: false` drops them
    (the tutorial's square, whose middle is Mosskip's face). */
function badgesOf(fx, n) {
  const { kind, cells = [] } = fx;
  if (fx.badge === false) return [];
  if (kind === 'split' && cells.length === 2) {
    const [a, b] = cells.map((x) => centre(n, x));
    return [{ tone: 'bad', at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], size: 0.46 }];
  }
  if (kind === 'square') {
    const bb = bbox(n, cells);
    return [{ tone: 'bad', at: [(bb.left + bb.right) / 2, (bb.top + bb.bottom) / 2], size: 0.62 }];
  }
  if (kind === 'gap') {
    const [x, y] = centre(n, cells[0]);
    const u = 100 / n;
    return [{ tone: 'bad', glyph: 'ask', at: [x + u * 0.3, y - u * 0.3], size: 0.38 }];
  }
  return [];
}

/**
 * Mosskip's eight painted poses share a clock with the tile travel and arc.
 * All frames stay mounted and decoded, so swapping poses needs no image I/O.
 */
export function Walker({ walker, n, species }) {
  if (!walker) return null;
  const id = species || getSkin();
  const hopFrames = Array.from({ length: 8 }, (_, i) => castArt(id, `hop-${i}`));
  const [r, c] = walker.at;
  const [fromR, fromC] = walker.from ?? walker.at;
  return (
    <div
      className={`rwalker rwalker--${walker.state}`}
      // one cell big and moved in whole cells (a translate's % is of the
      // element itself), so each hop slides on the compositor, not by layout
      style={{ width: `${100 / n}%`, transform: `translate(${c * 100}%, ${r * 100}%)`, '--hop-x': `${(fromC - c) * 100}%`, '--hop-y': `${(fromR - r) * 100}%`, '--hop-duration': `${walker.duration ?? 480}ms` }}
      aria-hidden="true"
    >
      <div className="rwalker__travel" key={walker.step}>
        <span className="rwalker__shadow" />
        <div className="rwalker__hop">
          {walker.state === 'win'
            ? <Frog species={id} className="rwalker__frog" mood="cheer" />
            : <span className="rwalker__poses">
              {hopFrames.map((src, i) => <img key={src} className={`rwalker__pose rwalker__pose--${i}`} src={src} alt="" draggable="false" />)}
            </span>}
        </div>
      </div>
      {walker.state === 'fall' && <span className="rwalker__splash"><Splash cell={[0, 0]} n={1} /></span>}
    </div>
  );
}

/**
 * Everything above, for one board. `fx` is a list of effects; each may carry a
 * `text` (its callout) and a `splash` cell. Rendered inside Board's overlay so
 * percentages are percentages of the grid.
 */
export default function RuleFx({ fx = [], n }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  if (!fx.length) return null;
  const ids = { good: `rg${uid}`, bad: `rb${uid}`, dot: `rd${uid}`, dotDone: `re${uid}`, shadow: `rs${uid}` };
  return (
    <>
      <svg className="rfxlayer" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <Defs ids={ids} />
        {fx.map((f, i) => <Shape key={`${f.nonce ?? 0}-${i}`} fx={f} n={n} ids={ids} />)}
      </svg>
      {fx.filter((f) => f.kind === 'gap').map((f, i) => <Missing key={`m${f.nonce ?? 0}-${i}`} cell={f.cells[0]} n={n} />)}
      {fx.flatMap((f, i) => badgesOf(f, n).map((b, j) => (
        <Badge key={`b${f.nonce ?? 0}-${i}-${j}`} n={n} {...b} />
      )))}
      {fx.filter((f) => f.splash).map((f, i) => <Splash key={`s${f.nonce ?? 0}-${i}`} cell={f.splash} n={n} />)}
      {fx.filter((f) => f.text).map((f, i) => <Callout key={`c${f.nonce ?? 0}-${i}`} fx={f} n={n} />)}
    </>
  );
}

/* ------------------------------------------------------------ the pictures
   What each broken rule looks like, worked out from the board the pad was
   tapped on. Used for a pad that is ABOUT to land (the tutorial lets it land,
   then sinks it) and for one the game refused. */

/** The rule itself, in one line, for the coach to say after the picture. */
export const BREAK_RULE = {
  count: 'A patch holds **two pads at most**: one hop.',
  split: 'A hop’s two pads must **touch**, side by side.',
  square: '**Never** make a 2×2 square of pads.',
};

export const BREAK_TEXT = {
  count: 'Three pads! A patch holds one hop.',
  split: 'Not touching, so that’s no hop!',
  square: 'Four in a square sink!',
};

/**
 * The effect for a pad at (r, c) that breaks rule `why` ('count' | 'split' |
 * 'square', as placementBreaksRule names it) on `board` (the board WITHOUT it).
 * Returns { fx: [...], bad: [[r, c]…] } — `bad` are the pads to shake.
 */
export function breakFx(level, board, r, c, why, nonce = 0) {
  const n = level.n;
  const filled = (rr, cc) => rr >= 0 && cc >= 0 && rr < n && cc < n && board[rr][cc] === FILL;
  if (why === 'square') {
    const quads = [
      [[r - 1, c - 1], [r - 1, c], [r, c - 1]], [[r - 1, c], [r - 1, c + 1], [r, c + 1]],
      [[r + 1, c - 1], [r + 1, c], [r, c - 1]], [[r + 1, c], [r + 1, c + 1], [r, c + 1]],
    ];
    const q = quads.find((qq) => qq.every(([a, b]) => filled(a, b)));
    const cells = [...(q ?? []), [r, c]];
    return { fx: [{ kind: 'square', cells, text: BREAK_TEXT.square, splash: [r, c], nonce }], bad: cells };
  }
  const ri = regionMap(level).get(key(r, c));
  const patch = level.regions[ri] ?? [];
  const pads = patch.filter(([a, b]) => filled(a, b));
  if (why === 'split' && pads.length === 1) {
    return {
      fx: [{ kind: 'split', cells: [pads[0], [r, c]], text: BREAK_TEXT.split, splash: [r, c], nonce }],
      bad: [pads[0], [r, c]],
    };
  }
  return {
    fx: [{ kind: 'patch', cells: patch, text: BREAK_TEXT.count, splash: [r, c], nonce }],
    bad: [...pads, [r, c]],
  };
}

/** Board `cellClass` for a list of cells: every key gets `cls`. */
export function cellFx(cells, cls, into = new Map()) {
  for (const [r, c] of cells) {
    const k = key(r, c);
    into.set(k, into.has(k) ? `${into.get(k)} ${cls}` : cls);
  }
  return into;
}
