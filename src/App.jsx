import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { NATIVE } from './native.js';
import Game from './Game.jsx';
import Tutorial from './Tutorial.jsx';
import Splash from './Splash.jsx';
import Home, { warmHome } from './Home.jsx';
import Roadmap from './Roadmap.jsx';
import Stats from './Stats.jsx';
import League from './League.jsx';
import Customize from './Customize.jsx';
import { loadProgress, clearJustSolved, frontier } from './progress.js';
import { applyCosmetics, WARDROBE_OPEN } from './cosmetics.js';
import { playtestAt } from './playtest.js';
import { DEV_MODE, DEV_SWITCHED } from './devmode.js';
import fx from './feedback.js';
import UpdatePrompt from './UpdatePrompt.jsx';
import HouseAdHost from './HouseAd.jsx';
import { onBack, installBackButton } from './backButton.js';
import './styles.css';

const SEEN_TUT = 'dominopath.tutorialseen.v1';

/* The service worker is the web build's offline copy. The APK already carries
   every file, so it registers none: a worker there would copy ~9 MB into Cache
   Storage on first launch, on the same thread that is starting the game, and
   wait for web deploys the app never receives. (NATIVE: native.js) */

/* The lab (LabGame.jsx): a rules prototype, not part of the game. It opens only
   with ?lab=1 in the address, in developer mode (devmode.js), and is loaded only then. */
const LabGame = lazy(() => import('./LabGame.jsx'));
const LAB = DEV_MODE && (() => {
  try { return new URLSearchParams(window.location.search).get('lab') === '1'; } catch { return false; }
})();
/* The LITS lab (LitsGame.jsx): the LITS logic puzzle, whole, as a prototype.
   Opens only with ?lab=lits, in developer mode, and is loaded only then. */
const LitsGame = lazy(() => import('./LitsGame.jsx'));
const LITS = DEV_MODE && (() => {
  try { return new URLSearchParams(window.location.search).get('lab') === 'lits'; } catch { return false; }
})();

function seenTutorial() {
  try { return localStorage.getItem(SEEN_TUT) === '1'; } catch { return false; }
}

export default function App() {
  // Every launch opens on the splash and waits for a tap; a first visit's tap
  // starts the tutorial, a returning player's goes home (leaveSplash)
  // (and, while UNLOCK_ALL, home -> map: the testers' chart of every pond).
  // Switching developer mode reloads the app; that reload goes straight home.
  const [screen, setScreen] = useState(() => seenTutorial() && DEV_SWITCHED ? 'home' : 'splash');
  const [level, setLevel] = useState(() => loadProgress().last);
  const [daily, setDaily] = useState(false);
  const [playtest, setPlaytest] = useState(false);

  // Browsers only allow audio to start inside a user gesture — arm the audio
  // context on the very first pointer/key so the pond is ready to sing. Also
  // equip the saved skin up front.
  useEffect(() => {
    applyCosmetics();
    // Home's painting decodes while the welcome screen is up (Home.jsx warmHome)
    const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 300));
    idle(warmHome, { timeout: 1500 });
    const arm = () => fx.unlock();
    window.addEventListener('pointerdown', arm, { once: true });
    window.addEventListener('keydown', arm, { once: true });
    return () => {
      window.removeEventListener('pointerdown', arm);
      window.removeEventListener('keydown', arm);
    };
  }, []);

  /* Where the walkthrough hands the player back to. A FIRST run goes straight
     into Pond 1, the way Toon Blast drops a new player straight into Level 1.
     Someone who opened the walkthrough again from the menu wanted the menu,
     and gets it back. */
  const [tutBack, setTutBack] = useState('pond1');

  /* Android's back button (backButton.js): a side screen goes home, a replayed
     walkthrough goes back where it came from. The pond handles its own (Game),
     and Home / the welcome screen leave it to the app. */
  const nav = useRef(null);
  nav.current = { screen, tutBack };
  useEffect(() => {
    installBackButton();
    return onBack(() => {
      const { screen: s, tutBack: from } = nav.current;
      if (s === 'map' || s === 'stats' || s === 'league' || s === 'customize') {
        fx.uiTap();
        setScreen('home');
        return true;
      }
      if (s === 'tutorial' && from !== 'pond1') { setScreen(from); return true; }
      return false;
    });
  }, []);

  function leaveSplash() {
    if (seenTutorial()) { setScreen('home'); return; }
    setTutBack('pond1');
    setScreen('tutorial');
  }

  function replayTutorial(from) {
    setFromTut(false);
    setTutBack(from);
    setScreen('tutorial');
  }

  // Pond 1 straight out of a first run says the tutorial was passed (Game).
  const [fromTut, setFromTut] = useState(false);

  function finishTutorial() {
    try { localStorage.setItem(SEEN_TUT, '1'); } catch { /* private mode */ }
    if (tutBack === 'pond1') {
      clearJustSolved();
      setDaily(false);
      setLevel(0);
      setFromTut(true);
      setScreen('game');
      return;
    }
    setScreen(tutBack); // 'home', or 'game' — back to the pond already in play
  }

  /* Anything that leaves home spends the "just solved" signal, so the pad
     that was cleared blooms exactly once — on the walk back from the pond, not
     again every time the player dips into Stats and returns. */
  function leaveMap(next) {
    clearJustSolved();
    setScreen(next);
  }

  // where the pond's back button goes: the map if it was opened from there
  const [gameBack, setGameBack] = useState('home');

  function openLevel(i, from = 'home') {
    clearJustSolved();
    setDaily(false);
    setPlaytest(false);
    setLevel(i);
    setGameBack(from);
    setScreen('game');
  }

  /* testers only: the playtest ponds (playtest.js), resumed where they were left */
  function openPlaytest(set) {
    clearJustSolved();
    setDaily(false);
    setPlaytest(set);
    setLevel(playtestAt(set));
    setGameBack('home');
    setScreen('game');
  }

  function openDaily() {
    clearJustSolved();
    setDaily(true);
    setPlaytest(false);
    // the Daily's board comes from the date (ladder.js dailyLevel); the index only
    // places it on the ladder for the pond-number gates (coach lines and so on)
    setLevel(frontier(Infinity, loadProgress()));
    setGameBack('home');
    setScreen('game');
  }

  if (LITS) {
    return (
      <div className="app app--game app--lab app--lits">
        <Suspense fallback={null}>
          <LitsGame onExit={() => { window.location.href = window.location.pathname; }} />
        </Suspense>
      </div>
    );
  }

  if (LAB) {
    return (
      <div className="app app--game app--lab">
        <Suspense fallback={null}>
          <LabGame onExit={() => { window.location.href = window.location.pathname; }} />
        </Suspense>
      </div>
    );
  }

  return (
    <div className={`app app--${screen}`}>
      {screen === 'splash' && <Splash onDone={leaveSplash} />}

      {screen === 'tutorial' && (
        <Tutorial onDone={finishTutorial} firstRun={tutBack === 'pond1'} returnLabel={tutBack === 'game' ? 'Back to my pond' : 'Back home'} />
      )}

      {screen === 'home' && (
        <Home
          onPlay={openLevel}
          onDaily={openDaily}
          onMap={() => leaveMap('map')}
          onPlaytest={() => openPlaytest('check')}
          onV4Test={() => openPlaytest('v4')}
          onHardest={() => openPlaytest('hardest')}
          onTen={() => openPlaytest('ten')}
          onStats={() => leaveMap('stats')}
          onLeague={() => leaveMap('league')}
          onCustomize={() => { if (WARDROBE_OPEN) leaveMap('customize'); }}
          onTutorial={() => { clearJustSolved(); replayTutorial('home'); }}
        />
      )}

      {screen === 'map' && (
        <Roadmap
          onPlay={(i) => openLevel(i, 'map')}
          onBack={() => setScreen('home')}
        />
      )}

      {screen === 'stats' && <Stats onBack={() => setScreen('home')} />}

      {screen === 'league' && (
        <League
          onBack={() => setScreen('home')}
          furthest={frontier(Infinity, loadProgress())}
        />
      )}

      {screen === 'customize' && WARDROBE_OPEN && <Customize onBack={() => setScreen('home')} />}

      {screen === 'game' && (
        <Game
          startLevel={level}
          daily={daily}
          playtest={playtest}
          fromTutorial={fromTut}
          onExit={() => { setFromTut(false); setScreen(gameBack); }}
          onTutorial={() => replayTutorial('game')}
        />
      )}

      {!NATIVE && <UpdatePrompt />}

      {/* the house ad (ads.js), above every screen, for whichever one asked */}
      <HouseAdHost />
    </div>
  );
}
