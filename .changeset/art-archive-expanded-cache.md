---
"@heroiclands/package-build": patch
---

**Builds and commands**

- A build expands each artwork archive once into a read-only `<zip name>-<sha256>` directory of the shared download cache and reuses it in every later build, keeping no ZIP, and the new `package-build cache prune` removes directories unused for 3 days (`PACKAGE_BUILD_CACHE_DAYS` or `packageBuild.cache.pruneDays`).
