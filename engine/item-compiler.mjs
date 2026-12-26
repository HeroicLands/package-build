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
 * **The Item pass, for any system** — everything about compiling a note into a
 * Foundry Item that is a fact about the *note format* rather than about a
 * particular game system.
 *
 * `sohl/items.mjs` was the whole of it, and every system-specific thing in it
 * was reached through one module-level constant read off SoHL's map. That is
 * exactly the shape a second system needs, so the class moved here and the two
 * halves declare what differs:
 *
 * | stated by the subclass | what it decides |
 * | --- | --- |
 * | `static documentSubtypes` | the block its notes write, the types it claims, the subtype each becomes |
 * | `commonSystem()` | the `system` keys this system's compiler writes on every item |
 * | `commonFlags()` | the `flags` it writes on every item, beside the authored ones |
 *
 * Everything else — claiming a note, looking the subtype up, resolving the art,
 * merging the authored `<system>.system` block, checking what was emitted
 * against the receiving schema, writing the envelope — is one implementation
 * serving both. That is not tidiness: it is the guarantee that a second
 * system's items are compiled by the code the first system's are, so a fix to
 * either is a fix to both.
 *
 * **The `system` block has two authors, and the split is deliberate.** The
 * declared fields come from the consuming repository's `itemBuilders` registry,
 * addressed by *this pass's system*, so a type both systems declare is built by
 * the right one. On top of that sits {@link SystemItemCompiler#commonSystem} —
 * the keys the compiler writes on its own initiative for every item of the
 * system, which no field declaration states and which nothing else could
 * therefore check. Both are checked against the receiving subtype's published
 * schema before the document is written.
 *
 * @module
 */

import { isAddressSegment } from "./address-charset.mjs";
import { canonicalKey } from "./address.mjs";
import { contentPackage } from "./content-package.mjs";
import { ITEM_NOTE_TYPES } from "./item-terms.mjs";
import log from "loglevel";

import { resolveName } from "./helpers.mjs";
import { BasePackCompiler } from "./base-compiler.mjs";
import { assertUniquePages, journalPageId, splitPages } from "./journals.mjs";
import { foundryPackageId } from "./content-package.mjs";
import { packRouter, routerFor } from "./pack-router.mjs";
import { itemDocEntryId, itemDocPointer } from "./item-docs.mjs";
// The whitelist and the per-type `system` builders both come from the resolved
// configuration, so the types this pass claims and the builders it compiles
// them with are one table — the consuming repository's, not this package's.
import { itemTypes, itemBuilder, hasItemBuilder, itemArt, itemFields } from "./item-registry.mjs";
// Which Foundry Item subtype a note's `type` compiles into. Looked up in the
// system's declared map, never inferred from the type itself.
import {
    documentSubtype,
    itemDocumentSubtype,
    itemTypeUnsupported,
    subtypeRow,
} from "./document-subtypes.mjs";
// The note-level `<system>:` block: `<system>.system` onto the document's
// `system` verbatim, and `<system>.img` / `.effects` / `.flags` overriding
// their shared top-level forms for this system alone.
import {
    blockDataProperty,
    blockProperty,
    claimedPaths,
    mergeSystemData,
} from "./system-block.mjs";
// The other direction of the same declaration: a field the *document* writes in
// play, which a note may not author and the builder does not emit.
import { assertNoDerivedFields } from "./derived-fields.mjs";
import { assertNoRuntimeOnlyFields } from "./runtime-only-fields.mjs";

/**
 * The description an item carries: a pointer to a page of its **item doc**,
 * the JournalEntry the journals pass compiles this same body into.
 *
 * The prose is not rendered into the item at all. Carrying it would duplicate
 * it onto every actor holding the item — 7.59 MB of copies across the actors
 * pack, of which 133 KB was distinct — where a link is 60 bytes and always
 * current. The two passes derive the target from the note's own id, so neither
 * has to see the other's output. `{#description}` selects the named page;
 * an item without that anchor points to its first page.
 *
 * An item with no prose points at nothing, exactly as the journals pass writes
 * no entry for it.
 *
 * @param {string} markdown - The note body, tables expanded and wikilinks
 *   resolved.
 * @param {object} fm - The note's frontmatter.
 * @param {string} name - The item's name.
 * @param {{source: string, lineMap?: object[], generatedFrom?: number, file?: string, bodyLine?: number, referenceName?: (target: string) => string|undefined}} [pageSource] - Captured private documentation provenance.
 * @param {{file?: string, bodyLine?: number, config?: object, router?: object}} [location] - Authored note location and captured build configuration/router.
 * @returns {string} The pointer, or "" for a note with no body.
 */
export function itemDescription(markdown, fm, name, pageSource, location = {}) {
    if (!String(markdown).trim()) return "";
    const router = location.router ?? (location.config ? routerFor(location.config) : packRouter());
    if (router.privateOf(router.resolveOrNull(fm, "JournalEntry")) && !pageSource)
        throw Object.assign(
            new Error(
                `${location.file || "<journal>"}:${location.bodyLine ?? 1}:1: error: private item documentation has no captured source provenance`,
            ),
            { located: true },
        );
    const pages = splitPages(
        markdown,
        name,
        undefined,
        undefined,
        pageSource ?
            { file: location.file, bodyLine: location.bodyLine, ...pageSource }
        :   undefined,
    );
    assertUniquePages(pages, name);
    const page = pages.find((entry) => entry.anchorSlug === "description") ?? pages[0];
    const pageId = journalPageId(itemDocEntryId(fm.id), page);
    return itemDocPointer(
        location.config?.foundryPackage ?? foundryPackageId(),
        fm.id,
        name,
        pageId,
        fm,
        router,
    );
}

/**
 * The Item compile pass of one game system.
 *
 * A subclass declares its {@link SystemItemCompiler.documentSubtypes} and, if
 * its system writes any, the {@link SystemItemCompiler#commonSystem} keys. It
 * declares nothing else: the class is abstract only in the sense that a map is
 * required, and instantiating it without one is a programming error rather than
 * a configuration one.
 */
export class SystemItemCompiler extends BasePackCompiler {
    static id = "items";
    static label = "item";

    /**
     * An Item **is** a system's data, so this pack takes only notes carrying
     * this system's block.
     */
    static requiresSystemBlock = true;

    /**
     * The Foundry document class this pass writes.
     *
     * Declared by the class that does the writing, so the table pairing a
     * system with its passes is derived from the passes themselves rather than
     * written out a second time — see
     * {@link module:engine/generate.systemCompilers}.
     *
     * @type {string}
     */
    static documentClass = "Item";

    /**
     * An Item carries one piece of art — its icon — which this pass writes from
     * the address the note names, falling back to the type's default art.
     *
     * `tokenIcon` is **not** among them: an Item places no token, so it has
     * nowhere to put a second picture.
     *
     * @type {readonly string[]}
     */
    static emitsArt = Object.freeze(["icon"]);

    /**
     * The note-type → document-subtype map this pass compiles against.
     *
     * Stated by the class rather than reached for through a module import, so
     * every decision the pass makes — which notes it claims, which subtype each
     * becomes, which registry builds it, which block it reads — reads one
     * declaration. A second system replaces that declaration and nothing else.
     *
     * @type {import("./document-subtypes.mjs").DocumentSubtypeMap|undefined}
     */
    static documentSubtypes = undefined;

    /**
     * The frontmatter block this pass reads, and the registry it addresses.
     *
     * @returns {string} The system's block name.
     */
    get system() {
        const map = /** @type {typeof SystemItemCompiler} */ (this.constructor).documentSubtypes;
        if (!map) {
            throw new Error(
                `${this.constructor.name} declares no \`documentSubtypes\` — an ` +
                    `Item pass reads its system's map to know which notes it ` +
                    `claims and what each becomes.`,
            );
        }
        return map.block;
    }

    /**
     * How many of each item type this pass wrote, for the summary. Every type
     * is present from the start so the tally reads as a census of the
     * whitelist rather than of what happened to compile.
     *
     * @type {Record<string, number>}
     */
    counts = Object.fromEntries([...itemTypes(this.corpus?.config)].map((t) => [t, 0]));

    /**
     * Every content type that compiles into an item **for this system**.
     *
     * The whitelist is the consuming repository's `itemBuilders` keys,
     * and the system's own map is a second filter on top of it: a type this
     * system maps onto some *other* document class is not an item however a
     * registry spells it, which is the "no wrongly-typed document" half of.
     * A type the map does not name at all is left to the registry — see
     * {@link SystemItemCompiler#itemSubtype}.
     *
     * @param {object} fm - The note's frontmatter.
     * @returns {boolean} True for a whitelisted item type.
     */
    selects(fm) {
        if (!fm.type || !itemTypes(this.corpus?.config).has(fm.type)) return false;
        const map = /** @type {typeof SystemItemCompiler} */ (this.constructor).documentSubtypes;
        const row = subtypeRow(/** @type {never} */ (map), fm.type);
        return !row || row.document === "Item";
    }

    /**
     * The `system` keys this pass writes for itself, and where each is read
     * from.
     *
     * A note authoring one is refused, because the compiler writes the key
     * unconditionally: the authored value is overwritten, or survives as the
     * wrong type in a shipped document. Declared here rather than named in the
     * refusal so that a second system states its own — see
     * {@link module:engine/derived-fields}.
     *
     * @type {readonly {key: string, from: string}[]}
     */
    static derivedSystemKeys = Object.freeze([]);

    /**
     * The derived system keys for a note type.
     * @param {string} type - The note type.
     * @returns {readonly {key: string, from: string}[]} The derived keys.
     */
    static derivedKeysForType(type) {
        return [];
    }

    /**
     * Refuse a note authoring a field it may not write.
     *
     * Two rules, which differ in where the value would have come from:
     *
     * - **Runtime-only.** A schema declares fields the document writes for
     *   itself — an affliction's `onsetDate` is the world time its onset fired
     *   at. A note authoring one compiles, because `<system>.system` is a
     *   verbatim passthrough and the field really is in the schema, and the
     *   result is shipped content carrying one world's play state with the
     *   build reporting success.
     * - **Derived.** This pass writes some keys from the note itself, so an
     *   authored one is overwritten or ships the wrong type.
     *
     * Both declarations say which fields, so nothing here knows a field name;
     * see {@link module:engine/runtime-only-fields} and
     * {@link module:engine/derived-fields}.
     *
     * @param {object} fm - The note's frontmatter.
     * @returns {void}
     * @throws {Error} When the note authors one.
     */
    assertAuthorable(fm) {
        assertNoRuntimeOnlyFields(fm, itemFields(fm.type, this.system, this.corpus?.config), {
            block: this.system,
            absPath: this.currentNote?.absPath,
        });
        assertNoDerivedFields(
            fm,
            [
                .../** @type {typeof SystemItemCompiler} */ (this.constructor).derivedSystemKeys,
                .../** @type {typeof SystemItemCompiler} */ (this.constructor).derivedKeysForType(
                    fm.type,
                ),
            ],
            { block: this.system, absPath: this.currentNote?.absPath },
        );
    }

    /**
     * The Foundry Item subtype a note compiles into.
     *
     * Item notes use the system mapping and a valid system-block override.
     * Consumer-defined types pass through unchanged.
     *
     * @param {object} fm - The note's frontmatter.
     * @returns {string} The document's `type`.
     */
    itemSubtype(fm) {
        const map = /** @type {typeof SystemItemCompiler} */ (this.constructor).documentSubtypes;
        if (ITEM_NOTE_TYPES.includes(fm.type))
            return itemDocumentSubtype(map, fm, { absPath: this.currentNote?.absPath });
        const declared = documentSubtype(/** @type {never} */ (map), fm.type, fm, {
            absPath: this.currentNote?.absPath,
        });
        return declared ?? fm.type;
    }

    /**
     * Select the registered builder, and with it the field specs, for the
     * Item subtype a note finally compiles into.
     *
     * A note type's own builder serves every subtype its map row emits. A
     * `<system>.type` that names another subtype takes that subtype's builder,
     * so a `containergear` note written as HM3 `miscgear` emits miscgear's
     * fields and no container capacity.
     *
     * @param {object} fm - The note's frontmatter.
     * @param {string} subType - The Item subtype the note compiles into.
     * @returns {string} The builder key.
     */
    itemRegistryType(fm, subType) {
        const { type } = fm;
        const map = this.constructor.documentSubtypes;
        const registered = (key) => hasItemBuilder(key, this.system, this.corpus?.config);
        if (!ITEM_NOTE_TYPES.includes(type) || !fm[this.system]?.type) return type;
        const row = subtypeRow(map, type);
        if (registered(type) && (row?.subType === subType || row?.subTypes?.includes(subType)))
            return type;
        if (registered(subType)) return subType;
        const rows = Object.entries(map.types).filter(
            ([key, row]) => row.document === "Item" && registered(key),
        );
        // A one-to-one mapping identifies the builder when a choice row also emits this subtype.
        return (
            rows.find(([, row]) => row.subType === subType)?.[0] ??
            rows.find(([, row]) => row.subTypes?.includes(subType))?.[0] ??
            subType
        );
    }

    /**
     * Skip an item note this system has no Item type for, with information
     * rather than an error: the system cannot express it, and the note still
     * compiles into its JournalEntry.
     *
     * @param {object} fm - The note's frontmatter.
     * @returns {boolean} True to skip the note.
     */
    skipNote(fm) {
        const map = /** @type {typeof SystemItemCompiler} */ (this.constructor).documentSubtypes;
        if (!map || !itemTypeUnsupported(map, fm)) return false;
        this.noteWarn(
            `${map.system} has no Item type for a "${fm.type}" note, so it compiles into no ` +
                `${map.system} Item; write \`${map.block}.type\` to give it one`,
            { rule: "compile.item-type-unsupported" },
        );
        return true;
    }

    /** An item is named by its own type in the log, not by "item". */
    noteLabel(fm) {
        return fm.type;
    }

    /**
     * The `system` keys this system's compiler writes on **every** item, beside
     * whatever the type's declared fields emit.
     *
     * Nothing by default, which is the honest position for a system that has
     * not said otherwise: a key written here lands on every document of every
     * type, so inventing one that the receiving DataModel does not declare
     * would be a finding on the whole pack.
     *
     * @param {object} fm - The note's frontmatter.
     * @param {object} at - What the pass already knows about this note.
     * @param {string} at.description - The pointer to the note's item doc.
     * @param {string} at.markdown - The note body, tables expanded and
     *   wikilinks resolved, for a system that reads an anchored section out of
     *   it.
     * @param {string} at.label - Human-readable context for error messages.
     * @returns {object} The shared `system` fields.
     */
    // eslint-disable-next-line no-unused-vars
    commonSystem(fm, { description, markdown, label }) {
        return {};
    }

    /**
     * The document's `flags` — whatever the note authors, and whatever this
     * system writes there of its own accord.
     *
     * The authored flags alone by default, which is the honest position for a
     * system that has not said otherwise. A system whose data model has nowhere
     * to record a shared fact keeps it here instead: HM3 writes the template
     * priority as `flags.hm3.templatePriority`, because it declares no `system`
     * field for it and an undeclared `system` key is discarded at load without
     * a word.
     *
     * **This is the one emitted key nothing else can check**. A `system`
     * key this pass invents is caught by the emitted-`system` check against the
     * receiving schema, but a flag is declared by no schema — so an omission
     * here is silent, and was: the Actor pass wrote the priority and this one
     * did not, for as long as there had been two passes.
     *
     * @param {object} fm - The note's frontmatter.
     * @returns {object} The flags to emit.
     */
    commonFlags(fm) {
        return blockProperty(fm, this.system, "flags", {});
    }

    /**
     * Construct the full compendium envelope for one item.
     *
     * @param {object} fm - The note's frontmatter.
     * @param {string} markdown - The body, tables expanded and wikilinks
     *   resolved.
     * @returns {object} The item document, keyed for the pack.
     */
    buildEntry(fm, markdown) {
        const system = this.system;
        const type = fm.type;
        const name = resolveName(fm);
        const description = itemDescription(
            this.documentationBody(fm, markdown),
            fm,
            name,
            this.journalPageSource(fm),
            {
                file: this.currentNote?.absPath,
                bodyLine: this.currentNote?.bodyLine,
                config: this.corpus?.config,
                router: this.journalRouter ?? this.router,
            },
        );
        const id = fm.id;
        const subType = this.itemSubtype(fm);
        const registryType = this.itemRegistryType(fm, subType);
        const built = {
            ...this.commonSystem(fm, { description, markdown, label: `item "${name}"` }),
            ...itemBuilder(registryType, system, this.corpus?.config)(fm),
        };
        // Whatever the note authors under `<system>.system`, at the DataModel's
        // own paths. A path a declared field already writes is left to that
        // field: its value came from the same authored place and went through
        // the field's own coercion.
        mergeSystemData(built, fm, {
            block: system,
            claimed: claimedPaths(itemFields(registryType, system, this.corpus?.config)),
        });
        // Every field whose authored value is an Address and whose emitted value
        // is a Shortcode, reduced once the block is whole — so a value the field
        // read and one authored straight at the destination go through the same
        // step.
        this.reduceEmittedAddresses(built, itemFields(registryType, system, this.corpus?.config));
        this.reportUndeclaredSystemData(fm, system, "Item", subType);
        // And what *this* pass wrote on its own initiative, which no field
        // declaration states and so no other check can see. Read off the
        // assembled block, so a key added to `commonSystem` is checked without
        // anyone remembering to list it.
        this.reportEmittedSystemData(built, {
            fm,
            block: system,
            documentType: "Item",
            subType,
            type,
            fields: itemFields(registryType, system, this.corpus?.config),
        });

        const effects = blockProperty(fm, system, "effects");
        // Read through the system block like every other item field.
        // `packFolder` names a folder note by its address.
        const folder = this.folderResolver(blockDataProperty(fm, system, "packFolder", null), {
            isAddress: true,
        });

        return {
            name,
            type: subType,
            // Nullish, not `||`: an art address resolves to `null` for a note
            // that names none and `""` for one that wants none, and only the
            // first may be replaced by the type's default.
            img: this.artPath(fm, "icon") ?? itemArt(registryType, system, this.corpus?.config),
            _id: id,
            system: built,
            effects: Array.isArray(effects) ? [...effects] : [],
            // Whatever the note authors, plus whatever this system records in
            // flags because its data model has nowhere else for it.
            flags: this.commonFlags(fm),
            _stats: this.stats,
            ownership: { default: 0 },
            folder,
            _key: `!items!${id}`,
        };
    }

    /** @inheritdoc */
    onDeclined(
        fm,
        { cause = this.currentNote?.firstFailure, source = this.currentNote?.absPath } = {},
    ) {
        if (
            !cause ||
            !source ||
            !isAddressSegment(fm?.type) ||
            !isAddressSegment(fm?.shortcode) ||
            !this.selects(fm) ||
            !this.eligibleFor(fm)
        )
            return;
        let subType;
        try {
            const map = /** @type {typeof SystemItemCompiler} */ (this.constructor)
                .documentSubtypes;
            if (Object.hasOwn(fm[this.system], "type")) itemDocumentSubtype(map, fm);
            subType = this.itemSubtype(fm);
        } catch {
            // An invalid subtype supplies no catalogue identity to retain.
            return;
        }
        if (!isAddressSegment(subType)) return;
        const key = canonicalKey(
            this.corpus?.config?.contentPackage ?? contentPackage(),
            this.system,
            subType,
            fm.shortcode,
        );
        if (!this.droppedItems.has(key)) this.droppedItems.set(key, { source, cause });
    }

    /** @inheritdoc */
    onCompiled(fm) {
        this.counts[fm.type]++;
    }

    /** @inheritdoc */
    reportCompiled(stats) {
        log.info(`Compiled ${stats.compiled} items:`);
        for (const [t, n] of Object.entries(this.counts)) {
            if (n > 0) log.info(`  ${t}: ${n}`);
        }
    }

    /** @inheritdoc */
    reportDetail(stats) {
        log.debug(`Skipped ${stats.skippedOther} non-item file(s) (no recognized type)`);
    }
}
