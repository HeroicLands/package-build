---
"@heroiclands/package-build": major
---

**Upgrading**

- The `art.packages` option is removed, and a configuration that still sets it fails to load with an error that names `art.archives`.
- Pin artwork releases under `art.archives` instead.
- A master addressed in another package is refused at the master.
- Every picture ships flat as `icons/<name>` or `images/<name>`, and no picture ships under `images/<package>/`.
- Each master's embedded metadata sets its creator, license and AI status, and the build reads no artwork metadata index.
- `package-build deps fetch` downloads no picture index.
