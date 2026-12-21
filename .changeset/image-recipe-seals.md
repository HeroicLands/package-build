---
# SPDX-License-Identifier: CC-BY-SA-4.0
"@heroiclands/package-build": patch
---

**Builds and commands**

- A composed image recipe can now stamp seals with `seals`. A seal has a position, a size, a shape (`square`, `round`, `oval` or `cartouche`), a cut (`intaglio`, with the glyphs reversed out of the paste, or `relief`, with the glyphs in the paste), glyphs set in a pinned face from encoded text or code points, a paste colour and an edge `wear`. Seeded noise breaks up the edges and mottles the paste.
- A text layer can now take an ink `texture`. Seeded noise lowers the ink's opacity as grain and as mottling. A `seed` is required, so a render repeats exactly on the same image library build.
- A seal whose box leaves the recipe's `size` raises the new rule `image-recipe.seal-outside`. A seal's font and encoding raise the same findings as a text layer's.
- Jitter, thickened strokes, perspective warps and retouching are still not expressible in a composed recipe.

**Documentation**

- The "Image recipes" reference page describes seals, ink texture and the new rule.
