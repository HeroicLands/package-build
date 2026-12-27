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
/** Item field declarations. @module */
import { ART_SLOTS } from "./art-slots.mjs";
import { SYSTEM_IDS } from "./systems.mjs";
/**
 * What sort of thing an item is, from one system-neutral list. It categorises
 * the item for the setting and has no mapping to a system's item types.
 *
 * @type {readonly string[]}
 */
export const ITEM_KINDS = Object.freeze([
    "weapon",
    "armor",
    "clothing",
    "container",
    "miscgear",
    "projectile",
    "concoction",
    "elixir",
    "potion",
    "simples",
    "disease",
    "poisontoxin",
    "maladiction",
    "physcond",
    "quirk",
    "disorder",
    "privation",
    "fear",
    "language",
    "script",
    "arcaneability",
    "spell",
    "psychicgift",
    "incantation",
    "divination",
]);

/**
 * The note types that are item notes: the things a setting defines for its
 * world, which a `data.items` entry may name as its `model`.
 *
 * @type {readonly string[]}
 */
export const ITEM_NOTE_TYPES = Object.freeze([
    "weapongear",
    "armorgear",
    "containergear",
    "miscgear",
    "projectilegear",
    "concoctiongear",
    "affliction",
    "trauma",
    "mysticalability",
]);

/**
 * The item note types that are gear: the physical things a person carries,
 * which a scenario's `data.items` names.
 *
 * @type {readonly string[]}
 */
export const GEAR_NOTE_TYPES = Object.freeze(
    ITEM_NOTE_TYPES.filter((type) => type.endsWith("gear")),
);

/**
 * The note types a `data.items` entry may name as its `model`: every item note
 * type, plus the skills and mysteries a being holds. Each is a note type some
 * system compiles into an Item. A membership in an affiliation is written in
 * `data.affiliations`, never here.
 *
 * @type {readonly string[]}
 */
export const ITEM_MODEL_TYPES = Object.freeze([...ITEM_NOTE_TYPES, "skill", "mystery"]);

/**
 * The Item note types that mean something different in every system, so a
 * neutral entry never names one: attributes and armor locations. They belong in
 * a system's own `items` list.
 *
 * @type {readonly string[]}
 */
export const SYSTEM_SPECIFIC_ITEM_TYPES = Object.freeze(["attribute", "armorlocation"]);

/** The art Address an item note states as `img`. */
const IMG_FIELD = Object.freeze({
    name: "img",
    kind: "address",
    ref: "icon",
    accepts: ART_SLOTS.find((slot) => slot.key === "icon").accepts,
    shape: "an Address",
    describe: "The item's image — an `icon` or `image` Address.",
});

/** The display name an entry or an item note states. */
const NAME_FIELD = Object.freeze({
    name: "name",
    kind: "string",
    shape: "string",
    describe: "The item's name.",
});

/** The `kind` an entry's `data` or an item note states. */
const KIND_FIELD = Object.freeze({
    name: "kind",
    kind: "string",
    shape: "one of the item kinds",
    allowed: ITEM_KINDS,
    describe: "What sort of thing the item is.",
});

/** A number an entry's `data` overrides. */
const NUMBER_FIELD = Object.freeze({ kind: "number", shape: "number" });

/**
 * The keys of an entry's `data`: the game-neutral values an entry overrides,
 * each named as the model note's own `data:` names it.
 *
 * @type {readonly object[]}
 */
export const ENTRY_DATA_FIELDS = Object.freeze([
    KIND_FIELD,
    Object.freeze({
        name: "icon",
        kind: "address",
        ref: "icon",
        accepts: ART_SLOTS.find((slot) => slot.key === "icon").accepts,
        shape: "an Address",
        describe: "The item's image in every system, an `icon` or `image` Address.",
    }),
    Object.freeze({ name: "weight", ...NUMBER_FIELD, describe: "What one of the item weighs." }),
    Object.freeze({ name: "value", ...NUMBER_FIELD, describe: "What one of the item is worth." }),
    Object.freeze({ name: "quality", ...NUMBER_FIELD, describe: "How well the item is made." }),
    Object.freeze({
        name: "durability",
        ...NUMBER_FIELD,
        describe: "How much wear the item takes before it fails.",
    }),
    Object.freeze({
        name: "quantity",
        ...NUMBER_FIELD,
        describe:
            "How many of the item the subject has, on any gear entry, weapons, armor and " +
            "containers included.",
    }),
    Object.freeze({
        name: "masteryLevel",
        ...NUMBER_FIELD,
        describe: "A skill's mastery level before any modifier.",
    }),
]);

/**
 * One system's block on an entry. It mirrors the system block of an item note:
 * the Item type that system makes of the item, its image there, and the values
 * merged over the Item's `system` data.
 *
 * @param {string} system - The system id.
 * @returns {object} The inner-key declaration.
 */
function entrySystemBlock(system) {
    return Object.freeze({
        name: system,
        kind: "map",
        shape: `a map of \`type\`, \`img\` and \`system\``,
        describe:
            `What the ${system} system makes of the item. Present, even empty, it gives ` +
            "the item an Item in that system; absent, that system has no item for this entry.",
        fields: Object.freeze([
            Object.freeze({
                name: "type",
                kind: "string",
                shape: `one of the ${system} Item types`,
                describe: `The ${system} Item type, where the note type maps to several or none.`,
            }),
            Object.freeze({
                name: "img",
                kind: "address",
                ref: "icon",
                accepts: ART_SLOTS.find((slot) => slot.key === "icon").accepts,
                nullable: true,
                shape: "an Address, or `null` for no image",
                describe: `The item's image in ${system}; \`null\` for none.`,
            }),
            Object.freeze({
                name: "system",
                kind: "map",
                shape: `a map of ${system} Item fields`,
                values: Object.freeze({ kind: "any", shape: "any value" }),
                fields: Object.freeze([]),
                describe: `Values merged over the ${system} Item's \`system\` data.`,
            }),
        ]),
    });
}

/**
 * One `data.items` entry, as an inner-key declaration.
 *
 * @type {Readonly<{kind: "map", shape: string, fields: readonly object[]}>}
 */
export const ITEM_ENTRY = Object.freeze({
    kind: "map",
    shape: "an item entry — a map of the keys below",
    fields: Object.freeze([
        Object.freeze({
            name: "key",
            kind: "string",
            shape: "string",
            required: true,
            describe:
                "Identifies the entry in this list. Two entries with the same model are two items. " +
                "An actor’s system entry with the same key replaces it in place.",
        }),
        Object.freeze({
            name: "model",
            kind: "address",
            shape: "an Address",
            describe:
                "An item note of this package or a required module, by its `note` Address. " +
                "The entry takes everything it does not state from the note.",
        }),
        Object.freeze({
            ...NAME_FIELD,
            describe: "The item's name, overriding the model's; required on an inline entry.",
        }),
        Object.freeze({
            name: "type",
            kind: "string",
            shape: "an item note type",
            describe: "An inline item's note type; an entry with a `model` takes the note's.",
        }),
        Object.freeze({
            name: "chance",
            kind: "number",
            shape: "a number from 0 to 100",
            describe:
                "On a culture or occupation, the percent chance that the item is drawn, each " +
                "item on its own.",
        }),
        Object.freeze({
            name: "data",
            kind: "map",
            shape: "a map of game-neutral item values",
            fields: ENTRY_DATA_FIELDS,
            describe: "Game-neutral values over the model's `data:`.",
        }),
        ...[...SYSTEM_IDS].map(entrySystemBlock),
    ]),
});

/**
 * The inner keys of an item note's `data` block that the entry shape declares,
 * as `data` fields of the note types that are item notes.
 *
 * @type {readonly object[]}
 */
export const ITEM_NOTE_FIELDS = Object.freeze([
    Object.freeze({
        ...KIND_FIELD,
        describe:
            "What sort of thing the item is, one of the item kinds. Required; it categorizes " +
            "the item for the setting and reaches no game system.",
    }),
    Object.freeze({ ...NAME_FIELD, describe: "The item's name as a list entry reads it." }),
    Object.freeze({
        ...IMG_FIELD,
        describe: "The item's image — an `icon` or `image` Address.",
    }),
]);

/**
 * The `data.items` field declaration, shared by the types that list items.
 *
 * @param {typeof import("./item-entries.mjs").checkItems} checkItems
 * @returns {Readonly<{name: string, kind: string, shape: string, entries: typeof ITEM_ENTRY, check: typeof checkItems, describe: string}>} The items field declaration.
 */
export function itemsField(checkItems) {
    return Object.freeze({
        name: "items",
        kind: "list",
        shape: "list of item entries",
        entries: ITEM_ENTRY,
        check: checkItems,
        describe:
            "The items the subject has or typically carries, each an entry that names an item " +
            "note by `model` or defines an item inline with `name` and `type`.",
    });
}
