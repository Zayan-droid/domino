# Completed frog source art

Saved 2026-11-19 using built-in image generation. These are the source images (cut and installed: see the end of this file).

| Frog | Folder | Selected skin palette |
|---|---|---|
| Rosa | `coral/` | Tomato red and cream |
| Goldie | `violet/` | Original golden yellow, black markings |
| Spike | `midnight/` | Violet purple, plum markings, lavender underside |
| Nova | `prism/` | Pearly pink, softly translucent |

Each folder contains six lossless WebP files: `hero-source.webp`, `faces-source.webp`, `leap-source.webp`, `cheer-source.webp`, `drum-a-source.webp`, and `drum-b-source.webp`.

Expression sheets use three columns and two rows: idle, blink, look; happy, cheer, worried. Hero and face backgrounds are white; action backgrounds are blue. Drum B swaps the hands from Drum A. Generated source frames still need normal cutout and animation alignment in the game pipeline.

Goldie's pink preview is unused. The chosen Goldie is the original yellow version. Spike and Nova use the user-approved recolours, superseding the older colours in the original generation brief.

Prompts: `provenance/2026-11-19-complete-cast-frames.json`. Final source mapping and cleanup prompts: `provenance/2026-11-19-final-frame-manifest.json`.

## Boris and Indi (added to the folders 2026-11-19)

Their sets were generated on 2026-11-18 and sat in `frogs/` as loose PNGs. They are
now lossless WebP under the same six names:

| Frog | Folder | From `frogs/` |
|---|---|---|
| Boris | `lagoon/` | hero `Cheerful Bullfrog in Purple and Gold`, faces `Frog Mascot Expression Sheet`, leap `Joyful Jumping Frog Mascot`, cheer `Joyful Frog Victory Pose`, drum-a `Cheerful Frog Drummer with Golden Drum`, drum-b `Cheerful Frog Drummer Waving` |
| Indi | `gold/` | hero `Cheerful Frog Athlete Waving`, faces `Blue Spotted Frog Expression Sheet`, leap `Joyful Spotted Frog Leap`, cheer `Joyful Blue Frog Victory Pose`, drum-a `Joyful Blue Frog Drummer`, drum-b `Cheerful Frog Drummer with Raised Hand` |

Drum A has the frog's left paw (viewer's left) raised and the right one down, as in Pip's.

## Installed (2026-11-19)

All seven folders are cut and placed into `src/assets` by
`node tools/cast/paint-cast.mjs --src=tools/cast/<id> --only=<id>`, one species at a time.
The art it replaced is in `legacy/pre-new-cast-art/`.
