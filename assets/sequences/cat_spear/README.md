# Cat — spear the fish (win sequence)

Drop these PNGs here; the game picks them up automatically (until then it shows the `cat_zap` pose as a stand-in).

| File | Beat | Shown |
|---|---|---|
| `cat_spear_ready.png` | Trident raised over the bucket | 0.0–0.4 s after the walk |
| `cat_spear_stab_1.png`, `cat_spear_stab_2.png` | Trident thrusts into the bucket, fish skewered | 0.4–0.9 s (4 fps) |
| `cat_spear_lift.png` | Fish lifted out on the trident | 0.9–1.4 s |

- Same canvas as the other cat frames: square (e.g. 513×513), transparent, feet at the bottom centre.
- Draw the cat **facing right like `cat_zap`** (trident on the right). The game mirrors these frames so the cat faces the bucket on its left. Set `MIRROR:!1` for a sequence in `app.js` if you draw it already facing left.
- All files of a beat must exist for that beat to switch from the stand-in.
