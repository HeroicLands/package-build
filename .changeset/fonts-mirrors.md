---
# SPDX-License-Identifier: CC-BY-SA-4.0
"@heroiclands/package-build": patch
---

**Builds and commands**

- The `fonts` pin takes an optional `mirrors` list of further HTTPS URLs of the same zip. `package-build deps fetch` tries `url` and then each mirror in order, and keeps the first download whose SHA-256 is the pinned one, so a build no longer depends on a single host. When every source fails, the error names each URL and why it failed.
