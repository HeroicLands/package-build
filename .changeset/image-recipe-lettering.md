---
# SPDX-License-Identifier: CC-BY-SA-4.0
"@heroiclands/package-build": patch
---

**Builds and commands**

- A text layer of a composed image recipe can now vary each glyph with `jitter`: size, rotation, ink density and, for brush lettering, position, `blur` and `gain`. A required `seed` fixes the draws, so a render repeats exactly on the same image library build.
- A text layer can now thicken its strokes with `weight`, in design pixels.
- A text layer can now be mapped onto a slanted plane with `warp`. The layer is laid out in a straight rectangle of a given `width` and `height` and mapped onto a convex four-corner `quad`. This replaces placing single-glyph layers by hand.
- A text layer can now take carved-letter wear with `chip`: chipped edges, uneven bite and an optional light `lip`, all from a seeded noise field.
- A text layer can now centre each glyph's ink box in its cell with `centering: ink`, instead of using the face's own metrics. A horizontal line can set its cells by each glyph's advance width and spread the line to a `span` with `spacing: advance`.
- A warp quad that leaves the recipe's `size` raises the new rule `image-recipe.warp-outside`. Other invalid values in the new keys raise the existing `image-recipe.value-invalid`, `image-recipe.key-required` and `image-recipe.key-unknown`.

**Documentation**

- The "Image recipes" reference page describes each effect with an example and the new rule.
