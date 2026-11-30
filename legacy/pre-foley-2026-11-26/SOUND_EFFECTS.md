# Game sound-effects inventory

Updated: 25 November 2026.

**Three sound families are enabled**: pad placement, wrong-pad feedback,
and the royal celebration. Original pond-themed praise appears in the
Pond Complete-style candy banner, under the board, only for the moments
`src/praise.js` allows (a stall broken, a mistake caught, a deep read). Meowdoku
praise recordings are no longer loaded or shipped. New praise voice recordings
are pending, one per word in `praise.js` `WORDS` (12 words); `fx.praise(word)`
stays silent without a matching recording. The small praise bubble and combo
badge remain removed. Haptics are Meowdoku's levels (`feedback.js`, 2026-11-25).

This inventory covers campaign, Daily Pond, golden-fish bonus ponds, tutorials,
home/navigation, power-ups, rewards, league, wardrobe, and the Lab/LITS modes.
It distinguishes existing event hooks from proposed additions; it does not
enable any new effect. Durations and directions below are starting briefs,
not approved sounds.

## 1. Finalized — keep these three

| ID | Effect / trigger | Current implementation | Coverage |
| --- | --- | --- | --- |
| SFX-01 | Place a valid pad | `public/sfx/approved/pad-placement-v3.mp3`; `fx.placePad()` | Main board, tutorials, Lab pad placement. Approved reference-derived reconstruction; preserve its exact file and mix. |
| SFX-02 | Refuse a wrong pad / invalid move | `src/refusalSound.js`; `fx.error()` | Main board, early safe ponds, tutorials, Lab and invalid LITS moves. Preserve the finalized runtime voice currently in this file. Its haptic is Meowdoku's level 3 (`feedback.js`), no longer a pattern of its own. Some insufficient-coins actions also reuse this same sound; they have no distinct asset. |
| SFX-03 | Complete a pond | `public/sfx/royal/drum-led-fanfare-v1.mp3`; `fx.drumroll()` / `fx.win()` | Campaign, Daily, golden-fish, tutorial success, Lab and LITS. Drums lead, with trumpet, French horns and harp behind. Five strikes at 0, 300, 600, 900 and 1,200 ms; 2.8 seconds including decay. `win` is an alias, not a fourth effect. |

The current wrong-pad voice is the workspace's `refusal-v7` implementation.
This cleanup preserves it without regenerating any older audition.
The placement and victory files are also preserved byte-for-byte.

File-based sounds are preloaded. If one has not decoded, or cannot load, it
stays silent rather than substituting an unapproved sound. Wrong-pad feedback
uses the same finalized JavaScript voice both live and from its render cache.

## 2. Existing sound hooks — now silent, replacements needed

There are **15 existing effect families** below. Reuse variants within each
family where practical; every animation does not need a unique recording.
Priority 1 means core feedback, 2 means useful polish, 3 means optional detail.

| ID | Effect needed | Exact event / current hook | Main code locations | Priority | Suggested brief |
| --- | --- | --- | --- | --- | --- |
| SFX-04 | Mark a cell with X / dot | `fx.mark()` | `Game.jsx`, `Tutorial.jsx`, `LabGame.jsx`, `LitsGame.jsx` | 1 | Clear, tiny marking gesture; distinct from pad placement. Around 50–100 ms. |
| SFX-05 | Drag-mark / shade cells | `fx.paint(current)` | `Game.jsx`, `LabGame.jsx`, `LitsGame.jsx` | 1 | A lighter version of marking, throttled for fast drags. No accumulated hiss. Around 30–60 ms. |
| SFX-06 | Clear / remove a pad or mark | `fx.clearCell()` | `Game.jsx`, `Tutorial.jsx`, `LabGame.jsx`, `LitsGame.jsx` | 1 | Short neutral release, not a mistake or punishment. Around 60–120 ms. |
| SFX-07 | Complete a region / patch; combo variant | `fx.regionComplete(step, combo)` | `Game.jsx`, `Tutorial.jsx`, `LabGame.jsx` | 1 | Small satisfying confirmation; limited combo variations. Must stay below the full victory cue. Around 150–300 ms. |
| SFX-08 | Connect two sections of the route | `fx.connect()` | `Game.jsx` | 2 | Brief positive connection cue. Avoid doubling the placement/patch reward too loudly. Around 100–200 ms. |
| SFX-09 | Button / navigation / toggle feedback | `fx.uiTap()` | Home, Game, App, Roadmap, Stats, League, Customize, HowToPlay, Tutorial, UpdatePrompt, Lab/LITS | 1 | One quiet tactile UI family. Around 30–70 ms; must tolerate frequent tapping. |
| SFX-10 | Character hop / takeoff | `fx.hop()` | `Tutorial.jsx` | 3 | Small movement accent, no frog voice. Around 60–120 ms. |
| SFX-11 | Character falls into a gap / splash | `fx.splash()` | `Tutorial.jsx` | 2 | Short physical splash; playful, separate from the wrong-pad refusal and pond loss. Around 150–300 ms. |
| SFX-12 | Reveal / generic power-up activation | `fx.powerup()` | `Game.jsx`; Customize purchase success also reused this hook | 1 | Distinct magical assist cue at activation/delivery. Around 200–450 ms. Do not make it another win jingle. |
| SFX-13 | Dragonfly flight / hover | `fx.wings(ms)` | `Game.jsx` reveal courier | 3 | Light, low-level movement texture following the flight, with a clean stop. Avoid an alarm-like drone. |
| SFX-14 | Second Chance shield arm / absorb | `fx.shield()` | `Game.jsx` | 1 | Related but distinguishable activation and protection accents. Around 150–300 ms. One family may supply two variants. |
| SFX-15 | Heart restored / revive / item refill | `fx.life()` | `Game.jsx` extra life, revive, paid refill and ad reward | 1 | Warm positive recovery, around 200–350 ms. Consider splitting item receipt from heart restoration only if needed. |
| SFX-16 | Pond lost / no hearts left | `fx.fail()` | `Game.jsx`, `LabGame.jsx` | 1 | Gentle but conclusive loss, around 500–900 ms. This is the failure cue; wrong-pad feedback must remain a separate refusal. |
| SFX-17 | Hero lands on the results screen | `fx.landing()` | `Game.jsx` results timeline | 3 | Small soft impact, around 80–180 ms. Optional if it distracts from the royal celebration. |
| SFX-18 | Results star lands, up to three | `fx.starHit(i)` | `Game.jsx` results timeline | 2 | Compact award accents with controlled progression, around 100–220 ms each. Never obscure the drums. |

Their haptics are Meowdoku's levels (`feedback.js`); `landing`, `starHit` and `connect` have none, as in Meowdoku.
`hop`, `splash` and `wings` are silent no-ops. Losing a pond is intentionally
silent until SFX-16 is approved; no old fail sound is retained.

## 3. Additional game events to cover or deliberately share

These are real flows found in the game, but they do **not** have a distinct
approved sound. The proposed hook names in this section do not exist yet.
Prefer sharing one of the families above unless a separate cue adds useful
information. New hookups should be added only with an approved effect.

| Event / proposed cue | Current coverage and location | Needed decision / suggested treatment |
| --- | --- | --- |
| Coin payout / reward collection | `Game.jsx` results, `recordSolve()` in `meta.js`; no dedicated coin cue | A short collect sound once per payout, not once per coin. Could share a reward family. |
| League prize claimed | `League.jsx` checks `fx.reward` then falls back to `uiTap`; `reward` is not implemented | Add a reward-receipt hook or deliberately share SFX-12/SFX-15. Only trigger after a successful claim. |
| Daily streak reward granted | `Game.jsx` handles `dailyResult` / `dailyReward`; Home shows the calendar | Share reward receipt. Do not replay a reward sound when reopening a calendar or replaying an already rewarded Daily. |
| Achievement unlocked | `Game.jsx` queues `achQueue`; `meta.js` records newly unlocked achievements | One restrained badge cue per newly earned achievement. Avoid layering every badge over the victory downbeat. |
| League points / tier promotion | `league.noteWin()` and league results in `Game.jsx`; tier display in `League.jsx` | Optional short promotion accent. A changing number or background timer does not need a sound. |
| First power-up unlock / tutorial grant | `Game.jsx` tutorial queue and one-time grants; `powerups.js` progression | Share a reward/unlock sound once when the grant is presented. Do not repeat it on each instructional step. |
| Start / enter the next pond | `Game.jsx` next/retry flows, Home and Roadmap navigation | Decide whether SFX-09 is enough. Optional short board-arrival accent; no long intro jingle. |
| Golden-fish bonus invitation / entry | `Game.jsx` `fishOffer` / `fishRun` | Optional special invitation accent. Successful completion already uses SFX-03. |
| Heart lost / last-heart warning | `Game.jsx` rejected move, `bumpHeart('loss')`, `LAST_CHANCE` | Usually let SFX-02 and the existing haptic communicate the mistake. If a warning is added, avoid stacking punishment sounds; never use it in safe ponds 1–8. |
| Undo / redo / restart / retry | `Game.jsx`, Lab/LITS editing controls | Share quiet SFX-09 or SFX-06. No dedicated jingle needed for each action. |
| Popup opens / closes: pause, rules, settings, help, refill | Game, Home, HowToPlay | Share UI feedback, or stay silent where a click already played. Avoid click plus modal sound for one tap. |
| Successful item purchase / rewarded-ad receipt | `Game.jsx` `buyPower()` / `claimAd()` currently call `life()` | Share SFX-15 or a future reward cue. No sound for an uncompleted/cancelled ad reward. The placeholder ad timer does not need a ticking sound. |
| Insufficient coins / unavailable action | `Game.jsx` and `Customize.jsx` reuse `error()`; disabled buttons usually do nothing | Already reuses finalized SFX-02, not another effect. Decide later if purchases need a distinct neutral rejection. |
| Wardrobe browse / equip / successful frog purchase | `Customize.jsx` uses `uiTap()` / `powerup()` | Share SFX-09 and the reward/unlock family. Wardrobe is currently gated to developer mode by `WARDROBE_OPEN`; no new character vocalization. |
| LITS shade / dot / erase and rule refusal | `LitsGame.jsx` | Share SFX-04/05/06, SFX-02 and SFX-03. No separate LITS-only pack needed. |
| Tutorial steps / successful demonstration | `Tutorial.jsx` | Reuse board sounds and movement families. Tutorial success already uses the approved celebration. No voiceover is implied. |

## 4. Mix and playback rules for future approvals

- Keep the three finalized sounds as the comparison references. Audition new
  effects in context at their real game gain, not independently normalized.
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

## 5. Cleanup and verification

- `src/feedback.js` now has only three audio-emitting event methods:
  `placePad`, `error`, and `drumroll`; `win` delegates to `drumroll`.
- Nonfinal synthesized voices, scratches, bubbles, splashes, echo graph and
  alternate placement/victory fallbacks were removed from that module.
- Old public sound files and the obsolete public audition page are archived
  under `tools/audio/archive/`, outside the shipped game. Historical research,
  source recordings and preview files in `tools/audio/` are not runtime assets.
- `public/sfx` contains only the finalized placement and royal-celebration
  audio files plus their provenance/credits. Wrong-pad audio lives in code.
- Lab victory now invokes the celebration once instead of both aliases.
- The developer sound studio remains available for the three current sounds;
  retired audition routes are no longer served by the Vite sound middleware.
- Verified with `tools/audio/check-three-effects.mjs`: all 15 retired hooks
  are silent before and after warmup; the three finalized effects and win alias
  play; mute works; haptics remain; missing files do not trigger substitutes.
- `npm run build` passed. The offline cache includes only finalized sound
  assets. `npx cap copy android` refreshed the Android web assets; this does
  not build or install a new APK.

Primary audit sources: `src/feedback.js`, `src/refusalSound.js`, `src/Game.jsx`,
`src/Tutorial.jsx`, `src/LabGame.jsx`, `src/LitsGame.jsx`, `src/Home.jsx`,
`src/App.jsx`, `src/Roadmap.jsx`, `src/League.jsx`, `src/Customize.jsx`,
`src/HowToPlay.jsx`, `src/Stats.jsx`, `src/UpdatePrompt.jsx`, `src/meta.js`,
`src/powerups.js`, and `src/cosmetics.js`.
