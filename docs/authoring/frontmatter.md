---
shortcode: authoringfrontmatter
name: { full: "Frontmatter and system blocks" }
type: doc
subType: howto
texinfo:
  parent: homepage-root
  after: [authoringfirstnote]
---

# Frontmatter and system blocks

HeroicLands notes begin with YAML frontmatter. A file is recognized as a note when its opening frontmatter has nonempty `shortcode` and `type` values. Ordinary Markdown files need neither. Keep top-level keys in this order, omitting keys that do not apply: `shortcode`, `name`, `type`, `subType`, `description`, `tags`, `texinfo`, `commands`, `data`, `dnd5e`, `hm3`, `sohl`. Any other top-level key is an error at its own line, naming the closed vocabulary and the declared key it was most likely meant to be. The [note-type reference](../reference/note-types.md#top-level-keys) says what each one means.

```yaml
---
shortcode: harbor
name: { full: Harbor, en: [The Harbor] }
type: lore
subType: economy
description: A sheltered trading port.
tags: [draft]
data: {}
---
```

For a field declared as a map, `{}` and `[]` both mean that the note authors no
entries. The property editor can save a cleared map as `[]`. The content index
retains the authored value, so consumers may encounter either an empty object or
an empty array and must read both as an empty map. A scalar-or-map field also
reads `[]` as an empty map. A data field can require specific entries when it is
present as a map; the checker accepts `[]` without checking those entries. A
populated array is not a map; use named entries for a populated map.

`name` is a map. Its `full` is the display name: the name a page, a compendium entry and an index print, a nonempty string where the note writes it. It is the title English text uses: a Rómandon name for an in-world subject, an English one for an English-named subject. Every other name the subject goes by is listed under the code of its language, a code [`languages:`](../configuration.md#languages) declares, or `en`, which needs no declaration. A configured language states its standard form as `full` in a map. Every form under `en` is an English alias of `full`; an alias is a declared name form, matched and searched as any form is, and `en` never repeats `full`. Besides `full`, the language codes and `sort`, `name` accepts `demonym`, and a character's `given` and `clan`; any other key under `name` is an error at its line. The note infobox lists every form directly beneath the full name.

A note may leave `full` out and print the name in its language instead: the standard form of its one configured language, or, where it names its subject in several, the standard form under the note's own language, which `data.lang`, its culture or its parents state (below). `en` is never the note's name: an English-named subject writes `full`. A note with neither `full` nor a name in its language is an error at `name`, never a guess. A `full` that repeats the name the note would print without it is a warning: leave it out. The content index carries the name as `name.full`, so every page, table and query reads it there, and the note's file keeps what it says.

```yaml
name: { vyl: { full: Andara, aliases: [Andar] } } # prints Andara
```

```yaml
name: { vyl: { full: Tora }, tar: { full: Kesh } } # prints Kesh
data: { lang: tar }
```

`demonym` is the Rómandon word for one of the people a note stands for, as `Vilérian` beside `Viléria`. Only a note that stands for a people states it: a `lore` note of subType `culture` or `folk`, an `affiliation` of subType `polity`, or a `place` of subType `region` or `settlement`; on any other note it is an error at its line. A demonym is searched, shown in the infobox's `Demonym` row and set as Rómandon text in body prose, but it is not a name: it never resolves a link or a name span, and many notes may state the same demonym without making a name ambiguous.

A configured language writes its names as a map: `full`, the name as that language writes it; `demonym`, its word for one of the people; and `aliases`, its further declared name forms. The map states at least one of the three, and `aliases` stands without `full` where the title comes from `name.full`. Its forms are `full` followed by `aliases`, so `vyl: [Vileira, Vileir]` and `vyl: {full: Vileira, aliases: [Vileir]}` list the same forms. Non-English lists are deprecated: lint and content builds warn with `frontmatter.name-list-deprecated`, showing the equivalent map. Remove an empty list. Under `en` the map holds `aliases` alone, so `en: [The Harbor]` and `en: {aliases: [The Harbor]}` say the same; `full` or `demonym` under `en` is an error, because the English title is `name.full` and the English demonym `name.demonym`. There is no `name.aliases`. A language's demonym follows the same scope rule as `demonym`. See [format details](../reference/format-details.md#frontmatter-has-three-regions).

```yaml
name:
  full: Viléria
  demonym: Vilérian
  vyl: { full: Vileira, demonym: Vileiran, aliases: [Vileir] }
  tar: { full: Vilerra }
```

`sort` gives the form the name takes in an index, such as `Black Flame, The` or `Hilvan, Doran`. `sort` files the note wherever notes are ordered by name — the book index, page lists, generated lists of related notes, and the `nameSort` column of the `entries` relation — and is the note's entry text in the book index. Every other list still displays the `full` name. A note with no `sort` files and indexes by its `full` name. For `name: {full: The Black Flame, sort: "Black Flame, The"}`, the book index prints _Black Flame, The_ under **B**, and a page list prints _The Black Flame_ at the same place.

A person with nicknames lists them in the language they are said in:

```yaml
name: { full: Johnathan Lewis, en: [John, Long John], vyla: { full: juan juis } }
```

A people with a name of its own gives its name as `full` and its own name first under its language. Another people's name for it, an exonym, goes under that people's language:

```yaml
name: { full: Grass People, tenl: [tenlaya], kiic: [kitchek] }
```

Names match whatever their case: `Harbor`, `harbor` and `HARBOR` all name the note above, and every form is matched the same way. Display keeps the case the note writes. Two notes whose forms differ only by case are one ambiguous name, reported wherever the name is used.

`data.lang` states the language the note is in, as a code `languages:` declares or `en`. Any note may state it. A note that does not takes its language from its `data.culture`'s language, then from its `data.parents`, nearest first, then `en`; see [a note's language](../reference/format-details.md#a-notes-language). A culture note's language is how the notes of its people find their tongue:

```yaml
---
shortcode: grassfolk
name: { full: Grass People, tenl: [tenlaya] }
type: lore
subType: culture
data: { lang: tenl }
---
```

`description` is the short page summary. `tags` hold draft state and descriptive labels. The note type's classification belongs in `subType` where it is declared. `data` holds facts about the subject shared by systems. A YAML comment is the place for an author-only note: commented values remain valid YAML but do not enter the content index or generated documents.

## Adventure fields

A scenario may describe an adventure in its `data` block. Each field is
optional, and an adventure that is only an idea compiles. The format is strict
about the shape of what is written, and never requires that anything be
written. The structural lint at compile checks only what is present:

- A scene states its `id`.
- A location, culture, prerequisite, reward or environment entry states a `ref`
  or a `text`. A cast entry states a `ref`, a `name` or a `text`, and an
  obstacle a `ref`, a `text` or a `cast`. A subject states a `kind` or a
  `text`.
- A cast entry's `count` is a whole number from 0 up. In an obstacle's `odds`,
  a `prob` is a number from 0 to 100, and a `unit` is `round`, `minute`,
  `hour` or `day`.
- No two frontmatter ids share a slug.

One scene stands for the whole adventure. Its `role` is `adventure`, and its
id is `SX` by convention. Its first objective names the adventure's question. It holds the cast, places and cultures of the whole
adventure, the antagonist's clock and the environment. Its prerequisites are
what the whole adventure needs, and its rewards and obstacles can come in any
scene. Every other scene is a playable scene. Beside `scenes`, a scenario's
`data` holds `shape`, `plannedSessions`, `subjects`, `party`, `parents` and
`packFolder`.

A scene's `objectives` say what it is for, as a quest log lists them. An
objective is `{id, ref, name, notes, gmnotes, visibility, objectives, rewards,
prerequisites}` and states a `name` or a `ref`. `notes` are seen by whoever
sees the objective, and `gmnotes` by the GM alone. `visibility` lists slugs
naming classes of players, with `player` for any player; empty or absent, the
objective is the GM's alone. Sub-objectives nest to eight levels. Whether an
objective is achieved is the GM's call, recorded in the virtual tabletop.
Players see objectives by their visibility, and the notes that rewards name;
every `text` in the adventure is GM-facing. A scene's `maps` name map notes, or
`image` Addresses for plain pictures, each as a bare Address or
`{id, ref, name, text}`; the adventure scene's map covers the whole adventure.

The `adventures` report gives advice, and runs only on request. It checks words
against the package's configured vocabulary, and checks `party.assumes` counts
as positive integers. The default capabilities are combat, healing, stealth,
social, lore and travel. It warns at a playable-scene key on the adventure
scene, such as `minutes` or `leads`.

```yaml
data:
  shape: hub
  plannedSessions: 2
  subjects:
    - { kind: intrigue }
    - { kind: violence, text: "One fight, off the page" }
  party:
    assumes: { social: 2, lore: 1 }
    archetypes: [investigator]
  scenes:
    - id: SX
      title: The Stolen Seal
      role: adventure
      objectives:
        - { name: Can the group recover the seal?, visibility: [player] }
        - id: R1
          name: Learn who holds the seal
          gmnotes: The rival
          visibility: [player, investigator]
          objectives: [{ name: Question the witness, visibility: [player] }]
      cast:
        - { ref: being-rival, role: antagonist }
        - { ref: affiliation-guild, role: split, text: The masters side with the rival }
        - { name: Hired thugs, role: antagonist, count: 3 }
      locations:
        - { ref: place-harbor, role: start }
        - { id: P1, text: The vault, role: area }
      prerequisites:
        - { ref: scenario-first, text: The group has played The First }
      obstacles:
        - id: wolves
          kind: encounter
          cast: [{ ref: being-wolf, count: 4 }]
          odds: [{ scene: S1, prob: 10, period: 1, unit: hour }]
      clock:
        - { event: Rival arrives, sign: Footsteps, day: 1, time: dusk }
      environment:
        when: { season: autumn }
        conditions: { weather: Cold rain, safety: risky }
    - id: S1
      title: Arrival
      role: opening
      kind: investigation
      session: 1
      minutes: 40
      leans: [social, lore]
      leads: [S2]
      obstacles:
        - {
            id: PZ1,
            kind: puzzle,
            ref: "#P1",
            text: The seal's lock,
            without: Forcing it costs an hour,
          }
      rewards:
        - { id: C1, ref: "#R1", text: A witness saw the rival at dusk }
    - id: S2
      title: Confrontation
      role: climax
      kind: confrontation
      session: 2
      minutes: 40
      combatants: 7
      fought: true
      leans: [combat]
      prerequisites:
        - { ref: "#R1", text: The group knows the rival holds the seal }
      obstacles:
        - id: thugs
          kind: encounter
          cast: [{ name: Hired thugs, role: fighter, count: 3 }]
      rewards:
        - { ref: scenario-next, text: The guild's debt, condition: The seal is recovered }
```

`combatants` counts individually resolved participants, including heroes and
individually handled opponents. A crowd run as one unit or an abstract contest
counts one to three. The report prints a "from cast" figure beside it: the
counts of the scene's planned obstacle cast, plus four planned heroes. A
scene's `minutes` are an estimate that covers its obstacles. A role entry's
bare shortcode names a being in `cast`, a place in `locations` and a lore note
in `cultures`; any other type is written with its type. A cast entry's `name`
is what the GM calls the individual or group, and its `count` how many are
present. A scene entry's `ref` is `[address][#anchor]`: the address carries its
type, and a `ref` naming an anchor in this note is quoted, as `"#R1"`. An
obstacle with `odds` is a random encounter. On the adventure scene, an odds row
names the scene it applies to, and a row with no `scene` applies to every
playable scene. The scenes and the subjects feed the report and do not appear
in the infobox. The infobox shows one cast, one list of places and one list of
cultures, each the union over every scene, with each entry's role and count,
and the assumed counts appear in the **Designed for** row. Twenty-one keys are
deprecated: `goal`, `sessions`, `cast`, `locations`, `cultures`, `clock`, `factions`,
`lore`, `items`, `follows`, `party.size`, `genres`, `overhead`, `tone`,
`themes`, `content`, `antagonists`, `leads`, `puzzles`, `areas` and
`revelations`. They compile, and the report names what replaces each. Nothing
reads them, except that a deprecated `cast`, `locations` or `cultures` list
joins the union the SQL tables, the infobox and the site search show.

## Scenario pitches and cultures

Use a scenario's `description` to pitch it to a GM choosing what to run. Lead
with the playable situation, what the party might do and the interesting
choice. One or two sentences can convey the kind of play and its stakes. Put
the resolution and detailed instructions in the body.

- Adventure: “At the only well for forty miles, the fort's lord drinks first and offers the party his cup. The caravan needs water, but its guides distrust the fort.”
- Campaign: “Rival claimants seek allies as the river towns prepare for war. The party can unite the towns or decide which claim to support.”
- Encounter: “A guard offers to open the gate if the party leaves its weapons behind. The alarm is already sounding.”

List each culture that participates or has a meaningful connection to the
premise, stakes, choices or consequences. An incidental NPC's ancestry alone
does not establish relevance. Each value names a `lore/culture` note. Omit the
field or write `[]` when no association is recorded. These associations are
independent of locations, cast and parent campaigns.

```yaml
type: scenario
subType: adventure
description: A caravan needs water at a fort whose lord offers the party his cup.
data:
  scenes:
    - id: SX
      role: adventure
      locations: [place-harbor]
      cultures: [harborfolk, uplandfolk]
```

A culture's GM companion can list finished adventures and campaigns with this
query. In package `demo`, `harborfolk` canonicalizes to `demo-note-lore-harborfolk`.
Replace the example Address with the culture's canonical Address.
`_ref` links each title, and `list_contains` returns a scenario once even when
its culture appears more than once. The tables read `data.cultures`,
`data.locations` and `data.cast` as the Addresses the entries of every scene
name, each obstacle's cast included. A `{ref, role}` entry is matched by its
`ref`, and an entry with only `name` or `text` is left out. Tag the directory page `gm` to include GM
scenarios. SQL on a public page and the main book omit them.

````markdown
```sql
SELECT name.full AS "Scenario", subType AS "Kind", description AS "Pitch", address.slug AS "_ref"
FROM notes
WHERE type = 'scenario' AND subType IN ('adventure', 'campaign')
  AND state = 'full'
  AND list_contains(data.cultures, 'demo-note-lore-harborfolk')
ORDER BY nameSort
```
````

The secret marks are spoiler marks. A secret block, section or span, the `gm` tag, `spoiler: true` and an audience that is not the public mark content that a reader who wants to be surprised should skip, like the spoiler warning on a review site. They never restrict anyone: the repositories are public, anyone can read any note, and anyone can be a Game Master. The reader chooses. Each surface marks the content in its own way. A secret block is an expandable spoiler on the website, a secret section in Foundry and a labelled box in the book. A `gm`-tagged note is published on the website with a banner saying it holds spoilers, its Foundry documents take default ownership set to the Game Master, and the main book omits it. An untagged adventure shows players only its Player objectives list; its other objectives are spoilers left out of those views. Anyone who opens the element or reads the source reads the marked content.

Use `tags: [gm]` for a spoiler note, one intended for the GM. A `gm` note is of specific interest to Game Masters, such as how to run a game, an adventure or a race, and is wholly a spoiler, so spoiler blocks are not allowed inside it; a spoiler in general is any note or section that might give away too much. The website publishes the note with an automatic spoiler banner. Foundry puts its documents in their ordinary packs with default ownership set to the GM alone; an explicitly declared private pack remains available. The main book excludes GM notes; an optional [GM companion](../guides/book.md) prints the matching notes. A GM note cannot contain secret blocks, secret sections, or inline `.spoiler` spans; the whole note is already marked. Frontmatter references marked `spoiler: true` are separate and remain available. GM identities appear in the published dependency index, and references to them use ordinary links. See [references to secret subjects](links-and-markup.md#references-to-secret-subjects).

The formatter keeps a collection on one line when the full line is under 100 characters. Longer collections use full YAML block form. Run `package-build format --write` to apply key order and collection formatting.

## Shared facts and game mechanics

The [note-type reference](../reference/note-types.md) lists every field accepted under `data`, including the shared `id`, `pack`, `packFolder`, `harnworld`, `banner`, and `seeAlso` fields. A type such as `being` also has its own fields, including `homes` and `affiliations`. `culture` is shared by `being`, `vehicle`, `place`, `affiliation`, `lore` and `doc`: it names a `lore` note of `subType: culture`, is required on a `doc` of subtype `settingguide` or `chargen`, and is inherited down `data.parents` by places and affiliations. See [culture in the index](../reference/format-details.md#culture-in-the-index). A field absent from a type's vocabulary is a lint error; an unrelated field is not silently repurposed.

An affiliation can name a headquarters in `data.seat`, or, when it has no seat,
list the places where it is active in `data.range`. For example,
`range: [place-valley, place-harbor]` prints **Active in** with links to those
places. Range is optional. A populated seat together with a range key is an
error, even when the range is empty,
as is a range naming a being or an affiliation. Political subordination belongs
in `data.parents`.

A being names each membership under `data.affiliations`. Ordinary members
state a rank from the body's ladder, such as
`affiliation-council: { rank: 1 }`. An appointed officeholder may instead write
`affiliation-council: { office: Chancellor }`, provided the council declares
`Chancellor` in its offices. This prints **Chancellor by appointment** with no
ladder standing. Empty memberships and unknown offices are errors. A ranked
officeholder states both values, such as `{ rank: 1, office: Chancellor }`.

A membership that is a spoiler for players is marked `spoiler: true`, as in
`affiliation-nightcourt: { rank: 3, spoiler: true }`. The infobox, the body's
office-holder list, the public index and the public compendium leave the entry
out, and the GM's surfaces keep it. Do not name the body elsewhere in the
being's public text. Four mentions are errors: a `data.socialTies` entry for
the body, a `data.seeAlso` entry for it, a wikilink to it in the being's prose,
and an entry of the body's own `holders` list naming the being. A wikilink is
exempt inside a `:::spoiler` block or a `.spoiler` section; an inline
`[text]{.spoiler}` span is not an exemption. The body's name in plain text is
not checked. Prose about the membership belongs in a `:::spoiler` block.

A being's `data.archetypes` names the roles it can fill in an adventure. Choose every specific role that fits, such as `entertainer` for a performer or `guildsperson` for someone whose professional training or connections matter. Use `[commoner]` when no specific archetype fits. `commoner` cannot share the list with another value. The [archetype reference](../reference/format-details.md#actors) defines the available roles.

A being's look is stated in a closed vocabulary. `data.gender` and `data.frame` take one word each, as do `data.appearance.eye_color`, `hair_color`, `skin_color`, `hair_texture`, `hair_style`, `facial_hair`, `face_shape`, `ears`, `nose`, `brow` and `mouth`; `data.appearance.complexion` takes a list of words, `[]` where no condition is established, and is required once a being states an appearance. A value outside a field's list — a variant spelling such as `gray`, a word from another field's list, or an empty string — is an error naming the words the field takes. Leave a field out when the fact is unrecorded. `data.appearance.gill_slits` is an optional nonnegative whole number of visible breathing openings per side at the sides of the neck or body, for air or water; zero or omission means none. `data.appearance.extra_features` lists the visible physical marks no word covers, each a short plain description of one, such as `a burn scar on the left forearm`. `data.portraitSettings` states the model, seed, age band and optional extra details for the prompt. `data.portrait.prompt` holds the exact positive text used for a portrait, and `data.portrait.negativePrompt` holds its separate negative text where applicable; a being with no portrait states no `portrait` block. The [look reference](../reference/format-details.md#a-beings-look) gives every word and what it means.

A culture's `data.appearanceProfile` requires `facial_hair_genders` beside
`facial_hair` weights. The list selects the genders that receive a weighted
draw. These profile excerpts show all genders and no genders:

```yaml
facial_hair: { full_beard: 1 }
facial_hair_genders: [female, male, nonbinary, none, other]
```

```yaml
facial_hair: { none: 1 }
facial_hair_genders: []
```

See [appearance profiles](../reference/format-details.md#appearance-profiles)
for the complete declaration and inheritance rules.

A being lists the items it has in `data.items`. A culture lore note lists the
items its people typically carry in the same field. Each entry describes one item
in game-neutral terms first, and each game system adds its own values second.

```yaml
data:
  items:
    - { key: tndrbx, model: miscgear-tndrbx }
    - key: bktlrg
      model: containergear-bucketleat
      data: { weight: 8, value: 12, quantity: 2 }
      sohl: { system: { maxCapacityBase: 30 } }
      hm3: { type: miscgear }
    - key: climbing
      model: skill-climbing
      sohl: { system: { masteryLevelBase: 62 } }
      hm3: { system: { masteryLevel: 62 } }
    - key: apron
      name: Leather apron
      type: miscgear
      data: { weight: 1, value: 100, durability: 3 }
      sohl: {}
```

An entry takes these keys:

- `key` is required. It identifies the entry within the list, so two entries
  with the same model are two items.
- `model` names an item note by its `note` Address, such as `skill-climbing` or
  `commons-note-miscgear-tndrbx`. The note belongs to this package or to a
  module it requires, directly or through another module. An entry with only
  `key` and `model` takes everything from the note.
- `name` overrides the note's name.
- `type` is the note type of an inline item, which is an entry with no `model`.
  An inline entry states `name` and `type`.
- `data` holds game-neutral values over the note's own `data:`: `kind`, `icon`,
  `weight`, `value`, `quality`, `durability`, `quantity` and `masteryLevel`.
  `quantity` is allowed on weapons, armor and containers too.
- `sohl`, `hm3` and `dnd5e` each mirror the note's block for that system. A
  block holds `type`, the Item type that system makes of the item; `img`, the
  item's image there, or `null` for none; and `system`, values merged over that
  system's Item data.
- `chance` is the percent chance that a culture or occupation item is drawn for
  a generated person.

A system gets the item only when the model note or the entry carries that
system's block. An empty block, such as `sohl: {}`, asks for the system's item
with all its defaults. A system with no block on the note or the entry makes no
item for that entry. The values stack in this order, each over the one before:
the system's defaults, the note's `data:` and block, the entry's `data`, and the
entry's block.
When the entry's block names a different `type`, the item drops any field from
the note that the new type does not declare. A field the entry writes that the
type does not declare is a build error.

Attributes and armor locations mean something different in each system, so they
belong only in a system's own `items` list, such as `sohl.items`. Skills,
mystical abilities, traits, mysteries, gear and every other item go in
`data.items` when a neutral note exists for them, and in a system's `items` list
when only that system's catalogue has them. A membership in an affiliation is written in
`data.affiliations`, never in `data.items`. The `data.items` entries are the
being's inventory on its pages, and a system's own `items` list never shows
there.

An item note (`weapongear`, `armorgear`, `containergear`, `miscgear`,
`projectilegear`, `concoctiongear`, `affliction`, `trauma` or
`mysticalability`) states `kind` in its `data` block. `kind` is one of
`weapon`, `armor`, `clothing`, `container`, `miscgear`, `projectile`,
`concoction`, `elixir`, `potion`, `simples`, `disease`, `poisontoxin`,
`maladiction`, `physcond`, `quirk`, `disorder`, `privation`, `fear`,
`language`, `script`, `arcaneability`, `spell`, `psychicgift`, `incantation` or
`divination`. A `key` is unique within `data.items` and within each system's
`items` list. See [items in a note](../reference/format-details.md#items-in-a-note).

For each actor, `data.items` sets the initial order. An entry in the actor's
system list replaces the `data.items` entry with the same key, in place. Other
system entries follow in the order they are written. A system list names a model
from the system's item catalogue or from an item note.

The same rule holds for a note's own documents. A note makes an Actor or an Item
in a system only when it carries that system's block, and `sohl: {}` is how an
author asks for a system's document when all its defaults are right. A note
makes no document in a system it has no block for. Its JournalEntry is made in
every case.

A `sohl:`, `hm3:` or `dnd5e:` block holds values for that Foundry system. Its `system:` child contains values sent to the system's DataModel. The system block can override shared routing and art where the declared field permits it. `data.pack` and `data.packFolder` are shared routes; a system-specific route belongs in that system block. The [detailed mapping reference](../reference/format-details.md#mappings-every-type-shares) and [system-block explanation](../reference/format-details.md#frontmatter-has-three-regions) cover precedence and emitted fields.

One body describes the subject for both systems. A being's `{#appearance}` and `{#dossier}` sections feed SoHL Actor `system.appearance` and `system.dossier`, and HM3 Actor `system.description` and `system.biography`. An Item's `{#description}` page becomes a shared JournalEntryPage. Its resolved `@UUID[...]` pointer is stored in SoHL Item `system.docHtml` and HM3 Item `system.description`. An Item with no `{#description}` anchor uses its first page. Other H1 pages remain linkable.

## Suggested reading

Use `data.seeAlso` for deliberate cross-references. Each list entry has a required
`address` naming another note and an optional `gloss`: a short phrase explaining
why to follow it. The list keeps the order you write.

```yaml
data:
  seeAlso:
    - address: lore-harborhistory
      gloss: The founding of the port
    - address: place-breakwater
    - address: thalorna-note-lore-searoutes
      gloss: Routes beyond the bay
```

Here the harbor history comes first, the breakwater needs no explanation, and
the sea routes belong to the declared `thalorna` dependency. Write bare Addresses,
without wikilink brackets or anchors; include the note type, since this field
has no default type. Local references default to this package and the `note`
system. A reference must resolve in this package or a declared dependency.
An unresolved address, duplicate destination, or reference to the note itself
is an error at that entry's address.

The website places these links and glosses in a **See also** group ahead of
inferred connections in **Related**. A destination also found among backlinks
or mentions appears only in See also. Foundry journals and books append a
**See also** section. An omitted or empty list adds no section or group.

## Sites

A place lists sites in `data.sites`, including sites without their own notes.
Each row states its name, location, type and condition. Occupants, population
and notes are optional; an `other` type requires notes. For example:

```yaml
data:
  sites:
    - site: Old tower
      location: place-valley
      type: ruin
      condition: ruined
    - site: High nest
      location: place-valley
      type: nest
      condition: intact
      population: { actual: 20 }
```

A matching site note supplies its own facts, and the row supplies missing
values. Conflicting values are errors. Put a site whose existence is secret in
a GM note, not a public row. See [site lists](../content-format.md#site-lists)
for the field and value lists.

## Population figures

A place, an affiliation, or a settlement row states a population as a map with
`actual` and optional `apparent`. An affiliation's `population` counts members;
a polity's `territorial_population` counts residents. A settlement's `actual`
may be `null` when unknown or zero when abandoned. For example:

```yaml
data:
  population: { actual: 1200, apparent: 800 }
  territorial_population: { actual: 4000, apparent: null }
  settlements:
    - settlement: East Farm
      polity: affiliation-council
      type: homestead
      population: { actual: 100, apparent: 0 }
      market: subsistence
```

Omit `apparent` when the public count equals `actual`. An explicit zero is
shown as zero; explicit `null` makes the public count unknown. Numeric strings
accepted by the number fields are normalized to numbers in published output.
Checks and calculations use `actual`, including requirements for a populated
settlement and the limits on a polity's territory. The apparent value does not
satisfy an actual-value requirement. The map is closed: for example,
`population: {apparent: 100}` is an error at `data.population` because `actual`
is required.

Public tables, infoboxes and indexes use the effective apparent figure. A
published index materializes `apparent`; when the figures differ, it sets
`actual` to `null`, so a dependent package cannot recover the private actual
figure from that index. Public expressions and SQL use
`data.population.apparent`; calculations that require the real count use
`data.population.actual` in a private context. A Foundry compile with differing
figures provides a small GM population entry in a compiled, system-neutral
JournalEntry pack. When there is no private pack, the entry uses a secret section
in an ordinary pack. The section keeps the facts out of a player's default view but
does not restrict access to the raw entry; a private pack sets its default ownership to GMs.
An absent or ambiguous destination stops the compile before
writing. The entry contains the actual and apparent figures; an existing private or GM-tagged entry that
already provides them needs no duplicate.

Keep private counts out of public prose and other independently published facts.
A secret-styled passage is presentation, and household figures or published
totals can reveal a count. State a differing or unknown `apparent` on every
population whose actual count is private.

## Place governments

A place may state its governing affiliation in `data.government`. The field type is `Address`, with `affiliation` as the default target type when the type is omitted. Use either a local shortcode or a fully qualified affiliation Address from this package or a fetched dependency:

```yaml
data:
  population: { actual: 1200 }
  government: crown
```

Write `government: null` for **complete anarchy**. Omitting the key leaves government unspecified. Null is retained in published metadata and displayed as “Complete anarchy” in website, Foundry and book infoboxes; an omitted key has no Government row. A reference displays a link to the governing affiliation.

| Population             | Government          | Governance advisory              |
| ---------------------- | ------------------- | -------------------------------- |
| Positive, except sites | Omitted             | Warning at `data.population`     |
| Any, for sites         | Omitted             | None                             |
| Missing, zero or null  | Omitted             | None                             |
| Any                    | Explicit `null`     | None; complete anarchy           |
| Any                    | Affiliation Address | None; the reference must resolve |

A settlement with a positive population requires a government that resolves to a polity or lineage. The advisory and explicit anarchy rules apply to other place subtypes. Empty strings, numbers, lists, undeclared map keys, references to another note type and unresolved references are errors. They do not declare anarchy. `parents`, containment and capitals do not supply a government, with one exception: a `district` that omits the key falls under the government of its nearest parent that states one, and is treated as stating that value, so it receives no advisory. An explicit value on the district, `null` included, is its own. The generated **Governed by** and **Governed places** sections use the explicit references and these inherited ones.

A settlement governed by a lineage appears in no polity settlement table, membership, listed total or urban share, and cannot have an authored row in any polity’s table. Polity territorial totals and settlement tables remain polity-scoped.

These two notes declare a lineage and its village seat:

```yaml
type: affiliation
subType: lineage
shortcode: riverclan
name:
  full: River Clan
data:
  seat: place-rivervillage
  governance:
    ranks:
      - { level: 0, title: Excluded, description: Excluded from the clan. }
      - { level: 1, title: Member, description: A member of the clan. }
      - { level: 2, title: Elder, description: An elder of the clan. }
    offices:
      Elder:
        description: Leads the clan.
        heldBy: 2
```

```yaml
type: place
subType: settlement
shortcode: rivervillage
name:
  full: River Village
data:
  government: affiliation-riverclan
  type: village
  population: { actual: 200 }
  market: local
  notes: A village by the river.
```

### Private references

Public typed Address fields may name GM-tagged notes. The secret reference form marks a government, seat, home, settlement location, or skill separately; memberships use their own documented `spoiler: true` standing. Parent references use ordinary Addresses.

A place can mark its government as a spoiler with `government: {ref: affiliation-council, spoiler: true}`. An affiliation can mark its seat as a spoiler with `seat: {ref: place-vale, spoiler: true}`. A being can write `homes: [{ref: place-vale, spoiler: true}]`, and a settlement row can write `location: {ref: place-vale, spoiler: true}`. A skill model in `sohl.items` or `hm3.items` can use `model: {ref: skill-language, spoiler: true}`; an affiliation can put the same wrapper in `sohl.system.commonSkills`, `sohl.commonSkills`, or an embedded affiliation item’s `sohl.items[].system.commonSkills`. Use the ordinary Address form for a public relationship. The map takes exactly `ref` and `spoiler`: the reference must name the field's accepted note type, and the marker must be the boolean `true`. A missing destination produces a warning.

Public metadata, SQL, infoboxes and generated relationship lists omit the secret field. A district inherits its parent's secrecy marker with its government. This does not mean anarchy, change any population, or remove the actual reference from local validation and calculation. Private infoboxes show actual linked references, and a private SoHL affiliation Item stores the seat's place shortcode.

A public note's journal supplement includes its hidden relationships even when its populations are equal and its body contains no secret prose. A private destination is preferred; an ordinary destination holds the facts in a secret section. An existing private journal containing the actual fields supplies those facts directly. Population supplement identities stay stable.

Notes tagged `gm`, including their companion documentation identities, appear in the published metadata index. Dependencies can resolve their addresses. Secret relationships remain omitted from public fields.

## Publication and summaries

A note infobox draws from shared `data`. A being profile shows its top-level `subType` as `Type: Character`, `Type: NPC`, or `Type: Creature`. A system infobox draws from the system's fields, and a mapped system with no document says “Not available.” The same authored body appears in Foundry, on the website, and in the book; the book places boxes after the authored body, Foundry appends one page per box, and the website places boxes in its responsive side rail. [Infobox details](../reference/format-details.md#the-infobox) describe field order and empty values.

A polity may omit a listed settlement’s location, holder and notes when they
are unknown. A supplied location must resolve to a place; a holder is a
nonempty name or a resolving Address. Supplied notes must be nonempty. The [settlement table reference](../reference/format-details.md#a-politys-settlements-table) describes the row.

A settlement row or note can state an exact `households` count and its primary
livelihood in `economicFocus`. A culture can state its average people per
household as `data.householdSize`. A row can record `generatorSource` with a stable map identifier (`mapId`),
a `cell` or `burg` kind, and a nonnegative numeric object ID. A cell may also
state a nonnegative slot number for the settlement within it. The
[settlement table reference](../reference/format-details.md#a-politys-settlements-table)
describes the identity fields and unknown household counts.

A settlement-table finding, including an aggregate population finding for a
polity, is waived by an entry in the
[`exceptions` list](../configuration.md#diagnostic-exceptions) of the package
configuration. The entry names the finding's rule code, such as
`settlement.urban-share`, the note's address and the reason; the
[exceptions guide](../guides/diagnostic-exceptions.md) shows worked entries.

## Vehicles

A vehicle note describes one vehicle size. Its occupant rows contain a being
Address and a role; native occupant counts belong to the system-specific
roster. Its `data.role` is an ordered list;
the first role is primary. `data.movementProperties` lists distributions by
movement medium. Each rate gives the probability of traveling a distance in one
stated time unit. Each distribution uses one distance unit and one time unit.
`movementProperties` distinguishes surface `floating` from underwater `aquatic`.
`movementProfiles` supplies SoHL movement defaults and uses `aquatic` for water,
with `none` also available; it has no `floating` medium.
Distances within a distribution are distinct and ascending,
and probabilities sum to one within 1e-9. A watch is four hours.

```yaml
---
type: vehicle
shortcode: cart
name: { full: Cart }
sohl:
  system:
    carryingCapacity: 280
data:
  templatePriority: null
  occupantCapacity: 2
  movementProfiles:
    - { medium: terrestrial, feetPerRound: 20 }
  family: Cart
  size: 1
  locomotion: [wheeled]
  role: [merchant, utility]
  capacity: 1
  movementProperties:
    - medium: terrestrial
      rates:
        - { prob: 0.25, distance: 0, distUnit: feet, timeUnit: hour }
        - { prob: 0.75, distance: 100, distUnit: feet, timeUnit: hour }
---
Cart.
```

Capacity is measured in seams; fractions are allowed. The
[note-type reference](../reference/note-types.md#vehicle) describes the
vehicle fields and their units.

A movement row can carry an optional `label`, free text such as `sail` or `oar`,
and an optional `crew`, the whole number of oarsmen who row it. A hull moved by
both sail and oars lists two `floating` rows and labels each. The movement
distributions with their labels and crew are carried in the content index; the
vehicle Actor's movement comes from `movementProfiles`.

```yaml
data:
  family: Longship
  size: 3
  locomotion: [floating]
  role: [military]
  capacity: 40
  movementProperties:
    - label: sail
      medium: floating
      rates:
        - { prob: 0.1, distance: 0, distUnit: leagues, timeUnit: watch }
        - { prob: 0.9, distance: 5, distUnit: leagues, timeUnit: watch }
    - label: oar
      crew: 20
      medium: floating
      rates:
        - { prob: 0.1, distance: 0, distUnit: leagues, timeUnit: watch }
        - { prob: 0.9, distance: 2, distUnit: leagues, timeUnit: watch }
```

The `sohl` block produces a vehicle Actor. Native `sohl.system` values override
generic defaults; capacities in seams do not determine the native pounds limit.
A generic occupant maps to one native roster entry, with quantity one.

Vehicle notes can list actual cargo and fittings in `data.items`. An entry names an item note by `model` or defines an item inline, with the same keys as a being’s entries, `chance` included. A vehicle picture record pairs `data.portrait` and `data.portraitSettings` with an authored `data.icon` image or icon Address. The text-only [vehicle prompt command](../commands.md#package-build-vehicle) composes from indexed facts and items without writing the note.

## Command documentation

A documentation page uses `texinfo` to participate in an Info manual and
`commands` to declare the npm scripts or programs it documents. These keys are
publication metadata, separate from `data`. See [manual configuration](../configuration.md#packagebuildtexinfo)
for the closed record shapes, required page Addresses and working examples.
