import { useEffect, useRef, useState } from 'react';
import { SKINS, milestoneReached, applyCosmetics } from './cosmetics.js';
import { getSkin, setSkin, getCoins, ownsFrog, buyFrog } from './meta.js';
import { loadProgress } from './progress.js';
import { BackGlyph, UiIcon, heroArt, mosskipStyle } from './art.jsx';
import { CandyBanner } from './WinBanner.jsx';
import fx from './feedback.js';

/** Wardrobe — one frog at a time, head to toe, with ‹ › (or a swipe, or the
 *  arrow keys) to walk the cast, and ONE button under it: Equip for a frog you
 *  own, Unlock for one you don't. Unlock buys the frog with coins, and only once
 *  its milestone pond is crossed (cosmetics.js). Sound and haptics live in the
 *  Home settings popover and the pause menu, not here. */
export default function Customize({ onBack }) {
  const solved = loadProgress().done.length;
  const [skin, setSkinState] = useState(getSkin);
  const [at, setAt] = useState(() => Math.max(0, SKINS.findIndex((s) => s.id === getSkin())));
  const [coins, setCoins] = useState(getCoins);
  const [justBought, setJustBought] = useState(null);
  const swipe = useRef(null);

  const sk = SKINS[at];
  const owned = ownsFrog(sk.id);
  const equipped = sk.id === skin;
  const reached = milestoneReached(sk, solved);
  const afford = coins >= sk.price;

  function step(d) {
    fx.uiTap();
    setAt((i) => (i + d + SKINS.length) % SKINS.length);
  }
  /* Each frog is a ~350 KB painting. The ones either side of the frog on show
     are decoded ahead, so a swipe lands on a finished picture instead of a
     blank stage that fills in a beat later. */
  const warm = useRef(new Map());
  useEffect(() => {
    for (const d of [1, -1]) {
      const id = SKINS[(at + d + SKINS.length) % SKINS.length].id;
      if (warm.current.has(id)) continue;
      const img = new Image();
      img.decoding = 'async';
      img.src = heroArt(id);
      img.decode?.().catch(() => {});
      warm.current.set(id, img);
    }
  }, [at]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'ArrowRight') step(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function equip() {
    setSkin(sk.id);
    setSkinState(sk.id);
    applyCosmetics();
    fx.uiTap();
  }
  function unlock() {
    const left = buyFrog(sk.id, sk.price);
    if (left === null) { fx.error(); return; }
    setCoins(left);
    setJustBought(sk.id);
    fx.powerup();
  }

  // the one line over the button, only when there is something to say
  const need = owned ? null
    : !reached ? `Cross ${sk.unlock} ponds first. ${solved} so far.`
    : !afford ? `You need ${sk.price - coins} more coins.`
    : null;

  return (
    <div className="screen wardrobe">
      <header className="screen__head">
        <button className="screen__back" onClick={() => { fx.uiTap(); onBack(); }} aria-label="Back home"><BackGlyph /></button>
        <span className="screen__title">Customize</span>
      </header>

      <div className="wardrobe__body">
        <p className="wardrobe__eyebrow">Meet your pond pals</p>
        <div className="wardrobe__purse" aria-label={`${coins} coins`}>
          <UiIcon name="icons/coin" /><b>{coins}</b>
        </div>

        <div
          className="wardrobe__stage"
          onPointerDown={(e) => { swipe.current = e.clientX; }}
          onPointerUp={(e) => {
            const dx = swipe.current === null ? 0 : e.clientX - swipe.current;
            swipe.current = null;
            if (Math.abs(dx) > 48) step(dx < 0 ? 1 : -1);
          }}
        >
          <button className="wardrobe__nav wardrobe__nav--prev" onClick={() => step(-1)} aria-label="Previous Mosskip">
            <BackGlyph />
          </button>
          {/* the bought frog's gold halo, under the frog (toon.css .wardrobe__flare) */}
          {justBought === sk.id && (
            <img key={`flare-${sk.id}`} className="wardrobe__flare" src={heroArt(sk.id)} style={mosskipStyle(sk.id)} alt="" aria-hidden="true" draggable="false" />
          )}
          <img
            key={sk.id}
            className={`wardrobe__frog${justBought === sk.id ? ' wardrobe__frog--new' : ''}`}
            src={heroArt(sk.id)} style={mosskipStyle(sk.id)}
            alt={`${sk.name}, ${sk.species}`}
            draggable="false"
          />
          {!owned && <span className="wardrobe__lock" aria-hidden="true"><UiIcon name="icons/lock" /></span>}
          {equipped && <span className="wardrobe__on" aria-hidden="true"><UiIcon name="icons/check" /></span>}
          <button className="wardrobe__nav wardrobe__nav--next" onClick={() => step(1)} aria-label="Next Mosskip">
            <BackGlyph />
          </button>
        </div>

        <div className="wardrobe__info" key={sk.id}>
          <CandyBanner rows={[sk.name]} size="dialog" />
          <p className="wardrobe__species">{sk.species}</p>
          <p className="wardrobe__blurb">{sk.blurb}</p>
        </div>

        <div className="wardrobe__dots" aria-label={`Mosskip ${at + 1} of ${SKINS.length}`}>
          {SKINS.map((s, i) => (
            <span key={s.id} className={`wardrobe__dot${i === at ? ' wardrobe__dot--on' : ''}`} />
          ))}
        </div>

        <p className="wardrobe__need" aria-live="polite">{need}</p>

        {owned ? (
          <button className="btn btn--primary btn--hero wardrobe__btn" onClick={equip} disabled={equipped}>
            {equipped ? 'Equipped' : 'Equip'}
          </button>
        ) : (
          <button className="btn btn--buy btn--hero wardrobe__btn" onClick={unlock} disabled={!reached || !afford}>
            Unlock <UiIcon name="icons/coin" className="btn__icon wardrobe__coin" />{sk.price}
          </button>
        )}
      </div>
    </div>
  );
}
