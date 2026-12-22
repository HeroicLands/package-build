---
"@heroiclands/package-build": patch
---

**Builds and commands**

- An icon master under `icons/` in an `art.archives` release is an icon of the package named by its file name, so `data.icon: icon-anvil` draws `assets/masters/non-ai/icons/anvil.svg` with no local file.
- Such an icon takes its credit, license and AI status from the master's embedded XMP, records the master's path and SHA-256 as its source, and ships like a local icon.
- Icons rendered from masters pass through `packageBuild.assetTransform` in the Foundry stage and the website ZIP, as local icons do.
- Masters of the art repository may sit in grouping directories under `assets/masters/ai/` and `assets/masters/non-ai/`, and an image recipe names them by that path.

**Content and notes**

- `data.icon` and `data.tokenIcon` naming a picture this package and its declared dependencies do not hold are an error at the note, as `data.banner` is.
