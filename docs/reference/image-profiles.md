---
shortcode: referenceimageprofiles
name: { full: "Image profiles" }
type: doc
subType: reference
texinfo:
  parent: homepage-root
---

<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# Image profiles

A build makes its pictures from masters. A master is an original image held in the `art` repository. The build never changes a master. It makes a derivative of it, and the derivative differs by target.

An **image profile** names one set of derivatives. It fixes three things: whether machine-generated (AI) masters may appear, the resolution class, and where the derivatives go. The profiles live in `engine/image-profiles`.

| Profile   | AI masters | Resolution | Output                                                 |
| --------- | ---------- | ---------- | ------------------------------------------------------ |
| `foundry` | refused    | `screen`   | inside the system ZIP                                  |
| `website` | allowed    | `screen`   | a ZIP with a `.sha256` file, which `cdn publish` reads |
| `book`    | allowed    | `book`     | made while the PDF is built, then thrown away          |

The `resolution` is a class name, `screen` or `book`. [`images.sizes`](../configuration.md#images) sets the pixel size of each class as the length of the longer side, `longEdge`. The defaults are 1152 pixels for `screen` and 2304 pixels for `book`.

## The website set

`package-build website-images` builds the `website` profile into `<package>-website-<version>.zip`, with `<package>-website-<version>.zip.sha256` beside it. A release writes both beside the release archive unless `--no-website-images` is set. The images are not stored in the repository.

The set holds every picture the package has, AI masters included. A committed picture has the bytes the Foundry stage writes. The set also holds each [image recipe](image-recipes.md), rendered under the `website` profile at the `screen` size.

The ZIP's first member is `website-images.json`. It lists the package, the version, and for each picture its address, its path in the ZIP, its source path, its size, its SHA-256 and whether the Foundry package ships it. The entry of a picture a recipe built also names the recipe's address and its master. The pictures follow in path order, as `icons/<name>` and `images/<name>`.

The ZIP is reproducible. Every entry carries one date (`SOURCE_DATE_EPOCH` when set, otherwise 1980-01-01 UTC) and fixed permissions, and the compression level is fixed. The same pictures give the same SHA-256 on macOS and Linux with the same Node.js release.

`package-build cdn publish --zip <file>` reads the ZIP and publishes its members. It builds no pictures of its own. It refuses a ZIP whose checksum file is missing or wrong, that belongs to another package, or whose members differ from the manifest.

## Unknown AI status counts as non-AI

A master states whether a machine made it in `hl:ai`, or through a `hl:digitalSourceType` that says so. A master that states neither is a non-AI master. Every profile treats it that way, including `foundry`.

Only an explicit `true` is AI. `isAiMaster(ai)` is the one function that decides this, and every selection reads it. A `provenance.yaml` record still has to state `ai`, because the key is required there. A record that leaves it out is an error at the record.

## Choosing masters for a profile

- `imageProfile(name)` returns a profile and refuses any other name.
- `profileAdmits(profile, ai)` answers whether a profile admits a master of that AI status. `foundry` admits a master unless it is AI. `website` and `book` admit every master.
- `selectForProfile(entries, profile, aiOf)` keeps the entries a profile admits, in their given order.
- `selectMastersForProfile(masters, profile)` does the same for the map `collectArtMasters` returns. Each master takes its status from its own embedded record.

The Foundry package stage uses the `foundry` profile through `exclusionReason`, so the stage and `cdn publish` ship the same pictures.

## Where each profile renders recipes

| Profile   | Where the build renders each recipe                                              | Fate of the file                                         |
| --------- | -------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `foundry` | `package-build assets`, into `build/recipes/foundry`, then the stage's `images/` | Shipped in the system package.                           |
| `website` | `package-build website-images`, into `build/recipes/website`                     | Written to the website ZIP.                              |
| `book`    | `package-build pdf`, into a scratch directory in the system temporary directory  | Removed when the build ends, whether or not it compiles. |

A recipe renders for a profile only when its `profiles` list names the profile. The Foundry package ships a recipe's picture only when the recipe renders under `foundry`.

## Naming a master: repository path and checksum

The `art` repository keeps masters in `assets/masters/ai/` and `assets/masters/non-ai/`, in directories that group them, such as `assets/masters/non-ai/icons/`. A directory name is letters, digits and hyphens. Each file is named by the slug of its `hl:Name`. A master there has no `hl:Address`.

A build names such a master by two things:

```text
assets/masters/non-ai/oak-door.png#sha256:<64 lowercase hex digits>
```

The path says which master. The checksum is the SHA-256 of the master's bytes at the release the build pins. `resolveMasterReference(identified, reference)` returns the master at the path, and refuses it when its bytes hash to another value.

`collectArtMasters` returns these masters in `identified`, a map keyed by the reference string. Each entry has an `identity` of `{ path, sha256 }`, with the path taken relative to the root being read. Every master the collector reads gets an `identity`, including a master that has an address. A master outside `assets/masters/` that has no address is still refused with `art.master-address-missing`.

A master under an `icons/` directory is also an icon of the consuming package, named by its file name without the extension: `masterIconName(path)` returns that name, or `null` when the path is not an icon master or the name is not lowercase letters and digits. `collectArtMasters` adds each such icon to `masters` as `<contentPackage>-none-icon-<name>`, with `artIcon` set, so the index, the stage, the website ZIP and the book read it as they read an addressed master. Its index row's `source` is its master reference. [Icons from an artwork archive](../authoring/assets.md#icons-from-an-artwork-archive) describes the author's side.

A master in this layout is **published** only when it is an icon master. The package then ships it as one of its own pictures. Every other master in this layout is a source that an image recipe may name. The package publishes the recipe's picture, never the source itself.

A published AI master names its non-AI alternative in `hl:nonAiAlternative` by repository path:

```text
hl:nonAiAlternative: assets/masters/non-ai/icons/anvil.svg
```

Collection checks that the path names another identified master and that the master is not AI. A published AI master with no alternative is `art.alternative-required`. An alternative that is missing, names the master itself, or names an AI master is a finding at the master naming it. Collection neither requires nor checks the alternative of a master the package does not publish. A recipe source is such a master, so an AI master in a grouping directory such as `assets/masters/ai/banner/` needs no alternative to be named by a recipe. The recipe's picture takes the master's AI status, and the [image profiles](#choosing-masters-for-a-profile) decide where it may go.
