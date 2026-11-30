# Pip — art brief for an original hero frog

**Why:** the current frog source (`tools/cast/*-source.webp`) is Sanrio's Keroppi in
all but name: eye domes on top of the head, round pink cheeks, a thin V smile, a
red-and-white striped shirt with a black bow tie. Recolouring it per species doesn't
help — every species is the same render. Pip needs a new design of our own before
the game ships publicly.

The goal is a frog nobody would mistake for an existing character, that still
reads as a frog at 64 px on a board tile.

## 1. Do not use

These are the Keroppi traits. **Decision (2026-11-18): Pip keeps Keroppi-style
eyes** — white domes on top of the head — because they make the mascot. That
is his most recognisable feature, so every other trait below must stay out,
and the sign-off in section 5 matters more, not less:

- Round pink blush circles on the cheeks
- A thin dark mouth line, especially one shaped like a wide V across the face
- A striped shirt, any bow tie, any red-and-white combination
- A head far wider than the body, sitting on a tiny bean of a body

Also stay clear of other famous frogs: no felt texture or pointed collar (Kermit),
no droopy-lipped meme face (Pepe), no military hat or star emblem (Keroro / Sgt. Frog).

Prompts and sketches must not name or reference Keroppi, Sanrio, Kermit, or
"kawaii frog mascot", and no image of those characters goes in as a reference.

## 2. Who Pip is

A **green tree frog**, the cute hero mascot of a bright mobile puzzle game: small
and quick, "always first onto the next pad". Curious, bouncy, cheerful, a bit of
a show-off when it wins. Kid-friendly first: wide-awake eyes and a big smile.

| Feature | Pip | (Keroppi, for contrast) |
|---|---|---|
| Eyes | Large round **white domes on top of the head**, big glossy black pupils, a bright catchlight, wide open. Never half-closed or heavy-lidded (it reads as sleepy or stoned). Kept on purpose (section 1) | The same |
| Snout | A short rounded snout with two tiny nostril dots | Flat face |
| Mouth | A wide happy open smile with a little pink tongue; opens round for cheer and worried | Long thin V line |
| Cheeks | No blush. Cream throat and belly instead | Pink circles |
| Markings | A short darker stripe behind each eye and a few tiny freckles on the head and back | Dark spots on the sides |
| Hands and feet | Big hands with four chunky fingers, softly rounded glossy tips; neat rounded cartoon feet with three short chunky toes. **No webbing, no ball-shaped tips.** Limbs detailed: soft knees and elbows, darker spots along the outside, a lighter underside | Mitten hands |
| Body | A sporty, bouncy mascot, about 2½ heads tall: puffed chest, round belly, sturdy medium-length legs in proportion with the body, arms to the hips. Stands upright, knees only slightly bent. Not lanky, not squatting, not realistic | A head far wider than a tiny bean body on stubby legs |
| Clothing | A **solid bright orange T-shirt** with a small white lily-pad emblem, rolled sleeves. No stripes, no bow tie, no red | Red-and-white striped shirt + bow tie |
| Skin | Warm lime green, smooth with a faint satin sheen, very fine texture | Pebbly lime |

Keep the colour key from `ART_DIRECTION.md` §4 (warm lime).

**The rest of the cast** are other frog species built from Pip's body and face,
each **loaded with accessories** (sunglasses, caps, mufflers, chains...). Because
accessories can't be painted on by recolouring, each species is generated as its
own set of six files with Pip's hero as the reference. The prompts, one step at a
time, are in `FROG_PROMPTS.md`.

## 3. Rendering

House style, `ART_DIRECTION.md` §1:

- Soft 3D "gummy" paint, **one light from the top-left**
- **No ink outlines** — the silhouette comes from a darker rim of the same green
- A glossy highlight near the top-left of the head, a soft shadow low-right
- **Front-facing**, no perspective tilt, no cast shadow on the ground
- Green appears **only on the frog's skin** — no leaves, grass or green props

## 4. Files to deliver

Same files, names and layout as today, so `tools/cast/paint-cast.mjs` can repaint
the cast:

| File | Content | Background |
|---|---|---|
| `hero-source.webp` | Full body, standing, one hand waving, ~1200 px tall | Transparent, or pure white (cut off with `cut-art.mjs`) |
| `faces-source.webp` | **3 × 2 sheet of heads only**, left to right then the next row: idle, blink, look, happy, cheer, worried. Same head size and position in every cell | Pure white |
| `leap-source.webp` | Mid-leap, arms up, legs stretched back | Flat blue |
| `cheer-source.webp` | Landed, both arms up, eyes squeezed shut, mouth open | Flat blue |
| `drum-a-source.webp` | Sitting behind a small hand drum with a **gold rim**, left paw down on the drum, right paw up | Flat blue |
| `drum-b-source.webp` | Same, paws swapped. Same drum, same size, same position | Flat blue |

The six moods (from `src/art.jsx`):

- **idle** — resting smile
- **blink** — idle with the eyes shut (laid over idle, so nothing else may move)
- **look** — eyes glance up and to the side, waiting
- **happy** — a bigger grin
- **cheer** — eyes squeezed shut, mouth open and beaming (a win)
- **worried** — brows up, eyes wide, a small "oh" mouth (a broken rule)

Every view must be the same character: same proportions, same markings, same
neckerchief.

## 5. Sign-off before it goes into the game

1. **Side by side.** Put the hero next to Keroppi, Kermit and Keroro. Show it to two
   people who haven't seen the game and ask "who is this?". If anyone names an
   existing character, change it and test again.
2. **Small size.** Shrink the idle face to 64 px. It must still read as a frog with
   a face.
3. **Records.** Keep the prompts, sketches and dates used to make it, in
   `tools/cast/provenance/`. They show the design was made independently.
4. **Clean up.** Move the Keroppi sources to `legacy/` so they can't be reused.
5. **Clearance.** Have the final design looked at by someone qualified before a
   public launch.

## 6. Notes for whoever runs paint-cast.mjs

With every species generated separately (`tools/cast/<species id>/`), the
script stops recolouring: it only cuts each file off its background, sizes and
places it the same way as today, and writes it out, for that species only:

```bash
node tools/cast/paint-cast.mjs --src=tools/cast/classic --only=classic --sheet=<dir>
```

Pip was done this way on 2026-11-18; his Keroppi-based art is in
`legacy/old-cast/keroppi-pip/`. If it is kept for anything,
it was written around the Keroppi render and needs these changes:

- **Shirt and bow tie** — `analyse()` finds the red stripes and the bow tie; with
  no shirt both come back empty. Remove that logic and recolour the neckerchief
  per species instead (each species' `acc.color` in `src/species.js`).
- **Skin** — skin is every green pixel. Orange and yellow count as the skin's
  edge blend, which is why the neckerchief must not be orange.
- **Landmarks** — `landmarks()` takes the two highest points of the silhouette as
  the eye tops and hangs the horns, hair bow and flower from them. That still
  works if the eye bumps are the highest points; check the extras land right.
- **Drum** — `drumMask()` grows the drum from its gold rim and excludes green skin,
  red stripes and the black bow tie. The red and black exclusions can go.

Then run it and look at the sheet:

```bash
node tools/cast/paint-cast.mjs --sheet=<dir>
```
