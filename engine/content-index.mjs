/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * Emitting this package's content index.
 *
 * Every content build already walks the whole note tree and parses every note's
 * frontmatter — the pack compilers, the site build, and the content-table
 * expander each do it — and every one of them throws the result away when it
 * finishes. So nothing outside a build can ask a question about the content:
 * "which beings carry no `data.category`?", "what does this table actually select?",
 * "did that type rename leave anything behind?" have no answer short of writing
 * a throwaway script that re-walks the tree. Eight dead Bestiary tables shipped
 * for weeks behind exactly that gap.
 *
 * This module publishes the walk. One line of JSON per note, in
 * [JSON Lines](https://jsonlines.org/) — the whole frontmatter, plus where the
 * note sits in the tree.
 *
 * **The record is the note, not a projection of it.** Frontmatter is
 * heterogeneous and open: in `sohl` it spreads 242 distinct leaf paths unevenly
 * over 15 types, from 9 on a `macro` to 72 on a `being`, and adding a field to
 * one type is ordinary authoring. Any format that fixes a column set would turn
 * that authoring into a schema migration, so nothing here selects, flattens, or
 * renames — a reader addresses `sohl.system.body.weight.base` because that is
 * what the note says, which a SQL query can address directly.
 *
 * **JSON Lines rather than a database.** The artifact has to survive its build
 * and be usable by anything — a person with `jq`, an editor, a CI check,
 * another package's build. A line-per-note text file needs no server, no
 * driver, and no schema; it diffs in a pull request, so a migration that
 * quietly empties a category shows up as a diff rather than as a silently
 * different binary; and it is readable by every language without an install.
 * SQL is not forfeited by the choice — DuckDB reads JSON Lines directly, with
 * nested access — whereas a stored schema would forfeit the open shape.
 *
 * **Byte-stable, because it is meant to be rebuilt.** {@link emitContentIndex}
 * is reachable on its own (`package-build content-index`) and costs a
 * frontmatter parse, not a build, so the honest expectation is that anyone
 * regenerates it whenever they want rather than treating it as precious. That
 * only holds if two runs over an unchanged tree produce an identical file, so
 * records are ordered by content path with the note id breaking any tie — the
 * same total order {@link selectRows} imposes for the same reason — and every
 * object's keys are sorted, at every depth. A walk order is a directory-read
 * order, and directory-read order is not a fact about the content.
 *
 * **Derived, never a source.** The index is written under `build/`, is
 * gitignored with the rest of it, and nothing may be authored against it. It is
 * emphatically not in `paths.stage`: that tree is mirrored destructively into a
 * Foundry data root, so anything left there ships inside the installed system
 * to every player, and a build artifact has no business there.
 *
 * **What it deliberately does not carry: the note's text, and positions within
 * it.** The question is whether the index should record a position for every
 * frontmatter key, so that a pass reading the index could report a field defect
 * without opening the file. It should not, and the numbers are not close: over
 * `sohl`'s 1,685 notes the index is 3.0 MB and holds 50,598 leaf values, so a
 * `{line, column}` on each would add roughly 1.6 MB — **a 54% larger artifact**
 * — to carry data that is only ever read on the *failing* path.
 *
 * The rule that replaces it is the one this module was already built on:
 * **the index carries what is _about_ a note; the file carries the note's text
 * and every position within it.** Any pass needing either opens the file whose
 * path the record already names ({@link noteFile}). That costs nothing it was
 * not already paying — a check reads each note once for its body, and a
 * compiler must read the prose regardless, so while it holds the bytes a
 * position is free. Recording positions would charge every build, and every
 * reader of the artifact, for something the passes that want them get for
 * nothing.
 *
 * The exception proves the rule: an **anchor** carries its `line`, because an
 * anchor is a fact about the note's structure that a consumer addresses
 * directly, not a locator for a diagnostic about a key.
 *
 * @module
 */

import { isErrorFinding, retainEventWarning } from "./reference-warnings.mjs";
import { hasSpoilerMarker, isSpoilerReference, referenceValue } from "./spoiler-references.mjs";
import { sourceReferenceNames, splitPages } from "./journals.mjs";
import { separateFootnotes } from "./content-footnotes.mjs";
import { assertSettlementRecords, settlementNoteAddress } from "./settlement-tables.mjs";
import { routerFor } from "./pack-router.mjs";
import { projectPopulationFrontmatter, projectPopulationRecord } from "./population-values.mjs";
import { assertPublicOfficePrivacy } from "./office-privacy.mjs";
import { mergeSitePopulations } from "./site-tables.mjs";
import { isAddressSegment } from "./address-charset.mjs";
import { configFileIn, resolveNoteCalendars } from "./note-calendars.mjs";
import { resolveNoteLanguages } from "./note-language.mjs";
import { relabelsLinks, synthesizeNameFulls } from "./note-name-full.mjs";
import { nameFormLists, nameFullOf } from "./name-forms.mjs";
import { normalizeOccupations, normalizeChargen } from "./chargen.mjs";
import { cultureInheritance, reportCultureParents } from "./culture-parents.mjs";
import {
    emitDiagnostic,
    formatDiagnostic,
    locateFrontmatterKey,
    positionOfFrontmatterPath,
    positionOfYamlPath,
} from "./diagnostics.mjs";
import {
    decodeNoteAddresses,
    decodeIndexAddresses,
    noteAddressContext,
    encodeAddresses,
    publishAddresses,
    cloneAddressState,
} from "./note-addresses.mjs";
import { AddressLink } from "./address-values.mjs";
import { scanSpans } from "./content-spans.mjs";
import { rebaseNameSpans } from "./name-markup.mjs";
import { analyzeNameSpans } from "./names.mjs";
import { nameRefFindings } from "./name-refs.mjs";
import { fillEncodingRuns, recordRuns } from "./run-rows.mjs";
import fs from "node:fs";
import path from "node:path";

import { asciiName } from "./name-sort.mjs";

export { asciiName };
import { loadForeignIndexes, metadataFileName } from "./metadata-index.mjs";
import { requiredModulePackages, resolveItemDefaults } from "./item-entries.mjs";
import { collectAssetRecords } from "./asset-index.mjs";
import { privateArtRoots } from "./art-inputs.mjs";
import { checkArtAlternatives } from "./art-alternatives.mjs";
import { assertPrivateArtRoots, masterAssetRecords } from "./art-masters.mjs";
import { collectPackageArtMasters } from "./art-collection.mjs";
import { recipesFor } from "./image-recipe-build.mjs";
import { copyArtSource } from "./art-source.mjs";
import { checkForeignAssetBindings } from "./asset-bindings.mjs";
import { addressSlug, canonicalKey } from "./content-address.mjs";
import { isAddressTuple, ownDocumentSystem, readCanonicalKey, renderAddress } from "./address.mjs";
import { NOTE_SYSTEM } from "./systems.mjs";
import { dictionaryAndTermRows, serializeRows } from "./dictionary-rows.mjs";
import { insertLexicalSections, lexicalSectionsFor } from "./lexical-sections.mjs";
import { isGmNote } from "./note-vocabulary.mjs";
import { attachCitations } from "./word-citations.mjs";
import { assetAddressIndex } from "./art-fields.mjs";
import { namedImages } from "./art-naming.mjs";
import { embedRole } from "./content-embeds.mjs";
import { expandContentTables } from "./content-tables.mjs";
import { clearCheckBuildMarker, writeCheckBuildMarker } from "./check-build.mjs";
import {
    codeRegions,
    FENCE_LINE,
    matchAllOutsideCode,
    parseHeaderArgs,
    replaceOutsideCode,
} from "./code-fences.mjs";
import { PAGE_LIST_LANGUAGE } from "./page-lists.mjs";
import {
    EXPRESSION,
    renderMarkdownExpressions,
    sqlQueriesInMarkdown,
} from "./markdown-expressions.mjs";
import { scanFigures } from "./content-figures.mjs";
import { scanHeadingAttributes } from "./heading-attributes.mjs";
import { eventNoteIndex } from "./event-fields.mjs";
import { derivedSections } from "./derived-sections.mjs";
import { adventureViewSections } from "./adventure-views.mjs";
import { officeBodyKey, officeHolders } from "./office-holders.mjs";
import { inheritDistrictGovernments } from "./holdings.mjs";
import { computeYields, measureLookup } from "./measures.mjs";
import { seatRowOf } from "./settlement-seat.mjs";
// One reader for a note's anchors, shared with the link checker and with the
// builds that emit a link. Re-exported because this is where callers
// have always addressed it.
import { collectAnchors, entryAnchors, eventAnchors } from "./anchors.mjs";
import { NO_SYSTEM } from "./document-subtypes.mjs";

/**
 * The `<system>` a note belongs to when it belongs to none.
 *
 * The specification's word, not this module's: the canonical address carries it
 * in the same position — `harnadventures-none-being-grod` — so the index and
 * the address say "no system" the same way.
 *
 * @type {string}
 */

export { collectAnchors };
import { entriesForNote, foundryIdentities, LEAD_ANCHOR } from "./foundry-entries.mjs";
import { walkMarkdownTree } from "./helpers.mjs";
// The one statement of what an empty body means, shared with the lint and the
// SQL view that derives the ladder from the absence this writes.
import { isStubNote, journalHasContent } from "./note-state.mjs";
import { resolveNoteId } from "./note-ids.mjs";
// The `package:` refusal, so a note declaring one is reported where it is
// rather than as a bare abort.
import { assertNoDeclaredPackage } from "./note-package.mjs";
import { CONFIG_FILENAMES, loadPackConfig } from "./pack-config.mjs";
// The record accessors, which live apart so that a module the compilers load
// can read a record without importing this one and closing a cycle.
// Re-exported because this is where callers have always addressed them.
import {
    authoredFrontmatter,
    DERIVED_KEYS,
    isAssetRecord,
    isNoteRecord,
    isStub,
    noteFile,
    PUBLIC_CULTURE,
    recordPath,
    resolvedCultureSource,
    setResolvedCultureSource,
    sortKeysDeep,
} from "./index-records.mjs";
import { isDraftNote } from "./note-vocabulary.mjs";
// A being's computed `age` — the middle state between an authored override and
// an unknown one — filled in against the package's own declared present before
// a record is built, so the index carries it without the note being written to.
import { applyComputedBeingAge } from "./being-age.mjs";
// An item's knowledgebase category, where its type declares the field that
// states it, filled in the same way.
import { applyDerivedKbcat } from "./derived-kbcat.mjs";
import { normalizeCurrentDate } from "./current-date.mjs";
import { reckoningContext } from "./reckoning-markers.mjs";
import { resolvedDateFields } from "./note-dates.mjs";

export {
    authoredFrontmatter,
    DERIVED_KEYS,
    isAssetRecord,
    isNoteRecord,
    isStub,
    noteFile,
    recordPath,
    sortKeysDeep,
};

/**
 * The address a wikilink writes to reach a note, or `null` when it has none.
 *
 * A wikilink target is an address: `being-aurochs` locally, or
 * `sohl-being-aurochs` from another package (`readQualifier` also accepts
 * `being/aurochs`, the same two fields with a different separator). Both are
 * *partial* addresses — the canonical one this field records is
 * `sohl-sohl-being-aurochs`, and a target that omits the system is matched
 * with that segment wildcarded. Every form is already derivable from `type` and
 * `shortcode`, which every record carries, plus the system the type compiles
 * into — so this field adds no information. What it adds is the *rule*: the
 * lowercasing, the hyphen join and the system lookup live in one place, and a
 * consumer that reimplements them slightly differently gets a lookup that
 * matches nothing and says nothing about why. That is a real failure, not a
 * hypothetical one — it is precisely how a resolver keyed on a bare
 * `type/shortcode` silently misses every canonical
 * `pkg-system-type-shortcode` entry.
 *
 * Derived by the same functions the link manifest and the site build use, so an
 * index cannot disagree with either about where a note lives.
 *
 * @param {Record<string, any>} frontmatter - The note's parsed frontmatter.
 * @param {string} contentPackage - The package the tree compiles as.
 * @returns {{slug: string, canonical: string}|null} `slug` is what goes inside
 *   `[[…]]` within this package; `canonical` is the fully qualified key the
 *   manifest files the note under, carrying the package and the system as well. `null` for a note with no type or no
 *   shortcode, which has no address at all and is stated as such rather than
 *   left for every reader to rediscover.
 */
export function noteAddress(frontmatter, contentPackage) {
    let slug;
    try {
        slug = addressSlug(frontmatter);
    } catch {
        // Unaddressable notes have no canonical address.
        return null;
    }
    return {
        slug,
        canonical: canonicalKey(
            contentPackage,
            ownDocumentSystem(frontmatter.type),
            frontmatter.type,
            frontmatter.shortcode,
        ),
    };
}

/** A malformed authored shortcode cannot identify a note for an exception. */
function diagnosticAddress(frontmatter, contentPackage) {
    if (!contentPackage || !isAddressSegment(String(frontmatter?.shortcode ?? "")))
        return undefined;
    return noteAddress(frontmatter, contentPackage)?.canonical;
}

/**
 * A note's listed name forms reduced to printable 7-bit ASCII, by language.
 *
 * A listed form is a name a reader is at least as likely to reach for as the
 * full one — `Killer Whale` for an orca, a people's own name for the people —
 * so anything searching or completing over the index has to match them too,
 * and needs the same keyboard-typeable form {@link asciiName} gives the full
 * name.
 *
 * Each language keeps its authored order, so a caller can pair an entry with
 * the form it came from. A form that leaves nothing printable behind is
 * dropped rather than left as a hole, and a language left with no form is
 * left out.
 *
 * @param {unknown} name - The note's `name`; may be absent or null.
 * @returns {Record<string, string[]>} Possibly empty, never null: a note
 *   listing no form has an empty map, which a consumer iterating it need not
 *   check first.
 */
export function asciiForms(name) {
    const out = {};
    for (const [code, forms] of nameFormLists(name)) {
        const folded = forms.map((form) => asciiName(form)).filter((form) => form !== null);
        if (folded.length) out[code] = folded;
    }
    return out;
}

/**
 * This note's Foundry addresses, or `null` where it has none.
 *
 * **Derived by the manifest's own code, not a second implementation of it.**
 * {@link module:engine/manifest-emit.entriesForNote} is what the link manifest
 * emits from, and a UUID is a function of the note's `type` and authored `id`
 * plus the pack router — frontmatter and configuration, nothing from a compiled
 * pack — so the index's frontmatter walk already has every input. Deriving it
 * twice is how two artifacts describing one note start disagreeing, which is
 * the failure the merge is meant to end.
 *
 * The shape flattens the manifest's *two* entries for an item note onto the one
 * record the index keeps per note. An item compiles into a document **and** a
 * documentation journal, and both are addressable — so the item's own UUID sits
 * at the top and the journal's beside it under `doc`, with the anchor map that
 * addresses its pages. A note that is itself a journal carries that map
 * directly.
 *
 * Every address is independently optional, exactly as the manifest has it: a
 * note that compiles to no document has no UUID, and inventing one would assert
 * a target that does not exist.
 *
 * @param {object} args - Arguments.
 * @param {object} args.frontmatter - The note's frontmatter.
 * @param {object|null} args.address - Its resolved address, or null.
 * @param {string} args.body - The note body, for anchor discovery.
 * @param {object|null} args.manifest - The manifest context, when available.
 * @returns {object|null} `{ uuid?, anchors?, doc? }`, or null when the note has
 *   no Foundry address at all.
 */
function foundryEntries({ frontmatter, address, body, manifest }) {
    // No address is not an error here — the index records every note, including
    // ones that publish nothing, and the manifest reports that case separately.
    if (!manifest || !address) return null;

    let entries;
    try {
        // The slug, not the address object: the manifest emitter takes the
        // published path as a string and builds its `url` from it.
        entries = entriesForNote(
            frontmatter,
            nameFullOf(frontmatter?.name, frontmatter?.data?.lang) ?? "",
            address.slug,
            body ?? "",
            manifest,
        );
    } catch (error) {
        if (error.located) throw error;
        // A note the manifest cannot address is still a note. The index says so
        // by carrying no `foundry` block rather than by failing the walk.
        return null;
    }
    if (!entries?.length) return null;
    const [own, docEntry] = entries;
    return { own: own ?? null, doc: docEntry ?? null };
}

/**
 * The `foundry` block for one manifest entry, **keyed by the system that
 * compiles it**.
 *
 * A note may declare more than one system — 2,497 of `harn-ensemble`'s carry
 * both a `sohl:` and an `hm3:` block — and each compiles into its *own* Foundry
 * document, of that system's document type, in that system's pack. One `uuid`
 * on the record cannot name two documents, so it named whichever the single
 * shipped map produced and said nothing about the other.
 *
 * Only `sohl` can appear today, because `KNOWN_DOCUMENT_SUBTYPE_MAPS` holds one
 * map, the `hm3/` half being separate. The shape is system-keyed so
 * that adding it is one more key rather than a second breaking change to an
 * artifact consumers have already started reading.
 *
 * **Derived, and a sibling of the authored block rather than inside it.** The
 * uuid could have been synthesized onto `sohl:`/`hm3:` themselves, but those are
 * regions a note *authors*, and {@link DERIVED_KEYS} — which refuses a note that
 * writes over derived data — reaches only the top level. A note authoring
 * `sohl.uuid` would collide silently, which is the failure this index exists to
 * stop rather than to add.
 *
 * @param {object|null} entry - A manifest entry.
 * @param {string} system - The system whose document this is.
 * @returns {object|null} `{ [system]: { uuid?, anchors? } }`, or null when it
 *   addresses nothing.
 */

function foundryBlock(entry, system) {
    if (!entry) return null;
    if (entry.systemUuids && Object.keys(entry.systemUuids).length)
        return Object.fromEntries(
            Object.entries(entry.systemUuids).map(([targetSystem, uuid]) => [
                targetSystem,
                { uuid },
            ]),
        );
    const block = {};
    if (entry.uuid) block.uuid = entry.uuid;
    if (entry.anchors) block.anchors = entry.anchors;
    if (!Object.keys(block).length) return null;
    return { [system || NO_SYSTEM]: block };
}

/**
 * Refuse a note that authors a key the index derives, and say where.
 *
 * **Located, because every reader of the index is now a reporter of this.**
 * With the emitter the only pass building a record, aborting
 * with a bare message was the whole story. Now the link check and the address
 * diff read the index too, and a bare abort in one of them reports *nothing*
 * about the tree — the one malformed note takes every other finding with it,
 * and the reader is handed a stack instead of a line to open. So the error
 * carries `file` and a `position`, and a pass that collects rather than throws
 * can emit `file:line:column: error: …` like any other finding.
 *
 * **`package:` keeps its own words.** It is not a name collision but a field
 * the configuration owns, and the correction is to delete it, not to rename
 * it — which is what {@link module:engine/note-package.assertNoDeclaredPackage}
 * says. Deferring to it means one message for one mistake rather than two that
 * contradict each other about the fix.
 *
 * @param {object} frontmatter - The note's parsed frontmatter.
 * @param {string} relPath - The note's path within the tree, for the message.
 * @param {string} [absPath] - The file, read only on the failing path to locate
 *   the offending key.
 * @param {string} [contentPackage] - The package this tree compiles as.
 * @param {string} [raw] - Source text already read by the caller.
 * @returns {void}
 * @throws {Error} When the note authors a derived key. `file` and `position`
 *   ride on the error.
 */
function assertNoDerivedKeys(frontmatter, relPath, absPath, contentPackage, raw) {
    for (const key of DERIVED_KEYS) {
        if (!Object.hasOwn(frontmatter ?? {}, key)) continue;
        if (key === "package") {
            // Throws with its own wording, and its own position.
            assertNoDeclaredPackage(frontmatter, { absPath, configured: contentPackage, raw });
        }
        const err = new Error(
            `\`${key}:\` is derived by the content index and cannot be ` +
                `authored — rename the frontmatter field`,
        );
        err.file = relPath;
        err.rule = "content.derived-field";
        const address = diagnosticAddress(frontmatter, contentPackage);
        if (address) err.address = address;
        const position =
            absPath ? locateFrontmatterKey(absPath, key, undefined, { raw }) : undefined;
        if (position) err.position = position;
        throw err;
    }
}

/**
 * Build one index record from a note's frontmatter and its place in the tree.
 *
 * The frontmatter as authored, plus what the index derives from it: the package
 * it compiles as, its address, ASCII folds of its name and listed forms, the anchors
 * of its body, its Foundry block, the address of its documentation journal, and
 * where the file sits within the tree.
 *
 * @param {object} options - Options.
 * @param {Record<string, any>} options.frontmatter - The note's parsed frontmatter.
 * @param {string} options.relPath - Its path below the content root, POSIX-separated.
 * @param {string} [options.absPath] - The file, read only on the failing path to
 *   locate the offending key.
 * @param {string} [options.raw] - Source text already read by the caller.
 * @param {string} options.contentPackage - The package the tree compiles as.
 * @param {string} [options.body] - The note's markdown body, for its anchors
 *   and for the one question that decides whether the note publishes a page. A
 *   caller that states no body is stating an empty one, and the note is a stub.
 * @param {number} [options.bodyLine] - The 1-based file line the body starts on.
 * @param {number} [options.bodyColumn] - The 1-based UTF-16 column of its first character.
 * @param {Iterable<string>} [options.nameTypes] - Additional bare name kinds from configured type declarations.
 * @param {object} [options.manifest] - The package manifest, which the Foundry
 *   entries are derived against.
 * @param {object} [options.addressContext] - Address resolution context.
 * @param {object} [options.dateContext] - Calendar conversion context.
 * @param {(address: string) => string|undefined} [options.resolveRole] - From
 *   a picture's address to the role its asset declares, so a figure anchor's
 *   `name` reads `Map 1` rather than `Figure 1` where it is due — see
 *   {@link module:engine/content-figures.scanFigures}.
 * @param {import("./content-session.mjs").ContentSyntax} [options.syntax] - Session scanner projections.
 * @param {import("./content-scripts.mjs").RunContext} [options.runContext] -
 *   The configured languages, which give each run's `lang=` its tag.
 * @param {readonly object[]} [options.assetRecords] - The package's asset
 *   records, which map a body image's pathname to its Address for `namedImages`.
 * @returns {Record<string, any>} The record, keys sorted at every depth. A
 *   **stub** — a note with an empty body, on a type an empty body suppresses —
 *   carries `address` and `anchors` as `null`: it publishes no page, so it
 *   holds no address and offers no anchor. It keeps its `id`, and a `foundry`
 *   block naming every document that was made — which is every document
 *   derived from `data:`, and no journal, because a journal of an empty body
 *   would be empty and is not created.
 * @throws {Error} When the note carries a key this module derives, which would
 *   otherwise be overwritten without a word. `file` and, where the file was
 *   read, `position` ride on the error.
 */
export function buildIndexRecord({
    frontmatter,
    relPath,
    absPath,
    raw,
    contentPackage,
    body,
    bodyLine,
    bodyColumn,
    nameTypes,
    manifest,
    addressContext,
    dateContext,
    resolveRole,
    syntax,
    runContext,
    assetRecords,
}) {
    assertNoDerivedKeys(frontmatter, relPath, absPath, contentPackage, raw);
    // Read before the addresses below are decoded, from the note as authored.
    const images = namedImages({ frontmatter, body, contentPackage, assetRecords });

    const source = body ?? "";
    const scannedSpans = syntax ? syntax(source).spans : scanSpans(source);
    const origin = { raw: raw ?? source, bodyLine, bodyColumn };
    const marked = analyzeNameSpans(rebaseNameSpans(scannedSpans.names, origin), {
        file: absPath ?? relPath,
        types: nameTypes,
    });
    marked.findings.push(
        ...nameRefFindings(
            rebaseNameSpans(
                scannedSpans.spans.filter((span) =>
                    span.attrs.some(([key]) => key === "ref" || key === "addr"),
                ),
                origin,
            ),
            { file: absPath ?? relPath, types: nameTypes },
        ),
    );
    if (marked.findings.length) {
        const findings = marked.findings.map(({ line, column, ...finding }) => ({
            ...finding,
            ...(diagnosticAddress(frontmatter, contentPackage) ?
                { address: diagnosticAddress(frontmatter, contentPackage) }
            :   {}),
            position: {
                ...(line === undefined ? {} : { line }),
                ...(column === undefined ? {} : { column }),
            },
        }));
        throw Object.assign(new Error(findings[0].message), {
            file: findings[0].file,
            position: findings[0].position,
            findings,
        });
    }

    const posix = relPath.split(path.sep).join("/");
    const folder = posix.includes("/") ? posix.slice(0, posix.lastIndexOf("/")) : "";
    try {
        decodeNoteAddresses(frontmatter, addressContext ?? { package: contentPackage });
    } catch (error) {
        error.file = absPath ?? relPath;
        const address = diagnosticAddress(frontmatter, contentPackage);
        if (address) {
            error.address ??= address;
            for (const found of error.findings ?? []) found.address ??= address;
        }
        if (absPath && error.keyPath) {
            const yamlText = (raw ?? rawNote(absPath)).match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1];
            const locate = (/** @type {any} */ found) => {
                const position = positionOfYamlPath(yamlText, found.keyPath, {
                    key: found.addressKey,
                });
                if (position.line) position.line++;
                found.position = position;
            };
            locate(error);
            for (const found of error.findings ?? []) if (found !== error) locate(found);
        }
        throw error;
    }
    const address = noteAddress(frontmatter, contentPackage);
    // Derived from the address the note *would* hold, because a stub still
    // compiles every document derived from `data:` — an unwritten arcane talent
    // is its Item. The one document it has none of is the one that would be
    // empty, and `entriesForNote` withholds that UUID, so this block names
    // nothing that was not made.
    const entries = foundryEntries({
        frontmatter,
        address,
        body,
        manifest: manifest && {
            ...manifest,
            pageSource: { source: body ?? "", file: absPath ?? relPath, bodyLine },
        },
    });
    // A stub — an empty body on a type an empty body suppresses — publishes no
    // page, so it holds no address and offers no anchor to link to. **The
    // absent address is the signal**, and it is the column the table renderer
    // already reads through `_ref`. Everything else the note declares is kept:
    // its file is what the author edits and what every diagnostic names, and
    // its `id` is the identity every diagnostic and every table reads.
    const stub = isStubNote(frontmatter, body);
    const resolvedDates = dateContext ? resolvedDateFields(frontmatter, dateContext) : {};

    return /** @type {Record<string, any>} */ (
        decodeIndexAddresses(
            {
                ...frontmatter,
                // The frontmatter schema accepts an empty data container as an empty map.
                ...((
                    Object.hasOwn(frontmatter, "data") &&
                    (frontmatter.data == null ||
                        (Array.isArray(frontmatter.data) && frontmatter.data.length === 0))
                ) ?
                    { data: {} }
                :   {}),
                ...(Object.keys(resolvedDates).length ? { resolvedDates } : {}),
                package: contentPackage,
                ...(images.length ?
                    { namedImages: images.map((image) => readCanonicalKey(image)) }
                :   {}),
                names: marked.names,
                runs: recordRuns(source, { context: runContext, bodyLine, bodyColumn, syntax }),
                address: stub ? null : address,
                nameAscii: asciiName(frontmatter?.name?.full),
                formsAscii: asciiForms(frontmatter?.name),
                // Each anchor carries the link that reaches it, so a section is
                // addressable from the index without anyone re-deriving how an
                // anchor is spelled — its file line, so an editor can jump
                // there rather than search for the heading — and its kind, so
                // a field accepting only an event can tell one from a heading.
                // The note's events and a scenario's entry ids join the body's
                // anchors: one namespace.
                anchors:
                    stub ? null : (
                        [
                            ...collectAnchors(body, bodyLine, resolveRole, syntax),
                            ...eventAnchors(frontmatter, raw ?? rawNote(absPath)),
                            ...(frontmatter?.type === "scenario" ?
                                entryAnchors(frontmatter, raw ?? rawNote(absPath))
                            :   []),
                        ]
                            .sort((a, b) => (a.line ?? 0) - (b.line ?? 0))
                            .map((a) => ({
                                ...a,
                                link:
                                    address ?
                                        new AddressLink(
                                            readCanonicalKey(address.canonical),
                                            a.slug,
                                            a.kind,
                                        )
                                    :   null,
                            }))
                    ),
                foundry: foundryBlock(entries?.own, ownDocumentSystem(frontmatter?.type)),
                // Forward link to the note's documentation journal, which is its
                // own record. Named rather than nested, because the journal is a
                // separate document with its own address — see `buildDocRecord`.
                documentation: entries?.doc?.key ?? null,
                file: {
                    // Relative to the content root, and deliberately not absolute.
                    // An absolute path is a fact about the machine that built the
                    // index, not about the content: it would differ between two
                    // checkouts of the same tree, so the file would stop being
                    // byte-stable, and a published copy would carry someone's home
                    // directory and be wrong for every reader. Anyone holding the
                    // index knows the root it was built from, and `root + path` is
                    // the absolute form whenever it is wanted.
                    path: posix,
                    folder,
                    name: path.basename(posix, ".md"),
                },
            },
            addressContext ?? { package: contentPackage },
        )
    );
}

/**
 * A note's full text, for the line an event's `id` sits on; `undefined` when
 * there is no file to read, so the line is dropped rather than guessed.
 *
 * @param {string} [absPath] - The note's file.
 * @returns {string|undefined} Its contents.
 */
function rawNote(absPath) {
    if (!absPath || !fs.existsSync(absPath)) return undefined;
    return fs.readFileSync(absPath, "utf8");
}

/**
 * The record for an item note's **documentation journal**.
 *
 * An item note compiles into two documents — the item, and a JournalEntry
 * holding its prose — and the second is a document in its own right: its own
 * canonical `note` address with the authored type, its own UUID and pages.
 * So it gets its own record, and resolving `docaffliction/blkdth` is the same
 * lookup as resolving anything else. Nested inside the item's record it would
 * be the one address in the index reachable only by knowing to look somewhere
 * else, which every consumer would have to special-case.
 *
 * **Lean, and deliberately not the note's frontmatter.** The item's `sohl:`
 * block describes the *item*; copying it onto the journal would assert things
 * about the journal that are not true, and double the file to do it. What the
 * journal has of its own is its addresses, its **id**, its name, and the file
 * it came from — plus `documents`, naming the record it is the documentation
 * for, so the link is navigable in both directions.
 *
 * On the web both addresses resolve to one page — the item note renders as the
 * page that *is* its documentation — so the slug is shared and only the
 * canonical key differs.
 *
 * @param {object} args - Arguments.
 * @param {object} args.frontmatter - The item note's frontmatter.
 * @param {object} args.address - The item's own address.
 * @param {object} args.entry - The manifest's doc entry.
 * @param {object} args.file - The `file` block of the item's record.
 * @param {string} args.contentPackage - The package the note belongs to.
 * @param {Array<object>} args.anchors - The web anchors of the note body.
 * @returns {Record<string, any>} The documentation journal's index record.
 */
function buildDocRecord({ frontmatter, address, entry, file, contentPackage, anchors }) {
    // **The entry names a document only where one was made**, and where it does
    // not, nothing on this record may name one either: no id, no address and no
    // anchors. The record itself stays, because the index records what a note
    // produces and `null` is how it says a document was not produced — the same
    // signal a stub's absent address already is.
    const made = Boolean(entry.uuid);
    return /** @type {Record<string, any>} */ (
        sortKeysDeep({
            package: contentPackage,
            type: frontmatter.type,
            shortcode: frontmatter.shortcode,
            name: frontmatter.name,
            ...(frontmatter.tags ? { tags: frontmatter.tags } : {}),
            // The journal's own `_id`, taken from the entry rather than
            // re-derived: every entry the index gives an identity to publishes
            // both the id and the UUID, computed once by whatever owns that
            // entry's derivation.
            id: made ? entry.id : null,
            nameAscii: asciiName(frontmatter?.name?.full),
            address: made ? { slug: address.slug, canonical: readCanonicalKey(entry.key) } : null,
            // The record this is the documentation *for*. `documentation` is
            // the forward link on that record, so either end reaches the other.
            documents: readCanonicalKey(address.canonical),
            anchors:
                made ?
                    anchors.map((anchor) => ({
                        ...anchor,
                        link: new AddressLink(
                            readCanonicalKey(entry.key),
                            anchor.slug,
                            anchor.kind,
                        ),
                    }))
                :   null,
            foundry: foundryBlock(entry, NOTE_SYSTEM),
            file,
        })
    );
}

/**
 * Give each region that states `data.yield` the `yields` the index derives: its
 * computable crop yields in kilograms per hectare.
 *
 * @param {object[]} records - The index records.
 * @param {object} options - `contentPackage`, `foreignRecord` and the address context.
 */
function attachYields(records, { contentPackage, foreignRecord, addressContext }) {
    const byKey = new Map();
    for (const record of records) {
        if (!isNoteRecord(record) || record.documents || !record.shortcode) continue;
        const key = canonicalKey(
            record.package ?? contentPackage,
            "note",
            record.type,
            record.shortcode,
        );
        if (!byKey.has(key)) byKey.set(key, record);
    }
    const lookup = measureLookup({
        hit: (key) => byKey.get(key) ?? foreignRecord?.(key),
        package: contentPackage,
        types: addressContext?.types ?? new Set(["place", "lore", "affiliation"]),
        packages: addressContext?.packages,
    });
    for (const record of byKey.values()) {
        if (record.type !== "place" || record.subType !== "region") continue;
        if (!Array.isArray(record.data?.yield)) continue;
        const yields = computeYields(record, lookup);
        if (yields.length) record.yields = yields;
    }
}

/**
 * Give each polity whose `data.seat` names a row of its own `data.settlements`
 * list the `seatRow` the index derives: that row's shortcode.
 *
 * `data.seat` itself stays a published Address on every polity, so a column
 * reads one shape; `seatRow` tells a consumer that the Address names a row, not
 * a place note.
 *
 * @param {object[]} records - The index records.
 */
function attachSeatRows(records) {
    for (const record of records) {
        if (!isNoteRecord(record) || record.documents) continue;
        const row = seatRowOf(record, record.package);
        if (row) record.seatRow = row.shortcode;
    }
}

/**
 * Derive every index record belonging to one parsed note.
 * @param {Parameters<typeof buildIndexRecord>[0]} options - Authored note and its context.
 */
export function indexRecordsForNote({
    frontmatter,
    body,
    bodyLine,
    bodyColumn,
    nameTypes,
    relPath,
    absPath,
    raw,
    contentPackage,
    manifest,
    addressContext,
    dateContext,
    resolveRole,
    syntax,
    runContext,
    assetRecords,
}) {
    resolveNoteId(frontmatter, { pkg: contentPackage });
    const record = buildIndexRecord({
        frontmatter,
        body,
        bodyLine,
        bodyColumn,
        nameTypes,
        relPath,
        absPath,
        raw,
        contentPackage,
        manifest,
        addressContext,
        dateContext,
        resolveRole,
        syntax,
        runContext,
        assetRecords,
    });
    const records = [decodeIndexAddresses(record, addressContext ?? { package: contentPackage })];
    const address = noteAddress(frontmatter, contentPackage);
    const doc = foundryEntries({
        frontmatter,
        address,
        body,
        manifest: manifest && {
            ...manifest,
            pageSource: { source: body ?? "", file: absPath ?? relPath, bodyLine },
        },
    })?.doc;
    if (doc?.key && address) {
        records.push(
            buildDocRecord({
                frontmatter,
                address,
                entry: doc,
                file: record.file,
                contentPackage,
                anchors: record.anchors ?? [],
            }),
        );
    }
    return records;
}

/** The `lore` subType that is a culture, and so is its own. */
const CULTURE_SUBTYPE = "culture";

/** The `doc` subTypes whose culture is their own value. */
const OWN_CULTURE_DOC_SUBTYPES = new Set(["settingguide", "racialguide", "chargen"]);

/** The `affiliation` subType that also takes the culture of the places it holds. */
const POLITY_SUBTYPE = "polity";

/** The types whose culture is their own value and nothing else. */
const OWN_CULTURE_TYPES = new Set(["lore", "being", "doc", "vehicle"]);

/** The types that inherit a culture through `data.parents`. */
const INHERITING_TYPES = new Set(["place", "affiliation"]);

/** A resolution that yields no culture. */
const NO_CULTURE = Object.freeze({ culture: undefined, errored: false });

/**
 * The canonical key an Address names, without any anchor.
 *
 * @param {unknown} value - A tuple, an {@link AddressLink}, or anything else.
 * @returns {string|undefined} The key, or `undefined` for a value that is not a
 *   decoded Address.
 */
function addressKey(value) {
    const tuple = value instanceof AddressLink ? value.target : value;
    return isAddressTuple(tuple) ? renderAddress(tuple) : undefined;
}

/**
 * The culture Address a value states, as a tuple.
 *
 * @param {unknown} value - A `data.culture` value.
 * @returns {object|undefined} The tuple, or `undefined` when the value is not a
 *   decoded Address.
 */
function cultureTuple(value) {
    const tuple = value instanceof AddressLink ? value.target : value;
    return isAddressTuple(tuple) ? tuple : undefined;
}

/**
 * Write each note's resolved culture into its record, as `data.culture`.
 *
 * A note's culture is:
 *
 * - its own `data.culture`, when it states one;
 * - for a `lore` note of `subType: culture`, its own canonical Address;
 * - for a `place` or an `affiliation`, else the resolved cultures of its
 *   `data.parents`;
 * - for a `polity` affiliation, else the resolved cultures of its places: its
 *   `data.seat` pooled with every place whose `data.government` names it, as
 *   one set;
 * - else nothing. Beings, setting guides, racial guides, chargen companions
 *   and other lore notes have only their own value; other types and doc
 *   subtypes have none.
 *
 * A parent's culture is its own resolved culture, found recursively; a parent
 * resolving to nothing is ignored, as is one in another package that its index
 * gives none. Sources that agree give that culture. Sources that differ, on a
 * note with no value of its own, give it none and one error finding, at
 * `data.parents`, or for a polity's places at `data.seat`, else at its `data:`
 * line. A note whose parent raised that error treats the parent as resolving to
 * nothing, so a disagreement is reported once, where it is. A cycle resolves to
 * nothing.
 *
 * A parent in another package is read through `foreignRecord`, whose published
 * entry already carries that parent's resolved culture, so a foreign chain is
 * never walked.
 *
 * The record's `data` is replaced by a copy carrying the culture, never
 * assigned into, because the note's parsed frontmatter shares that object. The
 * record's `data.culture` holds the all-notes value. Public output must use
 * the population projection, which substitutes the publicly resolved culture.
 * A note resolving to nothing gains no `culture` key.
 *
 * @param {Array<Record<string, any>>} records - Index records, every Address a
 *   tuple. Records that are not notes are passed over.
 * @param {object} options - Options.
 * @param {string} options.contentPackage - The package the records belong to.
 * @param {string} [options.contentBase] - The content tree, for opening a
 *   conflicting note to locate the finding. Without it a finding names the
 *   note's path within the tree and no position.
 * @param {(key: string) => ({culture?: unknown}|undefined)} [options.foreignRecord] -
 *   Another package's entry for a canonical address. Asked only for an
 *   immediate parent whose package is not this one.
 * @param {object[]} [options.problems] - Receives each conflict as a finding.
 *   Omitted, every conflict is collected and one Error lists them all.
 * @param {Map<string, {raw: string}>} [options.parsed] - Notes already read, keyed by file.
 * @returns {Array<Record<string, any>>} The same records.
 * @throws {Error} When `problems` is omitted and any note's sources disagree.
 */
export function resolveCultures(
    records,
    { contentPackage, contentBase, foreignRecord, problems, parsed },
) {
    return resolveCulturePass(
        records,
        { contentPackage, contentBase, foreignRecord, problems, parsed },
        false,
    );
}

function resolveCulturePass(
    records,
    { contentPackage, contentBase, foreignRecord, problems, parsed },
    publicPass,
) {
    let projected;
    if (!publicPass) {
        // Remove private relationships and substitute any recorded public culture.
        projected = records.map((record) => {
            const data = record.data;
            if (!data || typeof data !== "object" || Array.isArray(data)) return { ...record };
            const visible = { ...data };
            if (Object.hasOwn(record, PUBLIC_CULTURE)) {
                if (record[PUBLIC_CULTURE] === undefined) delete visible.culture;
                else visible.culture = record[PUBLIC_CULTURE];
            }
            for (const key of ["seat", "government"])
                if (hasSpoilerMarker(visible[key])) delete visible[key];
            return { ...record, data: visible };
        });
        resolveCulturePass(
            projected,
            {
                contentPackage,
                foreignRecord:
                    foreignRecord &&
                    ((key) => {
                        const record = foreignRecord(key);
                        return record && !isGmNote(record) ? record : undefined;
                    }),
                problems: [],
            },
            true,
        );
    }
    // Each note under every key a link may name it by: its record's canonical
    // address, and its page address in the `note` system, which is what a
    // `data.parents`, `data.seat` or `data.government` link names.
    const notes = new Map();
    const pageKey = new Map();
    for (const record of records) {
        if (!isNoteRecord(record) || !isAddressSegment(String(record.shortcode ?? ""))) continue;
        const page = canonicalKey(contentPackage, NOTE_SYSTEM, record.type, record.shortcode);
        const own =
            record.address ?
                addressKey(record.address.canonical)
            :   noteAddress(record, contentPackage)?.canonical;
        pageKey.set(record, page);
        if (!publicPass || !isGmNote(record))
            for (const key of [page, own]) if (key && !notes.has(key)) notes.set(key, record);
    }
    const recordOf = (value) => notes.get(addressKey(value));

    // The places each polity governs, read once from the places that name it.
    const governed = new Map();
    for (const record of pageKey.keys()) {
        if (record.type !== "place" || (publicPass && isGmNote(record))) continue;
        const polity = recordOf(referenceValue(record.data?.government));
        if (!polity) continue;
        if (!governed.has(polity)) governed.set(polity, []);
        governed.get(polity).push(record);
    }

    const memo = new Map();
    const inProgress = new Set();
    const findings = [];

    /**
     * A source Address's culture: a local note's resolved one, or the one a
     * foreign entry publishes. A foreign item type is published under its
     * system's address as well as its page's, so both are asked for.
     *
     * @param {unknown} value - The Address.
     * @returns {object|undefined} The culture tuple.
     */
    const cultureThrough = (value) => {
        const key = addressKey(value);
        if (!key) return undefined;
        const tuple = value instanceof AddressLink ? value.target : value;
        if (tuple.package === contentPackage) {
            const record = recordOf(tuple);
            return record ? resolve(record).culture : undefined;
        }
        if (!foreignRecord) return undefined;
        const entry =
            foreignRecord(key) ??
            foreignRecord(
                canonicalKey(
                    tuple.package,
                    ownDocumentSystem(tuple.type),
                    tuple.type,
                    tuple.shortcode,
                ),
            );
        return cultureTuple(entry?.culture);
    };

    /**
     * Agree the cultures of a set of sources.
     *
     * @param {Array<unknown>} sources - Addresses, in the order they are named.
     * @returns {{culture?: object, distinct: Array<{key: string, via: unknown}>}}
     *   The one culture they agree on, or each distinct culture with the first
     *   source it came through.
     */
    const agree = (sources) => {
        const distinct = new Map();
        for (const source of sources) {
            const culture = cultureThrough(source);
            const key = addressKey(culture);
            if (key && !distinct.has(key)) distinct.set(key, { culture, via: source });
        }
        const list = [...distinct].map(([key, { culture, via }]) => ({ key, culture, via }));
        return { culture: list.length === 1 ? list[0].culture : undefined, distinct: list };
    };

    /**
     * Report a disagreement on one note.
     *
     * @param {Record<string, any>} record - The note.
     * @param {string[]} keyPath - Where the disagreement is written.
     * @param {string} subject - What disagrees, as the message opens.
     * @param {Array<{key: string, via: unknown}>} distinct - The cultures and
     *   their sources.
     * @returns {{culture: undefined, errored: true}} The resolution.
     */
    const conflict = (record, keyPath, subject, distinct) => {
        const file = contentBase ? noteFile(contentBase, record) : record.file?.path;
        const raw = parsed?.get(file)?.raw ?? (contentBase ? rawNote(file) : undefined);
        let position = positionOfFrontmatterPath(raw, keyPath, { key: true });
        if (position.line === undefined && keyPath.length > 1)
            position = positionOfFrontmatterPath(raw, ["data"], { key: true });
        const via = (value) => {
            const tuple = value instanceof AddressLink ? value.target : value;
            return tuple.package === contentPackage ? tuple.shortcode : addressKey(tuple);
        };
        const named = distinct.map(({ key, via: source }) => `${key} via ${via(source)}`);
        findings.push({
            file,
            ...position,
            severity: "error",
            rule: "content.culture-conflict",
            ...(diagnosticAddress(record, contentPackage) ?
                { address: diagnosticAddress(record, contentPackage) }
            :   {}),
            message:
                `${subject} resolve to different cultures (${named.join(", ")}); ` +
                `state data.culture`,
        });
        return { culture: undefined, errored: true };
    };

    /**
     * One note's resolution, by the rules above.
     *
     * @param {Record<string, any>} record - The note's record.
     * @returns {{culture?: object, errored: boolean, source?: {record: object, path: Array<string|number>}}} Its culture, authored derivation and conflict state.
     */
    const resolveRecord = (record) => {
        const type = String(record.type ?? "");
        const subType = String(record.subType ?? "").toLowerCase();
        if (type === "lore" && subType === CULTURE_SUBTYPE)
            return { culture: readCanonicalKey(pageKey.get(record)), errored: false };
        if (!OWN_CULTURE_TYPES.has(type) && !INHERITING_TYPES.has(type)) return NO_CULTURE;
        if (type === "doc" && !OWN_CULTURE_DOC_SUBTYPES.has(subType)) return NO_CULTURE;
        const own = cultureTuple(record.data?.culture);
        if (own) return { culture: own, errored: false, source: resolvedCultureSource(record) };
        if (!INHERITING_TYPES.has(type)) return NO_CULTURE;

        const parents = Array.isArray(record.data?.parents) ? record.data.parents : [];
        const fromParents = agree(parents);
        if (fromParents.distinct.length > 1)
            return conflict(record, ["data", "parents"], "data.parents", fromParents.distinct);
        if (fromParents.culture)
            return {
                culture: fromParents.culture,
                errored: false,
                source: {
                    record,
                    path: ["data", "parents", parents.indexOf(fromParents.distinct[0].via)],
                },
            };

        if (type !== "affiliation" || subType !== POLITY_SUBTYPE) return NO_CULTURE;
        const seatRef = referenceValue(record.data?.seat);
        // A seat that names a row of the polity's own list is no place, so it
        // contributes no culture.
        const seat =
            addressKey(seatRef) && !seatRowOf(record, record.package) ? seatRef : undefined;
        const seatRecord = seat ? recordOf(seat) : undefined;
        const places = [
            ...(seat ? [seat] : []),
            ...(governed.get(record) ?? [])
                .filter((place) => place !== seatRecord)
                .map((place) => pageKey.get(place))
                .sort()
                .map((key) => readCanonicalKey(key)),
        ];
        const fromPlaces = agree(places);
        if (fromPlaces.distinct.length > 1)
            return conflict(
                record,
                seat ? ["data", "seat"] : ["data"],
                seat ?
                    "data.seat and the places this polity governs"
                :   "the places this polity governs",
                fromPlaces.distinct,
            );
        if (!fromPlaces.culture) return NO_CULTURE;
        const via = fromPlaces.distinct[0].via;
        const place = recordOf(via);
        const source =
            addressKey(via) === addressKey(seat) ?
                {
                    record,
                    path: [
                        "data",
                        "seat",
                        ...(isSpoilerReference(record.data?.seat) ? ["ref"] : []),
                    ],
                }
            :   (resolve(place).source ?? { record: place, path: ["data", "culture"] });
        return { culture: fromPlaces.culture, errored: false, source };
    };

    /**
     * A local note's resolution, memoised; a note already being resolved is a
     * cycle and resolves to nothing.
     *
     * @param {Record<string, any>} record - The note's record.
     * @returns {{culture?: object, errored: boolean, source?: {record: object, path: Array<string|number>}}} Its culture, authored derivation and conflict state.
     */
    const resolve = (record) => {
        if (memo.has(record)) return memo.get(record);
        if (inProgress.has(record)) return NO_CULTURE;
        inProgress.add(record);
        const result = resolveRecord(record);
        inProgress.delete(record);
        memo.set(record, result);
        return result;
    };

    // Walked in address order, so which note of a cycle is met first is a fact
    // about the content rather than about directory-read order.
    const ordered = [...pageKey].sort(([, a], [, b]) =>
        a < b ? -1
        : a > b ? 1
        : 0,
    );
    for (const [record] of ordered) {
        const { culture, source } = resolve(record);
        if (culture && addressKey(culture) !== addressKey(record.data?.culture))
            record.data = { ...record.data, culture };
        if (source) setResolvedCultureSource(record, source);
    }

    if (projected)
        for (let i = 0; i < records.length; i++) {
            if (!isNoteRecord(records[i])) continue;
            const publicCulture = projected[i].data?.culture;
            if (addressKey(publicCulture) !== addressKey(records[i].data?.culture))
                records[i][PUBLIC_CULTURE] = publicCulture;
            else delete records[i][PUBLIC_CULTURE];
        }

    findings.sort(
        (a, b) =>
            String(a.file).localeCompare(String(b.file), "en") ||
            (a.line ?? 0) - (b.line ?? 0) ||
            (a.column ?? 0) - (b.column ?? 0),
    );
    if (problems) problems.push(...findings);
    else if (findings.length)
        // Each line already starts with its path, so it is printed unprefixed.
        throw Object.assign(new Error(findings.map(formatDiagnostic).join("\n")), {
            located: true,
        });
    return records;
}

/**
 * Read a content tree into index records, in the order they will be written.
 *
 * An item note yields two records — the item, and the documentation journal
 * that is a document in its own right.
 *
 * **The asset roots are walked in the same pass.** A package's addressable files
 * sit beside `content/` rather than inside it, and they publish into the same
 * index under the same address grammar — so there is no second walk, no second
 * artifact, and no notion of an "art module" anywhere in the toolchain. A
 * package whose tree holds only assets is one by consequence.
 *
 * @param {string} contentBase - The content tree to walk.
 * @param {object} options - Options.
 * @param {string} options.contentPackage - The package the tree compiles as.
 * @param {readonly string[]} options.skipDirectories - The walk's scope, stated
 *   by the caller. An absent one is the caller's omission, and
 *   {@link module:engine/helpers.walkMarkdownTree} throws on it.
 * @param {string} [options.assetsBase] - The package's asset directory, holding
 *   the three asset roots. Omitted, no asset is indexed — which is what a caller
 *   walking a bare content fixture wants, and what an asset-free package gets
 *   anyway.
 * @param {Record<string, any>[]} [options.masterRecords] - Prepared private-master asset records.
 * @param {object[]} [options.warnings] - Receives nonfatal findings: asset
 *   findings, and a `name.full` that repeats the name in the note's language.
 * @param {object} [options.manifest] - The package manifest, which the Foundry
 *   entries are derived against.
 * @param {object} [options.addressContext] - Address resolution context.
 * @param {object[]} [options.problems] - Supplied by a **reader**: a note that
 *   cannot be recorded is pushed here as a diagnostic and skipped. Omitted, the
 *   note throws — the contract the emitter needs, since an index missing a note
 *   asserts that it does not exist. The same holds for a culture conflict: a
 *   reader receives each as a finding, and the emitter throws once, listing
 *   every one.
 * @param {string} [options.currentDate="720.1"] - Setting-wide neutral current date.
 * @param {string} [options.defaultCalendar] - The calendar of last resort, a
 *   calendar note's shortcode; see {@link module:engine/note-calendars}.
 * @param {string} [options.configFile] - The configuration file, where an
 *   unknown `defaultCalendar` is reported.
 * @param {string} [options.rootDir] - Consumer package root for loading installed
 *   encodings when filling language native-writing defaults.
 * @param {{url: string, sha256: string}|null} [options.fonts] - The fonts zip
 *   the configuration pins, whose extraction supplies the faces.
 * @param {string} [options.metadataCache] - The metadata cache the pinned
 *   fonts are extracted under; required with `fonts`.
 * @param {Readonly<Record<string, {tag: string}>>} [options.languages] - The
 *   configured languages, which give each run's `lang=` its tag.
 * @param {(key: string) => (Record<string, any>|undefined)} [options.foreignRecord] -
 *   Another package's indexed entry for a canonical address, including item defaults.
 * @param {Map<string, {body: string, frontmatter: object|null, raw: string, bodyLine?: number, bodyColumn?: number}>} [options.parsed] -
 *   Filled with each note's source text, body coordinates and frontmatter as
 *   authored, keyed by file, for reuse throughout the command.
 * @param {Map<string, {raw: string}>} [options.sources] - Selected captured source strings.
 * @param {import("./content-session.mjs").ContentSyntax} [options.syntax] - Session scanner projections.
 * @param {Iterable<string>} [options.nameTypes] - Additional bare name kinds from configured type declarations.
 * @param {ReturnType<typeof import("./content-timings.mjs").createContentTimings>} [options.timings] -
 *   Invocation stage accounting, which records each phase of the derivation.
 * @param {NoteDerivationCache} [options.cache] - Earlier work to answer from:
 *   each note's parse, and the records derived from one note alone, which
 *   depend on that note and on the context the tree gives every note (the
 *   setting date and calendars, the addresses the notes declare, the asset
 *   records, the address context and the configured kinds). Not consulted
 *   for the records when `syntax` is given. Every pass that reads the whole
 *   tree runs whatever the cache holds.
 * @param {readonly string[]} [options.requiredModules] - The content packages
 *   this package requires as modules, published on the package's own record.
 * @param {import("./derived-kbcat.mjs").ItemFieldTables} [options.itemFieldTables] -
 *   The configured item field tables, from which a note's knowledgebase
 *   category is derived where its type declares the field that states it.
 *   Absent, no category is derived.
 * @returns {Array<Record<string, any>>} The records, in a total order that does
 *   not depend on directory-read order.
 */
export function collectContentIndex(
    contentBase,
    {
        contentPackage,
        currentDate,
        defaultCalendar,
        configFile,
        rootDir,
        fonts,
        metadataCache,
        languages,
        skipDirectories,
        assetsBase,
        manifest,
        problems,
        addressContext,
        foreignRecord,
        parsed = new Map(),
        sources,
        syntax,
        nameTypes,
        timings,
        cache,
        requiredModules = [],
        masterRecords,
        assetRecords: suppliedAssetRecords,
        warnings,
        itemFieldTables,
    },
) {
    // Each phase runs until the next begins; the caller's stage closes the last.
    let phaseEnd;
    const phase = (name) => {
        phaseEnd?.();
        phaseEnd = timings?.start(name);
    };
    phase("index read");
    const records = [];
    // Passed through rather than defaulted away: an absent scope is the
    // caller's omission, and `walkMarkdownTree` says so. No record reads a
    // note's rendered description, so none is rendered.
    const walkOpts = { skipDirectories, sources, renderDescription: false, parse: cache?.parse };

    // A package may ship assets and no notes at all, in which case there is no
    // tree to walk and the index is its asset records. The caller decides
    // whether an absent tree is a mistake; by the time the walk is reached it
    // is simply a package with nothing to compile.
    // Materialize parsed notes once for shared calendar and source context.
    const notes = fs.existsSync(contentBase) ? [...walkMarkdownTree(contentBase, walkOpts)] : [];
    const parsedNotes = [];
    for (const note of notes) {
        if (!note.parseError) {
            parsedNotes.push(note);
            continue;
        }
        const problem = {
            file: note.absPath,
            ...(note.parseError.line === undefined ? {} : { line: note.parseError.line }),
            ...(note.parseError.column === undefined ? {} : { column: note.parseError.column }),
            severity: "error",
            rule: "content.frontmatter-parse",
            message: note.parseError.message,
        };
        if (!problems) {
            const error = new Error(problem.message);
            error.file = problem.file;
            error.position = {
                ...(problem.line === undefined ? {} : { line: problem.line }),
                ...(problem.column === undefined ? {} : { column: problem.column }),
            };
            error.keyPath = [];
            error.rule = problem.rule;
            throw error;
        }
        problems.push(problem);
    }

    // Every derived age and recurring event uses the same configured date.
    const present = normalizeCurrentDate(currentDate);
    // Carried on the same context `resolvedDateFields` reads: a recurring
    // event's `next` is computed against this present exactly as a being's
    // `age` already is, above.
    const dates = {
        ...reckoningContext({
            notes: parsedNotes.map((n) => n.frontmatter),
            contentPackage,
            config: { defaultCalendar },
        }),
        present,
    };

    // Walked ahead of the notes, rather than after them as the records
    // themselves are emitted: a note's anchors are collected below, and a
    // figure fence's `map` counter needs this package's own asset roles
    // before the first note is read, the same precedent the book's own
    // cross-file numbering sets. A package with no `assetsBase` resolves no
    // role, which is the one it would have resolved anyway.
    const assetRecords =
        assetsBase ?
            collectAssetRecords(assetsBase, {
                contentPackage,
                problems,
                masterRecords,
                warnings,
                assetRecords: suppliedAssetRecords,
            })
        :   [];
    const assetIndex = assetAddressIndex(assetRecords, { config: { contentPackage } });
    const resolveRole = (address) => embedRole(assetIndex, address);
    const decodeContext = withDeclaredAddresses(
        addressContext ?? { package: contentPackage },
        parsedNotes,
        contentPackage,
    );
    // Everything the tree gives each note's own records, so a cached note's
    // records are reused only where none of it moved.
    const referenceName = sourceReferenceNames(
        parsedNotes.map((note) => note.frontmatter),
        {
            contentPackage,
            docEntryTypes: manifest?.docEntryTypes,
            addressContext: manifest?.addressContext ?? addressContext,
            packages: manifest?.packages,
            noIndexPackages: manifest?.noIndexPackages,
            foreignReferences: manifest?.foreignReferences,
        },
    );
    const noteContext =
        cache && !syntax ?
            cache.context({
                dates,
                assetRecords,
                declared: parsedNotes
                    .map(({ frontmatter: fm }) => `${fm?.type}\0${fm?.shortcode}`)
                    .sort(),
                addressContext: Object.entries(addressContext ?? { package: contentPackage })
                    .filter(([, value]) => typeof value !== "function")
                    .sort(([a], [b]) =>
                        a < b ? -1
                        : a > b ? 1
                        : 0,
                    ),
                contentPackage,
                languages,
                referenceNames: parsedNotes.map(({ frontmatter: fm }) => [
                    fm?.type,
                    fm?.shortcode,
                    fm?.name,
                ]),
                manifest,
                nameTypes: nameTypes ? [...nameTypes] : undefined,
            })
        :   undefined;

    // Each recorded note with its body, for the words its prose cites.
    phase("index notes");
    const bodies = [];
    for (const { frontmatter, body, bodyLine, bodyColumn, raw, absPath } of parsedNotes) {
        // Before the index derives anything onto the frontmatter, so a later
        // pass reads the note as authored.
        parsed.set(absPath, {
            body,
            bodyLine,
            bodyColumn,
            raw,
            frontmatter: structuredClone(frontmatter),
        });
        const fm = frontmatter ?? {};
        applyComputedBeingAge(fm, present, dates);
        applyDerivedKbcat(fm, itemFieldTables);
        const relPath = path.relative(contentBase, absPath);
        try {
            const derive = () =>
                indexRecordsForNote({
                    frontmatter: fm,
                    relPath,
                    absPath,
                    raw,
                    contentPackage,
                    body,
                    bodyLine,
                    bodyColumn,
                    nameTypes,
                    manifest: manifest && { ...manifest, referenceName },
                    addressContext: decodeContext,
                    dateContext: dates,
                    resolveRole,
                    syntax,
                    runContext: { languages },
                    assetRecords,
                });
            const made = cache ? cache.records(absPath, noteContext, derive) : derive();
            records.push(...made);
            bodies.push({ record: made[0], body });
        } catch (err) {
            if (fm.shortcode && !isAddressSegment(fm.shortcode) && err.keyPath) {
                const yamlText = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1];
                const position = positionOfYamlPath(yamlText, ["shortcode"]);
                if (position.line) position.line++;
                const shortcodeError = Object.assign(
                    new Error(
                        `shortcode "${fm.shortcode}" is not strictly alphanumeric — lowercase letters and digits only`,
                    ),
                    {
                        file: absPath,
                        keyPath: ["shortcode"],
                        position,
                        rule: "content.note-shortcode",
                        identity: { type: fm.type, shortcode: fm.shortcode },
                    },
                );
                const independent = (err.findings ?? [err]).filter(
                    (finding) =>
                        !(
                            (finding.keyPath?.length === 1 &&
                                ["documentation", "documents"].includes(finding.keyPath[0])) ||
                            (finding.keyPath?.length === 2 &&
                                finding.keyPath[0] === "address" &&
                                finding.keyPath[1] === "canonical")
                        ),
                );
                shortcodeError.findings = [shortcodeError, ...independent];
                err = shortcodeError;
            }
            err.file = absPath;
            // No `problems` array means the caller wants the old contract: a
            // note that cannot be recorded fails the derivation outright, which
            // is right for the *emitter* — an index quietly missing a note
            // would state that the note does not exist.
            if (!problems) throw err;
            // A reader, by contrast, reports it and carries on: one malformed
            // note must not take every other finding in the tree with it. A
            // decode that refused several values reports each at its own
            // position.
            if (err.findings?.length) {
                for (const found of err.findings)
                    problems.push({
                        file: absPath,
                        recordMissing: true,
                        ...(found.position ?? {}),
                        severity: "error",
                        ...(found.rule ? { rule: found.rule } : {}),
                        ...(found.identity ? { identity: found.identity } : {}),
                        ...(diagnosticAddress(fm, contentPackage) ?
                            { address: diagnosticAddress(fm, contentPackage) }
                        :   {}),
                        message: String(found.message),
                    });
                continue;
            }
            problems.push({
                file: absPath,
                recordMissing: true,
                ...(err.position ?? {}),
                severity: "error",
                ...(err.rule ? { rule: err.rule } : {}),
                ...(diagnosticAddress(fm, contentPackage) ?
                    { address: err.address ?? diagnosticAddress(fm, contentPackage) }
                :   {}),
                message: String(err.message),
                ...(err.identity ? { identity: err.identity } : {}),
            });
            continue;
        }
    }

    // The words each note's prose cites, read once every language's words
    // are recorded; the index keeps the citing Addresses and no text.
    phase("index citations");
    attachCitations(records, bodies);

    const itemNotes = new Map(
        records
            .filter(
                (record) =>
                    isNoteRecord(record) && isAddressSegment(String(record.shortcode ?? "")),
            )
            .map((record) => [
                canonicalKey(contentPackage, NOTE_SYSTEM, record.type, record.shortcode),
                record,
            ]),
    );
    for (const record of records) {
        if (!isNoteRecord(record) || !Array.isArray(record.data?.items)) continue;
        record.authoredItems = record.data.items;
        record.data = {
            ...record.data,
            items: record.data.items.map((entry) => {
                const key = addressKey(entry?.model);
                if (!key) return entry;
                const tuple = entry.model instanceof AddressLink ? entry.model.target : entry.model;
                const model =
                    itemNotes.get(key) ??
                    foreignRecord?.(key) ??
                    foreignRecord?.(
                        canonicalKey(
                            tuple.package,
                            ownDocumentSystem(tuple.type),
                            tuple.type,
                            tuple.shortcode,
                        ),
                    );
                return resolveItemDefaults(entry, model);
            }),
        };
    }

    // A run marked with a language alone takes its language's script, which
    // is read once every language note is recorded.
    phase("index encoding runs");
    fillEncodingRuns(records, {
        languages,
        contentPackage,
        rootDir,
        fonts,
        paths: { metadataCache },
    });

    // Every note record exists and every Address in it is a tuple, so a parent
    // is found by its canonical address. Before the sort, which reads nothing
    // the pass writes. Calendars first: they read the culture a note states,
    // which the culture pass then replaces with the one it resolves.
    phase("index calendars and cultures");
    resolveNoteCalendars(records, {
        contentPackage,
        defaultCalendar,
        configFile,
        contentBase,
        foreignRecord,
        problems,
        parsed,
    });
    // Languages read the culture a note states, as calendars do.
    resolveNoteLanguages(records, {
        contentPackage,
        languages,
        contentBase,
        foreignRecord,
        problems,
        parsed,
    });
    // A note that leaves `name.full` out prints the form in its language, read
    // once every note's language is resolved.
    synthesizeNameFulls(records, { contentBase, problems, warnings, parsed, languages });
    // Link labels from here on read the records, as the compile does, so a
    // name derived from an inherited language labels a link the same way in
    // the index and in the pack.
    const recordReferenceName = sourceReferenceNames(records.filter(isNoteRecord), {
        contentPackage,
        docEntryTypes: manifest?.docEntryTypes,
        addressContext: manifest?.addressContext ?? addressContext,
        packages: manifest?.packages,
        noIndexPackages: manifest?.noIndexPackages,
        foreignReferences: manifest?.foreignReferences,
    });
    if (manifest)
        refreshSpoilerFoundryBlocks(records, {
            contentBase,
            contentPackage,
            manifest,
            parsed,
            firstPassReferenceName: referenceName,
            referenceName: recordReferenceName,
        });
    resolveCultures(records, { contentPackage, contentBase, foreignRecord, problems, parsed });
    // A district stating no government falls under its parent's.
    inheritDistrictGovernments(records, { foreignRecord });
    attachYields(records, { contentPackage, foreignRecord, addressContext });
    attachSeatRows(records);
    const cultureNotes = records
        .filter((record) => isNoteRecord(record) && record.type === "lore")
        .map((record) => ({
            fm: record,
            file: noteFile(contentBase, record),
            raw: parsed.get(noteFile(contentBase, record)).raw,
        }));
    const cultureByKey = new Map(
        cultureNotes.map((note) => [
            canonicalKey(contentPackage, "note", "lore", note.fm.shortcode),
            note,
        ]),
    );
    const inheritance = cultureInheritance({
        contentPackage,
        notes: cultureNotes,
        addressHit: (key) => cultureByKey.get(key) ?? foreignRecord?.(key),
    });
    const cultureWarnings = inheritance.findings.filter((finding) => !isErrorFinding(finding));
    reportCultureParents(inheritance.findings.filter(isErrorFinding), problems);
    if (warnings) warnings.push(...cultureWarnings);
    else reportCultureParents(cultureWarnings);
    for (const [note, inherited] of inheritance.values)
        if (Object.keys(inherited).length) note.fm.data = { ...note.fm.data, ...inherited };

    // An office's holders are the living beings naming it, read once every
    // being is recorded. A public body lists only public beings, as its page
    // does; no body lists a membership marked secret, since the index is
    // published.
    phase("index office holders");
    const publicHolders = officeHolders(records, "public");
    for (const record of records) {
        if (!isNoteRecord(record) || record.type !== "affiliation") continue;
        const held = publicHolders.get(officeBodyKey(record));
        if (!held) continue;
        record.officeHolders = [...held].map(([office, holders]) => ({
            office,
            holders: holders.map((being) =>
                readCanonicalKey(canonicalKey(being.package, "note", "being", being.shortcode)),
            ),
        }));
    }

    // Automatic lexical sections require only the recorded frontmatter. Their
    // published anchors and journal targets therefore use the same pure body
    // projection as the surfaces, without making the index emitter async.
    // Public notes resolve providers in their audience, including lineage
    // through hidden languages, just as their build does.
    phase("index lexical sections");
    const visible = records.filter((record) => !isGmNote(record));
    const publicSections = lexicalSectionsFor(visible, records);
    const webSections = lexicalSectionsFor(records, records);
    const allSections = lexicalSectionsFor(records, records, { audience: "all" });
    for (const { record, body } of bodies) {
        const key = canonicalKey(contentPackage, "note", record.type, record.shortcode);
        const sections = webSections.get(key);
        if (!sections) continue;
        const expanded = insertLexicalSections(body, sections, { syntax });
        const native = insertLexicalSections(
            body,
            (isGmNote(record) ? allSections : publicSections).get(key),
            { syntax },
        );
        const file = noteFile(contentBase, record);
        projectPublicationBody(records, record, expanded.markdown, {
            contentPackage,
            manifest,
            resolveRole,
            foundryBody: native.markdown,
            pageSource: {
                ...native,
                source: body,
                file,
                bodyLine: parsed.get(file)?.bodyLine,
                referenceName: (target) =>
                    target ? recordReferenceName(target) : record.name?.full,
            },
            syntax,
        });
    }

    // Sorted at every depth like a note's record, and for the same reason: the
    // declaration order of the `asset` fields is a fact about the emitter, not
    // about the content, and the artifact is meant to be byte-identical across
    // two runs over an unchanged tree. Collected above, ahead of the notes —
    // see `resolveRole` — rather than walked a second time here.
    // The package publishes the modules it requires once, so a package listing
    // its items follows the chain of required modules from the index whether or
    // not an intermediate module holds item notes.
    if (requiredModules.length)
        records.push({ package: contentPackage, packageModules: [...requiredModules].sort() });

    phase("index order");
    for (const record of assetRecords) {
        records.push(
            copyArtSource(record, /** @type {Record<string, any>} */ (sortKeysDeep(record))),
        );
    }

    // Source path, then the canonical address, then the note id. The walk
    // yields in directory-read order, which is not a fact about the content,
    // and a rebuild that reordered lines would make every regeneration look
    // like a change. The address comes before the id because an item note's two
    // records share a file and carry two different ids — ordering on the id
    // first would sort the documentation against the item it documents by a
    // pair of hashes, which is no order at all.
    //
    // The path is read through {@link recordPath} because the two record shapes
    // state it differently — a note names the `.md` it was parsed from, an asset
    // the file it *is* — and both are paths within the package, so one order
    // covers them.
    records.sort(
        (a, b) =>
            recordPath(a).localeCompare(recordPath(b), "en") ||
            String(encodeAddresses(a.address?.canonical) ?? "").localeCompare(
                String(encodeAddresses(b.address?.canonical) ?? ""),
                "en",
            ) ||
            String(a.id ?? "").localeCompare(String(b.id ?? ""), "en"),
    );
    const decoded = records.map((record) =>
        copyArtSource(
            record,
            decodeIndexAddresses(record, addressContext ?? { package: contentPackage }),
        ),
    );
    const chargenSource = (record) => {
        const file = contentBase ? noteFile(contentBase, record) : record.file?.path;
        return { fm: record, file, raw: parsed?.get(file)?.raw ?? "" };
    };
    const chargenNotes = new Map(
        decoded
            .filter(isNoteRecord)
            .map((record) => [
                canonicalKey(record.package, NOTE_SYSTEM, record.type, record.shortcode),
                chargenSource(record),
            ]),
    );
    for (const record of decoded.filter(isNoteRecord)) {
        const canonical = encodeAddresses(record.address?.canonical);
        if (typeof canonical === "string") chargenNotes.set(canonical, chargenSource(record));
    }
    const chargenIndex = {
        contentPackage,
        types: addressContext?.types,
        packages: addressContext?.packages,
        addressHit: (key) => chargenNotes.get(key) ?? foreignRecord?.(key),
    };
    const chargenFindings = [];
    for (const record of decoded) {
        if (!isNoteRecord(record)) continue;
        const normalize =
            record.type === "lore" && record.subType === "culture" ? normalizeOccupations
            : record.type === "doc" && record.subType === "chargen" ? normalizeChargen
            : null;
        if (!normalize) continue;
        const source = chargenSource(record);
        const result = normalize(source, { index: chargenIndex });
        chargenFindings.push(...result.findings);
        if (!result.findings.some(isErrorFinding)) {
            const { findings, hidden, ...data } = result;
            record.chargen = data;
        }
        const publicResult = normalize(source, {
            index: chargenIndex,
            isPublic: (source) =>
                !isGmNote(source.fm ?? source) && !isDraftNote(source.fm ?? source),
        });
        if (!publicResult.hidden && !publicResult.findings.some(isErrorFinding)) {
            const { findings, hidden, ...data } = publicResult;
            record.publicChargen = data;
        }
        if (!publicResult.hidden) chargenFindings.push(...publicResult.findings);
    }
    const seenChargenFindings = new Set();
    const uniqueChargenFindings = chargenFindings.filter((finding) => {
        const key = JSON.stringify([finding.file, finding.keyPath, finding.rule, finding.message]);
        if (seenChargenFindings.has(key)) return false;
        seenChargenFindings.add(key);
        return true;
    });
    const chargenErrors = uniqueChargenFindings.filter(isErrorFinding);
    const chargenWarnings = uniqueChargenFindings.filter((finding) => !isErrorFinding(finding));
    if (problems) problems.push(...chargenErrors);
    else publicationProblems(chargenErrors);
    if (warnings) warnings.push(...chargenWarnings);
    else publicationProblems(chargenWarnings);
    phaseEnd?.();
    return decoded;
}

/**
 * Derive the Foundry blocks of private journals again where a name the first
 * pass could not know reaches them.
 *
 * A private journal's page ids are seeded from its page names, and a page
 * names a link with an empty label by its target's `name.full`. The first
 * pass reads each note's frontmatter alone, so a `name.full` derived from an
 * inherited language is unknown to it, while the compile reads the record
 * that carries it. A private journal is derived again from the records when
 * its own derived name differs from what its frontmatter gives, or when a
 * link in its body takes a different label from the records than it took in
 * the first pass; an item's documentation journal is derived with it. Every
 * other journal keeps its first-pass block, cached or not, so the index and
 * the compiled pack publish the same page ids.
 *
 * @param {Array<Record<string, any>>} records - Index records, after
 *   {@link synthesizeNameFulls}.
 * @param {object} options - Options.
 * @param {string} options.contentBase - The content tree.
 * @param {string} options.contentPackage - The package the records belong to.
 * @param {object} options.manifest - The manifest context the first pass used.
 * @param {Map<string, {body: string, bodyLine: number, frontmatter: object}>} options.parsed -
 *   Notes as read, keyed by file.
 * @param {(target: string) => string|undefined} options.firstPassReferenceName -
 *   Link labels as the first pass read them, from the files.
 * @param {(target: string) => string|undefined} options.referenceName - Link
 *   labels read from the records.
 */
function refreshSpoilerFoundryBlocks(
    records,
    { contentBase, contentPackage, manifest, parsed, firstPassReferenceName, referenceName },
) {
    const notes = records.filter(isNoteRecord);
    const retitled = new Set();
    for (const record of notes) {
        if (record.nameFullDerived !== true) continue;
        const authored = parsed.get(noteFile(contentBase, record))?.frontmatter;
        if (nameFullOf(authored?.name, authored?.data?.lang) !== record.name.full)
            retitled.add(record);
    }
    if (!retitled.size) return;
    const docRecords = new Map(
        records
            .filter((record) => record?.documents && record.address?.canonical)
            .map((record) => [encodeAddresses(record.address.canonical), record]),
    );
    const router = manifest.packRouter;
    for (const record of notes) {
        if (!record.address || !record.foundry) continue;
        const file = noteFile(contentBase, record);
        const note = parsed.get(file);
        if (!note) continue;
        const fm = authoredFrontmatter(record);
        const journalPack = router?.resolveOrNull?.(fm, "JournalEntry");
        if (!(router?.privateOf?.(journalPack) || isGmNote(fm))) continue;
        if (
            !retitled.has(record) &&
            !relabelsLinks(note.body, firstPassReferenceName, referenceName)
        )
            continue;
        const entries = foundryEntries({
            frontmatter: fm,
            address: noteAddress(fm, contentPackage),
            body: note.body,
            manifest: {
                ...manifest,
                referenceName,
                pageSource: { source: note.body ?? "", file, bodyLine: note.bodyLine },
            },
        });
        record.foundry = foundryBlock(entries?.own, ownDocumentSystem(record.type));
        const docRecord = entries?.doc?.key && docRecords.get(encodeAddresses(entries.doc.key));
        if (docRecord) docRecord.foundry = foundryBlock(entries.doc, NOTE_SYSTEM);
    }
}

/** Give normalized character creation Addresses the published Address encoding. */
function chargenAddressValues(value) {
    if (Array.isArray(value)) return value.map(chargenAddressValues);
    if (!value || typeof value !== "object") return value;
    const single = [
        "cultureAddress",
        "chargenAddress",
        "guideAddress",
        "sourceAddress",
        "placeAddress",
        "occupationNote",
    ];
    return Object.fromEntries(
        Object.entries(value).map(([key, entry]) => [
            key,
            single.includes(key) && entry != null ? readCanonicalKey(entry)
            : ["skills", "affiliations"].includes(key) && Array.isArray(entry) ?
                entry.map(readCanonicalKey)
            :   chargenAddressValues(entry),
        ]),
    );
}

/**
 * Serialize records as JSON Lines. Asset alternatives use canonical Address
 * strings; other Address positions use the standard published encoding.
 *
 * @param {Array<Record<string, any>>} records - Validated records from {@link collectContentIndex}.
 * @returns {string} One compact JSON object per line, newline-terminated. An
 *   empty set serializes to the empty string rather than to a lone newline, so
 *   the file is exactly the lines it holds.
 */
export function serializeContentIndex(records, foreign) {
    assertPublicOfficePrivacy(records);
    if (records.length === 0) return "";
    const lines = mergeSitePopulations(records, foreign).map((record) => {
        const { chargen, publicChargen, ...rest } = record;
        const safe =
            publicChargen ? { ...rest, chargen: chargenAddressValues(publicChargen) } : rest;
        const published = publishAddresses(projectPopulationRecord(safe));
        if (record.asset?.nonAiAlternative != null)
            published.asset.nonAiAlternative = encodeAddresses(record.asset.nonAiAlternative);
        return JSON.stringify(sortKeysDeep(published));
    });
    return `${lines.join("\n")}\n`;
}

/**
 * The records a package publishes in its own content index.
 *
 * Picture records of another package are excluded: the package that owns a
 * picture publishes its address in its own index.
 *
 * @param {readonly Record<string, any>[]} records - The package's index records.
 * @param {string} contentPackage - The package being published.
 * @returns {Record<string, any>[]} The records to serialize.
 */
export function publishedIndexRecords(records, contentPackage) {
    return records.filter((record) => !(record.asset && record.package !== contentPackage));
}

/**
 * Whether an absent content tree is a mistake.
 *
 * A package that declares a pack has notes to compile into it, so a missing
 * tree is a misconfigured path and the build says so. A package that declares
 * none ships assets and nothing else, and its index is its asset records.
 *
 * @param {object} resolved - The resolved configuration.
 * @returns {boolean} Whether a tree is required.
 */
function needsContentTree(resolved) {
    return (resolved.packs ?? []).length > 0;
}

/**
 * An Address context that answers whether a complete Address is declared.
 *
 * A refused shortcode is reported with the lowercase spelling it means when
 * that spelling names a note in this tree, or something the context's own
 * `declaresAddress` answers for — a dependency's index. The package, type and
 * shortcode decide it; the system does not, since one note answers under
 * several.
 *
 * @param {object} context - The Address context the tree is decoded with.
 * @param {Array<{frontmatter?: object}>} notes - The tree's parsed notes.
 * @param {string} contentPackage - The package the tree compiles as.
 * @returns {object} The context, with `declaresAddress`.
 */
function withDeclaredAddresses(context, notes, contentPackage) {
    const local = new Set(
        notes
            .map(({ frontmatter }) => frontmatter)
            .filter((fm) => typeof fm?.type === "string" && typeof fm?.shortcode === "string")
            .map((fm) => `${fm.type}\0${fm.shortcode}`),
    );
    const beyond = context.declaresAddress;
    return {
        ...context,
        declaresAddress: (tuple) =>
            (tuple.package === contentPackage && local.has(`${tuple.type}\0${tuple.shortcode}`)) ||
            Boolean(beyond?.(tuple)),
    };
}

/**
 * Whether a complete Address names something a fetched dependency index
 * declares.
 *
 * Read on first use only: it answers for the message of a refused shortcode,
 * and a tree with none never reads a dependency's index for it.
 *
 * @param {object} config - The resolved configuration.
 * @returns {(tuple: {package: string, type: string, shortcode: string}) => boolean}
 *   The predicate.
 */
function dependencyAddresses(config) {
    /** @type {Set<string>|undefined} */
    let known;
    return (tuple) => {
        known ??= new Set(
            [...loadForeignIndexes(config, [config.contentPackage]).index.keys()]
                .map((key) => readCanonicalKey(key))
                .filter(Boolean)
                .map((t) => `${t.package}\0${t.type}\0${t.shortcode}`),
        );
        return known.has(`${tuple.package}\0${tuple.type}\0${tuple.shortcode}`);
    };
}

/**
 * The index records for a content tree, without writing anything.
 *
 * The half of {@link emitContentIndex} that derives rather than emits, so a
 * pass that needs the corpus in memory — a SQL content table, the link check,
 * and in time every converted reader — builds it the same way the artifact
 * is built, rather than by walking and parsing again with its own idea of the
 * scope.
 *
 * @param {object} [opts]
 * @param {Record<string, any>[]} [opts.masterRecords] - Prepared private-master asset records.
 * @param {Map<string, object>} [opts.identifiedMasters] - The masters collected without an address,
 *   by master reference, which an image recipe names as its master. Collected here when `masterRecords` is not supplied.
 * @param {Record<string, any>[]} [opts.assetRecords] - Verified own artwork records, replacing local image and icon collection.
 * @param {string} [opts.contentBase] - The tree, defaulting to the configured one.
 * @param {string} [opts.assetsBase] - The asset roots' parent, defaulting to
 *   the configured one. Stated separately from `contentBase` because the two
 *   move independently — a caller walking an assembled fixture tree says where
 *   that fixture's files are.
 * @param {object} [opts.config] - Resolved configuration, defaulting to ambient.
 * @param {readonly string[]} [opts.skipDirectories] - The walk's scope, for a
 *   caller that resolved one of its own; defaults to the resolved
 *   configuration's. Stated separately from `config` because a caller that was
 *   *handed* a scope must be able to pass it on rather than have it silently
 *   replaced by the one its configuration happens to carry.
 * @param {object[]} [opts.problems] - Supplied by a **reader**: a note that
 *   cannot be recorded is pushed here as a diagnostic and skipped, instead of
 *   aborting the derivation. Omitted, the note throws — which is the contract
 *   the emitter needs, since an index missing a note asserts that it does not
 *   exist.
 * @param {Map<string, {body: string, frontmatter: object|null, raw: string, bodyLine?: number, bodyColumn?: number}>} [opts.parsed] -
 *   Filled with each note's body and authored frontmatter, keyed by the note's
 *   file. Handed to {@link module:engine/sql-tables.prepareTreeSqlTables}, it
 *   spares that pass reading and parsing every note again.
 * @param {Map<string, {raw: string}>} [opts.sources] - Selected source strings, in index walk order.
 * @param {import("./content-session.mjs").ContentSyntax} [opts.syntax] - Session scanner projections.
 * @param {Iterable<string>} [opts.nameTypes] - Bare name kinds, defaulting to configured item types.
 * @param {Map<string, object>} [opts.foreignIndex] - Captured dependency address view.
 * @param {Map<string, object>} [opts.foreignReferences] - Captured dependency names, including stubs; defaults to the supplied address view or lazy cache lookup.
 * @param {ReturnType<typeof import("./content-timings.mjs").createContentTimings>} [opts.timings] -
 *   Invocation stage accounting.
 * @param {object[]} [opts.warnings] - Receives nonfatal findings: asset
 *   findings, and a `name.full` that repeats the name in the note's language.
 * @param {NoteDerivationCache} [opts.cache] - Earlier parses and per-note
 *   records to answer from; see {@link collectContentIndex}.
 * @returns {object[]} One record per note, plus one per documentation entry.
 */
export function indexRecordsFor({
    contentBase,
    assetsBase,
    config,
    skipDirectories,
    problems,
    parsed,
    sources,
    syntax,
    nameTypes,
    foreignIndex,
    foreignReferences,
    timings,
    cache,
    masterRecords,
    identifiedMasters,
    assetRecords,
    warnings,
} = {}) {
    const resolved = config ?? loadPackConfig();
    if (resolved.art?.archives?.length && masterRecords === undefined && assetRecords === undefined)
        throw Object.assign(
            new Error("art.archives: error: artwork archives require a prepared content session"),
            { located: true },
        );
    assertPrivateArtRoots(privateArtRoots(resolved), [assetsBase ?? resolved.paths.assets], {
        role: "input",
    });
    if (
        !masterRecords &&
        (resolved.art?.masterRoots?.length || resolved.art?.componentRoots?.length)
    ) {
        const collected = collectPackageArtMasters(resolved.art.masterRoots ?? [], resolved, {
            componentRoots: resolved.art.componentRoots,
            contentBase: contentBase ?? resolved.paths.content,
            assetsBase: assetsBase ?? resolved.paths.assets,
            skipDirectories: skipDirectories ?? resolved.skipDirectories,
        });
        const errors = collected.findings.filter(isErrorFinding);
        const artWarnings = collected.findings.filter((finding) => !isErrorFinding(finding));
        if (problems) problems.push(...errors);
        else publicationProblems(errors);
        if (warnings) warnings.push(...artWarnings);
        else publicationProblems(artWarnings);
        masterRecords = masterAssetRecords(collected.masters);
        identifiedMasters ??= collected.identified;
    }
    // An image recipe's record stands for the picture the build derives, so a
    // note names it by address as it names a committed picture.
    const recipeSet = recipesFor(resolved, {
        identified: identifiedMasters,
        assetsBase: assetsBase ?? resolved.paths?.assets,
    });
    if (problems) problems.push(...recipeSet.findings);
    else publicationProblems(recipeSet.findings);
    if (recipeSet.records.length) masterRecords = [...(masterRecords ?? []), ...recipeSet.records];
    const tree = contentBase ?? resolved.paths.content;
    if (!fs.existsSync(tree) && needsContentTree(resolved)) {
        throw new Error(`no content tree at ${tree}`);
    }
    // Read on the first parent another package publishes, and not before, so
    // a package whose parents are all its own reads no dependency index.
    let foreign;
    let loadedForeign;
    const dependencies = () =>
        (loadedForeign ??= loadForeignIndexes(resolved, [resolved.contentPackage]));
    const foreignRecord = (key) => {
        foreign ??= foreignIndex ?? dependencies().index;
        return foreign.get(key);
    };
    const notes = parsed ?? new Map();
    const records = collectContentIndex(tree, {
        rootDir: resolved.rootDir,
        fonts: resolved.fonts,
        metadataCache: resolved.paths.metadataCache,
        itemFieldTables: {
            itemFields: resolved.itemFields,
            itemFieldsBySystem: resolved.itemFieldsBySystem,
        },
        contentPackage: resolved.contentPackage,
        currentDate: resolved.currentDate,
        defaultCalendar: resolved.defaultCalendar ?? undefined,
        configFile: configFileIn(resolved.rootDir, CONFIG_FILENAMES),
        languages: resolved.languages,
        addressContext: {
            ...noteAddressContext(resolved),
            declaresAddress: dependencyAddresses(resolved),
        },
        skipDirectories: skipDirectories ?? resolved.skipDirectories,
        assetsBase: assetsBase ?? resolved.paths.assets,
        // Only the identities a UUID is a function of — see emitContentIndex.
        manifest: {
            ...foundryIdentities(resolved),
            syntax,
            foreignReferences: () => foreignReferences ?? foreignIndex ?? dependencies().references,
        },
        problems,
        foreignRecord,
        parsed: notes,
        sources,
        syntax,
        nameTypes: nameTypes ?? resolved.itemTypes,
        timings,
        cache,
        requiredModules: requiredModulePackages(resolved),
        masterRecords,
        assetRecords,
        warnings,
    });
    const alternativeFindings = checkArtAlternatives(records, {
        config: resolved,
        foreignIndex: () => (foreign ??= foreignIndex ?? dependencies().index),
        assetsBase: assetsBase ?? resolved.paths.assets,
    });
    if (problems) {
        const key = ({ file, message }) => JSON.stringify([file, message]);
        const seen = new Set(problems.map(key));
        for (const finding of alternativeFindings) {
            const identity = key(finding);
            if (seen.has(identity)) continue;
            problems.push(finding);
            seen.add(identity);
        }
    } else publicationProblems(alternativeFindings);
    return records;
}

/**
 * Derive publication records and refuse findings before any output preparation.
 * @internal
 * @param {Parameters<typeof indexRecordsFor>[0]} options Index derivation context.
 * @returns {object[]} Publication-checked records.
 */
export function publicationIndexRecordsFor(options) {
    const problems = [];
    const records = indexRecordsFor({ ...options, problems });
    publicationProblems(problems);
    return records;
}

const preparedPublications = new WeakSet();

/** Active body directives whose output cannot be inferred synchronously. */
function dynamicPublicationBody(body) {
    const source = String(body ?? "");
    return (
        [...matchAllOutsideCode(source, EXPRESSION)].length > 0 ||
        codeRegions(source, { spans: false }).some(({ start, end }) => {
            const opener = FENCE_LINE.exec(source.slice(start, end).split("\n", 1)[0]);
            const language = opener && parseHeaderArgs(opener[3]).language;
            return language === "sql" || language === PAGE_LIST_LANGUAGE;
        })
    );
}

/**
 * Publication errors are located and always precede output creation. A warning
 * among them is printed and stops nothing.
 *
 * @param {object[]} problems - The findings.
 * @param {Set<string>} [reported] - Warnings a caller checking several
 *   audiences already printed, so each is printed once.
 * @returns {void}
 */
function publicationProblems(problems, reported = new Set()) {
    for (const finding of problems) {
        if (isErrorFinding(finding)) continue;
        const warning = { ...finding, severity: "warning" };
        const key = formatDiagnostic(warning);
        if (reported.has(key)) continue;
        reported.add(key);
        emitDiagnostic(warning);
    }
    const errors = problems.filter(isErrorFinding);
    if (!errors.length) return;
    throw Object.assign(new Error(errors.map(formatDiagnostic).join("\n")), { located: true });
}

/** Private dynamic headings publish literal anchor declarations without their expression text. */
function publicHeadingDeclarations(expanded) {
    const source = expanded.markdown;
    const dynamicLines = new Set();
    const masked = replaceOutsideCode(source, EXPRESSION, (_expression, _inside, offset) => {
        dynamicLines.add(source.slice(0, offset).split("\n").length);
        return "value";
    });
    const lines = source.split("\n");
    const blankedHeadings = new Map();
    for (const heading of scanHeadingAttributes(masked).headings) {
        if (!dynamicLines.has(heading.line)) continue;
        const location = expanded.lineMap[heading.line - 1];
        if (!heading.id && location && !location.generated)
            blankedHeadings.set(heading.line - 1, location.line);
        const attributes = [`#${heading.id}`, ...heading.classes.map((name) => `.${name}`)];
        lines[heading.line - 1] =
            heading.id ?
                `${"#".repeat(heading.level)} ${heading.id} {${attributes.join(" ")}}`
            :   "";
    }
    // Pre-scalar page boundaries bind each exception to its own blanked heading.
    const blankedHeadingAnchors = new Map();
    if (blankedHeadings.size)
        splitPages(masked, undefined, undefined, undefined, { source: masked }).forEach(
            (page, index) => {
                const heading = blankedHeadings.get(page.sourceHeading);
                if (heading === undefined || page.figure) return;
                const after =
                    page.sourceAfterFigure === undefined ?
                        undefined
                    :   expanded.lineMap[page.sourceAfterFigure];
                if (page.continues && (!after || after.generated)) return;
                const owner = { heading, ...(after ? { continuationAfter: after.line } : {}) };
                if (index === 0) blankedHeadingAnchors.set(LEAD_ANCHOR, owner);
                for (const anchor of collectAnchors(separateFootnotes(page.markdown).markdown))
                    blankedHeadingAnchors.set(anchor.slug, owner);
            },
        );
    return { ...expanded, markdown: lines.join("\n"), blankedHeadingAnchors };
}

/** Render the shared expression language and carry inserted scalar lines back to their source. */
function publicationExpressions(
    expanded,
    context,
    { privateMetadata = false, privateHeadings = false, retainReference, validate = true } = {},
) {
    if (privateHeadings) {
        if (!privateMetadata)
            publicationExpressions(expanded, context, { retainReference, validate });
        expanded = publicHeadingDeclarations(expanded);
    }
    const source = expanded.markdown;
    const additions = [];
    const findings = [];
    const markdown = replaceOutsideCode(source, EXPRESSION, (expression, _inside, offset) => {
        // The complete private pass validates these expressions; metadata omits unavailable values.
        const sqlResults =
            privateMetadata ?
                sqlQueriesInMarkdown(expression, context.fm).map((query) =>
                    context.sqlResults?.get(query),
                )
            :   [];
        if (
            sqlResults.some((result) => result?.empty === true) &&
            sqlResults.every((result) => result && (!result.error || result.empty === true))
        )
            return "";
        const line = source.slice(0, offset).split("\n").length - 1;
        const location = expanded.lineMap[line] ?? { line, generated: false };
        const result = renderMarkdownExpressions(expression, {
            ...context,
            bodyLine: (context.bodyLine ?? 1) + location.line,
        });
        const column =
            offset -
            source.lastIndexOf("\n", offset - 1) -
            1 +
            (location.line === 0 ? (context.bodyColumn ?? 1) - 1 : 0);
        findings.push(
            ...result.findings.map((finding) => {
                const located = { ...finding, column: finding.column + column };
                if (finding.code === "reference")
                    Object.defineProperty(located, "code", { value: "reference" });
                return located;
            }),
        );
        const count = result.markdown.split("\n").length - 1;
        if (count) additions.push({ line, count, location });
        return result.markdown;
    });
    publicationProblems(
        (validate ? findings : []).filter(
            (finding) => finding.code !== "reference" || retainReference(finding),
        ),
    );
    const lineMap = expanded.lineMap.map((location) => ({ ...location }));
    let generatedFrom = expanded.generatedFrom;
    for (const addition of additions.sort((a, b) => b.line - a.line)) {
        lineMap.splice(
            addition.line + 1,
            0,
            ...Array.from({ length: addition.count }, () => ({
                ...addition.location,
                generated: true,
            })),
        );
        if (generatedFrom !== undefined && addition.line < expanded.generatedFrom)
            generatedFrom += addition.count;
    }
    return {
        markdown,
        lineMap,
        ...(expanded.blankedHeadingAnchors ?
            { blankedHeadingAnchors: expanded.blankedHeadingAnchors }
        :   {}),
        ...(generatedFrom === undefined ? {} : { generatedFrom }),
    };
}

/**
 * Prepare the complete bodies a content-index publication describes.
 * Published declarations use public population values. Native target identities
 * use their destination audience and only the publicly declared prose slugs.
 * No output files are written, and the returned inputs are read-only to the emitter.
 *
 * @param {{contentBase?: string, config?: object, session?: import("./content-session.mjs").ContentSession}} [options]
 * @returns {Promise<PreparedContentIndex>}
 */
export async function prepareContentIndex({ contentBase, config, session } = {}) {
    const resolved = config ?? loadPackConfig();
    const tree = path.resolve(contentBase ?? resolved.paths.content);
    if (!session && resolved.art?.archives?.length) {
        const { createContentSession } = await import("./content-session.mjs");
        const capture = await createContentSession({ config: resolved, contentBase: tree });
        try {
            return await prepareContentIndex({
                config: resolved,
                contentBase: tree,
                session: capture,
            });
        } finally {
            await capture.dispose();
        }
    }
    session?.assertContext({ config: resolved, contentBase: tree });
    const parsed = session?.parsed ?? new Map();
    const settlementWarnings = session?.settlementWarnings ?? new Set();
    const records =
        session?.records ??
        publicationIndexRecordsFor({ contentBase: tree, config: resolved, parsed });
    if (session?.problems.length) publicationProblems(session.problems);
    const foreign = session?.foreign ?? loadForeignIndexes(resolved, [resolved.contentPackage]);
    const bodies =
        session ?
            await session.publicationBodies()
        :   await preparePublicationBodies({
                contentBase: tree,
                config: resolved,
                records,
                parsed,
                foreign,
                settlementWarnings,
            });
    const eventWarnings = session?.eventWarnings ?? new Set();
    publicationProblems([
        ...bodies.referenceFindings.filter((finding) =>
            retainEventWarning(finding, eventWarnings, session?.indexExceptionStage),
        ),
        ...bodies.pageListFindings,
    ]);
    const { expandedBodies, foundryBodies } = bodies;
    const publication = {
        config: resolved,
        contentBase: tree,
        records,
        parsed,
        expandedBodies,
        foundryBodies,
        syntax: session?.syntax,
        exceptionTracker: session?.indexExceptionStage,
        settlementWarnings,
        sqlMode: session?.sqlMode ?? "answer",
    };
    preparedPublications.add(publication);
    return publication;
}

/**
 * Expand captured bodies for public declarations and destination-native identities.
 * The same expressions and inline SQL determine index and compiler page identities.
 * @param {object} options
 * @param {string} options.contentBase - Captured source root.
 * @param {object} options.config - Resolved configuration.
 * @param {object[]} options.records - Complete captured records.
 * @param {Map<string, object>} options.parsed - Captured source bodies.
 * @param {object} options.foreign - Captured dependency indexes.
 * @param {object} [options.router] - Destination router.
 * @param {Function} [options.syntax] - Captured syntax scanner.
 * @param {Function} [options.prepareAudience] - Cached SQL preparation by audience.
 * @param {import("./sql-tables.mjs").SqlMode} [options.sqlMode="answer"] - The SQL mode of every pass, including the one `prepareAudience` does not cover; `skip` answers SQL only for `sqlNotes`.
 * @param {readonly string[]} [options.sqlNotes] - Note files whose SQL is answered in a check build, including the mixed-audience pass.
 * @param {Set<string>} [options.settlementWarnings] - Warnings already emitted in this session.
 * @param {boolean} [options.deferReferences=false] - Return note-local reference findings for the compiler to report; SQL and other failures remain fatal.
 * @param {boolean} [options.deferPageLists=false] - Return page-list findings for native per-note reporting; SQL and other table failures remain fatal.
 * @param {import("./exception-run.mjs").ExceptionStage} [options.exceptionTracker] - Shared index exception participant.
 * @returns {Promise<{referenceFindings: object[], pageListFindings: object[], expandedBodies: Map<string, object>, foundryBodies: Map<string, {markdown: string, source: string, lineMap: object[], generatedFrom?: number, file: string, bodyLine?: number, publicAnchors: Map<string,number>, publicBody: object}>}>} Expanded bodies and native source provenance, without output writes.
 */
export async function preparePublicationBodies({
    contentBase: tree,
    config: resolved,
    records,
    parsed,
    foreign,
    router,
    syntax,
    prepareAudience,
    sqlMode = "answer",
    sqlNotes,
    exceptionTracker,
    settlementWarnings,
    deferReferences = false,
    deferPageLists = false,
}) {
    const referenceFindings = [];
    const pageListFindings = [];
    const tableVerdicts = new Map();
    const eventWarnings = new Set();
    const expandedBodies = new Map();
    const foundryBodies = new Map();
    const restrictedBodies = new Map();
    const referenceName = sourceReferenceNames(records, {
        contentPackage: resolved.contentPackage,
        config: resolved,
        packages: foreign.packages,
        foreignReferences: foreign.references,
    });
    publicationProblems(
        foreign.stale.map((entry) => ({
            file: tree,
            severity: "error",
            rule: "content.dependency-index-unusable",
            message: `unusable ${entry.package} content index: ${entry.reason}`,
        })),
    );
    assertSettlementRecords(records, {
        fileOf: (record) => noteFile(tree, record),
        rawOf: (file) => parsed.get(file)?.raw,
        foreignIndex: foreign.index,
        foreignStubs: foreign.stubs,
        config: resolved,
        exceptionTracker,
        settlementWarnings,
    });
    // Dynamic import keeps SQL preparation out of the synchronous reader's import cycle.
    const { prepareTreeSqlTables } = await import("./sql-tables.mjs");
    const { buildSiteIndex, figureIndexKeys, resolveCrossNoteFigures } =
        await import("./site-index.mjs");
    const effectiveRecords = mergeSitePopulations(records, foreign);
    const notes = effectiveRecords.filter(isNoteRecord);
    const nativeRouter = router ?? routerFor(resolved);
    const nativeAudience = (record) =>
        (
            isGmNote(record) ||
            nativeRouter.privateOf(nativeRouter.resolveOrNull(record, "JournalEntry"))
        ) ?
            "all"
        :   "public";
    const reportedWarnings = new Set();
    for (const [audience, populationAudience] of [
        ["public", "public"],
        ["all", "public"],
        ["all", "all"],
    ]) {
        const visible = effectiveRecords
            .filter((record) => audience === "all" || !isGmNote(record))
            .map((record) => projectPopulationRecord(record, populationAudience));
        const sources = audience === "all" ? notes : notes.filter((record) => !isGmNote(record));
        const prepared =
            prepareAudience && audience === populationAudience ?
                await prepareAudience(audience)
            :   await prepareTreeSqlTables(tree, {
                    config: resolved,
                    records,
                    parsed,
                    audience,
                    populationAudience,
                    foreignIndex: foreign.index,
                    foreignStubs: foreign.stubs,
                    syntax,
                    exceptionTracker,
                    settlementWarnings,
                    sqlMode,
                    sqlNotes,
                });
        const usesProjection = (record) =>
            (audience === "all" && populationAudience === "public") ||
            (Boolean(nativeRouter.resolveOrNull(record, "JournalEntry")) &&
                nativeAudience(record) === populationAudience &&
                audience === populationAudience);
        const bodies = new Map();
        const figuresByFile = new Map();
        const figuresByAddress = new Map();
        const art = assetAddressIndex(visible, { config: resolved, foreign });
        const resolveRole = (address) => embedRole(art, address);
        const pages = visible.filter(isNoteRecord).flatMap((record) => {
            const file = noteFile(tree, record);
            const authored = parsed.get(file);
            const expanded = expandContentTables(authored.body, {
                source: file,
                sqlTables: prepared?.get(file),
                pageLists: prepared?.pageLists?.get(file),
            });
            const usedProjection = usesProjection(record);
            const owner =
                (
                    record.address?.canonical != null &&
                    record.package === resolved.contentPackage &&
                    authored.frontmatter?.type === record.type &&
                    authored.frontmatter?.shortcode === record.shortcode
                ) ?
                    settlementNoteAddress(
                        { fm: authored.frontmatter, address: record.address.canonical },
                        resolved.contentPackage,
                    )
                :   undefined;
            publicationProblems(
                (usedProjection ? expanded.errors : [])
                    .flatMap((problem) => {
                        const finding = {
                            file,
                            line: (authored.bodyLine ?? 1) + problem.line,
                            column: problem.column,
                            severity: "error",
                            message: problem.reason,
                            ...(problem.rule ? { rule: problem.rule } : {}),
                            ...(owner ? { address: owner } : {}),
                        };
                        if (exceptionTracker && owner && problem.rule) {
                            const key = JSON.stringify([
                                file,
                                finding.line,
                                finding.column,
                                finding.rule,
                                finding.message,
                                owner,
                            ]);
                            if (!tableVerdicts.has(key))
                                tableVerdicts.set(
                                    key,
                                    exceptionTracker.suppress({
                                        rule: finding.rule,
                                        address: owner,
                                    }),
                                );
                            if (tableVerdicts.get(key)) return [];
                        }
                        if (deferPageLists && problem.code === "page-list") {
                            pageListFindings.push(finding);
                            return [];
                        }
                        return [finding];
                    })
                    .concat(
                        (usedProjection ? expanded.unsafe : []).flatMap((problem) => {
                            const finding = {
                                file,
                                line: (authored.bodyLine ?? 1) + problem.line,
                                column: problem.column,
                                severity: "error",
                                rule: "content.table-incomplete",
                                message: "content table has no safe prepared output",
                                ...(owner ? { address: owner } : {}),
                            };
                            if (deferPageLists && problem.kind === "page-list") {
                                pageListFindings.push(finding);
                                return [];
                            }
                            return [finding];
                        }),
                    ),
                reportedWarnings,
            );
            bodies.set(file, { expanded, owner });
            const byId = new Map(
                scanFigures(expanded.markdown, { resolveRole })
                    .figures.filter((figure) => figure.id)
                    .map((figure) => [
                        figure.id,
                        {
                            label: figure.label,
                            caption: figure.caption,
                            hasCaption: figure.hasCaption,
                        },
                    ]),
            );
            figuresByFile.set(file, byId);
            const address = noteAddress(record, resolved.contentPackage);
            if (!address) return [];
            for (const key of figureIndexKeys(
                resolved.contentPackage,
                record.type,
                record.shortcode,
            ))
                figuresByAddress.set(key, byId);
            const slug = address.slug;
            return [
                {
                    kind: "content",
                    file,
                    fm: projectPopulationFrontmatter(
                        authoredFrontmatter(record),
                        populationAudience,
                    ),
                    body: authored.body,
                    pkg: resolved.contentPackage,
                    slug,
                    url: `${resolved.site?.base || `/${resolved.contentPackage}/`}${slug}/`,
                    name: record.name?.full,
                    relPath: record.file.path,
                },
            ];
        });
        const index = buildSiteIndex(pages, {
            config: resolved,
            package: resolved.contentPackage,
            currentDate: resolved.currentDate,
            records: visible,
            foreignIndex: foreign.index,
            syntax,
        });
        const dates = index.dateContext;
        const events = eventNoteIndex(visible, {
            contentPackage: resolved.contentPackage,
            foreignIndex: foreign.index,
            dates,
        });
        for (const record of sources) {
            const file = noteFile(tree, record);
            const authored = parsed.get(file);
            const figures = figuresByFile.get(file);
            const { expanded: body, owner } = bodies.get(file);
            const privateMetadata =
                audience === "all" && populationAudience === "public" && isGmNote(record);
            const privateHeadings =
                privateMetadata ||
                (populationAudience === "public" && nativeAudience(record) === "all");
            const expanded = publicationExpressions(
                body,
                {
                    fm: projectPopulationFrontmatter(
                        authoredFrontmatter(record),
                        populationAudience,
                    ),
                    dates,
                    audience: populationAudience,
                    events,
                    file,
                    bodyLine: authored.bodyLine,
                    bodyColumn: authored.bodyColumn,
                    sqlResults: prepared?.inline?.get(file),
                    figures: {
                        get: (id) => figures?.get(id),
                        note: (target) =>
                            resolveCrossNoteFigures(target, {
                                config: index.config,
                                contentTypes: index.contentTypes,
                                packages: index.packages,
                                noIndexPackages: index.noIndexPackages,
                                contentPackage: index.contentPackage,
                                siteIndexMap: index.index,
                                figuresByAddress,
                            }),
                    },
                },
                {
                    privateMetadata,
                    privateHeadings,
                    validate: usesProjection(record),
                    retainReference(finding) {
                        if (finding.severity === "warning" && owner) finding.address = owner;
                        if (!deferReferences)
                            return retainEventWarning(finding, eventWarnings, exceptionTracker);
                        if (retainEventWarning(finding, eventWarnings))
                            referenceFindings.push(finding);
                        return false;
                    },
                },
            );
            if (
                nativeAudience(record) === populationAudience &&
                (audience === populationAudience ||
                    (isGmNote(record) && audience === "all" && populationAudience === "public"))
            )
                foundryBodies.set(file, {
                    ...expanded,
                    source: authored.body,
                    file,
                    bodyLine: authored.bodyLine,
                    referenceName: (target) => (target ? referenceName(target) : record.name?.full),
                });
            if (populationAudience === "public" && audience === "all")
                expandedBodies.set(file, expanded);
            if (
                populationAudience === "public" &&
                (isGmNote(record) ? "all" : "public") === audience
            )
                restrictedBodies.set(file, expanded);
        }
    }
    for (const [file, native] of foundryBodies) {
        const projected = restrictedBodies.get(file);
        const publicAnchors = new Map(
            collectAnchors(projected.markdown, 1, undefined, syntax)
                .filter((anchor) => anchor.kind === "prose")
                .map((anchor) => [anchor.slug, projected.lineMap[anchor.line - 1]?.line ?? 0]),
        );
        if (journalHasContent(projected.markdown)) publicAnchors.set(LEAD_ANCHOR, 0);
        foundryBodies.set(file, { ...native, publicAnchors, publicBody: projected });
    }
    return {
        expandedBodies,
        foundryBodies,
        pageListFindings: [
            ...new Map(
                pageListFindings.map((finding) => [JSON.stringify(finding), finding]),
            ).values(),
        ],
        referenceFindings: [
            ...new Map(
                referenceFindings.map((finding) => [JSON.stringify(finding), finding]),
            ).values(),
        ],
    };
}

/**
 * Earlier derivation work {@link collectContentIndex} may answer from, such as
 * {@link module:engine/note-cache.noteTree}'s store.
 * @typedef {object} NoteDerivationCache
 * @property {typeof import("./helpers.mjs").parseMarkdownFile} [parse] - Reads
 *   one note, as {@link module:engine/helpers.parseMarkdownFile} does.
 * @property {(value: unknown) => string|undefined} context - A key for the
 *   context the tree gives each note's records, or nothing when it has none.
 * @property {(absPath: string, context: string|undefined, derive: () => object[]) => object[]} records -
 *   The records one note derives: the stored ones when that note's text and
 *   the context are unchanged, else `derive()`'s. Either is the caller's to
 *   change.
 */

/**
 * A captured source context, consumed without mutation by the synchronous emitter.
 * @typedef {object} PreparedContentIndex
 * @property {import("./exception-run.mjs").ExceptionStage} [exceptionTracker] - Shared index exception participant.
 * @property {Set<string>} settlementWarnings - Warnings already emitted in this session.
 * @property {object} config - The exact resolved configuration for preparation.
 * @property {string} contentBase - The absolute captured source root.
 * @property {object[]} records - Complete index records, including hidden providers.
 * @property {Map<string, {frontmatter: object|null, body: string, raw: string, bodyLine?: number, bodyColumn?: number}>} parsed - Authored sources by absolute file.
 * @property {Map<string, {markdown: string, lineMap: Array<{line: number, generated: boolean}>, generatedFrom?: number}>} expandedBodies - Public-population bodies with static declarations for private expression headings.
 * @property {Map<string, {markdown: string, source: string, lineMap: Array<{line: number, generated: boolean}>, generatedFrom?: number, file: string, bodyLine?: number, referenceName?: (target:string)=>string|undefined, publicAnchors?: Map<string,number>, publicBody?: object}>} foundryBodies - Native bodies and captured source provenance in the destination audience, used only for target identity.
 * @property {import("./content-session.mjs").ContentSyntax} [syntax] - Session-local exact-text scanner projections.
 * @property {import("./sql-tables.mjs").SqlMode} [sqlMode] - `skip` when the bodies come from a check build, which answers only selected notes' SQL.
 */

/** Update owned copies from an actual output body, retaining authored locations and events. */
function projectPublicationBody(
    records,
    record,
    body,
    { contentPackage, manifest, resolveRole, foundryBody = body, pageSource, syntax },
) {
    const fm = authoredFrontmatter(record);
    const address = noteAddress(fm, contentPackage);
    if (!address) return;
    const privateDestination =
        manifest ?
            manifest.packRouter.privateOf(manifest.packRouter.resolveOrNull(fm, "JournalEntry"))
        :   false;
    const original = new Map(
        (record.anchors ?? [])
            .filter((anchor) => anchor.kind === "prose")
            .map((anchor) => [anchor.slug, anchor]),
    );
    const stub = isStubNote(fm, body);
    record.address = stub ? null : { ...address, canonical: readCanonicalKey(address.canonical) };
    record.anchors =
        stub ? null : (
            [
                ...collectAnchors(body, 1, resolveRole, syntax).map((anchor) => {
                    const { line: _, ...generated } = anchor;
                    return {
                        ...(original.get(anchor.slug) ?? generated),
                        ...((
                            anchor.spoiler ||
                            original.get(anchor.slug)?.spoiler ||
                            original.get(anchor.slug)?.secret
                        ) ?
                            { spoiler: true, secret: true }
                        :   {}),
                        ...((
                            (isGmNote(record) || privateDestination) &&
                            dynamicPublicationBody(original.get(anchor.slug)?.name)
                        ) ?
                            generated
                        :   {}),
                        link: new AddressLink(
                            readCanonicalKey(address.canonical),
                            anchor.slug,
                            anchor.kind,
                        ),
                    };
                }),
                ...(record.anchors ?? []).filter((anchor) => anchor.kind !== "prose"),
            ]
        );
    const entries = foundryEntries({
        frontmatter: fm,
        address,
        body: foundryBody,
        manifest: manifest && {
            ...manifest,
            pageSource,
            file: record.file?.path,
            bodyLine: pageSource?.bodyLine,
        },
    });
    const declared = new Set(
        (record.anchors ?? [])
            .filter((anchor) => anchor.kind === "prose")
            .map((anchor) => anchor.slug),
    );
    // Only a declared public-safe prose target publishes its native identity.
    for (const entry of [entries?.own, entries?.doc])
        if (entry?.anchors)
            entry.anchors = Object.fromEntries(
                Object.entries(entry.anchors).filter(([slug]) =>
                    pageSource?.publicAnchors ?
                        pageSource.publicAnchors.has(slug)
                    :   slug === LEAD_ANCHOR || declared.has(slug),
                ),
            );
    record.foundry = foundryBlock(entries?.own, ownDocumentSystem(fm.type));
    record.documentation = entries?.doc?.key ? readCanonicalKey(entries.doc.key) : null;
    if (entries?.doc?.key) {
        const doc = buildDocRecord({
            frontmatter: fm,
            address,
            entry: entries.doc,
            file: record.file,
            contentPackage,
            anchors: record.anchors ?? [],
        });
        const existing = records.find((one) => one.documents && one.file.path === record.file.path);
        if (existing) Object.assign(existing, doc);
        else records.push(doc);
    }
}

/**
 * Emit this package's content index.
 *
 * @param {object} [options] - Options.
 * @param {string} [options.contentBase] - The content tree; defaults to the
 *   configured `paths.content`.
 * @param {string} [options.outDir] - Where to write; defaults to the configured
 *   `paths.contentIndex`.
 * @param {object} [options.config] - A resolved configuration; loaded when omitted.
 * @param {PreparedContentIndex} [options.publication] - Complete preparation for this tree and configuration.
 * @param {boolean} [options.check=false] - Emit a check build's index: the
 *   publication was prepared in the `skip` SQL mode, and the output directory
 *   is stamped with {@link module:engine/check-build.CHECK_BUILD_MARKER} so no
 *   release step accepts it. Without it, a publication prepared in the `skip`
 *   mode is refused and any earlier stamp in the directory is removed.
 * @returns {{file: string, notes: number, assets: number, records: number,
 *   bytes: number, full: number, draft: number, stub: number,
 *   dictionary: {file: string, rows: number}, terms: {file: string, rows: number}}}
 *   Where it was written, how many notes and how many assets it holds, how many
 *   records that is in all, its size, and the ladder those notes sit on — so
 *   the ratio of written to unwritten is visible on every build rather than
 *   discovered in a year — and where the `dictionary` and `terms` datafiles
 *   were written beside it, with their row counts.
 * @throws {Error} When the content tree is absent, or when it yields no note at
 *   all — an empty index is indistinguishable from a mis-pointed tree, and a
 *   reader would take it as the authoritative statement that this package has
 *   no content.
 */
export function emitContentIndex({ contentBase, outDir, config, publication, check = false } = {}) {
    const resolved = config ?? publication?.config ?? loadPackConfig();
    const tree = path.resolve(contentBase ?? publication?.contentBase ?? resolved.paths.content);
    const dir = outDir ?? resolved.paths.contentIndex;
    const contentPackage = resolved.contentPackage;
    assertPrivateArtRoots(privateArtRoots(resolved), [
        path.join(dir, metadataFileName(contentPackage)),
        ...["dictionary", "terms"].map((relation) =>
            path.join(dir, `${contentPackage}-${relation}.jsonl`),
        ),
    ]);

    if (!fs.existsSync(tree) && needsContentTree(resolved)) {
        throw new Error(`no content tree at ${tree}`);
    }

    // The identities a Foundry address is derived against. Resolved once and
    // passed down, the way the manifest emission does it, so the walk stays a
    // pure function of its context. A configuration that names no Foundry
    // package yields a context whose notes simply carry no UUID.
    // Only the identities a UUID is a function of — the package id and the pack
    // router. Deliberately not the manifest's full context: whether a package
    // publishes pages is no part of an address, and depending on it would make
    // the index refuse to build for a configuration that is perfectly able to
    // state one.
    const parsed = publication?.parsed ?? new Map();
    if (
        publication &&
        (!preparedPublications.has(publication) ||
            publication.config !== resolved ||
            publication.contentBase !== tree ||
            !Array.isArray(publication.records) ||
            !(publication.parsed instanceof Map) ||
            !(publication.expandedBodies instanceof Map) ||
            !(publication.foundryBodies instanceof Map))
    )
        throw new Error(
            "Use await prepareContentIndex({ config, contentBase }) for this publication's source tree and configuration",
        );
    if (publication?.sqlMode === "skip" && !check)
        throw new Error(
            "This publication belongs to a check build; emit it with emitContentIndex({ check: true }), which marks the output as a check build",
        );
    const records = cloneAddressState(
        publication?.records ??
            publicationIndexRecordsFor({ contentBase: tree, config: resolved, parsed }),
    );
    assertSettlementRecords(records, {
        fileOf: (record) => noteFile(tree, record),
        rawOf: (file) => parsed.get(file)?.raw,
        foreignIndex: loadForeignIndexes(resolved, [contentPackage]).index,
        foreignStubs: loadForeignIndexes(resolved, [contentPackage]).stubs,
        config: resolved,
        exceptionTracker: publication?.exceptionTracker,
        settlementWarnings: publication?.settlementWarnings,
    });
    const notes = records.filter(isNoteRecord);
    const needsPreparation =
        !publication &&
        (notes.some(
            (record) =>
                dynamicPublicationBody(parsed.get(noteFile(tree, record))?.body) ||
                record.data?.events?.length,
        ) ||
            derivedSections(notes, {
                rawOf: (file) => parsed.get(file)?.raw,
                fileOf: (record) => noteFile(tree, record),
                config: resolved,
                includeGm: true,
                foreignIndex: loadForeignIndexes(resolved, [contentPackage]).index,
                foreignStubs: loadForeignIndexes(resolved, [contentPackage]).stubs,
            }).size > 0 ||
            adventureViewSections(notes, {
                fileOf: (record) => noteFile(tree, record),
                config: resolved,
            }).size > 0);
    if (needsPreparation)
        throw new Error(
            "Dynamic content-index publication requires await prepareContentIndex({ config, contentBase }); pass its result as emitContentIndex({ config, contentBase, publication })",
        );
    if (
        publication &&
        notes.some((record) => {
            const file = noteFile(tree, record);
            const body = publication.expandedBodies.get(file);
            const native = publication.foundryBodies.get(file);
            return (
                !parsed.has(file) ||
                typeof body?.markdown !== "string" ||
                !Array.isArray(body.lineMap) ||
                typeof native?.markdown !== "string" ||
                !Array.isArray(native.lineMap)
            );
        })
    )
        throw new Error(
            "Incomplete content-index bodies: run await prepareContentIndex({ config, contentBase }) before publication",
        );
    const referenceName = sourceReferenceNames(records, {
        contentPackage,
        config: resolved,
        foreignReferences: () => loadForeignIndexes(resolved, [contentPackage]).references,
    });
    const art = assetAddressIndex(records, { config: resolved });
    const publicLexical = publication ? undefined : lexicalSectionsFor(records, records);
    const allLexical =
        publication ? undefined : lexicalSectionsFor(records, records, { audience: "all" });
    const nativePublicLexical =
        publication ? undefined : (
            lexicalSectionsFor(
                records.filter((entry) => !isGmNote(entry)),
                records,
            )
        );
    for (const record of notes) {
        const file = noteFile(tree, record);
        const lexical = publicLexical?.get(
            canonicalKey(contentPackage, "note", record.type, record.shortcode),
        );
        const authored = parsed.get(file);
        const expanded =
            publication?.expandedBodies.get(file) ??
            insertLexicalSections(authored.body, lexical, { syntax: publication?.syntax });
        const native =
            publication ? undefined : (
                insertLexicalSections(
                    authored.body,
                    (isGmNote(record) ? allLexical : nativePublicLexical)?.get(
                        canonicalKey(contentPackage, "note", record.type, record.shortcode),
                    ),
                    { syntax: publication?.syntax },
                )
            );
        const pageSource = publication?.foundryBodies.get(file) ?? {
            ...native,
            source: authored.body,
            file,
            bodyLine: authored.bodyLine,
            referenceName: (target) => (target ? referenceName(target) : record.name?.full),
        };
        projectPublicationBody(records, record, expanded.markdown, {
            contentPackage,
            manifest: { ...foundryIdentities(resolved), syntax: publication?.syntax },
            resolveRole: (address) => embedRole(art, address),
            foundryBody: pageSource.markdown,
            pageSource,
            syntax: publication?.syntax,
        });
    }
    const assetBindings = checkForeignAssetBindings(resolved);
    if (assetBindings.length)
        throw Object.assign(new Error(assetBindings.map(formatDiagnostic).join("\n")), {
            located: true,
        });
    if (records.length === 0) {
        throw new Error(
            `${tree} yielded no notes, so the index would state that this ` +
                `package has no content`,
        );
    }

    const visible = publishedIndexRecords(records, contentPackage);
    const text = serializeContentIndex(visible, loadForeignIndexes(resolved, [contentPackage]));
    const file = path.join(dir, metadataFileName(contentPackage));

    // The `dictionary` and `terms` relations as datafiles beside the index, for
    // `jq`, an editor or another package. Nothing in the build reads them back.
    const derived = dictionaryAndTermRows(
        visible.map((record) => encodeAddresses(projectPopulationRecord(record, "public"))),
        records.map((record) => encodeAddresses(projectPopulationRecord(record, "public"))),
        { audience: "public", privacyRecords: records.map((record) => encodeAddresses(record)) },
    );
    const serialized = Object.fromEntries(
        ["dictionary", "terms"].map((relation) => [relation, serializeRows(derived[relation])]),
    );
    fs.mkdirSync(dir, { recursive: true });
    if (check) writeCheckBuildMarker(dir, contentPackage);
    else clearCheckBuildMarker(dir);
    fs.writeFileSync(file, text);
    const datafiles = {};
    for (const relation of ["dictionary", "terms"]) {
        const rowsFile = path.join(dir, `${contentPackage}-${relation}.jsonl`);
        fs.writeFileSync(rowsFile, serialized[relation]);
        datafiles[relation] = { file: rowsFile, rows: derived[relation].length };
    }

    // Counted separately because they are genuinely different numbers: an item
    // note yields a second record for its documentation journal and a file
    // yields an asset record, so reporting records as notes would overstate how
    // large the tree is.
    const noteRecords = records.filter(isNoteRecord);
    const assets = records.filter(isAssetRecord).length;
    // Read off the records rather than from a second pass over the tree: a stub
    // is the note whose address the emitter just withheld, and a draft is the
    // tag the note carries, so both are already in hand.
    const stub = noteRecords.filter(isStub).length;
    const draft = noteRecords.filter((record) => !isStub(record) && isDraftNote(record)).length;
    return {
        file,
        notes: noteRecords.length,
        assets,
        records: records.length,
        bytes: Buffer.byteLength(text),
        full: noteRecords.length - stub - draft,
        draft,
        stub,
        ...datafiles,
    };
}
