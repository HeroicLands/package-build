---
# SPDX-License-Identifier: CC-BY-SA-4.0
"@heroiclands/package-build": patch
---

**Upgrading**

- Move English people names from `data.demonym` to `data.english`; the old field is rejected on culture, folk, polity, region and settlement notes.
- Move crafting inputs to `data.craft`, armor details to `data`, and listing categories to `data.category`; update grouped lists and tables accordingly.
- Rename `data.parentSkill` to `data.parent`, omit it for root skills, and remove authored `sohl.system.parentSkillCode`, including empty values; the build derives it.
