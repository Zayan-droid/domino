import { useEffect, useState } from 'react';
import { subscribeHouse } from './ads.js';
import { Frog, UiIcon } from './art.jsx';
import { onBack } from './backButton.js';
import fx from './feedback.js';

/* The house ad: the game's own promo, standing in for a network ad wherever
   there is none (ads.js: the web build, and developer mode's "house" switch).
   It was the placeholder modal in Game.jsx; it lives here now so any screen can
   ask for an ad (the League's ×2, Home's restores) and so the game never knows
   which kind it got.

   A rewarded one counts down, then pays; skipping before that pays nothing. An
   interstitial (testers only) can be closed after a short count. Mounted once,
   in App.jsx, above every screen. */

const REWARD_SECONDS = 5;
const INTER_SECONDS = 3;

export default function HouseAdHost() {
  const [req, setReq] = useState(null);
  useEffect(() => subscribeHouse(setReq), []);
  return req ? <HouseAd key={req.id} req={req} /> : null;
}

function HouseAd({ req }) {
  const rewarded = req.kind === 'rewarded';
  const total = rewarded ? REWARD_SECONDS : INTER_SECONDS;
  const [left, setLeft] = useState(total);

  useEffect(() => {
    if (left <= 0) return undefined;
    const t = setTimeout(() => setLeft((n) => Math.max(0, n - 1)), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const finish = (result) => { fx.uiTap(); req.done(result); };
  const skip = () => finish(rewarded ? 'dismissed' : 'closed');
  const claim = () => finish(rewarded ? 'rewarded' : 'closed');

  // Android's back button: a skip while it counts, the reward once it is ready
  useEffect(() => onBack(() => { if (left > 0) { if (rewarded) skip(); } else claim(); return true; }), [left]);

  return (
    <div className="admodal" role="dialog" aria-label="Advertisement">
      <div className="admodal__inner">
        <div className="admodal__bar">
          <span className="admodal__tag">Ad</span>
          <span className={`admodal__count${left === 0 ? ' admodal__count--ready' : ''}`}>
            {rewarded
              ? (left > 0 ? `Reward in ${left}s` : 'Reward ready')
              : (left > 0 ? `Closes in ${left}s` : 'Ad over')}
          </span>
          {(rewarded ? left > 0 : left === 0) && (
            <button className="admodal__x" onClick={rewarded ? skip : claim} aria-label="Close ad"><UiIcon name="icons/close" className="uiicon" /></button>
          )}
        </div>
        <div className="admodal__stage">
          <div className="admodal__frog"><Frog className="cell__art" mood="happy" /></div>
          <div className="admodal__promo">
            <b>Domino Path</b>
            <span>Endless ponds of cozy logic. Keep on hopping!</span>
          </div>
          <div className="admodal__progress" aria-hidden="true">
            <i style={{ transform: `scaleX(${(total - left) / total})` }} />
          </div>
        </div>
        {rewarded && (left > 0 ? (
          <button className="btn btn--ghost" onClick={skip}>Skip, no reward</button>
        ) : (
          <button className="btn btn--primary" onClick={claim}>{req.label} →</button>
        ))}
        {!rewarded && left === 0 && (
          <button className="btn btn--primary" onClick={claim}>Continue →</button>
        )}
      </div>
    </div>
  );
}
