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
 * The rows of the SQL `events` relation: one per `data.events` entry of every
 * note that carries events, read from index records whose Addresses are
 * already strings.
 *
 * **Every row has every column.** The event keys come from
 * {@link module:engine/note-event-terms.EVENT_ENTRY_KEYS}, so a key no event in a
 * corpus writes is still a column, `NULL` in every row, and a fence naming it
 * binds rather than failing on a corpus that happens not to use it.
 *
 * **The dates are the ones the index resolved.** Each record carries
 * `resolvedDates.events`, position for position with `data.events`, and the
 * sort keys are read from it rather than parsed again here.
 * `chronologyOrder` places undated rows by visible `follows` links while
 * keeping rows with distinct dates in date order.
 *
 * **`whenText` and `untilText` are the dates as a reader of the owning note
 * sees them**: printed as the `dateformat` helper prints a date, in the
 * calendar the owning note resolves to — see
 * {@link module:engine/note-calendars} — else in the era the date itself
 * names. A date that does not resolve keeps its authored text.
 *
 * **`whenIn` and `untilIn` are the same dates in every calendar**: a struct
 * keyed by each calendar note's canonical Address, every calendar the corpus
 * holds or any note resolves to, so a query reads a date in the calendar it
 * chooses — `e.whenIn['thalorna-note-lore-commoncal']`. Every row carries every
 * key; a date a calendar cannot print reads there as it would in `whenText`
 * with no calendar, and an absent date is `NULL`. The event views select the
 * key of the page's calendar.
 *
 * @module
 */

import { ownDocumentSystem, readCanonicalKey, renderAddress } from "./address.mjs";
import { printEventDateIn } from "./event-fields.mjs";
import { EVENT_ENTRY_KEYS } from "./note-event-terms.mjs";
import { calendarAddress } from "./reckoning-markers.mjs";

/** The columns a row carries besides the event's own keys, before them. */
const IDENTITY_COLUMNS = Object.freeze(["note", "address"]);

/** The sort keys a row carries, after the event's own keys. */
export const EVENT_SORT_COLUMNS = Object.freeze([
    "whenSort",
    "whenOrder",
    "chronologyOrder",
    "whenYear",
    "untilSort",
    "untilYear",
]);

/** The printed dates a row carries, after the sort keys. */
export const EVENT_TEXT_COLUMNS = Object.freeze(["whenText", "untilText"]);

/** The dates a row carries in every calendar, after the printed ones. */
export const EVENT_CALENDAR_COLUMNS = Object.freeze(["whenIn", "untilIn"]);

/** Every column of the `events` relation, in order. */
export const EVENT_COLUMNS = Object.freeze([
    ...IDENTITY_COLUMNS,
    ...EVENT_ENTRY_KEYS,
    ...EVENT_SORT_COLUMNS,
    ...EVENT_TEXT_COLUMNS,
    ...EVENT_CALENDAR_COLUMNS,
]);

/** The keys whose authored value is a date, printed as the text it was written as. */
const DATE_KEYS = new Set(["when", "until"]);

/** The note-system and native-system spellings of a note address. */
function noteForms(note) {
    const tuple = readCanonicalKey(note);
    if (!tuple) return [note];
    return [
        ...new Set([
            note,
            renderAddress({ ...tuple, system: "note" }),
            renderAddress({ ...tuple, system: ownDocumentSystem(tuple.type) }),
        ]),
    ];
}

/**
 * The position of each row among the rows sharing its `whenSort`, so events no
 * day separates read in the order they happened.
 *
 * A row's `follows` edges that name another row of its own group put that row
 * first. An edge is named by `<note>#<id>`, or by the note alone when the note
 * holds one event. An edge to a row of another date, or to no row of the
 * corpus, carries no order, and neither does an edge on a cycle: the cycle's
 * links are dropped and the rest are sorted normally. Among the rows the
 * remaining edges leave free, the smaller `address` goes first, so the order is
 * the same on every run. Undated rows stay in `address` order.
 *
 * @param {object[]} rows - The event rows, `whenSort` already set.
 * @returns {void} Each row gains `whenOrder`.
 */
function orderWithinDates(rows) {
    const perNote = new Map();
    for (const row of rows) perNote.set(row.note, (perNote.get(row.note) ?? 0) + 1);
    const groups = new Map();
    for (const row of rows) {
        const key = row.whenSort;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
    }
    const byAddress = (a, b) =>
        a.address < b.address ? -1
        : a.address > b.address ? 1
        : 0;
    for (const [key, group] of groups) {
        group.sort(byAddress);
        const later = new Map(group.map((row) => [row, new Set()]));
        if (key !== null) {
            const named = new Map();
            const name = (text, row) => {
                if (!named.has(text)) named.set(text, []);
                named.get(text).push(row);
            };
            for (const row of group) {
                const anchor = row.address.slice(row.note.length);
                for (const note of noteForms(row.note)) {
                    name(`${note}${anchor}`, row);
                    if (perNote.get(row.note) === 1 && anchor) name(note, row);
                }
            }
            for (const row of group) {
                for (const edge of Array.isArray(row.follows) ? row.follows : []) {
                    const target = typeof edge?.event === "string" ? edge.event : null;
                    for (const earlier of named.get(target) ?? [])
                        if (earlier !== row) later.get(earlier).add(row);
                }
            }
            // An edge lies on a cycle when its far end leads back to its near end.
            const reaches = (from, goal) => {
                const seen = new Set();
                const work = [from];
                while (work.length) {
                    const node = work.pop();
                    if (node === goal) return true;
                    if (seen.has(node)) continue;
                    seen.add(node);
                    work.push(...later.get(node));
                }
                return false;
            };
            const cyclic = [];
            for (const [from, targets] of later)
                for (const to of targets) if (reaches(to, from)) cyclic.push([from, to]);
            for (const [from, to] of cyclic) later.get(from).delete(to);
        }
        const waiting = new Map(group.map((row) => [row, 0]));
        for (const targets of later.values())
            for (const to of targets) waiting.set(to, waiting.get(to) + 1);
        const placed = new Set();
        group.forEach((_, position) => {
            const next = group.find((row) => !placed.has(row) && waiting.get(row) === 0);
            placed.add(next);
            next.whenOrder = position;
            for (const to of later.get(next)) waiting.set(to, waiting.get(to) - 1);
        });
    }
}

/** Assign chronology order while retaining date order and visible causal links. */
function orderChronology(rows) {
    const byAddress = (a, b) =>
        a.address < b.address ? -1
        : a.address > b.address ? 1
        : 0;
    const dated = rows
        .filter((row) => row.whenSort !== null)
        .sort((a, b) => a.whenSort - b.whenSort || a.whenOrder - b.whenOrder || byAddress(a, b));
    const groups = [];
    for (const row of dated) {
        if (!groups.length || groups.at(-1)[0].whenSort !== row.whenSort) groups.push([]);
        groups.at(-1).push(row);
    }
    const gates = groups.slice(1).map((_, index) => ({ gate: index }));
    const nodes = [...rows, ...gates];
    const later = new Map(nodes.map((node) => [node, new Set()]));
    const named = new Map();
    const counts = new Map();
    for (const row of rows) counts.set(row.note, (counts.get(row.note) ?? 0) + 1);
    const name = (key, row) => {
        if (!named.has(key)) named.set(key, row);
        else if (named.get(key) !== row) named.set(key, null);
    };
    for (const row of rows) {
        const anchor = row.address.slice(row.note.length);
        for (const note of noteForms(row.note)) {
            name(`${note}${anchor}`, row);
            if (counts.get(row.note) === 1 && anchor) name(note, row);
        }
    }
    const links = [];
    for (const row of rows) {
        for (const edge of Array.isArray(row.follows) ? row.follows : []) {
            const earlier = named.get(edge?.event);
            if (earlier && earlier !== row) {
                if (
                    earlier.whenSort !== null &&
                    row.whenSort !== null &&
                    earlier.whenSort !== row.whenSort
                )
                    continue;
                later.get(earlier).add(row);
                links.push([earlier, row]);
            }
        }
    }
    // A gate separates distinct dates without ordering rows at the same date.
    for (let i = 0; i < gates.length; i++) {
        for (const row of groups[i]) later.get(row).add(gates[i]);
        for (const row of groups[i + 1]) later.get(gates[i]).add(row);
    }

    // Find strongly connected components iteratively, then drop only follows
    // links within cycles. Date gates remain authoritative.
    const incoming = new Map(nodes.map((node) => [node, new Set()]));
    for (const [from, targets] of later) for (const to of targets) incoming.get(to).add(from);
    const visited = new Set();
    const finished = [];
    for (const root of nodes) {
        if (visited.has(root)) continue;
        visited.add(root);
        const stack = [[root, later.get(root).values()]];
        while (stack.length) {
            const [node, iterator] = stack.at(-1);
            const next = iterator.next();
            if (next.done) {
                finished.push(node);
                stack.pop();
            } else if (!visited.has(next.value)) {
                visited.add(next.value);
                stack.push([next.value, later.get(next.value).values()]);
            }
        }
    }
    const component = new Map();
    let componentId = 0;
    for (const root of finished.reverse()) {
        if (component.has(root)) continue;
        const stack = [root];
        component.set(root, componentId);
        while (stack.length) {
            const node = stack.pop();
            for (const previous of incoming.get(node)) {
                if (component.has(previous)) continue;
                component.set(previous, componentId);
                stack.push(previous);
            }
        }
        componentId++;
    }
    for (const [from, to] of links) {
        if (component.get(from) !== component.get(to)) continue;
        later.get(from).delete(to);
        incoming.get(to).delete(from);
    }

    // A topological pass gives each row its surrounding dated groups without
    // recursive graph traversal. The output queue is a priority heap.
    const groupIndex = new Map();
    groups.forEach((group, index) => group.forEach((row) => groupIndex.set(row, index)));
    const waiting = new Map(nodes.map((node) => [node, incoming.get(node).size]));
    const ready = nodes.filter((node) => waiting.get(node) === 0);
    const topo = [];
    for (let i = 0; i < ready.length; i++) {
        const node = ready[i];
        topo.push(node);
        for (const next of later.get(node)) {
            waiting.set(next, waiting.get(next) - 1);
            if (waiting.get(next) === 0) ready.push(next);
        }
    }
    const lower = new Map(nodes.map((node) => [node, groupIndex.get(node) ?? -Infinity]));
    const upper = new Map(nodes.map((node) => [node, groupIndex.get(node) ?? Infinity]));
    for (const node of topo)
        for (const next of later.get(node))
            lower.set(next, Math.max(lower.get(next), lower.get(node)));
    for (let i = topo.length - 1; i >= 0; i--) {
        const node = topo[i];
        for (const next of later.get(node))
            upper.set(node, Math.min(upper.get(node), upper.get(next)));
    }
    const rank = (node) => {
        if (node.gate !== undefined) return node.gate + 0.25;
        if (groupIndex.has(node)) return groupIndex.get(node);
        return lower.get(node) !== -Infinity ? lower.get(node) + 0.5 : upper.get(node) - 0.5;
    };
    const compare = (a, b) => {
        const position = rank(a) - rank(b);
        if (position) return position;
        if (a.gate !== undefined) return b.gate !== undefined ? a.gate - b.gate : -1;
        if (b.gate !== undefined) return 1;
        return (a.whenOrder ?? 0) - (b.whenOrder ?? 0) || byAddress(a, b);
    };
    const heap = [];
    const push = (node) => {
        heap.push(node);
        let index = heap.length - 1;
        while (index > 0) {
            const parent = Math.floor((index - 1) / 2);
            if (compare(heap[parent], node) <= 0) break;
            heap[index] = heap[parent];
            index = parent;
        }
        heap[index] = node;
    };
    const pop = () => {
        const first = heap[0];
        const last = heap.pop();
        if (!heap.length) return first;
        let index = 0;
        while (index * 2 + 1 < heap.length) {
            let child = index * 2 + 1;
            if (child + 1 < heap.length && compare(heap[child + 1], heap[child]) < 0) child++;
            if (compare(last, heap[child]) <= 0) break;
            heap[index] = heap[child];
            index = child;
        }
        heap[index] = last;
        return first;
    };
    for (const node of nodes) {
        waiting.set(node, incoming.get(node).size);
        if (waiting.get(node) === 0) push(node);
    }
    let order = 0;
    while (heap.length) {
        const node = pop();
        if (node.gate === undefined) node.chronologyOrder = order++;
        for (const next of later.get(node)) {
            waiting.set(next, waiting.get(next) - 1);
            if (waiting.get(next) === 0) push(next);
        }
    }
}

/**
 * The owning note's canonical Address, as a string: the one the record
 * publishes, or — for a stub, which publishes none — the one its package,
 * type and shortcode spell.
 *
 * @param {Record<string, any>} record - An index record, Addresses as strings.
 * @returns {string|null} The Address, or `null` for a record naming no note.
 */
function noteAddressOf(record) {
    const canonical = record.address?.canonical;
    if (typeof canonical === "string" && canonical) return canonical;
    if (!record.package || !record.type || !record.shortcode) return null;
    return renderAddress({
        package: String(record.package),
        system: ownDocumentSystem(record.type),
        type: String(record.type),
        shortcode: String(record.shortcode),
    });
}

/**
 * A resolved date's position on the canonical axis: its `sort` where the
 * calendar fixes a day's fraction of the year, else its year. A year-0 date
 * recurs in every year and has no position.
 *
 * @param {object|undefined} date - A resolved date.
 * @returns {{sort: number|null, year: number|null}} The keys.
 */
function axisKeys(date) {
    if (!date?.known || !Number.isFinite(date.canonicalYear) || date.year === 0)
        return { sort: null, year: null };
    return {
        sort: Number.isFinite(date.sort) ? date.sort : date.canonicalYear,
        year: date.canonicalYear,
    };
}

/**
 * Every calendar a set of records can print an event's date in: each calendar
 * note's canonical Address, and every calendar a note resolves to.
 *
 * @param {Iterable<Record<string, any>>} records - Index records, every
 *   Address a string.
 * @returns {string[]} The calendars, sorted.
 */
export function eventCalendars(records) {
    const calendars = new Set();
    for (const record of records) {
        const resolved = calendarAddress(record?.resolvedCalendar);
        if (resolved) calendars.add(resolved);
        if (
            record?.type === "lore" &&
            String(record.subType ?? "").toLowerCase() === "calendar" &&
            record.package &&
            record.shortcode &&
            !record.documents
        )
            calendars.add(
                renderAddress({
                    package: String(record.package),
                    system: "note",
                    type: "lore",
                    shortcode: String(record.shortcode),
                }),
            );
    }
    return [...calendars].sort();
}

/**
 * The `events` rows of a set of index records.
 *
 * @param {Iterable<Record<string, any>>} records - Index records, every
 *   Address a string, already narrowed to the audience being published to.
 * @param {object} [dates] - The reckoning context the dates are printed in.
 * @param {readonly string[]} [calendars] - The calendars `whenIn` and
 *   `untilIn` are keyed by: {@link eventCalendars} of every record of the
 *   corpus, whatever the audience, so every surface's relation has the same
 *   keys. Absent, those of `records`.
 * @returns {object[]} One row per event entry, in record then entry order.
 */
export function eventRows(records, dates, calendars) {
    const rows = [];
    const all = [...records];
    const keys = calendars ?? eventCalendars(all);
    for (const record of all) {
        const events = record?.data?.events;
        if (!Array.isArray(events) || !events.length) continue;
        const note = noteAddressOf(record);
        if (!note) continue;
        const resolved =
            Array.isArray(record.resolvedDates?.events) ? record.resolvedDates.events : [];
        const calendar = calendarAddress(record.resolvedCalendar);
        events.forEach((entry, position) => {
            if (!entry || typeof entry !== "object" || Array.isArray(entry)) return;
            const row = {
                note,
                address: typeof entry.id === "string" && entry.id ? `${note}#${entry.id}` : note,
            };
            for (const key of EVENT_ENTRY_KEYS) {
                const value = entry[key];
                row[key] =
                    value === undefined || value === null ? null
                    : DATE_KEYS.has(key) ? String(value)
                    : value;
            }
            const when = axisKeys(resolved[position]?.when);
            const until = axisKeys(resolved[position]?.until);
            row.whenSort = when.sort;
            row.whenYear = when.year;
            row.untilSort = until.sort;
            row.untilYear = until.year;
            for (const key of DATE_KEYS) {
                const date = resolved[position]?.[key];
                row[`${key}Text`] =
                    row[key] === null ? null : printEventDateIn(row[key], date, dates, calendar);
                row[`${key}In`] =
                    keys.length ?
                        Object.fromEntries(
                            keys.map((each) => [
                                each,
                                row[key] === null ?
                                    null
                                :   printEventDateIn(row[key], date, dates, each),
                            ]),
                        )
                    :   null;
            }
            rows.push(row);
        });
    }
    orderWithinDates(rows);
    orderChronology(rows);
    return rows;
}
