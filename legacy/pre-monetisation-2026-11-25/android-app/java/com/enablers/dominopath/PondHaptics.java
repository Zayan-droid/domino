package com.enablers.dominopath;

import android.content.Context;
import android.media.AudioManager;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.webkit.JavascriptInterface;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The game's haptics, as window.PondHaptics (src/feedback.js uses it when it is there).
 *
 * A pattern arrives as the game writes it, "gap,on,gap,on…" in milliseconds, and goes to
 * the system vibrator in ONE call, so the vibrator service times every pulse. Through
 * navigator.vibrate the page stepped through a pattern on its own main-thread timers, and
 * a long frame (the win screen coming up) pushed every later drum hit late.
 *
 * How it buzzes, best first:
 *  - Android 11+ with the click and tick primitives (most phones with a good motor): each
 *    pulse of a light pattern is a TICK (up to 8 ms) or a CLICK, the short crisp taps the
 *    system keyboard uses. A pattern with a long pulse (30 ms+, the error and the drum)
 *    keeps its written shape below, because a click has no weight to give it.
 *  - Android 8+: the pattern as a waveform, every pulse at the motor's default strength,
 *    which is what navigator.vibrate played.
 *  - Older: the legacy pattern call.
 *
 * Calls come in on the WebView's JavaBridge thread and are handed to one worker, so the
 * page never waits on the vibrator service. As with the WebView's own vibrate, nothing
 * plays while the phone is set to silent.
 */
final class PondHaptics {
    private static final int TICK_MAX_MS = 8;
    private static final int CLICK_MAX_MS = 30;

    private final Vibrator vibrator;
    private final AudioManager audio;
    private final boolean primitives;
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
        primitives = vibrator != null && Build.VERSION.SDK_INT >= 30
            && vibrator.areAllPrimitivesSupported(
                VibrationEffect.Composition.PRIMITIVE_CLICK,
                VibrationEffect.Composition.PRIMITIVE_TICK);
    }

    /** False on a phone with no motor. */
    @JavascriptInterface
    public boolean available() {
        return vibrator != null;
    }

    /** Play a "gap,on,gap,on…" pattern (ms), replacing whatever is playing. */
    @JavascriptInterface
    public void play(String pattern) {
        if (vibrator == null || pattern == null) return;
        final long[] timings = parse(pattern);
        if (timings == null) return;
        worker.execute(() -> {
            try {
                if (audio != null && audio.getRingerMode() == AudioManager.RINGER_MODE_SILENT) return;
                vibrate(timings);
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

    private void vibrate(long[] timings) {
        if (primitives && Build.VERSION.SDK_INT >= 30 && light(timings)) {
            VibrationEffect.Composition c = VibrationEffect.startComposition();
            long gap = 0;
            for (int i = 0; i < timings.length; i++) {
                if (i % 2 == 0) {
                    gap += timings[i];
                    continue;
                }
                long on = timings[i];
                if (on <= 0) continue;
                boolean tick = on <= TICK_MAX_MS;
                float scale = tick ? 1f : Math.min(1f, 0.6f + on / 50f);
                c.addPrimitive(
                    tick ? VibrationEffect.Composition.PRIMITIVE_TICK : VibrationEffect.Composition.PRIMITIVE_CLICK,
                    scale,
                    (int) Math.min(gap, 1000));
                gap = 0;
            }
            vibrator.vibrate(c.compose());
            return;
        }
        if (Build.VERSION.SDK_INT >= 26) {
            vibrator.vibrate(VibrationEffect.createWaveform(timings, -1));
        } else {
            vibrator.vibrate(timings, -1);
        }
    }

    /** Every pulse short enough to be a click. */
    private static boolean light(long[] timings) {
        for (int i = 1; i < timings.length; i += 2) if (timings[i] > CLICK_MAX_MS) return false;
        return true;
    }

    private static long[] parse(String pattern) {
        List<Long> out = new ArrayList<>();
        long total = 0;
        for (String part : pattern.split(",")) {
            try {
                long v = Math.max(0, Math.min(5000, Long.parseLong(part.trim())));
                out.add(v);
                total += v;
            } catch (NumberFormatException e) {
                return null;
            }
        }
        if (out.size() < 2 || total <= 0 || total > 10000) return null;
        long[] timings = new long[out.size()];
        for (int i = 0; i < timings.length; i++) timings[i] = out.get(i);
        return timings;
    }
}
