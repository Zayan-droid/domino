import classic from './assets/lily/pad-shadow.webp';
import leaf from './assets/lily/pad-veined.png';
import dew from './assets/lily/pad-dew.png';
import golden from './assets/lily/pad-golden.png';
import './goal-assets.css';

export const PAD_ASSETS = [
  { name: 'Classic Lime', src: classic },
  { name: 'Fresh Leaf', src: leaf },
  { name: 'Dew Pad', src: dew },
  { name: 'Golden Pad', src: golden },
];

export function PadAssetTest({ variant, onVariant }) {
  const selected = PAD_ASSETS[variant];
  return <div className="goal-test pad-test" role="group" aria-label="Test lily pad assets">
    <button type="button" onClick={() => onVariant((variant + 1) % PAD_ASSETS.length)}
      title="Cycle through the four lily pad designs">Test pads <span aria-hidden="true">↻</span></button>
    <img className="pad-test__preview" src={selected.src} alt="" aria-hidden="true" />
    <span className="goal-test__name" aria-live="polite">{variant + 1}/{PAD_ASSETS.length} · {selected.name}</span>
  </div>;
}
