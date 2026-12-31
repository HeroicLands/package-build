---
"@heroiclands/package-build": patch
---

**Content and notes**

- An adventure scene with `role: adventure`, conventionally `SX`, stands for the whole adventure and holds its cast, places, cultures, clock, environment and map, and an adventure may state `subjects` of `{kind, text}`, any word as `kind`, for search and filtering.
- Each scene may list `cast` as `{ref, name, text, role, count}`, `locations`, `cultures`, `prerequisites`, `rewards`, `obstacles`, where one with `odds` is a random encounter, and `maps` of `{id, ref, name, text}` naming a map note or an `image`.
- A scene may list `objectives` as a quest log does: `{id, ref, name, notes, gmnotes, visibility, objectives, rewards, prerequisites}`, nested to eight levels, with `visibility` slugs and `player` for any player.
- The SQL tables, infobox and site search gather one cast, place list and culture list from every scene, and a `#id` in an adventure's views links an anchor the body declares outside a secret section.
- The adventure guide and template speak to every author and GM alike, make the clock a pacing dial, and let any scene, obstacle, prerequisite or reward be moved, skipped or replaced.

**Upgrading**

- A present adventure key is checked for its shape at compile: a scene without an `id`, an entry stating none of its required keys, a `ref` outside `[address][#anchor]`, or two ids sharing a slug is an error.
- `data.plannedSessions` replaces `data.sessions` and the adventure scene's first objective replaces `data.goal`; both old keys, the top-level `cast`, `locations`, `cultures` and `clock`, and fifteen older adventure keys still compile, deprecated.
- A revelation is an objective that clue rewards point at, and the report's "must revelation" check, `data.gaps` with its report check, and the `adventures.vocabularies` lists `clueKinds` and `revelationKinds` are removed.
