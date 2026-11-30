# Mosskip accessory expansion

Built-in image_gen edits of the seven v1 atlases, 2026-11-26. Exact prompts are
saved in prompts.json. Each outfit is present across all 30 frames per character.

| Character | Added accessories |
|---|---|
| Pip | Brass explorer goggles, canvas backpack, utility pouch |
| Boris | Purple cap, gold waistcoat chain, gold wrist cuffs |
| Indi | Red sports visor, star medal, running belt and zip pouch |
| Rosa | Straw gardening visor, teal pocket apron, bead bracelet |
| Goldie | Blue knit beanie, mittens, winter backpack |
| Spike | Perched aviator sunglasses, vest studs, belt chain, orange cuff |
| Nova | Gold star circlet, embroidered indigo cape, star cuffs |

Original palettes, faces and animation order are retained. Full-body frames
include the accessories; no runtime overlays or hue filters are required.

Export the current artwork with `node tools/cast/export-mosskip-cast.mjs`.
The output is `src/assets/mosskip-cast/<id>/`, already consumed by the game.
The v1 sources remain intact; export them explicitly with
`node tools/cast/export-mosskip-cast.mjs tools/cast/mosskip-cast-v1` if needed.

Validation uses `tools/cast/check-mosskip-cast.mjs` and `npm run build`.
The contact sheet is `analysis/mosskip-cast/accessories-lineup.jpg`.
