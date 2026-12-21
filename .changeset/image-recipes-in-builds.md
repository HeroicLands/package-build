---
# SPDX-License-Identifier: CC-BY-SA-4.0
"@heroiclands/package-build": patch
---

**Builds and commands**

- The Foundry stage, `package-build website-images` and the book build now render every image recipe, each under its own profile.
- A recipe's picture is named `images/<shortcode>.<format>` from its address, and a note names it by that address or path like a committed picture.
- The website ZIP's manifest entry for a recipe-built picture carries a `recipe` object with the recipe's address and master reference.
- A recipe's provenance is derived from its master, its header's `# Rights:` line and `images/provenance.yaml`, and a recipe with no licence raises `image-recipe.provenance-missing`.
- A recipe that needs a font raises a finding at the recipe when no fonts zip is pinned or fetched, and the other recipes still render.
- A package with recipes builds the content session when it stages assets or builds website images, because the recipes' records and encodings come from the session.
