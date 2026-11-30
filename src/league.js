/* Domino Path — the 24-hour league, modelled on Meowdoku's leaderboard.
   -----------------------------------------------------------------------------
   Meowdoku's leaderboard (rank_activity_config.gd, robot/*.gd) is a 50-entry
   table that runs in 24-hour periods: the player and 49 opponents, every one of
   them generated on the device. There is no network call anywhere in it. What it
   produces is a race that is always close, that the player can usually win by
   playing a few more ponds, and that they lose by walking away.

   Four mechanisms do that work, and all four are here:

     pace       each opponent has a target for the period and climbs towards it
                over the 24 hours, so the table moves even while nobody plays
     stalking   robot/core/robot_stalking.gd — after the player scores, the ones
                near the top close the gap in random chunks, up to a ceiling
     boosting   robot/core/robot_boost.gd — opponents within 3 places of the
                player (and the top 3, when the player is in the top 5) gain
                points sized to whatever the player just gained
     the guard  an overtake guard holds them off for 5–30 seconds after the
                player scores, so the player sees themselves on top first

   Then rank_tier_rules.gd rubber-bands the NEXT period against the last result:
   finish 1st and the top opponents come back 30–70 % stronger; finish below 30th
   and they come back 20–40 % weaker. The ceiling moves to stay just out of
   reach, which is exactly why "one more pond" keeps working.

   Two deliberate differences from Meowdoku, both in the same direction:

     * Their opponents carry realistic human names (rank_bot_name draws 70 % of
       them from localised name pools) so the table reads as other people. Ours
       are pond creatures, and nothing in the UI calls them players. The race is
       the mechanic; presenting invented opponents as real people is not part of
       it, and is the thing the teardown singles out as a dark pattern. Swap
       NAMES below if you want their version.
     * Their "you beat X % of players" is a formula over your solve time plus
       random noise. Ours says what it actually measures (see percentile()).

   The whole table is derived, not stored: given the period, the player's score
   and when they last scored, every opponent's score is a pure function. Only
   what the player did is persisted — their score, their streak, their stars, and
   the boosts their scoring handed out. */

const KEY = 'dominopath.league.v1';

/* Hidden for now (Zayan, 2026-11-26): no League tab on Home, and the golden
   fish says nothing about league points. It still scores in the background;
   true brings the tab and the wording back. */
export const LEAGUE_ON = false;

/** The league opens with the rest of the level-11 wave (leaderboard, variety). */
export const LEAGUE_UNLOCK = 11;
export const ROBOT_COUNT = 49;
export const PERIOD_MS = 24 * 60 * 60 * 1000;

/* Points for a win: the hearts still standing, times the win-streak multiplier,
   times 5 on a golden-fish pond. A fail resets the multiplier — which is what
   makes a careless pond cost more than the pond itself. */
export const STREAK_MULT = [1, 1, 2, 3, 4, 5];
export const maxMult = STREAK_MULT[STREAK_MULT.length - 1];

/* The ten tiers and their star thresholds (rank_tier_rules.gd). Stars come in by
   rank and drain while the player is away, so a tier is a thing that can be
   lost — the only part of this game's progress that can go backwards. */
export const TIERS = [
  { name: 'Seedling', stars: 0, icon: '🥚' },
  { name: 'Sprout', stars: 10, icon: '🐛' },
  { name: 'Reedling', stars: 50, icon: '🌿' },
  { name: 'Skipper', stars: 150, icon: '💧' },
  { name: 'Diver', stars: 300, icon: '🫧' },
  { name: 'Leaf Hopper', stars: 500, icon: '🍃' },
  { name: 'Moss Champion', stars: 800, icon: '🌱' },
  { name: 'Pondkeeper', stars: 1200, icon: '🪷' },
  { name: 'Heron-dodger', stars: 1700, icon: '🪶' },
  { name: 'Pond King', stars: 2500, icon: '👑' },
];

/* Stars by finishing rank: 1st, 2nd, 3rd, top 10, top 30, anything else. */
export const STAR_BY_RANK = [20, 15, 10, 5, 3, 1];

/* Stars lost per day away, by tier. Nothing to lose at the bottom; near the top
   a week away costs a tier. */
export const DECAY_BY_TIER = [1, 2, 3, 5, 7, 9, 12, 15, 18, 20];

/* The prize table. Meowdoku pays 1st a profile frame plus 2 locate + 2 hint,
   2nd one of each, 3rd one at random; ours pays in the three assists. */
export const PRIZES = [
  { rank: 1, items: { reveal: 2, shield: 2 }, label: '2 Reveal + 2 Second Chance' },
  { rank: 2, items: { reveal: 1, shield: 1 }, label: '1 Reveal + 1 Second Chance' },
  { rank: 3, items: 'random', label: '1 assist at random' },
];

/* Pond creatures, not people. 49 are drawn per period without repeats. */
const NAMES = [
  'Pickerel', 'Bulrush', 'Mayfly', 'Newt', 'Caddis', 'Sedge', 'Rudd', 'Tench',
  'Marsh Wren', 'Lesser Boatman', 'Smooth Newt', 'Pond Skater', 'Damselfly',
  'Great Diving Beetle', 'Moorhen', 'Coot', 'Teal', 'Gadwall', 'Pochard',
  'Little Grebe', 'Bittern', 'Snipe', 'Reed Bunting', 'Sand Martin', 'Dipper',
  'Kingfisher', 'Reed Warbler', 'Otter', 'Mink', 'Grass Snake', 'Toad',
  'Natterjack', 'Palmate Newt', 'Spawn', 'Duckweed', 'Hornwort', 'Milfoil',
  'Arrowhead', 'Flag Iris', 'Marsh Marigold', 'Brooklime', 'Meadowsweet',
  'Sweet Flag', 'Burr Reed', 'Spike Rush', 'Quillwort', 'Stonewort',
  'Frogbit', 'Crowfoot', 'Starwort', 'Pondweed', 'Lily Pad', 'Bogbean',
  'Horsetail', 'Cotton Grass', 'Sundew', 'Butterwort', 'Bladderwort',
  'Alderfly', 'Stonefly', 'Dobsonfly', 'Whirligig', 'Backswimmer',
  'Ramshorn', 'Swan Mussel', 'Pond Shrimp', 'Pond Louse', 'Hydra',
];

/* ------------------------------------------------------------------ random
   A seeded PRNG, so a period's table is the same table every time it is drawn.
   Nothing about an opponent is stored; it is all re-derived from the period. */

function rng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
};

/* ------------------------------------------------------------------- state */

const BLANK = () => ({
  v: 1,
  period: 0,        // which 24-hour period the stored score belongs to
  score: 0,         // the player's points this period
  wins: 0,          // wins this period (the table reopens after 10)
  streak: 0,        // consecutive wins with no fail — the points multiplier
  lastScoreAt: 0,   // epoch ms, for the overtake guard
  boosts: {},       // robot index -> points handed to it by stalking + boosting
  stars: 0,
  tier: 0,
  lastSeenDay: null, // for star decay
  alpha: 1,         // how much stronger the opponents come back next period
  lastScore: 0,     // what the player scored last period — the table aims here
  history: [],      // [{ period, rank, score, stars }], newest last, <= 30
  claimed: 0,       // the last period whose prize was taken
});

export function loadLeague() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return BLANK();
    const m = JSON.parse(raw);
    return { ...BLANK(), ...m, boosts: m.boosts || {}, history: Array.isArray(m.history) ? m.history : [] };
  } catch {
    return BLANK();
  }
}

function saveLeague(st) {
  try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* private mode */ }
}

export const periodOf = (now = Date.now()) => Math.floor(now / PERIOD_MS);
export const periodEndsAt = (now = Date.now()) => (periodOf(now) + 1) * PERIOD_MS;

/* ------------------------------------------------------------------- tiers */

export function tierOf(stars) {
  let t = 0;
  for (let i = 0; i < TIERS.length; i++) if (stars >= TIERS[i].stars) t = i;
  return t;
}
export const tierInfo = (stars) => TIERS[tierOf(stars)];

/** Stars needed for the next tier, or null at the top. */
export function nextTier(stars) {
  const t = tierOf(stars);
  return t + 1 < TIERS.length ? { ...TIERS[t + 1], need: TIERS[t + 1].stars - stars } : null;
}

const starsForRank = (rank) => (
  rank === 1 ? STAR_BY_RANK[0]
    : rank === 2 ? STAR_BY_RANK[1]
      : rank === 3 ? STAR_BY_RANK[2]
        : rank <= 10 ? STAR_BY_RANK[3]
          : rank <= 30 ? STAR_BY_RANK[4]
            : STAR_BY_RANK[5]
);

/* -------------------------------------------------------------- the opponents
   A period's 49 opponents are a pure function of the period number, the
   player's tier and the rubber-band alpha carried over from last time. */

/**
 * How strong the table is pitched, before alpha. "Robot target scores scale
 * with your last result and your tier" — so the floor comes from the tier and
 * the real number comes from what the player actually managed last period. A
 * table pitched at a fixed number is either trivial or hopeless within a week;
 * one pitched just under the player stays a race for as long as they play.
 */
function periodCeiling(tier, lastScore = 0) {
  const floor = Math.round(40 + tier * 45);
  return Math.max(floor, Math.round(lastScore * 0.95));
}

/**
 * The 49 opponents for a period: a name, a target for the 24 hours, and a pace
 * curve exponent. Targets fall away from the top on a curve, so the places just
 * above the player are always within a few points of each other.
 */
export function robotsFor(period, tier, alpha, lastScore = 0) {
  const rand = rng(hash(`${period}:${tier}`));
  const pool = NAMES.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const top = periodCeiling(tier, lastScore) * alpha;
  const out = [];
  for (let i = 0; i < ROBOT_COUNT; i++) {
    // place 1 gets `top`; it decays towards a third of that by place 49
    const fall = Math.pow(1 - i / ROBOT_COUNT, 1.7);
    const target = Math.max(3, Math.round(top * (0.3 + 0.7 * fall) * (0.85 + rand() * 0.3)));
    out.push({
      i,
      name: pool[i % pool.length],
      target,
      // how front- or back-loaded their day is
      pace: 0.6 + rand() * 1.1,
      // their own overtake guard, 5–30 s (robot_stalking.gd)
      guard: 5000 + Math.floor(rand() * 25000),
      // the ceiling stalking may not pass (a fraction of the gap)
      reach: 0.55 + rand() * 0.4,
    });
  }
  return out;
}

/** How much of its day an opponent has banked by now. */
function paced(robot, elapsed) {
  const frac = Math.max(0, Math.min(1, elapsed / PERIOD_MS));
  return Math.round(robot.target * Math.pow(frac, robot.pace));
}

/**
 * The whole table as it stands: the player and 49 opponents, sorted, ranked.
 * Pure — it reads state and the clock and computes; it never writes.
 */
export function standings(st = loadLeague(), now = Date.now()) {
  const period = periodOf(now);
  const fresh = st.period !== period;
  const score = fresh ? 0 : st.score;
  const boosts = fresh ? {} : st.boosts;
  const elapsed = now - period * PERIOD_MS;
  const since = now - (st.lastScoreAt || 0);

  const rows = robotsFor(period, st.tier, st.alpha, st.lastScore).map((r) => {
    /* The invariant that keeps the race honest: an opponent is worth its own
       pace for the day, plus whatever the player's scoring handed it, and never
       more than the HIGHER of its own target and the player's score. Capping the
       boost when it is awarded is not enough — paced() keeps climbing to the
       full target afterwards, so the sum would sail past the player by midnight
       and a good day would still finish mid-table. */
    const ceiling = Math.max(r.target, score);
    let s = Math.min(paced(r, elapsed) + (boosts[r.i] || 0), ceiling);
    // the overtake guard: for a few seconds after the player scores, nobody
    // passes them. The player gets to see themselves on top before the table
    // closes back in, which is the whole point of the delay.
    if (!fresh && since < r.guard && s >= score && score > 0) s = Math.max(0, score - 1);
    return { kind: 'robot', name: r.name, score: s, i: r.i };
  });
  rows.push({ kind: 'you', name: 'You', score, i: -1 });
  rows.sort((a, b) => b.score - a.score || (a.kind === 'you' ? -1 : b.kind === 'you' ? 1 : a.i - b.i));
  rows.forEach((row, i) => { row.rank = i + 1; });
  return {
    rows,
    you: rows.find((r) => r.kind === 'you'),
    period,
    endsAt: periodEndsAt(now),
    tier: st.tier,
    stars: st.stars,
  };
}

/* ------------------------------------------------------------------ scoring */

/** What a win is worth: hearts left, times the streak multiplier, times the pond. */
export function pointsFor({ hearts = 1, streak = 0, multiplier = 1 } = {}) {
  const mult = STREAK_MULT[Math.min(streak, STREAK_MULT.length - 1)];
  return Math.max(1, Math.round(hearts * mult * multiplier));
}

/**
 * Bank a win. Returns what it was worth and where it leaves the player.
 *
 * Scoring is also when stalking and boosting happen: the player moving is what
 * makes the table move. Opponents near the top close part of the gap, the ones
 * around the player gain a share of what the player gained, and the top 3 join
 * in once the player is in the top 5 — so the closer the player gets to winning,
 * the harder the table pushes back.
 */
export function noteWin({ hearts = 1, multiplier = 1, now = Date.now() } = {}) {
  const st = loadLeague();
  rollPeriod(st, now);

  st.streak = Math.min(st.streak + 1, maxMult);
  const gained = pointsFor({ hearts, streak: st.streak, multiplier });
  st.score += gained;
  st.wins += 1;

  // where the player now sits, before the table answers
  const before = standings({ ...st, lastScoreAt: 0 }, now);
  const myRank = before.you.rank;
  const rand = rng(hash(`${st.period}:${st.score}:${st.wins}`));
  const robots = robotsFor(st.period, st.tier, st.alpha, st.lastScore);
  const elapsed = now - st.period * PERIOD_MS;

  for (const r of robots) {
    const cur = paced(r, elapsed) + (st.boosts[r.i] || 0);
    const row = before.rows.find((x) => x.kind === 'robot' && x.i === r.i);
    const theirRank = row ? row.rank : ROBOT_COUNT + 1;
    let add = 0;

    /* Stalking CLOSES the gap; it does not jump it. robot_stalking.gd caps the
       catch-up at a ceiling, and that cap is the difference between a close race
       and a rigged one: without it, half the remaining gap on every win compounds
       and the table is permanently ahead however well the player plays. An
       opponent passing the player has to do it on its own pace, not by chasing. */
    if (theirRank <= 5 && cur < st.score) {
      const gap = st.score - cur;
      add += Math.min(Math.round(gap * r.reach * rand() * 0.5), Math.max(0, st.score - 1 - cur));
    }
    // boosting: the places around the player, sized to what the player gained
    const near = Math.abs(theirRank - myRank) <= 3;
    const topThree = myRank <= 5 && theirRank <= 3;
    if (near || topThree) add += Math.round(gained * (0.4 + rand() * 0.8));

    // banked as given; standings() is what enforces the ceiling on the total
    if (add > 0) st.boosts[r.i] = (st.boosts[r.i] || 0) + add;
  }

  st.lastScoreAt = now;
  saveLeague(st);
  const after = standings(st, now);
  return { gained, mult: STREAK_MULT[Math.min(st.streak, STREAK_MULT.length - 1)], score: st.score, rank: after.you.rank, wins: st.wins };
}

/** A fail breaks the multiplier. The points already banked are safe. */
export function noteFail() {
  const st = loadLeague();
  st.streak = 0;
  saveLeague(st);
  return st;
}

/* --------------------------------------------------------- periods + decay */

/**
 * Close the period that has ended, if one has: bank the finishing rank, award
 * its stars, set the rubber-band for next time, and clear the table.
 *
 * Called from everything that touches the league, so the roll happens whenever
 * the player next turns up rather than needing a timer to be running.
 */
function rollPeriod(st, now = Date.now()) {
  const period = periodOf(now);
  if (st.period === period) return false;

  if (st.period && st.score > 0) {
    // settle the period that just ended, at the moment it ended
    const endOf = (st.period + 1) * PERIOD_MS - 1;
    const final = standings({ ...st, lastScoreAt: 0 }, endOf);
    const rank = final.you.rank;
    const stars = starsForRank(rank);
    st.stars = Math.max(0, st.stars + stars);
    st.history = [...st.history, { period: st.period, rank, score: st.score, stars }].slice(-30);
    st.lastScore = st.score;

    /* rank_tier_rules.gd ALPHA_BP_BY_TIER: the table answers the last result.
       Win it and next period's opponents are 30–70 % stronger; finish out of the
       top 30 and they are 20–40 % weaker. The band widens with the tier, so the
       higher the player climbs the harder it pushes back. */
    const rand = rng(hash(`alpha:${st.period}:${rank}`));
    const spread = 1 + st.tier / TIERS.length;
    if (rank === 1) st.alpha *= 1 + (0.3 + rand() * 0.4) * spread;
    else if (rank > 30) st.alpha *= 1 - (0.2 + rand() * 0.2);
    st.alpha = Math.max(0.5, Math.min(6, st.alpha));
  }

  st.period = period;
  st.score = 0;
  st.wins = 0;
  st.boosts = {};
  st.lastScoreAt = 0;
  st.tier = tierOf(st.stars);
  return true;
}

/**
 * Drain stars for the days the player was away, then roll the period. Call this
 * on app open. Returns what it cost, so it can be shown rather than hidden —
 * losing a tier silently is worse than being told.
 */
export function openLeague(now = Date.now()) {
  const st = loadLeague();
  const day = Math.floor(now / PERIOD_MS);
  let decayed = 0;
  if (st.lastSeenDay != null && day > st.lastSeenDay) {
    const missed = Math.min(30, day - st.lastSeenDay - 1);
    if (missed > 0) {
      const per = DECAY_BY_TIER[tierOf(st.stars)] ?? 1;
      decayed = Math.min(st.stars, per * missed);
      st.stars -= decayed;
    }
  }
  st.lastSeenDay = day;
  const rolled = rollPeriod(st, now);
  st.tier = tierOf(st.stars);
  saveLeague(st);
  return { decayed, rolled, stars: st.stars, tier: st.tier };
}

/** The finished period whose prize has not been taken yet, if any. */
export function unclaimedPrize(st = loadLeague()) {
  const last = st.history[st.history.length - 1];
  if (!last || st.claimed >= last.period) return null;
  const prize = PRIZES.find((p) => p.rank === last.rank);
  return { ...last, prize: prize || null };
}

/** Mark the prize taken. The caller is what actually pays the wallet. */
export function claimPrize() {
  const st = loadLeague();
  const last = st.history[st.history.length - 1];
  if (last) st.claimed = last.period;
  saveLeague(st);
}

/* ------------------------------------------------------- the honest version
   Meowdoku's win screen says "you beat 89.4 % of players", computed as
   51 + 48·sqrt((p90 − t)/p90) plus random noise (result/model/pass_text_stats.gd)
   — a number with no players in it, which can never read below about 51 % and is
   never a whole number so that it looks measured.

   Ours measures the one thing we can actually measure: this solve against the
   player's own previous solves of ponds that size. No invented comparison, and
   it is allowed to come out low. */
export function percentile(ms, history) {
  const past = (history || []).filter((x) => Number.isFinite(x) && x > 0);
  if (past.length < 3 || !Number.isFinite(ms)) return null;
  const faster = past.filter((t) => ms < t).length;
  return { pct: Math.round((faster / past.length) * 100), of: past.length };
}
