---
"@heroiclands/package-build": patch
---

**Content and notes**

- Skill specializations name their parent skill once, and compiled skills retain their parent relationship.

**Upgrading**

- Rename `data.parentSkill` to `data.parent` to name the parent skill note, and omit it for root skills.
- Remove authored `sohl.system.parentSkillCode`, including empty values; the build derives it from `data.parent`.
