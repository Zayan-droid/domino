import { memo, useMemo, useRef, useState } from 'react';
import { EMPTY, MARK, FILL, key, regionMap, cellBorders } from './engine.js';
import { GoalAsset, GOAL } from './GoalAsset.jsx';
import { PAD_ASSETS } from './PadAssets.jsx';
import { regionTints } from './tints.js';
import { MosskipRegions, MosskipPiece } from './MosskipBoard.jsx';
import { Lilypad, Frog, FrogDrummer, Bloom, XMark, Dragonfly, gazeDir } from './art.jsx';

/**
 * The pond grid. Used by both the game and the tutorial, so every visual
 * affordance is driven by props rather than by internal state.
 */
export default function Board({
  level,
  board,
  report,
  sculpted = false,
  goalArt = null,
  goalLabel = 'Crystal ball',
  goalVariant = GOAL,
  goalPreview = 'auto',
  padVariant = 0,
  input = null,    // createBoardInput() — taps, double taps and drags go to it
  spotlight = [],
  focus = [],      // the guide's lit patch: cells to glow while it says what to look for
  ghost = [],      // the guide's reasoning: water it ruled out, drawn as faint ✕
  cellClass = null, // Map of cell key -> extra classes: the rule lessons' shake,
                   // sink and glow (RuleFx.jsx), painted onto the tiles themselves
  celebrate = [], // cells to flash when a patch locks in
  ripple = null,
  interactive = true,
  tappable = null, // null = every unlocked cell; otherwise a whitelist
  dimBlocked = true, // dim the water outside `tappable` (false: it only stops taking taps)
  overlay = null,  // rendered inside the grid area, for the tutorial hand
  drumming = false, // the pond is solved — the frog celebrates on its own pad
  frogMood = 'idle', // the resting frog's expression (reacts to play)
  frogSpecies,
  shielded = false, // a Second Chance is armed — the frog holds its shield up
  pulse = null,    // { cells: [{r,c,delay}], nonce } — the "it connects" ripple
  wrong = null,    // Set of keys where a wrong pad was rejected — drawn as a red ✕
  bloom = null,    // bloomState() — one bud per lily, open once the route the
                   // player has built reaches it (see lilies.js)
  wilting = null,  // Set of bloom tips that JUST closed — the open flower is held
                   // one beat longer so the close is visible
  courier = null,  // Reveal a Hop's dragonfly in mid-delivery:
                   // { at: [row, col], turn, leg, gone, drops: [[r,c]…], nonce }
                   // `at` may sit outside the grid — that is how it flies in from
                   // off the pond and away again
}) {
  const rmap = useMemo(() => regionMap(level), [level]);
  // Which colour each patch gets. Not the patch index any more — see tints.js:
  // array order has nothing to do with which patches touch, so it could sit two
  // near-identical tints side by side and erase the boundary between them.
  const tints = useMemo(() => regionTints(level), [level]);
  const spots = useMemo(() => new Set(spotlight.map(([r, c]) => key(r, c))), [spotlight]);
  /* The pre-pad (ladder.js): a hop the pond hands over, on the patch the easy
     techniques cannot settle. It is marked so it can be animated in — the
     player should see a pad ARRIVE rather than wonder why one is already there. */
  const prePads = useMemo(
    () => new Set((level.prePad ?? []).map(([r, c]) => key(r, c))),
    [level.prePad],
  );
  const focused = useMemo(() => new Set(focus.map(([r, c]) => key(r, c))), [focus]);
  const ghosts = useMemo(() => new Set(ghost.map(([r, c]) => key(r, c))), [ghost]);
  const celebs = useMemo(() => new Set(celebrate.map(([r, c]) => key(r, c))), [celebrate]);
  const allow = useMemo(
    () => (tappable ? new Set(tappable.map(([r, c]) => key(r, c))) : null),
    [tappable],
  );

  /* A shaped variety pond carries its silhouette as one character per cell
     (bank entry "sm"). The figure cannot be read from the patch borders — the
     patches either side of it are too close in size, and making them differ
     enough to see costs most of the puzzle — so the pond shades the WATER
     instead: cells inside the figure sit a shade deeper than the rest. The
     shading is decoration and nothing else; no rule reads it. */
  const inShape = useMemo(() => {
    if (!level.shapeMask) return null;
    const set = new Set();
    [...level.shapeMask].forEach((ch, i) => { if (ch === '1') set.add(key((i / level.n) | 0, i % level.n)); });
    return set;
  }, [level.shapeMask, level.n]);

  /* ----------------------------------------------------------- the finger
     One pointer owns the board at a time (Meowdoku's single-finger lock). The
     board captures it, so a drag keeps arriving here wherever it wanders, and the
     cell under it is worked out from the board's own rectangle rather than from
     which button happens to be under the finger. A press acts the moment it
     lands when it is a second tap; anything else waits to see whether it becomes
     a tap (released where it started) or a drag (left the cell). */
  const gridRef = useRef(null);
  const gesture = useRef(null);   // { id, r, c, t, last, moved, consumed, shift }
  const [pressed, setPressed] = useState(null);
  // a cell no patch owns is dry ground (the lab's blanked patches): never usable
  const usable = (r, c) => interactive && rmap.has(key(r, c)) && (!allow || allow.has(key(r, c)));

  // The grid's rectangle is read once when a finger lands and reused for the
  // rest of that gesture: a layout read on every move sample would sit in the
  // same frame as the render the move just caused.
  const rect = useRef(null);
  function cellAt(e, fresh = false) {
    const el = gridRef.current;
    if (!el) return null;
    if (fresh || !rect.current) rect.current = el.getBoundingClientRect();
    const box = rect.current;
    const x = (e.clientX - box.left) / box.width;
    const y = (e.clientY - box.top) / box.height;
    if (x < 0 || y < 0 || x >= 1 || y >= 1) return null;
    return [Math.floor(y * level.n), Math.floor(x * level.n)];
  }

  function onPointerDown(e) {
    if (!input || !interactive || gesture.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;   // right-click: see onContextMenu
    const cell = cellAt(e, true);
    if (!cell || !usable(cell[0], cell[1])) return;
    e.preventDefault();
    try { gridRef.current.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    const [r, c] = cell;
    const t = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const consumed = !e.shiftKey && input.press(r, c);
    gesture.current = { id: e.pointerId, r, c, t, last: cell, moved: false, consumed, shift: e.shiftKey };
    setPressed(key(r, c));
  }

  function onPointerMove(e) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId || g.consumed) return;
    const cell = cellAt(e);
    if (!cell) return;
    const [r, c] = cell;
    const [lr, lc] = g.last;
    if (r === lr && c === lc) return;
    if (!g.moved) {
      g.moved = true;
      setPressed(null);
      input.strokeStart(g.r, g.c);
    }
    // a fast finger skips cells between two samples; paint them too
    const dr = r - lr, dc = c - lc, steps = Math.max(Math.abs(dr), Math.abs(dc));
    for (let i = 1; i < steps; i++) {
      const mr = lr + Math.round((dr * i) / steps), mc = lc + Math.round((dc * i) / steps);
      if (usable(mr, mc)) input.strokeCell(mr, mc, false);
    }
    if (usable(r, c)) input.strokeCell(r, c, true);
    g.last = cell;
  }

  function onPointerUp(e) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    setPressed(null);
    if (g.consumed) return;
    if (g.moved) { input.strokeEnd(); return; }
    if (g.shift) input.alt(g.r, g.c);
    else input.tap(g.r, g.c, g.t);
  }

  function onPointerCancel(e) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    setPressed(null);
    if (g.moved) input.strokeEnd();
  }

  // Right-click, and a long press where the browser reports one (Android): a ✕.
  // A long press is still a press in progress, so it is marked consumed — the
  // release that follows must not also drop a pad.
  function onContextMenu(e) {
    e.preventDefault();
    if (!input || !interactive) return;
    const g = gesture.current;
    if (g && (g.moved || g.consumed)) return;
    const cell = cellAt(e, !g);
    if (!cell || !usable(cell[0], cell[1])) return;
    if (g) { g.consumed = true; setPressed(null); }
    input.alt(cell[0], cell[1]);
  }

  const startKey = level.start ? key(level.start[0], level.start[1]) : null;
  const goalKey = level.goal ? key(level.goal[0], level.goal[1]) : null;

  /* Where the frog looks (Mosskip has eyes painted for it): at the flower
     while he waits, and for a moment at each pad the player puts down — the
     cell `ripple` marks. Ponds are dealt in all eight turns of the board, so
     this cannot be painted in once. */
  const towards = (r, c) => (level.start ? gazeDir(r - level.start[0], c - level.start[1]) : null);
  const frogGaze = level.goal ? towards(level.goal[0], level.goal[1]) : null;
  const frogGlance = useMemo(() => {
    if (!ripple || ripple.k === startKey) return null;
    const [r, c] = ripple.k.split(',').map(Number);
    return { dir: towards(r, c), nonce: ripple.nonce };
  }, [ripple]); // eslint-disable-line react-hooks/exhaustive-deps

  // Every bloom rides its own pad at the same size and the same drawing — the
  // goal's included. It used to get a bigger, glowing, double-petalled variant,
  // which made one object read as two different things depending on which lily
  // it sat on.
  const bloomAt = useMemo(() => {
    const m = new Map();
    if (bloom) for (const b of bloom.blooms) m.set(b.tip, b);
    return m;
  }, [bloom]);

  /* What never changes while the pond is open — the patch colour, the borders,
     whether a pad is locked — worked out once per pond instead of once per cell
     per render (isAnchor walks every anchor, cellBorders allocates). */
  const fixedCells = useMemo(() => {
    const anchors = new Set(level.anchors.map(([r, c]) => key(r, c)));
    const out = [];
    for (let r = 0; r < level.n; r++) {
      for (let c = 0; c < level.n; c++) {
        const k = key(r, c);
        const ri = rmap.get(k);
        // Dry ground: a cell that belongs to no patch. No ladder pond has one — the
        // lab (LabGame.jsx) blanks the patches a route never crosses.
        const dry = ri === undefined;
        const bd = cellBorders(level, rmap, r, c);
        const base = [
          dry ? 'cell--dry' : `tint-${tints[ri] ?? ri % 12}`,
          bd.top && 'cell--t',
          bd.bottom && 'cell--b',
          bd.left && 'cell--l',
          bd.right && 'cell--r',
        ].filter(Boolean).join(' ');
        out.push({ k, r, c, dry, locked: anchors.has(k), base });
      }
    }
    return out;
  }, [level, rmap, tints]);

  const rows = [];
  for (const { k, r, c, dry, locked, base } of fixedCells) {
    {
      const state = board[r]?.[c] ?? EMPTY;
      const sinking = report.errors.has(k);
      const blocked = allow ? !allow.has(k) : false;
      const canTap = interactive && !locked && !blocked && !dry;

      const cls = [
        'cell',
        base,
        // what the tile holds: an empty tile shows its family's embossed glyph,
        // a pad or an ✕ covers it (toon.css)
        state === FILL && 'cell--pad',
        state === MARK && 'cell--mark',
        sinking && 'cell--sinking',
        locked && 'cell--locked',
        // A cell outside the `tappable` whitelist is DIMMED, not just inert.
        // The coach leans on this: when only the right cells are lit, a first
        // move cannot be a wrong one, so nothing has to be punished.
        //
        // Only EMPTY water dims, though. A pad or an ✕ is something the player
        // put there, and greying out their own last move reads as the game
        // taking it back. Nor does the guide's lit patch: it is where to look,
        // so it glows at full colour even where it takes no taps.
        blocked && dimBlocked && state === EMPTY && !focused.has(k) && 'cell--dim',
        spots.has(k) && 'cell--spot',
        focused.has(k) && 'cell--focus',
        celebs.has(k) && 'cell--pop',
        drumming && k === startKey && 'cell--drumming',
        inShape && inShape.has(k) && 'cell--inshape',
        // the pre-pad: the one hop the pond was opened with already down
        prePads.has(k) && 'cell--prepad',
        pressed === k && 'cell--press',
        cellClass && cellClass.get(k),
      ].filter(Boolean).join(' ');

      // What the tile holds, as plain values, so a Cell whose values did not
      // change skips its render (see Cell below).
      let kind = null, draw, anim;
      if (state === FILL) {
        if (k === startKey) kind = 'frog';
        else if (bloomAt.has(k) || k === goalKey) {
          kind = 'bloom';
          const b = bloomAt.get(k);
          // Without bloomState (the tutorial, the rule demos) the goal sleeps
          // until a run of pads joins it to the frog.
          const open = b ? b.open : bloom ? true : !!report?.goalReached;
          // A flower mid-wilt is already shut in the rules — it is only still
          // DRAWN open so the closing can be watched. Keying on `draw` rather
          // than `open` is what keeps it mounted through the animation; keying on
          // `open` would swap in the bud on the same frame and there would be
          // nothing left to wilt.
          const wilt = !open && !!wilting && wilting.has(k);
          draw = open || wilt;
          anim = '';
          if (wilt) anim = ' cell__art--wilting';
          else if (draw && (b || !bloom)) anim = ' cell__art--blooming';
          else if (!draw) anim = ' cell__art--budding';
        } else kind = 'pad';
      } else if (state === MARK) {
        kind = wrong && wrong.has(k) ? 'wrong' : 'mark';
      } else if (ghosts.has(k)) {
        kind = 'ghost';
      }
      const frog = kind === 'frog';
      // Said as classes, not found by `.cell:has(…)` in the CSS: with a :has()
      // rule on the tiles, every pad or ✕ put down anywhere made the browser
      // restyle every tile on the board.
      const contentCls = frog ? ' cell--frog' : kind === 'wrong' ? ' cell--wrong' : '';

      rows.push(
        <Cell
          key={k}
          r={r}
          c={c}
          cls={cls + contentCls}
          sculpted={sculpted}
          label={describe(r, c, state, locked, dry) + (k === goalKey && (goalArt || goalVariant != null) ? `, ${goalLabel}, destination` : '')}
          canTap={canTap}
          input={input}
          kind={kind}
          goalArt={k === goalKey ? goalArt : null}
          goalLabel={goalLabel}
          goalVariant={k === goalKey ? goalVariant : null}
          goalPreview={goalPreview}
          padVariant={padVariant}
          draw={draw}
          anim={anim}
          mood={frog ? frogMood : undefined}
          species={frog ? frogSpecies : undefined}
          gaze={frog ? frogGaze : undefined}
          glance={frog ? frogGlance : undefined}
          drumming={frog && drumming}
          shielded={frog && shielded}
          lockDot={locked && kind === 'pad'}
          ripple={ripple && ripple.k === k ? ripple.nonce : null}
          celeb={celebs.has(k)}
        />,
      );
    }
  }

  return (
    <div className={`pond${sculpted ? ' pond--mosskip' : ''}${level.n >= 8 ? ' pond--dense' : ''}`} style={{ '--bn': level.n }}>
      <div
        ref={gridRef}
        className="board"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onContextMenu={onContextMenu}
        style={{
          gridTemplateColumns: `repeat(${level.n}, 1fr)`,
          gridTemplateRows: `repeat(${level.n}, 1fr)`,
          // The channel between tiles, thinner on bigger ponds. A flat 3px was
          // 7.7% of a 5x5 cell but 12.2% of an 8x8 one, so the densest boards —
          // the ones that most need to read as whole patches — were drawn the
          // most fragmented. Scaling it keeps that share near-constant.
          '--cellgap': `${Math.max(2, Math.min(3, 15 / level.n)).toFixed(2)}px`,
        }}
        role="grid"
        aria-label={`Pond grid, ${level.n} by ${level.n}`}
      >
        {sculpted && <MosskipRegions level={level} tints={tints} />}
        {rows}

        {/* the "it connects!" pulse — a ring of light travelling out along the
           newly-joined trail, one ring per filled cell, delayed by its distance
           from the pad just placed */}
        {pulse && pulse.cells.map(({ r, c, delay }) => (
          <span
            key={`${pulse.nonce}-${r}-${c}`}
            className="connectpulse"
            style={{
              left: `${((c + 0.5) / level.n) * 100}%`,
              top: `${((r + 0.5) / level.n) * 100}%`,
              width: `${100 / level.n}%`,
              height: `${100 / level.n}%`,
              animationDelay: `${delay}ms`,
            }}
            aria-hidden="true"
          />
        ))}
        {/* Reveal a Hop: the dragonfly, and a ring of light where each pad it
            carried touches down. The pads themselves are ordinary board state by
            the time these draw — the ring only marks the moment of delivery. */}
        {courier && courier.drops.map(([r, c], i) => (
          <span
            key={`${courier.nonce}-drop-${i}`}
            className="dflydrop"
            style={{
              left: `${(c / level.n) * 100}%`,
              top: `${(r / level.n) * 100}%`,
              width: `${100 / level.n}%`,
              height: `${100 / level.n}%`,
            }}
            aria-hidden="true"
          />
        ))}
        {courier && (
          <div
            className={`dflyfly${courier.gone ? ' dflyfly--gone' : ''}`}
            style={{
              // one cell big, moved by whole cells: a translate's % is of the
              // element itself, so the flight runs on the compositor
              width: `${100 / level.n}%`,
              height: `${100 / level.n}%`,
              transform: `translate(${courier.at[1] * 100}%, ${courier.at[0] * 100}%)`,
              '--dfly-turn': `${courier.turn}deg`,
              '--dfly-leg': `${courier.leg}ms`,
            }}
            aria-hidden="true"
          >
            <div className="dflyfly__turn">
              <div className="dflyfly__bob">
                <Dragonfly className="dflyfly__art" flying halo />
              </div>
            </div>
          </div>
        )}
        {overlay}
      </div>
    </div>
  );
}

/* One tile. Keyed on its cell alone, so a tile changing state is the same
   button with new contents: its press transition can spring back out and the
   other tiles are not touched. Its props are plain values, so memo lets every
   tile that did not change skip the render — a tap re-renders one or two tiles,
   not the whole pond. What used to come for free from remounting the button —
   the ✕ drawing itself on, the pad dropping in — still does: the mark and the
   pad are new elements whenever the tile's contents change (`key` on the ✕
   separates a ghost from a real one, which share a component). */
const Cell = memo(function Cell({
  r, c, cls, label, canTap, input, kind, draw, anim, mood, gaze, glance, drumming, shielded,
  lockDot, ripple, celeb, sculpted, goalArt, goalLabel, species, goalVariant, goalPreview, padVariant,
}) {
  let inner = null;
  if (kind === 'frog') {
    // Every Mosskip variant brings its own starting pad (`pad`).
    inner = (
      <>
        {drumming
          ? <FrogDrummer className="cell__art cell__art--drummer" padArt={sculpted && padVariant ? PAD_ASSETS[padVariant].src : null} />
          : <Frog species={species} className="cell__art cell__art--rider" mood={mood} shielded={shielded} pad padArt={sculpted && padVariant ? PAD_ASSETS[padVariant].src : null} gaze={gaze} glance={glance} />}
        {/* An armed Second Chance is the one power-up with no effect until
            something goes wrong, so it has to be visible on the pond while
            it waits — otherwise the player has spent one and has nothing
            to show for it. */}
      </>
    );
  } else if (kind === 'bloom' && goalVariant != null) {
    const open = goalPreview === 'auto' ? draw : goalPreview === 'after';
    inner = <GoalAsset variant={goalVariant} open={open}
      className={`cell__art cell__art--rider${goalPreview === 'auto' ? anim : ''}`}
      key={`${goalVariant}-${open}`} />;
  } else if (kind === 'bloom' && goalArt) {
    inner = <img src={goalArt} className="cell__art cell__art--rider" alt={goalLabel} draggable="false" />;
  } else if (kind === 'bloom') {
    inner = (
      <>
        {sculpted ? <MosskipPiece padVariant={padVariant} className="cell__art cell__art--pad" /> : <Lilypad baked className="cell__art cell__art--pad" />}
        {sculpted ? <MosskipPiece type={draw ? 'open' : 'bud'} className={`cell__art cell__art--rider cell__art--bloom${anim}`} key={draw ? 'open' : 'bud'} /> : <Bloom
          open={draw}
          className={`cell__art cell__art--rider cell__art--bloom${anim}`}
          key={draw ? 'open' : 'bud'}
        />}
      </>
    );
  } else if (kind === 'pad') {
    inner = sculpted ? <MosskipPiece padVariant={padVariant} className="cell__art cell__art--pad" /> : <Lilypad baked className="cell__art cell__art--pad" />;
  } else if (kind === 'mark') {
    inner = <XMark key="mark" baked className="mark" />;
  } else if (kind === 'wrong') {
    // the red ✕ never had a shadow
    inner = <XMark key="mark" className="mark mark--wrong" />;
  } else if (kind === 'ghost') {
    // not board state: the guide showing its working, gone with the hint
    inner = <XMark key="ghost" baked className="mark mark--ghost" />;
  }

  return (
    <button
      className={cls}
      // not `disabled`: a disabled button swallows the pointer in some
      // browsers, and a drag has to be able to start on a locked pad
      aria-disabled={!canTap}
      tabIndex={canTap ? 0 : -1}
      aria-label={label}
      // Pointer taps are read off the grid (above). This is the keyboard's
      // way in: Enter/Space fire a click with no pointer detail.
      onClick={(e) => {
        if (e.detail !== 0 || !canTap || !input) return;
        if (e.shiftKey) input.alt(r, c); else input.tap(r, c);
      }}
    >
      {sculpted && <span className="mosskip-cell-surface" aria-hidden="true" />}
      {inner}
      {lockDot && <span className="lock-dot" />}
      {ripple != null && <span className="ripple" key={ripple} />}
      {celeb && (
        <span className="cellspark" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((s) => <i key={s} style={{ '--s': s }} />)}
        </span>
      )}
    </button>
  );
});

function describe(r, c, state, locked, dry = false) {
  const where = `row ${r + 1}, column ${c + 1}`;
  if (dry) return `${where}, dry ground`;
  if (locked) return `${where}, pad already placed`;
  if (state === FILL) return `${where}, lilypad`;
  if (state === MARK) return `${where}, marked with a cross`;
  return `${where}, empty`;
}
