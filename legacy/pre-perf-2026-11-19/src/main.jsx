import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import ErrorBoundary from './ErrorBoundary.jsx';
import { applyCosmetics } from './cosmetics.js';
import { DEV_MODE } from './devmode.js';
import './toon.css';
import './pond-ui.css';
import './readability.css';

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

// equip the saved skin before first paint so there's no flash of default
applyCosmetics();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
