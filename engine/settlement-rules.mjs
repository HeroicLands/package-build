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

import { ownedBy } from "./diagnostic-rules.mjs";

/** Stable identities for settlement diagnostics. */
export const SETTLEMENT_RULES = ownedBy(
    ["index", "sql", "lint", "compile"],
    [
        {
            code: "settlement.body-table",
            description: "Settlement facts are declared in frontmatter.",
        },
        {
            code: "settlement.population-shape",
            description: "A settlement population is a map with an actual figure.",
        },
        {
            code: "settlement.population-extra-key",
            description: "A settlement population has only declared keys.",
        },
        {
            code: "settlement.territorial-extra-key",
            description: "Territorial population has only declared keys.",
        },
        {
            code: "settlement.territorial-shape",
            description: "Territorial population is a map with an actual figure.",
        },
        {
            code: "settlement.generator-source-kind",
            description: "A generator source has an accepted kind.",
        },
        {
            code: "settlement.generator-source-map-id",
            description: "A generator source has a valid map ID.",
        },
        {
            code: "settlement.generator-source-extra-key",
            description: "A generator source has only declared keys.",
        },
        {
            code: "settlement.reference-government",
            description:
                "A populated settlement names an existing polity or lineage as its government.",
        },
        {
            code: "settlement.reference-parents",
            description: "Each polity parent resolves to an existing polity.",
        },
        {
            code: "settlement.reference-location",
            description: "A listed settlement location resolves to an existing place.",
        },
        {
            code: "settlement.reference-polity",
            description: "A listed settlement polity resolves to a polity or is written as a name.",
        },
        {
            code: "settlement.reference-holder",
            description:
                "A listed settlement holder resolves to a being or affiliation, or is written as a name.",
        },
        {
            code: "settlement.households",
            description: "Households is a nonnegative whole number or null.",
        },
        {
            code: "settlement.estates",
            description: "Estates is a nonnegative whole number.",
        },
        {
            code: "settlement.rural-pop",
            description: "Rural population is a nonnegative number.",
        },
        {
            code: "settlement.district",
            description: "A settlement row's district is nonempty text.",
        },
        {
            code: "settlement.mode",
            description: "A polity's settlement mode is full or index.",
        },
        {
            code: "settlement.designation",
            description:
                "A polity's designation is a nonempty term that is a headword in its own or its culture's glossary.",
        },
        {
            code: "settlement.accounted-share",
            description:
                "A full polity accounts for 90 to 110 percent of its territorial population.",
        },
        {
            code: "settlement.index-row",
            description:
                "An index polity lists only towns and cities of at least the cut-off (10,000).",
        },
        {
            code: "settlement.economic-focus",
            description: "Economic focus is nonempty text.",
        },
        {
            code: "settlement.generator-source-map",
            description: "Generator source is a map identity.",
        },
        {
            code: "settlement.generator-source-id",
            description: "A generator source object ID is a nonnegative integer.",
        },
        {
            code: "settlement.generator-source-slot",
            description: "A generator source slot is a nonnegative integer.",
        },
        {
            code: "settlement.generator-burg-slot",
            description: "A burg generator source has no slot.",
        },
        {
            code: "settlement.settlement-name",
            description: "Listed settlements use names without explicit note addresses.",
        },
        {
            code: "settlement.declaration-shape",
            description: "Only a polity declares a settlement list.",
        },
        {
            code: "settlement.row-shape",
            description: "Each settlement list entry is a mapping.",
        },
        {
            code: "settlement.row-keys",
            description: "A settlement entry contains only declared fields.",
        },
        {
            code: "settlement.row-location-keys",
            description:
                "A settlement row states lat, long, shortcode and tributeTo once its list carries any of them.",
        },
        {
            code: "settlement.row-coordinate",
            description:
                "A settlement row's lat and long are null or numbers in range with at most five decimals.",
        },
        {
            code: "settlement.row-shortcode",
            description: "A settlement row's shortcode is lowercase ASCII text.",
        },
        {
            code: "settlement.row-shortcode-duplicate",
            description: "A settlement row's shortcode is used by no other row or note.",
        },
        {
            code: "settlement.tribute-to",
            description:
                "A row's tributeTo is null or names another row of its list or a settlement note.",
        },
        {
            code: "settlement.seat-tribute",
            description: "A settlement row that is its polity's seat has a null tributeTo.",
        },
        {
            code: "settlement.tribute-cycle",
            description: "A row's tribute chain does not return to the row.",
        },
        {
            code: "settlement.heading",
            description: "A note has at most one Settlements heading with its standard anchor.",
        },
        { code: "settlement.type", description: "The settlement type has an accepted value." },
        { code: "settlement.market", description: "The settlement market has an accepted value." },
        { code: "settlement.notes", description: "Settlement notes are nonempty text." },
        {
            code: "settlement.fortification",
            description: "The settlement fortification has an accepted value.",
        },
        {
            code: "settlement.stronghold",
            description: "The settlement stronghold has an accepted value.",
        },
        {
            code: "settlement.settlement",
            description: "A listed settlement has a nonempty name.",
        },
        {
            code: "settlement.population-required",
            description: "A listed settlement declares population, including null when unknown.",
        },
        {
            code: "settlement.population-apparent",
            description:
                "Apparent settlement population is null, zero or a positive rounded whole number.",
        },
        {
            code: "settlement.population-actual",
            description:
                "Actual settlement population is null, zero or a positive rounded whole number.",
        },
        {
            code: "settlement.duplicate-entry",
            description: "A settlement has one source within its territory.",
        },
        {
            code: "settlement.polity-cycle",
            description: "A polity's chain of superiors is acyclic.",
        },
        {
            code: "settlement.polity-superior",
            description: "A polity declares at most one superior.",
        },
        {
            code: "settlement.territorial-required",
            description:
                "A polity with a seat, a governed settlement, or subordinate polities declares territorial population.",
        },
        {
            code: "settlement.territorial-apparent",
            description:
                "Apparent territorial population is null, zero or a positive rounded whole number.",
        },
        {
            code: "settlement.territorial-actual",
            description:
                "Actual territorial population is null, zero or a positive rounded whole number.",
        },
        {
            code: "settlement.complete-population",
            description: "Settlements account for the territorial population in complete mode.",
        },
        {
            code: "settlement.territorial-ceiling",
            description: "Settlement population does not exceed territorial population.",
        },
        {
            code: "settlement.urban-share",
            description: "Urban settlement population stays within the configured share.",
        },
    ],
);
