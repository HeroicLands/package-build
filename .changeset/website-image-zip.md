---
# SPDX-License-Identifier: CC-BY-SA-4.0
"@heroiclands/package-build": patch
---

**Builds and commands**

- `package-build website-images` builds every picture the package has under the website image profile and writes `<package>-website-<version>.zip` with a `.sha256` file. The set allows AI images. Each picture has the bytes the Foundry stage writes, because no separate screen size is defined yet.
- The ZIP is reproducible: members are in path order, every entry has one date, and permissions and compression are fixed. The same pictures give the same SHA-256 on macOS and Linux.
- `package-build release` writes the website ZIP and its checksum beside the release archive in `build/dist`, so the release attaches both. A package with no pictures writes none.
- `package-build cdn publish` publishes the members of that ZIP instead of building its own set from the Foundry selection.

**Upgrading**

- `package-build cdn publish` now needs `--zip <file>`, the website ZIP from `website-images` or a release. Its `.sha256` file must sit beside it. Run `package-build website-images` before a publish that does not follow a release.
