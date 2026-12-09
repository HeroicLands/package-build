---
"@heroiclands/package-build": patch
---

**Content and notes**

- Weapon gear takes a `weaponCategory` from the closed list `WEAPON_CATEGORIES`, refusing any other value at its authored line in the frontmatter check and the compile; every compiled weapon carries it, as `null` where the note states none.
- A weapon that states a category is listed under it, because the content index and the weapon's page carry it as its `kbcat`, which a written `kbcat` must match; a category outside the closed list gives no `kbcat`.
- Skills take `combatManeuvers`, refused at the first key that departs from the maneuver shape, and every compiled skill carries it, `[]` where unstated; `sohl/combat-maneuver-shape` exports `combatManeuverFindings` and the `sohl` entry exports `IMPACT_ASPECTS`.
- An item field declaring `kbcat: true` gives its type's knowledgebase category, so a consumer's registry can derive one the same way; a second such field on one type is refused at its `kbcat` key, under `config.builder-field`.

**Upgrading**

- A setting that adds its own `combatManeuvers` field to the stock skill fields drops it, since the stock skill fields declare it and a second declaration checks and emits the field twice.
