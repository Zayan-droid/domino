/* Domino Path — lives + power-ups.
 *
 * The lives system and the three assists share one small, dependency-free module
 * so the definitions live in one place. Hearts are per-attempt state and live in
 * Game.jsx; the two things persisted here are whether a power-up has been handed
 * out yet, and whether its tutorial has been seen.
 *
 * Three assists, all tapped from the tray under the pond:
 *   Reveal a Hop     — a dragonfly flies the route's pads into the next
 *                      unfinished patch along the route. Drawn art, not an
 *                      emoji: nothing in the set is a dragonfly (see
 *                      Dragonfly in art.jsx).
 *   Second Chance    — arms a shield; the next rule-breaking tap costs no heart.
 *                      The frog visibly holds it while it is up.
 *   Extra Life       — a fairy flies in and gives back a lost heart.
 *
 * THE ECONOMY. Each assist is handed over free ONCE — GRANT of them, on the pond
 * that teaches it. That is the only free stock the game ever prints on its own.
 * After those run out an assist has to be earned: watch a rewarded ad for one,
 * or buy one for POWERUP_PRICE coins. The tray refilling itself every attempt is
 * what made an assist cost nothing and mean nothing; that is the thing this file
 * exists to prevent, and paying for the refill is what replaces it.
 *
 * The Daily Pond ladder is the third source, and the only one that hands them out
 * for free after the grant: a day on the streak is worth +1 of something, and
 * Day 7 is worth one of each. It is a reason to come back, and it is capped by
 * the calendar — you cannot farm it faster than a day at a time.
 */

// A fresh attempt starts with three hearts. A committed rule-breaking tap costs
// one; at zero the pond fails and offers a retry.
export const MAX_HEARTS = 3;

// How many of each the pond that teaches it hands over, free, once.
export const GRANT = 3;

// What one costs in the shop. Coins come from first clears, graded by stars
// (see COINS_BY_STARS in meta.js) — at 15 for a 3★ this is three or four ponds
// of saving, so buying one stays a decision rather than a reflex.
export const POWERUP_PRICE = 50;

// The wallet's shape — zero of everything, and a safe default to spread over.
export const EMPTY_WALLET = { reveal: 0, shield: 0, life: 0 };

/* Ordered as they appear in the tray. `introPond` is the 1-based pond that hands
 * this one over and teaches it; every pond before that does not show it at all,
 * so the tray grows with the player instead of greeting them with three buttons
 * they have no use for.
 *
 * `hand` is the line the coach shows once the popup is dismissed — the tutorial
 * is not finished when the reading is, it is finished when the player has used
 * the thing once. */
export const POWERUPS = [
  {
    id: 'reveal',
    // `art` names a drawn piece that stands in for `icon` wherever the game
    // renders it (see PowerIcon in art.jsx). The emoji stays as the fallback —
    // and 🪰 was a housefly, which is not what the blurb has always promised.
    icon: '🪰',
    art: 'dragonfly',
    name: 'Reveal a Hop',
    introPond: 7,
    blurb: 'A dragonfly lays the next hop of the route for you. Use it when you are stuck.',
    hand: 'Tap Reveal a Hop to watch the dragonfly work.',
  },
  {
    id: 'shield',
    icon: '🛡️',
    art: 'frogshield',
    name: 'Second Chance',
    introPond: 9,
    blurb: 'Arm it before a risky move. Your next slip costs no heart.',
    hand: 'Tap Second Chance to raise the frog’s shield.',
  },
  {
    id: 'life',
    icon: '❤️',
    art: 'fairy',
    name: 'Extra Life',
    introPond: 11,
    blurb: 'A pond fairy gives back a heart you lost.',
    hand: 'Tap Extra Life whenever a slip has cost you a heart.',
  },
];

/** The power-up (if any) this pond is the one to teach. */
export function powerupForPond(pondNumber) {
  return POWERUPS.find((p) => p.introPond === pondNumber) || null;
}

/**
 * Everything the player has EARNED by getting as far as this pond — not just
 * what this exact pond hands over.
 *
 * The difference matters. Every node on the map is tappable, saves get restored
 * and imported, and progress can arrive from anywhere; tie the grant to
 * standing on pond 7 and a player who reaches pond 22 by any other route owns
 * nothing and has no tray at all. Reaching the pond is what earns the assist,
 * so anyone past it gets it, whenever they turn up.
 */
export function earnedPowerups(pondNumber) {
  return POWERUPS.filter((p) => p.introPond <= pondNumber);
}

/* ------------------------------------------------------------- daily streak
 * The Daily Pond keeps a streak and a 7-day ladder of rewards. Each day pays +1
 * of one assist; Day 7 pays one of each and then the cycle rolls over.
 */
export const STREAK_CYCLE = 7;

/* The ladder, one entry per day of the cycle. Icons and labels are read off
 * POWERUPS so the drawn art stays in one place — a reward and the tray button it
 * lands in are always the same picture.
 *
 * `id` is the assist credited; Day 7 carries `big` and no id, meaning one of
 * every assist (see recordSolve). */
const DAILY_ORDER = ['reveal', 'shield', 'life', 'reveal', 'shield', 'life'];
export const DAILY_REWARDS = [
  ...DAILY_ORDER.map((id, i) => {
    const p = POWERUPS.find((x) => x.id === id);
    return { day: i + 1, id, label: p.name, icon: p.icon, art: p.art, big: false };
  }),
  { day: STREAK_CYCLE, id: null, label: 'One of each', icon: '🎁', art: 'gift', big: true },
];

/** 1-based position in the 7-day cycle (0 when there is no live streak). */
export function streakCycleDay(streak) {
  return streak <= 0 ? 0 : ((streak - 1) % STREAK_CYCLE) + 1;
}

/* --------------------------------------------------- what the player has seen
 * Two separate flags per power-up, because they answer different questions and
 * can come apart: `granted` is "have the three been handed over" (once, ever)
 * and `tutorialSeen` is "has the popup been read". Clearing a tutorial flag in
 * devtools re-teaches without re-granting, which is what you want.
 */

const TUT_KEY = (id) => `dominopath.poweruptut.${id}.v1`;
const GRANT_KEY = (id) => `dominopath.powerupgrant.${id}.v1`;

export function tutorialSeen(id) {
  try { return localStorage.getItem(TUT_KEY(id)) === '1'; } catch { return false; }
}

export function markTutorialSeen(id) {
  try { localStorage.setItem(TUT_KEY(id), '1'); } catch { /* private mode */ }
}

/* Extra Life cannot be shown working while every heart is still there, so on a
   pond where nothing has been lost its lesson waits: the first heart lost after
   that brings the hand back to the tray (Game.jsx). */
const LIFE_WAIT_KEY = 'dominopath.poweruptut.life-wait.v1';
export function lifeLessonWaiting() {
  try { return localStorage.getItem(LIFE_WAIT_KEY) === '1'; } catch { return false; }
}
export function setLifeLessonWaiting(on) {
  try {
    if (on) localStorage.setItem(LIFE_WAIT_KEY, '1');
    else localStorage.removeItem(LIFE_WAIT_KEY);
  } catch { /* private mode */ }
}

export function granted(id) {
  try { return localStorage.getItem(GRANT_KEY(id)) === '1'; } catch { return false; }
}

export function markGranted(id) {
  try { localStorage.setItem(GRANT_KEY(id), '1'); } catch { /* private mode */ }
}

/** The assists the player has actually been given — the tray shows only these. */
export function unlockedPowerups() {
  return POWERUPS.filter((p) => granted(p.id));
}
