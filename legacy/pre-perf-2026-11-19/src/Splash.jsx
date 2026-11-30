import { UiIcon } from './art.jsx';
import pondPals from './assets/splash/pond-pals.webp';
import './welcome.css';

/** Welcome stays visible until the player deliberately starts. */
export default function Splash({ onDone }) {
  return (
    <main className="splash splash--welcome" aria-labelledby="welcome-title">
      <header className="welcome__brand">
        <span className="welcome__badge">Little hops. Big adventures.</span>
        <h1 id="welcome-title" className="welcome__logo" aria-label="Domino Path">
          <span className="welcome__domino" aria-hidden="true">Domino</span>
          <span className="welcome__path" aria-hidden="true">Path</span>
        </h1>
      </header>
      <div className="welcome__stage">
        <img className="welcome__pals" src={pondPals}
          alt="Pip and his frog friends leap into an adventure on bright lily pads."
          draggable="false" fetchPriority="high" />
      </div>
      <div className="welcome__actions">
        <p className="welcome__invite">Your next great hop starts here.</p>
        <button className="welcome__play" onClick={onDone} autoFocus>
          <span className="welcome__playmedal" aria-hidden="true"><UiIcon name="icons/play" /></span>
          <span>Let’s play!</span>
          <span className="welcome__arrow" aria-hidden="true">›</span>
        </button>
        <span className="welcome__footnote">Find the path. Join the fun.</span>
      </div>
    </main>
  );
}
