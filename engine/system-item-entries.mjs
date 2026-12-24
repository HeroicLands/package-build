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
import { isPlainMap } from "./data-keys.mjs";
import { deepMerge } from "./deep-merge.mjs";
import { itemDocumentSubtype } from "./document-subtypes.mjs";
import { authoredItemIndex } from "./secret-references.mjs";
import { subtypeMapFor } from "./subtype-registry.mjs";

/**
 * Read a model's system fields and resolve its mapped item type.
 * @param {object|undefined} model - The indexed item note.
 * @param {string} system - The target system.
 * @returns {object|undefined} The system block, absent when the note has none.
 */
export function itemSystemBlock(model, system) {
    const block = model?.[system];
    if (!model || !Object.hasOwn(model, system)) return undefined;
    if (!isPlainMap(block)) throw new Error(`\`${system}\` must be a map of system fields`);
    const map = subtypeMapFor(system);
    return { ...block, type: map ? itemDocumentSubtype(map, model) : (block.type ?? model.type) };
}

/**
 * Apply an item note's neutral defaults to an entry, preserving its identity.
 * @param {object} entry - The neutral item entry.
 * @param {object|undefined} model - The indexed item note.
 * @returns {object} The entry with model defaults.
 */
export function resolveItemDefaults(entry, model) {
    if (!isPlainMap(entry) || !isPlainMap(model?.data)) return entry;
    const { kind, name, img, system } = model.data;
    const defaults = Object.fromEntries(
        Object.entries({ kind, name, img, system }).filter(([, value]) => value !== undefined),
    );
    return deepMerge(defaults, entry);
}

/**
 * Select the entries for one actor and preserve their authored locations.
 * @param {object[]} neutral - The actor's shared entries.
 * @param {object[]} declared - The entries for this system.
 * @param {string} system - The target system.
 * @returns {Array<{entry: object, block: string, index: number}>} Entries in actor order.
 */
export function systemItemEntries(neutral, declared, system) {
    const entries = (Array.isArray(neutral) ? neutral : []).map((entry, index) => ({
        entry,
        block: "data",
        index: authoredItemIndex(neutral, index),
    }));
    const slots = new Map();
    for (const [slot, { entry }] of entries.entries()) {
        if (typeof entry?.key === "string") slots.set(entry.key, slot);
    }
    for (const [index, entry] of (Array.isArray(declared) ? declared : []).entries()) {
        const source = { entry, block: system, index: authoredItemIndex(declared, index) };
        const slot = slots.get(entry?.key);
        if (slot === undefined) entries.push(source);
        else entries[slot] = source;
    }
    return entries;
}
