# Performance notes (Dec 2026)

Measured in headless Chromium, 1600x900 at devicePixelRatio 2, level 4 (16 particles), pressing Shake every 1.1 s.

## What limited the frame rate

1. **CSS `drop-shadow` filters inside the game SVG (main cost).** Every particle (glow), the cat, the bucket and
   explosions had `filter: drop-shadow(...)`. Particles move every frame, so the whole SVG is repainted every frame
   and every filter re-runs its blur. Removing all filters cut the per-frame draw/composite work by ~45%.
2. **Tailwind Play CDN** (`cdn.tailwindcss.com`) compiled CSS in the browser at startup and watched the DOM for class
   changes. It is a dev-only tool: slower start, needs internet, and prints a console warning.
3. Smaller, left as is: the shake/zap progress rings re-render the React HUD every frame while they fill (1 s after
   each shake, and while holding zap). Physics and collision loops are O(n) on 10–16 particles and cost well under 1 ms.

## What changed

- `perf/baked-shadows.js`: draws each sprite's shadow/glow once into a canvas with the same blur math
  (sigma = blur/2, same offset and colour), and the SVG `<image>` shows that pre-made picture with no filter.
  Until a baked image is ready (first moments after load) the original image + CSS filter is used, so nothing
  changes visually. Pixel check of original vs baked sprites: mean difference under 1.3/255 per pixel.
- `app.js`: particles, cat, bucket and explosions go through `window.__fqxiShadow.apply(...)`, which also skips DOM
  writes when nothing changed. All sprite/shadow combinations are pre-baked when the game loads.
- `styles/tailwind.css`: static build of only the Tailwind classes the game uses (9 KB), replacing the CDN script.

## Results (same machine, before → after)

| Metric | Before | After |
| --- | --- | --- |
| Draw/composite thread time per frame, level 1 | 12–14 ms | 8–8.6 ms |
| Draw/composite thread time per frame, level 4 | 14–17 ms | 8.2–9.4 ms |
| Level 4 with CPU slowed 6x: average FPS (3 runs) | 53.6 | 58.6 |
| Level 4 with CPU slowed 6x: frames over 25 ms per 6 s | 25–38 | 2–12 |

## Rebuilding Tailwind CSS (only if you add new Tailwind classes in app.js)

```
npx tailwindcss@3.4.17 -c tw.config.cjs -i input.css -o styles/tailwind.css --minify
```
with `input.css` = `@tailwind base; @tailwind components; @tailwind utilities;` and `content` pointing at
`app.js`, `index.html`, `popups/*.html` and the root `*.js` files.
