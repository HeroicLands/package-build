---
# SPDX-License-Identifier: CC-BY-SA-4.0
"@heroiclands/package-build": patch
---

**Builds and commands**

- A package can pin the fonts release zip under `fonts`, by its URL and SHA-256. `package-build deps fetch` downloads and unpacks it once, and sites, books, Foundry modules and `font=` then take their faces from it.
- The fonts are released only as that zip. Replace a `@heroiclands/fonts` devDependency with the pin; a package with no pin still reads an installed copy.
