# Performance for the Capacitor APK

The target is an Android WebView on a low-end phone: a tap answered inside a frame or two, a drag that never drops a frame, screens that open without a hitch, and a phone that stays cool while the player thinks. This note is the state after the 2026-11-19 pass and the 2026-11-25 pre-APK audit (the next section). The code before them is in `legacy/pre-perf-2026-11-19/` and `legacy/pre-apk-audit-2026-11-25/`.

## The 2026-11-25 pre-APK audit

Measured the same way as below (headless Chrome as a phone: 390×844 at 3×, touch, CPU throttled 6×), on pond 42 (8×8), plus Chrome traces of single taps and of the win.

**What was wrong, and what changed:**

- **Haptics now come from the app itself.** `android/app/src/main/java/com/enablers/dominopath/PondHaptics.java` is injected as `window.PondHaptics` before the page loads (`PondHapticsPlugin`, registered in `MainActivity`). Since the Meowdoku haptics (2026-11-25, `feedback.js`), it is Meowdoku's `VibratePlugin`: `vibrate(ms, amplitude)` plays one buzz at a set strength (1–255), and `totalRamMb()` picks the table (phones over 3800 MB get the shorter one). There are no patterns any more. Silent mode silences it, as the WebView's vibrate did. Without the bridge (the web) `navigator.vibrate` plays the same length at the phone's own strength; the iOS paths play Meowdoku's iOS feedback.
- **Cues that land together no longer cut each other off.** The winning pad sets off the pad, the patch and the win close together, and each new buzz replaces the one playing. Cues in the same task (or within 50 ms) never let a weaker level replace a stronger one.
- **The haptic goes first.** Every cue buzzes before it builds its sound, so the finger never waits on Web Audio.
- **The audio context is made while the welcome screen waits.** `new AudioContext()` took ~100 ms at 6× (~17 ms unthrottled), and it ran inside the welcome screen's first tap. `fx.warm()` (from `main.jsx`'s idle callback) now makes it, decodes the files and pre-renders the cues; `unlock()` only resumes it.
- **Board sounds are rendered once.** A patch locking in on a combo built ~40 Web Audio nodes, ~20 ms at 6×, inside the tap and before the pad could paint. Each cue the board repeats (`CUES` in `feedback.js`: pad, ✕, drag scratch, lift, patch, connect, error, button, dragonfly wings) is now rendered once on an `OfflineAudioContext`, whose rendering runs off the main thread. Each later play is a single buffer source. The echo is linear, so baking it into each cue sounds the same as the one shared delay line. The common cues render ahead in idle slices. Any other cue plays live the first time and renders in the next idle slice. It matters most once the Meowdoku samples are gone (see below), because every pad, ✕ and drag then plays a synthesized cue.
- **A tap restyled every tile.** `.cell:has(.mark--wrong)` and `.cell:has(.frog--mosskip)` made Chrome re-check `:has()` on every tile whenever anything was inserted into any tile, so each pad restyled all 64 tile surfaces. `Board.jsx` now sets `cell--wrong` and `cell--frog`. A tap restyles 37 elements instead of 102.
- **The win screen animated on the main thread.** Each of the banner's 56 letter spans ran `wb-pop` and `wb-bob` together, and the hero ran `wo-leap` and `wo-settle` together. Two animations on `transform` cannot share the compositor, so Chrome ran all 114 on the main thread, at whatever frame rate a busy main thread could manage. The looping halves now move the separate `translate`/`scale` properties, which sit in front of `transform`, so every letter lands exactly where it did. Chrome's trace now shows 0 compositing failures in the win, where it showed 114. `home-bob` got the same change for Customize's frog, where it ran beside `wd-in`/`wd-new`.
- **Sticky hover.** A phone keeps `:hover` on the last thing tapped, so a tray button with a hover lift stayed lifted after its tap. A PostCSS step in `vite.config.js` moves every `:hover` rule into `@media (hover: hover)` at build and in dev. The 51 rules are unchanged for a mouse and never apply to a finger.

**Measured** (pond 42 at 6×; median of 3 runs with the old and new builds interleaved, or one Chrome trace where noted):

| | Before | After |
|---|---|---|
| Welcome tap: touch → press drawn / click → Home drawn | 448 / 360 ms | 392 / 304 ms |
| One pad tap: main-thread work (trace) | 437 ms | 289 ms |
| One pad tap: elements restyled (trace) | 102 | 37 |
| Pad tap: release → pad drawn (Event Timing) | 112 ms | 112 ms |
| Pad tap: release → haptic | 21 ms | 18 ms |
| Win: animations Chrome could not composite (trace) | 114 | 0 |
| Win: main-thread work over 5.5 s (trace) | ~3.3 s | ~3.3 s |
| Settled Home / pond / win screen: running loops | 0 | 0 |

The release → paint median did not move: it is dominated by React re-rendering the play screen (see "Not changed, on purpose"). The win still keeps the main thread busy, because Blink restyles every running animation on each main-thread frame, composited or not. The change there is that the animations now play on the compositor, so a busy main thread no longer stutters them. Headless Chrome records no dropped-frame histograms, so that part is verified by the trace's compositing status, not by a frame count. Dropping the banner letters' bob in `lite` would cut the win's style work by a further ~30% (measured), but it is a design change and is left as it is.

**The rule these add:** never give one element two animations on the same property. Put a loop that runs beside an entrance on `translate`/`scale`/`rotate`, not `transform`. And never key tile styles on `:has()`: have `Board.jsx` say it as a class.

## The rules this code now keeps

These are what the pass changed. New work should keep them.

- **Nothing loops forever on a settled screen.** An Android WebView cannot redraw only the part of the screen that changed: while any animation runs it re-composites the whole view, every frame, at triple density. The sibling game NovaDrop measured idle GPU going from about 28% to about 7% when its loops stopped (`D:\Enabers\NovaDrop\docs\android-performance.md`). `main.jsx` puts `lite` on `<html>` on touch devices and in the Capacitor app; `?lite=1` and `?lite=0` force it either way. The LITE section at the end of `styles.css` caps every decorative `infinite` loop to a few beats, after which the element rests in its base style. Teaching cues get about six beats and rest visibly "on": the hand, the focus ring, the armed power-up. Loops that only live during an event keep looping: the dragonfly's wings in flight, a tile shaking after a rule break. **Any new `infinite` animation needs a cap there.**
- **No blur behind sheets.** Every `backdrop-filter` is gone. A blurred full-screen scrim is recomputed on every frame of every transition under it. The scrims were already near-opaque, so the look did not change.
- **No `filter` inside keyframes.** An animated filter re-rasterises its element every frame. The bought-frog glow in Customize is now a copy of the frog under it, wearing a fixed gold drop-shadow and fading by opacity alone.
- **Things move by `transform`, never `left`/`top`/`width`.** These were changed: the dragonfly's flight; the guide's hand (`art.jsx` `handSpot`, a one-cell wrapper translated in whole cells); the tutorial's walking frog; the ad progress bar (`scaleX`). Layout-property transitions re-ran layout every frame.
- **No fixed page background.** `background-attachment: fixed` forced full-viewport repaints.
- **Touch hygiene.** `overscroll-behavior: none`, no tap highlight, `touch-action: manipulation` on buttons, no text selection or callout on the app chrome. The board keeps `touch-action: none`.
- **A gesture reads layout once.** `Board.jsx` reads the grid's rectangle when a finger lands and reuses it for the rest of the gesture.

## Sound and haptics

- **Haptics are Meowdoku's** (2026-11-25). Every cue is one buzz at one of Meowdoku's levels (`vibrate_manager.gd`), and the table is at the top of the haptics section of `feedback.js`. The `[gap, on, …]` patterns, `toVibrate()`, the click primitives and the 45 ms pacing of drag ticks are gone (the old file is in `legacy/pre-meowdoku-haptics-2026-11-25/`). Like Meowdoku, a drag buzzes on every cell under the finger.
- **Android plays haptics through `PondHaptics`** (2026-11-25, above), not `navigator.vibrate` and not the `@capacitor/haptics` plugin. It is a plain `@JavascriptInterface`: no Capacitor bridge round trip and no bridge logging, which is what made NovaDrop's APK stutter. `navigator.vibrate` remains the fallback. **Both need the VIBRATE permission.** The app's manifest declares it, and `@capacitor/haptics` merges it in as well; without it, an Android WebView silently ignores every vibrate. iOS has no vibrate, so the iOS app drives the Taptic Engine through the plugin.
- **Board sounds start on their first audible sample.** An MP3 opens on encoder padding: `mark_cat` had about 17 ms of it. The win, fail and drum files keep their timing, because it is laid out against the animations.
- **Sound files are fetched while the welcome screen is up.** The very first pad then already plays its real sound instead of the synth stand-in.
- **No noise buffer is built per sound.** The noise bursts are cut from cached buffers; they used to fill a new one sample by sample on every tap.
- **Audio sleeps in the background.** The AudioContext is suspended while the app is hidden, so the phone's audio output is not held open. Capacitor's `pause`/`resume` document events and `visibilitychange` both do it.

## Launch and screens

- **The welcome screen's blue from the first frame.** `index.html` paints `#74D2FB` and keeps it while `#root` is still empty. A launch used to go mint, then the sky gradient while the 1.2 MB script parsed, then the blue welcome screen.
- **Home's painting is decoded ahead.** `Home.jsx` `warmHome` decodes it while the welcome screen waits for its tap. It is about 300 KB at 886×1773, and used to decode as Home mounted.
- **Customize decodes the frogs either side** of the one on show, so a swipe lands on a finished picture.
- **No Capacitor code in the web build.** `native.js` detects the app through `window.Capacitor`, which the native bridge defines before any page script runs. The plugins are dynamic imports that only the APK loads.
- **No service worker in the APK.** `App.jsx` renders `UpdatePrompt`, the worker's registration, only on the web. The APK already carries every file; a worker would copy about 9 MB into Cache Storage on first launch.
- **Android back button** (`backButton.js`). Without a listener, back closed the app, mid-pond included. Now a sheet closes first, a pond pauses (or leaves once it is finished), a side screen goes home, and Home minimizes.
- `cosmetics.applyCosmetics` swaps only the `skin-*` class. It used to overwrite `<html>`'s whole class list, which would have wiped `lite`.

## Measured

All numbers come from a phone profile in headless Edge: 390×844 at 3× density, touch, CPU throttled 6× (a low-end Android), service worker blocked. Each is the median of 3 runs. Taps were also re-measured with the two builds interleaved (old, new, old, new), because run-to-run noise on this machine is large. The harness is a private scratch script, not part of the project.

| | Before | After |
|---|---|---|
| Home, idle 5 s: endless animations / main-thread ms | 3 / 69 | 0 / 2 |
| Pond 42 (8×8), idle 5 s | 5 / 84 | 0 / 1 |
| Guided pond 2, idle 5 s | 15 / 2,233 (295 style recalcs) | 0 / 3 (0 recalcs) |
| Customize, idle 3 s | 13 / 852 | 0 / 1 |
| Guided pond: tap released → pad drawn, median / p95 | 142 / 376 ms | 112 / 307 ms |
| Guided pond: long tasks across its taps | 601 ms | 277 ms |
| Pond 42, interleaved: touch → press highlight drawn | 39 ms | 29 ms |
| Pond 42, interleaved: tap released → pad drawn | 109 ms | 84 ms |
| Drag across 7 cells: frames over 25 ms | 0–3 | 0 |
| Launch: first paint / welcome button drawn | 380 / 386 ms | 392 / 398 ms |

- **Launch is unchanged within noise.** About 30 ms more script runs during the first second. That is the sound and painting warm-ups, done on purpose while the welcome screen waits for its tap.
- **Some "settled" times in the harness output grew to ~6 s.** That is the capped loops playing their few beats and stopping (the harness waits for every finite animation to end). It is not a slower screen: the time to "ready" is unchanged or better.
- **This profile cannot see compositing.** With the GPU off, a headless browser does not show what costs most in a WebView: full-screen re-compositing while something loops, and blurred scrims. Those are fixed by construction (0 running animations on a settled screen, 0 backdrop filters) and still need a look on a real phone, through `chrome://inspect` on a debug build.

## The Android project

Made 2026-11-25 with `npx cap add android` (Capacitor 7.6.9). `appId` is `com.enablers.dominopath`. It can change freely until the first Play upload, never after.

- **`capacitor.config.json`:** `loggingBehavior: "none"` and `android.webContentsDebuggingEnabled: false`. With logging on, every plugin call writes console and logcat lines on the Android UI thread, which is the thread that hands the WebView each frame. The config is JSON because the project has no TypeScript.
- **The release variant ships** (`assembleRelease`). A debug build runs the bridge unoptimised. `app/build.gradle` signs release with the local debug key, so it sideloads to testers and installs over itself. A Play upload needs a real upload key.
- **`MainActivity`:** registers `PondHapticsPlugin` before `super.onCreate`, so `window.PondHaptics` exists from the first page load. It turns the WebView's native overscroll off (`OVER_SCROLL_NEVER`): on Android 12+ an edge drag otherwise stretches and redraws the whole WebView, and every stroke on the board is a drag. It also turns off the WebView's scrollbars and its own long-press haptic. The game owns every buzz. The manifest sets `hardwareAccelerated`, portrait orientation and `VIBRATE`.
- **Launch and window background `#74D2FB`** (`res/values/styles.xml`), so every frame before the WebView paints is the welcome screen's blue. The template's Capacitor-logo splash images are deleted.
- **Edge to edge on every Android version** (2026-11-25). Below Android 15 the status bar used to be an opaque Pip-blue strip over Home's painting. Now `MainActivity` draws under both bars everywhere (`setDecorFitsSystemWindows(false)`, transparent bars in the themes, a status-bar camera cutout drawn under too), as Android 15+ already did. `PondInsetsPlugin.java` reports the bars' heights in CSS px (`window.PondInsets.get()`, then `window.__pondInsets()` on every change), and `main.jsx` sets them as `--safe-top` / `--safe-bottom` on `<html>` before the first render. **Every style keeps clear of the bars with `var(--safe-top)` / `var(--safe-bottom)`, never `env(safe-area-inset-*)` directly**: an older WebView reports no safe area at all. On the web the two fall back to `env()` (`toon.css` `:root`). Checked with 32 px and 18 px bars: every screen's top control moves down by exactly the bar, the bottom bars up by the navigation bar. That check found two bugs Android 15+ phones already had: Home's top bar counted the status bar twice, and the violet header of Wardrobe, Stats and League ignored it (`pond-ui.css` overrode the padding).
- **compileSdk/targetSdk 36,** the platform installed here.
- **Build:** `npm run build`, `npx cap sync android`, then in `android/`: `gradlew.bat assembleRelease` with `JAVA_HOME` set to Android Studio's `jbr`. Output: `android/app/build/outputs/apk/release/app-release.apk`. `android/local.properties` points at the SDK with forward slashes; backslashes are escapes in a properties file.

**The first APK (1.0.0, versionCode 1, 2026-11-25)** settled what was left from the audit (backup in `legacy/pre-apk-v1-2026-11-25/`):

- **No Meowdoku sound ships.** The six files moved from `public/sfx/` to `tools/audio/meowdoku-local/`. Only `npm run dev` serves them (`vite.config.js` `localSfx`, `feedback.js` `MEOWDOKU`), so no build can copy them. The web build and the APK play the pre-rendered synth cues; `royal_drums.mp3` and `mosskip_hop.mp3` are ours and ship.
- **Launcher icons are Mosskip on his pad**, on Pip blue: `node tools/cast/launcher-icons.mjs` paints every density of the adaptive icon and the legacy square and round icons.
- **Tester telemetry posts to the deployed site from the APK** (`playlog.js` `ENDPOINT`), and only a JSON `{stored}` answer empties the queue. Capacitor's local server answers any path with `index.html` and a 200, which used to delete the queue unsent. `api/telemetry.js` allows the app's `https://localhost` origin (deployed 2026-11-25; the preflight answers with it, other origins get no CORS header). Until a phone has sent a record, this is checked by `curl` only.
- `og.png` (the 1 MB social picture) is left out of the APK's assets (`app/build.gradle` `ignoreAssetsPattern`).

**Still to do:**

- **Feel the haptics on a phone, beside Meowdoku.** The levels are copied from Meowdoku's code, but nobody has felt them in this APK yet. To trace the APK, build a debug variant, which keeps remote debugging; release turns it off.
- **A Play upload needs a real upload key** and a final `appId`; this APK is signed with the local debug key, for sideloading.
- **"Export play logs" saves through a blob download**, which an Android WebView does not do. Testers on the APK get their logs out through the upload only.

## Not changed, on purpose

- **The banks stay in the main chunk.** They are about 840 KB of JSON, parsed by `JSON.parse` through the `banks-as-json` build plugin. Launch script time at 6× throttle is about 110–140 ms in total. Splitting them would make the ladder asynchronous, for little gain.
- **`StrictMode` stays.** Its double-invoked effects are development only; a production build renders once.
- **A completed patch costs a second render.** The juice effect sets score, pop and combo after the pad commits. It renders after the pad has painted.
- **A tap still re-renders the whole play screen.** Measured 2026-11-25: one pad tap is ~130–150 ms of script at 6×, about 25 ms unthrottled. Nearly all of it is React: the `Game` component body, `Board` rebuilding every tile's props, and the memo check on every tile. The cheap wins are taken (sound, `:has()`, the haptic first). Cutting this further means splitting the board's state out of `Game`, which is a refactor, not a fix.
- **The victory drum is capped by beat count** (styles.css LITE section) to end about 3 s in, under the win wash. If `DRUM_MS` or the wash fade changes, update the count.
