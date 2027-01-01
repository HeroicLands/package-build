---
"@heroiclands/package-build": patch
---

**Content and notes**

- Every spoiler mark accepts a `spoiler` spelling beside its `secret` one: `:::spoiler`, the class `.spoiler`, and the key `spoiler: true`.
- A note renders the same Foundry packs, website pages, book source and SQL rows whichever spelling it uses.
- `content.deprecated-spoiler-spelling` warns once per note with the number of marks written in the `secret` spelling, and never fails a build.
- `frontmatter.spoiler-key-conflict` is an error for a map that states `secret` and `spoiler` with different values.
