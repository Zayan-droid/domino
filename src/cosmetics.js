/* The collection: the frog cast. A frog is a SPECIES (species.js) drawn by the
 * shared rig in art.jsx — the equipped one plays every pond. Its id is stored as
 * the "skin" so saves from before the cast still equip the frog that took that
 * slot. A frog is BOUGHT on Customize: once its milestone pond is crossed, and
 * only with the coins to cover it (Zayan, 2026-11-19). Pip comes free.
 *
 * Pond themes (colour sets for the world behind the screens) were removed on
 * 2026-11-19: every screen had come to paint its own background, so picking a
 * theme changed nothing a player could see. */

import { getSkin } from './meta.js';
import { SPECIES, speciesById, speciesVars } from './species.js';
import { DEV_MODE } from './devmode.js';

/* Customize (the wardrobe) is switched off for players for now (Zayan,
   2026-11-25): Home's Wardrobe tab is greyed out, its avatar and the coin "+"
   open nothing, and the screen cannot be reached. Developer mode keeps it for
   testers. Set to true to bring it back for everyone. */
export const WARDROBE_OPEN = DEV_MODE;

/* a frog's price is its milestone in ponds times this: a first clear pays 5-15
   coins, so by the milestone a two-star player has earned about the price */
export const FROG_PRICE_PER_POND = 10;

export const SKINS = SPECIES.map((sp) => ({
  id: sp.id, name: sp.name, species: sp.species, blurb: sp.blurb,
  swatch: sp.skin.mid, unlock: sp.unlock, price: sp.unlock * FROG_PRICE_PER_POND,
}));

export function skinById(id) { return SKINS.find((s) => s.id === id) || SKINS[0]; }
/** Whether enough ponds are crossed for this frog to be bought. */
export function milestoneReached(item, solved) { return solved >= (item.unlock || 0); }

/** Equip the saved skin by setting its class on <html>. Safe to call
 *  repeatedly. Only the skin-* class is swapped: <html> also carries `lite`
 *  and `native` (main.jsx). */
export function applyCosmetics() {
  if (typeof document === 'undefined') return;
  const skin = skinById(getSkin());
  const root = document.documentElement;
  for (const c of [...root.classList]) if (c.startsWith('skin-')) root.classList.remove(c);
  root.classList.add(`skin-${skin.id}`);
  // the few pieces still painted by var() (drum paws, Second Chance hands,
  // confetti) follow the equipped species too
  for (const [k, v] of Object.entries(speciesVars(speciesById(skin.id)))) root.style.setProperty(k, v);
}
