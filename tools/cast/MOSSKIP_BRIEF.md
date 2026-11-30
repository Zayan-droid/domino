> Updated 2026-11-23: the user-supplied fuzzy concept sheet is the visual baseline.
> Use short fine plush fur, matte turquoise body, soft cream belly, pink blush on
> both cheeks, exactly ONE yellow crescent on the viewer-right cheek, little arms,
> and broad three-toed lime feet. Never use plastic/vinyl material or two moons.
> Current sources and exact built-in image_gen prompts: `mosskip-fuzzy/`.
> Export with `node tools/cast/export-mosskip-fuzzy.mjs`; preserve generated alpha.
> The older white-background production instructions below are historical.
# Mosskip — new board frames

## The issue

- **He looks the wrong way.** Every v1 frame (`src/assets/mosskip/`) has the eyes
  painted looking up and to the right. The frog can sit anywhere on the board:
  on an edge in 52% of ponds, inside the board in 37%, and in a corner in only
  11%. Every pond is also dealt in one of 8 rotations and flips, so the flower
  can be in any direction. Most of the time he looks away from the route, and on
  the right edge he looks off the board.
- **The blink is a laugh.** `mosskip-blink.png` has happy ^^ eyes and a big open
  mouth. It flashes over idle every 4.6 s, so the idle face keeps jumping into a
  laugh. The eye domes also vanish, so his outline changes on every blink.
- **He can't move.** The lily pad is painted into every frame, so a bob or hop
  would move the pad too. Because of that, all of his motion is switched off: no
  idle bob, no hop on a correct move, no shake on a broken rule. The pad also
  follows him into the coach bubble, the Home avatar, the map and the tutorial
  walker.
- **The frames don't line up.** Each frame was generated on its own, so the
  outlines differ a little and he jitters when frames swap.
- **He can't be mirrored to fix the direction.** The blush and spots are on one
  side and the single crescent and leaf curl are on the other. Every direction needs
  its own frame.

## How to make the frames

- Make frame 1 first. Every other frame is an **edit of frame 1** (attach it as
  the reference), so they all match and line up.
- Save each as PNG on a white background in
  `Mosskip Everything Pack/board-skin-v2/` with the file name shown.
- If a frame is close but one thing is wrong, edit that image and name the one
  fix instead of generating it again.

---

## 1. `body-master.png`

Attach: `src/assets/mosskip/mosskip-board-idle.png`

> Edit the reference. Remove ONLY the round lime starting pad under the
> character, leaving clean white background where it was. Turn the pupils to
> look straight at the viewer: each pupil in the centre of its eye white. Keep
> everything else exactly as it is: the squat pear-shaped turquoise body wider
> than tall, cream belly, big cream eye domes bulging above the top outline,
> small open smile with pink tongue, pink blush and three dark teal spots on the
> viewer's left, two exactly one yellow crescent on the viewer's right cheek, one lime leaf
> curling to the viewer's right, lime pea toes at the front. Same size, same
> position, same camera; the toes stay on the line where they rested on the
> pad. Soft matte short-fur plush render, light from the top-left, no outlines.
> Plain flat pure white background, no pad, no floor, no shadow, no text.

*Only if the old pad (`src/assets/mosskip/mosskip-pad.png`) no longer sits
under the toes, also make `pad.png`, attaching `mosskip-board-idle.png`:*

> Draw ONLY the round raised lime starting pad with its cream ring from the
> reference, with no character, no feet and no shadow, in exactly the same
> place, size and perspective on the same square canvas. Plain flat pure white
> background, nothing else.

---

## 2–9. Gaze, one per direction

Attach: `body-master.png` for each one.

### 2. `look-n.png`: looking up

> Edit the reference. Change only the pupils: the character looks toward the
> top of the screen. Both pupils move about two-thirds of the way to the top
> edge of their eye whites, centred left to right, parallel, not crossed.
> Everything else stays exactly as in the reference: body, outline, eye whites,
> mouth, leaf, toes, markings, canvas, size, position, camera. Plain flat pure
> white background, no pad, no shadow, no text. Do not mirror the character.

### 3. `look-ne.png`: looking up-right

> Edit the reference. Change only the pupils: the character looks toward the
> top-right corner of the screen. Both pupils move about two-thirds of the way
> to the upper-right edge of their eye whites, parallel, not crossed.
> Everything else stays exactly as in the reference: body, outline, eye whites,
> mouth, leaf, toes, markings, canvas, size, position, camera. Plain flat pure
> white background, no pad, no shadow, no text. Do not mirror the character.

### 4. `look-e.png`: looking right

> Edit the reference. Change only the pupils: the character looks toward the
> right side of the screen. Both pupils move about two-thirds of the way to the
> right edge of their eye whites, centred top to bottom, parallel, not crossed.
> Everything else stays exactly as in the reference: body, outline, eye whites,
> mouth, leaf, toes, markings, canvas, size, position, camera. Plain flat pure
> white background, no pad, no shadow, no text. Do not mirror the character.

### 5. `look-se.png`: looking down-right

> Edit the reference. Change only the pupils: the character looks toward the
> bottom-right corner of the screen. Both pupils move about two-thirds of the
> way to the lower-right edge of their eye whites, parallel, not crossed.
> Everything else stays exactly as in the reference: body, outline, eye whites,
> mouth, leaf, toes, markings, canvas, size, position, camera. Plain flat pure
> white background, no pad, no shadow, no text. Do not mirror the character.

### 6. `look-s.png`: looking down

> Edit the reference. Change only the pupils: the character looks down toward
> the bottom of the screen, at the ground just in front of it. Both pupils move
> about two-thirds of the way to the bottom edge of their eye whites, centred
> left to right, parallel, not crossed. Everything else stays exactly as in the
> reference: body, outline, eye whites, mouth, leaf, toes, markings, canvas,
> size, position, camera. Plain flat pure white background, no pad, no shadow,
> no text. Do not mirror the character.

### 7. `look-sw.png`: looking down-left

> Edit the reference. Change only the pupils: the character looks toward the
> bottom-left corner of the screen. Both pupils move about two-thirds of the way
> to the lower-left edge of their eye whites, parallel, not crossed. Everything
> else stays exactly as in the reference: body, outline, eye whites, mouth,
> leaf, toes, markings, canvas, size, position, camera. Plain flat pure white
> background, no pad, no shadow, no text. Do not mirror the character.

### 8. `look-w.png`: looking left

> Edit the reference. Change only the pupils: the character looks toward the
> left side of the screen. Both pupils move about two-thirds of the way to the
> left edge of their eye whites, centred top to bottom, parallel, not crossed.
> Everything else stays exactly as in the reference: body, outline, eye whites,
> mouth, leaf, toes, markings, canvas, size, position, camera. Plain flat pure
> white background, no pad, no shadow, no text. Do not mirror the character.

### 9. `look-nw.png`: looking up-left

> Edit the reference. Change only the pupils: the character looks toward the
> top-left corner of the screen. Both pupils move about two-thirds of the way to
> the upper-left edge of their eye whites, parallel, not crossed. Everything
> else stays exactly as in the reference: body, outline, eye whites, mouth,
> leaf, toes, markings, canvas, size, position, camera. Plain flat pure white
> background, no pad, no shadow, no text. Do not mirror the character.

---

## 10–11. Blink

Attach: `body-master.png`

### 10. `blink.png`

> Edit the reference. Change only the eyes: both eyes gently closed in a calm,
> ordinary blink. The eye domes keep exactly their size, shape and bulge above
> the outline; smooth turquoise eyelids cover them, and each closed eye shows as
> a soft dark-brown line curving gently downward. A relaxed closed eye, NOT
> happy upward arcs, NOT a squint. The mouth stays exactly the same small smile;
> do not open it wider. Everything else stays exactly as in the reference.
> Plain flat pure white background, no pad, no shadow, no text. Do not mirror
> the character.

### 11. `blink-half.png`

> Edit the reference. Change only the eyelids: both eyes half closed, in the
> middle of a blink. Smooth turquoise eyelids cover the top half of each eye
> dome with a soft straight lower edge; the lower half of each pupil still
> shows, looking at the viewer. The eye domes keep their size and shape. The
> mouth stays exactly the same. Everything else stays exactly as in the
> reference. Plain flat pure white background, no pad, no shadow, no text. Do
> not mirror the character.

---

## 12–13. Reactions

Attach: `body-master.png`

### 12. `happy.png`: a correct move

> Edit the reference. Change only the face: delighted. The pupils stay centred,
> looking at the viewer, a little larger and shinier, each with a small white
> four-point star sparkle; the mouth opens into a big happy grin showing the
> pink tongue; the cheeks lift slightly. Still seated; the body, outline, leaf,
> toes and markings do not change, and nothing moves on the canvas. Plain flat
> pure white background, no pad, no shadow, no text. Do not mirror the
> character.

### 13. `worried.png`: a broken rule

> Edit the reference. Change only the face: worried. The pupils stay centred on
> the viewer, slightly smaller; two small turquoise brows appear above the eyes,
> raised and tilted up in the middle; the mouth becomes a small round "oh". No
> tears, no sweat drops. The body, outline, leaf, toes and markings do not
> change, and nothing moves on the canvas. Plain flat pure white background, no
> pad, no shadow, no text. Do not mirror the character.

---

## 14–17. Poses

Attach: `body-master.png` (drum-b: attach `drum-a.png`)

### 14. `cheer.png`: the win

> Edit the reference. The character celebrates a win while staying seated: eyes
> squeezed shut into happy upward arcs, mouth wide open and beaming with the
> pink tongue showing, two tiny rounded turquoise paws raised out to the sides
> at shoulder height, no higher than the tops of the eyes. The body keeps its
> shape, the toes stay on the same line, and the leaf and markings are
> unchanged. Same canvas, size, position and camera. Plain flat pure white
> background, no pad, no shadow, no text. Do not mirror the character.

### 15. `shield.png`: Second Chance is armed

> Edit the reference. The character holds a small leaf-shaped green shield with
> a cream rim in front of the lower half of its belly, gripped by two tiny
> rounded turquoise paws. Pupils centred on the viewer, a brave small
> closed-mouth smile. The face, leaf and every marking stay visible; the toes
> stay on the same line. Same canvas, size, position and camera. Plain flat
> pure white background, no pad, no shadow, no text. Do not mirror the
> character.

### 16. `drum-a.png`: the win drum, beat 1

> Edit the reference. The character plays a small warm-brown wooden hand drum
> with a cream drumhead and cream rope lacing. The drum stands on the ground in
> front of the belly, its base on the same line as the toes, covering only the
> lower belly. Eyes squeezed shut into happy arcs, mouth open singing. The paw
> on the viewer's left is raised beside the cheek, lower than the tops of the
> eyes; the paw on the viewer's right is down on the drumhead. Same canvas,
> size, position and camera. Plain flat pure white background, no pad, no
> shadow, no text. Do not mirror the character.

### 17. `drum-b.png`: beat 2 (attach `drum-a.png`)

> Exactly the same image as the reference: same character, face, drum, size,
> position and camera. Only the paws swap: the paw on the viewer's left is now
> down on the drumhead, and the paw on the viewer's right is raised beside the
> cheek, lower than the tops of the eyes. Do not mirror the character or the
> drum. Change nothing else. Plain flat pure white background, no pad, no
> shadow, no text.

---

## 18–19. Hop

Attach: `body-master.png`. The game lifts him into the air. These two frames
only give the hop its squash and stretch.

### 18. `crouch.png`

> Edit the reference. The character crouches, about to jump: the body squashed
> about a tenth lower and a tenth wider, the toes spread a little, the leaf
> pressed back against the head, eyes open and eager looking at the viewer, a
> small closed-mouth smile. The bottoms of the toes stay on exactly the same
> line. Same markings, colours, canvas and camera. Plain flat pure white
> background, no pad, no shadow, no text. Do not mirror the character.

### 19. `hop-air.png`

> Edit the reference. The character in the middle of a happy hop: the body
> stretched about a tenth taller and a little narrower, the toes tucked
> together and dangling underneath, the leaf flicked upward, eyes wide open and
> bright looking at the viewer, mouth open and happy. Draw it in the same place
> as the reference with the toes on the same line. Same markings, colours,
> canvas and camera. Plain flat pure white background, no pad, no shadow, no
> text. Do not mirror the character.

---

## 20–21. Off the board

Attach: `body-master.png`. These are not swapped in place, so their framing may
differ from the board frames.

### 20. `hero.png`: Customize and Home (replaces `mosskip-portrait.png`)

> A full-figure portrait of the character in the reference, for the shop and
> home screens. Same character exactly: squat pear-shaped turquoise body, cream
> belly, big cream eyes, pink blush and teal spots on the viewer's left, yellow
> crescents on the viewer's right cheek, lime leaf curling right, lime pea
> toes. It faces the viewer, pupils looking at the viewer, with a big happy open
> smile. One tiny rounded turquoise paw is raised beside the body in a little
> wave, not covering any face marking; the other rests on the belly. No pad.
> Centred with clear space around it, square. Soft matte short-fur plush
> render, light from the top-left, no outlines. Plain flat pure white
> background, no shadow, no text. Do not mirror the character.

### 21. `leap.png`: the win screen (replaces the cheer stand-in)

> The character in the reference leaping straight up for joy, mid-air, seen
> from the front. Same character exactly: squat pear-shaped turquoise body,
> cream belly, pink blush and teal spots on the viewer's left, exactly one yellow crescent
> on the viewer's right cheek, lime leaf, lime pea toes. Body stretched a little
> taller, toes dangling below, both tiny paws flung out to the sides lower than
> the tops of the eyes, eyes squeezed into happy arcs, mouth wide open, leaf
> flicked up. No pad. Centred, square, the same size as a full-figure portrait.
> Soft matte short-fur plush render, light from the top-left, no outlines.
> Plain flat pure white background, no shadow, no text. Do not mirror the
> character.

