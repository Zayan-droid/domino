# Frog cast — generation prompts, one step at a time

Go in order and don't move on until the current step looks right. Each step
says which earlier image to attach as the reference. The design rules are in
`FROG_BRIEF.md`.

Save each result as `tools/cast/<folder>/<file>`. Folder names are the species
ids the game uses:

| Folder | Frog | Look |
|---|---|---|
| `classic` | **Pip** | Orange T-shirt, no accessories |
| `lagoon` | Boris | Hip-hop bullfrog |
| `gold` | Indi | Sporty dart frog |
| `coral` | Rosa | Glam tomato frog |
| `violet` | Goldie | Cosy winter mantella |
| `midnight` | Spike | Rock-and-roll horned frog |
| `prism` | Nova | Space-age glass frog |

## The two blocks every prompt uses

Paste these where a prompt says **[STYLE]** and **[AVOID]**.

**[STYLE]**

> Pixar-style 3D render of the official mascot character of a hit mobile puzzle
> game, as it would appear on the app icon, the store page and the title screen.
> A bold, instantly readable silhouette; chunky, rounded, hand-sculpted
> vinyl-toy proportions; big expressive hands; simple appealing shapes that
> read clearly at a small size. Bright cheerful
> saturated colours, highly detailed: glossy skin with a soft subsurface glow,
> very fine skin texture, crisp detail on every accessory. Soft studio key light
> from the top-left, a gentle rim light, a glossy highlight on the head. Warm,
> happy, full of energy. No outlines. Front-facing, centred, the whole figure in
> frame with a little space around it. No ground shadow, no props unless
> described, no text, no watermark.

**[AVOID]** (use as the negative prompt if your tool has one, otherwise add it to
the end of the prompt as "Do not include: ...")

> half-closed eyes, droopy or heavy eyelids, sleepy, stoned, dazed, smug or
> sly look, red or bloodshot eyes, slit pupils, lanky body, long thin arms and
> legs, a tiny body under a huge head, stubby little legs, a round bean-shaped
> body, huge thighs, deep squat or crouch, knees bent outward, webbed feet,
> webbing between fingers or toes, long splayed toes, ball-shaped finger or toe
> tips, realistic frog anatomy, adult proportions,
> creepy, gross, slimy, pink
> blush circles on the cheeks, a thin dark V-shaped mouth line, striped shirt,
> bow tie, red-and-white clothing, felt or fabric skin, plush toy, flat 2D
> cartoon, outlines, text, logo

If the tool refuses "Pixar-style", change the first line of [STYLE] to "High-end
3D animated feature-film character render". The rest of the block carries the
look.

---

## Part 1 — Pip

### Step 1 · `classic/hero-source.webp` — design the frog (no reference)

> [STYLE] Pip, a cute green frog, the game's mascot, a sporty bouncy little
> character. About two and a half heads tall: a big rounded head; a puffed-out
> chest and a round cream belly; sturdy medium-length legs, smooth and rounded,
> in proportion with the body; neat rounded cartoon feet, each with three
> short chunky toes; arms that reach to the hips, ending in big hands. Two large
> round white eyes sitting on top of the head like domes, each with a big glossy
> black pupil and a bright white catchlight, wide open and looking straight at
> the viewer. A wide happy open-mouth smile showing a little pink tongue, two
> tiny nostril dots, no blush. Bright glossy lime-green skin, a soft cream throat
> and belly, a few darker green freckles on the top of the head. Detailed limbs:
> thick rounded arms and legs with soft knees and elbows, darker green spots
> along the outside of the arms and legs, a lighter cream-green underside on
> each limb, four chunky rounded fingers with softly rounded glossy tips, no
> webbing anywhere.
> Wearing a solid bright orange short-sleeve T-shirt with a small white lily-pad
> emblem on the chest, rolled sleeves, the belly showing a little below the hem.
> Standing upright on both feet, feet a little apart, knees only slightly bent
> in a light bouncy stance; one hand raised high in a big wave, the other on its
> hip; confident and excited to play. Plain pure white background. Portrait
> format 4:5.

Generate several, pick the one that looks most original and appealing, and use
it as the reference for everything after.

**If the face is right but something else isn't,** don't regenerate: use the
tool's Edit on that image and change only the part that's wrong. For example:

> Keep the head, face, eyes, smile, T-shirt, arms, pose and colours exactly the
> same. Change only the legs and feet: sturdy medium-length legs in proportion
> with the body, standing upright with the knees only slightly bent, feet a
> little apart. Neat rounded cartoon feet with three short chunky toes each, no
> webbing, no ball-shaped toe tips. Make the fingers simple and chunky with
> softly rounded tips, no ball-shaped tips.

**If a result is off,** fix it with one extra sentence rather than rewriting:

- Sleepy or shifty eyes → "Eyes fully open and round, no eyelids showing, big
  catchlights, bright and alert."
- Looks like a children's book, not a game → "Game mascot render: bolder
  shapes, stronger rim light, punchier colour, a heroic confident pose."
- Too tall or realistic → "Shorter and rounder, like a vinyl toy; simplified
  smooth shapes."
- Too much like a plush toy or a baby → "Glossy frog skin, not fabric; lively
  and mischievous, not a baby."
- Looks like a famous frog → check `FROG_BRIEF.md` section 1 and change the
  feature it borrowed.

### Step 2 · `classic/faces-source.webp` — six moods (reference: Step 1)

> [STYLE] Expression sheet of the frog in the reference image: the head only,
> cut off just below the chin, no body, no T-shirt, no hands. Exactly six heads
> in a grid of 3 columns and 2 rows, every head the same size, facing straight
> forward, in the same place in its cell, evenly spaced on a plain pure white
> background with clear space between them. Top row, left to right:
> (1) idle — a friendly closed-mouth smile, eyes open, looking at the viewer;
> (2) blink — exactly the same as idle, but both eyes closed: green eyelids
> pulled down over the white eye domes, shown as happy curved lines;
> (3) look — same smile, both pupils turned up and to the right, curious.
> Bottom row, left to right: (4) happy — a big open grin showing the pink
> tongue, eyes open and sparkling; (5) cheer — eyes squeezed shut into upward
> arcs, mouth wide open and beaming, pure joy; (6) worried — small green brows
> raised above the eyes, pupils small, a little round "oh" mouth. Same frog,
> same green, same freckles in all six. Landscape format 3:2.

If the tool can't keep a clean grid, make the six heads one at a time instead,
each as an **Edit of the hero image**, square, on white:

> Show only the head of this frog, cut off just below the chin, facing straight
> forward, centred, on a plain pure white background. Keep the face, colours and
> freckles exactly the same. Expression: [one of the six above].

I'll put the sheet together from the six.

### Step 3 · `classic/leap-source.webp` (reference: Step 1)

> [STYLE] The frog in the reference image, same T-shirt, leaping joyfully
> straight up mid-air, seen from the front. Head upright and facing the viewer,
> eyes open wide and bright, mouth wide open in a happy shout showing the pink
> tongue. Both arms flung out wide to the sides, hands open, the hands lower
> than the top of the eyes. Knees tucked up under the body, feet dangling below.
> The frog fills most of the frame with a little space around it. Plain flat
> sky-blue background, no shadow. Square format.

The game lines the leap and the cheer up by the tops of the eyes, so the eyes
must be the highest point in both: hands out to the sides, never above the head.

### Step 4 · `classic/cheer-source.webp` (reference: Step 1)

> [STYLE] The frog in the reference image, same T-shirt, just landed, standing
> on both feet facing the viewer, celebrating a win. Head upright, eyes squeezed
> shut into happy upward arcs, mouth wide open and beaming with the pink tongue
> showing. Both arms raised out wide to the sides in victory, hands open, the
> hands lower than the top of the eyes. Same size and camera as the leap image.
> Plain flat sky-blue background, no shadow. Square format.

### Step 5 · `classic/drum-a-source.webp` (reference: Step 1)

> [STYLE] The frog in the reference image, same T-shirt, sitting behind a wide
> round drum and playing it, facing the viewer. The drum fills the bottom of the
> picture, about two thirds of the image wide: a cream drum skin on top, a wide
> shiny gold rim with round gold studs, a warm brown wooden body below. Only the
> frog's head, shoulders and chest show above the drum. Eyes squeezed shut into
> happy arcs, mouth wide open singing, pink tongue showing. Its left hand
> (on the right of the picture) is down, flat on the drum skin; its right hand
> (on the left of the picture) is raised beside its head, lower than the top of
> the eyes. Plain flat sky-blue background, no shadow. Square format.

### Step 6 · `classic/drum-b-source.webp` (reference: Step 5)

> Exactly the same image as the reference — same frog, same face, same drum,
> same size and position, same camera — but the hands swapped: its right hand
> (on the left of the picture) is down, flat on the drum skin, and its left
> hand (on the right of the picture) is raised beside its head, lower than the
> top of the eyes. Change nothing else.

---

## Part 2 — the rest of the cast

Do one frog at a time. For each frog, run Steps 1–6 again with two changes:

1. **Step 1:** use the frog's own prompt below instead of Pip's, and attach
   **Pip's Step 1 image** as the reference, so the body, face and eye shape stay
   the same family. Each frog wears its own outfit instead of Pip's orange
   T-shirt.
2. **Steps 2–6:** attach **that frog's own Step 1 image** as the reference, and
   add this sentence to each prompt:
   > Keep every accessory exactly as in the reference.

Rules for the accessories, in every file:

- **The eyes and mouth stay uncovered.** The faces carry the moods. Sunglasses
  sit pushed up on the head or perched on a cap, never over the eyes.
- **Big and chunky**, so they still read when the face is shown at 64 px.
- **The same accessories in all six files** of that frog.

### Boris · `lagoon` — hip-hop bullfrog

> [STYLE] Boris, a new character from the same game and the same 3D style as
> the frog in the reference image, but a different frog species: a big, heavy
> bullfrog, the same height as the reference frog but much wider and heavier —
> broad shoulders, a big round belly, thick strong arms and legs, a wide jaw and
> a round puffed throat sac under the chin. Deep olive-green skin with darker
> olive blotches on the head, back, arms and legs, a cream throat and belly.
> The same eyes as the reference frog: two large round white eye domes on top
> of the head, big glossy black pupils, a bright catchlight, wide open. A wide
> confident grin, mouth closed, no blush. Accessories, big and chunky: a purple
> snapback cap worn backwards, shiny gold aviator sunglasses resting on the
> cap's brim (not over the eyes), a thick gold chain necklace with a big
> lily-pad pendant, a chunky gold wristwatch, a purple-and-white basketball
> jersey vest, no number or lettering, instead of the T-shirt. Standing on both feet
> in the same pose as the reference frog: one hand raised high in a big wave,
> the other on its hip. Plain pure white background. Portrait format 4:5.

### Indi · `gold` — sporty dart frog

> [STYLE] Indi, a new character from the same game and the same 3D style as
> the frog in the reference image, but a different frog species: a slim, sporty
> blue poison dart frog, a little shorter and slimmer than the reference frog,
> with lean athletic arms and legs. Glossy bright cobalt-blue skin with bold
> round black spots on the head, back, arms and legs, a paler sky-blue throat and
> belly. The same eyes as the reference frog: two large round white eye domes on
> top of the head, big glossy black pupils, a bright catchlight, wide open. A
> big energetic open smile, no blush. Accessories, big and chunky: a bright red
> sweatband headband worn across the forehead just below the eye domes, red
> sweatband wristbands on both wrists, red high-top sneakers with white laces,
> small white headphones resting around the neck, a silver whistle on a red
> cord, and a bright yellow sports tank top with a thin red trim instead of the
> T-shirt. Standing on both feet in the same pose as the reference frog: one
> hand raised high in a big wave, the other on its hip. Plain pure white
> background. Portrait format 4:5.

### Rosa · `coral` — glam tomato frog

> [STYLE] The same frog design as the reference, as a different frog species: a
> round chubby tomato frog, glossy tomato-red skin, cream belly, dark eyes with
> long lashes. Accessories: a big yellow flower tucked behind one eye, pink
> heart-shaped sunglasses pushed up on top of the head, a string of large pearls,
> sparkly gold bangles, a small teal handbag over one arm. Standing, waving hello
> with its right hand, sweet smile. Plain pure white background. Portrait format
> 4:5.

### Goldie · `violet` — cosy winter mantella

> [STYLE] The same frog design as the reference, as a different frog species: a
> tiny sleek golden mantella frog, saturated golden-yellow skin with a black
> mask across the eyes, dark eyes. Accessories: a long chunky-knit blue muffler
> wrapped twice around the neck with tassels, a blue knitted beanie with a big
> white pom-pom, fluffy white earmuffs, small blue mittens. Standing, waving
> hello with its right hand, bright smile. Plain pure white background. Portrait
> format 4:5.

### Spike · `midnight` — rock-and-roll horned frog

> [STYLE] The same frog design as the reference, as a different frog species: a
> horned frog with a huge wide mouth and two pointed horns above the eyes, jade
> green skin with brown blotches, orange-gold eyes. Accessories: a black
> studded leather vest, a silver chain necklace and a silver chain on the belt,
> black star-shaped sunglasses pushed up between the horns, an orange bandana
> tied around the neck, black fingerless gloves, a guitar-pick earring. Standing,
> giving a rock-on hand sign with its right hand, cheeky grin. Plain pure white
> background. Portrait format 4:5.

### Nova · `prism` — space-age glass frog

> [STYLE] The same frog design as the reference, as a different frog species: a
> delicate glass frog, pale mint translucent skin with a softly see-through
> belly, big bright yellow eyes. Accessories: a deep indigo scarf covered in
> small gold stars, round silver visor glasses pushed up on the head, a glowing
> crescent-moon pendant, small silver antenna headband with star tips, a short
> indigo cape. Standing, waving hello with its right hand, dreamy smile. Plain
> pure white background. Portrait format 4:5.

---

## After each frog

- Check it against `FROG_BRIEF.md` section 1: none of the Keroppi traits crept
  back in.
- Save the prompt you used and the date in `tools/cast/provenance/` — your
  record that the design was made independently.
- Tell me when a frog's six files are in its folder. I'll cut, size and wire
  them into the game and check them at board size.
