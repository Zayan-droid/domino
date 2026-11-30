# Mosskip board skin v1

11 individual transparent RGBA PNGs, each 1254 x 1254 pixels.
Generated using built-in image_gen; exact prompts are in prompts.json.

## Assets
- mosskip-board-idle.png: primary seated board sprite with pad.
- mosskip-blink.png: closed-eye frame.
- mosskip-look.png: attentive glance.
- mosskip-happy.png: correct-move reaction.
- mosskip-worried.png: rule-break reaction.
- mosskip-cheer.png: seated victory with raised paws.
- mosskip-shield.png: Second Chance shield pose.
- mosskip-drum-a.png and mosskip-drum-b.png: alternating seated celebration beats.
- mosskip-pad.png: standalone empty starting pad.
- mosskip-portrait.png: full character without pad for selection/tutorial UI.

## Board placement
Reference: ../mosskip_level_24_puzzle_adventure.png, top-left board occupant.
Use the complete seated sprite, including its pad. Do not stack an additional pad beneath it.
Keep all board-state images in their original square canvas; do not independently trim or stretch frames.
At the reference scale, the visible pad is approximately one tile wide, with the leaf extending above the starting cell. The feet sit near the lower part of that tile.
Suggested initial CSS for a square tile: image width 150%, height auto, left -25%, bottom -12%; position absolute; parent overflow visible. Adjust against the actual grid because its cell aspect ratio may differ.
Draw the character above the path and tile, and allow its head to overlap the board border.
Use a fixed image box for state swaps. Drum frames can alternate at approximately 300 ms.
The separate portrait is for UI; its framing differs from board frames.
These are generated recreations of the reference, not pixel-identical extractions. Small contour differences between generated frames may remain. Preview animation at game size before integration.
No application code was changed.

## Verification
All 11 files opened successfully, are RGBA, and have alpha values spanning 0–255.
Visual inspection confirmed the seated skin, pad, expressions and alternating drum hands.
