---
"@heroiclands/package-build": patch
---

**Content and notes**

- Weapon gear takes `weaponCategory` from the closed list `WEAPON_CATEGORIES`, refusing any other value at its authored line in the frontmatter check and the compile. Every compiled weapon carries `weaponCategory`, as `null` where the note states none.
- A weapon that states `weaponCategory` is listed under it, because the content index and its page carry it as the weapon's `kbcat`; a `kbcat` written beside it must name the same category.
- A category outside the closed list gives no `kbcat`.
- Skills take `combatManeuvers`, refusing a block that departs from the maneuver shape at the authored key of its first departure. Every compiled skill carries `combatManeuvers`, as `[]` where the note states none.
- `sohl/combat-maneuver-shape` exports the shape check as `combatManeuverFindings`, and the `sohl` entry exports `IMPACT_ASPECTS` beside `WEAPON_CATEGORIES`.
- An item field declaring `kbcat: true` gives its type's knowledgebase category, so a consumer's own registry can derive one the same way. The configuration refuses a second such field on one type at its `kbcat` key, under `config.builder-field`.

**Upgrading**

- A setting that adds its own `combatManeuvers` field to the stock skill fields drops it, since the stock skill fields declare it and a second declaration checks and emits the field twice.
