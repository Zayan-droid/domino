# Tutorial story redesign — 23 November 2026

First-time players enter the first playable tap immediately, without a splash or tutorial-start page. Large 22–26px instructions and 18px gesture guidance sit directly above the board. The tutorial teaches four chapters: touching pad pairs, a connected route to a berry snack, avoiding 2×2 blocks, and an independent practice pond. Rule mistakes are explicit watchable demonstrations; taps and double taps use the gameplay input recognizer. Exit is available throughout. Completion returns to the caller with an accurate button label. The shared board used the berry snack as the goal until 2026-11-26; since then every board uses the Dew Pearl, the crystal ball (`../board-mosskip/goal-concepts.md`). Since 2026-11-30 first-time players see the splash too: every launch opens on it and waits for a tap on Let's play, which starts the tutorial on a first run (`App.jsx`).

Assets:
- `../board-mosskip/berry.png`: shared runtime asset, generated with built-in image_gen; current tutorial destination and snack celebration.
- `friends-reunion.png`: retained earlier concept, no longer rendered.
- `friend.png`: retained earlier concept, no longer rendered.
- Existing sculpted board assets are reused in every playable and example board.

Art direction: expressive polished 3D animation, rounded tactile forms, turquoise and peach character contrast, warm upper-left light, sunlit teal water, cream readable panels. Text and interactive elements remain real UI.

Generation prompt for friends-reunion.png:
Use case: stylized-concept. Asset type: landscape story illustration for a mobile puzzle game's tutorial welcome and completion. Create a polished Pixar-style 3D animated-film scene of Mosskip and his little friend happily meeting on a broad lily pad in a magical sunlit pond. Reference 1 defines Mosskip: turquoise squat pear-shaped frog, yellow belly, cream huge eyes brown pupils, pink cheeks, single lime leaf sprout. Reference 2 defines friend: peach coral frog, pale yellow belly, two mint leaves sprout. Preserve both identities. They face each other in a warm delighted greeting, little hands almost touching. Full bodies and feet visible. Rounded sculpted tactile materials, soft warm upper-left cinematic light, subsurface scattering, charming facial acting. Gentle teal water with soft concentric ripples, a few blurred reeds at edges, creamy sunlit bokeh, no lotus flowers. Wide 3:2 composition, both characters centered in middle 70 percent with ample space around heads. No typography, no logos, no UI, no border. Production quality storybook game illustration.

Validation: `npm run build`; `tools/test/tutorial-story.mjs` uses PLAYWRIGHT_MODULE pointing to a local playwright-core/index.mjs, Chrome, and a Vite server on port 5199. Screenshots are in tools/ui-redesign/screenshots/tutorial-story.


Current berry generation prompt (built-in image_gen, transparent background):
Use case: stylized-concept. Production game goal sprite for Mosskip cozy pond puzzle. ONE bright plump raspberry-red strawberry on ONE small fresh green leaf, isolated on genuinely transparent background. Pixar-like polished soft 3D animated-film art, rounded tactile sculpted forms, warm upper-left lighting, soft highlights, subtle contact shadow on the leaf only. Berry is big and simple, slightly heart-shaped rounded triangular silhouette with sparse large golden seed dimples, small green crown. Leaf is a simple broad oval cupped boat beneath the berry, diagonally angled with a short stem, no lily flower. Slight elevated three-quarter view suitable for a square board tile. Strong readable silhouette at 48px, berry fills most of canvas, whole leaf visible with generous transparent padding. Vibrant coral-red berry contrasts with green leaf, warm friendly appetizing snack. No face, eyes, frog, character, text, particles, background scene, border or watermark. Single object composition, square.
