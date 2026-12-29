---
shortcode: authoringassets
name: { full: "Images, icons, audio, and provenance" }
type: doc
subType: howto
texinfo: { parent: homepage-root, after: [authoringlinksandmarkup] }
---

# Images, icons, audio, and provenance

An addressable file lives under one of three roots. Subdirectories beneath each root are for author organization and can change without changing the asset Address.

| Root            | Address type | Typical use                          |
| --------------- | ------------ | ------------------------------------ |
| `assets/images` | `image`      | Maps, portraits, and illustrations.  |
| `assets/icons`  | `icon`       | Item and being icons.                |
| `assets/audio`  | `audio`      | Sound attached to content or scenes. |

The file's name without its extension is its shortcode; the root determines the type. Asset Addresses use system `none`. A regular link defaults to `note`, but `![[icon-harbor|Harbor emblem]]` defaults to `none`. Image and icon addresses used by `data.icon`, `data.banner`, and other art fields also default to `none`. Those fields name the asset as a bare Address, without wikilink brackets.

```markdown
![[image-harbor-map|Map of the harbor]]{size=large}
![[icon-harbor|Harbor emblem]]{float=top-left size=medium}
```

The embed's label is alternative text. `![[icon-harbor|]]` is decorative. `size=auto` follows the file's natural size; named sizes let web, Foundry, and book choose suitable dimensions. Use `.full-width` for an image intended to span the available measure. The [image reference](../reference/format-details.md#images) lists the closed directive values.

## Ownership and source records

Every asset is covered by a provenance record. Put `provenance.yaml` in an asset directory to describe files there and below, or put a YAML sidecar named for the whole filename — `anvil.svg.yaml` — beside one asset to give that file its own record. A sidecar replaces the directory record for that asset; otherwise the nearest `provenance.yaml` in the file's directory or one above it, up to the type root, answers. Each file resolves on its own, so a directory may hold files its `provenance.yaml` covers beside files a sidecar answers for. A file no record covers is a warning at the file, and the build leaves the file out, so a reference to it reports as unresolved. A picture under `assets/images/` or `assets/icons/` that has neither record may carry its credit in its own embedded metadata instead, as a master does. See [embedded credit](#embedded-credit). Keep attribution with the authored asset so movement through the tree does not lose its source or license. See the [asset record reference](../reference/format-details.md#the-asset-record) for the accepted keys, inheritance, and examples.

Write sidecar `attribution` as a single text string, even when it credits several contributors. The indexed attribution is a list containing that complete text as one entry. Every record states `attribution`, `license` and `ai` — whether a machine made the file, as the YAML boolean `true` or `false`. Images and icons also state `subject`. A record that leaves `ai` out is an error at the record.

```yaml
attribution: Tom Rodriguez
license: CC-BY-SA-4.0
ai: false
subject: graphic
```

A directory of portraits also states what the pictures in it are for:

```yaml
attribution: Tom Rodriguez
license: CC-BY-SA-4.0
ai: false
subject: person-figure
role: portrait
```

### Embedded credit

A PNG, WebP, JPEG or SVG under `assets/images/` or `assets/icons/` can state its own credit in an XMP packet, so the package needs no `provenance.yaml` or sidecar for it. The build reads the packet with the reader it uses for masters. Audio files and other picture formats have no embedded credit and need a record.

A record always wins. A sidecar, or the nearest `provenance.yaml`, answers for a file that has one. The embedded credit answers only for a file that no record covers. A file with neither is a warning, as before.

The packet states the same keys a record states:

| XMP property                  | Record key    | Required                  |
| ----------------------------- | ------------- | ------------------------- |
| `dc:creator`, an ordered list | `attribution` | yes                       |
| `hl:license`                  | `license`     | yes                       |
| `hl:ai`, `True` or `False`    | `ai`          | yes                       |
| `hl:subject`                  | `subject`     | yes                       |
| `hl:description`              | `description` | when `subject` is `other` |
| `hl:kind`                     | `kind`        | no                        |
| `dc:source`                   | `source`      | no                        |

A packet that states some of these but leaves out a required one is an error at the picture, with the same rule codes and messages as a record: `asset.provenance-key-missing`, `asset.provenance-value-invalid` and `asset.provenance-subject-invalid`. Metadata that cannot be parsed is `asset.provenance-unreadable`. The build stages the picture with its metadata unchanged.

To write the packet with `exiftool`, save it as `credit.xmp` and copy it into the picture:

```xml
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmlns:hl="https://heroiclands.org/ns/1.0/">
   <dc:creator><rdf:Seq><rdf:li>Ada Smith</rdf:li></rdf:Seq></dc:creator>
   <hl:license>CC-BY-4.0</hl:license>
   <hl:ai>False</hl:ai>
   <hl:subject>scenery</hl:subject>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
```

```sh
exiftool -overwrite_original "-xmp<=credit.xmp" assets/images/harbor.webp
```

`exiftool` writes this to PNG, WebP and JPEG. For an SVG, put the same `x:xmpmeta` element inside `<metadata id="hl-provenance">` at the root of the file, or write it with the provenance API's `writeSvgProvenance`.

## Master generation status

A master may declare AI generation with the optional boolean `hl:ai`. An absent
value leaves the status unknown unless its recognized IPTC source type states it.
`trainedAlgorithmicMedia` and `compositeWithTrainedAlgorithmicMedia` conflict
with `ai: false`; `digitalCreation` conflicts with `ai: true`. Other source types
do not settle AI status. Derivatives repeat `hl:ai` only when the master
explicitly declares it. The build admits only non-AI assets with an allowed
license.

## Non-AI alternatives

Every known-AI master declares its non-AI alternative in `hl:nonAiAlternative`.
Use a complete asset Address with system `none` and type `image` or `icon`, such
as `sample-none-icon-placeholder`. A target may belong to the artwork package
or a declared artwork dependency; several AI images may share the same suitable
target. The generated public JSONL row carries it as `asset.nonAiAlternative`.
The canonical PNG or SVG master supplies this fact; no sidecar supplies it.

Use the provenance API's `nonAiAlternative` field to edit the embedded value:
a string sets or replaces it, `undefined` preserves it, and `null` removes it.
Raw reads and edits allow an absent field so an incomplete master remains
editable. Master collection reports a missing alternative for known-AI masters
the package publishes, including AI status established by the IPTC source type.
An addressed master is published. A master of the `art` repository layout is
published only when it is an icon master; any other is a source an image recipe
names, and needs no alternative. Unknown AI status stays
unknown. A present value must have the complete asset Address shape.

Every operation that builds the content index validates alternatives after
collecting local assets and loading dependency indexes: `package-build content-index`, `package-build content build`, `package-build site build`,
`package-build pdf`, `package-build lint`, `package-build links`, and
`package-build addresses diff`, as well as SQL-table preparation. `package-build manifest`
also validates when `packageBuild.converterData` is set.
Website and PDF builds refuse missing or invalid alternatives even though their
output uses the original illustrations. Every declared target must resolve to an explicitly
non-AI image or icon that can ship under the existing Foundry license policy.
A target may be in this package or a required content dependency declared under
`relationships.systems` or `relationships.requires`. Optional `recommends`
packages cannot supply a required alternative. A missing
target, an undeclared dependency, self-reference, an AI target (including a cycle)
or unknown AI status prevents publication. Fix the Address in the master, supply
the target's indexed artwork and documented non-AI status, or choose an eligible
target. A dependency target also needs a declared Foundry package relationship.

Foundry references use that exact target's installed path and retain the original
artwork Address in their asset flags. Image and icon targets follow the existing
picture policy; they need not have the source's type. Website and PDF references
keep the original illustration. A non-AI or unknown-status master may carry an
alternative and its target must pass the same checks. Selection uses it only
when excluding known-AI artwork.

Existing artwork requires an assignment and backfill before publication: choose
an appropriate non-AI target for each AI master, embed its Address, and resolve
all findings. Field support alone does not complete that artwork work. Public
index rows carry the alternative as a canonical Address string, or `null` when
absent. Derivative image metadata omits it; the provenance audit refuses the
field on a derivative. See the [provenance API](../api.md#engineart-provenance)
for editing and checking records.

## Which note an image shows

A master's embedded provenance may carry `hl:name` and `hl:primarynote`: a name for the image's subject and the Address of its note. Both are optional and independent. When a being or an affiliation is the only such note naming a picture, through an art slot, an embed or a body image, the build fills both from that note (the content index records which notes name which pictures), using its `name.full` and its Address, so a portrait found on its own traces back to its character. A note with no `name.full` supplies only the Address. A picture named by several beings or affiliations, or by none, gets nothing filled in. On any other picture the fields are written as given and survive a rewrite. See [the note an embedded image shows](../reference/format-details.md#the-note-an-embedded-image-shows).

A master creator is one plain text property, one creator attribute on an RDF description, or an ordered RDF `Seq` of plain text `li` entries. Text may carry language tags, which remain in the master during unrelated edits; public derivatives retain the credit text without those tags. Resource-valued, nested, numbered, mixed, duplicate or other unsupported creator structures are errors. A master is a PNG or an SVG, and a derivative is a WebP, SVG or JPEG rendered from it, possibly at another size. They are one image with one `hl:address`, and the master is the canonical version. A derivative carries `hl:derived` with the value `true`, the address and, by default, the copyright, license and attribution; its other properties are the master's, found by address. Other repeated properties match the master. The parent trace names the master Address; `hl:name` and `hl:primarynote` may use current public indexed note values. Checking an override requires the primary-note index, which also verifies note visibility. Prompts and generation details never reach a derivative. Writing a derivative discards embedded metadata and editor markup, while retaining drawing content and color profiles. SVG resource references accept fragments and absolute HTTP or HTTPS URLs without user information; embedded data and local paths are refused. An address has exactly one master and any number of derivatives; a derivative with no master, two masters for one address, a WebP without `hl:derived`, a PNG with it, and a repeated property without matching master or indexed public-note authority are findings. Canonical-master audits still report stale source names separately. See [masters and derivatives](../reference/format-details.md#masters-and-derivatives).

The build checks that a derivative of a master whose `hl:subject` is `person-figure` or `creature-figure` keeps its own master's proportions, allowing one output pixel for height rounding. This applies to site, Foundry and book derivatives, including cached renders. Each original declares its own subject, including a non-AI alternative; its package, kind, role and note associations do not select the check. Other subjects have no figure proportion rule. A book image without a verified master association cannot be compared with a master. The artwork repository checks the figure masters' required sizes and proportions.

## Book images

Screen books render their own JPEG artwork from masters at 150 DPI and quality 76. A print book rendered from masters produces JPEGs at 300 DPI and quality 82, using sRGB and flattening transparency onto white. Raster masters are never enlarged; SVG masters render at the placement resolution. A committed picture without a master is resampled in its own format at the edition DPI; an SVG without a master is copied unchanged. Each JPEG carries its image Address, creator, rights, license, declared AI status and the master Address as `hl:derivedFrom`. Its name and primary note appear only when the indexed note is public. Prompts, generation details and foreign metadata are omitted. The provenance check requires the JPEG's derivative marker and master trace and refuses fields outside this public set.

## What the Foundry package ships

The repository keeps every picture; the Foundry package carries a filtered copy, laid out flat. A picture ships unless its record says `ai: true`, and only when its license is one of `LicenseRef-PublicDomain`, `CC0-1.0`, `CC0`, `CC-BY-3.0`, `CC-BY-4.0`, `CC-BY-SA-3.0`, `CC-BY-SA-4.0` or `LicenseRef-NounProject-Pro`, together with any license the package adds under `packageBuild.shippingLicenses`. A shipped picture sits at `icons/<basename>` or `images/<basename>` at the package root, whatever directories it is kept in here, and the package's asset set, `asset-sets/default.json`, lists what it ships. A `packageBuild.assets` row may copy other files under `icons/` or `images/`; the shipped pictures are written beside them, and a row's file at the same path as a shipped picture is an error.

An icon master or a vendored Game-Icons icon from an artwork archive ships only when the package names it; see [Icons from an artwork archive](#icons-from-an-artwork-archive).

Each entry of the asset set credits its picture under `credit`: the creators its provenance names, its license, and its source. The source is the provenance's own source, such as a Game-Icons contributor's page, or the picture's master reference when the provenance names none. A picture whose terms require a licence text, such as a Game-Icons icon, also names that text's path in the package, and the package carries the text there. The release's `icons.zip` and `images.zip` hold the same asset set, and `icons.zip` holds each licence text its icons name.

A note may still name a picture the package does not ship. For known-AI masters, its compiled document draws the declared non-AI alternative. Other exclusions, such as a human-made picture whose license does not permit shipping, use the package's stand-in — `icons/missing.<ext>` or `images/missing.<ext>`, which you provide as an ordinary human-made picture licensed to ship, addressed `<package>-none-icon-missing` and `<package>-none-image-missing` — and keeps the real picture's address, so a world that holds the real file can point back at it. A picture without a shipped stand-in or eligible declared alternative is omitted, and the referencing note receives a warning. See [what a package ships](../reference/format-details.md#what-a-package-ships).

**A hero image is 1792×768.** `data.banner` fills one fixed strip wherever it is drawn, so every banner is cut to that size and a picture of any other size is a finding naming both sizes — resize the picture to match. That is the one size any art field requires.

`data.banner` reads in one of three states:

| A note writes      | The page draws                                     |
| ------------------ | -------------------------------------------------- |
| an asset Address   | that picture                                       |
| `none`             | no picture, on purpose, and no default replaces it |
| nothing, or `null` | a default picture chosen by the note's `type`      |

Omitting the key does not mean "no hero image" — it means artwork chosen for
the author, which inverts the ordinary reading of an absent key. **A note
declines with `none`, and with nothing else.** `none` is a keyword, never an
asset shortcode, so it is not looked up. A blank (`""`) is an error, and
`null` is the same as omitting the key. An Address that names no image in
this package or a declared dependency is a finding at its line and column;
write `data.banner: none` when the page is meant to carry no hero image.

```yaml
data:
  banner: none
```

`role` is one of `portrait`, `emblem`, `banner`, `plate` or `map`, and belongs to the `image` type only — declaring it in a `provenance.yaml` under `assets/icons` is a finding, since an icon carries one nominal size per medium whatever the file holds. Leave the key out for an ordinary picture; there is no default role name, only its absence.

**A role decides how large a picture written in prose draws, when nothing else states a size.** Each medium maps a role to a maximum, and the drawn size is the smaller of that slot and what the file's own pixels support — see [what a role draws at](../reference/format-details.md#what-a-role-draws-at). A named `size=` beside the embed still overrides it outright; an icon draws at the medium's nominal icon size whatever role it might otherwise have had, because `role` never reaches an icon address at all.

The build writes transformed or optimized copies under `build/`; the authored file remains the input for the next build. Output paths are derived from the owning package, asset type, and build target. The [icon guide](../guides/icons.md) covers generated icon variants and placement in Foundry.

## Derived image cache

Master-derived Foundry and website images reuse `build/.cache/art`. PDF builds discard book derivatives after the build. Source-only output keeps staged images beside its Typst source. Changing a
master, its public note identity, the output profile or the renderer invalidates
the matching entry. An unreadable or corrupt entry is regenerated. The cache is
disposable: deleting it changes rendering time, not the generated bytes. Keep
private master directories separate from this cache and every other build output.

## Pictures from a picture package

A package can take its pictures from a **picture package**: another content
package that holds only pictures and publishes their index. The consuming
package declares the picture package under
[`art.packages`](../configuration.md#artpackages), pinning the published index
by URL and SHA-256, and receives the originals through
[`art.archives`](#artwork-archives) or `art.masterRoots` as usual.

```yaml
art:
  archives:
    - url: https://github.com/example/art-sample/releases/download/v1.0.0/originals.zip
      sha256: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  packages:
    - package: artsample
      url: https://github.com/example/art-sample/releases/download/v1.0.0/artsample-metadata.jsonl
      sha256: "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789"
```

Run `package-build deps fetch` after changing the pin. It downloads the index,
refuses it when its bytes do not match the digest, and caches it; every build
reads that cached copy. A build whose pinned index has not been fetched, or
whose cached copy does not match the digest, stops with an error at the
entry:

```
package-build.config.yaml:14:7: error: art.packages[0]: the index of `artsample` pinned at https://github.com/example/art-sample/releases/download/v1.0.0/artsample-metadata.jsonl has not been fetched. Run `package-build deps fetch` first.
```

**Addresses.** Each master carries its picture package's address,
`artsample-none-image-harbor`, and a note names it by that address, in an art
field or an embed:

```markdown
![[artsample-none-image-harbor|The harbor at dusk]]
```

A master whose address names this package or a declared picture package is
accepted; any other package is an error at the master that names the address
and the packages declared:

```
originals/stray.png: error: master address other-none-image-stray names package `other`, which is neither this package nor a picture package declared under `art.packages` (declared: artsample)
```

**Metadata.** The pinned index is authoritative for each picture's creator,
license, AI status, non-AI alternative and dimensions; the master supplies only
the pixels the build renders. A master the index does not list, or one whose
creator, license, AI status or dimensions differ from its indexed row, is an
error at the master naming each difference. The master's own non-AI
alternative is not compared: the indexed one is used, and it is checked like
any other [alternative](#non-ai-alternatives).

```
originals/harbor.png: error: master artsample-none-image-harbor differs from the index of `artsample` pinned under `art.packages`: license is "CC-BY-4.0" in the master and "CC-BY-SA-4.0" in the index
```

Correct the master or move the pin to the index release that matches it.

**Where the pictures land.** A picture package's pictures ship in the consuming
package, one level below its own, in a directory named for the picture
package. The package's own pictures keep their flat paths, so two pictures with
the same shortcode never collide:

| Address                       | Foundry install                               | Website and CDN                                     |
| ----------------------------- | --------------------------------------------- | --------------------------------------------------- |
| `sample-none-image-harbor`    | `modules/sample/images/harbor.webp`           | `<site.assets>/sample/images/harbor.webp`           |
| `artsample-none-image-harbor` | `modules/sample/images/artsample/harbor.webp` | `<site.assets>/sample/images/artsample/harbor.webp` |

Compendium images, art fields, embeds, body images and the website draw from
those paths, and the package's asset set lists them. The book draws each
picture from its master and stages it under `assets/images/artsample/`. A note
may name the picture by the picture package's own pathname,
`artsample/assets/images/harbor.webp`, or by the path this package ships it at,
`artsample/assets/images/artsample/harbor.webp`; both resolve to the same file.
Shipping follows the [same rules](#what-the-foundry-package-ships) as the
package's own pictures, including `packageBuild.shippingLicenses` and the
package's own `missing` stand-ins.

**A picture without a master.** A picture the pinned index lists but whose
master this build does not hold does not ship: compendium documents draw the
package's `missing` stand-in, and the book prints the caption in its place. Its
website address, `<site.assets>/sample/images/artsample/<file>`, names a file
`package-build cdn publish` never uploads, so the page shows no picture there.
Each note naming such a picture gets a finding at the reference — an error when
`art.archives` or `art.masterRoots` is configured, since the originals then
disagree with the pinned index, and a warning otherwise:

```
content/places/harbor.md:7:4: error: `artsample-none-image-harbor` names artsample-none-image-harbor, a picture of `artsample` whose master this build does not hold, so this package does not ship it; supply its original in the artwork archives or master roots, or name another picture
```

**The package's own index.** A picture package's rows are not republished in
the consuming package's content index. The picture package's pinned index is
the one publisher of those addresses.

**A trustworthy index.** The pinned index is refused, with an error at the
`art.packages` entry naming the cached file's line, when any of these holds:

- a record, the package record included, has a `package` field naming another
  package, or no `package` field and no Address;
- a record's Address names another package;
- the package record lists required modules, since a picture package requires
  no other package;
- an image or icon row's `asset.path` is not `images/…/<shortcode>.<ext>` or
  `icons/…/<shortcode>.<ext>`, relative, with no empty, `.` or `..` segment and
  no backslash.

A refused index is not read. An accepted one is filed under the package it is
pinned as and is not attached as a SQL schema.

## Artwork archives

Declare original PNG and SVG archives in [`art.archives`](../configuration.md#artarchives).
Each entry names an HTTPS URL and SHA-256 digest. A build expands each archive
once into the shared download cache and reads its originals from there. Public
outputs are derived under `build/`; local notes remain authoritative. AI assets name explicit
eligible non-AI alternatives by address, and unknown AI status remains unknown.
An archive may also contain root-level `README.md`, `CHANGELOG.md` and `CATALOG.md`. These
files count toward archive safety limits and are checked for corruption; they
are not artwork inputs. An archive may also hold the vendored Game-Icons
collection: any file under `assets/vendor/game-icons/`, and
`assets/vendor/game-icons.yaml` and `assets/vendor/game-icons.manifest.sha256`
beside it. The reader extracts the collection's SVG icons and its `license.txt`,
and checks and discards its other files. Other non-image files are refused.

An archive may also carry exactly one root-level `<name>-metadata.jsonl`, where
`<name>` is lowercase letters and digits, as the package's metadata index. The
archive reader keeps it beside the extracted pictures, never among them. The entry is
limited to 64 MiB, and its path is checked like every other entry: a second
index, a differently named file, a path under `artwork/` or a case-variant name
is refused, and a bad checksum or a size that differs from the entry header
fails the archive. An archive without an index is accepted with the members
listed above.

The index inside an archive and the release asset of the same name carry
identical bytes. The release proof enforces this: when any part of a release
carries the index, the release has an index asset of that name with its
`.sha256` checksum file, every part carries the index, and each part's member has
the release asset's size and SHA-256. A release whose parts disagree with the
asset, carry the index in only some parts, or carry an index the release does
not publish fails the proof. To publish an index, write the file, add it to every
archive part, and attach the same file to the release. For a package `artthalorna`
with two parts:

```text
thalorna-originals-1.0.0-part1.zip     README.md, CHANGELOG.md, artthalorna-metadata.jsonl, artwork/a.png
thalorna-originals-1.0.0-part2.zip     README.md, CHANGELOG.md, artthalorna-metadata.jsonl, artwork/b.svg
artthalorna-metadata.jsonl                the same bytes as both members
artthalorna-metadata.jsonl.sha256         <sha256>  artthalorna-metadata.jsonl
```

Archive inputs and local master or component roots are separate modes.

A release with several ZIP assets declares each complete ZIP separately, with its
own digest. These are independent archives, not byte segments of a split ZIP.
Use every part containing the package's originals. Duplicate image identities
across parts are errors. The following example illustrates two pinned assets;
use the published asset URLs and actual lowercase SHA-256 values for your release.

```yaml
art:
  archives:
    - url: https://github.com/example/artwork/releases/download/v1.0.0/originals-part1.zip
      sha256: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
    - url: https://github.com/example/artwork/releases/download/v1.0.0/originals-part2.zip
      sha256: "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789"
```

The first build needs network access to download missing archives. Later builds
use the expanded directories and need no network for artwork. Other build
dependencies have their own acquisition requirements. Original image bytes,
including embedded metadata, remain unchanged; public derivatives omit private
generation details. Screen output uses JPEG for opaque rasters, WebP for
transparency and SVG for vectors. Print books render from these same originals.

### The shared download cache

The shared download cache is outside project clones. One cache serves every
account and every repository on one host, and it belongs to that host alone:
sharing it across hosts is not supported.

An absolute `PACKAGE_BUILD_CACHE_DIR` names the cache directory. Set it to the
same directory for every account of a developer host, such as
`/src/HeroicLands/cache`, and set it in the environment of each CI runner.
Create that directory before the first build, owned by the group the accounts
share, with mode `2775`. A relative `PACKAGE_BUILD_CACHE_DIR` stops the build
with an error.

Without `PACKAGE_BUILD_CACHE_DIR`, each account has its own cache:

| Platform                     | Default directory                                                                                                 |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| macOS                        | `~/Library/Caches/heroiclands/downloads`                                                                          |
| Linux and other Unix systems | `~/.cache/heroiclands/downloads`                                                                                  |
| Windows                      | `%LOCALAPPDATA%/heroiclands/downloads` when that variable is absolute; otherwise `~/.cache/heroiclands/downloads` |

An absolute `XDG_CACHE_HOME` overrides these defaults on every platform; the
cache is then `$XDG_CACHE_HOME/heroiclands/downloads`. Relative values do not
change the default. An API caller's absolute `cacheDir` comes before
`PACKAGE_BUILD_CACHE_DIR`.

Every directory the cache creates has mode `2775`: the group may write it, and
new entries take the directory's group. Every file it keeps has mode `0664`,
or `0775` for an archive member marked executable. The build sets these modes
after it creates each entry, so a `022` umask does not narrow them. Any account
in the group can then use, replace and remove any entry.

The cache keeps one expanded directory for each archive, and never the ZIP. The
directory's name is the ZIP's file name without `.zip`, a hyphen and the
archive's SHA-256. For example, a build that declares
`https://github.com/example/artwork/releases/download/v0.1.7/artthalorna-originals-0.1.7.zip`
uses this directory:

```text
downloads/artthalorna-originals-0.1.7-<sha256>/
  complete.json                 the completion marker
  artthalorna-metadata.jsonl    the metadata index, when the archive carries one
  files/                        the extracted masters, icons and license.txt
```

A ZIP file name that is not one plain token (letters, digits, `.`, `+`, `_`
and `-`, starting with a letter or digit) gives the name `archive-<sha256>`.
Each part of a multipart release has its own name and digest, so each part
has its own directory.

A build uses a directory that holds its completion marker as it is. It
downloads nothing, hashes nothing and extracts nothing. It reads the masters
under `files/`, and only those vendored icons that its notes and
`art.gameIcons.include` name. It ships only the icon masters that its notes and
`art.icons.include` name. The marker records the archive's sizes and
counts: its ZIP size, its central directory size, its number of members, its
largest member and its total expanded size. Each build checks these against
its own archive limits, so a directory that a fresh expansion would refuse is
refused on reuse too.

When the directory is missing, the build creates it in five steps:

1. It downloads the ZIP to a temporary file in the cache.
2. It verifies the ZIP's SHA-256 against the declared digest.
3. It expands the ZIP into a temporary directory beside the final one, with
   every archive check described above.
4. It writes the completion marker, which records the digest, a hash of the
   manifest of the expanded files and the archive's sizes and counts. Then it
   gives the tree its shared modes, the temporary directory itself included.
5. It renames the temporary directory to its final name in one step.

The build deletes the ZIP whether the expansion succeeds, fails or is
cancelled. An expansion that stops part way leaves no directory under the
final name, so no build ever uses it. A directory under the final name without
a valid marker is moved aside and expanded again. So is a directory whose marker,
`files/` or metadata index this account cannot read, such as one an earlier
build left private to another account.

Builds coordinate through small files in the cache's `.locks/` directory.
Each archive's directory has a lock. A build holds the lock only while it
checks the directory, renames a broken one aside or renames its own copy into
place. Two builds that start together each expand their own copy. The first
build to take the lock after expanding renames its copy into place. The
other build then finds a complete directory under the lock, discards its
copy and uses that directory. A build never renames aside a directory that
another build has just placed.

The lock's key is the directory's name in lower case. Two names that differ
only in case can be one directory on a case-insensitive file system, so they
share one lock.

A build also holds a reader lease on each directory it opens, from before its
first check until the build ends. A prune never removes a directory with a
live lease.

A lock or lease file names its host, its process and a random token. A lock or
lease is live while its process runs, whichever account runs it. Once the
process is gone, the next build or prune renames the file aside and removes
it. Every file has a name of its own, so clearing a stale one never removes
another build's file. Immediately before a build or prune renames a directory,
it checks that its own lock file is still there. When the file is gone, the
build stops with an error and leaves the directory as it is.

A lock or lease from another host is always live, because this host cannot
see that host's processes. A build that meets such a lock stops with an error
that names the file. A prune lists such a file as a warning, keeps the
directory it protects and prunes the other directories. When no build runs on
the other host, remove the file by hand.

The digest is checked once, on the downloaded ZIP. After that, the directory's
name and its marker are what a build trusts; the marker's manifest hash
records what the expansion wrote. To check an archive again, remove its
directory with [`package-build cache discard`](../commands.md#package-build-cache-discard).
The next build that needs the archive downloads, verifies and expands it
again.

The summary of `package-build content build` says, for each archive, whether
the build reused its directory or created it.

### Pruning the cache

Each art release adds a new expanded directory to the cache. Every build that
uses a directory updates the modification time of its marker, so that time
records the directory's last use.
[`package-build cache prune`](../commands.md#package-build-cache-prune) lists
every expanded directory with its last use. With `--yes`, it removes each one
unused for longer than the prune window. The window is 3 days unless
`PACKAGE_BUILD_CACHE_DAYS` or [`packageBuild.cache.pruneDays`](../configuration.md#packagebuildcache)
sets another number. A directory with a live reader lease is kept, whatever its
age. A prune takes each directory's lock, checks its leases and last use
again, and renames it aside before deleting it, so no build sees a
half-deleted tree. A pruned archive costs one download and expansion the next
time a build needs it.

An account cannot delete a tree in which another account owns files. Such a
tree, once a build or prune has moved it aside, stays in the cache under its
`.prune-` name. The build or prune prints a warning that names it and carries
on, and a prune run by the owning account deletes it. A build likewise skips,
with a warning, an abandoned temporary entry that it cannot remove.

`package-build content build` runs the prune with `--yes` at the end of the
build, at most once a day, under the cache's prune lock in `.locks/`. When
`PACKAGE_BUILD_CACHE_DAYS` is not a positive whole number, that run prints a
warning and removes nothing.

Use a disk-backed cache with room for the expanded archives, plus one ZIP and
its expansion while a build creates a directory. Streams and archive size
limits bound memory and extraction; system temp is not used for these files.

`package-build clean` removes project build outputs and leaves this shared cache
intact. Each content session also writes derived icons to a private
`.art-scratch-…` directory in the cache, which it removes when it ends. A
build expands an archive into a private `.art-expand-…` directory and its ZIP
beside it. After an abrupt process stop, the next build removes these
temporary entries from the same host, but only when their owning process is
absent. Live sessions, other hosts and unrecognized directories remain
untouched. Ownership uses the host and PID; reuse of that PID by a live process
defers removal until the PID is absent. To reclaim the entire cache by hand,
stop the builds that use it, make it writable and remove the cache directory.
The next build downloads its declared inputs again.

## Icons from an artwork archive

A package can take its icons from the `art` repository instead of keeping its
own files under `assets/icons/`. The repository keeps each icon as an SVG
master under `assets/masters/non-ai/icons/`, and every release ZIP holds those
masters at the same paths. Declare the release ZIP under `art.archives`:

```yaml
art:
  archives:
    - url: https://github.com/HeroicLands/art/releases/download/v1.0.0/artthalorna-originals-1.0.0.zip
      sha256: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
```

**Names.** Every master under an `icons/` directory of `assets/masters/ai/` or
`assets/masters/non-ai/` is an icon master. An icon master that the package
ships is an icon of the consuming package. Its name is the file name without
the extension. Directories between `icons/` and the file do
not enter the name. A package `sample` that declares the archive above gets
`assets/masters/non-ai/icons/anvil.svg` as `sample-none-icon-anvil`. A note
names it the way it names a local icon:

```yaml
data:
  icon: icon-anvil
```

```markdown
![[icon-anvil|An anvil]]{size=small}
```

A file name that is not lowercase letters and digits cannot be a shortcode, so
such a master is not an icon. An image recipe can still name it as a master.
Two shipped icon masters with one name are both errors, `art.master-address-duplicate`.
A local file at `assets/icons/<name>.<ext>` with the same name is replaced by
the master, with the warning `asset.public-superseded-by-master`.

**Provenance.** An icon master carries its provenance in its embedded XMP, so it
needs no `provenance.yaml` and no sidecar. The build reads `dc:creator` as the
attribution, `hl:license` as the license, `hl:ai` as the AI status and
`hl:subject` as the subject. The art repository writes `hl:license` as
`CC-BY-SA-4.0` and `hl:ai` as `False` on every icon it draws. An icon master
must state `dc:creator`, `hl:license` and `hl:ai`, as a local icon's
`provenance.yaml` states `attribution`, `license` and `ai`. A master that
leaves one out is an error at the master, `art.icon-provenance-missing`, and
is not an icon of the package. The XMP sits in the SVG's
`<metadata id="hl-provenance">` element. The icon's index
row records the master as its `source`, written as the master's repository path
and the SHA-256 of its bytes:

```text
assets/masters/non-ai/icons/anvil.svg#sha256:<64 lowercase hex digits>
```

**Shipping named icons.** By default, the package ships only the icon masters
it names. The other icon masters of the release do not enter the package, its
index, its asset set or the website ZIP. The package names an icon master in
these places:

- a note's art slot, as a bare name such as `data.icon: anvil`;
- a note's frontmatter or body, as `icon-<name>`, the complete address
  `sample-none-icon-<name>`, or the deployed path `icons/<name>.svg`,
  `icons/<name>.webp` or `icons/<name>.jpg`, bare or under
  `sample/assets/`;
- the configuration file, in the same forms;
- the default image that an item type pairs with its builder in
  `itemBuilders`.

Only a name of the package's own icon counts. An address or pathname of
another package names nothing here. `sohl-none-icon-armor` does not ship an
icon master named `armor`. The Foundry build, the content index and the note
tree all apply the same rule.

The build reads every note under the content tree, item notes included. List
an icon that another package needs, and that no note names, under
[`art.icons.include`](../configuration.md#articons). A package that wants every
icon master sets `ship: all`:

```yaml
art:
  icons:
    ship: all
```

The kinds of picture follow different shipping rules:

| Picture                                                      | Ships                                           |
| ------------------------------------------------------------ | ----------------------------------------------- |
| An icon master under `assets/masters/ai/` or `non-ai/` icons | when named, or every one under `art.icons`      |
| A vendored Game-Icons icon                                   | when named, or every one under `art.gameIcons`  |
| A local picture under `assets/icons/` or `assets/images/`    | always, subject to its provenance               |
| A master that carries its own Address, and an image master   | always, subject to its provenance               |
| An image recipe's picture                                    | always, subject to the provenance of its master |

**Shipping.** A shipped icon master follows the same rules as a local icon. It
ships in the Foundry package at `icons/<name>.svg` unless it is AI-made or its
license is not on the shipping list. The package's asset set lists it, the website ZIP
holds it, and the book draws it from the master. The build writes a public copy
of the master with the creator, rights and AI status, and without the master's
description or processing notes. The Foundry stage and the website ZIP pass that
copy through [`packageBuild.assetTransform`](../configuration.md#packagebuildassettransform-and-packagebuildmanifestflags),
so an icon from an archive is themed the same way as a local icon.

**AI icons.** An AI icon master names its non-AI alternative in
`hl:nonAiAlternative` by repository path. A shipped AI icon with no
alternative is an error at the master, `art.alternative-required`, because the
package publishes it. An AI icon master that the package does not ship needs
none, and neither do the other masters of the release. The alternative must be
another icon master. The package ships the alternative with the AI icon, and
the build records it as that icon's address. An alternative that is not an icon master is an error at the
master, `art.icon-alternative-not-icon`.

**A missing icon.** An art slot that names an icon no local file or master
answers is an error at the note's line and column. The error names the note and
the address:

```
content/people/hunter.md:6:11: error: `data.icon` names sample-none-icon-blowgun, which does not resolve in this package or its declared dependencies, but reads "icon-blowgun"
```

Name an icon the archive holds, or move the pin to a release that holds it.

## Game-Icons from an artwork archive

An `art` release also holds the [Game-Icons](https://game-icons.net)
collection, under `assets/vendor/game-icons/`. That directory is the upstream
repository at a pinned commit. It holds one directory of SVG icons per
contributor, and `license.txt`, which names each contributor. A package that
declares the release under [`art.archives`](../configuration.md#artarchives)
uses these icons by name. It keeps no copy of them and no `provenance.yaml`.

**Names.** An icon's shortcode is its contributor directory followed by its
file name without `.svg`. Every character that is not a letter or digit is
removed, and the result is in lower case:

| File in `assets/vendor/game-icons/` | Shortcode              | Address in package `sample`             |
| ----------------------------------- | ---------------------- | --------------------------------------- |
| `lorc/bolas.svg`                    | `lorcbolas`            | `sample-none-icon-lorcbolas`            |
| `delapouite/anvil.svg`              | `delapouiteanvil`      | `sample-none-icon-delapouiteanvil`      |
| `various-artists/foo-bar.svg`       | `variousartistsfoobar` | `sample-none-icon-variousartistsfoobar` |

A note names the icon the way it names a local icon:

```yaml
data:
  icon: icon-lorcbolas
```

```markdown
![[icon-lorcbolas|Bolas]]{size=small}
```

**Shipping named icons.** By default, the build ships each vendored icon that
a note or the configuration file names. A name can be `icon-<shortcode>`, the
icon's complete address, its deployed path, `icons/<shortcode>.svg`, or a bare
shortcode in an art slot. A name of another package's icon names nothing. The build
reads every note under the content tree, including item notes, and the default
image of each item type. Icon masters follow the same rule under
[`art.icons`](../configuration.md#articons).

**Sharing icons with other packages.** If another package needs an icon that
your notes never use, list its shortcode under
[`art.gameIcons.include`](../configuration.md#artgameicons). For example, the
`sample` package can publish `sample-none-icon-lorcbolas` with this setting
alongside its archive declarations.

```yaml
art:
  gameIcons:
    include: [lorcbolas]
```

Use lowercase letters and digits. Each shortcode must appear only once in the
list and must match a vendored icon in a declared archive. The build indexes,
stages and publishes each listed icon along with the icons your notes name.
Omit `include` when you use `ship: all`.

**Shipping the whole collection.** A system whose users create their own items
may want every icon available. Setting `art.gameIcons.ship` to `all` in the
[package configuration](../configuration.md#artgameicons) ships every vendored
icon of the declared archives, whether a note names it or not:

```yaml
art:
  gameIcons:
    ship: all
```

The real collection holds 4,239 icons, about 7 MB. Each is a separate file in
the Foundry package, its asset set and the website ZIP. Every other rule here
is unchanged: the addresses, credits, drawing, source and the replacement of a
local icon of the same shortcode with a warning. The default, `named`, keeps
the rule above. Use `all` only when a wide choice of icons is worth that cost.

**Credits.** An icon carries no embedded provenance. Its credit comes from its
contributor directory and from `license.txt`:

- The creator is the contributor whose name, reduced to lower-case letters and
  digits, equals the directory's. `heavenly-dog/` is credited to `HeavenlyDog`.
- When no name equals it, the creator is the one contributor whose reduced name
  begins the directory's. `lucasms/` is credited to `Lucas`.
- A directory that `license.txt` does not name is credited by its own words,
  capitalized. `various-artists/` is credited to `Various Artists`.
- The license is `CC0-1.0` for a contributor that `license.txt` marks `CC0`,
  and `CC-BY-3.0` for every other.
- The AI status is `false`, and the subject is `graphic`.

The icon's index row records the attribution as a list holding the creator, so
a credits page groups the icons by contributor. The row's `source` is the
vendored file's repository path and the SHA-256 of its bytes:

```text
assets/vendor/game-icons/lorc/bolas.svg#sha256:<64 lowercase hex digits>
```

A package that ships any vendored icon carries the text of `license.txt` at
`licenses/game-icons.txt`, and each such icon's credit in the asset set names
that file.

`license.txt` must state the sentence "Icons provided under the Creative
Commons 3.0 BY or CC0 if mentioned below.", which sets the terms of every icon.
A missing `license.txt`, one without that sentence, or a contributor line of
another shape is the error `art.game-icons-license`.

**Drawing.** A Game-Icons file draws a white icon on a black square. The build
redraws each icon it ships before anything else reads it:

1. It drops the full-canvas background path.
2. It sets `fill="#000"` on every other shape at the top of the SVG.
3. It writes the result without a final newline.

The result is a black icon on a transparent ground. Its bytes equal those of a
Game-Icons file kept under `assets/icons/` in that form. The Foundry stage and
the website ZIP pass it through
[`packageBuild.assetTransform`](../configuration.md#packagebuildassettransform-and-packagebuildmanifestflags),
as they pass a local icon, and the public copy carries no provenance packet. An
icon that is not a root element holding only self-closing shapes cannot be
redrawn this way, and is the error `art.game-icon-unsupported`.

**Conflicts.** A local file at `assets/icons/<shortcode>.<ext>` is replaced by
the vendored icon, with the warning `asset.public-superseded-by-master`. Two
vendored icons with one shortcode are the error `art.master-address-duplicate`,
which names both files. So is a vendored icon whose address an icon master
already has. A note that names an icon the collection lacks is the error
`frontmatter.address-unresolved` at the note, as for an icon master.

**Only from an archive.** The build reads the collection only from an archive
under `art.archives`. A root under `art.masterRoots` that holds
`assets/vendor/game-icons/` is the error `art.game-icons-outside-archive`. A
release split into several ZIPs may hold parts of the directory in different
ZIPs. The build reads the directory across every archive the package declares.

## Declaring the subject of an original

Every original declares `hl:subject` in its embedded provenance. An image or icon with a YAML provenance record declares the same value as `subject`, and uses `description` when its subject is `other`. The author chooses one value for what the picture is intended to show; the build does not infer it from the pixels. A horse and rider can be `person-figure` when the rider is the subject, `creature-figure` when the horse is the subject, or `being-group` when neither is the primary focus.

| Subject           | Intended picture                                                               |
| ----------------- | ------------------------------------------------------------------------------ |
| `person-figure`   | One person, including a character or NPC.                                      |
| `creature-figure` | One creature.                                                                  |
| `being-group`     | Multiple beings without a single primary focus.                                |
| `scenery`         | Nature, with people or creatures only incidental.                              |
| `architecture`    | Buildings or a settlement seen from outside.                                   |
| `interior`        | The inside of an enclosed space, including a cave.                             |
| `flora`           | Living plants or a portion of one.                                             |
| `still-life`      | Inanimate things as the predominant subject.                                   |
| `phenomenon`      | Fire, lightning, light, smoke, weather or energy without an object holding it. |
| `graphic`         | A flat mark or design such as lettering or a pattern.                          |
| `other`           | Another subject, described in `hl:description`.                                |

`hl:kind` is optional plain text. `hl:role` describes the picture's use and determines its drawing size.
