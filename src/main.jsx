import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { NATIVE } from './native.js';
import App from './App.jsx';
import ErrorBoundary from './ErrorBoundary.jsx';
import { applyCosmetics } from './cosmetics.js';
import { DEV_MODE } from './devmode.js';
import fx from './feedback.js';
import { initSession } from './session.js';
import { initAds } from './ads.js';
import { initPurchases } from './purchases.js';
import './toon.css';
import './pond-ui.css';
import './readability.css';
import './mosskip-layout.css';
import './powerup-onboarding.css';
import './mosskip-home.css';
import './monetisation.css';

/* Testing: ?fresh=1 starts the game over as a brand-new player — tutorial,
   Pond 1, the guided opening — on any device, no dev tools needed. Developer
   mode only (devmode.js), so a shared link cannot wipe a player's saves. It
   wipes the game's saves only; the tester's name, device id, play logs and
   developer mode stay, so nothing waiting to be sent is lost. The flag is
   stripped from the address so a reload does not wipe again. */
try {
  const url = new URL(window.location.href);
  if (DEV_MODE && url.searchParams.get('fresh') === '1') {
    const keep = /^dominopath\.(tester\.|playlog\.|telemetry\.)/;
    Object.keys(localStorage)
      .filter((k) => k.startsWith('dominopath.') && !keep.test(k))
      .forEach((k) => localStorage.removeItem(k));
    url.searchParams.delete('fresh');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  }
} catch { /* private mode: there is nothing saved to wipe */ }

/* Phones and the Capacitor app play "lite": an Android WebView re-composites
   the whole screen every frame while any animation runs, so the decorative
   idle loops play a few beats when a screen appears and then rest (the CSS
   gates them on html.lite). ?lite=1 / ?lite=0 force it either way for testing. */
try {
  const force = new URLSearchParams(window.location.search).get('lite');
  const lite = force != null ? force === '1'
    : NATIVE || window.matchMedia('(pointer: coarse)').matches;
  document.documentElement.classList.toggle('lite', lite);
  if (NATIVE) document.documentElement.classList.add('native');
} catch { /* old browser: full motion */ }

/* The Android app draws under the status and navigation bars, so Home's
   painting reaches the top edge, and tells the page how tall they are
   (PondInsetsPlugin.java): window.PondInsets.get() now, window.__pondInsets()
   whenever they change. They become --safe-top / --safe-bottom, which every
   screen's padding uses (toon.css :root falls back to the browser's own). */
try {
  const setInsets = (json) => {
    const i = typeof json === 'string' ? (json ? JSON.parse(json) : null) : json;
    if (!i) return;
    const root = document.documentElement.style;
    root.setProperty('--safe-top', `${i.top}px`);
    root.setProperty('--safe-bottom', `${i.bottom}px`);
  };
  window.__pondInsets = (json) => { try { setInsets(json); } catch { /* keep the last */ } };
  if (window.PondInsets) setInsets(window.PondInsets.get());
} catch { /* the web: the browser's safe area */ }

// equip the saved skin before first paint so there's no flash of default
applyCosmetics();

// Sound, readied once the first screen is up rather than on the first tap: the
// files' bytes (so the very first pad plays its real sound), the audio context
// (a frame or more to make on a phone) and the board's pre-rendered cues.
const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 600));
idle(() => fx.warm(), { timeout: 2500 });

/* The money side (MONETISATION_PLAN.md). The session is counted before the
   first render, since a pond can start on the very first screen. The ad SDK
   (its consent form first, where the law asks for one) and the store start
   once the first screen is up, never on the launch path (PERFORMANCE.md). */
initSession();
idle(() => { initAds(); initPurchases(); }, { timeout: 4000 });

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
