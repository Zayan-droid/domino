import { useState, useMemo, useEffect, useRef, useDeferredValue } from 'react';
import Board from './Board.jsx';
import { GOAL, GOAL_ASSETS, GoalAssetTest } from './GoalAsset.jsx';
import { PadAssetTest } from './PadAssets.jsx';
import HowToPlay, { RulePopup } from './HowToPlay.jsx';
import { SLIDES, RULE_CHIPS } from './tutorialData.js';
import { Frog, FrogHero, Lilypad, Star, PowerIcon, Heart, BackArrow, Gear, Hand, handSpot, UiIcon } from './art.jsx';
import { nextStep, moveRank, litCells } from './guide.js';
import {
  judge, onMove, praised, wordFor, startPond, activeClock, pace, notePace, SHOW_MS as PRAISE_MS,
} from './praise.js';
import CoachBubble from './CoachBubble.jsx';
import WinBanner, { CandyBanner } from './WinBanner.jsx';
import StreakPage from './StreakPage.jsx';
import RuleFx, { breakFx, cellFx } from './RuleFx.jsx';
import './guide.css';
import { guideFor, noteGuidedPond, pauses, INTRO_MS, LEAD_STEP_MS } from './guidance.js';
import {
  levelAt, dailyLevel, arcName, noteDirty, noteFail, noteRevive, noteWin,
  goldenFishDue, goldenFishLevel, clearGoldenFish, FISH_POINTS, FISH_HEARTS, TESTER_METRICS,
} from './ladder.js';
import TesterMetrics from './TesterMetrics.jsx';
import * as league from './league.js';
import { startToast, badgeFor, winPraise, LAST_CHANCE, slipFace, patchScore } from './beats.js';
import { FILL, MARK, EMPTY, key, makeBoard, analyze, bloomState, placementBreaksRule, isAnchor } from './engine.js';
import { loadProgress, markSolved, noteJustSolved, frontier } from './progress.js';
import {
  recordSolve, gradeStars, achievementById, getWallet, setWallet,
  getCoins, spendCoins, dayKey, repairStreak, liveStreak,
} from './meta.js';
// the money side (MONETISATION_PLAN.md): every ad through ads.js, the rules for
// an interstitial in adPolicy.js, every number in monetisation.js
import {
  showRewarded, rewardedReady, preloadRewarded, interstitialReady, showInterstitial, takeForcedInterstitial,
} from './ads.js';
import { interstitialDecision } from './adPolicy.js';
import {
  sessionInfo, noteGameEnded, noteAdClosed, clearRewardedCount, unlockInterstitials, noteOfferShown, noteAdReason,
} from './session.js';
import { isAdFree, storeOpen } from './purchases.js';
import { creditItems, payLandmark, itemsText } from './rewards.js';
import { REWARDED } from './monetisation.js';
import { maybeAskForReview } from './review.js';
import { askForReminders, refreshReminders } from './reminders.js';
import { track } from './analytics.js';
import Paywall from './Paywall.jsx';
import { hasBlooms, liliesOf, pinsOf } from './lilies.js';
import {
  MAX_HEARTS, GRANT, POWERUP_PRICE, POWERUPS, earnedPowerups, unlockedPowerups,
  granted, markGranted, tutorialSeen, markTutorialSeen,
  lifeLessonWaiting, setLifeLessonWaiting, STREAK_CHEST,
} from './powerups.js';
import fx from './feedback.js';
import { onBack } from './backButton.js';
import { createBoardInput } from './boardInput.js';
import { playtestLevel, playtestCount, setPlaytestAt } from './playtest.js';
import {
  TESTER, strictMode, setStrictMode, logModeSwitch, logRating, openLog, logTap, dropTap, closeLog, reopenLog, stashLog, noteLog,
  logMessage, logVisibility, logPointer, cellAt, isComputer, pointerRecording,
  swappedControls, setSwappedControls,
} from './playlog.js';

// the early ponds get a coach line under the board that names the mistake just
// made — a teaching aid that switches off once the rules should be second nature.
const COACH_LEVELS = 15;

/* THE LEARNING STRETCH. On these first ponds a rule-breaking tap still bounces
 * off and still gets named in the coach line, but it costs nothing: no heart,
 * no fail card, no ad to carry on. Someone three minutes into their first
 * session is not making mistakes, they are finding out how the game works, and
 * a run ended by that is a player who does not come back tomorrow.
 *
 * The hearts are not merely ignored here — they are not DRAWN. A threat display
 * over a pond that cannot be lost teaches the wrong thing about the game.
 *
 * It ends at Pond 9, which is exactly where Second Chance is handed over (see
 * introPond in powerups.js): the stakes and the tool for managing them arrive
 * in the same breath, and neither shows up alone.
 */
const SAFE_PONDS = 8;

// remembers that the "hearts count from here" note has been shown
const STAKES_NOTE = 'dominopath.stakesnote.v1';

// How long the victory drum plays before the pond-cleared card comes up. Five
// beats, 300ms apart (see fx.drumroll), plus a moment for the last one to ring.
const DRUM_MS = 1500;

// How long the open flower is held on screen to wilt before the bud takes over.
// Must match the `wilt` keyframes in styles.css, or the crystal ball either pops to a
// bud mid-animation or sits invisible waiting for the swap.
const WILT_MS = 300;

/* The little board drawn on each rule chip. Three cells' worth of diagram is
 * enough to recognise a rule you have already been taught — which is all this
 * has to do. Tapping the chip opens the full played demo behind it.
 *
 * Filled squares are pads, the outlined one is open water, the slashed one is
 * the pad that would sink.
 */
function RuleGlyph({ id }) {
  const pad = '#12A582';
  const bad = '#e2604f';
  const off = 'rgba(18, 165, 130, 0.22)';
  const sq = (x, y, fill) => <rect key={`${x}-${y}`} x={x} y={y} width="8" height="8" rx="2" fill={fill} />;
  let cells;
  if (id === 'one') {
    cells = [sq(1, 1, pad), sq(11, 1, pad), sq(1, 11, off), sq(11, 11, off)];
  } else if (id === 'route') {
    cells = [sq(1, 1, pad), sq(11, 1, pad), sq(11, 11, pad), sq(1, 11, off)];
  } else {
    cells = [sq(1, 1, pad), sq(11, 1, pad), sq(1, 11, pad), sq(11, 11, bad)];
  }
  return (
    <svg viewBox="0 0 20 20" className="rulechip__glyph" aria-hidden="true">{cells}</svg>
  );
}

const RULE_NOTES = {
  count: 'A reed patch has more than two pads. A patch holds one hop at most.',
  split: 'Two pads in one patch aren’t touching. A hop is two pads side by side.',
  square: 'Four pads in a square would sink. Break up the block.',
  'split-path': 'Every patch is full, but Mosskip can’t reach the crystal ball yet. The route only needs the patches it passes through, so lift the pads it doesn’t use.',
};

// Coach-line wording when a placement is REJECTED for breaking a rule (keyed to
// engine's placementBreaksRule). Phrased for a move that didn't happen.
const COACH_NOTES = {
  square: 'That would pack four pads into a 2×2 square, and squares sink.',
  count: 'This patch already has its one hop. A patch never holds more than two pads.',
  split: 'A hop is two pads side by side, and that pad wouldn’t touch its partner.',
};

/* The hands-on half of each power-up's lesson. After its popup the board dims,
   the hand points at the tray button and the frog says what to do; the lesson
   ends once the player has used it and seen what it did. Steps:
     tap    the hand on the tray button (the board waits)
     slip   Second Chance only: the hand on a tile that breaks a rule, so the
            player makes the slip on purpose and watches the shield take it
     saved  the shield took it
     after  what just happened
     wait   Extra Life with every heart still there: said now, and the hand comes
            back to the tray the first time a heart is lost */
const POWER_LESSON = {
  reveal: {
    tap: '**Tap Reveal a Hop.** The dragonfly will lay the next hop of the route for you.',
    after: 'There it is! Whenever a patch has you stuck, **Reveal a Hop** shows the way.',
  },
  shield: {
    tap: '**Tap Second Chance** to raise Mosskip’s shield.',
    slip: 'Shield up! Now **tap the tile I’m pointing at**. It breaks a rule, so watch the shield.',
    slipFree: 'Shield up! Your **next slip** won’t cost a heart.',
    saved: 'The shield took it. **No heart lost!** Raise it before a risky move.',
  },
  life: {
    wait: '**Extra Life** gives back a heart you lost. Your hearts are full, so I’ll show you when you need it.',
    tap: 'You lost a heart. **Tap Extra Life** to get it back.',
    after: 'Heart back! Tap **Extra Life** any time a slip costs you one.',
  },
};
const LESSON_TONE = { tap: 'hint', slip: 'hint', saved: 'good', after: 'good', wait: 'say' };

/**
 * The pond-cleared celebration, beat by beat in ms from the overlay appearing.
 *
 * ONE source of truth, deliberately: these go out as CSS custom properties, so
 * the stylesheet reads them as animation delays and the effect below schedules
 * the sounds off the same numbers. The last version of this screen had its
 * timing split between a stylesheet and a pile of setTimeouts, and every tweak
 * meant hunting for the other half.
 *
 * The shape is a landing, not a fade-in: the frog is in the air before anything
 * else exists, everything after `land` is the impact resolving outward — title,
 * then stars, then the numbers, then the way out.
 */
const WIN_BEATS = {
  leap: 60,      // frog enters, still airborne
  land: 460,     // touchdown — the screen shakes, the splash rings out
  title: 600,
  star: 820,     // first star; the rest follow at STAR_GAP
  chips: 1290,
  actions: 1450,
};
const STAR_GAP = 160;

/* Testers only (playlog.js): the questions when a pond ends, written into that
   pond's play-log record — where the tester was most stuck (after a win: they
   point at a cell on the board) and whether they guessed. How hard it felt is
   asked on the play screen instead (TesterBar). Small buttons the player can
   just walk past. */
const GUESSES = [['yes', 'Yes'], ['no', 'No'], ['unsure', 'Not sure']];
function AskRow({ q, options, value, onPick }) {
  return (
    <div className="rateask" role="group" aria-label={q}>
      <span className="rateask__q">{q}</span>
      <div className="rateask__row">
        {options.map(([v, label]) => (
          <button
            key={v}
            type="button"
            className={`rateask__btn${value === v ? ' rateask__btn--on' : ''}`}
            aria-pressed={value === v}
            onClick={() => { fx.uiTap(); onPick(v); }}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
function TesterAsk({ ask, n, onAnswer, onPickStuck, children }) {
  const stuck = ask.stuckCell;
  const stuckLabel = typeof stuck === 'number'
    ? `Row ${Math.floor(stuck / n) + 1}, column ${(stuck % n) + 1} ✓`
    : 'Show me';
  return (
    <div className="testerask">
      {children}
      {onPickStuck && (
        <AskRow
          q="Where were you most stuck?"
          options={[['pick', stuckLabel], ['skip', 'Skip']]}
          value={typeof stuck === 'number' ? 'pick' : stuck}
          onPick={(v) => (v === 'pick' ? onPickStuck() : onAnswer({ stuckCell: 'skip' }))}
        />
      )}
      <AskRow q="Did you guess anywhere?" options={GUESSES} value={ask.guessed} onPick={(v) => onAnswer({ guessed: v })} />
    </div>
  );
}

/* Testers only: one compact row under the hearts — strict mode, switchable
   mid-pond, and how hard the pond feels, tappable at any moment (every tap goes
   in the record with its time, so a change of mind mid-pond shows). */
const FEEL = [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']];
// The Easy / Medium / Hard control itself — in the bar, and again on the win
// and fail cards (with `label`), since most testers rate once the pond is over.
function FeelPicker({ rating, onRate, label = null }) {
  const row = (
    <div className="mtester__rate" role="group" aria-label="How hard is this pond?">
      {FEEL.map(([v, text]) => (
        <button
          key={v}
          type="button"
          className={`mtester__btn${rating === v ? ' mtester__btn--on' : ''}`}
          aria-pressed={rating === v}
          onClick={() => onRate(v)}
        >
          {text}
        </button>
      ))}
    </div>
  );
  if (!label) return row;
  return (
    <div className="rateask mtester--card">
      <span className="rateask__q">{label}</span>
      {row}
    </div>
  );
}
function TesterBar({ strict, onStrict, swapped, onControls, rating, onRate }) {
  return (
    <div className="mtester" role="group" aria-label="Tester controls">
      <button
        type="button"
        className={`mtester__strict${strict ? ' mtester__strict--on' : ''}`}
        aria-pressed={strict}
        onClick={onStrict}
        title="Strict mode: a pad off the answer route costs a heart"
      >
        Strict: {strict ? 'on' : 'off'}
      </button>
      <button
        type="button"
        className={`mtester__strict${swapped ? ' mtester__strict--swap' : ''}`}
        aria-pressed={swapped}
        onClick={onControls}
        title={swapped ? 'Tap puts a cross, double tap puts a pad' : 'Tap puts a pad, double tap puts a cross'}
      >
        Tap: {swapped ? '✕' : 'pad'}
      </button>
      <FeelPicker rating={rating} onRate={onRate} />
    </div>
  );
}

// how the gesture recogniser (boardInput.js) names a move, as the play log does
const GESTURE = { tap: 'tap', judge: 'tap', double: 'double', paint: 'drag', 'paint-mid': 'drag', alt: 'long' };

// BFS out over filled pads from `origin`, tagging each with a delay by distance
// so the connect-pulse travels the trail like a signal down a wire.
function trailFrom(board, n, origin) {
  const [sr, sc] = origin;
  if (!board[sr] || board[sr][sc] !== FILL) return [];
  const out = [];
  const seen = new Set([key(sr, sc)]);
  let frontier = [[sr, sc]];
  let d = 0;
  while (frontier.length) {
    for (const [r, c] of frontier) out.push({ r, c, delay: d * 45 });
    const next = [];
    for (const [r, c] of frontier) {
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const rr = r + dr, cc = c + dc, k = key(rr, cc);
        if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
        if (board[rr] && board[rr][cc] === FILL && !seen.has(k)) { seen.add(k); next.push([rr, cc]); }
      }
    }
    frontier = next; d += 1;
  }
  return out;
}

export default function Game({ startLevel, daily = false, playtest = false, fromTutorial = false, onExit, onTutorial }) {
  const [goalVariant, setGoalVariant] = useState(GOAL);
  const [goalPreview, setGoalPreview] = useState('auto');
  const [padVariant, setPadVariant] = useState(0);
  const [, setProgress] = useState(loadProgress);
  // Settable, because the pond-cleared card walks straight on to the next pond
  // rather than sending the player back to the map for it. Bumping this is the
  // whole move — the level-swap reset below rebuilds everything off it.
  const [idx, setIdx] = useState(() => {
    const start = startLevel ?? loadProgress().last;
    return Math.max(start | 0, 0);
  });
  // Pond idx is level number idx + 1 on the ladder (ladder.js): its board is
  // drawn from the banks the first time it is opened and kept from then on. The
  // Daily is fixed by the date instead, and sized by how far the player is.
  /* A golden-fish pond is a bonus board that sits outside the ladder: no level
     number, one heart, five times the league points. It is resolved once, when
     the pond is entered, and held — re-resolving it on a re-render would deal a
     different board underneath the player. */
  const [fishRun, setFishRun] = useState(null);
  const base = useMemo(
    () => (playtest ? playtestLevel(playtest, idx)
      : fishRun || (daily ? dailyLevel(frontier(Infinity, loadProgress()) + 1) : levelAt(idx + 1))),
    [idx, daily, fishRun, playtest],
  );
  /* Playtest ponds (playtest.js) sit outside the ladder: nothing they do is
     written to the ladder, progress, league or wallet. For every pond-number gate
     (coach lines, the learning stretch, power-up grants) they count as a pond well
     past the opening, where the rules are second nature. */
  const onLadder = !daily && !playtest;
  const gate = playtest ? 10_000 : idx;
  // which tester set this is ('check', 'v4', 'hardest' or 'ten', playtest.js), its size and its name
  const PLAYTEST_COUNT = playtest ? playtestCount(playtest) : 1;
  const setName = ({ hardest: 'Hardest', ten: '10×10 ponds' })[playtest] ?? 'Playtest';
  useEffect(() => { if (playtest) setPlaytestAt(playtest, idx % PLAYTEST_COUNT); }, [playtest, idx, PLAYTEST_COUNT]);

  // The pond's one flower, on the goal — it opens when the route reaches it.
  const lilies = useMemo(() => (hasBlooms(gate) ? liliesOf(base) : null), [gate, base]);

  // The proven cells stay as locked pads — clues on the board, the same cells the
  // buds used to pin (a mean 2.73 extra anchors per pond). The win does not need
  // them joined: reaching the crystal ball by a legal route is enough (engine.js).
  const level = useMemo(() => {
    if (!lilies) return base;
    const have = new Set(base.anchors.map(([r, c]) => key(r, c)));
    const extra = pinsOf(base).filter(([r, c]) => !have.has(key(r, c)));
    return extra.length ? { ...base, anchors: [...base.anchors, ...extra] } : base;
  }, [base, lilies]);

  /* The learning stretch — see SAFE_PONDS. The Daily Pond is never in it: a
     player who has found the daily has been here before, and its board is
     drawn from the whole ladder rather than the opening ponds. */
  const safePond = !daily && gate < SAFE_PONDS;

  /* Testers' strict mode (playlog.js): a pad off the stored route is refused
     like a rule-breaking one. The same switch is on Home's tester sheet and in the
     tester bar here, where it takes effect at once (the record notes the switch).
     Always false outside a tester build, so free play is untouched. */
  const [strict, setStrict] = useState(strictMode);
  const routeSet = useMemo(() => new Set(level.solution.map(([r, c]) => key(r, c))), [level]);
  const offRoute = (r, c) => strict && !routeSet.has(key(r, c));
  // Testers' swapped controls (tap = ✕, double tap = pad; boardInput.js): on
  // Home's tester buttons and the tester bar here. Always false for players.
  const [swapped, setSwapped] = useState(swappedControls);

  const [board, setBoard] = useState(() => makeBoard(level));
  const [owner, setOwner] = useState(idx);
  const [paused, setPaused] = useState(false);
  // Lives + power-ups (see powerups.js). Hearts and the tray stock reset every
  // attempt; `shielded` is a live Second Chance waiting to be spent; `failed`
  // freezes the board and raises the out-of-lives card. `heartFx` (a keyed
  // {kind,nonce}) replays the loss/gain flourish on the hearts display. `powerTut`
  // holds the id of the power-up whose one-time tutorial is on screen.
  /* A fish pond gives ONE heart, which is the whole of its risk. Everything
     that refills hearts reads this rather than MAX_HEARTS. */
  const maxHearts = base.fish ? FISH_HEARTS : MAX_HEARTS;
  const [hearts, setHearts] = useState(maxHearts);
  // Meowdoku's running score: each patch that locks in pays patchScore() for the
  // combo step it landed on (beats.js), shown in the header
  const [score, setScore] = useState(0);
  // The tray IS the wallet now (see powerups.js): the three assists are handed
  // over once and never refill, so an attempt starts with whatever is left and a
  // spend is written straight back to the persisted wallet.
  const [stock, setStock] = useState(freshStock);
  const [shielded, setShielded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [heartFx, setHeartFx] = useState(null);
  const heartFxNonce = useRef(0);
  // The assists still to be explained, in tray order. A queue rather than a
  // single id: a player who arrives at pond 22 having never stood on 7, 9 or 11
  // is handed all three at once and has to be taught all three.
  const [tutQueue, setTutQueue] = useState([]);
  // { id, step } while a power-up's hands-on lesson runs (POWER_LESSON); the
  // next popup in the queue waits for it
  const [lesson, setLesson] = useState(null);
  const powerTut = (!lesson && tutQueue[0]) || null;
  const lessonTap = lesson?.step === 'tap' ? lesson.id : null;
  // The assists the player has been given. Empty until Pond 7, so the early
  // ponds show no tray at all rather than three buttons reading zero.
  const [unlocked, setUnlocked] = useState(unlockedPowerups);
  // The purse, mirrored into state so a spend or a payout redraws the shop.
  const [coins, setCoins] = useState(getCoins);
  // The id of the assist whose refill sheet is open — raised by tapping an
  // empty tray button, which is the moment the player wants one and the only
  // moment the offer is worth making.
  const [refill, setRefill] = useState(null);
  // the three rules, on their own screen behind the ❔ in the game bar
  const [howto, setHowto] = useState(false);
  // which rule chip is open, as an index into SLIDES — the same played demo the
  // "?" screen shows, reached in one tap from the board instead of three.
  const [rule, setRule] = useState(null);
  // A rewarded ad is on screen or on its way (ads.js): 'playing' freezes the
  // board and every button that could ask for a second one.
  const [adState, setAdState] = useState(null);
  // revives taken this attempt (ad continues); REWARDED.reviveLimit caps them
  // (Meowdoku: none). Reset with every attempt.
  const [revived, setRevived] = useState(0);
  // An interstitial is playing as this pond starts (adPolicy.js): a curtain
  // hides the board until it closes. `offer` is the no-ads paywall standing in
  // for one, once a day.
  const [interAd, setInterAd] = useState(false);
  const [offer, setOffer] = useState(false);
  // What the win card can still double or save with an ad: the landmark chest
  // this clear paid ({ L, items, doubled }), and which ×2 / repair were taken.
  const [landmark, setLandmark] = useState(null);
  const [took, setTook] = useState({});
  // re-render while an ad is loading behind a disabled "No ad right now" button
  const [, setAdTick] = useState(0);
  // the one-time "last heart" warning, and the league result of this win
  const warned = useRef(false);
  const padsLaid = useRef(0);
  const [leagueRes, setLeagueRes] = useState(null);
  const [fishOffer, setFishOffer] = useState(false);
  const [spot, setSpot] = useState([]);
  const [ripple, setRipple] = useState(null);
  const [toast, setToast] = useState(null);
  // The win card is derived from `won && cheerDone`, never from a standalone
  // flag. (There used to be a third term, `dismissed` — a "Stay a moment"
  // button that hid the card to leave the finished pond on show. It is gone, so
  // nothing can set it any more and the term went with it.) Both it and the
  // cheer are cleared whenever the crossing is broken or the board changes.
  // The victory celebration: the frog stays on the pad it has sat on all along
  // and drums the win out. `cheerDone` marks the end of the drum, which is when
  // the win card is allowed up.
  const [cheer, setCheer] = useState(false);
  const [cheerDone, setCheerDone] = useState(false);
  const nonce = useRef(0);
  const lastFill = useRef(null);    // last cell turned into a pad (pulse origin)
  /* The gesture recogniser (boardInput.js). Made once, before anything below can
     ask it to cancel; its callbacks read the latest render through `gestureCb`,
     which is filled in further down next to the board edits it calls. */
  const gestureCb = useRef(null);
  const [input] = useState(() => createBoardInput({
    state: (r, c) => gestureCb.current.state(r, c),
    fixed: (r, c) => gestureCb.current.fixed(r, c),
    skip: (r, c) => gestureCb.current.skip(r, c),
    breaks: (r, c) => gestureCb.current.breaks(r, c),
    set: (r, c, ns, how) => gestureCb.current.set(r, c, ns, how),
    snapshot: () => gestureCb.current.snapshot(),
    restore: (snap) => gestureCb.current.restore(snap),
    swapped: () => gestureCb.current.swapped(),
  }));
  const streak = useRef(0);       // consecutive pad placements -> rising pitch
  // last frame's completed patches + error count, so we can fire a chime/haptic
  // the instant a NEW patch locks in or a NEW rule break appears.
  const prevFx = useRef({ sat: new Set(), err: 0, pieces: 0, filled: 0, ready: false });
  const [pop, setPop] = useState([]); // cells to flash when a patch locks in
  const [muted, setMuted] = useState(() => !fx.getSettings().sound);
  // the reacting frog's transient mood (auto-reverts to a steady mood)
  const [moodFlash, setMoodFlash] = useState(null);
  const moodTimer = useRef(null);
  // rapid consecutive patch completions -> a combo (the score's multiplier;
  // nothing on screen). `done` holds the patches that have already fed it this
  // attempt, so pulling a pad out and dropping it back in re-completes a patch
  // without chaining the counter up.
  const comboRef = useRef({ n: 0, t: 0, done: new Set() });
  const [pulse, setPulse] = useState(null);      // { cells, nonce } connect ripple
  const pulseNonce = useRef(0);
  /* Praise (praise.js): only for a breakthrough, a recovery or a deep read,
     judged on the active clock — time with the pond playable and on screen.
     `praisePond` is the attempt's record, made on its first move. */
  const [praise, setPraise] = useState(null);    // { word, kind, nonce }
  const praiseNonce = useRef(0);
  const praisePond = useRef(null);
  const [pclock] = useState(() => activeClock());
  const busyRef = useRef(false);
  // Reveal a Hop's dragonfly in mid-delivery (see flyReveal). Null when it isn't
  // on the pond; `flightTimers` holds the legs of the flight so an exit, a reset
  // or a level change can cancel it rather than leave the board frozen.
  const [courier, setCourier] = useState(null);
  const flightTimers = useRef([]);
  const courierNonce = useRef(0);
  // cells where a wrong pad was rejected — drawn as a red ✕ (see Board `wrong`)
  const [wrongCells, setWrongCells] = useState(() => new Set());
  // the early-pond coach line: { text, n } (n keys the fade + resets the timer)
  const [mistake, setMistake] = useState(null);
  const coachNonce = useRef(0);
  // scoring: a solve is graded on hints + wrong taps + solve time; achievements
  // and the Daily streak are recorded once when it's won.
  const hintUsed = useRef(false);
  const wrongCount = useRef(0);
  const maxCombo = useRef(0);
  const startMs = useRef(Date.now());
  const recorded = useRef(false);
  const [wonStars, setWonStars] = useState(0);
  // How the run was won, snapshotted when it is recorded — the refs above are
  // wiped by the next attempt, and the win screen wants to boast about this one.
  const [wonRun, setWonRun] = useState(null); // { ms, flawless, unaided, combo }
  // Today's streak check-in when this win was the day's first (meta.js checkIn):
  // the streak page shows it before the win card and Continue clears it.
  const [streakPage, setStreakPage] = useState(null);
  const [achQueue, setAchQueue] = useState([]);
  // The hero frog is airborne until the landing beat, then throws its arms up.
  // One state flip, and it is the difference between a frog arriving and a frog
  // sliding in already posed.
  const [heroPose, setHeroPose] = useState('leap');
  // The tester play log (playlog.js): the record of the attempt in progress, and
  // the ended record the questions write to, with the answers so far. Null
  // outside a tester build. `picking` is "Where were you most stuck?" waiting for
  // a cell: the win card steps aside and the next tap on the board is the answer.
  const plog = useRef(null);
  const [ask, setAsk] = useState(null);   // { w, rating, stuckCell, guessed }
  const [picking, setPicking] = useState(false);
  // the tester's Easy / Medium / Hard for this record, as last tapped
  const [rating, setRating] = useState(null);
  // the hearts as of right now, for a record closed from a cleanup or a handler
  const heartsLive = useRef(hearts);
  heartsLive.current = hearts;

  // A flower that closes has to be SEEN closing. Blooms are derived
  // from the board, so lifting a pad shuts one instantly — and a silent snap from
  // flower to bud reads as the game taking something back, especially when the pad
  // you lifted is nowhere near the crystal ball that reacted. Holding the open flower on
  // screen for one wilt turns that into cause and effect. (The effects that drive
  // it sit further down, next to the bloom state they read.)
  const [wilting, setWilting] = useState(() => new Set());
  const prevOpen = useRef(new Set());

  /* The guided opening (guidance.js). `gStage` is how far the guide has gone on
     this board: 0 quiet, 1 the patch is lit and it says what to look for, 2 the
     hand is on the tile. Any change to the board starts it over, so it only ever
     speaks into a pause. `gStats` is how much help this attempt took — what
     readiness is scored on. `slipped` makes the next pause short: a slip is
     answered, not left to sit. */
  const [gStage, setGStage] = useState(0);
  const gStageLive = useRef(0);   // the same, for the guide's timers
  const gStats = useRef({ looks: 0, shows: 0, asks: 0, slips: 0, lifts: 0 });
  const slipped = useRef(false);
  const gMoved = useRef(false);   // has the player touched this attempt's board yet
  const [graduated, setGraduated] = useState(false);
  /* On the teaching ponds a refused tap also SHOWS the rule it broke — the same
     picture the tutorial taught it with (RuleFx.jsx): the overfull patch traced
     in red, the two pads that don't touch with a snapped line between them, the
     square boxed — and the pads involved shake. { fx, tiles, n } */
  const [teach, setTeach] = useState(null);

  // Walking on to the next pond from the win card changes `idx` under the whole
  // component, so this is the one place that scrubs the finished pond off it.
  if (owner !== idx) {
    setOwner(idx);
    setBoard(makeBoard(level));
    setSpot([]);
    setRipple(null);
    setCheer(false);
    setCheerDone(false);
    setPop([]);
    setPaused(false);
    setHowto(false);
    setToast(null);
    padsLaid.current = 0;
    warned.current = false;
    // the pond just cleared left every flower open; without this the first bloom
    // diff on the new pond reads all of them as having just closed and wilts
    // flowers that were never there
    setWilting(new Set());
    prevOpen.current = new Set();
    setHearts(maxHearts);
    setScore(0);
    setStock(freshStock());
    setShielded(false);
    setLesson(null);
    setFailed(false);
    setHeartFx(null);
    setAdState(null);
    setRevived(0);
    setLandmark(null);
    setTook({});
    setStreakPage(null);
    setRefill(null);
    setCoins(getCoins());
    streak.current = 0;
    prevFx.current = { sat: new Set(), err: 0, pieces: 0, filled: 0, ready: false };
    comboRef.current = { n: 0, t: 0, done: new Set() };
    lastFill.current = null;
    setMoodFlash(null);
    setPraise(null);
    praisePond.current = null;
    setPulse(null);
    setWrongCells(new Set());
    setMistake(null);
    hintUsed.current = false;
    wrongCount.current = 0;
    maxCombo.current = 0;
    startMs.current = Date.now();
    recorded.current = false;
    setWonStars(0);
    setWonRun(null);
    setHeroPose('leap');
    setStreakPage(null);
    setGStage(0);
    gStats.current = { looks: 0, shows: 0, asks: 0, slips: 0, lifts: 0 };
    slipped.current = false;
    gMoved.current = false;
    setGraduated(false);
    input.cancel();
    clearFlight();
  }

  const report = useMemo(() => analyze(level, board), [level, board]);

  // Winning is the crystal ball open with every locked pad joined to the frog — a
  // STRICTER test than analyze()'s, which accepted a completed patch stranded as
  // an island (pond 5 has such a board).
  const bloom = useMemo(
    () => (lilies ? bloomState(level, board, report, lilies) : null),
    [lilies, level, board, report],
  );
  const won = bloom ? bloom.whole : report.won;

  // frog mid-celebration -> board frozen; the card waits for the last beat.
  const animating = cheer && !cheerDone;
  // the day's first win shows the streak page first, as Meowdoku opens its
  // streak page before the win page (game_page.gd :4425-4437, :4565-4584)
  const streakUp = won && cheerDone && !!streakPage;
  const showWin = won && cheerDone && !streakPage;
  // The board is frozen while the dragonfly is mid-delivery — it is placing pads
  // the player did not tap, so letting taps land underneath it would put the
  // board somewhere neither of them chose. It unfreezes the moment both pads are
  // down (`done`), not when the sprite finally leaves: the flight out is a
  // flourish, and holding the board for it would just feel like lag.
  const interactive = !animating && !showWin && !streakUp && !paused && !failed && !powerTut && !refill
    && !howto && !adState && !interAd && !offer && (!courier || courier.done);

  /* How the guide behaves on this pond, or null when it stays quiet: off the
     ladder (Daily, playtest, a golden fish) or once the player is ready. Read
     once per pond — readiness only moves when a pond ends. */
  const guideCfg = useMemo(
    () => (onLadder && !fishRun ? guideFor(idx + 1) : null),
    [idx, onLadder, fishRun],
  );
  const guiding = !!guideCfg && !won;

  // Every change to the board starts the guide over; a pause walks it up.
  useEffect(() => {
    if (!guiding || !interactive) { setGStage(0); return undefined; }
    if (guideCfg.dim) {
      // the lead ponds: the board stays dimmed to the next tile throughout, and
      // the hand follows a beat after each pad lands, so the landing is seen
      setGStage(1);
      const t = setTimeout(() => setGStage(2), gMoved.current ? LEAD_STEP_MS : 0);
      return () => clearTimeout(t);
    }
    const slip = slipped.current;
    slipped.current = false;
    const { look, show } = pauses(guideCfg, { n: level.n, moved: gMoved.current, slip });
    setGStage(0);
    gStageLive.current = 0;
    // a stage only ever climbs: "Show me" may already have brought the hand
    const climb = (to) => {
      if (gStageLive.current >= to) return;
      if (to === 1) gStats.current.looks += 1; else markShown();
      gStageLive.current = to;
      setMistake(null);
      setGStage(to);
    };
    const timers = [setTimeout(() => climb(1), look), setTimeout(() => climb(2), show)];
    return () => timers.forEach(clearTimeout);
    // markShown/setMistake are stable over refs and setState
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board, guiding, interactive, guideCfg]);

  // The hand on the tile is help the pond did not ask the player to earn: it
  // counts against readiness, and (like a hint) keeps the win from being clean.
  function markShown() {
    gStats.current.shows += 1;
    if (onLadder) noteDirty(idx + 1);
  }

  /* nextStep is the grader run live, and it can search. It reads a DEFERRED
     copy of the board, so a tap paints first and the guide catches up a frame
     later in a render React may interrupt (on the lead ponds the hand already
     waits LEAD_STEP_MS). It is cached per board, so the climb from stage 1 to 2
     on the same board does not solve it a second time. A deferred board from the
     pond before is never read against this one. */
  const guideNow = useMemo(() => ({ level, board }), [level, board]);
  const guideIn = useDeferredValue(guideNow);
  const hintCache = useRef(new WeakMap());
  const hint = useMemo(() => {
    if (!guiding || gStage === 0 || guideIn.level !== level) return null;
    const cache = hintCache.current;
    if (!cache.has(guideIn.board)) cache.set(guideIn.board, nextStep(level, guideIn.board));
    return cache.get(guideIn.board);
  }, [guiding, gStage, level, guideIn]);
  const hintCell = hint && gStage === 2 ? hint.cell : null;
  // on the lead ponds the dimming holds steady between hops; only the hand moves
  const leadCell = guideCfg?.dim && hint ? hint.cell : null;
  // …and the reason under the board, the lit cells and the faint ✕ stay put too
  const tellStage = guideCfg?.dim && hint ? 2 : gStage;
  // praise waits while anything else is speaking under or over the board
  busyRef.current = !!(mistake || lesson || teach || (hint && gStage > 0));

  // The frog's expression. A transient `moodFlash` (happy/worried, set on events)
  // wins; otherwise a steady mood — it leans in and watches (`look`) when the
  // solve is close (last patch, or the trail already reaches the crystal ball), else
  // rests (`idle`).
  const oneLeft = report.totalRegions - report.regionsDone <= 1 && report.regionsDone > 0;
  const steadyMood = (oneLeft || report.goalReached) ? 'look' : 'idle';
  const frogMood = moodFlash || steadyMood;

  function flashMood(m, ms) {
    clearTimeout(moodTimer.current);
    setMoodFlash(m);
    moodTimer.current = setTimeout(() => setMoodFlash(null), ms);
  }

  // replay the hearts flourish ('loss' shake, 'gain' pop). The bumped nonce keys
  // the display so the animation restarts even when the same kind repeats.
  function bumpHeart(kind) {
    heartFxNonce.current += 1;
    setHeartFx({ kind, nonce: heartFxNonce.current });
  }

  // The tray for a fresh attempt: the live wallet, read fresh so a restart shows
  // what earlier attempts have already spent rather than quietly topping up.
  function freshStock() {
    return { ...getWallet() };
  }

  // A spend goes straight through to the persisted wallet — there is no
  // per-attempt base left to absorb it.
  function persistBankSpend(id, count) {
    setWallet({ ...getWallet(), [id]: Math.max(0, count) });
  }

  // Credit `n` of an assist to the wallet and show it in the tray straight away.
  // The single path every top-up runs through — the grant, an ad, a purchase —
  // so the persisted wallet and the tray can never drift apart.
  function creditPower(id, n = 1) {
    const w = getWallet();
    setWallet({ ...w, [id]: (w[id] || 0) + n });
    setStock(freshStock());
  }

  // show (or refresh) the coach line under the board. The bumped nonce restarts
  // its auto-hide timer and replays the entrance even when the text repeats.
  // `key` names the message for the tester play log
  function showMistake(text, key = null) {
    coachNonce.current += 1;
    setMistake({ text, n: coachNonce.current, key });
  }

  function showNote(text, key = null) {
    coachNonce.current += 1;
    setMistake({ text, n: coachNonce.current, note: true, key });
  }
  /* --------------------------------------------------- the tester play log
     One record per attempt: opened when a pond (or a restart) begins, closed as
     a win, a fail or — when the player walks away mid-pond — a quit. */
  const heartsNow = () => (safePond ? null : heartsLive.current);
  function logStart() {
    closeLog(plog.current, 'quit', { heartsLeft: heartsNow() });
    plog.current = TESTER ? openLog(level, {
      L: onLadder && !level.fish ? idx + 1 : null,
      set: playtest || (level.fish ? 'fish' : daily ? 'daily' : 'ladder'),
      kind: level.fish ? 'fish' : daily ? 'daily' : playtest ? 'playtest' : (level.kind ?? 'normal'),
      order: playtest ? { pos: (idx % PLAYTEST_COUNT) + 1, of: PLAYTEST_COUNT } : null,
      strict,
    }) : null;
    setAsk(null);
    setPicking(false);
    setRating(null);
  }
  const logEv = (r, c, kind, extra) =>
    logTap(plog.current, r == null ? null : r * level.n + c, kind, extra);
  function logEnd(result, heartsLeft = heartsNow()) {
    const w = plog.current;
    if (!w || w.rec.result) return;
    const stars = result === 'win'
      ? gradeStars({ usedHint: hintUsed.current, wrong: wrongCount.current })
      : null;
    closeLog(w, result, { heartsLeft, stars });
    setAsk({ w, stuckCell: w.rec.stuckCell, guessed: w.rec.guessed });
  }
  // the tester bar: strict mode on or off now, and how hard the pond feels
  function toggleStrict() {
    fx.uiTap();
    const to = !strict;
    setStrictMode(to);
    setStrict(to);
    logModeSwitch(plog.current, to ? 'strict' : 'free');
  }
  function toggleControls() {
    fx.uiTap();
    const to = !swapped;
    input.cancel();   // a tap in flight was read under the old controls
    setSwappedControls(to);
    setSwapped(to);
    logMessage(plog.current, `controls:${to ? 'swapped' : 'standard'}`);
  }
  function rateFeel(v) {
    fx.uiTap();
    logRating(plog.current, v);
    setRating(v);
  }
  function answer(patch) {
    if (!ask) return;
    noteLog(ask.w, patch);
    setAsk({ ...ask, ...patch });
  }
  // "Where were you most stuck?": the answer is a cell, read off the tap rather
  // than passed to the board, which stays exactly as it was won
  function pickStuck(e) {
    const cell = cellAt(level.n, e.clientX, e.clientY);
    if (cell == null) return;
    answer({ stuckCell: cell });
    setSpot([[Math.floor(cell / level.n), cell % level.n]]);
    setPicking(false);
  }
  useEffect(() => {
    logStart();
    // a closed tab never unmounts, so keep what there is on the way out; time
    // with the app hidden is kept apart so it is not read as thinking time
    const hide = () => stashLog(plog.current, { heartsLeft: heartsNow() });
    const vis = () => logVisibility(plog.current, document.hidden);
    // the pointer trail over the board, on a computer, while the switch is on
    const move = (e) => logPointer(plog.current, e.clientX, e.clientY);
    const trail = TESTER && isComputer() && pointerRecording();
    window.addEventListener('pagehide', hide);
    document.addEventListener('visibilitychange', vis);
    if (trail) window.addEventListener('pointermove', move, { passive: true });
    return () => {
      window.removeEventListener('pagehide', hide);
      document.removeEventListener('visibilitychange', vis);
      if (trail) window.removeEventListener('pointermove', move);
      closeLog(plog.current, 'quit', { heartsLeft: heartsNow() });
      plog.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level]);

  /* ------------------------------------------- the pond-start interstitial
     MONETISATION_PLAN.md §4.2: an interstitial only ever plays as a pond
     starts, before its board is seen, and only when adPolicy.js says yes. A
     curtain hides the board until the ad closes, and the pond's clock starts
     after it. Once a day the no-ads offer takes a session's third one's place;
     closed, the pond starts with no ad at all. Runs once per board (a ref, so
     StrictMode's second mount does not ask twice) and on every restart. */
  const startedFor = useRef(null);
  function pondStart() {
    if (playtest) return;
    const kind = level.fish ? 'fish' : daily ? 'daily' : 'ladder';
    track('pond_start', { kind, pond: onLadder ? idx + 1 : null });
    const forced = takeForcedInterstitial();
    const d = interstitialDecision({
      adFree: isAdFree(), kind, pond: idx + 1, guided: !!guideCfg,
      session: sessionInfo(), ready: interstitialReady(), roll: Math.random(),
      storeOpen: storeOpen(), today: dayKey(),
    });
    if (d.unlock) unlockInterstitials();
    if (d.rolled) clearRewardedCount();
    noteAdReason(forced ? 'forced' : d.reason);
    if (d.offer && !forced) {
      noteOfferShown(dayKey());
      setOffer(true);
      return;
    }
    if (!d.show && !(forced && interstitialReady())) {
      track('ad_interstitial_skipped', { reason: d.reason, kind });
      return;
    }
    setInterAd(true);
    showInterstitial({ kind, pond: idx + 1 }).finally(() => {
      setInterAd(false);
      startMs.current = Date.now();
    });
  }
  useEffect(() => {
    if (startedFor.current === level) return;
    startedFor.current = level;
    pondStart();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level]);
  function closeOffer() {
    setOffer(false);
    noteAdClosed('offer');
    startMs.current = Date.now();
  }

  useEffect(() => {
    if (won) logEnd('win');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won]);
  // every rule / coach line and toast the game puts up goes in the record
  useEffect(() => {
    if (mistake?.key) logMessage(plog.current, mistake.key);
  }, [mistake]);
  useEffect(() => {
    if (typeof toast === 'string') logMessage(plog.current, `toast:${toast}`);
  }, [toast]);
  useEffect(() => {
    if (rule !== null) logMessage(plog.current, `rule:${RULE_CHIPS[rule]?.id ?? rule}`);
  }, [rule]);
  useEffect(() => {
    if (howto) logMessage(plog.current, 'howto');
  }, [howto]);

  // Record the solve exactly once: progress first (so achievement stats see this
  // pond as done), then meta — stars, best time, the Daily streak, achievements.
  useEffect(() => {
    if (!won) { recorded.current = false; return; }
    if (recorded.current) return;
    recorded.current = true;
    // the session's first pond is behind it: interstitials may follow (adPolicy.js)
    if (!playtest) noteGameEnded();
    if (guideCfg) {
      const g = noteGuidedPond(idx + 1, guideCfg.name, {
        ...gStats.current, result: 'win', ms: Date.now() - startMs.current,
      });
      setGraduated(g.justReady);
    }
    if (fishRun) {
      // A bonus pond sits outside the ladder: it moves no difficulty state and
      // marks no progress. All it pays is league points, at five times the rate.
      clearGoldenFish();
    } else if (onLadder) {
      const first = !loadProgress().done.includes(idx);
      noteWin(idx + 1, { first });
      markSolved(idx);
      noteJustSolved(idx);   // the map celebrates this pad on the way back
      // a landmark pond's first clear opens its chest (rewards.js), doubled by an ad
      const chest = first ? payLandmark(idx + 1) : null;
      if (chest) {
        setLandmark({ L: idx + 1, items: chest });
        setStock(freshStock());
        track('landmark_chest', { pond: idx + 1 });
      }
    }
    /* Every pond scores in the league — and scoring is what makes the table
       move, because that is when the opponents around the player are boosted
       and the ones above start closing (league.js). */
    if (playtest) {
      setWonStars(gradeStars({ usedHint: hintUsed.current, wrong: wrongCount.current }));
      setWonRun({
        ms: startMs.current ? Date.now() - startMs.current : null,
        flawless: wrongCount.current === 0,
        unaided: !hintUsed.current,
        combo: maxCombo.current,
        coins: 0,
        taps: padsLaid.current,
        need: Math.max(1, (() => {
          const locked = new Set(level.anchors.map(([r, c]) => key(r, c)));
          return level.solution.filter(([r, c]) => !locked.has(key(r, c))).length;
        })()),
      });
      setStreakPage(null);
      return;
    }
    setLeagueRes(league.noteWin({ hearts, multiplier: fishRun ? FISH_POINTS : 1 }));
    // noteWin above is what brings a bonus pond due, so this is read after it
    if (!fishRun && !daily) setFishOffer(goldenFishDue());
    const stars = gradeStars({ usedHint: hintUsed.current, wrong: wrongCount.current });
    const ms = startMs.current ? Date.now() - startMs.current : null;
    // the day's first win on a ladder pond or the Daily keeps the streak (not a
    // golden fish: Meowdoku counts main levels and the daily challenge only)
    const res = recordSolve(daily ? `daily:${dayKey()}` : idx, {
      stars, ms, isDaily: daily, streakWin: !fishRun, maxCombo: maxCombo.current,
    });
    setProgress(loadProgress());
    setWonStars(res.stars);
    setWonRun({
      ms,
      flawless: wrongCount.current === 0,
      unaided: !hintUsed.current,
      combo: maxCombo.current,
      coins: res.coins,
      // the tap grade: pads laid against the fewest the pond could be solved in —
      // the route's pads, less the locked ones already down (the pond has one route)
      taps: padsLaid.current,
      need: Math.max(1, (() => {
        const locked = new Set(level.anchors.map(([r, c]) => key(r, c)));
        return level.solution.filter(([r, c]) => !locked.has(key(r, c))).length;
      })()),
    });
    setCoins(getCoins());
    // Set either way: a second win today records a solve but keeps nothing new,
    // and must not show the streak page the first one did.
    setStreakPage(res.streak);
    if (res.streak?.chest) setStock(freshStock());   // Day 7's chest credited the wallet; show it
    if (res.newlyUnlocked.length) setAchQueue((q) => [...q, ...res.newlyUnlocked]);
    track('pond_end', { result: 'win', kind: fishRun ? 'fish' : daily ? 'daily' : 'ladder', pond: onLadder ? idx + 1 : null, stars: res.stars });
    // Tracker.track_spark_streak, on every check-in
    if (res.streak) track('streak_checkin', { streak: res.streak.n, best: res.streak.best });
    // the reminders follow today's streak; a Daily win is the moment a reminder
    // means something, so that is when the player is asked, once
    const day = { checkedIn: true, streak: liveStreak() };
    if (daily) askForReminders(day).then(() => refreshReminders(day));
    else if (res.streak) refreshReminders(day);
    // the store review card, once, after a 3-star ladder win (review.js); it waits
    // for the win card to be up rather than landing on the drum roll
    if (onLadder && !fishRun) {
      const pond = idx + 1;
      setTimeout(() => maybeAskForReview({ pond, stars: res.stars }), 2600);
    }
  }, [won, idx, daily]);

  /**
   * The celebration's soundtrack and its one pose change, scheduled off the same
   * WIN_BEATS the stylesheet animates to. Runs when the card appears and unwinds
   * on the way out, so dismissing early cannot leave a star chiming into an empty
   * screen.
   */
  useEffect(() => {
    if (!showWin) return undefined;
    setHeroPose('leap');
    const timers = [
      setTimeout(() => { setHeroPose('cheer'); fx.landing(); }, WIN_BEATS.land),
      ...Array.from({ length: wonStars }, (_, i) => (
        setTimeout(() => fx.starHit(i), WIN_BEATS.star + i * STAR_GAP)
      )),
    ];
    return () => timers.forEach(clearTimeout);
  }, [showWin, wonStars]);

  // show unlocked achievements one at a time
  useEffect(() => {
    if (!achQueue.length) return undefined;
    const t = setTimeout(() => setAchQueue((q) => q.slice(1)), 3200);
    return () => clearTimeout(t);
  }, [achQueue]);

  // (declared up with the rest of the state, so the level-swap reset can clear
  // both before this effect first runs on a new pond)
  useEffect(() => {
    if (!bloom) { prevOpen.current = new Set(); return; }
    const now = new Set(bloom.blooms.filter((b) => b.open).map((b) => b.tip));
    const closed = [...prevOpen.current].filter((t) => !now.has(t));
    prevOpen.current = now;
    if (closed.length) setWilting(new Set(closed));
  }, [bloom]);
  useEffect(() => {
    if (!wilting.size) return undefined;
    const t = setTimeout(() => setWilting(new Set()), WILT_MS);
    return () => clearTimeout(t);
  }, [wilting]);

  // The moment-to-moment juice, all fired on the transition (this frame vs last):
  //   • a patch locks in  -> ribbit + pop + sparkles, a COMBO if it's a fast
  //                          streak, and the frog does a happy hop
  //   • two islands merge -> the "it connects!" pulse runs along the joined trail
  //   • a rule break      -> error glug + the frog looks worried
  useEffect(() => {
    const prev = prevFx.current;
    if (!prev.ready) {
      prevFx.current = {
        sat: new Set(report.satisfied), err: report.errors.size,
        pieces: report.pieces, filled: report.filled, ready: true,
      };
      return;
    }

    // Every satisfied patch is now a rule-valid hop (two touching pads) — wrong
    // moves never land, they're rejected at placement — so any newly-completed
    // patch is worth celebrating.
    const newly = [...report.satisfied].filter((i) => !prev.sat.has(i));
    if (newly.length) {
      // combo: count completions that land within a short window of each other.
      // A patch only counts the FIRST time it locks in — re-completing one you
      // already banked (clear a pad, tap it back) must not extend the streak.
      const now = (typeof performance !== 'undefined' ? performance.now() : 0);
      const c = comboRef.current;
      const fresh = newly.filter((i) => !c.done.has(i));
      if (fresh.length) {
        c.n = (now - c.t < 2500) ? c.n + fresh.length : fresh.length;
        c.t = now;
        fresh.forEach((i) => c.done.add(i));
        if (c.n > maxCombo.current) maxCombo.current = c.n;
        const firstStep = c.n - fresh.length;
        setScore((v) => v + fresh.reduce((acc, _, k) => acc + patchScore(firstStep + k), 0));
      }
      fx.regionComplete(Math.max(0, report.regionsDone - 1), fresh.length ? c.n : 1);
      flashMood('happy', 850);
      const cells = [];
      newly.forEach((ri) => level.regions[ri].forEach(([r, cc]) => {
        if (board[r][cc] === FILL) cells.push([r, cc]);
      }));
      if (cells.length) setPop(cells);
    }

    // an island merge (pieces dropped while pads grew) = a connection was made
    if (!report.won && report.pieces < prev.pieces && report.filled > prev.filled && lastFill.current) {
      const cells = trailFrom(board, level.n, lastFill.current);
      if (cells.length > 1) {
        pulseNonce.current += 1;
        setPulse({ cells, nonce: pulseNonce.current });
        fx.connect();
      }
    }

    if (report.errors.size > prev.err && report.errors.size > 0) {
      fx.error();
      flashMood('worried', 950);
    }

    prevFx.current = {
      sat: new Set(report.satisfied), err: report.errors.size,
      pieces: report.pieces, filled: report.filled, ready: true,
    };
  }, [report, level, board]);

  // A single voice follows the visible word; cleanup stops it on pause,
  // navigation, replacement or victory so remarks never talk over one another.
  useEffect(() => {
    if (!praise || won || paused || howto || lesson) return undefined;
    fx.praise(praise.word);
    return () => fx.stopPraise();
  }, [praise, won, paused, howto, lesson]);

  // clear the praise + connect pulse after they finish animating
  useEffect(() => {
    if (!praise) return undefined;
    const t = setTimeout(() => setPraise(null), PRAISE_MS);
    return () => clearTimeout(t);
  }, [praise]);

  /* The praise clock stops whenever the pond is not there to be played: a
     sheet or card over it, the drum roll, the app in the background. */
  useEffect(() => { pclock.hold('play', !interactive); }, [interactive]);
  useEffect(() => {
    const away = () => pclock.hold('away', document.visibilityState === 'hidden');
    away();
    document.addEventListener('visibilitychange', away);
    return () => document.removeEventListener('visibilitychange', away);
  }, []);

  // Help since the last right pad keeps the next one from being praised: the
  // guide pointing (or lighting the patch) gave the answer away.
  useEffect(() => {
    if (gStage > 0 && praisePond.current) praisePond.current.helped = true;
  }, [gStage]);
  useEffect(() => {
    if (!pulse) return undefined;
    const t = setTimeout(() => setPulse(null), 900);
    return () => clearTimeout(t);
  }, [pulse]);
  useEffect(() => () => clearTimeout(moodTimer.current), []);
  // the dragonfly's flight legs, so leaving mid-delivery doesn't fire timers at
  // an unmounted board
  useEffect(() => () => flightTimers.current.forEach(clearTimeout), []);

  useEffect(() => {
    if (!pop.length) return undefined;
    const t = setTimeout(() => setPop([]), 640);
    return () => clearTimeout(t);
  }, [pop]);

  // The pond is solved — the frog celebrates WHERE IT IS. It used to walk itself
  // pad by pad to the crystal ball, which spent a few seconds replaying a route the
  // player had just finished building, and emptied the start pad to do it.
  useEffect(() => {
    if (!won || cheer || cheerDone) return;
    setCheer(true);
    fx.drumroll(); // the win sound: the royal drums play alone, no fx.win() fanfare
  }, [won, cheer, cheerDone]);

  // Hold the board for the drum, then let the card up.
  useEffect(() => {
    if (!cheer || cheerDone) return undefined;
    const t = setTimeout(() => setCheerDone(true), DRUM_MS);
    return () => clearTimeout(t);
  }, [cheer, cheerDone]);

  // Crossing broken (a pad pulled, a rule tripped) -> clear the celebration so
  // it can play fresh the next time the pond comes together.
  useEffect(() => {
    if (won) return;
    setCheer(false);
    setCheerDone(false);
  }, [won]);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), typeof toast === 'string' && toast.length > 40 ? INTRO_MS : 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // the rule picture plays once, long enough to read, then clears
  useEffect(() => {
    if (!teach) return undefined;
    const t = setTimeout(() => setTeach(null), 1800);
    return () => clearTimeout(t);
  }, [teach]);

  // the coach line fades on its own after a few seconds
  useEffect(() => {
    if (!mistake) return undefined;
    const t = setTimeout(() => setMistake(null), mistake.good && guideCfg ? 1600 : 5200);
    return () => clearTimeout(t);
  }, [mistake]);

  useEffect(() => {
    if (!spot.length) return undefined;
    const t = setTimeout(() => setSpot([]), 3200);
    return () => clearTimeout(t);
  }, [spot]);

  // never let a held pad be judged after the game screen is gone
  useEffect(() => () => input.cancel(), []);

  /* Android's back button (backButton.js). It closes what is open, pauses a pond
     in play, and leaves a finished one; while a card or a dragonfly is mid-way it
     waits. Registered once and read through a ref, so a sheet opened over the
     pond stays above it in the handler stack. */
  const backRef = useRef(null);
  backRef.current = () => {
    // top layer first: the ad sits over the fail card and the refill sheet
    // an ad on screen takes its own back presses (HouseAd.jsx, or the native ad);
    // while one is on its way the pond just waits
    if (adState || interAd) return true;
    if (rule) { fx.uiTap(); setRule(null); return true; }
    if (refill) { fx.uiTap(); setRefill(null); return true; }
    if (powerTut) { dismissTutorial(); return true; }
    if (howto) { fx.uiTap(); setHowto(false); return true; }
    if (paused) { fx.uiTap(); setPaused(false); return true; }
    // the streak page waits for its own buttons, as Meowdoku's does (on_escape)
    if (streakUp) return true;
    if (showWin || failed) { fx.uiTap(); onExit(); return true; }
    if (!interactive) return true;
    fx.uiTap();
    setPaused(true);
    return true;
  };
  useEffect(() => onBack(() => backRef.current()), []);

  // Set a cell to a SPECIFIC state (not a cycle), with the matching sound and
  // ripple. All board edits funnel through here. A pad is a wrong move ONLY when
  // it breaks one of the three rules — not because it's off some stored solution.
  // `how` is the gesture that made it (boardInput.js); a drag's ✕ gets the light
  // paint tick instead of the full two-stroke mark.
  function applyState(r, c, ns, how = 'tap') {
    const k = key(r, c);
    const cur = live.current;
    if (cheer) setCheer(false);
    if (cheerDone) setCheerDone(false);

    // A pad that would break a rule (2×2 block, or a bad-count/split patch) is
    // rejected: rather than letting an illegal pad sit on the board, we mark a red
    // ✕ and — for the first ponds — name the rule in the coach line. Any pad that
    // keeps all three rules is allowed, solution or not — except in the testers'
    // strict mode, where a pad off the stored route is refused the same way
    // ('strict': no coach line, the red ✕ and the heart say it).
    const broken = ns === FILL
      ? (placementBreaksRule(level, cur, r, c) || (offRoute(r, c) ? 'strict' : null))
      : null;
    // a double tap takes its first tap back as if it never landed (the pad, or
    // in the testers' swapped controls the ✕), so its log entry goes too and the
    // pair reads as the one move it was meant as
    const was = cur[r][c];
    if (how === 'double' && was !== EMPTY) dropTap(plog.current, r * level.n + c, was === FILL ? 'pad' : 'x');
    if (broken) {
      streak.current = 0;
      wrongCount.current += 1;
      // a red ✕ under a "Brilliant!" reads as the game contradicting itself
      setPraise(null);
      if (guiding) { gStats.current.slips += 1; slipped.current = true; gMoved.current = true; }
      logEv(r, c, 'refused', { why: broken });
      // A committed rule-breaking tap bounces off as a red ✕. If a Second Chance
      // is armed it's spent to save the heart; otherwise a heart is lost, and
      // running dry fails the pond. Either way the illegal pad never lands.
      if (safePond) {
        // The learning stretch: the pad is still refused and the rule is still
        // named, but nothing is spent finding that out.
        fx.error();
      } else if (shielded) {
        setShielded(false);
        fx.shield('absorb');
        setToast('🛡️ Second Chance saved a heart.');
        if (lesson?.id === 'shield') setLesson({ id: 'shield', step: 'saved' });
      } else {
        fx.error();
        const left = Math.max(0, hearts - 1);
        /* game_page.gd:3810-3830 — shown once per attempt and never again. The
           hearts are already on screen, so a warning that repeats is noise. */
        if (left === 1 && !warned.current) { warned.current = true; setToast(LAST_CHANCE); }
        setHearts(left);
        bumpHeart('loss');
        logEv(r, c, 'heart');
        // a heart gone is when a revive or an Extra Life may soon be wanted
        preloadRewarded();
        // Extra Life's lesson was waiting for exactly this
        if (left > 0 && !lesson && lifeLessonWaiting() && (stock.life || 0) > 0
          && unlocked.some((p) => p.id === 'life')) {
          setLesson({ id: 'life', step: 'tap' });
        }
        if (left === 0) {
          logEnd('fail', 0);
          if (guiding) noteGuidedPond(idx + 1, guideCfg.name, { ...gStats.current, result: 'fail' });
          setFailed(true); fx.fail();
          if (!playtest) {
            noteGameEnded();
            track('pond_end', { result: 'fail', kind: fishRun ? 'fish' : daily ? 'daily' : 'ladder', pond: onLadder ? idx + 1 : null });
          }
          if (onLadder) noteFail(idx + 1);
          // the points already banked are safe; the multiplier is not
          if (!playtest) league.noteFail();
        }
      }
      flashMood('worried', 950);
      if (gate < COACH_LEVELS && COACH_NOTES[broken]) showMistake(COACH_NOTES[broken], `coach:${broken}`);
      if (broken !== 'strict' && (gate < COACH_LEVELS || guiding)) {
        nonce.current += 1;
        const pic = breakFx(level, cur, r, c, broken, nonce.current);
        // the coach line says the rule, so the picture goes without its label
        setTeach({ fx: pic.fx.map(({ text, splash, ...f }) => f), tiles: cellFx(pic.bad, 'cell--bad'), n: nonce.current });
      }
      const wrongNow = new Set(wrongLive.current).add(k);
      wrongLive.current = wrongNow;
      setWrongCells(wrongNow);
      commitCell(r, c, MARK);
      notePraise(r, c, MARK, cur[r][c], cur);
      return;
    }

    // the play log names the edit by what the cell was and what it becomes
    gMoved.current = true;
    if (guiding && was === FILL && ns !== FILL && how !== 'double') gStats.current.lifts += 1;
    if (was !== ns) {
      logEv(r, c, ns === FILL ? 'pad' : ns === MARK ? 'x' : was === FILL ? 'lift' : 'clearx', { g: GESTURE[how] ?? how });
    }

    if (ns === FILL) {
      streak.current += 1;
      padsLaid.current += 1;   // for the tap grade on the win card
      fx.placePad(streak.current);
      lastFill.current = [r, c];
      if (gate < COACH_LEVELS) setMistake(null); // a right move clears the coach line
    } else {
      streak.current = 0;
      if (how === 'paint' || how === 'paint-mid') fx.paint(how === 'paint');
      else if (ns === MARK) fx.mark();
      else fx.clearCell();
    }
    // any non-wrong edit clears a lingering red-✕ flag on this cell
    if (wrongLive.current.has(k)) {
      const left = new Set(wrongLive.current);
      left.delete(k);
      wrongLive.current = left;
      setWrongCells(left);
    }
    commitCell(r, c, ns);
    if (ns === FILL) {
      nonce.current += 1;
      setRipple({ k, nonce: nonce.current });
    }
    if (was !== ns) notePraise(r, c, ns, was, cur);
  }

  /* Praise (praise.js). Every move is booked on the active clock; a right pad
     is then judged, and only when some praise is still possible does it pay
     for moveRank's search — a tick later, so the pad's own sound and ripple
     go first. `before` is the board the pad was laid on. */
  function notePraise(r, c, ns, was, before) {
    const n = level.n;
    const after = live.current;
    const at = pclock.now();
    if (praisePond.current?.level !== level) praisePond.current = startPond(level);
    const p = praisePond.current;
    let dirty = false;
    for (let rr = 0; rr < n && !dirty; rr++) {
      for (let cc = 0; cc < n; cc++) {
        const on = routeSet.has(key(rr, cc));
        if ((after[rr][cc] === FILL && !on) || (after[rr][cc] === MARK && on)) { dirty = true; break; }
      }
    }
    const cand = onMove(p, {
      at,
      cell: r * n + c,
      pad: ns === FILL,
      lifted: was === FILL && ns !== FILL,
      onRoute: routeSet.has(key(r, c)),
      dirty,
      pace: pace(),
    });
    if (!cand) return;
    if (cand.paceSample != null) notePace(cand.paceSample);
    const last = level.solution.every(([rr, cc]) => after[rr][cc] === FILL);
    const m = { ...cand, last, busy: busyRef.current };
    if (!judge({ ...m, rank: 4 })) return;
    setTimeout(() => {
      // a reset, a new pond or a praise from a faster move since
      if (praisePond.current !== p) return;
      const kind = judge({
        ...m,
        rank: moveRank(level, before, r, c) ?? 1,
        busy: busyRef.current,
        count: p.count,
        sincePraiseMs: p.lastPraiseAt == null ? Infinity : at - p.lastPraiseAt,
      });
      if (!kind) return;
      praised(p, at);
      praiseNonce.current += 1;
      setPraise({ word: wordFor(kind), kind, nonce: praiseNonce.current });
      logMessage(plog.current, `praise:${kind}`);
      track('praise', { kind, pond: onLadder ? idx + 1 : null, n });
    }, 0);
  }

  /* The board as of RIGHT NOW. A drag changes several cells inside one pointer
     event, and a second tap can land before React has rendered the first, so
     the gesture code reads and writes these rather than the last render's state. */
  const live = useRef(board);
  live.current = board;
  const wrongLive = useRef(wrongCells);
  wrongLive.current = wrongCells;
  function commitCell(r, c, ns) {
    const next = live.current.map((row) => row.slice());
    next[r][c] = ns;
    live.current = next;
    setBoard(next);
  }

  /* What a pad changes besides the board — so a double tap can take its first
     tap's pad back as if it had never landed (Meowdoku drops that first tap from
     its step log the same way). Without this, a patch the pad briefly completed
     would stay "already scored" and pay nothing when it is completed for real. */
  const scoreLive = useRef(score);
  scoreLive.current = score;
  function snapshot() {
    const cmb = comboRef.current;
    return {
      score: scoreLive.current,
      combo: { n: cmb.n, t: cmb.t, done: new Set(cmb.done) },
      maxCombo: maxCombo.current,
      streak: streak.current,
      padsLaid: padsLaid.current,
      lastFill: lastFill.current,
    };
  }
  function restore(s) {
    if (!s) return;
    setScore(s.score);
    comboRef.current = s.combo;
    maxCombo.current = s.maxCombo;
    streak.current = s.streak;
    padsLaid.current = s.padsLaid;
    lastFill.current = s.lastFill;
  }

  // tap = pad, double tap = ✕ (the other way round with testers' swapped
  // controls), drag paints ✕ — see boardInput.js
  gestureCb.current = {
    state: (r, c) => live.current[r][c],
    fixed: (r, c) => isAnchor(level, r, c),
    skip: (r, c) => isAnchor(level, r, c) || wrongLive.current.has(key(r, c)),
    // a strict-mode refusal is held through the double-tap window like a rule
    // break, so a double tap meant as a ✕ is never charged for it
    breaks: (r, c) => !!placementBreaksRule(level, live.current, r, c) || offRoute(r, c),
    set: (r, c, ns, how) => applyState(r, c, ns, how),
    snapshot,
    restore,
    swapped: () => swapped,
  };

  /* Into a golden-fish pond. It replaces the board in play without touching the
     ladder, so the pond number behind it is untouched and still waiting. */
  function playFish() {
    fx.uiTap();
    const lv = goldenFishLevel();
    if (!lv) { setFishOffer(false); clearGoldenFish(); return; }
    setFishOffer(false);
    setFishRun(lv);
  }

  /* Turned down. Two refusals in a row and the game stops offering for a while
     (their skip-suppression variant) — an offer that keeps coming back after a
     no is just a thing to dismiss. */
  function skipFish() {
    fx.uiTap();
    setFishOffer(false);
    clearGoldenFish({ skipped: true });
  }

  /* Out of a bonus pond and back to the ladder where it interrupted. */
  function leaveFish() {
    fx.uiTap();
    setFishRun(null);
  }

  function reset() {
    setScore(0);
    fx.uiTap();
    // starting the pond over mid-attempt is not a clean win any more (a restart
    // after the fail card was already counted by the fail itself)
    if (onLadder && !won) noteDirty(idx + 1);
    streak.current = 0;
    prevFx.current = { sat: new Set(), err: 0, pieces: 0, filled: 0, ready: false };
    comboRef.current = { n: 0, t: 0, done: new Set() };
    setPraise(null);
    praisePond.current = null;
    input.cancel();
    clearFlight();
    setBoard(makeBoard(level));
    setCheer(false);
    setCheerDone(false);
    setSpot([]);
    setPop([]);
    setWrongCells(new Set());
    setMistake(null);
    // a fresh attempt: full hearts, the tray refilled (base + whatever bank is
    // left after earlier spends), and the slip/time counters wiped clean too.
    setHearts(maxHearts);
    setStock(freshStock());
    setShielded(false);
    setLesson(null);
    setFailed(false);
    setHeartFx(null);
    setAdState(null);
    setRevived(0);
    setLandmark(null);
    setTook({});
    hintUsed.current = false;
    wrongCount.current = 0;
    maxCombo.current = 0;
    gStats.current = { looks: 0, shows: 0, asks: 0, slips: 0, lifts: 0 };
    slipped.current = false;
    gMoved.current = false;
    setGStage(0);
    startMs.current = Date.now();
    logStart();   // a restart is a new attempt, and a new play-log record
    pondStart();  // …and a pond start, for the interstitial rules (Meowdoku: normal_restart)
  }

  // There IS a next pond to walk on to — the ladder never ends — except from
  // the Daily, which is a one-off and falls back to the map.
  const hasNext = !daily;

  function nextPond() {
    if (!hasNext) return;
    fx.uiTap();
    setIdx(idx + 1);
  }

  function toggleSound() {
    const on = fx.toggleSound();
    setMuted(!on);
    if (on) fx.uiTap();
  }

  /* --------------------------------------------------------------- power-ups */

  /** Cancel any flight in progress and unfreeze the board. */
  function clearFlight() {
    flightTimers.current.forEach(clearTimeout);
    flightTimers.current = [];
    setCourier(null);
  }
  const laterInFlight = (ms, fn) => {
    flightTimers.current.push(setTimeout(fn, ms));
  };

  // Reveal a Hop — the dragonfly carries the route's pads into the next patch
  // along the route (walking out from the frog) that isn't finished: one pad or
  // two, however many the route uses there. The patch is cleared of any stray
  // pads/✕ first so what lands is always rule-clean; locked pads stay put.
  // Grades like a hint, since it hands over part of the answer.
  function revealHop() {
    const solSet = new Set(level.solution.map(([r, c]) => key(r, c)));
    const locked = new Set(level.anchors.map(([r, c]) => key(r, c)));
    const owner = new Map();
    level.regions.forEach((cells, i) => cells.forEach(([r, c]) => owner.set(key(r, c), i)));
    // the route's cells in the order the frog crosses them
    const order = [level.start];
    const seen = new Set([key(level.start[0], level.start[1])]);
    for (let h = 0; h < order.length; h++) {
      const [r, c] = order[h];
      for (const [rr, cc] of [[r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]]) {
        const k = key(rr, cc);
        if (solSet.has(k) && !seen.has(k)) { seen.add(k); order.push([rr, cc]); }
      }
    }
    let target = null;
    const tried = new Set();
    for (const [r, c] of order) {
      const i = owner.get(key(r, c));
      if (tried.has(i)) continue;
      tried.add(i);
      const cells = level.regions[i];
      const finished = cells.every(([rr, cc]) =>
        (board[rr][cc] === FILL) === solSet.has(key(rr, cc)));
      if (finished) continue;
      const pads = order.filter(([rr, cc]) => owner.get(key(rr, cc)) === i && !locked.has(key(rr, cc)));
      if (pads.length) { target = { i, pads }; break; }
    }
    if (!target) { setToast('The whole route is already down.'); return; }

    hintUsed.current = true;
    if (praisePond.current) praisePond.current.helped = true;
    logEv(target.pads[0][0], target.pads[0][1], 'hint', { cells: target.pads.map(([r, c]) => r * level.n + c) });
    if (onLadder) noteDirty(idx + 1);
    const nc = Math.max(0, stock.reveal - 1);
    setStock((s) => ({ ...s, reveal: Math.max(0, s.reveal - 1) }));
    persistBankSpend('reveal', nc);
    if (gate < COACH_LEVELS) setMistake(null);
    setWrongCells((s) => {
      const n = new Set(s);
      for (const [r, c] of level.regions[target.i]) n.delete(key(r, c));
      return n;
    });
    // clear the patch up front either way — a stray pad left under the incoming
    // hop would read as the dragonfly having botched the delivery (a locked pad
    // is part of the route and stays)
    setBoard((b) => {
      const copy = b.map((row) => row.slice());
      for (const [r, c] of level.regions[target.i]) if (!locked.has(key(r, c))) copy[r][c] = EMPTY;
      return copy;
    });
    // In route order, so the pads land in the order the frog would cross them
    // rather than in whatever order the region happens to list them.
    const pads = [...target.pads];
    flyReveal(pads);
    return true;
  }

  /**
   * Fly the dragonfly in, drop the pads one at a time under it, and send it
   * away again.
   *
   * The flight is the point: a power-up that silently rewrites the board reads
   * like the game correcting the player, whereas something visibly arriving,
   * leaving two pads and going reads as help. So the pads land WHEN the courier
   * is over them, not when the button was pressed — hence the timed legs rather
   * than one state update.
   *
   * Everything here is cosmetic. `dropPad` is the only step that touches the
   * board, so if the flight is cancelled part-way (exit, reset, level change)
   * the worst case is a half-delivered patch, which is an ordinary legal board.
   */
  function flyReveal(pads) {
    const dropPad = ([r, c]) => {
      lastFill.current = [r, c];
      setBoard((b) => {
        const copy = b.map((row) => row.slice());
        copy[r][c] = FILL;
        return copy;
      });
    };

    // Reduced motion: no flight, just the delivery.
    if (typeof window !== 'undefined'
        && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      pads.forEach(dropPad);
      setSpot(pads);
      fx.powerup();
      flashMood('happy', 850);
      return;
    }

    // It enters over the nearest edge and leaves over the far one, so it crosses
    // the pond rather than doubling back on itself.
    const n = level.n;
    const [r0, c0] = pads[0];
    const edges = [[-1.6, c0], [n + 0.6, c0], [r0, -1.6], [r0, n + 0.6]];
    const near = edges.reduce((a, b) => (
      Math.hypot(b[0] - r0, b[1] - c0) < Math.hypot(a[0] - r0, a[1] - c0) ? b : a));
    const [rN, cN] = pads[pads.length - 1];
    const far = edges.reduce((a, b) => (
      Math.hypot(b[0] - rN, b[1] - cN) > Math.hypot(a[0] - rN, a[1] - cN) ? b : a));

    // heading, in degrees, for a sprite drawn nose-up
    const turnTo = (from, to) =>
      (Math.atan2(to[1] - from[1], -(to[0] - from[0])) * 180) / Math.PI;

    courierNonce.current += 1;
    const nonce = courierNonce.current;
    const LEG_IN = 460, LEG_OVER = 260, LEG_OUT = 420, HOVER = 150;

    // mounted off the pond, already pointed at where it is going
    setCourier({ at: near, turn: turnTo(near, pads[0]), leg: LEG_IN, gone: false, done: false, drops: [], nonce });
    fx.wings(LEG_IN + HOVER + LEG_OVER + HOVER);

    // one frame later, so the browser has a starting position to transition FROM
    laterInFlight(30, () => {
      setCourier((f) => f && { ...f, at: pads[0] });
    });

    let t = 30 + LEG_IN;
    pads.forEach((pad, i) => {
      laterInFlight(t, () => {
        dropPad(pad);
        const last = i === pads.length - 1;
        setCourier((f) => f && { ...f, drops: [...f.drops, pad], done: f.done || last });
        if (i === 0) { fx.powerup(); flashMood('happy', 850); }
      });
      const next = pads[i + 1];
      if (next) {
        laterInFlight(t + HOVER, () => {
          setCourier((f) => f && { ...f, at: next, turn: turnTo(pad, next), leg: LEG_OVER });
        });
        t += HOVER + LEG_OVER;
      }
    });

    // away over the far edge, then gone
    laterInFlight(t + HOVER, () => {
      setSpot(pads);
      setCourier((f) => f && { ...f, at: far, turn: turnTo(pads[pads.length - 1], far), leg: LEG_OUT });
    });
    laterInFlight(t + HOVER + LEG_OUT - 200, () => {
      setCourier((f) => f && { ...f, gone: true });
    });
    laterInFlight(t + HOVER + LEG_OUT + 220, clearFlight);
  }

  // 🛡️ Second Chance — arm the shield. It waits until the next rule-breaking tap,
  // then is spent to save that heart (see applyState).
  function armShield() {
    if (shielded) return;
    const nc = Math.max(0, stock.shield - 1);
    setStock((s) => ({ ...s, shield: Math.max(0, s.shield - 1) }));
    persistBankSpend('shield', nc);
    if (onLadder) noteDirty(idx + 1);
    logEv(null, null, 'powerup', { id: 'shield' });
    setShielded(true);
    fx.shield('arm');
    setToast('🛡️ Second Chance armed. Your next slip is forgiven.');
    return true;
  }

  // ❤️ Extra Life — refill one lost heart. A no-op (kept in stock) when full.
  function refillHeart() {
    if (hearts >= maxHearts) { setToast('Your hearts are already full.'); return; }
    const nc = Math.max(0, stock.life - 1);
    setStock((s) => ({ ...s, life: Math.max(0, s.life - 1) }));
    persistBankSpend('life', nc);
    if (onLadder) noteDirty(idx + 1);
    logEv(null, null, 'powerup', { id: 'life' });
    setHearts((h) => Math.min(maxHearts, h + 1));
    bumpHeart('gain');
    fx.life();
    setToast('❤️ A heart restored.');
    return true;
  }

  // Tray dispatch. Guards stock/availability so a spent or inapplicable assist
  // does nothing (Extra Life is the one exception — it reports "already full"
  // without spending, handled inside refillHeart).
  function activatePower(id) {
    if (!interactive) return;
    if (lesson && (lesson.step !== 'tap' || lesson.id !== id)) return;
    // Out of them: this tap is the player asking for one, so answer with the
    // two ways to get one rather than doing nothing.
    if ((stock[id] || 0) <= 0) { fx.uiTap(); preloadRewarded(); setRefill(id); return; }
    const used = id === 'reveal' ? revealHop() : id === 'shield' ? armShield() : id === 'life' ? refillHeart() : false;
    if (used && lessonTap === id) setLesson({ id, step: id === 'shield' ? 'slip' : 'after' });
  }

  // Buy one with coins. Guarded on the persisted purse rather than on `coins`,
  // so a stale render cannot mint an assist for free.
  function buyPower(id) {
    const left = spendCoins(POWERUP_PRICE);
    if (left === null) { fx.error(); setToast('Not enough coins for that yet.'); return; }
    setCoins(left);
    creditPower(id, 1);
    fx.life();
    setRefill(null);
    const p = POWERUPS.find((x) => x.id === id);
    setToast(`${p ? p.name : 'Power-up'} bought. One added to your tray.`);
  }

  // The popup closes onto the hands-on lesson; the next popup in the queue
  // follows once that lesson ends.
  function dismissTutorial() {
    const id = powerTut;
    setTutQueue((q) => q.slice(1));
    fx.uiTap();
    if (!id) return;
    // none in stock to practise with (an old or reset save): the reading is it
    if ((stock[id] || 0) <= 0) { markTutorialSeen(id); return; }
    setLesson({ id, step: id === 'life' && hearts >= maxHearts ? 'wait' : 'tap' });
  }

  function endLesson() {
    if (!lesson) return;
    markTutorialSeen(lesson.id);
    // a waiting Extra Life lesson resumes at the first lost heart
    if (lesson.id === 'life') setLifeLessonWaiting(lesson.step === 'wait');
    setLesson(null);
  }

  // Results stay until acknowledged, so slower readers never miss the payoff.

  // Second Chance's practice slip: a tile where a pad would break a rule. With
  // none on the board the frog just says the next slip is covered.
  const slipCell = useMemo(() => {
    if (lesson?.id !== 'shield' || lesson.step !== 'slip' || !shielded) return null;
    for (let r = 0; r < level.n; r++) {
      for (let c = 0; c < level.n; c++) {
        if (board[r][c] === EMPTY && !isAnchor(level, r, c) && placementBreaksRule(level, board, r, c)) return [r, c];
      }
    }
    return null;
  }, [lesson, shielded, board, level]);

  /* --------------------------------------------------------- rewarded ads
   * Everything an ad can buy here, all through ads.js showRewarded (AdMob in the
   * app, the house promo on the web): a continue when the hearts run out, one
   * power-up when the tray is empty, the ×2 on the streak's Day 7 chest and on
   * a landmark chest, and a missed day's streak repair. It
   * pays only on the reward callback; "No ad right now" when none is loaded. */

  // Watch one ad for `placement`; `onReward` runs only if it paid.
  async function watchFor(placement, opts, onReward) {
    if (adState) return;
    fx.uiTap();
    setAdState('playing');
    const result = await showRewarded(placement, opts);
    setAdState(null);
    if (result === 'rewarded') onReward();
    else if (result === 'unavailable') setToast('No ad right now. Try again in a moment.');
  }

  // A continue or a power-up, in the middle of a pond: the pond's clock skips
  // the time the ad was up.
  function startAd(purpose = 'revive') {
    const began = Date.now();
    const p = POWERUPS.find((x) => x.id === purpose);
    const revive = purpose === 'revive';
    watchFor(revive ? 'revive' : `assist_${purpose}`, {
      label: revive ? 'Claim your hearts & carry on' : `Claim +1 ${p?.name || 'power-up'}`,
      // a power-up lost to a missing reward callback is owed (rewards.js); a revive's moment has passed
      restore: revive ? null : { [purpose]: 1 },
    }, () => claimAd(purpose)).finally(() => {
      startMs.current += Date.now() - began;
    });
  }

  // Reward earned. A continue drops the player straight back onto the board they
  // failed on (it was never cleared) rather than restarting it, with every heart
  // back (Meowdoku refills to the cap); a power-up lands in the tray, ready to
  // use on the patch that prompted the ask.
  function claimAd(purpose) {
    if (purpose === 'revive') {
      if (onLadder) noteRevive(idx + 1);
      // the failed record plays on: the same attempt, hearts back
      reopenLog(plog.current);
      logEv(null, null, 'powerup', { id: 'revive' });
      setRevived((n) => n + 1);
      setFailed(false);
      setHearts(REWARDED.reviveFull ? maxHearts : 1);
      warned.current = false;
      bumpHeart('gain');
      fx.life();
      setToast(REWARDED.reviveFull && maxHearts > 1
        ? '❤️ Hearts refilled! Pick up where you left off.'
        : '❤️ One more life! Pick up where you left off.');
      return;
    }
    creditPower(purpose, 1);
    setRefill(null);
    fx.life();
    const p = POWERUPS.find((x) => x.id === purpose);
    setToast(`${p ? p.name : 'Power-up'} earned. It's in your tray.`);
  }

  // The streak page's and the win card's ad offers, each taken at most once per
  // clear (`took`). Day 7's chest doubles (Collect ×2, streak_x2_reward); the
  // page closes the chest once it has paid.
  function doubleGift() {
    watchFor('daily_x2', { label: 'Claim the chest again', restore: STREAK_CHEST }, () => {
      creditItems(STREAK_CHEST);
      setStock(freshStock());
      setTook((t) => ({ ...t, daily: true }));
      fx.life();
      setToast('🎁 Chest doubled!');
    });
  }
  function doubleLandmark() {
    if (!landmark) return;
    watchFor('landmark_x2', { label: 'Claim the chest again' }, () => {
      creditItems(landmark.items);
      setStock(freshStock());
      setTook((t) => ({ ...t, landmark: true }));
      fx.life();
      setToast('🎁 Chest doubled!');
    });
  }
  // One missed day: Restore on the streak page (streak_revive_reward). The page
  // plays the restored days in once `restored` arrives.
  function saveStreak() {
    const was = streakPage?.repair?.was;
    if (!was) return;
    watchFor('streak_repair', { label: 'Save my streak' }, () => {
      const r = repairStreak(was);
      setTook((t) => ({ ...t, repair: true }));
      if (!r) return;
      setStreakPage((p) => (p ? { ...p, restored: { was, ...r } } : p));
      setStock(freshStock());
      refreshReminders({ checkedIn: true, streak: r.n });
      track('streak_repair', { streak: r.n });
    });
  }

  // While an ad button waits on a load ("No ad right now"), look again each
  // second, and redraw once one has arrived.
  const adWanted = (failed || !!refill || showWin || streakUp) && !adState;
  useEffect(() => {
    if (!adWanted || rewardedReady()) return undefined;
    const t = setInterval(() => {
      if (!rewardedReady()) return;
      clearInterval(t);
      setAdTick((n) => n + 1);
    }, 1000);
    return () => clearInterval(t);
  }, [adWanted]);
  const adReady = rewardedReady();

  // Arriving at a teaching pond (7 → Reveal a Hop, 9 → Second Chance, 11 →
  // Extra Life) hands its assist over — GRANT of them, once, ever — and raises
  // the one-time popup that explains it. Campaign only; the Daily pond teaches
  // and grants nothing.
  //
  // The two halves are separate on purpose (see powerups.js): `granted` is the
  // credit, `tutorialSeen` is the reading. Replaying Pond 7 must not re-stock
  // the tray, and clearing a tutorial flag in devtools must not mint three more.
  useEffect(() => {
    if (!onLadder) return;
    const earned = earnedPowerups(idx + 1);
    if (!earned.length) return;

    // Back-fill: hand over everything this pond means the player has earned and
    // has not been given yet, however they got here.
    const owed = earned.filter((pu) => !granted(pu.id));
    if (owed.length) {
      const w = { ...getWallet() };
      owed.forEach((pu) => {
        w[pu.id] = (w[pu.id] || 0) + GRANT;
        markGranted(pu.id);
      });
      setWallet(w);
      setUnlocked(unlockedPowerups());
      setStock(freshStock());
    }

    // ...and teach whatever has not been read yet, one popup at a time.
    const teach = earned.filter((pu) => !tutorialSeen(pu.id)).map((pu) => pu.id);
    if (teach.length) setTutQueue(teach);
  }, [idx, daily]);

  // clear the hearts flourish once it has played
  useEffect(() => {
    if (!heartFx) return undefined;
    const t = setTimeout(() => setHeartFx(null), 560);
    return () => clearTimeout(t);
  }, [heartFx]);

  /* The end of the learning stretch, said out loud, once. Hearts appearing in
     the bar without a word is the game quietly changing its own rules — and the
     first the player would hear of it is losing one. */
  useEffect(() => {
    if (!onLadder || idx !== SAFE_PONDS) return;
    try {
      if (localStorage.getItem(STAKES_NOTE) === '1') return;
      localStorage.setItem(STAKES_NOTE, '1');
    } catch { /* private mode — say it anyway */ }
    showNote('Hearts from here on: a pad that breaks a rule costs one. Second Chance below can save one.', 'note:stakes');
    // showNote is a stable closure over refs and setState; re-running on every
    // render of the same pond is exactly what we do not want.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, daily]);

  /* normal_start_toast / hard_button_config.gd: a pond that is out of the
     ordinary says so before it is touched. Keyed on the board rather than the
     pond number so a bonus pond and a retry both announce themselves. */
  useEffect(() => {
    const line = startToast(level);
    if (line) setToast(line);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level.puzzleId, level.fish]);

  /* The guided ponds each open with one idea (guidance.js INTRO), said over
     the ordinary start toast — on ponds 1–10 that is only the special pond's.
     Straight out of the tutorial, Pond 1 says it was passed first
     (Meowdoku's GAME_TOAST_TUTORIAL_PASSED). Read, never cleared, so the
     effect says the same thing however often it runs (StrictMode runs it
     twice); App drops `fromTutorial` once this pond is left. */
  const tutPassed = useRef(fromTutorial);
  useEffect(() => {
    if (!guideCfg?.intro) return;
    const passed = tutPassed.current && idx === 0;
    setToast(passed ? `Great work, you’ve got the rules! ${guideCfg.intro}` : guideCfg.intro);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level.puzzleId, guideCfg]);

  const arc = arcName(level.arc);
  /* HARD, SUPER HARD, SPECIAL, SHAPED, OPEN WATER, GOLDEN FISH. The bar used to
     read level.tier directly, which showed nothing at all for the variety ponds
     and the bonus ones — and a pond that is different in kind but says nothing
     about it is exactly the flatness the presentation layer exists to prevent. */
  const badge = badgeFor(level);

  return (
    <div className="shell shell--pond">
      {/* Compact Mosskip header, status, board and labelled tools. */}
      <span className="mgap mgap--top" aria-hidden="true" />
      <div className="mhead">
        <button className="mbtn" onClick={() => { fx.uiTap(); onExit(); }} aria-label="Back home" title="Home">
          <BackArrow className="mbtn__icon" />
        </button>
        <div className="mhead__stat">
          <span className="mhead__label">{level.fish ? 'Golden fish' : daily ? 'Daily' : playtest ? setName : 'Pond'}</span>
          <span className="mhead__value">{level.fish ? <UiIcon name="icons/golden-fish" className="mhead__icon" /> : daily ? <UiIcon name="icons/nav-daily" className="mhead__icon" /> : playtest ? `${(idx % PLAYTEST_COUNT) + 1}/${PLAYTEST_COUNT}` : idx + 1}</span>
          <span className="mhead__score">Score {score}</span>
        </div>
        {/* Learning ponds have no life penalty, so omit hearts there. */}
        {!safePond && (
          <span
            className={`mpill hearts${heartFx ? ` hearts--${heartFx.kind}` : ''}`}
            key={heartFx ? heartFx.nonce : 'hearts'}
            aria-label={`${hearts} of ${maxHearts} lives`}
          >
            {Array.from({ length: maxHearts }).map((_, i) => (
              <span key={i} className={`heart${i < hearts ? '' : ' heart--gone'}`} aria-hidden="true">
                <Heart full={i < hearts} />
              </span>
            ))}
          </span>
        )}
        <button
          className="mbtn"
          onClick={() => { fx.uiTap(); setPaused(true); }}
          aria-label="Open the pause menu"
          title="Settings"
        >
          <Gear className="mbtn__icon" />
        </button>
        {badge && (
          <div className="mbadge">
            <span className={`chip chip--${badge.cls}`}>{badge.text}</span>
            <span className="mbadge__arc">{arc.name} · {level.n}×{level.n}</span>
          </div>
        )}
      </div>
      <span className="mgap mgap--head" aria-hidden="true" />


      {TESTER_METRICS && <TesterMetrics level={level} won={won} />}

      <div className="mstats">
        {gate >= 10 && <button type="button" className="mosskip-help" onClick={() => { fx.uiTap(); setHowto(true); }} aria-label="How to play">?</button>}
        {/* where you are: the frog and the hops it has so far (a count, not a
            target — the pond is crossed when the route reaches the crystal ball) */}
        <span className="mpill" aria-label={`${report.regionsDone} hops placed`}>
          <span className="mpill__frog"><Frog className="cell__art" /></span>
          <b className={report.goalReached ? 'mpill__on' : ''}>{report.regionsDone}</b>
          <span className="mpill__unit">{report.regionsDone === 1 ? 'hop' : 'hops'}</span>
        </span>
      </div>

      {TESTER && <TesterBar strict={strict} onStrict={toggleStrict} swapped={swapped} onControls={toggleControls}
        rating={rating} onRate={rateFeel} />}

      <span className="mgap mgap--stats" aria-hidden="true" />
      {/* Keep rules visible for the opening ten ponds; help retains them later. */}
      {gate < 10 && <div className="mrules" role="group" aria-label="The three rules">
        {RULE_CHIPS.map((c, i) => (
          <button
            key={c.id}
            type="button"
            className="rulechip"
            onClick={() => { fx.uiTap(); setRule(i); }}
            aria-label={`${c.label}, show me`}
          >
            <RuleGlyph id={c.id} />
            <span className="rulechip__label">{c.label}</span>
          </button>
        ))}
      </div>}
      <span className="mgap mgap--rules" aria-hidden="true" />
      {/* the art testers' switches: developer mode only (devmode.js) */}
      {TESTER_METRICS && <>
        <GoalAssetTest variant={goalVariant} onVariant={setGoalVariant}
          preview={goalPreview} onPreview={setGoalPreview} />
        <PadAssetTest variant={padVariant} onVariant={setPadVariant} />
      </>}
      <div className="playfield">
        <Board
          sculpted
          goalVariant={goalVariant}
          goalLabel={GOAL_ASSETS[goalVariant]}
          goalPreview={goalPreview}
          padVariant={padVariant}
          level={level}
          board={board}
          report={report}
          input={input}
          spotlight={slipCell ? [...spot, slipCell] : hintCell && !lesson ? [...spot, hintCell] : spot}
          focus={litCells(hint, tellStage)}
          ghost={hint && tellStage === 2 ? hint.ghost : []}
          tappable={lessonTap ? [] : slipCell ? [slipCell] : leadCell ? [leadCell] : null}
          cellClass={teach?.tiles ?? null}
          overlay={<>
            {teach && <RuleFx fx={teach.fx} n={level.n} />}
            {(slipCell || (hintCell && !lesson)) && (() => {
              const at = slipCell || hintCell;
              return (
                <div className="handspot" style={handSpot(at[0], at[1], level.n)} aria-hidden="true">
                  <div className="handcursor handcursor--rest">
                    <Hand className="handcursor__art" />
                  </div>
                </div>
              );
            })()}
          </>}
          celebrate={pop}
          ripple={ripple}
          drumming={cheer}
          frogMood={frogMood}
          shielded={shielded}
          pulse={pulse}
          courier={courier}
          wrong={wrongCells}
          interactive={interactive}
          bloom={bloom}
          wilting={wilting}
        />

        {/* The coach line remounts on every new mistake (keyed by nonce) so its
            entrance animation replays. That keyed node is kept as the only child
            of a stable wrapper — keyed among unkeyed siblings, the outgoing line
            was not always removed and mistakes stacked up. */}
        {(gate < COACH_LEVELS || guiding || lesson) && (
          <div className={`coachslot${lesson ? ' coachslot--lesson' : ''}`}>
            {/* the frog says it, as in the tutorial: looking when it points,
                grinning at a hop, worried at a slip. A power-up lesson comes
                first while it runs, above the board, clear of the tray the
                hand points at. */}
            {lesson ? (
              <CoachBubble
                side="under"
                tone={LESSON_TONE[lesson.step]}
                text={POWER_LESSON[lesson.id][lesson.step === 'slip' && !slipCell ? 'slipFree' : lesson.step]}
                nonce={`pu-${lesson.id}-${lesson.step}`}
              >
                <span className="powerlesson__step">{lesson.step === 'tap' ? '1 / 2 · Try it' : lesson.step === 'slip' && slipCell ? '2 / 2 · Test it' : 'Ready for the pond'}</span>
                {(lesson.step === 'tap' || lesson.step === 'slip') && (
                  <button type="button" className="cbub__skip" onClick={() => { fx.uiTap(); endLesson(); }}>Skip</button>
                )}
                {(['after', 'saved', 'wait'].includes(lesson.step) || (lesson.step === 'slip' && !slipCell)) && (
                  <button type="button" className="powerlesson__continue" disabled={!!courier} onClick={() => { fx.uiTap(); endLesson(); }}>Continue playing →</button>
                )}
              </CoachBubble>
            ) : hint && gStage > 0 && !(mistake && !mistake.good) ? (
              <CoachBubble
                side="under"
                tone="hint"
                text={tellStage === 2 ? hint.say : hint.look}
                nonce={`g${tellStage}-${hint.tech}-${hint.cell}`}
              />
            ) : mistake && (
              <CoachBubble
                side="under"
                tone={mistake.good ? 'good' : mistake.note ? 'say' : 'bad'}
                text={mistake.text}
                nonce={mistake.n}
              />
            )}
          </div>
        )}

        {/* Praise hangs in the strip between the board and the tray, where the
            coach speaks on the opening ponds: never over a tile or a tool. It
            only comes when nothing else is speaking there (busyRef). Same candy
            lettering and paint as Pond Complete, cut to fit the strip. */}
        {praise && !won && !paused && !howto && !lesson && (
          <div className={`praiseslot praiseslot--${praise.kind}`} key={praise.nonce} role="status" aria-live="polite">
            <CandyBanner rows={[praise.word]} size="praise" />
          </div>
        )}
      </div>
      <span className="mgap mgap--board" aria-hidden="true" />

      {/* Meowdoku's tool row: big round buttons along the bottom, each with its
          count on a red badge. It grows with the player — nothing here until
          Pond 7 hands the first assist over, but the row keeps its height so
          the board sits in the same place on every pond. */}
      <div
        className="mtools"
        role={unlocked.length > 0 ? 'group' : undefined}
        aria-label={unlocked.length > 0 ? 'Power-ups' : undefined}
        style={{ '--tools': unlocked.length }}
      >
        {unlocked.map((p) => {
          const n = stock[p.id] || 0;
          const armed = p.id === 'shield' && shielded;
          const full = p.id === 'life' && hearts >= maxHearts;
          const empty = n <= 0;
          // while the hand points at one, the others wait
          const disabled = !interactive || armed || (lesson && (lesson.step !== 'tap' || lesson.id !== p.id));
          return (
            <button
              key={p.id}
              type="button"
              className={`mtool mtool--${p.id}${armed ? ' mtool--armed' : ''}${full ? ' mtool--full' : ''}${empty ? ' mtool--empty' : ''}${powerTut === p.id || lessonTap === p.id ? ' pu--spotlight' : ''}`}
              disabled={disabled}
              onClick={() => activatePower(p.id)}
              aria-label={empty ? `${p.name}, none left, get more` : `${p.name}, ${n} left`}
              title={p.name}
            >
              <span className="mtool__icon" aria-hidden="true">
                <PowerIcon art={p.art} icon={p.icon} />
              </span>
              <span className="mtool__badge" aria-hidden="true">{empty ? '+' : n}</span>
              <span className="mtool__name">{armed ? 'Armed' : p.name}</span>
              {lessonTap === p.id && (
                <span className="handcursor handcursor--rest mtool__hand" aria-hidden="true">
                  <Hand className="handcursor__art" />
                </span>
              )}
            </button>
          );
        })}
      </div>
      <span className="mgap mgap--bottom" aria-hidden="true" />

      {paused && (
        <div className="sheet" role="dialog" aria-label="Paused">
          <div className="sheet__inner">
            {/* Just the ways out. The pond number, the arc and the power-up
                tally all live on the screen behind this sheet already, and a
                pause menu is somewhere you pass through, not somewhere you
                read. */}
            <CandyBanner rows={['Paused']} size="dialog" />

            <div className="sheet__actions">
              <button className="btn btn--primary" onClick={() => { fx.uiTap(); setPaused(false); }}>Resume</button>
              <button className="btn" onClick={() => { setPaused(false); reset(); }}>Reset pond</button>
              <button className="btn" onClick={() => { fx.uiTap(); setPaused(false); setHowto(true); }}>
                How to play
              </button>
              <button className="btn" onClick={toggleSound} aria-pressed={muted}>
                {muted ? <><UiIcon name="icons/sound-off" className="btn__icon" /> Sound off</> : <><UiIcon name="icons/sound-on" className="btn__icon" /> Sound on</>}
              </button>
              <button className="btn btn--ghost" onClick={() => { fx.uiTap(); onExit(); }}>Home</button>
            </div>
          </div>
        </div>
      )}

      {howto && (
        <HowToPlay
          onClose={() => { fx.uiTap(); setHowto(false); }}
          onTutorial={onTutorial}
        />
      )}

      {rule !== null && (
        <RulePopup slide={SLIDES[rule]} onClose={() => { fx.uiTap(); setRule(null); }} />
      )}

      {streakUp && (
        <StreakPage
          result={streakPage}
          adReady={adReady}
          adBusy={!!adState}
          onRestore={saveStreak}
          onDouble={doubleGift}
          doubled={!!took.daily}
          onContinue={() => setStreakPage(null)}
        />
      )}

      {showWin && (() => {
        // the beats go out as custom properties so the stylesheet animates to the
        // same numbers the sound effect above is counting on
        const beats = {
          '--t-leap': `${WIN_BEATS.leap}ms`,
          '--t-land': `${WIN_BEATS.land}ms`,
          '--t-title': `${WIN_BEATS.title}ms`,
          '--t-star': `${WIN_BEATS.star}ms`,
          '--t-star-gap': `${STAR_GAP}ms`,
          '--t-chips': `${WIN_BEATS.chips}ms`,
          '--t-actions': `${WIN_BEATS.actions}ms`,
        };
        /* Only the coins earned (2026-11-19): the time, tap grade, Flawless,
           No hints, combo and league chips meant nothing to a player nobody had
           told about them, and the stars already say how well it went.
           First clear only — a replay re-grades the pond but does not re-pay it. */
        const chips = [];
        if (wonRun?.coins > 0) chips.push({ k: 'coins', icon: 'icons/coin', text: `+${wonRun.coins} coins` });
        /* A HARD or SUPER HARD pond gets its own line. Difficulty here is flat by
           design from about pond 52 on, so the only thing that can mark one pond
           out from the next is what the game says about it. */
        const headline = (level.superHard || level.hard || level.fish)
          ? winPraise(level, { flawless: wonRun?.flawless, hearts, pick: wonStars })
          : wonStars === 3 ? 'Perfect crossing!' : 'Made it across!';

        return (
          <div className={`winover${picking ? ' winover--away' : ''}`} role="dialog" aria-label="Pond solved" style={beats}>
            {/* the backdrop: Pip's flat sky, a flash on the landing, and petals
                coming down over everything */}
            <div className="winover__wash" aria-hidden="true" />
            <div className="winover__flash" aria-hidden="true" />
            <span className="winover__fall" aria-hidden="true">
              {Array.from({ length: 22 }).map((_, i) => <i key={i} style={{ '--i': i }} />)}
            </span>

            <div className="winover__stage">
              <div className="winover__hero">
                {/* the shockwave and the spray, both keyed to the landing beat */}
                <span className="winover__shock" aria-hidden="true" />
                <span className="winover__spray" aria-hidden="true">
                  {Array.from({ length: 20 }).map((_, i) => <i key={i} style={{ '--i': i }} />)}
                </span>
                <div className="winover__hop">
                  <FrogHero pose={heroPose} className="winover__frog" />
                </div>
                <span className="winover__pad" aria-hidden="true">
                  <Lilypad className="winover__pad-art" />
                </span>
              </div>

              {/* the banner names the pond; testers still get their set and place */}
              {playtest && (
                <p className="winover__eyebrow">
                  {`${setName} ${(idx % PLAYTEST_COUNT) + 1} of ${PLAYTEST_COUNT}`}
                </p>
              )}
              <WinBanner top={daily ? 'DAILY' : level.fish ? 'BONUS' : playtest ? 'POND' : `POND ${idx + 1}`} />
              <p className="winover__title">{headline}</p>

              <div className="winover__stars" aria-label={`${wonStars} of 3 stars`}>
                {[1, 2, 3].map((n) => (
                  <span
                    key={n}
                    className={`winover__star${n <= wonStars ? '' : ' winover__star--off'}`}
                    style={{ '--n': n - 1 }}
                  >
                    <Star earned={n <= wonStars} className="winover__star-art" />
                  </span>
                ))}
              </div>

              <div className="winover__chips">
                {chips.map((c) => (
                  <span key={c.k} className={`wochip wochip--${c.k}`}>
                    <i aria-hidden="true"><UiIcon name={c.icon} /></i>{c.text}
                  </span>
                ))}
              </div>

              {daily && <p className="winover__line">A new Daily Pond opens tomorrow.</p>}

              {graduated && (
                <p className="winover__reward">
                  <UiIcon name="ach/graduation" className="line__icon" /> You’re reading ponds on your own now, so the guide steps back from here.
                </p>
              )}

              {/* A landmark pond's chest (rewards.js), doubled by a rewarded ad */}
              {landmark && (
                <div className="winover__fish winover__chest">
                  <p>
                    <b><UiIcon name="icons/gift" className="line__icon" /> Pond {landmark.L} landmark chest!</b>{' '}
                    {itemsText(landmark.items, Object.fromEntries(POWERUPS.map((x) => [x.id, x.name])))}
                    {took.landmark ? ', twice over.' : ' added to your stash.'}
                  </p>
                  {!took.landmark && (
                    <button className="btn reward-btn" disabled={!adReady || !!adState} onClick={doubleLandmark}>
                      <span className="reward-btn__play" aria-hidden="true"><UiIcon name="icons/play" className="uiicon" /></span>
                      <span className="reward-btn__text">{adReady ? <>Watch an ad to <b>double</b> it</> : 'No ad right now'}</span>
                    </button>
                  )}
                </div>
              )}

              {/* The bonus pond, offered at the one moment it is wanted: the
                  player has just won and is deciding whether to keep going.
                  One heart, five times the league points (while the league is
                  shown), and declinable. */}
              {fishOffer && (
                <div className="winover__fish">
                  <p>
                    <b><UiIcon name="icons/golden-fish" className="line__icon" /> A golden fish!</b>{' '}
                    {league.LEAGUE_ON ? 'One heart, five times the league points.' : 'A bonus pond with just one heart.'}
                  </p>
                  <div className="winover__row">
                    <button className="btn btn--primary" onClick={playFish}>Go for it</button>
                    <button className="btn" onClick={skipFish}>Not now</button>
                  </div>
                </div>
              )}

              <div className="winover__actions">
                {ask && (
                  <TesterAsk ask={ask} n={level.n} onAnswer={answer} onPickStuck={() => setPicking(true)}>
                    <FeelPicker label="How hard was it?" rating={rating} onRate={rateFeel} />
                  </TesterAsk>
                )}
                {level.fish ? (
                  <button className="btn btn--primary btn--hero" onClick={leaveFish}>
                    Back to Pond {idx + 1}
                  </button>
                ) : hasNext ? (
                  <>
                    <button className="btn btn--primary btn--hero" onClick={nextPond}>
                      Next pond
                    </button>
                    {/* Restart is here for the star chase: clearing the board drops
                        `won`, which closes this card and lets the pond be graded
                        fresh (see the recording effect — it re-arms on !won). */}
                    <div className="winover__row">
                      <button className="btn" onClick={reset}>Restart pond</button>
                      <button className="btn" onClick={() => { fx.uiTap(); onExit(); }}>
                        Home
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <button className="btn btn--primary btn--hero" onClick={() => { fx.uiTap(); onExit(); }}>
                      Home
                    </button>
                    <button className="btn" onClick={reset}>Restart pond</button>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Testers: "Where were you most stuck?" — the win card has stepped aside
          and this see-through layer takes the next tap, so it names a cell
          without ever reaching the board. */}
      {showWin && picking && (
        <div className="stuckpick" onPointerDown={pickStuck} role="dialog" aria-label="Pick the cell where you were most stuck">
          <div className="stuckpick__bar" onPointerDown={(e) => e.stopPropagation()}>
            <span>Tap the cell where you were most stuck</span>
            <button type="button" className="rateask__btn" onClick={() => { fx.uiTap(); setPicking(false); }}>Back</button>
          </div>
        </div>
      )}

      {failed && (
        <div className="wincard wincard--fail" role="dialog" aria-label="Out of lives">
          <div className="wincard__inner">
            <div className="wincard__frog">
              <Frog className="cell__art" mood="worried" />
            </div>
            <CandyBanner rows={['Out of lives']} size="dialog" />
            {revived < REWARDED.reviveLimit ? (
              <>
                <p>
                  The pond got the better of you. Watch a short ad to {REWARDED.reviveFull && maxHearts > 1 ? 'refill your hearts' : 'get one more life'} and
                  carry on right where you left off, or restart the pond fresh.
                </p>
                <button className="btn btn--primary reward-btn" disabled={!adReady || !!adState} onClick={() => startAd('revive')}>
                  <span className="reward-btn__play" aria-hidden="true"><UiIcon name="icons/play" className="uiicon" /></span>
                  <span className="reward-btn__text">
                    {!adReady ? 'No ad right now'
                      : REWARDED.reviveFull && maxHearts > 1 ? <>Continue: watch an ad for <b>full hearts</b></>
                        : <>Continue: watch an ad for <b>+1</b> life</>}
                  </span>
                </button>
                <div className="controls">
                  <button className="btn btn--ghost" onClick={() => { fx.uiTap(); onExit(); }}>Home</button>
                  <button className="btn" onClick={reset}>Restart pond</button>
                </div>
              </>
            ) : (
              <>
                <p>Out of lives again, and the continues for this run are used up. Restart the pond to give it a fresh hop.</p>
                <div className="controls">
                  <button className="btn btn--ghost" onClick={() => { fx.uiTap(); onExit(); }}>Home</button>
                  <button className="btn btn--primary" onClick={reset}>Restart pond →</button>
                </div>
              </>
            )}
            {ask && (
              <TesterAsk ask={ask} n={level.n} onAnswer={answer}>
                <FeelPicker label="How hard was it?" rating={rating} onRate={rateFeel} />
              </TesterAsk>
            )}
          </div>
        </div>
      )}

      {/* The ad itself is drawn above every screen (the native ad, or
          HouseAd.jsx in App). While an interstitial opens as the pond starts,
          this curtain keeps the board out of sight and out of reach. */}
      {interAd && <div className="adcurtain" aria-hidden="true" />}

      {/* Once a day, the no-ads offer in the place of a session's third
          interstitial (adPolicy.js); closed, the pond starts with no ad. */}
      {offer && <Paywall source="offer" onClose={closeOffer} />}

      {/* Raised by tapping a tray button with nothing left in it. Two ways out
          and a way to walk away — never a wall. */}
      {refill && (() => {
        const p = POWERUPS.find((x) => x.id === refill);
        if (!p) return null;
        const afford = coins >= POWERUP_PRICE;
        return (
          <div className="sheet refillsheet" role="dialog" aria-label={`Out of ${p.name}`}>
            <div className="sheet__inner">
              <div className="putut__badge" aria-hidden="true">
                <PowerIcon art={p.art} icon={p.icon} />
              </div>
              <CandyBanner rows={[`Out of ${p.name}`]} size="dialog" />
              <p>{p.blurb}</p>

              <button className="btn btn--primary reward-btn" disabled={!adReady || !!adState} onClick={() => startAd(p.id)}>
                <span className="reward-btn__play" aria-hidden="true"><UiIcon name="icons/play" className="uiicon" /></span>
                <span className="reward-btn__text">{adReady ? <>Watch a short ad for <b>+1</b></> : 'No ad right now'}</span>
              </button>

              <button
                className="btn btn--buy"
                disabled={!afford}
                onClick={() => buyPower(p.id)}
              >
                <span className="btn__coin" aria-hidden="true"><UiIcon name="icons/coin" className="uiicon" /></span>
                Buy 1 for {POWERUP_PRICE}
              </button>

              <p className="refillsheet__purse">
                <UiIcon name="icons/coin" className="line__icon" /> {coins} coin{coins === 1 ? '' : 's'}
                {!afford && <span className="refillsheet__short"> ({POWERUP_PRICE - coins} more needed)</span>}
              </p>
              <p className="refillsheet__earn">Earn coins on new ponds: 3★ = 15, 2★ = 10, 1★ = 5.</p>

              <div className="sheet__actions">
                <button className="btn btn--ghost" onClick={() => { fx.uiTap(); setRefill(null); }}>Not now</button>
              </div>
            </div>
          </div>
        );
      })()}

      {powerTut && (() => {
        const p = POWERUPS.find((x) => x.id === powerTut);
        if (!p) return null;
        return (
          <div className={`sheet putut putut--${p.id}`} role="dialog" aria-modal="true" aria-labelledby="power-intro-title">
            <div className="sheet__inner">
              <div className="putut__eyebrow">A little pond magic</div>
              <div className="putut__hero" aria-hidden="true">
                <PowerIcon art={p.art} icon={p.icon} />
                <span className="putut__gift">Unlocked!</span>
              </div>
              <h2 id="power-intro-title">{p.name}</h2>
              <p className="putut__blurb">{p.id === 'reveal' ? 'Stuck? Your dragonfly delivers the next hop.' : p.id === 'shield' ? 'Feeling unsure? Protect your next move.' : 'Lost a heart? A little magic brings it back.'}</p>
              <div className={`putut__demo putut__demo--${p.id}`} aria-label={p.id === 'reveal' ? 'An empty patch becomes a hop of two lily pads' : p.id === 'shield' ? 'A shield protects your heart from one mistake' : 'A missing heart becomes a full heart'}>
                {p.id === 'reveal' ? <><span className="putut__patch"><i /><i /></span><b>→</b><span className="putut__patch putut__patch--filled"><Lilypad /><Lilypad /></span></> : p.id === 'shield' ? <><PowerIcon art="frogshield" /><b>→</b><Heart full /><span className="putut__effect">One slip.<br />No heart lost.</span></> : <><Heart full={false} /><b>→</b><Heart full /><span className="putut__effect">One heart<br />restored.</span></>}
              </div>
              <p className="putut__hint">{p.id === 'life' && hearts >= maxHearts ? 'Your hearts are full. We’ll guide you when you need one.' : 'Next: tap the glowing power-up below the pond.'}</p>
              <div className="sheet__actions">
                <button className="btn btn--primary" autoFocus onClick={dismissTutorial}>
                  {(stock[p.id] || 0) <= 0 ? 'Got it' : p.id === 'life' && hearts >= maxHearts ? 'Save it for later' : 'Let’s try it →'}
                </button>
              </div>
              <p className="putut__stock">{stock[p.id] || 0} in your stash{(stock[p.id] || 0) > 0 && !(p.id === 'life' && hearts >= maxHearts) ? ' · Practice uses 1' : ''}</p>
            </div>
          </div>
        );
      })()}

      {achQueue[0] && (() => {
        const a = achievementById(achQueue[0]);
        return a ? (
          <div className="achtoast" role="status" key={achQueue[0]}>
            <span className="achtoast__icon" aria-hidden="true">{a.icon}</span>
            <span className="achtoast__text">
              <span className="achtoast__eyebrow">Achievement unlocked</span>
              <b>{a.name}</b>
              <span>{a.desc}</span>
            </span>
          </div>
        ) : null;
      })()}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

export function RulesPanel() {
  return (
    <div className="panel">
      <h2>How the crossing works</h2>
      <div className="rule">
        <span className="rule__num">1</span>
        <span className="rule__txt">
          A <b>reed patch</b> (a coloured area) holds <b>one hop</b> at most:
          two lilypads side by side, up-down or left-right. Never three.
        </span>
      </div>
      <div className="rule">
        <span className="rule__num">2</span>
        <span className="rule__txt">
          Lay a route of pads Mosskip can follow all the way to the <b>crystal ball</b>. Reach it and the pond is crossed.
        </span>
      </div>
      <div className="rule">
        <span className="rule__num">3</span>
        <span className="rule__txt">
          Four pads bunched into a <b>2×2 square sink</b>. Spread the route out.
        </span>
      </div>
      <div className="rule">
        <span className="rule__num">✕</span>
        <span className="rule__txt">
          <b>Tap</b> an empty tile to drop a <b>lilypad</b>; tap it again to lift
          it off. <b>Two quick taps</b> leave a <b>cross ✕</b> (your note that no
          pad goes there), and a <b>drag</b> puts a cross on every tile it passes.
          Tap a cross to clear it.
        </span>
      </div>
    </div>
  );
}
