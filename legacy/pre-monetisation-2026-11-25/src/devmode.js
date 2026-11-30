/* Developer mode: the one switch for everything testers and developers see and
   players must not.
   -----------------------------------------------------------------------------
   Off for everyone. Seven quick taps on Home's pond scene turn it on, and seven
   more turn it off. It drives:
     - UNLOCK_ALL and TESTER_METRICS (ladder.js): every pond and the Daily open,
       the goal and pad art switches on the play screen (Game.jsx),
       the tester buttons and sheet on Home, the tester map (Roadmap.jsx), the
       playtest / v4 / hardest sets, the metrics strip on the play screen
     - TESTER (playlog.js): strict mode, the tester bar and the end-of-pond
       questions, the play log and its upload to /api/telemetry
     - the address switches: ?fresh=1 (main.jsx), ?lab=1 and ?lab=lits (App.jsx),
       ?branch=off (lilies.js)
   It is read once, when the app loads, and switching it reloads the app, so every
   module sees the same value for the whole session. Kept under dominopath.tester.*,
   which ?fresh=1 leaves alone. */

const KEY = 'dominopath.tester.devmode.v1';
// sessionStorage: set by the switch, read once by the reload it causes
const SWITCHED = 'dominopath.devmode.switched';

function read() {
  if (typeof window === 'undefined') return false;   // the Node tools
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

function takeSwitched() {
  if (typeof window === 'undefined') return null;
  try {
    const v = sessionStorage.getItem(SWITCHED);
    sessionStorage.removeItem(SWITCHED);
    return v === 'on' || v === 'off' ? v : null;
  } catch { return null; }
}

export const DEV_MODE = read();
/** 'on' or 'off' when this load is the switch's reload, else null. */
export const DEV_SWITCHED = takeSwitched();

/** Turn developer mode on or off, and reload into Home with it. */
export function switchDevMode(on) {
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { return; /* private mode: no way to keep it */ }
  try { sessionStorage.setItem(SWITCHED, on ? 'on' : 'off'); } catch { /* reloads all the same */ }
  window.location.reload();
}
