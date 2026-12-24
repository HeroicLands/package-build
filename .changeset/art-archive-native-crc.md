---
"@heroiclands/package-build": patch
---

**Builds and commands**

- The art archive reader checks entries with the native CRC-32, and a PNG master is decoded to choose its screen format only when a published asset needs it, and never when its headers show no transparency.
