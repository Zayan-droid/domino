# Cartoon sound palette

## Current shipping policy: approved sounds only

See the authoritative inventory in `../../SOUND_EFFECTS.md`. The game plays the
approved pad placement, the wrong-pad JavaScript voice, the royal celebration,
and since 2026-11-26 the foley Zayan picked for every other hook (below).
Retired public assets and the old feedback implementation are archived under
`archive/`. Earlier build scripts further down are historical audition tools:
rerunning them may recreate rejected assets in public/sfx. They are not part
of the game build. `node tools/audio/check-effects.mjs` checks what plays.

## Foley v1 (picked and in the game, 2026-11-26)

`node tools/audio/build-foley-v1.mjs` (Node and ffmpeg, about 5 s) renders two
or three cartoon-foley options for each of the 16 hooks that were silent
(SOUND_EFFECTS.md section 2) into `tools/audio/foley-v1/`, each levelled against
the approved pad, with in-context reels and `auditions.html`, a self-contained
page to listen and pick on. The sounds are built in `foley/designs.mjs` from the
synthesis kit in `foley/dsp.mjs` (struck bodies, Minnaert bubbles, filtered
noise, a small room). `PICKS` in `designs.mjs` records the approved option per
hook; `--ship` writes those to `public/sfx/foley/`, which `src/feedback.js`
plays. A change to a picked design changes the game on the next `--ship`, so
audition it first.

## Drum-led royal celebration

`node tools/audio/build-royal-celebration.mjs` builds the current victory asset
from CC0 VSCO acoustic recordings using Node and ffmpeg. Drums lead at
0/.3/.6/.9/1.2 seconds. Trumpet, C-major French horns and harp support them;
backing stem RMS is 8 dB below drums over the first 1.5 seconds, with brief
attenuation under the drum transients. The 2.8-second file includes its tail.
The game uses `public/sfx/royal/drum-led-fanfare-v1.mp3` for both victory entry
points. Old saved audition choices cannot switch it back to rejected sounds.
The full preview and isolated stems in `tools/audio/previews` use game gain.
Sources and license are retained in `tools/audio/vsco-source`; shipping credit
is in `public/sfx/royal/CREDITS.txt`. Placement and refusal are unchanged.

## Current revision: the wrong-pad bounce (v7)

The approved placement is `public/sfx/approved/pad-placement-v3.mp3`.
Wrong-pad feedback is `src/refusalSound.js`, live and pre-rendered alike: a
bounce, "bwop-bip". A rubbery thump at 560 Hz drops in pitch from 1.6x over
22 ms, then a smaller, higher bounce (780 Hz) lands 100 ms later. Each hit is
decaying sine partials (1, 2.3, 3.7, 5.2x) plus a 5 kHz noise click. Dry, no
sustain, ~150 ms of ring after the second hit, 1 dB over placement in the game.
Haptics `[0, 40, 60, 25]`: a heavy pulse, then a lighter one on the bounce.

The eh-eh (v6, a held 400 Hz vowel) was dropped on 2026-11-25: every held,
voiced version read as a buzzer. Keep the wrong pad struck and ringing out.

`node tools/audio/build-wrong-v7.mjs` (Node and ffmpeg; the Python builders
here do not run on this machine) renders the game's bounce from
`src/refusalSound.js` in Node, plus the knock and tines it was chosen over,
into `tools/audio/wrong-v7/`, with a reel at in-game levels beside the approved
pad and `report.json` (timing, ring, spectrum, loudness against placement).
In `npm run dev`, `/sound-studio.html` plays the bounce from the game's own code.

## Earlier auditions (superseded)

Open `/sound-studio.html` on the same origin as the game to audition nine
original synthesized sounds and choose pad / wrong / win independently.
Selections persist under `dominopath.sound-palette.v1` and are read on playback,
so an already open game picks up saved choices. A is the provisional default
for each event. Browser choices do not change the default for other devices.

Regenerate with `python tools/audio/build-cartoon.py` (NumPy and ffmpeg).
The script also makes A/B/C comparison reels in `tools/audio/previews/`.
These are original synthesis, with no third-party samples or animal voices.
All nine MP3s ship in `public/sfx/cartoon/` and are precached for offline play.
Victory downbeats are at 0, .3, .6, .9 and 1.2 seconds, followed by a decay tail.

The game uses the same assets in development and production. Frog calls have
been removed; patch completion uses a mallet chime, customization a UI tap,
and jumps a short pitch sweep. Other secondary cues remain synthesized.

Run `node tools/audio/check-cartoon.mjs` with the dev server on localhost:5173.
Set `PLAYWRIGHT_MODULE` to a Playwright module URL if it is installed externally.
Checks decode all assets, verify headroom, preview playback isolation, mobile
overflow, persisted selections, selected game buffers, mute and cue execution.
