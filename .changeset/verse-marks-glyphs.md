---
"@heroiclands/package-build": patch
---

**Languages and scripts**

- A logographic or glyph-selection encoding note can state `rules.verse-marks` with a `stanza` glyph code, a `canto` glyph code or both, and verse draws that glyph before each stanza or canto end, where it reads back as that boundary.
- A canto end draws only its glyph; a prose `***` line, a stanza end beside a canto end, or an end repeated with no text between writes the bare control, and a glyph in prose stays ordinary.
- A glyph code that is unknown, whitespace, a combining mark, ignorable or a structural control, or an empty block, is refused at the offending key, and the block on a sound or `zxx` encoding at `rules.verse-marks`.
