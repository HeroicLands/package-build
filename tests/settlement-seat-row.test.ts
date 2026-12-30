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
import { checkSettlementTables, settlementMarkdown } from "../engine/settlement-tables.mjs";
import { indexRecordsFor, serializeContentIndex } from "../engine/content-index.mjs";
import { isNoteRecord } from "../engine/index-records.mjs";
import { lintNote } from "../engine/frontmatter-lint.mjs";
import { seatRowOf } from "../engine/settlement-seat.mjs";
import { isAddressTuple, parseAddress } from "../engine/address.mjs";
import { projectPopulationRecord } from "../engine/population-values.mjs";
import { SETTLEMENT_RULES } from "../engine/settlement-rules.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";

const row = (settlement: string, population: number, extra: Record<string, unknown> = {}) => ({
    settlement,
    polity: "The Council",
    location: "place-vale",
    type: "village",
    fortification: null,
    stronghold: null,
    holder: "The Council",
    population: { actual: population },
    market: "local",
    notes: "A settlement.",
    lat: null,
    long: null,
    shortcode: settlement.toLowerCase().replace(/\W+/g, ""),
    tributeTo: null,
    ...extra,
});

function subjects() {
    return [
        { type: "place", subType: "region", shortcode: "vale", name: { full: "The Vale" } },
        {
            type: "affiliation",
            subType: "polity",
            shortcode: "crown",
            name: { full: "The Crown" },
            data: {
                population: { actual: 10 },
                territorial_population: { actual: 1000 },
                seat: "keep",
                settlements: [row("East Farm", 100), row("Keep", 200)],
            },
        },
        {
            type: "affiliation",
            subType: "polity",
            shortcode: "council",
            name: { full: "The Council" },
            data: {
                parents: ["affiliation-crown"],
                territorial_population: { actual: 700 },
                seat: "hall",
                settlements: [row("Hall", 400), row("West Farm", 300)],
            },
        },
    ] as any[];
}

function fixture(change: (notes: any[]) => void = () => {}, mode = "complete") {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "seat-row-"));
    const notes = subjects();
    change(notes);
    for (const fm of notes)
        fs.writeFileSync(
            path.join(root, `${fm.shortcode}.md`),
            `---\n${YAML.stringify(fm)}---\nA described note.\n`,
        );
    const index = buildLinkIndex(root, { skipDirectories: [] });
    const findings: any[] = index.notes.flatMap((note: any) =>
        checkSettlementTables(note, { index, settlementPopulation: { mode } as any }),
    );
    return {
        root,
        findings,
        records: () => indexRecordsFor({ contentBase: root, skipDirectories: [] }),
        dispose: () => fs.rmSync(root, { recursive: true, force: true }),
    };
}

function checked(
    change: (notes: any[]) => void,
    check: (f: ReturnType<typeof fixture>) => void,
    mode = "complete",
) {
    const f = fixture(change, mode);
    try {
        check(f);
    } finally {
        f.dispose();
    }
}

const polityNote = (data: Record<string, unknown>) => {
    const fm = { type: "affiliation", subType: "polity", shortcode: "crown", data };
    return { file: "/tree/crown.md", raw: `---\n${YAML.stringify(fm)}---\n`, fm };
};
const lintIndex = (hits: string[]) => ({
    contentPackage: "world",
    notes: [],
    types: new Set(Object.keys(NOTE_VOCABULARY)),
    packages: new Set(["world"]),
    addressHit: (address: string) => (hits.includes(address) ? {} : null),
});
const lint = (data: Record<string, unknown>, hits: string[] = []) =>
    lintNote(polityNote(data), {
        schemas: NOTE_SCHEMAS as any,
        vocabulary: NOTE_VOCABULARY,
        addressContext: { package: "world" },
        index: lintIndex(hits),
    } as any);
const unresolvedSeat = (findings: any[]) =>
    findings.filter(
        (f) => f.rule === "frontmatter.address-unresolved" && f.message.includes("data.seat"),
    );

describe("a polity seat that is a settlement row", () => {
    it("registers the seat tribute rule", () =>
        expect(SETTLEMENT_RULES.map((r: any) => r.code)).toContain("settlement.seat-tribute"));

    it("passes with a bare row shortcode", () =>
        checked(
            () => {},
            (f) => expect(f.findings).toEqual([]),
        ));

    it("is found in the polity's own list before any note", () => {
        const fm = subjects()[1];
        expect(seatRowOf(fm, undefined)?.settlement).toBe("Keep");
        expect(seatRowOf({ ...fm, data: { ...fm.data, seat: "place-keep" } }, undefined)).toBe(
            fm.data.settlements[1],
        );
        expect(
            seatRowOf({ ...fm, data: { ...fm.data, seat: "place-capital" } }, undefined),
        ).toBeUndefined();
        expect(seatRowOf({ ...fm, data: { ...fm.data, seat: null } }, undefined)).toBeUndefined();
        expect(
            seatRowOf({ ...fm, data: { ...fm.data, seat: "elsewhere" } }, undefined),
        ).toBeUndefined();
    });

    it("lints without an unresolved-address finding", () =>
        expect(
            unresolvedSeat(
                lint({
                    territorial_population: { actual: 300 },
                    seat: "keep",
                    settlements: [row("Keep", 300)],
                }),
            ),
        ).toEqual([]));

    it("still accepts a seat that is an existing note", () =>
        expect(
            unresolvedSeat(
                lint(
                    {
                        territorial_population: { actual: 300 },
                        seat: "capital",
                        settlements: [row("Keep", 300)],
                    },
                    ["world-note-place-capital"],
                ),
            ),
        ).toEqual([]));

    it("rejects a seat that names neither a row nor a note", () =>
        expect(
            unresolvedSeat(
                lint({
                    territorial_population: { actual: 300 },
                    seat: "nowhere",
                    settlements: [row("Keep", 300)],
                }),
            ),
        ).toHaveLength(1));

    it("requires explicit null for a migrated seat with no recorded target", () =>
        checked(
            (n) => {
                delete n[1].data.settlements[1].tributeTo;
            },
            (f) =>
                expect(f.findings.filter((x) => x.rule === "settlement.seat-tribute")).toHaveLength(
                    1,
                ),
        ));

    it("rejects a row that is a seat and pays tribute", () =>
        checked(
            (n) => {
                n[1].data.settlements.push(row("Outpost", 0, { population: { actual: null } }));
                n[1].data.settlements[1].tributeTo = "outpost";
            },
            (f) => {
                const found = f.findings.filter((x) => x.rule === "settlement.seat-tribute");
                expect(found).toHaveLength(1);
                expect(found[0].message).toContain("keep");
            },
        ));

    it("allows a tributary row that is not the seat", () =>
        checked(
            (n) => {
                n[1].data.settlements[0].tributeTo = "keep";
            },
            (f) => expect(f.findings.map((x) => x.rule)).not.toContain("settlement.seat-tribute"),
        ));

    it("counts the seat row once in the accounted total", () =>
        checked(
            (n) => {
                // 100 + 200 + 700 equals the stated 1000; a second count of the
                // 200-person seat would exceed the allowed five percent.
                n[1].data.territorial_population = { actual: 1000 };
            },
            (f) =>
                expect(f.findings.map((x) => x.rule)).not.toContain(
                    "settlement.complete-population",
                ),
        ));

    it("reads the seat row's population for the urban share", () =>
        checked(
            (n) => {
                n[1].data.settlements[1].type = "city";
                n[1].data.settlements[1].population = { actual: 400 };
                n[1].data.territorial_population = { actual: 1000 };
            },
            (f) => {
                const crown = f.findings.filter(
                    (x) => x.rule === "settlement.urban-share" && x.message.includes("The Crown"),
                );
                expect(crown).toHaveLength(1);
                expect(crown[0].message).toContain("400");
            },
            "ceiling",
        ));

    it("passes the urban share when the seat row is a village", () =>
        checked(
            () => {},
            (f) => expect(f.findings.map((x) => x.rule)).not.toContain("settlement.urban-share"),
            "ceiling",
        ));

    it("still asks for a territorial total of a polity with a row seat", () =>
        checked(
            (n) => {
                delete n[2].data.territorial_population;
            },
            (f) =>
                expect(f.findings.map((x) => x.rule)).toContain("settlement.territorial-required"),
        ));

    it("lists a subordinate polity's seat row once beneath its superior", () =>
        checked(
            () => {},
            (f) => {
                const records = f.records();
                const crown = records.find((r: any) => isNoteRecord(r) && r.shortcode === "crown");
                const direct = settlementMarkdown(crown, records);
                expect(direct.match(/Hall/g)).toHaveLength(1);
                expect(direct).toContain("East Farm");
                const below = settlementMarkdown(crown, records, { recursive: true });
                expect(below).toContain("West Farm");
                expect(below).not.toContain("Hall");
            },
        ));
});

describe("the published seat", () => {
    it("adds seatRow to a polity whose seat is a row, and leaves a note seat alone", () =>
        checked(
            (n) => {
                n[2].data.seat = "place-hall";
                n[2].data.settlements = [row("West Farm", 700)];
                n.push({
                    type: "place",
                    subType: "settlement",
                    shortcode: "hall",
                    name: { full: "Hall" },
                    data: {
                        parents: ["place-vale"],
                        government: "affiliation-council",
                        type: "village",
                        population: { actual: 0 },
                        market: "local",
                        notes: "A hall.",
                    },
                });
            },
            (f) => {
                const records = f.records().filter(isNoteRecord) as any[];
                const crown = records.find((r) => r.shortcode === "crown");
                const council = records.find((r) => r.shortcode === "council");
                expect(crown.seatRow).toBe("keep");
                expect(crown.data.seat).toBeTruthy();
                expect(council.seatRow).toBeUndefined();
                const lines = serializeContentIndex(f.records()).trim().split("\n");
                const published = lines.map((l) => JSON.parse(l));
                const out = published.find((r) => r.shortcode === "crown" && r.data?.settlements);
                expect(out.seatRow).toBe("keep");
                expect(out.data.seat).toEqual({
                    address: expect.stringContaining("keep"),
                    anchor: null,
                    anchorKind: null,
                });
                expect(
                    published.find((r) => r.shortcode === "council" && r.data?.settlements).seatRow,
                ).toBeUndefined();
            },
        ));
});

describe("the seat row in public output", () => {
    const polity = (seat: unknown) => ({
        type: "affiliation",
        subType: "polity",
        shortcode: "crown",
        package: "world",
        seatRow: "keep",
        data: { seat, settlements: [row("Keep", 300)] },
    });

    it("keeps seatRow for a public seat and for a Game Master", () => {
        expect(projectPopulationRecord(polity("keep"), "public").seatRow).toBe("keep");
        const secret = polity({ ref: "keep", secret: true });
        expect(projectPopulationRecord(secret, "all").seatRow).toBe("keep");
    });

    it("withholds seatRow and the seat when the seat is secret in public output", () => {
        const projected = projectPopulationRecord(polity({ ref: "keep", secret: true }), "public");
        expect(projected).not.toHaveProperty("seatRow");
        expect(projected.data).not.toHaveProperty("seat");
    });

    it("does not publish a secret seat's row in the serialized index", () =>
        checked(
            (n) => {
                n[1].data.seat = { ref: "keep", secret: true };
            },
            (f) => {
                const text = serializeContentIndex(f.records());
                const crown = text
                    .trim()
                    .split("\n")
                    .map((line) => JSON.parse(line))
                    .find((r) => r.shortcode === "crown" && r.data?.settlements);
                expect(crown).not.toHaveProperty("seatRow");
                expect(crown.data).not.toHaveProperty("seat");
            },
        ));
});

describe("a seat written as a raw string", () => {
    const fm = () => ({ ...subjects()[1], package: "world" });
    const withSeat = (seat: unknown) => ({ ...fm(), data: { ...fm().data, seat } });
    const vocabulary = {
        package: "world",
        system: "note",
        type: "place",
        types: new Set(["place", "lore"]),
        packages: new Set(["world", "other"]),
    };
    const parsed = (written: string) => {
        const tuple = parseAddress(written, vocabulary, { declared: true });
        expect(isAddressTuple(tuple)).toBe(true);
        return tuple;
    };

    it("finds the row for a bare shortcode and a local place Address", () => {
        expect(seatRowOf(withSeat("keep"), "world")?.shortcode).toBe("keep");
        expect(seatRowOf(withSeat("place-keep"), "world")?.shortcode).toBe("keep");
        expect(seatRowOf(withSeat("world-note-place-keep"), "world")?.shortcode).toBe("keep");
    });

    it.each([
        ["another package", "other-note-place-keep"],
        ["another type", "world-note-lore-keep"],
        ["another system", "world-sohl-place-keep"],
    ])("treats %s alike as a string and as the tuple it parses to", (_, written) => {
        const tuple = parsed(written);
        expect(seatRowOf(withSeat(written), "world")).toBeUndefined();
        expect(seatRowOf(withSeat(tuple), "world")).toBeUndefined();
    });

    it("gives a parsed local place note and its string the same answer", () => {
        const tuple = parsed("world-note-place-keep");
        expect(seatRowOf(withSeat(tuple), "world")?.shortcode).toBe("keep");
        expect(seatRowOf(withSeat("world-note-place-keep"), "world")?.shortcode).toBe("keep");
    });

    it.each(["", "world-note-place-", "world-note-place-keep-extra", "Place-Keep", "a/b/keep"])(
        "refuses the malformed seat %j",
        (written) => {
            expect(seatRowOf(withSeat(written), "world")).toBeUndefined();
        },
    );
});
