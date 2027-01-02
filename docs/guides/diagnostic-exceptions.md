---
shortcode: guidesdiagnosticexceptions
name: { full: "Declare diagnostic exceptions" }
type: doc
subType: howto
texinfo:
  parent: homepage-root
  after: [guidesinventedscripts]
---

# Declare diagnostic exceptions

A diagnostic exception records that a rule does not apply to particular notes,
or to a particular script, file, localization key or template text, and says
why. Exceptions live in one place, the top-level `exceptions` list of
`package-build.config.yaml`, and they are the only way to waive a diagnostic.
Nothing about an exception lives in a note, in a script, in another
configuration key, or in the code of a check. This guide covers how to write an entry, how
to read the rule code a diagnostic carries, what the audit findings mean, what
the run summary prints, and how a check that runs outside package-build, a
guard, honors the same list.

The [configuration reference](../configuration.md#diagnostic-exceptions)
defines every key and error; the [rule reference](../reference/diagnostic-rules.md)
lists every rule.

## Read the rule on a diagnostic line

Every diagnostic line ends with the code of the rule that raised it, in square
brackets:

```text
assets/content/Nomes/Capital.md:42:17: warning: unresolved wikilink [[Kenbet_Pat]] (unknown) [link.unresolved]
```

The code is stable: the wording of the message can change, the code does not.
The line above comes from the rule `link.unresolved`. To find the rule, search
the [rule reference](../reference/diagnostic-rules.md) for the code. Its row
gives the rule's meaning, whether an exception can waive it, and its owner
stages, the stages whose complete runs together raise every finding of the rule
that an exception can suppress:

| Rule              | Owner stages | Waivable | Meaning                                     |
| ----------------- | ------------ | -------- | ------------------------------------------- |
| `link.unresolved` | `links`      | yes      | A link target resolves to a published note. |

The code goes into the `rule` field of an exception, so copy it exactly as the
line prints it. A code that is not in the reference is refused with
`config.exception-unknown-rule`.

The former `secret` spelling of a spoiler rule remains accepted in an exception. The exception applies to the corresponding `spoiler` rule.

A rule marked `no` under Waivable cannot be waived. These are the rules that
keep a secret out of published output, such as a secret member on an office
roster, a public social tie or a See also entry that reveals secret membership,
or a `.spoiler` heading that opens no page Foundry can withhold; the rules that
keep incomplete output from publishing, such as a content table with no safe
prepared output; the rules that check the exceptions themselves; and the rules
raised only while loading the configuration or by commands outside the content
stages and the three repository checks. No exception suppresses their findings, and an entry that names one is refused with
`config.exception-unwaivable` while the configuration loads:

```text
package-build config: `exceptions[0].rule` names content.table-incomplete, which no exception can waive.
```

Resolve such a finding at its source instead: withhold the secret, give the
table output that can be prepared, or correct the exception.

## Write an entry

Each entry of `exceptions` is a mapping with exactly three nonempty fields:

| Field     | Meaning                                                  |
| --------- | -------------------------------------------------------- |
| `rule`    | The registered rule code whose finding the entry covers. |
| `address` | The pattern that selects what the rule is waived for.    |
| `reason`  | Why the rule does not apply to what the address selects. |

Any other field is refused, and so is a missing or empty one. The `reason` is
read by the next person who wonders why a finding is silent, so it names the
circumstance rather than repeating the rule:

```yaml
exceptions:
  - rule: settlement.urban-share
    address: affiliation-towncouncil
    reason: The territory consists of its seat and the seat's districts.
  - rule: settlement.notes
    address: place-north*
    reason: The notes are recorded in the regional gazetteer.
```

An entry covers the findings of its own rule and no other. The
`settlement.urban-share` entry above does not suppress a
`settlement.territorial-ceiling` finding on the same polity; a note that needs
both writes two entries.

Charset exceptions select the indexed note containing the character. Charset
findings on other files, or on notes that cannot be indexed, have no note
address and remain visible.

## Choose the address

An address is a pattern of one to four hyphen-separated segments of lowercase
letters, digits and `*`, where `*` matches any run of characters. The pattern
is matched against the final segments of a note's canonical address,

```text
<package>-<system>-<type>-<name>
```

so a pattern that names the last segment, the last two, the last three or all
four selects notes in this package, never in another. For the note with the
canonical address `thalorna-note-place-khazarturn`:

| Pattern                          | Matches                                          |
| -------------------------------- | ------------------------------------------------ |
| `khazarturn`                     | Every note named `khazarturn`.                   |
| `place-khazarturn`               | That place note.                                 |
| `note-place-khazarturn`          | That place note, naming the system as well.      |
| `thalorna-note-place-khazarturn` | That place note, in full.                        |
| `place-*rgn`                     | Every place note whose name ends in `rgn`.       |
| `place-north*`                   | Every place note whose name begins with `north`. |
| `*`                              | Every note.                                      |

The system segment is `note` for a doc, place, lore, scenario or homepage note, the document-map system (such as `sohl`) for an item or actor type like affiliation, being or skill, and `none` for a folder.

A bare `*` is the universal exception: the rule is waived for the whole
package. In YAML a value that begins with `*` is an alias, so quote it:

```yaml
exceptions:
  - rule: link.unresolved
    address: "*"
    reason: The package links to notes that a dependency publishes.
  - rule: settlement.territorial-required
    address: place-*rgn
    reason: The regions declare no territory of their own.
```

Prefer the narrowest pattern that names the notes: a broad one also hides the
findings of notes it happens to cover later.

Every check that consults the exceptions, package-build's stages and guards
alike, identifies a note by its canonical address. A guard that registers or
tests a note passes the four-segment form; a bare name or a partial address is
refused.

### Address a script, a file, a key or template text

Three repository checks raise findings about something other than a note, and
their rules take an address of that kind. The Address column of the
[rule reference](../reference/diagnostic-rules.md) names it for every rule:

| Rule                                                       | Command          | Address                                           |
| ---------------------------------------------------------- | ---------------- | ------------------------------------------------- |
| `commands.script-undeclared`, `commands.script-unresolved` | `docs commands`  | An npm script name, such as `release:pack`.       |
| `commands.program-*`                                       | `docs commands`  | A file path from the repository root.             |
| `coverage.key-unreferenced`                                | `lang coverage`  | A localization key, such as `SOHL.Gear.Action.x`. |
| `lang.hardcoded-text`                                      | `lang hardcoded` | Template text, with its whitespace run together.  |

These addresses are matched against the whole script name, path, key or text,
and `*` matches any run of characters, including `:`, `/` and `.`. A note's
address is matched from its end because the package segment at its start is
implied; nothing is implied at the start of a script name, a path, a key or a
literal, so the whole of each is compared:

```yaml
exceptions:
  - rule: commands.script-undeclared
    address: release:*
    reason: The release scripts are run by the maintainer, not documented for contributors.
  - rule: commands.program-unresolved
    address: tools/dispatch.mjs
    reason: The operator selects the executable at run time.
  - rule: coverage.key-unreferenced
    address: SOHL.Gear.Action.*
    reason: Action titles are built from a prefix passed at run time.
  - rule: lang.hardcoded-text
    address: item.system.code === 'pyrn'
    reason: A placeholder showing an expression, which is code and not prose.
```

A file path does not begin with `/` and has no empty, `.` or `..` segment; a
script name and a key contain no whitespace; template text has single spaces
and no space at either end. An address of the wrong form for its rule's subject
is refused with `config.exception-address` while the configuration loads.

Each entry covers one rule. A script that has no command declaration and runs
a target the check cannot resolve raises `commands.script-undeclared` and
`commands.script-unresolved`, and needs an entry for each. A script whose
`commands.script-undeclared` finding an entry waives counts as a root, so the
scripts it runs count as reached and need no entry of their own.

## Understand the audit findings

A command that has run every owner stage of an entry's rule over the whole
content tree audits the entry. Four findings come from exceptions:

| Rule                            | When                                                                      |
| ------------------------------- | ------------------------------------------------------------------------- |
| `config.exception-unknown-rule` | The `rule` of an entry is not a registered rule, at load time.            |
| `config.exception-unwaivable`   | The `rule` of an entry is a rule no exception can waive, at load time.    |
| `config.exception-unmatched`    | An audited entry's `address` matches no subject of its rule.              |
| `config.exception-unused`       | An audited entry matches a subject of its rule but suppressed no finding. |

`config.exception-unknown-rule` and `config.exception-unwaivable` are raised
while the configuration loads. The first reads:

```text
package-build config: `exceptions[0].rule` names unknown rule link.unresolvd.
```

The other two are raised at the end of a command that audits the entry, and
each points at the entry's `address` line in the configuration file. The
unmatched message names the subject of the entry's rule: no note, or no npm
script, repository file, localization key or template text. An address that
matches nothing is a mistyped or stale pattern. An entry that matches its
subjects but suppresses nothing waives a rule they do not break: notes for most
rules, or the npm scripts, repository files, localization keys or template texts
the command and localization checks read. Both mean the
entry does no work. Both are warnings, and neither fails the command:

```text
package-build.config.yaml:3:5: warning: exception "affiliation-towncouncil" matches no note [config.exception-unmatched]
package-build.config.yaml:6:5: warning: unused exception for settlement.notes at "place-north*" [config.exception-unused]
```

Delete the entry, correct its address, or fix the rule it names.

### Which commands audit which rules

A rule is audited only by a command in which all of its owner stages finish. An
entry whose rule has an owner stage that did not run is neither reported nor
dropped: the command still applies it, and a command that runs every owner
audits it.

| Command                                | Stages that finish                                       |
| -------------------------------------- | -------------------------------------------------------- |
| `content run index lint links compile` | `index`, `sql`, `lint`, `links`, `compile`               |
| `content build`                        | `index`, `sql`, `lint`, `links`, `compile`               |
| `content check`                        | `index`, `lint`, `links`, `compile`                      |
| `content run` with fewer targets       | each target given, and `sql` with any target but `index` |
| `lint`                                 | `sql`, `lint`                                            |
| `links`                                | `sql`, `links`                                           |
| `content-index`                        | `index`                                                  |
| `package compile`                      | `index`, `sql`, `compile`                                |
| `site build`                           | `site`                                                   |
| `pdf`                                  | `pdf`                                                    |
| `site serve`                           | none                                                     |
| `docs commands`                        | `docs-commands`                                          |
| `lang coverage`                        | `lang-coverage`                                          |
| `lang hardcoded`                       | `lang-hardcoded`                                         |
| a guard on its own                     | the guard                                                |

A rule owned by `index`, `sql`, `lint` and `compile`, such as
`settlement.urban-share`, is audited by `content run index lint links compile`
and by `content build`, and by no single narrower command. A rule owned by
`links` alone, such as `link.unresolved`, is audited by `links` as well. A stage
does not finish when its command stops early: `lint` does not finish under
`--no-references`, `lint`, `links` and `content-index` do not finish when given
a `root`, `compile` does not finish when `--pack` selects one pack, and `pdf`
does not finish when it builds one `--book` or runs with `--no-compile`. Each
repository check is its own only owner, so `docs commands`, `lang coverage` and
`lang hardcoded` audit the entries for their rules every time they run. The
[configuration reference](../configuration.md#auditing-and-the-run-summary)
carries the complete rules.

## Read the run summary

Every command that consults the exceptions ends with one line for each entry,
in the order of the `exceptions` list, and then the total:

```text
Exception <rule> at <address> suppressed <count> finding(s).
Exceptions suppressed <total> finding(s) in total.
```

For the first example above:

```text
Exception settlement.urban-share at affiliation-towncouncil suppressed 1 finding(s).
Exception settlement.notes at place-north* suppressed 0 finding(s).
Exceptions suppressed 1 finding(s) in total.
```

An entry that reports a count of 0 in a command that audits it is also reported
as `config.exception-unused`. A count includes each finding a stage suppressed,
so a finding that two stages of one command raise counts twice. The summary
shows what the exceptions hide; reading it after a change to the list shows
whether an entry covers more or fewer findings than intended.

## Declare a guard

A guard is a check that runs outside package-build, such as an outline,
coverage, spelling or glossary test. It honors the same `exceptions` list. A
guard owns the rule codes it reports: only it suppresses findings of those
rules, and only it audits their exceptions. Two guards are built in, `outline`
and `coverage`, and own the `outline.*` and `coverage.*` rules in the
[rule reference](../reference/diagnostic-rules.md).

The top-level `guards` section declares the rules of any other guard, and new
rules for `outline` or `coverage`. Each key is a guard name, and each value is a
list of the rules the guard owns, each with exactly a `code` and a
`description`:

```yaml
guards:
  spelling:
    - code: spelling.unknown-word
      description: A word appears in the spelling word list.

exceptions:
  - rule: spelling.unknown-word
    address: lore-khazarturnchronicle
    reason: The chronicle quotes the period spelling.
```

A guard name uses lowercase letters, digits and hyphens, and is not a stage or
the coordinated content command (`index`, `sql`, `lint`, `links`, `compile`,
`site`, `preview`, `pdf`, `docs-commands`, `lang-coverage`, `lang-hardcoded`,
`configuration`, `tooling` or `content`). A code is a
dotted rule code that no package-build rule and no other guard declares. Once
declared, the code can be named by an entry in `exceptions`; an undeclared code
is refused with `config.exception-unknown-rule`.

### Write the guard

A guard script calls `createExceptionGuard` from
`@heroiclands/package-build/engine/exception-run`, described in the
[API reference](../api.md#engineexception-run). It registers the canonical
address of every note it inspects, asks `suppress` before it reports each
finding, and awaits `finish()`:

```js
import { formatDiagnostic } from "@heroiclands/package-build/engine/diagnostics";
import { createExceptionGuard } from "@heroiclands/package-build/engine/exception-run";

const guard = createExceptionGuard({ name: "spelling" });
guard.registerNotes(["thalorna-note-lore-khazarturnchronicle"]);

if (
  !guard.suppress({
    rule: "spelling.unknown-word",
    address: "thalorna-note-lore-khazarturnchronicle",
  })
) {
  console.error("lore/Chronicle.md: error: unknown word [spelling.unknown-word]");
  process.exitCode = 1;
}

const { findings } = await guard.finish();
for (const finding of findings) console.error(formatDiagnostic(finding));
```

`createExceptionGuard` loads the package configuration itself, so the script
reads `exceptions` and `guards` from the same file as everything else.
`suppress` returns true when an entry covers the finding, and the guard then
drops the finding. `finish()` resolves to the audit warnings of the guard's
own rules. The script prints them and leaves its exit code alone.

### Run a guard on its own

Run directly, for example `node scripts/spelling.mjs`, a guard audits the
exceptions for the rules it owns. `finish()` returns `config.exception-unmatched`
for an entry whose address matches none of the notes the guard registered, and
`config.exception-unused` for an entry that suppressed nothing. Entries for
other rules are not audited, so a guard never reports another check's entries
as dead.

### Run a guard with the content stages

Each `--guard <name>=<module>` of `content run` and `content build` runs the
module as guard `<name>` in its own process, after the content stages. The run
prints one summary, and audits every entry whose owner stages all ran, the
guard's included:

```bash
package-build content run index lint links compile --guard spelling=scripts/spelling.mjs
```

An exception for the rule of a guard that the command is not given is applied by
nothing and audited by nothing in that run. The same coordination is available
from code through `runCoordinatedExceptions`, described in the
[API reference](../api.md#engineexception-run).
