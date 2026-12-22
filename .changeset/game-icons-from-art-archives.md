---
"@heroiclands/package-build": patch
---

**Builds and commands**

- An `art.archives` release may hold the Game-Icons collection under `assets/vendor/game-icons/`, and the archive reader accepts it, with its sidecar and manifest, while it still refuses every other non-image member.
- A vendored icon is an icon of the package: `lorc/bolas.svg` is `<contentPackage>-none-icon-lorcbolas`, and a note writes `data.icon: icon-lorcbolas`.
- Only the vendored icons a note or the configuration file names ship. Every icon master under `icons/` still ships.
- A vendored icon is credited to the contributor `license.txt` names for its directory, with `CC-BY-3.0` or `CC0-1.0` as `license.txt` marks it, `ai: false`, and its repository path and SHA-256 as its source.
- A vendored icon is redrawn black on a transparent ground before `packageBuild.assetTransform` themes it, so it ships with the same bytes as the same icon kept under `assets/icons/`.
- A local `assets/icons/<shortcode>` file is replaced by the vendored icon with a warning. Two vendored icons with one shortcode, or a vendored icon and an icon master with one address, are `art.master-address-duplicate`, naming both files.
- New errors: `art.game-icons-license` for a missing or unreadable `license.txt`, `art.game-icon-unsupported` for an icon that cannot be redrawn, and `art.game-icons-outside-archive` for the vendored directory under an `art.masterRoots` root.
- Reading an archive of more than ten members prints no `MaxListenersExceededWarning`: each member is read by positioned reads of one file handle.
