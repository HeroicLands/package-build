---
shortcode: diagnostics
name: { full: "Diagnostics" }
type: doc
subType: reference
texinfo:
  parent: homepage-root
  after: [configuration]
---

# Diagnostics

Every warning or error this toolchain emits is machine-parseable and says
where it is. This document is for the person reading a wall of that output:
what the fields mean, why a field is sometimes missing, why a run's exit code
does not always track its warning count, and how to parse the output
yourself. `engine/diagnostics.mjs` is the module that owns the contract;
everything here is read from it.

A missing inline name or spoiler relationship target is a warning and does not stop a build. A malformed inline name address is an error.

## The located form

A finding about a file is printed as:

```text
file:line:column: severity: message
```

For example:

```text
assets/content/Regions/Capital_Nome.md:43:635: warning: address [[place-kenbetpat]] resolves to no note — no package publishes it. Fix the shortcode, or declare the package that does as a dependency and run `package-build deps fetch` — in "The Capital Nome".
```

That is the same shape every C-family compiler, `tsc` and ESLint already use,
which is deliberate: an editor, a CI annotator or a `grep` parses it with no
knowledge of this build. `formatDiagnostic` builds the line and
`formatLocator` builds the `file:line:column` part of it; `severity` is
either `warning` or `error`, and `message` is one sentence. (`package-build items
coverage` also prints `info` lines on stdout, a report rather than a finding.)

The path is relative to the working directory — during a build, the
consuming repository's root — because that is both shorter to read and what
an editor resolves a relative diagnostic against. A file outside the working
directory keeps its absolute path; a `../../..` locator would help nobody.

Three rules hold the form together.

### The path starts the line

A located diagnostic is never indented and never carries a prefix — not a
timestamp, not a severity tag, nothing before the file name. `emitDiagnostic`
prints every diagnostic with a bare `console.error` or `console.warn`,
deliberately bypassing this toolchain's own `loglevel` logger, whose
configured `[timestamp] [WARN]:` prefix occupies exactly the position a
parser reads the path from. A greedy path pattern would swallow that prefix
and hand a reader a filename nothing can open. Progress and summary lines are
not diagnostics and go through `loglevel` as ordinary prose — see
[Summary counts and prose are not findings](#summary-counts-and-prose-are-not-findings)
below.

### A field is dropped, never guessed

`formatLocator` reports the most precise position it can honestly establish
and nothing more:

- `file:line:column: …` when a line and a meaningful column are both known.
- `file:line: …` when only the line is — a column is ignored entirely once
  there is no line to pair it with, since a column alone locates nothing.
- `file: …` when nothing beyond the file itself could be established.

A finding about an entire image or directory uses the file-only form.

Nothing ever defaults to `1:1`. A missing position that silently became `1:1`
would send a reader to the top of the file — usually the frontmatter — for
every diagnostic that could not otherwise be placed, and it would look
exactly like a real position instead of an absent one.

### An implicit position is recovered by search

Some diagnostics know their position by construction — a compile pass
tracking a scanner's offset as it reads a note's body. Others know only that
something is wrong with a literal a file contains — a wikilink, a caption, a
localization key — and never carried a byte offset in the first place.
`engine/diagnostics.mjs` supplies one function for the first case and three
for the second, and all of them fall back to `{}` — an empty spreadable
object — when a position cannot be established, so a caller writes
`{ ...position }` and gets the drop-not-guess rule for free.

**`positionInBody(body, offset, opts)`** answers the constructed case: where
a character offset into a note's parsed **body** falls in the note's **file**.
Three corrections apply, each only where it is true:

1. The frontmatter's own lines are not part of the body, so an offset is not
   a file line until they are added back (`opts.bodyLine`).
2. The body is trimmed before it is scanned, which can strip leading
   whitespace from only its first line; `opts.bodyColumn` restores it, and
   only on that line.
3. A body is scanned **after** its content tables expand, so an offset can
   land in text nobody authored. `opts.lineMap` — from
   `expandContentTables` — maps each scanned line back to the authored line
   it came from. A line with no authored source reports the directive that
   generated it and **no column**, because there is no authored character to
   point a column at; `positionInBody` marks this `generated: true`.

**`positionOfLiteral(text, needle, occurrence)`** answers the plain case: a
string the reader can see in a file that is not a note body — a manifest, a
lockfile, a config file, a file being checked as raw text rather than parsed
frontmatter. Because one literal can appear more than once, `occurrence`
(1-based, default `1`) selects which match the position is for — the caller
counts how many times it has already seen the literal in this file and passes
the next number, so four identical findings on one note land on four
different lines or columns instead of collapsing onto the first.

**`positionInFrontmatter(raw, key, value, opts)`** locates a **top-level
frontmatter key** by searching the fence rather than the whole file — a bare
search for a key like `name` or `type` would routinely match a line of prose
first. Passing `value` narrows the match to the entry that carries it, which
is what a list-valued key (`tags`) needs: the finding belongs on the
wrong entry, not on the key that introduces the list. `opts.topLevel`
requires the match at column 1, for a key name that is legal both at the top
level and nested — without it, a finding about the top-level key could
resolve to the nested one.

**`positionOfYamlPath(text, keyPath, opts)`** and
**`positionOfFrontmatterPath(raw, keyPath, opts)`** locate a node by
**path** rather than by searching for a name, which is the right tool once a
name can legally appear in more than one place — `data.weight` and a
top-level `weight` are different keys, and a name search finds whichever
comes first. `keyPath` is an array of map keys (strings) and sequence indices
(numbers); `yamlKeyPath(field)` turns a dotted path as a message would write
it — `packs[1].name`, `site.sections.affliction.title` — into that array,
refusing the whole path rather than resolving part of it if any segment does
not parse. `positionOfYamlPath` re-parses the document to get a node with a
range attached — the loader that originally read the file discards ranges
once the data is materialized, so carrying a parallel position tree through
configuration resolution would be a second representation of the same file to
keep in sync. `positionOfFrontmatterPath` is the same lookup scoped to a
note's frontmatter fence rather than a whole document.

By default the position is the node's **value** — a finding that a value is
wrong belongs on the value. Passing `opts.key: true` reports where the last
segment is **declared** instead, for a finding that names the field itself
(`site.sections.x is not a recognized option`) — in a flow mapping like
`{ title: X, banner: Y }` the key and the value are different columns on the
same line, and a field-naming finding should send the reader to the field,
not to whatever happens to be written there. `opts.expectedValue` requires the
node to hold that scalar value; a mismatch has no position.

## A configuration error is located the same way

`content-config.mjs` and `config.mjs` report every configuration check
through one `fail()`, which names the offending key's dotted path and knows
nothing about where in the file it was written.
`locateConfigError`, in `engine/pack-config.mjs`, is where the path becomes a
position: it turns the dotted field into a `keyPath` with `yamlKeyPath`, asks
`positionOfYamlPath` for that key's own declaration (`{ key: true }`), and
falls back one level to the **enclosing mapping** when the exact key has no
node of its own — a required key that is simply absent has nothing to point
at but the block it belongs in. A field one level deep with nothing above it
but the whole document gets no position at all, which is the same
drop-rather-than-guess rule applied one level higher.

This only runs against a YAML configuration. An `.mjs` configuration is
JavaScript, not data a YAML parser can be asked for a range in — feeding it
to one would not fail, since arbitrary JavaScript source routinely also
parses as _some_ YAML document, and the resulting position would point at a
line that has nothing to do with the key. A wrong position is worse than
none, so `positionInConfig` (the function behind `locateConfigError`) checks
the file extension first and returns `{}` for anything that is not
`.yaml`/`.yml`.

A configuration finding reads the same as any other:

```text
package-build.config.yaml:382:64: error: package-build config: `site.sections.being.descrption` is not a recognized option (expected one of: title, banner, description, listType, listSubType).
```

## A worked case: the three states of a note

A place note with an empty body is a **stub**, and the diagnostics about one show each
rule above in turn.

An empty body must be deliberate, so a stub that says nothing about itself is an
error, located at its `type:` line — the key whose value made the note what it
is:

```text
Regions/Eilwith/Weyshott.md:4:1: error: this note has no body, so it is a stub — and a stub carries a `description`, which is the only sentence a reader gets and what every table listing it prints
```

A body that reduces to a placeholder is located **by searching the file for the
phrase the rule matched**, which is the implicit-position rule: the finding is
about a literal, so it lands on that literal rather than on the frontmatter:

```text
Regions/Eilwith/Harad.md:14:1: error: this note's body says only "_To be written._", so it publishes a page that tells a reader nothing — empty the body to make this a stub, or write it
```

A link into a stub is refused, and because the stub is in the index the message
can name the file to open rather than reporting that the address resolves
nowhere:

```text
Regions/Eilwith/Eilwith_Region.md:41:14: error: address [[place-weyshott]] names a stub at Regions/Eilwith/Weyshott.md, which has no body and therefore no page — name it in prose, or write the note
```

A body that may be a draft that forgot its marker is a **warning**, because the
rule is a guess and a corpus holds many short notes that are complete:

```text
Rituals/Meivor.md:3:1: warning: this note's body is 4 word(s) and carries no `draft` tag — tag it if it is a beginning, and leave it alone if it says everything it has to say
```

And the counts, and the drafts nothing has touched in longest, are **prose**:
a note nobody has finished is not wrong, so it is listed rather than flagged,
and the summary carries no position because it has none.

```text
thalorna: 2572 notes — 2089 full, 464 draft, 19 stub.
```

## A worked case: a note's culture

A setting guide, racial guide or character creation note must name its
culture. When `data.culture` is missing, `package-build lint` reports the error
at the `subType:` line.

```text
assets/content/Guides/G1.md:5:1: error: a setting guide, racial guide or character creation note must state `data.culture`, naming a culture lore note
```

On other `doc` subtypes the error points to the `culture:` key.

```text
assets/content/Guides/G2.md:8:3: error: `data.culture` is stated by a setting guide, racial guide or character creation note, and this note's `subType` is none of `settingguide`, `racialguide` or `chargen`
```

A `lore` note of `subType: culture` is its own culture. It may leave the field
out or name itself, by its shortcode or by any longer form of its Address; a
value naming any other note is located at the value, and the message gives the
Address the value names:

```text
assets/content/Lore/Hillfolk.md:8:12: error: data.culture reedflats-note-lore-reedfolk names another note; a culture note's data.culture names the note itself
```

The content index also checks inherited cultures. A place or
affiliation with no culture of its own whose `data.parents` resolve to different
cultures is located at its `parents:` key, and names each culture with the
parent it came through:

```text
assets/content/Places/Causeway.md:8:3: error: data.parents resolve to different cultures (reedflats-note-lore-reedfolk via reedflats, reedflats-note-lore-hillfolk via stonecrest); state data.culture
```

A polity whose seat and governed places disagree is located at `seat:`, or at
`data:` when it states no seat. Because the index is read by every build, the
conflict fails the index and each command that reads it without collecting
problems, listing every conflict at once. Stating `data.culture` on the note
resolves it. The rules are under
[Culture in the index](reference/format-details.md#culture-in-the-index).

## A worked case: names and a note's language

A note's `name` lists its other names under language codes. A key that is
neither `full`, `demonym`, `sort`, a character's `given` or `clan`, nor a code
`languages:` declares or `en` is an error at the key, `aliases` among them:

```text
assets/content/Beings/Ada.md:3:21: error: `name.aliases` is not valid for this note: a name lists its forms under a language code `languages:` declares, or `en`
```

A list that is not a list of nonempty strings is an error at its key, and a form
under `en` that repeats `full`, ignoring case, is an error at the form:

```text
assets/content/Beings/Ada.md:3:30: error: `name.en` repeats `name.full` (ada vale); leave it out
```

A non-English `name.<language>` list produces the warning
`frontmatter.name-list-deprecated`. The warning names the equivalent map: the
first list entry becomes `full` and the rest become `aliases`. Remove an empty
list. A list under `en` raises no warning.

The other three come from deriving each note's language into the content index,
and each is located at the value that causes it. A `data.lang` naming no
declared code:

```text
assets/content/Lore/Tale.md:4:14: error: data.lang vyal names no language: state a code `languages:` declares, or en (en, kiic, tenl, vyl)
```

A `data.culture` whose culture states no `data.lang` and inherits none from its
parent cultures:

```text
assets/content/Beings/Ada.md:5:17: error: data.culture lore-folk resolves to no language: state data.lang on the culture or on a parent culture
```

Every `data.parents` entry on a cycle, one finding for each note of the cycle,
at the entry naming the next; a note naming itself is a cycle of one:

```text
assets/content/Places/West.md:4:19: error: data.parents.0 names place-east, which closes a parents cycle; a note is never its own ancestor
```

A note that writes no `name.full` prints the name in its language, which the
index resolves once every note's language is known. A note with neither, here
naming its subject in two languages and stating none, is an error at `name`
(`frontmatter.name-unresolved`):

```text
assets/content/Places/Pass.md:4:1: error: neither name.full nor a name in the note's language: the note names its subject in vyl and tar but states no language; write `name.full`, or state data.lang on the note, its culture or a parent
```

Like a culture conflict, each of these errors fails the index and every command
that reads it without collecting problems. The rules are under
[a note's language](reference/format-details.md#a-notes-language) and
[names](reference/format-details.md#frontmatter-has-three-regions).

A `name.full` that repeats the name the note would print without it is a
warning at `name.full` (`frontmatter.name-full-redundant`); the fix is to leave
it out:

```text
assets/content/Places/River.md:4:9: warning: `name.full` repeats the note's name under `name.vyl` (Andara); leave it out
```

## Book page-break findings

The optional [book page break](authoring/links-and-markup.md#book-page-breaks)
uses only `--- {.page-break}` between blocks at the note's top level.
Other classes, ids or attributes on an attributed `---` line receive findings
at their opening brace. A `.page-break` on `***` or `___` receives a finding
at the marker. A marker inside a list, block quote, alert, footnote definition,
secret block or fenced div receives `a page break stands between blocks at the top level of a
note`, at that marker's line and column. Missing surrounding blank lines
receive the same placement finding. Code blocks and complete verse divs are
literal and receive no page-break findings.

The author lint, pack compiler, site build, both preview views and book source
generation report these errors from the same scanner. A valid marker is
omitted on screens and emits a weak page break in the book, avoiding an extra
blank page at a page top.

## A worked case: versions of a work

[Versions of a work](authoring/links-and-markup.md#versions-and-stanza-labels)
share a page-local `work=` key and the same stanza shape. For example:

```markdown
::: {.verse work=watch lang=en}
The watch arrives.

The harbor wakes.
:::

::: {.verse work=watch lang=en}
Another telling has only one stanza.
:::
```

The opening lines receive findings naming canto 1 and its differing stanza
counts, two and one. The first version is included in the disagreement. A key
used by only one version is also a finding at that div's opening line.

A concrete `enc=` creates its own script and Roman presentations from one
original; the display does not add a second authored version. Source newlines
join unless `/` ends the line. Blank lines and `//` end stanzas. A canto uses
`--- {.canto}` on its own line after a blank line. A leading, trailing or
consecutive canto separator without a stanza between is located at the break
itself. Authored `***` is a finding. Language and encoding findings retain their positions in the single
authored original, including text inside names, directions and speaker labels.
The content index records that original once in `runs`.

## Emphasis in non-English spans

Bold or italic Markdown inside a span whose effective language tag is not
English is an error at the opening emphasis marker. This applies to declared
and BCP 47 languages, including spans that inherit a language from an enclosing
span, div or fence. English tags (`en` and tags beginning `en-`) remain
eligible. Escaped or unmatched delimiters are literal text. The diagnostic
names the language supplied by the span or inherited from its enclosing
construct:

```text
a span in non-English language `vyl` holds no bold or italic markup
```

For example, `[a *word*]{lang=vyl}` locates the finding at the `*` that opens
the emphasis. A font does not make the markup valid; the language rule applies
to the span whether its text uses a script face or ordinary type.

Use `[word]{.emph}` for emphasis in a non-English span. It inherits the
surrounding run's language, face and encoding. These findings point to the
opening `[` of the emphasis span:

```text
a span in non-English language `vyl` holds no `.strong` emphasis
`vyl` marks emphasis with a word, not a mark; write the word
a span takes `.emph` or `.strong`, not both
```

## A name's ref

A `ref` on a `.name` span names the note the span stands for. If a well-formed
address names a missing note, `name.ref-unresolved` warns at the `ref` value.
The build keeps the authored name and continues.

```text
ref "being-tomr" names no note in this package or its declared dependencies
```

Type and placement errors point to the attribute they concern.

```text
data-type is for a name with no note; the ref states the type
ref= belongs on a .name span; a wikilink never takes ref
```

A value beginning `#` is a page-local key. A malformed note address or a
malformed page-local key reports a `name.ref-invalid` error at the `ref` value.

```text
ref "#" must be a note address or a page-local key such as #jane
```

A wikilink written with `{ref=…}` is an error at the wikilink, stating that its
address is its ref.

## A name's first use

A name-marking finding is a `warning`: it reports and never fails lint. A
`.name` span with no `ref` whose label is an indexed note's full name or listed
form is reported at the span, naming the note to link or tie it to:

```text
assets/content/Lore/Ferry.md:12:1: warning: first-use/unlinked-name: “Arden” names “Arden Vale”; use a link to “test-note-place-arden”, or tie it with ref=
```

## Native presentation is explicit

`enc=` resolves an encoding document and infers its language and font.
`enc=default` leaves Roman text unchanged. A conflicting explicit language or
font is a finding at that attribute. Encoding-note schema errors point to
frontmatter; missing, duplicate or malformed font glyph codes point to
`fonts.json`. Their original source positions survive preview, lint, site,
Foundry and book builds. Text diagnostics use code-point columns; run offsets
and captured index coordinates retain UTF-16 units.

## Summary counts and prose are not findings

A run's progress and summary lines — `42 address(es) across 10 note(s).`,
`Formatting is clean (120 file(s)).`, `3 of 22 compared field pair(s)
disagree between the specification and the declaration that compiles them.`
— are not diagnostics and are never emitted through `emitDiagnostic`. They
carry no file, no position and nothing for a parser to act on; printing them
in the located form would be a lie about what is known; a machine reading the
findings has to skip them regardless, since they have no `file:line:column:`
prefix to key on. They go through this toolchain's ordinary `loglevel`
logger and keep whatever prefix that logger is configured with.

## Both severities go to stderr

`emitDiagnostic` writes both a `warning` and an `error` to `console.error`.
`console.warn` writes to `process.stderr` too — in Node it is simply another
name for `console.error` — so there is no separate warning stream to redirect
a build's findings away from its errors. Splitting warnings from errors, or
suppressing one severity, means reading the emitted `severity` field, not
picking which stream to listen on. A shell filter that assumes warnings land
on stdout and errors on stderr will see nothing on stdout and everything on
stderr, including every warning.

## Which commands exit non-zero

The rule that recurs everywhere a command reports diagnostics: **a run fails
when it reports at least one `error`-severity diagnostic. A `warning` alone
never fails a run.** `bin/report.mjs`'s `reportFindings` draws this line once
for the commands built from the package's pure rule functions (`package-build
lint`, `package-build lang check`, `package-build lang coverage`,
`package-build yaml`): it emits every finding
and returns only the count whose `severity` is `error`, and the command sets
`process.exitCode = 1` exactly when that count is nonzero. Commands whose
findings are hand-assembled — `package-build links`, `package-build
reachability`, `package-build site build`, `package-build package compile` — apply
the same rule by construction: everything they can report is a broken
address, a dead link or a document Foundry would silently drop a field from,
so every finding they emit is already `severity: "error"` and any finding at
all fails the run. `package-build site build` also reports what `texi2any`
prints while converting a package's Texinfo manuals, with the severity the
converter gives each message: its warnings are `warning` and do not fail the
run, and its errors are `error`.

**A corpus problem always fails, regardless of severity or a `--strict`
flag.** When the content tree itself cannot be indexed — a note the walk
cannot record, most often a declared `package:` key — the note is absent from
every other answer a command gives. Reporting it and still exiting `0` would
call the tree clean while silently omitting a note, so every command that
indexes a corpus (`lint`, `links`, `reachability`, `addresses diff`) fails on a corpus problem unconditionally, before it
evaluates anything else.

**A few commands report advisory findings that never fail the run on their
own**, and say so where they emit them: `adventures` reports adventure findings
and unused or unmatched adventure exceptions as warnings; `format`
reports where this repository's Prettier configuration diverges from the
shared convention as a `warning`, because a repository's own configuration
is allowed to win on purpose; `addresses diff` reports a withdrawn or renamed
published address as a `warning` by default and only as an `error` under
`--strict`, since retiring or renaming content is legitimate and the check
exists to make sure it was noticed, not to forbid it; `release` reports a book finding on
stderr and never fails the release over it; `deploy` reports a previous tree it
could not remove as a `warning`; and
`lang coverage`'s unreferenced-key half is advisory without a way to promote
it — nothing can see every way a key might be reached, so failing a build
over one would teach people to stop reading the report.

| command                                              | reports                                                                                                                                                           | fails when                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package-build adventures [paths..]`                 | adventure findings and unused or unmatched adventure exceptions as warnings                                                                                       | configuration or read errors; a completed report exits 0 even with warnings                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `package-build-preview`                              | a rendering finding, as a located diagnostic on stderr; stdout carries only HTML (or CSS with `--css`)                                                            | an argument is invalid or rendering fails                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `package-build init [directory]`                     | under `--check`, each unmet project requirement as an `error` located at the file that lacks it                                                                   | required answers are missing, the target conflicts with an existing project file, a generated file cannot be written, or `--check` finds an unmet requirement                                                                                                                                                                                                                                                                                                                                                                                                       |
| `package-build ci`                                   | no diagnostics of its own; a failing step's output passes through                                                                                                 | a step fails, no pull-request workflow supplies runnable steps, Docker is unavailable for the default mode, or the replay cannot start                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `package-build clean`                                | no diagnostics                                                                                                                                                    | a thrown error, such as a missing or invalid configuration                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `package-build cache prune`                          | no diagnostics                                                                                                                                                    | a thrown error: an invalid `PACKAGE_BUILD_CACHE_DAYS` or configuration, or a directory that cannot be removed                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `package-build assets`                               | an asset finding as a located `error`: a file no provenance record covers, a record missing `attribution`, `license` or `ai`, two files claiming one address      | any asset finding (nothing is staged), a row that copies a picture root, a `packageBuild.assetTransform` that cannot be loaded or exports no `transform`, or any other thrown error                                                                                                                                                                                                                                                                                                                                                                                 |
| `package-build stage reset`                          | no diagnostics                                                                                                                                                    | the configuration is invalid or a stage directory lies outside the project                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `package-build calendars`                            | a calendar problem as a located `error` when a calendar note is the cause                                                                                         | the index is missing or invalid, a calendar shortcode is invalid or duplicated, a calendar has no world year, or the version is invalid                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `package-build datefrom <calendar> <date>`           | a calendar or content-tree problem as a located `error`                                                                                                           | the content tree or calendar is invalid, the era is missing or mismatched, or the date does not resolve to one day                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `package-build dateto <calendar> <canonical-date>`   | a calendar or content-tree problem as a located `error`                                                                                                           | the content tree or calendar is invalid, the canonical date is invalid, or no era covers that day                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `package-build manifest`                             | a manifest-key problem as a located `error` at the configuration file and the key's position; a flags problem likewise                                            | `packageKind` is `documentation`, `packageBuild.manifestFlags` cannot be loaded or exports no `flags`, or a manifest key cannot be supplied                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `package-build site-root`                            | an unindexable note as a located `error`                                                                                                                          | `<out>/<contentPackage>/` holds no rendered site, or the content index cannot be built                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `package-build types check`                          | a declaration or export problem as a located `error` at the declaration file                                                                                      | a project declaration fails to type-check or an exported entry point is missing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `package-build schema`                               | no diagnostics                                                                                                                                                    | a thrown error; an empty `packageBuild.schema` logs and exits 0                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `package-build lang check`                           | a localization finding at the file and position; `packageBuild.lang.help` is printed before the first failure                                                     | any localization finding is `error`-severity, `packageBuild.lang.sources` matches no file, or any other thrown error                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `package-build lang hardcoded`                       | an unlocalized user-visible literal or a template that does not compile, each as a located finding                                                                | any literal is unlocalized, any template fails to compile, `packageBuild.lang.templates` matches nothing, or any other thrown error                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `package-build bump [packages..]`                    | no diagnostics                                                                                                                                                    | the working directory holds no `package.json` or `package-lock.json`, or a named package is not a declared dependency                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `package-build changelog check`                      | a changelog finding as a located diagnostic; an undeclared label or a code-like token is a `warning`                                                              | a named file does not exist or any finding is `error`-severity                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `package-build changelog group`                      | an undeclared label as a located `warning`                                                                                                                        | a named file does not exist                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `package-build bundle check`                         | a manifest-against-bundle finding located at the bundle                                                                                                           | the staged manifest or bundle is missing, or the two disagree                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `package-build release`                              | a book finding as a located diagnostic on stderr                                                                                                                  | a thrown error, such as an unstaged package; a book finding never fails the release                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `package-build deploy <stage>`                       | a previous tree that could not be removed, as a `warning` located at that tree                                                                                    | `FOUNDRYVTT_<STAGE>_DATA` is unset or any other thrown error; the warning alone exits 0 because the new package is installed                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `package-build website-images`                       | a picture, provenance or image recipe problem as a located diagnostic                                                                                             | a picture's file has no address, a provenance record cannot be read, an image recipe raises a finding, or the output directory lies inside a private art root                                                                                                                                                                                                                                                                                                                                                                                                       |
| `package-build cdn publish`                          | a picture or note problem as a located diagnostic; a note problem is a `warning`                                                                                  | a picture's file has no address, a picture fails to upload, `--set` is `default.json` or a path, `site.assets` is undeclared for Cloudflare, a destination or planned key is unsafe, or an upload lacks access to its store                                                                                                                                                                                                                                                                                                                                         |
| `package-build container <stage> <action>`           | no diagnostics of its own                                                                                                                                         | the command exits with `docker`'s status, except that `rm` exits 0 and `restart` ignores the status of its `docker stop`; it exits 1 itself when Docker is not on `PATH`, the stage's data root is unset, missing or a remote target, the stage has no port, a `FOUNDRYVTT_CONTAINER_S3` input file is missing or irregular, or the configuration is invalid                                                                                                                                                                                                        |
| `package-build e2e <action>`                         | a seeding warning as a located diagnostic; suite output passes through                                                                                            | `seed`: the data-root variable of the end-to-end stage is unset or any other thrown error; `run`, `open`, `fast` and `sweep` exit with the suite's status, and 1 when `packageBuild.e2e.suite` names no runner for the action                                                                                                                                                                                                                                                                                                                                       |
| `package-build encode [text..]`                      | `file:line:column: error: message`, with `<text>` or `<stdin>` as the file and Unicode code point positions; a finding with no position is `file: error: message` | a file is unreadable, the `--out` file cannot be written, the encoding document does not resolve, `--enc` is not `default` and the content index or configuration has a problem, or the conversion is refused (1); a usage error exits 2                                                                                                                                                                                                                                                                                                                            |
| `package-build decode [text..]`                      | the same as `encode`                                                                                                                                              | a file is unreadable, the `--out` file cannot be written, the encoding document does not resolve, `--enc` is not `default` and the content index or configuration has a problem, or the conversion is refused (1); a usage error exits 2                                                                                                                                                                                                                                                                                                                            |
| `package-build lint [root]`                          | an address, frontmatter, schema, charset, icon or HTML finding                                                                                                    | an address, frontmatter, schema, charset, icon or HTML finding is `error`-severity, or the corpus cannot be indexed                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `package-build content-format schema`                | a claim naming a field no supplied schema declares                                                                                                                | it reports any finding at all, or a `--schema` entry is not `<system>=<path>`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `package-build content-format fields`                | a field pair that the specification and the declaration disagree on                                                                                               | it reports any finding at all                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `package-build links [root]`                         | a dead link or anchor, a stale or unaddressable foreign manifest                                                                                                  | it reports any finding at all, an index is unusable, or the corpus cannot be indexed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `package-build reachability <dir> [file]`            | an orphaned document                                                                                                                                              | it reports any orphaned document, or the corpus cannot be indexed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `package-build addresses diff --from <artifact>`     | a withdrawn or renamed published address, `warning` by default and `error` under `--strict`                                                                       | the corpus cannot be indexed (always); otherwise only with `--strict`; `diff` without `--from`; or a baseline this build cannot compare                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `package-build format [paths..]`                     | a divergence from the shared Prettier convention as a `warning`; an unformatted file as a located `error`                                                         | a file it checked is not formatted (or, under `--write`, could not be brought to a fixpoint), or `--check` and `--write` are both given; never on a shared-convention divergence                                                                                                                                                                                                                                                                                                                                                                                    |
| `package-build markdown [paths..]`                   | a markdownlint finding                                                                                                                                            | a markdownlint or markup error remains after `--fix`, or exists without it; warnings are advisory                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `package-build content-index [root]`                 | an unindexable note as a located `error`                                                                                                                          | a thrown error                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `package-build content build`                        | a build problem or finding as a located diagnostic; a preparation warning as a `warning`                                                                          | arguments, preparation or any build operation fails; publication readiness alone does not                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `package-build content check`                        | as `content build`, without the findings that need answered SQL tables                                                                                            | as `content build`; a passing check build is still not valid for release                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `package-build content migrate attributes [paths..]` | conflicting spellings as located warnings; affected file count                                                                                                    | a path is missing or a file cannot be read or written; `--check` exits 0 when rewrites are pending                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `package-build content migrate spoiler [paths..]`    | each `secret` spelling it cannot place as a located `warning`; a failed proof or unreadable front matter as an `error`                                            | a path does not exist, a note's front matter does not parse, or a rewrite fails its proof                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `package-build content run <targets..>`              | each selected target's findings as located diagnostics                                                                                                            | arguments or preparation fail, or a selected target reports an `error`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `package-build site build`                           | a gate finding or a page finding as a located `error`; a script-font finding; a Texinfo conversion message as a located `warning` or `error`                      | any gate finding (no homepage, a wikilink in frontmatter, an address that cannot be derived, an unusable or unaddressable foreign manifest, a conflicting address), any table or wikilink error while writing pages, a script-font finding, a Texinfo manual that fails to convert (a `texi2any` error, a `texi2any` that is not installed or runs longer than five minutes, a manual named `js` or named like another apart from case), an invalid runtime URL override, a missing site setting, or a search index that cannot be built; a `warning` alone exits 0 |
| `package-build site serve`                           | a build finding for each rebuild while the server keeps running                                                                                                   | the site's settings or cached menu cannot be read, or HTTP cannot start or stops unexpectedly                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `package-build pdf`                                  | a book finding as a located diagnostic; a picture the book cannot carry is a `warning`                                                                            | any finding is an `error` (an unknown `--book`, a missing `coverImage`, `document` or `front` file, a book that selects no note, an uncovered note under `pdf.coverage: error`, a link that resolves nowhere), a requested book was not written or did not compile, or any other thrown error; a stated reason not to build (only a homepage note, no `pdf:` block, no content tree) exits 0                                                                                                                                                                        |
| `package-build map`                                  | `--tree` reports a place with no parent, a parent that does not resolve or a cycle as an `error`; other findings are `warning`                                    | `--tree` reports an `error`-severity finding, no drawing is asked for, a named place is not one, `--horizon` is not a marker of the days scale, the renderer fails, a dependency's index cannot be read, or the corpus cannot be indexed; never on a warning                                                                                                                                                                                                                                                                                                        |
| `package-build lexicon <language>`                   | a content-index finding or an encoding or face problem as a located `error`                                                                                       | a content-index finding, an unknown language, encoding or face, a missing language note or encoding selection, or an invalid conversion                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `package-build core`                                 | a content-index problem, a missing `data.concepts`, or an unknown `--language`, each as an `error`                                                                | any such finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `package-build items coverage`                       | each item without a block as an `info`-severity line on stdout, located at the item                                                                               | the system is unsupported, the configuration is invalid, or content cannot be read; an item without a block alone exits 0                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `package-build prose lint [path]`                    | a prose finding as a located `warning`                                                                                                                            | an option is invalid, a path is unreadable, or `--fail-on-warning` is given and a finding exists                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `package-build prose score [path]`                   | a note outside its band as a located `warning` whose message begins `prose-score/band:`                                                                           | an option is invalid, a path is unreadable, or `--fail-outside` is given and a note is outside its band                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `package-build npc new`                              | a spec, culture, appearance-profile or name-list problem as a located `error`                                                                                     | the spec or `--out` is unusable, the culture, profile or name lists have problems, the spec's `name.full` does not fit the lists, or its `shortcode` already names a being                                                                                                                                                                                                                                                                                                                                                                                          |
| `package-build npc prompt [address]`                 | an unresolvable address or setting as an `error`                                                                                                                  | the address, settings or indexed items cannot be resolved                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `package-build vehicle prompt <address>`             | an invalid source note or lint finding as a located `error`                                                                                                       | arguments are invalid, inputs do not resolve, a lint error is found, or the prompt cannot be composed                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `package-build settlement`                           | a JSON report on stdout and each missing or invalid input as a located `error` on stderr                                                                          | an error or incomplete operation; exit 0 only when no inputs are missing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `package-build docs links`                           | a link or anchor that does not resolve, as a located `error`                                                                                                      | a link or anchor fails to resolve                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `package-build docs index`                           | a page that is not indexed, as a located `error`                                                                                                                  | a page is not indexed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `package-build deps fetch`                           | no diagnostics                                                                                                                                                    | the fetch itself throws, including `--from` without `--id` when the repository declares anything but exactly one dependency                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `package-build package compile`                      | a pack JSON generation finding, each as a located `error`                                                                                                         | pack JSON generation reported any `error`-severity finding (checked, and the compile refused, before any pack is written), a compiled pack fails its Scene/Level integrity check, or `packageKind` is `documentation`                                                                                                                                                                                                                                                                                                                                               |
| `package-build package unpack`                       | no diagnostics                                                                                                                                                    | `packageKind` is `documentation` or a thrown error                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `package-build package clean`                        | no diagnostics                                                                                                                                                    | `packageKind` is `documentation` or a thrown error                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `package-build yaml [paths..]`                       | a YAML finding                                                                                                                                                    | any YAML finding is `error`-severity                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `package-build lang coverage`                        | a missing reference as an `error`; an unreferenced key as a `warning`                                                                                             | a referenced key is missing, the source globs match nothing, or any other thrown error; an unreferenced key never fails the run                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `package-build docs item-fields`                     | under `--check`, an `error` located at the generated page when it is out of date                                                                                  | `--check` is given with no destination, `--check` finds the page differs from what is committed, or any other thrown error                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `package-build content migrate player-blocks`        | a review list for passages or handouts that need a decision                                                                                                       | arguments, package configuration or a file operation fails                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

A `markdown` finding begins with the markdownlint rule and name, such as
`MD013/line-length`; a `prose lint` finding begins with the retext source and
rule, such as `retext-readability/<rule>:`; a `prose score` finding begins with
`prose-score/band:`. Other findings carry no code, and the command, the file
and the position say where they came from. A packaging command with no
diagnostics reports a failure as one line, `package-build: <message>`, with no
stack and no location. A content command with no diagnostics (`deps fetch`,
`package unpack`, `package clean`) reports it as
`[<ISO timestamp>] [ERROR]: <message>`.

Every command also fails on a thrown error unrelated to a diagnostic — a
missing configuration, an unreadable file, a network failure — with status 1,
reported as one line with no stack. Two kinds of status are not a finding
count at all: `encode` and `decode` exit 2 on a usage error, and `container`
and `e2e run|open|fast|sweep` exit with the status of the child process they
ran. [Commands](commands.md) states each command's exit status in full.

## A worked example

This parses a run's diagnostics the way a script or a CI step would: run the
command, capture stderr, turn each line into a record, and decide what to do
based on the `severity` field.

A command that emits a few diagnostics, using the same `emitDiagnostic` every
pass in this package calls:

```js
// emit.mjs
import { emitDiagnostic } from "@heroiclands/package-build/engine/diagnostics";

emitDiagnostic({
  file: "assets/content/Regions/Capital_Nome.md",
  line: 43,
  column: 635,
  severity: "warning",
  message:
    "address [[place-kenbetpat]] resolves to no note — no package publishes it. " +
    "Fix the shortcode, or declare the package that does as a dependency and " +
    'run `package-build deps fetch` — in "The Capital Nome".',
});
emitDiagnostic({
  file: "assets/content/Regions/Capital_Nome.md",
  line: 12,
  severity: "warning",
  message: "`system.sohl.unemitted` is declared but no builder ever sets it",
});
emitDiagnostic({
  file: "assets/content/Regions/Capital_Nome.md",
  severity: "error",
  message: "duplicate frontmatter key `name` — the second declaration wins and the first is dead",
});

// A build's own summary line: prose, not a finding.
console.log("3 finding(s) across 1 note(s).");
```

A parser that runs it, reads its diagnostics off stderr, and reports the
split:

```js
// parse.mjs
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

// `formatDiagnostic`'s own grammar, read backwards: the path is whatever
// comes before an optional `:line` and `:line:column`, then
// `severity: message`. A field the diagnostic dropped is simply absent from
// its capture group — never a guessed `1:1`.
const LOCATED =
  /^(?<file>[^:]+?)(?::(?<line>\d+))?(?::(?<column>\d+))?: (?<severity>warning|error): (?<message>.+)$/;

function parseDiagnostic(line) {
  const m = LOCATED.exec(line);
  if (!m) return null;
  const { file, line: ln, column, severity, message } = m.groups;
  return {
    file,
    ...(ln ? { line: Number(ln) } : {}),
    ...(column ? { column: Number(column) } : {}),
    severity,
    message,
  };
}

const child = spawn(process.execPath, [fileURLToPath(new URL("./emit.mjs", import.meta.url))]);
let stderr = "";
child.stderr.on("data", (chunk) => (stderr += chunk));
await new Promise((resolve) => child.on("close", resolve));

const findings = stderr.split("\n").filter(Boolean).map(parseDiagnostic).filter(Boolean);
const errors = findings.filter((f) => f.severity === "error");
const warnings = findings.filter((f) => f.severity === "warning");

console.log(`${errors.length} error(s), ${warnings.length} warning(s):\n`);
for (const f of findings) {
  const where = f.file + (f.line ? `:${f.line}` + (f.column ? `:${f.column}` : "") : "");
  console.log(`[${f.severity}] ${where} — ${f.message}`);
}

process.exitCode = errors.length ? 1 : 0;
```

Running `node parse.mjs` prints:

```text
1 error(s), 2 warning(s):

[warning] assets/content/Regions/Capital_Nome.md:43:635 — address [[place-kenbetpat]] resolves to no note — no package publishes it. Fix the shortcode, or declare the package that does as a dependency and run `package-build deps fetch` — in "The Capital Nome".
[warning] assets/content/Regions/Capital_Nome.md:12 — `system.sohl.unemitted` is declared but no builder ever sets it
[error] assets/content/Regions/Capital_Nome.md — duplicate frontmatter key `name` — the second declaration wins and the first is dead
```

and exits `1`, because it saw one `error`-severity diagnostic. The summary
line the emitting process printed to stdout, `3 finding(s) across 1
note(s).`, never reaches the parser at all — it was never on stderr, and the
regex would not have matched it if it had been.

## Standard Roman punctuation

Each configured language's `data.roman` adds its own characters to the shared
Roman standard. Listing standard punctuation or literal boundaries in that
field is an error at the field. Quote pairs balance and alternate; an English
double quotation mark, `<<`, `>>` or three periods receives an error at the
source mark. A terminal is optional, and authored capitalization is preserved.

A semicolon or colon needs a comma for a pause or a period between complete
sentences. An interruption or abandoning ellipsis within a run needs an
immediate terminal; at the end of the run it may stand alone. A closing
quotation is not an outer-sentence terminal.

A native character pasted directly into a configured language run receives a
finding naming its `⟦U+XXXX⟧` spelling. Use that notation, or the chosen
encoding's codage name, inside the literal markers. The encoder checks the
codes; the Roman validator leaves their contents immutable.

A verse div uses `/` for logical line endings, `//` or blank lines for
stanzas, and `--- {.canto}` after a blank line for cantos. A literal slash is written `\/`.
Visual indentation at a logical line boundary does not add periods to the
encoded text; a period on a joined continuation line remains text. Source positions survive Markdown escapes and nested
`.emph` or `.name` spans.

Language-run diagnostic columns count Unicode code points, so a supplementary
character occupies one column. Source offsets and the SQL `runs.column` field
use UTF-16 units for source indexing. An encoding-file finding retains that
file's own location; a note's frontmatter offset is not added to it.

### Rómandon name forms

`frontmatter.name-romandon` warns when an in-world name form uses letters or
marks outside the Rómandon rules. It checks the name forms and demonyms of
cultures, peoples, polities, regions, settlements, and beings with an in-world
language. English aliases are excluded. A full title is checked only when it
equals a declared language form. Correct the form using the spelling guide.

### Player blocks

A handout needs an id and a title. Missing values produce `content.handout-needs-id` or `content.handout-needs-title` errors.
A repeated handout anchor produces one located `content.handout-anchor-duplicate` warning.
The colliding handouts remain inline on the site and in Foundry; unique handouts still receive their own pages.
Give each target a unique id to publish the colliding handouts separately. Other duplicate markup anchors remain errors.

Player blocks cannot hold alerts, another player block, or a spoiler block or heading.
These are `content.player-holds-alert`, `content.player-nested` and `content.player-holds-spoiler` errors.
A handout inside a spoiler produces `content.handout-in-spoiler` and is not extracted.
A read-aloud block may sit inside a spoiler. Both role classes on one block produce the `content.player-roles-both` warning.
An inline spoiler produces the `content.player-inline-spoiler` warning.
