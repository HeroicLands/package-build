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

/** Latitude and longitude values authored on places and settlement rows. @module */
import { locatedFinding, positionOfFrontmatterPath } from "./diagnostics.mjs";

/** The most decimal places a coordinate states; five places resolve about one meter. */
export const COORDINATE_DECIMALS = 5;

/** The two axes and their accepted ranges. Longitude excludes -180, which +180 already names. */
const AXES = Object.freeze({
    lat: Object.freeze({ label: "latitude", min: -90, max: 90, minOpen: false }),
    long: Object.freeze({ label: "longitude", min: -180, max: 180, minOpen: true }),
});

/**
 * Read the number exactly as the author wrote it on the line a path resolves to.
 * @param {string} raw - The note's full contents.
 * @param {ReadonlyArray<string|number>} path - The frontmatter path of the value.
 * @returns {string|undefined} The written number, or undefined when the position or form is unknown.
 */
export function writtenNumber(raw, path) {
    const at = positionOfFrontmatterPath(raw, path);
    if (!at.line || !at.column) return undefined;
    const line = raw.split("\n")[at.line - 1];
    if (line === undefined) return undefined;
    const match = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?(?=\s*(?:[,}\]#]|$))/.exec(
        line.slice(at.column - 1),
    );
    return match?.[0];
}

/**
 * Count the decimal places of a written number, ignoring trailing zeros.
 * @param {string} written - The number as written.
 * @returns {number|undefined} The count, or undefined for exponent notation.
 */
function writtenDecimals(written) {
    if (/[eE]/.test(written)) return undefined;
    const fraction = written.split(".")[1] ?? "";
    return fraction.replace(/0+$/, "").length;
}

/**
 * Whether a number is within a tolerance of a multiple of 0.00001, for use when the written form is unknown.
 * @param {number} value - The parsed number.
 * @returns {boolean} Whether it has at most five decimals.
 */
function nearFiveDecimals(value) {
    const scaled = Math.abs(value) * 10 ** COORDINATE_DECIMALS;
    return Math.abs(scaled - Math.round(scaled)) <= 1e-6;
}

/**
 * Describe what is wrong with an authored coordinate, if anything.
 *
 * Decimals are counted on the written text when `written` is given, and by a
 * tolerance of one millionth of a place otherwise.
 *
 * @param {"lat"|"long"} axis - Which coordinate.
 * @param {unknown} value - The parsed value; null and undefined are not stated.
 * @param {string} [written] - The number as written, from {@link writtenNumber}.
 * @returns {string|null} A problem sentence, or null when the value is null, absent or acceptable.
 */
export function coordinateProblem(axis, value, written) {
    if (value === undefined || value === null) return null;
    const { label, min, max, minOpen } = AXES[axis];
    if (typeof value === "string")
        return `${label} is a number or null, not the text ${JSON.stringify(value)}`;
    if (typeof value !== "number" || !Number.isFinite(value)) {
        const read = typeof value === "number" ? String(value) : JSON.stringify(value);
        return `${label} is a number or null, but reads ${read}`;
    }
    const lowest = minOpen ? `above ${min}` : `at least ${min}`;
    if (value > max || value < min || (minOpen && value === min))
        return `${label} is ${lowest} and at most ${max} degrees, but reads ${value}`;
    const decimals = written === undefined ? undefined : writtenDecimals(written);
    const fits = decimals === undefined ? nearFiveDecimals(value) : decimals <= COORDINATE_DECIMALS;
    if (!fits)
        return `${label} has at most ${COORDINATE_DECIMALS} decimals, but reads ${written ?? value}`;
    return null;
}

/**
 * Build the field check for a place's `data.location.lat` or `data.location.long`.
 * @param {"lat"|"long"} axis - Which coordinate.
 * @returns {(note: {file?: string, raw?: string, fm?: any}) => object[]} The check.
 */
export function placeCoordinateCheck(axis) {
    return (note) => {
        const path = ["data", "location", axis];
        const value = note.fm?.data?.location?.[axis];
        const problem = coordinateProblem(axis, value, writtenNumber(note.raw ?? "", path));
        return problem ?
                [
                    locatedFinding(
                        note,
                        path,
                        `data.location.${axis}: ${problem}`,
                        "place.location-coordinate",
                    ),
                ]
            :   [];
    };
}
