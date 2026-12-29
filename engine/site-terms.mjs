/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Site table fields and accepted values. @module */
import { populationField } from "./settlement-terms.mjs";

/** Site types. */
export const SITE_TYPES = Object.freeze([
    "ruin",
    "nest",
    "lair",
    "tomb",
    "temple",
    "shrine",
    "cave",
    "mine",
    "monument",
    "battlefield",
    "other",
]);
/** Site conditions. */
export const SITE_CONDITIONS = Object.freeze(["intact", "damaged", "ruined", "buried"]);
/** Fields for a listed site. */
export const SITE_ROW_FIELDS = Object.freeze(
    [
        {
            name: "site",
            kind: "string",
            required: true,
            shape: "a site name",
            describe: "The site's name.",
        },
        {
            name: "location",
            kind: "address",
            required: true,
            ref: "place",
            accepts: ["place"],
            shape: "a place Address",
            describe: "The enclosing place.",
        },
        {
            name: "type",
            kind: "string",
            required: true,
            allowed: SITE_TYPES,
            shape: SITE_TYPES.join(", "),
            describe: "The kind of site.",
        },
        {
            name: "condition",
            kind: "string",
            required: true,
            allowed: SITE_CONDITIONS,
            shape: SITE_CONDITIONS.join(", "),
            describe: "The site's condition.",
        },
        {
            name: "occupants",
            kind: "address",
            accepts: ["lore", "affiliation"],
            shape: "a species or affiliation Address",
            describe: "The occupants.",
        },
        { ...populationField("population"), describe: "The actual and apparent populations." },
        {
            name: "notes",
            kind: "string",
            shape: "short text",
            describe: "A short note about the site.",
        },
    ].map(Object.freeze),
);
/** A place's listed sites. */
export const SITES_FIELD = Object.freeze({
    name: "sites",
    kind: "list",
    shape: "a list of site rows",
    entries: { kind: "map", shape: "a site row", fields: SITE_ROW_FIELDS },
    describe: "Sites within a place, including sites without notes.",
});
