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
 * The field declarations of a culture's `data.units` entry and a region's
 * `data.yield` entry. The module imports nothing, so the note vocabulary reads
 * these declarations while the engine modules that import each other are still
 * loading.
 *
 * @module
 */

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
