---
"@heroiclands/package-build": patch
---

**Builds and commands**

- A package that pins no `fonts` zip has no fonts. An installed `@heroiclands/fonts` is no longer read, and the messages about a missing face name the `fonts` entry.
- `package-build manifest` passes the prepared content session to a converter's `flags` function when the package declares `art.archives`, so a converter can read the content index without opening a session of its own.
