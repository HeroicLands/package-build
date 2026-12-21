---
# SPDX-License-Identifier: CC-BY-SA-4.0
"@heroiclands/package-build": patch
---

**Builds and commands**

- A package can now hold image recipes: YAML or JSON files that say how the build derives one of its images. A composed recipe cuts and resizes a master and sets text from a font and an encoding. A drawn recipe runs a declared script that draws the image. The build renders each recipe once for each image profile, so the Foundry, website and book sets differ in size and in their AI rule.
- Text is set from the faces of the pinned fonts zip. A render with no `fonts` pin, or with a zip that has not been fetched, raises a finding and never uses a font installed on the machine.
- A recipe whose master is an AI image is an error under the Foundry profile, and the finding names the recipe.
- A recipe stops with a finding for an unknown master path, a checksum mismatch, an unknown encoding or a character the face does not draw. Each finding has a rule code under `image-recipe.`.

**Configuration**

- The new `images` entry names the directory of recipes, `images.recipes`, which defaults to `assets/image-recipes`. It also sets the pixel size of each resolution class as `images.sizes.<class>.longEdge`. The defaults are 1152 for `screen` and 2304 for `book`.

**Documentation**

- The new reference page "Image recipes" describes the recipe schema, the executor and its findings.
