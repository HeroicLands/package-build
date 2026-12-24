---
"@heroiclands/package-build": patch
---

**Builds and commands**

- `package-build deps fetch` downloads and verifies every archive under `art.archives`, and the archive reader checks entries with the native CRC-32 and decodes a PNG master only when a published asset needs it.
