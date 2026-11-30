/* Domino Path — local reminders (MONETISATION_PLAN.md §7).
   -----------------------------------------------------------------------------
   Meowdoku's pushes, all scheduled on the phone with no server
   (launcher.gd:1016-1099, push_streak/streak_push_scheduler.gd):
     12:00 and 20:00   a daily nudge back to the pond
     19:00             "your streak is waiting", on a day no pond has kept the
                       streak yet and there is a streak to keep
   Rescheduled on every launch and after every day's first win.

   Android 13+ asks the player first. We ask right after their first Daily win,
   the moment a reminder means something to them, not at launch (Meowdoku asks
   at launch). Settings has the switch. App only: the web has none. */

import { NATIVE } from './native.js';
import { REMINDERS } from './monetisation.js';

const KEY = 'dominopath.reminders.v1';
const ID = { noon: 101, evening: 102, streak: 103 };

const NOON = [
  'Mosskip found a fresh pond. Fancy a hop?',
  'The lilies are open. One quick pond?',
  'A new crossing is waiting for you and Mosskip.',
];
const EVENING = [
  'One more pond before bed?',
  'The pond is calm tonight. Come and cross it.',
  'Mosskip saved you a lily pad.',
];

function load() {
  try { return { asked: false, on: false, ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; } catch { return { asked: false, on: false }; }
}
function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ }
}

export const remindersAvailable = () => NATIVE;
export const remindersOn = () => NATIVE && load().on;

let LN = null;
async function plugin() {
  if (!NATIVE) return null;
  if (!LN) ({ LocalNotifications: LN } = await import('@capacitor/local-notifications'));
  return LN;
}
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/**
 * Put the three reminders in place for what the player has done today.
 * `day` = { checkedIn, streak }: whether a win has kept the streak today, and
 * the streak as it stands.
 */
export async function refreshReminders(day) {
  if (!remindersOn()) return;
  try {
    const ln = await plugin();
    await ln.cancel({ notifications: Object.values(ID).map((id) => ({ id })) });
    const list = [
      { id: ID.noon, title: 'Domino Path', body: pick(NOON), schedule: { on: REMINDERS.noon } },
      { id: ID.evening, title: 'Domino Path', body: pick(EVENING), schedule: { on: REMINDERS.evening } },
    ];
    if (day?.streak > 0) {
      const at = new Date();
      at.setHours(REMINDERS.streak.hour, REMINDERS.streak.minute, 0, 0);
      if (day.checkedIn || at.getTime() <= Date.now()) at.setDate(at.getDate() + 1);
      list.push({
        id: ID.streak,
        title: `Your ${day.streak}-day streak is waiting`,
        body: 'Clear one pond today to keep the flame going.',
        schedule: { at },
      });
    }
    await ln.schedule({ notifications: list });
  } catch { /* no permission, or the plugin is missing: reminders are a nicety */ }
}

/** After the first Daily win: ask once, and turn them on if the player says yes. */
export async function askForReminders(day) {
  if (!NATIVE) return;
  const s = load();
  if (s.asked) return;
  s.asked = true;
  save(s);
  await setReminders(true, day);
}

/** Settings' switch. Returns whether they are on afterwards. */
export async function setReminders(on, day) {
  if (!NATIVE) return false;
  const s = load();
  try {
    const ln = await plugin();
    if (on) {
      const p = await ln.requestPermissions();
      s.on = p.display === 'granted';
    } else {
      s.on = false;
      await ln.cancel({ notifications: Object.values(ID).map((id) => ({ id })) });
    }
  } catch {
    s.on = false;
  }
  save(s);
  if (s.on) await refreshReminders(day);
  return s.on;
}
