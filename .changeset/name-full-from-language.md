---
"@heroiclands/package-build": patch
---

**Content and notes**

- A note may leave out `name.full` and print its one configured language's name instead.
- A note naming its subject in several languages prints the name in its own language (`data.lang`, its culture or its parents); an `en` form is never the note's name.
- Pages and their link labels, the site infobox, compendium entries and folders, indexes, tables of contents, search and SQL `name.full` all read that name, and the note's file is never rewritten to hold it.
- A note with neither `name.full` nor a name in its language is an error at `name` (`frontmatter.name-unresolved`).
- `lint` warns when `name.full` only repeats the name in the note's language (`frontmatter.name-full-redundant`), and prints the content index's other warnings with it.
- A language's further names in a map are `aliases`, which may stand without `full`; `name.en` may be a map of `aliases` alone, and `full` or `demonym` under `en` is refused, because the English title is `name.full`.
