package com.enablers.dominopath;

import android.os.Bundle;
import android.view.View;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // before super.onCreate, which builds the bridge and loads the game
        registerPlugin(PondHapticsPlugin.class);
        super.onCreate(savedInstanceState);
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
