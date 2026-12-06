---
"@heroiclands/package-build": patch
---

**Content and notes**

- A culture, folk or polity note can declare the English name of its people under `data.english`: the demonym and its reading, with an optional adjective, plural and land.
- An English name holding an accent, a digit, a symbol or any character other than a letter, space, hyphen or apostrophe, or one that does not begin with a capital letter, is reported at that character, and a key the block does not take is reported at that key.
- A polity that declares `data.english` and also states `data.demonym` is reported at `data.demonym`.
- The infobox shows each part of the English name in a row labelled as English, such as English name and English reading.
