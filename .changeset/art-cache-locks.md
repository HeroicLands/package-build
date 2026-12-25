---
"@heroiclands/package-build": patch
---

**Builds and commands**

- Builds of one host share a single artwork cache, set by `PACKAGE_BUILD_CACHE_DIR`, and a build or a prune never removes a directory another build is reading.
