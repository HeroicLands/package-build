---
"@heroiclands/package-build": patch
---

**Rendering and sites**

- Names and words of a package's tongues in body text carry the `rmn` class on the site and in journals, and `book-romandon` in the book.
- An unmarked name span, a name or span in a configured language and an italic lexicon citation carry the class.
- Declared names in prose carry the class where written with a capital; a possessive `'s` stays outside.
- English words declared in `data.english` never carry the class, also inside a name span or a link.
- Verse, code, URLs, email addresses, Foundry enrichers, image text, script runs and IPA never carry the class.
- A new `romandon` configuration section, checked at load, states the face, Andika by default, and its sizes; no target applies them.
