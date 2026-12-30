---
"@heroiclands/package-build": patch
---

**Scripts and encodings**

- An exact sound encoding can map numerals beyond 0 to 9. List them under `rules.numerals`, for example `["@", "#", $, "%", ^, "&"]` for ten to fifteen in a script that counts in sixteens, and map each to one glyph code. `#` before digits in a name span stays the ordinal notation, and `^` at the start of a line stays the indentation row. A mapped character outside the list is still refused.
