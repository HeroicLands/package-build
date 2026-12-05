/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Stable identities for settlement diagnostics. */
export const SETTLEMENT_RULES = Object.freeze([
    { code: "settlement.body-table", description: "Settlement facts are declared in frontmatter." },
    {
        code: "settlement.reference-government",
        description: "Settlement reference government follows its declared rule.",
    },
    {
        code: "settlement.reference-parents",
        description: "Settlement reference parents follows its declared rule.",
    },
    {
        code: "settlement.reference-location",
        description: "Settlement reference location follows its declared rule.",
    },
    {
        code: "settlement.reference-polity",
        description: "Settlement reference polity follows its declared rule.",
    },
    {
        code: "settlement.reference-holder",
        description: "Settlement reference holder follows its declared rule.",
    },
    {
        code: "settlement.households",
        description: "Settlement households follows the declared format.",
    },
    {
        code: "settlement.economic-focus",
        description: "Settlement economic focus follows the declared format.",
    },
    {
        code: "settlement.generator-source-map",
        description: "Settlement generator source map follows its declared rule.",
    },
    {
        code: "settlement.generator-source-id",
        description: "Settlement generator source id follows its declared rule.",
    },
    {
        code: "settlement.generator-source-slot",
        description: "Settlement generator source slot follows its declared rule.",
    },
    {
        code: "settlement.generator-burg-slot",
        description: "Settlement generator burg slot follows its declared rule.",
    },
    {
        code: "settlement.settlement-name",
        description: "Settlement settlement name follows the declared format.",
    },
    {
        code: "settlement.declaration-shape",
        description: "Settlement declaration shape follows the declared format.",
    },
    {
        code: "settlement.row-shape",
        description: "Settlement row shape follows the declared format.",
    },
    {
        code: "settlement.row-keys",
        description: "Settlement row keys follows the declared format.",
    },
    { code: "settlement.heading", description: "Settlement heading follows the declared format." },
    { code: "settlement.type", description: "The settlement type has an accepted value." },
    { code: "settlement.market", description: "The settlement market has an accepted value." },
    { code: "settlement.notes", description: "The settlement notes has an accepted value." },
    {
        code: "settlement.fortification",
        description: "The settlement fortification has an accepted value.",
    },
    {
        code: "settlement.stronghold",
        description: "The settlement stronghold has an accepted value.",
    },
    { code: "settlement.holder", description: "The settlement holder has an accepted value." },
    {
        code: "settlement.settlement",
        description: "The settlement settlement has an accepted value.",
    },
    { code: "settlement.polity", description: "The settlement polity has an accepted value." },
    { code: "settlement.location", description: "The settlement location has an accepted value." },
    {
        code: "settlement.population-required",
        description: "Settlement population required follows its declared rule.",
    },
    {
        code: "settlement.population-apparent",
        description: "Settlement population apparent follows its declared rule.",
    },
    {
        code: "settlement.population-actual",
        description: "Settlement population actual follows its declared rule.",
    },
    {
        code: "settlement.shape",
        description: "Settlement declarations and headings follow the required shape.",
    },
    {
        code: "settlement.duplicate-entry",
        description: "A settlement has one source within its territory.",
    },
    { code: "settlement.polity-cycle", description: "A polity's chain of superiors is acyclic." },
    { code: "settlement.polity-superior", description: "A polity declares at most one superior." },
    {
        code: "settlement.territorial-required",
        description:
            "A polity with settlements, a seat, or subordinate polities declares territorial population.",
    },
    {
        code: "settlement.territorial-apparent",
        description: "Settlement territorial apparent follows its declared rule.",
    },
    {
        code: "settlement.territorial-actual",
        description: "Settlement territorial actual follows its declared rule.",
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
]);
