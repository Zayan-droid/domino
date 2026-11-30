import { useEffect, useState } from 'react';
import {
  loadProducts, buy, restore, isAdFree, subscribe, yearlySaving, manageUrl, storeMode,
} from './purchases.js';
import { CandyBanner } from './WinBanner.jsx';
import { UiIcon } from './art.jsx';
import { onBack } from './backButton.js';
import { track } from './analytics.js';
import fx from './feedback.js';

/* The no-ads offer (MONETISATION_PLAN.md §5). Opened from Home's settings
   ("No ads") and, once a day, in the place of a session's third interstitial
   (Game.jsx). Prices are always the store's own; the only saving shown is the
   yearly plan's against twelve real months, and the renewal terms sit right
   under the button, as Google Play requires. Never a crossed-out "original"
   price (plan §12). A sheet over whatever screen opened it. */

export default function Paywall({ source = 'settings', onClose }) {
  const [products, setProducts] = useState(null);   // null while loading
  const [pick, setPick] = useState('year');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [vip, setVip] = useState(isAdFree);

  useEffect(() => {
    track('paywall_view', { source });
    let live = true;
    loadProducts().then((p) => { if (live) setProducts(p); }).catch(() => { if (live) setProducts([]); });
    const off = subscribe(() => setVip(isAdFree()));
    return () => { live = false; off(); };
  }, [source]);

  function close() {
    fx.uiTap();
    onClose?.();
  }
  useEffect(() => onBack(() => { close(); return true; }));

  const chosen = products?.find((p) => p.period === pick) || products?.[products.length - 1] || null;
  const saving = products ? yearlySaving(products) : null;

  async function subscribeNow() {
    if (!chosen || busy) return;
    fx.uiTap();
    setBusy(true);
    setNote(null);
    const r = await buy(chosen);
    setBusy(false);
    if (r === 'bought') fx.life();
    else if (r === 'pending') setNote('Your purchase is waiting on Google Play. The ads go as soon as it is confirmed.');
    else if (r === 'failed' || r === 'unavailable') setNote('That didn’t go through, and nothing was charged. Please try again.');
  }

  async function restoreNow() {
    if (busy) return;
    fx.uiTap();
    setBusy(true);
    setNote(null);
    const r = await restore();
    setBusy(false);
    if (r === 'restored') { fx.life(); setNote('Welcome back! You’re ad-free again.'); }
    else if (r === 'nothing') setNote('No subscription was found on this Google account.');
    else setNote('Couldn’t reach Google Play. Try again when you’re online.');
  }

  return (
    <div className="sheet paywall" role="dialog" aria-label="No ads">
      <div className="sheet__inner">
        <CandyBanner rows={vip ? ['Ad-free'] : ['No ads']} size="dialog" />

        {vip ? (
          <>
            <p className="paywall__thanks">Thank you for supporting Domino Path. No ads before your ponds, and a gift of one of each power-up waits on Home every day.</p>
            <div className="sheet__actions">
              <button className="btn btn--primary" onClick={close}>Back to the pond</button>
              <a className="btn btn--ghost" href={manageUrl()} target="_blank" rel="noreferrer">Manage subscription</a>
            </div>
          </>
        ) : (
          <>
            <ul className="paywall__perks">
              <li><UiIcon name="icons/check" className="line__icon" /> No ads before your ponds</li>
              <li><UiIcon name="icons/gift" className="line__icon" /> One of each power-up, every day</li>
              <li><UiIcon name="icons/check" className="line__icon" /> Videos for extra power-ups stay, only if you want them</li>
            </ul>

            {products === null ? (
              <p className="paywall__status">Loading prices…</p>
            ) : products.length === 0 ? (
              <p className="paywall__status">Prices couldn’t load. Check your connection and try again.</p>
            ) : (
              <div className="paywall__plans" role="radiogroup" aria-label="Plans">
                {products.map((p) => (
                  <button
                    key={p.id}
                    role="radio"
                    aria-checked={p.period === chosen?.period}
                    className={`paywall__plan${p.period === chosen?.period ? ' paywall__plan--on' : ''}`}
                    onClick={() => { fx.uiTap(); setPick(p.period); }}
                  >
                    {p.period === 'year' && saving && <span className="paywall__save">Save {saving}%</span>}
                    <span className="paywall__label">{p.label}</span>
                    <b className="paywall__price">{p.priceString}</b>
                    <span className="paywall__per">a {p.period}</span>
                  </button>
                ))}
              </div>
            )}

            <button className="btn btn--primary paywall__buy" disabled={!chosen || busy} onClick={subscribeNow}>
              {busy ? 'One moment…' : 'Subscribe'}
            </button>
            <p className="paywall__terms">
              {chosen ? `${chosen.priceString} a ${chosen.period}, renewing automatically until you cancel. ` : 'Renews automatically until you cancel. '}
              Cancel any time in Google Play, under Payments &amp; subscriptions. Payment is charged to your Google Play account.
            </p>
            {storeMode() === 'pretend' && (
              <p className="paywall__test">Test store (developer mode): nothing is charged.</p>
            )}
            {note && <p className="paywall__note" role="status">{note}</p>}
            <div className="sheet__actions">
              <button className="btn btn--ghost" disabled={busy} onClick={restoreNow}>Restore purchases</button>
              <button className="btn btn--ghost" onClick={close}>Not now</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
