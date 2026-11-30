# UI redesign — 19 November 2026

The user explicitly requested bright saturated colors, no white or cream panel
surfaces, and the original dark dock beneath the raised home navigation icons.
The final palette uses vivid violet panels, turquoise insets, mango secondary
buttons, lime primary actions, and sunny yellow lettering and accents.

The user explicitly requested preserving the original main gameplay background
and plain blue backgrounds on the other screens. `src/pond-ui.css` is the final
UI layer; it adds no gradients. The original stylesheets and scene paintings
remain in place. Puzzle rules, save formats, rewards and economy are unchanged.

Updated surfaces: home controls and dock, settings, daily rewards, collection,
stats, league, pause, tutorial/rules cards, refill/reward dialogs, failure,
victory and toasts. Buttons use live text, scalable borders, inset highlights,
distinct secondary/disabled states and physical press feedback. Settings has
keyboard focus containment and Escape dismissal. Reduced motion is respected.

## Artwork

Generated with the built-in imagegen tool. Source: `pond-icons-source.png`.
Runtime assets: `src/assets/ui/atelier/*.webp` (16 transparent 256px icons).
`cut-icons.mjs` extracts the atlas cells through browser canvas and retains alpha.
`art.jsx` resolves the revised core icons first, retaining the existing specialized
achievement, tier, power-up and character art as fallbacks.

Final prompt:

> Create one square production UI sprite atlas, transparent background, exactly
> 16 icons in a precise 4x4 evenly spaced grid. Every cell equal size, centered
> icon with 18 percent padding. For a cozy frog pond puzzle game with existing
> Pixar-quality 3D frog characters. Premium animated-film sculpted props,
> rounded enamel, subtle material texture, soft studio lighting, strong readable
> silhouettes, turquoise ivory coral and gold. Row 1: gold settings gear turquoise
> hub; ivory back arrow; ivory close X; gold play triangle. Row 2: tiny lily-pad
> cottage; gold trophy with leaf emblem; coral daily calendar with sun; turquoise
> and gold statistics bars. Row 3: pink heart; gold five-point star; gold
> lily-emblem coin; coral gift gold bow. Row 4: ivory speaker with turquoise sound
> waves; ivory speaker coral mute X; golden firefly lightbulb; turquoise shield
> gold rim. Straight-on view, consistent size. No text, no floor, no background,
> no checkerboard, no labels, no cell borders. Save as an actual transparent icon atlas.

## Review

Run Vite on port 5173, then `node tools/ui-redesign/review.mjs`.
Uses an isolated browser profile, not the user's game saves. Checks settings
interaction, navigation, image loading, and a real Pond 1 solve; captures the
win screen at 320, 390, 430 and 1280px widths and asserts all action bounds.
Screenshots are in `screenshots/`. Production build: `npm run build`.
Original edited JSX files were copied to `before/` because this folder is not
a Git checkout.
