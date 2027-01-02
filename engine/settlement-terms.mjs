/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Settlement columns and accepted authored values. @module */
import { MARKET_CLASSES } from "./market-class.mjs";
import { SPOILER_REFERENCE_FIELDS } from "./spoiler-reference-terms.mjs";
/** Heading for the generated table. */
export const SETTLEMENTS_HEADING = "Settlements";
/** Settlement types. */
export const SETTLEMENT_TYPES = Object.freeze([
    "encampment",
    "homestead",
    "hamlet",
    "village",
    "town",
    "city",
    "metropolis",
]);
/** Fortification types. */
export const FORTIFICATIONS = Object.freeze(["none", "minimal", "palisade", "walled", "fortress"]);
/** Stronghold types. */
export const STRONGHOLDS = Object.freeze(["fort", "castle", "keep", "fortified manor", "tower"]);
const enumeration = (name, allowed, nullable = false) => ({
    name,
    kind: "string",
    allowed,
    nullable,
    shape: allowed.join(", ") + (nullable ? ", or null" : ""),
    describe: `The settlement's ${name}.`,
});
/** A settlement's recorded household count. */
export const HOUSEHOLDS_FIELD = Object.freeze({
    name: "households",
    kind: "integer",
    kindChecked: true,
    nullable: true,
    shape: "a nonnegative household count or null",
    describe: "Exact households; null means unknown.",
    table: false,
});
/** A settlement's primary livelihood. */
export const ECONOMIC_FOCUS_FIELD = Object.freeze({
    name: "economicFocus",
    kind: "string",
    kindChecked: true,
    shape: "a primary livelihood",
    describe: "The settlement's primary livelihood.",
    table: false,
});
/** The count of dependent holdings around a settlement. */
export const ESTATES_FIELD = Object.freeze({
    name: "estates",
    kind: "integer",
    kindChecked: true,
    shape: "a nonnegative whole number",
    describe:
        "How many dependent holdings lie around the settlement: manors, farms, villages or whatever the culture calls them.",
    table: false,
});
/** The rural population living in a settlement's lands and on its estates. */
export const RURAL_POP_FIELD = Object.freeze({
    name: "ruralPop",
    kind: "number",
    kindChecked: true,
    shape: "a nonnegative number",
    describe: "Rural population living in the settlement's lands and on its estates.",
    table: false,
});
/** The culture's own name for the grouping a settlement lies in. */
export const DISTRICT_FIELD = Object.freeze({
    name: "district",
    kind: "string",
    kindChecked: true,
    shape: "a nonempty name",
    describe: "The culture's own name for the grouping the settlement lies in.",
    table: false,
});

/** The settlement modes a polity declares. */
export const SETTLEMENT_MODES = Object.freeze(["full", "index"]);
/** A polity's settlement mode: how fully its settlements are listed. */
export const SETTLEMENT_MODE_FIELD = Object.freeze({
    name: "settlementMode",
    kind: "string",
    kindChecked: true,
    shape: "full or index",
    describe:
        "How completely the polity lists its settlements. `full` lists key settlements with estates and detailed population; `index` states a realm total, an urban total and a flat list of cities and towns above the cut-off, with no villages.",
});
/** A polity's designation: its culture's own term for the kind of polity it is. */
export const POLITY_DESIGNATION_FIELD = Object.freeze({
    name: "designation",
    kind: "string",
    kindChecked: true,
    shape: "nonempty text",
    describe:
        "The culture's own term for the kind of polity this is, such as a Jenchai mountain or a duchy. It is not the polity's name and not an English term. The term must be a headword in this polity's `data.glossary` or in the glossary of its `data.culture`; the entry supplies the term's language and definition.",
});

/** The settlement types an `index` polity may list. */
export const INDEX_SETTLEMENT_TYPES = Object.freeze(["town", "city", "metropolis"]);
/** The least population an `index` polity lists for a settlement. */
export const INDEX_CUTOFF = 10000;
/** The least share of a `full` polity's territorial population its settlements account for. */
export const ACCOUNTED_SHARE_MIN = 0.9;
/** The most a `full` polity's accounted population may exceed its territorial population. */
export const ACCOUNTED_SHARE_MAX = 1.1;

/** Map identity associated with a generated settlement row. */
export const GENERATOR_SOURCE_FIELD = Object.freeze({
    name: "generatorSource",
    kind: "map",
    shape: "a map source identity",
    describe: "The map cell or burg identifying this row.",
    table: false,
    fields: Object.freeze(
        [
            {
                name: "mapId",
                kind: "string",
                required: true,
                shape: "a map identity",
                describe: "Stable map identity.",
            },
            {
                name: "kind",
                kind: "string",
                required: true,
                allowed: Object.freeze(["cell", "burg"]),
                shape: "cell or burg",
                describe: "The map object kind.",
            },
            {
                name: "id",
                kind: "integer",
                kindChecked: true,
                required: true,
                shape: "a nonnegative integer",
                describe: "The map object ID.",
            },
            {
                name: "slot",
                kind: "integer",
                kindChecked: true,
                shape: "a nonnegative integer",
                describe: "A settlement's slot within a cell.",
            },
        ].map(Object.freeze),
    ),
});
/**
 * A population's actual and apparent figures.
 * @param {string} name - The field name.
 * @returns {object} The field declaration.
 */
export function populationField(name) {
    return {
        name,
        kind: "map",
        populationMap: true,
        shape: "a population with actual and optional apparent figures",
        fields: [
            {
                name: "actual",
                kind: "number",
                nullable: true,
                required: true,
                shape: "a number or null",
            },
            { name: "apparent", kind: "number", nullable: true, shape: "a number or null" },
        ],
    };
}

/**
 * What a polity's settlement list without any of the location keys reports.
 * `off` reports nothing; `warning` or `error` reports each such row once the
 * content has migrated. A list that carries some of the keys always errors on
 * rows that lack the rest.
 */
export const SETTLEMENT_LOCATION_KEYS_UNMIGRATED = "off";

/** The row keys required when a settlement list is located. */
export const SETTLEMENT_REQUIRED_LOCATION_KEYS = Object.freeze(["lat", "long", "shortcode"]);
/** The row keys that mark a settlement list as located or tribute-linked. */
export const SETTLEMENT_LOCATION_KEYS = Object.freeze([
    ...SETTLEMENT_REQUIRED_LOCATION_KEYS,
    "tributeTo",
]);

/** Fields declared by each settlement row. */
export const SETTLEMENT_ROW_FIELDS = Object.freeze(
    [
        {
            name: "settlement",
            kind: "string",
            required: true,
            shape: "a nonempty name",
            describe: "A settlement without a note.",
        },
        {
            name: "polity",
            kind: "address-or-string",
            required: true,
            shape: "a polity Address or a name",
            describe: "The settlement's polity.",
        },
        {
            name: "location",
            kind: "address",
            secretReference: true,
            fields: SPOILER_REFERENCE_FIELDS,
            ref: "place",
            accepts: ["place"],
            shape: "a place Address or spoiler reference",
            describe:
                "The enclosing place; a spoiler reference is omitted from the spoiler-free view.",
        },
        { ...enumeration("type", SETTLEMENT_TYPES), required: true },
        enumeration("fortification", FORTIFICATIONS, true),
        enumeration("stronghold", STRONGHOLDS, true),
        {
            name: "holder",
            kind: "address-or-string",
            shape: "an affiliation or being Address, or a name",
            accepts: Object.freeze(["affiliation", "being"]),
            describe: "Who holds the land.",
        },
        {
            ...populationField("population"),
            required: true,
            describe:
                "People living here; actual and apparent figures take null, zero, or a positive integer with at most two significant digits.",
        },
        {
            ...enumeration(
                "market",
                MARKET_CLASSES.map((c) => c.value),
            ),
            required: true,
        },
        {
            name: "notes",
            kind: "string",
            shape: "nonempty short text",
            describe: "What distinguishes this settlement.",
        },
        HOUSEHOLDS_FIELD,
        ECONOMIC_FOCUS_FIELD,
        GENERATOR_SOURCE_FIELD,
        ESTATES_FIELD,
        RURAL_POP_FIELD,
        DISTRICT_FIELD,
        {
            name: "lat",
            kind: "number",
            nullable: true,
            table: false,
            shape: "a latitude in degrees from -90 to 90 with at most five decimals, or null",
            describe: "Latitude in degrees; null until placed. Every row states the key.",
        },
        {
            name: "long",
            kind: "number",
            nullable: true,
            table: false,
            shape: "a longitude in degrees above -180 and up to 180 with at most five decimals, or null",
            describe: "Longitude in degrees; null until placed. Every row states the key.",
        },
        {
            name: "shortcode",
            kind: "string",
            table: false,
            shape: "a lowercase ASCII shortcode",
            describe:
                "A stable identity for the row, unique across all rows and note shortcodes, and the note's shortcode if the row is promoted to a note.",
        },
        {
            name: "tributeTo",
            kind: "string",
            nullable: true,
            table: false,
            shape: "the shortcode of another row in this list, a settlement note or a site declared as the row's polity seat, or null",
            describe:
                "The shortcode of the castle or settlement this row pays tribute to, including a site declared as the row's polity seat; omit when unrecorded, or use null for a seat row. Omission does not mean no tribute is paid; existing non-seat null values remain valid.",
        },
    ].map(Object.freeze),
);
/** Columns in the generated table. */
export const SETTLEMENT_COLUMNS = Object.freeze(
    SETTLEMENT_ROW_FIELDS.filter((field) => field.table !== false).map((field) =>
        Object.freeze({ name: field.name[0].toUpperCase() + field.name.slice(1), required: true }),
    ),
);
/** The polity settlement list declaration. */
export const SETTLEMENTS_FIELD = Object.freeze({
    name: "settlements",
    kind: "list",
    shape: "a list of settlement rows",
    entries: { kind: "map", shape: "a settlement row", fields: SETTLEMENT_ROW_FIELDS },
    describe:
        "A polity's directly held settlements without notes; merged with noted settlements at build time.",
});
/** Rules governing settlement tables. */
export const SETTLEMENT_TABLE_RULES = Object.freeze(
    [
        [
            "body settlements table",
            "Settlement tables are generated from frontmatter and the index.",
        ],
        [
            "settlements shape",
            "Only a polity declares a list of settlement rows with the declared fields.",
        ],
        [
            "settlement field",
            "Required settlement facts, enumerated values, household counts and map identities have the declared shapes.",
        ],
        [
            "unresolved settlement reference",
            "Settlement references resolve to the required note types.",
        ],
        [
            "people figure",
            "Settlement populations are null when unknown, zero when abandoned, or positive whole numbers with at most two significant digits.",
        ],
        ["duplicate settlement", "Each settlement is listed or noted exactly once."],
        [
            "territorial population",
            "A polity with a seat, a governed settlement, or subordinate polities states a territorial total; settlement populations obey the configured population policy.",
        ],
        ["polity superior", "A polity declares at most one superior polity."],
        ["polity cycle", "The subordinate polity chain has no cycles."],
    ].map(([name, describe]) => Object.freeze({ name, describe })),
);
