# @heroiclands/package-build

## 26.0.7

**Languages and scripts**

- Built word pieces show the declared meanings of complete register names.
- Built word pieces show the meanings of declared roots.

**Content and notes**

- Adventure guidance distinguishes campaign adventures and one-shots by their rewards and campaign links.
- Authors can migrate caption `type` to `kind` and glyph `size` to `display` with `content migrate attributes`.
- The command also updates `ref` expression `form` to `show` and `.name` span `ref` to `addr`.
- `--check` previews migrations and reports conflicting spellings.
- Unknown markup attributes produce warnings with spelling suggestions, and language formatting in a heading belongs on a span in its text.
- The Markdown and formatting commands report attribute warnings without failing. Errors fail, and ordinary fixes can proceed in notes that also carry warnings.
- Captions accept `kind` to choose their numbered category; `type` remains accepted.
- Caption references accept `show` to choose their label; `form` remains accepted.
- Glyphs accept `display` for inline or block placement; `size` remains accepted.
- Name spans accept `addr` to tie a spelling to a note, with an optional type and subtype; `ref` remains accepted with a warning.
- Missing relationship and inline name targets produce warnings while content compiles.
- Spoiler skill references in embedded items stay out of the default view and appear in the full view.
- Spoiler reference helpers use spoiler names; the existing imports remain available.
- Decoded spoiler flags use `spoiler`, while authored `secret` flags remain accepted.
- Verse and scroll blocks display authored titles on the site, in Foundry and in books. Scroll anchors survive language rendering.
- Alerts and captions apply language, encoding and font choices through the shared run reader. Captioned blocks display authored titles.
- Unknown verse and scroll attributes warn and are left out of the published page.

**Rendering and sites**

- Adventure handouts have player pages on the site and in Foundry journals.
- Read-aloud text and handouts use player-facing blocks.
- An adventure migration command converts explicitly cued read-aloud text and lists uncertain quotations for review.
- A div fence displays its title above its body.
- Read-aloud and handout blocks have shaded boxes and left rules in Foundry, editor previews, sites and books. Authored titles appear in the book boxes.
- Handouts with colliding anchors stay inline with one located warning. Other handouts keep their own pages.
- Single-note site previews rebuild the whole site for adventure handouts, without rebuilding for ordinary divs.
- The authoring guides explain handout pages and Foundry ownership. An adventure with an extracted handout becomes Limited, so its title appears in the players’ journal sidebar.
- A fence marked `.spoiler` uses the same disclosure as a named spoiler fence.
- A spoiler fence accepts language and script formatting for its body.
- Spoiler sections use the heading “Spoiler”; web, preview and inline control classes and hooks use `spoiler` in place of `secret`.
- Foundry spoiler section IDs use the `spoiler-` prefix; scanned blocks and their names use `spoiler`.
- Spoiler anchors publish both markers; renamed diagnostic rules accept their `secret` waiver spellings for one release.
- Web hooks use `data-inline-spoiler`, `inline-spoiler-toggle`, `inline-spoiler-content`, `hl-preview-spoiler` and `--block-spoiler`.
- Teng Chou text renders one and a half times larger on sites and in Foundry, so verse, scrolls and inline runs match the size of the Roman text beside them.

**Builds and commands**

- Spoiler migration reports notes whose front matter needs formatting after the rewrite.

## 26.0.6

**Content and notes**

- A GM note carries the `gm` tag, and the secret marks have the spoiler spellings `:::spoiler`, `.spoiler` and `spoiler: true`.
- `package-build content migrate spoiler` rewrites `:::secret`, `.secret` and `secret: true` to the `spoiler` spelling, proves each note before writing it, and counts without writing under `--check`.
- Every spoiler mark accepts a `spoiler` spelling beside its `secret` one: `:::spoiler`, the class `.spoiler`, and the key `spoiler: true`.
- A note renders the same Foundry packs, website pages, book source and SQL rows whichever spelling it uses.
- `content.deprecated-spoiler-spelling` warns once per note with the number of marks written in the `secret` spelling, and never fails a build.
- `frontmatter.spoiler-key-conflict` is an error for a map that states `secret` and `spoiler` with different values.
- Diagnostic rule descriptions, engine messages and the GM banner say spoiler, spoiler-free view and full view where they said secret, public output and private output.
- The documentation explains secret blocks, the `gm` tag, `secret: true` and the audience rule as spoiler marks: a courtesy to readers who want to be surprised, never a restriction on anyone. The syntax is unchanged.
- The V16 variety rule counts a middle scene with no `session` in session 1 when the adventure plans one session, the same way the time budget does.

**Rendering and sites**

- A page's Related card lists the notes its front matter names, such as `data.subjects`, `data.species`, `data.culture` and `data.parents`, and the named page lists the naming note as a backlink.
- A reference the body already links, or that a generated section already lists on the same page, is not listed twice.
- A reference the page's public front matter withholds adds nothing: a private reference, a secret membership and the social ties to it, and a scenario entry players do not see.

## 26.0.5

bump

## 26.0.4

**Content and notes**

- An adventure scene with `role: adventure`, conventionally `SX`, stands for the whole adventure and holds its cast, places, cultures, clock, environment and map, and an adventure may state `subjects` of `{kind, text}`, any word as `kind`, for search and filtering.
- Each scene may list `cast` as `{ref, name, text, role, count}`, `locations`, `cultures`, `prerequisites`, `rewards`, `obstacles`, where one with `odds` is a random encounter, and `maps` of `{id, ref, name, text}` naming a map note or an `image`.
- A scene may list `objectives` as a quest log does: `{id, ref, name, notes, gmnotes, visibility, objectives, rewards, prerequisites}`, nested to eight levels, with `visibility` slugs and `player` for any player.
- The SQL tables, infobox and site search gather one cast, place list and culture list from every scene, and a `#id` in an adventure's views links an anchor the body declares outside a secret section.
- The adventure guide and template speak to every author and GM alike, make the clock a pacing dial, and let any scene, obstacle, prerequisite or reward be moved, skipped or replaced.
- An adventure's page shows views built from its scenes: where and when, what it requires, each scene's needs, gives, obstacles and objectives, the clock, and tables of obstacles, revelations and clues, random encounters, rewards, handouts, cast and maps.
- A view appears only when the front matter holds its data, at the page's end if the body lacks its heading; an adventure without the `gm` tag shows only Player objectives, those visible to `player`, with notes, never GM notes.
- A gm-tagged adventure whose scenes state `minutes` gets a Time budget of each session's likely and worst-case minutes, encounters included, and Short on and Strong in lines naming each `party.assumes` threshold and its scenes, unless the body writes its own.
- Without the `gm` tag, the SQL tables and front matter drop `gmnotes`, GM-only objectives, twists, `text`, `condition`, `without`, `odds`, clock `event`, map `text` and rewards or prerequisites naming hidden entries, keeping list entries' `id`, `ref`, `name`, `kind`, `role`, `count`.
- The guide and template leave the clock, obstacle and clue tables and the Rewards and Loose threads lines to the build, time scenes without aftermath, count body prose only, and make `kind` optional on the opening and climax.

**Builds and commands**

- The `adventures` report skips the adventure scene when counting or timing, puts a sessionless scene of a one-session adventure in session 1, prints "from cast" beside `combatants`, and drops the worst-case warning when the body fills **If it runs long.**
- Random encounters join each session's budget at one check per scene, costing the named scenario's minutes or `adventures.encounterMinutes`, 15 by default, and `--check-body` wants no **Clues.** line from a gm-tagged adventure, whose card lists each clue.

**Upgrading**

- A present adventure key is checked for its shape at compile: a scene without an `id`, an entry stating none of its required keys, a `ref` outside `[address][#anchor]`, or two ids sharing a slug is an error.
- `data.plannedSessions` replaces `data.sessions` and the adventure scene's first objective replaces `data.goal`; both old keys, the top-level `cast`, `locations`, `cultures` and `clock`, and fifteen older adventure keys still compile, deprecated.
- A revelation is an objective that clue rewards point at, and the report's "must revelation" check, `data.gaps` with its report check, and the `adventures.vocabularies` lists `clueKinds` and `revelationKinds` are removed.

## 26.0.3

**Content and notes**

- An adventure note may list its missing facts and conflicts in `data.gaps`, each marked in the body by an anchor of the same id.

**Builds and commands**

- The `adventures` report counts gaps by kind and by section, and warns about a gap with no anchor or a repeated id.

## 26.0.2

**Builds and commands**

- The GitHub release workflow only publishes to npm and creates the GitHub Release. The full test suite runs on Gitea before the release tag exists.

## 26.0.1

**Builds and commands**

- The GitHub release workflow only publishes to npm and creates the GitHub Release. The full test suite runs on Gitea before the release tag exists.

## 26.0.0

**Languages and scripts**

- An exact sound encoding keeps the case of a capital sound that has no capital glyph, in all text and not only in a name span.
- It writes the shared capital marker U+E014B before the sound's ordinary form, one marker for each leading capital letter. Decoding restores the capitals.
- `Aulira`, `Áuldalon` and `Charvana` now round-trip with their capitals.
- A language's encodings no longer check the spelling of a register row tagged `other` or `other:<tongue>`, so a sound the language lacks in such a name raises no finding.
- Rows with every other tag, the language's own tongue and `exonym:<tongue>` included, are checked as before.
- An exact sound encoding can map numerals beyond 0 to 9, listed under `rules.numerals` with one glyph code each.
- A script that counts in sixteens can list `["@", "#", $, "%", ^, "&"]` for ten to fifteen.
- A `#` before digits in a name span stays the ordinal notation, and a `^` at the start of a line stays the indentation row.
- A mapped character outside the list is still refused.
- An exact sound encoding can map punctuation of its own beyond the shared standard, such as a middle dot that ends a verse unit.
- List the characters under `rules.punctuation`, for example `[·]`, and map each to one glyph code. The text keeps the mark where it falls and decodes back to it.
- A character is listed as a numeral or as punctuation, never both.
- A mapped character outside both lists is still refused.

**Content and notes**

- Polities can select the denominations they use from a shared currency definition.
- The documentation has an Adventure Authoring Guide, which sets out one way to design and write an adventure as a scenario note.
- The documentation has an adventure note template, a blank scenario note that follows the guide and that any package can copy.
- Adventure notes accept optional scenario fields, and an opt-in advisory report checks adventure structure and session budgets.
- Chronologies name each visible place beside its event effects.
- Content lint skips Markdown guides without frontmatter.
- Settlement tables leave unknown places as text so builds can finish.
- Located non-seat settlement rows may omit an unrecorded tribute recipient.
- Settlement rows can name their polity's stronghold as a tribute recipient when the seat is a site note.

**Rendering and sites**

- A `.name` span with no `lang`, `font` or `enc` reads the regnal ordinal notation. `[Gar-Au Meqes #6]{.name}` shows as "Gar-Au Meqes VI" on the site, in Foundry and in the book.
- The `#` must follow a space after the name, with digits directly after it and no leading zero.
- Any other `#` stays as written, and `\#6` keeps the characters.
- A name span inside a run that selects a language, face or encoding is left to that run.
- A run inside an untagged name span keeps its own `#` for its encoder.
- Exclude secret disclosure headings from public website contents lists.

**Builds and commands**

- The artwork release proof accepts a release of the `art` repository whose masters have no address, and checks that each master's embedded metadata supplies the indexed credit and AI status.
- A release tag runs the full test suite before it publishes.

**Upgrading**

- The `art.packages` option is removed, and a configuration that still sets it fails to load with an error that names `art.archives`.
- Pin artwork releases under `art.archives` instead.
- A master addressed in another package is refused at the master.
- Every picture ships flat as `icons/<name>` or `images/<name>`, and no picture ships under `images/<package>/`.
- Each master's embedded metadata sets its creator, license and AI status, and the build reads no artwork metadata index.
- `package-build deps fetch` downloads no picture index.
- Encoded output changes wherever authored text capitalizes such a sound: the marker appears before it. The marker draws nothing.
- A capital that follows a lowercase letter inside one sound, such as `sH` read as /ʃ/, is refused. Respell it with the capital at the start of the sound.

## 25.13.36

**Languages and scripts**

- A `doc` note can state `data.core: false` beside its `data.concepts`, and the `package-build core` report leaves that list out while words can still name its ids.

**Content and notes**

- A missing composition source produces a warning while the retained picture remains available.
- Notes compile when an excluded picture has no shipped replacement, with a warning and the unavailable picture omitted.
- Missing calendar references keep dates readable with a warning; ambiguous references select a matching package default or stable first calendar and name the choice.
- Available choices remain in the index when a character creation reference is missing.
- Incompatible culture parents and conflicting inherited appearance fields produce warnings while the content index preserves the note and its other fields.
- Missing currency and coin references produce warnings while the build continues.
- An empty page list reports a warning and leaves the surrounding content in the published output.
- Tables with rows no longer warn about excluded stubs, and builds run fewer comparison queries.
- Event references print `unknown` and warn once if the event is missing or ambiguous, or if it omits the requested field.
- A picture under the image or icon roots takes its credit from its embedded metadata when no sidecar or `provenance.yaml` covers it.
- A `vehicle` note with `hm3.type: container` compiles into an HM3 container Actor with its capacity. A vehicle without an `hm3:` block produces a warning.
- Glossaries report missing language and term references as warnings while keeping their entries in the build.
- A picture with a missing or unreadable font face or missing encoding reports a warning while other pictures remain available.
- Asset staging protects authored image roots and excludes stale recipe pictures when their inputs are unavailable.
- Local Item addresses resolve when their pack uses the default system.
- Missing recipe inputs and masters produce warnings while the remaining content builds.
- Missing settlement references and cross-note inconsistencies produce warnings.
- A missing polity designation in the glossary reports a warning and leaves the polity in published output.
- Calendar weekdays can name the gods ascendant and diminished on each day.

**Rendering and sites**

- A Scene compiled from a map note is filed in the folder named by `packFolder`. Without `packFolder`, the Scene stays at the pack root.
- Missing pages offer a report link derived from package metadata, with an editable draft of the addresses involved. Site configuration controls the message and report link.

**Builds and commands**

- File headers use 2027.
- The release and deploy guide and command reference describe the shared tag-and-checksum release and CDN publish workflow.
- `package-build cache discard <zip name>-<sha256>` removes a named expanded artwork archive from the shared download cache. The next build downloads, verifies, and expands the archive again.
- `package-build website-images --check-environment` checks that `python3`, its `venv` module, and pip work for drawn image recipes. `--check-network` also checks that PyPI is reachable.
- Publish internal CDN pictures and their set through a configured receiver in one verified transaction, with optional removal of stale package files.
- Generated item frontmatter guides use plain punctuation for field descriptions and absent defaults.
- `content check --notes <files...>` answers SQL fences, inline queries and event views for the selected note files.
- Queries read the complete audience corpus, and every note still runs through the index, consistency checks and compile. Check output remains marked as unsuitable for release or deployment.
- API callers select files with `sqlNotes` in a `sqlMode: "skip"` content session.
- Compare internal CDN pictures by content. Use `--prune` with Cloudflare to remove stale objects from the package prefix after verification.

## 25.13.35

A region note may list its named features in `data.features`, and every problem with that list is a warning.

## 25.13.34

**Content and notes**

- A finding that needs another note to decide, such as an unresolved reference or a standing, rank or office rule, is now a warning, so a note you did not change cannot stop a build.

**Builds and commands**

- `package-build content check --calendaria-version <version>` runs the whole content build, pack compile included, without loading the SQL database or answering any query.
- In a check build each SQL fence becomes the line "Table skipped in a check build", each inline SQL expression reads as 0, and event views are left out.
- A check build writes `CHECK-BUILD` into `build/` and the content index directory, and `release` and `deploy <stage>` refuse that output.
- A complete `content build` removes the `CHECK-BUILD` stamp.

## 25.13.33

**Content and notes**

- A `doc` can be a racial guide, `subType: racialguide`, which introduces one people rather than a setting. It names the people's culture in `data.culture`, and it renders as the same kind of journal page as a setting guide.
- A query can tell racial guides from setting guides by `subType`.
- A character creation companion's `data.guide` can name a racial guide as well as a setting guide.
- The opening fields `data.theme`, `data.prologue` and `data.topothesia` stay on setting guides, and a racial guide that states one is an error.

## 25.13.32

**Content and notes**

- A setting guide can state the concept it is told through in `data.theme`.
- A setting guide can describe its opening scene in `data.prologue` and its opening description of the place in `data.topothesia`, so a query can compare how guides open.
- A culture note can state the picture outsiders hold of its people in `data.stereotype`.

## 25.13.31

**Languages and scripts**

- A capital letter in the label of a language-tagged link is accepted, as it is in a language-tagged span.

**Content and notes**

- Breaking: a `data.items` entry needs a `key`, keeps neutral values in `data` and per-system values in `sohl`, `hm3` or `dnd5e`; entry `kind`, `img`, `system` and item-note `data.system` are refused.

## 25.13.30

**Builds and commands**

- A package author sees each artwork archive downloaded once across builds, and `package-build cache prune` clears archives unused for 3 days.
- Builds of one host share a single artwork cache, set by `PACKAGE_BUILD_CACHE_DIR`, and a build or a prune never removes a directory another build is reading.
- A package author finds that the build ships only the icons the package names, each credited with its creator, licence and source.

## 25.13.29

**Content and notes**

- Authors see a warning, not an error, when an item entry's `model` names a skill, mystery or other note that is not an item note.

**Builds and commands**

- A release tag now publishes to npm without running the test suite a third time, because the suite has already passed on the pull request and on the release pull request.

## 25.13.28

**Content and notes**

- Authors of gear notes no longer see a lint or compile error when `data.craft.skill` names a skill that no note declares, or that several dependencies publish; the gear compiles without derived expenses. A single GM-only skill still fails public output.

**Builds and commands**

- Authors see a warning, never a failed build, for a missing, unlabelled or unresolved reference, an unknown word, a failed table query or an unembeddable actor item, and a whole-corpus nightly run reports them.
- A maintainer whose configured exception matches nothing or suppresses nothing now sees a `config.exception-unmatched` or `config.exception-unused` warning naming the entry, and the command still passes.
- A `packFolder` address that matches no folder note files the document at the pack root with one warning naming the address, instead of failing the build.

## 25.13.27

**Languages and scripts**

- Rómandon names in journal links that also contain English text can appear in their own typeface in Song of Heroic Lands.

**Content and notes**

- Shared and system item lists can each name a catalogue Item or build one from a setting note, and a system entry with a matching key replaces the shared entry in place while other system entries append in order.
- Content lint warns when a name in prose, a link label or a name span uses diacritics that differ from its declared spelling, and shows the equivalent map for a non-English name list.
- Content lint warns on a deprecated English name form, and an English pronunciation block accepts only a reading, so a note states its demonym in its name.
- Calendars can begin at year 1 without an earlier era, and a polity can declare a territorial population of zero, after which the check reports any people its listed settlements hold.
- HM3 beings can embed catalog items by model, compiled HM3 items keep their shortcodes, and an HM3 item entry that names a model must not also state a `type`.
- Public indexes, SQL tables and glossary terms withhold cultures inferred through secret relationships or GM-only notes, and SQL note listings omit duplicate documentation journals, which `journals` still holds.
- Scenario notes can list the cultures connected to their stories, so a culture’s page can list its adventures and campaigns.

**Rendering and sites**

- Screen books render their own images, AI artwork included, print books render masters on every build, and `package-build release --no-website-images` skips the website image ZIP and checksum.

**Builds and commands**

- `package-build deps fetch` downloads and verifies every archive under `art.archives`, and the archive reader checks entries with the native CRC-32 and decodes a PNG master only when a published asset needs it.
- Icon shortcodes listed under `art.gameIcons.include` ship for other packages to use, and an icon master whose XMP lacks `dc:creator`, `hl:license` or `hl:ai` is the error `art.icon-provenance-missing`.
- A being can embed an item from a module's catalogue by the module's content package, such as `commons-sohl-skill-awar` for `hl-commons`, and each system's actors get that system's Item pack documents.
- A package reads fonts only from its pinned `fonts` zip, and `package-build manifest` passes the prepared content session to a converter's `flags` function when the package declares `art.archives`.
- A drawn recipe whose `python3` script declares `requirements` renders in a fresh virtual environment of exact `<name>==<version>` wheel pins, and failures report `image-recipe.requirements-invalid`, `image-recipe.environment-failed` or `image-recipe.environment-mismatch`.

**Upgrading**

- `collectFoundryEntries` is removed. Use `indexRecordsFor` or `emitContentIndex` to obtain content index records.

## 25.13.26

**Content and notes**

- Authors can classify a plant, crop, fungus, lichen or regional flora survey as a lore note with the subtype `flora`.

## 25.13.25

**Builds and commands**

- Package authors reading the fonts guides are told to pin the fonts release zip, because the `@heroiclands/fonts` npm package no longer exists.

## 25.13.24

**Content and notes**

- A SoHL affiliation with no `data.icon` draws `systems/sohl/icons/shield.svg`, the shield icon SoHL ships.

**Builds and commands**

- A package that declares an `art.archives` release builds again when the release holds AI masters with no `hl:nonAiAlternative`. Only a master the package publishes needs an alternative: an addressed master or an icon master.
- An AI master that an image recipe names as its source needs no alternative. The recipe's picture takes the master's AI status, and the image profiles decide where it goes.
- An `art.archives` release may hold the Game-Icons collection under `assets/vendor/game-icons/`, and the archive reader accepts it, with its sidecar and manifest, while it still refuses every other non-image member.
- A vendored icon is an icon of the package: `lorc/bolas.svg` is `<contentPackage>-none-icon-lorcbolas`, and a note writes `data.icon: icon-lorcbolas`.
- Only the vendored icons a note or the configuration file names ship. Every icon master under `icons/` still ships.
- A vendored icon is credited to the contributor `license.txt` names for its directory, with `CC-BY-3.0` or `CC0-1.0` as `license.txt` marks it, `ai: false`, and its repository path and SHA-256 as its source.
- A vendored icon is redrawn black on a transparent ground before `packageBuild.assetTransform` themes it, so it ships with the same bytes as the same icon kept under `assets/icons/`.
- A local `assets/icons/<shortcode>` file is replaced by the vendored icon with a warning. Two vendored icons with one shortcode, or a vendored icon and an icon master with one address, are `art.master-address-duplicate`, naming both files.
- New errors: `art.game-icons-license` for a missing or unreadable `license.txt`, `art.game-icon-unsupported` for an icon that cannot be redrawn, and `art.game-icons-outside-archive` for the vendored directory under an `art.masterRoots` root.
- Reading an archive of more than ten members prints no `MaxListenersExceededWarning`: each member is read by positioned reads of one file handle.
- A package that sets `art.gameIcons.ship: all` ships every vendored Game-Icons icon, so its users can pick any icon.

## 25.13.23

**Content and notes**

- `data.icon` and `data.tokenIcon` naming a picture this package and its declared dependencies do not hold are an error at the note, as `data.banner` is.

**Builds and commands**

- An icon master under `icons/` in an `art.archives` release is an icon of the package named by its file name, so `data.icon: icon-anvil` draws `assets/masters/non-ai/icons/anvil.svg` with no local file.
- Such an icon takes its credit, license and AI status from the master's embedded XMP, records the master's path and SHA-256 as its source, and ships like a local icon.
- Icons rendered from masters pass through `packageBuild.assetTransform` in the Foundry stage and the website ZIP, as local icons do.
- Masters of the art repository may sit in grouping directories under `assets/masters/ai/` and `assets/masters/non-ai/`, and an image recipe names them by that path.

## 25.13.22

**Builds and commands**

- An image recipe can set `longEdge` to fix its longer side in pixels in every profile, so a banner recipe renders at 1792 by 768.

## 25.13.21

**Builds and commands**

- A text layer of a composed image recipe can vary each glyph with `jitter`, a seeded draw of size, rotation, ink density and, for brush lettering, position, `blur` and `gain`.
- A text layer can thicken its strokes with `weight`, in design pixels.
- A text layer can be mapped onto a slanted plane with `warp`, a convex four-corner `quad`, instead of placing single-glyph layers by hand.
- A text layer can take carved-letter wear with `chip`: chipped edges, uneven bite and an optional light `lip`.
- A text layer can centre each glyph's ink box in its cell with `centering: ink`, and a horizontal line can set its cells by advance width and spread to a `span`.
- A warp quad outside the recipe's `size` raises the new rule `image-recipe.warp-outside`, and other invalid values in the new keys raise the existing recipe rules.
- A composed image recipe can stamp seals with `seals`: a shape, an intaglio or relief cut, glyphs set in a pinned face, a paste colour, and seeded edge wear.
- A text layer can take an ink `texture`, a seeded grain and mottling of the ink's opacity.
- A seal whose box leaves the recipe's `size` raises the new rule `image-recipe.seal-outside`.
- The Foundry stage, `package-build website-images` and the book build now render every image recipe, each under its own profile.
- A recipe's picture is named `images/<shortcode>.<format>` from its address, and a note names it by that address or path like a committed picture.
- The website ZIP's manifest entry for a recipe-built picture carries a `recipe` object with the recipe's address and master reference.
- A recipe's provenance is derived from its master, its header's `# Rights:` line and `images/provenance.yaml`, and a recipe with no licence raises `image-recipe.provenance-missing`.
- A recipe that needs a font raises a finding at the recipe when no fonts zip is pinned or fetched, and the other recipes still render.
- A package with recipes builds the content session when it stages assets or builds website images, because the recipes' records and encodings come from the session.

## 25.13.20

**Builds and commands**

- Pictures are now made under three image profiles: Foundry (no AI images), website and book (both allow AI images). Each profile states its AI rule, its resolution class and where its output goes.
- A master that does not state whether a machine made it now counts as non-AI. The Foundry package and the CDN now ship such a picture, and it can serve as another master's non-AI alternative. Before, they left it out.
- A `provenance.yaml` record must still state `ai`; a record that leaves it out is still an error.
- A master under `assets/masters/ai/` or `assets/masters/non-ai/` needs no address. The collector names it by its repository path and the SHA-256 of its bytes and returns it in `identified`. Every collected master also gets an `identity` of path and checksum.
- An AI master in that layout names its non-AI alternative in `hl:nonAiAlternative` by repository path. A master elsewhere still needs an address.
- A package can now hold image recipes: YAML or JSON files that say how the build derives one of its images. A composed recipe cuts and resizes a master and sets text from a font and an encoding. A drawn recipe runs a declared script that draws the image. The build renders each recipe once for each image profile, so the Foundry, website and book sets differ in size and in their AI rule.
- Text is set from the faces of the pinned fonts zip. A render with no `fonts` pin, or with a zip that has not been fetched, raises a finding and never uses a font installed on the machine.
- A recipe whose master is an AI image is an error under the Foundry profile, and the finding names the recipe.
- A recipe stops with a finding for an unknown master path, a checksum mismatch, an unknown encoding or a character the face does not draw. Each finding has a rule code under `image-recipe.`.
- `package-build website-images` builds every picture the package has under the website image profile and writes `<package>-website-<version>.zip` with a `.sha256` file. The set allows AI images. Each picture has the bytes the Foundry stage writes, because no separate screen size is defined yet.
- The ZIP is reproducible: members are in path order, every entry has one date, and permissions and compression are fixed. The same pictures give the same SHA-256 on macOS and Linux.
- `package-build release` writes the website ZIP and its checksum beside the release archive in `build/dist`, so the release attaches both. A package with no pictures writes none.
- `package-build cdn publish` publishes the members of that ZIP instead of building its own set from the Foundry selection.

**Upgrading**

- A picture whose `ai` was unstated in an embedded record now ships and is written to the published index as `ai: false`, where it was `null`.
- A polity's `data.unit` is removed, and the `settlement.unit` rule with it. A note that still states `unit` reports an unknown field that points to `data.designation`. The field had no effect on any output, so deleting it needs no replacement.
- `package-build cdn publish` now needs `--zip <file>`, the website ZIP from `website-images` or a release. Its `.sha256` file must sit beside it. Run `package-build website-images` before a publish that does not follow a release.

**Configuration**

- The new `images` entry names the directory of recipes, `images.recipes`, which defaults to `assets/image-recipes`. It also sets the pixel size of each resolution class as `images.sizes.<class>.longEdge`. The defaults are 1152 for `screen` and 2304 for `book`.

**Documentation**

- The new reference page "Image recipes" describes the recipe schema, the executor and its findings.

**Content format**

- A polity states the culture's own term for its kind of polity in `data.designation`. The term is one nonempty text and is not the polity's name. It must be a headword in the polity's `data.glossary` or in the glossary of its `data.culture`, and the glossary entry supplies its language and definition. Otherwise `settlement.designation` reports an error that names the glossary to add it to.

**Content authoring**

- In a span with a `lang` tag, `#` immediately before digits marks an ordinal: `[gar-au meqes #6]{.name lang="khel"}` reads "Gar-Au Meqes the sixth", and a bare number stays a cardinal. The notation is shown as written. It is not read in wikilink labels, in spans with no `lang`, or in code, and a declared form still cannot contain `#`.
- A name span keeps its capitals. The Roman check accepts a capital where the language lists the lowercase letter, and a `#` before digits.

**Encodings**

- Encoding a span into a script writes an ordinal as the script's own ordinal form, a sound-encoding mapping named `#6`, or, where the script has none, as the shared ordinal marker U+E014C before the number. Decoding returns `#6`.
- Encoding a span into a script with no capitals writes the shared capital marker U+E014B before each capital letter. The marker draws nothing, and decoding reads it as "the next letter is a capital". A script with a capital of its own needs no marker. Sentence-initial capitals outside a span carry none.
- A number whose digits the encoding cannot write is reported as `encoding.ordinal-unwritable`, naming the language and the number. A capital that cannot be marked is `encoding.capital-unwritable`.
- Text with neither notation encodes and decodes as before.

## 25.13.19

Character creation reads a guide's availability from its `gm` and `draft` tags only. It no longer reads top-level `gm` and `draft` keys, which the note format does not declare.

**Builds and commands**

- The `fonts` pin takes an optional `mirrors` list of further HTTPS URLs of the same zip. `package-build deps fetch` tries `url` and then each mirror in order, and keeps the first download whose SHA-256 is the pinned one, so a build no longer depends on a single host. When every source fails, the error names each URL and why it failed.
- A package can pin the fonts release zip under `fonts`, by its URL and SHA-256. `package-build deps fetch` downloads and unpacks it once, and sites, books, Foundry modules and `font=` then take their faces from it.
- The fonts are released only as that zip. Replace a `@heroiclands/fonts` devDependency with the pin; a package with no pin still reads an installed copy.

## 25.13.18

**Content and notes**

- Authors can list occupations once per culture and reuse their names and descriptions in character creation notes.
- Players can choose an origin, a household livelihood and a trade, or roll on tables with separate odds for households and adventurers.
- SQL queries can show the choices and roll ranges and list character creation notes separately from setting guides.
- A polity's `data.seat` may now be the shortcode of a row in its own `data.settlements` list as well as a place note, and the row is read first.
- A seat that names neither a row nor a note is still reported, and only a non-null `tributeTo` on the seat row triggers `settlement.seat-tribute`.
- A seat row's population counts once in the polity's total, and a town, city or metropolis seat counts toward the urban share.
- The content index adds `seatRow` to a polity whose seat is a row, readable from `sql` fences, and public output omits it for a secret seat.
- A seat row's location places the polity in the generated currency tables.
- A polity's `data.settlements` rows may state `estates` (a nonnegative whole number), `ruralPop` (a nonnegative number) and `district` (nonempty text). A settlement note may state `estates` and `ruralPop` (`settlement.estates`, `settlement.rural-pop`, `settlement.district`).
- A polity may state `data.settlementMode`, either `full` or `index`, and `data.unit`, nonempty text naming the culture's own term for its unit (`settlement.mode`, `settlement.unit`).
- A `full` polity with settlements now warns when its settlements, their populations and `ruralPop` figures account for under 90 percent or over 110 percent of its territorial population (`settlement.accounted-share`).
- An `index` polity now warns about each row that is not a town, city or metropolis or that has fewer than 10,000 people (`settlement.index-row`).
- An index polity's urban total sums its towns, cities and metropolises, subordinate polities' included, and the rural remainder is the territorial population minus it; neither is stored.
- The complete population policy now counts `ruralPop` for a `full` polity and no longer requires an `index` polity to reach its minimum.
- A culture note may list its measures in `data.units` as `{ term, kind, metric }` entries, and a lore note with the shortcode `commonmeasures` may list the measures every culture shares.
- A region note may list crop yields in `data.yield`, and the lint reports a unit or area term that resolves nowhere or has the wrong kind.
- A yield reads its terms from the culture named by `units`, or from the region's governing culture if `units` is omitted, and for each term that culture lacks it looks only in `commonmeasures`.
- The content index adds `yields` to a region record with each weight-unit crop's `yieldKgPerHa`, readable from `sql` fences, and publishes `data.yield[].units` as a qualified Address.

## 25.13.17

**Content and notes**

- A place note may state `data.location.lat` and `data.location.long`, each a number or null with at most five decimals (`place.location-coordinate`). Latitude runs from -90 to 90 and longitude from above -180 to 180.
- A polity's `data.settlements` rows may state `lat`, `long`, `shortcode` and `tributeTo`. Once any row of a list states one of these keys, every row of that list must state all four (`settlement.row-location-keys`); lists that state none stay valid.
- A row's `shortcode` is lowercase letters and digits and is unique across all rows and all note shortcodes (`settlement.row-shortcode`, `settlement.row-shortcode-duplicate`).
- A row's `tributeTo` is null, the shortcode of another row in the same list, or the shortcode of a settlement note; a row that pays itself or sits in a loop is an error (`settlement.tribute-to`, `settlement.tribute-cycle`).
- A row's `lat` and `long` follow the same range and decimals rule as a place's (`settlement.row-coordinate`).

## 25.13.16

**Content and notes**

- A culture, folk, polity, region or settlement note may state `name.demonym`, the Rómandon word for one of its people.
- A demonym is searched and shown, but never resolves a link or makes a name ambiguous.
- A configured language's names may be a map of `full`, `demonym` and `aliases` instead of a list, so a language can state its own demonym; a list keeps working unchanged.
- The infobox shows a `Demonym` row after `Name`, and an `Other demonyms` row after `Other names` for the demonyms the note's languages state.
- Site search finds a note by its demonyms, and the metadata index carries them as `demonym` and `demonyms`.
- Demonyms, with their regular plural, and a language's map forms are set as Rómandon text in body prose.
- `data.english` is deprecated: the people's demonym is `name.demonym`.
- Linting refuses an empty demonym, or a demonym on a note that does not stand for a people.
- Linting refuses a map with an unknown key, an empty form, or none of `full`, `demonym` and `aliases`.
- A note may leave out `name.full` and print its one configured language's name instead.
- A note naming its subject in several languages prints the name in its own language (`data.lang`, its culture or its parents); an `en` form is never the note's name.
- Pages and their link labels, the site infobox, compendium entries and folders, indexes, tables of contents, search and SQL `name.full` all read that name, and the note's file is never rewritten to hold it.
- A note with neither `name.full` nor a name in its language is an error at `name` (`frontmatter.name-unresolved`).
- `lint` warns when `name.full` only repeats the name in the note's language (`frontmatter.name-full-redundant`), and prints the content index's other warnings with it.
- A language's further names in a map are `aliases`, which may stand without `full`; `name.en` may be a map of `aliases` alone, and `full` or `demonym` under `en` is refused, because the English title is `name.full`.
- A scenario note can list the lore notes that belong to it, such as its handouts, in `data.lore`, and its infobox links them.
- A scenario note can list the gear that belongs to it in `data.items`, and its infobox links it.
- Linting refuses a scenario's `data.lore` entry that names no lore note, and a `data.items` entry that names no gear note.
- A scenario's `data.lore` does not put its entries into a language's `data.scope.lore`; only beings, affiliations and places do.

## 25.13.15

**Content and notes**

- A lore note can be a `handout`: one in-world document an adventure gives the players to read.

## 25.13.14

**Builds and commands**

- PDF asset listings produce valid JSON even when content exceptions are configured.

## 25.13.13

**Content and notes**

- English people names accept an empty reading when no pronunciation is recorded.

## 25.13.12

**Languages and scripts**

- Name endings use their own meanings; mixed-language names and dictionary etymologies use each piece's stated language, defaulting to the row's language or, when unstated, the containing language.

**Content and notes**

- Culture appearance profiles may omit eye color and describe ears, visible gill counts per side, a face without a nose, and additional brow and mouth shapes.
- Calendar profiles omit encoded epochs, and chronology lists place undated events by their links and show reference-calendar dates beside local dates.
- Cohorts ship ordered rosters and an optional leader; members need world import and share items only when specified, while profiles without scalp hair may omit its color.
- Malformed culture, affiliation, family, tongue and glossary references are invalid; references to undeclared packages are unresolved, and charset exceptions apply to their selected notes.
- Actor diagnostics identify dropped local items and their first unwaived cause; waived errors stay hidden and incomplete output remains rejected.
- Gear crafting, armor details and listing categories are shared across systems, and prices use the setting's unit without an assumed coin symbol.
- Language registers link events to their owning notes, and settlement tables display plain-text holders without marking them as names.
- Skill specializations name their parent once, and compiled skills retain that relationship.
- Set names that are common English words in Rómandon only when the page links their note or the author marks the name.

**Rendering and sites**

- Regions and settlements accept English people names with readings, adjectives, plurals and land names; declared English forms use the body face and explicit plurals override regular ones.
- Explicit names use the Rómandon face unless marked `lang=en`; authored sections align with generated sections, and one-day routes use the singular.

**Upgrading**

- Move English people names from `data.demonym` to `data.english`; the old field is rejected on culture, folk, polity, region and settlement notes.
- Move crafting inputs to `data.craft`, armor details to `data`, and listing categories to `data.category`; update grouped lists and tables accordingly.
- Rename `data.parentSkill` to `data.parent`, omit it for root skills, and remove authored `sohl.system.parentSkillCode`, including empty values; the build derives it.

## 25.13.11

**Content and notes**

- Notes display their dated events in order, with their dates, descriptions and places.

## 25.13.10

**Content and notes**

- A being can state its station among the Vedyari as `data.tarona`, one of `Outcaste`, `Bonded`, `Karmija`, `Danhija`, `Sentija`, `Ritrija`, `Patuta`, `Lordly` or `Royal`, and the content index keeps it for page queries.
- Lint reports any other `data.tarona` value, a lowercase spelling included, as `data-key.allowed` at the value.

## 25.13.9

**Languages and scripts**

- A logographic or glyph-selection encoding note can state `rules.verse-marks` with a `stanza` glyph code, a `canto` glyph code or both, and verse draws that glyph before each stanza or canto end, where it reads back as that boundary.
- A canto end draws only its glyph; a prose `***` line, a stanza end beside a canto end, or an end repeated with no text between writes the bare control, and a glyph in prose stays ordinary.
- A glyph code that is unknown, whitespace, a combining mark, ignorable or a structural control, or an empty block, is refused at the offending key, and the block on a sound or `zxx` encoding at `rules.verse-marks`.

**Content and notes**

- An image with an empty address, `![Map]()`, is reported once, as `link.pathname-empty`, so one exception waives it.
- A currency note defines its coins once, each with a name, a par against the reference coin, comments, and a symbol and plain-keyboard marker where it has a written mark; its page lists them.
- A polity names the currencies it uses, here or in a dependency, with its own par where its coin's worth differs and a two-capital-letter code, or says it uses no coin.
- A polity may leave its currency out unless the package sets `requirePolityCurrency`, which requires every polity to state one. A polity's page shows its currencies, each coin's symbol and par, and its code.
- A reference note can request a table of every polity's currencies, grouped by currency and sorted by region. A public page leaves out GM-tagged currency notes; a public note's table leaves out GM-tagged polities, places and currency notes.
- Lint reports a bad par, symbol, marker or code, a coin named twice, an unknown currency, a par for a coin the currency lacks, an empty `none`, and currencies on a non-polity.
- Weapon gear takes a `weaponCategory` from the closed list `WEAPON_CATEGORIES`, refusing any other value at its authored line in the frontmatter check and the compile; every compiled weapon carries it, as `null` where the note states none.
- A weapon that states a category is listed under it, because the content index and the weapon's page carry it as its `kbcat`, which a written `kbcat` must match; a category outside the closed list gives no `kbcat`.
- Skills take `combatManeuvers`, refused at the first key that departs from the maneuver shape, and every compiled skill carries it, `[]` where unstated; `sohl/combat-maneuver-shape` exports `combatManeuverFindings` and the `sohl` entry exports `IMPACT_ASPECTS`.
- An item field declaring `kbcat: true` gives its type's knowledgebase category, so a consumer's registry can derive one the same way; a second such field on one type is refused at its `kbcat` key, under `config.builder-field`.

**Builds and commands**

- A documentation page with an accented letter in its title, such as "Rómandon text in body prose", builds into the PDF manual without a missing-character warning.

**Upgrading**

- A setting that adds its own `combatManeuvers` field to the stock skill fields drops it, since the stock skill fields declare it and a second declaration checks and emits the field twice.

## 25.13.8

**Languages and scripts**

- A register name finds its note whatever its case, so a name written in lowercase for a one-case script links to the note that spells it with capitals in the Notes column.
- Notes whose names differ only by case share one set of Addresses under a register name.

## 25.13.7

**Content and notes**

- Appearance-feature diagnostics, the link audit summary and portrait prompts use American spelling for color, behavior, labeled and gray, with the reference docs matching.

**Rendering and sites**

- Names and tongue words in body text are set in Andika on the site, in Foundry journals and in books once `@heroiclands/fonts` is installed.
- The face matches the text's letter height by its size factor and never raises its line; bold and italic keep their weight and slant.
- The site and Foundry module ship the face's files and licence only when notes have Rómandon text; books find it in the fonts package.
- A `romandon.face` other than Andika is refused, with a finding, unless the installed fonts package registers it as a text face.

## 25.13.6

**Languages and scripts**

- A language note's `data.register` row takes four more kinds: `body`, `deity`, `people` and `work`, beside `byname`, `given` and `place`.
- `body` names an order, polity or lineage; `deity` a deity or spirit; `people` a people, tongue or script; `work` a book, song or code.
- A register row of any other kind is refused at its value, and the message names the seven kinds.
- An element's `kind` and a naming draw's kinds take only `byname`, `given` and `place`, and refuse the four register-only kinds.

**Content and notes**

- Note, item and asset field descriptions, infobox labels, rule descriptions and diagnostic messages use American spelling, so generated reference pages and findings print no British forms.
- A polity needs a territorial population only when it has a seat, governs a settlement or has subordinate polities: a null seat alone needs none, settlement inputs give a subordinate polity that holds no land and states no total no share and refuse a cell binding for it, and a polity with no seat key that a settlement note names as its government now needs a total.

## 25.13.5

**Languages and scripts**

- A sense-selected word with no `native` or `built` writing is written by the encoding's rows, so homographs the rows already spell need no `native`.

**Content and notes**

- The English word for a people is declared in `data.english`, and the people's own word through its name forms and the language register; the documentation tells a note to leave `data.demonym` out.

**Rendering and sites**

- Names and words of a package's tongues in body text carry the `rmn` class on the site and in journals, and `book-romandon` in the book.
- An unmarked name span, a name or span in a configured language and an italic lexicon citation carry the class.
- Declared names in prose carry the class where written with a capital; a possessive `'s` stays outside.
- English words declared in `data.english` never carry the class, also inside a name span or a link.
- Verse, code, URLs, email addresses, Foundry enrichers, image text, script runs and IPA never carry the class.
- A new `romandon` configuration section, checked at load, states the face, Andika by default, and its sizes; no target applies them.

**Builds and commands**

- Diagnostic lines end with their rule code from the rule reference; runs print suppression counts, and auditing runs fail on unmatched or unused exceptions.

**Upgrading**

- A `packageBuild` key `settlementExemptions`, `documentationExemptions`, `lang.retained` or `lang.allow` fails to load; move each entry into the top-level `exceptions` list.
- Each old entry becomes one exception per rule it waives; a `prefix` becomes an address ending in `*`, and a literal becomes the address itself.
- An address selects notes such as `place-*rgn`, or an npm script, file path, localization key or template text for those checks.
- A `guards` section declares an outside check's rules; the check calls `createExceptionGuard` to honor and audit their exceptions.
- `locatedFinding` takes a required `rule` argument before `severity`.

## 25.13.4

**Content and notes**

- A culture, folk or polity note can declare the English name of its people under `data.english`: the demonym and its reading, with an optional adjective, plural and land.
- `data.english` stands beside `data.demonym`, which keeps the setting's own spelling and is not checked.
- An English name holding an accent, a digit, a symbol or any character other than a letter, space, hyphen or apostrophe is reported at that character.
- An English name that does not begin with a capital letter is reported at its first character; the reading is held to the same letters but may begin in lowercase.
- An empty form, or a key the block does not take, is reported at that key.
- The infobox shows each part of the English name in a row labelled as English, such as English demonym and English reading.
- Accounts retain an event’s role without repeating the event in Events.
- Offices can name the rank level that holds them, and an unknown level is reported at the office.
- Place chronologies show world events that reached the place.
- Authors can keep a home, settlement location, or skill reference private while retaining it for the game master.
- HM3 actor items can use a model reference to select the item they embed.

**Rendering and sites**

- Site pages show proper names with an initial capital and omit names that repeat the page title.
- Page titles, descriptions and headings use consistent apostrophes.
- Generated site sections appear below the page title at the same level as other main sections.

## 25.13.3

**Languages and scripts**

- Sound encodings can use shared invisible sound codes when a font does not draw a sound.
- Encoding documents can name the script they write.
- Script text uses its font's line spacing so stacked marks have room between lines.

**Content and notes**

- Eye and hair colors accept gray.
- Generated character portraits and mystical item icons resolve in game.
- GM population figures and hidden seats or governments appear as secret sections in ordinary journal packs.
- Places can list sites, including sites without their own notes, in a generated table.

**Rendering and sites**

- The build reports an error when a figure picture's site, Foundry or book image does not keep its original's proportions.
- A book can include a separate companion containing its Game Master notes.

**Builds and commands**

- Artwork archives can include a picture catalog.

**Upgrading**

- Every picture and icon declares its subject in its provenance; the `other` subject also requires a short description.

**Miscellaneous**

- Packages can include non-AI pictures licensed under CC-BY-SA-3.0.

## 25.13.2

**Content and notes**

- Publish GM notes on the website with a spoiler banner and in the dependency index.
- Compile GM notes into ordinary Foundry packs with GM-only ownership.
- Use ordinary links to GM notes and keep secret markup out of those notes.

**Builds and commands**

- A content build spends less time on SQL tables and on the chronologies of places, with the same output.

## 25.13.1

**Builds and commands**

- A content build whose places carry events spends far less time preparing their chronologies, with the same output.
- A table whose query plainly reads no `notes` runs once rather than twice when the content holds stubs.

## 25.13.0

**Languages and scripts**

- Authors can select a word's declared sense when a spelling has several native writings.

**Content and notes**

- GM-only notes and their documentation stay out of public metadata, including the index other packages use for references.
- Authors can keep a place's government and an affiliation's seat private while preserving the actual relationships in GM journals and Items.
- References from other packages to GM-only notes fail because their private identities are absent from the public dependency index.
- Public references to GM-only notes fail validation; authors must use a supported secret declaration, remove the reference, or mark its source GM-only.
- Craft skills can supply daily rates that fill missing gear crafting costs and times.
- Gear with a producer skill fails to build when that skill is missing, ambiguous or unavailable to its output audience, even if costs and times are supplied.
- Distinct settlements with the same name retain their entries and populations when their polities and enclosing places differ.

**Builds and commands**

- Build Info manuals from your package's command documentation and include them in sites and release downloads.
- The installed package's Info manual is at `build/info` instead of `info`; update `INFOPATH` entries that name the old location.
- Check that public scripts and runnable programs have command documentation or a reasoned exemption.

**Miscellaneous**

- Gear from setting packages carries validated crafting expenses and skills for repair, preserving unknown expenses as unset.

## 25.12.2

**Builds and commands**

- SQL timing reports identify slow queries and database loading during content builds.
- Enable the report with `--sql-timings` or `PACKAGE_BUILD_SQL_TIMINGS=1`, and write it to a file under `build/` with `--sql-timings-file`.

**Miscellaneous**

- Command help explains encoding selection, preview date syntax, and environment settings.

## 25.12.1

**Languages and scripts**

- An encoding note takes `rules.word-spaces`, `space` by default or `none` for a script whose signs sit side by side.
- With `none`, a space, tab or line break between Roman words writes nothing.
- With `none`, decoding puts a space after each word and around marks, as in a spaced script.
- A note with `word-spaces: none` that states `word-separators` is refused.

**Rendering and sites**

- `package-build site build` converts a package's Texinfo manuals to HTML under `texi/` in the site, reading the `texinfo` folder or the one `site.texinfo` names.
- The site carries a Texinfo stylesheet that follows the reader's light or dark preference and fits a phone; a package replaces it with a `texinfo.css` in its Texinfo folder.
- A package with Texinfo files and no `texi2any` on `PATH` fails the site build with an error that names the tool.

**Builds and commands**

- Setting `PACKAGE_BUILD_FORGE_URL` makes `package-build deps fetch` read dependency releases from that Gitea forge, and unset or empty it reads from GitHub as before.
- A host that does not answer as a Gitea forge, and any GitHub-looking host other than `github.com`, is refused with an error naming the variable.
- `PACKAGE_BUILD_FORGE_TOKEN` supplies the token for a Gitea forge, separate from `PACKAGE_BUILD_FORGE_TOKEN_FILE`, which stays the token of a private build mirror.
- A dependency whose index is already fetched for its pinned version makes no network request, so a build reaches the GitHub rate limit far less often.
- A rate-limit error names the forge and the token variable to set, and `package-build deps --help` lists the variables.
- The package ships its manual in Info format: read it with
  `info -f node_modules/@heroiclands/package-build/info/package-build.info`, or
  put the package's `info` directory on `INFOPATH` and run `info package-build`.

## 25.12.0

**Verse**

- Verse in a vertical-column script is set in columns read from the right on the site, in Foundry journals and in the book. Lines, indents, stanza labels and paired versions are kept; Roman text and English stay in lines.
- A verse line longer than 40 characters continues in the next column, and an editorial gap (`lang=zxx`) is one empty cell. A verse div that writes the class `verse-vertical` is refused with a finding at the class.

**Content and notes**

- Events in the same year that state no day are listed in the order their `follows` links give, and in address order where no link orders them. An event query can order by `whenSort, whenOrder, address` for the same order.
- A date in a month with no name prints as `day 120 of 709 AF` or `month 4 of 709 AF`, keeping the clock and `~` mark. A day in no calendar prints as `day 120 of 709`.
- A calendar can set `formats.display`, such as `D MMMM Y GGG`, so a date reads `29 Brazemandi 709 AF`, not `04/29/709 AF`. It applies to the infobox, `dateformat`, event views and the index.
- A `display` format that needs Calendaria runtime data is reported at `data.formats.display`. `package-build dateto` reports that a date cannot be expressed when `std` names a month that has no name.
- A being's `data.affiliations` entry can state `secret: true`, and only the GM sees that membership. The infobox, office-holder list, glossary citations, public index, SQL tables and public compendium leave it out.
- A being cannot name its secret society in `data.socialTies`, in `data.seeAlso` or in a link outside a secret block, and a society's `holders` list cannot name a being whose membership is secret.

**Rendering and sites**

- A polity page lists each settlement once. The Settlement index holds only the settlements the Settlements table does not list, and a polity with none has no Settlement index.
- A settlement's Holder field shows the holder's name, linked to its page on the website, in the book and in Foundry journals, instead of the shortcode. A holder written as a plain name is shown as written.

**Builds and commands**

- A package can pin the published index of a picture package and use its pictures by their own addresses. Fetching dependencies downloads each pinned index and refuses one that does not match its checksum.
- Pictures from a pinned package ship under `images/<package>/` and `icons/<package>/`, so names never collide. A picture whose creator, license, AI status or size differs from its pin stops the build. An art archive with `<name>-metadata.jsonl` at its root is accepted.
- `package-build docs` and `content-index` refuse the inert `--seed` as an unknown argument. `release --no-pdf` skips the content-tree book. An empty `FOUNDRYVTT_<STAGE>_PORT` in `.env.local` falls back to the SFTP port instead of dialing port 0.
- The command pages state every exit status, every environment variable the commands read (warning that `FOUNDRYVTT_<STAGE>_PORT` is both an SSH port and a container host port), the `fast` and `sweep` flags, and what `settlement --help` requires.

**Miscellaneous**

- The documentation lists the Settlements and Settlement index sections a polity receives, names the four alert markers (`[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`), and states current rules in the calendar, vehicle and settlement guides. The documentation text is licensed CC-BY-SA-4.0.

## 25.11.2

**Builds and commands**

- A package whose notes need more than 2 GB for SQL queries can raise the limit with `sql.memoryLimit`, and a malformed value is reported with its file, line and column.

**Content**

- A being can declare `hair_style: tied_back` or `hair_style: pinned_up`, for hair drawn back and tied, or pinned or dressed high.

**Settlement calibration**

- A calibration trial can give a culture a household size of its own, so a culture whose note declares none can be run from the trial file alone.
- The result states for each culture whether the household size came from the note or from the trial, and a malformed or repeated trial size is reported as a missing input.

**Vehicles**

- Vehicle movement rows can carry a label, such as sail or oar, and the number of oarsmen who row them.
- A blank movement label, or an oarsman count that is not a whole number, is reported at its line.

## 25.11.1

**Builds and commands**

- Downloads and other outbound requests now identify the repository and its version in their `User-Agent`.
- New optional configuration `userAgentUrl`, `userAgentEmail` and `userAgentEmailHosts` (or the `PACKAGE_BUILD_USER_AGENT_URL`, `PACKAGE_BUILD_USER_AGENT_EMAIL` and `PACKAGE_BUILD_USER_AGENT_EMAIL_HOSTS` variables) add a contact; the email goes only to the listed hosts.

## 25.11.0

**Content and notes**

- Culture profiles with facial-hair weights list the eligible genders; generated characters outside the list omit facial hair.
- Public outputs use apparent population figures; private entries retain actual counts.

**Upgrading**

- Add `facial_hair_genders` beside every `facial_hair` map in a culture profile.
- Use `{actual: value}` maps for `population`, `territorial_population`, and settlement-row counts; use `{actual: null}` for unknown values, and `.apparent` in public queries.
- Omitted `apparent` uses `actual`; Foundry builds with differing figures require compiled, system-neutral private JournalEntry packs (eligible private default, otherwise sole eligible pack); site/index builds don't.
- In a source checkout with dependencies installed, run `node scripts/convert-population-actual.mjs --preview /path/to/content`, then use `--write` to convert declarations; use `--help` for details.
- Unanchored dynamic private pages, private-only SQL-generated pages and their continuations may receive new IDs; update GM links, while literal and public-generated anchors retain stable IDs.
- Public anchors with differing generated destinations are refused; use matching targets and the compile corpus's link index instead of raw private generated tables.

## 25.10.0

**Languages and scripts**

- Shared spellings keep every word-class meaning in dictionaries, glossaries and inherited vocabulary, link to every entry, and flag differing native spellings.
- Language notes can publish writing examples and sample passages, while script encodings preserve vowel quality and stress when writing stressed short vowels.

**Content and notes**

- Settlement records support households and primary livelihoods, optional locations, holders and descriptions, and lineage governments for populated places; cultures can state average household size.
- Pass creator credits as lists of text, even for one creator; asset indexes return them in recorded order, and sidecar attribution must be text or the build fails.
- Correct unsupported creator XML in artwork masters when the build reports it.

**Builds and commands**

- Preview rural settlements from a pinned map and save checked settlement rows to the chosen polity.
- Replace `art.lock` and `package-build art` with HTTPS archive URLs and SHA-256 digests in `art.archives`; screen and print books use original artwork with downloads verified and shared across projects.
- Update copied opaque artwork paths from `.webp` to `.jpg` in Foundry documents; transparent artwork remains WebP and vectors remain SVG.
- Use `package-build --version` without a project configuration.

**Upgrading**

- Pin dependencies to GitHub releases that publish the content index as an asset with an available SHA-256 digest.

## 25.9.0

**Content and notes**

- Artwork builds require an eligible non-AI alternative for each AI master. Foundry uses the alternative; websites and books keep the original, and public indexes record the alternative without private generation details.
- Image metadata that only mentions AI in its text is not treated as an AI declaration; malformed or duplicated `hl:ai` declarations are refused. An explicit AI status is preserved when its source type is unknown.
- Editing artwork metadata preserves every credited creator and rights statement, licenses and eligible editor properties across equivalent XML namespace prefixes.
- References to dependency stubs pass address checks when the target exists.
- Item model images written as short Addresses resolve to their assets when inherited by items.
- Item models need no repeated type when the system can determine it, including weapon gear. A valid system-block type selects the note's Item and carried-copy type; invalid types produce a finding.
- Single-settlement polities can exempt their urban share while retaining population ceilings and other settlement checks.
- Vehicle notes describe travel probabilities; `package-build vehicle prompt` generates picture prompts from their features and cargo. They compile into Actors with overridable cargo, occupant and movement defaults, and use a wagon icon when artwork is absent.
- Being Actors use authored movement profiles unless their system data supplies its own.
- Occupant references to missing beings or beings outside declared dependencies produce findings.

**Upgrading**

- Vehicle occupant quantities require a SoHL release with native vehicle occupant quantity support.
- Assign and embed missing alternatives for existing artwork before lint or any build can pass.
- If other packages use your item models, regenerate your content index and publish a new release to include corrected item image Addresses.
- Record unknown settlement populations as `null` and abandoned settlements as zero. Missing populations produce a warning.

## 25.8.3

**Content and notes**

- References to stubs in declared dependencies retain their note identity.
- Indexing bundles works when the consumer configuration is supplied from another directory.

**Builds and commands**

- Artwork descriptions can mention composition without producing a malformed metadata error.
- Artwork errors no longer report misleading line and column numbers when their location is unknown.
- Culture and item helpers can be imported directly without an initialization error.

## 25.8.2

**Content and notes**

- Keep addressed image layers private while recording their composition inside the finished image.
- Settlement population checks now default to territorial and urban ceilings, allowing unlisted villages.
- Complete inventories retain the five percent tolerance by selecting `mode: complete`.
- Stale settlement exemptions point to their selectors in YAML configuration.

**Builds and commands**

- Pin and explicitly fetch verified public artwork for offline builds, with a clear fetch instruction when its cache is missing or damaged.
- Restore a pinned private Git LFS revision, reuse verified sources offline, and check that public images reproduce exactly without changing the lock or authored inputs.
- Clear a damaged fetched source cache with the clean command while protecting configured master and component roots.
- Keep content editing available when pinned artwork disagrees with current notes, and preserve published output until matching artwork is ready.

## 25.8.1

**Content and notes**

- Settlement tables can be adopted in stages using reasoned exceptions for individual notes or address prefixes.

## 25.8.0

**Languages and scripts**

- Language notes select guide sounds and written shapes with located findings; encodings preserve stress, tone and boundaries, logographic signs can return every reading, and `y` counts as a consonant.

**Verse**

- Verse metre follows Pronouncing Thalorna for syllables, stress, tone and compound boundaries, with spelling findings on the verse line.

**Content and notes**

- Beings and cultures list named or modeled `data.items`; item notes require a `kind`, models come from their package or required modules rather than systems, and duplicate keys are findings.
- Item kinds include `elixir`, `potion` and `simples`; being items compile into supported game systems with same-key overrides, and `package-build items coverage` reports missing system blocks.
- Polities list settlements in `data.settlements`, with recursive tables, territorial population and single-superior checks, typed addresses and completeness exceptions; regions cannot list settlements.
- Settlements require short `data.notes`; populated settlements also need a type, polity government and named `data.market`, while populations use at most two significant digits.
- A being's appearance accepts new hair and face words, culture profiles can weight them, and gray appearance labels use American spelling.
- Private `art.masterRoots` supply images by identity, with licensing, subject provenance and public derivative checks; master writes preserve other tools' properties, and generated images remain available through CDN plans.

**Rendering and sites**

- Screen `guide.pdf` and print `guide-print.pdf` render artwork from masters at 150 DPI and JPEG quality 76 or 300 DPI and quality 82, respectively.
- Related pages omit secret links, the site header shows the dragon mark, infobox punctuation stays intact, and nested definition-list names render.

**Builds and commands**

- Builds reuse unchanged note and image rendering, keep public image metadata current, and warn when a private master replaces a public asset at the same address.
- Dependency fetching follows required modules transitively, supports configured mirrors, and retries transient manifest, archive and content-index download failures.
- `package-build npc new` draws culture and occupation items by seed and chance, prefers occupation entries for matching keys, and picks up model changes without overwriting per-entry choices.
- `package-build npc prompt` uses appearance, items and `data.portraitSettings`; `data.portrait.prompt` records the text, stored channels are checked for staleness, and excluded illustration and full-body directions are refused.
- TypeScript accepts documented `stats` configuration without derived fields, and public SVG derivatives refuse resource URLs containing usernames or passwords.

## 25.7.1

**Languages and scripts**

- Known words and their composed writings convert into logographic scripts without an unsupported Roman-letter error.
- Browser converters build for languages whose endings include an unwritten form.
- Explicit IPA pronunciations keep their phonetic letters and marks, with a supplied typeface on the site, in Foundry and in books.
- Roman short vowels can carry an acute above their grave mark, as in _bòtò́n_, without a charset warning or phonetic markup. The four short vowels and their uppercase forms keep ordinary text styling; unrelated combining marks retain their warnings.
- Browser converters can flag unknown Roman words before a script erases spelling distinctions, and explicitly report when vocabulary checking is unavailable.

**Content and notes**

- Officeholders may hold a body's declared post by appointment without a ladder rank; profiles say “by appointment” and membership items carry no invented level.
- Seatless affiliations may list the places where they are active, shown as linked names under “Active in”; bodies with headquarters omit the range.

**Rendering and sites**

- Page-not-found recovery links to Heroic Lands pages follow the selected public or internal site address.

## 25.7.0

**Rendering and sites**

- Preview a saved note with its website body, theme styles and findings, without building the whole site; unchanged inputs are cached for later previews.
- Content indexing and builds that use it are faster on large content trees.
- Root sites can generate matching menus and published navigation for the selected address, validating canonical roster data before replacing previous output.

**Builds and commands**

- An explicit root selects matching website and image addresses; without it, configured image hosts stay in use.
- CDN publication defaults to internal atlas storage; choose `--dest cloudflare` for the public bucket.

**Upgrading**

- Pass `--root heroiclands.org` to public builds; website builds now default to `internal.heroiclands.org`.

## 25.6.3

**Rendering and sites**

- Build a preview at another address with `site build --base-url` and serve its images from another asset root with `--assets`. Pages, links, script fonts and search use the preview prefix, while the package's authored configuration stays unchanged.

## 25.6.2

**Languages and scripts**

- Encoding documents can choose a mapping according to the letter before it, as well as the following letter and word position.

## 25.6.1

**Languages and scripts**

- Scripts that allow diaeresis can read back the marks in split vowel groups when their writing keeps joined and separate vowels distinct.
- Language notes and spelling guides can declare pronunciation marks for rising or falling pitch with `kind: tone`.

## 25.6.0

**Changes to act on**

- Note queries and a language note's `scope` select notes by property, tag or address; a query that reads `file.path`, `file.folder` or `file.name`, or a scope that lists `paths`, is an error at its position.
- A scenario no longer takes `data.status`, and a note that still writes it fails the build; mark an unfinished scenario with the `draft` tag instead.
- A region's settlement table comes from its frontmatter on the website, in Foundry and in books, and a table still written in the body must move there. It needs no holding-model tag, and shows a Held by column only where a row names its holder by address.

**New**

- Places can be districts, such as a city's quarter or a kingdom's shire, standing within a settlement or a region and falling under its government unless they name their own.
- Places can be routes, such as a road, a pass or a sea lane, with the journeys along them.
- An affiliation's page lists who holds each of its offices, drawn from the living beings that name the office, and the content index carries the same list.
- A being can hold several posts in one body by listing them under `office`.
- Gear can be marked `unique: true` for a one-of-a-kind item; such an item's note must link a place or a being.
- A language or spelling guide can declare a written mark of kind `quality`, for a mark that changes which vowel is said rather than how long it is held.
- A quotation typed with `<<` and `>>` draws no raw-HTML warning.

## 25.5.5

**Languages and scripts**

- Ch'alish P'ilam Ceremonial text passes character checks and is recognized as native script alongside Common.
- Core vocabulary reports name the languages left unmeasured, including when no language opts into coverage.
- Generated NPC names capitalize their name words for English prose while keeping connecting words as written.
- Distinct source names keep their authored spelling under the culture's language code, except when the selected pattern draws English words.
- The language reference explains that Roman inventories list language additions and refuse shared punctuation and whitespace in the list.
- A language can supply one list of given names for everyone; NPC generation draws from it for every gender.

**Verse**

- Metre checks allow multi-syllable function words to go unstressed, so lines can scan without placing a beat on every particle or pronoun.
- Verse inside blockquotes and nested lists keeps its line breaks, stanza boundaries and indentation, with findings located at the authored text.
- Verse metre checks count a linked name's visible words without adding beats from its address.

**Rendering and sites**

- A book can break the page at a chosen point with `--- {.page-break}`.
- Website previews start immediately, keep the last successful pages available during rebuilds, and report progress while building pages and search.

## 25.5.4

**Builds and commands**

- Content builds use less memory when preparing, checking and compiling notes.

## 25.5.3

**Verse**

- Every `--- {.canto}` break draws a short centred rule on the site, in Foundry journals and in the book, whether or not it carries a title.
- Decoded verse ends each canto mark with a line break, so the decoded text can be encoded again without the next word running into the mark.
- Metre checks count only the verse itself, skipping speaker labels and stage directions.
- Metre checks read a word's inherited word class, and accept every beat count a word with several senses can take.
- A stanza ending in a footnote reference keeps its stanza mark in the native script, and the reference stays on the roman reading.
- A line holding only spaces ends a verse stanza, just as an empty line does.

## 25.5.2

**Languages and scripts**

- A sentence that runs across several spans and links in one language is checked as one sentence, so the period that ends it is not reported as opening the next.

## 25.5.1

**Builds and commands**

- `package-build markdown` checks a repository of any size, rather than crashing on large ones.

## 25.5.0

**Languages and scripts**

- A `.`, `?`, `‼` or `!` placed at the start of a sentence in invented-language roman is reported at that mark.

**Verse**

- A `--- {.canto}` break keeps the stanza break before it and decodes back without adding an extra line ending.
- Inline `[…]{.verse}` keeps repeated and trailing `//` stanza marks alongside its `/` line marks and footnotes, including in files with CRLF line endings.
- A literal `\/` in verse stays inside its line and decodes with its backslash intact.
- A link inside verse is written in the link label's own language, not the verse's.
- A verse line that looks like a footnote definition or a code fence stays ordinary verse text instead of raising a footnote error or swallowing what follows.
- A scroll placed after verse renders and reports its own findings correctly, whichever line endings the file uses.
- A nested shorthand verse div takes the language of the verse around it and shows no stray attribute text on the page.
- Verse findings inside lists and block quotes point to the verse's opening mark, and leave out the column when the position is unknown.
- `package-build format` keeps block quotes that contain verse, aligns tables that quote verse, and gives each document one consistent line ending.
- `package-build markdown` leaves verse untouched while still checking and fixing the prose around it.
- The authoring guide describes verse scansion and the warnings for names as the build applies them.

**Upgrading**

- Move any `.`, `?`, `‼` or `!` that opens a sentence in invented-language roman to the end of that sentence.

## 25.4.0

**Verse**

- Verse is written as a `.verse` div, or quoted inside prose as a `[…]{.verse}` span. An encoded div sets script beside Roman; an encoded quotation flows in the prose as script only.
- A canto break can carry a heading and an anchor.
- The formatter leaves verse untouched.
- Footnotes in an encoded work appear in its Roman column only, with one number and one definition each.
- A footnote inside any encoded passage appears after its script text, in the ordinary font.

**Upgrading**

- Rewrite each ```` ```verse ```` fence as `::: {.verse …}` (or `:::verse {…}`) with the same attributes, closed by `:::`. A verse fence is an error.
- Replace each typed `***` with `--- {.canto}` on its own line after a blank line, with a stanza on both sides. A typed `***` is an error.

## 25.3.0

**Verse**

- Versions of a work share automatic stanza labels and a check that their stanza shapes agree. An encoded original is written once and appears as aligned script and Roman text. Directions and speaker labels carry plain presentation hooks.

**Upgrading**

- Verse fences join source newlines: add `/` at intended line endings. Blank lines or `//` end stanzas, and standalone `***` ends a canto.
- Remove `numstep=` and `cols=` from verse fences and remove column prefixes. Write each original once with its fence-level `lang=` and `enc=`; update the package and convert its content together.

## 25.2.1

**Rendering and sites**

- Preview tables display linked names cleanly and keep their following columns aligned.
- Foundry journal page names show the readable text of headings containing names, links or emphasis.

## 25.2.0

**Content and notes**

- A note lists its other names under the code of their language, beside the English `full`: `name: {full: Johnathan Lewis, en: [John], vyla: [juan juis]}`.
- A note states its language as `data.lang`, a code `languages:` declares or `en`; a note that states none takes its culture's, then its parents', then `en`.
- A culture that states no language, and inherits none from a parent culture, is an error wherever a note names it.
- Names match whatever their case, so `[arden vale]{.name}` names the note _Arden Vale_.
- A `.name` span can carry `ref=` to tie each spelling of a person, place or thing to its note without linking it: `[Tom]{.name ref=being-tomr}`.
- A `ref` may be a page-local key such as `ref="#jane"` for a subject with no note, and a `ref` that matches no note is an error.

**Rendering and sites**

- The first use of each name in a page is bold on the website, in Foundry journals and in the book, and its later uses are plain text.
- Every spelling tied by one `ref`, every link to one note and every case of one label count as one name.
- A wikilink counts as a name when it carries `.name`, such as `[[place-harbor|the harbor]]{.name}`; names in headings, tables, captions and other-language runs take no bold.

**Builds and commands**

- `changelog check` now refuses a changeset that is not labelled blocks of bullets: a lead paragraph, an unlabelled bullet, prose between blocks and a label that is not declared are errors.
- A label must be in `labels` or be `Miscellaneous`, which every repository has and never declares; with no list declared, only `Miscellaneous` is accepted.
- `changelog check --release` holds a Version Packages section to the same shape.
- `changelog group` removes the `### … Changes` headings, merges blocks that share a label, orders them as `labels` declares and lists `Miscellaneous` last.

**Upgrading**

- Declare `labels` in the changelog options of `.changeset/config.json`, and rewrite pending changesets as labelled blocks of bullets before upgrading.
- Move each `aliases` entry under its language's code, or `en`, and write `data.lang: <code>` in place of `data.language: skill-…`; both old keys are refused.

## 25.1.3

**Spelling checks**

- A language written in a script made only of glyph codes no longer fails the spelling check on its roman words and names.
- English names a language uses, such as bynames, go under `data.names.en`, are never checked against the language's encoding, and a name pattern reaches them as `{en.epithet}`.

## 25.1.2

**Build speed**

- Content builds and content lint run several times faster on large packages, above all when building the content index and checking text written through a language's encoding.
- The build log shows how long each stage of the content index takes.

## 25.1.1

**Language conversion**

- Scripts can opt into conventional spellings for unwritten vowels and shared signs without hidden recovery marks; exact conversion remains the default.
- Signs can vary before consonants or at word and line boundaries, and explicit word dividers can become spaces.
- Accent settings can explicitly allow or forbid diacritics.

**Spelling checks**

- English translations in name registers no longer trigger spelling errors for the invented language.

## 25.1.0

**Writing and conversion**

- Native writing now requires an encoding note that chooses its language and font, while unencoded text keeps its Roman spelling.
- Language runs share Roman punctuation and literal glyph codes, preserving typed spelling and case while locating invalid characters.
- The `encode` and `decode` commands replace `transliterate`; browser conversion can use vocabulary to recover words and names while preserving stress.

**Rendering and preview**

- Nested emphasis follows the surrounding script, using its red ink or overline convention.
- Indexed previews show source positions for text they cannot render while keeping the readable preview visible.
- Ch'alish P'ilam Common text no longer triggers a false character warning.

## 25.0.0

### Major Changes

**Languages and scripts**

- Add `data.roman` to every configured language note: an NFC string listing each
  permitted Roman character once, with capitals, accents, digits and punctuation
  explicit.
- Use `""` for no written characters; omit spaces and line breaks, and declare
  inventories without ranges, automatic case expansion or inheritance. Maps and
  fonts grant no extra Roman characters.
- Language-tagged source and visible link labels are checked before mapping;
  configured names and their BCP 47 tags select the same inventory.
- Invalid characters and non-NFC spellings are reported at their original
  positions; link destinations, attributes and verse structure are excluded.
- Only period maps to Semaron's pause; recognized native signs require explicit
  native presentation and a face that draws them, while mappings never broaden
  Roman inventories.
- Unassociated external tags such as `en` and `zxx` retain ordinary behavior;
  standalone `package-build markdown` does not load language inventories.

## 24.1.1

### Patch Changes

**Content builds**

- Build indexes, calendars, assets and packs with
  `package-build content build --calendaria-version 1.4.2`, sharing preparation
  across validation and compilation.

## 24.1.0

### Minor Changes

**Languages and scripts**

- Language-only text and linked names retain Roman spelling and surrounding
  fonts; request native script with `.nativefont` and explicit `lang=` on the
  same construct.
- Native fonts and maps require that opt-in; `map=` and `font=` override
  defaults independently, with explicit `font=` needed when no font default
  exists.
- Remove or escape bold and italic markup inside non-English spans.

**Verse**

- For `cols=N` above one, prefix each reading with its column number and spaces;
  keep numbers nondecreasing within blank-separated logical rows, leaving
  omitted columns empty.
- Repeat readings explicitly; each column’s first is foreground and later
  readings grey, while numbering counts logical rows.
- Use leading periods for indentation and `***` for stanza breaks; leading
  spaces do not indent.

### Patch Changes

**Languages and scripts**

- Language-marked links preserve destinations, spoilers, draft cues and
  surrounding spacing.

**Verse**

- Mixed marked and unmarked runs in multiple languages retain spelling, spacing
  and each run’s language, font and mapping.

## 24.0.4

### Patch Changes

**Languages**

- Core vocabulary coverage uses only the nearest definition when a language
  redefines an inherited expression.

- Inherited dictionary words appear in a daughter language’s script with the
  applicable native spelling.

**Verse**

- Parallel verse keeps its Roman reading beside the native script, with
  gaps between stanzas.

## 24.0.3

### Patch Changes

**Sites**

- Glossary and dictionary entries link only to pages a reader can reach, and such links never make a page reachable.

**Configuration**

- A package can no longer declare a dependency whose images replace its own: `assetReplacement` and `assetArchive` are refused as unknown options.

**Languages and scripts**

- A sound mark can say `apart`, beside `stress` and `length`: the mark sets a vowel to be said apart from its neighbour, as a diaeresis does.
- A skeleton row can state `third`, the third consonants it holds for, beside `second`, so a rule that depends on the third consonant can be written.
- Text in the Veldikko script draws no charset warnings.

## 24.0.2

### Patch Changes

**Languages**

- A language whose stress always falls on the first syllable says so with `stress: { two: first, longer: first }`, and its verse is scanned that way.
- A reference note can state a setting's spelling guide as data: its letters and marks, with an `ipa` sound for each letter and final, and the languages that write each letter.

**Scripts**

- A `scroll` fence sets text in a script written in columns as a handscroll: columns read right to left, scrolling sideways on screen and continuing on panels in the book.
- A language note names the script it is written in with `data.writtenIn: { map, font }`, so text marked with the language alone is set in that script; a run's own `map=` or `font=` still chooses another.

## 24.0.1

### Patch Changes

**Sites**

- The sitemap and site search list only the pages a reader can reach from the homepage, so a page can be published and read at its address before anything links it.
- Related links, previous and next, and the other generated link sections point only to pages a reader can reach.
- `site build` finishes writing the search index before it reports success.

**Queries**

- A query on a note's `data` reads the same however other notes are shaped; adding a field to one note no longer breaks unrelated queries.

## 24.0.0

### Major Changes

**Upgrading**

- Build and preview sites with `package-build site build` and `package-build site serve`; Hugo is no longer used, so update your scripts and workflows and drop its install step.
- Remove `site.hugo` from `package-build.config.yaml`, and write `[x]{.glyph}` or `[signs]{.cartouche}` where a note used a Hugo shortcode.
- Describe a verse's metre, rhyme or syllable pattern in prose, since `meter=`, `rhyme=` and `syllables=` are errors; write a language's `stress` as a map, `{ two: first, longer: penultimate, mark: acute }`.
- Use `engine.wikilinks` in place of `engine.webWikilinks`, and copy the new `assets/preview/gitea.ini` into the Gitea renderer's `app.ini`.

### Patch Changes

**Every surface**

- Foundry journals, the editor preview and the book render alerts, verse, captions, footnotes, pictures and secret blocks alike; an editor passes its content index to `renderPreview` as `previewIndex`.
- Fenced code that names a language is highlighted, a captioned map reads **Map N**, and `[label]{.glyph}` and `[label]{.cartouche}` set a sign or framed seal from `icons/<slug>.svg` or `images/cartouches/<slug>.svg`.

**Fixes**

- Errors on a note's first body line are reported at their own column, `extends` in a `.markdownlint-cli2` options file applies, building pictures twice reports no collisions, and `npm audit` reports no KaTeX advisory.

**Languages and scripts**

- A `doc` note lists a setting's core concepts in `data.concepts`, a language with `core: true` must cover them, words name theirs in `concept`, and `package-build core` lists the gaps.
- Emphasis in a script reads as its own mark, a red rubric or an overline, stated in `data.script` or a language's `data.emphasis`; `_…_` and `__…__` work as `*…*` and `**…**` do.
- A mapping with `logographic: true` writes each word from the lexicon by its own writing or its parts', and a word with neither is an error.
- A verse fence's `scan=` names a metre declared in `data.metres`, and a line that cannot have its beats is a warning; a word's `variants` take the language's endings.

**Sites**

- `package-build site build` renders every page, `404.html`, `sitemap.xml` and the search index, minified; `site serve` rebuilds a page when its note or the theme changes and reloads the browser.
- Blog posts are `doc` notes of `subType: post` with `data.date` and `data.author`, listed newest first and fed as Atom by `site.feed`; `site.sections` and `site.tags` add section and tag pages.
- `site.base: /` serves a site at its domain's root, where `site.sitemaps` and `site.mergeIndexes` extend its sitemap index, `robots.txt` and search across package sites.
- Search filters by package, type, subtype, culture, continent, region, author and tag, ranks a note's name first, shows its icon, and leaves out `.secret` sections.

## 23.13.0

### Minor Changes

**Language registers**

- A register row tagged `other:<tongue>` or `exonym:<tongue>` that its tongue's own register does not list, or whose tongue no language note claims, is an error instead of a warning, so a package carrying one now fails its lint.

**Verse**

- A poem is written in a ` ```verse ` fence, with the same keys as before; a ` ```poetry ` fence is an ordinary code block, so rename each one to keep it a poem.
- On the site and in Foundry journals a poem carries the classes `verse` and `verse-line`; restyle any stylesheet that targets the old names.

### Patch Changes

**Languages**

- An affix may name the word classes it attaches to in `attachesTo`, such as `[n, adj]`; mapped text then accepts its forms of those words alone.
- An affix that names no classes attaches to words of every class.

**Installing**

- `npm audit` in a package that installs this one reports no sprintf-js advisory.

**Names in prose**

- Bold text is emphasis only: a bold label such as `**Strength**:` draws no warning asking you to mark or link it as a name.
- A name marked with a `data-type` is compared only with notes of that type and subtype: a lineage that shares its name with a place draws no warning to link the place.

**Definition lists**

- A term with several descriptions sets each description on its own line on the site and in Foundry journals, instead of running them together.

**Language notes**

- A language may state `agreement` and `participles` in its grammar, and the word check then accepts its adjectives' and pronouns' agreeing forms and its participles on the verb root.
- `package-build lexicon --derived` lists every form a language's rules derive, each beside the word it comes from.

**Content index**

- Two notes that spell a key of the same map with different case, such as `carved` and `Carved`, are reported at both notes and their lines, instead of aborting with a message that names no file.

**Verse**

- A poem can number its lines with `numstep=`, and can be set in up to two columns with `col1=` and `col2=`, such as a verse in a script beside its English, line for line.
- Each column stacks entries that set one written line through a mapping and a font, so a line typed once in roman shows in its script and in roman.
- A line that does not pair across the columns is an error at that line.

## 23.12.8

### Patch Changes

A `packageBuild.assets` row that copies files into `icons/` or `images/` now ships them beside the staged pictures instead of having them erased. A shipped picture whose path matches a file a row already staged is an error, and the row's file is left as it was.

## 23.12.7

### Patch Changes

**Writing in the setting's languages and scripts**

- Text can be marked with its language and set in one of the HeroicLands fonts, or in plain serif, sans or monospace, on the site, in Foundry and in books.
- Roman spelling converts into a script through a mapping note, which takes a word from the language's dictionary when the dictionary spells it differently.
- `package-build transliterate` and `package-build lexicon` show a passage or a word exactly as a build sets it.
- Converted text is checked against its language, and an unknown word or unregistered name is reported where it is written.
- A language's present endings can replace its infinitive ending, as Vylari's do.

## 23.12.6

### Patch Changes

A package can name a default calendar with `defaultCalendar` in its configuration, and it replaces the world note's calendar as the one dates fall back to.

A note's dates print in its own `data.calendar`, which any note may now set, else its culture's, else for a place its parents', else the default. A place whose parents keep different calendars is a build error until it names its own.

Chronologies and the other event sections print every date in the calendar of the page showing them, and `dateformat` with no calendar named uses the note's.

## 23.12.5

### Patch Changes

In PDF books, the page number and section name at the foot of each page are set at the size of the body text.

In PDF books, list items sit apart from one another and carry a bullet large enough to see at book size.

In PDF books, a reference to another book that already sits in brackets joins them, reading (The Crossing, Thal. p524) rather than nesting a second pair.

Chronology sections, and the other event sections, list each event's date first, written in the setting's calendar. A chronology shows its Felt here column only when some event is felt in the place, and prints across the full page in PDF books. A captioned table can ask to span the page in a PDF book with `.full-width`. A wide table floats to where it fits, and the text runs on past its heading rather than leaving an empty page.

In PDF books, a profile box too long for the rest of a page continues on the next one between its rows, instead of running off the page over the footer.

A note's name may give a `sort` form, the way an index would write it: `sort: Black Flame, The` for _The Black Flame_, or `sort: Hilvan, Doran`. It files the note in the book index, page lists and other name-ordered lists, and it is the note's entry text in the book index; every other list still shows the full name. Authored `sql` fences can order by the new `nameSort` column of `entries`, which is the `sort` form or, without one, the full name.

Profile figures read as numbers do: 12,500 under a million, and 11 million or 1.2 million above it, on the website, in Foundry and in PDF books.

## 23.12.4

### Patch Changes

A PDF book may declare a short `abbreviation`, so references into it read `(Aelw. p307)` instead of naming the full title, and the other books' indexes list its notes the same way.

In PDF books, a definition list sets its term in bold at the start of the line with the description running on after it, indented on later lines, and no space appears between a linked name and the punctuation that follows it.

`project init` scaffolds the build workflow at `.gitea/workflows/build.yml`, and `project check` and `package-build ci` read it from there.

## 23.12.3

### Patch Changes

In Foundry, every package's journals now show marked names in bold, mark links to pages no package publishes, and set captioned pictures, tables and verse with their labels, as the site and the preview do.

Sites build again on Hugo 0.163, where a page without a definition list stopped the whole build.

Site search no longer finds or quotes the text of secrets.

A module's journals, scenes, macros and adventures load under any system; only its Actor and Item packs belong to the system it declares.

## 23.12.2

### Patch Changes

A wikilink whose label also names a different note no longer asks for its full name first.

## 23.12.1

### Patch Changes

A wikilink now introduces its note under whatever label reads naturally, such as `[[place-vedyara|Vedyara]]` for _Vedyara Region_, so lint no longer asks for the note's full name in prose. A `.name` span still introduces the full name first.

## 23.12.0

### Minor Changes

**Preview and layout**

- Preview Markdown buffers directly in light or dark themes, without building a content index; cross-note constructs remain highlighted source.
- Definition lists use bold terms and hanging definitions across websites, Foundry, preview and books, with a narrower definition column on small screens.

**Dates and spoilers**

- One setting-wide current date, defaulting to 720.1, drives age calculations; world-note dates are retired and authored ages are preserved.
- Secret spans in Foundry and preview redact until hover or keyboard focus; secret preview sections and fences open as spoilers.
- PDF inline secret spans print normally with their formatting; secret sections and fences retain labelled boxes.

### Patch Changes

**Alerts**

- Note, Tip, Important and Warning alerts have tinted backgrounds with coordinated icons, headings and borders, adapting to each surface's color scheme.

## 23.11.0

### Minor Changes

- References to private notes and secret sections now conceal their labels on the web; authors can keep selected references visible.
- Inline spoilers preserve formatted text across websites, Foundry journals and books.

## 23.10.0

### Minor Changes

**Notes**

- Notes with CRLF frontmatter retain their identity, body and links in compiled content and published indexes.
- Correct malformed YAML in CRLF frontmatter before building; YAML errors in these notes prevent publication.

**Language notes**

- Language notes write a name element's joining form as `joining`; `genitive` is refused.
- Compiled-skill references in culture, literature and affiliation language fields are refused instead of silently dropping glossary entries; write `skill-provnzlng` or `<pkg>-note-skill-provnzlng`.

### Patch Changes

**Names**

- Mark names without notes as `[Name]{.name}` and link indexed names; lint checks introductions and repeats, and marked names appear bold on sites and in books.
- Mark unwritten names with `[Name]{.name data-type="place"}`; query indexed uses and review grouped lint advice about unwritten names and conflicting types.

**Commands and release notes**

- Selected content checks and compendium builds can run together in one command.
- Release notes retain every summary when paragraphs and bullets are combined.

## 23.9.0

### Minor Changes

**Dictionaries and glossaries**

- Language dictionaries and declared culture or affiliation glossaries appear automatically in journals, sites and books; remove SQL fences for these defaults.
- Dictionaries use one full alphabetical list with field tags and one key; existing anchored Dictionary, Lexicon and Glossary headings keep their introductions and receive the lists.
- Language notes with nonempty `data.words`, and cultures or affiliations with nonempty `data.glossary`, need no prose body; glossary sections show only their owner's declared entries.
- Glossary entries naming dictionary words show their class and word link, with dictionary senses or the entry's context definition; sole-owner sense labels are omitted on that owner's page, while other attribution remains.
- Common marks belong only to glossary terms; select or filter `terms.common`, because queries using `dictionary.common` fail.
- Custom culture views select the culture's own entries and reached ranks or offices, applying common marks only to entries the culture owns.
- Glossary entries without definitions must name a word in their resolved language or a reachable rank or office; specify the correct language or supply a definition when a name cannot resolve.

**Links and publishing**

- Correct links to headings inside HTML comments or raw HTML, which publish no section; builds also refuse section links absent from a dependency's published notes, including pages without prose anchors or journal documents.
- Rebuild and fetch package indexes so dependent packages can link to generated sections and SQL-expression anchors; readable item documentation anchors target their documentation journals.
- Engine publishers with dynamic content must await `prepareContentIndex` and pass its publication to `emitContentIndex` before writing metadata.

### Patch Changes

- Language dictionaries can show optional noun plurals and one verb pattern beside existing gender labels; languages without these details retain their output.
- Dictionary fragments without a key omit the verb table; key-only fragments print abbreviations alone.
- Built words show element senses in dictionary etymologies and pass the built-piece check, including declared variants, inherited elements and front-vowel affix forms.
- Public dictionaries omit GM-only citations, preventing false link errors from hidden notes.

## 23.8.0

### Minor Changes

Lint, Markdown checks and formatting now refuse malformed divs, alerts and poetry. Leave a blank line after a quote or alert before closing `:::`; formatting preserves malformed files for correction.

### Patch Changes

- Authors can suggest related notes with optional explanations, shown in reading order on websites, in Foundry journals, and in books.
- End-to-end Cypress tests use the same pinned Chrome for Testing locally and in CI, with a reusable download cache and explicit browser overrides.
- Container tests wait for S3 to answer and explain how to recover safely when switching checkouts leaves an incompatible storage server.
- Content lint reports index, SQL and validation times in its final summary, making slow stages visible in build logs.
- Content lint and pack compilation spend less time repeating SQL queries and parsing notes, especially in large content packages.

## 23.7.1

### Patch Changes

**Language notes**

- A language note can state its sound mutations, group its clusters as common or sparing, give each vowel's front partner, and say where each letter is made.
- An affix can say what it makes, who a name closing on it is given to, which stem endings bar it and where a second spelling stands, and a zero affix states no form and prints as ∅.
- A name element can say which kind of name it builds, the word it comes from and its genitive, and a register name can carry its meaning.
- A language can state how long each class of name runs and the openings and closings only its names keep.
- It can say which elements each kind of name draws on, what a place name takes from what it is held from, and its near names.
- A language can also list the forms older than its rules, name its negative particle and say which form its sound changes start from, each set back as a table from an `sql` fence.

## 23.7.0

### Minor Changes

**Citations**

- A dictionary cites a word from every note that marks it in italics, by its form or a variant, whatever the accents and capitals.
- A note whose name, alias, rank or office title is the word cites it too.
- A word's `attested` key is refused: delete it, and mark the word in italics where a note uses it.

**Checks**

- A word's `frame` must name one of its language's `sounds.frames`, or one of an ancestor's.
- An `sql` fence set as a table refuses a `key` attribute, which only a dictionary or a glossary uses.

### Patch Changes

**Language notes**

- A language note can state its register of names, tongues, retired forms, scope, sound changes, name elements, roots, cognates and calling names in frontmatter, each checked where it is written.
- Its sound rules go there too: letters, word edges, clusters, stress, syllables and harmony, joins, written marks, root frames and the spellings read past.
- Each of these sets back as a table from an `sql` fence, and the register lists the notes in its scope that carry each name without anyone writing them.
- A word's gloss can list several senses, which a dictionary numbers, and a word can name its variant forms and carry a note.
- A dictionary or glossary fence takes `key=only` to print its key alone, so a page with one `key=false` fence per heading states the key once at its head.
- An affix can state what it replaces at the close of its stem, that it lengthens the stem's last vowel, and its front-vowel form.

## 23.6.1

### Patch Changes

**Dictionaries and glossaries**

- A language's Suffixes and Fields tables can be set from its frontmatter, by querying `affixes` and `fields` in an `sql` fence.
- An affix can state its own tone pattern in `tones`.
- `key=false` leaves the key off a dictionary or glossary fence, so a page with one fence per heading states the key once.
- A daughter language's words built from its parent's words and affixes no longer warn that a piece matches nothing, and their glosses print.
- Dictionaries abbreviate particle as _ptcl._, since _part._ reads as participle.

**Diagnostics**

- File paths stay relative to the working directory when `PACKAGE_BUILD_CONFIG` names the configuration through a symlinked path, as macOS temporary directories are.

## 23.6.0

### Minor Changes

- `package-build lint` refuses a content or picture path holding a character outside printable ASCII, reporting it as an error at the path. Rename the file using ASCII only; addresses come from the shortcode, so no address changes.

### Patch Changes

**Dictionaries and glossaries**

- A language note lists its words in `data.words`, with the class modifiers, fields and affixes they use; the compiled Item is unchanged.
- A language names its parent in `data.family` and reads the parent's words as its own; lint reports a parent that is no language or a family that loops.
- A language states the tag a dictionary prints for it in `data.abbreviation`, such as `Prov.`.
- Cultures and affiliations list their own glossary terms in `data.glossary`. These terms mark words and ranks common, give respellings, let in single-word titles, and add or replace definitions.
- A glossary term that names no language takes its affiliation's, a parent affiliation's or its culture's; lint reports a term that ends up with none.
- Lint warns about an affiliation that belongs to no culture, since its ranks and offices reach no glossary.
- An `sql` fence sets its rows as a dictionary of words with `layout=dictionary`, or as a glossary of terms with `layout=glossary`: bold headwords under letter headings, a key of only the abbreviations used, numbered senses and citations.
- One query lists a language's words, including inherited ones, or its common words on any page. One query lists a culture's or an affiliation's glossary with its ranks and offices, or the whole setting's dictionary and glossary.
- `package-build content-index` also writes the dictionary and the glossary beside the index, for reading with `jq` or an editor.

**Checks and compile**

- The content checks and the compile run several times faster on a large tree.
- Two notes that pin the same `id` are reported at the second note, naming the first, instead of as dozens of items that duplicate themselves.

## 23.5.1

### Patch Changes

`cdn publish` skips SVGs the CDN already holds, so a re-run uploads only what changed.

`package-build labels check` is gone, because issue labels are defined once for the whole organisation; remove any `lint:labels` script and `.github/labels.yml`. A project created by `package-build init` no longer gets a label registry.

## 23.5.0

### Minor Changes

**Affiliations**

- `package-build lint` requires every affiliation's ladder to have a level-0 rung for those it excludes, beside its level-1 members.

**Provenance**

- Every icon and image must be covered by a provenance record, and every record must state `ai: true` or `ai: false`; a package missing either now fails its build until it adds them.

**What a Foundry package ships**

- A package ships only the icons and images whose provenance says `ai: false` under a public-domain, CC0, CC-BY, CC-BY-SA or Noun Project Pro licence; everything else stays in the repository.
- Shipped pictures sit flat at the package root as `icons/<file>` and `images/<file>`, and compendium documents and the website point there; remove any `packageBuild.assets` row copying `assets/icons` or `assets/images`, which is now refused.
- `asset-sets/default.json` in the package lists the shipped pictures, and each release attaches `icons.zip` and `images.zip`.
- A picture the package leaves out shows the package's `missing` stand-in, and every picture reference in a compiled document records which asset it is.
- Items created without art get their default icon again, at its flat `icons/` location.
- A package can ship pictures under further licences by listing them in `packageBuild.shippingLicenses`; the default list still applies and `ai: true` pictures never ship.

### Patch Changes

- New `package-build cdn publish --set <file> --name <name>` uploads every icon and image a package has to its CDN folder, flat, and publishes the art the package leaves out as a named asset set a world can add.
- A second run uploads nothing, and `--dry-run` lists what would upload; the bucket is read from `CDN_ENDPOINT`, `CDN_BUCKET`, `CDN_ACCESS_KEY_ID` and `CDN_SECRET_ACCESS_KEY`.
- The end-to-end container can run an S3-compatible server beside Foundry: set `FOUNDRYVTT_CONTAINER_S3=1` and a suite can exercise S3 storage.

## 23.4.1

### Patch Changes

- Beings may give their hair as light brown or as greying in any color, and their eyes as red, gold, yellow, white, silver or pink.
- Silver hair reads as a natural color as well as an aged one.

## 23.4.0

### Minor Changes

- `package-build lint` requires a being's `complexion` to be a list of complexion words, `[]` where no condition is established, and refuses a single word.
- `extra_features` admits only short plain descriptions of visible physical marks; colours, skin conditions, gear, voice, manner, looks, handedness, sterility, apparent age and punctuation are errors.
- `package-build npc new` writes the complexion it draws as a list.

## 23.3.2

### Patch Changes

- Cultures can inherit their language and appearance from parent cultures when generating characters.

## 23.3.1

### Patch Changes

**New npcs**

- `package-build npc new` writes a complete npc note from a culture and a gender, filling every other field, an Appearance paragraph and a name; the same spec always gives the same person, and `--seed` draws another.
- Give any field yourself, inline or from a JSON or YAML file, including the name and the Appearance and Dossier text, and it is written exactly as you gave it.
- A culture describes its people in `data.appearanceProfile`, with weighted eye, hair and skin colours, complexions, frames and height ranges, and names the tongue they speak in `data.language`.
- A language skill note lists its speakers' names in `data.names`: one or several patterns such as `{given} {clan}` or `{given} {given.male}sen`, by gender where forms differ, and the lists they draw on; a name you give must fit one.
- `package-build lint` checks a profile's words, weights and ranges, and a language's pattern and lists.

## 23.3.0

### Minor Changes

**Being notes**

- A being's eye, hair and skin colour and its complexion now take words from a fixed list, alongside gender and frame, and any other value fails `package-build lint` naming the accepted words.
- Variant spellings and empty values are refused too: write `grey` rather than `gray`, and leave a field out when it is unrecorded.
- A complexion takes one word or a list of them; distinguishing marks stay free text in `extra_features`.
- The format reference lists every word with what it means.

### Patch Changes

A region can list its settlements in a table under `## Settlements` — name, market, people and holder, one row each — tagged with how its countryside is held: `held`, `endowed`, `registered`, `kin` or `polis`. `package-build lint` checks the table's columns, its market classes and figures, that a holder suits the region's model, and that every linked row agrees with the settlement's own note.

`e2e` now says when the Foundry licence is unsigned, and how to sign it, instead of timing out waiting for a world.

## 23.2.2

### Patch Changes

A book author can list leading words such as "Kingdom of" or "Ritual:" under `pdf.indexHeads`, and the index also files those notes under the rest of the name, so "Kingdom of Targud" is found under Targud.

A book whose Typst is killed, most often by the memory limit, now fails naming the signal instead of an empty reason, and a Typst that exits silently reports its exit code.

## 23.2.1

### Patch Changes

A documented label whose name contains a digit, such as `e2e`, now passes the labels check.

## 23.2.0

### Minor Changes

**Books**

- `pdf:` declares its books in a `books:` list; a configuration that still writes `pdf.title` or `pdf.document` fails. To move, put `title`, `subtitle`, `document` and `front` into one `pdf.books` entry with an `id`; `fonts`, `iconFonts`, `binary` and `out` stay directly under `pdf:`.
- `package-build pdf` builds every declared book, and `--book <id>` builds one. Each book's PDF is named from its `out` stem (default `<package>-<id>`) and the version; write `out: <package>` to keep a single book's file name.

**Authors**

- Authors are listed once, in a top-level `authors` list, each with an optional role; the Foundry manifest's authors and the site's byline come from it. Move `packageBuild.manifest.authors` up to `authors`; the manifest block refuses it.

**Cultures**

- A setting guide must name the culture it introduces in `data.culture`. Places, affiliations and every kind of lore may name theirs; other `doc` notes may not, and a culture note may state it only as itself.

**Closed note fields**

- `icon` is accepted only on beings, Items, macros and bundles; a document, map, lore, place or scenario that writes it is refused at the key. An empty `icon`, `tokenIcon` or `banner` is an error at its line.
- A `data.banner` naming no image is an error at its line, and `data.affiliations` written as a list is an error at its line.
- A note or a being's `items:` entry with an undeclared `type` is refused at its `type:` line, including `character`, `creature`, `armor`, `concoction`, `projectile` and the map types `battlemap`, `localmap` and `regionalmap`.
- A `data:` property written at the top level, or in a `sohl:` or `hm3:` block, is an error at its own line; `archetype`, `relation`, `birthday`, a being's `stations`, and top-level `draft`, `aliases`, `section`, `traits` and `folder` are unrecognized keys.
- Address shortcodes must be lowercase; a reference that spells one with capitals is an error.
- Undeclared configuration keys, such as `packs[].folders` and `site.trees`, are refused as unrecognized options, and `package-build content-format notes` is not a command.

### Patch Changes

**Books**

- A run reports every printable note no book selects, as a warning by default; `pdf.coverage` makes it an error or silences it, and `pdf.unprinted` names notes that belong in no book.
- A note several books select prints in each, and the summary names its home book, the first in the list; a cross-reference to a note in another book names that book and its page.
- Each book's index lists its own notes.
- A section whose queries select nothing is left out of the book; a book that selects nothing at all is an error.
- A book can open with a full-page cover image under its title, and its title page lists the authors, the copyright and the licence.
- `package-build pdf --list-assets` prints the output path of each declared book as JSON, without building anything.

**Cultures**

- A place takes the culture of the places it sits within, and an affiliation that of the bodies it answers to; a polity with neither takes that of its seat and the places it governs. Content tables, book queries and place and affiliation pages use that inherited culture.
- A note whose parents belong to different cultures is an error until it names its own.

**Pages and maps**

- A page declines its hero image with `data.banner: none`, and a `data.banner` image resolves to the picture it names on homepages and content pages alike.
- A map note can name its thumbnail with `data.thumbnail`, an image Address, and the compiled Scene shows that picture in Foundry's Scene lists without changing the map's background art.

**Beings**

- A membership in `data.affiliations` can list the societies it is held in with `societies`; on SoHL, the first society named becomes the membership's society on the character sheet.
- Compiled actors and items keep their default artwork under the HM3 system's asset layout.
- `package-build lint` resolves a being's embedded `model:` addresses against a `recommends` system that declares `itemCatalog: true`, as the compile does.

**Dependencies**

- A dependency whose cached index comes from an older package-build fails naming that dependency and the fix: update it, then run `package-build deps fetch`.

**Foundry test containers and deployment**

- An e2e run seeds its test world as the container's user and launches it, even after Foundry has repaired a database in it; when the world does not activate, the hint names the stage, so `package-build container <stage> logs` can be pasted as written.
- A container pinned to an exact Foundry build runs that build's own image, such as `felddy/foundryvtt:14.359`, and with the build cached and a licence present it starts without signing in to foundryvtt.com.
- A deployment removes its previous package tree even when Foundry's container owns the files in it, and sweeps away the `<id>.old-<pid>` trees earlier deployments left; a tree that still cannot be removed is a warning naming the command that removes it.

## 23.1.1

### Patch Changes

`package-build yaml` accepts an empty trigger such as `workflow_dispatch:` in a Gitea workflow under `.gitea/workflows/`, as it already does under `.github/workflows/`.

Rebuilding a release of the same commit produces an identical `module.zip` or `system.zip`, so a rebuilt archive can be compared with the one already published. Setting `SOURCE_DATE_EPOCH` stamps the archive's files with that time.

## 23.1.0

### Minor Changes

**Before you upgrade**

- Every address in the published content index is an object of `address`, `anchor` and `anchorKind`, so build a package and every package it depends on with this version. SQL tables still show addresses as plain text.
- An affiliation's `data.domains` is an error; state government on each place as `data.government`.
- A being's `social` block is gone. Record a being's occupation as `data.occupation`; the block's other keys have no replacement.

**Notes and data fields**

- A `data:` field refuses keys it does not declare, however deeply nested, pointing at the misspelled key and suggesting the nearest real one.
- Lint catches a fraction in a month's length, a season or named day, an era's start or a rank, and an affiliation relation other than `aligned`, `unaligned`, `rival` or `nemesis`, each at the value.
- `harnworld` takes only `realm` and `ritual`.

**Events**

- Places, beings, peoples, affiliations and history notes can carry events — a battle, a settlement's raising, an order's founding — each checked in full, with any key, value or address the format does not admit reported at its line.
- Each address in an event names the kind of note it describes: a participant is a being, affiliation or lore note, and a place is a place.
- A note holding several events gives each an `id`; `follows` and `attributedTo` name one as `place-ironfells#sack`, and `follows` never points forward or loops. No other address field takes a `#` anchor, and a wikilink to an event's `id` is an error.
- Content tables read every note's events with `FROM events`, one row per event, ordered by date with `whenSort`; a note prints an event's date, kind, summary or name inline with `{{ref "place-ironfells#sack" field="when"}}`.
- Gear names the event of its making and loss with `made` and `lost`, and a work of literature names the event it concerns in `subjects`.

**Generated sections**

- Notes end with sections the build writes from the rest of the content, on the website, in Foundry journals and in the book: _Within_, _Governed by_, _Governed places_, _Chronology_, _Events_, _Accounts_, _What followed_, _In song and story_ and _From here_, the map from a place.
- Writing your own section with the same anchor, such as `{#chronology}`, replaces the generated one, and a section with nothing to list does not appear.

**The book**

- The book ends with an Index: every note under its name, with its entry page in bold and the pages that mention it, and aliases and event names pointing to the main name.
- In a generated section, a name the book prints shows the page its entry starts on, and a name the book leaves out is plain text.
- Each place's map prints once, inside its entry, and every map's picture comes from its exported Scene's level backgrounds with `data.fixup` applied.

**Maps**

- A map note carries a Scene exported from Foundry in `data.scene`, on every map subtype; draw walls, lights, sounds, regions and pins in Foundry's Scene editor.
- A map note's `data` takes only `scene`, `fixup` and `place`; any other map setting written in the note, or map geometry under the system block, is an error. Nothing inside the exported Scene is checked.
- Itinerary Scenes are no longer produced in Foundry.

**Infobox**

- A field whose value holds named keys shows each key as its row's label, with units exactly as written. HârnWorld details, compendium routing, calendar definitions and events stay out of it.
- Each of a being's affiliations is its own line under an _Affiliations_ heading, such as _War Chief, Hárár (5), of Vrystwald Tribes_.

**For site maintainers**

- The theme's government, literature and map cards are gone; these lists render as ordinary page sections, so a site that styled the cards restyles them as sections.

### Patch Changes

**Fixes**

- A heading marked `.secret` withholds its section in any note with frontmatter, rather than being refused as opening no page.
- In Foundry, a captioned poem, table, quote or picture gets a journal page of its own, the text after it continues under its section's name, and a caption containing a link names its page by the words a reader sees.
- A captioned item inside a GM-only section is GM-only in Foundry too.

## 23.0.0

### Major Changes

Every page a work of literature names in its subjects lists that work under **In song and story**, with its form beside the title, including works from a package this one depends on.

### Patch Changes

Affiliations, skills, attributes, mysteries, mystical abilities and miscellaneous gear without their own art show SoHL's default icons again instead of a broken image.

Folder notes need only a nonempty body: a short line or placeholder no longer warns or fails, with or without `draft`. An empty folder body is still an error.

Lore notes can be typed `literature` for epics, sagas, poems, legends and other works a people tells, sings or writes. A literature note may name its people, its form, its subjects and its language, and each appears in the note's infobox, with the people, subjects and language as links.

## 22.28.0

### Minor Changes

Notes now require a nonempty body, including drafts, folders and homepages. Short written notes still warn unless tagged as drafts.

## 22.27.0

### Minor Changes

- Governing bodies list the places they govern from each place’s stated government, keeping those lists consistent with place descriptions.
- Tables that listed governing bodies through affiliation territory lists must query each place’s government instead.
- Captions now precede the item they describe; use `:@` for numbered captions or `:` for captions without numbers.
- Write poetry in a `poetry` code fence, and use attributed divs and inline spans to group or style text.
- Replace former figure wrappers with leading captions; the old figure and poetry div fences are no longer supported.
- Blockquote alerts provide note, tip, important and warning callouts; the former info and warn div fences are removed.

## 22.26.0

### Minor Changes

Place notes can name their governing affiliation in `data.government`, or state `null` for complete anarchy. A place with positive population and no government now receives an advisory. Places with zero, null or unspecified population no longer receive the old unheld-land warning; holdings remain separate tenure facts. Governments appear in note infoboxes and persist in published metadata.

## 22.25.0

### Minor Changes

Write poems in a `:::poetry` fence to preserve verse lines, relative indentation, and stanza breaks across journals, websites, and books. A poem placed first in a `:::figure` uses the Poem counter and may carry a caption and reference.

The bundled Hugo theme's image-role and banner guards now run as part of package-build lint. Affiliation notes must declare a `data.governance.ranks` rung at level 1; a missing ordinary standing now produces a located error.

## 22.24.0

### Minor Changes

**Hero banners** — A page whose note names its own hero image shows that image, in place of the stock banner for its kind; a note naming none gets a band with no image.

**Figures** — A numbered figure, table, listing or map reads as one block, its number and caption set beneath it rather than running on as body text, and a passage set apart as an aside draws as a box.

**Pictures** — A portrait or an emblem draws at half the content column and a banner, plate or map at its full width, never wider than the size the picture was made at; a stated width still overrides the role's measure.

**Installing** — The shared Hugo theme arrives with this package, so a site declares this package alone and needs no separate theme dependency.

**Hero images** — The authoring guide states the three states of a note's hero image: a picture, a deliberate blank that declines one, and an absent key that takes the default for the note's type.

## 22.23.0

### Minor Changes

**Figures**

- A picture and the words about it are written as one block: the caption is optional, several pictures can share one, and a border is available.
- Prose refers to a figure by name, in its own note or in another, and reads back its number, its number and caption, or the caption alone.
- A figure drawn from a map counts as a Map, numbered the same way on every surface.
- A figure holding one picture opens as an illustrated page in Foundry, with that viewer's own pop-out and zoom.

**Pictures**

- A picture carrying no caption draws no line beneath it, on a page, in a journal or in print.
- A picture states what it is for, and is drawn at the size that choice gives it — never larger than it was made.
- A page's hero image is 1792×768, and one of any other size is refused, naming the size to cut it to.

**Art provenance**

- A record saying a file is not machine-generated is published saying so.
- A package may refuse generated art in its own tree.
- A package may declare that a dependency's art answers its own addresses, and the book draws the replacement.

**Notes**

- A lore note states the occasions it records, each with a date and an optional recurrence, and publishes the next one due.
- A note may write a shared field at the position it is being retired from, and the build accepts it with a warning rather than refusing the note.

### Patch Changes

**Item-frontmatter reference**: regenerating the page no longer renders a broken sentence for `affiliation`'s `title`, which now says plainly that a top-level key is refused outright.

## 22.22.0

### Minor Changes

**Diagnostics**

- A dead `#anchor` now fails the website build, matching the compendium build
  and the link checker — a link that used to publish a dead section quietly now
  reports it.
- A note with more than one problem in its body now reports every one of them
  in a single build, instead of only the first.

**The book**

- A page link in a book now goes where it says, and one into a package the book
  depends on reaches that package's pages; the address they are built from is
  `package.json`'s `homepage`, which a book now needs.
- A note written for the next author — a `markdownlint` pragma, an aside about a
  quoted notice — no longer appears on the page.
- A box written inside a GM-only section prints as a box.
- A box's title prints as written, emphasis included, and one carrying a bracket,
  a `#` or a `$` no longer stops the book being made.
- Two captions sharing one id each print their own block once, under their own
  number.
- A link that resolves nowhere now fails the book build, as it already fails the
  compendium and website builds, and the book is still written so the page
  carrying the link can be found.
- Markup the book cannot set is reported at the file and line it is written on
  rather than printed on the page, in a title page and a prose file as well as in
  a note.
- A table query that selects no rows now says so, and names the line, where it
  read `[object Object]`.
- A link the book cannot resolve names the line and column it is written on.

**Affiliations**

- A rank with no title or no description is now reported instead of shipping, so
  a member's standing can no longer resolve to a blank on a sheet or a page.
- A rank level that is not a whole number, and a key a rank does not take, are
  reported too, each naming the line the rank is written on.
- Every problem on one rank is reported at once, so a ladder is fixed in a single
  pass.
- A rank needs only its level, title and description; the lore note is for a
  standing that needs more said about it than a description can hold.
- An affiliation's rank ladder now appears on its page, alongside its offices,
  ordered by level.
- A note's `lore`, `parents`, `domains` and `economy` lists now reach the page
  wherever they are authored, instead of vanishing silently.
- A being's entry in a body states the rung it stands on — an ordinary member is
  1, someone cast out is 0 — and an entry that states none is reported.
- An office is not a rung, so an entry naming a post and no standing is reported
  with the rest of them.
- A body that gives two rungs one level is reported on the second, so what a
  standing is called does not depend on which rung is written first.

**Authoring**

- A note's frontmatter accepts only the documented keys; an unrecognised one is an error at its own line, naming every accepted key and the one it was probably meant to be.
- A page takes its heading from the note's name, so a homepage stating a title any other way publishes the name its package manifest carries.
- Active Effects and document flags are read from the game-system block that carries them, so a note stating either outside one ships a document without them.
- Info boxes, warning boxes and captions can be written again: any note using
  one failed its build with an error about a secret block it did not contain.
- A note may now mix boxes, captions and GM-only sections freely, and a box
  inside a GM-only section stays inside it.
- A `:::` line that closes nothing says so plainly instead of naming the wrong
  construct.
- An image may be sized `full-width`, and a float takes a named corner — both
  always worked and neither was written down.

**Beings**

- A being's complexion can now hold several values, because a face is weathered
  and ruddy at once rather than only one of them.
- Several of them read as one phrase on a sheet or a page — "weathered, ruddy and
  scarred complexion" — rather than saying the word once per value.
- A being may be recorded as `nonbinary`, or as having no gender at all, where
  before only `male`, `female` and `other` were named.
- A frame is `scant`, `light`, `medium`, `heavy` or `massive`. The reference named
  a `heavy` frame `large`, which nothing wrote.
- A being's body and movement are authored under `sohl.system`, and its
  attributes and skills as `sohl.items` entries; a note writing either
  elsewhere in the block is reported.

**Actors**

- An `{#appearance}` or `{#dossier}` anchor written on a heading below the top
  level now fails the build naming the file and the line, instead of compiling
  a blank appearance or biography with nothing to say why.

**Dates**

- A birth or death date written without quotes is reported where a day's
  trailing zero could have been lost, naming both days the value could mean. A
  calendar's epoch and a moon's new day read the same way.

**Definition lists**

- Every package now ships a definition-list style, so a term and its definition
  line up in two columns with the terms sharing one right edge.
- A narrow journal window stacks each term above its own definition instead of
  cramping both into columns, and widening the window restores them.
- A term is bold wherever it appears, so writing one needs no `**` around it.
- Infobox rows in the book sit against the same right edge, with space between
  rows rather than run together.

**Packages**

- `packageBuild.baseStyles: false` declines the shared style for a package that
  wants the surface entirely to itself.

**Named blocks**

- A `:::secret`, `:::info` or `:::warn` block now takes a title of its own, so a
  GM passage can say "For the GM" or "If they ask about the harbour" instead of
  one fixed word.
- A block also takes an id, classes and other attributes, so a note can link to
  one and a package can style a particular kind its own way.
- Without a title a block heads itself **Secret**, **Info** or **Warn**. A
  warning that used to head "Warning" now heads "Warn", and a secret that used to
  head "GM note" now heads "Secret"; writing `title="GM note"` keeps the old
  wording.
- A secret on a web page now opens with its own title rather than the word
  "Spoiler", and carries its kind so a site can style it.
- A block's colours come from a stylesheet rather than from the block itself,
  so a light panel no longer keeps a light background against dark page text.
- A misspelled block name is now reported instead of being left in the page as
  the literal `:::name` an author typed.
- One malformed block no longer stops every other block in the same note from
  rendering.
- A box written inside a GM-only section stays inside it, and a box inside
  another box says so rather than rendering as a muddle.

**Configuration**

- A `compatibility.verified` build below the package's own `compatibility.minimum`
  is now reported instead of shipping a manifest that claims a build was verified
  against a floor it cannot install on.
- The same check applies to a declared system's and a related package's own
  `compatibility`, naming the file and line of the offending `verified`.

### Patch Changes

**Lists**

- A list item opened with `- [ ]` or `- [x]` reads as its own words everywhere
  — on the website, in the compendium, and in the book — never as a checkbox.
- Writing one that way is reported at its own line, naming the ordinary list
  it belongs in.

**Footnotes**

- A footnote referenced inside a box or a caption now prints and numbers with
  the rest of the note instead of showing as literal text.
- A definition written below the top level of a note is reported, as is a
  reference nothing defines.
- A definition no reference uses is reported rather than dropped from the page.

**Named blocks and captions**

- A heading that would open a page of its own is reported when it is written
  inside a box or a caption.

**Headings**

- A heading carrying classes or attributes beside its anchor now anchors on the
  anchor alone, so a link written to it resolves on every surface.
- A Foundry journal and a web page carry a heading's classes and attributes onto
  the heading, and no surface prints the braces.
- A heading whose braces hold something other than an attribute block is
  reported at its own line instead of being typeset.
- `.secret` on the heading that opens a section makes its Foundry page the
  GM's alone.
- A withheld section reads as a spoiler on the web and a labelled block in the
  book, which conceal it rather than withhold it.
- A heading refuses `id=`, `class=` and any key beginning `on`, as a named block
  does, so no note writes an event handler onto a page.

**Page lists**

- A note can now write a page list: name a tag, and the pages carrying it come out as a list of links.
- The list reaches a reader in Foundry, on the website and in the book alike, from the one directive.
- A page joins the list by carrying its tag and leaves by losing it, so a landing page stays true as notes are written.
- A list can print each page's description beside its link, and can be restricted to one note type.
- A tag that no page carries is reported with the tag it looked for, rather than printing nothing.

**Beings**

- A being's `socialTies` map now builds without the two findings it always
  produced, so a patron, friend, dependent, acquaintance, rival or nemesis
  can be written.

## 22.21.0

### Minor Changes

**Standing in a body** — A being's `affiliations` is now a map keyed by the body, and each entry says what the being is there: `rank`, a level on that body's own ladder, and `office`, one of the posts it names. A page prints the standing closing on the body it belongs to — "War Chief, Hárár, of Vrystwald Tribes" — and an office links to the description the body already carries. In SoHL a being now arrives carrying one affiliation item per body it belongs to, standing included.

**Offices read the right way round** — An affiliation's offices each take their own row, with the post's name as the label and its description beside it, and each row can be linked to directly.

### Patch Changes

- Icons drawn with outlines follow the colour scheme instead of keeping a black rim in dark mode.
- An explicitly black outline also moves to ink in light mode, matching the icon's filled shapes.

## 22.20.0

### Minor Changes

- Content checks require characters and NPCs to name an archetype and reject unrecognized archetypes; creatures may omit them.
- Names with unsupported fields now fail validation, and aliases appear beneath the name in infoboxes across published formats.

## 22.19.0

### Minor Changes

**Beings**

- Beings can be described as Commoners, Entertainers, or Guildspeople, and Commoner stands alone when no other archetype fits.

### Patch Changes

- Books place infoboxes after each entry’s authored content, and Foundry journals place each infobox on its own page after the authored pages.

## 22.18.0

### Minor Changes

- Beings use their subtype to choose default art.

### Patch Changes

Being profiles identify each subject as Character, NPC, or Creature from its top-level subtype.

## 22.17.2

### Patch Changes

Being notes can identify encounterable NPCs, playable characters, and creatures with a checked subtype.

**Content notes**

- Notes can carry an additional system-specific block in their frontmatter.

**Content checks**

- Lint and link checks report unresolved references in SoHL system fields.

## 22.17.1

### Patch Changes

**Prose review**

- Prose lint focuses on difficult sentences by default and skips tables and code; simpler-word suggestions remain available on request.
- Prose score reports each note's readability and lets a content package define an advisory range for its writing.

## 22.17.0

### Minor Changes

**Calendar dates**

- Calendar notes anchor their first year to a canonical day, count eras from calendar years, and include an era for dates before year one.
- Named calendar formats control how dates print; the standard format also controls how authored calendar dates are read.
- Calendars can name special days and divide the year into seasons, with those names available in formatted dates.

**Content dates**

- A date written as a year covers that whole year; a written day covers that day, and a clock time identifies a moment.
- Calendar starting days and moon phase references require a day so their dates cannot silently shift to the first day of a year.

## 22.16.0

### Minor Changes

**SoHL API**

- Being summaries are available through the infobox API; the unused being information derivation is not exported.
- Frontmatter dates use canonical days or named calendar dates, with an optional `~` for approximation.
- Calendar dates can be converted to and from the world's canonical dates with `datefrom` and `dateto`.
- Notes can express dates in a chosen calendar, including the appropriate era, in prose and infoboxes.
- Markdown expressions can insert frontmatter values, formatted dates, comparisons, and scalar SQL results.
- Dated office holders are checked for valid terms and overlapping claims.
- A Foundry package must declare a title before its manifest is generated, so the package can be installed.

**Content authoring**

- Notes use braced `key=value` attributes for images, inline icons, SQL tables, and captions; invalid or outdated syntax reports a source location.
- Inline `:::info` and `:::warn` boxes appear in journals, web pages, and books.
- Footnotes and definition lists render in journals, web pages, and books; footnotes appear with the page where they are referenced.
- Content tables use SQL queries; unsupported table directives produce an error.

**Population checks**

- Population checks include figures from dependency packages when their published indexes carry them.

**Publishing**

- Sites and books follow the authored content tree; remove `publish.site` from package configurations, since declaring it now causes a configuration error.

**Books**

- PDF books size raster illustrations for 300 dpi printing, and map backgrounds fill landscape pages.
- Foundry packages must declare their minimum supported core version before a build starts, with one error at the configuration file when it is missing.

**Command line** — Use `package-build` for content checks, compendium builds, websites, books, and release tasks. Update scripts that invoke `content-build`.

### Patch Changes

- Journal links to a package homepage or folder display their names instead of opening a nonexistent compendium entry.
- Lore notes can describe customs such as rites, observances, and other shared practices.
- Captions give tables, figures, code, and prose numbered labels that readers can follow from links. Uncaptioned wide book tables stay after their introduction.
- Beings can name their primary culture directly, and an invalid culture reference receives a clear content error.
- Markdown checks skip installed dependencies even when the package has no ignore file or overrides its markdownlint ignore list.

**Books**

- Inline icons with a named size print at that size in the PDF.
- Draft and unresolved note links display readable status cues instead of HTML markup.

**Project setup**

- Create a content package with website and book targets through `package-build init`, or check an existing package with `init --check`.
- Documentation packages can set `site.title` to build a website without a Foundry manifest.

**Authoring guidance**

- The documentation now gives separate starting paths for systems, modules, and content notes, with a complete note-type reference and worked examples for links, assets, dates, and markup.
- Beings can state height and weight with metric or imperial units, and their appearance displays in feet, inches, and pounds.

**Authoring**

- Analyze one note or a content collection on demand for difficult sentences and simpler word choices, with source locations and suggested replacements.

**Documentation and books**

- The guides are available as a browsable website and PDF book.
- Inline code containing backticks prints correctly in PDF books.

**SoHL content**

- Afflictions can carry an onset macro and outcome traumas into their game documents.
- Skills can adopt parent mastery, while traumas can carry infection, lasting impairment, and treatment modifiers.

**Content builds**

- A missing dependency content index is reported before content processing begins.

**Foundry packages**

- Newly initialized projects clear the package stage before each full build, so renamed or deleted assets do not remain in local packages.

**Content authoring**

- GM-tagged notes stay out of public websites and books and appear in Foundry only through private compendiums.
- Inline SQL counts can be written as words or grouped numerals; invalid scalar results point to their source.
- Site previews resolve links produced by SQL tables.
- Package builds accept npm descriptions without a misleading warning.

**Item descriptions**

- SoHL and HM3 Items now point to the same description page when the note marks it with `{#description}`; existing notes continue to use their first page.
- Project documentation can check its relative links, heading anchors, and index coverage.
- TypeScript declaration checks can validate project files and published entry points.
- Generators can format their output with the destination's Prettier settings.

## 22.15.1

### Patch Changes

**Maps**

- Scene packs build with the default staging directory, and generated map backgrounds point to the correct Foundry package.

## 22.15.0

### Minor Changes

**Place maps** — Site pages, books, and Foundry itinerary Scenes render their maps with the installed build package, without a separate Graphviz installation.

**Regional maps** — Foundry stages authored SVG backgrounds as PNGs without a separate SVG converter.

**Content relationships**

- A being's social ties now reject two entries naming the same target, even when one uses a shorter address.

### Patch Changes

**Content dates**

- Notes can name a calendar era with a short marker such as `VR(720/5/14)`, while canonical dates use year and day of year.

**Place maps** — Books give mapped places a full-page itinerary, and Foundry offers gridless itinerary Scenes with linked place journals.

**Regional maps** — Hand-drawn SVG charts appear in books and use raster backgrounds in Foundry while retaining their stated scale.

**Scenes** — Battle and local maps can use full Foundry Scene exports, with marked pins opening their note's journal pages and asset fixups resolving paths.

**Theatre of the mind** — Image-led maps can create gridless Scenes for narration-focused play.

## 22.14.4

### Patch Changes

**Illustrations** — Named image sizes set the display width on pages and in books. Images without a size use their natural dimensions within the available space.

## 22.14.3

### Patch Changes

Editors can preview a content page from unsaved text, including its tables, links, images, and GM passages.

Setting orientation pages can be authored as setting guides, with the same links, tables, and GM passages as other guides.

**Content authoring**

- Beings can describe defining social ties, and place notes can identify their practical purpose.
- Calendar notes can set their own display formats, and being birth and death dates receive date validation.
- Structured place and affiliation relationships appear as linked rows in the infobox.

**Published output**

- Content indexes identify each system's Actor document separately when a note produces more than one.
- Alternative art builds report image names that have no matching note in the related package.
- Site search archives include every indexed page.

## 22.14.2

### Patch Changes

Lore notes can carry structured event metadata for chronologies.

## 22.14.1

### Patch Changes

Item-field reference pages generated inside content packages pass note validation and formatting checks.

## 22.14.0

### Minor Changes

Content notes accept the documented top-level fields, with clear errors for other keys. Formatting keeps those fields in order and writes YAML collections as short lines or full blocks.

## 22.13.1

### Patch Changes

Content authors can keep pinned document identities and compendium placement alongside shared note facts.

## 22.13.0

### Minor Changes

**Content links**

- Ordinary wikilinks open readable notes by default; image embeds and art fields resolve systemless assets.
- Readable notes use `note` addresses, while explicit game systems select Actors and Items and `none` selects systemless targets.

**Editor navigation**

- Install `@heroiclands/content-language-server` for content note search and navigation in an editor.

## 22.12.3

### Patch Changes

- Content authors can find notes by name, alias, tag, shortcode, or Address and follow references from an LSP-capable editor.
- Editor reference search works without ripgrep installed.

## 22.12.2

### Patch Changes

**Content**

- GM passages in notes appear as secret sections in Foundry journals, expandable spoilers on the web, and labelled notes in books.

## 22.12.1

### Patch Changes

**Content authoring**

- Image embeds and Markdown images accept named size hints, so notes can carry the intended size while their displayed appearance stays the same.

## 22.12.0

### Minor Changes

- **References:** An Address in note data that names no local or declared dependency target now reports an error; missing artwork keeps its fallback warning.

## 22.11.0

### Minor Changes

- **Affiliations:** SoHL common skills link to their exact native Items; authors declare them in the SoHL block, and shared declarations receive an error.

## 22.10.0

### Minor Changes

**Affiliations** — a `seat`, a `parents` list, a `domains` list and a `relations`
map written under `data:` now reach the compiled item, so an affiliation carries
the place its authority sits in, the bodies it answers to, the places it holds
sway over and its standing toward other societies. Every affiliation shipped
these empty whatever its note said, so a setting's compiled packs change without
a word of its content changing, and anything reading those fields — a sheet, a
chat card, a rules outcome — begins seeing them. Every other field the format
maps out of `data:` is read from there too: a gear item's weight, worth,
craftsmanship and durability, an affliction's and a trauma's timed phases, and a
mystery's charges and skill aptitudes. Writing one at its destination still wins.

**Addresses** — a field that points at another note names it by _address_,
written at whatever length says what it means: a note in another package in
full, one in this package by its shortcode alone, with the compiled document
carrying the shortcode the game reads either way. A value naming the wrong kind
of thing now says so, instead of compiling into a reference that resolves to
nothing — a `seat` or a `domains` entry that is not a place, a `parents` entry or
a `relations` key that is not an affiliation, a border's or a route's `to` that
is not a place.

**Art** — `icon`, `tokenIcon`, `bgImage` and `banner` each accept an `icon` or an
`image` address, whichever one they default to, so a deity's profile art can be a
full illustration rather than a game icon. Any other type, an `audio` address
among them, is now an error naming what the slot accepts rather than a silent
fall back to the document's default art.

**Shortcodes** — `assocSkillCode`, `assocAffiliationCode` and `parentSkillCode`
name another item by its bare shortcode, resolved among one actor's own embedded
items, where a qualified value can never resolve. Such a value is now refused
with that reason rather than reported as a dead reference, and no authored value
in any tree carries one today.

**The specification** names three different things where it had one word: an

- Published references identify their complete package and document; authored abbreviations remain accepted and source notes stay unchanged.
- Documentation references open their journals, and native character species text stays independent of shared species lore.
- Content authors receive errors at malformed references and references naming an unsupported kind of note.
- Economy references require an explicit type and accept only affiliations or lore.

### Patch Changes

**Places**

- A border or a route naming a place in another package is written as a _full
  address_; a bare shortcode names a place in the package being built.

## 22.9.2

### Patch Changes

## 22.9.1

### Patch Changes

**A being's age can be computed rather than written.** Beside a dated `born` and no authored `age`, the age follows from the birth date and the package's declared present — a birthday later in the year counts one less than plain subtraction would.

**The present is declared on the world's own `place` note**, in `data.present`. A package that states none computes no age and says nothing about it.

**`content-build lint` warns when an authored `age` disagrees** with what a dated `born` computes to, naming both values; it stays silent beside `born: unknown` or an absent `born`.

**An estimated age keeps its `~` in the compiled document**, with the plain number carried beside it as `ageYears`.

## 22.9.0

### Minor Changes

**Calendars are content, not configuration.** The `calendar:` block retires from `package-build.config.yaml`, and a configuration that still declares it is refused by name.

**A calendar is a note.** A `lore` note with `subType: calendar` states the months it keeps, the weekdays it names, the seasons it marks and the year-counts kept in it, and a date names one of those by writing `<calendar shortcode>.<era shortcode>`. Days that belong to no month are a short month like any other, sitting in the list where they fall in the year.

**The world states its own year.** How long the year is, how the day divides and how the moon moves are written once on the world's own `place` note and on its moon's, so no calendar restates them — and a calendar whose months do not add up to that year is refused, naming the year rather than the arithmetic.

**A body is a place.** `place` gains `celestial`, for something observed from a world rather than located on one.

**A written day is bounded by the month it names.** A five-day month accepts five days and a thirty-day month accepts thirty, in whatever order a calendar keeps them; a package that names no calendar bounds nothing.

## 22.8.0

### Minor Changes

**A being's dates**

- A being says when it was born and when it died: `born:` takes over from `birthday:`, and `died:` sits beside it.
- Either date may read `unknown` where it was never recorded; an absent `born` says the being was never born, and an absent `died` says it is alive.
- `age:` is optional, and is an override — write it only where the number should win over the date, and write it `~34` where it is somebody's estimate.
- A note still writing `birthday:` compiles identically and is told once what to write instead.
- A profile reads its two dates ahead of the line describing the being's appearance.

### Patch Changes

**Dates**

- A package can state how its year is divided — how many months, and how many
  days to a month — and the date it treats as the present.
- A refused `BF`/`AF` date now states the replacement rule instead of a computed value, which was wrong for `AF`.

**The book**

- A numbered or bulleted point whose text runs to more than one paragraph now
  sets every paragraph flush under the point, so it reads as one block hanging
  off its number instead of a stray indented paragraph beneath it.

**A draft entry's notice**

- The sentence sets in italic, with `Draft.` in bold ahead of it, on the page, in a journal entry and on an actor's dossier alike: the entry speaking about its own state rather than about the world.
- In the book the notice's mark sits in a column of its own, so a sentence that runs to two lines sets both of them clear of it.
- The mark is a filled disc with the exclamation knocked out of it, in the book's accent.
- The sentence sets at the size, face and ink of the entry's prose; the rule down its edge and the mark are what set it apart.

## 22.7.0

### Minor Changes

**Draft notes say so.** A note tagged `draft` states that it is unfinished and
that nothing in it is settled, at the head of its compendium entry, on the
character sheet a referee opens, and on its page in the book. A finished note
carries nothing.

## 22.6.0

### Minor Changes

**Compendium content**

- A person or thing with no game-system data no longer becomes a blank
  compendium entry — the note still publishes its page and its journal, so
  somebody can be written without being statted.
- A package carrying data for a game system it ships no compendium for is now
  told so, rather than having it quietly dropped.

## 22.5.1

### Patch Changes

**Unwritten notes**

- A note left unwritten builds: an empty body no longer stops a package
  compiling its packs.
- An unwritten note offers no compendium link, so nothing sends a reader to a
  journal that was never made.

## 22.5.0

### Minor Changes

**Three states of a note** — a note with no body is now a **stub**: it carries

- A page's settlements, deities or characters can be listed with the unwritten
  ones beside the written, and counted by how finished they are — select
  `FROM entries` rather than `FROM notes`, which leaves stubs out as it always
  has.
- A folder note and the homepage are complete with no body, and keep their pages.
- An unwritten note still compiles the compendium document its facts describe.
- `content-build lint` asks a stub for a description, refuses one tagged
  `draft`, and reports a body that says only "TBD".
- Every build now prints how many of a package's notes are full, draft and stub.

### Patch Changes

**Population figures are checked against each other.** A region whose polities
or inner regions count more people than it states, a settlement larger than the
land around it, and a reference page carrying a figure the place's own note
contradicts are each reported while the note is open.

## 22.4.7

### Patch Changes

Every place page that states a border or a route, or is named in one, carries the map from that place: `from-<shortcode>.svg` beside the page and `map:` naming it in the front matter, with every place name on it a link to that place's page. GraphViz draws it; when GraphViz is not installed the site build says so once and writes every page without a map, and `site.maps: false` draws none.

A place's page carries what lies within it and who holds it, and an affiliation's page carries what it holds, read from the `parents` and `domains` the notes already state — a dependency's places and affiliations included. `content-build lint` warns of unheld land: a settlement, site or structure that no affiliation's `domains` names.

A `place` note can state a settlement's market class: `data.market`, a whole number from 1 to 6 beside `population`. `1` is a hamlet, with no market beyond what neighbours trade among themselves; `2` a village and its weekly market; `3` a town with several trades working full time; `4` a market town, its chartered fair and its moneylender; `5` a city, where anything ordinary can be had in quantity; `6` a great city that banks, imports as a matter of course, and is the market from which the other markets buy. The key is optional, and a value off the scale is reported at the line that states it rather than rounded onto a class nobody wrote.

## 22.4.6

### Patch Changes

`content-build map --chart <shortcode>` draws the chart from a place: the map from it at a larger horizon, north up, the hops chaining on as long as none turns back, each place on the ring of its summed days and each hop beyond the neighbours drawn fainter. `--horizon <days>` sets how far the rings reach, a year by default, and a place farther than that is left out.

## 22.4.5

### Patch Changes

A `place` note may state what it is next to and what it is reachable from, as `data.borders` (`{ to, bearing }`) and `data.routes` (`{ to, bearing, mode, days, terrain?, leagues? }`), with bearings from the eight compass points, modes `land | boat | ship`, days from the marker scale `1 2 3 5 10 20 30 45 60 90 180 360` and terrains from a closed registry. `content-build lint` checks that every `to` is a place, that every value is from its set, and that the other note states the pair back — a missing reciprocal is a warning naming both notes, a contradictory one an error. The content index carries both lists, so a dependency's places take part.

**Maps**

- A new `content-build map --tree` draws the containment tree from `parents`, clustered by continent, and reports a place with no parent, a parent no place declares, and a cycle.
- `content-build map --from <shortcode>` draws the map from that place: north up, each neighbour at its bearing and on a ring of its days, places two hops out drawn dimmer.
- `--from all` draws one map for every place with a border or a route, and `--travel` draws the whole route graph.
- The drawings land under `build/map/` as SVG beside their DOT source; GraphViz is needed for this command alone, and its absence is reported plainly.

**Site**

- The rendered site carries a search index, built beside the pages when the site's root files are written and served with them.
- `site.search: false` in `package-build.config.yaml` turns it off.

## 22.4.4

### Patch Changes

Every page a site build publishes carries a `related` block in its front matter — the pages that link to it and the pages it links to, each named once with its title, address and type — which the theme renders as the Related card at the foot of the page. A page nothing connects to carries no block, and the homepage is counted on both sides like any other page.

`changelog group` keeps a hard-wrapped paragraph as one block instead of fragmenting it one block per line, and no longer inserts a blank line under a bold sentence a paragraph continues directly beneath.

## 22.4.3

### Patch Changes

**A new `changelog group` command folds a release's changeset blocks together by their bold label.**
`@heroiclands/package-build/changelog` writes each changeset's summary into `CHANGELOG.md` as its
own block, so three pull requests each touching compendium content leave three separate
`**Compendiums**` blocks instead of one. `changelog group` rewrites the newest release section in
place: every block sharing one label is merged into a single block, bullets kept in their original
order with an exact duplicate kept once, and the merged blocks are ordered by a new
`changelog.labels` configuration key — the unlabelled lead paragraph first, then every declared
label in order, then any undeclared label last with a warning naming it. `changelog check` warns on
a label absent from a declared `changelog.labels` too, so a drifted spelling is caught before a
release ships it.

**A shipped changelog generator writes a release note without a commit hash.**
`@heroiclands/package-build/changelog` is a Changesets changelog generator
whose `getReleaseLine` renders a changeset's summary as a block, verbatim —
no bullet, no indentation, separated from its neighbours by one blank line —
and whose `getDependencyReleaseLine` writes nothing. Point
`.changeset/config.json` at it
(`"changelog": "@heroiclands/package-build/changelog"`) to stop every release
note from carrying a commit-hash prefix.

## 22.4.2

### Patch Changes

- 8dedb23: **A module embedding HM3 spells, invocations or psionics compiles.** A being's
  embedded `spell`, `invocation` or `psionic` reference that names no shortcode
  template and no `data.icon` of its own now takes that subtype's own default
  art — the icon HM3 itself assigns a freshly created item of that kind —
  instead of the build refusing the actor outright.
- 54109cf: **A module embedding HârnMaster 3 weapons compiles.** A being's `(type,
  shortcode)` reference into HM3's one-to-many `weapongear` row resolves when
  its `type` names one of the row's own subtypes — `weapongear` or
  `missilegear` — instead of being refused as ambiguous.

## 22.4.1

### Patch Changes

- 37d874d: Adds `package-build changelog check`, which lints a pending changeset or a
  `CHANGELOG.md` release section for the marks a pull-request description
  leaves behind — a commit hash, an issue reference, a code fence, a
  "Verified" paragraph, a byte or test count, an over-long or nested bullet,
  a stray heading, or simply too many bullets or lines for one entry — and
  refuses to let one merge. The shipped `pre-commit` hook runs it on a staged
  changeset automatically.
- 0007964: **A module that embeds HârnMaster 3 items resolves them from a release that
  stores their shortcodes under the system's own flags.** The actor pass reads
  an item's `(type, shortcode)` address from `system.shortcode` where a system's
  data model declares one, and otherwise from that system's own flag namespace —
  never another system's, so a catalogue extracted for one system resolves
  against its own handles only.

## 22.4.0

### Minor Changes

- 0dec39f: **A package site is its homepage and its pages.** The `type: homepage` note is
  published at `/<package>/` itself — it is written as the mount's `_index.md`,
  and `[[homepage-root|…]]` resolves there — and every other note is one page at
  `/<package>/<type>-<shortcode>/`. Nothing is generated between them: no section
  directory, no listing of a type, no tag page. An index of what a package
  publishes is a `doc` note carrying a content table, authored and linked like
  any other page.
  
  **What a consumer changes**
  
  - Delete `site.sections`, `site.landing`, `site.backfillSections` and
    `site.list` from `package-build.config.yaml`; each is refused by name with a
    message saying an index is a `doc` note.
  - Delete the `landing:` block from the homepage note; it is refused. The
    homepage is a page with a body, and its links are markdown links in that
    body.
  - Delete any root redirect the repository authors itself: `site-root` writes
    `_headers` only — the `noindex` rules, with no `Cache-Control` on the root —
    and removes a `_redirects` left beside the site.
  
  **What stops answering**
  
  - `/<package>/<section>/` for every declared section, `/<package>/tags/` and
    every tag page, and `/<package>/homepage-root/`. The generated Hugo
    configuration disables the `section`, `taxonomy`, `term` and `RSS` kinds on
    every site.
  
  **API**
  
  - `HOMEPAGE_DESTINATION` names the homepage's file; `homepageDestination`,
    `writeSectionLandings`, `sectionFrontmatter`, `pluralTitle`, `landingPath`,
    `redirects`, `HOMEPAGE_ADDRESS_KEYS` and `hasAnyTag` are gone; `headers()`
    takes no package.
    `homepageAddresses` takes the body alone, `hugoConfig` and
    `generateHugoConfig` take no `hasTags`, and `buildSite` reports none.

### Patch Changes

- 6270453: **`content-build docs item-fields`.** The note written under the content tree
  carries a blank line between the frontmatter and the H1, so the page passes a
  consumer's `lint:format` and `lint:item-fields` guards as written, rather than
  leaving the two in permanent disagreement over one file.

## 22.3.1

### Patch Changes

- b2bb2b2: **`content-build docs item-fields`.** A destination under the content tree
  (`assets/content/`) now writes a complete note — `type: doc`,
  `subType: reference`, a derived `shortcode`, `name.full` and `pack: none` —
  rather than a typeless page the content walk silently drops. A consumer
  declares further note frontmatter under `docs.itemFields.frontmatter`,
  deep-merged over the generated envelope; `--check` compares the whole file.
  A destination outside the content tree is unaffected.

## 22.3.0

### Minor Changes

- a79b33a: **A note may declare `pack: none`.** The universal `pack` key accepts one more value: `none` says the note publishes to the site and compiles into no Foundry document. Such a note is walked, published as a page, present in the content index with an address and no UUID, and addressable by wikilink like any other — on the web the link reaches the page, and in a compiled journal the reader gets the link's text with no document to open. Every pack compiler passes over it without a finding. It is accepted only on a type whose sole document is the JournalEntry its prose becomes (`doc`, `place`, `lore`, `scenario`) and refused by name on a type that compiles an Item, an Actor, a Macro, a Scene or an Adventure, naming the document it would drop. It is read per system like any other `pack:`, and a configured pack may not be called `none`.
  
  **`site.trees` and `site.readmeSections` are refused.** A page is a note in the content tree, and there is no second mechanism for mounting a directory of markdown beside it. A configuration declaring either key fails with a message saying so. A package that mounted a directory of pages moves them into `assets/content/` as `doc` notes — each with a `shortcode` and `pack: none` — rewrites their relative links as wikilinks, and declares the section that lists them under `site.sections`. The `sohlKb` site pass no longer rewrites repository-relative links, and its `blob` option has no reader.

## 22.2.0

### Minor Changes

- 241451e: **`schema.json` is a release asset, not a committed file.** `package-build schema` writes `build/schema.json` instead of the repository root, and `--check` is gone — there is no committed copy left to compare against. `package-build release` publishes `schema.json` beside the archive and the manifest, the way it already publishes the content index, whenever the staged tree carries one.
  
  To keep publishing a schema: drop the committed `schema.json` and any lint step that runs `package-build schema --check`; add `{ from: build/schema.json, to: schema.json }` to `packageBuild.assets`, and run `package-build schema` before `package-build assets` in the build chain so the release never ships one older than the source it was cut from.
- 483b630: **`content-build site` refuses to generate a configuration with no `site.assets`.** The theme resolves every relative asset — the brand logo, the 404 hero, every CDN-resolved image — against `site.assets`, and there is no defensible default: a package that built a site with the key absent published every one of those as a broken relative path. Declare `site.assets` — the `https://` host every package's imagery is served from — in `package-build.config.yaml` for any package that publishes a site.
- 985f599: **A package now describes itself once for Foundry and once for the site.** Foundry's package browser wants a pitch — HTML, any length — and a site's `<meta name="description">` wants one plain sentence; deriving both from `package.json`'s `description` forced one string onto both. Declare `packageBuild.manifest.descriptionHtml` in `package-build.config.yaml` for the Foundry pitch (HTML allowed, emitted as the manifest's `description`) and `site.description` for the site's meta description (plain text, required for `content-build site`). `package.json`'s own `description` is read by neither any more — a warning names both keys when one is still declared — and the field can be deleted.

## 22.1.1

### Patch Changes

- f02b25a: **A relationship may declare `contentIndex: false`.** A `requires` or
  `systems` entry naming a package Foundry installs but the content tree never
  cites by wikilink no longer needs a fetched index just to satisfy
  `deps fetch`. `contentIndex` (default `true`) narrows a relationship declaring
  it `false` to the Foundry manifest only: `deps fetch` fetches nothing for it,
  and a wikilink into it fails at the link, naming the key, rather than
  resolving against a stale declaration or an index nobody fetched. It cannot be
  combined with `itemCatalog: true`, which extracts items from the same index
  this declares there is none of.
- 07bf15d: **The generated Hugo configuration emits tag pages for a site whose notes carry `tags:`.** `content-build site` reads whether any note in the tree carries `tags:` and, when at least one does, writes `[taxonomies] tag = "tags"` and `[outputs] taxonomy = ["HTML"], term = ["HTML"]` into `build/hugo/hugo.toml`, and leaves `taxonomy` and `term` enabled among `disableKinds`. A site whose notes carry no `tags:` gets the same configuration as before — `taxonomy`, `term` and `RSS` all disabled, no `[taxonomies]` or `[outputs]` block. `site.hugo.disableKinds`, `.taxonomies` and `.outputs` stay refused under `site.hugo`, each naming this derivation as the source.

## 22.1.0

### Minor Changes

- b0ec919: **The site build generates the Hugo configuration.** `content-build site`
  writes the whole Hugo source tree under `build/hugo/` — a generated
  `hugo.toml`, the content mount at `build/hugo/content/`, Hugo's cache —
  beside the deployment root `build/site/`, and the repository carries no Hugo
  configuration of its own. Every value in the generated file has one source:
  `package.json` (`homepage`, `description`, `author`),
  `package-build.config.yaml` (`packageBuild.manifest.title`, `site.assets`,
  `site.list`, `site.notfound`), the installed `@heroiclands/hugo-theme`, and
  the organisation's brand links and navigation. `package.json`'s `homepage`
  is checked on every site build: it must be
  `https://www.heroiclands.org/<contentPackage>/`.
  
  **`deps fetch` also fetches the navigation.** The header menu every site
  renders comes from `https://www.heroiclands.org/nav.json`, cached under
  `build/cache/navigation/` by `content-build deps fetch` and read from the
  cache by the site build — a cold cache fails naming `deps fetch`, so a
  package with no other dependency now runs `deps fetch` before `site` too.
  
  **To migrate a repository:**
  
  - Delete `site/` and its `.gitignore` entries (`site/content`, `site/public`,
    `site/resources`), and any `packageBuild.clean.extra` entry naming them.
  - Delete `site.out` from `package-build.config.yaml`; the location is fixed.
  - Move the `[params.notfound]` block from the old `hugo.toml` to
    `site.notfound` (`tagline`, `sitenoun`, optional `heroimage` and
    `links[]` of `{title, url, text}`), `params.list.shortcodes` to
    `site.list.shortcodes`, and `params.cdnBaseURL` to `site.assets` where it
    was not already there. Anything else the file carried that the generator
    does not write — `markup.goldmark.extensions.linkify`, say — goes under
    `site.hugo`, which is deep-merged last; every key the generator writes is
    refused there, naming its source.
  - Point the npm scripts at the generated tree:
    `hugo --source build/hugo --minify --gc --cleanDestinationDir` and
    `hugo server --source build/hugo`.
  - Make sure `package.json` declares `homepage`, `description` and `author`,
    and that `@heroiclands/hugo-theme` is under `devDependencies`.
- a5e83fd: **A manifest's `description` comes from `package.json`.**
  `packageBuild.manifest.description` is refused, the same way `id` and
  `version` are — delete it; the manifest carries `package.json`'s own
  `description`.
  
  **`package.json`'s `homepage` and `author` are read and normalised.**
  `homepage` names the address every package's site is served at — an
  absolute URL ending `/<contentPackage>/` — and `author` is accepted in
  either of npm's forms, a string or `{name, email, url}`, and normalised to
  the object form.

## 22.0.3

### Patch Changes

- fd58dc0: **A package may ship assets and compile nothing.** `packs: []` is now a package
  saying it has no documents, rather than one that forgot to say which, and a
  package with no packs needs no content tree — its index is its asset records.
  An alternative-art module is the case: the same addresses another package
  publishes, resolving to different files when it is installed.
  
  A package that _does_ declare packs is unchanged: a missing content tree is
  still a misconfigured path and still fails, and an index that would state a
  package has no content at all is still refused.
- cfdf061: **Two pieces of per-repository tooling move here.** Every site-publishing
  package held its own copy of both, and a copy per consumer is a copy free to
  drift — which is what happened, invisibly, because nobody reads all of them at
  once.
  
  - `packageBuild.assetTransform: svg-theme` names a shipped transform, so an
    icon follows the reader's colour scheme without a module in the repository.
    The value still takes a path, so a consumer with a transform of its own is
    unaffected.
  - `package-build site-root` writes a deployment's `_headers` and `_redirects`:
    indexing suppressed on every host-assigned address, and both spellings of the
    prefix root redirected to the landing with a lifetime on the 301. The package
    name comes from `contentPackage`, which was the only thing the copies actually
    varied.

## 22.0.2

### Patch Changes

- 83fa58e: **A record states `attribution` and `license`, or it is a finding.** The nearest
  provenance record is the whole answer and is never merged with the one above it,
  so a key left out is not inherited — it is absent, and a record stating neither
  would leave every file beneath it with no rights holder and no terms. `source`,
  `ai` and `notes` stay optional, because blank is a truthful answer for each.

## 22.0.1

### Patch Changes

- d049b3e: **A provenance record may state `ai`.** It says whether the file is
  machine-generated, and like every provenance key it is optional — a record that
  omits it is unchanged, and nothing reads it yet. It exists so a package can
  record the fact where the fact belongs, rather than in a key that means
  something else.
  
  **`attribution` is the person, not the tool.** It names whoever holds the rights
  and is legally due the credit. Its description said a tool could go there, which
  is what `ai` is for.

## 22.0.0

### Major Changes

- a278438: **A manifest's `url` is the package's homepage.** It is the Project Homepage link
  a reader follows from the Foundry package listing _before_ installing anything,
  so it answers "what is this?" — which the authored page at
  `https://www.heroiclands.org/<contentPackage>/` does and a source tree does not.
  `bugs`, `manifest` and `download` address release artefacts and stay on the
  repository holding them. The address is derived from the content package rather
  than declared, because the shared site-deploy workflow already publishes there; a
  declared copy would be a second spelling of a settled fact, and the one free to
  drift, since nothing fetches `url` the way Foundry fetches `manifest`.
  
  **Breaking — `releaseUrls` takes `homeUrl`.** A call without it produced a
  manifest advertising `undefined`, so the parameter is required rather than
  defaulted. `packageHomepage` and `HOMEPAGE_ORIGIN` are exported beside it, and
  `packageHomepage` refuses an empty name for the same reason.
  
  **A configuration always names a content package**, so the manifest no longer
  carries the branch that handled one that did not: the content index is advertised
  unconditionally, which is what the comment above it already claimed.

### Patch Changes

- dec6ef4: **A full-page picture prints where it was written** — In the book, an image
  marked as full width now opens the page that follows the prose introducing it,
  with the rest of that prose running below it. It can no longer appear above the
  sentence that points at it, or a page later than the text that follows it.
  
  - _A picture that asks for a float still floats_, which is what a float is for.
  - _A picture taller than the page takes a page of its own._
- 32322bd: **Dependency bumps** — `package-build bump` is described by what it is for: npm
  performs the resolution, so a version whose dependency set differs from the one
  it replaces is taken as correctly as one that moves three lines, while patching
  the lockfile by hand is right only while the two dependency sets match. npm
  writes `package-lock.json` with the indentation `package.json` uses, so a
  formatted manifest yields a formatted lockfile; the bump holds each file to the
  indent it already carries, which is what covers a lockfile indented unlike its
  manifest.

## 21.2.0

### Minor Changes

- 9ccd9e1: **Art and sound have addresses** — A package's pictures and sound clips are now
  addressed the way its notes are. `icon`, `image` and `audio` are types a
  reference can reach, one per tree: `assets/icons`, `assets/images` and
  `assets/audio`. The filename is the name — `anvil.svg` is `icon-anvil` — and the
  directories above it are the package's own business, so a tree can be tidied
  into whatever arrangement suits the people who maintain it without a single
  reference changing.
  
  - _The extension stays out of the name._ Changing a picture from SVG to WebP is
    dropping a different file in place; nothing that names it has to be touched.
  - _Two files cannot claim one name._ A root's names are one list however deeply
    it nests, and the build says which two files collided.
  - _Attribution travels with the file._ Who made it, where it came from and what
    licence it carries are published beside it, taken from the `provenance.yaml`
    nearest the file or from a record written for that one file alone.
  - _A package can lend its art._ Every address says which package holds the
    bytes, so a picture one package ships resolves for another that cites it — on
    the website, in the book, and in Foundry.
  - `packagebuild` is a reserved name, held for the files the toolchain itself
    ships, so no package may claim it.
  
  Fonts are deliberately not addressable: nobody names a typeface the way they
  name a picture, and a stylesheet and a typesetter each want something an address
  cannot give them.
- 888f64a: **An image a Foundry journal cannot serve is refused** — An image in a note's
  body names the package that owns the file, and a journal can only draw one from
  a package the install carries. An address naming a package the build declares no
  relationship with — or `packagebuild`, whose shared banners travel with the
  toolchain and belong to the website and the book — is reported with the file,
  line and column it sits on, and the build stops rather than compiling a document
  whose picture resolves against nothing.
  
  - _Both spellings, one answer._ `![alt](…)` and `![[address|label]]` are one
    image, so an address is refused in the same words whichever way it is written.
  - _`banner:` is where a shared banner belongs._ It reaches the page and the
    book's section plates and no compiled document, so a note plating a section
    with one of the toolchain's banners is doing the right thing.
  - _An address naming no package still passes through._ A URL, a
    protocol-relative `//host/…`, a `data:` URI and a `/`-rooted path reach a
    journal untouched, which is how a note draws core Foundry art or art from a
    package outside this constellation.
- b34686f: **The shared banners can be named from anywhere** — A note borrows one of the
  section banners the toolchain ships by naming it, and nothing has to be declared
  or downloaded first:
  
  ```yaml
  data:
    banner: packagebuild-none-image-skillbnr
  ```
  
  The pictures travel with the toolchain itself, so a package plates a section
  without keeping its own copy and without taking on a dependency on some parent
  system it has no other relationship with. They appear on the website and in the
  book; Foundry installs nothing for them, which is why nothing in a compendium
  ever names one.
  
  `packagebuild` is reserved, so no package can claim the name out from under
  them.
- 9a937e7: **A note names its art, and the art arrives** — The picture a document carries
  is chosen by name now, the way everything else in a note is. `icon` is what a
  directory listing shows beside the name, `tokenIcon` what a token on the canvas
  wears, `bgImage` a map's background, and `banner` the hero image at the top of a
  page. Write the name of the file and the build finds it.
  
  - _The art actually reaches the document._ Every compiled item took its type's
    stock picture whatever its note said; it now carries the one it names, and the
    same goes for a being's profile art, its token and its portrait.
  - _A map is art all through._ Its background, the pictures on its tiles and the
    sound clips placed around it are all named the same way and all resolved.
  - _A being with no picture of its own gets one that suits it_ — a person and a
    creature fall back to different art, chosen from what the note says it is.
  - _A picture one package ships reaches another that names it_, on the website,
    in the book and in Foundry, with each getting the address it serves.
  - _`tokenIcon` unset follows `icon`._ A being naming one picture wears it on the
    canvas too.
  - _A name nothing answers is reported against the note_ rather than quietly
    becoming the stock picture.
  
  A being's portrait is the first image inside its `{#appearance}` section now,
  written in the prose that describes it rather than declared in a field — where
  an author can see it, move it and caption it like any other picture.
- 7661355: **A picture goes where it belongs in the prose** — `![[address|label]]` puts an
  image where it is written, and every surface draws it there: a Foundry journal,
  the website and the book alike. It is the wikilink already in use, with `!`
  meaning _draw it here_ rather than _link to it_, so nothing new has to be
  learned — the same short form, the same way of reaching another package's
  artwork, the same complaint when an address names nothing.
  
  - _The label is what the picture says._ It is the caption in print, and the
    words a screen reader announces when the image does not load. `![[anvil|]]`
    says the picture is decoration and needs none.
  - _It sits where it is told._ An embed takes the same `{…}` an image does — a
    width, a position, or both in either order — and an unrecognised value is
    refused with the file and line it is on rather than quietly ignored.
  - _Only a picture can be embedded._ Naming a character or a skill where a file
    belongs is refused, and the message says to link to it instead.
  - _A being's portrait opens its appearance._ Every creature and every character
    now shows its picture at the top of what it looks like, in the compendium, on
    the page and in the book.
- 84a6715: **Shared section banners** — package-build now ships the thirteen banner images
  many packages draw on, and publishes them to consumers. A package can plate a
  section without keeping its own copy, and without declaring a dependency on some
  parent system or module to borrow one.
  
  They are licensed CC-BY-SA-4.0, recorded beside them.
- 0c10ba5: **Everything a being carries now has a picture** — Gear and skills written out
  inside a being's note, rather than copied from the catalogue, reached the sheet
  with no artwork at all. They carry art now, by the same two rules everything
  else does.
  
  - _An item can name its own._ Write an icon under `data:` and the sheet shows it.
  - _And it takes one when it names none._ A whetstone somebody wrote out by hand
    gets the picture every other piece of miscellaneous gear gets, instead of a
    blank.
- fc33f24: **The book sets in the faces the build carries, not the ones the machine has.**
  Headings, running heads, table labels and captions are set in _Libertinus Sans_
  — the toolchain ships it, so a book sets the same way on any machine, and the
  sans no longer comes out in the body face because nothing could resolve it.
  _Libertinus Mono_ is shipped beside it for a package that sets its code spans in
  it; the default mono is unchanged.
  
  **A face that resolves to nothing is reported.** A compile that cannot find a
  family still writes a book, set in whatever the fallback reached — a wrong face
  that nobody sees. The compiler's warnings are now findings like any other, with
  the file, the line and the column.

### Patch Changes

- d2d029a: **A system panel says what the module actually ships** — A page's SoHL or HM3
  box reads _Not available_ only where that system really has no document for the
  note, which is what a reader acts on.
  
  - _A note need not name a system to have one._ Where the whole of a subject
    lives in its own fields — an affiliation, a being written without system
    detail — the panel now carries the subject's fields instead of claiming the
    page is outside the system's reach.
  - _A system the module ships nothing for still says so_, on every page that
    could have carried it.
- 9d4ba48: **Content format** — A map names its art the way every other note does. Its
  background is `bgImage`, an `image` address; a tile names its art with `image`
  and an ambient sound names its clip with `audio`. A map carries no `img` — a
  Scene has no such field.
- acea050: **Content format** — The specification describes art as addresses rather than
  file paths. A note names its artwork with a wikilink address, an asset lives at
  an address that holds exactly one file with the extension outside the name, and
  `icon`, `image`, `font` and `audio` are types a link can reach like any other.
  
  - The five art slots are `icon`, `portrait`, `tokenIcon`, `bgImage` and
    `banner`, each a wikilink field with its own default type.
  - An image in a note's body is written `![[address|alt text]]`, an empty label
    marking it decorative.
  - `packagebuild` is reserved, so any package can name a shared section banner
    without declaring a dependency to reach it.
  
  The build reads art as file paths, so it refuses a tree written to this
  specification. The specification is the target; the build is what runs today.
- 60815eb: **A lint finding opens where it says it is** — Every path a content lint prints
  is relative to the directory the command was run from, so one `content-build
  lint` run reports every finding in the same shape and each one opens in an
  editor, a CI annotation or a `$EDITOR +line` jump.
  
  - _Characters, icons, raw HTML and image directives_ report the note's path the
    way the address and frontmatter rules beside them already do.
- 7d79e70: **Content format** — A being's portrait is a picture in its prose, not a field.
  It opens the note's `{#appearance}` section — the **lead image** — and
  `data.portrait` is gone:
  
  ```markdown
  # Appearance {#appearance}
  
  ![[branwldrgr|Brànwâal Dôrgaar]]{float: top-left}
  ```
  
  Nothing about that embed is special: it is an ordinary embedded image with an
  ordinary directive, and the strictness is the convention that the portrait opens
  the section, so every being note reads the same way. The section matters as well
  as the order — `{#appearance}` is what becomes an actor's appearance, so a
  picture above that heading reaches no document. An author can move it, caption it
  or drop it like any other picture.
  
  Four art slots remain — `icon`, `tokenIcon`, `bgImage` and `banner` — each
  naming art that a document field needs. An embed also takes the same `{…}`
  directive an image does, so a float or a width applies to either.
- d6d837c: **Content format** — An asset's address is derived from where its file sits.
  Three roots, one per type — `assets/icons`, `assets/images` and `assets/audio` —
  and any file with a matching extension anywhere beneath one is an asset of that
  type, however deep. The filename is the shortcode, the
  extension is not part of the address, and the directories in between are the
  package's own business.
  
  A root's shortcodes are one flat namespace, so two files under one root sharing
  a basename are a build error naming both. Across roots they are different
  addresses: `icon-anvil` and `image-anvil` name different pictures for different
  purposes.
  
  A font is not an asset and has no address. Nothing names a typeface the way a
  note names a picture, and neither consumer of a font could use an address
  anyway: a stylesheet wants a relative `url()` and the book wants a family name.
  Fonts stay ordinary files a package ships and points a tool at.

## 21.1.0

### Minor Changes

- 7577722: **Headings in the book**
  
  - A heading is set by its depth rather than every heading alike: a note's top-level heading opens large, keeps its underline and takes a clear run of space above it, and each level beneath is smaller and separated by space alone.
  - Headings set in the sans face and in the case they were written in, so a section reads as words rather than as tracked capitals. A book that names no sans face still sets them in its book face, exactly as before.
  - A parent section and the sections inside it can be told apart at a glance, without reading the words.
- 57fee4c: **Infobox panels in the book**
  
  - Each panel is drawn as a closed box — a light border on all four sides over a tint a step below the paper — so a page carrying Profile, system and appearance panels reads as a stack of cards rather than a run of rules.
  - Skill and equipment groups stand apart from one another, so a group that wraps onto a second line is no longer mistaken for the start of the next one.
  
  **Naming the systems**
  
  - The system panels are titled _Song of Heroic Lands_ and _HârnMaster 3_ in full, in the book and on the web, in place of the abbreviations.

### Patch Changes

- 705cdc8: **The book** — an entry's first paragraph sets like any other. A raised opening
  letter is something a note asks for, not something the book decides on its
  own, so nothing raises one.

## 21.0.0

### Major Changes

- 742861f: **A pathname names the package that owns the file, and every surface derives its
  own address from it.** A note states a file once — `img:`, `data.portrait:`, a
  map's background, overlay, tile textures and ambient sounds, and the address of
  every image in a body — and four surfaces resolve it: a Foundry install, the
  repository's own tree, the website, and the book. The website used to publish
  the address exactly as authored, so a picture that appeared in Foundry and in
  the book 404'd on the page.
  
  **What a pathname looks like now**
  
  - `images/map.webp` — a file **this** package ships.
  - `sohl/assets/icons/noun/shield.svg` — a file the `sohl` package ships. The
    first segment is the **content package**, never its Foundry id: `thalorna`,
    not `sohl-thalorna`.
  - An absolute URL, a `data:` URI, a `//host/…` or a `/`-rooted path passes
    through untouched on every surface, which is how a note addresses core Foundry
    art or a package outside this constellation.
  
  `thalorna` writing `images/map.webp` publishes
  `modules/sohl-thalorna/assets/images/map.webp` in Foundry,
  `https://cdn.heroiclands.org/thalorna/images/map.webp` on the web, and a copy
  staged at `assets/images/map.webp` in the book.
  
  **What every consuming repository must change**
  
  - **Convert authored pathnames.** `systems/sohl/assets/X` becomes
    `sohl/assets/X`, and `systems/hm3/images/X` becomes `hm3/assets/images/X`.
    A Foundry-spelled pathname is now refused with a located error naming its
    replacement, so nothing converts silently and nothing is missed.
  - **Set `site.assets`** in `package-build.config.yaml` to the host the site
    serves imagery from. A package-owned image on a page with none set is an
    error naming the key.
  - **HM3 serves its pictures from `assets/images/`.** The default art this
    toolchain pairs with each HM3 item type addresses them there.
  - **`DEFAULT_ITEM_ART` holds pathnames, not install paths.** A runtime reading
    the map directly resolves the pathname for itself.
  - **A package addressed by a pathname must be one the build knows** — its own,
    a game system it compiles content for, or a package under `relationships`.
    Where another package's content name differs from its Foundry id, say so with
    `relationships.<kind>[].contentPackage`.
  
  `banner:` is unchanged, and still not a pathname: it names a hero image on the
  site's own asset host, reaches no compiled document and no book, and the Hugo
  theme resolves it.

### Minor Changes

- 0d83c42: **Beings**
  
  - A being note says what kind of being it is — `character` or `creature` — as a
    tag, declared alongside the stations, the place kinds and `draft` that a note's
    tags are already checked against.
  - A being is one or the other. A note carrying both is refused, naming the note
    and the line, because two answers to one question are no answer. A being
    carrying neither is left alone, so a setting part-way through classifying its
    cast still builds.
  - A misspelt kind is caught the way a misspelt `village` already is: a query for
    the characters in a setting does not find `charcter`, and the list it returns
    still looks complete.
- 841b98b: **`package-build bump` takes a newer first-party release without reformatting
  the lockfile.** Run it with no arguments to move every `@heroiclands/*`
  dependency to its newest published version, or name the packages to move; add
  `--check` to see what would change and write nothing.
  
  npm does the resolving, so a version whose dependency set differs from the one
  it replaces is handled as correctly as one that moves three lines — and then
  both `package-lock.json` and `package.json` are restored to the indentation they
  already used. That is the part worth having: every repository consuming this
  toolchain writes its lockfile with four spaces and prettier-ignores it, npm
  rewrites it with two, and a three-line version change arrives as a whole-file
  reformat nobody can review.
- 5d46b86: **The page**
  
  - Every entry now opens a page of its own, under a full-bleed plate carrying the section it belongs to above its name. A wrapped name grows the plate rather than pushing that line off the top of it.
  - A section opens a page of its own too, plated to twice the depth, so the book reads as parts rather than as one continuous run.
  - The body is set in two columns, on cream stock in dark ink with rust rules. A note's `description:` sets as an epigraph under the plate, and the prose opens on a raised capital.
  - A running foot carries the section, an ornament and the folio, so a page found by chance says where it belongs.
  - A page number in the contents now points at the first page of the thing it names.
  - Columns are print's alone. The website keeps one measure.
  
  **Tables and wide content**
  
  - A table of more than three columns is set across the page instead of crushed into a column: floated over both where it fits a page, and given single-column pages of its own where it does not.
  - A narrower table sets in the column measure and carries its header onto every page and column it spills onto.
  
  **What a section can say about itself**
  
  - A section may name the banner its plate is drawn over, the line printed above each entry's name, the name the running foot carries, and how many columns its pages are set in. Everything beneath it agrees unless it says otherwise.
  - A section that names no banner still gets its plate, its kicker and its title. A banner that cannot be read is reported.
- 790d7ab: **An image says how wide it is and where it sits, once, in the note.** A
  markdown image can carry a directive in the curly-attribute convention Pandoc
  and Kramdown use, and the book, the website and a Foundry journal page each
  honour it:
  
  ```markdown
  ![Brànwâal Dôrgaar](images/beings/branwldrgr-portrait.webp){float: top-left}
  
  ![Map of Thalorna](images/maps/thalorna.webp){.full-width}
  ```
  
  - **Width is a class**, and the ordinary width carries no marker — `.full-width`
    is the only one there is. One column in the book, the text measure on the
    website and in a journal page.
  - **Position is `float:`**, taking `top-left`, `bottom-left`, `top-right`,
    `bottom-right` or `center`. The website and Foundry wrap text around it; print
    cannot wrap around a shape, so a float there occupies the measure and only the
    top-or-bottom half of a position has an effect.
  - **An image is a block** — it stands alone in its paragraph — and its **alt
    text is the caption**, drawn under the picture on every surface.
  - Both vocabularies are **closed**. `{.fullwidth}`, `{width=800}` and
    `{float: middle}` are refused by `content-build lint`, located by file, line
    and column, and they fail the run: an unrecognised value rendering as the
    ordinary width looks exactly like a directive that worked. Nothing beyond the
    two vocabularies and the address reaches emitted markup.
  
  **The book prints pictures.** An image authored in a note is copied into the
  output directory and set at the measure its class names, where it used to reach
  the page as italic alt text. An address naming a file the package does not ship
  prints its caption alone and is reported.
  
  **A body image's address follows the `img:` rule** — its first segment says
  which package owns the file — so `images/map.webp` reaches a journal page as
  `modules/<package>/assets/images/map.webp`. The website passes an address
  through as authored; one that has to resolve there is written as a full URL.
  
  _Styling the two HTML surfaces is each surface's own: a figure carries
  `note-image`, plus `note-image-full-width` and `note-image-float-…` from the
  vocabularies._
- 086fbb4: **Infoboxes**
  
  - Every entry now opens with a summary panel: the subject's own facts first, then one panel for each game system the note reaches.
  - A gear item's price, weight and durability reach the panel whichever way the note states them, each with its unit on it — 160d, 1.1 lbs.
  - Armour states all four protection aspects, an unrated one reading `0`; a weapon states its strike modes one per line, with `—` where a value was never given.
  - A being's system panel gathers attributes, skills, mystical abilities and equipment, each a section that stays whole when the panel breaks across a page or column.
  - Skills group by the family each skill note declares, and equipment by what the gear is. A projectile states what it hits for.
  - Rows are labelled for a reader rather than named after the field behind them, and the panel says what the note says and nothing else: a value the system would have assumed anyway is left off, and so is a word standing in for an unset one — no more _Potency: Na_, and a strike mode that rolls no damage says so rather than printing a die nobody can roll.
  - A system panel is never a heading over nothing. One reads _Not available_ where the system produces no document for the note; one that produces a document but adds nothing to the profile says so. A system with no such concept draws no panel at all.
  - The panel carries no picture. An image belongs in the note's text, where its position decides what comes after it.
  - On the web and in Foundry each panel is a disclosure a reader can fold away, open to begin with, so several stack without burying the prose. In print they simply flow.
  - What a panel holds is settled once and drawn the same way in the book, on the website and in a compendium journal — and a field added to a note type appears in all three without further work.
  
  **Content format**
  
  - The specification now describes the infobox: where it sits in each medium, the rules that hold everywhere, which fields each panel carries, the three things a system panel can say, and the shape a page publishes it in.

### Patch Changes

- 841b98b: **A being that declares no `sohl:` block no longer takes the site build down.**
  `content-build site` failed with `unacceptable kind of an object to dump [object
  Undefined]` for any `type: being` note whose front matter carried no `sohl:` key
  at all, and the throw aborted the entire run rather than the one page. A note
  carrying `sohl: null` had always been fine, so the failure only appeared once a
  tree removed the empty key rather than emptying it. Both shapes now publish the
  same page. Fixes HeroicLands/package-build#478.

## 20.7.0

### Minor Changes

- 6c10f17: **A `trees` entry's pages stay where their tree mounts them** — declaring
  `subType` on a note inside `site.trees` no longer moves its published address.
  A `subType` classifies a page for the site index; it never routed a tree
  page's URL to begin with for a note that left it unset, and now it does not
  for one that sets it either. A site that already worked around this by
  avoiding `subType` on its tree notes can declare it again: those pages move
  back under the tree's own section on upgrade.

### Patch Changes

- 72daae4: **A being that declares no `sohl:` block no longer takes the site build down.**
  `content-build site` failed with `unacceptable kind of an object to dump [object
  Undefined]` for any `type: being` note whose front matter carried no `sohl:` key
  at all, and the throw aborted the entire run rather than the one page. A note
  carrying `sohl: null` had always been fine, so the failure only appeared once a
  tree removed the empty key rather than emptying it. Both shapes now publish the
  same page. Fixes HeroicLands/package-build#478.

## 20.6.0

### Minor Changes

- a2742cc: **PDF book outline** — a book's printed table of contents now lists only the
  sections its document tree declares; every note stays reachable from the PDF
  bookmarks panel, titled from its own name, without also cluttering the printed
  contents. A note's own body headings never surface on either surface, so a note
  opening with a heading that repeats its own title no longer shows a duplicate
  entry in the sidebar. Every heading — printed, bookmarked or neither — is still
  a working link target, including one an author never gave an explicit anchor.

## 20.5.0

### Minor Changes

- cbe3266: **A reference for every subpath entry this package exports**
  
  `docs/api.md` documents the whole programmatic surface — `engine`, `sohl`
  and `hm3` included, on the same footing as the packaging half — organized by
  how a consumer imports it: signature, what it returns, and when to reach
  for it, with a runnable example per subpath. Most of it is pure — source
  text or already-loaded data in, findings or values out, leaving discovery,
  I/O and reporting to the caller — and the reference names the handful of
  packaging functions that necessarily touch the filesystem or a subprocess.
- 8e2b5d3: **A key-by-key reference for `package-build.config.yaml`**
  
  `docs/configuration.md` documents every top-level key, every nested key, its
  type, whether it is required, its default, and the exact message an author
  sees when a value is wrong — quoted from the validator, so the error a build
  prints is searchable against the page that explains it.
  
  It also documents the values a repository never writes: `rootDir` and
  `foundryPackage` are derived from where the file sits and from the adjacent
  `package.json`; `stats.systemVersion` is derived from `package.json` or from
  `systems:`; `itemBuilders` accepts a registry name (`sohl`, `hm3`) in YAML,
  resolved before validation. Authoring the first three directly is refused,
  with the message that says so.
  
  `packageBuild:` — the section `@heroiclands/package-build`'s own packaging
  half reads — gets the same treatment: staging assets, the manifest
  pass-through and the keys it derives and refuses to have overwritten, the
  localization coverage settings, the container and end-to-end test
  configuration.
- cc3d90b: **The content tree publishes as a book**
  
  A third surface beside the compendium packs and the website: one searchable,
  bookmarked PDF, built by `content-build pdf` and attached to a release by
  `package-build release`.
  
  **A book is a selection, not a rendering of everything.** The packs and the site
  publish the whole tree; a book is a declared structure whose leaves pick notes
  out of the corpus with a `WHERE` clause, interleaved with prose that need not be
  in the tree at all. `pdf.document` names that structure.
  
  ```yaml
  pdf:
    title: The Hârn Ensemble
    document: book.yaml
    fonts:
      serif: Libertinus Serif
      mono: DejaVu Sans Mono
  ```
  
  **`publish.site` decides whether one is built, and it is the only switch.**
  `content` builds a book; `homepage` does not — the same fence that stops the
  tree being walked for pages stops it being walked for a book, so the four
  packages that publish only a homepage cannot start emitting a content document
  because a `pdf:` block appeared. A package with no block, no tree, or no
  compiler builds nothing, says why, and exits 0.
  
  | Property                | How it is got                                                       |
  | ----------------------- | ------------------------------------------------------------------- |
  | Searchable              | Real text; every embedded font carries a `ToUnicode` map.           |
  | Bookmark outline        | Every section and entry is a heading, so the sidebar is the way in. |
  | Page-numbered contents  | Shallower than the bookmarks — 2,500 entries would be 40 pages.     |
  | Repeating table headers | A property table spilling a page keeps its column names.            |
  | Internal references     | A wikilink between two notes of the book resolves inside the PDF.   |
  | External references     | A cross-package link, or a note not selected, stays a URL.          |
  
  **Typst is a binary, not a dependency.** It is found on `PATH` or named by
  `pdf.binary`. Bundling a native compiler would put a platform-specific artefact
  in the dependency tree of three repositories, only one of which is mostly a
  book. A missing binary is a finding, and the `.typ` source is written anyway.
  
  Proved against `harn-ensemble`: 2,517 entries, 1,270 pages, 10,421 outline
  nodes, 34 seconds, no findings.
  
  Additive — a package that configures no `pdf:` block is unaffected.
- c9dfa50: **A `doc` has two more genres to choose from**
  
  `subType: howto` and `subType: concept` join `rules`, `userguide` and
  `reference`:
  
  - **`howto`** — a task with an outcome, written as the steps that reach it.
  - **`concept`** — an explanation of how something works and why it is shaped
    that way, read to understand rather than to follow.
  
  Between them they cover the prose a package writes about itself, which had no
  genre to declare and was left to a directory name to imply.
  
  `subType` stays _a genre and only a genre_: it says what kind of page this is,
  never who reads it. A page written for a developer is a `howto` or a `concept`
  like any other, and the audience is the section it sits in.
  
  Both spellings are one word, as `userguide` is: a `subType` is held to the
  address charset, so `how-to` is refused for its hyphen.
- 00ce257: **A package that publishes documentation**
  
  `packageKind` takes a third value, `documentation`: a package that publishes a
  website and the book built from the same notes, and compiles no Foundry
  documents at all. `systems` and `modules` say where Foundry installs a package;
  `documentation` says it installs nowhere.
  
  ```yaml
  contentPackage: toolkit
  packageKind: documentation
  
  publish:
    site: content
    address: { prefix: guide/ }
  
  site:
    out: site/content
  ```
  
  `publish` is required, and `site: content` — publishing the tree is the whole of
  what the kind does, and `content` is also what builds the book.
  
  **What it refuses, by name and with a locator.** `packs`, `itemBuilders`,
  `docs`, `compatibility`, `relationships`, `systems`, `requiresSystem`, `stats`
  and `foundryPackage` each describe a Foundry package, so each fails at load
  naming the key and the line and column it was written on, rather than being read
  and ignored. `packs` is otherwise still required to declare at least one pack.
  
  **What follows from the kind.**
  
  - _No manifest, and no compile._ `package-build manifest` refuses rather than
    writing a `module.json` for a package Foundry never installs. The compile
    passes refuse too, rather than exiting 0 having compiled nothing.
  - _No Foundry ids to author._ A note's id is derived from its address, and no
    pass here asks for a pinned one.
  - _`doc` and `homepage` are the whole vocabulary._ Every other note type exists
    to become a Foundry document, so a note carrying one has no destination;
    `content-build lint` reports it at its `type:` line.
  - _No asset root._ `assetRoot` and `foundryPackage` resolve to nothing, so a
    note's `img:` names the owning package (`systems/…`, `modules/…`) or a URL.
    A path this package would have to serve itself is refused.
  - _A content index all the same._ `content-build content-index` emits
    `<contentPackage>-metadata.jsonl` as it does everywhere else, so another
    package can resolve an address into this one.
  
  Systems and modules are unchanged: the asset root, the `_stats` stamp and the
  pack requirement all behave exactly as before.
- 46d6de3: **Getting started** — `docs/getting-started.md` walks an empty directory to a
  package that builds: identity, configuration, a first note, the checks, the
  compiled packs, the manifest, the content index and the release archive. Each
  step says what it produces and how to tell it worked, with the output it
  actually prints. It was written by walking it.
  
  **Project setup** — `docs/project-setup.md` covers what a repository carries
  beyond the build configuration: `package.json` and what each script in the chain
  is _for_, the shared Prettier re-export and what `.prettierignore` is really
  guarding, the packaged git hooks and their per-hook switches, `.changeset/` and
  the four settings that are decisions rather than preferences, the label registry
  pair, and the directory layout — what the build reads, and everything it writes
  under `build/`.
- f9e0e27: **`content-build pdf --version` is now `--book-version`.**
  
  `--version` collided with yargs' own reserved top-level `--version`, so the
  option could not actually take a value — passing one failed with
  `Unknown argument`. `--book-version` stamps the title page and the file name
  exactly as before; the plain `content-build --version` answers this package's
  own version, unaffected.
  
  **A thrown error from `content-build pdf` no longer crashes with a
  `ReferenceError`.** It now reports the same located diagnostic and non-zero
  exit every other command's catch block produces.
- a6c77d2: **A guide to reading this toolchain's diagnostics**
  
  `docs/diagnostics.md` explains the `file:line:column: severity: message` form
  every warning and error carries: why a field is dropped rather than guessed,
  why both severities print to stderr, how a configuration error is located,
  and which commands fail a run on an error-severity finding. It closes with a
  runnable example that parses a command's output programmatically.
- 51e334a: **A full command reference**
  
  `docs/commands.md` documents every command both binaries expose — `package-build`
  and `content-build`, 25 commands between them — with what each reads, what it
  writes, its options and their defaults, its exit codes, and a worked example.
  
  Several corners never had a home before this: `content-build pdf`, and the
  options `--coverage`, `--doc`, `--fields`, `--id`, `--references`, `--registry`
  and `--root`.
  
  The document is checked against the actual `yargs` definitions in both
  binaries, so an option or an action added to either one and left undocumented
  fails the build.

### Patch Changes

- 6e80fbd: **`content-config.mjs`'s own documentation now matches what `defineConfig` accepts**
  
  The worked example at the top of `content-config.mjs` — and its `.mjs` twin in
  `CONTENT.md` — authored `stats.systemId`, a key `defineConfig` refuses as
  derived. Both now carry only what loads.
  
  The `contentPackage` refusal, and the sibling refusal for a section's
  `listType` / `listSubType`, named the wrong character class — `[A-Za-z0-9]`
  when the enforced charset is lowercase only. Both now say `lowercase
  alphanumeric` and print the pattern actually enforced, so an author who writes
  `contentPackage: PackageBuild` is told what is wrong with it rather than sent
  looking for a character they do not have.
- bd6c20b: **`docs/configuration.md` now matches `packageKind: documentation`**
  
  The configuration reference names all three `packageKind` values —
  `systems`, `modules` and `documentation` — in the summary table and in the
  `packageKind` section itself, and states which keys a `documentation`
  package requires, which it refuses (quoting each located refusal message
  verbatim), and how `foundryPackage`, `assetRoot` and `stats` resolve for it.
- fb04049: **`content-build docs item-fields --check` reports a stale page in the located form**
  
  The stale-page diagnostic now starts with the file's path, unprefixed by a
  timestamp — matching every other located failure this command line emits, and
  readable by the same tools that already parse the rest of them.
- 46b39ef: **The published types match the code they are generated from**
  
  The `.d.mts` files ship with `@heroiclands/package-build` and are generated
  from the JSDoc, so a block that is not the one belonging to a symbol ships as
  that symbol's type. `packRelease` now declares the `pdf` option it accepts and
  the `pdf`, `pdfFindings` and `pdfSkipped` fields it returns; `buildSite` and
  `expandNoteTables` declare `sqlTables`; a compiler's `resolveEmbedded`
  declares `modelPackage`; and `expandContentTables` declares the `warnings` it
  returns and the `column` on every error entry. Type-checking the whole
  published declaration surface is clean.
  
  **Every exported symbol carries documentation of its own**
  
  `NOTE_VOCABULARY`, `DECLARED_TAGS`, `buildIndexRecord`, `collectContentIndex`,
  `expandContentTables`, `walkMarkdownTree`, `declaredPredecessors` and the seven
  pack compiler classes each describe what they take and what they return, so
  hovering one in an editor answers the question asked of it.
- de54d45: `docs/commands.md` reads as a manual page. Every command carries the same
  labelled sections — **NAME**, **SYNOPSIS**, **DESCRIPTION**, **OPTIONS**,
  **EXIT STATUS**, **EXAMPLES**, **SEE ALSO** — in the same order, so jumping to
  the right command means jumping to the right label. **SEE ALSO** cross-links
  the commands that answer a related question, and every command that emits
  findings or reads a configuration key now points at _Diagnostics_ or
  _Configuration_ directly.
  
  `package-build lang check` / `coverage` / `hardcoded` and
  `content-build content-format schema` / `fields` / `notes` each get their own
  section, rather than sharing one.
- 40fcc1a: **A frontmatter reference resolves in any package the tree can reach.**
  
  A `ref:` field — `parentSkillCode`, `assocSkillCode`, `assocAffiliationCode` —
  holds a shortcode, not an address. The system persists it as written and looks
  it up at runtime among the items embedded on one actor, and an actor assembled
  from several packages carries their items side by side. So the reference check
  now asks only whether _any_ reachable package declares the `type`/`shortcode`
  pair: local notes first, then the fetched dependency indexes, with package and
  system wildcarded.
  
  This is the rule for a reference alone. A wikilink is unchanged — its target is
  a document to point at, so an omitted package still means this one, and reaching
  another package still requires the fully qualified form.
  
  A tree whose references name a parent in a dependency saw every one of them
  reported:
  
  | note                    | `sohl.parentSkillCode` | before       | after                      |
  | ----------------------- | ---------------------- | ------------ | -------------------------- |
  | a language skill        | `lang`                 | no such note | resolves in the dependency |
  | a spirit specialisation | `spirit`               | no such note | resolves in the dependency |
  
  A reference naming a shortcode no package declares is still an error, and the
  value a note writes is still the value its document carries.
  
  `buildLinkIndex` gains `referenceHit(target)`, which is what performs this
  lookup.
- a331709: **The address-segment charset is documented as lowercase, matching what it enforces.**
  
  Comments, JSDoc and the reference documentation described `contentPackage`,
  `type`, `subType` and `shortcode` as `^[A-Za-z0-9]+$` or plainly "alphanumeric",
  which reads as case-insensitive. The charset every one of them is held to is
  lowercase-only, and the wording now says so — in prose and in the refusal
  messages an author hits when a value breaks it.

## 20.4.0

### Minor Changes

- 7b24587: Four rules, all of them about a note being renderable into a book.
  
  **A package declares its own icons**, through a new `icons:` configuration key
  validated when the configuration resolves. See the entry below for the shape it
  settled on.
  
  **Raw HTML in a note's prose is reported.** There is no route from `<p>` to a
  PDF: the packs and the website pass HTML through, and Typst is handed markdown
  and knows none. A fenced block or a code span is an example and is not
  reported. A warning, like the checks beside it.
  
  **A note may not author a key the compiler derives.** `sohl.system.docHtml`
  holds the `@UUID` of the JournalEntry the note's prose compiled into, and the
  compiler writes it unconditionally — so an authored one is overwritten, or ships
  prose where every reader expects a pointer. Each pass declares its own derived
  keys, so the rule is the general one rather than a list of names.
  
  **A SQL table selecting nothing renders its header and rule** rather than
  nothing at all. The finding is the point, not withholding the output: a heading
  with an empty table under it says the query ran and matched nothing, where a
  heading with nothing under it reads as a page that failed to build.
- 7695b06: **The icon registry belongs to the consumer, not to the toolchain.**
  
  `DEFAULT_ICONS` and `ICON_FAMILIES` are gone. A package declares both halves —
  the fonts it ships and the names it draws from them — in its own `icons:`
  configuration, and a package that declares neither names no icons at all.
  
  A registry entry is a promise that a glyph will render, and only the package
  shipping the font can keep it: the Game-Icons webfont is built by a consumer
  from its own templates, and Font Awesome reaches neither the knowledgebase nor a
  printed page unless somebody puts it there. A shipped table would also be one
  game system's vocabulary — `victory-star-tester` means nothing to another system
  compiled by this same toolchain. What is shared is the mechanism: the `:icon-…:`
  syntax, resolution, rendering, and the checks.
  
  The value is either the registry inline or a **path to a file holding it**:
  
  ```yaml
  icons: assets/icon-registry.yaml
  ```
  
  The file form is what a real package wants, because a registry is derived from
  what the interface actually draws — so it is generated, and a generated document
  inlined into a hand-edited configuration conflicts on every regeneration.
  
  A **family** declares its class prefix and the weights it ships. A style is
  checked against that list rather than against Font Awesome's three, so a font
  with five weights or none is describable. An entry may declare `fixedWidth`,
  which emits `fa-fw`: whether a glyph needs a full advance to sit in a column of
  controls is a fact about that glyph, so it belongs to the table rather than to a
  note's use of it.

### Patch Changes

- 05fdfa7: Drop history, issue references and hand-counted values from the comments and
  the shipped documentation.
  
  A comment citing the issue it came from tells a reader nothing they can act on,
  and a rule explained by narrating the shape it replaced buries what is true now.
  Both are removed throughout `engine/`, `sohl/`, `hm3/`, `bin/`, `ci/`, the test
  suites and the reference docs; the reasoning survives, stated in the present
  tense.
  
  `MIGRATING.md` is deleted and drops out of the published `files`. It carried
  upgrade instructions for 15.0.0 down to 3.0.0, and no consumer is below 18.
  
  `CHANGELOG.md` and `CHANGELOG-content-build.md` are untouched — history belongs
  in them.
  
  No behavior changes.

## 20.3.1

### Patch Changes

- 43188f2: A registry entry can now name an icon family, so a package that draws from two
  of them can say so.
  
  The SoHL icon legend states in its own prose that it uses Font Awesome plus
  Game-Icons.net "for the arms, gear, and condition glyphs that Font Awesome does
  not cover" — eighteen `ginf-*` classes the registry had no way to express. They
  differ in more than a prefix: Game-Icons has no weights, so a `style` on such an
  entry names something that does not exist, and it resolves to a different font,
  which a PDF has to embed separately.
  
  `family` defaults to `fontawesome`, so every existing entry is unchanged. A
  style on an unstyled family is reported rather than silently ignored, because it
  means the author expected a filled and hollow pair the family cannot spell.
  
  Also adds `gem` and `gem-outline`, and repoints `diamond` at them. `fa-diamond`
  is Font Awesome's playing-card suit and ships in solid only, so it could not
  spell the hollow half of the Success Value scale it was being used for.

## 20.3.0

### Minor Changes

- 6be4a7e: An icon can now carry attributes, and `affiliation` joins the registry.
  
  `:icon-affiliation:{size: 2x}` — `key: value` pairs in a trailing brace, the
  shape `markdown-it-attrs` and remark-directive already use. Attributes rather
  than a bare size because `size` is only the first one anybody needed: a
  fixed-width flag, a rotation, a title override are the same shape of thing, and
  a syntax that could only express size would have to be replaced to gain any of
  them.
  
  Size is a closed vocabulary — `lg`, `xl`, `2x`, `3x` — mapping to Font Awesome's
  own classes on the web and the same multiples in a PDF. It exists because the
  icon legend enlarges its glyphs so a reader can tell them apart, which makes the
  size part of what that page says rather than styling applied to it. A free-form
  `font-size` would have been CSS, which reaches two surfaces of three.
  
  An attribute that cannot be honoured is reported rather than ignored, and the
  icon still renders: hiding a good icon over a bad size would be the worse answer.
  
  `affiliation` is `fa-certificate` — a charter under seal. It replaces a
  `fa-duotone fa-handshake` that was reaching for Font Awesome Pro because the
  interlocking hands washed out at small sizes; the fix for a silhouette problem
  is a bolder silhouette, not a paid tier.
- e209110: Add `close` and `run` to the icon registry, and correct `delete`.
  
  Converting the SoHL user guide turned up two controls with no name to convert
  to. A `✕` there means three different things — "not applicable" in a Healing
  Rate column, "remove" on a control, and **close** on a dialog's corner — and a
  `▶` **runs** an action, where the nearest existing entry was `expand`, whose
  accessible label would have told a screen reader the wrong thing. Both now have
  their own name and their own label; that Font Awesome draws the three `xmark`
  senses identically is this table's business rather than the reader's.
  
  `delete` was written as `fa-trash-can` and is now `fa-trash`, which is what the
  system's templates actually draw — twenty-five times, against no `fa-trash-can`
  at all. A registry checked against the interface is the whole point of having
  one; unchecked, it is just a second place to be wrong.

### Patch Changes

- 1d8e289: The charset and icon checks now report warnings rather than errors, so neither
  can fail a build.
  
  Both emitted `severity: "error"`, and `reportFindings` fails a run on an error —
  so adopting the charset check turned consumers' builds red for content that was
  already correct. A character outside the charset does not make a note wrong: it
  compiles to the same document and publishes the same page, and only a book that
  does not exist yet cares. An undeclared icon name is the same shape of thing,
  visible on the page as literal text.
  
  The NFC rule is a warning too, despite having the best claim to being an error,
  because a lint that fails a build for one of its rules and not the others is one
  nobody can predict.

## 20.2.1

### Patch Changes

- f39c7e8: Restore the lockfile refresh to the release, and re-sync the lockfile 20.2.0
  shipped without.
  
  `changeset version` rewrites `package.json` and the CHANGELOG and never touches
  `package-lock.json`, so the lockfile's root `version` keeps the previous
  release's number. The `version-script` input is the only seam the changesets
  action offers between versioning and committing, which is where the refresh has
  to happen for it to land in the same commit.
  
  That input was removed for one release on the theory that it was why `changeset
  version` could not find its own binary. It was not: `node_modules` had been
  committed as a symlink to an absolute path, and the action's `git reset --hard`
  restored it over the install, so nothing resolved by any mechanism. With the
  symlink gone the seam works again, and it is back.

## 20.2.0

### Minor Changes

- 85fffd6: **The frontmatter lint checks the system blocks a package ships for, instead of
  a block named `sohl`.**
  
  A system block is a closed region: a key the system's vocabulary does not
  declare is an error, because the compiler's builders are an allow-list and drop
  it without a word. That held for exactly one block, `sohl:`, and it held whatever
  system the package shipped for — the linter takes the blocks its caller names,
  and the only caller named none, so every tree fell back to the same constant.
  
  Both directions of that are wrong once a second system exists, and the second is
  the costlier:
  
  |                               | before                                                    | now                                  |
  | ----------------------------- | --------------------------------------------------------- | ------------------------------------ |
  | a package shipping for `sohl` | `sohl:` checked                                           | unchanged                            |
  | a package shipping for `hm3`  | `sohl:` checked — a block it does not carry               | `hm3:` checked                       |
  | an `hm3:` block               | **never read**, every key discarded at compile in silence | checked against HM3's own vocabulary |
  | a tree feeding both           | one of two blocks checked                                 | each block against its own system    |
  
  **Which systems a package ships for is already declared**, so this reads that
  rather than asking for it again — in all three places it is written:
  
  - `systems:`, which declares them without requiring one;
  - a **pack's** `system:`, which is the same statement per pack and the only one
    some trees make. It is already authoritative at compile, where a note routed
    to such a pack and carrying no such block fails the build, so a lint blind to
    it would refuse a note for want of a block it never checked;
  - `stats.systemId` where neither is written, which has already absorbed every
    remaining spelling: a system package is its own system, and a module takes
    `requiresSystem`, its lone `systems:` entry, or its lone system relationship.
  
  **Each block is held to its own system's vocabulary**, and that has two sources.
  A system's `itemBuilders` registry covers its item types — `skill` is one name
  over two data models, so a key SoHL's `skill` declares is not thereby a key
  HM3's. The note schemas cover the rest, `being` above all, which is an actor type
  sitting in no item registry; they are SoHL's, because that is the vocabulary
  `content-build` is built with.
  
  A type neither source names is a type that system says nothing about, and its
  block is left alone on such a note rather than reported wholesale. A package
  naming no system anywhere is system-agnostic on purpose — its packs are core
  document types carrying no system data — so it has no system block, and none is
  invented for it.
  
  **A block whose vocabulary nothing states is said out loud.** A package
  declaring a system other than SoHL and no `itemBuilders` registry for it has
  nothing that can say what that block may carry, so the block goes unchecked and
  `content-build lint` reports that once, naming the system and the registry to
  declare. A check that quietly does nothing is indistinguishable from one that
  passed, which is the whole subject here.
  
  For `harn-ensemble` — the tree this issue is about, declaring both systems
  through its packs — that means its `sohl:` block is checked exactly as before,
  its 2,512 `being` notes included, and its `hm3:` block waits on
  `itemBuilders: [hm3, sohl]`, which the lint now asks for by name.
  
  **Nothing changes for a package shipping for SoHL**, which is every consumer
  today: one system, one registry, and the derivation is the identity on it.
- e084547: The e2e harness no longer reports a run that never started as green.
  
  Observed against a licensed container: a concurrent `npm ci` removed
  `node_modules` out from under a run in progress, Cypress died with
  `Cannot find package '.../cypress/index.js'`, and `package-build e2e run`
  **exited 0**. The concurrency was an operator's mistake; the exit code was not.
  A scripted caller, or anyone reading the tail of a log, would have recorded the
  suite as passing when nothing was executed — and the suite is what moves
  `compatibility.verified`, so an exit code that says green when nothing ran makes
  that evidence unfalsifiable in the one direction that matters.
  
  The suite is now bracketed rather than trusted on its exit status:
  
  | When   | Check                              | What it catches                                                                          |
  | ------ | ---------------------------------- | ---------------------------------------------------------------------------------------- |
  | Before | Every executable the command names | The runner is not installed — an error naming it, before a container and a world.        |
  | Before | The tool behind a package runner   | `npx cypress run` resolves **`cypress`**; `npx` is never missing, so it answers nothing. |
  | After  | Those executables again            | The runner disappeared mid-run, which is the failure reported above.                     |
  | After  | Results written since the spawn    | The suite started and produced nothing. Needs the new `results` key.                     |
  
  **New: `packageBuild.e2e.results`.** One path, or a list of them, relative to
  the repository root, naming where the suite writes its results:
  
  ```yaml
  e2e:
    suite:
      run: [npx, cypress, run]
    results: [cypress/results]
  ```
  
  Existence is not the test — a directory the _previous_ run left behind exists,
  and reading that as evidence would make the check agree with exactly the thing
  it was built to catch. What counts is a file modified since the suite was
  spawned. Declaring nothing keeps the previous contract, in which the exit status
  is taken at its word; declaring a path is what buys the distinction between _the
  suite ran and passed_ and _the suite did not run_.
  
  **What a consumer may notice.** A `run`, `fast` or `sweep` whose suite is not
  installed now fails immediately with a diagnostic naming the missing program,
  where before it stood a container up and failed later — or, in the reported
  case, did not fail at all. The check only ever makes a verdict _worse_: a suite
  that failed keeps its own exit status, so there is no new way for the harness to
  report a result that did not happen. `open` is untouched, because a person
  decides what to execute there and a session that ran no specs is not a fault.
  
  Also exported from `@heroiclands/package-build/e2e`, for a repository that wants
  the same rules elsewhere: `suiteExecutables`, `findExecutable`,
  `missingExecutables`, `freshResults` and the pure `suiteVerdict`.
- d72c4b2: A note can now name an interface icon instead of drawing one. `:icon-star:`
  renders as the same Font Awesome element the system's own sheets emit, and an
  undeclared name is reported rather than published as literal text.
  
  The user guide described Foundry's interface by pasting Unicode lookalikes of
  icons the sheets actually draw — `☆` for the improve flag, `✎` for the formula
  editor — so the note and the screen it described were drifting apart. Those
  characters are also the worst in the corpus to typeset: of eight candidate book
  faces, none carries them.
  
  A registry maps a writer's name to a style and a Font Awesome icon, because the
  three surfaces need different artefacts from one name: the journals and the
  website want an `<i class="fa-solid fa-star">`, and a PDF wants a font file and
  a glyph. It also means an icon renamed between Font Awesome major versions costs
  one line rather than a sweep of the corpus.
  
  Codepoints are deliberately absent: a renderer embedding the font has to read it
  to subset it, and the font's own `cmap` is the only trustworthy source for which
  glyph a name resolves to.
  
  Part of #378.
- 15fb41f: **A pack's `system:` must resolve to the version its documents are stamped with,
  and a configuration where it resolves to nothing is now refused.**
  
  Every document in a pack carries `_stats.systemId` and `_stats.systemVersion`,
  and for a pack declaring `system:` those come from one of exactly two places:
  the `systems:` entry for that system, which carries the verified version, or the
  package-wide stats, which answer for a package whose packs are all for its own
  system.
  
  A pack naming a system that resolves to **neither** used to fall through to the
  package-wide value — and a module that declares no system does not have one, so
  both fields were stamped `null`. That is the plausible lie #43 was about,
  reached by the one path the guard did not cover:
  
  ```
  _stats: { systemId: null, systemVersion: null, … }
  ```
  
  on 2,513 compiled actors in a pack whose configuration says `system: sohl` on
  the line above.
  
  **The check existed; it was skipped in exactly this case.** `packs.<n>.system`
  was validated against `systems:` only when that block was non-empty — the guard
  read `declaredSystems.size && …` — so an absent block meant no check at all. Its
  sibling ten lines up refuses the same thing for `requiresSystem` and says "the
  `systems:` block is empty or absent" in as many words, and the comment above
  both already described this failure. The suite was green throughout because its
  `harn-ensemble`-shaped fixture declares the `systems:` block the repository does
  not: the fixture was more complete than the configuration it stood for.
  
  **What a consumer sees.** A configuration in this shape now fails with the pack
  named and the entry to add:
  
  > `packs.actors-hm3.system` names `hm3`, which `systems:` does not declare — the
  > `systems:` block is empty or absent, and this package has no package-wide
  > system either. Every document in the pack is stamped `_stats.systemId` and
  > `systemVersion` from one of those two, so with neither it would be stamped
  > null. Add `systems:` naming `hm3` with a `compatibility.verified` version.
  
  **Nothing changes for a package whose packs name no system**, or whose packs name
  its own system — the package-wide stats answer for those exactly as before,
  which is every single-system tree. The package-wide derivation itself is now a
  named function read by both the stamp and the check, so the value validated
  against and the value stamped cannot come to disagree about the case that has no
  answer.
- c9e7a5a: **A pack default is resolved per system, so one note compiles into one pack per
  system without declaring anything.**
  
  This is the routing half of #58, and until now it made the documented
  two-system layout impossible to build. A default was computed per document
  _type_: a type with exactly one pack is that type's default implicitly, and a
  type with several designates one with `default: true`. A tree shipping one Actor
  pack per system has two, so it had neither — and a note feeding both systems
  declares no `pack:` by design, since a block's `pack:` exists to say where one
  system's document goes only when that _differs_.
  
  So every note routed nowhere. On `harn-ensemble` that was all 2,519 of them, the
  build failing on each in turn with a message saying the configuration was wrong
  when it was the question being asked that was.
  
  |                                              | before                                                                                                    | now                                                             |
  | -------------------------------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
  | one Actor pack per system, no flag           | every note routes nowhere; build fails                                                                    | each system's document routes to its own pack                   |
  | a type-wide `default: true` on `actors-sohl` | returned to the HM3 pass too, which saw a name that was not its own and **skipped every note in silence** | the HM3 pass gets `actors-hm3`                                  |
  | `hm3.pack:` naming a SoHL pack               | routed there, and the HM3 document was lost without a word                                                | refused, naming the note and the pack                           |
  | a shared `pack:` naming a SoHL pack          | the HM3 document was lost without a word                                                                  | does not answer for HM3, which falls through to its own default |
  
  **A system is never answered with another system's pack.** That is the rule the
  four rows share, and the second is the one worth stating twice: it failed
  silently. The pack compiled zero entries, which a build reports only because a
  pack that compiles nothing from a non-empty tree is itself an error.
  
  **Marking a default still means what it says** — it designates that _system's_
  default where a system has several packs of one type — and every single-system
  configuration is untouched, since a pack declaring no system belongs to all of
  them and the type-wide default answers exactly as before.
  
  On `harn-ensemble` this takes `actors-sohl` from 0 compiled actors to 2,497, and
  `actors-hm3` from routing nothing to claiming every note and reporting what each
  still needs: `hm3.type`, which `being` requires because it is one-to-many into
  `character` and `creature`.
- 0418fa8: `content-build lint` now holds a content tree to a character allowlist, so a
  book can choose its typeface without discovering at print time that no font
  carries what the notes are written in.
  
  Typst does not warn when a glyph is missing — it falls back to whatever system
  font has one and exits 0, so a rules table can set in three unrelated faces and
  the build still reports success. The check moves that failure back to where the
  character is written.
  
  The tiers are measured rather than chosen: eight candidate book faces were
  probed over every non-ASCII character in the five content trees, and what is
  admitted is what enough of them carry. Letters and typography are universal;
  Latin Extended Additional is carried by seven of eight; IPA was considered and
  refused at five of eight, because requiring it would cost font freedom rather
  than buy it.
  
  Two rules ride along that an allowlist cannot express. Content must be NFC — a
  decomposed letter is a different string to every byte comparison, including
  DuckDB's `=`, so a filter typed one way silently misses a note stored the other.
  And box-drawing, geometric and arrow characters are permitted inside a fenced
  code block only, where the mono face sets them.
  
  Part of #377.
- 571d5bc: **`content-build format` now says which shared Prettier conventions your
  repository is not using.**
  
  A consumer's own Prettier config wins **wholesale** — that is Prettier's own
  behaviour and it is not changing — so the conventions this package publishes held
  by convention alone, and lapsed silently in two opposite directions (#133):
  
  | what a repository declares                                      | what it actually formatted to                                                           |
  | --------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
  | `export { default } from "@heroiclands/package-build/prettier"` | the shared conventions                                                                  |
  | `{ ...PRETTIER_BASE }`, without the `**/*.md` override          | markdown at `tabWidth: 4` — every note reindenting away from the form it was written in |
  | a partial `.prettierrc`, e.g. `{"tabWidth": 2}`                 | Prettier's defaults for `printWidth`, `trailingComma`, `experimentalTernaries`, …       |
  | nothing at all                                                  | the shared conventions here, Prettier's own in your editor and in `npx prettier`        |
  
  Every `format` run now reports each disagreement by name, before the per-file
  report:
  
  ```text
  prettier.config.mjs: warning: markdown `tabWidth` is 4 here; the shared configuration says 2
  .prettierrc: warning: `printWidth` is not set here, so Prettier's own default applies; the shared configuration says 100
  ```
  
  A repository with no Prettier config is warned too, with the one line that fixes
  it — that case is the sharper one, because the shared conventions then reach this
  command and nothing else, so a bare `npx prettier --check .` and the lint chain
  take turns rewriting the same lines.
  
  **Nothing here fails a build.** Every finding is a `warning`, the exit code is
  untouched, and a deliberate local override keeps working exactly as before — it
  just stops being silent.
  
  New export: `checkPrettierConventions(root)` from
  `@heroiclands/package-build/engine/prose-lint`, and the pure comparison behind it,
  `sharedPrettierDivergence(resolved, file)` from
  `@heroiclands/package-build/engine/prose-config`.
- 9f638fa: **A note whose secondary document has no pack is now a finding, instead of
  losing that document in silence.**
  
  A note produces more than one document as a matter of course: an item note an
  Item and the JournalEntry its prose becomes, a map note a Scene and a
  JournalEntry, an actor note an Actor and a JournalEntry since #337. Where the
  configuration declares no pack for one of them, that document was dropped while
  the rest of the note compiled into a pack that does exist. The build succeeded,
  the compendium shipped, and the missing half was discoverable only by noticing
  it was not there.
  
  #146 already reports a note **nothing** claims, and could not see this: it asks
  one question of the whole configuration — does any pack claim this type — and a
  note that compiles its Item into an Item pack answers yes.
  
  > a note of type "being" compiles into a JournalEntry as well as an Actor, and
  > `packs:` declares no JournalEntry pack — so the JournalEntry is dropped with
  > no error while the rest of the note compiles. Declare a JournalEntry pack in
  > package-build.config.yaml, or accept the loss deliberately by not authoring
  > what it would have carried.
  
  The message names the note, the class with no pack, and the class that did
  compile — the last because it is what tells the two findings apart at a glance:
  one is a `type:` to correct, this one a pack to declare.
  
  **Asked per note, not per type**, which is the difference between a useful
  finding and a useless one. `Journals` declines a doc-carrying note whose body is
  empty — an item with no prose gets no doc — so whether an item note produces a
  JournalEntry is decided by the note. `sohl-kethira-basic` declares no
  JournalEntry pack and ships 393 notes whose descriptions are _deliberately_
  empty under the Fan Material Guidelines its configuration explains at length; a
  type-level answer would report every one of them for losing a document none of
  them produces. It reports none.
  
  **It names no system**, so a type one system maps and another does not stays
  silent for the system that declines it, per #79. That holds by construction: the
  `Item` and `Actor` rows fold the systems' maps together before this sees them,
  so a type appears once or not at all and no system is ever named.
  
  **What it finds today.** `Song-of-Heroic-Lands-FoundryVTT` and `sohl-thalorna`
  report nothing — every document their notes produce already has a pack.
  `harn-ensemble` reports 2,512: it declares two Actor packs and no JournalEntry
  pack, so every one of its beings has been losing the `{#appearance}` and
  `{#dossier}` prose it carries. When the issue was filed no tree authored the
  affected combination; one does now.

### Patch Changes

- 6499109: **A build now reads the configuration of the tree it was run in.**
  
  The configuration was located by walking up from the installed package's own
  directory. That is the same file as the working directory's in every ordinary
  install — and a different one in a git worktree nested under its parent checkout
  with no `node_modules` of its own. Node's resolution walks parent directories,
  so such a worktree resolves `@heroiclands/package-build` out of the _parent's_
  `node_modules`; the walk started inside the parent and landed on the parent's
  `package-build.config.yaml`. The build then compiled the parent's content tree
  into the parent's `build/`, said so only in absolute paths that are easy to read
  past, and exited 0.
  
  Resolution now starts at `process.cwd()` and falls back to the installed
  package's directory only when that finds nothing.
  
  | running `content-build package compile` in   | before                  | after            |
  | -------------------------------------------- | ----------------------- | ---------------- |
  | a repository, or any directory below it      | that repository         | unchanged        |
  | a nested worktree that has had `npm ci` run  | the worktree            | unchanged        |
  | a nested worktree with **no `node_modules`** | _the parent checkout_   | **the worktree** |
  | a directory outside any repository           | the installed package's | unchanged        |
  | anywhere, with `PACKAGE_BUILD_CONFIG` set    | the file it names       | unchanged        |
  
  Nothing about "a build reads one tree however it was launched" changes: the walk
  climbs, so every directory inside a repository still resolves that repository's
  single configuration.
  
  When both walks find a configuration and they disagree, the working directory's
  is read and the ignored one is named in a warning on stderr. The disagreement is
  worth hearing on its own — it is the cheapest signal that this tree is building
  on another checkout's `node_modules`, which is also a masked missing dependency.
  `npm ci` in the worktree silences it properly.
  
  **Why this was worth a fix rather than a note.** A silent wrong-tree build does
  not merely fail to prove what was wanted, it produces confident evidence for the
  wrong tree — and on an output-preserving sweep there is no observation that
  distinguishes success from it. The usual tell is a zero diff where a change was
  expected; a sweep that expects zero differences has no tell at all.
  
  `resolveConfigFile()` is exported from
  `@heroiclands/package-build/engine/pack-config`, reporting the chosen file and
  each walk's own answer, so a caller can ask which tree it is about to compile
  without re-deriving the resolution and risking disagreement with the loader.
- c229f2b: Stop shipping a `node_modules` symlink, which had broken every release for a
  day.
  
  A worktree's `node_modules` symlink — a 120000 blob holding one developer's
  absolute path — was committed on 2026-09-11. `.gitignore` said
  `/node_modules/`, and a trailing slash matches a directory rather than a
  symlink, so nothing refused it.
  
  The release job installs, runs the tests, and then hands over to the changesets
  action, which does `git reset --hard` before versioning. That reset restored the
  symlink over the top of the install, pointing at a path no runner has, so every
  module became unresolvable and the release died on `changeset: not found`. The
  tests had already passed, because they run before the reset.
  
  The symlink is untracked, the ignore rule now matches a symlink at any depth,
  and CI refuses a tracked `node_modules` path outright — the release is the only
  thing this breaks, and no pull request check would otherwise notice.
- 80f40b2: Unblock releasing. Every run of the release workflow had failed at
  `changeset version` with `sh: 1: changeset: not found` since 2026-09-11, so
  nothing reached the registry past 20.0.0 while `main` went on believing itself
  released.
  
  The workflow installed `npm@latest` before publishing, to clear an OIDC floor of
  11.5. That was written when Node 24.0–24.4 bundled npm 11.3–11.4; since 24.5 the
  bundled npm has cleared the floor on its own, and the step became a no-op that
  nobody removed. On 2026-09-11 `latest` became npm 12, which stopped putting
  `node_modules/.bin` on the PATH of a run-script's shell, and a release path
  nobody had touched broke.
  
  The install is gone rather than pinned: the npm that publishes is now the one
  Node brings, so its version follows `node-version` instead of a number kept in
  step by hand. A check in its place asserts the floor and fails loudly if a
  future Node pin ever drops below it — an assertion cannot go quietly stale the
  way the comment it replaces did. The version script also resolves its binary
  through `npx`, as the publish script already did.
- 12061da: Release again. Since 2026-09-11 every run of the release workflow had died at
  `changeset version` with `sh: 1: changeset: not found`, so nothing reached the
  registry past 20.0.0.
  
  The workflow set `version-script`, which replaces the action's own invocation of
  the changesets CLI with a shell command run through its exec — and under that
  exec a bare `changeset` does not resolve on a runner. Left unset, the action
  resolves the installed package with `require.resolve` and runs it with `node`,
  depending on no PATH at all. The override is removed.
  
  The fault was never in this repository's install. A diagnostic run confirmed
  that after `npm ci` a runner has the package, has the bin linked, puts
  `node_modules/.bin` first on a run-script's PATH, and resolves the bare name
  through `npm run` — all in the same job that then failed.
  
  The one thing the override bought, refreshing `package-lock.json`'s root
  `version`, is now #385 rather than a reason to keep a step that does not run.
- 9572517: Finish unblocking the release. Removing the stale `npm install -g npm@latest`
  fixed the npm-12 half, but the same change also swapped the version script's
  bare `changeset` for `npx changeset`, and that turned the failure into `npm
  error could not determine executable to run`.
  
  The npx form was belt-and-braces and it was wrong. `npm run` already puts
  `node_modules/.bin` on the PATH — the same mechanism `npm test` uses to reach
  `vitest` earlier in the same job — so the bare name resolves the pinned local
  copy with no lookup. npx instead consults the registry, which this job
  configures for OIDC publishing rather than for reads.
  
  The script is back to the bare binary, and the reasoning is recorded beside it
  so the asymmetry with `publish-script` is not mistaken for an oversight again.

## 20.1.0

### Minor Changes

- f6d2a8f: **A fetched item catalogue is read one system at a time** (#58).
  
  A pack declaring `system: hm3` already read only this repository's `hm3` and
  system-neutral Item packs. The other half of the same lookup — the catalogue
  fetched from a dependency that declares `itemCatalog: true` — was unscoped, and
  both halves are merged into one address space keyed by `subType:shortcode`. So
  an address that exists in both vocabularies resolved against whichever document
  the dependency's other system happened to supply, and said nothing: `skill:awar`
  is a real address under SoHL and under HM3 and means two different documents.
  
  `deps fetch` now records what each extracted pack is, from the dependency's own
  manifest, and `foreignItemCatalogDirs(config, system)` reads only the packs that
  system may see plus the ones declaring no system at all.
  
  **What a consumer sees**
  
  |                                      | Before                  | After                            |
  | ------------------------------------ | ----------------------- | -------------------------------- |
  | a pack with `system: hm3`            | reads every cached pack | reads the `hm3` and neutral ones |
  | a single-system build                | reads every cached pack | unchanged                        |
  | a cache filled by an earlier version | used as-is              | treated as incomplete            |
  
  **Refill the cache once.** A cache written before this holds the items but not
  what they are, and neither way of proceeding without that is honest: reading
  every pack is the wrong-document failure above, and reading none fails a build
  that worked. So it is incomplete, and `content-build deps fetch` refills it —
  the command the cold-cache error already names.

### Patch Changes

- 2b1157e: **The license header is on every shipped module, and CI refuses a `TODO`.**
  
  `engine/foreign-catalog.mjs` and `engine/schema-extract.mjs` shipped without the
  GPL-3.0 header every other module carries — 109 of 111 had one, which is the
  state a rule reaches when nothing checks it.
  
  The forbidden-marker check now runs here too, through the org-wide
  `HeroicLands/.github/actions/todos` action the other repositories already call.
  It scans the whole checkout rather than a named list of directories: this
  package's modules sit at its root as well as under `bin/`, `ci/`, `engine/`,
  `hm3/` and `sohl/`, so a list would name sixteen root files today and quietly
  stop covering the seventeenth.
  
  Nothing a consumer imports changes.

## 20.0.0

### Major Changes

- 1670506: **An omitted address segment now defaults from where the link is written** (#336),
  instead of being wildcarded or searched for. Three resolvers each carried their
  own reading of a partial address and disagreed; there is one rule now, in
  `expandAddress` beside `canonicalKey`.
  
  - **package** omitted → the current package.
  - **system** omitted → the **system block the link sits under**: anywhere under
    `sohl:` is `sohl`, anywhere under `hm3:` is `hm3`, and anywhere else —
    top-level frontmatter, `data:`, body prose — is `none`. The enclosing block
    decides at any depth; the field has no say.
  
  Every short form therefore expands to exactly one canonical address before
  lookup. Resolution is a `Map.get`, with no candidate set and no single-hit rule.
  
  **Under `none`, a system-bearing type addresses its documentation.** A note's
  `none` address _is_ its `doc<type>` journal, so a prose `[[affiliation-x|…]]`
  names the page — what a prose link almost always means. A prose link that means
  the Item states the system: `[[sohl-affiliation-x|…]]`. A `macro` and the map
  types are **not** redirected: their own documents are core ones already at
  `none`, so `macro-x` still names the Macro.
  
  **Breaking, in three ways a consumer will notice**
  
  |                                     | before                                       | after                                             |
  | ----------------------------------- | -------------------------------------------- | ------------------------------------------------- |
  | a bare prose link to an item type   | the Item's UUID                              | the documentation journal's                       |
  | a bare address naming no local note | fell through to any dependency publishing it | `unresolved`; qualify it to reach another package |
  | `[[Skill-Climb\|…]]`                | resolved, case folded                        | `not-lowercase`                                   |
  
  The first rewrites every such link in every pack. The second is the point of the
  issue: a link resolved into another package only because no local note claimed
  the address, and would have retargeted silently the day one did.
  
  **Two defects go with it.** The index's system-blind `type/shortcode` key is
  gone — it was set with a plain `Map.set`, so two notes in one package sharing a
  `(type, shortcode)` across systems silently overwrote each other while both
  canonical keys sat correctly beside it. And cross-package `ambiguous` is now
  unreachable: one expanded address names one package, so a lookup returns one
  entry or none. The finding is retained for older vendored manifests.
  
  **An address capitalises nothing but its shortcode.** Package, system and type
  are closed vocabularies with one spelling each; a shortcode is case-sensitive and
  routinely mixed (`Clb`, `LtShoe`), so it keeps its case. Neither tree carried a
  violation — 10,538 authored targets checked. Requiring the shortcode to be
  lowercase too is tracked as #340.
- c906d54: **A shortcode must now match `^[a-z0-9]+$`** — lowercase letters and digits only
  (#340). So must every other address segment; the charset is one rule with no
  exceptions left in it.
  
  `Dgr` beside `dgr` is a distinction nobody can say out loud and can only see by
  looking twice. It was also a silent identity collapse: `canonicalKey` lowercases
  the address it builds, so a note declaring `Clb` published
  `sohl-sohl-weapongear-clb` and derived its `_id` from that — and two notes
  differing only in case shared one address, one `_id` and one URL with nothing to
  report it, because the shortcode check compared shortcodes (genuinely distinct)
  and the address check saw one address.
  
  It forced two exceptions elsewhere, and both go: #336 had to exempt the shortcode
  from the lowercase rule it pinned on every other segment, and #346 had to fold
  the shortcode's case in the item catalogue because an address is lowercased when
  it is read.
  
  **A consumer with a capital in a shortcode will fail to build**, citing the
  note's file, line and column. The sweep is mechanical: every violation in every
  tree is a capital letter — no underscores, hyphens or other characters occur —
  and **nothing collides when folded**, checked per `(type, shortcode)` in every
  tree.
  
  | tree                              |  shortcodes to change |
  | --------------------------------- | --------------------: |
  | `Song-of-Heroic-Lands-FoundryVTT` |                   438 |
  | `sohl-thalorna`                   |                    96 |
  | every other tree                  | 0 — already compliant |
  
  **No document changes identity and no URL moves**, because an address and a
  document `_id` already derive from the lowercased form. References need no edit
  either: no authored wikilink target carries a capital (10,538 checked), and
  `model:` addresses are already lowercase.
  
  **The emitted packs do change, in three narrow ways**, measured on `sohl`'s 438:
  
  | change                                                | count |
  | ----------------------------------------------------- | ----: |
  | `system.shortcode` on an Item document, `Clb` → `clb` |   438 |
  | embedded item `_id` / `_key` on one being             |     6 |
  | journal pages showing a shortcode in a content table  |     5 |
  | **top-level document `_id`**                          | **0** |
  | **addresses and published URLs**                      | **0** |
  
  The first is the point: the emitted field now matches the address built from it.
  The six embedded ids move because an embedded id derives from the item's own
  `system.shortcode`, which #346 deliberately does **not** case-fold — folding
  there would re-identify documents rather than look them up.
- 4890864: **A map note's `image:` is no longer read** (#149). Its art is `img:`, as every
  other note type's is.
  
  This is the third and last step of the rename #142 began. Through the retirement
  window both spellings were read, `img` won where a note carried both, and a note
  still writing `image` got a located warning — it compiled to the byte-identical
  document, so failing a build over it would have redded a tree that had done
  nothing wrong. The trees have since been swept, so the alias has nothing left to
  honour and is gone.
  
  **No shipped tree is affected.** Every content tree was checked — `sohl`,
  `sohl-thalorna`, `sohl-kethira-basic`, `harn-ensemble` and `harn-adventures` —
  and none writes the retired spelling. The window did its job; this only closes
  it.
  
  **What an unswept note now sees.** Two errors rather than one warning, and it
  stops compiling: `image` in a `sohl:` block is reported as a key the type does
  not have, and the `img` the note therefore never declared is reported as
  missing. The fix is the rename, and moving the key to the note's top level while
  you are there — art is not system-specific, so it belongs beside every other
  note's `img` rather than inside a system block.
  
  **A tile's `image:` is untouched.** `sohl.tiles.<key>.image` is a nested
  placeable's texture, not the note's own artwork, and was never the retired field:
  the check reads the `sohl:` block's own keys and never descends into one.
  
  **Nothing was added to refuse it.** The two findings above are the ordinary
  unknown-key and required-field checks, which is the point of a rename's third
  step — one that had to add a standing refusal would be one whose replacement
  never arrived. No tombstone entry is kept: the absence of an alias is the record.
- a1c21e8: **A being's items entry names the item it copies with `model:`, an address**
  (#334). The top-level `shortcode:` it replaces is retired.
  
  ```yaml
  sohl:
    items:
      - { model: skill-wpnc, system: { masteryLevelBase: 52 } } # this package
      - { model: sohl-sohl-weapongear-dgr } # another one
  ```
  
  The old key was doing two jobs badly. It **selected a template**, while the
  `system.shortcode` beside it **was** the compiled item's identity — one word for
  two things, which the compiler's own error messages had to keep explaining. And
  it could not say **which package** the template came from: `loadItemsMap`
  flattened every local Item pack and every dependency catalogue into one
  `subType:shortcode` space where a local definition silently shadowed a foreign
  one. In `sohl-thalorna`, 25,485 of 26,251 model references reach into `sohl` and
  none of them said so; the day that repository ships its own `weapongear-dgr`,
  every entry citing `dgr` would have retargeted with a green build and no
  diagnostic.
  
  **What changes for an author**
  
  |                          | before                             | after                                          |
  | ------------------------ | ---------------------------------- | ---------------------------------------------- |
  | naming a template        | `{ shortcode: wpnc, type: skill }` | `{ model: skill-wpnc }`                        |
  | reaching another package | impossible                         | `{ model: sohl-sohl-skill-wpnc }`              |
  | `type:` beside it        | required                           | refused — the address names the type           |
  | a custom item            | `name` + `type` + `system`         | unchanged, and `system.shortcode` now required |
  
  A `model` is read by the same grammar every wikilink is (#336), so it is written
  at whatever length says what it means and the system segment defaults from the
  block the entry sits in — which is why the short form names an **Item** here
  while the same string in body prose names a page.
  
  **The catalogue is package-aware.** Every item is keyed under its own package as
  well as unqualified, so a `model` that states a package resolves to that
  package's item and nothing local can shadow it, while a `model` that states none
  still resolves locally-first exactly as before. `foreignItemCatalogDirs` returns
  `{ dir, package }` rather than a bare path.
  
  **Consumer sweeps**: HeroicLands/Song-of-Heroic-Lands-FoundryVTT#1875 (95 beings,
  1,557 entries) and HeroicLands/sohl-thalorna#176 (645 beings, 26,251 entries plus
  938 shortcodes derived for custom gear).

### Minor Changes

- ccf35a1: **An actor note now publishes documentation, like every other note that compiles
  into a system-bearing document** (#337).
  
  A being used to produce its Actor and nothing else. That left it the one
  system-bearing note with no address at `none` — its only address named the
  Actor — so a prose link written `[[being-<shortcode>|Text]]` had no page to land
  on. `sohl-thalorna` alone carries 772 such links.
  
  `docEntryTypes` is now `itemTypes` plus the actor types the shipped subtype maps
  declare (derived from those maps, not listed again), plus `macro` and the map
  types. Only `doc` stays outside it, for the reason that actually applies to it:
  its single document _is_ the prose.
  
  **What a consumer sees**
  
  | Before                                | After                                                                |
  | ------------------------------------- | -------------------------------------------------------------------- |
  | `<pkg>-<system>-being-<shortcode>`    | that, **and** `<pkg>-none-docbeing-<shortcode>`                      |
  | a being's prose reachable only inline | also a JournalEntry, and a page the site publishes                   |
  | `[[docbeing-x\|Text]]` unresolved     | resolves, in the link checker, the pack compilers and the site build |
  
  Packs gain one JournalEntry per being **carrying prose**; a being with an empty
  body compiles no entry, exactly as an item with an empty body does. No existing
  document changes.
  
  **A being keeps its prose inline as well**, and the asymmetry with items is
  deliberate. `system.appearance` and `system.dossier` stay as rendered text, where
  an item's description is an `@UUID` pointer into its journal. One item is
  embedded across hundreds of beings, so baking its description into every copy
  bloats the compendium by the length of the prose times the number of carriers,
  and the pointer buys that back. An actor is singular, so the same indirection
  would cost a reader a click and save nothing.
- afb3650: **An asset path's first segment says which package owns it, and the rule is now
  stated and tested** (#331).
  
  `img:` and `portrait:` have always answered "which package holds this file?" in
  their first segment, but nothing wrote the rule down and nothing asserted it —
  the only way to confirm it was to compile a package and read `build/packs-json`.
  
  | Authored path starts with | Owner                 | Emitted              |
  | ------------------------- | --------------------- | -------------------- |
  | `systems/`                | a separate **system** | unchanged            |
  | `modules/`                | a separate **module** | unchanged            |
  | anything else             | **this package**      | `<assetRoot>/<path>` |
  
  **The third row is now true.** The translator prefixed `icons/…` and `images/…`
  and passed everything else through — the same answer for every path any tree
  authors today, and the wrong one for the next directory a package ships.
  `sohl-kethira-basic` keeps art under `assets/artwork/`, so an authored
  `artwork/deity.webp` would have shipped unprefixed: a 404 in Foundry, reported
  by nothing. Ownership is the rule; the directory names inside a package's
  `assets/` tree are that package's business.
  
  An address naming no package — an absolute URL, a `data:` URI, a `/`-rooted
  path — passes through, on the same rule rather than as an exception. `worlds/`
  is deliberately not exempt: a package may not ship art out of a world.
  
  **No compiled document changes.** Compiling `sohl-thalorna` and this system's
  own tree before and after gives byte-identical `packs-json`; every path either
  tree authors is `icons/`, `images/` or already `systems/`-rooted.
  
  **`banner:` is a path that does not follow this rule, and is documented as
  deliberate rather than reconciled.** It reaches no compiled document: it is a
  top-level key the Hugo theme reads, and the theme prefixes a relative value with
  `images/` and joins it onto `params.cdnBaseURL`. The two address different
  places — `img:` a file Foundry serves, `banner:` a file the CDN serves.
- e3d300c: **An `img:` authored on a type that emits none is now reported instead of
  dropped in silence** (#349).
  
  `img` is a shared top-level field — it maps onto `document.img`, so it is legal
  on every note whatever the type — but not every document has one. `doc`, `place`,
  `lore` and `scenario` compile into a JournalEntry, `folder` into a Foundry
  `Folder`, and neither carries artwork; a `homepage` compiles into no compendium
  document at all. On any of those the authored path went nowhere, the note
  validated, the tree compiled clean, and nothing said so.
  
  The frontmatter lint now warns, naming the note, the key and what the type
  compiles into. `portrait:` is checked the same way, so an item authoring one is
  told it has nowhere to put a sheet portrait.
  
  **What it does not report.** `img: null` — that is the blessed way to say "this
  note names no art", and on a type with no art it is a true and harmless thing to
  say. A warning rather than an error, too: the note still compiles correctly, and
  a note's top level is the generated page's front matter as well, so a site
  template may read there what no document carries.
  
  **Which types those are is derived, not listed.** Each pass declares the art it
  writes (`BasePackCompiler.emitsArt`), and `emittedArtFor` walks type → document →
  pass to answer. A second table of iconless types would be free to drift from what
  is actually emitted, which is the defect rather than the check.
  
  **What a consumer sees.** New advisory findings on notes already in this state;
  warnings do not fail a build. `sohl-thalorna` has 57 — the `Lore/Totems/` and
  `Lore/Deities/Kemetian/` clusters, which carried an `img:` from when they
  compiled to affiliation items. The other shipped trees are clean.
- bd5e6cb: **`lore` declares `gathering`, a genre for a scheduled public occasion** (#333).
  
  A tournament or martial games, a great market or fair, a religious festival, a
  ceremony or rite: something that happens at a place and a time, on a cycle, and
  that people travel to. The genre had no value, and neither neighbour fitted.
  
  | genre       | what it covers                                                   |
  | ----------- | ---------------------------------------------------------------- |
  | `calendar`  | the _reckoning_ — the cycle, the seasons, the dating system      |
  | `culture`   | a social grouping of people                                      |
  | `gathering` | the occasion itself — who attends, what is contested or observed |
  
  A festival's **date** is `calendar`; the festival is not. A tournament is not a
  matter of time-reckoning at all, and a great market is not a grouping of people.
  
  **Why it matters beyond labelling.** `site.sections` narrows a section with
  `listSubType`, so a subType is what makes a genre browsable. Without one, a
  consumer declaring a Gatherings section would sweep in the castes, Marriage and
  Personal Names alongside the games — the notes could not be listed as what they
  are.
  
  **On the name.** `festival` is too narrow: a tournament is not a festival, a
  great market is a fair, and a rite is not a celebration. `event` is avoided
  because it already names something else in SoHL — the event queue and
  `system.scheduledActions`, where an event is a timed thing that fires in play.
  `gathering` covers the whole set, and matches how the other `lore` genres are
  named: a single lowercase noun for a kind of thing.
  
  Nothing existing changes. A note already filed under `lore/culture` keeps
  compiling until its author moves it; `subType` is not an address, so nothing
  resolves through it.
- 5630e7c: **A note can no longer author a field the document writes in play** (#330).
  
  A data model declares everything a document stores, and part of that is runtime
  state — an affliction's `onsetDate` is the world time its onset fired at.
  Writing `sohl.system.onsetDate` reached it as directly as any other field: the
  block is a verbatim passthrough, no declared field claimed the path, and the
  schema check's fatal direction is _undeclared_, which a field the schema really
  does declare satisfies. So a compiled pack could ship one world's play state to
  every world that installed it, with the build reporting success.
  
  A field declaration may now say `runtimeOnly`, whose value is the reason — what
  the field holds — the way `topLevelMeans` already works. It states both halves
  of one fact:
  
  | declaration   | authored    | absent          |
  | ------------- | ----------- | --------------- |
  | ordinary      | emitted     | default written |
  | `runtimeOnly` | **refused** | key omitted     |
  
  The refusal names the note, the line, the whole key and the field's own reason,
  and says that deleting it is the fix — there is no value that makes writing one
  right. Omitting the key rather than emitting `null` is what leaves the data
  model's own `initial` standing.
  
  It is a property of the declaration, not a list of names, so it holds for any
  runtime-only field any system adds later. Such an entry declares a `to` and no
  `name`, which keeps it out of the authored vocabulary — the generated field
  reference lists it under **Never authored** with its reason instead of as a row
  an author might fill in — while still claiming the path for the passthrough.
  
  **What a consumer sees**
  
  - SoHL's six timed-phase dates are declared: `contractDate`, `onsetDate`,
    `treatmentDate` and `resolutionDate` on `affliction`; `contractDate` and
    `treatmentDate` on `trauma`. No tree authors one today, so no compiled
    document changes.
  - The refusal covers both positions a note can reach them from: a note's own
    `<system>.system` block, and an actor's `items:` entry `system:` overlay,
    which merges verbatim and so passed no field declaration at all.
  - A runtime-only path is no longer reported as a field the builder forgot to
    emit — "every compiled document will carry the field's initial value" is what
    the declaration is _for_, so the warning could never be cleared.
  - Regenerate the item frontmatter reference to pick up the new section.
- cf20488: **The specification's `subType` lists are compared to the declared vocabulary,
  for every type** (#345).
  
  `tests/content-format-agreement.test.ts` made `docs/content-format.md`
  executable for the `data` property tables only. The other half of the same
  vocabulary entry — a type's genres, which an author picks from and which a
  note's `subType` is closed against — was prose that nothing read, free to
  disagree with `note-vocabulary.mjs` in either direction. That is the drift #231
  and #232 were filed about, on the half they did not reach. `gathering` (#333)
  guarded `lore` alone, deliberately scoped to the type it changed.
  
  **The five spellings converged on one first.** The document stated a type's
  values as `subType`, `subType:`, `**subType**`, `**subType**:` and
  `**subTypes**:`, and a reader that accepted every one of them would accept the
  sixth by reading that section as declaring nothing — the exact failure the
  comparison exists to catch. One shape is now stated in the specification and
  enforced by the parser: `**subType**:` on its own line, then `- <value>` or
  `- <value>: <definition>`, one bullet per value. A type with no `subType`, or
  one whose values are not enumerated yet, writes no marker.
  
  | Written                                      | Read as                                                     |
  | -------------------------------------------- | ----------------------------------------------------------- |
  | `**subType**:` + a bullet per value          | that type's closed value list, in document order            |
  | no marker                                    | the type enumerates none — the ordinary case for nine types |
  | any other spelling, or a marker with no list | a build error naming the line                               |
  
  **What the comparison asks**, of every type rather than of `lore`: the values
  the specification lists equal the values `NOTE_VOCABULARY` declares, in the same
  order. `subTypes` stays three-valued — a list is closed, `null` is a `subType`
  whose values are not enumerated, an absent key is a type with no `subType` at
  all — and each reading is compared to what the document states. The `lore`-only
  assertion is folded in.
  
  Nothing that compiles changes: the values were already equal everywhere, in both
  shapes, so this is about keeping them that way. `parseContentFormat` gains a
  `subTypes` array per type, and throws on a marker it does not recognise —
  reachable only through `content-format --spec <a copy of the document>`.
- 312379e: **Afflictions and traumas can declare their timed phases** (#329).
  
  SoHL stores each timed phase as `{…DurationFormula, …DurationBase, …Date}`, and
  the two authored thirds were declared by nothing. They were reachable only
  through the raw `system:` passthrough — undocumented, uncoerced, and absent from
  the field list every author-facing surface is built from — so no note in any
  tree wrote one. Every shipped affliction carried `null`, and
  `AfflictionLogic.rollDuration()` opens `if (!formula) return 0`: the timed-phase
  machinery existed, and the content that would drive it could not be written.
  
  They could not simply be declared either. `buildFromFields` wrote every declared
  field unconditionally, so a declaration would have stamped `null` onto every
  document — the same outcome, minus the ability to tell "unset" from "authored as
  empty".
  
  **`omitWhenAbsent`** is the missing capability: a field declaring it is emitted
  when the note carries one and has its **key left out entirely** when it does
  not, so the DataModel's own `initial` stands. It completes the table
  `runtimeOnly` (#330) opened:
  
  | declaration      | authored    | absent          |
  | ---------------- | ----------- | --------------- |
  | ordinary         | emitted     | default written |
  | `omitWhenAbsent` | emitted     | key omitted     |
  | `runtimeOnly`    | **refused** | key omitted     |
  
  The decision is made on the **position** a value came from, never on the value:
  a declared `default: null` and an authored `null` are the same value and
  opposite facts. `readFieldEntry` reports the source beside the value so the
  position is resolved once rather than twice.
  
  **Twelve fields are now declared vocabulary** — `onset`, `healingCheck` and
  `resolution` on `affliction`; `healingCheck`, `bloodLossAdvance` and `course` on
  `trauma` — each as both a `…DurationFormula` and a `…DurationBase`, in the
  `sohl:` block and in the closed `data:` container alike. Intervals are in
  seconds, and a bare number is a valid formula.
  
  **What a consumer sees**
  
  - The twelve appear in the generated item-frontmatter reference, with `_omitted_`
    in the Default column rather than a value. Regenerate the page.
  - The `unemitted` warnings these raised against a pinned schema clear.
  - No compiled document changes: no tree authors one yet, and a note that writes
    nothing emits nothing where it previously emitted nothing.
  - `omitWhenAbsent` may not be combined with `default` (contradictory), with
    `required`, or with `runtimeOnly`; the shipped declarations are checked for all
    three.

### Patch Changes

- b5004f0: **A `model:` now resolves an item whose shortcode carries a capital** (#346). The
  catalogue was keyed on the compiled document's `system.shortcode` exactly, while
  an address is lower-cased when it is read — so `model: weapongear-clb` looked for
  `weapongear:clb` while the document sat under `weapongear:Clb`, and every being
  referencing one of the six mixed-case gear shortcodes in `sohl` failed to
  compile.
  
  The catalogue key folds the shortcode's case. The **id-bearing** address does
  not: `itemAddress` seeds `embeddedItemId`, so folding there would change the
  `_id` of every embedded item whose identity carries a capital — silently
  re-identifying documents nothing about which had changed. A catalogue is a lookup
  table; an id is a promise.
  
  Verified by compiling both swept trees: `sohl` emits actors, items, macros,
  scenes and adventures byte-identical to its pre-sweep baseline, and
  `sohl-thalorna` differs only by the 938 embedded ids its sweep predicts.
- 4c57a5a: **A being's `data.portrait` reaches the actor** (#332). It never had: the
  emitters read `blockProperty(fm, "portrait")`, which knows a system block and
  the note's top level and never splits a dotted path, so the position the content
  format names was invisible to them — and the `?? defaultImg` beside it turned
  every miss into the subtype's icon rather than into a complaint. 646
  `sohl-thalorna` beings authored a portrait, 341 of them pointing at art that
  exists on disk, and every one compiled the generic person icon. Nothing warned.
  
  `portrait` now resolves through the same declaration `data.species` does, in
  both the `sohl` and `hm3` actor passes.
  
  **A `data:` source has a retiring top-level spelling, and step 3b reads it.**
  `data:` did not invent the facts it holds — it gathered them out of the note's
  open top level, where `portrait:` sat beside `img:` — so the pre-`data:`
  spelling of `data.<key>` is `<key>`, and until now nothing read it. That is why
  this is a resolution-order fix and not a one-line emitter fix: `data.portrait`
  had to start working _without_ breaking the top-level `portrait:` that `sohl`'s
  own bestiary writes on every note.
  
  The spelling is **derived**, not declared — a second declaration would be a
  second place for one fact to live — and only a `data.` source has one, so
  `protection.blunt` and `impact.die` resolve exactly as they did.
  
  **Nothing is dropped in silence any more.** A field read from the retiring
  top-level key emits a warning naming the line, the counterpart to the existing
  in-block report; the note compiles to the identical document either way. The
  frontmatter lint's `portrait: ""` check reads the `data:` position too, which it
  could not see before.
- 59469d7: **The dependency check read English prose in a comment as an import** (#355).
  
  `tests/dependencies-are-declared.test.ts` finds a shipped file's imports with a
  regex over the raw file text. It already reasoned about one false positive — the
  lookbehind stops `["from", "to"]` reading as an import of `", "` — but not about
  comments, where `from` is an ordinary word and the quotes are ordinary quotes.
  Any explanatory comment containing the word `from`, `import` or `require`
  followed by a quoted phrase was reported as an undeclared dependency:
  
  ```text
  FAIL sohl/item-fields.mjs imports only builtins, itself, or a declared dependency
    + [ "sohl/item-fields.mjs:455 → this note does not set the phase" ]
  ```
  
  The message names a real file and a real line and says a dependency is missing,
  so the first reading is that one genuinely is. Nothing in it suggests the culprit
  is a sentence, and the fix — reword the comment — is unrelated to anything the
  message describes. It cost a debugging cycle in #329, and the workaround left the
  trap armed for whoever wrote the next comment.
  
  **Comments are now blanked before the regex runs.** They are located by parsing
  the file, not by a second regex, so `//` inside a string literal is still a string
  literal. Each comment's characters are replaced one-for-one with spaces and its
  newlines are left alone, so every offset survives and a finding still points at
  the line a reader opens. The `sohl/item-fields.mjs` comment that provoked this
  reads naturally again, and the suite carries it verbatim.
- fec6c80: **The generated item-frontmatter examples no longer author an `id:`** (#314).
  
  `content-build docs item-fields` emitted `id: <16-character id>` in the worked
  example for every item type — thirteen of them in the `sohl` tree. Since #270
  and #277 a note's document `_id` derives from its canonical address, and the
  authored field is the escape hatch for keeping a document's identity across a
  shortcode rename, not part of the envelope every note carries.
  
  The example is the block an author copies as a template, and the page is the
  per-type reference they read while writing the note, so the one place the field
  survived a tree's sweep was the document teaching them to write it. It is now
  omitted, as every other optional envelope field already was; the `type` and
  `shortcode` the derivation reads are unchanged.
  
  Consumers should regenerate their item frontmatter reference to drop the line.
- a48802f: **A folder note's published `id` is now the id its Foundry documents carry**
  (#310).
  
  The content index derived every note's id under the `document` namespace. A
  `Folder` is hashed under the `folder` namespace, so the index published one
  value and the packs addressed another — `sohl-none-folder-cookware` was
  `f5d3dc635b7e799c` in the index and `b92b28b7d06638ed` in every pack.
  
  `noteDocId` now asks the folder pass for a folder's id instead of deriving a
  second one, so the two cannot disagree.
  
  **Why nothing caught it.** Every one of `sohl`'s 79 folder notes pins an `id`,
  and a pin wins in both paths — so all 65 emitted folder documents agreed by
  coincidence. It is also invisible from inside a build: no pass reads a folder's
  id off the index. The published artifact was the only place the wrong value
  surfaced, and a reader outside the build could neither recompute the right one
  nor notice the wrong one.
  
  **The general rule this settles:** for every entry the content index gives an
  identity to, it publishes both the `id` and the `uuid`, each computed once by
  whatever owns that entry's derivation. A documentation journal's record
  accordingly gains its own `id` — it carried the UUID that id ends in, but not
  the id — so a consumer reads it rather than parsing it back out of the UUID's
  last segment.
  
  _No emitted document changes; this corrects what the index says about them._
- ebd3a80: **A note-level frontmatter check no longer answers from a system field that
  merely shares the name** (#312).
  
  `topLevelMeans` exists because one spelling can name two unrelated quantities. An
  `affiliation` item's `system.title` is the style of address an office carries —
  "Ajaw", "Warden"; a note's top-level `title` is the heading its page publishes
  under. The field declares the collision, and `resolveFieldValue` honours it by
  refusing to read the top level for that field.
  
  The frontmatter lint did not. `authoredValue` resolved every check through the
  `sohl:` block first, so the blank-heading check — whose emitter is `fm.title ??
  name`, the note's top level and nothing else — read `sohl.title` and found the
  office's style of address. An office with no style of address is ordinary, and
  each one was reported as a page published with no heading, sorting to the front
  of its section.
  
  **The statement is symmetric, and is now read that way.** If two positions hold
  unrelated quantities then the in-block position is not the note-level field
  either, so a note-level check reads past a block key the note's own type claims
  for something else. The exemption is still the field's own declaration rather
  than a name the linter knows: `collidingBlockKeys` asks the schemas the caller
  supplies, so the linter and the resolver cannot disagree about which field
  declares one.
  
  **The art fields are checked the same way.** `img` and `portrait` keep resolving
  through the block, because that is what their emitter does — `blockProperty`
  reads `sohl.img` first, so a `sohl.img: ""` really does ship a document with no
  art and is still reported. What changes is that a future system field of either
  name cannot quietly answer for the note's own art; a map's was `sohl.image`
  until #142.
  
  **What a consumer sees.** Twenty-eight fewer warnings on an unswept
  `sohl-kethira-basic` — every affiliation writing `sohl.title: ""`. All were false
  positives; their pages took `name.full` throughout. A tree already swept onto
  `sohl.system.title` was unaffected either way, which is why the findings
  disappearing looked like a lint regression in that sweep rather than the
  false positives going away.
- f6a8a05: **The specification and four engine docblocks stated the retired folder model**
  (#358).
  
  The folder epic replaced a model wholesale — `folder:` named a Foundry id
  resolved against a per-pack `*-folders.yaml`, and `packFolder` named a path.
  None of that exists: `folder:` is refused, the YAML is gone, and `packFolder`
  is a folder note's address. Six passages still described the old shape as the
  live one.
  
  **`docs/content-format.md` contradicted itself twice.** The shared-mappings
  table — the one place eight rows common to all sixteen type tables are stated —
  offered `` `packFolder` / `folder` ``, so a reader was told to write a value the
  build rejects, 330 lines before the same document says it is retired. And the
  argument for deriving a document id cited "`packFolder: <path>` above", where
  above says address.
  
  **Four docblocks described the retired resolution path**, and they publish:
  
  | site                       | said                                                                                |
  | -------------------------- | ----------------------------------------------------------------------------------- |
  | `engine/generate.mjs`      | folder files "referenced from entry frontmatter via `sohl.folder: <id>`"            |
  | `engine/journals.mjs`      | the target folder's id "from folders.yaml", resolved against a folders.yaml list    |
  | `engine/base-compiler.mjs` | `folderResolver` "resolves a `sohl.folder` id against this pack's folder hierarchy" |
  | `engine/frontmatter.mjs`   | `folderField` reads "two spellings", `packFolder` winning "where both are present"  |
  
  The last two were the sharpest. `folderField` reads `packFolder` and nothing
  else, so its docstring described a resolution the function cannot perform and
  deferred to an issue that had closed. `generate.mjs` disagreed with itself
  across one file: the module header named `sohl.folder`, while its `resolver`
  states the rule correctly — "There is one spelling."
  
  **Prose is the defect the epic was about.** Its argument against
  `*-folders.yaml` was that a second, unchecked statement of one fact drifts from
  the first, and nothing compares the two. These six passages were exactly that,
  and nothing caught them: `lint:content-format` makes a claim only for a
  `system.*` target, so a row mapping to core Foundry's `folder` yields none, and
  the source side of a shared row is checked by nothing at all.
  
  Two assertions now hold the specification to it — the shared-mappings sources
  name no retired field, and the document never presents `packFolder` as holding
  a path. The docblocks are held to review instead: a sentence describing
  `folder:` as _retired_ is correct and must survive, and no assertion separates
  that from one describing it as live without reading the prose.
  
  No behaviour changes; the fix is what the documents say.

## 19.0.0

### Major Changes

- e46a791: **`folder:` and the `*-folders.yaml` schema are retired** (#260) — the last step
  of #254, once every tree is green on the new spelling.
  
  They go together. The `folder:` Foundry-id spelling had nothing left to resolve
  against once the YAML was gone, and the YAML had no reader once the spelling was
  refused. What replaces both landed in #255–#258: a folder is a note
  (`type: folder`), `packFolder:` names one by **address**, the packs a folder
  materialises in are derived from what references it, and its Foundry id is
  hashed from its canonical address.
  
  **What is gone**
  
  | Removed                                                      | Replaced by                                                                  |
  | ------------------------------------------------------------ | ---------------------------------------------------------------------------- |
  | `*-folders.yaml`, five files per tree                        | `type: folder` notes, resolved through the address index                     |
  | `loadFolders`, `buildFolderResolver` and its five invariants | `collectFolderNotes` / `buildFolderNoteIndex`                                |
  | `writeFolderDocs`                                            | `writeFolderNoteDocs`, written after the pass that learns what it references |
  | The `folders:` pack-configuration key                        | nothing — a pack materialises what its documents reference                   |
  | `folder:` on a note                                          | `packFolder:`                                                                |
  
  **Both are refused, not ignored.** A retired field left ignored reads to its
  author as though it still works: the note says one thing and the build does
  another, and nothing says so. A note that writes `folder:` fails the build
  naming `packFolder` and the line to rewrite, and the frontmatter lint reports
  every one of them in the tree at once — which is what a tree still to sweep
  needs. A pack configuration that still names a `folders:` file is refused the
  same way, saying where the folders went rather than merely "no such key".
  
  **Presence is the whole test**, in both positions a note wrote it — top-level
  and inside the `sohl:` block. An empty `folder:` parses as `null` and is still
  the field, and a value that happens to match a folder note's id is still the
  retired spelling. There is no value that makes writing it correct, so each
  message says what to write instead rather than which value to change.
  
  **Why this is a major.** A tree that has not swept goes red on adoption, by
  design — that is the signal, and it is the reason the removal waited until the
  support and the sweeps had landed. Removing either half earlier would have
  broken a repository mid-migration, which is the failure the `image:` → `img:`
  migration (#142, #149) was staged to avoid: read both, sweep, then remove.
  
  _The adventure-configuration path is untouched here — see #259, deferred._

### Patch Changes

- 829363c: **The container's export is a git repository**, so a workflow step that shells
  out to git behaves as it does on the runner.
  
  `git archive HEAD` yields a bare directory with no `.git`. A step that asks git
  something — `git ls-files` in a tracked-artifact check, for instance — then
  fails for want of a repository, which reads as _the check failing_ rather than
  as this harness lacking something the runner has. GitHub's own first step is a
  **checkout**, so the faithful export is one too.
  
  Found by `HarnMaster-3-FoundryVTT`, whose `check-no-compiled-packs.mjs` lists
  tracked files that way: it passed on the host and failed in the container, and
  the pre-push hook duly refused a push over a defect that was entirely this
  harness's — exactly the false positive that teaches people to reach for
  `--no-verify`.
  
  Initialised and staged rather than committed: `git ls-files` reads the index, so
  staging every extracted file reproduces exactly the set the runner would see,
  and nothing needs a configured identity to commit with. Where `git init` cannot
  run, it says so and carries on rather than pretending.

## 18.2.0

### Minor Changes

- e55c1c0: **The git hooks ship here now**, and with them a pre-push check that runs a
  repository's own Build & Test workflow in a container before the push leaves.
  
  **Why here.** Five repositories carried `.githooks/` with `commit-msg`,
  `pre-commit`, `pre-merge-commit` and `protected-branch.sh` — **twenty copies of
  four byte-identical files**, each free to drift. The `.github` repository cannot
  help: its `actions/*` are fetched by the GitHub _runner_ through `uses:`, and
  nothing on a developer's machine fetches from it. This package is what every
  repository already installs, so it is the only thing that reaches every
  checkout.
  
  A consumer points git at the packaged directory once:
  
  ```json
  "prepare": "git config core.hooksPath node_modules/@heroiclands/package-build/githooks"
  ```
  
  and then carries no hook files at all.
  
  **Every hook has its own switch.** They read `hooks.<key>` through one shared
  `hook_enabled` helper, with git's normal precedence — a plain `git config` sets
  one clone, `--global` sets a machine — so they are turned on and off
  individually rather than as a set:
  
  | hook                             | key                     | default |
  | -------------------------------- | ----------------------- | ------- |
  | `pre-commit`, `pre-merge-commit` | `hooks.protectedBranch` | on      |
  | `commit-msg`                     | `hooks.noAttribution`   | on      |
  | `pre-push`                       | `hooks.prePushCi`       | **off** |
  
  The defaults differ deliberately: a guard that costs nothing is on unless
  refused, while one that runs a container for minutes is off unless asked for.
  `hooks.allowCommitOnMain` is still honoured — it is the name that has always
  meant this, and an existing opt-out must not quietly stop working. The two
  branch hooks share a key because they are one rule: git runs `pre-merge-commit`
  _instead of_ `pre-commit` for a merge, so separate keys would let a `git pull`
  on `main` through a half-disabled guard.
  
  **The new hook, and it is off unless you ask for it.** `pre-push` runs the
  steps of the repository's own `.github/workflows/build.yml` and refuses the push
  if they fail — but only where someone has opted in:
  
  ```bash
  git config hooks.prePushCi true            # this clone, and every worktree of it
  git config --global hooks.prePushCi true   # every repository on this machine
  ```
  
  Off, it is silent and instant. That is deliberate: the check costs a couple of
  minutes and ships to every repository installing this package, so it must not
  be something a contributor discovers by having their push get slow.
  
  Four decisions worth knowing:
  
  - **The steps are read, not restated.** `ci/ci-steps.mjs` parses them from the
    workflow, so there is no second copy of the command list to go stale — which
    matters because a stale copy fails _silently_: running four of five steps
    still exits 0. It refuses loudly when it recognises no steps or finds no
    workflow, and names the `uses:` steps it cannot run. It parses rather than
    importing a YAML library because the first step it must run is `npm ci`, so
    anything from `node_modules` is missing exactly when it is needed.
  - **In a container, over `git archive HEAD`.** Timing decides this: the workflow
    begins with `npm ci`, so a host run costs about what the container costs
    (134s cold, measured) and pays it by deleting the working tree's
    `node_modules` each time. The container touches nothing of yours and tests
    only committed content, as GitHub does — closing a dirty environment and a
    case-sensitive filesystem, neither of which a Mac can catch.
  - **`linux/amd64` by default**, matching the runner. Measured on Apple silicon
    with Docker Desktop's Rosetta translation: JS compute 1104/1071/1078 ms native
    against 1098/1062/1093 ms emulated, and `npm ci` 23s either way —
    indistinguishable, so matching the runner is free. `--native` opts out, for a
    machine where that translation is unavailable.
  
  - **Docker is not required, even when enabled.** Without it the check reports
    that it could not run, says so loudly, and **lets the push through**. The
    workflow is what enforces this; the hook only saves a round trip, so someone
    without Docker — or without this package installed — must still be able to
    open a pull request. Only a genuine check _failure_ refuses a push.
  
  `git push --no-verify` skips it once. A branch delete pushes no commits, so the
  hook stands aside. First enabled run pulls the image (~400MB), once.

## 18.1.1

### Patch Changes

- 029cf03: **A homepage note is no longer refused for an `id` it did not author** (#319).
  
  `resolveNoteId` fills `fm.id` **in place**, so every downstream reader sees one
  derived value — deliberate, and documented as such. The homepage refusal
  iterated that same object, so a note that authors no `id` was reported with a
  message telling the author to delete a field that is not in the file.
  
  It was an **error**, so it failed `lint:addresses`, and `lint` heads the build
  chain — which meant it failed every pull request opened against a repository
  carrying a homepage note, whatever that pull request changed.
  
  A refused field must now be one the note actually wrote. The caller already owns
  the raw note text and already positions these findings with it, so it answers
  which keys are declared at the note's own top level; `positionInFrontmatter`'s
  `topLevel` option is the existing helper for exactly that question, so a nested
  `id:` under some other key is not mistaken for the note's own. With no answer
  supplied, every key in `fm` still counts — the previous behaviour, and the right
  one for a caller holding authored frontmatter only.
  
  Measured on `sohl`: `lint:addresses` goes from one error to **clean across all
  1,685 notes**.

## 18.1.0

### Minor Changes

- e9a4200: **The gear-suffixed note types are restored** — `armorgear`, `concoctiongear`
  and `projectilegear` are the vocabulary again, reversing #78.
  
  #78 renamed them to `armor`, `concoction` and `projectile`, on the argument that
  the suffix named the _SoHL document subtype_ a note compiled into rather than
  the thing the note is about. The argument had a cost the rename did not pay for.
  
  **Nothing adopted the bare spellings.** Across all five content trees, every note
  still authors the suffix — 331 `armorgear` and 18 `projectilegear` in `sohl`, 71
  `concoctiongear` in `thalorna` — and **not one note anywhere** writes `armor`,
  `concoction` or `projectile`. The rename produced **349 warnings and zero
  adopters**, and it was those warnings that made `lint:addresses` noise on every
  consumer that took 18.0.0.
  
  **It also cost a property worth more than the argument.** `weapongear` and
  `containergear` kept their suffix — SoHL and HM3 both call those documents that —
  so the rename left three of the five gear types spelled one way and two the
  other. With it reversed, every SoHL row of the note-type → document-subtype map
  is the identity again, all fourteen of them, which is what lets two tests drop
  their exception lists entirely.
  
  `RENAMED_TYPES` is reversed rather than emptied, so the bare spellings are still
  _read_ and _reported_ rather than refused — the same retirement window the
  rename itself used, pointing the other way. `armorlocation`, the type #78 added,
  is unaffected: it was new, not renamed.

## 18.0.0

### Major Changes

- 0d15342: **The cross-package link manifest is gone.** A package now publishes its own
  content index and a consumer fetches the ones it depends on (#239).
  
  The manifest was vendored — every repository committed a copy of every other
  repository's file — and that failed three ways, none of them fixable by
  tightening it.
  
  **A copy goes stale silently, and one was.**
  `Song-of-Heroic-Lands-FoundryVTT` carried 2,101 `thalorna` entries whose address
  was the old name-derived form, so every cross-package link it rendered pointed
  at a URL the site had stopped publishing. The format-version gate saw nothing,
  because the format had not changed — only the values were wrong.
  
  **Mutual vendoring deadlocks.** SoHL vendored thalorna and thalorna vendored
  SoHL, so a format bump stopped both builds until the other had already
  published: neither could go first.
  
  **It was a second answer to a settled question.** The content index already
  carried the canonical key, the name, the anchors, the Foundry `uuid` and the web
  address. There was nothing in a manifest entry it did not hold.
  
  **What replaces it**
  
  - Every package emits `<package>-metadata.jsonl` and advertises it as
    `flags.metadataUrl`, pinned to the version being built.
  - The release publishes it as a third asset, named by that URL so the file
    shipped and the URL advertised cannot disagree.
  - `content-build deps fetch` pulls each dependency's index into
    `build/cache/metadata`, reading the `manifest` URL the relationship already
    declares and taking `flags.metadataUrl` from it. The whole chain is declared;
    nothing holds an address of its own.
  - Cross-package links resolve from that cache.
  
  **The dependency set is every declared dependency** — everything in
  `relationships.systems` and `relationships.requires` — and deliberately _not_
  only those declaring `itemCatalog: true`. Citing another package's addresses and
  embedding its items are separate edges: `harn-ensemble` cites no foreign address
  and carries 324,016 embedded item references. `recommends` and `conflicts` are
  not dependencies and are not fetched.
  
  **Removed:** `engine/kb-manifest.mjs`, `engine/foreign-manifests.mjs`, the
  `content-build manifest` command, its `--manifests` options, and the
  configuration keys `paths.manifests`, `paths.manifestOut` and
  `publish.manifests`. `engine/manifest-emit.mjs` becomes
  `engine/foundry-entries.mjs`, which is what it always did — `manifest.mjs` and
  `kb-manifest.mjs` both exported `buildManifest` meaning different things, and
  that ends here.
  
  **Kept, and moved:** the address grammar — `canonicalKey`, `readCanonicalKey`,
  `CANONICAL_KEY_SEGMENTS`, `PACKAGE_BASE` and the URL helpers — now lives in
  `engine/content-address.mjs` beside `addressSlug`. It was never the manifest's;
  deleting the module without splitting it would have taken the address form too.
  
  **Two behaviours moved rather than vanished.** A manifest-completeness gate no
  longer exists: a declared dependency with no fetched index is a hard error
  naming `deps fetch`, so past the load everything is accounted for. And whether a
  package serves pages is now the consumer's `PACKAGE_BASE` rather than the
  producer's entries — a package with no configured base stays citable by UUID and
  simply yields no URL, which is what `kethira` needs.
  
  **Consumers must act.** Declare your dependencies in `relationships`, run
  `content-build deps fetch` before a build that resolves cross-package links, and
  delete `assets/manifests/`. A configuration still naming `publish.manifests` or
  `paths.manifests` will be rejected as an unknown key.
- e5f40c7: **A document's id is derived from its identity, not authored and not keyed on a
  list position.** Three ids changed how they are computed (#270, #268), and every
  compiled id this toolchain emits is affected.
  
  **1. A note's document `_id` derives from its canonical address (#270).**
  
  ```
  _id = makeId("document", "<package>-<system>-<type>-<shortcode>")
  ```
  
  `id:` becomes **optional**. A note used to author one — an opaque 16-character
  string, 6,343 of them across the four content trees — that said nothing its
  address did not, could not be read or reviewed, and was guaranteed by nothing:
  `content-lint` refuses a duplicate **address** across every pack of a document
  type, which is exactly the scope a primary document's id must be unique within,
  and it said nothing at all about a duplicate `id`. The derived id inherits a
  guard that already exists. It is the same principle that turned
  `folder: ONXsqZAIZr2qzxTb` into `packFolder: <path>` (#251, #252).
  
  **An authored `id` always wins, and pinning one is how a document keeps its
  identity across a shortcode rename.** That is the pattern the map compiler
  already used (`regionDocId(sceneId, key, pinned)`), now applied to primary
  documents too.
  
  **2. An actor's embedded item is keyed on its identity, not its index (#268).**
  
  ```
  _id = makeId(<actor id>, "<subType>:<system.shortcode>")
  ```
  
  An entry's identity is its **own `system.shortcode`**. The entry's top-level
  `shortcode` is a _selector_ naming the template it is written from, is never
  written to the document, and may repeat. **Two entries resolving to one identity
  are now a build error naming both** — the case a position key used to hide by
  compiling them to two documents denoting one entity.
  
  **3. An unanchored journal page is keyed on its heading, not its index (#268).**
  
  ```
  _id = makeId("journal-page", "<entry id>:<name>")
  ```
  
  Two sibling pages sharing a heading is likewise a build error, matching the
  `MD024` lint rule that already refuses it. An anchored page is unchanged — it
  never took an index, and is the shape the other two now share.
  
  **Why position was wrong.** A Foundry id is how a world refers to a document it
  imported. Keying on position meant reordering a being's item list, or inserting
  a heading into a note, silently renumbered every id after the change — so a
  re-import created new documents beside the old ones. Nothing about those
  documents had changed; only their neighbours had.
  
  **What this costs, measured against a real corpus** (`sohl`, 1,606 notes →
  3,094 documents):
  
  | id                        | count | moved |
  | ------------------------- | ----- | ----- |
  | primary documents         | 3,094 | **0** |
  | embedded items            | 1,337 | 1,337 |
  | journal pages, anchored   | 296   | 0     |
  | journal pages, unanchored | 1,648 | 1,648 |
  
  No primary id moved **because every note in that tree still authors one**, and a
  pin wins. #270 is inert until a tree drops its authored ids; #268 lands at once.
  Stripping all 1,605 authored ids compiles with no new errors, derives every id
  exactly as the formula above states, and leaves all 5,712 internal `@UUID`
  references as consistent as before.
  
  **Consumers must act.**
  
  - **Every embedded item id and every unanchored page id changes once.** A world
    that imported these documents will see new ones on re-import.
  - **Removing a tree's authored `id:`s changes every compendium UUID that package
    publishes**, once. Internal references are regenerated in the same build and
    stay consistent with each other; anything outside — a GM's world, a macro, a
    module — will not. Do it deliberately, and per tree.
  - **Fix any duplicate embedded identity first.** Measured across the four
    corpora: 20 entries in 17 notes, every one a defect. `sohl` has 1
    (`Characters/Aldrik_Harvenar.md` carries `skill/swim` twice);
    `sohl-thalorna` has 19; `harn-ensemble` and `sohl-kethira-basic` have none.
  
  **One diagnostic narrows.** `content-build addresses` tells a **rename** from a
  **withdrawal** by matching document ids across releases. That rested on the id
  being independent of the shortcode; it no longer is, so for a note that pins no
  `id` both sides move together and a rename is reported as a withdrawal with no
  successor named. It never reports a _wrong_ successor, and stays exact for a
  pinned note.
  
  **"Has an id" no longer means "has a compendium document."** Every addressable
  note derives one now, so the types that compile into no _single_ document say so
  themselves rather than resting on an absent `id:`. A **homepage** publishes no
  UUID because it is in no pack, and a **folder** because it may be in several —
  it materialises in every pack holding a document that references it (#276), and
  its id is hashed under the `folder` namespace against its own address. Either
  one would otherwise have published an `Item` UUID at an id no document carries.
  
  **Also:** `assertUniqueAnchors` is renamed `assertUniquePages` (the old name
  remains as a deprecated alias) and now checks page names as well as anchors;
  `journalPageId(entryId, page)` no longer takes an index.
- dcff2f9: **The SoHL passes emit `system.templatePriority`, not `system.archetype`**
  (#266).
  
  The read half landed already: `templatePriority` is what a note authors, and
  `archetype` is read only as the retiring spelling. The **emitted** key stayed
  behind, so a compiled document still carried the old name — and that half cannot
  move on its own schedule, because the receiving schema and the emitted key have
  to agree. `Song-of-Heroic-Lands-FoundryVTT#1836` renames the data-model field;
  this is the other side of that single change.
  
  **Why it is breaking.** Foundry discards an undeclared `system` key at
  construction _without a warning_, so a build emitting `archetype` into a system
  that declares `templatePriority` reports success and ships documents whose
  priority is silently gone. The emitted-versus-declared check catches exactly this
  and fails the pack build, which is what makes the pairing enforced rather than
  hoped for: **a consumer must take this release together with a SoHL that declares
  `system.templatePriority`** (0.8.4 or later). Taking one without the other fails
  the build with a message naming the field, rather than shipping quietly broken
  packs.
  
  `resolveArchetype` and `systemArchetype` are renamed `resolveTemplatePriority`
  and `systemTemplatePriority`; the generated field-reference example authors
  `templatePriority: null`, since the linter now refuses the old spelling in the
  example it tells authors to copy.
  
  The HM3 pass is unaffected — it already wrote `flags.hm3.templatePriority`.
- 79d9503: A top-level `traits:` block is refused (#291).
  
  #128 moved a being's description — `gender`, `species`, `age`, `birthday`, `height`,
  `weight`, `frame` and `appearance.*` — out of a top-level `traits:` block and into
  the closed `data:` container the content format declares. **2,533 notes across four
  repositories** have landed, and every content tree now carries zero. This is the third
  and last step of that retirement.
  
  **Refusing it matters more than refusing an ordinary dead key.** Top level is
  _deliberately open_: an unrecognised key there is passed straight through to Hugo. So
  a stray `traits:` would not be ignored loudly — it would arrive on the published page
  as a theme parameter, checked by nothing, reading to its author as though it still
  worked. The whole argument for `data:` being closed is the argument for refusing this.
  
  The message states the **mapping**, not just the destination, because three of the
  keys reshaped as well as moved: `traits.height.m` → `data.height` (metres),
  `traits.weight.kg` → `data.weight` (kilograms), `traits.build.frame` → `data.frame`.
  A bare _"write `data:` instead"_ would send an author to write `data.height: {m: 1.78}`
  — a declared key holding an undeclared shape.
  
  **`sohl.traits` is untouched.** It is a different field that shares the name —
  `projectilegear` declares one and the theme's gear sidebar reads it — so the refusal
  is anchored at column 1 and never reaches inside a system block.
  
  Refused from the same two compile paths as `draft:`, `aliases:` and `section:`, and
  reported by the frontmatter lint alongside them.
- d17dc98: **A `dataview` query that selects no notes is now a build error** (#223).
  
  A zero-row table publishes as a bare header and a rule, so a stale query — a
  renamed type, a retired category, a typo'd path — looked exactly like a category
  that is legitimately empty. Both builds emitted it and neither said a word.
  
  Where a table is meant to be empty, say so on the fence — `dataview allow-empty`
  in place of `dataview`. The opt-in sits on the fence rather than in the query
  because it is a statement about the directive, not part of the query language.
  The table is still rendered either way: the finding is the point, not
  withholding the output.
  
  The finding names the note, the line of the block and **the clause that matched
  nothing**, quoted as authored, because that is the string the author will edit.
  
  **The site build's table findings are compiler-parseable too.** They were prose
  with a timestamp where a parser reads the path, so one authored table produced a
  machine-readable diagnostic from the pack build and something ungreppable from
  the site. Both now emit `file:line:column: error: message`.
  
  **Major, because a tree carrying a dead table goes red on adoption.**
  `Song-of-Heroic-Lands-FoundryVTT` carries **40**, across eight notes — including
  the eight `type = "creature"` tables in `Rules/Bestiary.md` that the issue was
  filed about, a `sohl.kbcat = "birthsign"` query for a retired concept, and a
  `contains(file.tags, "religous")` that is simply a misspelling. None of them has
  published a row in months.
- 43a1f4d: **The address grammar is strict, and omission runs left to right** (#59).
  
  ```text
  [[[[<package>-]<system>-]<type>-]<shortcode>]
  ```
  
  The written forms are exactly the suffixes of the canonical address —
  `type-shortcode`, `system-type-shortcode`, `package-system-type-shortcode` — and
  **`package-type-shortcode` is not one of them**. A link into another package must
  now be fully qualified. That is the price of positional segments, and the
  alternative is a parser that needs a vocabulary to tell a package from a system.
  
  `readQualifier` counted at most three segments and never read a system, so it
  accepted a package with its system omitted and every authored target resolved
  system-blind. It now counts segments and assigns each position its field, the
  same rule `readCanonicalKey` follows.
  
  **`sohl` is both a package and a system**, and counting is what makes that
  harmless: three segments name a _system_ whatever the first segment could also
  have meant, and four is the full form. Nothing has to guess which sense was
  written.
  
  **A stated system is now matched, not merely parsed.** A target naming a system
  resolves against the segments it supplied rather than falling back to the
  system-blind short key, so `[[hm3-skill-clmb]]` no longer silently resolves to
  a `sohl` note.
  
  **A hyphenated shortcode is no longer read.** The old parser split at the _first_
  hyphen so a shortcode could contain one (`trauma-self-pro`); #1397 made every
  segment `^[A-Za-z0-9]+$`, and the two rules cannot both hold. The charset rule
  wins — it is enforced, and no tree has used the tolerance: 138,204 authored
  shortcodes across four content trees, none carrying a separator.
  
  **Verified against real content, not fixtures.** `content-build links` over
  `Song-of-Heroic-Lands-FoundryVTT` (1,606 notes) and `sohl-thalorna` (1,852 notes,
  which links into SoHL) reports the _same_ findings before and after — 43 and 122
  respectively, identical file sets, no new failure. No authored link in any of the
  four trees uses the retired form.
  
  Two messages follow the grammar: an ambiguity now asks for the fully qualified
  form rather than a package-qualified one that would not parse, and a labelled
  non-address names both the local and the cross-package spelling.
- d17dc98: **A content-index record's Foundry address is keyed by the system that compiles
  it.** `foundry.uuid` becomes `foundry.<system>.uuid` for a document a _game
  system_ defines — an Item or an Actor — while a document the _note format_
  defines keeps the unkeyed form.
  
  ```json
  "foundry": { "sohl": { "uuid": "Compendium.sohl.items.Item.…" } }         // an item
  "foundry": { "none": { "uuid": "Compendium.sohl.journals.JournalEntry.…" } } // a journal
  ```
  
  The vocabulary is the specification's — `sohl`, `hm3`, and **`none`** for a note
  that belongs to no system, the same value the canonical address carries in its
  `<system>` segment (`harnadventures-none-being-grod`, #59). Every record is
  keyed, so "belongs to no system" and "nobody filled this in" are not the same
  shape.
  
  **A note may declare more than one system**, and each compiles into its own
  document, of that system's type, in that system's pack: 2,497 of
  `harn-ensemble`'s notes carry both a `sohl:` and an `hm3:` block, and its
  `packs:` declares an `actors-sohl` _and_ an `actors-hm3`. One `uuid` on the
  record cannot name two documents — it named whichever the single shipped map
  produced and said nothing about the other.
  
  Only `sohl` can appear today, because `KNOWN_DOCUMENT_SUBTYPE_MAPS` holds one
  map and #139 tracks the missing `hm3/` half. **The shape changes now so that
  adding it is one more key rather than a second breaking change** to an artifact
  consumers have already started reading.
  
  **A journal, a macro or a scene is `none`.** Those are the note format's own
  documents rather than a system's, and the documentation journal an item
  compiles beside itself is `none` too — it is one journal however many systems
  the item declares. On `sohl` that is 1,474 records keyed `sohl` and 1,514
  keyed `none`.
  
  The uuid _values_ are unchanged: still equal to the link manifest's, verified
  across `sohl`'s 2,988 addresses with no mismatch.
  
  **Not synthesized onto the `sohl:`/`hm3:` blocks themselves.** Those are regions
  a note authors, and `DERIVED_KEYS` — which refuses a note that writes over
  derived data — reaches only the top level. A note authoring `sohl.uuid` would
  collide silently, which is the failure this index exists to prevent.

### Minor Changes

- ad813e1: **`lint:addresses` reads the content index too** (#243) — the second reader
  converted, and the last of the two lints the issue names.
  
  `addresses diff` reads the tree twice: once for the renames notes declare, once
  to place its findings against the note that made them. Those were two
  independent walks, each parsing every note, each answering "which files are the
  corpus?" for itself. They are now **one** derivation — `indexRecordsFor`,
  enumerated once by the command and handed to both — so the two halves of a
  single command cannot disagree about the corpus, or about the ids in it.
  
  **A latent defect goes with it, and the id is the reason it mattered.**
  `noteFilesById` joins tree-side ids against ids read out of the _compiled
  packs_. Since #270 an id is derived from the canonical address, whose first
  segment is the content package — and the tree side derived it through
  `resolveNoteId(fm)` with no package, which falls back to `contentPackage()` and
  so to whichever configuration the working directory answers with. The compiled
  side is produced by a compiler running on the configuration the _build_
  resolved. Let those differ — under `PACKAGE_BUILD_CONFIG`, in a worktree, in a
  test — and **every id fails to join**: every rename degrades to a withdrawal, and
  every finding loses the note it should have been reported against. The
  configuration is now passed in and both sides derive from the one that was
  resolved.
  
  **It is also faster, which is the shape of the win.** Two whole-tree walks
  became one derivation: over `sohl`'s 1,685 notes the pair of reads goes from
  about 2.8s to about 1.4s. Both maps are byte-identical to what the walks
  produced — 1,685 ids, and the declared predecessors of five renames spanning
  five item types, including the `projectilegear`/`missilegear` pair that a
  declaration keys under both maps.
  
  The scope requirement moves to a shared `assertStatedScope`, so a reader of the
  content index refuses an unstated scope in the same words `walkMarkdownTree`
  does. A pass reading the index makes the identical claim about which files it is
  looking at and must be held to the identical rule; a quiet default there would
  reintroduce the second answer #243 removed.
  
  `declaredPredecessors` and `noteFilesById` take `config` and already-derived
  `records`. Where the walk yielded nothing for a tree that is not there, so do
  they.
- 9e4861c: An affiliation records what it answers to, where it sits, and what it holds sway
  over (SoHL#1781).
  
  **`relation` is now `relations`.** The field holds a _map_ of standings, one per
  affiliation — its own description said so, and `resolveRelation` has always read it
  that way. The singular named the many as one.
  
  The retired spelling is still read, underneath the current one, and reported through
  `RETIRED_FIELD_ALIASES` — the same three steps `img`/`image` and
  `templatePriority`/`archetype` take. `relations` wins wherever a note writes both,
  and the thrown message names whichever spelling the note actually used. Only
  `affiliation` declares the field, so `relation` stays an ordinary unknown key on
  every other type.
  
  **Three fields are new**, and each was unexpressible before: the content format
  specified them and no declaration could receive them.
  
  | authored  | emitted          |                                                                                                      |
  | --------- | ---------------- | ---------------------------------------------------------------------------------------------------- |
  | `parents` | `system.parents` | The bodies it is subordinate to. A list, because an affiliation may sit under more than one at once. |
  | `seat`    | `system.seat`    | Where its authority sits.                                                                            |
  | `domains` | `system.domain`  | The places it holds sway over.                                                                       |
  
  `seat` is deliberately not `capital` or `headquarters` — each fits about half the
  eleven subTypes, while a seat covers a polity, a guild, an order and a faith alike.
  
  `domains` → `domain` is **authored plural, emitted singular**, which is what the
  format's own mapping row states. The declaration carries both spellings so neither
  side has to guess, and a note that authored `domain` would otherwise have compiled
  to nothing.
  
  `parents` and `domains` are separate because they are different relations —
  _subordinate to_ against _holds sway over_ — and an earlier `parent.regions` grouped
  the geographic one under the organisational one while also naming regions where a
  guild's domain may be a single town.
  
  Both lists ship `[]` rather than null: _refers to nothing_ is a value here — a
  sovereign polity answers to nobody — not an absence. Blank rows, which a cleared
  property editor leaves behind, are dropped rather than emitted.
  
  **This needs the schema half to land with it.** SoHL declares `system.relations`,
  `system.parents`, `system.seat` and `system.domain` in the same wave; an emitted key
  the data model does not define is discarded at construction without a warning.
- 1274ff8: **The markdown note vocabulary drops the `gear` suffix** — `armorgear` → `armor`,
  `concoctiongear` → `concoction`, `projectilegear` → `projectile` (#78).
  
  Those three named the **SoHL document subtype** a note happened to compile into rather
  than the thing the note is about. A note's `type` sits outside the `sohl:` and `hm3:`
  blocks precisely because it belongs to no system, and HM3 already compiles a projectile
  into a `missilegear` — so the suffix was never a fact about the note. `weapongear` keeps
  its name: both systems call that document a `weapongear`, so it says nothing
  system-specific. `armorlocation`, which maps to an HM3 Item and to nothing in SoHL at
  all, is a first-class note type: the vocabulary is system-agnostic, not a list of what
  SoHL happens to define.
  
  **Nothing in a compiled pack moves.** The emitted document subtypes are unchanged — an
  `armor` note still compiles into an `armorgear` Item — so no world, no compendium and no
  `_id` is affected. Verified by recompiling `Song-of-Heroic-Lands-FoundryVTT` (331
  `armorgear` and 18 `projectilegear` notes) and `sohl-thalorna` (71 `concoctiongear`) with
  the released toolchain and with this one, and diffing every emitted document: 3,091 and
  2,605 files respectively, byte-identical, with the content trees untouched.
  
  **Both spellings are read, and the retired one is reported — not refused.** This is the
  first of the three steps `package:` took, and the rule `RETIRED_FIELD_ALIASES` already
  states for a renamed _field_: a note carrying the old spelling compiles into exactly the
  document it always did, so failing a build over it would red a tree that has done nothing
  wrong. There are some 31,000 references to move, overwhelmingly `(type, shortcode)`
  entries inside a being's `items:` list, and a consumer must be able to adopt the new
  toolchain before its content does. `content-build lint` reports each one as a **warning**
  naming the file, the line and what to write instead; the sweep and the refusal come after.
  
  **Both sides of a reference resolve.** A being's embedded `(type, shortcode)` reference
  carries the note vocabulary too, and those outnumber notes' own `type:` keys by roughly a
  thousand to one — so `referencedSubtype` normalises alongside the note's own type. A
  window that resolved notes but not references would have dropped 30,000 embedded items in
  silence.
  
  **Two lookups where the vocabularies now genuinely differ**, and both are translated
  rather than joined by name:
  
  | lookup                      | keyed by         | what changed                                                                                                                                                          |
  | --------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `sohl/default-item-art.mjs` | document subtype | `SohlItem.getDefaultArtwork` reads it with a Foundry `Item`'s own `type`, so the map stays on the document side and `sohl/item-builders.mjs` translates before asking |
  | the published-schema check  | document subtype | `compareFields` gets the `subtypeOf` seam it was given for exactly this, so `armorgear`'s findings still fire                                                         |
  
  **Planning a sweep? Two things to move with the frontmatter.** A note's canonical address
  — and therefore its document `_id` — carries its `type` as authored, so renaming a note's
  type moves the address it publishes at. Every wikilink into it and every content-table
  query naming the type (`WHERE type = "armorgear"`) has to move in the same change, and a
  package that _links into_ another has to move with it.
- d17dc98: **A `#section` link is checked by the build that emits it, not only by the
  checker** (#193). `content-build links` reported a dead anchor as an error while
  the pack compilers hashed _any_ slug into a `JournalEntryPage` id and emitted a
  `@UUID` for it — so a link the checker refused still compiled, and dead-ended
  for the reader.
  
  A **foreign** anchor was already checked, because a vendored manifest publishes
  an `anchors` map. A local one was not, for the reason #193 gives: neither index
  held the set. The walk that builds the link index yields each note's body and
  nothing read it.
  
  It reads it now, through the one anchor reader, and reports `unknown-anchor`
  with the message the foreign path already used — nothing new is named.
  
  An index built without anchors still says nothing, which is deliberate: it
  cannot answer the question, and answering it wrongly is what this fixes.
  
  `collectAnchors` moves to `engine/anchors.mjs`, a module that imports nothing.
  It has to: the link checker, the content index and the compilers all ask this
  question, and `helpers.mjs` is imported by the compilers while the index imports
  the manifest emitter, which imports them back. A leaf is what lets all three
  share one reader instead of two disagreeing ones.
- b67a786: **A `bundle` note compiles into a Foundry `Adventure`** (#259).
  
  #263 specified and declared the type and left it uncompiled — authoring one said
  so, in as many words — because two decisions came first, neither answerable from
  the specification. Both are settled here, and the pass exists.
  
  **Which pack.** Not the `adventures` **companion**. The scenes pass already
  writes one Adventure per pinned place into that pack, and a companion is written
  by its parent pass rather than routed to — the router refuses a note that
  addresses one, and is right to. So a bundle lands in an ordinary Adventure pack,
  routed and defaulted exactly as items and actors are, and the place-adventures
  companion is left alone. A repository that authors bundles declares an Adventure
  pack of its own; one that declares none is now told so by name, because `bundle`
  is in the type table the unclaimed-note check reads.
  
  **What a `contents` address names: the note's own document.** That is already
  the router's rule for `pack:`, so there is one answer and not two. A note that
  compiles into _two_ documents — an item and the JournalEntry its prose became —
  puts the second in a bundle only when the bundle names it by its own `doc…`
  address. Nothing is inferred; an address that resolves to nothing fails the
  build, and a `folder` address is refused with a message of its own, since a
  folder materialises in every pack holding something filed in it and so has no
  single copy to take.
  
  **An Adventure holds copies, not references**, so `contents` resolves against
  _compiled output_ rather than against the content tree. The pass therefore reads
  every other one, and **says so** — `Bundles.readsPackOutputOf` names Item,
  Actor, JournalEntry, Macro and Scene, from which the generator derives the
  compile order. An Adventure pack declared first in `packs:` still compiles last.
  
  **A pack's `system:` constrains what its Adventures may hold**, and the
  constraint is read from what the pack can see rather than computed from a
  member's type — which has no single answer for the types both systems map, most
  of them. A pack declaring `system: hm3` reads the HM3 packs and the neutral
  ones, so a member publishing no HM3 document is **left out rather than
  failing**, with a warning naming it. A pack declaring no system scopes nothing
  away, so a member it cannot find is a dead address and fails.
  
  **The note's prose becomes the Adventure's `description`** — the `HTMLField`
  Foundry renders on the import card. A bundle is something you hand someone, so
  its prose belongs on the document itself, which is why it earns no separate
  documentation journal the way an item does. That was #263's third open question.
  
  **A prebuilt pack is passed over rather than compiled.** Its per-document JSON
  is checked in, so it has no pass and no note is routed into it — which
  `content-config.mjs` already said by refusing `default: true` beside `prebuilt`.
  It could not matter before: the only prebuilt pack in the wild holds Adventures,
  and no compiler was registered for that document type, so it failed with "no
  compiler for document type" whatever it was asked. Now one is registered, and
  running a pass over it would wipe its generated JSON directory, write nothing,
  and then report the empty pass as an error.
- 458fd89: **A note declares the shortcode it used to be published under, so a rename stops
  reading as a withdrawal (#278).**
  
  `(type, shortcode)` is a published interface — every satellite declaring
  `itemCatalog: true` assembles its beings out of those addresses — and
  `content-build addresses diff` exists to report what a build stopped publishing
  before a release does. To be useful it has to name where an address _went_, and
  it told a **rename** from a **withdrawal** by matching document ids across two
  releases.
  
  #270 removed the property that rested on. An id is now derived from the
  canonical address, which carries the shortcode, so renaming a shortcode moves the
  id too: both sides of the join move together, the match finds nothing, and the
  rename is reported as a withdrawal with no successor named. It stayed exact for a
  note that **pins** an `id` — but a pin has to be written _before_ the rename, by
  an author who does not yet know they will make one.
  
  An author who has just renamed a shortcode does know, so they say so:
  
  ```yaml
  type: weapongear
  shortcode: Taburi
  renamedFrom: Tabri
  ```
  
  **One shortcode or a list**, because renames chain and a released baseline may
  know an address by a name two renames ago. **Transient**: once every baseline a
  build is compared against post-dates the rename, the declaration may be deleted —
  which is what separates it from an `id:` pin, which is permanent. **One key per
  note, at the top level**, however many systems the note compiles into, since a
  shortcode is the note's rather than a system block's.
  
  **The diagnostic reports which join it had**, because the two are not equally
  checkable — a matched id is a fact a reader can verify in both artefacts, while a
  declaration is the author's word:
  
  ```text
  since sohl@0.8.2, weapongear:Tabri is no longer published; the note now
  published as weapongear:Taburi declares it was renamed from Tabri. Every
  package that resolves weapongear:Tabri breaks when it moves past sohl@0.8.2
  ```
  
  Three joins are tried, in that order of authority: the document id, then a
  declaration, then nothing — which remains **withdrawn**. Nothing infers a
  successor from a similar-looking string; a wrong one sends the reader to the
  wrong fix.
  
  **`content-lint` holds a declaration to the rules a current address is held to.**
  An entry must be a well-formed shortcode, must not be the note's own, and must
  name an address the package actually vacated: an entry naming an address some
  note still publishes is refused, as are two notes claiming one predecessor, since
  an address had one holder and so has one successor. A repeated entry is a
  warning — the declaration still works.
  
  **Also fixed: `addresses diff` threw whenever it had a finding to place.** It
  called `noteFilesById` without `skipDirectories`, which `walkMarkdownTree`
  refuses (#243), so the command worked only when it had nothing to report — the
  one path nobody notices. Both of its tree reads now state the scope from the
  resolved configuration.
- 4926fb8: **The `bundle` note type is specified and declared** (#259).
  
  A bundle is a set of documents taken as a unit — Foundry's `Adventure`, named for
  what it is rather than what Foundry calls it. It declares one property of its
  own, `contents`: the documents it holds.
  
  **How many Adventures a bundle makes is decided by its system blocks**, as for
  every other type, rather than by a property of its own. With no system block it
  is one Adventure holding only the `none` documents; with one or more it is one
  Adventure per system, each holding every `none` document plus that system's own,
  and a document of neither is silently left out.
  
  Each Adventure is written to the pack the note's `pack` names — **the shared
  routing field, not a property of the bundle**, so there is one spelling and not
  two. It differs only in its default, `adventures`; `<system>.pack` overrides it
  per system exactly as it does everywhere else.
  
  That follows from Foundry rather than from taste: **an `Adventure` has no
  `system` field**. A bundle spanning two systems cannot be one document that knows
  it spans them, so it is one document per system and the pack each is written to
  is what carries the system.
  
  **It is not a folder**, and the difference is the whole point: an Adventure
  carries **copies**, and importing one creates or updates each document in the
  world, after which they live independently. A folder is a live grouping, by
  reference, that persists in the pack.
  
  **Nothing compiles a bundle yet**, and authoring one says so. Two decisions come
  first: the scenes pass already writes an Adventure per place into a _companion_
  pack and the router refuses a note naming a companion in `pack:`, so the
  `adventures` default cannot be that pack as things stand; and since an Adventure
  holds compiled documents rather than references, `contents` has to resolve after
  the passes that produce them.
- 0df2870: **Every declared note type is routed, or excused for a stated reason** (#243,
  #241) — asserted statically, of the toolchain, so it no longer depends on some
  repository happening to author the type.
  
  This is the check #241 needed and nobody had. `place`, `lore` and `scenario`
  were declared, validated, and claimed by no pass; every gate reported success,
  and the only thing that noticed was a downstream repository failing to compile
  450 notes. The claim table was already cross-checked against each pass's
  `selects`, but that agreement holds just as well when **both** say nobody claims
  a type — which was exactly the broken state. The missing property is not
  agreement, it is **coverage**.
  
  A declared type must now be one of four things, and the four name different
  reasons rather than being interchangeable: claimed by a pass; **never packed**
  (compiles to no document — `homepage`); **derived packed** (materialises by
  reference in every pack that references it, so no one pass owns it — `folder`);
  or declared by a shipped **system map**, so a configuration carrying that
  system's packs claims it (`armorlocation`, which is HM3's).
  
  **`UNIMPLEMENTED_TYPES` is new, and it is stated rather than inferred.** An
  unimplemented type and a forgotten one look identical from outside: documented,
  validating, reaching no pass. Only intent separates them, so intent is written
  down. The obvious inference — "declared, but absent from the configured
  vocabulary" — reads correctly and is worthless, because that vocabulary is
  _derived from the routing_: take a type's route away and it leaves the
  vocabulary too, so the inference excuses precisely the mistake it was meant to
  catch. That was verified by putting `place` back into its #241 state, where the
  inferred form passed and the stated form fails.
  
  `vehicle` is its one member, and `unclaimedNoteFindings` now chooses its
  "specified, not implemented" wording from the same set rather than from a second
  reading of the same fact.
  
  _No behaviour change: over `sohl`'s tree the compile emits the same 3,085
  documents with identical diagnostics, and `lint` reports the same 354 findings._
- adb2e90: **A folder is a note** (#256), and `packFolder:` names one by **address** (#255).
  
  ```yaml
  ---
  type: folder
  shortcode: possessionscooking
  name:
    full: Cooking
  data:
    parent: possessionsmiscgear
    color: "#7a4b2a"
  ---
  ```
  
  ```yaml
  packFolder: possessionscooking # on any note that files itself there
  ```
  
  A `Folder` was the last document this package compiled from bespoke
  configuration — `*-folders.yaml`, five files per tree — rather than from a note.
  That was the one hole in the rule #243 establishes, _the compiler follows the
  index_: a pass cannot follow the index for things the index does not contain.
  
  **`parent` is an address**, so a dangling one is an ordinary dead-address finding
  rather than a special-cased `Unknown folder id`, and a cycle is refused. Both are
  reported when the tree is read, not when something happens to reference the
  folder that carries them. A folder is addressed `<package>-none-folder-<shortcode>`
  — `none`, because a `Folder` is a core Foundry document like a `JournalEntry`,
  not a system's.
  
  **`parent` may be a map keyed by pack.** A folder's identity is one thing and its
  hierarchy is another: the same folder is deliberately filed under different
  parents in different packs, and both large trees rely on it. This repository
  files its three item roots one level deeper in the journals pack (under
  `Rules/Descriptions`, beside `Rules/Combat`); `sohl-thalorna` groups the items
  pack by document kind and the journals pack by setting geography, and 46 of its
  75 shared folders differ. A scalar — the everyday spelling — is exactly
  `{ default: <value> }`, and the folder keeps one id across every pack whatever
  its parent there.
  
  **Where a folder materialises is derived from what references it** (#257). Every
  pack holding a document that names a folder gets that folder, and its ancestors
  with it; a folder nothing references materialises nowhere.
  
  That removes a live defect rather than reporting it. A documentation journal is
  filed beside the item it describes by putting the item's folder id into the
  _journals_ pack — which only worked where a second folder file mirrored the
  first, and it mirrored in one tree of three:
  
  | tree                              | item folders | in journal folders |        missing |
  | --------------------------------- | -----------: | -----------------: | -------------: |
  | `Song-of-Heroic-Lands-FoundryVTT` |           57 |                 57 |              0 |
  | `sohl-thalorna`                   |          132 |                 75 |         **57** |
  | `sohl-kethira-basic`              |            6 |                  — | **6**, no file |
  
  Both emitted documentation journals into folders their own pack never declared,
  silently. With one folder note and one address there is no second file to
  disagree with the first, so the failure is unrepresentable rather than merely
  caught.
  
  **A folder's Foundry `_id` is derived from its address** (#258), stable across
  runs, so a new folder needs no invented id. An **authored `id` is kept** where
  one is present — which is what lets a tree sweep its folder YAML into notes
  without a world that already holds those folders losing them, making this a build
  change rather than a world migration. Two folders claiming one id is a build
  error.
  
  **`packFolder` was a path for one release and never shipped as one.** #252 landed
  `Possessions/Misc_Gear/Cooking` and its changeset is still pending, so no
  released version ever read a path. A path encoded the hierarchy _in the value_,
  so reparenting a folder rewrote every note naming it; an address is stable under
  reparenting, which is why a note is addressed by `(type, shortcode)` and never by
  `file.path`. The path form is removed rather than deprecated — it had no authors
  to migrate, which is the whole reason the change was cheap enough to make.
  
  **`folder:` is untouched**, and every tree still compiles from its
  `*-folders.yaml` exactly as before: the SoHL tree's 3,094 compiled documents are
  byte-identical across this change. Retiring the id spelling and the YAML schema
  is #260, after each tree has swept.
- 72ce6c2: **The HM3 pass reads the template priority wherever a note states it** (#266).
  
  `flags.hm3.templatePriority` was resolved as an ordinary declared field, whose
  shared source is a **single** position — so only a bare top-level
  `templatePriority` ever answered. The one position that did not work was
  `data.templatePriority`: the specified home, the target of the settled mapping
  table, and the home this pass's own docstring already claimed to read.
  
  **It failed silently, and could only fail silently.** A note that is not a
  template writes no flag, so an omitted flag is how "not a template" is spelled —
  which makes a priority that was lost and a priority that was deliberately
  withheld the same output. There is no tri-state left for a diagnostic to notice,
  and nothing downstream can tell the two apart.
  
  The priority is a **shared, note-level fact** — one statement both systems
  record, SoHL as `system.templatePriority` and HM3 as
  `flags.hm3.templatePriority` — so it is now read through the same resolver the
  SoHL passes use, against the block being compiled: `data:`, this system's block,
  the top level, and the retiring `archetype` spelling in the latter two. A note
  carrying both spellings with different values is refused here exactly as it is
  for SoHL, so the two systems cannot disagree about what a note said.
  
  **It is read against _this_ block, not the `sohl:` one.** A tree still stating
  the priority in `sohl:` writes no HM3 flag — `harn-ensemble` is that tree, on
  2,502 notes — and gets one when it sweeps to `data:`, which is step 2 of #266's
  migration. This change is the prerequisite for that sweep rather than a
  substitute for it: without it, a tree that swept to the specified home would
  have gone from a flag that worked by accident to no flag at all.
  
  `resolveTemplatePriority` takes the block as an option, and
  `statedTemplatePriority` is its tolerant sibling for a system that treats an
  unstated priority as "not a template" rather than as an authoring error.
- 209e633: **The `hm3/` half of the toolchain** — a note can now compile an HM3 document (#139).
  
  `sohl/` was the only system half this package had, so `itemBuilders: [sohl, hm3]` — an
  arrangement `CONTENT.md` already documented — named a registry that did not exist, and no
  note could produce an HM3 Actor or Item however its frontmatter was written. `hm3/` is now
  a sibling of `sohl/`: its own item vocabulary and builders, its own default art, its own
  note-type → document-subtype map declared through the same `defineDocumentSubtypes`, and
  its own Item and Actor compilers. The two halves import nothing from each other; the only
  thing they share is the engine between them.
  
  **A pack's `system:` now selects the compiler.** It already selected the `_stats` stamp, the
  item catalogue a being resolves against and the `itemBuilders` lookup; the Item and Actor
  passes were still SoHL's whatever a pack declared. So a note carrying both a `sohl:` and an
  `hm3:` block compiles **one document in each system**, each shaped by its own builders and
  stamped with its own system version — and a note carrying only one block is passed over by
  the other system's pass rather than failed for a block it was never going to have.
  
  **Four HM3 rows are one-to-many, and the note says which.** `mysticalability` becomes a
  `psionic`, a `spell` or an `invocation`; `trauma` an `injury` or a `trait`; `weapongear` a
  `weapongear` or a `missilegear`; `being` a `character` or a `creature`. The note writes
  `hm3.type`; nothing is inferred from its `subType`, and a note that says nothing is an error
  naming the note and listing the permitted values. `docs/content-format.md` is corrected to
  match — it described the `mysticalability` split as derived from a `subType` vocabulary that
  no longer contains the values the derivation named.
  
  **The five shared names cannot cross over.** `skill`, `weapongear`, `armorgear`,
  `containergear` and `miscgear` exist in both systems with different data models, so each
  resolves through its own system's map, is built by its own system's registry, and is
  field-checked against **its own** system's published `schema.json`. That last one is new:
  `resolveSchemaArtifact` took the package-wide `stats.systemId`, which is deliberately unset
  in a two-system build — so every schema check in such a build was skipped in silence.
  
  **Shared machinery moved to `engine/`, unchanged.** `engine/item-compiler.mjs` and
  `engine/actor-compiler.mjs` now hold what is note-format knowledge rather than game-system
  knowledge, and `engine/anchored-sections.mjs` holds the `{#appearance}` / `{#dossier}`
  convention. `sohl/items.mjs` and `sohl/actors.mjs` are what is left: SoHL's map, and the
  `system` block SoHL's data model wants. Compiled output is byte-identical — verified by
  recompiling `Song-of-Heroic-Lands-FoundryVTT`, `sohl-thalorna` and `sohl-kethira-basic`
  before and after and diffing every emitted document.
  
  `npm run lint` now also checks HM3's column of the content format: the specification's
  `→ hm3` mapping claims against HM3's published `schema.json`, and its per-type tables
  against the new field declarations.
- f2e6e45: **The link check reads the content index instead of walking the tree itself**
  (#243) — the first reader converted, and the one #243 nominated.
  
  `buildLinkIndex` answered "which files are the content?" for itself: its own
  walk, its own frontmatter parse, its own address derivation. That is the shape
  #243 is closing — ten passes each deriving the corpus independently, agreeing
  only by inspection. It now reads
  {@link module:engine/content-index.indexRecordsFor}, the same derivation the
  published artifact, the `sql` tables and the compilers already run on.
  
  **It still opens each note — for its prose, and nothing else.** The index
  deliberately carries no body, and a link lives in the body. Everything _about_
  the note is in the record. That is one read per note rather than two: the walk
  read the file, and this module then read it again for the raw text.
  
  **Two defects go with it.**
  
  - _The package a local address carries came from the ambient configuration._
    `buildLinkIndex` was handed a `config` and then called `contentPackage()`,
    which resolves `loadPackConfig()` from the working directory. The two are the
    same object in an ordinary build and different ones under
    `PACKAGE_BUILD_CONFIG`, in a worktree, or in a test — so the checker could
    build canonical addresses for one package while the manifest it was checking
    built them for another, and every cross-package link would resolve nowhere for
    no visible reason. The package now comes from the configuration the caller
    passed.
  - _Each command derived the corpus twice._ `lint`, `links` and `reachability`
    each built a link index _and_ prepared their `sql` tables, and both walked. The
    records are now derived once per command and handed to both, so a table and a
    wikilink cannot disagree about which notes exist. `reachability` also resolved
    its configuration twice and passed neither to the passes below it; it resolves
    one and passes it on.
  
  **Findings are unchanged, and their order is now stable.** Over `sohl`'s 1,685
  notes the `links` findings are identical as a set and `lint`'s output is
  identical byte for byte; what moved is that diagnostics now come out in content
  path order rather than directory-read order, which was never a fact about the
  content.
  
  `indexRecordsFor` takes the walk's scope as an argument, so a caller that was
  handed one passes it on rather than having it replaced by whichever its
  configuration carries; `prepareTreeSqlTables` and `buildLinkIndex` take
  already-derived `records`. `authoredFrontmatter` and `isNoteRecord` are exported
  beside `DERIVED_KEYS`: a record is a note's frontmatter _plus_ the derived keys,
  and a note authoring one of them fails the walk, so recovering what the author
  wrote is exact rather than best-effort — which is what lets a pass read the
  corpus from the index and still lint what was typed.
- d17dc98: **`package-build yaml` lints note frontmatter and every YAML file** (#248).
  
  Frontmatter carries a note's type, shortcode, address and system blocks, and
  nothing checked it _as YAML_. Worse than unchecked: `parseMarkdownFile` caught a
  parse failure, logged it at `warn`, and returned `{frontmatter: null}` — which is
  not a note with bad frontmatter but, to every pass downstream, a file with no
  frontmatter. A duplicate key did not fail a build; it removed a note from the
  corpus while the build reported success. The parser had detected it all along.
  
  **Frontmatter reaches ESLint through a processor**, the mechanism
  `eslint-plugin-markdown` uses for fenced code blocks. Frontmatter is its easy
  case — the block is always at the top of the file, so a finding maps back with a
  constant `+1` for the opening `---` and no offset table.
  
  **The rule set is deliberately narrow**, as the markdown and stylesheet ones are.
  Prettier already owns YAML's whitespace, quoting and line breaks, including
  inside a fence, so what is left is the class a formatter cannot see: text that
  parses to something other than what it looks like. Parse errors, plus
  `no-empty-mapping-value`, `no-irregular-whitespace`, `no-empty-key` and
  `no-empty-document`. `folder:` and `folder: null` are one value and two opposite
  statements — a decision, or a key somebody began and did not finish — and a key
  with a block under it is not empty.
  
  **GitHub workflows are exempt from the empty-value rule.** `on:` `push:` carries
  its meaning by being present; `push: null` would be worse YAML, not better.
  
  **A consumer changes one line** — `"lint:yaml": "package-build yaml"` — and needs
  no `eslint` dependency, no `eslint.config.js` and no rule configuration.
  package-build owns the tool and the config exactly as it owns markdownlint's, and
  `overrideConfigFile: true` leaves a repository's own ESLint unconsulted.
  
  Adoption costs 92 findings in total: 65 in `sohl-thalorna`, 20 in
  `sohl-kethira-basic`, 5 in `harn-ensemble`, 2 in
  `Song-of-Heroic-Lands-FoundryVTT`, none in `harn-adventures`. No live content
  tree carries a parse error — every one found was in a `nogit/` archive — so this
  is a missing guard rather than an overdue one.
- 6368283: **The template priority is read as `templatePriority`, and `archetype` is
  retiring** (#266).
  
  The number deciding which of several competing templates the Create dialog
  offers was called `archetype` — one letter from `archetypes`, which is a list of
  what _sort_ a character is. A priority and a taxonomy cannot be told apart by a
  plural `s`.
  
  Both spellings are read, `templatePriority` winning, and **the retiring one is a
  lint error**. Unlike the other retired alias, `archetype` is not a field of its
  own — it is `templatePriority` under its prior name, and both sit one letter from
  `archetypes`, which means something else entirely. A tree still on it is one
  where a priority and a taxonomy are told apart by a plural `s`, which is worth
  stopping rather than mentioning.
  
  The compile is unaffected — both spellings are read, so every tree keeps
  compiling — but `content-build lint` refuses a tree until it is swept, and
  **5,727 notes across four trees** author the old key.
  
  It is read from `data.templatePriority` first, which is where the specification
  puts it and where `sohl-thalorna` already writes it on 941 notes — so a tree that
  has authored forward is read from the key it authored.
  
  **A note declaring both spellings with different values is refused.** That is not
  hypothetical: **145 of those 941 say `templatePriority: null` where `archetype:
  0` says the opposite** — "not a template" against "a template at priority 0".
  Preferring either silently would decide that for the author, so the build names
  both values and asks. `0` and `null` are distinct and both valid, which is
  exactly why a note cannot claim both.
  
  The emitted field is unchanged: SoHL's data model still declares
  `system.archetype`, and `Song-of-Heroic-Lands-FoundryVTT#1836` renames it there.
- 18bb812: **The walk's scope is stated by its caller, never resolved from the working
  directory** (#243).
  
  `walkMarkdownTree` defaulted `skipDirectories` to `loadPackConfig()`'s — so an
  unscoped caller read whichever configuration resolved from the working directory
  rather than the one it was working under. **Six of its twelve callers were on
  that default**, which means two passes over one tree could disagree about which
  files they were reading. In an ordinary build those are the same object and
  nothing shows; they are not the same when a test injects a configuration, when
  `PACKAGE_BUILD_CONFIG` names one, or when a command runs from a worktree.
  
  This is the defect class #240 fixed for `entriesForNote` reading `docEntryTypes`
  from the ambient config — found only because a fixture had been passing on the
  leak for as long as it existed.
  
  The parameter is now **required**, so the omission is an error rather than a
  quiet second answer, and `BasePackCompiler` requires it too: a pass that omitted
  it would walk whatever the working directory said, including — in a tree
  configured to skip `Templates`, as `Song-of-Heroic-Lands-FoundryVTT` is — the
  template notes that configuration exists to keep out of the packs.
  
  `Scenes` was dropping it between its own constructor and `super`, which is
  exactly the kind of silent gap a default hides and a requirement does not.
  
  _No consumer calls `walkMarkdownTree`, so this is internal despite the signature
  change._
- a5922b7: **The five declarations that re-read the note now see `<system>.system`**
  (#126) — the last mechanism gap before the corpus can move.
  
  Most fields take the value `resolveFieldValue` hands them, so they already
  resolve at `<system>.system.<to>` first. Five do not. `subType`, `charges`, a
  mystery's `skillAptitudes`, an affiliation's `relations` and a projectile's
  impact die each validate a **shape spread over several keys**, so their `read`
  re-reads the frontmatter — through `sohlField`, which sees `sohl.<key>` and the
  note's top level and **never inside `sohl.system`**.
  
  That was equivalent while every note authored in the block. The moment a note
  authors at the destination instead, those five read as unset: a missing
  `subType` is a thrown build error, and `charges`, `skillAptitudes` and
  `relations` ship empty — in silence, which is the failure class the passthrough
  exists to prevent.
  
  `sohlSystemField` reads the destination first and falls back to the legacy
  position, so both spellings work while the corpus moves. It takes an optional
  `legacyKey` for the one pair spelled differently at the two positions — a
  projectile authors `impact.die` and stores `impactBase.die` — which is the same
  split `FieldSpec.name`/`legacyKey` makes, for the same reason: one name cannot
  key two positions.
  
  The retired-alias probe in `resolveRelation` moves with it. It asked
  `sohlField` whether `relations` was authored in order to choose between the
  current and retired spelling; a note that had moved to `sohl.system.relations`
  carried the current name where the probe could not see it, so it fell through to
  `relation` and read `{}`.
  
  Nothing else changes: every note authoring in the block reads exactly as before,
  which the suite pins alongside the new position.
- f2bf737: **A note the content index cannot record is reported, not thrown** (#243) —
  with a line, a column, and the right correction.
  
  Converting the link check (#290) and the address diff (#292) to read the index
  handed those passes the index's one hard failure. A note authoring a key the
  index derives — {@link DERIVED_KEYS} — aborted the whole pass, so **one
  malformed note took every other finding in the tree with it**, and the reader
  got a bare `Error` where the project's other diagnostics give
  `file:line:column: severity: message`. This is precisely what #243 lists as the
  thing that must not regress, and it did.
  
  Concretely, over a tree holding a legacy `package:` note and an unrelated dead
  link:
  
  |                         | reported                                                             |
  | ----------------------- | -------------------------------------------------------------------- |
  | _before the conversion_ | the dead link; nothing about `package:`                              |
  | _after it_              | ``Skills/Legacy.md: `package:` is derived …`` — and **nothing else** |
  | _now_                   | both, each with its position                                         |
  
  **A reader collects; the emitter still refuses.** `collectContentIndex` and
  `indexRecordsFor` take a `problems` array: given one, a note that cannot be
  recorded is pushed as a diagnostic and skipped, and the derivation continues.
  Given none they throw exactly as before — which is the contract
  `emitContentIndex` needs, since an index quietly missing a note asserts that the
  note does not exist. `buildLinkIndex`, `declaredPredecessors` and
  `noteFilesById` pass the array through, and `lint`, `links`, `reachability` and
  `addresses diff` emit what it collects and exit non-zero — an error whatever the
  command's own strictness flag says, because the note is absent from every answer
  those commands give.
  
  **`package:` gets its own words back.** It is on the derived list, but it is not
  a name collision — it is a **retired field** (#56), and the fix is to delete it,
  not to rename it. `assertNoDeclaredPackage` has said so, correctly and with a
  position, since the field was retired, and had **no caller**: the generic
  "rename the frontmatter field" was the only message anyone saw, and it was
  wrong. The index now defers to it, so one mistake has one message rather than
  two that disagree about the fix.
  
  _No change to any tree that has no such note: `sohl`'s 1,685 notes produce
  byte-identical `links`, `lint` and address-map output._
- d17dc98: **`place`, `lore` and `scenario` compile into JournalEntries.** They are in the
  published content format and #233 declared them for validation, but nothing
  routed them: `PACK_BY_TYPE` did not name them, so the open-set default sent
  them to the items pack, and the journals pass did not select them. A note of
  one lint-ed clean and then compiled into nothing (#241).
  
  `sohl-thalorna` could not compile a single pack for exactly this reason — 450
  errors, and _the same 450_ the linter had reported before it learned the types.
  The count being identical is the tell: nothing about the content changed, only
  which gate noticed. It now compiles 642 actors, and what remains are unrelated
  content faults.
  
  The three are declared once, as `JOURNAL_TYPES` in `engine/ids.mjs`, and read
  from there by the pack router, the journals pass and the claim table — so the
  three cannot disagree about what a journal type is. The drift guard that
  asserts the claim table and each pass's `selects` agree is what caught them
  disagreeing while this was written.
  
  **They carry no synthesized `doc<type>` entry**, which is the distinction the
  new name makes explicit: a journal type's whole document _is_ the journal, so
  there is no second document to address and nothing spells `docplace`. That is
  different from an item, a macro or a map, whose prose becomes a journal
  _beside_ another document and is addressed as `doc<type>`.
- 10522bd: **State the shared mapping rows, and let the checker reach them (#275).**
  
  `docs/content-format.md` § _Mappings every type shares_ promised eight rows that
  every one of the sixteen per-type tables omits "on the stated grounds that they
  appear here", and then stated none: both tables were header-only, from the commit
  that first committed the specification. The fields they cover were therefore
  specified nowhere, and the note pointing at them pointed at nothing.
  
  Both tables now carry their rows. The shared table states `name.full`, `img`,
  `id`, `packFolder` / `folder`, `shortcode`, `data.templatePriority`, `actionDefs`
  and `notes`; the actor-types table states `data.portrait`. `being` and `vehicle`
  had restated `data.portrait` and `data.templatePriority` in their own tables, and
  no longer do — that duplication is what the section exists to remove.
  
  **The rows are confirmed rather than asserted.** `parseContentFormat` read
  mapping tables only inside a `### type:` section, so a table standing before the
  first one was invisible and its rows were checked by nothing. A mapping table in
  that position is now the shared one — position is the whole distinction, since
  the document's own argument for stating these once is that they belong to no type
  in particular — and its rows become claims like any other.
  `npm run lint:content-format:schema` confirms 86 where it confirmed 84, the seven
  new ones being the shared tables' `system.*` targets.
  
  A shared claim carries `shared: true` and is scoped to `the shared mappings`
  rather than to a type, which keeps it out of the per-type field-drift check (it
  has no field declaration to drift from) and reads as prose in a diagnostic:
  _the format maps `shortcode` in the shared mappings to `system.notAField` in
  sohl_.
  
  Two asymmetries the rows exposed are stated beside them rather than smoothed
  over: `actionDefs` and `notes` are declared on every SoHL Item subtype and on no
  SoHL Actor, and SoHL's `system.docHtml` is an Item mapping with no shared source
  to be a row of. A third — HM3 carrying `flags.hm3.templatePriority` on an Actor
  and not on an Item — is a gap in the pass rather than in the table, and is
  tracked as #283.
- 941b672: **A field's shared source and its legacy in-block key are two declarations**
  (#305) — so a field can move into `data:` without a flag day.
  
  `FieldSpec.name` carried both jobs, and they came apart the moment `data:`
  (#128) put every type-specific fact under a container. `resolveFieldValue` reads
  four positions, and steps 2 and 3 were **both keyed on `name`**:
  
  | step | position                    |
  | ---- | --------------------------- |
  | 1    | `<block>.system.<to>`       |
  | 2    | `<block>.<name>` — in-block |
  | 3    | the shared source `<name>`  |
  | 4    | the field's default         |
  
  So `name: "species"` reached `hm3.species` and could not see `data.species`,
  while `name: "data.species"` reached the shared source and could not see
  `hm3.species` — and each yielded the field's **default** wherever only the other
  position was authored. Silently: the field compiles, the document is emitted,
  and the value is simply gone.
  
  Two things followed. The specification's shared→system mapping was implemented
  _nowhere_ — `grep 'name: "data\.'` returned zero hits across all 58 declarations,
  so rows the format states (`data.species`, `data.gender`, `data.occupation`)
  were read by nothing. And no safe transition existed: every other retirement here
  — `package:`, `image`, `archetype`, `relation` — works because **both spellings
  are read while the corpus moves**, and one property could not offer that.
  
  **`legacyKey` separates them.** `name` is the shared source; `legacyKey` is the
  key the system block still carries, and step 2 keys on it. Absent, it falls back
  to `name`, so every declaration written before this resolves unchanged.
  
  - **Both are read, the current position wins.** A note that has not been swept
    is still saying what it means.
  - **The legacy read is _reported_**, as a warning — at compile through
    `legacyKeyMessage`, and in the frontmatter lint — so a sweep has a progress
    signal, matching `RETIRED_FIELD_ALIASES`. A field that declares no `legacyKey`
    is not mid-sweep and is never reported; that would put a finding on every
    field of every note.
  - The lint accepts the legacy key as a key of the block, rather than reporting
    `sohl.species` as a property no `being` has against exactly the notes the
    sweep has not reached.
  - The format check normalizes `data.` on **both** sides, so a moved declaration
    still pairs with the specification row that states it.
  
  **HM3's three actor rows are declared as the sources the format names** —
  `data.species`, `data.gender`, `data.occupation` — while keeping the in-block
  key every note writes. Measured over the four content trees: 2,512 `being` notes
  compile byte-identical to before, and all 2,512 read the legacy position, which
  is the count #126 has to take to zero.
  
  This is the mechanism the `data:` half of #126 and all of #129 were blocked on.
- 4926fb8: **A note whose type the format specifies but nothing compiles gets a finding of
  its own.**
  
  The unclaimed-type check had two messages, and a third thing can be wrong — the
  only one that is not the author's fault. `docs/content-format.md` documents the
  type and the vocabulary declares its properties, so a note written against the
  published specification is correct; this toolchain simply has not implemented it
  yet.
  
  It earns its own wording because the other two both mislead there. Naming a
  missing pack or registry sends an author to `package-build.config.yaml`, where
  nothing they can write will help; saying the type is unknown flatly contradicts
  the specification they read it in.
  
  The message is chosen from the vocabulary rather than from a list of types, so
  each specified-but-unimplemented type is covered as it is declared.
- 28ae4b3: **A content table can be written in SQL, queried over the content index** (#246).
  
  Tables were written in Dataview's query language, chosen when the corpus lived in
  an Obsidian vault so a table rendered live while authoring. The vault is gone, and
  what remained was a hand-written parser and evaluator for someone else's language,
  kept faithful to semantics nothing checked it against.
  
  The query is **real SQL, run by DuckDB** — not a dialect maintained here. That is
  the point: a partial reimplementation would accept some valid SQL and silently
  misread the rest, which is worse than an unfamiliar language because the boundary
  is invisible.
  
  ```sql
  SELECT address.slug AS _ref,
         sohl.kbcat   AS _section,
         name.full    AS "Name",
         sohl.weight  AS "Weight"
  FROM notes
  WHERE type = 'miscgear'
  ORDER BY sohl.kbcat, name.full
  ```
  
  **`sohl.weight` and `name.full` read in a query exactly as a note authors them.**
  DuckDB reads the index as JSON and infers a `STRUCT` per nested object; a
  column-per-path table would force `"sohl.weight"` in quotes and a JSON column
  `sohl->>'weight'`. `union_by_name` is what makes it work across a corpus where
  every note type's system block differs.
  
  **What SQL cannot say, the projection says.** Which column links, and where a
  section breaks, are decisions about output rather than relational operations, so
  they ride as underscore-prefixed aliases — `_ref` and `_section` — which are
  ordinary SQL, need no fence options, and sit where the author is already looking.
  `_section` is why one query replaces the forty near-identical blocks
  `Rules/Gear.md` needs today: it emits a headed table per distinct value, in the
  order the authored `ORDER BY` produced.
  
  `sql allow-empty` and `sql section-level=3` ride on the fence, as `dataview
  allow-empty` already does, because both are statements about the directive rather
  than part of the query.
  
  **Both spellings work.** Every one of the 177 tables in the corpus is still
  `dataview`; those now also report a warning naming this issue, and nothing else
  changes for them. Nothing is opened for a tree with no `sql` directive, so this
  costs a tree that has not converted one walk and no database.
  
  _DuckDB is a **build** dependency, not merely a development one — every
  consumer's CI runs a compile. It adds about 114MB to an install._
- 9d89f31: **A `sql` content table takes org-babel header arguments, and a dependency's
  notes are a schema** (#246).
  
  **Header arguments.** Statements _about the directive_ — as opposed to the query
  — were an ad-hoc bare word (`allow-empty`) and a `key=value`
  (`section-level=3`), each matched by its own regex: a grammar only in the sense
  that two regexes are one, with no room for a third property that did not also
  invent a third spelling. They are now org-babel header args, written after the
  language:
  
  ````
  ​```sql :section-level 3 :allow-empty
  ````
  
  **The language word stays first and stays plain**, so GitHub, Prettier and every
  other markdown reader still highlight the block as SQL and ignore what follows.
  
  The grammar is org's, which is a real one with a specification and an editor
  that completes it: a key is `:name` starting a word (so `:caption Gear: the
  tables` is one argument); a value runs to the next key, spaces included; a
  valueless key is `true`; a value may be `"quoted"` to hold a key-like word; a
  repeated key takes its last value. `parseHeaderArgs` lives in `code-fences.mjs`
  and every argument reaches the caller, so a property this module makes no use of
  is still readable — the point of taking a grammar rather than a regex per
  property.
  
  The `sql` fence has never shipped, so both old spellings are simply gone rather
  than retired. `dataview` keeps its bare `allow-empty`: it is the retiring
  language and its grammar is frozen.
  
  **A dependency is a schema.** Each package this one depends on is attached as a
  schema named after it, so a satellite can tabulate what it builds on:
  
  ```sql
  SELECT name.full AS "Name" FROM sohl.notes WHERE type = 'skill'
  ```
  
  This package's own notes stay at the unqualified `notes`, and one query may read
  both — joining your beings against the skills they cite is a `FROM` clause. It
  costs no fetch and no configuration: every dependency's published index is
  already in the metadata cache when a compile starts, because resolving addresses
  across packages needs it.
  
  Which dataset a query reads is `FROM`'s job, not a fence property naming a file.
  A path in authored content writes a build artifact's name into the corpus, so
  renaming the artifact would mean sweeping every note that cited it — and _which
  dataset_ is exactly what SQL already has a clause for, the same rule that keeps
  `_ref` and `_section` ordinary SQL rather than fence options.
- 3bf9020: **The address lint reads the content index too** (#243) — so
  `content-build lint` is now **one** derivation of the corpus rather than two.
  
  The command already derived the index: its link check is built from it and its
  `sql` tables select over it. Then it walked the whole tree a second time to
  reach `lintContentTree`. One command, two answers to "which files are the
  corpus?", and findings reported side by side that were drawn from different
  ones. The records are now derived once by the command and handed to every pass
  below it, this one included.
  
  **It lints what the author wrote.** A record is the note's frontmatter plus the
  keys the index derives, so the frontmatter is recovered with
  `authoredFrontmatter` — handing a lint the derived keys would have it reasoning
  about `address:` and `anchors:` as though someone had typed them.
  
  **Faster, for the same reason it is more correct.** Over `sohl`'s 1,685 notes
  `content-build lint` goes from about 1.9s to about 1.3s: the second whole-tree
  walk is gone. Findings are byte-identical.
  
  `lintContentTree` takes `config`, already-derived `records`, and the `problems`
  collector, so a note the index cannot record is reported with its position and
  the rest of the tree is still linted — the contract every converted reader now
  shares. It refuses an unstated scope in the same words the others do.
- 9972484: **A compile read every note twenty times. Now it reads it twelve** (#243) —
  and the whole compile runs on one corpus rather than one per pass.
  
  Measured over `sohl`'s 1,685 notes: **33,700 note reads**, exactly twenty each.
  Four per pass — the content-wide link index, the table-search corpus, the `sql`
  directive scan, and the pass's own walk — across five passes that convert
  wikilinks. Every one of those four is a pure function of the same three things:
  the tree, the scope, and the pack router. **None of the three varies between the
  passes of a single compile**, because `generatePacksJson` resolves one router
  and hands it to all of them. So the passes were computing the same answers over
  and over, and — the part that matters — each was free to compute a _different_
  one.
  
  They are derived once now, in `buildCompileCorpus`, and every pass is handed the
  result. The compile loop enumerates the index rather than walking, then reads
  each note for its **prose**: the index deliberately carries no body, and none of
  the `bodyLine`/`bodyColumn` a diagnostic needs, so that read stays — it is a
  read the pass was already making. What it no longer does is decide for itself
  which files to make it over.
  
  | over `sohl`'s tree | before               | after                     |
  | ------------------ | -------------------- | ------------------------- |
  | note reads         | 33,700 (20 per note) | **20,220 (12 per note)**  |
  | compile wall time  | ~10.5s               | **~6.7s**                 |
  | emitted documents  | 3,091                | **3,091, byte-identical** |
  | diagnostics        | 33                   | **33, identical**         |
  
  **The record accessors move to `engine/index-records.mjs`.** Deriving the index
  reaches the pack router and the manifest emitter, and those reach the compilers
  — so `engine/helpers.mjs`, which the compilers load, cannot import
  `content-index.mjs` without closing a cycle. Nothing about _reading_ a record
  needs that machinery: `noteFile`, `authoredFrontmatter`, `isNoteRecord` and
  `DERIVED_KEYS` are pure functions over a plain object. `content-index.mjs`
  re-exports them, so the split is an implementation detail of the import graph
  rather than a second place to look.
  
  `buildContentLinkIndex` and `collectContentDocs` now **require** the corpus
  their caller holds, refused by `assertSuppliedCorpus` the way an unstated scope
  is refused by `assertStatedScope`. That is not a workaround for the cycle: a
  compile runs several passes over one tree, and requiring the answer to be handed
  in makes the sharing structural rather than remembered.
  
  **Two ambient-configuration reads go with it**, the same class as every other
  one #243 has turned up: `buildContentLinkIndex` derived each note's id through
  `resolveNoteId(fm)` with no package, and `collectContentDocs` synthesised each
  row's `package` through `searchableFrontmatter(fm)` with none — both falling
  back to whichever configuration the working directory answers with, rather than
  the one the build resolved.
  
  A note the index cannot record is reported and counted by the compile exactly as
  the compile loop reported it when the loop was the first to see it — it is the
  same refusal, deferring to the same `assertNoDeclaredPackage`; only which pass
  meets the note first has changed.
- 5a476cd: **The rest of the compile reads the index too** (#243). With #300 this takes a
  compile from **20 note reads each to 9**, and from ~10.5s to ~5.4s over `sohl`'s
  1,685 notes — with all **3,091 emitted documents byte-identical** and the 33
  diagnostics unchanged.
  
  Four whole-tree walks go:
  
  - **The scenes pass** collected every note to find map notes and item effects.
    It reads the shared corpus, and opens a file only for a map note's prose —
    three files in `sohl` rather than 1,685.
  - **The unclaimed-type check** (`note-claims`) walked before any pass ran, so
    the check that reports "no pack claims this type" was answering about a
    different corpus from the one the passes then compiled.
  - **The `sql` directive scan** discovered which notes carry a directive by
    walking. It still reads each body — the index carries no note text — but
    _which files_ is no longer a second answer.
  - **The folder-note index**, which is the interesting one; see below.
  
  **Three more ambient-configuration reads**, the same class as every one #243 has
  turned up: the scenes pass built a fresh `packRouter()` twice rather than using
  the compile's, and the folder-note index took its package from
  `contentPackage()` rather than from the configuration the build resolved.
  
  **A trap worth naming, because the next conversion will meet it.** A record's
  `id` is not "the id the author wrote". The index fills one in for every
  addressable note (#270), and `collectFolderNotes` treats `fm.id` as an
  **authored pin** that wins over the id it derives under the folder namespace —
  so handing it records would make every folder look pinned and file each one
  under an id the packs do not address it by. `pack-folder` caught it. The index
  cannot tell a pin from a derivation, so the folder notes are read from disk:
  selected by the index, frontmatter from the file. That is the settled rule of
  #298 doing real work — the file carries what the index deliberately normalises
  away — and it is 79 reads, not 1,685.
  
  `unclaimedNoteFindings` now requires the corpus its caller holds, like
  `buildContentLinkIndex` and `collectContentDocs`.
  
  _`collectFoundryEntries` keeps its walk deliberately: it has no production
  caller — the link manifest it served was deleted in #271 — so converting it
  would change an exported signature for no compile it takes part in._
- e0228f5: **The site build reads the content index, which completes #243's conversion.**
  Every pass that reads this repository's content tree — four checks, the whole
  compile, and now the site — runs on one derivation of the corpus.
  
  The site walked the tree **twice**, once for homepages and once for content
  pages, and each answered "which files are the content?" for itself. It derives
  the corpus once and hands it to both. The note is still read for its
  `{fm, body}`: the index carries no note text, and a page _is_ its text.
  
  **The reordering everyone was warned about does not exist.** This module kept
  directory order deliberately — "a site's emitted pages should not reorder for no
  reason" — and index records are content-path ordered, so converting it looked
  like a change to shipped output. It is not, and this was measured rather than
  argued: over `sohl`'s tree the emitted mount is **byte-identical, all 1,749
  files**, and the build's 82 diagnostics are identical **including their order**.
  Emission order never reaches the mount — each page is written to its own file at
  an address derived from its frontmatter, and the first-writer-wins fallbacks
  that once made order load-bearing went with the bare `[[Name]]` form (#180).
  
  A content-path order is also the better of the two: directory-read order is a
  fact about the filesystem rather than about the content, so it can differ
  between two checkouts of one tree.
  
  **`collectTreePages` is deliberately not converted.** It walks an auxiliary tree
  (`site.trees`, the developer documentation) which is not the content tree and
  appears in no record — converting it would be reading the wrong index.
  
  _The two content-tree walks that remain are both right where they are: the
  content index's own derivation, and `collectFoundryEntries`, which has had no
  production caller since the link manifest was deleted in #271._
- d17dc98: **`title: ""` is now a warning** (#218).
  
  The two art fields follow a rule — `null` falls back, `""` is blank on purpose —
  and `title` was kept off it because the top-level key simultaneously fed an
  affiliation's `system.title`, so `title: null` compiled the literal `"null"`.
  That collision is gone: the field declares `topLevelMeans`, and the two spellings
  no longer meet.
  
  What is left is the page heading. The emitter is `fm.title ?? name`, so `""`
  survives, the page publishes with no heading, and it sorts to the front of its
  section landing ahead of every named page. Fifteen notes in `sohl-thalorna` are
  in exactly that state.
  
  A _warning_ rather than an error: the value is legal under the rule, and a page
  that genuinely wants no heading may keep it — it just has to mean it.

### Patch Changes

- 72ce6c2: **`CONTENT.md` names the template priority by its settled name** (#266).
  
  The shipped specification still described the field as `archetype`, written to
  `system.archetype`, and its worked example authored `archetype: 1` inside the
  `sohl:` block. All three were wrong in the same direction, and the example was
  the worst of them: it told an author to write the exact key the frontmatter
  linter now refuses, in a position that is no longer the field's home.
  
  It now describes what the build does — `data.templatePriority` is the shared
  home, reaching `system.templatePriority` in SoHL and `flags.hm3.templatePriority`
  in HM3, with the legacy in-block and top-level positions still read and
  `archetype` read last and refused by the linter. The emitted-keys list names
  `templatePriority`, and the example authors it under `data:`.
  
  The specification's one remaining use of `archetype` to mean the priority — an
  aside comparing a map's misplaced fields to it — says "the template priority"
  instead, since `archetypes` now means a different thing one letter away.
  
  The schema fixture's comment no longer reads as though
  `Song-of-Heroic-Lands-FoundryVTT#1836` were outstanding. It is merged; the gap it
  describes closes when SoHL 0.8.4 publishes, since the newest published artifact
  (0.8.3) still declares `archetype`.
- f97036b: **`kbcat` is documented** (#264), the last of the five universal keys the
  specification had never mentioned.
  
  `pack` and the template priority were described in the previous release; `kbcat`
  was the sharpest of the three gaps and the one left. It is read 51 times across
  SoHL's knowledgebase layouts and authored on more than 1,300 notes, and
  `docs/content-format.md` said nothing about it at all — while already using
  `sohl.kbcat AS _section` as the worked example of a content table, so the
  specification demonstrated the key without ever defining it.
  
  It is now described beside the compendium folder, as the one key in that section
  that answers _where does this appear_ for the web rather than for Foundry:
  `pack` and `packFolder` place a document in a compendium, `kbcat` places a page
  in a list. Nothing compiles it — it reaches a published page because frontmatter
  is copied onto that page, where a layout groups by it.
  
  Three things an author cannot infer from the corpus are stated:
  
  - **It is editorial, and independent of `subType`.** Neither is derived from the
    other, and `kbcat` both subdivides a subtype — `trauma`/`physcond` lists as
    `physdisability`, `physfeature` or `physprivations` — and renames one for
    display, `trauma`/`fear` listing under `phobias`. Most notes carrying a `kbcat`
    declare no `subType` at all, so a disagreement between the two is not an error
    to correct.
  - **The value is free-form and nothing validates it.** There is no configured
    list of categories, and the frontmatter check knows only that `kbcat` is a key
    every type may write. So a misspelled category is not a build error and is not
    dropped — it silently becomes a group of one.
  - **A note that writes none is dropped from the list entirely.** Grouping is by
    the key, so a page with no value falls in no group and is simply absent from
    the list page — not last, not under a fallback heading — with nothing reported
    at either build. Every note of a listed type in SoHL's tree carries one today
    and nothing here enforces that, which is one of the questions the content index
    exists to answer.
- 09a2112: **`pack` and the template priority are documented** (#264).
  
  `docs/content-format.md` is the published statement of what a note may write, and
  `pack` — one of the five universal keys, which every note type may write and the
  router has always read — appeared in it only as one incidental sentence inside
  another type's section.
  
  It is now described where it belongs, beside the compendium folder: what it
  names, that `<system>.pack` overrides it for one system, that an unstated one
  falls back to the pack of its type marked `default: true`, and the three
  declarations that are refused — a companion pack, a pack nothing answers to, and
  a pack of another document type.
  
  The **template priority** is documented too, and it needed more than a field
  description: it is a priority, and priorities only mean something against the
  ranges that divide them. Opening a Create dialog gathers candidates from the
  world and every matching compendium — other modules' included — filters them to
  the `(type, subType)` being created, dedups by `shortcode`, and takes the highest
  priority, breaking ties by nearest source and then a stable UUID. So the
  specification now states the reserved ranges: `0`–`98` for SoHL and HM3, `99`–`999`
  for other HeroicLands packages, `1000`+ for everyone else. Since the highest wins,
  anyone else's template always beats content shipped from here — which is the point.
  
  It also records what the tri-state costs: the field is **required** on every note
  SoHL compiles into an Item or an Actor, because "not a template" has to be said
  rather than left out, and `0` is a real priority — the one SoHL's own templates
  ship at — rather than an absence. And that HM3 keeps it in `flags.hm3`, its data
  model having no field for it, where SoHL keeps it in `system`.
  
  **The name is now `templatePriority` on all three sides** — the authored key,
  `system.templatePriority` and `flags.hm3.templatePriority`. It had been three
  different things: a note writes `archetype`, the mapping table said
  `data.templatePriority`, and the SoHL target said `system.template`. The
  specification and the schema fixture are normalized here; the build reads both
  spellings through the transition (#266), and the system's own rename is
  `Song-of-Heroic-Lands-FoundryVTT#1836`. That is more than a rename — it frees the
  word, because `archetype` is being repurposed for a different idea entirely: the
  _sort_ a character is, which is a kind and not a priority.
  
  `kbcat` remains, and #264 tracks it: read 51 times across SoHL's knowledgebase
  layouts, and the specification has never mentioned it.
- 0e8b414: **A folder's `parent` may be a map keyed by pack, and the lint now agrees**
  (#288). `folderFields()` has read both forms since #276 — a folder's _identity_
  is one thing and its _hierarchy_ another, and both large trees file the same
  folder under a different parent in the items pack and the journals pack. The
  vocabulary typed the field as a bare `LINK`, so `content-build lint` required a
  scalar and rejected every note using the form the specification prescribes: 46
  findings against `sohl-thalorna` and 3 here, exactly the notes #276 documents as
  its motivating cases and no others. Every note using the form was a finding, and
  no note using it was not.
  
  `parent` is declared `scalar-or-map` now, and a map written in that form is
  checked **entry by entry** rather than as one value — the correction an author
  has to make is one pack's address, not the whole map, and quoting the map back
  named every entry that was right alongside the one that was not. An explicit `~`
  under a pack key still means _at the root there_, which is a different statement
  from saying nothing.
  
  **A pack key naming no declared pack is a finding of its own.** Nothing checked
  it before, because the whole value was rejected before it was read. It is not a
  harmless surplus: the compile asks the map for the pack it is writing and falls
  back to `default` when there is no such key, so a mistyped `journal:` filed the
  folder wherever the default put it — exactly the hierarchy the key was written
  to override, and silently. `content-build lint` passes the configured pack names
  (companions included) for the check; a caller that supplies none makes no claim
  about the keys, as it already does for the vocabulary itself.
  
  The specification's `### type: folder` table types `parent` as the scalar-or-map
  it is, so the two cannot disagree again from opposite sides of one field.
- 655d901: **`content-format notes` reads the content index, and with it every check
  does** (#243).
  
  It was the last one measuring the tree for itself, and it is the check whose
  whole output is a _count_ — 3,812 findings across `sohl`'s 1,685 notes. A report
  that measures the corpus against the declared vocabulary has to be looking at
  the corpus the compile will build, or its counts describe a tree nobody ships.
  
  It measures what the author wrote, recovered with `authoredFrontmatter`: this
  compares a note's fields against a declared vocabulary, and `address:` is in no
  vocabulary. It also joins the shared contract the other checks now have — a note
  the index cannot record is reported with its position and the rest of the tree
  is still measured.
  
  `bin/content-build.mjs` no longer walks a content tree at all.
  
  _Findings are unchanged: 3,812 across 1,685 notes, identical._
- 0651b1a: **An HM3 item records its template priority, as an HM3 actor already did**
  (#283).
  
  `data.templatePriority` is the shared statement that a note is a starting
  template, and the specification states it as a row every type maps:
  `system.templatePriority` in SoHL, `flags.hm3.templatePriority` in HM3. Only
  HM3's **Actor** pass made that mapping. Its Item pass emitted whatever `flags`
  the note itself authored and nothing more, so an item note declaring the
  priority compiled into a SoHL item that knew it was a template and an HM3 item
  that did not.
  
  **It was silent on both sides of the build.** The note is well-formed and the
  pack compiles; an omitted flag is exactly how this system says _not a template_,
  so a lost priority and a deliberate one are the same output. Nor could the
  emitted-key check see it — that compares what a pass writes against the
  receiving **schema**, and a flag is declared by no schema. Every gear, skill and
  trauma note in a tree carrying an `hm3:` block was affected, which is most of
  them.
  
  **The rule now lives in one place.** `hm3/template-priority.mjs` holds it and
  both passes call it, rather than each carrying a copy — two copies being two
  chances to diverge again, which is the failure being fixed. `SystemItemCompiler`
  gains a `commonFlags()` hook alongside `commonSystem()`, defaulting to the
  authored flags alone, so a system that keeps a shared fact in flags has a seam
  to say so at.
- e4c16ad: **The item catalogue picks the newest cached version numerically, not by string
  sort** (#272).
  
  `foreignItemCatalogDirs` chose among several cached versions of a dependency
  with a plain `sort()` over directory names of the form `<id>@<version>`. That is
  a **string** comparison, so `sohl@0.8.10` sorts _before_ `sohl@0.8.2` and the
  build resolved its embedded item references against the older catalogue.
  
  Nothing reported it, and nothing could: both caches are complete and stamped,
  and the older one is a perfectly valid catalogue — it simply answers for the
  wrong version. Several versions coexist whenever a pinned version is raised
  without clearing `build/cache/foreign`, which is the ordinary case, since a
  fetch writes the newly declared version beside the old one rather than replacing
  it.
  
  The content-index cache already compared version segments numerically for
  exactly this reason. That comparison is now shared as `newestVersionDir` rather
  than written once per cache: two copies were two chances to get it wrong, and
  this is the copy that was wrong.
- d17dc98: **One reader for a note's anchors.** `engine/content-links.mjs` kept its own,
  and it disagreed with the content index's: it matched `{#([a-z0-9-]+)}` where
  `collectAnchors` matches `{#([^}]+)}`. So an anchor with a capital in it —
  `{#CalendarFormat}`, three of them in `sohl`'s own content — existed for the
  index and for the compilers, and did not exist for the check of them.
  
  Nothing links to one today, so the disagreement was latent. The first link to
  one would have been reported dead against a heading plainly present in the
  file, which is the worst shape a finding can take.
  
  The specification puts no charset on the id — "`#id` represents an id anchor
  named `id`" — so the narrower pattern was this module's invention rather than a
  rule it was enforcing. That is the argument for one reader rather than a
  well-chosen one, and the first thing #243 asks for: the corpus and everything
  derived from it answered in one place.
- e242701: **#241's closing note, checked and pinned.** It asked whether `vehicle` and
  `armorlocation` were second instances of the trap it reported — a type declared
  and validated that no pack can route. Neither is, and they are not the same case
  as each other:
  
  - **`armorlocation` is HM3's.** The specification says "HM3 only", it has no SoHL
    form, and `hm3/document-subtypes.mjs` maps it. A SoHL configuration claiming
    it would be wrong, so its absence from `SOHL_DOCUMENT_SUBTYPES` is the answer
    rather than a gap. Nothing asserted that, so nothing would have noticed a row
    appearing there by mistake; now something does.
  - **`vehicle` is specified but not yet implemented, and says so.** A note of that
    type is already reported as _"the content format specifies `vehicle`, so the
    note is not wrong — this toolchain has not implemented the type yet … do not
    author the type until a release compiles it"_. That is the opposite of #241,
    where the failure was silent and misattributed to the note.
  
  No behaviour change: this adds the two assertions and the reasoning, so the
  next reader does not have to re-derive it from four files.
- dadbec3: **`content-build lint` and `content-build site` reach the content again** — they
  threw on the first note for every consumer.
  
  #243 made `walkMarkdownTree`'s scope a required argument, which was the point:
  the default it removed read whichever configuration resolved from the working
  directory rather than the one the caller was working under. Two CLI callers had
  been living on that default and were not converted with the rest — so both
  commands failed immediately, reporting nothing about the tree.
  
  This repository ships no content, so nothing in its suite had ever _run_ those
  commands over a tree; every test called the engine directly with arguments it
  supplied. A test now builds a small content tree and runs `lint`, `links` and
  `site` against it, asserting they reach the notes at all — and that they honour
  the configured `skipDirectories` rather than reading a directory the tree said
  to skip.
- ae9ef89: **#243's two open questions, settled** — one by measurement, one by finding it
  had already been answered.
  
  **1. The index does not record frontmatter-key positions, and should not.** The
  question was whether a pass reading the index could report a field defect
  without opening the note. The numbers are not close: over `sohl`'s 1,685 notes
  the index is **3.0 MB** and holds **50,598 leaf values**, so a `{line, column}`
  on each would add roughly **1.6 MB — a 54% larger artifact** — for data read
  only on the _failing_ path.
  
  The rule that replaces it is the one the module was already built on: _the index
  carries what is **about** a note; the file carries the note's text and every
  position within it._ A pass needing either opens the file the record already
  names, which costs nothing it was not already paying — a check reads each note
  once for its body, and a compiler must read the prose regardless, so while it
  holds the bytes a position is free. An anchor's `line` is the exception that
  proves it: an anchor is structure a consumer addresses, not a locator for a
  diagnostic.
  
  `noteFile(contentBase, record)` is the one composition of a record's absolute
  path. There were **four** copies of it — one in each reader converted by #290,
  #292, #294 and #296 — which is the duplication #243 exists to remove, arriving
  by the back door. The index records the path relatively on purpose (an absolute
  one is a fact about the build machine, and would put a home directory in a
  published artifact), so composing it is a real step and belongs in one place.
  
  **2. "Not everything is a note" no longer holds.** The issue lists folder
  documents (`item-folders.yaml`) and the adventures that bundle scenes as
  configuration appearing in no record. Both became notes after it was written —
  folders in #260/#276, bundles in #263/#286 — and both are indexed today, a
  folder with its address and id, a bundle with the `Adventure` UUID it compiles
  into.
  
  What a folder record does not carry is a Foundry address, and that is the right
  answer rather than a gap: a folder materialises in **every** pack holding a
  document that references it, so no one UUID identifies it, and emitting one
  would publish an `Item` UUID for a `Folder` at an id no document carries. A
  homepage carries none for the opposite reason — it compiles into no document at
  all. Both are now pinned at the **record**, which is the level a pass driven by
  the index reads, with a bundle as the positive control.
  
  _No behaviour change: `lint`, `links`, `content-format notes` and both address
  maps are identical over `sohl`'s tree._
- 2669b57: **`undeclaredPaths` stops descending at a declared leaf** — a declared path with
  no children holds _values_, not fields (#126).
  
  A schema declares a path that has nothing beneath it for two ordinary reasons: a
  map with **dynamic keys** (a mystery's `skillAptitudes` is skill selector →
  modifier, an affiliation's `relations` is shortcode → standing) and a
  **TypedSchemaField** (`strikeModes`, discriminated by `type`). In both, what sits
  under the path is data an author wrote, not paths the schema names — so walking
  into one reports every entry as an undeclared `system` key.
  
  It stayed invisible because those maps are authored _outside_ `<system>.system`
  today, where nothing walks them. The moment a note authors one at the
  destination — which is what #126's corpus move does — each entry becomes a
  finding: `sohl.system.skillAptitudes.zepharis`, `…strikeModes.impale`, one per
  key. Measured on a migrated `sohl-thalorna`: **324 findings, none of them a
  defect**, and they would have made the migration look like it had broken 62
  notes.
  
  Descent is now conditional on the schema declaring something _beneath_ the path.
  `body.structure` declares `parts` and `zones`, so it is a real container and an
  undeclared `adjacent` under it is still reported; `skillAptitudes` declares
  nothing beneath it, so its contents are a value.

## 17.2.0

### Minor Changes

- ce40274: **The content index now carries every address the link manifest does**, which
  is the substance of folding the two artifacts into one (#239).
  
  Each record gains a `foundry` block — `{ uuid, anchors }` — and **an item note
  now emits two records**: the item, and its documentation journal. The journal is
  a document in its own right, with its own canonical address
  (`doc<type>/<shortcode>`), its own UUID and its own pages, so it gets its own
  record rather than being nested inside the item's. Resolving
  `docaffliction/blkdth` is then the same lookup as resolving anything else,
  instead of the one address in the index reachable only by knowing to look
  somewhere else.
  
  The two are linked in both directions: the item carries `documentation`, the
  journal carries `documents`.
  
  **The journal's record is lean, and deliberately not the note's frontmatter.**
  The item's `sohl:` block describes the item; copying it onto the journal would
  assert things about the journal that are not true, and double the file to do it.
  The journal carries its addresses, its name, its anchors and the file it came
  from.
  
  **Derived by the manifest's own code, not a second implementation.** A UUID is a
  function of the note's `type`, its authored `id` and the pack router —
  frontmatter and configuration, nothing from a compiled pack — so the index's
  existing walk already had every input. Verified against `sohl`: **2,988 UUIDs
  and 1,510 anchor maps, matching the manifest exactly, with none missing on
  either side.**
  
  Two smaller changes fall out of it:
  
  - `emitContentIndex` reports `notes` and `records` separately, because an item
    note is one note and two records and reporting one as the other overstates the
    tree. Records sort by path, then canonical address, then id — the address
    before the id, because an item's two records share a file and only one carries
    an id.
  - `entriesForNote` takes `docEntryTypes` from its context instead of reading the
    ambient configuration. It is what `manifestContext` already promised — "the
    pass itself is a pure function of its context" — and it was not true: the
    emitter consulted whichever configuration `loadPackConfig()` found, not the one
    it was handed. A fixture that never declared the type it asserted was passing
    on that leak.

### Patch Changes

- 6a3d083: **`package-build labels check` crashed for every consumer in 17.1.0.**
  `labels.mjs` was added and not listed in `package.json` `files`, which is an
  explicit whitelist, so the module never reached the tarball and the command
  threw `ERR_MODULE_NOT_FOUND` on the import the release notes had just
  announced.
  
  Adds the module to `files`, and a guard so the class cannot recur: a new test
  reads the root-relative imports out of `bin/` and requires each one to be
  published, by name or by a containing directory entry. Verified by removing
  `labels.mjs` from `files` again and watching it fail.
  
  The failure could only appear in a consumer, after publish — locally the file
  is simply there, so every check passed.

## 17.1.0

### Minor Changes

- 9d6a52f: **New: `package-build labels check`.** The issue-label registry has two faces
  that must agree — `.github/labels.yml`, which is synced to GitHub, and the §3
  table in `.github/ISSUE_REPORTING.md`, which is what a person reads. Neither
  derives from the other, so either can drift, and nothing notices until an issue
  is filed against a label that does not exist or the sync pushes one the
  documentation never mentions.
  
  It arrives here because **every repository wants it and only the paths ever
  differed** — it was a `utils/check-labels.mjs` copied per repository, which is
  the shape a shared check takes just before its copies start disagreeing. Same
  argument that moved the no-attribution check to a shared action.
  
  Two things improve in the move:
  
  - **Findings are compiler-parseable and located.** The original printed prose
    to stderr; this reports `.github/labels.yml:73:9: error: …` against the file
    each finding belongs to, so a missing row is located in the documentation and
    a missing entry in the registry.
  - **The documentation path is an option.** `--doc` defaults to
    `.github/ISSUE_REPORTING.md`; `Song-of-Heroic-Lands-FoundryVTT` keeps its at
    `kb/dev-docs/how-to/issue-reporting.md` and now needs no separate script.
    `--registry` likewise.
  
  A missing §3 is reported once, as its own failure, rather than as every label
  having drifted. An over-long description is caught here too — GitHub answers a
  bare 422 naming neither the label nor the limit.
  
  Verified against every repository that has a registry: `sohl-thalorna` (12),
  `sohl-kethira-basic` (11), `harn-adventures` (11), `harn-ensemble` (12) and
  `Song-of-Heroic-Lands-FoundryVTT` (16) all agree — and it found real drift in
  `HarnMaster-3-FoundryVTT`, where `good first issue` and `help wanted` are in
  the registry and absent from §3.

## 17.0.0

### Major Changes

- fdd7094: **The linter now implements the format it publishes.** `docs/content-format.md`
  and the vocabulary had drifted, silently and in both directions, and nothing
  compared them.
  
  **Five documented types reached no schema** — `place`, `lore`, `scenario`,
  `vehicle` and `armorlocation`. A note using one was reported as having no
  schema and then _skipped entirely_: `lintNote` returns after that finding, so
  the note's `data:`, `subType`, references and system block all went
  unexamined. So the types were legal enough to author and not legal enough to
  check, and using one **suppressed** every other check on the note (#231).
  
  **Three documented `data` properties reached no vocabulary** — `epithet` and
  `symbol` on `affiliation`, and `lore` on both `affiliation` and `being`. The
  `data:` container is closed, so a note that followed the specification exactly
  was told its property did not exist _and the value was dropped_ rather than
  reaching the page (#232).
  
  `peoples` is **removed**, having widened to `lore` — the specification says so
  outright, and no tree authors it: "Nothing is lost by widening: the target's
  own subType already distinguishes a `folk` from a `law`." That removal is the
  reason this is a major; everything else here turns red trees green.
  
  Between them, on `sohl-thalorna`: **2,001 findings become 20**. The 1,981 that
  go were never content defects. The 20 that stay are: 18 embedded shortcode
  collisions and two genuinely stale keys.
  
  **The specification is executable now.** `tests/content-format-agreement.test.ts`
  parses `docs/content-format.md` and fails if a documented type has no schema or
  no vocabulary, or if a type's declared `data` properties differ in either
  direction from its documented table. Nothing compared the two before, which is
  why this drift lasted.
  
  Also corrects the specification itself: `macro`'s `macroType` and `macroScope`
  were tabled as `data` properties, but the compiler reads them with the
  `sohl`-field accessor — the `sohl:` block, then the note's top level — so
  `data.macroType` is not read at all. They are `sohl` properties, and the table
  now says so.

## 16.0.0

### Major Changes

- d734ac9: **Two embedded items on one actor may no longer share `(type, shortcode)`.**
  `content-build lint` reports each collision as an error, at the later entry.
  
  SoHL treats `(type, shortcode)` as a **logical identity** rather than a lookup
  convenience: two documents of one type bearing one shortcode denote _the same
  entity_, whatever their `_id`s or field values. It is unique within four scopes,
  one of which is an actor's own embedded items — and the invariant exists to keep
  that identity well-defined. Two colliding entries make "the same thing"
  ambiguous, and every match that resolves by it — compendium↔world
  reconciliation, archetype shadowing, `fvttFindItemByShortcode`, cohort
  membership, expression and effect references — becomes unsound.
  
  Nothing caught it. The compiler resolves each entry independently and
  distinguishes the two only when seeding `_id`, so a collision compiled to two
  documents with distinct ids and shipped unremarked:
  
  ```yaml
  items:
    - { shortcode: swim, type: skill, system: { masteryLevelBase: 30 } }
    - { shortcode: swim, type: skill, initSkillMult: 1 }
  ```
  
  Neither entry overrides `system.shortcode`, so both inherit `swim` from the
  template and compile to two `skill` items keyed `swim` on one actor.
  
  **The rule is decidable from frontmatter alone**, which is why it is a lint and
  not a compile step. An entry's effective key is `system.shortcode ?? shortcode`:
  a top-level `shortcode` merely selects the template the entry is written from
  and never reaches the document, while a template's own `system.shortcode` is its
  address by construction. Neither the catalogue nor a compile is needed to know
  what an entry will carry.
  
  Two entries written from one template are still fine when the second says which
  entity it is — `{ shortcode: Dgr, type: weapongear, name: "Dagger 2", system: { shortcode: Dgr2 } }`.
  The key is the _pair_, so two different types may share a shortcode, and an
  entry naming no key at all is left to the compiler, which already reports it.
  
  **Major**, because a tree carrying a collision goes red on adoption. Known at
  the time of writing: `Song-of-Heroic-Lands-FoundryVTT` 1 actor,
  `sohl-thalorna` 15, `sohl-kethira-basic` 0.
- 2e0d32e: **A note's address has one name: `packageAddress`.** `engine/content-address.mjs`
  exported it twice — as `contentAddress` and as `packageAddress` — and the two
  bodies had become byte-identical:
  
  ```js
  // before                              // after
  contentAddress(fm); // "doc-gear/"     packageAddress(fm); // "doc-gear/"
  packageAddress(fm); // "doc-gear/"
  ```
  
  `contentAddress` is removed. Import `packageAddress` from
  `@heroiclands/package-build/engine/content-address` instead; the two returned
  the same string, so nothing else changes.
  
  The names once meant different things — a note's address _within the content
  tree_, and its address _relative to the package_. They could differ while a
  `README.md` addressed its section rather than itself and while a page's URL was
  derived from `name.full`; the first went with the landing rules (#204, #208) and
  the second when a page's URL became its address (#181). What was left was two
  exported names for one notion, on a public subpath, with `contentAddress`'s
  documentation still describing an address "below the knowledgebase mount" that
  it no longer returned.
  
  `packageAddress` is the name that survives because it still says something true
  and load-bearing: the string is measured **from the package**, so a caller
  composing a URL or a manifest `path` prepends where the package is served. That
  is the one qualification a reader of the call site needs, and it is exactly the
  distinction the `url:` change in 15.0.0 turned on. Closes #226.

### Minor Changes

- e131f7b: Publish the note tree as a queryable index, instead of throwing every build's walk away.
  
  Every content build parses every note's frontmatter — the pack compilers, the site
  build, and the content-table expander each do it — and every one of them discards
  the result. Nothing outside a build could therefore ask a question about the
  content: _which beings carry no `kbcat`_, _what does this table actually select_,
  _did that type rename leave anything behind_ each needed a throwaway script that
  re-walked the tree. Eight dead tables shipped for weeks behind exactly that gap.
  
  `content-build content-index` emits one JSON Lines record per note — the whole
  frontmatter, plus a derived `file` (`path`, `folder`, `name`) and the configured
  `package` — so a question is one line of `jq`, and so an editor, a CI check, or
  another package's build can read the content without re-deriving it.
  
  **The record is the note, not a projection of it.** Nothing is selected, flattened,
  or renamed; a reader addresses `sohl.body.weight.base` because that is what the note
  says, which is also exactly what a `dataview` query writes. The refusal to impose a
  schema is deliberate: `sohl`'s frontmatter spreads 242 distinct leaf paths unevenly
  over 15 types, from 9 on a `macro` to 72 on a `being`, so a fixed column set would
  turn ordinary authoring into a schema migration. `package` and `file` are the two
  derived keys, and a note carrying either is an error rather than a silent overwrite.
  
  **Derived, disposable, byte-stable.** It writes to the new `paths.contentIndex`
  (`build/content-index/<package>.jsonl`) — never `paths.stage`, which is mirrored
  into a Foundry data root — so nothing may be authored against it and it need never
  be committed. Regenerating costs a frontmatter parse rather than a build, which is
  why it is a command of its own; and because rebuilding is the intended use, records
  are ordered by content path with the note id breaking ties and every object's keys
  are sorted at every depth, so a rebuild over an unchanged tree is a no-op. A tree
  that yields no note is an error, not an empty index: a reader takes the file as
  authoritative, and "this package has no content" is indistinguishable from a
  mis-pointed tree.
  
  **Every note's address, and every anchor it defines.** A record states
  `address.slug` (what goes inside `[[…]]` locally) and `address.canonical` (the
  package-qualified key the manifest files it under), plus every `{#slug}` anchor the
  body declares — each with its heading name, level, **line in the file**, and the
  `slug#anchor` link that reaches it. Neither address is new information, since both
  derive from `type` and `shortcode`; what the fields add is the rule, derived through
  the same `addressSlug` and `canonicalKey` the manifest and site build use, so an
  index cannot disagree with either about where a note lives. The payoff is that a
  wikilink — anchor and all — becomes checkable by lookup rather than by re-parsing
  the tree, and an editor can jump to a section instead of searching for it. What
  counts as an anchor is kept identical to what `splitPages` matches, and a test
  asserts the two agree.
  
  **A keyboard-typeable form of every name.** `nameAscii` states `name.full`
  reduced to printable 7-bit ASCII — `Kûrbúl ¾-Helm` → `Kurbul 3/4-Helm`, `Kèthîra`
  → `Kethira`, `Ærling` → `AErling`, `Þorn` → `Thorn`, `Straße` → `Strasse`. Names
  carry the setting's orthography and nobody types them, so anything searching or
  completing over the index needs a form a keyboard produces; stating one means
  every consumer folds the same way instead of each inventing its own and two
  searches over the same data disagreeing. It transliterates rather than strips,
  through the same `unidecode` table `slugify` already runs — so an ASCII name and
  a slug cannot disagree about a character, and `Kûrbúl` does not become `Krbl`.
  Emitted even when it equals the name, so a consumer never branches on whether a
  name happened to be ASCII; `null` only when the note has no name. `aliasesAscii`
  does the same for `name.aliases` in the authored order — an alias is the name a
  reader is at least as likely to reach for (`Killer Whale` for an orca), so a
  search has to match it too — and is an empty array rather than null when a note
  has none.
  
  `file.path` stays relative to the content root and is deliberately never absolute:
  an absolute path is a fact about the machine that built the index, so it would break
  byte-stability between checkouts and publish someone's home directory.
  
  Closes #224.

## 15.0.0

### Major Changes

- 5c16c02: Let a note's art path say "unset" and "blank on purpose" with two different values.
  
  `resolveImg` opened with `if (!raw) return ""`, and every caller then applied its
  own default to the result with `||` — `resolveImg(fm.img) || itemArt(type)`. So
  `""`, `null` and an absent key were one case: all three compiled to the type's
  default art, and a note had no way to say _ship no image_ at all.
  
  They are now three values with two meanings, the convention the project already
  holds for an optional "not specified" DataModel string (`nullable, initial: null`,
  so "unset" is one honest value rather than two):
  
  | a note writes  | it means                             | it compiles with |
  | -------------- | ------------------------------------ | ---------------- |
  | nothing at all | _unset_ — name me no art             | the type default |
  | `img: null`    | the same thing, said out loud        | the type default |
  | `img: ""`      | _blank on purpose_ — I want no image | no image         |
  
  **`resolveImg` returns `string | null`.** `null` for an unset path, `""` for a
  deliberate blank, the translation half unchanged. Every caller pairs its default
  with **nullish** coalescing: `sohl/items.mjs`, three in `sohl/actors.mjs` (`img`,
  `portrait`, and the prototype token's `texture.src`), and `engine/macros.mjs`.
  Not `||` — that collapses a deliberate blank back into the default and takes the
  distinction away again, and it does so silently, because `""` is falsy.
  `itemArt()` is unaffected: a registry entry with no art throws before the
  translation, so its result is never the unset case.
  
  **The default-art seam is a documented extension point, so this is the substance
  of the change, not a detail.** A consuming repository that pairs art with its own
  `itemBuilders` entry, or calls `resolveImg` from a builder of its own, gets the
  new reading of `""` whether or not it asked for it — which is why the sweeps have
  to come first. `sohl-thalorna` swept forty-five `img: ""` notes ahead of this
  release (HeroicLands/sohl-thalorna#134) and `sohl-kethira-basic` eleven
  `portrait: ""` beings (HeroicLands/sohl-kethira-basic#81); `sohl` authors neither,
  and its 3,125 compiled documents are byte-identical across the change.
  
  **Both art fields, because both go through `resolveImg`.** A being carries `img`
  (its token art) and `portrait` (its sheet portrait) independently; `portrait` is
  not a variant spelling of `img`, and the rule belongs to the translator rather
  than to one of the keys reaching it. This is not theoretical: `sohl-kethira-basic`
  writes `portrait: ""` on eleven beings and `img: ""` on none, so a change — or a
  guard — keyed on `img` alone would have called that tree clean and dropped every
  one of those portraits.
  
  **A warning for the old spelling.** The frontmatter lint reports `img: ""` and
  `portrait: ""` — in either authoring position — as the meaning-change they are, on
  the pattern the `package:` and retired-alias sweeps set: a warning, because the
  note still compiles, to a document that is merely iconless.
  
  **`title` is deliberately not on this rule.** It reads as a general rule about
  optional strings and it is not: on a `type: affiliation` note `title` is
  _simultaneously_ a declared item field whose default is `""`
  (`sohl/item-fields.mjs`), resolved from the very same shared top-level key the
  site emitter reads as the page title. `title: null` therefore does not fall back —
  it stringifies, and the compiled document ships the literal `"null"`. A `title` a
  note does not want is written by omitting the key; the emitter's `fm.title ?? name`
  is already correct and is untouched. The lint guard is `img`'s alone for the same
  reason.
  
  Delivers the `img` half of #218. The `title` half — the collision above — stays
  open.
- 63dfcae: **A note's own `title` no longer fills an affiliation's `system.title`** (#218).
  
  The two were never the same quantity. A note's top-level `title` is _the title
  of the note_ — the heading its page is published under, which the site emitter
  reads. An `affiliation` item's `system.title` is _the style of address the office
  carries_ — Ajaw, Warden, a person's style within the body. They collided only in
  spelling, and field resolution's third step, the shared top-level property, fed
  the second from the first.
  
  That step also answers **without** applying the field's default — only the
  in-block step does — so an authored `title: null` reached the `String()` coercion
  unguarded and compiled to the literal string `"null"`. Fifteen `sohl-thalorna`
  notes shipped `"system": { "title": "null" }` that way.
  
  **Nothing in any content tree relied on the fallback.** Across all three
  consumers — 295 `affiliation` notes in `sohl-thalorna`, 28 in
  `sohl-kethira-basic`, none in `sohl` — not one carries a non-empty top-level
  `title`, and `content-build package compile` emits byte-identical
  `build/packs-json` for all three. It is a major because the rule that decides a
  consumer's compiled documents changed with no configuration to restore it, and
  because the generated item-field reference moves (below).
  
  **The field is still authorable**, at the two positions that describe the
  document rather than the note: `sohl.system.title`, and the legacy in-block
  `sohl.title` that most trees already write. A membership's title belongs on the
  entry in a being's `sohl.items`, as its `system.title`. `data.title` is neither —
  `title` is not a `data:` property any note type declares, so `content-build lint`
  refuses it.
  
  **Declaring the exemption:** a field in an `itemBuilders` `fields:` declaration
  may now carry `topLevelMeans`, whose value is _what the note's top-level key of
  that name means instead_. Declaring it removes the shared top-level position from
  that field's resolution order, and the generated item-field reference prints the
  reason beneath the type's table, so an author reading it learns that the
  top-level key will not fill the field. A repository that commits that page should
  regenerate it.
  
  The value is the reason rather than a bare flag deliberately: a boolean would
  record the decision and lose the case for it, and the next person adding a field
  needs to know the question exists.
- a41b066: **A page states its address relative to the site root.** `site.base` is no
  longer written into a page's Hugo `url:` front matter — only into the `href`s
  this build renders and the base a link-manifest `path` is measured against:
  
  ```yaml
  # emitted page
  url: /doc-rulesintro/ # was: /sohl/doc-rulesintro/
  ```
  
  `site.base` was two quantities wearing one name. It is correctly _where the
  package is served_ — the prefix on every rendered `href`, and the base a
  manifest `path` is stripped against — and `/<contentPackage>/` is the right
  default for that. It was also written verbatim into each page's `url:`, and that
  is a different quantity: Hugo resolves `url` against `baseURL`, whose path for
  every consumer that exists **already is** the package base. So the prefix was
  written twice, and every content page — plus the homepage — published one
  package segment too deep:
  
  ```text
  /sohl/doc-rulesintro/                404      /sohl/sohl/doc-rulesintro/               200
  /thalorna/being-afzndhprnzr/         404      /thalorna/thalorna/being-afzndhprnzr/    200
  ```
  
  Not one address a link manifest advertised resolved: **0 of `sohl`'s 2,988
  entries**, and 0 of `thalorna`'s 2,585.
  
  **One value fed two readers that need opposite framings**, which is why no
  setting could fix it from a consumer: `site.base: "/"` bought the addresses and
  short-changed the hrefs, and the default did the reverse. They are now separate,
  and each reader gets the form it needs:
  
  | Reader                                              | Gets                        | Because                                                             |
  | --------------------------------------------------- | --------------------------- | ------------------------------------------------------------------- |
  | A page's own `url:` front matter                    | `/<type>-<shortcode>/`      | Hugo prefixes the site's `baseURL` path to it                       |
  | The address index a `[[wikilink]]` resolves through | `<base><type>-<shortcode>/` | A browser resolves the rendered `href` against nothing              |
  | A link-manifest `path`                              | `<type>-<shortcode>/`       | Measured against `site.base` and stripped; unchanged, byte for byte |
  
  The homepage moves with them: `homepageFrontmatter` states `/homepage-root/`,
  and no longer takes a `base` (nor does `writeHomepages`' fourth argument, which
  existed only to supply it). `trees` pages and section landings never stated a
  `url:` and are untouched — they take their address from their path.
  
  **Take this release and drop your `site.base`.** Both publishing consumers set
  `site.base: "/"` as a stopgap
  (HeroicLands/Song-of-Heroic-Lands-FoundryVTT#1813, HeroicLands/sohl-thalorna#131),
  which bought the correct addresses at the cost of same-package body links
  rendering `/doc-x/` rather than `/sohl/doc-x/` — dead either way, so nothing
  regressed. With this release the stopgap is no longer needed and no longer
  harmless: keeping it leaves those hrefs short. Delete the `base:` line and the
  default is right for both halves.
  
  **Verified against pristine `git archive origin/main` extractions of all three
  consumers**, in both configurations, through `content-build site` **and** Hugo
  0.165:
  
  | Consumer   | `site.base` | Page `url:`           | Rendered path                  | Manifest entries resolving |
  | ---------- | ----------- | --------------------- | ------------------------------ | -------------------------- |
  | `sohl`     | unset       | `/doc-rulesintro/`    | `/sohl/doc-rulesintro/`        | 2,988 of 2,988 (was 0)     |
  | `sohl`     | `"/"`       | `/doc-rulesintro/`    | `/sohl/doc-rulesintro/`        | 2,988 of 2,988             |
  | `thalorna` | unset       | `/being-afzndhprnzr/` | `/thalorna/being-afzndhprnzr/` | 2,585 of 2,585 (was 0)     |
  | `thalorna` | `"/"`       | `/being-afzndhprnzr/` | `/thalorna/being-afzndhprnzr/` | 2,585 of 2,585             |
  
  No `/sohl/sohl/` or `/thalorna/thalorna/` path exists in either built tree, the
  section landings, the content mount and the `dev-docs` tree pages all still
  resolve, and with the stopgap dropped a same-package body link renders
  `<a href=/sohl/doc-skills/>` again. `lint` and `links` are identical line for
  line in every combination — `sohl` green, `sohl-thalorna` exactly as red as its
  own content gap leaves it (1,983 lint findings, 122 link findings).
  
  **Exactly one line per page changes, and nothing else does.** Of `sohl`'s 1,671
  emitted files, 1,606 differ — the 1,605 content pages and the homepage — each by
  its `url:` alone; the 46 tree pages and 19 landings are byte-identical, and
  `build/manifests/sohl.json` is byte-identical. `sohl-kethira-basic` publishes a
  homepage and nothing else (`publish.site: homepage`) and declares no
  `site.base`: its console output is identical, its one emitted page moves from
  `/kethira/kethira/homepage-root/` to `/kethira/homepage-root/`, and its landing
  at `/kethira/` is unaffected.
  
  Closes #217

## 14.0.0

### Major Changes

- a0a113b: **`publish.address.landing` is deleted.** `prefix` is the whole address scheme:
  
  ```yaml
  publish:
    address:
      prefix: kb/ # default: "" — the package root
  ```
  
  The key named which note addressed a whole section rather than a page within
  one. #202 retired the second of its two rules and #204 retired the concept both
  rules chose between — a section is a Hugo content directory the note format does
  not carry, a page's address names no directory, and so no note lands one. What
  survived was the key itself: resolved, refused-by-name for the retired value,
  checked against a one-element vocabulary, frozen into the configuration, and
  read by nobody. `LANDING_RULES` said so in its own doc comment — _"Inert since
  #204."_
  
  **A configuration still declaring it is refused, at the line it is written on.**
  Not reported as an unrecognized option, which names a spelling to correct and
  leaves the author to work out that the mechanism is gone:
  
  ```text
  package-build.config.yaml:14:9: error: package-build config:
  `publish.address.landing` is a retired option — delete it. It named which note
  addressed a whole section rather than a page within one, and there are no
  sections to address: a section is a Hugo content directory the note format does
  not carry, so no note lands one and every page is addressed
  `<type>-<shortcode>`. Nothing replaces it.
  ```
  
  Presence is the whole test, as it is for a retired frontmatter field: no value
  makes declaring it right, so `readme` and the already-retired `collection` are
  refused alike, by `RETIRED_ADDRESS_KEYS` — the configuration-side twin of
  `engine/retired-fields.mjs`.
  
  **Why the key outlived its mechanism by one release.** `content-config.mjs` has
  no warning channel — every finding goes through `fail()`, which throws — so
  while both publishing consumers still declared the then-true `landing: readme`
  the only options were to break them over a correct statement or to accept the
  key in silence, and silent acceptance is what this codebase refuses everywhere
  else. So it took the three steps `package:` took (#56): retire the value, have
  consumers drop the key, delete the key. No consumer declares it now.
  
  **The plumbing goes with it.** `packageAddress` took an address scheme only to
  validate the `landing` rule it then discarded — its own docstring already said
  the `prefix` half never applied, because an address is `(type, shortcode)`, a
  package-wide identity that takes no mount. It is now a function of the
  frontmatter and nothing else, and `manifestContext` no longer carries a `scheme`
  that nothing reads.
  
  | Removed                                                                                                                              | Where                        |
  | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------- |
  | `LANDING_RULES`, `RETIRED_LANDING_RULES`                                                                                             | `content-config.mjs`         |
  | `DEFAULT_ADDRESS_SCHEME.landing`, `ADDRESS_KEYS`' second entry, `normalizePublish`'s resolve-and-check, `AddressSchemeInput.landing` | `content-config.mjs`         |
  | The `LANDING_RULES` re-export, `packageAddress`'s `{ scheme }` parameter and its landing check                                       | `engine/content-address.mjs` |
  | `manifestContext`'s `scheme`, and the argument `collectManifestEntries` passed on with it                                            | `engine/manifest-emit.mjs`   |
  
  **Nothing a consumer emits moves.** Verified against pristine
  `git archive origin/main` extractions of all three consumers, before and after:
  `lint`, `links`, `manifest`, `package compile` and `site` produce **identical
  console output, line for line**, and every emitted file is byte-identical —
  31,197 files across the three trees, with only LevelDB's own timestamped `LOG`
  differing. `sohl` stays green (2,988 manifest entries, 3,125 pack documents,
  1,671 emitted pages); `sohl-thalorna` stays exactly as red as it was for its own
  content gap (1,983 lint findings, 122 link findings); `sohl-kethira-basic` stays
  green.
  
  Closes #215
- 98ac362: **`subType: user-guide` is refused.** #206 renamed the `doc` subType
  `user-guide` to `userguide` and held every `type` and `subType` to the address
  charset, but shipped a **transitional acceptance** for the old spelling — a
  warning naming the replacement rather than a refusal — because 43 `sohl` notes
  authored it and no consumer can sweep ahead of the release that renames a value.
  Every consumer tree has now swept: `sohl` **0**, `sohl-thalorna` **0**,
  `sohl-kethira-basic` **0**, counted on a pristine extraction of each
  `origin/main`. So the acceptance guards nothing, and this is the follow-up #207
  named.
  
  `RETIRED_SUBTYPES`, `retiredSubType()` and `retiredSubTypeMessage()` are gone
  from `engine/note-vocabulary.mjs`, along with the retired-spelling branch that
  ran ahead of the charset check in `checkSubType`. Nothing replaces them:
  `user-guide` now falls through to the **charset** check and is refused as an
  error, for the reason that always applied — it contains a hyphen. That is why
  the acceptance could be deleted rather than promoted to an error: the permanent
  rule already covers the case, so no retirement-specific code outlived the sweep.
  
  **Breaking**, though the diff only removes code. A spelling that built at exit 0
  one release ago now fails the build, and three exported symbols no longer exist.
  A tree that has swept sees no change at all — which all three consumers have,
  and each was verified unaffected.
  
  **The subType charset diagnostic is reworded.** It justified the rule by "the
  hyphen separates the segments of an address", true of a `subType` when #206
  shipped — `sectionOf` returned a `doc`'s subType, so the value was a URL path
  segment — and not true since #204 retired sections. The rule stands on its own
  footing instead: a subType is a vocabulary term the whole toolchain keys on, one
  closed set away from being an address segment again, and a charset holding for a
  type, a shortcode and a `contentPackage` but not for a subType would be a rule
  nobody could state in a sentence. `typeCharsetMessage` is untouched — a type
  genuinely is the first segment of every address.
  
  The same correction is applied to `assertVocabularyCharset`'s throw, which
  carried the identical claim in a second place — _"A type and a subType are both
  address segments"_ — where it would go unread until it fires, which is exactly
  when it would be taken at face value. It now states the reason **per key**: the
  address half for a type, the vocabulary-term half for a subType. The guard
  itself is unchanged and stays where it is, running over `NOTE_VOCABULARY` as the
  module loads.
  
  Closes #210

### Minor Changes

- 45b5bd0: **A section can say what it lists.** `site.sections` / `site.readmeSections`
  take two more keys, `listType` and `listSubType`, and both reach the generated
  `_index.md`:
  
  ```yaml
  sections:
    weapongear: { title: Weapons, listType: weapongear }
    user-guide: { title: User Guide, listType: doc, listSubType: userguide }
  ```
  
  Since #204 a content page is written flat under the mount, so a declared
  section's directory holds nothing but the landing this build writes for it and a
  layout reading Hugo's `.Pages` finds no members. The membership survives in the
  `site.sections` map and in nothing a theme can read — not on the page, not on
  the landing, not in any URL — so every section landing served by a generic list
  layout renders empty. `sohl` was unaffected only because its eleven catalog
  layouts already query `site.RegularPages` by `Params.type`; a consumer rendering
  through the shared theme has no layout of its own to edit. The landing now
  states that query and the theme runs it
  (HeroicLands/heroiclands-hugo-theme#50).
  
  **Two keys of their own, not `type` / `subType`.** On an `_index.md`, `type` is
  Hugo's own layout selector: verified against Hugo 0.165, a section landing
  carrying `type: doc` renders through `layouts/doc/list.html` rather than the
  default list template — behaviour this build already relies on deliberately, for
  the mount's own `landing`. Spelling the content type there would silently change
  which template serves the landing.
  
  **Two keys added to the closed set, not an open passthrough.** `site.landing` is
  passed through unvalidated because it is written once, for the mount, in one
  landing template's own vocabulary; a section entry is written fourteen to twenty
  times per build against a contract every package and every section shares.
  Unbounded there, a mistyped `listTpye:` would publish into front matter, list
  nothing, and report no error — which is the bug being fixed, moved one step
  downstream where no build can see it. `normalizeSectionMeta` stays the one place
  the vocabulary is bounded, and the writers still name no keys.
  
  **Both values are checked, because both ways of writing an inert declaration are
  silent.** They name a content type and subType, so each must be an address
  segment (`^[A-Za-z0-9]+$`), and a `listSubType` with no `listType` is refused —
  a subType tells pages apart only within a type, so alone it names no query. The
  charset check is the trap this came from: a section is named for a URL the site
  chose and need not match the address (`/sohl/kb/user-guide/` is the section,
  `userguide` the subType, #207), and copying the section's name in would match no
  page at exit 0. All three refusals are located at the offending key:
  
  ```text
  package-build.config.yaml:504:90: error: package-build config:
  `site.sections.user-guide.listSubType` is `user-guide`, which is not
  alphanumeric. …
  ```
  
  **Additive.** A section that declares neither key emits exactly the bytes it
  did before. Verified on a pristine `origin/main` extraction of `sohl`, the only
  consumer running `content-build site` with declared sections: 1670 emitted files
  byte-identical, and with the keys declared on two of its nineteen sections
  exactly those two `_index.md` files change.
  
  Closes #212

## 13.0.0

### Major Changes

- 0c2def0: A section is a Hugo directory concept, and the note format no longer carries one
  (#204). Content pages emit **flat** under the mount, named by their address; the
  `README.md` landing convention, `sectionOf`, the `<section>/` output routing, and
  the "no section, so nowhere to file the page" refusal are all gone.
  
  **Why it goes.** Since #181 a page's URL _is_ its address,
  `/<package>/<type>-<shortcode>/`, so a section appears in **no address at all**.
  Its only remaining job was choosing the directory a page was written into, and
  the only reason that mattered was Hugo's rule about what counts as a section —
  `writeSectionLandings`'s own docstring said both of its jobs "exist because of
  how Hugo decides what a section is". So the note format carried a filename
  convention, a landing rule, a routing function and a refusal in order to satisfy
  a rendering engine's directory semantics. #197 was the bill for that: `subType`
  did double duty — a genre for an ordinary `doc`, a URL section for a `README` —
  the two vocabularies collided, and it took #198, #200, #201 and a release to
  settle by widening one of them rather than by removing the overload.
  
  **A page that introduces the notes of a type is now an ordinary note**, named by
  convention and with no build path of its own: `type: doc`, `subType: reference`,
  `shortcode: <type>`, addressed `doc-<type>`. The package's own front page already
  worked this way (`homepage-root`, #182).
  
  | Surface                                | Before                                        | After                                             |
  | -------------------------------------- | --------------------------------------------- | ------------------------------------------------- |
  | A content page's file                  | `<mount>/<section>/<type>-<shortcode>.md`     | `<mount>/<type>-<shortcode>.md`                   |
  | A content page's `url:`                | `/<package>/<type>-<shortcode>/`              | **unchanged**                                     |
  | A `README.md` in the content tree      | its section's landing, addressed `<section>/` | an ordinary page, addressed `<type>-<shortcode>/` |
  | A `doc` with no `subType`              | refused — "no section"                        | published, at `doc-<shortcode>/`                  |
  | A `doc`'s `subType`                    | a genre, or a section address on a `README`   | a genre, closed to what the type declares         |
  | `packageAddress(fm, { isReadme })`     | branched on the filename                      | a pure function of the frontmatter                |
  | `sectionOf`                            | exported                                      | removed                                           |
  | `declaredSections`                     | exported, fed the lint                        | removed — it had no other reader                  |
  | `lintNote` / `lintFrontmatter` options | `landing`, `types`, `sections`                | removed                                           |
  
  **The closed-set check becomes meaningful again.** #206, released alongside this,
  put a retired-spelling warning and an address-charset error ahead of it in
  `checkSubType`; removing the section branch from underneath leaves three checks
  in one order — retired spelling, then charset, then the genres the type declares
  — with nothing widening the last of them. A `doc` note whose `subType` names a
  content type is refused again, `README` or not.
  
  **`site.sections` is not retired — it is now the whole of what a section is.**
  With no page filed into `<section>/`, nothing else makes
  `/<package>/<prefix><section>/` exist at all, so `writeSectionLandings` stays and
  its role changes from backfilling directories that pages created to _declaring_
  the Hugo sections a site wants. Two consequences follow for a consuming site:
  
  - **Declare every section the site links to.** A card, menu entry or breadcrumb
    pointing at an undeclared section is a 404.
  - **A section landing lists no child pages.** Its directory holds only its own
    `_index.md`, so a layout reading `.Pages` finds nothing; one that queries
    `site.RegularPages` by `Params.type` is unaffected, and that is the shape a
    content catalog wants anyway — it groups by what a page _is_, not by where its
    file happened to be written.
  
  **`publish.address.landing` is inert, and still accepted.** Both publishing
  consumers declare `landing: readme`, which stated something true when they wrote
  it; refusing it now would break them over a correct statement, and silently
  ignoring it would be worse. It selects nothing and is deleted once no
  configuration writes it — the third step, and a separate change. The retired
  `collection` value stays refused by name (#202).
  
  **Migration.** No note edit is required, and **no published URL moves** — an
  address never contained a section. What a consuming site must check is its
  layouts and its `site.sections`, per the two consequences above. Verified against
  `sohl`, `sohl-thalorna` and `sohl-kethira-basic` at `origin/main`: `lint`,
  `links`, `manifest` and `package compile` are byte-identical for all three (both
  link manifests and every compiled pack document), and `sohl`'s emitted site is
  byte-identical page for page, keyed by URL — all 1,606 addresses unchanged, 1,670
  of 1,671 files identical. The one difference is a backfilled `kb/macro/_index.md`
  that no longer exists, `macro` being the one section `sohl` did not declare;
  nothing in its site or the shared theme links it.

## 12.0.0

### Major Changes

- ab34b1c: Retire the `collection` landing rule, the `section:` frontmatter key it read,
  and the `collection` doc subtype that selected it (#202). A section is landed by
  the `README.md` in its directory, and that is now the only rule.
  
  **Why it goes.** Every publishing tree had already migrated: no note in `sohl`,
  `sohl-thalorna` or `sohl-kethira-basic` declares `section:` or writes
  `subType: collection`, and both publishing consumers configure `landing: readme`.
  What was left was not merely unused but **unimplemented on one of the two sides
  that must agree**. `engine/content-address.mjs` branched on the configured rule;
  `engine/site-build.mjs` never read it — it derives `isReadme` from the basename
  and treats a `README.md` as a landing whatever the configuration says. So under
  `landing: collection` the link manifest and the emitted site would have disagreed
  about where a page is, which is the single failure the shared address function
  exists to prevent. With one rule they agree by construction.
  
  **`landing: collection` is refused, not merely unrecognized.** Reported as a bad
  value it would read as a misspelling of the rule that survives, and an author
  would correct the value rather than learn that the mechanism is gone. The
  diagnostic names the key, says the rule is retired, says a section is landed by
  its `README.md`, and says the `section:` key went with it — located to the line
  and column in `package-build.config.yaml`, as every configuration finding is.
  
  **`section:` is refused the way `draft:`, `package:` and `aliases:` are.** It had
  exactly one reader — the retired branch — and no schema or vocabulary declared
  it, so nothing checked it: left in place it would be _ignored_, which reads to
  its author as though it still works. It is now reported by `content-build lint`
  and refused at compile, with the file, line and column.
  
  | Surface                          | Before                                | After                                  |
  | -------------------------------- | ------------------------------------- | -------------------------------------- |
  | `publish.address.landing`        | `readme` \| `collection`              | `readme` — the value is still accepted |
  | `section:` in a note             | read under `collection`, else ignored | refused, at lint and at compile        |
  | `subType: collection` on a `doc` | selected the rule                     | not a subtype the format declares      |
  | `LANDING_RULES`                  | `["readme", "collection"]`            | `["readme"]`                           |
  
  **Migration.** Delete `landing: collection` from `publish.address` — or write
  `landing: readme` — and make each section's landing the `README.md` in its
  directory. Delete any `section:` a note still carries. A repository that already
  configures `landing: readme` and writes no `section:` needs no change: `lint`,
  `links` and `site` were verified byte-identical against `sohl`, `sohl-thalorna`
  and `sohl-kethira-basic` at `origin/main`, including all 1,657 pages `sohl`
  emits.
  
  **`publish.address.landing` itself survives, for now.** It is the key both
  publishing consumers declare, and refusing a correct `landing: readme` would
  break them over a statement that is still true. With one rule it selects nothing,
  so it is a candidate for deletion once no configuration writes it — the third
  step `package:` took (#56), and a separate change.

### Minor Changes

- ed06be0: Hold `type` and `subType` to the address charset, and rename a `doc`'s
  `user-guide` subtype to `userguide` (#206).
  
  **The rule.** An address is `package-type-shortcode`, read back by counting
  hyphen-separated segments, and that is sound for exactly one reason: no segment
  may contain a hyphen. `ADDRESS_SEGMENT_PATTERN` (`^[A-Za-z0-9]+$`) stated it and
  `SHORTCODE_PATTERN` aliased it, but only a **shortcode** was checked against it.
  The other two values that reach an address were not: a `type` is the first
  segment of every address, and a `doc`'s `subType` is the section it routes to —
  a path segment of its own, and, under #204, a shortcode. Both are now held to
  the same constant, read rather than restated; a third spelling of one rule is how
  the disagreements found in #202 and #203 happened.
  
  **The diagnostic** is located where the value was written, in the standard form:
  
  ```text
  assets/content/Beings/Folk.md:3:1: error: `subType` "common-folk" is not an address segment — a subType is letters and digits only (^[A-Za-z0-9]+$), the same charset a shortcode is held to. …
  ```
  
  The charset is checked **ahead of** the closed-set check, which is what makes it
  reach a type whose `subTypes` are declared but not yet enumerated (`being`) —
  values nothing may otherwise claim to check.
  
  **`user-guide` became `userguide`**, the one declared value that broke the rule
  and the only hyphenated `type` or `subType` in the vocabulary. A hyphenated
  declaration can no longer be imported at all: the registry is checked against the
  charset as `engine/note-vocabulary.mjs` loads.
  
  **The old spelling is accepted for one release, and says so.** A `doc` written
  `subType: user-guide` is reported as a **warning** naming the note, the retired
  value and its replacement, and the note still compiles:
  
  ```text
  User_Guide/Actions.md:3:1: warning: `subType` "user-guide" is a retired spelling of "userguide" on a doc; write "userguide". …
  ```
  
  _The ordering is the reverse of the usual, deliberately._ For a retired field the
  sweep goes first; here it must go last. 43 `sohl` notes author `user-guide`
  today, and declaring only the new spelling would invalidate all 43 with a release
  they had no chance to sweep ahead of. So the acceptance ships first, consumers
  rename, and a later change removes the acceptance — at which point the old
  spelling falls through to the ordinary undeclared-value error with no code left
  to remove. That later change is the breaking one; this one breaks nothing, which
  is why it is a minor.
  
  **`type` gets no transitional path**, deliberately: no note in `sohl`,
  `sohl-thalorna` or `sohl-kethira-basic` authors a hyphenated type, so an
  acceptance would be dead code guarding a case that does not exist. Measured
  against a pristine `origin/main` extraction of each tree, the only hyphenated
  value of either key anywhere is the 43 `user-guide` notes.

## 11.1.0

### Minor Changes

- 8906d7a: **A `README` landing's `subType` is checked against the sections the repository declares, not the genre list.**
  
  Two vocabularies were spelled with one key. For every note, `subType` is a
  sub-kind of its type, checked against a closed list. For a `README` under
  `publish.address.landing: readme` it is additionally the **URL section** —
  `sectionOf` reads a `doc`'s `subType` as the segment the landing addresses — and
  that is an open set the consuming repository names in `site.sections` /
  `site.readmeSections`. `engine/frontmatter-lint.mjs` applied the closed reading
  while `engine/content-address.mjs` applied the open one, so the two halves of the
  toolchain disagreed about the same note: `content-build site` addressed and
  published `Weapons/README.md` at `weapongear/`, and `content-build lint` refused
  it because `doc` declares only `rules`, `user-guide` and `reference`. An item
  section's landing was not expressible.
  
  The check now widens **for a landing only**, and only under `landing: readme`: a
  `README` whose `subType` is its section may name any section the repository
  declares, as well as any of its type's own genres — a genre is a section a `doc`
  tree publishes under whether or not the repository describes it, so narrowing to
  the configured set alone would refuse a correct `README`. An ordinary note's
  `subType` stays closed to its type's genres, unchanged.
  
  **The guard survives**, checked against the set that actually decides where the
  page goes:
  
  ```text
  Weapons/README.md:4:1: error: `subType` "weapongeer" is the section this README
  lands at, and nothing declares it: it is neither a section this repository
  configures under `site.sections` / `site.readmeSections` (rules, user-guide,
  weapongear, …) nor one of the subtypes doc declares (rules, user-guide,
  reference). Did you mean "weapongear"?
  ```
  
  Whether the value is an address is asked of `sectionOf` rather than by naming a
  type, so the linter still knows no type names of its own; the section list is
  read from the resolved configuration the site build renders those landings from,
  through a new `declaredSections(config)`, so neither can name a section the other
  does not.
  
  _Minor rather than patch_: `lintNote` and `lintFrontmatter` take two new
  options (`landing`, `sections`) and `content-config.mjs` exports
  `declaredSections`. Both options default to today's behaviour, so a caller that
  passes neither — and a repository that declares no sections — is unaffected.
  
  Closes #197

### Patch Changes

- 68910b6: **A `README` landing may name any section that exists, not only a configured one.**
  
  #197 widened a landing's `subType` check by one term and it was the wrong one:
  the sections the repository configures in `site.sections` /
  `site.readmeSections`. That keys on configuration a consumer may legitimately not
  have. `sohl-thalorna` has **no `site:` block at all** — it renders its site
  through a local fork of the emitter — so `declaredSections` answered `[]`, the
  accepted set collapsed back to the three `doc` genres, and five of its landings
  were still refused for naming their own content type:
  
  ```text
  assets/content/Characters/README.md:7:1: error: `subType` "being" is not one of the subtypes doc declares (rules, user-guide, reference)
  ```
  
  A landing's `subType` is an **address**, so it is now checked against the
  addresses that exist — the range of `sectionOf` over every note the format
  permits, plus whatever the repository names:
  
  1. **Every content type the specification declares.** `sectionOf` returns
     `fm.type` for a non-`doc` note, so `being`, `lore`, `scenario` and
     `weapongear` are sections _by construction_, configured or not.
  2. **The type's own subtypes** — `rules`, `user-guide`, `reference`.
  3. **The configured sections**, which may name one that is neither: `sohl` has
     `credits` and `dev-docs`.
  
  **The guard survives.** A misspelling is in none of the three, so it still fails,
  and the near miss is drawn from the whole union. What is deliberately no longer
  caught is a landing for a section that exists but is currently empty — which is
  legitimate, and is why the set is the types the format _declares_ rather than
  those _present in the tree_: `sohl` ships two such landings above tables that
  stay empty until the first note of each type does.
  
  **The type list is the specification's, not the schema map's.** `NOTE_SCHEMAS`
  declares 18 types and `docs/content-format.md` declares 23; `lore`, `place`,
  `scenario`, `vehicle` and `armorlocation` are in the second only. Checking an
  address against the schema map would refuse `Lore/README.md` for a reason that
  is not about addresses, and would report one gap twice in two vocabularies.
  Whether a note's fields can be checked is a different question, answered
  elsewhere and reported on the notes themselves.
  
  `lintNote` / `lintFrontmatter` take a `types` option beside `sections`; both
  default to empty, so a caller that passes neither is unaffected.
  
  Closes #200

## 11.0.0

### Major Changes

- 51f9b4f: **The package homepage becomes an ordinary addressed note** (#182).
  
  A homepage declares a `shortcode` — conventionally `root` — and publishes at
  its address, `/<package>/homepage-root/`, written by the same rule as every
  other page. `[[homepage-root|Read the introduction]]` is an ordinary wikilink
  now, resolving to the page the build actually writes.
  
  **Why it was the exception, and why it is not one any more.** A page's URL used
  to derive from `name.full` while a homepage's destination was fixed at
  `_index.md`, so a `shortcode` on one put the note in the address index and
  `[[homepage-<shortcode>]]` resolved _green_ to a page nothing wrote. That is
  what `HOMEPAGE_REFUSED_FIELDS` refused, and the reason was entirely an artifact
  of name-derived URLs. #181 removed the premise: the address a `shortcode`
  computes is the address the build publishes.
  
  **Breaking, two ways.**
  
  - **Every homepage note must now declare a `shortcode`.** Without one the note
    has no address, and both `content-build lint` and `content-build site` refuse
    it, located at the `type:` value that makes it necessary. All six trees need
    the same one-line edit: `shortcode: root`.
  - **The landing moves** from `/<package>/` to `/<package>/homepage-root/`.
    `/<package>/` becomes a `301` the package authors in its own `_redirects`,
    with a pinned `Cache-Control: max-age=3600` in `_headers` — Cloudflare Pages
    sets no `Cache-Control` on a redirect it generates, and an unpinned 301 is
    cacheable indefinitely under RFC 9111. See `CONTENT.md`.
  
  | Field       | Was     | Now                                          |
  | ----------- | ------- | -------------------------------------------- |
  | `shortcode` | refused | **required**                                 |
  | `name`      | refused | permitted, like any other note's             |
  | `id`        | refused | refused — a homepage compiles to no document |
  
  `id` is unaffected because its reason is: a homepage appears in no pack, and it
  stays out of the **link manifest** for the same reason, now that a shortcode
  alone would put it in.
  
  **What is deleted.** `HOMEPAGE_DESTINATION`, and the comment describing the
  homepage as "the one page for which neither addressing rule holds" — it no
  longer is. `homepageDestination(fm)` replaces the constant, and
  `homepageFrontmatter` takes a `base` so the emitted page can state its `url`.
  
  **Singularity is now stated as a cardinality rule.** It used to rest on the
  fixed destination every homepage shared — the second silently overwrote the
  first — so the address rule enforced it as a side effect. Two homepages publish
  two pages now and collide over nothing, so `checkHomepageCount` says what it
  means: a package has one front page, and nothing here can decide which of two
  `/<package>/` should redirect to.
- 6291dec: **A published page's URL is its address, not its display name** (#181).
  
  Every content page now serves at `/<package>/<type>-<shortcode>/`. `(type,
  shortcode)` names one note within a package — the rule `content-build lint`
  already enforces — so the URL is unique _by construction_: there is no
  collision check behind it, and renaming a note moves no URL, because no part of
  the address comes from a display string.
  
  **Every published URL moves**, which is what makes this a major. `sohl`'s
  `/sohl/kb/rules/shock/` becomes `/sohl/doc-shock/`; `thalorna`'s
  `/thalorna/affiliation/the-aerarium-imperii/` becomes
  `/thalorna/affiliation-aerarium/`. Measured across the three live trees: 1,595
  `sohl` pages, 1,848 `thalorna`, 370 `kethira` — every one of them unique, and no
  content edit required in any repository.
  
  **What it replaces.** The URL derived from `name.full`, which made a display
  name load-bearing three ways at once: a rename silently 404'd every inbound
  link, two notes in one section could derive one URL so a uniqueness gate had to
  run, and long names were shortened through a table of 200 abbreviations. The
  module doing it justified the cost by promising redirects — _"every change
  appends to the legacy-URL map"_ — and no such map was ever written, here or in
  any consumer. An address needs none of it.
  
  **Sections stay, as directories.** Hugo derives a page's section from where its
  file is written, not from its URL, and that section is what supplies the section
  landing pages, `.CurrentSection` and per-section layout lookup. So a page is
  still written into `<section>/` and now carries a front-matter `url:` publishing
  it at its address. A **landing page** is the one exception: it _is_ its section,
  so it still addresses the section under the configured `publish.address.prefix`
  (`kb/rules/`), which is why an entry's `path` is still written to the manifest
  rather than left for a consumer to compute.
  
  **The `type-` prefix is deliberate.** Flattening to `<shortcode>` would put
  content in the same namespace as a package's fixed mounts — `/<package>/` for
  the landing page, `/<package>/api/` for generated API docs — neither of which
  contains a hyphen or names a type. With it the namespace is provably disjoint.
  
  **Removed**
  
  | Gone                                            | Why                                          |
  | ----------------------------------------------- | -------------------------------------------- |
  | `contentSlug`                                   | Nothing derives a URL from a name.           |
  | `findSlugCollisions`, and the site build's gate | Two addresses cannot collide.                |
  | `ABBREVIATIONS` / `abbreviateTokens`            | They only ever shortened a name-derived URL. |
  
  `slugify` stays, unchanged and un-abbreviated, in the two places it was always
  right for: heading anchors and pack filenames.
  
  **Breaking, for a consumer calling the engine directly**
  
  - `packageAddress(fm, name, options)` → `packageAddress(fm, options)`, and
    `contentAddress(fm, name, isReadme)` → `contentAddress(fm, isReadme)`. The
    name was the input the address no longer has.
  - `addressSlug(fm)` is new: the `type-shortcode` segment, lowercased, so it is
    exactly the tail of the canonical key.
  - The site build's gate result renames `slugErrors` to `addressErrors` and drops
    `collisions` entirely. A note with no `shortcode`, or no section to be filed
    under, is reported there rather than published.
  - `engine/abbreviations.mjs` is deleted.
- a9fb0fc: **Retire the bare `[[Alias]]` wikilink form and the alias index** (#180, resolving #179).
  
  Every wikilink is now an **address**, and every wikilink carries a **label**. The
  pipe no longer selects between two namespaces — there is only one — so a link
  written without one addresses nothing and is a finding wherever it is met:
  `content-build links` fails on it, the pack compilers fail the note, and the site
  resolver reports it. The correction is always the same, and the message says so:
  write `[[type-shortcode|Text]]`. `[[#slug|Text]]` still resolves; the link part
  may be an anchor, it is the label that is required.
  
  **Why.** The alias namespace was empty in practice. Across 8,305 wikilinks in the
  three content trees, **not one** bare `[[Alias]]` resolved to a note. What the
  index behind it did do was fold every note's `name.full` into itself, so two
  notes of one type could not share a display name — five `doc` notes in the `sohl`
  tree collided, and every available fix moved a published URL (#179). The rule had
  never prevented a broken link; it had only ever forbidden a name.
  
  **The top-level `aliases:` is a retired field.** It fed nothing else, so it is
  now **refused** naming the file and the line, the same way `draft:` and
  `package:` are, and reported by the frontmatter lint as well as at compile.
  
  **`name.aliases` is kept, and is read by nothing.** It fed the same index and
  lost the same reader, but it is **reserved** — held for a use that does not
  exist yet — so it is deliberately neither retired nor consulted. No index folds
  it in, no rule validates it, nothing derives a name, address or URL from it, and
  the refusal above never mentions it. A note carrying one compiles, resolves and
  addresses exactly as the same note without it, and `tests/name-aliases-reserved.test.ts`
  pins that equivalence across the pack compile, both wikilink resolvers, the link
  manifest and the site index, so a reader cannot be reintroduced unnoticed.
  
  **Removed.** `engine/alias-index.mjs` in its entirety — `aliasesOf`, `aliasKey`,
  `indexAliases`, and the `engine.aliasIndex` namespace export — along with
  `resolvesAsAddress` from `engine/wikilink-syntax.mjs`, replaced by
  `unlabelledLinkMessage`, which is the one place that states the rule for both
  builds.
  
  **API changes** for anything importing the engine directly:
  
  | was                                                    | now                            |
  | ------------------------------------------------------ | ------------------------------ |
  | `index.resolve(note, target, labelled)`                | `index.resolve(target)`        |
  | `index.resolveAlias`, `aliasClaims`, `aliasCollisions` | gone                           |
  | `auditLinks().deadAliases` / `.aliasCollisions`        | `auditLinks().unlabelledLinks` |
  | `buildWikilinkIndex().byAlias` / `.aliasClaims`        | gone                           |
  | `buildSiteIndex().typeAlias` / `.typeCollide`          | gone                           |
  | `wikiContext()`'s `typeAlias` / `typeCollide`          | gone                           |
  
  `buildSiteIndex` no longer indexes a page by its **name**, filename or bare slug
  — those were the collision-aware fallbacks the bare form was looked up in, and
  nothing consults them now. `ambiguous` / `collide` becomes the set of short
  `type/shortcode` addresses two **foreign packages** both publish, which the web
  resolver now reports as ambiguous rather than as merely broken.
  
  **Consumer impact, measured.** Every tree needs a mechanical frontmatter sweep
  of the **top-level** field, which is authored almost everywhere: 1,609 notes in
  `sohl`, 1,850 in `thalorna`, 370 in `kethira`. A `name.aliases:` is left exactly
  where it is — the sweep must delete the top-level list only. Links are cheaper — `sohl` has **0** unlabelled
  links and `kethira` has none at all; `thalorna` carries 70 (68 bare links and 2
  pipe-less anchors), which is content work in its own repository. The five `sohl`
  alias collisions and `thalorna`'s thirteen cease to exist with no note renamed
  and no published URL moved.
- ffb1b04: **An address that resolves to no note fails every build** (#184).
  
  A wikilink whose address names no document was a **warning** in `content-build
  links`, a **failure** in the pack compilers, and — in the site build — _nothing
  at all_ while any linkable package had no vendored manifest. One authored link,
  three verdicts. This makes it an error everywhere, and makes the three resolvers
  name and word every class of link failure identically.
  
  **Why the tolerance is spent.** It existed because a bare `[[Sunless Vault]]`
  might be a worldbuilding placeholder for a note nobody had written. That was a
  property of the bare form, which #180 retired, and the intent behind it now has
  a real spelling: a note tagged `draft` exists, resolves, compiles, publishes,
  and renders its inbound links marked (#183). An address naming no note is a typo
  or an omission, and both want fixing.
  
  **One vocabulary, one message.** `engine/wikilink-syntax.mjs` — which already
  held the syntax the three resolvers share — now also holds the closed set of
  failure classes (`LINK_FINDING_REASONS`) and the message each reports through
  (`linkFindingMessage`, `unresolvedAddressMessage`, `ambiguousAddressMessage`).
  An author meets whichever build ran first, and a consumer switching on a
  `reason` should not be switching on which build produced it.
  
  | finding          | checker | pack build | site build |
  | ---------------- | ------- | ---------- | ---------- |
  | `unlabelled`     | error   | error      | error      |
  | `not-an-address` | error   | error      | error      |
  | `unknown-type`   | error   | error      | error      |
  | `unresolved`     | error   | error      | **error**  |
  | `ambiguous`      | error   | error      | error      |
  
  **Breaking changes.**
  
  - _The site build fails an unresolved address unconditionally._
    `wikiContext()` no longer takes `manifestsComplete`, and `resolveWebWikilinks`
    ignores one on the context. A missing manifest is now advice inside the
    message rather than a reason to let the link through.
  - _Two reason strings were renamed into the shared vocabulary._ The pack
    build's `"unknown"` and the site build's `"broken type/shortcode"` are both
    `"unresolved"`. A slash-qualified target naming no known type reports as
    `"unknown-type"` on the site build too, matching the checker.
  - _`ambiguous` is a class in all three._ An address more than one package
    publishes was reported by the checker and the pack build as though nothing
    published it. The finding carries the claiming `packages`, and the message
    names them.
  - _Site-build wikilink findings are compiler-parseable._ They were
    `log.error("bad wikilink [[x]]: reason  (file)")` — a `loglevel` timestamp
    sitting exactly where a parser reads the path from. They are now
    `file:line:column: error: message`, located by the authored link's own
    position in the source note, like every other diagnostic.
  - _Pack-build failure messages are reworded_ by the shared table, and name the
    address rather than the whole authored link.
  
  **Consumer impact: none measured.** Across the three content trees — `sohl`
  (1,607 notes / 3,618 links), `thalorna` (1,849 / 7,913) and `kethira` (371 / 0)
  — the promotion produces **zero** new findings. `thalorna`'s 66 dead addresses
  are all `not-an-address`, which was already an error, and its 70 unlabelled
  links are #180's. No tree carries an address that resolves nowhere.

### Minor Changes

- ba51273: Mark a link whose target is tagged `draft` (#183).
  
  A note that exists only so a link is not dead is now visibly distinct from one
  that is written. Both builds wrap such a link in
  `<span class="sohl-draft-link" title="Draft — not yet written">…</span>` —
  byte-identically, as `unresolvedLink` already does, so one authored link carries
  the same cue in a compiled journal and on the website. The link inside is
  untouched: Foundry enriches inside HTML and Goldmark parses markdown inside an
  inline span, so it is still a live link either way.
  
  **The note stays in the graph.** This marks at presentation and nothing else.
  Resolution, validation, pack compilation and manifest membership are unchanged
  for a draft note, which is what separates the tag from the retired `draft:`
  field — that field moved a note from _published_ to unresolvable without saying
  so, and suppressed the build failures the note carried. Nothing here reinstates
  any of it, and declaring the field is still refused by name.
  
  **Read from the tag vocabulary, not respelt.** `draft` is declared in
  `DECLARED_TAGS.state` (#172) and exported as `DRAFT_TAG`, with `isDraftNote()`
  as its one reader — so the declared tag and the thing that acts on it cannot
  drift apart. This is the first thing in either build to read `tags`.
  
  **For consumers.** The class carries no appearance of its own. A Foundry system
  supplies it in an SCSS partial beside `_unresolved-link.scss`; a site supplies
  it in its theme. Until one does, a draft link renders exactly as it did before.

### Patch Changes

- 743b303: **`collectContentPages` refuses a missing `base` instead of publishing to `undefined/`.**
  
  A page's URL is built as `` `${ctx.base}${slug}/` `` since _a page URL is its
  address_ (#181). When `base` was absent the template still ran, so every
  non-landing page in that build published at `undefineddoc-<shortcode>/` with no
  diagnostic. The function already guards the section immediately below, on the
  stated grounds that a note with none "is reported rather than written to
  `undefined/`" — the same reasoning applies to `base`, which affects _every_ page
  rather than one.
  
  It is a caller contract rather than a note defect, so it throws rather than being
  collected as a finding.
  
  Fixes the two in-repo callers that still supplied the pre-#181 options and had
  gone unnoticed: the end-to-end draft-link case (#183) and a homepage case, whose
  combination with #181 left `main` red — neither pull request failed alone.
  
  Closes #195

## 10.0.1

### Patch Changes

- 5bc08b6: **A frontmatter reference resolves as an address, never as an alias.**
  
  The resolver's third argument chooses the namespace and has no fallback (#131,
  #144). The frontmatter lint's `ref:` check omitted it, so every reference was
  looked up as an _alias_ — and `type-shortcode` is never an alias, so every
  value a `ref:` field carried was reported as naming a note nothing declares:
  
  ```
  Spirit.md:7:60: error: `sohl.assocSkillCode` names skill "spirit", and no note
    or vendored manifest declares it
  ```
  
  The skill existed, in the same tree, with exactly that shortcode.
  
  A frontmatter reference is a bare address by construction — there is no pipe to
  read intent from, and the field supplies the type — so the check now says so.
  
  The suite stayed green because its index stub ignored the argument and resolved
  whatever it was handed. It no longer does, which is the part that keeps this
  fixed.
  
  Closes #176

## 10.0.0

### Major Changes

- 7f5c14b: **The pipe decides how a wikilink resolves** (#131). `[[x]]` is an **alias**;
  `[[x|…]]` is an **address**. Neither falls back to the other, so a target is
  read by the punctuation the author wrote rather than by whether its shape
  happens to look like an address.
  
  Both resolvers previously tried the address grammar and fell through to the
  alias index — or the reverse — so one authored link had two chances to land and
  the author could not say which they meant. A note whose _name_ looked like an
  address (`Grukar-ahk`) was read as one, and a genuine address that resolved
  nowhere silently became a name lookup and reported nothing.
  
  **What changes for a content tree**
  
  | Written                    | Was                              | Now                                      |
  | -------------------------- | -------------------------------- | ---------------------------------------- |
  | `[[type-shortcode\|Text]]` | address                          | address — _unchanged_                    |
  | `[[type-shortcode\|]]`     | address, shows the target's name | _unchanged_                              |
  | `[[Some Name]]`            | alias                            | alias — _unchanged_                      |
  | `[[type-shortcode]]`       | address                          | **alias lookup**, so it must gain a `\|` |
  | `[[Some Name\|Text]]`      | alias                            | **address**, so the name must become one |
  
  An empty label stays writable and now carries its full weight: `[[x|]]` is the
  one way to write an address that renders the target's _current_ name, so a
  rename shows at every citation with no link edited.
  
  **The alias index no longer carries the filename.** Its sources are the
  authored ones — `aliases`, `name.aliases`, `name.full`. `basename(file, ".md")`
  with underscores turned to spaces admitted keys nobody could cite: thirteen
  `_Introduction.md` notes all claimed `" introduction"`, leading space included.
  Measured across five content trees, not one link that resolves today resolves
  through the filename alone.
  
  **A same-type alias collision is now a finding, naming every claimant.** It was
  silently deleted, so the pair resolved to nothing and nobody was told. The
  finding is reported at each claiming note, never at the note that merely cites
  the alias — whoever added the second claimant broke every existing citation.
  
  **The two failure modes read differently.** A piped target that resolves
  nowhere, or does not parse as an address at all, is an **error**: the pipe says
  the author meant an address. An unpiped target naming no note of the source's
  type is a **warning**, since a bare `[[Name]]` may be a worldbuilding
  placeholder for a note not yet written.
  
  Resolution is stated once for both builds: `resolvesAsAddress` in
  `engine/wikilink-syntax.mjs`, and the new `engine/alias-index.mjs` for what may
  be claimed and how a claim is keyed.

### Minor Changes

- 3e6f3a4: Give an affiliation the ranks and offices it confers, settle the
  `government`/`governance` split on one root, and stop the mapping table claiming
  system fields for things that reach none (#160).
  
  **An affiliation now publishes its own social structure.** `governance.ranks` is
  the ladder the body confers — `level`, `title`, `description` per rung — and
  `governance.offices` is a map of named post to what that post does. Level 0 is
  reserved for the excluded: outlawed, expelled, excommunicated is a standing an
  organisation still recognises, so it still has to define it.
  
  The reason to put them here rather than on a membership is that a bare `level: 4`
  says nothing on its own. It means _Knight_ only because the polity declared that
  rung, so the ladder is authored once, on the body that confers it, and a member's
  rank is an index into it. Offices are not ranked at all — a Chancellor and a
  Marshal are both great officers and neither is above the other — so an office is a
  key with a description rather than a rung.
  
  **The membership fields leave `data:`.** `society`, `office`, `title` and `level`
  described a being's standing in a body, not the body, and all 199 authored
  affiliation notes left them null. They are filled on the affiliation _as embedded
  on a being_, which is where they always belonged.
  
  **One root: `governance`.** The specification mixed `governance.model` with
  `government.summary` and `engine/note-vocabulary.mjs` declared exactly that pair,
  with a comment saying the two had to be reconciled somewhere else. They are
  reconciled here, on `governance` — the root that names the concept rather than
  the institution, and the one the new `ranks` and `offices` read naturally under.
  
  **`Republic` joins `GovernanceModel`, and the three civic models are given a
  test.** A Roman-shaped republic was none of the existing values exactly: not an
  `Oligarchy`, whose closed group holds authority with no election and no term; not
  a `Democracy`, where any member may hold office. Ask who fills the offices and on
  what terms and the three separate cleanly, which the enum now says. Naming it
  `Republic` rather than `Senatorial Oligarchy` keeps the enum a partition of
  one-word answers to _where does authority rest_ — "senatorial" is a culture's word
  for its ruling order, and culture words belong in a body's rank titles, not in the
  shared vocabulary every culture is described with.
  
  **Two renames and a new field.** `domain` becomes `domains`, which is what a list
  of places wants to be called; `languages` becomes `commonSkills`, since what
  members share is not only speech; and `economy` is new — the currencies, banking
  bodies and goods an affiliation's economic life runs on, as wikilinks rather than
  prose.
  
  **The mapping table stops overclaiming.** `governance` reaches no `system.*`
  field: SoHL's affiliation item has nowhere to put ranks or offices, and inventing
  a mapping for a field no schema declares is the drift these tables exist to
  catch. The four membership rows go with the fields, leaving 84 mapping claims and
  66 checked against SoHL's published schema.
  
  **`mystery` accepts `birthsign`**, which the specification declares and the
  vocabulary did not, and the four gear headings are spelled as the vocabulary
  enforces them — `armorgear`, `concoctiongear`, `projectilegear`, `weapongear` —
  rather than as #78 will rename them.
- 1c4517f: Let an affiliation cite any lore, and declare its epithet and its symbol (#166).
  
  **`peoples` becomes `lore`**, as it did on `place` in #164 and for the same
  reason: peoples are one kind of lore among many, and the target's own subType
  already distinguishes a `folk` from a `law` or a `calendar`.
  
  **The case that made it urgent is the deity.** A `faithtradition` is a religion —
  a practice, which can outlive belief in its god, and one god may be venerated by
  several religions that agree on nothing else. The god is `lore` of subType
  `deity`. With only `peoples` available a faith had nowhere to name the god it
  venerates, and the authored corpus worked around it with an undeclared top-level
  `deity` string on 75 notes: a name nothing could follow.
  
  **`epithet` and `symbol` are declared.** Seventy-seven affiliations carried them
  at the top level, where nothing checked them and nothing compiled them. Neither
  is a faith's alone — they are what the members call the thing and what they carve,
  so a guild has them as much as a cult does. What a god _is_ belongs on the deity
  note, where every religion that venerates it can point at one account.
  
  **A rank names the standing it is.** `Rank` gains `lore`, a link to a `lore` note
  of subType `law`, and the note is **shared**: a Normen kingdom calls it `Thrall`
  and a Vylarian province calls it `Slave`, and they mean one thing — owned
  outright, with no standing at law except through an owner. The title is what this
  body calls it and the description is how this body puts it, but the obligations
  and rights belong to the standing, so they are written once and cited by every
  ladder that confers them. In the authored corpus 237 distinct titles across 2,602
  rank entries resolve onto 43 standings, which is also what makes a rank
  answerable across bodies: asking what a `Naukrátissa` may do no longer means
  reading the Bethûan fleet's ladder.
  
  **A being cites lore too.** Its `peoples` becomes `lore` for the same reason
  `place` and `affiliation` did: the people a character is of, the standing they
  hold and the law they live under are all lore, and the target's own subType tells
  a `culture` from a `law`. A being that names its culture and its rank in one list
  is saying two things of one kind, which is what the field is for.
- 65a4ba1: **Affiliation subTypes: `spirittradition` added, `pantheon` removed.**
  
  A totemic or ancestor cult had nowhere to go. `faithtradition` is defined as
  concerning _the divine_, and `sohl-thalorna` carries 47 affiliations that are
  not — 44 animal totems plus `Nyaluba_Spirits`, `The_Kindred` and `Astrokyklos`.
  Folding them into `faithtradition` would also have collapsed the partition
  `MYSTICALABILITY_SUBTYPE` distinguishes the spirit families by, and a picker
  filter is only as useful as the partition it filters on. `spirittradition` is
  worded symmetrically with its two siblings.
  
  `pantheon` is gone because it answered a different question from every other
  value. The rest state _what kind of body this is_; `pantheon` stated _where it
  sits in a hierarchy_. A pantheon is a `faithtradition` carrying subordinate
  faith traditions, and that hierarchy is already authored — 77 divine
  affiliations carry a `pantheon:` key holding an affiliation shortcode which
  resolves on all 77, while `parents` is set on none of them.
  
  **No content changes.** None of the eleven values is authored anywhere yet, so
  removing one and adding another costs no note an edit.
  
  Closes #157.
- 20e51a7: Write a document's archetype to `system.archetype` instead of `flags.sohl.docArchetype` (part of #126, part of #127).
  
  **Requires an unreleased SoHL.** This must not ship before HeroicLands/Song-of-Heroic-Lands-FoundryVTT#1780 declares `system.archetype` on SoHL's shared data schema and that release is out. Foundry discards an undeclared `system` key at construction without a word, so a package built with this against an older system carries an archetype nothing can read. The order is: the field, then this, then rebuild.
  
  **What changed.** `sohl/items.mjs` and `sohl/actors.mjs` stop calling `withArchetypeFlag` and write the value into `system` — a number for an archetype at that priority, `null` for a document that is not one. `flags` becomes a plain passthrough of what the note authors, defaulting to `{}` exactly as before. `withArchetypeFlag` is deleted; `resolveArchetype` stays, and so does its required-ness, so an absent `archetype` is still an authoring error rather than a silent "not an archetype".
  
  `engine/helpers.mjs` gains `systemArchetype`, which is where `resolveArchetype`'s `undefined` becomes the field's `null`. That conversion has to be somewhere: an emitted `undefined` is dropped by `JSON.stringify`, which would leave the compiled document with no `archetype` at all and a tri-state readable as two.
  
  **The falsy trap, held by tests.** `0` means "is an archetype, at priority 0" — the priority SoHL's own archetypes ship at — while `null` means "is not one". `resolveArchetype(fm) || null` passes every other case and turns 1,470 SoHL documents from archetypes into non-archetypes, so the suite asserts `0` through the builder and through a `JSON` round trip.
  
  **Compiled output moves, and this is the one change in this stack where it should.** Characterised document by document across three trees, every difference is a `flags.sohl.docArchetype` disappearing and a `system.archetype` appearing with the identical value, plus the now-empty `flags: {}` that the removed flag leaves behind. No `_id` and no `_key` moves anywhere.
  
  Counts, with the last four columns the value each **top-level** document carries (embedded items carry it too, as they carried the flag):
  
  | tree                 | compiled | changed | `0`   | `1` | `100` | `null` |
  | -------------------- | -------- | ------- | ----- | --- | ----- | ------ |
  | `sohl`               | 3,126    | 1,474   | 1,470 | 1   | —     | 3      |
  | `sohl-thalorna`      | 2,561    | 1,273   | 157   | —   | —     | 1,116  |
  | `sohl-kethira-basic` | 385      | 363     | 343   | 10  | 10    | —      |
  
  **One diagnostic moves.** Seven `sohl-thalorna` affiliation notes that already fail to compile now report the missing `archetype` rather than a folder id or a missing `subType`, because the requirement is checked earlier in `buildEntry` than the flag it replaces. Same files, same count, same severity; every other finding in all three trees is unchanged, message for message.
  
  **Neither schema check has anything to say about it**, before or after the field is declared. `compareFields` derives what a builder emits from its `itemBuilders` field declarations, and `archetype` is written by the compiler itself — as `shortcode`, `actionDefs`, `notes` and `docHtml` already are — while the note-side check reads only what a note authors under `<system>.system`, and `archetype` is authored at the block's top level. So the ordering constraint above binds at Foundry's silent discard, not at a check that would catch it; the suite records that, so nobody reads the quiet as coverage.
- 6f59add: Declare `lore` subType `bestiary` and `doc` subType `collection` (#162).
  
  **A creature that is not a people had nowhere to go.** `folk` is _related sapient
  beings — kindreds, ancestries_, and `spirit` is the non-divine numinous; a beast
  is neither. `bestiary` is what `folk` is for the sapient, applied to everything
  else — including the made things that were never born.
  
  **A note that indexes other notes had nowhere either.** A roster, a table of
  settlements, an index of languages is not `rules`, not `user-guide`, and not
  `reference` — and the distinction is where the content comes from. A reference
  **states** facts of its own; a collection **derives** them from the tree, almost
  always through a query. The author's test is whether the page would still say
  anything if every other note vanished. `reference`'s own description drops
  "indexes" accordingly.
  
  **The value earns its keep by making a silent failure nameable.** A collection
  whose query matches nothing renders a header and no rows, which looks exactly
  like a full table until it is read — and `sohl-thalorna` has thirteen in that
  state right now, having filtered on a frontmatter key its content format no
  longer has. Nothing failed and nothing reported it. A checker can only say so
  about a note class it can name.
- 103c307: Check the `system` keys a compiler writes itself against the receiving DataModel (closes #155, part of #127).
  
  **What a consumer sees.** A compile can now fail with a line naming one of its
  notes:
  
  ```
  assets/content/Skills/Social/Charm.md: error: the compiler writes `system.archetype` into every Item of subtype "skill", and no field declaration names it — Item subtype "skill" does not define it at 0.8.2, and Foundry discards an unknown `system` key when the document is constructed, without a warning, so the value is lost at load while the build reports success. No `itemBuilders` change fixes this: declare the field in the receiving system, or hold this package at a build that does not write it
  ```
  
  It means the build is running **ahead of the system it compiles for**. Nothing
  in the repository's own configuration writes the key, so nothing there can stop
  it; the two real fixes are the ones the message names. For `archetype`
  specifically that is HeroicLands/Song-of-Heroic-Lands-FoundryVTT#1785 — SoHL
  checks against its **own** committed `schema.json`, so merging it is enough and
  no release is needed; a module checks against the cached schema of the SoHL
  release it pins, so it needs that release.
  
  **The gap.** The emitted-versus-declared check (#60) derives what a build emits
  from the `itemBuilders` **field declarations**, so a key a compiler writes on its
  own initiative is in neither set it compares and was never compared at all.
  That is not a residue: it is `shortcode`, `actionDefs`, `notes`, `docHtml`, and
  since #126 `archetype`. #145's authored-`system` check does not reach them
  either — it reads `<system>.system`, and these are written rather than authored.
  So #126's ordering constraint, stated in the issue and real, was enforced by
  nothing: get the order wrong and every compiled document silently loses
  `system.archetype`, no check fires, the build is green, and the Create dialog
  simply stops finding archetypes.
  
  **Derived by observation, not by a list.** The compilers assemble a `system`
  object, so `compareEmittedSystem` reads the keys off what they produced — after
  the JSON round trip the pack file actually receives, which is why a key whose
  value is `undefined` is correctly not a finding. A compiler that grows a key is
  covered on the next build without anyone remembering to add it anywhere, and a
  `system` block that is checked is the one that was written.
  
  **Two conditions, because the fixes differ.** Both name the version, as the
  existing message already does. A key a `fields:` entry declares is the
  consumer's own — change the field's `to`, or get the system to declare it. A key
  the compiler writes has no declaration to correct, and the message says so
  rather than sending a reader looking through `itemBuilders` for something that
  is not there.
  
  **An error, deliberately.** The failure is Foundry's silent discard either way,
  and the sibling condition has been an error since #60; making the _less_ fixable
  half the quieter one would invert the point. Measured read-only against five
  consuming trees, the whole cost is 11 findings in
  `Song-of-Heroic-Lands-FoundryVTT` — one `archetype` per subtype, exactly what
  #1785 declares. The satellites are unaffected today: sohl 0.8.2 published no
  `schema.json`, so there is nothing for them to check against and the check stays
  silent, and by the time they pin a release that publishes one the field is in
  it.
  
  **A subtree the schema describes no further is not checked.** SoHL's
  `strikeMode` is a discriminated `TypedSchemaField`: published as one path,
  stored flat as `{ type, name, … }`. Walking into it against a schema that
  enumerates nothing beneath it reported all ten of a combat technique's stored
  keys — ten findings, every one wrong, about a document that is correct. What the
  artifact does not describe is left alone, the same stance the check already takes
  on a subtype the artifact does not name.
  
  **Compiled output does not move.** This adds a check, not an emission: the SoHL
  tree compiles to the same 3,126 `build/packs-json` files, byte for byte.
- 808ef55: Add the closed `data:` container, and close `subType` (#128, part of #127).
  
  **What it is.** A note's frontmatter has three regions and only one of them is
  open. The top level describes the note as a published artefact and every key of
  it is copied into the generated web page, so an unrecognised key there is a Hugo
  or theme parameter this build has no standing to refuse. `data:` holds the
  type-specific facts about the _subject_ — a weapon's weight, an affliction's
  transmission, a being's species — and every note type declares which keys it may
  carry.
  
  **Why it earns its place.** Those facts previously sat at the top level, where
  the pass-through rule applied to them too, so a misspelled `wieght` became a
  theme parameter rather than a finding — indistinguishable, from the outside,
  from a weapon that weighs nothing. Under `data:` the same key is reported where
  it was written, with the key it was probably meant to be, drawn from that type's
  own vocabulary and using the capped edit distance the `sohl:` check already
  applies:
  
  ```text
  assets/content/Gear/Axe.md:14:5: error: "wieght" is not a `data:` property declared by weapongear; the container is closed, so unlike a top-level key it is not passed through to the page. Did you mean "weight"?
  ```
  
  **`subType` stays at the top level**, and is closed in its own way: a type either
  declares a `subType` or does not, and a type that does declares its values. A
  `weapon` declares none — SoHL distinguishes a weapon's uses by strike mode rather
  than by kind — so `subType` on one is a finding; a `skill` declares ten, so
  `subType: crafte` is a finding naming `craft`.
  
  **Additive.** Nothing reads `data:` into a document's `system` block yet — that
  is the passthrough slice — and no note in any tree authors one today, so no
  compiled output changes. `engine/note-vocabulary.mjs` carries the declaration,
  one entry per note type, taken from the content-format specification;
  `lintNote` and `lintFrontmatter` take it as a `vocabulary` option, so the linter
  stays a checker of whatever it is handed rather than gaining type names of its
  own, and a caller that supplies none is checked exactly as before.
- 3542a73: Commit the content format specification as `docs/content-format.md`, and add
  `content-build content-format` to check it.
  
  The specification — how a note becomes a Foundry document and a web page: three
  frontmatter regions, a note vocabulary with its own `type` and `subType`, the
  declared map onto each system's document fields, the precedence between a shared
  source and a system's override, and the wikilink address grammar — lived in a
  gitignored draft. Nothing could link to it, it had no history, and it was
  invisible to everyone but its author while four other issues were being
  implemented against it. It is this package's contract: `content-build` is what
  reads notes and writes documents, so the format belongs beside the code that
  honours it.
  
  **The document is checkable, and two throwaway scripts written while drafting it
  are now real commands.**
  
  `content-build content-format schema --schema <system>=<path>` resolves every
  `system.*` target the document names against the naming system's published
  `schema.json`, in the `version: 1` shape `package-build schema` emits. This is
  the emitted-versus-declared idea pointed at prose rather than at code: the format
  does not define the `sohl:` or `hm3:` schemas — each system does, and its
  artifact is the authority — so a mapping row is a claim, and a claim naming a
  field no schema declares means the two disagree. There are 88 such claims today.
  
  `content-build content-format notes` measures a content tree against the
  per-type `data` tables, counting findings in four classes: a note type the
  document declares no section for, an unknown key in the closed `data:` region, a
  declared shared source written at top level instead, and one written straight
  into a system block.
  
  **Both read the document's own tables.** A transcribed list of targets and
  vocabularies would be a second copy of the specification, free to drift from the
  first the moment either was edited — the exact failure these checks exist to
  prevent, moved one level up. No type name, field name or system name is written
  in the code; editing the specification changes what the checks assert.
  
  **A target resolves against the union of a system's subtypes.** The mapping
  tables say which field a shared source reaches; _which document subtype receives
  it_ is the note-type → subtype map, which is not built yet. Resolving per subtype
  before that map exists would mean inferring it from the prose around each table,
  which is the transcription the whole design avoids. It narrows when that map
  lands.
  
  **A system with no schema supplied is counted unchecked, not passed.** HM3
  publishes no artifact today, so that is the ordinary case for 18 of the 88
  claims, and a check skipping them in silence would read exactly like one that
  passed.
  
  **The corpus meter is a report, and `--strict` is the opt-in.** All ~6,210
  authored notes predate the format, so a failing check would be red in every
  repository on the day it landed and would stay red for the length of the
  migration — a check nobody can act on and everybody learns to skip. The counts
  are the migration's progress bar instead, and each class is promoted to fatal, by
  turning the flag on, as it reaches zero.
  
  Part of HeroicLands/package-build#127; closes HeroicLands/package-build#130.
  
  **Bump**
  
  _Minor._ A new command group, a document added to the published files, and no
  change to any existing behaviour.
- 1120e3f: Close the gaps in the content format specification that the compiler can answer,
  and add `content-build content-format fields` so the hand-written per-type tables
  cannot drift from the declarations that compile them.
  
  **A `### type: macro` section, written from what the compiler does.** `macro` was
  named in the note vocabulary with no section of its own, so
  `content-build content-format notes` reported every authored macro note as an
  unknown type — a false finding caused by the document being incomplete rather
  than by the note being wrong. The section states the `{#script}` anchor and its
  three fence rules, why the executable copy is read from the raw markdown, why
  `macroType: chat` is an error, and the two fields (`macroType`, `macroScope`) the
  compiler reads from `sohl:` today and that belong in `data:` for the same reason
  the map fields do. Measured against SoHL's tree, the `unknown-type` count falls
  from 435 to 434 and no new finding appears.
  
  **`government.model`, not `governance.model`.** The `affiliation` table carried
  two roots for one concept — `governance.model` beside `government.summary`.
  `government` is the established spelling: `engine/web-wikilinks.mjs` documents
  `government.summary` as its example key path, `tests/web-wikilinks.test.ts`
  fixtures it, and 79 authored notes in `sohl-thalorna` write `government:` while
  none writes `governance:`. Only the odd root moved; `GovernanceModel` remains the
  name of the value's vocabulary.
  
  **A map note's art is `image:`, and the document now says so.** The table said
  `img` and a standing note admitted the compiler disagreed. It does:
  `map-notes.mjs` and `scenes.mjs` both read `image`, and all three authored map
  notes write it. Which of the two spellings survives is a decision rather than a
  documentation fix, so the document states what the build reads and points at the
  issue that will settle it.
  
  **Two stale counts corrected.** Twenty-seven fields take a `WikiLink`, not
  "roughly forty"; thirteen of an `affiliation`'s properties describe the
  organisation, not four. The "sixteen tables" the shared-mapping section speaks of
  is exact — there are sixteen per-type mapping tables — and is left alone.
  
  **The drift guard.** The specification hand-writes a `data` table under most of
  its type sections, which is ground `engine/field-reference.mjs` already generates
  from the `fields` on each `itemBuilders` entry. Generating the document is not
  available: its vocabulary spans note types that produce Scenes, Macros and
  JournalEntries, which no item registry covers. So the two are **checked** where
  they both speak — a mapping row saying `data.weight` reaches `system.weightBase`
  and a declaration writing `weight` to `weightBase` are one statement made twice,
  and a rename that moves only one of them now fails, positioned at the cell in the
  specification that makes the claim.
  
  Everything else is reported rather than asserted, because the two vocabularies
  differ by design until the corpus migration lands: fields only one side names come
  back as coverage, and types only one side describes are **named** as out of reach
  rather than skipped in silence. Against the shipped SoHL declarations it compares
  9 types and 26 field pairs, names the 14 the format declares that no
  `itemBuilders` entry covers and the 4 declared types the format has no section
  for, and finds no disagreement. Wired into `npm run lint:content-format`.
- 7cf58f3: `contentPackage` is validated as an address segment, and `readCanonicalKey` counts segments explicitly.
  
  A canonical address (`sohl-skill-clmb`) is read by counting hyphen-separated segments, which is sound only while the hyphen is _purely_ a separator — no segment may contain one. #59 names three charset guarantees behind that and asks for each to be **enforced rather than assumed**. Shortcodes already were; `contentPackage` was not, and its absence had a live cost: `harn-adventures` produced four-segment keys that failed as a `null` return rather than as an error saying what was wrong.
  
  **`contentPackage` is now checked twice.** It must be alphanumeric (`^[A-Za-z0-9]+$`), and it must not equal a note type — `doc`, `being`, the map types, and every declared item type with its `doc`-prefixed documentation form. A violation is a build error in the usual `file:line:column: severity: message` form, naming the key's own line in the configuration file (#95). Every package in use today passes: `sohl`, `hm3`, `thalorna`, `kethira`, `harnensemble`, `harnadventures`.
  
  **The shortcode rule and the package rule are one constant.** `SHORTCODE_PATTERN` now _is_ `ADDRESS_SEGMENT_PATTERN`, from the new `engine/address-charset.mjs` leaf, rather than a second copy of the same regex free to drift from it.
  
  **`readCanonicalKey` states its premise instead of assuming it.** It counts against a named `CANONICAL_KEY_SEGMENTS`, and its documentation says the charset rule is what makes counting sound — rather than restating "nothing contains a hyphen" as a fact about the data that nothing checked. It also distinguishes its two failures: a string that cannot be a key still yields `null`, while an absent or blank input yields `undefined`. Both are falsy and all four call sites test only for truthiness, so no behaviour changes.
  
  Deliberately **not** in this change, because they depend on decisions still open in #59: the system segment, `none`, the manifest format-version bump, partial-address resolution, and the single-hit rule. The key format is unchanged — three segments, `<package>-<type>-<shortcode>`.
  
  Part of #127. Part of #59.
- 00706df: Declare the tags that classify, and say that every other tag stays open (#172).
  
  `tags:` lives at the open top level, and most tags belong there: a theme, a
  region, a working state is the author's own. **A tag that classifies the subject
  is different, because something queries it.** A settlement tagged `village`
  appears in the list of villages and an untagged one does not, so `vilage` does
  not merely look wrong — it removes the note from an index, silently, while the
  index still renders a table that looks complete. That is the failure the closed
  `data:` container was introduced to end, in a region that is still open.
  
  Four groups are declared: a place's **kind** (`city`, `town`, `village`, `port`,
  `fortress`, `hall`, …), its **character** (`fortified`, `temple`, `market`,
  `fishing`, `coastal`, …), its **scale** (`continent`), and a note's **state**
  (`draft`).
  
  **Kind and character are separate because one slot could not hold both.** The
  single-valued field these replaced ran to 101 values over 196 notes, 72% of them
  used exactly once, because `Fishing Village` and `Market Town / Seat of Local
  Nobility` each had to be a value of its own — and a query for villages found two
  of the eleven that existed.
  
  **A continent is a region carrying a tag, not a subtype**, because structurally it
  is a region: the same fields, the same parent chain, everything but scale.
  
  **And the declaration is checked.** `lintFrontmatter` reports a tag that is a near
  miss for a declared one — `vilage` for `village` — while leaving every other tag
  alone, because the region is open and a theme or a region is the author's own.
  The group's **scope** is what makes that sound rather than noisy: distance alone
  was wrong on all eight notes it touched in `sohl-thalorna`, since `azravan`,
  `barter` and `secret` each sit a typo's distance from a place tag while sitting
  on a faith, an economy note and three lore notes. Scoped to the types each group
  applies to, both authored trees report nothing.
  
  **A being's station is declared too**, and it is not a rank: which kind of body a
  person belongs to — the clergy, the soldiery, the tradesfolk — is a different
  axis from where they stand inside one, which `data.lore` carries by naming the
  rank. A tag holds the first, because a person may be several at once and because
  nothing ranks `clergy` against `mages`.
- 215ba23: Key a being's embedded-item references and the predefined-items map on the same vocabulary, and report a reference that resolves to nothing (closes #140, part of #127).
  
  **The defect.** Two vocabularies met in embedded-item resolution and disagreed about which one they were speaking. `Actors.loadItemsMap` keyed each predefined item by the **compiled document's** subtype (`doc.type`), while a being's frontmatter addresses its embedded items by the **note's** `type`. They are the same string in every SoHL row today, so the lookup succeeded by coincidence; the note-type → document-subtype map (#79) made the coincidence visible without creating it.
  
  The first non-identity row breaks it. #78 introduces exactly that — `armorgear` → `armor` and its two siblings — at which point a being's `armor` reference is looked up in a map keyed `armorgear`, finds nothing, and the item is missing from the compiled actor. `harn-ensemble` alone carries 30,741 such references.
  
  **Which vocabulary, and why that one.** The addresses stay keyed on the **document subtype**, and each authored reference is translated forward through the system's map before the lookup. The map is a function from note type to subtype by construction; the reverse is not — two note types may compile into one subtype — and a compiled document records nothing about the note that produced it, so there is no honest way to key the addresses the other way round. The translation lives in one place, `Actors#embeddedSubtype`, over a new `referencedSubtype` in `engine/document-subtypes.mjs`, and both are documented as saying which side translates rather than leaving it implied.
  
  | a reference naming…                           | before                        | after                                  |
  | --------------------------------------------- | ----------------------------- | -------------------------------------- |
  | a mapped type                                 | looked up verbatim            | looked up as the subtype the row names |
  | a type the system does not map                | looked up verbatim            | unchanged — the consumer's own type    |
  | a type the system compiles into another class | resolved to nothing, silently | a finding naming the note              |
  | a one-to-many row                             | resolved to nothing, silently | a finding listing the candidates       |
  | a retired spelling                            | resolved to the old name      | a finding naming the replacement       |
  
  **A stand-alone entry moved too.** An entry carrying no shortcode is built from the reference alone, so the note type became the document's subtype outright — a document of a subtype the system does not define, with nothing said. It now carries the mapped subtype, and the embedded `_id` seed is the subtype as well, so a later note-type rename leaves every embedded id exactly where it was.
  
  **Every finding is located.** An unresolved reference is now reported at the line the reference sits on rather than at the note, in the usual `path:line:column: severity: message` form.
  
  **Nothing compiled changes, and no tree gains a finding.** SoHL's map is the identity throughout: its 3,126 compiled pack files are byte-identical across the change. Compiled read-only against `harn-ensemble`, `sohl-thalorna`, `sohl-kethira-basic`, `harn-adventures` and `sohl`, the diagnostic output is the same finding for finding — 64 pre-existing `sohl-thalorna` findings gain a line and column, and nothing else moves.
- 3ea6f64: **A map is one type, and the three spellings are its subTypes.**
  
  `docs/content-format.md` has always described a map that way, and said why:
  _the three differ only in the canvas defaults derived for them, which is why
  they are subTypes of one type rather than three types._ The implementation
  declared the opposite, so a map note written to the specification was refused
  with `no schema is declared for content type "map"`.
  
  The three names cost three entries in the pack router, three in the claims set,
  three in `NOTE_SCHEMAS`, and three in every consumer's `sections` config — for
  one idea. `mapProfile()` now keys the derived canvas off `subType`, which is
  the one thing the spellings ever decided, and `MAP_SUBTYPES` names them.
  
  `battlemap`, `localmap` and `regionalmap` join `RETIRED_TYPES`, so a note or a
  link still writing one is **told what to write instead** rather than routed
  silently to the items pack — the treatment `character` and `creature` got.
  
  **`data.place` is declared**, closing a second gap in the same table: the link
  from a map to the place it depicts was specified and not declared, so authoring
  it was an error. It is named on the map and not on the place, because a place
  has several maps and a map depicts one place.
  
  Closes #174
- 6d3ffa1: Stop inferring a Foundry document's subtype from the markdown note's `type`, and look it up in a map each system declares (part of #79, slice 3 of #127).
  
  **The defect.** The two vocabularies were the same identifier for one reason: a builder wrote the same string twice. `sohl/actors.mjs` declared `ACTOR_VAULT_TYPE = "being"` and emitted `type: "being"` several hundred lines below it, under a comment reading _"One content type, named for the Foundry actor it produces."_ Nothing related them, so changing one and not the other produced a wrongly-typed document in silence — a wrong-output risk with **one** system, not only with two.
  
  **The mechanism** is `engine/document-subtypes.mjs` and the declaration is the system's, which is the `engine/` ÷ `sohl/` line this package draws everywhere else: note-format knowledge in the engine, game-system knowledge in the system half. `sohl/document-subtypes.mjs` declares SoHL's own map — _identity rows included_. `skill` → `skill` is written out rather than derived from the item registry's keys, because deriving it is exactly the coincidence the map exists to remove.
  
  | behaviour                                          | before                              | after                                       |
  | -------------------------------------------------- | ----------------------------------- | ------------------------------------------- |
  | an item's emitted subtype                          | `fm.type`, verbatim                 | the row the system declares                 |
  | an actor's emitted subtype                         | the literal `"being"`               | the row the system declares                 |
  | which notes the actors pass claims                 | `fm.type === "being"`               | every note type the map sends to an `Actor` |
  | a type the system maps onto another document class | claimed by whichever pass got there | claimed by neither                          |
  
  A markdown type with **no** row for a given system produces no document for that system — silently and correctly, exactly as the thousands of notes belonging to another pass already are. A one-to-many row is resolved by the note, which supplies the discriminator in that system's own block; an absent one is an error that names the note and lists the permitted values, never a default. SoHL has no one-to-many row, so that path is exercised against a fixture system in the suite rather than by inventing one.
  
  **Nothing compiled changes.** Every SoHL row is the identity today, so the lookup returns what the inference returned: `sohl`'s 3,126 compiled pack files and the build's whole diagnostic output are byte-identical across the change. The renames the content format calls for (`armorgear` → `armor` and its three siblings) are #78 and stay deferred — when one lands it edits one row here and the notes that address it, which is a data change rather than a mechanism change.
  
  Additive throughout: `itemBuilders`, the pack list and every other configured surface are untouched, and a consumer shipping an item type this system does not map keeps compiling it exactly as before.
- b292fba: Reduce a `place`'s `data` properties to what is true of ground, and let a map name
  the place it depicts (#164).
  
  Eight properties become four. Measured against the 246 authored place notes,
  three of the eight were used by **no note at all**, one was declared as the wrong
  type, and two were the wrong end of a relation.
  
  **`languages` is a fact about a polity.** A place's languages change when its
  ruler changes, which is what makes them the ruler's property; `commonSkills` on
  the affiliation already holds them. The corpus agrees — of 206 places carrying
  `languages`, 190 were settlements and 16 were regions, and not one was a site, a
  structure or a feature, because a ruin has no language.
  
  **`peoples` widens to `lore`.** It was the only lore-pointing property a place
  had, so a place with a calendar, a body of law or a local history had nowhere to
  cite it. The target's own subType already distinguishes a `folk` from a `law`,
  which is the same reason `affiliation` carries no `pantheons`.
  
  **`demonym` is a `string`**, which is what all 24 uses are and what
  `affiliation.demonym` has always been.
  
  **`summary` duplicated the top-level `description`** — no note carried it.
  
  **`affiliations` and `maps` were authored from the wrong end.** `affiliations` is
  the inverse of `affiliation.domains`, which 91 polities populate and no place
  does; a relation authored from both ends drifts the moment one is edited. `maps`
  moves onto the map, which gains a `place` property — optional, because an
  encounter map depicts no named place, but that is the exception the map section
  already describes. A place's maps are now derived: every map whose `place` is
  this one.
- caea6e3: Map a note's `<system>.system` block onto the document's `system` property, and let one note carry a block per system (part of #58, slice 2 of #127).
  
  **The rule.** A note is system-agnostic; the only system-specific things it carries are the properties named after a system. Within one, `<system>.system` maps straight onto `document.system` — the DataModel's own paths, verbatim, with no renaming layer — while `type`, `img`, `items`, `effects` and `flags` map onto their document properties and `pack` is a build directive that maps onto nothing. `archetype`, `kbcat` and the generators `items` and `attributes` are not `system` fields in any system, so they stay directly under the block.
  
  **The shared fallback is declared, not name-matched, and that is the load-bearing part.** `sohl.system.portrait` and `hm3.system.bioImage` both default from one shared property — two real fields with different names. SoHL's `Actor.being` and HM3's `Actor.character` share **no field name at all**, so a rule matching on spelling is not a rule with exceptions; it is a rule that never fires. Each field declares its source instead, and a source may be a dotted path (`data.portrait`) as `to` already may on the destination side. Resolution for a system `S`: `S.system.<to>`, else `S.<name>` (the legacy in-block position, kept until the corpus moves off it in #126), else the declared shared property, else the field's default.
  
  `FieldSpec.name` is reinterpreted accordingly — it is **the shared property this field draws from**, not "the frontmatter key under `sohl:`", which is the degenerate case where source and destination happen to share a name. `sohlField()` stops being the general rule; `blockField()` generalizes it to any block.
  
  **What is checked, that was not.** A key under `<system>.system` that the system's published `schema.json` does not declare for the subtype the note compiles into is an **error naming the note**, located at the offending line — Foundry discards an unknown `system` key at construction without a word, so the alternative is a field the author wrote and nobody ever sees. Unrecognised keys under a system block are reported against **that system's** vocabulary rather than only SoHL's, and a second system's block is checked once the build declares it.
  
  **`itemBuilders` becomes a set.** One registry is a ceiling as well as a vocabulary: the accepted types are its keys, so a type only the other system knows — `spell` and `invocation` are HM3's, `mysticalability` is SoHL's — cannot be accepted at all. A configuration may now name several (`itemBuilders: [sohl, hm3]`, or `[{ system, builders }, …]` in code) and the vocabulary is their **union**. A type both declare keeps a builder per system; `itemBuilder(type, system)` and `itemArt(type, system)` take the system that is asking, and asking without one for a contested type throws rather than answering with whichever registry was declared first. **The scalar form is unchanged** and still resolves to exactly the flat registry it always did.
  
  **Pack eligibility.** A pack declaring a `system:` compiles only notes carrying that system's block; one that declares none constrains nothing, and a pass whose document is not system data — journals, macros, scenes — is not subject to the rule at all. A violation fails naming the note and the pack, rather than emitting a hollow document with a subtype and none of the fields that subtype exists for. `pack:` itself needed no new mechanism: the block-override rule gives it, `effects` and `flags` their per-system form for free.
  
  **`(type, shortcode)` resolves inside one system's catalogue.** A being addresses its embedded items by that pair and never by pack, so the Item packs are read as one address space — which stops being one address space the moment two systems are in the tree, since `skill:sword` exists under both names over different data models. An Actor pass now reads the Item packs of its own system plus the system-neutral ones. The references themselves were never ambiguous; the resolver simply did not know which catalogue it was searching.
  
  **Nothing compiled changes.** No consumer authors a `<system>.system` block yet, and no consumer's packs declare a system that its notes do not carry, so this is purely additive to real output: `sohl`, `sohl-thalorna` and `sohl-kethira-basic` all compile byte-identically, and `content-build lint` reports the same findings in the same order. A note carrying no system block at all still compiles its system-neutral documents.
  
  The corpus migration that exercises all of this is #126, in the content repositories.
- b45c0f9: Report a note whose `type:` no configured pack claims, instead of compiling it into nothing in silence (#146, part of #127).
  
  **The defect.** Every compile pass answers one question about a note — _is this mine?_ — and a note every pass answers "no" to is skipped as quietly as the thousands that legitimately belong to another pass. Where **no** pass would ever have said yes, that quiet was the whole of the report. `harn-ensemble` declares no `itemBuilders`, so its five `affiliation` notes were a type nothing selected: the journals pass rejected them, the Actor passes rejected them, and no Item pack existed to claim them. They vanished from the build with no error, no warning and no census line — while its 2,512 `being` notes each produced a routing error, which is the correct behaviour. The two cases differed only in whether some pass got far enough to complain, and the quieter one had no owner.
  
  **The finding.** A note whose type no pack in the resolved configuration claims now fails the build, named and located at its `type:` key in the project's diagnostic form:
  
  ```text
  assets/content/Affiliations/fff-901-pentacle.md:6:7: error: no configured pack claims a note of type "affiliation", so it compiles into nothing. The "sohl" system compiles it into an Item, but `packs:` declares no Item pack and no `itemBuilders` registry declares "affiliation" — declare both in package-build.config.yaml, or stop authoring the type.
  ```
  
  **Two conditions, two fixes.** The **vocabulary** — what this toolchain and the systems it ships know a note type to be — is deliberately wider than any one repository's configuration. `affiliation` is a SoHL Item however a given repository is configured, so a tree of `affiliation` notes with no Item pack behind them is a repository that has not finished configuring itself, and the message says which piece is missing. A type in **no** vocabulary is the other finding — nothing anywhere compiles it, so the fix is the note's `type:`, not the configuration. Collapsing the two would have sent `harn-ensemble` to correct five perfectly good notes.
  
  **#79's silence is preserved, and is why the question is asked once.** A markdown type with no mapping in a given system produces no document _for that system_, silently and correctly. A per-pass check would report every such type against every system that does not map it, which is exactly the noise that rule forbids — so the question is put once, to the whole configured pack list, and "no system claims it at all" is the only statement made. A type one system maps and another does not stays silent as long as some pack claims it.
  
  `engine/note-claims.mjs` holds the claim table, which restates each pass's `selects` in the only form that can be asked of a pack the configuration does **not** declare; the suite compares the two for every type in the vocabulary, so they cannot drift apart. `homepage` is exempt by name: it compiles into a page rather than a compendium document, and its absence from every pack is the intended state.
  
  **Measured before it became an error.** Against every content tree in the org, this adds findings to exactly one repository and exactly the notes it was filed for: `harn-ensemble` 2514 → 2519 errors, the five `affiliation` notes; `sohl-thalorna` 150 → 150; `sohl-kethira-basic` 0 → 0; `harn-adventures` 2 → 2; `Song-of-Heroic-Lands-FoundryVTT` 0 → 0, with its 3,126 compiled pack files and its whole diagnostic output byte-identical across the change.
  
  **Bump**
  
  _Minor._ No consumer that builds green today has to change anything to upgrade — the one repository that gains findings is already red for an unrelated reason, and its five findings are the defect this exists to surface rather than a new demand on it. A repository that was silently shipping nothing for a type will now be told so, which is the correction.
- ad0cfd8: A map note's background art is `img:`, and `image:` is retired (#142).
  
  Every note type names its artwork `img` and carries it at the note's **top
  level**. A map alone named it `image` and read it out of the `sohl:` block, so
  one idea had two spellings with nothing to reconcile them — and the content
  format specification had to hedge rather than state a rule.
  
  **`img` is now the name, at the top level.** `buildScene` and the place index
  read `img` through `sohlField`, so it resolves the way every other note's art
  does: the `sohl:` block first, then the note's own top level, which is where it
  belongs. Art is not system-specific — a Scene is a core Foundry document and a
  second system would want the identical one — so the field has no business inside
  a system block. `docs/content-format.md` states that rule now, in place of the
  callout that recorded the disagreement and pointed at this issue.
  
  **`image:` still compiles, and is reported.** This is the first of the three
  steps `package:` took (#56): both spellings are read, `img` wins where a note
  carries both, and a note still writing `image` gets a finding naming the file,
  the line and the replacement. The sweep of the authored notes and the eventual
  refusal are separate, later work — nothing has to be renamed to take this
  release.
  
  **The finding is a warning, not an error.** A note writing `image` compiles to
  the byte-identical document, so failing a build over it would red a tree that
  has done nothing wrong on a key that still works. It is emitted on both paths an
  author meets — the **compile**, which every consumer runs, and `content-build
  lint` — so it is not a lint-only notice a project might never see.
  
  Two consequences worth knowing:
  
  | what                     | before                 | after                                                  |
  | ------------------------ | ---------------------- | ------------------------------------------------------ |
  | `content-build lint`     | any finding set exit 1 | only an **error** does; warnings are reported and pass |
  | a map with no art at all | "needs an `image`"     | "needs an `img`"                                       |
  
  The exit-code change is `reportFindings`' existing rule applied to the lint
  command rather than a second copy of it. Every finding was an error until now,
  so it changed nothing the day it landed.
  
  Verified against the `sohl` content tree, whose three map notes still write
  `image`: 3,126 compiled documents, byte-identical before and after, plus the
  three warnings.

### Patch Changes

- 291f5b3: Declare `section` on a `doc` of subType `collection` (#170).
  
  The address engine already reads it — a collection is a section's landing page,
  and `section` is the URL segment that page occupies — but the specification never
  declared it, so nothing could check it and an author had no way to learn it
  existed. Fifteen notes in `sohl-thalorna` carry it.
  
  Two things the declaration says that the code alone did not. **Two collections may
  not claim the same segment**, so a collection listing a _subset_ of a section
  names none and falls back to its own slug: five of that tree's collections list
  places and three list affiliations, and they cannot all be `/place/`. And it is
  **authored rather than derived** because a note's title is presentation — a
  collection called "Creatures" heads the `being` section, and slugging the title
  would put it somewhere else.
- d6a6b0b: Route a `doc` note by its subtype, not by the retired `category` key (#168).
  
  `sectionOf()` read `fm.category`, and a `doc` is the one type that routes by its
  subtype label rather than by its type — so when the content format retired
  `category`, every `doc` note began answering `undefined` and, as the function's
  own documentation says, _a `doc` with no section has no address and is not
  published_. `sohl-thalorna` has 24 such notes and `sohl` has 128. The site build
  emitted fewer pages and exited 0.
  
  Two further call sites read the same key: `landingOf()` tested
  `category === "collection"`, so a collection stopped being a landing page and its
  authored `section` — which is its URL segment — was ignored; and `site-build`
  fell back to the tree's section rather than the note's.
  
  Four tests now cover a `doc` of each subtype, and one asserts that a note
  carrying the retired key gets no section at all — the regression was visible only
  by reading the source, which is what a test is for.
- 42c03b6: **`content-build format --write` now formats to a fixpoint** (#125)
  
  `--write` formatted each file exactly once and reported success. Prettier's
  `format` is _assumed_ idempotent and is not guaranteed to be, so a single pass
  could leave text the next pass would still change — and the run would call such
  a file formatted while `prettier --check` still rejected it. Each file is now
  formatted repeatedly until it stops changing, capped at three passes, so what
  lands on disk is what a second run would have produced.
  
  **A file that will not converge is reported, not written.** At the cap the file
  is left exactly as it was and a diagnostic names it, because a formatting the
  command cannot reproduce would otherwise churn the file on every run.
  
  **`--write` now surfaces its findings and fails.** It collected them and threw
  them away, so a run that could not parse a file still printed
  `Formatted N of M file(s).` and exited 0. It now emits each diagnostic and exits
  1, which is the same channel the non-convergence report uses.

## 9.0.0

### Major Changes

- 8e48f7e: Raise the shared `printWidth` from 80 to 100.
  
  **Breaking for every consumer**, in the one way this configuration always is: a
  repository that updates and runs `lint:format` will find every file reported
  until it reformats. Nothing about a built package, an emitted document or a
  manifest changes — this is hygiene, and it reaches users not at all.
  
  **80 was inherited, not chosen.** The usual argument for it is reading measure,
  and that argument does not apply here: `proseWrap` is left at Prettier's default
  of `preserve`, so authored prose is **never reflowed**. Measured across the
  content trees, prose lines run to a p90 of 378 characters and a maximum of
  5,531, entirely untouched by this number. What `printWidth` actually governs is
  TypeScript and the YAML of a note's frontmatter.
  
  **Both were measurably cramped.** Reformatting a third of the SoHL source at
  each width:
  
  | width | total lines | vs 80 | lines still over width |
  | ----- | ----------- | ----- | ---------------------- |
  | 80    | 31,198      | —     | **1,399**              |
  | 90    | 30,328      | −2.8% | 193                    |
  | 100   | 29,672      | −4.9% | 75                     |
  | 120   | 28,850      | −7.5% | 25                     |
  
  The last column is the argument. At 80, Prettier _cannot_ honour the limit on
  1,399 lines — long string literals, `@src/…` specifiers, generic signatures — so
  those lines are over-width regardless and their surroundings were broken up for
  nothing. At 100 that falls to 75.
  
  The same knee appears in content. An item entry written in flow style —
  `{ shortcode: X, type: skill, name: …, system: { … } }` — typically lands in the
  low 90s, so of 318,030 entries across the two largest trees, 90.8% fit on one
  line at 80 and **95.3% at 100**, with almost nothing gained in between. 120 buys
  another 0.8 points and is not worth a second reformat.
  
  **This package's own config stops restating the values.** `prettier.config.js`
  carried its own copy of all twelve options with a comment saying they were
  "matched to" the SoHL repository — already the wrong authority once
  `PRETTIER_BASE` existed here, and a copy is a copy: raising the width would have
  left the package that _defines_ the shared style as the one repository not
  written in it. It now re-exports `PRETTIER_CONFIG`, so there is nothing left to
  drift.
  
  This release reformats this repository: 147 files, 2,677 lines shorter.
  
  **Bump**
  
  _Major._ Consumers' `lint:format` fails until they reformat, which is the whole
  of the breakage and is a one-command fix.

## 8.1.0

### Minor Changes

- 333c340: Follow a spread of an imported schema function, and refuse a computed field name.
  
  Two defects in `package-build schema`, both found by running it against real
  content rather than by reading it.
  
  **A shared base schema spread from another file was dropped, in silence.** A
  concrete DataModel spreads a shared builder by name — `...defineSohlDataSchema()`
  — and the resolver looked for that function only in the file doing the
  spreading. When it was imported, the lookup found nothing and the spread
  contributed nothing, with no error: a spread of a missing function read exactly
  like a spread of an empty one.
  
  The effect was not small. Every SoHL Item and Actor subtype lost `shortcode`,
  `actionDefs`, `lastRun` and `scheduledActions` from the published schema. So
  content correctly authoring `system.shortcode` — which SoHL requires to be
  unique per `(type, shortcode)` on an actor, and which content therefore sets
  deliberately — was reported as emitting a field no DataModel declares. The check
  was accusing the content of the reader's own blind spot, which is worse than not
  checking: it is a false accusation delivered with the same confidence as a true
  one.
  
  An imported spread is now resolved through the import, with a same-file
  definition still taking precedence.
  
  **A computed field name is now refused rather than published as source text.**
  `[`${name}Date`]: worldTimeDateField()` takes its real name from an argument
  this reader does not evaluate, and the previous behaviour handed back the source
  text — putting a field called ``[`${name}Date`]`` into the schema. That field
  matches nothing any builder could emit: absent for checking purposes while
  looking present, and permanently reported as unemitted.
  
  It now stops, naming the file and the key:
  
  ```text
  temporal-fields.ts declares a schema field with a computed name,
  `[`${name}DurationFormula`]`, whose value depends on an argument this reader
  does not evaluate. Write the keys out so the published schema can name them.
  ```
  
  Stopping is the same stance `compareFields` already takes on an artifact of the
  wrong version: the schema is a contract other repositories read, so a contract
  this cannot state is worth failing for rather than approximating. The fix
  belongs at the source, where the names are actually decided.
  
  **Bump**
  
  _Minor._ Repositories whose schemas spread an imported builder will publish more
  fields than before — which is the correction. A repository using computed field
  names now fails where it previously produced a wrong artifact; none does today
  except the one this was found on, and that is being fixed at the source.

### Patch Changes

- 2319a56: Bump `markdown-it` from 15.0.0 to 15.0.1 (#121).
  
  The surface is unchanged from the 15.0.0 adoption: one constructor,
  `markdownit({ html: true })` in `engine/helpers.mjs`, and three `md.render()`
  call sites — `engine/helpers.mjs`, `engine/journals.mjs` and `sohl/actors.mjs`.
  No plugin is installed, no renderer rule is overridden, and `linkify` is left at
  its default `false`. That last fact decides most of this release.
  
  **Two of the five changes cannot reach a build that never linkifies.**
  
  | Release note                                              | Reaches here?                                                    |
  | --------------------------------------------------------- | ---------------------------------------------------------------- |
  | _Security:_ quadratic complexity replacing fuzzy links    | No — `linkify` is `false`, so the fuzzy-link replacer never runs |
  | _Security:_ quadratic complexity in scheme backscan       | No — same; the rule is the inline **linkify** rule               |
  | Preserve brackets around IPv6 literals in `normalizeLink` | Yes, in principle — no content in any consumer writes one        |
  | Preserve spaces in all-space code spans (#1180)           | Yes, for runs of three or more spaces only                       |
  | Code spans after unclosed link/image labels (#1201)       | Yes, for an unclosed `[` followed by an odd-length backtick run  |
  
  Calling the first two "security" fixes is upstream's framing and the honest
  reading of it here is that this package was never exposed: both are complexity
  bounds on `linkify-it` code paths that are unreachable with the linkifier off.
  Taking the bump is hygiene, not remediation.
  
  **The three real fixes were measured, not assumed.** Both versions were rendered
  through `markdownit({ html: true })` — this package's exact configuration — and
  compared:
  
  ```text
  a `   ` b   15.0.0 → <p>a <code> </code> b</p>      15.0.1 → <p>a <code>   </code> b</p>
  [`a`b`      15.0.0 → <p>[`a`b`</p>                  15.0.1 → <p>[<code>a</code>b`</p>
  [x](http://[::1]/)
              15.0.0 → href="http://%5B::1%5D/"       15.0.1 → href="http://[::1]/"
  ```
  
  Each has a narrow trigger. The code-span fix moves output only at three spaces
  or more — 15.0.0 stripped one space from each end of an all-space span, so one-
  and two-space spans were already correct and stay byte-identical. The unclosed-
  label fix needs the backtick run to be **odd**: `[Sword `hp`and`ac`` renders
  the same on both, because its four backticks close. And the IPv6 fix only fires
  on a bracketed address literal in a link, image or autolink destination, which
  15.0.0 percent-encoded into a host no browser resolves.
  
  **Verified against every consumer, and against a search rather than a guess.**
  All 14,995 `.md` files across the six HeroicLands content repositories — `sohl`,
  `hm3`, `thalorna`, `kethira`, `harnensemble` and `harnadventures` — were parsed
  the way `parseMarkdownFile` parses them and rendered through both versions.
  Every one is byte-identical. Scanning the same corpus explains why rather than
  leaving it to luck: zero files contain an IPv6 URL, zero contain an all-space
  code span of three or more spaces, and the 109 files that do use `` ` ` `` use
  the one-space form the fix does not touch. Beyond the corpus, an exhaustive
  render of all 488,280 strings up to eight characters over `[`, `]`, `` ` ``,
  `x` and `!` — the alphabet the label-and-backtick fix is about — found the
  divergence set to be exactly the shapes above and nothing else. The repository's
  1,713 tests pass unchanged.
  
  **Bump**
  
  _Patch, not minor._ No export, option, or emitted document changes shape. The
  only behaviour that moves is markdown that was rendered wrongly before, on
  constructs no consumer writes, and the two changes advertised as security fixes
  are unreachable from this configuration.

## 8.0.0

### Major Changes

- d324b5a: Stop emitting five `system` fields no SoHL DataModel declares (#60).
  
  The comparison this release adds was run against sohl's published schema at
  0.8.2 and found five, on its first run:
  
  | type             | emitted, undeclared                                      |
  | ---------------- | -------------------------------------------------------- |
  | `affliction`     | `isTreated`                                              |
  | `trauma`         | `isTreated`, `isBleeding`                                |
  | `projectilegear` | `impactBase.overrideDice`, `impactBase.overrideModifier` |
  
  Every one was discarded when the document was constructed, on every compiled
  document, with nothing said — which is the whole of what #60 is about.
  
  **Two of them were never storable.** `isTreated` and `isBleeding` are _derived_
  on the logic classes: `AfflictionLogic.isTreated` is `treatmentDate != null`,
  and `TraumaLogic.isBleeding` is `bloodLossAdvanceDurationBase != null`. So the
  builder wrote a constant Foundry threw away while the field it is computed from
  went unwritten — both directions of the same defect, on the same field. Nothing
  replaces them: an untreated affliction is one whose `treatmentDate` is unset,
  which is already the initial value.
  
  **Three were authored fields that vanished.** `trauma.isTreated`,
  `trauma.isBleeding` and the two projectile overrides carried a frontmatter
  `name`, so a note could write them — and the value went nowhere.
  
  **The projectile overrides are removed rather than reported upstream as missing
  fields**, because nothing anywhere wants them: no DataModel declares them, no
  logic class reads them, no localization key names them. A
  launcher-versus-ammunition override may be worth having, but it would have to be
  designed in the system first, and a content builder cannot be where it is
  invented.
  
  **Checked before removing, because three were authored.** Dropping an authored
  field turns a note that writes it from a silent loss into an unknown-key error,
  so all six content trees were searched first: `sohl`, `thalorna`, `kethira`,
  `harnensemble`, `harnadventures` and `hm3` write none of the five.
  
  **Verified.** Against sohl 0.8.2's published schema, `undeclared` falls from
  five to zero. The twelve remaining findings are the advisory direction —
  fields a subtype declares that no builder emits, `treatmentDate` among them —
  and are reported rather than fatal.
  
  **Bump**
  
  _Major._ Three of the five were part of the authored frontmatter vocabulary, and
  a note writing one is now an unknown-key error rather than a value silently
  dropped. No content in this organisation writes them, but a consumer outside it
  would have to delete the keys — and would find its documents unchanged, since
  they never reached a saved document in the first place.

### Minor Changes

- d324b5a: Run the emitted-versus-declared field comparison in `content-build lint` (#60).
  
  The comparison shipped in 7.0.0 with nothing calling it, because no system had
  published its field sets yet. `sohl` now does, so this reads the artifact and
  runs both directions.
  
  **Which system, at which version, is already settled.** `stats.systemId` and
  `stats.systemVersion` are derived rather than authored (#48) — a system package
  is its own system, a module takes the one it requires, and the version is the
  `compatibility.verified` it pins. So there is no second piece of configuration
  to disagree with the first about whose schema to check against.
  
  Two places to find it:
  
  - **A system** reads its own `schema.json`, generated from its `src/`.
  - **A module** reads the copy `content-build deps fetch` caches from the archive
    of the version it pins — which is what makes the comparison happen at
    `verified` rather than against whatever the system's `main` holds today.
  
  **The fetch now keeps the schema.** Both fetch paths already unpacked the
  dependency's archive, but only one kept the result: a download unzips into
  `<cache>/package/` and leaves it, while `deps fetch --from` unzips into a
  temporary directory and deletes it. A reader looking in the unpacked tree would
  have found the schema for one and not the other — so it is copied to one known
  place beside the extracted items instead.
  
  **An absent schema is announced, not skipped in silence.** A system before its
  first schema build, and a module pinning a version released before the artifact
  existed, both have nothing to check against. That is not an error — but a check
  that quietly does nothing is indistinguishable from one that passed, and this
  issue exists because a defect went unnoticed for a release. So the run says so:
  
  ```text
  No published schema for sohl@0.8.2, so emitted `system` fields are unchecked.
  A system generates its own; a module gets one from `content-build deps fetch`.
  ```
  
  **Also lands the five fixes the comparison found.** They were pushed after
  #116's merge and so were not part of it: `affliction` and `trauma` emitted
  `isTreated`, `trauma` emitted `isBleeding`, and `projectilegear` emitted
  `impactBase.overrideDice` and `impactBase.overrideModifier` — none of which any
  DataModel declares. Without them this change would have turned `sohl`'s own
  lint red on the defects it was written to find.
  
  **Verified against both shapes.** Against `sohl`, the run reports zero errors
  and twelve advisory warnings, and `lint` passes. Against `sohl-kethira-basic`,
  whose pinned 0.8.2 archive predates the artifact, it announces the skip and
  reports only that repository's pre-existing findings.
  
  **Bump**
  
  _Minor._ New reporting on an existing command, and a fetch that keeps one more
  file. The error direction can fail a build that passed before — but only for a
  package whose dependency publishes a schema, which no released version does yet.
- ee9a9a8: Compare a builder's emitted `system` fields against the receiving DataModel
  (#60) — the comparison half.
  
  Foundry discards an unknown `system` key when a document is constructed, and
  says nothing: the value is absent at load while the build that wrote it reported
  success. Both directions of that mismatch have already happened here, both
  compiled clean, and both were found by set-subtracting compiled documents'
  `system` keys against `defineSchema()` **by hand**.
  
  **The emitted half needs neither compilation nor parsing.** `field-spec.mjs`
  already makes the field list the only statement of the mapping — "the
  declaration is the builder" — so every `system` path a type can emit is
  `field.to`, known statically. Nothing compiles a document to find out.
  
  **The declared half arrives as data, pinned to the declared version.** A system
  publishes its field sets as an artifact and this reads it, the shape the link
  manifest already uses for addresses. Against `compatibility.verified`, never the
  system's `main`: `affiliation.subType` _is_ defined on sohl `main` and simply
  unreleased, while `sohl-kethira-basic` pins `0.8.2` — so a check against `main`
  passes and the field still evaporates for all 21 of its deities.
  
  **`own` and `inherited` are recorded apart, and the two directions read
  different sets.** A subtype's schema spreads its parent's, so `notes`, `docHtml`
  and the rest land on every subtype; they are the system's own runtime concerns
  and no content builder is expected to emit them.
  
  | direction             | read against                                                       | severity |
  | --------------------- | ------------------------------------------------------------------ | -------- |
  | emitted, not declared | `own` ∪ `inherited` — the field must exist somewhere               | error    |
  | declared, not emitted | `own` only — what the subtype adds is what its builder answers for | report   |
  
  Collapsing them would report every inherited field on every type: a wall of
  findings that are all correct and none actionable.
  
  **A false positive the real schema caught before this shipped.** Run against
  sohl's actual `mysticalability`, the _declared, not emitted_ direction reported
  `charges.value` and `charges.max` on a type that populates them correctly — the
  builder writes `charges` as a whole object and never names the leaves beneath
  it. A declared path is now covered when the builder emits any ancestor. The
  first real schema tried produced two false findings, which is exactly the kind
  that teaches people to ignore a report.
  
  **Verified against the real declarations.** With sohl's `mysticalability`
  schema transcribed from source, the comparison reports nothing; with #35's
  `assocMysteryCode` reinstated, it reports exactly that field.
  
  **What this does not do yet.** It does not read an artifact from disk, and
  nothing runs it in a build — those wait on a system actually publishing its
  schemas, which is sohl's half and a separate change. The comparison, the format
  and both regression cases are pinned here so that half has something to satisfy.
  
  **Bump**
  
  _Minor._ New surface — `engine/schema-check.mjs` and its exports — and nothing
  existing changes behaviour. No consumer runs the comparison until an artifact
  exists to run it against.
- 14cd092: Add `package-build schema`, so a system publishes its DataModel field sets from
  here rather than from its own copy of an extractor.
  
  The consuming half of this contract shipped in 7.0.0: `content-build lint`
  subtracts what a package's builders emit from what a document will actually
  receive, because Foundry discards an unknown `system` key at construction and
  says nothing about it. The producing half lived in the first system that needed
  it, which meant the second system to need it would have copied 491 lines — and,
  worse, would have copied a hardcoded `SCHEMA_ARTIFACT_VERSION`, a constant this
  package owns. Two producers stamping a third repository's constant by hand is
  the drift worth removing before it happens rather than after: the version is now
  imported by the producer, not restated.
  
  **Why here and not in each system.** A DataModel's schema is only introspectable
  inside Foundry — `defineSchema()` returns field classes that do not exist in
  Node — so the field sets have to be read out of the source as an AST.
  TypeScript's parser reads plain JavaScript too, and this package already pins
  that compiler for `coverage.mjs`. Putting the reader here means a
  JavaScript-only system does not acquire a TypeScript pin merely to describe its
  own data models.
  
  **Declared, because the two layouts in use disagree.**
  
  ```yaml
  packageBuild:
    schema:
      Item: { from: module/data/item-models.js, registry: itemModels }
      Actor: { from: module/data/actor-models.js, registry: actorModels }
  ```
  
  One system keeps both registries in a single configuration module; the other
  keeps one per file. Neither layout is more correct, and a convention guessing
  between them would fail by reading _nothing_ rather than by complaining — which
  is the worst failure available here, since an empty schema passes every check.
  A registry that maps nothing is refused for the same reason.
  
  **Four spellings of inheritance, all followed.** `...Super.defineSchema()`,
  `...super.defineSchema()`, `Object.assign(super.defineSchema(), {…})`, and a
  subclass with no `defineSchema()` at all. The last is a real and complete
  declaration — `class MiscGearModel extends GearModel {}` — and reading it as
  "declares nothing" would make every field of a whole subtype look undeclared.
  `SchemaField` nesting is recorded as dotted paths whether written bare or as
  `fields.SchemaField`, since both spellings are in use.
  
  **A schema with nothing to compare against now says so.** The emitted side of
  the check is the `fields:` of `itemBuilders`, so a package whose compendium
  content is committed JSON rather than built from field declarations has an empty
  one — and every field the system declares would have been reported as unemitted.
  That is hundreds of findings whose only content is that the package does not
  build documents that way, which is not news and not a defect. It is announced
  once instead, for the same reason the absent-schema case is: a check that quietly
  does nothing reads exactly like one that passed. The moment a builder declares
  `fields:`, the comparison starts running on its own.
  
  **Bump**
  
  _Minor._ A new command, a new optional configuration key, and a `lint` that
  reports strictly less than before.

## 7.0.0

### Major Changes

- a136429: Separate declaring a system from requiring one, and stamp `_stats` per pack
  (#48).
  
  A module shipping content for two systems could not say so. The only place to
  state a system version was `relationships.systems`, and that list is a
  **restriction**: Foundry's `supportsSystem` drops a package from any world whose
  system it does not name. So the two needs were in direct conflict — name your
  systems and become unloadable elsewhere, or stay loadable and stamp nothing.
  
  **`harn-ensemble` is the case, and it is live.** It declares an `actors-hm3`
  pack and an `actors-sohl` pack, and resolves to:
  
  ```json
  { "statsSystemId": null, "statsSystemVersion": null }
  ```
  
  Nothing stamped, on content that was certainly built against `hm3 1.6.3` and
  `sohl 0.8.2`. It takes that path deliberately, because declaring the two systems
  would hide the module from every other world — including the ones that want only
  its system-neutral journals pack.
  
  **The split.**
  
  |                   | describes                                    | gates                       |
  | ----------------- | -------------------------------------------- | --------------------------- |
  | `systems:`        | which systems this package can stamp against | **nothing**                 |
  | `requiresSystem:` | —                                            | where the package will load |
  
  Naming a system under `systems:` restricts nothing. `requiresSystem` is separate
  and optional, and emits the `relationships.systems` entry Foundry reads —
  _reusing_ the declaration rather than restating it, because
  `stats.systemVersion` sat at `0.6.0` for four releases when a transcription was
  free to disagree with what it copied.
  
  ```yaml
  systems:
    hm3: { compatibility: { minimum: "1.6.3", verified: "1.6.3" } }
    sohl: { compatibility: { minimum: "0.8.2", verified: "0.8.2" } }
  requiresSystem: null # optional; omitted, the package loads anywhere
  ```
  
  **A pack's `system:` now selects what stamps its documents.** `_stats` was one
  memoised block for the whole package, so every document in every pack was
  stamped identically. It is per pack now: `statsForPack()` resolves the pack's
  declared system through `systems:`, and `BasePackCompiler` exposes it as
  `this.stats`, memoised per instance — one pass, one pack, one system.
  
  **`systemId` travels with `systemVersion`.** They are one decision, so where one
  is omitted both are. Stamping a per-pack version against a package-wide id would
  emit `systemId: sohl, systemVersion: 1.6.3` on HM3 documents — a plausible lie,
  which is worse than the missing value #43 fixed, because nothing about it looks
  wrong.
  
  **A name that resolves to nothing is an error.** A pack's `system:` must name a
  declared system; `requiresSystem` must too; and with a gate set, a pack naming a
  _different_ system is refused outright — Foundry would hide the whole package
  from any world that pack could have appeared in, so it would ship and be
  unreachable.
  
  **Nothing that ships today moves.** All six consumers were resolved before and
  after; none declares a `systems:` block yet, so every pack still falls through to
  the package-wide block it used before:
  
  | package              | `systems:` | `requiresSystem` | stamps         | packs unchanged |
  | -------------------- | ---------: | ---------------- | -------------- | --------------- |
  | `sohl`               |          0 | —                | `sohl / 0.8.2` | yes             |
  | `sohl-thalorna`      |          0 | —                | `sohl / 0.8.2` | yes             |
  | `sohl-kethira-basic` |          0 | —                | `sohl / 0.8.2` | yes             |
  | `harn-ensemble`      |          0 | —                | `— / —`        | yes             |
  | `harn-adventures`    |          0 | —                | `— / —`        | yes             |
  | `hm3`                |          0 | —                | `hm3 / 1.6.3`  | yes             |
  
  **`stats.systemId` and `stats.systemVersion` are refused outright.** Authoring a
  derived value is an error rather than an override, which is the rule this
  configuration already applies elsewhere — and the reason is the same one that let
  `stats.systemVersion` sit at `0.6.0` for four releases: a transcribed copy is
  free to drift from what it copied, and nothing reads a stamped `_stats` until
  something migrates on it. The refusal names the key, its line, and what supplies
  it now.
  
  The value still has to reach the validator from the loader, which is the half
  that may read the adjacent `package.json`. It travels under a **symbol**, so the
  channel is not a second, forgeable spelling of the key just refused: a symbol
  cannot be written in YAML and does not appear in `Object.keys`.
  
  **`relationships.systems` keeps working, and still answers.** It carries
  `itemCatalog` — a separate concern this split does not replace — so a repository
  using it would otherwise have to restate its compatibility under `systems:`
  purely to keep stamping, which is the duplication the change exists to remove. A
  lone relationship is a declaration as much as a gate, so it derives `systemId`
  too. Several have no single answer and get none.
  
  **Every consumer was migrated in the same change.** One line each:
  
  ```diff
   stats:
  -    systemId: sohl
       lastModifiedBy: sohlbuilder00000
  ```
  
  `sohl` and `hm3` are systems and are their own system by construction;
  `sohl-thalorna` and `sohl-kethira-basic` derive it from the single system
  relationship they already declare; `harn-ensemble` and `harn-adventures` declared
  none and were already clean.
  
  **Bump**
  
  _Major._ `stats.systemId` and `stats.systemVersion` were accepted and are now
  refused, so a configuration that resolved before can fail — which is the
  definition this repository uses. Every HeroicLands consumer is migrated in
  lockstep and verified to stamp exactly what it stamped before, but a consumer
  outside that set must delete the two keys.
  
  Part of #57, the third of its three keys that both describe and gate. #56 is
  done, #49 shipped in 6.2.0, and this is #48.

### Minor Changes

- db40b24: Address another package's landing without naming a host (#87).
  
  A link from one package's page to another package's landing had no form but a
  hardcoded absolute URL, and the homepage link check (#54) exempted one — a
  finding whose fix does not exist is noise. `sohl-kethira-basic`'s homepage writes
  `https://www.heroiclands.org/sohl/` twice.
  
  **The premise the exemption rested on is true, and does not lead where it looked
  like it led.** A landing is in no link manifest: it compiles to no document and
  is entered in no index. The reading that follows is that nothing can resolve it.
  But a landing's address is not a _note's_ address — it is the **package's**, and
  `PACKAGE_BASE` has recorded where each package is served all along. Consulting it
  walks no tree, reads no manifest and builds no index, which is exactly why the
  mechanism survives the fence: `kethira` and `harnadventures` publish a homepage
  and nothing else, and that mode never walks a content tree.
  
  **So the authored form is the absolute URL with the host struck off.** `/sohl/`
  in a body, or `href: /sohl/` in a card. Both were already accepted here — nothing
  had ever named one as the form to use, which is the whole of what was missing.
  
  | Field   | Cross-package landing | Why                                       |
  | ------- | --------------------- | ----------------------------------------- |
  | body    | `[SoHL](/sohl/)`      | emitted verbatim, resolved by the browser |
  | `href:` | `/sohl/`              | "already resolved, used verbatim"         |
  | `url:`  | **not expressible**   | package-relative by construction          |
  
  `url:` cannot leave its own package, so a `url:` naming another package's landing
  is now reported with the field as the fix rather than a path — previously it was
  told to "write `/`", which is nonsense arrived at by taking the path after the
  prefix when there is nothing after the prefix.
  
  **The base comes from the roster, not from the prefix.** The finding names
  `PACKAGE_BASE[pkg]`, so a package the roster relocates (`/setting/thalorna/`) is
  addressed where it actually is. That is the property the manifest enforces
  everywhere else — the address published is the address emitted — reaching these
  links for the first time.
  
  **Roster for landings only.** Widening the package set the other rules read would
  have them offer manifest-based advice about packages no manifest is vendored for.
  An in-site path naming no known package is still left alone: several surfaces a
  landing routes to are built by other tools, and this build does not hold the set
  of published pages.
  
  **Measured across every homepage authored today.** All five were run before and
  after, each under its own `package-build.config.yaml`:
  
  | Package                   | Before | After |                         |
  | ------------------------- | ------ | ----- | ----------------------- |
  | `sohl-kethira-basic`      | 0      | **2** | the two the issue names |
  | `sohl-thalorna`           | 0      | 0     |                         |
  | `harn-ensemble`           | 0      | 0     |                         |
  | `harn-adventures`         | 0      | 0     |                         |
  | `HarnMaster-3-FoundryVTT` | 0      | 0     |                         |
  
  Kethira vendors no manifest at all — it is homepage-only — so it is also the
  proof that the roster reaches where an index does not. Applying the fix the
  finding names takes it back to 0.
  
  **Sequencing, stated because it decides the bump.** These are hard errors:
  `severity: "error"`, counted into `failures`, `exitCode 1`. By this repository's
  own rule — a new hard error is breaking only if it fails a previously-passing
  consumer — this is minor **only once kethira's two lines are converted**, and
  major if it ships before them. The conversion does not wait on this release:
  `/sohl/` already passes under the current published version, verified, so it can
  land in `sohl-kethira-basic` immediately and independently. It must land first.
  
  **Bump**
  
  _Minor, not patch, and not major._ Not patch: a check that previously passed a
  page can now fail it. Not major, on the condition above — with kethira converted,
  every homepage authored today passes before and after, and no export, option or
  emitted document changes shape.
- 35bde43: Locate a configuration error in the file it was written in (#95).
  
  Every check across `content-config.mjs` and `config.mjs` — 81 of them — reports
  through one `fail()`, which named the offending key's **dotted path** and
  nothing else. That is a good description and a bad locator: nothing in the line
  is a path an editor can open or a CI annotator can resolve, in a file that runs
  to 400 lines with fourteen sibling entries under `sections:` alone, several of
  them flow-mapped onto one line.
  
  The path now rides on the error as a `field`, and the loader that read the file
  resolves it — through `positionOfYamlPath`, the same locator `manifest`'s
  `packFolders` findings already use — so all 81 come out in the
  `file:line:column: severity: message` form every other finding uses, path first:
  
  ```text
  package-build.config.yaml:382:64: error: package-build config: `site.sections.being.descrption` is not a recognized option (expected one of: title, banner, description).
  ```
  
  **Located at the boundary, not at the check.** `content-config.mjs` is the leaf
  an `.mjs` configuration imports and performs no I/O, so it attaches the path and
  `configFromData` — which knows the file — formats it. `config.mjs`'s pure
  `resolvePackageBuildConfig` is unchanged for the same reason;
  `loadPackageBuildConfig` is where its findings are located.
  
  **Positions are dropped, never guessed.** A required key the file never declared
  has no node of its own, so the position names the **mapping it belongs in**, one
  level up and no further — that entry is a real node and the one the reader must
  edit. A missing _top-level_ key has nothing above it but the document, and an
  `.mjs` configuration has no YAML to resolve a path against at all (parsing
  JavaScript as YAML would resolve some paths to lines that mean nothing). Both
  report `package-build.config.yaml: error: …` — the file, without a line.
  
  Both command lines print a located failure unprefixed, since `package-build: `
  and `loglevel`'s `[timestamp] [ERROR]:` occupy exactly the position a parser
  reads the path from.
  
  **Additive.** A valid configuration resolves exactly as before; only the text of
  a rejection changes, and it keeps the body it had. `positionOfYamlPath` gains an
  optional `{ key: true }` — report where a key is _declared_ rather than where
  its value sits, which is what a message naming a field wants — and
  `engine/diagnostics` gains `yamlKeyPath`, the one translation between a dotted
  path and a YAML key path.
- b7ad450: Compile actors without an Item pack of this package's own (#49).
  
  The actors pass threw unless the package declared at least one pack of type
  `Item`. An Item pack is system-bound by construction — Foundry requires `system`
  on Item packs and on few others — so the guard asked a deliberately
  system-agnostic module to declare the very thing it exists not to depend on.
  
  **This is not hypothetical, and it is not a future case.** `harn-ensemble`
  declares two Actor packs and no Item pack at all in its
  `package-build.config.yaml` today. Run against that configuration, the compiler
  does not start:
  
  ```text
  packs declared   : actors-hm3(Actor), actors-sohl(Actor)
  itemPackJsonDirs : []
  Actors           : THREW — Actors compiler requires `itemsSourceDirs` …
  ```
  
  Its 2,512 beings resolve their embedded items — `skill:awar`, `attribute:str`,
  `weapongear:…` — against the `sohl` and `hm3` catalogues through
  `foreignSourceDirs`. The optional mechanism is the one that matters there; the
  mandatory one had nothing to contribute.
  
  **The guard did not test what it claimed.** It counted _declared directories_,
  not resolvable items. An Item pack containing no documents satisfied it, while a
  being naming an item nothing defines still failed later — so it neither
  prevented the failure it named nor reported it where it happened. And its
  remedy, "declare at least one pack of type `Item`", is the opposite of the fix
  for a system-agnostic package.
  
  **The condition actually cared about was already checked, at the site of the
  mistake.** `resolveEmbedded` reports each unresolved `(type, shortcode)` by
  name, with the being as context, and counts it — and those counts aggregate into
  `totalErrors`, so a package genuinely missing an item still fails the build:
  
  ```text
  Bandit: no predefined item for "skill:awar"
  ```
  
  That is the same line #43 and the frontmatter-lint work drew: a structural
  precondition that is cheap to state is not the condition you care about, and
  reporting where the mistake is beats refusing to start.
  
  **Nothing tightens.** `itemsSourceDirs` defaults to `[]` and is otherwise
  unchanged; `foreignSourceDirs` is untouched; `itemPackJsonDirs` already returned
  an empty list for a repository with no Item packs, and only the constructor
  rejected it. A package that declares Item packs behaves exactly as before — the
  1,647 existing tests pass unchanged, with four added for the empty case and for
  the point-of-use error that replaces the guard.
  
  **Bump**
  
  _Minor, not patch._ No consumer that compiled before fails now — the change only
  removes a refusal — but a configuration that was rejected is now supported, which
  is new surface rather than a repair to existing surface. Not major for the same
  reason: nothing that was accepted stops being accepted.
  
  Part of #57, which is the same defect in three places: a key that both describes
  and gates, so the legitimate case cannot be expressed. Here the gate is removed
  and the description — which Item packs this package ships — is left saying only
  that.

### Patch Changes

- 8aab711: Bump `glob` from 11.1.0 to 13.0.6.
  
  **Both majors are changes to glob's command-line program, not its library.**
  
  - **12** removed the unsafe `--shell` option, keeping it only on shells where it
    can be implemented safely (the remediation for GHSA-5j98-mcp5-4vw2, whose
    mitigation 11.1 had introduced).
  - **13** moved the CLI out to a separate `glob-bin` package.
  
  This repository never invokes that program. The single use of the library is
  `globSync(patterns, { cwd, absolute: true })` in `readMatching`
  (`bin/package-build.mjs`), which is untouched across both majors — no workflow,
  hook, or script calls `glob` from a shell, so the removed binary is not a
  dependency this package had.
  
  **Verified rather than assumed.** `globSync` was exercised under 13.0.6 with the
  options `readMatching` actually passes, returning the same absolute paths; the
  repository's 1,642 tests pass unchanged.
  
  **Bump**
  
  _Patch, not minor._ Nothing in this package's surface moves, and the majors are
  the library's own. Worth noting for a consumer only in one case: a repository
  that installed `glob` transitively through this package and relied on
  `node_modules/.bin/glob` being present must now depend on `glob-bin` directly.
  That was never a supported edge of this package, and no HeroicLands repository
  does it.
- 8e0778e: Bump `markdown-it` from 14.3.0 to 15.0.0.
  
  This package's entire use of the library is `markdownit({ html: true })` and
  `md.render(body)`, at three call sites — `engine/helpers.mjs`,
  `engine/journals.mjs` and `sohl/actors.mjs`. Nothing overrides a renderer rule,
  installs a plugin, or reaches into the parser.
  
  **Every breaking change in 15.0.0 lands outside that surface.**
  
  | Breaking change                                                        | Why it does not reach here                                                      |
  | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
  | `linkify-it` → v6: no fuzzy links, no auth check, CJK link termination | `linkify` defaults to `false` and is never enabled, so the linkifier never runs |
  | Package-internal subpath exports (`markdown-it/lib/*`) removed         | Only the package root is imported                                               |
  | `validateLink`/`normalizeLink`/`normalizeLinkText` moved to prototype  | None is read, assigned, or overridden                                           |
  | `StateBlock#ddIndent` removed                                          | No plugin is installed, `markdown-it-deflist` included                          |
  | Root now resolves to prebuilt `dist/` rather than raw sources          | Import is by package name; the resolved path was never depended on              |
  
  **Verified rather than assumed.** The same corpus was rendered through 14.3.0
  and 15.0.0 and diffed byte-for-byte, covering exactly the constructs the release
  touched — bare URLs, autolinks, email-shaped text, reference links and their
  definitions, CJK adjacent to a URL, hard line breaks, raw HTML, tables, nested
  lists, and both fenced and indented code. Output is identical. The repository's
  1,642 tests pass unchanged.
  
  **Bump**
  
  _Patch, not minor._ No export, option, or emitted document changes shape, and no
  behaviour a consumer can observe moves. The version is a major on the library's
  own surface, none of which this package presents onward.
- 6318722: Add `.github/dependabot.yml`. This repository had none, so nothing proposed a
  dependency update — not npm, not GitHub Actions.
  
  That matters more here than in a consumer: this is the toolchain every other
  HeroicLands package builds with, and it is published to npm, so its dependency
  tree reaches every consumer's build and everyone who installs it. The
  consuming repositories are already covered; this producer was the one link in
  the chain nothing watched.
  
  `@foundryvtt/foundryvtt-cli` and `classic-level` are each an ungrouped
  single-package entry, ordered ahead of the housekeeping catch-all, for every
  update type including minor and patch. Both sit directly on the compendium
  pack pipeline, and a version bump that silently changes how a pack compiles is
  exactly the failure this repository's byte-level output comparisons exist to
  catch — grouping either into a housekeeping pull request would hide which
  dependency caused a regression.
  
  No `ignore` entries: nothing here has a known-bad range to record.
  `typescript` is a direct dependency, but `build.yml`'s "Declaration emit" step
  already gates a breaking bump on every pull request.
  
  Closes #100.
- cd32ea1: Render `[[target|]]` as the target's name on the web, as the packs already do
  (#113).
  
  A wikilink with an explicit but empty label produced an **empty anchor** —
  `[](/rules/sohl-shock/)`, a link with no clickable text — silently, through
  every site build:
  
  ```text
  [[doc-shock]]             => [Shock](/rules/sohl-shock/)
  [[doc-shock|]]            => [](/rules/sohl-shock/)      ← before
  [[doc-shock|]]            => [Shock](/rules/sohl-shock/) ← after
  [[#sec|]]                 => [](#sec)                    ← before
  ```
  
  **The two resolvers had drawn the same line in two places, differently.**
  `parseWikilink` distinguishes "no label" from "empty label" deliberately, and
  its docstring says so — _"`null` and `""` differ: an author may write
  `[[x|]]`"_. The packs resolver honoured that by testing falsiness. The web
  resolver used `??`, which falls through on `null` only, so `""` survived to the
  output at three sites: the same-page anchor, the resolved link, and the
  unresolved link.
  
  That is the third instance of exactly the drift `wikilink-syntax.mjs` was
  created to stop — its module docstring opens on the two copies of the link
  parser having already diverged. The parse was centralised; the _interpretation
  of the parsed parts_ was not, and it drifted in the one case the docstring
  names.
  
  **So the reading is stated once.** `authoredLabel()` joins the syntax module and
  both resolvers consult it, rather than each deciding what an empty label means.
  `labelled` is untouched and still separates `[[x]]` from `[[x|]]`, which is what
  #1409 actually depends on — an unlabelled `[[Shock State]]` still shows the
  author's own prose rather than the canonical name.
  
  **Why it is worth a release rather than waiting.** `[[x|]]` becomes load-bearing
  under the four-segment address grammar (#59): the pipe is what distinguishes an
  address lookup from an alias lookup, so `[[target|]]` is the canonical way to
  write an address that displays its target's name — and the planned migration
  rewrites every authored address link into that form. Converting the corpus into
  a form that renders an empty anchor would be a corpus-wide regression, so this
  has to land first.
  
  **Bump**
  
  _Patch._ A defect fix with no new surface. `authoredLabel` is exported because
  both resolvers import it, not as a feature for consumers; no option, address, or
  emitted document changes shape, and no link that renders correctly today renders
  differently after.
- bc2c5c8: Bump `@types/node` in the lockfile for development tooling maintenance.
- 1a4d882: Hold `typescript` at major 6 in Dependabot, because TypeScript 7 removes the
  compiler API `coverage.mjs` parses with.
  
  Dependabot proposed 6.0.3 → 7.0.2 (#105). It cannot be taken.
  
  **TypeScript 7 is the native port, and its npm package no longer ships the
  JavaScript compiler API.** The `"."` export resolves to `lib/version.cjs`, whose
  entire surface is `version` and `versionMajorMinor`.
  
  `coverage.mjs` uses that API as a _parser_, not as a compiler: it reads
  localization keys out of a consumer's `src/**/*.{ts,mjs}` by walking a real AST,
  deliberately down one path so JavaScript and TypeScript cannot drift. Under 7.0.2
  the AST **vocabulary** survives behind `typescript/unstable/ast` — `ScriptTarget`
  and every `isX` guard the scan uses — but the three things that actually drive it
  exist nowhere in the JS surface:
  
  | Needed by `coverage.mjs`                                      | In 7.0.2                                   |
  | ------------------------------------------------------------- | ------------------------------------------ |
  | `createSourceFile`                                            | **missing** — only a factory of that name¹ |
  | `forEachChild`                                                | **missing**                                |
  | `flattenDiagnosticMessageText`                                | **missing**                                |
  | `ScriptTarget`, `isStringLiteral`, `isPropertyDeclaration`, … | present, behind `unstable/ast`             |
  
  ¹ 7's `createSourceFile` assembles a SourceFile from statements already parsed.
  It is not a parser.
  
  **The gate this file predicted would catch it did not.** The previous comment in
  `dependabot.yml` recorded no ignore entry on the reasoning that `build.yml`'s
  "Declaration emit" step already guards a breaking `typescript` bump. That step
  passes clean under 7.0.2 — `tsc` still emits every `.d.mts`. What failed was
  `npm test`: 11 failures in `tests/coverage.test.ts`, all
  `TypeError: Cannot read properties of undefined (reading 'Latest')`. A dependency
  can be load-bearing in two unrelated ways at once, and the file named only one of
  them. That correction is now written where the wrong prediction was.
  
  **Why an ignore rather than a migration.** Parsing in 7 lives in the Go binary,
  reachable only through `unstable/sync`'s Project/Program API. Adopting it would
  put a subprocess and a virtual filesystem inside a module whose stated contract
  is "everything here is pure — source text in, references or findings out", in
  exchange for an API whose own export path says `unstable`. Acorn is not a
  substitute either: the default scan glob is `src/**/*.{ts,mjs}`, and the largest
  consumer's sources are TypeScript.
  
  That migration is worth doing when the API stabilises. It is not a dependency
  bump, and it should not arrive as one.
  
  **Scope of the hold.** Majors only — minor and patch releases within 6 still
  arrive on the weekly schedule. The entry names the two conditions that lift it:
  a stable in-process parse entry point, or a `coverage.mjs` that no longer needs
  one.
  
  **Bump**
  
  _Patch._ Nothing shipped changes. `.github/dependabot.yml` is this repository's
  own automation and sits outside `files`; the `typescript` range in
  `package.json` is untouched, because `^6.0.3` already excludes 7 — the entry
  stops the pull request being reopened, it does not change what resolves.
- f3167c3: Read the changesets action's `pr-number` output, so the step that marks the
  Version Packages pull request stops being dead code (#84).
  
  `release.yml` pins `changesets/action@v2` but read v1's `pullRequestNumber`. An
  unset output evaluates to the empty string rather than erroring, so the guard was
  `'' != ''` — always false. The step has never run once.
  
  **The failure was silent by construction, which is why it survived three
  releases.** A misspelled output does not fail a workflow; it disappears. `v3.4.0`,
  `v4.0.0` and `v5.0.0` were all cut with this step skipped, and every run reported
  green.
  
  **Only one of the three names actually moved.** Checked against v2's own
  `action.yml` rather than against the assumption that v2 kebab-cased everything:
  
  | v1                  | v2                   | Used here                             |
  | ------------------- | -------------------- | ------------------------------------- |
  | `pullRequestNumber` | `pr-number`          | yes — the two lines this change fixes |
  | `publishedPackages` | `published-packages` | no                                    |
  | `hasChangesets`     | `has-changesets`     | no                                    |
  | `published`         | `published`          | yes — **unchanged**, and left alone   |
  
  `published` is the one name v2 kept. A blanket kebab-case sweep of this file —
  the obvious reading of "rename the v1 outputs" — would have broken the one step
  that was working.
  
  **Bracket notation, not `outputs.pr-number`.** A hyphen is the subtraction
  operator in an Actions expression, so the dotted form parses as
  `outputs.pr - number`: a second silent-ish defect sitting directly behind the
  first. `steps.changesets.outputs['pr-number']` is the form that means what it
  reads as.
  
  **What this repairs.** The Version Packages pull request is opened by
  `GITHUB_TOKEN`, and GitHub deliberately starts no workflow runs from that token,
  so the required `Changeset declared` context never reports on it. This step
  exists to post that status. With it inert, every Version Packages pull request
  has needed the check waived or force-merged by hand.
  
  **Not yet demonstrated running, and stated rather than glossed.** The acceptance
  criterion asks for a run where the step is not `skipped`, and that can only
  happen on `main`, on the next release that opens a Version Packages pull request
  — this change cannot produce one from a branch. The expression is verified by
  parsing the workflow and by v2's manifest; the live proof arrives with the next
  bump.
  
  **Sibling repositories are fixed individually, not swept from here.** The same
  defect is open on `harn-ensemble` (#13) and `HarnMaster-3-FoundryVTT` (#427),
  where it is more severe — there the misspelling gates the release itself, and no
  release is ever cut. Each repository owns its own copy of `release.yml`; this one
  is not a reusable workflow. Turning it into one is a real improvement and a
  separate change, and folding it into a two-line fix would put a shared release
  pipeline into production on the back of a typo correction.
  
  **Bump**
  
  _Patch, not minor._ Nothing this package exports, emits, or documents for a
  consumer changes. The file is this repository's own release plumbing, and it is
  not shipped: `.github` is outside `files`.
- 2bdc792: Make `lint:markdown` pass, and run it in CI (#92).
  
  This repository provides `content-build markdown` and was the one repository that
  never ran it. The script existed, failed, and was executed by nothing — no
  aggregate `lint` script, and no workflow naming it.
  
  **The finding count in the issue is wrong, and the correction changes the
  decision.** 117 is what `npx markdownlint-cli2 CHANGELOG-content-build.md`
  reports — markdownlint's _default_ rule set, which this toolchain deliberately
  turns off (`default: false`, then each rule enabled by name). Under the rules the
  repository actually uses, `npm run lint:markdown` reports **three**: two
  `MD001` heading skips and one `MD034` bare URL. The issue's "fix it — 117
  mechanical findings" and "exclude it — 117 is too many to fix" were both
  arguments about a number that was never the repository's.
  
  **Excluded anyway, and not because three is still too many.**
  `CHANGELOG-content-build.md` is the published changelog of
  `@heroiclands/content-build` — a **deprecated repository**, absorbed into this
  one at 3.0.0 (#32). It is frozen, not merely generated: exactly one commit has
  ever touched it, nothing regenerates it, and it ships only because `files` lists
  it. Its three findings are facts about what content-build published. Rewriting
  them would edit a historical record to satisfy a rule about prose nobody will
  write again, and would put a style-only commit in the blame of a file whose whole
  value is being what was published. It is the same class as `CHANGELOG.md`, which
  the shared default already ignores for the weaker reason that the next release
  rewrites it.
  
  **Declared locally, so no consumer moves.** The exclusion is a new
  `.markdownlint-cli2.jsonc` in this repository, not an entry added to the shared
  `MARKDOWN_IGNORES`. One repository's retired filename does not belong in
  configuration six repositories consume, and the shared rule set is unchanged for
  all of them.
  
  **What that file had to get right, and what it documents.** `content-build
  markdown` passes the shared rules as markdownlint-cli2's `optionsDefault`, and a
  consumer file merges over them **key by key, each key wholesale**:
  
  | Declared locally | Effect on the shared default                                          |
  | ---------------- | --------------------------------------------------------------------- |
  | only `ignores`   | rule set survives intact — `default: false` and every per-rule option |
  | `ignores`        | **replaces** `MARKDOWN_IGNORES`; it does not extend it                |
  
  So the local file restates `CHANGELOG.md`. Verified rather than assumed — with
  that entry dropped, `lint:markdown` reports ten findings in `CHANGELOG.md`; with
  a probe file present, `MD049` still fires with its shared `underscore` option
  while `MD013` stays silent, which is what proves the rule set was not replaced.
  
  `engine/prose-lint.mjs` said a consumer config "replaces it", which is the
  reading that would send the next person to add the ignore to the shared default
  or to a full config copy. Its docstring now states the key-by-key rule and the
  `ignores` trap by name.
  
  **Wired as a separate CI step, not folded into the chain.** `npm run lint` is
  added for running both checks locally in one command, but `build.yml` gets a
  `Markdown` step of its own beside `Formatting`. The aggregate chains with `&&`,
  so a formatting failure would short-circuit it and hide every markdown finding
  behind it; as two steps the failing one is named in the checks UI.
  `lint:markdown:fix` is added too — the issue referred to it, and it did not exist.
  
  **The exclusion cannot rot silently.** If a future markdownlint-cli2 bump changes
  those merge semantics, the restated `CHANGELOG.md` entry stops applying and its
  ten findings reappear — in the CI step this change adds. The guard is checked by
  the thing it guards.
  
  **Bump**
  
  _Patch._ Nothing a consumer imports, calls, or configures changes behaviour. The
  one shipped file touched is a docstring in `engine/prose-lint.mjs`, which reaches
  consumers through the emitted declarations; everything else — the workflow, the
  local lint config, the scripts — is this repository's own plumbing and is outside
  `files`.

## 6.1.0

### Minor Changes

- dc424d7: **`content-build addresses diff` reports every published address a build has
  stopped publishing, and tells a rename from a removal** (#66).
  
  A package's `(type, shortcode)` addresses are a published interface — every
  satellite declaring `itemCatalog: true` assembles its beings out of them — but
  nothing compared one release's addresses against the next, so renaming a
  shortcode cost nothing and produced no signal. The check that got made instead
  was a repository-local grep, which cannot see the other repositories and reports
  the reassuring answer. `sohl` renamed `weapongear:Tabri` to `weapongear:Taburi`
  two days after the `v0.8.2` tag both satellites pin, stating that nothing
  referenced the old value; five lookups across two repositories do, and they fail
  the moment either pin moves.
  
  ```bash
  gh release download v0.8.2 -p system.zip -D build/baseline
  npx content-build addresses diff --from build/baseline/system.zip
  ```
  
  Run against `sohl` today that reports 20 findings — 8 renames and 12
  withdrawals — including the `Tabri` one, at the line of the note that made it:
  
  ```text
  assets/content/Weapons/Melee/Taburi.md:12:1: warning: since sohl@0.8.2, weapongear:Tabri is no longer published; the same document (s5D6QJbw7ZbETxdN) is now published as weapongear:Taburi. Every package that resolves weapongear:Tabri breaks when it moves past sohl@0.8.2
  ```
  
  **A rename is told from a removal by the document id, which is an identity match
  rather than an inference.** A note authors its `_id` in frontmatter and it is not
  derived from the shortcode, so it survives a rename. Where the id is published
  under no address at all, the finding says only that — _withdrawn_, naming no
  successor. A split, a deletion and a merge are indistinguishable at that point,
  and a "did you mean" guessed from string similarity would send the reader to the
  wrong fix.
  
  Both findings are warnings and neither fails a build: retiring content is
  legitimate, and so is renaming — the shortcode charset rule forces some. What a
  rename must not do is happen in silence. `--strict` reports both as errors and
  exits non-zero, for a release workflow that wants a gate.
  
  Additive: nothing runs unless the command is invoked, and no existing behaviour
  changed.
- f28f653: A section can now describe itself: `site.sections` and `site.readmeSections`
  take a `description`, and it reaches the generated `_index.md` (#91).
  
  A generated section landing is the only place a section can speak — a content
  package authors no `_index.md` for `weapongear` or `affliction`, so the file the
  theme reads is the one this build writes. Its vocabulary was two keys, and
  `partials/hero-banner.html` has always rendered `description` as the hero
  standfirst, so every generated landing rendered a heading with no standfirst and
  could not be given one by any consumer, at any level.
  
  **The pair was the defect, not a passthrough.** The vocabulary lived in two
  places that had to be kept in step by hand: the schema that admits a key, and
  the two writers that each transcribed `title` and `banner` by name. A key added
  to the schema alone validated cleanly and then reached no page. So the writers
  stop naming keys and emit what the section resolved to, `title` first, and the
  schema is now the single place a section's vocabulary is decided.
  
  **The bound stays.** An unrecognised key under a section is refused at config
  load, by name, exactly as before — `site.sections.affliction.descrption is not a
  recognized option (expected one of: title, banner, description)`. Passing
  sections through unvalidated the way `site.landing` is was weighed and refused:
  `landing` is written once, for the mount, in one landing template's vocabulary,
  where a section entry is written fourteen to twenty times per build against a
  contract every package shares. Unbounded, a mistyped `descrption:` would publish
  into front matter, be read by nobody, and say nothing to anyone — which is the
  failure this issue was filed about, one step downstream where no build can see
  it.
  
  Additive. `description` is optional and no consuming package declares one — none
  could, since the loader has always refused it — so every generated landing is
  byte-identical, verified across all six consuming packages.
- 43a9de4: Refuse `name`, `shortcode` and `id` on a `type: homepage` note (#53).
  
  A note's URL derives from `name.full` and its identity from `(type, shortcode)`.
  The homepage is the one page for which neither holds — it publishes at
  `/<package>/`, fixed by the package id — so an author fluent in the conventions
  writes them there expecting exactly what they do everywhere else, and gets none
  of it. Until now `content-build lint` ignored all three: a homepage carrying
  `shortcode`, `id` and `name.full` passed at exit 0.
  
  **They were never inert, which is why ignoring them was the wrong answer.** A
  `shortcode` puts the note in the address index and in the `dataview` link
  universe, so `[[homepage-<shortcode>]]` resolves _green_ — to `homepage/<slug>/`,
  an address derived from `name.full` and published by nothing, because a homepage
  is written to `_index.md` at the package root. A build that reports a live link
  to a 404 is worse than one that says nothing.
  
  **The inflated address tally is the same defect, not a second one.** The same
  note was counted as an address it does not publish, so the lint and the link
  manifest disagreed about what the package ships: SoHL's tree reports
  `1607 address(es) across 1607 note(s)` with a `shortcode` on its landing and
  `1606 address(es) across 1607 note(s)` without one. The tally is only ever
  printed on a clean run, so refusing the field is what makes the count honest —
  `lintContentTree` needed no change, and got none.
  
  **A named class, not an allow-list, and that boundary is the decision.** An
  unknown top-level key is deliberately still accepted. A homepage's frontmatter is
  emitted into the published page, so an unrecognised key is a Hugo or theme
  parameter this build has never heard of and has no standing to reject, and a
  closed list would make every new theme parameter wait on a package-build release.
  What is refused is the class that makes a false claim about _where this page is_.
  `aliases` is not in it either — it is already dropped from every emitted page, so
  authoring one here is the same no-op it is anywhere else. This departs from the
  issue's third acceptance criterion, deliberately: over-strictness here breaks
  authoring on a page whose whole frontmatter is pass-through.
  
  **Where it fires: `content-build lint` only.** This is a frontmatter-schema rule,
  and `content-build site` runs none of them; wiring one type's field rule in there
  would have the site build refuse `shortcode` on a homepage while accepting
  `weight: heavy` on a weapon. The gap that leaves is `HarnMaster-3-FoundryVTT`,
  which runs no `content-build lint` at all and so receives no frontmatter finding
  of any kind — a missing script in that repository rather than a rule to duplicate
  one at a time.
  
  Each finding is located at the offending key and says what the field would have
  decided:
  
  ```text
  assets/content/homepage.md:26:1: error: `shortcode` decides nothing on a `type: homepage` note: this page's address is the package's own, `/<package>/`, fixed by the package id. It is not ignored either — it puts the note in the address index, so `[[homepage-<shortcode>]]` resolves to a page the site build never writes. Delete it
  ```
  
  **Minor rather than major, measured rather than assumed.** A new hard error is
  breaking only if it fails a previously-passing consumer. All six HeroicLands
  content packages were linted at their default branch, before and after — `sohl`,
  `hm3`, `thalorna`, `kethira`, `harnensemble` and `harnadventures` — and every one
  produces byte-identical findings and the same exit code with the rule as without
  it. None of the six authors any of the three fields on its homepage.
- d1166d0: Require exactly one `type: homepage` note per package (#52).
  
  Every package is reachable at `/<package>/` and what a reader finds there is one
  authored note in its content tree — but nothing required a package to have one,
  so the failure mode of the whole arrangement was a package that builds green and
  serves nothing at its own address.
  
  **Zero and two are the same defect, at the same severity.** Neither is a warning,
  because a build that proceeds past either publishes the wrong front page while
  reporting success — which is exactly what a warning tolerates.
  
  | Count    | What ships                                                                                                                                                                       |
  | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **Zero** | Nothing at `/<package>/`, silently: the site build reports `wrote 0 homepage(s)` and exits 0.                                                                                    |
  | **Two**  | A page nobody chose. Both are written to the same `_index.md`, so the last one walked wins — the front page decided by _filename_, on a type whose point is frontmatter routing. |
  
  **It fires in `content-build lint` and in `content-build site`, because neither
  one reaches every package.** `HarnMaster-3-FoundryVTT` runs `site` and no `lint`;
  `sohl-thalorna` runs `lint` and its own site builder. A rule in one of them is a
  rule two of the six packages do not have. Both call the same function, so this is
  one rule with two call sites rather than two rules that can drift. In the site
  build it runs _before the output tree is cleared_, so a failing gate cannot
  destroy a good site to report a bad tree.
  
  **It does not vary by `publish.site`.** That setting chooses whether the
  _content_ surfaces are published; the homepage is the floor beneath both modes.
  The lint call site reads no `site:` block at all, so it could not vary by mode
  even if the rule wanted to.
  
  **Zero has no file to name, and none is invented.** The locator is the content
  root — a real path, and the directory the note has to be added to — with no line
  and no column, as the diagnostic rules require. Two is reported once per note,
  located at its own `type:` value and naming the other, because each note is a
  place an author has to open and edit:
  
  ```text
  assets/content: error: holds no `type: homepage` note, so package "sohl" publishes nothing at its own address /sohl/ — a package's front page is one authored note in this tree, routed by `type:` rather than by filename
  assets/content/homepage.md:3:7: error: duplicate `type: homepage` note, also declared by assets/content/Landing.md; a package has one front page, at /sohl/, and every homepage is written to the same `_index.md` — so the one the walk reaches last silently overwrites the rest
  ```
  
  **Minor rather than major, measured rather than assumed.** A new hard error is
  breaking only if it fails a previously-passing consumer. All six HeroicLands
  content packages were run at their default branch, before and after: `sohl`,
  `hm3`, `thalorna`, `kethira`, `harnensemble` and `harnadventures` each carry
  exactly one homepage note, and every one produces byte-identical findings and the
  same exit code with the check as without it.
  
  The issue's sequencing — ship it inert, flip it to an error later — was written
  when the count was ~45 repositories and two homepages existed only in unmerged
  pull requests. Both have since merged, the real count is six, and every one
  passes today, so the warning window would protect nobody and the flip would be a
  second pull request for no reason.

## 6.0.0

### Major Changes

- 5538fdf: Check `packFolders` against the derived `packs[]` (#81).
  
  `packageBuild.manifest.packFolders` is the one **declared** manifest key that
  names something the build **derives**. Every other declared key states a fact
  about the package (`title`, `socket`, `grid`) or addresses a staged file
  (`esmodules`, `styles`, `languages`) — a staged file being a different relation,
  answered against the stage rather than against configuration. Surveyed across
  all six HeroicLands packages, no other declared key names a derived value, so
  this is the only place the two halves could drift.
  
  They did. `HarnMaster-3-FoundryVTT` shipped a folder naming `character`,
  `possessions`, `esoteric` and `system-help`; three had not existed since its
  compendium was consolidated into one `items` pack, and `items` — 1,577 of 1,597
  documents — was named by no folder at all. Foundry rendered the folder holding
  one journal pack with the entire item compendium loose beside it, and the build
  reported nothing at any point (HarnMaster-3-FoundryVTT#420).
  
  **Two findings, deliberately different severities**
  
  | Finding                                         | Severity    | Why                                                                                                                 |
  | ----------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------- |
  | a folder names a pack the package does not ship | **error**   | Foundry silently skips a name it cannot resolve, so the declaration does nothing; no arrangement intends it         |
  | a pack no folder names                          | **warning** | legal, and a root-level pack can be deliberate — but a package that declared a folder rarely meant to leave one out |
  | no `packFolders` declared at all                | nothing     | everything at the root is an arrangement, not an omission                                                           |
  
  Giving the two one severity gets one of them wrong: erroring on an ungrouped
  pack fails working packages over a matter of taste, and warning on an
  unresolvable name reproduces the defect this exists to catch.
  
  The comparison descends through nested folders — Foundry's
  `PackageCompendiumFolder` re-declares itself while `depth < 4` — so a nested
  name is checked in both directions rather than being missed and then reported as
  ungrouped.
  
  **Reported where the reader can open it**
  
  Findings carry the config key path of the offending scalar, which
  `positionOfYamlPath` (new, in `engine/diagnostics.mjs`) resolves against the
  configuration file. A position that cannot be established honestly — an `.mjs`
  configuration, an unreadable file — is dropped rather than guessed, so the line
  degrades from `file:line:column:` to `file:` to no locator:
  
  ```text
  package-build.config.yaml:164:23: error: packFolders: folder "HârnMaster 3 System" names pack "character", which this package does not ship (packs: items, system-help)
  package-build.config.yaml:162:13: warning: packFolders: pack "items" is named by no folder, so it ships outside every folder this package declares
  ```
  
  An error **stops the write**: a manifest already known to describe packs that do
  not exist should not reach the stage, where the next command would deploy it.
  
  **Why major**
  
  It newly fails a build that passes today. Measured against every real consumer
  as each stands: `sohl`, `sohl-kethira-basic`, `harn-ensemble` and
  `harn-adventures` are clean; `sohl-thalorna` warns once, for an `actors` pack no
  folder names, and still builds; and `HarnMaster-3-FoundryVTT`'s `main` fails
  with the three errors above, which is HarnMaster-3-FoundryVTT#420 — filed, and
  fixed in its open PR #426. That is a real defect reported rather than
  accommodated, but it is still a red build a consumer would meet on a blind
  upgrade, so it takes the major.
  
  Also new and exported: `packFolderFindings` (the rule, pure) from
  `@heroiclands/package-build/manifest`, `positionOfYamlPath` from
  `@heroiclands/package-build/engine/diagnostics`, and `packConfigPath` from
  `@heroiclands/package-build/engine/pack-config` — the file `loadPackConfig`
  actually read, so a finding about a configured value names it rather than
  re-deriving a path free to disagree. `writeManifest` takes an optional
  `configFile`; omitting it costs the position, not the finding.

### Minor Changes

- 46e0c10: Check the package homepage's own links (#54).
  
  The homepage is the page a reader arrives at, and it was the one page nothing
  checked. Every other note addresses the corpus with wikilinks, which
  `content-build links` resolves; a landing addresses the web the way the web does
  — markdown links and `landing:` `url` / `href` fields — and none of those went
  through a checker at all. SoHL's landing pointed at `kb/creature/` and
  `kb/character/` from the day those two types merged into `being`: two 404s on
  the package's front page, surviving every build, found only by a person reading
  the page.
  
  **Both halves of the note are in scope, and the real pages are why.** Of the six
  homepages authored today, four carry every link in the body as ordinary markdown
  and two carry them in `landing:` front matter — and the one whose dead links
  prompted this has an _empty body_. A body-only check would have found nothing on
  the page it was written for. So `landing.install.url`, every card and card-link
  `url` / `href`, the markdown links inside the prose fields (`lead`, `closing`,
  `install.intro`, `install.note`, a card's `description`, a link's `note`) and the
  body's own markdown links are all read.
  
  **`url` and `href` are not the same address.** The theme resolves a `url`
  against the site with `relURL`, so a package writes `kb/rules/` and is served
  `/sohl/kb/rules/` without naming its own prefix; an `href` is an address that is
  _already_ resolved and is used verbatim, which is what `cards.source: sections`
  fills in. A leading `/` is therefore a defect in a `url` — Hugo prefixes it a
  second time — and correct in an `href`, so the two are not checked the same way.
  
  **What is reported**, each finding naming the form to write instead:
  
  | Finding                      | Why                                                                        |
  | ---------------------------- | -------------------------------------------------------------------------- |
  | A **retired content type**   | `kb/creature/` after `creature` became `being` — the engine knows.         |
  | A **hardcoded absolute URL** | Into this package's own prefix, or into one a vendored manifest names.     |
  | A **root-relative `url:`**   | `relURL` prefixes it again. `href:` is exempt — verbatim is what it means. |
  | A **wikilink**               | Nothing resolves one here: a homepage is published verbatim in every mode. |
  
  That last one settles a question rather than deferring it. A homepage does
  **not** get the wikilink resolution every other note body gets, because in
  `homepage` mode the content tree is never walked — there is no index for a
  wikilink to resolve against, and giving the page one would make the mode depend
  on exactly the machinery its licensing fence exists to not build. A wikilink on
  a landing is therefore reported, not resolved.
  
  **What is deliberately not attempted.** Whether an external URL answers: there is
  no network at build time and a build must not go red because a third party is
  down. And whether a live in-site address names a page that exists: several
  surfaces a landing routes to are produced by other tools entirely — generated API
  documentation, hand-authored Hugo sections — so this build does not hold the set
  of published pages and would report a working link as dead. A bare
  `https://www.heroiclands.org/<package>/` is left alone for the same reason it
  cannot be improved: a package homepage is in no link manifest, so there is no
  better form to write.
  
  **Minor rather than major, measured rather than assumed.** A new lint error that
  fails a previously-passing consumer would be breaking. All six HeroicLands
  content packages were run against it — `sohl`, `hm3`, `thalorna`, `kethira`,
  `harnensemble`, `harnadventures`, including the two homepages that exist only in
  open pull requests — and every one is clean; the four whose trees are checked out
  in full pass `links` end to end. Run against SoHL's landing as it stood _before_
  the port, the check reports both dead links, at their line and column.
  
  It rides in the existing pass rather than beside it: no new command, no second
  walk, and a consumer that already runs `content-build links` gets it with no
  change.
- d8ce7b3: Derive the compile order from what each pass reads, instead of trusting the
  order `packs:` happens to declare (#73).
  
  `generatePacksJson` ran its passes in declaration order, but the actors pass
  resolves each being's embedded items against the **output** of the item passes —
  the JSON under `build/packs-json/`, not the content tree. A package declaring its
  Actor pack first therefore compiled only where an earlier run had already left
  that directory populated: green on every local tree that had built once, exit 1
  on a cold one, over a message naming a missing directory rather than the ordering
  that caused it.
  
  `build/` is gitignored, so **every fresh checkout and every CI runner is cold**.
  `sohl-kethira-basic` shipped exactly that list and its release path was broken;
  the failure had not fired only because an unrelated lint failure exited first.
  
  **What changed**
  
  - A compiler declares the document types whose compiled output it reads —
    `static readsPackOutputOf` on `BasePackCompiler`, `["Item"]` on `Actors`. A
    consumer registering a compiler of its own declares its dependencies the same
    way.
  - `orderPassesByDependency` (exported from `engine/generate.mjs`) schedules each
    pass after **every** pack of every type it names — a being addresses an item by
    `(type, shortcode)` without knowing which Item pack ships it, so waiting for
    one of several would resolve some beings and silently fail others. The
    reordering is the smallest one that works: the earliest declared pass whose
    dependencies have all run goes next, so a list already in a workable order is
    compiled exactly as declared. The build logs the derived order only when it
    differs from the declared one.
  - **The declared list is untouched**, which is the point: it is also the
    manifest's `packs` array, and a consumer orders that for a reader browsing
    compendiums. The two are now allowed to disagree, so fixing a cold build no
    longer means reordering the shipped manifest away from its `packFolders`.
  - The case ordering cannot answer — `content-build package compile <name>`, which
    runs one pass and no other — is now reported in this project's diagnostic form,
    naming the pack that waits, the pack it waits on and the fix, instead of
    throwing about a directory:
  
    ```text
    error: pack "characters" (Actor) reads the compiled output of the Item pack
           "characteristics", which this run does not compile and which
           build/packs-json/characteristics does not hold — compile the whole
           package, or compile "characteristics" first
    ```
  
  **Bump**
  
  _Minor, not patch, and not major._ Minor because it adds public surface: two
  exports on `engine/generate.mjs` and a third documented static switch on
  `BasePackCompiler`, which is the registration point for a consumer's own
  compiler.
  
  **No previously-passing consumer build starts failing.** The change is strictly
  permissive — configurations that failed now succeed, and configurations that
  succeeded compile the same documents. Of the four HeroicLands packages, three
  (`sohl`, `sohl-thalorna`, `HarnMaster-3-FoundryVTT`) declare an order the
  derivation returns unchanged; `sohl-kethira-basic` is the one that moves, and its
  `build/packs-json` is **byte-identical** across the two orders — 385 documents,
  `diff -r` exit 0. The new single-pack diagnostic replaces a throw on exactly the
  runs that already failed.
- f716902: Stop emitting `isEquipped` on a compiled gear item (#68).
  
  `GEAR_COMMON` emitted `isEquipped: false` on every gear item, and no SoHL
  DataModel declares the field. `GearDataModel` declares `isCarried`,
  `containerId` and `sharedWithCohortIds` as its possession state, and nothing
  else — Foundry discards the extra key when the document is constructed, so
  every gear item in every consuming pack shipped a value that was thrown away at
  load, with nothing at compile or load time saying so.
  
  `GEAR_COMMON` is spread into all six gear types (`armorgear`, `concoctiongear`,
  `containergear`, `miscgear`, `projectilegear`, `weapongear`), so this reached
  every gear item of every consuming package.
  
  This is the second instance of #35's defect and has the same root cause:
  nothing compares a builder's emitted `system` block against the DataModel that
  receives it. The general check is #60.
  
  **The field was retired, not renamed.**
  Song-of-Heroic-Lands-FoundryVTT#662 made the worn/equipped concept armour-only:
  it removed `system.isEquipped` from the shared gear data model and gave
  `ArmorGearDataModel` its own `system.isWorn`. That shipped in SoHL 0.8.0, so no
  released system has read the key since. `isWorn` belongs to armour alone and is
  not a target this declaration can be retargeted at — whether an `armorgear`
  note should be able to author one is a separate content question, left open on
  #68.
  
  **Nothing to sweep.** Unlike `assocMysteryCode`, this was never authorable: the
  declaration carried a `to` and a `value` but no `name`, so `readField` never
  consulted the frontmatter and no note in any package could set it. It was
  already absent from `authoredFields`, so the author-facing field reference is
  unchanged. A consumer has no line to delete.
  
  **This changes emitted documents**, so a consumer wants a rebuild rather than a
  silent upgrade — though nothing downstream can have depended on the value.
  Verified by recompiling two consumer trees at `main` before and after, comparing
  every emitted document key-ordered:
  
  - `sohl` — removes exactly 1019 `"isEquipped": false` keys from 1012 of its 3126
    compiled documents: 1010 items (465 `miscgear`, 331 `armorgear`, 114
    `containergear`, 82 `weapongear`, 18 `projectilegear`) and 9 more embedded in
    gear-carrying actors. No other difference, and no document added or removed.
  - `sohl-thalorna` — removes 97 of 2018 across 2555 documents (96 items: 71
    `concoctiongear`, 25 `weapongear`). No other difference.
  
  **A consumer that embeds a foreign item catalogue keeps the key until its
  upstream republishes.** The 1921 `sohl-thalorna` occurrences this does not
  remove are not emitted by this build at all: they are inherited verbatim from
  the pinned `sohl@0.8.2` release pack its actors resolve against, which was
  compiled by an earlier package-build. They clear when `sohl` cuts a release
  built with this version, not before — so a consumer grepping its own output
  after upgrading should expect the catalogue's share to remain.
- 07944a2: Resolve the `sohlKb` TypeDoc symbol map against the repository root, and stop
  swallowing every failure to read it (#75).
  
  `site.passOptions.symbolMap` is authored repo-relative, but `readSymbolMap` read
  it against the process cwd and wrapped the read in a bare `catch` that returned
  `{}`. A missing file, a malformed one, a permissions error, a path typo and a
  correctly configured build with no symbols were all indistinguishable — and the
  build exited 0 either way, publishing every `{@link}` as a code span instead of
  a link into the API documentation. Driving `content-build site` from outside the
  tree through `PACKAGE_BUILD_CONFIG` — how #51 was verified — silently dropped
  224 API links across 25 pages of the `sohl` knowledgebase, and nothing at any
  stage reported it.
  
  **What changed**
  
  | State                                  | Before               | Now                                          |
  | -------------------------------------- | -------------------- | -------------------------------------------- |
  | `symbolMap` unset                      | `{}`, silent         | `{}`, silent — unchanged                     |
  | Configured, readable                   | works from repo root | works from **any** directory                 |
  | Configured, missing / unreadable       | `{}`, exit 0         | build fails, naming the path and `errno`     |
  | Configured, malformed JSON             | `{}`, exit 0         | build fails, naming the path and the JSON    |
  | Configured, JSON that is not an object | `{}`, exit 0         | build fails, naming the path                 |
  | Configured, read                       | nothing              | `resolved N API symbols from <path>` at info |
  
  The count is reported because a map that loaded and a map that loaded _empty_
  are otherwise indistinguishable without reading the emitted HTML, and an empty
  one degrades every tag exactly as a missing one used to.
  
  **Bump**
  
  _Minor, not patch._ No key, export, or flag changed shape, and a consumer whose
  map is where its configuration says it is sees only the new info line. But a
  build that previously exited 0 can now fail — deliberately — which reverses the
  module's own documented licence to run the knowledgebase before `npm run docs`
  and publish degraded tags. A consumer that orders its pipeline that way must
  either generate the map first or leave `symbolMap` unset. No known consumer is
  affected: `Song-of-Heroic-Lands-FoundryVTT` commits `kb/data/api-symbols.json`.

### Patch Changes

- bb08713: Stop `content-build lint` failing a homepage-only content tree (#77).
  
  A package in `publish.site: homepage` mode may hold exactly one note, and a
  homepage carries no `shortcode` **by design** — it is addressed by the package
  rather than by a slug, so `HOMEPAGE_FIELDS` is empty. The vacuous-tree guard
  keyed off the address map, so that tree produced no keys and was reported as a
  missing checkout:
  
  ```text
  assets/content: error: holds no keyed content, so every rule here is vacuous — check that the content tree is present and that this is its root
  ```
  
  The tree was present, it was the root, and it held the one note the package is
  meant to have. `harn-adventures` and `sohl-kethira-basic` both ship in that
  mode, so for them the failure was permanent — and an expected failure trains its
  author to stop reading the output, which is the one thing this guard needs them
  to do.
  
  The guard now reports an **empty walk** rather than an empty key set: a tree
  holding notes is a tree, whatever they are keyed on, and only a tree holding
  none is the absent one. Nothing about its strength changes — an empty tree, a
  tree of untyped scaffolding, and a path that is not the content root each still
  fail with the same diagnostic, now worded "holds no content notes".
  
  `patch`, not `minor`: no tree that lints today reports anything different. The
  only behaviour that changes is a false failure becoming a pass. The success line
  gains its missing noun — `(0 address(es) across 1 note(s))` — since a
  homepage-only pass is the first time it prints a zero.

## 5.0.0

### Major Changes

- 4da0dbc: Every package publishes an authored homepage at `/<contentPackage>/`, and
  `publish.site` becomes a mode rather than a boolean (#51, #55).
  
  **A `type: homepage` note (#51)**
  
  A new engine-level content type that compiles into a **page** rather than into a
  compendium document. Its whole frontmatter envelope is `type` and an optional
  `title`, defaulting to `packageBuild.manifest.title` so the package's name is not
  written twice:
  
  ```markdown
  ---
  type: homepage
  title: HârnMaster Kethira Basic
  ---
  
  What the module is, which system it needs, how to install it.
  ```
  
  It compiles into no document, appears in no pack and in no link manifest, and is
  addressed by the **package** — `/<contentPackage>/` — rather than by a slug
  derived from its name, so `name.full`, `shortcode` and `id` decide nothing on it.
  It is written at the root of `site.out`, one level above the content mount.
  
  The page is _authored, not assembled_. Deriving it from the manifest, the release
  address and `relationships` was the obvious shortcut and produces a page nobody
  chose the contents of — it cannot express that Kethira requires buying the book
  from Keléstia, or which of twenty sections a reader should start with.
  
  It is declared in `engine/note-schemas.mjs` rather than in the `sohl` item
  registry: the `engine/` ÷ `sohl/` line is note-format knowledge against
  game-system knowledge, and a homepage carries no `system` block and mirrors no
  item builder. Reachability is the symptom that makes it obvious —
  `HarnMaster-3-FoundryVTT` declares no `itemBuilders` at all, so a type living in
  the SoHL registry would be unavailable to HM3 and every HM3 module, which is most
  of the packages that need a homepage and nothing else.
  
  **`publish.site` is a mode (#55) — breaking**
  
  | Was           | Write                              |
  | ------------- | ---------------------------------- |
  | `site: true`  | `site: content`                    |
  | `site: false` | `site: homepage`                   |
  | absent        | absent — the default is `homepage` |
  
  `homepage` publishes the authored homepage and **no other page**; `content`
  publishes it plus every page the content tree compiles to. There is no value
  meaning "no web presence", because every package publishes its homepage.
  
  Both booleans are **refused rather than mapped** onto the nearest mode, naming
  the mode to write. `false` read as _this package has no web presence_, which
  describes no package now, and a value silently reinterpreted reads to its author
  as though it still means what it said.
  
  **Homepage-only is a first-class mode, not an accommodation.**
  `sohl-kethira-basic` (Keléstia Productions' Fan Material Guidelines) and
  `harn-adventures` (HârnFanon under Lythia's terms) each publish a homepage and
  nothing beneath it — two packages under two different fan-content licences. The
  boundary is _published content_: journal text, artwork, item descriptions,
  compiled notes. Because the failure mode is silent — a `site:` block added later
  ships licensed content with nobody noticing — the mode **fences the content
  surfaces off**: in `homepage` mode the tree is never walked for pages, and
  `sections`, `trees`, `landing` and `backfillSections` emit nothing even when they
  are declared. Measured against the real `sohl-kethira-basic` tree — 363 notes,
  and a `site:` block deliberately declaring sections and a landing — the build
  emits exactly one file.
  
  `publish.manifests.publish` is a separate decision and stays `false` for both, for
  an unrelated reason: a link manifest is the dependency edge that would stop a
  module being withdrawable, and a homepage is one row in a routing table.
  
  **Nothing else moves.** `publish.address`, `publish.manifests` and the whole
  `site:` block are unchanged, and every address `sohl` already publishes is
  byte-identical across the upgrade. Verified against the real tree: 1,669 emitted
  files before, 1,670 after, the one addition being `kb/content/_index.md`; the
  link manifest's 2,989 entries and all 3,126 compiled pack documents are
  byte-identical with and without the homepage note.

## 4.0.0

### Major Changes

- 8cfa834: Reject `package:` in a note's frontmatter (#56).
  
  A note's package is the repository's configured `contentPackage`, full stop. A
  note that declares the field fails the build, naming the file — **whatever the
  value says**. An agreeing declaration is refused exactly as a disagreeing one
  is: there is no value that makes writing the field correct, and a field accepted
  while it agrees is a field that grows back one note at a time.
  
  ```text
  assets/content/Gear/Axe.md:12:1: error: `package: sohl` is a retired frontmatter field — delete it. A note's package is this repository's configured `contentPackage` ("sohl", in package-build.config.yaml), and every note in the tree belongs to it.
  ```
  
  `content-build lint` reports every such note in one pass, so a tree can be
  checked before it is compiled; `package compile` and `manifest` refuse it.
  
  **This is the third and last step**, and the two before it are already released
  and adopted. 3.3.0 made the field optional so an absent one was normal and a
  disagreeing one was an error; every content tree on the org was then swept on
  that version — `sohl` (1,639 files), `thalorna` (1,716), `kethira` (363),
  `harnensemble` (2,517). Nothing this release refuses is authored anywhere today.
  
  **Why a major.** Consumers resolve `^3`, so a minor would reach every repository
  on the next Dependabot run. A major is adopted deliberately, one repository at a
  time, in a pull request that can also delete the field if any grew back — which
  is the whole mechanism that made the deprecate → migrate → remove sequence safe.
  
  **Migrating** is one line, and nothing else reads the field:
  
  ```bash
  find assets/content -name '*.md' -print0 | xargs -0 sed -i '' '/^package: /d'
  ```
  
  `package compile` then produces byte-identical output, because the value the
  build derives is the value the notes restated. See `MIGRATING.md`.
  
  **`contentPackage` is unaffected, and is not vestigial.** It is the address
  namespace — the first segment of every canonical key, the name of the emitted
  link manifest, and the package a cross-package wikilink writes. Retiring the
  frontmatter field is what leaves it as the single source of that value: every
  key is now derived from the configuration, where it used to come from two
  sources that happened to agree.
  
  **A generated table's `WHERE … and package = "<pkg>"` clause keeps matching** —
  45 such clauses across `sohl` and `thalorna` depend on it. The package is
  _synthesised_ into what the table search sees, from `contentPackage`; it is a
  search value, never an authored one.
  
  **API.** `engine/note-package.mjs` no longer exports `notePackage` — every call
  site takes `contentPackage` directly, so no key is derived from frontmatter
  anywhere — and `assertNotePackage` is now `assertNoDeclaredPackage`, which
  asserts the field's absence rather than answering which package a note belongs
  to. `expandNoteTables` no longer takes `pkg`: a table searches the whole tree,
  which is one package's notes and nothing else.
- ad7691f: Remove `draft:` from a note's frontmatter (#69).
  
  The field excluded a note from the compiled packs, from the link manifest and
  from a consuming site build — and **nothing reported the consequence**.
  `content-links.mjs`, `site-index.mjs` and `content-lint.mjs` never read it, so a
  wikilink into a drafted note was indistinguishable from a link to a note that
  does not exist, and no checker could say which. Its entire effect was to move a
  note from _published_ to _unresolvable_, in silence. It also suppressed real
  build failures: a note the compilers never reached could not fail on the defects
  it carried.
  
  Nothing used it. Across every HeroicLands content repository — `sohl`,
  `sohl-thalorna`, `sohl-kethira-basic`, `harn-ensemble`, `harn-adventures` — not
  one note declared it.
  
  **What changed**
  
  - The three readers are gone: the compile loop, the link-manifest walk, and the
    scenes pass's map collection. So are the `skippedDraft` tally, its `PassStats`
    field, and the `Skipped N draft(s)` log line.
  - A note declaring `draft:` now **fails the build**, naming the file and the
    line, whatever the value says — `draft: false` included, since it reads as
    "publish this note", which is what happens either way. A field left merely
    ignored reads to its author as though it still works, which is the same
    silence in a different place.
  - `content-build lint` reports it too, so a whole tree is answered at once
    rather than one note per build.
  
  **The `draft` _tag_ is untouched.** It is an authoring marker, read only by the
  generated-table pass for `FROM #draft` queries, and 268 `sohl-thalorna` notes
  carry it. An unfinished page is honest about being unfinished; a dropped link is
  silent.
  
  **Adopting**
  
  Nothing to sweep — no note in the org declares the field. A consumer that
  carries one deletes the line.
  
  This lands in the same major as the `package:` rejection (#56 step 3), so the
  two retired fields are one adoption rather than two. They are refused the same
  way, through the same diagnostic format and the same positioning, and the
  locator both need is now shared rather than written twice.

## 3.4.0

### Minor Changes

- 19df269: Stop emitting `assocMysteryCode` on a compiled mystical ability (#35).
  
  The `mysticalability` declaration named a field no SoHL DataModel receives.
  `MysticalAbilityDataModel` declares `subType`, `assocSkillCode`,
  `assocAffiliationCode`, `masteryLevelBase`, `improveFlag`, `levelBase` and
  `charges`, and nothing else — Foundry discards the extra key when the document
  is constructed, so every mystical ability in every consuming pack shipped a
  value that was thrown away at load, with nothing at compile or load time saying
  so.
  
  This is the exact inverse of #3 and has the same root cause: nothing compares a
  builder's emitted `system` block against the DataModel that receives it. #3 was a
  declared field the builder failed to emit; this is an emitted field the DataModel
  never declares. Both compile clean, both lose data silently, and an author cannot
  tell either from a correct build. The general check is #60.
  
  **The field was retired, not renamed.**
  Song-of-Heroic-Lands-FoundryVTT#973 deleted `assocMysteryCode` because nothing in
  production read the mystery it resolved to; #1012 later added
  `assocAffiliationCode` as a separate concept — the faction whose standing confers
  the ability. They look alike and mean different things, so the declaration is
  dropped rather than retargeted.
  
  **This changes emitted documents**, so a consumer wants a rebuild rather than a
  silent upgrade — though nothing downstream can have depended on the value:
  
  - `sohl` — nine notes authored the key, all of them blank. Corrected in
    Song-of-Heroic-Lands-FoundryVTT#1747.
  - `sohl-kethira-basic` — no note authors it; all 224 mystical abilities carried
    the builder's own `""`. Recompiling `main` with this change removes exactly
    those 224 lines and touches nothing else.
- dced8b2: Write the derived package into an emitted page's frontmatter (#65).
  
  `content-build site` copied a note's frontmatter to the page verbatim. Since
  3.3.0 a note need not declare `package:` — it is derived from the configured
  `contentPackage` — and `engine/site-build.mjs` resolved that value one line
  before it built the page, carrying it for the index, the table universe and the
  local-package set. It never reached the page's own frontmatter, so a swept tree
  published pages that said nothing about which package they belong to.
  
  **The visible symptom is the breadcrumb.**
  `@heroiclands/hugo-theme`'s `layouts/partials/breadcrumbs.html` reads
  `{{ $pkg := .Params.package | default "" }}` and builds the middle crumb from
  it. With no `package` the section is never resolved and the crumb degrades from
  a linked, labelled section to a bare, unlinked type slug:
  
  ```text
  before: Home > SoHL Affliction > Aconite   (linked)
  after:  Home > affliction       > Aconite   (bare)
  ```
  
  Consumer layouts reading the field directly degrade the same way — a `package`
  column renders blank.
  
  The fix is where the value was already known: `pageFrontmatter` spreads
  `package` after the note's own frontmatter, so a note that declares the field
  keeps its authored position and value and an unswept tree emits byte-identically,
  while a swept one regains the line it lost. The alternative — teaching every
  theme and consumer layout to default the package from a site parameter — pushes
  a fact the build already knows out to N consumers, and the theme deliberately
  carries no addresses.
  
  **This changes emitted output**, so a consumer wants a rebuild rather than a
  silent upgrade, which is why it is a minor rather than a patch — the same
  reasoning as #35. Verified against the swept `sohl` tree: 1,606 emitted content
  pages differ, none added or removed, and the only diff line class across the
  whole tree is the restored `package: sohl`. Rendering that tree, 1,600 pages
  differ and in exactly two ways — the breadcrumb's middle crumb, and a `package`
  column that was blank.
  
  `sohl-thalorna` has the same defect independently, in its own
  `utils/build-site-content.mjs`, and is fixed in that repository
  (sohl-thalorna#79) — two emitters, one behaviour, which is a second argument
  for #36.

## 3.3.0

### Minor Changes

- 1f6eb85: Compile an unopened skill's opening mastery level into the actor pack.
  
  A skill embedded on a being carries `masteryLevelBase: null` when neither the
  catalogue entry nor the note states one — `null` meaning _not yet opened_. The
  client filled that in on import, at Skill Base × `initSkillMult`
  (`SkillLogic.initialize`), so a compiled being said nothing about what its
  skills open at. It materialised on import instead of being visible in the
  document, reviewable in a diff, or testable without standing up Foundry.
  
  The actors pass now computes it. `openUnopenedSkills` runs at the end of
  `buildEmbeddedItems`, after the note's frontmatter has been merged onto the
  catalogue skill and after the attribute items exist — the Skill Base formula
  reads the actor's attributes, so it cannot run any earlier. Only nulls are
  filled; a skill that states a `masteryLevelBase` keeps it.
  
  Evaluating `skillBaseFormula` needs an expression evaluator, which this package
  had none of. `sohl/skill-base.mjs` reproduces the part of SoHL's
  `SafeExpression` that a Skill Base uses: numeric literals, `attr.<code>` reads
  defaulting to `0`, arithmetic, and a small helper set including `sb()` — whose
  rounding (a pair averages up only when the primary is the greater) and whose
  `Math.max(0, n)` clamp are copied from SoHL deliberately and must not drift. A
  formula outside that subset is reported, never guessed at.
  
  Two build-side rules the client does not need, neither of which changes what a
  client computes:
  
  - A zero or absent `initSkillMult` leaves `masteryLevelBase` null. The
    multiplier is the switch for whether a skill opens at all, so writing the `0`
    the arithmetic yields would claim the skill opened at zero rather than that it
    never opened.
  - A fractional product is an error, not a rounding. `masteryLevelBase` is an
    integer field, so there is no honest value to write — the same stance
    `resolveSkillAptitudes` takes on a fractional modifier.
  
  The scores used are the `scoreBase` values the pass just wrote, where the client
  resolves `attr.<code>` to an attribute's _effective_ score. They agree for a
  being carrying no attribute-altering effects, which is every being in content
  today; one that did carry such an effect would bake a Skill Base its client then
  disagrees with.
  
  Closes #46.
- e37d201: A note's package is the repository's `contentPackage`, and `package:` is
  optional.
  
  A note was compiled when its `package:` frontmatter matched the configured
  `contentPackage`, and skipped when it did not — silently, and tallied as
  `skippedOther`, the same bucket as the thousands of notes that legitimately
  belong to another pass. So a tree whose notes named a package no configuration
  answered to compiled **zero notes and exited 0**, which is the state the
  un-migrated `hm-loc-*` / `hm-adv-*` repositories are in today.
  
  Every content tree is single-package — each is single-sourced in the repository
  that ships it — so the field restated one constant about 6,200 times across the
  org. This is the first of three steps that retire it, and the only one that
  changes any code here:
  
  1. **Optional**, now. An absent `package:` is normal and the note compiles; a
     present one is accepted while it agrees with `contentPackage`, and is a
     **loud error naming the file** when it does not. Nothing a consumer authors
     has to change, which is what makes the sweep safe to land next.
  2. **Swept** out of every content tree, on this version.
  3. **Rejected** outright — a later major, once the sweeps have merged.
  
  **What changed**
  
  - `engine/note-package.mjs` is the new seam: `notePackage` derives the package
    a note belongs to, `assertNotePackage` refuses one that names another, and
    `searchableFrontmatter` presents a note to a generated table with its package
    present however the note spells it.
  - The compile loop no longer filters on the field. A note declaring another
    package is reported through the ordinary diagnostic channel
    (`file:line:column: error: …`), counted in `errorCount` so the build fails,
    and tallied as its own `PassStats.declined` — never folded into
    `skippedOther`, which is what made the original defect invisible.
  - The link manifest throws rather than skipping such a note: skipping it
    quietly is how a manifest came to claim a package publishes nothing.
  - **No key is derived from frontmatter any more.** The link index
    (`content-links`), the site index (`site-index`) and the site build's
    package grouping all take the derived value; the manifest emitter already
    took it from configuration. A note addresses identically whether or not it
    declares the field.
  - A generated table that scopes itself with `WHERE … and package = "<pkg>"` —
    the shape every collection note uses — keeps matching after the field is
    deleted, so a sweep is a mechanical deletion rather than a silent
    emptying of every table.
  
  **`contentPackage` is not becoming dead configuration.** Its selecting job is
  what is going; the value is the **address namespace** — the first segment of
  every canonical key, the name of the link manifest a build emits, and the
  package a cross-package wikilink writes. Its documentation now says so.
  
  Verified against the real `Song-of-Heroic-Lands-FoundryVTT` tree (1,606 notes):
  `build/packs-json` is byte-identical to `main`'s output both with the field
  present on every note and with it deleted from every note.
  
  Step 1 of #56. Steps 2 (the sweep) and 3 (rejection, a major) follow.

## 3.2.0

### Minor Changes

- a5f07a3: Let a system-agnostic module stamp no system version.
  
  #40 made `stats.systemId` optional. `stats.systemVersion` stayed mandatory and
  derived — from the `compatibility.verified` of a declared system relationship,
  throwing when there is none — and a data configuration may not declare it
  directly. A module that deliberately targets no system therefore could not be
  configured at all.
  
  Declaring the relationship is not an escape. Foundry's `_testSupportedSystems`
  returns true when a package declares no systems, but returns false when it
  declares some and none of them is installed. Naming `hm3` and `sohl` would make
  such a module unavailable to a world running anything else — the opposite of
  what a system-agnostic package is for.
  
  `shippedSystemVersion` now returns `null` when a module names **neither** a
  `stats.systemId` **nor** any `relationships.systems`, and `stats.systemVersion`
  is optional alongside it. Every other case is unchanged: a module that names a
  system but declares no usable relationship still throws, because that is the
  mistake #1548 added the guard for. The two signals together are what separate
  system-agnostic on purpose from a forgotten declaration.

## 3.1.0

### Minor Changes

- 40386b1: Build a pack from JSON that is already built, and declare the system per pack.
  
  The compile is two stages — content notes to `build/packs-json/<pack>/`, then
  that directory to LevelDB — but only the first could feed the second. A package
  whose packs are already Foundry JSON had no way in: generation runs first and
  refuses an empty content tree, so a package with no `assets/content` threw
  before the compile loop, and staging the files by hand did not survive
  `generatePack`'s `rmSync` of its destination.
  
  `packs[].prebuilt` names the directory a pack's per-document JSON already lives
  in. Generation is skipped for it and the compile reads from there, so
  `cleanPackEntry` and the Scene/Level integrity check still run — which is the
  reason to route through this toolchain rather than call `compilePack` directly.
  When every selected pack is prebuilt the content walk is skipped altogether.
  
  `prebuilt` may not be combined with `folders`, `companions` or `default`, and
  may not be declared on a companion. Each of those describes a generation pass,
  and a prebuilt pack has none; refusing is better than ignoring a folder file
  that can never be read.
  
  Separately, `stats.systemId` is now optional and `packs[].system` declares it
  per pack, falling back to the package-wide value and omitted from the manifest
  when neither is set. Every pack used to be emitted with one system id, which no
  package needing two could express. Foundry requires `system` on ActiveEffect,
  Actor and Item packs and on no others, and an Adventure pack that declares one
  is hidden from every other system.
- de6dc40: Let packages share one Foundry container, and so one signed licence.
  
  The container name was derived from the package id, and `--hostname` set to
  match. The hostname part is right — Foundry binds a signed licence to it, and a
  stable one is exactly what makes the signature survive a `recreate`. What was
  wrong is that the value could not be shared: `sohl` got `sohl-foundry-test` and
  `hm3` got `hm3-foundry-test`, so a `Config/license.json` signed for the first
  would not verify for the second, and one maintainer with one dev licence needed
  one per package.
  
  Neither fallback rescues it. Passing `FOUNDRYVTT_<STAGE>_LICENSE_KEY` makes the
  felddy image write the key **unsigned**, and Foundry v13+ refuses to start with
  `Software license requires signature`; omitting it makes the image fetch a key
  from the account, unsigned, same refusal. Signing is a one-time interactive step
  per host, so a second package's container could not come up without a second
  licence — or a re-signing that then broke the first.
  
  The rest of the shared-instance model already worked. `requireIsolatedDataRoot`
  refuses only the dev/qa/prod roots, so a shared **test** root was already
  allowed, and `resolveE2EWorld` already derives a distinct world id per package,
  so one data root already holds both systems and both worlds with `FOUNDRY_WORLD`
  choosing which launches. The container identity was the last package-scoped
  piece.
  
  So `packageBuild.container.name` declares it:
  
  ```yaml
  packageBuild:
    container:
      # Shared with the other HeroicLands packages so one signed Foundry
      # licence covers them all.
      name: heroiclands-foundry
  ```
  
  The stage is still appended — this declares `heroiclands-foundry-test`, not
  `heroiclands-foundry`. Sharing is meant to cross packages, not stages: two
  stages are two containers over two data roots, and docker names are unique, so a
  name used whole would have `container dev` find the `test` container already
  there, start it, and serve the test data root on the dev port. Nothing is
  declared by default, and the name stays `<packageId>-foundry-<stage>`.

## 3.0.1

### Patch Changes

- 73a7e60: Correct the release the merge is dated to: 3.0.0, not 2.0.0.
  
  The merge commit set `version` by hand _and_ carried a major changeset, so
  changesets bumped it a second time. `MIGRATING.md` was the live defect — it told
  a consumer to install `^2.0.0`, which resolves nowhere.

## 3.0.0

### Major Changes

- 3e6a6d7: Absorb `@heroiclands/content-build`. The two packages are one.
  
  They split by input — content-build read `assets/content/**`, this package read
  `lang/`, `styles/`, `src/` and the manifest template — on the theory that a
  module would use one or the other. No consumer ever did: all three installed
  both, and this package depended on the other besides. What the boundary cost was
  a configuration file with two owners, two CLIs with a colliding `manifest`
  command, and a two-repository dance for changes that touched a single idea.
  
  Nothing about how a build works changed. Same modules, same CLI commands, same
  configuration keys, one name.
  
  **Breaking:**
  
  - `@heroiclands/content-build/*` specifiers become `@heroiclands/package-build/*`.
  - The content configuration contract moves from `./config` to `./content-config`,
    because both packages exported a `./config` meaning different things. This
    package's own `./config` is unchanged.
  - **The configuration file is renamed**: `content-build.config.{yaml,yml,mjs}`
    becomes `package-build.config.{yaml,yml,mjs}`, matching the one package that
    now reads it. The old stem is not accepted — a deprecation window would let a
    repository sit on a filename naming a package that no longer exists. Every key
    inside the file is unchanged.
  - `CONTENT_BUILD_CONFIG` becomes `PACKAGE_BUILD_CONFIG`. The old name is not read.
  - `@heroiclands/content-build` is deprecated and gets no further releases.
  
  **Unchanged:** every configuration key, every CLI command and flag — `content-build`
  and `package-build` are both bin entries of the merged package — every engine and
  `sohl` module export, and every compiled document id.
  
  See `MIGRATING.md`.

### Patch Changes

- 968fed8: Stop publishing a relationship's build-only keys into the manifest.
  
  `relationships` was copied verbatim out of `content-build.config.yaml`, and that
  block now has a second reader: content-build 1.8.0 added `itemCatalog: true` as
  an opt-in on a declared dependency, selecting that package's Item packs as a
  resolution source for the actors pass. It is a directive to the build, not a
  fact about the shipped package — so `sohl-kethira-basic` shipped a `module.json`
  whose `relationships.systems[0]` carried `"itemCatalog": true` beside `id`,
  `manifest` and `compatibility`, with nothing to tell a consumer which was which.
  Foundry's relationship schema does not define the key; nothing broke, because
  Foundry ignores what it does not know.
  
  The fix is the distinction rather than the one name: `BUILD_ONLY_RELATIONSHIP_KEYS`
  lists the keys that answer _how is this built?_, and `publishedRelationships`
  drops them on the way into the manifest. Everything else is copied — including a
  key this package has never heard of, on the same reasoning that lets a declared
  manifest key through unread. A list is enough here, and needs no prefix agreed
  between the two packages, because content-build already normalises a
  relationship to a closed set of keys and rejects the rest at configuration time.

## 0.6.1

### Patch Changes

- e5cfbbb: Move the release workflow to `changesets/action@v2`.
  
  v2 renamed four of the inputs this workflow passes — `version` →
  `version-script`, `publish` → `publish-script`, `commit` → `commit-message`,
  `title` → `pr-title` — and **rejects the old names outright** rather than
  warning and carrying on. So the bump and the rename have to land in the same
  commit.
  
  Taken deliberately rather than waiting for Dependabot, because Dependabot bumps
  the pin without touching the inputs, and that combination has already broken the
  release pipeline in three sibling repositories:
  Song-of-Heroic-Lands-FoundryVTT#1729, sohl-thalorna#71 and
  sohl-kethira-basic#42. In the first of those it went unnoticed for over two
  weeks — a failing release job looks exactly like a repository nobody has
  released lately.
  
  Nothing else had to move: `version-script` already calls an npm script (#25), and
  one command is what v2's tokenized, never-shelled input requires.
- d4a5a6e: Take `@heroiclands/content-build` 1.8.2.
  
  The declared range was `^1.0.0`, which permitted this all along — the lockfile
  was the thing four minors behind, pinned at **1.4.0**. So the two packages were
  built and tested against a version no consumer would actually resolve. Pinning
  the range at `^1.8.2` and refreshing the lockfile makes what CI tests and what a
  consumer installs the same thing.
  
  The jump matters more than a patch bump suggests: package-build imports
  `loadPackConfig` from `content-build/engine/pack-config`, and 1.4.0 predates
  both the move to YAML configuration and the switch to lazy config accessors.
  Verified against the new version rather than assumed — 293 tests pass,
  `build:types` and `format:check` are clean, and the CLI resolves its
  configuration and lists its commands.

## 0.6.0

### Minor Changes

- 53dd83b: **Commands for the Foundry container and the end-to-end harness** (#18).
  
  A package that declares a `compatibility` range is making a promise, and until
  now exactly one repository could defend it: container lifecycle, world seeding
  and the browser harness all lived in `SoHL/utils/`, so two of three HeroicLands
  module repositories declared a range nothing could test.
  
  Two new commands:
  
  ```
  package-build container <stage> <start|stop|restart|recreate|rm|status|logs|pull>
  package-build e2e <seed|run|open|fast|sweep>
  ```
  
  **Nothing about the destination is restated.** A container mounts
  `FOUNDRYVTT_<STAGE>_DATA` — the variable `deploy` already writes into — so
  serving what was just deployed is the next step from one variable rather than a
  second configuration. Stage ports, the container name, the world id and the GM
  credentials all derive from what the repository already declares.
  
  **The end-to-end stage is pinned to `compatibility.minimum`.** The claim and the
  evidence for it are now literally the same number, so raising the pin is what it
  should be: a decision to raise the supported floor. `FOUNDRYVTT_<STAGE>_VERSION`
  still wins for a one-off, and `e2e sweep <build>` runs the full suite against a
  build the repository does _not_ pin, so `compatibility.verified` can be evidence.
  
  **The wait is for an active world, not an open port.** Foundry answers on its
  port long before a world is serving, and a suite started then fails every spec
  for no visible reason. A licence failure — which never recovers — is read out of
  the container log and reported at once.
  
  **What the suite _is_ stays the consumer's**, named in `packageBuild.e2e.suite`
  the way `assetTransform` and `manifestFlags` are named. So does the seed world's
  extra content, in `packageBuild.e2e.documents`. A **module** package additionally
  gets `core.moduleConfiguration` seeded, without which its suite would run against
  a world that never loaded it.
  
  New configuration, all optional: `packageBuild.container.{image,stages}` and
  `packageBuild.e2e.{stage,suite,build,world,gm,documents}`. New subpath exports
  `./container` and `./e2e`. Adds `@foundryvtt/foundryvtt-cli` as a dependency —
  seeding a world means compiling its LevelDB collections.
- 3c631c3: Add the two localization guards that keep a package translated: `lang coverage`
  and `lang hardcoded` (#19).
  
  `lang check` already asked whether a localization file is _shippable_. Neither
  of the questions that decide whether it is _translated_ was asked anywhere but
  in the Song of Heroic Lands repository, in two scripts of its own — and both
  satellites ship `lang/` files with no guard at all.
  
  **`lang coverage`** — every key the package references exists, and every key it
  declares is referenced. The two halves are not the same severity: a referenced
  key that is missing renders to a player as its own raw key string and fails the
  run; a declared key nothing references is reported and does not, because no scan
  sees every way a key is reached and a guard that fails over one teaches people
  to switch it off.
  
  **`lang hardcoded`** — every user-visible literal in the templates goes through
  localization, and every template still compiles once it does. This is the
  _reverse_ walk, and it is the reason both exist: coverage walks key → file and
  is blind to a template that names no key whatsoever. Before the work that
  prompted this guard, SoHL had 516 hardcoded English literals across 61
  templates, and translating every key in `en.json` would have left every one of
  them in English.
  
  **What a repository states.** Which files to scan is configuration and defaults
  to the conventional layout, so a repository that follows it declares nothing.
  The escape hatches — a key retained despite looking unreferenced, a literal
  allowed despite looking like prose — each carry a required `reason`, because
  each is a claim a reviewer has to be able to check.
  
  **What stays the repository's.** `packageBuild.lang.references` names a module
  exporting `references(context) -> ReferenceSet`, contributing the keys only that
  repository's conventions can find — SoHL's `defineType(prefix, def)` mints one
  key per member of an enum by a rule of its own. Everything Foundry-shaped is
  built in: `{{localize}}`, `game.i18n.localize` / `format`, keys in string and
  template literals, a DataModel's `LOCALIZATION_PREFIXES`, and the field
  `label` / `hint` keys Foundry mints off one.
  
  Scripts are read through the **AST**, so a key named in a JSDoc `@example` is
  neither required to exist nor able to keep a dead key alive. `typescript` and
  `handlebars` become runtime dependencies for that reason.

## 0.5.0

### Minor Changes

- 905254d: **`text.mjs` is deleted; the one implementation lives with the diagnostics
  contract it serves.**
  
  `locateInText` and `positionOf` computed which line and column a substring sits
  on. `@heroiclands/content-build` computes the same thing in
  `engine/diagnostics.mjs` as `positionOfLiteral`, and has said so in a comment
  for some time:
  
  > That is a duplicate worth naming: unlike the diagnostic _format_ or a
  > validation _rule_, "which line and column is this substring on" has exactly
  > one correct answer and cannot drift into disagreement. The tidier arrangement
  > is for that package to re-export this one — the dependency runs that way — and
  > it should, next time either is touched.
  
  This is that time. Rather than re-export, the module is removed outright: the
  `./text` subpath was a library surface with one internal caller (`lang.mjs`) and
  one external one, and this package's job is a command line, not a text-utility
  grab bag.
  
  **Breaking for anyone importing `@heroiclands/package-build/text`.** Import
  `positionOfLiteral` from `@heroiclands/content-build/engine/diagnostics`
  instead; it is the same arithmetic, and returns `{}` rather than `undefined`
  when the literal is absent — the shape the diagnostics contract already spreads.
  `locateInText` had no callers anywhere and is simply gone.

## 0.4.0

### Minor Changes

- 2c2fc37: **`package-build bundle check` — the last capability that had no command.**
  
  The bundle-loading check was exported as a library function and reachable no
  other way, so a consumer that wanted it had to write the script the command line
  exists to remove: read the manifest, read the bundle, call the function, decide
  how to print findings, choose an exit code. It now runs from configuration like
  every other job.
  
  It catches three ways a package builds successfully and still does not load,
  none of which a bundler can see, because each is a disagreement between two
  files rather than a fault in either:
  
  | The manifest says                                                         | What Foundry does                                                                  |
  | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
  | the entry under both `esmodules` and `scripts`                            | loads the bundle twice                                                             |
  | the entry under neither                                                   | never loads it at all                                                              |
  | the entry under `esmodules`, but the file only parses as a classic script | fails at load, naming whichever `import` came first and nothing about the manifest |
  
  Both files are read from the stage, because the stage is what ships.
  
  **The entry is derived, not stated.** `packageBuild.bundle.entry` defaults to
  `<packageId>.mjs`, which is already derived from `package.json` `name`; a
  repository states it only when its bundler emits something else. It is
  deliberately _not_ read back out of the generated manifest — a value taken from
  there would agree with itself by construction, and the check's whole question is
  whether the manifest declares this file the way Foundry needs it.
  
  **Reporting is now decided once.** `lang check` had the diagnostic contract —
  `file:line:column: severity: message`, the path starting the line, a field
  dropped rather than guessed — spelled out inline in its handler. Both commands
  now report through one seam that maps findings onto the format
  `@heroiclands/content-build` already owns, so the two packages cannot drift into
  two nearly-identical formats. `lang check`'s output is unchanged.
  
  **The command surface has a stated shape.** A capability with a single operation
  is a bare command (`clean`, `assets`, `manifest`, `release`, `deploy <stage>`);
  one with more than a single operation takes a positional action, so a second can
  be added without renaming the first (`lang check`, `bundle check`).
  
  Closes #12

## 0.3.0

### Minor Changes

- 0a2ef1e: **The Foundry manifest is generated from configuration. The template is
  retired.**
  
  `package-build manifest` writes `system.json` / `module.json` from
  `packageBuild.manifest` plus the facts the build already holds. There is no
  `assets/templates/*.template.json`, and the template-reading path is removed
  rather than left as a fallback: `writeFoundryManifest`, `stampManifest` and
  `artifactFromTemplate` are gone, replaced by `buildManifest`, `writeManifest`
  and `manifestPacks`.
  
  The manifest was the one build input still hand-authored JSON, per repository,
  with no schema and nothing checking it — and it declared facts the configuration
  already declared. SoHL's pack list was written twice, in two formats, with
  nothing checking the pairs agreed; `sohl-kethira-basic` hand-maintained its whole
  `module.json`, and its `download` named an older version than the module claimed.
  
  Three kinds of key end up in the result:
  
  - **Declared** — `packageBuild.manifest`, emitted unchanged, so a key Foundry
    adds in a later version needs no release of this package. The block is
    deliberately not key-checked; pass-through and unknown-key checking cannot
    coexist, which is why it is its own block rather than spread across
    `packageBuild:` where the keys around it are still checked.
  - **Derived** — `id`, `version`, `url`, `bugs`, `manifest`, `download`,
    `compatibility`, `relationships`, `packs`. Declaring one is an **error**
    naming the key and where the value actually comes from, not an override: an
    authored copy would be silently overwritten and the two would disagree with
    nothing to say so.
  - **Computed** — namespaced `flags` from a module named in
    `packageBuild.manifestFlags`, merged over any declared. That is for a value a
    repository must work out rather than state — SoHL's credits `@UUID` only
    exists once the content tree has been walked.
  
  `packs` comes from the **one** pack list at the top level of
  `content-build.config.yaml`, with companions flattened in. Give each pack the
  `label` Foundry should show; everything else is derived.
  
  Requires `@heroiclands/content-build` **1.0.0**, which moved `compatibility` and
  `relationships` to the top level (content-build#50).
  
  Verified against SoHL's real package: the generated manifest is **byte-identical**
  to what its template pipeline produces today, all 24 keys, key order included.

## 0.2.1

### Patch Changes

- 4144291: **Release from merged changesets instead of a remembered command**
  
  Fixes [#4](https://github.com/HeroicLands/package-build/issues/4). Releasing was
  hand-driven — bump `package.json` on a branch, merge, then remember
  `gh release create`, because cutting the Release is what published. Nothing
  enforced the last step, so a merged version could sit unpublished with no check
  red; the sibling repository lost two versions that way.
  
  - Every pull request now declares its bump as a `.changeset/*.md` file, and CI's
    **Changeset declared** job fails one that does not. `npx changeset add --empty`
    is how a change says it needs no release — explicitly, rather than by omission.
  - Merging to `main` opens a **Version Packages** pull request carrying the bump
    and the rewritten `CHANGELOG.md`. An unreleased state is now a pull request
    waiting in the queue rather than nothing at all.
  - Merging that runs `changeset publish`: npm publish, the `v<version>` tag, and
    the GitHub Release with the changelog section as its body. The OIDC Trusted
    Publishing step is unchanged and still last; there is still no `NPM_TOKEN`, and
    re-running on a published version is a no-op.
  - `CHANGELOG.md` is seeded from the two hand-cut Releases so far and now ships
    with the package. A changeset is also where a raised dependency floor gets
    recorded — 0.2.0 raised one to `@heroiclands/content-build >= 0.15.0` and said
    so nowhere.

<!-- Sections at 0.2.1 and above are generated by `changeset version` from the
     changesets merged into `main`. Sections at 0.2.0 and below predate that
     pipeline and are the hand-written GitHub Release notes, kept verbatim
     (headings demoted one level to sit under their version) so no history was
     lost in adopting it. -->

## 0.2.0

_2026-08-22 — a command line, not a wrapper script per job_

**A command line, so a consumer writes configuration instead of scripts.**

This package was library-only, so every consuming repository wrote a wrapper script per job — six of them in the Song of Heroic Lands repository, 441 lines that between them contained no logic:

| Wrapper | Lines | What was in it |
| --- | --- | --- |
| `build-system-json.mjs` | 143 | |
| `push-stage.mjs` | 76 | argv, dotenv, then `packageKind: "systems"` and `packageId: "sohl"` hard-coded beside a configuration that already declared both |
| `copy-assets.mjs` | 71 | a nine-entry data table, plus one genuine repository-specific transform |
| `check-lang.mjs` | 69 | a glob, a call, and a help string |
| `clean.mjs` | 47 | a `repoRoot` from `import.meta.url`, one flag, one call — no consumer-specific value at all |
| `pack-release.mjs` | 35 | one call passing `{ artifact: "system" }`, which `packageKind` already decides |

Every copy had drifted from its sibling in the other repositories, because copies do: `clean.mjs` was 47 lines in SoHL and 48 in `sohl-thalorna`, `copy-assets.mjs` 71 and 76. `sohl-thalorna`'s copy still reimplements the recursive directory copy this package has exported since it was extracted, because it was written before the extraction and nobody went back.

It is the same shape the configuration had before it became data: not logic, but the boilerplate a code file needs in order to *state a literal*. So the literals moved into configuration, and the boilerplate lives here, once.

#### The commands

```
npx package-build clean [--distclean]
npx package-build assets
npx package-build lang check
npx package-build release
npx package-build deploy <stage>
```

Wrapped as npm scripts:

```json
{
  "clean": "package-build clean",
  "build:assets": "package-build assets",
  "lint:lang": "package-build lang check",
  "build:pack-release": "package-build release",
  "push:qa": "package-build deploy qa"
}
```

#### One configuration file, not two

Settings come from the reserved `packageBuild:` section of `content-build.config.yaml` — the file a repository already has — which requires **`@heroiclands/content-build` 0.15.0 or later**.

```yaml
packageKind: systems      # read from the top level, never restated below
foundryPackage: sohl

packageBuild:
    assets:
        - { from: lang, to: lang }
    assetTransform: ./utils/svg-theme.mjs
    clean:
        extra: [site/content, site/public]
    deploy:
        envPrefix: SOHL
```

A second config file would have restated `packageKind` and `foundryPackage`, which is two places for one fact. content-build validates only that the section is a mapping and hands it back frozen; everything inside it is validated here, so neither package learns the other's schema.

**Derived, never stated:** the repository root (the config file's own location), `packageKind` and `packageId` (the shared configuration's top level), and the release artifact — a system ships `system.json`, a module `module.json`, so the kind already decides it.

**The one genuine piece of consumer code stays the consumer's.** SoHL rewrites each SVG's hard-coded fill so icons follow the Foundry theme; `packageBuild.assetTransform` names a module exporting `transform(sourcePath) -> string | null`.

#### Also in this release

- `exports["./config"]` now ships its type declaration. It was declared but never generated — `tsconfig.dts.json` lists its inputs explicitly and `config.mjs` was missing from the list — so the subpath would have pointed at a file that does not exist.
- The library modules are unchanged. Every signature the CLI needed was already there.

#### Notes

`--version` and `--help` answer in a directory with no configuration at all. Failures report one line rather than a stack, whether the handler was synchronous or asynchronous. Localization findings follow the diagnostics contract, `file:line:column: severity: message`.

**Full changelog:** https://github.com/HeroicLands/package-build/compare/v0.1.0...v0.2.0

## 0.1.0

_2026-08-22 — the Foundry package toolchain_

The counterpart to [`@heroiclands/content-build`](https://github.com/HeroicLands/content-build). The two split by **input**, not by repository: content-build reads `assets/content/**` and answers for what a package *says*; this one reads `lang/`, `styles/`, `src/`, `assets/` and the manifest template, and answers for what a package *is* — the parts Foundry loads whether or not the package ships any content.

A module uses either, or both. An adventure module that ships only notes needs no bundler; a variant module that ships only behavior needs no Markdown pipeline. The coupling runs one way: package-build asks content-build for the compiled `packs[]` block, never the reverse.

### Seven modules — the whole of assemble → validate → ship

- **`manifest`** — `system.json` / `module.json`. The artifact is inferred from the template's name, and every address is derived from `package.json`'s `repository` rather than transcribed. Handles the `git+https://….git` spelling npm writes, which yields a 404 on every Foundry update check if left in place.
- **`stage`** — assembling the build stage and clearing it away. A listed asset that does not exist **fails the build** instead of shipping a package that quietly lacks its localization or templates; the whole list is checked before anything is copied.
- **`lang`** — what a shippable localization file must satisfy: it parses, its top level is an object, no key is both a leaf and a dotted prefix of another (which makes Foundry discard the entire file), placeholders are single-braced, key segments carry no data.
- **`bundle`** — whether the manifest agrees with the file it points at. Declared under `"esmodules"` the bundle must parse as a module; declared under `"scripts"` it must declare **nothing** at top level, because each top-level declaration in a classic script is a global lexical binding and one colliding with a non-configurable `window` property throws at parse time. That rule bricked SoHL v0.8.0.
- **`release`** — the two assets a GitHub Release carries. Waits for the archive to be *written*, not merely finalized.
- **`deploy`** — installing into a Foundry data directory, local or SFTP, always as a staged atomic swap: a running Foundry holds its LevelDB packs open, and replacing them in place leaves a directory LevelDB "repairs" to zero.
- **`text`** — locating a literal, so a finding names its line and column.

### Design

The rules are pure functions over data; the functions that touch disk or a network are named for what they do. That is what makes them testable at all — the scripts they were extracted from each ran their work at import time and exported nothing.

### Provenance

Developed as a workspace inside the Song of Heroic Lands repository across six changes (SoHL#1680, #1682, #1684, #1685, #1686), exactly as content-build incubated before its own extraction, and extracted now that its shape has stopped changing.

128 tests; declaration files are emitted from the JSDoc at pack time.
