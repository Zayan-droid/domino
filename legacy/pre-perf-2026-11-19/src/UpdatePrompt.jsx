import { useRegisterSW } from 'virtual:pwa-register/react';
import fx from './feedback.js';
import { UiIcon, faceArt } from './art.jsx';

/**
 * Two gentle service-worker toasts:
 *   • offlineReady — a one-time "you can play offline now" confirmation the first
 *     time the app finishes precaching.
 *   • needRefresh — when a new version has been deployed and its worker is
 *     waiting, offer a "Refresh" so the app never swaps versions out from under
 *     the player mid-pond.
 * Renders nothing until one fires (and nothing at all in dev, where the SW is off).
 */
export default function UpdatePrompt() {
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    // long sessions still notice a deploy: re-check for a new worker hourly
    onRegisteredSW(_swUrl, reg) {
      if (reg) setInterval(() => reg.update(), 60 * 60 * 1000);
    },
  });

  if (needRefresh) {
    return (
      <div className="update-toast" role="status" aria-live="polite">
        <img className="update-toast__frog" src={faceArt('classic', 'happy')} alt="" draggable="false" />
        <span className="update-toast__text">A fresh pond is ready.</span>
        <button
          type="button"
          className="update-toast__btn"
          onClick={() => { fx.uiTap(); updateServiceWorker(true); }}
        >
          Refresh
        </button>
        <button
          type="button"
          className="update-toast__x"
          aria-label="Dismiss"
          onClick={() => setNeedRefresh(false)}
        >
          <UiIcon name="icons/close" />
        </button>
      </div>
    );
  }

  if (offlineReady) {
    return (
      <div className="update-toast" role="status" aria-live="polite">
        <img className="update-toast__frog" src={faceArt('classic', 'happy')} alt="" draggable="false" />
        <span className="update-toast__text">Ready to play offline.</span>
        <button
          type="button"
          className="update-toast__x"
          aria-label="Dismiss"
          onClick={() => setOfflineReady(false)}
        >
          <UiIcon name="icons/close" />
        </button>
      </div>
    );
  }

  return null;
}
