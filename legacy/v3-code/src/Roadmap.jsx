import { useMemo, useRef, useState, useLayoutEffect, useEffect } from 'react';
import { ladderInfo, arcName, ARCS, ARC_LEN, UNLOCK_ALL, UNLOCKED_CHART } from './ladder.js';
import { loadProgress, frontier, readJustSolved } from './progress.js';
import { loadMeta } from './meta.js';
import { Frog, Lilypad, Star, Reeds, Dragonfly } from './art.jsx';
import fx from './feedback.js';

const SPACING = 104;   // vertical px between node centres
const TOP_PAD = 122;   // space above the first node (clears the header + arc banner)

/* The testers' map (opened from home while UNLOCK_ALL): a winding trail of the
   level nodes showing what's done, where the player is, and what's ahead. Every
   node is tappable, and the jump box opens any pond by number.

   The ladder never ends (ladder.js), so the map charts up to the end of the
   stretch a few arcs past the player and grows as they go. */
const AHEAD = 30;   // ponds charted past the current one, rounded up to a whole arc
const chartLength = (current) => Math.max(
  UNLOCK_ALL ? UNLOCKED_CHART : 0,
  (Math.floor((current + AHEAD) / ARC_LEN) + 1) * ARC_LEN,
);
export default function Roadmap({ onPlay, onBack }) {
  const progress = useMemo(loadProgress, []);
  const done = useMemo(() => new Set(progress.done), [progress]);
  const current = useMemo(() => frontier(Infinity, progress), [progress]);
  // the charted ponds: what each one IS (size, HARD, special) is fixed by its
  // number; its board is only drawn when it is opened
  const LEVELS = useMemo(
    () => Array.from({ length: chartLength(current) }, (_, i) => ladderInfo(i + 1)),
    [current],
  );
  const meta = useMemo(loadMeta, []);
  const stars = meta.stars || {};
  // Which stretch of water the player is looking at. Drives the tint (see
  // .map--arc-N): the 18 arcs are named for how the water feels — still
  // shallows, willow shade, peat shallows, the cold deep — and until now that
  // was a caption. Now the pond actually changes under you as you scroll.
  const [arcInView, setArcInView] = useState(0);
  // The pond just cleared, if we got here by finishing one. A pure read —
  // App clears it on the way back out (see clearJustSolved).
  const [justSolved] = useState(readJustSolved);

  // jump straight to any charted pond by number
  const [jump, setJump] = useState('');

  const trackRef = useRef(null);
  const [width, setWidth] = useState(360);

  // measure the track so the trail + nodes lay out in real pixels (responsive)
  useLayoutEffect(() => {
    const el = trackRef.current;
    if (!el) return undefined;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Watch the scroll and keep `arcInView` on whatever the middle of the screen
  // is looking at. Read straight off the scroller rather than through rAF: the
  // work is one subtraction and an array index, and rAF stops being delivered
  // whenever the page is hidden — which would leave the water stuck on the arc
  // it was showing when the player tabbed away.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const read = () => {
      const mid = el.scrollTop + el.clientHeight * 0.45;
      const i = Math.round((mid - TOP_PAD) / SPACING);
      const lv = LEVELS[Math.min(LEVELS.length - 1, Math.max(0, i))];
      if (lv) setArcInView(lv.arc);   // React bails out when the arc is unchanged
    };
    read();
    el.addEventListener('scroll', read, { passive: true });
    return () => el.removeEventListener('scroll', read);
  }, [LEVELS]);

  const cx = width / 2;
  const amp = Math.min(width * 0.3, 116);
  const nodeAt = (i) => ({
    x: cx + amp * Math.sin(i * 0.82),
    y: TOP_PAD + i * SPACING,
  });
  const nodes = LEVELS.map((lv, i) => ({ i, lv, ...nodeAt(i) }));

  /* The margins were empty water. Reeds every few ponds, alternating banks and
     sized off a cheap deterministic hash so they never reshuffle mid-scroll —
     a pond you scroll back to has to look like the one you left. */
  const reeds = useMemo(() => {
    const out = [];
    for (let i = 2; i < LEVELS.length; i += 3) {
      const h = (i * 2654435761) % 1000 / 1000;
      const left = i % 2 === 0;
      out.push({
        i,
        left,
        y: TOP_PAD + i * SPACING + (h - 0.5) * SPACING * 0.8,
        size: 54 + h * 42,
        flip: h > 0.5,
        dim: 0.3 + h * 0.28,
      });
    }
    return out;
  }, [LEVELS]);
  const totalH = TOP_PAD + LEVELS.length * SPACING + 60;

  /* If we walked back here from a win, the frog should arrive rather than
     already be sitting there: it starts over the pad it just cleared and hops
     to the current one. Offsets, so the CSS only has to animate a transform. */
  const hop = (justSolved != null && justSolved !== current)
    ? { dx: nodeAt(justSolved).x - nodeAt(current).x, dy: nodeAt(justSolved).y - nodeAt(current).y }
    : null;

  // a smooth trail sampled densely so the nodes sit exactly on the curve
  const trail = useMemo(() => {
    const pts = [];
    for (let y = TOP_PAD; y <= TOP_PAD + (LEVELS.length - 1) * SPACING; y += 6) {
      const i = (y - TOP_PAD) / SPACING;
      pts.push(`${(cx + amp * Math.sin(i * 0.82)).toFixed(1)} ${y}`);
    }
    return 'M ' + pts.join(' L ');
  }, [cx, amp, LEVELS]);

  // arc banners at the first node of each stretch
  const arcStart = useMemo(() => {
    const seen = new Set();
    return LEVELS.map((lv, i) => {
      if (seen.has(lv.arc)) return null;
      seen.add(lv.arc);
      return { arc: lv.arc, i };
    }).filter(Boolean);
  }, [LEVELS]);

  // centre the view on where the player is
  const scrollRef = useRef(null);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const y = nodeAt(current).y;
    el.scrollTo({ top: Math.max(0, y - el.clientHeight * 0.5), behavior: 'auto' });
  }, [current, width]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`map map--arc-${arcInView % ARCS.length}`}>
      {/* the arc's colour, washed over the water. A translucent layer rather
          than a swap of --water-*, so the dark themes keep their night water
          and still get the arc's mood on top of it. */}
      <span className="map__wash" aria-hidden="true" />
      <div className="map__top">
        <button className="hubbtn" onClick={() => { fx.uiTap(); onBack(); }} aria-label="Back home" title="Home">←</button>
        <form
          className="map__jump"
          onSubmit={(e) => {
            e.preventDefault();
            const n = parseInt(jump, 10);
            if (n >= 1 && n <= LEVELS.length) { fx.uiTap(); onPlay(n - 1); }
          }}
        >
          <input
            type="number"
            inputMode="numeric"
            min="1"
            max={LEVELS.length}
            value={jump}
            onChange={(e) => setJump(e.target.value)}
            placeholder="Pond #"
            aria-label="Pond number"
          />
          <button type="submit" className="btn btn--primary">Go</button>
        </form>
      </div>

      <div className="map__scroll" ref={scrollRef}>
        <div className="map__track" ref={trackRef} style={{ height: totalH }}>
          {/* pond life: reeds along the banks, and two dragonflies drifting the
              open water. Behind the trail, never in the way of a tap. */}
          <div className="map__life" aria-hidden="true">
            {reeds.map((rd) => (
              <span
                key={rd.i}
                className={`map__reed${rd.left ? '' : ' map__reed--right'}${rd.flip ? ' map__reed--flip' : ''}`}
                style={{ top: rd.y, width: rd.size, height: rd.size, opacity: rd.dim }}
              >
                <Reeds className="map__reedart" />
              </span>
            ))}
          </div>

          <svg
            className="map__trail"
            width={width}
            height={totalH}
            viewBox={`0 0 ${width} ${totalH}`}
            aria-hidden="true"
          >
            <path d={trail} className="map__trailBack" />
            {/* the coloured part shows how far the player has travelled */}
            <path
              d={trail}
              className="map__trailFront"
              pathLength="1"
              style={{ strokeDasharray: `${Math.max(current / (LEVELS.length - 1), 0.001)} 1` }}
            />
          </svg>

          {arcStart.map(({ arc, i }) => {
            const { y } = nodeAt(i);
            return (
              <div key={arc} className="map__arc" style={{ top: y - SPACING * 0.55 }}>
                <span>{arcName(arc).name}</span>
                <small>{arcName(arc).blurb}</small>
              </div>
            );
          })}

          {nodes.map(({ i, lv, x, y }) => {
            const isDone = done.has(i);
            const isCurrent = i === current;
            // with everything unlocked, ponds ahead are drawn open, not dimmed
            const state = isDone ? 'done' : isCurrent ? 'current' : UNLOCK_ALL ? 'open' : 'todo';
            return (
              <button
                key={i}
                className={[
                  'node',
                  `node--${state}`,
                  lv.tierClass && `node--${lv.tierClass}`,
                  i === justSolved && 'node--fresh',
                ].filter(Boolean).join(' ')}
                style={{ left: x, top: y }}
                onClick={() => onPlay(i)}
                aria-label={`Pond ${i + 1}${lv.tier ? ', ' + lv.tier : ''}${isDone ? ', solved' : ''}`}
              >
                <span className="node__pad" aria-hidden="true"><Lilypad className="node__padart" /></span>
                {isCurrent && (
                  <span
                    className={`node__frog${hop ? ' node__frog--hop' : ''}`}
                    aria-hidden="true"
                    style={hop ? { '--hop-dx': `${hop.dx}px`, '--hop-dy': `${hop.dy}px` } : undefined}
                  >
                    <Frog className="cell__art" />
                  </span>
                )}
                <span className="node__num">{i + 1}</span>
                {isDone && (stars[i] || 0) > 0 && (
                  <span className="node__stars" aria-hidden="true">
                    {[0, 1, 2].map((s) => (
                      <Star key={s} className="node__star" earned={s < stars[i]} />
                    ))}
                  </span>
                )}
                {lv.tier && <span className={`node__tier node__tier--${lv.tierClass}`}>{lv.tier}</span>}
              </button>
            );
          })}

          {/* two dragonflies working the pond, on long offset loops so they
              read as wildlife rather than a repeating animation */}
          <div className="map__flies" aria-hidden="true">
            <span className="map__fly map__fly--a"><Dragonfly className="map__flyart" flying /></span>
            <span className="map__fly map__fly--b"><Dragonfly className="map__flyart" flying /></span>
          </div>
        </div>
      </div>

      {/* The one big call to action, Toon Blast's "Level N": a glossy lime pill
          that walks straight into the pond you are on. */}
      <div className="map__play">
        <button className="btn btn--primary map__playbtn" onClick={() => { fx.uiTap(); onPlay(current); }}>
          Pond {current + 1}
        </button>
      </div>
    </div>
  );
}
