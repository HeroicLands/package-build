/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **Events no day separates are ordered by their `follows` links**, then by
 * address. A link to another date, to nothing, or around a cycle orders nothing.
 */

import { describe, expect, it } from "vitest";

import { eventRows } from "../engine/event-rows.mjs";
import { reckoningContext } from "../engine/reckoning-markers.mjs";

type Spec = { id: string; year: number | null; follows?: string[] };

/** One note per spec, holding one event of that year. */
function records(specs: Spec[]) {
    return specs.map((spec) => ({
        address: { canonical: `demo-note-lore-${spec.id}` },
        type: "lore",
        data: {
            events: [
                {
                    id: spec.id,
                    when: spec.year,
                    summary: spec.id,
                    follows: (spec.follows ?? []).map((event) => ({ event, how: "caused" })),
                },
            ],
        },
        resolvedDates: {
            events: [
                {
                    when:
                        spec.year === null ?
                            { known: false }
                        :   { known: true, canonicalYear: spec.year, year: spec.year },
                },
            ],
        },
    }));
}

/** The addresses of the rows, sorted as the event views sort them. */
function listed(specs: Spec[]) {
    const all = records(specs);
    const rows = eventRows(all, reckoningContext({ notes: all }), []);
    const key = (value: number | null) => (value === null ? Infinity : value);
    return rows
        .sort(
            (a: any, b: any) =>
                key(a.whenSort) - key(b.whenSort) ||
                a.whenOrder - b.whenOrder ||
                (a.address < b.address ? -1 : 1),
        )
        .map((row: any) => row.address.replace("demo-note-lore-", "").replace(/#.*/, ""));
}

const at = (id: string) => `demo-note-lore-${id}#${id}`;

describe("the order of events within a year", () => {
    it("lists an event after the one it follows", () => {
        expect(
            listed([
                { id: "enthroned", year: 712, follows: [at("abdication")] },
                { id: "abdication", year: 712, follows: [at("peace")] },
                { id: "peace", year: 712 },
            ]),
        ).toEqual(["peace", "abdication", "enthroned"]);
    });

    it("orders the events no link orders by address", () => {
        expect(
            listed([
                { id: "peace", year: 712 },
                { id: "battle", year: 712 },
                { id: "abdication", year: 712, follows: [at("peace")] },
            ]),
        ).toEqual(["battle", "peace", "abdication"]);
    });

    it("keeps the years in date order whatever the links say", () => {
        expect(
            listed([
                { id: "later", year: 713 },
                { id: "earlier", year: 711, follows: [at("later")] },
            ]),
        ).toEqual(["earlier", "later"]);
    });

    it("ignores a link to an event outside the group or the corpus", () => {
        expect(
            listed([
                { id: "b", year: 712, follows: [at("a"), "demo-note-lore-absent#absent"] },
                { id: "a", year: 713 },
            ]),
        ).toEqual(["b", "a"]);
    });

    it("lists the members of a cycle by address", () => {
        expect(
            listed([
                { id: "x", year: 5, follows: [at("y")] },
                { id: "y", year: 5, follows: [at("z")] },
                { id: "z", year: 5, follows: [at("x")] },
            ]),
        ).toEqual(["x", "y", "z"]);
    });

    it("places a follower of a cycle member after it whatever its address", () => {
        expect(
            listed([
                { id: "c", year: 5, follows: [at("d")] },
                { id: "d", year: 5, follows: [at("c")] },
                { id: "a", year: 5, follows: [at("c")] },
            ]),
        ).toEqual(["c", "a", "d"]);
    });

    it("resolves a link naming only a note that holds one event", () => {
        expect(
            listed([
                { id: "abdication", year: 712, follows: ["demo-note-lore-peace"] },
                { id: "peace", year: 712 },
            ]),
        ).toEqual(["peace", "abdication"]);
    });

    it("gives the same order on every run", () => {
        const specs: Spec[] = [
            { id: "z", year: 5 },
            { id: "y", year: 5, follows: [at("z")] },
            { id: "x", year: 5, follows: [at("z")] },
        ];
        expect(listed(specs)).toEqual(["z", "x", "y"]);
        expect(listed([...specs].reverse())).toEqual(["z", "x", "y"]);
    });

    it("leaves undated events in address order", () => {
        expect(
            listed([
                { id: "b", year: null, follows: [at("a")] },
                { id: "a", year: null },
            ]),
        ).toEqual(["a", "b"]);
    });
});

describe("chronology order", () => {
    function chronology(specs: Spec[]) {
        const all = records(specs);
        return eventRows(all, reckoningContext({ notes: all }), [])
            .sort((a: any, b: any) => a.chronologyOrder - b.chronologyOrder)
            .map((row: any) => row.address.replace("demo-note-lore-", "").replace(/#.*/, ""));
    }

    it("places undated chains between their dated anchors", () => {
        const specs = [
            { id: "later", year: 20, follows: [at("second")] },
            { id: "second", year: null, follows: [at("first")] },
            { id: "first", year: null, follows: [at("early")] },
            { id: "early", year: 10 },
        ];
        expect(chronology(specs)).toEqual(["early", "first", "second", "later"]);
        expect(chronology([...specs].reverse())).toEqual(["early", "first", "second", "later"]);
    });

    it("keeps dated order through contradictory links and ignores missing links", () => {
        expect(
            chronology([
                { id: "early", year: 10, follows: [at("late")] },
                { id: "late", year: 20 },
                { id: "unknown", year: null, follows: [at("missing")] },
            ]),
        ).toEqual(["early", "late", "unknown"]);
    });

    it("keeps undated anchors when another dated link contradicts date order", () => {
        expect(
            chronology([
                { id: "x", year: 700, follows: [at("y")] },
                { id: "a", year: 701 },
                { id: "u", year: null, follows: [at("a")] },
                { id: "b", year: 703, follows: [at("u")] },
                { id: "y", year: 710 },
            ]),
        ).toEqual(["x", "a", "u", "b", "y"]);
    });

    it("places an undated event after every predecessor and before its dated successor", () => {
        expect(
            chronology([
                { id: "start", year: 10 },
                { id: "middle", year: 15 },
                { id: "unknown", year: null, follows: [at("start"), at("middle")] },
                { id: "end", year: 20, follows: [at("unknown")] },
            ]),
        ).toEqual(["start", "middle", "unknown", "end"]);
    });

    it("respects an undated chain between dated events in the same year", () => {
        expect(
            chronology([
                { id: "a", year: 10, follows: [at("u")] },
                { id: "u", year: null, follows: [at("z")] },
                { id: "z", year: 10 },
            ]),
        ).toEqual(["z", "u", "a"]);
    });

    it("matches note and native-system forms without conflating event anchors", () => {
        const all = records([
            { id: "unknown", year: null, follows: ["demo-note-affiliation-crown#founding"] },
            { id: "later", year: 20 },
        ]);
        const crown = records([
            { id: "founding", year: 10 },
            { id: "other", year: 30 },
        ]);
        const affiliation = {
            ...crown[0],
            type: "affiliation",
            address: { canonical: "demo-sohl-affiliation-crown" },
            data: { events: [crown[0].data.events[0], crown[1].data.events[0]] },
            resolvedDates: {
                events: [crown[0].resolvedDates.events[0], crown[1].resolvedDates.events[0]],
            },
        };
        const another = {
            ...records([{ id: "founding", year: 5 }])[0],
            type: "affiliation",
            address: { canonical: "demo-sohl-affiliation-guild" },
        };
        const input = [...all, affiliation, another];
        const ordered = eventRows(input, reckoningContext({ notes: input }), [])
            .sort((a: any, b: any) => a.chronologyOrder - b.chronologyOrder)
            .map((row: any) => row.address);
        expect(ordered.indexOf("demo-sohl-affiliation-guild#founding")).toBeLessThan(
            ordered.indexOf("demo-sohl-affiliation-crown#founding"),
        );
        expect(ordered.indexOf("demo-sohl-affiliation-crown#founding")).toBeLessThan(
            ordered.indexOf("demo-note-lore-unknown#unknown"),
        );
        expect(ordered.indexOf("demo-note-lore-unknown#unknown")).toBeLessThan(
            ordered.indexOf("demo-note-lore-later#later"),
        );
    });

    it("orders a long dated chain without recursive traversal", () => {
        const specs: Spec[] = Array.from({ length: 12_000 }, (_, year) => ({
            id: `event${year}`,
            year: year + 1,
        }));
        specs.push({ id: "undated", year: null, follows: [at("event11999")] });
        const ordered = chronology(specs);
        expect(ordered).toHaveLength(specs.length);
        expect(ordered[0]).toBe("event0");
        expect(ordered.at(-2)).toBe("event11999");
        expect(ordered.at(-1)).toBe("undated");
    });

    it("keeps dated order when an undated chain contradicts it", () => {
        const result = chronology([
            { id: "early", year: 10, follows: [at("unknown")] },
            { id: "late", year: 20 },
            { id: "unknown", year: null, follows: [at("late")] },
        ]);
        expect(result.indexOf("early")).toBeLessThan(result.indexOf("late"));
        expect(result).toHaveLength(3);
        expect(new Set(result).size).toBe(3);
    });

    it("drops cyclic links but retains links out of the cycle", () => {
        expect(
            chronology([
                { id: "b", year: null, follows: [at("a")] },
                { id: "a", year: null, follows: [at("b")] },
                { id: "c", year: null, follows: [at("b")] },
            ]),
        ).toEqual(["a", "b", "c"]);
    });
});
