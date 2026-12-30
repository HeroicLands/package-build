---
shortcode: referenceimagerecipes
name: { full: "Image recipes" }
type: doc
subType: reference
texinfo: { parent: homepage-root }
---

<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# Image recipes

A package that ships images can derive some of them in the build. A **recipe** is a file in the package that says how to derive one image. The build runs the recipe and writes the image. The image is not committed.

There are two kinds of recipe:

- A **composed** recipe takes a master image, cuts a crop from it, resizes it, sets text on it from a font and an encoding, and stamps seals on it. A text layer can jitter its glyphs, thicken them, carve them like letters cut in stone and warp them onto a slanted plane.
- A **drawn** recipe runs a script that draws the image. The recipe declares the script, its input files and the fonts it needs.

Every recipe names the image it makes by an address, `<package>-none-image-<shortcode>`. The same recipe renders once for each [image profile](image-profiles.md). The profile fixes the pixel size and the AI rule.

The recipe code lives in `engine/image-recipes` (the schema), `engine/image-recipe-render` (the executor) and `engine/image-recipe-effects` (ink texture, glyph jitter, carved letters, perspective warp and seals).

## Where recipes live

Recipes are YAML or JSON files, one recipe per file, in the directory `images.recipes` names. The default is `assets/image-recipes`. The build reads every `.yaml`, `.yml` and `.json` file under that directory, in path order. See [`images`](../configuration.md#images).

## Keys every recipe has

| Key        | Type                  | Required | Meaning                                                                                |
| ---------- | --------------------- | -------- | -------------------------------------------------------------------------------------- |
| `kind`     | `composed` or `drawn` | yes      | The kind of recipe.                                                                    |
| `address`  | string                | yes      | The image's address. It names the building package, `none`, `image` and a shortcode.   |
| `size`     | `{width, height}`     | yes      | The design size in pixels. It fixes the aspect and the layout coordinates.             |
| `format`   | `webp` or `png`       | no       | The output format. The default is `webp`.                                              |
| `quality`  | integer, 1 to 100     | no       | The `webp` quality. The default is 85. It is refused with `png`.                       |
| `profiles` | list of profile names | no       | The profiles the recipe renders for. The default is `foundry`, `website` and `book`.   |
| `longEdge` | integer, 16 to 16384  | no       | Fixes the longer side in pixels in every profile. See [Crop and size](#crop-and-size). |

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

A recipe can state its own `longEdge`, an integer from 16 to 16384. It fixes the longer side of the recipe in pixels in every profile, and it replaces the class size. The shorter side still follows the aspect of `size`. The recipe's asset record states the same width and height. Use it for an image that must have one exact size in every profile.

A banner is cut to 1792 by 768 pixels, and the build does not resize a banner. A recipe that sets `size` to 1792 by 768 and `longEdge` to 1792 renders at exactly that size under `foundry`, `website` and `book`. Without `longEdge`, the same recipe renders at 1152 by 494 on the default `screen` class and fails the banner size check.

```yaml
kind: composed
address: mypackage-none-image-hallbanner
size: { width: 1792, height: 768 }
longEdge: 1792
master: assets/masters/non-ai/hall.svg#sha256:<64 lowercase hex digits>
```

### Text layers

Text is set from the outlines of the face in the pinned fonts zip. The build draws each glyph as a vector path, so no font on the machine takes part. The text is drawn at the design size and scaled with the picture, so it is as sharp in the book as on screen.

| Key           | Type                       | Required       | Meaning                                                                                                          |
| ------------- | -------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------- |
| `font`        | string                     | yes            | The face's slug in `fonts.json`, such as `teng-chou`.                                                            |
| `encoding`    | string                     | no             | An encoding document's address, or `default`. The default is `default`.                                          |
| `lines`       | list                       | yes            | Each line is text, or a mapping with `codes`.                                                                    |
| `direction`   | `vertical` or `horizontal` | yes            | Whether a line runs down a column or along a row.                                                                |
| `progression` | `rtl` or `ltr`             | no             | For `vertical` lines, the way columns follow one another. The default is `rtl`.                                  |
| `x`, `y`      | number                     | yes            | The origin, in design pixels. See below.                                                                         |
| `size`        | positive number            | yes            | The em size in design pixels.                                                                                    |
| `step`        | positive number            | no             | The distance from one cell of a line to the next. The default is `size`.                                         |
| `pitch`       | positive number            | yes            | The distance from one line to the next.                                                                          |
| `color`       | `#rrggbb`                  | yes            | The ink colour.                                                                                                  |
| `opacity`     | number above 0, at most 1  | no             | The ink's opacity. The default is 1.                                                                             |
| `blend`       | `over` or `multiply`       | no             | How the ink meets the picture. The default is `over`.                                                            |
| `texture`     | mapping                    | no             | How the ink takes on the paper. See [Ink texture](#ink-texture).                                                 |
| `weight`      | number, 0 to 20            | no             | Thickens every stroke. See [Stroke weight](#stroke-weight). The default is 0.                                    |
| `centering`   | `metrics` or `ink`         | no             | How a glyph is centred in its cell. See [Centring and spacing](#centring-and-spacing). The default is `metrics`. |
| `spacing`     | `step` or `advance`        | no             | How the cells of a line are spaced. The default is `step`.                                                       |
| `span`        | positive number            | with `advance` | The length of a line in design pixels.                                                                           |
| `jitter`      | mapping                    | no             | Seeded variation in each glyph. See [Glyph jitter](#glyph-jitter).                                               |
| `chip`        | mapping                    | no             | Carved-letter wear. See [Carved letters](#carved-letters).                                                       |
| `warp`        | mapping                    | no             | Maps the layer onto a quadrilateral. See [Perspective warp](#perspective-warp).                                  |

**Encoding addresses.** A text layer or seal can name a local encoding by its shortcode, such as `tantsou`. The forms `doc-tantsou`, `note-doc-tantsou` and `demo-note-doc-tantsou` name the same document in the `demo` package. Use the full address to name an encoding in another package.

**Lines.** A line given as text is passed through the encoding. The encoding turns the roman text into the face's code points. With `encoding: default` the text is taken as written, so it may hold the face's code points directly. A line given as `{codes: ["F1013", "F1014"]}` lists hexadecimal code points and skips the encoding. A space leaves an empty cell.

**Origin.** For `vertical` lines, `x` is the centre of the first column and `y` is the top of its first cell. The columns follow at `pitch` intervals, to the left for `rtl`. For `horizontal` lines, `x` is the left edge of the first cell and `y` is the centre of the first row. The rows follow downward.

**Blend.** `multiply` multiplies the ink into the picture, so the ground shows through it. `over` lays the ink on top.

Lettering that needs retouching of the picture is a drawn recipe.

A text layer draws in this order: the glyphs with their jitter and weight, the brush blur and gain, the carving, the warp and then the ink texture.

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

### Stroke weight

`weight` grows every stroke of every glyph outwards by that many design pixels, with round corners. The face's own weight is `0`. A weight of 1 adds one design pixel to each side of a stroke, so a stroke gets two pixels wider.

```yaml
text:
  - font: teng-chou
    lines: [{ codes: ["F1013"] }]
    direction: vertical
    x: 900
    y: 80
    size: 96
    pitch: 120
    color: "#2c1f18"
    weight: 0.7
```

### Centring and spacing

By default a glyph sits in its cell by the face's own metrics: its advance width is centred, and its vertical place comes from the face. `centering: ink` centres the glyph's ink box in its cell instead, so every glyph looks centred whatever its side bearings are. In a `horizontal` line the glyphs keep one baseline: the ink box of the whole line is centred on the line, and each glyph's ink is centred across its own cell.

By default a line's cells are `step` apart. `spacing: advance` is for `horizontal` lines. Each glyph takes a cell as wide as its advance width, and the build spreads the gaps evenly so the line runs exactly `span` design pixels from `x`. Whitespace is dropped. A line of one glyph starts at `x`.

```yaml
text:
  - font: semaron-kuriale
    lines: ["Seldan ul verosai"]
    encoding: demo-note-doc-semaronenc
    direction: horizontal
    x: 20
    y: 30
    size: 26
    pitch: 40
    color: "#56524d"
    centering: ink
    spacing: advance
    span: 600
```

### Glyph jitter

A text layer's `jitter` varies each glyph, as a hand does. Each amplitude is a greatest deviation, and each glyph draws its own value between minus and plus that amplitude. Glyphs are drawn in reading order, so the same seed gives the same glyphs the same draws. A glyph turns about the centre of its ink box.

| Key        | Type                  | Required | Meaning                                                                                               |
| ---------- | --------------------- | -------- | ----------------------------------------------------------------------------------------------------- |
| `seed`     | integer, 0 to 2^32 -1 | yes      | Fixes the draws.                                                                                      |
| `size`     | number, 0 to 1        | no       | The fraction a glyph's size may vary by. The default is 0.                                            |
| `rotation` | number, 0 to 45       | no       | Degrees a glyph may turn. The default is 0.                                                           |
| `density`  | list of two numbers   | no       | The least and greatest opacity of a glyph's ink, each above 0 and at most 1. The default is `[1, 1]`. |
| `offsetX`  | number, 0 or more     | no       | Design pixels a glyph may move sideways. The default is 0.                                            |
| `offsetY`  | number, 0 or more     | no       | Design pixels a glyph may move up or down. The default is 0.                                          |
| `blur`     | number, 0 or more     | no       | The brush blur's sigma in design pixels. The default is 0.                                            |
| `gain`     | positive number       | no       | The factor the blurred ink's opacity is multiplied by, up to full opacity. The default is 1.          |

`blur` and `gain` give brush ink. The blur softens the glyph edges, and a gain above 1 brings the ink's body back to full strength. They act on the whole layer after the glyphs are drawn, so a glyph's `density` is already part of the pixels they act on.

```yaml
text:
  - font: teng-chou
    lines: [{ codes: ["F1013", "F1014"] }]
    direction: vertical
    x: 900
    y: 80
    size: 60
    step: 62
    pitch: 80
    color: "#2c1f18"
    weight: 0.7
    jitter:
      {
        seed: 4213,
        size: 0.035,
        rotation: 1.6,
        density: [0.9, 0.97],
        offsetX: 2.5,
        offsetY: 2.5,
        blur: 0.7,
        gain: 1.18,
      }
```

### Carved letters

A text layer's `chip` wears the letters as a carving wears. The build softens the letters, then keeps each pixel only where the softened ink is stronger than `depth` times a field of coarse seeded noise. An edge recedes where the noise is high, and the solid middle of a stroke stays whole. A small blur smooths the chipped edge. A second, fine field of seeded noise then thins what is left, so the cut bites unevenly. A `lip` is a light line just below the cut, where the stone catches the light.

| Key         | Type                  | Required | Meaning                                                                                                                                                                    |
| ----------- | --------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `seed`      | integer, 0 to 2^32 -1 | yes      | Fixes the noise.                                                                                                                                                           |
| `depth`     | number, 0 to 1        | no       | How far the coarse noise may eat into an edge. The default is 0.5.                                                                                                         |
| `wander`    | positive number       | no       | The coarse noise's blur in design pixels: the size of a chip. The default is 1.5.                                                                                          |
| `soften`    | positive number       | no       | The blur that softens the letters before the noise cuts them. The default is 0.6.                                                                                          |
| `edge`      | positive number       | no       | The blur that smooths a chipped edge. The default is 0.25.                                                                                                                 |
| `bite`      | list of two numbers   | no       | The least and greatest fraction of ink the fine noise leaves, from 0 to 1. The default is `[0.6, 1]`.                                                                      |
| `biteGrain` | positive number       | no       | The fine noise's blur in design pixels. The default is 0.4.                                                                                                                |
| `lip`       | mapping               | no       | The light lip: `color` (`#rrggbb`, required), `opacity` (above 0, at most 1, default 0.6) and `offset`, the distance below the cut in design pixels (positive, default 1). |

The lip is drawn over the picture whatever the layer's `blend`, and the `opacity` of the layer does not change it.

```yaml
text:
  - font: semaron-kuriale
    lines: ["Seldan ul verosai"]
    encoding: demo-note-doc-semaronenc
    direction: horizontal
    x: 20
    y: 30
    size: 26
    pitch: 40
    color: "#56524d"
    weight: 0.5
    chip:
      seed: 11
      depth: 0.5
      lip: { color: "#e8e4da", opacity: 0.6, offset: 1 }
```

### Perspective warp

A text layer's `warp` lays the layer out in a straight rectangle and then maps the rectangle onto a four-sided shape of the picture. It makes lettering follow a slanted plane, such as the band of a building seen at an angle. It replaces placing single glyphs by hand.

| Key      | Type            | Required | Meaning                                                                                                   |
| -------- | --------------- | -------- | --------------------------------------------------------------------------------------------------------- |
| `quad`   | four `[x, y]`   | yes      | The corners in design pixels: upper left, lower left, lower right, upper right. The shape must be convex. |
| `width`  | positive number | yes      | The straight rectangle's width in design pixels.                                                          |
| `height` | positive number | yes      | The straight rectangle's height in design pixels.                                                         |

Inside a warped layer, `x` and `y` and every other length are measured in the straight rectangle, whose upper left corner is the origin. The layer's ink, chipping and lip are made straight and then warped, and the ink texture is applied afterwards at the picture's own scale. The warp changes pixels only inside the box that holds the quad. A quad that leaves the recipe's `size` raises `image-recipe.warp-outside`.

```yaml
text:
  - font: semaron-kuriale
    lines: ["Seldan ul verosai ol Orzara"]
    encoding: demo-note-doc-semaronenc
    direction: horizontal
    x: 0
    y: 15
    size: 26
    pitch: 30
    color: "#56524d"
    centering: ink
    spacing: advance
    span: 610
    weight: 0.5
    chip: { seed: 11, lip: { color: "#e8e4da" } }
    warp:
      quad: [[1468, 1242], [1468, 1272], [2146, 1309], [2146, 1280]]
      width: 678
      height: 30
```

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

| Key            | Type                    | Required | Meaning                                                                                    |
| -------------- | ----------------------- | -------- | ------------------------------------------------------------------------------------------ |
| `script`       | mapping                 | yes      | The program to run. See below.                                                             |
| `inputs`       | mapping of name to path | no       | Files the script reads, by name.                                                           |
| `fonts`        | list of face slugs      | no       | Faces from the pinned fonts zip that the script is given.                                  |
| `requirements` | path                    | no       | A file of exact pins that a `python3` script runs with. See [Requirements](#requirements). |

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
2. When the recipe declares `requirements`, it builds a fresh environment from the file. See [Requirements](#requirements).
3. It runs the script in the package root with a small environment: the search path, `HOME`, `LC_ALL=C.UTF-8`, `TZ=UTC`, `SOURCE_DATE_EPOCH=0`, `PYTHONHASHSEED=0` and `PYTHONDONTWRITEBYTECODE=1`. It stops the script after 300 seconds.
4. It reads the PNG the script wrote at `{output}`. The PNG must have exactly the requested width and height.
5. It encodes the PNG in the recipe's format. It removes the script's scratch directory and the environment.

A drawn image is never AI, so it renders for every profile.

### Requirements

`requirements` names a file of the Python packages the script needs. Only a script whose interpreter is `python3` may declare one. The machine that runs the build needs `python3` with its `venv` module. It needs no installed packages.

Each line of the file pins one package at one version, as `<name>==<version>`. A pin may carry `--hash=sha256:<digest>` options, on the same line or on lines continued with `\`. A comment starts with `#`. Any other line is a finding. That includes a version range, an extra such as `pillow[avif]`, an environment marker, a URL and a pip option such as `--index-url` or `-r`. The file therefore cannot name another index or source.

```text
# The banner's tools, at the versions the script is tested with.
fonttools==4.69.1
numpy==2.5.5
Pillow==13.0.0
scipy==1.18.1
skia-pathops==0.9.2
uharfbuzz==0.57.0
```

For each render of the recipe, the build does this:

1. It reads the file and checks every line. A file that fails stops here, and nothing is installed.
2. It creates a virtual environment in a new temporary directory with `python3 -m venv`.
3. It installs the file with the environment's pip. No pip configuration takes part, so pip downloads from its default index only. See [pip configuration](#pip-configuration). pip installs wheels only (`--only-binary=:all:`), so no build backend runs. When the file gives hashes, pip installs with `--require-hashes`. pip then checks every download against its hash and refuses a dependency the file does not pin. A file without hashes installs with `--no-deps`, so the file must pin every dependency itself.
4. It lists the packages installed in the environment. Each pin must be installed at exactly the version the file states, compared as text. Write the version as the package publishes it, such as `2.5.0` and not `2.5`.
5. It runs the script with the environment's interpreter. `VIRTUAL_ENV` names the environment, and the environment's `bin` directory comes first on the search path.
6. It removes the temporary directory, whether the render succeeds or not.

The build runs three preparation commands: `python3 -m venv`, the pip install and the version listing. Each command may run for 600 seconds before the build stops it. The limit applies to each command separately, not to the three together. pip's download cache under `HOME` speeds up later renders.

#### Checking the machine

`package-build website-images --check-environment` checks that the machine can build the environment, and builds nothing. It runs `python3 --version`, `python3 -m venv --help` and `python3 -m ensurepip --version`. The last command shows the pip that a new environment receives. The command prints one plain message and exits 1 when `python3`, the `venv` module or pip is missing. It installs nothing.

`--check-network` adds one more step: `python3 -m pip download --no-deps pip` into a temporary directory, which the command removes afterwards. It exits 1 with a message that names PyPI when the download fails. The step uses the machine's `python3 -m pip`, with no pip configuration and the proxy variables the build passes.

#### pip configuration

The preparation commands receive the script's environment and, when they are set, `HTTPS_PROXY`, `HTTP_PROXY`, `NO_PROXY`, `SSL_CERT_FILE` and `SSL_CERT_DIR`. The build removes every `PIP_*` variable from that environment. It then sets `PIP_CONFIG_FILE` to the null device, which makes pip skip all of its configuration files. That covers the global, user and site files and any file a variable names. pip also runs with `--isolated`, which ignores `PIP_*` variables and the user file. A runner's pip configuration therefore cannot change the index or any install option.

Each problem is a finding on the recipe and profile, and the script does not run. The messages follow the recipe's address and profile, as in `demo-none-image-banner (foundry): …`. In them, `<file>` is the `requirements` path as the recipe writes it.

| Rule                                | Message                                                                                 |
| ----------------------------------- | --------------------------------------------------------------------------------------- |
| `image-recipe.value-invalid`        | `` `requirements` applies only to a script whose interpreter is `python3` ``            |
| `image-recipe.requirements-invalid` | ``<file> line <n> is not an exact pin `<name>==<version>`: <line>``                     |
| `image-recipe.requirements-invalid` | `<file> line <n> pins <name> again`                                                     |
| `image-recipe.requirements-invalid` | ``<file> line <n> has no `--hash`, and the file's other pins have one``                 |
| `image-recipe.requirements-invalid` | `<file> pins no packages`                                                               |
| `image-recipe.requirements-invalid` | `<file> cannot be read: <reason>`                                                       |
| `image-recipe.environment-failed`   | `the environment's temporary directory cannot be created: <reason>`                     |
| `image-recipe.environment-failed`   | ``the interpreter `python3` is not on the search path``                                 |
| `image-recipe.environment-failed`   | `` `python3 -m venv` could not create the environment: <error output> ``                |
| `image-recipe.environment-failed`   | `pip could not install <file>: <error output>`                                          |
| `image-recipe.environment-failed`   | `the environment's installed versions could not be read: <error output>`                |
| `image-recipe.environment-failed`   | `preparing the environment for <file> ran past 600 seconds`                             |
| `image-recipe.environment-failed`   | `the output directory cannot be created: <reason>`                                      |
| `image-recipe.environment-failed`   | `the script's scratch directory cannot be created: <reason>`                            |
| `image-recipe.environment-mismatch` | `<name> is installed at <installed version>, not the <pinned version> that <file> pins` |
| `image-recipe.environment-mismatch` | `<name> is pinned at <pinned version> in <file> and is not installed`                   |

The `value-invalid` finding comes from reading the recipe, so it carries the address without a profile. The output and scratch directory findings apply to every drawn recipe, with or without `requirements`. A message about a continued pin names the line on which the pin starts. The error output is the last 2000 characters of what the failing command wrote.

## Fonts

A recipe that sets text or stamps seals, or whose script is given a font, needs the pinned fonts zip. See [`fonts`](../configuration.md#fonts). The build reads faces only from the extracted pin under `<paths.metadataCache>/.fonts/<sha256>/`. A font installed on the machine is never used, and neither is an installed `@heroiclands/fonts` package. A configuration with no `fonts` entry cannot render such a recipe, and the finding says so. An entry whose zip has not been fetched is a separate finding that points to `package-build deps fetch`.

## Findings

A missing input, master path, font face or encoding document raises a warning. Each recipe reports a missing encoding once, even when several layers or seals use it. The build skips the picture and keeps the other output. A copy of the picture in the source tree or stage cannot stand in for the recipe. The book keeps the caption or, when there is no caption, the image’s alt text.

A malformed address, an invalid encoding definition or an unreadable font file raises an error. A missing or unfetched fonts pin also raises an error when the recipe needs a font. The [diagnostic rules](diagnostic-rules.md) list each rule code. None can be waived.

| Rule                                      | Raised when                                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `image-recipe.file-unreadable`            | A recipe file is not valid YAML or JSON.                                                          |
| `image-recipe.object-invalid`             | A recipe, a section or a list entry is not a mapping.                                             |
| `image-recipe.key-unknown`                | A key is not one the recipe's kind recognizes.                                                    |
| `image-recipe.key-required`               | A required key is missing.                                                                        |
| `image-recipe.value-invalid`              | A value has the wrong type or range.                                                              |
| `image-recipe.kind-unknown`               | `kind` is neither `composed` nor `drawn`.                                                         |
| `image-recipe.address-invalid`            | The address is not a complete address of the building package.                                    |
| `image-recipe.address-duplicate`          | Two recipes make the same image.                                                                  |
| `image-recipe.provenance-missing`         | The header and `images/provenance.yaml` state no license.                                         |
| `image-recipe.script-path-invalid`        | A script, requirements or input path is not inside the package root.                              |
| `image-recipe.script-placeholder-unknown` | A script argument names a placeholder the recipe does not declare.                                |
| `image-recipe.input-missing`              | A declared file does not exist.                                                                   |
| `image-recipe.master-reference-invalid`   | `master` is not a path and a checksum.                                                            |
| `image-recipe.master-path-unknown`        | No collected master has the path.                                                                 |
| `image-recipe.master-checksum-mismatch`   | The master at the path has other bytes.                                                           |
| `image-recipe.master-ai-refused`          | The master is AI and the profile refuses AI images.                                               |
| `image-recipe.crop-outside`               | The crop box leaves the master.                                                                   |
| `image-recipe.crop-aspect`                | The crop box has another aspect than `size`.                                                      |
| `image-recipe.seal-outside`               | A seal's box leaves the recipe's `size`.                                                          |
| `image-recipe.warp-outside`               | A text layer's warp quad leaves the recipe's `size`.                                              |
| `image-recipe.fonts-pin-missing`          | A font is needed and the configuration pins no fonts zip.                                         |
| `image-recipe.fonts-unfetched`            | The pinned zip is not in the cache.                                                               |
| `image-recipe.font-unknown`               | The face is not listed.                                                                           |
| `image-recipe.font-unreadable`            | The listed face has no readable TrueType file.                                                    |
| `image-recipe.encoding-unknown`           | A text layer or seal names a missing encoding document.                                           |
| `image-recipe.encoding-failed`            | The encoding does not accept the text.                                                            |
| `image-recipe.glyph-missing`              | The face draws no glyph for a character.                                                          |
| `image-recipe.requirements-invalid`       | The requirements file holds a line that is not an exact pin.                                      |
| `image-recipe.environment-failed`         | A directory or the environment cannot be created, or the environment cannot be installed or read. |
| `image-recipe.environment-mismatch`       | A pinned package is missing or installed at another version.                                      |
| `image-recipe.script-failed`              | The script does not start, times out or exits with an error.                                      |
| `image-recipe.script-output-invalid`      | The script writes no image, an unreadable image or one of the wrong size.                         |
| `image-recipe.render-failed`              | The image library fails to render a composed recipe.                                              |

## In the builds

Three commands render recipes, one for each profile. See [image profiles](image-profiles.md#where-each-profile-renders-recipes). Each builds the content session first, which holds the masters, the notes and the compiled encodings.

**The picture's name.** A recipe's output is `images/<shortcode>.<format>` in the system package and in the website ZIP, so the address `thalorna-none-image-door` with the `webp` format is the file `images/door.webp`. The name comes from the address alone.

**The picture's address.** The content index holds one asset record for each recipe, so a note names the picture by its address, or by `images/<name>`, as it names a committed picture. No sidecar `<file>.yaml` is needed. A committed file at the same address is superseded by the recipe, and the build warns.

**The picture's provenance.** The record is built from the recipe and its master, because the recipe holds no rights keys:

| Field             | Value                                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `attribution`     | The master's creators, then the `attribution` of the package's `images/provenance.yaml`.                                             |
| `license`         | The SPDX identifier on a `# Rights: <license>.` line of the recipe's header comment, else the `license` of `images/provenance.yaml`. |
| `ai`              | The master's AI status for a composed recipe, where an unstated status counts as non-AI. Always false for a drawn recipe.            |
| `subject`         | The master's subject. A drawn recipe has `graphic`.                                                                                  |
| `notes`           | The first sentence of the header comment, the recipe file and the master's repository path and license.                              |
| `width`, `height` | The size of the `screen` render.                                                                                                     |

The header comment is the run of `#` lines before the first key. The SPDX line is not part of it. A recipe with no license from either place is a finding, `image-recipe.provenance-missing`, and gets no record. A composed recipe whose master the build does not hold is a finding too.

**The website manifest.** The entry of a recipe-built picture in `website-images.json` has a `recipe` object. Its `address` is the recipe's address, and its `master` is the master reference, or `null` for a drawn recipe.

## Using the executor

`loadConfiguredImageRecipes(config)` reads and validates the recipes. `renderImageRecipe(recipe, profile, context)` renders one recipe for one profile. `renderImageRecipes(recipes, profile, context)` renders a list and collects the findings. The context holds `rootDir`, the resolved `config`, the collected `masters` (the `identified` map of `collectArtMasters`), the compiled `encodings` and the `outDir` to write into. Each render returns the file's path, size, SHA-256, pixel dimensions and, for a composed recipe, the master reference it used.

The executor writes one file per recipe and profile into `outDir`. Where `outDir` is and what happens to the files belongs to the caller. The builds use `renderRecipeSet(profile, {config, recipes, identified, records, outDir})` in `engine/image-recipe-build`, which compiles the encodings from the index records, renders every recipe and returns the files by address.

## Determinism

A composed recipe gives the same bytes when the master, the fonts, the recipe, the configured sizes and the image library build are the same. The crop, the Lanczos resize, the glyph paths, the blend and the PNG and WebP encoders have no random or time-dependent step, and the output carries no metadata or timestamp. The ink texture, glyph jitter, carved letters and seals draw from a small integer generator started from the seed in the recipe, so they repeat too. Each effect has its own seed and its own stream, so changing one effect does not change the draws of another. The perspective warp has no random step. A different build of the image library (sharp, libvips and the SVG and WebP code inside it) can round differently and give other bytes.

A drawn recipe is as deterministic as its script and its pinned packages. The build sets the environment variables above to help, but it cannot make a script repeatable.
