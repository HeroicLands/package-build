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
import { checkSettlementTables } from "../engine/settlement-tables.mjs";
import {
    ACCOUNTED_SHARE_MAX,
    ACCOUNTED_SHARE_MIN,
    INDEX_CUTOFF,
    SETTLEMENT_ROW_FIELDS,
} from "../engine/settlement-terms.mjs";
import { lintFrontmatter, lintNote } from "../engine/frontmatter-lint.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";
import { ENGINE_NOTE_SCHEMAS } from "../engine/note-schemas.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";

const row = (settlement: string, extra: object = {}) => ({
    settlement,
    polity: "The Council",
    location: "place-vale",
    type: "village",
    fortification: null,
    stronghold: null,
    holder: "The Council",
    population: { actual: 100 },
    market: "subsistence",
    notes: "A farm by the road.",
    ...extra,
});

function fixture(
    polityData: object,
    extra: any[] = [],
    populationMode: "ceiling" | "complete" = "ceiling",
) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "settlement-estates-"));
    const notes: any[] = [
        { type: "place", subType: "region", shortcode: "vale", name: { full: "The Vale" } },
        {
            type: "affiliation",
            subType: "polity",
            shortcode: "council",
            name: { full: "The Council" },
            data: { population: { actual: 10 }, ...polityData },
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
        checkSettlementTables(note, { index, settlementPopulation: { mode: populationMode } }),
    );
    const lint = lintFrontmatter(index, {
        schemas: ENGINE_NOTE_SCHEMAS as never,
        vocabulary: NOTE_VOCABULARY,
    }).findings;
    fs.rmSync(root, { recursive: true, force: true });
    return { findings, lint };
}
const rule = (findings: any[], code: string) => findings.filter((f) => f.rule === code);
const polity = (extra: object) => ({
    territorial_population: { actual: 1000 },
    ...extra,
});
const noted = (population: number, data: object = {}) => ({
    type: "place",
    subType: "settlement",
    shortcode: "mill",
    name: { full: "Mill" },
    data: {
        parents: ["place-vale"],
        government: "affiliation-council",
        type: "village",
        population: { actual: population },
        market: "local",
        notes: "A mill.",
        ...data,
    },
});

describe("row estates, ruralPop and district", () => {
    it("declares the three optional row fields", () => {
        for (const name of ["estates", "ruralPop", "district"]) {
            const field = SETTLEMENT_ROW_FIELDS.find((f) => f.name === name);
            expect(field?.required).toBeUndefined();
        }
    });
    it("accepts rows without them and rows that state them", () => {
        const { findings, lint } = fixture(
            polity({
                settlements: [
                    row("A"),
                    row("B", { estates: 0, ruralPop: 12.5, district: "hundred of Ash" }),
                ],
            }),
        );
        expect(findings.filter((f) => f.severity === "error")).toEqual([]);
        expect(lint.filter((f) => f.rule === "data-key.unknown")).toEqual([]);
    });
    it("refuses an estates count that is negative, fractional or text", () => {
        const { findings } = fixture(
            polity({
                settlements: [
                    row("A", { estates: -1 }),
                    row("B", { estates: 1.5 }),
                    row("C", { estates: "3" }),
                ],
            }),
        );
        expect(rule(findings, "settlement.estates")).toHaveLength(3);
    });
    it("refuses a rural population that is negative or text", () => {
        const { findings } = fixture(
            polity({ settlements: [row("A", { ruralPop: -5 }), row("B", { ruralPop: "40" })] }),
        );
        expect(rule(findings, "settlement.rural-pop")).toHaveLength(2);
    });
    it("refuses an empty or non-text district", () => {
        const { findings } = fixture(
            polity({ settlements: [row("A", { district: "  " }), row("B", { district: 4 })] }),
        );
        expect(rule(findings, "settlement.district")).toHaveLength(2);
    });
    it("refuses landQuality and tradeIndex as unknown row keys", () => {
        const { findings } = fixture(
            polity({ settlements: [row("A", { landQuality: 1 }), row("B", { tradeIndex: 1 })] }),
        );
        expect(rule(findings, "settlement.row-keys")).toHaveLength(2);
    });
});

describe("settlement notes carrying estates and ruralPop", () => {
    it("accepts valid values", () => {
        const { findings, lint } = fixture(polity({ settlements: [] }), [
            noted(100, { estates: 4, ruralPop: 300 }),
        ]);
        expect(findings.filter((f) => f.severity === "error")).toEqual([]);
        expect(lint.filter((f) => f.rule === "data-key.unknown")).toEqual([]);
    });
    it("refuses invalid values", () => {
        const { findings } = fixture(polity({ settlements: [] }), [
            noted(100, { estates: 2.5, ruralPop: -1 }),
        ]);
        expect(rule(findings, "settlement.estates")).toHaveLength(1);
        expect(rule(findings, "settlement.rural-pop")).toHaveLength(1);
    });
});

describe("polity mode and designation", () => {
    const term = (name: string) => ({ name, language: "jurt", definition: "A mountain polity." });
    const culture = (glossary: object[]) => ({
        type: "lore",
        subType: "culture",
        shortcode: "jenchai",
        name: { full: "Jenchai" },
        data: { lang: "en", glossary },
    });
    it("accepts full and index", () => {
        for (const settlementMode of ["full", "index"]) {
            const { findings, lint } = fixture(polity({ settlementMode }));
            expect(rule(findings, "settlement.mode")).toEqual([]);
            expect(lint.filter((f) => f.rule === "data-key.unknown")).toEqual([]);
        }
    });
    it("declares both keys in the polity vocabulary", () => {
        const names = NOTE_VOCABULARY.affiliation.data.map((field: any) => field.name);
        expect(names).toContain("settlementMode");
        expect(names).toContain("designation");
        expect(names).not.toContain("unit");
    });
    it("accepts a polity with neither", () => {
        const { findings } = fixture(polity({ settlements: [row("A")] }));
        expect(rule(findings, "settlement.mode")).toEqual([]);
        expect(rule(findings, "settlement.designation")).toEqual([]);
    });
    it("refuses any other mode as an error", () => {
        const { findings } = fixture(polity({ settlementMode: "complete" }));
        const hits = rule(findings, "settlement.mode");
        expect(hits).toHaveLength(1);
        expect(hits[0].severity).toBe("error");
    });
    it("accepts a designation that is a headword in the polity's glossary", () => {
        const { findings, lint } = fixture(
            polity({ designation: "chai", glossary: [term("chai")] }),
        );
        expect(rule(findings, "settlement.designation")).toEqual([]);
        expect(rule(findings, "settlement.designation-unresolved")).toEqual([]);
        expect(lint.filter((f) => f.rule === "data-key.unknown")).toEqual([]);
    });
    it("accepts a designation that is a headword in the culture's glossary", () => {
        const { findings } = fixture(polity({ designation: "chai", culture: "lore-jenchai" }), [
            culture([term("chai")]),
        ]);
        expect(rule(findings, "settlement.designation")).toEqual([]);
        expect(rule(findings, "settlement.designation-unresolved")).toEqual([]);
    });
    it("warns when a designation is a headword in neither glossary", () => {
        const alone = rule(
            fixture(polity({ designation: "chai", glossary: [term("other")] })).findings,
            "settlement.designation-unresolved",
        );
        expect(alone).toHaveLength(1);
        expect(alone[0].severity).toBe("warning");
        expect(alone[0].message).toContain("glossary");
        const withCulture = rule(
            fixture(polity({ designation: "chai", culture: "lore-jenchai" }), [
                culture([term("other")]),
            ]).findings,
            "settlement.designation-unresolved",
        );
        expect(withCulture).toHaveLength(1);
        expect(withCulture[0].message).toContain("culture's glossary");
    });
    it("does not repeat an unresolved culture reference", () => {
        const { findings } = fixture(polity({ designation: "chai", culture: "lore-missing" }));
        expect(rule(findings, "settlement.designation-unresolved")).toEqual([]);
    });
    it("refuses an empty or non-text designation", () => {
        const blank = rule(fixture(polity({ designation: "" })).findings, "settlement.designation");
        expect(blank).toHaveLength(1);
        expect(blank[0].severity).toBe("error");
        expect(
            rule(fixture(polity({ designation: 3 })).findings, "settlement.designation"),
        ).toHaveLength(1);
    });
    it("reports the old unit field as unknown and points to designation", () => {
        const raw = [
            "---",
            "shortcode: council",
            'name: { full: "The Council" }',
            "type: affiliation",
            "subType: polity",
            "data:",
            "    unit: shire",
            "---",
            "",
            "The Council rules the vale.",
            "",
        ].join("\n");
        const fm = YAML.parse(raw.split("---\n")[1]);
        const hits = (
            lintNote({ file: "council.md", raw, type: "affiliation", fm }, {
                schemas: NOTE_SCHEMAS,
                vocabulary: NOTE_VOCABULARY,
            } as any) as Array<{ rule?: string; severity?: string; message: string }>
        ).filter((f) => f.rule === "frontmatter.data-key");
        expect(hits).toHaveLength(1);
        expect(hits[0].severity).toBe("error");
        expect(hits[0].message).toContain("data.designation");
    });
});

describe("full-mode population accounting", () => {
    const full = (rows: any[], total = 1000, extra: any[] = []) =>
        fixture(
            {
                territorial_population: { actual: total },
                settlementMode: "full",
                settlements: rows,
            },
            extra,
        );
    it("states the thresholds", () => {
        expect(ACCOUNTED_SHARE_MIN).toBe(0.9);
        expect(ACCOUNTED_SHARE_MAX).toBe(1.1);
    });
    it("is quiet at 90 and 110 percent", () => {
        expect(
            rule(
                full([row("A", { population: { actual: 900 } })]).findings,
                "settlement.accounted-share",
            ),
        ).toEqual([]);
        expect(
            rule(
                full([row("A", { population: { actual: 1100 } })], 1000).findings,
                "settlement.accounted-share",
            ),
        ).toEqual([]);
    });
    it("warns below 90 percent", () => {
        const hits = rule(
            full([row("A", { population: { actual: 890 } })]).findings,
            "settlement.accounted-share",
        );
        expect(hits).toHaveLength(1);
        expect(hits[0].severity).toBe("warning");
    });
    it("warns above 110 percent", () => {
        const hits = rule(
            full([row("A", { population: { actual: 1200 } })]).findings,
            "settlement.accounted-share",
        );
        expect(hits).toHaveLength(1);
        expect(hits[0].severity).toBe("warning");
    });
    it("counts ruralPop on rows toward the sum", () => {
        const rows = [row("A", { population: { actual: 500 }, ruralPop: 400 })];
        expect(rule(full(rows).findings, "settlement.accounted-share")).toEqual([]);
        expect(
            rule(
                full([row("A", { population: { actual: 500 } })]).findings,
                "settlement.accounted-share",
            ),
        ).toHaveLength(1);
    });
    it("counts noted settlements and their estates and ruralPop", () => {
        const rows = [row("A", { population: { actual: 500 } })];
        expect(
            rule(full(rows, 1000, [noted(100)]).findings, "settlement.accounted-share"),
        ).toHaveLength(1);
        expect(
            rule(
                full(rows, 1000, [noted(100, { ruralPop: 300 })]).findings,
                "settlement.accounted-share",
            ),
        ).toEqual([]);
    });
    it("is silent without rows or notes", () => {
        expect(rule(full([]).findings, "settlement.accounted-share")).toEqual([]);
    });
    it("is silent when the polity states no mode", () => {
        const { findings } = fixture({
            territorial_population: { actual: 1000 },
            settlements: [row("A", { population: { actual: 10 } })],
        });
        expect(rule(findings, "settlement.accounted-share")).toEqual([]);
        expect(rule(findings, "settlement.index-row")).toEqual([]);
    });
    it("is silent for an index polity", () => {
        const { findings } = fixture({
            territorial_population: { actual: 1000000 },
            settlementMode: "index",
            settlements: [row("A", { type: "city", population: { actual: 20000 } })],
        });
        expect(rule(findings, "settlement.accounted-share")).toEqual([]);
    });
});

describe("index-mode rows", () => {
    const index = (rows: any[]) =>
        fixture({
            territorial_population: { actual: 1000000 },
            settlementMode: "index",
            settlements: rows,
        }).findings;
    it("states the cut-off", () => {
        expect(INDEX_CUTOFF).toBe(10000);
    });
    it("accepts cities and towns at or above the cut-off", () => {
        const findings = index([
            row("A", { type: "city", population: { actual: 10000 } }),
            row("B", { type: "town", population: { actual: 25000 } }),
        ]);
        expect(rule(findings, "settlement.index-row")).toEqual([]);
    });
    it("warns on a village row", () => {
        const hits = rule(
            index([row("A", { type: "village", population: { actual: 20000 } })]),
            "settlement.index-row",
        );
        expect(hits).toHaveLength(1);
        expect(hits[0].severity).toBe("warning");
    });
    it("warns on a city below the cut-off", () => {
        const hits = rule(
            index([row("A", { type: "city", population: { actual: 9900 } })]),
            "settlement.index-row",
        );
        expect(hits).toHaveLength(1);
    });
    it("accepts a city whose population is unknown", () => {
        expect(
            rule(
                index([row("A", { type: "city", population: { actual: null } })]),
                "settlement.index-row",
            ),
        ).toEqual([]);
    });
    it("does not apply to a full polity", () => {
        const { findings } = fixture({
            territorial_population: { actual: 1000 },
            settlementMode: "full",
            settlements: [row("A", { population: { actual: 900 } })],
        });
        expect(rule(findings, "settlement.index-row")).toEqual([]);
    });
});

describe("complete population policy with modes", () => {
    const complete = (polityData: object, extra: any[] = []) =>
        fixture({ territorial_population: { actual: 1000 }, ...polityData }, extra, "complete")
            .findings;
    it("counts ruralPop for a full polity", () => {
        const findings = complete({
            settlementMode: "full",
            settlements: [row("A", { population: { actual: 100 }, ruralPop: 900 })],
        });
        expect(rule(findings, "settlement.complete-population")).toEqual([]);
    });
    it("still fails a full polity that leaves its people unaccounted", () => {
        const findings = complete({
            settlementMode: "full",
            settlements: [row("A", { population: { actual: 100 }, ruralPop: 300 })],
        });
        expect(rule(findings, "settlement.complete-population")).toHaveLength(1);
    });
    it("counts a noted settlement's ruralPop for a full polity", () => {
        const findings = complete({ settlementMode: "full", settlements: [] }, [
            noted(100, { ruralPop: 900 }),
        ]);
        expect(rule(findings, "settlement.complete-population")).toEqual([]);
    });
    it("does not count ruralPop without a mode", () => {
        const findings = complete({
            settlements: [row("A", { population: { actual: 100 }, ruralPop: 900 })],
        });
        expect(rule(findings, "settlement.complete-population")).toHaveLength(1);
    });
    it("gives an index polity no minimum", () => {
        const findings = complete({
            territorial_population: { actual: 1000000 },
            settlementMode: "index",
            settlements: [row("A", { type: "city", population: { actual: 20000 } })],
        });
        expect(rule(findings, "settlement.complete-population")).toEqual([]);
    });
    it("keeps the maximum for an index polity", () => {
        const findings = complete({
            territorial_population: { actual: 10000 },
            settlementMode: "index",
            settlements: [row("A", { type: "city", population: { actual: 20000 } })],
        });
        expect(rule(findings, "settlement.complete-population")).toHaveLength(1);
    });
});
