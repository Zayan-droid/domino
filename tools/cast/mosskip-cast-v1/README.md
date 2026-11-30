# Seven Mosskip companions

Created 2026-11-26 using the built-in image_gen tool. Exact generation prompts
are in prompts.json; source atlases retain their generated transparency.

| Save ID | Character | Theme |
|---|---|---|
| classic | Pip | Green, orange neckerchief |
| lagoon | Boris | Olive, purple and gold waistcoat |
| gold | Indi | Cobalt blue, red sports band |
| coral | Rosa | Coral, yellow flower, teal ribbon |
| violet | Goldie | Golden yellow, blue scarf, white earmuffs |
| midnight | Spike | Violet, charcoal vest, orange bandana |
| prism | Nova | Pearly pink, indigo star scarf, silver glasses |

Each atlas has five columns and six rows. src/mosskipCast.js defines the exact
30-frame order: idle; eight gaze directions; half/full blink; happy; worried;
cheer; shield; two drum beats; crouch; airborne hop; hero portrait; victory leap
and landing; eight traversal poses. The lily pad remains shared.

Run `node tools/cast/export-mosskip-cast.mjs tools/cast/mosskip-cast-v1` from the project root to crop and
register the frames in `src/assets/mosskip-cast/<id>/`. This preserves generated
alpha and colours. Main-component bounds exclude neighbouring atlas fragments.
Board frames use 512px canvases with a 422px foot baseline; portrait/victory
frames use 768px canvases. These are packaged sizes, not native source resolution.

`art.jsx` resolves by saved ID with a starter fallback for unknown IDs. No hue
rotation is applied. Home, wardrobe, board reactions, gaze/blink/hops, drums,
victory poses and RuleFx traversal consume the new files. Existing purchases,
unlock thresholds, coin prices, and the developer-only wardrobe gate are retained.
The starter is named Pip in the collection; Mosskip remains the species/game mascot.

Validation: `tools/cast/check-mosskip-cast.mjs` checks all 210 images, 126 rendered
component states, persisted selection/ownership/coins, Home, wardrobe and mobile
board. Set PLAYWRIGHT_MODULE to an installed playwright-core module and TEST_URL
to the Vite server (default http://127.0.0.1:5174/). Review screenshots and results
are in `analysis/mosskip-cast/`. `npm run build` validates the production bundle.

Original pre-migration code is backed up under legacy/pre-mosskip-cast-2026-11-26;
the previous single-character artwork remains in src/assets/mosskip for reference.
