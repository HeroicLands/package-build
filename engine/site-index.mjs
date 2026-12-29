/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * This work is licensed under the GNU General Public License v3.0 (GPLv3).
 * You may copy, modify, and distribute it under the terms of that license.
 *
 * For full terms, see the LICENSE.md file in the project root or visit:
 * https://www.gnu.org/licenses/gpl-3.0.html
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **The address index a site build resolves its wikilinks against.**
 *
 * Every consumer that publishes a content tree as a website has to answer the
 * same question — given `[[Something]]`, which page? — and every one of them
 * answered it with its own copy of the same 150 lines. `sohl`'s and
 * `sohl-thalorna`'s site builds still share 147 identical lines of it, comments
 * and indentation aside. This is that shared half, lifted out whole.
 *
 * **What stays with the consumer: how a page gets its address.** The URL
 * scheme, the section a note is filed under, whether developer docs are part of
 * the site at all — those genuinely differ, and the two builds differ on all
 * three. So this takes *entries that already know their own URL* and does the
 * part that is the same everywhere: index them, merge the foreign packages in,
 * and report what cannot be addressed unambiguously.
 *
 * **Two key spaces, one map**, and both are addresses. `section/slug` and
 * `type/shortcode` are unique by construction, so they always resolve.
 * `type/shortcode` is the authored form; the canonical
 * `package-system-type-shortcode` is set alongside it, which is what a
 * cross-package link and every merged foreign entry use. A
 * cross-package target states its package and usually not its system, so it is
 * matched by the segments it supplies rather than fetched by an exact key —
 * one hit resolves, and anything else is a finding.
 *
 * **A page's *name* is not a key**, so two pages of one type may share a
 * display name.
 *
 * **It reports rather than exits.** A build script owns its diagnostics and its
 * exit code; this returns what it found. That is the same rule the rest of the
 * engine follows, and it is what lets these cases be tested at all.
 *
 * @module
 */

import { buildReferenceTargets } from "./reference-targets.mjs";
import { standingsDigest } from "./standings.mjs";
import { currencyDigest } from "./currencies.mjs";
// The leaf reader, shared with the content index and the link checker, so a
// page's anchors are read once rather than re-derived a third way here.
import { collectAnchors, eventAnchors } from "./anchors.mjs";

import { resolveShortcodeReference } from "./shortcode-references.mjs";

import path from "node:path";

import { canonicalKey, readCanonicalKey } from "./content-address.mjs";
import {
    readQualifier,
    parseAddress,
    renderAddress,
    isAddressTuple,
    ownDocumentSystem,
    expandAddress,
    systemDocumentAddresses,
} from "./address.mjs";
import { NOTE_SYSTEM } from "./systems.mjs";
import { contentPackage } from "./content-package.mjs";
import { reckoningContext } from "./reckoning-markers.mjs";
import { normalizeCurrentDate } from "./current-date.mjs";
// The declared tag vocabulary, which is where `draft` is stated.
import { isGmNote, isDraftNote } from "./note-vocabulary.mjs";

/**
 * One page the site will publish, as the index needs to see it.
 *
 * @typedef {object} SiteEntry
 * @property {string} kind   `"content"` for a note compiled from the content
 *                           tree. Only content entries take part in
 *                           type-scoped indexing; anything else is carried
 *                           through unindexed.
 * @property {object} fm     The note's frontmatter.
 * @property {string} name   Display name.
 * @property {string} [slug]  URL segment.
 * @property {string} [base] Source file's basename, e.g. `Climbing.md`.
 * @property {string} url    The page's published address.
 * @property {string} [body] The note's markdown body, for its anchors. A
 *                           content entry always carries one; absent, the
 *                           page is indexed as declaring none.
 * @property {object[]} [anchors] The anchors the body declares, when the
 *                           caller holds them already — a content-index
 *                           record's — in place of reading `body`.
 */

/**
 * The resolved index and everything a wikilink resolver reads beside it.
 *
 * @typedef {object} SiteIndex
 * @property {import("../content-config.mjs").ContentBuildConfig} [config] - The resolved configuration.
 * @property {Map<string, {url: string, name?: string, draft?: boolean, anchors?: Set<string>|Record<string, string>}>} index
 *                                       Address → page. `draft` says the page
 *                                       carries the `draft` tag, which marks a
 *                                       link *into* it. `anchors` names the
 *                                       `{#slug}` sections it declares — a
 *                                       `Set` for a local page, or the
 *                                       `{slug: uuid}` map a foreign manifest
 *                                       publishes — and is absent where
 *                                       neither build recorded one.
 * @property {Set<string>} ambiguous     Short addresses claimed by two
 *                                       packages, and so deliberately absent
 *                                       from `index`.
 * @property {Set<string>} contentTypes  Every type the resolver should read as
 *                                       an address qualifier, local and foreign.
 * @property {Map<string, {name: string, url: string, subType?: string}>} refIndex
 *                                       `type:shortcode` → page, for callers
 *                                       resolving embedded references (a
 *                                       being's items, say).
 */

/**
 * Merge the packages this build does not publish into the local index.
 *
 * Every canonical key is globally unique, so a foreign manifest merges straight
 * in — one map, one lookup, no precedence rule. It runs before the local pass
 * writes a single key, so a local page always ends up owning its own address.
 *
 * The short `type/shortcode` form is merged too, because a bare `[[doc-xyz]]`
 * carries no package and must still find a foreign note when exactly one
 * package publishes that address. Claimed by two, it is genuinely ambiguous and
 * the author writes the qualified form. **Local wins**: a live build is
 * authoritative and a
 * vendored manifest can only be staler, so a short key the local tree already
 * claims is left alone.
 *
 * @param {Map<string, object>} index - The local index, mutated.
 * @param {Map<string, {package: string, type?: string}>} foreignIndex - Merged in.
 * @returns {{ambiguous: Set<string>}} The short `type/shortcode` forms two
 *   foreign packages claim — those are left out of the index, so a resolver
 *   can say *ambiguous* rather than *nothing answers*.
 */
function mergeForeign(index, foreignIndex) {
    const short = new Map();
    const ambiguous = new Set();

    for (const [key, value] of foreignIndex) {
        index.set(key, value);

        const parts = readCanonicalKey(key);
        if (!parts) continue;
        const shortKey = `${parts.type}/${parts.shortcode}`;
        if (short.has(shortKey) && short.get(shortKey).package !== value.package) {
            ambiguous.add(shortKey);
        } else {
            short.set(shortKey, value);
        }
    }

    for (const key of ambiguous) short.delete(key);
    for (const [key, value] of short) {
        if (!index.has(key)) index.set(key, value);
    }
    return { ambiguous };
}

/**
 * Build the address index a site's wikilink resolver reads.
 *
 * @param {readonly SiteEntry[]} entries - Every page the site will publish,
 *   each already knowing its own `url`. An entry may carry the `anchors` its
 *   body declares, from a content-index record, in place of the body they are
 *   read from.
 * @param {object} [options] - Cross-package inputs.
 * @param {string} [options.package] - The builder's own content package.
 * @param {string} [options.currentDate="720.1"] - Setting-wide neutral date for recurring events.
 * @param {Map<string, {package: string, type?: string}>} [options.foreignIndex]
 *   The merged index from `loadForeignIndexes`. Omit when the build publishes
 *   no cross-package links.
 * @param {Set<string>} [options.noIndexPackages] - Packages declared
 *   `contentIndex: false` — a Foundry dependency only, with no fetched index.
 *   A link naming one fails naming the key, rather than reading as prose or an
 *   ordinary dead address.
 * @param {import("../content-config.mjs").ContentBuildConfig} [options.config] - The resolved configuration.
 * @param {object[]} [options.records] - Content-index records.
 * @param {Map<string, object>} [options.foreignReferences] - Foreign reference targets.
 * @param {import("./content-session.mjs").ContentSyntax} [options.syntax] - Exact-text scanner projections.
 * @returns {SiteIndex} The index, and what could not be addressed unambiguously.
 */
export function buildSiteIndex(
    entries,
    {
        config,
        foreignIndex = new Map(),
        noIndexPackages = new Set(),
        package: builderPackage,
        currentDate,
        records = [],
        foreignReferences = new Map(),
        syntax,
    } = {},
) {
    const index = new Map();
    const contentTypes = new Set();
    const refIndex = new Map();
    // Every package an address may name: this build's own, plus every one a
    // vendored manifest speaks for. Without it `readQualifier` cannot see the
    // leading package segment of a canonical address, and `kethira-place-x`
    // reads as the unknown type `kethira`.
    const ownPackage = builderPackage ?? contentPackage();
    const packages = new Set(ownPackage ? [ownPackage] : []);

    // A page is addressed by `(type, shortcode)` and nothing else. Its name,
    // filename and bare slug are not keys, so two pages of a type may share
    // a name. A page carries no section either — a section is a listing the
    // configuration declares, not part of any address.

    // A foreign package may use a type this build has never seen. Seeding those
    // is what lets the resolver recognise `polity-xyz` as an address at all —
    // without it the link reads as prose and silently loses its href.
    for (const value of foreignIndex.values()) {
        if (value.type) contentTypes.add(value.type);
        if (value.package) packages.add(value.package);
    }

    // Merged *before* the local type-scoped pass below, so a local page always
    // ends up owning its own canonical `package-system-type-shortcode` address: the
    // local write lands last and wins. `loadForeignIndexes` already excludes
    // the local packages, so a manifest should never carry one — this is what
    // makes that a belt-and-braces rather than the only thing standing between
    // a stale vendored manifest and a shadowed local page.
    const { ambiguous } = mergeForeign(index, foreignIndex);

    // A GM stub resolves references even when no content page replaces it.
    for (const record of records) {
        if (!isGmNote(record) || !record.address || !record.shortcode) continue;
        contentTypes.add(record.type);
        const value = {
            name: record.name?.full ?? record.name,
            gm: true,
            noteAnchors: record.anchors ?? [],
        };
        index.set(`${record.type}/${record.shortcode}`.toLowerCase(), value);
        const pkg = record.package ?? ownPackage;
        index.set(
            canonicalKey(pkg, ownDocumentSystem(record.type), record.type, record.shortcode),
            value,
        );
        index.set(canonicalKey(pkg, "note", record.type, record.shortcode), value);
    }

    for (const e of entries) {
        // Only a content note is addressable; anything else is carried
        // through and takes no part in type-scoped indexing.
        if (e.kind !== "content") continue;
        const type = String(e.fm.type).toLowerCase();
        contentTypes.add(type);
        // `subType` rides along because a caller resolving a reference often
        // needs to know what it found, not only where it is: an infobox groups
        // a being's skills by the family each skill note declares, and that
        // fact lives on the target rather than on the reference.
        // The rungs and posts a body confers, carried for the same reason
        // `subType` is: a being states a rank as a number, and what that
        // number is called is declared on the body.
        const standings = standingsDigest(e.fm);
        // A currency note's coins, carried so a polity's infobox resolves
        // the pars it does not state itself.
        const currency = currencyDigest(e.fm);
        const noteAnchors = e.anchors ?? collectAnchors(e.body ?? "", 1, undefined, syntax);
        const value = {
            url: e.url,
            name: e.name,
            draft: isDraftNote(e.fm),
            gm: isGmNote(e.fm),
            noteAnchors,
            ...(e.fm.subType ? { subType: e.fm.subType } : {}),
            ...(standings ? { standings } : {}),
            ...(currency ? { currency } : {}),
            // The `{#anchor}` slugs this page declares, so a `#section`
            // written against it can be checked rather than joined onto the
            // URL unverified. A Set even when empty: a page that declares no
            // anchor still has a definite answer for one an author names.
            anchors: new Set(noteAnchors.map((anchor) => anchor.slug)),
            // The note's event ids, which a wikilink may not name.
            eventAnchors: new Set(eventAnchors(e.fm).map((anchor) => anchor.slug)),
        };

        const shortcode = e.fm.shortcode;
        if (typeof shortcode === "string" && shortcode) {
            refIndex.set(`${e.fm.type}:${shortcode}`, {
                name: e.name,
                url: e.url,
                ...(e.fm.subType ? { subType: e.fm.subType } : {}),
            });
            index.set(`${type}/${shortcode}`.toLowerCase(), value);
            // The canonical address alongside the short one. The short form
            // stays because a bare `[[skill-lang]]` defaults to the citing
            // note's own package and must keep resolving unchanged; the
            // canonical form is what cross-package links use.
            // The page's package is the configured one — the site collection
            // resolves it and records it as `pkg`. Never read out of
            // frontmatter: a note declares no `package:`.
            index.set(
                canonicalKey(e.pkg ?? ownPackage, ownDocumentSystem(type), type, shortcode),
                value,
            );
            if (e.pkg) packages.add(e.pkg);
            // A web page is the readable `note` target for every type.
            if (ownDocumentSystem(type) !== NOTE_SYSTEM) {
                // The same page answers to its readable Address.
                index.set(canonicalKey(e.pkg ?? ownPackage, NOTE_SYSTEM, type, shortcode), value);
            }
            // The same page answers to each system document Address the note has.
            for (const key of systemDocumentAddresses(e.pkg ?? ownPackage, type, shortcode, e.fm))
                if (!index.has(key)) index.set(key, value);
        }
    }

    return {
        config,
        contentPackage: ownPackage,
        // Carried on the same context `resolvedDateFields` reads: a recurring
        // event's `next` is computed against this present.
        dateContext: {
            ...reckoningContext({ notes: records, config, contentPackage: ownPackage }),
            present: normalizeCurrentDate(currentDate),
        },
        referenceTargets: buildReferenceTargets(
            records,
            new Map([...foreignReferences, ...index]),
            config,
        ),
        index,
        ambiguous,
        contentTypes,
        packages,
        noIndexPackages,
        refIndex,
    };
}

/**
 * The address keys one page's figures are reachable by — the same two forms
 * {@link buildSiteIndex} assigns the page itself, so a `ref` crossing into it
 * resolves by exactly the address a wikilink would use.
 *
 * @param {string} pkg - The page's own content package.
 * @param {string} type - The note's `type`.
 * @param {string} shortcode - The note's `shortcode`.
 * @returns {Set<string>} The short `type/shortcode` key and the canonical
 *   `package-system-type-shortcode` one.
 */
export function figureIndexKeys(pkg, type, shortcode) {
    const system = ownDocumentSystem(type);
    const keys = new Set([
        `${type}/${shortcode}`.toLowerCase(),
        canonicalKey(pkg, system, type, shortcode),
    ]);
    if (system !== NOTE_SYSTEM) keys.add(canonicalKey(pkg, NOTE_SYSTEM, type, shortcode));
    return keys;
}

/**
 * Resolve a `ref` call's cross-note address to the target's own figures and
 * its own address — the `figures.note` a `ref` helper's render context reads,
 * built once and threaded into every page.
 *
 * Reads the written address exactly as a wikilink does
 * ({@link readQualifier}, {@link expandAddress}), so a `ref` crossing into
 * another note and a `[[…]]` link to the same note agree on what resolves and
 * what does not: a target naming no known type or no fetched package's index
 * is unresolved for both, and one address names one note for both.
 *
 * @param {string} target - The address as written, anchor already removed —
 *   {@link module:engine/wikilink-syntax.ParsedWikilink.target}.
 * @param {object} options
 * @param {import("../content-config.mjs").ContentBuildConfig} [options.config] - The resolved configuration.
 * @param {Set<string>} options.contentTypes - Every type this build reads as
 *   an address qualifier.
 * @param {Set<string>} options.packages - Every package an address may name.
 * @param {Set<string>} options.noIndexPackages - Packages declared
 *   `contentIndex: false`.
 * @param {string} options.contentPackage - The package a target with no
 *   package segment defaults to.
 * @param {Map<string, {url: string}>} options.siteIndexMap - {@link SiteIndex}'s
 *   own `index`, read for the target's existence and its URL.
 * @param {Map<string, Map<string, object>>} options.figuresByAddress - Every
 *   note's figures, by id, keyed as {@link figureIndexKeys} keys the note.
 * @returns {{url: string, figures: Map<string, object>}|undefined} The
 *   target's own address and figures, or `undefined` when the address names
 *   no note this build resolves.
 */
export function resolveCrossNoteFigures(
    target,
    {
        contentTypes,
        packages,
        noIndexPackages,
        contentPackage,
        siteIndexMap,
        figuresByAddress,
        config,
    },
) {
    const read = readQualifier(target, contentTypes, packages, noIndexPackages, config);
    if (!read || read.reason) return undefined;
    const key = expandAddress(read, { package: contentPackage, system: NOTE_SYSTEM });
    const shortKey = `${read.itemDoc ? "doc" : ""}${read.type}/${read.shortcode}`.toLowerCase();
    const entry = siteIndexMap.get(key) ?? siteIndexMap.get(shortKey);
    if (!entry) return undefined;
    const figures = figuresByAddress.get(key) ?? figuresByAddress.get(shortKey) ?? new Map();
    return { url: entry.url, figures };
}

/**
 * The per-page context a wikilink resolver takes.
 *
 * Assembled here so a consumer spells out only what is genuinely its own — the
 * source path, the citing note's type, and where errors collect — instead of
 * restating the whole index every call. Both site builds wrote this object by
 * hand, identically.
 *
 * @param {SiteIndex} built - The result of {@link buildSiteIndex}.
 * @param {object} options - Per-page inputs.
 * @param {string} options.src - Source path of the page being resolved, for
 *   diagnostics.
 * @param {string|null} [options.type] - The citing note's type, carried for a
 *   consumer's own diagnostics.
 * @param {object[]} options.errors - Collector the resolver appends to.
 * @param {string} [options.file] - The page's source file, which a link
 *   diagnostic names. Absent, `src` stands in.
 * @param {Map<string, object>} [options.foreignIndex] - The foreign index, for
 *   resolvers that distinguish a foreign hit from a local one.
 * @param {object} [options.assets] - The address space an `![[…]]` embed
 *   resolves against, shaped as every asset resolver reads one.
 * @param {object[]} [options.resolved] - Collector the resolver appends every
 *   resolved target's index entry to — the page's outbound edges, read off
 *   the one pass that resolves them.
 * @returns {object} The resolver context.
 *
 * There is deliberately **no `manifestsComplete`**: an unresolved cross-package
 * address is never softened while a manifest is missing, since the pack
 * compilers and the link checker do not soften it and one authored link must
 * not get two verdicts.
 */
export function wikiContext(
    built,
    { src, file, type = null, errors, foreignIndex = new Map(), assets, resolved },
) {
    return {
        config: built.config,
        index: built.index,
        foreign: foreignIndex,
        // The address space an embed resolves against. Separate from `index`
        // because the two hold different record shapes: a note's entry carries
        // a URL and a name, an asset's carries the path to a file.
        assets,
        collide: built.ambiguous,
        contentTypes: built.contentTypes,
        packages: built.packages,
        noIndexPackages: built.noIndexPackages,
        // The package a link written on this page defaults to when it names
        // none. Taken from the resolved configuration, the same source
        // the index's own addresses are built from, so a bare link cannot
        // resolve against a package the index never keyed.
        contentPackage: built.contentPackage,
        type,
        errors,
        src,
        file,
        resolved,
    };
}

/**
 * Resolve one Address against the site's canonical identity index.
 * A bare Shortcode requires a declared default type. The returned Address is
 * the complete tuple; URL and display name are presentation values.
 * @param {SiteIndex} siteIndex - The site index.
 * @param {unknown} ref - Tuple or authored reference.
 * @param {object} [hint] - A declared default type.
 * @returns {object|undefined} The matching page and tuple.
 */
export function resolveInfoboxRef(siteIndex, ref, hint) {
    if (hint?.kind === "shortcode") {
        const found = resolveShortcodeReference(
            [siteIndex.referenceTargets ?? siteIndex.index],
            ref,
            hint,
        );
        return found ?
                {
                    name: found.name,
                    url: found.url,
                    subType: found.subType,
                    address: found.address,
                    ...(found.standings ? { standings: found.standings } : {}),
                    ...(found.currency ? { currency: found.currency } : {}),
                    ...(found.gm ? { gm: true } : {}),
                }
            :   undefined;
    }
    const context = {
        config: siteIndex.config,
        package: siteIndex.contentPackage ?? contentPackage(),
        system: "note",
        types: siteIndex.contentTypes,
        packages: siteIndex.packages,
    };
    const tuple = parseAddress(ref, { ...context, type: hint?.type });
    if (tuple.reason) return undefined;
    const found =
        siteIndex.referenceTargets?.get(renderAddress(tuple)) ??
        siteIndex.index?.get(renderAddress(tuple));
    if (found)
        return {
            name: found.name,
            url: found.url,
            subType: found.subType,
            address: tuple,
            ...(found.standings ? { standings: found.standings } : {}),
            ...(found.currency ? { currency: found.currency } : {}),
            ...(found.gm ? { gm: true } : {}),
        };
    return undefined;
}
