/* The cast: frog species, drawn by one shared rig (art.jsx).
   -----------------------------------------------------------------------------
   Toon Blast's casting rule (ART_DIRECTION.md §4): contrasting body types and
   colour temperatures, one accessory each, every character readable at avatar
   size. Ours are frog species, all original designs.

   A species is DATA, not a drawing:
     skin    5-step gummy ramp — hi · top · mid · shadow · rim. Shadows lean to a
             darker, warmer neighbour hue; highlights to a lighter one. No grey,
             and no ink outline anywhere: the rim IS the edge.
     belly   the lighter throat/belly ramp (hi · mid)
     iris    eye colour; `slit` gives a horizontal pupil
     head    face proportions on the 100-unit board box
     marks   markings painted inside the silhouette
     acc     the one accessory (its colour is the character's clothing accent)

   The equipped species plays every pond, the map, the win screen and the
   tutorial (meta.getSkin; the id is stored as the "skin" for old saves). */

export const SPECIES = [
  {
    id: 'classic', name: 'Pip', species: 'Green tree frog', unlock: 0,
    blurb: 'The hero. Small, quick, always first onto the next pad.',
    skin: { hi: '#E9FF8A', top: '#B6F23A', mid: '#7FD414', shadow: '#3E9A08', rim: '#1F6A0A' },
    belly: { hi: '#FFFBD8', mid: '#F3EE9A' },
    iris: '#F5B800', slit: false,
    head: { rx: 42, ry: 36, cy: 60 }, eye: { r: 19, dx: 22, cy: 29 },
    marks: { kind: 'none' },
    acc: { kind: 'neckerchief', color: '#FF7A1A', color2: '#FFC24A' },
  },
  {
    id: 'lagoon', name: 'Boris', species: 'Bullfrog', unlock: 5,
    blurb: 'Heavy, loud and sure of himself. His croak moves the reeds.',
    skin: { hi: '#D7E59A', top: '#A9BE57', mid: '#7E9336', shadow: '#4E5E1C', rim: '#2E3A10' },
    belly: { hi: '#FFF6DA', mid: '#F2DFA8' },
    iris: '#E2A21B', slit: true,
    head: { rx: 46, ry: 37, cy: 61 }, eye: { r: 16, dx: 25, cy: 31 },
    marks: { kind: 'blotches', color: '#5B6B22' },
    acc: { kind: 'cap', color: '#7A4BD8', color2: '#B48CFF' },
    sac: true,
  },
  {
    id: 'gold', name: 'Indi', species: 'Blue poison dart frog', unlock: 15,
    blurb: 'Slim and fast. Pretty, and she knows it.',
    skin: { hi: '#A9E4FF', top: '#4FB2FF', mid: '#1673E6', shadow: '#0B3FA8', rim: '#06216B' },
    belly: { hi: '#CDEBFF', mid: '#7FB9F2' },
    iris: '#1B1B33', slit: false,
    head: { rx: 38, ry: 34, cy: 61 }, eye: { r: 17, dx: 20, cy: 31 },
    marks: { kind: 'spots', color: '#0A1440' },
    acc: { kind: 'headband', color: '#F02B3C', color2: '#FFFFFF' },
  },
  {
    id: 'coral', name: 'Rosa', species: 'Tomato frog', unlock: 30,
    blurb: 'Round as a berry and twice as sweet.',
    skin: { hi: '#FFC08A', top: '#FF7D45', mid: '#EC4318', shadow: '#B3240B', rim: '#6E1405' },
    belly: { hi: '#FFE7CC', mid: '#FFC59A' },
    iris: '#2B1A10', slit: false,
    head: { rx: 45, ry: 39, cy: 59 }, eye: { r: 16, dx: 21, cy: 30 },
    marks: { kind: 'freckles', color: '#B3240B' },
    acc: { kind: 'flower', color: '#FFD21F', color2: '#FF9F1C' },
  },
  {
    id: 'violet', name: 'Goldie', species: 'Golden mantella', unlock: 60,
    blurb: 'Tiny, bright and impossible to miss.',
    skin: { hi: '#FFF29A', top: '#FFD21F', mid: '#F5A300', shadow: '#C26A00', rim: '#7A3A00' },
    belly: { hi: '#FFF9D6', mid: '#FFE38A' },
    iris: '#1B1206', slit: false,
    head: { rx: 39, ry: 34, cy: 61 }, eye: { r: 17, dx: 20, cy: 31 },
    marks: { kind: 'mask', color: '#3A2206' },
    acc: { kind: 'scarf', color: '#1F8BF0', color2: '#8FD0FF' },
  },
  {
    id: 'midnight', name: 'Spike', species: 'Horned frog', unlock: 120,
    blurb: 'Mostly mouth. Eats first, thinks later.',
    skin: { hi: '#C9F0A8', top: '#7FD36A', mid: '#3FA24A', shadow: '#1F6B33', rim: '#0E3D1E' },
    belly: { hi: '#FFF6D2', mid: '#E9DB9C' },
    iris: '#E6B800', slit: true,
    head: { rx: 46, ry: 38, cy: 60 }, eye: { r: 15, dx: 24, cy: 30 },
    marks: { kind: 'blotches', color: '#7A4A1C' },
    acc: { kind: 'bandana', color: '#2BC46B', color2: '#B6F5CF' },
    horns: true,
  },
  {
    id: 'prism', name: 'Nova', species: 'Glass frog', unlock: 230,
    blurb: 'You can almost see through her. Rarely seen at all.',
    skin: { hi: '#F2FFF4', top: '#C9F7D8', mid: '#93E6B6', shadow: '#4FB487', rim: '#23705A' },
    belly: { hi: '#FFFFFF', mid: '#DFF8EC' },
    iris: '#F2C400', slit: false,
    head: { rx: 40, ry: 35, cy: 61 }, eye: { r: 19, dx: 21, cy: 29 },
    marks: { kind: 'dots', color: '#FFE14A' },
    acc: { kind: 'scarf', color: '#3B2FA8', color2: '#FFE14A', stars: true },
  },
];

export function speciesById(id) {
  return SPECIES.find((s) => s.id === id) || SPECIES[0];
}

/** CSS custom properties for pieces still coloured by var() (drum paws, the
    Second Chance hands, confetti): the equipped species sets them on <html>. */
export function speciesVars(sp) {
  return {
    '--frog-top': sp.skin.top,
    '--frog': sp.skin.mid,
    '--frog-shadow': sp.skin.shadow,
    '--frog-dark': sp.skin.shadow,
    '--frog-ink': sp.skin.rim,
    '--frog-belly': sp.belly.mid,
  };
}
