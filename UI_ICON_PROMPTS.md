# UI audit + icon / button generation prompts (2026-11-18)

The default (frog / Toon) look, every screen. The /fluffy skin, labs, and tester
tools are left out.

## 1. What the audit found

**The same idea is drawn two or three ways.** Each concept below should become one asset.

| Concept | Today |
|---|---|
| Coin | SVG coin (Home bar) **and** 🪙 emoji (refill sheet, purse line, win chip) |
| Streak flame | SVG flame (Home bar) **and** 🔥 emoji (streak popover, Daily win line, achievement) |
| Gear | cream Glyph on teal (Home) **and** a thin single-colour SVG (game header) |
| Back | chunky Glyph (Stats/League/Customize) **and** a thin line arrow (game header) |
| Close ✕ | the text character "✕" in 4 places (tutorial, rule popup, ad, update toast) |
| Check ✓ | the text character "✓" (Customize, streak days, tutorial pips) |
| Star | SVG star (win screen) **and** text "★" (League, refill sheet, tutorial) |
| Heart | SVG heart (hearts pill) **and** ❤️ emoji (Extra Life power-up, toasts) |
| Lock | 🔒 emoji in a label; Customize locks have no lock icon at all |

**Still emoji with no art at all:**
- **Extra Life power-up**: always ❤️, because its `art: 'fairy'` has no entry in `POWER_ART`. It sits next to the two drawn power-ups, so the tray looks unfinished.
- **Day 7 gift** 🎁, **hint bulb** 💡, **Daily** ☀️ (game header), **golden fish** 🐟, **moon** 🌙, **graduation** 🎓, **sound** 🔊/🔇.
- **Win chips**: ◷ ◎ ✦ ◇ ⚡ 🪙 🏅.
- **All 14 achievements** and **all 10 league tiers** (list in section 4).
- **The 🐸 emoji** in the update toast and the error page, in a game that has real frog art.

**Buttons and panels:**
- `.btn--ghost` looks exactly like `.btn` (both blue). `.btn--buy` loses its gold and renders blue.
- Every `.chip` renders the same gold, so HARD, SUPER HARD, SPECIAL and GOLDEN FISH look the same.
- The empty power-up badge "+" stays red; it was meant to be lime.
- The `.progbar` track is white on a white card, so it can't be seen.
- The streak popover, settings menu, ad modal and update toast still use the old flat card instead of the cream-and-crimson Toon frame.
- The coach bubbles, tutorial and error page use hard-coded mint and green colours, not the Toon tokens.

## 2. About the Fluffy Drop art

`src/assets/fd/` holds sprites taken from the Fluffy Drop APK. That art belongs to
another studio, so it can't ship in a deployed build. The plan below keeps what makes
it work (chunky, glossy, soft 3D buttons, a cream rim, a big rounded inner bevel, and
Pixar-soft toy icons) and generates **our own** versions in **our** colours.
Use the fd files only as a visual reference.

## 3. Shared style block (paste in front of every prompt)

> Pixar-style 3D game UI asset, soft toy-like clay/vinyl material, rounded chunky
> shapes, subtle subsurface glow, glossy top highlight and a soft rim light, gentle
> ambient occlusion, warm sunny studio lighting from top-left, clean readable
> silhouette at small sizes, slight 3/4 front view, centred, single object, no
> text, no letters, no numbers, no border, no drop shadow on the background, on a
> pure flat white background (#FFFFFF), 1024×1024, mobile puzzle game icon in the
> style of a cheerful frog-pond game.

**Our palette** (the Toon tokens in `src/toon.css`; name the hexes in the prompt):

| Role | Hexes |
|---|---|
| Lime (go, pads) | #D2FF6B / #6FD11B / #3E9B0B, rim #276806 |
| Blue (secondary) | #8EDBFF / #1E98F2 / #0F63C8, rim #08398A |
| Teal (round icon buttons) | #7CF6EE / #12BFC6 / #08818C, rim #04505A |
| Gold (coins, stars, rewards) | #FFF2A0 / #FFC414 / #E58A00, rim #8A4B00 |
| Crimson / lotus raspberry (chrome, hearts) | #F3637E / #D82B3F / #A51C2E |
| Cream (rims, panels) | #FFFAEE / #FBEBCB / #EBCB92 |
| Brown ink | #5A2A16 |
| Pond water | #62D0FA / #129ED6 / #0A6EAA |

Cut the results off white with `node tools/cast/cut-art.mjs <in> <out.webp> --size=512`.

## 4. Icon prompts (style block + one line each)

**Currency & meta**
1. **Coin**: a thick round gold coin (#FFC414, rim #E58A00) with a lily pad embossed on its face, tilted slightly, bright specular glint.
2. **Streak flame**: a plump cartoon flame, orange-to-gold (#FFC414 core, #FF7A1A edges), soft and rounded like a toy, with a tiny lily-pad leaf at its base.
3. **Star (earned)**: a fat five-point star with rounded tips, gold #FFC414 with a #FFF2A0 highlight, puffy like an inflated toy.
4. **Star (empty)**: the same star in frosted translucent white glass, faint and hollow.
5. **Heart (full)**: a plump glossy heart in lotus raspberry #D82B3F with a #F3637E highlight, like a squishy gummy.
6. **Heart (empty)**: the same heart, flat matte grey-pink, slightly deflated.
7. **Lock**: a chunky rounded padlock, cream body #FBEBCB with a gold #FFC414 shackle and a small leaf-shaped keyhole.
8. **Gift (Day 7)**: a round-cornered gift box, lime #6FD11B with a gold #FFC414 ribbon bow, a lily-pad leaf tucked in the bow.

**Power-ups**
9. **Reveal a Hop**: a friendly cartoon dragonfly with big glossy eyes, teal #12BFC6 body, iridescent wings, mid-flight, a small sparkle trail.
10. **Second Chance**: a rounded shield in teal #12BFC6 with a cream #FBEBCB rim and a frog face embossed in the centre.
11. **Extra Life**: a little pond fairy, a glowing firefly-like sprite cradling a small red heart #D82B3F, soft gold #FFF2A0 glow, gauzy wings. (This one fills the missing `fairy` art.)

**Navigation & controls** (glyphs for the round teal buttons; prompt the glyph alone, the button is drawn by CSS or a button asset)
12. **Daily**: a smiling cartoon sun, gold #FFC414 with rounded rays.
13. **Frogs (wardrobe)**: a round friendly frog face, lime #6FD11B, big glossy eyes, front view.
14. **Home**: a tiny rounded cottage with a lily-pad roof, cream walls #FBEBCB.
15. **League**: a chunky trophy cup, gold #FFC414, with a lily-pad leaf on the front.
16. **Stats**: three rounded bar-chart pillars in lime, blue and gold, standing on a little lily pad.
17. **Settings**: a chunky soft gear, cream #FBEBCB with a teal #12BFC6 centre.
18. **Back**: a fat rounded left arrow, cream #FFFAEE with a brown #5A2A16 outline.
19. **Close**: a fat rounded X, cream #FFFAEE with a crimson #A51C2E outline.
20. **Check**: a fat rounded check mark, lime #6FD11B with a #276806 outline.
21. **Hint (Show me)**: a glowing rounded light bulb, warm gold glow #FFF2A0, with a tiny leaf on top.
22. **Sound on / off**: a rounded cartoon speaker, teal #12BFC6, with sound waves; then the same with a small crimson slash.
23. **Haptics**: a rounded cartoon phone, teal #12BFC6, with little wobble lines on each side.
24. **Play (watch ad)**: a rounded play triangle in a puffy white circle with a lime #6FD11B rim.
25. **Golden fish**: a chubby goldfish, gold #FFC414 with an #FFF2A0 shine, happy expression.
26. **Moon (done for today)**: a sleepy crescent moon with closed eyes, pale cream #FFFAEE, a small star beside it.

**Win-screen chips** (smaller, simpler; add "simple, minimal detail")
27. **Time**: a round alarm clock, cream body, gold bells.
28. **Grade**: a target with a lily pad at its bullseye.
29. **Flawless**: a sparkling clear gem, teal tint.
30. **Unaided (no hints)**: a light bulb with a soft lime "no" ring around it.
31. **Combo**: a chunky lightning bolt, gold #FFC414.
32. **League points**: a round gold medal on a crimson ribbon.
33. **Graduation**: a little mortarboard cap on a lily pad.

**Achievements** (one per badge, in `src/meta.js`)
34. **first**: a baby frog taking its first hop off a lily pad.
35. **ten**: a sprig of three pond leaves.
36. **fifty**: a pink lotus #F3637E fully open.
37. **hundred**: a big lily pad with a gold ring around it.
38. **marsh**: a frog wearing a tiny gold crown.
39. **perfect10**: one fat gold star.
40. **perfect50**: a cluster of three gold stars, sparkling.
41. **streak3**: the streak flame, small.
42. **streak7**: a rounded calendar page with a lily-pad stamp.
43. **streak30**: the gold trophy with a flame on top.
44. **hard**: a frog flexing a tiny arm.
45. **peak**: a rounded mountain with a lily pad on the summit.
46. **super**: a curling cartoon wave, pond blue #129ED6.
47. **combo**: the gold lightning bolt with a lime trail.

**League tiers** (in `src/league.js`; a ladder from tiny to grand, so make each one a bit bigger and shinier)
48. **Tadpole**: a frog egg cluster, translucent jelly.
49. **Froglet**: a tadpole with tiny legs.
50. **Reedling**: a sprig of reeds.
51. **Skipper**: a water droplet with a smile.
52. **Diver**: a cluster of bubbles.
53. **Treefrog**: a small green frog clinging to a leaf.
54. **Bullfrog**: a big round frog, proud pose.
55. **Pondkeeper**: a pink lotus #F3637E with a gold centre.
56. **Heron-dodger**: a single feather with a frog's footprint on it.
57. **Pond King**: a frog on a lily-pad throne wearing a gold crown.

## 5. Button and panel prompts (replacements for the fd sprites)

These must slice cleanly, so ask for flat-sided shapes:

> Pixar-style 3D mobile game button, empty with no text or icon, front view, perfectly
> symmetrical, flat straight top and bottom edges so it can be stretched horizontally,
> pill shape with fully rounded ends, thick cream outer rim #FBEBCB with a soft
> peach edge, a recessed inner bevel line, glossy top highlight band, slight soft
> drop shadow under it only, on pure white, 1024×512. Body colour: **<COLOUR>**.

Make one in each body colour:
- **Lime** (primary / Play): gradient #D2FF6B → #6FD11B → #3E9B0B.
- **Blue** (secondary): gradient #8EDBFF → #1E98F2 → #0F63C8.
- **Gold** (Buy / Collect): gradient #FFF2A0 → #FFC414 → #E58A00.
- **Crimson** (destructive / ghost alternative): gradient #F3637E → #D82B3F → #A51C2E.
- **Grey** (disabled): gradient #E8E4DC → #BDB6AA.

Plus:
- **Round icon button**: the same rim and bevel as a perfect circle, teal body #7CF6EE → #12BFC6 → #08818C, 512×512.
- **Square tool button** (power-up tray): a rounded square with a cream rim and a white-to-pale-blue body, 512×512.
- **Dialog panel**: a tall rounded-rectangle panel, cream paper #FFFAEE → #FBEBCB, a thick crimson rim #D82B3F, an inner bevel, flat sides for 9-slicing, 768×1024.
- **Dialog title banner**: a curved ribbon banner in crimson #D82B3F with cream edge stitching, empty, 1024×384.
- **Progress bar**: an empty recessed rounded track in brown #5A2A16 at 40% opacity, plus a separate lime #6FD11B glossy fill piece with rounded ends, 1024×128 each.
- **Toast**: a soft rounded speech-pill, white with a gold #FFC414 rim, 1024×256.

## 6. Sprite-sheet prompts (one prompt per sheet)

A single sheet of all 57 icons comes out small and muddy, and the generator starts
mixing up items. So it is five sheets, each in a fixed grid, read left to right and
top to bottom. A fixed order is what makes each sheet checkable item by item.

Every sheet prompt = **STYLE** + **LAYOUT** + its item list.

**STYLE**
> Bright, saturated, highly detailed Pixar-style 3D game icons, soft toy-like
> vinyl/clay material, chunky rounded shapes, glossy top highlights, soft rim light,
> gentle subsurface glow, warm sunny lighting from top-left, cheerful frog-pond
> theme. Every icon in exactly the same style, lighting, camera angle (slight 3/4
> front) and level of detail. Palette: lime #6FD11B, gold #FFC414, lotus crimson
> #D82B3F, teal #12BFC6, sky blue #1E98F2, cream #FBEBCB, brown #5A2A16.

**LAYOUT**
> A sprite sheet on a pure flat white background (#FFFFFF), square image, an exact
> grid of equal cells (size given below), one icon centred in each cell, each icon
> filling about 75% of its cell, wide empty white gutters, nothing touching or
> crossing a cell edge, no grid lines, no labels, no text, no letters, no numbers,
> no shadows on the background. Order is left to right, top to bottom, exactly as listed.

**Sheet A: core UI, 4×4 grid**
> 1 thick gold coin with a lily pad embossed on its face · 2 plump orange-gold flame
> with a tiny leaf at its base · 3 fat glossy gold five-point star with rounded tips ·
> 4 the same star in frosted translucent white glass, empty · 5 plump glossy lotus-crimson
> heart like a gummy · 6 the same heart flat matte grey-pink, slightly deflated ·
> 7 chunky cream padlock with a gold shackle and a leaf-shaped keyhole · 8 lime gift box
> with a gold ribbon bow and a lily leaf in the bow · 9 fat rounded cream X with a crimson
> outline · 10 fat rounded lime check mark with a dark green outline · 11 fat rounded
> cream left arrow with a brown outline · 12 chunky cream gear with a teal centre ·
> 13 glowing gold light bulb with a tiny leaf on top · 14 rounded white play triangle
> inside a puffy lime ring · 15 teal cartoon speaker with sound waves · 16 the same teal
> speaker with a crimson slash and no waves

**Sheet B: power-ups, navigation and win chips, 4×4 grid**
> 1 friendly teal dragonfly with big glossy eyes and iridescent wings, mid-flight with a
> sparkle trail · 2 rounded teal shield with a cream rim and an embossed frog face ·
> 3 tiny glowing pond fairy with gauzy wings cradling a small crimson heart, gold glow ·
> 4 smiling gold cartoon sun with rounded rays · 5 round friendly lime frog face, big
> glossy eyes, front view · 6 tiny rounded cottage with cream walls and a lily-pad roof ·
> 7 chunky gold trophy cup with a lily leaf on the front · 8 three rounded bar-chart
> pillars (lime, blue, gold) standing on a lily pad · 9 rounded teal phone with wobble
> lines on each side · 10 chubby happy goldfish with a bright shine · 11 sleepy cream
> crescent moon with closed eyes and a small star · 12 round cream alarm clock with gold
> bells · 13 target with a lily pad at the bullseye · 14 sparkling clear gem with a teal
> tint · 15 chunky gold lightning bolt · 16 round gold medal on a crimson ribbon

**Sheet C: achievements, 4×4 grid**
> 1 baby frog hopping off a lily pad · 2 sprig of three pond leaves · 3 fully open pink
> lotus · 4 big lily pad ringed in gold · 5 frog wearing a tiny gold crown · 6 one fat
> gold star · 7 cluster of three sparkling gold stars · 8 small plump orange-gold flame ·
> 9 rounded calendar page with a lily-pad stamp · 10 gold trophy with a flame on top ·
> 11 frog flexing a tiny arm · 12 rounded mountain with a lily pad on the summit ·
> 13 curling cartoon pond-blue wave · 14 gold lightning bolt with a lime trail ·
> 15 little mortarboard cap on a lily pad · 16 gold light bulb inside a soft lime
> "no" ring

**Sheet D: league tiers, 5 columns × 2 rows (wide image, 5:2)**
Each one a little bigger and shinier than the one before.
> 1 translucent jelly frog-egg cluster · 2 tadpole with tiny legs · 3 sprig of reeds ·
> 4 smiling water droplet · 5 cluster of bubbles · 6 small green frog clinging to a leaf ·
> 7 big round proud bullfrog · 8 pink lotus with a gold centre · 9 single feather with a
> frog footprint on it · 10 frog on a lily-pad throne wearing a gold crown

**Sheet E: buttons and panels, 3 columns × 4 rows**
Use STYLE, but swap the LAYOUT's "each icon filling about 75%" for: *"every button
empty with no text or icon, perfectly symmetrical, front view (not 3/4), pill
buttons with flat straight top and bottom edges so they can be stretched sideways"*.
> Row 1: lime pill button · blue pill button · gold pill button.
> Row 2: crimson pill button · grey disabled pill button · round teal button.
> Row 3: rounded-square tool button with a white-to-pale-blue body · tall cream paper
> dialog panel with a thick crimson rim · crimson ribbon title banner with cream stitching.
> Row 4: empty recessed brown rounded progress track · glossy lime progress fill with
> rounded ends · white rounded toast pill with a gold rim.
> Every button has a thick cream rim, a recessed inner bevel line and a glossy top band.

### What the audit of a returned sheet checks
1. **Count and order**: the right item in every cell, none missing, none duplicated.
2. **Cutting**: a white gutter round every item, nothing touching a cell edge, a pure
   white background with no shadow pooling, no stray text or numbers.
3. **Palette**: the named hexes are close enough (sampled), and the same item matches
   across sheets (the coin gold equals the star gold, and so on).
4. **Style match**: the same lighting, angle and finish on every item and every sheet.
5. **Small-size test**: each icon is still readable at 48 px and at 24 px.
6. **Buttons**: symmetric, with the top and bottom edges straight across the middle so
   9-slice works, and no text baked in.

## 7. Cut (2026-11-18)

The five returned sheets are kept in `art_reference/ui_sheets/` (A–E) and were cut
with `tools/cast/cut-sheet.mjs` into `src/assets/ui/`. They are wired in through
`UiIcon` in `art.jsx` and the "PAINTED UI ART" section at the end of `toon.css`.
Not used yet: frame/banner, btn-round-teal, btn-tool, progress-track/fill.

**Candy recolour (2026-11-19):** `tools/cast/recolour-frames.mjs` writes `btn-green`
(primary, from btn-lime), `btn-orange` (secondary, from btn-gold), `panel-violet` (dialogs,
from panel), and `btn-sky` / `btn-red` (not used yet). The originals are kept.

- `icons/` (256×256): coin, flame, star, star-empty, heart, heart-empty, lock, gift, close,
  check, back, gear, hint, play, sound-on, sound-off, power-reveal, power-shield,
  power-life, nav-daily, nav-frogs, nav-home, nav-league, nav-stats, haptics,
  golden-fish, moon, chip-time, chip-grade, chip-flawless, chip-combo, chip-league
- `ach/` (256×256): named by achievement id in `meta.js` (first … combo), plus
  graduation and chip-unaided
- `tiers/` (256×256): tadpole, froglet, reedling, skipper, diver, treefrog, bullfrog,
  pondkeeper, heron-dodger, pond-king (the order of `TIERS` in `league.js`)
- `frame/` (native size, for 9-slicing): btn-lime/blue/gold/crimson/grey,
  btn-round-teal, btn-tool, panel, banner, progress-track, progress-fill, toast

Still open from the audit: progress-fill has its own rim (regenerate rimless or
draw the fill in CSS); power-life is muddy at 24 px; nav-frogs should be Pip's own
face (`assets/faces/classic-idle.webp`); streak3 should reuse icons/flame.

## 8. Home HUD icon set (2026-11-19, the glass HUD pass)

The bars no longer put icons on blue spheres: every tab and counter icon now stands
on its own over dark glass, at up to ~1.25x, so the set must read as one family at
512 px. Most of today's art already fits (no backplate, 3/4 view, top-left light):
**nav-home** (pond cottage), **nav-league** (gold trophy with a lily pad), **nav-stats**
(bars rising from a lily pad), **flame**, **coin**, and **nav-frogs** (Pip's face, from
`assets/faces`). Two do not, and need a new render:

Add to the shared style block for this set: *same 3/4 camera, key light top-left plus
a cool rim light from the back right, soft ambient occlusion under the object, chunky
rounded forms, saturated candy colours, no outlines, no circle or plate behind it,
reads clearly on a dark navy background.*

- **nav-daily**: a chunky sun-calendar: a cream tear-off calendar block with a golden
  sun face (smiling, closed happy eyes) rising out of its top edge, a small green lily
  pad with a pink lotus on the calendar page instead of a date number. Gold
  #FFF2A0 / #FFC414 / #E58A00, cream #FFFAEE / #FBEBCB, lily green #6FD11B.
- **gear**: a thick glossy settings cog with 8 rounded teeth, deep teal #12BFC6 body with
  a gold #FFC414 centre cap and a small lily-pad emblem on the cap; must stay readable
  at 40 px on dark glass (today's cream gear washes out next to the white numbers).

Cut each with `node tools/cast/cut-art.mjs <in> src/assets/ui/icons/<name>.webp --size=512 --margin=0.04`.
