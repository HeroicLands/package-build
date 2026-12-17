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

import { isAddressTuple, parseAddress } from "./address.mjs";
import { AddressLink } from "./address-values.mjs";
import { referenceValue } from "./secret-references.mjs";

const PLACE_TYPES = new Set(["place"]);

/**
 * The shortcode of a decoded Address when it names a place note in the
 * polity's own package.
 *
 * @param {unknown} tuple - A decoded Address.
 * @param {string} [contentPackage] - The package the polity belongs to.
 * @returns {string|undefined} The shortcode.
 */
function tupleShortcode(tuple, contentPackage) {
    if (!isAddressTuple(tuple)) return undefined;
    if (contentPackage !== undefined && tuple.package !== contentPackage) return undefined;
    return tuple.type === "place" && tuple.system === "note" ? tuple.shortcode : undefined;
}

/**
 * The shortcode of a seat written as a string. The canonical Address parser
 * reads it to a tuple, which then meets the checks a decoded Address meets. A
 * bare shortcode reads as a place note of the polity's own package.
 *
 * @param {string} written - The authored seat.
 * @param {string} [contentPackage] - The package the polity belongs to.
 * @returns {string|undefined} The seat's shortcode.
 */
function writtenShortcode(written, contentPackage) {
    const tuple = parseAddress(
        written,
        {
            package: contentPackage ?? "local",
            system: "note",
            type: "place",
            types: PLACE_TYPES,
            packages: contentPackage === undefined ? undefined : new Set([contentPackage]),
        },
        { declared: true },
    );
    return tupleShortcode(tuple, contentPackage);
}

/**
 * The shortcode a polity's `data.seat` names within its own package, or
 * `undefined` when the seat is empty or names another package's note.
 *
 * A seat is a note Address (written at any length) or a row shortcode written
 * bare. It reaches this module as a decoded Address tuple or as the authored
 * string. A written Address meets the same package and place-note checks as a
 * decoded one.
 *
 * @param {unknown} seat - The `data.seat` value.
 * @param {string} [contentPackage] - The package the polity belongs to.
 * @returns {string|undefined} The seat's shortcode.
 */
function seatShortcode(seat, contentPackage) {
    const value = referenceValue(seat);
    if (typeof value === "string") return writtenShortcode(value, contentPackage);
    const tuple = value instanceof AddressLink ? value.target : value;
    return tupleShortcode(tuple, contentPackage);
}

/**
 * The row of a polity's own `data.settlements` list that its `data.seat`
 * names, resolved before any note.
 *
 * Row and note shortcodes are unique across the corpus, so a seat that names a
 * row of the polity's own list cannot also name a note.
 *
 * @param {object} fm - The polity's frontmatter or index record.
 * @param {string} [contentPackage] - The package the polity belongs to; defaults to `fm.package`.
 * @returns {Record<string, any>|undefined} The seat row, or `undefined` when the seat is not a row.
 */
export function seatRowOf(fm, contentPackage = fm?.package) {
    if (fm?.type !== "affiliation" || fm?.subType !== "polity") return undefined;
    const rows = fm.data?.settlements;
    if (!Array.isArray(rows)) return undefined;
    const code = seatShortcode(fm.data?.seat, contentPackage);
    if (!code) return undefined;
    return rows.find(
        (row) => row && typeof row === "object" && !Array.isArray(row) && row.shortcode === code,
    );
}
