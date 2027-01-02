---
shortcode: commands
name: { full: "Command reference" }
type: doc
subType: reference
texinfo: { parent: homepage-root, after: [sourcepreview] }
---

# Command reference

`@heroiclands/package-build` ships the `package-build` command. It checks and
compiles content, builds sites and books, stages packages, writes manifests,
and manages release and deployment tasks.

The commands read `package-build.config.yaml` from the repository root — see
[Configuration](configuration.md) for every key. `--version` and `--help`
work in a directory with no configuration. Commands that need a package
resolve its configuration and report missing or invalid values.
`package-build --help` lists every command; `package-build <command> --help`
shows its actions and options.

Each command below reads like a manual page: **NAME**, **SYNOPSIS**,
**DESCRIPTION**, **OPTIONS**, **EXIT STATUS**, **EXAMPLES**, **SEE ALSO**, in
that order, as bold labels rather than headings. A command with no options
says so under **OPTIONS** rather than omitting the section.

## Conventions

**Every finding is `file:line:column: severity: message`**, the path starting
the line — the diagnostic contract this package's own build tooling emits and
that content commands use for anything found in a
specific file. A field that cannot be known is dropped rather than guessed:
`file:line:` when the column means nothing, `file:` when only the file is
known. See [Diagnostics](diagnostics.md) for the full contract.

**Exit status** is one of four things, and each command's own **EXIT STATUS**
states exactly which conditions apply to it.

- **0** is success — including a command that found advisory warnings but no
  error, and a command that had deliberately nothing to do. `--help` and
  `--version` exit 0.
- **1** is failure: a configuration error, a missing prerequisite, a thrown
  error, or findings that the command treats as errors. A parse error from an
  unknown command or option, a missing required option or an invalid action
  exits 1, and so does running `package-build` with no command, after printing
  usage.
- **2** is a usage error from `encode` or `decode` only: a missing `--enc`, the
  wrong number of inputs, or any parse failure on those two commands. Every
  other failure of those commands is 1.
- **The child's status** is what `container` and `e2e run|open|fast|sweep`
  exit with: the status of `docker` or of the suite, whatever value that is.
  Their own failures, such as a missing prerequisite, are 1.

Packaging handlers report a thrown error as `package-build: <message>`, or as
the bare diagnostic when it already has a location. Content handlers report
their own failures, with ordinary failures prefixed by loglevel and located
diagnostics unprefixed. [Diagnostics](diagnostics.md) lists, for every
command, what it reports and when it fails.

The command uses `strict()` and `demandCommand(1, …)`. An unknown
command or option is refused rather than ignored. `package-build e2e <action>`
relaxes to `.strict(false)` for everything after the action, because that
belongs to the suite or the fast loop and this command line must not judge it.

**`--help` / `-h` and `--version` are global.** The parser registers them
once, and `--help` can be used with any command for its own actions and options.
The command entries below list only their own options.

**Environment variables.** `deploy`, `container`, `e2e` and `cdn publish` load
`.env.local`, then `.env`, from the repository root; a variable already in the
shell wins over both files. This index names every variable the commands read.
`<STAGE>` is a stage name in upper case: `DEV`, `QA`, `PROD` or `TEST`
(`deploy` and the end-to-end stage accept only these four; `container` also
accepts a stage the repository declares under `packageBuild.container.stages`).
`<PREFIX>` is `packageBuild.deploy.envPrefix` (default `SOHL`). The command sections below hold the detail.

| Variable                                                                                                | Meaning                                                                                                                                                                                    | Read by                         |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------- |
| `PACKAGE_BUILD_CONFIG`                                                                                  | The configuration file, instead of the walk up from the working directory.                                                                                                                 | every command                   |
| `PACKAGE_BUILD_USER_AGENT_URL`, `_EMAIL`, `_EMAIL_HOSTS`                                                | The contact in the User-Agent of outbound requests; see [User-Agent contact](configuration.md#user-agent-contact).                                                                         | every outbound request          |
| `PACKAGE_BUILD_FORGE_URL`                                                                               | The forge dependency releases are read from: an HTTPS origin, GitHub when unset. See [`deps fetch`](#package-build-deps-fetch).                                                            | `deps fetch`                    |
| `PACKAGE_BUILD_GITHUB_API_TOKEN`                                                                        | A read-only GitHub token for a pinned GitHub release.                                                                                                                                      | `deps fetch`                    |
| `PACKAGE_BUILD_FORGE_TOKEN`                                                                             | A read-only token for a Gitea forge named by `PACKAGE_BUILD_FORGE_URL`; not the mirror token file.                                                                                         | `deps fetch`                    |
| `PACKAGE_BUILD_FORGE_TOKEN_FILE`                                                                        | A file holding the read-only token of a private build mirror; a mirror download uses it, never `PACKAGE_BUILD_FORGE_TOKEN`.                                                                | `deps fetch`                    |
| `PACKAGE_BUILD_CACHE_DIR`                                                                               | The absolute directory of the host's shared download cache; see [The shared download cache](authoring/assets.md#the-shared-download-cache).                                                | every download                  |
| `XDG_CACHE_HOME`, `LOCALAPPDATA`                                                                        | Locate the download cache when `PACKAGE_BUILD_CACHE_DIR` is unset; see [Artwork archives](authoring/assets.md#artwork-archives). `XDG_CACHE_HOME` also locates the pinned browser's cache. | every download, `e2e`           |
| `SOURCE_DATE_EPOCH`                                                                                     | The timestamp written into archives, in seconds; unset or invalid uses a fixed epoch.                                                                                                      | `release`, `pdf`                |
| `CDN_INTERNAL_RECEIVER`                                                                                 | The SSH alias for the internal CDN receiver.                                                                                                                                               | `cdn publish`                   |
| `CDN_INTERNAL_DESTINATION`                                                                              | The SSH alias and path of the internal CDN.                                                                                                                                                | `cdn publish`                   |
| `CDN_ENDPOINT`, `CDN_BUCKET`, `CDN_ACCESS_KEY_ID`, `CDN_SECRET_ACCESS_KEY`                              | The R2 store, all four or none.                                                                                                                                                            | `cdn publish --dest cloudflare` |
| `FOUNDRYVTT_<STAGE>_DATA`                                                                               | The stage's Foundry data root: a local path, or `[user@]host:/path` over SFTP.                                                                                                             | `deploy`, `container`, `e2e`    |
| `FOUNDRYVTT_<STAGE>_AGENT`, `<PREFIX>_SFTP_AGENT`                                                       | The SSH agent endpoint for an SFTP destination.                                                                                                                                            | `deploy`                        |
| `FOUNDRYVTT_<STAGE>_PORT`                                                                               | Two meanings: the SFTP port of a deploy and the container's host port. See the warning under `container`.                                                                                  | `deploy`, `container`, `e2e`    |
| `<PREFIX>_SFTP_PORT`                                                                                    | The SFTP port when `FOUNDRYVTT_<STAGE>_PORT` is unset.                                                                                                                                     | `deploy`                        |
| `FOUNDRYVTT_<STAGE>_USER`, `FOUNDRYVTT_<STAGE>_KEY`                                                     | The SFTP user and the path of a private key file.                                                                                                                                          | `deploy`                        |
| `SSH_AUTH_SOCK`, `USER`                                                                                 | The SSH agent socket and the SFTP user when nothing more specific is set.                                                                                                                  | `deploy`                        |
| `FOUNDRYVTT_<STAGE>_VERSION`                                                                            | The exact Foundry build the stage's container runs.                                                                                                                                        | `deploy`, `container`, `e2e`    |
| `FOUNDRYVTT_<STAGE>_WORLD`                                                                              | The world the container launches; empty launches none.                                                                                                                                     | `deploy`, `container`, `e2e`    |
| `FOUNDRYVTT_<STAGE>_LICENSE_KEY`                                                                        | A Foundry licence key dedicated to the stage.                                                                                                                                              | `deploy`, `container`, `e2e`    |
| `FOUNDRYVTT_CONTAINER_IMAGE`, `FOUNDRYVTT_CONTAINER_USER`, `FOUNDRYVTT_CONTAINER_S3`                    | The image, the `docker run --user` value, and the S3-server switch.                                                                                                                        | `deploy`, `container`, `e2e`    |
| `FOUNDRYVTT_CACHE`                                                                                      | The shared Foundry download cache mounted into the container.                                                                                                                              | `deploy`, `container`, `e2e`    |
| `FOUNDRY_LICENSE_KEY`                                                                                   | The image licence key when the stage has none.                                                                                                                                             | `container`, `e2e`              |
| `FOUNDRY_*`, `CONTAINER_*` (not `CONTAINER_CACHE`)                                                      | Passed through to the image, `FOUNDRY_LICENSE_KEY`, `FOUNDRY_USERNAME` and `FOUNDRY_PASSWORD` among them.                                                                                  | `container`, `e2e`              |
| `<PREFIX>_E2E_WORLD_ID`, `<PREFIX>_E2E_WORLD_TITLE`, `<PREFIX>_E2E_GM_NAME`, `<PREFIX>_E2E_GM_PASSWORD` | The disposable world's identity and GM credentials.                                                                                                                                        | `e2e`                           |
| `HL_BROWSER_CACHE`, `HL_E2E_ROOT`                                                                       | Locate the pinned browser's cache; see [Choose a browser](guides/e2e.md#choose-a-browser).                                                                                                 | `e2e`                           |
| `PATH`, `PATHEXT`                                                                                       | Where the suite's executable is found.                                                                                                                                                     | `e2e`                           |

An option name recurring across commands is not a recurring meaning —
`--out`, `--check`, `--from` and `--strict` each carry their own default and
behaviour where they appear below; read the command, not the name.

---

## Standalone source preview

### `package-build-preview`

**NAME**

Render a Markdown buffer without a content index.

**SYNOPSIS**

`package-build-preview [--dark] [--current-date DATE] [--css] < note.md`

**DESCRIPTION**

Reads Markdown from stdin and writes an HTML fragment. Requires no package
configuration. Local Markdown and extensions render; constructs needing other
notes remain highlighted source. Shared CSS is supplied separately.

**OPTIONS**

- `--dark` — select dark mode; light is the default.
- `--current-date DATE` — override the setting-wide neutral current date; otherwise
  read the nearest root configuration setting, defaulting to `"720.1"`. The format is
  `<year>[.<day>[:HHMMSS]]`.
- `--css` — emit the shared scoped stylesheet without reading stdin.
- `--help`, `-h` — show usage.

**EXIT STATUS**

0 on success, 1 for an invalid argument or rendering error. Findings go to
stderr; stdout contains only HTML (or CSS with `--css`).

**EXAMPLES**

```sh
package-build-preview --dark < note.md > preview.html
package-build-preview --css > preview.css
```

**SEE ALSO**

[Source preview and Gitea renderer](source-preview.md), [API](api.md).

---

## Package and release operations

### `package-build ci`

**NAME**

Replay the commands from pull-request workflows.

**SYNOPSIS**

```text
package-build ci [--native]
```

**DESCRIPTION**

The default command runs in Docker on Linux against a clean export of the
current commit. It reads the repository's pull-request workflows under
`.gitea/workflows/` and runs their `run:` steps in workflow order. A failed
step stops the replay. Uncommitted changes are absent from the clean export.

`--native` runs the same steps on the host in the current working tree. It
needs no Docker and includes uncommitted changes, but its operating system and
existing files can differ from a clean CI runner. The steps themselves
still come from the workflow files.

The command lists `uses:` steps that it cannot run locally. A successful replay
covers the listed `run:` steps; the forge runs the published actions separately.
Workflow steps may install dependencies, generate files, or perform other
declared build actions.

**OPTIONS**

| Option     | Type    | Default | Description                                  |
| ---------- | ------- | ------- | -------------------------------------------- |
| `--native` | boolean | false   | Run on the host in the current working tree. |

**EXIT STATUS**

0 when every runnable step succeeds. 1 when a step fails, no pull-request
workflow supplies runnable steps, Docker is unavailable for the default mode,
or the replay cannot start.

**EXAMPLES**

```bash
package-build ci
package-build ci --native
```

**SEE ALSO**

[End-to-end testing](guides/e2e.md), [Project setup](project-setup.md).

### `package-build init [directory]`

**NAME**

Create a HeroicLands content package or check an existing one.

**SYNOPSIS**

```text
package-build init [directory] [--kind <kind>] [--name <name>] [--title <title>] [--description <description>] [--author <author>] [--license <license>] [--core-minimum <version>] [--core-verified <version>]
package-build init --check [directory]
```

**DESCRIPTION**

The directory defaults to the current directory. If it does not exist, `init`
creates it. The directory needs no Git repository, `package.json`, or local
installation of package-build. It may contain unrelated files, but `init`
refuses a package-build configuration or any file it would overwrite. It
generates a homepage, introduction, package metadata, content configuration,
book document tree, website and book scripts, formatting rules, changeset
configuration, label registry, and build workflow. It does not install
dependencies, initialize Git, or deploy a site.

`--check` reads the named directory and reports missing or invalid project
requirements without writing anything. It accepts existing files with valid
custom content and scripts; they need not be identical to the scaffold.

Without a terminal, the identity and license arguments must be supplied. At a
terminal, missing values are prompted. The package name defaults to the target
directory's basename and determines the content package id by removing hyphens.
The package kind defaults to `modules`; the license template defaults to
`original`. `systems` and `modules` receive a journal pack and Foundry
manifest configuration. `documentation` receives no Foundry pack or manifest.
Every kind includes site and book targets. Typst is needed to build the
book locally; deployment needs separate hosting configuration.

**OPTIONS**

| Option            | Type                                     | Default                   | Description                                               |
| ----------------- | ---------------------------------------- | ------------------------- | --------------------------------------------------------- |
| `directory`       | path                                     | current directory         | New or existing target directory.                         |
| `--check`         | boolean                                  | `false`                   | Inspect an existing package without writing.              |
| `--kind`          | `systems`, `modules`, or `documentation` | `modules`                 | Package kind.                                             |
| `--name`          | string                                   | target directory basename | npm and Foundry package name.                             |
| `--title`         | string                                   | words of the package name | Reader-facing title.                                      |
| `--description`   | string                                   | —                         | Package and website description.                          |
| `--author`        | string                                   | —                         | Author credited in the package.                           |
| `--license`       | `original` or `fan`                      | `original`                | License template for original or unofficial fan material. |
| `--core-minimum`  | string                                   | `14.359`                  | Minimum Foundry core version for a Foundry package.       |
| `--core-verified` | string                                   | `14.364`                  | Verified Foundry core version for a Foundry package.      |

**EXIT STATUS**

0 when the package is created or passes `--check`. 1 when required answers are
missing, the target conflicts with an existing project file, a generated file
cannot be written, or `--check` finds an unmet requirement. A failed write
removes the files created by that invocation.

**EXAMPLES**

```bash
npm exec --package=@heroiclands/package-build -- package-build init acme-bestiary --kind modules --name acme-bestiary --title "Acme Bestiary" --description "Creatures of the reed flats." --author "Acme" --license original
cd acme-bestiary
npm install
npm run lint
npm run build:site
npm run serve:site
npm run build:book
package-build init --check
```

For a global installation, run `npm install --global
@heroiclands/package-build` once and then `package-build init [directory]`.

**SEE ALSO**

[Getting started](getting-started.md), [Project setup](project-setup.md),
[Configuration](configuration.md).

### `package-build clean`

**NAME**

Remove this repository's build artifacts.

**SYNOPSIS**

```
package-build clean [--distclean]
```

**DESCRIPTION**

Removes the conventional directories the library knows about, plus anything
named in `packageBuild.clean.extra` for a repository that generates more — a
site's `content/`, `public/` and `resources/`, say. Nothing is read from the
content tree; nothing is written. It removes the metadata cache, `build/cache/metadata/` by default, and with it every
[pin receipt](#package-build-deps-fetch) `deps fetch` recorded for a release without a
digest, so the next fetch is a first use. A `paths.metadataCache` outside `build/` is not
removed, and keeps its pins.

**OPTIONS**

| Option        | Type    | Default | Description                 |
| ------------- | ------- | ------- | --------------------------- |
| `--distclean` | boolean | `false` | Also remove `node_modules`. |

**EXIT STATUS**

1 on any thrown error (a missing or invalid configuration). Otherwise 0,
whether or not there was anything to remove.

**EXAMPLES**

```
$ package-build clean
Nothing to clean.
```

**SEE ALSO**

[Configuration](configuration.md), [`package-build cache prune`](#package-build-cache-prune).

### `package-build cache prune`

**NAME**

Remove the expanded artwork archives that no build has used recently.

**SYNOPSIS**

```
package-build cache prune [--yes]
```

**DESCRIPTION**

The `prune` action removes expanded archives by last use. The `discard`
action removes named ones; see [`package-build cache discard`](#package-build-cache-discard).
A build expands each archive declared in [`art.archives`](configuration.md#artarchives)
into the shared download cache. Each archive gets a directory named
`<zip name>-<sha256>`. Each build that uses the directory updates the
modification time of its completion marker. This command lists every such
directory and the date its marker was last modified. It marks for removal each
directory not used for more than the prune window. The prune window is a number of days:

- `PACKAGE_BUILD_CACHE_DAYS`, when it is set and not empty, gives the window. A
  value that is not a positive whole number is an error.
- Otherwise the repository's [`packageBuild.cache.pruneDays`](configuration.md#packagebuildcache)
  gives it, when the command runs inside a repository that sets it.
- Otherwise the window is 3 days.

Without `--yes` the command only prints the plan. With `--yes` it removes each
directory in the plan. It renames the directory aside first and then deletes
it, so no build ever sees a partly deleted tree. A directory that a build used
after the plan was printed is kept. A directory that a running build has
open is kept and listed as in use. A lock or lease file from another host is
never removed; the plan prints a warning that names it. A directory left aside by an interrupted
prune is deleted too. Nothing else in the cache is touched: cached downloads,
fonts and indexes stay. A removed archive costs one download and expansion
the next time a build needs it.

`package-build content build` runs the same prune with `--yes` when it ends,
at most once a day. That run holds the cache's prune lock in `.locks/`, so
two builds never prune at once. It records its time in `.prune.stamp`. A
lock whose process has stopped is cleared. A prune lock from another host is
never cleared: the run prints a warning that names the file and removes
nothing. The end-of-build run never uses a bad window: when `PACKAGE_BUILD_CACHE_DAYS` is not a positive whole number, it
prints a warning and removes nothing.

The command runs outside a repository as well. The cache is the one described
in [the artwork guide](authoring/assets.md#artwork-archives).

**OPTIONS**

| Option  | Type    | Default | Description                                                  |
| ------- | ------- | ------- | ------------------------------------------------------------ |
| `--yes` | boolean | `false` | Remove what the plan lists. Without it, only print the plan. |

**EXIT STATUS**

1 when `PACKAGE_BUILD_CACHE_DAYS` or the configuration is invalid, or a
directory cannot be removed. Otherwise 0, whether or not there was anything to
remove.

**EXAMPLES**

```
$ package-build cache prune
Shared download cache: /home/me/.cache/heroiclands/downloads (window 3 days)
keep    artthalorna-originals-0.1.8-5f0c…e2a1 (last used 2026-12-24)
remove  artthalorna-originals-0.1.7-d4b7…0c1 (last used 2026-12-18)
Nothing removed: run with --yes to remove 1 directory.
$ package-build cache prune --yes
```

**SEE ALSO**

[Artwork archives](authoring/assets.md#artwork-archives),
[`packageBuild.cache`](configuration.md#packagebuildcache),
[`package-build cache discard`](#package-build-cache-discard).

### `package-build cache discard`

**NAME**

Remove named expanded artwork archives from the shared download cache.

**SYNOPSIS**

```
package-build cache discard [names..]
```

**DESCRIPTION**

Each name is the name of an expanded archive directory, `<zip name>-<sha256>`,
as the `prune` action lists it. At least one name is required. A name
of any other shape is an error, and then nothing is removed.

A build checks an archive's SHA-256 once, on the downloaded ZIP. After that
the build trusts the directory's name and its completion marker. To check an
archive again, discard its directory. The next build that needs the archive
downloads it, verifies its digest and expands it again.

The command takes each directory's lock and renames the directory aside before
deleting it, so no build ever sees a partly deleted tree. A directory that a
running build has open is kept and listed as in use. A lock or lease file from
another host keeps its directory too, and the command prints a warning that
names the file. A name with no directory in the cache is listed as absent.
Nothing else in the cache is touched.

The command runs outside a repository as well. The cache is the one described
in [the artwork guide](authoring/assets.md#artwork-archives).

**OPTIONS**

None.

**EXIT STATUS**

1 when a name is not an expanded archive directory's, a named directory is in
use, or a directory cannot be removed. Otherwise 0, including when a named
directory is absent.

**EXAMPLES**

```
$ package-build cache discard artthalorna-originals-0.1.7-d4b74ed2…e940c1
Shared download cache: /home/me/.cache/heroiclands/downloads
removed artthalorna-originals-0.1.7-d4b74ed2…e940c1
```

**SEE ALSO**

[Artwork archives](authoring/assets.md#artwork-archives),
[`package-build cache prune`](#package-build-cache-prune).

### `package-build stage reset`

**NAME**

Clear the assembled Foundry package stage before a complete build.

**SYNOPSIS**

```
package-build stage reset
```

**DESCRIPTION**

The `reset` action removes `packageBuild.stageDir` without removing the content index, PDF, site,
or other build outputs. Run it once before the commands that write assets, packs,
bundles, and the manifest. It succeeds when the stage is already empty.

**OPTIONS**

There are no options.

**EXIT STATUS**

1 on an invalid configuration or a stage directory outside the project. Otherwise 0.

**EXAMPLES**

```
$ package-build stage reset
Removed build/stage
```

**SEE ALSO**

[Project setup](project-setup.md), [Configuration](configuration.md).

### `package-build assets`

**NAME**

Stage this repository's static files into the package root.

**SYNOPSIS**

```
package-build assets
```

**DESCRIPTION**

Stages every entry in `packageBuild.assets` — each names a `from` and a `to`,
and `to` is relative to the staged package root, so a table reads `lang`, not
`build/stage/lang`. A repository that has to transform a file on the way
names a module in `packageBuild.assetTransform`, exporting
`transform(sourcePath) -> string | null` — `null` copies the file verbatim,
anything else replaces its content. Reads every `from` path; writes into
`packageBuild.stageDir`.

Then stages the package's pictures itself. Every file under `assets/icons/`
and `assets/images/`, and every picture rendered from a master of
`art.archives` or `art.masterRoots`, whose provenance does not say `ai: true`
and whose licence is on the shipping list (the default list plus
`packageBuild.shippingLicenses`) is copied flat to `icons/<basename>` or
`images/<basename>` at the package root. Local files and icons rendered from
masters pass through the same transform; pictures rendered from image masters
are copied as rendered. The package's asset set, `asset-sets/default.json`,
lists what was staged. Everything else stays in the repository. See
[what a package ships](reference/format-details.md#what-a-package-ships).

Configured `art.masterRoots` are read by embedded image Address. Their PNG and
SVG inputs are rendered under `build/art`; eligible derivatives enter the stage
and the CDN plan receives the remaining derivatives. Master files stay private.
When a master supersedes a public asset at the same Address, `content build`
emits a warning naming the public file and Address.

Every [image recipe](reference/image-recipes.md) is rendered under the
`foundry` profile into `images/<name>` of the stage, beside the masters'
derivatives, and `asset-sets/default.json` lists it. The recipe files are read
from `images.recipes`, and the pictures are written under `build/recipes/foundry`
first. A recipe whose `profiles` leave out `foundry` adds no picture. A recipe
whose master is AI is an error under this profile. A recipe that needs a font
raises a finding at the recipe when the configuration pins no fonts zip or the
zip is not fetched; the other recipes still render. A package with recipes reads
the content session, which holds the recipes' records and the encodings they
use.

The pictures are written beside whatever a `packageBuild.assets` row copied
into `icons/` or `images/`, and nothing there is removed. A picture whose
deployed path is already a file a row staged is an error, and no picture is
staged:

> ``build/stage/images/gate.png: error: `images/gate.png` is already in the stage, copied by a `packageBuild.assets` row; the picture `assets/images/places/gate.png` was not staged over it``
> A `packageBuild.assets` row that copies a picture root, a directory inside
> one, or a directory holding one is refused, because it would ship every file
> unfiltered.

**OPTIONS**

None.

**EXIT STATUS**

1 if `packageBuild.assetTransform` is declared but cannot be loaded, or
exports no `transform` function. 1 when a row copies a picture root, and 1 on
any asset finding — a file no provenance record covers, a record missing
`attribution`, `license` or `ai`, two files claiming one address — with
nothing staged. 1 on any other thrown error. Otherwise 0.

**EXAMPLES**

```
$ package-build assets
Pictures: 4 staged, 2 left out by provenance.
✅ Static assets staged (2 entries, 9 files).

$ package-build assets
package-build.config.yaml:14:17: error: `packageBuild.assets[6]` copies `assets/images`, which reaches assets/images/ — the stage copies the icon and image roots itself, flat and filtered by each file's provenance, so a row copying them would ship every file unfiltered. Remove the row
```

**SEE ALSO**

[Configuration](configuration.md).

### `package-build calendars`

**NAME**

Emit calendar definitions and Calendaria import files from the content index.

**SYNOPSIS**

```
package-build calendars --calendaria-version <version>
```

**DESCRIPTION**

Reads the package's current JSONL content index and writes
`build/calendars/<shortcode>.json` and
`build/calendars/<shortcode>.calendaria.json` for each published calendar note. GM-tagged calendars are present in the index and produce calendar artifacts. The
import file contains the same definition and a fixed `exportedAt` sentinel,
making both files reproducible. A package with no calendars gets an empty
`build/calendars/` directory. Run `package-build content-index` after changing
notes and before this command. Stage the generated directory with
`packageBuild.assets` when the Foundry package should ship it.

**OPTIONS**

- `--calendaria-version` is required and identifies the Calendaria
  import format targeted by the envelope. It has the form `major.minor.patch`.

**EXIT STATUS**

1 if the index is missing or invalid, a calendar shortcode is invalid or
duplicated, a calendar has no world year, or the version is invalid. Otherwise 0.

**EXAMPLES**

```
$ package-build calendars --calendaria-version 1.4.2
✅ 5 calendars emitted (10 files).
```

**SEE ALSO**

`package-build content-index`, [Getting started](getting-started.md).

### `package-build datefrom`

**NAME**

Convert a day in an authored calendar to a canonical date.

**SYNOPSIS**

```
package-build datefrom <calendar> <date>
```

**DESCRIPTION**

Reads the current content tree, resolves its world year and calendar eras, and
prints `<year>.<day>[:HHMMSS]` to standard output. `<calendar>` is a calendar
shortcode, full Address, or addressed era. The date follows the calendar's
`data.formats.std` pattern, or its first named pattern when `std` is absent.
For example, `MM/DD/Y GGG` reads `04/23/326 VR`. An era-relative year written
with `[yearInEra]` must identify its era. A date must specify a day;
year-only and month-only dates do not identify one canonical day.
Prefix the date with `~` to preserve an approximate value.

**OPTIONS**

None.

**EXIT STATUS**

1 if the content tree or calendar is invalid, the era is missing or mismatched,
or the date cannot be resolved to one day. Otherwise 0.

**EXAMPLES**

```
$ package-build datefrom vrcal '23 Taranis 326 VR'
326.114
```

**SEE ALSO**

`package-build dateto`, [Content format](content-format.md).

### `package-build dateto`

**NAME**

Express a canonical day in an authored calendar.

**SYNOPSIS**

```
package-build dateto <calendar> <canonical-date> [--format <name>]
```

**DESCRIPTION**

Reads the current content tree, selects the era covering the canonical day, and
prints the date using `data.formats.std`, or the first named pattern if `std`
is absent. The input is
`<year>.<day>[:HHMMSS]`, optionally prefixed with `~`. A date in a gap between
eras has no conversion.

**OPTIONS**

- `--format` selects another named pattern from the calendar note; pass its name as the value.

**EXIT STATUS**

1 if the content tree or calendar is invalid, the canonical date is invalid,
or no era covers that day. Otherwise 0.

**EXAMPLES**

```
$ package-build dateto vrcal 326.114
23 Taranis 326 VR
```

**SEE ALSO**

`package-build datefrom`, [Content format](content-format.md).

### `package-build schema`

**NAME**

Publish this package's DataModel field sets as `schema.json`.

**SYNOPSIS**

```
package-build schema
```

**DESCRIPTION**

Publishes the registries named in `packageBuild.schema` as `schema.json`, read
by `package-build content-format schema` and, in a consuming package, by
`package-build lint`'s emitted-versus-declared check. A repository that
declares no registries has nothing to publish. Reads the registries
`packageBuild.schema` names; writes `build/schema.json`. A release publishes
it beside the archive and the manifest when `packageBuild.assets` names
`build/schema.json` (see `package-build release`); a module's
`package-build deps fetch` keeps the copy from the archive it downloads.

**OPTIONS**

None.

**EXIT STATUS**

1 on any thrown error. Otherwise 0 — including when `packageBuild.schema` is
empty, which logs and publishes nothing.

**EXAMPLES**

```
$ package-build schema
package-build: no `packageBuild.schema` declared; nothing to publish.
```

**SEE ALSO**

`package-build content-format schema`, `package-build lint [root]`,
`package-build release`, [Configuration](configuration.md).

### `package-build manifest`

**NAME**

Generate the Foundry package manifest into the build stage.

**SYNOPSIS**

```
package-build manifest
```

**DESCRIPTION**

Generates `system.json` or `module.json` into the build stage —
`system.json` when `packageKind` is `systems`, `module.json` otherwise.
There is no template: every key comes from `packageBuild.manifest`, from
configuration this repository already carries (`packageKind`, `packageId`,
`compatibility`, the `packs` list, `relationships`), or from a module named
in `packageBuild.manifestFlags` for a flag the repository has to compute
itself — the compendium address of a document that exists only once the
content tree has been walked. Reads the shared pack configuration and
`package.json`; writes the manifest into `packageBuild.stageDir`.
`packageBuild.manifest.title` must be a non-empty string, so the staged
manifest carries the title Foundry requires for installation.

**Refused for `packageKind: documentation`.** A manifest is the file Foundry
reads to install a package, and a documentation package is not one —
emitting `module.json` for it would advertise an installable package with no
packs, no compatibility range and no id. Its site is built by
`package-build site build`, and its book by `package-build pdf`.

**OPTIONS**

None.

**EXIT STATUS**

1 for `packageKind: documentation`. 1 if `packageBuild.manifestFlags` is
declared but cannot be loaded, or exports no `flags` function. 1 if declared
`art.archives` fail content-session preparation. 1 on any other
thrown error (a manifest key the configuration cannot supply —
`package.json` naming no `repository.url`, or a missing or blank
`packageBuild.manifest.title`, for instance). Otherwise 0.

**EXAMPLES**

```
$ package-build manifest
✅ Wrote build/stage/module.json (10 keys, 2 packs).

$ package-build manifest   # packageKind: documentation
package-build: `packageKind: documentation` ships no Foundry package, so there is no manifest to generate. The site and the book are built by `package-build`.
```

**SEE ALSO**

`package-build site build`, `package-build pdf`, `package-build bundle check`,
[Configuration](configuration.md).

### `package-build site-root`

**NAME**

`package-build site-root` — write the deployment's `_headers`, and index the
site for search.

**SYNOPSIS**

```
package-build site-root [--out <dir>]
```

**DESCRIPTION**

The site is rendered into `<out>/<contentPackage>/`, because the deployment carries the
`/<contentPackage>/` prefix physically and the routing layer is a
path-preserving pass-through. The directory that is _uploaded_ is its parent,
and Cloudflare Pages reads `_headers` and `_redirects` from there and nowhere
else — a copy inside the prefix is published as a text file and never applied.
The render owns everything under the prefix; this owns what sits beside it.

One file is written, `_headers`, and it says one thing: indexing is
suppressed on every address a deployment answers on but nobody advertises —
the project's `pages.dev`, the per-deployment `pages.dev`, and the custom
domain the routing layer fetches — each of which would otherwise compete with
the canonical URL in search results. No `Cache-Control` is pinned on the
prefix root: it is the homepage, and a lifetime on it would hold a stale copy
at the most-linked address after a deploy.

No `_redirects` is written: the prefix root _is_ the homepage, which the site
build writes as the mount's `_index.md`, so nothing redirects. A `_redirects`
left beside the site by an earlier build is removed, since Pages would apply
it.

The rules are scoped to those hostnames, so a site deployed under a domain of
its own stays indexable.

With `_headers` written, the rendered site is indexed for search. Pagefind
reads the pages under `<out>/<contentPackage>/` that are reachable from the
homepage (see [the pages a reader finds](guides/site.md#decide-which-pages-a-reader-finds))
and writes the index into
`<out>/<contentPackage>/pagefind/`, so it is deployed with the pages and served
at `/<contentPackage>/pagefind/`; the theme loads `pagefind.js` from there,
relative to the site's base URL, and the browser bundle derives the prefix from
its own address, so nothing about the prefix is configured on either side. What
is indexed is the body of every reachable page and the homepage; the theme marks its own
chrome — header, footer, breadcrumbs, infobox, the related-pages card —
`data-pagefind-ignore`, and carries `data-pagefind-filter` attributes for a
page's `type` and `package`, so a search can be narrowed to one kind of page.
This command's part is only to run the indexer over whatever the theme
rendered.

The indexer is the `pagefind` package this toolchain depends on, which installs
the binary for the platform as an optional dependency; nothing goes on a
`PATH`. Every failure of the step is an error located at the rendered site —
`build/site/<contentPackage>: error: search index: …` — and a binary that is
not installed names the platform package `npm ci` installs.

[`site.search: false`](configuration.md#site) skips the step, and removes a
`pagefind/` an earlier build left beside the pages, so a site that wants no
search deploys none.

**OPTIONS**

- `--out <dir>` — the directory that is deployed. Defaults to `build/site`.

**EXIT STATUS**

1 when `<out>/<contentPackage>/` holds no rendered site, which means the site
build has not run and writing root files would publish a deployment with nothing
under the prefix; 1 when the index cannot be built. Otherwise 0.

**EXAMPLES**

```
$ package-build site-root
✅ Wrote build/site/_headers.
✅ Indexed 412 pages for search into build/site/thalorna/pagefind/.
```

```
$ package-build site-root
✅ Wrote build/site/_headers.
Search is off (`site.search: false`), so no index was written.
```

**SEE ALSO**

`package-build site build`, [Configuration](configuration.md).

`package-build lang <action>` asks three independent questions about this
repository's localization, each blind to what the others see: `check`,
`coverage` and `hardcoded`, one section below per action.

### `package-build lang check`

**NAME**

Check that every localization file survives `foundry.utils.expandObject`.

**SYNOPSIS**

```
package-build lang check
```

**DESCRIPTION**

A dotted-prefix collision (`"a.b": 1` beside `"a.b.c": 2`) makes
`expandObject` throw, and Foundry drops the whole file silently. Reads every
file matching `packageBuild.lang.sources`; writes nothing.

**OPTIONS**

None.

**EXIT STATUS**

1 if any file fails `expandObject`, printing `packageBuild.lang.help` first
when the repository declares one. 1 if `packageBuild.lang.sources` matches no
file. 1 on any other thrown error. Otherwise 0.

**EXAMPLES**

```
$ package-build lang check
package-build: 1 localization file(s) are expandObject-safe.
```

**SEE ALSO**

`package-build lang coverage`, `package-build lang hardcoded`,
[Configuration](configuration.md).

### `package-build lang coverage`

**NAME**

Check that declared and referenced localization keys agree.

**SYNOPSIS**

```
package-build lang coverage [--unused]
```

**DESCRIPTION**

Does every key the package references exist, and is every key it declares
referenced? A referenced-but-missing key fails the run — it renders to a
player as its own raw key string. An unreferenced-but-declared key is
reported and does not fail, because no scan sees every way a key can be
reached. Reads `packageBuild.lang.primary`, and every file matching
`packageBuild.lang.scripts` and `packageBuild.lang.templates`. A repository
that generates keys by a convention of its own names a module in
`packageBuild.lang.references`, exporting `references(context) ->
ReferenceSet`. A key reached in a way no scan can see is waived by a
`coverage.key-unreferenced` entry in `exceptions` that names the key or a key
pattern; the command prints the summary of exception use and audits those
entries. Writes nothing.

**OPTIONS**

| Option     | Type    | Default | Description                                                    |
| ---------- | ------- | ------- | -------------------------------------------------------------- |
| `--unused` | boolean | `false` | List every unreferenced key instead of a preview capped at 20. |

**EXIT STATUS**

1 if any reference is missing (an unreferenced key alone does not fail it).
1 if a `coverage.key-unreferenced` exception matches no declared key or
suppresses nothing. 1 if the configured source globs match nothing at all. 1 on
any other thrown error. Otherwise 0.

**EXAMPLES**

```
$ package-build lang coverage
package-build: 1 key(s) declared in lang/en.json · 1 referenced · 0 namespace(s) · 0 dynamic shape(s) · 0 missing · 0 unreferenced
```

**SEE ALSO**

`package-build lang check`, `package-build lang hardcoded`,
[Diagnostics](diagnostics.md), [Configuration](configuration.md).

### `package-build lang hardcoded`

**NAME**

Check that markup text is localized and that every template compiles.

**SYNOPSIS**

```
package-build lang hardcoded
```

**DESCRIPTION**

Does the markup's user-visible text go through localization, and does each
template still compile? The reverse of `coverage`, which is blind to a
template that mentions no key at all. A literal that is deliberately not prose,
such as an expression shown as a placeholder, is waived by a
`lang.hardcoded-text` entry in `exceptions` that names the literal; the command
prints the summary of exception use and audits those entries. Reads every file
matching `packageBuild.lang.templates`; writes nothing.

**OPTIONS**

None.

**EXIT STATUS**

1 if any user-visible literal is unlocalized or any template fails to
compile. 1 if a `lang.hardcoded-text` exception matches no literal or
suppresses nothing. 1 if `packageBuild.lang.templates` matches nothing. 1 on any other
thrown error. Otherwise 0.

**EXAMPLES**

```
$ package-build lang hardcoded
package-build: 1 template(s) fully localized and compiling.
```

**SEE ALSO**

`package-build lang check`, `package-build lang coverage`,
[Diagnostics](diagnostics.md), [Configuration](configuration.md).

### `package-build bump [packages..]`

**NAME**

Take a newer published version of a declared dependency.

**SYNOPSIS**

```
package-build bump [packages..] [--tag <tag>] [--check]
```

**DESCRIPTION**

Takes the newest published version of one or more declared dependencies,
updating `package-lock.json` — and `package.json` when the declared range has to
move — and holding both files to the indentation they already carry.

npm performs the resolution, which is what this exists for. A version whose
dependency set differs from the one it replaces is handled as correctly as one
that moves three lines, while editing the `version` / `resolved` / `integrity`
lines by hand is only right while the two dependency sets are identical — and
nothing tells the author when they are not.

npm writes `package-lock.json` with the indentation `package.json` uses, so a
consumer whose manifest is formatted gets a formatted lockfile back and the
diff is the version change alone. The indentation step covers the case where
the two files disagree: each is written back with the indent it already
carried, rather than the lockfile taking the manifest's. A run that had to put
an indent back names the file it rewrote.

Named no packages, it takes every `@heroiclands/*` dependency the manifest
declares. That scope is the one a person bumps by hand — a first-party release
is taken the moment it publishes, usually to unblock the change that prompted
it, while third-party updates arrive from Dependabot on their own schedule.

The version reported is the one the **lockfile** resolves, not the range the
manifest declares, because `npm ci` installs from the lockfile. Above 1.0 a
caret range usually already admits the new version, so the manifest does not
move and the lockfile is the whole change; below 1.0 a caret is locked to the
minor, so it does.

Writes no `node_modules`: install the result with `npm ci`.

**OPTIONS**

| Option    | Type    | Default  | Description                                 |
| --------- | ------- | -------- | ------------------------------------------- |
| `--tag`   | string  | `latest` | The dist-tag to take.                       |
| `--check` | boolean | `false`  | Report what would change and write nothing. |

**EXIT STATUS**

1 if the working directory holds no `package.json` or no `package-lock.json`. 1
if a named package is not a declared dependency. Otherwise 0, including when
every package is already current.

**EXAMPLES**

```
$ package-build bump
@heroiclands/package-build  20.6.0 → 20.7.0

Install it with `npm ci`, which resolves from the lockfile this just moved.
```

```
$ package-build bump @heroiclands/package-build --check
@heroiclands/package-build  22.6.0 → 22.7.0

Run without --check to take it.
```

**SEE ALSO**

`package-build clean`.

### `package-build yaml [paths..]`

**NAME**

Lint note frontmatter and every other YAML file in the repository.

**SYNOPSIS**

```
package-build yaml [paths..]
```

**DESCRIPTION**

The check that exists because a duplicate frontmatter key parses to
nothing and the note it belonged to silently lost every field, with every
later build pass reporting success. Needs no ESLint configuration of its
own, so a repository with one for its own source code
(`Song-of-Heroic-Lands-FoundryVTT`'s `src/`) keeps it untouched. Reads the
paths given, or every matched file; writes nothing.

**OPTIONS**

| Positional | Type      | Default                                                                                               | Description             |
| ---------- | --------- | ----------------------------------------------------------------------------------------------------- | ----------------------- |
| `paths`    | string(s) | every YAML file and markdown frontmatter git would consider (tracked, plus untracked and not ignored) | Files or globs to lint. |

**EXIT STATUS**

1 if any finding is an error. A warning-only run exits 0.

**EXAMPLES**

```
$ package-build yaml
package-build: 2 file(s) checked · 0 error(s) · 0 warning(s)
```

**SEE ALSO**

[Diagnostics](diagnostics.md).

### `package-build changelog check`

**NAME**

Lint release prose — pending changesets, or a `CHANGELOG.md` release section
— against the rules a changeset is actually held to.

**SYNOPSIS**

```
package-build changelog check [--release] [paths..]
```

**DESCRIPTION**

A changeset answers one question — who notices, and what do they see — and
holds one shape: one or more blocks, each a `**Label**` line on its own,
then bullets and nothing else. `check` refuses a lead paragraph, a bullet
under no label (`unlabelled`), prose between or after bullets (`stray-prose`),
text sharing the label's line (`label-line`), a label with no bullets
(`empty-block`), a nested list, a `#` heading, and a label that is neither in
the changelog `labels` nor `Miscellaneous` (`unknown-label`, an error naming
the declared labels). With no `labels` declared, only
`Miscellaneous` is accepted, and the finding names the option to declare.

**Labels.** A repository declares its labels, in display order, in the options
of the changelog entry in `.changeset/config.json`, beside the generator they
configure:

```json
"changelog": [
    "@heroiclands/package-build/changelog",
    { "labels": ["Verse", "Rendering"] }
]
```

`Miscellaneous` is implicit: every repository has it for the changes that fit
no declared label, it is never declared, and `changelog group` always writes it
last. A `labels` value that is not an array of distinct non-empty strings, or
that names `Miscellaneous`, stops `changelog check` and `changelog group`
with an error naming `.changeset/config.json`.

Under the shape, a changeset that reads like a pull-request description is
also refused: commit hashes, issue references, code fences, "Verified"
paragraphs, byte counts and test tallies, a bullet over forty words, or too
many bullets or lines for one entry. Each finding names the rule it tripped
and says what to write instead.

Default reads every pending changeset (`.changeset/*.md`; `config.json` and
`README.md` excluded) and checks each one's body, frontmatter fence dropped.
`--release` reads the first `## <version>` section of `CHANGELOG.md` instead
— the section a **Version Packages** branch is about to publish — and holds
it to the same shape. Its generated `## <version>` line is exempt, and a
`### <Bump> Changes` heading that remains is an error (`changes-heading`):
`changelog group` removes them.

A token that reads as code — `camelCase()`, a `path/with/slashes.ext`,
`SCREAMING_SNAKE` — outside any code span is a warning, not a failure: a
user-facing note sometimes needs one (`Compendium.hm3.items.Item.<id>`), but
rarely. Accented letters keep proper names such as HârnMaster whole, so a
fragment of one does not trigger a code-token warning. Every other finding is
an error. Reads the files given, or resolves its own defaults; writes nothing.

**OPTIONS**

| Positional  | Type      | Default                                                                                     | Description                                                                             |
| ----------- | --------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `paths`     | string(s) | `.changeset/*.md` (`config.json`, `README.md` excluded), or `CHANGELOG.md` with `--release` | Files to check.                                                                         |
| `--release` | boolean   | `false`                                                                                     | Check the first `## <version>` section of `CHANGELOG.md` instead of pending changesets. |

**EXIT STATUS**

1 if a named file does not exist. 1 if any finding is an error. A run with
only warnings — the code-like-token case — exits 0.

**EXAMPLES**

```
$ package-build changelog check
package-build: 1 file(s) checked · 0 error(s) · 0 warning(s)
```

```
$ package-build changelog check
.changeset/stanza-breaks.md:5:3: error: changelog-check/unknown-label "Poems" is not a declared label — declared: Verse, Rendering; Miscellaneous is always available
package-build: 1 file(s) checked · 1 error(s) · 0 warning(s)
```

**SEE ALSO**

[Diagnostics](diagnostics.md).

### `package-build changelog group`

**NAME**

Give the newest release its final shape (`group` is a sibling of `check`,
not one of its actions).

**SYNOPSIS**

```
package-build changelog group [paths..]
```

**DESCRIPTION**

`@heroiclands/package-build/changelog` writes each changeset's summary into
`CHANGELOG.md` as its own block, verbatim, under `### Major Changes`,
`### Minor Changes` or `### Patch Changes` — one block per changeset, in
whatever order Changesets read the files. `group` rewrites the first
`## <version>` section of `CHANGELOG.md` in place:

- Every `### … Changes` heading is removed.
- Blocks that share a label merge into one, bullets in file order, an exact
  duplicate bullet kept once.
- Blocks are ordered as the `labels` in `.changeset/config.json`
  declare them. A label the list does not declare follows the declared ones, in the order it first appeared, each reported as a
  warning naming it.
- `Miscellaneous` is always last, declared or not.

With no `labels` declared, blocks keep the order their label first
appeared in, `Miscellaneous` last. Every earlier release section is untouched,
byte for byte. Running `group` on its own output is a no-op.

For a release of three changesets, `### Major Changes` holding
`**Rendering**` and `**Miscellaneous**`, `### Minor Changes` holding `**Verse**`
and `**Rendering**`, and `### Patch Changes` holding `**Miscellaneous**` and
`**Verse**`, with `labels` of `Verse` then `Rendering`:

```markdown
## 2.0.0

**Verse**

- A verse div keeps its line breaks.
- A stanza break renders as a blank line.

**Rendering**

- Every page carries its section in the contents list.
- The search page lists the newest notes first.

**Miscellaneous**

- The tool prints a notice when a page has no title.
- An empty search no longer fails.
```

**OPTIONS**

| Positional | Type      | Default        | Description                         |
| ---------- | --------- | -------------- | ----------------------------------- |
| `paths`    | string(s) | `CHANGELOG.md` | Files to group, rewritten in place. |

**EXIT STATUS**

1 if a named file does not exist. 0 otherwise — an undeclared label is a
warning, never a failure.

**EXAMPLES**

```
$ package-build changelog group
package-build: 1 file(s) grouped · 0 warning(s)
```

```
$ package-build changelog group
CHANGELOG.md:12: warning: changelog-group/unknown-label "Scenery" is not declared in the changelog `labels` — filed after the declared labels, in order of first appearance
package-build: 1 file(s) grouped · 1 warning(s)
```

**SEE ALSO**

[`changelog check`](#package-build-changelog-check),
[`.changeset/config.json` labels](#package-build-changelog-check).

### `package-build bundle check`

**NAME**

Check that the staged manifest and code bundle agree (`check` is the only
action).

**SYNOPSIS**

```
package-build bundle check
```

**DESCRIPTION**

Verifies the generated manifest and the staged code bundle agree — catching
three ways a package builds successfully and still does not load, all
invisible to the bundler itself: the entry declared under both `esmodules`
and `scripts` (Foundry loads it twice), under neither (Foundry never loads
it), or under `esmodules` while the file only parses as a classic script
(which fails at runtime with a message about whatever `import` came first,
naming nothing about the manifest). Both files are read from the stage,
because the stage is what ships; nothing is written.

**OPTIONS**

None.

**EXIT STATUS**

1 if the staged manifest or bundle is missing — build the stage first. 1 if
the two disagree. Otherwise 0.

**EXAMPLES**

```
$ package-build bundle check
package-build: demo-package.mjs is declared under "esmodules" and loads as one.
```

**SEE ALSO**

`package-build manifest`, [Diagnostics](diagnostics.md).

### `package-build release`

**NAME**

Zip the staged package for a GitHub release.

**SYNOPSIS**

```
package-build release [--pdf | --no-pdf] [--website-images | --no-website-images]
```

**DESCRIPTION**

The artifact name comes from `packageKind` — a system ships as
`system.json`'s sibling, a module as `module.json`'s — so no repository
states it a second time. It also publishes the content index the manifest
advertises (`flags.metadataUrl`), its filename-bound SHA-256 sidecar, and, when the stage carries one,
`schema.json` — a repository that names `build/schema.json` in
`packageBuild.assets` gets it released beside the archive; one that does not
gets none. When the package has pictures, it writes the website image set too:
`<package>-website-<version>.zip` and its `.sha256` file (see
[`package-build website-images`](#package-build-website-images)).
`--no-website-images` skips the website image set. When the
stage carries `asset-sets/default.json`, it writes
`icons.zip` and `images.zip` too, one per picture root the stage holds, each
with that set. When the content tree holds notes beyond its homepage, it
also builds the content-tree book (see `package-build pdf`) and reports it
alongside the archive; `--no-pdf` skips that step for a release that has a
tree but does not want the book this time. A book that fails to build is
reported, never fatal — the archive above is the release regardless.

Configured Info manuals are generated separately and placed beside the archive.
They require GNU Texinfo 7 or later, including `makeinfo` and `install-info`;
a manual error fails the release even with `--no-pdf`. The stage and manual
output trees must be disjoint.

Reads the staged package and (for the book) the content tree; writes
`<artifact>.zip` and, unless skipped, the website image ZIP with its checksum
and the book, all under `build/dist`.

The command refuses output from a check build. When `build/CHECK-BUILD` or
`<paths.contentIndex>/CHECK-BUILD` exists, it fails before it reads the stage
(see [`package-build content check`](#package-build-content-check)).

**OPTIONS**

| Option             | Type    | Default | Description                                                                                       |
| ------------------ | ------- | ------- | ------------------------------------------------------------------------------------------------- |
| `--pdf`            | boolean | `true`  | Build the content-tree book. `--no-pdf` skips it even when the package would otherwise build one. |
| `--website-images` | boolean | `true`  | Build the website image ZIP and its checksum. `--no-website-images` skips them.                   |

**EXIT STATUS**

1 on any thrown error (an unstaged package, a manifest that advertises a
metadata file the content index never wrote, output stamped as a check build). Otherwise 0 — book findings
are reported on stderr but do not fail the release.

**EXAMPLES**

```
$ package-build release
✅ Packaged 1.0.0 for release: build/dist/module.zip (0.0 MB)
   No book: The content tree contains only a homepage, so there is no book to build.
```

**SEE ALSO**

`package-build pdf`, `package-build schema`, [Configuration](configuration.md).

### `package-build deploy <stage>`

**NAME**

Push the staged package into a Foundry data directory.

**SYNOPSIS**

```
package-build deploy <stage>
```

**DESCRIPTION**

Pushes the staged package into a Foundry data directory for the named stage.
`packageKind` and `packageId` come from the shared configuration rather than
being restated per repository. The destination is read from
`FOUNDRYVTT_<STAGE>_DATA` (a local filesystem path is copied; a
`[user@]host:/path` target is uploaded over SFTP, authenticated through the
running SSH agent unless `FOUNDRYVTT_<STAGE>_KEY` names an explicit key). The
deploy is staged and swapped rather than written in place, because a running
Foundry holds its LevelDB packs open and a replacement written underneath it
corrupts them. `.env.local` and `.env` are loaded first. Reads
`packageBuild.stageDir`; writes into the stage's data directory.

The command refuses a stage from a check build. When `build/CHECK-BUILD` or a
`CHECK-BUILD` file beside the stage exists, it fails before it copies anything
(see [`package-build content check`](#package-build-content-check)).

Once the new tree is in place, the previous one — renamed aside to
`<id>.old-<pid>` — is removed, along with any `<id>.old-<pid>` an earlier
deploy left beside the package, whatever its pid. A leftover tree still holds
a manifest, so Foundry reads it as a second copy of the package and logs it as
an invalid one on every start. Foundry running in a container writes files
owned by the container's user, which under rootless Docker is a mapped uid the
host user cannot unlink. When the host user is refused, a throwaway container
of the stage's image removes the tree as root on the same data root, the
mechanism `e2e` uses to hand its install to Foundry. If that fails too — no
`docker`, or a remote destination — the deploy still succeeds: it prints a
warning for each leftover tree, naming it and the command that removes it,
and leaves the tree under its `.old-<pid>` name for the next deploy to sweep.

**OPTIONS**

| Positional | Type   | Default | Description                                                              |
| ---------- | ------ | ------- | ------------------------------------------------------------------------ |
| `stage`    | string | —       | Target stage: `dev`, `qa`, `prod` or `test`. Any other value is refused. |

**Environment.** `FOUNDRYVTT_<STAGE>_DATA` is required: it is the
destination. The variables in the following table apply to an SFTP destination.
Local cleanup also resolves the settings listed under [`container`](#package-build-container-stage-action). `<PREFIX>` is
`packageBuild.deploy.envPrefix`, `SOHL` unless the repository sets another.

| Variable                   | Meaning                                                                                                                                      | Default                                                 |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `FOUNDRYVTT_<STAGE>_AGENT` | The SSH agent endpoint for this stage. `pageant` selects PuTTY's agent; a named-pipe path is accepted.                                       | `<PREFIX>_SFTP_AGENT`                                   |
| `<PREFIX>_SFTP_AGENT`      | The SSH agent endpoint for every stage.                                                                                                      | `SSH_AUTH_SOCK`, then on Windows the OpenSSH agent pipe |
| `FOUNDRYVTT_<STAGE>_PORT`  | The SFTP port. The same variable is the container's host port; see the warning below.                                                        | `<PREFIX>_SFTP_PORT`                                    |
| `<PREFIX>_SFTP_PORT`       | The SFTP port for every stage.                                                                                                               | `22`                                                    |
| `FOUNDRYVTT_<STAGE>_USER`  | The SFTP user, used when the destination names none (`user@host:/path`).                                                                     | `USER`                                                  |
| `FOUNDRYVTT_<STAGE>_KEY`   | The path of a private key file. When set, the key is used and no agent is consulted. No passphrase or password is read from the environment. | the agent                                               |

**Warning: one variable, two meanings.** `FOUNDRYVTT_<STAGE>_PORT` is read by
two commands for two different ports. `deploy` uses it as the SSH port of a
remote destination. `container` and `e2e` use it as the host port the stage's
Foundry container publishes (default `30000` for `dev`, `30001` for `qa`,
`30002` for `prod` and `30003` for `test`; a stage declared under
`packageBuild.container.stages` takes its `port`). Setting it to move a
container off its default port therefore also moves the SSH port a remote
`deploy` of that stage dials, and a stage with a remote
`FOUNDRYVTT_<STAGE>_DATA` and a container port set cannot have both right.
Leave it unset for a remote stage and declare the container's port in
`packageBuild.container.stages.<stage>.port`, and use `<PREFIX>_SFTP_PORT` for
a remote SSH port other than `22`.

**EXIT STATUS**

1 if `FOUNDRYVTT_<STAGE>_DATA` is unset. 1 on any other thrown error.
Otherwise 0, including when the previous tree is left behind with a warning:
the new package is installed either way.

**EXAMPLES**

```
$ package-build deploy dev
package-build: No destination configured for stage 'dev'. Set FOUNDRYVTT_DEV_DATA — for example FOUNDRYVTT_DEV_DATA="/path/to/foundryvtt/data".

$ FOUNDRYVTT_DEV_DATA=/tmp/pb-docs-demo-410-data package-build deploy dev
Deploying /private/tmp/pb-docs-demo-410/build/stage → /tmp/pb-docs-demo-410-data/Data/modules/demo-package (local copy)
Deployed stage 'dev' successfully.

$ package-build deploy test
Deploying /srv/pkg/build/stage → /srv/fvtt-test/Data/systems/sohl (local copy)
Deployed stage 'test' successfully.
/srv/fvtt-test/Data/systems/sohl.old-4242: warning: the new package is installed, but its previous tree could not be removed (docker was not found on PATH. Install Docker and make sure the `docker` CLI is available.); remove it with `docker run --rm --user 0:0 --volume /srv/fvtt-test:/data --entrypoint rm felddy/foundryvtt:14 -rf /data/Data/systems/sohl.old-4242`
```

**SEE ALSO**

`package-build container <stage> <action>`, `package-build e2e <action>`,
[Configuration](configuration.md).

### `package-build website-images`

**NAME**

Build the website image set into a ZIP with a SHA-256 file.

**SYNOPSIS**

```
package-build website-images [--out <dir>]
package-build website-images --check-environment [--check-network]
```

**DESCRIPTION**

Builds every picture the package has under the `website` image profile (see
[Image profiles](reference/image-profiles.md)) and writes
`<contentPackage>-website-<version>.zip` and `<contentPackage>-website-<version>.zip.sha256`.
The version is `package.json`'s `version`. `release` runs the same build unless
`--no-website-images` is set, and writes both files beside the release archive.
The images are not stored in the repository.

The website profile allows AI masters, so the ZIP holds the pictures the Foundry
package ships and the ones it leaves out. Each picture has the bytes the Foundry
stage writes: `packageBuild.assetTransform` applied, and art masters rendered
by the same step. These pictures have the Foundry stage's size, because no
separate screen size is defined yet.

The set also holds each [image recipe](reference/image-recipes.md) of the
package, rendered under the `website` profile into `images/<name>`. A recipe
whose `profiles` leave out `website` adds no picture. A recipe needs the content
session, so the build reads the notes, the masters and the pinned fonts as the
Foundry stage does.

The ZIP holds `website-images.json` first, then the pictures as `icons/<name>`
and `images/<name>`. The manifest names the package and version, and lists each
picture's address, its path in the ZIP, its source path, its size, its SHA-256
and whether the Foundry package ships it. The entry of a picture a recipe built
also has a `recipe` object. It holds the recipe's address and its master as
`<repository path>#sha256:<digest>`, which is `null` for a drawn recipe. The
`.sha256` file is `<digest>  <zip name>`, the form `sha256sum -c` reads.

The ZIP is reproducible. Members are in path order, every entry has one date
(`SOURCE_DATE_EPOCH` when set, otherwise 1980-01-01 UTC), permissions are fixed,
and the compression level is fixed. The same pictures give the same SHA-256 on
macOS and Linux with the same Node.js release. A package with no pictures
writes no ZIP.

**OPTIONS**

| Option                | Type    | Default      | Description                                                                                                        |
| --------------------- | ------- | ------------ | ------------------------------------------------------------------------------------------------------------------ |
| `--out`               | string  | `build/dist` | The directory the ZIP and its checksum are written to.                                                             |
| `--check-environment` | boolean | `false`      | Check that `python3`, its `venv` module and pip work for drawn image recipes, then exit. Nothing is built.         |
| `--check-network`     | boolean | `false`      | With `--check-environment`, also download the `pip` package into a temporary directory to prove PyPI is reachable. |

**EXIT STATUS**

1 when a picture's file has no address, a provenance record cannot be read, an
image recipe raises a finding, or the output directory lies inside a private art
root. With `--check-environment`, 1 when `python3`, its `venv` module, pip or
(with `--check-network`) PyPI is missing, and a message names the missing piece.
Otherwise 0.

**EXAMPLES**

```
$ package-build website-images
✅ Website images: build/dist/thalorna-website-1.0.0.zip (582 pictures, 41.2 MB, sha256 3f1c…)
```

**SEE ALSO**

`package-build release`, `package-build cdn publish`,
[Image profiles](reference/image-profiles.md).

### `package-build cdn publish`

**NAME**

Upload the pictures in a website image ZIP to the CDN, and publish the art the
package leaves out as a named asset set.

**SYNOPSIS**

```
package-build cdn publish [--dest internal|cloudflare] --zip <file> --set <file> --name <display name> [--prune] [--dry-run]
```

**DESCRIPTION**

Publication is manual and separate from site building and deployment. No build
or release runs it. The shared `publish-package-cdn.yml` workflow in
`HeroicLands/.github` runs it with `--dest cloudflare` from a release tag and
the SHA-256 in the release's `.sha256` file, and refuses a release tree that
carries `package-build.config.mjs`, `.env` or `.env.local`; see
[Release and deploy](guides/release-and-deploy.md#the-shared-release-and-publish-workflows). It publishes the contents of the website image ZIP that
`package-build website-images` writes and a release attaches; it builds no
pictures of its own. The `.sha256` file must sit beside the ZIP, and the ZIP
must match it and belong to the package. `--dest internal` is the default: pictures go to
`atlas:/srv/preview/cdn`, served at `https://cdn.internal.heroiclands.org`.
`--dest cloudflare` uses the existing R2 bucket served at configured `site.assets`
(normally `https://cdn.heroiclands.org`). Each destination uses the same planner,
transforms, object keys and publication rules.

Every member of the ZIP is uploaded as it is named there, `icons/<basename>` or
`images/<basename>` — shipped and left-out pictures alike, because the website
draws every one of them from the same address the site build gives it. The
members hold the bytes the staged package holds, since `website-images` applied
`packageBuild.assetTransform` when it built them. SVG is served as
`image/svg+xml`.

An object's key is its path below the selected CDN origin. For Cloudflare, `thalorna/images/thorn.webp` is
`https://cdn.heroiclands.org/thalorna/images/thorn.webp`.

`--set` names the set file, written at `<selected CDN origin>/<contentPackage>/<file>`.
It lists only the pictures the package leaves out — an address a set does not
list resolves to the shipped copy — taken from the ZIP's manifest, which
recorded the stage's rule, `packageBuild.shippingLicenses` included. Its shape is the shipped set's, with
each `source` the file's absolute CDN address:

```json
{
  "name": "Thalorna — illustrated",
  "package": "thalorna",
  "assets": [
    {
      "address": "thalorna-none-image-thorn",
      "source": "https://cdn.heroiclands.org/thalorna/images/thorn.webp",
      "target": "images/thorn.webp",
      "size": 48213
    }
  ]
}
```

Several sets may sit side by side under one package, each with its own file
name. `default.json` is refused: it is the shipped set's name. Internal receiver pruning removes other sets; Cloudflare pruning refuses when another set exists.

Internal publication without a configured receiver skips a picture when its bytes match. Cloudflare skips a picture at the same size, or compares its bytes when pruning. The set file is skipped when its bytes match.
Cloudflare uploads report each failed picture and continue with the rest.
Internal publication without a configured receiver stages the planned pictures together and sends them in
one rsync call, then publishes the set file in a separate call. A failed
picture transfer marks the whole staged batch failed and withholds the set
file, even if rsync copied some pictures before failing. The set file is
published only when all its pictures are confirmed on the CDN.

For Cloudflare, `--prune` removes objects under this package prefix that are absent from the ZIP and the named set. It refuses to prune when another top-level set JSON file exists. Pruning requires at least one picture and verifies every picture and the set before deleting. A failed verification prevents deletion. A dry run lists R2 objects to delete. R2 dry runs with `--prune` require credentials with list access. Retry a failed prune to finish deleting remaining stale objects.

**Refusals and reports.** A ZIP with no checksum file, a checksum that does not
match, no `website-images.json`, another package's pictures, a member the
manifest does not list, or a member whose bytes differ from the manifest stops
the run before anything is uploaded. A file under `icons/` or `images/` whose
name is no address, and a provenance record that cannot be read, are refused
when `website-images` builds the set. A note naming a picture the package
does not have, and a note naming left-out art that is not on the CDN when the
run ends, are warnings at the note's line and column: an art slot under
`data:`, an embed, or a body image.

**Internal access.** Install `rsync` and OpenSSH on the publishing machine.
The default uses your ordinary `atlas` SSH account, which must have write access
to `/srv/preview/cdn`. Keys come from your SSH configuration or agent; the command
uses batch mode and requires an already verified host key with
`StrictHostKeyChecking=yes`. It uses only rsync's receiver protocol, keeps keys out
of arguments and logs. Pruning requires a configured receiver. Transfer failures
report the exit code and a bounded, sanitized receiver diagnostic; local staging
failures name the operation and filesystem error code. Commands, key material and
full child-process errors are omitted.

For an existing restricted publisher credential, configure an SSH alias with its
`User preview-publish`, `IdentityFile` and verified `UserKnownHostsFile`. Then set
`CDN_INTERNAL_DESTINATION=your-alias:cdn` in the environment or `.env.local`.
The deployed forced command `rrsync -wo -munge /srv/preview` accepts that relative
destination; do not repeat `/srv/preview` for this account. The override accepts
only an SSH host alias followed by `:cdn` or `:/srv/preview/cdn`. It changes the
connection, not the public origin. This command neither installs credentials nor
changes server permissions.

Set `CDN_INTERNAL_RECEIVER` to the dedicated receiver's SSH alias to publish the
complete picture inventory and set in one verified transaction. The alias uses
batch SSH and a verified host key. The receiver must authorize the package and
support the transaction protocol. A failed receiver command stops publication.
Use `--prune` with the configured receiver to replace the package inventory with
the ZIP's pictures and named set. Other set files and stale pictures in that
package are removed. Pruning requires at least one picture. `--prune --dry-run`
reports the intended transaction without connecting to the receiver or counting
stale files. An internal dry run makes no SSH connection.

Without `CDN_INTERNAL_RECEIVER`, internal skip checks and set comparisons read
the CDN over HTTPS and compare picture bytes. An internal dry run without a configured receiver uses those reads, so the CDN must
be reachable from the LAN or VPN. A receiver dry run reports the complete
inventory without network access.

Cloudflare publication holds `.cdn-locks/<package>.json` during writes. If a run leaves the lock held, first confirm no publisher is running for that package. Then delete that exact lock object from the R2 bucket and retry. A failed upload prevents pruning. Run `--prune --dry-run` first to inspect the deletion list.

**Cloudflare credentials.** With `--dest cloudflare`, the store is the existing
S3-compatible bucket, signed with AWS Signature Version 4. Its settings are read
from the environment, after `.env.local` and `.env` are loaded:

| Variable                | What it is                                                                |
| ----------------------- | ------------------------------------------------------------------------- |
| `CDN_ENDPOINT`          | The S3 endpoint; for R2, `https://<account id>.r2.cloudflarestorage.com`. |
| `CDN_BUCKET`            | The bucket served at `site.assets`.                                       |
| `CDN_ACCESS_KEY_ID`     | The access key id of a token that can write the bucket.                   |
| `CDN_SECRET_ACCESS_KEY` | That token's secret. Never printed.                                       |

Setting some but not all of them is an error naming the missing ones. With none
set, `--dest cloudflare --dry-run` compares against `site.assets` read-only, and an
upload is refused. Internal publication ignores all four R2 settings.

**OPTIONS**

| Option      | Type    | Default    | Description                                                                        |
| ----------- | ------- | ---------- | ---------------------------------------------------------------------------------- |
| `--dest`    | string  | `internal` | `internal` for atlas; `cloudflare` for the configured R2 bucket.                   |
| `--zip`     | string  | —          | Required. The website image ZIP to publish; its `.sha256` file sits beside it.     |
| `--set`     | string  | —          | Required. The set file's name under the package's CDN root, a `.json` file.        |
| `--name`    | string  | —          | Required. The set's display name.                                                  |
| `--prune`   | boolean | `false`    | Remove stale package files through Cloudflare or the configured internal receiver. |
| `--dry-run` | boolean | `false`    | Show the intended publication; write nothing.                                      |

**EXIT STATUS**

1 when the ZIP or its checksum file is missing, unreadable or wrong, when a picture fails to upload, when
`--set` is `default.json` or a path, when Cloudflare `site.assets` is undeclared, when an internal destination or
planned relative key is unsafe, and when an upload lacks access to its store. Warnings about notes do not change
it. Otherwise 0.

**EXAMPLES**

```
$ package-build cdn publish --zip build/dist/thalorna-website-1.0.0.zip --set alt-art.json --name "Thalorna — illustrated" --dry-run
Dry run: comparing 582 pictures from thalorna-website-1.0.0.zip against https://cdn.internal.heroiclands.org, read-only.
  would upload thalorna/icons/anvilbdg.svg (969 bytes)
  …
  would upload thalorna/alt-art.json (582 assets)
Would upload 582, skipped 0, failed 0; https://cdn.internal.heroiclands.org/thalorna/alt-art.json lists 582 left-out pictures (would change).

$ package-build cdn publish --zip build/dist/thalorna-website-1.0.0.zip --set default.json --name Shipped
package-build: `--set default.json` is refused: `default.json` is the shipped set's name, the fallback every other set is read against. Name the set for its art
```

**SEE ALSO**

`package-build website-images`, `package-build release`,
[Configuration](configuration.md#site),
[Release and deploy](guides/release-and-deploy.md#publish-pictures-to-the-cdn).

### `package-build container <stage> <action>`

**NAME**

Run a stage's Foundry in a Docker container.

**SYNOPSIS**

```
package-build container <stage> <start|stop|restart|recreate|rm|status|logs|pull>
```

**DESCRIPTION**

Runs a stage's Foundry in a Docker container, bind-mounted at the same
`FOUNDRYVTT_<STAGE>_DATA` directory `deploy <stage>` installs into — nothing
about the destination is stated twice. `.env.local` and `.env` are loaded
first.

`start` requires the stage's data root to exist and runs the image, passing
through `FOUNDRYVTT_<STAGE>_VERSION`, `FOUNDRYVTT_<STAGE>_WORLD` and
`FOUNDRYVTT_<STAGE>_LICENSE_KEY` when set. Every other `FOUNDRY_*` and
`CONTAINER_*` variable passes through too, except that `FOUNDRY_USERNAME` and
`FOUNDRY_PASSWORD` are withheld when the image has no use for them: the pinned
build's `foundryvtt-<version>.zip` is already in the cache (`FOUNDRYVTT_CACHE`,
or `container_cache` beneath the data root when that is unset) and a licence
is available without the account (a licence key of 24 characters or more, or
`Config/license.json` in the data root). Given an account, the image signs in
to foundryvtt.com and requests a download URL on every container it creates,
cached or not, and a request refused with HTTP 429 stops it before Foundry
starts. `stop` stops it. `restart` stops
it, clears a stale lock left by an unclean shutdown, and starts it again —
not `docker restart`, which leaves no window to clear the lock. `recreate`
removes the container first, so a changed world, license or cache
environment variable actually takes effect, then starts fresh. `rm` removes
the container. `status` runs `docker ps` filtered to this stage's container
name. `logs` follows its log. `pull` pulls the configured image.

The image is `FOUNDRYVTT_CONTAINER_IMAGE`, then `packageBuild.container.image`,
then felddy's tag for the pinned build (`felddy/foundryvtt:14.359` for a stage
pinned to `14.359`), because each image installs its own build by default and
warns that a different `FOUNDRY_VERSION` may not work with it. A stage with no
exact pin takes the major tag of its pin or of `compatibility.minimum`
(`felddy/foundryvtt:14`), and a package that declares neither floats on
`felddy/foundryvtt:release`.

**OPTIONS**

| Positional | Type                                                                                  | Default | Description                                     |
| ---------- | ------------------------------------------------------------------------------------- | ------- | ----------------------------------------------- |
| `stage`    | string                                                                                | —       | Target stage, e.g. `dev`, `qa`, `prod`, `test`. |
| `action`   | string, one of `start`, `stop`, `restart`, `recreate`, `rm`, `status`, `logs`, `pull` | —       | What to do with the stage's container.          |

**Environment.** `FOUNDRYVTT_<STAGE>_DATA` (`start`, `restart`, `recreate`).
`FOUNDRYVTT_<STAGE>_PORT` is the host port the container publishes. It
overrides `packageBuild.container.stages.<stage>.port`, which overrides the
default for the stage (`30000` for `dev`, `30001` for `qa`, `30002` for `prod`,
`30003` for `test`); a stage with none of the three is refused. **The same
variable is the SFTP port of `deploy <stage>`**, so setting it for a stage
whose `FOUNDRYVTT_<STAGE>_DATA` is a remote destination also changes the port
that deploy dials; see the warning under
[`deploy`](#package-build-deploy-stage). `FOUNDRYVTT_<STAGE>_VERSION`,
`FOUNDRYVTT_<STAGE>_WORLD`, `FOUNDRYVTT_<STAGE>_LICENSE_KEY`,
`FOUNDRYVTT_CONTAINER_IMAGE`, `FOUNDRYVTT_CACHE` (a shared download-cache
mount), `FOUNDRYVTT_CONTAINER_USER` (passed to `docker run --user`; `0:0`
under rootless Docker makes the data root's files belong to the host user,
because the image otherwise runs Foundry as user 1000 and ignores
`FOUNDRY_UID` and `FOUNDRY_GID`), `FOUNDRYVTT_CONTAINER_S3` (`1` or `true`
runs an S3-compatible server beside the container; see
[an S3 server for the container](guides/e2e.md#an-s3-server-for-the-container)).

**EXIT STATUS**

The command's own status is `docker`'s exit status — `process.exit(status)`
— so a Docker failure surfaces as this command's own non-zero exit; `rm`
always exits 0, and `restart` ignores the status of its `docker stop`. The
command itself exits 1 when Docker is not on `PATH`, when the stage has no
port, when a configuration error is thrown, when a
`FOUNDRYVTT_CONTAINER_S3` input file is missing or irregular, and (for
`start`/`restart`/`recreate`) when the stage's data root is unset, does not
exist or is a remote target.

**EXAMPLES**

```
$ FOUNDRYVTT_DEV_DATA=/tmp/pb-docs-demo-410-data package-build container dev status
CONTAINER ID   IMAGE     COMMAND   CREATED   STATUS    PORTS     NAMES
```

**SEE ALSO**

`package-build deploy <stage>`, `package-build e2e <action>`,
[Configuration](configuration.md).

### `package-build e2e <action>`

**NAME**

Drive the repository's end-to-end suite against a served Foundry world.

**SYNOPSIS**

```
package-build e2e seed
package-build e2e <run|open> [-- <suite args>]
package-build e2e fast [-- <suite args>]
package-build e2e sweep <version> [-- <suite args>]
```

**DESCRIPTION**

Stands a disposable Foundry world up against the end-to-end stage and drives
the repository's own end-to-end suite against it — the suite itself is never
this package's; it is named in `packageBuild.e2e.suite`. The stage is
`packageBuild.e2e.stage`, `test` unless the repository names another, and
every `FOUNDRYVTT_<STAGE>_*` variable below is read for that stage. `run`,
`open`, `fast` and `sweep` deploy through [`deploy`](#package-build-deploy-stage),
so the stage must be `dev`, `qa`, `prod` or `test` for them; only `seed`
accepts another name. For `run` and `open`, everything after the action is the
suite's own; for `sweep`, everything after the build is, and both are passed
through untouched. `fast` reads four flags of its own and passes the
rest to the suite. Neither is judged by this command line (`.strict(false)`;
see [Conventions](#conventions)). `.env.local` and `.env` are loaded first.

| Action  | Description                                                                  |
| ------- | ---------------------------------------------------------------------------- |
| `seed`  | Write the disposable world.                                                  |
| `run`   | Deploy, reseed, recreate the container, wait until _active_, then run.       |
| `open`  | The same from-scratch path as `run`, opening the suite's interactive runner. |
| `fast`  | The iteration loop: rebuild and re-run without tearing the world down.       |
| `sweep` | Repeat the full run against a Foundry build the repository does not pin.     |

`run`, `open` and `sweep` may change the pinned Foundry build; `sweep` exists
so `compatibility.verified` can be evidence rather than hope.

**OPTIONS**

`seed`, `run`, `open` and `sweep` have no options of their own: every flag
after the action belongs to the suite. `sweep` takes one positional, the
build.

| Positional | Type   | Default | Description                                                                                                                    |
| ---------- | ------ | ------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `version`  | string | —       | `sweep` only, required. An exact Foundry build, a major and a build number such as `14.367`. A bare major or a tag is refused. |

`fast` reads these flags itself; every other argument, and everything after
`--`, goes to the suite verbatim.

| Option       | Type    | Default | Description                                                                                                                                                                      |
| ------------ | ------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--build=`   | string  | `all`   | The build targets to run first: `all`, `none`, or a comma-separated subset of the names under `packageBuild.e2e.build`. They run in declared order. An unknown name is an error. |
| `--recreate` | boolean | `false` | Recreate the container instead of restarting it. A selected target declared `recreate: true` implies it, and a missing container is always created.                              |
| `--no-run`   | boolean | `false` | Rebuild, deploy and wait for the world, then stop without running the suite.                                                                                                     |
| `--spec`     | string  | —       | A spec for the suite: `--spec <file>` or `--spec=<file>` is passed on as `--spec <file>`.                                                                                        |

**Environment.** `FOUNDRYVTT_<STAGE>_DATA` is required for every action, where
`<STAGE>` is the end-to-end stage, and must be a local directory no other stage
shares among `dev`, `qa` and `prod`. `<PREFIX>` is `packageBuild.deploy.envPrefix`, `SOHL` unless the
repository sets another.

| Variable                                              | Meaning                                                                                    | Default                                                                                  | Read by                        |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ------------------------------ |
| `<PREFIX>_E2E_WORLD_ID`                               | The disposable world's id.                                                                 | `packageBuild.e2e.world.id`, then `<packageId>-e2e`                                      | `seed`, `run`, `open`, `sweep` |
| `<PREFIX>_E2E_WORLD_TITLE`                            | The world's title.                                                                         | `packageBuild.e2e.world.title`, then `<packageId> E2E`                                   | `seed`, `run`, `open`, `sweep` |
| `<PREFIX>_E2E_GM_NAME`                                | The Gamemaster's user name.                                                                | `packageBuild.e2e.gm.name`, then `Gamemaster`                                            | `seed`, `run`, `open`, `sweep` |
| `<PREFIX>_E2E_GM_PASSWORD`                            | The Gamemaster's password.                                                                 | `packageBuild.e2e.gm.password`, then `<packageId>-e2e`                                   | `seed`, `run`, `open`, `sweep` |
| `FOUNDRYVTT_<STAGE>_VERSION`                          | The Foundry build the container runs. `sweep` sets it to its `version` for the run.        | `packageBuild.container.stages.<stage>.version`, then `compatibility.minimum` when exact | `run`, `open`, `fast`, `sweep` |
| `FOUNDRYVTT_<STAGE>_LICENSE_KEY`                      | A licence key dedicated to the stage.                                                      | none                                                                                     | `run`, `open`, `fast`, `sweep` |
| `FOUNDRYVTT_<STAGE>_PORT`                             | The container's host port; see the warning under [`deploy`](#package-build-deploy-stage).  | `30003` for `test`; no default for any other stage                                       | `run`, `open`, `fast`, `sweep` |
| `HL_BROWSER_CACHE`, `HL_E2E_ROOT`, `FOUNDRYVTT_CACHE` | Locate the pinned browser's cache; see [Choose a browser](guides/e2e.md#choose-a-browser). | the user's cache directory                                                               | `run`, `open`, `fast`, `sweep` |

The other `FOUNDRYVTT_*` variables of [`container`](#package-build-container-stage-action)
apply to the container these actions create, except `FOUNDRYVTT_<STAGE>_WORLD`:
`run`, `open` and `sweep` replace it with the id of the world they seed, and
`fast` uses the variable as set.

**EXIT STATUS**

`seed` — 1 if the data-root variable of the configured end-to-end stage
(`FOUNDRYVTT_<STAGE>_DATA`) is unset, or on any other thrown error;
otherwise 0. `run`/`open`/`fast`/`sweep` — the command's own status is the
suite's own exit status, via `process.exit(status)`; 1 if
`packageBuild.e2e.suite` names no runner for the action being asked for.

**EXAMPLES**

```
$ FOUNDRYVTT_TEST_DATA=/tmp/pb-docs-demo-410-testdata package-build e2e seed
Seeded world 'demo-package-e2e' at /tmp/pb-docs-demo-410-testdata/Data/worlds/demo-package-e2e
  GM user:  Gamemaster (id heroiclandsE2EGM)
  password: demo-package-e2e

$ FOUNDRYVTT_TEST_DATA=/tmp/pb-docs-demo-410-testdata package-build e2e fast
package-build: This repository declares no end-to-end suite to `run`. Name one under `packageBuild.e2e.suite.run` — for example `run: [npx, cypress, run]`.
```

**SEE ALSO**

`package-build deploy <stage>`, `package-build container <stage> <action>`,
[Configuration](configuration.md).

---

## Content operations

### `package-build content build`

**NAME**

Build indexes, calendars, assets and packs from one captured content tree.

**SYNOPSIS**

```text
package-build content build --calendaria-version <version> [--sql-timings] [--sql-timings-file <path>] [--guard <name>=<module>]...
```

**DESCRIPTION**

The complete content build runs these existing operations in order:

1. Capture authored sources and prepare and publish fresh metadata, dictionary
   and terms indexes.
2. Emit calendar definitions and Calendaria imports from the published index.
3. Stage the configured assets, including calendars, provenance-filtered
   pictures, base styles and fonts.
4. Run content lint, link checks and pack compilation with the same live session.

Known-AI artwork masters must declare a non-AI alternative. Before publication,
the captured index resolves each target in this package or its required content
dependencies (`relationships.systems` or `relationships.requires`) and checks
its explicit non-AI status, picture type and Foundry shipping license. Optional
`recommends` packages cannot supply an alternative. Missing or invalid targets are errors at the master file.
The same validation applies whenever an operation builds the content index:
`package-build content-index`, `package-build content build`, `package-build site build`,
`package-build pdf`, `package-build lint`, `package-build links`, and
`package-build addresses diff`, as well as SQL-table preparation. `package-build manifest`
also validates when `packageBuild.converterData` is set. Website and PDF builds refuse invalid alternatives while
retaining original illustrations in successful output.
Assign and embed eligible alternatives before building existing artwork. See
[artwork alternatives](authoring/assets.md#non-ai-alternatives).

Finish dependency fetching and source generation before invoking the command.
Public and complete SQL preparations remain separate and each is reused by
operations needing that audience. No resolved index or source cache survives
into another invocation. Standalone commands and `content run` remain available.

Each artwork archive is used from its expanded directory in the shared download
cache. A build downloads, verifies and expands an archive only when that
directory is missing. The summary at the end of the build names each directory
and says whether the build reused it or created it:

```text
[…] Artwork archive artthalorna-originals-0.1.7-d4b74ed2…: reused in the shared download cache.
```

After the summary, the build runs [`package-build cache prune`](#package-build-cache-prune)
with `--yes`, at most once a day.

The command clears its index directory, generated calendar directory, pack JSON
and configured compiled pack directories before preparing publication. Other
stage files, including a manifest written by a parallel packaging task, remain.
Use `package-build stage reset` before starting the complete packaging workflow
when the entire stage must start empty. Build output paths must be outside the
captured content and picture roots. A phase that changes those inputs fails the
build, invalidates publication readiness and stops further use of the capture;
source generation belongs before this command.

After all three index files are published successfully, the command writes
`<paths.contentIndex>/.publication-ready` (normally
`build/content-index/.publication-ready`). It removes that marker during output
cleanup. The marker records a complete
published index, even when calendar emission, asset staging, lint, link checks or
compilation later fails.
A subsequent index consumer can check it to report independent findings after a
build failure. It does not replace checking the build's exit status. Clear the marker
before a surrounding workflow starts as well,
so failures before the command starts cannot expose an earlier run's index.
Never restore the marker or resolved indexes from a cache.

The command removes `build/CHECK-BUILD`, the stamp a
[check build](#package-build-content-check) leaves, once it has cleared its
outputs.

Preparation failure blocks publication and compilation but preserves useful
independent lint and link findings. Calendar or asset failure blocks compilation;
ordinary lint or link findings do not block an otherwise valid compile. Pack
generation still refuses to compile incomplete output. An advisory warning does
not fail the command.

The final timing summary includes eager capture and index derivation, SQL by
audience, publication, calendars, assets, validation, rendering and native pack
compilation. Stage times are exclusive: a nested SQL preparation is charged to
SQL rather than its calling stage. Counts, preparation reuse and peak process
RSS accompany the timings; importing the CLI and validating its arguments happen
before the measured build interval.

**Guards**

Each `--guard <name>=<module>` runs a guard module that uses
`createExceptionGuard` as exception guard `<name>`, so that its exceptions are
audited with the build's. The build then runs in a process of its own,
followed by each guard in turn, and the command reports
`config.exception-unmatched` and `config.exception-unused` once all of them
finish. The module path is resolved against the working directory. See
[Guards](configuration.md#guards).

```bash
package-build content build --calendaria-version 1.4.2 --guard outline=scripts/outline.mjs --guard coverage=scripts/coverage.mjs
```

**SQL timing report**

`--sql-timings`, `--sql-timings-file <path>` or the environment variable
`PACKAGE_BUILD_SQL_TIMINGS=1` turns on a report of the SQL work the `sql:all`
and `sql:public` stages do. After the build the report goes to stderr, or to
`<path>` when `--sql-timings-file` names one. Without any of the three, nothing
is counted or timed and the build does no extra work. With it, every output file
and diagnostic is identical: the timings reach only the report.

The report keeps four measures apart:

- **Occurrences** are the places a query is asked for, counted before any
  answer is reused. A fence written in five notes is five occurrences.
- **SQL executions** are the statements DuckDB actually runs, each timed by
  wall clock. An occurrence answered from an earlier answer has no execution.
- **Loads** are the openings of an audience's database, each of which loads
  every relation at once. A load is not a query.
- **Stub checks** are the requests to ask an authored fence again over the
  relation that includes stubs. The `all` audience requests one for each
  authored fence that selects no rows, including fences that allow empty results.
  The `public` audience requests one only for a fence that selects no rows and
  does not allow that, because the stub count reaches a reader only through
  that fence's error. A check runs SQL only when the corpus holds a
  stub and the fence may read `notes`. A fence whose text holds `notes` nowhere,
  in any case, builds no relation name at run time (no `query_table`, `query`,
  file or catalog function, string concatenation or formatting, variable,
  parameter or second statement) and spells every name plainly (no backslash,
  `&`, `U&` or `UESCAPE` escape, `E'…'` literal, character outside ASCII, or
  double-quoted identifier beyond ASCII letters, digits and underscores) and
  holds no string literal that may name a relation (no literal inside a `FROM`
  or `JOIN` clause, no doubled quote, no unterminated literal and no two
  literals separated only by whitespace or comments, which SQL joins into one)
  reads the same rows either way and excludes no stub; every other fence is
  checked. A check that runs SQL is also an SQL execution.

Answers are reused within one audience's preparation, and only there:

- An authored or generated fence whose exact text was already asked in that
  audience reuses the earlier rows, and an authored fence also reuses the
  earlier stub check.
- An inline scalar expression whose exact text was already asked in that
  audience reuses the earlier value. Fences and inline expressions do not
  share answers, so the same text as a fence and as an inline expression
  executes once as each.
- The note names a dictionary or glossary prints are read once per audience.
- The chronologies of many places are read in one `event-view-rows` query per
  calendar and per batch of places, and each place's chronology fence reuses
  its rows: the fence has an occurrence and no execution of its own. Its rows
  and columns are those the fence selects when run alone.
- The event views' other corpus-wide and per-note queries are not reused.

Each audience therefore executes a repeated fence text once and a repeated
inline text once, and the two audiences never share an execution.

The report has these sections:

1. One line per audience and a total: occurrences, distinct query texts, SQL
   executions and their summed time, loads and their time, stub checks and how
   many ran SQL, and the audience's exclusive stage time from the build's own
   timing summary. The stage time less the execution and load time is spent
   outside DuckDB, mostly rendering results.
2. The 40 slowest SQL executions, slowest first, one per line:
   `<elapsed ms> <audience> <file>:<line>:<column> <kind> <query>`, where
   `<query>` is the first 80 characters of the query text with its whitespace
   collapsed. Ties are ordered by file, then line.
3. The 40 query texts with the most execution time, each as
   `<total ms> <n> executions <m> occurrences <kind> <query>`: a fence written
   in seven notes that both audiences publish shows 2 executions and 14
   occurrences. A text counts once per kind, so a fence and its stub check are
   separate lines.
4. The 20 notes whose executions took longest in total, in the same form.
5. The execution time, executions and occurrences of each kind.
6. Each load, as `<elapsed ms> <audience> <content root>`.

A query's kind says what it answers:

| Kind                | What the query answers                                               |
| ------------------- | -------------------------------------------------------------------- |
| `sql-block`         | An authored `sql` fence, located at its opening line.                |
| `event-view`        | A generated event view's fence, located at its note's first line.    |
| `event-view-shape`  | Reading the relation types the event views depend on.                |
| `event-view-owners` | One corpus-wide query naming the notes a view has rows for.          |
| `event-view-count`  | One note's row count for a view that has no corpus-wide owner query. |
| `event-view-rows`   | One query answering many places' chronology fences at once.          |
| `stubs-excluded`    | An authored fence asked again over the relation that includes stubs. |
| `inline-sql`        | An inline scalar SQL expression, located at its note's first line.   |
| `labels`            | The note names a dictionary or glossary prints.                      |
| `other`             | A query asked without a location.                                    |

A query that reads the whole corpus rather than answering one note is located
at the content root. Paths are relative to the working directory, as in
diagnostics.

`--sql-timings-file` names a file of its own under the package's `build/`
directory. The build refuses the path before it reads any source or clears any
output when, after symbolic links are followed, it lies outside `build/`, is a
symbolic link, a directory or a file with more than one hard link, or overlaps
the package configuration, a content or asset root, an artwork root, a
configured path, or a directory the build writes, such as the content index,
the pack JSON or the stage. A refused path is never written. A build that fails
after the check still writes the report. The report is written to a new file
beside the destination and renamed over it, so an earlier report is replaced
rather than written over, and the destination is checked again just before the
rename.

```bash
package-build content build --calendaria-version 1.4.2 --sql-timings-file build/sql-timings.txt
```

**OPTIONS**

| Option                 | Type    | Default  | Description                                                                       |
| ---------------------- | ------- | -------- | --------------------------------------------------------------------------------- |
| `--calendaria-version` | string  | required | Calendaria import version, e.g. 1.4.2.                                            |
| `--sql-timings`        | boolean | false    | Report the SQL work and its wall time; also `PACKAGE_BUILD_SQL_TIMINGS=1`.        |
| `--sql-timings-file`   | string  | stderr   | Write the SQL timing report to this file under `build/`; implies `--sql-timings`. |
| `--guard`              | string  | none     | Run `<name>=<module>` as an exception guard audited with the build; repeatable.   |

**EXIT STATUS**

0 when every operation succeeds. 1 when arguments, preparation or any build
operation fails. Publication readiness alone does not mean the build passed.

**EXAMPLES**

```bash
package-build deps fetch
package-build content build --calendaria-version 1.4.2
```

**SEE ALSO**

`package-build content run`, `package-build content-index`, `package-build calendars`,
`package-build assets`, `package-build package compile`.

### `package-build content check`

**NAME**

Run the complete content build with SQL limited to selected notes, and mark
the output as a check build.

**SYNOPSIS**

```text
package-build content check --calendaria-version <version> [--notes <files...>]
```

**DESCRIPTION**

The check build runs the operations of
[`package-build content build`](#package-build-content-build) in the same
order: publication, calendars, asset staging, lint, link checks and pack
compilation. By default, it answers no SQL query. It does not take `--guard`,
`--sql-timings` or `--sql-timings-file`, and it does not run under a
coordinated exception run. It is meant for a pull request, which needs the
content index and every consistency check but no releasable output.

Without `--notes`, SQL is skipped as follows:

- **No database is loaded.** Neither audience's SQL database is opened, so no
  `sql` fence, inline SQL expression or event view is answered, and no fence
  is asked again over the relation that includes stubs.
- **Each fence becomes a placeholder.** Where a fence's table would be, the
  expanded body holds the line `*Table skipped in a check build.*`. A fence
  with a problem of its own, such as an unknown attribute or a file reference,
  still reports it.
- **An inline SQL expression reads as the number 0**, so the sentence around
  it still renders. An expression that expects text from the query sees a
  number instead.
- **Generated sections still run.** The derived lists, such as the places a
  note governs, read the records rather than the database. The dictionary and
  terms sections and page lists are prepared too. Event views are left out,
  because finding their rows needs the database.

An unselected note cannot report `table.sql-empty`, a query the database
refuses, or any other finding that needs a fence's rows. The headings that an
answered `_section` fence or an event view would add are absent, so their
anchors are missing from the index. An unselected note whose body is only an
`allow-empty` fence is a stub in `content build` but not in a check build,
because the placeholder line gives it a body. Every other finding is reported
as `content build` reports it, including those of the pack compile.

Pass `--notes` followed by one or more note file paths to answer their SQL
fences, inline queries and event views. Paths are relative to the working
directory, or absolute; quote paths containing spaces. Repeat `--notes` to
add files. Paths outside the captured content scope, including deleted files,
select no note. The command does not expand globs or find changed files itself.

Selected queries read the whole corpus with the same audience filtering as a
full build. The selection applies to all publication passes. Unselected notes
keep their placeholders and non-SQL generated sections. Every note remains in
the index, consistency checks and compile, including item and actor conversion.
A selected query can report empty results, query failures and rendering errors.
Even when every note is selected, the output carries the check stamp.

The `sql` exception stage does not finish, so the command audits no exception
entry whose rule `sql` owns. Nearly every rule is owned by all five stages, so
most exception entries are not audited in a check build. Only entries for rules
that `links` or `compile` owns alone are audited. The other four stages finish
as they do in `content build`.

**The check stamp**

The command writes `build/CHECK-BUILD` before it clears any output, and
`<paths.contentIndex>/CHECK-BUILD` beside the index. Each file says that the
output is a check build and is not valid for release. These commands refuse to
run while a stamp is present:

- `package-build release`
- `package-build deploy <stage>`

A complete `content build` removes both stamps. `package-build content-index`
removes the one beside the index. `.publication-ready` is written as in
`content build`, so a later index consumer can read the check build's index.

**OPTIONS**

| Option                 | Type     | Default  | Description                                  |
| ---------------------- | -------- | -------- | -------------------------------------------- |
| `--calendaria-version` | string   | required | Calendaria import version, e.g. 1.4.2.       |
| `--notes`              | string[] | none     | Answer SQL for these note files; repeatable. |

**EXIT STATUS**

0 when every operation succeeds. 1 when arguments, preparation or any build
operation fails. A check build that passes is still not valid for release.

**EXAMPLES**

```bash
package-build deps fetch
package-build content check --calendaria-version 1.4.2
package-build content check --calendaria-version 1.4.2 --notes "assets/content/Old Town.md" assets/content/Council.md
```

**SEE ALSO**

`package-build content build`, `package-build release`.

### `package-build content migrate attributes [paths..]`

**NAME**

Rewrite contextual attribute spellings in Markdown notes.

**SYNOPSIS**

```text
package-build content migrate attributes [paths..] [--check]
```

**DESCRIPTION**

Rewrites caption `type=` to `kind=`, glyph `size=` to `display=`, `ref` expression `form=` to `show=`, and `.name` span `ref=` to `addr=`. The command uses parsed key positions. It preserves quoted values, frontmatter, code examples, verse forms, and unrelated size or type attributes.

Paths name Markdown files or directories. With no paths, the command reads the configured content tree. If both spellings occur on one construct, that construct stays unchanged and produces a located warning.

**OPTIONS**

| Option    | Type    | Default | Description                                |
| --------- | ------- | ------- | ------------------------------------------ |
| `--check` | boolean | false   | Count affected files without writing them. |

**EXIT STATUS**

0 when every file is read, including when `--check` finds pending rewrites or conflicting spellings produce warnings. 1 when a path is missing or a file cannot be read or written.

**EXAMPLES**

```bash
package-build content migrate attributes --check
package-build content migrate attributes assets/content
```

**SEE ALSO**

`package-build content migrate spoiler`, `package-build content check`.

### `package-build content migrate spoiler [paths..]`

**NAME**

Rewrite spoiler marks from the `secret` spelling to the `spoiler` spelling.

**SYNOPSIS**

```text
package-build content migrate spoiler [paths..] [--check]
```

**DESCRIPTION**

The command rewrites each `:::secret` opener to `:::spoiler`, each `.secret`
class on a div, a heading, a span or a wikilink to `.spoiler`, and each
`secret` flag key in a reference, standing or item entry to `spoiler`. It
changes one token at a time, and only where the engine's own readers find a
mark, so prose, titles, quoted values, ids, shortcodes, paths and code
examples stay as written. The `gm` tag and SQL stay as written too. Before a
note is written, the command proves that its text differs only at the reported
tokens and that its front matter, blocks, headings, spans, wikilinks and SQL
read the same. A note whose proof fails stays as it was. A second run finds
nothing to change. Each `secret` spelling the command cannot place is a
`migrate.spoiler-unplaced` warning. Without paths, the command reads the
content tree. A rewritten note that needs formatting produces a
`migrate.spoiler-format` warning in both check and write modes; run
`package-build format --write` to format the note. The warning checks the whole note.

**OPTIONS**

| Option    | Type    | Default | Description                                           |
| --------- | ------- | ------- | ----------------------------------------------------- |
| `--check` | boolean | false   | Prove and count the rewrite without writing any file. |

**EXIT STATUS**

0 when every note is read and every rewrite is proved, including notes with
warnings. 1 when a path does not exist, a note's front matter does
not parse, or a proof fails.

**EXAMPLES**

```bash
package-build content migrate spoiler --check
package-build content migrate spoiler assets/content docs
```

**SEE ALSO**

`package-build lint`, `package-build content check`.

### `package-build content run <targets..>`

**NAME**

Run selected content checks and outputs from one captured source tree.

**SYNOPSIS**

```text
package-build content run <targets..> [--no-references] [--pack <name>] [--out <dir>] [--guard <name>=<module>]...
```

**DESCRIPTION**

Choose one or more of `index`, `lint`, `links` and `compile`. The command runs
each selected target once, in that order, regardless of the argument order.
They perform the same operations as `content-index`, `lint`, `links` and
`package compile`. The standalone commands remain available.

The selected operations share captured files, parsed frontmatter, content
records and exact-source markup scans. Public and complete SQL preparations
remain separate, as do prose-link checking and native document resolution.
Each invocation starts a fresh in-memory session; independent commands do
their own work. Finish dependency fetching, source generation and asset
preparation before running this command, and start a new invocation after
changing any input.

All selected preparations finish before the first output is written. If
source or writer preparation fails, `index` and `compile` leave existing
index, intermediate JSON and staged packs untouched. Read-only targets still
report the findings they can produce. An ordinary lint error does not block
an otherwise successful index or compile target. The command writes no
persistent source cache.

Selecting `compile` applies the package command's existing package-kind rule
before any writer. A documentation package can select `index` alone; selecting
`index compile` reports the compile refusal and leaves its index untouched.

Each `--guard <name>=<module>` runs a guard module that uses
`createExceptionGuard` as exception guard `<name>`, so that its exceptions are
audited with the content stages'. It requires every target and no `--pack`,
`--out` or `--no-references`. The content run then runs in a process of its
own, followed by each guard in turn, and the command reports
`config.exception-unmatched` and `config.exception-unused` once all of them
finish. The module path is resolved against the working directory. See
[Guards](configuration.md#guards).

**OPTIONS**

| Option                      | Type    | Default                  | Description                                              |
| --------------------------- | ------- | ------------------------ | -------------------------------------------------------- |
| `--references`              | boolean | true                     | Check frontmatter references during `lint`.              |
| `--pack` `<name>`           | string  | all configured packs     | Restrict `compile` to this pack.                         |
| `--out` `<dir>`             | string  | configured content index | Set the `index` output directory.                        |
| `--guard` `<name>=<module>` | string  | none                     | Run an exception guard audited with the run; repeatable. |

**EXIT STATUS**

0 when every selected target succeeds, including advisory warnings. 1 when
arguments or preparation fail, or any selected target reports an error.

**EXAMPLES**

```bash
package-build content run lint links
package-build content run index compile
package-build content run index lint links compile
package-build content run index lint links compile --guard spelling=scripts/spelling.mjs
```

**SEE ALSO**

`package-build content-index`, `package-build lint`, `package-build links`,
`package-build package compile`, [Configuration](configuration.md),
[Programmatic sessions](api.md#enginecontentsession).

---

### `package-build package <action> [pack] [entry]`

**NAME**

Compile a content tree into Foundry compendium packs, or reverse the
process.

**SYNOPSIS**

```
package-build package compile [pack]
package-build package unpack [pack] [entry]
package-build package clean [pack] [entry]
```

**DESCRIPTION**

`compile` walks the content tree, writes one intermediate JSON file per
document per pack, then compiles each declared pack's JSON into LevelDB —
and refuses to compile _any_ pack when generation reported an error, so a
broken pack never ships beside packs that built cleanly. `unpack` extracts a
built LevelDB pack back to JSON, for inspecting or hand-editing an entry.
`clean` removes a pack's compiled LevelDB (and, with `entry`, a single
unpacked entry). Named without `pack`, `compile` builds every declared pack;
named with one, only that pack. Reads the content tree (`compile`) or the
staged LevelDB packs (`unpack`, `clean`); writes the intermediate JSON and
the staged LevelDB packs.

**Refused for `packageKind: documentation`**, for every action — `compile`,
`unpack` and `clean` alike. A package of that kind declares no packs by
rule, so there is nothing to compile, unpack or clean; a run that exited 0
having done nothing would be the quiet failure this toolchain refuses
everywhere else. Its site is built by `package-build site build`, and its book by
`package-build pdf`.

**OPTIONS**

| Positional | Type                                        | Default             | Description                                                   |
| ---------- | ------------------------------------------- | ------------------- | ------------------------------------------------------------- |
| `action`   | string, one of `compile`, `unpack`, `clean` | —                   | The action to perform.                                        |
| `pack`     | string                                      | every declared pack | Name of the pack to act on.                                   |
| `entry`    | string                                      | every entry         | Name of an entry within the pack — `unpack` and `clean` only. |

**EXIT STATUS**

1 for `packageKind: documentation`, whatever the action. 1 if generation
reports any error — a pack that compiled zero entries from a non-empty
content tree, for instance, unless the pack declares `mayBeEmpty`. This
condition applies to `compile` only; `unpack` and `clean` have no generation
step to report against. 1 on any other thrown error. Otherwise 0.

**EXAMPLES**

```
$ package-build package compile   # packageKind: documentation
[…] ERROR: `packageKind: documentation` compiles no compendium, so there is nothing to compile. Build its site with `package-build site build` and its book with `package-build pdf`.

$ package-build package compile
[…] Content tree: 4 note(s) at /private/tmp/pb-docs-demo-410/assets/content
[…] Pack items: /private/tmp/pb-docs-demo-410/assets/content → …/build/packs-json/items
[…] Compiled 0 items:
[…] Pack journals: /private/tmp/pb-docs-demo-410/assets/content → …/build/packs-json/journals
[…] Compiled 3 journal entries (0 documentation entries)
[…] Pack items: compiling to LevelDB at …/build/stage/packs/items
[…] Pack journals: compiling to LevelDB at …/build/stage/packs/journals
[…] Pack compilation complete.

$ package-build package unpack
[…] Extracting pack items
[…] Extracting pack journals
Wrote welcome.json
```

**SEE ALSO**

`package-build site build`, `package-build pdf`, `package-build addresses diff`,
[Diagnostics](diagnostics.md), [Configuration](configuration.md).

### `package-build deps fetch`

**NAME**

Fill the caches a build resolves other packages through.

**SYNOPSIS**

```
package-build deps fetch [--from <zip|dir>] [--id <id>]
```

**DESCRIPTION**

The only action is `fetch`, which fills three caches under `build/cache/`:
the **content index** of every declared dependency and of every
`recommends` or `conflicts` relationship that declares `itemCatalog: true`,
the content index of every module those packages require, followed
transitively through each package's own published requirements (a game system
is never followed, and a cycle ends at the first module fetched twice),
the **item catalogue** of those that additionally declare `itemCatalog: true`,
the pinned **fonts zip** declared under [`fonts`](configuration.md#fonts),
and the **site navigation** —
`https://www.heroiclands.org/nav.json`, the header menu every package site
renders, fetched for every package because every package publishes a site.
Its own command rather than a step of `package compile` or
`site`, so neither reaches the network — a build that downloads silently is
not reproducible and hides a dependency's version change behind a passing
run. Each cache is stamped complete only once its fetch finishes, so a
half-finished one reads as cold.

Each artwork archive under [`art.archives`](configuration.md#artarchives) is
expanded into the shared download cache, as a build expands it, and no ZIP is
kept. An archive whose expanded directory is already complete is not
downloaded again. A download whose SHA-256 differs from the pin is refused,
with the error located at the entry.

The fonts zip is pinned the same way, by its URL and SHA-256 under `fonts`. It
is downloaded through the shared download cache and refused when its bytes do
not match the pin. It is then extracted into
`<paths.metadataCache>/.fonts/<sha256>/`, and an extraction already there for
the pinned digest is kept, so a second fetch downloads nothing. A zip without
`fonts.json` at its top level is refused. When the entry lists `mirrors`, each
is tried in order after `url` and the first download with the pinned digest is
used; the fetch fails only when every source has failed, and the error then
names each URL and why it failed. Each failure is located at the `fonts` entry.

For a pinned release, dependency fetch makes no network request for a dependency whose stored index is current: the saved receipt matches the dependency, version, manifest, forge, index URL and mirror, the stored manifest matches its recorded checksum, and the cached index bytes pass SHA-256 verification. Otherwise it reads the manifest and makes one release lookup per dependency, sending the stored entity tag when the forge returned one, and takes the SHA-256 of the exact content-index asset from the release metadata. The shared download cache verifies every hit. Forge availability and rate limits affect that lookup; a missing or invalid asset digest stops the fetch. A local `--from` artifact is read directly.

**Releases without a digest.** A GitHub asset without a digest stops the fetch. A Gitea release that publishes none is trusted on first use over HTTPS: the checksum of the first download is recorded in a pin receipt under `<paths.metadataCache>/.pins/`, which is `build/cache/metadata/.pins/` by default, one receipt per forge, build mirror, dependency and declared manifest URL. A Gitea fetch writes the receipt on its first successful use whatever the source of the checksum, a forge digest included, so a forge that later drops its digest stays held to it. Every later fetch of that identity must match it, and is refused, naming the receipt, when the downloaded bytes differ (the index is downloaded and rejected), the advertised index URL changes, the manifest reports another version, the forge starts publishing a different digest, or the receipt is unreadable, empty, over 16 KiB, a symbolic link or for another release. When it refuses, no index, pin or release record is kept; a fetch that loses a race leaves the winner's pin in place. Two fetches that race to their first use create the receipt exclusively, and the one that loses is refused unless it saw the same bytes. To accept a legitimately republished release, delete the named pin receipt and fetch again.

The pin guards against later changes, not against altered bytes at the first download. `package-build clean`, removing `build/` and a fresh checkout delete every pin receipt, and the next fetch is then a first use; a CI job that does not restore the metadata cache never has a pin. A dependency id, `compatibility.verified`, the version a manifest reports, each Item pack name, the `_id` of each document in an Item pack and a local index file name each become part of a cache path and must be one plain token (letters, digits, `.`, `+`, `_`, `-`, starting with a letter or digit, no `..`); anything else is refused naming the dependency and the manifest or local artifact it came from, on GitHub as on a Gitea forge. A version written as an unquoted number in the configuration is refused with a note to quote it. A manifest pack path that resolves outside the unpacked archive, symbolic links included, is refused.

**Choosing the forge.** The `PACKAGE_BUILD_FORGE_URL` environment variable names the forge the release lookup and downloads use. Unset or empty, it is GitHub, so a CI line that forwards an organization variable defaults to GitHub where the variable is absent. It is read only from the environment, never from `package-build.config.yaml`, so the committed configuration builds the same way for every contributor: set it in the shell profile, or as a CI organization variable, never in a committed file. The value is one HTTPS origin with no credentials, path, query or fragment; `github.com` and `api.github.com` name GitHub, and any other host must answer Gitea's unauthenticated `GET /api/v1/version` (one request per process, no token, no redirects) or the fetch stops with an error naming the variable; a host whose name contains `github` other than those two is refused without a request. A Gitea forge receives the declared GitHub release URLs as the same `/<owner>/<repo>/releases/download/<tag>/<file>` path on its own origin and is queried at `/api/v1/repos/<owner>/<repo>/releases/tags/<tag>`. A bad value stops the fetch with an error naming the variable. The fonts zip under [`fonts`](configuration.md#fonts) is read from its configured `url` as written, whatever `PACKAGE_BUILD_FORGE_URL` says; it is never moved to the forge.

The token variable depends on the forge: `PACKAGE_BUILD_GITHUB_API_TOKEN` for GitHub (a GitHub-issued read-only token) and `PACKAGE_BUILD_FORGE_TOKEN` for a Gitea forge (sent as `Authorization: token <token>`, and refused when empty). The GitHub token goes only to `https://api.github.com`. The Gitea token goes to the forge's API and to the manifest, archive and index downloads whose URL is on the forge's own origin, with redirects held to that origin; a URL on any other host is read without it. `PACKAGE_BUILD_FORGE_TOKEN_FILE` is a different variable: it supplies the token of a private build mirror, a mirror download uses it instead of `PACKAGE_BUILD_FORGE_TOKEN`, and the forge API never receives it. Neither is logged. A rate-limit error names the forge and the variable to set. See [dependency configuration](configuration.md#relationships).

```
# GitHub (the default)
package-build deps fetch

# A Gitea forge
PACKAGE_BUILD_FORGE_URL=https://git.example.org \
PACKAGE_BUILD_FORGE_TOKEN=<token> \
package-build deps fetch
```

Dependency manifest, archive and content index requests use up to five attempts for server
errors and network or response-body failures. Each attempt has a 60-second
timeout covering the response body. Retries wait 1, 2, 4 and 8 seconds, each
with less than 250 milliseconds of jitter. Client errors fail immediately;
the final error names the requested URL. For authenticated mirror requests,
network causes and response text are omitted.

A relationship may set `buildManifest` to a mirrored release manifest. Its
archive and content index are fetched from the same mirror directory, while the
public `manifest` remains the Foundry install address. See the relationship
configuration reference for the required version and URL rules. Set
`PACKAGE_BUILD_FORGE_TOKEN_FILE` to a private file containing one read-only
forge token to authenticate mirror requests. Authenticated mirrors require HTTPS,
except for loopback HTTP hosts. Authenticated redirects stay on the mirror origin.

`lint`, `links`, `site`, `pdf`, `map`, `reachability`, `package compile`,
`content run`, `content build`, `npc` and `vehicle` check the declared dependencies' content-index cache before reading notes or
writing output. Those that check it also check that a pinned fonts zip has
been fetched. A cold cache produces a diagnostic at the package configuration
file naming `deps fetch`. These checks only read local files; `deps fetch` is
the separate step that reaches the network.

The navigation is fetched first, because every package needs it and it
depends on nothing a repository declares — so a dependency whose release
cannot be read stops the run with the navigation already cached.

`--from` fills the cache from a locally built artifact — a package zip, or
the directory it was built from — instead of a release, which is what makes
testing a dependency change against its consumers possible before any of it
ships; `--id` names which declared dependency `--from` supplies, needed only
when the repository declares more than one. `--from` fills that one
dependency's caches and fetches the artwork archives and the pinned fonts zip,
which are downloaded from their pinned URLs whatever artifact `--from` names. The navigation is not an artifact of
any dependency, and is fetched by a plain `deps fetch`.

**OPTIONS**

| Option   | Type   | Default | Description                                                                              |
| -------- | ------ | ------- | ---------------------------------------------------------------------------------------- |
| `--from` | string | —       | Fill the cache from a locally built artifact instead of a release.                       |
| `--id`   | string | —       | Which declared dependency `--from` supplies. Only needed when more than one is declared. |

**EXIT STATUS**

1 on any thrown error — including `--from` with no `--id` when the
repository declares anything other than exactly one dependency. Otherwise 0,
including when the repository declares no dependencies at all.

**EXAMPLES**

```
$ package-build deps fetch
[…] Fetched the site navigation to build/cache/navigation/nav.json.
[…] No relationship declares `itemCatalog: true`; nothing to fetch.
[…] This package declares no dependencies.

$ package-build deps fetch --from build/dist/module.zip
[…] ERROR: --from needs --id when a package declares several dependencies (declared: none)
```

**SEE ALSO**

`package-build site build`, `package-build addresses diff`, [Configuration](configuration.md).

### `package-build types check`

**NAME**

Check project declarations.

**SYNOPSIS**

```sh
package-build types check [--project <tsconfig>] [--exports]
```

**DESCRIPTION**

Check a TypeScript project's declarations with library checking enabled. The
default `--project` is `tsconfig.json`. Diagnostics in `node_modules` are
excluded; diagnostics in project files name the file, line, and column.
`--exports` also checks every declaration entry point advertised by
`package.json` `exports`, including wildcard subpaths. Run it after generating
declarations.

**OPTIONS**

| Option      | Default         | Meaning                                     |
| ----------- | --------------- | ------------------------------------------- |
| `--project` | `tsconfig.json` | TypeScript project file.                    |
| `--exports` | off             | Include published declaration entry points. |

**EXIT STATUS**

1 when a project declaration fails to type-check or an exported entry point is
missing; otherwise 0.

**EXAMPLES**

```sh
package-build types check --project tsconfig.json
```

**SEE ALSO**

`package-build docs links`.

### `package-build docs links`

**NAME**

Check documentation links.

**SYNOPSIS**

```sh
package-build docs links [--root <dir>]
```

**DESCRIPTION**

Check relative Markdown links and heading anchors in a documentation tree.
Code fences and code spans are ignored. The default root is `docs`; use
`--root <dir>` for another tree. Missing targets and anchors are reported at
the link's file, line, and column.

**OPTIONS**

| Option   | Default | Meaning             |
| -------- | ------- | ------------------- |
| `--root` | `docs`  | Documentation root. |

**EXIT STATUS**

1 when a link or anchor fails to resolve; otherwise 0.

**EXAMPLES**

```sh
package-build docs links --root docs
```

**SEE ALSO**

`package-build docs index`.

### `package-build docs index`

**NAME**

Check documentation index coverage.

**SYNOPSIS**

```sh
package-build docs index [--root <dir>]
```

**DESCRIPTION**

Check that every Markdown page immediately inside each section directory is
linked from the documentation root's `README.md`. The default root is `docs`;
use `--root <dir>` for another tree. Each unlinked page is reported by path.

**OPTIONS**

| Option   | Default | Meaning             |
| -------- | ------- | ------------------- |
| `--root` | `docs`  | Documentation root. |

**EXIT STATUS**

1 when a page is not indexed; otherwise 0.

**EXAMPLES**

```sh
package-build docs index --root docs
```

**SEE ALSO**

`package-build docs links`.

### `package-build docs commands`

**NAME**

Check documentation for package commands and runnable programs.

**SYNOPSIS**

```sh
package-build docs commands
```

**DESCRIPTION**

Check command declarations in authored Markdown and references to runnable
programs. Public npm scripts require documentation; runnable programs under
`scripts/`, `utils/` and `tools/` require a declared reference or documentation.
Supporting libraries, hooks and workflows contribute known references; dynamic
code outside the program folders needs no exception. Documented npm scripts
also need no exception for dynamic executables. Known references to missing
scoped programs and invalid command declarations remain errors.

A script or program deliberately left undocumented is waived by an entry in
`exceptions`: the `commands.script-*` rules take the npm script name as the
address, and the `commands.program-*` rules take the repository-relative file
path. The command prints the summary of exception use and audits those entries.

Keep one-off utilities under `contrib/`, with a README explaining their purpose
and use. Every populated `contrib/` directory requires its own README. Programs
there are not checked. The
[configuration reference](configuration.md#command-documentation-check)
gives the full policy and an example of the exceptions.

**OPTIONS**

This action has no options. It reads the package's configuration and command
declarations from the repository.

**EXIT STATUS**

0 when command documentation is valid. 1 when a declaration, reference or
configuration fails validation, or an exception for the check's rules matches
nothing or suppresses nothing. Findings name the source file and its available
line and column.

**EXAMPLES**

```sh
package-build docs commands
```

**SEE ALSO**

`package-build docs info`, [Command documentation check](configuration.md#command-documentation-check).

### `package-build docs info`

**NAME**

Build this package's Info manuals from its command documentation.

**SYNOPSIS**

```sh
package-build docs info [--check | --list]
```

**DESCRIPTION**

Reads `packageBuild.texinfo` and `packageBuild.texinfoSource` from the consuming
package's configuration. The source folder defaults to `docs`. Participating
pages declare `texinfo` and may declare npm scripts and programs in `commands`
frontmatter. Sources, reports and images go under `build/texinfo`; Info manuals and
`dir` go under `build/info`. The build does not modify authored files.

`--list` prints a JSON array of expected release asset basenames, including `dir`,
or `[]` when no manual is declared. It reads the configuration and package name
without checking output files, reading manual pages, invoking tools or writing.
It cannot be combined with `--check`.

GNU Texinfo 7.0 or later supplies `makeinfo` and `install-info`. A missing or old
tool, tool failure or warning is an error. The manual date is `SOURCE_DATE_EPOCH`
or the latest commit time; a source tree without git sets that variable.

**OPTIONS**

| Option    | Default | Meaning                                                                         |
| --------- | ------- | ------------------------------------------------------------------------------- |
| `--check` | false   | Validate declarations and reachability without writing or invoking tools.       |
| `--list`  | false   | Print expected release asset basenames as a JSON array without writes or tools. |

`--root`, `--out` and `--title` belong to other docs actions and are not accepted
by this action. Configure the source folder with `packageBuild.texinfoSource` and the title in `packageBuild.texinfo`.

**EXIT STATUS**

0 means listing, validation or generation succeeds. 1 means a declaration, graph or tool
error, or that validation or generation has no declared manual. Listing an empty
manual set succeeds with `[]`. Findings name their source file and the
available line and column. A marked page outside every configured manual fails
validation; a valid one-page manual is accepted.

**EXAMPLES**

```sh
package-build docs info --list
package-build docs info --check
package-build docs info
info -f build/info/guide.info
```

**SEE ALSO**

[Manual configuration](configuration.md#packagebuildtexinfo).

### `package-build docs item-fields`

**NAME**

Render this repository's item-frontmatter reference.

**SYNOPSIS**

```
package-build docs item-fields [--out <path>] [--check] [--title <title>]
```

**DESCRIPTION**

Renders this repository's item-frontmatter reference from the `fields` each
`itemBuilders` entry declares, so every consuming repository documents its
own registry with the same command. The framing — where the page is filed,
its title, its preamble — comes from `docs.itemFields` in configuration;
`--out` and `--title` override it for a one-off render. `--check` compares
against the file already on disk instead of writing it, for a CI gate;
because staleness is a property of the whole generated file, no line is
named. Reads the configured `itemBuilders` registries; writes (or checks)
the destination file, or prints to stdout when none is configured and
`--out` is not given.

**A destination under `paths.content` gets a complete note, not a typeless
page.** The content-tree walk collects every published page by its `type:`,
so a generated page filed there needs the envelope every other note carries
or the walk drops it silently — no build failure, no page, every wikilink
into it dead. So when `--out` (or `docs.itemFields.out`) resolves inside the
content tree, the written file carries:

- `type: doc`, `subType: reference` — out-of-world lookup material, like
  every other generated reference page;
- `shortcode`, derived from the destination's basename — lowercase
  alphanumerics only, so `item-frontmatter.md` derives `itemfrontmatter` —
  unless `docs.itemFields.frontmatter.shortcode` gives one;
- `name.full`, from the page's title;
- `pack: none` — the page publishes to the website and compiles into no
  compendium document.

`docs.itemFields.frontmatter` is deep-merged over that envelope, so a
consumer may add keys (`description`, `tags`) or override any of the derived
ones. `--check` then compares the **whole** file, envelope included — a page
committed with a hand-written or stale envelope reads as out of date exactly
as a stale body does. A destination outside the content tree gets the page
body alone, with no frontmatter.

**OPTIONS**

| Positional | Type                                                               | Default | Description               |
| ---------- | ------------------------------------------------------------------ | ------- | ------------------------- |
| `action`   | string, one of `item-fields`, `links`, `index`, `info`, `commands` | —       | The documentation action. |

| Option    | Type    | Default                 | Description                                            |
| --------- | ------- | ----------------------- | ------------------------------------------------------ |
| `--out`   | string  | `docs.itemFields.out`   | Write to this file instead of the configured location. |
| `--check` | boolean | `false`                 | Compare against the file already there; write nothing. |
| `--title` | string  | `docs.itemFields.title` | The page's H1.                                         |
| `--root`  | string  | `docs`                  | Documentation root for `links` and `index`.            |

**EXIT STATUS**

1 if `--check` is given with no destination to compare against. 1 if
`--check` finds the file out of date. 1 on any other thrown error. Otherwise 0.

**EXAMPLES**

```
$ package-build docs item-fields --out docs/item-fields.md --title "Demo Item Fields"
[…] Wrote docs/item-fields.md

$ package-build docs item-fields --out docs/item-fields.md --title "Demo Item Fields" --check
[…] docs/item-fields.md is up to date.
```

**SEE ALSO**

[Configuration](configuration.md).

### `package-build prose lint [path]` and `prose score [path]`

**NAME**

Review sentence readability or score each note against a package's prose bands.

**SYNOPSIS**

```text
package-build prose lint [path] [--age <years>] [--threshold <count>] [--min-words <count>] [--rules readability|simplify|all] [--fail-on-warning]
package-build prose score [path] [--min-words <count>] [--fail-outside]
```

**DESCRIPTION**

Run the `lint` or `score` action from the package root. Pass a Markdown note while editing;
omit the path to read the configured `paths.content` tree. A directory path
scans Markdown files recursively and honors `skipDirectories`. A file path
analyzes that file alone, even in an excluded directory. Both actions read
source files and write nothing. They are optional editorial checks and are
outside `package-build lint` and the normal build.

Set defaults in `package-build.config.yaml` under `packageBuild.proseLint`:

```yaml
packageBuild:
  proseLint: { age: 21, threshold: 5, minWords: 8, rules: readability }
  proseScore:
    minWords: 80
    bands:
      flesch: { min: 45, max: 80 }
      syllablesPerWord: { max: 1.65 }
```

No configuration is required. `proseLint` uses the defaults shown. The
`proseScore` default is `minWords: 80` with no bands; the example bands express
one package's editorial preference, not a toolchain standard. `age` is the
intended reader's age in years. `threshold` is the number of seven readability
algorithms that must classify a sentence as difficult before it is reported.
For example, a threshold of 5 reports a sentence if five or more algorithms
flag it; a threshold of 7 reports only unanimous findings. Lint's `minWords`
excludes shorter sentences. `rules: readability` reports difficult sentences;
`simplify` reports wording suggestions; `all` reports both. The CLI options
override individual settings. Lint numeric settings are positive integers;
`threshold` is at most 7.

Lint analyzes Markdown paragraphs, including those in blockquotes, with `retext-english` and the selected
readability or simplify rules; `retext-stringify` completes the text pipeline.
Frontmatter, headings, lists, GFM tables, code blocks and inline code, image
embeds, wikilinks, and inline expressions are excluded. The body of an ordinary
directive such as `:::info` remains prose; SQL directive bodies are excluded.
Each suggestion is a warning with a file, line,
column, rule ID, confidence, offending sentence, and `expected` replacement
list. The source location marks the difficult sentence or the specific phrase
that could be simplified. Readability confidence is the number of algorithms
that found the sentence difficult, out of seven. Simplify suggestions have no
numeric confidence score, so they say `unscored`. `expected` lists suggested
replacements; `[]` means the rule offers no replacement and may recommend
deleting a word or rewriting a sentence. Suggestions are advisory and are
never applied automatically. `--fail-on-warning` makes a selected rule's
suggestions an explicit exit-code gate.

Score uses the same paragraph selection. It reports Flesch reading ease,
syllables per word, mean and longest sentence length, unfamiliar-word percentage
against the Dale–Chall list, and nominalizations per thousand words. A
nominalization is counted by its word ending (`-tion`, `-sion`, `-ment`,
`-ness`, `-ity`, `-ance`, `-ence`, or `-ism`); this is a mechanical count, not a
grammar judgment. Coverage is the percentage of readable body words included
in the score: headings and lists count toward the body but are not scored.
Review low-coverage notes in context. A note with fewer than score's `minWords`
is reported as insufficient and is not compared with bands.

Under `packageBuild.proseScore.bands`, any of `flesch`, `syllablesPerWord`,
`meanSentenceWords`, `longestSentenceWords`, `unfamiliarWordPercent`, and
`nominalizationsPer1000Words` may set `min`, `max`, or both. Limits are finite
numbers and a minimum cannot exceed a maximum. Violations are warnings. The
directory summary pools sentence, word, and syllable counts across sufficiently
long notes before computing Flesch; it is not an average of note scores.
`--fail-outside` makes band violations an explicit gate. No band is enforced
until the package declares it.

**OPTIONS**

| Input               | Default                    | Meaning                                      |
| ------------------- | -------------------------- | -------------------------------------------- |
| `path`              | configured `paths.content` | Markdown file or content tree                |
| `--age`             | 21                         | Lint reader age in years                     |
| `--threshold`       | 5                          | Lint readability algorithms required (1–7)   |
| `--rules`           | `readability`              | Lint rules: `readability`, `simplify`, `all` |
| `--min-words`       | 8 lint; 80 score           | Minimum words per sentence or note           |
| `--fail-on-warning` | false                      | Fail lint on selected rule findings          |
| `--fail-outside`    | false                      | Fail score when a note crosses a band        |

**EXIT STATUS**

0 after an advisory report; 1 for invalid options, unreadable paths, or an
explicit failure condition.

**EXAMPLES**

```bash
package-build prose lint assets/content/Lore/Harbor.md
package-build prose lint assets/content/Lore/Harbor.md --rules simplify
package-build prose lint assets/content/Lore/Harbor.md --fail-on-warning
package-build prose lint
package-build prose lint assets/content --age 18 --threshold 6 --min-words 10
package-build prose score assets/content/Lore/Harbor.md
package-build prose score assets/content/Lore --fail-outside
```

For a note whose fifth line says `The utilization is very high.`, lint with
`--rules simplify` can report:

```text
assets/content/Lore/Harbor.md:5:5: warning: retext-simplify/utilization: confidence=unscored; sentence="The utilization is very high."; expected=["use"]; Unexpected `utilization`, use `use` instead
```

Open the file at line 5, column 5, and decide whether `use` suits the context.
The rule ID identifies the suggestion if you need to search or group results.

**SEE ALSO**

[`package-build lint`](#package-build-lint-root),
[Configuration](configuration.md#packagebuildproselint).

### `package-build lint [root]`

**NAME**

Check a content tree's addresses and frontmatter without compiling it.

**SYNOPSIS**

```
package-build lint [root] [--no-references]
```

**DESCRIPTION**

Declared Markdown manuals are checked for valid metadata and reachability.
This check writes no output and does not require Texinfo tools.
Markdown files without frontmatter are guides, and content lint skips them.

Checks a content tree's addresses and frontmatter without compiling anything
— no LevelDB is opened and no Foundry manifest is needed. Beyond address
well-formedness, it
checks frontmatter against the declared vocabulary and each system's `sohl:`
/ `hm3:` block, the package's charset (so a book can pick a font that covers
it), that an icon a note writes is one the registry declares, and that
markup inside a note's body does not smuggle in a character the charset
check cannot see. A being's appearance is held to
[a being's look](reference/format-details.md#a-beings-look): `complexion` a
list, and `extra_features` only short plain descriptions of physical marks.
`--no-references` turns off the check that a frontmatter
shortcode reference lands, including references in schema-declared system
fields, for a tree whose cross-package references it cannot see. Address
references in system fields resolve against this package and its declared
dependencies; exact Item UUID validation remains part of compilation. Reads
the content tree named by `root`, defaulting to
`paths.content`; writes nothing.

Lint and publication apply the configured [settlement population policy](configuration.md#settlement-population)
and the [`exceptions` list](configuration.md#diagnostic-exceptions). When
exceptions are configured, lint ends with the number of findings each one
suppressed. Lint audits only the exceptions whose rules are owned by `sql` and
`lint` alone, and only when it runs over the whole content tree with references
checked. A settlement rule is also owned by `index` and `compile`, so only a
full `content run index lint links compile` or `content build` reports an
unmatched or unused settlement exception; see
[auditing and the run summary](configuration.md#auditing-and-the-run-summary).

Every configured language note declares `data.roman`, the NFC Roman characters
the language adds to the shared standard: letters in accepted cases, accents,
catch signs and digits. Lint checks language-tagged text before mapping, using the
same inventory for a configured name and its BCP 47 tag. Visible linked labels
are checked; destinations, attributes and verse structure are excluded. An
explicit empty inventory declares no additions. External tags without
a language-note association retain their ordinary behavior. Standalone
`package-build markdown` does not load these inventories.

Name marking is advisory: lint checks explicit `.name` spans and name
wikilinks against the [name-marking
conventions](authoring/links-and-markup.md#marking-names-in-prose). It warns
when a `.name` span without `ref` names an indexed note. Plain prose is not searched
for names. It builds one matcher from the current local and dependency names,
then reports each affected occurrence at its exact source location. These warnings
also appear when `lint` is selected in `content run`; they do not fail the run.

Lint also emits one grouped package advisory for marked names without an
indexed full-name or listed-form match, ignoring case, and for conflicting supplied classifications.
It lists every source use and is located at the earliest reported span.
Untyped uses and compatible type/subtype refinements do not conflict.
An invalid supplied `.name` `data-type` is a located preparation error and
prevents selected writers. See the same name-marking guide for typed examples.
A `.name` `ref` that resolves to no note is a located lint error at its value;
a `ref` on a span without `.name`, a `ref` beside `data-type` and a malformed
page-local key are located preparation errors.

Content lint computes source positions when it emits findings and shares each
note's YAML position document across consecutive lookups.

The final summary reports wall time in milliseconds for `index` (collecting
content records), `SQL` (opening relations and preparing tables, inline queries
and generated sections), and `validation` (building the link index and running
the checks). These are elapsed durations from a monotonic clock, including any
waits within each stage. They are prose summary output, separate from positioned
findings, and appear whether completed validation passes or reports errors.

**OPTIONS**

| Positional | Type   | Default                        | Description           |
| ---------- | ------ | ------------------------------ | --------------------- |
| `root`     | string | the configured `paths.content` | Content tree to lint. |

| Option         | Type    | Default | Description                                         |
| -------------- | ------- | ------- | --------------------------------------------------- |
| `--references` | boolean | `true`  | Check that a frontmatter shortcode reference lands. |

**EXIT STATUS**

1 if any finding is an error (a warning-only run — the schema comparison's
unemitted-field advisories, for instance — exits 0). 1 if the content index
itself could not be built for any note. Otherwise 0.

**EXAMPLES**

```
$ package-build lint
[…] No `itemBuilders` registry declares the vocabulary of `demo`, so that system's block is unchecked — a key inside one is discarded at compile with no warning. Declare `itemBuilders: [demo]`.
[…] No published schema for demo@1.0.0, so emitted `system` fields are unchecked. A system generates its own; a module gets one from `package-build deps fetch`.
[…] Addresses and frontmatter are well-formed (4 address(es) across 4 note(s)).
```

**SEE ALSO**

`package-build links [root]`, `package-build reachability <dir> [file]`,
`package-build content-format schema`, `package-build content-format fields`,
[Diagnostics](diagnostics.md),
[Configuration](configuration.md).

`package-build content-format <action>` checks a content-format specification
against reality, in
two ways that fail for different reasons at different times: `schema`
and `fields`, one section below per action. Both read the
specification named by `--spec`, defaulting to `engine/content-format.yaml`,
and write nothing.

### `package-build items coverage`

**NAME**

`package-build items coverage` — report this package's item notes that lack a
system block.

**SYNOPSIS**

```sh
package-build items coverage --system <id> [--json]
```

**DESCRIPTION**

The report lists each item note without a block for the selected system,
grouped by its `data.kind`, with counts per kind and a total. Each text line
locates the item note's `type` in the source. An item note without `data.kind`
appears under `unspecified`. Entries listed in a being or culture are not
separate item notes. The command reads the configured content tree, including
its directory exclusions, and does not write files. The report runs only on
request; build and lint do not run it. When every item has a block, text output says `0 items lack a <system> block`.

**OPTIONS**

- `--system`: a system ID declared by the package; required.
- `--json`: write an object with `system`, `total`, and `groups`. Each group
  has `kind`, `count`, and `items`; each item has its name, Address and source
  location.

**EXIT STATUS**

0 when the report is produced, including when no item lacks a block. 1 for an
unsupported system, invalid configuration, or a content-reading error.

**EXAMPLES**

```sh
package-build items coverage --system sohl
package-build items coverage --system sohl --json
```

```text
assets/content/Gear/Blade.md:2:1: info: weapon (1 missing; 1 total): Blade (setting-note-weapongear-blade) has no sohl block
```

**SEE ALSO**

[Items in a note](reference/format-details.md#items-in-a-note),
[`package-build lint`](#package-build-lint-root).

### `package-build content-format schema`

**NAME**

Compare the content-format specification against a published schema.

**SYNOPSIS**

```
package-build content-format schema --schema <system>=<path> [--schema <system>=<path> ...] [--spec <path>]
```

**DESCRIPTION**

Compares every `system.*` target the specification names against a
published `schema.json` (see `package-build schema`). A system that publishes
no schema is reported as unchecked rather than
skipped in silence, because a check that quietly does nothing reads exactly
like one that passed.

**OPTIONS**

| Option     | Type                         | Default                                  | Description                               |
| ---------- | ---------------------------- | ---------------------------------------- | ----------------------------------------- |
| `--spec`   | string                       | the shipped `engine/content-format.yaml` | The specification to read.                |
| `--schema` | string, repeatable, required | —                                        | A published schema, as `<system>=<path>`. |

**EXIT STATUS**

1 if any checked claim names a field no supplied schema declares, or if a
`--schema` entry is not `<system>=<path>`. Otherwise 0.

**EXAMPLES**

```
$ package-build content-format schema --schema sohl=schema.json
[…] 19 claim(s) about hm3 are unchecked — no schema was supplied for it, so nothing here confirms them.
[…] 76 mapping claim(s) confirmed against the supplied schemas.
```

**SEE ALSO**

`package-build content-format fields`, `package-build schema`,
[Configuration](configuration.md).

### `package-build content-format fields`

**NAME**

Compare the specification's field tables against the compiled item
declarations.

**SYNOPSIS**

```
package-build content-format fields [--fields <system>] [--coverage] [--spec <path>]
```

**DESCRIPTION**

Compares the specification's per-type field tables against the
`itemBuilders` field declarations that actually compile those types —
checked, not merged, because the specification's vocabulary spans note
types (Scenes, Macros, JournalEntries) no item registry covers. A type only
one side describes is named as out of reach rather than silently skipped.
`--fields` reads one of this package's own shipped declaration sets
(`sohl`, `hm3`) instead of the consuming repository's configured
`itemBuilders` — this repository ships the specification and the SoHL
declarations together and configures no content tree of its own, so a
consumer's arrangement would not apply here. `--coverage` lists, per type,
the fields only one side names — advisory, not findings, since the two
vocabularies differ by design wherever a note's data is not under `data:`.

**OPTIONS**

| Option       | Type                         | Default                                       | Description                                         |
| ------------ | ---------------------------- | --------------------------------------------- | --------------------------------------------------- |
| `--spec`     | string                       | the shipped `engine/content-format.yaml`      | The specification to read.                          |
| `--fields`   | string, one of `sohl`, `hm3` | the consuming repository's own `itemBuilders` | A declaration set this package ships, by system id. |
| `--coverage` | boolean                      | `false`                                       | List, per type, the fields only one side names.     |

**EXIT STATUS**

1 if any compared field pair disagrees between the specification and the
declaration that compiles it. Otherwise 0.

**EXAMPLES**

```
$ package-build content-format fields --fields sohl --coverage
[…] 13 type(s) compared against sohl's declarations (56 field pair(s)).
[…] 12 type(s) the format declares are out of reach — no `itemBuilders` entry covers them: being, homepage, vehicle, armorlocation, lore, map, place, scenario, doc, macro, bundle, folder.
[…] affiliation: format only [economy, epithet, governance, lore, population, symbol, templatePriority], declaration only [commonSkills, level, office, society, subType, title]
```

**SEE ALSO**

`package-build content-format schema`, [Configuration](configuration.md).

### `package-build links [root]`

**NAME**

Check that every link in a content tree lands.

**SYNOPSIS**

```
package-build links [root]
```

**DESCRIPTION**

Checks that every link in a content tree lands: a dead `#anchor`, a dead
qualified address, a link with no label (every link is an address), a wikilink authored in frontmatter
(which is data and is never resolved), and a package homepage's markdown
links and `landing:` addresses, which are published verbatim and use no
wikilink at all. Also reports a vendored foreign-package content index that
has drifted out of reach, naming `package-build deps fetch` as the fix. Resolves
address-valued SoHL system fields declared by the installed schema against this
package and its declared dependencies.
An anchored reference to a dependency's readable note must name a prose anchor
in its fetched content index. A missing section is an error even when the page
address resolves. Event ids are not prose sections and cannot be wikilink targets.
Reads the content tree named by `root`, defaulting to `paths.content`, and
the cached content indexes of any declared dependency; writes nothing.

**OPTIONS**

| Positional | Type   | Default                        | Description            |
| ---------- | ------ | ------------------------------ | ---------------------- |
| `root`     | string | the configured `paths.content` | Content tree to check. |

**EXIT STATUS**

1 if the content index could not be built for any note. 1 if a dependency's
cached content index is stale or unaddressable. 1 if any link problem is
found. Otherwise 0.

**EXAMPLES**

```
$ package-build links
[…] 2 notes: every link is a labeled address, every anchor link lands and every address resolves (0 cross-package reference(s) via manifest), no wikilink in frontmatter, every homepage address resolvable.
```

**SEE ALSO**

`package-build lint [root]`, `package-build reachability <dir> [file]`,
`package-build deps fetch`, [Diagnostics](diagnostics.md),
[Configuration](configuration.md).

### `package-build format [paths..]`

**NAME**

Check formatting with the shared Prettier configuration.

**SYNOPSIS**

```
package-build format [paths..] [--write]
```

**DESCRIPTION**

Checks formatting with the shared Prettier configuration, over the whole
repository rather than only the content tree — a repository that has not
configured this package at all must still be able to format itself. A
consumer's own Prettier configuration wins wherever it declares one; only
its `.prettierignore` excludes a path. Every run first reports, as
warnings, any shared convention the repository's own configuration resolves
differently (or declares none of at all) — nothing there fails the run,
because a deliberate local choice is allowed to win; the point is only that
it is visible, rather than silently guaranteeing an editor and a bare `npx
prettier` disagree with this command. `--write` rewrites unformatted files
in place instead of reporting them; `--check` (the default) only reports.
Reads every matched file; `--write` rewrites them.

**OPTIONS**

| Positional | Type      | Default              | Description                    |
| ---------- | --------- | -------------------- | ------------------------------ |
| `paths`    | string(s) | the whole repository | Files or directories to check. |

| Option    | Type    | Default             | Description                                                                                      |
| --------- | ------- | ------------------- | ------------------------------------------------------------------------------------------------ |
| `--write` | boolean | `false`             | Rewrite unformatted files in place instead of reporting them.                                    |
| `--check` | boolean | (default behaviour) | Report unformatted files without rewriting them. Naming both `--check` and `--write` is refused. |

**EXIT STATUS**

1 if `--check` and `--write` are both named. 1 if any file is unformatted
(`--check` mode) or could not be formatted at all (`--write` mode).
Markup errors also fail and prevent rewriting that file. Warnings are printed,
permit formatting, and do not change the exit status. Otherwise 0.

**EXAMPLES**

```
$ package-build format
warning: this repository declares no Prettier configuration, so `package-build format` applies the shared conventions while an editor and a bare `npx prettier` apply Prettier's own to the same tree; declare them in a prettier.config.mjs — export { default } from "@heroiclands/package-build/prettier";
build/dist/module.json: error: is not formatted; run `package-build format --write` to fix it
[…]
[…] ERROR: 10 of 15 file(s) are not formatted.

$ package-build format --write
[…] Formatted 10 of 15 file(s).

$ package-build format
[…] Formatting is clean (15 file(s)).
```

**SEE ALSO**

`package-build markdown [paths..]`, [Diagnostics](diagnostics.md).

### `package-build markdown [paths..]`

**NAME**

Lint markdown with the shared markdownlint rule set.

**SYNOPSIS**

```
package-build markdown [paths..] [--fix]
```

**DESCRIPTION**

Lints markdown with the shared markdownlint rule set — the structural
checks Prettier cannot make: a heading level that skips, two sibling
headings sharing an anchor, a reversed link, an emphasis marker other than
the one these repositories write. Runs over the repository rather than the
content tree, taking its rules from this package unless the consumer
declares its own. `--fix` applies the fixes markdownlint can make, then
reports what remains. Reads every matched file; `--fix` rewrites them.
Files excluded by any `.gitignore` are skipped, and `node_modules` and `.git`
are never entered, even when the repository supplies its own markdownlint ignore
list. A `.markdownlint-cli2.*` options file or `.markdownlint.*` rule file
overrides the rules and the ignore list; an option the file cannot mean is
refused as `file:line:column: error:` and nothing is linted. See
[Project setup](project-setup.md) for the accepted keys.

Closed `.verse` div bodies and inline `.verse` quotation contents are excluded
from Markdown rules and inline lint directives. Their authored bytes stay
unchanged under `--fix`, including their line endings. The div's opening and
closing lines and surrounding prose are still checked, with diagnostics at
their original source locations. Verse markup validation remains active.

**OPTIONS**

| Positional | Type      | Default                               | Description                     |
| ---------- | --------- | ------------------------------------- | ------------------------------- |
| `paths`    | string(s) | every markdown file in the repository | Globs, or directories, to lint. |

| Option  | Type    | Default | Description                            |
| ------- | ------- | ------- | -------------------------------------- |
| `--fix` | boolean | `false` | Apply the fixes markdownlint can make. |

**EXIT STATUS**

1 if any error remains after fixing (or without `--fix`, if any error
exists). Warnings are printed and do not change the exit status. Otherwise 0.

**EXAMPLES**

```
$ package-build markdown
[…] Markdown is clean.
```

**SEE ALSO**

`package-build format [paths..]`, [Diagnostics](diagnostics.md).

### `package-build content-index [root]`

**NAME**

Emit this package's note index as JSON Lines.

**SYNOPSIS**

```
package-build content-index [root] [--out <dir>]
```

**DESCRIPTION**

Emits this package's public note index as JSON Lines, carrying projected frontmatter,
tree positions, prose and event anchors, and document targets. Reads the
content tree named by `root`, defaulting to `paths.content`; writes
`<contentPackage>-metadata.jsonl`, `<contentPackage>-dictionary.jsonl` and
`<contentPackage>-terms.jsonl` into `--out`, defaulting to the configured
`paths.contentIndex`.

The metadata, dictionary and terms files include GM-tagged notes and their documentation companions, marked by the `gm` tag. Dependencies resolve their identities. Secret government, seat and membership fields are excluded; complete local source records remain available for GM compilation and reference resolution.

Metadata includes each own note's authored `.name` occurrences under `names`,
with visible text, nullable type/subtype and original source line/column.
Local and dependency SQL schemas expose them through `names`; they travel in
the metadata artifact.

Metadata includes each own note's spans, divs and verse divs marked with
`lang=`, `font=` or `enc=` under `runs`, with the language as written, its
resolved tag, font, encoding document Address and original source line/column.
Roman runs use the default encoding and receive no inferred script face.
Local and dependency SQL schemas expose these records through `runs`.

The command prepares SQL tables, page lists, automatic sections and scalar
expressions before publishing their prose targets. Each source uses its own
audience for prose declarations: public notes use public providers and usage,
and GM notes use the complete corpus. Native target maps use the compendium's
complete SQL corpus and expose only declared prose slugs present there, with
their actual native page targets. Readable item documentation targets its
documentation journal. An empty published prose-anchor list declares no prose targets,
including for pages without a Foundry document. Preparation errors leave all
three output files untouched.

**OPTIONS**

| Positional | Type   | Default                        | Description           |
| ---------- | ------ | ------------------------------ | --------------------- |
| `root`     | string | the configured `paths.content` | Content tree to read. |

| Option  | Type   | Default                             | Description              |
| ------- | ------ | ----------------------------------- | ------------------------ |
| `--out` | string | the configured `paths.contentIndex` | Directory to write into. |

**EXIT STATUS**

1 on any thrown error. Otherwise 0.

**EXAMPLES**

```
$ package-build content-index
[…] demo → build/content-index/demo-metadata.jsonl (4 notes, 2 KiB)
```

**SEE ALSO**

`package-build site build`, `package-build pdf`, `package-build deps fetch`,
[Configuration](configuration.md).

### `package-build site build`

**NAME**

`package-build site build` — render the content tree as a website, and index
it for search.

**SYNOPSIS**

```
package-build site build [--root <domain>] [--out <dir>] [--base-url <url>] [--assets <url>]
```

**DESCRIPTION**

Builds the site from the content tree: the sibling of `package compile`, the
same tree rendered as pages instead of compiled into packs. Everything a
consumer would otherwise write for itself happens here: the walk, address
derivation, the address index, table expansion, wikilink resolution,
code-fence protection and the foreign-manifest merge. Each note is expanded —
links, tables, expressions, generated sections, maps — and rendered by the
same renderer the Foundry journals and the editor preview use, then drawn by
the site theme's layouts.

Progress goes to stdout as each phase starts: indexing content, rendering
pages, writing pages, and building the search index. Rendering and writing
include page counts; the search summary gives the number indexed. Diagnostics
remain on stderr in `file:line:column: severity: message` form.

**A site is its homepage and its pages.** The `type: homepage` note is the
package's front page at `/<contentPackage>/`; every other note is one page at
`/<contentPackage>/<type>-<shortcode>/`. Nothing is generated between them
beyond the listings `site.sections`, `site.feed` and `site.tags` ask for. An
index of what the package publishes is a `doc` note carrying a content table,
authored where every other page is.
On the web, every heading carries an id the page's contents list links to,
and straight quotes, `--`, `---` and `...` are set as typographic quotes,
dashes and an ellipsis.

Written under `<out>/<contentPackage>/` — or under the path
[`site.base`](configuration.md#where-a-site-is-served-and-what-it-lists)
states, so a site served at `/` is written at `<out>/` itself — which is
emptied first:

- one `index.html` per page — the homepage at the site's root, a note
  `site.sections` names at its section, every other note at
  `<type>-<shortcode>/` — each minified;
- `404.html`, the page-not-found page `site.notfound` describes;
- `sitemap.xml`, the full address of every page reachable from the homepage;
- the theme's stylesheets, scripts, icon font and images, and `css/code.css`;
- the script fonts the notes set text in, under
  `fonts/heroiclands/<version>/`;
- with `site.feed`, the section's page listing its posts newest first, and its
  Atom feed at `<section>/atom.xml`;
- with `site.tags`, a page for each tag at `tags/<tag>/` and the tag index at
  `tags/`;
- with `site.sitemaps`, `sitemap-index.xml` and `robots.txt`, naming this
  site's sitemap and each package site's;
- with `packageBuild.texinfo` declarations, compiled `.info` manuals and their
  `dir` index at the site root;
- with Texinfo manuals in the package's `texinfo` folder (or the folder
  `site.texinfo` names), each manual as split HTML at `texi/<name>/`, the Info
  scripts they share at `texi/js/`, the images the manuals show beside their
  pages, and the stylesheet `css/texinfo.css` they link, or the package's own
  `texinfo.css` at `texi/texinfo.css`.

Each manual is converted by `texi2any`, which must be installed when the
package has manuals. A missing `texi2any`, a conversion that fails or runs
longer than five minutes, a manual named `js` or named like another apart from
case, and any message `texi2any` prints as an error are located errors that
fail the command; a message it prints as a warning is a located warning. See
[Publish Texinfo manuals](guides/site.md#publish-texinfo-manuals).

Declared Markdown manuals also require GNU Texinfo 7.0 or later, including
`makeinfo` and `install-info`. A manual validation or compilation error fails
the site build.

Without `site.tags` a tag is a label and links nowhere. A link of
`site.notfound.links` to a page the site does not publish is left off the
page-not-found page and reported as a warning located at that entry of
`package-build.config.yaml`. A section of `site.sections` whose note is not in
the content tree is an error located at its entry, and writes nothing.

Then, as `package-build site-root` does, `_headers` is written at `<out>/` and
the pages reachable from the homepage are indexed for search into `pagefind/`
inside the site's directory, unless `site.search` is `false`. With `site.mergeIndexes`, the search reads
each package site's index beside its own. What a page tells the search is set
out in the [site guide](guides/site.md#search).

The site's address, title and menu are read before the tree is, so a missing
`homepage` or a cold navigation cache fails with the last good site in place.
With [`site.inputs`](configuration.md#local-site-inputs), a local module supplies
the selected navigation and text artifacts instead of reading the navigation
cache. It receives the effective configuration, runs before content rendering,
and may reject canonical navigation drift. Its files are validated before
output replacement and written after the renderer clears the site.
Every gate is then checked and reported, and the run stops at the first that
fires, ordered so the report names the cause rather than its symptoms — an
unusable dependency manifest, reported after the links that failed because of
it, would otherwise read as a pile of broken notes. A gate that fires writes
nothing. A note in error — a dead link, a table that cannot
expand — is written as its page shows it, the finding is reported, and the
run fails before the search index is built.

**OPTIONS**

- `--out <dir>` — the directory that is deployed. Defaults to `build/site`.
- `--root <domain>` — domain for the build's addresses, defaulting to
  `internal.heroiclands.org`. The site uses `https://www.<domain>` with the
  package's existing homepage path. An explicit root also selects
  `https://cdn.<domain>` over configured `site.assets`; omitting this flag keeps
  configured assets, or derives the CDN when none are configured. Supply a plain
  DNS domain without a scheme, path, port, credentials, query or fragment.
- `--base-url <url>` — the absolute HTTP(S) address of this build. Its pathname
  becomes the effective `site.base`, and must end with `/`; `/` serves the site
  at the origin's root. Pages, local links, theme files, script fonts and search
  all use that prefix. Output lands under `<out>/<pathname>/`.
- `--assets <url>` — the absolute HTTP(S) asset root for this build. It may
  include a path; trailing slashes are trimmed.

Explicit `--base-url` overrides the root-derived site URL, including its path;
explicit `--assets` overrides both root-derived and configured assets. These
low-level flags are independent and may be combined with `--root`. Cached
navigation links and page-not-found recovery links on the canonical Heroic
Lands www origin, plus the brand's license link, use the effective site origin. External links and authored content
links keep their addresses. Asset references on the exact canonical
`https://cdn.heroiclands.org` origin use the effective asset root, preserving
the path, query and fragment. Other image origins stay unchanged.
The build only writes local output; it neither
uploads nor fetches missing dependencies or assets.

Overrides apply in memory
before preflight and rendering; they never rewrite `package.json` or
`package-build.config.yaml`. The authored homepage must still pass its usual
validation. Both URLs require plain paths without percent escapes, dot
segments (`.` or `..`), or doubled slashes, and reject credentials, queries,
fragments, whitespace and backslashes.
Invalid overrides fail before output is replaced. A site declaring
`site.sitemaps` must still be served at `/`.

**EXIT STATUS**

1 if a runtime URL override is invalid. 1 if `package.json` declares no `homepage`, or one that does not end
`/<contentPackage>/`; if the site declares no title, description or `assets`
host; or if the navigation has not been fetched (`package-build deps fetch`
fills the cache and is named in the message). 1 if any gate fires — no
homepage or two competing for it, a frontmatter wikilink, an address that
cannot be derived, a stale or unaddressable dependency manifest, an address
published twice, a table that failed to expand, or a dead wikilink. 1 on a
script-font finding, and when the search index cannot be built. Otherwise 0,
findings of severity `warning` included.

**EXAMPLES**

```bash
package-build site build \
    --base-url https://www.internal.heroiclands.org/thalorna/ \
    --assets https://cdn.internal.heroiclands.org
package-build site build \
    --base-url https://www.internal.heroiclands.org/pr/thalorna/123/thalorna/ \
    --assets https://cdn.internal.heroiclands.org
```

```
$ package-build site build
[…] indexing content
[…] rendering 4306 page(s)
[…] writing 4306 page(s)
package-build.config.yaml:38:24: warning: the page-not-found links to /thalorna/polity/, which the site does not publish, so the link is left out
[…] wrote 4306 page(s) to build/site/thalorna
[…] building the search index
[…] indexed 4307 page(s) for search into build/site/thalorna/pagefind
```

**SEE ALSO**

`package-build site serve`, `package-build site-root`,
`package-build deps fetch`, [the site guide](guides/site.md).

### `package-build site serve`

**NAME**

`package-build site serve` — serve the website, and keep it current.

**SYNOPSIS**

```
package-build site serve [--port <port>] [--host <address>] [--out <dir>]
```

**DESCRIPTION**

Starts HTTP and prints the listening address before the first build begins.
Builds the site as `package-build site build` does and indexes it for search,
while serving the deployed directory, so every page is at the address it
is deployed at: `http://127.0.0.1:1313/<contentPackage>/`, or the path
`site.base` states. An address the site does not publish is answered with its
`404.html`. A search index `site.mergeIndexes` names is not served, since it is
another site's; the site's own index is.

Existing output stays available while a whole build runs. Incremental page and
theme updates also prepare their files separately before replacing the served
tree, so requests receive complete pages and styles. The new pages and
search index replace it together after a successful build. A failed render,
font delivery or search build leaves the previous site available. Without
existing output, requests receive HTTP 503 with a message pointing to the
terminal until a build succeeds; reload the page after the build completes.
The build's indexing, rendering, writing and search phases print to stdout,
with page counts where available. Diagnostics keep their located format on
stderr. Whole rebuilds also refresh the search index.

The content tree and the theme are watched. A change to a note's body or
frontmatter writes that note's page again; a note whose name, type or
shortcode changed, a new or removed note, a note holding an `sql` table, and
any other file in the content tree build the whole site again; a change to the
theme draws every page again. Every open page then reloads: each HTML page is
sent with a script that listens for the server's `reload` event at
`/__package-build/reload`, added as it is sent and never written to the site.

A page that changes only because another note changed — a table listing it,
a link carrying its name — is written again by the next whole build. Findings
are reported as `package-build site build` reports them, and the server keeps
running. Interrupt it to stop.

**OPTIONS**

- `--port` — the port to listen on, a number. Defaults to `1313`.
- `--host` — the address to listen on. Defaults to `127.0.0.1`.
- `--out <dir>` — the directory the site is written to. Defaults to
  `build/site`.

**EXIT STATUS**

1 when the site's settings or its cached menu cannot be read, or HTTP cannot
start or stops unexpectedly. Build failures are reported while the server keeps running. Otherwise
0 once interrupted.

**EXAMPLES**

```
$ package-build site serve
[…] serving http://127.0.0.1:1313/thalorna/ — interrupt to stop
[…] indexing content
[…] rendering 4306 page(s)
[…] writing 4306 page(s)
[…] building the search index
[…] indexed 4307 page(s) for search
[…] built the site
[…] wrote build/site/thalorna/place-vedyara/index.html
```

**SEE ALSO**

`package-build site build`, [the site guide](guides/site.md).

### `package-build pdf`

**NAME**

Build the books the content tree publishes as.

**SYNOPSIS**

```
package-build pdf [--book <id>] [--edition screen|print] [--out <path>] [--book-version <version>] [--compile] [--list-assets]
```

**DESCRIPTION**

Builds every book `pdf.books` declares, in the order declared, or with
`--book <id>` the one book with that `id` — the third surface beside
`package compile` and `site`, reporting in the same `file:line:column:
severity: message` shape both of those use. **Not building a book is a
normal outcome and exits 0**: a package publishing only a homepage, one
with no `pdf:` block, and one with no content tree have each said they
publish no book, and failing the command over that would break the release
of every package that is not a book. `--compile` (on by default) runs the
Typst compiler; `--no-compile` emits the Typst source and stops there,
which is what lets the source be inspected or compiled by hand.

A reference to a note that another book is home to prints that book and page,
`Name (_Book title_, p. 12)`, or `Name (Aelw. p12)` when that book declares an
`abbreviation`. A compile renders and lays out every book, writes
`pages.json` (each note's home book and the page its entry starts on) into the
output directory, and renders again with those pages; `--no-compile` runs
neither pass and prints `p. ?`. See the
[book guide](guides/book.md#a-reference-to-a-note-in-another-book).

Each book reads its tree from its inline `contents` or the file its
`document` names, and the notes under `paths.content`. It writes
`<out>-<version>.typ` and, unless `--no-compile`, `<out>-<version>.pdf`, where
`<out>` is the book's file stem (default `<contentPackage>-<id>`) and
`<version>` is `--book-version`; with no version the files are `<out>.typ` and
`<out>.pdf`. Every book is written into `--out`, or the configured `pdf.out`,
or `build/dist`.

The default `screen` edition uses the book's stem; `--edition print` adds
`-print` before the version in the output name and uses a separate staging
directory. `--list-assets` lists the selected edition.

Each [image recipe](reference/image-recipes.md) of the package is rendered under
the `book` profile, at the book's resolution class, into a scratch directory
under the system temporary directory. A note names the recipe's picture by
its address as it names a committed picture, and the book prints the rendered
file. The scratch directory is removed when the build ends, whether the PDF is
compiled or not, so the pictures are not kept. A finding of a recipe is an
error, and the build stops before it writes a book.

A book's `coverImage`, `document` and `front` files are checked first; a
missing one is an error at its key in the configuration, and that book is not
built while the others are. An `--book` naming no declared book is an error at
`pdf.books` that lists the declared ids.

Every declared book's queries run before any book is written, so coverage is
reported over the whole set even with `--book`: a printable note no book selects
is a finding at its `type:` line, at the severity `pdf.coverage` names. A book
whose queries select no note is an error at `pdf.books[].id` and is not built.
A section whose queries select none is left out without a finding. Each book's
pictures are staged under a directory named for its file stem beside its
source.

For each book written, the command prints a line of counts and the paths of
its source and PDF, each prefixed with the book's `id`. It then prints, per
declared book, its entries, distinct notes and notes without a culture, the
totals, and one line per note several books select, naming its home book.

`--list-assets` builds nothing. It prints a JSON array on standard output with
one object per declared book, in configuration order — `id`, `title` and the
`file`, the path the build writes it to at `--book-version`, relative to the
working directory and inside `--out` or the configured `pdf.out` — and an empty
array for a package that publishes no book. The release workflow attaches
exactly these files and lists them in the release notes. A built GM companion
appears beside its book when its PDF exists at the selected version and edition.
Its `id` is `<id>_gm`, its `title` is `<title> — Game Master`, and its `file`
is `<stem>[-print][-<version>]_gm.pdf`. The declared main book is listed before
either PDF is built. An empty companion leaves no file in the list.

**OPTIONS**

| Option           | Type    | Default                  | Description                                                                                                                     |
| ---------------- | ------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `--book`         | string  | every declared book      | Build only the book with this `id`.                                                                                             |
| `--edition`      | string  | `screen`                 | Select `screen` or `print` images and output names. Print uses original artwork from configured archives or local master roots. |
| `--out`          | string  | the configured `pdf.out` | Write the books here instead.                                                                                                   |
| `--book-version` | string  | —                        | Stamp this version on the title page and in each file name.                                                                     |
| `--compile`      | boolean | `true`                   | Run the Typst compiler. `--no-compile` emits the source and stops.                                                              |
| `--list-assets`  | boolean | `false`                  | List declared books and built GM companions as JSON; build nothing.                                                             |

**EXIT STATUS**

0 when there is a stated reason not to build (only a homepage note, no `pdf:`
block, no content tree). 1 when any finding is an error — an unknown `--book`,
a missing `coverImage`, `document` or `front` file, a tree that cannot be read
or parsed, a book that selects no note, an uncovered note under
`pdf.coverage: error`, a link that resolves nowhere — when a requested book was not
written or did not compile, or on any other thrown error. Otherwise 0:
warnings, such as a picture the book cannot carry, are reported but do not
fail the command.

**EXAMPLES**

```
$ package-build pdf
[…] No book built: no `pdf:` block is configured, so this package publishes no book

$ package-build pdf --book nope --no-compile
package-build.config.yaml:12:5: error: --book `nope` names no declared book; declared: core, vedyara

$ package-build pdf --book-version 1.4.0 --no-compile
[…] core: 1734 entr(ies) and 3 prose file(s) across 41 section(s)
[…] core: Typst source: build/pdf/thalorna-1.4.0.typ
[…] vedyara: 28 entr(ies) and 1 prose file(s) across 4 section(s)
[…] vedyara: Typst source: build/pdf/thalorna-vedyara-1.4.0.typ
```

**SEE ALSO**

`package-build site build`, `package-build package <action> [pack] [entry]`,
[Diagnostics](diagnostics.md), [Configuration](configuration.md).

### `package-build map`

**NAME**

Draw the containment tree, the map or the chart from a place, or the whole
route graph.

**SYNOPSIS**

```
package-build map --tree [--root <shortcode>] [--engine dot|twopi|neato] [--rankdir TB|LR|BT|RL]
                  [--nodesep <inches>] [--ranksep <inches>] [--no-polities]
package-build map --from <shortcode>.. | --from all
package-build map --chart <shortcode>.. | --chart all [--horizon <days>]
package-build map --travel
package-build map [...] [--scale <factor>] [--base <url>] [--out <dir>]
```

**DESCRIPTION**

Draws what the place notes state. Every drawing is read from the content
index — this package's records and every declared dependency's fetched
index — so a consumer's map draws its dependencies' places beside its own
and no note is opened except to locate a finding. Everything lands under
`build/map/`, always the `.dot` beside the `.svg`, so a drawing can be
re-rendered, diffed or read without the index. The npm-installed Graphviz runtime draws with `dot` (or `twopi`, `neato`)
for the tree and `neato` for the other drawings.

The containment tree draws every `world` note as a separate root. A map from a
place follows that place's own relations, so another world in the package does
not change its viewpoint.

Site builds put a linked SVG in each eligible place page. PDF builds put a
vector map on its own page immediately after each selected place entry with
relations. The drawings are pictures for a reader; no Foundry Scene is made
from them.

A map note is a different thing: it carries a Scene exported from Foundry under
`data.scene`, on every map subtype. The pack compiler passes it through, binds
pins marked `#anchor` to pages from the map note's Markdown, and applies the
fixups — `data.fixup` and `data.thumbnail`, the Scene's `thumb` — which resolve
asset Addresses into selected fields of the exported Scene; a missing path or
asset is a build error.

The four drawings, any of which may be asked for in one run:

**`--tree`** — the author's check. The containment tree from `data.parents`,
edges running child → parent, clustered by continent — a `region` parented
directly on the `world` note — with the places reaching no continent
floating outside every cluster. Node shape, colour and size are by
`subType` (a gold double circle for the world, a blue box for a region, a
small green ellipse for a settlement, a purple diamond for a site, a teal
hexagon for a feature, an orange house for a structure), and a legend
drawn from the same style table sits on every drawing. A `polity`
affiliation is drawn as a grey dashed cylinder beside every region note in
its own directory. Anomalies are highlighted and reported as findings: a
place with **no parent** and a **placeholder for a parent shortcode no
place declares** are filled red (errors); a place on a **cycle** is
outlined red (an error); a place with **more than one parent**, a region
with **no `packFolder`** and a polity whose directory holds **no region
note** are warnings. The world note has no parent by nature and is not a
finding. Writes `tree.svg` for the whole world and `tree-<shortcode>.svg`
for each continent; with `--root`, the subtree beneath that one place as
`tree-<shortcode>.svg` — every place whose `parents` chain reaches it by
any path — and no findings.

**`--from <shortcode>`** — the map from a place, `from-<shortcode>.svg`.
Pre-modern maps were itineraries: partial, centred on their maker, exact
about the next stage and vague about the tenth. A place's `borders` and
`routes` are exactly that, so the reader's map is one map per place, from
that place. The place sits at the centre, **north up, east right**. Every
neighbour it states — or that states it, since a border or a route is one
fact stated from each end — sits at the angle of its bearing and on the
ring of its days, with an edge labelled by the bearing and days; a border
is a dashed edge, and where several modes reach one place the label lists
each. Beyond each neighbour, every place a second hop reaches is drawn
dimmer at the composed bearing where the two hops agree — the same bearing
or adjacent ones, added as vectors weighted by their days — on the ring of
their total; where the hops disagree the place is omitted rather than
guessed at. Nodes sharing a ring and a bearing are fanned apart. `all`
draws the map from every place that states or is named in a border or a
route. Positions are computed by the command and pinned, so `neato` only
draws; nothing on the page is a solver's decision.

_The rings._ One faint dashed circle per marker of the days scale up to
the horizon of 90 days — `1 2 3 5 10 20 30 45 60 90` — each labelled at
its top, spaced logarithmically so that equal ratios of days are equal
steps of radius: a day to two days is the same step as five to ten, and a
day's ride and a month's voyage both fit on one page. A neighbour with a
route sits on the ring of its shortest route's days. A neighbour reached by
a border alone sits on the innermost ring, because a frontier states no
distance. One more circle, the rim, lies a log step beyond the horizon:
a place farther than 90 days, and a second hop whose days are unknown
because either hop was a border, are a name at the rim carrying its days
or `?` — beyond what the notes state, the map states nothing more.

_Two scales._ The generated map from a place is the default regional map:
every place gets one at build time, from its `borders` and `routes`. An
authored `regionalmap` note is an artefact of the setting — a road book, a
sailor's chart, a tax survey, partial and from somewhere, whose prose says
whose it is — and never the survey. The two are two sources of the same
thing on a place's page.

**`--chart <shortcode>`** — the chart from a place, `chart-<shortcode>.svg`:
the world-scale drawing chosen by viewpoint rather than projection — the
sea from a port, the eastern roads from a caravan city. It is the same
graph from the same place with a larger horizon: the centre pinned, north
up and east right, the neighbours exactly as `--from` draws them, and
beyond them the hops chaining on. Hops compose as a running vector sum
weighted by their days, and a hop is accepted when its bearing lies within
one octant — 45° either way — of the **running composed direction** at
that point, not of the previous hop; so a path may bend a little at every
hop, but never turn back, and a place reached only through a hop that
turns back is omitted. Where several chains reach one place, the one with
the fewest total days is drawn. The total is the sum of the hops' days,
placed on the ring of the smallest marker not less than it. A border
carries no days: on the first hop it sits on the innermost ring, as on the
map from a place; beyond the first hop it makes the total unknown, the
place goes to the rim marked unknown, and the chart states nothing beyond
it. `all` draws the chart from every place that states or is named in a
border or a route.

_The horizon._ `--horizon <days>`, a marker of the scale, `360` by default:
one ring per marker up to and including it, on the same log spacing as the
map from a place, so a chart to a year's travel is simply a larger page
with more rings. A place whose total exceeds the horizon is omitted — the
chart is already the larger view, and there is no "beyond" rim, only the
unknown one, a log step past the horizon. `--horizon` applies to charts
alone; the map from a place keeps its horizon of 90 days and its rim.

_The dimming._ The neighbours are drawn full, the second hop as the map
from a place draws it — grey border and label, pale fill, faint edge —
and each hop beyond a step fainter, never below half opacity, so the
farthest place still reads. An edge is dimmed with its far end, and
labelled with its bearing and days like any other.

**`--travel`** — the whole route graph, `travel.svg`, for the author: one
undirected edge per pair of places, a border dashed, each route asking
`neato` for a length on the same log scale as the rings so the god's-eye
view and the itinerary agree about what a day and a month look like; the
engine solves the positions.

Every node's label is the place's `name.full` and its tooltip the canonical
address. With `--base`, every name is also a link — GraphViz writes an
`<a href>` around it — to the page at `<base><slug>/` for this package's
places and to the URL the fetched index resolved for a dependency's, so a
page can inline the SVG. Without it the names are plain text.

**OPTIONS**

| Option       | Type    | Default      | Description                                                                                                                                |
| ------------ | ------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `--tree`     | boolean | `false`      | Draw the containment tree: `tree.svg`, one `tree-<shortcode>.svg` per continent, and the findings.                                         |
| `--root`     | string  | —            | With `--tree`, draw the subtree beneath this place as `tree-<shortcode>.svg` and report nothing.                                           |
| `--from`     | string  | —            | Draw the map from this place as `from-<shortcode>.svg`; repeatable, or `all` for every place with a border or a route.                     |
| `--chart`    | string  | —            | Draw the chart from this place as `chart-<shortcode>.svg` — the map from it at a larger horizon; repeatable, or `all`.                     |
| `--horizon`  | number  | `360`        | The charts' horizon in days, a marker of the scale: rings are drawn to it, and a place farther than it is left out.                        |
| `--travel`   | boolean | `false`      | Draw the whole route graph as `travel.svg`.                                                                                                |
| `--engine`   | choice  | `dot`        | The tree's layout engine — `dot`, `twopi` (radial, rooted on the world or the `--root`) or `neato`. The other drawings are always `neato`. |
| `--rankdir`  | choice  | `TB`         | The tree's rank direction — `TB`, `LR`, `BT` or `RL`; `dot` engine only.                                                                   |
| `--nodesep`  | number  | by `--scale` | The tree's GraphViz `nodesep`, in inches.                                                                                                  |
| `--ranksep`  | number  | by engine    | The tree's GraphViz `ranksep`, in inches.                                                                                                  |
| `--scale`    | number  | `1`          | Multiply every node's width, height, font size and border weight, the legend's included.                                                   |
| `--polities` | boolean | `true`       | Draw polities beside their regions in the tree. `--no-polities` drops them.                                                                |
| `--base`     | string  | —            | The site base this package's pages are served under, ending in a slash; given, every name is a link to its page.                           |
| `--out`      | string  | `build/map`  | Directory to write into, relative to the working directory.                                                                                |

**EXIT STATUS**

1 when no drawing is asked for, when a `--from`, `--chart` or `--root`
names no place, when `--horizon` is not a marker of the days scale, when
the renderer fails, when a dependency's index cannot be read, when a note the index cannot record is
met, on any error finding from `--tree` (a place with no parent, a parent
that does not resolve, a cycle), or on any other thrown error. Otherwise 0
— the warnings are reported and never fail the command.

**EXAMPLES**

```
$ package-build map --tree
assets/content/Regions/Sea.md:16:5: warning: place "innersea" has more than one parent (northc, southc), which is legal for a sea between continents or a region split between two, and worth a look otherwise
assets/content/Regions/Marches/Lost_Fort.md:9:14: error: place "lostfort" names parent "marchs", which does not resolve to any place in this package or a fetched index
[…] 394 place(s) → 7 drawing(s) under build/map

$ package-build map --from dunharargn --base /thalorna/
[…] 394 place(s) → 1 drawing(s) under build/map

$ package-build map --chart takheperurgn --horizon 90
[…] 394 place(s) → 1 drawing(s) under build/map

$ package-build map --travel
[…] 394 place(s) → 1 drawing(s) under build/map
```

**SEE ALSO**

`package-build lint [root]` (which checks `borders` and `routes` from both
ends), `package-build deps fetch`, `package-build content-index [root]`,
[Content format](content-format.md), [Diagnostics](diagnostics.md).

### `package-build reachability <dir> [file]`

**NAME**

Check that every document in a corpus is reachable by reading.

**SYNOPSIS**

```
package-build reachability <dir> [file] [--index <shortcode> ...] [--root <path>]
```

**DESCRIPTION**

Checks that every document in a corpus is reachable by reading — a corpus
is a book, not a pile of notes, so every page in it must be linked from the
chapter or section that owns it. The corpus is named on the command line
because it never changes for a given repository, so a consumer hardcodes
the invocation in `package.json` and gets the check with no script of its
own. `--index` names a page (by shortcode) that is walked _to_ but not
_through_ — an index links to nearly everything it covers, so walking one
would make the check vacuous. Reads the content tree named by `--root`,
defaulting to `paths.content`; writes nothing.

**OPTIONS**

| Positional | Type   | Default     | Description                                              |
| ---------- | ------ | ----------- | -------------------------------------------------------- |
| `dir`      | string | —           | The corpus directory, relative to the content tree root. |
| `file`     | string | `README.md` | The corpus's entry page within that directory.           |

| Option    | Type               | Default                        | Description                                    |
| --------- | ------------------ | ------------------------------ | ---------------------------------------------- |
| `--index` | string, repeatable | `[]`                           | Shortcode of a page walked to but not through. |
| `--root`  | string             | the configured `paths.content` | Content tree to read.                          |

**EXIT STATUS**

1 if the content index could not be built for any note. 1 if any document
in the corpus is unreachable from the entry page. Otherwise 0.

**EXAMPLES**

```
$ package-build reachability Guide
[…] All 2 document(s) in Guide are reachable from README.md.

$ package-build reachability assets/content
[…] ERROR: no note at assets/content/README.md, so the corpus has no page to be read from
```

**SEE ALSO**

`package-build links [root]`, `package-build lint [root]`, [Diagnostics](diagnostics.md),
[Configuration](configuration.md).

### `package-build encode [text..]`

**NAME**

Encode roman text using an encoding document.

**SYNOPSIS**

```text
package-build encode --enc <document|default> [--in|-i <file>] [--out|-o <file>] [text..]
```

**DESCRIPTION**

Reads an encoding document from the consuming package's content index and
writes its Unicode output. `--enc` is an Address whose default type is `doc`,
or `default` to keep text unchanged. The note supplies its font, and glyph
codes come from that face's `fonts.json`. A language with declared senses uses
its lexicon: `[chen]{sense=frost}` selects the stated meaning, and a bare form
with different native writings is ambiguous. Invalid or unknown markers are
errors. With no declared senses or selection spans, conversion uses the
encoding's rows directly.

Give exactly one string argument, or `--in` with a UTF-8 file; `--in -` drains
standard input. `--out` writes the exact result to a file. Standard output adds
one newline only for string arguments; file and stream input add nothing.
A refusal writes no result and preserves an existing output file.

**OPTIONS**

| Option        | Description                                        |
| ------------- | -------------------------------------------------- |
| `--enc`       | Required encoding document Address, or `default`.  |
| `--in`, `-i`  | Read a UTF-8 file, or standard input with `-`.     |
| `--out`, `-o` | Write the exact result to a file.                  |
| `[text..]`    | One quoted input string, used only without `--in`. |

**EXIT STATUS**

0 on success; 1 for an unreadable input file, an unwritable `--out` file, an
encoding document that does not resolve, a content-index or configuration
problem when `--enc` is not `default`, or an encoding refusal; 2 for a usage
error. Findings go to standard error as `file:line:column: error: message`, or
`file: error: message` when a finding has no position.
Line and column count Unicode code points, starting at one. String input is
named `<text>` and standard input `<stdin>`.

**EXAMPLES**

```sh
package-build encode --enc vylsemaronenc "zaron"
package-build encode --enc khelqalezuenc --in roman.txt --out native.txt
package-build encode --enc khelzethuenc "⟦MAN⟧"
printf 'zaron' | package-build encode --enc vylsemaronenc -i - -o native.txt
```

**SEE ALSO**

`package-build decode`, `package-build lexicon`, [Writing in invented scripts](guides/writing-in-invented-scripts.md#the-commands).

### `package-build decode [text..]`

**NAME**

Decode Unicode through an encoding document.

**SYNOPSIS**

```text
package-build decode --enc <document|default> [--in|-i <file>] [--out|-o <file>] [text..]
```

**DESCRIPTION**

Reads the encoding's longest output rows back as roman text. `--enc` is
required and resolves exactly as for `encode`. Literal spans decode to the
encoding's own codes, or `U+XXXX` for an unnamed Unicode scalar. A language with
declared senses supplies lexical readings: a distinguishable marked sense
decodes to canonical `[chen]{sense=frost}` author text; shared writings retain
explicit alternatives. A language without declared senses uses the encoding's
rows directly.

**OPTIONS**

| Option        | Description                                        |
| ------------- | -------------------------------------------------- |
| `--enc`       | Required encoding document Address, or `default`.  |
| `--in`, `-i`  | Read a UTF-8 file, or standard input with `-`.     |
| `--out`, `-o` | Write the exact result to a file.                  |
| `[text..]`    | One quoted input string, used only without `--in`. |

**EXIT STATUS**

0 on success; 1 for the same causes as `encode`, with a decoding refusal in
place of an encoding refusal; 2 for a usage
error. Diagnostics and output bytes follow the same rules as `encode`.

**EXAMPLES**

```sh
package-build decode --enc vylsemaronenc --in native.txt --out roman.txt
package-build decode --enc khelqalezuenc -i native.txt
package-build decode --enc khelzethuenc --in signs.txt
```

**SEE ALSO**

`package-build encode`, `package-build lexicon`, [Browser conversion](api.md#browser-conversion).

### `package-build lexicon <language>`

**NAME**

List a language's words and native writings under an encoding document.

**SYNOPSIS**

```
package-build lexicon <language> --enc <encoding> [--font <slug>] [--derived] [--json]
```

**DESCRIPTION**

Reads the content index and lists the words of the note named by
[`languages.<language>.note`](configuration.md#languages), in authored order.
`--enc` is required and selects an encoding document by Address, with `doc` as
the default type. Its language must agree with the
requested language, and `--font`, when supplied, must equal its font.
Native writings and composed parts take precedence over encoding mappings.

Tab-separated output contains `form`, native text, source, class and gloss.
Source is `own`, `parts`, `rows`, `none` or `ambiguous`. A missing writing leaves
native text empty; an ambiguous entry shows that entry's own writing so the
reader can choose signs for its meaning. JSON output preserves these fields
and adds `sense` and `ambiguous: true` where appropriate.

With `--derived`, declared variants and regular forms follow the citations,
each once for unmarked words. Declared senses retain each contributing entry.
The final tab-separated column, or JSON `from`, names its source
word. This lists the forms the language's authored grammar supplies; it does
not infer grammatical roles from an unlabelled variant.

**OPTIONS**

| Positional | Type   | Default | Description                                           |
| ---------- | ------ | ------- | ----------------------------------------------------- |
| `language` | string | —       | A configured language whose `note` names its lexicon. |

| Option      | Type    | Default                  | Description                                                |
| ----------- | ------- | ------------------------ | ---------------------------------------------------------- |
| `--enc`     | string  | required                 | An encoding document Address, with `doc` as default type.  |
| `--font`    | string  | encoding document's font | A face supported by the encoding.                          |
| `--derived` | boolean | `false`                  | Include variants and derived forms with their source word. |
| `--json`    | boolean | `false`                  | Print JSON records instead of tab-separated lines.         |

**EXIT STATUS**

0 on success; 1 for content-index findings, an unknown language, encoding or
face, a missing language note or encoding selection, or an invalid conversion.

**EXAMPLES**

```
package-build lexicon vyl --enc vylsemaronenc
package-build lexicon vyl --enc vylsemaronenc --derived --json
package-build lexicon khel --enc khelzethuenc
```

**SEE ALSO**

`package-build encode`, `package-build decode`,
[native spellings and parts](reference/format-details.md#native-spellings-and-parts).

### `package-build core`

**NAME**

List the core concepts each covering language has no word for.

**SYNOPSIS**

```
package-build core [--language <name>] [--json]
```

**DESCRIPTION**

Reads the content index and reports, for each language note that states
`data.core: true`, the concepts of the package's
[`data.concepts`](reference/format-details.md#the-core-vocabulary) list that no
word of it serves. A word serves the concepts its `concept` names, and a language
reads the words of its `data.family` chain as its own. The languages are listed
by name; each block gives the number missing, then the missing concepts under
their groups in list order, each group with its count, each concept as its `id`
and `gloss` separated by a tab. A language with no concept missing is reported as
covering them all. The default report ends with `Not covered (no data.core): …`,
naming language notes without `data.core: true` in name order, when any exist.
An explicit `--language` measures only the requested language and prints no
skip line. Writes nothing.

A missing concept is a fact to work through, never a finding, so the report does
not change the exit status.

**OPTIONS**

| Option       | Type    | Default | Description                                                                                                                                                                                                                                                |
| ------------ | ------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--language` | string  | —       | Report this language alone, by its name, its shortcode or its reference, whether or not it states `data.core`.                                                                                                                                             |
| `--json`     | boolean | `false` | Print `{ concepts, notCovered, languages }` instead; `notCovered` lists unmeasured language names (empty with `--language`), each language `{ name, language, core, total, covered, missing }` and each missing group `{ group, count, total, concepts }`. |

**EXIT STATUS**

1 if the content index could not be built for any note, no note states core
concepts in `data.concepts`, or `--language` names no language note, each reported as a
finding. Otherwise 0.

**EXAMPLES**

```
$ package-build core --language vylarilng
Vylari Language (skill-vylarilng): 1 of 4 core concepts have no word
  senses: 1 of 1
    see-verb	to see
```

**SEE ALSO**

[The core vocabulary](reference/format-details.md#the-core-vocabulary),
[Tying words to the core vocabulary](authoring/links-and-markup.md#tying-words-to-the-core-vocabulary).

### `package-build addresses diff`

**NAME**

Report every published address a build no longer publishes.

**SYNOPSIS**

```
package-build addresses diff --from <zip|dir> [--strict]
```

**DESCRIPTION**

Reports every published `(type, shortcode)` address this build no longer
publishes, against a released artifact. A departed address is identified as
renamed when the same document id appears under another address; otherwise it
is reported as withdrawn. An id derived from the canonical address changes
with its shortcode. The old address is reported as withdrawn; the new address
appears in the current package and produces no finding. Pair those addresses
by hand. A pinned id lets the command identify the same document at its new
address. `--from` names the baseline explicitly: a release's `.zip`, or the
directory built from one. The command reads the baseline artifact and current
content tree and writes diagnostics only.

**OPTIONS**

| Positional | Type                  | Default | Description            |
| ---------- | --------------------- | ------- | ---------------------- |
| `action`   | string, one of `diff` | —       | The action to perform. |

| Option     | Type    | Default                 | Description                                                                                   |
| ---------- | ------- | ----------------------- | --------------------------------------------------------------------------------------------- |
| `--from`   | string  | — (required for `diff`) | The released artifact to compare against — a package zip, or the directory it was built from. |
| `--strict` | boolean | `false`                 | Report findings as errors and exit non-zero, for a release workflow that gates on them.       |

**EXIT STATUS**

1 if `diff` is named with no `--from`. Without `--strict`, a departed address
is reported as a warning and does not fail the run. With
`--strict`, 1 if any address is no longer published. 1 on any other thrown
error (the baseline declaring an Item pack this build does not have, or
this repository declaring no Item pack at all to diff). Otherwise 0.

**EXAMPLES**

```
$ package-build addresses diff --from build/dist/module.zip
[…] ERROR: demo-package@1.0.0: pack "items" is declared at packs/items, which the package does not contain
```

**SEE ALSO**

`package-build package <action> [pack] [entry]`, `package-build deps fetch`,
[Diagnostics](diagnostics.md).

### `package-build npc new`

**NAME**

Write a new NPC being note from a spec, its look drawn from its culture's
appearance profile and its name from its culture's language.

**SYNOPSIS**

```
package-build npc new (--spec <json> | --specfile <path>) [--seed <text>] [--out <path>]
```

**DESCRIPTION**

The parent form is `package-build npc <action> [address]`: `new` writes a note
and `prompt` builds portrait channels from a being Address.

Writes one `type: being`, `subType: npc` note: the full `data` block, an
`# Appearance {#appearance}` section and a `# Dossier {#dossier}` section, with
no system block. The note goes to standard output, or to a new file with
`--out`.

The spec is a possibly incomplete set of frontmatter fields, given as a JSON
string with `--spec` or as a `.json`, `.yaml` or `.yml` file with
`--specfile`; exactly one of the two is required. `data.culture` and
`data.gender` are required in it. Every field the spec gives is written
exactly as given, at every depth, and every field it leaves out is generated:

| Field                                                   | Generated value                                                                                                                           |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `name.full`                                             | Drawn by a pattern for `data.gender`; given names use the shared or gendered list, and drawn words start with capitals.                   |
| `shortcode`                                             | The name transliterated to lowercase letters and digits and cut to twelve characters; a counter replaces its tail where a being holds it. |
| `type`, `subType`, `tags`                               | `being`, `npc`, `[generated, draft]`.                                                                                                     |
| `data.icon`, `data.species`, `data.packFolder`          | The commonest value among the package's npcs of the same culture, else among all its npcs; left out where none states one.                |
| `data.items`                                            | Items independently drawn from the culture and occupation lists; omitted when no item is drawn.                                           |
| `data.archetypes`                                       | `[commoner]`, the archetype of a person who fits no more specific one.                                                                    |
| `data.templatePriority`, `data.occupation`, `data.died` | `null`.                                                                                                                                   |
| `data.lore`, `data.homes`                               | `[]`.                                                                                                                                     |
| `data.affiliations`                                     | `{}`.                                                                                                                                     |
| `data.born`                                             | An adult age of 18 to 60 years before the configured `currentDate` (default `"720.1"`), as a `<year>.<day>` date.                         |
| `data.frame`, `data.appearance.*`                       | Weighted draws from the culture's appearance profile; `extra_features` is `[]`.                                                           |
| `data.height`                                           | From the profile's range for the gender, in feet and inches.                                                                              |
| `data.weight`                                           | From the height and the frame's body-mass band, in pounds. A spec giving height and weight but no frame gets the frame they imply.        |

Each item with `chance` is drawn independently at that percentage. An item without `chance` is always drawn, and the generated item omits `chance`. Each drawn entry retains its authored fields and model Address, so model defaults are resolved when the being is compiled. A spec that states `data.items` keeps that list. The optional `data.occupationNote` Address selects a `being` note of `subType: npc` as the occupation template; `data.occupation` remains display text. When drawn culture and occupation items share a `key`, the occupation item replaces the culture item. A repeated `key` within either source list is an error.

Generation is seeded from the spec itself, through a canonical serialisation
that sorts every map's keys: the same spec always writes the same note, whether
or not it states a name, and the order the spec writes its fields in changes
nothing. `--seed` adds text to that seed, so the same spec with a different
`--seed` writes a different person; two people drawn from a spec that states
only the culture and the gender differ only by their seeds.

`data.culture` resolves as any culture reference does, through this package's
content tree and its dependencies, and must name a `lore` note of
`subType: culture`. The culture supplies two things, and the command refuses a
culture missing either, with an error at the culture note:

- **Its look**, from `data.appearanceProfile`: the words and ranges every
  appearance field is drawn from; facial hair is drawn for the genders listed
  in the profile. See
  [appearance profiles](reference/format-details.md#appearance-profiles).
- **Its names**, from the language note `languages:` names for the culture's
  [language](reference/format-details.md#a-notes-language), whose
  `data.names` holds the pattern and the lists. A language with no
  `data.names` is an error at the language note. See
  [name lists](reference/format-details.md#name-lists).

The content index resolves a culture's language and its
`data.appearanceProfile` before this command reads them. A child culture
takes an omitted `data.lang` or profile from its `data.parents`, while a stated
value keeps precedence. The command consumes the resolved values and keeps the
selected child culture on the generated note. A parent cycle is an error; complete fields on the selected culture do not excuse a
cycle. Conflicting inherited profiles produce a warning and withhold the profile. See [culture parents](reference/format-details.md#culture-parents-and-inherited-fields).

A profile or name lists with problems are refused with a finding at each.

Generated `name.full` is the English display form: each word drawn from a name
list starts with a capital, while its remaining letters and the pattern's
connecting words keep their authored case. A caseless tongue can therefore
supply `lumawesa` and `simi manik` to produce `Lumawesa of the Simi Manik`.
The distinct source form keeps its authored spelling under the culture's language code,
such as `name: {full: Lumawesa of the Simi Manik, teyu: [lumawesa of the simi manik]}`.
If the selected pattern draws any English `{en.*}` part, the command omits
the generated native alias. An unused English pattern does not affect a name
drawn from another pattern.
Supplied names and language forms keep their exact spelling and case.

A spec that states `name.full` keeps it, and the name must fit the language's
source or English display lists: one of the patterns for `data.gender`, with every placeholder filled by
a name of its list, the given name from the list for `data.gender`. A name that does not fit is an
error naming the part that fails and the language it was checked against; from
a `--specfile`, the error is located at the name in the file. Where the
language states one shared `given` list, every gender draws from and is checked
against it. With a gender map, a gender with no list of its own draws from and
is checked against every given list together.

Two top-level spec keys are section bodies rather than frontmatter.
`appearance` is the Appearance section's markdown, written verbatim with its
newlines and spacing; without it, the section is a paragraph written from the
data. `dossier` is the Dossier section's markdown, likewise verbatim; without
it, the section is its heading alone.

**OPTIONS**

| Positional | Type                           | Default | Description            |
| ---------- | ------------------------------ | ------- | ---------------------- |
| `action`   | string, one of `new`, `prompt` | —       | The action to perform. |

| Option       | Type   | Default         | Description                                                                      |
| ------------ | ------ | --------------- | -------------------------------------------------------------------------------- |
| `--spec`     | string | —               | The spec as a JSON string. Exactly one of `--spec` and `--specfile` is required. |
| `--specfile` | string | —               | The spec as a `.json`, `.yaml` or `.yml` file.                                   |
| `--seed`     | string | —               | Text that seeds generation beside the spec, to draw a different person.          |
| `--out`      | string | standard output | Write the note to this new file. An existing file is never overwritten.          |

**EXIT STATUS**

1 if neither or both of `--spec` and `--specfile` are given, if the spec
cannot be read or lacks `data.culture` or `data.gender`, if `data.culture`
names no culture note, if the culture states no appearance profile or no
language, if its language states no name lists, if the profile or the lists
have problems, if the spec's `name.full` does not fit the lists, if the spec's
`shortcode` already names a being, or if `--out` names a file that exists.
Otherwise 0.

**EXAMPLES**

A spec, `spec.yaml`, stating the culture, the gender, two archetypes, an
occupation and the dossier, and no name:

```yaml
data:
  culture: khelathi
  gender: male
  archetypes: [warrior, mariner]
  occupation: River Fleet Officer
dossier: |
  He holds a commission in the river fleet, and his service is a matter of
  record rather than of reputation.
```

Run against a package configured with `currentDate: "720.300"`, whose
`khelathi` culture carries the profile in
[appearance profiles](reference/format-details.md#appearance-profiles) and
names `language: skill-khelathilng`, and whose language carries the lists in
[name lists](reference/format-details.md#name-lists):

```
$ package-build npc new --specfile spec.yaml
---
shortcode: khelemureziq
name: {full: Khelemûr ez Iqu}
type: being
subType: npc
tags: [generated, draft]
data:
  templatePriority: null
  archetypes: [warrior, mariner]
  occupation: River Fleet Officer
  lore: []
  culture: khelathi
  homes: []
  affiliations: {}
  gender: male
  born: "699.134"
  died: null
  height: 5' 11"
  weight: 167 lbs
  frame: medium
  appearance:
    eye_color: brown
    hair_color: black
    skin_color: brown
    complexion: [clear]
    extra_features: []
---

# Appearance {#appearance}

Khelemûr ez Iqu is a 21-year-old man who stands 5'11" tall with a medium build. He has brown skin, clear complexion, black hair, and brown eyes.

# Dossier {#dossier}

He holds a commission in the river fleet, and his service is a matter of
record rather than of reputation.
```

A spec file, `bad.yaml`, stating a name whose second part is in no list:

```
$ package-build npc new --specfile bad.yaml
bad.yaml:2:9: error: name.full "Aguri ez Lut" does not fit the names of demo-note-skill-khelathilng: "Lut", the {place} part, is not in the place list
```

A spec inline, for a culture whose language has no language note:

```
$ package-build npc new --spec '{"data":{"culture":"plainfolk","gender":"female"}}'
assets/content/Cultures/Plainfolk.md:6:1: error: demo-note-lore-plainfolk is in en, which `languages:` names no language note for, so `npc new` has no name lists to draw from; state the culture's `data.lang` and its language's `note`
```

**SEE ALSO**

`package-build lint [root]`,
[Appearance profiles](reference/format-details.md#appearance-profiles),
[Name lists](reference/format-details.md#name-lists),
[A being's look](reference/format-details.md#a-beings-look).

### `package-build npc prompt`

**NAME**

Build a portrait prompt from a being's declared data.

**SYNOPSIS**

```sh
package-build npc <action> [address]
package-build npc prompt <address>
```

The actions are `new` and `prompt`.

**DESCRIPTION**

Build the prompt channels for a being from its indexed appearance, resolved
items and `data.portraitSettings`. The command reads the content index and
prints a JSON object with `positive` and, for SDXL, `negative`. It does not
write the note or generate an image. The same declared inputs produce the same
text. Clothing and armor are worn; weapons, containers and miscellaneous gear
are carried. Other item kinds do not enter the prompt.

The settings require a model, seed and age band; `extras` is an optional list
of visible details. The seed is a nonblank string or finite number. A number
is converted to text after YAML parses it: `42.0` uses `"42"`, and `1e3` uses
`"1000"`. The age band is `youth`, `adult`, `middle` or `elder`.
Authored details use visible words and contain no real-world people, places or
monuments. A prompt cannot request ink-and-wash styling, outlines, cartoon shading, flat
color, cel shading or a full-body or full-length pose. Ink stains and ink
containers are valid visible details. A bald or shaved head omits the
style's hair-strand wording.

The model styles are:

- `flux-dev`: Realistic painterly portrait, head and shoulders, close framing, the subject looking at the viewer; dramatic atmospheric light, softly blurred environment; natural asymmetric face with visible skin texture and pores; individual strands of hair; no outlines, no flat colour fills, no full-body pose.
- `flux2-pro`: A realistic oil-painted portrait framed from the chest up, lit with dramatic atmospheric light against a softly blurred setting. The face belongs to an ordinary person: asymmetric, with visible skin texture and small imperfections, neither retouched nor idealised. No ink outlines, cartoon shading or full-length pose.
- `sdxl` positive: realistic oil painting portrait, head and shoulders, dramatic atmospheric lighting, shallow depth of field, detailed skin texture, natural asymmetrical face, individual hair strands
- `sdxl` negative: cartoon, comic, ink outlines, flat colors, cel shading, full body, plain background, airbrushed skin, symmetrical face, glamour, model

**OPTIONS**

The `prompt` action has no options; it reads the being's settings.

**EXIT STATUS**

0 on success. 1 if the Address, settings or indexed items cannot be resolved.

**EXAMPLES**

```sh
package-build npc prompt being-person
```

A portrait stores its positive text in `data.portrait.prompt` and its separate
negative text in `data.portrait.negativePrompt` when present. Lint compares both
channels against the current declared settings, appearance and items. A
portrait without settings receives a warning that its freshness cannot be
checked. A missing or blank stored prompt and incomplete settings are errors.
An excluded direction is an error at its input even before a portrait exists.
A stale warning names the differing positive or negative channel. A being
without a portrait block produces no portrait finding.

**SEE ALSO**

[A being's portrait](reference/format-details.md#a-beings-portrait),
`package-build lint [root]`.

### `package-build vehicle`

**NAME**

Build a vehicle picture prompt.

**SYNOPSIS**

`package-build vehicle prompt <Address> [--model <style> --seed <text>] [--view <view>]`

**DESCRIPTION**

The `prompt` action prints JSON with a `positive` string and, for `sdxl`, a `negative` string from indexed vehicle facts and items. It resolves explicitly authored item models through the content index and includes their names and declared quantities as vehicle item facts. It does not infer which items are visible, where they are placed, or what a container holds, and it does not draw appearance values, write the note, or generate a picture. It refuses any lint error in the vehicle note and prints located diagnostics to stderr.

**OPTIONS**

- `--model` — `flux-dev`, `flux2-pro` or `sdxl`.
- `--seed` — the generation seed.
- `--view` — `side` or `three-quarter`; an omitted view is chosen from the seed.

Without a picture record, `--model` and `--seed` are required and supply
transient settings. A vehicle with a picture record uses its stored settings
and refuses all three overrides.

**EXIT STATUS**

0 on success; 1 for invalid arguments, unresolved inputs, lint errors, or prompt composition errors.

**EXAMPLES**

```sh
package-build vehicle prompt vehicle-cart --model sdxl --seed example
```

**SEE ALSO**

[Content format](content-format.md).

### `package-build settlement`

**NAME**

Propose named rural settlements and optionally save their rows.

**SYNOPSIS**

`package-build settlement --polity ADDRESS --map FILE --json FILE --inputs FILE [--checks-module FILE --checks-guide FILE --checks-english-words FILE --checks-english-sources FILE --checks-index FILE] [--checks-root DIR] [--wordlist-dir DIR] [--checks-byte-limit NUMBER] [--checks-entry-limit NUMBER] [--checks-work-limit NUMBER] [--seed TEXT] [--name-limit NUMBER] [--write]`

Without `--checks-module` the run reports naming as missing. Naming settlements
requires `--checks-module`, `--checks-guide`, `--checks-english-words`,
`--checks-english-sources` and `--checks-index` together, with `--seed` and
`--name-limit`.

**DESCRIPTION**

Reads a captured polity and a pinned Azgaar map and Full JSON export. The JSON
inputs file supplies the map pin and mapping, existing bindings and acreage,
land rules, and bounded selection settings. The command reports modeled
footprints, household allocations, land ledgers, checked names and missing
inputs. It prepares an append-only edit of the selected polity; `--write`
commits that edit only when all inputs and checks succeed. The setting index
must match the captured notes.

**OPTIONS**

- `--polity` `ADDRESS` — required fully qualified local polity Address.
- `--map` `FILE` — required pinned saved map.
- `--json` `FILE` — required pinned Full JSON export.
- `--inputs` `FILE` — required JSON operation inputs.
- `--checks-module` `FILE` — trusted local JavaScript module supplying the setting
  resource loader and check factory. The module executes with the caller's access.
- `--checks-root` `DIR` — root for setting resources; defaults to the current directory.
- `--checks-guide` `FILE` — pronunciation-guide file, required with `--checks-module`, relative to the checks root.
- `--checks-english-words` `FILE` — English word-list JSON, required with `--checks-module`, relative to the checks root.
- `--checks-english-sources` `FILE` — English word-list source manifest, required with `--checks-module`, relative to the checks root.
- `--checks-index` `FILE` — index path, required with `--checks-module`, relative to the checks root.
- `--checks-byte-limit` `NUMBER` — maximum combined bytes of the index, guide, English resources and word lists;
  defaults to 268435456.
- `--checks-entry-limit` `NUMBER` — maximum word-list directory entries; defaults to 100000.
- `--checks-work-limit` `NUMBER` — authoring graph and calculation work allowance;
  defaults to 10000000000000 units; see the [budget example](reference/settlement-placement.md#work-budgets).
- `--wordlist-dir` `DIR` — model-language word-list directory, relative to the current directory; repeatable, omitted by default.
- `--seed` `TEXT` — deterministic name selection seed, required for generated names.
- `--name-limit` `NUMBER` — positive candidate budget per generated name.
- `--write` — commit the checked rows. The default is a dry run.

Relative `--map`, `--json`, `--inputs`, `--checks-module`, `--checks-root` and
`--wordlist-dir` paths start at the current directory. Guide, English resource
and index paths start at `--checks-root`. Absolute paths keep their meaning.
`selection.workLimit` is a separate required positive safe-integer budget in the
inputs file; it has no default. Both limits refuse an incomplete result rather
than truncate it. See [work budgets](reference/settlement-placement.md#work-budgets)
for formulas and worked figures.

**EXIT STATUS**

0 when no inputs are missing, 1 for an error or incomplete operation. Standard
output contains a JSON report; diagnostics go to standard error. Resource-loader
problems retain their reasons and original source paths in both outputs.

**EXAMPLES**

```sh
package-build settlement --polity example-note-affiliation-crown --map world.map --json world.json --inputs settlement-inputs.json --checks-module ./utils/setting-checks.mjs --checks-index build/content-index/example-metadata.jsonl --checks-guide guide.md --checks-english-words english-words.json --checks-english-sources english-sources.json --seed example --name-limit 100
```

The input file supplies `pin`, `mapping`, `bindings`, `settings`, and
`selection` and optional `bands`; the selection includes `cellIds`, `existingSites`,
`spacingMeters`, `candidateLimit`, and `workLimit`.

**SEE ALSO**

[Settlement placement](reference/settlement-placement.md),
[settlement input assembly](reference/settlement-inputs.md), and
[Azgaar map input](reference/azgaar-map-input.md).

### `package-build adventures [paths..]`

**NAME**

`package-build adventures` — report adventure structure and session budgets.

**SYNOPSIS**

```sh
package-build adventures [paths..] [--check-body] [--json]
```

**DESCRIPTION**

The report examines selected scenario notes and prints session and campaign tables.
With paths, it examines those notes, including notes with invalid frontmatter.
Without paths, it examines configured subtypes in the content index. Findings are
warnings. The report is off until `adventures.enabled` is true, and it runs only
when this command is asked for: no compile, lint or build runs it.

The report gives advice about what an adventure lacks or should address. It
reads only what a note states. Rule V01 asks for a note's `shortcode`,
`name.full` and `description`; any other missing key, or an empty list, is never a
finding. Besides the session budget, it prints how many entries each list holds and
which adventure keys each note fills so far. It lists each scene prerequisite
whose `ref` names an anchor in the note, with the scenes that give it. Scenes may
be played in any order, so the report reads no order of play into prerequisites
and rewards. It warns only when nothing in the adventure gives what a
prerequisite names. A deprecated scenario key is reported under `adventure.v24` with what
replaces it. The scene with `role: adventure` stands for the whole adventure:
the report never counts, orders or times it, and warns under `adventure.v25` at
a playable-scene key on it. For each scene whose planned obstacles have a cast,
the report prints its `combatants` beside a "from cast" figure: the cast counts
plus the planned heroes, `adventures.plannedHeroes`. Each session's budget
adds the random encounters: each is one check in each scene it applies to,
costing the minutes of the scenario note its `ref` names, or
`adventures.encounterMinutes`. The likely figure adds the cost times the chance,
and the worst figure adds the full cost, or the fight its cast makes when that
is longer. In a one-session adventure, a scene with no `session` is in
session 1. With `--check-body`, an adventure tagged `gm` is asked for no
**Clues.** line, because its generated card lists each clue. When the report
runs on
the content index, it also warns at a handout the body links that no scene
gives and no cast entry names.

It lists each scene's objectives as information; no rule asks that an
objective be achieved.

The JSON output carries the entry counts, the filled keys, the prerequisites,
the "from cast" figures and the objectives under each adventure's `entries`,
`filled`, `needs`, `fromCast` and `objectives`, and its planned sessions under
`plannedSessions`.

**OPTIONS**

- `--check-body` compares the body's cards, anchors and clue lines with frontmatter.
- `--json` prints the tables and findings as JSON.

**EXIT STATUS**

A completed report exits 0, including when it has warnings. Configuration and
read errors exit 1.

**EXAMPLES**

```sh
package-build adventures path/to/adventure.md --check-body
```

**SEE ALSO**

[Configuration](configuration.md#adventures), [Diagnostics](diagnostics.md).

### `package-build content migrate player-blocks [paths..]`

**NAME**

`package-build content migrate player-blocks` — migrate read-aloud passages and handouts.

**SYNOPSIS**

```sh
package-build content migrate player-blocks [paths..] [--check] [--include-uncued] [--review-list FILE]
package-build content migrate player-blocks --fold-handouts [--check] [--review-list FILE]
```

**DESCRIPTION**

Converts explicitly cued top-level plain blockquotes in adventure notes to `.readaloud` blocks. Uncued quotations are listed for review. With `--include-uncued`, eligible uncued quotations are also converted and listed for review. Possible letters and attributed quotations stay unchanged. The review list records uncertain quotations, letters and standalone handouts. In folding mode, the command moves an eligible handout into its owning adventure, updates the adventure link and removes the separate note. It adds a handout to the review list when preserving its content, metadata or references requires further edits.

**OPTIONS**

- `paths` selects files or directories. The default is the configured content tree.
- `--include-uncued` converts eligible uncued quotations and lists them for review. The default is false.
- `--fold-handouts` scans the complete configured content tree for eligible single-owner handouts. Omit `paths` in this mode. The default is false.
- `--check` previews changes and prints review items to standard output. The default is false.
- `--review-list FILE` writes review items as JSON in write mode. The default is standard output. Choose a file that does not alias an input note. In folding mode, choose a file outside the content tree.

**EXIT STATUS**

A completed migration or preview exits 0, including when there are review items. Argument, configuration and file errors exit 1.

**EXAMPLES**

```sh
package-build content migrate player-blocks path/to/adventure.md --check
package-build content migrate player-blocks --fold-handouts --check
```

**SEE ALSO**

[The adventure guide](guides/adventures.md) and [Diagnostics](diagnostics.md).
