---
"@heroiclands/package-build": patch
---

**Content and notes**

- A gm-tagged adventure whose scenes state `minutes` gets a Time budget table, with each session's scenes and its likely and worst-case minutes, random encounters included.
- A gm-tagged adventure gets a Short on and a Strong in line for each capability in `party.assumes`, naming the thresholds and the scenes that lean on it.
- A Short on or Strong in line the body writes itself replaces the generated one.
- A `#id` in an adventure's views links its anchor when the body declares that anchor outside a secret section.

**Builds and commands**

- The `adventures` report adds random encounters to each session's budget, one check per scene, costing the named scenario's minutes or the new `adventures.encounterMinutes`, 15 by default.
- In a one-session adventure, the report counts a scene with no `session` in session 1.
- With `--check-body`, the report asks a gm-tagged adventure for no **Clues.** line, because its generated card lists each clue.
