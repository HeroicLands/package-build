---
"@heroiclands/package-build": patch
---

**Builds and commands**

- `package-build content check --calendaria-version <version>` runs the whole content build, pack compile included, without loading the SQL database or answering any query.
- In a check build each SQL fence becomes the line "Table skipped in a check build", each inline SQL expression reads as 0, and event views are left out.
- A check build writes `CHECK-BUILD` into `build/` and the content index directory, and `release` and `deploy <stage>` refuse that output.
- A complete `content build` removes the `CHECK-BUILD` stamp.
