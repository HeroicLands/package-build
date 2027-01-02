---
"@heroiclands/package-build": patch
---

**Rendering and sites**

- Spoiler sections use the heading “Spoiler”; web, preview and inline control classes and hooks use `spoiler` in place of `secret`.
- Foundry spoiler section IDs use the `spoiler-` prefix; scanned blocks and their names use `spoiler`.
- Spoiler anchors publish both markers; renamed diagnostic rules accept their `secret` waiver spellings for one release.
- Web hooks use `data-inline-spoiler`, `inline-spoiler-toggle`, `inline-spoiler-content`, `hl-preview-spoiler` and `--block-spoiler`.
