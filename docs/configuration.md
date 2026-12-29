---
shortcode: configuration
name: { full: "Configuration" }
type: doc
subType: reference
texinfo: { parent: homepage-root, after: [commands] }
---

## Configuration: `package-build.config.yaml`, key by key

Every repository built by `@heroiclands/package-build` declares itself in one
file at its root: `package-build.config.yaml` (`.yml` works identically). The
whole contract is `defineConfig`, exported from `content-config.mjs`: it
validates the object, fills every optional key with its default, and returns a
deeply frozen copy. The configuration declares package inputs and outputs;
the compilers read the resolved values.

The reserved `packageBuild:` section holds packaging settings and is validated
by `resolvePackageBuildConfig` in
`config.mjs`. `content-config.mjs` checks only that the section is a mapping
and hands it back frozen; its own key-by-key reference is
[below](#the-packagebuild-section).

This document is a transcription of both validators. Where a rule is stated in
prose here, the validator states it in code; where a message is quoted, it is
quoted **verbatim** — search the error text you hit against this page and you
will find the row that produced it.

### Two ways to write it

Every configuration ends at the same `defineConfig`, but reaches it by one of
two routes, and four keys behave differently depending on which:

|                  | `package-build.config.yaml` (data)                                                                   | `package-build.config.mjs` (code)                                                                                               |
| ---------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Loaded by        | `engine/pack-config.mjs`, which parses the YAML and derives three keys before calling `defineConfig` | `require()`, which loads the module and reads its default export — already the result of the file calling `defineConfig` itself |
| `rootDir`        | Forbidden — always the directory the file sits in                                                    | Authored, typically `import.meta.dirname`                                                                                       |
| `foundryPackage` | Forbidden — always the adjacent `package.json` `name`                                                | Authored                                                                                                                        |
| `homepage`       | Forbidden — always the adjacent `package.json` `homepage`                                            | Authored                                                                                                                        |
| `itemBuilders`   | A **name** (`sohl`, `hm3`) or list of names, resolved against the registries this package ships      | The registry object itself — real builder functions, which only code can carry                                                  |

A file is chosen by its extension: `package-build.config.yaml`, then
`.yml`, then `.mjs`, resolved by walking up from the working directory. Two of
them in one directory is a hard error — a repository declares its build in
exactly one file. The `.mjs` form exists as an escape hatch for a repository
whose `itemBuilders` registry is its own code, not one of the two this package
ships; everything else about the two forms is identical, because both are
validated and frozen by the same `defineConfig`.

An `.mjs` configuration imports `defineConfig` from
`@heroiclands/package-build/content-config`, never from the package root
barrel — the barrel pulls in the compilers, which read this module, which
loads the config file, so a config reaching for the barrel closes a cycle
around its own evaluation.

### Quick reference

`rootDir` is omitted from this table — a data configuration never writes it —
and is documented under [Derived values](#derived-values) instead,
alongside `foundryPackage`, `homepage`, `author` and `itemBuilders`, whose
data-configuration behaviour is also derivation rather than ordinary
authoring.

| Key                                               | Type                                                                                         | Required                                                                                           | Default                                                             |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| [`exceptions`](#diagnostic-exceptions)            | array of rule, address and reason mappings                                                   | no                                                                                                 | `[]`                                                                |
| [`guards`](#guards)                               | mapping of guard names to lists of code and description mappings                             | no                                                                                                 | `{}`                                                                |
| [`currentDate`](#currentdate)                     | quoted neutral date string                                                                   | no                                                                                                 | `"720.1"`                                                           |
| [`defaultCalendar`](#defaultcalendar)             | calendar note shortcode                                                                      | no                                                                                                 | —                                                                   |
| [`contentPackage`](#contentpackage)               | string                                                                                       | yes                                                                                                | —                                                                   |
| [`foundryPackage`](#foundrypackage)               | string                                                                                       | yes (`.mjs` only — derived in YAML); refused in a `documentation` package                          | —                                                                   |
| [`homepage`](#homepage)                           | string                                                                                       | no (`.mjs` only — derived in YAML)                                                                 | `null`                                                              |
| [`authors`](#authors)                             | list of `{name, email?, url?, discord?, role?}`                                              | no                                                                                                 | `[]`                                                                |
| [`packageKind`](#packagekind)                     | `"systems"` \| `"modules"` \| `"documentation"`                                              | yes                                                                                                | —                                                                   |
| [`stats`](#stats)                                 | object                                                                                       | yes; refused in a `documentation` package                                                          | —                                                                   |
| [`itemBuilders`](#itembuilders)                   | object, or list of `{system, builders}` (or a name/list of names, in YAML)                   | no; refused in a `documentation` package                                                           | `{}`                                                                |
| [`art`](#artmasterroots)                          | object with `masterRoots`, `componentRoots`, `archives`, `packages`, `icons` and `gameIcons` | no                                                                                                 | `{masterRoots: [], componentRoots: [], archives: [], packages: []}` |
| [`fonts`](#fonts)                                 | object with `url`, `sha256` and optional `mirrors`                                           | no                                                                                                 | `null`                                                              |
| [`images`](#images)                               | object with `recipes` and `sizes`                                                            | no                                                                                                 | `null`                                                              |
| [`paths`](#paths)                                 | object                                                                                       | no                                                                                                 | see [`paths`](#paths)                                               |
| [`skipDirectories`](#skipdirectories)             | string[]                                                                                     | no                                                                                                 | `[]`                                                                |
| [`forbidGeneratedArt`](#forbidgeneratedart)       | boolean                                                                                      | no                                                                                                 | `false`                                                             |
| [`requirePolityCurrency`](#requirepolitycurrency) | boolean                                                                                      | no                                                                                                 | `false`                                                             |
| [`userAgentUrl`](#user-agent-contact)             | string                                                                                       | no                                                                                                 | —                                                                   |
| [`userAgentEmail`](#user-agent-contact)           | string                                                                                       | no                                                                                                 | —                                                                   |
| [`userAgentEmailHosts`](#user-agent-contact)      | list of host suffixes                                                                        | no                                                                                                 | `[]`                                                                |
| [`icons`](#icons)                                 | object, or a path to a file holding one                                                      | no                                                                                                 | empty registry                                                      |
| [`languages`](#languages)                         | object (name → `{tag, note?}`)                                                               | no                                                                                                 | `{}`                                                                |
| [`packs`](#packs)                                 | array                                                                                        | yes, at least one entry, in a `systems` or `modules` package; refused in a `documentation` package | —                                                                   |
| [`docs`](#docs)                                   | object                                                                                       | no; refused in a `documentation` package                                                           | `{}`                                                                |
| [`site`](#site)                                   | object                                                                                       | no                                                                                                 | see [`site`](#site)                                                 |
| [`pdf`](#pdf)                                     | object                                                                                       | no                                                                                                 | `null`                                                              |
| [`compatibility`](#compatibility)                 | object                                                                                       | no; refused in a `documentation` package                                                           | `null`                                                              |
| [`relationships`](#relationships)                 | object                                                                                       | no; refused in a `documentation` package                                                           | `{}`                                                                |
| [`systems`](#systems)                             | object                                                                                       | no; refused in a `documentation` package                                                           | `{}`                                                                |
| [`requiresSystem`](#requiressystem)               | string                                                                                       | no; refused in a `documentation` package                                                           | `null`                                                              |
| [`packageBuild`](#the-packagebuild-section)       | object                                                                                       | no                                                                                                 | `{}`                                                                |
| [`publish`](#publish)                             | object                                                                                       | no                                                                                                 | `{address: {prefix: ""}}`                                           |
| [`sql`](#sql)                                     | object                                                                                       | no                                                                                                 | `{memoryLimit: "2 GB"}`                                             |
| [`romandon`](#romandon)                           | object                                                                                       | no                                                                                                 | see [`romandon`](#romandon)                                         |

Any key outside this list is refused:

> `` `<key>` is not a recognized option (expected one of: rootDir, contentPackage, currentDate, defaultCalendar, foundryPackage, homepage, authors, packageKind, stats, itemBuilders, paths, art, fonts, images, skipDirectories, forbidGeneratedArt, requirePolityCurrency, userAgentUrl, userAgentEmail, userAgentEmailHosts, icons, languages, packs, docs, site, pdf, compatibility, relationships, systems, requiresSystem, packageBuild, publish, sql, romandon). ``

(`rootDir` appears in that list because it is a key `defineConfig` itself
accepts — an `.mjs` configuration authors it directly. A YAML configuration
never sees this particular message about it, because `engine/pack-config.mjs`
refuses an authored `rootDir` earlier, with its own message — see
[Derived values](#derived-values).)

### Derived values

Seven values in the resolved configuration are never transcribed by an author
— they are computed from where the file sits, from the adjacent
`package.json`, from the package kind, from `authors`, or from a name naming a
table this package already ships. Authoring `rootDir`, `foundryPackage`,
`homepage`, `author` or `stats.systemVersion` yourself is an **error**, not an
override: a transcribed copy is free to drift from what it copied, with
nothing to say so. `assetRoot` has no author-facing spelling to refuse in the
first place — it is never a key at all, only ever a computed value.

#### `rootDir`

The configuration's own directory, always. Every configured path in `paths`
is resolved against it, so the build reads the same tree whatever directory
it was launched from.

- In a **YAML** configuration, writing `rootDir:` is refused by the loader
  before `defineConfig` ever runs:

  > ``package-build: <config file> declares `rootDir`, which a data configuration may not: it is always the directory the file sits in. An absolute path written here would be one machine's; remove the key.``

- In an **`.mjs`** configuration, `rootDir` is an ordinary required key of
  `defineConfig` — a non-empty, absolute string, typically
  `import.meta.dirname`. A relative or missing value is refused:

  > ``package-build config: `rootDir` must be a non-empty string.``

  > ``package-build config: `rootDir` must be an absolute path — it is what makes the build independent of the directory it was launched from (pass `import.meta.dirname`).``

#### `foundryPackage`

The Foundry package id — what appears as `id` in the generated
`system.json` / `module.json`, and the value `assetRoot` and the packaging
half's `packageId` are built from. `null` in the resolved configuration of a
`documentation` package — see [`packageKind`](#packagekind) for the refusal,
which applies before either loader form gets a chance to derive anything.

- In a **YAML** configuration, writing `foundryPackage:` is refused; the
  loader reads it from the adjacent `package.json` `name` instead, verbatim,
  with no normalisation and no legality check (every consumer is an
  unscoped, private npm package, so the case of a scoped name never arises):

  > ``package-build: <config file> declares `foundryPackage`, which a data configuration may not: it is the `name` of the `package.json` beside it. Remove the key.``

  If the adjacent `package.json` cannot be read, or declares no `name`:

  > `package-build: <package.json path> could not be read, and the configuration derives its Foundry package id, system version and homepage from it.`

  > ``package-build: <package.json path> declares no `name`, which is what the Foundry package id is derived from.``

  A `documentation` package derives nothing here: it has no Foundry package
  id, so the loader never reads `package.json` `name` for one.

- In an **`.mjs`** configuration, `foundryPackage` is an ordinary required
  key — a non-empty string, checked the same way as every other required
  string field — for a `systems` or `modules` package:

  > ``package-build config: `foundryPackage` must be a non-empty string.``

#### `homepage`

The address a package's site is served at — read by the site build for the
site's base URL, independently of the Foundry manifest's own
`url`, which derives from `contentPackage` instead (see
[`packageBuild.manifest`](#packagebuildmanifest)). `null` when the package
declares none.

- In a **YAML** configuration, writing `homepage:` is refused; the loader
  reads it from the adjacent `package.json` `homepage` instead, verbatim:

  > ``package-build: <config file> declares `homepage`, which a data configuration may not: it is `package.json`'s own `homepage`. Remove the key.``

- In an **`.mjs`** configuration, `homepage` is an ordinary optional key — a
  non-empty string when declared:

  > ``package-build config: `homepage` must be a non-empty string.``

`homepage` is not itself checked against `contentPackage` by `defineConfig`.
`checkHomepage` in `config.mjs` is the check: `homepage` is required
unconditionally — every package publishes a site — and must be an absolute
URL whose path ends `/<contentPackage>/` — or, for a site that states
[`site.base`](#site), whose path is that base, so a site served at `/` has
the root of its origin as its `homepage`. `package-build site build` makes
it before the site's settings are composed, so a missing or mismatched
`homepage` is a finding on every site build:

> ``package-build config: `homepage` is not declared in `package.json`, and every package needs one to build its site's `baseURL` from. Add `https://www.heroiclands.org/<contentPackage>/`.``

> ``package-build config: `homepage` is `https://www.heroiclands.org/harn-ensemble`, but `contentPackage` is `harnensemble` — a package's site is served at `https://www.heroiclands.org/harnensemble/`, so `package.json`'s `homepage` must end `/harnensemble/`.``

> ``package-build config: `homepage` is `https://www.heroiclands.org/heroiclands/`, but `site.base` is `/`, so `package.json`'s `homepage` must be the root of its origin.``

#### `author`

The package's byline: the first entry of [`authors`](#authors), in npm's
`author` shape — `{name, email?, url?}`, without `discord` or `role`. The site
build writes its `name` as `params.author`. `null` when `authors` is empty.

`author` is never written, in either configuration form. Writing it is refused
as an unknown key, at the key's own line, because `authors` is the one list a
package names its people in:

> ``package-build config: `author` is not a recognized option (expected one of: rootDir, contentPackage, currentDate, defaultCalendar, foundryPackage, homepage, authors, packageKind, stats, itemBuilders, paths, art, fonts, images, skipDirectories, forbidGeneratedArt, userAgentUrl, userAgentEmail, userAgentEmailHosts, icons, languages, packs, docs, site, pdf, compatibility, relationships, systems, requiresSystem, packageBuild, publish, sql).``

`package.json`'s own `author` is npm's and is not read.

#### `assetRoot`

The served Foundry asset root a compiled document's `img:` is resolved
against — the one reader of it is `resolveImg`
(`engine/helpers.mjs`). Never a key an author writes; always computed from
`packageKind` and `foundryPackage`.

- For a `systems` or `modules` package, `<packageKind>/<foundryPackage>/assets`.
  A picture under `icons/` or `images/` is served flat from
  `<packageKind>/<foundryPackage>/<icons|images>/<basename>` instead, the
  layout the stage gives it; every other file keeps its path under `assets/`.
- For a `documentation` package, `null` — Foundry serves no files for a
  package of this kind, and `documentation/null/assets` would be an address
  that resolves nowhere. `resolveImg` refuses rather than rooting a path
  against nothing.

#### `stats.systemVersion`

The version of the game system the packs were built against, stamped into
every compiled document's `_stats.systemVersion`. `stats.systemId` is
derived the same way, from the same block — see [`stats`](#stats) for both.
Both are `null` in the resolved configuration of a `documentation` package,
which refuses `stats` outright — see [`stats`](#stats) — and so has neither
to derive.

- **A system package** (`packageKind: systems`) is its own system, so its
  `systemVersion` is its own `package.json` `version`:

  > ``package-build: <package.json path> declares no `version`, which is what a system's stats.systemVersion is derived from.``

- **A module** ships content _for_ another package's system. Its own
  `package.json` version is the module's, not the system's, so deriving from
  it would stamp a version that never existed. The honest source is
  `systems:` (preferred) or `relationships.systems` (the older form) — see
  [`systems`](#systems). Declaring neither, on a module whose packs carry no
  `system:` either, is system-agnostic on purpose and stamps no version at
  all. Declaring one without a usable `compatibility.verified` is refused:

  > ``package-build: a module's stats.systemVersion is derived from the system it declares a relationship with, and this configuration declares none usable. Add `relationships.systems` naming <system id, or "the system"> with a `compatibility.verified` version. It is not taken from this package's own `package.json` version — that is the module's version, and stamping it would claim a system version that never existed.``

- Authoring `stats.systemVersion` directly is refused by `defineConfig`
  itself, in both configuration forms — see [`stats`](#stats) for the exact
  message.

- **In an `.mjs` configuration**, this derivation is the author's own
  responsibility: `defineConfig` performs no I/O, so a code configuration
  that wants `stats.systemVersion` populated reads its own `package.json` (or
  its own `relationships.systems`) and supplies the result under the
  `DERIVED_SYSTEM_VERSION` symbol exported by `content-config.mjs`, the same
  channel `engine/pack-config.mjs` uses for a YAML configuration:

  ```js
  import { defineConfig, DERIVED_SYSTEM_VERSION } from "@heroiclands/package-build/content-config";

  export default defineConfig({
    // …
    stats: {
      lastModifiedBy: "acmebuilder00000",
      [DERIVED_SYSTEM_VERSION]: "1.6.3",
    },
  });
  ```

  A symbol, deliberately — a string key would be a second, forgeable spelling
  of the `stats.systemId` / `stats.systemVersion` keys `defineConfig` refuses
  to let an author write, reachable from plain YAML. A symbol cannot be
  written in YAML at all and does not appear in `Object.keys`, so the
  refusal has no back door. Supplying nothing here, and declaring no
  resolvable `systems:` entry either, leaves `stats.systemVersion` `null` —
  `defineConfig` raises nothing for it; a document compiled that way simply
  stamps `_stats.systemVersion: null`.

#### `itemBuilders`

Unlike the first three, authoring `itemBuilders` is not an error — it is
**translated**, in the YAML form only:

- In a **YAML** configuration, the value is a _name_ — `sohl`, `hm3` — or a
  list of names, each resolved against the registries this package ships
  (`sohl/item-builders.mjs`'s `ITEM_BUILDERS`, `hm3/item-builders.mjs`'s
  `HM3_ITEM_BUILDERS`) before `defineConfig` ever sees the result. A name
  this package does not ship is refused:

  > ``package-build: <config file> names the `itemBuilders` registry "<name>", which this package does not ship. Known registries: sohl, hm3. To supply your own, declare it in package-build.config.mjs.``

  A non-string entry — something that is not a registry name at all — is
  refused the same way:

  > ``package-build: <config file> must name its `itemBuilders` registry as a string — the registry is code, and data cannot carry it. Known registries: sohl, hm3; a registry of your own goes in package-build.config.mjs.``

- In an **`.mjs`** configuration, `itemBuilders` is the registry itself —
  real builder functions — since only code can carry a function. See
  [`itemBuilders`](#itembuilders-1) below for the shape both forms end at.

---

## Configuration keys

### `currentDate`

The setting-wide date used for computed ages, age lint, content-index dates,
Foundry and website output, NPC generation and editor preview. It defaults to
`"720.1"`. Quote the value so YAML preserves the exact ordinal day digits:

```yaml
contentPackage: thalorna
currentDate: "720.130"
```

Use a neutral `<year>[.<day>[:HHMMSS]]` string. A bare quoted year means its first
day. Named calendars, `unknown`, numeric YAML values and malformed dates are
configuration errors located at `currentDate`. Birth dates can still use named
calendars when the output has the relevant calendar context.

### `defaultCalendar`

**Type:** string · optional · no default.

The shortcode of the `lore` note with `subType: calendar` that prints the dates
of every note no other rule gives a calendar. A note reads its dates in its own
`data.calendar`, else its culture's, else — for a place — its parents', and
only then in this one; with no `defaultCalendar` and nothing else to go on, a
day prints as a plain year and day, `day 120 of 709`. The
[format reference](reference/format-details.md#a-notes-calendar) gives the
rules in full. The calendar's own optional `formats.display` sets how its dates print, such as `D MMMM Y GGG` over a numeric `std`; see
[Choose how dates print](authoring/dates-and-calendars.md#choose-how-dates-print).

```yaml
contentPackage: thalorna
defaultCalendar: commoncal
```

A value that is not a lowercase alphanumeric shortcode is a configuration
error at load. A shortcode that names no calendar note in the package is a
build error located at `defaultCalendar`:

> `defaultCalendar commonkal names no calendar note in thalorna; name the shortcode of a lore note with subType: calendar`

### `contentPackage`

**Type:** string · **Required** · no default.

The address namespace every note in this repository is published under —
the first segment of every canonical address (`contentPackage-system-type-shortcode`,
so `sohl-note-doc-gear`). Read wherever an address is built or parsed
(`engine/content-address.mjs` and everything downstream of it).

Two rules apply, both enforced here rather than assumed, because an address
is read by counting hyphen-separated segments:

- It must be **lowercase alphanumeric** — the hyphen stays purely a separator.
  A value containing one is refused:

  > ``package-build config: `contentPackage` is `harn-adventures`, which is not lowercase alphanumeric (^[a-z0-9]+$). It is the first segment of every address this package publishes (`harn-adventures-<system>-<type>-<shortcode>`), and an address is read by counting hyphen-separated segments — so anything outside that here makes those addresses unreadable rather than merely ugly. `harn-adventures` became `harnadventures`.``

- It must **not also be a note type** — the two vocabularies are disjoint,
  because a written address may drop its leading segments and
  `contentPackage-shortcode` has to read unambiguously as one or the other:

  > ``package-build config: `contentPackage` is `macro`, which is also a note type — `macro-<shortcode>` already addresses one. A written address may omit its leading segments, so `macro-<shortcode>` reads as a type and a shortcode and nothing but the two vocabularies being disjoint says which slot the name is filling. Rename the package.``

  The vocabulary checked against is the union of every note type this
  toolchain knows about — the closed format vocabulary, every consumer's
  configured `itemBuilders` types, `macro`, the map types, and the
  `doc`-prefixed form of each. `sohl` colliding with itself (the system
  package's own id is also a system id, `sohl-sohl-skill-clmb` being the
  honest result) is structural and cannot be avoided; this check exists to
  prevent every other collision, which can be.

An empty or non-string value is refused generically:

> ``package-build config: `contentPackage` must be a non-empty string.``

### `foundryPackage`

See [Derived values](#derived-values) — forbidden in a YAML configuration,
required (a non-empty string) in an `.mjs` one. Refused in either form for a
`documentation` package, which is not a Foundry package and has no Foundry
package id:

> ``package-build config: `foundryPackage` is refused in a `documentation` package, which is not a Foundry package, so it has no Foundry package id.``

### `homepage`

See [Derived values](#derived-values) — forbidden in a YAML configuration,
optional (a non-empty string) in an `.mjs` one.

### `authors`

**Type:** list of mappings · **Optional** · default `[]`.

The people who made the package, in the order they are credited. It is the one
place a package names them:

- the generated Foundry manifest's `authors` is this list with each entry's
  `role` dropped, because Foundry's author schema has no role — so
  `packageBuild.manifest.authors` is refused (see
  [`packageBuild.manifest`](#packagebuildmanifest));
- the site's byline, `params.author`, is the first entry's `name` (see the
  derived [`author`](#author));
- a book's title page lists every entry, one per line, as `Name` or
  `Name, Role`.

```yaml
authors:
  - name: Tom Rodriguez
    email: toasty@heroiclands.org
    url: https://www.heroiclands.org/
    role: author
  - name: A. Painter
    discord: apainter
    role: artist
  - name: A. Painter
    role: cartographer
```

| Key                 | Type   | Required | Meaning                                                     |
| ------------------- | ------ | -------- | ----------------------------------------------------------- |
| `authors[].name`    | string | yes      | As printed and as the manifest carries it.                  |
| `authors[].email`   | string | no       | Carried to the manifest; the first entry's is the byline's. |
| `authors[].url`     | string | no       | Carried to the manifest; the first entry's is the byline's. |
| `authors[].discord` | string | no       | A Discord handle, carried to the manifest.                  |
| `authors[].role`    | string | no       | One role from the closed list below.                        |

`role` is one of `author`, `designer`, `developer`, `editor`, `proofreader`,
`artist`, `cartographer`, `layout`, `playtester` and `translator`, printed in
title case after the name. An entry carries one role; a person with two is
listed twice, as above. Any other value is refused at its key:

> ``package-build config: `authors[0].role` must be one of: author, designer, developer, editor, proofreader, artist, cartographer, layout, playtester, translator.``

An entry with no `name`, a key outside the table, or a list that is not a list
is refused at its key:

> ``package-build config: `authors[0].name` must be a non-empty string.``

> ``package-build config: `authors[0].handle` is not a recognized option (expected one of: name, email, url, discord, role).``

> ``package-build config: `authors` must be a list of people, each a mapping with at least a `name`.``

### `packageKind`

**Type:** `"systems"` \| `"modules"` \| `"documentation"` · **Required** · no default.

Which kind of package this repository builds. `systems` and `modules` are the
two Foundry answers — also the directory Foundry installs the package under,
and what `assetRoot` and the release `artifact` (`system` or
`module`) are derived from. `documentation` is the answer "not a Foundry
package at all": it publishes a site and a book from its notes, installs into
no Foundry data directory and compiles no compendium.

> ``package-build config: `packageKind` must be one of: systems, modules, documentation.``

`compilesFoundryDocuments(config)`, exported from `content-config.mjs`
alongside `DOCUMENTATION_KIND` and [`publishesContentPages`](#publish), is the
one question every Foundry-side reader asks — the manifest writer, to decide
whether there is a package for Foundry to install, and the pack compilers, to
decide whether there is anything to compile. It returns
`config.packageKind !== DOCUMENTATION_KIND`.

### `stats`

**Type:** object · **Required** in a `systems` or `modules` package · refused
in a `documentation` package, which compiles no documents and so has no
`_stats` block to stamp:

> ``package-build config: `stats` is refused in a `documentation` package, which compiles no documents, so there is no `_stats` block to stamp.``

The identity stamped into every compiled document's `_stats` block.
`coreVersion` is **not** here — that is the top-level `compatibility.minimum`,
stamped from one place rather than duplicated.

| Key                    | Type   | Required      | Default |
| ---------------------- | ------ | ------------- | ------- |
| `stats.lastModifiedBy` | string | yes           | —       |
| `stats.systemId`       | —      | **forbidden** | derived |
| `stats.systemVersion`  | —      | **forbidden** | derived |

`stats.lastModifiedBy` is the 16-character id every compiled document is
stamped as authored by. An empty or missing value is refused generically:

> ``package-build config: `stats.lastModifiedBy` must be a non-empty string.``

`stats.systemId` and `stats.systemVersion` are **derived and may not be
authored**, in both configuration forms — `defineConfig` itself refuses them,
before either loader has a chance to supply its own derivation:

> ``package-build config: `stats.systemId` is derived and may not be authored. A system package is its own system; a module takes it from `requiresSystem`, or from `systems:` when it declares exactly one. Remove the key.``

> ``package-build config: `stats.systemVersion` is derived and may not be authored. It is the `compatibility.verified` of the system in `systems:`, or a system package's own `package.json` version. Remove the key.``

See [`stats.systemVersion`](#statssystemversion) under Derived values for how
each is actually resolved.

Any other key under `stats` is refused:

> ``package-build config: `stats.<key>` is not a recognized option (expected one of: lastModifiedBy).``

### `itemBuilders`

An `itemBuilders` field declaration may set `authorOnly: true` and an empty
`to` for metadata that is validated and documented but does not become a
Foundry system field. The generated reference marks it as metadata.

**Type:** object (`{type: builder}`), or a list of `{system, builders}`
registries — or, in YAML only, a registry **name** (`sohl`, `hm3`) or list of
names · **Optional** · default `{}`. Refused in a `documentation` package,
which compiles no items and so has no item-type registry to name:

> ``package-build config: `itemBuilders` is refused in a `documentation` package, which compiles no items, so there is no item-type registry to name.``

The consumer's item-type registry: each content `type` that compiles into an
Item, paired with the builder function producing its `system` block. A
content module that ships no items declares none.

**Single-registry form** — what almost every configuration declares. Each
entry is either a bare builder function, or that function paired with the
type's default art and the frontmatter fields it declares:

```yaml
itemBuilders: sohl # YAML: a name naming a shipped registry
```

```js
itemBuilders: {          // .mjs: the registry itself
    relic: { system: buildRelic, img: "icons/relic.svg", fields: [...] },
    charm: buildCharm,   // a bare builder — every note of the type needs its own `img:`
}
```

| Key (under `itemBuilders.<type>`) | Type                        | Required | Default               |
| --------------------------------- | --------------------------- | -------- | --------------------- |
| `itemBuilders.<type>.system`      | function                    | yes      | —                     |
| `itemBuilders.<type>.img`         | string                      | no       | none (no default art) |
| `itemBuilders.<type>.fields`      | array of field declarations | no       | none                  |

An entry that is neither a function nor an object with a `system` builder is
refused:

> ``package-build config: `itemBuilders.<type>` must be a builder function, or an object with a `system` builder.``

> ``package-build config: `itemBuilders.<type>.system` must be a function.``

Each entry of `itemBuilders.<type>.fields` must be an object declaring a
nonempty `to`, except author-only metadata, which uses an empty `to`:

> ``package-build config: `itemBuilders.<type>.fields[<index>]` must be a field declaration object.``

> ``package-build config: `itemBuilders.<type>.fields[<index>].to` must be a non-empty string.``

One field of a type may derive `data.category` when no category is authored; a second field
declaring `kbcat: true` is refused at its own `kbcat`, naming the first:

> ``package-build config: `itemBuilders.<type>.fields[<index>].kbcat` must be unset, because `itemBuilders.<type>.fields[<first>]` already gives the type's knowledgebase category.``

Any other key under one entry is refused:

> ``package-build config: `itemBuilders.<type>.<key>` is not a recognized option (expected one of: system, img, fields).``

**List-of-registries form** — for a repository feeding more than one system
(`harn-ensemble` ships an HM3 pack, a SoHL pack, and a system-neutral one).
The accepted type vocabulary is the **union** of the registries' keys; a
type more than one registry declares keeps a builder per system rather than
one winning in silence, and is tracked separately as
`itemTypesBySeveralSystems` in the resolved configuration.

```yaml
itemBuilders: [sohl, hm3] # YAML
```

```js
itemBuilders: [
  // .mjs
  { system: "sohl", builders: { skill: buildSohlSkill } },
  { system: "hm3", builders: { skill: buildHm3Skill } },
];
```

| Key (under `itemBuilders[]`) | Type                                           | Required | Default |
| ---------------------------- | ---------------------------------------------- | -------- | ------- |
| `itemBuilders[].system`      | string                                         | yes      | —       |
| `itemBuilders[].builders`    | object, same shape as the single-registry form | yes      | —       |

Declaring the same system twice is refused:

> ``package-build config: `itemBuilders[<index>]` declares a second registry for `<system>` — a system has one item vocabulary, so merge them at their source.``

An entry that is not `{system, builders}` is refused:

> ``package-build config: `itemBuilders[<index>]` must be `{ system, builders }` — a registry and the system it belongs to.``

Any other key on one list entry is refused:

> ``package-build config: `itemBuilders[<index>].<key>` is not a recognized option (expected one of: system, builders).``

See [`itemBuilders`](#itembuilders) under Derived values for how the YAML
name form resolves before reaching here.

### `art.archives`

**Type:** array of objects · **Optional** · default `[]`.

Each entry declares an HTTPS `url` and lowercase `sha256` for a ZIP of original
PNG and SVG artwork. A build expands the archive once into a directory
of the shared download cache, reads its originals from there and derives
public images under `build/`. Archives cannot be combined with `art.masterRoots` or
`art.componentRoots`. Every original carries its own attribution, and local
notes remain authoritative. An original outside `assets/masters/` carries its
own Address. An original in the `art` repository layout, under
`assets/masters/ai/` or `assets/masters/non-ai/`, carries none: an
[image recipe](reference/image-recipes.md) names it by repository path and
checksum, and one under an `icons/` directory is an icon master named by its
file name, so `assets/masters/non-ai/icons/anvil.svg` is
`<contentPackage>-none-icon-anvil` and a note writes `data.icon: icon-anvil`.
Only the icon masters the package's notes or this configuration name ship,
unless [`art.icons`](#articons) asks for every one.
[Icons from an artwork archive](authoring/assets.md#icons-from-an-artwork-archive)
describes how such an icon is named, credited and shipped. An archive may also
hold the vendored Game-Icons collection under `assets/vendor/game-icons/`. Its
icon `lorc/bolas.svg` is `<contentPackage>-none-icon-lorcbolas`, and only the
icons the package's notes or this configuration name ship, unless
[`art.gameIcons`](#artgameicons) asks for the whole set;
[Game-Icons from an artwork archive](authoring/assets.md#game-icons-from-an-artwork-archive)
describes the names, credits and drawing. AI images require eligible non-AI
alternatives.
`package-build deps fetch` expands each archive into the shared download cache,
exactly as a build does, and refuses bytes whose digest differs from the declared
one. It sends no token. Each ZIP is limited to 2,000,000,000 bytes; the
[archive API](api.md#original-artwork-archive) documents the entry and extraction
limits. [Artwork archives](authoring/assets.md#artwork-archives) describes the
expanded directory and how it is reused and pruned.

| Key (under `art.archives[]`) | Type                      | Required |
| ---------------------------- | ------------------------- | -------- |
| `art.archives[].url`         | string (an HTTPS URL)     | yes      |
| `art.archives[].sha256`      | string (64 lowercase hex) | yes      |

```yaml
art:
  archives:
    - url: https://github.com/example/art-sample/releases/download/v1.0.0/originals.zip
      sha256: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
```

The `url` carries no user information, and no two entries share a `sha256`.
Any other key on an entry is refused, and so is a declaration that mixes archives
with private roots:

> ``package-build config: `art.archives` must be an array.``

> ``package-build config: `art.archives[<index>]` must be an object.``

> ``package-build config: `art.archives[<index>].url` must be an HTTPS URL.``

> ``package-build config: `art.archives[<index>].url` must be an HTTPS URL without user information.``

> ``package-build config: `art.archives[<index>].sha256` must be a lowercase SHA-256 digest.``

> ``package-build config: `art.archives[<index>]` duplicates an artwork archive.``

> ``package-build config: `art.archives` cannot be combined with private artwork roots.``

> ``package-build config: `art.archives[<index>].<key>` is not a recognized option (expected one of: url, sha256, mirrors).``

### `art.componentRoots`

**Type:** array of paths · **Optional** · default `[]`.

Unpublished PNG and SVG source components resolve against `rootDir`. Each has
its own complete image or icon Address, creator and rights. An exact license ID
and source classification are optional; neither is inferred. A composite references
these Addresses in its embedded [composition recipe](api.md#image-composition).
Components are available for relationship validation, but receive no public
asset records, renders, package files, site/CDN files or public render ZIP entries.
An image role does not select this boundary. Keep components in these roots,
separate from master roots, public asset inputs and all build outputs. The same
physical-overlap and symbolic-link protections apply to both kinds of root;
component roots also participate in note-cache fingerprints.

```yaml
art:
  masterRoots:
    - ../private-art/masters
  componentRoots:
    - ../private-art/components
```

### `art.gameIcons`

**Type:** object with `ship` and `include` · **Optional** · default `{ship: named}`.

`ship` chooses which vendored Game-Icons icons a package ships from the
archives in [`art.archives`](#artarchives). `named`, the default, ships only the
icons a note or this configuration names. `all` ships every icon of the
collection. Each icon has the same address, credit, drawing, source and
conflict rules as a named icon, so a local `assets/icons/<shortcode>` file of
the same shortcode is replaced with a warning.

With `ship: named`, list extra icons under `include` when another package needs
them. Use each icon's shortcode once, with only lowercase letters and digits.
The build checks the list against the vendored icons across all declared
archives. A local icon or an ordinary icon master cannot supply a listed icon.
A note may also name a listed icon. The build ships one copy.

```yaml
art:
  archives:
    - url: https://github.com/example/art-sample/releases/download/v1.0.0/originals.zip
      sha256: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  gameIcons:
    ship: named
    include: [lorcbolas, delapouiteanvil]
```

For the whole collection, set `ship: all` and omit `include`.
The full collection holds 4,239 icons, so `all` adds 4,239 SVG files and about
7 MB to the Foundry package, its asset set and the website ZIP. Use it only
for a system whose users create their own items and want a wide choice of
icons. Every other package keeps `named`.

> ``package-build config: `art.gameIcons` must be an object.``

> ``package-build config: `art.gameIcons.<key>` is not a recognized option (expected one of: ship, include).``

> ``package-build config: `art.gameIcons.ship` must be `named` (the icons the package names) or `all` (the whole vendored set).``

> ``package-build config: `art.gameIcons.ship` is `all`, which needs an artwork archive in `art.archives` to hold the vendored set.``

> ``package-build config: `art.gameIcons.include` cannot be combined with `ship: all`.``

> ``package-build config: `art.gameIcons.include` must be a list of icon shortcodes.``

> ``package-build config: `art.gameIcons.include` needs an artwork archive in `art.archives` to supply the listed icons.``

> ``package-build config: `art.gameIcons.include[0]` must be an icon shortcode of lowercase letters and digits.``

> ``package-build config: `art.gameIcons.include[1]` names `lorcbolas` more than once.``

> ``package-build config: `art.gameIcons.include[0]` names `lorcnothing`, which is absent from the vendored icons in `art.archives`.``

### `art.icons`

**Type:** object with `ship` and `include` · **Optional** · default `{ship: named}`.

`ship` chooses which icon masters a package ships. An icon master is a master
under an `icons/` directory of `assets/masters/ai/` or `assets/masters/non-ai/`,
in an archive of [`art.archives`](#artarchives) or a root of
[`art.masterRoots`](#artmasterroots). `named`, the default, ships only the icon
masters the package names. `all` ships every icon master. A master that carries
its own Address, an image master and the vendored Game-Icons do not follow this
option. The Game-Icons follow [`art.gameIcons`](#artgameicons).

The package names an icon master in any of these places:

- a note's art slot, as a bare name such as `data.icon: anvil`;
- a note's text, frontmatter or body, as `icon-<name>`, as the complete address
  `<contentPackage>-none-icon-<name>`, or as the deployed path
  `icons/<name>.svg`, `icons/<name>.webp` or `icons/<name>.jpg`, bare or under
  `<contentPackage>/assets/`;
- the configuration file, in the same forms;
- the default image an item type pairs with its builder in `itemBuilders`.

Only a name of the package's own icon counts. An address or pathname of
another package, such as `sohl-none-icon-armor`, ships no icon master of this
package. The Foundry build, the content index and the note tree apply the
same selection.

A shipped AI icon also ships the icon master its `hl:nonAiAlternative` names.
An icon master the package does not ship is still read and must state its
creator, licence and AI status, but its alternative is not checked.

With `ship: named`, list extra icon masters under `include` when another
package needs them. Use each icon's name once, with only lowercase letters and
digits. The build checks the list against the icon masters of the artwork
inputs.

```yaml
art:
  archives:
    - url: https://github.com/example/art-sample/releases/download/v1.0.0/originals.zip
      sha256: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  icons:
    ship: named
    include: [anvil, cart]
```

> ``package-build config: `art.icons` must be an object.``

> ``package-build config: `art.icons.<key>` is not a recognized option (expected one of: ship, include).``

> ``package-build config: `art.icons.ship` must be `named` (the icon masters the package names) or `all` (every icon master).``

> ``package-build config: `art.icons.include` cannot be combined with `ship: all`.``

> ``package-build config: `art.icons.include` must be a list of icon names.``

> ``package-build config: `art.icons.include` needs an artwork archive in `art.archives` or a root in `art.masterRoots` to supply the listed icons.``

> ``package-build config: `art.icons.include[0]` must be an icon name of lowercase letters and digits.``

> ``package-build config: `art.icons.include[1]` names `cart` more than once.``

> ``package-build config: `art.icons.include[0]` names `wagon`, which is absent from the icon masters of the artwork inputs.``

### `art.masterRoots`

**Type:** array of paths · **Optional** · default `[]`.

Private PNG and SVG master directories resolve against `rootDir`; absolute paths
are accepted. Keep them separate from `paths.assets`, staging sources, and
`build/art`. Each master carries its own image Address and provenance. Builds
render public derivatives under `build/art` and select package assets by the
embedded license and source type.
Build, stage and cleanup commands refuse private roots that overlap asset
inputs or build outputs, including paths that resolve through symbolic links.
Configured roots must be distinct and must not contain one another; physical
aliases of the same directory are also refused. A symbolic link inside a master
root is an error at that link, rather than another source of masters.

The note-rendering cache includes master fingerprints in its existing input key.
The fingerprint includes directory membership and each master’s identity, size,
and modification and change timestamps. Changed inputs invalidate the cached
tree. Public derivatives are rendered under `build/art`, separately from the
note cache. Public JPEG/WebP/SVG renders and print JPEGs reuse a disposable
content-addressed cache under `build/.cache/art`. Its key includes master bytes,
renderer and codec identity, settings and selected public metadata. A cache hit
checks both the input key and the stored-byte digest; missing or corrupt entries
are regenerated. Deleting this cache reproduces the same render bytes. Cache
entries contain public derivative bytes, never master bytes or private metadata,
and are excluded from package and CDN asset selection.

```yaml
art:
  masterRoots:
    - ../private-art
```

### `art.packages`

**Type:** array of objects · **Optional** · default `[]`.

The picture packages whose masters this package accepts. A picture package is
a content package that holds only pictures and publishes their index, such as
an artwork repository whose originals another package builds from. Each entry
names the picture package, the HTTPS `url` of its published index and that
index's lowercase `sha256`:

```yaml
art:
  archives:
    - url: https://github.com/example/art-sample/releases/download/v1.0.0/originals.zip
      sha256: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  packages:
    - package: artsample
      url: https://github.com/example/art-sample/releases/download/v1.0.0/artsample-metadata.jsonl
      sha256: "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789"
```

With this declaration a master addressed `artsample-none-image-<shortcode>` is
accepted beside the package's own `<contentPackage>-none-…` masters, and a note
names it by that address. A master addressed in any other package is still an
error at the master. [`package-build deps fetch`](commands.md#package-build-deps-fetch)
downloads each pinned index and refuses one whose bytes do not match its
digest; builds read the cached copy and never reach the network. The pinned
index is authoritative for each picture's creator, license, AI status,
alternative and dimensions, and the master supplies only the pixels. Each
picture ships in this package, under `images/artsample/` or `icons/artsample/`.
[Pictures from a picture package](authoring/assets.md#pictures-from-a-picture-package)
describes the whole arrangement.

A picture package is declared here and nowhere else. It is not a Foundry
package, so it never appears under `relationships`, and the shipped manifest
names no relationship with it. It is never a system the package compiles for —
one named under `systems`, `requiresSystem` or a pack's `system` — nor the
toolchain's own reserved package.

> ``package-build config: `art.packages[<index>].package` must be a content package name — lowercase letters and digits.``

> ``package-build config: `art.packages[<index>].package` names this package, whose own masters need no declaration.``

> ``package-build config: `art.packages[<index>].package` names `<package>`, which is a reserved package name.``

> ``package-build config: `art.packages[<index>].package` names `<package>`, a system this package compiles for; a system's pictures are its own.``

> ``package-build config: `art.packages[<index>].package` names `<package>`, which `relationships` already declares; a picture package is declared in one place.``

> ``package-build config: `art.packages[<index>].package` duplicates a picture package.``

| Key (under `art.packages[]`) | Type                      | Required |
| ---------------------------- | ------------------------- | -------- |
| `art.packages[].package`     | string                    | yes      |
| `art.packages[].url`         | string (an HTTPS URL)     | yes      |
| `art.packages[].sha256`      | string (64 lowercase hex) | yes      |

> ``package-build config: `art.packages` must be an array.``

> ``package-build config: `art.packages[<index>]` must be an object.``

> ``package-build config: `art.packages[<index>].<key>` is not a recognized option (expected one of: package, url, sha256).``

The `url` and `sha256` are checked as in [`art.archives`](#artarchives), and
their refusals read the same with `art.packages[<index>]` in place of
`art.archives[<index>]`.

`art` accepts `masterRoots`, `componentRoots`, `archives`, `packages`, `icons` and `gameIcons`. Invalid shapes and unknown keys are refused:

> ``package-build config: `art` must be an object.``

> ``package-build config: `art.masterRoots` must be an array of directories.``

> ``package-build config: `art.masterRoots[<index>]` must be a non-empty string.``

> ``package-build config: `art.<key>` is not a recognized option (expected one of: masterRoots, componentRoots, archives, packages, icons, gameIcons).``

Overlapping configured entries name both indexes and resolved paths:

> ``package-build config: `art.masterRoots[<index>]` overlaps `art.masterRoots[<earlier-index>]` (<path> and <earlier-path>).``

A link inside a master root is reported at the link:

> `<file>: error: symbolic links are not supported inside private master roots`

An overlap with an input or output names the role and both paths:

> `private master root <root> overlaps input <path>; move one of them`

> `private master root <root> overlaps output <path>; move one of them`

### `fonts`

**Type:** object · **Optional** · default `null`.

`fonts` pins the release zip of the HeroicLands fonts. The zip supplies every
face a package sets text in: the faces `font=` and encoding documents name, the
[Rómandon face](#romandon), and the font files the site, the Foundry module and
the book ship. The entry names the zip's HTTPS `url` and its lowercase
`sha256`:

```yaml
fonts:
  url: https://github.com/example/fonts/releases/download/v2.2.0/fonts-2.2.0.zip
  sha256: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
```

Each fonts release attaches the zip, named `fonts-<version>.zip`, and a
`.sha256` file beside it. The `.sha256` file holds the digest to copy into the
entry.

[`package-build deps fetch`](commands.md#package-build-deps-fetch) downloads
the zip through the shared download cache and checks its SHA-256. It then
extracts the zip into `<paths.metadataCache>/.fonts/<sha256>/`, which is
`build/cache/metadata/.fonts/<sha256>/` by default. A second fetch of the same
pin downloads nothing. Builds read the extracted directory and never reach the
network. A zip is limited to 268,435,456 bytes.

**Mirrors.** The optional `mirrors` list names further HTTPS URLs of the same
zip, so a build does not depend on one host:

```yaml
fonts:
  url: https://github.com/example/fonts/releases/download/v2.2.0/fonts-2.2.0.zip
  sha256: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  mirrors:
    - https://downloads.example.internal/fonts/fonts-2.2.0.zip
```

The fetch tries `url` first and then each mirror in the order listed. It takes
the first download whose SHA-256 is the pinned one. A source that cannot be
reached, answers with an error status or serves other bytes is skipped, and the
fetch goes on to the next source. Because only bytes with the pinned digest are
accepted, a mirror cannot supply different fonts. The download cache and the
extraction directory are named for the digest, so a zip already cached or
extracted is used without a request to any URL, and no mirror is tried. A mirror
follows the same rules as `url`, and it may not repeat `url` or another mirror.

The zip holds these members at its top level:

- `fonts.json`, the manifest that lists each face, its files and the code
  points it draws;
- `fonts/`, with each face's TrueType and WOFF2 files;
- `fonts.css`, the stylesheet the site and the Foundry module load;
- `LICENSE` and `README.md`;
- `charts/`, the character charts.

A zip without `fonts.json` is refused. The site serves the fonts under a
directory named for their version. The version is the `<version>` of a zip
named `fonts-<version>.zip`. For a zip with any other name, the version is the
first twelve digits of its `sha256`.

The fonts are released only as this zip. A package with no `fonts` entry has
no fonts, and a message about a face it cannot use names the `fonts` entry.

| Key             | Type                      | Required |
| --------------- | ------------------------- | -------- |
| `fonts.url`     | string (an HTTPS URL)     | yes      |
| `fonts.sha256`  | string (64 lowercase hex) | yes      |
| `fonts.mirrors` | array of HTTPS URLs       | no       |

The `url` and each mirror carry no user information. Any other key, and any other shape, is
refused:

> ``package-build config: `fonts` must be an object.``

> ``package-build config: `fonts.url` must be an HTTPS URL.``

> ``package-build config: `fonts.url` must be an HTTPS URL without user information.``

> ``package-build config: `fonts.sha256` must be a lowercase SHA-256 digest.``

> ``package-build config: `fonts.mirrors` must be an array.``

> ``package-build config: `fonts.mirrors[<index>]` must be an HTTPS URL.``

> ``package-build config: `fonts.mirrors[<index>]` must be an HTTPS URL without user information.``

> ``package-build config: `fonts.mirrors[<index>]` repeats the `fonts.url` or an earlier mirror.``

> ``package-build config: `fonts.<key>` is not a recognized option (expected one of: url, sha256, mirrors).``

A fetch that fails is an error located at the entry, and nothing is extracted:

```
package-build.config.yaml:14:1: error: fonts: download SHA-256 does not match: https://github.com/example/fonts/releases/download/v2.2.0/fonts-2.2.0.zip (HTTP 200)
```

> `fonts: download request failed: <url> (HTTP <status>)`

> `fonts: download SHA-256 does not match: <url> (HTTP <status>)`

> ``fonts: the fonts zip pinned at <url> holds no `fonts.json` at its top level``

> `fonts: the fonts zip pinned at <url> is not a readable zip: <reason>`

> `fonts: the fonts zip pinned at <url> cannot be extracted: <reason>`

> `fonts: the fonts zip pinned at <url> failed verification after download`

When the entry has mirrors, a fetch fails only after every source has failed.
The error then numbers each URL it tried, in order, with the reason that source
failed:

```
package-build.config.yaml:14:1: error: fonts: none of the 2 sources supplied the fonts zip. 1. https://github.com/example/fonts/releases/download/v2.2.0/fonts-2.2.0.zip: download request failed (HTTP 503); 2. https://downloads.example.internal/fonts/fonts-2.2.0.zip: download SHA-256 does not match (HTTP 200)
```

> `fonts: none of the <count> sources supplied the fonts zip. 1. <url>: <reason>; 2. <url>: <reason>; …`

The reason is the failure of that download, such as `download request failed`
with an HTTP status or `download SHA-256 does not match`. A query string or
fragment on a URL is not shown. An entry without mirrors reports its one
failure as above.

A command that reads the faces stops at the entry when the pin has not been
fetched:

> ``fonts: the fonts zip pinned at <url> has not been fetched. Run `package-build deps fetch` first.``

### `images`

**Type:** object · **Optional** · defaults described below.

`images` says where the package keeps its [image recipes](reference/image-recipes.md)
and how many pixels each resolution class renders. A recipe describes one image
the build derives, such as a banner composed from a master and a font. The
[image profiles](reference/image-profiles.md) each name a resolution class.

```yaml
images:
  recipes: assets/image-recipes
  sizes:
    screen:
      longEdge: 1152
    book:
      longEdge: 2304
```

`images.recipes` is the directory the build reads recipe files from, relative
to `rootDir`. It defaults to `assets/image-recipes`. A directory that does not
exist holds no recipes.

`images.sizes` states the size of each resolution class. `longEdge` is the
length in pixels of the longer side of every image rendered in that class. A
recipe fixes the aspect, so the shorter side follows. A class left out takes its
default:

| Class    | Used by                              | Default `longEdge` |
| -------- | ------------------------------------ | ------------------ |
| `screen` | the `foundry` and `website` profiles | 1152               |
| `book`   | the `book` profile                   | 2304               |

The `screen` default equals the longer side of a 896 by 1152 or 1152 by 896
master, so a screen image is not enlarged. The `book` default is twice that. It
prints a 1152 pixel side at 300 pixels per inch over about 7.7 inches. A
`longEdge` is an integer from 16 to 16384. A recipe that states its own
`longEdge` ignores the class size; see
[Image recipes](reference/image-recipes.md#crop-and-size).

| Key                             | Type                     | Required | Default                |
| ------------------------------- | ------------------------ | -------- | ---------------------- |
| `images.recipes`                | string (a relative path) | no       | `assets/image-recipes` |
| `images.sizes`                  | object                   | no       | the defaults above     |
| `images.sizes.screen`           | object                   | no       | `longEdge: 1152`       |
| `images.sizes.book`             | object                   | no       | `longEdge: 2304`       |
| `images.sizes.<class>.longEdge` | integer, 16 to 16384     | no       | as above               |

Any other key, an absolute `recipes` path and a `longEdge` outside its range
are refused:

> ``package-build config: `images` must be an object.``

> ``package-build config: `images.recipes` must be relative to rootDir, so a consumer's layout travels with its repository.``

> ``package-build config: `images.sizes.screen.longEdge` must be a positive integer.``

> ``package-build config: `images.sizes.screen.longEdge` must be from 16 to 16384 pixels.``

### `paths`

**Type:** object · **Optional** · every key defaults to the conventional
HeroicLands layout, resolved against `rootDir`:

| Key                     | Default                  | What it is                                                                                                                         |
| ----------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `paths.content`         | `assets/content`         | The content tree root.                                                                                                             |
| `paths.assets`          | `assets`                 | The asset roots' parent, holding `icons/`, `images/` and `audio/`.                                                                 |
| `paths.contentIndex`    | `build/content-index`    | Where `content-index` writes this package's note index. Derived and disposable.                                                    |
| `paths.packJson`        | `build/packs-json`       | Build-only per-entry JSON intermediate.                                                                                            |
| `paths.stage`           | `build/stage/packs`      | Compiled LevelDB packs.                                                                                                            |
| `paths.unpack`          | `build/tmp/packs`        | Where `unpack` extracts JSON back to.                                                                                              |
| `paths.foreignCache`    | `build/cache/foreign`    | Where a dependency declaring `itemCatalog: true` is unpacked.                                                                      |
| `paths.metadataCache`   | `build/cache/metadata`   | Where a published content index is fetched to, for every declared dependency and every relationship declaring `itemCatalog: true`. |
| `paths.navigationCache` | `build/cache/navigation` | Where the site navigation heroiclands.org publishes is fetched to, for the site's menu.                                            |

Every configured path must be **relative** — an absolute one would escape
the repository the config anchors:

> ``package-build config: `paths.<key>` must be relative to rootDir, so a consumer's layout travels with its repository.``

An empty value is refused generically:

> ``package-build config: `paths.<key>` must be a non-empty string.``

Any other key is refused:

> ``package-build config: `paths.<key>` is not a recognized option (expected one of: content, assets, contentIndex, packJson, stage, unpack, foreignCache, metadataCache, navigationCache).``

### `skipDirectories`

**Type:** string[] · **Optional** · default `[]`.

Directory names the content walk ignores wherever they appear — an author's
`Templates` directory, for instance.

```yaml
skipDirectories: [Templates]
```

> ``package-build config: `skipDirectories` must be an array.``

> ``package-build config: `skipDirectories[<index>]` must be a non-empty string.``

### `forbidGeneratedArt`

**Type:** boolean · **Optional** · default `false`.

With it `true`, `package-build lint` refuses every asset record of this
package whose `ai` field states `true` — a licensing stance, not a build
detail: this package carries no machine-generated art. With it absent or
`false`, `lint` reports nothing extra about an `ai: true` record.

```yaml
forbidGeneratedArt: true
```

`lint` reports a located error naming the record and its file for each one it
finds:

> ``<file>: error: `<address>` is machine-generated art (`ai: true`), and `forbidGeneratedArt` refuses it in this package``

> ``package-build config: `forbidGeneratedArt` must be a boolean.``

### `requirePolityCurrency`

**Type:** boolean · **Optional** · default `false`.

With it `true`, `package-build lint` refuses every polity note of this package
(`type: affiliation`, `subType: polity`) that states no `data.currency`: each
polity says which currencies it uses, or that it uses none. With it absent or
`false`, a polity may leave `data.currency` out, and `lint` reports nothing
about its absence. The shape of a `data.currency` that is written is checked
either way; see
[currencies](reference/format-details.md#currencies).

```yaml
requirePolityCurrency: true
```

`lint` reports a located error at the polity's `data` key, under the rule
`currency.polity-missing`:

> ``<file>:<line>:<column>: error: a polity states `data.currency` in this package, as `requirePolityCurrency` requires: the currencies it uses, or one `{ none: <what it uses> }` entry``

> ``package-build config: `requirePolityCurrency` must be a boolean.``

### User-Agent contact

**Keys:** `userAgentUrl` (string), `userAgentEmail` (string),
`userAgentEmailHosts` (list of host suffixes) · **Optional** · defaults: absent,
absent, `[]`.

Every outbound request the build makes carries one `User-Agent` header:

```text
<name>/<version> (<url>[; <email>]) <client>/<version>
```

`<name>` and `<version>` are the `name` and `version` of the repository's
`package.json`, with characters a header product token cannot carry replaced by
`-`. `<client>` names the HTTP client in use. `<url>` is `userAgentUrl`.
`<email>` is `userAgentEmail`, and it is sent only to a host that equals an
entry of `userAgentEmailHosts` or is a subdomain of one. With an empty or absent
list the email goes to no host, and with no `userAgentUrl` and no email the
parenthesised contact is omitted.

```yaml
userAgentUrl: https://example.org/contact
userAgentEmail: user@example.org
userAgentEmailHosts:
  - wikimedia.org
```

The host list scopes where the email goes, so it reaches only the services
that ask clients to identify themselves. Redirects are followed one hop at a
time and the header is rebuilt for each hop's host: a listed host that
redirects to an unlisted one does not pass the email on, and an unlisted host
that redirects to a listed one adds it for that hop only. An entry is a domain
suffix of at least two labels whose last label contains a letter, such as
`wikimedia.org`; a one-label entry such as `org` and a numeric one such as `3.4`
are refused. An entry may be written `wikimedia.org`, `.wikimedia.org` or
`*.wikimedia.org`, and all three mean the same.

Each value may also be given in the environment, as a convenience for values
that belong to one machine. An environment value takes precedence over the
configuration:

| Variable                               | Overrides             | Form                     |
| -------------------------------------- | --------------------- | ------------------------ |
| `PACKAGE_BUILD_USER_AGENT_URL`         | `userAgentUrl`        | string                   |
| `PACKAGE_BUILD_USER_AGENT_EMAIL`       | `userAgentEmail`      | string                   |
| `PACKAGE_BUILD_USER_AGENT_EMAIL_HOSTS` | `userAgentEmailHosts` | comma-separated suffixes |

The environment host list replaces the configured list; it does not add to it.
Its entries follow the same suffix rule as the configured list.

A URL or email is visible ASCII with no parentheses, semicolons or backslashes;
whitespace, control characters and non-ASCII characters are refused. A refused
configured value is a configuration error. A refused environment value, or a
refused entry of the environment host list, is ignored with a warning that
names the variable and never prints the value. A refused environment URL or
email leaves the configured one in force. The environment host list still
replaces the configured list, so when every entry is refused the email is sent
to no host:

> `warning: PACKAGE_BUILD_USER_AGENT_EMAIL must be visible ASCII without parentheses, semicolons or backslashes; the value is ignored`

A configured email with no host list is reported as a warning the first time a
request is made, located at the `userAgentEmail` key when it is configured in
YAML and without a location when it comes from the environment; the email is
sent nowhere:

> `<file>:<line>:<column>: warning: userAgentEmail is set but userAgentEmailHosts is empty; the email is sent to no host`

A configuration that exists but cannot be loaded is reported once as a warning,
and requests then carry no configured contact.

Requests made by child processes carry their own tool's header: `npm view`, run
by the dependency bump check, sends npm's `User-Agent`.

> ``package-build config: `userAgentUrl` must be a string.``

### `icons`

**Type:** object (`{families, icons, defaultFamily?}`), or a string naming a
file holding one, relative to the configuration · **Optional** · default: an
empty registry (`{families: {}, defaultFamily: undefined, icons: {}}`) —
nothing is supplied by default, because a registry entry is a promise that a
glyph will render and only the package shipping the font can keep it.

```yaml
# inline
icons:
  families:
    fontawesome: { class: fa, styles: [solid, regular, brands], describe: Font Awesome Free }
  icons:
    being: { style: solid, icon: user, label: being }
```

```yaml
# or a path to a generated file — the shape a real package wants, since the
# registry is derived from what the interface actually draws
icons: assets/icon-registry.yaml
```

A bare string that is empty is refused:

> ``package-build config: `icons` is empty — name a file, or write the registry inline.``

A named file that cannot be read, or does not parse as YAML, or parses to
nothing, is refused:

> ``package-build config: `icons` names <file>, which cannot be read from <rootDir>.``

> ``package-build config: `icons` names <file>, which is not readable YAML: <parser error>.``

> ``package-build config: `icons` names <file>, which is empty.``

A value that is neither a registry nor a file path is refused:

> ``package-build config: `icons` must be a registry — `families` and `icons` — or a path to a file holding one.``

Within the registry (inline or loaded from file):

| Key                   | Type                             | Required | Default |
| --------------------- | -------------------------------- | -------- | ------- |
| `icons.families`      | object (name → family)           | no       | `{}`    |
| `icons.icons`         | object (name → icon entry)       | no       | `{}`    |
| `icons.defaultFamily` | string, naming a declared family | no       | none    |

> ``package-build config: `icons.families` must be a mapping of name to family.``

> ``package-build config: `icons.icons` must be a mapping of name to icon entry.``

Every icon name is checked against the charset a note may write between the
colons — lowercase letters, digits and hyphens, the same charset an address
segment uses:

> ``package-build config: `icons.icons.Bad_Name` is not a name a note can write — `:icon …:` takes lowercase letters, digits and hyphens, the charset an address segment uses.``

`defaultFamily`, if set, must name a family the registry actually declares:

> ``package-build config: `icons.defaultFamily` names `<name>`, which is not one of the declared families.``

The registry is then checked by `engine/content-icons.mjs`'s
`checkIconRegistry` — elsewhere in the toolchain its findings are warnings;
here, because this is the table every note in the package is read against,
any finding it reports is a refusal, joined into one message:

> ``package-build config: `icons` <findings, semicolon-joined>.``

### `languages`

**Type:** object (name → `{tag, note?}`) · **Optional** · default: `{}`.

The languages a note may tag text with, by short name. A note writes the short
name, as in `[Daimela, helthos.]{lang=vyl}`; the build gives the text the
language's tag. See
[marking language, font and encoding](authoring/links-and-markup.md#marking-language-font-and-encoding).

```yaml
languages:
  vyl: { tag: art-x-vyl, note: skill-vylarilng }
  khel: { tag: art-x-khel }
```

| Key                     | Type                       | Required |
| ----------------------- | -------------------------- | -------- |
| `languages.<name>.tag`  | BCP 47 language tag        | yes      |
| `languages.<name>.note` | Address of a language note | no       |

**The name** is lowercase letters, digits and single hyphens, starting with a
letter. Lowercase is part of the rule, so no two names differ only in case. A
real language needs no entry: `lang=la` is read as its tag. The name is the
language's code everywhere a note names a language: `lang=` on a run, a note's
[`data.lang`](reference/format-details.md#a-notes-language), and the key a
note's `name` lists the language's forms under. `en` needs no entry for any of
these. A name may not be `full`, `demonym`, `sort`, `given` or `clan`, the
`name` keys that hold a single string.

**`tag`** is the BCP 47 tag the language's text carries. A real language takes
its own tag (`la`, `grc`). A constructed language takes `art-x-<name>`: `art`
is the registered code for artificial languages, and the private-use part
after `x` says which one. The tag is checked for its form and for repeated
variants or extension singletons. Whether each subtag is registered is not
checked.

**`note`** names the language note whose `data.words` is the language's
lexicon, as an Address in this package: `skill-vylarilng`, or the bare
shortcode, whose type defaults to `skill`. A run marked with the language and a
`enc=` writes each word the lexicon states a native form for by that form, and
spells every other word by the map's rows; see
[an encoding reads the dictionary first](reference/format-details.md#an-encoding-reads-the-dictionary-first).
Language word-book validation applies to Roman and native runs alike,
independently of encoding selection: every word is a word of the lexicon, of a name the language note's
own register lists, or a regular form of a lexicon word, and any other word is an error; see
[a mapped run's words](authoring/links-and-markup.md#an-encoded-runs-words).
An encoding document names its configured language in `data.language` and
its installed face in `data.font`. `enc=` selects that document and infers
those values; explicit choices must agree. A run without an encoding uses
`enc=default` and keeps its Roman spelling. See
[marking language, font and encoding](authoring/links-and-markup.md#marking-language-font-and-encoding).
A language with no `note` tags its text and has no lexicon. Whether the note
resolves is checked by `package-build lint`, at the key:

> ``package-build.config.yaml:5:5: error: `languages.vyl.note` is `skill-vylarilg`, which names no language note in thalorna; it names a skill note whose subType is language``

**The direction text is written in** belongs to the script, not to the
language, and the configuration never states it. Where the script note listing
a face states `direction: vertical-rl` in its `data.script`, text in that face
is written in columns, top to bottom, with the columns read from the right. A
passage of it goes in a
[`scroll` fence](authoring/links-and-markup.md#scrolls). On the site, in the
preview and in Foundry, the fence is set with `writing-mode: vertical-rl` in a
panel that scrolls sideways from the right. In the book, its panels are images
drawn from the face's TrueType file, which the package's fonts list
under `files.ttf`. A
[verse div](authoring/links-and-markup.md#verse-in-a-script-written-in-columns)
in that face sets each line as a column in the same way, its Roman
presentation in lines beside it. A span in the same face stays horizontal.

The shape is checked when the configuration loads, and each fault is a
configuration error at its key:

> ``package-build config: `languages` must be a mapping of language name to `{tag}`.``

> ``package-build config: `languages.Vyl` is not a name: a name is lowercase letters, digits and single hyphens, starting with a letter.``

> ``package-build config: `languages.vyl` must be a mapping with `tag`.``

> ``package-build config: `languages.vyl.script` is not a recognized option (expected one of: tag, note).``

> ``package-build config: `languages.vyl.note` must be the Address of a language note, such as `skill-vylarilng`.``

> ``package-build config: `languages.vyl.tag` must be a BCP 47 language tag, such as `art-x-vyl` for a constructed language.``

> ``package-build config: `languages.vyl.tag` art_x_vyl is not a valid BCP 47 language tag; a constructed language takes `art-x-<name>`.``

### `packs`

**Type:** array of pack specs · **Required, at least one entry**, in a
`systems` or `modules` package. Refused in a `documentation` package, which
compiles no compendium and so has no packs to declare:

> ``package-build config: `packs` is refused in a `documentation` package, which compiles no compendium, so there are no packs to declare.``

The compendium packs the build compiles, named exactly as declared in the
package manifest's `packs` array. Several packs may share a `type` — a
note's `pack:` frontmatter then names which one it belongs to, and at most
one pack of a type is marked `default: true` to receive the notes that name
none.

```yaml
packs:
  - { name: items, type: Item }
  - { name: journals, type: JournalEntry, label: Journals }
```

| Key (under `packs[]`) | Type                                                                  | Required | Default                                                                                                |
| --------------------- | --------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------ |
| `packs[].name`        | string                                                                | yes      | —                                                                                                      |
| `packs[].type`        | one of `Actor`, `Adventure`, `Item`, `JournalEntry`, `Macro`, `Scene` | yes      | —                                                                                                      |
| `packs[].label`       | string                                                                | no       | `packs[].name`                                                                                         |
| `packs[].private`     | boolean                                                               | no       | `false`                                                                                                |
| `packs[].companions`  | array, same shape, one level only                                     | no       | `[]`                                                                                                   |
| `packs[].mayBeEmpty`  | boolean                                                               | no       | `false`                                                                                                |
| `packs[].default`     | boolean                                                               | no       | `false`                                                                                                |
| `packs[].prebuilt`    | string (directory)                                                    | no       | `null`                                                                                                 |
| `packs[].system`      | string                                                                | no       | `null` — an ActiveEffect, Actor or Item pack falls back to `stats.systemId`; any other pack names none |

`private: true` restricts a Foundry compendium to GMs. A note tagged `gm` compiles into its ordinary pack with default ownership set to the GM alone. A note can explicitly name a private pack; a derived JournalEntry uses its document type’s default pack.

A note whose `data.population` states differing `actual` and `apparent`
figures gets a small GM entry holding both figures, unless its own JournalEntry
pack is compiled (not `prebuilt`), the pack is private or the note is tagged
`gm`, and the page already has content, with its generated Settlements section
when settlement rows differ.
Notes that get the entry share one compiled, system-neutral JournalEntry
destination. A private pack is preferred. When no private pack exists, an
ordinary pack holds the facts inside a Foundry secret section. The secret
section hides the facts in a player's normal view but does not restrict access
to the raw entry; a private pack restricts access to GMs. The destination
is the JournalEntry default when eligible, or the sole eligible pack. An absent
or ambiguous destination stops the compile before writing:

```yaml
packs:
  - { name: journals, type: JournalEntry, label: Journals, default: true }
  - { name: gm-journals, type: JournalEntry, label: GM Journals, private: true }
```

> `Secret relationships and population facts require one JournalEntry destination; configure a unique system-neutral pack or an eligible default.`

When private packs exist but do not provide a unique destination, the diagnostic
names a `private pack`. A secret government or seat whose target cannot be
resolved also stops the compile before writing.

The refusal is a located diagnostic that names the configuration file. Site-only
and index-only runs write no Foundry pack. The note
side of the rule is in
[Frontmatter](authoring/frontmatter.md).

`packs` itself:

The list's order is the order shown in the Foundry manifest. Compilation
orders its passes by what each compiler reads: for example, Item packs run
before an Actor pack that embeds their Items, regardless of their positions
in this list. A run restricted to `package-build package compile <name>`
requires any pack whose compiled output it reads to be included in the run
or already present under `build/packs-json/`. If that output is absent, the
command names the required pack and asks for a whole-package compile or for
that pack to be compiled first.

`packs[].ownership` is not a pack-spec key. The configuration rejects it;
neither the compiled pack nor the manifest receives an ownership value from
this list.

> ``package-build config: `packs` must be an array.``

A package may declare **no** packs. A module that ships assets and compiles
nothing — alternative art for another package is the case — writes `packs: []`,
and the manifest carries an empty pack list.

Two packs (including companions, anywhere in the tree) may not share a name
— two packs both named `x` produce:

> ``package-build config: `packs` declares the pack `x` more than once.``

At most one pack of a given `type` may be marked default — two Item packs
`a` and `b` both marked `default: true` produce:

> ``package-build config: `packs` marks both `a` and `b` as the default Item pack; a note declaring no `pack:` must have one destination.``

`packs[].type` is checked against the closed set of document types this
toolchain compiles:

> ``package-build config: `packs[<index>].type` must be one of: Actor, Adventure, Item, JournalEntry, Macro, Scene.``

A **companion** — a pack written by its parent pack's own compile pass — may
not declare `default` (no note is ever routed into one), and may not nest
further companions of its own:

> ``package-build config: `packs[<index>].companions[<index>].default` may not be declared on a companion: a companion is written by another pack's pass, so no note is ever routed into one.``

> ``package-build config: `packs[<index>].companions[<index>].companions` may not nest: a companion is written by another pack's pass, and that pass is the only level of indirection the build has.``

A **prebuilt** pack (its per-document JSON already exists) has no compile
pass, so it may not also be a companion, may not declare companions of its
own, and may not be `default`:

> ``package-build config: `packs[<index>].prebuilt` may not be declared on a companion: a companion is written by another pack's pass, and a prebuilt pack has no pass.``

> ``package-build config: `packs[<index>].companions` may not accompany `prebuilt`: a companion is written by this pack's pass, and a prebuilt pack has none.``

> ``package-build config: `packs[<index>].default` may not accompany `prebuilt`: the default pack receives notes declaring no `pack:`, and no note is routed into a prebuilt one.``

`packs[].system` — every document in a pack is stamped `_stats.systemId` and
`systemVersion`, and Foundry hides a whole package from any world whose
system `requiresSystem` does not name, so a pack's declared `system:` must
resolve to something real. A pack `x` naming `system: sohl` in a package
with no `systems:` block, whose own `foundryPackage` is `acme`, produces:

> ``package-build config: `packs.x.system` names `sohl`, which `systems:` does not declare — the `systems:` block is empty or absent, and which is not this package's own system `acme`. Every document in the pack is stamped `_stats.systemId` and `systemVersion` from one of those two, so with neither it would be stamped null. Add `systems:` naming `sohl` with a `compatibility.verified` version.``

A pack naming a `system:` other than the one `requiresSystem` names — the
pack could never be seen, since Foundry hides the whole package from any
world whose system `requiresSystem` does not name:

> ``package-build config: `packs.<name>.system` names `<system>` while `requiresSystem` is `<other>`, so this pack could never be seen — Foundry hides the whole package from any world whose system `requiresSystem` does not name. Drop `requiresSystem`, or correct the pack.``

Any other key on a pack entry is refused:

> ``package-build config: `packs[<index>].<key>` is not a recognized option (expected one of: name, type, label, private, companions, mayBeEmpty, default, prebuilt, system).``

### `docs`

**Type:** object · **Optional** · default `{}`. Refused in a `documentation`
package, which compiles no items and so has no item-field reference pages to
frame:

> ``package-build config: `docs` is refused in a `documentation` package, which compiles no items, so there are no item-field reference pages to frame.``

How this repository frames the documentation pages it generates.

| Key               | Type   | Required | Default |
| ----------------- | ------ | -------- | ------- |
| `docs.itemFields` | object | no       | `{}`    |

> ``package-build config: `docs` must be a mapping.``

> ``package-build config: `docs.<key>` is not a recognized option (expected one of: itemFields).``

`docs.itemFields` frames the item-frontmatter reference rendered by
`package-build docs item-fields` — the tables come from the `itemBuilders`
registry and are the same wherever rendered; everything here is the
consumer's: heading, orientation, where the page is filed.

| Key                           | Type     | Required | Default                                                                |
| ----------------------------- | -------- | -------- | ---------------------------------------------------------------------- |
| `docs.itemFields.title`       | string   | no       | none — the page's H1                                                   |
| `docs.itemFields.out`         | string   | no       | none — without it, the page goes to stdout                             |
| `docs.itemFields.preamble`    | string[] | no       | none — markdown lines between the generated banner and the first table |
| `docs.itemFields.frontmatter` | object   | no       | none — extra note frontmatter, deep-merged over the generated envelope |

> ``package-build config: `docs.itemFields` must be a mapping.``

> ``package-build config: `docs.itemFields.title` must be a non-empty string.``

`preamble` is a list of lines, and a blank entry is a meaningful blank line
— markdown's paragraph separator — so the check is on type, not content:

> ``package-build config: `docs.itemFields.preamble` must be a list of lines — a blank entry is a blank line, which is how paragraphs are separated in markdown.``

> ``package-build config: `docs.itemFields.preamble[<index>]` must be a string.``

`frontmatter` is deep-merged over the note envelope written when `out` is
under the content tree — see [`package-build docs item-fields`](commands.md#package-build-docs-item-fields):

> ``package-build config: `docs.itemFields.frontmatter` must be a mapping.``

Any other key under `docs.itemFields` is refused:

> ``package-build config: `docs.itemFields.<key>` is not a recognized option (expected one of: title, out, preamble, frontmatter).``

### `site`

**Type:** object · **Optional** · every key defaults to nothing published:

| Key                 | Type     | Default                                       |
| ------------------- | -------- | --------------------------------------------- |
| `site.base`         | string   | `""`                                          |
| `site.title`        | string   | `""`, required when no manifest title exists  |
| `site.assets`       | string   | `""`; `site build` derives a CDN when omitted |
| `site.description`  | string   | `""`, but required for `site build`           |
| `site.packages`     | string[] | `[]`                                          |
| `site.pass`         | string   | `""`                                          |
| `site.passOptions`  | object   | `{}`                                          |
| `site.notfound`     | object   | `null`                                        |
| `site.search`       | boolean  | `true`                                        |
| `site.maps`         | boolean  | `true`                                        |
| `site.sections`     | object   | `{}`                                          |
| `site.feed`         | string   | `""`                                          |
| `site.tags`         | boolean  | `false`                                       |
| `site.sitemaps`     | string[] | `[]`, and only at the root of an origin       |
| `site.mergeIndexes` | string[] | `[]`                                          |
| `site.inputs`       | string   | `""`; optional local input-provider module    |
| `site.texinfo`      | string   | `"texinfo"`; the folder of Texinfo manuals    |

The authored content tree determines which pages reach the web. `site` is
framing: which named pass bundle
supplies the repository's own body rewrites, and the residue of the
[site settings](#what-the-site-build-reads) that is genuinely this
repository's own.

**A site is its homepage and its pages.** The `type: homepage` note is the
package's front page at `/<contentPackage>/`, and every other note is one page
at `/<contentPackage>/<type>-<shortcode>/`. Nothing is generated between
them: no section directory, no listing of a type, no tag page. Every
structure above the pages — which notes belong together, in what order,
under which headings — is authored, as a `doc` note carrying a content table
over the content index, and linked from the homepage like any other page.

So a page of documentation is a note — `type: doc`, addressed by its
shortcode, and `pack: none` where it compiles into no Foundry document — and
there is no second mechanism for mounting a directory of markdown.

Where the site is written is not a choice. `package-build site build`
renders it under the deployment root `build/site/`, at
`build/site/<contentPackage>/` (or under the path `site.base` states).

> ``package-build config: `site` must be a mapping.``

> ``package-build config: `site.<key>` is not a recognized option (expected one of: base, title, assets, description, packages, pass, passOptions, notfound, search, maps, sections, feed, tags, sitemaps, mergeIndexes, inputs, texinfo).``

`site.assets` is the host every package's imagery is served from, and it is
the one address in this file that is not this repository's own. A note names
a file by the package that owns it and the path inside that package's
`assets/` (see `docs/content-format.md`), and the website joins the two onto
this host — `https://cdn.heroiclands.org` + `/thalorna` +
`/images/map.webp`. A build has no way to find the host out, so a page
carrying a package-owned image with none set is an error naming this key.
Absolute, and the trailing slash is trimmed:

> ``package-build config: `site.assets` must be an absolute `http://` or `https://` address — it is the host every package's imagery is served from, and a relative value resolves against whichever page happens to carry the image.``

`package-build site build` resolves its effective asset host from `--assets`,
an explicit `--root`, or configured `site.assets`, in that order. If none is
provided, it derives `https://cdn.internal.heroiclands.org` from the default
root. Every relative asset resolves against that effective host.

`package-build cdn publish --dest cloudflare` manually uploads the pictures of a
website image ZIP under this host, at `<site.assets>/<contentPackage>/icons/<basename>` and
`…/images/<basename>`. The R2 bucket is served at `site.assets`, so an object's
key is its path below this value. The default `--dest internal` instead publishes
the same keys to atlas, served at `https://cdn.internal.heroiclands.org`; its set
sources use that internal origin regardless of configured `site.assets`.
Publication is separate from site building and deployment.

The site settings carry the same host as
`params.cdnBaseURL`, which the theme resolves a relative asset path against.
The two are one value read by two readers: the toolchain emits it into a
page, and the theme joins it onto anything the toolchain left relative.

`site.title` gives a documentation package its website title. For a Foundry
package, the site reads `packageBuild.manifest.title` when `site.title` is
absent.

`site.description` is the site's `<meta name="description">` — one plain
sentence, distinct from the Foundry package browser's pitch
([`packageBuild.manifest.descriptionHtml`](#packagebuildmanifest), which
allows HTML). Required for `package-build site build`, the way its title is:

> ``package-build config: `site.description` is not declared, and the site's `<meta name="description">` reads from it.``

Markup belongs in `descriptionHtml`, not here — a value containing `<` is
refused:

> ``package-build config: `site.description` contains `<` — this is plain text for the site's `<meta name="description">`; markup belongs in `packageBuild.manifest.descriptionHtml`.``

`site.packages` names which content packages' notes the site walks, beyond
this one's own; `site.pass` names a repository's own body-rewrite bundle
(the one part of the site contract that is code, exactly as `itemBuilders`
names a registry):

> ``package-build config: `site.packages` must be a list.``

> ``package-build config: `site.packages[<index>]` must be a non-empty string.``

`site.passOptions` has no further shape of its own — it is passed to the
resolved `site.pass` bundle unchanged.

`site.notfound` controls the page shown for a missing address. The page keeps the site header, navigation and search, and links to the home page. `tagline` and `sitenoun` are declared together when either is present.

The report link opens an issue draft at the package's `package.json` `bugs` URL, or at its `repository` URL when `bugs` is absent. The address must use HTTP or HTTPS and contain no credentials. A repository URL gains `/issues/new`; a bugs URL gains `/new`. If neither address is usable, the page omits the link. Set `report: false` to omit it explicitly.

The draft contains the followed address and, when available, the referring address. Both omit credentials, query strings and fragments. Readers may edit the draft or close it without sending. The site does not submit a report. Without JavaScript the link opens an empty form, and the page asks the reader to paste the address.

| Key                           | Type    | Required | Default                                                                 |
| ----------------------------- | ------- | -------- | ----------------------------------------------------------------------- |
| `site.notfound.tagline`       | string  | no       | theme default                                                           |
| `site.notfound.sitenoun`      | string  | no       | site                                                                    |
| `site.notfound.message`       | string  | no       | friendly missing-page message                                           |
| `site.notfound.report`        | boolean | no       | true                                                                    |
| `site.notfound.heroimage`     | string  | no       | none — the theme's default banner, resolved against `params.cdnBaseURL` |
| `site.notfound.links`         | array   | no       | none — no list of routes back                                           |
| `site.notfound.links[].title` | string  | yes      | —                                                                       |
| `site.notfound.links[].url`   | string  | yes      | — site-relative (`/`, `/polity/`) or absolute                           |
| `site.notfound.links[].text`  | string  | yes      | —                                                                       |

```yaml
site:
  notfound:
    tagline: This module has one page, and it is not at
    sitenoun: module
    heroimage: images/banners/tapestry-of-dreams.webp
    links:
      - title: Thalorna
        url: https://www.heroiclands.org/thalorna/
        text: The setting whose artwork this module replaces.
```

> ``package-build config: `site.notfound` must be a mapping.``

> ``package-build config: `site.notfound.tagline` must be a non-empty string.``

> ``package-build config: `site.notfound.links` must be a list.``

> ``package-build config: `site.notfound.links[<index>].url` must be a non-empty string.``

> ``package-build config: `site.notfound.<key>` is not a recognized option (expected one of: tagline, sitenoun, heroimage, links, message, report).``

> ``package-build config: `site.notfound.links[<index>].<key>` is not a recognized option (expected one of: title, url, text).``

`site.search` is whether the rendered site carries a search index. On by
default: `package-build site build` runs Pagefind over the rendered pages after
it writes `_headers`, and the index lands beside them as
`build/site/<contentPackage>/pagefind/`, served at `/<contentPackage>/pagefind/`
with the rest of the site. The theme loads it relative to the site's base URL
and renders the search box; what is indexed is the body of every page, with the
theme's own chrome marked out. `false` skips the step and removes an index an
earlier build left, so a site that wants no search deploys none. See
[`package-build site-root`](commands.md#package-build-site-root).

```yaml
site:
  search: false
```

> ``package-build config: `site.search` must be a boolean.``

`site.maps` is whether a place carries the map from it. On by default: every
place that states a border or a route, or is named in one, is given a
**From here** [generated section](reference/format-details.md#generated-sections)
holding the map `package-build map --from` draws — the place's borders and
routes, each neighbour at its bearing. The section reaches every surface: the
website sets the drawing inline so every place name on it is a link to that
place's page, the Foundry compile stages it into the module, and the book
prints it in the place's entry. A place with no relation carries no map. The
Graphviz runtime installed with package-build draws the maps. `false` gives no
place the section, on any surface, and draws nothing.

```yaml
site:
  maps: false
```

> ``package-build config: `site.maps` must be a boolean.``

#### Where a site is served, and what it lists

`site.base` is the path the site is served at. Unset, a package's site is
served at `/<contentPackage>/`; a value begins and ends with `/`, and `/`
serves the site at the root of its origin, as heroiclands.org's own site is.
`package.json`'s `homepage` is then that path on the origin (see
[`homepage`](#homepage)), and `package-build site build` writes the site at
that path under the deployed root — at `build/site/` itself for `/`:

> ``package-build config: `site.base` is `blog/`; it is the path the site is served at, which begins and ends with `/` — `/` for the root of the origin.``

`site.sections` publishes a note as a section's page. Each key is a section's
name, published at `/<name>/`, and each value is the address of the note that
is its page, written `<type>-<shortcode>`. The note keeps its title, its
description and its body, and is published at the section rather than at its
own address, so every link to it reaches `/<name>/`. A section's page lists
the pages of its section that its body does not already link.

```yaml
site:
  sections:
    blog: doc-blog
    projects: doc-projects
```

A name is one address segment, and no section claims a path the site writes
itself — `tags`, `css`, `js`, `fonts`, `img` or `pagefind`. A value is a note's
address, never the homepage's, and no note is the page of two sections. A
section whose note is missing from the content tree fails the build, located
at its value:

> ``package-build config: `site.sections` must be a mapping of a section's name to the address of the note that is its page.``

> ``package-build config: `site.sections.the-blog` names the section `the-blog`, which is published at `/the-blog/` and so is one address segment: lowercase letters and digits.``

> ``package-build config: `site.sections.tags` names the section `tags`, a path the site writes itself (tags, css, js, fonts, img, pagefind).``

> ``package-build config: `site.sections.blog` is `Blog`; it is the address of the note that is the section's page, written `<type>-<shortcode>`, such as `doc-blog`.``

> ``package-build config: `site.sections.blog` is `homepage-root`, and the homepage is the site's front page, not a section's.``

> ``package-build config: `site.sections.news` is `doc-blog`, which is already the page of `blog`.``

> `` `site.sections.projects` is `doc-plans`, and no note in the content tree has that address, so the section has no page to publish at `/projects/`. ``

`site.feed` names the section the site's posts are published in. A post is a
`doc` of `subType: post` (see the
[`doc` reference](reference/note-types.md#doc)); with `site.feed` set, every
post is a page of that section, which lists them newest first by their
`data.date`, and the section's posts are written as an Atom feed at
`/<section>/atom.xml`, newest first, which every page links in its head. Each
entry names the post's `data.author`, or the site's byline where the post
names none. The section may be one `site.sections` gives a page; one it does
not is titled by its name. Without `site.feed` a post is a page in no section,
and the site has no feed:

```yaml
site:
  sections:
    blog: doc-blog
  feed: blog
```

> ``package-build config: `site.feed` names the section `blog/atom.xml`, which is published at `/blog/atom.xml/` and so is one address segment: lowercase letters and digits.``

`site.tags` writes a page for each tag the site's pages carry, at
`/tags/<tag>/`, listing the pages that carry it, and an index of every tag
with how many pages carry it at `/tags/`. A page's tags then link to their
pages. Off by default, when a page's tags are shown and link nowhere:

> ``package-build config: `site.tags` must be a boolean.``

`site.sitemaps` names the package sites, by `contentPackage`, whose sitemaps
the site's sitemap index lists. It belongs to a site served at the root of an
origin: the build writes `sitemap-index.xml`, naming the site's own
`sitemap.xml` and `/<package>/sitemap.xml` on the same origin for each one
named, and `robots.txt`, naming the index and every sitemap in it. Every site
writes its own `sitemap.xml` whether or not it states this key.

```yaml
site:
  base: /
  sitemaps: [sohl, hm3, thalorna, kethira, harnensemble, harnadventures]
```

`site.mergeIndexes` names the package sites, by `contentPackage`, whose search
indexes the site's own search reads beside its own, so one search box finds
the pages of every site named. Each is read from `/<package>/pagefind/` on the
site's own origin, which is where that package's site publishes its index, so
the merge resolves where the sites share an origin — at heroiclands.org,
through its routing Worker — and not on a site served alone, such as by
`site serve`. Name only a package site whose `site.search` is on; one that
publishes no index leaves the search with an index it cannot load.

```yaml
site:
  mergeIndexes: [sohl, thalorna, kethira, harnensemble]
```

An entry of either list is a package's `contentPackage`, named once, and
never the site's own:

> ``package-build config: `site.sitemaps` must be a list of package sites, each named by its `contentPackage`.``

> ``package-build config: `site.sitemaps[1]` is `harn-adventures`, which is not a package site: name one by its `contentPackage`, lowercase letters and digits.``

> ``package-build config: `site.mergeIndexes[2]` names `sohl` more than once.``

> ``package-build config: `site.sitemaps[0]` is `heroiclands`, this site's own package.``

Each is refused where it cannot mean anything — a sitemap index on a site not
at the root of its origin, and a merged search on a site with no search:

> ``package-build config: `site.sitemaps` names the package sites a sitemap index lists, and a sitemap index and `robots.txt` belong at the root of an origin; this site is served at `/thalorna/`, so declare `site.base: /` or drop the key.``

> ``package-build config: `site.mergeIndexes` names the search indexes this site's search reads beside its own, and `site.search` is `false`, so there is no search to read them.``

heroiclands.org's own site states them all:

```yaml
contentPackage: heroiclands
packageKind: documentation
site:
  base: /
  sections:
    blog: doc-blog
    projects: doc-projects
  feed: blog
  tags: true
  sitemaps: [sohl, hm3, thalorna, kethira, harnensemble, harnadventures]
  mergeIndexes: [sohl, thalorna, kethira, harnensemble]
```

[`site build --root <domain>`](commands.md#package-build-site-build) selects
`https://www.<domain>` while preserving the homepage path. Its default domain
is `internal.heroiclands.org`. Explicit `--root` replaces configured `site.assets`
with `https://cdn.<domain>`; without the flag the configured asset host stays,
or the derived CDN is used if no asset host is configured. Explicit `--base-url`
and `--assets` independently take precedence over these derived values.
The effective configuration exposes the chosen address as `homepage`, its path
as `site.base`, and the asset host as `site.assets`. The authored configuration
stays unchanged and must be valid. A root-website integration uses these resolved
inputs rather than deriving hosts itself; canonical source-navigation drift
checks remain against the original navigation before projecting its URLs.
`readCachedNavigation(effectiveConfig)` projects only canonical Heroic Lands
www links onto the effective homepage origin; `siteSettings` does the same for
the brand license link and absolute canonical www recovery links in
`site.notfound.links`. Relative recovery links retain their local-page checks;
use an absolute canonical www URL for a sibling package. Neither function writes
the cache or changes external attribution links.

### Texinfo manuals

`site.texinfo` names the folder, relative to the repository root, that
`site build` searches for Texinfo manuals. It defaults to `texinfo`, and a
plain relative path such as `build/docs` is accepted; dot segments, absolute
paths and backslashes are refused. A folder that does not exist holds no
manuals.

Every `.texi` or `.texinfo` file under the folder that holds an `@setfilename`
line is converted with `texi2any --html` to split HTML at
`texi/<name>/` in the package's site, where `<name>` is the file name without
its extension, and the Info JavaScript is written once to `texi/js/`. The pages
link `css/texinfo.css`, the site's Texinfo stylesheet. A `texinfo.css` in the
folder is published at `texi/texinfo.css` and linked in its place. A missing
`texi2any` is an error located at the first manual when the folder holds
manuals. See [Publish Texinfo manuals](guides/site.md#publish-texinfo-manuals).

### Local site inputs

`site.inputs` optionally names a local module relative to `rootDir`, such as
`utils/site-inputs.mjs`. Use a plain relative path without dot segments,
backslashes or symlinks. Its default export is a function taking `{config}`,
the immutable effective configuration after root and URL overrides. The function
may return a promise and must return `{navigation, files}`:

```js
export default async function ({ config }) {
  const navigation = [{ name: "Home", url: new URL("/", config.homepage).href }];
  return { navigation, files: { "nav.json": JSON.stringify(navigation) + "\n" } };
}
```

The navigation uses the existing `{name, url, children?}` shape. A provider
supplies selected URLs itself; the example reads the effective homepage instead
of deriving hosts. A root website can compare its committed canonical navigation
against its canonical roster before returning selected-origin navigation. A
thrown drift finding stops the build before output is replaced. Without this
key the builder continues to require the navigation cache from `deps fetch`.

`files` maps relative output paths to UTF-8 strings. Paths use plain ASCII
letters, numbers, dots, underscores and hyphens within segments, with each
segment beginning with a letter or number. Absolute paths, dot segments,
symlinks, case collisions and file/directory collisions are refused. A provider
cannot claim HTML, theme/static assets, fonts, search/tag trees, the `texi` tree, page paths,
feeds, sitemap files, robots or deployment headers. All files are validated
before output replacement, then written inside the package site's output after
the renderer clears it. Their paths are included in `written.files`.
This prepares build inputs and text artifacts; it is not a shell command or a
publication hook.

### What the site build reads

`package-build site build` composes the site's settings from sources the
repository already states, a few constants of the organisation, and the
navigation `deps fetch` cached. Every value has one source, and that source is
where it is edited:

| Setting              | Derived from                                                                                                                                                                                                 |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| base URL             | Effective `homepage` from `siteBuildConfig`; authored `package.json` `homepage` first passes `checkHomepage`                                                                                                 |
| title                | `site.title` when declared, otherwise `packageBuild.manifest.title`                                                                                                                                          |
| `params.description` | `site.description`, which is required                                                                                                                                                                        |
| `params.author`      | the first entry of `authors`, its `name`; absent when `authors` is empty                                                                                                                                     |
| `params.cdnBaseURL`  | `site.assets`, which is required                                                                                                                                                                             |
| `params.brand`       | the organisation's brand links — `logo`, `licenseURL`, `discordURL` — in `engine/site-config.mjs`                                                                                                            |
| `params.notfound`    | `site.notfound`; absent when undeclared                                                                                                                                                                      |
| `params.scriptFonts` | the installed script fonts' stylesheet, present only when the package delivers fonts                                                                                                                         |
| menu                 | the navigation `package-build deps fetch` caches from `https://www.heroiclands.org/nav.json`, with canonical owned URLs projected onto the effective homepage origin, a dropdown's entries as its `children` |

The site build reads the navigation from the cache only. A cold cache is an
error naming the command that fills it:

> `the site navigation has not been fetched. Run `package-build deps fetch` first.`

The site needs a title from `site.title` or the package manifest:

> ``package-build config: declare `site.title` or `packageBuild.manifest.title` for the site's title.``

`params.description` reads from `site.description` the same way, and fails
the same way when it is absent:

> ``package-build config: `site.description` is not declared, and the site's `<meta name="description">` reads from it.``

`params.cdnBaseURL` reads the effective `site.assets` chosen by the build
resolver, and the theme resolves every relative asset against it. Direct
`siteSettings` callers must supply that effective asset host.

Nothing else is configurable. A site is its homepage and its pages: the
homepage is the package root and every note is a page. A tag is a field a
content table filters on; a note's `tags:` reach its page and nothing else
unless `site.tags` writes a page for each.

### `pdf`

**Type:** object · **Optional** · default `null` (no book is built).

The content tree published as books — each a **selection**, not a rendering of
everything. `pdf.books` lists the books, one entry per PDF; each book's tree
says which notes that volume carries and in what order, and is parsed by
`engine/pdf-toc.mjs`'s `parseDocumentTree` when the book is built. Whether any
book is built at all is determined by the authored content tree: a tree
containing only a homepage has no content pages for a book.

Each selected place with a border or route receives a dedicated full-page
vector itinerary after its entry. A selected map note prints each of its
exported Scene's level backgrounds on its own page. The npm-installed Graphviz
runtime draws itineraries.

A package with one book declares a list of one:

```yaml
pdf:
  out: build/pdf
  books:
    - id: core
      title: The Hârn Ensemble
      document: book.yaml
      out: harnensemble
```

Two books, one tree kept in a file and one written inline, sharing their faces
and the copyright and licence statements:

```yaml
pdf:
  out: build/pdf
  fonts:
    serif: Libertinus Serif
  copyright: © 2026 Tom Rodriguez
  license: |
    Text is licensed under CC BY-SA 4.0.
    Code is licensed under GPL-3.0-or-later.
  books:
    - id: core
      title: The World of Thalorna
      abbreviation: Thal.
      subtitle: A Song of Heroic Lands Sourcebook
      coverImage: assets/images/covers/core.webp
      document: book.yaml
      out: thalorna
    - id: vedyara
      title: Vedyara
      subtitle: A Gazetteer of Thalorna
      front:
        - assets/book/vedyara-preface.md
      contents:
        - sectionName: Vedyara
          contents:
            - filter: "type = 'place' AND data.culture = 'thalorna-note-lore-vedyariclt'"
```

`package-build pdf` builds both: `build/pdf/thalorna-<version>.pdf` and
`build/pdf/thalorna-vedyara-<version>.pdf`. `--book vedyara` builds the second
alone.

The keys of `pdf` itself are shared by every book:

| Key                | Type                          | Required | Default                |
| ------------------ | ----------------------------- | -------- | ---------------------- |
| `pdf.books`        | list of books                 | yes      | —                      |
| `pdf.out`          | string (directory)            | no       | `""` — `build/dist`    |
| `pdf.fonts`        | object                        | no       | all empty              |
| `pdf.iconFonts`    | object (family → font file)   | no       | `{}`                   |
| `pdf.binary`       | string                        | no       | `""` — found on `PATH` |
| `pdf.unprinted`    | string (`WHERE` clause)       | no       | `""`                   |
| `pdf.coverage`     | `warning` \| `error` \| `off` | no       | `warning`              |
| `pdf.indexSeeAlso` | boolean                       | no       | `false`                |
| `pdf.indexHeads`   | string[]                      | no       | `[]` — none inverted   |
| `pdf.copyright`    | string (one line)             | no       | `""`                   |
| `pdf.license`      | string (one or more lines)    | no       | `""`                   |

- `pdf.out` is the **directory** every book is written into; `package-build pdf
--out` overrides it.
- `pdf.unprinted` is a `WHERE` clause over `notes` naming the notes that belong
  in no book, such as `"type IN ('folder', 'homepage')"`. Coverage skips them.
  A clause that does not run is an error at `pdf.unprinted`, and coverage is
  not reported for that run.
- `pdf.coverage` says how a printable note that no book selects is reported:
  `warning` (the default), `error`, or `off` to say nothing. A printable note
  is a note that is neither a stub nor tagged `gm`, and that `pdf.unprinted`
  does not name. Each finding sits at the note's `type:` line:

  > ``assets/content/Guides/Fieldcraft.md:2:1: warning: no book selects this note; add it to a book's query or to `pdf.unprinted```

  Coverage is computed over every book in `pdf.books`, including when
  `package-build pdf --book` builds only one.

- `pdf.indexSeeAlso` adds a line to a book's index for each note that another
  book prints and this book mentions in authored prose, written
  `Name: _Book title_, p. N` (or `Name: Aelw. p307` when that book declares an
  `abbreviation`) with the page the note's entry starts on in its
  home book. It is `false` by default, and the index then lists only the notes
  the book is home to. See [The index](guides/book.md#the-index).
- `pdf.indexHeads` lists leading words that open many names, such as
  `Kingdom of ` or `Ritual:`. Each is matched literally against the start of
  a note's `name.full`, so a head that ends in a space includes it. A note
  whose name opens with one is also filed in the index under the rest of its
  name, followed by the head without its trailing space or colon: `Kingdom of
Targud` is also listed as `Targud, Kingdom of`, with the same pages as the
  note's own entry. Where several heads match, the longest applies. A blank
  entry, or a value that is not a list of strings, is an error at the offending
  key. See [The index](guides/book.md#the-index).
- A note several books select prints in each of them. Its **home book** is the
  first book in `pdf.books` that selects it; a note a book selects twice is
  still one book's, and prints at each position. After the books are built the
  command prints, per book, its entries, its distinct notes and how many of
  those carry no `data.culture`, then the totals, then one line per note
  several books select, naming its home.
- `pdf.copyright` is the copyright statement, one line, such as
  `© 2026 Tom Rodriguez`. `pdf.license` is the licence statement and may run to
  several lines, such as a Creative Commons notice or a trademark notice the
  material's terms require. Every book carries the same two; neither has a
  per-book form, and neither do the [`authors`](#authors), which every book
  lists.

Each entry of `pdf.books` is one PDF:

| Key                        | Type                      | Required       | Default                   |
| -------------------------- | ------------------------- | -------------- | ------------------------- |
| `pdf.books[].id`           | string                    | yes            | —                         |
| `pdf.books[].title`        | string                    | yes            | —                         |
| `pdf.books[].abbreviation` | string                    | no             | `""` — the title names it |
| `pdf.books[].subtitle`     | string                    | no             | `""`                      |
| `pdf.books[].coverImage`   | string (path)             | no             | `""` — no cover           |
| `pdf.books[].front`        | string[] (markdown files) | no             | `[]`                      |
| `pdf.books[].gmCompanion`  | boolean                   | no             | `false`                   |
| `pdf.books[].out`          | string (file stem)        | no             | `<contentPackage>-<id>`   |
| `pdf.books[].contents`     | list (the tree, inline)   | one of the two | —                         |
| `pdf.books[].document`     | string (path to the tree) | one of the two | —                         |

- `id` is lowercase letters, digits and hyphens, starting with a letter or
  digit. It is what `--book <id>` names and the tail of the default file stem.
  Each `id` is used once.
- `gmCompanion: true` builds a separate Game Master companion containing the
  GM-tagged notes selected by the book's tree. Its filename adds `_gm` before
  `.pdf`. Empty sections are omitted, and no companion is written when no GM
  notes are selected. The companion has its own contents, index and page numbers.
- `abbreviation` is a short name for the book, such as `Aelw.`. It is used only
  where another book refers to this one: a reference to a note this book
  prints reads `Name (Aelw. p307)`, with a non-breaking space between the
  abbreviation and the page, and the other book's index, when
  `pdf.indexSeeAlso` is on, lists the note as `Name: Aelw. p307`. A book
  with no abbreviation is named by its full title in italics, `Name (_Book
title_, p. 307)`. A link the text closes a bracket on takes the reference
  inside that bracket after a comma, so `(see The Crossing)` prints
  `(see The Crossing, Thal. p524)` rather than nesting brackets. Each abbreviation is used once, since a reader could not
  tell which book to open from one shared by two.
- `contents` is the tree written inline — the same `sectionName` /
  `contents` / `filter` / `file` shape a tree file holds under its own
  `contents:` key — and `document` names the file holding it. A book declares
  exactly one of the two. A finding about an inline tree names
  `package-build.config.yaml` at the line of the offending key.
- `out` is the book's **file stem**: the PDF is `<out>-<version>.pdf` (or
  `<out>.pdf` with no version) inside `pdf.out`. It is one path segment —
  letters, digits, `.`, `_` and `-`. Two books resolving to one stem, whether
  declared or defaulted, are refused, since the second would overwrite the
  first. A package with one book keeps the file name `<package>-<version>.pdf`
  by declaring `out: <package>`.
- `coverImage` names the picture that opens the book as page 1: it fills the
  page, cropped to fit, with the title and subtitle centred in white over a
  translucent dark band across the upper third. The cover carries no footer or
  page number. A book without `coverImage` opens on its title page, which
  lists the title, subtitle and version, then the [`authors`](#authors) one
  per line as `Name` or `Name, Role`, and sets `pdf.copyright` and
  `pdf.license` at its foot.
- A section whose queries select no note is left out of the book without a
  finding. A book whose queries select no note at all is an error at its `id`
  and is not built:

  > ``package-build.config.yaml:9:15: error: book `sinale` selects no note``

- `coverImage`, `document` and each `front` file resolve against the directory
  the configuration sits in. Whether each exists is checked when the book is
  built — by `package-build pdf`, by a release, and by `package-build init
--check` — and never when the configuration loads, so `lint`, `site` and
  every other command run without a cover held outside the tree. A missing
  file is an error at its key, and that book is not built:

  > ``package-build.config.yaml:14:11: error: book `core`: the cover image `assets/images/covers/core.webp` does not exist, so the book is not built``

Every refusal names its key, and a YAML configuration's refusal starts with the
file, line and column the key is written at:

> ``package-build config: `pdf.books` is required — list the books this package publishes, one entry each.``

> ``package-build config: `pdf.books` must be a non-empty list of books.``

> ``package-build config: `pdf.books[1].id` is `core`, which names a book more than once.``

> ``package-build config: `pdf.books[0].id` is `Core Book`, which is not lowercase letters, digits and hyphens starting with a letter or digit (^[a-z0-9][a-z0-9-]*$) — it is written as `--book <id>` and ends the book's default file name.``

> ``package-build config: `pdf.books[0].title` must be a non-empty string.``

> ``package-build config: `pdf.books[0].abbreviation` must be a non-empty string.``

> ``package-build config: `pdf.books[1].abbreviation` is `Thal.`, which books `core` and `vedyara` both declare — a reader could not tell which book to open.``

> ``package-build config: `pdf.books[0]` must declare exactly one of `contents` and `document` — the tree written inline, or the file holding it.``

> ``package-build config: `pdf.books[0].out` is `dist/core`, which is not a file stem — letters, digits, `.`, `_` and `-`, with no directory; the directory is `pdf.out`.``

> ``package-build config: `pdf.books[1].out` gives the file stem `same`, which `pdf.books[0]` already uses — the second book would overwrite the first.``

> ``package-build config: `pdf.books[0].front` must be a list of markdown files.``

> ``package-build config: `pdf.books[0].<key>` is not a recognized option (expected one of: id, title, abbreviation, subtitle, coverImage, front, out, contents, document).``

> ``package-build config: `pdf.coverage` must be one of: warning, error, off.``

> ``package-build config: `pdf.copyright` must be one line — the licence statement is the one that runs on.``

> ``package-build config: `pdf` must be a mapping.``

`pdf.fonts` names font **families**, not files — the renderer asks the font
stack for a family by name:

| Key (under `pdf.fonts`) | Type          | Required | Default                                                   |
| ----------------------- | ------------- | -------- | --------------------------------------------------------- |
| `pdf.fonts.serif`       | string        | no       | `""` — the book is set in `Libertinus Serif`              |
| `pdf.fonts.sans`        | string        | no       | `""` — its headings in `Libertinus Sans`                  |
| `pdf.fonts.mono`        | string        | no       | `""` — its raw and code spans in `DejaVu Sans Mono`       |
| `pdf.fonts.path`        | string (path) | no       | `""` — faces of your own, searched as well as the shipped |

Each role falls back to a face that resolves on a machine carrying none of them:
the toolchain ships the sans and the compiler embeds the other two. The compile
searches the shipped directory, and `pdf.fonts.path` when one is given, and
nothing the machine has installed — so a face named here has to come from one of
those two places, and a name nothing resolves is reported rather than set in the
fallback. Shipped alongside the sans, and available to a package that names it,
is `Libertinus Mono`.

> ``package-build config: `pdf.fonts` must be a mapping.``

> ``package-build config: `pdf.fonts.<key>` is not a recognized option (expected one of: serif, sans, mono, path).``

`pdf.iconFonts` maps an icon family to the **font file** carrying its
glyphs — a file rather than a codepoint, since the font's own tables are
the only trustworthy source of which glyph a name resolves to:

> ``package-build config: `pdf.iconFonts` must be a mapping of icon family to font file.``

`pdf.binary` names the Typst binary when it is not simply `typst` on
`PATH` — bundling a native compiler would put a platform-specific artefact
in the dependency tree of every repository, most of which do not build
books.

Any other key on `pdf` is refused:

> ``package-build config: `pdf.<key>` is not a recognized option (expected one of: books, out, fonts, iconFonts, binary, unprinted, coverage, copyright, license).``

A book's own keys — `title`, `subtitle`, `document` and `front` — are refused
on `pdf` itself by this message, at the key's own line.

### `compatibility`

**Type:** object · **Required for Foundry packages**. Refused in a
`documentation` package, which installs into no Foundry data directory and so
has no Foundry core range to support:

> ``package-build config: `compatibility` is refused in a `documentation` package, which installs into no Foundry data directory, so there is no Foundry core range to support.``

The **Foundry core** version range this package supports — not to be
confused with `relationships.systems[].compatibility` or
`systems.<id>.compatibility`, which are a _game system's_ range. Same key
name, different subject. `compatibility.minimum` is stamped into every
compiled document as `_stats.coreVersion`, so a document never claims to
predate the migrations that would rewrite it; `compatibility.verified`
names the newest build the full suite has actually passed, never an
aspiration.

```yaml
compatibility: { minimum: "14.359", verified: "14.364" }
```

| Key                      | Type   | Required                 | Default |
| ------------------------ | ------ | ------------------------ | ------- |
| `compatibility.minimum`  | string | yes for Foundry packages | —       |
| `compatibility.verified` | string | no                       | none    |

> ``package-build config: `compatibility` must be a mapping.``

> ``package-build config: `compatibility.minimum` must be a non-empty string.``

> ``package-build config: `compatibility.minimum` is required for a Foundry package.``

> ``package-build config: `compatibility.<key>` is not a recognized option (expected one of: minimum, verified).``

The optional Foundry-core `compatibility.verified` above is separate from a
dependency's `relationships.<kind>[].compatibility.verified`, which pins a
floating dependency release for `deps fetch`.

`compatibility` belongs to every `systems` or `modules` package, including a
module that ships only assets. A `documentation` package declares none because
it installs no Foundry package and stamps no documents.

### `relationships`

**Type:** object · **Optional** · default `{}`. Refused in a `documentation`
package, which is not a Foundry package and so stands in no relationship to
one:

> ``package-build config: `relationships` is refused in a `documentation` package, which is not a Foundry package, so it stands in no relationship to one.``

What this package declares about other packages, in Foundry's own shape.
Passed through to the shipped manifest, and read here for one derivation: a
module's `_stats.systemVersion` can come from the `verified` field of the
system relationship it declares — see [`stats.systemVersion`](#statssystemversion).

| Key                        | Type  | Required |
| -------------------------- | ----- | -------- |
| `relationships.systems`    | array | no       |
| `relationships.requires`   | array | no       |
| `relationships.recommends` | array | no       |
| `relationships.conflicts`  | array | no       |

> ``package-build config: `relationships` must be a mapping.``

> ``package-build config: `relationships.<kind>` must be a list.``

> ``package-build config: `relationships.<kind>` is not a recognized option (expected one of: systems, requires, recommends, conflicts).``

Each entry, in any of the four lists:

| Key (under `relationships.<kind>[]`)     | Type                            | Required | Default |
| ---------------------------------------- | ------------------------------- | -------- | ------- |
| `relationships.systems[].id`             | string                          | yes      | —       |
| `relationships.systems[].contentPackage` | string                          | no       | the id  |
| `relationships.systems[].type`           | string                          | no       | none    |
| `relationships.systems[].manifest`       | string                          | no       | none    |
| `relationships.systems[].buildManifest`  | URL                             | no       | none    |
| `relationships.systems[].compatibility`  | object, `{minimum?, verified?}` | no       | none    |
| `relationships.systems[].itemCatalog`    | boolean                         | no       | `false` |
| `relationships.systems[].contentIndex`   | boolean                         | no       | `true`  |

(the same keys apply under `requires[]`, `recommends[]` and
`conflicts[]`.)

> ``package-build config: `relationships.<kind>[<index>]` must be a mapping.``

> ``package-build config: `relationships.<kind>[<index>].id` must be a non-empty string.``

> ``package-build config: `relationships.<kind>[<index>].<key>` is not a recognized option (expected one of: id, contentPackage, type, manifest, buildManifest, compatibility, itemCatalog, contentIndex).``

`contentPackage` names what the other package's _content_ is called, where
that differs from its Foundry id. A note addresses a file by the content
package that owns it — `harnensemble/assets/images/map.webp` — and the Foundry id
(`harn-ensemble`) appears only in the install path that pathname resolves to.
Omit it where the two are the same word, which they are for every system:

> ``package-build config: `relationships.<kind>[<index>].contentPackage` must be a non-empty string.``

Remote content-index fetching requires a credential-free HTTPS release
manifest and an index advertised in that same release. The manifest is a
GitHub release URL, or a release URL on the forge that
`PACKAGE_BUILD_FORGE_URL` names. Set the relationship's
`compatibility.verified` when its manifest uses `releases/latest/download/`:

```yaml
relationships:
  requires:
    - id: example
      manifest: https://github.com/example/content/releases/latest/download/module.json
      compatibility: { verified: "1.2.3" }
```

An exact `releases/download/<tag>/` manifest URL needs no separate `verified`
value; when supplied, it must match the manifest's version. This requirement
also applies to dependencies reached transitively. Other public hosting
providers are unsupported for remote content indexes. Use a release on GitHub or the chosen forge, or
`package-build deps fetch --from <path>` with a locally built artifact. A
`contentIndex: false` relationship with no item catalogue requires no index
fetch.

The expected SHA-256 comes from the forge's metadata for the exact release
asset, and a GitHub asset without a digest stops the fetch. A Gitea release that
publishes no asset digest is trusted on first use over HTTPS: the checksum of
the first download is recorded in a pin receipt under the metadata cache's
`.pins` directory (`build/cache/metadata/.pins/` by default), one receipt per
forge, build mirror, dependency and declared manifest URL, so a fetch through
another forge or mirror never replaces it. A Gitea fetch writes the receipt at
its first successful use whatever the source of the checksum, a forge digest
included, so a forge that later drops its digest stays held to it. Every later
fetch of that identity must match the pin. It is refused, with the receipt's
path and the way out in the message, when the downloaded bytes (downloaded and
rejected), the advertised index URL or the version the manifest reports differ
from the pin, when the forge starts publishing a digest that differs from the
pin, and when the pin receipt itself is unreadable, empty, over 16 KiB, a
symbolic link or for another release; nothing is cached or recorded in that
case. Two fetches that race to their first use create the receipt exclusively,
and the loser is refused unless it saw the same bytes. Only a missing receipt
means that nothing is pinned. To accept a legitimately republished release,
delete the named pin receipt and fetch again; the new release is then trusted
on first use. The pin protects against a later change, not against a forge that
serves altered bytes at the first download. `package-build clean` removes the metadata cache
while it is under `build/`, which is the default, and removing `build/` or a
fresh checkout deletes every pin receipt too, so the next fetch is a first use;
a cache placed outside `build/` keeps its pins, and a CI job that does not
restore the metadata cache never has a pin. A dependency id,
`compatibility.verified`, the version a manifest reports, each Item pack name,
the `_id` of each document in an Item pack and a local index file name each become part of a cache path, so each must be
one plain token: letters, digits, `.`, `+`, `_` and `-`, starting with a letter
or digit, with no `..`. Anything else is refused naming the dependency and the
manifest or local artifact it came from, on GitHub as on a Gitea forge. A version written as an unquoted
number is refused with a note to quote it, and a manifest pack path that
resolves outside the unpacked archive, symbolic links included, is refused. Extracted documents are named from their
checked `_id` and a sanitized name, never from a key inside the pack.
The recorded checksum is
reused without any network request only when its dependency, version, public
manifest, forge, index URL and mirror match, the stored manifest matches its
recorded checksum, and the materialized index's bytes verify. Otherwise
`deps fetch` reads the manifest and makes one release lookup per dependency,
revalidated with the stored entity tag when the forge returned one.
The shared downloaded bytes are also verified before use; a corrupt shared entry
requires another download. Compilation reads the prepared cache without network
access.

The forge is named by the `PACKAGE_BUILD_FORGE_URL` environment variable, never
by a configuration key, so a committed `package-build.config.yaml` builds the
same way for everyone. Unset or empty, the forge is GitHub. `https://github.com` and
`https://api.github.com` name GitHub; any other HTTPS origin must answer Gitea's unauthenticated
`GET /api/v1/version` (once per process, no token, no redirects) and is refused with
an error naming the variable otherwise. A host whose name contains `github`,
other than those two, is refused without a request. A Gitea forge's declared GitHub release URLs are read from the same
`/<owner>/<repo>/releases/download/<tag>/<file>` path on that origin. The value
is one HTTPS origin with no credentials, path, query or fragment; any other
value stops the fetch with an error naming the variable.

For authenticated API access, optionally set the token variable of the chosen
forge: `PACKAGE_BUILD_GITHUB_API_TOKEN` for GitHub, a GitHub-issued read-only
token, or `PACKAGE_BUILD_FORGE_TOKEN` for a Gitea forge, a Gitea access token
with read access to the dependency release. The GitHub token goes only to
`https://api.github.com`; API redirects are refused. The Gitea token also goes to
the manifest, archive and index downloads on the forge's own origin, with
redirects held to that origin; mirrors never receive it. It is distinct from
`PACKAGE_BUILD_FORGE_TOKEN_FILE`, which supplies the token of a private build
mirror and is used instead of it for a mirror download. `PACKAGE_BUILD_FORGE_TOKEN` must not be empty when set. Ambient
`GITHUB_TOKEN`, `GH_TOKEN` and `GITEA_TOKEN` values are not used for this
purpose. A rate-limit error names the forge and the token variable to set. Keep
tokens outside configuration and source control.

`buildManifest` names a mirrored copy of the pinned manifest for dependency
fetches. Set `manifest` to the public install URL and `compatibility.verified`
to the pinned version. The mirror must contain the unmodified manifest and its
archive and content index beside it. Their advertised URLs must name files beside
the public manifest. Both manifest URLs must use HTTP(S), without credentials,
query strings, fragments, or a trailing slash. The published Foundry relationship retains `manifest`.
Set `PACKAGE_BUILD_FORGE_TOKEN_FILE` to the path of a private file containing
one read-only forge token when the mirror requires authentication. The token is
sent only to configured mirrors and their same-origin redirects. Authenticated
mirrors require HTTPS; HTTP is allowed for loopback hosts.

> ``package-build config: `relationships.<kind>[<index>].buildManifest` needs a `manifest`.``

> ``package-build config: `relationships.<kind>[<index>].buildManifest` and `manifest` must be HTTP(S) URLs without credentials, query, or fragment.``

> ``package-build config: `relationships.<kind>[<index>].buildManifest` needs `compatibility.verified`.``

`itemCatalog` opts into extracting the named package's Item packs so the
actors pass can resolve embedded items this repository does not hold — off
by default, since depending on a package is not the same as needing its
item catalogue at build time. A relationship of any kind that declares it
also has its content index fetched and read, so the lint resolves the same
embedded-item addresses the compile does. A `model:` names a catalogue item
by the dependency's `contentPackage`, or by its `id` where the relationship
states no `contentPackage`. A module with the id `hl-commons` and the content
package `commons` is cited as `commons-sohl-weapongear-brdswd`. Each extracted
pack is read for the actors pass of the system the pack declares, so a module
that ships `items-sohl` and `items-hm3` supplies each system its own
documents. It requires a `manifest`:

> ``package-build config: `relationships.<kind>[<index>].itemCatalog` must be true or false.``

> ``package-build config: `relationships.<kind>[<index>].itemCatalog` needs a `manifest` naming the package to fetch.``

`contentIndex` and `itemCatalog` are the two edges a relationship may declare,
and a package may have either without the other. `itemCatalog` says a
dependency supplies _items_; `contentIndex`, `true` by default, says
`deps fetch` fetches its published note index and this tree may cite its
addresses by wikilink. Declaring `contentIndex: false` narrows the
relationship to the Foundry manifest only — a dependency Foundry installs but
this tree never cites — so `deps fetch` fetches nothing for it and a wikilink
into it fails, naming the key, rather than resolving against a stale
declaration or an index nobody fetched:

`deps fetch` also fetches the content index of each module a fetched package
requires, transitively, without a declaration of its own. Run
`package-build deps fetch` before compiling content that addresses a
declared dependency's notes or embeds its Items. Compilation reads the cached
index and Item catalogue for the declared version; it does not fetch them on
demand.

> ``package-build config: `relationships.<kind>[<index>].contentIndex` must be true or false.``

> ``package-build config: `relationships.<kind>[<index>].contentIndex` cannot be false together with `itemCatalog: true` — a catalogue is fetched from the same index.``

### `systems`

**Type:** object (`{id: spec}`) · **Optional** · default `{}`. Refused in a
`documentation` package, which compiles no documents and so ships content for
no game system:

> ``package-build config: `systems` is refused in a `documentation` package, which compiles no documents, so it ships content for no game system.``

The systems this package can stamp content against — **declaration only**,
not a restriction. Declaring a system here does not narrow which worlds can
load the package; only [`requiresSystem`](#requiressystem) does that. A
repository shipping content for two systems declares both here; a system
package needs no entry, since it is its own system by construction.

```yaml
systems:
  sohl:
    compatibility: { verified: "1.6.3" }
```

| Key (under `systems.<id>`)            | Type   | Required | Default |
| ------------------------------------- | ------ | -------- | ------- |
| `systems.<id>.manifest`               | string | no       | `null`  |
| `systems.<id>.compatibility`          | object | yes      | —       |
| `systems.<id>.compatibility.minimum`  | string | no       | `null`  |
| `systems.<id>.compatibility.verified` | string | yes      | —       |

`compatibility.verified` is required here — unlike the top-level
`compatibility` block, where `minimum` is the required half — because this
is the value a pack actually **stamps**; a declaration that cannot answer
"which version was this built against" is the gap `systems:` exists to
close.

> ``package-build config: `systems` must be a mapping of id to spec.``

> ``package-build config: `systems` declares an empty system id.``

> ``package-build config: `systems.<id>` must be a mapping.``

> ``package-build config: `systems.<id>.compatibility` must be a mapping.``

> ``package-build config: `systems.<id>.compatibility.verified` must be a non-empty string.``

> ``package-build config: `systems.<id>.<key>` is not a recognized option (expected one of: manifest, compatibility).``

> ``package-build config: `systems.<id>.compatibility.<key>` is not a recognized option (expected one of: minimum, verified).``

### `requiresSystem`

**Type:** string · **Optional** · default `null`. Refused in a
`documentation` package, which compiles no documents and so has no game
system to gate its packs on:

> ``package-build config: `requiresSystem` is refused in a `documentation` package, which compiles no documents, so there is no game system to gate its packs on.``

The one system this package refuses to load without — the **gate** half of
the systems split. Naming one here emits `relationships.systems` for it,
which Foundry's `supportsSystem` reads, making the package unavailable
under any other system. Omitted, no relationship is emitted and each pack
stamps whatever its own `system:` names.

It must name a system `systems:` actually declares. With no `systems:`
block at all:

> ``package-build config: `requiresSystem` names `sohl`, which `systems:` does not declare — the `systems:` block is empty or absent.``

With one, naming what it does declare instead:

> ``package-build config: `requiresSystem` names `<name>`, which `systems:` does not declare. Declared: <list>.``

> ``package-build config: `requiresSystem` must be a non-empty string.``

### `packageBuild`

Reserved for `@heroiclands/package-build`'s own packaging half — see
[The `packageBuild` section](#the-packagebuild-section) below for its full
key-by-key reference. `content-config.mjs` checks only that the value is a
mapping:

> ``package-build config: `packageBuild` must be a mapping — it is the section @heroiclands/package-build reads, and that package validates what is inside it.``

### `publish`

**Type:** object · **Optional** · default `{address: {prefix: ""}}`.

`publish.address` controls where content-page addresses mount inside the
package. The content tree determines which pages are published.

| Key                      | Type   | Required | Default        |
| ------------------------ | ------ | -------- | -------------- |
| `publish.address`        | object | no       | `{prefix: ""}` |
| `publish.address.prefix` | string | no       | `""`           |

> ``package-build config: `publish` must be an object.``

> ``package-build config: `publish.<key>` is not a recognized option (expected one of: address).``

Every HeroicLands package publishes an authored homepage at
`https://www.heroiclands.org/<contentPackage>/`. Each other publishable note in
the content tree supplies a content page. `publishesContentPages(config)`,
exported from `content-config.mjs`, checks that tree for notes beyond the
homepage. Site, PDF, index, and Foundry address emission use this same answer.
Remove `publish.site` from package configurations:

> ``package-build config: `publish.site` is not configured; publishing follows the authored content tree.``

`publish.address.prefix` is where the content tree mounts _inside the
package_ — `"kb/"` for a repository whose knowledgebase is one surface
among several, `""` for one whose site is nothing but its content. It must
end in a slash when set (a missing one would silently fuse the prefix to
the first section) and must not begin with one (which would make the
recorded address package-absolute):

The site build mounts the content tree at this prefix. Published note
addresses and content-index paths stay relative to the package root; the
manifest's package homepage also stays at that root. A page staged under
`kb/` can therefore publish at `/<contentPackage>/<type>-<shortcode>/`.

> ``package-build config: `publish.address` must be an object.``

> ``package-build config: `publish.address.prefix` must end in a slash when it is set.``

> ``package-build config: `publish.address.prefix` must not begin with a slash.``

Any other key under `publish.address` is refused:

> ``package-build config: `publish.address.<key>` is not a recognized option (expected one of: prefix).``

---

### `sql`

**Type:** object · **Optional** · default `{memoryLimit: "2 GB"}`.

`sql` holds the settings of the SQL engine that answers `sql` directives and
the PDF books' filters.

| Key               | Type                   | Required | Default  |
| ----------------- | ---------------------- | -------- | -------- |
| `sql.memoryLimit` | string (a DuckDB size) | no       | `"2 GB"` |

`sql.memoryLimit` is the memory the engine holds before it spills to disk or
refuses a query. It is a number followed by a unit: `KB`, `MB`, `GB`, `TB`,
`KiB`, `MiB`, `GiB` or `TiB`; `KB` means 1000 bytes and `KiB` means 1024.
It must be at least 1 MB and below 2^64 bytes. A package whose notes make a
relation larger than the default raises it, within the memory of the machine that
builds it:

```yaml
sql:
  memoryLimit: 6 GB
```

A value that is not a size, or is outside that range, is refused:

> ``package-build config: `sql.memoryLimit` must be a size such as `2 GB` or `512 MiB`: a number followed by KB, MB, GB, TB, KiB, MiB, GiB or TiB.``

> ``package-build config: `sql.memoryLimit` must be at least 1 MB.``

> ``package-build config: `sql.memoryLimit` must be below 2^64 bytes.``

Any other key under `sql` is refused:

> ``package-build config: `sql.<key>` is not a recognized option (expected one of: memoryLimit).``

---

### Diagnostic exceptions

The top-level `exceptions` list contains one mapping for each rule and address
pattern, and it is the only way to waive a diagnostic. Each mapping has exactly
three nonempty fields: `rule`, `address`, and `reason`. The rule is a published
diagnostic code. For most rules the address is a typed note address or an
address pattern that matches the end of a note's canonical address, as
[Addresses](#addresses) describes; `*` matches any sequence of characters
within that end. A pattern of `*` covers notes throughout the package. The
rules of the command documentation and localization checks select an npm
script, a repository file, a localization key or template text instead.

```yaml
exceptions:
  - rule: settlement.urban-share
    address: affiliation-towncouncil
    reason: The territory consists of its seat and the seat's districts.
  - rule: settlement.notes
    address: place-north*
    reason: The notes are recorded in the regional gazetteer.
```

The [exceptions guide](guides/diagnostic-exceptions.md) walks through writing
entries, reading rule codes and the audit findings, and declaring guards.

An exception for `settlement.urban-share` does not suppress a separate
`settlement.territorial-ceiling` finding on the same polity. Each exception
names the particular rule whose finding it covers.

Some rules cannot be waived: the rules that keep a secret out of published
output, such as `see-also.address-secret` and `content.secret-heading-no-page`,
or keep incomplete output from publishing, the rules that check the
exceptions themselves, and the rules raised only while loading the
configuration or by commands outside the content stages and the repository
checks. The [rule reference](reference/diagnostic-rules.md)
marks them `no` under Waivable. An exception that names one is refused while the
configuration loads with `config.exception-unwaivable`, and no exception
suppresses their findings.

| Key                    | Type   | Required | Meaning                                                  |
| ---------------------- | ------ | -------- | -------------------------------------------------------- |
| `exceptions[].rule`    | string | yes      | The registered rule code whose finding the entry covers. |
| `exceptions[].address` | string | yes      | The pattern that selects what the rule is waived for.    |
| `exceptions[].reason`  | string | yes      | Why the rule does not apply to what the address selects. |

#### Addresses

An exception's `address` is a pattern of one to four hyphen-separated segments
of lowercase letters, digits and `*`. It is matched against the final segments
of a note's canonical address, `<package>-<system>-<type>-<name>`, in this
package. `place-khazarturn` matches the note
`thalorna-note-place-khazarturn`, `place-*rgn` matches every place note whose
name ends in `rgn`, and `*` matches every note. A note in another package never
matches. Every check that consults the exceptions, package-build's stages and a
guard alike, identifies a note by its canonical address.

The rules of three repository checks have a subject that is not a note, and
their address names that subject. The [rule reference](reference/diagnostic-rules.md)
gives each rule's subject in its Address column:

| Subject          | Rules                                                      | Checked by       | Address                                        |
| ---------------- | ---------------------------------------------------------- | ---------------- | ---------------------------------------------- |
| npm script       | `commands.script-undeclared`, `commands.script-unresolved` | `docs commands`  | The script's name in `package.json`.           |
| repository file  | `commands.program-*`                                       | `docs commands`  | The file's path from the repository root.      |
| localization key | `coverage.key-unreferenced`                                | `lang coverage`  | The key in the primary localization file.      |
| template text    | `lang.hardcoded-text`                                      | `lang hardcoded` | The literal, with its whitespace run together. |

Such an address is matched against the whole subject, and `*` matches any run
of characters, the separators included: `release:*` matches every script whose
name begins with `release:`, and `SOHL.Gear.Action.*` matches every key under
`SOHL.Gear.Action`. A note address is matched from its end because its package
segment is implied; a script, a file path, a key and a literal carry no implied
prefix, so the whole of each is compared. A file path uses `/`, does not begin
with `/`, and has no empty, `.` or `..` segment; a script name and a key have no
whitespace; template text has single spaces and no leading or trailing space.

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

#### Auditing and the run summary

Every rule in the [rule reference](reference/diagnostic-rules.md) has owner
stages: the stages whose complete runs together raise every finding of the rule
that an exception can suppress. The stages that consult exceptions are `index`
(reading the content tree and preparing the published bodies), `sql` (the `sql`
tables), `lint`, `links`, `compile`, `site` (`site build`), `preview`
(`site serve`), `pdf`, `docs-commands` (`docs commands`), `lang-coverage`
(`lang coverage`) and `lang-hardcoded` (`lang hardcoded`), and each guard is the
only owner of its own rules.
`configuration` and `tooling` own the rules raised while loading the
configuration and by the other commands outside the content stages; no exception
suppresses a finding of theirs. A rule owned only by these two stages is marked
`no` under Waivable, and an exception that names it is refused at load with
`config.exception-unwaivable`.

A command audits an exception when every owner stage of its rule ran over the
whole content tree, or for a repository check over the whole repository, in that
command. It reports `config.exception-unmatched` for an audited entry whose
address matches no subject of its rule: no note, or for a repository check's
rule no npm script, repository file, localization key or template text. It
reports
`config.exception-unused` for an audited entry that suppressed nothing. An
entry whose rule has an owner stage that did not run is neither reported nor
dropped: the command still applies it, and a command that runs all of its
owners audits it.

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

A full `content run index lint links compile` or `content build` therefore
audits every entry whose rule package-build owns, except the rules owned by
`site`, `preview` or `pdf`, which only `site build` or `pdf` audits, the rules
of the repository checks, which only their own command audits, and the rules of
a guard, which only that guard audits. An audit finding is a warning,
positioned on the entry's `address` in `package-build.config.yaml`. A warning
does not fail the command:

```text
package-build.config.yaml:3:5: warning: exception "affiliation-towncouncil" matches no note [config.exception-unmatched]
package-build.config.yaml:6:5: warning: unused exception for settlement.notes at "place-north*" [config.exception-unused]
```

A stage does not finish when the command stops early. `lint` does not finish
under `--no-references`, `lint`, `links` and `content-index` do not finish when
given a `root`, `compile` does not finish when `--pack` selects one pack, and
`pdf` does not finish when it builds one `--book` or runs with `--no-compile`.
`docs-commands` does not finish when the repository root or its `package.json`
cannot be read, and `lang-coverage` does not finish when the primary
localization file is not valid JSON.

Every command that consults the exceptions ends with a summary of their use: one
line per entry, in the order of the `exceptions` list, then the total. The
format is fixed:

```text
Exception <rule> at <address> suppressed <count> finding(s).
Exceptions suppressed <total> finding(s) in total.
```

For example:

```text
Exception settlement.urban-share at affiliation-towncouncil suppressed 1 finding(s).
Exception settlement.notes at place-north* suppressed 0 finding(s).
Exceptions suppressed 1 finding(s) in total.
```

A count includes each finding a stage suppressed, so a finding that two stages
of one command raise counts twice.

#### Guards

A guard is a check that runs outside package-build, such as an outline,
coverage, spelling or glossary test, and honors the same `exceptions` section.
Each guard owns the rule codes it reports, and only it can suppress a finding of
those rules or audit their exceptions. Two guards are built in: `outline` owns
the `outline.*` codes and `coverage` owns the `coverage.*` codes in the
[rule reference](reference/diagnostic-rules.md).

The top-level `guards` mapping declares the rules of any other guard, and new
rules for `outline` or `coverage`. Each key is a guard name and each value is a
list of the rules that guard owns, each with exactly a `code` and a
`description`:

```yaml
guards:
  spelling:
    - code: spelling.unknown-word
      description: A word appears in the spelling word list.
  coverage:
    - code: coverage.smithy
      description: A settlement has a smithy.

exceptions:
  - rule: spelling.unknown-word
    address: lore-khazarturnchronicle
    reason: The chronicle quotes the period spelling.
```

A guard name uses lowercase letters, digits and hyphens, and cannot be a stage
or the coordinated content command: `index`, `sql`, `lint`, `links`, `compile`,
`site`, `preview`, `pdf`, `docs-commands`, `lang-coverage`, `lang-hardcoded`,
`configuration`, `tooling` or `content`. A code
is a dotted rule code that no package-build rule and no other guard declares.
An exception may name a package-build rule or a declared guard rule; any other
rule is refused with `config.exception-unknown-rule`.

A guard uses `createExceptionGuard` from
`@heroiclands/package-build/engine/exception-run`, described in
[the API reference](api.md#engineexception-run). It registers the canonical
address of every note it inspects, asks `suppress({rule, address})` before
reporting each finding, and awaits `finish()`.

**Run on its own**, for example `node scripts/spelling.mjs`, a guard audits
the exceptions for the rules it owns: `finish()` returns
`config.exception-unmatched` for an entry whose address matches none of the
notes the guard registered, and `config.exception-unused` for an entry that
suppressed nothing. Entries for other rules are not audited.

**Run with the content stages**, the guard joins the complete audit:

```bash
package-build content run index lint links compile --guard spelling=scripts/spelling.mjs
package-build content build --calendaria-version 1.4.2 --guard outline=scripts/outline.mjs --guard coverage=scripts/coverage.mjs
```

Each `--guard <name>=<module>` runs the module as guard `<name>` in its own
process. The content command and every guard run one after another, and once
all of them finish, the run prints the summary and audits every entry whose
owner stages all ran. An exception for the rule of a guard that is not given
is applied by nothing and audited by nothing in that run.

The same coordination is available from code through `runCoordinatedExceptions`.
The caller supplies the loaded `contentPackage` and `exceptions`, the
configuration's guard rules (`configuredGuardRules(config)`), the consumer
working directory, and the guard modules, and receives the combined counts,
audit findings and exit code. A missing or invalid participant result,
including a finding from a guard that does not own its rule, makes the
coordinator fail.

The `content` option selects `{kind: "run"}` for the complete multi-target
command, or `{kind: "build", calendariaVersion: "1.4.2"}` for the content
build, including calendar and asset staging. The default is the multi-target
command. The build option also accepts `sqlTimings` (a boolean) and
`sqlTimingsFile` (a path under `build/`) for the same SQL timing report as the
corresponding command-line options. A content stage that aborts without finishing does not contribute an
audit result; ordinary reported findings do not prevent a completed stage from
contributing its result.

> ``package-build config: `exceptions` must be a list.``

> ``package-build config: `exceptions[<index>]` must be a mapping.``

> ``package-build config: `exceptions[<index>].scope` is not a recognized option (expected one of: rule, address, reason).``

> ``package-build config: `exceptions[<index>].rule` must be a non-empty string.``

> ``package-build config: `exceptions[<index>].address` must be a note address pattern.``

> ``package-build config: `exceptions[<index>].address` must be an npm script name pattern.``

> ``package-build config: `exceptions[<index>].address` must be a repository-relative file path pattern.``

> ``package-build config: `exceptions[<index>].address` must be a localization key pattern.``

> ``package-build config: `exceptions[<index>].address` must be template text with single spaces and no surrounding space.``

Each of these is reported as `config.exception-address`; which one applies
depends on the subject of the entry's rule.

> ``package-build config: `exceptions[<index>].address` must be a non-empty string.``

> ``package-build config: `exceptions[<index>].reason` must be a non-empty string.``

> ``package-build config: `exceptions[<index>].rule` must be a dotted rule code.``

> ``package-build config: `exceptions[<index>].rule` names unknown rule <rule>.``

> ``package-build config: `exceptions[<index>].rule` names <rule>, which no exception can waive.``

> ``package-build config: `exceptions[<index>].rule` urban-share is not allowed in complete mode.``

The last is reported when `packageBuild.settlementPopulation.mode` is
`complete`, which has no urban-share check for a `settlement.urban-share`
exception to waive.

> ``package-build config: `guards` must be a mapping of guard names to rule lists.``

> ``package-build config: `guards.<name>` must be named with lowercase letters, digits and hyphens.``

> ``package-build config: `guards.<name>` names a content stage (reserved: index, sql, lint, links, compile, site, preview, pdf, docs-commands, lang-coverage, lang-hardcoded, configuration, tooling, content).``

> ``package-build config: `guards.<name>` must be a non-empty list of rules.``

> ``package-build config: `guards.<name>[<index>]` must be a mapping.``

> ``package-build config: `guards.<name>[<index>].code` must be a dotted rule code.``

> ``package-build config: `guards.<name>[<index>].code` is a package-build rule (<code>).``

> ``package-build config: `guards.<name>[<index>].code` is declared by more than one guard (<code>).``

---

### `romandon`

**Type:** object · **Optional** · default `{face: Andika, sizes: {Lora: 1, Libertinus Serif: 0.9, Noto Serif: 1.05}}`.

`romandon` states the face for a package's Rómandon text: the names, coined
words and words of the setting's tongues that its body text writes in the roman
alphabet, and that a reader reads by the spelling guide's rules rather than as
English. Which text that is, and the `rmn` class it carries, is described in
[Rómandon text](guides/romandon.md). A `.name` span selects the face unless it
states `lang=en`; ordinary language spans select only languages declared by the
package.

The package's fonts are the zip pinned under [`fonts`](#fonts).
The face is applied where the package's fonts
register it as a text face, as they register Andika, and the package's notes
have at least one run the target selects by the Rómandon rule (see
[when the face ships](guides/romandon.md#when-the-face-ships)): the site and the Foundry
module then carry the face's WOFF2 files and its licence, and their fonts
stylesheet ends with a rule for the `rmn` class; the book's `book-romandon`
hook sets the face, and the compiler finds its TrueType files in the fonts.
See [The face](guides/romandon.md#the-face) for the rule each target
writes.

| Key              | Type                                    | Required | Default                                              |
| ---------------- | --------------------------------------- | -------- | ---------------------------------------------------- |
| `romandon.face`  | string (a font family)                  | no       | `Andika`                                             |
| `romandon.sizes` | object (body font family → size factor) | no       | `{Lora: 1, Libertinus Serif: 0.9, Noto Serif: 1.05}` |

`romandon.face` is a family name, as `pdf.fonts.serif` is. `romandon.sizes`
states the size for the face beside each body face, as a factor of the body
text's size, so that the two faces' lowercase letters stand the same height:
Andika matches Lora at its own size, and is set smaller beside Libertinus
Serif, whose x-height is small, and larger beside Noto Serif. A body face with
no entry takes 1. The site's body face is Lora, and the book's is
`pdf.fonts.serif`, Libertinus Serif unless the package names another. A Foundry
journal is set in the world's own body face, so the Foundry module sets the
face at factor 1. The default table is Andika's, so a package
that names another face states its own sizes:

```yaml
romandon:
  face: Gentium Plus
  sizes:
    Lora: 1.05
    Libertinus Serif: 0.95
```

The default face is optional: a package whose fonts do not register Andika, or
that has no fonts, sets its Rómandon text in the body face, and nothing is
refused. Any other face must be one the package's fonts register; a site
build, a stage or a book refuses it otherwise, with
`config.romandon-face-unregistered`. The first message names the fonts as
``the fonts zip <name> pinned under `fonts` ``:

> `` `romandon.face` names `<face>`, which <fonts> does not register as a text face (it registers `Andika`)``

> `` `romandon.face` names `<face>`, and the package pins no fonts under `fonts` to register it; pin the fonts release zip under `fonts`, or name a face it registers``

Every factor is a number from 0.5 to 2. A value of another shape is refused:

> ``package-build config: `romandon` must be a mapping.``

> ``package-build config: `romandon.face` must be a non-empty string.``

> ``package-build config: `romandon.sizes` must be a mapping of body font family to size factor.``

> ``package-build config: `romandon.sizes` names a body font family that is blank.``

> ``package-build config: `romandon.sizes.<family>` must be a number, the size factor against that body face.``

> ``package-build config: `romandon.sizes.<family>` must be from 0.5 to 2.``

Any other key under `romandon` is refused:

> ``package-build config: `romandon.<key>` is not a recognized option (expected one of: face, sizes).``

---

## The `packageBuild` section

Validated by `resolvePackageBuildConfig` in `config.mjs`. Content settings
are validated by `content-config.mjs`; packaging settings live in the
`packageBuild` section of the same configuration file. Each key has one
validator.

```yaml
packageBuild:
  assets:
    - { from: lang, to: lang }
    - { from: assets/audio, to: assets/audio }
  assetTransform: ./utils/svg-theme.mjs
  stageDir: build/stage
  clean:
    extra: [coverage]
  lang:
    sources: lang/*.json
  deploy:
    envPrefix: SOHL
```

| Key                                                                                        | Type                                        | Required | Default                                                    |
| ------------------------------------------------------------------------------------------ | ------------------------------------------- | -------- | ---------------------------------------------------------- |
| [`packageBuild.stageDir`](#packagebuildstagedir-and-packagebuildassets)                    | string                                      | no       | `build/stage`                                              |
| [`packageBuild.assets`](#packagebuildstagedir-and-packagebuildassets)                      | array                                       | no       | `[]`                                                       |
| [`packageBuild.assetTransform`](#packagebuildassettransform-and-packagebuildmanifestflags) | string (path to a module)                   | no       | `null`                                                     |
| [`packageBuild.shippingLicenses`](#packagebuildshippinglicenses)                           | array of strings                            | no       | `[]`                                                       |
| [`packageBuild.baseStyles`](#packagebuildbasestyles)                                       | boolean                                     | no       | `true`                                                     |
| [`packageBuild.manifest`](#packagebuildmanifest)                                           | object, pass-through                        | no       | `{}`                                                       |
| [`packageBuild.manifestFlags`](#packagebuildassettransform-and-packagebuildmanifestflags)  | string (path to a module)                   | no       | `null`                                                     |
| [`packageBuild.converterData`](#packagebuildconverterdata)                                 | string (stage-relative JSON path)           | no       | `null`                                                     |
| [`packageBuild.schema`](#packagebuildschema)                                               | object (`{documentType: {from, registry}}`) | no       | none (an empty mapping)                                    |
| [`packageBuild.clean`](#packagebuildclean)                                                 | object                                      | no       | `{extra: []}`                                              |
| [`packageBuild.cache`](#packagebuildcache)                                                 | object                                      | no       | `{pruneDays: 3}`                                           |
| [`packageBuild.lang`](#packagebuildlang)                                                   | object                                      | no       | see below                                                  |
| [`packageBuild.deploy`](#packagebuilddeploy)                                               | object                                      | no       | `{envPrefix: "SOHL"}`                                      |
| [`packageBuild.release`](#packagebuildrelease)                                             | object                                      | no       | `{artifact: <from packageKind>}`                           |
| [`packageBuild.bundle`](#packagebuildbundle)                                               | object                                      | no       | `{entry: "<foundryPackage>.mjs"}`                          |
| [`packageBuild.container`](#packagebuildcontainer)                                         | object                                      | no       | see below                                                  |
| [`packageBuild.e2e`](#packagebuilde2e)                                                     | object                                      | no       | see below                                                  |
| [`packageBuild.proseLint`](#packagebuildproselint)                                         | object                                      | no       | `{age: 21, threshold: 5, minWords: 8, rules: readability}` |
| [`packageBuild.settlementPopulation`](#settlement-population)                              | mapping                                     | no       | ceiling mode, urban share 0.1                              |
| [`packageBuild.proseScore`](#packagebuildprosescore)                                       | object                                      | no       | `{minWords: 80, bands: {}}`                                |
| [`packageBuild.texinfo`](#packagebuildtexinfo)                                             | array of objects                            | no       | `[]`                                                       |
| `packageBuild.texinfoSource`                                                               | string                                      | no       | `docs`                                                     |

> ``package-build config: `packageBuild.<key>` is not a recognized key (expected one of: stageDir, assets, assetTransform, shippingLicenses, baseStyles, manifest, manifestFlags, converterData, schema, clean, cache, lang, deploy, release, bundle, container, e2e, proseLint, proseScore, settlementPopulation, texinfo, texinfoSource).``

### `packageBuild.proseLint`

Optional defaults for [`package-build prose lint`](commands.md#package-build-prose-lint-path-and-prose-score-path).
`age` is the reader age, `threshold` is the number of readability algorithms
required to flag a sentence (1–7), and `minWords` is the minimum sentence
length. `rules` is `readability`, `simplify`, or `all`. Each numeric setting is
a positive integer; command-line options can override them for one analysis.

| Key                                | Type                               | Required | Default       |
| ---------------------------------- | ---------------------------------- | -------- | ------------- |
| `packageBuild.proseLint.age`       | positive integer                   | no       | `21`          |
| `packageBuild.proseLint.threshold` | integer, 1 to 7                    | no       | `5`           |
| `packageBuild.proseLint.minWords`  | positive integer                   | no       | `8`           |
| `packageBuild.proseLint.rules`     | `readability`, `simplify` or `all` | no       | `readability` |

```yaml
packageBuild:
  proseLint: { age: 21, threshold: 5, minWords: 8, rules: readability }
```

> ``package-build config: `packageBuild.proseLint` must be a mapping.``

> ``package-build config: `packageBuild.proseLint.rules` must be readability, simplify, or all.``

> ``package-build config: `packageBuild.proseLint.age` must be a positive integer.``

> ``package-build config: `packageBuild.proseLint.threshold` must be an integer from 1 to 7.``

`packageBuild.proseLint.minWords` is refused with the same "must be a positive
integer" text as `age`. Any other key is refused:

> ``package-build config: `packageBuild.proseLint.<key>` is not a recognized key (expected one of: age, threshold, minWords, rules).``

### `packageBuild.proseScore`

Optional defaults for [`package-build prose score`](commands.md#package-build-prose-lint-path-and-prose-score-path).
`minWords` is the minimum number of analyzed words for a note to receive a
score. `bands` states the package's acceptable range for any reported metric;
there are no default bands. Each band has `min`, `max`, or both, as finite
numbers. An omitted bound is open. The score report stays advisory unless
`--fail-outside` is requested.

```yaml
packageBuild:
  proseScore:
    minWords: 80
    bands:
      flesch: { min: 45, max: 80 }
      syllablesPerWord: { max: 1.65 }
      meanSentenceWords: { max: 28 }
      longestSentenceWords: { max: 55 }
      unfamiliarWordPercent: { max: 35 }
      nominalizationsPer1000Words: { max: 30 }
```

Flesch is a reading-ease score, so a value below its minimum is harder prose
and one above its maximum is simpler prose. These sample bounds are editorial
choices for illustration. `--min-words` overrides `minWords` for one score run.

| Key                                          | Type             | Required | Default |
| -------------------------------------------- | ---------------- | -------- | ------- |
| `packageBuild.proseScore.minWords`           | positive integer | no       | `80`    |
| `packageBuild.proseScore.bands`              | mapping          | no       | `{}`    |
| `packageBuild.proseScore.bands.<metric>`     | mapping          | no       | absent  |
| `packageBuild.proseScore.bands.<metric>.min` | finite number    | no       | open    |
| `packageBuild.proseScore.bands.<metric>.max` | finite number    | no       | open    |

`<metric>` is one of the six reported metrics, each a key under
`packageBuild.proseScore.bands`. A band names at least one of `min` and `max`,
and `min` does not exceed `max`.

| Key                                                         | Metric                             |
| ----------------------------------------------------------- | ---------------------------------- |
| `packageBuild.proseScore.bands.flesch`                      | Flesch reading ease                |
| `packageBuild.proseScore.bands.syllablesPerWord`            | Mean syllables per word            |
| `packageBuild.proseScore.bands.meanSentenceWords`           | Mean words per sentence            |
| `packageBuild.proseScore.bands.longestSentenceWords`        | Words in the longest sentence      |
| `packageBuild.proseScore.bands.unfamiliarWordPercent`       | Percentage of unfamiliar words     |
| `packageBuild.proseScore.bands.nominalizationsPer1000Words` | Nominalizations per thousand words |

> ``package-build config: `packageBuild.proseScore` must be a mapping.``

> ``package-build config: `packageBuild.proseScore.minWords` must be a positive integer.``

> ``package-build config: `packageBuild.proseScore.bands` must be a mapping.``

> ``package-build config: `packageBuild.proseScore.bands.<metric>` must be a mapping.``

> ``package-build config: `packageBuild.proseScore.bands.<metric>` must specify min, max, or both.``

> ``package-build config: `packageBuild.proseScore.bands.<metric>.min` must be a finite number.``

> ``package-build config: `packageBuild.proseScore.bands.<metric>` min must not exceed max.``

`max` is refused with the same "must be a finite number" text as `min`. Any
other key is refused:

> ``package-build config: `packageBuild.proseScore.<key>` is not a recognized key (expected one of: minWords, bands).``

> ``package-build config: `packageBuild.proseScore.bands.<key>` is not a recognized key (expected one of: flesch, syllablesPerWord, meanSentenceWords, longestSentenceWords, unfamiliarWordPercent, nominalizationsPer1000Words).``

> ``package-build config: `packageBuild.proseScore.bands.<metric>.<key>` is not a recognized key (expected one of: min, max).``

### `packageBuild.stageDir` and `packageBuild.assets`

`stageDir` is where the package is assembled before it is zipped or
deployed — every asset destination is relative to it, so a repository's
table says `lang`, not `build/stage/lang`.

`assets` is the table of staging copies: source path in the repository,
destination under the staged package root.

**The picture roots are not in it.** `package-build assets` stages
`assets/icons/` and `assets/images/` itself — flat at the package root, and
only the files whose provenance allows them to ship (see
[what a package ships](reference/format-details.md#what-a-package-ships)). A
row whose `from` is a picture root, a directory inside one, or a directory
holding one is refused at the row:

> ``package-build.config.yaml:<line>:<column>: error: `packageBuild.assets[<index>]` copies `<from>`, which reaches assets/images/ — the stage copies the icon and image roots itself, flat and filtered by each file's provenance, so a row copying them would ship every file unfiltered. Remove the row``

A row may still copy other files into `icons/` or `images/` — a subdirectory of
older art, say. The staged pictures are written beside them and remove nothing.
A picture whose flat path is already a file a row staged is an error, and the
file the row staged stays as it is:

> ``<stage>/images/<basename>: error: `images/<basename>` is already in the stage, copied by a `packageBuild.assets` row; the picture `<source>` was not staged over it``

| Key                             | Type                       | Required |
| ------------------------------- | -------------------------- | -------- |
| `packageBuild.assets[].from`    | string                     | yes      |
| `packageBuild.assets[].to`      | string                     | yes      |
| `packageBuild.assets[].bindsTo` | `{package, type, system?}` | no       |

> ``package-build config: `packageBuild.stageDir` must be a non-empty string.``

> ``package-build config: `packageBuild.assets` must be a list.``

> ``package-build config: `packageBuild.assets[<index>]` must be a mapping.``

> ``package-build config: `packageBuild.assets[<index>].from` must be a non-empty string.``

> ``package-build config: `packageBuild.assets[<index>].<key>` is not a recognized key (expected one of: from, to, bindsTo).``

`bindsTo` says that every file under this copy's `from` directory uses its
filename, without the extension, as a foreign Address shortcode. `package`
and `type` are required; `system` defaults to `note`. The relationship with
that package must provide a content index for the build to check the binding.
The check reads the cached index, reports an unresolved file as an error, and
does not fetch during compilation. Run `package-build deps fetch` to fill a
cold cache.

### `packageBuild.assetTransform` and `packageBuild.manifestFlags`

Both name a module, resolved against `rootDir`: `assetTransform` exports a
`transform` a repository needs beyond verbatim asset copying, and
`manifestFlags` exports a `flags` function for namespaced manifest flags a
repository has to compute. Neither declares anything, both default to
`null`.

The Foundry stage and the website ZIP pass each local picture through
`transform`, and each icon rendered from a master too, so an icon from
[`art.archives`](#artarchives) is themed the same way as a file under
`assets/icons/`. A vendored Game-Icons icon reaches `transform` already redrawn
black on a transparent ground, so it is themed exactly as the same icon kept
under `assets/icons/`. A picture rendered from an image master and an image recipe's
picture are written as rendered. The module's `transform` is called with the
path of the file being written and returns its new text, or `null` to keep the
file's own bytes:

> ``package-build config: `packageBuild.assetTransform` must be a non-empty string.``

`package-build manifest` calls `flags(config, { session })` and merges the
object it returns into the manifest's `flags`. A package that declares
[`art.archives`](#artarchives) gets a prepared content session as `session`.
Its `records` are the content and asset records with the artwork originals
resolved, so a function that needs the content index reads `session.records`
and does not call `indexRecordsFor`, which refuses a package with archives
unless a session supplied the records. A package with no `art.archives` gets
`session` as `undefined`. The command disposes of the session after manifest
and converter data processing. See [`./manifest`](api.md#manifest) for the
session contract.

> ``package-build config: `packageBuild.manifestFlags` must be a non-empty string.``

### `packageBuild.shippingLicenses`

Licences this package adds to the default shipping list. A picture ships in the
Foundry package when its provenance does not say `ai: true` and its `license` is on the
default list or on this one; the default list is never replaced, and `ai: true`
never ships. A picture with no stated `ai` counts as non-AI. Each entry is spelled exactly as provenance spells the licence.

```yaml
packageBuild:
  shippingLicenses: [CC-BY-NC-SA-4.0]
```

> ``package-build config: `packageBuild.shippingLicenses` must be a list of license identifiers.``

> ``package-build config: `packageBuild.shippingLicenses` entry <index> must be a non-empty string.``

> ``package-build config: `packageBuild.shippingLicenses` lists `<licence>` more than once.``

### `packageBuild.baseStyles`

Whether the package takes the shared base stylesheet. It defaults to `true`,
is staged to `styles/package-build-base.css` under the stage root, and is
named first in the generated manifest's `styles`.

The sheet carries what every package's compiled content needs to read in
Foundry as it does in the preview and on the site: definition lists (an
infobox and the markdown `Term` / `: definition` syntax both emit one),
verse, alerts, inline spoilers, unresolved links and
captioned blocks. It is scoped to the journal, enriched-field and editor
containers so it cannot reach Foundry's own interface, where `.name` and `dl`
style Foundry's and the system's own elements.

It loads into the cascade layer Foundry reserves for the package kind,
`system` or `modules`, which is the weakest layer a package can occupy. A
package overrides any rule in it from its own stylesheet, whether that sheet
names a layer or none at all, with no specificity contest and no
`!important`. The term column, the gutter and the width at which the list
stacks are custom properties — `--pb-deflist-term-width`,
`--pb-deflist-gutter` and `--pb-deflist-row-gap` — so a package adjusts them
without copying the rule. `--pb-rubric` is the red a rubric script's emphasis
is set in, `light-dark(#9c281b, #e0705f)`; see
[emphasis in a script](reference/theme-pages.md#emphasis-in-a-script).

Declare `false` to decline it; nothing is staged and nothing is added to
`styles`:

> ``package-build config: `packageBuild.baseStyles` must be true or false.``

### `packageBuild.manifest`

`packageBuild.manifest.title` is a required, non-empty string for a Foundry
system or module. It is the package name Foundry displays during installation;
`package-build manifest` refuses to write a manifest without it.

Everything declared here is emitted into the generated manifest unchanged —
**deliberately not key-checked**, so a key Foundry adds in a later version
can be declared without waiting on a release of this package. A key the build
**derives** must not also be authored, since the authored value would be
silently overwritten and the two would be free to disagree with nothing to
say so.

`packageBuild.manifest.packFolders` groups declared packs in Foundry's pack
browser. When it is set, a folder naming a pack absent from `packs` is an
error at that folder's pack name. A declared pack named by no folder is a
warning at `packFolders`: it still ships at the root. With no `packFolders`
declaration, all packs ship at the root without a finding.

`packageBuild.manifest.descriptionHtml` is the exception worth calling out on
its own: it is not forbidden, it **is** how `description` is authored. It is
the pitch Foundry's package browser shows — HTML allowed, any length — and it
is emitted into the generated manifest as `description`; the key itself never
survives into the manifest under its own name. `package.json.description` is
npm package metadata. It does not supply the Foundry description or the site
description (see [`site.description`](#site)); each surface has its own copy.

| Forbidden key                         | Derived from                                                                                  |
| ------------------------------------- | --------------------------------------------------------------------------------------------- |
| `packageBuild.manifest.id`            | `foundryPackage`, itself derived from `package.json` `name`                                   |
| `packageBuild.manifest.version`       | `package.json` `version`                                                                      |
| `packageBuild.manifest.authors`       | the `authors` list at the top level of package-build.config.yaml, without each entry's `role` |
| `packageBuild.manifest.description`   | `packageBuild.manifest.descriptionHtml`                                                       |
| `packageBuild.manifest.url`           | `package.json` `repository`                                                                   |
| `packageBuild.manifest.bugs`          | `package.json` `repository`                                                                   |
| `packageBuild.manifest.manifest`      | `package.json` `repository` and the release tag                                               |
| `packageBuild.manifest.download`      | `package.json` `repository` and the release tag                                               |
| `packageBuild.manifest.compatibility` | the top level of `package-build.config.yaml`                                                  |
| `packageBuild.manifest.relationships` | the top level of `package-build.config.yaml`                                                  |
| `packageBuild.manifest.packs`         | the `packs` list at the top level of `package-build.config.yaml`                              |

> ``package-build config: `packageBuild.manifest.version` is derived from package.json `version` and must not be declared — it would be overwritten, and the two would disagree with nothing to say so.``

> ``package-build config: `packageBuild.manifest.description` is derived from `packageBuild.manifest.descriptionHtml` and must not be declared — it would be overwritten, and the two would disagree with nothing to say so.``

> ``package-build config: `packageBuild.manifest` must be a mapping.``

### `packageBuild.schema`

Registers the DataModel bindings `package-build schema` reads. The document
type is the key, so a package that models only Items declares only that
entry:

```yaml
packageBuild:
  schema:
    Item: { from: module/data/item-models.mjs, registry: ITEM_DM_DEF }
```

| Key (under `packageBuild.schema.<DocumentType>`) | Type                          | Required |
| ------------------------------------------------ | ----------------------------- | -------- |
| `packageBuild.schema.<DocumentType>.from`        | string (path to a module)     | yes      |
| `packageBuild.schema.<DocumentType>.registry`    | string (the exported binding) | yes      |

> ``package-build config: `packageBuild.schema` must be a mapping.``

> ``package-build config: `packageBuild.schema.<DocumentType>` must be a mapping.``

> ``package-build config: `packageBuild.schema.<DocumentType>.from` must be a non-empty string.``

### `packageBuild.clean`

| Key                        | Type     | Required | Default |
| -------------------------- | -------- | -------- | ------- |
| `packageBuild.clean.extra` | string[] | no       | `[]`    |

Directories to remove beyond the conventional build artifacts.

> ``package-build config: `packageBuild.clean` must be a mapping.``

> ``package-build config: `packageBuild.clean.extra` must be a list.``

> ``package-build config: `packageBuild.clean.extra[<index>]` must be a non-empty string.``

### `packageBuild.cache`

| Key                            | Type             | Required | Default |
| ------------------------------ | ---------------- | -------- | ------- |
| `packageBuild.cache.pruneDays` | positive integer | no       | `3`     |

The shared download cache serves every account and every repository on one
host and belongs to that host alone; sharing it across hosts is not supported.
`PACKAGE_BUILD_CACHE_DIR` names its directory (see
[The shared download cache](authoring/assets.md#the-shared-download-cache)).

The number of days an expanded artwork archive may go unused in the shared
download cache before [`package-build cache prune`](commands.md#package-build-cache-prune)
removes it. The setting applies to the prune command run in this repository and
to the daily prune at the end of `package-build content build`. The
`PACKAGE_BUILD_CACHE_DAYS` environment variable, when set and not empty,
overrides it.

```yaml
packageBuild:
  cache:
    pruneDays: 14
```

> ``package-build config: `packageBuild.cache` must be a mapping.``

> ``package-build config: `packageBuild.cache.<key>` is not a recognized key (expected one of: pruneDays).``

> ``package-build config: `packageBuild.cache.pruneDays` must be a positive integer.``

### `packageBuild.lang`

Localization coverage settings, read by the `lang` checks.

| Key                            | Type                      | Required | Default                                                                                                               |
| ------------------------------ | ------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------- |
| `packageBuild.lang.sources`    | string or string[] (glob) | no       | `lang/*.json`                                                                                                         |
| `packageBuild.lang.help`       | string                    | no       | `null` — extra guidance printed after a failure                                                                       |
| `packageBuild.lang.primary`    | string                    | no       | `lang/en.json` — the file coverage is measured against                                                                |
| `packageBuild.lang.scripts`    | string or string[] (glob) | no       | `src/**/*.{ts,mjs}`                                                                                                   |
| `packageBuild.lang.templates`  | string or string[] (glob) | no       | `templates/**/*.hbs`                                                                                                  |
| `packageBuild.lang.keyRoots`   | string or string[] (glob) | no       | `null` — derived from the primary file's own keys unless a repository references a root the file does not yet declare |
| `packageBuild.lang.references` | string (path to a module) | no       | `null` — a module exporting a `references` function                                                                   |

> ``package-build config: `packageBuild.lang` must be a mapping.``

A key reached in a way no scan can see, and a template literal that is not
prose, are waived through [`exceptions`](#diagnostic-exceptions): a
`coverage.key-unreferenced` entry names the key or a key pattern, and a
`lang.hardcoded-text` entry names the literal. Any other key under
`packageBuild.lang` is refused:

> ``package-build config: `packageBuild.lang.<key>` is not a recognized key (expected one of: sources, help, primary, scripts, templates, keyRoots, references).``

### `packageBuild.deploy`

| Key                             | Type   | Required | Default |
| ------------------------------- | ------ | -------- | ------- |
| `packageBuild.deploy.envPrefix` | string | no       | `SOHL`  |

Prefix of the environment variables that belong to the repository rather than
to a stage: `<envPrefix>_SFTP_AGENT` and `<envPrefix>_SFTP_PORT`, the agent and
port a remote deploy falls back to, and `<envPrefix>_E2E_WORLD_ID`,
`<envPrefix>_E2E_WORLD_TITLE`, `<envPrefix>_E2E_GM_NAME` and
`<envPrefix>_E2E_GM_PASSWORD`, which override the end-to-end world. See
[`deploy`](commands.md#package-build-deploy-stage) and
[`e2e`](commands.md#package-build-e2e-action).

> ``package-build config: `packageBuild.deploy` must be a mapping.``

> ``package-build config: `packageBuild.deploy.envPrefix` must be a non-empty string.``

### `packageBuild.release`

| Key                             | Type   | Required | Default                                                                  |
| ------------------------------- | ------ | -------- | ------------------------------------------------------------------------ |
| `packageBuild.release.artifact` | string | no       | `system` for `packageKind: systems`, `module` for `packageKind: modules` |

Foundry installs a system from `system.json` and a module from
`module.json`; the kind already decides which, so this is stated only when
a repository genuinely needs the other answer.

> ``package-build config: `packageBuild.release` must be a mapping.``

> ``package-build config: `packageBuild.release.artifact` must be a non-empty string.``

### `packageBuild.bundle`

| Key                         | Type   | Required | Default                |
| --------------------------- | ------ | -------- | ---------------------- |
| `packageBuild.bundle.entry` | string | no       | `<foundryPackage>.mjs` |

The bundle file Foundry loads, as the manifest spells it. Named after the
package by convention; stated only when a repository's bundler emits
something else. Deliberately not read back out of the generated manifest —
that would let the check agree with itself by construction.

> ``package-build config: `packageBuild.bundle` must be a mapping.``

> ``package-build config: `packageBuild.bundle.entry` must be a non-empty string.``

### `packageBuild.container`

| Key                             | Type                                              | Required | Default                           |
| ------------------------------- | ------------------------------------------------- | -------- | --------------------------------- |
| `packageBuild.container.image`  | string                                            | no       | `null` — override for every stage |
| `packageBuild.container.name`   | string, matching `/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/` | no       | `null` — named after the package  |
| `packageBuild.container.stages` | object (`{stage: spec}`)                          | no       | `{}`                              |

`name` is checked against what `docker run` accepts, since the stage is
appended to it and a rejected name would otherwise surface as a failure to
create a container whose name was never written down:

> ``package-build config: `packageBuild.container.name` must be a container name docker accepts — a letter or digit, then letters, digits, underscores, periods or hyphens.``

> ``package-build config: `packageBuild.container` must be a mapping.``

> ``package-build config: `packageBuild.container.stages` must be a mapping.``

`packageBuild.container.stages.<name>` is for a stage that is genuinely
one repository's own — an older Foundry serving a previous generation of
the package. The four every HeroicLands package deploys to (dev, qa, prod,
test) need no entry:

| Key (under `packageBuild.container.stages.<name>`) | Type                                | Required | Default |
| -------------------------------------------------- | ----------------------------------- | -------- | ------- |
| `packageBuild.container.stages.<name>.port`        | number                              | no       | `null`  |
| `packageBuild.container.stages.<name>.world`       | string (`""` forces no auto-launch) | no       | `null`  |
| `packageBuild.container.stages.<name>.version`     | string                              | no       | `null`  |

> ``package-build config: `packageBuild.container.stages.<name>` must be a mapping.``

> ``package-build config: `packageBuild.container.stages.<name>.port` must be a number.``

> ``package-build config: `packageBuild.container.stages.<name>.world` must be a string ("" forces no auto-launch).``

### `packageBuild.e2e`

The Cypress suite a repository runs against the served world — the one
thing the harness does not own, since what runs against a standing world is
entirely the repository's.

| Key                          | Type                                   | Required | Default |
| ---------------------------- | -------------------------------------- | -------- | ------- |
| `packageBuild.e2e.stage`     | string                                 | no       | `test`  |
| `packageBuild.e2e.suite`     | object                                 | no       | `null`  |
| `packageBuild.e2e.results`   | string or string[] (glob)              | no       | `[]`    |
| `packageBuild.e2e.build`     | object (`{target: spec}`)              | no       | `{}`    |
| `packageBuild.e2e.world`     | object                                 | no       | `{}`    |
| `packageBuild.e2e.gm`        | object                                 | no       | `{}`    |
| `packageBuild.e2e.documents` | object (collection → source directory) | no       | `{}`    |

> ``package-build config: `packageBuild.e2e` must be a mapping.``

`packageBuild.e2e.suite`:

| Key                           | Type                             | Required |
| ----------------------------- | -------------------------------- | -------- |
| `packageBuild.e2e.suite.run`  | string[] (program and arguments) | yes      |
| `packageBuild.e2e.suite.open` | string[]                         | no       |

> ``package-build config: `packageBuild.e2e.suite` must be a mapping.``

> ``package-build config: `packageBuild.e2e.suite.run` must be a non-empty list naming a program to run.``

`packageBuild.e2e.build.<name>` — a bare string is the script name; the
mapping form adds `recreate`, for a target that writes something Foundry
reads only at world launch (the manifest), where deploying it into a
running world deploys a file nothing will look at:

| Key                                      | Type    | Required           | Default |
| ---------------------------------------- | ------- | ------------------ | ------- |
| `packageBuild.e2e.build.<name>.script`   | string  | yes (mapping form) | —       |
| `packageBuild.e2e.build.<name>.recreate` | boolean | no                 | `false` |

> ``package-build config: `packageBuild.e2e.build.<name>` must be a script name or a mapping.``

> ``package-build config: `packageBuild.e2e.build.<name>.recreate` must be a boolean.``

`packageBuild.e2e.world` — declared world identity:

| Key                                  | Type   |
| ------------------------------------ | ------ |
| `packageBuild.e2e.world.id`          | string |
| `packageBuild.e2e.world.title`       | string |
| `packageBuild.e2e.world.description` | string |

`packageBuild.e2e.gm` — declared GM credentials:

| Key                            | Type   |
| ------------------------------ | ------ |
| `packageBuild.e2e.gm.name`     | string |
| `packageBuild.e2e.gm.password` | string |

Every value in both mappings must be a non-empty string:

> ``package-build config: `packageBuild.e2e.world.<key>` must be a non-empty string.``

`packageBuild.e2e.documents` is a mapping too, but an **open** one — unlike
`world` and `gm`, it declares no fixed key list, since a collection name is
the repository's own. Every value must still be a non-empty string, naming
the source directory:

> ``package-build config: `packageBuild.e2e.documents.<key>` must be a non-empty string.``

### `packageBuild.texinfo`

The Texinfo manuals `package-build docs info` builds from the package's own
Markdown: one entry per manual. `packageBuild.texinfoSource` names the source
folder relative to the repository root and defaults to `docs`. A source folder
contains no absolute path or dot segments. Each entry names its top page relative
to that folder. Participating pages and chapter order come from their `texinfo`
front matter. The command reads the normal YAML or module configuration; a
Foundry package keeps its own `packageKind`.

Generated sources, images and reports are under `build/texinfo`; compiled manuals
and their directory are under `build/info`. The source folder must neither contain
nor sit inside either output folder; `docs` and `build/source` are valid source
folders. Referenced program files and copied images must also stay outside the
output folders. `--check` validates these paths, every declaration and the link
graph without writing files or requiring Texinfo tools. Info
compilation requires GNU Texinfo 7.0 or later (`makeinfo` and `install-info`).

| Key                                            | Type                      | Required | Default                                                                   |
| ---------------------------------------------- | ------------------------- | -------- | ------------------------------------------------------------------------- |
| `packageBuild.texinfo[].page`                  | string                    | yes      | none                                                                      |
| `packageBuild.texinfo[].out`                   | string                    | no       | the page's file name without `.md`; the package name when that is `index` |
| `packageBuild.texinfo[].title`                 | string                    | no       | the top page's `name.full`                                                |
| `packageBuild.texinfo[].indices`               | mapping                   | no       | no structural index                                                       |
| `packageBuild.texinfo[].indices.commands`      | string or list of strings | no       | none                                                                      |
| `packageBuild.texinfo[].indices.configuration` | string or list of strings | no       | none                                                                      |
| `packageBuild.texinfo[].indices.api`           | string or list of strings | no       | none                                                                      |

`page` is a path relative to `docs/`, ending in `.md`. `out` names the files
the manual becomes, `<out>.texi` and `<out>.info`, and `title` is the manual's
title. Each `page` and each explicit `out` must be unique. The converter also
refuses collisions between output names derived from page names, or between
derived and explicit output names. The Info directory file, `dir`, lists every
manual that has a directory entry, with the top page's `description` front matter.

`indices` names the pages whose structure fills the command, option,
configuration key and API indexes (see [Indexes](#indexes)). It is a mapping
whose keys are `commands`, `configuration` and `api`; each value is the
shortcode of a page of the manual, or a list of shortcodes. A shortcode that
names no page of the manual is an error.

```yaml
packageBuild:
  texinfo:
    - page: index.md
      out: tools
      title: Tools Guide
      indices:
        commands: commands
        configuration: configuration
        api: api
    - page: reference/index.md
      out: reference
      title: Reference Manual
```

Each top page declares `texinfo.parent: null`. Its participating pages declare
their own hierarchy through `texinfo` front matter.

#### Page front matter

```yaml
type: doc
shortcode: serverconfiguration
name: { full: Server configuration }
description: Settings the server reads at start.
tags: [server, settings]
subType: reference
texinfo:
  parent: guidesindex
  before: [guidesclients]
  after: [guidesinstall]
```

| Key                 | Meaning                                                                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `texinfo`           | Present: the page takes part. Absent: the page is never converted, and the crawl does not follow its links.                                             |
| `texinfo.parent`    | Required. The page's parent, or `null` for the manual's top page. A manual has one top page, and the configured page must declare `parent: null`.       |
| `texinfo.before`    | Optional list. This page comes before each page listed.                                                                                                 |
| `texinfo.after`     | Optional list. This page comes after each page listed.                                                                                                  |
| `name.full`         | The section title, the source of the node name, and a concept index entry. Without it the first heading, then the file name, stands in and is reported. |
| `description`       | The page's menu description. On the top page it is also the directory entry and the Top node summary. Nothing is written for a page that has none.      |
| `tags`              | One concept index entry per tag.                                                                                                                        |
| `subType`           | `reference` also enters the page in the reference index. Any other value is ignored. The mapping is one table, `SUBTYPE_INDEXES`, in the converter.     |
| `type`, `shortcode` | The page's Address, which `parent`, `before` and `after` use to name it.                                                                                |

A command reference declares `commands` in its page frontmatter. Each record has
`name` (the invocation), exactly one of `script` (an existing package.json npm
script key) or `file` (an existing program's repository-relative path), and an
optional `anchor` naming a heading on that page. Records reject unknown keys,
blank values, missing scripts or files, and nonexistent anchors. File paths
contain no absolute path or dot segments. The declarations also describe commands
on an equivalent contributor page without `texinfo`; only participating pages
add entries to the manual's Command Index. A package needs no `bin` entry.

```yaml
commands:
  - name: npm run verify
    script: verify
    anchor: verification
  - name: node tools/report.mjs
    file: tools/report.mjs
```

Commands without an anchor enter the index at the page. Anchored commands enter
at their heading. A top page that declares commands includes its complete body,
so a command reference can be a single-page manual.

Native references in prose, such as `[[doc-tools#verification|verification]]`
and `{@link doc-tools#verification | verification}`, resolve by the same page
Addresses and heading anchors. They discover participating pages and become
cross-references when their target belongs to the manual. An external,
unsupported or unresolved native reference becomes its plain-text label (or
target when it has no label), with one located report line per occurrence.
Code spans and fenced examples remain literal. A TypeDoc symbol with no declared
page Address is an external reference; the converter does not infer a page from
its prose. Markdown links retain their documented link behavior.

`parent`, `before` and `after` name pages by Address, read by the same parser as
every other Address. A page's Address is its package (the configuration's
`contentPackage`), the system `note`, its `type` and its `shortcode`, so a page
needs `type` and `shortcode` to be named. A written Address takes its omitted
segments from the context, and the default type is `doc`: `guidesclients`,
`doc-guidesclients` and `<package>-note-doc-guidesclients` name the same page.
A page is never named by its file path, so moving a page changes nothing. A page
whose `type` and `shortcode` form no Address, or share one with another page, is
reported and cannot be named. Links never decide the structure. They discover
pages, and each link to a page in the manual becomes a cross-reference.

The crawl starts at the top page and follows links through pages that take part.
A link to a page without `texinfo` is not followed and is reported. A page
that takes part but belongs to none of the configured manuals is an error.
Reachability is checked across all configured manuals together. A page appears once, at its parent's position, however many pages
link to it.

A page is excluded and reported when it declares no `parent`, declares
`parent: null` while not being the top page, names a parent that does not
resolve, does not take part, or is not reached, or has a parent chain that does
not lead to the top page, a loop included.

Among the children of one parent, `before` and `after` are hints. A hint that
does not resolve, names a page without `texinfo`, or names a page with another
parent is ignored and reported. When the hints of a group contradict each other,
all of that group's hints are dropped and the group is reported. Ties and
unhinted groups are ordered by `name.full`, then by path, so the same input
always writes the same bytes.

#### Indexes

Every manual has a concept index, and the structure of the pages fills the
others. Each index is its own node at the end of the manual, and an index with
no entries is not written.

| Index                   | Entries                                                                                                                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Concept index           | Each page's `name.full` and `tags`, and every heading in a page.                                                                                                                                             |
| Reference index         | The pages whose `subType` is `reference`.                                                                                                                                                                    |
| Variable index          | Each option and environment variable the text names.                                                                                                                                                         |
| Program index           | Each command name the text names.                                                                                                                                                                            |
| Command index           | Each heading of a `commands` page whose code spans start with a binary from `package.json`'s `bin`, keyed by the invocation with its placeholders dropped.                                                   |
| Option index            | Each option in the first column of a table under a command's **OPTIONS** label or headed `Option`, or in a list item under that label, once per command section, grouped by option with the command beneath. |
| Configuration key index | The code spans of the first column of each table headed `Key` on a `configuration` page, and each heading that is a single key.                                                                              |
| API index               | The code spans of the first column of each table headed `Export` on an `api` page, and each heading that is a single code span.                                                                              |

A command section runs from its heading to the next heading of the same or a
higher level. A heading that names several invocations, such as
`package-build prose lint [path]` and `prose score [path]`, makes one entry for
each, and a span without a binary takes the binary of the span before it.

#### Depth and node names

A top-level child is a `@chapter`, and each level below it is a `@section`,
`@subsection` and `@subsubsection`. A page deeper than that is folded into its
level-four ancestor as an `@anchor` and a `@subsubheading`, and each fold is
reported. Headings inside a page are `@heading`, `@subheading` and
`@subsubheading`, with an `@anchor` where a link points at them.

A node name comes from `name.full`, with each letter written with a combining
accent, such as `ó` or `â`, written as its base letter; a letter with no such
decomposition, such as `ø`, `ł`, `æ`, `ð` or `þ`, is written as it is. `.`,
`,`, `:`, `(`, `)`, `@`, `{` and `}` are replaced by spaces (a
colon followed by a space becomes `-`) and whitespace collapsed. The section
title keeps its accents. Node and anchor names share one namespace. When two pages
produce one name, each takes its parent's name as a suffix, for example
`Configuration - Servers`, and the change is reported. A name that is still
taken after that takes the page's path as a last suffix, and one that is taken
even then is an error; the converter never appends a counter that unrelated
pages can change.

#### Package metadata

The converter reads `package.json` from the repository root. A missing `name` or
`version` stops the build. `version` is `@set VERSION`, the `name` without its
npm scope is the default output name, `author` and `contributors` are the
`@author` lines and the copyright holder (the configuration's `authors` stand in
when `package.json` has none), and `homepage`, `repository` and `bugs` are links
in the Top node. `texinfo.dircategory` in `package.json` is the Info directory
category; without it the manual has no `@dircategory` or `@direntry`, and the
build reports it. `texinfo.license` is the license of the manual's text, and the
license statement in `@copying` names it, then names the software's license:
whatever else `license` lists. Without `texinfo.license` the statement is
`license` alone.

```json
{
  "license": "GPL-3.0-or-later AND CC-BY-SA-4.0",
  "texinfo": { "dircategory": "HeroicLands", "license": "CC-BY-SA-4.0" }
}
```

The manual is dated by `SOURCE_DATE_EPOCH`, or by the last git commit.

#### Output

`<out>.texi` holds the header, the copying notice, the directory entry, the
title page, the Top node, the master menu with its detailed node listing, one
`@include` per chapter, and one unnumbered node for each index. Each chapter
file holds a chapter and everything below it. Node lines carry no
next, previous or up pointers; `texi2any` computes them. A node with children
ends with a menu of them. Text is written for Info, HTML and print: a
character the print fonts lack is replaced there by an ASCII stand-in or its
code point, and Info and HTML keep it.

The Top node holds the page's `description`, the package's links and the text
of the top page before its first heading; the headings that follow, which list
what the master menu already lists, stay out of it.

Markdown becomes the Texinfo a reader expects. A code span is `@option` for
`--name` or a single-letter `-x` (an affix such as `-print` is code), `@var`
for a lone `<name>`, and `@env` for an environment variable: a `$NAME` span, or
an all-capitals name with an underscore that the text calls an environment
variable (the words "environment variable" directly before or after it) or that
sits in the first column of a table with "environment" in a header. Other
capitalised names, such as an exported constant, are `@code`. A span that is
exactly a known program name (`npm`, `npx`, `node`, `git`, `docker`, `texi2any`,
`texi2pdf`, `makeinfo`, `package-build`) is `@command`; one that starts with a
program name and carries arguments is `@samp`. A span is `@file` when it is a
path or ends in a known file extension, and `@code` otherwise. An option written in plain text is `@option` as well, so
its dashes stay dashes. A `mailto:` link is `@email`. Options, environment
variables and commands also enter the variable index (`@vindex`) and the
program index (`@pindex`); the indexes appear when something fills them. Fenced code is `@example`,
`lisp` is `@lisp` and `verbatim` is `@verbatim`; quotations and GitHub alerts
are `@quotation`; lists, definition lists and pipe tables become `@itemize`,
`@enumerate`, `@table` and `@multitable`; images become `@image` and are copied
beside the manual; raw HTML becomes `@html`; footnotes are inline. A link to a
page in the manual becomes `@xref` after "See", `@pxref` in parentheses and
`@ref` otherwise. A link to a page outside the manual becomes `@url` when
that page declares a public address in its own front matter with
`url: https://...`, the anchor of the link appended, and is plain text
otherwise; either way it is reported. A
missing page or an unknown anchor is plain text and is reported. A table too wide to fit its columns becomes a
keyed `@table` and is reported.

#### Findings

Each finding is `file:line:column: severity: message`. An error stops the
build and nothing is written: a missing top page, a top page without
`parent: null`, an unusable `package.json`, and a configuration entry that
cannot be used. A marked page must belong to a configured manual:

> `docs/lost.md:1:1: error: the page has texinfo front matter but no chain of links through participating pages includes it in a configured manual`

A warning is reported, the manual is written, and the warnings that concern a
manual are written to its own `<out>.report.txt`:

> `docs/guides/setup.md:12:4: warning: link ../tools.md resolves to docs/tools.md, which does not exist`

> `docs/guides/setup.md:4:11: warning: the page is excluded: parent "nowhere" does not resolve to a page`

A top page that does not exist and two manuals with one output name are
reported at the entry's `page` key in `package-build.config.yaml`:

> `package-build.config.yaml:9:13: error: the top page docs/gone.md does not exist`

> ``package-build config: `packageBuild.texinfo` must be a list.``

> ``package-build config: `packageBuild.texinfo[<index>]` must be a mapping.``

> ``package-build config: `packageBuild.texinfo[<index>].<key>` is not a recognized key (expected one of: page, out, title).``

> ``package-build config: `packageBuild.texinfo[<index>].page` must be a Markdown page path relative to the documentation tree, such as `index.md`.``

> ``package-build config: `packageBuild.texinfo[<index>].page` names `<page>` more than once.``

> ``package-build config: `packageBuild.texinfo[<index>].out` must be a file name without an extension, of letters, digits, `.`, `_` and `-`.``

> ``package-build config: `packageBuild.texinfo[<index>].out` names `<out>` more than once.``

### `packageBuild.converterData`

Optional path for a browser converter's JSON data, relative to
`packageBuild.stageDir`. `package-build manifest` writes it during the module
build from the same consumer-authored encoding notes, selected fonts' glyph
metadata and language vocabulary that render native text. The path must stay
within the stage, end in `.json`, and name an
artifact other than `module.json`, `system.json` or `package.json`. Absolute
paths and parent traversal are refused. Omission writes no converter file.

```yaml
packageBuild:
  converterData: data/converter.json
```

The result is `build/stage/data/converter.json` with the default stage. It
ships with that stage in the release archive. See the
[data format](reference/format-details.md#converter-data-format) and
[browser API](api.md#browser-conversion).

> ``package-build config: `packageBuild.converterData` must be a non-empty string.``

> ``package-build config: `packageBuild.converterData` must name a JSON artifact within the build stage, such as data/converter.json.``

### Settlement population

Omitting `packageBuild.settlementPopulation` selects `mode: ceiling` with an
`urbanShare` of 0.1. This aggregate population policy requires listed and noted
settlements throughout the subordinate chain to fit within the territorial
population. Towns, cities, and metropolises must also fit within `urbanShare`,
a fraction from 0 to 1. For example, a territory of 10,000 permits up to 1,000
people in listed towns, cities, and metropolises.

```yaml
packageBuild:
  settlementPopulation:
    mode: ceiling
    urbanShare: 0.2
```

| Key                                            | Type                    | Required | Default                                  |
| ---------------------------------------------- | ----------------------- | -------- | ---------------------------------------- |
| `packageBuild.settlementPopulation.mode`       | `ceiling` or `complete` | no       | `ceiling`                                |
| `packageBuild.settlementPopulation.urbanShare` | number, 0 to 1          | no       | `0.1`; refused when `mode` is `complete` |

A package that lists a complete inventory selects `mode: complete`. Its listed
known total must not exceed the territorial population by more than five percent.
The lower allowance applies when every settlement population is known; unknown
populations are skipped. `urbanShare` is not accepted in complete mode. A total
outside these limits is a warning, and the build carries on.

For example, a configuration whose `packageBuild` section begins at line 10
rejects a fraction above 1:

```yaml
packageBuild:
  settlementPopulation:
    urbanShare: 1.2
```

```text
package-build.config.yaml:12:5: error: package-build config: `packageBuild.settlementPopulation.urbanShare` must be a finite fraction from 0 to 1.
```

The other refusals:

> ``package-build config: `packageBuild.settlementPopulation` must be a mapping.``

> ``package-build config: `packageBuild.settlementPopulation.mode` must be ceiling or complete.``

> ``package-build config: `packageBuild.settlementPopulation.urbanShare` is not allowed in complete mode.``

> ``package-build config: `packageBuild.settlementPopulation.<key>` is not a recognized key.``

---

## Every forbidden key, in one place

| Forbidden key                                                                                                                                   | Why                                                                                                                                                    |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `rootDir`                                                                                                                                       | Forbidden in a YAML configuration — always the file's own directory.                                                                                   |
| `foundryPackage`                                                                                                                                | Forbidden in a YAML configuration — always the adjacent `package.json` `name`.                                                                         |
| `homepage`                                                                                                                                      | Forbidden in a YAML configuration — always the adjacent `package.json`'s own `homepage`.                                                               |
| `author`                                                                                                                                        | Refused as an unknown key — the byline is the first entry of [`authors`](#authors).                                                                    |
| `packageBuild.manifest.authors`                                                                                                                 | Forbidden — derived from [`authors`](#authors), without each entry's `role`.                                                                           |
| `stats.systemId`                                                                                                                                | Forbidden in every configuration — derived from `packageKind`, `requiresSystem` or a lone declared system.                                             |
| `stats.systemVersion`                                                                                                                           | Forbidden in every configuration — derived from `package.json` (a system) or `systems:` / `relationships.systems` (a module).                          |
| `packageBuild.manifest.id`, `.version`, `.description`, `.url`, `.bugs`, `.manifest`, `.download`, `.compatibility`, `.relationships`, `.packs` | Forbidden — each is derived from `package.json` or the top level of `package-build.config.yaml`; see [`packageBuild.manifest`](#packagebuildmanifest). |
| `publish.site` (any value)                                                                                                                      | Refused — publication follows the authored content tree.                                                                                               |
| `packs`, `itemBuilders`, `docs`, `compatibility`, `relationships`, `systems`, `requiresSystem`, `stats`, `foundryPackage`                       | Forbidden in a `documentation` package — each describes a Foundry package this kind is not; see the key's own section for its located refusal message. |

### Command documentation check

`package-build docs commands` checks explicitly declared commands in authored
Markdown pages, and inspects runnable sources. It returns a nonzero status for
errors. Add a `commands` frontmatter list with `name` and exactly one of `script`
(an npm script name) or `file` (a repository-relative program path); an optional
`anchor` names a heading in the page. The same declarations supply the Info
command index when the page belongs to a manual.

A script or program that is deliberately left undocumented is waived through
[`exceptions`](#diagnostic-exceptions). The check is the `docs-commands` stage:
its `commands.script-*` rules take an npm script name as the address and its
`commands.program-*` rules take a repository-relative file path. Each entry
covers one rule, so a script that is both undeclared and runs an unresolved
target needs an entry for `commands.script-undeclared` and one for
`commands.script-unresolved`. A script whose `commands.script-undeclared`
finding an entry waives counts as a root, so the scripts it runs count as
reached. No exception covers a reference to a script or program that does not
exist.

For example, a maintainer-only script and a dispatcher with an operator-selected
executable can declare their reasons:

```yaml
exceptions:
  - rule: commands.script-undeclared
    address: repair-local-cache
    reason: Repairs a maintainer's disposable local cache.
  - rule: commands.program-unresolved
    address: tools/dispatch.mjs
    reason: The operator supplies the executable at runtime.
```

The command audits these entries, as [Auditing and the run summary](#auditing-and-the-run-summary)
describes: an entry whose address names no npm script or repository file is
`config.exception-unmatched`, and one that suppressed nothing is
`config.exception-unused`. A documented npm script needs no exception for a
dynamic executable. Dynamic calls do not establish references to other scripts
or programs; declare those commands separately when they are part of the
package's supported command surface.

Public scripts have no incoming npm edge, or invoke multiple distinct scripts.
A reachable single-step script can be internal. Lifecycle scripts and scripts
invoked by CI, hooks or source can be roots; isolated cycles are not roots.
Runnable programs under `scripts/`, `utils/` and `tools/` need a reference from
npm scripts, workflows, hooks, source or command declarations. Tests and helper
libraries are excluded from this program inventory. A shebang, a direct-entry
guard or a top-level executable statement identifies a program in a supported
language; a library outside those folders is not a program candidate.

Document commands intended for contributors in this package's own command
reference. Keep one-off utilities too small to document under `contrib/`, with a
README explaining their purpose and use. Programs there are not checked; every
populated `contrib/` directory needs its own README. A script with no intended
use does not belong in the repository.

The check follows literal shell commands, npm invocations and supported static
JavaScript and Python imports and process calls. Files outside the program
folders, including libraries, hooks and workflows, supply resolvable references
without requiring exceptions for dynamic code or unsupported syntax. Unsupported
workflow shells supply no references. A supporting source's missing target is
an error when it names a program under `scripts/`, `utils/` or `tools/`.
References from npm commands and scoped programs validate their known targets;
command declarations validate every declared script or program.

The analysis respects literal working directories and shell options. Bash
`[[ ... ]]` operands, including regular expressions, are data; commands in the
surrounding branches still supply references. Executable substitutions inside
these conditions, dynamic working directories, opaque process options and
unsupported syntax require an exception only for scoped programs.
Inline language programs and general shell evaluation are outside the analysis.
An unresolved expression never creates an assumed reference.
