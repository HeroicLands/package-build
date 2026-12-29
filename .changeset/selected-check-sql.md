---
"@heroiclands/package-build": patch
---

**Builds and commands**

- `content check --notes <files...>` answers SQL fences, inline queries and event views for the selected note files.
- Queries read the complete audience corpus, and every note still runs through the index, consistency checks and compile. Check output remains marked as unsuitable for release or deployment.
- API callers select files with `sqlNotes` in a `sqlMode: "skip"` content session.
