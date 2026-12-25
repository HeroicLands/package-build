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

import { canonicalKey, ownDocumentSystem, shortcodeMatchesFromMaps } from "../engine/address.mjs";
import { encodeAddresses } from "../engine/address-values.mjs";
import { isNoteRecord } from "../engine/index-records.mjs";
import { isGmNote } from "../engine/note-vocabulary.mjs";
import { isAddressSegment } from "../engine/address-charset.mjs";

/** Validate the optional daily expense figures on a craft skill. */
export function validateCraftExpense(fm) {
    const craft = fm?.sohl?.craft;
    if (craft === undefined) return;
    const fail = (keyPath, message) => {
        throw Object.assign(new Error(message), { keyPath });
    };
    if (!craft || typeof craft !== "object" || Array.isArray(craft))
        fail(["sohl", "craft"], "sohl.craft must be a map");
    if (fm.subType !== "craft")
        fail(["sohl", "craft"], "sohl.craft expense belongs on a craft skill");
    for (const key of Object.keys(craft))
        if (key !== "expense") fail(["sohl", "craft", key], `Unknown skill craft field ${key}`);
    if (!Object.hasOwn(craft, "expense")) return;
    const expense = craft.expense;
    if (!expense || typeof expense !== "object" || Array.isArray(expense))
        fail(["sohl", "craft", "expense"], "sohl.craft.expense must be a map");
    const fields = ["valuePerDay", "costPerDay", "hoursPerDay"];
    for (const key of Object.keys(expense))
        if (!fields.includes(key))
            fail(["sohl", "craft", "expense", key], `Unknown expense field ${key}`);
    for (const key of fields) {
        const value = expense[key];
        if (
            typeof value !== "number" ||
            !Number.isFinite(value) ||
            (key === "costPerDay" ? value < 0 : value <= 0)
        )
            fail(
                ["sohl", "craft", "expense", key],
                `${key} must be a finite ${key === "costPerDay" ? "nonnegative" : "positive"} number`,
            );
    }
}

/** Compute daily-rate expenses without rounding or changing the input. */
export function calculateCraftExpenses(
    value,
    expense,
    { cost: needsCost = true, time: needsTime = true } = {},
) {
    const days = value / expense.valuePerDay;
    const cost = days * expense.costPerDay;
    const time = days * expense.hoursPerDay;
    if ((needsCost && !Number.isFinite(cost)) || (needsTime && !Number.isFinite(time)))
        throw new Error("Derived crafting expenses must be finite");
    return { cost, time };
}

/**
 * Prepare a lookup from the captured local and dependency indexes.
 *
 * The lookup returns the daily expense figures of the one skill note a
 * shortcode names. A shortcode that names no skill note, or several, is taken
 * as written: the lookup returns `undefined` and reports nothing, so the
 * article compiles without derived expenses. A shortcode outside the address
 * segment charset fails, and so does a GM-only skill named in public output.
 *
 * @param {object[]} [records] - The local content index records.
 * @param {Map<string, object>} [foreign] - The dependency records by canonical address.
 * @param {object} [options]
 * @param {string} [options.audience] - The output audience; `public` hides GM-only skills.
 * @param {string} [options.package] - The content package whose notes are local.
 * @param {(record: object, keyPath: string[]) => unknown} [options.positionOf] -
 *   Locates a key of a record in its source, for diagnostics.
 */
export function createCraftSkillLookup(
    records,
    foreign,
    { audience = "public", package: pkg, positionOf } = {},
) {
    const local = new Map();
    const stubs = new Map();
    for (const record of records ?? []) {
        if (
            !isNoteRecord(record) ||
            record.type !== "skill" ||
            typeof record.shortcode !== "string"
        )
            continue;
        const key =
            encodeAddresses(record.address?.canonical) ??
            canonicalKey(
                pkg ?? record.package,
                ownDocumentSystem(record.type),
                record.type,
                record.shortcode,
            );
        (record.address ? local : stubs).set(key, record);
    }
    return (shortcode) => {
        const code = shortcode;
        if (!isAddressSegment(code))
            throw new Error(`Crafting skill ${JSON.stringify(code)} must be a shortcode`);
        const matches = shortcodeMatchesFromMaps("skill", code, [
            local,
            stubs,
            foreign ?? new Map(),
        ]);
        if (matches.length !== 1) return undefined;
        const found = matches[0];
        if ((found.gm === true || isGmNote(found)) && audience !== "all")
            throw new Error(
                `Crafting skill ${JSON.stringify(code)} is not available to public output`,
            );
        const skill = found.itemRecord ?? found;
        try {
            validateCraftExpense(skill);
        } catch (error) {
            if (positionOf && records?.includes(skill))
                error.position = positionOf(skill, error.keyPath);
            throw error;
        }
        return skill.sohl?.craft?.expense;
    };
}

/** Resolve one skill against captured indexes. */
export function craftSkillExpense(records, foreign, shortcode, options) {
    return createCraftSkillLookup(records, foreign, options)(shortcode);
}
