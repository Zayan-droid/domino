# Game sound-effects inventory

Updated: 26 November 2026.

**Every sound hook now plays.** Three sounds were finalized first (pad
placement, wrong-pad feedback, the royal celebration). On 26 November Zayan
picked one option per hook from the round-1 foley auditions, so the 16 hooks that
had been silent now play original cartoon foley (section 2). Original pond-themed praise appears in the
Pond Complete-style candy banner, under the board, only for the moments
`src/praise.js` allows (a stall broken, a mistake caught, a deep read). Meowdoku
praise recordings are no longer loaded or shipped. New praise voice recordings
are pending, one per word in `praise.js` `WORDS` (12 words); `fx.praise(word)`
stays silent without a matching recording (and a recording also needs an entry
in `SAMPLES` in `feedback.js`). Haptics are Meowdoku's levels (`feedback.js`, 2026-11-25).

This inventory covers campaign, Daily Pond, golden-fish bonus ponds, tutorials,
home/navigation, power-ups, rewards, league, wardrobe, and the Lab/LITS modes.

## 1. Finalized first — keep these three

| ID | Effect / trigger | Current implementation | Coverage |
| --- | --- | --- | --- |
| SFX-01 | Place a valid pad | `public/sfx/approved/pad-placement-v3.mp3`; `fx.placePad()` | Main board, tutorials, Lab pad placement. Approved reference-derived reconstruction; preserve its exact file and mix. |
| SFX-02 | Refuse a wrong pad / invalid move | `src/refusalSound.js`; `fx.error()` | Main board, early safe ponds, tutorials, Lab and invalid LITS moves. Preserve the finalized runtime voice currently in this file. Its haptic is Meowdoku's level 3 (`feedback.js`), no longer a pattern of its own. Some insufficient-coins actions also reuse this same sound; they have no distinct asset. |
| SFX-03 | Complete a pond | `public/sfx/royal/drum-led-fanfare-v1.mp3`; `fx.drumroll()` / `fx.win()` | Campaign, Daily, golden-fish, tutorial success, Lab and LITS. Drums lead, with trumpet, French horns and harp behind. Five strikes at 0, 300, 600, 900 and 1,200 ms; 2.8 seconds including decay. `win` is an alias, not a fourth effect. |

The current wrong-pad voice is the workspace's `refusal-v7` implementation.
The placement and victory files are preserved byte-for-byte.

## 2. Foley — approved 26 November 2026

Original cartoon sounds, Pixar-style: physical layers (a crisp transient, a
body, texture, air, a small room), synthesized from scratch with no samples,
no frog voice and no music. Built by `tools/audio/build-foley-v1.mjs` from the
designs in `tools/audio/foley/designs.mjs` (`PICKS` records the choice); `--ship`
writes the game's files to `public/sfx/foley/` (27 files, 584 KB, precached for
offline play). Each file is levelled against the pad (loudest 50 ms, K-weighted)
and plays at unity, like the pad. The audition page with every option heard is
`tools/audio/foley-v1/auditions.html`.

| ID | Moment | Hook | Pick | File(s) | Level vs pad |
| --- | --- | --- | --- | --- | --- |
| SFX-04 | Mark a cell ✕ | `fx.mark()` | B Marker swipe: "shk-shk", two felt-marker strokes | `mark.mp3` | −3 dB |
| SFX-05 | Drag to mark ✕ | `fx.paint(current)` | B Marker swipe, one short stroke per cell | `paint-1…3.mp3`, taken in turn; at most one every 45 ms | −8 dB |
| SFX-06 | Clear a pad or ✕ | `fx.clearCell()` | A Suction pop: "pwop", a drip falls back | `clear.mp3` | −5 dB |
| SFX-07 | Patch complete | `fx.regionComplete(step, combo)` | C Bubble chime: three bubbles rise into a glass ting | `region-1…7.mp3`: a quick run climbs one pentatonic step per patch, holding at 7; starts 40 ms after the pad | −1 dB |
| SFX-08 | Route joins up | `fx.connect()` | A Zip-snap: "zzip-tk!" | `connect.mp3`; starts 40 ms after the pad | −3 dB |
| SFX-09 | Button tap | `fx.uiTap()` | C Gummy press: "pfft-tup" | `tap.mp3` | −10 dB |
| — | Home doors: Play, Daily, streak, league | `fx.enter()` | B Swoosh-pop with a soft chime | `enter.mp3` | −6 dB |
| SFX-10 | Frog hop (tutorial) | `fx.hop()` | A Leap thwip: foot push, rising whistle | `hop.mp3` | −4 dB |
| SFX-11 | Frog falls in (tutorial) | `fx.splash()` | B Fwee-ploosh: falling whistle, then the splash | `splash.mp3` | −1 dB |
| SFX-12 | Power-up | `fx.powerup()` | A Fairy harp: rising harp, whoosh, glitter | `powerup.mp3` | 0 dB |
| SFX-13 | Reveal dragonfly flight | `fx.wings(ms)` | A Dragonfly whirr: 32 Hz wingbeats, drifting | `wings.mp3` (1.02 s, the flight's length; eased out early if a flight is shorter) | −12 dB |
| SFX-14 | Second Chance armed / saves a heart | `fx.shield('arm' \| 'absorb')` | A Bubble shield: "fwoomp" + shimmer; a rubbery "bwomp" + tink | `shield-arm.mp3`, `shield-absorb.mp3` | −1 dB |
| SFX-15 | Heart back, revive, refill, gift, purchase | `fx.life()` | B Bubble-up bell: rising "bwip", warm major arpeggio | `life.mp3` | −1 dB |
| SFX-16 | Pond lost | `fx.fail()` | A Sink & bubbles: "fwooo… plop. blub, blub" | `fail.mp3`; starts 200 ms late, so the last wrong pad's bounce is heard first | −2 dB |
| SFX-17 | Frog lands on the win card | `fx.landing()` | B Pad bounce: "thup-oing" | `landing.mp3` | −5 dB |
| SFX-18 | Stars land on the win card | `fx.starHit(i)` | A Glass ting: C–E–G, one per star | `star-1…3.mp3` | −3 dB |

Haptics are unchanged: Meowdoku's levels (`feedback.js`); `landing`, `starHit`,
`connect`, `hop`, `splash`, `wings` and `uiTap` have none, as in Meowdoku. A
file that has not decoded, or cannot load, stays silent.

## 3. Game events that share a hook

These flows have no sound of their own; they play the hook they call. New
hooks should be added only with an approved effect.

| Event | Plays today | Decision still open |
| --- | --- | --- |
| Coin payout / reward collection | Nothing of its own (the win sequence covers it) | A short collect sound once per payout, not once per coin. |
| League prize claimed | `League.jsx` checks `fx.reward`, not implemented, so the Gummy press tap | Add a reward-receipt hook or deliberately share SFX-12/SFX-15. Only after a successful claim. |
| Daily streak reward granted | Nothing of its own | Share reward receipt. Never replay it when reopening the calendar or an already rewarded Daily. |
| Achievement unlocked | Nothing of its own | One restrained badge cue per new achievement, not over the victory downbeat. |
| League points / tier promotion | Nothing of its own | Optional short promotion accent. |
| First power-up unlock / tutorial grant | Nothing of its own | Share a reward/unlock sound once when the grant is shown. |
| Start / enter the next pond | Tap or Home's door sound | Optional board-arrival accent; no long intro jingle. |
| Golden-fish bonus invitation / entry | Tap | Optional invitation accent. Its win already uses SFX-03. |
| Heart lost / last-heart warning | SFX-02 and its haptic | Avoid stacking punishment sounds; never in safe ponds 1–8. |
| Undo / redo / restart / retry | Tap | No dedicated sound needed. |
| Popups: pause, rules, settings, help, refill | Tap where a button was pressed | Avoid a tap plus a modal sound for one press. |
| Item purchase, rewarded-ad receipt, subscriber gift, missed-reward chest, no-ads bought or restored | SFX-15 Bubble-up bell (`fx.life()`) | Keep sharing, or a future reward cue. Never for a cancelled ad. |
| Insufficient coins / unavailable action | SFX-02 | Decide later if purchases need a distinct neutral refusal. |
| Wardrobe browse / equip / frog purchase | Tap; a purchase plays SFX-12 Fairy harp | Wardrobe is gated to developer mode by `WARDROBE_OPEN`. |
| LITS shade / dot / erase and rule refusal | SFX-04/05/06, SFX-02 and SFX-03 | No separate LITS pack needed. |
| Tutorial steps | Board sounds, hop, splash, patch complete and the celebration | No voiceover implied. |

## 4. Mix and playback rules for future approvals

- The approved sounds are the comparison references. Audition new effects in
  context at their real game gain, not independently normalized.
- Drums remain the lead on victory. Patch, star, hero-landing and reward cues
  must either be quieter or wait for a gap; do not stack full celebrations.
- Wrong-pad feedback is a quick refusal and may repeat frequently. Pond loss
  must have its own meaning, and early safe ponds must not sound punished.
- UI and drag sounds should be shorter and quieter than placement; cap repeat
  rates so fast input does not make a continuous noise.
- Preserve touch-to-sound timing and the event's haptic timing. Sounds must
  honor mute, foreground/background behavior and offline play.
- Use the same approved effect in preview, development and production. Do not
  restore rejected effects as loading/error fallbacks.
- No frog croaks, character calls, unsolicited ambient loops or music. Music
  is a separate design task, not an item silently added by this inventory.

## 5. Verification

- `node tools/audio/check-effects.mjs` (dev server on 5173, `playwright-core`)
  checks that every hook plays its picked file at its offset, that a fast drag
  is throttled and rotates takes, that mute silences everything, and that
  missing files stay silent. It replaced `check-three-effects.mjs`, which
  asserted the 16 hooks were silent (kept in `legacy/pre-foley-2026-11-26/`
  with the `feedback.js`, `Game.jsx` and this file from before).
- 26 November: the same checks were run in the browser against the dev server
  (all hooks matched, mute and missing files silent). In the tutorial, the pad
  and then the patch chime played from the game's own code. `npm run build`
  passed with all 27 foley files in the offline precache.
- APK 1.2.0 (versionCode 5, 26 November) carries all 27 foley files. Not yet
  heard on a phone.

Primary sources: `src/feedback.js`, `src/refusalSound.js`, `src/Game.jsx`,
`src/Tutorial.jsx`, `src/LabGame.jsx`, `src/LitsGame.jsx`, `src/Home.jsx`,
`src/App.jsx`, `src/Roadmap.jsx`, `src/League.jsx`, `src/Customize.jsx`,
`src/Paywall.jsx`, `tools/audio/foley/designs.mjs`.
