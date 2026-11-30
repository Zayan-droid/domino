# Sculpted main-board concept — v3

Open ../main-board-v3.html for the composed screen; ../main-board-v3.png is the 2x screenshot.

## Artwork

- sculpted-board.png: transparent board composition with sculpted region surfaces, path pieces, tray and lotus.
- 3d-controls.png: transparent horizontal atlas containing undo, hint, shield and life. The HTML displays each quarter independently without resampling or editing the saved atlas.
- pond-panel.png: bright dimensional pond surround and restrained cream panel.
- Character: the original finalized Mosskip B front view from ../../a_clean_design_decision_layout_and_final_character.png. Referenced directly, with a hand-traced SVG silhouette clip. The character was not regenerated or repainted. Rendering scales the source for the UI.

The three new raster assets were made with the built-in image generation tool. The final screen combines those original outputs, the supplied character and live typography in HTML/CSS. No production game files were changed.

## Implementation boundary

This is a visual concept, not a playable puzzle. The generated board is a baked composition, not a reusable set of region meshes or a validated legal level. Production requires separating/rebuilding the board artwork into region skins and pieces mapped to actual board data, retaining cell alignment and the game's two-pad region rules. The control atlas and background can be used directly. The SVG character silhouette is manually traced and may need edge refinement at larger sizes. Undo remains a proposed control.

## Prompts

### Board
Use case: stylized-concept / production game asset.
Create a premium pre-rendered 3D mobile puzzle BOARD asset, square 1:1, orthographic front view aligned precisely with the screen, no perspective distortion. Pixar-quality animated feature prop rendering: physically believable soft painted resin, warm subsurface scattering, broad sculpted rounded bevels, fine barely-visible tactile microtexture, warm key light upper left, cool fill, beautiful soft ambient occlusion. Strong saturation, bright high-key look, not flat vector, not CSS gradients, not cheap shiny plastic.
Use the provided Mosskip game board reference only as art-direction inspiration. Make a new polished simplified board asset. Absolutely NO frog, NO character, NO mascot, NO text, NO UI outside board, NO labels.
Composition: square cream ceramic outer tray with subtly rounded corners, narrow thick rounded rim and warm soft shadow. It fills almost the entire square image. Interior is an EXACT regular 7 by 7 square cell grid, exactly 49 evenly spaced square cells. Contiguous irregular regions in cheerful lavender, pink, mint/aqua, peach, butter yellow and powder blue. Each region is one raised molded piece with softly rounded convex AND concave corners, as if a beautiful bespoke toy puzzle. Clearly visible darker same-hue region borders, delicate shallow seams separating cells INSIDE each region, never heavy white grid lines. Empty cells are uncluttered smooth soft surfaces with controlled light falloff. Make regions readable from color plus outer contour. No glyphs, no plants, no scenery in empty cells. Each cell's width equals its height.
Show a SHORT unfinished trail of honey-gold round stepping buttons centered in cells (row1,column1), (row1,column2), (row2,column2), (row2,column3), (row3,column3), (row3,column4). Neighboring discs joined by short softly rounded golden bridges. Golden discs thick softly sculpted and pleasantly tactile with delicate warm translucency and broad highlights. Do not make them coins: no symbols. Keep upper-left start pad empty, a character will be composited there separately. Goal at row7 column7 is a gorgeous small Pixar-style dimensional pink lotus blossom with folded succulent petals, warm golden center, two juicy green leaves and subtle contact shadow, confined to its cell. No other illustration. One quiet engraved gray X in row4 column1 and one row5 column6.
Palette bright enough for a premium family game while region fills are lighter than path. Real studio-quality animated-movie asset polish at high resolution, restrained composition. Transparent outside tray including soft alpha shadow; no checkerboard. Render full tray uncropped.

### Controls
Use case: production mobile-game 3D icon sprite atlas.
Create one transparent wide landscape image with EXACTLY FOUR isolated 3D icons in one horizontal row, each centered in one equal-width quarter of the canvas. Huge uniform transparent padding between assets; every icon completely separate, all objects fully visible and not cropped. No buttons behind them, no tiles, no text, no labels, no numbers, no extra objects.
Premium Pixar-like animated-feature props, skillfully sculpted rounded volumes, fine tactile satin materials, subtle subsurface scattering, broad upper-left warm studio key light, soft ambient shadows, matched scale and visual weight. Bright friendly polished premium casual puzzle game art, not vector, not line icons.
From left to right:
1. UNDO: a substantial smooth warm caramel wooden U-turn arrow, chunky curved 3D sculpted shape with rounded arrowhead pointing upper-left, subtle wood warmth but no noisy grain.
2. HINT: a beautiful gold-and-amber luminous lightbulb with bulbous glass, charming fat form, warm glowing center, small cream ceramic socket and a single tiny fresh green leaf tucked around its bottom. No face.
3. SHIELD: a thick jewel-teal rounded shield with a recessed turquoise central face, wide softly rounded mint rim and a tiny cream leaf-shaped emblem centered. No metal weapons or harsh sharp corners.
4. LIFE: a plump coral-red heart sculpted like soft candy, warm translucent rim, rounded lobes, small broad glossy highlight, no face.
Match reference Mosskip character render quality and warm friendly toy aesthetic, but include no characters. All four assets should be practical crisp readable toolbar icons at 48 pixels. Transparent background with soft limited contact shadows.

### Background
Use case: production game background asset. A refined bright mobile puzzle-game screen BACKGROUND only, vertical 9:16 composition. Premium Pixar-style 3D animated film rendering, subtle tactile materials, rounded shapes, rich ambient occlusion, warm late-morning light. Color palette pale creamy ivory in central 85 percent, very pale aqua pond at extreme edges, soft green leaves. A broad perfectly plain uninterrupted warm ivory smooth ceramic panel occupies x=3% through 97%, y=3% through 96%, viewed straight on, rounded corners, very subtle raised edge. The panel interior must be almost flat luminous cream, with absolutely NO illustration, NO objects, NO lettering, NO tiles, NO characters, NO symbols, NO slots, NO buttons. It will have UI composited onto it. Behind panel, only at narrow outer edges, a bright turquoise pond with a few broad softly sculpted fresh green leaves. Two leaves peek at upper left and upper right edges. At the very bottom outside panel, two 3D lily leaves and a tiny smooth rounded pale stone. Restrained airy composition, not a busy forest scene, not a waterfall, no dramatic light rays. Beautiful premium stylized materials and lighting, quiet calm warm center. Not vector or flat graphic design. Full bleed image.
