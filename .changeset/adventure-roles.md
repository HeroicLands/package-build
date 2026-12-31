---
"@heroiclands/package-build": patch
---

**Content and notes**

- An adventure scene with `role: adventure`, conventionally `SX`, stands for the whole adventure and holds its cast, places, cultures, clock and environment.
- Each scene may list `cast`, `locations`, `cultures`, `prerequisites`, `rewards` and `obstacles`; a cast entry is `{ref, name, text, role, count}`, and an obstacle with `odds` is a random encounter.
- The SQL tables, the infobox and the site search show one cast, one list of places and one list of cultures, gathered from every scene.
- An adventure may state `subjects`, a list of `{kind, text}` naming what sorts of things it has, for search and filtering; `kind` takes any word.
- A scene may list `maps` of `{id, ref, name, text}`, each naming a map note or an `image` for a plain picture; the adventure scene's map covers the whole adventure.
- The adventure guide and template give guidelines the GM may bend: the clock is a pacing dial, and any scene, obstacle, prerequisite or reward may be moved, skipped or replaced. The guide speaks to every author and GM alike.
- A scene may list `objectives` as a quest log does: `{id, ref, name, notes, gmnotes, visibility, objectives, rewards, prerequisites}`, nested to eight levels, with `visibility` slugs and `player` for any player.

**Builds and commands**

- The `adventures` report skips the adventure scene when it counts or times scenes, and prints each scene's "from cast" figure beside its `combatants`.

**Upgrading**

- A present adventure key is checked for its shape at compile: a scene without an `id`, an entry stating none of its required keys, a `ref` outside `[address][#anchor]`, or two ids sharing a slug is an error.
- `data.sessions` is now `data.plannedSessions`, and the adventure scene's first objective replaces `data.goal`. Both old keys, the top-level `cast`, `locations`, `cultures` and `clock`, and fifteen older adventure keys still compile, deprecated.
- A revelation is an objective that clue rewards point at; the report's "must revelation" check is removed.
- The `adventures.vocabularies` lists `clueKinds` and `revelationKinds` are removed, and so are `data.gaps` and its report check.
