---
"@heroiclands/package-build": patch
---

**Content and notes**

- An adventure note may list its missing facts and conflicts in `data.gaps`, each marked in the body by an anchor of the same id.

**Builds and commands**

- The `adventures` report counts gaps by kind and by section, and warns about a gap with no anchor or a repeated id.
