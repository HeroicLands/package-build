---
# SPDX-License-Identifier: CC-BY-SA-4.0
"@heroiclands/package-build": patch
---

**Builds and commands**

- Pictures are now made under three image profiles: Foundry (no AI images), website and book (both allow AI images). Each profile states its AI rule, its resolution class and where its output goes.
- A master that does not state whether a machine made it now counts as non-AI. The Foundry package and the CDN now ship such a picture, and it can serve as another master's non-AI alternative. Before, they left it out.
- A `provenance.yaml` record must still state `ai`; a record that leaves it out is still an error.
- A master under `assets/masters/ai/` or `assets/masters/non-ai/` needs no address. The collector names it by its repository path and the SHA-256 of its bytes and returns it in `identified`. Every collected master also gets an `identity` of path and checksum.
- An AI master in that layout names its non-AI alternative in `hl:nonAiAlternative` by repository path. A master elsewhere still needs an address.

**Upgrading**

- A picture whose `ai` was unstated in an embedded record now ships and is written to the published index as `ai: false`, where it was `null`.
