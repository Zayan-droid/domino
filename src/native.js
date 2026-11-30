/* Inside the Capacitor app? Its native bridge defines window.Capacitor (with
   isNativePlatform and getPlatform) before any page script runs, so this needs
   no import: the web build never loads the Capacitor packages at all, and the
   app pulls in its two plugins (@capacitor/haptics, @capacitor/app) on demand,
   off the launch path. */

const cap = typeof window !== 'undefined' ? window.Capacitor : null;

export const NATIVE = !!cap?.isNativePlatform?.();
export const PLATFORM = NATIVE ? cap.getPlatform() : 'web';
