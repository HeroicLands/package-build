---
"@heroiclands/package-build": patch
---

**Languages and scripts**

- An exact sound encoding keeps the case of a capital sound that has no capital glyph, in all text and not only in a name span.
- It writes the shared capital marker U+E014B before the sound's ordinary form, one marker for each leading capital letter. Decoding restores the capitals.
- `Aulira`, `Áuldalon` and `Charvana` now round-trip with their capitals.

**Upgrading**

- Encoded output changes wherever authored text capitalizes such a sound: the marker appears before it. The marker draws nothing.
- A capital that follows a lowercase letter inside one sound, such as `sH` read as /ʃ/, is refused. Respell it with the capital at the start of the sound.
