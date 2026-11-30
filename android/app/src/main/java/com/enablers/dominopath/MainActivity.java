package com.enablers.dominopath;

import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // before super.onCreate, which builds the bridge and loads the game
        registerPlugin(PondHapticsPlugin.class);
        registerPlugin(PondInsetsPlugin.class);
        registerPlugin(PondReviewPlugin.class);
        super.onCreate(savedInstanceState);
        // Draw under the status and navigation bars on every Android version, as Android
        // 15+ already does, so Home's painting reaches the top edge instead of stopping
        // under a blue status bar (Zayan, 2026-11-25). Both bars are transparent (themes);
        // the page keeps its buttons clear of them with PondInsetsPlugin's numbers. A
        // camera cutout in the status bar is drawn under too, like the bar itself.
        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams attrs = window.getAttributes();
            attrs.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(attrs);
        }
        WebView web = bridge != null ? bridge.getWebView() : null;
        if (web == null) return;
        // The game is one fixed screen. Android 12+ answers a drag that hits an edge with a
        // STRETCH that redraws the whole WebView, and every stroke on the board is a drag,
        // so the native overscroll effect is off (the page sets overscroll-behavior: none
        // for itself). Learned on NovaDrop (D:\Enabers\NovaDrop\docs\android-performance.md).
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        // A press is a press: no long-press text selection or haptic from the WebView itself
        // (the board reads a long press as a ✕ through the page's own contextmenu handler).
        web.setHapticFeedbackEnabled(false);
    }
}
