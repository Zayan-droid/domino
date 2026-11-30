/* The pond cast, drawn in the house style (ART_DIRECTION.md): soft-3D "gummy"
   paint, one light from the top-left, and NO ink outlines — a silhouette comes
   from a darker rim of its own hue. All inline SVG on a 0 0 100 100 box so every
   piece scales with its cell. Gradients get per-instance ids (useId) so many
   pads can render without id collisions. The frog itself is painted art (see
   the frogs section below). */

import { useEffect, useId, useState } from 'react';
import LILY_ART from './assets/lily/pad.webp';
import LILY_SHADOW_ART from './assets/lily/pad-shadow.webp';
import BUD_ART from './assets/lily/bud.webp';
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

/* The lily pad is painted art now (assets/lily/pad.webp), not a drawing: one
   render, cut off its background by tools/cast/cut-art.mjs and framed with the
   margin the drawn pad had, so it sits in every tile at the same size. Notch at
   12 o'clock, like the old one — the bloom and the lock dot are placed for it.
   Its shadow comes from CSS (.lilypad), so it sits on any tile, the water or
   the map alike — except on the board (`baked`), where dozens of pads each
   carrying a drop-shadow filter is what a cheap phone repaints on every move.
   There the same shadow is painted into the picture (pad-shadow.webp, made by
   tools/cast/bake-shadow.mjs) and the filter is off. */
export function Lilypad({ className = '', baked = false }) {
  return (
    <img
      src={baked ? LILY_SHADOW_ART : LILY_ART}
      className={`lilypad${baked ? ' lilypad--baked' : ''} ${className}`}
      alt=""
      aria-hidden="true"
      draggable="false"
    />
  );
}

/* ------------------------------------------------------------------ frogs */

/* The frog is painted art, not drawing: every species has renders of its own
   (tools/cast/<id>/), cut and placed by tools/cast/paint-cast.mjs. Faces (the
   board and every small frog) come in six moods; the waving full-body render is
   for Customize (and Home, when its backdrop has empty pads); the poses are
   the win screen's leap and cheer and the two beats of the board's drum. */
const FACE_ART = import.meta.glob('./assets/faces/*.webp', { eager: true, import: 'default' });
const HERO_ART = import.meta.glob('./assets/cast/hero-*.webp', { eager: true, import: 'default' });
const POSE_ART = import.meta.glob('./assets/poses/*.webp', { eager: true, import: 'default' });
const MOSSKIP_ART = import.meta.glob('./assets/mosskip/*.webp', { eager: true, import: 'default' });
const mosskipArt = (state) => MOSSKIP_ART[`./assets/mosskip/mosskip-${state}.webp`];
// Keep the starter's saved id so existing players get the new artwork too.
export const faceArt = (id, mood) => id === 'classic'
  ? mosskipArt(mood) || mosskipArt('idle')
  : FACE_ART[`./assets/faces/${id}-${mood}.webp`] || FACE_ART[`./assets/faces/classic-${mood}.webp`];
export const heroArt = (id) => id === 'classic' ? mosskipArt('hero') : HERO_ART[`./assets/cast/hero-${id}.webp`] || HERO_ART['./assets/cast/hero-classic.webp'];
// Mosskip's win-screen leap and cheer are bigger renders on a canvas of their
// own (pose-*); his drum beats are board frames, on the pad.
const poseArt = (id, pose) => id === 'classic'
  ? mosskipArt(pose === 'leap' || pose === 'cheer' ? `pose-${pose}` : pose) || mosskipArt('pose-cheer')
  : POSE_ART[`./assets/poses/${id}-${pose}.webp`] || POSE_ART[`./assets/poses/classic-${pose}.webp`];

/* Which way Mosskip looks, from his cell toward another: one of his eight
   painted directions, rows growing down the screen. null for his own cell. */
const GAZES = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];
export function gazeDir(dr, dc) {
  if (!dr && !dc) return null;
  return GAZES[(Math.round(Math.atan2(dr, dc) / (Math.PI / 4)) + 8) % 8];
}

/** The equipped species, unless one is passed in (the shop previews others). */
function useSpecies(sp) {
  if (sp) return typeof sp === 'string' ? speciesById(sp) : sp;
  return speciesById(getSkin());
}

/**
 * A frog FACE that fills its cell, for whichever species is equipped — and it
 * REACTS. `mood` picks the face, and the CSS animates off the `frog--<mood>`
 * class:
 *   idle    — resting grin, gentle bob, occasional blink
 *   look    — eyes glance up toward the pond (anticipation)
 *   happy   — a quick hop and a bigger grin (a patch locked in)
 *   cheer   — squeezed-shut happy eyes, open beaming mouth (a win)
 *   worried — brows up, wide eyes, a small "oh" (rule break)
 * The blink is a second face (eyes shut) laid over the first and flashed in.
 *
 * Mosskip (the starter, id 'classic') is drawn his own way: see MossFrog.
 */
export function Frog({ className = '', mood = 'idle', species, shielded = false, pad = false, gaze = null, glance = null }) {
  const sp = useSpecies(species);
  if (sp.id === 'classic') {
    return <MossFrog className={className} mood={mood} shielded={shielded} pad={pad} gaze={gaze} glance={glance} />;
  }
  const blinks = !shielded && (mood === 'idle' || mood === 'look');
  return (
    <>
    <span className={`frog frog--${mood} frog--${sp.id} ${className}`} aria-hidden="true">
      <span className="frog-art">
        <img className="frog-face" src={faceArt(sp.id, mood)} alt="" draggable="false" />
        {blinks && <img className="frog-face frog-blink" src={faceArt(sp.id, 'blink')} alt="" draggable="false" />}
      </span>
    </span>
    {shielded && <FrogShield className="cell__art cell__art--shield" />}
    </>
  );
}

/* How long Mosskip looks at a pad the player just put down, and when he looks
   up at the player between moves: twice, then he rests on the flower. */
const GLANCE_MS = 1400;
const CHECK_INS = [[5200, 1300], [13800, 1100]];
const stillPlease = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Mosskip, in layers on one canvas (assets/mosskip, cut by
 * tools/cast/cut-art.mjs --keep-canvas): his pad, which stays put, and his body
 * on it, which breathes, hops and shakes. `pad` draws the pad: the board's
 * start cell. Off the board he is shown without it, framed to his body.
 *
 * His eyes are painted in eight directions and "at you" (idle). `gaze` is the
 * way he rests looking — the board points it at the flower — and `glance`
 * ({ dir, nonce }) turns him toward a cell for a moment: a pad just put down.
 * With no gaze he looks at the player, as he does in every reaction.
 *
 * The blink is half-shut, shut, half-shut, stacked over the face and stepped
 * in by CSS, each Mosskip on a period of his own so two never blink together.
 */
function MossFrog({ className, mood, shielded, pad, gaze, glance }) {
  const [look, setLook] = useState(null);
  const [blinkMs] = useState(() => Math.round(3800 + Math.random() * 2200));
  const resting = !shielded && (mood === 'idle' || mood === 'look');

  // a pad just put down: look at it, then back
  const glanceKey = glance ? glance.nonce : null;
  useEffect(() => {
    if (!glance) return undefined;
    setLook(glance.dir);
    const t = setTimeout(() => setLook(null), GLANCE_MS);
    return () => clearTimeout(t);
  }, [glanceKey]);

  // between moves he looks up at the player now and then, a couple of times
  useEffect(() => {
    if (!gaze || !resting || stillPlease()) return undefined;
    const timers = [];
    for (const [at, hold] of CHECK_INS) {
      timers.push(setTimeout(() => setLook('at'), at));
      timers.push(setTimeout(() => setLook(null), at + hold));
    }
    return () => timers.forEach(clearTimeout);
  }, [gaze, resting, glanceKey]);

  const dir = look ?? gaze;
  const face = shielded ? 'shield'
    : !resting ? mood
    : dir && dir !== 'at' ? `look-${dir}` : 'idle';
  const lean = dir === 'e' || dir === 'ne' || dir === 'se' ? 1 : dir === 'w' || dir === 'nw' || dir === 'sw' ? -1 : 0;
  const img = (src, cls = '') => <img className={`frog-face${cls}`} src={src} alt="" draggable="false" />;
  return (
    <span
      className={`frog frog--${mood} frog--classic frog--mosskip${pad ? ' frog--onpad' : ''} ${className}`}
      style={{ '--blink': `${blinkMs}ms`, '--lean': lean }}
      aria-hidden="true"
    >
      {pad && <img className="mosskip__pad" src={mosskipArt('pad')} alt="" draggable="false" />}
      {pad && <span className="mosskip__shadow" />}
      <span className="frog-art">
        {img(mosskipArt(face) || mosskipArt('idle'))}
        {resting && img(mosskipArt('blink-half'), ' mosskip__blink mosskip__blink--half')}
        {resting && img(mosskipArt('blink'), ' mosskip__blink mosskip__blink--shut')}
        {mood === 'happy' && img(mosskipArt('crouch'), ' mosskip__hop mosskip__hop--crouch')}
        {mood === 'happy' && img(mosskipArt('hop-air'), ' mosskip__hop mosskip__hop--air')}
      </span>
    </span>
  );
}

/**
 * The frog celebrating a solved pond — ON ITS OWN PAD, with a drum.
 *
 * The old finale walked the frog pad-by-pad to the flower, which spent two or
 * three seconds re-showing a route the player had just finished building and
 * left the start pad empty. This one plays where the frog already is, behind a
 * hand drum.
 *
 * Two painted beats of the same pose, one paw down on the drum and the other
 * up, drum on drum (tools/cast/paint-cast.mjs). The second is stacked on the
 * first and flipped on every 300ms beat, so a paw lands on each hit.
 */
export function FrogDrummer({ className = '' }) {
  const sp = useSpecies();
  const beats = (
    <>
      <img className="drummer__beat" src={poseArt(sp.id, 'drum-a')} alt="" draggable="false" />
      <img className="drummer__beat drummer__beat--b" src={poseArt(sp.id, 'drum-b')} alt="" draggable="false" />
    </>
  );
  // Mosskip drums on his pad: the pad stays still and only he thumps
  if (sp.id === 'classic') {
    return (
      <span className={`drummer drummer--mosskip ${className}`} aria-hidden="true">
        <img className="mosskip__pad" src={mosskipArt('pad')} alt="" draggable="false" />
        <span className="drummer__body">{beats}</span>
      </span>
    );
  }
  return <span className={`drummer ${className}`} aria-hidden="true">{beats}</span>;
}

/**
 * The pond's lotus. `open={false}` draws it as a closed bud cupped in its sepals.
 * Gummy like everything else: each petal is its own pink ramp lit from the
 * top-left, the rim is the petal's own deepest pink, and the heart is a glossy
 * gold bead. There is ONE flower drawing, used for the goal everywhere.
 */
const PETAL = { hi: '#FFE3EE', top: '#FF9FC3', mid: '#FF5C98', shadow: '#D6286E', rim: '#8E0F45' };
const BEAD = { hi: '#FFFBD0', top: '#FFE45C', mid: '#FFC21A', shadow: '#E08A00', rim: '#9A5200' };

export function Bloom({ className = '', open = true }) {
  const uid = uidOf(useId());
  const petal = `bp-${uid}`;
  const bead = `bb-${uid}`;
  const shine = `bh-${uid}`;
  /* The bud is painted art (assets/lily/bud.webp, cut by tools/cast/cut-art.mjs).
     The outer box keeps the classes the board animates (budding, wilting); the
     picture inside keeps the bud's own sway, so neither fights the other. */
  if (!open) {
    return (
      <span className={className} aria-hidden="true">
        <img className="bloom-art bloom-art--bud bloom-img" src={BUD_ART} alt="" draggable="false" />
      </span>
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
 * The frog in full, for the moment it has earned one: the pond-cleared screen
 * and the tutorial's curtain call. The species' painted pose:
 *
 *   leap  — mid-jump off the last lilypad, arms up, legs tucked
 *   cheer — landed, feet planted, arms thrown up in a V
 *
 * Both are set head on head on one canvas, so the swap at the landing beat
 * changes the body and never moves the face.
 */
export function FrogHero({ className = '', pose = 'cheer', species }) {
  const sp = useSpecies(species);
  return (
    <img
      className={`froghero froghero--${pose} ${className}`}
      src={poseArt(sp.id, pose)} alt="" aria-hidden="true" draggable="false"
    />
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
   painted icon stands in for it. One component so the tray, the tutorial badge,
   the pause sheet, the win card and the streak strip all pick it up together —
   an icon that only changed in the tray would read as a different power-up. */
const POWER_ART = { dragonfly: 'powerups/reveal', frogshield: 'powerups/shield', fairy: 'powerups/life', gift: 'icons/gift' };

export function PowerIcon({ art = null, icon = '', className = 'puart' }) {
  const name = art ? POWER_ART[art] : null;
  return name ? <UiIcon name={name} className={className} /> : <>{icon}</>;
}

/**
 * A grade star, painted rather than typed (the ★ glyph renders as whatever the
 * device's font feels like). `earned={false}` is the same star in empty glass:
 * still clearly a slot, clearly not filled.
 */
export function Star({ className = '', earned = true }) {
  return <UiIcon name={earned ? 'icons/star' : 'icons/star-empty'} className={className} />;
}

export function XMark({ className = '', baked = false }) {
  // two strokes with a class so the board can animate them being DRAWN on
  // (stroke-dash reveal); each line's geometric length is 52*sqrt(2) ≈ 74.
  // `baked` (the board): the shadow is drawn in, a copy of the strokes nudged
  // down, instead of a drop-shadow filter on every ✕. Its strokes carry the
  // same class, so they draw on with the ✕; the group's opacity keeps the
  // crossing from going twice as dark.
  return (
    <svg viewBox="0 0 100 100" className={`${className}${baked ? ' mark--baked' : ''}`} aria-hidden="true">
      {baked && (
        <g className="xshadow" stroke="#000" strokeWidth="13" strokeLinecap="round" opacity="0.18" transform="translate(0 6)">
          <line className="xstroke" x1="24" y1="24" x2="76" y2="76" />
          <line className="xstroke" x1="76" y1="24" x2="24" y2="76" />
        </g>
      )}
      <g stroke="currentColor" strokeWidth="13" strokeLinecap="round">
        <line className="xstroke" x1="24" y1="24" x2="76" y2="76" />
        <line className="xstroke" x1="76" y1="24" x2="24" y2="76" />
      </g>
    </svg>
  );
}

/* The guiding hand: a soft toy glove, shaded like the painted frog it points
   for (the flat line-drawn hand it replaces looked like clip art next to him).
   Built from rounded parts — fist, curled knuckles, thumb, the pointing finger,
   a cuff — each with its own light-to-shadow gradient and a rim of warm shade,
   then a gloss on the finger. No ink outline: the drop shadow in CSS separates
   it from the tile, the way the frog's halo does.

   The fingertip sits at (32, 7) of the 100 × 120 box, which is where
   .handcursor anchors it (translate(-32%, -7%)). */
/** Where the hand points: the style for its `.handspot` wrapper. The wrapper is
 *  one cell big and moved in whole cells by a translate (a translate's % is of
 *  the element itself), so the hand travels between tiles on the compositor —
 *  it used to transition left/top, which re-ran layout every frame of the move.
 *  Its top-left corner lands on the cell's centre, where the fingertip goes. */
export function handSpot(r, c, n) {
  return {
    width: `${100 / n}%`,
    height: `${100 / n}%`,
    transform: `translate(${(c + 0.5) * 100}%, ${(r + 0.5) * 100}%)`,
  };
}

export function Hand({ className = '', style }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const skin = `hs${uid}`, shade = `hd${uid}`, cuff = `hc${uid}`, gloss = `hg${uid}`;
  return (
    <svg viewBox="0 0 100 120" className={className} style={style} aria-hidden="true">
      <defs>
        <linearGradient id={skin} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.55" stopColor="#fbf1ec" />
          <stop offset="1" stopColor="#ecd3c9" />
        </linearGradient>
        <radialGradient id={shade} cx="0.35" cy="0.3" r="0.85">
          <stop offset="0.6" stopColor="#e7c8bc" stopOpacity="0" />
          <stop offset="1" stopColor="#d9ada0" stopOpacity="0.85" />
        </radialGradient>
        <linearGradient id={cuff} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd9cf" />
          <stop offset="1" stopColor="#f2aa9d" />
        </linearGradient>
        <linearGradient id={gloss} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* cuff, behind the fist */}
      <ellipse cx="47" cy="103" rx="25" ry="11" fill={`url(#${cuff})`} transform="rotate(-12 47 103)" />
      <ellipse cx="49" cy="108" rx="19" ry="6.5" fill="#c97f73" opacity="0.55" transform="rotate(-12 49 108)" />
      {/* the fist, with three curled knuckles across its top */}
      <path
        d="M22 58 q0 -14 14 -14 h4 q2 -6 9 -6 q7 0 9 6 q2 -4 8 -4 q7 0 8 7 q8 -1 9 7 v20 q0 26 -28 30 q-26 2 -33 -20 z"
        fill={`url(#${skin})`}
      />
      <path
        d="M22 58 q0 -14 14 -14 h4 q2 -6 9 -6 q7 0 9 6 q2 -4 8 -4 q7 0 8 7 q8 -1 9 7 v20 q0 26 -28 30 q-26 2 -33 -20 z"
        fill={`url(#${shade})`}
      />
      <g fill="none" stroke="#dcb3a6" strokeWidth="2.2" strokeLinecap="round" opacity="0.8">
        <path d="M49 46 q1 6 -1 11" />
        <path d="M65 48 q1 6 -1 10" />
      </g>
      {/* the thumb, folded across the front */}
      <path d="M16 63 q-6 -9 2 -14 q7 -4 13 4 l9 12 q4 6 -2 9 q-6 3 -11 -2 z" fill={`url(#${skin})`} />
      <path d="M16 63 q-6 -9 2 -14 q7 -4 13 4 l9 12 q4 6 -2 9 q-6 3 -11 -2 z" fill={`url(#${shade})`} />
      {/* the pointing finger */}
      <rect x="24" y="4" width="17" height="54" rx="8.5" fill={`url(#${skin})`} />
      <rect x="24" y="4" width="17" height="54" rx="8.5" fill={`url(#${shade})`} />
      <path d="M26 44 q6 3 13 0" fill="none" stroke="#dcb3a6" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
      {/* gloss down the finger and across the fist */}
      <rect x="27.5" y="9" width="5" height="26" rx="2.5" fill={`url(#${gloss})`} opacity="0.9" />
      <ellipse cx="38" cy="60" rx="9" ry="4" fill="#ffffff" opacity="0.55" transform="rotate(-20 38 60)" />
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
   The chrome's icons are painted art (assets/ui/, cut from the generated
   sheets in art_reference/ui_sheets by tools/cast/cut-sheet.mjs). A name is a
   path under assets/ui without the extension: 'icons/coin', 'ach/first'. */
const UI_ART = import.meta.glob('./assets/ui/**/*.webp', { eager: true, import: 'default' });
export const uiArt = (name) => UI_ART[`./assets/ui/${name.replace(/^icons\//, 'atelier/')}.webp`] || UI_ART[`./assets/ui/${name}.webp`];

export function UiIcon({ name, className = 'uiicon', alt = '' }) {
  return <img className={className} src={uiArt(name)} alt={alt} draggable="false" aria-hidden={alt ? undefined : 'true'} />;
}

/** A life: a glossy red heart, or an empty slot when spent. */
export function Heart({ className = '', full = true }) {
  return <UiIcon name={full ? 'icons/heart' : 'icons/heart-empty'} className={className} />;
}

/**
 * A chrome glyph: cream, outlined in deep teal, the way the teal chrome
 * buttons carry their icons (home bars, screen headers). The body shapes are
 * drawn twice — once stroked fat in the ink, once filled cream on top — so
 * overlapping shapes read as one outlined piece; `detail` (eyes, a door) goes
 * on top in the ink. `id` must be unique on the page (it names the gradient).
 */
export function Glyph({ id, body, detail = null }) {
  return (
    <svg viewBox="0 0 100 100" className="glyph" aria-hidden="true">
      <defs>
        <linearGradient id={`glyph-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFDEE" />
          <stop offset="1" stopColor="#FFEB98" />
        </linearGradient>
      </defs>
      <g className="glyph__ink">{body}</g>
      <g fill={`url(#glyph-${id})`}>{body}</g>
      {detail}
    </svg>
  );
}

/** The screen header's back button glyph: a chunky arrow pointing home. */
export function BackGlyph() {
  return <UiIcon name="icons/back" className="glyph" />;
}

/** The back arrow on Meowdoku's round header button. */
export function BackArrow({ className = '' }) {
  return <UiIcon name="icons/back" className={className} />;
}

/** The settings gear on Meowdoku's round header button. */
export function Gear({ className = '' }) {
  return <UiIcon name="icons/gear" className={className} />;
}
