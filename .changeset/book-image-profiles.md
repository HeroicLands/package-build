---
"@heroiclands/package-build": patch
---

**Rendering and sites**

- Screen books render their own images, AI artwork included, print books render masters on every build, and `package-build release --no-website-images` skips the website image ZIP and checksum.
