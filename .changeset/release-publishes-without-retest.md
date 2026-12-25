---
"@heroiclands/package-build": patch
---

**Builds and commands**

- A release tag now publishes to npm without running the test suite a third time, because the suite has already passed on the pull request and on the release pull request.
