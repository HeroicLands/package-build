---
"@heroiclands/package-build": patch
---

**Languages and scripts**

- A logographic or glyph-selection encoding note can state `rules.verse-marks` with a `stanza` glyph code, a `canto` glyph code or both. Verse then draws that glyph immediately before the invisible stanza or canto control.
- A canto end draws only the canto glyph. A stanza end beside a canto end, or after another stanza end with no text between, writes the bare stanza control.
- A verse `***` line directly after another canto end, with no text between, writes the bare canto control.
- A prose `***` line writes the bare canto control and draws no glyph.
- A glyph followed by its control decodes back to the stanza or canto boundary, while the same glyph in prose stays an ordinary mapped character.
- An unknown glyph code or an empty block is refused at the offending key.
- A code that is whitespace, a combining mark, an ignorable character or a structural control is refused at the offending key.
- The block on a sound or `zxx` encoding is refused at `rules.verse-marks`.
