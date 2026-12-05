# Consumer compile proof

The **Consumer proof** workflow runs on explicit dispatch. Supply the full
package-build commit SHA as `candidate_sha` and dispatch the branch containing
that commit. The job packs that commit for a compatibility compile of the pinned
Kethira consumer, checking the installed package and its compiled outputs. It
fails if installing the candidate changes unrelated locked dependencies. The
workflow requires registry and consumer dependency access; it does not publish a
package or site.

The optional `art_archives` input adds a cold and cached artwork compile in the
same pinned consumer. The CI helper creates three small geometric PNG/SVG
originals with explicit CC0 fixture provenance. A disposable configuration adds
their checksum-pinned archive, and three existing notes use fixture icon
references. Other source bytes and the consumer's builders, dependencies and
pack routing stay intact. The original configuration and note bytes are restored
when the helper finishes.

The archive is served over loopback HTTPS with a temporary trusted certificate;
production URL, checksum and artwork validation apply. The cold build downloads
it into an isolated shared cache outside both checkouts. The cached build runs
with the server stopped and local note, image and compiler outputs cleared.
Dependency inputs remain available. Both use `npm run build:db` and verify the
real documents' image references, JPEG/WebP/SVG files, public metadata, unchanged
originals and extraction cleanup. Limits bound fixture bytes, source capture,
server requests and child-process duration.

The helper prints a receipt and writes
`$RUNNER_TEMP/consumer-proof/art-archive-receipt.json`, recording exact source and
candidate identities, overlay hashes and output assertions. It publishes no
artwork, consumer content or package. This proves fixture interoperability with a
real consumer tree; it does not prove a public artwork release, real collection
eligibility, authored alternatives or cross-package alternative support.

## Actual released artwork

Dispatch `consumer-proof.yml` on the candidate branch with these inputs:

| Input                | Value                                                                   |
| -------------------- | ----------------------------------------------------------------------- |
| `consumer`           | `thalorna-art-release`                                                  |
| `candidate_sha`      | The complete package-build commit SHA on that branch.                   |
| `consumer_sha`       | The complete Thalorna source commit SHA.                                |
| `art_release_tag`    | The published `HeroicLands/art-thalorna` version tag, such as `v1.2.3`. |
| `art_release_sha256` | The reviewed complete release digest, computed as described below.      |

The tag must identify a real published release with the complete ZIP/checksum
set. The picture package's name comes from the release: a single ZIP is named
`<package>-originals-<version>.zip`; multipart releases use sequential
`-part<n>.zip` files, each with its `<name>.zip.sha256` checksum file. The
`<package>` is lowercase letters and digits (`^[a-z0-9]+$`) and is the same in every
archive name. The proof uses it as the owner of the released originals' addresses
and for the derivative checks, and the receipt records it as `release.package`.
A release of a picture package named differently from the consumer, such as
`artthalorna` consumed by `thalorna`, is named `artthalorna-originals-1.2.3.zip`
and must carry its index (below), which the proof pins under `art.packages`.
Beside the archives, a release may carry one metadata index named
`<package>-metadata.jsonl` for that same package, such as
`artthalorna-metadata.jsonl`, together with its `<name>.jsonl.sha256` checksum
file. Those are the only accepted attachments. Every attachment requires GitHub's
native SHA-256 digest and an exact versioned download URL. Each checksum file is at
most 1024 bytes and contains exactly `<sha256>  <name>` and a newline, naming its
ZIP or index by its native digest. The index is at most 64 MiB. The index pair is
never an archive pin. An index without its checksum, a checksum without its index, a
second index, an index whose name does not match the pattern or names another
package than the archives, a ZIP without its checksum, a ZIP checksum without its
ZIP, a ZIP outside the release's sequence, and any other extra attachment each fail the proof with a diagnostic naming the
attachment. Missing, incomplete or inconsistent attachments also fail the proof.

An archive part may carry the index as one root-level member with the index's
name. When any part carries it, the release must publish the index asset of that
name, every part must carry it, and each member's size and SHA-256 must equal the
release asset's; the bytes the archive reader returns are compared too. A member
that differs, a part without the member while another has it, a member with no
released asset, a second index member in a part, and a member named differently
from the asset each fail the proof with a diagnostic naming the part. The index
member is not an original and is not counted among the originals. For example, a
two-part release with `artthalorna-metadata.jsonl` published as an asset passes
only when `artthalorna-originals-1.0.0-part1.zip` and
`artthalorna-originals-1.0.0-part2.zip` each hold that file at their root with the
asset's bytes; deleting the member from `artthalorna-originals-1.0.0-part2.zip` fails
with
`artthalorna-originals-1.0.0-part2.zip: the metadata index is missing from this archive part`.
The helper reads GitHub metadata anonymously; unavailable release metadata
and exhausted API quotas remain failures. No fixture release or checksum fallback
is used.

The digest pins the release ID, tag, publication timestamp and ordered native
archive/checksum coordinates, sizes and hashes, and, when the release carries a
metadata index, the index and checksum coordinates, sizes and hashes. A changed release fails even when
its tag stays the same. Review the anonymous GitHub release JSON and complete
assets JSON array, then compute the input from those saved files:

```sh
node --input-type=module - release.json assets.json <<'NODE'
import fs from 'node:fs';
import {
  releaseArchives,
  releaseDigest,
  releaseIndex,
  releasePackage,
} from './ci/consumer-art-release-proof.mjs';
const release = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const assets = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const tag = release.tag_name;
console.log(`package: ${releasePackage(release, assets, tag)}`);
console.log(
  releaseDigest(release, releaseArchives(release, assets, tag), releaseIndex(release, assets, tag)),
);
NODE
```

This command hashes reviewed metadata; it neither acquires artwork nor runs a
build. It prints the picture package the proof will prove, read from the archive
names. The dispatch records that expected digest separately from the tag.

The job archives the pinned Thalorna tree into disposable session storage,
installs the exact candidate with the existing dependency lock and installed-byte
guards, and uses only the complete release's pins: `art.archives` and, when the
released package is not the consumer's own, `art.packages` with one entry naming
the package and the release's metadata index URL and SHA-256. A consumer with no
`art` configuration receives a temporary overlay. An existing declaration must
contain exactly those archive URLs and SHA-256 hashes, in release order, and that
one picture package entry when the package differs, with no additional art
settings; otherwise the proof fails. A release of another package without a
metadata index fails the proof. The receipt identifies the configuration as
`declared` or `overlaid`. Notes, artwork identities, licensing
and alternative selections come from the real source and release. The normal
`npm run build:db` runs twice. The cold compile requests every archive exactly
once into an archive cache outside the source tree with no ZIP entries. The
checksum sidecars, the index checksum included, are already verified in that shared
download cache; they cannot seed the ZIP entries. Before the cold compile, the proof
downloads a released metadata index into that cache under its 64 MiB bound and
requires its bytes to match the native size and SHA-256 and the digest its checksum
file states. For a picture package of another name, the proof then fills the
consumer's picture-package index cache from that download, as `package-build deps
fetch` does for `art.packages`, and the build reads the pinned index; for the
consumer's own package the build does not use the released metadata index. The
warm compile keeps verified download and materialized dependency caches but
clears generated outputs, note caches (`build/cache/note-page`) and image
renditions (`build/.cache/art`). A CI-only fetch observer delegates real cold
requests and rejects warm archive requests before network access. Other dependency
requests retain their normal behavior; this is an offline artwork-cache proof,
not a fully disconnected build.

Normal extraction validates the archive, and an independent streaming ZIP read
compares every extracted original's size and hash with its released member.
Each part contains root `README.md` and `CHANGELOG.md`, with originals under
`artwork/`. A part may also contain a root `CATALOG.md`. The proof reads the originals as the consumer's own pictures when the
package is the consumer's, and as the pictures of a declared picture package
otherwise. For the consumer's own package it looks for each picture's row in the
consumer's index and stages it at `images/<shortcode>`. For another picture
package the row is in the released index, which the consumer's own index never
lists, and the proof requires that no such address appears in the consumer's
index; the derivative is staged at `build/stage/images/<package>/<shortcode>` and compiled
documents refer to it as `modules/<consumer>/images/<package>/<shortcode>`. The
proof verifies indexed identity, credits, license, AI status and declared
alternatives; sanitized public derivatives; non-AI Foundry staging;
compiled document references to released artwork; nonempty packs; matching cold
and warm outputs; unchanged source bytes; and extraction cleanup. It refuses a
release without a real compiled reference to its staged artwork. It does not
create notes, choose alternatives or relax production eligibility checks.

The receipt is `$RUNNER_TEMP/consumer-proof/art-release-evidence/receipt.json`,
retained as `art-release-consumer-proof`. It contains the candidate and consumer
commits, package integrity, release and attachment coordinates, native digests,
archive member hashes, configuration overlay hashes, compiled document identities
and output assertions. `consumerGitTreeSha256` hashes the pinned commit's recursive
Git tree listing, including Git object identities. `postInstallWorkingSourceSha256`
hashes the tracked paths and their working byte digests after the guarded candidate
install, before any art overlay. They describe distinct source states, including
the candidate's package and lockfile changes. Original images, private provenance, source prose and
compiled document contents are not uploaded. Only a completed run creates the
success receipt. A source-test pass is not a real-release receipt.

The proof permits up to 32 ZIP/checksum pairs and 8 GiB of archive bytes, with the
production per-archive limits intact. Metadata responses are bounded to 2 MiB;
each compile has a 60-minute limit and all independent ZIP inventories share one
20-minute budget. The proof has a 150-minute total budget within a 180-minute job,
leaving time for candidate installation and checkout. These limits bound resource
use; they do not promise completion for every release size or runner throughput.
The build runner requires Python 3.8 or newer with its standard `zipfile` module;
the workflow checks it before packing the candidate. The job uses the existing
Thalorna build runner and memory profile and retains its memory counters separately. A valid
release, compatible pinned consumer, registry access and normal dependency
availability are required for execution.

## Private relationship consumer proof

Dispatch `private-relationships-proof.yml` explicitly on the candidate ref. The
complete proof and its matching receipt are required; a failure or incomplete run
does not pass. The workflow packages the exact candidate and compiles an isolated
copy of pinned Thalorna source through dependency fetch, content lint, database
compilation and site compilation. Source validation failures stop the job with their diagnostics;
only the complete output verification produces the success receipt. The provisional
120-minute job limit requires a completed full-run elapsed time plus margin to set
an evidence-based bound.

The source pin and the four relationship overlays live in `consumer-proof-private-relationships.mjs`. Each relationship overlay selects declared type and shortcode, preserves all other frontmatter values and the body, and refuses a different source shape. The pinned GM notes' titled secret fences are unwrapped into titled prose before lint; the overlay checks the file and fence inventory and records before-and-after hashes. Two actual-seat readers import the supported reference helper. The proof retains both public places, both GM polities and all ten GM beings; it checks public metadata and lexical datafiles, GM-owned native documents and journals, generated public fields, scalar SQL and dependency-index reload. Candidate installation and source/output hashes appear in the receipt.

The workflow fetches the annotated non-release tag `consumer-proof-source/728-1a3a9596` from the Thalorna forge repository. It verifies the tag object `b3d8034642b501c356568f58a2bef4bfc5c6a6d7`, its peeled commit `1a3a95966e3538b6fd1e13fdf2d8bb36e9aac423` and checkout HEAD before consuming the source. The tag remains while the proof references it; this is an explicit retention commitment, not a claim of server-enforced tag protection. A missing or changed tag fails the proof without a branch fallback.

The retained `privacy-evidence/source-ref.log` records the expected identity, and `source-ref.json` records the observed tag, tag object, peeled commit and checkout HEAD. Preparation checks that record against the fixed source contract, and the final `receipt.json` includes it as `retainedSource`. A passing overlay proof establishes candidate behavior against that source. The tag is neither a release nor acceptance of the source as reviewed setting content; released-package adoption by the consumer remains a separate acceptance requirement.

The shared memory helper verifies the build runner service and content slice at 32 GiB high and 38 GiB max, with swap permitted, before and after compilation. A different limit or runner cgroup fails with its actual value. Both phases retain the shared counters; they do not establish per-job peaks or replace output assertions.

## Settlement calibration trial

The settlement calibration trial input is a JSON object with the optional keys
`bindings`, `settings`, `selection` and `bands`. `settings.householdSizes` maps a
fully qualified culture Address to a positive household size that the run uses in
place of that culture note's `data.householdSize`. A culture whose note declares no
size runs from the trial size alone. A size that is not positive, an Address that
is not an indexed culture, or a culture named twice in different letter case is
reported in the receipt's `preflight.missing` as `settings.householdSizes.<address>`.

The receipt's `cultureSizeSources` maps each culture Address in `cultureSizes` to
`trial` when `settings.householdSizes` supplied its size and `note` when the
culture note did.

## Release-proof HTTPS fixture

The **Artwork release proof fixture** workflow runs the complete `proveRelease`
entry point against a local HTTPS server in CI. It installs the candidate into a
small synthetic consumer and runs its normal content-index, asset staging and
pack compilation commands in both phases. OpenSSL creates a short-lived loopback
certificate; `NODE_EXTRA_CA_CERTS` trusts that certificate without disabling TLS
verification. Python 3.8 or newer supplies the independent ZIP inventory.

The fixture covers declared and overlaid pins, a release carrying a metadata
index with the index in the archive, an archive index that differs from the asset, an archive index with no released asset, index byte corruption, an index checksum with the wrong digest or file name,
checksum and ZIP corruption,
release identity, layout, indexed credits and private fields, alternative
selection, derivative rights and privacy, AI staging, compiled references and
packs, source preservation, cleanup, cache clearing, output parity and refused
warm downloads. Failure cases assert the intended diagnostic and absence of a
success result. Fixtures use `fixture-evidence/fixture-result.json` with an
explicit synthetic scope. They cannot write `art-release-evidence/receipt.json`
and do not satisfy actual published-release acceptance. The real CLI accepts no
source override and always reads the fixed anonymous GitHub repository.

## Real Jurthati lexical sense proof

Dispatch `consumer-proof.yml` on the candidate branch with `consumer` set to
`thalorna-senses` and `candidate_sha` set to the complete package-build commit
SHA. The job checks that exact candidate and requires a complete matching
receipt. Local fixture tests do not require consumer credentials or execute this compile.
The proof entry point requires `LEXICAL_SENSE_PROOF_REQUIRED=1`, `RUNNER_TEMP`,
`CANDIDATE_SHA` and the exact `CONSUMER_SHA`, `CONSUMER_REF` and
`CONSUMER_TAG_OBJECT` from its workflow. It is a CI contract,
not a standalone author command.

The candidate is the commit named by `candidate_sha`, packed with
its normal packaging script and installed with the existing lock and archive-byte
guards. Thalorna source is pinned to
`d76d45d2868cc859f72b4f9094174b50d8d19974`, retained by the annotated non-release
tag `consumer-proof-source/722-d76d45d2`. The workflow checks out the canonical
forge source without persisting credentials, then explicitly fetches that full
tag ref from the public read-only mirror at
`https://github.com/HeroicLands/thalorna.git`. The fixed workflow
`CONSUMER_FETCH_URL` names that mirror. The proof requires annotated object
`47b5b976dbe558a0ab4e1317df8e7b428961d892`, its peeled commit and checkout HEAD
to match the fixed source contract. A missing, lightweight or changed tag fails
without a branch fallback. Keep the tag while the proof references it; cleanup
requires moving the proof to another retained source first. This retention
commitment does not assert server-enforced tag protection, main ancestry or
released consumer adoption.
Its lock pins fonts 2.0.0 and the exact registry integrity recorded in
`lexical-sense-proof-contract.mjs`. Full history supplies the consumer's existing
preservation-guard baselines. Missing source, tools, fonts or dependencies fail;
there is no fixture replacement.

The disposable overlay splits the actual combined `chen` emperor/frost entry.
That source entry has no native writing. The overlay explicitly declares each
writing from the Tantsou cognate's authored native entry and verifies it against
the installed font's `CHEN` and `CHWEN` codes. It records the original entry,
cognates, glyph records and resulting entries. The encoding note receives a small
proof passage. Every original body remains intact, including every poem and
`CHWEN` literal. Only that appended passage, the language frontmatter and the
consumer guard change in the disposable checkout.

The guard overlay selects dictionary rows by form, class and sense. Its
established-vocabulary check accepts only the exact two-entry split, recombines
those entries for the established-row comparison, and keeps all other
preservation assertions. The piece-gloss check requires the exact two declared
meanings for `chen` and preserves every other piece comparison. CI runs the real Jurthati guards and the full
`npm run build:db`. Negative runs remove both markers or change the frost gloss
and must fail with the corresponding duplicate or conservation diagnostic.

The installed candidate also verifies actual dictionary output and distinct
anchors, portable converter serialization, encode/decode/checkRoman, CLI output
and located refusals, native and Roman display, literal round trips, verse
boundaries and unchanged accentual counts. The metre proof checks the existing
accentual engine; it does not assert a Jurthati mora count. The compiled real
encoding note must contain both selected native glyphs and the visible Roman
word. Removing sense from the serialized input must refuse selection.

The `lexical-sense-consumer-proof` artifact retains a mandatory receipt, exact
candidate/source/font identities, input/output hashes, reviewable overlay,
converter data, surface assertions, command logs and setup outcomes. The receipt
validator refuses missing assertions or identities. Bootstrap failures retain
outcomes and available logs even when no successful receipt exists. Expected
source identity is retained in `source-ref.log`; `source-ref.json` records the
observed ref, annotated object, peeled commit and checkout HEAD. Preparation and
verification check that record and the checkout against the fixed contract. The
final receipt includes `retainedSource` and refuses missing, incomplete or
mismatched identity, including a missing or changed source record. The shared
memory helper checks the build service and content slice at 32 GiB high and
38 GiB max, with swap permitted; it records before/after shared counters and
per-process compile samples. These counters are not per-job cgroup peaks.
The job timeout bounds the full compile; direct guard and CLI invocations have
five-minute subprocess limits. This proves the disposable adopter overlay,
not a released-package adoption or a change to Thalorna's authored poems. The
checked-in consumer vocabulary guard is a separate adoption task.

## SoHL Info command-reference proof

The `consumer-proof` workflow's `sohl-info` dispatch checks the exact candidate
commit named by `candidate_sha` and fetches the public SoHL main
commit `a6e2bb46bf24a8a7089ff4f4cf295e4d3f4817ba` and verifies its identity.
The maintainer updates the pin after verifying that the source commit is on
SoHL main and available from the public mirror. The proof copies
`assets/content/Dev_Docs/how-to/build-and-deployment.md`, its package metadata,
and `utils/build-system-manifest.mjs` into a disposable consumer. A CI-only
overlay marks the page as the manual top, declares the existing `build:system`
script and program, selects that page in a minimal documentation configuration,
and supplies the Info directory category. The page body and program stay
unchanged. This overlay tests a candidate and is not SoHL's released adoption
configuration.

The job sets `SOHL_INFO_REQUIRED=1`, `SOHL_INFO_SOURCE` to the verified checkout
and `SOHL_INFO_RECEIPT` to the evidence directory. Both paths and GNU Texinfo 7
or later, including `makeinfo` and `install-info`, are required. The job checks
both tools and uses the bounded `info` installer group when either is missing
or too old; it does not require TeX or PDF tools. The ordinary
test suite runs the Info and manual unit tests and skips the complete packed
consumer integration suite when none of those variables is set. Supplying one
enables the integration suite and requires the others. The dispatch runs every
packed CLI case, including inventory, validation, input protection and failure
cases. The packed candidate CLI builds
only Info, verifies the declared command index and compares a second consumer
without declarations. It does not compile Foundry content or a site, PDF, fonts
or E2E tests.

The `sohl-info-proof` artifact contains `receipt.json`, `setup.log` and, when
the test step starts, `tests.log`. The receipt records source and producer
revisions, the overlay, input hashes, output sizes and hashes, command
diagnostics and the result. Setup starts with an incomplete receipt. The setup
log names the active phase and retains dependency installation, GNU tool setup
and source fetch output; the test log retains candidate packing, unpacking and
test diagnostics. Checkout and Node setup action output is in the job's own
step logs. The job requires a complete successful receipt and nonempty Info
outputs. Failure or absent evidence fails the job and retains available
diagnostics for review.

## Build prerequisite installation

GraphViz and GNU Info/Texinfo setup call `install-apt-tools.mjs` only when their tools
are missing. Installation requires Linux and Docker's `/.dockerenv` marker, plus
either `GITEA_ACTIONS=true` or the internal `HEROICLANDS_CI_REPLAY=1` marker that
`ci-docker.mjs` passes only to its disposable Docker run. Both the `ubuntu-vm`
job and Docker replay install prerequisites; direct host execution requires the
tools on `PATH`. A bare `CI=true` does not permit installation.

The installer and its tests belong to this repository's workflow and are excluded
from the npm package. Docker replay copies the repository's committed sources
into its container, including this installer when replaying package-build.
Consumers use their own workflow steps through the published replay wrapper.

The helper accepts three fixed internal groups:

- `graphviz` installs `graphviz`.
- `info` installs `texinfo` and `install-info` with `--no-install-recommends`
  for Info-only consumer proofs. It does not request the recommended TeX/PDF packages.
- `texinfo` installs `texinfo`, `install-info`, `texlive-binaries`, `texlive-base`,
  `texlive-plain-generic` and `texlive-fonts-recommended` for the producer's Info
  and PDF tests.

The calling CI step verifies the required tools after installation: GNU
`makeinfo` 7 or later and `install-info` for Info, and the producer's additional
Texinfo/TeX probes for PDF coverage. Successful package acquisition alone is not
a passing manual proof.

The helper copies APT source lists into private job scratch and selects the
[Ubuntu-documented Princeton HTTPS mirror](https://ubuntu.com/landscape/docs/how-to-guides/repository-mirrors/manage-repositories-with-the-api/)
for the default `archive.ubuntu.com/ubuntu` and `security.ubuntu.com/ubuntu` URI
bases. Suites, components, source options, signing keys and other repositories
stay intact. The configured amd64 Ubuntu image uses these default bases; ports
and regional archives retain their configured addresses. The original source
files receive no writes, including on failure or interruption.

Every acquisition allows one retry and a 20-second HTTP/HTTPS connection or data
timeout. Each update has a two-minute process limit; installation has ten minutes,
with five seconds for termination before a forced kill. These bounds apply to
both source sets. APT's `--error-on=any` makes transient update failures fatal,
including an unavailable suite with a cached index. A failed or timed-out mirror
update or installation gets one complete attempt with the untouched original
sources: a strict update followed by installation only if that update succeeds.
There is at most one original-source fallback overall. Failure on original
sources is final, including when no default Ubuntu URI needs substitution.
There are at most two updates and two installations, each with the same bounds;
the first failed update skips its installation. Signature and freshness checks
remain enabled. The helper adds no
public command or configuration setting; its isolated source and fallback tests
run in the light CI job.
