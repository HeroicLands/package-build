---
shortcode: contentformat
name: { full: "Authoring HeroicLands content" }
type: doc
subType: userguide
texinfo:
  parent: homepage-root
  after: [guidesmoduleproject]
---

# Authoring HeroicLands content

A content package begins with Markdown notes under `assets/content/`. Each note has YAML frontmatter describing its identity and data, followed by prose. Folder names beneath `assets/content/` are for authors; `type`, `subType`, and Addresses determine what the build creates.

Nonempty `data.words` on a language note (`type: skill`, `subType: language`), or `data.glossary` on a culture or affiliation, supplies page content without an authored body. Every other typed note requires a nonempty body, including drafts, folders and homepages. An empty or whitespace-only body is otherwise an error. A nonempty body with fewer than 25 prose words warns unless tagged `draft`; the tag never exempts an empty body. A `folder` note needs only a nonempty body: any content passes, with or without `draft`.

Start with [your first note](authoring/first-note.md). It explains the smallest valid note and shows the JournalEntry, web page, book entry, and content-index record made from it. Then use the chapters below in the order your note needs them.

| Need                                                      | Read                                                                             |
| --------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Frontmatter, `data`, system blocks, and infoboxes         | [Frontmatter](authoring/frontmatter.md)                                          |
| Addresses, links, anchors, fences, and inline expressions | [Links and markup](authoring/links-and-markup.md)                                |
| Images, icons, audio, provenance, and sidecars            | [Assets](authoring/assets.md)                                                    |
| Canonical dates, calendars, eras, and conversions         | [Dates and calendars](authoring/dates-and-calendars.md)                          |
| All accepted note types, subtypes, and fields             | [Note type reference](reference/note-types.md)                                   |
| Exact format details and system mappings                  | [Detailed reference](reference/format-details.md)                                |
| Optional readability and wording suggestions              | [Prose analysis](commands.md#package-build-prose-lint-path-and-prose-score-path) |

## The shared note

A nonempty note body creates one system-agnostic Foundry JournalEntry. Content before the first H1 becomes an introduction page; every H1 starts another JournalEntryPage. A lower-level heading with an explicit `{#anchor}` starts a page too, so a link can address it. Each page name is its heading's visible text: spans, links and emphasis contribute their text without their markup. The same prose becomes a web page and can be selected for a book. The content index records the note and its frontmatter for queries and navigation.

A top-level `--- {.page-break}` line between blank lines starts a fresh book page
without drawing a rule, and adds no blank page when it already falls at a page
top. Foundry, the website and both editor preview views omit it. Plain thematic
breaks remain rules; code and verse keep the marker literally. Other
attributes, star or underscore markers, and markers inside containers are
findings. See [book page breaks](authoring/links-and-markup.md#book-page-breaks).

Leading `:` captions describe the next supported block; `:@` captions also number it. The optional type accepts `figure`, `table`, `verse`, `code`, `prose`, and `example`. Captions support identifiers, classes and named attributes; unsupported following blocks are errors. See [captions and numbered references](authoring/links-and-markup.md#captions-and-numbered-references).

A `.verse` div (`::: {.verse ...}` or `:::verse {...}`) sets poetry or prose. `/` ends a logical line; source newlines
otherwise join. Blank lines or `//` end stanzas, and a standalone `--- {.canto}` after a blank line ends a canto.
Blockquotes and list items may contain verse divs, including nested combinations.
Their container prefixes are excluded from verse text, while findings retain
authored line and column positions with either LF or CRLF endings.
Leading periods indent a logical line, including after `/` within a source line;
a period on a joined continuation line is text. `\/` writes a literal slash.
A concrete `enc=` on a div sets the original once in two presentations, script on the left
and Roman on the right, aligned by logical line at full weight. No `enc=`, or
`enc=default`, produces one Roman column. Inline names, codage, language gaps and
footnotes retain their meaning. `work=<key>` groups versions within the page,
labels each stanza with its number (or canto:stanza), and requires matching canto
and per-canto stanza counts; line counts may differ. Singleton work keys and
shape disagreements are findings. A canto separator with no stanza on either
side is a finding at that separator. `.direction` and `.speaker` spans identify
instructions and speakers inside or outside verse, retain plain presentation
hooks in HTML and Typst, and change neither encoding nor shape. See
[verse and worked examples](authoring/links-and-markup.md#verse). Its numbered
caption uses the **Poem** label. Inline quotations use `[text/..line//]{.verse}` with span presentation
attributes and no work, form, scan, canto or labels. An encoded quotation is
script-only and flows inside prose, with `/` and `//` drawn through its encoding;
an unencoded quotation retains Roman verse layout. Footnotes are excluded from
encoding: an encoded div shows each reference only beside its Roman word, and
every encoded span restores its references after the span, outside the script
font. A reference adds no line or stanza and creates no display duplicate. `--- {.canto #id title="Heading"}`
adds a visible canto heading and anchor inside its work. Authored `***` is a
finding. The formatter preserves complete verse divs and spans byte for byte. Generic `:::` divs and `[inline spans]{.class}`
accept attributes; see [fenced divs](authoring/links-and-markup.md#fenced-divs)
and [inline spans](authoring/links-and-markup.md#inline-spans).

Verse divs, scroll fences and captioned blocks display `title=` above their contents. Alert titles label their callouts. Alerts and captions validate `lang=`, `enc=` and `font=` through the shared run reader. Caption attributes mark the caption text; they do not encode the captioned item. A scroll accepts `#id` as its published anchor.

A code fence with language `scroll` sets text in a script whose script note states `direction: vertical-rl` as columns, top to bottom, read from the right. The lines of a paragraph are joined, and each paragraph starts a fresh column. `rows=N` is the characters in a column and `cols=M` the columns in a panel, each a whole number above zero; `lang=`, `font=` and `enc=` mark the text as on a verse div, an explicit `enc=` selects an encoding document and its language and font. The site, the preview and Foundry set it with `writing-mode: vertical-rl` in a panel that scrolls sideways from the right; the book draws its panels as images from the face's outlines, each with its roman text as alt text. A scroll fence in a script written in lines is an error. A verse div set in such a script sets each line in the script as a column, read from the right, with its indents, stanza labels and `work=` versions; a column holds at most 40 characters, and a longer line continues in the next column. Its Roman presentation stays in lines beside the columns, and the book draws each column as an image from the face's outlines. The class `verse-vertical` is written by the build from the script note's direction, and a verse div that writes it is an error. See [scrolls](authoring/links-and-markup.md#scrolls).

A span, generic div, verse div or scroll fence uses `enc=default` unless it selects
an encoding document. `enc=` is an Address whose default type is `doc`; the
document names its language and font and may name its script skill in
`data.script`; explicit `lang=` or `font=` values
must agree. Each encoding tries authored native writings, complete parts and
then its mappings. Unknown characters, undefined glyph codes and conflicting
selections are located errors. `⟦…⟧` reads the selected font's glyph codes or
strict Unicode scalars. See [encodings](reference/format-details.md#encodings).
Language word-book validation applies to both Roman and native runs. Parallel
verse keeps one authored original with its language and selected encoding.

Mark a name without a note as `[Name]{.name data-type="being"}`; the optional
classification uses the declared note vocabulary. The [name-marking
guide](authoring/links-and-markup.md#marking-names-in-prose) explains its syntax,
index and grouped lint advice.

Body extensions use braces with space-separated `key=value` attributes:
`![[icon-harbor|Harbor]]{float=top-left size=medium}` and an SQL fence with
`{allow-empty=true}` are examples. Inline font glyphs use the package's icon
registry, as in `:icon warning:{size=lg}`; image icons use asset Addresses.
Blockquote alerts add labelled boxes within the prose. A
`pagelist` fence renders the pages carrying a tag as a list of links, so a
landing page states a group by intent rather than enumerating it. The
[links and markup guide](authoring/links-and-markup.md) gives the complete syntax.
Footnotes use `[^id]` references and `[^id]:` definitions, with numeric output
markers scoped to each note. Definition lists use a term followed by one or
more `: definition` lines. See [footnotes and definition lists](authoring/links-and-markup.md#footnotes-and-definition-lists)
for examples and placement in journals, web pages, and books.

A query selects notes by property, tag or address, never by where a note's file sits: a fence that names `file.path`, `file.folder` or `file.name` is an error at the reference, and a note moved between folders changes no query's answer.

An inline `{{sql "SELECT COUNT(*) FROM notes"}}` expression inserts one scalar query result. Use `{{words (sql "SELECT COUNT(*) FROM notes")}}` for a count in running prose, or `{{digits (sql "SELECT COUNT(*) FROM entries")}}` for grouped numerals. The query must return exactly one row and one column with a nonempty value; a mismatch is a located build error. Prefix `\{{` to show the syntax literally. The [expression reference](reference/format-details.md#dates-and-calendars) describes the helpers and the available SQL relations.

The secret marks are spoiler marks. A secret block, section or span, the `gm` tag, `spoiler: true` and an audience that is not the public mark content that a reader who wants to be surprised should skip, like the spoiler warning on a review site. They never restrict anyone: the repositories are public, anyone can read any note, and anyone can be a Game Master. The reader chooses. Each surface marks the content in its own way. A secret block is an expandable spoiler on the website, a secret section in Foundry and a labelled box in the book. A `gm`-tagged note is published on the website with a banner saying it holds spoilers, its Foundry documents take default ownership set to the Game Master, and the main book omits it. An untagged adventure shows players only its Player objectives list; its other objectives are spoilers left out of those views. Anyone who opens the element or reads the source reads the marked content.

Add `gm` to `tags` for a spoiler note, one intended for the Game Master. A `gm` note is of specific interest to Game Masters, such as how to run a game, an adventure or a race, and is wholly a spoiler, so spoiler blocks are not allowed inside it; a spoiler in general is any note or section that might give away too much. The website publishes it with an automatic spoiler banner; Foundry compiles its documents into ordinary packs with default ownership set to the Game Master alone. The main book excludes GM notes; an optional [GM companion](guides/book.md) prints the matching notes. A GM note cannot contain secret markup. Ordinary links to the note are visible; `[text]{.spoiler}` marks text itself as a spoiler in a note without the tag. The [frontmatter guide](authoring/frontmatter.md#frontmatter-and-system-blocks) explains routing for documents and their prose journals.

A note can also produce a system document: an Actor, Item, Scene, or Macro according to its type and system blocks. The `sohl:` and `hm3:` blocks supply game-specific mechanics and overrides; they do not create separate prose. The JournalEntry is shared between systems.

**Gear crafting inputs.** Every SoHL gear type accepts crafting expense in the setting's unit at
`data.craft.cost` and crafting time in hours at `data.craft.time`.
Each value is a finite nonnegative number or `null`. Fractions and zero are
valid; quoted numbers, negative values, and nonfinite numbers are errors.
An omitted expense or time is derived from the producer's indexed daily rates
when both rates and the article's base value are known; otherwise it compiles to
`null`, meaning unknown. An explicit value, including `null` or zero, takes
precedence independently for each field.
The base value is `sohl.system.valueBase` when authored, or `data.value`
otherwise. Explicit `sohl.system.craftCost` or `sohl.system.craftTime` overrides also take
precedence over derivation.

The producer skill at `data.craft.skill` compiles to `system.craftSkillCode`.
The ordered secondary skills at `data.craft.secondary` compile to
`system.craftSecondarySkillCodes`. Supplied skills must be nonblank strings;
secondary skills must be an array of such strings. Spelling, order, and repeated
entries are preserved. Omitted skills compile to an empty string and an empty
array, respectively. An explicit `sohl.system.craftSkillCode` or
`sohl.system.craftSecondarySkillCodes` takes precedence over its `data.craft`
value and follows the same validation. The `data.craft` block is a map accepting
only `skill`, `secondary`, `cost`, and `time`; malformed blocks and unknown keys are errors in
both lint and compilation.

The producer skill is a shortcode of lowercase ASCII letters and digits
(`a`–`z`, `0`–`9`). The skill may be missing or ambiguous: lint reports no
finding when the shortcode names no skill note, or several. Gear can therefore
name a skill before the skill note exists. Compilation looks for skill notes
in local notes first, then local stubs, then declared dependencies, and uses
the first of those levels that has a match. When that level holds exactly one
match, compilation checks its audience and derives expenses from its rates. A
single GM-only match fails public output, even when both expenses are authored.
Private output can use either audience. A shortcode with no match, or with
several matches at that level, compiles without derived expenses.
Secondary skills receive shape validation, but neither lint nor compilation
checks their spelling or reference existence.

```yaml
data:
  craft:
    skill: wpnc
    secondary: [mtlc, mnrl]
    cost: 12
    time: 240
```

These inputs apply to `armorgear`, `concoctiongear`, `containergear`, `miscgear`,
`projectilegear`, and `weapongear`. A skill with `subType: craft` may declare
its per-day rates:

```yaml
sohl:
  craft:
    expense:
      valuePerDay: 6
      costPerDay: 3
      hoursPerDay: 10
```

`valuePerDay` is the finished output's base value, `costPerDay` its cost, and
`hoursPerDay` the working hours. The first and third are finite positive numbers;
the cost is finite and nonnegative. For an article with a known base value, days
are that value divided by `valuePerDay`; multiplying days by the other rates
gives its cost and time. Fractions are retained. Rates are metadata on the skill,
not fields on its Foundry document. The compiler reads declared values, not prose.

**Weapon categories and combat maneuvers.** A `weapongear` note may state its
family at `sohl.system.weaponCategory`, from the closed list `axe`, `bow`,
`club`, `crossbow`, `flail`, `knife`, `net`, `polearm`, `shield`, `siege`,
`sling`, `sword`, `thrown`, `whip`, `punch`, `kick`, `headbutt`, `bite`, `grab`,
`hold`, `press`, `trip`, `limbblock`, `claw`, `talon`, `tail`, `gore`, `sting`,
`constrict`, `breath` and `trample`. Any other value is an error in both lint
and compilation, located at the authored line; an omitted category compiles to
`null`. The note's free-form `data.category` independently controls its
listing category.

A `skill` note may list the combat maneuvers it teaches at
`sohl.system.combatManeuvers`. Each maneuver states a `shortcode` of lowercase
letters and digits, unique among the skill's maneuvers, a non-blank `name`, and
a non-empty `weaponCategory` list from the same closed list. The optional keys
are `aspects` (a list of `blunt`, `edged`, `piercing`, `fire` or `null`, where
`null` names a strike mode that does no damage and an empty list names every
aspect), `traits` (a free map), `addlTAs` (`impact`, `action`, `setup` and
`precision`, each a whole number of zero or more), `impact.modifier` (a whole
number), `spread.modifier` (a number), and `attack`, `defense.block` and
`defense.counterstrike`, each with `disabled` (true or false), `modifier` and
`successLevelMod` (whole numbers). Any other key, at any depth outside
`traits`, is an error located at that key; an omitted list compiles to an
empty one.

```yaml
sohl:
  system:
    combatManeuvers:
      - shortcode: hook
        name: Hook
        weaponCategory: [trip]
        attack: { modifier: -10 }
```

An `affiliation` note declares `data.governance.ranks` with at least two rungs:
`level: 0`, those the body excludes, and `level: 1`, its ordinary members. Every
body that can name its members can name those it shuts out, whether or not it
ever does, so both are required. Each rung states `level`, `title`, and
`description`, and the level-0 title is the body's own word for the excluded
rather than a generic "Excluded". A being's `data.affiliations` entry names a
rank on that body's ladder; level 1 is the ordinary standing when no higher
rank applies. A declared officeholder may omit the rank and hold the post
**by appointment**, with no ladder standing. An entry with neither a rank nor
a declared office is an error.

A seatless affiliation may list the places where it is active in optional
`data.range`. Every entry must resolve to a place. A body with a populated
`data.seat` states no range; `data.parents` names political subordination.
The profile prints the range as **Active in** with linked place names.

Add rungs above level 1 only where the body truly has them, generally no more
than five. A rung is a **standing**, what a member is; an entry in
`governance.offices` is a **post**, what a member does. Leadership is normally
an office held by the top rank rather than a rank above it, and a rank never
falls when an office is left: a bishop stays a bishop after being Presiding
Bishop.

```yaml
data:
  governance:
    ranks:
      - { level: 0, title: Apostate, description: Put out of the communion. }
      - { level: 1, title: Layman, description: A baptised member of the faith. }
      - { level: 2, title: Priest, description: Ordained to serve a parish. }
      - { level: 3, title: Bishop, description: Consecrated to oversee a diocese. }
    offices:
      Presiding Bishop:
        description: Chairs the synod of bishops for a term.
        heldBy: 3
```

The gazetteer states the holding rung of every office with `heldBy`, using a
level declared in the same affiliation's `governance.ranks`. An office may
also list its dated `holders`. The build accepts offices without `heldBy`;
when it is present, an unknown level is an error at that key.

Missing ranks, an empty list, or a ladder without level 0 or level 1 are build
errors, reported at the `ranks` key.

| Authored section | SoHL Actor          | HM3 Actor            |
| ---------------- | ------------------- | -------------------- |
| `{#appearance}`  | `system.appearance` | `system.description` |
| `{#dossier}`     | `system.dossier`    | `system.biography`   |

An Item's `{#description}` page is its readable description. The note Address `<package>-note-<type>-<shortcode>#description` resolves to a JournalEntryPage UUID. The build writes the same `@UUID[...]` pointer to SoHL Item `system.docHtml` and HM3 Item `system.description`. An Item note without that anchor uses its first page as the description. Other pages and anchors remain available for links.

## Scenario cultures

A `scenario` may list culture lore Addresses in `data.cultures` for every
culture meaningfully connected to its premise, stakes, choices or consequences.
The list is independent of `data.locations`: a scenario can involve a culture
without taking place in its lands. Omit the field or write an empty list when no
association is recorded. See [scenario details](reference/format-details.md#type-scenario)
and the [author guide](authoring/frontmatter.md#scenario-pitches-and-cultures).

## Suggesting another note

State deliberate cross-references in `data.seeAlso`, in reading order:

```yaml
data:
  seeAlso:
    - address: lore-harborhistory
      gloss: The founding of the port
    - address: place-breakwater
    - address: thalorna-note-lore-searoutes
      gloss: Routes beyond the bay
```

Each `address` names a whole note; `gloss` optionally explains why to read it.
The first entry points to the port's history, the second to its breakwater,
and the third to a note in the declared `thalorna` dependency. An address must
resolve, and neither a duplicate destination nor the note itself is allowed.
The site shows the list ahead of other Related links, without repeating their
destinations. Journals and books append See also; an omitted or empty list adds
nothing. See [suggested reading](authoring/frontmatter.md#suggested-reading)
for the Address rules.

## File and folder names

Every character in the path of a content file or a picture is printable 7-bit ASCII, U+0020 to U+007E. The rule covers each file and folder name under the content tree and under the package's `icons/` and `images/` roots. Letters, digits, spaces, hyphens, underscores, dots and apostrophes are all inside it, so `Knight's_Shield.md` is a valid name. An accented letter, any other non-ASCII character, and a control character are outside it.

`package-build lint` reports each offending name as an error located at the path, with no line or column, and names the characters by code point:

```text
assets/content/Misc_Gear/Scribe/A_Sílhari_Manual.md: error: the path holds U+00ED (í), outside printable ASCII; rename the file using ASCII only
```

The fix is to rename the file, `A_Sílhari_Manual.md` to `A_Silhari_Manual.md`. A note's identity comes from its `shortcode`, and a picture's from its basename without the extension, so the rename changes no address and breaks no link. The accented spelling belongs in the note's `name`, where it displays as written.

## A complete minimal note

Place this at `assets/content/Places/Harbor.md`:

```markdown
---
shortcode: harbor
name: { full: Harbor }
type: lore
subType: concept
---

# Harbor

A sheltered place where ships load and unload.
```

The note's readable Address is `<package>-note-lore-harbor`. In prose, link to it with `[[lore-harbor|Harbor]]`. The package segment comes from `package-build.config.yaml`; a regular wikilink defaults to the readable `note` system. An image embed such as `![[icon-harbor|Harbor]]` defaults to `none` instead.

The [first-note guide](authoring/first-note.md) shows the build commands and how to add a system document. Use the [command reference](commands.md) for exact flags and the [diagnostics guide](diagnostics.md) for located errors.

Place notes may declare a governing affiliation with `data.government`, or explicit `null` for complete anarchy. A populated settlement requires a government that resolves to a polity or lineage; other populated places, except sites, produce an advisory when government is omitted. Sites may leave government unspecified. See [place governments](authoring/frontmatter.md#place-governments).

Government and seat fields also accept `{ref: Address, spoiler: true}`. Public fields omit these relationships; local GM output retains their actual targets. The published dependency index includes GM-tagged notes and their companion identities. See [private references](authoring/frontmatter.md#private-references).

A polity (`affiliation`, `subType: polity`) lists settlements without notes in
`data.settlements`. Each row names its settlement and polity and states its type, population and market.
Location, holder and short notes may be omitted; supplied location is a place Address,
and polity and holder accept an Address or a plain name. Fortification and stronghold
may be omitted or null. Rows may also state households, economicFocus and generatorSource;
settlement notes may state households and economicFocus.

A list that carries any of `lat`, `long`, `shortcode` or `tributeTo` states `lat`, `long` and `shortcode` on every row. Latitude and longitude are degrees, up to five decimals, or null; latitude runs from -90 to 90 and longitude from above -180 to 180. A shortcode is lowercase ASCII and unique across rows and note shortcodes. A non-seat row may omit `tributeTo` when its recipient is unrecorded; this does not say that it pays no tribute. Existing non-seat null values remain valid. A known recipient is the shortcode of another row in the same list, a settlement note or a site declared as the row's polity seat. The row's `polity` must resolve to the polity that names that site in `data.seat`. The chain never loops. A list carrying none of the four keys remains valid.

A row may also state `estates` (a nonnegative whole number: the dependent holdings around
the settlement, such as manors, farms or villages), `ruralPop` (a nonnegative number: the rural
population in its lands and on those estates) and `district` (nonempty text: the culture's
own name for the grouping the settlement lies in). A settlement note may state `estates` and
`ruralPop` too.

A polity may state `data.settlementMode`, either `full` or `index`.

A polity may also state `data.designation`, the culture's own term for the kind of polity it is,
such as a Jenchai mountain or a duchy. The term is one nonempty text. It is neither the polity's
name nor an English term. The term must be a headword in the polity's own `data.glossary` or in
the glossary of the culture named by `data.culture`. Otherwise `settlement.designation-unresolved`
reports a warning that names the glossaries to add it to. An empty or non-text designation reports
a `settlement.designation` error. The glossary entry supplies the term's language and
definition, so the field carries no language mark. A polity divided into several kinds of
division lists each division as a polity note with its own `designation` and `data.parents`.

```yaml
data:
  designation: chai
  glossary:
    - name: chai
      language: jurt
      definition: A mountain and the polity a lord holds on it by imperial patent.
```

In `full` mode the polity lists key settlements with estates and detailed population. A full
polity with settlements warns when its accounted population is below 90 percent or above 110
percent of its territorial population (`settlement.accounted-share`). The accounted population
is the actual population of every listed and noted settlement of the polity and its subordinate
polities plus every `ruralPop`; the complete population policy counts the same way.

In `index` mode the polity lists only towns, cities and metropolises of at least 10,000 people.
Its urban total is the sum of the actual populations of every town, city and metropolis listed
or noted for the polity and for its subordinate polities, the same sum the urban-share limit
reads. Its rural remainder is the territorial population minus that total. Neither figure is
stored. The urban total of 20,000 in the example below stays within the default urban-share limit
of 10 percent of 200,000. The complete
population policy does not require an index polity to reach its minimum, since the rural
remainder stays unlisted. An index polity warns for each row that is not a town, city or
metropolis, or that has an actual population under 10,000 (`settlement.index-row`). A polity
with no mode, or with no settlements, gets neither warning.

A full polity:

```yaml
data:
  settlementMode: full
  territorial_population: { actual: 1000 }
  settlements:
    - settlement: Ash Ford
      polity: affiliation-council
      type: village
      population: { actual: 100 }
      market: local
      estates: 6
      ruralPop: 880
      district: Ash Hundred
```

An index polity:

```yaml
data:
  settlementMode: index
  territorial_population: { actual: 200000 }
  settlements:
    - settlement: Highport
      polity: affiliation-council
      type: city
      population: { actual: 20000 }
      market: regional
```

Place notes may state
`data.location.lat` and `data.location.long` under the same rules. Culture notes may state a
positive householdSize.

## Units and yield

A culture note (`lore`, `subType: culture`) may list the measures its people use in `data.units`.
Each entry is `{ term, kind, metric }` with an optional `plural` and `gloss`. `kind` is `weight`,
`volume`, `length` or `area`. `metric` is a positive number counting kilograms, litres, metres or
hectares for one unit, so `{ term: mu, kind: area, metric: 0.5 }` is half a hectare. A term is
defined once within its note. A lore note with the shortcode `commonmeasures` may state units in
the same shape; its terms (mile, league, acre, pound, ton, bushel) are the ones every culture
shares. When no such note exists, the lookup finds nothing.

A region note (`place`, `subType: region`) may list crop yields in `data.yield`. Each entry is
`{ crop, value, unit, per, units? }`: `crop` is a nonempty name, `value` a positive number,
`unit` the term of a weight or volume unit, and `per` the term of an area unit. `units` is the
Address of a culture note; a note of any other kind is an error. Choose the culture named by `units`, or the region's governing culture if
`units` is omitted. The governing culture is the first culture the region's `data.culture` lists,
or, when it states none, the first culture of the nearest ancestor reached through `data.parents`
that states one. For each term missing from that culture, look only in `commonmeasures`. A term
that resolves nowhere is an error, and so is a `unit` that is not a weight or volume or a `per`
that is not an area.

The content index adds `yields` to the record of a region that states `data.yield`: one
`{ crop, yieldKgPerHa }` entry for each crop whose `unit` is a weight and whose terms resolve,
where `yieldKgPerHa = value * unit.metric / per.metric`. Twelve `shi` of 60 kilograms per `mu` of
half a hectare gives 1440 kilograms per hectare. A crop counted in a volume unit has no kilogram
value and is left out of `yields` without a finding. A `sql` fence reads `yields` as a column of
the region's note record.

A settlement with a note states its own facts in `data`, with `government`
naming its governing polity or lineage and `parents` naming its enclosing places. A settlement
governed by a polity has no authored row in that polity. The build merges the two sources into a Settlements table
of direct subjects and a Settlement index of the settlements beneath the
polity that the Settlements table does not list, so no settlement appears in
both. A settlement seated by a subordinate polity is a direct subject and stays
out of the index, which therefore holds the settlements held by subordinate
polities and lords' domains. A polity with no such settlements has no Settlement
index. Direct subordinate polities appear through their seats, or as linked
polity summaries where no settlement seat is stated. Public tables use the apparent figures; private tables use the actual figures.

For example, the polity `affiliation-crown` has an authored row for East Farm and a
subordinate polity `affiliation-council` seated at `place-town`. West Farm is
an authored row of the council. Capital and Town are settlement notes: Capital
is governed by the crown and Town by the council:

```yaml
# affiliation-crown
data:
  seat: place-capital
  settlements:
    - {
        settlement: East Farm,
        polity: The Crown,
        type: hamlet,
        population: { actual: 60 },
        market: subsistence,
      }
# affiliation-council
data:
  parents: [affiliation-crown]
  seat: place-town
  settlements:
    - {
        settlement: West Farm,
        polity: The Council,
        type: village,
        population: { actual: 300 },
        market: local,
      }
```

The crown page's Settlements table lists East Farm, Capital and Town, the
council's seat. Its Settlement index lists West Farm alone, the one settlement
beneath the crown that is neither a direct row nor a seat. The council page's
Settlements table lists West Farm and Town, and it has no Settlement index.

A settlement governed by a lineage appears in no polity settlement table, membership, listed total or urban share, and cannot have an authored row in any polity’s table.

Population fields use `{actual, apparent?}`. Validation and settlement
calculations use `actual`; public tables use `apparent`, or `actual` when the
apparent figure is omitted. Explicit `apparent: 0` is zero and `apparent: null`
is unknown. Public indexes materialize the apparent value and set actual to
null when the two differ; a dependent package cannot recover that actual figure
from the public index. See the [population authoring guide](authoring/frontmatter.md#population-figures) for private delivery
and examples.

A polity's `data.seat` is either a place note or the shortcode of a row in the polity's own
`data.settlements` list, written bare. The build looks for the row first. Row and note shortcodes
are unique, so a shortcode names one or the other. A seat that names neither is an error. A seat
row has `tributeTo` null; a different value or omission is `settlement.seat-tribute`. A seat row counts once in
the polity's accounted total and its population is the row's `population.actual`, so the urban
share and completeness rules read the row as they read a seat note. A superior polity lists a
subordinate's seat row as a direct subject. When the row later becomes a settlement note with the
same shortcode, the seat needs no change. The content index adds `seatRow`, the row's shortcode,
to the record of a polity whose seat is a row, and leaves `data.seat` as the published Address on
every polity. A `sql` fence tests `seatRow IS NOT NULL` to tell a row seat from a note seat.

`data.population` on an affiliation counts its members. A polity's separate
`data.territorial_population` counts inhabitants: listed and noted settlements
throughout its subordinate chain must not exceed that total. Towns, cities, and metropolises must not exceed the configured urban share, ten percent by default. A total that breaks one of these limits is a warning, and the build carries on.
A polity requires this total when it has a seat, governs a settlement (a row in its own `data.settlements` or a settlement note naming it as `data.government`), or has subordinate polities. A polity whose `data.seat` is null and which governs no settlement and has no subordinate polities holds no land of its own, such as a clan, a guild or a militia under a kingdom, and needs no territorial total; an empty `data.settlements` list governs nothing.
Each polity declares at most one superior in `data.parents`.
Seats count once, and subordinate territorial totals are never added to the
settlement sum. Each settlement declares a population: use `actual: null` when unknown and `actual: 0` for an abandoned settlement. An omitted population produces a warning and is treated as unknown. Positive populations use at most two significant digits. Complete-table totals must not exceed the upper allowance, and must also meet the lower allowance when every settlement population is known. A settlement note states short `data.notes`; a populated settlement note also requires `data.type`,
a declared `data.market` label (such as `local`), and a `data.government` that resolves to a polity or lineage. A settlement note with a null or omitted actual figure does not require those three fields.
To waive an aggregate population finding for a polity, add an entry to the [`exceptions` list](configuration.md#diagnostic-exceptions) that names the polity's address, the finding's rule code (such as `settlement.urban-share` or `settlement.territorial-required`) and the reason.

```yaml
type: affiliation
subType: polity
shortcode: council
data:
  territorial_population: { actual: 100 }
  settlements:
    - settlement: East Farm
      polity: affiliation-council
      location: place-vale
      type: homestead
      fortification: null
      stronghold: null
      holder: The Council
      population: { actual: 100 }
      market: subsistence
      notes: A farm by the road.
```

See [polity settlement tables](reference/format-details.md#a-politys-settlements-table).

A currency note, a `lore` note, defines its coins once in `data.currency`: each coin's `name`, its `par` (the worth of one coin in the setting's reference coin, whose par is 1), its one-character `symbol` and `textMarker` where the coin has a written mark, and optional `comments`. A par is a recommendation: a game master may change it for local economic, social or civic conditions. A polity lists the currencies it uses in its own `data.currency`, each entry naming a currency note by `address`, with `par` only for a coin whose worth differs, a `code` of two capital letters for its own coin, `denominations` listing the currency note's coin names the polity uses, and `comments`; omit `denominations` to use all coins; a polity that uses no coin states one `{ none: <what it uses> }` entry. Only a polity states `data.currency`, and the currency note may live in a declared dependency. Its infobox shows each coin it uses with its symbol and resolved par, and a note declaring the `politycurrencies` anchor receives the table of every polity's currencies. `requirePolityCurrency: true` in the configuration makes `data.currency` required on every polity. See [currencies](reference/format-details.md#currencies).

A being states its gender, frame and appearance in words from one closed vocabulary: `data.gender`, `data.frame`, and `data.appearance.eye_color`, `hair_color`, `skin_color`, `complexion` and the head and face features `hair_texture`, `hair_style`, `facial_hair`, `face_shape`, `ears`, `nose`, `brow` and `mouth` each take only the words listed for them, and any other value is an error at the value. `complexion` is a list, required once a being states an appearance. `data.appearance.gill_slits` is an optional nonnegative whole number of visible breathing openings per side at the sides of the neck or body, for air or water; zero or omission means none. `data.appearance.extra_features` lists the being's visible physical marks, each a short plain description of one, and an entry stating a colour, a skin condition or anything that is not a mark is an error. `data.portraitSettings` holds reproducible prompt inputs; `data.portrait.prompt` and optional `data.portrait.negativePrompt` hold the text used for a portrait. A being without a portrait states no `portrait` block. See [a being's look](reference/format-details.md#a-beings-look) and [a being's portrait](reference/format-details.md#a-beings-portrait).

A culture note may state what its people look like in `data.appearanceProfile`: weighted words for frame, skin and complexion; optional weighted eye color, hair color, hair texture and style, facial hair, face shape, ears, nose, brow and mouth; an optional `gill_slits` count per side; and height ranges by gender. Scalp hair color is required with hair texture or a style with hair. A culture's tongue is its language, and the note `languages:` names for that language may state `data.names`: the patterns its speakers' names are built by and the lists each part is drawn from. `package-build npc new` writes a complete npc note from a spec of a culture and a gender, drawing the name from those lists and everything else the spec leaves out from the profile. See [appearance profiles](reference/format-details.md#appearance-profiles), [name lists](reference/format-details.md#name-lists) and [the command](commands.md#package-build-npc-new).

A being lists the items it has in `data.items`, and a culture lore note lists
the items its people typically carry. Each entry states a required `key`. It
names an item note by its `note` Address in `model`, or it defines an item inline
with `name` and `type`. Its `data` holds game-neutral values over the note's,
such as `weight`, `value` and `quantity`. A `sohl`, `hm3` or `dnd5e` block holds
the Item `type`, `img` and `system` values for that system. A system gets the
item only when the model note or the entry carries that system's block, and an
empty block such as `sohl: {}` is enough. Attributes and armor locations belong
only in a system's own `items` list. A membership in an affiliation is
written in `data.affiliations`. See
[items in a note](reference/format-details.md#items-in-a-note).

For each actor, `data.items` sets the initial order. An entry in the actor's
system list replaces the `data.items` entry with the same key, in place. Other
system entries follow in the order they are written.

A culture may name its larger cultures in `data.parents`. Each entry names a
culture lore note. An omitted `data.appearanceProfile` inherits through those
parents, and so does the culture's language; the content-index JSONL contains
the resolved values, which `npc new` reads directly. A stated field wins over
its inherited value. See [culture parents](reference/format-details.md#culture-parents-and-inherited-fields)
for a complete example, parent ordering and findings.

Every note is in one language, a code `languages:` declares or `en`. A note states it in `data.lang`; one that does not takes its culture's language, then its `data.parents`', nearest first, then `en`, and the content index publishes the result on the note's record as `lang`. A note's other names are listed in `name` under the code of their language, beside the English `full`: `name: {full: Johnathan Lewis, en: [John], vyla: {full: juan juis}}`. Names match whatever their case. See [a note's language](reference/format-details.md#a-notes-language) and [frontmatter](authoring/frontmatter.md).

Places, affiliations, lore, beings and vehicles may name their culture in `data.culture`. A `doc` must name its culture if its subtype is `settingguide`, `racialguide` or `chargen`. A place or affiliation that names none inherits the culture of its parents. See [culture in the index](reference/format-details.md#culture-in-the-index).

A culture can describe local trades in `data.occupations`. A [character creation companion](guides/reference-pages.md#write-a-character-creation-companion) can use those occupations in choice lists and weighted tables for households and adventurers.

An affiliation may state the trade, temple or order tongue it keeps as its own `data.lang`. An affiliation that reaches no culture is a warning, in a tree holding a culture note. A language needs no culture and no affiliation. See [type: affiliation](reference/format-details.md#type-affiliation).

A language skill may also declare `data.writing` and `data.samples` for writing examples and passages carried by the content index. Each section and member is optional; their shapes are described in [language writing and samples](reference/format-details.md#language-writing-and-samples).

A language note (`type: skill`, `subType: language`) states its words in frontmatter: `data.words` states each word as a map of its form, class, field and gloss — one sense or a list of them, which a dictionary numbers — with its source, its variant forms, the pieces it is built from and a note, beside `data.classModifiers`, `data.fields` and `data.affixes`, each affix with the `kind` it makes, for a given name's ending who the name is `given` to, and the stem closes it is barred after; a zero affix states `zero: true` and no form. The notes a word is cited from are derived, not written: a note cites a word by marking it in italics in its prose, matched by form or a variant with diacritics and case set aside. The language of a word is the note it sits on, and none of it reaches the compiled Item. A spelling may have separate entries in different classes. Entries with the same NFC form and normalized class each need a distinct `sense`, a nonempty lowercase slug; a single entry may omit it. A mapped or encoded Roman word can select a declared sense with `[chen]{sense=frost}`; the displayed and spoken word is `chen`. The marker covers one complete lexical form. It may be omitted when the bare candidates agree on their writing; an invalid, nonexistent or ambiguous requested sense is an error. Accentual metre counts the visible word and uses the selected entry's class. A daughter language names its parent in `data.family` and reads the parent's words as its own, overriding only entries with the same form, class and sense; the `language_lineage` relation joins a language to its ancestors. Classes come from the [master word classes](reference/format-details.md#word-classes). A culture or an affiliation states its own glossary entries in `data.glossary`: common words in its core vocabulary, dictionary words with a context meaning, or phrases, compounds and terms of art outside the dictionary with their own gloss. An entry naming a word of its resolved language takes every matching class with its senses and links to the spelling's group in the language dictionary; a `definition` supplies the entry's meaning instead. Common marks belong to the glossary's owner. A language note with nonempty `data.words` receives its full Dictionary section automatically: one alphabetical list with field tags and one key. A culture or affiliation with nonempty `data.glossary` receives only its explicitly declared entries in its Glossary section; ranks and offices stand in the affiliation's own sections. A note without the relevant frontmatter receives no such section. All surfaces show these sections after the authored text, or under an existing `{#dictionary}`, `{#lexicon}` or `{#glossary}` heading after its introduction. There are no setting-wide dictionary or glossary pages. Every entry resolves to its own `language`, or to the note named in `languages:` for the language of the note containing the entry. A missing language reference or term produces a located warning; an entry with no stated or inherited language is an error. The `words`, `affixes`, `fields`, `glossary` and `language_lineage` relations hold them for `sql` fences, the `dictionary` relation lists each word under every language that has it, inherited words included, and the `terms` relation each glossary entry, rank and office with its culture associations; a fence sets custom views with `layout=dictionary` or `layout=glossary`. A language note names the tag a dictionary prints for it in `data.abbreviation`. A `doc` note states a setting's core concepts in `data.concepts`, a language note says it must cover them with `data.core: true`, and a word names the concepts it serves in `concept`; `package-build core` lists what each covering language has no word for (see [the core vocabulary](reference/format-details.md#the-core-vocabulary)). A `doc` note that states `data.core: false` beside its `data.concepts` keeps its list out of that report, and words may still name its ids. Every fact a check reads about a language's names, sounds and history is frontmatter too: `data.tongues` and `data.register` (every name the setting gives in the language's reach, with its tongue, its kind — `byname`, `given`, `place`, `body`, `deity`, `people` or `work` — or both, the notes carrying each derived from the index, and a name tagged `other:<tongue>` or `exonym:<tongue>` one that the tongue's own language note registers under that tongue), `data.retired`, `data.scope`, `data.sounds` (letters with their place, their IPA and the tongues that write them, each a declared tag or a language note's Address, word edges from a closed list, the cluster limit and the groups of clusters inside a word, written syllable finals, syllable rules and vowel harmony with each vowel's front partner, the joining of parts, a root's skeleton vowel and frames, and named mutations such as wearing and voicing), `data.soundChanges` (named sets of ordered steps), `data.elements` (each standing `opening`, `closing`, `either` or `link`, for one kind of name, with the word it is the stem of and its joining form), `data.roots`, `data.cognates` (with a reconstructed `proto` form), `data.callingNames`, `data.older` (the forms older than the rules), `data.negation` (the negative particle and the mutation it brings) and `data.naming` (how long each class of name runs, the edges names keep that words do not, the element kinds each kind of name draws on, what a place name takes from what it is held from, and the near name), each a relation — `sounds` as `letters`, `edges`, `clusters`, `cluster_groups`, `finals`, `syllables`, `joining`, `joins`, `skeleton`, `frames` and `mutations`, `soundChanges` as `sound_changes`, `callingNames` as `calling_names` — that a fence sets back on the page. A `doc` note may state a spelling guide's `data.sounds.letters` and `data.sounds.marks` alone, its letter rows naming tongues by language note Addresses, and they join the `letters` and `marks` relations under the guide's Address. A word's citations also come from a note whose name, listed name form, or rank or office title spells it whole. See [a language's words](reference/format-details.md#a-languages-words), [a language's register, sounds and history](reference/format-details.md#a-languages-register-sounds-and-history), [glossary terms](reference/format-details.md#glossary-terms) and [dictionaries and glossaries](reference/format-details.md#dictionaries-and-glossaries).

Player-facing adventure text uses `::: {.readaloud}` or `::: {.handout #letter title="Letter"}`.
Handouts have their own player pages in Foundry and on the site. A handout needs a unique id and a title.
See [Player blocks](authoring/links-and-markup.md#player-blocks) for syntax, visibility, script attributes and diagnostics.

Blockquote alerts use `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, or `[!WARNING]`, with optional attributes after the marker. Secret blocks are a separate construct. See [alerts](authoring/links-and-markup.md#alerts).

A vehicle note with a `sohl` block compiles to a vehicle Actor. Generic occupant capacity, movement profiles and roster rows supply defaults; explicit native values override them. Descriptive capacities and travel probabilities remain in the note.

Vehicle notes can list actual cargo and fittings in `data.items`. An entry names an item note by `model` or defines an item inline, with the same keys as a being’s entries, `chance` included. A vehicle picture record pairs `data.portrait` and `data.portraitSettings` with an authored `data.icon` image or icon Address. The text-only [vehicle prompt command](commands.md#package-build-vehicle) composes from indexed facts and items without writing the note.

## Site lists

A place can declare `data.sites` for sites within
it, including sites without their own note. Each row supplies `site`,
`location`, `type`, and `condition`; `occupants`, `population`, and `notes`
are optional. Types are `ruin`, `nest`, `lair`, `tomb`, `temple`, `shrine`,
`cave`, `mine`, `monument`, `battlefield`, and `other`. `other` requires
`notes`. Conditions are `intact`, `damaged`, `ruined`, and `buried`. Population
uses `actual` and optional `apparent` figures, as for a place.

```yaml
data:
  population: { actual: 100 }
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

A site note names its enclosing place in `data.parents`. Its fields merge with
a same-name row in that place; conflicting facts need correction. A site whose
existence is secret belongs in a GM note rather than a public row.

A `cohort` note with a `sohl` block compiles an ordered `data.members` roster of
actor shortcodes and roles, plus an optional `data.leader` selected from that
roster. Referenced actors require import into the world; membership changes no
member actor and shares no items automatically. See [cohort notes](reference/format-details.md#type-cohort)
for validation, import, and explicit item sharing.
