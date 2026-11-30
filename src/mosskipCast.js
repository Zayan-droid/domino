// Stable IDs preserve existing purchases and equipped saves.
export const MOSSKIP_IDS = ['classic', 'lagoon', 'gold', 'coral', 'violet', 'midnight', 'prism'];
export const MOSSKIP_FRAMES = [
  'idle', 'look-n', 'look-ne', 'look-e', 'look-se',
  'look-s', 'look-sw', 'look-w', 'look-nw', 'blink-half',
  'blink', 'happy', 'worried', 'cheer', 'shield',
  'drum-a', 'drum-b', 'crouch', 'hop-air', 'hero',
  'pose-leap', 'pose-cheer', ...Array.from({ length: 8 }, (_, i) => `hop-${i}`),
];
