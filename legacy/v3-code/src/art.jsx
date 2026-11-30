/* The pond cast, drawn in the house style (ART_DIRECTION.md): soft-3D "gummy"
   paint, one light from the top-left, and NO ink outlines — a silhouette comes
   from a darker rim of its own hue. All inline SVG on a 0 0 100 100 box so every
   piece scales with its cell. Gradients get per-instance ids (useId) so many
   pads/frogs can render without id collisions. */

import { useId } from 'react';
import { speciesById } from './species.js';
import { getSkin } from './meta.js';

const uidOf = (raw) => raw.replace(/[^a-zA-Z0-9]/g, '');

/** A 5-step gummy ramp as a radial gradient lit from the top-left. Works on any
    shape: the stops are in each element's own bounding box. */
function Gum({ id, ramp, cx = '36%', cy = '28%', r = '78%' }) {
  return (
    <radialGradient id={id} cx={cx} cy={cy} r={r}>
      <stop offset="0%" stopColor={ramp.hi} />
      <stop offset="22%" stopColor={ramp.top} />
      <stop offset="56%" stopColor={ramp.mid} />
      <stop offset="86%" stopColor={ramp.shadow} />
      <stop offset="100%" stopColor={ramp.rim} />
    </radialGradient>
  );
}

/** The soft white specular every gummy piece carries near its top-left. */
function Shine({ id }) {
  return (
    <radialGradient id={id} cx="50%" cy="50%" r="50%">
      <stop offset="0%" stopColor="#ffffff" stopOpacity="0.85" />
      <stop offset="55%" stopColor="#ffffff" stopOpacity="0.32" />
      <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
    </radialGradient>
  );
}

const LILY = {
  hi: 'var(--lily-hi)', top: 'var(--lily-top)', mid: 'var(--lily)',
  shadow: 'var(--lily-edge)', rim: 'var(--lily-rim)',
};

export function Lilypad({ className = '' }) {
  const uid = uidOf(useId());
  const grad = `lily-${uid}`;
  const shine = `lilys-${uid}`;
  // a few short, LIGHT veins: on a gummy leaf the structure catches the light
  // rather than being inked in
  const veins = [];
  for (let a = 0; a < 360; a += 60) {
    const t = (a * Math.PI) / 180;
    veins.push([
      (50 + 12 * Math.cos(t)).toFixed(1), (51 - 12 * Math.sin(t)).toFixed(1),
      (50 + 30 * Math.cos(t)).toFixed(1), (51 - 30 * Math.sin(t)).toFixed(1),
    ]);
  }
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <defs>
        <Gum id={grad} ramp={LILY} cx="38%" cy="30%" r="74%" />
        <Shine id={shine} />
      </defs>
      {/* contact shadow: its own soft shape, so the pad sits ON the tile */}
      <ellipse cx="51" cy="57" rx="43" ry="39" fill="rgba(20,10,30,0.28)" />
      {/* the leaf — a disc with a deep V-notch at the top; the rim is the leaf's
          own darkest green, never an ink line */}
      <path d="M39.8 9.3 A42 42 0 1 0 60.2 9.3 L50 34 Z" fill={`url(#${grad})`} />
      <g stroke="var(--lily-hi)" strokeWidth="2" strokeLinecap="round" opacity="0.38">
        {veins.map(([x1, y1, x2, y2], i) => <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />)}
      </g>
      <ellipse cx="33" cy="33" rx="15" ry="9" fill={`url(#${shine})`} transform="rotate(-28 33 33)" />
    </svg>
  );
}

/* ------------------------------------------------------------------ frogs */

/** The equipped species, unless one is passed in (the shop previews others). */
function useSpecies(sp) {
  if (sp) return typeof sp === 'string' ? speciesById(sp) : sp;
  return speciesById(getSkin());
}

/**
 * A frog FACE that fills its cell, for whichever species is equipped — and it
 * REACTS. `mood` drives eyes, mouth and brows, and the CSS animates off the
 * `frog--<mood>` class:
 *   idle    — resting grin, gentle bob, occasional blink
 *   look    — eyes glance up toward the pond (anticipation)
 *   happy   — a quick hop and a bigger grin (a patch locked in)
 *   cheer   — squeezed-shut happy eyes, open beaming mouth (a win)
 *   worried — brows up, wide eyes, a small "oh" (rule break)
 */
export function Frog({ className = '', mood = 'idle', species }) {
  const sp = useSpecies(species);
  const uid = uidOf(useId());
  return (
    <svg viewBox="0 0 100 100" className={`frog frog--${mood} frog--${sp.id} ${className}`} aria-hidden="true">
      <FrogFace mood={mood} sp={sp} uid={uid} />
    </svg>
  );
}

/**
 * The shared face rig as a bare <g> on the 0 0 100 100 box: head, eye domes,
 * eye-whites, iris, pupil, lids, mouth shapes, cheeks, markings, accessory.
 * Every species is the same parts with its own paint and proportions.
 */
function FrogFace({ mood = 'idle', sp, uid }) {
  const cheer = mood === 'cheer';
  const worried = mood === 'worried';
  const happy = mood === 'happy';
  const look = mood === 'look';
  const { head: h, eye: e } = sp;
  const ids = {
    body: `fb-${uid}`, belly: `fl-${uid}`, shine: `fs-${uid}`, white: `fw-${uid}`,
    iris: `fi-${uid}`, clip: `fc-${uid}`, tongue: `ft-${uid}`, cheek: `fk-${uid}`,
  };
  const L = 50 - e.dx;
  const R = 50 + e.dx;
  const bottom = h.cy + h.ry;
  const mouthY = h.cy + h.ry * 0.12;
  const mouthW = h.rx * (cheer || happy ? 0.62 : 0.5);
  const ink = sp.skin.rim;              // the darkest skin tone draws the details
  const mouthInside = '#5A1420';

  // pupils glance up-and-out when looking; sit big and high when worried
  const px = look ? e.r * 0.15 : 0;
  const py = look ? -e.r * 0.18 : (worried ? -e.r * 0.08 : 0);
  const white = e.r * 0.7;
  const iris = e.r * (worried ? 0.5 : 0.46);

  let mouth;
  if (cheer) {
    mouth = (
      <g>
        <path
          d={`M${50 - mouthW} ${mouthY} Q50 ${mouthY + 5} ${50 + mouthW} ${mouthY} Q${50 + mouthW * 0.8} ${mouthY + 26} 50 ${mouthY + 26} Q${50 - mouthW * 0.8} ${mouthY + 26} ${50 - mouthW} ${mouthY} Z`}
          fill={mouthInside}
        />
        <path
          d={`M${50 - mouthW * 0.55} ${mouthY + 17} Q50 ${mouthY + 12} ${50 + mouthW * 0.55} ${mouthY + 17} Q${50 + mouthW * 0.4} ${mouthY + 25} 50 ${mouthY + 25} Q${50 - mouthW * 0.4} ${mouthY + 25} ${50 - mouthW * 0.55} ${mouthY + 17} Z`}
          fill={`url(#${ids.tongue})`}
        />
      </g>
    );
  } else if (worried) {
    mouth = <ellipse cx="50" cy={mouthY + 8} rx="5.5" ry="4.8" fill={mouthInside} />;
  } else {
    mouth = (
      <path
        d={`M${50 - mouthW} ${mouthY} Q50 ${mouthY + (happy ? 26 : 19)} ${50 + mouthW} ${mouthY}`}
        fill="none" stroke={mouthInside} strokeWidth="4.2" strokeLinecap="round"
      />
    );
  }

  return (
    <g className="frog-art">
      <defs>
        <Gum id={ids.body} ramp={sp.skin} />
        <radialGradient id={ids.belly} cx="45%" cy="30%" r="75%">
          <stop offset="0%" stopColor={sp.belly.hi} />
          <stop offset="100%" stopColor={sp.belly.mid} />
        </radialGradient>
        <Shine id={ids.shine} />
        <radialGradient id={ids.white} cx="40%" cy="32%" r="72%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="78%" stopColor="#F1F5FA" />
          <stop offset="100%" stopColor="#C9D3E2" />
        </radialGradient>
        <radialGradient id={ids.iris} cx="40%" cy="35%" r="70%">
          <stop offset="0%" stopColor={sp.iris} stopOpacity="0.8" />
          <stop offset="100%" stopColor={sp.iris} />
        </radialGradient>
        <linearGradient id={ids.tongue} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FF8FA8" />
          <stop offset="100%" stopColor="#E0446A" />
        </linearGradient>
        <radialGradient id={ids.cheek} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FF6F91" stopOpacity={cheer ? 0.75 : 0.55} />
          <stop offset="100%" stopColor="#FF6F91" stopOpacity="0" />
        </radialGradient>
        <clipPath id={ids.clip}>
          <ellipse cx="50" cy={h.cy} rx={h.rx} ry={h.ry} />
          <circle cx={L} cy={e.cy} r={e.r} />
          <circle cx={R} cy={e.cy} r={e.r} />
        </clipPath>
      </defs>

      {/* a soft contact shadow under the chin */}
      <ellipse cx="51" cy={bottom - 1} rx={h.rx * 0.8} ry="5" fill="rgba(10,20,30,0.25)" />

      {/* behind-the-head pieces */}
      {sp.horns && (
        <g fill={`url(#${ids.body})`}>
          <path d={`M${L - e.r * 0.2} ${e.cy - e.r * 0.7} L${L - e.r * 0.05} ${e.cy - e.r * 1.45} L${L + e.r * 0.45} ${e.cy - e.r * 0.8} Z`} />
          <path d={`M${R + e.r * 0.2} ${e.cy - e.r * 0.7} L${R + e.r * 0.05} ${e.cy - e.r * 1.45} L${R - e.r * 0.45} ${e.cy - e.r * 0.8} Z`} />
        </g>
      )}

      {/* the body paint: eye domes, then the head over them */}
      <circle cx={L} cy={e.cy} r={e.r} fill={`url(#${ids.body})`} />
      <circle cx={R} cy={e.cy} r={e.r} fill={`url(#${ids.body})`} />
      <ellipse cx="50" cy={h.cy} rx={h.rx} ry={h.ry} fill={`url(#${ids.body})`} />

      {/* the throat — or, on a bullfrog cheering, the inflated sac */}
      <g clipPath={sp.sac && cheer ? undefined : `url(#${ids.clip})`}>
        <ellipse
          cx="50" cy={bottom - h.ry * 0.28}
          rx={h.rx * (sp.sac && cheer ? 0.7 : 0.66)} ry={h.ry * (sp.sac && cheer ? 0.5 : 0.36)}
          fill={`url(#${ids.belly})`}
        />
      </g>

      <Marks sp={sp} clip={ids.clip} />
      {sp.acc.kind === 'cap' && <Cap sp={sp} />}

      {/* speculars: one big soft one on the head, one per dome */}
      <ellipse
        cx={50 - h.rx * 0.42} cy={h.cy - h.ry * 0.45} rx={h.rx * 0.32} ry={h.ry * 0.2}
        fill={`url(#${ids.shine})`} transform={`rotate(-24 ${50 - h.rx * 0.42} ${h.cy - h.ry * 0.45})`}
      />
      <ellipse cx={L - e.r * 0.42} cy={e.cy - e.r * 0.5} rx={e.r * 0.34} ry={e.r * 0.22} fill={`url(#${ids.shine})`} />
      <ellipse cx={R - e.r * 0.42} cy={e.cy - e.r * 0.5} rx={e.r * 0.34} ry={e.r * 0.22} fill={`url(#${ids.shine})`} />

      {cheer ? (
        <g className="frog-eyes-happy" fill="none" stroke={ink} strokeWidth="4.2" strokeLinecap="round">
          <path d={`M${L - white * 0.8} ${e.cy + 3} Q${L} ${e.cy - white} ${L + white * 0.8} ${e.cy + 3}`} />
          <path d={`M${R - white * 0.8} ${e.cy + 3} Q${R} ${e.cy - white} ${R + white * 0.8} ${e.cy + 3}`} />
        </g>
      ) : (
        <g className="frog-eyes">
          {[L, R].map((x) => (
            <g key={x}>
              <circle cx={x} cy={e.cy + 1} r={white} fill={`url(#${ids.white})`} />
              <circle cx={x + px} cy={e.cy + 2 + py} r={iris} fill={`url(#${ids.iris})`} />
              {sp.slit
                ? <ellipse cx={x + px} cy={e.cy + 2 + py} rx={iris * 0.7} ry={iris * 0.32} fill="#15101C" />
                : <circle cx={x + px} cy={e.cy + 2 + py} r={iris * 0.6} fill="#15101C" />}
              {/* two highlights: the big catchlight and a small bounce */}
              <circle cx={x + px - iris * 0.4} cy={e.cy + py - iris * 0.3} r={iris * 0.34} fill="#ffffff" />
              <circle cx={x + px + iris * 0.38} cy={e.cy + 2 + py + iris * 0.42} r={iris * 0.14} fill="#ffffff" opacity="0.85" />
            </g>
          ))}
          {/* upper lids: a sliver of skin over each eye-white gives the face its
              easy-going look; a worried frog's lids fly open */}
          {!worried && [L, R].map((x) => (
            <path
              key={`lid${x}`}
              d={`M${x - white} ${e.cy - white * 0.15} Q${x} ${e.cy - white * 1.15} ${x + white} ${e.cy - white * 0.15} Q${x} ${e.cy - white * 0.72} ${x - white} ${e.cy - white * 0.15} Z`}
              fill={sp.skin.mid} opacity="0.9"
            />
          ))}
        </g>
      )}

      {worried && (
        <g stroke={ink} strokeWidth="3" strokeLinecap="round">
          <path d={`M${L - e.r * 0.7} ${e.cy - e.r * 1.05} L${L + e.r * 0.5} ${e.cy - e.r * 0.72}`} />
          <path d={`M${R + e.r * 0.7} ${e.cy - e.r * 1.05} L${R - e.r * 0.5} ${e.cy - e.r * 0.72}`} />
        </g>
      )}

      <circle cx={50 - h.rx * 0.62} cy={h.cy + h.ry * 0.12} r={h.rx * 0.22} fill={`url(#${ids.cheek})`} />
      <circle cx={50 + h.rx * 0.62} cy={h.cy + h.ry * 0.12} r={h.rx * 0.22} fill={`url(#${ids.cheek})`} />
      <circle cx="45" cy={h.cy - h.ry * 0.18} r="2.2" fill={ink} opacity="0.75" />
      <circle cx="55" cy={h.cy - h.ry * 0.18} r="2.2" fill={ink} opacity="0.75" />
      {mouth}

      <Accessory sp={sp} uid={uid} />
    </g>
  );
}

/** Markings, painted inside the silhouette (clipped to head and domes). */
function Marks({ sp, clip }) {
  const { kind, color } = sp.marks;
  if (kind === 'none') return null;
  const h = sp.head;
  const at = (fx, fy) => [50 + fx * h.rx, h.cy + fy * h.ry];
  let shapes = [];
  if (kind === 'spots') {
    shapes = [[-0.62, -0.3, 6], [0.58, -0.38, 5], [-0.2, 0.5, 4.5], [0.4, 0.42, 5.5], [0.82, 0.1, 3.6], [-0.86, 0.15, 3.4]]
      .map(([x, y, r], i) => { const [cx, cy] = at(x, y); return <ellipse key={i} cx={cx} cy={cy} rx={r} ry={r * 0.82} />; });
  } else if (kind === 'blotches') {
    shapes = [[-0.66, -0.25, 8, 5], [0.62, -0.32, 7, 4.5], [-0.1, -0.62, 6, 3.6], [0.76, 0.28, 5, 6], [-0.8, 0.3, 4.6, 5.4]]
      .map(([x, y, rx, ry], i) => {
        const [cx, cy] = at(x, y);
        return <ellipse key={i} cx={cx} cy={cy} rx={rx} ry={ry} transform={`rotate(${i * 37} ${cx} ${cy})`} />;
      });
  } else if (kind === 'freckles') {
    shapes = [[-0.52, 0.02], [-0.44, 0.16], [-0.6, 0.18], [0.52, 0.02], [0.44, 0.16], [0.6, 0.18]]
      .map(([x, y], i) => { const [cx, cy] = at(x, y); return <circle key={i} cx={cx} cy={cy} r="1.6" />; });
  } else if (kind === 'mask') {
    // a mantella's dark flanks: a thin band behind each eye, down the side
    shapes = [
      <ellipse key="l" cx={50 - h.rx * 0.98} cy={h.cy - h.ry * 0.05} rx={h.rx * 0.18} ry={h.ry * 0.5} />,
      <ellipse key="r" cx={50 + h.rx * 0.98} cy={h.cy - h.ry * 0.05} rx={h.rx * 0.18} ry={h.ry * 0.5} />,
    ];
  } else if (kind === 'dots') {
    shapes = [[-0.5, -0.4], [0.3, -0.55], [0.62, -0.2], [-0.72, 0.05], [0.1, -0.3], [-0.25, -0.7]]
      .map(([x, y], i) => { const [cx, cy] = at(x, y); return <circle key={i} cx={cx} cy={cy} r="1.9" />; });
  }
  return <g clipPath={`url(#${clip})`} fill={color} opacity={kind === 'mask' ? 0.92 : 0.8}>{shapes}</g>;
}

/** A small cap perched on the crown between the eye domes (Boris). */
function Cap({ sp }) {
  const { color, color2 } = sp.acc;
  const y = sp.head.cy - sp.head.ry + 4;   // the crown line
  return (
    <g>
      <path d={`M35 ${y + 4} Q50 ${y - 20} 65 ${y + 4} Q50 ${y + 1} 35 ${y + 4} Z`} fill={color} />
      <path d={`M56 ${y + 3} Q66 ${y + 1} 74 ${y + 6} Q64 ${y + 8} 56 ${y + 6} Z`} fill={color} />
      <path d={`M40 ${y - 2} Q47 ${y - 13} 55 ${y - 10}`} fill="none" stroke={color2} strokeWidth="3" strokeLinecap="round" opacity="0.75" />
      <circle cx="50" cy={y - 15} r="2.8" fill={color2} />
    </g>
  );
}

/** The species' one clothing accent, drawn over the face. */
function Accessory({ sp, uid }) {
  const { kind, color, color2, stars } = sp.acc;
  const h = sp.head;
  const bottom = h.cy + h.ry;
  if (kind === 'neckerchief' || kind === 'scarf') {
    const g = `ac-${uid}`;
    return (
      <g>
        <defs>
          <linearGradient id={g} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color2} />
            <stop offset="100%" stopColor={color} />
          </linearGradient>
        </defs>
        {kind === 'neckerchief' ? (
          <>
            <path d={`M33 ${bottom - 7} Q50 ${bottom + 1} 67 ${bottom - 7} L50 ${Math.min(100, bottom + 6)} Z`} fill={`url(#${g})`} />
            <circle cx="50" cy={bottom - 4} r="4" fill={color} />
          </>
        ) : (
          <>
            <path d={`M28 ${bottom - 8} Q50 ${bottom + 2} 72 ${bottom - 8} L72 ${bottom - 2} Q50 ${bottom + 8} 28 ${bottom - 2} Z`} fill={`url(#${g})`} />
            <path d={`M62 ${bottom - 2} L68 ${Math.min(100, bottom + 4)} L60 ${Math.min(100, bottom + 4)} Z`} fill={color} />
            {stars && [[38, bottom - 3], [50, bottom - 1], [62, bottom - 3]].map(([x, y]) => (
              <circle key={x} cx={x} cy={y} r="1.4" fill={color2} />
            ))}
          </>
        )}
      </g>
    );
  }
  if (kind === 'headband') {
    const y = h.cy - h.ry * 0.62;
    return (
      <g>
        <path d={`M${50 - h.rx * 0.86} ${y + 5} Q50 ${y - 3} ${50 + h.rx * 0.86} ${y + 5} L${50 + h.rx * 0.9} ${y + 11} Q50 ${y + 3} ${50 - h.rx * 0.9} ${y + 11} Z`} fill={color} />
        <path d={`M${50 - h.rx * 0.7} ${y + 6.5} Q50 ${y + 0.5} ${50 + h.rx * 0.7} ${y + 6.5}`} fill="none" stroke={color2} strokeWidth="1.6" opacity="0.9" />
      </g>
    );
  }
  if (kind === 'flower') {
    const cx = 50 + sp.eye.dx + sp.eye.r * 0.75;
    const cy = sp.eye.cy - sp.eye.r * 0.75;
    return (
      <g>
        {[0, 72, 144, 216, 288].map((a) => (
          <ellipse key={a} cx={cx} cy={cy - 5} rx="3.4" ry="5.4" fill={color} transform={`rotate(${a} ${cx} ${cy})`} />
        ))}
        <circle cx={cx} cy={cy} r="3.2" fill={color2} />
        <circle cx={cx - 1} cy={cy - 1} r="1.1" fill="#fff" opacity="0.8" />
      </g>
    );
  }
  if (kind === 'bandana') {
    const y = h.cy - h.ry * 0.7;
    return (
      <g>
        <path d={`M${50 - h.rx * 0.8} ${y + 6} Q50 ${y - 6} ${50 + h.rx * 0.8} ${y + 6} L${50 + h.rx * 0.84} ${y + 12} Q50 ${y + 1} ${50 - h.rx * 0.84} ${y + 12} Z`} fill={color} />
        <path d={`M${50 + h.rx * 0.8} ${y + 8} l9 -3 l-2 7 Z`} fill={color} />
        <path d={`M${50 + h.rx * 0.8} ${y + 9} l8 5 l-7 3 Z`} fill={color} />
        {[-0.4, 0, 0.4].map((f) => <circle key={f} cx={50 + f * h.rx} cy={y + 5 + Math.abs(f) * 3} r="1.3" fill={color2} />)}
      </g>
    );
  }
  return null;
}

/**
 * The frog celebrating a solved pond — ON ITS OWN PAD, with a drum.
 *
 * The old finale walked the frog pad-by-pad to the flower, which spent two or
 * three seconds re-showing a route the player had just finished building and
 * left the start pad empty. This one plays where the frog already is: it keeps
 * the cheering face, adds two paws, and puts a hand drum under them.
 *
 * Composed as two stacked svgs on one 100-unit box rather than one drawing, so
 * the face can stay the single `Frog` everything else uses. The kit is behind:
 * that is what runs the arms out from BEHIND the head, so no shoulder joint
 * ever has to be drawn.
 */
export function FrogDrummer({ className = '' }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const skin = `drumskin-${uid}`;
  // side, shoulder x, paw x, which way the elbow bows out
  const arms = [['l', 36, 40, -1], ['r', 64, 60, 1]];

  return (
    <div className={`drummer ${className}`} aria-hidden="true">
      <svg viewBox="0 0 100 100" className="drummer__kit">
        <defs>
          <radialGradient id={skin} cx="40%" cy="30%" r="76%">
            <stop offset="0%" stopColor="#FFFCF2" />
            <stop offset="100%" stopColor="var(--drum-skin)" />
          </radialGradient>
        </defs>

        {/* the beat made visible — a pair of arcs thrown off each side on every hit */}
        {[['l', -1], ['r', 1]].map(([side, dir]) => (
          <g
            key={side}
            className={`drummer__beat drummer__beat--${side}`}
            fill="none" stroke="var(--drum-hoop)" strokeWidth="3" strokeLinecap="round"
          >
            <path d={`M${50 + dir * 28} 69 q${dir * 6} 5 0 10`} />
            <path d={`M${50 + dir * 35} 65 q${dir * 9} 9 0 18`} />
          </g>
        ))}

        {/* the shell, tapering in toward the base like a hand drum */}
        <path
          className="drummer__shell"
          d="M26 74 L29 87 C29 94 71 94 71 87 L74 74 C74 84.5 26 84.5 26 74 Z"
          fill="var(--drum)" stroke="var(--drum-ink)" strokeWidth="3" strokeLinejoin="round"
        />
        {/* the lacing holding the head on */}
        <g stroke="var(--drum-hoop)" strokeWidth="2" strokeLinecap="round" opacity="0.7">
          <path d="M32 80 L34 90" />
          <path d="M43 83 L44 92" />
          <path d="M57 83 L56 92" />
          <path d="M68 80 L66 90" />
        </g>
        {/* the head, and the gold hoop clamping it down */}
        <g className="drummer__head">
          <ellipse cx="50" cy="74" rx="24" ry="8.5" fill={`url(#${skin})`} stroke="var(--drum-ink)" strokeWidth="3" />
          <ellipse cx="50" cy="74" rx="24" ry="8.5" fill="none" stroke="var(--drum-hoop)" strokeWidth="1.8" />
          <ellipse cx="42" cy="71.8" rx="6.2" ry="2.2" fill="#ffffff" opacity="0.6" transform="rotate(-9 42 71.8)" />
        </g>

        {/* the paws. Each arm is one path stroked twice — a fat ink pass then a
            thinner lime pass over it — the same trick FrogHero's limbs use. */}
        {arms.map(([side, sx, px, dir]) => {
          const d = `M${sx} 48 C${sx + dir * 8} 58 ${px + dir * 9} 66 ${px} 71`;
          return (
            <g key={side} className={`drummer__arm drummer__arm--${side}`}>
              <path d={d} fill="none" stroke="var(--frog-ink)" strokeWidth="11" strokeLinecap="round" />
              <path d={d} fill="none" stroke="var(--frog)" strokeWidth="6" strokeLinecap="round" />
              <ellipse
                cx={px} cy="71" rx="7.4" ry="6" fill="var(--frog)"
                stroke="var(--frog-ink)" strokeWidth="3"
                transform={`rotate(${dir * 22} ${px} 71)`}
              />
            </g>
          );
        })}
      </svg>

      {/* the same cheering face the board already knows, stacked over the kit */}
      <Frog className="drummer__frog" mood="cheer" />
    </div>
  );
}

/**
 * The pond's lotus. `open={false}` draws it as a closed bud cupped in its sepals.
 * Gummy like everything else: each petal is its own pink ramp lit from the
 * top-left, the rim is the petal's own deepest pink, and the heart is a glossy
 * gold bead. There is ONE flower drawing, used for the goal everywhere.
 */
const PETAL = { hi: '#FFE3EE', top: '#FF9FC3', mid: '#FF5C98', shadow: '#D6286E', rim: '#8E0F45' };
const SEPAL = { hi: '#D9FF9E', top: '#8FE04A', mid: '#3FB024', shadow: '#1E7A14', rim: '#0E4A0C' };
const BEAD = { hi: '#FFFBD0', top: '#FFE45C', mid: '#FFC21A', shadow: '#E08A00', rim: '#9A5200' };

export function Bloom({ className = '', open = true }) {
  const uid = uidOf(useId());
  const petal = `bp-${uid}`;
  const sepal = `bs-${uid}`;
  const bead = `bb-${uid}`;
  const shine = `bh-${uid}`;
  if (!open) {
    return (
      <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
        <defs>
          <Gum id={petal} ramp={PETAL} />
          <Gum id={sepal} ramp={SEPAL} />
          <Shine id={shine} />
        </defs>
        <g className="bloom-art bloom-art--bud">
          <path d="M50 12 C63 26 68 42 63 55 C58 66 42 66 37 55 C32 42 37 26 50 12 Z" fill={`url(#${petal})`} />
          <path d="M50 88 C32 80 27 60 32 44 C39 52 45 55 50 55 C55 55 61 52 68 44 C73 60 68 80 50 88 Z" fill={`url(#${sepal})`} />
          <ellipse cx="44" cy="30" rx="5" ry="10" fill={`url(#${shine})`} transform="rotate(-14 44 30)" />
        </g>
      </svg>
    );
  }

  const outer = [0, 45, 90, 135, 180, 225, 270, 315];
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <defs>
        <Gum id={petal} ramp={PETAL} cx="40%" cy="20%" r="90%" />
        <Gum id={bead} ramp={BEAD} />
        <Shine id={shine} />
      </defs>
      <g className="bloom-art">
        {outer.map((a) => (
          <ellipse key={a} cx="50" cy="26" rx="11" ry="21" fill={`url(#${petal})`} transform={`rotate(${a} 50 50)`} />
        ))}
        <circle cx="50" cy="50" r="14" fill={`url(#${bead})`} />
        <ellipse cx="45" cy="44.5" rx="5" ry="3.4" fill={`url(#${shine})`} />
      </g>
    </svg>
  );
}

/**
 * The frog in full, for the moment it has earned one: the pond-cleared screen.
 * Same rig as the board's face (scaled up onto a 200-box), plus a torso, a
 * belly, and limbs that can take a pose — so every species celebrates in its
 * own paint, markings and accessory.
 *
 *   leap  — legs tucked, arms swept back, mid-jump off the last lilypad
 *   cheer — landed, legs planted, arms thrown up in a V
 *
 * Limbs are gummy tubes: a rim-coloured pass, a body pass nudged up-left, and a
 * thin highlight — volume without an outline.
 */
export function FrogHero({ className = '', pose = 'cheer', species }) {
  const sp = useSpecies(species);
  const uid = uidOf(useId());
  const body = `hb-${uid}`;
  const belly = `hl-${uid}`;
  const shine = `hs-${uid}`;
  const leap = pose === 'leap';

  const arms = leap
    ? ['M66 128 C46 134 32 144 25 156', 'M134 128 C154 134 168 144 175 156']
    : ['M68 124 C52 104 42 72 34 50', 'M132 124 C148 104 158 72 166 50'];
  const hands = leap ? [[23, 160], [177, 160]] : [[31, 44], [169, 44]];
  const legs = leap
    ? ['M82 166 C68 178 70 188 82 186', 'M118 166 C132 178 130 188 118 186']
    : ['M80 160 C56 164 42 178 49 191', 'M120 160 C144 164 158 178 151 191'];
  const feet = leap ? [[86, 184], [114, 184]] : [[48, 193], [152, 193]];

  const tube = (d, i) => (
    <g key={i}>
      <path d={d} stroke={sp.skin.rim} strokeWidth="18" />
      <path d={d} stroke={sp.skin.mid} strokeWidth="13" transform="translate(-1 -1.5)" />
      <path d={d} stroke={sp.skin.hi} strokeWidth="3.5" opacity="0.5" transform="translate(-3 -3.5)" />
    </g>
  );
  const paw = ([x, y], i, r) => (
    <ellipse key={i} cx={x} cy={y} rx={r * 1.05} ry={r * 0.86} fill={`url(#${body})`} />
  );

  return (
    <svg viewBox="0 0 200 210" className={`froghero froghero--${pose} ${className}`} aria-hidden="true">
      <defs>
        <Gum id={body} ramp={sp.skin} />
        <radialGradient id={belly} cx="45%" cy="30%" r="75%">
          <stop offset="0%" stopColor={sp.belly.hi} />
          <stop offset="100%" stopColor={sp.belly.mid} />
        </radialGradient>
        <Shine id={shine} />
      </defs>

      <ellipse cx="100" cy="200" rx="58" ry="8" fill="rgba(10,20,30,0.22)" />

      <g className="froghero__limbs" fill="none" strokeLinecap="round">
        {[...arms, ...legs].map(tube)}
        {legs.map((_, i) => paw(feet[i], `f${i}`, 14))}
        {arms.map((_, i) => paw(hands[i], `h${i}`, 13))}
      </g>

      <g className="froghero__body">
        <ellipse cx="100" cy="140" rx="44" ry="42" fill={`url(#${body})`} />
        <ellipse cx="100" cy="148" rx="28" ry="29" fill={`url(#${belly})`} />
        <ellipse cx="80" cy="118" rx="12" ry="7" fill={`url(#${shine})`} transform="rotate(-24 80 118)" />
        {/* the board's own face rig, scaled up and seated on the torso */}
        <g transform="translate(37.5 4) scale(1.25)">
          <FrogFace mood={leap ? 'happy' : 'cheer'} sp={sp} uid={`${uid}h`} />
        </g>
      </g>
    </svg>
  );
}

/**
 * The dragonfly that delivers Reveal a Hop — drawn from ABOVE, because that is
 * how the player sees the pond, and because the top-down silhouette is the one
 * that reads as a dragonfly and nothing else: two huge compound eyes, a long
 * banded abdomen, and four separate wings held out to the sides.
 *
 * Four is the whole point. A fly gets two, so two wings would have kept the 🪰
 * it replaces. The pairs are drawn and animated separately — forewings swept
 * up, hindwings swept back — and they beat out of phase, which is what real
 * dragonflies do and what stops the flap reading as a bird's.
 *
 * The wings carry no transform attribute of their own: their placement AND their
 * beat both live in the `dfly-wing--*` keyframes (styles.css), so the pivot is
 * the wing root without depending on transform-box. Change a root here and you
 * change it there.
 *
 * `flying` speeds the beat to a blur for the delivery flight; at rest it is a
 * slow shimmer. `halo` adds the white silhouette that keeps it legible crossing
 * saturated tiles, the same trick the frog's face uses.
 */
export function Dragonfly({ className = '', flying = false, halo = false }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const body = `dfly-${uid}`;
  const wingGrad = `dflyw-${uid}`;

  const FORE = 'M0 0 C9 -6 26 -8.5 37 -4.5 C40.5 -2.5 40.5 2.5 37 4.5 C26 8.5 9 6 0 0 Z';
  const HIND = 'M0 0 C8 -6.5 23 -9 33 -5 C36 -3 36 3 33 5 C23 9 8 6.5 0 0 Z';
  // membrane veins, in each wing's own space (root at 0,0, tip out along +x)
  const foreVeins = ['M1 -0.9 C10 -5.6 25 -7.4 36 -3.8', 'M8 -3.4 L9.2 3.5',
    'M15 -5 L16.6 4.8', 'M22 -6 L24 5.4', 'M29 -5.5 L31 4.4'];
  const hindVeins = ['M1 -1 C9 -6 22 -7.9 32 -4.2', 'M7 -3.8 L8.2 3.8',
    'M14 -5.4 L15.6 5.2', 'M21 -6.2 L23 5.4'];

  const wing = (kind, cls) => (
    <g className={`dfly-wing ${cls}`} key={cls}>
      <path
        d={kind === 'fore' ? FORE : HIND}
        fill={`url(#${wingGrad})`}
        stroke="var(--dfly-wing-line)"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <g fill="none" stroke="var(--dfly-wing-line)" strokeWidth="0.85" strokeLinecap="round" opacity="0.85">
        {(kind === 'fore' ? foreVeins : hindVeins).map((d, i) => <path key={i} d={d} />)}
      </g>
      {/* the pterostigma — the dark cell near the leading edge of a real wing */}
      {kind === 'fore' && (
        <ellipse cx="31.5" cy="-4.1" rx="3.1" ry="1.4" fill="var(--dfly-dark)" opacity="0.55" />
      )}
    </g>
  );

  // the abdomen's taper, and the segment bands laid across it
  const bands = [[46, 5.3], [53.5, 5.1], [61, 4.7], [68.5, 4.2], [76, 3.5]];

  return (
    <svg
      viewBox="0 0 100 100"
      className={`dfly${flying ? ' dfly--flying' : ''} ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={body} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="var(--dfly-top)" />
          <stop offset="45%" stopColor="var(--dfly)" />
          <stop offset="100%" stopColor="var(--dfly-dark)" />
        </linearGradient>
        <linearGradient id={wingGrad} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="var(--dfly-wing-in)" />
          <stop offset="100%" stopColor="var(--dfly-wing)" />
        </linearGradient>
      </defs>

      {halo && (
        <g fill="none" stroke="var(--halo)" strokeWidth="5.5" strokeLinejoin="round" strokeLinecap="round">
          <path d="M50 36 C55.5 36 56.5 44 55.5 54 C54.8 64 54.2 76 53.4 84 C53 89 51.6 92 50 92 C48.4 92 47 89 46.6 84 C45.8 76 45.2 64 44.5 54 C43.5 44 44.5 36 50 36 Z" />
          <ellipse cx="50" cy="30" rx="9" ry="10.5" />
          <circle cx="44.6" cy="14.4" r="6.4" />
          <circle cx="55.4" cy="14.4" r="6.4" />
        </g>
      )}

      {/* wings sit behind the body, forewings above the hind pair */}
      {wing('hind', 'dfly-wing--hl')}
      {wing('hind', 'dfly-wing--hr')}
      {wing('fore', 'dfly-wing--fl')}
      {wing('fore', 'dfly-wing--fr')}

      <g className="dfly-body">
        {/* legs, tucked forward under the thorax the way a perched one holds them */}
        <g fill="none" stroke="var(--dfly-ink)" strokeWidth="1.6" strokeLinecap="round" opacity="0.75">
          <path d="M43 26 L36 22" />
          <path d="M42.5 31 L35.5 30" />
          <path d="M57 26 L64 22" />
          <path d="M57.5 31 L64.5 30" />
        </g>
        {/* the long banded abdomen */}
        <path
          d="M50 36 C55.5 36 56.5 44 55.5 54 C54.8 64 54.2 76 53.4 84 C53 89 51.6 92 50 92 C48.4 92 47 89 46.6 84 C45.8 76 45.2 64 44.5 54 C43.5 44 44.5 36 50 36 Z"
          fill={`url(#${body})`} stroke="var(--dfly-ink)" strokeWidth="2.2" strokeLinejoin="round"
        />
        <g stroke="var(--dfly-ink)" strokeWidth="1.5" strokeLinecap="round" opacity="0.5">
          {bands.map(([y, w]) => <line key={y} x1={50 - w} y1={y} x2={50 + w} y2={y} />)}
        </g>
        {/* thorax, then the head over it */}
        <ellipse cx="50" cy="30" rx="9" ry="10.5" fill={`url(#${body})`} stroke="var(--dfly-ink)" strokeWidth="2.2" />
        <ellipse cx="46.6" cy="26.5" rx="2.6" ry="4.4" fill="#ffffff" opacity="0.28" transform="rotate(-14 46.6 26.5)" />
        <ellipse cx="50" cy="17" rx="7.6" ry="6.4" fill="var(--dfly-dark)" stroke="var(--dfly-ink)" strokeWidth="2" />
        {/* the compound eyes — oversized, the way a dragonfly's actually are */}
        <circle cx="44.6" cy="14.4" r="6.4" fill="var(--dfly-eye)" stroke="var(--dfly-ink)" strokeWidth="2" />
        <circle cx="55.4" cy="14.4" r="6.4" fill="var(--dfly-eye)" stroke="var(--dfly-ink)" strokeWidth="2" />
        <circle cx="42.6" cy="12.4" r="1.9" fill="#ffffff" opacity="0.9" />
        <circle cx="53.4" cy="12.4" r="1.9" fill="#ffffff" opacity="0.9" />
      </g>
    </svg>
  );
}

/**
 * Second Chance, drawn: a shield with two frog hands gripping the top rim.
 *
 * The hands are the whole point. The board's frog is a FACE — no body, no arms —
 * so a shield floating over it reads as a sticker, not as something the frog is
 * holding. Two little green fists curled over the rim are enough to sell it, and
 * they are drawn ON the shield rather than on the frog, so the same piece works
 * in the tray, the tutorial badge and the pause sheet without the frog present.
 */
export function FrogShield({ className = '' }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const g = `shield-${uid}`;
  const hand = (x, flip) => (
    <g transform={`translate(${x} 25) scale(${flip ? -1 : 1} 1)`}>
      {/* a curled fist hooked over the rim */}
      <path
        d="M0 0 C-9 -1 -14 4 -13.5 10 C-13 16 -7 19 0 18 Z"
        fill="var(--frog)" stroke="var(--frog-ink)" strokeWidth="3.4" strokeLinejoin="round"
      />
      <path d="M-9 5 L-2 5 M-9 11 L-2 11" stroke="var(--frog-dark)" strokeWidth="2.2" strokeLinecap="round" />
    </g>
  );

  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={g} x1="20%" y1="8%" x2="82%" y2="94%">
          <stop offset="0%" stopColor="#CDEBFF" />
          <stop offset="48%" stopColor="#8CC9F0" />
          <stop offset="100%" stopColor="#4E9AD2" />
        </linearGradient>
      </defs>

      {/* the shield body — a heater shield, wide at the shoulders, to a point */}
      <path
        d="M50 12 L84 22 C84 54 69 80 50 90 C31 80 16 54 16 22 Z"
        fill={`url(#${g})`}
        stroke="#255F8C"
        strokeWidth="5"
        strokeLinejoin="round"
      />
      {/* a lilypad emblem, so the shield belongs to this pond and not to a
          generic fantasy game */}
      <path
        d="M44 40 A11 11 0 1 0 56 40 L50 47 Z"
        fill="var(--frog)" stroke="var(--frog-ink)" strokeWidth="2.6" strokeLinejoin="round"
      />
      {/* one sheen down the left shoulder */}
      <path d="M31 26 L40 28 C38 48 40 62 47 74 L38 70 C31 56 30 40 31 26 Z" fill="#ffffff" opacity="0.28" />

      {hand(22, false)}
      {hand(78, true)}
    </svg>
  );
}

/* Power-ups and daily rewards carry an emoji by default and an `art` key when a
   drawn piece stands in for it. One component so the tray, the tutorial badge,
   the pause sheet, the win card and the streak strip all pick it up together —
   an icon that only changed in the tray would read as a different power-up. */
const POWER_ART = { dragonfly: Dragonfly, frogshield: FrogShield };

export function PowerIcon({ art = null, icon = '', className = 'puart' }) {
  const Piece = art ? POWER_ART[art] : null;
  return Piece ? <Piece className={className} /> : <>{icon}</>;
}

/**
 * A grade star, drawn rather than typed. The ★ glyph is fine at 14px in a list
 * and falls apart blown up to 60 on a celebration screen — it renders as
 * whatever the device's font feels like, with no rim, no gradient, and no way to
 * light it. This one is the same shape everywhere and can carry gold.
 *
 * `earned={false}` keeps the shape and drops the metal: still clearly a slot,
 * clearly not filled.
 */
export function Star({ className = '', earned = true }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const g = `star-${uid}`;
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 47 : 20.5;
    const a = ((-90 + i * 36) * Math.PI) / 180;
    pts.push(`${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`);
  }
  const d = `M${pts.join(' L')} Z`;
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={g} x1="20%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stopColor="#FFE9A3" />
          <stop offset="42%" stopColor="#FFC53D" />
          <stop offset="100%" stopColor="#E79A08" />
        </linearGradient>
      </defs>
      {earned ? (
        <>
          <path d={d} fill={`url(#${g})`} stroke="#A86A05" strokeWidth="4.5" strokeLinejoin="round" />
          {/* one specular sweep across the upper left, so it reads as metal */}
          <path
            d="M50 9 L58 34 L44 40 Z"
            fill="#ffffff" opacity="0.55"
          />
        </>
      ) : (
        <path
          d={d}
          fill="rgba(255,255,255,0.34)"
          stroke="rgba(255,255,255,0.75)"
          strokeWidth="4.5"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

export function XMark({ className = '' }) {
  // two strokes with a class so the board can animate them being DRAWN on
  // (stroke-dash reveal); each line's geometric length is 52*sqrt(2) ≈ 74.
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <g stroke="currentColor" strokeWidth="13" strokeLinecap="round">
        <line className="xstroke" x1="24" y1="24" x2="76" y2="76" />
        <line className="xstroke" x1="76" y1="24" x2="24" y2="76" />
      </g>
    </svg>
  );
}

// a guiding hand/tap pointer. the fingertip is near the top so the cursor can
// be anchored with its tip on the cell it is pointing at.
export function Hand({ className = '', style }) {
  return (
    <svg viewBox="0 0 100 120" className={className} style={style} aria-hidden="true">
      <g transform="translate(3,4)">
        {/* solid shadow twin, offset down-right */}
        <g transform="translate(2.5,3)" fill="#2f4a44" opacity="0.28">
          <path d="M32 6 q7 0 7 12 v26 l14 3 q10 2 10 13 v14 q0 24 -24 24 h-8 q-16 0 -24 -16 l-9 -18 q-4 -8 4 -11 q7 -2 11 4 l4 6 v-45 q0 -12 8 -12 z" />
        </g>
        <path
          d="M32 6 q7 0 7 12 v26 l14 3 q10 2 10 13 v14 q0 24 -24 24 h-8 q-16 0 -24 -16 l-9 -18 q-4 -8 4 -11 q7 -2 11 4 l4 6 v-45 q0 -12 8 -12 z"
          fill="#fdf6ec"
          stroke="#2f4a44"
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
        {/* finger seams */}
        <g fill="none" stroke="#c9b79c" strokeWidth="2.5" strokeLinecap="round">
          <path d="M39 47 v18" />
          <path d="M50 50 v16" />
          <path d="M60 55 v12" />
        </g>
      </g>
    </svg>
  );
}

export function Reeds({ className = '' }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <g fill="none" stroke="var(--pad-dark)" strokeWidth="5" strokeLinecap="round">
        <path d="M30 92 q-4 -34 6 -54" />
        <path d="M50 92 q2 -40 -2 -62" />
        <path d="M70 92 q6 -30 -2 -50" />
      </g>
      <ellipse cx="36" cy="34" rx="6" ry="12" fill="var(--frame-warm-1)" />
      <ellipse cx="48" cy="26" rx="6" ry="12" fill="var(--frame-warm-2)" />
    </svg>
  );
}

/* ------------------------------------------------------------ UI icons
   Small pieces of chrome, drawn in the same gummy style as the cast. */

/** A life: a glossy red heart, or an empty slot when spent. */
export function Heart({ className = '', full = true }) {
  const uid = uidOf(useId());
  const g = `ht-${uid}`;
  const sh = `hs-${uid}`;
  const d = 'M50 86 C22 66 8 50 8 33 C8 19 19 9 32 9 C40 9 46 13 50 20 C54 13 60 9 68 9 C81 9 92 19 92 33 C92 50 78 66 50 86 Z';
  return (
    <svg viewBox="0 0 100 95" className={className} aria-hidden="true">
      <defs>
        <Gum id={g} ramp={{ hi: '#FFB3BC', top: '#FF5A6E', mid: '#F0213F', shadow: '#B30B26', rim: '#6E0315' }} cx="34%" cy="26%" r="80%" />
        <Shine id={sh} />
      </defs>
      {full ? (
        <>
          <path d={d} fill={`url(#${g})`} />
          <ellipse cx="30" cy="28" rx="13" ry="8" fill={`url(#${sh})`} transform="rotate(-30 30 28)" />
        </>
      ) : (
        <path d={d} fill="rgba(120,60,70,0.18)" />
      )}
    </svg>
  );
}

/** The back arrow on Meowdoku's round header button. */
export function BackArrow({ className = '' }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <path d="M62 22 L32 50 L62 78" fill="none" stroke="currentColor" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M34 50 H80" fill="none" stroke="currentColor" strokeWidth="12" strokeLinecap="round" />
    </svg>
  );
}

/** The settings gear on Meowdoku's round header button. */
export function Gear({ className = '' }) {
  const teeth = [];
  for (let i = 0; i < 8; i++) teeth.push(<rect key={i} x="42" y="6" width="16" height="22" rx="5" transform={`rotate(${i * 45} 50 50)`} />);
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <g fill="currentColor">
        {teeth}
        <circle cx="50" cy="50" r="31" />
      </g>
      <circle cx="50" cy="50" r="13" fill="#ffffff" />
    </svg>
  );
}
