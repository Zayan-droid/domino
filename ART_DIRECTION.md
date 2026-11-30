# Domino Path — art direction

> **Revised 2026-11-19 (Home HUD pass): this note overrides the "Chrome = electric violet"
> line below for Home's two bars.** Home now sits on painted activity scenes that change
> every launch, so its chrome must suit any of them:
> - **Glass, not violet:** deep indigo-navy `--chrome-glass` rgba(28,20,78,0.78) with
>   `backdrop-filter: blur(10px) saturate(1.3)`, a light inner rim on top (`--chrome-rim`),
>   a soft dark drop (`--chrome-drop`). A scene may override `--chrome-glass`. No gold rail, no
>   dividers. Text on it is white, stroked in `--chrome-ink` #120A3C.
> - **Top HUD = floating capsules:** avatar badge (gold ring kept), streak capsule, coin
>   capsule with a green "+" bump (opens Customize), and the gear in a small rounded-square
>   glass button. The 3D flame and coin are ~1.35x the capsule and overhang its left end.
> - **Bottom = a floating dock** with rounded top corners. Tabs are standalone 3D icons
>   (no blue sky spheres) that stand up out of the dock; the current tab is 1.25x, lifted on
>   a soft gold spotlight with a wobble; the rest 0.9x and a little muted; all labelled. A
>   red dot marks news (the Daily is ready). Spring on tap: `--spring`
>   cubic-bezier(.34,1.56,.64,1).
> - The violet `--cr-*` chrome stays everywhere else (screen headers, dialog frames), and
>   Pip blue stays the main colour of the side screens. The old bars are in
>   `legacy/pre-hud-revamp/`.

> **Revised 2026-11-19 (CANDY colour pass): this note overrides the colour notes below.**
> Toon Blast's colours are gone; its layout (the hub, the bars, the tab-screen headers)
> stays. Colour now comes from **Fluffy Drop** (chrome) and **Meowdoku** (bodies), every
> hex sampled off their sprites (`D:\research2\fluffy_drop`, the Meowdoku report):
> - **Chrome = electric violet trimmed in gold** (FD's dialog banner): Home's bars, the
>   bottom nav (selected slot lilac), screen headers, dialog frames. Tokens `--cr-*`
>   (the chrome role) and `--cr-ink`, the darkest violet, which outlines display text.
> - **Bodies = Meowdoku's warm cream**; wells and popovers too (`--cream-*`, `--surface`).
> - **Buttons = FD's glossy set**: green = go, orange = the other way (Meowdoku's
>   primary orange), sky = round icon buttons, red = close, gold = currency. The painted
>   frames are recoloured, not redrawn: `tools/cast/recolour-frames.mjs` (OKLCH key-colour
>   shift that keeps the painted shading) → `btn-green/orange/sky/red`, `panel-violet`.
> - **Text**: ink on cream is deep indigo `--indigo` (11:1), not brown; display text is
>   candy gold or white, outlined and dropped in `--cr-ink`. Play-screen text is violet
>   `--ref-text` #4A2DB8; the play page, board card, pills and patch colours stay Meowdoku's.
> - **Pip's sky (same day, second step): `--pip` #74D2FB**, the flat blue behind Pip's
>   renders (`tools/cast/cheer-source.webp`), is the main colour of every screen over the
>   game and of the side screens: the win screen, pause, out of lives, the rules and
>   how-to dialogs, the power-up sheets, the splash, Stats/League/Customize, and the Home
>   settings and streak popovers (Pip-blue cards with white rows). Dialog panels stay cream
>   in the violet frame, headed by the candy letters (`CandyBanner`, `size="dialog"`).
> - **Win screen** = flat Pip's sky, no glow or rays behind the frog ("no sun"), and the **pond-complete banner**
>   (`src/WinBanner.jsx`): FD's level-complete form — two rows of gold letters with a lilac
>   outline and plum 3D foot, each row on a lilac brush smear with splats, popping in one
>   letter at a time — built from live Fredoka type and our own brush paths, no FD art.

> **Revised 2026-11-06 (second pass), and this note overrides anything below it:**
> - **Play screen = Meowdoku's game page**: round back button · Pond · Score · round
>   gear; a frog pill with the hop count and a hearts pill; the three-rule card; a
>   white board card; round tool buttons with red count badges along the bottom.
> - **The board = our original one**: the 16 flat bright patch colours (`tints.js`),
>   no gummy tiles, no glyphs, no dark backing. Toon Blast board assets are NOT used.
> - **Colour impact = Toon Blast's, in our hues**: a bright sunny pond world, and
>   Toon Blast's crimson chrome role played by a lotus **raspberry** (`--cr-*` in
>   `src/toon.css`), with cream bodies, glossy lime/blue buttons, teal icon buttons.
> - **No roadmap.** The home hub (`src/Home.jsx`) is Toon Blast's: an illustrated
>   pond with the frog cast staged on lilypads, a top bar, one big "Pond N" button
>   and a five-button bottom bar.
> Sections 2's "six patch families" and the dark board backing below are superseded.


Domino Path follows Toon Blast's **asset philosophy and colour impact**, studied in
`art_reference/` (see its README and `00_palette_and_style/STYLE_GUIDE.md`). We copy
**principles, roles and production rules — never pixels, characters, symbols or names.**
Nothing from `art_reference/` ships; every asset here is our own inline SVG/CSS.

## 1. Rendering — "soft 3D paint-over"

- **One light, top-left**, on everything: tiles, pads, frogs, buttons.
- **No ink outlines on art.** A silhouette comes from a darker *same-hue* rim
  (Toon Blast measures edges only ~10–20 % darker than fills). Text is the only
  stroked thing.
- **Gummy volume:** a glossy specular near the top-left, a slightly darker top
  bevel lip, a soft core shadow low-right, a deep rim. Pillow-rounded corners
  (~20 % of width). Nothing sharp is interactive.
- **Contact shadows are separate** soft, dark, low-alpha ellipses under objects.
- **Glow is an overlay**, not baked in (selection, hint, win sparkle).

## 2. Colour

- **Pieces are pure, near-max chroma.** Each family is a 5-step ramp:
  shadow · bottom band · mid · top band · highlight. Shadows shift to a darker,
  warmer neighbour hue; highlights to a lighter neighbour (blue → cyan, red → coral).
- **Six patch families, each with its own embossed pond glyph** (colour-blind
  redundancy):

  | Family | Glyph (ours) |
  |---|---|
  | Yellow | sun |
  | Red | mushroom |
  | Blue | ripple |
  | Purple | snail shell |
  | Orange | flower |
  | Teal | fish |

  Green is deliberately not a patch colour: green belongs to the lilypads and the
  hero frog, so a pad always reads against its patch. Touching patches never share
  a family (`tints.js`).
- **The board sits on a dark translucent backing** with a thin light rim, so the
  pieces are the brightest thing on screen.
- **The world sits back:** backgrounds are lower in saturation and value than the
  pieces (Toon Blast: ~0.55 vs 0.76 value).
- **UI chrome roles:** crimson header/frames · cream parchment bodies · **glossy lime
  green = primary** · glossy blue = secondary · red circle + white ✕ = close/destructive
  · teal circles = round icon buttons · gold = currency/reward · red heart = lives.

## 3. Type

Fredoka (bold, OFL, already bundled) as the one display face, used as a small preset
library instead of many fonts:
- **Titles:** cream/white fill, thick outline in the panel's dark shade, drop shadow.
- **Button labels:** cream fill, outline matching the button's dark rim.
- **Numbers:** white with a dark brown stroke.

## 4. The cast — frog species

Toon Blast's rule: **contrasting body types and colour temperatures, each with one
clothing accent, readable at 64 px.** Our cast follows it with frog species (all
original designs, names and markings):

| Frog | Species | Body | Colour key | Accent | Unlock |
|---|---|---|---|---|---|
| **Pip** (hero) | green tree frog | compact, big domed eyes | warm lime | orange T-shirt, lily-pad emblem | start |
| **Boris** | bullfrog | heavy, wide jaw | olive + cream belly, dark spots | purple tank top and cap, sunglasses, gold chain | 5 ponds |
| **Indi** | blue poison dart frog | slim, sporty | cobalt with black spots | red headband, headphones, whistle, red sneakers | 15 ponds |
| **Rosa** | tomato frog | round as a ball | tomato red, cream belly | heart sunglasses, yellow flower, pearls, teal bag | 30 ponds |
| **Goldie** | golden mantella | tiny, sleek | golden yellow, black eye mask | blue beanie, scarf and mittens, white earmuffs | 60 ponds |
| **Spike** | horned frog | huge mouth, brow horns | violet + plum spots, lavender belly | star sunglasses, studded vest, orange bandana | 120 ponds |
| **Nova** | glass frog | delicate, see-through belly | pearly pink, gold eyes and spots | star antennae, goggles, starry scarf and cape | 230 ponds |

Every frog is **painted art of its own** (2026-11-19): six renders per species in
`tools/cast/<id>/` (full-body hero, a 3 × 2 face sheet, leap, cheer and two drum
beats), cut and placed into `src/assets/{cast,faces,poses}` by
`tools/cast/paint-cast.mjs --src=tools/cast/<id> --only=<id>`. The equipped frog
plays every pond, the win screen, the tutorial coach and every small face.

## 5. Production rules

- Pieces are drawn on a 100-unit box, authored for ~1:1 at 1080p.
- Every interactive object has states (idle, hint, pressed, wrong, win).
- Difficulty skins retint chrome by swapping token sets (normal / HARD / SUPER HARD),
  like Toon Blast's red → blue → violet dialogs.
