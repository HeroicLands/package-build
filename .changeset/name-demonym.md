---
"@heroiclands/package-build": patch
---

**Content and notes**

- A culture, folk, polity, region or settlement note may state `name.demonym`, the Rómandon word for one of its people.
- A demonym is searched and shown, but never resolves a link or makes a name ambiguous.
- A configured language's names may be a map of `full`, `demonym` and `other` instead of a list, so a language can state its own demonym; a list keeps working unchanged.
- The infobox shows a `Demonym` row after `Name`, and an `Other demonyms` row after `Other names` for the demonyms the note's languages state.
- Site search finds a note by its demonyms, and the metadata index carries them as `demonym` and `demonyms`.
- Demonyms, with their regular plural, and a language's map forms are set as Rómandon text in body prose.
- `data.english` is deprecated: the people's demonym is `name.demonym`.
- Linting refuses an empty demonym, or a demonym on a note that does not stand for a people.
- Linting refuses a map of names under `en`, and a map with an unknown key, an empty form, no `full` or `demonym`, or `other` without `full`.
