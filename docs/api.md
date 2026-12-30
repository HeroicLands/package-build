---
shortcode: api
name: { full: "API reference" }
type: doc
subType: reference
texinfo: { parent: homepage-root, after: [diagnostics] }
---

# API reference

`@heroiclands/package-build` exposes its programmatic surface through
subpath entries, declared in `package.json`'s `exports` map. An export is a
supported contract when it belongs to a fixed subpath entry other than the
`engine`, `sohl` and `hm3` namespaces, or to a module that
[Reachable modules](#reachable-modules) marks supported; a member of an
`engine`, `sohl` or `hm3` namespace takes the status of the module it comes
from. A function documented here under an internal module is documented but is
not a supported contract.

Rule functions take source text or already-loaded data and return findings or
values. That lets one rule set serve a lint script, a build step and a unit
test without tying diagnostics to a particular reporter. Context builders,
content walks, site rendering, and packaging functions read or write files as
their signatures and descriptions state.

This reference is organized by subpath entry, matching how a consumer
imports: `import * as engine from "@heroiclands/package-build/engine"` reads
the engine namespaces directly, while `import { engine } from
"@heroiclands/package-build"` reaches the same namespaces one level deeper,
as a property of the root import. Each export's row states its signature,
what it returns, and when a caller reaches for it — sourced from the
export's own JSDoc.

## `.` — the package root

`@heroiclands/package-build` — the shared toolchain for building and shipping a HeroicLands **Foundry package**, content and all. Importing the bare package name re-exports the content configuration contract plus every namespace documented below, so a consumer that wants the whole surface under one import can use this entry instead of reaching for each subpath individually.

```js
import { defineConfig, engine, sohl } from "@heroiclands/package-build";

const config = defineConfig({
  rootDir: import.meta.dirname,
  contentPackage: "example",
  foundryPackage: "example",
  packageKind: "modules",
  stats: { lastModifiedBy: "examplebuilder00" },
  packs: [{ name: "items", type: "Item" }],
  compatibility: { minimum: "14.359" },
});
const { addressSlug } = engine.contentAddress;
console.log(addressSlug({ type: "weapongear", shortcode: "dagger" })); // "weapongear-dagger"
```

| Export                | What it is                        |
| --------------------- | --------------------------------- |
| `defineConfig`        | Function — see `./content-config` |
| `PACKAGE_KINDS`       | Const — see `./content-config`    |
| `PACK_DOCUMENT_TYPES` | Const — see `./content-config`    |
| `engine`              | Namespace — see `./engine`        |
| `sohl`                | Namespace — see `./sohl`          |
| `manifest`            | Namespace — see `./manifest`      |
| `bundle`              | Namespace — see `./bundle`        |
| `stage`               | Namespace — see `./stage`         |
| `release`             | Namespace — see `./release`       |
| `deploy`              | Namespace — see `./deploy`        |
| `container`           | Namespace — see `./container`     |
| `e2e`                 | Namespace — see `./e2e`           |
| `lang`                | Namespace — see `./lang`          |
| `coverage`            | Namespace — see `./coverage`      |
| `templates`           | Namespace — see `./templates`     |

`hm3` is **not** re-exported from the root — import `@heroiclands/package-build/hm3` directly.

## `./engine`

The package-agnostic half of the toolchain: everything that knows how a
HeroicLands content tree is shaped, but nothing about any particular game
system's data model. The content walk, frontmatter parsing, table
generation, wikilink resolution, id and folder derivation, the link
manifest and the web-address rule, `BasePackCompiler`, and the generic
Foundry document compilers (journals, macros, scenes) all live here.

**Modules in the engine barrel are re-exported as namespaces.** Several
namespaces deliberately re-export a neighbour's symbol so a caller keeps one
import path — `helpers` re-exports the frontmatter readers and `makeId`;
`wikilinks` re-exports the pack router. Flattened, every such name would
become an ambiguous star export and vanish from this barrel silently.

**Every module is also reachable as its own entry point** —
`@heroiclands/package-build/engine/<module>` (e.g.
`@heroiclands/package-build/engine/content-address`) — which is how a build
that needs one thing avoids loading the whole pipeline.

```js
import { engine } from "@heroiclands/package-build";
// or, to load only what is needed:
import * as contentAddress from "@heroiclands/package-build/engine/content-address";

const { addressSlug } = engine.contentAddress;
console.log(addressSlug({ type: "weapongear", shortcode: "dagger" }));
// -> "weapongear-dagger"
```

### `engine.ids`

Deterministic document ids, derived by hashing rather than stored, so compile passes that cannot see each other's output still agree on an id. Also holds the pack-name vocabulary — which content type compiles into which conventional pack and document type.

| Export           | Signature                                        | Returns                                                        | Use it when                                                                                |
| ---------------- | ------------------------------------------------ | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `makeId`         | `makeId(namespace, value)`                       | `string` — a 16-character hexadecimal Foundry id               | deriving a stable id from a namespace and a value, e.g. a heading id when none is supplied |
| `MAP_TYPES`      | `const MAP_TYPES`                                | —                                                              | enumerating the content types that compile into a Foundry `Scene`                          |
| `isMapType`      | `isMapType(type?)`                               | `boolean`                                                      | asking whether a content note's type compiles into a Scene                                 |
| `MAP_SUBTYPES`   | `const MAP_SUBTYPES`                             | —                                                              | reading the map subTypes, each of which carries an exported Scene                          |
| `JOURNAL_TYPES`  | `const JOURNAL_TYPES`                            | —                                                              | enumerating content types whose whole document _is_ a JournalEntry                         |
| `NO_PACK`        | `const NO_PACK`                                  | —                                                              | spelling the `pack:` value (`none`) that routes a note's document into no compendium       |
| `PACK_BY_TYPE`   | `const PACK_BY_TYPE`                             | —                                                              | looking up the conventional pack name and document type for a content type                 |
| `ITEM_PACK`      | `const ITEM_PACK`                                | —                                                              | naming the pack every open-set item type compiles into by default                          |
| `packForType`    | `packForType(type)`                              | `{pack, docType}`                                              | resolving the pack and document type an item type's documents live in                      |
| `compendiumUuid` | `compendiumUuid(packageId, type, id, packName?)` | `string` — `Compendium.<packageId>.<pack>.<DocumentType>.<id>` | composing a document's full compendium UUID in the one place it is spelled                 |
| `pageUuid`       | `pageUuid(entryUuid, pageId)`                    | `string` — the page's UUID                                     | composing the UUID of a JournalEntry page                                                  |

### `engine.formatGenerated`

`formatGenerated(text, filepath)` returns a promise for text formatted with
the Prettier configuration that applies to the destination path. Generators
can write the result directly without introducing formatting drift.

| Export            | Signature                               | Returns           | Use it when                   |
| ----------------- | --------------------------------------- | ----------------- | ----------------------------- |
| `formatGenerated` | `async formatGenerated(text, filepath)` | `Promise<string>` | writing a generated text file |

### `engine.systemBlock`

The per-system frontmatter block: how one note feeds more than one game system through properties named after that system (`<system>.system`, `<system>.type`, `<system>.img`, `<system>.items` on actors). Resolves a field's value through the destination, the block and the declared shared source in that order, and merges an authored `<system>.system` onto a compiler-built one without disturbing what the builder already wrote.

| Export                      | Signature                                            | Returns                                | Use it when                                                                                                                  |
| --------------------------- | ---------------------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `SYSTEM_DATA_KEY`           | `const SYSTEM_DATA_KEY`                              | —                                      | naming the key inside a system block whose contents are the system's own vocabulary                                          |
| `BLOCK_DOCUMENT_PROPERTIES` | `const BLOCK_DOCUMENT_PROPERTIES`                    | —                                      | mapping a system-block key to the document property it becomes                                                               |
| `BLOCK_DIRECTIVES`          | `const BLOCK_DIRECTIVES`                             | —                                      | recognizing a build directive (e.g. `pack`) that names no document property                                                  |
| `SYSTEM_BLOCK_KEYS`         | `const SYSTEM_BLOCK_KEYS`                            | —                                      | enumerating every key any system block may carry                                                                             |
| `setPath`                   | `setPath(target, dotted, value)`                     | `object` — `target`, for chaining      | writing a value at a dotted path in a document's `system` block                                                              |
| `systemBlock`               | `systemBlock(fm, block)`                             | `Record<string, unknown> \| undefined` | reading one system's whole block off a note, or nothing when it is absent or malformed                                       |
| `carriesSystemBlock`        | `carriesSystemBlock(fm, block)`                      | `boolean`                              | deciding whether a pack that declares a system should compile a note at all                                                  |
| `systemData`                | `systemData(fm, block)`                              | `Record<string, unknown>`              | reading a system block's `system` sub-block, `{}` when absent                                                                |
| `blockField`                | `blockField(fm, block, key, defaultValue?)`          | the value                              | reading a key from one system's block, falling back to the top level                                                         |
| `sharedProperty`            | `sharedProperty(fm, source, defaultValue?)`          | the value                              | reading a shared top-level property by a possibly-dotted path, blind to every system block                                   |
| `blockProperty`             | `blockProperty(fm, block, key, defaultValue?)`       | the value                              | reading a property a system block may override, else the shared top-level one                                                |
| `resolveDataProperty`       | `resolveDataProperty(fm, block, key, defaultValue?)` | `{value, from}`                        | resolving a shared `data:` key every type accepts — a system override, then shared `data` — and reporting which one answered |
| `blockDataProperty`         | `blockDataProperty(fm, block, key, defaultValue?)`   | the value                              | `resolveDataProperty`'s value alone, in the same order                                                                       |
| `inBlockKey`                | `inBlockKey(field)`                                  | `string \| undefined`                  | finding the key a field is authored at inside a system block — none for a name that is a path into `data:`                   |
| `authoredKey`               | `authoredKey(name)`                                  | `string`                               | reading a shared source as the key an author writes, without the `data:` container holding it                                |
| `resolveFieldValue`         | `resolveFieldValue(field, fm, { block } = {})`       | `{value, from}`                        | resolving one declared field against a note, in the declared source order                                                    |
| `systemDataPaths`           | `systemDataPaths(data, prefix?)`                     | `string[]`                             | listing every path a note authors under `<system>.system`, containers included                                               |
| `undeclaredPaths`           | `undeclaredPaths(data, declared, prefix?)`           | `string[]`                             | finding authored paths a system's published schema does not declare                                                          |
| `unknownBlockKeys`          | `unknownBlockKeys(fm, block, { known })`             | `string[]`                             | finding keys directly under a system block that neither this format nor the system recognizes                                |
| `claimedPaths`              | `claimedPaths(fields?)`                              | `Set<string>`                          | listing the exact `system` paths a field declaration writes, for `mergeSystemData`                                           |
| `mergeSystemData`           | `mergeSystemData(built, fm, { block, claimed })`     | `object` — `built`, for chaining       | merging a note's `<system>.system` verbatim onto a built `system` block                                                      |

### `engine.codeFences`

Where code lives in a markdown body, so a rewriter can leave it alone. Every build-time rewriter that pattern-matches a body needs to know where code is, or a source listing that happens to contain the rewriter's own syntax is silently corrupted.

| Export                | Signature                                                   | Returns                                     | Use it when                                                                                  |
| --------------------- | ----------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `FENCE_LINE`          | `const FENCE_LINE`                                          | —                                           | matching a fence line, capturing its indent, marker, and info string                         |
| `parseHeaderArgs`     | `parseHeaderArgs(info)`                                     | `{language, args, problems, problemRules?}` | reading a fence's language and braced attributes; `problemRules` identifies each problem     |
| `codeRegions`         | `codeRegions(markdown, { spans } = {})`                     | `Array<{start, end}>`                       | getting every code region in a markdown body as character offsets                            |
| `replaceOutsideCode`  | `replaceOutsideCode(markdown, pattern, replacer, options?)` | `string` — the rewritten body               | running `String.prototype.replace` while skipping anything inside code                       |
| `matchAllOutsideCode` | `matchAllOutsideCode(markdown, pattern, options?)`          | `Array<RegExpMatchArray>`                   | running `String.prototype.matchAll` while skipping anything inside code                      |
| `protectCode`         | `protectCode(body, transform)`                              | `string` — the transformed body             | running an arbitrary transform over a body while restoring every code run verbatim afterward |

### `engine.frontmatter`

Frontmatter readers: pure functions that read a content note's `sohl:` block and normalize what they find. A dependency-free leaf module — its only import is a frozen constants list — so the item-type registry can use these readers without pulling in `helpers.mjs` and the wikilink cycle behind it.

| Export                  | Signature                                                       | Returns                     | Use it when                                                                            |
| ----------------------- | --------------------------------------------------------------- | --------------------------- | -------------------------------------------------------------------------------------- |
| `getFrontmatter`        | `getFrontmatter(fm, key, defaultValue?)`                        | the value or `defaultValue` | resolving a dotted frontmatter key (e.g. `"name.full"`) into its nested value          |
| `sohlField`             | `sohlField(fm, key, defaultValue?)`                             | the value                   | reading a key from `fm.sohl`, dotted notation supported, falling back to the top level |
| `sohlSystemField`       | `sohlSystemField(fm, to, defaultValue?, { name, shared } = {})` | the value                   | reading a `sohl:` field by also checking its destination position                      |
| `resolveCharges`        | `resolveCharges(fm)`                                            | `{value, max}`              | resolving the `charges` block shared by Mystery and Mystical Ability items             |
| `resolveSkillAptitudes` | `resolveSkillAptitudes(fm, ctx?)`                               | `Record<string, number>`    | resolving an item's `skillAptitudes` selector → modifier map                           |
| `resolveRelation`       | `resolveRelation(fm, ctx?)`                                     | `Record<string, string>`    | resolving an affiliation's `relation` map of standings toward other affiliations       |
| `requireSubType`        | `requireSubType(fm, ctx?)`                                      | `string`                    | reading a mandatory `subType`, throwing when it is absent or blank                     |
| `parseValueDesc`        | `parseValueDesc(raw)`                                           | a normalized threshold list | parsing the `valueDesc` / threshold array format, either string or object form         |
| `folderField`           | `folderField(fm)`                                               | `{value, isAddress}`        | reading the compendium folder a note names, as its address                             |

### `engine.contentTree`

Whether a content tree has anything to compile. The pack build's worst failure is a success on nothing — an absent or empty tree that compiles zero documents and ships empty compendiums with no error — so this is the empty-tree guard's evidence.

| Export              | Signature                 | Returns                                                  | Use it when                                                      |
| ------------------- | ------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------- |
| `countContentNotes` | `countContentNotes(root)` | `number` — `.md` note count, `0` when the tree is absent | guarding a build against a content tree that resolves to nothing |

### Item field declarations

Item builders can use `FieldSpec` declarations from `engine/field-spec`.
`readFieldEntry(field, fm, { block })` resolves the raw value once and returns
`{value, from}`. Its optional `validate(raw, context)` callback runs before
`read(raw, context)` and accepts by returning normally or rejects by throwing an
`Error`. Both callbacks receive the same `{fm, field, from, block}` context;
`from` identifies the selected system, block, shared, or default source.
Validation includes defaults and explicit nulls, is pure, and does not transform
the value. An error may carry a `keyPath` array locating its authored YAML field.
Frontmatter lint calls `validate` with the same resolved context and reports
that error at its location, without calling `read`. A declaration without
`validate` retains its ordinary coercion and lint behavior. Constant `value`
fields have no authored source and skip both callbacks.

### `engine.packConfig`

The consuming repository's resolved `package-build.config.yaml`: the content package, the Foundry package and its kind, every path, the `_stats` identity, item-type membership and the pack list — read on call rather than hoisted at import, so importing this package never requires a configuration to exist.

| Export                 | Signature                                    | Returns                       | Use it when                                                                                               |
| ---------------------- | -------------------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------- |
| `CONFIG_BASENAME`      | `const CONFIG_BASENAME`                      | —                             | naming the stem every consuming repository declares its build under                                       |
| `CONFIG_FILENAMES`     | `const CONFIG_FILENAMES`                     | —                             | listing the file names a configuration may be written as                                                  |
| `findConfigFile`       | `findConfigFile(from)`                       | `string \| undefined`         | finding the nearest configuration file at or above a directory                                            |
| `resolveConfigFile`    | `resolveConfigFile({ cwd, moduleDir } = {})` | `{path, fromCwd, fromModule}` | asking which configuration file a build launched here would read, without loading it                      |
| `warnsOfIgnoredConfig` | `warnsOfIgnoredConfig(found, moduleDir?)`    | `boolean`                     | deciding whether a build ignores a configuration its toolchain walk found, other than the toolchain's own |
| `locateConfigError`    | `locateConfigError(err, configPath?)`        | the decorated error           | attaching the position of the key a configuration error names                                             |
| `configFromData`       | `configFromData(data, configPath)`           | `ContentBuildConfig`          | turning a parsed YAML configuration into the frozen one the engine reads                                  |
| `loadPackConfig`       | `loadPackConfig()`                           | `ContentBuildConfig`          | reading the consuming repository's resolved, frozen configuration                                         |
| `configSourcePath`     | `configSourcePath(config)`                   | `string \| undefined`         | locating this exact resolved configuration; absent for objects created only in memory                     |
| `packConfigPath`       | `packConfigPath()`                           | `string`                      | naming the file `loadPackConfig` resolved the configuration from, for a diagnostic                        |
| `readPackConfig`       | `readPackConfig(configPath)`                 | `ContentBuildConfig`          | reading the configuration one named file declares, unmemoised                                             |

Pass the resolved configuration to render and index operations that work with a specific repository.

### `engine.packRouter`

Which pack a note's document lands in, when a document type has more than one configured pack — the routing a repository needs once it ships more than one pack per document type (editorial grouping like "Core Spells" and "Expanded Spells").

| Export             | Signature                              | Returns                    | Use it when                                                                                       |
| ------------------ | -------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------- |
| `PackRoutingError` | `class PackRoutingError extends Error` | —                          | catching a note that cannot be routed to any configured pack                                      |
| `PACK_FIELD`       | `const PACK_FIELD`                     | —                          | naming the frontmatter field a note declares its pack in                                          |
| `NO_PACK`          | `const NO_PACK`                        | —                          | spelling the `pack:` value (`none`) that routes a note's document into no compendium              |
| `declaresNoPack`   | `declaresNoPack(fm, system?)`          | `boolean`                  | asking, without a router, whether a note declares `pack: none` for one system's document          |
| `createPackRouter` | `createPackRouter(packs)`              | `{resolve, resolveOrNull}` | building a router for one configured pack list, purely, for testing without a config file on disk |
| `routerFor`        | `routerFor(config)`                    | the router                 | getting the router for a resolved configuration, built once per configuration                     |
| `packRouter`       | `packRouter()`                         | the router                 | asking, as every module that emits a UUID does, where a note's document lives                     |

### `engine.noteClaims`

Which note types a configuration compiles at all, and the two findings that follow: a note no pack would claim, and a note that loses a document while the rest of it compiles.

| Export                     | Signature                                                            | Returns               | Use it when                                                                                                                                   |
| -------------------------- | -------------------------------------------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEVER_PACKED_TYPES`       | `const NEVER_PACKED_TYPES`                                           | —                     | enumerating note types that compile into no compendium document by design                                                                     |
| `DOCUMENTATION_NOTE_TYPES` | `const DOCUMENTATION_NOTE_TYPES`                                     | —                     | reading the whole note vocabulary a `documentation` package may use — `doc` and `homepage`, both already pages rather than compendium entries |
| `DERIVED_PACKED_TYPES`     | `const DERIVED_PACKED_TYPES`                                         | —                     | enumerating note types that reach a pack by a route other than the pack router                                                                |
| `noteTypesClaimedBy`       | `noteTypesClaimedBy(docType, sources?)`                              | `ReadonlySet<string>` | listing the note types a pass of one document type would claim                                                                                |
| `CLAIMABLE_DOCUMENT_TYPES` | `const CLAIMABLE_DOCUMENT_TYPES`                                     | —                     | enumerating every Foundry document class `noteTypesClaimedBy` answers for                                                                     |
| `documentClassesFor`       | `documentClassesFor(type, sources?, { hasProse } = {})`              | `string[]`            | listing every document class a note of one type compiles into                                                                                 |
| `claimedNoteTypes`         | `claimedNoteTypes(config?, sources?)`                                | `ReadonlySet<string>` | finding every note type some pack in a configuration would compile                                                                            |
| `noteTypeVocabulary`       | `noteTypeVocabulary(sources?)`                                       | `ReadonlySet<string>` | finding every note type this build knows, whatever one repository configures                                                                  |
| `unclaimedNoteFindings`    | `unclaimedNoteFindings(config?, sources?, { records, parsed } = {})` | one finding per note  | reporting every note in a content tree that no configured pack would compile                                                                  |

### `engine.folderNotes`

Folders, authored as notes rather than bespoke `*-folders.yaml` configuration, so a folder's parent is an address the link resolver already understands, its id is derived like any other document's, and an unclaimed folder is a finding like any other unclaimed note.

| Export                 | Signature                                             | Returns                                         | Use it when                                                                           |
| ---------------------- | ----------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------- |
| `FOLDER_TYPE`          | `const FOLDER_TYPE`                                   | —                                               | naming the note type a folder is authored as                                          |
| `FOLDER_ID_NAMESPACE`  | `const FOLDER_ID_NAMESPACE`                           | —                                               | naming the id namespace a derived folder id is hashed under                           |
| `DEFAULT_PARENT`       | `const DEFAULT_PARENT`                                | —                                               | naming the key a per-pack `parent` map uses for "everywhere else"                     |
| `bareAddress`          | `bareAddress(value)`                                  | `string \| null`                                | stripping wikilink brackets and a label off an authored `parent` value                |
| `folderAddress`        | `folderAddress(pkg, shortcode)`                       | `string` — `<pkg>-none-folder-<shortcode>`      | composing the canonical address of a folder note                                      |
| `folderDocId`          | `folderDocId(pkg, shortcode)`                         | `string` — the folder's 16-character Foundry id | deriving the Foundry `_id` a folder note's documents file under                       |
| `collectFolderNotes`   | `collectFolderNotes(notes, pkg)`                      | `FolderNote[]`                                  | collecting every folder note in a content tree, in walk order                         |
| `buildFolderNoteIndex` | `buildFolderNoteIndex(folders)`                       | `{byKey, folders, resolve, ancestorsOf, ...}`   | indexing folder notes by every form an author may address one by, checking invariants |
| `folderDocument`       | `folderDocument(folder, parent, documentType, stats)` | `object` — the Folder document                  | compiling the Foundry `Folder` document one folder note produces for one pack         |

### `engine.contentPackage`

Which content package this repository compiles, and which Foundry package ships it — both derived from `package-build.config.yaml`, exposed as the import path link resolution and the compilers have always used.

| Export             | Signature            | Returns                                    | Use it when                                                                                   |
| ------------------ | -------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `contentPackage`   | `contentPackage()`   | `string` — the configured `contentPackage` | naming the address namespace every note in this repository publishes under                    |
| `foundryPackageId` | `foundryPackageId()` | `string` — the configured `foundryPackage` | naming the Foundry package these packs ship in and the first segment of every compendium UUID |

### `engine.notePackage`

Which content package a note belongs to: the repository's configured `contentPackage`, and nothing a note itself may declare — a property of the repository, never a per-note selector.

| Export                    | Signature                                                              | Returns                                      | Use it when                                                                              |
| ------------------------- | ---------------------------------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `searchableFrontmatter`   | `searchableFrontmatter(fm, configured?)`                               | frontmatter with the derived package present | making a note's package visible to a generated table search, though no note declares one |
| `assertNoDeclaredPackage` | `assertNoDeclaredPackage(fm, { file, absPath, configured, raw } = {})` | throws                                       | refusing a note that declares `package:` at all, present or empty                        |

### `engine.runtimeOnlyFields`

Schema fields a note may never author, because the document writes them during play rather than at compile time — a permanent part of a type's schema that is simply not content.

| Export                      | Signature                                                               | Returns       | Use it when                                                                                  |
| --------------------------- | ----------------------------------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------- |
| `runtimeOnlyMessage`        | `runtimeOnlyMessage(key, field, file?)`                                 | `string`      | building the shared message every caller reports for an authored runtime-only field          |
| `authoredRuntimeOnlyFields` | `authoredRuntimeOnlyFields(fm, fields?, { block } = {})`                | `FieldSpec[]` | listing the runtime-only fields a note actually writes, in declaration order                 |
| `runtimeOnlyIn`             | `runtimeOnlyIn(data, fields?)`                                          | `FieldSpec[]` | asking the same question of a `system` block directly, e.g. an actor's embedded item entries |
| `assertNoRuntimeOnlyFields` | `assertNoRuntimeOnlyFields(fm, fields?, { block, file, absPath } = {})` | throws        | refusing a note that authors any of its type's runtime-only fields                           |

### `engine.derivedFields`

`system` keys a note may never author, because the compiler writes them from the note itself — the third of three refusals that read alike (a note says one thing, the build does another) but state different facts about why the key is off limits.

| Export                  | Signature                                                         | Returns         | Use it when                                                                  |
| ----------------------- | ----------------------------------------------------------------- | --------------- | ---------------------------------------------------------------------------- |
| `derivedMessage`        | `derivedMessage(key, from, file?)`                                | `string`        | building the shared message every caller reports for an authored derived key |
| `authoredDerivedKeys`   | `authoredDerivedKeys(fm, keys?, { block } = {})`                  | `{key, from}[]` | listing the derived keys a note actually writes, in declaration order        |
| `derivedIn`             | `derivedIn(data, keys?)`                                          | `{key, from}[]` | asking the same question of a `system` block directly                        |
| `assertNoDerivedFields` | `assertNoDerivedFields(fm, keys?, { block, file, absPath } = {})` | throws          | refusing a note that authors any key its compiler derives                    |

### `engine.homepage`

The package homepage: a note that compiles to a page rather than a compendium document, hand-authored at the conventional shortcode `root`, checked for its address fields and for uniqueness across the tree.

| Export                       | Signature                                                     | Returns                        | Use it when                                                                                                      |
| ---------------------------- | ------------------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `HOMEPAGE_TYPE`              | `const HOMEPAGE_TYPE`                                         | —                              | naming the note type that compiles to the package homepage                                                       |
| `HOMEPAGE_FIELDS`            | `const HOMEPAGE_FIELDS`                                       | —                              | declaring what a homepage note may write under `sohl:` — nothing                                                 |
| `HOMEPAGE_SHORTCODE`         | `const HOMEPAGE_SHORTCODE`                                    | —                              | naming the shortcode a package front page conventionally takes                                                   |
| `isHomepage`                 | `isHomepage(fm)`                                              | `boolean`                      | checking whether a note's frontmatter declares the homepage type                                                 |
| `HOMEPAGE_REFUSED_FIELDS`    | `const HOMEPAGE_REFUSED_FIELDS`                               | —                              | naming the top-level fields a homepage refuses, and what each would decide                                       |
| `checkHomepageAddressFields` | `checkHomepageAddressFields(fm, { isAuthored } = {})`         | one finding per issue          | checking what the address rule says about one homepage note's top-level fields                                   |
| `checkHomepageCount`         | `checkHomepageCount(found, { contentBase, contentPackage })`  | one finding per offending note | requiring exactly one homepage note in a content tree                                                            |
| `homepageTitle`              | `homepageTitle(fm, config)`                                   | `string`                       | resolving the title a homepage publishes under, defaulting to the package's manifest title, then to `site.title` |
| `homepageFrontmatter`        | `homepageFrontmatter(fm, { contentPackage, title, related })` | `object`                       | assembling the frontmatter a homepage publishes with, note plus derived values                                   |
| `homepageAddresses`          | `homepageAddresses(body?)`                                    | `Array<{field, url, kind}>`    | finding every address a homepage carries — the markdown links in its body                                        |

### `engine.noteSchemas`

The note types the engine itself declares — vocabulary that is a fact about the note format rather than about any game system. `sohl/note-schemas.mjs` (and any other system) declares its own half separately.

| Export                | Signature                   | Returns | Use it when                                                                       |
| --------------------- | --------------------------- | ------- | --------------------------------------------------------------------------------- |
| `ENGINE_NOTE_SCHEMAS` | `const ENGINE_NOTE_SCHEMAS` | —       | looking up every engine-level content type and what a note of that type may write |

### `engine.noteVocabulary`

`DataFieldSpec.nullText` declares the infobox text for an explicitly authored null. The place `government` field uses “Complete anarchy”; omitted fields remain absent. Its Address targets must be affiliations.

`DataFieldSpec.accepts` on an `address-or-string` field, such as a settlement's `holder`, lists the Address types a written string is looked up as. The infobox shows a string naming a note of one of those types as that note's name, linked in every medium that links a note, and shows any other string as written.

An addressed content note accepts exactly these top-level keys, in this order: `shortcode`, `name`, `type`, `subType`, `description`, `tags`, `texinfo`, `commands`, `data`, `dnd5e`, `hm3`, `sohl`. A key outside this list is an error at its own line. The system blocks are one per system the address vocabulary recognizes, sorted by name after the fixed keys, so a further system is a change to `SYSTEM_IDS` alone. No dnd5e-specific document types are declared. Within that shape, the closed vocabularies are the `data:` container and each type's `subType`.

| Export                    | Signature                                     | Returns                                         | Use it when                                                                                                                   |
| ------------------------- | --------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `DRAFT_TAG`               | `const DRAFT_TAG`                             | —                                               | naming the declared tag that marks a note as unfinished                                                                       |
| `GM_TAG`                  | `const GM_TAG`                                | —                                               | naming the declared tag that marks a published GM spoiler                                                                     |
| `BEING_ARCHETYPES`        | `const BEING_ARCHETYPES`                      | `Readonly<Record<string, string>>`              | looking up the case-sensitive being archetypes and their meanings                                                             |
| `BEING_LOOK_VOCABULARY`   | `const BEING_LOOK_VOCABULARY`                 | `Readonly<Record<string, readonly LookWord[]>>` | reading the closed words a being's gender, frame and appearance take, each with its label and meaning, keyed by `data:` field |
| `NOTE_VOCABULARY`         | `const NOTE_VOCABULARY`                       | —                                               | looking up, per content type, its `data:` field list and its closed `subType` values                                          |
| `NOTE_TOP_LEVEL_FIELDS`   | `const NOTE_TOP_LEVEL_FIELDS`                 | `readonly TopLevelFieldSpec[]`                  | reading the top-level keys a note accepts, in formatted order, with what each one means                                       |
| `NOTE_TOP_LEVEL_KEYS`     | `const NOTE_TOP_LEVEL_KEYS`                   | `readonly string[]`                             | reading just the key names, in the order the formatter writes them                                                            |
| `NOTE_TOP_LEVEL_KEY_SET`  | `const NOTE_TOP_LEVEL_KEY_SET`                | `ReadonlySet<string>`                           | testing whether a top-level key is one the note format declares                                                               |
| `SHARED_DATA_FIELDS`      | `const SHARED_DATA_FIELDS`                    | `readonly DataFieldSpec[]`                      | reading the `data:` keys every type accepts, whatever it is — the art slots legal everywhere                                  |
| `EVENTS_FIELD`            | `const EVENTS_FIELD`                          | `DataFieldSpec`                                 | reading the one `events` declaration that `lore`, `place` and `affiliation` share, with its check                             |
| `DECLARED_TAGS`           | `const DECLARED_TAGS`                         | —                                               | looking up the tags a note type may declare, grouped                                                                          |
| `declaredTags`            | `declaredTags(type, groups?)`                 | `readonly string[]`                             | reading the declared tags a note of a type may carry, flattened                                                               |
| `applicableTagGroups`     | `applicableTagGroups(type, groups?)`          | `object[]`                                      | reading the declared tag groups that apply to a note type                                                                     |
| `exclusiveTagGroups`      | `exclusiveTagGroups(type, groups?)`           | `Array<{slot, tags}>`                           | reading single-valued tag slots declared for a note type                                                                      |
| `hasTag`                  | `hasTag(fm, tag)`                             | `boolean`                                       | checking whether a note carries a given tag, whatever scalar-or-list form it was authored in                                  |
| `isDraftNote`             | `isDraftNote(fm)`                             | `boolean`                                       | checking whether a note is tagged as an unfinished draft                                                                      |
| `isGmNote`                | `isGmNote(fm)`                                | `boolean`                                       | checking whether a note is tagged as a published GM spoiler                                                                   |
| `subTypeCharsetMessage`   | `subTypeCharsetMessage(value)`                | `string`                                        | building the message for a `subType` outside the address charset                                                              |
| `typeCharsetMessage`      | `typeCharsetMessage(type)`                    | `string`                                        | building the message for a `type` outside the address charset                                                                 |
| `assertVocabularyCharset` | `assertVocabularyCharset(vocabulary, where?)` | throws                                          | refusing a vocabulary declaration whose type or subType breaks the address charset                                            |
| `dataFields`              | `dataFields(type, vocabulary?)`               | `readonly DataFieldSpec[] \| undefined`         | looking up the `data:` keys a note type may carry                                                                             |
| `subTypes`                | `subTypes(type, vocabulary?)`                 | `readonly string[] \| null \| undefined`        | looking up the closed `subType` values a note type declares                                                                   |

### `./engine/see-also`

Import `@heroiclands/package-build/engine/see-also` for the deliberate
cross-references declared by `data.seeAlso`. Entries preserve authored order;
the caller supplies the medium's reference resolver and link renderer.

| Export            | Signature                                            | Returns                       | Use it when                                                         |
| ----------------- | ---------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------- |
| `checkSeeAlso`    | `checkSeeAlso(note, { index, addressContext } = {})` | `object[]`                    | locating malformed, unresolved, duplicate or self references        |
| `seeAlsoEntries`  | `seeAlsoEntries(fm, resolve)`                        | `object[]`                    | resolving names and destinations with optional glosses              |
| `seeAlsoMarkdown` | `seeAlsoMarkdown(entries, link, level?)`             | `string`                      | emitting an ordered See also section, empty when no entries resolve |
| `seeAlsoWebLink`  | `seeAlsoWebLink(entry)`                              | `string`                      | writing a resolved book reference as a Markdown link                |
| `seeAlsoPages`    | `seeAlsoPages(pages, resolve)`                       | `Map<string, RelatedEntry[]>` | deriving ordered site connections for both builds and live previews |

### `engine.infobox`

The declared infobox: what a note's summary panel holds, decided once and rendered by each medium. The note box's fields are the type's own `data:` vocabulary, in its declared order, so a key added to a type appears everywhere with no second edit; the overlay declares only the label and the handful of keys that carry no row.

| Export                    | Signature                                                                                        | Returns                     | Use it when                                                                            |
| ------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------- | -------------------------------------------------------------------------------------- |
| `INFOBOX_LAYOUTS`         | `const INFOBOX_LAYOUTS`                                                                          | —                           | looking up the four section layouts and the property each carries its content in       |
| `INFOBOX_VALUE_KINDS`     | `const INFOBOX_VALUE_KINDS`                                                                      | —                           | enumerating what a row's value may be                                                  |
| `DURATION_LABELS`         | `const DURATION_LABELS`                                                                          | —                           | naming a duration pair — the roll and the flat number of seconds — in either overlay   |
| `GEAR_UNITS`              | `const GEAR_UNITS`                                                                               | —                           | naming a gear item's price and weight, and the unit each carries, in either overlay    |
| `UNSET_VALUES`            | `const UNSET_VALUES`                                                                             | —                           | enumerating the words a corpus writes when it means "there is nothing here"            |
| `applyUnit`               | `applyUnit(kind, value, unit?)`                                                                  | `object`                    | putting a declared unit on a row's value, where the quantity is                        |
| `NOT_AVAILABLE`           | `const NOT_AVAILABLE`                                                                            | —                           | naming what a mapped system that produced no document says                             |
| `NOTHING_BEYOND_PROFILE`  | `const NOTHING_BEYOND_PROFILE`                                                                   | —                           | naming what a system holding nothing the note box has not shown says                   |
| `NOTE_BOX_ID`             | `const NOTE_BOX_ID`                                                                              | —                           | naming the note infobox, which is not a system id                                      |
| `NOTE_BOX_TITLE`          | `const NOTE_BOX_TITLE`                                                                           | —                           | naming the note infobox's heading                                                      |
| `NOTE_SECTION_ID`         | `const NOTE_SECTION_ID`                                                                          | —                           | naming the note infobox's profile section                                              |
| `MEMBERSHIPS_SECTION`     | `const MEMBERSHIPS_SECTION`                                                                      | —                           | naming the note infobox's `list` section of a being's memberships, one line each       |
| `NOTE_FIELD_PRESENTATION` | `const NOTE_FIELD_PRESENTATION`                                                                  | —                           | looking up a `data:` key's label, the group it composes into, or why it carries no row |
| `assertInfoboxSet`        | `assertInfoboxSet(boxes, fm, { maps, where } = {})`                                              | `readonly object[]`, throws | refusing a page that carries anything but the boxes its type maps to                   |
| `buildInfoboxes`          | `buildInfoboxes(fm, options)`                                                                    | `object[]`                  | building every box a note carries, against a given set of maps and declarations        |
| `defineInfobox`           | `defineInfobox({ system, title, fields, presentation, sections } = {})`                          | `object`                    | declaring one system's half of the infobox                                             |
| `formatQuantity`          | `formatQuantity(value)`                                                                          | `string`                    | writing a number as a profile shows it: `12,500` under a million, `11 million` above   |
| `hasRenderableValue`      | `hasRenderableValue(kind, value)`                                                                | `boolean`                   | deciding whether a built value is worth a row                                          |
| `hasValue`                | `hasValue(value)`                                                                                | `boolean`                   | deciding whether an authored value is worth a row                                      |
| `humanizeFieldName`       | `humanizeFieldName(name)`                                                                        | `string`                    | turning a declared key into the label a reader sees                                    |
| `humanizeValue`           | `humanizeValue(value)`                                                                           | `string`                    | turning an authored value into readable text                                           |
| `isDeclaredDefault`       | `isDeclaredDefault(field, raw)`                                                                  | `boolean`                   | deciding whether a value is the one the field's own declaration would have supplied    |
| `isUnsetSentinel`         | `isUnsetSentinel(value)`                                                                         | `boolean`                   | deciding whether a value is a word meaning "nothing here" rather than a value          |
| `linkValue`               | `linkValue(ref, resolve, hint?)`                                                                 | `object`                    | resolving one reference into a `link` value                                            |
| `noteInfobox`             | `noteInfobox(fm, options?)`                                                                      | `object`                    | building the note box alone, from the type's `data:` vocabulary                        |
| `overlayFor`              | `overlayFor(presentation, type, name)`                                                           | `object`                    | reading a field's overlay entry, preferring the `<type>.<field>` key over the bare one |
| `presentValue`            | `presentValue(value)`                                                                            | `string`                    | showing a value in a row, capitalising an enumerated one and leaving prose as written  |
| `requiredInfoboxIds`      | `requiredInfoboxIds(fm, { maps })`                                                               | `string[]`                  | asking which boxes a note's type maps to                                               |
| `sectionHolds`            | `sectionHolds(section)`                                                                          | `boolean`                   | deciding whether a section holds anything a medium would draw                          |
| `systemRowsSection`       | `systemRowsSection(fm, fields, { block, resolve, resolveField, taken, presentation, audience })` | `object[]`                  | building the rows a type's own field declaration yields                                |
| `valueKindOf`             | `valueKindOf(field, value)`                                                                      | `string`                    | reading the value kind a field declaration implies                                     |

### `engine.infoboxRegistry`

The infobox declarations this toolchain ships, one per system, and the single call each medium makes to build a note's boxes.

| Export                   | Signature                                                                      | Returns               | Use it when                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------ |
| `KNOWN_INFOBOXES`        | `const KNOWN_INFOBOXES`                                                        | —                     | enumerating every system's infobox declaration, in the order a page shows them                               |
| `infoboxFor`             | `infoboxFor(system)`                                                           | `object \| undefined` | looking up one system's declaration by its id                                                                |
| `noteInfoboxes`          | `noteInfoboxes(fm, { resolve, router, dates, contentPackage, audience } = {})` | `object[]`, throws    | building every box one note carries, wired to the shipped registries                                         |
| `compilesSystemDocument` | `compilesSystemDocument(fm, map, router)`                                      | `boolean`             | asking whether one system compiles a document for one note, which is what a system box's _available_ asserts |

### `engine.infoboxRender`

Drawing a declared infobox: HTML for separate Foundry pages appended after authored pages, Typst panels after each note’s authored body in the book. The website's boxes travel in front matter and the site theme draws them, so there is no renderer for it here.

| Export                 | Signature                                                               | Returns   | Use it when                                                                                                |
| ---------------------- | ----------------------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------- |
| `infoboxTypstPreamble` | `infoboxTypstPreamble()`                                                | `string`  | emitting the panel definitions the book's bodies call, once per document                                   |
| `infoboxesToHtml`      | `infoboxesToHtml(boxes, { link } = {})`                                 | `string`  | drawing the boxes as `<details>` disclosures, open by default                                              |
| `infoboxesToTypst`     | `infoboxesToTypst(boxes, { link } = {})`                                | `string`  | drawing the boxes as panels that break between their sections                                              |
| `linkToHtml`           | `linkToHtml(value)`                                                     | `string`  | drawing a link value as an anchor on its URL                                                               |
| `linkToTypst`          | `linkToTypst(value, links, labelFor, site?, elsewhere?, textOnlyUrls?)` | `string`  | drawing a link value as a cross-reference into the book, or as a book and page when another book prints it |
| `linkToUuid`           | `linkToUuid(value)`                                                     | `string`  | drawing a link value as a Foundry document reference                                                       |
| `sectionHasContent`    | `sectionHasContent(section)`                                            | `boolean` | deciding whether a section holds anything worth drawing                                                    |

### `engine.noteState`

The three states of a note — **stub**, **draft**, **full** — describe its page
content. A stubbable note with an empty body and no generated Dictionary or
Glossary content is a stub: its facts remain queryable in the index, but it
has no page, address or link target. `isStubNote` recognizes nonempty lexical
frontmatter as generated content, so collectors retain the resulting page.
That lexical frontmatter supplies content without an authored body.
The ladder is derived in the SQL `entries` view; a note cannot assert its own
state.

| Export                | Signature                                    | Returns                                 | Use it when                                                                                                                                               |
| --------------------- | -------------------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NOTE_STATES`         | `const NOTE_STATES`                          | `ReadonlyArray<string>`                 | naming the three states in ladder order                                                                                                                   |
| `isEmptyBody`         | `isEmptyBody(body)`                          | `boolean`                               | asking the exact question: is everything after the closing frontmatter fence whitespace?                                                                  |
| `isStubbableType`     | `isStubbableType(type, vocabulary?)`         | `boolean`                               | asking whether an empty body suppresses this type's page; `folder` and `homepage` retain their addresses in this classification, but still require bodies |
| `isStubNote`          | `isStubNote(frontmatter, body, vocabulary?)` | `boolean`                               | deciding whether one note is a stub, which is what the index and the site build both ask                                                                  |
| `journalHasContent`   | `journalHasContent(body)`                    | `boolean`                               | asking whether the JournalEntry a body compiles into would hold anything, which is what decides whether one is made at all                                |
| `PLACEHOLDER_PHRASES` | `const PLACEHOLDER_PHRASES`                  | `ReadonlyArray<string>`                 | reading the phrases that stand in for prose nobody has written                                                                                            |
| `placeholderBody`     | `placeholderBody(body)`                      | `Array<{phrase: string, line: number}>` | finding a body that reduces to nothing but placeholders, which is an abandoned draft rather than a stub                                                   |
| `bodyWordCount`       | `bodyWordCount(body)`                        | `number`                                | counting rendered prose, with wikilinks as one word and closed dashes, slashes, and ellipses separating adjacent words                                    |

### `engine.draftNotice`

What a draft note says about itself, in one sentence, on every surface it reaches. The words are stated once and each renderer composes its own markup around them, so a reader meeting the note on a page, in a compendium and in the book meets one statement. The mark is a notice rather than a hazard, and the book draws it rather than setting a glyph, because a face missing one is silent in Typst.

| Export                    | Signature                   | Returns  | Use it when                                                                        |
| ------------------------- | --------------------------- | -------- | ---------------------------------------------------------------------------------- |
| `DRAFT_NOTICE`            | `const DRAFT_NOTICE`        | `string` | reading the sentence itself, which is the floor every surface degrades to          |
| `DRAFT_NOTICE_LABEL`      | `const DRAFT_NOTICE_LABEL`  | `string` | reading the label that opens the notice                                            |
| `DRAFT_NOTICE_ICON`       | `const DRAFT_NOTICE_ICON`   | `string` | naming the Font Awesome mark the HTML surfaces draw                                |
| `DRAFT_NOTICE_CLASS`      | `const DRAFT_NOTICE_CLASS`  | `string` | styling the HTML notice from a package that wants to                               |
| `BOOK_DRAFT_NOTICE`       | `const BOOK_DRAFT_NOTICE`   | `string` | naming the Typst function the book's notice calls                                  |
| `draftNoticeHtml`         | `draftNoticeHtml()`         | `string` | drawing the notice for a JournalEntry page or an Actor's prose field               |
| `draftNoticeFor`          | `draftNoticeFor(fm)`        | `string` | asking whether a note has earned a notice, which is the one place the tag is asked |
| `withDraftNotice`         | `withDraftNotice(fm, html)` | `string` | leading a system's own prose field with the notice where one is due                |
| `draftNoticeTypst`        | `draftNoticeTypst()`        | `string` | drawing the notice for a leaf of the book                                          |
| `bookDraftNoticePreamble` | `bookDraftNoticePreamble()` | `string` | emitting the Typst definition the book's notice is drawn by                        |

### `engine.stubLint`

Nonempty `data.words` on a `skill`/`language` note, or `data.glossary` on a culture or affiliation, supplies content without an authored body. Absent or empty arrays supply no such exemption. Every other typed note must have a nonempty body: empty and whitespace-only bodies are errors regardless of description or `draft` tag, including `folder` and `homepage`. Nonempty placeholder-only bodies still produce errors, including on lexical notes. Nonempty bodies with fewer than 25 prose words produce warnings unless tagged `draft`. A `folder` note is held only to the nonempty rule: any body, placeholder or short, passes with or without `draft`. Untyped vault scaffolding is excluded. The lint, content-index, package compile, site and PDF commands enforce body errors before publishing.

| Export             | Signature                                                               | Returns                                             | Use it when                                                                                   |
| ------------------ | ----------------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `SHORT_BODY_WORDS` | `const SHORT_BODY_WORDS`                                                | `number`                                            | reading the word count below which an unmarked body is asked whether it is a draft            |
| `lintNoteStates`   | `lintNoteStates(contentBase, { records, contentPackage, parsed } = {})` | `{findings, counts, byType, oldestDrafts, summary}` | checking a tree's states and counting the ladder, from the corpus the command already derived |

### `engine.placeRelations`

What a place is next to (`data.borders`) and reachable from (`data.routes`): the closed sets both draw from, stated once for the lint, the specification and a consumer drawing a map, and the checks that hold a note to them and to the note at the other end.

| Export            | Signature                            | Returns             | Use it when                                                                                                                                                         |
| ----------------- | ------------------------------------ | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RELATION_TYPE`   | `const RELATION_TYPE`                | `string`            | the type a `to` names — the default its `<type>` segment takes and the whole of its accepted set                                                                    |
| `BEARINGS`        | `const BEARINGS`                     | `readonly string[]` | the eight compass bearings, clockwise from `N`                                                                                                                      |
| `ROUTE_MODES`     | `const ROUTE_MODES`                  | `readonly string[]` | the modes a route is travelled by — `land`, `boat`, `ship`                                                                                                          |
| `TRAVEL_DAYS`     | `const TRAVEL_DAYS`                  | `readonly number[]` | the days markers a route may state, each meaning "about this, under normal conditions"                                                                              |
| `TERRAIN_MODES`   | `const TERRAIN_MODES`                | —                   | the terrain registry, each terrain naming the modes that cross it                                                                                                   |
| `TERRAINS`        | `const TERRAINS`                     | `readonly string[]` | the terrain names, in registry order                                                                                                                                |
| `BORDER_FIELDS`   | `const BORDER_FIELDS`                | `readonly object[]` | the keys a `borders` entry carries, as inner-key declarations — name, kind, shape and whether it is required                                                        |
| `ROUTE_FIELDS`    | `const ROUTE_FIELDS`                 | `readonly object[]` | the keys a `routes` entry carries, as inner-key declarations                                                                                                        |
| `BORDER_KEYS`     | `const BORDER_KEYS`                  | `readonly string[]` | the keys a `borders` entry carries                                                                                                                                  |
| `ROUTE_KEYS`      | `const ROUTE_KEYS`                   | `readonly string[]` | the keys a `routes` entry carries                                                                                                                                   |
| `oppositeBearing` | `oppositeBearing(bearing)`           | `string\|undefined` | the bearing the other end of a relation states, or `undefined` for a value that is not a bearing                                                                    |
| `checkBorders`    | `checkBorders(note, { index } = {})` | `object[]`          | linting what a place's `borders` mean — targets, bearings, once per pair, no parent or child, and reciprocity; an entry's keys and shape are the frontmatter lint's |
| `checkRoutes`     | `checkRoutes(note, { index } = {})`  | `object[]`          | linting what a place's `routes` mean — as `checkBorders`, plus `mode`, `days` and `terrain`, once per pair per mode                                                 |

### `engine.holdings`

What lies within a place and which affiliation explicitly governs it — read off `data.parents` and resolved explicit `data.government` across this package and every fetched index, inverted into the lists a note's generated **Within**, **Governed by** and **Governed places** sections show — and the population-based government advisory `package-build lint` runs on a place.

| Export                       | Signature                                                                             | Returns                 | Use it when                                                                                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `holdingsNode`               | `holdingsNode(fm, { title, url, package: pkg, system, canonical, governmentSystem })` | `HoldingsNode\|null`    | reading a local note as a node of the derivation, or `null` for one that is neither a place nor an affiliation                                     |
| `foreignHoldingsNodes`       | `foreignHoldingsNodes(foreignIndex, { includeGm } = {})`                              | `HoldingsNode[]`        | reading a fetched index's places and affiliations as nodes                                                                                         |
| `holdingsPages`              | `holdingsPages(nodes, { governmentNodes } = {})`                                      | `Map<string, Holdings>` | inverting `parents` and resolved explicit `government` into each node's sorted lists, keyed by its `url`, for every node with a `url` and an entry |
| `shortcodesOf`               | `shortcodesOf(value)`                                                                 | `string[]`              | the shortcodes a `parents` value names — bare or qualified Addresses — empties dropped and repeats collapsed                                       |
| `checkGovernment`            | `checkGovernment(note)`                                                               | `object[]`              | warning at `data.population` for positive population with no `data.government` key, own or inherited; explicit null means anarchy                  |
| `inheritDistrictGovernments` | `inheritDistrictGovernments(records, { foreignRecord } = {})`                         | `void`                  | giving each district record that states no `data.government` the value of its nearest parent that states one, as the content index does            |
| `governmentInherited`        | `governmentInherited(record)`                                                         | `boolean`               | asking whether a district record's `data.government` came from a parent rather than its own note                                                   |

An entry carries the listed note's `title`, its `address` in the `note` system, its `type` and `subType`, and its `url` where the note has one. A node with no `url` — a stub — is listed by others and carries no list of its own. Records passed as `governmentNodes` take part in government alone, never in geography.

### `engine.populations`

Whether a world's population figures agree from the region down — the regions inside a place against what it states, a settlement against every place containing it, and a `doc` note's cited figures against the notes that own them. `package-build lint` runs all three as warnings.

| Export                  | Signature                                     | Returns                | Use it when                                                                                                  |
| ----------------------- | --------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------ |
| `POPULATION_TOLERANCE`  | `const POPULATION_TOLERANCE`                  | `number`               | how far a figure written to two significant digits may round below what it contains before that is a finding |
| `POPULATION_RULES`      | `const POPULATION_RULES`                      | `readonly object[]`    | the rules in order, each its `name` — the prefix its findings carry — and what it `describe`s                |
| `checkPopulation`       | `checkPopulation(note, { index } = {})`       | `object[]`             | linting a place's `population` — over-held land, an over-full region, and an oversized settlement            |
| `checkCitedPopulations` | `checkCitedPopulations(note, { index } = {})` | `object[]`             | linting a `doc` note's cited figures, each located at the `~figure` that states it                           |
| `foreignNode`           | `foreignNode(canonical, entry)`               | `PopulationNode\|null` | reading a fetched index entry into a node, or `null` for one that names neither a place nor an affiliation   |

### `engine.marketClass`

What trade a settlement supports (`data.market`): the four market words, stated once for the lint, the author-facing reference and the specification, and the check that holds a note's value to it.

| Export           | Signature              | Returns             | Use it when                                                                             |
| ---------------- | ---------------------- | ------------------- | --------------------------------------------------------------------------------------- |
| `MARKET_CLASSES` | `const MARKET_CLASSES` | `readonly object[]` | the accepted market words, display labels and trade descriptions                        |
| `isMarketClass`  | `isMarketClass(value)` | `boolean`           | asking whether an authored word names a class                                           |
| `marketClass`    | `marketClass(value)`   | `object\|undefined` | the class a word names, for rendering its label                                         |
| `checkMarket`    | `checkMarket(note)`    | `object[]`          | linting a place's `market` — a value off the scale, located at the value that states it |

### `engine.settlementTables`

A polity lists settlements without notes in indexed `data.settlements`. The build combines them with noted settlements by government and walks subordinate polities for the Settlement index, which holds the settlements beneath the polity that the direct table does not list. The guard checks the configured territorial population policy, references, fields, duplicate settlements and political hierarchy. Generated tables use the selected audience, retaining the canonical `#settlements` heading or filling the author's existing section. Public tables use apparent population figures; `all` tables use actual figures. Public and complete SQL preparations use separate catalogs so public queries cannot access complete figures.

| Export                         | Signature                                                                                                                            | Returns             | Use it when                                                                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `SETTLEMENT_COLUMNS`           | `const SETTLEMENT_COLUMNS`                                                                                                           | `readonly object[]` | the table's columns in header order, each with its `name` and required flag                                                      |
| `SETTLEMENTS_HEADING`          | `const SETTLEMENTS_HEADING`                                                                                                          | `string`            | the generated settlements heading                                                                                                |
| `SETTLEMENT_TABLE_RULES`       | `const SETTLEMENT_TABLE_RULES`                                                                                                       | `readonly object[]` | the rules in order, each its `name` — the prefix its findings carry — and what it `describe`s                                    |
| `settlementMarkdown`           | `settlementMarkdown(record, records?, { recursive, audience } = {})`                                                                 | `string`            | rendering a polity's direct rows as the shared table, or with `recursive` the settlements beneath it that the direct table omits |
| `assertSettlementRecords`      | `assertSettlementRecords(records, { fileOf, foreignIndex, foreignStubs, rawOf, config, exceptionTracker, settlementWarnings } = {})` | `void`              | refusing invalid indexed rows before publication                                                                                 |
| `SETTLEMENTS_FIELD`            | `const SETTLEMENTS_FIELD`                                                                                                            | `object`            | the vocabulary declaration for the polity settlement list                                                                        |
| `SETTLEMENT_ROW_FIELDS`        | `const SETTLEMENT_ROW_FIELDS`                                                                                                        | `readonly object[]` | the closed row declaration                                                                                                       |
| `checkSettlementTables`        | `checkSettlementTables(note, { index, settlementExceptions, settlementPopulation: authoredPopulation, publishing } = {})`            | `object[]`          | linting polity and settlement facts against the indexed corpus                                                                   |
| `settlementExceptionTracker`   | `settlementExceptionTracker(entries?, contentPackage?, options?)`                                                                    | `object`            | tracking settlement findings covered by reasoned local selectors                                                                 |
| `createSettlementMembership`   | `createSettlementMembership(records, foreignIndex, contentPackage, charge?)`                                                         | `function`          | reusing a captured corpus to query each polity’s direct subordinate polities and noted settlements, with optional work charging  |
| `settlementNoteAddress`        | `settlementNoteAddress(note, contentPackage)`                                                                                        | `string \| null`    | resolving a local note's canonical address for exception matching                                                                |
| `settlementFieldRule`          | `settlementFieldRule(note, path)`                                                                                                    | `string \| null`    | classifying a settlement field check by its authored schema path into its rule                                                   |
| `validateSettlementExceptions` | `validateSettlementExceptions(entries, population)`                                                                                  | `void`              | refusing an urban-share exception when the population mode is complete                                                           |
| `settlementMembership`         | `settlementMembership(record, records, foreignIndex?)`                                                                               | `object`            | resolving a polity's direct subordinate polities and noted settlements from indexed records                                      |

`settlementExceptionTracker` adapts a run-scoped diagnostic exception tracker to
settlement findings. Each exception names a rule, an address pattern and a
reason. A finding is suppressed only when both rule and local note address
match. `count` is the number of affected notes. The same underlying tracker may
be shared with other checks so that usage can be audited after all checks run.
`lintFrontmatter` accepts `exceptions`, `settlementPopulation` and
`requirePolityCurrency`, which refuses a polity without `data.currency`; its
result includes `settlementExceptionNotes`, the number of local notes with
suppressed settlement findings. `assertSettlementRecords` reads exceptions from the
content configuration.

### `engine.mapPlaces`

The places a map is drawn from — this package's index records and every fetched dependency's entries, read through one shape — and what their `parents` say: the world, the continents, each place's continent, and everything the containment tree can get wrong, reported as findings located at the entry that states it.

| Export                | Signature                                                                         | Returns       | Use it when                                                                                                              |
| --------------------- | --------------------------------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `placesFromRecords`   | `placesFromRecords(records, { contentBase, base })`                               | `MapWorld`    | reading this package's places and polities out of its index records, with a page URL each where a site base is given     |
| `loadMapWorld`        | `loadMapWorld({ config, contentBase, base, problems, records: suppliedRecords })` | `MapWorld`    | loading the world a map is drawn from — this package's index and every declared dependency's                             |
| `mapWorld`            | `mapWorld({ records, foreignIndex, contentBase, base, config })`                  | `MapWorld`    | the same world out of records and indexes a caller already holds, as the site build does                                 |
| `placeShortcodes`     | `placeShortcodes(value)`                                                          | `string[]`    | reading a list of places — `parents`, a being's `homes`, a scenario's `locations` — as lower-case shortcodes             |
| `analyzeContainment`  | `analyzeContainment(places, polities?)`                                           | `Containment` | finding the world, the continents, each place's continent and the anomalies of `parents`                                 |
| `subtreeOf`           | `subtreeOf(analysis, root)`                                                       | `Set<string>` | every place beneath one, by following `parents` downward                                                                 |
| `containmentFindings` | `containmentFindings(analysis, places, { contentBase, config })`                  | `object[]`    | the anomalies as `file:line:column: severity: message` findings — no parent, an unresolved parent and a cycle are errors |

### `engine.mapLayout`

The geometry of the map from a place and of the chart from one, as arithmetic over the place records: north up, east right, the angle from the bearing and the radius from the days marker on log-spaced rings, hops composed into one bearing as long as none turns back. Nothing here touches a file or GraphViz.

| Export               | Signature                                       | Returns             | Use it when                                                                                                                   |
| -------------------- | ----------------------------------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `HORIZON_DAYS`       | `const HORIZON_DAYS`                            | `number`            | the horizon of the map from a place, 90 days; beyond it a place is a name at the rim                                          |
| `CHART_HORIZON_DAYS` | `const CHART_HORIZON_DAYS`                      | `number`            | the horizon of the chart from a place when none is asked for, 360 days — the end of the scale                                 |
| `RING_DAYS`          | `const RING_DAYS`                               | `readonly number[]` | the days markers that are rings on the map from a place — every marker up to its horizon                                      |
| `bearingAngle`       | `bearingAngle(bearing)`                         | `number\|undefined` | the angle of a bearing in degrees counter-clockwise from east — `N` is 90, `E` 0                                              |
| `bearingVector`      | `bearingVector(bearing)`                        | `{x, y}\|undefined` | the unit vector of a bearing                                                                                                  |
| `bearingSteps`       | `bearingSteps(a, b)`                            | `number\|undefined` | how many steps around the compass separate two bearings, the shorter way                                                      |
| `rimRadius`          | `rimRadius(horizon?)`                           | `number`            | the radius of the rim, one log step beyond the horizon — the map from a place's by default                                    |
| `ringRadius`         | `ringRadius(days, horizon?)`                    | `number`            | the radius of the ring a days value sits on — the rim for none, or for a value beyond the horizon                             |
| `rings`              | `rings(horizon?)`                               | `object[]`          | the rings inside out, each marker up to the horizon with its radius                                                           |
| `daysMarker`         | `daysMarker(total)`                             | `number\|undefined` | the smallest marker of the scale that covers a total of days                                                                  |
| `edgeLength`         | `edgeLength(days)`                              | `number`            | the length a route asks of `neato` in the route graph, inches, on the rings' log scale                                        |
| `composeChain`       | `composeChain(hops)`                            | `object\|undefined` | a chain of hops composed into one bearing and one total, each hop within an octant of the running direction, else `undefined` |
| `composeHops`        | `composeHops(first, second)`                    | `object\|undefined` | two hops composed into one bearing and one total where they agree — the same bearing or adjacent — else `undefined`           |
| `relationsOf`        | `relationsOf(places, shortcode)`                | `object`            | every border and route touching one place, read from both ends, plus the targets that resolved to nothing                     |
| `layoutFrom`         | `layoutFrom(places, centre)`                    | `object`            | laying out the map from a place: every node pinned in points, every edge, the rings and the rim                               |
| `layoutChart`        | `layoutChart(places, centre, { horizon } = {})` | `object`            | laying out the chart from a place: the map from it at a larger horizon, the hops chaining on as long as none turns back       |
| `travelGraph`        | `travelGraph(places)`                           | `object`            | the whole route graph — one edge per pair, however many ends and modes state it, each with a length from its days             |

### `engine.mapDot`

The drawings of `package-build map` as DOT text, sharing one style table: shape, colour and size by `subType`, an anomaly overriding colour alone, every label a `name.full`, every tooltip an address, and a `URL` where the place carries one so the SVG's names are links.

| Export       | Signature                                                                                                      | Returns  | Use it when                                                                                                      |
| ------------ | -------------------------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------- |
| `STYLE`      | `const STYLE`                                                                                                  | —        | the shape, colour and size of each `subType`, and of a polity                                                    |
| `dotString`  | `dotString(value)`                                                                                             | `string` | quoting text for DOT                                                                                             |
| `treeDot`    | `treeDot({ places, polities, analysis, root, title, engine, rankdir, nodesep, ranksep, scale, drawPolities })` | `string` | the containment tree — the whole world clustered by continent, or the subtree beneath `root`                     |
| `hopOpacity` | `hopOpacity(hop)`                                                                                              | `number` | how faint a place is drawn by its hop count — full to the second hop, a step down each hop beyond, floored       |
| `fromDot`    | `fromDot(layout, places, { scale, title } = {})`                                                               | `string` | the map or the chart from a place, every node pinned for `neato -n2`, the rings drawn faintly with their markers |
| `travelDot`  | `travelDot(graph, places, { scale, title } = {})`                                                              | `string` | the whole route graph for `neato`, each edge asking for a length from its days                                   |

### `engine.mapGraphviz`

The npm-installed Graphviz runtime draws SVG maps. The `.dot` source stays beside each rendering.

| Export             | Signature                                      | Returns             | Use it when                         |
| ------------------ | ---------------------------------------------- | ------------------- | ----------------------------------- |
| `GRAPHVIZ_ENGINES` | `const GRAPHVIZ_ENGINES`                       | `readonly string[]` | choosing `dot`, `twopi`, or `neato` |
| `renderDot`        | `renderDot(dotPath, outPath, { engine, nop })` | `{warnings}`        | rendering a DOT source to SVG       |

### `engine.mapBuild`

`package-build map` as a function: drawings written under an output directory, with each `.dot` beside its `.svg` and tree anomalies returned as findings.

| Export          | Signature                                                                                                                    | Returns               | Use it when                                                                   |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------- | ----------------------------------------------------------------------------- |
| `MAP_DIR`       | `const MAP_DIR`                                                                                                              | `string`              | where the maps land below a package's root, `build/map`                       |
| `FROM_ALL`      | `const FROM_ALL`                                                                                                             | `string`              | the `--from` or `--chart` value that means every place with a relation, `all` |
| `relatedPlaces` | `relatedPlaces(places)`                                                                                                      | `string[]`            | every place that states, or is named in, a border or a route                  |
| `buildMaps`     | `buildMaps({ world, outDir, tree, root, from, chart, horizon, travel, engine, rankdir, nodesep, ranksep, scale, polities })` | `{written, findings}` | drawing any of the four from a loaded world                                   |

### `engine.siteMaps`

The map from each place, drawn for the site: `package-build site build` draws the map from every place of this package given a **From here** section — with the site's base, so every name links through it — and sets each drawing inline in that section, where its place names stay links. `site.maps: false` gives no place the section, and nothing is drawn.

| Export         | Signature                                                             | Returns            | Use it when                                                                                                     |
| -------------- | --------------------------------------------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------- |
| `SITE_MAP_DIR` | `const SITE_MAP_DIR`                                                  | `string`           | where the site build draws below a package's root, `build/map/site`                                             |
| `inlineSvg`    | `inlineSvg(svg)`                                                      | `string`           | rewriting a GraphViz SVG for inlining — no prologue, no comment, no `xlink:`, the root sized by `viewBox` alone |
| `drawSiteMaps` | `drawSiteMaps({ records, foreignIndex, config, base, only, outDir })` | `{maps, findings}` | drawing the map from every place given a **From here** section, keyed by the file name the section names        |

### `engine.systems`

The closed registry of system ids, and the `none` that stands for no system at all. An unknown system value is an error; adding a system is a data change to this registry rather than a hardcoded set scattered through the pipeline. The registry recognizes `sohl`, `hm3`, and `dnd5e`; no dnd5e-specific document types are declared.

| Export                 | Signature                               | Returns                         | Use it when                                                                            |
| ---------------------- | --------------------------------------- | ------------------------------- | -------------------------------------------------------------------------------------- |
| `NO_SYSTEM`            | `const NO_SYSTEM`                       | —                               | naming a systemless asset or Foundry document                                          |
| `NOTE_SYSTEM`          | `const NOTE_SYSTEM`                     | —                               | naming readable note content across web, book and Foundry                              |
| `SYSTEM_IDS`           | `const SYSTEM_IDS`                      | —                               | enumerating game system ids accepted in configuration and addresses                    |
| `SYSTEM_SEGMENTS`      | `const SYSTEM_SEGMENTS`                 | —                               | enumerating the game systems, `note` and `none`                                        |
| `isSystemId`           | `isSystemId(value)`                     | `boolean`                       | checking whether a value names a game system this toolchain knows (`none` is rejected) |
| `isSystemSegment`      | `isSystemSegment(value)`                | `boolean`                       | checking whether a value is something the `<system>` address segment may hold          |
| `unknownSystemMessage` | `unknownSystemMessage(value, where?)`   | `string`                        | building the message for a caller that wrote an unknown system                         |
| `assertSystemSegment`  | `assertSystemSegment(value, where?)`    | `string` — the value, unchanged | refusing a value the `<system>` segment may not hold, validating inline                |
| `assertSystemCharset`  | `assertSystemCharset(segments, where?)` | throws                          | refusing a registry declaration whose id could not be an address segment               |

### `engine.calendars`

The axis every date normalises onto, the arithmetic over a calendar's month list, and the moon. A calendar's `data.epoch` anchors its year 1, day 1 on that axis; its eras declare in-calendar start years. The year conversion is piecewise on the sign, because the authored numbering has no year zero while the normalised value does: authored `-1` is `0`, and `-1` and `1` are adjacent. `lunarPhase` uses a floored modulo on either side of the epoch.

The neutral day spelling is `<year>.<day>[:HHMMSS]`. The pure conversion functions take the world's year length and an explicit origin year, so their arithmetic names no month or era. A caller supplies those values from its content; no setting year is baked into the toolchain.

| Export                    | Signature                                                  | Returns                                | Use it when                                                                     |
| ------------------------- | ---------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------- |
| `CANONICAL_EPOCH`         | `const CANONICAL_EPOCH`                                    | —                                      | naming where the canonical axis's own year 1 sits                               |
| `canonicalYear`           | `canonicalYear(year, epoch?)`                              | `number` — the signed year on the axis | converting a year written in one reckoning to the number everything compares on |
| `eraYear`                 | `eraYear(canonical, epoch?)`                               | signed era year without zero           | printing a canonical year in a chosen reckoning                                 |
| `dateSortKey`             | `dateSortKey(year, month, day)`                            | `number`                               | ordering mixed-precision dates against a single number                          |
| `calendarStructure`       | `calendarStructure(calendar?)`                             | `{months}` — `null` where unstated     | reading the months a calendar keeps, before phrasing a finding                  |
| `daysInMonth`             | `daysInMonth(calendar, month)`                             | `number` — `null` where unstated       | bounding a written day against the month it names                               |
| `daysInYear`              | `daysInYear(months)`                                       | `number`                               | asking what a month list claims the year is                                     |
| `monthStarts`             | `monthStarts(months)`                                      | `number[]`                             | reading the same sum as a sequence, which is what an ordering error moves       |
| `dayOfYear`               | `dayOfYear(months, month, day)`                            | `number`                               | placing a written month and day in the year                                     |
| `monthDayOfYear`          | `monthDayOfYear(months, ordinal)`                          | `{month, day}` or `null`               | reading an ordinal day in a calendar's month layout                             |
| `lunarPhase`              | `lunarPhase(dayNumber, epochDay, cycle)`                   | `number` — `0` to `cycle - 1`          | asking how far into its cycle a moon is, on either side of the epoch            |
| `canonicalDayOffset`      | `canonicalDayOffset(year, day, originYear, daysPerYear)`   | signed whole-day offset                | placing a canonical date against a chosen origin                                |
| `canonicalDateFromOffset` | `canonicalDateFromOffset(offset, originYear, daysPerYear)` | `{year, day}`                          | recovering a canonical date, including days before the origin                   |
| `formatCanonicalDate`     | `formatCanonicalDate(date, daysPerYear)`                   | canonical date string                  | printing a day and optional 24-hour time without calendar months                |
| `parseCanonicalDate`      | `parseCanonicalDate(value, daysPerYear)`                   | `{year, day, seconds?}` or `null`      | reading that spelling without accepting a month date                            |

### `engine.noteDates`

A date on a note is one authored scalar. `<year>[.<day>[:HHMMSS]]` names a calendar-neutral year, day, or second; `datefrom vrcal 23 Taranis 326 VR` names a calendar, a named month, and an era. Year and day values span their written interval; a clock time identifies a second. Either form may begin with `~` for uncertainty beyond that interval. The `approximate` field records that explicit marker, while `precision` and `seconds` describe the interval or time. A resolved date carries a canonical year, span, and sort key; a neutral year has no `canonicalDay`, while day-precision dates have one. Print `prose ?? text`, order on `sort`, and do arithmetic on `canonicalYear`. The literal `unknown` has no sort key or canonical year. Year `0` is accepted only where a caller passes `allowZeroYear` — an event's `when` — and means "this day, every year": the value carries no `canonicalYear` and no `sort`. `resolvedDateFields` supplies the derived records the JSONL carries, including each `data.events` entry's dates, `recurs` and computed `next`; generated page front matter carries the same records for every date except an event's.

| Export                  | Signature                                                              | Returns                                            | Use it when                                                                                                                                                      |
| ----------------------- | ---------------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `UNKNOWN_DATE`          | `const UNKNOWN_DATE`                                                   | —                                                  | naming the literal that says a date is not recorded                                                                                                              |
| `NOTE_DATE_PATTERN`     | `const NOTE_DATE_PATTERN`                                              | —                                                  | matching the date grammar directly                                                                                                                               |
| `DATEFROM_PATTERN`      | `const DATEFROM_PATTERN`                                               | —                                                  | recognizing a named calendar conversion in frontmatter                                                                                                           |
| `ERA_QUALIFIER_PATTERN` | `const ERA_QUALIFIER_PATTERN`                                          | —                                                  | checking that a string is an era qualifier a date could carry                                                                                                    |
| `parseNoteDate`         | `parseNoteDate(value, options?)`                                       | `{date, findings}` — `date` is `null` when refused | reading a note's authored date, with every finding it earned                                                                                                     |
| `eraCovering`           | `eraCovering(date, eraRows, daysPerYear)`                              | one era or `null`; throws on overlap               | selecting the era covering a resolved date's full precision                                                                                                      |
| `formatNoteDate`        | `formatNoteDate(date, era, daysPerYear, formatName, { display } = {})` | `{era, year, month, day, text, prose}` or `null`   | printing a resolved date in a chosen era or its authored form; `display: true` and no `formatName` print in the calendar's `display` format when it declares one |
| `formatDateInCalendar`  | `formatDateInCalendar(date, reference, context, formatName, options)`  | printable record or `null`                         | selecting a calendar's era and printing a resolved date in it                                                                                                    |
| `calendarEras`          | `calendarEras(reference, context, { onFinding } = {})`                 | ordered era records                                | resolving an addressed calendar or one of its eras                                                                                                               |
| `occurrencesOf`         | `occurrencesOf(date, recurs?, { from, to } = {})`                      | occurrence records, in increasing order            | finding a recurring event's next, last, or a membership probe                                                                                                    |
| `resolvedDateFields`    | `resolvedDateFields(fm, context)`                                      | map of normalized dates                            | deriving being and lore event date records for index and pages                                                                                                   |

`calendarEras` throws for missing or ambiguous references unless `onFinding` is supplied. The callback receives a warning with `severity`, `rule`, and `message`. Missing references return an empty array; ambiguous references select a matching `context.defaultCalendar` or the first full Address in alphabetical order. `parseNoteDate` returns these warnings in `findings`; a missing calendar returns `date: null`, leaving the authored value available for display.

### `engine.dateConversion`

The exact-day conversion functions use the corpus reckoning context. `dateFromCalendar` reads the `std` pattern, or the first named pattern. An era-relative year needs its era label. They reject dates outside the selected era; approximate input keeps its `~` prefix.

| Export             | Signature                                               | Returns               | Use it when                                   |
| ------------------ | ------------------------------------------------------- | --------------------- | --------------------------------------------- |
| `dateFromCalendar` | `dateFromCalendar(reference, value, context)`           | canonical date string | converting one calendar day to the world axis |
| `dateToCalendar`   | `dateToCalendar(reference, value, context, formatName)` | calendar date string  | expressing one canonical day in a calendar    |

### `engine.calendarChoice`

`checkCalendarChoice(note, { index })` checks that an explicitly selected calendar Address on a being or place resolves to a calendar note.

| Export                | Signature                                   | Returns  | Use it when                                     |
| --------------------- | ------------------------------------------- | -------- | ----------------------------------------------- |
| `checkCalendarChoice` | `checkCalendarChoice(note, { index } = {})` | findings | validating a being's or place's chosen calendar |

### `engine.cultureChoice`

`data.culture` names the people a note belongs to, as a lore note with
`subType: culture`. `CULTURE_FIELD` is a frozen declaration created by
`cultureField` and spread into the `being`, `place`, `affiliation`, `lore` and
`doc` vocabularies.
`checkCultureChoice(note, { index })` checks that the Address resolves to a
culture note. `checkCultureSubType(note, { index })` scopes the field by
subtype. The `doc` subtypes `settingguide`, `racialguide` and `chargen`
require it. Other `doc` subtypes reject it. A `lore` note of `subType: culture` may state only
its own Address, compared in canonical form. The vocabulary invokes both during
frontmatter lint, which reads each note from its index record, so both see the
resolved value: the culture a place or affiliation inherits through
`data.parents`, written into the record by `resolveCultures`, documented under
`engine.contentIndex`.

| Export                  | Signature                                     | Returns   | Use it when                                                                                 |
| ----------------------- | --------------------------------------------- | --------- | ------------------------------------------------------------------------------------------- |
| `CULTURE_FIELD`         | frozen field declaration                      | object    | declaring `data.culture` on a type                                                          |
| `checkCultureChoice`    | `checkCultureChoice(note, { index } = {})`    | findings  | validating that a note's culture names a culture note                                       |
| `checkScenarioCultures` | `checkScenarioCultures(note, { index } = {})` | findings  | validating that each scenario culture names a culture note                                  |
| `checkCultureSubType`   | `checkCultureSubType(note, { index } = {})`   | findings  | requiring or refusing `data.culture` by the note's subtype                                  |
| `cultureNamesItself`    | `cultureNamesItself(fm, value, index?)`       | `boolean` | asking whether a `data.culture` value is the note's own Address, compared in canonical form |

### `engine/culture-terms`

This subpath exports `cultureField(checkCultureChoice)`, which creates a frozen
`data.culture` field declaration using the supplied check function.

### `engine/item-terms`

This subpath exports the frozen `ITEM_KINDS`, `ITEM_NOTE_TYPES`,
`ITEM_MODEL_TYPES` and `SYSTEM_SPECIFIC_ITEM_TYPES` lists, the `ITEM_ENTRY`
declaration, and the `ENTRY_DATA_FIELDS` and `ITEM_NOTE_FIELDS` lists.
`ITEM_MODEL_TYPES` is every note type a `data.items` entry may name as its
`model`. `SYSTEM_SPECIFIC_ITEM_TYPES` holds `attribute` and `armorlocation`,
which only a system's own `items` list names. `ENTRY_DATA_FIELDS` declares the
keys of an entry's `data`. The `itemsField(checkItems)` factory creates a frozen
`data.items` field declaration using `ITEM_ENTRY` and the supplied check
function.

### `engine.markdownExpressions`

`renderMarkdownExpressions(body, { fm, dates, sqlResults, figures, events, file, bodyLine, audience, onExpansion })` expands scalar frontmatter references and registered Handlebars helpers outside Markdown code. The `dateformat` helper uses `formatDateInCalendar`, in the calendar it names or else the note's resolved calendar, which it reads from `dates.noteCalendars` — the map a reckoning context built over content-index records carries; `gt`, `gte`, `lt`, `lte`, `eq`, `and`, `or`, and `not` evaluate explicit comparisons. The `sql` helper reads a prepared scalar result, which must contain one row and one column. The `ref` helper links to a captioned item by its anchor — `"#thorn"` on the same note — in `number` (the default, and admitted explicitly), `full` or `title` form; `figures` is a `Map` of this note's own figures, by id, to `{label, caption, hasCaption}`, and an address naming another note is reported as unresolved rather than looked up. `sqlQueriesInMarkdown` discovers SQL calls, including nested calls; `prepareInlineSqlExpressions` evaluates them through the same DuckDB connection as SQL tables. `EXPRESSION_HELPERS` is the one list of helpers: the engine registers from it and the authoring document is checked against it, so each name there carries the parameters it takes and a sentence on what it does. The `audience` option defaults to `public` and projects population figures to apparent values; `all` retains actual values. The renderer returns `{ markdown, findings }`, with source positions for invalid expressions. An event reference prints `unknown` and returns a located warning if the note, anchor or requested field is missing, or the address selects several events. An unsupported field or a supplied value of the wrong type is an error. Public notes treat GM-only events as unavailable in public output. A nonenumerable reference classification lets publication defer these warnings to the compiler. Other reference errors remain fatal at publication, as do independent SQL and helper errors. Public diagnostic fields remain file, line, column, severity and message. Site, Foundry and PDF passes invoke it after generated tables expand and before links resolve.

The internal `onExpansion` callback receives `{offset, source, rendered}` for each expanded expression. `prepareInlineSqlExpressions(db, sources)` returns a map from each source to query results, caching shared queries. An empty scalar is recorded as `{error, empty: true}`; invalid shapes and query failures retain their errors. Normal public and complete private rendering reports these errors; private metadata can recognize an unavailable scalar separately.

| Export                      | Signature                                                                                                                          | Returns                | Use it when                                      |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------ |
| `renderMarkdownExpressions` | `renderMarkdownExpressions(body, { fm, dates, sqlResults, figures, events, file, address, bodyLine, audience, onExpansion } = {})` | `{markdown, findings}` | expanding authored expressions in prose          |
| `sqlQueriesInMarkdown`      | `sqlQueriesInMarkdown(body, fm?)`                                                                                                  | query strings          | preparing inline SQL alongside generated tables  |
| `EXPRESSION_HELPERS`        | `EXPRESSION_HELPERS`                                                                                                               | helpers by name        | listing what an expression may call              |
| `EXPRESSION`                | `const EXPRESSION`                                                                                                                 | `RegExp`               | recognising an expression a pass has yet to read |

### `engine.reckoningMarkers`

The corpus registry anchors each calendar's year 1, day 1 to its canonical `data.epoch` and maps every declared era to that calendar. An optional `start: null` era covers earlier years and counts backwards; exactly one `start: 1` era begins the forward count. Without a null era, earlier dates fall outside the calendar. Other starts are distinct positive calendar years. Numeric order determines bounds, irrespective of array order. Duplicate starts and markers, missing required eras, and invalid epochs are findings. Short qualifiers are ambiguous when they name eras in several packages; a full Address selects one.

| Export                    | Signature                                     | Returns                                                 | Use it when                                                                                           |
| ------------------------- | --------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `resolveReckoningMarkers` | `resolveReckoningMarkers(index, daysPerYear)` | `{eras, markers, findings}`                             | resolving authored eras, their markers, and their bounds                                              |
| `reckoningContext`        | `reckoningContext(index)`                     | `{eras, markers, daysPerYear, findings, noteCalendars}` | sharing one resolved date context across checks on a corpus                                           |
| `noteCalendarMap`         | `noteCalendarMap(notes)`                      | `Map<string, string>`                                   | reading each record's `resolvedCalendar` by note, as `reckoningContext` carries it in `noteCalendars` |
| `noteCalendarKey`         | `noteCalendarKey(fm)`                         | `string \| undefined`                                   | finding a note's entry in `noteCalendars` by its type and shortcode                                   |
| `calendarAddress`         | `calendarAddress(value)`                      | `string \| undefined`                                   | reading a record's `resolvedCalendar`, tuple or string, as its canonical Address                      |

### `engine.calendarNotes`

A calendar is a `lore` note with `subType: calendar`, declaring the months it keeps, the weekdays it names, the seasons it marks and the eras it counts years in. How long the year is, how the day divides and how the moon moves are facts about the **world**, written on its `place` note and its moon's, and no calendar may restate them — which is why the months summing to the world's year is the only arithmetic a calendar note is held to. One definition is emitted per calendar, in array shape: Foundry core prunes the keys outside its schema, and Calendaria converts the arrays to its own keyed collections.

| Export                      | Signature                                                            | Returns                            | Use it when                                                                       |
| --------------------------- | -------------------------------------------------------------------- | ---------------------------------- | --------------------------------------------------------------------------------- |
| `CALENDAR_SUBTYPE`          | `const CALENDAR_SUBTYPE`                                             | —                                  | naming the `lore` subType whose notes are calendars                               |
| `INVARIANT_SUBTYPES`        | `const INVARIANT_SUBTYPES`                                           | —                                  | naming the `place` subTypes a world fact may be written on                        |
| `CALENDAR_FIELDS`           | `const CALENDAR_FIELDS`                                              | —                                  | reading the closed list of what a calendar note may declare                       |
| `CALENDAR_ENTRY_FIELDS`     | `const CALENDAR_ENTRY_FIELDS`                                        | —                                  | reading the keys one entry of each calendar list takes, as inner-key declarations |
| `CALENDAR_DATE_FORMAT_KEYS` | `const CALENDAR_DATE_FORMAT_KEYS`                                    | —                                  | reading the supported Calendaria display slots                                    |
| `CALENDAR_FORMAT_TOKENS`    | `const CALENDAR_FORMAT_TOKENS`                                       | —                                  | checking bare date tokens in a format string                                      |
| `INVARIANT_FIELDS`          | `const INVARIANT_FIELDS`                                             | —                                  | reading the closed list of what a body may declare about itself                   |
| `checkCalendarNote`         | `checkCalendarNote(note, { index } = {})`                            | `object[]` — findings              | holding a `lore` note to the family and to the year the world keeps               |
| `checkCalendarDateFormats`  | `checkCalendarDateFormats(note)`                                     | `object[]` — findings              | checking named patterns and the readable default                                  |
| `checkWorldFacts`           | `checkWorldFacts(note, { index } = {})`                              | `object[]` — findings              | holding a `place` note's world facts to one body, one year and one moon           |
| `worldInvariants`           | `worldInvariants(index?)`                                            | `{year, moon, body, moonName, …}`  | reading the year and moon a package's own notes state                             |
| `quarterDays`               | `quarterDays(daysPerYear)`                                           | `number[]` — four days of the year | asking which days the year turns on                                               |
| `compileCalendar`           | `compileCalendar({ note, invariants, contentPackage, dateContext })` | `object` — the definition          | building the one object both a core consumer and Calendaria read                  |
| `compileCalendars`          | `compileCalendars(index?, { contentPackage } = {})`                  | `{calendars, invariants}`          | building every calendar a package declares, or none where it states no year       |
| `calendariaEnvelope`        | `calendariaEnvelope(definition, { version, exportedAt })`            | `object` — the import envelope     | wrapping a definition for a hand import through Calendaria's settings             |

### `engine.calendarArtifacts`

`emitCalendarArtifacts` reads the package's current content index and writes
calendar files under `build/calendars/`. Each published calendar produces a definition
and an import envelope containing that same definition. The command line entry
point is `package-build calendars --calendaria-version <version>`; run
`package-build content-index` first. The generated import envelope carries a
fixed ISO `exportedAt` sentinel so repeated builds of unchanged source emit
identical bytes.

GM-tagged calendars are present in the published index and produce calendar artifacts.

| Export                  | Signature                                                            | Returns                         | Use it when                                          |
| ----------------------- | -------------------------------------------------------------------- | ------------------------------- | ---------------------------------------------------- |
| `emitCalendarArtifacts` | `emitCalendarArtifacts({ config, calendariaVersion, sources } = {})` | `{directory, calendars, files}` | writing calendar files for a package's Foundry stage |

### `engine.definitionList`

HTML definition lists use semantic dictionary rows. The plugin groups each term
and all its definitions inside one `div` under `dl.dictionary`, preserving
nested blocks, inline formatting and document footnotes. Register it after
`markdown-it-deflist`.

| Export                 | Signature                  | Returns | Use it when                                                     |
| ---------------------- | -------------------------- | ------- | --------------------------------------------------------------- |
| `dictionaryListPlugin` | `dictionaryListPlugin(md)` | `void`  | Giving an HTML Markdown parser the shared dictionary structure. |

The website groups Goldmark's final HTML through the `dictionary-lists.html`
partial, retaining its headings, TOC and footnotes. Shared content styles use a
150px hanging indent, a `.75em` term gap and `.5em` space between entries. At
viewport widths of 600px or less the indent is 100px. Terms are bold and stay on
one line. A long term pushes the first definition farther right; continuation
lines return to the common indent. Profile infobox grids keep their own layout.

### `engine.currentDate`

The shared current-date setting is a neutral string and requires no calendar or
configuration loading. Undefined selects the default; invalid explicit values
throw `TypeError`. Day digits remain exactly as authored.

| Export                 | Signature                      | Returns   | Use it when                                     |
| ---------------------- | ------------------------------ | --------- | ----------------------------------------------- |
| `DEFAULT_CURRENT_DATE` | Constant                       | `"720.1"` | Selecting the setting-wide default.             |
| `normalizeCurrentDate` | `normalizeCurrentDate(value?)` | `string`  | Validating a configuration or adapter override. |

### `engine.beingAge`

The middle state of a being's `age`: absent beside a dated `born`, it is computed against the configured `currentDate` (default `"720.1"`) — the two dates compared, not the two years subtracted, so a birthday later in the year than the present counts one less. `applyComputedBeingAge` fills it in on the frontmatter object a pass already holds, never on the note; `checkBeingAge` is `being`'s `NOTE_VOCABULARY` check, raising a warning where an authored `age` disagrees with what a dated `born` computes to. An estimate's `~` is read the way a date's is: the authored string stays verbatim, and `ageYears` carries the magnitude beside it.

| Export                  | Signature                                             | Returns                        | Use it when                                                               |
| ----------------------- | ----------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------- |
| `computeAge`            | `computeAge(bornRaw, presentRaw, dateContext?)`       | `number \| null`               | reading the age two dates imply, in whole years                           |
| `parseAgeMagnitude`     | `parseAgeMagnitude(raw)`                              | `{approximate, value} \| null` | reading an authored `age`'s `~` mark and its magnitude                    |
| `applyComputedBeingAge` | `applyComputedBeingAge(fm, presentRaw, dateContext?)` | `void` — mutates `fm.data`     | filling in a being's computed `age`, or the `ageYears` beside an estimate |
| `checkBeingAge`         | `checkBeingAge(note, { index, currentDate } = {})`    | `object[]` — findings          | holding a being's authored `age` to what `born` and the present compute   |

### `engine.contentAddress`

Where a content note publishes on the web. One rule, in one place, because two builds need the same answer: the knowledgebase build renders the page, and the link manifest records the address other packages link to. Stating it twice is how a manifest comes to assert a URL that resolves at build time and 404s for the reader.

| Export                   | Signature                                             | Returns                                                                                                                                                                                                 | Use it when                                                                                           |
| ------------------------ | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `KB_PREFIX`              | `const KB_PREFIX`                                     | —                                                                                                                                                                                                       | The knowledgebase's mount within this package's site.                                                 |
| `addressSlug`            | `function addressSlug(fm)`                            | `string` The address segment, e.g. `weapongear-dagger`.                                                                                                                                                 | The single path segment a note is addressed by: `type-shortcode`.                                     |
| `packageAddress`         | `function packageAddress(fm)`                         | `string` The package-relative address, with a trailing slash and no leading one.                                                                                                                        | A note's address: `<type>-<shortcode>/`, e.g. `weapongear-dagger/`.                                   |
| `canonicalKey`           | `function canonicalKey(pkg, system, type, shortcode)` | `string` `package-system-type-shortcode`, lowercased.                                                                                                                                                   | The **canonical** address of a note: fully qualified, one spelling per document, and globally unique. |
| `blockSystem`            | `function blockSystem(keyPath?)`                      | `string` The game system id, or `note`.                                                                                                                                                                 | Which system a frontmatter key path is written under.                                                 |
| `expandAddress`          | `function expandAddress(read, where)`                 | `string` The canonical `package-system-type-shortcode`.                                                                                                                                                 | Expand a written address to the one canonical address it names.                                       |
| `CANONICAL_KEY_SEGMENTS` | `const CANONICAL_KEY_SEGMENTS`                        | —                                                                                                                                                                                                       | How many segments a canonical key has, and therefore how many the reader below counts.                |
| `readCanonicalKey`       | `function readCanonicalKey(key)`                      | `{package: string, system: string, type: string, shortcode: string} \|null\|undefined` The parts; `null` when there is a string that is not in canonical form; `undefined` when there is no key at all. | Reads a canonical key back into its parts.                                                            |
| `PACKAGE_BASE`           | `const PACKAGE_BASE`                                  | —                                                                                                                                                                                                       | Where this build serves each package, keyed by package name.                                          |
| `checkBase`              | `function checkBase(base, what)`                      | `string` The base.                                                                                                                                                                                      | Asserts a base is usable as a prefix and returns it.                                                  |
| `packageRelative`        | `function packageRelative(url, base)`                 | `string` The address relative to `base`, with no leading slash.                                                                                                                                         | The package-relative address a site-absolute URL records as.                                          |
| `resolvePackageUrl`      | `function resolvePackageUrl(rel, base)`               | `string` The resolved URL.                                                                                                                                                                              | The URL a package-relative address resolves to in this build.                                         |
| `DOCUMENT_ID_NAMESPACE`  | `const DOCUMENT_ID_NAMESPACE`                         | —                                                                                                                                                                                                       | The namespace {@link documentId} hashes a canonical address under.                                    |
| `documentId`             | `function documentId(pkg, system, type, shortcode)`   | `string` A 16-character Foundry id.                                                                                                                                                                     | The Foundry `_id` of the document a note compiles into, derived from its canonical address.           |

- `NO_SYSTEM` — re-exported: Re-exported so the address grammar and the system vocabulary are one fact: {@link canonicalKey} writes this segment, and `engine/systems.mjs` decides what may appear in it.

### `engine.contentSlug`

One normalisation, for every slug this build makes. {@link slugify} reduces a piece of prose — a heading, a document name — to a URL-safe token. It is **not** how a page is addressed: a note's URL is its address, `type-shortcode`, derived in `engine/content-address.mjs` and touching no display string at all.

| Export    | Signature                | Returns                                                             | Use it when                                     |
| --------- | ------------------------ | ------------------------------------------------------------------- | ----------------------------------------------- |
| `slugify` | `function slugify(text)` | `string` The token, or `""` when the text carries nothing URL-safe. | The URL-safe token a piece of prose reduces to. |

### `engine.subtypeRegistry`

Which note-type → document-subtype maps this toolchain ships, and the two questions asked of the _list_ rather than of any one map. One frozen list, and the two lookups that need to choose among its members before a map can be consulted at all. It sits here rather than in `note-claims.mjs`, which is where the _questions_ asked of it live — but that module imports half the engine, so anything needing the bare list had to take all of it, and `helpers.mjs` could not take it at all: `note-claims.mjs` imports `walkMarkdownTree` from there, so the dependency would have closed a cycle.

| Export                        | Signature                                | Returns                                                                                                                           | Use it when                                                                                                                            |
| ----------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `KNOWN_DOCUMENT_SUBTYPE_MAPS` | `const KNOWN_DOCUMENT_SUBTYPE_MAPS`      | —                                                                                                                                 | The note-type → document-subtype maps this toolchain ships.                                                                            |
| `ACTOR_TYPES`                 | `const ACTOR_TYPES`                      | —                                                                                                                                 | Every note type any shipped map compiles into an **Actor**.                                                                            |
| `DEFAULT_DOCUMENT_SUBTYPES`   | `const DEFAULT_DOCUMENT_SUBTYPES`        | —                                                                                                                                 | The map a pack declaring no `system:` compiles its documents against.                                                                  |
| `SHIPPED_SYSTEMS`             | `const SHIPPED_SYSTEMS`                  | —                                                                                                                                 | Every system this toolchain ships a map for, by id.                                                                                    |
| `SYSTEM_DOCUMENT_CLASSES`     | `const SYSTEM_DOCUMENT_CLASSES`          | —                                                                                                                                 | The Foundry document classes a system compiles its own data into.                                                                      |
| `subtypeMapFor`               | `function subtypeMapFor(system)`         | `import("./document-subtypes.mjs").DocumentSubtypeMap\|undefined` Its map, or `undefined` where this toolchain ships none for it. | The map one system ships, by its id.                                                                                                   |
| `schemaSubtypeOf`             | `function schemaSubtypeOf(system, type)` | `string` The document subtype to look up.                                                                                         | The document subtype a note type compiles into for one system — the translation the _schema_ check needs, and the reason it needs one. |

### `engine.noteIds`

The id a note's document is filed under: its pinned `id:`, when a note authors one, or otherwise a hash of its canonical address. The canonical address (`sohl-sohl-miscgear-bowlcer`) is a readable identity that `content-lint` already guards — a duplicate address is a build error — so the derived id inherits that guarantee. An author who must keep a document's identity stable across a shortcode rename pins an `id:`.

| Export          | Signature                                    | Returns                                                                                                   | Use it when                                                            |
| --------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `noteDocId`     | `function noteDocId(fm, { pkg, maps } = {})` | `string\|undefined` The document's `_id`, or `undefined` when the note has no address to derive one from. | The document id a note compiles under: its pin, or its address.        |
| `resolveNoteId` | `function resolveNoteId(fm, opts?)`          | `object\|null\|undefined` `fm`, for chaining.                                                             | Fill a note's `id` in place, so everything downstream reads one value. |

### `engine.metadataIndex`

The published content index — the artifact packages exchange addresses through. **A package publishes its own index; a consumer fetches the ones it depends on.** That is the whole mechanism.

`loadForeignIndexes` keeps address-less dependency identities in `stubs` for
`addressHit` and in `references` for typed reference resolution. They do not
enter `index`, resolve as page links, or participate in `shortcodeHit`. Pass
`{ references: false }` as the fourth argument when only the published index is
needed; `references` and `stubs` are then empty.

| Export                         | Signature                                                                         | Returns                                                                                                                                                                                                                                                                                                                                                     | Use it when                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------ | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `METADATA_RELATIONSHIP_KINDS`  | `const METADATA_RELATIONSHIP_KINDS`                                               | —                                                                                                                                                                                                                                                                                                                                                           | The relationship kinds that are dependencies, and therefore citable; a relationship of another kind declaring `itemCatalog: true` is read as well.                                                                                                                                                                                                     |
| `metadataFileName`             | `function metadataFileName(pkg)`                                                  | `string` The file name, e.g. `sohl-metadata.jsonl`.                                                                                                                                                                                                                                                                                                         | What a package's content index is called, wherever it is written or fetched.                                                                                                                                                                                                                                                                           |
| `metadataRelationships`        | `function metadataRelationships(config)`                                          | `Array<{id: string, manifest: string, buildManifest: string\|undefined, kind: string, verified: string\|undefined}>` The dependencies, in declaration order.                                                                                                                                                                                                | Every dependency whose published index this build resolves addresses through.                                                                                                                                                                                                                                                                          |
| `noContentIndexPackages`       | `function noContentIndexPackages(config)`                                         | `{ReadonlySet<string>}` The content package names.                                                                                                                                                                                                                                                                                                          | Every package a relationship declares `contentIndex: false` on, keyed by the content package name a link into it would use.                                                                                                                                                                                                                            |
| `metadataCacheDir`             | `function metadataCacheDir(config, id, version)`                                  | `string` The directory.                                                                                                                                                                                                                                                                                                                                     | The cache directory for one dependency's index at one version.                                                                                                                                                                                                                                                                                         |
| `isComplete`                   | `function isComplete(dir)`                                                        | `boolean` True when it was fetched to completion.                                                                                                                                                                                                                                                                                                           | Whether a dependency's cache is present and complete.                                                                                                                                                                                                                                                                                                  |
| `markComplete`                 | `function markComplete(dir, file, sha256?)`                                       | `void`                                                                                                                                                                                                                                                                                                                                                      | Mark a dependency's cache complete.                                                                                                                                                                                                                                                                                                                    |
| `cachedMetadataFiles`          | `function cachedMetadataFiles(config)`                                            | `string[]` One index file per declared dependency.                                                                                                                                                                                                                                                                                                          | The fetched index files this build resolves foreign addresses against.                                                                                                                                                                                                                                                                                 |
| `cachedIndexFile`              | `function cachedIndexFile(config, id)`                                            | `string` Or undefined when none is cached. The index file.                                                                                                                                                                                                                                                                                                  | The newest complete cached index file of one package, or nothing when none is cached.                                                                                                                                                                                                                                                                  |
| `cachedMetadataIndexes`        | `function cachedMetadataIndexes(config)`                                          | `Array<{id: string, file: string, text?: string, picture?: true}>` One entry per declared dependency and picture package.                                                                                                                                                                                                                                   | The same fetched indexes, each paired with the package that published it; a picture package's entry is marked `picture` and carries the verified `text`, which every reader parses instead of the file.                                                                                                                                                |
| `artPackageIndexFile`          | `function artPackageIndexFile(config, entry)`                                     | `string` The cached index file.                                                                                                                                                                                                                                                                                                                             | Where one `art.packages` entry's index is cached, keyed by its pinned digest.                                                                                                                                                                                                                                                                          |
| `artPackageError`              | `function artPackageError(config, index, message)`                                | `Error` Located at `art.packages[index]` when the configuration has a file.                                                                                                                                                                                                                                                                                 | Report a problem with one pinned picture-package index.                                                                                                                                                                                                                                                                                                |
| `cachedArtPackageIndexes`      | `function cachedArtPackageIndexes(config)`                                        | `Array<{id: string, file: string, text: string, picture: true}>` One entry per picture package, with the verified text.                                                                                                                                                                                                                                     | The cached index of every picture package, read once, hashed and parsed from the same bytes, and filed under the package it is pinned as. An unfetched index, bytes that differ from the pin, a line that does not parse, a record of another package or an image or icon row whose `asset.path` fails `artPackagePathProblem` throws a located error. |
| `artPackagePathProblem`        | `function artPackagePathProblem(value, tuple)`                                    | `string` The problem, or `""`.                                                                                                                                                                                                                                                                                                                              | Whether a picture-package row's `asset.path` is `<images\|icons>/…/<shortcode>.<ext>`, relative, with no empty, `.` or `..` segment and no backslash.                                                                                                                                                                                                  |
| `newestVersionDir`             | `function newestVersionDir(dirs)`                                                 | `string` The newest one.                                                                                                                                                                                                                                                                                                                                    | The newest cached version among several version-keyed cache directories.                                                                                                                                                                                                                                                                               |
| `loadForeignIndexes`           | `function loadForeignIndexes(config, localPackages, bases?, { references } = {})` | `{index: Map<string, object>, references: Map<string, object>, stubs: Map<string, object>, packages: Set<string>, requires: Map<string, string[]>, stale: Array<{package: string, reason: string}>}` The destination index, reference identities, address-less stub identities, contributing packages, required modules by package, and unreadable indexes. | Resolve foreign destinations and identities from fetched indexes.                                                                                                                                                                                                                                                                                      |
| `cachedIndexPath`              | `function cachedIndexPath(config, pkg)`                                           | `string` A path to name in a diagnostic.                                                                                                                                                                                                                                                                                                                    | Where a dependency's fetched index sits, for naming it in a diagnostic.                                                                                                                                                                                                                                                                                |
| `unaddressableForeignPackages` | `function unaddressableForeignPackages(foreignIndex)`                             | `Array<{package: string, entries: number, sampleKey: string}>` One finding per drifted package, in the order the index first names each.                                                                                                                                                                                                                    | Whether a fetched index can still be _addressed_, as distinct from read.                                                                                                                                                                                                                                                                               |
| `formatUnaddressableFinding`   | `function formatUnaddressableFinding(finding, config)`                            | `string` The formatted diagnostic, path first on the line.                                                                                                                                                                                                                                                                                                  | One finding, in the standard `file:line:column: severity: message` form.                                                                                                                                                                                                                                                                               |

### `engine.foundryEntries`

Deriving Foundry addresses and journal anchors for individual notes in the content index.

| Export              | Signature                                                         | Returns                                                                                                                 | Use it when                                                         |
| ------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `LEAD_ANCHOR`       | `const LEAD_ANCHOR`                                               | —                                                                                                                       | The reserved anchor name for a journal's **first** page.            |
| `anchorsOf`         | `anchorsOf(entryUuid, entryId, body, name, syntax?, pageSource?)` | `Record<string, string>` The anchors.                                                                                   | Every anchor of a note's journal, as `anchorName → Foundry target`. |
| `entriesForNote`    | `function entriesForNote(fm, name, address, body, ctx)`           | `{Array<object>}` One or two entries, in {@link buildManifest}'s shape.                                                 | The manifest entries a single note produces.                        |
| `foundryIdentities` | `function foundryIdentities(config?)`                             | `{contentPackage: string, addressContext: object, foundryPackageId: string, packRouter: object, docEntryTypes: object}` | The identities an emission runs against, from configuration.        |

`ctx.pageSource` supplies captured source provenance for a private journal; `ctx.file` and `ctx.bodyLine` locate diagnostics. `anchorsOf` accepts the same optional provenance as its final argument. A private journal route requires captured source.

A generated dictionary headword maps to its containing page's UUID followed
by its word fragment. Other authored spans keep their containing-page
mapping.

### `engine.contentSession`

One invocation's content capture and lazy prepared views. Import the namespace
from `@heroiclands/package-build/engine`, or import the functions directly from
`@heroiclands/package-build/engine/content-session`.

| Export                   | Signature                                | Returns                    | Use it when                                                                 |
| ------------------------ | ---------------------------------------- | -------------------------- | --------------------------------------------------------------------------- |
| `CONTENT_TARGETS`        | `readonly [index, lint, links, compile]` | the closed execution order | Selecting operations in a shared invocation.                                |
| `createContentSession`   | `async createContentSession(options?)`   | `Promise<ContentSession>`  | Sharing source work across content operations.                              |
| `registerExceptionNotes` | `registerExceptionNotes(stage, records)` | `void`                     | Registering the authored notes of captured records with an exception stage. |

Options are the resolved `config`, `contentBase`, `assetsBase`,
`skipDirectories` and compile `router`. Without `sqlNotes`, `sqlMode: "skip"`
makes the session a check build's: no SQL database is loaded and no query is answered, and
`session.sqlMode` reports the mode. Pass `sqlNotes: [file, ...]` with `sqlMode: "skip"`
to answer only those notes' fences, inline queries and event views. File paths
resolve against the working directory. `session.sqlNotes` holds a frozen copy
of the absolute paths. Every note remains in index, lint, links and compile.
An empty selection answers no SQL; files outside the captured scope select
no note. A selection with `sqlMode: "answer"` is refused.
Paths and scope default from that
configuration. The session binds its exact configuration object, canonical
roots, directory scope and router. `assertContext(options?)` refuses reuse
with a different bound value. A new invocation, an input edit, a changed
dependency cache or a changed configuration needs a fresh session; no state
is persisted or shared across sessions.

The session exposes `config`, `contentBase`, `assetsBase`, `skipDirectories`,
`router`, physical `inventory`, raw `sources`, derived `records`, authored
`parsed` notes, preparation `problems` and captured dependency `foreign`
views. Treat these inputs as read-only. Parsed notes retain exact `raw`
strings, trimmed `body`, authored `frontmatter` and file coordinates; malformed
or untyped physical files remain available to raw checks. Derivation and
publication use their own record projections, including per-system clones.

| Method                    | Result and scope                                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `syntax(text)`            | Memoized block, alert and span scanner results for that exact string; a different projection has its own positions. |
| `sqlTables(audience?)`    | Prepared SQL and generated sections for `all` (default) or `public`, once per audience in this context.             |
| `linkTables()`            | Source-audience results selected for prose-link checking.                                                           |
| `audit(kind?)`            | The diagnostic link index for `links` (default) or `lint`; this stays separate from routed native resolution.       |
| `publication()`           | The complete `PreparedContentIndex`, including source-audience and native bodies.                                   |
| `compileCorpus()`         | Records, parsed notes, native SQL, scanner projections and the routed compiler link index.                          |
| `prepare(targets)`        | Prepare selected closed targets in `CONTENT_TARGETS` order before a caller starts a writer; returns the session.    |
| `assertContext(options?)` | Check configuration, roots, scope and router against the captured context.                                          |
| `dispose()`               | Invalidate derived views and methods at the end of the invocation.                                                  |

SQL query answers remain local to each audience preparation; their databases
close inside preparation. The session reuses results without sharing a public
answer with the complete native corpus. Scanner results are also read-only.
`prepare` refuses writers when shared source preparation or the existing note
state preflight fails. Ordinary lint findings add no gate to compilation.

```js
import { contentSession, contentIndex, compendiums } from "@heroiclands/package-build/engine";

const session = await contentSession.createContentSession({ config });
try {
  await session.prepare(["index", "compile"]);
  contentIndex.emitContentIndex({ config, publication: await session.publication() });
  await compendiums.compilePacks({ config, session });
} finally {
  await session.dispose();
}
```

### `engine/content-sources.mjs`

Reachable through `@heroiclands/package-build/engine/content-sources`; the
session uses these physical input adapters without adding a namespace export.

| Export                  | Signature                                                            | Returns                          | Use it when                                                  |
| ----------------------- | -------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------ |
| `captureContentSources` | `captureContentSources(contentBase, assetsBase, skipDirectories)`    | `{sources, indexSources, paths}` | Capturing exact text and physical path walks before parsing. |
| `isContentSource`       | `isContentSource(file, text)`                                        | boolean                          | Selecting notes and data files for content checks.           |
| `capturedSources`       | `capturedSources(contentBase, sources, skipDirectories, extensions)` | generator of `[file, raw]`       | Selecting a raw checker's physical scope from captured text. |

`sources` maps absolute text-file paths to `{raw}`. `indexSources` retains the
index walk's selected Markdown order. `paths` retains `{root, file, name,
directory}` for each physical walk, including its root identity so overlapping
content and asset scopes preserve their own filtering and order.

### `engine/first-use.mjs`

Import from `@heroiclands/package-build/engine/first-use`.

| Export                  | Signature                                                            | Returns                  | Use it when                                                                        |
| ----------------------- | -------------------------------------------------------------------- | ------------------------ | ---------------------------------------------------------------------------------- |
| `nameUses`              | `nameUses(markdown, vocabulary?)`                                    | `NameUse[]`              | Listing the uses of names a body's prose makes, each with the key it counts under. |
| `boldFirstUses`         | `boldFirstUses(markdown, vocabulary?)`                               | `string`                 | Marking the first use of each key in a body's prose before a target renders it.    |
| `firstUsePlugin`        | `md.use(firstUsePlugin)`                                             | —                        | Rendering the marks as strong text in a markdown-it parser.                        |
| `FIRST_USE_OPEN`        | constant                                                             | `"\uFDD0"`               | Recognizing where a first use opens in expanded markdown.                          |
| `FIRST_USE_CLOSE`       | constant                                                             | `"\uFDD1"`               | Recognizing where a first use closes in expanded markdown.                         |
| `createFirstUseChecker` | `createFirstUseChecker({ records, index, parsed, syntax, catalog })` | `checker({ file, raw })` | Checking a note's marked names against the index.                                  |
| `createNameFormChecker` | `createNameFormChecker({ records, index, catalog })`                 | `checker({ file, raw })` | Checking visible names for diacritics that differ from a declared name form.       |

A `NameUse` is `{start, end, key, emphasised}`: the use's UTF-16 range in the
markdown, the key it counts under, and whether it sits inside authored strong
text. The key is a name wikilink's address, a span's `ref`, or the span's
case-folded label with its `lang`. `vocabulary` is `{types, packages,
noIndexPackages, contentPackage}`, which reads every spelling of an address as
one note; without it an address is keyed as written. Only prose counts:
headings, tables, captions, raw HTML, code, verse and runs that state `lang`,
`font` or `enc` neither take the bold nor count. `boldFirstUses` wraps each
first use in the two marks, except one already inside authored strong text,
and `firstUsePlugin` turns each mark in inline text into a `strong` token and
drops a mark anywhere else. `expandContent` runs `boldFirstUses` on the
author's prose for every target, and `createRenderer` installs the plugin on
every target.

Construct one checker with the session's read-only `records` and
`await session.audit("lint")`. Call it for each existing link-index note.
It performs no I/O and returns `{file, line, column, severity: "warning",
rules, message}` diagnostics. `rules` is a list of applicable rule names,
merged into one warning for each occurrence: `unlinked-name` for a `.name`
span without `ref` whose label is an indexed full name or listed form. Plain
text is not searched. The command's lint target constructs the
checker once, uses exact authored `raw` strings and keeps these findings
advisory. See the [authoring conventions](authoring/links-and-markup.md#marking-names-in-prose).

Supply the invocation's `catalog` to share its full-name and form lookup with
the package names report. Optional `parsed` maps absolute files to captured
`{raw, body, bodyLine?, bodyColumn?}`; `syntax` is the session's scanner
projection. When the captured raw text matches, the checker rebases the body's
existing name inventory into its authored raw source coordinates. Standalone
calls use their supplied raw text.

### `engine/name-markup.mjs`

Import from `@heroiclands/package-build/engine/name-markup`.

| Export            | Signature                                               | Returns                                        | Use it when                                                                                        |
| ----------------- | ------------------------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `inlineText`      | `inlineText(tokens)`                                    | `string`                                       | Reading visible name text from actual parsed inline children and their resolved reference context. |
| `rebaseNameSpans` | `rebaseNameSpans(spans, { raw, bodyLine, bodyColumn })` | Copied name spans at original file coordinates | Rebasing a captured body inventory and attribute ranges without parsing it again.                  |

`scanSpans(source)` returns `{spans, names, errors}`. `names` contains the same
span objects with the exact `name` class, including spans inside links. Each
span retains `text`, `attrs`, offsets, 1-based line/UTF-16 column and `visible`
text from actual parsed children. `contentEnd` is the exclusive raw inner-label
endpoint. `attributePositions` maps each named attribute to `key` and `value`
ranges with `{start, end, line, column}`. Offsets are 0-based with exclusive
ends. Rebasing copies these values and leaves the captured inventory unchanged.

The leaf module exports the declaration types `ContentSpan`, `SpanSourceSite`,
`SpanAttributePosition`, `SpanFinding` and `SpanScan`. The generic rebasing
helper retains additional fields of the captured span subtype.

`engine/extension-attributes.mjs` exposes the shared attribute grammar:

| Export                     | Signature                                                         | Returns                                       | Use it when                                                                                                   |
| -------------------------- | ----------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `parseExtensionAttributes` | `parseExtensionAttributes(source, { idPattern, positions } = {})` | `{id, classes, values, problems, positions?}` | Parsing identifiers, ordered classes and named values; `positions: true` retains attribute key/value offsets. |

Attribute-parser positions are ranges within its supplied attribute source;
the span scanner maps them to Markdown coordinates. The optional range map
does not change the parsed values.

### `engine/name-rows.mjs`

Import from `@heroiclands/package-build/engine/name-rows`.

| Export         | Signature            | Returns                     | Use it when                                                            |
| -------------- | -------------------- | --------------------------- | ---------------------------------------------------------------------- |
| `NAME_COLUMNS` | `const NAME_COLUMNS` | Frozen ordered column names | Reading `owner`, `name`, `type`, `subType`, `ref`, `line`, `column`.   |
| `namesRows`    | `namesRows(records)` | `NameRow[]`                 | Projecting own-note occurrences into SQL rows without I/O or mutation. |

Rows preserve record and occurrence order. `owner` is the canonical NOTE page
derived from the record's canonical Address, including for native Item
sources; an unaddressable record keeps `null`. Assets and documentation mirrors
contribute no rows. Each row carries the occurrence's visible `name`, nullable
`type`/`subType`, and numeric 1-based `line`/UTF-16 `column`. SQL ingestion fixes
text columns as `VARCHAR` and positions as `BIGINT`, including empty,
entirely-null and late-supplied classifications.

### `engine/names.mjs`

Import from `@heroiclands/package-build/engine/names`.

| Export                  | Signature                                                          | Returns                           | Use it when                                                                                     |
| ----------------------- | ------------------------------------------------------------------ | --------------------------------- | ----------------------------------------------------------------------------------------------- |
| `normalizeName`         | `normalizeName(text)`                                              | `string`                          | Normalizing NFC, apostrophes and whitespace and folding case, as names are matched.             |
| `displayName`           | `displayName(text)`                                                | `string`                          | Normalizing NFC, apostrophes and whitespace while keeping case, as names are displayed.         |
| `nameForms`             | `nameForms(text)`                                                  | `string[]`                        | Enumerating supported whole-label possessives and regular plurals.                              |
| `createNameCatalog`     | `createNameCatalog({ records, index })`                            | `NameCatalog`                     | Sharing indexed full-name, alias and resolved Address matching across checks.                   |
| `createNameFormMatcher` | `createNameFormMatcher({ records, index })`                        | `{match, canStart, longest}`      | Looking up a spelling against every declared name form, ignoring diacritics to find candidates. |
| `collectUnwrittenNames` | `collectUnwrittenNames({ records, catalog })`                      | `{groups, firstUse}`              | Grouping every unresolved captured occurrence by supplied classification.                       |
| `analyzeNameSpans`      | `analyzeNameSpans(spans, { file, vocabulary, types } = {})`        | `{names, findings}`               | Validating supplied `data-type` against actual note declarations at attribute-key positions.    |
| `createNamesReport`     | `createNamesReport({ package: contentPackage, records, catalog })` | `NamesReport`                     | Preparing deterministic current-package unwritten and conflicting groups without I/O.           |
| `namesReportFinding`    | `namesReportFinding(report, { contentBase } = {})`                 | A located warning, or `undefined` | Formatting one human package advisory with every reported use.                                  |

`NameCatalog` provides `recognize(label, preferred?)` and `resolve(target)`;
indexed full names and declared aliases share canonical identity, and ambiguous
labels retain every candidate. Dependency names come from the captured link
index; folder-note identities are excluded. These pure helpers read the
invocation's existing corpus.

`createNameFormMatcher` indexes the full names, language forms, demonyms and,
for beings, given and clan names of the local records and the captured
dependency index. `match(text, owner?, kind?)` returns `undefined` for a
spelling no declared form folds to, `{declared, replacement}` for a spelling
that differs from its one declared form in diacritics, and `{}` otherwise.
`canStart(word)` and `longest` bound a scan of prose for multi-word names.

`analyzeNameSpans` accepts actual parsed spans at file coordinates, with
`visible`, `attrs`, `line`, `column` and optional `attributePositions`. It
returns valid five-field `MarkedName` entries and supplied-value error findings.
`vocabulary` defaults to `NOTE_VOCABULARY`; `types` supplies additional bare
types from configured declarations. Callers propagate findings through their
existing preparation error channel.

`NamesReport` has `{package, unwritten, conflicts}`. Each unwritten group has
`{type, subType, names: [{name, uses}]}`. Each conflict has
`{name, kinds: [{type, subType, uses}]}`. A use has
`{owner, file, line, column}`, with its file relative to the content root and
the same NOTE/null owner convention as `namesRows`. Untyped uses are excluded
from conflicts; matching bare-type/subtype refinements are compatible.
`namesReportFinding` rebases file paths with `contentBase`, anchors the advisory
at the earliest reported actual use, and returns no warning for an empty report.

### `engine.contentIndex`

Collecting and publishing this package's content index. Records describe note frontmatter, assets, prose and event anchors, and the document targets those notes produce. Dynamic publication prepares generated Markdown and scalar expressions for the selected audience. The published index materializes the effective apparent population in every record, including GM records, and sets actual to null when it differs from apparent; local complete records retain actual figures.

For a note whose journal routes to a private pack, public metadata represents a heading containing an expression by its literal `{#id}`: the id is both the target and its published name. A dynamic heading without an explicit id has no public heading target. Other safely declared anchors on the private page remain resolvable. Public metadata does not expose the concealed expression or query text; private rendering retains complete values.

The index derives `record.chargen` for culture and character creation notes.
A culture supplies `cultureAddress` and `occupations`. A companion also
supplies `chargenAddress`, an optional `guideAddress`, `origins`, `tables` and
`rows`. A companion's `occupations` come from the selected culture. An
unresolved Address produces a warning. Missing optional links and origins are
omitted, as are tables that depend on an unavailable origin or culture. Other
choices remain available, with their authored weights and ranges.

For player-facing output, `collectContentIndex` supplies `record.publicChargen`.
It omits this field on GM-only and draft notes. If a public occupation
catalog or companion uses a GM-only or draft source, the index reports a
`chargen.visibility` error. With a `problems` array, `collectContentIndex`
adds the finding to that array and omits `publicChargen` on the affected
record. Without the array, it throws and the build fails.

`serializeContentIndex` writes the public result as `chargen` in JSON Lines
and omits the field when no public result exists.

In the published index, each Address is an object with `address`, `anchor`
and `anchorKind`. For example, the culture in the
[worked companion](guides/reference-pages.md#write-a-character-creation-companion)
has the following `cultureAddress` value.

```json
{ "address": "thalorna-note-lore-khelathiclt", "anchor": null, "anchorKind": null }
```

In SQL, `cultureAddress` holds the canonical string `thalorna-note-lore-khelathiclt`.
The same conversion applies to each Address, including those in `skills`
and `affiliations`. Local keys remain strings and belong to one note and
collection. Each `ordinal` starts at 1 within its list.

- `chargen_occupations` reads the culture's catalog once. Each entry has
  `cultureAddress`, `key`, `ordinal`, `name`, `description`, `occupationNote`,
  `skills` and `affiliations`. The pair `(cultureAddress, key)` identifies
  the occupation across label changes.
- `chargen_origins` has `chargenAddress`, `key`, `ordinal`, `placeAddress`
  and `name`. The place supplies the default name.
- `chargen_tables` has `chargenAddress`, `cultureAddress`, `key`, `ordinal`,
  `kind`, `purpose`, `originKey` and `die`. An absent `when.origin` gives
  a null `originKey`.
- `chargen_rows` has `chargenAddress`, `cultureAddress`, `tableKey`,
  `ordinal`, `ref`, `sourceAddress`, `name`, `description`, `placeAddress`,
  `occupationNote`, `skills`, `affiliations`, `weight`, `rangeStart` and
  `rangeEnd`. An origin's source is its place. A livelihood or trade's source
  is its culture. Both endpoints are inclusive. Choice lists have null
  weights and endpoints.

These four relations have fixed SQL types even when a column contains
only nulls or empty lists. `ordinal`, `die`, `weight`, `rangeStart` and
`rangeEnd` are `BIGINT`. Both `skills` and `affiliations` are `VARCHAR[]`.
All other columns are `VARCHAR`. DuckDB infers the nested field types in
`notes.chargen` and `entries.chargen` from the records it reads. Use the
dedicated relations for queries that need consistent types across packages.

Join a row to its table on `chargenAddress` and `tableKey = key`. Use
`ordinal` to keep row order. For a public query, open the notes database
with `audience: "public"`. The character creation relations omit records
with hidden sources as a unit so a weighted table never loses individual
outcomes. See the [worked SQL fences](guides/reference-pages.md#write-a-character-creation-companion).

Own-note records carry derived `names` entries in source order as
`{name, type, subType, ref, line, column}`. Missing classifications and an
absent `ref` are explicit `null`; no occurrences gives `[]`. Positions refer to original authored span
openings, before generated content. Metadata JSONL transports these entries
to dependency SQL without an additional artifact. This field is reserved for
derived data, and is not an authored frontmatter key.

`buildIndexRecord` and `indexRecordsForNote` accept `bodyColumn` alongside
`bodyLine` to locate the authored body's first UTF-16 character. Their optional
`nameTypes` iterable, also accepted by `collectContentIndex` and
`indexRecordsFor`, supplies additional bare kinds from configured type
declarations. `indexRecordsFor` defaults that iterable to the resolved
configuration's `itemTypes`. The optional `itemFieldTables` accepted by
`collectContentIndex` are the configured item field tables, from which a
note's knowledgebase category is derived where its type declares the field
that states it; when they are absent, no category is derived. A supplied
configuration also governs document addresses in indexed notes independently
of ambient configuration discovery.

The content index and published note pages derive `data.category` from a field
marked `kbcat: true` when the note does not author a category. An authored
`data.category` takes precedence. When multiple configured systems provide a
valid value, the system identifier that sorts first in UTF-16 code unit order
wins, independent of registry insertion order.

| Export                       | Signature                                                                                                                                                                                                                                                                                                                                                                     | Returns                                                                                                                                                                                                                  | Use it when                                                                                                                                                                                                                                                                         |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `noteAddress`                | `function noteAddress(frontmatter, contentPackage)`                                                                                                                                                                                                                                                                                                                           | `{slug: string, canonical: string}\|null` `slug` is what goes inside `[[…]]` within this package; `canonical` is the fully qualified key the manifest files the note under, carrying the package and the system as well. | The address a wikilink writes to reach a note, or `null` when it has none.                                                                                                                                                                                                          |
| `sortKeysDeep`               | `function sortKeysDeep(value)`                                                                                                                                                                                                                                                                                                                                                | `unknown` The value with every plain object's keys in sorted order.                                                                                                                                                      | Recursively sort an object's keys, so serialization is order-independent.                                                                                                                                                                                                           |
| `asciiName`                  | `function asciiName(name)`                                                                                                                                                                                                                                                                                                                                                    | `string\|null` The ASCII form, or `null` when there is no name, or nothing printable survives.                                                                                                                           | A note's display name reduced to printable 7-bit ASCII.                                                                                                                                                                                                                             |
| `asciiForms`                 | `function asciiForms(name)`                                                                                                                                                                                                                                                                                                                                                   | `Record<string, string[]>` Possibly empty, never null: a note listing no form has an empty map, which a consumer iterating it need not check first.                                                                      | A note's listed name forms reduced to printable 7-bit ASCII, by language.                                                                                                                                                                                                           |
| `serializeContentIndex`      | `function serializeContentIndex(records, foreign)`                                                                                                                                                                                                                                                                                                                            | `string` One compact JSON object per line, newline-terminated.                                                                                                                                                           | Serialize records as JSON Lines.                                                                                                                                                                                                                                                    |
| `indexRecordsFor`            | `indexRecordsFor({ contentBase, assetsBase, config, skipDirectories, problems, parsed, sources, syntax, nameTypes, foreignIndex, foreignReferences, timings, cache, masterRecords, identifiedMasters, assetRecords, warnings } = {})`                                                                                                                                         | `object[]` One record per note, plus one per documentation entry.                                                                                                                                                        | The index records for a content tree, without writing anything.                                                                                                                                                                                                                     |
| `publicationIndexRecordsFor` | `publicationIndexRecordsFor(options)`                                                                                                                                                                                                                                                                                                                                         | `object[]`                                                                                                                                                                                                               | Internal publishing adapter for `indexRecordsFor` options; collect and refuse findings before returning records.                                                                                                                                                                    |
| `indexRecordsForNote`        | `indexRecordsForNote({ frontmatter, body, bodyLine, bodyColumn, nameTypes, relPath, absPath, raw, contentPackage, manifest, addressContext, dateContext, resolveRole, syntax, runContext, assetRecords })`                                                                                                                                                                    | `object[]`                                                                                                                                                                                                               | Derive the note's own record and its documentation record from parsed text.                                                                                                                                                                                                         |
| `preparePublicationBodies`   | `async preparePublicationBodies({ contentBase, config, records, parsed, foreign, router, syntax, prepareAudience, sqlMode, sqlNotes, exceptionTracker, settlementWarnings, deferReferences, deferPageLists })`                                                                                                                                                                | `Promise<{expandedBodies: Map, foundryBodies: Map}>` — public declarations and destination-native bodies with source provenance                                                                                          | Prepare publication bodies without writing files.                                                                                                                                                                                                                                   |
| `prepareContentIndex`        | `async prepareContentIndex({ contentBase, config, session } = {})`                                                                                                                                                                                                                                                                                                            | `Promise<PreparedContentIndex>` — the captured source context and complete expanded bodies, described below                                                                                                              | Prepare dynamic publication without writing files.                                                                                                                                                                                                                                  |
| `emitContentIndex`           | `emitContentIndex({ contentBase, outDir, config, publication, check } = {})`                                                                                                                                                                                                                                                                                                  | `{file: string, notes: number, assets: number, records: number, bytes: number, full: number, draft: number, stub: number, dictionary: {file: string, rows: number}, terms: {file: string, rows: number}}`                | Synchronously publish public metadata, dictionary and terms datafiles, omitting foreign picture rows (`publishedIndexRecords`); dynamic content requires a complete `publication`.                                                                                                  |
| `publishedIndexRecords`      | `publishedIndexRecords(records, contentPackage)`                                                                                                                                                                                                                                                                                                                              | `object[]`                                                                                                                                                                                                               | The records a package publishes: source notes and their companions, excluding foreign picture rows.                                                                                                                                                                                 |
| `buildIndexRecord`           | `buildIndexRecord({ frontmatter, relPath, absPath, raw, contentPackage, body, bodyLine, bodyColumn, nameTypes, manifest, addressContext, dateContext, resolveRole, syntax, runContext, assetRecords })`                                                                                                                                                                       | `Record<string, any>` — the record, with derived fields sorted deep                                                                                                                                                      | building one note's content-index record; refuses a note that authors a key the index derives itself (`package` among them) before building anything                                                                                                                                |
| `collectContentIndex`        | `collectContentIndex(contentBase, { contentPackage, currentDate, defaultCalendar, configFile, rootDir, fonts, metadataCache, languages, skipDirectories, assetsBase, manifest, problems, addressContext, foreignRecord, parsed, sources, syntax, nameTypes, timings, cache, requiredModules, masterRecords, assetRecords: suppliedAssetRecords, warnings, itemFieldTables })` | `Array<Record<string, any>>`                                                                                                                                                                                             | reading a whole content tree into index records, in a total order independent of directory-read order; an item note yields two records (its own and its documentation journal's), and each asset root yields one per file; each note carries its resolved culture as `data.culture` |
| `resolveCultures`            | `resolveCultures(records, { contentPackage, contentBase, foreignRecord, problems, parsed })`                                                                                                                                                                                                                                                                                  | `Array<Record<string, any>>` — the same records                                                                                                                                                                          | writing each note's all-notes culture into `data.culture` and recording its public culture; public output must use the population projection to substitute the public value; parents that disagree give a finding into `problems`, or one thrown Error listing every conflict       |

`prepareContentIndex` resolves `contentBase` from the configured `paths.content`
when omitted. Pass its returned object directly to `emitContentIndex`; a copy or
reconstructed object does not carry the checked preparation. Its
`PreparedContentIndex` contains:

| Field            | Value                                                                                                                                              |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `config`         | The resolved configuration object used for preparation.                                                                                            |
| `contentBase`    | The absolute source root.                                                                                                                          |
| `records`        | The complete note, documentation and asset records, including hidden providers needed for lineage.                                                 |
| `parsed`         | A `Map` keyed by absolute note file, holding authored `frontmatter`, `body`, `raw`, `bodyLine` and `bodyColumn`.                                   |
| `expandedBodies` | A `Map` keyed by absolute note file, holding `markdown`, its body-relative `lineMap` of `{line, generated}` entries, and optional `generatedFrom`. |
| `foundryBodies`  | A `Map` with the same body shape, prepared against the complete native compendium corpus.                                                          |
| `syntax`         | Optional session-local scanner projection function; read-only and valid for that session's lifetime.                                               |
| `sqlMode`        | `answer`, or `skip` when the session belongs to a check build with SQL limited to selected notes.                                                  |

Preparation expands SQL tables, page lists, automatic sections and scalar
expressions. Prose declarations in `expandedBodies` use each source's audience:
public notes use public providers and usage; GM notes use the complete corpus.
Automatic lexical sections keep that source audience on every surface.
Explicit native SQL uses the complete corpus in `foundryBodies`.

A `skip` publication holds a placeholder line for each unselected SQL fence.
`emitContentIndex` refuses it unless `check: true` is passed. With `check`, it
writes `CHECK-BUILD` into the output directory, and the `release` and
`deploy` commands refuse that output. Without `check`, it removes an earlier
`CHECK-BUILD` from the directory.

Native own and documentation target maps derive their actual page identities
from `foundryBodies`. Each map contains only prose slugs declared in the
source-audience body and present in the native body, plus the journal's
reserved `$lead` target. A prose target present only on the website remains
valid for website links and prose-link checks; a native link to it is refused.
Native-only slugs and private heading names stay out of a public source's
metadata. Event anchors and authored source positions remain attached to their
sources. A published empty prose-anchor list declares no prose targets,
including on web-only pages.

Pass the envelope directly to the synchronous emitter:

```js
const publication = await prepareContentIndex({ config, contentBase });
const result = emitContentIndex({ publication, outDir });
```

The emitter defaults `config` and `contentBase` from the envelope. If supplied,
they must name that same configuration object and source root. It consumes
`records`, `parsed`, `expandedBodies` and `foundryBodies` without mutating them;
frozen inputs are valid. Every note requires a parsed source and both body
entries.
Missing or mismatched preparation is refused before creating or replacing any
metadata, dictionary or terms file.

Without `publication`, the synchronous emitter accepts authored bodies and
pure frontmatter dictionary or glossary sections. Active SQL, page lists,
scalar expressions, events or other generated sections require
`prepareContentIndex`. The CLI performs this preparation automatically.
`indexRecordsFor` and `collectContentIndex` collect authored records and pure
lexical sections; use preparation and emission to publish dynamic body targets.

On lore and affiliation notes, `data.glossary[].language` requires a
language NOTE Address. Decoding refuses other recognized system
segments at the authored value, naming the complete
`<pkg>-note-skill-<shortcode>` to write. A short local form such as
`skill-provnzlng` is also accepted. See the [glossary language
rules](reference/format-details.md#dictionaries-and-glossaries).

`engine.contentIndex` also re-exports eight names from neighbouring leaf modules, at this same import path:

| Export                | Signature                                                | Returns                                                        | Use it when                                                                                                                                                        |
| --------------------- | -------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `collectAnchors`      | `collectAnchors(body, bodyLine?, resolveRole?, syntax?)` | `Array<{slug: string, line: number, kind: string}>`            | reading a note body's anchors, each with its kind, shared with the link checker and every build that emits a link                                                  |
| `DERIVED_KEYS`        | `const DERIVED_KEYS`                                     | —                                                              | reading which keys the content index adds to a record, and which a note therefore may not author itself                                                            |
| `noteFile`            | `noteFile(contentBase, record)`                          | `string` — the note's absolute path                            | composing an index record's `file.path` (recorded relative, for a byte-stable artifact) back into an openable absolute path                                        |
| `authoredFrontmatter` | `authoredFrontmatter(record)`                            | `Record<string, any>` — the frontmatter without `DERIVED_KEYS` | reading frontmatter with the all-notes `data.culture` and recorded public culture; public output must use the population projection to substitute the public value |
| `isNoteRecord`        | `isNoteRecord(record)`                                   | `boolean`                                                      | telling a note's own record apart from its documentation journal's and from an asset's, when enumerating the corpus                                                |
| `isStub`              | `isStub(record)`                                         | `boolean`                                                      | telling a stub apart from a note that publishes a page; asked of the absent address, which is the whole signal                                                     |
| `isAssetRecord`       | `isAssetRecord(record)`                                  | `boolean`                                                      | telling a record that addresses a file apart from one that addresses a note; the `asset` block is what marks it                                                    |
| `recordPath`          | `recordPath(record)`                                     | `string` — the path the record names inside its package        | ordering or reporting across both record shapes: a note names the `.md` it was parsed from, an asset the file it is                                                |

A note record's `name.full` is the title the note prints, written or derived:
where a note leaves `full` out, the index derives it from the note's language
forms and the record carries `nameFullDerived: true`. A consumer reads the
title from the record's `name.full`, the published content index included. The
functions that derive it are internal and outside the supported contract:
`nameFullOf(name, lang?)`, `synthesizedNameFull(name, lang?)`,
`standardForm(value)` and `writtenName(name, derived)` in `engine/name-forms`,
`synthesizeNameFulls(records, options?)` in `engine/note-name-full`,
`statedNoteLanguage(record)` in `engine/note-language`, and
`withIndexedName(fm, record)`, which gives frontmatter parsed from a file the
record's derived `name`.

### `engine.assetTypes`

The asset types — `icon`, `image` and `audio` — and the three roots they are walked from. An asset is addressed exactly as a note is; what differs is that a `.webp` carries no frontmatter and has nowhere to say what it is, so the root supplies the type and the list of roots is closed.

| Export                    | Signature                                | Returns                                                                                                         | Use it when                                                                                                                                                                     |
| ------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ASSET_TYPES`             | `const ASSET_TYPES`                      | `readonly AssetType[]` — type, root, extensions, description                                                    | walking the roots, or presenting the vocabulary                                                                                                                                 |
| `ASSET_TYPE_NAMES`        | `const ASSET_TYPE_NAMES`                 | `ReadonlySet<string>`                                                                                           | admitting the asset types into a type vocabulary an address is parsed against                                                                                                   |
| `ASSET_SYSTEM`            | `const ASSET_SYSTEM`                     | `string` — always `none`                                                                                        | writing an asset address, whose `<system>` segment is a property of the type rather than of the reference                                                                       |
| `IMAGE_EXTENSIONS`        | `const IMAGE_EXTENSIONS`                 | `readonly string[]` — lowercase, dot-led                                                                        | deciding whether a file under a picture root is an asset at all                                                                                                                 |
| `AUDIO_EXTENSIONS`        | `const AUDIO_EXTENSIONS`                 | `readonly string[]` — lowercase, dot-led                                                                        | the same question for `audio/`                                                                                                                                                  |
| `isAssetType`             | `isAssetType(type)`                      | `boolean`                                                                                                       | scoping a rewrite rule, which may substitute a file and nothing else                                                                                                            |
| `assetTypeOfRoot`         | `assetTypeOfRoot(root)`                  | `AssetType \| undefined`                                                                                        | reading a root directory name back to the type it declares                                                                                                                      |
| `isAssetShortcode`        | `isAssetShortcode(shortcode)`            | `boolean`                                                                                                       | telling an addressable filename from one that carries a version string, a hyphen or a date stamp                                                                                |
| `imageDimensions`         | `imageDimensions(absPath, ext, source?)` | `{width, height} \| undefined`                                                                                  | reading a raster file's own pixel size from its header, which an SVG carries none of and a partial file fails closed on                                                         |
| `DEPLOYED_ASSET_TYPES`    | `const DEPLOYED_ASSET_TYPES`             | `readonly AssetType[]` — `icon` and `image`                                                                     | naming the types a location holds flat, which audio is not                                                                                                                      |
| `isDeployedSuffix`        | `isDeployedSuffix(suffix)`               | `boolean`                                                                                                       | asking whether a path inside `assets/` sits under a picture root, and so deploys flat                                                                                           |
| `deployedSuffix`          | `deployedSuffix(suffix, pkg?)`           | `string` — `<icons\|images>/<basename>`, `<icons\|images>/<pkg>/<basename>` with `pkg`, or the suffix unchanged | turning a source path inside `assets/` into the path the file has in the package, on the CDN and in every location; `pkg` names the picture package a served picture belongs to |
| `shippingLicensesProblem` | `shippingLicensesProblem(value)`         | `string` — a clause, or `""`                                                                                    | checking a `packageBuild.shippingLicenses` value: a list of non-empty, distinct strings                                                                                         |

### `engine.assetIndex`

The asset record: one line of the content index per addressable file. The record is emitted by the package holding the bytes, so its `path` is that package's source path inside `assets/`, which the book stages from; Foundry and the website serve the deployed layout derived from it (`engine.assetShipping`). Every asset is covered by a provenance record that states `attribution`, `license` and `ai`, and a file no record covers is a finding.

| Export                      | Signature                                                                                              | Returns                       | Use it when                                                                                                                                                                  |
| --------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ASSET_ROLES`               | `const ASSET_ROLES`                                                                                    | `readonly string[]`           | naming the closed set of roles a picture may declare                                                                                                                         |
| `ASSET_RECORD_FIELDS`       | `const ASSET_RECORD_FIELDS`                                                                            | `readonly AssetRecordField[]` | reading what an `asset` block carries, and where each field comes from                                                                                                       |
| `PROVENANCE_KEYS`           | `const PROVENANCE_KEYS`                                                                                | `ReadonlySet<string>`         | validating a provenance file, whose keys are derived from the record's own fields                                                                                            |
| `REQUIRED_PROVENANCE_KEYS`  | `const REQUIRED_PROVENANCE_KEYS`                                                                       | `ReadonlySet<string>`         | the keys a provenance file must state — `attribution`, `license` and `ai`; a record resolves wholesale, so one omitting them leaves every file it covers without that answer |
| `PROVENANCE_FILE`           | `const PROVENANCE_FILE`                                                                                | `string` — `provenance.yaml`  | naming the file a directory records provenance for its subtree in                                                                                                            |
| `PROVENANCE_SIDECAR_SUFFIX` | `const PROVENANCE_SIDECAR_SUFFIX`                                                                      | `string` — `.yaml`            | naming a per-file record, which replaces an inherited one wholesale                                                                                                          |
| `collectAssetRecords`       | `collectAssetRecords(assetsBase, { contentPackage, problems, masterRecords, warnings, assetRecords })` | `Array<Record<string, any>>`  | reading a package's asset roots into index records, without walking its notes                                                                                                |

### `./engine/art-provenance`

The supported provenance entry is
`@heroiclands/package-build/engine/art-provenance`. These functions
read and return image bytes; they do not open or write files. The exported `ART_SUBJECTS` array lists the permitted subject values. A master is a PNG
or SVG without `derived`. A WebP, SVG or JPEG derivative carries `derived: "true"`
and the same embedded Address as its master. One Address identifies one master
and any number of derivatives; neither a filename nor a sidecar supplies identity.

`ProvenanceRecord` has optional string fields `address`, `identifier`, `kind`,
`name`, `primaryNote`, `subject`, `nonAiAlternative`, `role`, `derived`, `derivedFrom`, `prompt`, `generator`,
`title`, `creator`, `rights`, `license`, `digitalSourceType`, `created`, `software`,
`description`, `source` and `processing`. It also has optional `formerNames: string[]`,
`composition: ArtComposition` and `ai: boolean`.
Writers require a complete `<package>-<system>-<type>-<shortcode>` Address.
They set both `hl:address` and `dc:identifier` from `address`. Readers fill in
either missing value from the other, retaining disagreements for the checker.
`generator` is a JSON object serialized as a string; `prompt` is verbatim
input, `source` states where the image was obtained, and `processing` describes
how it was made. `description` is separate from the prompt.

Managed XMP fields are identified by namespace URI and property name. Aliased
prefixes and inherited or default element namespaces retain the same values on
an edit; a prefix rebound to a foreign namespace cannot supply a managed value.
The RDF container also uses namespace identity; inherited bindings preserve
eligible editor properties and comments inside it. Content outside RDF is omitted.
Structured titles and rights expose their first RDF list value in the scalar
record; creator credits and former names expose their RDF list order. Unrelated edits preserve every
entry and language tag in `dc:creator` and `dc:rights` lists. An
explicit creator or rights value replaces that whole field; `null` removes it.
When foreign XMP cannot be retained, plain creator entries or one plain
`x-default` rights entry can be rewritten from their exact values. Extra rights
entries, attributes, language tags or structure require the original credit XML;
if that XML cannot be retained safely, the write fails before producing output.
`assertPublicCreators(packet)` in `engine/art-provenance-core` refuses ambiguous
creator properties before public projection. It does not edit the packet.

`creator` and public `asset.attribution` are ordered lists of opaque credit strings.
Provenance writer functions require a list for `creator`; pass `["Artist"]` for
a single credit. Consumers of the public index read `asset.attribution` as a list.
An authored sidecar attribution remains one list entry. The PNG Author text
presents those entries joined by `, `; XMP retains the individual entries.
Unrelated metadata edits preserve existing creator XML, including language tags.
Public derivative credits retain the text without language tags. Explicit `creator` values
replace the whole list, and `null` removes it.

Multiple creator or rights properties are ambiguous, including
attribute and element forms across separate RDF descriptions. An unrelated edit
refuses them; explicitly replace or remove the affected field to edit that packet.
Ordinary property reads preserve raw text
without imposing the stricter AI, composition or alternative rules.

`nonAiAlternative` is stored as `hl:nonAiAlternative` and must be a complete
`<package>-none-image-<shortcode>` or `<package>-none-icon-<shortcode>` Address.
The reader identifies the property by namespace URI and local name, including
aliased attributes and elements with inherited or default namespaces. Foreign
namespace properties do not supply the field. Duplicate properties and values
other than one Address text element or RDF Description attribute are refused.
Reads and writes accept its absence; `checkProvenance` reports it missing on a
known-AI master, including one classified through its source type alone. An
unknown AI status counts as non-AI. `undefined` preserves the field, a string
replaces it, and `null` removes it. Several masters may declare the same target,
including a target in a required content dependency under `relationships.systems`
or `relationships.requires`; optional `recommends` packages cannot supply it. `checkProvenance` refuses self
references and targets among its checked masters that are AI. Collection reports missing alternatives. The content index and session
resolve every declared target after collecting own records and loading dependency indexes;
they require a non-AI image or icon eligible for Foundry shipping.
This validation applies to every operation building the index: `package-build content-index`,
`package-build content build`, `package-build site build`, `package-build pdf`,
`package-build lint`, `package-build links`, and `package-build addresses diff`, as well
as SQL-table preparation. `package-build manifest` also validates when
`packageBuild.converterData` is set.
Website and PDF builds refuse missing or invalid alternatives even though their
output retains the original illustration.
The Foundry reference pass uses the declared target's installed path. Website
and PDF paths retain the source illustration. Non-AI and unknown-status masters
may carry the field and its target must pass the same checks, but it selects a
replacement only for known-AI sources.
`deriveRecord` and public derivative writers omit the field and refuse it in
`repeat`. Derivatives are checked against their master without requiring this
property in their own metadata; carrying it on a derivative is an error.

`masterAssetRecords` projects it as `asset.nonAiAlternative`, with `null` when absent.
The standard index decoder restores an Address value, and
`serializeContentIndex` publishes the canonical string. The public row includes
no prompt, generator, composition recipe or private source path. A provenance
sidecar cannot supply this master field.

`license` is an explicit machine-readable identifier such as `CC-BY-SA-4.0`,
stored as `hl:license`; the build does not extract a license from `rights`
prose. `digitalSourceType` accepts a key of `DIGITAL_SOURCE_TOKENS` or a full
URI and reads back as a URI. `none` or `null` removes it. A PNG with no
addressed record receives `trainedAlgorithmicMedia` on write unless the caller
supplies that field or `ai`; SVG and WebP writers supply no default. `ai` is an
optional boolean stored as `hl:ai`; `null` removes it. Writers use `True` or
`False`; readers also accept `true` and `false`. An explicit value takes
precedence over source type. Malformed or duplicate `hl:ai` declarations and
self-closing `hl:ai` properties are refused. Whitespace after `<` does not turn
bare prose into a declaration. A spaced unprefixed `ai` tag selects validation
only in the managed default namespace, inherited from an open ancestor or
declared on that tag. A closed ancestor, a foreign namespace or a namespace
reset does not supply it. Selection skips quoted values, comments, CDATA,
processing instructions and DOCTYPE contents without parsing a DOM. Selected
packets are validated from their original bytes; earlier unrelated malformed
markup cannot hide a managed attempt. When `hl:ai` is present, malformed or
duplicate source type declarations are also refused. A PNG containing multiple XMP
packets is refused when any packet declares `hl:ai`, even if the other packets
are unrelated. A WebP is also refused
when a later XMP packet declares `hl:ai`, or when the first packet declares
`hl:ai` and a later packet declares a source type. `trainedAlgorithmicMedia`
and `compositeWithTrainedAlgorithmicMedia` conflict with `ai: false`;
`digitalCreation` conflicts with `ai: true`. Other source types do not
establish AI status. Without `ai`, those two generated types and
`digitalCreation` provide the recognized classification; other or absent types
leave it unknown. Derivatives repeat `ai` only when the master explicitly
declares it. Shipping excludes generated and unknown classifications and
requires an allowed exact license ID.

All four readers return `{xmp, standard, packet, record}`: the XMP fields,
standard text fields, packet text or `null`, and their combined record with XMP
winning. SVG, WebP and JPEG have an empty `standard`. PNG uses an XMP `iTXt` chunk
and the standard UTF-8 text chunks listed by `STANDARD_KEYWORDS`; SVG uses
`<metadata id="hl-provenance">`; WebP uses one `XMP ` chunk and JPEG uses an XMP APP1 segment.

| Export                      | Signature                                            | Returns / use                                                                                                                                                        |
| --------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `readProvenance`            | `readProvenance(bytes)`                              | PNG read result; throws for unreadable PNGs                                                                                                                          |
| `readSvgProvenance`         | `readSvgProvenance(input)`                           | SVG read result; refuses invalid UTF-8, missing or prefixed SVG roots and duplicate managed elements                                                                 |
| `readWebpProvenance`        | `readWebpProvenance(bytes)`                          | WebP read result; throws for unreadable containers                                                                                                                   |
| `readJpegProvenance`        | `readJpegProvenance(input)`                          | JPEG read result and `foreignMetadata` flag; throws for unreadable segments                                                                                          |
| `writeProvenance`           | `writeProvenance(bytes, fields, options?)`           | PNG write result                                                                                                                                                     |
| `writeSvgProvenance`        | `writeSvgProvenance(input, fields, options?)`        | SVG write result, also containing `text: string`                                                                                                                     |
| `writeWebpProvenance`       | `writeWebpProvenance(input, fields, options?)`       | WebP write result                                                                                                                                                    |
| `deriveRecord`              | `deriveRecord(master, options?)`                     | Selected derivative record; does not render or write an image                                                                                                        |
| `writeDerivativeProvenance` | `writeDerivativeProvenance(input, master, options?)` | WebP or SVG write result with inherited metadata discarded; `options` is as for `deriveRecord`; refuses PNG                                                          |
| `findMaster`                | `findMaster(entries, address)`                       | `{file, record}` or `{reason: "no-master"}` or `{reason: "several-masters", files: string[]}`; skips unreadable files, WebPs and JPEGs                               |
| `effectiveRecord`           | `effectiveRecord(entry, entries)`                    | A master's record or a derivative's master record with repeated fields applied, without `derived`; throws when a derivative has no unique master                     |
| `sniffFormat`               | `sniffFormat(input)`                                 | `"png"`, `"webp"`, `"jpeg"` or `"svg"`; raster signatures are recognized, everything else is treated as SVG                                                          |
| `checkProvenance`           | `checkProvenance(entries, options?)`                 | `ProvenanceFinding[]`; an empty array means no findings                                                                                                              |
| `formatFinding`             | `formatFinding(finding)`                             | `file[:line[:column]]: severity: message`, omitting unknown positions                                                                                                |
| `masterFileName`            | `masterFileName(address, width, height)`             | `<shortcode>-creature.png` for 1152×896 or `<shortcode>-portrait.png` for 896×1152; throws for an invalid Address or other size                                      |
| `planRenames`               | `planRenames(masters)`                               | `{renames: {path, to, name}[], refused: {path, reason, rule?: string}[]}`; plans names within each input folder and refuses colliding targets without changing files |

`entry` is `{file: string, bytes: Buffer | string}`; `entries` is an array of
those objects. `file` identifies findings and lookup results. Rename-planning
`path` values are `/`-separated paths relative to a masters directory.
A `ProvenanceFinding` is `{file, line?, column?, severity: "error", message}`;
line and column are 1-based and omitted when unknown.
The checker reports unreadable files, missing XMP, missing or malformed Addresses,
disagreeing identifiers, multiple masters, missing derivative masters, invalid
`derived` values, marked PNGs, unmarked WebPs, repeated fields absent from or
unequal to the master, and PNG text/XMP loss or disagreement. With `index`, it
also checks primary-note existence, name agreement and agreement with the resolved
being or affiliation. Optional `name` and `primaryNote` remain independent.

A write result contains `{bytes: Buffer, record, changed: boolean, foreignXmp}`,
plus `foreignXmpReason` when applicable and the resolver result as `primary`
when an index is supplied. `foreignXmp` is `"none"`, `"kept"` or `"discarded"`. Ordinary writers
merge: `undefined` leaves a field alone, `null` removes it, and `formerNames`
appends distinct names in order. `derived` accepts boolean `true` or the string
`"true"`. Invalid Addresses, invalid field values and characters XML cannot carry
are refused. They retain eligible foreign properties and
comments inside `rdf:RDF`; comments outside it are discarded. An unsafe foreign
packet is replaced with a reason. PNG pixel and color chunks remain byte-identical;
WebP image and animation chunks remain byte-identical. The SVG writer edits its
managed metadata element, retaining other source text.

With `{index}`, writers derive `primaryNote` and a nonempty `name` from the
single being or affiliation naming the image, overriding supplied values. A note
without `name.full` supplies only `primaryNote`. Other resolution results leave
the merged values alone and are returned as `primary`.

`deriveRecord` starts with `address`, `identifier`, `derived: "true"`, and any
master `creator` and `rights`. `repeat` selects additional master fields;
`prompt` and `generator` are always refused, and `name` or `primaryNote` requires
`notePublic: true`. Other repeated properties must match the master.
`derivedFrom` names the canonical master Address for WebP, SVG and JPEG.
With `{index}`, `checkProvenance` validates derivative `name` and `primaryNote`
against a public indexed note, including a current name absent from or different
from the master. Without that index, note fields must equal the master's values.
The index comes from `buildPrimaryNoteIndex(records)` and retains public-note
visibility. Canonical-master checks still report stale source names at the master;
an accepted derivative does not rewrite or excuse that source metadata.
`effectiveRecord` applies repeated fields; `checkProvenance` validates their authority.

The public build renderer uses the narrower allowlist: asset identity, creator,
rights and parent-image trace (`derivedFrom` set to the asset Address), with
`name` and `primaryNote` only for an indexed public note. It omits license,
prompts and other generation details from image metadata; the public asset index
retains the explicit license for shipping. `notePublic` is a caller assertion,
not a visibility lookup by the derivative writer. Arbitrary `repeat` fields are
not an approval to publish them.

`writeDerivativeProvenance` replaces inherited metadata instead of merging it.
WebP retains image, animation and ICC chunks, discards EXIF, other chunks and
trailing bytes, then adds selected XMP. ICC bytes, including profile text, remain.
SVG retains allowed drawing elements, rendering text, attributes and styles;
non-rendering metadata, titles, descriptions, comments and processing instructions
are discarded. Resource references accept fragments, empty references and absolute
HTTP(S) URLs without user information. Local paths, embedded data, external DTDs,
external entities and parameter entities are refused. Internal general entities
and default attributes are expanded. Review retained drawing content and ICC data
for material unsuitable for publication.

The lower-level PNG/XMP helpers and constants are also exported:

| Export                               | Signature / value              | Returns / use                                                                                                                                                           |
| ------------------------------------ | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ART_SUBJECTS`                       | `const`                        | The closed list of author-declared picture subjects.                                                                                                                    |
| `HL_NAMESPACE`                       | `const`                        | `https://heroiclands.org/ns/1.0/`                                                                                                                                       |
| `XMP_KEYWORD`                        | `const`                        | `XML:com.adobe.xmp`                                                                                                                                                     |
| `SVG_METADATA_ID`                    | `const`                        | `hl-provenance`                                                                                                                                                         |
| `DIGITAL_SOURCE_TRAINED_ALGORITHMIC` | `const`                        | IPTC URI for `trainedAlgorithmicMedia`                                                                                                                                  |
| `DIGITAL_SOURCE_TOKENS`              | Frozen token-to-URI object     | `trainedAlgorithmicMedia`, `algorithmicMedia`, `digitalCreation`, `compositeWithTrainedAlgorithmicMedia`                                                                |
| `STANDARD_KEYWORDS`                  | Frozen field-to-keyword object | `title: Title`, `creator: Author`, `rights: Copyright`, `prompt: Description`, `created: Creation Time`, `software: Software`, `description: Comment`, `source: Source` |
| `readChunks`                         | `readChunks(bytes)`            | `{type: string, data: Buffer, raw: Buffer}[]`; validates PNG signature, lengths, CRCs and `IEND`                                                                        |
| `makeTextChunk`                      | `makeTextChunk(keyword, text)` | PNG chunk containing UTF-8 `iTXt`; keyword is Latin-1, 1–79 characters                                                                                                  |
| `readTextChunk`                      | `readTextChunk(chunk)`         | `{keyword, text}` or `null` for a non-text or unreadable chunk                                                                                                          |
| `readXmpRecord`                      | `readXmpRecord(packet)`        | Fields present in the XMP packet as a `ProvenanceRecord`                                                                                                                |
| `readStandardRecord`                 | `readStandardRecord(chunks)`   | Fields in PNG standard text chunks as a `ProvenanceRecord`                                                                                                              |
| `readWebpChunks`                     | `readWebpChunks(bytes)`        | `{chunks: {type, data, raw}[], trailing: Buffer}`; validates container and chunk lengths                                                                                |

This complete example creates a local SVG master and public derivative. Every
file it writes is under `build/`. The `records` array uses the standard content
index fields consumed by the primary-note resolver; in a build, pass the records
from `indexRecordsFor` instead.

```js
import { mkdir, writeFile } from "node:fs/promises";
import {
  writeSvgProvenance,
  writeDerivativeProvenance,
  readSvgProvenance,
  findMaster,
  effectiveRecord,
  checkProvenance,
  formatFinding,
} from "@heroiclands/package-build/engine/art-provenance";
import {
  buildPrimaryNoteIndex,
  resolvePrimaryNote,
} from "@heroiclands/package-build/engine/art-primary-note";

const address = "example-none-image-portrait";
const records = [
  {
    type: "being",
    address: { canonical: "example-note-being-artist" },
    name: { full: "The artist" },
    namedImages: [{ address }],
  },
];
const index = buildPrimaryNoteIndex(records);
console.log(resolvePrimaryNote(index, address).note.name); // The artist
const drawing =
  '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="blue"/></svg>';
const master = writeSvgProvenance(
  drawing,
  {
    address,
    subject: "person-figure",
    creator: ["Example artist"],
    rights: "Example artist, licensed under CC BY-SA 4.0",
    license: "CC-BY-SA-4.0",
    digitalSourceType: "digitalCreation",
    source: "https://example.org/art",
    processing: "Original vector drawing",
    derivedFrom: address,
  },
  { index },
);
// This example explicitly treats the indexed primary note as public.
const derivative = writeDerivativeProvenance(master.bytes, master.record, {
  repeat: ["derivedFrom", "name", "primaryNote"],
  notePublic: true,
});
await mkdir("build/api-art", { recursive: true });
const entries = [
  { file: "build/api-art/master.svg", bytes: master.bytes },
  { file: "build/api-art/public.svg", bytes: derivative.bytes },
];
for (const entry of entries) await writeFile(entry.file, entry.bytes);
console.log(readSvgProvenance(derivative.bytes).record.derived); // true
console.log(findMaster(entries, address).file); // build/api-art/master.svg
console.log(effectiveRecord(entries[1], entries).license); // CC-BY-SA-4.0
const findings = checkProvenance(entries, { index });
if (findings.length) throw new Error(findings.map(formatFinding).join("\n"));
```

For a PNG input, read its bytes and write a separate master copy and WebP output.
Run this example from a package that declares `sharp` and
`@heroiclands/package-build`, with an existing `input.png` in its working directory:

```js
import { mkdir, readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import {
  readProvenance,
  readWebpProvenance,
  writeProvenance,
  writeDerivativeProvenance,
} from "@heroiclands/package-build/engine/art-provenance";

const master = writeProvenance(await readFile("input.png"), {
  address: "example-none-image-sample",
  subject: "scenery",
  creator: ["Example artist"],
  rights: "Example artist, licensed under CC BY-SA 4.0",
  license: "CC-BY-SA-4.0",
  digitalSourceType: "digitalCreation",
  source: "https://example.org/art",
  processing: "Raster illustration",
  derivedFrom: "example-none-image-sample",
});
const pixels = await sharp(master.bytes).webp().toBuffer();
const publicImage = writeDerivativeProvenance(pixels, master.record, {
  repeat: ["derivedFrom"],
});
await mkdir("build/api-art", { recursive: true });
await writeFile("build/api-art/master.png", master.bytes);
await writeFile("build/api-art/public.webp", publicImage.bytes);
console.log(readProvenance(master.bytes).record.license); // CC-BY-SA-4.0
console.log(readWebpProvenance(publicImage.bytes).record.address);
// example-none-image-sample
```

### `./engine/art-primary-note`

Import from `@heroiclands/package-build/engine/art-primary-note`. Resolution
uses standard content-index records: each note's `type`, `name.full`,
`address.canonical` and `namedImages`; indexed tags supply public visibility.
It reads no source note, prose or path.
Asset, package and generated-document records are excluded.

| Export                  | Signature                                 | Returns / use                                                                                                                                                                               |
| ----------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PRIMARY_NOTE_TYPES`    | Frozen `readonly string[]`                | `being` and `affiliation`                                                                                                                                                                   |
| `buildPrimaryNoteIndex` | `buildPrimaryNoteIndex(records?)`         | `{notes: Map<string, {address, type, name}>, naming: Map<string, Set<string>>, publicNotes: Set<string>}` keyed by canonical Address; the naming sets contain note Addresses for each image |
| `resolvePrimaryNote`    | `resolvePrimaryNote(index, imageAddress)` | `{note: {address, type, name}}` for the single being or affiliation naming the image, or a reason result                                                                                    |

Other note types do not compete with a being or affiliation. The reason results
are `{reason: "no-note"}` when no note names the image,
`{reason: "not-being-or-affiliation"}` when only other types name it, and
`{reason: "several-notes", notes: string[]}` when several eligible notes name it;
`notes` is sorted by Address. A resolved note without `name.full` has `name: ""`.
`publicNotes` contains the Addresses of published notes, including GM-tagged notes. It supplies the
visibility authority when checking derivative note fields.

### Image composition

`composition` is a private object embedded as JSON in `hl:composition`. Writers
replace this object as a whole, preserve it when omitted and remove it for
`null`. PNG and SVG retain the same ordered values. Derivatives never carry it,
even when `repeat` names it. These declarations identify source relationships;
a recipe does not certify pixel equality with an existing master. Public builds
render the retained master, without replacing it from its recipe.

```javascript
const composition = {
  recipe: "over-v1",
  width: 512,
  height: 512,
  layers: [
    {
      address: "sample-none-image-background",
      width: 512,
      height: 512,
      left: 0,
      top: 0,
      kernel: "cubic",
    },
    {
      address: "sample-none-icon-foreground",
      width: 512,
      height: 512,
      left: 0,
      top: 0,
      kernel: "lanczos3",
    },
  ],
};
```

With `recipe`, every displayed key is required and no other key is accepted.
Without `recipe`, only `{layers: [{address: "sample-none-icon-foreground"}]}` is
accepted: ordered confirmed source references, with no canvas or layer settings.
Use this shape when the production recipe is unknown. A rendering call requires
the complete recipe shape; it never guesses settings for bare relationships.
`over-v1` draws
layers in array order, bottom first, using source-over blending onto a transparent
sRGB RGBA canvas. Each input is converted to sRGB and stretched to its declared
size with the named Sharp kernel: `nearest`, `cubic`, `mitchell`, `lanczos2` or
`lanczos3`. SVGs use Sharp's default rasterization density before resizing. All
sizes are positive safe integers; offsets are nonnegative safe integers. Each
layer fits wholly inside the canvas. Canvas and source decoding are bounded to
16,777,216 pixels, with one to 32 layers. Attach recipe settings to a master only after exact reconstruction is verified;
keep candidate settings and differences in the comparison receipt.
Sources must be canonical PNG or SVG
images whose embedded identity matches the complete Address. References are
unique and cannot name the composite itself or a source with another recipe.
A missing source produces a located warning; public builds retain the master.
Duplicate sources produce errors. The recipe accepts no
filesystem path, executable code or command.

The `@heroiclands/package-build/engine/art-composition` entry exports:

| Export                    | Signature                                 | Result                                                                  |
| ------------------------- | ----------------------------------------- | ----------------------------------------------------------------------- |
| `validateComposition`     | `validateComposition(value)`              | Validated copy with stable property order; throws for malformed recipes |
| `checkCompositionSources` | `checkCompositionSources(sources)`        | Located relationship findings, including duplicate sources              |
| `renderComposition`       | `async renderComposition(input, sources)` | PNG bytes for comparison; reads canonical source files and writes none  |

Retain originals and compare dimensions and decoded RGBA pixels before accepting
a reconstruction. Record the toolchain and codec versions with the comparison
receipt. Nonzero differences leave the composite in place; recipe metadata is
not evidence that an approximation is an exact reproduction.

### Internal art modules

The wildcard export makes `@heroiclands/package-build/engine/art-masters`,
`@heroiclands/package-build/engine/art-master-render`,
`@heroiclands/package-build/engine/art-being-ratio`,
`@heroiclands/package-build/engine/art-source`,
`@heroiclands/package-build/engine/art-alternatives`,
`@heroiclands/package-build/engine/art-render-cache`,
`@heroiclands/package-build/engine/pdf-images` and
`@heroiclands/package-build/engine/art-provenance-core` reachable. They are
internal implementation modules, outside the supported API contract; use the
provenance and primary-note entries documented above for consumer integrations.

`art-provenance-core` is the synchronous provenance subset used by indexing.
It also exposes internal XML and container helpers: `RDF_NAMESPACE`,
`X_NAMESPACE`, `WEBP_HEADER`, `WEBP_EXIF_FLAG`, `WEBP_XMP_FLAG`, `decodeSvg`,
`hasForeignXmp` and `locateSvg`. The public provenance entry adds the derivative
privacy writer, `readJpegProvenance`, and `deriveRecord` and owns the supported import surface. `provenancePacket` is available from `art-provenance-core`.
`provenanceAi(record)` returns explicit or source-type-derived AI classification
as `true`, `false` or `null` for unknown. `MISSING_ALTERNATIVE` is the shared
missing-alternative diagnostic and remedy. Both are exported by `art-provenance-core`.

`art-masters` exports `assertPrivateArtRoots`, `collectArtMasters`,
`masterAssetRecords`, `screenRasterFormat` and `shippingAssetRecords` for private-root validation,
master collection, asset-record projection and shipping-record adaptation.
`collectArtMasters(masterRoots, contentPackage, {componentRoots}?)` returns
separate `masters` and `components` maps, `findings` and input `paths`. Collection
marks component entries with `publication: "component"`; asset indexing and
master rendering exclude those entries even when maps are combined. `screenRasterFormat(pngBytes)` returns `"jpeg"` when every decoded pixel is opaque and `"webp"` when any pixel is transparent; invalid PNG input throws. The choice applies to icons and other raster artwork alike, including opaque PNGs with an alpha channel. SVG remains vector.
`art-master-render` exports `renderArtMasters` for public rendering under the
build directory. `art-being-ratio` exports `classifyBeingMasters` to identify
figure masters from their declared subjects, and `assertBeingRatio` to
check that derived bytes retain a master's proportions. `art-source` exports `setArtSource(record, file, {master}?)`,
`copyArtSource(from, to)`, `artSource(record, assetsBase)` and
`hasMasterSource(record)` for diagnostic locations held only in memory. The
`master` option defaults to `false`; `true` identifies a canonical master, and
`copyArtSource` preserves that marker. `hasMasterSource` returns whether the
record has that marker. No private path or marker is serialized. These functions serve
the build pipeline and do not declare consumer namespaces in the engine barrel.

`art-alternatives` exports `alternativePackages(config)`, the set of the local
package and required content dependencies; `alternativeProblem(record, index,
config)`, an empty string for an eligible declaration or an author remedy; and
`checkArtAlternatives(records, {config, foreignIndex, assetsBase})`, located error
findings without record mutation. `index` maps canonical Addresses to asset
records. `foreignIndex` is a lazy function returning the standard dependency
index; `assetsBase` supplies a diagnostic fallback for records without a private
source association. Every present declaration is checked; missing declarations
are errors only on known-AI canonical masters. Dependency-index validation does
not inspect the dependency's image bytes.

`art-render-cache` exports `artRendererIdentity` and `cachedArtRender` for content-addressed derivative caching. `pdf-images` exports `PDF_EDITIONS`, `PDF_PAGE`, `PDF_IMAGE_INCHES`, `BOOK_ROLE_SLOTS`, `BOOK_ICON_WIDTH_IN`, `pdfTextWidth`, `pdfTextHeight`, `pdfColumnWidth`, `bookImageWidthIn`, `renderPdfMaster`, and `resamplePdfImages` for book image geometry and rendering. `renderArtMasters` and `resamplePdfImages` require an absolute cache directory. Book builds use temporary storage for their renders.

### `engine.assetShipping`

The deployed layout of a package's pictures, and which of them ship. A Foundry package holds its icons and images flat — `icons/<basename>`, `images/<basename>` — and the stage copies a picture unless its provenance says `ai: true`, and only when its licence is on the shipping list. A picture with no stated AI status counts as non-AI. See [image profiles](reference/image-profiles.md). Its asset set, `asset-sets/default.json`, lists what it ships. The selection is one function, so the stage and any command publishing what the stage leaves out read the same answer.

| Export                    | Signature                                                                                                                                                                           | Returns                                                                                                                                  | Use it when                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SHIPPING_LICENSES`       | `const SHIPPING_LICENSES`                                                                                                                                                           | `readonly string[]`                                                                                                                      | reading the licences a shipped picture may carry, exactly as provenance spells them                                                                                                                                                                                                                                                                                                     |
| `SHIPPED_SET_FILE`        | `const SHIPPED_SET_FILE`                                                                                                                                                            | `string` — `asset-sets/default.json`                                                                                                     | naming the staged package's own asset set, relative to the package root                                                                                                                                                                                                                                                                                                                 |
| `STAND_IN_SHORTCODE`      | `const STAND_IN_SHORTCODE`                                                                                                                                                          | `string` — `missing`                                                                                                                     | naming the shortcode of a package's stand-in picture                                                                                                                                                                                                                                                                                                                                    |
| `DEPLOYED_ASSET_TYPES`    | `const DEPLOYED_ASSET_TYPES`                                                                                                                                                        | `readonly AssetType[]`                                                                                                                   | re-exported from `engine.assetTypes`                                                                                                                                                                                                                                                                                                                                                    |
| `deployedSuffix`          | `deployedSuffix(suffix, pkg?)`                                                                                                                                                      | `string`                                                                                                                                 | re-exported from `engine.assetTypes`                                                                                                                                                                                                                                                                                                                                                    |
| `deployedAssetPath`       | `deployedAssetPath(record, picturePackages?)`                                                                                                                                       | `string \| undefined` — `<icons\|images>/<basename>`, or `<icons\|images>/<package>/<basename>` for a record of one of `picturePackages` | reading the deployed path of one asset record; `undefined` for audio. Pass the picture packages the package declares under `art.packages` wherever one of their pictures can appear                                                                                                                                                                                                     |
| `exclusionReason`         | `exclusionReason(record, additions?)`                                                                                                                                               | `string` — a clause, or `""`                                                                                                             | saying why a picture does not ship                                                                                                                                                                                                                                                                                                                                                      |
| `shipsAsset`              | `shipsAsset(record, additions?)`                                                                                                                                                    | `boolean`                                                                                                                                | asking whether one picture ships                                                                                                                                                                                                                                                                                                                                                        |
| `standInAddress`          | `standInAddress(pkg, type)`                                                                                                                                                         | `string` — `<package>-none-<type>-missing`                                                                                               | naming the stand-in for exclusions that do not require a declared alternative                                                                                                                                                                                                                                                                                                           |
| `selectStagedAssets`      | `selectStagedAssets(records, additions?)`                                                                                                                                           | `{staged, excluded}` — both in address order, each excluded one with its reason                                                          | splitting a package's pictures into what ships and what does not                                                                                                                                                                                                                                                                                                                        |
| `shippedSetName`          | `shippedSetName(title)`                                                                                                                                                             | `string` — `<title> — shipped art`                                                                                                       | naming the staged package's own asset set                                                                                                                                                                                                                                                                                                                                               |
| `assetsManifest`          | `assetsManifest(staged, stageDir, picturePackages?, credits?)`                                                                                                                      | `{address, source, target, size, credit}[]`                                                                                              | listing staged files as the shipped set does, each `source` relative to `asset-sets/`, sizes measured in the stage, and each `credit` holding the record's creators and licence and the source `credits` gives for its address, else the record's, else the master reference `credits` gives; a picture of one of `picturePackages` is listed at `<icons\|images>/<package>/<basename>` |
| `stagePackageAssets`      | `stagePackageAssets({ assetsBase, contentPackage, stageDir, title, transform, shippingLicenses, preparedMasters, artSources, records: suppliedRecords, picturePackages, credits })` | `{staged, excluded, findings, manifest}`                                                                                                 | staging a package's shipped pictures flat, a declared picture package's under `<icons\|images>/<package>/`, each licence text a staged picture's `credits` entry names as `notice: {path, text}`, and writing `asset-sets/default.json`; nothing is staged when `findings` is non-empty                                                                                                 |
| `transformedPicture`      | `transformedPicture(record, { from, prepared, captured, transform })`                                                                                                               | `string \| null \| undefined` — the transformed text, or nothing to write the file's own bytes                                           | reading what `packageBuild.assetTransform` makes of one picture: a local picture and a rendered icon master pass through it, while a rendered image master and a captured artwork input do not                                                                                                                                                                                          |
| `rowsStagingPictureRoots` | `rowsStagingPictureRoots(rows, { rootDir, assetsBase })`                                                                                                                            | `{index, from, root}[]`                                                                                                                  | finding `packageBuild.assets` rows that would copy a picture root around the filter                                                                                                                                                                                                                                                                                                     |

### CDN publication transports

Import `@heroiclands/package-build/engine/cdn-publish` directly. `planCdnPublish`
collects the same asset records and shipping selection as staging, applies the
provided transform, and builds destination-relative keys, with the pictures of
the `picturePackages` it is given under `<icons|images>/<package>/`, plus a named set whose
sources use its `host` argument. It does not upload anything. Each upload's `size` is its
byte length; `body` is present for ordinary file inputs and omitted for captured
artwork. Pass the original upload entries to `publishToCdn`: captured artwork
uses private readers bound to those entries. Copying or serializing an entry
cannot carry its reader and publication refuses it. Keep the artwork session
open through publication so its captured files remain available.

`publishToCdn(plan, { store, dryRun, prune, log })` accepts a destination-independent
store with async `size(key)`, `read(key)`, optional `write(key, body, contentType)`
and a safe `describe` string. It validates every planned relative key before
reading or writing, compares internal picture bytes and set bytes, and withholds the
set after a picture failure. Cloudflare compares picture sizes unless pruning.
`prune` verifies the package objects before deleting stale objects in the package
prefix. `dryRun` never calls `write` or deletes objects.

`internalStore({ destination, fetch, transfer })` combines public HTTPS reads at
`INTERNAL_CDN_HOST` with rsync writes, defaulting to `INTERNAL_CDN_DESTINATION`
(`atlas:/srv/preview/cdn`). An explicit SSH alias may target `alias:cdn` for the
forced-rrsync receiver. Writes stage only the supplied bytes in temporary regular
files, invoke rsync, and clean up after success or failure. The store exposes no
deletion method. Internal pruning is unavailable without a receiver that verifies and deletes within one locked transaction.
`fetch` and `transfer(args)` can be supplied for isolated tests; the default
transfer executes rsync with batch SSH and strict host-key checking.

`cdn publish` plans from a website image ZIP, not from `planCdnPublish`: the
internal `engine/website-images` module writes the ZIP (`writeWebsiteZip`),
reads it back strictly (`readWebsiteZip`) and plans its members for
`publishToCdn` (`planCdnFromWebsite`).

`s3Store(credentials)` retains signed S3/R2 requests. `publicStore(host, fetch)`
provides read-only HTTP comparisons. `CANONICAL_CDN_ORIGIN`, exported from
`engine/site-config`, names the owned public CDN origin used by pathname
projection. Its single definition lives in the leaf `engine/site-origins` module
to avoid a cycle through site configuration and content rendering.
The CLI owns environment loading and
`--dest` selection; site builds never call a publisher. See
[CDN publication](commands.md#package-build-cdn-publish) for operator access.

### `engine.assetReferences`

Every asset reference in a compiled document states the asset's address: an `<img>` carries `data-asset`, and a path field's address sits in `flags.<system>.assets` on the document holding it, nested to mirror the field's path. An excluded known-AI master uses its declared eligible non-AI alternative; an invalid declaration is a finding. Other exclusions use the package's stand-in. Both keep the original asset address. An unavailable replacement produces a warning and the picture is omitted.

| Export                    | Signature                                                                | Returns                                   | Use it when                                                                                            |
| ------------------------- | ------------------------------------------------------------------------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `ASSET_PATH_FIELDS`       | `const ASSET_PATH_FIELDS`                                                | `Record<string, AssetPathField[]>`        | reading which fields of which document types name a picture, and where each records its address        |
| `assetReferenceLookup`    | `assetReferenceLookup(linkIndex, config)`                                | `{byPath, byAddress}`                     | indexing every picture a compiled document can name, local and fetched, by Foundry path and by address |
| `annotateHtml`            | `annotateHtml(html, lookup, report)`                                     | `string`                                  | marking each `<img>` in one HTML string with its address                                               |
| `annotateAssetReferences` | `annotateAssetReferences(doc, documentType, { lookup, system, report })` | `object` — the document, changed in place | stating original addresses and selecting declared alternatives or eligible stand-ins                   |

### `engine.packages`

The `<package>` segment's own registry: the names no repository may claim. A content package names itself, and exactly one name is held back — `packagebuild`, which addresses the files the toolchain ships itself.

| Export                 | Signature                    | Returns                               | Use it when                                                                    |
| ---------------------- | ---------------------------- | ------------------------------------- | ------------------------------------------------------------------------------ |
| `PACKAGEBUILD_PACKAGE` | `const PACKAGEBUILD_PACKAGE` | `string` — `packagebuild`             | naming the address namespace package-build's own assets publish under          |
| `metadataFileName`     | `metadataFileName(pkg)`      | `string` — `<package>-metadata.jsonl` | naming a package's content index, wherever it is written, published or fetched |
| `RESERVED_PACKAGES`    | `const RESERVED_PACKAGES`    | `ReadonlySet<string>`                 | listing the names a configuration is refused for claiming                      |
| `isReservedPackage`    | `isReservedPackage(pkg)`     | `boolean`                             | checking one candidate `contentPackage` against the reservation                |

### `engine.packagebuildIndex`

The toolchain's own content index — the files it ships, addressed. Every other package's index is fetched; this one is read from disk, because package-build is an npm dependency of every consumer rather than a Foundry package. The records join `foreign.index` like any other package's, so every lookup stays one path, and the special case is entirely about acquisition.

| Export                    | Signature                                          | Returns                                         | Use it when                                                               |
| ------------------------- | -------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------- |
| `PACKAGEBUILD_ROOT`       | `const PACKAGEBUILD_ROOT`                          | `string`                                        | naming this package's own root, wherever it is installed                  |
| `PACKAGEBUILD_ASSETS`     | `const PACKAGEBUILD_ASSETS`                        | `string`                                        | naming the asset directory it ships                                       |
| `PACKAGEBUILD_INDEX_FILE` | `const PACKAGEBUILD_INDEX_FILE`                    | `string`                                        | naming where the published index sits, beside the files it describes      |
| `packageBuildRecords`     | `packageBuildRecords(assetsBase?)`                 | `Array<Record<string, any>>`                    | reading the records for the files it ships, walked rather than read back  |
| `emitPackageBuildIndex`   | `emitPackageBuildIndex({ assetsBase, file } = {})` | `{file: string, assets: number, bytes: number}` | publishing that walk as a file, for the readers that are not this process |

### `engine.siteBuild`

Publishing a content tree as a website. `collectContentPages` gathers authored
pages and link findings, while `collectHomepages` gathers package homepages.
`homepageData` gives each homepage's frontmatter and body, and `renderPages` renders the content pages. The same
content tree can also compile into Foundry compendium packs.

| Export                | Signature                                                                                                                                                         | Returns                                                                                                                                            | Use it when                                                                                                                |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `collectContentPages` | `function collectContentPages(contentBase, ctx)`                                                                                                                  | `{pages: object[], addressFindings: object[], fmLinkFindings: object[]}`                                                                           | The content tree's pages, and what could not be addressed.                                                                 |
| `collectHomepages`    | `function collectHomepages(contentBase, ctx)`                                                                                                                     | `{pages: object[], addressFindings: object[]}` The homepage notes, in walk order, and the ones among them that could not be addressed.             | The package's homepage notes — the authored page at `/<contentPackage>/`.                                                  |
| `homepageData`        | `homepageData(pages, config, { related, records, foreign } = {})`                                                                                                 | `Array<{file, body, data}>`                                                                                                                        | Each homepage's frontmatter as its page publishes it, and its body.                                                        |
| `siteGates`           | `siteGates(pages, findings, { config, records, sqlTables })`                                                                                                      | `object` The gate results and, when they pass, the built index.                                                                                    | The integrity gates a site build runs before it writes anything.                                                           |
| `emptyGates`          | `function emptyGates()`                                                                                                                                           | `object` An all-clear gate result.                                                                                                                 | The gate result of a build that ran none of them.                                                                          |
| `gatesFailed`         | `function gatesFailed(gates)`                                                                                                                                     | —                                                                                                                                                  | Whether any gate produced a finding.                                                                                       |
| `siteBuildFailed`     | `siteBuildFailed(result)`                                                                                                                                         | `boolean`                                                                                                                                          | Whether a gate fired or a note is in error, so the site is not to be deployed.                                             |
| `tableUniverse`       | `function tableUniverse(pages)`                                                                                                                                   | `Map<string, object[]>` Package → the notes it may tabulate.                                                                                       | The universe a generated table searches, grouped by package.                                                               |
| `pageFrontmatter`     | `function pageFrontmatter(page, { decorate, webSrc, artSrc })`                                                                                                    | `object` The frontmatter to write.                                                                                                                 | The frontmatter a page publishes with.                                                                                     |
| `renderSitePage`      | `renderSitePage(page, { index, foreign, pass, decorate, sqlTables, config, artIndex, figuresByAddress, events, eventWarnings, exceptionTracker, drawing, runs })` | `{body, data, resolved, tableErrors, secretErrors, wikiErrors, imageErrors}`                                                                       | Transform one page with the same passes the site writer uses.                                                              |
| `renderPages`         | `function renderPages(pages, options)`                                                                                                                            | `{written: number, byKind: Record<string, number>, tableErrors: object[], wikiErrors: object[]}`                                                   | Renders every page.                                                                                                        |
| `resolveSitePass`     | `function resolveSitePass(name, options)`                                                                                                                         | `{beforeLinks?: Function}` The bundle.                                                                                                             | Resolves `site.pass` to its bundle.                                                                                        |
| `sitePageDecorator`   | `sitePageDecorator(config, index)`                                                                                                                                | Function                                                                                                                                           | Add the site's infobox and being metadata to a rendered page.                                                              |
| `buildSite`           | `buildSite({ config, sqlTables, records, exceptionTracker, eventWarnings, progress } = {})`                                                                       | `{gates: object, stats: object\|null, tableErrors: object[], wikiErrors: object[], mapFindings: object[], manifests: object\|null, site?: object}` | Collects, checks and renders a content tree's pages, and reports what it found; returns each page for the site's renderer. |

`siteGates` takes `{ config, records, sqlTables? }`. Pass the prepared
`sqlTables` map so anchors emitted by automatic dictionary sections are present in the
index for checking page links.

`buildSite`, `engine/site-render.mjs`'s `buildPackageSite` and `writeSite`, and
`engine/site-root.mjs`'s `writeSiteRoot` accept an optional `progress(message)`
callback for phase summaries. It receives prose, independently of findings.

`engine/site-serve.mjs`'s `serveSite({ config, out, root?, host?, port?, search?,
year?, report? })` resolves with `{ url, settled, close, done }` when HTTP listens,
before the initial build. Await `settled()` to wait for that build and queued
edits, and `close()` to stop watching and serving. `done` resolves on close;
an unexpected HTTP failure rejects it and stops the watchers. Its `report` callback
receives `progress` events with a `message`, alongside `built`, `page`,
`theme`, `failed` and `error` events; a fatal HTTP error has `fatal: true`.
Failed builds are reported through that
callback and leave the previous output in service. HTTP runs in a separate
thread so synchronous rendering does not stall requests; the resolved
configuration and incremental render state stay in the calling thread. Every
update is prepared in a separate output tree, then installed between HTTP
requests so readers receive complete files.

`buildPackageSite` invokes configured `site.inputs` before content work. The
module's default export has the `SiteInputsProvider` contract:
`({config}) => {navigation, files}` or a promise of that object. It receives the
immutable effective configuration; `navigation` uses `NavigationEntry[]`, and
`files` is `Record<string, string>` of relative output paths to UTF-8 text.
Provider files are validated against unsafe paths, symlinks and builder-owned
output before output replacement, written after the renderer's clearing step,
and recorded in `written.files`. Without a provider, cached navigation remains
required. See [local site inputs](configuration.md#local-site-inputs).

### `engine.contentRender`

`createRenderer(target, options?)` builds the one markdown-it configuration every target renders through. `target` is `"foundry"`, `"web"`, `"preview"` or `"book"`. The renderer holds the configured parser (`md`), the names of the plugins installed (`plugins`), and three functions: `prepare` writes the constructs markdown-it has no syntax for — marked text, captioned items, named blocks, verse and alerts — as HTML between blank lines; `render` prepares and renders to HTML; `renderInline` renders one inline run. The `book` target parses only, and its Typst stage reads the tokens.

Verse blocks are `::: {.verse ...}` or `:::verse {...}`; their raw bodies are
parsed with inline Markdown through the shared verse structure. Inline
`[text/..line//]{.verse}` quotations retain span wrappers inside prose. A blank
line followed by `--- {.canto #id title="Heading"}` supplies a titled canto
boundary without opening a journal page. `verseDivPlugin` from
`engine/verse-regions.mjs` emits `verse_div` tokens before Markdown block
interpretation. `renderVerseQuotes` emits inline-safe HTML from the same logical
model; the book's `verse_inline` token parses quoted lines in the note's footnote
environment. A canto title is heading metadata, while its encoder receives the
standard Roman canto control. Encoded verse divs produce paired
script and Roman presentations. Encoded verse spans produce ordinary script-only
inline text with encoded verse controls, while unencoded quotations retain their
Roman line and stanza layout. Defined footnote references are excluded before
encoding: divs retain the references only in their Roman presentation; all
encoded spans restore references after their script wrapper. Display generation
adds no duplicate reference, number, definition or backlink.

`parseVerse(body, {footnotes})` accepts the same-note set of defined footnote
labels when parsing a detached body; `scanVerse` obtains that context from the
complete source. Reference-only positions contribute no work shape. A wholly
reference-only body carries its references in `model.notes`, rendered once
outside native-font wrappers without a verse row or label.

Verse regions retain the authored `body` and its absolute `bodyStart` and
`bodyEnd`. Their `logicalBody` excludes Markdown list and blockquote prefixes;
`bodyOffsets` maps each logical UTF-16 position, including the exclusive end,
back to an authored body offset. `parseVerse(logicalBody, {sourceOffsets:
bodyOffsets, footnotes})` returns the whole model in authored body coordinates:
line bounds and character offsets, stanza and canto bounds, boundaries, layout
ranges and findings all use that map. Omitted prefixes are layout ranges, so
Roman and native projections exclude them. Add `bodyStart` to a model offset to
locate it in the complete source. LF and CRLF retain their authored lengths.

| Export           | Signature                          | Returns                                                      | Use it when                                                                              |
| ---------------- | ---------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `createRenderer` | `createRenderer(target, options?)` | `{ target, md, plugins, prepare, render, renderInline }`     | Rendering a note body for one target with the rules every target shares.                 |
| `RENDER_TARGETS` | Constant                           | The four targets                                             | Checking that a target is one the renderer is built for.                                 |
| `highlightCode`  | `highlightCode(code, language)`    | highlight.js markup, or `""` for a language it does not know | Highlighting a fenced block's code at build time.                                        |
| `inertHtml`      | `inertHtml(markdown)`              | The markdown with each authored tag made inert               | Preparing a buffer for the `preview` target, which writes the only HTML its parser sees. |

`createRenderer("preview", { source: true })` shows wikilinks, spans and expressions as highlighted authored source; without `source` the preview renders them. `options.icons` is the icon registry, or a function that returns it; `options.images` is `{ resolveSrc, lookupAsset }`, which resolves a body image's address and finds its asset.

### `engine.previewIndex`

`previewIndex({ config, records, foreign? })` builds what [`renderPreview`](#enginesitepreview) takes as `index`: the link index, the asset address space, the languages' maps, the icon registry and an `expand` function that resolves a buffer's links, embeds, expressions and figure numbers as the website does. `records` are the content index's records and `foreign` the dependencies' indexes. Build it once per index and reuse it for every render.

| Export              | Signature                                                    | Returns                                | Use it when                                                               |
| ------------------- | ------------------------------------------------------------ | -------------------------------------- | ------------------------------------------------------------------------- |
| `previewIndex`      | `previewIndex({ config, records, foreign })`                 | `{ runs, icons, lookupAsset, expand }` | An editor holds a content index and wants the preview to render with it.  |
| `recordSiteContext` | `recordSiteContext({ config, records, foreign, anchorsOf })` | `{ site, assets, events, runs }`       | Resolving a page against content-index records instead of a content tree. |

`recordSiteContext` places every note that publishes a page at the URL the
site gives it: the homepage at the package root, a note `site.sections` names
at its section, and every other note at its address. `anchorsOf(record)` may
answer a note's anchors as its page emits them, generated sections included;
answering nothing keeps the record's own. `pages` maps each page's URL to its
record.

### `engine.sitePreview`

`renderPreview(text, { dark = false, infobox = true, file = "", currentDate = "720.1", index })` renders the current Markdown buffer directly to HTML. Frontmatter is optional. Without `index` it needs no package configuration, saved note, content tree, dependency cache, database or Pandoc installation. The result is `{ ok, html, frontmatter, findings }`; `file` only labels diagnostics. Malformed frontmatter produces a warning and remains visible without preventing a preview update.

With `index`, every marked-text run error appears in `findings` as
`{ file, severity: "error", line, column, message }`. Positions refer to the
authored buffer, including frontmatter lines, before indexed expansion. Any
error finding makes `ok` false. `html` is returned even when `ok` is false, with
recoverable Roman text for a native-script run that cannot be set. Without
`index`, marked text remains source and produces no run findings.

With `index`, from [`engine.previewIndex`](#enginepreviewindex), the preview expands the buffer as the website expands a page and renders it through the same renderer: links resolve, embeds draw their pictures, marked text is mapped and set in its face, icons draw, figure numbers carry their asset roles, and a concealed link is concealed. A query, which a buffer cannot run, stays highlighted source.

| Export                   | Signature                                                               | Returns                               | Use it when                                                            |
| ------------------------ | ----------------------------------------------------------------------- | ------------------------------------- | ---------------------------------------------------------------------- |
| `renderPreview`          | `renderPreview(text, { dark, infobox, file, currentDate, index } = {})` | `{ ok, html, frontmatter, findings }` | An editor or external renderer needs a preview from one buffer.        |
| `previewStyles`          | `previewStyles()`                                                       | CSS string                            | A host needs the shared, scoped light and dark palettes.               |
| `readPreviewCurrentDate` | `async readPreviewCurrentDate(root)`                                    | `Promise<string>`                     | Opting into the nearest project's validated root current-date setting. |
| `PREVIEW_HELPERS`        | Constant                                                                | Helper dependency policy              | Checking preview coverage when adding an expression helper.            |

The returned HTML includes an `.hl-preview` wrapper with exactly one explicit mode class, `.hl-preview-light` or `.hl-preview-dark`. Include `previewStyles()` once in the host document. The stylesheet colors only the preview container, including its backgrounds, source tokens, alerts and optional local infobox. Set `dark` from the host's selected theme; browser preference does not override it.

```js
import { renderPreview, previewStyles } from "@heroiclands/package-build/engine/site-preview";

const result = renderPreview(currentBufferText, { dark: true });
// Include previewStyles() in a stylesheet and result.html in the preview document.
showDiagnostics(result.findings);
```

Ordinary Markdown, definition lists, footnotes, alert boxes, verse, captions, local figures and container blocks render locally. Alerts reuse the four shared icons and titles, accept custom titles and nested alerts, and have opaque tinted backgrounds in both modes. Definition terms are bold; definitions retain ordinary Markdown styling. Wikilinks and image embeds retain their entire authored source: blue opening markers (including all of `![[`), brackets and pipes, purple addresses and anchors, bold foreground labels, and grey attributes. Spans retain their entire source in bold, with blue brackets and grey attributes. Code in a code span or an example fence stays literal, and a fence that names a language is highlighted. Incomplete syntax remains visible while editing.

SQL and pagelist fences remain grey source, including delimiters. Calendar/date expressions, cross-note references and maps remain green source. A dependent call nested inside a pure helper preserves the entire outer expression. Pure helpers and scalar frontmatter expressions evaluate locally; same-note figure references and non-date event facts can resolve from this buffer. Infobox fields show authored values and green reference source; image and portrait wikilinks use the image syntax colors. Missing ages are calculated locally from neutral birth dates and `currentDate`, defaulting to `"720.1"`; authored ages, including `0`, take precedence. Unavailable ages remain `null` internally, have no infobox row, and render as empty text in `{data.age}`. Named-calendar birth dates remain unavailable without calendar context. Set `infobox: false` to omit the profile.

`readPreviewCurrentDate(root)` is an explicit configuration adapter. It discovers the nearest `package-build.config.yaml`, `.yml` or `.mjs` using the shared resolver. YAML reads only top-level `currentDate`, without loading the build pipeline or validating unrelated fields; MJS executes the trusted configuration module. Missing config or an absent setting returns the shared default. Invalid explicit values reject with a configuration-file diagnostic. Repeated calls reread YAML and refresh a changed MJS file. `renderPreview` never calls this adapter or reads configuration itself.

Generated sections, Related pages and authored See also sections are absent. Preview performs no publication eligibility or link checks and never resolves other notes. It does not write notes or generated site files. Callers render each buffer directly without preparing or maintaining a snapshot.

### `engine.contentLint`

Linting a content tree's **addresses** — the rules every package's notes are authored against, wherever those notes live. These rules do not live in a consumer's `utils/`, which has two consequences and no upside. `thalorna` and `kethira` notes were checked by nothing at all, so the packages most likely to carry authoring mistakes were the ones nothing inspected. And one rule with two implementations can disagree without anything detecting it, which the canonical-separator handling already did once on each side.

| Export              | Signature                                                                                           | Returns                                                                                                                                                                                               | Use it when                                                            |
| ------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `SHORTCODE_PATTERN` | `const SHORTCODE_PATTERN`                                                                           | —                                                                                                                                                                                                     | The shape every `shortcode` must match: ASCII letters and digits only. |
| `isValidShortcode`  | `function isValidShortcode(value)`                                                                  | `boolean` `true` when it matches {@link SHORTCODE_PATTERN}.                                                                                                                                           | Whether a value is a well-formed shortcode.                            |
| `lintContentTree`   | `lintContentTree(contentBase, { skipDirectories, contentPackage, config, records, problems } = {})` | `{findings: Array<{file: string, line?: number, column?: number, severity: "error"\|"warning", message: string}>, notes: number, keys: number}` The findings, and what was inspected to produce them. | Lint every address in a content tree.                                  |

### `engine.contentCharset`

The charset authored content is held to, so a book can choose its face. The packs and the website render in whatever font the reader's browser or Foundry supplies, and a glyph nobody has is somebody else's problem. **A book is not that.** A PDF embeds the faces it sets, so every character in the corpus is a claim on the book's typeface — and the claim is silent, which is what makes it expensive.

| Export                     | Signature                                                                                 | Returns                                                                                                                                                                | Use it when                                                                                  |
| -------------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `isLetterTier`             | `function isLetterTier(cp)`                                                               | `boolean` Whether Tier 1 admits it.                                                                                                                                    | Tier 1 — the letters, and the two whitespace characters a file is made of.                   |
| `TYPOGRAPHY`               | `const TYPOGRAPHY`                                                                        | —                                                                                                                                                                      | Tier 2 — typography, enumerated one codepoint at a time.                                     |
| `NOTATION`                 | `const NOTATION`                                                                          | —                                                                                                                                                                      | Tier 3 — the notation the rules and price tables are written in.                             |
| `isSettingScriptCodePoint` | `isSettingScriptCodePoint(cp)`                                                            | `boolean`                                                                                                                                                              | recognizing native setting-script input before the selected face checks the individual glyph |
| `isAllowedCodePoint`       | `function isAllowedCodePoint(cp)`                                                         | `boolean` Whether it is allowed outside a code fence.                                                                                                                  | Whether the charset admits a code point anywhere in a note.                                  |
| `isDiagramCodePoint`       | `function isDiagramCodePoint(cp)`                                                         | `boolean` Whether a fence may carry it.                                                                                                                                | Whether a code point is diagram furniture, admitted inside a fence only.                     |
| `refusalFor`               | `function refusalFor(cp)`                                                                 | `string` A clause naming what it is and what to do instead.                                                                                                            | The reason a code point is refused.                                                          |
| `decomposedRuns`           | `function decomposedRuns(text)`                                                           | `Array<{sequence: string, composed: string, index: number}>` Each offending run, in the order it appears.                                                              | Every non-NFC run in a string, with the composed form it should have been.                   |
| `checkText`                | `function checkText(text, file)`                                                          | `Array<{file: string, line: number, column: number, severity: "warning", message: string}>` What is wrong, in file order.                                              | Check one file's text against the charset and the normalization rule.                        |
| `lintContentCharset`       | `function lintContentCharset(contentBase, { skipDirectories, extensions, sources } = {})` | `{findings: Array<{file: string, line: number, column: number, severity: "warning", message: string}>, files: number}` The findings, and how many files produced them. | Walk a content tree and check every authored file in it.                                     |

`checkText` also accepts the ordinary Roman NFC sequences `à́`, `ì́`, `ò́`,
`ù́` and their uppercase forms: a precomposed grave short vowel followed by
one U+0301 acute, with no further combining mark. For example, `bòtò́n` keeps
its vowel quality and marked stress without `.ipa` markup. Other bases,
repeated accents and unsupported combining sequences remain findings, and
non-NFC spellings retain normalization diagnostics. This contextual rule does
not change `isAllowedCodePoint(0x0301)`, which returns `false`, or renderers.

`checkText` admits phonetic characters only inside valid `[text]{.ipa}` body
spans and string scalars at `data.sounds.letters[].ipa` on language notes or
`doc` spelling guides. It uses
the existing span parser and YAML scalar source ranges; arbitrary `ipa` keys,
other fields, malformed spans and literal code examples of span syntax gain no allowance. The ordinary
character tiers and NFC diagnostics remain unchanged, including inside phonetic
text. Emoji, unrelated scripts and invisible controls remain findings.

The added repertoire is the bundled face's supported phonetic characters:
U+0250–U+02E4, U+02EC–U+02EE, non-ignorable combining marks U+0300–U+036F,
and phonetic β, θ, φ, χ. Unsupported modifiers and tone bars U+02E5–U+02EB
and U+02EF–U+02FF remain findings; inside a phonetic context the diagnostic
identifies missing phonetic-face coverage. This is a character allowance,
not a pronunciation validator. Source offsets and diagnostic
locations remain tied to the original text.

The shared `.ipa` stylesheet uses the package's Libertinus Sans Regular face,
upright even in italic or bold surrounding prose, so combining tie bars remain
legible. Phonetic spans take precedence over other font or emphasis classes,
and their descendants use the same face. Inline code inside a phonetic span
keeps its literal content in that face; code containing literal span syntax
remains an ordinary code example. Foundry's base stylesheet and the site stylesheet import it; their
builds copy the regular face, the OFL license and provenance. Books select the
same upright regular face for `.ipa` spans with font fallback disabled. The optional wildcard helper
`engine/phonetic-fonts.mjs` provides the same source/destination list to both HTML
outputs:

| Export                 | Signature                             | Returns                   | Use it when                                                                                  |
| ---------------------- | ------------------------------------- | ------------------------- | -------------------------------------------------------------------------------------------- |
| `phoneticAssetEntries` | `phoneticAssetEntries(root, styles?)` | `[source, destination][]` | Delivering the phonetic sheet, fonts and notices; sites pass `"css"` as the second argument. |

The wildcard module `engine/font-outlines.mjs` also exposes its existing cmap
reader for checking a delivered face against the admitted repertoire:

| Export            | Signature                     | Returns               | Use it when                                                                                                                        |
| ----------------- | ----------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `codepointGlyphs` | `codepointGlyphs(buf, table)` | `Map<number, number>` | Reading code-point glyph indices from format 4 or 12 cmap records; pass the font buffer and its cmap record from `tableDirectory`. |

### `engine.romanCharacters`

A configured language's Roman additions to the shared punctuation standard,
before script encoding. Inventories come from `data.roman` on each language's own note.

| Export                    | Signature                                                     | Returns                       | Use it when                                                                                                                                                              |
| ------------------------- | ------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `isRomanWhitespace`       | `isRomanWhitespace(char)`                                     | `boolean`                     | recognizing standard spaces and ASCII tab or line whitespace                                                                                                             |
| `romanInventoryProblems`  | `romanInventoryProblems(value)`                               | `string[]`                    | checking NFC, repeats and forbidden whitespace, controls, standard punctuation, literal markers, semicolons, colons, English double quotes and setting-script characters |
| `romanInventoriesOf`      | `romanInventoriesOf(records, languages?)`                     | `Map<string, RomanInventory>` | looking up a configured language's own inventory by name or BCP 47 tag                                                                                                   |
| `romanTextProblems`       | `romanTextProblems(text, inventory, stream?, { marks } = {})` | `{offset, message}[]`         | validating standard Roman punctuation and language additions with exact UTF-16 offsets; pass a `stream` state to continue sentences and quotations from earlier runs     |
| `romanPunctuationState`   | `romanPunctuationState()`                                     | `{sentenceStart, quotes}`     | starting a stream of runs whose sentences and quotations continue from one run to the next                                                                               |
| `romanUnclosedQuotations` | `romanUnclosedQuotations(quotes)`                             | `{offset, message}[]`         | reporting the quotations still open where a stream of runs ends                                                                                                          |

### `engine.pathCharset`

The characters a content or picture path may hold: printable 7-bit ASCII, U+0020 to U+007E. A note's identity comes from its `shortcode`, so a path's spelling changes no address; a non-ASCII name changes only how the file travels between filesystems, shells, archives and CDN keys.

| Export                    | Signature                                                                  | Returns                                                                                                                                 | Use it when                                                                                       |
| ------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `offendingPathCharacters` | `function offendingPathCharacters(text)`                                   | `string[]` The distinct characters outside U+0020 to U+007E, in order of first appearance.                                              | Whether a path, or one component of it, is clean.                                                 |
| `lintPathCharset`         | `lintPathCharset({ contentBase, assetsBase, skipDirectories, inventory })` | `{findings: Array<{file: string, severity: "error", message: string}>, files: number}` The findings, and how many entries were checked. | Walk the content tree and the picture roots and report every entry named outside printable ASCII. |

### `engine.contentIcons`

Naming an interface icon in a note, without drawing it there. The user guide describes Foundry's interface, and it did so by pasting Unicode lookalikes of the icons the sheets actually draw: `☆` for the improve flag, `✎` for the formula editor, `◆` in the success-value table, `★★★` for mastery. The system renders every one of those with **Font Awesome** — a `fa-regular fa-star`, a `fa-solid fa-pen-to-square` — so the note and the screen it describes were drawing different pictures, and drifting apart with every sheet change.

| Export                | Signature                                                                             | Returns                                                                                                                               | Use it when                                                                   |
| --------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `EMPTY_ICON_REGISTRY` | `const EMPTY_ICON_REGISTRY`                                                           | —                                                                                                                                     | The registry a package that declares none gets: nothing at all.               |
| `familyOf`            | `function familyOf(entry, registry?)`                                                 | `string\|undefined` The family name, or nothing when neither the entry nor the registry says.                                         | The family an entry draws from, named or defaulted.                           |
| `ICON_SIZES`          | `const ICON_SIZES`                                                                    | —                                                                                                                                     | The sizes a note may ask for, and what each means on a page.                  |
| `ICON_ATTRIBUTES`     | `const ICON_ATTRIBUTES`                                                               | —                                                                                                                                     | The attribute names a note may write, and how each is validated.              |
| `parseIconAttributes` | `function parseIconAttributes(raw?)`                                                  | `{attrs: Record<string, string>, problems: string[]}` What was written, and what cannot be honoured.                                  | Read the brace of an icon token.                                              |
| `ICON_PATTERN`        | `const ICON_PATTERN`                                                                  | —                                                                                                                                     | The shape a note writes, and the one this module claims.                      |
| `resolveIcon`         | `function resolveIcon(name, registry?)`                                               | `object\|null` The entry, or `null` when the registry does not declare it.                                                            | Look one name up.                                                             |
| `iconHtml`            | `function iconHtml(entry, attrs?, registry?)`                                         | `string` An `<i>` element.                                                                                                            | The HTML the journals and the website emit — what the system already renders. |
| `iconsIn`             | `function iconsIn(text)`                                                              | `Array<{name: string, index: number, raw: string}>` What it names.                                                                    | Every icon a string names, in the order written.                              |
| `lintIcons`           | `function lintIcons(text, file, registry?)`                                           | `Array<{file: string, line: number, column: number, severity: "warning"\|"error", message: string}>` Findings for names and syntax.   | Report every icon a tree names that its registry does not declare.            |
| `checkIconRegistry`   | `function checkIconRegistry(registry, where?)`                                        | `Array<{severity: "warning", message: string}>` What is wrong with it.                                                                | What is wrong with a package's declared registry.                             |
| `lintContentIcons`    | `function lintContentIcons(contentBase, { skipDirectories, registry, sources } = {})` | `{findings: Array<{file: string, line: number, column: number, severity: "warning", message: string}>, files: number}` What it found. | Walk a content tree and report every icon name its registry does not declare. |
| `iconPlugin`          | `function iconPlugin(registry?)`                                                      | `(md: object) => void` A markdown-it plugin.                                                                                          | A markdown-it plugin rendering `:icon name:` inline.                          |

### `engine.contentHtml`

Raw HTML in a note's prose, reported. **A note is markdown.** What markdown cannot say, a note does not say — it gets a construct every surface can render, the way `:icon …:` replaces a pasted glyph.

`HTML_TAG` excludes the doubled `<<` that opens a typed quotation. A quotation
written with `<<` and `>>` draws no raw-HTML warning; adjacent real tags retain
their findings and positions.

| Export            | Signature                                                                  | Returns                                                                                                                                                            | Use it when                                                    |
| ----------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| `HTML_TAG`        | `const HTML_TAG`                                                           | —                                                                                                                                                                  | A raw HTML tag, opening, closing or self-closing.              |
| `htmlMessage`     | `function htmlMessage(tag)`                                                | `string` The message, unpunctuated at the end as a finding is.                                                                                                     | What a note carrying raw HTML is told.                         |
| `checkHtml`       | `function checkHtml(body, file, { bodyLine, bodyColumn } = {})`            | `Array<{file: string, line: number, column: number, severity: "warning", message: string}>` One finding per tag, in source order.                                  | Every raw HTML tag in one note's body.                         |
| `lintContentHtml` | `function lintContentHtml(contentBase, { skipDirectories, sources } = {})` | `{findings: Array<{file: string, line: number, column: number, severity: "warning", message: string}>, files: number}` The findings, and how many files were read. | Walk a content tree and report raw HTML in every note's prose. |

### `engine.contentEmbeds`

`![[address|label]]` — the wikilink that renders a picture where it stands. An embed is the wikilink the syntax module defines, with `!` meaning _render it here_, and the syntax supplying the default type `image`. It resolves to an ordinary markdown image before any surface renders it, so the figure, the staging list and the directive all come from the image machinery that already exists. An embed reaches asset types only.

| Export               | Signature                                                                | Returns                                                                                                                                                          | Use it when                                                     |
| -------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `EMBED_DEFAULT_TYPE` | `const EMBED_DEFAULT_TYPE`                                               | —                                                                                                                                                                | The type a bare shortcode takes, supplied by the syntax itself. |
| `EMBED_PATTERN`      | `const EMBED_PATTERN`                                                    | —                                                                                                                                                                | An embed, as authored, with the directive it may carry.         |
| `embedsIn`           | `function embedsIn(body, context)`                                       | `ParsedEmbed[]` One entry per embed.                                                                                                                             | Every embed in one body, in source order.                       |
| `resolveEmbed`       | `function resolveEmbed(index, embed)`                                    | `{pathname: string}\|{reason: string, target: string, type?: string}` The authored pathname, or the finding.                                                     | What one embed resolves to, or why it does not.                 |
| `embedRole`          | `function embedRole(index, address)`                                     | `string\|undefined` The role, or `undefined` for a note's address, one that resolves nowhere, or a picture that declares none.                                   | The role an address's asset declares, by the same resolution.   |
| `embedProblems`      | `function embedProblems(embed)`                                          | `Array<{link: string, offset: number, message: string}>` One entry per defect.                                                                                   | What is wrong with one embed's directive or placement.          |
| `resolveEmbeds`      | `function resolveEmbeds(body, { index, unresolvedFallback })`            | `{markdown: string, unresolved: Array<object>, problems: Array<object>}` The body, the embeds that named nothing, and the directives that could not be honoured. | Rewrite every embed into the image each surface renders.        |
| `checkEmbeds`        | `function checkEmbeds(body, file, { bodyLine, bodyColumn, index } = {})` | `Array<{file: string, line: number, column: number\|undefined, severity: "error", message: string}>` One finding per defect, in source order.                    | Every defect in one note's embeds, located.                     |

### `engine.contentImages`

An image saying how wide it is and where it sits. A directive in the curly-attribute convention Pandoc and Kramdown use supplies a width class, a named `size`, and a `float` position. The named size sets a maximum display width for each surface.

| Export                | Signature                                                                                     | Returns                                                                                                                                        | Use it when                                                                          |
| --------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `IMAGE_CLASSES`       | `const IMAGE_CLASSES`                                                                         | —                                                                                                                                              | The width classes an image may carry, and what each means to a renderer.             |
| `IMAGE_SIZES`         | `const IMAGE_SIZES`                                                                           | —                                                                                                                                              | The named sizes an image directive accepts.                                          |
| `IMAGE_FLOATS`        | `const IMAGE_FLOATS`                                                                          | —                                                                                                                                              | The `float` positions an image may take, and where each puts it.                     |
| `IMAGE_FIGURE_CLASS`  | `const IMAGE_FIGURE_CLASS`                                                                    | —                                                                                                                                              | The class every figure carries, whatever its width or position.                      |
| `IMAGE_PATTERN`       | `const IMAGE_PATTERN`                                                                         | —                                                                                                                                              | A markdown image, with the directive it may carry.                                   |
| `imageSourceProblem`  | `function imageSourceProblem(src)`                                                            | `string` The problem, as a finding's sentence, or `""`.                                                                                        | What is wrong with an image's address, or `""` when nothing is.                      |
| `parseImageDirective` | `function parseImageDirective(raw?)`                                                          | `{classes: string[], size: string, float: string, problems: string[]}` What was written, and what cannot be honoured.                          | Read the directive on an image.                                                      |
| `roleClass`           | `function roleClass(role?)`                                                                   | `string` The class, or `""`.                                                                                                                   | The class a picture's role names, or `""` for no role or one outside the closed set. |
| `figureClasses`       | `function figureClasses({ classes, size, float, role } = {})`                                 | `string` A space-separated class list.                                                                                                         | The classes a figure carries, from a parsed directive and its asset's role.          |
| `escapeHtml`          | `function escapeHtml(text)`                                                                   | `string` The same value, safe in markup.                                                                                                       | Text going inside an HTML attribute or between tags.                                 |
| `imageFigureHtml`     | `function imageFigureHtml({ src, alt, classes, size, float, role, width, height })`           | `string` The figure, as one HTML block.                                                                                                        | One image as the `<figure>` both HTML surfaces render.                               |
| `standsAlone`         | `function standsAlone(text, start, end)`                                                      | `boolean` Whether the match is a block of its own.                                                                                             | Whether a match sits alone in its own paragraph.                                     |
| `imagesIn`            | `function imagesIn(body)`                                                                     | `Array<{alt: string, src: string, title: string, directive: string, index: number, length: number, block: boolean}>` One entry per image.      | Every image in one body, with its directive and its position.                        |
| `imageSourcesIn`      | `function imageSourcesIn(body)`                                                               | `string[]` The addresses, with repeats.                                                                                                        | Every image address one body names, in order of appearance.                          |
| `checkImages`         | `function checkImages(body, file, { bodyLine, bodyColumn, lineMap, config, generated } = {})` | `Array<{file: string, line: number, column: number\|undefined, severity: "error", message: string}>` One finding per defect, in source order.  | Every defect in one note's images.                                                   |
| `lintContentImages`   | `function lintContentImages(contentBase, { skipDirectories, config, sources } = {})`          | `{findings: Array<{file: string, line: number, column: number\|undefined, severity: "error", message: string}>, files: number}` What it found. | Walk a content tree and report every image it cannot render as authored.             |
| `renderImageFigures`  | `function renderImageFigures(body, resolveSrc?, lookupAsset?)`                                | `string` The same body, with each block image as a `<figure>`.                                                                                 | Rewrite every block image in a body into the figure the website publishes.           |
| `imagePlugin`         | `function imagePlugin(resolveSrc?, lookupAsset?)`                                             | `(md: object) => void` A markdown-it plugin.                                                                                                   | A markdown-it plugin that reads an image's directive and renders its figure.         |

### `engine.contentTaskLists`

A list item opened with `[ ]` or `[x]`, reported. The format has no checkbox: a list is written in plain markdown, and the two characters right after a list item's marker are read as the start of its own text on every surface.

| Export                 | Signature                                                                       | Returns                                                                                                                                                            | Use it when                                                                |
| ---------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `TASK_LIST_MARKER`     | `const TASK_LIST_MARKER`                                                        | —                                                                                                                                                                  | A list item's marker, immediately followed by `[ ]` or `[x]` and a space.  |
| `taskListMessage`      | `function taskListMessage(marker)`                                              | `string` The message, unpunctuated at the end as a finding is.                                                                                                     | What a note opening a list item with `[ ]` or `[x]` is told.               |
| `checkTaskLists`       | `function checkTaskLists(body, file, { bodyLine, bodyColumn } = {})`            | `Array<{file: string, line: number, column: number, severity: "warning", message: string}>` One finding per item, in source order.                                 | Every list item opened with `[ ]` or `[x]` in one note's body.             |
| `lintContentTaskLists` | `function lintContentTaskLists(contentBase, { skipDirectories, sources } = {})` | `{findings: Array<{file: string, line: number, column: number, severity: "warning", message: string}>, files: number}` The findings, and how many files were read. | Walk a content tree and report every list item opened with `[ ]` or `[x]`. |

### `engine.pathnames`

One authored pathname, and the four addresses it resolves to. A note names a file once — in `img:`, in `data.portrait:`, in the body of a markdown image — and the first segment says which package owns it when an `assets/` follows. Every surface derives its own address from that one statement: the path inside a Foundry install, the file in the owning repository's tree, the address the website serves, and where the book stages its copy.

| Export                  | Signature                                     | Returns                                                                                                              | Use it when                                                                                                                                                                                                                                                                                              |
| ----------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ASSETS_SEGMENT`        | `const ASSETS_SEGMENT`                        | —                                                                                                                    | The directory a package ships its files in.                                                                                                                                                                                                                                                              |
| `PATHNAME_SURFACES`     | `const PATHNAME_SURFACES`                     | —                                                                                                                    | The surfaces one authored pathname resolves for.                                                                                                                                                                                                                                                         |
| `pathnameFinding`       | `function pathnameFinding(raw)`               | `{rule: string, message: string}\|null` The problem and its rule code, or `null`.                                    | What is wrong with an authored pathname, with the rule that reports it, or `null` when nothing is.                                                                                                                                                                                                       |
| `pathnameProblem`       | `function pathnameProblem(raw)`               | `string` The problem, as a finding's sentence, or `""`.                                                              | What is wrong with an authored pathname, or `""` when nothing is.                                                                                                                                                                                                                                        |
| `packageAddresses`      | `function packageAddresses(config)`           | `Map<string, {root: string\|null, id: string\|null, own: boolean, served?: boolean}>` The packages, by package name. | Every content package this build can resolve a pathname against. A picture package declared under `art.packages` takes this package's root and id and is marked `served`.                                                                                                                                |
| `servedPackages`        | `function servedPackages(config)`             | `{Set<string>}` The content package names.                                                                           | The packages whose pictures this package ships: itself and every picture package declared under `art.packages`.                                                                                                                                                                                          |
| `resolvePathname`       | `function resolvePathname(raw, config)`       | `PathnameForms\|null` The four forms, or `null` when the note names no file.                                         | Resolve one authored pathname into the address each surface serves; canonical Heroic Lands CDN assets use effective site.assets in the web form only. A picture of a picture package resolves to this package's install and site under `<icons\|images>/<package>/`, and its forms carry `served: true`. |
| `assetPathnameKey`      | `function assetPathnameKey(src, config)`      | `string\|null` The pathname, or `null` for an address naming no asset record to look up.                             | The pathname one authored image address keys an asset's role and pixel size under, whichever form it was written in.                                                                                                                                                                                     |
| `servesFoundry`         | `function servesFoundry(config)`              | `boolean` Whether the package being built has a Foundry root.                                                        | Whether this build installs anything into a Foundry data directory.                                                                                                                                                                                                                                      |
| `foundryAddressFinding` | `function foundryAddressFinding(raw, config)` | `{rule: string, message: string}\|null` The problem and its rule code, or `null`.                                    | Why a pathname has no Foundry address, with the rule that reports it, or `null` when it has one.                                                                                                                                                                                                         |
| `foundryAddressProblem` | `function foundryAddressProblem(raw, config)` | `string` The problem, as a finding's sentence, or `""`.                                                              | Why a pathname has no Foundry address, or `""` when it has one.                                                                                                                                                                                                                                          |

### `engine.contentLinks`

Resolving every link in a content tree, and reporting the ones that land nowhere. Three link defects survive both content builds silently, so neither the pack compilers nor a site build catches them:

| Export               | Signature                                                                                                                       | Returns                                                                                                                                                                                                                      | Use it when                                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `anchorsOf`          | `function anchorsOf(body)`                                                                                                      | `{Set<string>}` The declared anchor slugs.                                                                                                                                                                                   | Every `{#anchor}` a note declares on a heading.               |
| `buildLinkIndex`     | `buildLinkIndex(contentBase, { config, skipDirectories, sqlTables, records, parsed, problems, foreign: capturedForeign } = {})` | `object` The notes, the index, and the resolvers built over it.                                                                                                                                                              | Read a content tree into the index a link resolves against.   |
| `auditHomepageLinks` | `function auditHomepageLinks(index)`                                                                                            | `Array<{note: object, field: string, url: string, text: string, occurrence: number, message: string}>` One finding per defect, `text` and `occurrence` locating it in the note's raw source.                                 | Every defect in the addresses a package homepage carries.     |
| `auditLinks`         | `function auditLinks(index)`                                                                                                    | `{deadAnchors: object[], deadAddresses: object[], unlabelledLinks: object[], frontmatterLinks: object[], homepageLinks: object[], usedManifest: Set<string>}` The findings, and which addresses a foreign manifest answered. | Every link in a tree that lands nowhere.                      |
| `walkReachability`   | `function walkReachability(index, { root, scope, stopAt })`                                                                     | `{root: object, reached: Set<object>, orphans: object[]}` The root, everything reached from it, and the corpus members that were not.                                                                                        | Walk a corpus from its root and report what nothing links to. |

`buildLinkIndex` optionally accepts the `parsed` map captured by `indexRecordsFor`
alongside the supplied `records` in the same invocation. It reads each entry's
`raw` string by absolute note path and derives the untrimmed body as usual;
without a raw string it reads that file. The caller owns this map, and the
link index leaves it unchanged. This source capture is separate from published
metadata and has no persistent or cross-invocation cache.

### `engine.contentTables`

Prepared SQL content tables are expanded into Markdown before link resolution.
A query selecting no rows reports an error unless its fence states
`{allow-empty=true}`.

| Export                    | Signature                                                                                                                           | Returns                                                                                         | Use it when                                                                                                                                                                                      |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `expandContentTables`     | `expandContentTables(markdown, { source, sqlTables, pageLists, keepUnprepared, declaredHeadingMarker, lexicalHeadingMarker } = {})` | `{markdown: string, errors: object[], unsafe: object[], lineMap: object[], warnings: object[]}` | Replace prepared SQL fences and page lists, and preserve source locations; a directive without prepared output is withheld and listed in `unsafe`, or kept as its source under `keepUnprepared`. |
| `SKIPPED_SQL`             | `unique symbol`                                                                                                                     | the key a skipped result carries                                                                | Recognizing the result a check build's SQL preparation records for a fence it did not run.                                                                                                       |
| `SKIPPED_SQL_PLACEHOLDER` | `string`                                                                                                                            | `*Table skipped in a check build.*`                                                             | Recognizing the line a check build writes in place of a skipped fence's table.                                                                                                                   |
| `skippedSqlResult`        | `skippedSqlResult(block)`                                                                                                           | `{[SKIPPED_SQL]: true, allowEmpty: boolean}`                                                    | Recording a fence as skipped in a check build's preparation.                                                                                                                                     |

A fence whose prepared result carries `SKIPPED_SQL` expands to the line
`SKIPPED_SQL_PLACEHOLDER` and reports nothing. Only a preparation in the `skip`
SQL mode records that result, and `emitContentIndex` refuses its publication
unless `check` is true.

The optional `declaredHeadingMarker` and `lexicalHeadingMarker` strings are
inserted before generated declared and lexical section headings, respectively.
The site renderer uses them to distinguish inserted headings from authored
headings when setting heading levels. Omit them when the output does not need
those markers.

### `engine.helpers`

Shared helpers for the pack compilers in `packages/package-build/`. The HeroicLands vault is authoritative for compendium item data. Pack compilers walk the vault, read markdown files with YAML frontmatter, and emit Foundry-compatible JSON. These helpers handle the common shape: markdown parsing, frontmatter access (including the nested `sohl:` block), filename generation, and slug normalization.

| Export                    | Signature                                                                                                                | Returns                                                                                                                                                                                                                                 | Use it when                                                                                                                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `md`                      | `const md`                                                                                                               | —                                                                                                                                                                                                                                       | The markdown renderer every surface shares.                                                                                                                                                          |
| `renderFoundryMarkdown`   | `function renderFoundryMarkdown(body, figures?, footnoteNumbers?, docId?, resolveRole?, runs?, { foundryJournal } = {})` | `string` — HTML with secret sections for GM passages.                                                                                                                                                                                   | Rendering a note body for a Foundry document. Set `options.foundryJournal` to `true` to mark selected words in mixed UUID link labels for journal views. The option defaults to `false`.             |
| `parseMarkdownFile`       | `parseMarkdownFile(filePath, { addressContext, raw: capturedRaw, renderDescription } = {})`                              | —                                                                                                                                                                                                                                       | Parses a markdown file with YAML frontmatter; returns frontmatter, body, rendered description, raw source, and body coordinates.                                                                     |
| `assertStatedScope`       | `function assertStatedScope(skipDirectories, who)`                                                                       | `void`                                                                                                                                                                                                                                  | Refuse a corpus read whose scope its caller did not state.                                                                                                                                           |
| `assertSuppliedCorpus`    | `function assertSuppliedCorpus(records, who)`                                                                            | `void`                                                                                                                                                                                                                                  | Refuse a corpus read whose records its caller did not supply.                                                                                                                                        |
| `statedTemplatePriority`  | `function statedTemplatePriority(fm, label, { block } = {})`                                                             | `number\|null` The priority, or `null` when the note is not a template or states nothing.                                                                                                                                               | The template priority a note states, for a system that treats an unstated one as "not a template" rather than as an authoring error.                                                                 |
| `resolveTemplatePriority` | `function resolveTemplatePriority(fm, label, { block } = {})`                                                            | `number\|undefined` The template priority, or `undefined` when null.                                                                                                                                                                    | Resolve the required `templatePriority` frontmatter for an Item/Actor entry (the archetype contract).                                                                                                |
| `systemTemplatePriority`  | `function systemTemplatePriority(fm, label)`                                                                             | `number\|null` The template priority, or `null` for a document that is not a template.                                                                                                                                                  | The value a document's `system.templatePriority` carries, from the required `templatePriority` frontmatter.                                                                                          |
| `makeFilename`            | `function makeFilename(name, id)`                                                                                        | —                                                                                                                                                                                                                                       | Generates a compendium-source filename: `Name_id.json` with non- alphanumeric runs replaced by underscores.                                                                                          |
| `resolveImg`              | `function resolveImg(raw, config?)`                                                                                      | `string \| null` the Foundry-relative path, and `null` when the note names no art at all.                                                                                                                                               | Translate a content-relative image path into its Foundry-relative form.                                                                                                                              |
| `resolveName`             | `function resolveName(fm, defaultValue?)`                                                                                | —                                                                                                                                                                                                                                       | Resolves the display name from frontmatter, preferring `name.full`, falling back to `name` (if string), then `defaultValue`.                                                                         |
| `supportedCoreVersion`    | `function supportedCoreVersion(config?)`                                                                                 | `string` The declared `compatibility.minimum`.                                                                                                                                                                                          | The oldest Foundry core this package supports, stamped into every compiled document as `_stats.coreVersion`.                                                                                         |
| `buildStats`              | `function buildStats(systemVersion?, config?)`                                                                           | `object` The `_stats` block.                                                                                                                                                                                                            | Default `_stats` block for compiled compendium entries.                                                                                                                                              |
| `statsForPack`            | `function statsForPack(packSystem, config?)`                                                                             | `object` The `_stats` block for that pack.                                                                                                                                                                                              | The `_stats` block for one pack, stamped with the system that pack is for.                                                                                                                           |
| `defaultStats`            | `function defaultStats()`                                                                                                | `object` The default `_stats` block, shared by every compiler.                                                                                                                                                                          | The `_stats` block every compiler stamps on an entry it emits, built once.                                                                                                                           |
| `buildContentLinkIndex`   | `buildContentLinkIndex(contentBase, router?, { config, records, sqlTables, foreign: capturedForeign } = {})`             | `{byShortcode: Map, types: Set}` From `buildWikilinkIndex`.                                                                                                                                                                             | Indexes **every** note in the content tree so any pack compiler can resolve a wikilink to any other document.                                                                                        |
| `convertNoteWikilinks`    | `convertNoteWikilinks(body, { type, id, pack, docPack, index, name, file, bodyLine, bodyColumn, lineMap, config })`      | `{markdown: string, unresolved: Array<object>}`                                                                                                                                                                                         | Converts the wikilinks in one note's markdown, reporting any that have no target in the content tree.                                                                                                |
| `expandNoteTables`        | `function expandNoteTables(body, { name, bodyLine, sqlTables, pageLists })`                                              | `{markdown: string, lineMap: Array<{line: number, generated: boolean}>}` The body with every table expanded, and where each emitted line came from — which is what lets a diagnostic about the expanded body name an authored position. | Expand prepared SQL tables in one note's markdown, before wikilinks are resolved — so a generated cell may itself be a wikilink.                                                                     |
| `folderFilename`          | `function folderFilename(name, id)`                                                                                      | —                                                                                                                                                                                                                                       | Builds a compendium-source filename for a folder JSON document: `folder_Name_id.json` with non-alphanumeric runs replaced by underscores.                                                            |
| `walkMarkdownTree`        | `walkMarkdownTree(rootDir, { skipDirectories, addressContext, sources, renderDescription, parse } = {})`                 | generator yielding `{frontmatter, body, description, raw, bodyLine?, bodyColumn?, file, absPath}`                                                                                                                                       | walking a content tree and reading every markdown file's frontmatter and body; `skipDirectories` is required rather than defaulted, so two callers cannot silently disagree about the corpus's scope |
| `walkMarkdownFiles`       | `walkMarkdownFiles(rootDir, { skipDirectories } = {})`                                                                   | generator yielding each `.md` file's absolute path                                                                                                                                                                                      | listing the files `walkMarkdownTree` reads, in its order, without reading them                                                                                                                       |

`buildContentLinkIndex` accepts `{ config?, records, sqlTables?, foreign? }`.
`records` is the required, supplied content corpus. The optional prepared
`sqlTables` map supplies generated anchors and their Foundry page mappings,
so glossary word links resolve to their dictionary entries. Private generated
page mappings require paired public preparation: use `buildCompileCorpus()`'s
prepared link index or its audience's `sqlTables`. Supplying incomplete private
generated mappings raises a located error.

`parseMarkdownFile` reads its supplied exact `raw` string when present. Its
`renderDescription` option defaults to true; false leaves `description` empty
while retaining authored body and positions. `walkMarkdownTree` accepts a
selected `sources` map in walk order and the same rendering option, also true
by default, and a `parse` function called as `parseMarkdownFile` is, for a
caller answering from earlier parses. Index collection explicitly omits unused
rendered descriptions. `indexRecordsFor` accepts that selected map, a `syntax`
projection function, a captured `foreignIndex` and a `cache` of earlier
parses and per-note records, the one [`./note-page`](#note-page) keeps. These
adapters do not retain state globally.

The physical wrappers `lintContentCharset`, `lintContentHtml`,
`lintContentIcons`, `lintContentImages` and `lintContentTaskLists` accept an
optional `sources` map of absolute paths to `{raw}`. Their existing extension,
hidden-path and skip filters still apply; without the map they walk and read
the tree. `lintPathCharset` accepts optional physical `inventory`, retaining
walk roots and order. `lintNoteStates` accepts the authored `parsed` map, with
its existing file reader for missing entries.
`parseMarkdownFile` accepts LF and CRLF frontmatter delimiters and retains the
exact source as `raw`. Its trimmed `body` keeps the authored line endings, with
`bodyLine` and `bodyColumn` locating its first character in that original source.

### Manual build helpers

The internal `engine/info-build.mjs` module provides `buildInfo({config, check,
texinfoOnly, out, run})` for the CLI and publication pipeline. It returns
`manuals`, generated `files`, compiled `infoFiles`, optional Info `dir`, and
located `findings`. `config` is the resolved consumer configuration; no manual
declarations means no work. Check mode performs no tool invocation or write.
`listInfoAssets({config})` returns the expected release basenames as an array,
including `dir`, or an empty array with no manuals. It reads the consumer package
name when needed; it does not inspect manual pages or output files, invoke tools,
or write. `manualOutputName(manual, packageName)` in `engine/docs-texinfo`
resolves the same extensionless name for the converter and inventory.

The internal `engine/documentation-commands.mjs` reader consumes Markdown
frontmatter, package.json scripts and a repository file lookup. Its command
records retain their authored `source` position beside the invocation and
script/file identity. Converter and documentation checks share this reader.
`checkCommandDocumentation({config, summary})` in
`engine/command-documentation-check` collects authored declarations and returns
findings from the runnable source check, with the audit of the configuration's
exceptions for the `docs-commands` stage; `summary` receives the lines of the
run summary. `checkRunnableDocumentation({root, packageJson, commands,
exceptions})` in `engine/runnable-documentation` checks a supplied command
inventory without executing source or changing files. `exceptions` is the
`docs-commands` participant from `createRepositoryExceptionStage`; without it,
nothing is suppressed. Its `isTest(path)` helper
classifies test and fixture paths for both source and declaration discovery.

### `./engine/diagnostics`

The `@heroiclands/package-build/engine/diagnostics` wildcard module provides
source locations and frontmatter source slicing.

| Export             | Signature               | Returns                                | Use it when                                                                                                              |
| ------------------ | ----------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `splitFrontmatter` | `splitFrontmatter(raw)` | `{yaml: string, body: string} \| null` | Split opening LF or CRLF frontmatter into exact YAML and untrimmed body slices, without parsing or rewriting the source. |

`locatedFinding(note, keyPath, message, rule, severity = "error")` returns a
finding with `file`, the available `line` and `column`, `severity`, `message`,
`rule` and `keyPath`. It locates the field's key or the nearest declared parent
when the key is absent. `rule` is the registered code the finding is reported
and excepted under.

### `./engine/exception-run`

The `@heroiclands/package-build/engine/exception-run` wildcard module connects a
consumer's guard to the configuration's `exceptions` section. A guard is a
check that runs outside package-build, such as an outline, coverage, spelling
or glossary test, and reports findings under rule codes it owns: the built-in
`outline.*` and `coverage.*` codes, or codes the configuration's `guards`
section declares. [Diagnostic exceptions](configuration.md#diagnostic-exceptions)
describes the configuration.

| Export                           | Signature                                                                                               | Returns                                | Use it when                                                                                                                              |
| -------------------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `createExceptionGuard`           | `createExceptionGuard({ name, config })`                                                                | `{registerNotes, suppress, finish}`    | writing a guard that honors the `exceptions` section, run on its own or under `content run\|build --guard`                               |
| `configuredGuardRules`           | `configuredGuardRules(config)`                                                                          | `{code, description, owner, stages}[]` | listing the rules the configuration's `guards` section declares, each owned by its guard, for `runCoordinatedExceptions`                 |
| `guardRuleOwners`                | `guardRuleOwners(externalRules?)`                                                                       | `Map<string, string>`                  | asking which guard owns a rule code, built-in or declared                                                                                |
| `exceptionAuditFindings`         | `exceptionAuditFindings(findings, config, file?)`                                                       | located diagnostics                    | turning audit findings into `config.exception-unmatched` and `config.exception-unused` diagnostics positioned on the configuration entry |
| `exceptionSummaryLines`          | `exceptionSummaryLines(entries, counts)`                                                                | `string[]`                             | printing the run summary: a line per exception with the findings it suppressed, then the total                                           |
| `auditsRule`                     | `auditsRule(owners, finished)`                                                                          | `boolean`                              | asking whether a run whose finished stages are `finished` audits the exceptions for a rule with these owner stages                       |
| `runCoordinatedExceptions`       | `async runCoordinatedExceptions({ contentPackage, entries, externalRules, cwd, guards, content, env })` | `{exitCode, counts, findings}`         | running the content command and guard modules as separate processes under one audit from code                                            |
| `createExceptionRunId`           | `createExceptionRunId()`                                                                                | `string`                               | issuing the identifier every participant of one coordinated run shares                                                                   |
| `createExceptionRun`             | `createExceptionRun({ runId, contentPackage, entries, stages, externalRules })`                         | `ExceptionRun`                         | sharing exception use between participants in one process                                                                                |
| `mergeExceptionRunSnapshots`     | `mergeExceptionRunSnapshots({ runId, contentPackage, entries, stages, externalRules, snapshots })`      | `{counts, findings}`                   | auditing the snapshots that separate participant processes sent                                                                          |
| `sendExceptionSnapshot`          | `async sendExceptionSnapshot(snapshot)`                                                                 | `Promise<void>`                        | sending one finished participant's snapshot to the coordinator over IPC                                                                  |
| `createRepositoryExceptionStage` | `createRepositoryExceptionStage({ name, config })`                                                      | `{stage, report}`                      | consulting the exceptions from a repository check that runs on its own: `docs-commands`, `lang-coverage` or `lang-hardcoded`             |

**A guard.** `createExceptionGuard({name, config})` takes the guard's name and
the resolved configuration, which defaults to `loadPackConfig()`. The name is
`outline`, `coverage`, or a name under the configuration's `guards`; any other
name throws. The guard calls `registerNotes(addresses)` with every note it
inspected, calls `suppress({rule, address})` before it reports a finding and
drops the finding when that returns `true`, and awaits `finish()` once its
checks are done:

```js
import { emitDiagnostic } from "@heroiclands/package-build/engine/diagnostics";
import { createExceptionGuard } from "@heroiclands/package-build/engine/exception-run";

const guard = createExceptionGuard({ name: "spelling" });
guard.registerNotes(notes.map((note) => note.address));
for (const finding of check(notes))
  if (!guard.suppress({ rule: finding.rule, address: finding.address })) report(finding);
const { findings } = await guard.finish();
for (const diagnostic of findings) emitDiagnostic(diagnostic);
```

`suppress` throws for a rule the guard does not own. Run on its own, `finish()`
resolves to the `config.exception-unmatched` and `config.exception-unused`
warnings for the entries whose rules this guard owns, located on the entry's
`address` in the configuration file; entries for other rules are not audited.
Launched by `content run|build --guard <name>=<module>` or by
`runCoordinatedExceptions`, the guard sends its use to the coordinator, which
audits every entry whose rule's owner stages all ran once all participants
finish, and `finish()` resolves to no findings. A guard launched under a different name than the one it passes
throws.

**Canonical addresses.** `registerNotes` and `suppress` take a note's canonical
address, `<package>-<system>-<type>-<name>`, such as
`thalorna-note-place-khazarturn`: four segments of lowercase letters and digits
joined by hyphens. Any other form throws. An exception's `address` pattern is
matched against the final segments of the canonical address, so `place-*rgn`
matches `thalorna-note-place-eastrgn`. An address in another package never
matches an exception, because exceptions cover only this package's notes.

**Runs and owner stages.** `createExceptionRun` shares one count of exception use
between participants named by stage. A participant calls `finish()` once its
stage ran over the whole content tree. `finalize()` returns the suppression
count of every entry, and the `unmatched-address` and `unused-exception`
findings for the entries whose rules' owner stages all finished, as
`auditsRule` decides; it leaves every other entry unreported. A rule's owner
stages are the `stages` of its declaration in the registry.

**Subjects other than notes.** A rule may declare a `subject`: `script`, `file`,
`lang-key` or `template-text`. Its exceptions name that subject, matched as a
whole with `*` standing for any run of characters, and a participant registers
every subject of the kind it inspected with `registerSubjects(subject, values)`
in place of `registerNotes`. An entry for such a rule is
`config.exception-unmatched` when it matches none of the registered values.
`createRepositoryExceptionStage({name, config})` gives a repository check that
runs on its own its participant: `stage` is consulted and finished as above,
and `report()` returns the run summary lines and the audit diagnostics. When
the configuration declares no exceptions, `stage` suppresses nothing and
`report()` returns empty lists.

### `./engine/portrait-compose`

`STYLES` holds each model's being and vehicle prompt text and negative channels.
`STYLE_KEYS` is the frozen list of accepted model names used by picture commands.
Vehicle negative text excludes whole-vehicle framing from the style restrictions.

### `engine.itemRegistry`

**The resolved item-type registry** — the consuming repository's `itemBuilders` table, and the type whitelist derived from its keys. Both are read from the one resolved configuration, so they are literally the same object's keys and values: a type cannot be whitelisted for compilation without the builder that compiles it, which is the guarantee this exists for. Where a consumer declares **several** registries, one per system, the vocabulary is their union and every lookup below takes the system that is asking — a type both systems declare has two builders, and answering with one of them because it was declared first is the silent-wrong-output failure this package spends its time removing. The Item compiler dispatches through {@link itemBuilder}, so the table a consumer configured is the table its notes compile with — the whitelist and the dispatch would otherwise come from different places, and a consumer supplying its own registry got the types it asked for and the builders it did not.

| Export           | Signature                                         | Returns                                                         | Use it when                                                                                                                            |
| ---------------- | ------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `itemTypes`      | `function itemTypes(config?)`                     | `{ReadonlySet<string>}` The configured item types.              | Every content type that compiles into an item — and therefore into an item doc.                                                        |
| `hasItemBuilder` | `function hasItemBuilder(type, system?, config?)` | `boolean`                                                       | Check whether the configuration registers a builder for this item type. Supply the system when several systems register the same type. |
| `itemBuilder`    | `function itemBuilder(type, system?, config?)`    | `(fm: object) => object` The builder for that type.             | The builder the consuming repository registered for an item type.                                                                      |
| `itemFields`     | `function itemFields(type, system?, config?)`     | `readonly object[]\|undefined` The declaration, or `undefined`. | The frontmatter fields a type's registry entry declares, if any.                                                                       |
| `itemArt`        | `function itemArt(type, system?, config?)`        | `string` The default image path for that type.                  | The default art for an item type — the image a note of that type is given when it carries no `img:` of its own.                        |

These registry helpers accept the captured build configuration as `config`.
When it is omitted, they use the loaded configuration.

### `engine.documentSubtypes`

**The note-type → document-subtype map** declares what each system makes from a note. Item notes use the mapping and may choose a valid native type in their system block. A consumer may declare additional item types in its registry.

| Export                   | Signature                                                                | Returns                                                                                                                              | Use it when                                                                |
| ------------------------ | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `defineDocumentSubtypes` | `defineDocumentSubtypes({ system, block, types } = {})`                  | `DocumentSubtypeMap` The frozen map, rows and all.                                                                                   | Declare one system's note-type → document-subtype map.                     |
| `subtypeRow`             | `function subtypeRow(map, noteType)`                                     | `{Readonly<DocumentSubtypeRow>\|undefined}` The row, or `undefined` where this system maps the type at all.                          | The row a system declares for a note type, or nothing.                     |
| `mapsNoteType`           | `function mapsNoteType(map, noteType, document?)`                        | `boolean` True when the map carries a matching row.                                                                                  | Whether a system maps a note type — optionally, onto one document class.   |
| `noteTypesFor`           | `function noteTypesFor(map, document)`                                   | `string[]` The note types, in sorted order.                                                                                          | Every note type a system maps onto one document class, sorted.             |
| `documentSubtype`        | `function documentSubtype(map, noteType, fm, { file, absPath } = {})`    | `string\|undefined` The subtype, or `undefined` where this system maps nothing for the type — which means no document, not an error. | The document subtype a note compiles into for one system.                  |
| `itemDocumentSubtype`    | `function itemDocumentSubtype(map, fm, options?)`                        | `string` The native item subtype.                                                                                                    | Resolve an item note's mapped type and validate its system-block override. |
| `isNativeItemSubtype`    | `function isNativeItemSubtype(map, value)`                               | `boolean` Whether the map declares the native item subtype.                                                                          | Validate a native item type without translating it as a note type.         |
| `itemTypeUnsupported`    | `function itemTypeUnsupported(map, fm)`                                  | `boolean` Whether the system has no Item type for the item note.                                                                     | Tell an item note the system cannot express from one with an Item type.    |
| `referencedSubtype`      | `function referencedSubtype(map, noteType, document, { declared } = {})` | `ReferencedSubtype` The subtype, or why there is none.                                                                               | The document subtype a `(type, shortcode)` **reference** addresses.        |
| `systemOf`               | `function systemOf(type, maps)`                                          | `string` The system id, or {@link NO_SYSTEM}.                                                                                        | Which system defines the document a note of this type compiles into.       |

### `engine.itemDocs`

**Item docs** — an item's prose compiled as a JournalEntry, with the item keeping only a pointer to it. An item note's body describes what the thing _is_. That is documentation, and documentation belongs in the journals pack, so each item note compiles into a JournalEntry and the item's `system.docHtml` becomes nothing but a `@UUID` link to that entry's first page — the description-as-pointer convention, which {@link sohl.utils.descriptionLinkTarget} recognises and Display Description follows.

| Export           | Signature                                                                | Returns                                                                                          | Use it when                                                                                                                                                     |
| ---------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docEntryTypes`  | `function docEntryTypes(config?)`                                        | `{ReadonlySet<string>}` The configured doc-carrying types.                                       | Every content type whose **prose compiles into a JournalEntry of its own**, addressed by `note` with the authored type.                                         |
| `hasDocEntry`    | `function hasDocEntry(type, config?)`                                    | `boolean` True for an item type, for `macro` and for a map type; false for `doc` and for actors. | Whether a content note's type is one whose prose becomes a JournalEntry of its own.                                                                             |
| `itemDocEntryId` | `function itemDocEntryId(itemId)`                                        | `string` A 16-character Foundry id.                                                              | The id of the JournalEntry a note's prose compiles into — an item's, or a macro's.                                                                              |
| `itemDocPointer` | `function itemDocPointer(packageId, itemId, name, pageId, fm?, router?)` | `string` The pointer to store in `system.docHtml`.                                               | The description an item carries in place of its prose: a `@UUID` link to the selected page of its item doc, using the supplied destination router when present. |

- `itemTypes` — re-exported: Every content type that compiles into an item — and therefore into an item doc.

### `engine.wikilinks`

The link resolver. One authored `[[…]]` resolves the same way for every target, and each target writes the result in its own form: a Foundry journal gets an `@UUID[…]{label}` content link that survives import into a world, a web page a relative URL, and the book a cross-reference to the entry it prints. `resolveWikilinks` is the resolution; a `LinkView` is the index it reads (`packLinkView` over the pack compile's index, `siteLinkView` over the site index), and `LINK_WRITERS` holds each target's form. `convertWikilinks` and `resolveWebWikilinks` are the pack compile's and the site's entries to it.

| Export                 | Signature                                                                                                                                                | Returns                                                                                                                                                                                                                                                                                                                                                    | Use it when                                                                                                                                                                |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `resolveItemDocType`   | `function resolveItemDocType(qualifier, types, config?)`                                                                                                 | `string\|null` The underlying document type, or `null` when the qualifier is not a virtual one.                                                                                                                                                                                                                                                            | Reads an accepted `doc<type>` input alias as its authored type.                                                                                                            |
| `readQualifier`        | `function readQualifier(target, types, packages?, noIndexPackages?, config?)`                                                                            | `{type: string, shortcode: string, itemDoc: boolean, package?: string, system?: string, reason?: undefined} \| {reason: "unknown-type"\|"no-content-index", package?: string} \| null` The resolved qualifier; a `reason` when the target is definitely qualified but names no known type or no fetched index; or `null` when it is not an address at all. | Read a link target as a **qualified** `type-shortcode` reference, or report that it does not parse as one.                                                                 |
| `slugify`              | `slugify(text)`                                                                                                                                          | `string`                                                                                                                                                                                                                                                                                                                                                   | The heading and anchor slug: the rule that names a page also names a section within it.                                                                                    |
| `anchorPageId`         | `function anchorPageId(noteId, anchorSlug)`                                                                                                              | `string` A 16-character alphanumeric id.                                                                                                                                                                                                                                                                                                                   | The deterministic JournalEntryPage id for one anchor: SHA-256 of `"<noteId>-<anchorSlug>"`, base64-encoded, reduced to the 16 alphanumeric characters a Foundry id allows. |
| `buildWikilinkIndex`   | `function buildWikilinkIndex(docs, packageId, foreign?, contentPackage?, { assets, noIndexPackages, referenceTargets, foreignReferences, config } = {})` | `{byShortcode: Map<string, object>, types: Set<string>}` `types` is every type the tree actually contains, so a qualifier naming no real type can be told apart from a missing target.                                                                                                                                                                     | Builds the link-resolution tables for a content tree.                                                                                                                      |
| `LINK_WRITERS`         | `const LINK_WRITERS`                                                                                                                                     | `{foundry, web, book}`, each `(link: ResolvedLink) => string`                                                                                                                                                                                                                                                                                              | The form each target writes a resolved link in, a draft link, a link with nothing to open and an unresolved one.                                                           |
| `resolveWikilinks`     | `function resolveWikilinks(markdown, { view, write, captionLabels, includeResolved })`                                                                   | `{markdown: string, links: ResolvedLink[], findings: object[], resolved: object[]}` The written body; every link's neutral resolution, in body order; each finding with its `reason`, `offset` and `occurrence`; and every destination outside the page.                                                                                                   | Resolve every wikilink in a body against one index and write each in one target's form.                                                                                    |
| `packLinkView`         | `function packLinkView(index, { type, id, pack, docPack })`                                                                                              | `LinkView`                                                                                                                                                                                                                                                                                                                                                 | The pack compile's index, answered with compendium UUIDs, for links written on one note.                                                                                   |
| `convertWikilinks`     | `function convertWikilinks(markdown, { type, id, pack, docPack, index, captionLabels })`                                                                 | `{markdown: string, links: ResolvedLink[], unresolved: Array<{link: string, target: string, offset: number, reason: string, packages?: string[], anchor?: string}>}` Each `reason` is one of {@link LINK_FINDING_REASONS} — `ambiguous` carries the claiming `packages` and `unknown-anchor` the section it named.                                         | Rewrites every wikilink in a markdown body as a Foundry UUID enricher.                                                                                                     |
| `resolveReference`     | `function resolveReference(index, ref, hint?)`                                                                                                           | `{name?: string, uuid?: string, address?: string, subType?: string}\|undefined` The target, or `undefined` where nothing answers.                                                                                                                                                                                                                          | Resolve one reference — a bare shortcode, a short address or a canonical one — to what a compendium can use.                                                               |
| `siteLinkView`         | `function siteLinkView(ctx, body)`                                                                                                                       | `LinkView`                                                                                                                                                                                                                                                                                                                                                 | The site index, answered with URLs, for links written on one page.                                                                                                         |
| `frontmatterWikilinks` | `function frontmatterWikilinks(fm)`                                                                                                                      | `Array<{path: string, link: string}>` In reading order; `path` is the dotted key path of the offending value (`government.summary`, `aliases.1`).                                                                                                                                                                                                          | Every wikilink authored inside a frontmatter value.                                                                                                                        |
| `resolveWebWikilinks`  | `function resolveWebWikilinks(body, ctx)`                                                                                                                | `string` The body with embeds and wikilinks rewritten.                                                                                                                                                                                                                                                                                                     | Rewrites the embeds and wikilinks in a markdown body for the website, or for the book with `ctx.output` `"book"`.                                                          |

Every target derives reference
spoilers from the resolved note audience and secret-anchor metadata. A trailing
`{.show}` bypasses automatic spoiler wrapping, without changing destination
access. A web destination excluded by audience retains its label without an
href. Same-note secret anchors follow the same rule; a whole-note link to a
public note does not inherit individual secret sections. See the
[authoring contract](authoring/links-and-markup.md#references-to-secret-subjects)
for surface presentation.

### `engine.wikilinkSyntax`

What a `[[…]]` **is**, before anything decides where it points. One authored link is written three ways — a Foundry `@UUID` content link for the packs, a URL for the web, a cross-reference for the book — and those forms are the _only_ thing that legitimately differs. The syntax is the author's, and it is the same syntax whichever build is reading it.

| Export                     | Signature                                                                                             | Returns                                                         | Use it when                                                                                       |
| -------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `WIKILINK`                 | `const WIKILINK`                                                                                      | —                                                               | A wikilink, as authored.                                                                          |
| `parseWikilink`            | `function parseWikilink(rawInner, literal?)`                                                          | `ParsedWikilink` The parts, each trimmed.                       | Split a wikilink's interior into its parts.                                                       |
| `readWikilink`             | `function readWikilink(inner, context, literal?)`                                                     | Typed target or literal target with diagnostic source.          | Parse a link target using complete builder Address context.                                       |
| `authoredLabel`            | `authoredLabel({ display })`                                                                          | `string\|null` The label, or `null` when there is none to show. | The label an author actually supplied, or `null` when they supplied none.                         |
| `unlabelledLinkMessage`    | `function unlabelledLinkMessage(target)`                                                              | `string` The message, unpunctuated at the end as a finding is.  | What an author writing an unlabelled link is told, in one place.                                  |
| `LINK_FINDING_REASONS`     | `const LINK_FINDING_REASONS`                                                                          | —                                                               | Every way a link can fail, named once for every reader of a link.                                 |
| `unresolvedAddressMessage` | `function unresolvedAddressMessage(target)`                                                           | `string` The message, unpunctuated at the end as a finding is.  | What an author writing an address that resolves to nothing is told.                               |
| `stubAddressMessage`       | `function stubAddressMessage(target, file?)`                                                          | `string` The message, unpunctuated at the end as a finding is.  | What an author linking to a stub is told, naming the file to open.                                |
| `ambiguousAddressMessage`  | `function ambiguousAddressMessage(target, packages?)`                                                 | `string` The message.                                           | What an author writing a short address more than one package publishes is told.                   |
| `linkFindingMessage`       | `linkFindingMessage({ reason, target, packages, anchor, type, stub, shortcode, declared, problems })` | `string` The message.                                           | The message for one link finding, whichever resolver found it.                                    |
| `isEventAnchor`            | `isEventAnchor(hit, anchor)`                                                                          | `boolean` Whether it is an event.                               | Whether the anchor a wikilink names is one of its target's events, which a wikilink may not name. |
| `isSamePage`               | `isSamePage({ target, anchor })`                                                                      | `boolean` True when the link is same-page.                      | Whether a parsed link addresses a section of the page it is written on.                           |

`parseWikilink` and `readWikilink` accept the complete matched `literal` to
read a trailing attribute block into `attributes`; its `classes` include the
explicit `.show` override.

| Export              | Signature                                         | Returns   | Use it when                                                                                       |
| ------------------- | ------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------- |
| `secretDestination` | `secretDestination(destination, anchor?)`         | `boolean` | Read the referenced anchor's secret metadata.                                                     |
| `presentWikilink`   | `presentWikilink(reference, parsed, destination)` | `string`  | Wrap a rendered reference as an inline spoiler unless the parsed link explicitly carries `.show`. |

### `engine.siteIndex`

**The address index a site build resolves its wikilinks against.**
`buildSiteIndex` gathers addressable pages and ambiguity findings. `wikiContext`
provides the per-page context used when resolving a link such as `[[Something]]`.

| Export                    | Signature                                                                                                                                                    | Returns                                                                                                                               | Use it when                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `buildSiteIndex`          | `function buildSiteIndex(entries, { config, foreignIndex, noIndexPackages, package: builderPackage, currentDate, records, foreignReferences, syntax } = {})` | `SiteIndex` The index, and what could not be addressed unambiguously.                                                                 | Build the address index a site's wikilink resolver reads.                                                    |
| `figureIndexKeys`         | `function figureIndexKeys(pkg, type, shortcode)`                                                                                                             | `{Set<string>}` The short `type/shortcode` key and the canonical `package-system-type-shortcode` one.                                 | Get the address keys one page's figures are reachable by, matching `buildSiteIndex`'s own.                   |
| `resolveCrossNoteFigures` | `function resolveCrossNoteFigures(target, { contentTypes, packages, noIndexPackages, contentPackage, siteIndexMap, figuresByAddress, config })`              | `{url: string, figures: Map<string, object>}\|undefined` The target's own address and figures, or `undefined` where no note resolves. | Resolve a `ref` call's cross-note address to the target's own figures, the way a wikilink would.             |
| `wikiContext`             | `function wikiContext(built, { src, file, type, errors, foreignIndex, assets, resolved })`                                                                   | `object` The resolver context.                                                                                                        | The per-page context a wikilink resolver takes.                                                              |
| `resolveInfoboxRef`       | `function resolveInfoboxRef(siteIndex, ref, hint?)`                                                                                                          | `{name?: string, url?: string, address?: string, subType?: string}\|undefined` The page, or `undefined` where nothing answers.        | Resolve one infobox reference — a bare shortcode, a short address or a canonical one — against a site index. |

### `engine.pdfToc`

The document tree a PDF is built from, and the plan it resolves to. The packs and the website both render the _whole_ content tree: every note becomes a document and a page, and the three surfaces agreeing about what the content is, is the point. **A book is not that.** It is a selection — a declared structure whose leaves pick notes out of the corpus by a `WHERE` clause, interleaved with prose that may not live in the content tree at all.

| Export              | Signature                                                       | Returns                                                                                                                                                              | Use it when                                                        |
| ------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `PRESENTATION_KEYS` | `const PRESENTATION_KEYS`                                       | —                                                                                                                                                                    | Presentation a node may declare, and that its descendants inherit. |
| `parseDocumentTree` | `function parseDocumentTree(raw, { text, at } = {})`            | `{nodes: object[], findings: object[]}` The flattened tree and what was wrong with it.                                                                               | Validate the raw tree and flatten it into nodes.                   |
| `runTreeFilters`    | `async function runTreeFilters(nodes, db, { keep, text } = {})` | `Promise<{selections: Map<string, object[]>, findings: object[]}>`                                                                                                   | Run every filter, and report the ones that would not run.          |
| `planDocument`      | `function planDocument(nodes, { selections } = {})`             | `{entries: object[], links: Map<string, string>, stats: object}` The plan, the address→anchor map inbound wikilinks resolve through, and what the selection came to. | Resolve the flattened tree into the document plan.                 |

### `engine.pdfRender`

A note's markdown, and a document plan, rendered as Typst source. **This module emits text and reads nothing.** It takes markdown and a plan and returns a `.typ` document; the filesystem, the note bodies and the compiler that turns the result into a PDF all live in {@link module:engine/pdf-build}. That split is what lets the outline, the table of contents, every anchor and every link destination be asserted in a unit test with no renderer installed — which is most of what a book has to get right, and all of what a test can check without eyes.

| Export                  | Signature                                                                                                                                                            | Returns                                                      | Use it when                                                                                 |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `escapeTypst`           | `function escapeTypst(text)`                                                                                                                                         | `string` The same text, inert.                               | Escape literal text for Typst markup.                                                       |
| `escapeTypstString`     | `function escapeTypstString(text)`                                                                                                                                   | `string` The same value, quotable.                           | Escape a string going inside Typst string quotes, as a `#link` URL does.                    |
| `labelFor`              | `function labelFor(anchor)`                                                                                                                                          | `string` A Typst label name.                                 | A Typst label, from a plan anchor.                                                          |
| `createParser`          | `function createParser(registry?)`                                                                                                                                   | `object` A markdown-it instance.                             | A markdown-it configured to parse, not to render.                                           |
| `markdownToTypst`       | `function markdownToTypst(markdown, opts?)`                                                                                                                          | `string` Typst markup.                                       | Render markdown as Typst content.                                                           |
| `renderBook`            | `renderBook({ plan, bodies, title, subtitle, front, fonts, romandon, version, preamble, banners, maps, coverImage, authors, copyright, license, index, runs } = {})` | `string` A complete `.typ` document.                         | The whole book, as one Typst document.                                                      |
| `resolveDanglingLabels` | `function resolveDanglingLabels(source, findings?)`                                                                                                                  | `string` The same document, with no reference left dangling. | Point every internal link at a label the document actually declares.                        |
| `iconNamesIn`           | `function iconNamesIn(markdown)`                                                                                                                                     | `string[]` The names, in order of appearance, with repeats.  | Every icon name a body uses, so a build can resolve them once.                              |
| `BOOK_IMAGE_WIDTHS`     | `const BOOK_IMAGE_WIDTHS`                                                                                                                                            | —                                                            | The book measure requested by each named image size.                                        |
| `bookTypstPreamble`     | `function bookTypstPreamble(runs?, families?)`                                                                                                                       | `string` Typst markup.                                       | The Typst definitions the book's page furniture is drawn with.                              |
| `bookRomandonHook`      | `function bookRomandonHook(face?, serif?)`                                                                                                                           | `string` The hook's Typst definition.                        | The `book-romandon` hook, setting a Rómandon run in the configured face at its size factor. |
| `stripHtmlComments`     | `function stripHtmlComments(markdown)`                                                                                                                               | `string` The same body, its comments replaced by newlines.   | A markdown body with its HTML comments taken out.                                           |
| `absolutePageUrl`       | `function absolutePageUrl(url, site?)`                                                                                                                               | `string` An absolute URL a reader of the book can follow.    | A page address as a reader of the book can follow it.                                       |
| `crossBookReference`    | `function crossBookReference(inner, away, { bracketed } = {})`                                                                                                       | `string` Typst markup.                                       | A reference to a note another book prints: the link's words, then the book and the page.    |

### `engine.pdfFonts`

Which glyph an icon name resolves to, read from the font that carries it. {@link module:engine/content-icons} states an icon's family and its name and **deliberately holds no codepoints**: writing them out by hand would be a second copy of a table the font already owns, wrong the first time the icon set renumbers anything, and wrong silently. So the renderer resolves a name against the file it is going to embed, which is this module.

| Export              | Signature                                                     | Returns                                                              | Use it when                                                          |
| ------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `glyphTable`        | `function glyphTable(file)`                                   | `Map<string, number>` Name → codepoint.                              | Every glyph name a font carries, with the codepoint that reaches it. |
| `familyName`        | `function familyName(file)`                                   | `string` The family name, or "" when the table cannot be read.       | The family name a font file announces, for Typst's `text(font: …)`.  |
| `resolveIconGlyphs` | `function resolveIconGlyphs(registry, iconFonts?, findings?)` | `Map<string, {font: string, codepoint: number}>` Icon name → glyph.  | Resolve every icon in a registry against the fonts a consumer named. |
| `tableDirectory`    | `function tableDirectory(buf)`                                | `Map<string, {offset: number, length: number}>` Its table directory. | The tables an sfnt file holds, by tag.                               |

### `engine.pdfBuild`

The content tree, built into a book. The I/O half of the PDF surface: it reads the configuration, the document tree and the notes, drives the passes the site build already owns, hands the result to {@link module:engine/pdf-render} and runs Typst over what comes back. Everything about _what the book says_ is decided in the pure half; this module is where the filesystem and the compiler live.

| Export               | Signature                                                                                                                          | Returns                                                                                                                    | Use it when                                                                                                                                                                                                                                                                        |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pdfFileName`        | `function pdfFileName(stem, version, edition?)`                                                                                    | `string` The file name for the selected edition.                                                                           | The file name a downloaded book identifies itself by.                                                                                                                                                                                                                              |
| `buildPdf`           | `async buildPdf({ config, configPath, book, out, version, edition, compile, readPages, session, exceptionTracker } = {})`          | `{Promise<object>}` `{ built, reason, findings, imageReports, books }`, each book `{ id, title, built, typ, pdf, stats }`. | Build every declared book, or the one `book` names.                                                                                                                                                                                                                                |
| `listBookAssets`     | `function listBookAssets({ config, version, out, edition } = {})`                                                                  | `Array<{id: string, title: string, file: string}>` Book assets.                                                            | Lists declared main books and opted-in companions whose PDFs exist at the requested version and edition, without building.                                                                                                                                                         |
| `bookMasterPaths`    | `function bookMasterPaths(records, masters)`                                                                                       | `Map<string, object>` The book master for each asset path.                                                                 | Binds indexed artwork to its master and its proportion check.                                                                                                                                                                                                                      |
| `stagedImagePath`    | `function stagedImagePath(src, config)`                                                                                            | `{from: string, to: string, served?: true}\|null` The file, and where under the output directory it is staged.             | Where the book stages one picture. A declared picture package's picture is marked `served`, staged under `assets/<icons\|images>/<package>/`, and drawn from its master only; the book copies nothing from outside the package root or into anywhere outside its output directory. |
| `assertStagedInside` | `function assertStagedInside(staged, target, rootDir, outDir)`                                                                     | `void`                                                                                                                     | Refuse a book copy whose source `staged.from` leaves the package root `rootDir` or whose target leaves the book's output directory `outDir`; throws an error naming the source.                                                                                                    |
| `stageBanners`       | `function stageBanners(entries, config, outDir, findings, treeFile, treeText?, masterByPath?, recipeByPath?, unavailableRecipes?)` | `Map<string, string>` Declared path → the staged file's path, relative to the `.typ`.                                      | Copy every available banner the document tree names into the output directory; `unavailableRecipes` contains declared image paths whose recipes could not be rendered.                                                                                                             |
| `compileTypst`       | `function compileTypst(typPath, pdfPath, pdf?, config?)`                                                                           | `{ok: boolean, message: string, findings: object[]}` What happened.                                                        | Run Typst over the emitted source.                                                                                                                                                                                                                                                 |
| `typstArgs`          | `function typstArgs(typPath, pdfPath, pdf?, config?)`                                                                              | `string[]` The arguments, in order.                                                                                        | The command line the compile runs, as data.                                                                                                                                                                                                                                        |
| `typstFontArgs`      | `function typstFontArgs(pdf?, config?)`                                                                                            | `string[]` The arguments, in order.                                                                                        | The flags that decide which faces a layout uses, shared by the compile and the page measurement.                                                                                                                                                                                   |
| `typstWarnings`      | `function typstWarnings(output)`                                                                                                   | `object[]` One finding per warning the compiler wrote.                                                                     | The compiler's own warnings, as findings.                                                                                                                                                                                                                                          |
| `BOOK_FONTS_PATH`    | `const BOOK_FONTS_PATH`                                                                                                            | `string` The directory holding them.                                                                                       | The faces the book is set in, shipped with this package.                                                                                                                                                                                                                           |

### `engine.baseCompiler`

`BasePackCompiler` — the one compile loop every pack pass runs. Walking the content tree, rejecting what this build does not own, expanding generated tables, converting wikilinks, writing the JSON and counting what failed are the same in every pass. They were written out once per pass — three times when this was filed, five by the time it landed — so a fix to any of them had to be made everywhere, and the passes drifted apart in exactly the places nobody was comparing.

| Export             | Signature                | Returns | Use it when                                                               |
| ------------------ | ------------------------ | ------- | ------------------------------------------------------------------------- |
| `BasePackCompiler` | `class BasePackCompiler` | —       | The shared walk → filter → expand → convert → build → write → count loop. |

### `engine.journals`

Journals pack compiler — produces JSON pack files for the "journals" Foundry compendium from markdown notes in the `assets/content/` tree. The content root (`contentBase`) is walked recursively; any `.md` file whose frontmatter declares either `type: doc` or a **doc-carrying type** ({@link sohl.utils.packs.docEntryTypes} — every item type, plus `macro`) is compiled into one JournalEntry document. Each note's body is split on top-level H1 headings; the optional content before the first H1 becomes a lead page, and each subsequent H1 starts a new page named after its heading text. All page bodies are rendered to HTML.

| Export                 | Signature                                                                                                                      | Returns                                                                                                                                                                          | Use it when                                                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `sourceReferenceNames` | `sourceReferenceNames(records, context)`                                                                                       | A callback from target address to declared name, or `undefined`.                                                                                                                 | Supplies the internal `pageSource.referenceName` resolver from captured note names and optional dependency references.           |
| `splitPages`           | `splitPages(body, leadName?, resolveRole?, syntax?, pageSource?)`                                                              | Ordered page records, including anchors, content, and optional source identity.                                                                                                  | Splits a markdown body into journal pages.                                                                                       |
| `assertUniquePages`    | `function assertUniquePages(rawPages, noteName)`                                                                               | —                                                                                                                                                                                | Two pages in one note that would derive the same id, which the LevelDB packer reports only as an opaque duplicate-key collision. |
| `assertUniqueAnchors`  | `function assertUniqueAnchors(rawPages, noteName)`                                                                             | —                                                                                                                                                                                | The anchor half of {@link assertUniquePages}.                                                                                    |
| `journalPageId`        | `function journalPageId(entryId, page)`                                                                                        | `string` A deterministic Foundry id.                                                                                                                                             | The id of one page within its entry.                                                                                             |
| `buildPages`           | `function buildPages(rawPages, entryId, noteName, figures, resolveRole?, runs?)`                                               | `Array<{\_id: string, name: string, type: string, title: {show: boolean, level: number}, text: {format: number, content: string}, \_key: string}>` The page documents, in order. | Compile split pages into JournalEntryPage documents.                                                                             |
| `buildJournalEntry`    | `buildJournalEntry({ id, name, markdown, leadName, folder, stats, infoboxes, notice, resolveRole, syntax, runs, pageSource })` | `object` The JournalEntry document, keyed for the pack.                                                                                                                          | Assemble one JournalEntry document from a note's converted markdown.                                                             |
| `Journals`             | `class Journals extends BasePackCompiler`                                                                                      | —                                                                                                                                                                                | not called directly — imported and driven by `engine/generate.mjs` as the "journals" pack compiler                               |

`pageSource` carries captured source and optional line mapping for a private destination. `journalPageId` uses a literal anchor for an explicitly anchored authored page; unanchored authored private dynamic pages use their source heading or caption before expression expansion. Static and public pages retain their ordinary page identities; a continuation after a private dynamic opening uses the authored source name. A generated page uses its anchor for identity when the complete literal slug is declared in the captured generating directive or also appears in the public expansion. Private-only generated pages use an identity derived from the unrendered directive and row position, without actual values. Public anchor membership comes from the public expansion alone. Public and private target IDs must match; identical unanchored generated pages can retain their positional ID. A differing target is permitted only for an anchor on its own deliberately blanked authored dynamic heading page or its exact authored-caption continuation, as recorded by the captured owner provenance. A mismatch or missing native target produces a located error, including for trailing spans and first-page links. An unanchored static heading uses its authored text to derive a published page ID; a reader can test guesses against that ID.

`itemDescription(markdown, fm, name, pageSource?, location = {})` returns the item documentation pointer, or an empty string for an empty body. A private documentation route requires captured source provenance; `location.file` and `location.bodyLine` locate diagnostics. `location.config` supplies the captured package configuration, and `location.router` supplies its destination router; omitted context uses the loaded configuration.

`preparePublicationBodies` accepts internal `deferReferences: true` to retain
note-local reference findings in `referenceFindings`. Internal `deferPageLists: true`
retains page-list findings in `pageListFindings`; the table expander's nonenumerable
classification distinguishes those errors from SQL failures. SQL, identity and
other expression/table failures remain fatal. Sessions share that body preparation
through `publicationBodies()`. Compilation reports a broken reference or page list
once for its note and continues valid siblings; `publication()` refuses all collected
findings before writes.

The compile corpus carries internal `pageSources` by captured file. Their
`publicAnchors` map records projected public slugs and source offsets, and
`publicBody` retains the projected body for comparing every public and private page target.
Split pages retain a `sourceAuthored` ownership flag outside the identity seed;
a continuation is authored only when both its section and captioned item are authored.
`sourceHeading` and `sourceFigure` identify exact authored openings outside the
identity seed; `sourceAfterFigure` identifies an authored continuation's caption.
The projected body's internal `blankedHeadingAnchors` maps a slug to
`{heading, continuationAfter?}` for the unanchored authored dynamic heading that
the public projection blanks. When this map records an owner for a slug, that exact
native heading page or authored heading-and-caption continuation is required,
even if another page has the projected target UUID. Only a slug without a recorded
blanked owner uses public/private UUID equality. Generated captions and later
heading pages receive no exception.
These values authorize private target identities and are absent from published
index and link metadata.

`sourceReferenceNames` takes `context.contentPackage`, with optional `config`,
`addressContext.config`, `docEntryTypes`, `packages`, `noIndexPackages`, and
`foreignReferences`. Package names come from the local package, declared content
dependencies, and the optional captured `packages` set. `noIndexPackages` refuses
packages without content indexes, alongside the configuration's declarations.
Dependency references may be a captured map or a lazy callback returning that map;
local name resolution does not load
dependency indexes. `indexRecordsFor` accepts captured `foreignReferences` for
stub names and otherwise uses its supplied `foreignIndex` before reading caches.
Private page source contexts carry its
`referenceName(target)` callback internally. Expression-free headings and captions
use an authored wikilink label, or the referenced note's declared name for an empty
label. Expression-bearing openings keep their unexpanded source names. The callback
and captured provenance do not enter published metadata.

### `engine.macros`

Macros pack compiler — produces JSON pack files for the "macros" Foundry compendium from markdown notes in the `assets/content/` tree. A `type: macro` note compiles into **two** documents, and this module writes only the first of them:

| Export                | Signature                                                       | Returns                                                                                                           | Use it when                                                                                                                              |
| --------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `MACRO_SCRIPT_ANCHOR` | `const MACRO_SCRIPT_ANCHOR`                                     | —                                                                                                                 | The anchor the executable script lives under: `# Script {#script}`.                                                                      |
| `MACRO_TYPES`         | `const MACRO_TYPES`                                             | —                                                                                                                 | The Foundry macro types (`CONST.MACRO_TYPES`).                                                                                           |
| `MACRO_SCOPES`        | `const MACRO_SCOPES`                                            | —                                                                                                                 | The Foundry macro scopes (`CONST.MACRO_SCOPES`), in schema order.                                                                        |
| `DEFAULT_MACRO_IMG`   | `const DEFAULT_MACRO_IMG`                                       | —                                                                                                                 | Foundry's own default macro artwork, used when a note authors no `img`.                                                                  |
| `extractJsFence`      | `function extractJsFence(markdown)`                             | `string\|null` The fence's contents, with no trailing newline, or `null` when the block holds no tagged JS fence. | The body of the first **language-tagged** JavaScript fence in a markdown block, verbatim.                                                |
| `macroCommand`        | `function macroCommand(body, name)`                             | `string` The macro's command.                                                                                     | The `command` a macro note compiles to: the first tagged JS fence on its `{#script}` page.                                               |
| `resolveMacroType`    | `function resolveMacroType(fm, label)`                          | `"script"` The macro type.                                                                                        | The **Foundry** macro type a note compiles to — not the note's `type:`, which stays `macro` because that is what routes it to this pack. |
| `resolveMacroScope`   | `function resolveMacroScope(fm, label)`                         | `string` One of {@link MACRO_SCOPES}.                                                                             | The Foundry macro scope a note compiles to.                                                                                              |
| `buildMacroEntry`     | `function buildMacroEntry(fm, { command, folder, stats, img })` | `MacroDocument` The Macro document.                                                                               | The compendium envelope for one Macro.                                                                                                   |
| `Macros`              | `class Macros extends BasePackCompiler`                         | —                                                                                                                 | Macros pack compiler.                                                                                                                    |

### `engine.exportedScene`

An exported Foundry Scene's compile. A map note carries its Scene as exported from Foundry at `data.scene`; this passes it through, applying its fixups — `data.fixup`, and each map field that declares a Scene property, such as `data.thumbnail` — keying each embedded document that carries an `_id`, and binding pins marked `#anchor` to the note's own journal pages. Nothing else inside the Scene is checked.

| Export               | Signature                                                                                               | Returns                            | Use it when                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------- | ---------------------------------------------------- |
| `buildExportedScene` | `function buildExportedScene(fm, markdown, { journalEntryId, stats, resolveAddress, pageSource } = {})` | `object` The keyed Scene document. | Compile a Foundry Scene export into a pack document. |

### `engine.scenes`

Scenes pack compiler — map notes in `assets/content/` → Foundry `Scene` documents, and the `Adventure` bundles that make their pins resolve. Each map note's Scene is the one it exports from Foundry, compiled by `engine.exportedScene`; the build never constructs a Scene.

| Export   | Signature                               | Returns | Use it when                                                                                                                                              |
| -------- | --------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Scenes` | `class Scenes extends BasePackCompiler` | —       | not called directly — imported and driven by `engine/generate.mjs` as the "scenes" pack compiler; compiles each exported Scene and bundles pinned places |

### `engine.bundleNotes`

Bundles, as notes — the Foundry `Adventure` a `type: bundle` note compiles into. An `Adventure` is badly named, and the name misled the first design: it is not a story. `Adventure.contentFields` maps each `SetField` on the schema to a document class, and importing one partitions its members by whether the world's collection already holds that `_id`, then creates or updates each. Afterwards the documents live independently and the Adventure has no further role. **It is an installer** — a set of document _copies_ packaged for one-shot import.

| Export                    | Signature                                                                                 | Returns                                                       | Use it when                                                                  |
| ------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `BUNDLE_TYPE`             | `const BUNDLE_TYPE`                                                                       | —                                                             | The note type a bundle is authored as.                                       |
| `ADVENTURE_CONTENT_FIELD` | `const ADVENTURE_CONTENT_FIELD`                                                           | —                                                             | Foundry's `Adventure.contentFields`, keyed by the document class each holds. |
| `CONTENTS_FIELD`          | `const CONTENTS_FIELD`                                                                    | —                                                             | The `data:` key a bundle lists its members under.                            |
| `stripAdventureKeys`      | `function stripAdventureKeys(value)`                                                      | `\*` The same shape with every `_key` removed.                | Strip the LevelDB keys from a document tree.                                 |
| `bareAddress`             | `function bareAddress(value)`                                                             | `string\|null` The bare address, or `null` for a blank entry. | An authored address with any wikilink brackets and label stripped.           |
| `bundleContents`          | `function bundleContents(fm)`                                                             | `string[]` The bare addresses.                                | The addresses a bundle note names, in the order it names them.               |
| `missingMemberVerdict`    | `function missingMemberVerdict(packSystem)`                                               | `"omit"\|"fail"` What to do about a member the sources lack.  | What a pass should do about a member its sources do not hold.                |
| `buildAdventure`          | `buildAdventure({ id, name, img, description, caption, folder, flags, stats, contents })` | `object` The Adventure document, keyed for the pack.          | Assemble one `Adventure` from a set of already-compiled documents.           |

### `engine.bundles`

Adventure pack compiler — `type: bundle` notes → Foundry `Adventure` documents. The specification and the vocabulary leave the type declared and uncompiled: authoring one said so, in as many words. This is the pass, and the two decisions it records are settled here.

| Export              | Signature                                | Returns                                       | Use it when                                                                                                                                                                                            |
| ------------------- | ---------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `loadBundleSources` | `function loadBundleSources(sourceDirs)` | `Map<string, object>` The compiled documents. | Load every compiled document a bundle may hold, keyed `<docType>/<id>`.                                                                                                                                |
| `Bundles`           | `class Bundles extends BasePackCompiler` | —                                             | not called directly — imported and driven by `engine/generate.mjs` as the pass a `type: bundle` note compiles through, assembling the `Adventure` from `loadBundleSources`' already-compiled documents |

### `engine.sceneLevels`

**Scene ↔ Level integrity** for a compiled compendium pack. A v14 Scene keeps its map image on an embedded `Level`, and a compiled pack stores the two in _separate_ LevelDB keys: the Scene at `!scenes!<id>` holding `levels` as an array of ids, and each Level at `!scenes.levels!<sceneId>.<levelId>`. Nothing in Foundry ties them together on read. If a Level record is missing, `EmbeddedCollectionField#expandEmbedded` merely warns

| Export                  | Signature                                                 | Returns                                                                                                                                    | Use it when                                                               |
| ----------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| `compendiumCliVersion`  | `function compendiumCliVersion()`                         | `string \| undefined` The resolved version, or `undefined` when the package cannot be read (a pruned install, an exports-restricted copy). | The version of `@foundryvtt/foundryvtt-cli` this build actually resolves. |
| `checkSceneLevels`      | `function checkSceneLevels(records, { cliVersion } = {})` | `string[]` One human-readable problem per violation, empty when the pack is sound.                                                         | Every way a compiled pack can ship a Scene that has lost its Level.       |
| `verifyPackSceneLevels` | `async function verifyPackSceneLevels(packDir)`           | `Promise<string[]>` The problems found, empty when the pack is sound.                                                                      | Read a compiled pack back off disk and check it.                          |

### `engine.generate`

Pack JSON generation — in-repo Markdown → per-entry JSON (build-only). Reads the authoritative content tree at the configured content root and compiles each pack's entries to per-entry JSON under its build directory (`build/packs-json/<pack>/` in this repository). The JSON is a disposable build intermediate consumed by `build:compiledb` (which turns it into the shipped LevelDB packs) — it is never committed.

| Export                        | Signature                                                                                      | Returns                                                                                                                                                              | Use it when                                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `systemCompilers`             | `function systemCompilers(passes)`                                                             | `Readonly<Record<string, Readonly<Record<string, Function>>>>` System id → document class → pass.                                                                    | The system-specific compilers, derived from the passes themselves.                                                  |
| `compilerFor`                 | `function compilerFor(docType, system?)`                                                       | `Function\|undefined` The compiler class, or `undefined` for a document type nothing here compiles — which {@link generatePack} reports rather than defaulting past. | The compiler class a pack of one document type and one system gets.                                                 |
| `emittedArtFor`               | `function emittedArtFor(type)`                                                                 | `{document: string\|null, art: readonly string[]}\|null` What the type compiles into and the art it carries there, or `null` where no claim can be made.             | The art fields a note of one content type reaches its document through, and the document it reaches.                |
| `packJsonDir`                 | `function packJsonDir(name, config?)`                                                          | `string` The pack's JSON directory.                                                                                                                                  | Root of the build-only JSON tree for one pack.                                                                      |
| `itemPackJsonDirs`            | `function itemPackJsonDirs(config?, system?)`                                                  | `string[]` Each Item pack's JSON directory.                                                                                                                          | The generated JSON of **every** configured Item pack — what the actors pass reads its predefined items from.        |
| `bundleSourceJsonDirs`        | `function bundleSourceJsonDirs(config?, system?)`                                              | `Record<string, string[]>` Each readable pack's JSON directory, by the Foundry document type it holds.                                                               | The compiled JSON a bundle may hold copies of, by document type.                                                    |
| `orderPassesByDependency`     | `function orderPassesByDependency(packs)`                                                      | `object[]` A new list, in compile order.                                                                                                                             | The passes to run, ordered so that each one follows the output it reads.                                            |
| `unsatisfiedPassDependencies` | `function unsatisfiedPassDependencies(running, config)`                                        | `string[]` One message per unsatisfiable dependency.                                                                                                                 | The dependencies this run cannot satisfy by ordering, because the pass that would produce them is not in it.        |
| `emptyPassErrors`             | `function emptyPassErrors(passes)`                                                             | `string[]` One message per pass that must not have been empty.                                                                                                       | The passes that compiled nothing when they were expected to compile something — a build failure, not a quiet no-op. |
| `generatePacksJson`           | `async generatePacksJson({ only, config, session, exceptionTracker, reportPreparation } = {})` | `{Promise<number>}` Total error count across the generated packs.                                                                                                    | Generate the build-only JSON for every pack (or one, when `only` is given).                                         |

### `engine.compendiums`

Compendium pack library — compile / unpack / clean LevelDB packs. Wraps `@foundryvtt/foundryvtt-cli` over the packs a consuming repository declares: - {@link compilePacks}: generates each pack's per-entry JSON from the `assets/content/` Markdown into `build/packs-json/<name>/` (via generate.mjs), then builds LevelDB from it; no committed JSON, no vault. - {@link unpackPacks}: extracts a compiled pack back to per-entry JSON, rebuilding folder paths. - {@link cleanPacks}: normalizes/strips extracted JSON.

| Export         | Signature                                                                                           | Returns | Use it when                                                                                                                          |
| -------------- | --------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `compilePacks` | `async compilePacks({ config, sourcePacks, stageDest, packName, session, reportPreparation } = {})` | —       | Generates each pack's per-entry JSON from `assets/content/` into `build/packs-json/<name>/`, then builds the LevelDB output from it. |
| `cleanPacks`   | `async cleanPacks({ config, packDest, packName, entryName } = {})`                                  | —       | Cleans and formats source JSON files, removing unnecessary permissions and flags and adding the proper spacing.                      |
| `unpackPacks`  | `async unpackPacks({ packs, config, stageDest, packDest, packName, entryName })`                    | —       | Extracts compiled LevelDB packs back to per-entry JSON, rebuilding the folder hierarchy as directories.                              |

### `engine.regionEvents`

The curated Foundry region-event vocabulary, as plain data. Deliberately **plain ESM** — no TypeScript, no `@src` aliases, no Foundry — for the same reason `../sohl/default-item-art.mjs` is: the map-note pack compiler runs under bare `node`, outside the bundler that resolves `@src` and strips types, and it must reject an authored region event that the runtime would silently drop. One list here is what keeps the build-time lint and the runtime bridge from drifting apart.

| Export                    | Signature                       | Returns | Use it when                                                                                                                                                                  |
| ------------------------- | ------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `REGION_EVENT_TO_TRIGGER` | `const REGION_EVENT_TO_TRIGGER` | —       | The curated Foundry region-event → SoHL trigger-name map.                                                                                                                    |
| `CURATED_REGION_EVENTS`   | `const CURATED_REGION_EVENTS`   | —       | The Foundry region-event names SoHL forwards (the keys of the map).                                                                                                          |
| `EXCLUDED_REGION_EVENTS`  | `const EXCLUDED_REGION_EVENTS`  | —       | Region events SoHL deliberately does **not** forward: the continuous (`tokenMove*`), view-dependent (`tokenAnimate*`) and lifecycle (`behavior*`, `regionBoundary`) streams. |

## `./sohl`

The SoHL-specific half of the toolchain: the knowledge of the Song of Heroic Lands data model that a generic content module must never receive. The item-type registry and its builders, the Item and Actor compilers, the default-art map, the affiliation standings, the weapon categories and the impact aspects live here — nothing in `@heroiclands/package-build/engine` exports any of it, so an adventure module that builds journals, macros and scenes never receives `buildWeaponGear`. A consuming repository hands its own registry to the engine as configuration (`itemBuilders` in `package-build.config.yaml`), which is how the engine composes one doc-carrying-type set without holding any package's data model.

Every module beneath `./sohl` is also reachable as its own entry point, e.g. `@heroiclands/package-build/sohl/being-info`.

```js
import { isBeing, GEAR_TYPE_TO_KEY } from "@heroiclands/package-build/sohl";

console.log(isBeing({ type: "being" }));
// -> true
console.log(GEAR_TYPE_TO_KEY.weapongear);
// -> "weapons"
```

### `sohl.itemBuilders`

The item-type registry: every content type that compiles into a Foundry Item, keyed to the builder that produces its `system` block. The registry's keys are generated from `item-fields.mjs`'s field declarations rather than written by hand, so the compilable-type whitelist and the builder table cannot drift apart the way they once could.

| Export          | Signature             | Returns | Use it when                                                                                                                                                                      |
| --------------- | --------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ITEM_BUILDERS` | `const ITEM_BUILDERS` | —       | reading every SoHL item type paired with its `system`-block builder, its default art, and its frontmatter fields — handed to the engine as `itemBuilders: sohl` in configuration |

### `sohl.documentSubtypes`

SoHL's note-type → document-subtype map: which Foundry document, and which subtype of it, a note of each content type compiles into. Every row is written out explicitly, identity rows included, so the note vocabulary and the document vocabulary stay two separately stated facts rather than one generating the other.

| Export                   | Signature                      | Returns | Use it when                                                                     |
| ------------------------ | ------------------------------ | ------- | ------------------------------------------------------------------------------- |
| `SOHL_DOCUMENT_SUBTYPES` | `const SOHL_DOCUMENT_SUBTYPES` | —       | looking up which Foundry document and subtype a SoHL content type compiles into |

### `sohl.items`

SoHL's Item pass — the parts of compiling a note into a SoHL Item that are facts about SoHL rather than about the note format: the note-type → document-subtype map, and the `commonSystem` fields (`shortcode`, `templatePriority`, `actionDefs`, `notes`, `docHtml`) every SoHL item carries regardless of type. Everything else lives in the engine's generic item compiler.

| Export  | Signature     | Returns | Use it when                                                                                              |
| ------- | ------------- | ------- | -------------------------------------------------------------------------------------------------------- |
| `Items` | `class Items` | —       | not called directly — this compiler class is imported and driven by `engine/generate.mjs` during a build |

### `sohl.actors`

SoHL's Actor pass — what a SoHL `being` document holds and nothing else: the body structure and its movement profiles, the attributes-and-items frontmatter that becomes embedded documents, the opening mastery level a skill is baked with, and the `system` block itself. The shared machinery (predefined-item catalogue, reference translation, embedding, anchored prose sections) lives in the engine's generic actor compiler.

| Export   | Signature      | Returns | Use it when                                                                                                                                    |
| -------- | -------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `Actors` | `class Actors` | —       | not called directly — imported and driven by `engine/generate.mjs`; must run after the items passes, since it reads their generated JSON trees |

### `sohl.infobox`

Which of SoHL's facts a note's summary panel carries, and how they group. Read off the same field declaration the compiler obeys, with a builder of its own only where a box is derived rather than read field by field.

| Export                    | Signature                               | Returns               | Use it when                                                                           |
| ------------------------- | --------------------------------------- | --------------------- | ------------------------------------------------------------------------------------- |
| `SOHL_INFOBOX`            | `const SOHL_INFOBOX`                    | —                     | reading SoHL's infobox declaration                                                    |
| `SOHL_INFOBOX_TITLE`      | `const SOHL_INFOBOX_TITLE`              | —                     | naming SoHL's box                                                                     |
| `SOHL_FIELD_PRESENTATION` | `const SOHL_FIELD_PRESENTATION`         | —                     | looking up what one of SoHL's fields is called, or why it carries no row              |
| `PROTECTION_FIELDS`       | `const PROTECTION_FIELDS`               | —                     | reading the declarations of the aspects armour is rated against, in the order shown   |
| `UNSTATED`                | `const UNSTATED`                        | —                     | naming what a strike mode shows where a value was not stated                          |
| `affiliationSections`     | `affiliationSections(fm, ctx)`          | `object[]`            | building an affiliation's box with skill documentation links                          |
| `armorSections`           | `armorSections(fm, ctx)`                | `object[]`            | building armour's box, protection included                                            |
| `beingSections`           | `beingSections(fm, { block, resolve })` | `object[]`            | building a being's attributes, skills, mystical abilities and equipment               |
| `decodeItem`              | `decodeItem(entry)`                     | `object \| undefined` | reading what one `sohl.items` entry names, whichever form it was written in           |
| `decodeNeutralItem`       | `decodeNeutralItem(entry, block)`       | `object \| undefined` | reading what one `data.items` entry names in a system, or that it names nothing there |
| `projectileSections`      | `projectileSections(fm, ctx)`           | `object[]`            | building a projectile's box, its impact composed into one row                         |
| `strikeModes`             | `strikeModes(declared)`                 | `[string, object][]`  | reading a weapon's strike modes, whichever of the two shapes were authored            |
| `weaponSections`          | `weaponSections(fm, ctx)`               | `object[]`            | building a weapon's box, strike modes included                                        |

### `sohl.kbPasses`

The `sohl` knowledgebase's own body pass: a rewrite driven by a TypeDoc symbol map only this package has, named from `site.passOptions` the same way an asset transform is named from configuration. The rewrite never fails a build — an unresolved `{@link}` degrades to a code span — but building the bundle from a misconfigured `symbolMap` fails loudly before any page renders.

| Export            | Signature                                 | Returns                                     | Use it when                                                                                                            |
| ----------------- | ----------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `resolveApiLinks` | `resolveApiLinks(body, symbols, apiBase)` | `string` — the body with every tag resolved | resolving inline TypeDoc `{@link}` / `{@linkcode}` / `{@linkplain}` tags in a markdown body against the API symbol map |
| `sohlKbPass`      | `sohlKbPass(options)`                     | `{beforeLinks: Function}`                   | building the `sohl` knowledgebase pass bundle the site renderer calls before wikilink resolution                       |

### Flat exports (not under a namespace)

| Export                  | Signature                     | Returns                           | Use it when                                                                                                                                                                        |
| ----------------------- | ----------------------------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DEFAULT_ITEM_ART`      | `const DEFAULT_ITEM_ART`      | —                                 | reading the full map of default item artwork keyed by SoHL Item document subtype — the single source both the compendium builder and the runtime `SohlItem.getDefaultArtwork` read |
| `defaultItemArt`        | `defaultItemArt(type)`        | `string` — the default image path | getting the default art path for a document subtype, throwing (fail-fast) rather than defaulting silently when the type is unknown                                                 |
| `AFFILIATION_STANDINGS` | `const AFFILIATION_STANDINGS` | —                                 | reading the closed set of stances an authored `relation` map may use between two affiliations                                                                                      |
| `WEAPON_CATEGORIES`     | `const WEAPON_CATEGORIES`     | —                                 | reading the closed set of weapon categories a weapon's `weaponCategory` and a combat maneuver's `weaponCategory` list may name                                                     |
| `IMPACT_ASPECTS`        | `const IMPACT_ASPECTS`        | —                                 | reading the closed set of impact aspects a combat maneuver's `aspects` list may name                                                                                               |
| `BEING_TYPE`            | `const BEING_TYPE`            | —                                 | identifying the note type `"being"`                                                                                                                                                |
| `GEAR_TYPE_TO_KEY`      | `const GEAR_TYPE_TO_KEY`      | —                                 | mapping each gear note type to its infobox group                                                                                                                                   |
| `isBeing`               | `isBeing(fm)`                 | `boolean`                         | checking whether a note's frontmatter describes a being                                                                                                                            |

### `sohl/combat-maneuver-shape`

The authored shape of a skill's `combatManeuvers` block and the check the skill's field declaration runs at build time. A system's own content build reads the same check to refuse an invalid block with a located finding, and its runtime schema states the shape as Foundry fields.

| Export                   | Signature                       | Returns             | Use it when                                                                                                            |
| ------------------------ | ------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `COMBAT_MANEUVER_SHAPE`  | `const COMBAT_MANEUVER_SHAPE`   | —                   | reading one maneuver's keys, each a leaf kind or a nested map of the same form                                         |
| `LEAF_KINDS`             | `const LEAF_KINDS`              | —                   | reading the value kinds a maneuver leaf may hold                                                                       |
| `REQUIRED_MANEUVER_KEYS` | `const REQUIRED_MANEUVER_KEYS`  | —                   | reading the keys every maneuver states                                                                                 |
| `combatManeuverFindings` | `combatManeuverFindings(value)` | `{path, message}[]` | listing every way an authored `combatManeuvers` value departs from its shape, each with its path relative to the value |

## `./hm3`

The HM3-specific half of the toolchain: the knowledge of the HârnMaster 3 data model that a generic content module must never receive. HM3's item-type registry and its builders, its note-type → document-subtype map, its two compilers and its default-art map live here; it imports nothing from `sohl/` and `sohl/` imports nothing from it — the only thing the two systems share is the engine between them. A repository shipping content for both names both registries (`itemBuilders: [sohl, hm3]`) and declares one pack per system per document type.

Every module beneath `./hm3` is also reachable as its own entry point, e.g. `@heroiclands/package-build/hm3/item-fields`.

```js
import { hm3DefaultItemArt, documentSubtypes } from "@heroiclands/package-build/hm3";

console.log(hm3DefaultItemArt("weapongear"));
// -> "hm3/assets/icons/sword.svg"
console.log(documentSubtypes.HM3_TYPE_KEY);
// -> "type"
```

### `hm3.itemBuilders`

The item-type registry: every content type that compiles into an HM3 Foundry Item, keyed to the builder that produces its `system` block, generated from `item-fields.mjs`'s declarations the same way `sohl.itemBuilders` is. A type both systems' registries declare throws rather than resolving unless the caller says which system is asking.

| Export              | Signature                 | Returns | Use it when                                                                                                     |
| ------------------- | ------------------------- | ------- | --------------------------------------------------------------------------------------------------------------- |
| `HM3_ITEM_BUILDERS` | `const HM3_ITEM_BUILDERS` | —       | reading every HM3 item type paired with its `system`-block builder, its default art, and its frontmatter fields |

### `hm3.itemFields`

The `hm3:` frontmatter vocabulary of every HM3 item type, keyed by **note** type. Deliberately shorter than SoHL's field table: where the content format's mapping tables state no destination for HM3, this file declares nothing rather than inventing a plausible one, since a guessed field compiles clean and is silently discarded by Foundry at load.

| Export            | Signature               | Returns | Use it when                                                                                 |
| ----------------- | ----------------------- | ------- | ------------------------------------------------------------------------------------------- |
| `HM3_ITEM_FIELDS` | `const HM3_ITEM_FIELDS` | —       | reading every HM3 item type's shared-source → `hm3.system` field mapping, in emission order |

### `hm3.documentSubtypes`

HM3's note-type → document-subtype map. Unlike SoHL's near-identity map, HM3's differs substantially: four rows are one-to-many (authored via `hm3.type`, never inferred), one renames outright, and five type names are shared with SoHL but back a different data model — so each system resolves through its own map and its own registry rather than matching by name.

| Export                  | Signature                     | Returns | Use it when                                                                                                                                                    |
| ----------------------- | ----------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HM3_TYPE_KEY`          | `const HM3_TYPE_KEY`          | —       | reading the frontmatter key (`hm3.type`) inside the `hm3:` block that resolves a one-to-many content type to its HM3 document subtype                          |
| `HM3_DOCUMENT_SUBTYPES` | `const HM3_DOCUMENT_SUBTYPES` | —       | looking up which Foundry document and subtype a content type compiles into under HM3; an unmapped standard item note with an HM3 block must name a native type |

### `hm3.infobox`

Which of HM3's facts a note's summary panel carries, read off the same field list the item builders obey.

| Export                   | Signature                      | Returns | Use it when                                   |
| ------------------------ | ------------------------------ | ------- | --------------------------------------------- |
| `HM3_INFOBOX`            | `const HM3_INFOBOX`            | —       | reading HM3's infobox declaration             |
| `HM3_INFOBOX_TITLE`      | `const HM3_INFOBOX_TITLE`      | —       | naming HM3's box                              |
| `HM3_FIELD_PRESENTATION` | `const HM3_FIELD_PRESENTATION` | —       | looking up what one of HM3's fields is called |

### `hm3.items`

HM3's Item pass — the parts of compiling a note into an HM3 Item that are facts about HM3: the `description` key rendered from a note's `{#appearance}` section (the one HM3 Item field with nowhere else to put it), and the `flags.hm3.templatePriority` and `flags.hm3.shortcode` flags HM3's data model has no fields for. The shortcode is the handle a being's `model:` resolves against. There is no HM3 equivalent of SoHL's `docHtml` — the prose still compiles into its JournalEntry, it just isn't addressed from the item.

| Export     | Signature        | Returns | Use it when                                                        |
| ---------- | ---------------- | ------- | ------------------------------------------------------------------ |
| `Hm3Items` | `class Hm3Items` | —       | not called directly — imported and driven by `engine/generate.mjs` |

### `hm3.actors`

HM3's Actor pass — what an HM3 `character` or `creature` holds. A being note authors which HM3 subtype it becomes via `hm3.type` (never defaulted), and only four of the content format's `being` mapping-table rows have an HM3 destination (`portrait`, `species`, `gender`, `occupation`, `templatePriority`) plus the two anchored prose sections (`{#appearance}` → `description`, `{#dossier}` → `biography`); `gender` and `occupation` are written only on a `character`.

| Export             | Signature                | Returns | Use it when                                                                   |
| ------------------ | ------------------------ | ------- | ----------------------------------------------------------------------------- |
| `Hm3Actors`        | `class Hm3Actors`        | —       | not called directly — imported and driven by `engine/generate.mjs`            |
| `ACTOR_FIELDS`     | `const ACTOR_FIELDS`     | —       | reading the fields native to every HM3 actor subtype                          |
| `CHARACTER_FIELDS` | `const CHARACTER_FIELDS` | —       | reading the fields `hm3.actors` declares on `character` and not on `creature` |

### `hm3.templatePriority`

Where HM3 records the template priority — one statement (`data.templatePriority`), read through the shared field resolver by both of this system's passes so they cannot disagree about it, and written into `flags` because HM3's data model declares no field for it.

| Export          | Signature                  | Returns                      | Use it when                                                                                                                    |
| --------------- | -------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `templateFlags` | `templateFlags(fm, block)` | `object` — the flags to emit | computing a document's `flags` object: whatever the note authors, plus HM3's template-priority flag when the note declares one |

### Flat exports (not under a namespace)

| Export                 | Signature                    | Returns                           | Use it when                                                                                              |
| ---------------------- | ---------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `HM3_DEFAULT_ITEM_ART` | `const HM3_DEFAULT_ITEM_ART` | —                                 | reading the full map of default item artwork keyed by **note** type (not document subtype) for HM3 items |
| `hm3DefaultItemArt`    | `hm3DefaultItemArt(type)`    | `string` — the default image path | getting the default art path for an HM3 item's note type, throwing when the type is unknown              |

### `engine.sitePage`

One content page, from its note to its body HTML. The site build renders every
page through these functions, and [`./note-page`](#note-page) renders a single
note through the same ones. Nothing here reads a file.

| Export                      | Signature                                                                                                                                                         | Returns                                            | Use it when                                                                                  |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `parseNote`                 | `parseNote(source, file, ctx)`                                                                                                                                    | `{fm, body, bodyLine} \| null`                     | reading a note's frontmatter and body from its text, addresses decoded                       |
| `contentPage`               | `contentPage(note, ctx)`                                                                                                                                          | `{page?, fmLinks, addressFinding?} \| null`        | deciding whether a note publishes a page, and building it                                    |
| `inlineDrawingFigure`       | `inlineDrawingFigure(svg, alt)`                                                                                                                                   | `string`                                           | the one HTML block the website sets an inline drawing in, with no blank line to end it early |
| `pageFrontmatter`           | `pageFrontmatter(page, { decorate, webSrc, artSrc })`                                                                                                             | `object`                                           | the frontmatter a page publishes with                                                        |
| `pageTitle`                 | `pageTitle(page)`                                                                                                                                                 | `string`                                           | the title a page publishes under                                                             |
| `resolveArtFields`          | `resolveArtFields(data, webSrc, artSrc)`                                                                                                                          | `void`                                             | rewriting a page's artwork addresses into the URLs the website serves                        |
| `isPlainObject`             | `isPlainObject(value)`                                                                                                                                            | `boolean`                                          | asking whether a value is a mapping a field may be read from                                 |
| `renderSitePage`            | `renderSitePage(page, { index, foreign, pass, decorate, sqlTables, config, artIndex, figuresByAddress, events, eventWarnings, exceptionTracker, drawing, runs })` | `{markdown, figures, data, resolved, …Errors}`     | expanding one page with the passes the site writer uses                                      |
| `resolveSitePass`           | `resolveSitePass(name, options)`                                                                                                                                  | `{beforeLinks?: Function}`                         | resolving `site.pass` to its bundle                                                          |
| `sitePageDecorator`         | `sitePageDecorator(config, index)`                                                                                                                                | `Function`                                         | adding the site's infobox and being metadata to a page's frontmatter                         |
| `siteBodyRenderer`          | `siteBodyRenderer(config)`                                                                                                                                        | `(markdown, {runs, figures}) => string`            | rendering an expanded page body to the HTML the site writer receives                         |
| `pageDiagnostics`           | `pageDiagnostics(result, rawOf)`                                                                                                                                  | `Array<{file, line?, column?, severity, message}>` | turning a page render's findings into located diagnostics                                    |
| `frontmatterLinkDiagnostic` | `frontmatterLinkDiagnostic(finding)`                                                                                                                              | `{file, severity, message}`                        | reporting a wikilink authored in frontmatter                                                 |
| `addressDiagnostic`         | `addressDiagnostic(finding)`                                                                                                                                      | `{file, severity, message}`                        | reporting a note whose page has no address                                                   |

`renderSitePage` takes `drawing`, a function from the file name a generated
**From here** section names to that drawing's SVG text, and sets the drawing
inline when it answers. The site build answers with the maps it drew.

## `./note-page`

One note, rendered to the body HTML its site page carries, for a preview that
reads like the published page: links as their labels and unresolved ones
marked, `.name` spans in bold, query fences evaluated into tables, inline verse
broken onto its lines and the generated sections a page carries.

```js
import { renderNoteFile } from "@heroiclands/package-build/note-page";

const { html, styles, findings, cache } = await renderNoteFile("assets/content/Lore/Tides.md", {
  root: "/path/to/repository",
});
```

| Export           | Signature                                                         | Returns                                      | Use it when                                                   |
| ---------------- | ----------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------- |
| `renderNoteFile` | `async renderNoteFile(file, { root, cache, prepareTables } = {})` | `Promise<{ html, styles, findings, cache }>` | rendering a saved note of a repository as its site page shows |

`path` is the note, relative to `root` or absolute; `root` is the repository
or any directory inside it, the working directory by default. The note is read
from disk, so what is rendered is what is saved. `renderNoteFile` loads the
repository's `package-build.config.yaml` and its dependencies' fetched indexes,
derives the content tree's index records as every build does, answers the
note's own queries and generated sections over them as `package-build site
build` does, and renders the note through the site build's own page render.
The repository's configuration answers every read of the configuration made
during the call, wherever the caller stands. Nothing has to be built first: no
content index and no site.

The page resolves against the notes it links as their own pages emit them.
The note is rendered once to learn which of the package's pages it looks up,
and those notes' query answers and generated sections are prepared beside its
own, so a link to a generated section such as `#fromhere` resolves, and a
cross-note `{ref}` finds the target's figures, numbered as its page numbers
them. A place's **From here** drawing is drawn for that place alone, in a
scratch directory under the system's temporary directory that is removed once
the drawing is read, and set inline as the site sets it.

**The cache.** The records and the note's answers are kept in
`build/cache/note-page/` under the repository root, and reused while every
input they were derived from is unchanged. Nothing is reused otherwise: each
stored answer is keyed by a hash of its inputs, which are

- package-build's version and the bytes of its own modules, the Node.js
  version and the DuckDB version;
- the configuration file's bytes and the resolved configuration;
- the bytes of every fetched dependency index, and the fonts' directory,
  version and manifest: the zip pinned under
  [`fonts`](configuration.md#fonts), extracted to a directory named for its
  digest;
- every note's path and the hash of its text, the package's asset records,
  and fingerprints of the configured private master inputs.

The dependencies' indexes and the configuration are read between two
readings of those inputs, which are read again after the records are derived
and around preparing any query answers the store lacks. When any reading
differs, something changed while it was read: nothing is stored, and the whole
render is done again from the start, the configuration resolved and the note's
place in the tree checked afresh, so a retry answers as a fresh call would and
a store always holds what was derived from the bytes its key names. After
three such attempts the call throws. The cache holds two stores, each
replaced whole by renaming a complete file over it. `notes.v8` keeps each note's parse, keyed by its text, and the
records derived from that note alone, keyed also by what the tree gives every
note: the setting date and calendars, the addresses the notes declare and the
asset records. `tree.v8` keeps the whole tree's records, keyed by every input,
and beside them the query answers of each note a render has needed. So a second render of an
unchanged tree reads the records and the answers; a changed note re-derives
its own records and re-runs the passes that read the whole tree; a changed
address, calendar, asset, dependency index, configuration or toolchain
re-derives every note. A store that cannot be read, that was written for
other inputs, or that holds an entry of the wrong shape, down to each table
result, inline answer, page-list result and parse inside it, is derived again
and overwritten. Deleting the directory loses
only time. `cache: false` derives everything and reads and writes nothing.
`prepareTables` prepares the query answers, `prepareTreeSqlTables` from
`engine/sql-tables.mjs` by default; a host may wrap it to time or observe the
preparation.

`html` is the body before the site writer minifies it and before it unlinks
links to pages its homepage cannot reach. Set it in
`<div class="single-content"><div class="single-body">…</div></div>` with
`styles`, the CSS the site theme applies to a page body, to show it as the page
does. `styles` carries the theme's reset, body typography and ordinary link
rules scoped to `.single-content`, so the body reads as the page does whatever
the host's own styles, and sets the root font size on `:root`, since the
theme measures its lengths in `rem`. Each finding is `{ file, line?, column?, severity, message }` and prints
through `formatDiagnostic` as `file:line:column: severity: message`. `cache`
says what the cache answered: `tree` is `"hit"` when the tree's records were
reused whole, `"miss"` when they were derived, and `"off"` without the cache;
`notes` counts the notes whose own records were derived again; `tables` is
`"hit"` when the answers of the note and of every note it links were all
reused, `"miss"` when any was prepared, and `"off"` without the cache.

It throws when there is no configuration at or above `root`; when the file is
not a note of the content tree (outside `paths.content`, in a skipped
directory, or not Markdown); when a dependency's index has not been fetched or
cannot be read, naming `package-build deps fetch`; when a note of the tree
cannot be indexed, as the content-index build reports it; and when the
configuration, fonts or dependency indexes keep changing while they are read,
three times over. A finding in the
rendered note itself is returned in `findings`, never thrown.

`prepareTreeSqlTables(contentBase, { only })`, with one note's file or a
collection of them, answers those notes' directives and generated sections and
no other note's; its queries still read the whole corpus, so each note's
results equal its results in a preparation of the whole tree.

## `./preview`

Import the buffer-only renderer directly without loading the build pipeline:

```js
import { renderPreview, previewStyles } from "@heroiclands/package-build/preview";

const { html, findings } = renderPreview(currentBufferText, { dark: true });
const css = previewStyles();
```

| Export                   | Signature                                                               | Returns                               | Use it when                                                            |
| ------------------------ | ----------------------------------------------------------------------- | ------------------------------------- | ---------------------------------------------------------------------- |
| `renderPreview`          | `renderPreview(text, { dark, infobox, file, currentDate, index } = {})` | `{ ok, html, frontmatter, findings }` | Rendering one Markdown buffer without configuration or an index.       |
| `previewStyles`          | `previewStyles()`                                                       | CSS string                            | Installing both scoped palettes in an editor or external host.         |
| `readPreviewCurrentDate` | `async readPreviewCurrentDate(root)`                                    | `Promise<string>`                     | Opting into the nearest project's validated root current-date setting. |
| `PREVIEW_HELPERS`        | Constant                                                                | Helper dependency policy              | Checking coverage for every registered expression helper.              |

These are the same exports as [`engine.sitePreview`](#enginesitepreview), with
the same explicit palette, local infobox, source-preservation and diagnostics
contract. See [Source preview](source-preview.md) for the standalone command and
Gitea installation.

## `./content-config`

The per-repository configuration contract: what `package-build.config.yaml` (or an `.mjs` config calling `defineConfig` directly) must satisfy. `defineConfig` validates and normalizes the whole thing, returning a deeply frozen copy, and performs no I/O — `engine.packConfig` is what locates and reads a repository's file, deriving the three fields absent from authored YAML (`rootDir`, `stats.systemVersion`, the resolved `itemBuilders` table). See `docs/configuration.md` for the full key-by-key reference; this section covers the module's own exported shape.

```js
import { defineConfig, PACKAGE_KINDS } from "@heroiclands/package-build/content-config";

const config = defineConfig({
  rootDir: import.meta.dirname,
  contentPackage: "example",
  foundryPackage: "example",
  packageKind: PACKAGE_KINDS[0], // "systems"
  stats: { lastModifiedBy: "examplebuilder00" },
  packs: [{ name: "items", type: "Item" }],
  compatibility: { minimum: "14.359" },
});
```

| Export                          | Signature                                                    | Returns                                                    | Use it when                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `defineConfig`                  | `defineConfig(config)`                                       | `ContentBuildConfig` — the frozen, defaulted configuration | validating and normalizing a content configuration; every configuration reaches this function whether authored as YAML or as `.mjs`                                                                                                                                                                                                                 |
| `PACKAGE_KINDS`                 | `const PACKAGE_KINDS`                                        | —                                                          | reading the three kinds of Foundry package a content module can be built into — `systems`, `modules`, and `documentation`, the kind that compiles no Foundry document at all (also the Foundry install directory name for the first two)                                                                                                            |
| `DOCUMENTATION_KIND`            | `const DOCUMENTATION_KIND`                                   | —                                                          | naming the `packageKind` value that compiles no Foundry documents, spelled once so the validator, the CLI and the compile passes cannot disagree about what it means                                                                                                                                                                                |
| `AUTHOR_ROLES`                  | `const AUTHOR_ROLES`                                         | `readonly string[]`                                        | reading the closed list an `authors` entry's `role` is drawn from — the configuration check refuses any other value                                                                                                                                                                                                                                 |
| `RELATIONSHIP_KEYS`             | `const RELATIONSHIP_KEYS`                                    | `readonly string[]`                                        | reading every key a declared relationship may carry — the configuration check refuses anything else, and the manifest writer drops the ones Foundry's own schema does not name                                                                                                                                                                      |
| `compilesFoundryDocuments`      | `compilesFoundryDocuments(config)`                           | `boolean`                                                  | checking whether a resolved configuration compiles Foundry documents at all — false only for a `documentation` package                                                                                                                                                                                                                              |
| `PACK_DOCUMENT_TYPES`           | `const PACK_DOCUMENT_TYPES`                                  | —                                                          | reading the Foundry document types this toolchain is able to compile a compendium pack of                                                                                                                                                                                                                                                           |
| `DEFAULT_PATHS`                 | `const DEFAULT_PATHS`                                        | —                                                          | reading the conventional directory layout a build reads from and writes to, relative to `rootDir`                                                                                                                                                                                                                                                   |
| `DEFAULT_ADDRESS_SCHEME`        | `const DEFAULT_ADDRESS_SCHEME`                               | —                                                          | reading an unconfigured repository's address-scheme defaults (`prefix`, where the content tree mounts inside the package)                                                                                                                                                                                                                           |
| `DEFAULT_ROMANDON_FACE`         | `const DEFAULT_ROMANDON_FACE`                                | `string`                                                   | reading the family `romandon.face` takes when a package names none                                                                                                                                                                                                                                                                                  |
| `DERIVED_SYSTEM_VERSION`        | `const DERIVED_SYSTEM_VERSION`                               | —                                                          | the loader-only symbol key `defineConfig` uses internally to receive a resolved system version; not something a configuration author writes                                                                                                                                                                                                         |
| `publishesContentPages`         | `publishesContentPages(config)`                              | `boolean`                                                  | checking whether the authored content tree contains notes beyond its homepage, shared by site, PDF, index, and Foundry address emission                                                                                                                                                                                                             |
| `siteBase`                      | `siteBase(config)`                                           | `string`                                                   | reading the path a package's site is served at — `site.base` where the configuration states one, `/<contentPackage>/` otherwise                                                                                                                                                                                                                     |
| `siteBuildConfig`               | `siteBuildConfig(config, { root, baseUrl, assets } = {})`    | `ContentBuildConfig`                                       | selecting internal www by default, explicit root-derived CDN over configured assets, and low-level baseUrl/assets over derived values; exposes effective homepage/site.base/site.assets without changing authored configuration; the caller first validates the authored homepage with `checkHomepage`; the CLI uses it before index/body preflight |
| `normalizeDiagnosticGuards`     | `normalizeDiagnosticGuards(value)`                           | `Readonly<Record<string, {code, description}[]>>`          | validating a `guards` section on its own, as `defineConfig` does                                                                                                                                                                                                                                                                                    |
| `normalizeDiagnosticExceptions` | `normalizeDiagnosticExceptions(value, guards?, population?)` | `readonly {rule, address, reason}[]`                       | validating an `exceptions` section on its own against package-build's rules and the rules `guards` declares, refusing a `settlement.urban-share` exception when `population.mode` is `complete`                                                                                                                                                     |

## `./config`

The per-repository **packaging** configuration is the `packageBuild:` section of `package-build.config.yaml`. The content configuration loader reads the same file, so `packageKind` and `foundryPackage` are declared once. The content and packaging validators each check their own keys.

```js
// Run from a consuming repository's root, where package-build.config.yaml lives.
import { loadPackageBuildConfig } from "@heroiclands/package-build/config";

const config = loadPackageBuildConfig();
console.log(config.stageDir);
```

| Export                      | Signature                                        | Returns                        | Use it when                                                                                                                                                                       |
| --------------------------- | ------------------------------------------------ | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DERIVED_MANIFEST_KEYS`     | `const DERIVED_MANIFEST_KEYS`                    | —                              | reading which manifest keys a repository may not declare because the build derives them (declaring one is an error naming the key)                                                |
| `resolvePackageBuildConfig` | `resolvePackageBuildConfig(shared)`              | `Readonly<PackageBuildConfig>` | validating the `packageBuild:` section from an already-loaded shared configuration — the pure half, usable without touching disk                                                  |
| `loadPackageBuildConfig`    | `loadPackageBuildConfig()`                       | `Readonly<PackageBuildConfig>` | reading and validating the repository's resolved package-build configuration from disk, read fresh on each call rather than cached at import                                      |
| `checkHomepage`             | `checkHomepage(homepage, contentPackage, base?)` | `void`                         | validating a resolved `homepage` against `contentPackage` — called by `package-build site build` before the site settings are composed, not by `resolvePackageBuildConfig` itself |
| `fail`                      | `fail(where, problem, rule?)`                    | `never`                        | rejecting a configured value from a sibling module, naming the dotted key path it was written under, so the loader can resolve it to a line and column                            |

## `./prettier`

The shared Prettier configuration, published as a Prettier config module so an editor's format-on-save agrees with `package-build format`, which already applies these rules without a consumer declaring anything.

```js
// prettier.config.mjs
export { default } from "@heroiclands/package-build/prettier";
```

| Export    | Signature                        | Returns                                  | Use it when                                                                                      |
| --------- | -------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `default` | `export default PRETTIER_CONFIG` | The shared Prettier configuration object | re-exporting it as a consumer's own `prettier.config.mjs`, so an editor and the lint chain agree |

## `./markdownlint`

The shared markdownlint rules, as a `.markdownlint-cli2.mjs` options module, applied without a consumer declaring anything by `package-build markdown`. Exists for an editor's markdownlint extension, and for a consumer that wants to extend rather than replace the set.

```js
// .markdownlint-cli2.mjs
import shared from "@heroiclands/package-build/markdownlint";
export default { ...shared, config: { ...shared.config, MD013: true } };
```

| Export    | Signature                                                    | Returns                                | Use it when                                                                                                                                                    |
| --------- | ------------------------------------------------------------ | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default` | `export default { config, globs, ignores, gitignore: true }` | The shared markdownlint options object | spreading it into a consumer's own options module to extend rather than replace the shared rules; `config` is frozen, so it must be spread rather than mutated |

## `./bundle`

The code bundle, and the one way a manifest can disagree with it. Which manifest key an entry is declared under decides how the browser parses the file — an ES module, where every top-level declaration is scoped to the module, or a classic script, where those same declarations become global lexical bindings that can collide with a non-configurable `window` property and throw a parse-time `SyntaxError`. The check compares what the manifest declares against what the bundle actually is, rather than checking the manifest key in isolation. Every rule here is a pure function over source text; reading the built files is the caller's job.

```js
import { globalDeclarations } from "@heroiclands/package-build/bundle";

console.log(globalDeclarations("const chrome = 1;").map((d) => d.name));
// -> ["chrome"]
```

| Export               | Signature                                                       | Returns                                                                                                                         | Use it when                                                                                          |
| -------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `declaredGlobals`    | `declaredGlobals(node)`                                         | `string[]` — declared identifier names, empty when the statement declares none                                                  | inspecting one top-level `Program.body` entry for what it would declare in global scope              |
| `entryDeclaration`   | `entryDeclaration(manifest, entry)`                             | `"esmodules"\|"scripts"\|"both"\|"neither"`                                                                                     | finding out how a parsed manifest declares a given entry file                                        |
| `globalDeclarations` | `globalDeclarations(source)`                                    | `Array<{name: string, line: number, kind: string}>`                                                                             | listing every top-level declaration a bundle's source text would create under a classic-script parse |
| `checkBundleLoading` | `checkBundleLoading({ manifest, source, entry, manifestName })` | `{findings: Array<{line?: number, severity: "error", message: string}>, declaredAs: "esmodules"\|"scripts"\|"both"\|"neither"}` | verifying a manifest and its bundle agree — the findings are empty when they do                      |

## `./container`

Running a built package inside a Foundry VTT container. `package-build deploy <stage>` installs a staged package into `FOUNDRYVTT_<STAGE>_DATA`; this module bind-mounts that same directory at `/data` in the community `felddy/foundryvtt` image and serves it, so running Foundry against what was just deployed is the next step from one variable. Licensing, provisioning and the Foundry build itself are left to the image and to environment passthrough — every `FOUNDRY_*` and `CONTAINER_*` variable is passed through — rather than being reimplemented here. The resolution rules (`resolve*`) are pure functions over data; the functions that talk to `docker` or the filesystem are named for it.

```js
import { containerName, dataEnvVar } from "@heroiclands/package-build/container";

console.log(containerName("sohl", "dev"));
// -> "sohl-foundry-dev"
console.log(dataEnvVar("dev"));
// -> "FOUNDRYVTT_DEV_DATA"
```

| Export                     | Signature                                                                                                                      | Returns                        | Use it when                                                                                                                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DEFAULT_STAGE_PORTS`      | `const DEFAULT_STAGE_PORTS`                                                                                                    | —                              | reading the host port each conventional stage (`dev`/`qa`/`prod`/`test`) publishes by default, chosen so all four can run at once                                                           |
| `CONTAINER_PORT`           | `const CONTAINER_PORT`                                                                                                         | —                              | the fixed port Foundry listens on inside the container                                                                                                                                      |
| `CACHE_MOUNT`              | `const CACHE_MOUNT`                                                                                                            | —                              | the path a host-provided download cache is mounted at inside the container                                                                                                                  |
| `CONTAINER_ACTIONS`        | `const CONTAINER_ACTIONS`                                                                                                      | —                              | the closed set of actions `package-build container` accepts                                                                                                                                 |
| `dataEnvVar`               | `dataEnvVar(stage)`                                                                                                            | `string`                       | deriving the environment variable that names a stage's Foundry data root, without hand-tabulating one per stage                                                                             |
| `containerName`            | `containerName(packageId, stage, base?)`                                                                                       | `string`                       | computing the stable container name a stage runs under, so a signed Foundry licence (bound to the hostname) survives a recreate; pass `base` to share one container/licence across packages |
| `resolveStagePort`         | `resolveStagePort(stage, { env, stages } = {})`                                                                                | `number`                       | resolving the host port for a stage, honoring `FOUNDRYVTT_<STAGE>_PORT` over a declared or conventional default                                                                             |
| `resolveFoundryVersion`    | `resolveFoundryVersion(stage, { env, stages, compatibilityMinimum, e2eStage } = {})`                                           | `string\|null`                 | pinning the exact Foundry build a stage runs, deriving the end-to-end stage's pin from the package's own `compatibility.minimum` so the floor is actually exercised                         |
| `resolveImage`             | `resolveImage({ env, image, version, compatibilityMinimum } = {})`                                                             | `string`                       | resolving the `felddy/foundryvtt` image reference a run uses — the pinned build's own tag when a build is pinned                                                                            |
| `resolveWorld`             | `resolveWorld(stage, { env, stages } = {})`                                                                                    | `string\|null`                 | resolving which world a stage auto-launches — `""` declares "never auto-launch", distinct from `null` (leave `FOUNDRY_WORLD` alone)                                                         |
| `resolveLicenseKey`        | `resolveLicenseKey(stage, env?)`                                                                                               | `string\|null`                 | finding a stage's dedicated Foundry licence key, since Foundry is single-seat and two stages running at once need two keys                                                                  |
| `resolveDataRoot`          | `resolveDataRoot(stage, { env } = {})`                                                                                         | `string`                       | resolving the local Foundry data root path for a stage, checked for what a bind mount needs                                                                                                 |
| `passthroughEnv`           | `passthroughEnv(env?)`                                                                                                         | `[string, string][]`           | collecting the image's own `FOUNDRY_*`/`CONTAINER_*` environment pairs to pass through (deliberately excludes `CONTAINER_CACHE`, which `dockerRunArgs` sets itself)                         |
| `needsFoundryAccount`      | `needsFoundryAccount({ cacheDir, dataRoot, version, licenseKey, fileExists })`                                                 | `boolean`                      | deciding whether the image needs `FOUNDRY_USERNAME`/`FOUNDRY_PASSWORD`: only when the pinned build's archive is not cached, or the licence must come from the account                       |
| `dockerRunArgs`            | `dockerRunArgs({ name, image, port, dataRoot, env, cacheDir, version, world, licenseKey, account, network, awsConfig, user })` | `string[]`                     | building the full `docker run` argument vector for a stage's container; `account: false` withholds the foundryvtt.com account                                                               |
| `runDocker`                | `runDocker(args)`                                                                                                              | `number`                       | running the `docker` CLI with inherited stdio and getting back its exit status                                                                                                              |
| `captureDocker`            | `captureDocker(args)`                                                                                                          | `string`                       | running `docker` and capturing trimmed stdout, tolerating failure (returns `""`)                                                                                                            |
| `dataRootScriptArgs`       | `dataRootScriptArgs({ image, dataRoot, script, args, user })`                                                                  | `string[]`                     | building the `docker run` vector for a throwaway container that runs a shell script against a stage's data root, mounted at `/data`                                                         |
| `runDataRootScript`        | `runDataRootScript(opts)`                                                                                                      | `string`                       | running that script and getting its stdout, throwing on a non-zero exit; the way to remove or hand over files that the Foundry container's user owns                                        |
| `containerTreeRemover`     | `containerTreeRemover({ container, runScript })`                                                                               | `(tree, { dataRoot }) => void` | removing a tree beneath a stage's data root that the Foundry container's user owns, as root in a throwaway container; the remover `package-build deploy` passes to `deployStage`            |
| `containerRemovalCommand`  | `containerRemovalCommand({ image, dataRoot, tree })`                                                                           | `string`                       | writing out the `docker run` command that removes such a tree, for a person to paste                                                                                                        |
| `containerExists`          | `containerExists(name, runningOnly?)`                                                                                          | `boolean`                      | checking whether a container with exactly this name exists (optionally, only counting a running one)                                                                                        |
| `runningFoundryContainers` | `runningFoundryContainers(except?)`                                                                                            | `string[]`                     | listing HeroicLands-convention Foundry containers currently running, to warn about a licence clash before a run starts                                                                      |
| `clearStaleLock`           | `clearStaleLock(dataRoot, log?)`                                                                                               | —                              | removing a data-root lock left behind by a container that did not shut down cleanly; only safe to call while the container is stopped                                                       |
| `S3_IMAGE`                 | `const S3_IMAGE`                                                                                                               | `string`                       | reading the S3 server's image                                                                                                                                                               |
| `S3_ALIAS`                 | `const S3_ALIAS`                                                                                                               | `string`                       | reading the name the S3 server answers to on the network                                                                                                                                    |
| `S3_PORT`                  | `const S3_PORT`                                                                                                                | `number`                       | reading the port the S3 server publishes                                                                                                                                                    |
| `S3_BUCKET`                | `const S3_BUCKET`                                                                                                              | `string`                       | reading the bucket the S3 server is created with                                                                                                                                            |
| `S3_IDENTITIES_FILE`       | `const S3_IDENTITIES_FILE`                                                                                                     | `string`                       | reading the repository-relative SeaweedFS identities file the S3 opt-in takes                                                                                                               |
| `S3_AWS_CONFIG_FILE`       | `const S3_AWS_CONFIG_FILE`                                                                                                     | `string`                       | reading the repository-relative Foundry `awsConfig` the S3 opt-in takes                                                                                                                     |
| `s3Requested`              | `s3Requested(env?)`                                                                                                            | `boolean`                      | asking whether `FOUNDRYVTT_CONTAINER_S3` opts in                                                                                                                                            |
| `resolveS3`                | `resolveS3({ name, rootDir, env })`                                                                                            | `S3Plan\|null`                 | planning the network, server and files of the S3 opt-in; `null` when off                                                                                                                    |
| `s3RunArgs`                | `s3RunArgs(plan)`                                                                                                              | `string[]`                     | building the S3 server's `docker run` vector                                                                                                                                                |
| `s3ShellArgs`              | `s3ShellArgs(plan, command)`                                                                                                   | `string[]`                     | building the `docker exec` vector running one `weed shell` command                                                                                                                          |
| `ensureS3`                 | `ensureS3({ plan, dataRoot, log, run, capture, sleep, attempts })`                                                             | `void`                         | starting the network, server and bucket and copying the `awsConfig` into the data root                                                                                                      |
| `removeS3`                 | `removeS3(plan, run?, capture?)`                                                                                               | `void`                         | removing the S3 server and its network                                                                                                                                                      |
| `resolveContainer`         | `resolveContainer({ stage, config, env })`                                                                                     | `ResolvedContainer`            | resolving all of a stage's container settings in one call, from the package-build configuration                                                                                             |
| `startContainer`           | `startContainer(container, { dataRoot, env, log })`                                                                            | `number`                       | starting a stage's container, creating it first if it does not exist                                                                                                                        |
| `removeContainer`          | `removeContainer(name, log?)`                                                                                                  | —                              | stopping and removing a container, tolerating "not running" and "no such container"                                                                                                         |
| `containerAction`          | `containerAction({ action, stage, config, env, log })`                                                                         | `number`                       | performing one `CONTAINER_ACTIONS` action for a stage end to end                                                                                                                            |

`ensureS3` requires readable regular configuration files. Reuse requires an
inspectable identities bind pointing to the current file; an incompatible bind
throws with a scoped recovery command and leaves the server and bucket data
intact. Both new and reused servers must answer their S3 HTTP health endpoint
before the bucket is ensured.

## `./coverage`

Whether the localization keys a package **references** and the keys it **declares** are the same set. A referenced-but-undeclared key is an error — it renders as its raw key string to a player; a declared-but-unreferenced key is advisory only, since no scan can see every way a key might be reached. Generic Foundry reference shapes (`{localize}`, `game.i18n.localize`, `LOCALIZATION_PREFIXES`, template literals) are read here directly; a repository that mints keys by its own convention contributes a named module through configuration. Everything exported is pure — source text in, references or findings out.

```js
import { keyRootsOf } from "@heroiclands/package-build/coverage";

console.log(keyRootsOf(["SOHL.Item.Name", "SOHL.Actor.Name"]));
// -> ["SOHL"]
```

| Export                      | Signature                                                      | Returns                                                                         | Use it when                                                                                                                       |
| --------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `keyRootsOf`                | `keyRootsOf(keys)`                                             | `string[]`                                                                      | deriving the distinct first segments a set of declared localization keys uses, instead of configuring roots by hand               |
| `collectScriptReferences`   | `collectScriptReferences(source, { file, roots })`             | `ReferenceSet`                                                                  | reading every localization reference out of a script's AST (so a key named only in a JSDoc `@example` is not counted)             |
| `collectTemplateReferences` | `collectTemplateReferences(source, { file, roots })`           | `ReferenceSet`                                                                  | reading every localization reference out of a Handlebars template by text scan                                                    |
| `mergeReferences`           | `mergeReferences(sets)`                                        | `ReferenceSet`                                                                  | combining multiple files' reference sets into one before comparing against declared keys                                          |
| `analyzeCoverage`           | `analyzeCoverage({ langSource, langFile, references, roots })` | `{findings: CoverageFinding[], unreferenced: CoverageFinding[], stats: object}` | comparing what a package declares against what it references, separating must-fix findings from merely-advisory unreferenced keys |

## `./deploy`

Deploying a staged package into a Foundry data directory, always via a staged, atomic swap rather than a write in place — because a running Foundry holds its LevelDB compendium packs open, and replacing pack files underneath a live server corrupts them. The build lands in a sibling `…-staging-<pid>` directory and is moved into place. Two transports are chosen from the destination string itself: a local path is copied, and a `[user@]host:/path` target is uploaded over SFTP, authenticating through the running SSH agent by default with no secret read from disk. The resolution rules are pure functions over data; the functions that touch a filesystem or network are named for it.

```js
import { isRemoteTarget, parseRemote } from "@heroiclands/package-build/deploy";

console.log(isRemoteTarget("user@example.org:/srv/foundry"));
// -> true
console.log(parseRemote("user@example.org:/srv/foundry"));
// -> { username: "user", host: "example.org", remotePath: "/srv/foundry" }
```

| Export            | Signature                                                                                             | Returns                                                                                     | Use it when                                                                                                                                                                                                                                                                        |
| ----------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `STAGE_ENV_MAP`   | `const STAGE_ENV_MAP`                                                                                 | —                                                                                           | reading the environment variable that names each stage's Foundry data root                                                                                                                                                                                                         |
| `resolveStage`    | `resolveStage(stageArg)`                                                                              | `string`                                                                                    | normalising a raw stage argument to its trimmed, lowercased form (`""` when absent)                                                                                                                                                                                                |
| `packageSubpath`  | `packageSubpath(packageKind, packageId)`                                                              | `string[]`                                                                                  | deriving where a package installs beneath a Foundry data root, from its kind and id                                                                                                                                                                                                |
| `isRemoteTarget`  | `isRemoteTarget(target)`                                                                              | `boolean`                                                                                   | deciding whether a configured destination is a remote SFTP target or a local directory (correctly excluding a Windows drive letter like `C:\Foundry\Data`)                                                                                                                         |
| `parseRemote`     | `parseRemote(target)`                                                                                 | `{username: string\|undefined, host: string, remotePath: string}`                           | splitting a `[user@]host:/path` remote target into its parts                                                                                                                                                                                                                       |
| `resolveAgent`    | `resolveAgent(env, stageUpper, prefix?)`                                                              | `string\|undefined`                                                                         | locating the SSH agent endpoint cross-platform, falling back to a key file when `undefined`                                                                                                                                                                                        |
| `buildConnection` | `async buildConnection(stageUpper, remote, { env, prefix = "SOHL" } = {})`                            | `Promise<object>`                                                                           | assembling an `ssh2-sftp-client` connection config for a stage, defaulting to agent auth so no secret is read from disk                                                                                                                                                            |
| `deployLocal`     | `async deployLocal(srcAbs, destDir, { removeTree } = {})`                                             | `Promise<{leftovers: LeftoverTree[]}>`                                                      | mirroring a staged build into a local directory via the staged, atomic swap; every previous `<id>.old-<pid>` tree beside it is removed, one the host user is refused is handed to `removeTree`, and one that still cannot be removed is returned in `leftovers` rather than thrown |
| `deployRemote`    | `async deployRemote(conn, srcAbs, remoteDir, { onUpload } = {})`                                      | `Promise<{leftovers: LeftoverTree[]}>`                                                      | mirroring a staged build into a remote directory over SFTP, with the same staged swap `deployLocal` performs                                                                                                                                                                       |
| `deployStage`     | `async deployStage({ stage, source, packageKind, packageId, env, prefix = "SOHL", log, removeTree })` | `Promise<{stage: string, destination: string, remote: boolean, leftovers: LeftoverTree[]}>` | deploying a staged package to one named stage, choosing the transport from the configured destination automatically; `removeTree(tree, { dataRoot })` removes a local previous tree the host user is refused                                                                       |

## `./e2e`

The end-to-end harness: a disposable Foundry world, served from a container, with a browser suite driven against it. The suite is named in `packageBuild.e2e.suite`. For recognizable Cypress commands, the harness supplies pinned Chrome for Testing unless the arguments select a browser. It stands the licensed Foundry up, seeds a world with a known Gamemaster password, waits for that world to be _active_, and tears it down again. Three shapes of run answer different questions: `run` (from scratch, the only path that may change Foundry build), `fast` (the iteration loop — rebuild, redeploy, cycle, re-run), and `sweep` (the same full run against a build the repository does not pin, so `compatibility.verified` can be evidence rather than hope).

```js
import { hashPassword, E2E_MODES } from "@heroiclands/package-build/e2e";

console.log(hashPassword("pw", "salt").slice(0, 8));
// -> "dba2956d"
console.log(E2E_MODES);
// -> ["run", "open"]
```

| Export                        | Signature                                                                                                                                | Returns                                        | Use it when                                                                                                                                                             |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `E2E_GM_ID`                   | `const E2E_GM_ID`                                                                                                                        | —                                              | reading the fixed Gamemaster document id every seeded world carries                                                                                                     |
| `E2E_SCENE_ID`                | `const E2E_SCENE_ID`                                                                                                                     | —                                              | reading the seeded, pre-activated default scene's id                                                                                                                    |
| `E2E_MODES`                   | `const E2E_MODES`                                                                                                                        | —                                              | the closed set of modes the suite may run under (`"run"` / `"open"`)                                                                                                    |
| `hashPassword`                | `hashPassword(password, salt)`                                                                                                           | `string` — the hex hash                        | hashing a password the way Foundry's own `core/auth.mjs` does, to seed a login that actually works                                                                      |
| `resolveE2EWorld`             | `resolveE2EWorld(config, env?)`                                                                                                          | `E2EWorld`                                     | resolving the seeded world's identity from configuration, with an environment override under the repository's own variable prefix                                       |
| `worldManifest`               | `worldManifest({ worldId, worldTitle, worldDescription, systemId, systemVersion, coreVersion })`                                         | `object` — the world manifest                  | building the `world.json` a seeded world carries                                                                                                                        |
| `gmDocument`                  | `gmDocument({ id, name, password, salt })`                                                                                               | `object` — the user document                   | building the seeded world's single Gamemaster user document                                                                                                             |
| `defaultSceneDocument`        | `defaultSceneDocument()`                                                                                                                 | `object` — the scene document                  | building the one pre-activated scene every seeded world carries                                                                                                         |
| `moduleConfigurationDocument` | `moduleConfigurationDocument(packageId)`                                                                                                 | `object` — the setting document                | building the world setting that switches a module package on (a module must be activated; a system does not)                                                            |
| `isWorldActive`               | `isWorldActive(body)`                                                                                                                    | `boolean`                                      | checking whether a `/join` response body shows a world that is actually active, not merely reachable                                                                    |
| `resolveSweepVersion`         | `resolveSweepVersion(argv)`                                                                                                              | `string` — the exact build, trimmed            | reading the exact Foundry build a sweep was asked to run against; there is deliberately no default                                                                      |
| `parseFastArgs`               | `parseFastArgs(argv, build)`                                                                                                             | `FastArgs`                                     | parsing the fast loop's CLI arguments against the repository's declared build table, in declaration order                                                               |
| `seedTestWorld`               | `async seedTestWorld({ config, packageJson, env = process.env, log = () => {}, runScript })`                                             | `Promise<{worldDir: string, world: E2EWorld}>` | seeding the disposable world into the end-to-end stage's data root, replacing the world directory through a throwaway container so the Foundry container's user owns it |
| `deployForContainer`          | `async deployForContainer({ config, env = process.env, log = () => {}, runScript })`                                                     | `Promise<void>`                                | deploying the staged package to the end-to-end stage, removing the old install and handing the new one to the Foundry container's user through a throwaway container    |
| `waitForWorld`                | `async waitForWorld({ url, container, stage, dataRoot, readLog, timeoutMs, log })`                                                       | `Promise<void>`                                | polling until a seeded world is active, or failing with a diagnosis (a licence failure is detected from the container log, not a timeout)                               |
| `CHROME_BUILD_ID`             | `const CHROME_BUILD_ID`                                                                                                                  | `string`                                       | reading the exact Chrome for Testing build used by default for Cypress suites                                                                                           |
| `browserCacheDir`             | `browserCacheDir(env?)`                                                                                                                  | `string`                                       | locating the persistent browser cache: `HL_BROWSER_CACHE`, a sibling of `FOUNDRYVTT_CACHE`, under `HL_E2E_ROOT`, or the user's cache directory                          |
| `prepareSuiteBrowser`         | `async prepareSuiteBrowser({ command, args = [], env = process.env, platform = process.platform, arch = process.arch, log = () => {} })` | `Promise<string[]>`                            | appending the pinned Chrome executable to Cypress arguments, installing it when absent; explicit browser arguments and other suites pass through unchanged              |
| `suiteExecutables`            | `suiteExecutables(command)`                                                                                                              | `string[]`                                     | reading every executable a suite command needs to exist before it can run at all                                                                                        |
| `findExecutable`              | `findExecutable(name, { cwd, env } = {})`                                                                                                | `string\|null`                                 | finding an executable the way the child process would (`node_modules/.bin` first, then `PATH`)                                                                          |
| `missingExecutables`          | `missingExecutables({ command, cwd, env })`                                                                                              | `string[]`                                     | checking which of a suite command's executables are not there — asked again mid-run, since an install can pull the runner out from under a run in progress              |
| `freshResults`                | `freshResults({ paths, since, cwd })`                                                                                                    | `string[]`                                     | finding which declared result paths a suite run actually wrote to since it was spawned (existence alone is not evidence)                                                |
| `suiteVerdict`                | `suiteVerdict({ status, vanished, declared, fresh })`                                                                                    | `SuiteVerdict`                                 | deciding what a finished suite run is worth given its exit status and what it left behind; can only ever downgrade a verdict, never upgrade one                         |
| `runSuite`                    | `runSuite({ command, args, cwd, results, env, log })`                                                                                    | `number` — the suite's exit status             | running the repository's suite, bracketed by before/after executable checks and a fresh-results check rather than trusting the exit status alone                        |
| `suiteCommand`                | `suiteCommand(config, mode)`                                                                                                             | `string[]`                                     | reading the declared suite command for a mode (`"run"` or `"open"`), or failing clearly when none is declared                                                           |
| `e2eRun`                      | `async e2eRun({ config, packageJson, mode = "run", suiteArgs = [], env = process.env, log = () => {} })`                                 | `Promise<number>`                              | running a full, from-scratch end-to-end pass: deploy, reseed, recreate the container, wait, run the suite, tear down (or leave it serving in `"open"` mode)             |
| `e2eFast`                     | `async e2eFast({ config, argv = [], env = process.env, log = () => {} })`                                                                | `Promise<number>`                              | iterating quickly during development: rebuild what changed, redeploy, cycle the world, wait, re-run                                                                     |
| `e2eSweep`                    | `async e2eSweep({ config, packageJson, argv = [], env = process.env, log = () => {} })`                                                  | `Promise<number>`                              | running the full suite against a build the repository does not pin, to license moving `compatibility.verified` forward                                                  |

## `./lang`

What a shippable Foundry localization file must satisfy. Every HeroicLands package ships `lang/*.json`, and each way it can be malformed fails silently at runtime rather than at build time: a file that is not a plain object, a dotted-prefix key collision that makes `foundry.utils.expandObject` throw and Foundry discard the entire file, a Handlebars placeholder that renders literally, or non-identifier data baked into a key segment. Both functions here are pure — source text in, findings out — leaving discovery, I/O and reporting to the caller.

```js
import { validateLangSource } from "@heroiclands/package-build/lang";

console.log(validateLangSource('{"SOHL": {"Name": "Test"}}'));
// -> []  (no findings: the file is valid)
```

| Export                 | Signature                    | Returns                                            | Use it when                                                                                                                                                  |
| ---------------------- | ---------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `findPrefixCollisions` | `findPrefixCollisions(json)` | `[string, string][]`                               | finding every `[prefixKey, leafKey]` pair where one key is a strict dotted prefix of another — the exact shape that makes `foundry.utils.expandObject` throw |
| `validateLangSource`   | `validateLangSource(raw)`    | `LangFinding[]` — empty when the file is shippable | validating one localization file's source text against every silent-failure shape at once                                                                    |

## `./manifest`

Building the Foundry package manifest — `system.json` or `module.json` — generated rather than hand-stamped from a template, so the pack list, the identity and the compatibility ranges are stated once, in the configuration, and never restated in a second format that can silently disagree. Three kinds of key end up in the result: declared (`packageBuild.manifest`, emitted unchanged), derived (identity, release addresses, version, compatibility, pack list — an authored copy of these is refused as an error), and computed (namespaced `flags`). The rules are pure functions over data; I/O is confined to `writeManifest`.

```js
import { normalizeRepoUrl } from "@heroiclands/package-build/manifest";

console.log(normalizeRepoUrl("git@github.com:HeroicLands/sohl.git"));
// -> "git@github.com:HeroicLands/sohl"
```

| Export                         | Signature                                                                           | Returns                                                                                                                 | Use it when                                                                                                                                                                        |
| ------------------------------ | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ARTIFACTS`                    | `const ARTIFACTS`                                                                   | —                                                                                                                       | reading the two Foundry package kinds (`"system"`, `"module"`) as the artifact name their manifest and release archive are called                                                  |
| `normalizeRepoUrl`             | `normalizeRepoUrl(repository)`                                                      | `string` — normalised `https://` URL, no trailing slash                                                                 | normalising `package.json`'s `repository` field (object or shorthand string, `git+…git` or plain) to the exact URL Foundry fetches release assets from                             |
| `BUILT_IN_ASSET_TRANSFORMS`    | `const BUILT_IN_ASSET_TRANSFORMS`                                                   | `Readonly<Record<string, string>>`                                                                                      | the asset transforms this package ships, by the name `packageBuild.assetTransform` writes — `svg-theme` themes an icon to the reader's colour scheme                               |
| `resolveAssetTransform`        | `resolveAssetTransform(declared, rootDir)`                                          | `string` — an absolute path to import                                                                                   | resolving a declared transform: a built-in name reaches the shipped module, anything else is a path against the repository root                                                    |
| `HOMEPAGE_ORIGIN`              | `HOMEPAGE_ORIGIN`                                                                   | `string` — the origin every package's homepage is served from                                                           | stating the site origin once, so the address a manifest advertises and the address the configuration documents cannot disagree                                                     |
| `packageHomepage`              | `packageHomepage(contentPackage)`                                                   | `string` — `<origin>/<contentPackage>/`                                                                                 | deriving the homepage a manifest's `url` points at; throws when given no name rather than advertising `<origin>/undefined/`                                                        |
| `releaseUrls`                  | `releaseUrls({ repoUrl, homeUrl, version, artifact })`                              | `{url: string, bugs: string, manifest: string, download: string}`                                                       | building the manifest's addresses — `url` is the homepage a reader follows before installing, while `bugs`, `manifest` and `download` stay on the repository holding the artefacts |
| `metadataUrl`                  | `metadataUrl({ repoUrl, version, contentPackage })`                                 | `string` — the version-pinned asset URL                                                                                 | computing where this release publishes its content index, pinned to this version like `download` so a dependency's manifest and its fetched index always describe the same release |
| `manifestPacks`                | `manifestPacks(config)`                                                             | `object[]`                                                                                                              | deriving the manifest's `packs` array from the one pack list the build already has, in build order, companions flattened in                                                        |
| `packFolderFindings`           | `packFolderFindings({ packFolders, packs })`                                        | `Array<{severity: "error"\|"warning", message: string, pack: string, folder?: string, keyPath: Array<string\|number>}>` | checking a declared `packFolders` against the derived pack list — a folder naming a pack that does not exist is an error, a pack no folder names is a warning                      |
| `FOUNDRY_RELATIONSHIP_KEYS`    | `const FOUNDRY_RELATIONSHIP_KEYS`                                                   | `readonly string[]` — `id`, `type`, `manifest`, `compatibility`, `reason`                                               | reading which relationship keys Foundry's own schema names, which is what makes every other declared key the build's own                                                           |
| `BUILD_ONLY_RELATIONSHIP_KEYS` | `const BUILD_ONLY_RELATIONSHIP_KEYS`                                                | `readonly string[]` — derived                                                                                           | reading which `relationships` keys direct the build rather than describe the published package, so they can be filtered out of what ships                                          |
| `publishedRelationships`       | `publishedRelationships(relationships)`                                             | `Record<string, unknown>`                                                                                               | producing the `relationships` block as it should be published, with `BUILD_ONLY_RELATIONSHIP_KEYS` dropped and everything else preserved in order                                  |
| `buildManifest`                | `buildManifest({ config, packageJson, artifact, flags })`                           | `object` — the manifest, ready to serialise                                                                             | assembling the full Foundry package manifest object from the resolved configuration, without writing it anywhere                                                                   |
| `writeManifest`                | `async writeManifest({ config, packageJson, artifact, outDir, flags, configFile })` | `Promise<{path: string, manifest: object}>`                                                                             | building the manifest and writing it into the staged package; refuses to write when `packFolders` names a pack the build does not produce                                          |

The `package-build manifest` command calls the module named by
[`packageBuild.manifestFlags`](configuration.md#packagebuildassettransform-and-packagebuildmanifestflags)
with `flags(config, { session })`. The command always passes the options object.
When the package declares no `art.archives`, `session` is `undefined`.
Otherwise, the command prepares a content session and passes it to `flags`.
If preparation reports findings, the command reports them and exits without
calling `flags` or writing a manifest. `session.records` contains the content
and asset records with archive artwork resolved. Use those records when deriving
index data, since `indexRecordsFor` needs prepared artwork records for
archive-backed content.

The session exposes the properties and methods listed under
[`engine.contentSession`](#enginecontentsession). Treat its inputs as read-only.
The command owns the session and disposes it after manifest and converter data
processing, including when processing fails. The `manifestFlags` module must
finish all reads before `flags` returns and must not retain the session.

## `./release`

Dependency fetch reads the SHA-256 for the exact content-index asset from GitHub release metadata and verifies every shared cache hit. A picture package's index is pinned in the configuration instead: `deps fetch` downloads it from its `art.packages` URL and refuses bytes whose SHA-256 is not the pinned digest. Remote fetch requires a pinned GitHub release with an available asset digest and access to the GitHub API; API rate limits or missing digests stop the fetch. Local `deps fetch --from` accepts a local artifact.

A Foundry package release carries: `<artifact>.zip` (the staged tree), `<artifact>.json` (the manifest, re-fetched by an already-installed package to notice updates), and, when the package ships content, a published content index other packages resolve addresses through. Kept apart from `stage.mjs` because this is the only part of assembly that needs a dependency (the zip archiver); a repository that never cuts a release from a local build pays nothing for it.

```js
import { packRelease } from "@heroiclands/package-build/release";
import { loadPackConfig } from "@heroiclands/package-build/engine/pack-config";

const config = loadPackConfig();
const result = await packRelease({ stageDir: "build/stage", outDir: "build/dist", config });
console.log(result.infoFiles, result.infoFindings);
```

| Export        | Signature                                                                                                                                                   | Returns                  | Use it when                         |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ----------------------------------- |
| `packRelease` | `async packRelease({ stageDir = "build/stage", outDir = "build/dist", artifact = "system", metadataDir = "build/content-index", pdf = true, config } = {})` | `Promise<ReleaseResult>` | Packaging a staged Foundry release. |

The result is a promise with `zip`, `manifest`, optional `metadata` and `schema`, `pictures`,
`pdfs`, `pdfFindings`, `pdfSkipped`, `infoFiles`, `infoFindings`, `bytes` and
`version`. Pass the resolved consumer `config` to generate its declared Info
manuals; without it, the archive and other assets are packaged without manual
generation. The manual files and Info directory are release siblings. Declared
manual errors are fatal independently of `pdf: false`, which skips only PDFs.
Manual generation requires GNU Texinfo 7 or later. The stage must be disjoint
from `build/texinfo` and `build/info` when manuals are declared; a release without
manual declarations accepts any supported stage path.

## `./stage`

The build stage — assembling the tree that becomes a Foundry package, and clearing it away again. A Foundry package is a manifest, some assets, compiled packs, and (if it ships code) a bundle; every HeroicLands repository assembles that directory the same way, so the copying, the cleaning and the archiving are one implementation driven by a per-repository _list_ rather than per-repository code. The missing-source guard fails loudly on a listed path that does not exist, rather than silently shipping a package with a missing `lang/` or `templates/`. The rules are pure functions over data; the functions that touch disk are named for the effect they have.

```js
import { missingSources } from "@heroiclands/package-build/stage";

console.log(missingSources([["does/not/exist", "x"]]));
// -> ["does/not/exist"]
```

| Export                | Signature                                                           | Returns                            | Use it when                                                                                                                                                               |
| --------------------- | ------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BUILD_ARTIFACT_DIRS` | `const BUILD_ARTIFACT_DIRS`                                         | —                                  | reading the directories every HeroicLands repository regenerates and none commits (`build`, `.vite`, `.vitepress`, `.rollup.cache`)                                       |
| `missingSources`      | `missingSources(entries, cwd?)`                                     | `string[]`                         | checking a whole `[source, dest]` list for absent sources up front, so every problem is reported at once rather than one rebuild at a time                                |
| `copyTree`            | `copyTree(src, dest, { transform, includeDestination } = {})`       | `number` — files written           | recursively copying a file or directory, optionally rewriting each file's content and using `includeDestination` to skip a destination and its children                   |
| `stageAssets`         | `stageAssets(entries, { cwd, transform, includeDestination } = {})` | `{entries: number, files: number}` | copying every listed `[source, dest]` pair into the stage, refusing to start at all if any source is absent; `includeDestination` can skip a destination and its children |
| `resetStage`          | `resetStage(root, stageDir)`                                        | `boolean` — whether stage existed  | clearing the assembled package before a complete build while preserving other generated outputs                                                                           |
| `cleanBuildArtifacts` | `cleanBuildArtifacts(root, { extra, includeNodeModules } = {})`     | `string[]` — directories removed   | removing the build artefacts a repository regenerates, safely repeatable since an already-clean directory is not an error                                                 |

## `./templates`

Whether a template's user-visible text goes through localization at all — the reverse of `./coverage`, which walks key → file and cannot see a template that names no key whatsoever; this walks text → key, checking that every user-visible literal in the markup is a `{localize}` call rather than English sitting in the file. It also compiles every template, because the common way to break one while localizing it — nesting `{localize …}` inside another mustache — is a parse error only inside a helper's hash, so the mistake ships from a template that looks exactly like its working neighbour. Both functions are pure: source text in, findings out.

```js
import { VISIBLE_ATTRIBUTES } from "@heroiclands/package-build/templates";

console.log(VISIBLE_ATTRIBUTES);
// -> ["title", "placeholder", "aria-label", "alt", "data-tooltip", "data-title"]
```

| Export                     | Signature                          | Returns                                                             | Use it when                                                                                                                                                           |
| -------------------------- | ---------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VISIBLE_ATTRIBUTES`       | `const VISIBLE_ATTRIBUTES`         | —                                                                   | reading the template attributes whose value a user actually reads (tooltip, placeholder, screen-reader text), so their English is checked as strictly as heading text |
| `findHardcodedText`        | `findHardcodedText(source)`        | `TemplateFinding[]`                                                 | finding every user-visible literal a template leaves untranslated; each finding's `address` is the literal a `lang.hardcoded-text` exception names                    |
| `findTemplateSyntaxErrors` | `findTemplateSyntaxErrors(source)` | `TemplateFinding[]` — one finding when it does not parse, else none | checking whether Handlebars can parse a template at all, without needing any helper it calls to exist                                                                 |

## `./changelog`

The Changesets changelog generator, loaded with `require` — a CommonJS module in a package that is otherwise `"type": "module"`. Every HeroicLands repository sets `"changelog": "@heroiclands/package-build/changelog"` in its `.changeset/config.json`, because every built-in generator writes a commit hash into the release line whenever it knows the commit, which it always does in this org's squash-merge workflow, and a commit hash is a commit-log artefact rather than something the person installing the package needs.

`getReleaseLine` renders a changeset's summary as a block, verbatim — no leading `- `, no indentation of the following lines — so a summary that opens with a paragraph, a bold label, or its own bullet list lands in `CHANGELOG.md` exactly as written. It wraps the summary in a single newline on each side, which costs nothing in the rendered file — Changesets' own joiner trims a release line's edges and only counts the newlines it finds there — but guarantees the block is separated from its neighbours, heading or sibling entry alike, by one blank line.

```json
// .changeset/config.json
{ "changelog": "@heroiclands/package-build/changelog" }
```

| Export                     | Signature                    | Returns                                                                         | Use it when                                                                                        |
| -------------------------- | ---------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `getReleaseLine`           | `getReleaseLine(changeset)`  | `string` — the summary, verbatim, separated from its neighbours by a blank line | writing one changeset's release line with no commit-hash prefix and no bullet                      |
| `getDependencyReleaseLine` | `getDependencyReleaseLine()` | `string` — always `""`                                                          | satisfying the `ChangelogFunctions` interface; these packages narrate no internal dependency bumps |

`engine/changelog-group.mjs` exports `groupChangelogText(text, { labels })`,
returning `{ text, findings }`. It groups the newest release's summaries
within each bump tier, retaining prose, bullets, wrapped continuations,
nested item content and literal code. Merged labels' opening paragraphs
combine in source order before their items. Exact duplicate items print
once; labels follow the configured order, with unlabelled lead items first.
Earlier release sections stay byte-identical, and grouping the result
again leaves its text unchanged.

## `./package.json`

Not a JavaScript module — this subpath entry exists so tooling (bundlers, `import.meta.resolve`, a script reading the installed version) can resolve the package's own `package.json` through Node's package-exports resolution instead of reaching outside the declared export map.

## Reachable modules

The `./engine/*`, `./sohl/*` and `./hm3/*` entries make every module of the
`engine`, `sohl` and `hm3` directories importable by name, for example
`@heroiclands/package-build/engine/content-address`. This table gives each
one of them a status:

- **supported** — every export of the module is documented in this reference,
  and the module is a contract the package keeps.
- **internal** — the module is reachable because the entry pattern reaches it,
  and it is not a supported contract. A module with only some of its exports
  documented here is internal, and a function documented here under an internal
  module is documented without being a supported contract.

| Module                                    | Status    |
| ----------------------------------------- | --------- |
| `engine/actor-compiler`                   | internal  |
| `engine/actor-shortcode`                  | internal  |
| `engine/address-charset`                  | internal  |
| `engine/address-diff`                     | internal  |
| `engine/address-fields`                   | internal  |
| `engine/address-render`                   | internal  |
| `engine/address-values`                   | internal  |
| `engine/address`                          | internal  |
| `engine/anchored-sections`                | internal  |
| `engine/anchors`                          | internal  |
| `engine/appearance-features`              | internal  |
| `engine/appearance-profile`               | internal  |
| `engine/archive-date`                     | internal  |
| `engine/art-alternatives`                 | internal  |
| `engine/art-archive`                      | internal  |
| `engine/art-being-ratio`                  | internal  |
| `engine/art-composition`                  | supported |
| `engine/art-fields`                       | internal  |
| `engine/art-index-input`                  | supported |
| `engine/art-inputs`                       | supported |
| `engine/art-master-identity`              | internal  |
| `engine/art-master-render`                | internal  |
| `engine/art-masters`                      | internal  |
| `engine/art-naming`                       | internal  |
| `engine/art-packages`                     | supported |
| `engine/art-primary-note`                 | supported |
| `engine/art-provenance-core`              | internal  |
| `engine/art-provenance`                   | supported |
| `engine/art-public-derivative`            | supported |
| `engine/art-render-cache`                 | internal  |
| `engine/art-slots`                        | internal  |
| `engine/art-source`                       | internal  |
| `engine/art-subjects`                     | supported |
| `engine/asset-bindings`                   | internal  |
| `engine/asset-index`                      | supported |
| `engine/asset-references`                 | supported |
| `engine/asset-shipping`                   | supported |
| `engine/asset-types`                      | supported |
| `engine/azgaar-map`                       | internal  |
| `engine/base-compiler`                    | supported |
| `engine/base-styles`                      | internal  |
| `engine/being-age`                        | supported |
| `engine/being-measurements`               | internal  |
| `engine/build-assets`                     | internal  |
| `engine/bundle-notes`                     | supported |
| `engine/bundles`                          | supported |
| `engine/cache-lock`                       | internal  |
| `engine/cache-prune`                      | internal  |
| `engine/calendar-artifacts`               | supported |
| `engine/calendar-choice`                  | supported |
| `engine/calendar-format`                  | internal  |
| `engine/calendar-human`                   | internal  |
| `engine/calendar-notes`                   | supported |
| `engine/calendar-terms`                   | supported |
| `engine/calendars`                        | supported |
| `engine/cdn-publish`                      | internal  |
| `engine/cdn-receiver`                     | internal  |
| `engine/changelog-group`                  | internal  |
| `engine/changelog-labels`                 | internal  |
| `engine/changelog-lint`                   | internal  |
| `engine/check-build`                      | internal  |
| `engine/chargen`                          | internal  |
| `engine/code-fences`                      | supported |
| `engine/cohort-data`                      | internal  |
| `engine/cohort-vocabulary`                | internal  |
| `engine/compendiums`                      | supported |
| `engine/compile-corpus`                   | internal  |
| `engine/content-address`                  | supported |
| `engine/content-alerts`                   | internal  |
| `engine/content-blocks`                   | internal  |
| `engine/content-charset`                  | supported |
| `engine/content-embeds`                   | supported |
| `engine/content-expand`                   | internal  |
| `engine/content-figures`                  | internal  |
| `engine/content-footnotes`                | internal  |
| `engine/content-format-check`             | internal  |
| `engine/content-format`                   | internal  |
| `engine/content-glyphs`                   | internal  |
| `engine/content-html`                     | supported |
| `engine/content-icons`                    | supported |
| `engine/content-images`                   | supported |
| `engine/content-index`                    | supported |
| `engine/content-links`                    | supported |
| `engine/content-lint`                     | supported |
| `engine/content-package`                  | supported |
| `engine/content-render`                   | supported |
| `engine/content-scripts`                  | internal  |
| `engine/content-scroll`                   | internal  |
| `engine/content-session`                  | supported |
| `engine/content-slug`                     | supported |
| `engine/content-sources`                  | supported |
| `engine/content-spans`                    | internal  |
| `engine/content-styles`                   | internal  |
| `engine/content-symbols`                  | internal  |
| `engine/content-tables`                   | supported |
| `engine/content-tasklists`                | supported |
| `engine/content-timings`                  | internal  |
| `engine/content-tree`                     | supported |
| `engine/content-verse`                    | internal  |
| `engine/converter-data`                   | supported |
| `engine/core-report`                      | internal  |
| `engine/core-vocabulary`                  | internal  |
| `engine/culture-choice`                   | supported |
| `engine/command-documentation-check`      | internal  |
| `engine/culture-parents`                  | internal  |
| `engine/culture-reach`                    | internal  |
| `engine/culture-terms`                    | internal  |
| `engine/currencies`                       | internal  |
| `engine/currency-terms`                   | internal  |
| `engine/current-date`                     | supported |
| `engine/data-keys`                        | internal  |
| `engine/date-conversion`                  | supported |
| `engine/declaration-check`                | internal  |
| `engine/declared-sections`                | internal  |
| `engine/deep-merge`                       | internal  |
| `engine/definition-list`                  | supported |
| `engine/dependency-bump`                  | internal  |
| `engine/derived-fields`                   | supported |
| `engine/derived-kbcat`                    | internal  |
| `engine/derived-sections`                 | internal  |
| `engine/diagnostic-rules`                 | internal  |
| `engine/diagnostics`                      | internal  |
| `engine/dictionary-html`                  | internal  |
| `engine/dictionary-layout`                | supported |
| `engine/dictionary-rows`                  | supported |
| `engine/documentation-commands`           | internal  |
| `engine/docs-texinfo`                     | internal  |
| `engine/docs-texinfo-text`                | internal  |
| `engine/info-build`                       | internal  |
| `engine/docs-checks`                      | internal  |
| `engine/runnable-documentation`           | internal  |
| `engine/document-subtypes`                | supported |
| `engine/download-cache`                   | internal  |
| `engine/draft-notice`                     | supported |
| `engine/encoding-integrity`               | internal  |
| `engine/encoding-language`                | supported |
| `engine/encoding-lexicon`                 | supported |
| `engine/encoding-notes`                   | supported |
| `engine/encoding-script-check`            | internal  |
| `engine/encoding-sounds`                  | internal  |
| `engine/encoding-standard`                | internal  |
| `engine/encoding-template`                | internal  |
| `engine/encoding-terms`                   | internal  |
| `engine/encoding`                         | supported |
| `engine/english-names`                    | internal  |
| `engine/event-fields`                     | internal  |
| `engine/event-rows`                       | internal  |
| `engine/event-views`                      | internal  |
| `engine/exception-run`                    | supported |
| `engine/exported-scene`                   | supported |
| `engine/extension-attributes`             | internal  |
| `engine/field-reference`                  | internal  |
| `engine/field-spec`                       | internal  |
| `engine/first-use`                        | supported |
| `engine/folder-notes`                     | supported |
| `engine/font-outlines`                    | internal  |
| `engine/fonts-pin`                        | internal  |
| `engine/foreign-catalog`                  | internal  |
| `engine/forge-url`                        | internal  |
| `engine/format-generated`                 | supported |
| `engine/foundry-entries`                  | supported |
| `engine/foundry-img`                      | supported |
| `engine/frontmatter-lint`                 | internal  |
| `engine/game-icons`                       | internal  |
| `engine/frontmatter`                      | supported |
| `engine/generate`                         | supported |
| `engine/generated-sections`               | internal  |
| `engine/geo-coordinates`                  | internal  |
| `engine/glossary-entries`                 | supported |
| `engine/glossary-language`                | internal  |
| `engine/heading-attributes`               | internal  |
| `engine/helpers`                          | supported |
| `engine/holdings`                         | supported |
| `engine/homepage`                         | supported |
| `engine/html-minify`                      | internal  |
| `engine/ids`                              | supported |
| `engine/image-profiles`                   | internal  |
| `engine/image-recipe-build`               | internal  |
| `engine/image-recipe-effects`             | internal  |
| `engine/image-recipe-render`              | internal  |
| `engine/image-recipes`                    | internal  |
| `engine/image-sizes`                      | internal  |
| `engine/index-records`                    | internal  |
| `engine/index`                            | supported |
| `engine/infobox-registry`                 | supported |
| `engine/infobox-render`                   | supported |
| `engine/infobox`                          | supported |
| `engine/item-compiler`                    | internal  |
| `engine/item-docs`                        | supported |
| `engine/item-entries`                     | internal  |
| `engine/item-registry`                    | supported |
| `engine/item-terms`                       | internal  |
| `engine/items-coverage`                   | internal  |
| `engine/journals`                         | supported |
| `engine/key-case-collisions`              | internal  |
| `engine/language-data`                    | internal  |
| `engine/language-names`                   | internal  |
| `engine/language-rows`                    | internal  |
| `engine/language-tag`                     | internal  |
| `engine/language-terms`                   | internal  |
| `engine/language-words`                   | internal  |
| `engine/language-writings`                | internal  |
| `engine/lexical-sections`                 | supported |
| `engine/lexical-selection`                | internal  |
| `engine/literature-notes`                 | internal  |
| `engine/literature-works`                 | internal  |
| `engine/macros`                           | supported |
| `engine/map-build`                        | supported |
| `engine/map-dot`                          | supported |
| `engine/map-graphviz`                     | supported |
| `engine/map-layout`                       | supported |
| `engine/map-places`                       | supported |
| `engine/markdown-blocks`                  | internal  |
| `engine/markdown-expressions`             | supported |
| `engine/markdownlint-run`                 | internal  |
| `engine/market-class`                     | supported |
| `engine/markup-validation`                | supported |
| `engine/measure-fields`                   | internal  |
| `engine/measures`                         | internal  |
| `engine/metadata-index`                   | supported |
| `engine/metre-declaration`                | internal  |
| `engine/movement-profile-terms`           | internal  |
| `engine/movement-profiles`                | internal  |
| `engine/name-forms`                       | internal  |
| `engine/name-markup`                      | supported |
| `engine/name-refs`                        | internal  |
| `engine/name-romandon`                    | internal  |
| `engine/name-rows`                        | supported |
| `engine/name-sort`                        | internal  |
| `engine/names`                            | supported |
| `engine/near-miss`                        | internal  |
| `engine/note-addresses`                   | internal  |
| `engine/note-cache`                       | internal  |
| `engine/note-calendars`                   | internal  |
| `engine/note-claims`                      | supported |
| `engine/note-dates`                       | supported |
| `engine/note-event-terms`                 | internal  |
| `engine/note-events`                      | internal  |
| `engine/note-format`                      | internal  |
| `engine/note-frontmatter`                 | internal  |
| `engine/note-ids`                         | supported |
| `engine/note-language`                    | internal  |
| `engine/note-name-full`                   | internal  |
| `engine/note-matter`                      | internal  |
| `engine/note-package`                     | supported |
| `engine/note-page`                        | supported |
| `engine/note-schemas`                     | supported |
| `engine/note-state`                       | supported |
| `engine/note-vocabulary`                  | supported |
| `engine/npc-generate`                     | internal  |
| `engine/number-words`                     | internal  |
| `engine/occupation-choice`                | internal  |
| `engine/office-holders`                   | internal  |
| `engine/office-privacy`                   | internal  |
| `engine/pack-config`                      | supported |
| `engine/pack-router`                      | supported |
| `engine/packagebuild-index`               | supported |
| `engine/packages`                         | supported |
| `engine/page-breaks`                      | internal  |
| `engine/page-lists`                       | internal  |
| `engine/path-charset`                     | supported |
| `engine/path-token`                       | internal  |
| `engine/pathnames`                        | supported |
| `engine/pdf-build`                        | supported |
| `engine/pdf-coverage`                     | internal  |
| `engine/pdf-exceptions`                   | internal  |
| `engine/pdf-fonts`                        | supported |
| `engine/pdf-images`                       | internal  |
| `engine/pdf-index`                        | internal  |
| `engine/pdf-pages`                        | internal  |
| `engine/pdf-render`                       | supported |
| `engine/pdf-toc`                          | supported |
| `engine/phonetic-fonts`                   | supported |
| `engine/place-feature-terms`              | internal  |
| `engine/place-features`                   | internal  |
| `engine/place-kinds`                      | internal  |
| `engine/place-relation-terms`             | supported |
| `engine/place-relations`                  | supported |
| `engine/population-journals`              | internal  |
| `engine/population-values`                | internal  |
| `engine/populations`                      | supported |
| `engine/publication-records`              | internal  |
| `engine/portrait-compose`                 | internal  |
| `engine/portrait-prompt`                  | internal  |
| `engine/post-fields`                      | internal  |
| `engine/prepared-only`                    | internal  |
| `engine/preview-current-date`             | internal  |
| `engine/preview-index`                    | supported |
| `engine/preview-source`                   | internal  |
| `engine/project-init`                     | internal  |
| `engine/prose-config`                     | internal  |
| `engine/prose-lint`                       | internal  |
| `engine/rank-ladder`                      | internal  |
| `engine/read-stdin`                       | internal  |
| `engine/readability-lint`                 | internal  |
| `engine/recipe-environment`               | internal  |
| `engine/reckoning-markers`                | supported |
| `engine/reference-targets`                | internal  |
| `engine/reference-warnings`               | internal  |
| `engine/region-events`                    | supported |
| `engine/related-pages`                    | internal  |
| `engine/roman-characters`                 | supported |
| `engine/roman-run`                        | internal  |
| `engine/roman-verse`                      | internal  |
| `engine/romandon`                         | internal  |
| `engine/romandon-face`                    | internal  |
| `engine/rule-registry`                    | internal  |
| `engine/rules-affiliation-office`         | internal  |
| `engine/rules-art`                        | internal  |
| `engine/rules-art-composition-validation` | internal  |
| `engine/rules-art-provenance`             | internal  |
| `engine/rules-art-provenance-more`        | internal  |
| `engine/rules-art-writer`                 | internal  |
| `engine/rules-calendar`                   | internal  |
| `engine/rules-calendar-format`            | internal  |
| `engine/rules-compile`                    | internal  |
| `engine/rules-config`                     | internal  |
| `engine/rules-content-blocks`             | internal  |
| `engine/rules-content-index`              | internal  |
| `engine/rules-content-links`              | internal  |
| `engine/rules-content-lint`               | internal  |
| `engine/rules-content-scroll`             | internal  |
| `engine/rules-content-spans`              | internal  |
| `engine/rules-currency`                   | internal  |
| `engine/rules-data-keys`                  | internal  |
| `engine/rules-date-runtime`               | internal  |
| `engine/rules-expressions`                | internal  |
| `engine/rules-external-guards`            | internal  |
| `engine/rules-frontmatter`                | internal  |
| `engine/rules-frontmatter-delegated`      | internal  |
| `engine/rules-frontmatter-more`           | internal  |
| `engine/rules-frontmatter-people`         | internal  |
| `engine/rules-glossary`                   | internal  |
| `engine/rules-homepage-name`              | internal  |
| `engine/rules-image-recipes`              | internal  |
| `engine/rules-markup-scanners`            | internal  |
| `engine/rules-names-and-references`       | internal  |
| `engine/rules-note-fields`                | internal  |
| `engine/rules-p1a-frontmatter`            | internal  |
| `engine/rules-p1b-publishing`             | internal  |
| `engine/rules-p1c-cli`                    | internal  |
| `engine/rules-p1d-tooling`                | internal  |
| `engine/rules-p2-remaining`               | internal  |
| `engine/rules-page-lists`                 | internal  |
| `engine/rules-span-helpers`               | internal  |
| `engine/rules-sql-tables`                 | internal  |
| `engine/rules-table-figure`               | internal  |
| `engine/rules-tooling-checks`             | internal  |
| `engine/rules-verse-remaining`            | internal  |
| `engine/run-rows`                         | internal  |
| `engine/run-words`                        | internal  |
| `engine/runtime-only-fields`              | supported |
| `engine/scene-levels`                     | supported |
| `engine/scenes`                           | supported |
| `engine/schema-check`                     | internal  |
| `engine/schema-extract`                   | internal  |
| `engine/script-direction`                 | internal  |
| `engine/script-emphasis-terms`            | internal  |
| `engine/script-emphasis`                  | internal  |
| `engine/script-font-delivery`             | internal  |
| `engine/script-fonts`                     | internal  |
| `engine/secret-mentions`                  | internal  |
| `engine/secret-reference-terms`           | internal  |
| `engine/secret-references`                | supported |
| `engine/see-also`                         | supported |
| `engine/seeded-draw`                      | internal  |
| `engine/settlement-authoring`             | internal  |
| `engine/settlement-bands`                 | internal  |
| `engine/settlement-generate`              | internal  |
| `engine/settlement-inputs`                | internal  |
| `engine/settlement-model`                 | internal  |
| `engine/settlement-names`                 | internal  |
| `engine/settlement-placement`             | internal  |
| `engine/settlement-population`            | internal  |
| `engine/settlement-rules`                 | internal  |
| `engine/settlement-seat`                  | internal  |
| `engine/settlement-selection`             | internal  |
| `engine/settlement-source`                | internal  |
| `engine/settlement-tables`                | supported |
| `engine/settlement-terms`                 | internal  |
| `engine/site-tables`                      | internal  |
| `engine/site-terms`                       | internal  |
| `engine/settlement-urban`                 | internal  |
| `engine/shortcode-references`             | internal  |
| `engine/site-build`                       | supported |
| `engine/site-config`                      | internal  |
| `engine/site-files`                       | internal  |
| `engine/site-index`                       | supported |
| `engine/site-maps`                        | supported |
| `engine/site-origins`                     | internal  |
| `engine/site-page`                        | supported |
| `engine/site-preview`                     | supported |
| `engine/site-reach`                       | internal  |
| `engine/site-render`                      | internal  |
| `engine/site-root`                        | internal  |
| `engine/site-search`                      | internal  |
| `engine/site-serve-http`                  | internal  |
| `engine/site-texinfo`                     | internal  |
| `engine/site-serve`                       | internal  |
| `engine/site-theme-banner`                | internal  |
| `engine/site-theme-urls`                  | internal  |
| `engine/site-theme`                       | internal  |
| `engine/social-tie-terms`                 | internal  |
| `engine/social-ties`                      | internal  |
| `engine/sql-memory-limit`                 | internal  |
| `engine/sql-tables`                       | internal  |
| `engine/sql-timings`                      | internal  |
| `engine/standing-terms`                   | internal  |
| `engine/standings`                        | internal  |
| `engine/stub-lint`                        | supported |
| `engine/subtype-registry`                 | supported |
| `engine/svg-derivative-css`               | internal  |
| `engine/svg-theme`                        | internal  |
| `engine/system-block`                     | supported |
| `engine/system-item-entries`              | internal  |
| `engine/system-vocabulary`                | internal  |
| `engine/systems`                          | supported |
| `engine/typographer`                      | internal  |
| `engine/unique-items`                     | internal  |
| `engine/user-agent-rules`                 | internal  |
| `engine/user-agent`                       | internal  |
| `engine/vehicle-appearance-terms`         | supported |
| `engine/vehicle-appearance`               | supported |
| `engine/vehicle-data`                     | internal  |
| `engine/vehicle-prompt`                   | supported |
| `engine/vehicle-terms`                    | internal  |
| `engine/verb-pattern`                     | internal  |
| `engine/verse-format`                     | internal  |
| `engine/verse-metre`                      | internal  |
| `engine/verse-regions`                    | internal  |
| `engine/walk-files`                       | internal  |
| `engine/website-images`                   | internal  |
| `engine/wikilink-pattern`                 | supported |
| `engine/wikilink-syntax`                  | supported |
| `engine/wikilinks`                        | supported |
| `engine/word-book`                        | internal  |
| `engine/word-citations`                   | internal  |
| `engine/word-classes`                     | internal  |
| `engine/word-forms`                       | internal  |
| `engine/word-inflections`                 | supported |
| `engine/word-pattern`                     | internal  |
| `engine/word-rows`                        | internal  |
| `engine/word-terms`                       | internal  |
| `engine/yaml-lint`                        | internal  |
| `sohl/actors`                             | supported |
| `sohl/affiliation-standings`              | supported |
| `sohl/being-info`                         | supported |
| `sohl/combat-maneuver-shape`              | supported |
| `sohl/craft-expense`                      | internal  |
| `sohl/default-item-art`                   | supported |
| `sohl/document-subtypes`                  | supported |
| `sohl/impact-aspects`                     | supported |
| `sohl/index`                              | supported |
| `sohl/infobox`                            | supported |
| `sohl/item-builders`                      | supported |
| `sohl/item-fields`                        | internal  |
| `sohl/items`                              | supported |
| `sohl/kb-passes`                          | supported |
| `sohl/note-schemas`                       | internal  |
| `sohl/skill-base`                         | internal  |
| `sohl/weapon-categories`                  | supported |
| `hm3/actors`                              | supported |
| `hm3/default-item-art`                    | supported |
| `hm3/document-subtypes`                   | supported |
| `hm3/index`                               | supported |
| `hm3/infobox`                             | supported |
| `hm3/item-builders`                       | supported |
| `hm3/item-fields`                         | supported |
| `hm3/items`                               | supported |
| `hm3/template-priority`                   | supported |

## Markup parsing modules

The engine wildcard subpath also exposes the body parsers below. Their figure exports operate on leading captions.

| Module                       | Exports                                                                                                                     | Contract                                                                                                                                                                                                                               |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `engine/content-figures.mjs` | `FIGURE_NAMES`, `FIGURE_CLASSES`, `scanFigures`, `numberFigures`, `renderFigureBlocks`                                      | Scan leading captions and their next supported blocks; `numbered` distinguishes `:` and `:@`. `type` may override inference; `example` is supported. `FIGURE_CLASSES` retains built-in styled classes, not a closed author vocabulary. |
| `engine/content-blocks.mjs`  | `BLOCK_NAMES`, `BLOCK_CONTAINERS`, `scanBlocks`, `renderBlocks`, `renderWithheldSections`                                   | Read div and secret fences; generic div records have `name: "div"` and no generated title. Scanning includes verse errors.                                                                                                             |
| `engine/content-verse.mjs`   | `verseLines`, `verseStanzas`, `inlineVerse`, `parseVerse`, `verseMarkdown`, `scanVerse`, `renderVerse`, `renderVerseQuotes` | Read `.verse` divs and quotations, validate metadata and source positions, and share logical lines, stanza labels and titled canto headings across targets.                                                                            |
| `engine/verse-regions.mjs`   | `verseRegions`, `verseDivPlugin`                                                                                            | Locate opaque raw verse div regions and install their block token rule before ordinary Markdown interpretation.                                                                                                                        |
| `engine/content-spans.mjs`   | `spanMarkdownPlugin`, `scanSpans`, `renderSpans`                                                                            | Parse bracket spans after recognized links. The scanner returns spans, the exact `.name` inventory and located errors, retaining visible text and attribute positions; rendering preserves inline Markdown and permitted attributes.   |

Inline `.secret` spans preserve their inline content, name classes and
attributes. Site rendering uses a separate show/hide button and content span,
so a link inside the content does not become a nested control. Foundry emits a
focusable inline spoiler: scoped content CSS redacts its text and descendants
until pointer hover or keyboard focus reveals them. Its focus outline and
accessible cue identify the reveal interaction. Native Foundry secret sections
keep their separate controls. Book rendering discards inline `.secret` classes
and prints their content normally, retaining emphasis, links, anchors and a
name's first-use bold. Book secret sections and fences retain their visible labelled
boxes. The span parser's opaque source tokens retain a `secret` boolean from
their parsed classes for preview presentation.
`collectAnchors` includes `secret: true` on secret anchors for destination
presentation. Block and heading secrecy retain their separate scope and
Foundry permission handling.

`scanFigures` retains `line` (1-based caption line), `bodyStart`/`bodyEnd` (0-based, exclusive-end target range), and `close` (last consumed target line), plus caption attributes, kind, label and number. Unnumbered captions have an empty label and consume no number. `collectAnchors` discovers heading, caption, div, poem and span identifiers; `markupAnchorFindings(body)` reports collisions involving non-page identifiers; Foundry maps non-page anchors to the actual containing page UUID. An unnumbered `ref` requires `form="title"` or `form="full"`.

`engine/markup-validation.mjs` provides shared syntax validation:

| Export           | Purpose                                                                             |
| ---------------- | ----------------------------------------------------------------------------------- |
| `markupFindings` | Validate complete Markdown source and return diagnostics for the supplied filename. |

`markupFindings(source, file, syntax?)` masks YAML frontmatter without moving source positions and returns block and alert scanner errors as `{file, line, column, severity, message}` diagnostics. Content lint, Markdown checks and formatting preflight share this validation; malformed files are not rewritten by formatting or Markdown fixes.

`engine/content-alerts.mjs` exposes `ALERT_TYPES`, `scanAlerts(source)` and `renderAlerts(source, target)` and `alertMarkdownPlugin(md)`. The scanner returns `{blocks, errors}`; alert records carry `type`, `id`, `classes`, `attributes`, `title`, `body` and inclusive zero-based `start`/`end` source lines. The renderer produces attributed `aside.alert` wrappers while leaving alert body Markdown in the document's scope. Alert validation and anchor discovery run in site, Foundry and book pipelines.

Alert `title` is the displayed heading override; absent, it defaults to the label in `ALERT_TYPES`. It does not change the alert type’s icon or color.

The `parsed` map accepted by content-index collection is filled by absolute
note path with `{ frontmatter, body, raw, bodyLine?, bodyColumn? }`. Frontmatter
is the authored value before index derivation. `buildCompileCorpus` returns
that map as `parsed` for its document passes. `unclaimedNoteFindings` accepts it
alongside `records`. `locateFrontmatterKey` and `assertNoDeclaredPackage` accept
`raw` in their options to locate findings without opening the note again.

`buildCompileCorpus`, `generatePacksJson` and `compilePacks` accept an optional
`session` bound to their resolved configuration, roots, scope and router.
`prepareContentIndex` also accepts it. Without a session, the existing entry
points derive their own inputs. Generation and pack compilation accept
`reportPreparation` (default true); a coordinating caller may set it false
only after reporting the shared source findings itself.

`engine/content-scripts` exposes `runContext(config, records?, {referenceName}?)`.
It returns the language, encoding and metre context used by run scanning.
`referenceName(target)` supplies the rendering or validation index's current
name for an Address, including dependency targets, or `undefined` when none
resolves. This lookup takes precedence over the local-record fallback and
belongs only to the returned context; shared cached lexical data does not
share a lookup between page or audience views. A metre line whose empty link
label has no resolved spoken text stays unscanned, while the link validator
reports invalid targets independently.

`buildLinkIndex` and `buildContentLinkIndex` accept an optional `foreign` view
from the same session; their diagnostic and routed resolver contracts remain
distinct. `collectAnchors`, `markupAnchorFindings`, `markupFindings`, journal
`splitPages`, Foundry `anchorsOf` and `buildJournalEntry` accept the optional
`syntax` function described above. `buildSiteIndex` and `prepareTreeSqlTables`
accept it in options, and `insertLexicalSections` accepts it in context.
Prepared per-note SQL results carry it to `expandContentTables`. No scan result
is reused for a different source projection.

`prepareSqlTables` accepts sources with an optional `authoredSqlBlocks` count,
set by `joinGeneratedSections`. Subsequent fences are generated event queries
whose stub-inclusive results are identical; only authored fences receive a
stub-inclusion comparison. Query answers and comparisons are cached for one
preparation and kept separate. Its `stubCheck` option chooses which authored
fences are compared: `"every"`, the default, compares each one; `"empty"`
compares only a fence that selects no rows without `allow-empty`, and records
`stubsExcluded: 0` for every other fence. `"empty-including-allowed"` also
compares empty fences that allow an empty result. `prepareTreeSqlTables` passes
`"empty"` for the `public` audience and `"empty-including-allowed"` for `all`.

`prepareSqlTables` also accepts `skip`, default `false`. With `skip: true` it
runs no query. Each fence that passes its own checks records
`skippedSqlResult(block)`, and a fence with its own problem still reports it.
A database passed with `skip: true` is refused with an error.
`prepareTreeSqlTables` accepts `sqlMode`, one of `SQL_MODES`, default
`"answer"`. In `"answer"` mode it runs every query. In `"skip"` mode without `sqlNotes`, it is a
check build's preparation: it opens no database, answers no fence or inline
query, and generates no event view. It passes `skip: true` to
`prepareSqlTables`, reads each inline query as 0 through
`skippedInlineSqlExpressions`, and still prepares the generated sections and
page lists. Its result then carries `sqlMode: "skip"`. Any other `sqlMode` is
refused by `assertSqlMode`.

With `sqlMode: "skip"`, `sqlNotes: [file, ...]` selects note files whose fences,
inline queries and event views are answered. Paths resolve against the working
directory. Unselected notes keep skipped SQL, page lists and non-SQL generated
sections. The returned preparation still carries `sqlMode: "skip"`; it is not
releasable output. A selection with `sqlMode: "answer"` is refused.
`preparePublicationBodies` accepts the same `sqlNotes` option for every audience
pass. A supplied `prepareAudience` callback must use that same selection.
`generatedSectionsFor` accepts `eventOnly`, defaulting to `only`, to restrict
event views while retaining the other generated sections.

`prepareTreeSqlTables` retains the complete record membership when opening a
public database, so derived citations can distinguish hidden notes from
unknown addresses. Only public records contribute rendered sources and links.
`prepareTreeSqlTables(contentBase, { only })`, with one note's file, answers
that note's directives and generated sections and no other note's; its queries
still read the whole corpus, so its results equal that note's in a preparation
of the whole tree.

| Export                        | Contract                                                                                                                                       |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `prepareLinkSqlTables`        | Prepare SQL, page-list and automatic lexical sections for link checking, using one preparation per required source audience.                   |
| `skippedInlineSqlExpressions` | Given `sources`, returns a map from note to query to `{value: 0, skipped: true}` for every inline SQL query in `sources`, without running one. |
| `SQL_MODES`                   | The frozen list of SQL modes, `["answer", "skip"]`.                                                                                            |
| `assertSqlMode`               | Returns nothing for a member of `SQL_MODES` and throws `Unknown SQL mode` for any other value.                                                 |

`engine/sql-tables.mjs` exports `prepareLinkSqlTables(contentBase, options)`.
Its options are `config`, `skipDirectories`, complete `records`, the shared
`parsed` map, `foreignIndex` and optional `prepareAudience(audience)` callback. The callback supplies the bound session's existing `public` or `all` preparation. It returns prepared tables with `pageLists`
and `inline` maps, or `undefined` when no source needs a directive or automatic
lexical section. Public
sources use public rows; GM sources use all rows. Query results remain local
to each audience preparation, and the caller’s records remain complete for
checking authored references. Unresolved derived citations retain the
renderer’s plain-label behavior.

`generatedSectionsFor(db, records, contentBase, options?)` accepts complete
lineage records as `options.all` (default `records`). Its result includes
`lexical`, a map from note file to `LexicalSection[]`, beside `sections`,
`views` and `derived`. `attachGeneratedSections(prepared, generated)` places
those lists on each note's prepared results as `lexical`; body expansion
inserts them alongside the prepared directives.

## Dictionary and glossary rows

The wildcard engine subpath exposes
`@heroiclands/package-build/engine/dictionary-rows` for deriving the
`dictionary` and `terms` SQL relations from content-index records:

| Export                  | Signature                                                                 | Returns                                     | Use it when                                                                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DICTIONARY_COLUMNS`    | `const DICTIONARY_COLUMNS`                                                | A readonly list of column names             | Declaring the schema of a language's dictionary.                                                                                                              |
| `TERM_COLUMNS`          | `const TERM_COLUMNS`                                                      | A readonly list of column names             | Declaring the schema of owner-specific glossary terms.                                                                                                        |
| `ETYMOLOGY_KEYS`        | `const ETYMOLOGY_KEYS`                                                    | A readonly list of keys                     | Reading the structure of a dictionary word's etymology.                                                                                                       |
| `dictionaryLetter`      | `dictionaryLetter(text)`                                                  | `string`                                    | Deriving a heading letter from a sort key.                                                                                                                    |
| `dictionaryEntryAnchor` | `dictionaryEntryAnchor(language, name, wordClass?, sense?)`               | `string`                                    | Deriving the stable entry anchor for a word in a language's dictionary.                                                                                       |
| `dictionaryAndTermRows` | `dictionaryAndTermRows(records, all?, { audience, privacyRecords } = {})` | `{ dictionary: object[], terms: object[] }` | Deriving dictionary words and glossary terms for the selected records. The optional privacyRecords input supplies original memberships for visibility checks. |
| `serializeRows`         | `serializeRows(rows)`                                                     | `string`                                    | Writing deterministic JSON Lines with keys sorted at every depth.                                                                                             |
| `pluralOf`              | `pluralOf(word, grammar)`                                                 | `string \| null`                            | Deriving a noun's plural: its own `plural`, else the first `grammar.plural` row whose ending fits.                                                            |
| `pluralByRule`          | `pluralByRule(form, grammar)`                                             | `string \| null`                            | Deriving the plural the `grammar.plural` rule gives any form, whatever its class: the first row whose ending fits.                                            |

`dictionaryEntryAnchor` takes the language's canonical Address and the
word's form. Its `word-` anchor is derived from the full SHA-256 digest of
that language and the NFC-normalized form, with case and accents preserved.
This is the shared spelling target. For an entry in a group, pass its class
and, when declared, its sense to derive its distinct entry target. A single
entry uses the shared spelling target, including an entry inherited from an
ancestor.

`records` is the selected audience; `all` supplies the complete record set for
language and ownership resolution. Unmarked dictionary rows omit the optional
`sense` and `native` keys; declared senses retain them. `DICTIONARY_COLUMNS`
includes both keys, and the SQL relation supplies `NULL` when they are absent.
A dictionary word takes its sort key and
pronunciation from the language's word declaration. A glossary entry can
supply its own sort key and pronunciation, using the dictionary word's
values where unstated.

A term naming a dictionary word carries its `class` and a `word` Address
linking to its dictionary entry. The target is in the resolved language's
dictionary when that language has own words; otherwise it is in the visible
language that defines the word. The term's `language` stays resolved to the
owner or entry's language. Without an entry's `definition`, its `senses`
contain every dictionary gloss sense with
an empty `bodies` list. With a definition, that owner's meaning is the sense
instead. A rank or office of the same owner contributes its distinct
descriptions after the dictionary senses; the owner's definition replaces
both. Ranks, offices and terms outside the dictionary carry their source
bodies. `common` belongs to
glossary entries and `terms`, with each owner's choice kept on that owner's
row. The [format
reference](reference/format-details.md#dictionaries-and-glossaries) defines
all columns and the rules for culture reach and ranks. The `cultures` list
records associations for custom queries. Automatic Glossary sections select
only their owner's explicitly declared `data.glossary` entries. A custom
view can also select reached rank and office rows, keeping common marks only
on its owner's own rows.

Dictionary rows carry `plural`, the noun's nonempty explicit plural or its
listed language's first matching literal suffix replacement, and `verbs`,
that language's stated `{invariant: true}` or six-person pattern, otherwise
null. These optional facts use no ancestor grammar and perform no word-rule
validation. The raw `words` relation's `plural` remains the authored value.
Dictionary SQL types are projected only for that relation, retaining its
etymology struct, sense list, usage list and integer depth even when all
optional grammar values are null.

`@heroiclands/package-build/engine/language-terms` exposes the person
descriptors used by the schema, SQL pattern type and head table:

| Export               | Signature                  | Returns                        | Use it when                                                                                  |
| -------------------- | -------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------- |
| `VERB_PERSON_FIELDS` | `const VERB_PERSON_FIELDS` | Readonly inner-key descriptors | Reading the six present person names, labels and ending-string shapes in presentation order. |

`serializeRows` returns the empty string for no rows; otherwise each object
occupies one line and the file ends with a newline.

## Dictionary and glossary layouts

`@heroiclands/package-build/engine/dictionary-layout` renders SQL results as
Markdown for the dictionary or glossary on its owner's note:

| Export                    | Signature                         | Returns                    | Use it when                                                                                                  |
| ------------------------- | --------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `LAYOUT_REQUIRED_COLUMNS` | `const LAYOUT_REQUIRED_COLUMNS`   | Required columns by layout | Checking the columns a dictionary or glossary query must select.                                             |
| `COMMON_MARK`             | `const COMMON_MARK`               | `string`                   | Reading the mark a common glossary entry opens with.                                                         |
| `DICTIONARY_ENTRY_CLASS`  | `const DICTIONARY_ENTRY_CLASS`    | `string`                   | Identifying generated headword spans that are native dictionary targets in Foundry.                          |
| `LEXICAL_LINK_CLASS`      | `const LEXICAL_LINK_CLASS`        | `string`                   | Identifying the links an entry writes, which a site sets as text where they lead nowhere a reader can reach. |
| `dictionaryEntryPlugin`   | `dictionaryEntryPlugin(md)`       | `void`                     | Registering native dictionary headword rendering on the Foundry Markdown parser.                             |
| `renderDictionary`        | `renderDictionary(result, opts?)` | `string`                   | Rendering a language's words with classes, etymology, senses and citations.                                  |
| `renderGlossary`          | `renderGlossary(result, opts?)`   | `string`                   | Rendering an owner's glossary entries, ranks and offices.                                                    |

`result` is `{ columns: string[], rows: object[] }`. Both layouts require
`name`, `senses` and `usage`; a missing column throws an error naming it.
`LayoutOptions` accepts `linkable(ref)`, `sectionLevel`, `addressContext`,
`labelOf(address)`, `showKey` (`true`, `false` or `"only"`), `pageLanguage`, `pageOwner`,
`verbs` and `entryAnchors` (default `true`). These control link availability, letter-heading level,
Address resolution, labels, the abbreviation key and the language whose tag
is omitted. `entryAnchors` controls canonical dictionary headword targets;
custom SQL dictionary views set it to `false`, leaving those targets to the
language's automatic Dictionary section. A dictionary marks nothing common;
a glossary prints the mark and its explanation when a selected term carries
`common: true`.

A dictionary entry has a stable word anchor. A glossary headword with a
`word` Address links to that entry, and its `class` prints beside the language
tag. Glossary rows sharing a headword and language combine into one entry;
identical senses print once with all their source bodies. Dictionary-derived
senses carry no body label. Dictionary entries print their `field` in italic
parentheses and their etymology in brackets.

Nouns print their optional `plural` beside the class. Each represented
language's optional `verbs` column supplies one table after the key and
before the first letter, with empty endings shown as "unchanged". For an
automatic dictionary, `options.verbs` supplies the owning language's pattern
even when its own words contain only excluded classes. The existing
nonempty-own-words gate still applies. `showKey: false` suppresses the key
and verb table while retaining entries; `showKey: "only"` prints the
abbreviation key alone. With the default or `showKey: true`, a stated pattern
still prints when the result needs no abbreviation key. Each head-enabled
result prints its represented languages' tables independently.

`pageOwner` is the containing page's canonical note Address. A glossary omits
a sense's body label only when every contributing row belongs to that page
and attributes the sense solely to itself. Other bodies and shared senses
keep their labels. Without `pageOwner` or a selected `owner` column, all body
labels remain.

`DICTIONARY_ENTRY_CLASS` is `"dictionary-entry"`. The Foundry parser's
`dictionaryEntryPlugin` promotes the marked headword at the start of a
dictionary paragraph to an inline native H6 heading in a div container. It
keeps the containing journal page. Site and book rendering retain the
headword's span and paragraph. `anchorsOf` maps this dictionary target to
its containing page's UUID with the word fragment; generic authored spans
keep their containing-page behavior.

`LEXICAL_LINK_CLASS` is `"lexical-ref"`. Every link an entry writes to
another note, a citation, a headword's link to its dictionary word or a
wikilink in a gloss, carries it as an attribute. A site build sets such a link
as its text when the target is a page a reader cannot reach.

## Automatic dictionary and glossary sections

`@heroiclands/package-build/engine/lexical-sections` derives and inserts the
same automatic lists for the site, Foundry journal, book and published index:

| Export                  | Signature                                                                                                      | Returns                               | Use it when                                                       |
| ----------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ----------------------------------------------------------------- |
| `LEXICAL_SECTIONS`      | `const LEXICAL_SECTIONS`                                                                                       | A frozen list of section declarations | Reading section headings, accepted anchors and frontmatter gates. |
| `hasLexicalEntries`     | `hasLexicalEntries(frontmatter)`                                                                               | `boolean`                             | Checking whether a note supplies automatic lexical content.       |
| `lexicalSectionsFor`    | `lexicalSectionsFor(records, all?, { audience } = {})`                                                         | `Map<string, LexicalSection[]>`       | Deriving lists keyed by their owner's canonical Address.          |
| `insertLexicalSections` | `insertLexicalSections(markdown, sections?, { authored, lineMap, generatedFrom, syntax, headingMarker } = {})` | `{markdown, lineMap, generatedFrom?}` | Inserting lists while preserving authored text and source lines.  |

Each registry declaration has `slug`, `heading`, `aliases`, `dataKey` and
`types`, whose entries have `type` and an optional `subType`. The Dictionary
declaration applies to `skill`/`language` notes with nonempty `data.words`,
and accepts `dictionary` and `lexicon` heading anchors. The Glossary
declaration applies to cultures (`lore`/`culture`) and affiliations with
nonempty `data.glossary`, and accepts `glossary`. `hasLexicalEntries` reads
these same type and nonempty-array gates; it does not validate the authored
body.

`records` is the visible audience; `all` supplies complete lineage records.
Each `LexicalSection` has `slug`, `heading`, `aliases`, a query-shaped
`result: {columns, rows}` and dictionary-layout `options`. Dictionary rows
cover the language's full dictionary; glossary rows select its owner's
explicit entries only, including a rank or office only when named there.
A qualifying words declaration containing only excluded word classes still
produces its Dictionary heading, without entries or a key.

`insertLexicalSections` takes the body after authored directives expand.
Pass the original body as `context.authored` together with the expansion's
line map, so generated headings cannot select or end an authored section.
Without `authored`, the helper treats `markdown` as its source. It inserts a
list at the end of the first matching authored anchored section, after its
text and before the next authored heading at the same or a higher level.
Headings inside comments, raw HTML, literal code or named blocks do not select
sections.
Without that heading, it appends an H1 with the section's canonical anchor.
Letter headings sit one level below the containing heading, up to H6. The
optional context is `{authored?, lineMap?, generatedFrom?, syntax?, headingMarker?}`.
The site renderer supplies `headingMarker` to identify an inserted lexical
heading; it is omitted when no marker is needed. The returned line map keeps
authored positions, marks inserted lines as generated and adjusts the start
of appended nonlexical sections. It leaves the supplied line-map array
unchanged.

## Glossary term validation

The wildcard module `@heroiclands/package-build/engine/culture-reach`
exposes the term lookup used for glossary validation;
`@heroiclands/package-build/engine/glossary-entries` exposes its findings:

| Export          | Signature                                             | Returns                 | Use it when                                                                                     |
| --------------- | ----------------------------------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------- |
| `noteTerms`     | `noteTerms(index, note, entry?)`                      | `Map<string, string[]>` | Reading eligible dictionary words and reached rank or office descriptions by NFC name.          |
| `checkGlossary` | `checkGlossary(note, { index, addressContext } = {})` | `GlossaryFinding[]`     | Checking the meanings and language references of a culture's or affiliation's glossary entries. |

`noteTerms` selects words from the entry's resolved language and its
ancestors; without `entry`, it uses the note's own resolved language. It also
includes ranks and offices that reach the note. `checkGlossary` returns
located findings for entries naming no language, duplicate names, invalid
pronunciations and entries without a definition that match neither a word in
their resolved language nor a reached rank or office. A definition repeating
the only sense it replaces produces a warning. With no `index`, the check
validates only what the note states locally.

## Built-piece resolution

The wildcard engine subpath `@heroiclands/package-build/engine/word-rows`
exposes the built-piece resolvers.

| Export         | Signature                | Returns                             | Use it when                                                                  |
| -------------- | ------------------------ | ----------------------------------- | ---------------------------------------------------------------------------- |
| `pieceGlosses` | `pieceGlosses(...datas)` | A lookup returning a string or null | Resolving a word's built pieces for lint, word rows or dictionary etymology. |

Pass language `data` objects nearest first, in `lineageChain` order. Each
language contributes words, affixes and elements, in that order. Words and
affixes supply `gloss`, including an affix matched by its `front` form. Elements
supply `sense` and match their `form` and `variants`. Exact matches across the
lineage precede matches without joining hyphens; case and accents are preserved.
For a closing ending, the fallback excludes link elements and their variants,
while words, affixes and other elements remain eligible. A missing gloss returns
`null`.

`builtPieceResolver({ languages, dataOf, keyOf? })` returns a function
`resolvePieces(row, language)`. Use it for words or register rows whose `built`
list mixes strings and `{form, language}` pieces. The authoring rules and
register examples are in the
[detailed format reference](reference/format-details.md#a-languages-register-sounds-and-history).

The reader supplies:

- `languages`: an iterable of known language keys. The resolver reads their
  `data.tongues` to find the sources named by foreign tongue tags.
- `dataOf(key)`: the language's `data` object, or `undefined` for an unknown
  key. Return `{}` for a known language with no data. Its `family` points to
  its parent language; each selected source follows its own complete lineage,
  stopping at a missing language or a cycle.
- `keyOf(value)`: an optional callback returning a language key or `undefined`
  from a piece's `language`, a tongue's `language`, or a language's `family`.
  The default accepts nonempty strings. Supply a callback for decoded Address
  values, and use the same keys for `languages`, `dataOf`, and the containing
  `language` argument.

An explicit piece language takes precedence over the row default. For string
pieces, `translation` always selects the containing language, even when
`data.tongues` declares that tag with another language. Otherwise a matching
tag's `language` supplies the default. Without that source, `other:<tongue>`
and `exonym:<tongue>` select the unique language named by the suffix's plain
tag across `languages`; a missing or ambiguous source stays unresolved. Other
rows use the containing language. Each source uses `pieceGlosses` with its own
lineage; an unmatched explicit source does not search the containing language.

The returned array contains `{form, language, gloss}` in authored order.
`language` is the selected source key, including when an ancestor supplies the
gloss, or `null` when no source key resolves. `gloss` is a string or `null`
when that source has no match. A missing language's data also produces a null
gloss while retaining its selected key. A missing or non-list `built` returns
an empty array; entries without a nonempty string form are skipped. The
resolver returns values, not validation findings.

```js
import { builtPieceResolver } from "@heroiclands/package-build/engine/word-rows";

const local = "demo-note-skill-locallng";
const borrowed = "demo-note-skill-borrowlng";
const data = new Map([
  [
    local,
    {
      tongues: [{ tag: "translation", language: borrowed }],
      words: [{ form: "shared", gloss: "local word" }],
    },
  ],
  [
    borrowed,
    {
      words: [{ form: "shared", gloss: "borrowed word" }],
    },
  ],
]);
const resolvePieces = builtPieceResolver({
  languages: data.keys(),
  dataOf: (key) => data.get(key),
});
const pieces = resolvePieces(
  {
    tongue: "translation",
    built: ["shared", { form: "shared", language: borrowed }],
  },
  local,
);
// pieces: [
//   { form: "shared", language: local, gloss: "local word" },
//   { form: "shared", language: borrowed, gloss: "borrowed word" },
// ]
```

### `engine.encoding`

Browser-safe compilation of an encoding document with separately resolved font glyph codes;
see [encoding text](encoding-core.md). No files are read. Text errors expose a
UTF-16 `offset` and one-based code-point `line` and `column`; definition errors
expose their schema `key`.

| Export            | Signature                             | Returns              | Use it when                                                                         |
| ----------------- | ------------------------------------- | -------------------- | ----------------------------------------------------------------------------------- |
| `EncodingError`   | `new EncodingError(message, details)` | error                | locating a schema fault or unidentified character                                   |
| `compileEncoding` | `compileEncoding(data, options?)`     | compiled encoding    | validating executable document mappings and rules                                   |
| `compileRows`     | `compileRows(definition, metadata?)`  | internal row program | executing captured row-conformance fixtures; application inputs use compileEncoding |
| `validateSource`  | `validateSource(enc, text, options?)` | void                 | validating guide spelling and sound coverage, or logographic source syntax          |
| `encodePieces`    | `encodePieces(enc, text, options?)`   | piece array          | retaining original UTF-16 `start` and `end` offsets while encoding                  |
| `encodeText`      | `encodeText(enc, text, options?)`     | string               | encoding exactly by rows and inline codes                                           |
| `decodeText`      | `decodeText(enc, text, options?)`     | string               | decoding by longest output matches                                                  |
| `verseEnd`        | `verseEnd(enc, kind)`                 | string or undefined  | reading the native text a verse stanza or canto end writes when it draws its mark   |
| `markerFree`      | `markerFree(enc, kind)`               | boolean              | asking whether an encoding leaves the capital or ordinal marker control unwritten   |

Exact sound encodings require `sounds`, the configured language note's
`data.sounds.letters` subset of Pronouncing Thalorna. Each allowed sound has
one visible or shared invisible form in `mappings`. The inventory selects canonical spellings such as `[a, e, ai]`; complete
guide rows are also accepted. The guide determines
longest tokens, marks and separators before the language subset is checked;
a language cannot supply a different pronunciation or a vowel reading of `y`.
Stress, rising and falling tone, and compound boundaries use shared controls.
`decodeText` reverses the
choices without lexical recovery. Logographs explicitly select
`rules.roundTrip: none` and return all registered readings, using `[sun | day]`
for multiple readings. Literal `zxx` codage requires no sound inventory.

`engine/encoding-standard` exports `SHARED_SOUNDS` (IPA keys with `roman`,
`ipa`, `kind`, `code` and `invisible`), `SHARED_SOUND_CONTROLS` (`stress`, `compoundBoundary`,
`toneRising`, `toneFalling` and the reserved `legacyShort`),
`SHARED_SOUND_CODES` (all sound aliases plus `STRESS`, `SHORT`,
`COMPOUND_BOUNDARY`, `TONE_RISING` and `TONE_FALLING`), and
`validateGuideSounds(letters)`, which
returns inventory finding messages for canonical spelling references or guide rows. Consumer guards derive their inputs from
the actual guide at runtime. See [Encoding text](encoding-core.md).

`engine/encoding-sounds` exports `guideSoundAt(text, at = 0, bound = text.length,
fail?)` for reading one global guide token without a font or language inventory.
It returns `{from, plain, end, roman, ipa, kind, vowel, stress, tone}` or `undefined`
for punctuation. Positions use UTF-16 offsets; `plain` keeps input case without
stress, separation or tone marks, and `roman` is the guide's spelling. `stress`
records an explicit acute; `tone` is `toneRising`, `toneFalling` or undefined.
Tone implies stress only when the word has no acute. `vowel`
is false for consonantal `y`. Invalid sound spellings throw an error with
`offset`, or call the supplied throwing `fail(offset, message)` callback.

`checkLanguageData` uses this reader for explicit vowel positions: each harmony
member and nonempty `sounds.skeleton[].between` is one complete guide vowel
unit. `sounds.syllables.vowelPairs`, `sounds.edges` with `edge: vowelPair`, and
`naming.edges` with that edge accept sequences of those units. Harmony partners
also belong to the declared harmony and its front set. Shape and unknown-key
findings come from `lintNote` with `NOTE_SCHEMAS` and `NOTE_VOCABULARY`; its
language check also includes these semantic findings. Written finals export
only `final`; the `marks` relation contains authoritative guide-note rows.

### `engine.encodingLanguage`

Pure language-aware conversion takes a compiled encoding and optional plain
`lexicon: {language, data}` from `serializeLexicon`. The build and browser use
the same functions. Findings retain input offsets; an encoding refusal returns
no partial encoded output. Sound encodings use direct sound choices even when
a lexicon is supplied. Logographs use lexical writings and return every
registered reading of a shared sign.

| Export               | Signature                                 | Returns                    | Use it when                                              |
| -------------------- | ----------------------------------------- | -------------------------- | -------------------------------------------------------- |
| `encodeWithLanguage` | `encodeWithLanguage(enc, text, options?)` | `{text, pieces, findings}` | encoding sound choices or logographic native writings    |
| `decodeWithLanguage` | `decodeWithLanguage(enc, text, options?)` | `{text, findings}`         | decoding sounds directly or listing logographic readings |

`encodeWithLanguage` accepts `[chen]{sense=frost}` in raw Roman input. The
shared span attribute grammar allows quoted values and presentation children.
The marker selects exactly one matching lexical entry across its classes;
unknown, duplicate, empty or invalid markers are errors. A selection covers
one complete lexical form, including an authored multiword form or supported
variant or derivation. It cannot cross a line break, contain literal codage or
another language run, nest another selection, or select part of a word.
Native selection preserves spelling, case, font and glyph validation.
A selected entry with no `native` or `built` writing is written by the
encoding's rows, with no finding, when the encoding accepts a letter and the
rows can write the form. Otherwise, or when the selected lookup is ambiguous,
the result carries the finding that the selected sense has no writing.

`writingsOf(data, enc, font).word(form, sense?)` applies the marker at its
existing exact/NFC, variant, folded and derived lookup stage. A successful
selection includes `selected`, the actual lexical entry, alongside its writing
or missing-writing result. Invalid selections return `{selectionError}` and
never retry as an unselected form. The optional marker participates in the
lookup cache. An unselected form retains native-agreement and ambiguity rules.

A renderer that already projects Markdown supplies
`options.selections: [{from, to, sense, sourceOffset, sourceEnd, problem?}]` with
logical Roman `text`. `from` and `to` delimit the complete visible form in
UTF-16 units. `sourceOffset` and `sourceEnd` delimit the authored marker value
in the original source; `problem` retains an invalid span's structural finding.
`plainRomanRun` and `plainRomanVerse` return these `selections` alongside
`text`, `offsets` and projected `spans`. They remain separate from language,
font and encoding ownership. `romanInput(source)` supplies the same projection
for raw converter input and preserves unmarked input bytes. These exports are
available from the `engine/roman-run` and `engine/roman-verse` subpaths.

Encoded `pieces` refer to logical projected text. With explicit selections,
a selection finding has a logical `offset` and an authored `sourceOffset`;
callers locate that source offset in their full source. With raw author input,
findings refer directly to the authored input, with UTF-16 offsets and
one-based code-point columns. `romanInput` provides the source map for callers
that also need to locate individual encoded pieces.

Decoding a distinguishable declared sense returns canonical
`[chen]{sense=frost}` author text. Readers see `chen`; presentation projections
omit the marker. Genuine aliases of the same native writing remain explicit
alternatives, such as `[[chen]{sense=emperor} | [chen]{sense=frost}]`.
Unmarked entries retain their ordinary decoded spellings. Immutable
`⟦codage⟧` decodes as normalized literal codage even when its glyph has a
lexical sense. Accentual scanning counts only the visible form's nuclei and
uses the selected entry's class for the existing optional-beat rules.
`lineBeats(text, book, selections?, context?)` from `engine/verse-metre` accepts
raw selection markup or explicit logical ranges. Raw scopes must agree with
the book's language key or configured tag. Optional `context: {enc?, font?}`
supplies the caller's authoritative encoding and face; omitted `enc` means
Roman/default, and an omitted `font` supplies no face for a scope to claim.
Explicit ranges carry their adapter's grammar and scope refusals in `problem`.
Invalid selections throw a `LexicalSelectionError` with an authored UTF-16
`sourceOffset`. Token adapters retain shared-parser problems and attribute
origins, including duplicate keys. `metreFindings` resolves a verse's encoding
and default face from the caller's compiled `encodings` and `contentPackage`
when supplied. Its public errors and warnings use one-based code-point columns;
`scanRuns` merges them with its independently normalized content findings,
and `renderRuns` normalizes authored findings at its own public boundary.

### `engine.encodingNotes`

Node-side document resolution reads encoding records from the content index
and glyph codes from the selected font's `fonts.json`. It opens no font encoding
files and enforces no encoding-file release floor. Diagnostics retain the
note or font manifest's own source position.

| Export                 | Signature                                        | Returns                              | Use it when                                                   |
| ---------------------- | ------------------------------------------------ | ------------------------------------ | ------------------------------------------------------------- |
| `encodingAddress`      | `encodingAddress(value, contentPackage?)`        | string or undefined                  | resolving a document Address with default type doc            |
| `encodingData`         | `encodingData(data)`                             | plain executable data                | separating ordinary document metadata                         |
| `fontCodes`            | `fontCodes(fonts, font)`                         | code-to-Unicode object               | reading only the selected font's published glyph codes        |
| `encodingsFromRecords` | `encodingsFromRecords(records, config?, fonts?)` | `{encodings, definitions, findings}` | compiling addressed documents and preparing serialized inputs |

### `engine.encodingLexicon`

Node-side note projection and validation. `serializeLexicon` emits only word,
affix, grammar and name-register data read by conversion; the result contains
no Maps or callbacks.

| Export                  | Signature                                                            | Returns                          | Use it when                                                                          |
| ----------------------- | -------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------ |
| `lexiconsFromRecords`   | `lexiconsFromRecords(records, config?)`                              | Map                              | projecting language words, including nearest complete inherited definitions          |
| `languageRecordsByName` | `languageRecordsByName(records, { languages, contentPackage } = {})` | Map                              | finding each configured language note                                                |
| `languageNoteFindings`  | `languageNoteFindings(config, records)`                              | findings                         | locating configured language notes or Roman inventories that are missing             |
| `serializeLexicon`      | `serializeLexicon(lexicon)`                                          | plain JSON object                | supplying converter input to a browser or another process                            |
| `encodingFor`           | `encodingFor(ctx, { enc, font, lang } = {})`                         | selected conversion or undefined | choosing an addressed document, its face and optional language lexicon               |
| `fontProblem`           | `fontProblem(encoding, font)`                                        | string or undefined              | explaining an unsupported face choice                                                |
| `lexiconEntries`        | `lexiconEntries(ctx, { lang, enc, font, derived })`                  | entries or problem               | listing authored or derived forms with own, parts or row spellings                   |
| `checkLexiconNatives`   | `checkLexiconNatives(note, ctx)`                                     | findings                         | validating encoding, face, duplicate slots and visible native code points            |
| `checkEncodingLexicon`  | `checkEncodingLexicon(note, ctx)`                                    | findings                         | checking every authoritative word and name against its language's encoding documents |
| `NATIVE_COLUMNS`        | constant                                                             | column names                     | reading the natives SQL projection, including its enc column                         |
| `nativeRows`            | `nativeRows(records)`                                                | rows                             | projecting authored native entries in source order                                   |

## `./convert`

### Browser conversion

`@heroiclands/package-build/convert` exports:

| Export         | Signature                                    | Returns                                                               |
| -------------- | -------------------------------------------- | --------------------------------------------------------------------- |
| `encode`       | `encode(data, language, text, options?)`     | Converted text, findings and source pieces for a language.            |
| `decode`       | `decode(data, language, text, options?)`     | Roman text and findings.                                              |
| `checkRoman`   | `checkRoman(data, language, text, options?)` | Original-input lexical membership findings and explicit check status. |
| `validateData` | `validateData(data)`                         | The validated format-2 data.                                          |

Its module graph uses no Node built-in and can be bundled for
a browser without shims. Load the module's [format-2 data file](reference/format-details.md#converter-data-format)
once and treat it as read-only.

```js
import { encode, decode, checkRoman, validateData } from "@heroiclands/package-build/convert";
const data = validateData(await (await fetch("data/converter.json")).json());
const native = encode(data, "aelw", "say", { enc: "aelwsemaronenc" });
const roman = decode(data, "aelw", native.text, { enc: "aelwsemaronenc" });
const inferred = encode(data, null, "say", { enc: "aelwsemaronenc" });
```

Both functions take `(data, language, text, options?)` and return
`{text, findings}`; encoding with a language also returns source-positioned
`pieces`. `options.enc` selects a consumer-authored encoding document, which
supplies its language and font. An explicit language must agree with that
document; a null or omitted language infers it and uses its lexical inputs.
`options.font` must agree with the encoding's font; `options.verse` asks the
encoder to interpret verse structure. An omitted `enc`, or `enc: "default"`,
preserves the Roman text. Conversion without lexical inputs validates encoding
rows directly and refuses a lexical selector that names no entry.

Language conversion uses the same pure `encodeWithLanguage` and
`decodeWithLanguage` functions as the build. Codes-only templates with lexical
inputs resolve native words before validating remaining source spans with
`encodePieces`; alphabetic templates retain whole-input Roman validation before
native overrides. Literal payloads and unsupported residual characters remain
validated. Recorded native writings and parts precede encoding rows, and decoding
can recover an unmarked word from
the lexicon. An unknown word gives a positioned finding. A bare refusal
returns empty text and an error finding. Findings carry `severity`, `message`,
`offset` (UTF-16), and one-based Unicode-code-point `line` and `column`.
Invalid data, unknown languages and unknown encoding selections throw an
error before conversion. `validateData(data)` returns the validated data or
throws; it opens no files.

### Checking Roman lexical membership

`checkRoman(data, language, text, {enc}?)` returns `{language, checked, findings}`.
An explicit language selects its lexical inputs even without an encoding, or
with `enc: "default"`. A null or undefined language is inferred from a selected
non-default encoding. Encoding references and language agreement follow the
same rules and throw the same selection errors as conversion.

Without a selected language, `language` is null and `checked` is false. A
selected language with no serialized lexicon also returns `checked: false`.
Both return an empty findings list: **unchecked does not mean known**. A supplied
empty lexicon is checked and accepts no words containing letters. Checked means
that membership was tested, not that spelling, grammar or encodability passed.

Each finding has `kind: "unknown-word"`, `severity: "warning"`, the original
`word`, the publisher's lexical `message`, and `offset`, `line`, `column`.
Offsets count UTF-16 code units in the original input; lines and columns are
one-based, with columns counting Unicode code points. Each unknown folded word
is reported once, at its first occurrence. The check shares the publisher's
NFC/case folding, curly-apostrophe folding, forms, variants, regular derivations,
phrase words, and non-translation registered name words. Compounds are split
only when not accepted whole; digit-only tokens are ignored.

Literal codage from `⟦` through `⟧` (or the end of unfinished input) is masked
without moving offsets. Lexical sense spans project to their visible form through
`romanInput`; their marker text is not vocabulary. Other unmarked input is raw
text. Encoding remains responsible for invalid selectors, malformed literals
and source-syntax errors. Run this optional
check on the **original Roman input**: lossy encodings can map an unknown word
and a known word to the same native text, so decoding the result cannot prove
original membership. Calling the check does not change encoding or decoding.

```js
const lexical = checkRoman(data, "aelw", input, { enc: "aelwsemaronenc" });
const converted = encode(data, "aelw", input, { enc: "aelwsemaronenc" });
// Present lexical.checked and lexical.findings separately from converted.findings.
```

The pure `engine/word-book.mjs` leaf owns `wordBook(language, data)`,
`registeredNameWords(data)`, `unknownWords(text, book, said?)`,
`unknownWordMessage(word, language)` and `maskLiteralCodage(text)`.
`engine/run-words.mjs` assembles books from indexed records and re-exports its
existing helpers; publisher and browser use the same membership implementation.

The Node-side `engine/converter-data.mjs` module prepares these inputs from an
indexed package:

| Export               | Signature                                               | Returns                                                                       |
| -------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `buildConverterData` | `buildConverterData(config, records)`                   | Format-2 converter data from the build context.                               |
| `writeConverterData` | `writeConverterData({ config, packageBuild, records })` | `{path, data}` when the optional output is configured; otherwise `undefined`. |

The content run scanner reports diagnostic columns in Unicode code points.
Its run offsets, run columns and SQL `runs.column` values retain UTF-16 source
units. Encoding-file diagnostics retain their own file and position.

An omitted or null language is inferred from the selected encoding document,
including its lexical native overrides and decoding recovery. Short document
references resolve in `data.contentPackage`; foreign encodings require their
full canonical Address. Use the pure engine's `encodeText` and `decodeText`
when conversion must ignore vocabulary, as the CLI commands do.

### `engine.vehicleAppearance`

The `vehicleAppearance` namespace exposes `drawVehicleAppearance(data, profile, seed, locomotion)`, which returns a new appearance record with missing eligible fields drawn from the culture profile. The selected locomotion must be declared on the vehicle. An exact family row takes precedence over the mode-only row; a missing or ambiguous match throws. Authored fields remain in the result. The function does not mutate its inputs.

`vehicleAppearance` also exposes `VEHICLE_LOOK_VOCABULARY`, `checkVehicleAppearance(note)`, and `checkVehicleAppearanceProfile(note)`. The checks return located findings for authored vehicle appearance and culture profiles.

| Export                          | Signature                                                | Returns                    | Use                                           |
| ------------------------------- | -------------------------------------------------------- | -------------------------- | --------------------------------------------- |
| `VEHICLE_LOOK_VOCABULARY`       | constant                                                 | Closed words and meanings. | Describe vehicle looks.                       |
| `checkVehicleAppearance`        | `checkVehicleAppearance(note)`                           | Located findings.          | Validate a vehicle's look.                    |
| `checkVehicleAppearanceProfile` | `checkVehicleAppearanceProfile(note)`                    | Located findings.          | Validate a culture's vehicle profile.         |
| `drawVehicleAppearance`         | `drawVehicleAppearance(data, profile, seed, locomotion)` | A new appearance record.   | Draw missing eligible look fields explicitly. |

### `engine.vehiclePrompt`

Compose a full-vehicle picture prompt from explicit note data and resolved items.

| Export                  | Signature                                               | Returns                                  | Use                                                                                           |
| ----------------------- | ------------------------------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------- |
| `vehiclePromptFromData` | `vehiclePromptFromData(data, items?, sources?, index?)` | Positive and optional negative channels. | Compose a vehicle picture prompt; supply the link index to validate item art.                 |
| `checkVehiclePortrait`  | `checkVehiclePortrait(note, { index } = {})`            | Located findings.                        | Validate a stored picture record and its freshness; supply the link index to resolve artwork. |

### Original artwork inputs

`createContentSession` acquires configured artwork archives before deriving its
index. Its master map is available to renderers until `await session.dispose()`.
`indexRecordsFor` requires prepared artwork records when archives are configured;
`indexRecordsWithArtwork` prepares and disposes a session for asynchronous callers.
Local master roots remain available to synchronous callers.

| Export                    | Signature                                 | Returns             | Use                                                                                                                   |
| ------------------------- | ----------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `privateArtRoots`         | `privateArtRoots(config)`                 | `string[]`          | Read declared local master and component roots for input/output separation checks. Archive sessions are not included. |
| `indexRecordsWithArtwork` | `async indexRecordsWithArtwork(options?)` | `Promise<object[]>` | Resolve archive originals, derive records, copy parsed notes into `options.parsed`, and dispose the session.          |

Import these from `engine/art-inputs` and `engine/art-index-input` respectively.
`indexRecordsWithArtwork` accepts the `indexRecordsFor` options. With archives,
it passes configuration, content/assets roots and skip directories to a new
session. Findings append to `options.problems`; without that array, findings
throw a located error. Without archives it delegates directly to `indexRecordsFor`.
The returned records do not retain live archive files; rendering uses a content
session and disposes it after readers finish.

### Picture packages

A package accepts masters addressed in a picture package it declares under
[`art.packages`](configuration.md#artpackages). Import these from
`@heroiclands/package-build/engine/art-packages`.

| Export                     | Signature                                                                                                                        | Returns                                  | Use                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `artPackageNames`          | `artPackageNames(config)`                                                                                                        | `string[]`                               | Read the declared picture packages, in declaration order.                                                                                                                                                                                                                                                                                                                                                                         |
| `fetchArtPackageIndexes`   | `async fetchArtPackageIndexes(config, { fetch, cacheDir } = {})`                                                                 | `Promise<number>`                        | Fill the cache with every pinned index through the verified download cache. A digest mismatch or failed download throws a located error at the entry.                                                                                                                                                                                                                                                                             |
| `bindDependencyMasters`    | `bindDependencyMasters(collected, config)`                                                                                       | `object[]`                               | Bind each picture-package master to its indexed row, whose creator, license, AI status, alternative and dimensions its public record carries. A missing row or a metadata mismatch is a finding.                                                                                                                                                                                                                                  |
| `collectPackageArtMasters` | `collectPackageArtMasters(roots, config, { componentRoots, sources, contentBase, assetsBase, skipDirectories, gameIcons } = {})` | `{masters, components, findings, paths}` | Collect masters as `collectArtMasters` does with the declared picture packages accepted, then bind them. The icons that ship follow `art.icons` and `art.gameIcons`, from the icons the package names. `sources` are the captured sources; without them, the content tree is read. `gameIcons`, `{scratch}`, maps each archive root to its private directory. An `include` entry naming no collected icon throws a located error. |
| `checkUnmasteredPictures`  | `checkUnmasteredPictures(records, { parsed, config, indexed })`                                                                  | `object[]`                               | Report, at each citing note, a reference to a picture in a pinned index whose master this build does not hold: an error when `art.archives` or `art.masterRoots` is configured, a warning otherwise.                                                                                                                                                                                                                              |

`collectArtMasters(roots, contentPackage, {componentRoots, dependencyPackages})`
in `engine/art-masters` accepts a master addressed in `contentPackage` or in one
of `dependencyPackages`, and marks the second kind `dependency`. A master of any
other package is a finding naming its address and the declared packages.
`masterAssetRecords` places a picture-package master at
`<icons|images>/<package>/<shortcode>.<ext>`. A collection with no
picture-package master reads no index.

Every command that reads master roots collects them through
`collectPackageArtMasters`, so the Foundry build, the content index and the
note tree ship the same icons. A package names an icon by a typed reference: an
art slot's value, an embed, a body image, an `icon` Address or a deployed icon
pathname. Only a reference to the package's own icon counts.

Its `icons` option, `{referenced}`, names the icon masters the package ships,
or is `"all"` for every one; without it, every icon master ships. An icon
master, under an `icons/` directory of `assets/masters/ai/` or
`assets/masters/non-ai/`, joins `masters` marked `artIcon` when `referenced`
names it or when it is the non-AI alternative of a shipped AI icon. Every icon
master stays in `identified` for image recipes.

Its `gameIcons` option, `{scratch, referenced}`, maps each extracted archive
root to a private directory and names the icon shortcodes the package uses. The
vendored Game-Icons directory under such a root, `assets/vendor/game-icons/`,
yields the named icons as masters marked `gameIcon`, through
`collectGameIcons` in the internal `engine/game-icons`. Each carries `notice`,
the text of `license.txt` and the path `licenses/game-icons.txt` where a
package shipping it carries that text. The directory under any
other root is the finding `art.game-icons-outside-archive`.
[Game-Icons from an artwork archive](authoring/assets.md#game-icons-from-an-artwork-archive)
describes the names, credits and shipping.

### Public artwork derivative inspection

| Export                    | Signature                                                        | Returns                           | Use                                                                           |
| ------------------------- | ---------------------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------- |
| `inspectPublicDerivative` | `inspectPublicDerivative(name, bytes, contentPackage, failure?)` | `{name, bytes, format, metadata}` | Validate public provenance, embedded identity and sanitized derivative bytes. |

Import it from `@heroiclands/package-build/engine/art-public-derivative`. Invalid
input throws; the optional failure callback constructs contextual errors. This
inspection does not decode image pixels or establish the authority of public
note metadata. The caller must validate image payloads, verify referenced public
notes against local notes, and check artwork eligibility for the intended output.

### Verified download cache

`downloadCached(url, sha256, options)` in `engine/download-cache` returns an absolute path to a file verified against the supplied lowercase SHA-256. HTTPS downloads use a shared cache keyed by the digest, so callers can reuse the same bytes across repositories and file types. Cache hits are checked before use. `downloadCacheDirectory()` returns the cache path: an absolute `PACKAGE_BUILD_CACHE_DIR`, else `$XDG_CACHE_HOME/heroiclands/downloads` for an absolute `XDG_CACHE_HOME`, else the platform's per-user cache; a relative `PACKAGE_BUILD_CACHE_DIR` throws. `cacheDir` selects an absolute cache directory and comes before all of them. A cache directory the call creates gets mode `2775` and a cached file `0664`; `maxBytes` limits bytes and defaults to `Number.MAX_SAFE_INTEGER`. `signal` can abort cache verification or download; `fetch` supplies a request implementation. `token` sends an authorization token only to the initial origin and refuses cross-origin redirects. `allowLoopback` permits an explicitly configured HTTP loopback URL; HTTPS requests never downgrade to HTTP. Temporary download files are cleaned up on success and failure. `downloadVerified(url, sha256, file, options)` downloads into `file`, which it creates with mode `0600`, verifies the SHA-256 while the bytes stream, and returns the digest; a `null` digest accepts any bytes. It takes the same request options as `downloadCached`, and the caller removes the file whatever the outcome. Every request, redirect hops included, carries the `User-Agent` that `buildUserAgent(url, {config, rootDir, env})` in `engine/user-agent` returns; `config` supplies the contact settings in place of the repository's own. The caller reads and interprets the returned file.

### Original artwork archive

`openArtArchive(url, sha256, options)` in `engine/art-archive` opens the expanded directory of a verified ZIP in the shared download cache. It returns `{ root, directory, reused, scratch, readMetadataIndex, dispose }`. `directory` is `<zip name>-<sha256>` in the cache, as `expandedArchiveName(url, sha256)` names it: the ZIP's file name without `.zip`, or `archive` when that name is not one plain token. `root` is its `files/` directory, which holds the extracted members. `reused` is true when the directory was already complete. `scratch` is an empty directory of the call's own for inputs the build derives, and `dispose` removes it and ends the reader lease; the expanded directory stays in the cache. Call `await dispose()` after all readers finish. A directory that holds its completion marker `complete.json` with the declared digest is used as it is: nothing is downloaded, hashed or extracted. The sizes and counts the marker records must pass the call's limits, with the error a fresh expansion under those limits gives. Otherwise the ZIP is downloaded to a temporary file in the cache, its SHA-256 is verified, and it is expanded into a temporary `.art-expand-…` directory beside the final one. The marker records `{ sha256, manifest, metadataIndex, archiveBytes, directoryBytes, entries, largestEntryBytes, totalBytes }`, where `manifest` is the SHA-256 of the sorted list of expanded files with their sizes and SHA-256 digests, and the last five are the ZIP size, the central directory size, the number of members, the largest member and the total expanded size. Every directory of the tree gets mode `2775` and every file `0664`, or `0775` for a member marked executable, set after creation so the umask cannot narrow them; then the directory is moved into place in one step. The ZIP is deleted whether the expansion succeeds, fails or is cancelled. The call checks the directory, renames a broken one aside and moves its own copy into place only under the directory's lock in the cache's `.locks/`. The lock's key is the directory's name in lower case. A lock or lease file is live while its process runs on this host, whichever account runs it; a stale one is moved aside and removed. Immediately before each rename the call checks that its own lock file is still there, and throws without touching the directory when it is not. A lock from another host is never reclaimed: the call throws an error that names the file and says to remove it by hand. When two calls expand one archive at once, the later one finds the first one's directory under the lock and uses it. An expansion that stops part way leaves nothing under the final name; a directory under the final name without a valid marker is moved aside and expanded again. The call holds a reader lease on the directory from before its first check until `dispose`, and `package-build cache prune` never removes a directory with a live lease. Every use updates the marker's modification time, which `package-build cache prune` reads as the last use. Besides PNG and SVG masters and the root documentation files, an archive may hold the vendored Game-Icons collection: any file under `assets/vendor/game-icons/`, and `assets/vendor/game-icons.yaml` and `assets/vendor/game-icons.manifest.sha256` beside it. Of those, only the SVG icons and `license.txt` are written under `root`; the rest pass the same checks and are discarded. Any other member refuses the archive. The original bytes are unchanged. The archive may also hold exactly one root-level `<name>-metadata.jsonl` (`^[a-z0-9]+-metadata\.jsonl$`, at most 64 MiB, its CRC and size verified like every entry): it is kept in `directory`, beside `root`, and `await readMetadataIndex()` returns its bytes as a `Buffer`. `readMetadataIndex()` returns `undefined` when the archive has no index. A second index, a differently named or nested `-metadata.jsonl` and an oversized index are refused. The index and the release asset of the same name carry identical bytes; the artwork release proof verifies that, not the reader. For example, an archive holding `artthalorna-metadata.jsonl` and `artwork/a.png` yields a `root` holding `artwork/a.png` and a `readMetadataIndex()` that returns the file's bytes. It accepts stored and DEFLATE ZIP entries and refuses ZIP64. `cacheDir`, `fetch` and `signal` configure acquisition and cancellation. Positive safe integer limits are `maxArchiveBytes` (2,000,000,000), `maxDirectoryBytes` (16,000,000), `maxEntries` (10,000), `maxEntryBytes` (256,000,000), and `maxTotalBytes` (2,000,000,000). Temporary files live in the shared cache, outside the system temporary directory. Each call removes the temporary `.art-expand-…` and `.art-scratch-…` entries owned by a dead process on this host; live owners, other hosts and unrecognized directories are untouched. An entry the call cannot read or remove is skipped with a warning. A broken directory moved aside in which another account owns files stays in the cache under its `.prune-` name with a warning, and the expansion goes ahead; a prune run by the owning account deletes it. Every directory and file the build writes under `scratch` gets the shared modes `2775` and `0664`. Ownership uses the host and PID; reuse of that PID by a live process defers removal until the PID is absent. Artwork identity and eligibility are checked by the master collector.

The [artwork authoring guide](authoring/assets.md#artwork-archives) describes the
cache locations, disk requirements, multipart pins, reuse and pruning.

### `engine/secret-references` — private reference identities

Import `isSecretReference` and `referenceValue` from `@heroiclands/package-build/engine/secret-references`. The predicate recognizes the closed `{ref, secret: true}` shape; field validation checks Address syntax, target type and resolution. `referenceValue(value)` reads the actual Address without changing the source and leaves ordinary Address, null and undefined inputs intact.

Keep wrappers in captured records and all-audience frontmatter. Apply `projectPopulationFrontmatter` for public output; it removes secret government and seat properties. Use `referenceValue` only where an actual identity is required. `publishedIndexRecords` excludes foreign picture rows. `serializeContentIndex` serializes the supplied selection and projects its public fields; callers publishing an index select records with `publishedIndexRecords` first. Private SQL and native seat reduction unwrap at their own output boundaries.

| Export                        | Signature                                                         | Returns   | Use it when                                                                                                                                                      |
| ----------------------------- | ----------------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `isSecretReference`           | `isSecretReference(value)`                                        | `boolean` | Recognize a complete secret government or seat wrapper; contextual Address validation remains separate.                                                          |
| `referenceValue`              | `referenceValue(value)`                                           | `any`     | Read the actual reference without changing captured source or its secrecy marker.                                                                                |
| `hasPrivateMarker`            | `hasPrivateMarker(value)`                                         | `boolean` | Detect a private reference, including malformed wrappers.                                                                                                        |
| `publicLocationReferences`    | `publicLocationReferences(data)`                                  | `object`  | Remove private home and settlement location references from public data.                                                                                         |
| `authoredItemIndex`           | `authoredItemIndex(entries, index)`                               | `number`  | Find a visible item’s zero-based position in the authored list after filtering private entries. For an unfiltered list, the function returns the supplied index. |
| `publicItemReferences`        | `publicItemReferences(value, hiddenKeys?)`                        | `unknown` | Filter private item references and hidden keys from a list.                                                                                                      |
| `publicSystemSkillReferences` | `publicSystemSkillReferences(fm, { system, authoredItems } = {})` | `object`  | Filter private skill references for a public audience.                                                                                                           |

Player Foundry journal and book SQL infers content fields from public records only. A field present only on GM-tagged records is absent from that inferred schema, so a query naming it receives the ordinary missing-column error. Website SQL includes GM-tagged records. Declared government and seat output columns remain scalar: withheld values are SQL null. An empty public corpus retains the basic identity columns with no rows. Private backing records are never loaded into a public connection.
