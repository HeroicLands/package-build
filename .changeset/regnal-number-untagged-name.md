---
"@heroiclands/package-build": patch
---

**Rendering and sites**

- A `.name` span with no `lang`, `font` or `enc` reads the regnal ordinal notation. `[Gar-Au Meqes #6]{.name}` shows as "Gar-Au Meqes VI" on the site, in Foundry and in the book.
- The `#` must follow a space after the name, with digits directly after it and no leading zero.
- Any other `#` stays as written, and `\#6` keeps the characters.
- A name span inside a run that selects a language, face or encoding is left to that run.
- A run inside an untagged name span keeps its own `#` for its encoder.
