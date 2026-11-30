package com.enablers.dominopath;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.review.ReviewInfo;
import com.google.android.play.core.review.ReviewManager;
import com.google.android.play.core.review.ReviewManagerFactory;

/**
 * Google Play's in-app review card, as registerPlugin('PondReview').request() (src/review.js).
 * The page calls it once ever, after a 3-star win from pond 15, with no question in front
 * of it: Google's rules forbid asking anything before the card. Play decides whether the
 * card actually shows (it is quota'd), and says nothing either way, so this always
 * resolves and never reports a result.
 */
@CapacitorPlugin(name = "PondReview")
public class PondReviewPlugin extends Plugin {

    @PluginMethod
    public void request(PluginCall call) {
        ReviewManager manager = ReviewManagerFactory.create(getContext());
        manager.requestReviewFlow().addOnCompleteListener(task -> {
            if (!task.isSuccessful() || getActivity() == null) {
                call.resolve();
                return;
            }
            ReviewInfo info = task.getResult();
            manager.launchReviewFlow(getActivity(), info).addOnCompleteListener(done -> call.resolve());
        });
    }
}
