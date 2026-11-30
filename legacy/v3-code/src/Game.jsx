import { useState, useMemo, useEffect, useRef } from 'react';
import Board from './Board.jsx';
import HowToPlay, { RulePopup } from './HowToPlay.jsx';
import { SLIDES, RULE_CHIPS } from './tutorialData.js';
import { Frog, FrogHero, Lilypad, Star, PowerIcon, Heart, BackArrow, Gear } from './art.jsx';
import {
  levelAt, dailyLevel, arcName, noteDirty, noteFail, noteRevive, noteWin,
  goldenFishDue, goldenFishLevel, clearGoldenFish, FISH_POINTS, FISH_HEARTS, TESTER_METRICS,
} from './ladder.js';
import TesterMetrics from './TesterMetrics.jsx';
import * as league from './league.js';
import { comboWord, startToast, badgeFor, tapToast, winPraise, LAST_CHANCE, slipFace, patchScore } from './beats.js';
import { FILL, MARK, EMPTY, key, makeBoard, analyze, bloomState, placementBreaksRule, isAnchor } from './engine.js';
import { loadProgress, markSolved, noteJustSolved, frontier } from './progress.js';
import {
  recordSolve, gradeStars, achievementById, getWallet, setWallet,
  getCoins, spendCoins, dayKey,
} from './meta.js';
import { hasBlooms, liliesOf, pinsOf } from './lilies.js';
import {
  MAX_HEARTS, GRANT, POWERUP_PRICE, POWERUPS, earnedPowerups, unlockedPowerups,
  granted, markGranted, tutorialSeen, markTutorialSeen,
} from './powerups.js';
import fx from './feedback.js';
import { createBoardInput } from './boardInput.js';
import { playtestLevel, playtestCount, setPlaytestAt } from './playtest.js';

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
// Must match the `wilt` keyframes in styles.css, or the flower either pops to a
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
  square: 'Four pads in a square — they’d sink. Break up the block.',
  'split-path': 'Every patch is full, but the frog can’t reach the flower yet — the route only needs the patches it crosses, so lift the pads it doesn’t use.',
};

// Coach-line wording when a placement is REJECTED for breaking a rule (keyed to
// engine's placementBreaksRule). Phrased for a move that didn't happen.
const COACH_NOTES = {
  square: 'That would pack four pads into a 2×2 square — squares sink.',
  count: 'This patch already has its one hop — a patch never holds more than two pads.',
  split: 'A hop is two pads side by side — that pad wouldn’t touch its partner.',
};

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

// mm:ss for the solve clock on the win screen
function clockText(ms) {
  if (ms == null) return null;
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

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

export default function Game({ startLevel, daily = false, playtest = false, onExit, onTutorial }) {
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
  // which tester set this is ('check' or 'hardest', playtest.js), and its size
  const PLAYTEST_COUNT = playtest ? playtestCount(playtest) : 1;
  useEffect(() => { if (playtest) setPlaytestAt(playtest, idx % PLAYTEST_COUNT); }, [playtest, idx, PLAYTEST_COUNT]);

  // The pond's one flower, on the goal — it opens when the route reaches it.
  const lilies = useMemo(() => (hasBlooms(gate) ? liliesOf(base) : null), [gate, base]);

  // The proven cells stay as locked pads — clues on the board, the same cells the
  // buds used to pin (a mean 2.73 extra anchors per pond). The win does not need
  // them joined: reaching the flower by a legal route is enough (engine.js).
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
  const powerTut = tutQueue[0] || null;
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
  // Rewarded-ad revive: `adState` is 'playing' while the (placeholder) ad runs,
  // `adCountdown` is the seconds until the reward unlocks. Watching it grants one
  // more life and drops the player back onto the SAME board they failed on —
  // unlike Restart, which wipes the pond. See playRewardedAd() for the seam where
  // a real ad-network SDK would replace the placeholder.
  const [adState, setAdState] = useState(null);
  // What the running ad is paying for: 'revive' (the fail card's continue) or a
  // power-up id (the refill sheet). Held so claimAd knows what to hand over.
  const [adFor, setAdFor] = useState('revive');
  const [adCountdown, setAdCountdown] = useState(0);
  // one ad-revive is allowed per attempt; once spent, the fail card drops the
  // continue option and only offers a fresh restart. Reset with every attempt.
  const [revived, setRevived] = useState(false);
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
  }));
  const streak = useRef(0);       // consecutive pad placements -> rising pitch
  const wonRef = useRef(false);   // one-shot guard for the win fanfare
  // last frame's completed patches + error count, so we can fire a chime/haptic
  // the instant a NEW patch locks in or a NEW rule break appears.
  const prevFx = useRef({ sat: new Set(), err: 0, pieces: 0, filled: 0, ready: false });
  const [pop, setPop] = useState([]); // cells to flash when a patch locks in
  const [muted, setMuted] = useState(() => !fx.getSettings().sound);
  // the reacting frog's transient mood (auto-reverts to a steady mood)
  const [moodFlash, setMoodFlash] = useState(null);
  const moodTimer = useRef(null);
  // rapid consecutive patch completions -> a combo. `done` holds the patches
  // that have already fed it this attempt, so pulling a pad out and dropping it
  // back in re-completes a patch without chaining the counter up.
  const comboRef = useRef({ n: 0, t: 0, done: new Set() });
  const [combo, setCombo] = useState(null);      // { n, nonce } floating badge
  const [pulse, setPulse] = useState(null);      // { cells, nonce } connect ripple
  const pulseNonce = useRef(0);
  const comboNonce = useRef(0);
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
  const [dailyResult, setDailyResult] = useState(null);
  const [dailyReward, setDailyReward] = useState(null);
  const [achQueue, setAchQueue] = useState([]);
  // The hero frog is airborne until the landing beat, then throws its arms up.
  // One state flip, and it is the difference between a frog arriving and a frog
  // sliding in already posed.
  const [heroPose, setHeroPose] = useState('leap');

  // A flower that closes has to be SEEN closing. Blooms are derived
  // from the board, so lifting a pad shuts one instantly — and a silent snap from
  // flower to bud reads as the game taking something back, especially when the pad
  // you lifted is nowhere near the flower that reacted. Holding the open flower on
  // screen for one wilt turns that into cause and effect. (The effects that drive
  // it sit further down, next to the bloom state they read.)
  const [wilting, setWilting] = useState(() => new Set());
  const prevOpen = useRef(new Set());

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
    setFailed(false);
    setHeartFx(null);
    setAdState(null);
    setAdCountdown(0);
    setRevived(false);
    setDailyReward(null);
    setRefill(null);
    setCoins(getCoins());
    streak.current = 0;
    wonRef.current = false;
    prevFx.current = { sat: new Set(), err: 0, pieces: 0, filled: 0, ready: false };
    comboRef.current = { n: 0, t: 0, done: new Set() };
    lastFill.current = null;
    setMoodFlash(null);
    setCombo(null);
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
    setDailyResult(null);
    input.cancel();
    clearFlight();
  }

  const report = useMemo(() => analyze(level, board), [level, board]);

  // Winning is the flower open with every locked pad joined to the frog — a
  // STRICTER test than analyze()'s, which accepted a completed patch stranded as
  // an island (pond 5 has such a board).
  const bloom = useMemo(
    () => (lilies ? bloomState(level, board, report, lilies) : null),
    [lilies, level, board, report],
  );
  const won = bloom ? bloom.whole : report.won;

  // frog mid-celebration -> board frozen; the card waits for the last beat.
  const animating = cheer && !cheerDone;
  const showWin = won && cheerDone;
  // The board is frozen while the dragonfly is mid-delivery — it is placing pads
  // the player did not tap, so letting taps land underneath it would put the
  // board somewhere neither of them chose. It unfreezes the moment both pads are
  // down (`done`), not when the sprite finally leaves: the flight out is a
  // flourish, and holding the board for it would just feel like lag.
  const interactive = !animating && !showWin && !paused && !failed && !powerTut && !refill
    && !howto && !adState && (!courier || courier.done);

  // The frog's expression. A transient `moodFlash` (happy/worried, set on events)
  // wins; otherwise a steady mood — it leans in and watches (`look`) when the
  // solve is close (last patch, or the trail already reaches the flower), else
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
  function showMistake(text) {
    coachNonce.current += 1;
    setMistake({ text, n: coachNonce.current });
  }

  /* …and the same slot used to say something went RIGHT. Until this, the only
     line a new player ever saw under the board was a correction: the game spoke
     up to fault a move and stayed silent for every good one, which is a sour
     read on a pond they are mostly getting right. A completed patch is always
     worth a word. */
  const PRAISE = ['Nice.', 'That patch is fed.', 'Neat hop.', 'Good eye.', 'Tidy.'];
  function showNote(text) {
    coachNonce.current += 1;
    setMistake({ text, n: coachNonce.current, note: true });
  }
  function showPraise() {
    coachNonce.current += 1;
    setMistake({
      text: PRAISE[Math.floor(Math.random() * PRAISE.length)],
      n: coachNonce.current,
      good: true,
    });
  }

  // Record the solve exactly once: progress first (so achievement stats see this
  // pond as done), then meta — stars, best time, the Daily streak, achievements.
  useEffect(() => {
    if (!won) { recorded.current = false; return; }
    if (recorded.current) return;
    recorded.current = true;
    if (fishRun) {
      // A bonus pond sits outside the ladder: it moves no difficulty state and
      // marks no progress. All it pays is league points, at five times the rate.
      clearGoldenFish();
    } else if (onLadder) {
      noteWin(idx + 1, { first: !loadProgress().done.includes(idx) });
      markSolved(idx);
      noteJustSolved(idx);   // the map celebrates this pad on the way back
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
      setDailyResult(null);
      setDailyReward(null);
      return;
    }
    setLeagueRes(league.noteWin({ hearts, multiplier: fishRun ? FISH_POINTS : 1 }));
    // noteWin above is what brings a bonus pond due, so this is read after it
    if (!fishRun && !daily) setFishOffer(goldenFishDue());
    const stars = gradeStars({ usedHint: hintUsed.current, wrong: wrongCount.current });
    const ms = startMs.current ? Date.now() - startMs.current : null;
    const res = recordSolve(daily ? `daily:${dayKey()}` : idx, { stars, ms, isDaily: daily, maxCombo: maxCombo.current });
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
    setDailyResult(res.daily);
    setCoins(getCoins());
    // Set either way: replaying today's Daily records a solve but earns nothing,
    // and the card must not keep boasting about the reward the first play paid.
    setDailyReward(res.reward || null);
    if (res.reward) setStock(freshStock());   // the ladder credited the wallet; show it
    if (res.newlyUnlocked.length) setAchQueue((q) => [...q, ...res.newlyUnlocked]);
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
      if (fresh.length && c.n >= 2) { comboNonce.current += 1; setCombo({ n: c.n, nonce: comboNonce.current }); }
      // the combo badge already speaks for a streak; a single patch gets the
      // coach line instead, so neither doubles up on the other
      if (fresh.length && c.n < 2 && gate < COACH_LEVELS && !report.won) showPraise();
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

  // clear the combo badge + connect pulse after they finish animating
  useEffect(() => {
    if (!combo) return undefined;
    const t = setTimeout(() => setCombo(null), 1100);
    return () => clearTimeout(t);
  }, [combo]);
  useEffect(() => {
    if (!pulse) return undefined;
    const t = setTimeout(() => setPulse(null), 900);
    return () => clearTimeout(t);
  }, [pulse]);
  useEffect(() => () => clearTimeout(moodTimer.current), []);
  // the dragonfly's flight legs, so leaving mid-delivery doesn't fire timers at
  // an unmounted board
  useEffect(() => () => flightTimers.current.forEach(clearTimeout), []);

  // one-shot win fanfare
  useEffect(() => {
    if (won && !wonRef.current) { wonRef.current = true; fx.win(); }
    if (!won) wonRef.current = false;
  }, [won]);

  useEffect(() => {
    if (!pop.length) return undefined;
    const t = setTimeout(() => setPop([]), 640);
    return () => clearTimeout(t);
  }, [pop]);

  // The pond is solved — the frog celebrates WHERE IT IS. It used to walk itself
  // pad by pad to the flower, which spent a few seconds replaying a route the
  // player had just finished building, and emptied the start pad to do it.
  useEffect(() => {
    if (!won || cheer || cheerDone) return;
    setCheer(true);
    fx.drumroll();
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
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // the coach line fades on its own after a few seconds
  useEffect(() => {
    if (!mistake) return undefined;
    const t = setTimeout(() => setMistake(null), 5200);
    return () => clearTimeout(t);
  }, [mistake]);

  useEffect(() => {
    if (!spot.length) return undefined;
    const t = setTimeout(() => setSpot([]), 3200);
    return () => clearTimeout(t);
  }, [spot]);

  // never let a held pad be judged after the game screen is gone
  useEffect(() => () => input.cancel(), []);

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
    // keeps all three rules is allowed, solution or not.
    const broken = ns === FILL ? placementBreaksRule(level, cur, r, c) : null;
    if (broken) {
      streak.current = 0;
      wrongCount.current += 1;
      // A committed rule-breaking tap bounces off as a red ✕. If a Second Chance
      // is armed it's spent to save the heart; otherwise a heart is lost, and
      // running dry fails the pond. Either way the illegal pad never lands.
      if (safePond) {
        // The learning stretch: the pad is still refused and the rule is still
        // named, but nothing is spent finding that out.
        fx.error();
      } else if (shielded) {
        setShielded(false);
        fx.shield();
        setToast('🛡️ Second Chance saved a heart.');
      } else {
        fx.error();
        const left = Math.max(0, hearts - 1);
        /* game_page.gd:3810-3830 — shown once per attempt and never again. The
           hearts are already on screen, so a warning that repeats is noise. */
        if (left === 1 && !warned.current) { warned.current = true; setToast(LAST_CHANCE); }
        setHearts(left);
        bumpHeart('loss');
        if (left === 0) {
          setFailed(true); fx.fail();
          if (onLadder) noteFail(idx + 1);
          // the points already banked are safe; the multiplier is not
          if (!playtest) league.noteFail();
        }
      }
      flashMood('worried', 950);
      if (gate < COACH_LEVELS) showMistake(COACH_NOTES[broken]);
      const wrongNow = new Set(wrongLive.current).add(k);
      wrongLive.current = wrongNow;
      setWrongCells(wrongNow);
      commitCell(r, c, MARK);
      return;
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

  // tap = pad, double tap = ✕, drag paints ✕ — see boardInput.js
  gestureCb.current = {
    state: (r, c) => live.current[r][c],
    fixed: (r, c) => isAnchor(level, r, c),
    skip: (r, c) => isAnchor(level, r, c) || wrongLive.current.has(key(r, c)),
    breaks: (r, c) => !!placementBreaksRule(level, live.current, r, c),
    set: (r, c, ns, how) => applyState(r, c, ns, how),
    snapshot,
    restore,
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
    setFailed(false);
    setHeartFx(null);
    setAdState(null);
    setAdCountdown(0);
    setRevived(false);
    hintUsed.current = false;
    wrongCount.current = 0;
    maxCombo.current = 0;
    startMs.current = Date.now();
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
    setShielded(true);
    fx.shield();
    setToast('🛡️ Second Chance armed — your next slip is forgiven.');
  }

  // ❤️ Extra Life — refill one lost heart. A no-op (kept in stock) when full.
  function refillHeart() {
    if (hearts >= maxHearts) { setToast('Your hearts are already full.'); return; }
    const nc = Math.max(0, stock.life - 1);
    setStock((s) => ({ ...s, life: Math.max(0, s.life - 1) }));
    persistBankSpend('life', nc);
    if (onLadder) noteDirty(idx + 1);
    setHearts((h) => Math.min(maxHearts, h + 1));
    bumpHeart('gain');
    fx.life();
    setToast('❤️ A heart restored.');
  }

  // Tray dispatch. Guards stock/availability so a spent or inapplicable assist
  // does nothing (Extra Life is the one exception — it reports "already full"
  // without spending, handled inside refillHeart).
  function activatePower(id) {
    if (!interactive) return;
    // Out of them: this tap is the player asking for one, so answer with the
    // two ways to get one rather than doing nothing.
    if ((stock[id] || 0) <= 0) { fx.uiTap(); setRefill(id); return; }
    if (id === 'reveal') revealHop();
    else if (id === 'shield') armShield();
    else if (id === 'life') refillHeart();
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
    setToast(`${p ? p.name : 'Power-up'} bought — one added to your tray.`);
  }

  function dismissTutorial() {
    if (powerTut) markTutorialSeen(powerTut);
    setTutQueue((q) => q.slice(1));   // straight on to the next one, if any
    fx.uiTap();
  }

  /* --------------------------------------------------------- rewarded ads
   * Two things an ad can buy: a continue when the hearts run out, and one
   * power-up when the tray is empty (`adFor` says which).
   *
   * INTEGRATION SEAM: this plays a self-contained placeholder ad (a short house
   * promo with a countdown). To ship real rewarded ads, replace the body of
   * startAd/claimAd with your ad-network SDK: request a rewarded ad, and on its
   * "reward granted" callback call claimAd. The rest of the flow — the two entry
   * points, the skip-with-no-reward, and the resume-in-place — stays. */
  const AD_SECONDS = 5;

  function startAd(purpose = 'revive') {
    fx.uiTap();
    setAdFor(purpose);
    setAdCountdown(AD_SECONDS);
    setAdState('playing');
  }

  // player bailed before the reward unlocked — nothing granted, back to whatever
  // raised the ad (the fail card, or the refill sheet still open underneath).
  function cancelAd() {
    fx.uiTap();
    setAdState(null);
    setAdCountdown(0);
  }

  // Reward earned. A continue drops the player straight back onto the board they
  // failed on (it was never cleared) rather than restarting it; a power-up lands
  // in the tray, ready to use on the patch that prompted the ask.
  function claimAd() {
    setAdState(null);
    setAdCountdown(0);
    if (adFor === 'revive') {
      if (onLadder) noteRevive(idx + 1);
      setRevived(true);
      setFailed(false);
      setHearts(1);
      bumpHeart('gain');
      fx.life();
      setToast('❤️ One more life — pick up where you left off!');
      return;
    }
    creditPower(adFor, 1);
    setRefill(null);
    fx.life();
    const p = POWERUPS.find((x) => x.id === adFor);
    setToast(`${p ? p.name : 'Power-up'} earned — it's in your tray.`);
  }

  // tick the placeholder ad's countdown down to zero, then hold at the reward
  useEffect(() => {
    if (adState !== 'playing' || adCountdown <= 0) return undefined;
    const t = setTimeout(() => setAdCountdown((n) => Math.max(0, n - 1)), 1000);
    return () => clearTimeout(t);
  }, [adState, adCountdown]);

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
    showNote('Hearts from here on: a pad that breaks a rule costs one. Second Chance below can save one.');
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

  const arc = arcName(level.arc);
  /* HARD, SUPER HARD, SPECIAL, SHAPED, OPEN WATER, GOLDEN FISH. The bar used to
     read level.tier directly, which showed nothing at all for the variety ponds
     and the bonus ones — and a pond that is different in kind but says nothing
     about it is exactly the flatness the presentation layer exists to prevent. */
  const badge = badgeFor(level);

  return (
    <div className="shell">
      {/* Meowdoku's game page, top to bottom: a round back button, the level and
          the score, a round settings button; a row of two status pills; the
          three rules on one card; the board; the tools along the bottom. The
          .mgap spacers are the air between those bands, sized in toon.css. */}
      <span className="mgap mgap--top" aria-hidden="true" />
      <div className="mhead">
        <button className="mbtn" onClick={() => { fx.uiTap(); onExit(); }} aria-label="Back home" title="Home">
          <BackArrow className="mbtn__icon" />
        </button>
        <div className="mhead__stat">
          <span className="mhead__label">{level.fish ? 'Golden fish' : daily ? 'Daily' : playtest === 'hardest' ? 'Hardest' : playtest ? 'Playtest' : 'Pond'}</span>
          <span className="mhead__value">{level.fish ? '🐟' : daily ? '☀️' : playtest ? `${(idx % PLAYTEST_COUNT) + 1}/${PLAYTEST_COUNT}` : idx + 1}</span>
        </div>
        <div className="mhead__stat">
          <span className="mhead__label">Score</span>
          <span className="mhead__value">{score}</span>
        </div>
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
        {/* where you are: the frog and the hops it has so far (a count, not a
            target — the pond is crossed when the route reaches the flower) */}
        <span className="mpill" aria-label={`${report.regionsDone} hops placed`}>
          <span className="mpill__frog"><Frog className="cell__art" /></span>
          <b className={report.goalReached ? 'mpill__on' : ''}>{report.regionsDone}</b>
          <span className="mpill__unit">{report.regionsDone === 1 ? 'hop' : 'hops'}</span>
        </span>
        {/* No hearts on the learning ponds — nothing can be lost there, and a
            row of lives over a pond that cannot be failed is a threat the game
            has no intention of carrying out. */}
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
      </div>

      <span className="mgap mgap--stats" aria-hidden="true" />
      {/* the three rules, on screen for every pond, as Meowdoku keeps them */}
      <div className="mrules" role="group" aria-label="The three rules">
        {RULE_CHIPS.map((c, i) => (
          <button
            key={c.id}
            type="button"
            className="rulechip"
            onClick={() => { fx.uiTap(); setRule(i); }}
            aria-label={`${c.label} — show me`}
          >
            <RuleGlyph id={c.id} />
            <span className="rulechip__label">{c.label}</span>
          </button>
        ))}
      </div>

      <span className="mgap mgap--rules" aria-hidden="true" />
      <div className="playfield">
        <Board
          level={level}
          board={board}
          report={report}
          input={input}
          spotlight={spot}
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
        {gate < COACH_LEVELS && (
          <div className="coachslot">
            {mistake && (
              <div
                className={`coach${mistake.good ? ' coach--good' : ''}${mistake.note ? ' coach--note' : ''}`}
                role="status"
                key={mistake.n}
              >
                <span className="coach__mark" aria-hidden="true">
                  {mistake.note ? '❤' : mistake.good ? '✓' : '✕'}
                </span>
                <span className="coach__text">{mistake.text}</span>
              </div>
            )}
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
          const disabled = !interactive || armed;
          return (
            <button
              key={p.id}
              type="button"
              className={`mtool${armed ? ' mtool--armed' : ''}${full ? ' mtool--full' : ''}${empty ? ' mtool--empty' : ''}${powerTut === p.id ? ' pu--spotlight' : ''}`}
              disabled={disabled}
              onClick={() => activatePower(p.id)}
              aria-label={empty ? `${p.name}, none left — get more` : `${p.name}, ${n} left`}
              title={p.name}
            >
              <span className="mtool__icon" aria-hidden="true">
                <PowerIcon art={p.art} icon={p.icon} />
              </span>
              <span className="mtool__badge" aria-hidden="true">{empty ? '+' : n}</span>
              <span className="mtool__name">{armed ? 'Armed' : p.name}</span>
            </button>
          );
        })}
      </div>
      <span className="mgap mgap--bottom" aria-hidden="true" />

      {/* The combo ladder (combo_voice_config.gd). The multiplier was always
          here; what was missing is the WORD, which is the part that escalates —
          three patches in a row says "Nice" and ten says "Breathtaking", and a
          single slip drops you back to the bottom of it. */}
      {combo && (
        <div className="combo" key={combo.nonce} aria-hidden="true">
          <span className="combo__n">×{combo.n}</span>
          <span className="combo__label">{comboWord(combo.n) ?? 'combo!'}</span>
        </div>
      )}

      {paused && (
        <div className="sheet" role="dialog" aria-label="Paused">
          <div className="sheet__inner">
            {/* Just the ways out. The pond number, the arc and the power-up
                tally all live on the screen behind this sheet already, and a
                pause menu is somewhere you pass through, not somewhere you
                read. */}
            <h2>Paused</h2>

            <div className="sheet__actions">
              <button className="btn btn--primary" onClick={() => { fx.uiTap(); setPaused(false); }}>Resume</button>
              <button className="btn" onClick={() => { setPaused(false); reset(); }}>Reset pond</button>
              <button className="btn" onClick={() => { fx.uiTap(); setPaused(false); setHowto(true); }}>
                How to play
              </button>
              <button className="btn" onClick={toggleSound} aria-pressed={muted}>
                {muted ? '🔇 Sound off' : '🔊 Sound on'}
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
        // Boast about the run, best thing first, and only about what actually
        // happened — an always-on row of badges says nothing.
        const chips = [];
        if (wonRun?.flawless) chips.push({ k: 'flawless', icon: '✦', text: 'Flawless' });
        if (wonRun?.unaided) chips.push({ k: 'unaided', icon: '◇', text: 'No hints' });
        if (wonRun?.combo >= 2) chips.push({ k: 'combo', icon: '⚡', text: `×${wonRun.combo} combo` });
        // First clear only — a replay re-grades the pond but does not re-pay it.
        if (wonRun?.coins > 0) chips.push({ k: 'coins', icon: '🪙', text: `+${wonRun.coins} coins` });
        /* The tap grade: PERFECT for a solve with no wasted pad, then two tiers
           above it. Absent for an ordinary solve on purpose — praise that turns
           up every single time stops being praise. */
        const grade = tapToast(wonRun?.need, wonRun?.taps);
        if (grade) chips.unshift({ k: 'grade', icon: '◎', text: grade.text });
        if (leagueRes) {
          chips.push({
            k: 'league', icon: '🏅',
            text: `+${leagueRes.gained} pts${leagueRes.mult > 1 ? ' ×' + leagueRes.mult : ''}`,
          });
        }
        const time = clockText(wonRun?.ms);
        if (time) chips.unshift({ k: 'time', icon: '◷', text: time });
        /* A HARD or SUPER HARD pond gets its own line. Difficulty here is flat by
           design from about pond 52 on, so the only thing that can mark one pond
           out from the next is what the game says about it. */
        const headline = (level.superHard || level.hard || level.fish)
          ? winPraise(level, { flawless: wonRun?.flawless, hearts, pick: wonStars })
          : wonStars === 3 ? 'Perfect crossing!' : 'Made it across!';

        return (
          <div className="winover" role="dialog" aria-label="Pond solved" style={beats}>
            {/* the backdrop, in three layers: a warm wash, a slow ray burst
                behind the frog, and petals coming down over everything */}
            <div className="winover__wash" aria-hidden="true" />
            <div className="winover__flash" aria-hidden="true" />
            <div className="winover__rays" aria-hidden="true" />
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

              <p className="winover__eyebrow">
                {daily ? 'Daily pond' : playtest ? `${playtest === 'hardest' ? 'Hardest' : 'Playtest'} ${(idx % PLAYTEST_COUNT) + 1} of ${PLAYTEST_COUNT}` : `Pond ${idx + 1}`}
              </p>
              <h2 className="winover__title">{headline}</h2>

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
                    <i aria-hidden="true">{c.icon}</i>{c.text}
                  </span>
                ))}
              </div>

              <p className="winover__line">
                {daily
                  ? (dailyResult ? `Daily streak: ${dailyResult.streak} day${dailyResult.streak === 1 ? '' : 's'} 🔥` : 'Daily Pond complete!')
                  : arc.name}
              </p>

              {daily && dailyReward && (
                <p className="winover__reward">
                  {dailyReward.big
                    ? '🎁 Day 7 bonus — one of every power-up added to your stash!'
                    : <><PowerIcon art={dailyReward.art} icon={dailyReward.icon} /> <b>+1 {dailyReward.label}</b> added to your stash!</>}
                </p>
              )}

              {/* The bonus pond, offered at the one moment it is wanted: the
                  player has just won and is deciding whether to keep going.
                  One heart, five times the points, and declinable. */}
              {fishOffer && (
                <div className="winover__fish">
                  <p>
                    <b>🐟 A golden fish!</b> One heart, five times the league points.
                  </p>
                  <div className="winover__row">
                    <button className="btn btn--primary" onClick={playFish}>Go for it</button>
                    <button className="btn" onClick={skipFish}>Not now</button>
                  </div>
                </div>
              )}

              <div className="winover__actions">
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

      {failed && (
        <div className="wincard wincard--fail" role="dialog" aria-label="Out of lives">
          <div className="wincard__inner">
            <div className="wincard__frog">
              <Frog className="cell__art" mood="worried" />
            </div>
            <h2>Out of lives</h2>
            {!revived ? (
              <>
                <p>The pond got the better of you. Watch a short ad for one more life and carry on right where you left off — or restart the pond fresh.</p>
                <button className="btn btn--primary reward-btn" onClick={() => startAd('revive')}>
                  <span className="reward-btn__play" aria-hidden="true">▶</span>
                  <span className="reward-btn__text">Continue — watch an ad for <b>+1</b> life</span>
                </button>
                <div className="controls">
                  <button className="btn btn--ghost" onClick={() => { fx.uiTap(); onExit(); }}>Home</button>
                  <button className="btn" onClick={reset}>Restart pond</button>
                </div>
              </>
            ) : (
              <>
                <p>Out of lives again — that was your one continue for this run. Restart the pond to give it a fresh hop.</p>
                <div className="controls">
                  <button className="btn btn--ghost" onClick={() => { fx.uiTap(); onExit(); }}>Home</button>
                  <button className="btn btn--primary" onClick={reset}>Restart pond →</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {adState && (
        <div className="admodal" role="dialog" aria-label="Advertisement">
          <div className="admodal__inner">
            <div className="admodal__bar">
              <span className="admodal__tag">Ad</span>
              <span className={`admodal__count${adCountdown === 0 ? ' admodal__count--ready' : ''}`}>
                {adCountdown > 0 ? `Reward in ${adCountdown}s` : 'Reward ready'}
              </span>
              {adCountdown > 0 && (
                <button className="admodal__x" onClick={cancelAd} aria-label="Close ad">✕</button>
              )}
            </div>
            <div className="admodal__stage">
              <div className="admodal__frog"><Frog className="cell__art" mood="happy" /></div>
              <div className="admodal__promo">
                <b>Domino Path</b>
                <span>230 ponds of cozy logic — keep on hopping!</span>
              </div>
              <div className="admodal__progress" aria-hidden="true">
                <i style={{ width: `${((AD_SECONDS - adCountdown) / AD_SECONDS) * 100}%` }} />
              </div>
            </div>
            {adCountdown > 0 ? (
              <button className="btn btn--ghost" onClick={cancelAd}>Skip — no reward</button>
            ) : (
              <button className="btn btn--primary" onClick={claimAd}>
                {adFor === 'revive'
                  ? 'Claim +1 life & continue →'
                  : `Claim +1 ${POWERUPS.find((x) => x.id === adFor)?.name || 'power-up'} →`}
              </button>
            )}
          </div>
        </div>
      )}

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
              <h2>Out of {p.name}</h2>
              <p>{p.blurb}</p>

              <button className="btn btn--primary reward-btn" onClick={() => startAd(p.id)}>
                <span className="reward-btn__play" aria-hidden="true">▶</span>
                <span className="reward-btn__text">Watch a short ad for <b>+1</b></span>
              </button>

              <button
                className="btn btn--buy"
                disabled={!afford}
                onClick={() => buyPower(p.id)}
              >
                <span className="btn__coin" aria-hidden="true">🪙</span>
                Buy 1 for {POWERUP_PRICE}
              </button>

              <p className="refillsheet__purse">
                <span aria-hidden="true">🪙</span> {coins} coin{coins === 1 ? '' : 's'}
                {!afford && <span className="refillsheet__short"> — {POWERUP_PRICE - coins} more needed</span>}
              </p>
              <p className="refillsheet__earn">Clear a new pond to earn more: 3★ pays 15, 2★ pays 10, 1★ pays 5.</p>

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
          <div className="sheet putut" role="dialog" aria-label={`New power-up: ${p.name}`}>
            <div className="sheet__inner">
              <div className="putut__badge" aria-hidden="true">
                <PowerIcon art={p.art} icon={p.icon} />
              </div>
              <div className="putut__eyebrow">New power-up</div>
              <h2>{p.name}</h2>
              <p className="putut__blurb">{p.blurb}</p>
              <p className="putut__hint">Tap it from the tray above the pond whenever you need it. You get {GRANT} — for the whole trip, not this pond — so spend them where they count.</p>
              <div className="sheet__actions">
                <button className="btn btn--primary" onClick={dismissTutorial}>Got it</button>
              </div>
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
          A <b>reed patch</b> (a coloured area) holds <b>one hop</b> at most —
          two lilypads side by side, up-down or left-right. Never three.
        </span>
      </div>
      <div className="rule">
        <span className="rule__num">2</span>
        <span className="rule__txt">
          Lay a route of pads the frog can follow all the way to the <b>flower</b> — reach it and the pond is crossed.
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
          it off. <b>Two quick taps</b> leave an <b>✕</b> (your note that water
          stays water), and a <b>drag</b> across water ✕es every tile it crosses.
          Tap an ✕ to clear it.
        </span>
      </div>
    </div>
  );
}
