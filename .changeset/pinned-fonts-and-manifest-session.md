---
"@heroiclands/package-build": patch
---

**Builds and commands**

- A package reads fonts only from its pinned `fonts` zip, and `package-build manifest` passes the prepared content session to a converter's `flags` function when the package declares `art.archives`.
