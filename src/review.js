/* Domino Path — the store review prompt (MONETISATION_PLAN.md §7).
   -----------------------------------------------------------------------------
   Once ever, after a 3-star win from REVIEW_FROM_POND, the app calls Google
   Play's in-app review card directly (PondReviewPlugin.java). There is no
   "do you like the game?" question first: Meowdoku's 5-star gate sends only
   happy players to the store, and Google's rules forbid asking anything before
   the card. Google decides whether the card actually shows (it is quota'd), so
   one call is all we make. App only. */

import { NATIVE } from './native.js';
import { REVIEW_FROM_POND } from './monetisation.js';
import { track } from './analytics.js';

const KEY = 'dominopath.review.v1';

export async function maybeAskForReview({ pond, stars }) {
  if (!NATIVE || !(pond >= REVIEW_FROM_POND) || stars < 3) return;
  try {
    if (localStorage.getItem(KEY) === '1') return;
    localStorage.setItem(KEY, '1');
  } catch { return; }
  try {
    const { registerPlugin } = await import('@capacitor/core');
    await registerPlugin('PondReview').request();
    track('review_prompt', { pond });
  } catch { /* no Play Store on the device: nothing to show */ }
}
