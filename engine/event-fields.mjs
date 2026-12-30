/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * What an inline `{{ref "<event address>" field="<key>"}}` reads: every note's
 * events, by the note's Address, and how one field of one event prints.
 *
 * **One index for every surface.** The website, the Foundry compile and the
 * book each build it from the same content-index records and the same fetched
 * dependency indexes, so a reference prints the same text on all three.
 *
 * @module
 */

import { ownDocumentSystem, parseAddress, readCanonicalKey, renderAddress } from "./address.mjs";
import { eraYear } from "./calendars.mjs";
import {
    calendarEras,
    formatDateInCalendar,
    formatNoteDate,
    parseNoteDate,
} from "./note-dates.mjs";
import { displayCalendarPattern } from "./calendar-format.mjs";
import { isGmNote, NOTE_VOCABULARY } from "./note-vocabulary.mjs";

/** The fields of an event an inline reference may print, in the order a message names them. */
export const EVENT_REFERENCE_FIELDS = Object.freeze(["when", "until", "kind", "summary", "name"]);

/**
 * @typedef {object} EventView
 * @property {string} [id] - The event's `id`.
 * @property {object} entry - The event entry as the index holds it.
 * @property {object|null} when - Its resolved `when`, or `null`.
 * @property {object|null} until - Its resolved `until`, or `null`.
 */

/**
 * @typedef {object} EventNote
 * @property {string} target - The note's canonical Address.
 * @property {boolean} gm - Whether only a GM can read the events.
 * @property {EventView[]} events - Its events, in entry order.
 * @property {Array<{slug: string, kind?: string}>} anchors - Every anchor it declares.
 */

/**
 * Every note's events, by Address, from this package's index records and the
 * fetched indexes of its dependencies.
 *
 * @param {Iterable<Record<string, any>>} records - This package's content-index records.
 * @param {object} [options]
 * @param {string} [options.contentPackage] - The package a written Address
 *   without one defaults to.
 * @param {Map<string, object>} [options.foreignIndex] - The merged fetched
 *   indexes, as `loadForeignIndexes` returns them.
 * @param {object} [options.dates] - The reckoning context, for a record that
 *   carries no resolved dates.
 * @returns {{note: (written: string) => EventNote|null|undefined,
 *   own: (fm: object) => EventNote|undefined}} The lookup: `note` from a
 *   written Address, anchor already removed, to the note it names, and `own`
 *   from a note of this package's frontmatter to that note. `note` returns
 *   `null` for malformed input and `undefined` for a valid address with no match.
 */
export function eventNoteIndex(records, { contentPackage, foreignIndex, dates } = {}) {
    /** @type {Map<string, EventNote>} */
    const byKey = new Map();
    const types = new Set(Object.keys(NOTE_VOCABULARY));
    const packages = new Set(contentPackage ? [contentPackage] : []);
    const keysOf = (tuple) => [
        renderAddress({ ...tuple, system: "note" }),
        renderAddress({ ...tuple, system: ownDocumentSystem(tuple.type) }),
    ];

    for (const record of records ?? []) {
        if (!record?.package || !record.type || !record.shortcode || record.documents) continue;
        packages.add(String(record.package));
        const tuple = {
            package: String(record.package),
            type: String(record.type),
            shortcode: String(record.shortcode),
        };
        const entries = Array.isArray(record.data?.events) ? record.data.events : [];
        const resolved = record.resolvedDates?.events ?? [];
        const parse = (value) =>
            value == null ? null : (
                (parseNoteDate(value, { ...dates, allowUnknown: true, allowZeroYear: true }).date ??
                null)
            );
        const events = entries.map((entry, position) => ({
            ...(typeof entry?.id === "string" ? { id: entry.id } : {}),
            entry,
            when: resolved[position]?.when ?? parse(entry?.when),
            until: resolved[position]?.until ?? parse(entry?.until),
        }));
        const anchors =
            Array.isArray(record.anchors) ?
                record.anchors
            :   events.filter((one) => one.id).map((one) => ({ slug: one.id, kind: "event" }));
        const note = {
            target: renderAddress({ ...tuple, system: "note" }),
            gm: isGmNote(record),
            events,
            anchors,
        };
        for (const key of keysOf(tuple)) byKey.set(key, note);
    }

    for (const [key, value] of foreignIndex ?? []) {
        const tuple = readCanonicalKey(key);
        if (!tuple) continue;
        packages.add(tuple.package);
        if (value?.type) types.add(String(value.type));
        const note = {
            target: renderAddress({ ...tuple, system: "note" }),
            gm: value?.gm === true,
            events: (Array.isArray(value?.events) ? value.events : []).map((event) => ({
                ...(typeof event?.id === "string" ? { id: event.id } : {}),
                entry: event?.entry,
                when: event?.when ?? null,
                until: event?.until ?? null,
            })),
            anchors: Array.isArray(value?.noteAnchors) ? value.noteAnchors : [],
        };
        for (const one of keysOf(tuple)) if (!byKey.has(one)) byKey.set(one, note);
    }

    return {
        note(written) {
            const tuple = parseAddress(
                written,
                { package: contentPackage ?? "local", system: "note", types, packages },
                { declared: true },
            );
            if (tuple.reason) return null;
            return byKey.get(renderAddress({ ...tuple, system: "note" }));
        },
        own(fm) {
            if (!fm?.type || !fm?.shortcode) return undefined;
            return byKey.get(
                renderAddress({
                    package: contentPackage ?? "local",
                    system: "note",
                    type: String(fm.type),
                    shortcode: String(fm.shortcode),
                }),
            );
        },
    };
}

/**
 * A date with a year and a day of year and no era to read it in, as a reader
 * takes it in: `day 120 of 709`, with `~` and the clock kept.
 *
 * @param {object} date - The resolved date.
 * @returns {string|null} The text, or `null` for a date that is not a day.
 */
function plainDayOfYear(date) {
    if (date.precision !== "day" || !Number.isSafeInteger(date.canonicalDay)) return null;
    if (!Number.isSafeInteger(date.canonicalYear)) return null;
    const clock =
        date.seconds === undefined ?
            ""
        :   ` ${String(Math.floor(date.seconds / 3600)).padStart(2, "0")}:` +
            `${String(Math.floor(date.seconds / 60) % 60).padStart(2, "0")}:` +
            `${String(date.seconds % 60).padStart(2, "0")}`;
    const counted = eraYear(date.canonicalYear);
    const year = counted < 0 ? `year ${counted}` : counted;
    return `${date.approximate ? "~" : ""}day ${date.canonicalDay} of ${year}${clock}`;
}

/**
 * A date as a note prints one: in the era its own marker or qualifier names,
 * where the reckoning knows that era, else as written — `~` kept either way.
 * With `plain`, a day no calendar places prints as `day 120 of 709`.
 *
 * @param {unknown} written - The date as the event writes it.
 * @param {object|null} date - The resolved date.
 * @param {object} [dates] - The reckoning context.
 * @param {{plain?: boolean}} [options] - `plain` for a date read in no calendar.
 * @returns {string} The printed date.
 */
export function printEventDate(written, date, dates, { plain = false } = {}) {
    if (!date?.known) return String(written);
    const era =
        date.marker ? dates?.markers?.get(date.marker)
        : date.qualifier ? dates?.eras?.get(date.qualifier)
        : null;
    const printable =
        era ? formatNoteDate(date, era, dates?.daysPerYear, undefined, { display: true }) : null;
    return (
        printable?.prose ??
        printable?.text ??
        date.prose ??
        (plain ? plainDayOfYear(date) : null) ??
        date.text ??
        String(written)
    );
}

/**
 * A date as `dateformat` prints it in a calendar, where one is named and
 * prints it; otherwise as {@link printEventDate} prints it.
 *
 * @param {unknown} written - The date as the event writes it.
 * @param {object|null} date - The resolved date.
 * @param {object} [dates] - The reckoning context.
 * @param {string} [calendar] - The calendar's Address or shortcode.
 * @returns {string} The printed date; the authored text when nothing resolves.
 */
export function printEventDateIn(written, date, dates, calendar) {
    if (date?.known && calendar) {
        try {
            const printable = formatDateInCalendar(date, calendar, dates, undefined, {
                display: true,
                // Note checks report references; printing uses the same fallback.
                onFinding: () => {},
            });
            const text = printable?.prose ?? printable?.text;
            if (text) return text;
        } catch {
            // A calendar that does not resolve leaves the date in its own era.
        }
    }
    return printEventDate(written, date, dates, { plain: true });
}

/**
 * Whether a calendar declares a `display` format, the one a date prints in
 * where no format is named.
 *
 * @param {object} [dates] - The reckoning context.
 * @param {string} [calendar] - The calendar's Address or shortcode.
 * @returns {boolean} Whether the calendar resolves and declares one.
 */
function declaresDisplay(dates, calendar) {
    if (!calendar) return false;
    try {
        return (
            displayCalendarPattern(
                calendarEras(calendar, dates, { onFinding: () => {} })[0]?.calendar,
            ) !== undefined
        );
    } catch {
        return false;
    }
}

/**
 * One field of one event, as the text a reference prints, or why it cannot.
 *
 * @param {EventView} event - The event.
 * @param {string} field - One of {@link EVENT_REFERENCE_FIELDS}.
 * @param {object} [dates] - The reckoning context.
 * @param {string} [calendar] - The calendar the page reads its dates in; a date
 *   prints in it when the calendar declares a `display` format.
 * @returns {{text: string}|{missing: true}|{invalid: true}} The printed value,
 *   an omitted field or a supplied value of the wrong shape.
 */
export function eventFieldText(event, field, dates, calendar) {
    const entry = event.entry;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return { invalid: true };
    const value = entry[field === "name" ? "names" : field];
    if (value === undefined) return { missing: true };
    if (field === "when" || field === "until") {
        if (!Number.isFinite(value) && !(typeof value === "string" && value.trim()))
            return { invalid: true };
        const printed =
            declaresDisplay(dates, calendar) ?
                printEventDateIn(value, event[field], dates, calendar)
            :   printEventDate(value, event[field], dates, { plain: !calendar });
        return { text: printed };
    }
    if (field === "name") {
        if (!Array.isArray(value)) return { invalid: true };
        if (!value.length) return { missing: true };
        const name = value[0]?.name;
        return typeof name === "string" && name.trim() ? { text: name } : { invalid: true };
    }
    return typeof value === "string" && value.trim() ? { text: value } : { invalid: true };
}
