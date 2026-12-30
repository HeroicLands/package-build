/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, it, expect, vi } from "vitest";
import {
    createDiagnosticRuleRegistry,
    createExceptionTracker,
} from "../engine/diagnostic-rules.mjs";
import { SETTLEMENT_RULES } from "../engine/settlement-rules.mjs";
import { normalizeDiagnosticExceptions } from "../content-config.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import YAML from "yaml";
import { buildLinkIndex } from "../engine/content-links.mjs";
import {
    checkSettlementTables,
    settlementMembership,
    assertSettlementRecords,
    settlementMarkdown,
    settlementExceptionTracker,
    settlementNoteAddress,
    SETTLEMENT_ROW_FIELDS,
} from "../engine/settlement-tables.mjs";
import { indexRecordsFor, serializeContentIndex } from "../engine/content-index.mjs";
import { isNoteRecord } from "../engine/index-records.mjs";
import { decodeIndexAddresses } from "../engine/note-addresses.mjs";
import { renderAddress } from "../engine/address.mjs";
import { prepareTreeSqlTables, openNotesDatabase, runSqlQuery } from "../engine/sql-tables.mjs";
import { expandContentTables } from "../engine/content-tables.mjs";
import { createRenderer } from "../engine/content-render.mjs";
import { markdownToTypst } from "../engine/pdf-render.mjs";
import { lintFrontmatter, lintNote } from "../engine/frontmatter-lint.mjs";
import { ENGINE_NOTE_SCHEMAS } from "../engine/note-schemas.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";
import { derivedSections } from "../engine/derived-sections.mjs";

const row = (settlement = "East Farm", population = 100) => ({
    settlement,
    polity: "The Council",
    location: "place-vale",
    type: "homestead",
    fortification: null,
    stronghold: null,
    holder: "The Council",
    population: { actual: population },
    market: "subsistence",
    notes: "A farm by the road.",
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
                seat: "place-capital",
                settlements: [row()],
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
                seat: "place-town",
                settlements: [row("West Farm", 300)],
            },
        },
        {
            type: "place",
            subType: "settlement",
            shortcode: "capital",
            name: { full: "Capital" },
            data: {
                parents: ["place-vale"],
                government: "affiliation-crown",
                type: "village",
                population: { actual: 200 },
                market: "local",
                notes: "A bridge village.",
            },
        },
        {
            type: "place",
            subType: "settlement",
            shortcode: "town",
            name: { full: "Town" },
            data: {
                parents: ["place-vale"],
                government: "affiliation-council",
                type: "town",
                population: { actual: 400 },
                market: "regional",
                notes: "A market town.",
            },
        },
    ] as any[];
}
function fixture(change: (notes: any[]) => void = () => {}, body = "") {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "polity-settlements-"));
    const notes = subjects();
    change(notes);
    for (const fm of notes)
        fs.writeFileSync(
            path.join(root, `${fm.shortcode}.md`),
            `---\n${YAML.stringify(fm)}---\n${fm.shortcode === "crown" ? body || "A described polity." : "A described subject."}\n`,
        );
    const index = buildLinkIndex(root, { skipDirectories: [] });
    const findings: any[] = index.notes.flatMap((note: any) =>
        checkSettlementTables(note, { index, settlementPopulation: { mode: "complete" } }),
    );
    return {
        root,
        index,
        findings,
        records: () => indexRecordsFor({ contentBase: root, skipDirectories: [] }),
        dispose: () => fs.rmSync(root, { recursive: true, force: true }),
    };
}
function checked(
    change: (notes: any[]) => void,
    check: (f: ReturnType<typeof fixture>) => void,
    body = "",
) {
    const f = fixture(change, body);
    try {
        check(f);
    } finally {
        f.dispose();
    }
}
describe("settlement population declarations", () => {
    it("renders plain holders as escaped text and addressed holders as links", () =>
        checked(
            (notes) => {
                const plain = row("East Farm");
                plain.holder = "its households | <keepers>";
                const linked = row("North Farm");
                linked.holder = "affiliation-council";
                notes[1].data.settlements = [plain, linked];
            },
            (f) => {
                const records = f.records();
                const crown = records.find(
                    (record) => isNoteRecord(record) && record.shortcode === "crown",
                );
                const markdown = settlementMarkdown(crown, records);
                const plain = markdown.split("\n").find((line) => line.includes("East Farm"));
                const linked = markdown.split("\n").find((line) => line.includes("North Farm"));
                expect(plain).toContain("its households \\| \\<keepers\\>");
                expect(plain).not.toContain("[its households");
                expect(linked).toMatch(/\[\[[^\]]*affiliation-council\\\|\]\]/);
                for (const target of ["web", "foundry"] as const) {
                    const html = createRenderer(target).render(markdown);
                    expect(html).toContain("its households | &lt;keepers&gt;");
                    expect(html).not.toMatch(/<span[^>]*>its households/);
                }
            },
        ));
    it("selects GM rows by polity visibility and figures by audience", () =>
        checked(
            (notes) => {
                notes[4].tags = ["gm"];
                notes[4].data.population = { actual: 400, apparent: 40 };
            },
            (f) => {
                const records = f.records();
                const crown = records.find(
                    (record) => isNoteRecord(record) && record.shortcode === "crown",
                );
                const publicTable = settlementMarkdown(crown, records, {
                    audience: "all",
                });
                expect(publicTable).not.toContain("Town");
                const gmCrown = { ...crown, tags: ["gm"] };
                const gmRecords = records.map((record) => (record === crown ? gmCrown : record));
                expect(settlementMarkdown(gmCrown, gmRecords)).toContain("40");
                expect(settlementMarkdown(gmCrown, gmRecords, { audience: "all" })).toContain(
                    "400",
                );
            },
        ));
    it.each([null, 0])("accepts %s in notes and listed rows", (value) =>
        checked(
            (n) => {
                n[3].data.population = { actual: value };
                n[1].data.settlements[0].population = { actual: value };
            },
            (f) =>
                expect(
                    f.findings.filter((x: any) => x.message.startsWith("people figure:")),
                ).toEqual([]),
        ),
    );
    it("warns for omitted population in notes and listed rows", () =>
        checked(
            (n) => {
                delete n[3].data.population;
                delete n[1].data.settlements[0].population;
            },
            (f) =>
                expect(
                    f.findings.filter(
                        (x: any) => x.severity === "warning" && x.message.includes("population"),
                    ),
                ).toHaveLength(2),
        ));
    it("leaves unknown figures blank in publication and skips complete totals", () =>
        checked(
            (n) => {
                delete n[1].data.settlements[0].population;
                n[3].data.population = { actual: null };
            },
            (f) => {
                expect(
                    f.findings.some((x: any) => x.message.startsWith("territorial population:")),
                ).toBe(false);
                const records = f.records();
                expect(() =>
                    assertSettlementRecords(records, {
                        fileOf: (fm: any) => path.join(f.root, `${fm.shortcode}.md`),
                        config: { packageBuild: { settlementPopulation: { mode: "complete" } } },
                    }),
                ).not.toThrow();
                const authored = f.index.notes.map((note: any) => note.fm);
                const markdown = settlementMarkdown(
                    authored.find((r: any) => r.shortcode === "crown"),
                    authored,
                );
                expect(markdown).toMatch(/East Farm[^\n]*\|\s*\|/);
            },
        ));
    it.each([null, undefined])("checks a known complete-mode overflow with unknown %s", (value) =>
        checked(
            (n) => {
                n[1].data.territorial_population = { actual: 1000 };
                n[3].data.population = { actual: 2000 };
                n[1].data.settlements[0].population =
                    value === undefined ? undefined : { actual: value };
            },
            (f) =>
                expect(
                    f.findings.some(
                        (x: any) =>
                            x.message.startsWith("territorial population:") &&
                            x.file.endsWith("crown.md"),
                    ),
                ).toBe(true),
        ),
    );
    it("reports omission during derived publication", () =>
        checked(
            (n) => {
                delete n[3].data.population;
            },
            ({ root, records }) => {
                const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
                try {
                    expect(() =>
                        derivedSections(records(), {
                            fileOf: (r: any) => path.join(root, `${r.shortcode}.md`),
                            config: {
                                packageBuild: { settlementPopulation: { mode: "complete" } },
                            },
                        }),
                    ).not.toThrow();
                    expect(warn).toHaveBeenCalledWith(
                        expect.stringContaining(
                            "warning: people figure: population must be provided",
                        ),
                    );
                } finally {
                    warn.mockRestore();
                }
            },
        ));
    it.each([-1, 1.5, 101, "invalid"])("rejects invalid population %s", (value) =>
        checked(
            (n) => {
                n[3].data.population = { actual: value };
                n[1].data.settlements[0].population = { actual: value };
            },
            (f) =>
                expect(
                    f.findings.filter((x: any) => x.message.startsWith("people figure:")).length,
                ).toBe(2),
        ),
    );
});
describe("settlement actual and apparent figures", () => {
    it("checks hidden actual figures against the complete territorial total", () =>
        checked(
            (notes) => {
                notes[3].data.population = { actual: 2000, apparent: 0 };
            },
            (f) =>
                expect(
                    f.findings.some((finding) =>
                        finding.message.startsWith("territorial population:"),
                    ),
                ).toBe(true),
        ));
});
describe("polity settlement guards", () => {
    it("counts mixed rows and notes once, including seats, without membership or subordinate totals", () =>
        checked(
            () => {},
            (f) => expect(f.findings).toEqual([]),
        ));
    it.each([950, 1000, 1050])("allows a five percent difference for total %s", (total) =>
        checked(
            (n) => {
                n[1].data.territorial_population = { actual: total };
            },
            (f) => {
                // The difference is measured against the stated territorial total.
                expect(
                    f.findings.filter((x) => x.message.startsWith("territorial population:")),
                ).toHaveLength(total === 1000 ? 0 : 1);
            },
        ),
    );
    it("rejects populations with more than two significant digits", () =>
        checked(
            (n) => {
                n[1].data.settlements[0].population = { actual: 101 };
                n[3].data.population = { actual: 201 };
            },
            (f) =>
                expect(
                    f.findings.filter((x) => x.message.startsWith("people figure:")),
                ).toHaveLength(2),
        ));
    for (const field of SETTLEMENT_ROW_FIELDS.filter((field) => field.required))
        it(`requires row ${field.name}`, () =>
            checked(
                (n) => {
                    delete n[1].data.settlements[0][field.name];
                },
                (f) => expect(f.findings.some((x) => x.message.includes(field.name))).toBe(true),
            ));
    for (const field of SETTLEMENT_ROW_FIELDS.filter((field: any) => field.allowed))
        it(`enforces ${field.name} from the runtime vocabulary`, () =>
            checked(
                (n) => {
                    n[1].data.settlements[0][field.name] = "invalid";
                },
                (f) => expect(f.findings.some((x) => x.message.includes(field.name))).toBe(true),
            ));
    it.each(["type", "market", "notes", "government"])(
        "requires a populated settlement's %s",
        (key) =>
            checked(
                (n) => {
                    delete n[3].data[key];
                },
                (f) => expect(f.findings.some((x) => x.message.includes(key))).toBe(true),
            ),
    );
    it("reports the remedies when a declared total has no inventoried settlements", () => {
        const fm = {
            type: "affiliation",
            subType: "polity",
            shortcode: "empty",
            data: { territorial_population: { actual: 100 } },
        };
        const note = {
            fm,
            file: "empty.md",
            raw: "---\ndata:\n  territorial_population: { actual: 100 }\n---\n",
        };
        const findings = checkSettlementTables(note, {
            index: { notes: [note], contentPackage: "sohl" },
            settlementPopulation: { mode: "complete" },
        });
        expect(
            findings.some((finding) =>
                finding.message.includes(
                    "list the settlements or declare a reasoned exceptions entry for that polity",
                ),
            ),
        ).toBe(true);
    });
    it.each(["Capital", "capital", "place-capital"])(
        "rejects a listed and noted identity %s",
        (name) =>
            checked(
                (n) => {
                    n[1].data.settlements[0].settlement = name;
                },
                (f) =>
                    expect(
                        f.findings.some((x) => x.message.startsWith("duplicate settlement:")),
                    ).toBe(true),
            ),
    );
    it("rejects a bare settlement shortcode distinct from its names", () =>
        checked(
            (n) => {
                n[3].name = { full: "The Capital", en: ["Bridge Village"] };
                n[1].data.settlements[0].settlement = "capital";
            },
            (f) =>
                expect(f.findings.some((x) => x.message.startsWith("duplicate settlement:"))).toBe(
                    true,
                ),
        ));
    it("rejects duplicate rows across polities", () =>
        checked(
            (n) => {
                n[2].data.settlements[0].settlement = "East Farm";
            },
            (f) =>
                expect(f.findings.some((x) => x.message.startsWith("duplicate settlement:"))).toBe(
                    true,
                ),
        ));
    it("reports duplicate rows without a misleading aggregate finding", () =>
        checked(
            (n) => {
                n[2].data.settlements[0].settlement = "East Farm";
            },
            (f) => {
                expect(f.findings.some((x) => x.message.startsWith("duplicate settlement:"))).toBe(
                    true,
                );
                expect(
                    f.findings.filter((x) => x.message.startsWith("territorial population:")),
                ).toEqual([]);
            },
        ));
    it("still reports an exceeded territorial total with duplicate rows", () =>
        checked(
            (n) => {
                n[2].data.settlements[0].settlement = "East Farm";
                n[1].data.territorial_population.actual = 500;
            },
            (f) => {
                expect(f.findings.some((x) => x.message.startsWith("duplicate settlement:"))).toBe(
                    true,
                );
                expect(
                    f.findings.some((x) => x.message.startsWith("territorial population:")),
                ).toBe(true);
            },
        ));
    const emptied = (n: any[]) => {
        n.push({
            type: "place",
            subType: "site",
            shortcode: "grove",
            name: { full: "Grove" },
            data: { parents: ["place-vale"], population: { actual: 0 } },
        });
        n[2].data.territorial_population = { actual: 0 };
        n[2].data.population = { actual: 0 };
        n[2].data.seat = "place-grove";
        n[2].data.settlements = [];
        n[4].data.government = "affiliation-crown";
    };
    const territorialFindings = (f: ReturnType<typeof fixture>) =>
        f.findings.filter(
            (x) =>
                x.file?.endsWith("council.md") && x.message.startsWith("territorial population:"),
        );
    it("accepts a territorial total of zero for a polity whose settlements hold nobody", () =>
        checked(emptied, (f) => expect(territorialFindings(f)).toEqual([])));
    it("reports listed people against a territorial total of zero without a share", () =>
        checked(
            (n) => {
                emptied(n);
                n[2].data.settlements = [row("West Farm", 300)];
            },
            (f) => {
                const found = territorialFindings(f);
                expect(found.map((x) => x.rule)).toEqual(["settlement.complete-population"]);
                expect(found[0].message).not.toMatch(/NaN|Infinity|percent \(/);
            },
        ));
    it("reports listed people above a territorial ceiling of zero without a share", () =>
        checked(
            (n) => {
                emptied(n);
                n[2].data.settlements = [row("West Farm", 300)];
            },
            (f) => {
                const found = f.index.notes
                    .flatMap((note: any) =>
                        checkSettlementTables(note, {
                            index: f.index,
                            settlementPopulation: { mode: "ceiling" },
                        }),
                    )
                    .filter(
                        (x: any) =>
                            x.file?.endsWith("council.md") &&
                            x.message.startsWith("territorial population:"),
                    );
                expect(found.map((x: any) => x.rule)).toEqual(["settlement.territorial-ceiling"]);
                expect(found[0].message).toMatch(
                    /total 300 people and exceed the territorial ceiling of 0;/,
                );
                expect(found[0].message).not.toMatch(/NaN|Infinity|percent \(/);
            },
        ));
    it("keeps a noted settlement and a namesake with distinct polity and location", () =>
        checked(
            (n) => {
                n.push(
                    {
                        type: "place",
                        subType: "region",
                        shortcode: "galezkaraslt",
                        name: { full: "Capital Region" },
                    },
                    {
                        type: "place",
                        subType: "region",
                        shortcode: "garanlghtslt",
                        name: { full: "Delta Region" },
                    },
                );
                n[1].shortcode = "capitalselat";
                n[1].data.seat = "place-zmabelgen";
                n[2].shortcode = "selatgrnlght";
                n[2].data.parents = ["affiliation-capitalselat"];
                n[3].shortcode = "zmabelgen";
                n[3].name.full = "Zma-Belgen";
                n[3].data.population.actual = 340;
                n[3].data.government = "capitalselat";
                n[3].data.parents = ["galezkaraslt"];
                n[4].data.government = "affiliation-selatgrnlght";
                n[1].data.settlements = [];
                n[2].data.settlements = [
                    {
                        ...row("Zma-Belgen", 300),
                        polity: "affiliation-selatgrnlght",
                        location: "place-garanlghtslt",
                    },
                ];
            },
            (f) => {
                expect(
                    f.findings.filter((x) => x.message.startsWith("duplicate settlement:")),
                ).toEqual([]);
                const records = f.records();
                const before = JSON.stringify(records);
                const crown = records.find(
                    (r) =>
                        r.shortcode === "capitalselat" && r.type === "affiliation" && !r.documents,
                )!;
                const direct = settlementMarkdown(crown, records);
                const recursive = settlementMarkdown(crown, records, { recursive: true });
                expect(recursive).toContain("[Zma-Belgen]{.name}");
                expect(direct).toContain("place-zmabelgen");
                expect(recursive).toContain("300");
                expect(direct).toContain("340");
                expect(JSON.stringify(records)).toBe(before);
            },
        ));
    it("keeps distinct listed namesakes in direct and recursive output", () =>
        checked(
            (n) => {
                n.push({
                    type: "place",
                    subType: "region",
                    shortcode: "delta",
                    name: { full: "Delta" },
                });
                n[1].data.settlements[0].settlement = "Farm";
                n[2].data.settlements[0] = {
                    ...row("Farm", 300),
                    polity: "affiliation-crown",
                    location: "place-delta",
                };
            },
            (f) => {
                expect(
                    f.findings.filter(
                        (x) =>
                            x.message.startsWith("duplicate settlement:") ||
                            x.message.startsWith("territorial population:"),
                    ),
                ).toEqual([]);
                const records = f.records();
                const crown = records.find(
                    (r) => r.shortcode === "crown" && r.type === "affiliation" && !r.documents,
                )!;
                const direct = settlementMarkdown(crown, records);
                const recursive = settlementMarkdown(crown, records, { recursive: true });
                expect(direct).toContain("[Farm]{.name}");
                expect(direct).toContain("100");
                expect(recursive).toContain("[Farm]{.name}");
                expect(recursive).toContain("300");
            },
        ));
    it("rejects duplicate rows with equivalent address spellings", () =>
        checked(
            (n) => {
                n[1].data.settlements[0].polity = "affiliation-council";
                n[2].data.settlements[0] = {
                    ...row("East Farm", 300),
                    polity: "affiliation/council",
                    location: "place/vale",
                };
            },
            (f) =>
                expect(f.findings.some((x) => x.message.startsWith("duplicate settlement:"))).toBe(
                    true,
                ),
        ));
    it("rejects equal names with the same polity and different locations", () =>
        checked(
            (n) => {
                n.push({
                    type: "place",
                    subType: "region",
                    shortcode: "delta",
                    name: { full: "Delta" },
                });
                n[2].data.settlements[0] = { ...row("East Farm", 300), location: "place-delta" };
            },
            (f) =>
                expect(
                    f.findings.filter((x) => x.message.startsWith("duplicate settlement:")),
                ).toHaveLength(2),
        ));
    it("matches composed and decomposed settlement names", () =>
        checked(
            (n) => {
                n[1].data.settlements[0].settlement = "Café";
                n[2].data.settlements[0].settlement = "Cafe\u0301";
            },
            (f) =>
                expect(
                    f.findings.filter((x) => x.message.startsWith("duplicate settlement:")),
                ).toHaveLength(2),
        ));
    it.each([340, null])(
        "keeps a namesake alias with distinct context and population %s",
        (population) =>
            checked(
                (n) => {
                    n.push({
                        type: "place",
                        subType: "region",
                        shortcode: "delta",
                        name: { full: "Delta" },
                    });
                    n[3].name.en = ["Bridge Village"];
                    n[3].data.population.actual = population;
                    n[2].data.settlements[0] = {
                        ...row("Bridge Village", 300),
                        polity: "affiliation-council",
                        location: "place-delta",
                    };
                },
                (f) => {
                    expect(
                        f.findings.filter((x) => x.message.startsWith("duplicate settlement:")),
                    ).toEqual([]);
                    const records = f.records();
                    const crown = records.find(
                        (r) => r.shortcode === "crown" && r.type === "affiliation" && !r.documents,
                    )!;
                    expect(settlementMarkdown(crown, records)).toContain("place-capital");
                    expect(settlementMarkdown(crown, records, { recursive: true })).toContain(
                        "Bridge Village",
                    );
                },
            ),
    );
    it.each([false, true])(
        "keeps duplicate protection for an %s ambiguous plain polity name",
        (ambiguous) =>
            checked(
                (n) => {
                    n[1].data.settlements[0].polity = "The Local Council";
                    n.push({
                        type: "place",
                        subType: "region",
                        shortcode: "delta",
                        name: { full: "Delta" },
                    });
                    n[2].data.settlements[0] = {
                        ...row("East Farm", 300),
                        polity: "affiliation-crown",
                        location: "place-delta",
                    };
                    if (ambiguous) {
                        n[2].name.full = "The Local Council";
                        n.push({
                            type: "affiliation",
                            subType: "polity",
                            shortcode: "othercouncil",
                            name: { full: "The Local Council" },
                        });
                    }
                },
                (f) => {
                    expect(
                        f.findings.filter((x) => x.message.startsWith("duplicate settlement:")),
                    ).toHaveLength(2);
                    expect(
                        f.findings.some((x) =>
                            x.message.startsWith("unresolved settlement reference:"),
                        ),
                    ).toBe(false);
                },
            ),
    );
    it.each([false, true])(
        "distinguishes a plain polity name with a matching guild (polity=%s)",
        (hasPolity) =>
            checked(
                (n) => {
                    n[1].data.settlements[0].polity = "The Local Council";
                    n.push(
                        {
                            type: "place",
                            subType: "region",
                            shortcode: "delta",
                            name: { full: "Delta" },
                        },
                        {
                            type: "affiliation",
                            subType: "guild",
                            shortcode: "localguild",
                            name: { full: "The Local Council" },
                        },
                    );
                    if (hasPolity) n[2].name.full = "The Local Council";
                    n[2].data.settlements[0] = {
                        ...row("East Farm", 300),
                        polity: "affiliation-crown",
                        location: "place-delta",
                    };
                },
                (f) => {
                    expect(
                        f.findings.filter((x) => x.message.startsWith("duplicate settlement:")),
                    ).toHaveLength(hasPolity ? 0 : 2);
                    expect(
                        f.findings.some((x) =>
                            x.message.startsWith("unresolved settlement reference:"),
                        ),
                    ).toBe(false);
                },
            ),
    );
    it("keeps a bare guild shortcode unknown as a listed polity", () =>
        checked(
            (n) => {
                n[1].data.settlements[0].polity = "localguild";
                n.push(
                    {
                        type: "place",
                        subType: "region",
                        shortcode: "delta",
                        name: { full: "Delta" },
                    },
                    {
                        type: "affiliation",
                        subType: "guild",
                        shortcode: "localguild",
                        name: { full: "The Local Council" },
                    },
                );
                n[2].data.settlements[0] = {
                    ...row("East Farm", 300),
                    polity: "affiliation-crown",
                    location: "place-delta",
                };
            },
            (f) => {
                expect(
                    f.findings.filter((x) => x.message.startsWith("duplicate settlement:")),
                ).toHaveLength(2);
                expect(
                    f.findings.some((x) =>
                        x.message.startsWith("unresolved settlement reference:"),
                    ),
                ).toBe(false);
            },
        ));
    it("rejects a typed guild address as a listed polity", () =>
        checked(
            (n) => {
                n.push({
                    type: "affiliation",
                    subType: "guild",
                    shortcode: "localguild",
                    name: { full: "The Local Council" },
                });
                n[1].data.settlements[0].polity = "affiliation-localguild";
            },
            (f) =>
                expect(f.findings.some((x) => x.message.includes("polity must resolve"))).toBe(
                    true,
                ),
        ));
    it.each([undefined, "place-vale"])(
        "keeps duplicate protection with incomplete or matching location %s",
        (location) =>
            checked(
                (n) => {
                    n[2].data.settlements[0] = {
                        ...row("East Farm", 300),
                        polity: "affiliation-crown",
                        location,
                    };
                },
                (f) =>
                    expect(
                        f.findings.some((x) => x.message.startsWith("duplicate settlement:")),
                    ).toBe(true),
            ),
    );
    it("rejects a listed alias of a noted settlement with matching context", () =>
        checked(
            (n) => {
                n[3].name.en = ["Bridge Village"];
                n[1].data.settlements[0].settlement = "Bridge Village";
            },
            (f) =>
                expect(f.findings.some((x) => x.message.startsWith("duplicate settlement:"))).toBe(
                    true,
                ),
        ));
    it.each(["Old-place-road", "Inn/Ferry", "North/South Ford", "Place-Capital", "Being-Gate"])(
        "accepts the plain settlement and holder name %s",
        (name) =>
            checked(
                (n) => {
                    n[1].data.settlements[0].settlement = name;
                    n[1].data.settlements[0].holder = name;
                },
                (f) => expect(f.findings).toEqual([]),
            ),
    );
    it("rejects an anchored holder address whose note is missing", () =>
        checked(
            (n) => {
                n[1].data.settlements[0].holder = "being-keeper#profile";
            },
            (f) =>
                expect(f.findings.some((x) => x.message.includes("holder must resolve"))).toBe(
                    true,
                ),
        ));
    it("resolves a polity address carrying a section anchor", () =>
        checked(
            (n) => {
                n[1].data.settlements[0].polity = "affiliation/crown#section";
            },
            (f) => expect(f.findings).toEqual([]),
            "## Section\n\nA described polity.",
        ));
    it("reports completeness remedies for a polity with a seat and a subordinate", () =>
        checked(
            (n) => {
                n[1].data.territorial_population = { actual: 2000 };
            },
            (f) =>
                expect(
                    f.findings.some((x) =>
                        x.message.includes(
                            "list the settlements or declare a reasoned exceptions entry for that polity",
                        ),
                    ),
                ).toBe(true),
        ));
    it.each(["affiliation/crown", "note-affiliation-crown", "sohl-note-affiliation-crown"])(
        "accepts the explicit polity address %s",
        (address) =>
            checked(
                (n) => {
                    n[1].data.settlements[0].polity = address;
                },
                (f) =>
                    expect(f.findings.some((x) => x.message.includes("polity must resolve"))).toBe(
                        false,
                    ),
            ),
    );
    it.each(["place/vale", "note-place-vale", "sohl-note-place-vale"])(
        "rejects the wrong holder address %s",
        (address) =>
            checked(
                (n) => {
                    n[1].data.settlements[0].holder = address;
                },
                (f) =>
                    expect(f.findings.some((x) => x.message.includes("holder must resolve"))).toBe(
                        true,
                    ),
            ),
    );
    it.each([
        "affiliation/missing",
        "note-affiliation-missing",
        "sohl-note-affiliation-missing",
        "affiliation/missing#section",
    ])("rejects an unresolved explicit polity address %s", (address) =>
        checked(
            (n) => {
                n[1].data.settlements[0].polity = address;
            },
            (f) =>
                expect(f.findings.some((x) => x.message.includes("polity must resolve"))).toBe(
                    true,
                ),
        ),
    );
    it.each([
        ["location", "affiliation-crown"],
        ["location", "place-missing"],
        ["polity", "place-vale"],
        ["holder", "place-vale"],
        ["holder", "affiliation-Crown"],
        ["polity", "skill-missing"],
        ["stronghold", "place-town"],
    ])("rejects wrong references or enums in %s", (key, value) =>
        checked(
            (n) => {
                n[1].data.settlements[0][key] = value;
            },
            (f) => expect(f.findings.some((x) => x.message.includes(key))).toBe(true),
        ),
    );
    it("rejects cycles", () => {
        const notes = subjects();
        notes[1].data.parents = ["affiliation-council"];
        const index = {
            notes: notes.map((fm) => ({ fm, file: `${fm.shortcode}.md` })),
            contentPackage: "sohl",
        };
        expect(
            checkSettlementTables(index.notes[1], { index }).some((x) =>
                x.message.startsWith("polity cycle:"),
            ),
        ).toBe(true);
    });
    it("rejects a parent and its ancestor as declared superiors", () =>
        checked(
            (n) => {
                n.push({
                    type: "affiliation",
                    subType: "polity",
                    shortcode: "local",
                    data: { parents: ["affiliation-council", "affiliation-crown"] },
                });
            },
            (f) =>
                expect(f.findings.some((x) => x.message.startsWith("polity superior:"))).toBe(true),
        ));
    it.each(["settlements", "seat", "subordinate"])(
        "requires a territorial total for %s",
        (reason) =>
            checked(
                (n) => {
                    delete n[1].data.territorial_population;
                    if (reason !== "settlements") delete n[1].data.settlements;
                    if (reason !== "seat") delete n[1].data.seat;
                    if (reason !== "subordinate") delete n[2].data.parents;
                },
                (f) =>
                    expect(
                        f.findings.some(
                            (x) =>
                                x.file.endsWith("crown.md") &&
                                x.message.includes("requires a territorial population"),
                        ),
                    ).toBe(true),
            ),
    );
    it("allows a polity without territorial declarations to omit the total", () =>
        checked(
            (n) => {
                delete n[2].data.territorial_population;
                delete n[2].data.settlements;
                delete n[2].data.seat;
                n[4].data.government = "affiliation-crown";
            },
            (f) =>
                expect(
                    f.findings.some(
                        (x) =>
                            x.file.endsWith("council.md") &&
                            x.message.includes("requires a territorial population"),
                    ),
                ).toBe(false),
        ));
    const councilNeedsTotal = (f: ReturnType<typeof fixture>) =>
        f.findings.some(
            (x: any) =>
                x.file.endsWith("council.md") &&
                x.rule === "settlement.territorial-required" &&
                x.message.includes("requires a territorial population"),
        );
    const landless = (n: any[]) => {
        delete n[2].data.territorial_population;
        delete n[2].data.settlements;
        n[2].data.seat = null;
        n[4].data.government = "affiliation-crown";
    };
    it("asks no territorial total of a polity with a null seat that governs nothing", () =>
        checked(landless, (f) => expect(councilNeedsTotal(f)).toBe(false)));
    it("treats an empty settlement list under a null seat as governing nothing", () =>
        checked(
            (n) => {
                landless(n);
                n[2].data.settlements = [];
            },
            (f) => expect(councilNeedsTotal(f)).toBe(false),
        ));
    it("treats an empty settlement list without a seat key as governing nothing", () =>
        checked(
            (n) => {
                landless(n);
                delete n[2].data.seat;
                n[2].data.settlements = [];
            },
            (f) => expect(councilNeedsTotal(f)).toBe(false),
        ));
    it("asks no territorial total of a seatless militia whose territorial figure is null", () =>
        checked(
            (n) => {
                landless(n);
                n[2].data.territorial_population = { actual: null };
            },
            (f) => expect(councilNeedsTotal(f)).toBe(false),
        ));
    it.each(["listed", "noted", "subordinate"])(
        "requires a territorial total under a null seat for a %s settlement or polity",
        (holding) =>
            checked(
                (n) => {
                    landless(n);
                    if (holding === "listed") n[2].data.settlements = [row("West Farm", 300)];
                    if (holding === "noted") n[4].data.government = "affiliation-council";
                    if (holding === "subordinate")
                        n.push({
                            type: "affiliation",
                            subType: "polity",
                            shortcode: "ward",
                            name: { full: "The Ward" },
                            data: { parents: ["affiliation-council"] },
                        });
                },
                (f) => expect(councilNeedsTotal(f)).toBe(true),
            ),
    );
    it("requires a territorial total of a polity without a seat key that governs a noted settlement", () =>
        checked(
            (n) => {
                landless(n);
                delete n[2].data.seat;
                n[4].data.government = "affiliation-council";
            },
            (f) => expect(councilNeedsTotal(f)).toBe(true),
        ));
    it.each(["null", "absent"])(
        "requires a territorial total of a polity with a seat whose figure is %s",
        (figure) =>
            checked(
                (n) => {
                    landless(n);
                    n[2].data.seat = "place-town";
                    if (figure === "null") n[2].data.territorial_population = { actual: null };
                },
                (f) => expect(councilNeedsTotal(f)).toBe(true),
            ),
    );
    it("rejects unrelated immediate superiors", () =>
        checked(
            (n) => {
                n.push({ type: "affiliation", subType: "polity", shortcode: "other" });
                n[2].data.parents.push("affiliation-other");
            },
            (f) =>
                expect(f.findings.some((x) => x.message.startsWith("polity superior:"))).toBe(true),
        ));
    it("rejects region declarations, object lists and unknown row keys", () =>
        checked(
            (n) => {
                n[0].data = { settlements: [] };
                n[2].data.settlements = { rows: [], tail: "A sentence." };
                n[1].data.settlements[0].extra = "unknown";
            },
            (f) =>
                expect(
                    f.findings.filter((x) => x.message.startsWith("settlements shape:")),
                ).toHaveLength(3),
        ));
});
describe("settlement boundary cases", () => {
    it("accepts typed and named holders through the complete frontmatter guard", () =>
        checked(
            (n) => {
                n[1].data.settlements[0].holder = "affiliation-crown";
                n[1].data.settlements[0].polity = "affiliation-crown";
                n[3].data.holder = "affiliation-crown";
            },
            (f) => {
                const { findings } = lintFrontmatter(f.index, {
                    schemas: ENGINE_NOTE_SCHEMAS as never,
                    vocabulary: NOTE_VOCABULARY,
                });
                expect(
                    findings.filter((x) =>
                        /settlements|holder|market|territorial population/.test(x.message),
                    ),
                ).toEqual([]);
            },
        ));
    it("requires notes even without a population", () =>
        checked(
            (n) => {
                delete n[3].data.population;
                delete n[3].data.notes;
            },
            (f) => expect(f.findings.some((x) => x.message.includes("notes"))).toBe(true),
        ));
    it("accepts a governing lineage and retains its address in the index", () =>
        checked(
            (n) => {
                n.push({ type: "affiliation", subType: "lineage", shortcode: "clan" });
                n[3].data.government = "affiliation-clan";
            },
            (f) => {
                expect(
                    f.findings.filter((x) => x.message.includes("government must resolve")),
                ).toEqual([]);
                const records = serializeContentIndex(f.records())
                    .trim()
                    .split("\n")
                    .map((line) => {
                        const record = JSON.parse(line);
                        return decodeIndexAddresses(record, { package: record.package });
                    });
                const capital = records.find(
                    (r) => r.shortcode === "capital" && r.type === "place" && !r.documents,
                );
                expect(renderAddress(capital.data.government)).toMatch(/-affiliation-clan$/);
            },
        ));
    it("keeps a lineage-governed noted settlement distinct from a listed namesake", () =>
        checked(
            (n) => {
                n.push(
                    {
                        type: "affiliation",
                        subType: "lineage",
                        shortcode: "clan",
                        name: { full: "The Clan" },
                    },
                    {
                        type: "place",
                        subType: "region",
                        shortcode: "delta",
                        name: { full: "Delta" },
                    },
                );
                n[3].data.government = "clan";
                n[1].data.settlements[0] = {
                    ...row("Capital", 100),
                    polity: "affiliation-council",
                    location: "place-delta",
                };
            },
            (f) => {
                expect(
                    f.findings.filter((x) => x.message.startsWith("duplicate settlement:")),
                ).toEqual([]);
                expect(f.findings.some((x) => x.message.includes("government must resolve"))).toBe(
                    false,
                );
            },
        ));
    it("excludes a lineage-governed village from polity membership and totals", () =>
        checked(
            (n) => {
                n.push({
                    type: "affiliation",
                    subType: "lineage",
                    shortcode: "clan",
                    data: { parents: ["affiliation-crown"] },
                });
                n.push({
                    type: "place",
                    subType: "settlement",
                    shortcode: "village",
                    data: {
                        parents: ["place-vale"],
                        government: "affiliation-clan",
                        type: "village",
                        population: { actual: 900 },
                        market: "local",
                        notes: "A village.",
                    },
                });
            },
            (f) => {
                expect(
                    f.findings.filter((x) => x.message.startsWith("territorial population:")),
                ).toEqual([]);
                const records = f.records();
                const crown = records.find(
                    (r) => r.shortcode === "crown" && r.type === "affiliation" && !r.documents,
                )!;
                const clan = records.find(
                    (r) => r.shortcode === "clan" && r.type === "affiliation" && !r.documents,
                )!;
                const membership = settlementMembership(crown, records);
                expect(membership.settlements.map((entry: any) => entry.record.shortcode)).toEqual([
                    "capital",
                ]);
                expect(() => settlementMembership(clan, records)).toThrow(
                    "An indexed polity is required",
                );
            },
        ));
    it("keeps lineages outside polity table ownership and row references", () =>
        checked(
            (n) => {
                n.push({
                    type: "affiliation",
                    subType: "lineage",
                    shortcode: "clan",
                    data: { settlements: [row()] },
                });
                n[1].data.settlements[0].polity = "affiliation-clan";
                n[2].data.parents = ["affiliation-clan"];
            },
            (f) => {
                expect(
                    f.findings.some((x) =>
                        x.message.includes("data.settlements is a list on a polity"),
                    ),
                ).toBe(true);
                expect(
                    f.findings.some((x) => x.message.includes("polity must resolve to a polity")),
                ).toBe(true);
                expect(
                    f.findings.some((x) => x.message.includes("0 must resolve to a polity")),
                ).toBe(true);
            },
        ));
    it("refuses a populated settlement governed by an unrelated affiliation", () =>
        checked(
            (n) => {
                n[2].subType = "guild";
            },
            (f) =>
                expect(
                    f.findings.some((x) =>
                        x.message.includes("government must resolve to a polity or lineage"),
                    ),
                ).toBe(true),
        ));
    it("enforces the exact tolerance boundary without rounding totals first", () =>
        checked(
            (n) => {
                n[1].data.settlements[0].population = { actual: 50 };
            },
            (f) => expect(f.findings).toEqual([]),
        ));
    it("rejects a total just outside tolerance", () =>
        checked(
            (n) => {
                n[1].data.settlements[0].population = { actual: 49 };
            },
            (f) =>
                expect(
                    f.findings.some((x) => x.message.startsWith("territorial population:")),
                ).toBe(true),
        ));
    it("walks all descendant levels and displays immediate polities without a seat", () =>
        checked(
            (n) => {
                delete n[2].data.seat;
                n.push({
                    type: "affiliation",
                    subType: "polity",
                    shortcode: "local",
                    name: { full: "Local Council" },
                    data: {
                        parents: ["affiliation-council"],
                        territorial_population: { actual: 20 },
                        settlements: [row("Hill Farm", 20)],
                    },
                });
            },
            (f) => {
                const records = f.records();
                const crown = records.find((r) => r.shortcode === "crown" && !r.documents)!;
                const direct = settlementMarkdown(crown, records);
                const recursive = settlementMarkdown(crown, records, { recursive: true });
                expect(direct).toContain("affiliation-council");
                expect(direct).not.toContain("Hill Farm");
                expect(direct).not.toContain("affiliation-local");
                expect(recursive).toContain("Hill Farm");
            },
        ));
    it("refuses authored body tables without extracting their cells", () => {
        const f = fixture(
            () => {},
            "# Settlements {#settlements}\n\nName | People\n--- | ---\nAn invented number | 999",
        );
        try {
            expect(
                f.findings.filter((x) => x.message.startsWith("body settlements table:")),
            ).toHaveLength(1);
            expect(f.findings.some((x) => x.message.startsWith("territorial population:"))).toBe(
                false,
            );
        } finally {
            f.dispose();
        }
    });
});
describe("indexed settlement output", () => {
    it("lists no settlement in both the Settlements table and the Settlement index", () =>
        checked(
            () => {},
            (f) => {
                const records = f.records();
                const crown = records.find(
                    (r) => r.shortcode === "crown" && r.type === "affiliation" && !r.documents,
                )!;
                const council = records.find(
                    (r) => r.shortcode === "council" && r.type === "affiliation" && !r.documents,
                )!;
                const names = (table: string) =>
                    table
                        .split("\n")
                        .slice(2)
                        .map((line) => line.split(" | ")[0]);
                const direct = names(settlementMarkdown(crown, records));
                const index = names(settlementMarkdown(crown, records, { recursive: true }));
                expect(index.length).toBeGreaterThan(0);
                expect(index.filter((name) => direct.includes(name))).toEqual([]);
                // A polity whose subjects are all direct has no index.
                expect(settlementMarkdown(council, records, { recursive: true })).toBe("");
            },
        ));
    it("separates direct subjects from recursive settlements and preserves audience boundaries", () =>
        checked(
            (n) => {
                n.push({
                    type: "place",
                    subType: "settlement",
                    shortcode: "secret",
                    name: { full: "Secret Camp" },
                    tags: ["gm"],
                    data: {
                        government: "affiliation-crown",
                        parents: ["place-vale"],
                        type: "encampment",
                        population: { actual: 10 },
                        market: "subsistence",
                        notes: "Hidden.",
                    },
                });
            },
            (f) => {
                const records = f.records();
                const crown = records.find(
                    (r) => r.shortcode === "crown" && r.type === "affiliation" && !r.documents,
                )!;
                const direct = settlementMarkdown(crown, records);
                const recursive = settlementMarkdown(crown, records, { recursive: true });
                expect(direct).toContain("East Farm");
                expect(direct).toContain("place-capital");
                expect(direct).toContain("place-town");
                expect(direct).not.toContain("West Farm");
                expect(recursive).toContain("West Farm");
                expect(recursive).not.toContain("place-town");
                expect(recursive).not.toContain("East Farm");
                expect(recursive).not.toContain("place-capital");
                expect(direct.match(/place-town\\\|/g)).toHaveLength(1);
                expect(direct.match(/place-capital\\\|/g)).toHaveLength(1);
                expect(recursive).not.toContain("Secret Camp");
                expect(recursive).not.toContain("place-secret");
            },
        ));
    it("round-trips mixed Address and text columns through published indexes and SQL", async () => {
        const f = fixture((n) => {
            n[1].data.settlements[0].polity = "affiliation-crown";
            n[1].data.settlements[0].holder = "affiliation-crown";
        });
        let db;
        try {
            const records = f.records();
            const reopened = serializeContentIndex(records)
                .trim()
                .split("\n")
                .map((line) => {
                    const r = JSON.parse(line);
                    return decodeIndexAddresses(r, { package: r.package });
                });
            const crown = reopened.find(
                (r) => r.shortcode === "crown" && r.type === "affiliation" && !r.documents,
            );
            expect(renderAddress(crown.data.settlements[0].location)).toMatch(/-place-vale$/);
            expect(renderAddress(crown.data.settlements[0].holder)).toMatch(/-affiliation-crown$/);
            db = await openNotesDatabase(records);
            const result = await runSqlQuery(
                db,
                "SELECT data.settlements[1].location AS location FROM notes WHERE shortcode = 'crown' AND subType = 'polity'",
            );
            expect(result.rows[0].location).toMatch(/-place-vale$/);
            const markets = await runSqlQuery(db, "SELECT value FROM market ORDER BY value");
            expect(markets.rows.map((r) => r.value)).toEqual([
                "international",
                "local",
                "regional",
                "subsistence",
            ]);
        } finally {
            db?.close();
            f.dispose();
        }
    });
    it("renders one direct table and one recursive index in shared web, journal and book markup", async () => {
        const f = fixture(
            () => {},
            "# Settlements {#settlements}\n\nHeld lands.\n\n# Settlement index {#settlementindex}\n\nAll subjects.",
        );
        try {
            const records = f.records();
            const sections = derivedSections(records, {
                fileOf: (r) => path.join(f.root, `${r.shortcode}.md`),
                config: { packageBuild: { settlementPopulation: { mode: "complete" } } },
            });
            expect(sections.get(path.join(f.root, "crown.md"))?.get("settlementindex")).toContain(
                "West Farm",
            );
            const prepared = await prepareTreeSqlTables(f.root, {
                records,
                skipDirectories: [],
                config: { packageBuild: { settlementPopulation: { mode: "complete" } } },
            });
            const expanded = expandContentTables(
                "# Settlements {#settlements}\n\nHeld lands.\n\n# Settlement index {#settlementindex}\n\nAll subjects.",
                {
                    source: path.join(f.root, "crown.md"),
                    sqlTables: prepared?.get(path.join(f.root, "crown.md")),
                },
            );
            expect(expanded.markdown.match(/^# Settlements \{#settlements\}/gm)).toHaveLength(1);
            expect(
                expanded.markdown.match(/^# Settlement index \{#settlementindex\}/gm),
            ).toHaveLength(1);
            for (const target of ["web", "foundry"] as const) {
                const html = createRenderer(target).render(expanded.markdown);
                expect(html.match(/<table>/g)).toHaveLength(2);
                expect(html).toContain('class="name"');
                expect(html).toContain("West Farm");
            }
            const typst = markdownToTypst(expanded.markdown);
            expect(typst.match(/#table\(/g)).toHaveLength(2);
            expect(typst).toContain("West Farm");
        } finally {
            f.dispose();
        }
    });
});

describe("settlement graph reuse", () => {
    it("builds each graph once for a representative corpus", () => {
        const polities = Array.from({ length: 211 }, (_, i) => ({
            package: "sample",
            type: "affiliation",
            subType: "polity",
            shortcode: `p${i}`,
            data: {},
        }));
        const settlements = Array.from({ length: 500 }, (_, i) => ({
            package: "sample",
            type: "place",
            subType: "settlement",
            shortcode: `s${i}`,
            data: {
                government: `affiliation-p${i % polities.length}`,
                type: "village",
                population: { actual: 100 },
                market: "local",
                notes: "A settlement.",
            },
        }));
        const places = Array.from({ length: 2289 }, (_, i) => ({
            package: "sample",
            type: "place",
            subType: "region",
            shortcode: `r${i}`,
        }));
        const records = [...polities, ...settlements, ...places];
        let indexReads = 0;
        const index = {
            get notes() {
                indexReads++;
                return records;
            },
            contentPackage: "sample",
        };
        for (const fm of [...polities, ...settlements])
            checkSettlementTables({ fm, file: "sample.md", raw: "" }, { index });
        expect(indexReads).toBe(1);
        let filters = 0;
        const rendered = new Proxy(records, {
            get(target, key, receiver) {
                if (key === "filter") filters++;
                return Reflect.get(target, key, receiver);
            },
        });
        for (const polity of polities) {
            settlementMarkdown(polity, rendered);
            settlementMarkdown(polity, rendered, { recursive: true });
        }
        expect(filters).toBe(1);
    });
});

describe("settlement exceptions", () => {
    it("keeps a bodyless settlement finding in both lint and publication", () =>
        checked(
            (notes) => {
                delete notes[3].data.notes;
            },
            ({ root }) => {
                const file = path.join(root, "capital.md");
                const fm = subjects()[3];
                delete fm.data.notes;
                fs.writeFileSync(file, `---\n${YAML.stringify(fm)}---\n`);
                const records = indexRecordsFor({ contentBase: root, skipDirectories: [] });
                const capital = records.find(
                    (record: any) =>
                        record.type === "place" &&
                        record.shortcode === "capital" &&
                        !record.documents,
                )!;
                expect(capital.address).toBeNull();
                const index = buildLinkIndex(root, { records, skipDirectories: [] });
                const note = index.notes.find(
                    (candidate: any) => candidate.fm.shortcode === "capital",
                )!;
                expect(note.address).toBeNull();
                const exceptions = [entry("settlement.notes", "place-capital")];
                const lint = lintFrontmatter(index, {
                    schemas: { ...ENGINE_NOTE_SCHEMAS, ...NOTE_SCHEMAS },
                    vocabulary: NOTE_VOCABULARY,
                    exceptions,
                });
                expect(lint.findings).toEqual(
                    expect.arrayContaining([
                        expect.objectContaining({ rule: "settlement.notes", file }),
                    ]),
                );
                let caught: any;
                try {
                    assertSettlementRecords(records, {
                        fileOf: (record: any) => path.join(root, `${record.shortcode}.md`),
                        config: {
                            exceptions,
                            packageBuild: { settlementPopulation: { mode: "complete" } },
                        },
                    });
                } catch (error) {
                    caught = error;
                }
                expect(caught?.findings).toEqual(
                    expect.arrayContaining([
                        expect.objectContaining({ rule: "settlement.notes", file }),
                    ]),
                );
            },
        ));
    it("does not suppress a publishing finding for an indexed record with a mismatched canonical address", () =>
        checked(
            (notes) => {
                delete notes[3].data.notes;
            },
            ({ root, records }) => {
                const all = records();
                const capital = all.find(
                    (record: any) =>
                        record.type === "place" &&
                        record.shortcode === "capital" &&
                        !record.documents,
                )!;
                const exceptions = [entry("settlement.notes", "place-capital")];
                for (const address of [
                    { ...capital.address, canonical: `${capital.package}-note-place-town` },
                    { ...capital.address, canonical: `${capital.package}-note-place-CAPITAL` },
                    { ...capital.address, canonical: `${capital.package}-bogus-place-capital` },
                    { ...capital.address, canonical: null },
                    null,
                ]) {
                    const altered = all.map((record: any) =>
                        record === capital ? { ...record, address } : record,
                    );
                    let caught: any;
                    try {
                        assertSettlementRecords(altered, {
                            fileOf: (record: any) => path.join(root, `${record.shortcode}.md`),
                            config: {
                                exceptions,
                                packageBuild: { settlementPopulation: { mode: "complete" } },
                            },
                        });
                    } catch (error) {
                        caught = error;
                    }
                    expect(caught?.findings).toEqual(
                        expect.arrayContaining([
                            expect.objectContaining({
                                rule: "settlement.notes",
                                file: path.join(root, "capital.md"),
                            }),
                        ]),
                    );
                }
                const { address: _absent, ...withoutAddress } = capital;
                const absent = all.map((record: any) =>
                    record === capital ? withoutAddress : record,
                );
                expect(() =>
                    assertSettlementRecords(absent, {
                        fileOf: (record: any) => path.join(root, `${record.shortcode}.md`),
                        config: {
                            exceptions,
                            packageBuild: { settlementPopulation: { mode: "complete" } },
                        },
                    }),
                ).not.toThrow();
            },
        ));
    it("does not suppress a finding using a malformed or mismatched note identity", () => {
        const finding = { rule: "settlement.notes", message: "missing notes" };
        const entries = [entry("settlement.notes", "place-town")];
        for (const note of [
            { fm: { type: "place", shortcode: "TOWN" } },
            { fm: { type: "place", shortcode: "village" }, address: "local-note-place-town" },
            { fm: { type: "place", shortcode: "town" }, address: "other-note-place-town" },
            { fm: { type: "place", shortcode: "town" }, address: "local-sohl-place-town" },
            { fm: { type: "place", shortcode: "town" }, address: "local-bogus-place-town" },
            { fm: { type: "place", shortcode: "town" }, address: "local-note-place-TOWN" },
            { fm: { type: "place", shortcode: "town" }, address: null },
        ]) {
            const tracker = settlementExceptionTracker(entries, "local");
            expect(tracker.filter(note, [finding])).toEqual([finding]);
        }
    });
    it("uses the same exact-path rules for nested lint and publication findings", () =>
        checked(
            (notes) => {
                notes[2].data.territorial_population = { actual: 700 };
                notes[2].data.population = { actual: 10, territorial_population: 2 };
                notes[2].data.settlements[0].generatorSource = {
                    mapId: "map",
                    kind: "cell",
                    id: 1,
                    generatorSource: "extra",
                };
            },
            ({ index, root, records }) => {
                const note = index.notes.find(
                    (candidate: any) => candidate.fm.shortcode === "council",
                )!;
                const lint = lintNote(note, {
                    schemas: { ...ENGINE_NOTE_SCHEMAS, ...NOTE_SCHEMAS },
                    vocabulary: NOTE_VOCABULARY,
                    index,
                } as any);
                const lintRules = lint.map((finding: any) => finding.rule);
                expect(lintRules).toContain("settlement.population-extra-key");
                expect(lintRules).toContain("settlement.generator-source-extra-key");
                expect(lintRules).not.toContain("settlement.territorial-extra-key");
                expect(lintRules).not.toContain("settlement.generator-source-map");
                let error: any;
                try {
                    assertSettlementRecords(records(), {
                        fileOf: (record: any) => path.join(root, `${record.shortcode}.md`),
                    });
                } catch (caught) {
                    error = caught;
                }
                const rules = error.findings.map((finding: any) => finding.rule);
                expect(rules).toContain("settlement.population-extra-key");
                expect(rules).not.toContain("settlement.territorial-extra-key");
                const exceptions = [
                    entry("settlement.population-extra-key", "affiliation-council"),
                ];
                const tracker = settlementExceptionTracker(exceptions, index.contentPackage);
                const afterLint = lintNote(note, {
                    schemas: { ...ENGINE_NOTE_SCHEMAS, ...NOTE_SCHEMAS },
                    vocabulary: NOTE_VOCABULARY,
                    index,
                    settlementExceptions: tracker,
                } as any).map((finding: any) => finding.rule);
                expect(afterLint).not.toContain("settlement.population-extra-key");
                expect(afterLint).toContain("settlement.generator-source-extra-key");
                try {
                    assertSettlementRecords(records(), {
                        fileOf: (record: any) => path.join(root, `${record.shortcode}.md`),
                        config: { exceptions },
                    });
                } catch (caught) {
                    error = caught;
                }
                const afterPublishing = error.findings.map((finding: any) => finding.rule);
                expect(afterPublishing).not.toContain("settlement.population-extra-key");
                expect(afterPublishing).toContain("settlement.generator-source-extra-key");
                expect(afterPublishing).not.toContain("settlement.generator-source-map");
            },
        ));
    it.each([
        [{ actual: 5, typo: 7 }, "settlement.population-extra-key"],
        [5, "settlement.population-shape"],
    ])("uses the same population rule in lint and publication for a lineage", (population, rule) =>
        checked(
            (notes) => {
                notes.push({
                    type: "affiliation",
                    subType: "lineage",
                    shortcode: "family",
                    name: { full: "Family" },
                    data: { population },
                });
            },
            ({ index, root, records }) => {
                const note = index.notes.find(
                    (candidate: any) => candidate.fm.shortcode === "family",
                )!;
                const lint = lintNote(note, {
                    schemas: { ...ENGINE_NOTE_SCHEMAS, ...NOTE_SCHEMAS },
                    vocabulary: NOTE_VOCABULARY,
                    index,
                } as any);
                expect(lint.map((finding: any) => finding.rule)).toContain(rule);
                let error: any;
                try {
                    assertSettlementRecords(records(), {
                        fileOf: (record: any) => path.join(root, `${record.shortcode}.md`),
                    });
                } catch (caught) {
                    error = caught;
                }
                expect(error.findings.map((finding: any) => finding.rule)).toContain(rule);
                const exceptions = [entry(rule, "affiliation-family")];
                const tracker = settlementExceptionTracker(exceptions, index.contentPackage);
                const afterLint = lintNote(note, {
                    schemas: { ...ENGINE_NOTE_SCHEMAS, ...NOTE_SCHEMAS },
                    vocabulary: NOTE_VOCABULARY,
                    index,
                    settlementExceptions: tracker,
                } as any);
                expect(afterLint.map((finding: any) => finding.rule)).not.toContain(rule);
                error = undefined;
                try {
                    assertSettlementRecords(records(), {
                        fileOf: (record: any) => path.join(root, `${record.shortcode}.md`),
                        config: { exceptions },
                    });
                } catch (caught) {
                    error = caught;
                }
                expect(error?.findings?.map((finding: any) => finding.rule) ?? []).not.toContain(
                    rule,
                );
            },
        ),
    );
    it("does not report settlement exceptions unused when reference checks are disabled", () =>
        checked(
            (notes) => {
                delete notes[3].data.notes;
            },
            ({ index }) => {
                const result = lintFrontmatter(index, {
                    schemas: { ...ENGINE_NOTE_SCHEMAS, ...NOTE_SCHEMAS },
                    vocabulary: NOTE_VOCABULARY,
                    references: false,
                    exceptions: [entry("settlement.notes", "place-capital")],
                });
                expect(
                    result.findings.some((finding: any) =>
                        /unused exception/.test(finding.message),
                    ),
                ).toBe(false);
            },
        ));
    it("filters population and generator-source shape findings separately in publication", () => {
        const record = {
            package: "local",
            type: "affiliation",
            subType: "polity",
            shortcode: "council",
            name: { full: "Council" },
            data: {
                territorial_population: "wrong",
                settlements: [{ generatorSource: { kind: "wrong" } }],
            },
        };
        const options = {
            fileOf: () => "council.md",
            rawOf: () => "",
            config: { exceptions: [entry("settlement.territorial-shape", "affiliation-council")] },
        };
        let caught: any;
        try {
            assertSettlementRecords([record], options);
        } catch (error) {
            caught = error;
        }
        expect(caught?.findings).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ rule: "settlement.generator-source-kind" }),
            ]),
        );
        expect(
            caught.findings.some((finding: any) => finding.rule === "settlement.territorial-shape"),
        ).toBe(false);
    });
    it("identifies missing generator-source fields by the field rather than its parent location", () => {
        const record = {
            package: "local",
            type: "affiliation",
            subType: "polity",
            shortcode: "council",
            name: { full: "Council" },
            data: { settlements: [{ generatorSource: { kind: "cell" } }] },
        };
        let caught: any;
        try {
            assertSettlementRecords([record], {
                fileOf: () => "council.md",
                rawOf: () => "",
                config: {
                    exceptions: [
                        entry("settlement.generator-source-map-id", "affiliation-council"),
                    ],
                },
            });
        } catch (error) {
            caught = error;
        }
        const rules = caught.findings.map((finding: any) => finding.rule);
        expect(rules).toContain("settlement.generator-source-id");
        expect(rules).not.toContain("settlement.generator-source-map-id");
    });
    const territorialException = (
        change: (notes: any[]) => void,
        check: (findings: any[], audit: { index: number; kind: string }[]) => void,
    ) =>
        checked(change, ({ index }) => {
            const exceptions = [entry("settlement.territorial-required", "affiliation-council")];
            const tracker = createExceptionTracker({
                rules: createDiagnosticRuleRegistry(SETTLEMENT_RULES),
                entries: exceptions,
                contentPackage: index.contentPackage,
            });
            const settlementExceptions = settlementExceptionTracker(
                exceptions,
                index.contentPackage,
                { tracker },
            );
            settlementExceptions.registerNotes(
                index.notes.flatMap((note: any) => {
                    const address = settlementNoteAddress(note, index.contentPackage);
                    return address ? [address] : [];
                }),
            );
            const findings = index.notes.flatMap((note: any) =>
                checkSettlementTables(note, {
                    index,
                    settlementExceptions,
                    settlementPopulation: { mode: "complete" },
                }),
            );
            check(findings, tracker.audit());
        });
    const withoutTotal = (n: any[]) => {
        delete n[2].data.territorial_population;
        n[2].data.seat = null;
    };
    it("waives the territorial total of a seatless polity that governs settlements", () =>
        territorialException(withoutTotal, (findings, audit) => {
            expect(
                findings.some((finding) => finding.rule === "settlement.territorial-required"),
            ).toBe(false);
            expect(audit).toEqual([]);
        }));
    it("reports a territorial exception unused for a seatless polity that governs nothing", () =>
        territorialException(
            (n) => {
                withoutTotal(n);
                delete n[2].data.settlements;
                n[4].data.government = "affiliation-crown";
            },
            (findings, audit) => {
                expect(
                    findings.some((finding) => finding.rule === "settlement.territorial-required"),
                ).toBe(false);
                expect(audit).toEqual([{ index: 0, kind: "unused-exception" }]);
            },
        ));
    it("defers auditing a shared tracker until another check consumes its entry", () =>
        checked(
            () => {},
            ({ index }) => {
                const exceptions = [entry("settlement.notes", "place-town")];
                const tracker = createExceptionTracker({
                    rules: createDiagnosticRuleRegistry(SETTLEMENT_RULES),
                    entries: exceptions,
                    contentPackage: index.contentPackage,
                });
                const result = lintFrontmatter(index, {
                    schemas: { ...ENGINE_NOTE_SCHEMAS, ...NOTE_SCHEMAS },
                    vocabulary: NOTE_VOCABULARY,
                    exceptions,
                    exceptionTracker: tracker,
                });
                expect(
                    result.findings.some((finding: any) =>
                        /unused exception/.test(finding.message),
                    ),
                ).toBe(false);
                expect(tracker.audit()).toEqual([{ index: 0, kind: "unused-exception" }]);
                expect(
                    tracker.suppress({
                        rule: "settlement.notes",
                        address: `${index.contentPackage}-note-place-town`,
                    }),
                ).toBe(true);
                expect(tracker.audit()).toEqual([]);
            },
        ));
    const entry = (rule: string, address: string) => ({
        rule,
        address,
        reason: "Documented exception",
    });
    it("requires precisely rule, address and reason", () => {
        const good = entry("settlement.urban-share", "place-*");
        expect(normalizeDiagnosticExceptions([good])).toEqual([good]);
        for (const bad of [
            { address: "place-*", reason: "reason" },
            { rule: good.rule, reason: "reason" },
            { rule: good.rule, address: good.address },
            { ...good, reason: " " },
            { ...good, scope: "all" },
            { ...good, address: "path/to/file" },
            { ...good, address: "place--town" },
            { ...good, address: "Place_town" },
            { ...good, address: "one-two-three-four-five" },
        ])
            expect(() => normalizeDiagnosticExceptions([bad])).toThrow();
    });
    it("suppresses only the named rule on a matching note", () =>
        checked(
            (notes) => {
                notes[2].data.territorial_population = { actual: 100 };
            },
            ({ index }) => {
                const council = index.notes.find((n: any) => n.fm.shortcode === "council")!;
                const tracker = settlementExceptionTracker(
                    [entry("settlement.urban-share", "affiliation-coun*")],
                    index.contentPackage,
                );
                const findings = checkSettlementTables(council, {
                    index,
                    settlementExceptions: tracker,
                });
                expect(findings.map((f: any) => f.rule)).toContain(
                    "settlement.territorial-ceiling",
                );
                expect(findings.map((f: any) => f.rule)).not.toContain("settlement.urban-share");
                expect(tracker.count).toBe(1);
            },
        ));
    it.each(["town", "city", "metropolis"])(
        "keeps %s and its district subject to a superior's separate urban-share check",
        (urbanType) =>
            checked(
                (notes) => {
                    notes[2].data.settlements = [];
                    notes[2].data.territorial_population = { actual: 500 };
                    notes[4].data.type = urbanType;
                    notes.push({
                        type: "place",
                        subType: "settlement",
                        shortcode: "district",
                        name: { full: "District" },
                        data: {
                            parents: ["place-town"],
                            government: "affiliation-council",
                            type: "village",
                            population: { actual: 100 },
                            market: "local",
                            notes: "A district within the seat.",
                        },
                    });
                },
                ({ index }) => {
                    const tracker = settlementExceptionTracker(
                        [entry("settlement.urban-share", "affiliation-council")],
                        index.contentPackage,
                    );
                    const council = index.notes.find((n: any) => n.fm.shortcode === "council")!;
                    const crown = index.notes.find((n: any) => n.fm.shortcode === "crown")!;
                    expect(
                        checkSettlementTables(council, { index, settlementExceptions: tracker }),
                    ).toEqual([]);
                    expect(
                        checkSettlementTables(crown, { index, settlementExceptions: tracker }).map(
                            (f: any) => f.rule,
                        ),
                    ).toContain("settlement.urban-share");
                },
            ),
    );
    it("preserves complete mode's refusal of an urban-share exception", () => {
        const exceptions = [entry("settlement.urban-share", "affiliation-council")];
        expect(() =>
            lintFrontmatter({ contentPackage: "local", notes: [] }, {
                exceptions,
                settlementPopulation: { mode: "complete" },
            } as any),
        ).toThrow(/urban.share.*complete/i);
        expect(() =>
            assertSettlementRecords([], {
                config: {
                    exceptions,
                    packageBuild: {
                        settlementPopulation: { mode: "complete" },
                    },
                },
            }),
        ).toThrow(/urban.share.*complete/i);
    });
    it("does not allow a different canonical system to match an affiliation", () => {
        const note = {
            fm: { type: "affiliation", shortcode: "council" },
            address: "local-sohl-affiliation-council",
        };
        const finding = { rule: "settlement.urban-share", message: "urban share" };
        const right = settlementExceptionTracker(
            [entry(finding.rule, "local-sohl-affiliation-council")],
            "local",
        );
        const wrong = settlementExceptionTracker(
            [entry(finding.rule, "local-note-affiliation-council")],
            "local",
        );
        expect(right.filter(note, [finding])).toEqual([]);
        expect(wrong.filter(note, [finding])).toEqual([finding]);
    });
    it("uses an indexed affiliation's native system for canonical exceptions", () =>
        checked(
            (notes) => {
                notes[2].data.territorial_population = { actual: 500 };
            },
            ({ index }) => {
                const note = index.notes.find(
                    (candidate: any) => candidate.fm.shortcode === "council",
                )!;
                const rule = "settlement.urban-share";
                const right = settlementExceptionTracker(
                    [entry(rule, `${index.contentPackage}-sohl-affiliation-council`)],
                    index.contentPackage,
                );
                const wrong = settlementExceptionTracker(
                    [entry(rule, `${index.contentPackage}-note-affiliation-council`)],
                    index.contentPackage,
                );
                expect(
                    checkSettlementTables(note, { index, settlementExceptions: right }).some(
                        (finding: any) => finding.rule === rule,
                    ),
                ).toBe(false);
                expect(
                    checkSettlementTables(note, { index, settlementExceptions: wrong }).some(
                        (finding: any) => finding.rule === rule,
                    ),
                ).toBe(true);
            },
        ));
    it("defers unused and unmatched exception audits to the full run", () =>
        checked(
            (notes) => {
                delete notes[3].data.notes;
            },
            ({ index }) => {
                const result = lintFrontmatter(index, {
                    schemas: { ...ENGINE_NOTE_SCHEMAS, ...NOTE_SCHEMAS },
                    vocabulary: NOTE_VOCABULARY,
                    exceptions: [
                        entry("settlement.notes", "place-capital"),
                        entry("settlement.notes", "place-town"),
                        entry("settlement.notes", "place-missing"),
                    ],
                });
                expect(result.settlementExceptionNotes).toBe(1);
                expect(result.findings.some((f: any) => /unused/i.test(f.message))).toBe(false);
                expect(result.findings.some((f: any) => /match.*no.*note/i.test(f.message))).toBe(
                    false,
                );
            },
        ));
    it("applies rule-specific exceptions to publication while retaining unrelated errors", () =>
        checked(
            (notes) => {
                delete notes[3].data.notes;
                notes[3].data.unrecognized = "bad";
            },
            ({ index, root, records }) => {
                const exceptions = [entry("settlement.notes", "place-cap*")];
                const lint = lintFrontmatter(index, {
                    schemas: { ...ENGINE_NOTE_SCHEMAS, ...NOTE_SCHEMAS },
                    vocabulary: NOTE_VOCABULARY,
                    exceptions,
                });
                expect(lint.findings.some((f: any) => f.message.includes("unrecognized"))).toBe(
                    true,
                );
                expect(
                    lint.findings.some(
                        (f: any) => f.rule === "settlement.notes" && f.file.endsWith("capital.md"),
                    ),
                ).toBe(false);
                expect(() =>
                    derivedSections(records(), {
                        fileOf: (r: any) => path.join(root, `${r.shortcode}.md`),
                        config: {
                            exceptions,
                            packageBuild: { settlementPopulation: { mode: "complete" } },
                        },
                    }),
                ).not.toThrow();
            },
        ));
});

describe("settlement population policy", () => {
    it("uses the listed ceiling and urban share by default, including subordinate settlements", () => {
        checked(
            () => {},
            (f) => {
                const crown = f.index.notes.find((n: any) => n.fm.shortcode === "crown");
                const findings = checkSettlementTables(crown, { index: f.index });
                expect(findings.some((x: any) => x.message.includes("urban"))).toBe(true);
                expect(
                    checkSettlementTables(crown, {
                        index: f.index,
                        settlementPopulation: { mode: "ceiling", urbanShare: 0.4 },
                    }).filter((x: any) => x.message.startsWith("territorial population:")),
                ).toHaveLength(0);
                expect(
                    checkSettlementTables(crown, {
                        index: f.index,
                        settlementPopulation: { mode: "complete" },
                    }).filter((x: any) => x.message.startsWith("territorial population:")),
                ).toHaveLength(0);
            },
        );
    });
});

describe("settlement population boundaries", () => {
    it.each([
        [1000, 0.4, 0],
        [1000, 0.399, 1],
        [990, 1, 1],
        [1100, 1, 0],
    ])("checks territorial total %s and urban fraction %s", (total, urbanShare, expected) => {
        checked(
            (n) => {
                n[1].data.territorial_population = { actual: total };
            },
            (f) => {
                const crown = f.index.notes.find((n: any) => n.fm.shortcode === "crown");
                const findings = checkSettlementTables(crown, {
                    index: f.index,
                    settlementPopulation: { mode: "ceiling", urbanShare },
                });
                expect(
                    findings.filter((x: any) => x.message.startsWith("territorial population:")),
                ).toHaveLength(expected);
            },
        );
    });
    it("exempts aggregate findings without suppressing precision findings", () => {
        checked(
            (n) => {
                n[1].data.territorial_population = { actual: 900 };
                n[1].data.settlements[0].population = { actual: 101 };
            },
            (f) => {
                const crown = f.index.notes.find((n: any) => n.fm.shortcode === "crown");
                const tracker = settlementExceptionTracker(
                    [
                        {
                            rule: "settlement.territorial-ceiling",
                            address: "affiliation-crown",
                            reason: "Pending",
                        },
                    ],
                    f.index.contentPackage,
                );
                const findings = checkSettlementTables(crown, {
                    index: f.index,
                    settlementExceptions: tracker,
                });
                expect(findings.some((x: any) => x.rule === "settlement.territorial-ceiling")).toBe(
                    false,
                );
                expect(findings.some((x: any) => x.rule === "settlement.urban-share")).toBe(true);
                expect(findings.some((x: any) => x.message.startsWith("people figure:"))).toBe(
                    true,
                );
            },
        );
    });
});

describe("settlement policy entry points", () => {
    it("uses the configured policy in lint and publication", () => {
        checked(
            () => {},
            ({ index, root, records }) => {
                const policy = { mode: "ceiling" as const, urbanShare: 0.5 };
                const lint = lintFrontmatter(index, {
                    schemas: { ...ENGINE_NOTE_SCHEMAS, ...NOTE_SCHEMAS },
                    vocabulary: NOTE_VOCABULARY,
                    settlementPopulation: policy,
                });
                expect(
                    lint.findings.filter((f: any) =>
                        f.message.startsWith("territorial population:"),
                    ),
                ).toHaveLength(1);
                const complete = lintFrontmatter(index, {
                    schemas: { ...ENGINE_NOTE_SCHEMAS, ...NOTE_SCHEMAS },
                    vocabulary: NOTE_VOCABULARY,
                    settlementPopulation: { mode: "complete" },
                });
                expect(
                    complete.findings.filter((f: any) =>
                        f.message.startsWith("territorial population:"),
                    ),
                ).toHaveLength(0);
                // The share is a warning: publication reports it and continues.
                const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
                expect(() =>
                    derivedSections(records(), {
                        fileOf: (r: any) => path.join(root, `${r.shortcode}.md`),
                        config: { packageBuild: { settlementPopulation: policy } },
                    }),
                ).not.toThrow();
                expect(warn.mock.calls.map(String).join("\n")).toMatch(
                    /warning: .*urban settlements/,
                );
                warn.mockRestore();
                expect(() =>
                    derivedSections(records(), {
                        fileOf: (r: any) => path.join(root, `${r.shortcode}.md`),
                        config: { packageBuild: { settlementPopulation: { mode: "complete" } } },
                    }),
                ).not.toThrow();
            },
        );
    });
});

describe("public settlement policy validation", () => {
    const invalid = [
        { urbanShare: NaN },
        { urbanShare: Infinity },
        { urbanShare: 2 },
        { extra: true },
        { mode: "other" },
        { mode: "complete", urbanShare: 0.1 },
    ];
    it.each(invalid)("rejects invalid policy %s before shortcuts", (policy) => {
        const settlementPopulation = policy as any;
        expect(() => checkSettlementTables({ fm: {} }, { settlementPopulation })).toThrow(
            /packageBuild.settlementPopulation/,
        );
        expect(() => lintNote({ fm: {} }, { settlementPopulation })).toThrow(
            /packageBuild.settlementPopulation/,
        );
        expect(() => lintFrontmatter({ notes: [] }, { settlementPopulation })).toThrow(
            /packageBuild.settlementPopulation/,
        );
        expect(() =>
            assertSettlementRecords([], { config: { packageBuild: { settlementPopulation } } }),
        ).toThrow(/packageBuild.settlementPopulation/);
    });
    it.each([29, 57, 58])(
        "accepts an exact %s percent urban limit and rejects the next percent",
        (percent) => {
            const polity = {
                type: "affiliation",
                subType: "polity",
                shortcode: "territory",
                name: "Territory",
                package: "local",
                data: { territorial_population: { actual: 100 } },
            };
            const town = {
                type: "place",
                subType: "settlement",
                shortcode: "town",
                name: "Town",
                package: "local",
                data: {
                    population: { actual: percent },
                    type: "town",
                    market: "local",
                    notes: "Market town.",
                    government: "affiliation-territory",
                },
            };
            const records = [polity, town];
            const notes = records.map((fm) => ({ fm, file: fm.shortcode + ".md", raw: "" }));
            const index = { contentPackage: "local", notes };
            const settlementPopulation = { mode: "ceiling" as const, urbanShare: percent / 100 };
            const check = () =>
                checkSettlementTables(notes[0], { index, settlementPopulation }).filter((f) =>
                    f.message.startsWith("territorial population:"),
                );
            const publish = () =>
                assertSettlementRecords(records, {
                    fileOf: (r: any) => r.shortcode + ".md",
                    rawOf: () => "",
                    config: { packageBuild: { settlementPopulation } },
                });
            expect(check()).toHaveLength(0);
            expect(publish).not.toThrow();
            town.data.population.actual++;
            expect(check()).toHaveLength(1);
            expect(check()[0].message).toContain(`allowed share of ${percent} percent`);
            expect(check()[0].severity).toBe("warning");
            const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
            expect(publish).not.toThrow();
            expect(warn.mock.calls.map(String).join("\n")).toContain("exceed the allowed share");
            warn.mockRestore();
        },
    );
});

describe("metropolis population policy", () => {
    it("counts a metropolis in direct checks, lint and publication", () => {
        const polity = {
            type: "affiliation",
            subType: "polity",
            shortcode: "territory",
            name: "Territory",
            package: "local",
            data: { territorial_population: { actual: 100 } },
        };
        const city = {
            type: "place",
            subType: "settlement",
            shortcode: "metro",
            name: "Metro",
            package: "local",
            data: {
                population: { actual: 100 },
                type: "metropolis",
                market: "local",
                notes: "Market center.",
                government: "affiliation-territory",
            },
        };
        const records = [polity, city];
        const notes = records.map((fm) => ({ fm, file: fm.shortcode + ".md", raw: "" }));
        const index = { contentPackage: "local", notes };
        const check = (settlementPopulation?: any) =>
            checkSettlementTables(notes[0], { index, settlementPopulation }).filter((f) =>
                f.message.startsWith("territorial population:"),
            );
        const publish = (settlementPopulation?: any) =>
            assertSettlementRecords(records, {
                fileOf: (r: any) => r.shortcode + ".md",
                rawOf: () => "",
                config: { packageBuild: { settlementPopulation } },
            });
        expect(check()).toHaveLength(1);
        expect(
            lintFrontmatter(index, {
                schemas: { ...ENGINE_NOTE_SCHEMAS, ...NOTE_SCHEMAS },
                vocabulary: NOTE_VOCABULARY,
            }).findings.some((f: any) => f.message.includes("exceed the allowed share")),
        ).toBe(true);
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        expect(() => publish()).not.toThrow();
        expect(warn.mock.calls.map(String).join("\n")).toContain("exceed the allowed share");
        warn.mockRestore();
        for (const policy of [{ urbanShare: 1 }, { mode: "complete" }]) {
            expect(check(policy)).toHaveLength(0);
            expect(() => publish(policy)).not.toThrow();
        }
    });
    it("credits ceiling exemptions and defers selector audits", () =>
        checked(
            (notes) => {
                notes[1].data.territorial_population = { actual: 900 };
            },
            ({ index }) => {
                const note = index.notes.find((n: any) => n.fm.shortcode === "crown");
                expect(
                    checkSettlementTables(note, { index }).some((f: any) =>
                        f.message.includes("exceed the territorial ceiling"),
                    ),
                ).toBe(true);
                const result = lintFrontmatter(index, {
                    schemas: { ...ENGINE_NOTE_SCHEMAS, ...NOTE_SCHEMAS },
                    vocabulary: NOTE_VOCABULARY,
                    exceptions: [
                        {
                            rule: "settlement.territorial-ceiling",
                            address: "affiliation-crown",
                            reason: "pending",
                        },
                        {
                            rule: "settlement.territorial-ceiling",
                            address: "affiliation-unknown*",
                            reason: "pending",
                        },
                    ],
                });
                expect(result.settlementExceptionNotes).toBe(1);
                expect(
                    result.findings.filter((f: any) => /match.*no.*note/i.test(f.message)),
                ).toHaveLength(0);
                expect(
                    result.findings.some((f: any) =>
                        f.message.includes("exceed the territorial ceiling"),
                    ),
                ).toBe(false);
            },
        ));
});

it("renders unresolved settlement locations as text", () => {
    const nodes = subjects().map((subject) => ({ ...subject, package: "demo" }));
    const crown = nodes.find((subject) => subject.shortcode === "crown");
    crown.data.settlements[0].location = "Vale";
    const table = settlementMarkdown(crown, nodes);
    const row = table.split("\n").find((line) => line.includes("East Farm"));
    expect(row).toContain("Vale");
    expect(row).not.toContain("[[Vale");
});

it("renders a private settlement location only to the full audience", () => {
    const nodes = subjects().map((subject) => ({ ...subject, package: "demo" }));
    const crown = nodes.find((subject) => subject.shortcode === "crown");
    crown.data.settlements[0].location = { ref: "place-vale", secret: true };
    const publicTable = settlementMarkdown(crown, nodes);
    const privateTable = settlementMarkdown(crown, nodes, { audience: "all" });
    const publicRow = publicTable.split("\n").find((line) => line.includes("East Farm"));
    const privateRow = privateTable.split("\n").find((line) => line.includes("East Farm"));
    expect(publicRow).not.toContain("place-vale");
    expect(privateRow).toContain("place-vale");
    expect(privateRow).not.toContain("[object Object]");
});

it("checks a private settlement location against its actual target", () => {
    const records = subjects().map((fm) => ({
        fm: { ...fm, package: "demo" },
        file: `${fm.shortcode}.md`,
        raw: "---\n---\n",
    }));
    const crown = records.find((record) => record.fm.shortcode === "crown");
    const index = { notes: records, contentPackage: "demo" };
    crown.fm.data.settlements[0].location = { ref: "place-vale", secret: true };
    const valid = checkSettlementTables(crown, { index });
    expect(
        valid.some(
            (finding) =>
                finding.message.startsWith("unresolved settlement reference:") &&
                finding.message.includes("location"),
        ),
    ).toBe(false);
    crown.fm.data.settlements[0].location = { ref: "place-missing", secret: true };
    const invalid = checkSettlementTables(crown, { index });
    expect(
        invalid.some(
            (finding) =>
                finding.message.startsWith("unresolved settlement reference:") &&
                finding.message.includes("place-missing"),
        ),
    ).toBe(true);
    crown.fm.data.settlements[0].location = { ref: "affiliation-crown", secret: true };
    expect(
        checkSettlementTables(crown, { index }).some(
            (finding) =>
                finding.message.startsWith("unresolved settlement reference:") &&
                finding.message.includes("affiliation-crown"),
        ),
    ).toBe(true);
});
