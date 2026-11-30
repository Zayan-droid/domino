package com.enablers.dominopath;

import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Locale;

/**
 * Tells the page how tall the system bars are, as window.PondInsets.get() (read by
 * src/main.jsx before its first render) and a call to window.__pondInsets() whenever they
 * change. The app draws under the status and navigation bars on every Android version
 * (MainActivity), so Home's painting reaches the top edge, and the page keeps its buttons
 * clear of the bars with these numbers (--safe-top / --safe-bottom). An older WebView
 * reports no safe area to CSS at all, so the page cannot rely on env(safe-area-inset-*).
 *
 * A plugin only so that this runs at the right moment, as PondHapticsPlugin: Capacitor
 * loads plugins before the WebView loads the game, and an object added to a WebView after
 * its page has started loading only appears on the next load.
 */
@CapacitorPlugin(name = "PondInsetsBridge")
public class PondInsetsPlugin extends Plugin {
    /** The bars in CSS pixels, as JSON; empty until the first insets arrive. */
    private volatile String insets = "";

    @Override
    public void load() {
        WebView web = getBridge().getWebView();
        web.addJavascriptInterface(new Object() {
            @JavascriptInterface
            public String get() {
                return insets;
            }
        }, "PondInsets");
        ViewCompat.setOnApplyWindowInsetsListener(web, (view, windowInsets) -> {
            Insets bars = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            float density = view.getResources().getDisplayMetrics().density;
            String json = String.format(Locale.ROOT, "{\"top\":%.1f,\"right\":%.1f,\"bottom\":%.1f,\"left\":%.1f}",
                bars.top / density, bars.right / density, bars.bottom / density, bars.left / density);
            if (!json.equals(insets)) {
                insets = json;
                web.evaluateJavascript("window.__pondInsets&&window.__pondInsets(" + json + ")", null);
            }
            // the WebView still gets them, for its own env(safe-area-inset-*)
            return ViewCompat.onApplyWindowInsets(view, windowInsets);
        });
    }
}
