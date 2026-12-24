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
 * **The Actor pass, for any system** — the parts of compiling a note into a
 * Foundry Actor that belong to the note format rather than to a game system.
 *
 * The whole of it lived in `sohl/actors.mjs`, where the system-specific facts
 * were already funnelled through one map (`static documentSubtypes`) and one
 * block constant. A second system needs everything except the shape of the
 * `system` block itself, so all of it lives here and each half declares what
 * differs:
 *
 * | stated by the subclass | what it decides |
 * | --- | --- |
 * | `static documentSubtypes` | the block its notes write, the types it claims, the subtype each becomes |
 * | `buildEntry()` | the document its system's data model actually wants |
 *
 * What is shared is the machinery an actor of *any* system needs:
 *
 * - **The predefined-item catalogue.** Every Item pack's compiled output, read
 *   as one address space keyed by `subType:shortcode`, with a dependency
 *   catalogue behind it as a fallback rather than a peer.
 * - **Reference translation.** A being addresses its embedded items in the
 *   *note* vocabulary and the catalogue is keyed in the *document's*, so
 *   {@link SystemActorCompiler#embeddedSubtype} translates each reference
 *   forward through this system's map before the lookup.
 * - **Embedding.** Merging a note's overlay onto a catalogue entry, deriving a
 *   stable embedded id from the owning actor and the address, and re-keying the
 *   embedded document and its effects for the LevelDB flattening.
 * - **Anchored prose.** `{#appearance}` / `{#dossier}` are pulled out by
 *   {@link module:engine/anchored-sections}, re-exported here for the passes
 *   that reach it through this module; *which document field* each lands in is
 *   the system's, and is decided in `buildEntry`.
 *
 * @module
 */

import fs from "fs";
import path from "path";
import log from "loglevel";

import {
    canonicalKey,
    isAddressTuple,
    ownDocumentSystem,
    parseAddress,
    renderAddress,
} from "./address.mjs";
import { referenceValue } from "./secret-references.mjs";
import { itemSystemBlock, resolveItemDefaults, systemItemEntries } from "./system-item-entries.mjs";
import { deepMerge } from "./deep-merge.mjs";
export { deepMerge, isPlainObject } from "./deep-merge.mjs";
import { makeId } from "./helpers.mjs";
import {
    emitDiagnostic,
    formatDiagnostic,
    formatLocator,
    locateFrontmatterKey,
    positionOfFrontmatterPath,
} from "./diagnostics.mjs";
// The `{#appearance}` / `{#dossier}` convention is the note format's, so the
// extraction is shared; which field a section lands in stays the system's.
export { extractAnchorSection, renderSection } from "./anchored-sections.mjs";
import { misplacedAnchorSection } from "./anchored-sections.mjs";
import { BasePackCompiler } from "./base-compiler.mjs";
import { beingDefaultArt } from "./art-fields.mjs";
import { contentPackage } from "./content-package.mjs";
import { isNoteRecord, noteFile } from "./index-records.mjs";
// Which Foundry Actor subtype a note's `type` compiles into, and which note
// types are actors at all. Looked up in the system's declared map, never
// inferred from the type itself.
import { mapsNoteType, noteTypesFor, referencedSubtype, subtypeRow } from "./document-subtypes.mjs";
// An `items:` entry's `system:` overlay is merged verbatim, so it reaches the
// document by a path no field declaration sits on — including the
// fields the document is supposed to write for itself in play. `itemArt` is
// the same table the Item pass defaults from, so an entry that copies no
// template and names no art of its own carries what a note of its type would.
import { itemArt, itemFields, itemTypes } from "./item-registry.mjs";
import { runtimeOnlyIn, runtimeOnlyMessage } from "./runtime-only-fields.mjs";
import { derivedIn, derivedMessage } from "./derived-fields.mjs";
// A `model:` is an address, read by the same grammar every wikilink is,
// so an author writes one form and meets one set of messages.
import { readQualifier } from "./wikilinks.mjs";

/**
 * Strip compendium-only fields from a predefined item before embedding it
 * inside an actor's `items[]`. These fields belong on a top-level
 * compendium document, not on an embedded one.
 *
 * @param {object} item - The catalogue entry.
 * @returns {object} The entry, without its compendium-only fields.
 */
export function stripCompendiumFields(item) {
    // eslint-disable-next-line no-unused-vars
    const { _key, _stats, ownership, folder, ...rest } = item;
    return rest;
}

/**
 * The key one predefined item is held under, and every place that spells it.
 *
 * **The vocabulary is the document's, not the note's** — `subType` is the
 * Foundry Item subtype the compiled document carries, which is the only thing a
 * compiled pack (or an extracted dependency catalogue) records about what an
 * item *is*. An actor's frontmatter addresses the same item in the *note*
 * vocabulary, so a reference is translated forward through the system's map
 * before it reaches this function; see
 * {@link SystemActorCompiler#embeddedSubtype} for why the translation goes that
 * way and not the other.
 *
 * @param {string} subType - The Foundry Item subtype.
 * @param {string} shortcode - The item's `system.shortcode`.
 * @returns {string} The address, `subType:shortcode`.
 */
export function itemAddress(subType, shortcode) {
    return `${subType}:${shortcode}`;
}

/**
 * The key one predefined item is held under **for the package that publishes
 * it** — the address a `model:` naming that package resolves through.
 *
 * The unqualified {@link itemAddress} stays beside it, and the two answer
 * different questions. A `model` that names no package means *this* one and
 * takes the unqualified key, where a local definition still shadows a
 * dependency's. A `model` that names a package takes this one, which nothing
 * can shadow: that is the whole point of writing the package down.
 *
 * Not the canonical wikilink address, because this map is keyed in the
 * **document's** vocabulary — a Foundry Item subtype — while a canonical address
 * carries the *note* type. The two differ wherever a system maps a type to a
 * differently-named subtype, and translating here would put the translation in
 * two places.
 *
 * @param {string} pkg - The content package that publishes the item.
 * @param {string} subType - The Foundry Item subtype.
 * @param {string} shortcode - The item's `system.shortcode`.
 * @returns {string} The address, `package:subType:shortcode`.
 */
export function packagedItemAddress(pkg, subType, shortcode) {
    return `${pkg}:${subType}:${shortcode}`;
}

/**
 * The key one predefined item is held under **in the catalogue**, with the
 * shortcode folded to lower case.
 *
 * A shortcode is case-sensitive and routinely mixed — `Clb`, `LtShoe`,
 * `HsTunic` — while an **address** is not: `readQualifier` normalises what it
 * reads, and every canonical address is lowercase. So the moment a `model:` is
 * read as an address, `weapongear-clb` has to find the document whose
 * `system.shortcode` is `Clb`, and an exact match cannot.
 *
 * Folding is safe because the fold is already the address: no two items in any
 * published tree differ only by the case of their shortcode, and the rule
 * makes
 * that impossible rather than merely true.
 *
 * **This is not {@link itemAddress}, and must not become it.** That one seeds
 * {@link embeddedItemId}, so folding there would change the `_id` of every
 * embedded item whose identity carries a capital — a silent re-identification of
 * documents nothing about which had changed. The catalogue is a lookup table;
 * an id is a promise.
 *
 * @param {string} subType - The Foundry Item subtype.
 * @param {string} shortcode - The item's `system.shortcode`, in any case.
 * @param {string} [pkg] - The publishing package, for the qualified form.
 * @returns {string} The catalogue key.
 */
export function catalogueKey(subType, shortcode, pkg) {
    const folded = String(shortcode).toLowerCase();
    return pkg ? packagedItemAddress(pkg, subType, folded) : itemAddress(subType, folded);
}

/**
 * An item's own shortcode, read off its compiled document.
 *
 * **`system.shortcode`**, where a system's data model declares such a field.
 * Where it does not — HM3's has no such field — the handle instead lives in
 * that system's own flag namespace, `flags.<systemId>.shortcode`: a system
 * writes its per-document handle into its own flags and never another
 * system's, so a document extracted from one system's catalogue is read
 * through that system's namespace and no other. `system.shortcode` wins where
 * both are present.
 *
 * @param {object} doc - A compiled Item document, or an embedded item merged
 *   from one.
 * @param {string|null} [systemId] - The system whose catalogue `doc` was read
 *   from. Omitted or `null`, only `system.shortcode` is read.
 * @returns {string|undefined} The shortcode, or `undefined` when the document
 *   states neither.
 */
export function shortcodeOf(doc, systemId = null) {
    const own = doc?.system?.shortcode;
    if (own) return own;
    if (!systemId) return undefined;
    return doc?.flags?.[systemId]?.shortcode;
}

/**
 * What identifies one embedded item on its actor.
 *
 * **Its own shortcode** — read by {@link shortcodeOf} — not the entry's
 * top-level `shortcode`, which merely *selects* the catalogue template the
 * entry is written from and is never written to the document. Two daggers
 * may share a selector; they are two embodiments and each must declare its
 * own.
 *
 * The name is a last resort, for a **stand-alone** entry that names no template
 * and states no shortcode. It is a poor identity — presentation, and free to be
 * localized or to diverge — so it is not a fallback the compiler is content
 * with: two entries reducing to one identity is refused either way, and the
 * message says to state a `system.shortcode`.
 *
 * @param {object} item - The merged embedded item.
 * @param {string|null} [systemId] - The system this item's document was
 *   compiled or extracted for, so a document whose own data model carries no
 *   `system.shortcode` field is still read by its own flag namespace.
 * @returns {string} The identity, for {@link embeddedItemId}.
 */
export function embeddedIdentity(item, systemId = null) {
    const own = shortcodeOf(item, systemId);
    if (typeof own === "string" && own.trim()) return own.trim();
    return typeof item?.name === "string" ? item.name : "";
}

/**
 * The `_id` of one item embedded on an actor.
 *
 * Seeded by the owning actor, because an embedded id must be unique within its
 * **parent document** and nothing wider — so the namespace is already exactly
 * the scope the uniqueness is required in, and the largest namespace in the
 * four corpora holds 180 items, at which 64 bits collide with probability
 * around 10⁻¹⁵.
 *
 * **It takes no index**. Keying on a position meant reordering a being's
 * item list renumbered every id after the change, so a re-import created new
 * documents beside the old ones — while nothing about those documents had
 * changed, only their neighbours. The identity always exists or must be stated;
 * see {@link embeddedIdentity}.
 *
 * Keyed by the **document subtype**, so renaming a note type leaves every
 * embedded id where it was.
 *
 * @param {string} actorId - The owning actor's id.
 * @param {string} subType - The Foundry Item subtype.
 * @param {string} identity - From {@link embeddedIdentity}.
 * @returns {string} A 16-character Foundry id.
 */
export function embeddedItemId(actorId, subType, identity) {
    return makeId(actorId, itemAddress(subType, identity));
}

/**
 * Load every JSON file under each of `itemsSourceDirs`, returning one Map keyed
 * by {@link itemAddress} — the compiled document's **subtype** and its
 * shortcode, read by {@link shortcodeOf}. Folder docs and entries without a
 * shortcode are skipped. The `_key` field is stripped from each entry — it is
 * not part of the item data model.
 *
 * The directories are read as one address space, because an actor names an item
 * by `(type, shortcode)` and never by the pack it happens to ship in. Two local
 * Item packs claiming the same address is therefore ambiguous rather than a
 * last-one-wins ordering detail, and fails here.
 *
 * A **foreign** directory — the extracted item catalogue of a package this
 * repository depends on but does not contain — is a fallback rather than a
 * peer. A repository must be able to ship its own `skill:awar` that stands in
 * front of the system's, so a local address shadows a foreign one instead of
 * colliding with it. Local directories are therefore read first, and anything
 * already claimed is left alone.
 *
 * **Each foreign directory reads its own flag namespace.** A foreign entry's
 * `system` is the system its pack was published for, and that is the only
 * namespace {@link shortcodeOf} is asked to fall back to for it. An entry that
 * states no `system` reads its `package`'s namespace, which is that system
 * when the catalogue came from a system. A module such as `commons` publishes
 * a pack per system, so its name is never the namespace. A
 * document carrying another system's flag, sitting in this system's catalogue,
 * is exactly the defect a system writing outside its own namespace produces,
 * and is silently skipped rather than resolved.
 *
 * @param {readonly string[]} itemsSourceDirs - Every local Item pack's JSON tree.
 * @param {ReadonlyArray<string|{dir: string, package: string, system?: string|null}>} [foreignSourceDirs]
 *   Extracted dependency catalogues, consulted only for addresses no local
 *   pack defines.
 * @param {string|null} [system] - The system `itemsSourceDirs` were compiled
 *   for, so a local document whose data model carries no `system.shortcode`
 *   field is still read by its own flag namespace.
 * @returns {Map<string, object>} The predefined items, by address.
 */
export function loadItemsMap(itemsSourceDirs, foreignSourceDirs = [], system = null) {
    const map = new Map();
    const source = new Map();
    const shadowed = [];
    for (const itemsSourceDir of itemsSourceDirs) {
        if (!fs.existsSync(itemsSourceDir)) {
            // The generator orders the actors pass after every Item pass,
            // so a whole-package build cannot reach this. What can is a run
            // restricted to this one pack, or a caller constructing the
            // compiler itself — neither of which reordering a pack list fixes,
            // so the message does not suggest it.
            throw new Error(
                `Items source directory ${itemsSourceDir} does not exist — ` +
                    `an actor resolves its embedded items against the Item ` +
                    `packs' compiled output, so those packs must be compiled ` +
                    `before this one`,
            );
        }
        for (const name of fs.readdirSync(itemsSourceDir)) {
            if (!name.endsWith(".json")) continue;
            if (name.startsWith("folder_")) continue;
            const full = path.join(itemsSourceDir, name);
            let doc;
            try {
                doc = JSON.parse(fs.readFileSync(full, "utf8"));
            } catch (err) {
                emitDiagnostic({
                    rule: "actor.item-json-unparseable",
                    file: full,
                    severity: "warning",
                    message: `unparseable item JSON, skipping: ${err.message}`,
                });
                continue;
            }
            const shortcode = shortcodeOf(doc, system);
            if (!doc?.type || !shortcode) continue;
            const address = catalogueKey(doc.type, shortcode);
            const owner = source.get(address);
            if (owner && owner !== itemsSourceDir) {
                throw new Error(
                    `Two Item packs both define "${address}" (${owner} and ` +
                        `${itemsSourceDir}); an actor addresses an item by ` +
                        `(type, shortcode), so the address must be unique across ` +
                        `every Item pack`,
                );
            }
            source.set(address, itemsSourceDir);
            // eslint-disable-next-line no-unused-vars
            const { _key, ...rest } = doc;
            map.set(address, rest);
            // And under this package's own name, so a `model:` that names this
            // package explicitly resolves to the same item.
            map.set(catalogueKey(doc.type, shortcode, contentPackage()), rest);
        }
    }
    for (const foreignEntry of foreignSourceDirs) {
        // Each dependency's directory arrives with the package that published
        // it, so a foreign template gets its own canonical address
        // rather than sharing the local address space.
        const foreignDir = typeof foreignEntry === "string" ? foreignEntry : foreignEntry.dir;
        const foreignPackage = typeof foreignEntry === "string" ? null : foreignEntry.package;
        const flagNamespace =
            typeof foreignEntry === "string" ? null : (foreignEntry.system ?? foreignPackage);
        for (const name of fs.readdirSync(foreignDir)) {
            if (!name.endsWith(".json")) continue;
            if (name.startsWith("folder_")) continue;
            const full = path.join(foreignDir, name);
            let doc;
            try {
                doc = JSON.parse(fs.readFileSync(full, "utf8"));
            } catch (err) {
                emitDiagnostic({
                    rule: "actor.item-json-unparseable",
                    file: full,
                    severity: "warning",
                    message: `unparseable item JSON, skipping: ${err.message}`,
                });
                continue;
            }
            const shortcode = shortcodeOf(doc, flagNamespace);
            if (!doc?.type || !shortcode) continue;
            const address = catalogueKey(doc.type, shortcode);
            // eslint-disable-next-line no-unused-vars
            const { _key, ...rest } = doc;
            // Its own package-qualified address, which a `model:` naming that
            // package resolves through and nothing local can shadow.
            if (foreignPackage) {
                map.set(catalogueKey(doc.type, shortcode, foreignPackage), rest);
            }
            if (map.has(address)) {
                // Deliberate: this repository defines it, so its version wins.
                if (source.has(address)) shadowed.push(address);
                continue;
            }
            map.set(address, rest);
        }
    }
    if (shadowed.length) {
        log.info(
            `${shadowed.length} dependency item(s) shadowed by this ` +
                `repository's own: ${shadowed.slice(0, 5).join(", ")}` +
                (shadowed.length > 5 ? ", …" : ""),
        );
    }
    return map;
}

/**
 * The Actor compile pass of one game system.
 *
 * A subclass declares its {@link SystemActorCompiler.documentSubtypes} and
 * implements `buildEntry`, which is where the system's own data model is: what
 * an actor's `system` block holds, which art it defaults to, which frontmatter
 * becomes embedded items. Nothing above that line is a system's business.
 */
export class SystemActorCompiler extends BasePackCompiler {
    /** @type {Map<string, object>|undefined} */
    #itemNotes;
    /** @type {typeof import("./item-compiler.mjs").SystemItemCompiler} Required of each system subclass. */
    static itemCompiler;

    /** @type {string} Required of each system subclass: the item field holding its documentation pointer. */
    static itemDescriptionField;
    static id = "actors";
    static label = "actor";

    /**
     * **Both**, and they are two independent pictures. `icon` is the actor's
     * profile art — what a directory listing shows beside the name and what the
     * sheet header carries — and `tokenIcon` is what a token on the canvas
     * wears; unset, the token follows the profile.
     *
     * Declared on the shared class because both subclasses emit both. A system
     * whose actor genuinely carried only one would override it here rather than
     * leave the claim standing.
     *
     * @type {readonly string[]}
     */
    static emitsArt = Object.freeze(["icon", "tokenIcon"]);

    /**
     * Resolve an actor's profile and token art above its subtype default.
     * Being subtypes also select their declared person or creature artwork.
     *
     * **The default follows the note's `subType`**. Both addresses belong to
     * the package that ships them. A tree whose index cannot answer an
     * address — a dependency not yet fetched — falls through to the document
     * subtype's own default, so the document is never left with no art.
     *
     * `tokenIcon` unset follows `icon`, and the fallback is applied after
     * resolution rather than before: a note naming an icon and no token icon
     * means "the token wears the profile art", not "the token wears the
     * default".
     *
     * @param {object} fm - The note's frontmatter.
     * @param {string} fallback - The subtype's own default art path.
     * @returns {{img: string, token: string}} The two paths.
     */
    actorArt(fm, fallback) {
        const address = fm.type === "being" ? beingDefaultArt(fm) : null;
        const byTag = address ? this.artPathOf(address, "icon", "icon") : null;
        const base = byTag ?? fallback;
        // A note that names no art takes the default.
        const img = this.artPath(fm, "icon") ?? base;
        return { img, token: this.artPath(fm, "tokenIcon") ?? img };
    }

    /**
     * Report an `{#appearance}` or `{#dossier}` anchor on a heading
     * {@link extractAnchorSection} cannot read, rather than letting the field
     * it feeds compile blank with nothing to say why.
     *
     * @param {string} body - The note body.
     * @param {string} anchorId - `"appearance"` or `"dossier"`.
     * @param {string} ctx - The actor's label, for the message.
     * @returns {void}
     */
    checkAnchoredSection(body, anchorId, ctx) {
        const misplaced = misplacedAnchorSection(body, anchorId, this.currentNote?.bodyLine);
        if (!misplaced) return;
        this.noteError(
            `${ctx}: {#${anchorId}} sits on a heading below the top level, and only ` +
                `an H1 feeds the ${anchorId} field — move the heading to the top level ` +
                "or drop the anchor",
            { line: misplaced.line, rule: "actor.anchor-section-misplaced" },
        );
        this.errorCount++;
    }

    /**
     * Which `(actor, subType:identity)` each resolved entry claimed, and the
     * entry that claimed it first.
     *
     * The scope the check needs is **one note**, and the actor's id supplies it
     * for free: it is unique per note, so keying the map by it scopes the claim
     * without this having to be told where a note begins and ends. That matters
     * because {@link SystemActorCompiler#resolveEmbedded} is called per entry
     * and has no note lifecycle of its own.
     *
     * `frontmatter-lint.mjs` makes the same finding from frontmatter alone,
     * and this does not replace it — the lint is a separate command, so
     * without a check here a colliding pair would compile to two documents with
     * one `_id` and reach the LevelDB packer as an opaque duplicate key.
     *
     * @type {Map<string, string>}
     */
    #embeddedClaims = new Map();

    // An actor's embedded items are resolved against the *output* of the item
    // passes, so every Item pack compiles before this one. Declared rather than
    // left to the order `packs:` happens to list.
    static readsPackOutputOf = Object.freeze(["Item"]);

    /**
     * An Actor **is** a system's data, so this pack takes only notes carrying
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
    static documentClass = "Actor";

    /**
     * The note-type → document-subtype map this pass compiles against.
     *
     * Stated by the class rather than reached for through a module import, so
     * every subtype decision the pass makes — the actor's own, and each
     * embedded item reference's — reads one declaration that a subclass
     * compiling for another system replaces.
     *
     * @type {import("./document-subtypes.mjs").DocumentSubtypeMap|undefined}
     */
    static documentSubtypes = undefined;

    /** @type {readonly string[]} */
    itemsSourceDirs;
    foreignSourceDirs;

    /**
     * Every package a `model:` may name besides this one — the dependencies
     * whose item catalogues were supplied.
     *
     * @returns {Set<string>} The dependency package ids.
     */
    get foreignPackages() {
        return new Set(
            (this.foreignSourceDirs ?? [])
                .map((entry) => (typeof entry === "string" ? null : entry?.package))
                .filter(Boolean),
        );
    }

    constructor({ itemsSourceDirs = [], foreignSourceDirs = [], ...options }) {
        super(options);
        // Where the items passes wrote their JSON. Stated by the caller rather
        // than assumed to be this pack's sibling: the packs' locations are
        // configuration, and a consumer may put them anywhere. Every
        // Item pack, because a repository may ship more than one.
        //
        // **Optional, and empty is a legitimate package.** An Item pack is
        // system-bound by construction — Foundry requires `system` on Item
        // packs — so a deliberately system-agnostic module could satisfy a
        // requirement to declare one only by naming a system. `harn-ensemble`
        // is the case: its beings' embedded items address the `sohl` and `hm3`
        // catalogues, and it has a few affiliation notes of its own.
        //
        // The condition that matters is checked where it can be reported
        // precisely: {@link SystemActorCompiler#resolveEmbedded} errors per
        // unresolved `(type, shortcode)`, naming the actor. A package whose
        // actors embed nothing, or whose every address resolves against a
        // dependency catalogue through `foreignSourceDirs`, compiles with no
        // Item pack at all — and one that is genuinely missing an item fails,
        // saying which item and which actor rather than which pack is absent.
        Object.defineProperty(this, "itemsSourceDirs", {
            value: Object.freeze([...itemsSourceDirs]),
            writable: false,
        });
        // The dependency catalogues, if any. Not required: a repository that
        // holds every item its actors name needs none, and one that declares
        // no `itemCatalog: true` relationship gets an empty list.
        Object.defineProperty(this, "foreignSourceDirs", {
            value: Object.freeze([...foreignSourceDirs]),
            writable: false,
        });
    }

    /**
     * This pass's system map, or a message naming the class that forgot it.
     *
     * @returns {import("./document-subtypes.mjs").DocumentSubtypeMap} The map.
     */
    get documentSubtypes() {
        const map = /** @type {typeof SystemActorCompiler} */ (this.constructor).documentSubtypes;
        if (!map) {
            throw new Error(
                `${this.constructor.name} declares no \`documentSubtypes\` — an ` +
                    `Actor pass reads its system's map to know which notes it ` +
                    `claims and what each becomes.`,
            );
        }
        return map;
    }

    /**
     * The frontmatter block this pass reads.
     *
     * @returns {string} The system's block name.
     */
    get system() {
        return this.documentSubtypes.block;
    }

    /**
     * @param {object} fm - The note's frontmatter.
     * @returns {boolean} True for a note type the system maps onto an `Actor`.
     */
    selects(fm) {
        return mapsNoteType(this.documentSubtypes, fm.type, "Actor");
    }

    /**
     * The predefined items each actor's embedded items resolve against, loaded
     * before the walk from the items passes' output.
     *
     * @returns {Promise<void>}
     */
    async prepare() {
        await super.prepare();
        this.itemsMap = loadItemsMap(this.itemsSourceDirs, this.foreignSourceDirs, this.system);
        log.info(`Loaded ${this.itemsMap.size} predefined items for actor resolution`);
    }

    /**
     * Resolve neutral entries and return the system entries they did not consume.
     * @param {Map<string, object>} itemsMap - The compiled item catalogue.
     * @param {string} actorId - The owning actor's id.
     * @param {object} fm - The actor's frontmatter.
     * @param {object[]|null} declared - The system's authored item entries.
     * @param {string} ctx - Diagnostic context.
     * @returns {{items: object[], remaining: object[], remainingIndices: number[]}} The items and unmatched entries.
     */
    buildNeutralItems(itemsMap, actorId, fm, declared, ctx) {
        const findModel = (value) => {
            const tuple =
                isAddressTuple(value) ? value : (
                    parseAddress(value, {
                        package: this.corpus?.config?.contentPackage ?? contentPackage(),
                        system: "note",
                    })
                );
            if (!isAddressTuple(tuple)) return undefined;
            this.#itemNotes ??= new Map(
                (this.corpus?.records ?? [])
                    .filter(
                        (record) =>
                            isNoteRecord(record) &&
                            record.package &&
                            record.type &&
                            record.shortcode,
                    )
                    .map((record) => [
                        canonicalKey(record.package, "note", record.type, record.shortcode),
                        record,
                    ]),
            );
            const key = renderAddress(tuple);
            const foreign = this.linkIndex?.foreign?.get(
                canonicalKey(
                    tuple.package,
                    ownDocumentSystem(tuple.type),
                    tuple.type,
                    tuple.shortcode,
                ),
            );
            return this.#itemNotes.get(key) ?? foreign?.itemRecord;
        };
        const invalidModels = new Set();
        const safeFindModel = (address) => {
            const model = findModel(address);
            if (!model) {
                const tuple =
                    isAddressTuple(address) ? address : (
                        parseAddress(address, {
                            package: this.corpus?.config?.contentPackage ?? contentPackage(),
                            system: "note",
                        })
                    );
                const rejected =
                    isAddressTuple(tuple) && this.corpus?.rejectedNotes?.get(renderAddress(tuple));
                if (!rejected || invalidModels.has(address)) return undefined;
                let subtype;
                try {
                    subtype = itemSystemBlock(rejected.frontmatter, this.system)?.type;
                } catch {
                    return undefined;
                }
                const dropped =
                    subtype && this.droppedItem(subtype, tuple.shortcode, tuple.package);
                if (dropped) {
                    invalidModels.add(address);
                    this.noteError(
                        `${ctx}: model "${renderAddress(tuple)}" ${this.droppedItemCause(dropped)}`,
                        {
                            ...locateFrontmatterKey(
                                this.currentNote?.absPath,
                                "items",
                                tuple.shortcode,
                            ),
                            rule: "actor.item-predefined-missing",
                        },
                    );
                    this.errorCount++;
                }
                return undefined;
            }
            try {
                itemSystemBlock(model, this.system);
                return model;
            } catch (error) {
                if (!invalidModels.has(address)) {
                    invalidModels.add(address);
                    const sourceIndex = (fm?.data?.items ?? []).findIndex(
                        (entry) => entry?.model === address,
                    );
                    const position = positionOfFrontmatterPath(
                        this.currentNote?.absPath ?
                            fs.readFileSync(this.currentNote.absPath, "utf8")
                        :   "",
                        ["data", "items", sourceIndex, "model"],
                    );
                    const modelAddress =
                        isAddressTuple(address) ? renderAddress(address) : String(address);
                    this.noteError(`${ctx}: model "${modelAddress}": ${error.message}`, {
                        ...position,
                        rule: "actor.item-model-unresolved",
                    });
                    this.errorCount++;
                }
                return undefined;
            }
        };
        const planned = systemItemEntries(fm?.data?.items, declared, this.system, safeFindModel);
        for (const entry of fm?.data?.items ?? []) {
            if (!invalidModels.has(entry?.model) || typeof entry.key !== "string") continue;
            const index = planned.remaining.findIndex((candidate) => candidate?.key === entry.key);
            if (index >= 0) {
                planned.remaining.splice(index, 1);
                planned.remainingIndices.splice(index, 1);
            }
        }
        const items = [];
        for (const [index, entry] of planned.entries.entries()) {
            const {
                neutralModel,
                systemModel,
                neutral,
                override,
                index: sourceIndex,
                systemIndex,
            } = planned.sources[index];
            if (invalidModels.has(neutralModel)) continue;
            const source = neutralModel == null ? undefined : safeFindModel(neutralModel);
            const fieldsToApply = deepMerge(resolveItemDefaults(neutral, source), override ?? {});
            const {
                model: _model,
                type: _type,
                key: _key,
                kind: _kind,
                chance: _chance,
                img,
                ...fields
            } = fieldsToApply;
            const tuple = isAddressTuple(neutralModel) ? neutralModel : undefined;
            const systemRead =
                systemModel == null ? null : this.readModel(systemModel, sourceIndex, ctx);
            if (systemModel != null && !systemRead) continue;
            const modelBlock = itemSystemBlock(source, this.system);
            const useModel = tuple && modelBlock?.type;
            const read = systemRead ?? (useModel ? tuple : null);
            if (useModel && !systemRead && override && Object.hasOwn(override, "type")) {
                const { subType, problem } = this.embeddedSubtype(override.type);
                if (problem) {
                    const position = positionOfFrontmatterPath(
                        this.currentNote?.absPath ?
                            fs.readFileSync(this.currentNote.absPath, "utf8")
                        :   "",
                        [this.system, "items", systemIndex, "type"],
                        { key: true },
                    );
                    const row = subtypeRow(this.documentSubtypes, override.type);
                    const remedy =
                        row?.document === "Item" && row.subTypes ?
                            "write one of those subtypes"
                        :   "write a declared item type";
                    this.noteError(`${ctx}: ${this.system}.items type: ${problem}; ${remedy}`, {
                        ...position,
                        rule: "actor.item-type-invalid",
                    });
                    this.errorCount++;
                    continue;
                }
                entry.type = subType;
            }
            if (useModel && !systemRead) {
                const subtype = modelBlock.type;
                const key = subtype && catalogueKey(subtype, tuple.shortcode, tuple.package);
                if (subtype && !this.droppedItem(subtype, tuple.shortcode, tuple.package)) {
                    const ItemCompiler = this.constructor.itemCompiler;
                    if (!ItemCompiler)
                        throw new Error(
                            `${this.constructor.name} must declare a static itemCompiler`,
                        );
                    const compiler = new ItemCompiler({
                        contentBase: this.contentBase,
                        dest: this.outputDir,
                        skipDirectories: this.skipDirectories,
                        packSystem: this.system,
                    });
                    compiler.linkIndex = this.linkIndex;
                    compiler.corpus = this.corpus;
                    compiler.populationAudience = this.populationAudience;
                    const localModel = this.#itemNotes?.get(renderAddress(tuple)) === source;
                    const modelFile =
                        localModel && source.file?.path ? noteFile(this.contentBase, source) : null;
                    compiler.currentNote = modelFile ? { absPath: modelFile } : undefined;
                    try {
                        if (localModel) compiler.assertAuthorable(source);
                    } catch (err) {
                        if (modelFile) {
                            this.noteError(err.message, {
                                file: modelFile,
                                ...err.position,
                                rule: err.rule,
                            });
                        } else {
                            const position = positionOfFrontmatterPath(
                                this.currentNote?.absPath ?
                                    fs.readFileSync(this.currentNote.absPath, "utf8")
                                :   "",
                                ["data", "items", sourceIndex, "model"],
                            );
                            this.noteError(
                                `${ctx}: model "${renderAddress(tuple)}": ${err.message}`,
                                {
                                    ...position,
                                    rule: err.rule,
                                },
                            );
                        }
                        this.errorCount++;
                        continue;
                    }
                    compiler.currentNote = this.currentNote;
                    if (key && !itemsMap.has(key)) {
                        const built = compiler.buildEntry(source, "");
                        this.errorCount += compiler.errorCount;
                        for (const [findingKey, finding] of compiler.emittedFindings)
                            if (!this.emittedFindings.has(findingKey))
                                this.emittedFindings.set(findingKey, finding);
                        if (compiler.errorCount) continue;
                        const documentation = this.linkIndex?.foreign?.get(renderAddress(tuple));
                        const localDoc = this.corpus?.records?.find(
                            (record) =>
                                isAddressTuple(record.documents) &&
                                renderAddress(record.documents) ===
                                    canonicalKey(
                                        tuple.package,
                                        ownDocumentSystem(tuple.type),
                                        tuple.type,
                                        tuple.shortcode,
                                    ),
                        );
                        const anchors = documentation?.anchors ?? localDoc?.foundry?.note?.anchors;
                        const page = anchors?.description ?? anchors?.$lead;
                        if (page)
                            built.system[this.constructor.itemDescriptionField] =
                                `@UUID[${page}]{${built.name}}`;
                        else if (documentation?.uuid || localDoc?.foundry?.note?.uuid) {
                            this.noteError(
                                `${ctx}: data.items[${sourceIndex}] model's documentation has no published page; ` +
                                    "publish its documentation with a page or correct the model address and fetch the updated index",
                                {
                                    ...positionOfFrontmatterPath(
                                        this.currentNote?.absPath ?
                                            fs.readFileSync(this.currentNote.absPath, "utf8")
                                        :   "",
                                        ["data", "items", sourceIndex, "model"],
                                    ),
                                    rule: "actor.item-model-documentation-unpublished",
                                },
                            );
                            this.errorCount++;
                            continue;
                        }
                        itemsMap.set(key, built);
                    }
                }
            }
            const overlay = { ...fields, system: fields.system ?? {} };
            if (img) {
                const path = this.artPathOf(img, "icon", "icon");
                if (path) overlay.img = path;
            }
            const embedded = this.resolveEmbedded(
                itemsMap,
                actorId,
                systemRead?.type ?? entry.type,
                read?.shortcode ?? null,
                overlay,
                `data.items:${sourceIndex}`,
                ctx,
                {
                    fmKey: "items",
                    modelPackage: read?.package ?? null,
                    modelType: useModel && !systemRead ? modelBlock.type : undefined,
                    noteType: useModel && !systemRead ? source.type : undefined,
                    systemTypes: Boolean(useModel && !systemRead),
                },
            );
            if (embedded) items.push(embedded);
        }
        return { items, remaining: planned.remaining, remainingIndices: planned.remainingIndices };
    }

    /** @inheritdoc */
    reportDetail(stats) {
        log.debug(
            `Skipped ${stats.skippedOther} non-actor file(s) ` +
                `(not ${noteTypesFor(this.documentSubtypes, "Actor").join("/")}, ` +
                `package:${contentPackage()})`,
        );
    }

    /**
     * The Foundry Item subtype an embedded reference's `type` addresses.
     *
     * **The reference is in the note vocabulary; the address is in the
     * document's**. An actor writes `(type, shortcode)` with the type an
     * author authors, while {@link itemAddress} keys the predefined items by
     * the subtype each compiled document carries — so exactly one of the two
     * sides has to translate, and it is this one. The system's map is a
     * function from note type to subtype by construction; the reverse is not,
     * and a compiled document records nothing about the note that produced it,
     * so there is no honest way to key the addresses the other way round.
     *
     * @param {string} type - The type the reference names.
     * @returns {import("./document-subtypes.mjs").ReferencedSubtype} The
     *   subtype, or why the reference names none.
     */
    embeddedSubtype(type) {
        return referencedSubtype(this.documentSubtypes, type, "Item", { declared: itemTypes() });
    }

    /**
     * The default art for an embedded item's type, when the entry names none
     * of its own and copies no template that carries one.
     *
     * **The base case is {@link itemArt}**, keyed by the note vocabulary — the
     * same table an item note's own compile defaults from, because most
     * references are written in that vocabulary too (`weapongear`, `skill`,
     * `armorgear`). It is not the whole answer: a reference into a one-to-many
     * row may instead name one of the row's own **subtypes** directly — HM3's
     * `spell`, `invocation` and `psionic` are never a note's own `type`, only
     * `mysticalability`'s `hm3.type` discriminator ever writes them, so no
     * note-type table has a row for them. A system whose one-to-many rows are
     * addressed that way overrides this to answer for those subtypes too; see
     * `hm3/actors.mjs`.
     *
     * @param {string} type - The **note** type the reference names.
     * @param {string} subType - The document subtype it resolved to.
     * @returns {string} The default image path.
     */
    embeddedItemArt(type, subType) {
        return itemArt(type, this.system);
    }

    /**
     * Read an entry's `model:` — the address of the item it is a copy of.
     *
     * The address grammar is the wikilink one, so a `model` is written at
     * whatever length says what it means: `skill-wpnc` within this package,
     * `sohl-sohl-skill-wpnc` to reach another. The system segment defaults from
     * the block the entry sits in — `<system>.items` — which is what makes the
     * short form name an *Item* here while the same string in body prose names
     * a page.
     *
     * It replaced a top-level `shortcode:` that meant something different from
     * the `system.shortcode` beside it and could not say which package a
     * template came from.
     *
     * @param {unknown} model - The authored value.
     * @param {number} index - The entry's position, for the message.
     * @param {string} ctx - Diagnostic context (the actor's label).
     * @returns {{type: string, shortcode: string, package: string|null}|null}
     *   The parsed address, or `null` after reporting why it is not one.
     */
    readModel(model, index, ctx) {
        model = referenceValue(model);
        const key = `${this.documentSubtypes.block}.items`;
        const where = () =>
            locateFrontmatterKey(this.currentNote?.absPath, "items", String(model ?? ""));
        if (!isAddressTuple(model) && (typeof model !== "string" || !model.trim())) {
            this.noteError(`${ctx}: ${key}[${index}] \`model\` must be an address`, {
                ...where(),
                rule: "actor.item-model-required",
            });
            this.errorCount++;
            return null;
        }
        // The types this system maps, which are the ones a `model` may name, and
        // every package one may reach: this repository's own plus each
        // dependency whose item catalogue was loaded.
        const types = new Set(Object.keys(this.documentSubtypes.types));
        const localPackage = this.corpus?.config?.contentPackage ?? contentPackage();
        const packages = new Set([localPackage, ...this.foreignPackages]);
        const read = parseAddress(
            model,
            { types, packages, package: localPackage, system: this.system },
            { declared: true },
        );
        if (!read || read.reason) {
            const why =
                read?.reason === "shortcode-not-lowercase" ?
                    `spells its shortcode \`${read.shortcode}\` with a capital — ` +
                    "a shortcode is lowercase"
                : read?.reason === "unknown-type" ? "names no known content type"
                : "is not an address — write `type-shortcode`, or " +
                    "`package-system-type-shortcode` for another package's item";
            this.noteError(`${ctx}: ${key}[${index}] \`model: ${model}\` ${why}`, {
                ...where(),
                rule: "actor.item-model-invalid",
            });
            this.errorCount++;
            return null;
        }
        if (read.system !== this.system || !types.has(read.type)) {
            this.noteError(
                `${ctx}: ${key}[${index}] model must name a ${this.system} item, but names ${renderAddress(read)}`,
                { ...where(), rule: "actor.item-model-system" },
            );
            this.errorCount++;
            return null;
        }
        return read;
    }

    /** The retained failure of an Item in this build's local package and system. */
    droppedItem(subType, shortcode, pkg) {
        const localPackage = this.corpus?.config?.contentPackage ?? contentPackage();
        if (pkg && pkg !== localPackage) return undefined;
        return this.droppedItems.get(canonicalKey(localPackage, this.system, subType, shortcode));
    }

    /** Describe the source and retained cause of a rejected local model. */
    droppedItemCause(dropped) {
        return (
            `is dropped from ${formatLocator({ file: dropped.source })}; first cause: ` +
            formatDiagnostic(dropped.cause)
        );
    }

    /**
     * Resolve one embedded item from a `(type, shortcode?, overlay)`
     * descriptor. If `shortcode` is given, the predefined item is fetched
     * from `itemsMap` and the overlay deep-merged on top. If absent, the
     * descriptor must carry enough fields to stand alone. The embedded
     * item's `_id` is regenerated deterministically from
     * `(actorId, subType, shortcode, indexKey)` so re-exports are stable —
     * from the **document subtype**, so that renaming a note type leaves
     * every embedded id exactly where it was.
     * Returns null if the descriptor cannot be resolved.
     *
     * **An entry's `data:` is the authoring container, not a document field.**
     * Its art slot is read here and the container itself goes no further, so an
     * entry writing `data.icon` reaches the document as a resolved `img` and an
     * entry writing none takes its type's default — the same two rules an item
     * note compiles under, reached by the same functions.
     *
     * @param {Map<string, object>} itemsMap - The predefined items, by address.
     * @param {string} actorId - The owning actor's id, seeding embedded ids.
     * @param {string} type - The **note** type the reference names.
     * @param {string|null} shortcode - The referenced item's shortcode, or
     *   `null` for a stand-alone entry.
     * @param {object} overlay - The entry's remaining properties.
     * @param {string} indexKey - Where the reference sits, for a diagnostic.
     *   It names the entry in a message and does not reach the id.
     * @param {string} ctx - Diagnostic context (the actor's label).
     * @param {object} [at] - Where to locate a finding.
     * @param {string} [at.fmKey] - The frontmatter key the reference sits
     *   under, so an unresolved one is reported at the reference rather than
     *   at the note.
     * @param {string|null} [at.modelPackage] - The package a `model:` names,
     *   where the template comes from another package's catalogue. Given one,
     *   the packaged address is what resolves and nothing local shadows it.
     * @param {string} [at.modelType] - The model's type when the emitted type differs.
     * @param {string} [at.noteType] - The model note's type for field and art lookup.
     * @param {boolean} [at.systemTypes] - Types are resolved system item types.
     * @returns {object|null} The embedded item, or null when it resolved to
     *   nothing — always with a finding emitted.
     */
    resolveEmbedded(
        itemsMap,
        actorId,
        type,
        shortcode,
        overlay,
        indexKey,
        ctx,
        { fmKey, modelPackage = null, modelType, noteType, systemTypes = false } = {},
    ) {
        // Where a finding about this reference points. The value locates the
        // exact entry in a list; the key is the fallback when it cannot be
        // found, which still beats naming the note alone.
        const where = () =>
            locateFrontmatterKey(this.currentNote?.absPath, fmKey ?? "items", shortcode || type);

        const { subType, problem } = systemTypes ? { subType: type } : this.embeddedSubtype(type);
        if (problem) {
            this.noteError(`${ctx}: ${indexKey}: ${problem}`, {
                ...where(),
                rule: "actor.item-subtype-invalid",
            });
            this.errorCount++;
            return null;
        }
        // A model names one package. Omitted packages are completed at the
        // read boundary; native embedded identities use the local catalogue.
        const modelSubtype =
            modelType ?
                systemTypes ? modelType
                :   this.embeddedSubtype(modelType).subType
            :   subType;
        const address = catalogueKey(
            /** @type {string} */ (modelSubtype),
            shortcode ?? "",
            modelPackage ?? undefined,
        );

        // The entry's `system:` overlay is merged verbatim, so it reaches the
        // document without passing a single field declaration — which left it
        // the one position a runtime-only field would stay authorable at once
        // closed the item note's own. Asked of the **overlay** rather than of
        // the merged result: the template it merges onto is a compiled
        // document, which by then carries none, and a finding has to name what
        // this note wrote.
        const [runtimeOnly] = runtimeOnlyIn(
            overlay?.system,
            itemFields(noteType ?? type, this.system),
        );
        if (runtimeOnly) {
            this.noteError(
                `${ctx}: ${indexKey}: ` +
                    `${runtimeOnlyMessage(`${indexKey}.system.${runtimeOnly.to}`, runtimeOnly)}.`,
                { ...where(), rule: "actor.item-runtime-only-field" },
            );
            this.errorCount++;
            return null;
        }

        const [derived] = derivedIn(
            overlay?.system,
            this.constructor.itemCompiler.derivedKeysForType(noteType ?? type),
        );
        if (derived) {
            this.noteError(
                `${ctx}: ${indexKey}: ${derivedMessage(`${indexKey}.system.${derived.key}`, derived.from)}.`,
                {
                    ...where(),
                    rule: "compile.derived-field-authored",
                },
            );
            this.errorCount++;
            return null;
        }

        let base = null;
        if (shortcode) {
            const dropped = this.droppedItem(modelSubtype, shortcode, modelPackage);
            if (dropped) {
                const model = canonicalKey(
                    modelPackage ?? this.corpus?.config?.contentPackage ?? contentPackage(),
                    this.system,
                    noteType ?? modelType ?? type,
                    shortcode,
                );
                this.noteError(
                    `${ctx}: ${indexKey}: model "${model}" ${this.droppedItemCause(dropped)}`,
                    { ...where(), rule: "actor.item-predefined-missing" },
                );
                this.errorCount++;
                return null;
            }
            base = itemsMap.get(address);
            if (!base) {
                // Both vocabularies where they differ, so an author sees why an
                // address they wrote did not land where they expected.
                const translated =
                    subType === type ? "" : (
                        ` (looked up as "${address}", the ` +
                        `${this.documentSubtypes.system} Item subtype a ` +
                        `"${type}" note compiles into)`
                    );
                this.noteError(
                    `${ctx}: no predefined item for "${type}:${shortcode}"${translated}`,
                    { ...where(), rule: "actor.item-predefined-missing" },
                );
                this.errorCount++;
                return null;
            }
            base = stripCompendiumFields(base);
        } else if (overlay && overlay.name && overlay.system) {
            base = { type: subType, name: overlay.name, system: {} };
        } else {
            this.noteError(
                `${ctx}: embedded item missing shortcode and not enough fields to stand alone`,
                { ...where(), rule: "actor.item-shortcode-missing" },
            );
            this.errorCount++;
            return null;
        }
        // `data:` is where a note names art, and it is an authoring container:
        // the compiled document takes the resolved path and never the container.
        // Held back from the merge rather than deleted after it, so there is no
        // window in which a document carries one.
        const { data: _authored, ...fields } = overlay ?? {};
        const merged = overlay ? deepMerge(base, fields) : base;
        merged.type = subType;
        if (this.reduceEmittedAddresses(merged.system, itemFields(noteType ?? type, this.system)))
            return null;
        // The two art rules an item note compiles under, applied to an entry
        // that is one in every respect but where it is written: the address it
        // names wins, the template it copies answers next, and the type's own
        // default answers last.
        merged.img =
            this.artPath(overlay ?? {}, "icon") ??
            merged.img ??
            this.embeddedItemArt(noteType ?? type, /** @type {string} */ (subType));
        const identity = embeddedIdentity(merged, this.system);
        const claim = `${actorId}\u0000${itemAddress(/** @type {string} */ (subType), identity)}`;
        const first = this.#embeddedClaims.get(claim);
        if (first !== undefined) {
            this.noteError(
                `${ctx}: ${indexKey}: ` +
                    `"${itemAddress(/** @type {string} */ (subType), identity)}" is ` +
                    `already the identity of "${first}" on this actor. ` +
                    `(type, shortcode) says *which entity* an embedded item is, ` +
                    `so two entries sharing one denote a single thing and every ` +
                    `lookup by it is ambiguous. Give this entry its own ` +
                    `\`system.shortcode\`` +
                    (shortcode ?
                        ` — a top-level \`shortcode\` only selects the template ` +
                        `this entry is written from and never reaches the document`
                    :   "") +
                    `, or delete it if it is a duplicate.`,
                { ...where(), rule: "actor.item-identity-duplicate" },
            );
            this.errorCount++;
            return null;
        }
        this.#embeddedClaims.set(claim, indexKey);
        merged._id = embeddedItemId(actorId, /** @type {string} */ (subType), identity);
        // Foundry's pack compiler flattens the document hierarchy into LevelDB,
        // storing each embedded document under its own `_key`. Embedded items
        // therefore need a hierarchical key, as do any effects they carry
        // (re-keyed under this actor's item rather than the items-pack key they
        // inherited). Mirrors the items pack convention in the Item compiler.
        merged._key = `!actors.items!${actorId}.${merged._id}`;
        if (Array.isArray(merged.effects)) {
            for (const effect of merged.effects) {
                if (!effect?._id) continue;
                effect._key = `!actors.items.effects!${actorId}.${merged._id}.${effect._id}`;
            }
        }
        return merged;
    }
}
