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
 * Customary measures and regional crop yields.
 *
 * A culture note's `data.units` defines the measures its people use, each with
 * a metric equivalent. A region note's `data.yield` states what its crops yield
 * in those measures. This module checks both, resolves the terms a yield names,
 * and computes the yield in kilograms per hectare for comparison pages.
 *
 * @module
 */

import { isAddressTuple, parseAddress, renderAddress } from "./address.mjs";
import { locatedFinding } from "./diagnostics.mjs";

/** The shortcode of the lore note that supplies measures every culture shares. */
export const COMMON_MEASURES_SHORTCODE = "commonmeasures";

/** The kinds of measure, in the order the format lists them. */
export const UNIT_KINDS = Object.freeze(["weight", "volume", "length", "area"]);

/** What one unit's `metric` counts, by kind. */
export const UNIT_METRIC_LABELS = Object.freeze({
    weight: "kilograms",
    volume: "litres",
    length: "metres",
    area: "hectares",
});

/** The most parent hops searched for a governing culture. */
const MAX_ANCESTORS = 32;

const isMap = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isPositive = (value) => typeof value === "number" && Number.isFinite(value) && value > 0;
const isText = (value) => typeof value === "string" && value.trim() !== "";

/**
 * The usable entries of a `data.units` value: maps whose term, kind and metric
 * are all valid. Entries with a repeated term keep the first.
 *
 * @param {unknown} units - A `data.units` value.
 * @returns {Array<{term: string, kind: string, metric: number}>} The usable entries.
 */
export function usableUnits(units) {
    if (!Array.isArray(units)) return [];
    const seen = new Set();
    const out = [];
    for (const entry of units) {
        if (!isMap(entry) || !isText(entry.term) || !UNIT_KINDS.includes(entry.kind)) continue;
        if (!isPositive(entry.metric) || seen.has(entry.term)) continue;
        seen.add(entry.term);
        out.push({ term: entry.term, kind: entry.kind, metric: entry.metric });
    }
    return out;
}

/** Whether a note is a culture lore note. */
function isCulture(fm) {
    return (
        String(fm?.type ?? "").toLowerCase() === "lore" &&
        String(fm?.subType ?? "").toLowerCase() === "culture"
    );
}

/** Whether a note is a culture lore note or the common measures note. */
function carriesUnits(fm) {
    if (String(fm?.type ?? "").toLowerCase() !== "lore") return false;
    return (
        String(fm?.subType ?? "").toLowerCase() === "culture" ||
        String(fm?.shortcode ?? "").toLowerCase() === COMMON_MEASURES_SHORTCODE
    );
}

/**
 * Check a note's `data.units`.
 *
 * @param {object} note - The note: `file`, `raw` and parsed `fm`.
 * @returns {object[]} Located findings.
 */
export function checkUnits(note) {
    const units = note.fm?.data?.units;
    if (units === undefined || units === null) return [];
    const finding = (path, message, rule) => locatedFinding(note, path, message, rule);
    if (!carriesUnits(note.fm))
        return [
            finding(
                ["data", "units"],
                "`data.units` is for culture notes and the common measures note only",
                "units.scope",
            ),
        ];
    if (!Array.isArray(units)) return [];
    const findings = [];
    const seen = new Set();
    units.forEach((entry, index) => {
        if (!isMap(entry)) return;
        if (entry.kind !== undefined && !UNIT_KINDS.includes(entry.kind))
            findings.push(
                finding(
                    ["data", "units", index, "kind"],
                    `unit kind is one of ${UNIT_KINDS.join(", ")}, but reads ${JSON.stringify(entry.kind)}`,
                    "units.kind",
                ),
            );
        if (entry.metric !== undefined && !isPositive(entry.metric))
            findings.push(
                finding(
                    ["data", "units", index, "metric"],
                    "unit metric is a positive number",
                    "units.metric",
                ),
            );
        if (isText(entry.term)) {
            if (seen.has(entry.term))
                findings.push(
                    finding(
                        ["data", "units", index, "term"],
                        `unit term ${JSON.stringify(entry.term)} is defined more than once`,
                        "units.term-duplicate",
                    ),
                );
            seen.add(entry.term);
        }
    });
    return findings;
}

/**
 * Read a written note address into a canonical key, or `undefined`.
 *
 * @param {unknown} value - The written address or decoded tuple.
 * @param {string} type - The type the address defaults to.
 * @param {object} context - `package`, `types` and `packages` the address is read against.
 * @returns {string|undefined} The canonical key.
 */
function keyOf(value, type, context) {
    const tuple =
        isAddressTuple(value) ? value : (
            parseAddress(value, {
                package: context.package,
                system: "note",
                type,
                types: context.types,
                packages: context.packages,
            })
        );
    return isAddressTuple(tuple) ? renderAddress({ ...tuple, system: "note" }) : undefined;
}

/**
 * Build the note lookup the resolution reads through.
 *
 * @param {object} context
 * @param {(key: string) => object|undefined} context.hit - A note by canonical key; the result is the note, or has its frontmatter in `fm`.
 * @param {string} [context.package] - The package an unqualified address is in.
 * @param {Set<string>} [context.types] - The note types an address may name.
 * @param {Map<string, string>|object} [context.packages] - The packages an address may name.
 * @returns {{find: (value: unknown, type: string) => object|undefined, common: () => object|undefined}}
 *   The lookup: `find` reads an address to a note's frontmatter; `common` finds the common measures note.
 */
export function measureLookup(context) {
    const read = (hit) => (hit ? (hit.fm ?? hit) : undefined);
    return {
        find(value, type) {
            const key = keyOf(value, type, context);
            return key ? read(context.hit(key)) : undefined;
        },
        common() {
            const key = keyOf(COMMON_MEASURES_SHORTCODE, "lore", context);
            return key ? read(context.hit(key)) : undefined;
        },
    };
}

/** The first address a `data.culture` value names: the value, or the first of a list. */
function firstCulture(value) {
    const first = Array.isArray(value) ? value[0] : value;
    return first === undefined || first === null || first === "" ? undefined : first;
}

/**
 * The culture that governs a region: the first culture its `data.culture`
 * lists, else the first culture of the nearest ancestor reached through
 * `data.parents` that states one. Parents are searched breadth first, in the
 * order written.
 *
 * @param {object} region - The region's frontmatter.
 * @param {{find: Function}} lookup - From {@link measureLookup}.
 * @returns {object|undefined} The culture note's frontmatter, or undefined.
 */
export function governingCulture(region, lookup) {
    const own = firstCulture(region?.data?.culture);
    if (own !== undefined) return lookup.find(own, "lore");
    const seen = new Set();
    let queue = [region];
    for (let hops = 0; hops < MAX_ANCESTORS && queue.length; hops++) {
        const next = [];
        for (const note of queue) {
            const parents = note?.data?.parents;
            const list =
                Array.isArray(parents) ? parents
                : parents == null ? []
                : [parents];
            for (const value of list) {
                const parent = lookup.find(value, "place");
                if (!parent || seen.has(parent)) continue;
                seen.add(parent);
                const culture = firstCulture(parent.data?.culture);
                if (culture !== undefined) return lookup.find(culture, "lore");
                next.push(parent);
            }
        }
        queue = next;
    }
    return undefined;
}

/**
 * The tables a region's yield terms resolve against, most specific first.
 *
 * The chosen table is the culture note `data.yield[].units` names, or, for an
 * entry that names none, the region's governing culture. The common measures
 * note follows as the last table.
 *
 * @param {object} region - The region's frontmatter.
 * @param {object} entry - One `data.yield` entry.
 * @param {{find: Function, common: Function}} lookup - From {@link measureLookup}.
 * @returns {{tables: Array<ReturnType<typeof usableUnits>>, named: boolean, found: boolean, wrong: boolean}}
 *   The tables; whether the entry names its own `units`; whether that named note was found; and
 *   whether it was found but is not a culture note, in which case it supplies no table.
 */
export function unitTables(region, entry, lookup) {
    const named = entry?.units !== undefined && entry.units !== null;
    const target = named ? lookup.find(entry.units, "lore") : governingCulture(region, lookup);
    const wrong = Boolean(named && target && !isCulture(target));
    const chosen = wrong ? undefined : target;
    const tables = [];
    if (chosen) tables.push(usableUnits(chosen.data?.units));
    const common = lookup.common();
    if (common) tables.push(usableUnits(common.data?.units));
    return { tables, named, found: Boolean(target), wrong };
}

/** The first unit with a term across the tables. */
function resolveTerm(tables, term) {
    for (const table of tables) {
        const hit = table.find((unit) => unit.term === term);
        if (hit) return hit;
    }
    return undefined;
}

/**
 * Check a region's `data.yield`.
 *
 * @param {object} note - The note: `file`, `raw` and parsed `fm`.
 * @param {{index?: object}} [options] - The lint's options; the index resolves addresses.
 * @returns {object[]} Located findings.
 */
export function checkYield(note, { index } = {}) {
    const list = note.fm?.data?.yield;
    if (list === undefined || list === null) return [];
    const finding = (path, message, rule) => locatedFinding(note, path, message, rule);
    if (
        String(note.fm?.type ?? "").toLowerCase() !== "place" ||
        String(note.fm?.subType ?? "").toLowerCase() !== "region"
    )
        return [finding(["data", "yield"], "`data.yield` is for region notes only", "yield.scope")];
    if (!Array.isArray(list)) return [];
    const lookup =
        index?.addressHit ?
            measureLookup({
                hit: (key) => index.addressHit(key),
                package: index.contentPackage,
                types: index.types,
                packages: index.packages,
            })
        :   undefined;
    const findings = [];
    list.forEach((entry, at) => {
        if (!isMap(entry)) return;
        if (entry.value !== undefined && !isPositive(entry.value))
            findings.push(
                finding(
                    ["data", "yield", at, "value"],
                    "yield value is a positive number",
                    "yield.value",
                ),
            );
        if (!lookup) return;
        const { tables, named, found, wrong } = unitTables(note.fm, entry, lookup);
        if (named && wrong) {
            findings.push(
                finding(
                    ["data", "yield", at, "units"],
                    "yield units names a note that is not a culture note",
                    "yield.units-culture",
                ),
            );
            return;
        }
        if (named && !found) {
            findings.push(
                finding(
                    ["data", "yield", at, "units"],
                    "yield units names no culture note",
                    "yield.units-address",
                ),
            );
            return;
        }
        for (const [key, expected, rule] of [
            ["unit", ["weight", "volume"], "yield.unit"],
            ["per", ["area"], "yield.per"],
        ]) {
            const term = entry[key];
            if (!isText(term)) continue;
            const unit = resolveTerm(tables, term);
            if (!unit)
                findings.push(
                    finding(
                        ["data", "yield", at, key],
                        `yield ${key} ${JSON.stringify(term)} is no unit of the chosen culture or the common measures`,
                        "yield.term-unresolved",
                    ),
                );
            else if (!expected.includes(unit.kind))
                findings.push(
                    finding(
                        ["data", "yield", at, key],
                        `yield ${key} ${JSON.stringify(term)} is a ${unit.kind} unit, but a ${expected.join(" or ")} unit is expected`,
                        rule,
                    ),
                );
        }
    });
    return findings;
}

/**
 * Compute a region's yields in kilograms per hectare.
 *
 * An entry is computed when its crop unit is a weight unit and its land unit an
 * area unit, both resolved: `value * unit.metric / per.metric`. An entry in a
 * volume unit, or one whose terms do not resolve, has no computed value and is
 * left out.
 *
 * @param {object} region - The region's frontmatter or index record.
 * @param {{find: Function, common: Function}} lookup - From {@link measureLookup}.
 * @returns {Array<{crop: string, yieldKgPerHa: number}>} One row per computable entry, in the order written.
 */
export function computeYields(region, lookup) {
    const list = region?.data?.yield;
    if (!Array.isArray(list)) return [];
    const rows = [];
    for (const entry of list) {
        if (!isMap(entry) || !isText(entry.crop) || !isPositive(entry.value)) continue;
        const { tables } = unitTables(region, entry, lookup);
        const unit = resolveTerm(tables, entry.unit);
        const per = resolveTerm(tables, entry.per);
        if (unit?.kind !== "weight" || per?.kind !== "area") continue;
        rows.push({ crop: entry.crop, yieldKgPerHa: (entry.value * unit.metric) / per.metric });
    }
    return rows;
}

/** The fields of one `data.units` entry. */
export const UNIT_FIELDS = Object.freeze(
    [
        {
            name: "term",
            kind: "string",
            required: true,
            shape: "a unit term",
            describe: "The word the culture uses for the unit, written as a yield names it: `mu`.",
        },
        {
            name: "kind",
            kind: "string",
            required: true,
            shape: "one of weight, volume, length, area",
            describe:
                "What the unit measures. Its metric value counts kilograms for a weight, litres for a volume, metres for a length and hectares for an area.",
        },
        {
            name: "metric",
            kind: "number",
            required: true,
            shape: "a positive number",
            describe:
                "The metric equivalent of one unit, in the unit of its kind: kilograms, litres, metres or hectares. `{ term: mu, kind: area, metric: 0.5 }` is half a hectare.",
        },
        {
            name: "plural",
            kind: "string",
            shape: "text",
            describe: "The plural of the term, where it is not the term itself.",
        },
        {
            name: "gloss",
            kind: "string",
            shape: "text",
            describe: "A short English gloss of the unit.",
        },
    ].map(Object.freeze),
);

/** The fields of one `data.yield` entry. */
export const YIELD_FIELDS = Object.freeze(
    [
        {
            name: "crop",
            kind: "string",
            required: true,
            shape: "a crop name",
            describe: "The crop: `wheat`.",
        },
        {
            name: "value",
            kind: "number",
            required: true,
            shape: "a positive number",
            describe: "How many crop units one land unit yields.",
        },
        {
            name: "unit",
            kind: "string",
            required: true,
            shape: "a weight or volume unit term",
            describe: "The term of the weight or volume unit the crop is counted in.",
        },
        {
            name: "per",
            kind: "string",
            required: true,
            shape: "an area unit term",
            describe: "The term of the area unit the yield is counted over.",
        },
        {
            name: "units",
            kind: "address",
            accepts: Object.freeze(["lore"]),
            shape: "a culture note Address",
            describe:
                "The culture note whose `data.units` supplies the terms. Left out, the terms come from the region's governing culture, then from the common measures note.",
        },
    ].map(Object.freeze),
);
