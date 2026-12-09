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
 * A knowledgebase category derived from an item field.
 *
 * `kbcat` compiles into no document: it reaches a list because the content
 * index records a note's frontmatter and a published page carries it. An item
 * type whose registry declares a field with `kbcat: true` states its category once,
 * in that field, and this module writes the field's value as `<block>.kbcat`
 * on the copy of the frontmatter the index and the page read. The note is
 * never written to.
 *
 * **The blocks asked are the registries' systems.** A build declaring one
 * registry per system asks each system's block of that system's registry. A
 * build declaring one registry for every system asks the block the
 * single-system fallback compiles, which is the block that registry's
 * builders read.
 *
 * @module
 */

import { resolveFieldValue } from "./system-block.mjs";
import { DEFAULT_DOCUMENT_SUBTYPES } from "./subtype-registry.mjs";

/**
 * The item field tables a resolved configuration carries.
 * @typedef {object} ItemFieldTables
 * @property {Readonly<Record<string, readonly object[]>>} [itemFields] - The
 *   flat table, keyed by item type.
 * @property {Readonly<Record<string, Readonly<Record<string, readonly object[]>>>>} [itemFieldsBySystem]
 *   - The per-system tables, empty for a build declaring one registry.
 */

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isPlainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * The field a type's declaration names as its knowledgebase category.
 *
 * @param {readonly object[]|undefined} fields - One type's declaration.
 * @returns {import("./field-spec.mjs").FieldSpec|undefined} The field, or
 *   `undefined` where none declares `kbcat`.
 */
export function kbcatField(fields) {
    return Array.isArray(fields) ? fields.find((field) => field?.kbcat === true) : undefined;
}

/**
 * Whether the field's own `validate` accepts a value, so a refused value is
 * never derived.
 *
 * @param {import("./field-spec.mjs").FieldSpec} field - The `kbcat` field.
 * @param {string} value - The resolved value.
 * @param {import("./field-spec.mjs").FieldReadContext} context - Where it
 *   resolved.
 * @returns {boolean} `true` for a field without `validate`, or one that does
 *   not throw.
 */
function acceptedBy(field, value, context) {
    if (typeof field.validate !== "function") return true;
    try {
        field.validate(value, context);
        return true;
    } catch {
        return false;
    }
}

/**
 * Each block a note's knowledgebase category may be derived into, paired with
 * the declaration of the note's type that the block compiles against.
 *
 * @param {string} type - The note's type.
 * @param {ItemFieldTables} tables - The configuration's item field tables.
 * @returns {Array<[string, readonly object[]]>} `[block, fields]` pairs.
 */
function declarationsFor(type, tables) {
    const bySystem = tables.itemFieldsBySystem ?? {};
    const systems = Object.keys(bySystem);
    if (systems.length) {
        return systems.flatMap((system) => {
            const fields = bySystem[system]?.[type];
            return fields ? [[system, fields]] : [];
        });
    }
    const fields = tables.itemFields?.[type];
    return fields ? [[DEFAULT_DOCUMENT_SUBTYPES.system, fields]] : [];
}

/**
 * Write the knowledgebase category a note's item field states, in place.
 *
 * For each block the note carries whose declaration has a `kbcat` field, the
 * field's value, resolved as the builder resolves it, becomes `<block>.kbcat`
 * when it is a non-blank string the field's `validate` accepts and the block
 * authors no `kbcat` of its own. Anything else leaves the note as it is: a
 * value the field refuses, such as one outside its closed list, is listed
 * under no category and is the compiler's and the frontmatter check's to
 * report at the authored line, and an authored `kbcat` is the field's
 * `validate` to compare.
 *
 * @param {object} fm - The frontmatter to derive onto, a copy the caller owns.
 * @param {ItemFieldTables|undefined} tables - The configuration's item field
 *   tables. Absent, nothing is derived.
 * @returns {void}
 */
export function applyDerivedKbcat(fm, tables) {
    if (!tables || !isPlainObject(fm) || typeof fm.type !== "string") return;
    for (const [block, fields] of declarationsFor(fm.type, tables)) {
        const declared = fm[block];
        if (!isPlainObject(declared) || declared.kbcat !== undefined) continue;
        const field = kbcatField(fields);
        if (!field) continue;
        const { value, from } = resolveFieldValue(field, fm, { block });
        if (from === "default" || typeof value !== "string" || value.trim() === "") continue;
        if (!acceptedBy(field, value, { fm, field, from, block })) continue;
        declared.kbcat = value;
    }
}
