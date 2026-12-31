---
"@heroiclands/package-build": patch
---

**Content and notes**

- An adventure without the `gm` tag no longer shows its `gmnotes`, GM-only objectives or twists in the SQL tables or in its page's front matter.
- The tables and the front matter also leave out the GM-facing `text`, `condition`, `without`, `odds`, clock `event` and map `text`, and any reward or prerequisite naming a hidden entry.
- The cast, places, cultures and maps are still listed, and each entry keeps its `id`, `ref`, `name`, `kind`, `role` and `count`.
