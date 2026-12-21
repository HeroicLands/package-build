---
# SPDX-License-Identifier: CC-BY-SA-4.0
"@heroiclands/package-build": patch
---

**Builds and commands**

- A text layer of a composed image recipe can vary each glyph with `jitter`, a seeded draw of size, rotation, ink density and, for brush lettering, position, `blur` and `gain`.
- A text layer can thicken its strokes with `weight`, in design pixels.
- A text layer can be mapped onto a slanted plane with `warp`, a convex four-corner `quad`, instead of placing single-glyph layers by hand.
- A text layer can take carved-letter wear with `chip`: chipped edges, uneven bite and an optional light `lip`.
- A text layer can centre each glyph's ink box in its cell with `centering: ink`, and a horizontal line can set its cells by advance width and spread to a `span`.
- A warp quad outside the recipe's `size` raises the new rule `image-recipe.warp-outside`, and other invalid values in the new keys raise the existing recipe rules.
