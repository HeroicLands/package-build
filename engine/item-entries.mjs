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
 * **The items a note lists, and the item notes they name.**
 *
 * Gear, skills and mystical abilities are things in a setting's world; only
 * their numbers belong to a game system. A being, or a culture, lists what it
 * has or typically carries in one `data.items` list, and an item note carries a
 * system-neutral `data` block, so an entry can give `key` and `model` alone.
 *
 * An entry is `{key, model?, name?, type?, chance?, data?, <system>?: {type?,
 * img?, system?}}`. `data` holds game-neutral values over the model's `data:`,
 * and each system block mirrors the note's own block for that system. Without
 * `model`, `name` and `type` are required and the entry defines an item inline.
 *
 * A note model resolves to an item note defined in the
 * note's own content package or in a package it requires as a module, followed
 * transitively through each module's own required modules, and never in a game
 * system at any level. An actor may also name a system Item by its document Address
 * in either list.
 *
 * **Transitive modules.** The note's own configuration states its direct
 * `relationships.requires` entries of type `module`. Each package publishes the
 * modules it requires once, on its own index record, whether or not it holds item
 * notes, so the walk continues through the cached index of each module reached.
 * A module reached only through another module needs no declaration of its own.
 *
 * @module
 */

import { referenceSeverity } from "./reference-warnings.mjs";
import { canonicalKey, isAddressTuple, parseAddress, readCanonicalKey } from "./address.mjs";
import { positionOfFrontmatterPath } from "./diagnostics.mjs";
import { isPlainMap } from "./data-keys.mjs";
import { itemDocumentSubtype, mapsNoteType } from "./document-subtypes.mjs";
import { DEFAULT_DOCUMENT_SUBTYPES, SHIPPED_SYSTEMS, subtypeMapFor } from "./subtype-registry.mjs";
import { hasItemBuilder } from "./item-registry.mjs";
import { routerFor } from "./pack-router.mjs";
import { NOTE_SYSTEM } from "./systems.mjs";
import {
    ITEM_KINDS,
    ITEM_MODEL_TYPES,
    ITEM_NOTE_TYPES,
    SYSTEM_SPECIFIC_ITEM_TYPES,
    itemsField,
} from "./item-terms.mjs";
/** The shared item-list field with its entry validation. */
export const ITEMS_FIELD = itemsField(checkItems);
export {
    ITEM_KINDS,
    ITEM_MODEL_TYPES,
    ITEM_NOTE_TYPES,
    ITEM_ENTRY,
    ITEM_NOTE_FIELDS,
    SYSTEM_SPECIFIC_ITEM_TYPES,
} from "./item-terms.mjs";
export { resolveItemDefaults } from "./system-item-entries.mjs";

/** Where the path of one frontmatter value sits, as a located finding. */
function finding(rule, note, path, message, key = false) {
    return {
        file: note.file,
        ...positionOfFrontmatterPath(note.raw ?? "", path, { key }),
        severity: referenceSeverity(rule),
        rule,
        message,
    };
}

/**
 * The content package names a configuration's relationships name as modules it
 * requires.
 *
 * @param {object} config - The resolved build configuration.
 * @returns {string[]} The package names, in declaration order.
 */
export function requiredModulePackages(config) {
    return (config?.relationships?.requires ?? [])
        .filter((rel) => (rel.type ?? "module") === "module")
        .map((rel) => rel.contentPackage ?? rel.id);
}

/**
 * The content packages that are game systems, at any level of a relationship.
 *
 * @param {object} config - The resolved build configuration.
 * @returns {Set<string>} The package names.
 */
export function systemPackages(config) {
    const out = new Set(SHIPPED_SYSTEMS);
    for (const id of Object.keys(config?.systems ?? {})) out.add(id);
    if (config?.requiresSystem) out.add(config.requiresSystem);
    for (const [kind, entries] of Object.entries(config?.relationships ?? {})) {
        for (const rel of entries ?? []) {
            if (kind === "systems" || rel.type === "system") out.add(rel.contentPackage ?? rel.id);
        }
    }
    return out;
}

/**
 * The packages an item may be listed from: the note's own and every module it
 * requires, directly or through other required modules. A game system is never
 * entered.
 *
 * @param {object} config - The resolved build configuration.
 * @param {ReadonlyMap<string, readonly string[]>} [published] - Each fetched
 *   package's required modules, as its index publishes them.
 * @returns {Set<string>} The package names.
 */
export function itemPackages(config, published = new Map()) {
    const systems = systemPackages(config);
    const reached = new Set([config.contentPackage]);
    const queue = [...requiredModulePackages(config)];
    while (queue.length) {
        const pkg = queue.shift();
        if (reached.has(pkg) || systems.has(pkg)) continue;
        reached.add(pkg);
        queue.push(...(published.get(pkg) ?? []));
    }
    return reached;
}

/** Fetched item notes by index, as `package\0type\0shortcode`. */
const FETCHED_ITEM_NOTES = new WeakMap();

/** Whether a fetched package publishes an item note of this identity. */
function fetchedItemNote(index, tuple) {
    let known = FETCHED_ITEM_NOTES.get(index);
    if (!known) {
        known = new Set();
        for (const key of index.foreign?.index?.keys() ?? []) {
            const parts = readCanonicalKey(key);
            if (parts) known.add(`${parts.package}\0${parts.type}\0${parts.shortcode}`);
        }
        FETCHED_ITEM_NOTES.set(index, known);
    }
    return known.has(`${tuple.package}\0${tuple.type}\0${tuple.shortcode}`);
}

/**
 * The finding for one `model`, or none.
 *
 * @param {object} note - The note.
 * @param {unknown} model - The decoded or authored value.
 * @param {Array<string|number>} path - Where it sits.
 * @param {object} index - The link index.
 * @returns {object[]} Zero or one finding.
 */
export function checkItemModel(note, model, path, index) {
    const block = path[0];
    const where = `\`${path.join(".").replace(/\.(\d+)/g, "[$1]")}\``;
    const fail = (rule, message) => [finding(rule, note, path, `${where} ${message}`)];
    const tuple =
        isAddressTuple(model) ? model
        : typeof model === "string" ?
            parseAddress(
                model,
                {
                    package: index.contentPackage,
                    types: index.types ?? new Set(ITEM_MODEL_TYPES),
                    system: block === "data" ? NOTE_SYSTEM : block,
                },
                { declared: true },
            )
        :   undefined;
    if (!tuple || tuple.reason || !isAddressTuple(tuple))
        return fail(
            "item.model-address-invalid",
            `is ${JSON.stringify(model)}, which is not an accepted Address; ` +
                "write the Address of an item note, such as `weapongear-sword`",
        );
    const written = canonicalKey(tuple.package, NOTE_SYSTEM, tuple.type, tuple.shortcode);
    if (block === "data" && SYSTEM_SPECIFIC_ITEM_TYPES.includes(tuple.type))
        return fail(
            "item.model-system-specific",
            `names a \`${tuple.type}\` note; attributes and armor locations are system-specific, ` +
                "so list them in each system's own `items`, such as `sohl.items` or `hm3.items`",
        );
    if (block === "data" && tuple.type === "affiliation")
        return fail(
            "item.model-affiliation",
            `names an \`affiliation\` note; write the membership in \`data.affiliations\`, ` +
                "keyed by the affiliation's Address",
        );
    const config = index.config;
    if (tuple.system !== NOTE_SYSTEM) {
        const actor = ["being", "vehicle"].includes(note.fm?.type);
        const map = subtypeMapFor(tuple.system);
        if (!actor || !map || block === "data" || block !== tuple.system)
            return fail(
                "item.model-document",
                block === "data" ?
                    `names the \`${tuple.system}\` document; write the note Address \`${written}\`, and put what ${tuple.system} makes of the item in the entry's \`${tuple.system}\` block`
                :   `names the \`${tuple.system}\` document; write the note Address \`${written}\` or an Item Address for this actor's system`,
            );
        const document = canonicalKey(tuple.package, tuple.system, tuple.type, tuple.shortcode);
        if (tuple.package === config.contentPackage) {
            const local = index.addressHit(written)?.fm;
            if (local && !isPlainMap(local[tuple.system]))
                return fail(
                    "item.model-unresolved",
                    `names \`${document}\`, but the note carries no \`${tuple.system}\` block, so ` +
                        `${tuple.system} has no such Item; add the block to the note, or name the note Address \`${written}\``,
                );
            if (
                isPlainMap(local?.[tuple.system]) &&
                mapsNoteType(map, tuple.type, "Item") &&
                hasItemBuilder(tuple.type, tuple.system, config)
            ) {
                const pack = routerFor(config).resolveOrNull(local, "Item", tuple.system);
                if (
                    pack &&
                    config.packs.some(
                        (p) =>
                            p.name === pack &&
                            (p.system || DEFAULT_DOCUMENT_SUBTYPES.system) === tuple.system,
                    )
                ) {
                    try {
                        itemDocumentSubtype(map, local);
                        return [];
                    } catch {
                        // A malformed native block cannot publish a catalogue item.
                    }
                }
            }
        } else {
            const catalogue = Object.values(config.relationships ?? {})
                .flat()
                .some(
                    (rel) =>
                        rel.itemCatalog === true &&
                        (rel.contentPackage ?? rel.id) === tuple.package,
                );
            if (catalogue && mapsNoteType(map, tuple.type, "Item")) {
                if (index.addressHit(document)) return [];
                return fail(
                    "item.model-unresolved",
                    `names \`${document}\`, which does not resolve in the item catalogue of ` +
                        `\`${tuple.package}\`; correct the Address`,
                );
            }
        }
    }
    const systems = systemPackages(config);
    if (systems.has(tuple.package))
        return fail(
            "item.model-system-owned",
            `names \`${written}\`, which \`${tuple.package}\` — a game system — defines. ` +
                "Items a note lists belong to a setting and never to a system; name an item " +
                "note of this package or of a module it requires. For a catalogue item, write its system Address",
        );
    const reachable = itemPackages(config, index.foreign?.requires);
    if (!reachable.has(tuple.package))
        return fail(
            "item.model-module-missing",
            `names \`${written}\`, but this package does not require \`${tuple.package}\` as a ` +
                "module, directly or through a module it requires. Add it under " +
                "`relationships.requires` with `type: module`, or name an item note of this " +
                "package",
        );
    if (!ITEM_MODEL_TYPES.includes(tuple.type))
        return fail(
            "item.model-not-item-note",
            `names a \`${tuple.type}\` note, which is not an item note; \`model\` names a note ` +
                `of type ${ITEM_MODEL_TYPES.map((type) => `\`${type}\``).join(", ")}`,
        );
    if (!index.addressHit(written) && !fetchedItemNote(index, tuple))
        return fail(
            "item.model-unresolved",
            `names \`${written}\`, which resolves to no note; correct the Address, add the ` +
                `item note to \`${tuple.package}\`, or run \`package-build deps fetch\` when ` +
                `\`${tuple.package}\` is a module whose index has not been fetched`,
        );
    return [];
}

/**
 * The note type an entry's `model` names, or `undefined` where it does not
 * read as an Address.
 */
function modelType(model, index) {
    if (isAddressTuple(model)) return model.type;
    if (typeof model !== "string") return undefined;
    const tuple = parseAddress(
        model,
        {
            package: index?.contentPackage ?? "local",
            types: index?.types ?? new Set(ITEM_MODEL_TYPES),
            system: NOTE_SYSTEM,
        },
        { declared: true },
    );
    return isAddressTuple(tuple) && !tuple.reason ? tuple.type : undefined;
}

/**
 * The finding for one system block's `type` on an entry, or none.
 *
 * The note type fixes the document class in every system, so `type` names an
 * Item type of that system and never an Actor type.
 *
 * @param {object} note - The note.
 * @param {object} entry - The entry.
 * @param {string|undefined} noteType - The note type of the model or the inline item.
 * @param {Array<string|number>} path - Where the entry sits.
 * @returns {object[]} The findings.
 */
function checkEntrySystemTypes(note, entry, noteType, path) {
    const findings = [];
    for (const system of SHIPPED_SYSTEMS) {
        const block = entry[system];
        if (!isPlainMap(block) || !Object.hasOwn(block, "type")) continue;
        const map = subtypeMapFor(system);
        try {
            itemDocumentSubtype(map, { type: noteType ?? "", [map.block]: { type: block.type } });
        } catch (error) {
            findings.push(
                finding(
                    "item.system-type-invalid",
                    note,
                    [...path, system, "type"],
                    `\`${path[0]}.${path[1]}[${path[2]}].${system}.type\`: ${error.message}`,
                ),
            );
        }
    }
    return findings;
}

/**
 * Check the entries of a note's `data.items`.
 *
 * Beyond the shape the inner-key check holds them to: an inline entry states its
 * `name` and `type`, an entry with a `model` states no `type`, a system block's
 * `type` is an Item type of that system, `chance` lies between 0 and 100, a
 * `key` is used once, and a `model` obeys the Address rule.
 *
 * @param {object} note - The note: `file`, `raw` and parsed `fm`.
 * @param {{index?: object}} [options] - The lint's options.
 * @returns {object[]} Findings, each located at the entry's own key.
 */
export function checkItems(note, { index } = {}) {
    const items = note.fm?.data?.items;
    if (!Array.isArray(items)) return [];
    const findings = [];
    const seen = new Map();
    items.forEach((entry, at) => {
        if (!isPlainMap(entry)) return;
        const path = ["data", "items", at];
        const label = `data.items[${at}]`;
        const inline = entry.model == null || entry.model === "";
        if (inline) {
            if (entry.name == null || entry.name === "")
                findings.push(
                    finding(
                        "item.inline-name-missing",
                        note,
                        path,
                        `\`${label}\` defines an item inline but states no \`name\`; add \`name\`, ` +
                            "or give `model` naming an item note",
                    ),
                );
            if (entry.type == null || entry.type === "")
                findings.push(
                    finding(
                        "item.inline-type-missing",
                        note,
                        path,
                        `\`${label}\` defines an item inline but states no \`type\`; add \`type\`, ` +
                            "or give `model` naming an item note",
                    ),
                );
            else if (!ITEM_MODEL_TYPES.includes(entry.type))
                findings.push(
                    finding(
                        "item.inline-type-invalid",
                        note,
                        [...path, "type"],
                        `\`${label}.type\` is ${JSON.stringify(entry.type)}, which is not an item ` +
                            `note type; write one of ${ITEM_MODEL_TYPES.map((type) => `\`${type}\``).join(", ")}`,
                    ),
                );
        } else {
            if (entry.type !== undefined)
                findings.push(
                    finding(
                        "item.model-type-conflict",
                        note,
                        [...path, "type"],
                        `\`${label}\` states both \`model\` and \`type\`; delete \`type\`, because ` +
                            "the model note states its type. A system block's `type` names what that " +
                            "system makes of it",
                        true,
                    ),
                );
            if (index?.config)
                findings.push(...checkItemModel(note, entry.model, [...path, "model"], index));
        }
        findings.push(
            ...checkEntrySystemTypes(
                note,
                entry,
                inline ? entry.type : modelType(entry.model, index),
                path,
            ),
        );
        const chance = Number(entry.chance);
        if (
            entry.chance != null &&
            entry.chance !== "" &&
            Number.isFinite(chance) &&
            (chance < 0 || chance > 100)
        )
            findings.push(
                finding(
                    "item.chance-range",
                    note,
                    [...path, "chance"],
                    `\`${label}.chance\` is ${chance}, outside 0 to 100; write the percent chance ` +
                        "that the item is drawn",
                ),
            );
        if (typeof entry.key === "string") {
            const first = seen.get(entry.key);
            if (first === undefined) seen.set(entry.key, at);
            else
                findings.push(
                    finding(
                        "item.key-duplicate",
                        note,
                        [...path, "key"],
                        `\`${label}.key\` "${entry.key}" is already the key of \`data.items[${first}]\`; ` +
                            "give this entry its own `key`, or delete it if it is a duplicate",
                    ),
                );
        }
    });
    return findings;
}

/**
 * Check that no `key` repeats within one system's `items` list.
 *
 * @param {object} note - The note: `file`, `raw` and parsed `fm`.
 * @param {string} blockName - The system block whose `items` to check.
 * @returns {object[]} One finding per repeat, at the later entry's `key`.
 */
export function checkSystemItemKeys(note, blockName) {
    const items = note.fm?.[blockName]?.items;
    if (!Array.isArray(items)) return [];
    const findings = [];
    const seen = new Map();
    items.forEach((entry, at) => {
        if (!isPlainMap(entry) || typeof entry.key !== "string") return;
        const first = seen.get(entry.key);
        if (first === undefined) {
            seen.set(entry.key, at);
            return;
        }
        findings.push(
            finding(
                "frontmatter.system-item-key-duplicate",
                note,
                [blockName, "items", at, "key"],
                `\`${blockName}.items[${at}].key\` "${entry.key}" is already the key of ` +
                    `\`${blockName}.items[${first}]\`; give this entry its own \`key\`, or ` +
                    "delete it if it is a duplicate",
            ),
        );
    });
    return findings;
}

/**
 * Check an item note's `data` block: it states its `kind`.
 *
 * @param {object} note - The note: `file`, `raw` and parsed `fm`.
 * @returns {object[]} The finding, located at `data`, or none.
 */
export function checkItemNote(note) {
    if (!ITEM_NOTE_TYPES.includes(note.fm?.type)) return [];
    const kind = note.fm?.data?.kind;
    if (kind != null && kind !== "") return [];
    return [
        finding(
            "item.kind-missing",
            note,
            note.fm?.data == null ? ["type"] : ["data"],
            `a \`${note.fm.type}\` note states what sort of item it is; add \`data.kind\`, one ` +
                `of ${ITEM_KINDS.map((word) => `\`${word}\``).join(", ")}`,
            true,
        ),
    ];
}

/**
 * Check that only a culture lists the items its people carry.
 *
 * @param {object} note - The note: `file`, `raw` and parsed `fm`.
 * @returns {object[]} The finding, located at `data.items`, or none.
 */
export function checkCultureItems(note) {
    if (note.fm?.type !== "lore" || note.fm?.subType === "culture") return [];
    if (note.fm?.data?.items === undefined) return [];
    return [
        finding(
            "item.culture-items-subtype",
            note,
            ["data", "items"],
            "`data.items` on a lore note states what a culture's people carry; set `subType: " +
                "culture`, or delete `data.items`",
            true,
        ),
    ];
}
