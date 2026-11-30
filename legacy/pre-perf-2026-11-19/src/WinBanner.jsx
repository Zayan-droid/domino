/* The pond-complete banner: two rows of candy letters, each over a painted lilac
   smear with a few splats thrown off it, the letters popping in one at a time.
   This is Fluffy Drop's level-complete form (its letters are baked art); ours is
   live type in Fredoka and our own brush shapes, so any words fit.

   A word is drawn four times, stacked in one grid cell, back to front: the plum
   extrusion pushed down (the 3D side), the broad lilac outline, a thin purple
   line round each letter, and the gold faces (a gradient clipped to each
   glyph). Layer by layer across the WHOLE word, not letter by letter: when each
   letter carried its own outline, the next letter's outline painted over this
   one's face and hid it (the I in BORIS, the P in PLAY). Now every outline sits
   under every face. Each letter's tilt and pop are the same in all four
   passes, so they stay in register. The colours are the --lilac / --plum /
   --candy tokens in toon.css. Timing hangs off --t-title, the win screen's
   title beat, when it is set. */
const LAYERS = ['deep', 'rim', 'line', 'face'];

// a hand-placed look: each letter leans and sits a little off the line
const TILT = [-7, 4, -3, 6, -5, 3, -4, 5, -2];
const LIFT = [0, -6, 3, -4, 2, -5, 1, -3, 4];

// the two brush smears (row A short, row B long) and the splats under row B
const SMEAR_A = 'M18 54C10 32 40 18 78 22C150 16 236 14 300 18C352 14 392 22 400 42C408 60 394 72 380 78C392 90 382 102 360 100C300 104 230 98 170 102C164 112 142 114 138 102C100 104 56 102 34 92C14 84 8 66 18 54Z';
const SMEAR_B = 'M24 58C14 36 44 22 86 25C170 19 270 15 372 18C460 14 548 12 584 26C610 37 606 64 588 76C604 86 596 104 572 102C528 108 478 98 446 103C440 116 414 118 408 104C318 109 214 104 132 109C88 113 46 106 30 93C12 84 10 69 24 58Z';
const SPLATS = [[30, 118, 7], [602, 112, 6], [526, 122, 4], [96, 124, 4], [628, 78, 5], [8, 40, 4], [470, 126, 3]];

function Smear({ row }) {
  const b = row === 1;
  return (
    <svg
      className={`wbanner__smear wbanner__smear--${b ? 'b' : 'a'}`}
      viewBox={b ? '0 0 640 132' : '0 0 420 120'}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d={b ? SMEAR_B : SMEAR_A} className="wbanner__paint" />
      {/* the brush's lit streak along the top */}
      <path d={b ? 'M78 36C200 28 340 25 470 24C520 24 560 26 578 34' : 'M64 34C150 27 250 25 330 28C360 29 382 33 392 40'} className="wbanner__streak" />
      {b && SPLATS.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} className="wbanner__paint" />)}
    </svg>
  );
}

// a title too long for one row of letters breaks at the space that leaves the
// two rows most even ("JOIN THEM INTO" / "ONE ROUTE")
const LONG = 12;
function balance(text) {
  let best = [text];
  let worst = text.length;
  text.split(' ').forEach((_, i, all) => {
    if (i === 0) return;
    const a = all.slice(0, i).join(' '), b = all.slice(i).join(' ');
    if (Math.max(a.length, b.length) < worst) { worst = Math.max(a.length, b.length); best = [a, b]; }
  });
  return best;
}

/* Any title in the candy letters: one row or two, upper-cased. Two rows stack
   short smear over long, as on the win screen; one row takes the long smear.
   `size="dialog"` is the smaller cut that heads the pause, out-of-lives and
   rules dialogs. */
export function CandyBanner({ rows, size = 'win' }) {
  const words = (rows.length === 1 && rows[0].length > LONG ? balance(rows[0]) : rows).map((w) => w.toUpperCase());
  let n = 0;
  return (
    <h2 className={`wbanner wbanner--${size}${words.length > 1 ? ' wbanner--two' : ''}`} aria-label={words.join(' ').toLowerCase()}>
      {words.map((word, row) => {
        // number the letters once, so all four passes give a letter the same
        // index (and so the same lean, lift and pop delay)
        const letters = [...word].map((ch) => (ch === ' ' ? null : { ch, k: n++ }));
        return (
          <span key={row} className={`wbanner__row wbanner__row--${row || words.length === 1 ? 'b' : 'a'}`} style={{ '--len': letters.length }}>
            <Smear row={row || words.length === 1 ? 1 : 0} />
            <span className="wbanner__word" aria-hidden="true">
              {LAYERS.map((layer) => (
                <span key={layer} className={`wbanner__layer wbanner__layer--${layer}`}>
                  {letters.map((l, i) => (l === null
                    ? <span key={i} className="wbanner__gap" />
                    : (
                      <span
                        key={i}
                        className="wbanner__ch"
                        style={{ '--i': l.k, '--tilt': `${TILT[l.k % TILT.length]}deg`, '--lift': `${LIFT[l.k % LIFT.length]}%` }}
                      >
                        {l.ch}
                      </span>
                    )))}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </h2>
  );
}

export default function WinBanner({ top, bottom = 'COMPLETE' }) {
  return <CandyBanner rows={[top, bottom]} />;
}
