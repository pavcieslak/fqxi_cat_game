# Cat — eat the fish (win sequence)

`cat_eat_1.png`, `cat_eat_2.png`, `cat_eat_3.png` — fish to mouth, chomp, bones left. Shown 1.4–2.6 s after the walk at 3 fps.
Until all three exist the game shows `cat_idle` with the fish shrinking at the mouth. Same canvas and orientation rules as `../cat_spear/README.md`.

Also part of the win sequence (in `assets/static/`):
- `fish.png` — the fish on its own (approx. 64×26 on screen, transparent). Rises on the trident, then shrinks while eaten. Not shown until the file exists.
- `bucket_empty.png` — same size/framing as `bucket.png`, without the fish. Swapped in once the fish is speared.
