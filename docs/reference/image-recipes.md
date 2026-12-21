<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# Image recipes

A package that ships images can derive some of them in the build. A **recipe** is a file in the package that says how to derive one image. The build runs the recipe and writes the image. The image is not committed.

There are two kinds of recipe:

- A **composed** recipe takes a master image, cuts a crop from it, resizes it, sets text on it from a font and an encoding, and stamps seals on it.
- A **drawn** recipe runs a script that draws the image. The recipe declares the script, its input files and the fonts it needs.

Every recipe names the image it makes by an address, `<package>-none-image-<shortcode>`. The same recipe renders once for each [image profile](image-profiles.md). The profile fixes the pixel size and the AI rule.

The recipe code lives in `engine/image-recipes` (the schema), `engine/image-recipe-render` (the executor) and `engine/image-recipe-effects` (ink texture and seals).

## Where recipes live

Recipes are YAML or JSON files, one recipe per file, in the directory `images.recipes` names. The default is `assets/image-recipes`. The build reads every `.yaml`, `.yml` and `.json` file under that directory, in path order. See [`images`](../configuration.md#images).

## Keys every recipe has

| Key        | Type                  | Required | Meaning                                                                              |
| ---------- | --------------------- | -------- | ------------------------------------------------------------------------------------ |
| `kind`     | `composed` or `drawn` | yes      | The kind of recipe.                                                                  |
| `address`  | string                | yes      | The image's address. It names the building package, `none`, `image` and a shortcode. |
| `size`     | `{width, height}`     | yes      | The design size in pixels. It fixes the aspect and the layout coordinates.           |
| `format`   | `webp` or `png`       | no       | The output format. The default is `webp`.                                            |
| `quality`  | integer, 1 to 100     | no       | The `webp` quality. The default is 85. It is refused with `png`.                     |
| `profiles` | list of profile names | no       | The profiles the recipe renders for. The default is `foundry`, `website` and `book`. |

The output file is named for the address's shortcode and the format, such as `door.webp`.

## Composed recipes

| Key      | Type                         | Required | Meaning                                                                         |
| -------- | ---------------------------- | -------- | ------------------------------------------------------------------------------- |
| `master` | string                       | yes      | The master, as `<repository path>#sha256:<64 hex digits>`.                      |
| `crop`   | `{left, top, width, height}` | no       | The box cut from the master, in master pixels. The default is the whole master. |
| `text`   | list of text layers          | no       | The lettering, drawn in order.                                                  |
| `seals`  | list of seals                | no       | The seals, stamped in order after all the text.                                 |

```yaml
kind: composed
address: demo-none-image-tantsou-banner
format: webp
quality: 82
size: { width: 1152, height: 896 }
master: assets/masters/non-ai/silk-ground.png#sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
crop: { left: 0, top: 128, width: 1152, height: 896 }
text:
  - font: teng-chou
    encoding: demo-note-doc-tantsou
    lines: ["ab", "cd"]
    direction: vertical
    x: 900
    y: 80
    size: 96
    pitch: 120
    color: "#1b1814"
    opacity: 0.9
    blend: multiply
```

### The master

A master is named as the [image profiles](image-profiles.md#naming-a-master-repository-path-and-checksum) page describes: a path under `assets/masters/` and the SHA-256 of its bytes at the pinned release. The build finds the master among the collected masters by path. It refuses the recipe when the path is unknown or when the master's bytes hash to another value.

The build reads the master's AI status as the profile rules do. An unstated status counts as non-AI. An AI master is an error under a profile that refuses AI images, which is `foundry` today. The finding names the recipe. To ship an AI master only on the website and in the book, list `website` and `book` under `profiles`.

### Crop and size

The crop box is cut from the master first. Its height must match the aspect of `size` to within one pixel: the crop's height must be within one pixel of `size.width * crop.height / crop.width` rounded. A crop that leaves the master, or has another aspect, is a finding.

The cut is resized to the profile's pixel size with a Lanczos filter. The pixel size comes from the profile's resolution class. The longer side of `size` is scaled to the class's `longEdge`, and the shorter side follows. The default `longEdge` is 1152 for `screen` and 2304 for `book`. See [`images.sizes`](../configuration.md#images).

### Text layers

Text is set from the outlines of the face in the pinned fonts zip. The build draws each glyph as a vector path, so no font on the machine takes part. The text is drawn at the design size and scaled with the picture, so it is as sharp in the book as on screen.

| Key           | Type                       | Required | Meaning                                                                         |
| ------------- | -------------------------- | -------- | ------------------------------------------------------------------------------- |
| `font`        | string                     | yes      | The face's slug in `fonts.json`, such as `teng-chou`.                           |
| `encoding`    | string                     | no       | An encoding document's address, or `default`. The default is `default`.         |
| `lines`       | list                       | yes      | Each line is text, or a mapping with `codes`.                                   |
| `direction`   | `vertical` or `horizontal` | yes      | Whether a line runs down a column or along a row.                               |
| `progression` | `rtl` or `ltr`             | no       | For `vertical` lines, the way columns follow one another. The default is `rtl`. |
| `x`, `y`      | number                     | yes      | The origin, in design pixels. See below.                                        |
| `size`        | positive number            | yes      | The em size in design pixels.                                                   |
| `step`        | positive number            | no       | The distance from one cell of a line to the next. The default is `size`.        |
| `pitch`       | positive number            | yes      | The distance from one line to the next.                                         |
| `color`       | `#rrggbb`                  | yes      | The ink colour.                                                                 |
| `opacity`     | number above 0, at most 1  | no       | The ink's opacity. The default is 1.                                            |
| `blend`       | `over` or `multiply`       | no       | How the ink meets the picture. The default is `over`.                           |
| `texture`     | mapping                    | no       | How the ink takes on the paper. See [Ink texture](#ink-texture).                |

**Lines.** A line given as text is passed through the encoding. The encoding turns the roman text into the face's code points. With `encoding: default` the text is taken as written, so it may hold the face's code points directly. A line given as `{codes: ["F1013", "F1014"]}` lists hexadecimal code points and skips the encoding. A space leaves an empty cell.

**Origin.** For `vertical` lines, `x` is the centre of the first column and `y` is the top of its first cell. The columns follow at `pitch` intervals, to the left for `rtl`. For `horizontal` lines, `x` is the left edge of the first cell and `y` is the centre of the first row. The rows follow downward.

**Blend.** `multiply` multiplies the ink into the picture, so the ground shows through it. `over` lays the ink on top.

Lettering that needs jitter, thickened strokes, a perspective warp or retouching is a drawn recipe.

### Ink texture

A text layer's `texture` makes the ink uneven, as ink is on paper or silk. The build draws two fields of seeded noise. A fine field gives the grain, and a coarse field gives the mottling. Each field lowers the ink's opacity at a pixel by up to its depth. The glyph shapes do not change.

| Key           | Type                  | Required | Meaning                                                                                       |
| ------------- | --------------------- | -------- | --------------------------------------------------------------------------------------------- |
| `seed`        | integer, 0 to 2^32 -1 | yes      | Fixes the noise. The same seed gives the same texture.                                        |
| `grain`       | positive number       | no       | The fine field's blur in design pixels. A larger value gives coarser grain. The default is 1. |
| `depth`       | number, 0 to 1        | no       | How far the grain lowers the opacity. 0 leaves the ink even. The default is 0.2.              |
| `mottle`      | positive number       | no       | The coarse field's blur in design pixels. The default is 12.                                  |
| `mottleDepth` | number, 0 to 1        | no       | How far the mottling lowers the opacity. The default is 0.15.                                 |

```yaml
text:
  - font: teng-chou
    lines: [{ codes: ["F1013", "F1014"] }]
    direction: vertical
    x: 900
    y: 80
    size: 96
    pitch: 120
    color: "#2c1f18"
    opacity: 0.95
    blend: multiply
    texture: { seed: 4213, grain: 0.8, depth: 0.15, mottle: 14, mottleDepth: 0.12 }
```

The noise is drawn at the rendered pixel size, and the blurs scale with the picture. A render for the book has a different pattern from a render for the screen, with the same character.

### Seals

A seal is a stamped shape of paste with glyphs cut in it, such as a vermilion seal on a painting. Each seal is a mapping.

| Key        | Type                                   | Required | Meaning                                                                             |
| ---------- | -------------------------------------- | -------- | ----------------------------------------------------------------------------------- |
| `font`     | string                                 | yes      | The face's slug in `fonts.json`.                                                    |
| `encoding` | string                                 | no       | An encoding document's address, or `default`. The default is `default`.             |
| `text`     | string                                 | one of   | The glyphs as text. It is passed through the encoding.                              |
| `codes`    | list of hexadecimal code points        | one of   | The glyphs as code points. It skips the encoding. Give `text` or `codes`, not both. |
| `x`, `y`   | number                                 | yes      | The seal's centre, in design pixels.                                                |
| `width`    | positive number                        | yes      | The seal's width in design pixels.                                                  |
| `height`   | positive number                        | yes      | The seal's height in design pixels.                                                 |
| `shape`    | `square`, `round`, `oval`, `cartouche` | no       | The outline. The default is `square`. `round` needs equal `width` and `height`.     |
| `cut`      | `intaglio` or `relief`                 | no       | How the glyphs are cut. The default is `intaglio`.                                  |
| `size`     | positive number                        | yes      | The glyphs' em size in design pixels.                                               |
| `color`    | `#rrggbb`                              | yes      | The paste colour.                                                                   |
| `opacity`  | number above 0, at most 1              | no       | The paste's greatest opacity. The default is 0.9.                                   |
| `wear`     | number, 0 to 1                         | no       | How far the edges break up. The default is 0.3.                                     |
| `seed`     | integer, 0 to 2^32 -1                  | no       | Fixes the edge wear and the paste's mottling. The default is 0.                     |

The box, `x - width / 2` to `x + width / 2` and `y - height / 2` to `y + height / 2`, must lie inside the recipe's `size`.

**Shapes.** `square` is a rounded square or rectangle. `round` and `oval` are ellipses. `cartouche` is a rectangle with slightly rounded corners, and an `intaglio` cartouche also has a thin rule reversed out inside its edge.

**Cuts.** In an `intaglio` seal the paste fills the shape and the glyphs are reversed out of it, so the picture shows through them. In a `relief` seal the paste forms a rim around the edge, and the glyphs are paste.

**Glyphs.** The glyphs are set in one column down the seal. The column's cells share the seal's height evenly, and each glyph is centred in its cell at `size`. The recipe's author picks a `size` that fits the box.

**Paste.** The paste is laid over the picture, never multiplied into it. Its opacity varies from 65 to 100 percent of `opacity` by a seeded field. The `wear` setting mixes seeded noise into the softened outline before the edge is cut, so the edges break up while the middle of the paste stays whole. A `wear` of 0 gives clean edges.

```yaml
seals:
  - font: teng-chou
    text: "ab"
    encoding: demo-note-doc-tantsou
    x: 1285
    y: 270
    width: 76
    height: 142
    shape: square
    cut: intaglio
    size: 60
    color: "#b03e2c"
    wear: 0.32
    seed: 4213
```

## Drawn recipes

| Key            | Type                    | Required | Meaning                                                     |
| -------------- | ----------------------- | -------- | ----------------------------------------------------------- |
| `script`       | mapping                 | yes      | The program to run. See below.                              |
| `inputs`       | mapping of name to path | no       | Files the script reads, by name.                            |
| `fonts`        | list of face slugs      | no       | Faces from the pinned fonts zip that the script is given.   |
| `requirements` | path                    | no       | The script's requirements file, such as `requirements.txt`. |

The `script` mapping has `interpreter` (`python3` or `node`), `file` and `args`. Every path is relative to the package root, uses `/`, stays inside the root, and must exist.

```yaml
kind: drawn
address: demo-none-image-khelathu-banner
format: webp
size: { width: 1152, height: 384 }
script:
  interpreter: python3
  file: utils/banner/render.py
  args:
    [
      "--signs",
      "{input:signs}",
      "--font",
      "{font:khelathi-zethu}",
      "--size",
      "{width}x{height}",
      "--out",
      "{output}",
    ]
inputs:
  signs: utils/banner/sign-sequence.json
fonts: [khelathi-zethu]
requirements: utils/banner/requirements.txt
```

### Arguments

The build runs the interpreter with the script file and then each argument. It uses no shell, so an argument is never split or expanded. These placeholders are replaced in each argument:

| Placeholder      | Replaced with                                           |
| ---------------- | ------------------------------------------------------- |
| `{output}`       | The path where the script writes a PNG.                 |
| `{width}`        | The width in pixels that the profile's class requires.  |
| `{height}`       | The height in pixels that the profile's class requires. |
| `{profile}`      | The profile name.                                       |
| `{resolution}`   | The resolution class, `screen` or `book`.               |
| `{input:<name>}` | The absolute path of the input with that name.          |
| `{font:<slug>}`  | The absolute path of the face's TrueType file.          |

A placeholder the recipe does not declare is a finding.

### What the build does

1. It resolves each declared face from the pinned fonts zip.
2. It runs the script in the package root with a small environment: the search path, `HOME`, `LC_ALL=C.UTF-8`, `TZ=UTC`, `SOURCE_DATE_EPOCH=0`, `PYTHONHASHSEED=0` and `PYTHONDONTWRITEBYTECODE=1`. It stops the script after 300 seconds.
3. It reads the PNG the script wrote at `{output}`. The PNG must have exactly the requested width and height.
4. It encodes the PNG in the recipe's format and removes the script's scratch directory.

A drawn image is never AI, so it renders for every profile.

### Requirements

`requirements` declares the packages the script needs. The build checks that the file exists. It does not install anything. The machine that runs the build, such as the CI runner image, must already have the interpreter and the packages. An interpreter that is missing is a finding.

## Fonts

A recipe that sets text or stamps seals, or whose script is given a font, needs the pinned fonts zip. See [`fonts`](../configuration.md#fonts). The build reads faces only from the extracted pin under `<paths.metadataCache>/.fonts/<sha256>/`. A font installed on the machine is never used, and neither is an installed `@heroiclands/fonts` package. A configuration with no `fonts` entry cannot render such a recipe, and the finding says so. An entry whose zip has not been fetched is a separate finding that points to `package-build deps fetch`.

## Findings

Every problem is a finding with a rule code. A finding stops that recipe and profile only. The other recipes still render. Rule codes are listed in the [diagnostic rules](diagnostic-rules.md). None can be waived.

| Rule                                      | Raised when                                                               |
| ----------------------------------------- | ------------------------------------------------------------------------- |
| `image-recipe.file-unreadable`            | A recipe file is not valid YAML or JSON.                                  |
| `image-recipe.object-invalid`             | A recipe, a section or a list entry is not a mapping.                     |
| `image-recipe.key-unknown`                | A key is not one the recipe's kind recognizes.                            |
| `image-recipe.key-required`               | A required key is missing.                                                |
| `image-recipe.value-invalid`              | A value has the wrong type or range.                                      |
| `image-recipe.kind-unknown`               | `kind` is neither `composed` nor `drawn`.                                 |
| `image-recipe.address-invalid`            | The address is not a complete address of the building package.            |
| `image-recipe.address-duplicate`          | Two recipes make the same image.                                          |
| `image-recipe.provenance-missing`         | The header and `images/provenance.yaml` state no licence.                 |
| `image-recipe.script-path-invalid`        | A script, requirements or input path is not inside the package root.      |
| `image-recipe.script-placeholder-unknown` | A script argument names a placeholder the recipe does not declare.        |
| `image-recipe.input-missing`              | A declared file does not exist.                                           |
| `image-recipe.master-reference-invalid`   | `master` is not a path and a checksum.                                    |
| `image-recipe.master-path-unknown`        | No collected master has the path.                                         |
| `image-recipe.master-checksum-mismatch`   | The master at the path has other bytes.                                   |
| `image-recipe.master-ai-refused`          | The master is AI and the profile refuses AI images.                       |
| `image-recipe.crop-outside`               | The crop box leaves the master.                                           |
| `image-recipe.crop-aspect`                | The crop box has another aspect than `size`.                              |
| `image-recipe.seal-outside`               | A seal's box leaves the recipe's `size`.                                  |
| `image-recipe.fonts-pin-missing`          | A font is needed and the configuration pins no fonts zip.                 |
| `image-recipe.fonts-unfetched`            | The pinned zip is not in the cache.                                       |
| `image-recipe.font-unknown`               | The face is not listed, or has no TrueType file.                          |
| `image-recipe.encoding-unknown`           | A text layer's or seal's encoding is not among the compiled encodings.    |
| `image-recipe.encoding-failed`            | The encoding does not accept the text.                                    |
| `image-recipe.glyph-missing`              | The face draws no glyph for a character.                                  |
| `image-recipe.script-failed`              | The script does not start, times out or exits with an error.              |
| `image-recipe.script-output-invalid`      | The script writes no image, an unreadable image or one of the wrong size. |
| `image-recipe.render-failed`              | The image library fails to render a composed recipe.                      |

## In the builds

Three commands render recipes, one for each profile. See [image profiles](image-profiles.md#where-each-profile-renders-recipes). Each builds the content session first, which holds the masters, the notes and the compiled encodings.

**The picture's name.** A recipe's output is `images/<shortcode>.<format>` in the system package and in the website ZIP, so the address `thalorna-none-image-door` with the `webp` format is the file `images/door.webp`. The name comes from the address alone.

**The picture's address.** The content index holds one asset record for each recipe, so a note names the picture by its address, or by `images/<name>`, as it names a committed picture. No sidecar `<file>.yaml` is needed. A committed file at the same address is superseded by the recipe, and the build warns.

**The picture's provenance.** The record is built from the recipe and its master, because the recipe holds no rights keys:

| Field             | Value                                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `attribution`     | The master's creators, then the `attribution` of the package's `images/provenance.yaml`.                                             |
| `license`         | The SPDX identifier on a `# Rights: <licence>.` line of the recipe's header comment, else the `license` of `images/provenance.yaml`. |
| `ai`              | The master's AI status for a composed recipe, where an unstated status counts as non-AI. Always false for a drawn recipe.            |
| `subject`         | The master's subject. A drawn recipe has `graphic`.                                                                                  |
| `notes`           | The first sentence of the header comment, the recipe file and the master's repository path and licence.                              |
| `width`, `height` | The size of the `screen` render.                                                                                                     |

The header comment is the run of `#` lines before the first key. The SPDX line is not part of it. A recipe with no licence from either place is a finding, `image-recipe.provenance-missing`, and gets no record. A composed recipe whose master the build does not hold is a finding too.

**The website manifest.** The entry of a recipe-built picture in `website-images.json` has a `recipe` object. Its `address` is the recipe's address, and its `master` is the master reference, or `null` for a drawn recipe.

## Using the executor

`loadConfiguredImageRecipes(config)` reads and validates the recipes. `renderImageRecipe(recipe, profile, context)` renders one recipe for one profile. `renderImageRecipes(recipes, profile, context)` renders a list and collects the findings. The context holds `rootDir`, the resolved `config`, the collected `masters` (the `identified` map of `collectArtMasters`), the compiled `encodings` and the `outDir` to write into. Each render returns the file's path, size, SHA-256, pixel dimensions and, for a composed recipe, the master reference it used.

The executor writes one file per recipe and profile into `outDir`. Where `outDir` is and what happens to the files belongs to the caller. The builds use `renderRecipeSet(profile, {config, recipes, identified, records, outDir})` in `engine/image-recipe-build`, which compiles the encodings from the index records, renders every recipe and returns the files by address.

## Determinism

A composed recipe gives the same bytes when the master, the fonts, the recipe, the configured sizes and the image library build are the same. The crop, the Lanczos resize, the glyph paths, the blend and the PNG and WebP encoders have no random or time-dependent step, and the output carries no metadata or timestamp. The ink texture and the seals draw noise from a small integer generator started from the seed in the recipe, so they repeat too. A different build of the image library (sharp, libvips and the SVG and WebP code inside it) can round differently and give other bytes.

A drawn recipe is as deterministic as its script. The build sets the environment variables above to help, but it cannot make a script repeatable.
