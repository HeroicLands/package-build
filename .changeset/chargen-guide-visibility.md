---
# SPDX-License-Identifier: CC-BY-SA-4.0
"@heroiclands/package-build": patch
---

Character creation reads a guide's availability from its `gm` and `draft` tags only. It no longer reads top-level `gm` and `draft` keys, which the note format does not declare.
