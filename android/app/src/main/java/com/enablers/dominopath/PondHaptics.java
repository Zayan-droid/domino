package com.enablers.dominopath;

import android.app.ActivityManager;
import android.content.Context;
import android.media.AudioManager;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.webkit.JavascriptInterface;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The game's haptics, as window.PondHaptics (src/feedback.js uses it when it is there).
 *
 * Meowdoku's VibratePlugin, call for call: vibrate(ms, amplitude) is one buzz of a set
 * length and strength (1–255), and totalRamMb() is the phone's RAM, which picks
 * feedback.js's table (Meowdoku plays shorter buzzes on phones over 3800 MB). The levels
 * themselves live in feedback.js. navigator.vibrate cannot set an amplitude, which is why
 * the app has its own bridge.
 *
 * Calls come in on the WebView's JavaBridge thread and are handed to one worker, so the
 * page never waits on the vibrator service. As with the WebView's own vibrate, nothing
 * plays while the phone is set to silent.
 */
final class PondHaptics {
    private final Vibrator vibrator;
    private final AudioManager audio;
    private final int ramMb;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    PondHaptics(Context context) {
        Vibrator v = null;
        try {
            if (Build.VERSION.SDK_INT >= 31) {
                VibratorManager vm = (VibratorManager) context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                if (vm != null) v = vm.getDefaultVibrator();
            } else {
                v = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
            }
        } catch (RuntimeException ignored) {
            v = null;
        }
        vibrator = v != null && v.hasVibrator() ? v : null;
        audio = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
        int mb = 0;
        try {
            ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
            if (am != null) {
                ActivityManager.MemoryInfo info = new ActivityManager.MemoryInfo();
                am.getMemoryInfo(info);
                mb = (int) (info.totalMem / (1024L * 1024L));
            }
        } catch (RuntimeException ignored) {
            mb = 0;
        }
        ramMb = mb;
    }

    /** False on a phone with no motor. */
    @JavascriptInterface
    public boolean available() {
        return vibrator != null;
    }

    /** The phone's total RAM in MB (0 if unknown). */
    @JavascriptInterface
    public int totalRamMb() {
        return ramMb;
    }

    /** One buzz of `ms` at `amplitude` (1–255), replacing whatever is playing. */
    @JavascriptInterface
    public void vibrate(int ms, int amplitude) {
        if (vibrator == null || ms <= 0) return;
        final long duration = Math.min(ms, 5000);
        final int strength = Math.max(1, Math.min(255, amplitude));
        worker.execute(() -> {
            try {
                if (audio != null && audio.getRingerMode() == AudioManager.RINGER_MODE_SILENT) return;
                if (Build.VERSION.SDK_INT >= 26) {
                    vibrator.vibrate(VibrationEffect.createOneShot(duration, strength));
                } else {
                    vibrator.vibrate(duration);
                }
            } catch (RuntimeException ignored) {
                // haptics must never take the game down
            }
        });
    }

    @JavascriptInterface
    public void cancel() {
        if (vibrator == null) return;
        worker.execute(() -> {
            try {
                vibrator.cancel();
            } catch (RuntimeException ignored) {
                // nothing to stop
            }
        });
    }
}
