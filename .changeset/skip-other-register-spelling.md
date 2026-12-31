---
"@heroiclands/package-build": patch
---

**Languages and scripts**

- A language's encodings no longer check the spelling of a register row tagged `other` or `other:<tongue>`, so a sound the language lacks in such a name raises no finding.
- Rows with every other tag, the language's own tongue and `exonym:<tongue>` included, are checked as before.
