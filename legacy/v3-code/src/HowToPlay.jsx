import { useState, useEffect } from 'react';
import { Lilypad, XMark } from './art.jsx';
import Board from './Board.jsx';
import Rich from './Rich.jsx';
import useRuleDemo from './useRuleDemo.jsx';
import { SLIDES } from './tutorialData.js';
import fx from './feedback.js';

/* The three rules, on a screen of their own behind the ❔ in the game bar.

   They used to sit as a permanent card strip above the board, which cost about
   a fifth of the pond's height on every single pond to say something the player
   stops needing after the first few. Now the board gets that height and the
   rules are one tap away.

   Each rule is still a button: tapping one opens a popup that PLAYS the rule,
   reusing the same guiding-hand demo as the tutorial slide for that rule. */

const P = 'pad';  // a lilypad
const X = 'x';    // water the frog can't use (a memory mark)

// Each card maps to the tutorial slide that demonstrates the same rule.
const RULES = [
  {
    title: 'One hop per patch',
    text: 'Two touching pads, at most.',
    tint: 0,
    slide: 0,
    grid: [
      [P, P, X],
      [X, X, X],
      [X, X, X],
    ],
  },
  {
    title: 'One route',
    text: 'Every hop connects.',
    tint: 3,
    slide: 1,
    grid: [
      [P, P, X],
      [X, P, X],
      [X, P, P],
    ],
  },
  {
    title: 'No 2×2 block',
    text: 'A square sinks.',
    tint: 5,
    slide: 2,
    forbid: [[0, 0], [0, 1], [1, 0], [1, 1]], // the illegal square, struck out
    grid: [
      [P, P, X],
      [P, P, X],
      [X, X, X],
    ],
  },
];

function MiniGrid({ rule }) {
  const forbid = new Set((rule.forbid || []).map(([r, c]) => `${r},${c}`));
  return (
    <div className={`minigrid tint-${rule.tint}`}>
      {rule.grid.map((row, r) =>
        row.map((cell, c) => (
          <div
            key={`${r},${c}`}
            className={`mini-cell ${cell === P ? 'mini-cell--pad' : ''} ${
              forbid.has(`${r},${c}`) ? 'mini-cell--bad' : ''
            }`}
          >
            {cell === P && <Lilypad className="mini-art" />}
            {cell === X && <XMark className="mini-x" />}
          </div>
        )),
      )}
      {rule.forbid && (
        <svg className="mini-forbid" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="38" fill="none" stroke="#e2603f" strokeWidth="9" />
          <line x1="24" y1="24" x2="76" y2="76" stroke="#e2603f" strokeWidth="9" strokeLinecap="round" />
        </svg>
      )}
    </div>
  );
}

/* The popup: the rule played out on a small board, on a loop, until the player
   has seen enough and closes it. Mounted only while open, so the demo's timers
   exist only for as long as it's on screen. */
export function RulePopup({ slide, onClose }) {
  const { board, report, ripple, overlay } = useRuleDemo(slide);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="ruledlg" role="dialog" aria-modal="true" aria-label={slide.title} onClick={onClose}>
      {/* stop clicks inside the card from reaching the dismiss-on-backdrop handler */}
      <div className="ruledlg__inner" onClick={(e) => e.stopPropagation()}>
        <button className="ruledlg__close" onClick={onClose} aria-label="Close">
          <span aria-hidden="true">✕</span>
        </button>

        <div className="ruledlg__eyebrow">{slide.eyebrow}</div>
        <h2 className="ruledlg__title">{slide.title}</h2>

        <div className="ruledlg__board">
          <Board
            level={slide.board}
            board={board}
            report={report}
            interactive={false}
            ripple={ripple}
            overlay={overlay}
          />
        </div>

        {slide.lines.map((p, i) => (
          <p className="ruledlg__line" key={i}><Rich text={p} /></p>
        ))}

        <button className="btn btn--primary ruledlg__done" onClick={onClose}>Got it</button>
      </div>
    </div>
  );
}

export default function HowToPlay({ onClose, onTutorial }) {
  const [open, setOpen] = useState(null); // index into SLIDES, or null

  // Escape closes the screen — unless a rule is playing, in which case that
  // popup's own handler takes the key and only the popup closes.
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && open === null) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  function show(rule) {
    fx.uiTap();
    setOpen(rule.slide);
  }

  function closeRule() {
    fx.uiTap();
    setOpen(null);
  }

  return (
    <>
      <div
        className="howto"
        role="dialog"
        aria-modal="true"
        aria-label="How to play"
        onClick={() => { fx.uiTap(); onClose(); }}
      >
        {/* stop clicks inside the card from reaching the dismiss-on-backdrop handler */}
        <div className="howto__inner" onClick={(e) => e.stopPropagation()}>
          {/* same close affordance as the rule popup, so it reads the same way */}
          <button
            className="ruledlg__close"
            onClick={() => { fx.uiTap(); onClose(); }}
            aria-label="Close"
          >
            <span aria-hidden="true">✕</span>
          </button>

          <div className="howto__eyebrow">How to play</div>
          <h2 className="howto__title">The three rules</h2>
          <p className="howto__lede">
            Lay a route of lilypads the frog can follow to the flower.
            Tap a rule to watch it played out.
          </p>

          <div className="howto__list" role="group" aria-label="The three rules">
            {RULES.map((rule) => (
              <button
                type="button"
                className="rulecard"
                key={rule.title}
                onClick={() => show(rule)}
                aria-label={`${rule.title}. ${rule.text} Tap to see it played out.`}
              >
                <MiniGrid rule={rule} />
                <div className="rulecard__text">
                  <b>{rule.title}</b>
                  <span>{rule.text}</span>
                </div>
                <span className="rulecard__go" aria-hidden="true">›</span>
              </button>
            ))}
          </div>

          {onTutorial && (
            <button
              className="btn btn--ghost howto__more"
              onClick={() => { fx.uiTap(); onTutorial(); }}
            >
              See the full walkthrough
            </button>
          )}
        </div>
      </div>

      {/* a sibling, not a child: nested inside the backdrop above, every click in
          the popup would bubble into that dismiss handler and shut this screen */}
      {open !== null && <RulePopup slide={SLIDES[open]} onClose={closeRule} />}
    </>
  );
}
