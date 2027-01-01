---
"@heroiclands/package-build": patch
---

**Content and notes**

- Every spoiler mark accepts a `spoiler` spelling beside its `secret` one: `:::spoiler`, the class `.spoiler`, the key `spoiler: true` and the tag `spoiler`.
- A note renders the same Foundry packs, website pages, book source and SQL rows whichever spelling it uses.
- A GM note's `tags` in the SQL relations hold both `gm` and `spoiler`, so a query on either tag selects the same rows.
- `content.deprecated-spoiler-spelling` warns once per note with the number of marks written in the `secret` spelling, and never fails a build.
- `frontmatter.spoiler-key-conflict` is an error for a map that states `secret` and `spoiler` with different values.
