package com.enablers.dominopath;

import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Puts PondHaptics on the page as window.PondHaptics. A plugin only so that this runs at
 * the right moment: Capacitor loads plugins before the WebView loads the game, and an
 * object added to a WebView after its page has started loading only appears on the next
 * load. It has no methods of its own and nothing crosses the Capacitor bridge.
 */
@CapacitorPlugin(name = "PondHapticsBridge")
public class PondHapticsPlugin extends Plugin {
    @Override
    public void load() {
        getBridge().getWebView().addJavascriptInterface(new PondHaptics(getContext()), "PondHaptics");
    }
}
