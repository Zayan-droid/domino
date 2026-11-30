/* Android's back button, in the Capacitor app only.

   With no listener, Capacitor's default is the WebView's history — and the game
   is one page that never pushes any, so back closed the app, mid-pond included.
   Screens and sheets register a handler while they are open; the newest one
   that returns true has taken the press. Nobody taking it is the root (Home, the
   welcome screen): the app goes to the background, the way back leaves any
   Android app from its first screen, and the pond is still there on return. */

import { NATIVE } from './native.js';

const handlers = [];
let installed = false;

/** Take back presses while mounted. `fn` returns true when it handled one. */
export function onBack(fn) {
  handlers.push(fn);
  return () => {
    const i = handlers.lastIndexOf(fn);
    if (i >= 0) handlers.splice(i, 1);
  };
}

export function installBackButton() {
  if (installed || !NATIVE) return;
  installed = true;
  // the plugin is loaded only inside the app (native.js)
  import('@capacitor/app').then(({ App: CapApp }) => {
    CapApp.addListener('backButton', () => {
      for (let i = handlers.length - 1; i >= 0; i--) {
        try { if (handlers[i]()) return; } catch { /* a broken handler must not trap the button */ }
      }
      CapApp.minimizeApp().catch(() => {});
    });
  }).catch(() => { installed = false; });
}
