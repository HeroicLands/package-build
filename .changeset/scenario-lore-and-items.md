---
"@heroiclands/package-build": patch
---

**Content and notes**

- A scenario note can list the lore notes that belong to it, such as its handouts, in `data.lore`, and its infobox links them.
- A scenario note can list the gear that belongs to it in `data.items`, and its infobox links it.
- Linting refuses a scenario's `data.lore` entry that names no lore note, and a `data.items` entry that names no gear note.
- A scenario's `data.lore` does not put its entries into a language's `data.scope.lore`; only beings, affiliations and places do.
