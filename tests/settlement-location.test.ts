/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import YAML from "yaml";
import { buildLinkIndex } from "../engine/content-links.mjs";
import { checkSettlementTables, assertSettlementRecords } from "../engine/settlement-tables.mjs";
import {
    SETTLEMENT_LOCATION_KEYS_UNMIGRATED,
    SETTLEMENT_REQUIRED_LOCATION_KEYS,
} from "../engine/settlement-terms.mjs";
import { indexRecordsFor } from "../engine/content-index.mjs";
import { coordinateProblem, writtenNumber } from "../engine/geo-coordinates.mjs";
import { lintFrontmatter } from "../engine/frontmatter-lint.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";

const located = (settlement: string, shortcode: string, extra: object = {}) => ({
    settlement,
    polity: "The Council",
    location: "place-vale",
    type: "homestead",
    fortification: null,
    stronghold: null,
    holder: "The Council",
    population: { actual: 100 },
    market: "subsistence",
    notes: "A farm by the road.",
    lat: 10.5,
    long: -20.25,
    shortcode,
    tributeTo: null,
    ...extra,
});
const bare = (settlement: string) => {
    const { lat, long, shortcode, tributeTo, ...rest } = located(settlement, "x");
    return rest;
};

function fixture(rows: any[], extra: any[] = [], polityData: object = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "settlement-location-"));
    const notes: any[] = [
        { type: "place", subType: "region", shortcode: "vale", name: { full: "The Vale" } },
        {
            type: "affiliation",
            subType: "polity",
            shortcode: "council",
            name: { full: "The Council" },
            data: {
                governance: {
                    ranks: [
                        { level: 0, title: "Excluded", description: "Excluded" },
                        { level: 1, title: "Member", description: "Member" },
                    ],
                },
                population: { actual: 10 },
                territorial_population: { actual: 1000 },
                ...polityData,
                settlements: rows,
            },
        },
        ...extra,
    ];
    for (const fm of notes)
        fs.writeFileSync(
            path.join(root, `${fm.shortcode}.md`),
            `---\n${YAML.stringify(fm)}---\nA described subject.\n`,
        );
    const index = buildLinkIndex(root, { skipDirectories: [] });
    const findings: any[] = index.notes.flatMap((note: any) =>
        checkSettlementTables(note, { index, settlementPopulation: { mode: "ceiling" } }),
    );
    let published = "";
    try {
        assertSettlementRecords(indexRecordsFor({ contentBase: root, skipDirectories: [] }), {
            fileOf: (record: any) => path.join(root, `${record.shortcode}.md`),
            config: { packageBuild: { settlementPopulation: { mode: "ceiling" } } },
        });
    } catch (error: any) {
        published = String(error.message);
    }
    const lint = lintFrontmatter(index, {
        schemas: NOTE_SCHEMAS as never,
        vocabulary: NOTE_VOCABULARY,
    }).findings;
    fs.rmSync(root, { recursive: true, force: true });
    return { findings, lint, published };
}
const rule = (findings: any[], code: string) => findings.filter((f) => f.rule === code);

describe("coordinate values", () => {
    it("accepts the documented ranges and five decimals", () => {
        for (const [axis, value] of [
            ["lat", 90],
            ["lat", -90],
            ["lat", 12.12345],
            ["long", 180],
            ["long", -179.99999],
            ["long", 0.00001],
        ] as const)
            expect(coordinateProblem(axis, value)).toBeNull();
    });
    it("treats null and absence as not stated", () => {
        expect(coordinateProblem("lat", null)).toBeNull();
        expect(coordinateProblem("long", undefined)).toBeNull();
    });
    it("refuses text, out-of-range numbers and longitude -180", () => {
        expect(coordinateProblem("lat", "12.5")).toMatch(/number or null/);
        expect(coordinateProblem("lat", 90.00001)).toMatch(/at most 90/);
        expect(coordinateProblem("lat", -90.00001)).toMatch(/at least -90/);
        expect(coordinateProblem("long", -180)).toMatch(/above -180/);
        expect(coordinateProblem("long", 180.00001)).toMatch(/at most 180/);
    });
    it("counts decimals on the written text, ignoring trailing zeros", () => {
        expect(coordinateProblem("lat", 1.000001, "1.000001")).toMatch(/at most 5 decimals/);
        expect(coordinateProblem("lat", 1.5, "1.500000")).toBeNull();
        expect(coordinateProblem("lat", 1.12345, "1.12345")).toBeNull();
    });
    it("falls back to a tolerance of one millionth when no written text is known", () => {
        expect(coordinateProblem("lat", 1.123456)).toMatch(/at most 5 decimals/);
        expect(coordinateProblem("lat", 1.12345)).toBeNull();
        expect(coordinateProblem("lat", -33.86785)).toBeNull();
    });
    it("refuses NaN, infinity, booleans and objects", () => {
        for (const value of [Number.NaN, Infinity, true, { a: 1 }, [1]])
            expect(coordinateProblem("lat", value as never)).toMatch(/number or null/);
    });
    it("reads the written number from a block or flow position", () => {
        const raw = "---\ndata:\n  location:\n    lat: 12.340000 # note\n    long: {a: 1.5}\n---\n";
        expect(writtenNumber(raw, ["data", "location", "lat"])).toBe("12.340000");
        expect(writtenNumber(raw, ["data", "location", "missing"])).toBeUndefined();
    });
});

describe("place location", () => {
    const place = (location: any) => ({
        type: "place",
        subType: "settlement",
        shortcode: "town",
        name: { full: "Town" },
        data: { parents: ["place-vale"], location },
    });
    it("accepts numbers, null and absence", () => {
        for (const location of [{ lat: 45.12345, long: -120.5 }, { lat: null, long: null }, {}]) {
            const { lint } = fixture([bare("A")], [place(location)]);
            expect(rule(lint, "place.location-coordinate")).toEqual([]);
            expect(lint.filter((f) => /location/.test(f.message))).toEqual([]);
        }
    });
    it("refuses strings, range errors and a sixth decimal", () => {
        const { lint } = fixture(
            [bare("A")],
            [
                place({ lat: "45.1", long: -180 }),
                { ...place({ lat: 91, long: 1.123456 }), shortcode: "town2" },
            ],
        );
        expect(rule(lint, "place.location-coordinate")).toHaveLength(4);
    });
    it("refuses an unknown location key", () => {
        const { lint } = fixture([bare("A")], [place({ lat: 1, long: 2, altitude: 3 })]);
        expect(lint.some((f) => f.rule === "data-key.unknown")).toBe(true);
    });
});

describe("settlement row location keys", () => {
    it("keeps unmigrated lists green while the severity is off", () => {
        expect(SETTLEMENT_LOCATION_KEYS_UNMIGRATED).toBe("off");
        const { findings } = fixture([bare("A"), bare("B")]);
        expect(rule(findings, "settlement.row-location-keys")).toEqual([]);
    });
    it("requires every key on every row once any row states one", () => {
        const { findings } = fixture([located("A", "fa"), bare("B")]);
        const hits = rule(findings, "settlement.row-location-keys");
        expect(hits).toHaveLength(1);
        expect(hits[0].severity).toBe("error");
        for (const key of SETTLEMENT_REQUIRED_LOCATION_KEYS) expect(hits[0].message).toContain(key);
    });
    it("accepts an unrecorded recipient on a located non-seat row", () => {
        const { tributeTo, ...row } = located("A", "fa");
        const { findings, lint, published } = fixture([row]);
        expect(rule(findings, "settlement.row-location-keys")).toEqual([]);
        expect(rule(findings, "settlement.tribute-to")).toEqual([]);
        expect(lint.filter((f) => f.severity === "error")).toEqual([]);
        expect(published).toBe("");
    });
    it("requires the remaining keys on a row that states only some", () => {
        const { lat, long, ...rest } = located("A", "fa");
        const { findings } = fixture([rest]);
        expect(rule(findings, "settlement.row-location-keys")[0].message).toContain("lat, long");
    });
    it("accepts null lat and long on migrated rows", () => {
        const { findings } = fixture([located("A", "fa", { lat: null, long: null })]);
        expect(findings.filter((f) => f.severity === "error")).toEqual([]);
    });
    it("refuses text and out-of-range row coordinates", () => {
        const { findings } = fixture([
            located("A", "fa", { lat: "10.5" }),
            located("B", "fb", { long: -180 }),
            located("C", "fc", { lat: 10.123456 }),
        ]);
        expect(rule(findings, "settlement.row-coordinate")).toHaveLength(3);
    });
});

describe("settlement row shortcodes", () => {
    it("refuses a malformed shortcode", () => {
        const { findings } = fixture([located("A", "Fa-1"), located("B", "fb", { shortcode: 5 })]);
        expect(rule(findings, "settlement.row-shortcode")).toHaveLength(2);
    });
    it("refuses a shortcode repeated within a list", () => {
        const { findings } = fixture([located("A", "fa"), located("B", "fa")]);
        expect(rule(findings, "settlement.row-shortcode-duplicate")).toHaveLength(2);
    });
    it("refuses a shortcode repeated in another polity", () => {
        const other = {
            type: "affiliation",
            subType: "polity",
            shortcode: "guild",
            name: { full: "The Guild" },
            data: {
                governance: {
                    ranks: [
                        { level: 0, title: "Excluded", description: "Excluded" },
                        { level: 1, title: "Member", description: "Member" },
                    ],
                },
                population: { actual: 10 },
                territorial_population: { actual: 100 },
                settlements: [located("C", "fa", { polity: "The Guild" })],
            },
        };
        const { findings } = fixture([located("A", "fa")], [other]);
        expect(rule(findings, "settlement.row-shortcode-duplicate")).toHaveLength(2);
    });
    it("refuses a shortcode that a note already uses", () => {
        const { findings } = fixture([located("A", "vale")]);
        expect(rule(findings, "settlement.row-shortcode-duplicate")).toHaveLength(1);
    });
});

describe("settlement tribute links", () => {
    const hold = {
        type: "place",
        subType: "site",
        shortcode: "hold",
        name: { full: "The Hold" },
        data: { parents: ["place-vale"] },
    };
    const castle = {
        type: "place",
        subType: "settlement",
        shortcode: "keep",
        name: { full: "The Keep" },
        data: {
            parents: ["place-vale"],
            government: "affiliation-council",
            type: "village",
            population: { actual: 5 },
            market: "local",
            notes: "A keep.",
        },
    };
    it("accepts a null target, a row of the list and a settlement note", () => {
        const { findings } = fixture(
            [
                located("A", "fa"),
                located("B", "fb", { tributeTo: "fa" }),
                located("C", "fc", { tributeTo: "keep" }),
            ],
            [castle],
        );
        expect(rule(findings, "settlement.tribute-to")).toEqual([]);
        expect(rule(findings, "settlement.tribute-cycle")).toEqual([]);
    });
    it("accepts a site named by the row's polity seat", () => {
        for (const seat of ["hold", "place-hold", { ref: "place-hold", secret: true }]) {
            const { findings, published } = fixture(
                [located("A", "fa", { tributeTo: "hold" })],
                [hold],
                { seat },
            );
            expect(rule(findings, "settlement.tribute-to")).toEqual([]);
            expect(published).toBe("");
        }
    });
    it("uses the row's polity rather than the containing list's seat", () => {
        const other = {
            type: "affiliation",
            subType: "polity",
            shortcode: "guild",
            name: { full: "The Guild" },
            data: {
                governance: {
                    ranks: [
                        { level: 0, title: "Excluded", description: "Excluded" },
                        { level: 1, title: "Member", description: "Member" },
                    ],
                },
                seat: "hold",
                population: { actual: 10 },
            },
        };
        for (const polity of ["The Guild", "affiliation-guild"]) {
            const { findings } = fixture(
                [located("A", "fa", { polity, tributeTo: "hold" })],
                [hold, other],
                { seat: "vale" },
            );
            expect(rule(findings, "settlement.tribute-to")).toEqual([]);
        }
        const { findings } = fixture(
            [located("A", "fa", { polity: "affiliation-guild", tributeTo: "hold" })],
            [hold, { ...other, data: { ...other.data, seat: "vale" } }],
            { seat: "hold" },
        );
        expect(rule(findings, "settlement.tribute-to").map((finding) => finding.severity)).toEqual([
            "warning",
        ]);
    });
    it("warns for an unrelated site or an unresolved polity", () => {
        for (const [polity, seat] of [
            ["The Council", "vale"],
            ["Unknown Council", "hold"],
        ]) {
            const { findings } = fixture(
                [located("A", "fa", { polity, tributeTo: "hold" })],
                [hold],
                { seat },
            );
            expect(
                rule(findings, "settlement.tribute-to").map((finding) => finding.severity),
            ).toEqual(["warning"]);
        }
    });
    it("warns for a non-site or missing destination even when it is the polity seat", () => {
        for (const target of ["vale", "nowhere"]) {
            const { findings } = fixture([located("A", "fa", { tributeTo: target })], [], {
                seat: target,
            });
            expect(
                rule(findings, "settlement.tribute-to").map((finding) => finding.severity),
            ).toEqual(["warning"]);
        }
    });
    it("warns when the row's polity name is ambiguous", () => {
        const { findings } = fixture(
            [located("A", "fa", { tributeTo: "hold" })],
            [
                hold,
                {
                    type: "affiliation",
                    subType: "polity",
                    shortcode: "guild",
                    name: { full: "The Council" },
                    data: {
                        governance: {
                            ranks: [
                                { level: 0, title: "Excluded", description: "Excluded" },
                                { level: 1, title: "Member", description: "Member" },
                            ],
                        },
                        seat: "hold",
                        population: { actual: 10 },
                    },
                },
            ],
            { seat: "hold" },
        );
        expect(rule(findings, "settlement.tribute-to").map((finding) => finding.severity)).toEqual([
            "warning",
        ]);
    });
    it("refuses a target that is no row of the list and no settlement note", () => {
        const { findings } = fixture([
            located("A", "fa", { tributeTo: "nowhere" }),
            located("B", "fb", { tributeTo: "vale" }),
            located("C", "fc", { tributeTo: 7 }),
        ]);
        expect(rule(findings, "settlement.tribute-to").map((finding) => finding.severity)).toEqual([
            "warning",
            "warning",
            "error",
        ]);
    });
    it("refuses a row in another polity's list", () => {
        const other = {
            type: "affiliation",
            subType: "polity",
            shortcode: "guild",
            name: { full: "The Guild" },
            data: {
                governance: {
                    ranks: [
                        { level: 0, title: "Excluded", description: "Excluded" },
                        { level: 1, title: "Member", description: "Member" },
                    ],
                },
                population: { actual: 10 },
                territorial_population: { actual: 100 },
                settlements: [located("C", "fc", { polity: "The Guild" })],
            },
        };
        const { findings } = fixture([located("A", "fa", { tributeTo: "fc" })], [other]);
        expect(rule(findings, "settlement.tribute-to")).toHaveLength(1);
    });
    it("refuses a row that names itself", () => {
        const { findings } = fixture([located("A", "fa", { tributeTo: "fa" })]);
        expect(rule(findings, "settlement.tribute-cycle")).toHaveLength(1);
    });
    it("refuses a cycle and reports each row on it", () => {
        const { findings } = fixture([
            located("A", "fa", { tributeTo: "fb" }),
            located("B", "fb", { tributeTo: "fc" }),
            located("C", "fc", { tributeTo: "fa" }),
            located("D", "fd", { tributeTo: "fa" }),
        ]);
        expect(rule(findings, "settlement.tribute-cycle")).toHaveLength(3);
    });
});

describe("existing duplicate check", () => {
    it("still reports a row that duplicates a note", () => {
        const dup = {
            type: "place",
            subType: "settlement",
            shortcode: "farm",
            name: { full: "East Farm" },
            data: {
                parents: ["place-vale"],
                government: "affiliation-council",
                type: "village",
                population: { actual: 5 },
                market: "local",
                notes: "A farm.",
            },
        };
        const { findings } = fixture([bare("East Farm")], [dup]);
        expect(rule(findings, "settlement.duplicate-entry").length).toBeGreaterThan(0);
    });
});

describe("publication", () => {
    const town = (location: any) => ({
        type: "place",
        subType: "settlement",
        shortcode: "town",
        name: { full: "Town" },
        data: {
            parents: ["place-vale"],
            government: "affiliation-council",
            type: "village",
            population: { actual: 5 },
            market: "local",
            notes: "A town.",
            location,
        },
    });
    it("refuses a place latitude out of range", () => {
        const { published } = fixture([bare("A")], [town({ lat: 91, long: 0 })]);
        expect(published).toContain("place.location-coordinate");
    });
    it("refuses a place coordinate with a sixth decimal or text", () => {
        expect(fixture([bare("A")], [town({ lat: 1.123456 })]).published).toContain(
            "place.location-coordinate",
        );
        expect(fixture([bare("A")], [town({ long: "5" })]).published).toContain(
            "place.location-coordinate",
        );
    });
    it("accepts place coordinates in range and null", () => {
        expect(fixture([bare("A")], [town({ lat: 90, long: null })]).published).toBe("");
    });
    it("refuses a row coordinate that is a boolean", () => {
        const { published } = fixture([located("A", "fa", { lat: true })]);
        expect(published).toContain("settlement.row-coordinate");
    });
    it("refuses a row coordinate out of range and a missing key in a migrated list", () => {
        expect(fixture([located("A", "fa", { long: 181 })]).published).toContain(
            "settlement.row-coordinate",
        );
        expect(fixture([located("A", "fa"), bare("B")]).published).toContain(
            "settlement.row-location-keys",
        );
    });
    it("accepts unmigrated rows", () => {
        expect(fixture([bare("A")]).published).toBe("");
    });
});
