/* The cast: seven Mosskip companions, using the original frog save IDs.
   -----------------------------------------------------------------------------
   Toon Blast's casting rule (ART_DIRECTION.md §4): contrasting body types and
   colour temperatures, readable at avatar size. Ours are Mosskip companions, all
   original designs.

   Each companion has 30 painted frames (2026-11-26), exported from
   tools/cast/mosskip-cast-v2 by tools/cast/export-mosskip-cast.mjs into
   src/assets/mosskip-cast/<id>/ and looked up in art.jsx. The
   skin and belly ramps colour the few pieces still painted by var() (the Second
   Chance hands, confetti), and the rest is kept for the old repaint path.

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
    id: 'classic', name: 'Pip', species: 'Leaf-crowned Mosskip', unlock: 0,
    blurb: 'A little leaf, a big smile, and a cozy seat by the pond.',
    skin: { hi: '#9BF7D7', top: '#53DCB5', mid: '#29BD98', shadow: '#148B76', rim: '#086453' },
    belly: { hi: '#FFFBD8', mid: '#F3EE9A' },
    iris: '#F5B800', slit: false,
    head: { rx: 42, ry: 36, cy: 60 }, eye: { r: 19, dx: 22, cy: 29 },
    marks: { kind: 'none' },
    acc: { kind: 'neckerchief', color: '#FF7A1A', color2: '#FFC24A' },
  },
  {
    id: 'lagoon', name: 'Boris', species: 'Meadow Mosskip', unlock: 5,
    blurb: 'A big-hearted companion with a soft spot for adventure.',
    skin: { hi: '#D7E59A', top: '#A9BE57', mid: '#7E9336', shadow: '#4E5E1C', rim: '#2E3A10' },
    belly: { hi: '#FFF6DA', mid: '#F2DFA8' },
    iris: '#E2A21B', slit: true,
    head: { rx: 46, ry: 37, cy: 61 }, eye: { r: 16, dx: 25, cy: 31 },
    marks: { kind: 'blotches', color: '#5B6B22' },
    acc: { kind: 'cap', color: '#7A4BD8', color2: '#B48CFF' },
    sac: true,
  },
  {
    id: 'gold', name: 'Indi', species: 'Blue Mosskip', unlock: 15,
    blurb: 'Slim and fast. Pretty, and she knows it.',
    skin: { hi: '#A9E4FF', top: '#4FB2FF', mid: '#1673E6', shadow: '#0B3FA8', rim: '#06216B' },
    belly: { hi: '#CDEBFF', mid: '#7FB9F2' },
    iris: '#1B1B33', slit: false,
    head: { rx: 38, ry: 34, cy: 61 }, eye: { r: 17, dx: 20, cy: 31 },
    marks: { kind: 'spots', color: '#0A1440' },
    acc: { kind: 'headband', color: '#F02B3C', color2: '#FFFFFF' },
  },
  {
    id: 'coral', name: 'Rosa', species: 'Coral Mosskip', unlock: 30,
    blurb: 'Round as a berry and twice as sweet.',
    skin: { hi: '#FFC08A', top: '#FF7D45', mid: '#EC4318', shadow: '#B3240B', rim: '#6E1405' },
    belly: { hi: '#FFE7CC', mid: '#FFC59A' },
    iris: '#2B1A10', slit: false,
    head: { rx: 45, ry: 39, cy: 59 }, eye: { r: 16, dx: 21, cy: 30 },
    marks: { kind: 'freckles', color: '#B3240B' },
    acc: { kind: 'flower', color: '#FFD21F', color2: '#FF9F1C' },
  },
  {
    id: 'violet', name: 'Goldie', species: 'Golden Mosskip', unlock: 60,
    blurb: 'Tiny, bright and impossible to miss.',
    skin: { hi: '#FFF29A', top: '#FFD21F', mid: '#F5A300', shadow: '#C26A00', rim: '#7A3A00' },
    belly: { hi: '#FFF9D6', mid: '#FFE38A' },
    iris: '#1B1206', slit: false,
    head: { rx: 39, ry: 34, cy: 61 }, eye: { r: 17, dx: 20, cy: 31 },
    marks: { kind: 'mask', color: '#3A2206' },
    acc: { kind: 'scarf', color: '#1F8BF0', color2: '#8FD0FF' },
  },
  {
    id: 'midnight', name: 'Spike', species: 'Violet Mosskip', unlock: 120,
    blurb: 'Mostly mouth. Eats first, thinks later.',
    skin: { hi: '#E4C6FF', top: '#B57CF2', mid: '#8A41D8', shadow: '#5B1FA0', rim: '#33105E' },
    belly: { hi: '#F7F0FF', mid: '#DDC9F5' },
    iris: '#F2A81B', slit: true,
    head: { rx: 46, ry: 38, cy: 60 }, eye: { r: 15, dx: 24, cy: 30 },
    marks: { kind: 'blotches', color: '#4A1658' },
    acc: { kind: 'bandana', color: '#FF7A1A', color2: '#FFC24A' },
    horns: true,
  },
  {
    id: 'prism', name: 'Nova', species: 'Rose Mosskip', unlock: 230,
    blurb: 'A rosy little dreamer with a taste for adventure.',
    skin: { hi: '#FFF3F8', top: '#FFCFE2', mid: '#F5A3C7', shadow: '#D96E9E', rim: '#8F3A64' },
    belly: { hi: '#FFFFFF', mid: '#FCE3EE' },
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
