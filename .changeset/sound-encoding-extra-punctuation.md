---
"@heroiclands/package-build": patch
---

**Languages and scripts**

- An exact sound encoding can map punctuation of its own beyond the shared standard, such as a middle dot that ends a verse unit.
- List the characters under `rules.punctuation`, for example `[·]`, and map each to one glyph code. The text keeps the mark where it falls and decodes back to it.
- A character is listed as a numeral or as punctuation, never both.
- A mapped character outside both lists is still refused.
