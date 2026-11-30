import atlas from './assets/board-mosskip/goal-concepts.png';
import './goal-assets.css';

export const GOAL_ASSETS = ['Leaf Lantern', 'Dew Pearl', 'Moonstone', 'Star Seed'];
// Every pond leads to the Dew Pearl, the crystal ball (Zayan, 2026-11-26): the
// game, the tutorial and the rule demos. The other three stay for the testers.
export const GOAL = 1;

// The atlas does not sit its art in the middle of each 100×100 frame, and the
// awake column sits it ~10 units further left than the sleeping one, so the goal
// jumped sideways when the route reached it. Each frame is now framed on its own
// art: the centre of its largest opaque shape (sparkles left out), measured off
// the alpha, as [sleeping, awake]. One y per goal, so waking never moves it.
const CENTRES = [
  [[54.5, 58.9], [144.9, 58.9]],
  [[54.3, 153.7], [144.0, 153.7]],
  [[54.7, 245.0], [143.7, 245.0]],
  [[54.8, 338.4], [144.8, 338.4]],
];
// the awake Star Seed's sparkles run 6 units up into the frame above
const REACH = { '3,1': 6 };
const reach = (v, s) => REACH[`${v},${s}`] ?? 0;

export function GoalAsset({ variant = 0, open = false, className = '' }) {
  const s = open ? 1 : 0;
  const [cx, cy] = CENTRES[variant][s];
  // A window centred on the art runs over into the next frame: clip to its own,
  // giving up what the frame below reaches into.
  const fx = s * 100, fy = variant * 100 - reach(variant, s), fh = (variant + 1) * 100 - reach(variant + 1, s) - fy;
  return <svg className={`goal-asset ${className}`} style={{ overflow: 'hidden' }} viewBox={`${cx - 50} ${cy - 50} 100 100`}
    data-goal={GOAL_ASSETS[variant]} data-state={open ? 'awake' : 'sleeping'} aria-hidden="true">
    <svg x={fx} y={fy} width="100" height={fh} viewBox={`${fx} ${fy} 100 ${fh}`}>
      <image href={atlas} width="200" height="400" preserveAspectRatio="none" />
    </svg>
  </svg>;
}

export function GoalAssetTest({ variant, onVariant, preview, onPreview }) {
  const modes = ['auto', 'before', 'after'];
  return <div className="goal-test" role="group" aria-label="Test goal assets">
    <button type="button" onClick={() => onVariant((variant + 1) % GOAL_ASSETS.length)}
      title="Cycle through the four goal designs">
      Test flower <span aria-hidden="true">↻</span>
    </button>
    <span className="goal-test__name" aria-live="polite">{variant + 1}/4 · {GOAL_ASSETS[variant]}</span>
    <button type="button" aria-label={`Goal preview: ${preview}. Change preview state`}
      onClick={() => onPreview(modes[(modes.indexOf(preview) + 1) % modes.length])}>
      {preview === 'auto' ? 'Auto' : preview === 'before' ? 'Before' : 'After'}
    </button>
  </div>;
}
