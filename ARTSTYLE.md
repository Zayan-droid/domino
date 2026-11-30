# ART DIRECTION: BRUTALIST INK

**A portable style brief. Copy this file into any project and hand it to Claude —
it names no files and assumes nothing about game mechanics.**

Build the entire game in this visual style. This is a complete spec — follow it
literally. When a choice isn't covered here, pick the harder, flatter, louder
option.

---

## 0. THE THESIS

Neo-brutalist "ink" style: hard black outlines, solid offset drop shadows, pure
saturated colour, uppercase monospace, and zero softness. Every element looks
like a sticker cut out and slapped down. Every animation is a snap, a slam, or a
rattle — never a fade, never a glide.

**Absolute rules:**

- NO gradients. (Two exceptions only: a full-screen scrim behind a video/photo,
  and a full-screen celebration curtain.)
- NO `border-radius` on UI. Corners are square. Radii exist only inside drawn
  characters and on genuinely round objects (bubbles, dots).
- NO blur, NO glow, NO `box-shadow` with blur or spread. Shadows are 100% opaque
  black, offset down-right, zero blur.
- NO image assets, NO sprite sheets, NO audio files, NO webfonts. Everything is
  inline SVG + CSS + a procedural Web Audio synth. **This is the single most
  important rule** — it is what keeps the look coherent.
- NO `transition: all`. Most controls use `transition-none` (instant); use
  `transition-colors` only where a colour crossfade is wanted.
- Animate `transform` and `opacity` ONLY. Never animate layout, colour, or
  filters. Retrigger animations by changing a React `key`, not by toggling
  classes.

---

## 1. TYPOGRAPHY

Override the default sans slot to monospace so everything is monospace without
ever naming a font:

```css
@theme {
  --font-sans: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas,
               "Liberation Mono", "Courier New", monospace;
}
```

The app root carries `font-black uppercase`. Bold caps is the BASELINE, not a
modifier — you never write `font-bold` anywhere.

| Role | Classes |
|---|---|
| Screen headline | `text-4xl sm:text-6xl leading-none` |
| Slab headline | `text-[17vw] sm:text-8xl leading-[0.82] tracking-tighter` |
| Big number | `text-7xl sm:text-8xl leading-none tabular-nums` |
| Eyebrow label | `text-[10px] sm:text-xs tracking-[0.5em]` |
| Sub-label | `text-sm tracking-[0.3em]` or `tracking-widest` |
| Button | `text-base sm:text-lg` |
| Body prose (rare) | `normal-case text-[11px] sm:text-sm leading-tight` |

The signature contrast: **big type gets NEGATIVE tracking and crushed leading
(0.82–0.9); small type gets EXTREME positive tracking (0.25em–0.5em).** Numbers
are always `tabular-nums`. Lowercase appears only in genuine explanatory
sentences (one or two per game, max).

---

## 2. THE PRIMITIVE KIT

Everything is built from three moves: a hard border, a hard offset shadow, and a
press that collapses the shadow into itself.

### Border scale — always `#000`, at every size, on every background

```
2px  micro-badges, particles, shards
3px  small slabs, badges
4px  THE DEFAULT — buttons, cells, banners, inner panels
6px  hero/celebration slabs
8px  the main play surface, modal cards, header rules
```

### Shadow scale — zero blur, zero spread, always down-right

```
shadow-[3px_3px_0px_0px_rgba(0,0,0,1)]     tiny slabs
shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]     buttons
shadow-[6px_6px_0px_0px_rgba(0,0,0,1)]     banners
shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]     cards
shadow-[10px_10px_0px_0px_rgba(0,0,0,1)]   celebration slab
shadow-[12px_12px_0px_0px_rgba(0,0,0,1)]   modals
shadow-[16px_16px_0px_0px_rgba(0,0,0,1)]   the main play surface
```

On BLACK panels the shadow inverts to white at 35%:
`shadow-[8px_8px_0px_0px_rgba(255,255,255,0.35)]`

### The press interaction — copy verbatim

```html
class="relative border-4 border-black bg-white
       shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]
       hover:bg-black hover:text-white transition-none
       active:shadow-none active:translate-x-[4px] active:translate-y-[4px]
       touch-manipulation"
```

The translate distance ALWAYS equals the shadow offset, so the slab physically
sinks into its own shadow. Hover is a full COLOUR INVERSION (`bg-white` ↔
`bg-black`), never a tint, never a lift, never a scale.

### The SVG "sticker shadow"

Every drawn character/prop gets the SVG twin of the CSS shadow: duplicate the
whole shape group, translate it a few px, fill it solid `#000`, draw it BEHIND.

```jsx
<g transform="translate(4,4)"><circle cx={50} cy={50} r={37} fill="#000" /></g>
<circle cx={50} cy={50} r={37} fill="#FFC58F" stroke="#000" strokeWidth={6} />
```

Offsets: `(2,2)`–`(3,3)` small props, `(4,4)`–`(5,6)` characters.

---

## 3. COLOUR

### The four signal colours — pure RGB corners

Map these to your game's primary categorical axis (direction, team, suit, type —
whatever your core mechanic classifies). Colour must MEAN something; it is never
decorative. Carry the foreground contrast WITH the colour so any element painted
in it is automatically legible:

```ts
const SIGNAL = {
  A: { bg: '#FF0000', fg: '#FFFFFF' },  // red
  B: { bg: '#0000FF', fg: '#FFFFFF' },  // blue
  C: { bg: '#FFFF00', fg: '#000000' },  // yellow
  D: { bg: '#00FF00', fg: '#000000' },  // green
  neutral: { bg: '#FFFFFF', fg: '#000000' },
};
```

Off the play surface (over video, photos, or black) use the SOFTENED variants so
pure RGB doesn't vibrate: `#FF2D2D` `#1B4DFF` `#FFE100` `#00C853`.

### UI palette

```
Ink            #000000   every border, every shadow
Paper          #FFFFFF   button faces, play surface, panel fields
Page grey      #E5E5E5   default page background, modal card field
SIGNAL YELLOW  #FFE100   THE accent — primary CTA, labels, warn state, banners
Success        #00C853
Danger         #FF3B30 / #FF0000
Info blue      #2FA1E8   (light: #7FD1FF)
Party green    #3ACB6E
Party red      #E8324A
Gold           #FFD54A / #F5B324 / #FFE08A   (fill / shade / highlight)
Skin           #FFC58F   (highlight #FFDCB4, shade #E8946B, blush #FF9E8A)
Stone          #8A8F98
Iron           #2B2B2B
```

Greys are expressed as OPACITY on black/white (`text-white/60`, `text-black/45`,
`opacity-70`) — never as a grey hex. This keeps the palette tiny and coherent.

### The world/theme system (use if the game has zones, chapters, or biomes)

A theme is PURE PRESENTATION — palette, surface colour, page colour, text accent,
flavour copy. It changes nothing mechanical. Define one object per world:

```ts
interface Theme {
  id: string;
  name: string;          // shown on chapter-complete screens
  surfaceBg: string;     // the play surface face (pale)
  gridLine: string;      // 'black', or 'white' on a dark surface
  pageBg: string;        // the page frame behind everything (deep, saturated)
  accentText: string;    // for the few elements sitting on pageBg
  dark: boolean;         // dark surface → invert grid lines and overlays
  particles: string;     // mote colour
  flavour: string;       // themed failure/complete copy
}
```

The pattern: **a PALE surface floating on a DEEP SATURATED page.** Ship one dark
world for contrast. Reference set:

| World | surfaceBg | pageBg | accentText |
|---|---|---|---|
| water | `#FFFFFF` | `#E5E5E5` | `#111111` |
| forest | `#EFF6E6` | `#14361C` | `#DDF3C8` |
| candy | `#FFF0F6` | `#5E1140` | `#FFD9EC` |
| desert | `#FBF3E0` | `#5E3E12` | `#F3E1B0` |
| storm | `#ECF0F8` | `#101E38` | `#CFE0FF` |
| fire *(dark)* | `#2A2A2A` | `#7A0F12` | `#FFE3C2` |

Matching hazard/particle palettes (deep · crest · foam · translucent body tint):

```
water   #0A3244 · #1B6485 · #EAF6FF · rgba(22,86,110,.50)
forest  #0B2E17 · #2E7D32 · #D8F5C0 · rgba(38,96,44,.50)
candy   #7A1B54 · #EC407A · #FFE3F1 · rgba(236,64,122,.44)
desert  #6E4A16 · #C99A3B · #F3E1B0 · rgba(196,150,66,.48)
storm   #0A1A38 · #26507E · #CFE0FF · rgba(34,66,120,.52)
fire    #4A0D02 · #C2410C · #FFD84A · rgba(196,64,12,.46)
```

CONSTRAINT: all four signal colours must be legibility-checked against every
surface face before a world ships.

IMPORTANT: keep `text-black` on the app root. Button slabs are white and INHERIT
it — flipping the root makes every button label invisible. Only the handful of
elements sitting directly on `pageBg` take `accentText` individually.

---

## 4. ICONOGRAPHY & DRAWING

### One glyph, reused everywhere

Pick a single primary glyph and draw it ONCE, rotating/mirroring for variants, so
every instance in the game reads identically. Example (a chevron arrow):

```jsx
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={4}
     strokeLinecap="square" strokeLinejoin="miter"
     style={{ transform: `rotate(${angle}deg)` }}>
  <path d="M12 21V5M4.5 11.5 12 4l7.5 7.5" />
</svg>
```

`strokeLinecap="square"` + `strokeLinejoin="miter"` is what makes it brutalist —
round caps kill it. Keep default `preserveAspectRatio` so glyphs stay in
proportion inside non-square boxes. Size at 72–88% of the box.

### Drawn props / custom pictograms

Recipe for any prop (tree, snowflake, mask, cactus, cloud):

- Flat fills in theme colour, no gradients.
- Stroke 3–4.5px in a DARK VERSION OF THE FILL'S OWN HUE (e.g. `#0B2A3A` on a
  blue object, `#0B2E17` on a green one) rather than pure black — this is the one
  place black isn't automatic.
- Exactly one white highlight ellipse at 0.5–0.6 opacity for dimension.
- `strokeLinejoin="round"` on organic props, `miter` on hard/mechanical ones.
- Built to FILL its viewBox edge to edge — no internal padding.

### UI chrome

Use `lucide-react` at `w-5 h-5`, default stroke, black or inherited. Emoji only as
deliberate one-offs (🔒 ★ ☆ ▶).

---

## 5. CHARACTER / MASCOT CONSTRUCTION

If the game has a character, it is DRAWN (SVG), never an image, and its expression
carries the emotion.

- One SVG coordinate system for the character AND all its accessories, so
  accessories can never drift out of alignment.
- Head/body fills ~80% of the frame. The character is EXPRESSION-FIRST: features
  are oversized and clearly spaced.
- Outline stroke 5–6px `#000` on the main mass, 4–5px on secondary parts, plus the
  sticker shadow duplicate behind.
- Shading model is EXACTLY: one lighter highlight ellipse (upper-left, 0.5
  opacity) + two blush ellipses (0.55 opacity). Nothing else. No gradients.
- Eyes: solid black discs with a white catchlight offset up-left. Alarmed state
  swaps to white sclera + smaller pupil.
- Mouth: `strokeWidth 6`, `strokeLinecap="round"` arcs. It is the primary mood
  signal. Open/shouting states become a filled black ellipse with a coloured
  tongue ellipse inside.
- Moods are DISCRETE TIERS (e.g. calm / worried / panic), never interpolated.
- Idle life: a 2s bob (`translateY -6%`) plus a blink on a ~3.4s loop with a
  RANDOMISED per-instance `animation-delay` so multiple characters never sync.
- Motion uses squash-and-stretch: jumping `scale(0.92, 1.08)`, landing
  `scale(1.06, 0.94)`.

---

## 6. MOTION

Timing vocabulary:

| Feel | Curve | Use |
|---|---|---|
| Switch-thrown | `steps(1, end)`, `steps(2)` | screen inverts, hard shakes |
| Hard snap | `linear` | rattles, falling particles, scrolling loops |
| Punch | `ease-out` | 90% of all feedback |
| Overshoot slam | `cubic-bezier(0.2, 1.4, 0.4, 1)` | value kicks, payouts |
| Bouncy pop-in | `cubic-bezier(0.2, 1.5, 0.4, 1)` | banners |
| Landing | `cubic-bezier(0.2, 0.9, 0.1, 1)` | headline slams |

Duration bands: **micro-feedback 0.15–0.22s · feedback 0.4–0.7s · celebration
0.5–1.6s · ambient loops 2–9s.**

Drop this in as the base keyframe library:

```css
/* --- feedback ---------------------------------------------------------- */
@keyframes nudge { /* lunge toward attempted direction, then recoil */
  0% { transform: translate(0,0); }
  35% { transform: translate(var(--nudge-x,0), var(--nudge-y,0)); }
  100% { transform: translate(0,0); }
}
.animate-nudge { animation: nudge 0.2s ease-out; }

@keyframes blocker-bump { /* the OBSTRUCTION reacts too */
  0%,100% { transform: translate(0,0); }
  45% { transform: translate(var(--bump-x,0), var(--bump-y,0)); }
}
.animate-blocker-bump { animation: blocker-bump 0.18s ease-out; }

@keyframes brutal-shake {
  0%,100% { transform: translate(0,0); }
  25% { transform: translate(-4px,4px); }
  50% { transform: translate(4px,-4px); }
  75% { transform: translate(-4px,-4px); }
}
.animate-brutal-shake { animation: brutal-shake 0.15s steps(2) 1; }

@keyframes release-pulse { /* hard ring popping open where something left */
  0% { opacity:0; transform: scale(0.55); }
  30% { opacity:0.9; }
  100% { opacity:0; transform: scale(1.15); }
}
.animate-release-pulse {
  box-sizing: border-box; border: 3px solid #000;
  background: rgba(0,0,0,0.08);
  animation: release-pulse 0.4s ease-out forwards;
}

/* --- entrances / celebration ------------------------------------------- */
@keyframes slab-slam { /* overshoot from screen-filling, land hard, hold */
  0% { transform: scale(2.8); opacity:0; }
  40% { transform: scale(0.92); opacity:1; }
  70% { transform: scale(1.05); }
  100% { transform: scale(1); opacity:1; }
}
.animate-slab-slam { animation: slab-slam 0.36s cubic-bezier(0.2,0.9,0.1,1) both; }

@keyframes row-in { 0% { transform: translateY(16px); opacity:0; }
                    100% { transform: translateY(0); opacity:1; } }
.animate-row-in { animation: row-in 0.2s ease-out both; }
/* stagger rows with inline animationDelay: 0.34s / 0.46s / 0.58s / 0.7s */

@keyframes hard-shake { /* the celebration rattle — longer + harder than a mistake */
  0%,100% { transform: translate(0,0); }
  8% { transform: translate(-10px,5px); }  18% { transform: translate(9px,-7px); }
  28% { transform: translate(-8px,-5px); } 38% { transform: translate(10px,6px); }
  48% { transform: translate(-7px,7px); }  58% { transform: translate(8px,-4px); }
  68% { transform: translate(-6px,3px); }  78% { transform: translate(5px,-3px); }
  88% { transform: translate(-3px,2px); }
}
.animate-hard-shake { animation: hard-shake 0.52s linear 1; }

@keyframes celebrate-pop { /* slams in oversized, bounces, holds, rips away up */
  0% { transform: scale(0.2) rotate(-10deg); opacity:0; }
  14% { transform: scale(1.35) rotate(4deg); opacity:1; }
  26% { transform: scale(0.9) rotate(-4deg); }
  36% { transform: scale(1.08) rotate(1deg); }
  46%,80% { transform: scale(1) rotate(-2deg); opacity:1; }
  100% { transform: scale(1.15) translateY(-40px) rotate(-2deg); opacity:0; }
}
.animate-celebrate-pop { animation: celebrate-pop 1.6s cubic-bezier(0.2,1.4,0.4,1) both; }

@keyframes celebrate-flash { 0%{opacity:0} 8%{opacity:0.55} 30%{opacity:0.12} 100%{opacity:0} }
.animate-celebrate-flash { animation: celebrate-flash 0.7s ease-out both; }

/* THE SCREEN INVERT: a white sheet in `difference` blend flips every colour
   beneath it. Two hard strobes on step timing — a switch thrown, never a fade.
   Use mix-blend-mode, NOT filter:invert() — a filtered ancestor becomes the
   containing block for fixed-position panels above it. */
@keyframes screen-invert {
  0%,9%{opacity:1} 10%,19%{opacity:0} 20%,29%{opacity:1} 30%,100%{opacity:0}
}
.animate-screen-invert { animation: screen-invert 0.6s steps(1,end) 1 both; }
/* apply to: fixed inset-0 bg-white pointer-events-none, style={{mixBlendMode:'difference'}} */

@keyframes confetti-burst { /* --cx/--cy destination, --cr spin */
  0% { transform: translate(-50%,-50%) scale(0.6) rotate(0deg); opacity:0; }
  12% { opacity:1; }
  100% { transform: translate(calc(-50% + var(--cx,0px)), calc(-50% + var(--cy,0px)))
                    scale(1) rotate(var(--cr,180deg)); opacity:0; }
}
.animate-confetti-burst { animation: confetti-burst 1s ease-out both; }

@keyframes confetti-fall { /* --cd fall distance, --cr spin */
  0% { transform: translateY(-20px) rotate(0deg); opacity:0; }
  10%,90% { opacity:1; }
  100% { transform: translateY(var(--cd,500px)) rotate(var(--cr,540deg)); opacity:0.9; }
}
.animate-confetti-fall { animation: confetti-fall 1.3s linear infinite; }

/* --- value feedback ----------------------------------------------------- */
@keyframes value-kick { /* the total PUNCHES when it changes */
  0%{transform:scale(1)} 28%{transform:scale(1.35)} 60%{transform:scale(0.96)} 100%{transform:scale(1)}
}
.animate-value-kick { animation: value-kick 0.42s cubic-bezier(0.2,1.4,0.4,1) both; }

@keyframes payout-rise { /* "+N" punches out of the thing that earned it */
  0% { transform: translateY(0) scale(0.35) rotate(-6deg); opacity:0; }
  20% { transform: translateY(-18%) scale(1.28) rotate(3deg); opacity:1; }
  36% { transform: translateY(-34%) scale(1) rotate(-2deg); }
  68% { transform: translateY(-70%) scale(1) rotate(-2deg); opacity:1; }
  100% { transform: translateY(-125%) scale(0.92) rotate(-2deg); opacity:0; }
}
.animate-payout-rise { animation: payout-rise 1.1s cubic-bezier(0.2,1.2,0.4,1) both; }

/* --- banners / overlays ------------------------------------------------- */
@keyframes banner-in { 0%{opacity:0;transform:translateY(-8px)}
                       12%,100%{opacity:1;transform:translateY(0)} }
.animate-banner-in { animation: banner-in 0.3s ease-out; }

@keyframes banner-jolt { /* bad news shakes */
  0%,100%{transform:translateX(0)} 15%{transform:translateX(-7px)} 30%{transform:translateX(7px)}
  45%{transform:translateX(-5px)} 60%{transform:translateX(5px)} 75%{transform:translateX(-2px)}
}
.animate-banner-jolt { animation: banner-jolt 0.4s linear 1; }

@keyframes rise-in { 0%{opacity:0;transform:translateY(24px)} 100%{opacity:1;transform:translateY(0)} }
@keyframes fade-in { 0%{opacity:0} 100%{opacity:1} }
@keyframes punch-in { /* announcements zoom in hard */
  0%{opacity:0;transform:scale(1.4)} 60%{opacity:1;transform:scale(0.96)} 100%{transform:scale(1)}
}

/* --- ambient life ------------------------------------------------------- */
@keyframes idle-bob { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-6%)} }
.animate-idle-bob { animation: idle-bob 2s ease-in-out infinite; }

@keyframes blink { 0%,92%,100%{transform:scaleY(1)} 94%,96%{transform:scaleY(0.08)} }
.animate-blink { animation: blink 3.4s linear infinite; } /* randomise delay per instance */

@keyframes hop { /* one cell/step, with squash-and-stretch */
  0%{transform:translateY(0) scale(1,1)}
  35%{transform:translateY(-34%) scale(0.92,1.08)}
  75%{transform:translateY(3%) scale(1.06,0.94)}
  100%{transform:translateY(0) scale(1,1)}
}
.animate-hop { animation: hop 0.15s ease-out 1; }

@keyframes decor-sway { 0%,100%{transform:rotate(-3deg)} 50%{transform:rotate(3deg)} }
@keyframes decor-float { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-10%)} }
/* apply sway with transform-origin: bottom center, 4–7s duration, staggered delays */
```

---

## 7. COMPONENT RECIPES

**Button (default)**

```html
<button class="relative border-4 border-black bg-white px-4 py-3 font-black uppercase
  shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:bg-black hover:text-white transition-none
  active:shadow-none active:translate-x-[4px] active:translate-y-[4px] touch-manipulation">
```

Primary = `bg-black text-white` · CTA = `bg-[#FFE100] text-black` · destructive =
`bg-[#FF0000] text-white` · disabled = `opacity-40 shadow-none pointer-events-none`.

**Badge / chip** — `bg-black text-white px-2 py-1 text-lg inline-block` (no border,
no shadow; the black slab IS the emphasis).

**Counter badge on a button corner** — `absolute -top-2 -right-2 bg-black text-white
border-2 border-white px-1 text-sm tabular-nums`.

**Modal**

```html
<div class="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
     style="animation: fade-in 0.15s ease-out">
  <div class="w-full max-w-[360px] bg-[#E5E5E5] border-8 border-black
              shadow-[12px_12px_0px_0px_rgba(0,0,0,1)] p-6 flex flex-col gap-3 text-black"
       style="animation: rise-in 0.22s ease-out">
```

Headline `text-4xl sm:text-5xl leading-none`, a black context badge under it, then
a stack of full-width button rows sharing one class constant.

**Celebration / results panel** — INVERTS the scheme: `min-h-[80dvh] bg-black
text-white border-8 border-white` with a white 35% shadow, `#FFE100` for the
eyebrow label and the CTA, `★`/`☆` at opacity 1 / 0.25, rows staggering in with
`row-in`, the whole slab entering on `slab-slam` inside a wrapper running
`hard-shake`. Behind it, a full-screen themed particle curtain. The panel is
`pointer-events-none` with `pointer-events-auto` on the button ALONE, so a stray
tap can never skip a result.

**Full-screen takeover** (rules card, chapter intro) — `bg-black/95`, yellow
eyebrow at `tracking-[0.5em]`, huge headline, content, then a
`border-4 border-white px-6 py-2 animate-pulse` "TAP TO START" affordance. The
whole thing is a real `<button>` so the dismissing tap is a user gesture (this is
also where you unlock Web Audio).

**Contextual banner** — pinned `fixed top-3 inset-x-0 z-[80]`, `pointer-events-none`,
`border-4 px-4 py-2 shadow-[4px_4px_0px_0px_rgba(0,0,0,0.4)]`, keyed by
`tone+text` so a new message replays its entrance. Tones are colour-coded because
players read colour before text:

```
info    bg-black text-white border-white
error   bg-[#FF0000] text-white border-black   + banner-jolt
success bg-[#00C853] text-black border-black
warn    bg-[#FFE100] text-black border-black   + banner-jolt
```

**HUD** — keep it to ONE control. The running total sits in a black slab that KICKS
(`value-kick`) on every change, with a green `+N` popping off it. Rewards are paid
out ON THE PLAY SURFACE at the object that earned them, not in the HUD — the
player's eyes are never on the HUD.

**Grid lines** — two 1px `linear-gradient`s at `backgroundSize: cellW × cellH` on a
layer at `opacity-[0.12]`, in the theme's line colour.

**Merged multi-cell shapes** — when several cells form one object, each cell draws
its 4px black border ONLY on edges not shared with a sibling. The footprint then
reads as one continuous drawn object rather than tiles.

**Full-screen particle curtain** (behind results panels) — a deep vertical
two-stop background plus 26–72 hard shapes streaming up (bubbles, embers) or down
(sand, rain, leaves, sprinkles), each with a NEGATIVE `animation-delay` so the
screen starts already full. Deterministic pseudo-random placement (`sin`-hash on
the index) so it never re-shuffles between renders.

---

## 8. LAYERS

Declare the z-index table up front and stick to it:

```
0     world set-dressing (behind an opaque play surface)
2     on-surface guides drawn UNDER pieces
5–6   transient surface flashes / causal pulses
10    idle interactive objects · 30 dragging · 50 in-flight
34–45 overlay entities (characters, hazards, effects, fog)
55–58 confetti, in-surface banners, dim veils
60    coach pointers / hints
62    on-surface reward payouts (above everything on the surface)
75    celebration slabs
80    contextual banners, sub-screens
84–85 screen invert, results panels
90    pause     92 rules card     95 game over     100 splash
```

Two hard rules learned the hard way:

1. **Any fixed overlay that CAN take input must not sit over the play area.**
   Debug/info panels get `pointer-events-none` with `pointer-events-auto` on their
   close button only — otherwise they silently eat taps.
2. **Purely visual layers are `pointer-events: none` on EVERY layer**, so effects
   can never intercept a gesture.

---

## 9. RESPONSIVE / MOBILE

- A square play surface on a portrait phone is width-capped, which makes cells tiny
  as the grid grows. Instead take FULL WIDTH plus a viewport-height slice:
  `h-[60dvh] max-h-[calc(100dvh-20rem)] sm:h-auto sm:aspect-square`, with
  `maxWidth: min(540px, 80vh)`. Cells come out taller than wide on a phone, nearly
  doubling the tap target.
- CONSEQUENCE: carry `cellW` and `cellH` separately through every consumer — never
  a single `cellSize`. Things that must stay round/square size off
  `Math.min(cellW, cellH)`. Adopt this from day one; retrofitting it is painful.
- Measure the CONTENT box (`clientWidth`/`clientHeight`) when sizing cells, not
  `getBoundingClientRect()` — the latter includes the 8px border and every cell
  drifts.
- Global mobile hardening:

```css
html { -webkit-text-size-adjust: 100%; }
html, body, #root { height: 100%; }
body { overscroll-behavior: none; }
* { -webkit-tap-highlight-color: transparent; }
```

---

## 10. COPY VOICE

UPPERCASE, terse, imperative, physical. Two lines maximum.

`LEVEL CLEARED` · `MOVES USED` · `PATH CLEAR — TAP IT` · `BLOCKED — WON'T MOVE` ·
`TAP TO START` · `RESET — START AT LEVEL 1`

Failure copy is blunt and themed per world. Punctuation flourishes are limited to
`—` `▶` `✓` `✗` `★` `·`.

---

## 11. AUDIO

Procedural Web Audio synth, NO audio files. Master gain ~0.55, `AudioContext`
created lazily inside the first user gesture. Style target: "modern clean retro +
tactile plastic blocks" — soft plastic clicks, smooth swipes, tiny pops, light
digital dings, all short and low-gain so rapid input never fatigues. Celebrations
deliberately break that restraint (a loud, slightly clippy multi-layer stab: sub
boom + noise crash + saw power chord + ascending arpeggio). Pair every sound with a
haptic and govern both with ONE mute toggle.

---

## 12. ACCEPTANCE CHECKLIST

- [ ] No image, audio, or font files anywhere in the bundle
- [ ] No `border-radius` on any UI element
- [ ] No gradient outside a full-screen scrim/curtain
- [ ] Every shadow is `Npx Npx 0 0` opaque black (or white/35% on black panels)
- [ ] Every pressable element translates by exactly its shadow offset on `:active`
- [ ] Every hover is a colour inversion
- [ ] Every animation touches only `transform`/`opacity`
- [ ] All numbers are `tabular-nums`; all UI text is uppercase monospace
- [ ] Big type has negative tracking; small labels have `0.25em+` tracking
- [ ] Every purely visual layer is `pointer-events: none`
- [ ] Colour carries meaning, and its foreground contrast travels with it
