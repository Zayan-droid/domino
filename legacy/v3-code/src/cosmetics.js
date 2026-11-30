/* The collection: the frog cast and pond themes. A frog is a SPECIES
 * (species.js) drawn by the shared rig in art.jsx — the equipped one plays every
 * pond. Its id is stored as the "skin" so saves from before the cast still equip
 * the frog that took that slot. Pond themes are sets of CSS custom properties
 * applied by a class on <html>. Unlocks are earned by crossing ponds. */

import { getSkin, getTheme } from './meta.js';
import { SPECIES, speciesById, speciesVars } from './species.js';

export const SKINS = SPECIES.map((sp) => ({
  id: sp.id, name: sp.name, species: sp.species, blurb: sp.blurb,
  swatch: sp.skin.mid, unlock: sp.unlock,
}));

export const THEMES = [
  { id: 'pond',    name: 'Lily Pond', swatch: 'linear-gradient(180deg,#62D0FA,#129ED6)', unlock: 0 },
  { id: 'dusk',    name: 'Dusk',      swatch: 'linear-gradient(180deg,#4A58B8,#141B4E)', unlock: 0, dark: true },
  { id: 'sunset',  name: 'Sunset',    swatch: 'linear-gradient(180deg,#FFB36B,#E9567C)', unlock: 10 },
  { id: 'lagoon',  name: 'Lagoon',    swatch: 'linear-gradient(180deg,#5FE6F0,#08AAB8)', unlock: 25 },
  { id: 'orchard', name: 'Orchard',   swatch: 'linear-gradient(180deg,#A8EE6A,#2FA84E)', unlock: 45 },
  { id: 'berry',   name: 'Berry',     swatch: 'linear-gradient(180deg,#FF9AD8,#B83FB0)', unlock: 80 },
  { id: 'aurora',  name: 'Aurora',    swatch: 'linear-gradient(180deg,#8AF5D8,#6A7CF0,#4A2FA8)', unlock: 230, dark: true },
];

export function skinById(id) { return SKINS.find((s) => s.id === id) || SKINS[0]; }
export function themeById(id) { return THEMES.find((t) => t.id === id) || THEMES[0]; }
export function isUnlocked(item, solved) { return solved >= (item.unlock || 0); }

/** Equip the saved skin + theme by setting the class on <html>. Safe to call
 *  repeatedly; nothing else owns the root element's class. */
export function applyCosmetics() {
  if (typeof document === 'undefined') return;
  const theme = themeById(getTheme());
  const skin = skinById(getSkin());
  const root = document.documentElement;
  root.className = `theme-${theme.id} skin-${skin.id}`;
  // the few pieces still painted by var() (drum paws, Second Chance hands,
  // confetti) follow the equipped species too
  for (const [k, v] of Object.entries(speciesVars(speciesById(skin.id)))) root.style.setProperty(k, v);
}
