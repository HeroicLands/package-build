---
# SPDX-License-Identifier: CC-BY-SA-4.0
"@heroiclands/package-build": patch
---

**Builds and commands**

- The Foundry stage, `package-build website-images` and the book build now render every image recipe of the package. The stage renders under the `foundry` profile into the system package's `images/` and lists each picture in the package's asset set. The website command renders under the `website` profile into the ZIP. The book build renders under the `book` profile into a scratch directory that it removes when the build ends.
- A recipe's picture is named `images/<shortcode>.<format>` from its address. A note names it by that address or by that path, as it names a committed picture, with no committed file and no `.yaml` sidecar.
- The website ZIP's manifest entry for a recipe-built picture has a `recipe` object with the recipe's address and its master reference, which is `null` for a drawn recipe.
- A recipe's provenance is derived from the recipe. The credit is the master's creators and the rights holder named in `images/provenance.yaml`. The licence is the `# Rights: <licence>.` line of the recipe's header comment, else the licence in `images/provenance.yaml`. The AI status is the master's. A recipe with no licence raises `image-recipe.provenance-missing`.
- A recipe that needs a font raises a finding at the recipe when the configuration pins no fonts zip or the zip is not fetched. The other recipes still render.
- A package with recipes now builds the content session when it stages its assets or builds its website images, because the recipes' records and the encodings come from the session.

**Documentation**

- The commands page, the image profiles page and the image recipes page describe where each profile renders recipes and how the picture's name, address and provenance are made.
