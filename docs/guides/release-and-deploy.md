---
shortcode: guidesreleaseanddeploy
name: { full: "Release and deploy a package" }
type: doc
commands:
  - { name: node scripts/docs-texinfo.mjs, file: scripts/docs-texinfo.mjs }
  - { name: npm test, script: test }
  - { name: npm run test:watch, script: "test:watch" }
  - { name: npm run build, script: build }
  - { name: npm run deploy:npm, script: "deploy:npm" }
  - { name: npm run prepack, script: prepack }
  - { name: npm run build:info, script: "build:info" }
  - { name: npm run build:vendor, script: "build:vendor" }
  - { name: npm run build:types, script: "build:types" }
  - { name: npm run build:asset-index, script: "build:asset-index" }
  - { name: npm run format, script: format }
  - { name: npm run format:check, script: "format:check" }
  - { name: npm run lint, script: lint }
  - { name: npm run lint:markdown, script: "lint:markdown" }
  - { name: npm run lint:docs-links, script: "lint:docs-links" }
  - { name: npm run lint:docs-commands, script: "lint:docs-commands" }
  - { name: npm run docs:diagnostic-rules, script: "docs:diagnostic-rules" }
  - { name: npm run lint:diagnostic-rules-reference, script: "lint:diagnostic-rules-reference" }
  - { name: npm run inspect:diagnostic-coverage, script: "inspect:diagnostic-coverage" }
  - { name: npm run lint:yaml, script: "lint:yaml" }
  - { name: npm run lint:image-roles, script: "lint:image-roles" }
  - { name: npm run lint:banners, script: "lint:banners" }
  - { name: npm run lint:markdown:fix, script: "lint:markdown:fix" }
  - { name: npm run lint:content-format, script: "lint:content-format" }
  - { name: npm run lint:content-format:schema, script: "lint:content-format:schema" }
  - { name: npm run lint:content-format:fields, script: "lint:content-format:fields" }
  - { name: npm run changeset, script: changeset }
  - { name: npm run changeset:version, script: "changeset:version" }
  - { name: npm run prepare, script: prepare }
  - { name: npm run build:deps, script: "build:deps" }
subType: howto
texinfo:
  parent: homepage-root
  after: [guidese2e]
---

# Release and deploy a package

A Foundry package has two delivery paths. `package-build release` prepares
files for a GitHub release that Foundry can install. `package-build deploy`
places the staged build directly in one Foundry data directory for testing or
operation. Both start with the package built from its source and configuration.
The [command reference](../commands.md) gives each command's options; the
[configuration reference](../configuration.md) defines the stage and manifest.

## Check published addresses before a release

An Item address is an interface other packages can resolve against. Compare a
candidate build with an explicit released artifact when changing note
shortcodes or withdrawing Items:

```bash
package-build addresses diff --from build/baseline/module.zip
package-build addresses diff --from build/baseline/module.zip --strict
```

The baseline can be a release ZIP or an unpacked build directory; the command
does not download one. It reports an address as **renamed** when the same
document ID appears under another address, and **withdrawn** when that ID
appears under none. Findings are warnings by default. `--strict` turns them
into errors for a release gate. The comparison reads shipped Item packs, so it
reports the surface consumers actually resolve rather than inferring changes
from filenames. Use the [Address reference](../reference/format-details.md#addresses)
when choosing a durable shortcode.

## Build the release files

Build the repository's staged package and content index, then run:

```bash
package-build release
```

The command writes a Foundry ZIP and its `system.json` or `module.json`
manifest under `build/dist/`. The ZIP contains the staged tree at its root,
which is the shape Foundry installs. When the manifest advertises a content
index, the corresponding metadata JSONL and its filename-bound `.sha256` checksum are also placed beside the ZIP. Publish the JSONL as a GitHub release asset; its GitHub asset digest verifies dependency downloads. A
manifest that advertises an index the build has not produced fails the
release. An opted-in staged `schema.json` is published beside it too. A
package whose stage holds pictures also gets `icons.zip` and `images.zip`:
each holds one picture root of the stage, flat, with the package's asset set `asset-sets/default.json`, so a GM can place the
files by hand.

When the package publishes content and has a book configuration, the release
also builds a PDF beside the archive. Book findings are reported without
discarding the installable archive. `package-build release --no-pdf` skips the
book step. The [book guide](book.md) covers selecting and checking its pages.

### Release assets

A package that declares several books in `pdf.books` publishes all of them
with its release. Each book is its own PDF in `pdf.out` (default
`build/dist`), named `<out stem>-<version>.pdf`: the stem is the book's `out`, which defaults to
`<contentPackage>-<id>`, and the version is the package version. A package
declaring `core` and `vedyara` under the content package `thalorna` releases
`thalorna-core-1.4.0.pdf` and `thalorna-vedyara-1.4.0.pdf`, beside the Foundry
archive and manifest. The release workflow attaches exactly the files
`package-build pdf --list-assets` names. A declared book whose file is missing
or empty fails the release; a package with one book attaches one.

The release notes are the top section of `CHANGELOG.md`. When the package
declares books, they end with a **Books** section: one line per book, in
`pdf.books` order, giving its title and the file attached for it.

```markdown
**Books**

- The World of Thalorna: `thalorna-core-1.4.0.pdf`
- Vedyara: `thalorna-vedyara-1.4.0.pdf`
```

`package-build pdf --list-assets --book-version <version>` prints each book's
`id`, `title` and output path as JSON without building anything, which is how
the workflow derives both the attachments and the lines. A built GM companion
is listed when its PDF exists. Its `id` is `<id>_gm`, its `title` is
`<title> — Game Master`, and its `file` is `<stem>[-print][-<version>]_gm.pdf`.
A package with no books gets no Books section.

The repository's build scripts decide how the staged tree is assembled. A
typical content build runs `package-build content-index`,
`package-build assets`, `package-build package compile`, and
`package-build manifest` before release. Run `package-build bundle check` when
the package ships a JavaScript bundle; it checks that the staged manifest
loads that bundle once and in the right module form.

## Deploy a staged build to Foundry

Create `.env.local` at the repository root for machine-specific stage paths
and credentials. Keep it ignored by git:

```dotenv
FOUNDRYVTT_DEV_DATA=/path/to/foundry-data
FOUNDRYVTT_QA_DATA=yourhost:/srv/docker/data/foundryvtt-qa
FOUNDRYVTT_PROD_DATA=yourhost:/srv/docker/data/foundryvtt-prod
```

The CLI loads `.env.local` before `.env`. A variable already in the shell takes
precedence over either file; `.env.local` takes precedence over `.env`. A
separate git worktree needs its own copy of this ignored file. Deploy the
build already under `packageBuild.stageDir`:

```bash
package-build deploy dev
package-build container dev status
package-build container dev restart
```

The data root can be an absolute local path or a `[user@]host:/absolute/path`
SFTP destination. The CLI appends `Data/systems/<id>` or `Data/modules/<id>`
for the package. Paths in `.env.local` are literal: `~` and shell variables
are not expanded. Keep stage paths pointed at distinct Foundry data roots.
The deploy command stages a complete copy beside the installed package and
swaps it into place, so it does not rewrite open LevelDB files one by one.
It then removes the previous tree, and any an earlier deploy left behind;
files Foundry's container wrote there are
removed through a throwaway container of the stage's image, and a tree that
still cannot be removed is reported as a warning naming it, without failing the
deploy.
For a remote destination it uses the SSH agent unless the stage names an
explicit key (see below). The `container` command manages the Foundry Docker instance for
the same stage;
`restart` stops it, clears a stale lock, then starts it. See the
[container command](../commands.md#package-build-container-stage-action) for
the other actions and environment variables.

### SFTP settings

A remote destination reads these variables, from `.env.local` or the shell.
`<STAGE>` is the stage name in upper case and `<PREFIX>` is
`packageBuild.deploy.envPrefix`, `SOHL` unless the repository sets another.

```dotenv
FOUNDRYVTT_QA_USER=deploy
FOUNDRYVTT_QA_KEY=/home/me/.ssh/qa_ed25519
SOHL_SFTP_PORT=2222
```

- The user is the one in `user@host:/path`, then `FOUNDRYVTT_<STAGE>_USER`,
  then the `USER` variable.
- The port is `FOUNDRYVTT_<STAGE>_PORT`, then `<PREFIX>_SFTP_PORT`, then `22`.
- The credential is the key file named by `FOUNDRYVTT_<STAGE>_KEY` when set.
  Otherwise it is the SSH agent: `FOUNDRYVTT_<STAGE>_AGENT`, then
  `<PREFIX>_SFTP_AGENT`, then `SSH_AUTH_SOCK`, then on Windows the OpenSSH
  agent pipe. `pageant` selects PuTTY's agent. No password or passphrase is
  read from the environment.

`FOUNDRYVTT_<STAGE>_PORT` is also the host port the stage's container
publishes. Setting it for a stage whose data root is remote changes the SSH
port of its deploy too, so a remote stage sets its SSH port with
`<PREFIX>_SFTP_PORT` and its container port in
`packageBuild.container.stages.<stage>.port`.

## Publish pictures to the CDN

A release writes the website image set beside the release archive unless `--no-website-images` is set:
`<package>-website-<version>.zip` and its `.sha256` file. `package-build
website-images` writes the same two files without a release. The set holds
every picture, AI images included, and is attached to the release.

### The shared release and publish workflows

The shared release job in `HeroicLands/.github`
(`.gitea/workflows/release-foundry-package.yml`) takes the input
`website-images`. When it is `true`, a separate `website` job runs
`package-build website-images` without publication credentials. The release
job checks the ZIP and its `.sha256` file and attaches both to the release.

The shared workflow `publish-package-cdn.yml` publishes those pictures to the
public CDN. Someone starts it by hand; no build or release runs it. The operator
gives it:

- the release tag, such as `v1.4.2`;
- the SHA-256 from the `.sha256` file attached to that release;
- the set file name and display name, and optionally `dry-run`, which lists
  what would upload and writes nothing.

The job checks out the release tag as data and installs and runs nothing from
it. It refuses a release tree that carries `package-build.config.mjs`, `.env`
or `.env.local`. It downloads `<package>-website-<version>.zip` from the
release in the repository's GitHub mirror and checks the ZIP against the
pasted checksum. Only then does the package-build version pinned in
`actions/cdn-publisher` receive the CDN credentials and run `package-build cdn
publish --dest cloudflare`. The pinned helper comes from the `.github` tag
`helper-v2`.

### Publish from your own machine

`package-build cdn publish --zip <file>` also runs by hand. It
checks the ZIP against its checksum file, uploads the ZIP's members, skips
internal pictures whose bytes match, and writes a named set listing the
pictures the Foundry package leaves out. It builds no pictures. Site builds and
releases do not publish pictures.

The default destination is atlas at `https://cdn.internal.heroiclands.org`.
The same files are also served at `https://cdn.preview.pupluppy.internal`.
Pair that host with `https://www.preview.pupluppy.internal`; both use
certificates from the home root CA. Both CDN hosts serve `/srv/preview/cdn`.
Publish a release with:

```bash
package-build cdn publish --zip build/dist/thalorna-website-1.0.0.zip --set alt-art.json --name "Thalorna — illustrated" --dry-run
package-build cdn publish --zip build/dist/thalorna-website-1.0.0.zip --set alt-art.json --name "Thalorna — illustrated"
```

Connect to the LAN or VPN. Install rsync and use your verified `atlas` SSH account
with write access to `/srv/preview/cdn`. SSH configuration or your SSH agent supplies
the key; unknown host keys fail. For a configured forced-rrsync publisher alias,
set `CDN_INTERNAL_DESTINATION=your-alias:cdn`; its relative path is required by the
restricted receiver. The command does not provision keys or change permissions.
An internal dry run only reads HTTPS; it never opens SSH or uses R2 credentials.

To publish to the public CDN, select Cloudflare explicitly:

```bash
package-build cdn publish --dest cloudflare --zip build/dist/thalorna-website-1.0.0.zip --set alt-art.json --name "Thalorna — illustrated"
```

This retains the existing R2 transport and configured `site.assets` origin,
normally `https://cdn.heroiclands.org`. The bucket's credentials go in `.env.local`:

```dotenv
CDN_ENDPOINT=https://<account id>.r2.cloudflarestorage.com
CDN_BUCKET=<bucket>
CDN_ACCESS_KEY_ID=<access key id>
CDN_SECRET_ACCESS_KEY=<secret access key>
```

With none of those settings present, `--dest cloudflare --dry-run` compares against
`site.assets` read-only. Both destinations use the same keys and sets; neither
deletes existing shared CDN objects. See the
[command reference](../commands.md#package-build-cdn-publish) for SSH setup,
set shape, refusals and exit status.

## Publish a package-build npm version

For this toolchain's own npm release, a pull request with a change installers
meet carries one changeset. An internal or documentation-only change carries
none. The shared repository rules choose the bump: a non-optional user-visible
change is minor; an optional command, flag, or key is patch. A major bump
requires the maintainer's direct decision. `package-build changelog check`
checks the quality of any pending changeset. The build runs the release-specific
changelog check on pull requests whose head branch is `changeset-release/main`;
all pull requests and pushes run the pending changeset check.

The repository's primary forge is Gitea, and GitHub is its push mirror. The
release runs in two halves, one on each:

1. **Version, on Gitea.** Merging a changeset to `main` runs
   `.gitea/workflows/release.yml`, which opens or updates the **Version
   Packages** pull request. Its generated changelog section is reviewed as the
   release note. Merging that pull request runs the same workflow again, which
   pushes the tag `v<version>` at the merged version commit. Releasing from
   Gitea is switched on by the repository variable `HL_RELEASE_ENABLED`.
2. **Publish, on GitHub.** The push mirror carries the tag to GitHub, where it
   starts the **Publish to npm** workflow, `.github/workflows/release.yml`, the
   only workflow GitHub runs. Its single job publishes through npm Trusted
   Publishing with provenance and creates the GitHub Release from the version's
   changelog section. It runs no tests, lints or checks. The tag exists only
   after the Version Packages pull request merges, and that merge needs the
   required **Build & Test** check, which runs the full test suite on the same
   tree. The nightly Gitea job also runs the full suite on `main`. If the job
   fails because of a transient or environment problem, rerun the failed GitHub
   workflow on the same tag.

The release stamps its milestone on the pull requests it contains. The manual
workflow `.gitea/workflows/release-milestones.yml` runs that step by hand: a
dry run by default, or a backfill of every version tag.

Nothing on Gitea publishes to npm, and nothing on GitHub runs for a branch
push.

A test in the suite holds the GitHub workflows to an allowlist,
`.gitea/github-publish-only.json`. The allowlist names each workflow file, its
jobs and its triggers. It also names every action a step may use and every
command line a step may run. A workflow, job, trigger, action or command the
allowlist does not name fails **Build & Test**. No allowlist entry can admit a
pull request trigger or a test, lint or check command. The test is
`tests/github-workflows-publish-only.test.ts`.

The
[npm package page](https://www.npmjs.com/package/@heroiclands/package-build)
shows the published version and README.

Two scripts in this repository's own `package.json` run the same steps at a
desk:

- **`npm run build`** runs `package-build ci`: the Build & Test workflow's
  `run:` steps in a `linux/amd64` container over a clean export of `HEAD`.
  `npm run build -- --native` runs them on the host in the working tree instead.
  Off Linux, the Typst and GraphViz steps install nothing; each uses the
  tool already on `PATH` and stops with `<tool> is not on PATH` when it is
  missing, so a Mac running `--native` needs `typst` and `dot`
  installed first.
- **`npm run deploy:npm`** runs `npm publish`. Provenance is attested only on a
  CI runner that can mint a Sigstore identity — GitHub Actions with an OIDC
  token, or GitLab CI with `SIGSTORE_ID_TOKEN` — and anywhere else the publish
  goes ahead without it. Arguments after `--` reach `npm publish`, so
  `npm run deploy:npm -- --dry-run` lists the tarball without publishing. Publishing runs `prepack`, which builds
  the Info manual and needs `makeinfo` and `install-info` from Texinfo 7.0 or
  later on `PATH`; on macOS the system `makeinfo` is 4.8, so run
  `export PATH="$(brew --prefix texinfo)/bin:$PATH"` first.

## Repository commands

`npm test` runs the test suite; `npm run test:watch` watches it. `npm run
format` writes formatting and `npm run format:check` checks it. `npm run lint`
checks formatting, Markdown, YAML, image roles, banners, content format and
documentation links and command declarations. The corresponding `lint:markdown`, `lint:yaml`,
`lint:image-roles`, `lint:banners`, `lint:content-format`, `lint:docs-links` and
`lint:docs-commands`
scripts run individual checks. `lint:markdown:fix` fixes supported Markdown
findings; `lint:content-format:schema` and `lint:content-format:fields` check
the individual content format references.

`node scripts/docs-texinfo.mjs` writes Texinfo sources for this repository.
`build:info` builds the Info manual, `build:vendor` bundles Markdown lint,
`build:types` generates declarations, `build:asset-index` indexes assets, and
`build:deps` fetches declared dependencies. `prepack` assembles the published
package, and `prepare` installs hooks and prepares the vendor bundle.
`changeset` creates a release note and `changeset:version` applies release
versions. The build and npm publication commands are described above.

The `package-build docs info` command writes configured manuals to `build/info`;
`--check` validates them without writing. Site builds copy the `.info` files and
`dir` into the site output. Foundry release packaging writes them beside the
archive, separate from its contents.

The shared Foundry release workflow accepts Info asset basenames made of ASCII letters, digits, periods, underscores, plus signs and hyphens. Use a compatible `out` name in `packageBuild.texinfo` when the default name contains other characters.

## Diagnostic rule reference

`npm run docs:diagnostic-rules` writes the [diagnostic rule reference](../reference/diagnostic-rules.md) from the rule registry. `npm run lint:diagnostic-rules-reference` checks the page against that registry. `npm run inspect:diagnostic-coverage` lists missing or unknown rule codes and source sites that require review. A write to `console.error`, `console.warn` or `process.stderr` in `bin/`, `engine/` or a root module that assembles its own `<file>: error: <message>` line is a missing-rule site, because the line bypasses `emitDiagnostic`; a line built elsewhere and passed in a variable is not detected. The source screen identifies candidates and exits unsuccessfully because JavaScript data flow and runtime reporting require separate verification.
