---
shortcode: guidesreferencepages
name: { full: "Reference pages and content indexes" }
type: doc
subType: howto
texinfo:
  parent: homepage-root
  after: [guidesicons]
---

# Reference pages and content indexes

A reference page gives readers an entry point into a group of notes. Author it
as a normal content note, so it has a stable Address, can link to its subjects,
and can be selected for the site or book. The JSON Lines content index serves a
different reader: build passes and tools use it to find notes, assets, names,
relationships, and generated document destinations.

The [content format](../content-format.md) defines note types, Address fields,
and links. The [command reference](../commands.md) gives the index and generated
page commands; [configuration](../configuration.md) defines their paths.

## Author an entry page

Use `type: doc` and `subType: reference` for an out-of-world lookup page. A
page introducing a content type conventionally uses that type as its
shortcode. Its body supplies the explanation, links, and any SQL tables a
reader needs:

````markdown
---
shortcode: affiliation
name: { full: Affiliations }
type: doc
subType: reference
data: { pack: none }
---

# Affiliations

Affiliations describe the groups a person belongs to and the offices they may
hold. Start with [[affiliation-watch|The Watch]] for a local example.

```sql
SELECT address.slug AS _ref, name.full AS "Name"
FROM notes
WHERE type = 'affiliation'
```
````

Where the page introduces a _group_ rather than a type, a `pagelist` fence
states the group by its tag and lists the pages carrying it:

````markdown
```pagelist {tag="key-concept" descriptions=true}

```
````

That keeps the entry page true as notes are written: a page joins the list by
carrying the tag, so nobody has to remember to add it here. A tag no page
carries is a build error naming the tag. See
[page lists](../authoring/links-and-markup.md#page-lists) for the attributes it
takes.

`data.pack: none` is appropriate when the page belongs on the site and in the
index but does not need a Foundry compendium entry. A documentation package
has no packs at all. A page with neither an authored body nor automatic
Dictionary or Glossary content is a stub: it remains in the index for data
references, but publishes no page address or anchors. Supply content before
publishing; use `draft` for prose still in progress. The [stub rules](../reference/format-details.md#a-stub-is-a-note-with-an-empty-body)
and [pack routing](packs.md) cover these cases.

## Write a character creation companion

A `doc` with `subType: chargen` describes the choices a player can make for one
culture. The culture note holds the occupations. The companion sets the odds
for each question. A household might earn its living carrying grain even if
the character keeps the granary accounts.

### Describe each occupation once

These two notes illustrate choices in the `thalorna` package. The weights are
examples. On an existing culture note, add `occupations` alongside its other
`data` fields.

```markdown
---
shortcode: khelathiclt
name: { full: Khelathi }
type: lore
subType: culture
tags: []
data:
  occupations:
    - key: porter
      name: Grain porter
      description: Moves sacks between the quay and the granary.
    - key: tallyclerk
      name: Granary tally clerk
      description: Records how much grain reaches the storehouse.
---

The granaries employ both porters and clerks.
```

Give each occupation a unique `key` within its culture. Keep that key when
you change the name or description. Changing `name: Grain porter` to
`name: Quay porter` updates both tables below. Each row still says `ref: porter`.

An optional `occupationNote` names a `being` of `subType: npc` that supplies
the mechanical details. The optional lists `skills` and `affiliations` hold
Addresses of skill and affiliation notes. A local trade can stand alone.

### Give the player choices

The companion uses two existing place notes, a settlement (`anlaghzetun`)
and a region (`aukhelathrgq`). The region lets a player choose a village
without a separate note for it. The example also links to the public
setting guide `khelathuadvguide` for this culture. A people's companion can
name its racial guide instead. Omit `guide` if the culture has none. The optional `packFolder` names the shared compendium folder.

````markdown
---
shortcode: khelathichargen
name: { full: Creating a Khelathi Character }
type: doc
subType: chargen
tags: []
data:
  culture: khelathiclt
  packFolder: adventurersguides
  guide: khelathuadvguide
  origins:
    - { key: granaries, place: anlaghzetun, name: Granary district }
    - { key: valley, place: aukhelathrgq, name: A farming village along the river }
  tables:
    - key: home
      kind: origin
      rows: [{ ref: granaries }, { ref: valley }]
    - key: household
      kind: household
      purpose: population
      when: { origin: granaries }
      die: 100
      rows: [{ ref: porter, weight: 80 }, { ref: tallyclerk, weight: 20 }]
    - key: trade
      kind: occupation
      purpose: adventurer
      when: { origin: granaries }
      die: 20
      rows: [{ ref: porter, weight: 12 }, { ref: tallyclerk, weight: 8 }]
---

Choose where you grew up.

```sql
SELECT name AS "Home"
FROM chargen_rows
WHERE chargenAddress = 'thalorna-note-doc-khelathichargen' AND tableKey = 'home'
ORDER BY ordinal
```

If you chose the granary district, choose how your household made a living
or roll a hundred-sided die.

```sql
SELECT rangeStart || '–' || rangeEnd AS "Roll", name AS "Household livelihood"
FROM chargen_rows
WHERE chargenAddress = 'thalorna-note-doc-khelathichargen' AND tableKey = 'household'
ORDER BY ordinal
```

For your own trade in the granary district, choose an occupation or roll a
twenty-sided die.

```sql
SELECT rangeStart || '–' || rangeEnd AS "Roll", name AS "Occupation"
FROM chargen_rows
WHERE chargenAddress = 'thalorna-note-doc-khelathichargen' AND tableKey = 'trade'
ORDER BY ordinal
```
````

Each query selects one companion by its full Address and one table by its
local key. `ORDER BY ordinal` keeps the order of the rows in the note. The
trade query prints the following table.

| Roll  | Occupation          |
| ----- | ------------------- |
| 1–12  | Grain porter        |
| 13–20 | Granary tally clerk |

The first weight covers rolls 1 through 12. The next eight results start at
13 and end at 20. The household table uses the same occupations with ranges
of 1–80 and 81–100. Players can choose any result on either table. The
tables never roll dice or change an Actor. Record the character's home, job
and skill values on the character.

### Check the tables

- A companion requires `data.culture`, the Address of a `lore/culture` note.
  A companion can contain just prose. A culture needs neither a companion
  nor an occupation list.
- Use public, finished sources for a public occupation catalog or companion.
  A GM-only or draft source in the character creation data causes a
  `chargen.visibility` error and stops the build. For example, check the
  place named by each origin.
- Give each origin a unique key and a place Address. Its optional `name`
  labels the choice. Each table has a unique key and at least one row. An
  unresolved Address produces a warning; unavailable origins and tables that
  depend on them are omitted from the index.
- An `origin` row names a local origin in `ref`. A `household` or `occupation`
  row names a key from the selected culture's occupations. A key from
  another culture cannot select its trade here.
- `when.origin` limits the entire table to one local origin. Explain the
  procedure and exceptions in the note body.
- Omit `die` and all weights for a choice list. To allow rolls, state
  `purpose: population` or `purpose: adventurer` and give a positive integer
  `die`. Give every row a positive integer `weight`. The weights must add
  up to the die size.

`package-build lint` points to the field that needs attention. For example,
a row with `ref: porters` fails because this culture lists `porter`. A weight
of 9 on the second trade row makes the total 21, so the error points to
`rows`. Restore 8 to cover the twenty possible rolls.

### List companions separately

The Adventurer's Guide index selects `type = 'doc' AND subType = 'settingguide'`.
A separate list selects `chargen`. Filtering on `data.culture` alone includes
both kinds of page, and racial guides as well. The following fence links to the companions for one culture,
including those with no tables.

````markdown
```sql
SELECT address.slug AS _ref, name.full AS "Character creation"
FROM notes
WHERE type = 'doc' AND subType = 'chargen'
  AND data.culture = 'thalorna-note-lore-khelathiclt'
  AND state = 'full' AND NOT list_contains(coalesce(tags, []), 'spoiler')
ORDER BY nameSort
```
````

Keep the visibility filters in a `notes` listing because a site can also
include GM pages and drafts. For the choices themselves, use the dedicated
[character creation relations](../authoring/links-and-markup.md#what-a-query-can-read).
Their public results exclude GM-only and draft material. Their column types
stay the same even when every occupation omits its skills. DuckDB infers the
types inside `notes.chargen` and `entries.chargen` from the available data.

### List racial guides separately

A racial guide introduces one people rather than a setting. It is a `doc` of
`subType: racialguide`, and it names the people's culture in `data.culture`.
It renders as the same kind of journal page as a setting guide. A page that
lists setting guides and racial guides in two tables selects each subtype on
its own. The following fence lists the racial guides.

````markdown
```sql
SELECT address.slug AS _ref, name.full AS "Racial Guide"
FROM notes
WHERE type = 'doc' AND subType = 'racialguide'
  AND state = 'full' AND NOT list_contains(coalesce(tags, []), 'spoiler')
ORDER BY nameSort
```
````

To list both kinds in one table, select
`subType IN ('settingguide', 'racialguide')`.

### Compare how the guides open

A setting guide may state the concept it is told through in `data.theme`. It
may describe its opening scene in `data.prologue` and the
description of the place that follows in `data.topothesia`. A racial guide
states none of these opening fields. The
[note-type reference](../reference/note-types.md#doc) lists their keys. One
query then shows every opening side by side, so that a new guide can differ
from the others.

````markdown
```sql
SELECT address.slug AS _ref, name.full AS "Guide", data.theme AS "Theme",
       data.prologue.type AS "Prologue", data.prologue.question AS "Question",
       data.topothesia.viewpoint AS "Viewpoint",
       data.topothesia.timeOfDay AS "Time of day",
       data.topothesia.vantage AS "Vantage",
       data.topothesia.primarySense AS "Primary sense"
FROM notes
WHERE type = 'doc' AND subType = 'settingguide'
  AND data.prologue IS NOT NULL
  AND state = 'full' AND NOT list_contains(coalesce(tags, []), 'spoiler')
ORDER BY nameSort
```
````

At least one note in the package must state each field, because DuckDB infers
the columns from the notes it reads.

## Link to the intended target

An Address identifies a package, system, type, and shortcode. In a normal
`[[link|label]]`, an omitted package means the current package and an omitted
system means `note`, the readable content. For example,
`[[affiliation-watch|The Watch]]` names the local readable note. An explicit
game system names an Actor or Item, and `none` names a systemless asset,
Scene, Macro, or Folder. A link to another package states all four segments:
`[[thalorna-note-affiliation-watch|The Watch]]`.

An image embed `![[image-watchcrest|Watch crest]]` defaults to system `none`.
Frontmatter Address fields take the defaults declared for their position; an
image field defaults to `none`, while most shared `data:` references default
to `note`. Use a complete Address in generated content and SQL comparisons:
`thalorna-note-affiliation-watch`, rather than its bare `watch` shortcode.
The [Address reference](../reference/format-details.md#addresses) lists the accepted
short forms and defaults.

## Generate a field reference from item builders

A package with Item builders can generate its Item frontmatter page from the
builder field declarations. Set `docs.itemFields` to give the page its title,
destination, and introductory prose:

```yaml
docs:
  itemFields:
    title: Item Fields
    out: assets/content/Reference/Item_Fields.md
    preamble:
      - These tables list the fields accepted by the configured Item builders.
```

```bash
package-build docs item-fields
package-build docs item-fields --check
```

When the output is under `paths.content`, the generator writes a complete
`doc/reference` note with a shortcode derived from the output filename, a
title in `name.full`, and `data.pack: none`. `docs.itemFields.frontmatter` can
add or override its envelope. Outside the content tree, the output is a
standalone Markdown page without note frontmatter. `--check` compares the
whole generated file with the committed copy and exits unsuccessfully when
they differ. A documentation package cannot declare Item builders or this
reference generator.

## Use the content index

Run the index command in a content package to produce
`build/content-index/<contentPackage>-metadata.jsonl`, or use the configured
`paths.contentIndex` directory:

```bash
package-build content-index
jq -r 'select(.type == "affiliation") | .name.full' \
  build/content-index/thalorna-metadata.jsonl
```

Each note record carries its authored frontmatter together with derived
`package`, `file`, `address`, `anchors`, and document destinations. Its `name`
is the map the note authors, the full name with every other form listed under
its language's code. It also has ASCII-folded `nameAscii` and `formsAscii`, the
listed forms by language, for searching names typed without diacritics, and
`lang`, the language the note is in, derived as
[a note's language](../reference/format-details.md#a-notes-language) describes.
A language note that `languages:` names carries its code as `languageCode`.
An affiliation carries `officeHolders`, each of its offices that a living
being holds with those beings' Addresses, leaving out any membership marked
`spoiler: true`, derived as
[office holders](../reference/format-details.md#type-affiliation) describes. Asset files under `assets/icons`, `assets/images`, and
`assets/audio` have records in the same index, identified by an `asset` block.
The index is disposable build output; regenerate it from the authored tree
when the content changes.

The record's `address.canonical` is the full Address. Its `address.slug` is a
local web link target. Each entry of `anchors` carries its `slug`, `name`, `line`,
`link` and `kind` — `prose` for an anchor the body declares, `event` for an
event's `id`, `entry` for the `id` of a scenario's scene or of an entry in its scenes — so a
note's events and entries are listed there beside its body anchors. A
dependency's events are resolved through this list and through each event's
resolved date under `resolvedDates.events`.

**Every Address in the file is an object**, wherever it appears — `address.canonical`,
`documentation`, an anchor's `link`, and every Address a note writes:

```json
{ "address": "thalorna-note-place-xerathia", "anchor": null, "anchorKind": null }
{ "address": "thalorna-note-lore-crown", "anchor": "founding", "anchorKind": "event" }
```

`address` is the full canonical Address, `anchor` the anchor's slug or `null`,
and `anchorKind` its kind, `prose`, `event` or `entry`, or `null`. A map keyed by
Address, such as a being's `affiliations`, keeps string keys: JSON keys are
strings, and no Address-keyed field takes an anchor. A package and every
package it depends on build with the same index format, since each reads the
others' published files. The SQL tables present each Address as a plain
string. A stub has `address: null` and `anchors: null`; its
frontmatter remains queryable. An Item or Actor note can have both a readable
`note` record and a game-system document destination. A generated
`documentation` pointer connects a system document to its readable note.
Consumers can use the index's own addresses and file paths rather than
reconstructing them from filenames.

## Set words as a dictionary and terms as a glossary

A language note's `data.words` supplies its Dictionary section automatically
on the site, in the Foundry journal and in the book. The dictionary is the
language's full word list, including inherited words, in one alphabetical
sequence with letter headings, field tags and one key. A language with absent
or empty `data.words` receives no Dictionary section.

The frontmatter states the words:

```yaml
shortcode: provnzlng
name: { full: Provenzal Language }
type: skill
subType: language
data:
  classModifiers: [f, m]
  fields:
    - { name: Love and its conduct, holds: "Longing, courtship and the courts of love." }
  words:
    - {
        form: solmère,
        class: n m,
        pronunciation: sol-MEH-reh,
        field: Love and its conduct,
        gloss: "longing; the ache for a person, a place or a time that is gone",
      }
    - {
        form: amère,
        class: n f,
        field: Love and its conduct,
        gloss: ["a beloved", "a sweetheart, in the songs"],
      }
```

A culture or affiliation's `data.glossary` supplies its Glossary section. It
contains only that owner's declared entries, so each culture and affiliation
using a language chooses its own common words and context meanings. Ranks
and offices stand in the affiliation's own sections; an explicit glossary
entry can name one, but a glossary does not draw in the whole ladder or list
of offices. A note with absent or empty `data.glossary` receives no Glossary
section.

The [worked culture glossary](../reference/format-details.md#glossary-terms)
uses all three reasons for an entry:

```yaml
data:
  language: skill-provnzlng
  glossary:
    - { name: solmère, common: true }
    - { name: amère, definition: "a sweetheart, in the songs" }
    - {
        name: blood-field,
        definition: "ground where a battle tore the boundary with the spirit world, and it did not close",
      }
```

`solmère` is part of this culture's core vocabulary: the words a player needs
to adventure there. With no `definition`, it carries the senses and class of
the dictionary word and links to that word's entry. `amère` supplies a context
meaning, which takes the place of its dictionary senses while retaining the
word link and class. `blood-field` supplies a gloss for a term outside the
dictionary. Common marks belong to the glossary's owner; dictionaries mark
nothing common. There are no setting-wide dictionary or glossary pages.

The generated sections follow the note's authored text. A heading with
`{#dictionary}` or `{#lexicon}` receives the Dictionary list, and a heading
with `{#glossary}` receives the Glossary list, after the authored text in
that section. This preserves an introduction or loanword discussion under
an anchored heading:

```markdown
# Lexicon {#lexicon}

The tongue of Provenzia, whose _solmère_ is its own word.
```

The list is generated once under that heading. Without such a heading, the
build supplies **Dictionary** or **Glossary** at the end of the note.

### Custom views

An `sql` fence with `layout=dictionary` or `layout=glossary` can add a custom
view of the same `dictionary` and `terms` relations. This one selects only a
culture's common entries:

````markdown
# Words Everyone Knows {#common-words}

```sql {layout=glossary section-level=2}
SELECT * FROM terms WHERE owner = 'thalorna-note-lore-provenzianclt' AND common
```
````

The `terms` relation also holds ranks and offices for custom queries. The
default Glossary section selects only rows arising from its owner's explicit
`data.glossary` entries, including an entry naming a rank or office. The
[layout guide](../authoring/links-and-markup.md#dictionaries-and-glossaries)
describes query options and rendering.

`package-build content-index` writes both relations beside the index. To
read a culture's own entries with `jq`:

```bash
jq -r 'select(.owner == "thalorna-note-lore-provenzianclt") | .name' \
  build/content-index/thalorna-terms.jsonl
```

The [format reference](../reference/format-details.md#dictionaries-and-glossaries)
gives every column and rule.

## Resolve another package

In a Foundry package, declare a content-bearing dependency under
`relationships`, then fetch its published index before a build that links into
it:

```bash
package-build deps fetch
```

The fetch stores the versioned metadata in `paths.metadataCache`. A local
dependency build can be read with `package-build deps fetch --from <path>`.
The dependency's published manifest advertises its metadata URL. A build
reports a missing index instead of downloading it while rendering. A
relationship with `contentIndex: false` is for a Foundry dependency whose
content is not addressable from this package. See the
[dependency configuration](../configuration.md#relationships) for the
declaration and cache rules.
