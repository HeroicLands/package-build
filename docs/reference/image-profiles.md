<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# Image profiles

A build makes its pictures from masters. A master is an original image held in the `art` repository. The build never changes a master. It makes a derivative of it, and the derivative differs by target.

An **image profile** names one set of derivatives. It fixes three things: whether machine-generated (AI) masters may appear, the resolution class, and where the derivatives go. The profiles live in `engine/image-profiles`.

| Profile   | AI masters | Resolution | Output                                                     |
| --------- | ---------- | ---------- | ---------------------------------------------------------- |
| `foundry` | refused    | `screen`   | inside the system ZIP                                      |
| `website` | allowed    | `screen`   | a ZIP with a `.sha256` file, which `cdn publish` will read |
| `book`    | allowed    | `book`     | made while the PDF is built, then thrown away              |

The `resolution` is a class name, `screen` or `book`. The profile does not yet state pixel sizes.

## Unknown AI status counts as non-AI

A master states whether a machine made it in `hl:ai`, or through a `hl:digitalSourceType` that says so. A master that states neither is a non-AI master. Every profile treats it that way, including `foundry`.

Only an explicit `true` is AI. `isAiMaster(ai)` is the one function that decides this, and every selection reads it. A `provenance.yaml` record still has to state `ai`, because the key is required there. A record that leaves it out is an error at the record.

## Choosing masters for a profile

- `imageProfile(name)` returns a profile and refuses any other name.
- `profileAdmits(profile, ai)` answers whether a profile admits a master of that AI status. `foundry` admits a master unless it is AI. `website` and `book` admit every master.
- `selectForProfile(entries, profile, aiOf)` keeps the entries a profile admits, in their given order.
- `selectMastersForProfile(masters, profile)` does the same for the map `collectArtMasters` returns. A master bound to a pinned index takes its status from the index row. Any other master takes it from its own record.

The Foundry package stage uses the `foundry` profile through `exclusionReason`, so the stage and `cdn publish` ship the same pictures.

## Naming a master: repository path and checksum

The `art` repository keeps masters in `assets/masters/ai/` and `assets/masters/non-ai/`. Each file is named by the slug of its `hl:Name`. A master there has no `hl:Address`.

A build names such a master by two things:

```text
assets/masters/non-ai/oak-door.png#sha256:<64 lowercase hex digits>
```

The path says which master. The checksum is the SHA-256 of the master's bytes at the release the build pins. `resolveMasterReference(identified, reference)` returns the master at the path, and refuses it when its bytes hash to another value.

`collectArtMasters` returns these masters in `identified`, a map keyed by the reference string. Each entry has an `identity` of `{ path, sha256 }`, with the path taken relative to the root being read. Every master the collector reads gets an `identity`, including a master that has an address. A master outside `assets/masters/` that has no address is still refused with `art.master-address-missing`.

An AI master in this layout names its non-AI alternative in `hl:nonAiAlternative` by repository path:

```text
hl:nonAiAlternative: assets/masters/non-ai/oak-door.png
```

Collection checks that the path names another identified master and that the master is not AI. A master that is missing, names itself, or is AI is a finding at the master naming it.
