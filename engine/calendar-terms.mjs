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

/** An entry's `name`, which every calendar list states. */
const NAME = Object.freeze({
    name: "name",
    kind: "string",
    required: true,
    shape: "a string",
    describe: "What it is called.",
});
/** An entry's short form, which every calendar list may state. */
const ABBREVIATION = Object.freeze({
    name: "abbreviation",
    kind: "string",
    shape: "a string",
    describe: "Its short form, for a compact date.",
});

/**
 * The keys of one entry in each of a calendar's lists, as inner-key
 * declarations.
 *
 * @type {Readonly<Record<string, readonly import("./data-keys.mjs").InnerKeySpec[]>>}
 */
export const CALENDAR_ENTRY_FIELDS = Object.freeze({
    months: Object.freeze([
        NAME,
        ABBREVIATION,
        Object.freeze({
            name: "days",
            kind: "integer",
            required: true,
            shape: "a whole number of days",
            describe: "How many days the month holds.",
        }),
    ]),
    weekdays: Object.freeze([
        NAME,
        ABBREVIATION,
        Object.freeze({
            name: "favor",
            kind: "map",
            shape: "a map of ascendant and diminished Address lists",
            describe: "The gods ascendant or diminished on this weekday.",
            fields: Object.freeze(
                ["ascendant", "diminished"].map((name) =>
                    Object.freeze({
                        name,
                        kind: "list",
                        shape: "a list of Addresses",
                        entries: Object.freeze({ kind: "address", shape: "an Address" }),
                        describe: `The gods ${name} on this weekday.`,
                    }),
                ),
            ),
        }),
    ]),
    seasons: Object.freeze([
        NAME,
        ABBREVIATION,
        Object.freeze({
            name: "start",
            kind: "integer",
            required: true,
            shape: "a one-based day of the year, as a whole number",
            describe: "The day of the year the season begins.",
        }),
    ]),
    namedDays: Object.freeze([
        NAME,
        ABBREVIATION,
        Object.freeze({
            name: "day",
            kind: "integer",
            required: true,
            shape: "a one-based day of the year, as a whole number",
            describe: "The day of the year it names.",
        }),
    ]),
    eras: Object.freeze([
        Object.freeze({
            name: "shortcode",
            kind: "string",
            required: true,
            shape:
                "the era's own shortcode, unique within the calendar — an era is " +
                "addressed `<calendar shortcode>.<era shortcode>`",
            describe: "The era's own segment of `<calendar>.<era>`.",
        }),
        NAME,
        Object.freeze({
            name: "marker",
            kind: "string",
            shape: "uppercase letters and digits, beginning with a letter",
            describe: "The marker an authored date names the era by, unique across the corpus.",
        }),
        ABBREVIATION,
        Object.freeze({
            name: "proclaimedBy",
            kind: "address",
            shape: "an Address",
            describe: "The body that began the reckoning.",
        }),
        Object.freeze({
            name: "start",
            kind: "integer",
            required: true,
            nullable: true,
            shape: "`null`, or the calendar year the era begins, as a whole number",
            describe: "The calendar year the era begins; `null` for the era before year 1.",
        }),
        Object.freeze({
            name: "label",
            kind: "scalar-or-map",
            shape: "a string, or an `{ after, before }` map",
            fields: Object.freeze([
                Object.freeze({
                    name: "after",
                    kind: "string",
                    shape: "a string with one `{date}` slot",
                    describe: "How a date in the era reads.",
                }),
                Object.freeze({
                    name: "before",
                    kind: "string",
                    shape: "a string with one `{date}` slot",
                    describe: "How a date before the era's start reads.",
                }),
            ]),
            describe: "How a date in the era reads, around one `{date}` slot.",
        }),
    ]),
});

/** One list entry of a calendar field, as a map of its declared keys. */
const entriesOf = (field, shape) =>
    Object.freeze({ kind: "map", shape, fields: CALENDAR_ENTRY_FIELDS[field] });

/**
 * The `data:` keys a calendar note may write — the closed list, in authored
 * order.
 *
 * Every key in either target schema that is not here is either a world fact,
 * read from a `place` note and written by the emitters, or omitted because no
 * calendar has declared one.
 *
 * @type {readonly object[]}
 */
export const CALENDAR_FIELDS = Object.freeze([
    {
        name: "epoch",
        shape: "a canonical `<year>.<day>`",
        kind: "string",
        describe: "Canonical day when calendar year 1, day 1 begins — `1.1`.",
    },
    {
        name: "months",
        shape: "list of `{ name, abbreviation?, days }`",
        kind: "list",
        entries: entriesOf("months", "a map — `{ name, abbreviation?, days }`"),
        describe:
            "The months this calendar keeps, in order — position in the list is " +
            "position in the year, and the day counts sum to the world's year.",
    },
    {
        name: "weekdays",
        shape: "list of `{ name, abbreviation?, favor? }`",
        kind: "list",
        entries: entriesOf("weekdays", "a map — `{ name, abbreviation?, favor? }`"),
        describe:
            "The days of the week this calendar names, in order. A calendar with " +
            "no week writes none.",
    },
    {
        name: "seasons",
        shape: "list of `{ name, abbreviation?, start }`",
        kind: "list",
        entries: entriesOf("seasons", "a map — `{ name, abbreviation?, start }`"),
        describe: "The seasons this calendar marks, starting on numbered days of the year.",
    },
    {
        name: "namedDays",
        shape: "list of `{ name, abbreviation?, day }`",
        kind: "list",
        entries: entriesOf("namedDays", "a map — `{ name, abbreviation?, day }`"),
        describe: "Names assigned to particular days of the year.",
    },
    {
        name: "eras",
        shape: "list of `{ shortcode, name, marker?, abbreviation?, proclaimedBy?, start, label? }`",
        kind: "list",
        entries: entriesOf(
            "eras",
            "a map — `{ shortcode, name, marker?, abbreviation?, proclaimedBy?, start, label? }`",
        ),
        describe:
            "The year-counts kept in this calendar. A marker names one era and uses these months.",
    },
    {
        name: "formats",
        shape: "map of named Calendaria format strings",
        kind: "map",
        values: Object.freeze({ kind: "string", shape: "a Calendaria format string" }),
        describe: "Named patterns for reading and writing this calendar's dates.",
    },
]);

/**
 * The `data:` keys a world or a celestial body may write.
 *
 * Four groups, and which note carries which is a fact about the body rather
 * than a convention: a planet states its own size, tilt and year; a
 * moon states its own size, orbit and cycle.
 *
 * @type {readonly object[]}
 */
export const INVARIANT_FIELDS = Object.freeze([
    {
        name: "world.equatorialCircumferenceKm",
        shape: "number",
        kind: "number",
        describe: "The distance round the body at its equator, in kilometers.",
    },
    {
        name: "world.surfaceGravityG",
        shape: "number",
        kind: "number",
        describe: "Surface gravity, as a multiple of Earth's.",
    },
    {
        name: "world.axialTiltDegrees",
        shape: "number",
        kind: "number",
        describe: "The tilt of the axis, in degrees — what makes the body have seasons.",
    },
    {
        name: "year.days",
        shape: "number",
        kind: "number",
        describe: "How many days the body's year holds. Every calendar's months sum to it.",
    },
    {
        name: "year.hoursPerDay",
        shape: "number",
        kind: "number",
        describe: "How many hours the day divides into.",
    },
    {
        name: "year.minutesPerHour",
        shape: "number",
        kind: "number",
        describe: "How many minutes the hour divides into.",
    },
    {
        name: "year.secondsPerMinute",
        shape: "number",
        kind: "number",
        describe: "How many seconds the minute divides into.",
    },
    {
        name: "body.diameterKm",
        shape: "number",
        kind: "number",
        describe: "The body's diameter, in kilometers.",
    },
    {
        name: "body.orbitalRadiusKm",
        shape: "number",
        kind: "number",
        describe: "How far the body orbits from the one it circles, in kilometers.",
    },
    {
        name: "body.orbit",
        shape: "string",
        kind: "string",
        describe: "The orbit's shape — `circular` means the cycle never varies.",
    },
    {
        name: "body.inclined",
        shape: "boolean",
        kind: "boolean",
        describe: "Whether the orbit is inclined to the plane the world orbits in.",
    },
    {
        name: "moon.cycle",
        shape: "number",
        kind: "number",
        describe: "How many days the body takes to return to the same phase.",
    },
    {
        name: "moon.newOn",
        shape: "a day-precision date",
        kind: "string",
        describe: "A day the body was new, written in the reference calendar.",
    },
    {
        name: "moon.eclipses",
        shape: "string",
        kind: "string",
        describe:
            "How often the body eclipses or is eclipsed — `never`, `rare`, " +
            "`occasional` or `frequent`.",
    },
]);
